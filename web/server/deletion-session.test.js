import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'vite';
import {JSDOM} from 'jsdom';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const bundle=await build({root,logLevel:'silent',define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{write:false,minify:false,lib:{entry:root+'server/fixtures/deletion-entry.jsx',formats:['iife'],name:'DeletionTest'}}});
const code=(Array.isArray(bundle)?bundle[0]:bundle).output.find(x=>x.type==='chunk'&&x.isEntry).code;
async function wait(fn){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}assert.fail('UI did not settle')}
async function mount({holdLookup=false,holdDelete=false,response={deleted:true},status=200}={}){
 const dom=new JSDOM('<div id="root"></div>',{url:'https://icarus.test/account-deletion',runScripts:'outside-only'}),w=dom.window,requests=[];
 let lookupDone,deleteDone;
 w.localStorage.setItem('icarus_token','account-A');
 w.fetch=async(path,options={})=>{requests.push({path,options});if(path==='/api/me'){if(holdLookup)await new Promise(r=>lookupDone=r);return {ok:true,json:async()=>({user:{id:'A',email:'a@example.test'}})}};if(holdDelete)await new Promise(r=>deleteDone=r);return {ok:status<400,status,json:async()=>response};};
 w.eval(code);await wait(()=>requests.length>0);if(!holdLookup)await wait(()=>w.document.querySelector('form'));
 const submit=()=>w.document.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 const confirm=async()=>{w.document.querySelector('input[type=checkbox]').click();await wait(()=>!w.document.querySelector('button').disabled);};
 return {dom,w,requests,submit,confirm,lookupDone:()=>lookupDone(),deleteDone:()=>deleteDone()};
}
test('deletion requires confirmation, pins displayed session and clears it on confirmed success',async()=>{
 const a=await mount();try{a.submit();assert.equal(a.requests.length,1);await a.confirm();a.submit();await wait(()=>a.w.document.body.textContent.includes('active account data were deleted'));const del=a.requests.find(r=>r.options.method==='DELETE');assert.equal(del.options.headers.authorization,'Bearer account-A');assert.equal(a.requests[0].options.headers.authorization,'Bearer account-A');assert.equal(a.w.localStorage.getItem('icarus_token'),null);}finally{a.dom.window.close()}
});
test('account switch or sign-out before confirmation submission sends no DELETE',async()=>{
 for(const token of ['account-B',null]){const a=await mount();try{await a.confirm();token?a.w.localStorage.setItem('icarus_token',token):a.w.localStorage.removeItem('icarus_token');a.submit();await wait(()=>a.w.document.querySelector('[role=alert]'));assert.match(a.w.document.querySelector('[role=alert]').textContent,/sign-in changed/);assert.equal(a.requests.some(r=>r.options.method==='DELETE'),false);assert.equal(a.w.localStorage.getItem('icarus_token'),token);assert.equal(a.w.document.querySelector('form'),null);}finally{a.dom.window.close()}}
});
test('stale identity lookup cannot offer confirmation for a previous account',async()=>{
 const a=await mount({holdLookup:true});try{a.w.localStorage.setItem('icarus_token','account-B');a.lookupDone();await wait(()=>a.w.document.querySelector('[role=alert]'));assert.equal(a.w.document.querySelector('form'),null);assert.equal(a.w.document.body.textContent.includes('a@example.test'),false);}finally{a.dom.window.close()}
});
test('late deletion success or failure cannot clear or claim deletion of a new session',async()=>{
 for(const status of [200,401,500]){const a=await mount({holdDelete:true,status});try{await a.confirm();a.submit();await wait(()=>a.requests.some(r=>r.options.method==='DELETE'));a.w.localStorage.setItem('icarus_token','account-B');a.deleteDone();await wait(()=>a.w.document.querySelector('[role=alert]'));assert.match(a.w.document.querySelector('[role=alert]').textContent,/sign-in changed/);assert.equal(a.w.localStorage.getItem('icarus_token'),'account-B');assert.equal(a.w.document.body.textContent.includes('active account data were deleted'),false);}finally{a.dom.window.close()}}
});
test('pending request announces progress and ignores duplicate submissions',async()=>{
 const a=await mount({holdDelete:true});try{await a.confirm();a.submit();a.submit();await wait(()=>a.w.document.querySelector('[role=status]'));assert.match(a.w.document.querySelector('[role=status]').textContent,/Deleting the confirmed/);assert.equal(a.requests.filter(r=>r.options.method==='DELETE').length,1);a.deleteDone();await wait(()=>a.w.localStorage.getItem('icarus_token')===null);}finally{a.dom.window.close()}
});
test('unconfirmed response retains session and exposes retry error',async()=>{
 const a=await mount({response:{ok:true}});try{await a.confirm();a.submit();await wait(()=>a.w.document.querySelector('[role=alert]'));assert.match(a.w.document.querySelector('[role=alert]').textContent,/couldn’t confirm/);assert.equal(a.w.localStorage.getItem('icarus_token'),'account-A');}finally{a.dom.window.close()}
});
test('unmounted deletion ignores late success without clearing session storage',async()=>{
 const a=await mount({holdDelete:true});try{await a.confirm();a.submit();await wait(()=>a.requests.some(r=>r.options.method==='DELETE'));a.w.unmountDeletion();a.deleteDone();await new Promise(r=>setTimeout(r,30));assert.equal(a.w.localStorage.getItem('icarus_token'),'account-A');assert.equal(a.w.document.querySelector('main'),null);}finally{a.dom.window.close()}
});
