import test from 'node:test';
import assert from 'node:assert/strict';
import {googleAccount} from './google-sign-in.js';

test('Google sessions require a verified subject and never link by email alone', async()=>{
  const data={users:[]};
  const store={update:async fn=>fn(data)};
  const sign=(sub,email,verified=true)=>googleAccount(store,'web-client','token',async args=>{
    assert.deepEqual(args,{idToken:'token',audience:'web-client'});
    return {getPayload:()=>({sub,email,email_verified:verified})};
  });
  await assert.rejects(sign('first','one@example.com',false),{status:401});
  const user=await sign('first','one@example.com');
  assert.equal((await sign('first','changed@example.com')).id,user.id);
  await assert.rejects(sign('second','one@example.com'),{status:409});
  assert.equal(data.users.length,1);
  await assert.rejects(googleAccount(store,'','token'),{status:503});
});
