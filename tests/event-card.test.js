'use strict';
// 1.33.0: an event that is not two teams (an athletics meeting) carries its own look to the website's match cards
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('event card: the event\'s logo and colours (logo: else the competition\'s, colours: else RFP\'s); the programme with it; two-team matches unchanged', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const r = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
  await put('competition', 'competition_c', { name: 'Demo League', logo: 'img_comp', watermark: 'img_cwm', primaryColor: '#112233', secondaryColor: '#445566' });
  await put('fixture', 'fixture_a', { sport: 'Athletics', name: 'Demo meet', startDate: '2099-02-12', startTime: '09:00', website: 'Show', logo: 'img_ev', primaryColor: '#232323' });
  await put('fixture', 'fixture_b', { sport: 'Athletics', name: 'League meet', startDate: '2099-02-13', website: 'Show', competition: 'competition_c' });
  await put('fixture', 'fixture_r', { sport: 'Rugby', name: 'Demo Cup', startDate: '2099-02-14', website: 'Show', competition: 'competition_c' });
  await c.put(`/api/fixtures/fixture_a/programme?team=${team}`, { programme: [{ num: '2', discipline: 'Long Jump', gender: 'Girls', area: 'Long Jump', status: 'Currently live' }, { num: '1', discipline: '100m', gender: 'Boys', time: '09:00' }] });
  const home = (await client(app.url).get('/api/public/home')).data.matches;
  const all = [].concat(home.live, home.upcoming, home.results);
  const get = async (id) => { const m = all.find((x) => x.id === id); assert.ok(m, id + ' on the website'); return m; };
  const a = await get('fixture_a');
  assert.deepEqual([a.event.logo, a.event.watermark, a.event.color, a.event.color2], ['img_ev', 'img_ev', '#232323', '']);
  assert.deepEqual(a.event.events.map((x) => [x.num, x.name, x.status]), [['1', '100m Boys', 'Upcoming'], ['2', 'Long Jump Girls', 'Currently live']]);
  assert.equal(a.event.events[1].area, 'Long Jump');
  const b = await get('fixture_b');
  assert.deepEqual([b.event.logo, b.event.watermark, b.event.color, b.event.color2], ['img_comp', 'img_cwm', '', ''], 'the competition\'s logo; no event colours: RFP\'s (in the card)');
  const r = await get('fixture_r');
  assert.equal(r.event, null, 'a match of two teams keeps its own card');
});
