'use strict';
// 1.51.0: tournaments – Swiss pairings (no rematches, colours, byes), round robin, knockout, standings with tiebreaks,
// and chess boards (legal moves, the clock, checkmate ends the game) through the API.
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../shared/brackets');
const { boot, client } = require('./helpers');

test('brackets: Swiss over many rounds, round robin, knockout', () => {
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (const [n, R] of [[8, 3], [9, 5], [17, 7], [40, 9]]) {
    const E = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Demo ' + i, rating: 2400 - i * 37 }));
    const rounds = [];
    for (let r = 0; r < R; r++) { const nr = B.swissRound(E, rounds); for (const p of nr.pairings) if (p.b) { const x = rnd(); p.result = x < 0.4 ? 'A' : x < 0.7 ? 'B' : 'D'; } rounds.push(nr); }
    const H = B.history(E, rounds);
    for (const e of E) {
      const h = H[e.id];
      assert.equal(new Set(h.opps).size, h.opps.length, `${n} players: nobody meets twice`);
      assert.ok(h.byes <= 1, 'one bye at most');
      const d = h.colours.filter((c) => c === 'w').length - h.colours.filter((c) => c === 'b').length;
      assert.ok(Math.abs(d) <= 2 && !/www|bbb/.test(h.colours.join('')), 'colours balanced');
    }
    const st = B.standings(E, rounds);
    assert.ok(st.rows.every((r, i) => !i || st.rows[i - 1].points >= r.points), 'sorted by points');
    assert.equal(st.rows[0].cells.length, R);
  }
  // round 1: top half against bottom half, colours alternating by board
  const E8 = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + (i + 1), rating: 2000 - i }));
  assert.deepEqual(B.swissRound(E8, []).pairings.map((p) => [p.a, p.b]), [['p1', 'p5'], ['p6', 'p2'], ['p3', 'p7'], ['p8', 'p4']]);
  // round robin: everyone meets everyone once, colours even
  const rr = B.roundRobin(Array.from({ length: 6 }, (_, i) => ({ id: 'r' + i })));
  assert.equal(rr.length, 5);
  assert.equal(new Set(rr.flatMap((r) => r.pairings.map((p) => [p.a, p.b].sort().join('-')))).size, 15);
  const whites = {}; for (const r of rr) for (const p of r.pairings) whites[p.a] = (whites[p.a] || 0) + 1;
  assert.ok(Object.values(whites).every((w) => w === 2 || w === 3));
  assert.equal(B.roundRobin(Array.from({ length: 5 }, (_, i) => ({ id: 'o' + i }))).every((r) => r.pairings.filter((p) => p.result === 'BYE').length === 1), true);
  // knockout: 6 entrants → byes for seeds 1 and 2, the next round from the winners, the tree to the final
  const ko = B.knockout(Array.from({ length: 6 }, (_, i) => ({ id: 's' + (i + 1), seed: i + 1 })));
  assert.deepEqual(ko.pairings.map((p) => [p.a, p.b || 'bye']), [['s1', 'bye'], ['s4', 's5'], ['s2', 'bye'], ['s3', 's6']]);
  ko.pairings.forEach((p) => { if (p.b) p.result = 'B'; });
  assert.deepEqual(B.koNext([{ n: 1, pairings: ko.pairings }]).pairings.map((p) => [p.a, p.b]), [['s1', 's5'], ['s2', 's6']]);
  assert.deepEqual(B.koTree([{ n: 1, pairings: ko.pairings }], ko.size).map((c) => c.name), ['Quarter-finals', 'Semi-finals', 'Final']);
});

test('tournament API: a chess Swiss with live boards', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'demo@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Demo Chess' })).data.id;
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  const players = [];
  for (let i = 0; i < 5; i++) { await put('player', 'player_' + i, { name: 'Demo', surname: 'Player ' + i, sports: ['Chess'], rating: 2000 - i * 50, title: i ? '' : 'FM' }); players.push({ player: 'player_' + i }); }
  await put('competition', 'competition_chess', { name: 'Demo Open', sport: 'Chess', bracketFormat: 'swiss', bracketRounds: 3, players });
  assert.equal((await c.post('/api/tournament/competition_chess/next', {})).status, 409, 'start first');
  let v = (await c.post('/api/tournament/competition_chess/start', {})).data;
  assert.equal(v.format, 'swiss'); assert.equal(v.rounds.length, 1); assert.equal(v.plannedRounds, 3);
  const r1 = v.rounds[0].pairings;
  assert.deepEqual(r1.map((p) => [p.a, p.b]), [['player_0', 'player_2'], ['player_3', 'player_1'], ['player_4', '']], '5 players: the lowest gets the bye');
  assert.equal(v.byId.player_0.title, 'FM');
  // board 1: a quick mate with the clock running (3+2)
  await c.post('/api/tournament/competition_chess/clock', { round: 1, board: 1, action: 'set', minutes: 3, increment: 2 });
  await c.post('/api/tournament/competition_chess/clock', { round: 1, board: 1, action: 'start' });
  assert.equal((await c.post('/api/tournament/competition_chess/move', { round: 1, board: 1, from: 'e2', to: 'e5' })).status, 400, 'not a legal move');
  for (const san of ['f3', 'e5', 'g4']) assert.equal((await c.post('/api/tournament/competition_chess/move', { round: 1, board: 1, san })).status, 200);
  v = (await c.post('/api/tournament/competition_chess/move', { round: 1, board: 1, from: 'd8', to: 'h4' })).data;
  const g = v.rounds[0].pairings[0];
  assert.deepEqual(g.game.moves, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(g.result, 'B', 'checkmate ends the game'); assert.equal(g.game.status, 'checkmate');
  assert.equal(g.game.clock.running, ''); assert.ok(g.game.clock.w > 180000 && g.game.clock.w <= 184000, 'increments added');
  // next round only once every board has a result
  assert.equal((await c.post('/api/tournament/competition_chess/next', {})).status, 409);
  v = (await c.post('/api/tournament/competition_chess/result', { round: 1, board: 2, result: 'D' })).data;
  v = (await c.post('/api/tournament/competition_chess/next', {})).data;
  assert.equal(v.rounds.length, 2);
  const met = new Set(r1.filter((p) => p.b).map((p) => [p.a, p.b].sort().join()));
  assert.ok(v.rounds[1].pairings.filter((p) => p.b).every((p) => !met.has([p.a, p.b].sort().join())), 'no rematch');
  assert.equal(v.rounds[1].pairings.find((p) => !p.b).a !== 'player_4', true, 'a different player gets the bye');
  assert.equal(v.standings.rows[0].id, 'player_2'); assert.equal(v.standings.rows[0].pointsText, '1');
  assert.equal(v.pools.length, 2);
  // the Tournament graphics (1.51.0): the board, the pairings, standings and score pools of the tournament on air
  await app.gfx.setTournament({ competition: 'competition_chess', round: 1, board: 1 });
  assert.equal(app.gfx.tourney.competition, 'competition_chess');
  let d = app.gfx.buildData('chess_board', {}, {}, team);
  assert.equal(d.layout, 'board'); assert.equal(d.result, '0-1'); assert.equal(d.status, 'CHECKMATE');
  assert.equal(d.from, 'd8'); assert.equal(d.to, 'h4'); assert.equal(d.fen, 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR');
  assert.equal(d.moves, '1. f3 e5\n2. g4 Qh4#'); assert.ok(/^03:0\d$/.test(d.w_text), d.w_text); assert.equal(d.label, 'ROUND 1 · BOARD 1');
  assert.equal(d.comp_color2, '#00ff82', 'RFP green without competition colours');
  d = app.gfx.buildData('chess_clock', {}, {}, team);
  assert.equal(d.layout, 'clock'); assert.equal(d.clock, '1'); assert.equal(d.running, '');
  d = app.gfx.buildData('t_pairings', {}, {}, team);
  assert.equal(d.layout, 'pairings'); assert.equal(d.subtitle, 'ROUND 1'); assert.equal(d.rows, '3'); assert.equal(d.p1_res, '0-1'); assert.equal(d.p3_b, 'BYE');
  await app.gfx.setTournament({ competition: 'competition_chess', round: 2, board: 1 });
  d = app.gfx.buildData('t_standings', {}, {}, team);
  assert.equal(d.layout, 'standings'); assert.equal(d.rows, '5'); assert.equal(d.s1_pts, '1'); assert.equal(d.subtitle, 'AFTER ROUND 1'); assert.equal(d.tb1_label, 'BH-1');
  assert.ok(/^\d[wb][01½]$/.test(d.s1_r1), d.s1_r1);
  d = app.gfx.buildData('t_pools', {}, {}, team);
  assert.equal(d.cols, '2'); assert.equal(d.c1_g1_count, '5'); assert.equal(d.c2_g1_score, '1');
  assert.ok(app.gfx.publicCatalog().some((g) => g.id === 'chess_board' && g.group === 'Tournament'));
  // take the round back (nothing played), then reset
  assert.equal((await c.post('/api/tournament/competition_chess/undoRound', {})).data.rounds.length, 1);
  assert.equal((await c.post('/api/tournament/competition_chess/start', {})).status, 409, 'results are in');
});

test('tournament API: a team knockout makes matches', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'demo@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Demo Sport' })).data.id;
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  const teams = [];
  for (let i = 0; i < 4; i++) { await put('club', 'club_' + i, { name: 'DEMO CLUB ' + i }); await put('squad', 'squad_' + i, { club: 'club_' + i, sport: 'Rugby' }); teams.push({ team: 'squad_' + i }); }
  await put('competition', 'competition_ko', { name: 'Demo Cup', sport: 'Rugby', bracketFormat: 'ko', teams });
  let v = (await c.post('/api/tournament/competition_ko/start', {})).data;
  assert.deepEqual(v.rounds[0].pairings.map((p) => [p.a, p.b]), [['squad_0', 'squad_3'], ['squad_1', 'squad_2']]);
  assert.equal((await c.post('/api/tournament/competition_ko/result', { round: 1, board: 1, result: 'D' })).status, 400, 'a knockout needs a winner');
  const fx = (await c.post('/api/tournament/competition_ko/fixture', { round: 1, board: 1 })).data.fixture;
  assert.ok(fx);
  const f = await app.store.get(fx);
  assert.deepEqual([f.data.team1, f.data.team2, f.data.competition], ['squad_0', 'squad_3', 'competition_ko']);
  await app.save(team, 'fixture', fx, { ...f.data, status: 'Completed', result: { a: 12, b: 20 } });
  await c.post('/api/tournament/competition_ko/result', { round: 1, board: 2, result: 'A' });
  v = (await c.get('/api/tournament/competition_ko')).data;
  assert.equal(v.rounds[0].pairings[0].result, 'B', 'the completed match decides');
  v = (await c.post('/api/tournament/competition_ko/next', {})).data;
  assert.deepEqual(v.rounds[1].pairings.map((p) => [p.a, p.b]), [['squad_3', 'squad_1']]);
  assert.equal(v.tree[1].name, 'Final');
  await app.gfx.setTournament({ competition: 'competition_ko', round: 2 });
  const d = app.gfx.buildData('t_bracket', {}, {}, team);
  assert.equal(d.layout, 'bracket'); assert.equal(d.cols, '2'); assert.equal(d.k2_name, 'FINAL');
  assert.deepEqual([d.k1_m1_as, d.k1_m1_bs, d.k1_m1_w], ['12', '20', 'b']); assert.equal(d.k2_m1_a, 'DEMO CLUB 3');
  await app.gfx.setTournament({});
  assert.equal(app.gfx.tourney, null);
});

test('tournament: a knockout final over several games (best of 3), the in-game bar', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'demo@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Demo Chess' })).data.id;
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  for (const [i, n] of [[0, 'Alex'], [1, 'Sam']]) await put('player', 'player_' + i, { name: n, surname: 'Example', sports: ['Chess'], rating: 2000 - i });
  await put('competition', 'competition_f', { name: 'Demo Final', sport: 'Chess', bracketFormat: 'ko', finalBestOf: 3, players: [{ player: 'player_0' }, { player: 'player_1' }] });
  const T = (op, b) => c.post('/api/tournament/competition_f/' + op, Object.assign({ round: 1, board: 1 }, b || {}));
  let v = (await T('start')).data, p = v.rounds[0].pairings[0];
  assert.deepEqual([p.bestOf, p.need, p.white, p.gameNo], [3, 2, 'a', 1]);
  await T('clock', { action: 'set', minutes: 5, increment: 0 });
  for (const san of ['f3', 'e5', 'g4']) await T('move', { san });
  v = (await T('move', { san: 'Qh4#' })).data; p = v.rounds[0].pairings[0];
  assert.equal(p.result, '', 'one game does not decide a best of 3'); assert.equal(p.game.result, 'B'); assert.deepEqual(p.score, { a: 0, b: 1 });
  assert.equal((await T('move', { san: 'a3' })).status, 409, 'the game is over');
  await app.gfx.setTournament({ competition: 'competition_f', round: 1, board: 1 });
  let d = app.gfx.buildData('chess_clock', {}, {}, team);
  assert.deepEqual([d.label_left, d.label_right, d.need, d.w_pts, d.b_pts, d.result, d.white_last], ['GRAND FINAL BEST OF 3', 'MATCH 1', '2', '0', '1', '0-1', 'EXAMPLE']);
  assert.equal(d.white, 'ALEX EXAMPLE'); assert.equal(d.w_text, '05:00');
  v = (await T('nextGame')).data; p = v.rounds[0].pairings[0];
  assert.deepEqual([p.white, p.gameNo, p.game.ply, p.game.clock.w], ['b', 2, 0, 300000], 'colours swap, clocks back');
  d = app.gfx.buildData('chess_clock', {}, {}, team);
  assert.deepEqual([d.white, d.black, d.label_right, d.w_pts, d.b_pts], ['SAM EXAMPLE', 'ALEX EXAMPLE', 'MATCH 2', '1', '0']);
  v = (await T('result', { result: 'D', game: true })).data;
  assert.deepEqual(v.rounds[0].pairings[0].score, { a: 0.5, b: 1.5 }); assert.equal(v.rounds[0].pairings[0].result, '');
  v = (await T('nextGame')).data;
  v = (await T('result', { result: 'B', game: true })).data; p = v.rounds[0].pairings[0];
  assert.equal(p.result, 'B', 'Sam reaches 2½ of 3'); assert.equal(p.scoreText, '½-2½');
  assert.equal(v.tree[0].matches[0].winner, 'player_1');
  assert.equal((await T('nextGame')).status, 409, 'decided');
});

test('chess pieces: one drawing for the Studio and the templates', () => {
  const fs = require('node:fs'), path = require('node:path');
  const a = fs.readFileSync(path.join(__dirname, '../shared/chesspieces.js'), 'utf8'), b = fs.readFileSync(path.join(__dirname, '../templates/rfp/lib/chesspieces.js'), 'utf8');
  assert.equal(a, b, 'shared/chesspieces.js and templates/rfp/lib/chesspieces.js are the same file');
  const P = require('../shared/chesspieces');
  assert.equal(P.grid('8/8/8/8/8/8/8/R3K2r')[7].join(','), 'wr,,,,wk,,,br');
  assert.ok(/<svg/.test(P.board('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR', { from: 'e2', to: 'e4' })));
});
