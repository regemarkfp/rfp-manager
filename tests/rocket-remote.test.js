'use strict';
// Rocket League remote (2.0): the remote page with a PIN from any browser, what the PIN may change, keyboard shortcuts
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until } = require('./helpers');

function page(app) {
  const got = [];
  const ws = new WebSocket(app.url.replace('http', 'ws') + '/rl/ws');
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  const next = (t, from) => until(() => got.slice(from).find((m) => m.t === t), 3000, t);
  return { ws, got, next, send: (o) => ws.send(JSON.stringify(o)), close: () => ws.close() };
}

test('Rocket League remote: PIN, what it may change, wrong PINs, a new PIN, shortcuts', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  await c.post('/api/orgs', { name: 'Test Org' });

  // the pages
  for (const p of ['/rl/remote', '/rl/keys.js', '/rl/control']) assert.equal((await fetch(app.url + p)).status, 200, p);
  assert.match(await (await fetch(app.url + '/rl/remote')).text(), /REMOTE CONTROL/);

  // no PIN yet: remote control is off
  const a = page(app);
  t.after(() => a.close());
  const hello = await a.next('hello', 0);
  assert.deepEqual([hello.canControl, hello.signedIn, hello.remoteOn], [false, false, false]);
  assert.ok(hello.hotkeys.some(([id, , key]) => id === 'goalA' && key === 'Q'));
  a.send({ t: 'pin', pin: '1234' });
  assert.match((await a.next('auth', 0)).error, /Remote control is off/);

  // the PIN is set by someone signed in; only a hash is kept, never in control (which every page gets)
  assert.equal((await client(app.url).post('/api/rl/pin', { pin: '1234' })).status, 401);
  assert.equal((await c.post('/api/rl/pin', { pin: 'ab' })).status, 400);
  assert.deepEqual((await c.post('/api/rl/pin', { pin: '2468' })).data, { hasPin: true });
  const kept = await app.store.kvGet('rl:remote');
  assert.ok(kept.hash && !JSON.stringify(kept).includes('2468'));
  assert.ok(!JSON.stringify(app.rocket.control).includes('2468'));
  const view = (await c.get('/api/rl')).data.remote;
  assert.equal(view.hasPin, true);
  assert.ok(Array.isArray(view.addresses) && view.port === app.config.port);

  // wrong, then right
  let n = a.got.length;
  a.send({ t: 'pin', pin: '1111' });
  assert.deepEqual([(await a.next('auth', n)).ok, a.got.slice(n).find((m) => m.t === 'auth').error], [false, 'Wrong PIN']);
  n = a.got.length;
  a.send({ t: 'pin', pin: '2468' });
  assert.deepEqual([(await a.next('auth', n)).ok, a.got.slice(n).find((m) => m.t === 'auth').canControl], [true, true]);
  // the match and the graphics: yes
  n = a.got.length;
  a.send({ t: 'control', patch: { title: 'REMOTE FINAL', show: { minimap: true }, series: [1, 0] } });
  await until(() => app.rocket.control.title === 'REMOTE FINAL', 3000, 'remote change');
  assert.deepEqual([app.rocket.control.show.minimap, app.rocket.control.series], [true, [1, 0]]);
  a.send({ t: 'action', name: 'swapTeams' });
  await until(() => app.rocket.control.series[1] === 1, 3000, 'swap');
  // theme, CasparCG and shortcuts: no (sign in for those)
  n = a.got.length;
  a.send({ t: 'control', patch: { theme: { accent: '#ff0000' }, caspar: { on: true }, hotkeys: { goalA: 'M' } } });
  assert.match((await a.next('error', n)).error, /Sign in/);
  assert.notEqual(app.rocket.control.theme.accent, '#ff0000');
  assert.equal(app.rocket.control.caspar.on, false);
  // mixed: the allowed part goes through
  a.send({ t: 'control', patch: { subtitle: 'Grand Final', theme: { accent: '#ff0000' } } });
  await until(() => app.rocket.control.subtitle === 'Grand Final', 3000, 'allowed part');
  assert.notEqual(app.rocket.control.theme.accent, '#ff0000');

  // five wrong PINs from one address: a minute's wait, even for the right one
  const b = page(app);
  t.after(() => b.close());
  await b.next('hello', 0);
  for (let i = 0; i < 5; i++) { const m = b.got.length; b.send({ t: 'pin', pin: '9999' }); await b.next('auth', m); }
  n = b.got.length;
  b.send({ t: 'pin', pin: '2468' });
  const locked = await b.next('auth', n);
  assert.equal(locked.ok, false);
  assert.match(locked.error, /Too many wrong PINs/);

  // a new PIN (or turning it off) locks the remotes out
  n = a.got.length;
  await c.post('/api/rl/pin', { pin: '1357' });
  const out = await a.next('auth', n);
  assert.deepEqual([out.ok, out.canControl, out.error], [false, false, 'The PIN has changed']);
  n = a.got.length;
  a.send({ t: 'control', patch: { title: 'AFTER' } });
  await a.next('error', n);
  assert.equal(app.rocket.control.title, 'REMOTE FINAL');
  assert.deepEqual((await c.post('/api/rl/pin', { pin: '' })).data, { hasPin: false });

  // shortcuts: set by someone signed in, cleaned up (one key name, '' = none)
  await c.post('/api/rl/control', { hotkeys: { goalA: 'k', go: 'not a key', 'show:boost': 'F5', bogus: 'Y' } });
  assert.deepEqual([app.rocket.control.hotkeys.goalA, app.rocket.control.hotkeys.go, app.rocket.control.hotkeys['show:boost'], app.rocket.control.hotkeys.bogus], ['K', '', 'F5', undefined]);
});
