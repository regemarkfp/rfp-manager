'use strict';
// 1.23.2: approximate prices – daily rates (stand-in for the ECB/Frankfurter service), rates typed by a site admin
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('approximate prices in other currencies', async (t) => {
  let calls = 0;
  const svc = http.createServer((req, res) => { calls++; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ amount: 1, base: 'ZAR', date: '2026-12-11', rates: { USD: 0.0545, EUR: 0.0521, GBP: 0.0432, JPY: 8.4 } })); });
  await new Promise((r) => svc.listen(0, '127.0.0.1', r));
  t.after(() => svc.close());
  const app = await boot({ mode: 'cloud', allowSignup: true, siteAdmins: ['admin@example.com'], fxUrl: `http://127.0.0.1:${svc.address().port}/latest`, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), anon = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Site Admin', email: 'admin@example.com', password: 'correct horse' });
  await admin.post('/api/software', { name: 'CG Motion' });

  let st = (await anon.get('/api/licenses/status/cg-motion')).data;
  assert.deepEqual(st.fx.currencies, ['USD', 'EUR', 'GBP'], 'only the currencies we show, JPY left out');
  assert.equal(st.fx.rates.USD, 0.0545); assert.equal(st.fx.date, '2026-12-11');
  st = (await anon.get('/api/licenses/status/cg-motion')).data;
  assert.equal(calls, 1, 'kept, not fetched on every page');

  // a site admin types "1 USD = 20 ZAR": that wins; another currency can be added by hand
  assert.equal((await anon.put('/api/fx', { USD: 20 })).status, 401);
  const r = await admin.put('/api/fx', { USD: 20, AUD: 12.5 });
  assert.equal(r.data.rates.USD, 0.05); assert.equal(r.data.rates.AUD, 0.08); assert.deepEqual(r.data.manual, ['USD', 'AUD']);
  st = (await anon.get('/api/licenses/status/cg-motion')).data;
  assert.ok(st.fx.currencies.includes('AUD'));
  // back to automatic
  st = (await admin.put('/api/fx', { USD: '', refresh: true })).data;
  assert.equal(st.rates.USD, 0.0545); assert.equal(calls, 2);
});
