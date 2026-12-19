'use strict';
// 1.45.0: the "fix everything" list – age on every account (13–17 with a parent or guardian, under 13 refused),
// comments and buying by age, emails with an unsubscribe link and the sender's address, no Google Fonts in emails,
// the copyright & take-down page, and "Stop renewing" a subscription through PayFast's API.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { boot, client, until } = require('./helpers');
const fakeMongo = require('./fake-mongo');
const { itnParamString, pfEncode } = require('../lib/pay');

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
// a sign-up straight to the server (the test client adds "adult" by itself)
const raw = (app, p, body, cookie) => fetch(app.url + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rfp': '1', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });

test('age: sign-up, the one-time question, comments and buying', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://site.example', mail: { provider: 'test', from: 'RFP <rfp@example.com>' }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const pw = 'correct horse';
  // no answer, under 13, 13–17 without a parent's email: refused
  assert.equal((await raw(app, '/api/auth/signup', { name: 'Demo Kid', email: 'kid@example.com', password: pw })).status, 400);
  assert.equal((await raw(app, '/api/auth/signup', { name: 'Demo Kid', email: 'kid@example.com', password: pw, age: 'child' })).status, 403);
  assert.equal((await raw(app, '/api/auth/signup', { name: 'Demo Teen', email: 'teen@example.com', password: pw, age: 'teen' })).status, 400);
  assert.equal((await raw(app, '/api/auth/signup', { name: 'Demo Teen', email: 'teen@example.com', password: pw, age: 'teen', guardianEmail: 'teen@example.com' })).status, 400, 'not their own email');
  // 13–17 with a parent or guardian: the account is made and the parent gets a notice (without an unsubscribe link)
  const teen = client(app.url);
  const made = await teen.post('/api/auth/signup', { name: 'Demo Teen', email: 'teen@example.com', password: pw, age: 'teen', guardianEmail: 'parent@example.com', guardianName: 'Demo Parent' });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  assert.equal(made.data.user.age.group, 'teen');
  await until(() => app.mail.outbox.some((m) => m.to.includes('parent@example.com')), 3000, 'parent notice');
  const note = app.mail.outbox.find((m) => m.to.includes('parent@example.com'));
  assert.match(note.text, /13 to 17/); assert.ok(!/Unsubscribe/.test(note.text), 'an essential email has no unsubscribe link');
  assert.equal(note.headers['List-Unsubscribe'], undefined);
  // the answer is kept and can't be changed by the person
  assert.equal((await teen.post('/api/me', { age: 'adult' })).status, 409);

  // an older account (made before 1.45.0) has no answer: commenting asks for it (428), then works
  const old = client(app.url);
  await old.post('/api/auth/signup', { name: 'Demo Old', email: 'old@example.com', password: pw });
  const u = await app.auth.userByEmail('old@example.com');
  await app.save('', 'user', u.id, { ...u.data, age: undefined }, u.id);
  assert.equal((await old.get('/api/me')).data.user.age, null);
  const fx = await app.save('', 'fixture', 'fixture_age', { name: 'Demo Match', website: 'Show' }, u.id);
  assert.equal((await old.post('/api/public/match/' + fx.id + '/comments', { text: 'hello' })).status, 428);
  assert.equal((await old.post('/api/me', { age: 'adult' })).status, 200);
  assert.notEqual((await old.post('/api/public/match/' + fx.id + '/comments', { text: 'hello' })).status, 428);

  // buying: 13–17 may not; a ticket without an account needs "I am 18 or older"
  const buy = await teen.post('/api/public/software/x/buy', {});
  assert.equal(buy.status, 403); assert.match(buy.data.error, /18 or older/);
  const anonTicket = await raw(app, '/api/pay/start', { slug: 'x', kind: 'ticket', email: 'a@example.com' });
  assert.equal(anonTicket.status, 400); assert.match((await anonTicket.json()).error, /18 or older/);
});

test('emails: unsubscribe link and button, sender address, no Google Fonts; the copyright page', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, siteAdmins: ['admin@example.com'], publicUrl: 'https://site.example', mail: { provider: 'test', from: 'RFP <rfp@example.com>' }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Site Admin', email: 'admin@example.com', password: 'correct horse' });
  assert.equal((await admin.put('/api/site/legal', { company: 'Demo Media (Pty) Ltd', address: '1 Demo Street\nDemo Town', email: 'info@example.com' })).status, 200);

  const r = await app.mail.send('someone@example.com', { subject: 'Hello', title: 'Hello', lines: ['A line'] });
  assert.equal(r.sent, 1);
  const m = app.mail.outbox.at(-1);
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(m.html), 'no Google Fonts in emails');
  assert.match(m.html, /https:\/\/site\.example\/fonts\/fonts\.css/);
  assert.match(m.text, /Demo Media \(Pty\) Ltd · 1 Demo Street, Demo Town/);
  const link = /Unsubscribe: (\S+)/.exec(m.text)[1];
  assert.ok(link.startsWith('https://site.example/email/off?t='));
  assert.equal(m.headers['List-Unsubscribe'], `<${link}>`); assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const path = link.replace('https://site.example', '');
  // the page asks first (mail scanners open links); a forged token is refused
  const page = await fetch(app.url + path);
  assert.equal(page.status, 200); assert.match(await page.text(), /someone@example\.com/);
  assert.equal((await fetch(app.url + path + 'x')).status, 400);
  assert.equal((await app.mail.send('someone@example.com', { title: 'Still?' })).sent, 1, 'nothing changed by opening the page');
  // the press (or the mail app's one-click POST, without our header) unsubscribes; essential emails still go
  const off = await fetch(app.url + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.equal(off.status, 200); assert.match(await off.text(), /won't get every email/);
  assert.equal((await app.mail.send('someone@example.com', { title: 'Again' })).sent, 0);
  assert.equal((await app.mail.send('someone@example.com', { title: 'Needed', essential: true })).sent, 1);

  // a channel's "is live" email unsubscribes from that channel only
  const fan = client(app.url);
  await fan.post('/api/auth/signup', { name: 'Demo Fan', email: 'fan@example.com', password: 'correct horse' });
  const f = await app.auth.userByEmail('fan@example.com');
  await app.save('', 'user', f.id, { ...f.data, subscriptions: ['channel_a', 'channel_b'] }, f.id);
  await app.mail.send('fan@example.com', { title: 'Live', unsub: 'channel:channel_a' });
  const chLink = /Unsubscribe: (\S+)/.exec(app.mail.outbox.at(-1).text)[1].replace('https://site.example', '');
  assert.equal((await fetch(app.url + chLink, { method: 'POST' })).status, 200);
  const f2 = await app.auth.userByEmail('fan@example.com');
  assert.deepEqual(f2.data.subscriptions, ['channel_b']); assert.ok(!f2.data.emailOff);

  // the copyright & take-down page (standard text with the company's details)
  const L = (await admin.get('/api/public/legal')).data;
  assert.ok(L.copyrightStandard); assert.match(L.copyright, /take-down notice to info@example\.com/); assert.match(L.copyright, /section 77/);
  assert.equal((await admin.get('/copyright', { accept: 'text/html' })).status, 200);
  assert.match(L.privacy, /no session replay/); assert.match(L.privacy, /under 13/);
});

test('subscriptions: Stop renewing goes to PayFast and keeps the paid period', async (t) => {
  const pf = http.createServer((req, res) => { req.resume(); req.on('end', () => res.end('VALID')); });
  const calls = [];
  const api = http.createServer((req, res) => { calls.push({ method: req.method, url: req.url, headers: req.headers }); req.resume(); req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end('{"code":200,"status":"success"}'); }); });
  await new Promise((r) => pf.listen(0, '127.0.0.1', r)); await new Promise((r) => api.listen(0, '127.0.0.1', r));
  t.after(() => { pf.close(); api.close(); });
  const PASS = 'test pass phrase';
  const app = await boot({ mode: 'cloud', allowSignup: true, siteAdmins: ['admin@example.com'], publicUrl: 'https://site.example', mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' },
    payfastApi: `http://127.0.0.1:${api.address().port}`,
    payfast: { merchantId: '10000100', merchantKey: '46f0cd694581a', passphrase: PASS, sandbox: true, checkIp: false, validateUrl: `http://127.0.0.1:${pf.address().port}/eng/query/validate` } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), buyer = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Site Admin', email: 'admin@example.com', password: 'correct horse' });
  await buyer.post('/api/auth/signup', { name: 'Demo Buyer', email: 'buyer@example.com', password: 'correct horse' });
  await admin.post('/api/software', { name: 'CG Motion' });
  const sub = (await buyer.post('/api/public/software/cg-motion/plans/pro-month/buy', {})).data;
  const pairs = [['m_payment_id', sub.id], ['pf_payment_id', '111'], ['payment_status', 'COMPLETE'], ['item_name', 'x'], ['amount_gross', '199.00'], ['amount_fee', '-2.30'], ['amount_net', '196.70'], ['email_address', 'buyer@example.com'], ['merchant_id', '10000100'], ['token', 'dc0521d3-55fe-269b-fa00-b647310d760f']];
  pairs.push(['signature', md5(itnParamString(pairs) + '&passphrase=' + pfEncode(PASS))]);
  await fetch(app.url + '/api/pay/payfast/itn', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(pairs).toString() });
  await until(async () => (await buyer.get('/api/licenses/mine')).data.list.length === 1, 5000, 'licence');
  const L = (await buyer.get('/api/licenses/mine')).data.list[0];
  assert.equal(L.renews, true);
  assert.equal((await admin.post(`/api/licenses/mine/${L.id}/stop`, {})).status, 404, 'only the owner');
  const stop = await buyer.post(`/api/licenses/mine/${L.id}/stop`, {});
  assert.equal(stop.status, 200, JSON.stringify(stop.data));
  assert.equal(stop.data.license.status, 'cancelled'); assert.equal(stop.data.license.renews, false); assert.equal(stop.data.license.validUntil, L.validUntil);
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.method, 'PUT'); assert.equal(c.url, '/subscriptions/dc0521d3-55fe-269b-fa00-b647310d760f/cancel?testing=true');
  assert.equal(c.headers['merchant-id'], '10000100'); assert.equal(c.headers.version, 'v1');
  const want = md5(['merchant-id=10000100', 'passphrase=' + pfEncode(PASS), 'timestamp=' + pfEncode(c.headers.timestamp), 'version=v1'].join('&'));
  assert.equal(c.headers.signature, want, 'signed as PayFast asks');
  assert.equal((await buyer.post(`/api/licenses/mine/${L.id}/stop`, {})).status, 409, 'already stopped');
});
