import React,{useEffect,useRef,useState} from 'react';
import {api,isLocalMode} from './local-core.js';
import {IntelligenceMode} from './intelligence-mode.jsx';

export function Memory({request=api,local=isLocalMode(),onStartChat}){
  const [items,setItems]=useState([]),[phase,setPhase]=useState('loading'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[saving,setSaving]=useState(false),[removing,setRemoving]=useState(false);
  const [query,setQuery]=useState('');
  const memoryField=useRef(null),focusAfterSave=useRef(false),alive=useRef(false),locked=useRef(false),searchField=useRef(null),refreshButton=useRef(null),focusAfterRemoval=useRef(false);
  const load=async()=>{
    setPhase('loading');setError('');
    try{const result=await request('/memories');
      if(!Array.isArray(result.memories)||!result.memories.every(m=>m&&typeof m.id==='string'&&typeof m.content==='string'))throw Error('Saved memories could not be read. Try again without clearing app data.');
      if(alive.current){setItems(result.memories);setPhase('ready');}return result.memories;
    }catch(e){if(alive.current){setError(e.message);setPhase('error');}return false;}
  };
  useEffect(()=>{alive.current=true;load();return()=>{alive.current=false;};},[request]);
  useEffect(()=>{
    if(busy||!focusAfterRemoval.current)return;
    const trigger=focusAfterRemoval.current;focusAfterRemoval.current=false;
    // Recover focus lost with the removed button; respect navigation while waiting.
    if(document.activeElement===document.body||document.activeElement===trigger)refreshButton.current?.focus();
  },[busy]);
  useEffect(()=>{
    if(busy||!focusAfterSave.current)return;
    focusAfterSave.current=false;
    const input=memoryField.current,active=document.activeElement;
    // Return to entry after a save, but respect navigation elsewhere while waiting.
    if(active===document.body||input?.form?.contains(active))input?.focus();
  },[busy]);
  const add=async event=>{
    event.preventDefault();if(locked.current)return;
    const input=event.currentTarget.elements.content,content=input.value.trim();
    if(!content){setError('Enter something to remember.');input.focus();return;}
    locked.current=true;setBusy(true);setSaving(true);setError('');setNotice('');
    try{const result=await request('/memories',{method:'POST',body:JSON.stringify({content})});
      if(!result.memory||typeof result.memory.id!=='string'||result.memory.content!==content)throw Error('The save was not confirmed. Refresh before trying again.');
      if(!alive.current)return;
      input.value='';setQuery('');setNotice(local?'Saved on this device.':'Saved to your signed-in account.');await load();
    }catch(e){if(alive.current)setError(e.message);}finally{locked.current=false;if(alive.current){focusAfterSave.current=true;setSaving(false);setBusy(false);}}
  };
  const remove=async (id,trigger)=>{
    if(locked.current)return;locked.current=true;setBusy(true);setRemoving(true);setError('');setNotice('');
    try{await request(`/memories/${encodeURIComponent(id)}`,{method:'DELETE'});
      if(!alive.current)return;
      const remaining=await load();
      if(!alive.current||remaining===false)return;
      if(remaining.some(item=>item.id===id))throw Error('This memory is still saved. Refresh before trying again.');
      setNotice(local?'Memory forgotten on this device.':'Memory forgotten from your signed-in account.');
      focusAfterRemoval.current=trigger;
    }
    catch(e){if(alive.current)setError(e.message);}finally{locked.current=false;if(alive.current){setRemoving(false);setBusy(false);}}
  };
  const matches=items.filter(item=>item.content.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="workspace memory-workspace"><p className="eyebrow">{local?'ON-DEVICE MEMORY':'ACCOUNT MEMORY'}</p><h1>Your context, under your control.</h1>
    <p>{local?'These memories stay on this phone. Memories saved in your account appear after sign-in to the same cloud workspace.':'These memories belong to your signed-in account. On-device memories remain separate.'}</p>
    <p>Use Remember to save a detail explicitly. Ordinary chats do not automatically become saved memories.</p>
    <form noValidate className="memory-add" aria-busy={saving} onSubmit={add}><input ref={memoryField} name="content" maxLength={4000} aria-label="Something ICARUS should remember" placeholder="Something ICARUS should remember" disabled={busy} required/><button className="primary" disabled={busy||phase!=='ready'}>Remember</button></form>
    {(saving||removing||notice)&&<p role="status">{saving?'Saving memory…':removing?'Forgetting memory…':notice}</p>}{error&&<div className="error" role="alert">{error}</div>}
    {phase==='ready'&&items.length>0&&<div className="workspace-filter">
      <input ref={searchField} type="text" aria-label="Search memories" placeholder="Search memories" value={query} onChange={event=>setQuery(event.target.value)}/>
      {query&&<button className="secondary" onClick={()=>{setQuery('');searchField.current?.focus();}}>Clear search</button>}
    </div>}
    <div className="memory-list" aria-busy={phase==='loading'||removing}>{phase==='loading'?<p role="status">Loading saved memories…</p>:phase==='ready'&&items.length===0?<div className="empty">{local?'No memories saved on this device yet.':'No memories saved in this account yet.'}</div>:null}
      {phase==='ready'&&items.length>0&&matches.length===0&&<p role="status">No matching memories.</p>}
      {phase==='ready'&&matches.map(item=><article key={item.id}><p>{item.content}</p><div className="workspace-shortcuts">
        {onStartChat&&<button disabled={busy} onClick={()=>onStartChat(item.content)} aria-label={`Use in Chat: ${item.content}`}>Use in Chat</button>}
        <button disabled={busy} onClick={event=>remove(item.id,event.currentTarget)} aria-label={`Forget ${item.content}`}>Forget</button>
      </div></article>)}
    </div><button ref={refreshButton} className="secondary" disabled={busy||phase==='loading'} onClick={load}>Refresh memories</button>
    {local&&<IntelligenceMode/>}
  </section>;
}
