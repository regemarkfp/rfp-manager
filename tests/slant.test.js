'use strict';
// The slanted full frames (1.20.0): standings, both squads, a squad with pictures – built from RFP Manager's records
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, seed } = require('./helpers');

test('slanted full frames: standings with NR/NRR/PTS, both squads with markers, squad pictures', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  await seed(c, team);
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  await put('competition', 'comp_t20', { name: 'Demo T20', season: 'Season 1', sport: 'Cricket', primaryColor: '#23214f' });
  await put('club', 'club_demo', { name: 'Demo Club' });
  for (const k of ['a', 'b']) {
    for (let i = 1; i <= 12; i++) await put('player', `player_${k}${i}x`, { name: 'First' + i, surname: (k === 'a' ? 'Alpha' : 'Beta') + i, tags: i === 3 ? 'Overseas, U23' : '' });
    const rs = await put('squad', `squad_t_${k}`, { club: 'club_demo', name: k === 'a' ? 'Eagles' : 'Hawks', sport: 'Cricket', primaryColor: k === 'a' ? '#ebdb23' : '#0049a0', secondaryColor: '#02773c',
      players: Array.from({ length: 12 }, (_, i) => ({ player: `player_${k}${i + 1}x`, position: i === 3 ? 'Wicketkeeper-Batter' : i < 5 ? 'Batter' : i < 8 ? 'All-rounder' : 'Bowler', captain: i === 0 })) });
    assert.equal(rs.status, 200, JSON.stringify(rs.data));
  }
  await put('fixture', 'fixture_t1', { sport: 'Cricket', team1: 'squad_t_a', team2: 'squad_t_b', startDate: '2026-12-20', startTime: '17:30', competition: 'comp_t20' });
  await app.gfx.setFixture('fixture_t1');

  const st = app.gfx.buildData('standings_slant', {});
  assert.equal(st.layout, 'standings');
  assert.deepEqual([st.h1, st.h2, st.h3, st.h4, st.h5], ['P', 'W', 'L', 'DIF', 'BP']);
  assert.equal(st.rows, '2');
  assert.equal(st.r1_hl, '1');
  assert.equal(st.r1_c4, '–', 'no run rate before a match is played');
  assert.equal(st.subtitle, 'SEASON 1 STANDINGS');

  const sq = app.gfx.buildData('squads_slant', {});
  assert.equal(sq.layout, 'squads');
  assert.equal(sq.a_name, 'EAGLES'); assert.equal(sq.b_name, 'HAWKS');
  assert.equal(sq.a_count, '11');
  assert.equal(sq.a1_first, 'FIRST1'); assert.equal(sq.a1_last, 'ALPHA1'); assert.equal(sq.a1_c, '1'); assert.equal(sq.a1_role, 'bat');
  assert.equal(sq.a4_wk, '1'); assert.equal(sq.a4_role, 'wk');
  assert.equal(sq.a3_os, '1'); assert.equal(sq.a2_os, '');
  assert.equal(sq.b9_role, 'bowl'); assert.equal(sq.b6_role, 'ar');

  const pics = app.gfx.buildData('squad_pics_slant', { team: 'B' });
  assert.equal(pics.layout, 'squadpics');
  assert.equal(pics.name, 'HAWKS'); assert.equal(pics.subtitle, 'SQUAD vs EAGLES');
  assert.equal(pics.count, '10', '5 + 5 as designed');
  assert.equal(pics.color1, '#0049a0');
});
