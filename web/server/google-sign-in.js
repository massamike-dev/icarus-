import {OAuth2Client} from 'google-auth-library';
import {randomUUID} from 'node:crypto';

const client = new OAuth2Client();
const fail = (status, message) => Object.assign(new Error(message), {status});

export async function googleAccount(store, audience, token, verify = args => client.verifyIdToken(args)) {
  if (!audience) throw fail(503, 'Google sign-in is unavailable.');
  if (typeof token !== 'string' || !token || token.length > 16000) throw fail(400, 'Invalid Google credential.');
  let claims;
  try {
    claims = (await verify({idToken:token, audience})).getPayload();
  } catch {
    throw fail(401, 'Google could not verify this sign-in.');
  }
  if (!claims?.sub || claims.email_verified !== true || !claims.email) throw fail(401, 'A verified Google account is required.');
  const email = claims.email.trim().toLowerCase();
  let account;
  await store.update(data => {
    account = data.users.find(user => user.googleSubject === claims.sub);
    if (account) return;
    if (data.users.some(user => user.email === email)) throw fail(409, 'This email already has an Icarus account. Sign in with its password.');
    account = {id:randomUUID(), googleSubject:claims.sub, email, name:claims.name || email, createdAt:new Date().toISOString()};
    data.users.push(account);
  });
  return account;
}
