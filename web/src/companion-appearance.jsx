import React, {useSyncExternalStore} from 'react';

const key = 'icarus_companion_character';
function read() {
  try { return localStorage.getItem(key) === 'light' ? 'light' : 'lil'; }
  catch { return 'lil'; }
}
function subscribe(refresh) {
  window.addEventListener('storage', refresh);
  window.addEventListener(key, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(key, refresh);
  };
}
export function useCharacter() {
  return useSyncExternalStore(subscribe, read, () => 'lil');
}
export function CompanionAppearance() {
  const current = useCharacter();
  return <section className="settings-section"><h2>Companion appearance</h2>
    <label>Character <select value={current} onChange={event=>{
      localStorage.setItem(key,event.target.value);
      window.dispatchEvent(new Event(key));
    }}><option value="lil">Lil Icarus · ICARUS Core</option><option value="light">Little Light · Floating head</option></select></label>
  </section>;
}
