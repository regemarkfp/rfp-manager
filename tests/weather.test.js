'use strict';
// Weather at the venue (1.25.0): the team's OpenWeatherMap key on the website, a venue found from its city, One Call
// answers and the basic API when the key has no One Call, kept 10 minutes, the {weather_…} values and the Weather graphics.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');
const { values, dirOf } = require('../lib/weather');

const GOOD = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', BASIC = 'b1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const now = Math.floor(Date.now() / 1000);
const ONECALL = {
  lat: -29.12, lon: 26.21, timezone_offset: 7200,
  current: { dt: now, sunrise: now - 30000, sunset: now + 9000, temp: 23.4, feels_like: 24.6, pressure: 1012, humidity: 41, uvi: 6.24, clouds: 20, visibility: 10000, wind_speed: 5, wind_deg: 315, wind_gust: 8.3, weather: [{ id: 801, main: 'Clouds', description: 'few clouds', icon: '02d' }] },
  hourly: Array.from({ length: 10 }, (_, i) => ({ dt: now + i * 3600, temp: 23 - i, pop: i / 10, wind_speed: 4, weather: [{ id: 500, main: 'Rain', description: 'light rain', icon: '10d' }] })),
  daily: [{ temp: { min: 12.2, max: 26.8 }, pop: 0.6, summary: 'Afternoon thunderstorms' }],
  alerts: [{ sender_name: 'Test Weather Service', event: 'Severe thunderstorm', start: now, end: now + 7200, description: 'Hail possible' }]
};

test('weather: values for graphics', () => {
  assert.equal(dirOf(0), 'N'); assert.equal(dirOf(315), 'NW'); assert.equal(dirOf(190), 'S');
  const empty = values(null);
  assert.equal(empty.weather_on, '0'); assert.equal(empty.weather_temp, ''); assert.equal(empty.weather_h6_time, '');
});

test('weather at the venue: key on the website, One Call, basic fallback, cache, graphics', async (t) => {
  const calls = [];
  const owm = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), key = u.searchParams.get('appid');
    calls.push(u.pathname);
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (key !== GOOD && key !== BASIC) return send(401, { cod: 401, message: 'Invalid API key.' });
    if (u.pathname === '/geo/1.0/direct') return send(200, u.searchParams.get('q').startsWith('Bloemfontein') ? [{ name: 'Bloemfontein', lat: -29.12, lon: 26.21, country: 'ZA', state: 'Free State' }] : []);
    if (u.pathname === '/data/3.0/onecall') return key === GOOD ? send(200, ONECALL) : send(401, { cod: 401, message: 'Please note that using One Call 3.0 requires a separate subscription' });
    if (u.pathname === '/data/2.5/weather') return send(200, { weather: [{ id: 500, main: 'Rain', description: 'moderate rain', icon: '10d' }], main: { temp: 15.6, feels_like: 15, humidity: 88, pressure: 1009 }, wind: { speed: 2, deg: 90 }, clouds: { all: 90 }, rain: { '1h': 1.25 }, visibility: 8000, sys: { sunrise: now - 30000, sunset: now + 9000 }, timezone: 7200 });
    if (u.pathname === '/data/2.5/forecast') return send(200, { list: [{ dt: now + 3 * 3600, main: { temp: 14 }, pop: 0.9, weather: [{ description: 'heavy rain', icon: '10d' }], wind: { speed: 3 } }, { dt: now + 6 * 3600, main: { temp: 12 }, pop: 0.4, weather: [{ description: 'overcast clouds', icon: '04d' }], wind: { speed: 1 } }] });
    send(404, { message: 'not here' });
  });
  await new Promise((r) => owm.listen(0, r));
  t.after(() => owm.close());
  const app = await boot({ mode: 'cloud', allowSignup: true, weather: { api: 'http://127.0.0.1:' + owm.address().port }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await admin.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_v', { name: 'Test Oval', city: 'Bloemfontein', country: 'South Africa' });
  await put('club', 'club_a', { name: 'Alpha', defaultVenue: 'venue_v' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Rugby' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Rugby' });
  await put('fixture', 'fixture_1', { sport: 'Rugby', team1: 'squad_a', team2: 'squad_b', startDate: new Date().toISOString().slice(0, 10) });   // no venue: the home team's ground

  // no key yet
  assert.equal((await admin.get(`/api/weather/key?team=${team}`)).data.set, false);
  let r = await admin.get(`/api/weather?team=${team}&venue=venue_v`);
  assert.equal(r.status, 409); assert.match(r.data.error, /No weather key/);
  // a key OpenWeatherMap refuses is not kept
  r = await admin.put(`/api/weather/key?team=${team}`, { key: 'ffffffffffffffffffffffffffffffff' });
  assert.equal(r.status, 400); assert.match(r.data.error, /does not accept/);
  r = await admin.put(`/api/weather/key?team=${team}`, { key: GOOD });
  assert.equal(r.status, 200); assert.equal(r.data.set, true);
  assert.equal((await admin.get(`/api/weather/key?team=${team}`)).data.set, true);

  // the venue found from its city, One Call data in one shape
  r = await admin.get(`/api/weather?team=${team}&venue=venue_v`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let w = r.data.weather;
  assert.equal(w.source, 'onecall'); assert.equal(w.venue.how, 'city'); assert.equal(w.venue.found, 'Bloemfontein, Free State, ZA');
  assert.equal(w.now.temp, 23); assert.equal(w.now.windKmh, 18); assert.equal(w.now.gustKmh, 30); assert.equal(w.now.desc, 'Few clouds');
  assert.equal(w.today.max, 27); assert.equal(w.alerts[0].event, 'Severe thunderstorm');
  assert.ok(calls.includes('/geo/1.0/direct'));
  // kept: asking again does not go to OpenWeatherMap; the match's venue comes from the home team's ground
  const n = calls.length;
  r = await admin.get(`/api/weather?team=${team}&fixture=fixture_1`);
  assert.equal(r.status, 200); assert.equal(r.data.weather.now.temp, 23); assert.equal(calls.length, n);
  // the venue's own latitude/longitude wins over the city (no new look-up)
  await put('venue', 'venue_v', { name: 'Test Oval', city: 'Bloemfontein', country: 'South Africa', lat: -29.1, lon: 26.2 });
  r = await admin.get(`/api/weather?team=${team}&venue=venue_v&fresh=1`);
  assert.equal(r.data.weather.venue.how, 'venue'); assert.equal(calls.filter((p) => p === '/geo/1.0/direct').length, 1);

  // values for templates
  const v = values(w);
  assert.equal(v.weather_on, '1'); assert.equal(v.weather_temp, '23°'); assert.equal(v.weather_wind, '18 km/h NW'); assert.equal(v.weather_venue, 'TEST OVAL');
  assert.equal(v.weather_rain_chance, '0%'); assert.equal(v.weather_h1_rain, '10%'); assert.equal(v.weather_h1_desc, 'Light rain'); assert.match(v.weather_h1_icon, /10d@2x\.png$/);
  assert.equal(v.weather_line, '23° · Few clouds · Wind 18 km/h NW · Rain 0%'); assert.equal(v.weather_alert, 'Severe thunderstorm');
  assert.match(v.weather_sunset, /^\d\d:\d\d$/); assert.equal(v.weather_today, 'Low 12° · High 27° · Rain 60%');

  // the Weather graphics for the match on air
  if (app.gfx && app.gfx.buildData) {
    await app.gfx.setFixture('fixture_1').catch(() => {});
    const lt = app.gfx.buildData('weather_lt', {}, {}, team);
    assert.equal(lt.venue, 'TEST OVAL'); assert.equal(lt.weather_line.slice(0, 15), '23° · Few clouds');   // Ruan's weather bar (1.26.1)
    const fs = app.gfx.buildData('weather_fs', {}, {}, team);
    assert.equal(fs.layout, 'table'); assert.equal(fs.r1_c1, 'NOW'); assert.equal(fs.r1_c2, '23°'); assert.ok(Number(fs.rows) >= 2);
    assert.equal(fs.weather_temp, '23°');
  }

  // a key without One Call: the basic current weather + 3-hourly forecast
  await admin.put(`/api/weather/key?team=${team}`, { key: BASIC });
  r = await admin.get(`/api/weather?team=${team}&venue=venue_v`);
  w = r.data.weather;
  assert.equal(w.source, 'basic'); assert.equal(w.now.temp, 16); assert.equal(w.now.rainMm, 1.3); assert.equal(w.now.pop, 90); assert.equal(w.next.length, 2); assert.equal(w.step, 3);

  // other people's venues and teams
  const other = client(app.url);
  await other.post('/api/auth/signup', { name: 'Other', email: 'other@example.com', password: 'correct horse' });
  assert.equal((await other.get(`/api/weather?team=${team}&venue=venue_v`)).status, 403);
  assert.equal((await other.put(`/api/weather/key?team=${team}`, { key: GOOD })).status, 403);
});

test('weather on a production PC: asked from the website with the machine key, on the Weather graphics', async (t) => {
  const { until } = require('./helpers');
  const owm = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.writeHead(u.searchParams.get('appid') === GOOD ? 200 : 401, { 'content-type': 'application/json' });
    if (u.pathname === '/data/3.0/onecall') return res.end(JSON.stringify(ONECALL));
    res.end(JSON.stringify({ weather: [{ description: 'clear sky', icon: '01d' }], main: { temp: 20 }, wind: { speed: 1 }, sys: {}, timezone: 7200 }));
  });
  await new Promise((r) => owm.listen(0, r));
  t.after(() => owm.close());
  const cloud = await boot({ mode: 'cloud', allowSignup: true, weather: { api: 'http://127.0.0.1:' + owm.address().port }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const web = client(cloud.url);
  await web.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await web.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await web.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_v', { name: 'Test Oval', city: 'Bloemfontein', lat: -29.1, lon: 26.2 });
  await put('club', 'club_a', { name: 'Alpha' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Rugby' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Rugby' });
  await put('fixture', 'fixture_1', { sport: 'Rugby', team1: 'squad_a', team2: 'squad_b', venue: 'venue_v', startDate: new Date().toISOString().slice(0, 10) });
  assert.equal((await web.put(`/api/weather/key?team=${team}`, { key: GOOD })).status, 200);
  const key = (await web.post('/api/keys', { name: 'OB truck' })).data.key;
  const pc = await boot({ syncSeconds: 2 });
  t.after(() => pc.stop());
  const c = client(pc.url);
  assert.equal((await c.post('/api/setup/link', { url: cloud.url, key })).status, 200);
  await until(async () => !!pc.cache.get('fixture_1'), 4000, 'the match to reach the PC');
  // the key stays on the website: the PC cannot read or set it, and asks the website for the weather
  assert.equal((await pc.store.kvGet('weather:key:' + team)) || '', '');
  const w = await pc.weather.forVenue(team, 'venue_v');
  assert.equal(w.now.temp, 23); assert.equal(w.venue.how, 'venue');
  await pc.gfx.setFixture('fixture_1');
  const lt = pc.gfx.buildData('weather_lt', {}, {}, team);
  assert.equal(lt.venue, 'TEST OVAL'); assert.equal(lt.wind, '18km/h'); assert.equal(lt.wind_dir, 'NW'); assert.equal(lt.rain, '0%');   // Ruan's weather bar (1.26.1)
  const fs = pc.gfx.buildData('weather_fs', {}, {}, team);
  assert.equal(fs.title, 'WEATHER'); assert.equal(fs.r1_c3, 'FEW CLOUDS'); assert.equal(fs.r2_c3, 'LIGHT RAIN'); assert.match(fs.subtitle, /^TEST OVAL · LOW 12°/);
  // every graphic and the vMix data get the {weather_…} values of the match on air
  const vals = pc.gfx.liveValues();
  assert.equal(vals.weather_temp, '23°'); assert.equal(vals.weather_alert, 'Severe thunderstorm');
  const vars = pc.gfx.variables('', []).vars || pc.gfx.variables('', []);
  const wv = (Array.isArray(vars) ? vars : vars.vars || []).find((x) => x.key === 'weather_temp');
  if (wv) assert.equal(wv.group, 'Weather at the venue');
});

test('lightning: Xweather key and settings on the website, the watch on a production PC, levels and all clear', async (t) => {
  const { until } = require('./helpers');
  const ID = 'testclientid123', SECRET = 'testsecret_abcdefghij';
  let strikes = [], hits = 0, down = 0;
  const xw = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.searchParams.get('client_id') !== ID || u.searchParams.get('client_secret') !== SECRET) return send(401, { success: false, error: { code: 'invalid_client', description: 'bad' }, response: [] });
    if (u.pathname !== '/lightning/closest') return send(400, { success: false, error: { code: 'invalid_request' } });
    hits++;
    if (down) return send(down, { success: false, error: { code: 'internal_error', description: 'Service unavailable' }, response: [] });
    assert.match(u.searchParams.get('p'), /^-?\d/); assert.equal(u.searchParams.get('radius'), '100km');
    if (u.searchParams.get('p') === '0,0') return send(200, { success: true, error: { code: 'warn_no_data', description: 'No data' }, response: [] });
    send(200, { success: true, error: null, response: strikes.map((s) => ({ id: 'x', loc: {}, ob: { timestamp: Math.floor((Date.now() - s.ago * 1000) / 1000), pulse: { type: s.type || 'cg', peakamp: -7000 } }, relativeTo: { distanceKM: s.km, bearingENG: s.dir, bearing: 300 } })) });
  });
  await new Promise((r) => xw.listen(0, r));
  t.after(() => xw.close());
  const cloud = await boot({ mode: 'cloud', allowSignup: true, lightning: { api: 'http://127.0.0.1:' + xw.address().port }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const web = client(cloud.url);
  await web.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await web.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await web.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_v', { name: 'Test Oval', lat: -29.1, lon: 26.2 });
  await put('club', 'club_a', { name: 'Alpha' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Rugby' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Rugby' });
  await put('fixture', 'fixture_1', { sport: 'Rugby', team1: 'squad_a', team2: 'squad_b', venue: 'venue_v', startDate: new Date().toISOString().slice(0, 10) });

  assert.equal((await web.get(`/api/lightning?team=${team}&venue=venue_v`)).status, 409);
  let r = await web.put(`/api/lightning/key?team=${team}`, { id: ID, secret: 'wrongsecret_123456' });
  assert.equal(r.status, 400); assert.match(r.data.error, /does not accept/);
  r = await web.put(`/api/lightning/key?team=${team}`, { id: ID, secret: SECRET });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.set, true);
  r = await web.put(`/api/lightning/settings?team=${team}`, { warnKm: 25, dangerKm: 40, clearMin: 30, everyMin: 99 });
  assert.deepEqual(r.data.cfg, { warnKm: 25, dangerKm: 25, clearMin: 30, everyMin: 15 });   // danger never further than warning; at most every 15 min
  await web.put(`/api/lightning/settings?team=${team}`, { warnKm: 20, dangerKm: 10, clearMin: 30, everyMin: 5 });

  strikes = [{ km: 42.3, dir: 'WNW', ago: 60, type: 'ic' }, { km: 55, dir: 'W', ago: 100 }];
  r = await web.get(`/api/lightning?team=${team}&fixture=fixture_1`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.lightning.count, 2); assert.equal(r.data.lightning.nearest.km, 42.3); assert.equal(r.data.lightning.nearest.type, 'IC'); assert.equal(r.data.lightning.cfg.dangerKm, 10);
  const n = hits;
  await web.get(`/api/lightning?team=${team}&venue=venue_v`);
  assert.equal(hits, n);   // shared for a few minutes
  assert.equal((await web.get(`/api/lightning/settings?team=${team}`)).data.used, 2);   // the key check + one look

  // the watch on a production PC
  const key = (await web.post('/api/keys', { name: 'OB truck' })).data.key;
  const pc = await boot({ syncSeconds: 2 });
  t.after(() => { pc.lightning.stop(); return pc.stop(); });
  const c = client(pc.url);
  assert.equal((await c.post('/api/setup/link', { url: cloud.url, key })).status, 200);
  await until(async () => !!pc.cache.get('fixture_1'), 4000, 'the match to reach the PC');
  await assert.rejects(pc.lightning.start(team, ''), /match on air/);
  let s = await pc.lightning.start(team, 'fixture_1');
  assert.equal(s.on, true); assert.equal(s.level, 'near'); assert.equal(s.nearest.km, 42.3);
  let v = pc.lightning.vars();
  assert.equal(v.lightning_line, 'Nearest strike 42.3 km WNW, 1 min ago'); assert.equal(v.lightning_status, 'LIGHTNING IN THE AREA'); assert.equal(v.lightning_allclear, '');
  // it comes closer (the website shares answers for 4 minutes: shareMs 0 here after the first check)
  cloud.config.lightning.shareMs = 0;
  strikes = [{ km: 8.4, dir: 'NW', ago: 30 }, { km: 16, dir: 'N', ago: 200 }];
  s = await pc.lightning.start(team, 'fixture_1');
  assert.equal(s.level, 'danger'); assert.equal(s.nearest.km, 8.4); assert.ok(s.allClearAt > Date.now() + 29 * 60000);
  v = pc.lightning.vars();
  assert.equal(v.lightning_status, 'PLAY SUSPENDED'); assert.match(v.lightning_allclear, /^All clear in (29|30) min$/); assert.equal(v.lightning_km, '8.4'); assert.equal(v.lightning_dir, 'NW');
  await pc.gfx.setFixture('fixture_1');
  const lt = pc.gfx.buildData('lightning_lt', {}, {}, team);
  assert.equal(lt.line1, 'PLAY SUSPENDED: LIGHTNING'); assert.match(lt.line2, /^NEAREST STRIKE 8\.4 KM NW, JUST NOW · ALL CLEAR IN (29|30) MIN$/);
  assert.equal(pc.gfx.liveValues().lightning_level, 'danger');
  // the storm moves off: the strikes stop, but it stays danger until 30 minutes after the last close one
  strikes = [];
  s = await pc.lightning.start(team, 'fixture_1');
  assert.equal(s.level, 'danger'); assert.equal(pc.lightning.vars().lightning_line, 'No lightning within 100 km');
  // Xweather has a bad moment (1.25.4): the reason reaches the PC (not "502 Bad Gateway"; status 424 so Cloudflare leaves it), tried again after 1 minute
  down = 503;
  const bad = await web.get(`/api/lightning?team=${team}&venue=venue_v`);
  assert.equal(bad.status, 424); assert.equal(bad.data.error, 'Service unavailable');
  s = await pc.lightning.start(team, 'fixture_1');
  assert.equal(s.error, 'Service unavailable'); assert.ok(s.errorAt > 0); assert.ok(s.next - Date.now() <= 61000 && s.next - Date.now() > 50000, 'retry in a minute');
  assert.equal(s.level, 'danger');   // the last reading stays
  down = 0;
  // off
  s = pc.lightning.stop();
  assert.equal(s.on, false);
  assert.equal((await client(cloud.url).get(`/api/lightning?team=${team}&venue=venue_v`)).status, 401);
});
