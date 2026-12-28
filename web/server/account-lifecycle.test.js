import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request as httpRequest} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {JsonStore} from './store.js';
import {createBillingHandler} from './billing-app.js';
import {seedAccount} from './fixtures/seed-account.js';

const origin='https://icarus.test',email='isolated@example.test',password='original-password-123',replacement='replacement-password-123';
const env={NODE_ENV:'test',ICARUS_SESSION_SECRET:'fixture-session-secret-long-enough',ICARUS_RECOVERY_ORIGIN:origin,ICARUS_RECOVERY_FROM:'accounts@example.test',RESEND_API_KEY:'fixture-not-real'};
async function fixture(fn){
  const dir=await mkdtemp(join(tmpdir(),'icarus-account-lifecycle-')),store=new JsonStore(join(dir,'store.json')),mail=[];
  const handler=createBillingHandler({store,env,fetchImpl:async(url,options)=>{
    assert.equal(url,'https://api.resend.com/emails');mail.push(JSON.parse(options.body));return {ok:true};
  }});
  const server=createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const call=(path,body,token,headers={})=>new Promise((resolve,reject)=>{
    const req=httpRequest({hostname:'127.0.0.1',port:server.address().port,path:'/api/'+path,method:body===undefined?'GET':body===null?'DELETE':'POST',
      headers:{host:'icarus.test',origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...headers}},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks))}));
    });req.on('error',reject);req.end(body==null?undefined:JSON.stringify(body));
  });
  const phrase=()=>mail.at(-1).text.split('\n')[2];
  try{await fn({call,mail,phrase,store});}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
}
test('isolated lifecycle: signup proves mailbox before a user exists, reset preserves ID and memory, deletion stays isolated',()=>fixture(async({call,mail,phrase,store})=>{
  assert.equal((await call('auth/config')).data.registrationEnabled,true);
  const fallback=await call('auth/config',undefined,undefined,{host:'fallback.test'});
  assert.equal(fallback.data.registrationEnabled,false);assert.equal(fallback.data.passwordRecoveryEnabled,false);assert.equal(fallback.data.accountOrigin,origin);
  assert.equal((await call('auth/register',{email:'bad@invalid'})).status,400);
  assert.equal((await call('auth/register',{email},undefined,{origin:'https://other.test'})).status,403);
  const begin=await call('auth/register',{email:' ISOLATED@EXAMPLE.TEST ',password:'should-not-be-persisted'});
  assert.equal(begin.status,202);assert.equal(begin.data.token,undefined);assert.equal(mail.length,1);
  const data=await store.read();assert.equal(data.users.length,0);assert.doesNotMatch(JSON.stringify(data),/should-not-be-persisted/);assert.ok(!JSON.stringify(data).includes(phrase()));
  assert.equal((await call('auth/login',{email,password})).status,401);
  const input={email,name:'Isolated',password,challengeId:begin.data.challengeId,code:phrase()};
  assert.equal((await call('auth/verify-registration',{...input,code:'wrong-phrase'})).status,400);
  assert.equal((await call('auth/verify-registration',{...input,password:'short'})).status,400);
  const simultaneous=await Promise.all([call('auth/verify-registration',input),call('auth/verify-registration',input)]);
  assert.deepEqual(simultaneous.map(r=>r.status).sort(),[201,400]);
  const account=simultaneous.find(r=>r.status===201).data;
  assert.equal((await store.read()).users.length,1);
  assert.equal((await store.read()).users[0].recoveryEmailVerifiedFor,email);
  const duplicate=await call('auth/register',{email});assert.equal(duplicate.status,202);assert.equal(duplicate.data.token,undefined);assert.equal(mail.length,1);
  const login=await call('auth/login',{email,password});assert.equal(login.status,200);
  const other=await seedAccount(store,{email:'different@example.test',password},{secret:env.ICARUS_SESSION_SECRET});
  await call('memories',{content:'test memory'},account.token);
  await call('memories',{content:'other memory'},other.token);
  const forgot=await call('auth/forgot-password',{email});assert.equal(forgot.status,200);assert.equal(mail.length,2);
  const reset=await call('auth/verify-recovery-code',{email,challengeId:forgot.data.challengeId,code:phrase()});
  assert.equal(reset.status,200);
  assert.equal((await call('auth/reset-password',{resetToken:reset.data.resetToken,password:replacement})).status,200);
  assert.equal((await call('me',undefined,account.token)).status,401);
  assert.equal((await call('me',undefined,login.data.token)).status,401);
  assert.equal((await call('auth/login',{email,password})).status,401);
  const again=await call('auth/login',{email,password:replacement});assert.equal(again.status,200);assert.equal(again.data.user.id,account.user.id);
  assert.deepEqual((await call('memories',undefined,again.data.token)).data.memories.map(m=>m.content),['test memory']);
  assert.equal((await call('account',null,again.data.token)).status,200);
  assert.equal((await call('me',undefined,again.data.token)).status,401);
  assert.deepEqual((await call('memories',undefined,other.token)).data.memories.map(m=>m.content),['other memory']);
}));
test('password attempts are bounded per normalized address and do not lock unrelated accounts',()=>fixture(async({call,store})=>{
  await seedAccount(store,{email,password},{secret:env.ICARUS_SESSION_SECRET});
  await seedAccount(store,{email:'another@example.test',password},{secret:env.ICARUS_SESSION_SECRET});
  for(let n=0;n<5;n++)assert.equal((await call('auth/login',{email:n%2?email:email.toUpperCase(),password:'wrong-password'})).status,401);
  assert.equal((await call('auth/login',{email,password})).status,429);
  assert.equal((await call('auth/login',{email:'another@example.test',password})).status,200);
  assert.equal((await store.read()).loginFailureLimits[0].count,5);
}));
