import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'vite';
import {JSDOM} from 'jsdom';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({root, logLevel:'silent', build:{write:false, minify:false}});
const code = bundle.output.find(entry => entry.type === 'chunk' && entry.isEntry).code;
const response = (status, data = {}) => ({ok:status === 200, status, json:async () => data});
const verified = response(200, {user:{id:'user-A', name:'Test User'}});
const key = 'icarus_token';
async function wait(condition) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Session check did not settle');
}

function mount(t, lookup, {token = 'saved', url = 'https://icarus.test/', issue = () => response(200, {token:'issued'})} = {}) {
  const dom = new JSDOM('<div id="root"></div>', {url, runScripts:'outside-only'});
  const w = dom.window, requests = [], native = [];
  t.after(() => w.close());
  if (token) w.localStorage.setItem(key, token);
  w.scrollTo = () => {};
  w.ICARUS_NATIVE_CHANNEL = {postMessage(raw) {
    const message = JSON.parse(raw);
    native.push(message.action);
    if (message.bridgeRequest === 'status') {
      w.ICARUS_NATIVE_STATUS?.({requestId:message.requestId, runtime:{mode:'cloud'}});
    }
  }};
  w.fetch = async (path, options) => {
    requests.push({path, options});
    if (path === '/api/me') return lookup(w);
    if (path === '/api/auth/config') return response(200, {registrationEnabled:true});
    if (path === '/api/auth/register' || path === '/api/auth/login') return issue();
    return response(200, {memories:[], conversations:[]});
  };
  w.eval(code);
  const find = selector => w.document.querySelector(selector);
  return {w, requests, native, find, tokenNow:() => w.localStorage.getItem(key)};
}

for (const [reason, failure] of [
  ['no network', () => { throw new TypeError('offline'); }],
  ['timeout', () => { throw new DOMException('Timed out', 'TimeoutError'); }],
  ['server outage', () => response(503)],
  ['forbidden response', () => response(403)],
  ['unreadable response', () => ({ok:true, json:async () => { throw new SyntaxError(); }})],
  ['rate limit', () => response(429)],
  ['blank identity', () => response(200, {user:{id:'', name:'  '}})],
  ['invalid account response', () => response(200, {user:{}})],
]) {
  test('startup preserves sign-in and voice after ' + reason, async t => {
    let attempts = 0;
    const app = mount(t, () => ++attempts === 1 ? failure() : verified);
    await wait(() => app.find('[role=alert]'));
    assert.equal(app.tokenNow(), 'saved');
    assert.ok(!app.native.includes('session_logout'));
    assert.ok(!app.find('nav, input[type=password]'));
    const retry = app.find('button.primary');
    assert.equal(retry.textContent, 'Try again');
    assert.ok(app.w.document.activeElement === retry);
    assert.equal(retry.getAttribute('aria-describedby'), app.find('[role=alert]').id);
    assert.ok(app.find('[role=alert]').textContent.trim());
    retry.click();
    await wait(() => app.find('nav'));
    const checks = app.requests.filter(r => r.path === '/api/me');
    assert.deepEqual(checks.map(r => r.options.headers.authorization), ['Bearer saved', 'Bearer saved']);
    assert.ok(!app.requests.some(r => r.options.method === 'POST'));
  });
}

test('a rejected current token clears the cloud and voice sessions once', async t => {
  const app = mount(t, () => response(401));
  await wait(() => app.find('#auth-email'));
  assert.equal(app.tokenNow(), null);
  assert.equal(app.native.filter(action => action === 'session_logout').length, 1);
});

for (const status of [200, 401, 503]) {
  test('a delayed ' + status + ' cannot open or clear a replaced session', async t => {
    const pending = Promise.withResolvers();
    let attempts = 0;
    const app = mount(t, () => ++attempts === 1 ? pending.promise : response(200, {user:{id:'B', name:'New User'}}));
    await wait(() => attempts === 1);
    app.w.localStorage.setItem(key, 'replacement');
    pending.resolve(status === 200 ? verified : response(status));
    await wait(() => app.find('[role=alert], nav'));
    assert.equal(app.tokenNow(), 'replacement');
    assert.ok(!app.native.includes('session_logout'));
    assert.ok(!app.find('nav, input[type=password]'));
    assert.match(app.find('[role=alert]').textContent, /sign-in changed/i);
    app.find('button.primary').click();
    await wait(() => app.find('nav'));
    assert.equal(app.find('.profile').textContent, 'NU');
    assert.equal(app.requests.filter(r => r.path === '/api/me')[1].options.headers.authorization, 'Bearer replacement');
  });
}

for (const action of ['login', 'register']) {
  test(action + ' retry verifies the issued token without repeating submission', async t => {
    let attempts = 0;
    const app = mount(t, () => [response(401), response(502), verified][attempts++],
      {token:null, url:'https://icarus.test/' + action});
    await wait(() => app.find('#auth-email') && !app.find('button.primary').disabled);
    if (action === 'register') app.find('#auth-name').value = 'Test User';
    app.find('#auth-email').value = 'test@example.test';
    app.find('#auth-password').value = 'test-passphrase';
    app.find('button.primary').click();
    await wait(() => attempts === 2 && app.find('[role=alert]')?.textContent);
    assert.equal(app.tokenNow(), 'issued');
    assert.ok(!app.find('input[type=password]'));
    app.find('button.primary').click();
    await wait(() => app.find('nav'));
    assert.deepEqual(app.requests.filter(r => r.options.method === 'POST').map(r => r.path), ['/api/auth/' + action]);
  });
}

test('sign-out during a pending check cannot reopen the previous account', async t => {
  const pending = Promise.withResolvers();
  const app = mount(t, () => pending.promise);
  await wait(() => app.requests.length > 0);
  app.w.localStorage.removeItem(key);
  pending.resolve(verified);
  await wait(() => app.find('[role=alert]'));
  assert.ok(!app.find('nav'));
  assert.equal(app.tokenNow(), null);
});

test('manual sign-out returns to the form without restoring the session', async t => {
  const app = mount(t, () => verified);
  await wait(() => app.find('nav'));
  app.find('.profile').click();
  await wait(() => app.find('#auth-email'));
  assert.equal(app.tokenNow(), null);
  assert.equal(app.requests.filter(r => r.path === '/api/me').length, 1);
});

test('bundled on-device startup ignores a stale cloud token and makes no network requests', async t => {
  const app = mount(t, () => response(503), {url:'https://appassets.androidplatform.net/assets/web/index.html'});
  await wait(() => app.find('nav'));
  assert.equal(app.tokenNow(), 'saved');
  assert.equal(app.requests.length, 0);
  assert.ok(!app.native.includes('session_logout'));
});

test('a delayed login cannot overwrite a newer sign-in', async t => {
  const pending = Promise.withResolvers();
  const app = mount(t, () => response(401), {token:null, issue:() => pending.promise});
  await wait(() => app.find('#auth-email') && !app.find('button.primary').disabled);
  app.find('#auth-email').value = 'test@example.test';
  app.find('#auth-password').value = 'test-passphrase';
  app.find('button.primary').click();
  await wait(() => app.requests.some(r => r.path === '/api/auth/login'));
  app.w.localStorage.setItem(key, 'newer');
  pending.resolve(response(200, {token:'late'}));
  await wait(() => app.find('[role=alert]')?.textContent);
  assert.match(app.find('[role=alert]').textContent, /sign-in changed/i);
  assert.equal(app.tokenNow(), 'newer');
  assert.ok(!app.find('nav'));
  assert.equal(app.requests.filter(r => r.path === '/api/me').length, 1);
});


test('ICARUS Core remains hidden until the current session is verified after an outage', async t => {
  let attempts = 0;
  const app = mount(t, () => ++attempts === 1 ? response(503) : verified);
  await wait(() => app.find('[role=alert]'));
  assert.equal(app.find('.icarus-companion, .presence-diamond'), null);
  assert.equal(app.tokenNow(), 'saved');
  app.find('button.primary').click();
  await wait(() => app.find('.presence-diamond'));
  assert.equal(app.w.document.querySelectorAll('.presence-diamond').length, 1);
  assert.ok(app.find('.app-shell .presence-mark'));
  assert.equal(app.tokenNow(), 'saved');
  assert.ok(!app.native.includes('session_logout'));
});
