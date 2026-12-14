'use strict';
// The weather map's layers (1.28.0): OpenWeatherMap tiles through the website (the key stays there), checked and kept.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('weather map tiles: through the website with the team key, only real layers and tiles', async (t) => {
  let hits = 0, lastUrl = '';
  const owm = http.createServer((req, res) => { hits++; lastUrl = req.url; res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.from('PNGDATA')); });
  await new Promise((r) => owm.listen(0, r));
  t.after(() => owm.close());
  const cloud = await boot({ mode: 'cloud', allowSignup: true, weather: { tiles: 'http://127.0.0.1:' + owm.address().port }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const c = client(cloud.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  assert.equal((await c.get(`/api/weather/tile/precipitation_new/9/290/300?team=${team}`)).status, 409);    // no key yet
  await cloud.store.kvSet('weather:key:' + team, 'abcdefghijklmnop1234');
  const r = await c.get(`/api/weather/tile/precipitation_new/9/290/300?team=${team}`);
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); assert.equal(r.data.toString(), 'PNGDATA');
  assert.equal(lastUrl, '/map/precipitation_new/9/290/300.png?appid=abcdefghijklmnop1234');
  await c.get(`/api/weather/tile/precipitation_new/9/290/300?team=${team}`);
  assert.equal(hits, 1);                                                              // kept for 10 minutes
  assert.equal((await c.get(`/api/weather/tile/evil/9/290/300?team=${team}`)).status, 400);
  assert.equal((await c.get(`/api/weather/tile/clouds_new/9/999/300?team=${team}`)).status, 400);
  assert.equal((await client(cloud.url).get(`/api/weather/tile/clouds_new/9/290/300?team=${team}`)).status, 401);   // signed in only
});
