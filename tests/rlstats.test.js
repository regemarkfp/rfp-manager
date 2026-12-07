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
  await until(() => app.cache.get('fixture_rl').data.result, 3000, 'series result');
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

test('results by hand: each game typed in; the match result is the series score (best of 3+) or the goals (single game)', async (t) => {
  // the rule
  const fx = { team1: 'sqL', team2: 'sqE' };
  const G = (no, blueIsT1, a, b, o = {}) => Object.assign({ gameNo: no, squadA: blueIsT1 ? 'sqL' : 'sqE', squadB: blueIsT1 ? 'sqE' : 'sqL', teamA: blueIsT1 ? 'Lions' : 'Eagles', teamB: blueIsT1 ? 'Eagles' : 'Lions', scoreA: a, scoreB: b, winner: a > b ? 'A' : b > a ? 'B' : '' }, o);
  let r = RlStats.matchResult({ ...fx, bestOf: 1 }, [G(1, false, 4, 2)]);          // Eagles blue won 4–2: Lions (team 1) 2, Eagles 4
  assert.deepEqual([r.kind, r.a, r.b, r.finished, r.winner, r.status], ['esports', 2, 4, true, 1, 'EAGLES WIN 4–2']);
  r = RlStats.matchResult({ ...fx, bestOf: 1 }, [G(1, true, 1, 0, { inProgress: true, winner: '' })]);
  assert.deepEqual([r.a, r.b, r.finished, r.status], [1, 0, false, '1–0']);
  r = RlStats.matchResult({ ...fx, bestOf: 3 }, [G(1, true, 3, 1), G(2, false, 2, 1), G(3, true, 0, 5, { inProgress: true, winner: '' })]);
  assert.deepEqual([r.kind, r.a, r.b, r.finished, r.period], ['series', 1, 1, false, 'Game 3']);
  r = RlStats.matchResult({ ...fx, bestOf: 3 }, [G(1, true, 3, 1), G(2, false, 1, 2)]);
  assert.deepEqual([r.a, r.b, r.finished, r.status, r.teams], [2, 0, true, 'LIONS WIN 2–0', ['Lions', 'Eagles']]);
  assert.equal(RlStats.matchResult(fx, []), null);

  // on the server: typed in through the Studio (the same records the game feed keeps)
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const res = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(res.status, 200, JSON.stringify(res.data)); };
  await put('club', 'club_l', { name: 'Lions Esports', graphicName: 'Lions' }); await put('club', 'club_e', { name: 'Eagles Esports', graphicName: 'Eagles' });
  await put('squad', 'squad_l', { club: 'club_l', sport: 'Rocket League' }); await put('squad', 'squad_e', { club: 'club_e', sport: 'Rocket League' });
  await put('fixture', 'fixture_hand', { sport: 'Rocket League', team1: 'squad_l', team2: 'squad_e', startDate: '2026-12-06', bestOf: 1 });
  const fxd = () => app.cache.get('fixture_hand').data;
  const game = (id, no, blueIsT1, a, b, o = {}) => put('rlgame', id, Object.assign({ series: 'fixture_hand', gameNo: no, squadA: blueIsT1 ? 'squad_l' : 'squad_e', squadB: blueIsT1 ? 'squad_e' : 'squad_l', teamA: blueIsT1 ? 'Lions' : 'Eagles', teamB: blueIsT1 ? 'Eagles' : 'Lions',
    scoreA: a, scoreB: b, winner: a > b ? 'A' : b > a ? 'B' : '', source: 'manual', players: [{ name: 'AceOne', team: 'A', score: 400, goals: a, assists: 0, saves: 1, shots: a + 1, demos: 0 }] }, o));
  // single game: the goals
  await game('rlgame_hand1', 1, true, 3, 2);
  await until(() => fxd().result && fxd().result.finished, 3000, 'single game result');
  assert.deepEqual([fxd().result.kind, fxd().result.a, fxd().result.b, fxd().status], ['esports', 3, 2, 'Completed']);
  // made a best of 3: the series score (1–0 so far, live)
  await put('fixture', 'fixture_hand', Object.assign({}, fxd(), { bestOf: 3 }));
  await until(() => fxd().result && fxd().result.kind === 'series', 3000, 'series result');
  assert.deepEqual([fxd().result.a, fxd().result.b, fxd().result.finished, fxd().status], [1, 0, false, 'Live']);
  await game('rlgame_hand2', 2, false, 1, 4);                                          // Eagles blue, Lions win 4–1
  await until(() => fxd().result.a === 2, 3000, 'game 2');
  assert.deepEqual([fxd().result.finished, fxd().status, fxd().result.status], [true, 'Completed', 'LIONS WIN 2–0']);
  // the player lines count in the stats
  const agg = RlStats.aggregate([...app.cache.values()].filter((d) => d.type === 'rlgame' && !d.deleted));
  assert.equal(agg.players.find((p) => p.name === 'AceOne').goals, 4);
  // a game deleted: the result follows; every game deleted: no result
  await c.del(`/api/docs/rlgame/rlgame_hand2?team=${team}`);
  await until(() => fxd().result && fxd().result.a === 1, 3000, 'after a delete');
  await c.del(`/api/docs/rlgame/rlgame_hand1?team=${team}`);
  await until(() => !fxd().result, 3000, 'no games');
  assert.equal(fxd().status, 'Upcoming');
  // the Studio page and the scorer buttons: never the hand scorer
  assert.match(await (await fetch(app.url + '/js/rlresults-page.js')).text(), /App\.pages\.rlmatch/);
  assert.match(await (await fetch(app.url + '/js/app.js')).text(), /'#\/rlmatch\/'/);
  assert.match(await (await fetch(app.url + '/live/js/sportscorer.js')).text(), /su\.sport !== 'rocketleague'/);
});

test('how often the game being played is kept (goals only … every 2 min), a new game by its id, Remove last game', async (t) => {
  const game = await fakeGame(t);
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  assert.ok((await c.post('/api/orgs', { name: 'Test Org' })).data.id);
  // a value not offered falls back to 30 s; 0 = goals only
  await c.post('/api/rl/control', { statsEvery: 7 });
  assert.equal(app.rocket.control.statsEvery, 30);
  await c.post('/api/rl/control', { sosUrl: game.url, source: 'sos', bestOf: 3, autoSeries: true, statsEvery: 0, series: [0, 0] });
  assert.equal(app.rocket.control.statsEvery, 0);
  await until(() => app.rocket.status === 'connected' && game.count === 1, 4000, 'game feed');
  const games = () => [...app.cache.values()].filter((d) => d.type === 'rlgame' && !d.deleted);
  const pl = (g) => [P('AceOne', 0, [100 + g * 100, g, 0, 1, g + 1, 0]), P('BeeOne', 1, [150, 0, 0, 2, 1, 0])];
  game.send(state(pl(0), 0, 0, { time_seconds: 250, guid: 'G1' }));
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(games().length, 0, 'goals only: nothing kept on a timer');
  // a goal without a goal event: the score change keeps it
  game.send(state(pl(1), 1, 0, { time_seconds: 200, guid: 'G1' }));
  await until(() => games().length === 1 && games()[0].data.scoreA === 1, 4000, 'kept on the goal');
  game.send(state(pl(1), 1, 0, { time_seconds: 0, hasWinner: true, guid: 'G1' }));
  game.send({ event: 'game:match_ended', data: { winner_team_num: 0 } });
  await until(() => games()[0].data.inProgress === false && app.rocket.control.series[0] === 1, 3000, 'game 1 ended');
  // the next game with no "match created": its id is new, so it is kept
  game.send(state(pl(0), 0, 0, { time_seconds: 290, guid: 'G2' }));
  game.send(state(pl(0), 0, 1, { time_seconds: 250, guid: 'G2' }));
  await until(() => games().length === 2, 4000, 'game 2 kept');
  // Remove last game: game 2 (being played) goes and is not kept again; then game 1 and its series win
  let r = await c.post('/api/rl/action', { name: 'removeLastGame' });
  assert.equal(r.status, 200);
  assert.equal(games().length, 1);
  game.send(state(pl(0), 0, 2, { time_seconds: 200, guid: 'G2' }));
  await new Promise((r2) => setTimeout(r2, 2000));
  assert.equal(games().length, 1, 'a removed game being played is not kept again');
  r = await c.post('/api/rl/action', { name: 'removeLastGame' });
  assert.equal(r.status, 200);
  assert.deepEqual([games().length, app.rocket.control.series[0]], [0, 0]);
  assert.equal((await c.post('/api/rl/action', { name: 'removeLastGame' })).status, 404);
});

test('one game is one record: "match created" again mid-game, a restart or the timer never start another one', async (t) => {
  const game = await fakeGame(t);
  const app = await boot({ rocket: { snapMs: 300 } });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  assert.ok((await c.post('/api/orgs', { name: 'Test Org' })).data.id);
  await c.post('/api/rl/control', { sosUrl: game.url, source: 'sos', bestOf: 5 });
  await until(() => app.rocket.status === 'connected' && game.count === 1, 4000, 'game feed');
  const games = () => [...app.cache.values()].filter((d) => d.type === 'rlgame' && !d.deleted);
  const pl = (g) => [P('AceOne', 0, [100 + g * 100, g, 0, 1, g + 1, 0]), P('BeeOne', 1, [150, 0, 0, 2, 1, 0])];
  game.send({ event: 'game:match_created', data: {} });
  let sec = 290;
  const tick = (a) => game.send(state(pl(a), a, 0, { time_seconds: (sec -= 1) }));
  for (let i = 0; i < 12; i++) {                                     // 12 timer snapshots, "match created" / "initialized" in between
    tick(i < 6 ? 0 : 1);
    if (i % 3 === 1) game.send({ event: i % 2 ? 'game:match_created' : 'game:initialized', data: {} });
    await new Promise((r) => setTimeout(r, 350));
  }
  await until(() => games().length && games()[0].data.scoreA === 1, 3000, 'kept');
  assert.equal(games().length, 1, 'still one game');
  // a new game (the clock starts again, 0–0): a new record
  game.send({ event: 'game:match_created', data: {} });
  sec = 299; tick(0); await new Promise((r) => setTimeout(r, 400)); tick(0); await new Promise((r) => setTimeout(r, 400));
  await until(() => games().length === 2, 3000, 'game 2');
});

test('the teams follow the sides the game shows (names, logos, colours and series stay together)', async (t) => {
  const game = await fakeGame(t);
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  await c.post('/api/rl/control', { sosUrl: game.url, source: 'sos', bestOf: 5, series: [2, 1], recordStats: false,
    teams: [{ name: 'Test', tag: 'TST', color: '#2244ff', logo: '/media/img_testlogo' }, { name: 'Mammoths', tag: 'MAM', color: '#ff8800', logo: '/media/img_mamlogo' }] });
  await until(() => app.rocket.status === 'connected' && game.count === 1, 4000, 'game feed');
  const pl = [P('AceOne', 0, [100, 0, 0, 0, 0, 0]), P('BeeOne', 1, [100, 0, 0, 0, 0, 0])];
  const send = (a, b) => game.send({ event: 'game:update_state', data: { event: 'gamestate', hasGame: true, players: Object.fromEntries(pl.map((p) => [p.id, p])),
    game: { arena: 'x', isOT: false, isReplay: false, hasWinner: false, time_seconds: 250, teams: [{ name: a, team_num: 0, score: 0 }, { name: b, team_num: 1, score: 0 }] } } });
  send('MAMMOTHS', 'TEST');                                         // the game has them the other way round
  await until(() => app.rocket.control.teams[0].name === 'Mammoths', 3000, 'swapped');
  assert.deepEqual(app.rocket.control.teams.map((x) => [x.name, x.logo, x.color]), [['Mammoths', '/media/img_mamlogo', '#ff8800'], ['Test', '/media/img_testlogo', '#2244ff']]);
  assert.deepEqual(app.rocket.control.series, [1, 2]);
  send('MAMMOTHS', 'TEST'); send('Blue', 'Orange');                 // the same again, or names that say nothing: no change
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(app.rocket.control.teams[0].name, 'Mammoths');
  await c.post('/api/rl/control', { autoSides: false });
  send('TEST', 'MAMMOTHS');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(app.rocket.control.teams[0].name, 'Mammoths', 'switched off: left alone');
});

test('a player who leaves keeps their stats until the next game starts (1.11.10)', async (t) => {
  const game = await fakeGame(t);
  const app = await boot({ rocket: { snapMs: 300 } });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  assert.ok((await c.post('/api/orgs', { name: 'Test Org' })).data.id);
  await c.post('/api/rl/control', { sosUrl: game.url, source: 'sos', bestOf: 3 });
  await until(() => app.rocket.status === 'connected' && game.count === 1, 4000, 'game feed');
  const games = () => [...app.cache.values()].filter((d) => d.type === 'rlgame' && !d.deleted);
  const ace = P('AceOne', 0, [300, 2, 0, 1, 3, 0]), bee = P('BeeOne', 1, [250, 1, 0, 2, 2, 1]), cee = P('CeeOne', 1, [90, 0, 0, 0, 1, 0]);
  game.send({ event: 'game:match_created', data: {} });
  game.send(state([ace, bee, cee], 2, 1, { time_seconds: 200 }));
  await until(() => games().length === 1, 3000, 'kept');
  // BeeOne leaves: still in the game's stats, marked as left
  game.send(state([ace, cee], 2, 1, { time_seconds: 150 }));
  await new Promise((r) => setTimeout(r, 900));
  const names = () => games()[0].data.players.map((p) => p.name).sort();
  assert.deepEqual(names(), ['AceOne', 'BeeOne', 'CeeOne']);
  assert.equal(games()[0].data.players.find((p) => p.name === 'BeeOne').goals, 1);
  // he comes back under a new id: one line, not two
  game.send(state([ace, Object.assign({}, bee, { id: 'BeeOne_9' }), cee].map((p) => p), 2, 1, { time_seconds: 120 }));
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(games()[0].data.players.filter((p) => p.name === 'BeeOne').length, 1);
  game.send(state([ace, cee], 2, 1, { time_seconds: 100 }));                      // and leaves again
  game.send(state([ace, cee], 3, 1, { time_seconds: 0, hasWinner: true }));
  game.send({ event: 'game:match_ended', data: { winner_team_num: 0 } });
  await until(() => games()[0].data.inProgress === false, 3000, 'finished');
  assert.deepEqual(names(), ['AceOne', 'BeeOne', 'CeeOne'], 'in the finished game too');
  // the next game: only who is playing now
  game.send({ event: 'game:match_created', data: {} });
  game.send(state([ace, cee], 0, 0, { time_seconds: 300 }));
  game.send(state([ace, cee], 1, 0, { time_seconds: 250 }));
  await until(() => games().length === 2, 3000, 'game 2');
  const g2 = games().find((d) => d.data.gameNo === 2) || games().find((d) => d.data.inProgress);
  assert.deepEqual(g2.data.players.map((p) => p.name).sort(), ['AceOne', 'CeeOne']);
});
