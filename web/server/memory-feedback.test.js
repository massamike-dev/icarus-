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
 const dom=new JSDOM('<div id="root"></div><button id="outside">Outside</button>',{url:'https://icarus.test/',runScripts:'outside-only'}),w=dom.window;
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
 const a=await mount({hold:true});try{a.forget();a.button('Forget').click();await wait(()=>a.button('Forget').disabled);assert.equal(a.deletes(),1);assert.match(a.w.document.querySelector('[role=status]').textContent,/Forgetting memory/);a.release();await wait(()=>a.w.document.activeElement===a.button('Refresh memories'));assert.equal(a.reads(),2);}finally{a.dom.window.close();}
});
test('unmount during deletion prevents a follow-up read or focus change',async()=>{
 const a=await mount({hold:true});try{a.forget();await wait(()=>a.deletes()===1);a.w.unmountMemory();a.release();await new Promise(r=>setTimeout(r,30));assert.equal(a.reads(),1);assert.equal(a.w.document.querySelector('section'),null);}finally{a.dom.window.close();}
});

async function mountSave({local=false,fail=false,unconfirmed=false,reloadFail=false}={}){
 const dom=new JSDOM('<div id="root"></div><button id="outside">Outside</button>',{url:'https://icarus.test/',runScripts:'outside-only'}),w=dom.window;
 let posts=0,reads=0,release,items=[];
 w.memoryLocal=local;
 w.memoryRequest=async(path,options={})=>{
  if(options.method==='POST'){
   posts++;await new Promise(r=>release=r);
   if(fail)throw Error('Save unavailable');
   if(unconfirmed)return {};
   const memory={id:'saved',content:JSON.parse(options.body).content};items=[memory];return {memory};
  }
  reads++;if(reloadFail&&reads>1)throw Error('Refresh unavailable');return {memories:items};
 };
 w.eval(code);
 const button=()=>[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Remember');
 await wait(()=>button()&&!button().disabled);
 const input=w.document.querySelector('[name=content]'),form=input.form;
 input.value='Remember this detail';button().focus();
 const submit=()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 return {dom,w,input,button,submit,release:()=>release(),posts:()=>posts,reads:()=>reads};
}
test('memory save announces progress, prevents duplicate submission, then restores entry focus',async()=>{
 for(const local of [true,false]){
  const a=await mountSave({local});try{
   a.submit();a.submit();await wait(()=>a.button().disabled);
   assert.equal(a.posts(),1);
   assert.match(a.w.document.querySelector('[role=status]')?.textContent||'',/Saving memory/);
   assert.equal(a.input.form.getAttribute('aria-busy'),'true');
   a.release();await wait(()=>!a.button().disabled);
   await wait(()=>a.w.document.activeElement===a.input);assert.equal(a.input.value,'');
   assert.match(a.w.document.querySelector('[role=status]').textContent,local?/Saved on this device/:/Saved to your signed-in account/);
  }finally{a.dom.window.close();}
 }
});
test('failed or unconfirmed saves preserve the draft, announce error and restore focus',async()=>{
 for(const options of [{fail:true},{unconfirmed:true}]){
  const a=await mountSave(options);try{
   a.submit();await wait(()=>a.button().disabled);a.release();await wait(()=>!a.button().disabled);
   await wait(()=>a.w.document.activeElement===a.input);assert.equal(a.input.value,'Remember this detail');
   assert.ok(a.w.document.querySelector('[role=alert]'));assert.equal(a.w.document.querySelector('[role=status]'),null);
   assert.equal(a.posts(),1);assert.equal(a.reads(),1);
  }finally{a.dom.window.close();}
 }
});
test('confirmed save with failed refresh still restores focus without resending',async()=>{
 const a=await mountSave({reloadFail:true});try{
  a.submit();await wait(()=>a.button().disabled);a.release();await wait(()=>a.w.document.querySelector('[role=alert]'));
  await wait(()=>!a.input.disabled);await wait(()=>a.w.document.activeElement===a.input);assert.equal(a.input.value,'');
  assert.match(a.w.document.querySelector('[role=status]').textContent,/Saved to/);assert.equal(a.posts(),1);
 }finally{a.dom.window.close();}
});
test('save completion preserves focus moved outside the form',async()=>{
 const a=await mountSave();try{
  a.submit();await wait(()=>a.button().disabled);const outside=a.w.document.getElementById('outside');outside.focus();
  a.release();await wait(()=>!a.button().disabled);assert.equal(a.w.document.activeElement,outside);
 }finally{a.dom.window.close();}
});
test('unmounted save does not reload or focus its removed field',async()=>{
 const a=await mountSave();try{
  a.submit();await wait(()=>a.button().disabled);a.w.unmountMemory();
  const outside=a.w.document.getElementById('outside');outside.focus();a.release();await new Promise(r=>setTimeout(r,30));
  assert.equal(a.reads(),1);assert.equal(a.w.document.activeElement,outside);
 }finally{a.dom.window.close();}
});

test('pending removal announces progress and clears busy state after verification',async()=>{
 const a=await mount({hold:true});try{
  a.forget();await wait(()=>a.button('Forget').disabled);
  assert.match(a.w.document.querySelector('[role=status]').textContent,/Forgetting memory/);
  assert.equal(a.w.document.querySelector('.memory-list').getAttribute('aria-busy'),'true');
  a.release();await wait(()=>a.w.document.activeElement===a.button('Refresh memories'));
  assert.equal(a.w.document.querySelector('.memory-list').getAttribute('aria-busy'),'false');
 }finally{a.dom.window.close();}
});
test('removal completion preserves focus explicitly moved outside the memory list',async()=>{
 const a=await mount({hold:true});try{
  a.forget();await wait(()=>a.button('Forget').disabled);
  const outside=a.w.document.getElementById('outside');outside.focus();
  a.release();await wait(()=>a.w.document.querySelector('[role=status]')?.textContent.includes('Memory forgotten'));
  await new Promise(r=>setTimeout(r,30));assert.equal(a.w.document.activeElement,outside);
 }finally{a.dom.window.close();}
});
