'use strict';
// Vercel in front of the website (lib/edge.js, deploy/vercel): only requests with the secret are treated as the visitor's
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot } = require('./helpers');

const SECRET = 'test-edge-secret-0123456789abcdef';
const VIA = { 'x-rfp-edge': SECRET, 'x-forwarded-host': 'site.example', 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7, 198.51.100.1', 'x-forwarded-proto': 'https' };

test('Vercel edge: secret header, host, cookies for the live connection, what the CDN may keep', async (t) => {
  const app = await boot({ edge: { secret: SECRET, wsHost: 'origin.site.example' } });
  t.after(() => app.stop());
  const get = (p, h = {}) => fetch(app.url + p, { headers: h });

  // straight to the server, or with a wrong secret: nothing changes
  assert.deepEqual(await (await get('/healthz')).json(), { ok: true });
  assert.deepEqual(await (await get('/healthz', { ...VIA, 'x-rfp-edge': 'wrong' })).json(), { ok: true });
  let r = await get('/', { ...VIA, 'x-rfp-edge': 'wrong', accept: 'text/html' });
  assert.equal(r.headers.get('vercel-cdn-cache-control'), null);
  assert.ok(!String(r.headers.get('set-cookie') || '').includes('rfp_ws'));

  // through Vercel: the website's host
  assert.deepEqual(await (await get('/healthz', VIA)).json(), { ok: true, edge: 'vercel', host: 'site.example' });
  assert.equal((await (await get('/healthz', { ...VIA, 'x-forwarded-host': 'bad host/../x' })).json()).host, '127.0.0.1:' + app.config.port);

  // a page: the live-connection cookie, and not kept by the CDN
  r = await get('/', { ...VIA, accept: 'text/html' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie') || '', /rfp_ws=origin\.site\.example; Path=\/; SameSite=Lax; Max-Age=86400; Secure/);
  assert.equal(r.headers.get('vercel-cdn-cache-control'), 'private, no-store');
  // the API: never kept, no live-connection cookie
  r = await get('/api/config', VIA);
  assert.equal(r.headers.get('vercel-cdn-cache-control'), 'private, no-store');
  assert.ok(!String(r.headers.get('set-cookie') || '').includes('rfp_ws'));
  // fonts: kept a day
  r = await get('/fonts/fonts.css', VIA);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('vercel-cdn-cache-control'), 'max-age=86400');

  // signing in through Vercel: a secure cookie, and the answer is not kept
  r = await fetch(app.url + '/api/auth/signup', { method: 'POST', headers: { ...VIA, 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ name: 'Test Person', email: 'person@example.com', password: 'correct horse' }) });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie') || '', /rfp_sid=.*Secure/);
  assert.equal(r.headers.get('vercel-cdn-cache-control'), 'private, no-store');

  // no secret configured: the header means nothing
  app.config.edge = {};
  assert.deepEqual(await (await get('/healthz', VIA)).json(), { ok: true });
});

test('the pages open their live connection where rfp_ws says, else on their own address; vercel.json sends the secret', () => {
  const root = path.join(__dirname, '..');
  for (const f of ['public/js/app.js', 'public/live/js/common.js', 'templates/rfp/rocket/lib.js']) assert.match(fs.readFileSync(path.join(root, f), 'utf8'), /rfp_ws=\(\[\^;\]\+\)\/\) \|\| \[\]\)\[1\] \|\| location\.host/, f);
  const v = JSON.parse(fs.readFileSync(path.join(root, 'deploy/vercel/vercel.json'), 'utf8'));
  const r = v.routes[0];
  assert.equal(r.src, '/(.*)');
  assert.match(r.dest, /^https:\/\/[^/]+\/\$1$/);
  assert.deepEqual([r.transforms[0].type, r.transforms[0].op, r.transforms[0].target.key, r.transforms[0].args, r.transforms[0].env], ['request.headers', 'set', 'x-rfp-edge', '$RFP_EDGE_SECRET', ['RFP_EDGE_SECRET']]);
});
