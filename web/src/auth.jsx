import React, {useEffect, useRef, useState} from 'react';
import {api, isLocalMode} from './local-core.js';
import {IntelligenceMode} from './intelligence-mode.jsx';
import {PresenceMark} from './icarus-presence.jsx';
import {getNativeTransport} from './native-transport.js';
import {readDeviceStatus} from './device-actions.js';
import {nativeGoogleCredential} from './native-google.js';

const tokenKey = 'icarus_token';
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

// Startup and a newly issued session use the same check. Retry only the
// identity lookup, never the login or registration that preceded it.
export function Auth({onAuth, restore = false}) {
  const [check, setCheck] = useState(restore ? {} : null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!check) return;
    let active = true;
    const local = isLocalMode();
    const changed = () => setProblem('Your sign-in changed. Try again to check the current account.');
    async function verify() {
      const token = local ? null : localStorage.getItem(tokenKey);
      if (!check.retry && check.issued && check.issued !== token) return changed();
      let account;
      try {
        const result = await api('/me', {cache:'no-store'});
        account = result?.user;
        if (!account || (!nonempty(account.id) && !nonempty(account.name)) ||
            (account.name != null && typeof account.name !== 'string')) {
          throw Error('Invalid account response');
        }
      } catch (error) {
        if (!active) return;
        if (!local && localStorage.getItem(tokenKey) !== token) return changed();
        if (!local && (!token || error?.status === 401)) {
          // Removing a token also logs Android voice out. Only invalidate
          // the session the server actually rejected.
          if (token) localStorage.removeItem(tokenKey);
          setCheck(null);
          return;
        }
        setProblem(local ? 'ICARUS could not open this device’s workspace.' :
          'ICARUS could not verify your sign-in. Check your connection and try again.');
        return;
      }
      if (!active) return;
      if (!local && localStorage.getItem(tokenKey) !== token) return changed();
      onAuth(account);
      if (check.issued && check.issued === token && new URLSearchParams(location.search).get('continue') === 'account-deletion') {
        location.assign('/account-deletion');
      }
    }
    verify().catch(() => {
      if (active) setProblem('ICARUS could not access your session. Check your storage settings and try again.');
    });
    return () => { active = false; };
  }, [check, onAuth]);

  if (!check) return <SignIn onIssued={issued => setCheck({issued})}/>;
  if (!problem) return <div className="loading" role="status">ICARUS INITIALIZING</div>;
  return <main className="auth">
    <h1>Unable to open ICARUS</h1>
    <form onSubmit={event => {
      event.preventDefault();
      setProblem('');
      setCheck({...check, retry:true});
    }}>
      <div role="alert" id="session-problem">{problem}</div>
      <button type="submit" autoFocus className="primary" aria-describedby="session-problem">Try again</button>
    </form>
    <IntelligenceMode/>
  </main>;
}

function SignIn({onIssued}) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [challenge,setChallenge]=useState('');
  const [pendingEmail,setPendingEmail]=useState('');
  const codeField=useRef(null);
  useEffect(()=>{if(challenge)codeField.current?.focus();},[challenge]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [authConfig, setAuthConfig] = useState({registrationEnabled:false, privateTest:false});
  const submitting = useRef(false);
  const [nativeGoogle,setNativeGoogle]=useState(false);
  const [nativeLink,setNativeLink]=useState(false);
  const nativePassword=useRef(null), nativeFlow=useRef(null);
  useEffect(()=>()=>nativeFlow.current?.abort(),[]);
  useEffect(()=>{if(nativeLink)nativePassword.current?.focus();},[nativeLink]);
  useEffect(() => {
    let active = true;
    api('/auth/config').then(config => {
      if (!active) return;
      setAuthConfig(config);
      if(config.googleAndroidSignInEnabled===true&&!config.privateTest&&!isLocalMode()&&getNativeTransport()){
        readDeviceStatus().then(status=>{if(active)setNativeGoogle(status?.googleCredentialSignIn===true);}).catch(()=>{});
      }
      setRegister(config.registrationEnabled === true && location.pathname.replace(/\/$/, '') === '/register');
    }).catch(() => {
      if (active) setError('Account options could not be loaded. You can try signing in or reload this page.');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  async function signInNative(event,link=false){
    event.preventDefault();
    if(!nativeGoogle||submitting.current||localStorage.getItem(tokenKey))return;
    const controller=new AbortController();
    nativeFlow.current=controller;submitting.current=true;setBusy(true);setError('');
    const previous=localStorage.getItem(tokenKey);
    const assertCurrent=()=>{
      if(controller.signal.aborted||localStorage.getItem(tokenKey)!==previous)throw Error('google_cancelled');
    };
    const post=(path,value)=>api('/auth/google/'+path,{method:'POST',headers:{authorization:''},body:JSON.stringify(value),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(70000)])});
    try{
      if(!link){
        const continuation=new URLSearchParams(location.search).get('continue');
        const start=await post('android/start',{continue:continuation==='account-deletion'?'account-deletion':''});
        assertCurrent();
        if(typeof start?.clientId!=='string'||!/^[-A-Za-z0-9_]+\.apps\.googleusercontent\.com$/.test(start.clientId)||
            typeof start.nonce!=='string'||!/^[-A-Za-z0-9_]{43}$/.test(start.nonce))throw Error('google_restart');
        const idToken=await nativeGoogleCredential(start,{signal:controller.signal});
        assertCurrent();
        const proof=await post('android/verify',{idToken});
        assertCurrent();
        if(proof?.ok!==true)throw Error('google_restart');
      }
      const result=await post('finish',link?{password:nativePassword.current.value}:{});
      assertCurrent();
      if(!nonempty(result?.token))throw Error('google_restart');
      localStorage.setItem(tokenKey,result.token);
      onIssued(result.token);
    }catch(failure){
      if(controller.signal.aborted)return;
      if(failure.message==='google_link_required')setNativeLink(true);
      else {
        if(failure.message==='google_restart')setNativeLink(false);
        setError(googleErrors[failure.message]||'Could not complete Google sign-in. Try again or use your ICARUS password.');
      }
    }finally{
      if(nativeFlow.current===controller)nativeFlow.current=null;
      if(!controller.signal.aborted){submitting.current=false;setBusy(false);}
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!ready || submitting.current) return;
    setError('');
    const formElement = event.currentTarget;
    const form = Object.fromEntries(new FormData(formElement));
    if (!form.email || form.email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Enter a valid email address.'); formElement.elements.namedItem('email').focus(); return;
    }
    if ((form.password || '').length < 10 || (form.password || '').length > 1024) {
      setError('Use a password between 10 and 1024 characters.'); formElement.elements.namedItem('password').focus(); return;
    }
    if (register && !form.name?.trim()) {
      setError('Enter your name.'); formElement.elements.namedItem('name').focus(); return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const previous = localStorage.getItem(tokenKey);
      const registering=register&&authConfig.registrationEnabled===true;
      const route=registering?(challenge?'verify-registration':'register'):'login';
      const payload=registering?(challenge?{email:pendingEmail,name:form.name,password:form.password,challengeId:challenge,code:form.code}:{email:form.email.trim()}):form;
      const result=await api('/auth/'+route,{method:'POST',body:JSON.stringify(payload)});
      if(registering&&!challenge&&result?.ok===true&&typeof result.challengeId==='string'&&/^[a-f0-9]{32}$/.test(result.challengeId)){
        setPendingEmail(form.email.trim());setChallenge(result.challengeId);return;
      }
      if (localStorage.getItem(tokenKey) !== previous) throw Error('Your sign-in changed. Reload to check the current account.');
      if (!nonempty(result?.token)) throw Error('Sign-in was not confirmed. Please try again.');
      localStorage.setItem(tokenKey, result.token);
      onIssued(result.token);
    } catch (failure) {
      setError(({try_again_later:'Too many attempts. Please wait before trying again.',invalid_or_expired_code:'The code is invalid or expired. Check your email or start again.',registration_unavailable:'Email registration is temporarily unavailable. Try Google sign-in or try again later.',origin_not_allowed:'Please use the official ICARUS website to create your account.'})[failure.message]||failure.message||'Unable to sign in. Please try again.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <main className="auth">
    <img src="/brand/icarus-app-icon.png" alt="ICARUS crest"/>
    <p><PresenceMark/>{authConfig.privateTest ? 'ICARUS TEST · PRIVATE ACCESS' : 'I.C.A.R.U.S. COMMAND SYSTEM'}</p>
    <h1>{register ? 'Create secure access' : authConfig.privateTest ? 'Sign in to ICARUS Test' : 'Welcome back'}</h1>
    {authConfig.privateTest && <p>Use your private test sign-in. Your regular ICARUS account and saved chats stay separate.</p>}
    {!nativeLink&&<form noValidate onSubmit={submit} aria-busy={busy}>
      {register && <><label htmlFor="auth-name">Name</label><input id="auth-name" name="name" autoComplete="name" required disabled={busy}/></>}
      <label htmlFor="auth-email">Email</label>
      <input id="auth-email" name="email" type="email" autoComplete="email" autoCapitalize="none" maxLength={254} readOnly={Boolean(challenge)} required disabled={busy}/>
      <label htmlFor="auth-password">Password</label>
      <input id="auth-password" name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength="10" maxLength={1024} aria-describedby="auth-password-help" required disabled={busy}/>
      <small id="auth-password-help">Use 10 to 1024 characters.</small>
      {challenge&&<><p role="status">If registration is available for this address, a two-word verification code will be emailed. Check your inbox and spam folder. It expires in five minutes.</p><label htmlFor="auth-code">Email verification code</label><input ref={codeField} id="auth-code" name="code" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={64} required disabled={busy}/><small>Enter the two words separated by a space or hyphen.</small></>}
      <div role="alert" className="error">{error.replaceAll('_', ' ')}</div>
      <button className="primary" disabled={!ready || busy}>{busy ? 'Please wait…' : register ? (challenge?'Verify email and create account':'Create account') : 'Sign in'}<span aria-hidden="true">→</span></button>
    </form>}
    {nativeLink&&<form onSubmit={event=>signInNative(event,true)} aria-busy={busy}>
      <p>Your Google email matches an existing ICARUS account. Confirm its password once to keep your original memories and access.</p>
      <label htmlFor="native-google-link-password">Current ICARUS password</label>
      <input ref={nativePassword} id="native-google-link-password" type="password" autoComplete="current-password" required maxLength={1024} disabled={busy}/>
      <div role="alert" className="error">{error}</div>
      <button type="submit" className="primary" disabled={busy}>Link account and sign in</button>
      <button type="button" className="text-button" disabled={busy} onClick={()=>{setNativeLink(false);setError('');}}>Cancel Google sign-in</button>
    </form>}
    <div role="status">{!ready ? 'Loading account options…' : busy ? (nativeFlow.current ? 'Signing in with Google…' : register ? 'Creating your account…' : 'Signing in…') : ''}</div>
    {!nativeLink&&challenge&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setChallenge('');setPendingEmail('');setError('');}}>Start registration again</button>}
    {authConfig.accountOrigin&&<a className="text-button" href={authConfig.accountOrigin}>Open official ICARUS for registration and password recovery</a>}
    {!nativeLink&&authConfig.registrationEnabled === true && <button className="text-button" disabled={busy} onClick={() => {setRegister(!register); setChallenge(''); setPendingEmail(''); setError('');}}>{register ? 'I already have an account' : 'Create an account'}</button>}
    {nativeGoogle&&!nativeLink&&<button type="button" className="text-button" disabled={busy} onClick={event=>signInNative(event)}>Continue with Google</button>}
    {authConfig.googleSignInEnabled === true && !authConfig.privateTest && !isLocalMode() && !getNativeTransport() && <a className="text-button" href={'/api/auth/google/start'+(new URLSearchParams(location.search).get('continue')==='account-deletion'?'?continue=account-deletion':'')}>Continue with Google</a>}
    {authConfig.passwordRecoveryEnabled && !authConfig.privateTest && <a className="text-button" href="/forgot-password">Forgot password?</a>}
    <IntelligenceMode/>
    <p className="legal-links"><a href="/privacy-policy">Privacy</a> · <a href="/account-deletion">Account deletion</a></p>
  </main>;
}

const googleErrors={
  google_restart:'Your Google sign-in expired or could not be verified. Start again.',
  google_cancelled:'Google sign-in was cancelled. You can try again.',
  google_credential_unavailable:'Android could not open Google sign-in. Check Google Play services and your connection, or use your ICARUS password.',
  google_invalid_password:'That password did not match your ICARUS account. Try again.',
  google_account_conflict:'This email is linked to another Google account. Sign in with your ICARUS password.',
  google_registration_email:'New Google sign-ins require a verified Gmail or Google Workspace address. You can create an ICARUS account with email instead.',
  google_sign_out_first:'An ICARUS account is already signed in. Return to ICARUS and sign out before switching accounts.',
  google_sign_in_busy:'Google sign-in is busy. Try again shortly.',
  try_again_later:'Too many password attempts. Please wait before trying again.',
};
export function GoogleReturn(){
  const ready=new URLSearchParams(location.search).get('status')==='ready';
  const [link,setLink]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(false),password=useRef(null);
  useEffect(()=>{if(link)password.current?.focus();},[link]);
  async function finish(event){
    event.preventDefault();if(!ready||pending.current)return;
    if(isLocalMode()||getNativeTransport()){setError('Finish Google sign-in in your regular browser.');return;}
    const previous=localStorage.getItem(tokenKey);
    if(previous){setError(googleErrors.google_sign_out_first);return;}
    pending.current=true;setBusy(true);setError('');
    try{
      const result=await api('/auth/google/finish',{method:'POST',headers:{authorization:''},body:JSON.stringify(link?{password:password.current.value}:{})});
      if(!nonempty(result?.token)||localStorage.getItem(tokenKey)!==previous)throw Error('google_sign_out_first');
      localStorage.setItem(tokenKey,result.token);
      location.replace(result.continue==='account-deletion'?'/account-deletion':'/');
    }catch(failure){
      if(failure.message==='google_link_required'){setLink(true);}
      else setError(googleErrors[failure.message]||'Could not finish Google sign-in. Try again or return to ICARUS.');
    }finally{pending.current=false;setBusy(false);}
  }
  return <main className="auth">
    <img src="/brand/icarus-app-icon.png" alt="ICARUS crest"/>
    <p><PresenceMark/>I.C.A.R.U.S. COMMAND SYSTEM</p>
    <h1>{link?'Link your existing ICARUS account':'Google sign-in'}</h1>
    {!ready?<p role="alert">Google sign-in was cancelled or could not be verified. Return to ICARUS and try again.</p>:
      <form onSubmit={finish} aria-busy={busy}>
        {link?<><p>Your Google email matches an existing ICARUS account. Confirm its password to keep your original account, chats, memories and access.</p><label htmlFor="google-link-password">Current ICARUS password</label><input ref={password} id="google-link-password" type="password" autoComplete="current-password" required maxLength={1024} disabled={busy}/></>:<p>Continue to your ICARUS account with the Google identity you just verified.</p>}
        <div role="alert" className="error">{error}</div>
        <button className="primary" type="submit" disabled={busy}>{busy?'Checking…':link?'Link account and sign in':'Continue to ICARUS'}</button>
      </form>}
    {link&&<a className="text-button" href="/forgot-password">Forgot your ICARUS password?</a>}
    <a className="text-button" href="/">Return to ICARUS</a>
    <a className="text-button" href="/privacy-policy">Privacy</a>
  </main>;
}
