import React,{useEffect,useRef,useState}from'react';
import{createRoot}from'react-dom/client';
import'./styles.css';
import'./mobile.css';
import './dashboard.css';
import {House,CarFront,Mic,MessageSquare,BrainCircuit,Settings2,CalendarDays,BriefcaseBusiness,Wrench,SlidersHorizontal,ArrowRight,ChevronRight,Keyboard,X} from 'lucide-react';
import {api,isLocalMode} from './local-core.js';
import {IntelligenceMode} from './intelligence-mode.jsx';
import {Dashboard} from './dashboard.jsx';
import {TestingChecklist} from './testing-checklist.jsx';
import {Settings, VoiceControls, ScreenBoundary} from './settings';
import {Chat} from './chat';
import {IcarusCompanion} from './icarus-companion';
import {VehicleControls} from './vehicle.jsx';
import {PasswordRecovery} from './password-recovery.jsx';
import {Memory} from './memory.jsx';
import {PrivateDownload} from './private-download.jsx';
import {Legal, DeleteAccount} from './legal.jsx';
import {installVoiceControls} from './native-session';
import {captureIntegrationCallback} from './integrations-client.js';
import './glass-pages.css';
const integrationCallback=captureIntegrationCallback();
installVoiceControls();
const NAV=[['home','Home'],['drive','Vehicle'],['voice','Voice'],['chat','Chat'],['memory','Memory'],['settings','Settings']];


function Icon({name}){const Component={home:House,drive:CarFront,voice:Mic,chat:MessageSquare,memory:BrainCircuit,settings:Settings2,calendar:CalendarDays,project:BriefcaseBusiness,tools:Wrench,controls:SlidersHorizontal,arrow:ArrowRight,chevron:ChevronRight,keyboard:Keyboard,clear:X}[name]||Settings2;return <Component aria-hidden="true" strokeWidth={1.7}/>;}
function Auth({onAuth}){
  const[register,setRegister]=useState(false),[error,setError]=useState('');
  const[authConfig,setAuthConfig]=useState({registrationEnabled:false,privateTest:false});
  useEffect(()=>{
    let active=true;
    api('/auth/config').then(config=>{if(active){setAuthConfig(config);if(config.registrationEnabled!==true)setRegister(false);}}).catch(()=>{});
    return()=>{active=false};
  },[]);
  const submit=async e=>{
    e.preventDefault();setError('');
    const form=Object.fromEntries(new FormData(e.currentTarget));
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email||'')){setError('Enter a valid email address.');e.currentTarget.email.focus();return}
    if((form.password||'').length<10){setError('Use a password with at least 10 characters.');e.currentTarget.password.focus();return}
    if(register&&!form.name?.trim()){setError('Enter your name.');e.currentTarget.name.focus();return}
    try{const result=await api(`/auth/${register&&authConfig.registrationEnabled?'register':'login'}`,{method:'POST',body:JSON.stringify(form)});localStorage.setItem('icarus_token',result.token);onAuth((await api('/me')).user);if(new URLSearchParams(location.search).get('continue')==='account-deletion')location.assign('/account-deletion')}catch(x){setError(x.message)}
  };
  return <main className="auth"><img src="/brand/icarus-app-icon.png" alt="ICARUS crest"/><p>{authConfig.privateTest?'ICARUS TEST · PRIVATE ACCESS':'I.C.A.R.U.S. COMMAND SYSTEM'}</p><h1>{register?'Create secure access':authConfig.privateTest?'Sign in to ICARUS Test':'Welcome back'}</h1>
    {authConfig.privateTest&&<p>Use your private test sign-in. Your regular ICARUS account and saved chats stay separate.</p>}
    <form noValidate onSubmit={submit}>{register&&<input name="name" placeholder="Name" required/>}<input name="email" type="email" placeholder="Email" required/><input name="password" type="password" placeholder="Password (10+ characters)" minLength="10" required/>{error&&<div className="error">{error.replaceAll('_',' ')}</div>}<button className="primary">{register?'Create account':'Sign in'}<span>→</span></button></form>
    {authConfig.registrationEnabled&&<button className="text-button" onClick={()=>setRegister(!register)}>{register?'I already have an account':'Create an account'}</button>}
    {authConfig.passwordRecoveryEnabled&&!authConfig.privateTest&&<a className="text-button" href="/forgot-password">Forgot password?</a>}
    <IntelligenceMode/><p className="legal-links"><a href="/privacy-policy">Privacy</a> · <a href="/account-deletion">Account deletion</a></p>
  </main>;
}

function Overview({page,onNavigate,onStartChat,user}){
  if(page==='home')return <><Dashboard onNavigate={onNavigate} onStartChat={onStartChat} user={user} Icon={Icon}/>{user?.testingChecklist===true&&<TestingChecklist key={user.id}/>}</>;
  return <section className="workspace voice-workspace"><p className="eyebrow">VOICE CONTROL</p><h1>Hands free. In control.</h1><p className="workspace-intro">Manage wake listening and speech on your Android device.</p><VoiceControls user={user}/></section>;
}
function App(){const path=location.pathname;if(path==='/forgot-password'||path==='/reset-password')return <PasswordRecovery reset={path==='/reset-password'}/>;if(path==='/privacy-policy'||path==='/privacy'||(isLocalMode()&&new URLSearchParams(location.search).get('view')==='privacy'))return <Legal/>;if(path==='/account-deletion')return <DeleteAccount/>;const[user,setUser]=useState(null),[checking,setChecking]=useState(true),[chatDraft,setChatDraft]=useState(''),[page,setPage]=useState(integrationCallback?'settings':'home');const editedDraft=useRef('');useEffect(()=>{api('/me').then(r=>setUser(r.user)).catch(()=>{if(!isLocalMode())localStorage.removeItem('icarus_token')}).finally(()=>setChecking(false))},[]);const navigate=(id,draft)=>{if(id==='chat'){if(typeof draft==='string')editedDraft.current='';setChatDraft(draft ?? editedDraft.current);}setPage(id);document.title=`${NAV.find(([key])=>key===id)?.[1]||(id==='account'?'Sign in':'Home')} | ICARUS`;window.scrollTo({top:0,behavior:'smooth'})};if(checking)return <div className="loading">ICARUS INITIALIZING</div>;if(!user)return <Auth onAuth={setUser}/>;if(path==="/test-download")return <PrivateDownload/>;return <div className="app-shell" data-page={page}><aside><button className="brand bare" onClick={()=>navigate('home')}><img src="/brand/icarus-app-icon.png" alt=""/><span><b>I.C.A.R.U.S.</b><small>COMMAND SYSTEM</small></span></button><nav aria-label="Primary">{NAV.map(([id,label])=><button key={id} data-destination={id} className={page===id?'active':''} aria-current={page===id?'page':undefined} onClick={()=>navigate(id)}><Icon name={id}/><span>{label}</span></button>)}</nav><div className="system-note"><i></i><span><b>{isLocalMode()?'On-device workspace':'Cloud workspace'}</b><small>{isLocalMode()?'Your device · your control':'Account connected'}</small></span></div></aside><main><header className="app-header"><span className="mobile-wordmark">ICARUS</span><div className="mode"><i></i>{isLocalMode()?'ON DEVICE':'CLOUD SESSION'}</div><button className="profile" onClick={()=>{if(isLocalMode())navigate('account');else{localStorage.removeItem('icarus_token');editedDraft.current='';setChatDraft('');setUser(null)}}} title={isLocalMode()?'Sign in to ICARUS':'Sign out'} aria-label={isLocalMode()?'Sign in to ICARUS':'Sign out'}>{isLocalMode()?'Sign in':user.name?.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase()||'IC'}</button></header><ScreenBoundary key={page}>{page==='account'?<section className="workspace"><h1>Your ICARUS account</h1><IntelligenceMode/></section>:page==='settings'?<Settings user={user} integrationCallback={integrationCallback} onSignOut={()=>{localStorage.removeItem('icarus_token');editedDraft.current='';setChatDraft('');setUser(null)}}/>:page==='chat'?<Chat initialDraft={chatDraft} onDraftChange={text=>{editedDraft.current=typeof text==='function'?text(editedDraft.current):text}}/>:page==='memory'?<Memory onStartChat={draft=>navigate('chat',draft)}/>:page==='drive'?<VehicleControls onStartChat={draft=>navigate('chat',draft)}/>:<Overview page={page} onNavigate={navigate} onStartChat={draft=>navigate('chat',draft)} user={user}/>}</ScreenBoundary></main>{page!=='home'&&<IcarusCompanion onNavigate={navigate}/>}</div>}
createRoot(document.getElementById('root')).render(<App/>);
