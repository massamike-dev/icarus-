import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'vite';
import {JSDOM} from 'jsdom';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const bundle=await build({root,logLevel:'silent',define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{write:false,minify:false,lib:{entry:root+'server/fixtures/memory-entry.jsx',formats:['iife'],name:'MemoryTest'}}});
const code=(Array.isArray(bundle)?bundle[0]:bundle).output.find(x=>x.type==='chunk'&&x.isEntry).code;
async function wait(fn){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail('UI did not settle');}
async function mount({local=false,failDelete=false,failReload=false,retain=false,hold=false}={}){
 const dom=new JSDOM('<div id="root"></div>',{url:'https://icarus.test/',runScripts:'outside-only'}),w=dom.window;
 let items=[{id:'one',content:'Test memory'}],reads=0,deletes=0,release;
 w.memoryLocal=local;
 w.memoryRequest=async(path,options={})=>{
  if(options.method==='DELETE'){deletes++;if(hold)await new Promise(r=>release=r);if(failDelete)throw Error('Delete unavailable');if(!retain)items=[];return {ok:true};}
  reads++;if(failReload&&reads>1)throw Error('Refresh unavailable');return {memories:items};
 };
 w.eval(code);
 const button=text=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text);
 await wait(()=>button('Forget'));
 const forget=()=>{button('Forget').focus();button('Forget').click();};
 return {dom,w,button,forget,release:()=>release(),deletes:()=>deletes,reads:()=>reads};
}
test('confirmed removal announces scope and restores focus after the last memory',async()=>{
 for(const local of [false,true]){const a=await mount({local});try{a.forget();await wait(()=>a.w.document.querySelector('[role=status]')?.textContent.includes('Memory forgotten'));assert.match(a.w.document.querySelector('[role=status]').textContent,local?/on this device/:/signed-in account/);await wait(()=>a.w.document.activeElement===a.button('Refresh memories'));assert.equal(a.button('Forget'),undefined);assert.equal(a.deletes(),1);}finally{a.dom.window.close();}}
});
test('failed deletion retains item and announces failure without claiming success',async()=>{
 const a=await mount({failDelete:true});try{a.forget();await wait(()=>a.w.document.querySelector('[role=alert]'));assert.match(a.w.document.querySelector('[role=alert]').textContent,/Delete unavailable/);assert.ok(a.button('Forget'));assert.equal(a.w.document.querySelector('[role=status]'),null);assert.equal(a.reads(),1);}finally{a.dom.window.close();}
});
test('refresh failure and retained memory never announce successful removal',async()=>{
 for(const options of [{failReload:true},{retain:true}]){const a=await mount(options);try{a.forget();await wait(()=>a.w.document.querySelector('[role=alert]'));assert.equal(a.w.document.querySelector('[role=status]'),null);assert.match(a.w.document.querySelector('[role=alert]').textContent,options.retain?/still saved/:/Refresh unavailable/);assert.equal(a.button('Refresh memories').disabled,false);}finally{a.dom.window.close();}}
});
test('pending deletion prevents duplicates and waits for refreshed evidence',async()=>{
 const a=await mount({hold:true});try{a.forget();a.button('Forget').click();await wait(()=>a.button('Forget').disabled);assert.equal(a.deletes(),1);assert.equal(a.w.document.querySelector('[role=status]'),null);a.release();await wait(()=>a.w.document.activeElement===a.button('Refresh memories'));assert.equal(a.reads(),2);}finally{a.dom.window.close();}
});
test('unmount during deletion prevents a follow-up read or focus change',async()=>{
 const a=await mount({hold:true});try{a.forget();await wait(()=>a.deletes()===1);a.w.unmountMemory();a.release();await new Promise(r=>setTimeout(r,30));assert.equal(a.reads(),1);assert.equal(a.w.document.querySelector('section'),null);}finally{a.dom.window.close();}
});
