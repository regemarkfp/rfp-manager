'use strict';
// Rocket League stats keeping (1.11.0): every game kept as an rlgame record when it ends, players linked by gamertag, the
// series score on the match in Fixtures, the series / player / team tables and their vMix addresses.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { accept } = require('../lib/ws');
const { boot, client, until } = require('./helpers');
const RlStats = require('../shared/rlstats');

async function fakeGame(t) {
  const socks = new Set();
  const server = http.createServer();
  server.on('upgrade', (req, sock) => { const ws = accept(req, sock); if (ws) { socks.add(ws); ws.on('close', () => socks.delete(ws)); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { for (const s of socks) s.end(); server.close(); });
  return { url: `ws://127.0.0.1:${server.address().port}`, send: (o) => { for (const s of socks) s.send(JSON.stringify(o)); }, get count() { return socks.size; } };
}
const P = (name, team, s) => ({ name, id: name + '_' + team, team, score: s[0], goals: s[1], assists: s[2], saves: s[3], shots: s[4], demos: s[5], touches: 20, boost: 50 });
const state = (players, a, b, o = {}) => ({ event: 'game:update_state', data: { event: 'gamestate', hasGame: true, players: Object.fromEntries(players.map((p) => [p.id, p])),
  game: Object.assign({ arena: 'Stadium_P', isOT: false, isReplay: false, hasWinner: false, time_seconds: 0, target: '', ball: { speed: 0, team: 0 }, teams: [{ name: 'BLUE', team_num: 0, score: a }, { name: 'ORANGE', team_num: 1, score: b }] }, o) } });

test('stats tables: players, teams and series from kept games', () => {
  const g = (id, d) => ({ id, data: d });
  const players1 = [{ name: 'AceOne', team: 'A', player: 'p1', score: 500, goals: 2, assists: 1, saves: 2, shots: 4, demos: 1, mvp: true }, { name: 'Zed', team: 'B', score: 200, goals: 1, assists: 0, saves: 3, shots: 2, demos: 0 }];
  const players2 = [{ name: 'AceOne', team: 'B', player: 'p1', score: 300, goals: 1, assists: 0, saves: 1, shots: 3, demos: 2 }, { name: 'zed', team: 'A', score: 400, goals: 3, assists: 1, saves: 1, shots: 5, demos: 0, mvp: true }];
  const games = [
    g('g1', { series: 'fx1', date: '2026-11-28', gameNo: 1, bestOf: 3, teamA: 'Lions', squadA: 'sqL', teamB: 'Eagles', squadB: 'sqE', scoreA: 2, scoreB: 1, winner: 'A', players: players1 }),
    g('g2', { series: 'fx1', date: '2026-11-28', gameNo: 2, bestOf: 3, teamA: 'Eagles', squadA: 'sqE', teamB: 'Lions', squadB: 'sqL', scoreA: 3, scoreB: 1, winner: 'A', players: players2 }),   // sides swapped
    g('g3', { series: 'fx1', date: '2026-11-28', gameNo: 3, bestOf: 3, teamA: 'Lions', squadA: 'sqL', teamB: 'Eagles', squadB: 'sqE', scoreA: 4, scoreB: 0, winner: 'A', players: players1 }),
    Object.assign(g('gx', { series: 'fx2', date: '2026-11-29', teamA: 'X', teamB: 'Y', scoreA: 1, scoreB: 0, winner: 'A', players: [] }), { deleted: true }),
  ];
  const a = RlStats.aggregate(games);
  assert.equal(a.games.length, 3);
  const ace = a.players.find((p) => p.name === 'AceOne');
  assert.deepEqual([ace.games, ace.wins, ace.mvps, ace.goals, ace.shots, ace.shootingPct, ace.perGame.score], [3, 2, 2, 5, 11, 45.5, 433.33]);
  assert.equal(a.players.find((p) => p.name.toLowerCase() === 'zed').games, 3, 'unlinked players are kept together by name');
  const s = a.series[0];
  assert.deepEqual([s.teamA, s.teamB, s.winsA, s.winsB, s.goalsA, s.goalsB, s.finished, s.winner], ['Lions', 'Eagles', 2, 1, 7, 4, true, 'Lions']);
  const lions = a.teams.find((t) => t.name === 'Lions');
  assert.deepEqual([lions.games, lions.wins, lions.goalsFor, lions.goalsAgainst, lions.series, lions.seriesWins], [3, 2, 7, 4, 1, 1]);
  assert.equal(RlStats.aggregate(games, { player: 'p1' }).games.length, 3);
  assert.equal(RlStats.aggregate(games, { from: '2026-11-29' }).games.length, 0);
  // from the game feed
  const G = RlStats.fromUpdate(state([P('Ace', 0, [600, 2, 0, 1, 3, 0]), P('Bee', 0, [300, 0, 1, 0, 1, 0]), P('Cee', 1, [200, 1, 0, 2, 2, 1])], 2, 1, { isOT: true, time_seconds: 42 }).data, 0);
  assert.deepEqual([G.scoreA, G.scoreB, G.winner, G.overtime, G.seconds, G.players.find((p) => p.mvp).name], [2, 1, 'A', true, 342, 'Ace']);
});

test('the production PC keeps every game of the series, links players, scores the match in Fixtures; vMix rows', async (t) => {
  const game = await fakeGame(t);
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const r = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
  await put('player', 'player_a1', { name: 'Alpha', surname: 'One', gamertag: 'AceOne' });
  await put('player', 'player_b1', { name: 'Beta', surname: 'One', gamertag: 'BeeOne' });
  await put('club', 'club_l', { name: 'Lions Esports', graphicName: 'Lions', abbreviation: 'LIO' });
  await put('club', 'club_e', { name: 'Eagles Esports', graphicName: 'Eagles', abbreviation: 'EAG' });
  await put('squad', 'squad_l', { club: 'club_l', sport: 'Rocket League', players: [{ number: '1', player: 'player_a1' }] });
  await put('squad', 'squad_e', { club: 'club_e', sport: 'Rocket League', players: [{ number: '1', player: 'player_b1' }] });
  await put('competition', 'comp_rl', { name: 'Test Cup', sport: 'Rocket League', season: '2026' });
  // Eagles are team 1 in Fixtures but play blue
  await put('fixture', 'fixture_rl', { sport: 'Rocket League', competition: 'comp_rl', team1: 'squad_e', team2: 'squad_l', startDate: '2026-11-29', startTime: '18:00' });
  await app.gfx.setFixture('fixture_rl');
  await c.post('/api/rl/control', { sosUrl: game.url, source: 'sos', bestOf: 3, teams: [{ name: 'Lions' }, { name: 'Eagles' }] });
  await until(() => app.rocket.status === 'connected' && game.count === 1, 4000, 'game feed');

  const blue = [P('AceOne', 0, [520, 2, 1, 1, 4, 1]), P('Mate', 0, [210, 0, 1, 2, 1, 0])], orange = [P('BeeOne', 1, [330, 1, 0, 3, 2, 2])];
  const games = () => [...app.cache.values()].filter((d) => d.type === 'rlgame' && !d.deleted);
  // game 1: blue (Lions) win 2–1
  game.send({ event: 'game:match_created', data: {} });
  game.send(state([...blue, ...orange], 2, 1));
  await until(() => app.rocket.values().rl_score_a === '2', 3000, 'state');
  game.send({ event: 'game:match_ended', data: { winner_team_num: 0 } });
  game.send({ event: 'game:match_ended', data: { winner_team_num: 0 } });           // said twice: kept once
  await until(() => games().length === 1, 3000, 'game 1 kept');
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(games().length, 1);
  let g1 = games()[0];
  assert.equal(g1.team, team);
  assert.deepEqual([g1.data.series, g1.data.competition, g1.data.gameNo, g1.data.teamA, g1.data.squadA, g1.data.squadB, g1.data.scoreA, g1.data.scoreB, g1.data.winner], ['fixture_rl', 'comp_rl', 1, 'Lions', 'squad_l', 'squad_e', 2, 1, 'A']);
  assert.deepEqual(g1.data.players.map((p) => [p.name, p.team, p.player, p.goals, !!p.mvp]), [['AceOne', 'A', 'player_a1', 2, true], ['Mate', 'A', '', 0, false], ['BeeOne', 'B', 'player_b1', 1, false]]);
  let fx = app.cache.get('fixture_rl').data;
  assert.deepEqual([fx.status, fx.result.kind, fx.result.a, fx.result.b, fx.result.finished], ['Live', 'series', 0, 1, false]);   // Eagles (team 1) 0, Lions 1
  // game 2: Lions again → 2–0 in a best of 3, the match is completed
  game.send({ event: 'game:match_created', data: {} });
  game.send(state([...blue, ...orange], 3, 0, { isOT: true, time_seconds: 15 }));
  await until(() => app.rocket.values().rl_score_a === '3', 3000, 'state 2');
  game.send({ event: 'game:match_ended', data: { winner_team_num: 0 } });
  await until(() => games().length === 2, 3000, 'game 2 kept');
  await until(() => app.cache.get('fixture_rl').data.status === 'Completed', 3000, 'series decided');
  fx = app.cache.get('fixture_rl').data;
  assert.deepEqual([fx.result.a, fx.result.b, fx.result.status, fx.result.winner], [0, 2, 'LIONS WIN 2–0', 1]);
  assert.deepEqual(games().map((d) => d.data.gameNo).sort(), [1, 2]);
  assert.equal(games().find((d) => d.data.gameNo === 2).data.overtime, true);

  // the vMix rows: the series on air, a row per player with the series score on each
  let r = await (await fetch(app.url + '/live/api/vmix/rl/series')).json();
  assert.deepEqual(r.map((x) => [x.name, x.games, x.goals, x.series_winsA, x.series_winsB]), [['AceOne', '2', '4', '2', '0'], ['Mate', '2', '0', '2', '0'], ['BeeOne', '2', '2', '2', '0']]);
  r = await (await fetch(app.url + '/live/api/vmix/rl/teams')).json();
  assert.deepEqual(r.map((x) => [x.name, x.wins, x.series_wins]), [['Lions', '2', '1'], ['Eagles', '0', '0']]);
  r = await (await fetch(app.url + '/live/api/vmix/rl/players?competition=comp_rl&limit=1')).json();
  assert.deepEqual([r.length, r[0].name, r[0].mvps], [1, 'AceOne', '2']);
  r = await (await fetch(app.url + '/live/api/vmix/rl/games')).json();
  assert.equal(r.length, 2);

  // switched off: not kept; kept by hand when asked
  await c.post('/api/rl/control', { recordStats: false });
  game.send({ event: 'game:match_created', data: {} });
  game.send(state([...blue, ...orange], 0, 1));
  await until(() => app.rocket.values().rl_score_b === '1', 3000, 'state 3');
  game.send({ event: 'game:match_ended', data: { winner_team_num: 1 } });
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(games().length, 2);
  r = await c.post('/api/rl/action', { name: 'recordGame' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(games().length, 3);
  assert.equal(games().find((d) => d.data.gameNo === 3).data.source, 'manual');
});

test('a game being played is kept on every goal and every 30 s as one record marked in progress, finished when it ends', async (t) => {
  const game = await fakeGame(t);
  const app = await boot({ rocket: { snapMs: 600 } });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  assert.ok(team);
  await c.post('/api/rl/control', { sosUrl: game.url, source: 'sos', bestOf: 5, teams: [{ name: 'Lions' }, { name: 'Eagles' }] });
  await until(() => app.rocket.status === 'connected' && game.count === 1, 4000, 'game feed');
  const games = () => [...app.cache.values()].filter((d) => d.type === 'rlgame' && !d.deleted);
  const pl = (g) => [P('AceOne', 0, [100 + g * 100, g, 0, 1, g + 1, 0]), P('BeeOne', 1, [150, 0, 0, 2, 1, 0])];
  game.send({ event: 'game:match_created', data: {} });
  // before kick-off nothing is kept
  game.send(state(pl(0), 0, 0, { time_seconds: 300 }));
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(games().length, 0);
  // under way: kept every "30 s" (0.6 s here) as one record, in progress, nobody has won
  game.send(state(pl(0), 0, 0, { time_seconds: 280 }));
  await until(() => games().length === 1, 3000, 'first snapshot');
  let g = games()[0];
  assert.deepEqual([g.data.inProgress, g.data.winner, g.data.gameNo], [true, '', 1]);
  const id = g.id;
  // a goal: kept again straight away (the same record)
  game.send(state(pl(1), 1, 0, { time_seconds: 200 }));
  game.send({ event: 'game:goal_scored', data: { scorer: { name: 'AceOne', teamnum: 0 }, goalspeed: 90 } });
  await until(() => games()[0].data.scoreA === 1, 3000, 'goal kept');
  assert.equal(games().length, 1);
  assert.equal(games()[0].id, id);
  // the tables mark it: partial (*), no wins yet
  const RlS = require('../shared/rlstats');
  let a = RlS.aggregate(games());
  assert.deepEqual([a.players[0].partial, a.players[0].wins, a.series[0].partial, a.teams[0].partial], [true, 0, true, true]);
  let rows = await (await fetch(app.url + '/live/api/vmix/rl/players')).json();
  assert.equal(rows.find((r) => r.name === 'AceOne').not_final, '*');
  // the end: the same record, finished, the * goes
  game.send(state(pl(2), 2, 0, { time_seconds: 0, hasWinner: true }));
  await until(() => app.rocket.values().rl_score_a === '2', 3000, 'final state');
  game.send({ event: 'game:match_ended', data: { winner_team_num: 0 } });
  await until(() => games()[0].data.inProgress === false, 3000, 'finished');
  assert.equal(games().length, 1);
  g = games()[0];
  assert.deepEqual([g.id, g.data.winner, g.data.scoreA, g.data.players.find((p) => p.name === 'AceOne').goals], [id, 'A', 2, 2]);
  await new Promise((r) => setTimeout(r, 900));                       // no more snapshots after the end
  assert.equal(games()[0].data.inProgress, false);
  a = RlS.aggregate(games());
  assert.deepEqual([!!a.players[0].partial, a.players.find((p) => p.name === 'AceOne').wins], [false, 1]);
  rows = await (await fetch(app.url + '/live/api/vmix/rl/players')).json();
  assert.equal(rows.find((r) => r.name === 'AceOne').not_final, '');
  // the next game: a new record
  game.send({ event: 'game:match_created', data: {} });
  game.send(state(pl(0), 0, 0, { time_seconds: 250 }));
  await until(() => games().length === 2, 3000, 'game 2 started');
  assert.deepEqual(games().find((d) => d.id !== id).data.gameNo, 2);
});

test('the Rocket League controller chooses the match: on air, teams, best-of and the series so far; Next match', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const r = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
  await put('club', 'club_l', { name: 'Lions Esports', graphicName: 'Lions', abbreviation: 'LIO', primaryColor: '#ff8800' });
  await put('club', 'club_e', { name: 'Eagles Esports', graphicName: 'Eagles', abbreviation: 'EAG' });
  await put('club', 'club_s', { name: 'Sharks Esports', graphicName: 'Sharks', abbreviation: 'SHK' });
  for (const k of ['l', 'e', 's']) await put('squad', 'squad_' + k, { club: 'club_' + k, sport: 'Rocket League' });
  await put('competition', 'comp_rl', { name: 'Test Cup', sport: 'Rocket League', season: '2026' });
  await put('fixture', 'fixture_rl1', { sport: 'Rocket League', competition: 'comp_rl', team1: 'squad_l', team2: 'squad_e', startDate: '2026-12-05', startTime: '18:00', bestOf: 7 });
  await put('fixture', 'fixture_rl2', { sport: 'Rocket League', competition: 'comp_rl', team1: 'squad_s', team2: 'squad_l', startDate: '2026-12-05', startTime: '19:00' });
  await put('fixture', 'fixture_rugby', { sport: 'Rugby', team1: 'squad_l', team2: 'squad_e', startDate: '2026-12-05', startTime: '17:00' });
  // a game of the first series already kept (Eagles won it, playing blue)
  await put('rlgame', 'rlgame_kept1', { series: 'fixture_rl1', gameNo: 1, teamA: 'Eagles', squadA: 'squad_e', teamB: 'Lions', squadB: 'squad_l', scoreA: 3, scoreB: 1, winner: 'A', players: [] });

  // the pages get the list of Rocket League matches (not the rugby one), in time order
  const got = [];
  const ws = new WebSocket(app.url.replace('http', 'ws') + '/rl/ws');
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  t.after(() => ws.close());
  const list = (await until(() => got.find((m) => m.t === 'matches'), 3000, 'matches')).list;
  assert.deepEqual(list.map((m) => [m.id, m.teamA, m.teamB, m.current]), [['fixture_rl1', 'Lions', 'Eagles', false], ['fixture_rl2', 'Sharks', 'Lions', false]]);

  // Next match with nothing on air: the first one
  let r = await c.post('/api/rl/action', { name: 'nextMatch' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(app.gfx.fixtureId, 'fixture_rl1');
  const ctl = app.rocket.control;
  assert.deepEqual([ctl.teams[0].name, ctl.teams[0].tag, ctl.teams[0].color, ctl.teams[1].name, ctl.title, ctl.bestOf, ctl.series], ['Lions', 'LIO', '#ff8800', 'Eagles', 'TEST CUP 2026', 7, [0, 1]]);
  await until(() => got.some((m) => m.t === 'matches' && m.list.find((x) => x.current && x.id === 'fixture_rl1')), 3000, 'the list says which is on air');
  // Next: the second; then there is no next
  r = await c.post('/api/rl/action', { name: 'nextMatch' });
  assert.equal(app.gfx.fixtureId, 'fixture_rl2');
  assert.deepEqual([app.rocket.control.teams[0].name, app.rocket.control.teams[1].name, app.rocket.control.series], ['Sharks', 'Lions', [0, 0]]);
  assert.equal((await c.post('/api/rl/action', { name: 'nextMatch' })).status, 404);
  // choose one directly (also for macros: { do: 'rocket', method: 'match', target })
  r = await c.post('/api/rl/action', { name: 'setMatch', id: 'fixture_rl1' });
  assert.equal(app.gfx.fixtureId, 'fixture_rl1');
  assert.equal((await c.post('/api/rl/action', { name: 'setMatch', id: 'fixture_rugby' })).status, 404);
  await app.rocket.run('match', 'fixture_rl2');
  assert.equal(app.gfx.fixtureId, 'fixture_rl2');
  // scoring a Rocket League match opens the Rocket League controller (the short link and the Score buttons); Graphics control stays
  const sc = await fetch(app.url + '/scorer', { redirect: 'manual' });
  assert.match(sc.headers.get('location') || '', /^\/rl\/control/);
  assert.match(await (await fetch(app.url + '/js/app.js')).text(), /\/rl\/control\?fixture=/);
  assert.doesNotMatch(await (await fetch(app.url + '/live/js/control.js')).text(), /\/rl\/control/);
  // the minimap needs SOS's live positions: hidden on the official Stats API (overlay, stats page, marked on the controls)
  assert.match(await (await fetch(app.url + '/rl/overlay')).text(), /hasData && RL\.positionsLive\(\)/);
  assert.match(await (await fetch(app.url + '/rl/lib.js')).text(), /RL\.positionsLive = \(d\) => \{ d = d \|\| RL\.update; return !!d && d\.source !== 'official'; \}/);
});
