import React, {useEffect, useRef, useState} from 'react';
import {api, isLocalMode} from './local-core.js';

const support = 'wennigworks@gmail.com';
const deletionEmail = 'mailto:' + support + '?subject=ICARUS%20account%20deletion';

export function Legal() {
  const local = isLocalMode();
  return <main className="legal">
    <a href={local ? '/assets/web/index.html' : '/'}>← ICARUS</a>
    <h1>ICARUS Privacy Policy</h1>
    <h2>On your device</h2>
    <p>The bundled Android workspace can be used without an account. Local chats and memories stay in the app’s device storage. Switching to cloud mode does not automatically upload them. You can remove local chats and memories in the app or clear ICARUS app data in Android settings.</p>
    <p>If you enable wake listening, ICARUS checks for the wake phrase on your device and shows a listening notification. Continuous wake audio is not sent to the cloud by ICARUS. A spoken command or chosen voice can use Android speech services, which may require a network connection. If you choose OpenAI transcription, the next command recording is sent through ICARUS to OpenAI for transcription.</p>
    <p>Features you choose may use contacts to find a recipient, location for maps and driving, the camera for captures, or Bluetooth for accessories. Live maps and routing can send map or route coordinates to OpenStreetMap services. If you grant Android notification access for navigation, ICARUS checks active notifications for ongoing Maps or Waze directions and uses the maneuver and distance. Optional accessories can use device or vehicle information. You can control permissions in Android settings.</p>
    <h2>Cloud workspace</h2>
    <p>If you choose Google sign-in when available, ICARUS receives your verified Google identity, email and name. It stores the linked Google account identifier with your ICARUS account for future sign-in, not Google access tokens or passwords. Linking to an existing ICARUS account requires confirmation of its current password. Google manages your Google account separately.</p>
    <p>ICARUS uses account details to sign you in and email services to deliver recovery messages when recovery is enabled. Cloud chat and voice prompts, along with relevant conversation context and saved memories, may be sent to the configured AI provider to answer you. Temporary Chat does not save a conversation in your ICARUS account; cloud processing may still occur. If you connect another service, ICARUS can retrieve information you request, such as calendar events, email previews, file details, or Slack messages. Disconnect in ICARUS to remove the saved connection. To revoke access at the provider, use that provider’s account settings.</p>
    <p>Saved cloud conversations, memories, and connected account settings are stored with your account. You can remove saved chats and memories, disconnect integrations, or request account deletion. If Play billing is enabled, ICARUS uses purchase information to verify access. It can retain a purchase-token hash after account deletion to prevent reuse. Google keeps its own purchase records.</p>
    <h2>Your choices and contact</h2>
    {local ? <p>Cloud account deletion is available in the cloud workspace. Local app data is managed separately on this device.</p> : <p><a href="/account-deletion">Delete your ICARUS account or request deletion</a>.</p>}
    <p>Privacy questions: <a href={'mailto:' + support}>{support}</a>.</p>
  </main>;
}

export function DeleteAccount() {
  const local = isLocalMode();
  const [account, setAccount] = useState(null);
  const [state, setState] = useState('loading');
  const [ack, setAck] = useState(false);
  const pending = useRef(false);
  const session = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (local) return () => { mounted.current = false; };
    const token = localStorage.getItem('icarus_token');
    session.current = token;
    if (!token) { setState('signed-out'); return () => { mounted.current = false; }; }
    let active = true;
    api('/me', {headers:{authorization:`Bearer ${token}`}}).then(({user}) => {
      if (!active) return;
      if (localStorage.getItem('icarus_token') !== token) { setState('session-changed'); return; }
      setAccount(user); setState(user?.email ? 'ready' : 'signed-out');
    }).catch(error => {
      if (active) setState(localStorage.getItem('icarus_token') !== token ? 'session-changed' : error.status === 401 ? 'signed-out' : 'lookup-error');
    });
    return () => { active = false; mounted.current = false; };
  }, [local]);

  async function remove() {
    if (local || !account || !ack || !['ready', 'failed'].includes(state) || pending.current) return;
    const token = session.current;
    if (!token || localStorage.getItem('icarus_token') !== token) {
      setAck(false); setAccount(null); setState('session-changed'); return;
    }
    pending.current = true;
    setState('deleting');
    try {
      // Pin the request to the session whose account the user reviewed.
      const result = await api('/account', {method:'DELETE', headers:{authorization:`Bearer ${token}`}});
      if (!mounted.current) return;
      if (localStorage.getItem('icarus_token') !== token) { setAck(false); setAccount(null); setState('session-changed'); return; }
      if (result?.deleted !== true) throw new Error('Deletion was not confirmed');
      localStorage.removeItem('icarus_token');
      setState('deleted');
    } catch (error) {
      if (!mounted.current) return;
      setState(localStorage.getItem('icarus_token') !== token ? 'session-changed' : error.status === 401 ? 'signed-out' : 'failed');
    } finally {
      pending.current = false;
    }
  }
  return <main className="legal">
    <a href={local ? '/assets/web/index.html' : '/'}>← ICARUS</a>
    <h1>Delete your ICARUS account</h1>
    <p>Deleting your cloud account permanently removes your sign-in, saved chats and messages, memories, and stored integration credentials from active ICARUS storage. This does not clear separate on-device chats or memories. If you subscribed through Google Play, manage or cancel the subscription in <a href="https://play.google.com/store/account/subscriptions">Google Play subscriptions</a>.</p>
    <p>Google retains its own purchase records. ICARUS may retain a purchase-token hash to prevent purchase reuse and limited security records to prevent abuse. Deleting an ICARUS account does not delete your accounts at other providers.</p>
    {local ? <p>Open the ICARUS cloud workspace to sign in and delete your cloud account. To remove local data, clear ICARUS app data in Android settings.</p> : <>
      {state === 'signed-out' && <p><a href="/?continue=account-deletion">Sign in to delete your account</a>.</p>}
      {state === 'session-changed' && <p role="alert">Your sign-in changed. <a href="/account-deletion">Reload and review the current account</a> before continuing. If you already submitted deletion, it may have completed for the previous account.</p>}
      {state === 'deleting' && <p role="status">Deleting the confirmed account…</p>}
      {state === 'loading' && <p role="status">Checking sign-in…</p>}
      {state === 'lookup-error' && <p role="alert">Couldn’t check sign-in. Reload the page or use the email option below.</p>}
      {['ready', 'deleting', 'failed'].includes(state) && <form onSubmit={event => {event.preventDefault(); void remove();}}>
        <p>Signed in as <strong>{account.email}</strong>.</p>
        <p><label><input type="checkbox" checked={ack} disabled={state === 'deleting'} onChange={event => setAck(event.target.checked)}/> I understand that deletion is permanent.</label></p>
        <button className="danger" type="submit" disabled={!ack || state === 'deleting'}>{state === 'deleting' ? 'Deleting…' : 'Permanently delete this account'}</button>
      </form>}
      {state === 'failed' && <p role="alert">ICARUS couldn’t confirm deletion. Try again or use the email option below.</p>}
      {state === 'deleted' && <p role="status">Your ICARUS account and active account data were deleted.</p>}
    </>}
    <h2>Request deletion without signing in</h2>
    <p>Email <a href={deletionEmail}>{support}</a> from the email address on your ICARUS account. If you can’t access that address, tell us you need another way to verify your request. Don’t send passwords or verification codes.</p>
    <p><a href={local ? '/assets/web/index.html?view=privacy' : '/privacy-policy'}>Read the ICARUS Privacy Policy</a>.</p>
  </main>;
}
