'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('player cards: a team page lists its players (number, position, captain per team) only when player profiles are on', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Demo Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Demo Sport' })).data.id;
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  await put('club', 'club_a', { name: 'Eagles', primaryColor: '#f2c200', secondaryColor: '#2fa84f' });
  await put('player', 'player_1', { name: 'Alex', surname: 'Demo', position: 'Batter', nationality: 'Demoland', battingStyle: 'Left hand bat', careerSource: 'example.com',
    careerStats: [{ competition: 'DL', season: '2026', team: 'Eagles', m: 5, runs: 120, avg: '30.00', bf: 100, hs: '44' }] });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Cricket', players: [{ number: '18', player: 'player_1', captain: true }] });
  await put('squad', 'squad_b', { club: 'club_a', sport: 'Cricket', name: 'Eagles B', players: [{ number: '3', player: 'player_1', position: 'Bowler' }] });
  // the stream title of a match (1.20.10): "SPORT: TEAM A (Age) vs TEAM B (Age) - COMPETITION"
  await put('competition', 'competition_t', { name: 'Demo Cup', sport: 'Cricket' });
  await put('squad', 'squad_c', { club: 'club_a', sport: 'Cricket', name: 'Hawks', ageGroup: 'U19', players: [] });
  assert.equal(await app.domain.streamTitle({ sport: 'Cricket', team1: 'squad_c', team2: 'squad_c', competition: 'competition_t' }), 'CRICKET: HAWKS (U19) VS HAWKS (U19) - DEMO CUP');
  await put('squad', 'squad_d', { club: 'club_a', sport: 'Cricket', name: 'Owls', ageGroup: 'Adults', players: [] });
  assert.equal(await app.domain.streamTitle({ sport: 'Cricket', team1: 'squad_d', team2: 'squad_c', competition: 'competition_t' }), 'CRICKET: OWLS VS HAWKS (U19) - DEMO CUP', 'no age group for senior sides');
  const org = await app.store.get(team);
  await app.save(team, 'org', team, { ...org.data, publicMatches: true });
  const viewer = client(app.url);
  assert.equal((await viewer.get('/api/public/team/squad_a')).data.players, undefined, 'not without player profiles');
  await app.save(team, 'org', team, { ...(await app.store.get(team)).data, publicPlayers: true });
  const page = (await viewer.get('/api/public/team/squad_a')).data;
  assert.equal(page.color2, '#2fa84f');
  assert.deepEqual(page.players.map((p) => [p.first, p.last, p.number, p.position, p.captain]), [['Alex', 'Demo', '18', 'Batter', true]]);
  const p = (await viewer.get('/api/public/player/player_1')).data;
  assert.equal(p.last, 'Demo');
  // career numbers (1.20.3): on the player page and as headline numbers on the card
  assert.deepEqual([p.career.total.bat.runs, p.career.total.bat.sr, p.career.competition, p.nationality, p.battingStyle, p.careerSource], [120, '120.00', 'DL', 'Demoland', 'Left hand bat', 'example.com']);
  assert.deepEqual(page.players[0].stats, [{ k: 'RUNS', v: '120' }, { k: 'SR', v: '120.00' }]);
  assert.deepEqual(p.teams.map((x) => [x.number, x.position, x.captain, x.color2]).sort(), [['18', 'Batter', true, '#2fa84f'], ['3', 'Bowler', false, '#2fa84f']]);
});
