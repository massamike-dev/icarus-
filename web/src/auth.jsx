import React, {useEffect, useRef, useState} from 'react';
import {api, isLocalMode} from './local-core.js';
import {IntelligenceMode} from './intelligence-mode.jsx';
import {PresenceMark} from './icarus-presence.jsx';
import {getNativeTransport} from './native-transport.js';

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
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [authConfig, setAuthConfig] = useState({registrationEnabled:false, privateTest:false});
  const submitting = useRef(false);
  useEffect(() => {
    let active = true;
    api('/auth/config').then(config => {
      if (!active) return;
      setAuthConfig(config);
      setRegister(config.registrationEnabled === true && location.pathname.replace(/\/$/, '') === '/register');
    }).catch(() => {
      if (active) setError('Account options could not be loaded. You can try signing in or reload this page.');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (!ready || submitting.current) return;
    setError('');
    const formElement = event.currentTarget;
    const form = Object.fromEntries(new FormData(formElement));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email || '')) {
      setError('Enter a valid email address.'); formElement.elements.namedItem('email').focus(); return;
    }
    if ((form.password || '').length < 10) {
      setError('Use a password with at least 10 characters.'); formElement.elements.namedItem('password').focus(); return;
    }
    if (register && !form.name?.trim()) {
      setError('Enter your name.'); formElement.elements.namedItem('name').focus(); return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const previous = localStorage.getItem(tokenKey);
      const result = await api(`/auth/${register && authConfig.registrationEnabled === true ? 'register' : 'login'}`, {
        method:'POST', body:JSON.stringify(form),
      });
      if (localStorage.getItem(tokenKey) !== previous) throw Error('Your sign-in changed. Reload to check the current account.');
      if (!nonempty(result?.token)) throw Error('Sign-in was not confirmed. Please try again.');
      localStorage.setItem(tokenKey, result.token);
      onIssued(result.token);
    } catch (failure) {
      setError(failure.message || 'Unable to sign in. Please try again.');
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
    <form noValidate onSubmit={submit} aria-busy={busy}>
      {register && <><label htmlFor="auth-name">Name</label><input id="auth-name" name="name" autoComplete="name" required disabled={busy}/></>}
      <label htmlFor="auth-email">Email</label>
      <input id="auth-email" name="email" type="email" autoComplete="email" autoCapitalize="none" required disabled={busy}/>
      <label htmlFor="auth-password">Password</label>
      <input id="auth-password" name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength="10" aria-describedby="auth-password-help" required disabled={busy}/>
      <small id="auth-password-help">Use at least 10 characters.</small>
      <div role="alert" className="error">{error.replaceAll('_', ' ')}</div>
      <button className="primary" disabled={!ready || busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}<span aria-hidden="true">→</span></button>
    </form>
    <div role="status">{!ready ? 'Loading account options…' : busy ? (register ? 'Creating your account…' : 'Signing in…') : ''}</div>
    {authConfig.registrationEnabled === true && <button className="text-button" disabled={busy} onClick={() => {setRegister(!register); setError('');}}>{register ? 'I already have an account' : 'Create an account'}</button>}
    {authConfig.googleSignInEnabled === true && !authConfig.privateTest && !isLocalMode() && !getNativeTransport() && <a className="text-button" href={'/api/auth/google/start'+(new URLSearchParams(location.search).get('continue')==='account-deletion'?'?continue=account-deletion':'')}>Continue with Google</a>}
    {authConfig.passwordRecoveryEnabled && !authConfig.privateTest && <a className="text-button" href="/forgot-password">Forgot password?</a>}
    <IntelligenceMode/>
    <p className="legal-links"><a href="/privacy-policy">Privacy</a> · <a href="/account-deletion">Account deletion</a></p>
  </main>;
}

const googleErrors={
  google_restart:'Your Google sign-in expired. Start again.',
  google_invalid_password:'That password did not match your ICARUS account. Try again.',
  google_account_conflict:'This email is linked to another Google account. Sign in with your ICARUS password.',
  google_registration_email:'New Google sign-ins require a verified Gmail or Google Workspace address. You can create an ICARUS account with email instead.',
  google_sign_out_first:'An ICARUS account is already signed in. Return to ICARUS and sign out before switching accounts.',
  google_sign_in_busy:'Google sign-in is busy. Try again shortly.',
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
    <a className="text-button" href="/">Return to ICARUS</a>
    <a className="text-button" href="/privacy-policy">Privacy</a>
  </main>;
}
