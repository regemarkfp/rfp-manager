'use strict';
// 1.32.0: an athletics meeting's events on its fixture – heats from the start list, field of play, status, and the scorer
const test = require('node:test');
const assert = require('node:assert/strict');
const Meet = require('../shared/meet');
const { boot, client, until, liveClient } = require('./helpers');

const runners = (n) => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, name: 'Runner ' + i, team: 'Demo High', pb: (11 + i / 10).toFixed(2) }));

test('meet: heats and lanes from the start list', () => {
  const it = Meet.clean({ discipline: '100m', gender: 'Boys', age: 'U14', athletes: runners(11) });
  Meet.makeHeats(it);
  const s = Meet.summary(it);
  assert.deepEqual([s.name, s.age, s.heats, s.athletes, s.status, s.kind], ['100m Boys U14', 'U14', 2, 11, 'Upcoming', 'track']);
  const h2 = it.athletes.filter((a) => a.heat === '2');
  assert.equal(h2.length, 6, 'the heats are as even as they can be (6 and 5)');
  assert.ok(h2.some((a) => a.name === 'Runner 0'), 'the fastest run in the last heat');
  assert.equal(it.athletes.find((a) => a.name === 'Runner 0').lane, '4', 'the fastest gets a middle lane');
  // spread: the best over all heats
  const sp = Meet.makeHeats(Meet.clean({ discipline: '100m', seeding: 'spread', athletes: runners(8), lanes: 4 }));
  assert.equal(Meet.heatCount(sp), 2);
  assert.notEqual(sp.athletes.find((a) => a.name === 'Runner 0').heat, sp.athletes.find((a) => a.name === 'Runner 1').heat);
  // set by hand: kept, and the number of heats follows
  const own = Meet.clean({ discipline: '200m', lockHeats: true, athletes: [{ name: 'A', heat: '1', lane: '3' }, { name: 'B', heat: '3', lane: '5' }] });
  Meet.makeHeats(own);
  assert.equal(Meet.heatCount(own), 3); assert.equal(own.athletes[1].lane, '5');
  // field events: one group, the best jumps last
  const lj = Meet.makeHeats(Meet.clean({ discipline: 'Long Jump', athletes: [{ name: 'A', pb: '4.10' }, { name: 'B', pb: '5.20' }, { name: 'C' }] }));
  assert.equal(Meet.heatCount(lj), 1);
  assert.equal(lj.athletes.find((a) => a.name === 'B').lane, '3');
  assert.equal(Meet.heatCount(Meet.clean({ discipline: '100m' })), 0, 'no athletes, no heats');
});

test('meet: the field of play that suits the event', () => {
  const areas = [{ name: 'Track', kind: 'Track' }, { name: 'Long Jump pit 2', kind: 'Horizontal jump' }, { name: 'High Jump A', kind: 'Vertical jump' }, { name: 'Javelin', kind: 'Throw' }];
  assert.equal(Meet.suggestArea({ discipline: '400m' }, areas), 'Track');
  assert.equal(Meet.suggestArea({ discipline: 'Long Jump' }, areas), 'Long Jump pit 2');
  assert.equal(Meet.suggestArea({ discipline: 'Triple Jump' }, areas), 'Long Jump pit 2', 'same kind when no area has its name');
  assert.equal(Meet.suggestArea({ discipline: 'Pole Vault' }, areas), 'High Jump A');
  assert.equal(Meet.suggestArea({ discipline: 'Javelin Throw' }, areas), 'Javelin');
  assert.equal(Meet.suggestArea({ discipline: 'Discus Throw' }, []), '');
});

test('meet: every heat becomes an event in the scorer, with its field of play; going live makes it current', () => {
  const a = Meet.makeHeats(Meet.clean({ id: 'i1', num: '1', discipline: '100m', gender: 'Girls', age: 'U16', area: 'Track', athletes: runners(10) }));
  const b = Meet.makeHeats(Meet.clean({ id: 'i2', num: '2', discipline: 'High Jump', gender: 'Boys', area: 'High Jump A', athletes: runners(3) }));
  const ath = Meet.toScorer({ events: [{ id: 'own', name: 'Typed in the scorer', entries: [] }], current: 'own' }, [b, a]);
  assert.deepEqual(ath.events.map((e) => e.id), ['i1-h1', 'i1-h2', 'i2-h1', 'own'], 'in item order, the scorer\'s own events kept');
  assert.deepEqual([ath.events[0].name, ath.events[0].round, ath.events[0].area, ath.events[0].entries.length], ['100m Girls U16', 'Heat 1', 'Track', 5]);
  assert.deepEqual([ath.events[2].round, ath.events[2].kind, ath.events[2].area], ['Final', 'field', 'High Jump A']);
  assert.equal(ath.current, 'own');
  b.status = 'Currently live';
  Meet.toScorer(ath, [a, b]);
  assert.equal(ath.current, 'i2-h1');
  ath.current = 'i1-h2';                  // the scorer moves on: a later refresh does not take it back
  Meet.toScorer(ath, [a, b]);
  assert.equal(ath.current, 'i1-h2');
});

test('meet: events saved on the fixture reach the scorer and Graphics control', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  assert.equal((await c.put(`/api/docs/venue/venue_t?team=${team}`, { data: { name: 'Demo Track', sports: ['Athletics'], athleticsAreas: [{ name: 'Track', kind: 'Track' }, { name: 'Long Jump', kind: 'Horizontal jump' }] } })).status, 200);
  assert.equal((await c.put(`/api/docs/fixture/fixture_m?team=${team}`, { data: { sport: 'Athletics', name: 'Demo meet', startDate: '2026-10-10', venue: 'venue_t' } })).status, 200);
  const r = await c.put(`/api/fixtures/fixture_m/programme?team=${team}`, { programme: [
    { num: '1', discipline: '100m', gender: 'Boys', age: 'U14', area: 'Track', athletes: runners(9) },
    { num: '2', discipline: 'Long Jump', gender: 'Girls', age: 'U14', area: 'Long Jump', status: 'Currently live', athletes: [{ name: 'Demo Jumper', pb: '4.50' }, { name: '' }] },
    { num: '3', discipline: 'Nope', name: '', status: 'Weird' }] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const prog = r.data.doc.data.programme;
  assert.equal(prog.length, 3);
  assert.equal(Meet.heatCount(prog[0]), 2, 'heats made on the server');
  assert.equal(prog[1].athletes.length, 1, 'empty names dropped');
  assert.deepEqual([prog[2].discipline, prog[2].status], ['', 'Upcoming']);
  // an edit of the match form keeps them
  const d = { ...(await app.store.get('fixture_m')).data }; delete d.programme; delete d.live;
  assert.equal((await c.put(`/api/docs/fixture/fixture_m?team=${team}`, { data: { ...d, name: 'Demo meet 2' } })).status, 200);
  assert.equal((await app.store.get('fixture_m')).data.programme.length, 3);
  // the scorer: every heat an event, the live one current
  const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_m', role: 'sport' });
  t.after(() => sc.close());
  await until(() => sc.state && sc.state.sport && sc.state.sport.setup && sc.state.sport.setup.ath && sc.state.sport.setup.ath.events.length >= 3, 4000, 'programme in the scorer');
  const ath = sc.state.sport.setup.ath;
  assert.deepEqual(ath.events.map((e) => e.round), ['Heat 1', 'Heat 2', 'Final', 'Final']);
  const lj = ath.events.find((e) => e.discipline === 'Long Jump');
  assert.equal(ath.current, lj.id);
  assert.equal(lj.area, 'Long Jump');
  // a change on the fixture follows (a finished event, a new athlete)
  prog[0].athletes.push({ name: 'Late Entry', pb: '10.90' });
  prog[0].status = 'Finished';
  assert.equal((await c.put(`/api/fixtures/fixture_m/programme?team=${team}`, { programme: prog })).status, 200);
  const sc2 = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_m', role: 'sport' });
  t.after(() => sc2.close());
  await until(() => sc2.state && sc2.state.sport && sc2.state.sport.setup.ath.events.filter((e) => e.prog === prog[0].id).reduce((n, e) => n + e.entries.length, 0) === 10, 4000, 'the late entry in the scorer');
});

test('field units: attempt boxes in any order, fields of play with the athlete made live', () => {
  const Sports = require('../shared/sports');
  const a = Meet.makeHeats(Meet.clean({ id: 'i1', num: '1', discipline: '100m', area: 'Track', athletes: runners(3) }));
  const b = Meet.makeHeats(Meet.clean({ id: 'i2', num: '2', discipline: 'Long Jump', area: 'Long Jump', athletes: [{ id: 'j1', name: 'Demo Jumper' }, { id: 'j2', name: 'Test Leaper' }] }));
  const setup = Sports.newSetup('athletics');
  setup.ath = Meet.toScorer({ events: [], current: '' }, [a, b]);
  const lj = setup.ath.events.find((e) => e.prog === 'i2');
  const evs = [
    { id: 'e1', type: 'attempt_set', eventId: lj.id, entry: 'j1', index: 2, value: '5.10' },   // round 3 typed first
    { id: 'e2', type: 'attempt_set', eventId: lj.id, entry: 'j1', index: 0, value: 'X' },
    { id: 'e3', type: 'attempt_set', eventId: lj.id, entry: 'j2', index: 0, value: '4.95' },
    { id: 'e4', type: 'attempt_set', eventId: lj.id, entry: 'j1', index: 2, value: '5.21' }];  // corrected
  setup.ath.live = { 'Long Jump': { eventId: lj.id, entry: 'j1', at: 1 } };
  const v = Sports.compute(setup, evs);
  assert.deepEqual(v.extra.fields.map((f) => f.area), ['Track', 'Long Jump']);
  const live = v.extra.fields[1].live;
  assert.deepEqual([live.name, live.attempts, live.best, live.rank], ['DEMO JUMPER', ['X', '', '5.21'], '5.21', 1]);
  assert.equal(v.extra.fields[0].live, null);
  assert.equal(v.extra.events.find((e) => e.id === lj.id).area, 'Long Jump');
});
