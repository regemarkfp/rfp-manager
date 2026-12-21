'use strict';
// Tournaments (1.51.0): Swiss, round robin and knockout on a competition, for any sport – chess first, with live boards.
// The bracket is kept on the competition (data.bracket, see shared/brackets.js); every change goes through here, one at
// a time, so two operators on two boards never undo each other's moves.
//   view(compId)            entrants, rounds (with names, results and chess games), standings, score pools, knockout tree
//   act(compId, op, b, user) start | next | undoRound | reset | result | swap | withdraw | move | undo | clock | gameReset
// Entrants: the competition's players (chess and other one-on-one sports: rating, seed) or its teams.
// Team matches can be made as fixtures for a round; their final results then count here.
// A chess board: { moves: [SAN …], fen, clock: { w, b, running: 'w' | 'b' | '', at, inc, base } } on its pairing.
const Brackets = require('../shared/brackets');
const Schema = require('../shared/schema');
const { Chess } = require('../shared/vendor/chess');
const { fail, newId } = require('./util');

const isIndividual = (c) => /chess/i.test(String(c.sport || '')) || (Array.isArray(c.players) && c.players.some((r) => r && r.player));
const CHESS_TITLES = ['GM', 'IM', 'FM', 'CM', 'WGM', 'WIM', 'WFM', 'WCM'];

function makeTournament(app) {
  const doc = (id) => { const d = id ? app.cache.get(id) : null; return d && !d.deleted ? d : null; };
  const get = (id) => { const d = doc(id); return d ? d.data : null; };
  let queue = Promise.resolve();
  const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

  function entrantsOf(comp) {
    const c = comp.data;
    if (isIndividual(c)) {
      return (c.players || []).filter((r) => r && r.player && doc(r.player)).map((r, i) => {
        const p = get(r.player), name = [p.name, p.surname].filter(Boolean).join(' ');
        const gname = [p.graphicFirstName || p.name, p.graphicLastName || p.surname].filter(Boolean).join(' ');
        return { id: r.player, name, gfxName: gname, first: p.graphicFirstName || p.name || '', last: p.graphicLastName || p.surname || '', rating: Number(r.rating || p.rating) || 0,
          title: p.title || '', nationality: p.nationality || '', image: p.image || '', seed: Number(r.seed) || 0, withdrawn: !!r.withdrawn, order: i };
      });
    }
    return (c.teams || []).filter((r) => r && r.team && doc(r.team)).map((r, i) => {
      const t = Schema.snapshotTeam(get, r.team, '');
      return { id: r.team, name: t.full || t.name, gfxName: t.name, short: t.short, logo: t.logo || '', color: t.color1 || '', rating: 0, seed: Number(r.seed) || i + 1, withdrawn: !!r.withdrawn, order: i };
    });
  }
  const pointsOf = (c) => (isIndividual(c) ? { ...Brackets.CHESS_POINTS, bye: c.byePoints === undefined || c.byePoints === '' ? 1 : Number(c.byePoints) }
    : (() => { const n = (v, d) => (v === undefined || v === '' ? d : Number(v)); const win = n(c.pointsWin, 3); return { win, draw: n(c.pointsDraw, 1), loss: n(c.pointsLoss, 0), bye: win, forfeit: win }; })());

  // team rounds: a linked fixture that is completed decides the result
  function fixtureResult(id) {
    const f = get(id);
    if (!f || f.status !== 'Completed') return '';
    const s = f.result || {};
    const a = Number(s.a), b = Number(s.b);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
    return a > b ? 'A' : b > a ? 'B' : 'D';
  }
  // a knockout match over several games (1.52.0): best of N, first to more than N/2 points; colours swap every game
  const bestOfFor = (c, format, pairings) => {
    if (format !== 'ko') return 1;
    const final = (pairings || []).length === 1, n = Number(final && c.finalBestOf ? c.finalBestOf : c.bracketBestOf);
    return Number.isFinite(n) && n >= 1 ? Math.min(99, Math.floor(n)) : 1;
  };
  const needOf = (n) => Math.floor(n / 2) + 1;
  const whiteSide = (p) => ((p.games || []).length % 2 ? 'b' : 'a');
  function matchScore(p) {
    const sc = { a: 0, b: 0 };
    for (const g of [...(p.games || []), p.game || {}]) { if (g.result === 'A') sc.a += 1; else if (g.result === 'B') sc.b += 1; else if (g.result === 'D') { sc.a += 0.5; sc.b += 0.5; } }
    return sc;
  }
  function decide(p, n) { const sc = matchScore(p), need = needOf(n); p.result = sc.a >= need ? 'A' : sc.b >= need ? 'B' : ''; }
  const roundsOf = (c) => ((c.bracket && c.bracket.rounds) || []).map((r) => ({ ...r, pairings: (r.pairings || []).map((p) => (p.fixture && !p.result ? { ...p, result: fixtureResult(p.fixture) } : p)) }));

  function clockNow(clock, now = Date.now()) {
    if (!clock) return null;
    const out = { ...clock };
    if (clock.running) out[clock.running] = Math.max(0, (Number(clock[clock.running]) || 0) - (now - (clock.at || now)));
    return out;
  }
  function gameView(g) {
    if (!g) return null;
    const moves = g.moves || [];
    return { moves, fen: g.fen || new Chess().fen(), last: moves[moves.length - 1] || '', ply: moves.length, turn: (g.fen || '').split(' ')[1] || 'w', clock: clockNow(g.clock), status: g.status || '', result: g.result || '' };
  }

  function view(compId) {
    const comp = doc(compId);
    if (!comp || comp.type !== 'competition') fail(404, 'No such competition');
    const c = comp.data, b = c.bracket || {}, entrants = entrantsOf(comp), opts = { points: pointsOf(c), format: b.format || c.bracketFormat };
    const rounds = roundsOf(c), byId = Object.fromEntries(entrants.map((e) => [e.id, e]));
    const st = Brackets.standings(entrants, rounds, opts);
    const format = b.format || c.bracketFormat || '';
    return {
      id: comp.id, name: c.name || '', season: c.season || '', sport: c.sport || '', individual: isIndividual(c), format, formatName: (Brackets.FORMATS.find((f) => f[0] === format) || [])[1] || '',
      started: !!b.started, plannedRounds: Number(c.bracketRounds) || (format ? Brackets.roundsFor(format, entrants.filter((e) => !e.withdrawn).length) : 0),
      entrants, points: opts.points,
      rounds: rounds.map((r) => ({ n: r.n, name: format === 'ko' ? Brackets.roundName(Math.max(1, r.pairings.length)) : `Round ${r.n}`,
        complete: r.pairings.every((p) => p.result), pairings: r.pairings.map((p) => {
          const n = bestOfFor(c, format, r.pairings), sc = matchScore(p);
          return { ...p, game: gameView(p.game), games: (p.games || []).map((g) => ({ result: g.result || '', ply: (g.moves || []).length, status: g.status || '' })),
            resultText: Brackets.RESULT_TEXT[p.result || ''] || '', bestOf: n, need: needOf(n), score: sc, scoreText: n > 1 ? `${Brackets.half(sc.a)}-${Brackets.half(sc.b)}` : '',
            gameNo: (p.games || []).length + 1, white: whiteSide(p) };
        }) })),
      standings: st, pools: format === 'swiss' ? Brackets.pools(entrants, rounds, opts) : [], tree: format === 'ko' ? Brackets.koTree(rounds, b.size) : [],
      byId: Object.fromEntries(Object.entries(byId).map(([k, e]) => [k, { name: e.name, gfxName: e.gfxName, rating: e.rating, title: e.title || '', logo: e.logo || '', image: e.image || '', nationality: e.nationality || '' }])),
    };
  }

  async function save(comp, bracket, user) { return app.save(comp.team, 'competition', comp.id, { ...doc(comp.id).data, bracket }, user ? user.id : ''); }
  const pairingOf = (bracket, round, board) => {
    const r = (bracket.rounds || []).find((x) => x.n === Number(round));
    const p = r && r.pairings.find((x) => x.board === Number(board));
    if (!p) fail(404, 'No such board');
    return p;
  };

  function act(compId, op, body = {}, user) {
    return serial(async () => {
      const comp = doc(compId);
      if (!comp || comp.type !== 'competition') fail(404, 'No such competition');
      const c = comp.data, entrants = entrantsOf(comp), active = entrants.filter((e) => !e.withdrawn);
      const bracket = JSON.parse(JSON.stringify(c.bracket || {}));
      const format = bracket.format || c.bracketFormat || '';
      const opts = { points: pointsOf(c), format };
      const rounds = () => roundsOf({ bracket });
      if (op === 'start') {
        if (!Brackets.FORMATS.some((f) => f[0] === (c.bracketFormat || ''))) fail(400, 'Choose the tournament format first (Swiss, round robin or knockout) and save');
        if (active.length < 2) fail(400, isIndividual(c) ? 'Add at least two players to the competition first' : 'Add at least two teams to the competition first');
        if (bracket.started && (bracket.rounds || []).some((r) => r.pairings.some((p) => p.result && p.result !== 'BYE'))) fail(409, 'Results are in already: reset the tournament first');
        const f = c.bracketFormat, next = { format: f, started: true, at: Date.now(), rounds: [] };
        if (f === 'rr' || f === 'rr2') next.rounds = Brackets.roundRobin(active, { double: f === 'rr2' });
        else if (f === 'ko') { const k = Brackets.knockout(active); next.rounds = [{ n: 1, pairings: k.pairings }]; next.size = k.size; }
        else next.rounds = [Brackets.swissRound(active, [], opts)];
        return save(comp, next, user);
      }
      if (!bracket.started) fail(409, 'Start the tournament first');
      if (op === 'reset') return save(comp, {}, user);
      if (op === 'next') {
        const rs = rounds(), last = rs[rs.length - 1];
        if (last && last.pairings.some((p) => !p.result)) fail(409, `Round ${last.n} is not finished: every board needs a result`);
        if (format === 'ko') { const k = Brackets.koNext(rs); if (!k) fail(409, 'The tournament is over'); bracket.rounds.push(k); }
        else if (format === 'swiss') {
          const planned = Number(c.bracketRounds) || Brackets.roundsFor('swiss', active.length);
          if (rs.length >= planned && !body.extra) fail(409, `All ${planned} rounds are played`);
          bracket.rounds.push(Brackets.swissRound(entrants, rs, opts));
        } else fail(409, 'A round robin has all its rounds from the start');
        return save(comp, bracket, user);
      }
      if (op === 'undoRound') {
        const last = bracket.rounds[bracket.rounds.length - 1];
        if (!last || bracket.rounds.length < 2 || format === 'rr' || format === 'rr2') fail(409, 'There is no later round to take back');
        if (last.pairings.some((p) => (p.result && p.result !== 'BYE') || (p.game && (p.game.moves || []).length))) fail(409, 'That round has results or moves already');
        bracket.rounds.pop();
        return save(comp, bracket, user);
      }
      if (op === 'withdraw') {
        const players = (isIndividual(c) ? c.players : c.teams) || [], key = isIndividual(c) ? 'player' : 'team';
        const next = players.map((r) => (r && r[key] === body.id ? { ...r, withdrawn: !!body.on } : r));
        return app.save(comp.team, 'competition', comp.id, { ...c, [isIndividual(c) ? 'players' : 'teams']: next }, user ? user.id : '');
      }
      const p = pairingOf(bracket, body.round, body.board);
      if (op === 'result') {
        const r = String(body.result || '');
        if (!['', 'A', 'B', 'D', 'AF', 'BF'].includes(r)) fail(400, 'Unknown result');
        if (!p.b) fail(400, 'A bye has no result to set');
        const rd = (bracket.rounds || []).find((x) => x.n === Number(body.round)), n = bestOfFor(c, format, rd.pairings);
        if (n > 1 && body.game) {                              // one game of a longer match: the match follows the score
          if (r === 'AF' || r === 'BF') fail(400, 'A forfeit is for the whole match: set it on the tournament page');
          const g0 = p.game || (p.game = { moves: [], fen: new Chess().fen(), clock: null });
          g0.result = r;
          decide(p, n);
          if (g0.clock) g0.clock = { ...clockNow(g0.clock), running: '', at: Date.now() };
          return save(comp, bracket, user);
        }
        if (format === 'ko' && r === 'D') fail(400, 'A knockout needs a winner: choose who goes through');
        p.result = r;
        if (p.game && p.game.clock) { p.game.clock = { ...clockNow(p.game.clock), running: '', at: Date.now() }; }
        return save(comp, bracket, user);
      }
      if (op === 'swap') {
        if (p.result || (p.game && (p.game.moves || []).length)) fail(409, 'The game has started');
        if (!p.b) fail(400, 'A bye');
        [p.a, p.b] = [p.b, p.a];
        return save(comp, bracket, user);
      }
      if (op === 'fixture') {                                  // team rounds: make this pairing a match
        if (isIndividual(c)) fail(400, 'Chess games are played on the boards here');
        if (p.fixture && doc(p.fixture)) return { fixture: p.fixture };
        const id = newId('fixture_');
        await app.save(comp.team, 'fixture', id, { sport: c.sport || '', competition: comp.id, team1: p.a, team2: p.b, status: 'Upcoming', round: `Round ${body.round}` }, user ? user.id : '');
        p.fixture = id;
        await save(comp, bracket, user);
        return { fixture: id };
      }
      // ---- the chess board
      const g = p.game || (p.game = { moves: [], fen: new Chess().fen(), clock: null });
      const chess = new Chess();
      for (const m of g.moves) chess.move(m, { sloppy: true });
      const rdN = bestOfFor(c, format, ((bracket.rounds || []).find((x) => x.n === Number(body.round)) || {}).pairings);
      const sideOf = (colour) => (colour === 'w' ? whiteSide(p) : whiteSide(p) === 'a' ? 'b' : 'a');
      if (op === 'move') {
        if (p.result || g.result) fail(409, 'The game is over');
        const mover = chess.turn();
        const mv = body.san ? chess.move(String(body.san), { sloppy: true }) : chess.move({ from: String(body.from || ''), to: String(body.to || ''), promotion: body.promotion || 'q' });
        if (!mv) fail(400, 'That move is not allowed');
        g.moves.push(mv.san); g.fen = chess.fen();
        if (g.clock && g.clock.running === mover) {           // a move presses the clock
          const now = Date.now(), cl = clockNow(g.clock, now);
          cl[mover] += Number(g.clock.inc) || 0; cl.running = mover === 'w' ? 'b' : 'w'; cl.at = now; g.clock = cl;
        }
        const end = (res) => { if (rdN > 1) { g.result = res; decide(p, rdN); } else p.result = res; };
        if (chess.in_checkmate()) { end(sideOf(mover) === 'a' ? 'A' : 'B'); g.status = 'checkmate'; if (g.clock) g.clock = { ...clockNow(g.clock), running: '', at: Date.now() }; }
        else if (chess.in_stalemate() || chess.insufficient_material()) { end('D'); g.status = chess.in_stalemate() ? 'stalemate' : 'insufficient material'; if (g.clock) g.clock = { ...clockNow(g.clock), running: '', at: Date.now() }; }
        else g.status = chess.in_check() ? 'check' : '';
        return save(comp, bracket, user);
      }
      if (op === 'undo') {
        if (!g.moves.length) fail(409, 'No moves yet');
        g.moves.pop();
        const re = new Chess(); for (const m of g.moves) re.move(m, { sloppy: true });
        g.fen = re.fen(); g.status = '';
        if (rdN > 1) { if (g.result) { g.result = ''; decide(p, rdN); } }
        else if (body.clearResult && p.result) p.result = '';
        return save(comp, bracket, user);
      }
      if (op === 'nextGame') {                                 // a longer match: the next game, colours swapped, clocks back to the start
        if (rdN < 2) fail(400, 'This match is one game');
        if (!g.result) fail(409, 'This game has no result yet');
        if (p.result) fail(409, 'The match is decided');
        p.games = [...(p.games || []), { result: g.result, moves: g.moves, fen: g.fen, status: g.status || '' }];
        p.game = { moves: [], fen: new Chess().fen(), clock: g.clock ? { w: g.clock.base, b: g.clock.base, base: g.clock.base, inc: g.clock.inc, running: '', at: Date.now() } : null };
        return save(comp, bracket, user);
      }
      if (op === 'gameReset') { if (rdN > 1 && g.result) { g.result = ''; decide(p, rdN); } p.game = { moves: [], fen: new Chess().fen(), clock: g.clock ? { w: g.clock.base, b: g.clock.base, base: g.clock.base, inc: g.clock.inc, running: '', at: Date.now() } : null }; return save(comp, bracket, user); }
      if (op === 'clock') {
        const now = Date.now(), cl = g.clock ? clockNow(g.clock, now) : null;
        const a = String(body.action || '');
        if (a === 'set') {
          const base = Math.max(0, Number(body.minutes) || 0) * 60000, inc = Math.max(0, Number(body.increment) || 0) * 1000;
          g.clock = { w: body.w !== undefined ? Number(body.w) : base, b: body.b !== undefined ? Number(body.b) : base, base, inc, running: '', at: now };
        } else {
          if (!cl) fail(400, 'Set the clock first (minutes + increment)');
          if (a === 'start') { cl.running = chess.turn(); cl.at = now; }
          else if (a === 'pause') { cl.running = ''; cl.at = now; }
          else if (a === 'press') { const side = cl.running || chess.turn(); cl[side] += Number(cl.inc) || 0; cl.running = side === 'w' ? 'b' : 'w'; cl.at = now; }
          else if (a === 'adjust') { const side = body.side === 'b' ? 'b' : 'w'; cl[side] = Math.max(0, cl[side] + (Number(body.ms) || 0)); cl.at = now; }
          else fail(400, 'Unknown clock action');
          g.clock = cl;
        }
        return save(comp, bracket, user);
      }
      fail(400, 'Unknown action');
    }).then((r) => (r && r.fixture ? r : view(compId)));
  }
  // a pairing's match: games, score and colours (for the chess graphics)
  function seriesOf(comp, round, p) {
    const n = bestOfFor(comp.data, (comp.data.bracket || {}).format, round.pairings), sc = matchScore(p);
    return { bestOf: n, need: needOf(n), score: sc, white: whiteSide(p), gameNo: (p.games || []).length + 1, final: round.pairings.length === 1 };
  }
  return { view, act, entrantsOf, isIndividual, seriesOf, CHESS_TITLES };
}
module.exports = { makeTournament, isIndividual, CHESS_TITLES };
