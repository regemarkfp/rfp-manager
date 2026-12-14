'use strict';
// The weather forecast on the call sheet (1.26.1): the days of a production at its venue, from the forecast days.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const { fromOneCall, fromBasic } = require('../lib/weather');

test('forecast days from both OpenWeatherMap answers', () => {
  const t0 = Date.parse('2026-12-20T10:00:00Z') / 1000;
  const oc = fromOneCall({ timezone_offset: 7200, current: { temp: 20, weather: [{}] }, daily: [0, 1, 2].map((i) => ({ dt: t0 + i * 86400, sunrise: t0 + i * 86400 - 5 * 3600, sunset: t0 + i * 86400 + 9 * 3600,
    temp: { min: 12 + i, max: 27 + i }, pop: 0.3, rain: 1.24, wind_speed: 5, wind_deg: 315, wind_gust: 10, uvi: 9.4, weather: [{ main: 'Rain', description: 'light rain', icon: '10d' }] })) });
  assert.equal(oc.days.length, 3);
  assert.deepEqual([oc.days[0].date, oc.days[0].min, oc.days[0].max, oc.days[0].pop, oc.days[0].rainMm, oc.days[0].windKmh, oc.days[0].desc], ['2026-12-20', 12, 27, 30, 1.2, 18, 'Light rain']);
  // the 3-hourly forecast: grouped by the day at the venue
  const list = Array.from({ length: 16 }, (_, i) => ({ dt: Date.parse('2026-12-20T00:00:00Z') / 1000 + i * 3 * 3600 - 7200, main: { temp: 10 + i }, pop: i === 5 ? 0.8 : 0.1, wind: { speed: i, deg: 90 }, rain: { '3h': 0.5 }, weather: [{ main: 'Clouds', description: 'broken clouds', icon: '04d' }] }));
  const b = fromBasic({ timezone: 7200, main: { temp: 10 }, weather: [{}] }, { list });
  assert.equal(b.days[0].date, '2026-12-20'); assert.equal(b.days[0].min, 10); assert.equal(b.days[0].max, 17); assert.equal(b.days[0].pop, 80); assert.equal(b.days[0].rainMm, 4);
  assert.equal(b.days[1].date, '2026-12-21');
});

test('call sheet: the forecast rows for each production day, or when it comes', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_v', { name: 'Test Oval', city: 'Testville', lat: -29.1, lon: 26.2 });
  await put('production', 'prod_1', { name: 'Final', date: '2026-12-20', days: 2, venue: 'venue_v' });
  const t0 = Date.parse('2026-12-20T10:00:00Z') / 1000;
  const W = fromOneCall({ timezone_offset: 7200, current: { temp: 20, weather: [{}] }, daily: [0, 1].map((i) => ({ dt: t0 + i * 86400, sunrise: t0 - 5 * 3600 + i * 86400, sunset: t0 + 9 * 3600 + i * 86400,
    temp: { min: 12, max: 28 }, pop: 0.2, wind_speed: 6, wind_deg: 0, weather: [{ main: 'Clear', description: 'clear sky', icon: '01d' }] })) });
  app.weather.forVenue = async (tm, v) => { assert.equal(tm, team); assert.equal(v, 'venue_v'); return W; };
  const r = (await c.get(`/api/productions/prod_1/forecast?team=${team}`)).data;
  assert.equal(r.rows.length, 2);
  assert.deepEqual([r.rows[0].sky, r.rows[0].temp, r.rows[0].rain, r.rows[0].wind, r.rows[0].sun], ['Clear sky', '12° – 28°', '20%', '22 km/h N', '07:00 – 21:00']);
  assert.match(r.rows[0].day, /20 Dec/);
  // on the PDF and in the email
  const cs = await app.callsheet.build(await app.store.get('prod_1'));
  assert.equal(cs.weather.rows.length, 2);
  assert.ok(app.callsheet.sections(cs).some((x) => x.heading === 'Weather forecast at the venue' && x.rows.length === 2));
  const pdf = await c.get(`/api/productions/prod_1/callsheet.pdf?team=${team}`);
  assert.equal(pdf.status, 200); assert.ok(pdf.data.length > 1000);
  // too far ahead: a note instead
  await put('production', 'prod_2', { name: 'Later', date: '2027-02-01', venue: 'venue_v' });
  const later = (await c.get(`/api/productions/prod_2/forecast?team=${team}`)).data;
  assert.equal(later.rows.length, 0); assert.match(later.note, /added from .*25 Jan/);
  // no venue: nothing
  await put('production', 'prod_3', { name: 'Nowhere', date: '2026-12-20' });
  assert.deepEqual((await c.get(`/api/productions/prod_3/forecast?team=${team}`)).data, { rows: [], note: '' });
});
