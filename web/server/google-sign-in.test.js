import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createBillingHandler } from './billing-app.js';
import { emptyStore } from './store.js';
import { hashPassword } from './auth.js';
import { googleSignInConfig } from './google-sign-in.js';

const origin='https://icarus.test', clientId='test.apps.googleusercontent.com', ownerId='existing-owner-id';
const env={NODE_ENV:'test',ICARUS_GOOGLE_CLIENT_ID:clientId,ICARUS_GOOGLE_CLIENT_SECRET:'test-only-secret',
  ICARUS_GOOGLE_AUTH_ORIGIN:origin,ICARUS_OWNER_USER_ID:ownerId,ICARUS_PREMIUM_GRANT_USER_IDS:ownerId};
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test-key',alg:'RS256',use:'sig'};
function jwt(claims) {
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned=encode({alg:'RS256',kid:jwk.kid})+'.'+encode(claims);
  return unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),privateKey).toString('base64url');
}
class MemoryStore {
  constructor(){this.data=emptyStore()}
  async read(){return structuredClone(this.data)}
  async update(fn){return fn(this.data)}
}
async function withServer(fn, overrides={}){
  const store=new MemoryStore(), mail=[], mock={claims:{},exchanges:0,nonce:null,challenge:null};
  const fetchImpl=async (url,options)=>{
    if(url==='https://api.resend.com/emails'){mail.push(JSON.parse(options.body));return {ok:true};}
    if(url==='https://oauth2.googleapis.com/token'){
      mock.exchanges++;
      assert.equal(options.redirect,'error');
      assert.equal(options.body.get('redirect_uri'),origin+'/api/auth/google/callback');
      assert.equal(options.body.get('client_secret'),env.ICARUS_GOOGLE_CLIENT_SECRET);
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'),mock.challenge);
      const now=Math.floor(Date.now()/1000);
      const token=jwt({iss:'https://accounts.google.com',aud:clientId,nonce:mock.nonce,iat:now,exp:now+300,
        sub:'google-user-123',email:'owner@gmail.com',email_verified:true,name:'Owner',...mock.claims});
      return Response.json({id_token:mock.badSignature?token.slice(0,token.lastIndexOf('.')+1)+'AAAA':token});
    }
    assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');return Response.json({keys:[jwk]});
  };
  const server=createServer(createBillingHandler({store,env:{...env,...overrides},fetchImpl}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  // Use node:http because fetch may replace a supplied Host with the
  // loopback host. Simulate the exact production virtual host without TLS
  // termination or a real provider connection.
  const request=(path,options={})=>new Promise((resolve,reject)=>{
    const req=httpRequest({hostname:'127.0.0.1',port:server.address().port,path,
      method:options.method||'GET',headers:{host:'icarus.test',...options.headers}},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
      res.on('end',()=>{const headers=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)headers.append(res.rawHeaders[i],res.rawHeaders[i+1]);
        resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers}));});
    });
    req.on('error',reject);req.end(options.body);
  });
  const cookieFor=(response,name)=>response.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0];
  async function start(){
    const r=await request('/api/auth/google/start');assert.equal(r.status,303);
    const url=new URL(r.headers.get('location'));
    assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    assert.equal(url.searchParams.get('redirect_uri'),origin+'/api/auth/google/callback');
    assert.equal(url.searchParams.has('client_secret'),false);
    mock.nonce=url.searchParams.get('nonce');mock.challenge=url.searchParams.get('code_challenge');
    const cookie=cookieFor(r,'__Host-icarus-google-state');
    assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
    return {cookie,state:url.searchParams.get('state')};
  }
  const callback=({state,cookie},custom={})=>request('/api/auth/google/callback?code=test-code&state='+encodeURIComponent(state),{headers:{cookie,...custom}});
  const finish=(cookie,payload={},headers={})=>request('/api/auth/google/finish',{method:'POST',headers:{cookie,origin,'content-type':'application/json',...headers},body:JSON.stringify(payload)});
  const complete=async()=>{const r=await callback(await start());assert.equal(r.headers.get('location'),'/google-sign-in?status=ready');return cookieFor(r,'__Host-icarus-google-return');};
  const me=async token=>{const r=await request('/api/me',{headers:{authorization:'Bearer '+token}});assert.equal(r.status,200);return (await r.json()).user;};
  try{await fn({store,mock,request,start,callback,finish,complete,me,mail});}
  finally{await new Promise(r=>server.close(r));}
}
test('Google sign-in configuration fails closed and requires one exact HTTPS origin',()=>{
  assert.equal(googleSignInConfig({},false),null);
  assert.equal(googleSignInConfig(env,true),null);
  assert.equal(googleSignInConfig({...env,ICARUS_GOOGLE_AUTH_ORIGIN:'http://icarus.test'},false),null);
  assert.equal(googleSignInConfig({...env,ICARUS_GOOGLE_AUTH_ORIGIN:origin+'/wrong'},false),null);
  assert.equal(googleSignInConfig(env,false).redirectUri,origin+'/api/auth/google/callback');
});
test('Google sign-in is absent without credentials and on a different host',()=>withServer(async({request})=>{
  const r=await request('/api/auth/config');assert.equal((await r.json()).googleSignInEnabled,undefined);
  assert.equal((await request('/api/auth/google/start')).status,404);
},{ICARUS_GOOGLE_CLIENT_SECRET:''}));
test('Google callback rejects missing cookie and replayed state',()=>withServer(async({start,callback,mock})=>{
  const flow=await start();
  assert.equal((await callback(flow,{cookie:'invalid'})).headers.get('location'),'/google-sign-in?status=restart');
  assert.equal(mock.exchanges,0);
  assert.equal((await callback(flow)).headers.get('location'),'/google-sign-in?status=ready');
  assert.equal((await callback(flow)).headers.get('location'),'/google-sign-in?status=restart');
  assert.equal(mock.exchanges,1);
}));
test('Google verifies nonce, audience, verified email, issuer and signature before creating sessions',()=>withServer(async({start,callback,mock,store})=>{
  for(const claims of [{nonce:'wrong'},{aud:'wrong'},{email_verified:false},{iss:'https://evil.test'},{exp:1}]){
    mock.claims=claims;
    assert.equal((await callback(await start())).headers.get('location'),'/google-sign-in?status=restart');
  }
  mock.claims={};mock.badSignature=true;
  assert.equal((await callback(await start())).headers.get('location'),'/google-sign-in?status=restart');
  assert.equal(store.data.users.length,0);
}));
test('Google creates an ordinary account and finish requires correct origin, no active session and one-use cookie',()=>withServer(async({complete,finish,me,request,store})=>{
  assert.equal((await (await request('/api/auth/config')).json()).googleSignInEnabled,true);
  assert.equal((await request('/api/auth/google/start',{headers:{host:'other.test'}})).status,404);
  const cookie=await complete();
  assert.equal((await finish(cookie,{}, {origin:'https://evil.test'})).status,403);
  assert.equal((await finish(cookie,{}, {authorization:'Bearer existing-token'})).status,409);
  const r=await finish(cookie);assert.equal(r.status,200);
  const user=await me((await r.json()).token);assert.equal(user.email,'owner@gmail.com');
  assert.notEqual(user.id,ownerId);assert.equal(user.entitlement.premium,false);assert.equal(user.voiceDiagnostics,undefined);
  assert.equal(store.data.users[0].googleSubject,'google-user-123');
  assert.equal(store.data.users[0].passwordHash,undefined);
  assert.equal((await finish(cookie)).status,401);
}));
test('Google account linking needs existing password, preserves immutable account ID, memories and grants',()=>withServer(async({complete,finish,me,mock,store})=>{
  store.data.users.push({id:ownerId,email:'owner@gmail.com',name:'Existing',passwordHash:hashPassword('existing-password')});
  store.data.memories.push({userId:ownerId,content:'Saved memory'});
  const cookie=await complete();
  let r=await finish(cookie);assert.equal(r.status,409);assert.equal((await r.json()).error,'google_link_required');
  r=await finish(cookie,{password:'not-the-password'});assert.equal(r.status,401);
  assert.equal(store.data.users[0].googleSubject,undefined);
  r=await finish(cookie,{password:'existing-password'});assert.equal(r.status,200);
  const user=await me((await r.json()).token);assert.equal(user.id,ownerId);
  assert.equal(user.entitlement.premium,true);assert.equal(user.voiceDiagnostics,true);
  assert.equal(store.data.memories[0].userId,ownerId);assert.equal(store.data.users.length,1);
  mock.claims={email:'new@gmail.com'};
  r=await finish(await complete());assert.equal(r.status,200);
  assert.equal((await me((await r.json()).token)).id,ownerId);
  mock.claims={sub:'unrelated-google-user',email:'owner@gmail.com'};
  r=await finish(await complete(),{password:'existing-password'});assert.equal(r.status,409);
  assert.equal((await r.json()).error,'google_account_conflict');
}));
test('non-authoritative external Google email cannot create an ICARUS account',()=>withServer(async({mock,complete,finish,store})=>{
  mock.claims={email:'external@example.com'};
  const r=await finish(await complete());assert.equal(r.status,409);assert.equal((await r.json()).error,'google_registration_email');
  assert.equal(store.data.users.length,0);
}));

test('Google-only account can establish a local password through verified mailbox recovery and retain Google sign-in',()=>withServer(async({complete,finish,me,request,store,mail})=>{
  const created=await finish(await complete()),session=(await created.json()).token;
  const initial=await me(session);assert.equal(initial.passwordManagedByGoogle,true);
  assert.equal(store.data.users[0].recoveryEmailVerifiedFor,'owner@gmail.com');
  const post=(route,payload)=>request('/api/auth/'+route,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)});
  const begin=await post('forgot-password',{email:'owner@gmail.com'});assert.equal(begin.status,200);
  const {challengeId}=await begin.json();assert.equal(mail.length,1);
  const proof=await post('verify-recovery-code',{email:'owner@gmail.com',challengeId,code:mail[0].text.split('\n')[2]});assert.equal(proof.status,200);
  const {resetToken}=await proof.json(),password='new-local-password-123';
  assert.equal((await post('reset-password',{resetToken,password})).status,200);
  assert.equal((await request('/api/me',{headers:{authorization:'Bearer '+session}})).status,401);
  const login=await post('login',{email:'owner@gmail.com',password});assert.equal(login.status,200);
  assert.equal((await me((await login.json()).token)).id,initial.id);
  const returning=await finish(await complete());assert.equal(returning.status,200);
  assert.equal((await me((await returning.json()).token)).id,initial.id);
},{ICARUS_RECOVERY_ORIGIN:origin,ICARUS_RECOVERY_FROM:'accounts@example.test',RESEND_API_KEY:'fixture-only'}));

const androidClient='android-fixture.apps.googleusercontent.com';
const androidEnv={ICARUS_GOOGLE_ANDROID_CLIENT_IDS:androidClient};
const nativePost=(request,route,payload={},headers={})=>request('/api/auth/google/android/'+route,{
  method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(payload)
});
const namedCookie=(response,name)=>response.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0];
async function nativeStart(request){
  const res=await nativePost(request,'start');
  assert.equal(res.status,200);
  const {clientId:audience,nonce}=await res.json();
  assert.equal(audience,clientId);assert.match(nonce,/^[A-Za-z0-9_-]{43}$/);
  assert.match(res.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
  return {nonce,cookie:namedCookie(res,'__Host-icarus-google-android')};
}
function nativeJwt(nonce,claims={}){
  const now=Math.floor(Date.now()/1000);
  return jwt({iss:'https://accounts.google.com',aud:clientId,azp:androidClient,nonce,iat:now,exp:now+300,
    sub:'google-user-123',email:'owner@gmail.com',email_verified:true,name:'Owner',...claims});
}
const nativeVerify=(request,flow,claims={},headers={})=>nativePost(request,'verify',{idToken:nativeJwt(flow.nonce,claims)},{cookie:flow.cookie,...headers});
test('Android Google is independently gated and rejects noncanonical hosts and private mode',async()=>{
  await withServer(async({request})=>{
    assert.equal((await (await request('/api/auth/config')).json()).googleAndroidSignInEnabled,undefined);
    assert.equal((await nativePost(request,'start')).status,404);
  });
  await withServer(async({request})=>{
    assert.equal((await (await request('/api/auth/config')).json()).googleAndroidSignInEnabled,true);
    assert.equal((await nativePost(request,'start',{}, {host:'other.test'})).status,404);
    assert.equal((await nativePost(request,'start',{}, {origin:'https://evil.test'})).status,403);
    assert.equal((await nativePost(request,'start',{}, {authorization:'Bearer existing'})).status,409);
  },androidEnv);
});
test('Android token requires bound nonce, trusted audience, presenter, signature, verified email and one-use cookie',()=>withServer(async({request,store})=>{
  const missing=await nativeStart(request);
  assert.equal((await nativeVerify(request,missing,{}, {cookie:''})).status,401);
  for(const claims of [{aud:'wrong'},{azp:'unrelated.apps.googleusercontent.com'},{nonce:'wrong'},{email_verified:false},{iss:'https://evil.test'},{exp:1}]){
    const flow=await nativeStart(request);
    assert.equal((await nativeVerify(request,flow,claims)).status,401);
    assert.equal((await nativeVerify(request,flow)).status,401);
  }
  const bad=await nativeStart(request),token=nativeJwt(bad.nonce);
  assert.equal((await nativePost(request,'verify',{idToken:token.slice(0,token.lastIndexOf('.')+1)+'AAAA'},{cookie:bad.cookie})).status,401);
  const valid=await nativeStart(request);
  assert.equal((await nativeVerify(request,valid,{}, {origin:'https://evil.test'})).status,403);
  const proof=await nativeVerify(request,valid);
  assert.equal(proof.status,200);assert.deepEqual(await proof.json(),{ok:true});
  assert.ok(namedCookie(proof,'__Host-icarus-google-return'));
  assert.equal((await nativeVerify(request,valid)).status,401);
  assert.equal(store.data.users.length,0,'proof alone must not create an account');
},androidEnv));
test('Android Google links the original account only after password confirmation, retains memories and creator grants, and works on web afterward',()=>withServer(async({request,store,finish,me,complete})=>{
  store.data.users.push({id:ownerId,email:'owner@gmail.com',name:'Existing',passwordHash:hashPassword('existing-password')});
  store.data.memories.push({userId:ownerId,content:'Same memory'});
  const proof=await nativeVerify(request,await nativeStart(request));
  const receipt=namedCookie(proof,'__Host-icarus-google-return');
  const link=await finish(receipt);
  assert.equal(link.status,409);assert.equal((await link.json()).error,'google_link_required');
  assert.equal((await finish(receipt,{password:'wrong-password'})).status,401);
  const result=await finish(receipt,{password:'existing-password'});
  assert.equal(result.status,200);
  const {token}=await result.json(),user=await me(token);
  assert.equal(user.id,ownerId);assert.equal(user.entitlement.premium,true);assert.equal(user.voiceDiagnostics,true);
  const memoryResponse=await request('/api/memories',{headers:{authorization:'Bearer '+token}});
  assert.equal(memoryResponse.status,200);assert.equal((await memoryResponse.json()).memories[0].content,'Same memory');
  assert.equal((await finish(receipt)).status,401);
  const returning=await finish(await complete());
  assert.equal((await me((await returning.json()).token)).id,ownerId);
  const next=await nativeVerify(request,await nativeStart(request));
  assert.equal((await me((await (await finish(namedCookie(next,'__Host-icarus-google-return'))).json()).token)).id,ownerId);
  assert.equal(store.data.users.length,1);
},androidEnv));
test('new Android Google account is ordinary and does not acquire owner grants',()=>withServer(async({request,finish,me})=>{
  const proof=await nativeVerify(request,await nativeStart(request));
  const result=await finish(namedCookie(proof,'__Host-icarus-google-return'));
  assert.equal(result.status,200);
  const user=await me((await result.json()).token);
  assert.notEqual(user.id,ownerId);assert.equal(user.entitlement.premium,false);assert.equal(user.voiceDiagnostics,undefined);
},androidEnv));
