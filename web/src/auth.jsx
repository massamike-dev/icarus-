import React, {useEffect, useRef, useState} from 'react';
import {api} from './local-core.js';
import {IntelligenceMode} from './intelligence-mode.jsx';

export function Auth({onAuth}) {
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
      const result = await api(`/auth/${register && authConfig.registrationEnabled === true ? 'register' : 'login'}`, {
        method:'POST', body:JSON.stringify(form),
      });
      localStorage.setItem('icarus_token', result.token);
      onAuth((await api('/me')).user);
      if (new URLSearchParams(location.search).get('continue') === 'account-deletion') location.assign('/account-deletion');
    } catch (failure) {
      setError(failure.message || 'Unable to sign in. Please try again.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <main className="auth">
    <img src="/brand/icarus-app-icon.png" alt="ICARUS crest"/>
    <p>{authConfig.privateTest ? 'ICARUS TEST · PRIVATE ACCESS' : 'I.C.A.R.U.S. COMMAND SYSTEM'}</p>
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
    {authConfig.passwordRecoveryEnabled && !authConfig.privateTest && <a className="text-button" href="/forgot-password">Forgot password?</a>}
    <IntelligenceMode/>
    <p className="legal-links"><a href="/privacy-policy">Privacy</a> · <a href="/account-deletion">Account deletion</a></p>
  </main>;
}
