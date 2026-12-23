'use strict';
// 1.54.0: the security log (sign-ins, wrong passwords, an account locked after 8, "Was this you?" for a new device,
// the Universe's Security tab), the Trust centre (/api/public/trust and the site admin's check dates) and the release
// form on a tablet (kiosk).
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until } = require('./helpers');
const fakeMongo = require('./fake-mongo');
const { deviceName } = require('../lib/seclog');

const login = (app, email, password, ua) => fetch(app.url + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rfp': '1', 'user-agent': ua, 'x-forwarded-for': '203.0.113.' + Math.floor(Math.random() * 200) }, body: JSON.stringify({ email, password }) });

test('security log: new device email, account lock after 8 wrong passwords, Universe security tab', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://site.example', adminUrl: 'https://admin.site.example', siteAdmins: ['admin@example.com'], superUsers: ['boss@site.example'],
    mail: { provider: 'test', from: 'RFP <rfp@example.com>' }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'), 'Chrome on Windows');
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'), 'Safari on iPhone / iPad');
  const a = client(app.url);
  await a.post('/api/auth/signup', { name: 'Demo Person', email: 'demo@example.com', password: 'correct horse' });
  const before = app.mail.outbox.length;
  const win = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36', mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/120.0';
  assert.equal((await login(app, 'demo@example.com', 'correct horse', win)).status, 200);
  await until(() => app.mail.outbox.length > before, 3000, 'new device email');
  const m = app.mail.outbox.at(-1);
  assert.ok(m.to.includes('demo@example.com') && /Was this you/.test(m.html) && /Chrome on Windows/.test(m.text));
  const n = app.mail.outbox.length;
  assert.equal((await login(app, 'demo@example.com', 'correct horse', win)).status, 200);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(app.mail.outbox.length, n, 'a known device: no email');
  // 8 wrong passwords lock the account for 15 minutes, even from different addresses and with the right password after
  for (let i = 0; i < 8; i++) assert.equal((await login(app, 'demo@example.com', 'wrong ' + i, mac)).status, 401);
  const locked = await login(app, 'demo@example.com', 'correct horse', mac);
  assert.equal(locked.status, 429); assert.match((await locked.json()).error, /15 minutes/);
  // the Universe
  await app.store.kvSet('super:boss@site.example', { hash: require('../lib/auth').hashPassword('a long enough secret') });
  const su = client(app.url);
  assert.equal((await su.post('/api/super/login', { email: 'boss@site.example', password: 'a long enough secret' })).status, 200);
  const v = (await su.get('/api/super/security?hours=24')).data;
  assert.ok(v.counts.signin >= 3, 'sign-ins'); assert.equal(v.counts.fail, 8); assert.equal(v.counts.locked, 1); assert.ok(v.counts.device >= 1); assert.equal(v.counts.super, 1);
  assert.equal(v.locked[0].email, 'demo@example.com');
  assert.ok(v.events[0].at >= v.events.at(-1).at, 'newest first');
  assert.equal((await a.get('/api/super/security')).status, 401, 'not for everyone');
});

test('Trust centre: public status board, check dates by a site admin; release form on a tablet', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://site.example', siteAdmins: ['admin@example.com'], mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), anon = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Site Admin', email: 'admin@example.com', password: 'correct horse' });
  let v = (await anon.get('/api/public/trust')).data;
  const by = (id) => v.items.find((i) => i.id === id);
  assert.equal(by('https').state, 'ok'); assert.equal(by('seccheck').state, 'off'); assert.equal(by('popia').state, 'warn');
  assert.ok(!JSON.stringify(v).includes('admin@example.com'), 'no personal details');
  assert.equal((await anon.put('/api/site/trust', { securityCheck: '2026-01-01' })).status, 401);
  assert.equal((await admin.put('/api/site/trust', { securityCheck: '2999-01-01' })).status, 400, 'not in the future');
  const today = new Date().toISOString().slice(0, 10);
  assert.equal((await admin.put('/api/site/trust', { securityCheck: today, legalCheck: '2020-01-01', securityNote: 'Checked by our weekly agent.' })).status, 200);
  await admin.put('/api/site/legal', { company: 'Demo Media (Pty) Ltd', regNo: '2026/000000/07', infoOfficer: 'Demo Officer, privacy@example.com' });
  app.trust.setChecks({ securityCheck: today, legalCheck: '2020-01-01', securityNote: 'Checked by our weekly agent.' });
  await new Promise((r) => setTimeout(r, 50));
  v = (await anon.get('/api/public/trust')).data;
  assert.equal(by('seccheck').state, 'ok'); assert.equal(by('seccheck').value, 'Today'); assert.equal(by('seccheck').text, 'Checked by our weekly agent.');
  assert.equal(by('legalcheck').state, 'warn', 'older than 14 days'); assert.equal(by('popia').state, 'ok'); assert.equal(by('company').value, '2026/000000/07');
  assert.equal(v.allOk, false);
  // a release signed on the tablet at the venue
  const team = (await admin.post('/api/orgs', { name: 'Demo Media' })).data.id;
  const form = (await admin.put(`/api/docs/releaseForm/rform_tab?team=${team}`, { data: { name: 'Venue release', active: true } })).data.doc;
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal((await anon.post('/api/public/release/' + form.data.key, { name: 'Test Adult', agree: true, image: PNG, kiosk: true })).status, 200);
  const rel = (await app.store.listType('release'))[0];
  assert.equal(rel.data.signature.place, 'tablet');
});
