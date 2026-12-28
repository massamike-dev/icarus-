import {getNativeTransport} from './native-transport.js';
import {subscribeNative} from './device-actions.js';

// This is a one-shot, correlated system account chooser. The token remains
// ephemeral and is only sent to our same-origin verification endpoint.
export function nativeGoogleCredential({clientId,nonce},{host=window,signal,timeoutMs=180000}={}){
  const bridge=getNativeTransport(host);
  if(!bridge||signal?.aborted)return Promise.reject(Error('google_cancelled'));
  return new Promise((resolve,reject)=>{
    const requestId=host.crypto.randomUUID();
    let settled=false,unsubscribe=()=>{};
    const abort=()=>finish(Error('google_cancelled'));
    const finish=(error,value)=>{
      if(settled)return;settled=true;clearTimeout(timer);unsubscribe();
      signal?.removeEventListener('abort',abort);
      if(error)reject(error);else resolve(value);
    };
    const timer=setTimeout(()=>finish(Error('google_credential_unavailable')),timeoutMs);
    signal?.addEventListener('abort',abort,{once:true});
    unsubscribe=subscribeNative(host,'result',raw=>{
      let result;try{result=typeof raw==='string'?JSON.parse(raw):raw;}catch{return;}
      if(result?.requestId!==requestId)return;
      if(getNativeTransport(host)!==bridge)return finish(Error('google_credential_unavailable'));
      const token=result.data?.idToken;
      if(result.ok!==true||typeof token!=='string'||!token||token.length>16000)
        return finish(Error(result.error==='google_cancelled'?'google_cancelled':'google_credential_unavailable'));
      finish(null,token);
    });
    try{bridge.postMessage(JSON.stringify({action:'google_credential',requestId,arguments:{clientId,nonce}}));}
    catch{finish(Error('google_credential_unavailable'));}
  });
}
