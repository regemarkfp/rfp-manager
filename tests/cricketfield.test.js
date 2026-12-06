'use strict';
// Cricket field placings and where the ball went (1.11.7): the scorer sets them, the graphics and vMix get them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until, seed, liveClient } = require('./helpers');
const F = require('../shared/cricketfield');

test('field placings, shots, wagon wheel and milestone graphics from the scorer', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  await seed(c, team);
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  for (const k of ['a', 'b']) {
    for (let i = 1; i <= 11; i++) await put('player', `player_${k}${i}x`, { name: k === 'a' ? 'Alpha' : 'Beta', surname: 'Player' + i });
    await put('squad', `squad_cr_${k}`, { club: k === 'a' ? 'club_che' : 'club_bul', sport: 'Cricket', players: Array.from({ length: 11 }, (_, i) => ({ number: String(i + 1), player: `player_${k}${i + 1}x` })) });
  }
  await put('fixture', 'fixture_cric', { sport: 'Cricket', team1: 'squad_cr_a', team2: 'squad_cr_b', startDate: '2026-10-11', startTime: '10:00' });
  const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_cric', role: 'stats' });
  t.after(() => sc.close());
  await until(() => app.gfx.fixtureId === 'fixture_cric' && sc.state, 3000, 'match on air');
  const A = sc.state.match.teamA.players, B = sc.state.match.teamB.players;
  await sc.send('score', 'startInnings', { battingTeam: 'A' });
  await sc.send('score', 'striker', { id: A[0].id }); await sc.send('score', 'nonStriker', { id: A[1].id }); await sc.send('score', 'bowler', { id: B[10].id });
  const pp = F.PRESETS.find((x) => x.key === 't20pp');
  await sc.send('score', 'field', { name: pp.name, positions: pp.positions });
  const P = F.POSITIONS;
  await sc.send('score', 'ball', { runs: 4, boundary: true, shot: { x: P.deepcover.x, y: P.deepcover.y } });
  await sc.send('score', 'ball', { runs: 0 });
  await sc.send('score', 'ball', { runs: 6, boundary: true, shot: { x: P.cowcorner.x, y: P.cowcorner.y } });
  await sc.send('score', 'ball', { runs: 1 });
  await sc.send('score', 'shot', { x: P.midwicket.x, y: P.midwicket.y });      // put on the last ball afterwards
  await until(() => sc.state.stats.innings[0].shots.length === 3, 3000, 'shots in the state');
  const inn = sc.state.stats.innings[0];
  assert.equal(inn.field.name, 'T20 powerplay');
  assert.match(inn.lastBall.text, /, 1 TO MIDWICKET$/);

  const get = async (p) => (await (await fetch(app.url + p)).json())[0];
  // the corner map: ten dots, the last ball
  let d = await get('/live/api/vmix/graphic/field_map');
  assert.equal(d.field_name, 'T20 powerplay');
  assert.equal(d.field_count, '10');
  assert.equal(d.f1_key, 'wk');
  assert.ok(d.f11_x === '' && d.f10_x !== '');
  assert.match(d.last_ball_text, /MIDWICKET/);
  assert.equal(d.last_shot_runs, '1');
  // the score bug carries the last ball and the field too (any template / vMix title can use them)
  d = await get('/live/api/vmix/values?keys=last_ball_text,field_name');
  assert.deepEqual([d.field_name, /MIDWICKET/.test(d.last_ball_text)], ['T20 powerplay', true]);
  // the opener's wagon wheel: four, six and the single (the other batter has none yet)
  d = await get('/live/api/vmix/graphic/wagon_fs?playerId=' + A[0].id);
  assert.equal(d.title, sc.state.stats.innings[0].batting[0].tvName);
  assert.deepEqual([d.shots, d.wagon_fours, d.wagon_sixes, d.wagon_ones, d.wagon_runs, d.wagon_leg_pct, d.wagon_off_pct], ['3', '1', '1', '1', '11', '64%', '36%']);
  assert.equal((await get('/live/api/vmix/graphic/wagon_fs?playerId=' + A[1].id)).shots, '0');
  // a milestone graphic for a batter, with his wagon wheel
  d = await get('/live/api/vmix/graphic/milestone_fs?playerId=' + A[0].id);
  assert.deepEqual([d.milestone, d.shots, d.line1], ['', '3', '11* (4)']);
  // the lower thirds
  assert.match((await get('/live/api/vmix/graphic/last_ball_lt')).line2, / TO .*, 1 TO MIDWICKET/);
  assert.match((await get('/live/api/vmix/graphic/field_lt')).line2, /^2 OUTSIDE THE CIRCLE  ·  THIRD MAN, FINE LEG$/);
  // the templates are there for CasparCG and the browser outputs
  for (const f of ['fieldmap.html', 'lib/cgx-field.js']) assert.equal((await fetch(app.url + '/live/templates/rfp/' + f)).status, 200, f);
  assert.equal((await fetch(app.url + '/shared/cricketfield.js')).status, 200);
  assert.ok(app.gfx.publicCatalog().some((g) => g.id === 'field_map' && g.group === 'Field'));
});
