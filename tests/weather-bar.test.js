'use strict';
// Ruan's weather bar (1.26.0): the two versions (MAX / MIN or FEELS LIKE), automatic by match status, the values, the template.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot, client } = require('./helpers');
const { fromOneCall, values } = require('../lib/weather');

test('weather bar: versions, values and the Weather group', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_v', { name: 'Test Oval', city: 'Testville', lat: -29.1, lon: 26.2 });
  await put('club', 'club_a', { name: 'Alpha' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Cricket' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Cricket' });
  await put('fixture', 'fixture_1', { sport: 'Cricket', team1: 'squad_a', team2: 'squad_b', venue: 'venue_v', startDate: '2026-12-20', status: 'Scheduled' });

  const now = Math.floor(Date.now() / 1000);
  const W = fromOneCall({ timezone_offset: 7200, current: { temp: 19.6, feels_like: 18.2, humidity: 40, clouds: 0, wind_speed: 5.6, wind_deg: 337, weather: [{ main: 'Clear', description: 'clear sky', icon: '01d' }] },
    hourly: [{ dt: now, temp: 19, pop: 0, wind_speed: 5, weather: [{ description: 'clear sky', icon: '01d' }] }], daily: [{ temp: { min: 11.2, max: 20.4 }, pop: 0 }] });
  W.venue = { id: 'venue_v', name: 'Test Oval', city: 'Testville' }; W.at = Date.now();
  const v = values(W);
  assert.equal(v.weather_city, 'TESTVILLE'); assert.equal(v.weather_conditions, 'CLEAR');
  app.weather.vars = () => v;     // no OpenWeatherMap here

  await app.gfx.setFixture('fixture_1');
  let d = app.gfx.buildData('weather_lt', {}, {}, team);
  assert.equal(d.version, 'day');                                     // automatic: before the match
  assert.equal(d.venue, 'TEST OVAL'); assert.equal(d.city, 'TESTVILLE');
  assert.equal(d.max, '20°'); assert.equal(d.min, '11°'); assert.equal(d.feels, '18°');
  assert.equal(d.wind, '20km/h'); assert.equal(d.wind_dir, 'NNW'); assert.equal(d.rain, '0%'); assert.equal(d.conditions, 'CLEAR');
  assert.equal(d.comp_color1, '#262626');                             // no competition colours: Ruan's dark grey
  // the match goes live: FEELS LIKE
  await put('fixture', 'fixture_1', { sport: 'Cricket', team1: 'squad_a', team2: 'squad_b', venue: 'venue_v', startDate: '2026-12-20', status: 'Live' });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(app.gfx.buildData('weather_lt', {}, {}, team).version, 'now');
  // chosen by hand (Graphics control → Weather → Version)
  app.gfx.weatherVersion = 'day'; assert.equal(app.gfx.buildData('weather_lt', {}, {}, team).version, 'day');
  app.gfx.weatherVersion = 'bogus'; assert.equal(app.gfx.weatherVersion, 'auto');
  // the Weather group (Graphics control → Weather)
  assert.deepEqual(app.gfx.catalog.filter((g) => g.group === 'Weather').map((g) => g.id), ['weather_lt', 'weather_fs', 'lightning_lt']);
  assert.equal(app.gfx.catalog.find((g) => g.id === 'weather_lt').template, 'weather');
});

test('weather bar template: fields, both versions, spelling', () => {
  const html = fs.readFileSync(path.join(__dirname, '../templates/rfp/weather.html'), 'utf8');
  for (const f of ['version', 'venue', 'city', 'max', 'min', 'feels', 'wind', 'wind_dir', 'rain', 'conditions']) assert.match(html, new RegExp('[ ,"]' + f + ':'), f);
  for (const w of ['TEMPERATURE', 'PRECIPITATION', 'FEELS LIKE', 'WIND SPEED', 'CONDITIONS']) assert.ok(html.includes('>' + w), w);
  assert.ok(!/TEMPRATURE|PRECIPTATION/.test(html));
});
