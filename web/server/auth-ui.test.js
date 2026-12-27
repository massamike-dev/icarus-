import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'vite';
import {JSDOM} from 'jsdom';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const bundle=await build({root,logLevel:'silent',define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{write:false,minify:false,lib:{entry:root+'server/fixtures/auth-entry.jsx',formats:['iife'],name:'AuthTest'}}});
const code=(Array.isArray(bundle)?bundle[0]:bundle).output.find(x=>x.type==='chunk'&&x.isEntry).code;
async function wait(fn){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}assert.fail('UI did not settle')}
async function mount({path='/register',privateTest=false,configFailure=false,authFailure=false,hold=false,verification=false,nativeGoogle=false,googleCancel=false,googleLink=false,responseDelayMs=0}={}) {
 const dom=new JSDOM('<div id="root"></div>',{url:'https://icarus.test'+path,runScripts:'outside-only'}),w=dom.window,requests=[];
 let release;
 if(nativeGoogle){w.ICARUS_NATIVE_CHANNEL={postMessage(raw){const request=JSON.parse(raw);queueMicrotask(()=>{
  if(request.bridgeRequest==='status')w.ICARUS_NATIVE_STATUS?.(JSON.stringify({requestId:request.requestId,googleCredentialSignIn:true}));
  if(request.action==='google_credential')w.ICARUS_NATIVE_RESULT?.(JSON.stringify({requestId:request.requestId,...(googleCancel?{ok:false,error:'google_cancelled'}:{ok:true,data:{idToken:'mock-id-token'}})}));
 });}};}
 w.fetch=async(url,options={})=>{
  requests.push({url,options});
  if(responseDelayMs)await new Promise(resolve=>setTimeout(resolve,responseDelayMs));
  if(url==='/api/auth/config')return {ok:!configFailure,status:503,json:async()=>configFailure?{error:'unavailable'}:{registrationEnabled:!privateTest,privateTest,passwordRecoveryEnabled:true,...(nativeGoogle?{googleSignInEnabled:true,googleAndroidSignInEnabled:true}:{})}};
  if(url==='/api/auth/google/android/start')return {ok:true,json:async()=>({clientId:'test.apps.googleusercontent.com',nonce:'a'.repeat(43)})};
  if(url==='/api/auth/google/android/verify')return {ok:true,json:async()=>({ok:true})};
  if(googleLink&&url==='/api/auth/google/finish'&&!JSON.parse(options.body).password)return {ok:false,status:409,json:async()=>({error:'google_link_required'})};
  if(url==='/api/me')return {ok:true,json:async()=>({user:{id:'test-user'}})};
  if(hold)await new Promise(resolve=>{release=resolve});
  if(verification&&url==='/api/auth/register')return {ok:true,status:202,json:async()=>({ok:true,challengeId:'a'.repeat(32)})};
  return {ok:!authFailure,status:409,json:async()=>authFailure?{error:'Account exists'}:{token:'synthetic-token'}};
 };
 w.eval(code);await wait(()=>w.document.querySelector('form')&&!w.document.querySelector('button.primary').disabled);
 const submit=()=>w.document.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 const fill=()=>{for(const [name,value] of Object.entries({name:'Tester',email:'tester@example.test',password:'test-password-123'})){const el=w.document.querySelector(`[name=${name}]`);if(el)el.value=value;}};
 return {w,dom,requests,submit,fill,release:()=>release?.()};
}
test('register URL opens registration with persistent accessible labels and autofill semantics',async()=>{
 const a=await mount();try{
 assert.equal(a.w.document.querySelector('h1').textContent,'Create secure access');
 for(const input of a.w.document.querySelectorAll('form input'))assert.ok(input.labels.length, input.name+' has label');
 assert.equal(a.w.document.querySelector('[name=password]').autocomplete,'new-password');
 assert.ok(a.w.document.getElementById(a.w.document.querySelector('[name=password]').getAttribute('aria-describedby')));
 a.fill();a.submit();await wait(()=>a.w.authenticatedUser);
 assert.equal(a.requests.filter(x=>x.url==='/api/auth/register').length,1);
 assert.equal(a.w.authenticatedUser.id,'test-user');
 }finally{a.dom.window.close()}
});
test('root defaults to sign-in and private register URL never offers registration',async()=>{
 for(const options of [{path:'/'},{privateTest:true}]){
 const a=await mount(options);try{assert.equal(a.w.document.querySelector('[name=name]'),null);assert.equal(a.w.document.querySelector('[name=password]').autocomplete,'current-password');a.fill();a.submit();await wait(()=>a.w.authenticatedUser);assert.equal(a.requests.filter(x=>x.url==='/api/auth/register').length,0);assert.equal(a.requests.filter(x=>x.url==='/api/auth/login').length,1);}finally{a.dom.window.close()}}
});
test('validation announces an error and focuses the invalid field without sending credentials',async()=>{
 const a=await mount();try{a.submit();await wait(()=>a.w.document.querySelector('[role=alert]').textContent);assert.match(a.w.document.querySelector('[role=alert]').textContent,/valid email/);assert.equal(a.w.document.activeElement.id,'auth-email');assert.equal(a.requests.filter(x=>x.options.method==='POST').length,0);}finally{a.dom.window.close()}
});
test('pending submission is announced and duplicate submits are ignored',async()=>{
 const a=await mount({hold:true});try{a.fill();a.submit();a.submit();await wait(()=>a.w.document.querySelector('form').getAttribute('aria-busy')==='true');assert.equal(a.requests.filter(x=>x.options.method==='POST').length,1);assert.equal(a.w.document.querySelector('button.primary').disabled,true);assert.match(a.w.document.querySelector('[role=status]').textContent,/Creating/);a.release();await wait(()=>a.w.authenticatedUser);}finally{a.dom.window.close()}
});
test('server rejection is announced, preserves entries, and permits retry',async()=>{
 const a=await mount({authFailure:true});try{a.fill();a.submit();await wait(()=>a.w.document.querySelector('[role=alert]').textContent==='Account exists');assert.equal(a.w.document.querySelector('[name=email]').value,'tester@example.test');assert.equal(a.w.document.querySelector('button.primary').disabled,false);assert.equal(a.w.localStorage.getItem('icarus_token'),null);}finally{a.dom.window.close()}
});
test('config failure explains recovery without enabling registration',async()=>{
 const a=await mount({configFailure:true});try{assert.match(a.w.document.querySelector('[role=alert]').textContent,/could not be loaded/);assert.equal(a.w.document.querySelector('[name=name]'),null);assert.equal([...a.w.document.querySelectorAll('button')].some(b=>b.textContent==='Create an account'),false);}finally{a.dom.window.close()}
});

for(const responseDelayMs of [0,100,200])test(`verified signup focuses the mailbox code before issuing a session (${responseDelayMs}ms response delay)`,async()=>{
 const a=await mount({verification:true,responseDelayMs});try{
  a.fill();a.submit();await wait(()=>a.w.document.activeElement.id==='auth-code');
  assert.equal(a.w.localStorage.getItem('icarus_token'),null);
  assert.equal(a.w.document.querySelector('#auth-code').autocomplete,'one-time-code');
  assert.equal(a.w.document.activeElement.id,'auth-code');
  assert.deepEqual(JSON.parse(a.requests.find(x=>x.url==='/api/auth/register').options.body),{email:'tester@example.test'});
  a.w.document.querySelector('#auth-code').value='fos-anemos';a.submit();
  await wait(()=>a.w.authenticatedUser);
  const proof=JSON.parse(a.requests.find(x=>x.url==='/api/auth/verify-registration').options.body);
  assert.equal(proof.challengeId,'a'.repeat(32));assert.equal(proof.code,'fos-anemos');assert.equal(proof.password,'test-password-123');
 }finally{a.dom.window.close()}
});

const googleButton=w=>[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Continue with Google');
test('Android Google uses the system bridge and server proof before storing an ICARUS session',async()=>{
 const a=await mount({path:'/',nativeGoogle:true});try{
  await wait(()=>googleButton(a.w));googleButton(a.w).click();
  await wait(()=>a.w.authenticatedUser);
  assert.deepEqual(a.requests.filter(x=>x.options.method==='POST').map(x=>x.url),['/api/auth/google/android/start','/api/auth/google/android/verify','/api/auth/google/finish']);
  assert.equal(JSON.parse(a.requests.find(x=>x.url.endsWith('/verify')).options.body).idToken,'mock-id-token');
  assert.equal(a.w.localStorage.getItem('icarus_token'),'synthetic-token');
 }finally{a.dom.window.close()}
});
test('Android cancelled account chooser leaves password sign-in available and no session',async()=>{
 const a=await mount({path:'/',nativeGoogle:true,googleCancel:true});try{
  await wait(()=>googleButton(a.w));googleButton(a.w).click();
  await wait(()=>a.w.document.querySelector('[role=alert]').textContent.includes('cancelled'));
  assert.equal(a.w.localStorage.getItem('icarus_token'),null);
  assert.equal(a.requests.some(x=>x.url.endsWith('/verify')),false);
  assert.equal(googleButton(a.w).disabled,false);
 }finally{a.dom.window.close()}
});
for(const responseDelayMs of [0,100,200])test(`Android existing account linking focuses the password and reuses proof (${responseDelayMs}ms response delay)`,async()=>{
 const a=await mount({path:'/',nativeGoogle:true,googleLink:true,responseDelayMs});try{
  await wait(()=>googleButton(a.w));googleButton(a.w).click();
  await wait(()=>a.w.document.activeElement.id==='native-google-link-password');
  assert.equal(a.w.document.activeElement.id,'native-google-link-password');
  assert.equal(a.w.localStorage.getItem('icarus_token'),null);
  a.w.document.querySelector('#native-google-link-password').value='test-password-123';
  a.submit();await wait(()=>a.w.authenticatedUser);
  assert.equal(a.requests.filter(x=>x.url.endsWith('/android/start')).length,1);
  assert.equal(a.requests.filter(x=>x.url.endsWith('/finish')).length,2);
 }finally{a.dom.window.close()}
});
