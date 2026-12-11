'use strict';
// 1.23.0: app licences – plans (beta: not enforced), buying a once-off licence and a PayFast subscription (renewal,
// cancel), activation with a signed token, seats, deactivation, My licences, licences issued by a site admin.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { boot, client, until } = require('./helpers');
const fakeMongo = require('./fake-mongo');
const { itnParamString, pfEncode } = require('../lib/pay');

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
test('licences: plans, buying, renewals, activation and seats', async (t) => {
  const pf = http.createServer((req, res) => { req.resume(); req.on('end', () => res.end('VALID')); });
  await new Promise((r) => pf.listen(0, '127.0.0.1', r));
  t.after(() => pf.close());
  const PASS = 'test pass phrase';
  const app = await boot({ mode: 'cloud', allowSignup: true, siteAdmins: ['admin@example.com'], publicUrl: 'https://site.example', mail: { provider: 'test', from: 'RFP <rfp@example.com>' }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' },
    payfast: { merchantId: '10000100', merchantKey: '46f0cd694581a', passphrase: PASS, sandbox: true, checkIp: false, validateUrl: `http://127.0.0.1:${pf.address().port}/eng/query/validate` } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), buyer = client(app.url), anon = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Site Admin', email: 'admin@example.com', password: 'correct horse' });
  await buyer.post('/api/auth/signup', { name: 'Demo Buyer', email: 'buyer@example.com', password: 'correct horse' });
  await admin.post('/api/software', { name: 'CG Motion', tagline: 'Broadcast graphics' });

  // the app's view: beta – not enforced, plans listed, CORS for the app
  let r = await fetch(app.url + '/api/licenses/status/cg-motion');
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  let st = await r.json();
  assert.equal(st.enforce, false); assert.ok(st.message.includes('beta'));
  assert.deepEqual(st.plans.map((p) => p.id), ['pro-month', 'pro-year', 'pro-once', 'studio-year', 'updates-year']);
  assert.equal((await fetch(app.url + '/api/licenses/activate', { method: 'OPTIONS' })).status, 204);

  // buying needs an account
  assert.equal((await anon.post('/api/public/software/cg-motion/plans/pro-once/buy', {})).status, 401);
  assert.equal((await buyer.post('/api/public/software/cg-motion/plans/nope/buy', {})).status, 404);
  const itn = (id, amount, status = 'COMPLETE', ref = String(Math.floor(Math.random() * 1e7)), extra = []) => {
    const pairs = [['m_payment_id', id], ['pf_payment_id', ref], ['payment_status', status], ['item_name', 'x'], ['amount_gross', amount], ['amount_fee', '-2.30'], ['amount_net', String(Number(amount) - 2.3)], ['email_address', 'buyer@example.com'], ['merchant_id', '10000100'], ...extra];
    pairs.push(['signature', md5(itnParamString(pairs) + '&passphrase=' + pfEncode(PASS))]);
    return fetch(app.url + '/api/pay/payfast/itn', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(pairs).toString() }).then((x) => x.status);
  };
  // PayFast gets its answer at once; the payment is handled right after
  const settle = () => new Promise((r) => setTimeout(r, 250));
  const lics = async () => (await buyer.get('/api/licenses/mine')).data.list;

  // a once-off licence: a key by email, a year of updates, no end date
  const once = (await buyer.post('/api/public/software/cg-motion/plans/pro-once/buy', {})).data;
  const f = Object.fromEntries(once.fields);
  assert.equal(f.amount, '2999.00'); assert.equal(f.subscription_type, undefined);
  assert.equal(await itn(once.id, '2999.00'), 200);
  await until(async () => (await lics()).length === 1, 5000, 'licence made');
  let mine = (await buyer.get('/api/licenses/mine')).data.list;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].productName, 'CG Motion'); assert.equal(mine[0].updatesPrice, 990, 'a once-off licence offers another year of updates');
  const L1 = mine[0];
  assert.match(L1.key, /^CGM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(L1.validUntil, 0); assert.ok(L1.updatesUntil > Date.now() + 360 * 86400e3);
  const mail = app.mail.outbox.find((m) => String(m.to).includes('buyer@example.com') && /licence/i.test(m.subject));
  assert.ok(mail && JSON.stringify(mail).includes(L1.key), 'the key goes out by email');

  // activation: a signed token the app can check with the public key; seats
  const act = async (machine, key = L1.key) => { const x = await fetch(app.url + '/api/licenses/activate', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ key: key.toLowerCase().replace(/-/g, ' '), machine, name: 'PC ' + machine, product: 'cg-motion', version: '1.7.0' }) }); return { status: x.status, data: await x.json() }; };
  const a1 = await act('m1');
  assert.equal(a1.status, 200, JSON.stringify(a1.data));
  const pk = await (await fetch(app.url + '/api/licenses/public-key')).json();
  const [body, sig] = a1.data.token.split('.');
  const ok = crypto.verify('sha256', Buffer.from(body), { key: crypto.createPublicKey({ key: Buffer.from(pk.spki, 'base64'), format: 'der', type: 'spki' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
  assert.ok(ok, 'the token is signed by the website');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  assert.equal(payload.tier, 'pro'); assert.equal(payload.machine, 'm1'); assert.ok(payload.checkBy > Date.now() + 29 * 86400e3);
  assert.equal((await act('m1')).status, 200, 'the same computer again');
  assert.equal((await act('m2')).status, 200);
  const a3 = await act('m3');
  assert.equal(a3.status, 409); assert.match(a3.data.error, /already on 2 computers/);
  assert.equal((await buyer.post(`/api/licenses/mine/${L1.id}/deactivate`, { machine: 'm2' })).status, 200);
  assert.equal((await act('m3')).status, 200, 'a seat freed on the website');
  assert.equal((await act('m9', 'CGM-XXXX-XXXX-XXXX-XXXX')).status, 404);
  assert.equal((await fetch(app.url + '/api/licenses/deactivate', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ key: L1.key, machine: 'm3' }) })).status, 200);

  // another year of updates for the once-off licence
  const upd = (await buyer.post('/api/public/software/cg-motion/plans/updates-year/buy', { license: L1.id })).data;
  assert.equal(await itn(upd.id, '990.00'), 200);
  await settle();
  mine = (await buyer.get('/api/licenses/mine')).data.list;
  assert.ok(mine.find((x) => x.id === L1.id).updatesUntil > Date.now() + 725 * 86400e3);

  // a monthly subscription: PayFast's subscription fields, renewals extend it, a cancel keeps what is paid for
  const sub = (await buyer.post('/api/public/software/cg-motion/plans/pro-month/buy', {})).data;
  const sf = Object.fromEntries(sub.fields);
  assert.deepEqual([sf.subscription_type, sf.recurring_amount, sf.frequency, sf.cycles], ['1', '199.00', '3', '0']);
  const names = sub.fields.map(([k]) => k);
  assert.ok(names.indexOf('subscription_type') > names.indexOf('item_name') && names.at(-1) === 'signature');
  assert.equal(await itn(sub.id, '199.00', 'COMPLETE', 'first', [['token', 'tok-1']]), 200);
  await until(async () => (await lics()).some((x) => x.plan === 'pro-month'), 5000, 'subscription licence');
  let L2 = (await buyer.get('/api/licenses/mine')).data.list.find((x) => x.plan === 'pro-month');
  assert.equal(L2.renews, true);
  const until1 = L2.validUntil;
  assert.ok(until1 > Date.now() + 30 * 86400e3 && until1 < Date.now() + 40 * 86400e3);
  assert.equal(await itn(sub.id, '199.00', 'COMPLETE', 'first'), 200, 'the same payment again changes nothing');
  await settle();
  assert.equal((await buyer.get('/api/licenses/mine')).data.list.find((x) => x.id === L2.id).validUntil, until1);
  assert.equal(await itn(sub.id, '199.00', 'COMPLETE', 'second'), 200);
  await settle();
  const until2 = (await buyer.get('/api/licenses/mine')).data.list.find((x) => x.id === L2.id).validUntil;
  assert.ok(until2 > until1 + 25 * 86400e3, 'a renewal adds a month');
  assert.equal(await itn(sub.id, '199.00', 'CANCELLED', 'third'), 200);
  await settle();
  L2 = (await buyer.get('/api/licenses/mine')).data.list.find((x) => x.id === L2.id);
  assert.equal(L2.status, 'cancelled'); assert.equal(L2.validUntil, until2);

  // the site admin: issue a licence by hand (beta testers), switch one off, enforce, prices
  assert.equal((await buyer.get('/api/licenses/admin/cg-motion')).status, 403);
  const given = (await admin.post('/api/licenses/admin/issue', { product: 'cg-motion', email: 'tester@example.com', days: 365, seats: 1, send: true })).data;
  assert.match(given.key, /^CGM-/);
  assert.ok(app.mail.outbox.some((m) => String(m.to).includes('tester@example.com')));
  const list = (await admin.get('/api/licenses/admin/cg-motion')).data.list;
  assert.equal(list.length, 3);
  await admin.post('/api/licenses/admin/change/' + L1.id, { status: 'revoked' });
  assert.equal((await act('m1')).status, 403);
  st = (await admin.put('/api/licenses/settings', { slug: 'cg-motion', enforce: true })).data;
  assert.equal(st.enforce, true);
  st = (await admin.put('/api/licenses/settings', { slug: 'cg-motion', plans: [{ id: 'pro-month', name: 'Pro – monthly', kind: 'month', price: 249, seats: 2 }] })).data;
  assert.deepEqual(st.plans.map((p) => [p.id, p.price]), [['pro-month', 249]]);
  assert.equal((await fetch(app.url + '/api/licenses/status/cg-motion').then((x) => x.json())).enforce, true);
});
