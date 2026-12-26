'use strict';
// 1.58.0: the graphics behind the Shortcuts' layer rows – a team's fixtures & results, head to head, and the match ident
// for every sport
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, liveClient } = require('./helpers');

test('shortcuts graphics: team fixtures & results, head to head, match ident for any sport', async (t) => {
  const app = await boot();
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'alex@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Demo Productions' })).data.id;
  const put = async (type, id, data) => { const r = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
  await put('club', 'club_l', { name: 'Riverside Lions', graphicName: 'Lions', abbreviation: 'LIO' });
  await put('club', 'club_e', { name: 'Hillcrest Eagles', graphicName: 'Eagles', abbreviation: 'EAG' });
  await put('club', 'club_o', { name: 'Oakdale Owls', graphicName: 'Owls', abbreviation: 'OWL' });
  for (const k of ['l', 'e', 'o']) await put('squad', 'squad_' + k, { club: 'club_' + k, sport: 'Rugby', ageGroup: '1st' });
  // two earlier meetings (Lions won one, the other was a draw), a game against someone else, today's match and the next one
  // (results are written by scoring only, so straight into the store here)
  const res = (a, b, w) => ({ started: true, finished: true, a, b, text: `${a} – ${b}`, winner: w, teams: null });
  const played = async (id, data, result) => { await put('fixture', id, data); const d = await app.store.get(id); await app.put(Object.assign({}, d, { data: Object.assign({}, d.data, { result }), updatedAt: Date.now() + 1 })); };
  await played('fixture_old1', { sport: 'Rugby', team1: 'squad_l', team2: 'squad_e', startDate: '2025-04-01' }, res(20, 10, 0));
  await played('fixture_old2', { sport: 'Rugby', team1: 'squad_e', team2: 'squad_l', startDate: '2026-03-01' }, res(15, 15, -1));
  await played('fixture_other', { sport: 'Rugby', team1: 'squad_l', team2: 'squad_o', startDate: '2026-06-01' }, res(7, 3, 0));
  await put('fixture', 'fixture_now', { sport: 'Rugby', team1: 'squad_l', team2: 'squad_e', startDate: '2026-12-27', startTime: '15:00' });
  await put('fixture', 'fixture_next', { sport: 'Rugby', team1: 'squad_o', team2: 'squad_l', startDate: '2027-01-10', startTime: '15:00' });
  const lc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_now', role: 'control' });
  t.after(() => lc.close());
  const data = async (id, params = {}) => (await lc.send('gfx', 'data', { id, params })).data;

  const h = await data('h2h_fs');
  assert.equal(h.title, 'HEAD TO HEAD');
  assert.deepEqual([h.meetings, h.wins_a, h.wins_b, h.draws, h.rows], ['2', '1', '0', '1', '2']);
  assert.match(h.subtitle, /1 WIN\b.*1 DRAW\b.*0 WINS/);
  assert.match(h.r1_c2, /15 – 15/, 'newest first');

  const f = await data('team_fixtures_fs', { team: 'A' });
  assert.equal(f.title, 'LIONS', 'the club\'s name on air');
  assert.equal(f.rows, '5', 'every Lions match: three before, today, the next one');
  assert.equal(f.r4_hl, '1', 'today\'s match stands out');
  const away = await data('team_fixtures_fs', { team: 'B' });
  assert.equal(away.title, 'EAGLES');
  assert.equal(away.rows, '3');

  const i = await data('sport_intro_fs');
  assert.equal(i.layout, 'intro');
  assert.ok(i.teamA_l2 && i.teamB_l2 && /v/.test(i.line1), 'both teams on the ident');
});
