'use strict';
// 1.38.0: the athletics race clock is run by the scorer app. The graphic goes up at "on your marks" showing 0.00 and waits;
// the scorer's START (the gun) and STOP (the finish) reach it on air; between them it only draws the time it was given.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until, liveClient, fakeCaspar, payload } = require('./helpers');

test('race clock: up at the marks at 0.00, runs from the scorer\'s start, holds the scorer\'s stopped time', async (t) => {
  const cg = await fakeCaspar(t);
  const app = await boot({ caspar: { enabled: true, host: '127.0.0.1', port: cg.port, channel: 1, previewChannel: 2, clearAfterOutMs: 0 } });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  await c.put(`/api/docs/fixture/fixture_rc?team=${team}`, { data: { sport: 'Athletics', name: 'Demo meet', startDate: '2026-10-10' } });
  await c.put(`/api/fixtures/fixture_rc/programme?team=${team}`, { programme: [{ num: '1', discipline: '1500m', gender: 'Boys', age: 'U14', round: 'Final', area: 'Track', athletes: [{ name: 'Alex Demo' }] }] });
  await until(() => app.gfx.amcp.connected, 3000, 'CasparCG');
  const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_rc', role: 'sport' });
  t.after(() => sc.close());
  await app.gfx.setFixture('fixture_rc');
  // on your marks: the graphic goes up, the clock stands at 0
  await app.gfx.runActions([{ do: 'show', target: 'ath_clock' }], { label: 'test' });
  const add = payload(await until(() => cg.got.find((l) => / ADD 1 "rfp\/athclock"/.test(l)), 3000, 'race clock on air'));
  assert.deepEqual([add.clock_ms, add.clock_running, add.clock_digits, add.lap_count, add.lap_total, add.laps_to_go_text], ['0', '', '2', '0', '4', '4 LAPS TO GO']);
  assert.match(add.clock_label, /1500M BOYS U14/);
  assert.deepEqual([add.comp_color1, add.comp_color2], ['#232323', '#00ff82'], 'RFP colours when the meeting has no competition colours');
  // the gun: the scorer starts the clock and the graphic is told it runs
  const n0 = cg.got.length;
  await sc.send('sport', 'clock', { name: 'game', action: 'start' });
  const run = payload(await until(() => cg.got.slice(n0).find((l) => / UPDATE 1 "/.test(l) && payload(l).clock_running === '1'), 3000, 'start reaches the graphic'));
  assert.ok(Number(run.clock_ms) < 1000);
  // laps (1.38.0): LAP as the leader passes the line – the lap and the race time at it, and one lap fewer to go
  await new Promise((r) => setTimeout(r, 120));
  await sc.send('sport', 'clock', { name: 'game', action: 'lap' });
  await new Promise((r) => setTimeout(r, 120));
  await sc.send('sport', 'clock', { name: 'game', action: 'lap' });
  const lp = payload(await until(() => [...cg.got].reverse().find((l) => / UPDATE 1 "/.test(l) && payload(l).lap_count === '2'), 3000, 'laps reach the graphic'));
  assert.equal(lp.laps_to_go_text, '2 LAPS TO GO');
  assert.ok(Number(lp.lap2_split.replace(/^\d+:/, '')) >= 0.2 && lp.lap2_time !== '', JSON.stringify([lp.lap1_split, lp.lap2_split, lp.lap2_time]));
  await sc.send('sport', 'clock', { name: 'game', action: 'lap' });
  await until(() => [...cg.got].reverse().find((l) => / UPDATE 1 "/.test(l) && payload(l).laps_to_go_text === 'LAST LAP'), 3000, 'last lap');
  // the graphic's buttons call the template (CasparCG INVOKE)
  await app.gfx.runActions([{ do: 'invoke', target: 'ath_clock', method: 'laps' }, { do: 'invoke', target: 'ath_clock', method: 'lapsToGo' }], { label: 'test' });
  await until(() => cg.got.some((l) => / INVOKE 1 "laps"/.test(l)) && cg.got.some((l) => / INVOKE 1 "lapsToGo"/.test(l)), 3000, 'invokes');
  // the finish: the scorer stops it and the graphic holds that time
  await new Promise((r) => setTimeout(r, 300));
  const n1 = cg.got.length;
  await sc.send('sport', 'clock', { name: 'game', action: 'stop' });
  const stop = payload(await until(() => cg.got.slice(n1).find((l) => / UPDATE 1 "/.test(l) && payload(l).clock_running === ''), 3000, 'stop reaches the graphic'));
  assert.ok(Number(stop.clock_ms) >= 250, stop.clock_ms);
});

test('event strip: the item and round, and the athlete in focus with every attempt', () => {
  const Sports = require('../shared/sports');
  const su = Sports.newSetup('athletics');
  su.ath = { current: 'lj', events: [{ id: 'lj', name: 'Long Jump Girls U17', discipline: 'Long Jump', round: 'Final', kind: 'field', area: 'Long Jump', entries: [{ id: 'j1', name: 'Zoe Demo', team: 'Demo High' }, { id: 'j2', name: 'Mia Sample', team: 'Test College' }] },
    { id: 'hj', name: 'High Jump Boys U17', discipline: 'High Jump', kind: 'field', area: 'High Jump', bar: '1.85', entries: [{ id: 'h1', name: 'Sam Sample' }] }] };
  const ev = (o) => Object.assign({ id: Math.random().toString(36).slice(2) }, o);
  const evs = [ev({ type: 'attempt_set', eventId: 'lj', entry: 'j1', index: 0, value: '6.21' }), ev({ type: 'attempt_set', eventId: 'lj', entry: 'j1', index: 1, value: 'X' }), ev({ type: 'attempt_set', eventId: 'lj', entry: 'j1', index: 2, value: '6.42' }),
    ev({ type: 'attempt_set', eventId: 'lj', entry: 'j2', index: 0, value: '6.30' })];
  let v = Sports.compute(su, evs);
  assert.equal(v.flat.ath_event, 'LONG JUMP GIRLS U17');
  // a field unit made Zoe live: she is the athlete in focus, with her attempts one by one
  su.ath.live = { 'Long Jump': { eventId: 'lj', entry: 'j1', at: 1 } };
  v = Sports.compute(su, evs);
  assert.deepEqual([v.flat.ath_up_name, v.flat.ath_up_att1, v.flat.ath_up_att2, v.flat.ath_up_att3, v.flat.ath_up_att4, v.flat.ath_up_att_count, v.flat.ath_up_best, v.flat.ath_up_rank], ['ZOE DEMO', '6.21', 'X', '6.42', '', '6', '6.42', '1']);
  // high jump: every height with its tries
  su.ath.current = 'hj'; su.ath.live = {};
  v = Sports.compute(su, [ev({ type: 'attempt', eventId: 'hj', entry: 'h1', value: '1.80 X' }), ev({ type: 'attempt', eventId: 'hj', entry: 'h1', value: '1.80 O' }), ev({ type: 'attempt', eventId: 'hj', entry: 'h1', value: '1.85 X' })]);
  assert.deepEqual([v.flat.ath_up_vertical, v.flat.ath_up_h_count, v.flat.ath_up_h1, v.flat.ath_up_h1_m, v.flat.ath_up_h2, v.flat.ath_up_h2_m], ['1', '2', '1.80', 'XO', '1.85', 'X']);
});
