import React,{useEffect,useRef,useState} from 'react';
import {readDeviceStatus,subscribeNative} from './device-actions';
import {getNativeTransport} from './native-transport.js';
import {useCharacter} from './companion-appearance.jsx';
import {LilIcarus3D} from './lil-icarus-3d.jsx';
import {PresenceFrame, PresenceMark} from './icarus-presence.jsx';
import './companion.css';
import {Mic, MicOff} from 'lucide-react';

const preferenceKey='icarus_companion_preferences';
const activeStages=new Set(['STARTING','RECOVERING','REARMING','PREPARING_VOICE','INITIALIZING_VOICE','ACKNOWLEDGING','STARTING_CAPTURE','CAPTURING','AWAITING_CONFIRMATION','LISTENING_FOR_CANCEL','FINALIZING_APP_LAUNCH','INTERPRETING','EXECUTING','SPEAKING']);
const companionMotions=new Set(['idle','preparing','listening','thinking','speaking','confirm','error']);
const stages={
  STARTING:['preparing','Starting the wake listener.'],
  RECOVERING:['preparing','Restarting the wake microphone after an interruption.'],
  REARMING:['preparing','Restarting the wake microphone after your command.'],
  LISTENING:['idle','Waiting for “Hey ICARUS.”'],
  PREPARING_VOICE:['preparing','Preparing my voice.'],
  INITIALIZING_VOICE:['preparing','Starting speech.'],
  ACKNOWLEDGING:['speaking','Acknowledging your request.'],
  STARTING_CAPTURE:['preparing','Opening the command microphone.'],
  CAPTURING:['listening','Listening to your command.'],
  AWAITING_CONFIRMATION:['listening','Say yes to confirm the action ICARUS read out, or cancel.'],
  LISTENING_FOR_CANCEL:['listening','Say cancel now to stop the pending app launch.'],
  FINALIZING_APP_LAUNCH:['thinking','Finishing the cancellation check.'],
  INTERPRETING:['thinking','Understanding your command.'],
  EXECUTING:['thinking','Carrying out your request.'],
  SPEAKING:['speaking','Speaking.'],
  MICROPHONE_BLOCKED:['error','Android is blocking microphone input. Check Voice for help.'],
  AUDIO_STALLED:['error','Microphone input has stalled. Check Voice for help.'],
  ERROR:['error','Voice needs attention. Check Voice for details.'],
  STOPPED:['idle','Hands-free is stopped. Enable it in Voice.'],
};
function preferences(){try{const p=JSON.parse(localStorage.getItem(preferenceKey));return{hidden:p?.hidden===true,side:p?.side==='left'?'left':'right'};}catch{return{hidden:false,side:'right'};}}
function decode(raw){try{const p=typeof raw==='string'?JSON.parse(raw):raw;return p&&typeof p==='object'&&!Array.isArray(p)?p:null;}catch{return null;}}
function voiceView(status,available){
  if(!available)return{phase:'idle',label:'Open the installed Android app for voice controls.',canTalk:false};
  const wake=status?.wakeWord;
  if(!wake)return{phase:'idle',label:'Voice status is unavailable. Open Voice to check the connection.',canTalk:false};
  if(wake.permissionGranted===false)return{phase:'error',label:'Allow microphone access in Android settings.',canTalk:false};
  if(wake.enabled!==true)return{phase:'idle',label:'Enable hands-free in Voice, then tap Talk now.',canTalk:false};
  if(wake.listenerState==='LISTENING'){
    // The native state can lag behind the recorder during a handoff.
    if(wake.commandTurnActive===true)return{phase:'preparing',label:'Voice turn in progress.',canTalk:false};
    if(wake.microphoneSilenced===true)return{phase:'error',label:stages.MICROPHONE_BLOCKED[1],canTalk:false};
    if(wake.audioAgeMs>5000)return{phase:'error',label:stages.AUDIO_STALLED[1],canTalk:false};
    const ready=status.connected===true&&wake.permissionGranted===true&&wake.engineRunning===true&&
      wake.recorderActive===true&&wake.audioReceived===true&&wake.microphoneSilenced===false&&
      Number.isFinite(wake.audioAgeMs)&&wake.audioAgeMs>=0;
    return{phase:'idle',ready,label:ready?stages.LISTENING[1]:'Waiting for microphone input.',
      canTalk:status.connected===true&&wake.talkNowSupported===true};
  }
  const [phase,label]=stages[wake.listenerState]||['idle','Voice status is unknown. Check Voice for details.'];
  return{phase,label,canTalk:status.connected===true&&wake.talkNowSupported===true&&Object.hasOwn(stages,wake.listenerState)&&!activeStages.has(wake.listenerState)&&wake.listenerState!=='STOPPED'};
}

// This single companion belongs to the authenticated shell. It displays native
// state; opening, moving or restoring it never requests microphone access.
export function IcarusCompanion({onNavigate,presentation='floating'}){
  const head = useCharacter() === 'light';
  const characterName = head ? 'Little Light' : 'Lil ICARUS';
  const[prefs,setPrefs]=useState(preferences),[open,setOpen]=useState(false),[tucked,setTucked]=useState(false);
  const[status,setStatus]=useState(null),[available,setAvailable]=useState(Boolean(getNativeTransport()));
  const[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[modelReady,setModelReady]=useState(false),[modelFailed,setModelFailed]=useState(false),[posterFailed,setPosterFailed]=useState(false),[activityMotion,setActivityMotion]=useState(null);
  useEffect(()=>{setPosterFailed(false);setModelReady(false);},[head]);
  const dock=useRef(null),figure=useRef(null),restore=useRef(null),pending=useRef(null),timeout=useRef(null),activityTimeout=useRef(null),mounted=useRef(false);
  const currentStatus=useRef(null),visible=useRef(false),refresh=useRef(()=>{}),focusAfterHide=useRef(false);
  visible.current=!prefs.hidden&&(!tucked||presentation==='dashboard');
  const updateStatus=value=>{currentStatus.current=value;setStatus(value);};

  useEffect(()=>{try{localStorage.setItem(preferenceKey,JSON.stringify(prefs));}catch{/* Preferences remain usable for this session. */}},[prefs]);
  useEffect(()=>{
    const activity=event=>{
      clearTimeout(activityTimeout.current);
      const next=event.detail?.motion;
      if(next==null){setActivityMotion(null);return;}
      if(!companionMotions.has(next))return;
      setActivityMotion(next);
      const duration=Number(event.detail?.duration)||0;
      if(duration>0)activityTimeout.current=setTimeout(()=>setActivityMotion(null),duration);
    };
    window.addEventListener('icarus-companion-motion',activity);
    return()=>{clearTimeout(activityTimeout.current);window.removeEventListener('icarus-companion-motion',activity);};
  },[]);
  useEffect(()=>{if(focusAfterHide.current){(prefs.hidden?restore:figure).current?.focus();focusAfterHide.current=false;}},[prefs.hidden]);
  useEffect(()=>{
    mounted.current=true;
    let revision=0;
    const isVisible=()=>visible.current&&document.visibilityState!=='hidden';
    const refreshStatus=async()=>{
      if(!isVisible())return;
      const requestRevision=++revision,bridge=getNativeTransport();
      setAvailable(Boolean(bridge));
      if(!bridge){updateStatus(null);return;}
      const value=await readDeviceStatus();
      if(mounted.current&&isVisible()&&requestRevision===revision&&getNativeTransport()===bridge)updateStatus(value);
    };
    refresh.current=refreshStatus;
    const removeStatus=subscribeNative(window,'status',raw=>{
      if(!isVisible())return;
      const value=decode(raw);
      if(value?.connected===true&&value?.wakeWord&&getNativeTransport())updateStatus(value);
    });
    const removeResult=subscribeNative(window,'result',raw=>{
      const value=decode(raw);
      if(!pending.current||value?.requestId!==pending.current)return;
      clearTimeout(timeout.current);pending.current=null;setBusy(false);
      if(value.ok===true&&!value.error&&value.data?.requestAccepted===true){
        updateStatus(null);
        setMessage('Android accepted Talk now. Wait for the acknowledgement, then speak.');
      }else setMessage('Android could not start the voice turn. Check Voice, then try again.');
      refreshStatus();
    });
    const checkFocus=()=>{
      const element=document.activeElement;
      const editing=Boolean(element?.matches?.('input,textarea,select,[contenteditable="true"]')||element?.closest?.('[contenteditable="true"]'));
      setTucked(editing);
      if(editing){if(presentation!=='dashboard')visible.current=false;setOpen(false);}
    };
    const focusOut=()=>queueMicrotask(()=>{if(mounted.current)checkFocus();});
    const visibility=()=>{if(document.visibilityState==='hidden'){revision++;updateStatus(null);}else refreshStatus();};
    document.addEventListener('focusin',checkFocus);
    document.addEventListener('focusout',focusOut);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('icarus-native-ready',refreshStatus);
    checkFocus();refreshStatus();
    const timer=setInterval(refreshStatus,2000);
    return()=>{
      mounted.current=false;revision++;pending.current=null;clearTimeout(timeout.current);clearInterval(timer);
      removeStatus();removeResult();document.removeEventListener('focusin',checkFocus);document.removeEventListener('focusout',focusOut);
      document.removeEventListener('visibilitychange',visibility);window.removeEventListener('icarus-native-ready',refreshStatus);
    };
  },[]);
  useEffect(()=>{if(!prefs.hidden&&(!tucked||presentation==='dashboard'))refresh.current();else updateStatus(null);},[prefs.hidden,tucked,presentation]);
  useEffect(()=>{
    if(!open)return;
    const close=event=>{
      if(event.type==='keydown'&&event.key==='Escape'){setOpen(false);figure.current?.focus();}
      else if(event.type==='pointerdown'&&!dock.current?.contains(event.target))setOpen(false);
    };
    document.addEventListener('keydown',close);document.addEventListener('pointerdown',close);
    return()=>{document.removeEventListener('keydown',close);document.removeEventListener('pointerdown',close);};
  },[open]);

  const talk=()=>{
    if(pending.current||!voiceView(currentStatus.current,Boolean(getNativeTransport())).canTalk)return;
    const bridge=getNativeTransport(),requestId=crypto.randomUUID();
    pending.current=requestId;setBusy(true);setMessage('Requesting a voice turn…');
    timeout.current=setTimeout(()=>{
      if(!mounted.current||pending.current!==requestId)return;
      pending.current=null;setBusy(false);updateStatus(null);
      setMessage('Android did not confirm Talk now. Check Voice before trying again.');refresh.current();
    },5000);
    try{bridge.postMessage(JSON.stringify({action:'start_voice_turn',arguments:{},requestId}));}
    catch{clearTimeout(timeout.current);pending.current=null;setBusy(false);updateStatus(null);setMessage('The Android connection is unavailable. Open Voice to check it.');}
  };
  const view=voiceView(status,available);
  const wake = status?.wakeWord;
  let cue = 'Status unavailable';
  if (available && status?.connected && wake) {
    if (wake.permissionGranted === false || wake.enabled === false || wake.listenerState === 'STOPPED') cue = 'Mic off';
    else if (view.phase === 'error') cue = 'Check microphone';
    else if (view.ready) cue = 'Ready';
    else if (wake.listenerState === 'RECOVERING' || wake.listenerState === 'REARMING') cue = 'Restarting';
    else if (wake.listenerState === 'LISTENING' && view.phase === 'idle') cue = 'Waiting';
    else cue = {listening:'Listening', preparing:'Starting', thinking:'Working', speaking:'Speaking'}[view.phase] || cue;
  }
  const CueIcon = cue === 'Mic off' ? MicOff : Mic;
  // Native voice state takes priority over chat animation. Acceptance of Talk now
  // is not completion and must never mask an error or cancellation instruction.
  const motion=view.phase!=='idle'?view.phase:(activityMotion||(busy?'preparing':'idle'));
  const hide=()=>{focusAfterHide.current=true;setOpen(false);setPrefs(p=>({...p,hidden:true}));};
  const show=()=>{focusAfterHide.current=true;setPrefs(p=>({...p,hidden:false}));};
  return <div ref={dock} className={`icarus-companion companion-${prefs.side} companion-${presentation}`} data-phase={view.phase} data-motion={motion} hidden={tucked&&presentation!=='dashboard'}>
    {prefs.hidden?<button ref={restore} type="button" className="companion-restore" onClick={show} aria-label="Show ICARUS companion"><PresenceMark/>ICARUS</button>:<>
      {open&&<section className="companion-panel" id="icarus-companion-panel" aria-labelledby="icarus-companion-title">
        <div className="companion-heading"><h2 id="icarus-companion-title">ICARUS</h2><button type="button" className="companion-close" onClick={()=>{setOpen(false);figure.current?.focus();}} aria-label="Close ICARUS companion panel">×</button></div>
        <p className="companion-status" role="status">{view.label}</p>
        <button type="button" className="companion-talk" disabled={!view.canTalk||busy} aria-busy={busy} onClick={talk}>Talk now</button>
        {message&&<p className="companion-feedback" role="status">{message}</p>}
        {available&&status?.wakeWord&&status.wakeWord.talkNowSupported!==true&&<p className="companion-help">Talk now needs the updated Android build.</p>}
        <button type="button" className="companion-voice" onClick={()=>{setOpen(false);onNavigate('voice');}}>Open Voice controls</button>
        <div className="companion-tools"><button type="button" onClick={()=>setPrefs(p=>({...p,side:'left'}))} disabled={prefs.side==='left'} aria-label="Move ICARUS to the left">← Left</button><button type="button" onClick={()=>setPrefs(p=>({...p,side:'right'}))} disabled={prefs.side==='right'} aria-label="Move ICARUS to the right">Right →</button><button type="button" onClick={hide}>Hide ICARUS</button></div>
      </section>}
      <button ref={figure} type="button" className="companion-figure" onClick={()=>setOpen(value=>!value)} aria-label="Open ICARUS companion" aria-expanded={open} aria-controls="icarus-companion-panel" title={characterName + ' voice and controls'}>
        <PresenceFrame motion={motion}/>
        {!head&&presentation!=='dashboard'&&!modelFailed&&<LilIcarus3D motion={motion} onReady={()=>setModelReady(true)} onError={()=>setModelFailed(true)}/>}
        {!posterFailed&&(head||presentation==='dashboard'||!modelReady||modelFailed)&&<img className={head?"companion-poster little-light-portrait":"companion-poster"} src={head?'/brand/little-light.webp':presentation==='dashboard'?'/brand/lil-icarus-soft-gold.webp':'/brand/icarus-companion.png'} alt="" width="96" height="112" onError={()=>setPosterFailed(true)}/>}
        {posterFailed&&<img className="companion-fallback-crest" src="/brand/icarus-crest.svg" alt=""/>}
        {presentation!=='dashboard'&&<span className="companion-dock-label" aria-hidden="true">{characterName} · Voice & controls</span>}
      </button>
      {presentation==='dashboard'&&<div className="dashboard-voice">
        {available && <div className="dashboard-mic-cue" data-listening={cue === 'Listening'} role="status">
          <CueIcon aria-hidden="true"/><strong>{cue}</strong>
        </div>}
        <p className="companion-caption">Tap {characterName} for voice & controls</p>
        <button type="button" className="dashboard-talk" aria-label="Talk now from Home" disabled={!view.canTalk||busy} aria-busy={busy} aria-describedby="dashboard-voice-status" onClick={talk}><Mic aria-hidden="true" strokeWidth={1.7}/><span>{busy?'Starting voice…':'Talk now'}</span></button>
        <p id="dashboard-voice-status" className="dashboard-voice-status" role="status">{view.label}{!view.canTalk&&!busy&&<button type="button" onClick={()=>onNavigate('voice')}>Voice controls</button>}</p>
        {message&&<p className="dashboard-voice-feedback" role="status">{message}</p>}
      </div>}
    </>}
  </div>;
}
