/* Tournament brackets (1.51.0): Swiss, round robin (single / double) and knockout, for any sport – chess first.
 *
 * A tournament is kept on its competition (data.bracket):
 *   { format: 'swiss' | 'rr' | 'rr2' | 'ko', rounds: [{ n, pairings: [{ board, a, b, result }] }] }
 *   a / b      entrant ids (a = White in chess, the home side otherwise; b = '' is a bye)
 *   result     '' (not played yet) | 'A' (a won) | 'B' (b won) | 'D' (draw) | 'AF' / 'BF' (won by forfeit) | 'BYE'
 * Entrants: [{ id, name, rating, seed }] (seed: lower is stronger; else the rating orders them).
 *
 * Brackets.swissRound(entrants, rounds, opts)  → next round's pairings (score groups, no rematches, colours balanced, one bye)
 * Brackets.roundRobin(entrants, { double })    → every round's pairings (Berger tables, colours alternate)
 * Brackets.knockout(entrants)                  → round 1 of a seeded bracket (byes to the top seeds); koNext() makes the
 *                                                 next round from the winners; koTree() lays the whole tree out
 * Brackets.standings(entrants, rounds, opts)   → ranked rows: points, wins/draws/losses, Buchholz, Buchholz cut 1,
 *                                                 Sonneborn-Berger, per-round cells (opponent, colour, result)
 * Brackets.pools(entrants, rounds, opts)       → the score-pool flow: for each round, the groups by score before it
 * Points per result: opts.points = { win: 1, draw: 0.5, loss: 0, bye: 1, forfeit: 1 } (chess); other sports pass their own.
 * UMD: browser (window.Brackets) and Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Brackets = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FORMATS = [['swiss', 'Swiss'], ['rr', 'Round robin'], ['rr2', 'Double round robin'], ['ko', 'Knockout']];
  const CHESS_POINTS = { win: 1, draw: 0.5, loss: 0, bye: 1, forfeit: 1 };
  const pts = (o) => Object.assign({}, CHESS_POINTS, (o && o.points) || {});
  const half = (x) => String(x).replace(/\.5$/, '½').replace(/^0½$/, '½');

  // seeding order: an explicit seed, else the highest rating, else the order given
  function ordered(entrants) {
    return entrants.map((e, i) => ({ ...e, i })).sort((x, y) => (x.seed || 1e9) - (y.seed || 1e9) || (Number(y.rating) || 0) - (Number(x.rating) || 0) || x.i - y.i);
  }

  // what each entrant has done so far: points, opponents, colours, byes
  function history(entrants, rounds, opts) {
    const P = pts(opts), H = {};
    for (const e of entrants) H[e.id] = { id: e.id, points: 0, wins: 0, draws: 0, losses: 0, opps: [], colours: [], byes: 0, games: [], played: 0 };
    for (const r of rounds || []) for (const g of r.pairings || []) {
      const A = H[g.a], B = g.b ? H[g.b] : null;
      if (!A) continue;
      if (!g.b || g.result === 'BYE') { if (g.result || !g.b) { A.points += P.bye; A.byes++; A.games.push({ round: r.n, opp: '', colour: '', res: 'BYE' }); } continue; }
      if (!B) continue;
      A.opps.push(g.b); B.opps.push(g.a); A.colours.push('w'); B.colours.push('b');
      const res = g.result || '';
      const add = (X, mine, forfeit) => {
        if (!res) { X.games.push({ round: r.n, opp: X === A ? g.b : g.a, colour: X === A ? 'w' : 'b', res: '' }); return; }
        X.games.push({ round: r.n, opp: X === A ? g.b : g.a, colour: X === A ? 'w' : 'b', res: mine });
        if (mine === 'W') { X.points += forfeit ? P.forfeit : P.win; X.wins++; } else if (mine === 'D') { X.points += P.draw; X.draws++; } else { X.points += P.loss; X.losses++; }
        if (!forfeit) X.played++;
      };
      if (res === 'A' || res === 'AF') { add(A, 'W', res === 'AF'); add(B, 'L', res === 'AF'); }
      else if (res === 'B' || res === 'BF') { add(A, 'L', res === 'BF'); add(B, 'W', res === 'BF'); }
      else if (res === 'D') { add(A, 'D'); add(B, 'D'); }
      else { add(A, ''); add(B, ''); }
    }
    return H;
  }

  // ---- Swiss: the next round
  // Players are sorted by points, then seed. Each is paired, top down, with the best opponent left: same score group
  // first, then the one half a group down (1 v 5, 2 v 6 … in an 8-player group), never a second time, and only when
  // their colours allow it (no one gets the same colour three times in a row or 3 more of one colour). Search with
  // backtracking; if nothing fits, the colour rule is dropped, then (last resort) a rematch is allowed.
  function colourDue(h) {
    const c = h.colours, diff = c.filter((x) => x === 'w').length - c.filter((x) => x === 'b').length;
    const last2 = c.slice(-2).join('');
    if (last2 === 'ww' || diff >= 2) return { want: 'b', strong: true };
    if (last2 === 'bb' || diff <= -2) return { want: 'w', strong: true };
    if (diff > 0) return { want: 'b', strong: false };
    if (diff < 0) return { want: 'w', strong: false };
    const last = c[c.length - 1];
    return { want: last === 'w' ? 'b' : last === 'b' ? 'w' : '', strong: false };
  }
  function swissRound(entrants, rounds, opts = {}) {
    const H = history(entrants, rounds, opts), n = (rounds || []).length + 1;
    const seedRank = new Map(ordered(entrants).map((e, i) => [e.id, i]));
    const active = entrants.filter((e) => !e.withdrawn);
    let list = active.map((e) => e.id).sort((x, y) => H[y].points - H[x].points || seedRank.get(x) - seedRank.get(y));
    const pairings = [];
    // the bye: the lowest ranked player who has not had one (an odd number of players)
    let bye = '';
    if (list.length % 2) {
      for (let i = list.length - 1; i >= 0; i--) if (!H[list[i]].byes) { bye = list[i]; break; }
      if (!bye) bye = list[list.length - 1];
      list = list.filter((x) => x !== bye);
    }
    const met = (x, y) => H[x].opps.includes(y);
    const colourOk = (x, y) => { const a = colourDue(H[x]), b = colourDue(H[y]); return !(a.strong && b.strong && a.want === b.want); };
    const groupOf = (x) => H[x].points;
    let steps = 0;
    const tryPair = (rest, allowColour, allowRematch) => {
      if (!rest.length) return [];
      if (++steps > 200000) return null;
      const p = rest[0], others = rest.slice(1);
      const g = others.filter((x) => groupOf(x) === groupOf(p)), ideal = Math.floor((g.length + 1) / 2) - 1;
      const cand = others.map((x, i) => ({ x, i })).sort((u, v) => {
        const su = groupOf(u.x) === groupOf(p) ? 0 : 1, sv = groupOf(v.x) === groupOf(p) ? 0 : 1;
        if (su !== sv) return su - sv;
        if (!su) { const gu = g.indexOf(u.x), gv = g.indexOf(v.x); return Math.abs(gu - ideal) - Math.abs(gv - ideal) || gv - gu; }
        return Math.abs(groupOf(p) - groupOf(u.x)) - Math.abs(groupOf(p) - groupOf(v.x)) || u.i - v.i;
      });
      for (const { x } of cand) {
        if (!allowRematch && met(p, x)) continue;
        if (!allowColour && !colourOk(p, x)) continue;
        const sub = tryPair(others.filter((y) => y !== x), allowColour, allowRematch);
        if (sub) return [[p, x], ...sub];
      }
      return null;
    };
    const pairs = tryPair(list, false, false) || (steps = 0, tryPair(list, true, false)) || (steps = 0, tryPair(list, true, true)) || [];
    // colours: the stronger wish wins; equal wishes – the higher ranked player gets theirs; round 1 alternates by board
    pairs.forEach(([x, y], i) => {
      const a = colourDue(H[x]), b = colourDue(H[y]);
      let white = x;
      if (n === 1 || (!a.want && !b.want)) white = i % 2 === 0 ? x : y;
      else if (a.want === b.want) white = (a.strong && !b.strong) ? (a.want === 'w' ? x : y) : (b.strong && !a.strong) ? (b.want === 'w' ? y : x) : (a.want === 'w' ? x : y);
      else white = a.want === 'w' || b.want === 'b' ? x : y;
      pairings.push({ board: i + 1, a: white, b: white === x ? y : x, result: '' });
    });
    if (bye) pairings.push({ board: pairings.length + 1, a: bye, b: '', result: 'BYE' });
    return { n, pairings };
  }

  // ---- round robin (Berger tables): with an odd number one entrant sits out each round (a bye)
  function roundRobin(entrants, { double } = {}) {
    const ids = ordered(entrants).map((e) => e.id);
    if (ids.length % 2) ids.push('');
    const m = ids.length, k = m - 1, rounds = [];
    for (let r = 0; r < k; r++) {
      const raw = [];
      // the last player is fixed and meets player r, changing colour every round; the rest pair r+i with r-i
      raw.push(r % 2 ? [ids[k], ids[r]] : [ids[r], ids[k]]);
      for (let i = 1; i < m / 2; i++) raw.push([ids[(r + i) % k], ids[(r - i + k) % k]]);
      const pairings = [];
      for (let [a, b] of raw) { if (!a) [a, b] = [b, a]; pairings.push(b ? { board: 0, a, b, result: '' } : { board: 0, a, b: '', result: 'BYE' }); }
      const games = pairings.filter((p) => p.b), byes = pairings.filter((p) => !p.b);
      [...games, ...byes].forEach((p, i) => { p.board = i + 1; });
      rounds.push({ n: r + 1, pairings: [...games, ...byes] });
    }
    if (double) {
      const second = rounds.map((r) => ({ n: r.n + rounds.length, pairings: r.pairings.map((p) => (p.b ? { ...p, a: p.b, b: p.a, result: '' } : { ...p })) }));
      return rounds.concat(second);
    }
    return rounds;
  }

  // ---- knockout: a seeded bracket (1 v 16, 8 v 9 … so the top two can only meet in the final), byes for the top seeds
  function seedOrder(size) {
    let order = [1];
    while (order.length < size) { const next = order.length * 2 + 1; order = order.flatMap((s) => [s, next - s]); }
    return order;
  }
  function knockout(entrants) {
    const ids = ordered(entrants).map((e) => e.id);
    let size = 2; while (size < ids.length) size *= 2;
    const slots = seedOrder(size).map((s) => ids[s - 1] || '');
    const pairings = [];
    for (let i = 0; i < size; i += 2) {
      const a = slots[i], b = slots[i + 1];
      if (!a && !b) continue;
      pairings.push(a && b ? { board: i / 2 + 1, a, b, result: '' } : { board: i / 2 + 1, a: a || b, b: '', result: 'BYE' });
    }
    return { n: 1, pairings, size };
  }
  const winnerOf = (p) => (!p.b || p.result === 'BYE' ? p.a : p.result === 'A' || p.result === 'AF' ? p.a : p.result === 'B' || p.result === 'BF' ? p.b : '');
  // the next knockout round, once every match of the last one has a winner (a draw needs a winner: A or B)
  function koNext(rounds) {
    const last = rounds[rounds.length - 1];
    if (!last) return null;
    const w = last.pairings.slice().sort((x, y) => x.board - y.board).map(winnerOf);
    if (w.length < 2 || w.some((x) => !x)) return null;
    const pairings = [];
    for (let i = 0; i < w.length; i += 2) pairings.push({ board: i / 2 + 1, a: w[i], b: w[i + 1] || '', result: w[i + 1] ? '' : 'BYE' });
    return { n: last.n + 1, pairings };
  }
  // the whole tree for the bracket graphic: columns of matches, later rounds as "Winner of …" until known
  function koTree(rounds, firstSize) {
    const r1 = rounds[0];
    if (!r1) return [];
    const size = firstSize || Math.max(2, 2 ** Math.ceil(Math.log2(Math.max(2, r1.pairings.length * 2))));
    const cols = [];
    let matches = size / 2;
    for (let r = 0; matches >= 1; r++, matches /= 2) {
      const have = (rounds[r] && rounds[r].pairings) || [];
      const col = [];
      for (let i = 0; i < matches; i++) {
        const p = have.find((x) => x.board === i + 1) || null;
        col.push(p ? { ...p, winner: winnerOf(p) } : { board: i + 1, a: '', b: '', result: '', winner: '', from: r ? [i * 2 + 1, i * 2 + 2] : null });
      }
      cols.push({ round: r + 1, name: roundName(matches), matches: col });
    }
    return cols;
  }
  function roundName(matches) { return matches === 1 ? 'Final' : matches === 2 ? 'Semi-finals' : matches === 4 ? 'Quarter-finals' : `Round of ${matches * 2}`; }

  // ---- standings with tiebreaks
  const TIEBREAKS = { bh1: 'Buchholz cut 1', bh: 'Buchholz', sb: 'Sonneborn-Berger', wins: 'Wins', rating: 'Rating' };
  function standings(entrants, rounds, opts = {}) {
    const H = history(entrants, rounds, opts), byId = new Map(entrants.map((e) => [e.id, e]));
    const P = pts(opts);
    const rows = entrants.map((e) => {
      const h = H[e.id];
      const oppPts = h.opps.map((o) => (H[o] ? H[o].points : 0));
      const bh = oppPts.reduce((a, x) => a + x, 0);
      const bh1 = oppPts.length > 1 ? bh - Math.min(...oppPts) : bh;
      let sb = 0;
      for (const g of h.games) { if (!g.opp || !H[g.opp]) continue; if (g.res === 'W') sb += H[g.opp].points; else if (g.res === 'D') sb += H[g.opp].points * (P.draw / (P.win || 1)); }
      return { id: e.id, name: e.name || '', rating: Number(e.rating) || 0, points: h.points, wins: h.wins, draws: h.draws, losses: h.losses, byes: h.byes, played: h.played,
        bh, bh1, sb: Math.round(sb * 100) / 100, games: h.games, withdrawn: !!e.withdrawn };
    });
    const order = opts.tiebreaks || ((opts.format === 'rr' || opts.format === 'rr2') ? ['sb', 'wins', 'rating'] : ['bh1', 'bh', 'sb', 'wins', 'rating']);
    rows.sort((x, y) => {
      if (y.points !== x.points) return y.points - x.points;
      for (const t of order) if (y[t] !== x[t]) return (y[t] || 0) - (x[t] || 0);
      return x.name.localeCompare(y.name);
    });
    let rank = 0, prev = null;
    rows.forEach((r, i) => { const key = [r.points, ...order.map((t) => r[t])].join('|'); if (key !== prev) rank = i + 1; prev = key; r.rank = rank; r.pointsText = half(r.points); });
    // the crosstable cells: per round "opponent rank, colour, result" as chess crosstables print them (e.g. 5w1)
    const rankOf = new Map(rows.map((r) => [r.id, r.rank]));
    const nR = (rounds || []).length;
    for (const r of rows) {
      r.cells = [];
      for (let k = 1; k <= nR; k++) {
        const g = r.games.find((x) => x.round === (rounds[k - 1] && rounds[k - 1].n)) || null;
        if (!g) { r.cells.push({ text: '', res: '' }); continue; }
        if (g.res === 'BYE') { r.cells.push({ text: 'bye', res: 'BYE', points: P.bye }); continue; }
        const resText = g.res === 'W' ? '1' : g.res === 'D' ? '½' : g.res === 'L' ? '0' : '';
        r.cells.push({ text: `${rankOf.get(g.opp) || '?'}${g.colour}${resText}`, opp: g.opp, oppName: (byId.get(g.opp) || {}).name || '', oppRank: rankOf.get(g.opp) || 0, colour: g.colour, res: g.res, result: resText });
      }
    }
    return { rows, tiebreaks: order, labels: order.map((t) => TIEBREAKS[t] || t) };
  }

  // ---- the score-pool flow: before each round, who was on which score, and the pairings inside each pool
  function pools(entrants, rounds, opts = {}) {
    const out = [];
    for (let k = 0; k < (rounds || []).length; k++) {
      const H = history(entrants, rounds.slice(0, k), opts), r = rounds[k];
      const groups = new Map();
      for (const e of entrants) { const s = H[e.id].points; if (!groups.has(s)) groups.set(s, { score: s, label: half(s), record: '', ids: [], pairings: [] }); groups.get(s).ids.push(e.id); }
      for (const g of groups.values()) { const any = H[g.ids[0]]; g.record = `${any.wins}-${any.losses}${any.draws ? '-' + any.draws : ''}`; }
      for (const p of r.pairings || []) { const s = H[p.a] ? H[p.a].points : 0; const g = groups.get(s); if (g) g.pairings.push(p); }
      out.push({ round: r.n, groups: [...groups.values()].sort((x, y) => y.score - x.score) });
    }
    return out;
  }

  // a result in words for a pairing, the chess way
  const RESULT_TEXT = { A: '1-0', B: '0-1', D: '½-½', AF: '+/-', BF: '-/+', BYE: 'bye', '': '' };
  const roundsFor = (format, count) => (format === 'swiss' ? Math.max(1, Math.ceil(Math.log2(Math.max(2, count))) + 1) : format === 'ko' ? Math.ceil(Math.log2(Math.max(2, count))) : format === 'rr2' ? 2 * (count - (count % 2 ? 0 : 1)) : count - (count % 2 ? 0 : 1));
  return { FORMATS, CHESS_POINTS, TIEBREAKS, RESULT_TEXT, ordered, history, swissRound, roundRobin, knockout, koNext, koTree, roundName, standings, pools, winnerOf, roundsFor, half, seedOrder };
});
