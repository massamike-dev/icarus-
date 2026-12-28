import {transcribe} from './transcription.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { issueToken, authenticateToken, normalizeEmail, passwordAttempt } from './auth.js';
import { interpretCommand } from './commands.js';
import {assistantTurn, capabilities} from './assistant.js';
import {searchIntent} from './search-intent.js';
import {conversationService} from './conversation-service.js';
import { isPrivateTester, privateSessionSecret, privateTestConfig } from './private-test.js';
import { privateApkService } from './private-apk.js';
import { createRecovery } from './recovery.js';
import { entitlementFor } from './entitlements.js';
import { googleSignIn } from './google-sign-in.js';
import { integrationService } from './integration-service.js';
import {canUseChecklist, testingChecklist} from './testing-checklist.js';

const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const body = async req => { const chunks=[]; let size=0; for await (const chunk of req) { size+=chunk.length; if(size>1_000_000) throw Object.assign(new Error('request_too_large'),{status:413}); chunks.push(chunk); } return JSON.parse(Buffer.concat(chunks).toString() || '{}'); };
const bearer = req => req.headers.authorization?.replace(/^Bearer\s+/i, '');
export function voiceDiagnosticsAccess(user, env) {
  const ownerId = env.ICARUS_OWNER_USER_ID?.trim();
  return ownerId && user.id === ownerId ? {voiceDiagnostics:true} : {};
}
const safeUser = (user,env) => ({ id:user.id, email:user.email, name:user.name, ...(user.googleSubject&&!user.passwordHash?{passwordManagedByGoogle:true}:{}), ...voiceDiagnosticsAccess(user,env), entitlement:entitlementFor(user,env) });
export function createHandler({ store, env=process.env, publicDir, fetchImpl=fetch }) {
  const conversations=conversationService(store);
  const integrations=integrationService({store,env,fetchImpl});
  const privateTest = privateTestConfig(env);
  const checklist = testingChecklist(store);
  const privateApk = privateApkService({ env, fetchImpl });
  const configuredSecret = env.ICARUS_SESSION_SECRET || (!privateTest && env.NODE_ENV === 'test' ? 'test-secret-at-least-32-characters' : '');
  if (configuredSecret.length < 32) throw new Error('ICARUS_SESSION_SECRET must be at least 32 characters.');
  const secret = privateSessionSecret(configuredSecret, privateTest);
  const authenticated = async req => { const user=await authenticateToken(bearer(req),secret,store); return privateTest&&!isPrivateTester(user,privateTest)?null:user; };
  const recovery=createRecovery({store,env,privateTest,fetchImpl,authenticated,secret,safeUser:user=>safeUser(user,env)});
  const loginWindows=new Map();
  function loginLimited(req){
    const now=Date.now(), key=req.socket?.remoteAddress||'unknown';
    for(const [k,v] of loginWindows)if(v.until<=now)loginWindows.delete(k);
    let v=loginWindows.get(key);
    if(!v){if(loginWindows.size>=10000)return true;v={until:now+15*60_000,count:0};loginWindows.set(key,v);}
    return ++v.count>120;
  }
  const google=googleSignIn({store,env,privateTest,secret,fetchImpl});
  return async (req,res) => {
    res.setHeader('referrer-policy','no-referrer');
    try {
      const url=new URL(req.url,'http://localhost'); const path=url.pathname;
      if(path==='/forgot-password'||path==='/reset-password'||path==='/google-sign-in'){res.setHeader('cache-control','no-store');res.setHeader('referrer-policy','no-referrer');res.setHeader('x-robots-tag','noindex, nofollow');}
      if (path==='/api/health') return json(res,200,{ok:true,service:'icarus-api',base44:false,...(privateTest?{privateTest:true,...(/^[a-f0-9]{40}$/.test(env.RENDER_GIT_COMMIT||'')?{commitSha:env.RENDER_GIT_COMMIT}:{})}:{})});
      if (path==='/api/auth/config'&&req.method==='GET') return json(res,200,{privateTest:Boolean(privateTest),registrationEnabled:recovery.availableOn(req),passwordRecoveryEnabled:recovery.availableOn(req),passwordChangeEnabled:recovery.changeAvailableOn(req),...(recovery.origin&&!recovery.changeAvailableOn(req)&&!privateTest?{accountOrigin:recovery.origin}:{}),...(google.enabled(req)?{googleSignInEnabled:true}:{}),...(google.androidEnabled(req)?{googleAndroidSignInEnabled:true}:{})});
      if(path.startsWith('/api/auth/google/android/')&&req.method==='POST'&&loginLimited(req))return json(res,429,{error:'try_again_later'});
      if(await google.handle(req,res,path,url,{json,body})) return;
      if(await recovery.handle(req,res,path,{json,body})) return;
      if (path==='/api/auth/login' && req.method==='POST') {
        if(loginLimited(req))return json(res,429,{error:'try_again_later'});
        const input=await body(req),email=normalizeEmail(input?.email);
        if(!email||email.length>320)return json(res,401,{error:'invalid_credentials'});
        const result=await store.update(data=>{
          const user=data.users.find(u=>u.email===email);
          const allowed=user&&(!privateTest||isPrivateTester(user,privateTest))?user:null;
          const status=passwordAttempt(data,email,input?.password,allowed);
          return {status,user:status==='ok'?allowed:null};
        });
        if(result.status==='limited')return json(res,429,{error:'try_again_later'});
        if(!result.user)return json(res,401,{error:'invalid_credentials'});
        return json(res,200,{token:issueToken(result.user.id,secret,Date.now(),result.user.sessionVersion??0),user:safeUser(result.user,env)});
      }
      if(path==='/api/private-apk'||path==='/api/private-apk/metadata'){
        if(!privateTest)return json(res,404,{error:'not_found'});
        if(path==='/api/private-apk'&&req.method==='POST'){
          try{return json(res,201,await privateApk.upload(req));}
          catch(error){res.setHeader('connection','close');throw error;}
        }
        if(!await authenticated(req))return json(res,401,{error:'authentication_required'});
        if(req.method!=='GET')return json(res,405,{error:'method_not_allowed'});
        return path.endsWith('/metadata')?json(res,200,await privateApk.metadata()):await privateApk.download(res);
      }
      const user=await authenticated(req); if(path.startsWith('/api/')&&!user) return json(res,401,{error:'authentication_required'});
      if(path==='/api/voice/transcribe' && req.method==='POST') return json(res,200,await transcribe(req,env,fetchImpl));
      if(path==='/api/capabilities') return json(res,200,capabilities(env));
      if(path==='/api/me') return json(res,200,{user:{...safeUser(user,env),...(canUseChecklist(user,privateTest,await store.read())?{testingChecklist:true}:{})}});
      const checklistRoute=path.match(/^\/api\/testing-checklist(?:\/([^/]+))?$/);
      if(checklistRoute){
        if(!privateTest)return json(res,404,{error:'not_found'});
        return json(res,req.method==='POST'?201:200,await checklist(user,privateTest,req.method,checklistRoute[1],['POST','PATCH'].includes(req.method)?await body(req):{}));
      }
      if(path==='/api/entitlement'&&req.method==='GET') return json(res,200,{entitlement:entitlementFor(user,env)});
      if(path==='/api/integrations'&&req.method==='GET') return json(res,200,{integrations:await integrations.status(user.id)});
      const integrationRoute=path.match(/^\/api\/integrations\/([a-z-]+)(?:\/(connect|callback|query))?$/);
      if(integrationRoute){
        const [,id,operation]=integrationRoute;
        if(operation==='connect'&&req.method==='POST')return json(res,200,await integrations.start(user.id,id));
        if(operation==='callback'&&req.method==='POST')return json(res,200,await integrations.finish(user.id,id,await body(req)));
        if(operation==='query'&&req.method==='POST')return json(res,200,await integrations.query(user.id,id,await body(req)));
        if(!operation&&req.method==='DELETE')return json(res,200,await integrations.disconnect(user.id,id));
        return json(res,405,{error:'method_not_allowed'});
      }
      if(path==='/api/commands/interpret'&&req.method==='POST') {
        const input=await body(req), command=String(input.command||'').trim().slice(0,1000);
        if(!command)return json(res,400,{error:'command_required'});
        const produce=async(history,memories)=>{
          if(searchIntent(command)){
            const turn=await assistantTurn(history,memories,env,fetchImpl,{search:true,voice:true});
            return {...turn,action:'unknown',executionStatus:'not_executed'};
          }
          const interpreted=await interpretCommand(command,env,fetchImpl);
          if(interpreted.action!=='unknown')return {...interpreted,proposal:interpreted,reply:`Requested ${interpreted.action.replaceAll('_',' ')}${interpreted.value?' '+interpreted.value:''}. Execution is not yet confirmed.`};
          const turn=await assistantTurn(history,memories,env,fetchImpl,{voice:true});
          return {...turn,...interpreted,reply:turn.reply};
        };
        const turn=input.temporary===true?await produce([{role:'user',content:command}],[]):await conversations.savedTurn({userId:user.id,input,text:command,channel:'voice',produce});
        return json(res,200,turn);
      }
      if(/^\/api\/actions\/[^/]+\/result$/.test(path)&&req.method==='POST')return json(res,200,await conversations.reportResult(user.id,path.split('/')[3],await body(req)));
      if(path==='/api/account'&&req.method==='DELETE') { await store.update(d=>{d.users=d.users.filter(x=>x.id!==user.id);d.testingChecklist=(d.testingChecklist||[]).filter(x=>x.userId!==user.id);d.conversations=d.conversations.filter(x=>x.userId!==user.id);d.messages=d.messages.filter(x=>x.userId!==user.id);d.memories=d.memories.filter(x=>x.userId!==user.id);d.turns=(d.turns||[]).filter(x=>x.userId!==user.id);d.actionRequests=(d.actionRequests||[]).filter(x=>x.userId!==user.id);d.integrationCredentials=(d.integrationCredentials||[]).filter(x=>x.userId!==user.id);d.integrationOAuthStates=(d.integrationOAuthStates||[]).filter(x=>x.userId!==user.id);d.integrationVerification=(d.integrationVerification||[]).filter(x=>x.userId!==user.id)}); return json(res,200,{ok:true,deleted:true}); }
      if(path==='/api/memories'&&req.method==='GET') return json(res,200,{memories:(await store.read()).memories.filter(x=>x.userId===user.id)});
      if(path==='/api/memories'&&req.method==='POST') { const input=await body(req); const content=String(input.content||'').trim().slice(0,4000); if(!content)return json(res,400,{error:'content_required'}); const memory={id:randomUUID(),userId:user.id,content,createdAt:new Date().toISOString()}; await store.update(d=>d.memories.push(memory)); return json(res,201,{memory}); }
      if(path.startsWith('/api/memories/')&&req.method==='DELETE') { const id=path.split('/').pop(); await store.update(d=>{d.memories=d.memories.filter(x=>x.userId!==user.id||x.id!==id)}); return json(res,200,{ok:true}); }
      if(path==='/api/conversations'&&req.method==='GET') { const d=await store.read(); return json(res,200,{conversations:d.conversations.filter(x=>x.userId===user.id).sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt))).map(c=>({...c,messages:d.messages.filter(m=>m.conversationId===c.id)}))}); }
      if(path.startsWith('/api/conversations/')&&req.method==='DELETE') { const id=path.split('/').pop(); await store.update(d=>{const owned=d.conversations.some(c=>c.id===id&&c.userId===user.id);if(owned){d.conversations=d.conversations.filter(c=>c.id!==id);d.messages=d.messages.filter(m=>m.conversationId!==id);d.turns=(d.turns||[]).map(t=>t.response?.conversationId===id?{userId:t.userId,clientTurnId:t.clientTurnId,fingerprint:t.fingerprint,deleted:true}:t);d.actionRequests=(d.actionRequests||[]).filter(a=>a.conversationId!==id)}}); return json(res,200,{ok:true}); }
      if((path==='/api/chat'||path==='/api/functions/nativeConversationTurn')&&req.method==='POST') {
        const input=await body(req), text=String(input.message||input.command||'').trim().slice(0,12000);
        if(!text)return json(res,400,{error:'message_required'});
        const turn=await conversations.savedTurn({userId:user.id,input,text,channel:'chat',produce:(history,memories)=>assistantTurn(history,memories,env,fetchImpl,{native:input.native===true,search:input.search===true})});
        return json(res,200,turn);
      }
      if(path==='/api/chat/temporary'&&req.method==='POST') { const input=await body(req); const text=String(input.message||'').trim().slice(0,12000); if(!text)return json(res,400,{error:'message_required'}); const history=Array.isArray(input.history)?input.history.slice(-20).map(x=>({role:x.role==='assistant'?'assistant':'user',content:String(x.content||'').slice(0,12000)})):[]; history.push({role:'user',content:text}); const turn=await assistantTurn(history,[],env,fetchImpl,{native:input.native===true,search:input.search===true}); return json(res,200,{temporary:true,...turn}); }
      if(path.startsWith('/api/')) return json(res,404,{error:'not_found'});
      if(!publicDir) return json(res,404,{error:'not_found'});
      const requested=path==='/'?'index.html':normalize(path).replace(/^(\.\.(\/|\\|$))+/, ''); const file=join(publicDir,requested); try { const content=await readFile(file); const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'}; res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'}); return res.end(content); } catch { const content=await readFile(join(publicDir,'index.html')); res.writeHead(200,{'content-type':'text/html'}); return res.end(content); }
    } catch(error) { return json(res,error.status||500,{error:error.status?error.message:'internal_error'}); }
  };
}
