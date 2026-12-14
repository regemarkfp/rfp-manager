'use strict';
// 1.34.0: an athletics meeting on the website – the schedule, each event's heats with the live start lists and results; no fan votes
const test = require('node:test');
const assert = require('node:assert/strict');
const Meet = require('../shared/meet');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('meet centre: schedule, heats with live results, no fan votes', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  assert.equal((await c.put(`/api/docs/fixture/fixture_m?team=${team}`, { data: { sport: 'Athletics', name: 'Demo meet', startDate: '2099-03-01', website: 'Show' } })).status, 200);
  const runners = Array.from({ length: 10 }, (_, i) => ({ name: 'Demo Runner ' + (i + 1), team: 'Demo High', pb: (12 + i / 10).toFixed(2) }));
  const r = await c.put(`/api/fixtures/fixture_m/programme?team=${team}`, { programme: [
    { num: '1', discipline: '100m', gender: 'Boys', age: 'U14', area: 'Track', time: '09:00', athletes: runners },
    { num: '2', discipline: 'Long Jump', gender: 'Girls', area: 'Long Jump', time: '09:30', athletes: [{ name: 'Demo Jumper', pb: '4.50' }] }] });
  assert.equal(r.status, 200);
  const pub = () => client(app.url).get('/api/public/match/fixture_m').then((x) => x.data);
  // before the scorer: the heats from the programme
  let m = await pub();
  assert.deepEqual(m.meet.events.map((x) => [x.num, x.name, x.heats.length, x.status]), [['1', '100m Boys U14', 2, 'Upcoming'], ['2', 'Long Jump Girls', 1, 'Upcoming']]);
  assert.equal(m.meet.events[0].heats[0].label, 'Heat 1');
  assert.equal(m.meet.events[0].heats[0].rows.length + m.meet.events[0].heats[1].rows.length, 10);
  // the scorer has it: heat 2 is current and has a result
  const prog = (await app.store.get('fixture_m')).data.programme;
  const ath = Meet.toScorer({ events: [], current: '' }, prog);
  const h2 = ath.events.find((e) => e.id.endsWith('-h2') && e.prog === prog[0].id);
  ath.current = h2.id;
  const doc = await app.store.get('fixture_m');
  await app.store.put({ ...doc, data: { ...doc.data, live: { kind: 'sport', sport: 'athletics', version: 1, setup: { sport: 'athletics', variant: 'meet', options: {}, teams: { A: { name: '', players: [] }, B: { name: '', players: [] } }, ath }, events: [
    { id: 'x1', type: 'result', eventId: h2.id, entry: h2.entries[0].id, value: '11.95', note: 'PB' }], clocks: {} } } });
  await new Promise((res) => setTimeout(res, 2700));   // the public answer is kept 2.5 s
  m = await pub();
  const ev = m.meet.events[0], heat = ev.heats.find((h) => h.id === h2.id);
  assert.equal(ev.status, 'Currently live');
  assert.equal(m.meet.live, true);
  assert.deepEqual([heat.live, heat.hasResults, heat.rows[0].rank, heat.rows[0].result, heat.rows[0].note], [true, true, 1, '11.95', 'PB']);
  assert.equal(heat.rows.length, h2.entries.length, 'the rest of the start list after the results');
  // no fans' votes for a meeting
  assert.equal((await client(app.url).get('/api/public/match/fixture_m/fans')).status, 404);
});
