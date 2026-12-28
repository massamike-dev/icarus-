import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { issueToken, passwordAttempt } from './auth.js';

const START='/api/auth/google/start', CALLBACK='/api/auth/google/callback', FINISH='/api/auth/google/finish';
const NATIVE_START='/api/auth/google/android/start', NATIVE_VERIFY='/api/auth/google/android/verify';
const NATIVE_COOKIE='__Host-icarus-google-android';
const STATE_COOKIE='__Host-icarus-google-state', RETURN_COOKIE='__Host-icarus-google-return';
const TTL=10*60*1000, MAX_PENDING=512;
const random=()=>randomBytes(32).toString('base64url');
const sha256=value=>createHash('sha256').update(value).digest('base64url');
const fail=(status,message)=>Object.assign(new Error(message),{status});
const cookie=(name,value='',age=0)=>`${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
function readCookie(req,name){
  const values=String(req.headers.cookie||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(name+'='));
  return values.length===1?values[0].slice(name.length+1):'';
}
const redirect=(res,location,cookies=[])=>{
  res.writeHead(303,{'location':location,'cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','set-cookie':cookies});res.end();
};
export function googleSignInConfig(env,privateTest){
  if(privateTest)return null;
  const clientId=String(env.ICARUS_GOOGLE_CLIENT_ID||'').trim(),clientSecret=String(env.ICARUS_GOOGLE_CLIENT_SECRET||'').trim();
  try{
    const raw=String(env.ICARUS_GOOGLE_AUTH_ORIGIN||''),origin=new URL(raw);
    if(origin.protocol!=='https:'||origin.origin!==raw||!clientId.endsWith('.apps.googleusercontent.com')||!clientSecret)return null;
    return {clientId,clientSecret,origin:origin.origin,host:origin.host,redirectUri:origin.origin+CALLBACK};
  }catch{return null;}
}
function getJwtParts(token) {
  if(typeof token!=='string'||token.length>16000)throw Error('invalid_id_token');
  const parts=token.split('.');
  if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error('invalid_id_token');
  const [header,payload,signature]=parts;
  return {header:JSON.parse(Buffer.from(header,'base64url')),claims:JSON.parse(Buffer.from(payload,'base64url')),signed:header+'.'+payload,signature:Buffer.from(signature,'base64url')};
}
function validClaimString(value,max){return typeof value==='string'&&value.length>0&&value.length<=max;}
async function googleIdentity(token,{clientId,nonce,now,getKeys,presenters=[clientId]}){
  const {header,claims,signed,signature}=getJwtParts(token);
  if(header.alg!=='RS256'||!validClaimString(header.kid,200)||header.crit!==undefined)throw Error('invalid_token_header');
  const key=(await getKeys(header.kid)).find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
  if(!key||!verify('RSA-SHA256',Buffer.from(signed),createPublicKey({key,format:'jwk'}),signature))throw Error('invalid_token_signature');
  const seconds=Math.floor(now()/1000);
  if(!['accounts.google.com','https://accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||
    (claims.azp!==undefined&&!presenters.includes(claims.azp))||claims.nonce!==nonce||
    !Number.isFinite(claims.exp)||claims.exp<=seconds||!Number.isFinite(claims.iat)||claims.iat>seconds+60||claims.iat<seconds-600||
    !validClaimString(claims.sub,255)||claims.email_verified!==true||!validClaimString(claims.email,320)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email))throw Error('invalid_token_claims');
  const email=claims.email.trim().toLowerCase();
  return {sub:claims.sub,email,name:(typeof claims.name==='string'?claims.name.trim().slice(0,80):'')||email.split('@')[0].slice(0,80),
    authoritativeEmail:email.endsWith('@gmail.com')||email.endsWith('@googlemail.com')||validClaimString(claims.hd,253)};
}
export function googleSignIn({store,env,privateTest,secret,fetchImpl=fetch,now=Date.now}){
  const config=googleSignInConfig(env,privateTest),starts=new Map(),returns=new Map(),nativeStarts=new Map();
  const androidIds=String(env.ICARUS_GOOGLE_ANDROID_CLIENT_IDS||'').split(',').map(id=>id.trim()).filter(id=>/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id));
  let cachedKeys=[],keysUntil=0,keysRequest=null;
  const enabled=req=>Boolean(config&&req.headers.host===config.host);
  const androidEnabled=req=>enabled(req)&&androidIds.length>0;
  const validPost=req=>req.headers.origin===config.origin&&/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||''));
  const signedIn=req=>/^Bearer\s+\S/i.test(String(req.headers.authorization||''));
  function prune(map){for(const [key,item] of map)if(item.expires<=now())map.delete(key);}
  function reserve(map){prune(map);if(map.size>=MAX_PENDING)throw fail(429,'google_sign_in_busy');}
  // Unknown attacker-supplied key IDs must not force outbound requests.
  async function getKeys(){
    if(now()<keysUntil)return cachedKeys;
    if(!keysRequest)keysRequest=(async()=>{
      const response=await fetchImpl('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error('google_keys_unavailable');
      const data=await response.json();
      if(!Array.isArray(data.keys)||data.keys.length>30)throw Error('google_keys_invalid');
      cachedKeys=data.keys;keysUntil=now()+60000;return cachedKeys;
    })().finally(()=>{keysRequest=null;});
    return keysRequest;
  }
  async function handle(req,res,path,url,{json,body}){
    if(![START,CALLBACK,FINISH,NATIVE_START,NATIVE_VERIFY].includes(path))return false;
    res.setHeader('cache-control','no-store');res.setHeader('referrer-policy','no-referrer');
    if(!enabled(req)){json(res,404,{error:'google_sign_in_unavailable'});return true;}
    // Android Credential Manager produces an ID token for the same web
    // audience. The official origin owns a separate one-use nonce cookie.
    // No Google password, provider access token or client secret crosses the bridge.
    if(path===NATIVE_START||path===NATIVE_VERIFY){
      if(!androidEnabled(req)){json(res,404,{error:'google_sign_in_unavailable'});return true;}
      if(req.method!=='POST'){json(res,405,{error:'method_not_allowed'});return true;}
      if(!validPost(req)){json(res,403,{error:'google_origin_required'});return true;}
      if(signedIn(req)){json(res,409,{error:'google_sign_out_first'});return true;}
      if(path===NATIVE_START){
        const input=await body(req);
        const previous=readCookie(req,NATIVE_COOKIE);if(previous)nativeStarts.delete(previous);
        const previousReturn=readCookie(req,RETURN_COOKIE);if(previousReturn)returns.delete(previousReturn);
        reserve(nativeStarts);const key=random(),nonce=random();
        nativeStarts.set(key,{nonce,continuation:input?.continue==='account-deletion'?'account-deletion':'',expires:now()+TTL});
        res.setHeader('set-cookie',[cookie(NATIVE_COOKIE,key,600),cookie(RETURN_COOKIE)]);
        json(res,200,{clientId:config.clientId,nonce});return true;
      }
      const key=readCookie(req,NATIVE_COOKIE),item=nativeStarts.get(key);
      // Consume before token parsing / network I/O. Every retry needs a new nonce.
      nativeStarts.delete(key);res.setHeader('set-cookie',cookie(NATIVE_COOKIE));
      if(!item||item.expires<=now()){json(res,401,{error:'google_restart'});return true;}
      const input=await body(req);
      try{
        const identity=await googleIdentity(input?.idToken,{clientId:config.clientId,nonce:item.nonce,now,getKeys,presenters:[config.clientId,...androidIds]});
        reserve(returns);const receipt=random();
        returns.set(receipt,{identity,continuation:item.continuation,expires:now()+TTL,attempts:0,busy:false,native:true});
        res.setHeader('set-cookie',[cookie(NATIVE_COOKIE),cookie(RETURN_COOKIE,receipt,600)]);
        json(res,200,{ok:true});
      }catch{json(res,401,{error:'google_restart'});}
      return true;
    }
    if(path===START&&req.method==='GET'){
      reserve(starts);const state=random(),nonce=random(),verifier=random();
      const continuation=url.searchParams.get('continue')==='account-deletion'?'account-deletion':'';
      const previous=readCookie(req,STATE_COOKIE);if(previous)starts.delete(previous);
      const previousReturn=readCookie(req,RETURN_COOKIE);if(previousReturn)returns.delete(previousReturn);
      starts.set(state,{nonce,verifier,continuation,expires:now()+TTL});
      const target=new URL('https://accounts.google.com/o/oauth2/v2/auth');
      target.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUri,response_type:'code',scope:'openid email profile',state,nonce,code_challenge:sha256(verifier),code_challenge_method:'S256',prompt:'select_account'});
      redirect(res,target.href,[cookie(STATE_COOKIE,state,600),cookie(RETURN_COOKIE)]);return true;
    }
    if(path===CALLBACK&&req.method==='GET'){
      const state=url.searchParams.get('state'),fromCookie=readCookie(req,STATE_COOKIE);
      const item=state&&state===fromCookie?starts.get(state):null;
      if(item)starts.delete(state); // single-use before any network call
      const cleared=[cookie(STATE_COOKIE),cookie(RETURN_COOKIE)];
      if(!item||item.expires<=now()||url.searchParams.has('error')||!validClaimString(url.searchParams.get('code'),4096)){
        redirect(res,'/google-sign-in?status=restart',cleared);return true;
      }
      try{
        reserve(returns);
        const response=await fetchImpl('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:url.searchParams.get('code'),client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirectUri,grant_type:'authorization_code',code_verifier:item.verifier}),redirect:'error',signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw Error('google_exchange_failed');
        const tokenResponse=await response.json();
        const identity=await googleIdentity(tokenResponse.id_token,{clientId:config.clientId,nonce:item.nonce,now,getKeys});
        const key=random();reserve(returns);returns.set(key,{identity,continuation:item.continuation,expires:now()+TTL,attempts:0,busy:false});
        redirect(res,'/google-sign-in?status=ready',[cookie(STATE_COOKIE),cookie(RETURN_COOKIE,key,600)]);
      }catch{redirect(res,'/google-sign-in?status=restart',cleared);}
      return true;
    }
    if(path===FINISH&&req.method==='POST'){
      if(req.headers.origin!==config.origin||!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||''))){json(res,403,{error:'google_origin_required'});return true;}
      if(/^Bearer\s+\S/i.test(String(req.headers.authorization||''))){json(res,409,{error:'google_sign_out_first'});return true;}
      const key=readCookie(req,RETURN_COOKIE),entry=returns.get(key);
      if(!entry||entry.expires<=now()||entry.attempts>=5||(entry.native&&!androidEnabled(req))){returns.delete(key);res.setHeader('set-cookie',cookie(RETURN_COOKIE));json(res,401,{error:'google_restart'});return true;}
      if(entry.busy){json(res,409,{error:'google_sign_in_busy'});return true;}
      entry.busy=true;
      try{
        const input=await body(req),identity=entry.identity;
        if(typeof input?.password!=='undefined'&&(typeof input.password!=='string'||input.password.length>1024)){json(res,400,{error:'google_invalid_password'});return true;}
        const result=await store.update(data=>{
          const recordVerifiedEmail=user=>{
            if(identity.authoritativeEmail&&user.email===identity.email){
              user.recoveryEmailVerifiedFor=user.email;user.recoveryEmailVerifiedAt=new Date(now()).toISOString();
            }
            return {user};
          };
          const linked=data.users.find(u=>u.googleSubject===identity.sub);
          if(linked)return recordVerifiedEmail(linked);
          const existing=data.users.find(u=>u.email===identity.email);
          if(existing){
            if(existing.googleSubject)return {error:'google_account_conflict'};
            if(!input?.password)return {error:'google_link_required'};
            ++entry.attempts;
            const attempt=passwordAttempt(data,identity.email,input.password,existing,now());
            if(attempt!=='ok')return {error:attempt==='limited'?'try_again_later':'google_invalid_password'};
            existing.googleSubject=identity.sub;
            existing.googleLinkedAt=new Date(now()).toISOString();
            return recordVerifiedEmail(existing);
          }
          if(!identity.authoritativeEmail)return {error:'google_registration_email'};
          const user={id:randomUUID(),email:identity.email,name:identity.name,googleSubject:identity.sub,googleLinkedAt:new Date(now()).toISOString(),createdAt:new Date(now()).toISOString()};
          data.users.push(user);return recordVerifiedEmail(user);
        });
        if(!result.user){json(res,result.error==='google_invalid_password'?401:result.error==='try_again_later'?429:409,{error:result.error});return true;}
        returns.delete(key);res.setHeader('set-cookie',cookie(RETURN_COOKIE));
        json(res,200,{token:issueToken(result.user.id,secret,now(),result.user.sessionVersion??0),continue:entry.continuation});return true;
      }finally{entry.busy=false;}
    }
    json(res,405,{error:'method_not_allowed'});return true;
  }
  return {enabled,androidEnabled,handle};
}
