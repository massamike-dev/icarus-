import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkDevice,executeProposal,readDeviceStatus} from '../web/src/device-actions.js';

// Take the injected property from the real Android host, not a web-only mock
// name. This catches a cross-layer rename even when each side builds alone.
const activity=readFileSync(new URL('../native/android/app/src/main/java/com/icarusalmighty/app/MainActivity.kt',import.meta.url),'utf8');
const channel=activity.match(/\bNATIVE_CHANNEL\s*=\s*"([^"]+)"/)?.[1];
assert.ok(channel,'Android must declare its injected message channel');
assert.match(activity,/addWebMessageListener\(\s*webView,\s*NATIVE_CHANNEL,/);

function androidHost(version){
  const requests=[],host={};
  host[channel]={postMessage(raw){
    const request=JSON.parse(raw);requests.push(request);
    if(request.bridgeRequest==='status')host.ICARUS_NATIVE_STATUS?.(JSON.stringify({requestId:request.requestId,connected:true,actionProtocolVersion:version}));
    else host.ICARUS_NATIVE_RESULT?.(JSON.stringify({requestId:request.requestId,ok:true,data:{level:25,charging:false}}));
  }};
  return {host,requests};
}

test('web status and reviewed actions use the message channel declared by Android',async()=>{
  const {host,requests}=androidHost(1);
  assert.equal((await readDeviceStatus(host))?.connected,true);
  assert.equal(await checkDevice(host),true);
  assert.equal(await executeProposal({action:'get_battery'},host),'Battery: 25%. Not charging.');
  assert.equal(requests.filter(r=>r.action==='get_battery').length,1);
  assert.equal(host.IcarusNative,undefined,'the test must not supply the historical web alias');
});

test('an older Android host can confirm its native link without enabling newer Chat actions',async()=>{
  const {host,requests}=androidHost(undefined);
  assert.equal((await readDeviceStatus(host))?.connected,true);
  assert.equal(await checkDevice(host),false);
  assert.match(await executeProposal({action:'get_battery'},host),/Nothing was sent/);
  assert.equal(requests.filter(r=>r.action).length,0);
});

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('compact Android mark is scoped to the wake notification, HUD mark is static and peripheral',()=>{
  const service=source('../native/android/app/src/main/java/com/icarusalmighty/app/WakeWordService.kt');
  const icon=source('../native/android/app/src/main/res/drawable/ic_icarus_presence.xml');
  assert.match(service,/\.setSmallIcon\(R\.drawable\.ic_icarus_presence\)/);
  assert.match(icon,/M12,1 L23,12 L12,23 L1,12 Z/);
  const hud=source('../native/android/xreal/src/main/java/com/icarusalmighty/xreal/hud/CinematicDrivingHudView.kt');
  assert.match(hud,/path\.moveTo\(52f, 51f\)[\s\S]*?path\.lineTo\(69f, 68f\)[\s\S]*?path\.lineTo\(52f, 85f\)[\s\S]*?path\.lineTo\(35f, 68f\)/);
  assert.match(hud,/clipOutRect\(470f, 340f, 1208f, 550f\)/);
});
