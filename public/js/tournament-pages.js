/* Tournaments (1.51.0): #/tournament/<competition> runs a Swiss, round robin or knockout on a competition – start it,
 * pair the next round, type results, see the standings with the crosstable, the score pools and the knockout bracket,
 * and choose what the Tournament graphics show. #/chess/<competition>/<round>/<board> is a live chess board: click a
 * piece and where it goes, the clocks (space presses the clock), the result.
 * Everything goes through /api/tournament/<id>/<op> (lib/tournament.js); the server checks every move. */
'use strict';
(() => {
  const B = window.Brackets, CP = window.ChessPieces;
  const call = (id, op, body) => api('POST', `/api/tournament/${encodeURIComponent(id)}/${op}`, body || {});
  const load = (id) => api('GET', `/api/tournament/${encodeURIComponent(id)}`);
  const RESULTS = [['', '–'], ['A', '1-0'], ['D', '½-½'], ['B', '0-1'], ['AF', '+/- (forfeit)'], ['BF', '-/+ (forfeit)']];
  const KO_RESULTS = [['', '–'], ['A', 'First goes through'], ['B', 'Second goes through'], ['AF', 'First (forfeit)'], ['BF', 'Second (forfeit)']];
  const clockText = (ms) => { ms = Math.max(0, ms || 0); const t = ms < 10000 ? Math.ceil(ms / 100) / 10 : Math.ceil(ms / 1000); if (ms < 10000) return t.toFixed(1); const hh = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const clockLeft = (cl, side) => (cl ? Math.max(0, (Number(cl[side]) || 0) - (cl.running === side ? App.now() - (cl.at || App.now()) : 0)) : 0);
  const nm = (v, id) => (id && v.byId[id] ? v.byId[id].name : id ? '?' : 'bye');
  const who = (v, id, o = {}) => {
    if (!id) return h('span', { class: 'dim' }, 'bye');
    const e = v.byId[id] || {};
    return h('span', { class: 'tn-who' }, e.logo ? h('img', { src: App.img(e.logo) || e.logo, alt: '' }) : null, e.title ? h('b', { class: 'tn-title' }, e.title) : null,
      h('span', {}, e.name || '?'), e.rating && !o.noRating ? h('span', { class: 'dim small num' }, ' ' + e.rating) : null);
  };
  const canRun = () => App.can('score');
  const raw = (tag, attrs, html) => { const e = h(tag, attrs); e.innerHTML = html; return e; };
  const onAirHere = (id) => App.machine && App.machine.onAirTournament && App.machine.onAirTournament.competition === id ? App.machine.onAirTournament : null;
  const canAir = () => !!(App.gfx || (App.machine && App.machine.outputKey)) && App.can('score');
  function setAir(id, round, board) {
    return App.gfxDo('setTournament', { competition: id, round, board }).then(() => { App.machine.onAirTournament = id ? { competition: id, round, board } : null; toast(id ? 'Tournament graphics: round ' + round + (board ? ', board ' + board : '') : 'Tournament off air'); }).catch(oops);
  }

  // ---- the competition page: a card that opens the tournament
  App.tournamentCard = (doc) => {
    const c = doc.data || {}, b = c.bracket || {};
    if (!c.bracketFormat && !b.started) return null;
    const fmt = (B.FORMATS.find((f) => f[0] === (b.format || c.bracketFormat)) || [])[1] || '';
    const n = (/chess/i.test(c.sport || '') ? c.players : c.teams || []) || [];
    return h('div', { class: 'card' }, h('div', { class: 'spread' },
      h('div', {}, h('h2', { style: { marginBottom: '4px' } }, 'Tournament'), h('div', { class: 'dim' }, [fmt, `${n.filter((r) => r && (r.player || r.team)).length} ${/chess/i.test(c.sport || '') ? 'players' : 'teams'}`, b.started ? `${(b.rounds || []).length} round${(b.rounds || []).length === 1 ? '' : 's'} paired` : 'not started'].filter(Boolean).join(' · '))),
      h('a', { class: 'btn primary', href: '#/tournament/' + doc.id }, b.started ? 'Open tournament' : 'Start the tournament')));
  };

  // ---- #/tournament/<id>
  App.pages.tournament = (id) => {
    const el = h('div', {});
    let v = null, view = 'rounds', roundN = 0, busy = false;
    const go = (op, body, msg) => { if (busy) return Promise.resolve(); busy = true; return call(id, op, body).then((r) => { if (r && r.id) { v = r; paint(); } if (msg) toast(msg); return r; }).catch(oops).finally(() => { busy = false; }); };
    function refresh() { return load(id).then((r) => { v = r; paint(); }).catch((e) => { el.replaceChildren(h('div', { class: 'card' }, e.message)); }); }
    function paint() {
      if (!v) return;
      const air = onAirHere(id), last = v.rounds[v.rounds.length - 1];
      if (!roundN || !v.rounds.some((r) => r.n === roundN)) roundN = last ? last.n : 0;
      const r = v.rounds.find((x) => x.n === roundN);
      const head = h('div', { class: 'card' },
        h('div', { class: 'spread' },
          h('div', {}, h('h1', { style: { margin: '0 0 4px' } }, v.name || 'Tournament'),
            h('div', { class: 'dim' }, [v.formatName || 'No format yet', v.sport, `${v.entrants.filter((e) => !e.withdrawn).length} ${v.individual ? 'players' : 'teams'}`, v.started ? `round ${v.rounds.length}${v.format === 'swiss' ? ' of ' + v.plannedRounds : v.format === 'ko' ? '' : ' of ' + v.rounds.length}` : 'not started'].filter(Boolean).join(' · '))),
          h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/edit/competition/' + id }, 'Competition'),
            canAir() ? (air ? [h('a', { class: 'btn', href: '/live/control.html', title: 'Graphics control → Tournament' }, 'Graphics control ↗'), h('button', { class: 'ghost', onclick: () => setAir('', 0, 0).then(paint) }, 'Take off air')]
              : h('button', { title: 'The Tournament graphics (pairings, standings, score pools, bracket, chess board and clocks) show this tournament', onclick: () => setAir(id, roundN, 1).then(paint) }, 'Put on air')) : null)),
        !v.started ? startBox() : canRun() ? h('div', { class: 'row', style: { marginTop: '12px' } },
          v.format === 'swiss' || v.format === 'ko' ? h('button', { class: last && last.complete ? 'primary' : '', disabled: !last || !last.complete, title: last && !last.complete ? 'Every board of the last round needs a result first' : '', onclick: () => go('next', {}, 'Next round paired').then(() => { roundN = 0; paint(); }) }, v.format === 'ko' ? 'Make the next round' : 'Pair the next round') : null,
          v.format === 'swiss' && v.rounds.length >= v.plannedRounds && last && last.complete ? h('button', { class: 'ghost', onclick: () => go('next', { extra: true }, 'Extra round paired') }, 'Pair an extra round') : null,
          (v.format === 'swiss' || v.format === 'ko') && v.rounds.length > 1 ? h('button', { class: 'ghost', title: 'Only while it has no results or moves', onclick: () => go('undoRound', {}, 'Round taken back').then(() => { roundN = 0; paint(); }) }, 'Take back the last round') : null,
          h('span', { style: { flex: 1 } }),
          h('button', { class: 'ghost danger', onclick: async () => { if (await confirmBox('Start the tournament again? Every round, result and game is thrown away.', 'Reset')) go('reset', {}, 'Tournament reset').then(refresh); } }, 'Reset')) : null);
      if (!v.started) { el.replaceChildren(head, entrantsCard()); return; }
      const tabs = h('div', { class: 'tabs', role: 'tablist' }, [['rounds', 'Rounds'], ['standings', 'Standings'], v.format === 'swiss' ? ['pools', 'Score pools'] : null, v.format === 'ko' ? ['bracket', 'Bracket'] : null, ['players', v.individual ? 'Players' : 'Teams']].filter(Boolean)
        .map(([k, l]) => h('button', { class: view === k ? 'on' : '', role: 'tab', 'aria-selected': String(view === k), onclick: () => { view = k; paint(); } }, l)));
      const body = view === 'standings' ? standingsCard() : view === 'pools' ? poolsCard() : view === 'bracket' ? bracketCard() : view === 'players' ? entrantsCard() : roundCard(r, air);
      el.replaceChildren(head, tabs, body);
    }
    function startBox() {
      const ready = v.format && v.entrants.filter((e) => !e.withdrawn).length >= 2;
      return h('div', { style: { marginTop: '12px' } },
        !v.format ? h('p', { class: 'pill warn' }, 'Choose the Tournament format on the competition first (Tournament tab) and save.') : null,
        h('p', { class: 'dim small' }, v.format === 'swiss' ? `Swiss: ${v.plannedRounds} rounds (change it on the competition). Players with the same score meet, nobody meets the same player twice, colours stay balanced. The lowest player without one gets the bye.`
          : v.format === 'ko' ? 'Knockout: seeded (seed, else rating, else the order on the competition), top seeds get the byes when the number is not a power of two.'
            : v.format ? 'Round robin: everyone plays everyone; all rounds are paired at the start (Berger tables).' : ''),
        canRun() ? h('button', { class: 'primary', disabled: !ready, onclick: () => go('start', {}, 'Tournament started').then(() => { roundN = 0; view = 'rounds'; paint(); }) }, 'Start the tournament') : null);
    }
    function entrantsCard() {
      const list = v.entrants.slice().sort((a, b) => (a.seed || 999) - (b.seed || 999) || b.rating - a.rating || a.order - b.order);
      return h('div', { class: 'card' }, h('h2', {}, v.individual ? 'Players' : 'Teams'),
        list.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' },
          h('thead', {}, h('tr', {}, ['Seed', 'Name', v.individual ? 'Rating' : '', ''].map((x) => h('th', {}, x)))),
          h('tbody', {}, list.map((e) => h('tr', { style: e.withdrawn ? { opacity: 0.55 } : {} }, h('td', { class: 'num' }, e.seed || ''), h('td', {}, who(v, e.id, { noRating: true }), e.withdrawn ? h('span', { class: 'pill warn', style: { marginLeft: '8px' } }, 'withdrawn') : null),
            h('td', { class: 'num' }, v.individual ? e.rating || '' : ''),
            h('td', { class: 'r' }, v.started && canRun() ? h('button', { class: 'sm ghost', title: e.withdrawn ? 'Paired again from the next round' : 'Not paired from the next round; games played still count', onclick: () => go('withdraw', { id: e.id, on: !e.withdrawn }).then(refresh) }, e.withdrawn ? 'Back in' : 'Withdraw') : null))))))
          : h('p', { class: 'dim' }, `Add ${v.individual ? 'players' : 'teams'} on the competition (${v.individual ? 'Players' : 'Teams'}), with a seed or rating if you have one.`));
    }
    function roundCard(r, air) {
      if (!r) return h('div', { class: 'card' }, 'No rounds yet.');
      const opts = v.format === 'ko' ? KO_RESULTS : RESULTS;
      const pick = h('select', { 'aria-label': 'Round', onchange: (e) => { roundN = Number(e.target.value); paint(); } }, v.rounds.map((x) => h('option', { value: x.n, selected: x.n === r.n }, x.name + (x.complete ? ' ✓' : ''))));
      const airRound = air && Number(air.round) === r.n;
      return h('div', { class: 'card' },
        h('div', { class: 'spread' }, h('div', { class: 'row' }, pick, h('span', { class: 'dim' }, `${r.pairings.filter((p) => p.result).length} of ${r.pairings.length} results in`)),
          canAir() && air ? h('button', { class: airRound ? 'primary' : '', onclick: () => setAir(id, r.n, (air && air.board) || 1).then(paint) }, airRound ? 'This round is on air' : 'Graphics: this round') : null),
        h('div', { class: 'tablewrap' }, h('table', { class: 't tn-pairs' },
          h('thead', {}, h('tr', {}, ['Bd', v.individual ? 'White' : 'Home', 'Result', v.individual ? 'Black' : 'Away', ''].map((x, i) => h('th', { class: i === 2 ? 'c' : '' }, x)))),
          h('tbody', {}, r.pairings.map((p) => {
            const g = p.game, onAir = air && Number(air.round) === r.n && Number(air.board) === p.board;
            const res = !p.b ? h('span', { class: 'pill' }, 'bye') : canRun() && !p.fixture ? h('select', { 'aria-label': `Result, board ${p.board}`, onchange: (e) => go('result', { round: r.n, board: p.board, result: e.target.value }) }, opts.map(([k, l]) => h('option', { value: k, selected: (p.result || '') === k }, l)))
              : h('b', {}, p.resultText || (p.fixture ? 'match' : '–'));
            return h('tr', { class: onAir ? 'tn-air' : '' }, h('td', { class: 'num' }, p.board), h('td', {}, who(v, p.a)), h('td', { class: 'c' }, res, p.bestOf > 1 ? h('div', { class: 'small' }, `best of ${p.bestOf} · ${p.scoreText}${p.result ? '' : ' · game ' + p.gameNo}`) : null, g && g.ply && !p.result ? h('div', { class: 'small dim' }, `move ${Math.ceil(g.ply / 2)}`) : null), h('td', {}, who(v, p.b)),
              h('td', { class: 'r nowrap' },
                v.individual && p.b ? h('a', { class: 'btn sm' + (g && g.ply && !p.result ? ' primary' : ''), href: `#/chess/${id}/${r.n}/${p.board}` }, 'Board') : null,
                !v.individual && p.b ? (p.fixture ? h('a', { class: 'btn sm', href: '#/edit/fixture/' + p.fixture }, 'Match') : canRun() ? h('button', { class: 'sm', title: 'Make this pairing a match to score it; its final score then counts here', onclick: () => call(id, 'fixture', { round: r.n, board: p.board }).then((x) => { location.hash = '#/edit/fixture/' + x.fixture; }).catch(oops) }, 'Make match') : null) : null,
                canRun() && p.b && !p.result && !(g && g.ply) ? h('button', { class: 'sm ghost', title: v.individual ? 'Swap colours' : 'Swap home and away', onclick: () => go('swap', { round: r.n, board: p.board }) }, '⇄') : null,
                canAir() && air && p.b ? h('button', { class: 'sm' + (onAir ? ' primary' : ' ghost'), title: 'The chess graphics show this board', onclick: () => setAir(id, r.n, p.board).then(paint) }, onAir ? 'On air' : 'Air')
                  : null));
          })))));
    }
    function standingsCard() {
      const st = v.standings, R = v.rounds.length, tb = st.tiebreaks.filter((t) => t !== 'rating');
      return h('div', { class: 'card' }, h('div', { class: 'tablewrap' }, h('table', { class: 't tn-cross' },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, v.individual ? 'Player' : 'Team'), v.individual ? h('th', { class: 'r' }, 'Rtg') : null, h('th', { class: 'r' }, 'Pts'),
          Array.from({ length: R }, (_, i) => h('th', { class: 'c' }, 'R' + (i + 1))), tb.map((t) => h('th', { class: 'r', title: B.TIEBREAKS[t] }, { bh1: 'BH-1', bh: 'BH', sb: 'SB', wins: 'W' }[t] || t)), h('th', { class: 'r' }, 'W-D-L'))),
        h('tbody', {}, st.rows.map((x) => h('tr', { style: x.withdrawn ? { opacity: 0.55 } : {} }, h('td', { class: 'num' }, x.rank), h('td', {}, who(v, x.id, { noRating: true })), v.individual ? h('td', { class: 'r num' }, x.rating || '') : null, h('td', { class: 'r num' }, h('b', {}, x.pointsText)),
          x.cells.map((c) => h('td', { class: 'c num tn-c ' + (c.res || ''), title: c.oppName ? `${c.oppName} (${c.colour === 'w' ? 'white' : c.colour === 'b' ? 'black' : ''}) ${c.result}` : '' }, c.text)),
          tb.map((t) => h('td', { class: 'r num' }, t === 'wins' ? x.wins : B.half(x[t]))), h('td', { class: 'r num' }, `${x.wins}-${x.draws}-${x.losses}`)))))),
      h('p', { class: 'dim small', style: { marginBottom: 0 } }, `Ties are broken by ${st.labels.join(', ')}. A cell reads opponent's place, colour (w / b) and result: 5w1 = beat number 5 with white.`));
    }
    function poolsCard() {
      const cols = v.pools.map((x) => ({ label: 'Round ' + x.round, groups: x.groups }));
      return h('div', { class: 'card' }, h('div', { class: 'tn-pools' }, cols.map((c) => h('div', { class: 'tn-pcol' }, h('div', { class: 'dim small' }, c.label),
        c.groups.map((g) => h('div', { class: 'tn-pool' }, h('b', {}, g.label), h('span', {}, `${g.ids.length} ${v.individual ? (g.ids.length === 1 ? 'player' : 'players') : g.ids.length === 1 ? 'team' : 'teams'}`),
          h('div', { class: 'small dim' }, g.ids.map((x) => nm(v, x)).join(', '))))))),
      h('p', { class: 'dim small', style: { marginBottom: 0 } }, 'Who was on each score when the round was paired. Swiss pairs inside a score group first.'));
    }
    function bracketCard() {
      return h('div', { class: 'card' }, h('div', { class: 'tn-bracket' }, v.tree.map((col) => h('div', { class: 'tn-bcol' }, h('div', { class: 'dim small' }, col.name),
        col.matches.map((m) => h('div', { class: 'tn-m' }, ['a', 'b'].map((s) => h('div', { class: 'tn-ms' + (m.winner ? (m.winner === m[s] ? ' w' : ' l') : '') }, m[s] ? nm(v, m[s]) : m.from ? 'TBC' : m[s === 'a' ? 'b' : 'a'] ? 'bye' : 'TBC'))))))));
    }
    refresh();
    return { el, keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc' && (m.doc.id === id || m.doc.type === 'player' || m.doc.type === 'fixture')) refresh(); }, 300) };
  };

  // ---- #/chess/<comp>/<round>/<board>: the live board
  App.pages.chess = (id, round, board) => {
    round = Number(round) || 1; board = Number(board) || 1;
    const el = h('div', { class: 'tn-chess' });
    let v = null, sel = '', flip = false, busy = false, timer = null, pending = null;
    const pairing = () => { const r = v && v.rounds.find((x) => x.n === round); return r ? r.pairings.find((p) => p.board === board) : null; };
    const go = (op, body) => { if (busy) return Promise.resolve(); busy = true; return call(id, op, Object.assign({ round, board }, body || {})).then((r) => { v = r; pending = null; paint(); }).catch((e) => { pending = null; oops(e); paint(); }).finally(() => { busy = false; }); };
    function refresh() { return load(id).then((r) => { v = r; if (!busy) paint(); }).catch((e) => el.replaceChildren(h('div', { class: 'card' }, e.message))); }
    function game() {
      const p = pairing(), g = (p && p.game) || {}, c = new Chess();
      for (const m of g.moves || []) c.move(m, { sloppy: true });
      if (pending) c.move(pending, { sloppy: true });
      return { p, g, c };
    }
    function move(from, to) {
      const { p, c } = game();
      if (!p || p.result || (p.game && p.game.result) || busy) return;
      const piece = c.get(from);
      if (piece && piece.type === 'p' && (to[1] === '8' || to[1] === '1')) {
        const legal = c.moves({ square: from, verbose: true }).some((m) => m.to === to);
        if (!legal) return;
        UI.modal({ title: 'Promote to', body: h('div', { class: 'row' }, ['q', 'r', 'b', 'n'].map((k) => { const b = raw('button', { class: 'tn-promo', 'aria-label': { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[k] }, CP.svg(piece.color + k, 'width="56" height="56"')); b.onclick = () => { const veil = b.closest('.veil'); if (veil) veil.remove(); send(from, to, k); }; return b; })), actions: [{ label: 'Cancel' }] });
        return;
      }
      send(from, to);
    }
    function send(from, to, promotion) {
      const { c } = game(), mv = c.move({ from, to, promotion: promotion || 'q' });
      if (!mv) { sel = ''; paint(); return; }
      pending = mv.san; sel = '';
      paint();
      go('move', { from, to, promotion: promotion || 'q' });
    }
    function paint() {
      if (!v) return;
      const p = pairing();
      if (!p) { el.replaceChildren(h('div', { class: 'card' }, 'No such board. ', h('a', { href: '#/tournament/' + id }, 'Back to the tournament'))); return; }
      const { g, c } = game(), r = v.rounds.find((x) => x.n === round), boards = r.pairings.filter((x) => x.b);
      const hist = c.history({ verbose: true }), last = hist[hist.length - 1];
      const multi = p.bestOf > 1, wA = p.white !== 'b', gres = multi ? (g.result || '') : (p.result || '');
      const over = !!gres;
      // results in colours: 1-0 = white won, whoever white is in this game
      const toColour = (r) => (r === 'D' ? 'D' : !r ? '' : ((r === 'A' || r === 'AF') === wA ? 'W' : 'L'));
      const colourText = { W: '1-0', D: '½-½', L: '0-1', '': '' };
      const run = canRun() && !p.result && !(multi && g.result);
      const legal = sel ? c.moves({ square: sel, verbose: true }).map((m) => m.to) : [];
      const files = 'abcdefgh';
      // the board: the picture, with a button on every square
      const squares = [];
      for (let rr = 0; rr < 8; rr++) for (let ff = 0; ff < 8; ff++) {
        const fr = flip ? 7 - rr : rr, fi = flip ? 7 - ff : ff, sq = files[fi] + (8 - fr), pc = c.get(sq);
        squares.push(h('button', { class: 'tn-sq' + (sel === sq ? ' sel' : '') + (legal.includes(sq) ? (pc ? ' cap' : ' to') : ''), style: { left: ff * 12.5 + '%', top: rr * 12.5 + '%' }, 'aria-label': sq + (pc ? ' ' + (pc.color === 'w' ? 'white ' : 'black ') + { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[pc.type] : ''),
          disabled: !run, onclick: () => { if (sel && legal.includes(sq)) move(sel, sq); else if (pc && pc.color === c.turn()) { sel = sel === sq ? '' : sq; paint(); } else { sel = ''; paint(); } } }));
      }
      const boardEl = h('div', { class: 'tn-board' }, raw('div', {}, CP.board(c.fen(), { from: last && last.from, to: last && last.to, flip, check: c.in_check(), turn: c.turn() })), ...squares);
      const cl = g.clock;
      const side = (s) => {
        const pid = (s === 'w') === wA ? p.a : p.b, e = v.byId[pid] || {}, running = cl && cl.running === s && !over, left = clockLeft(cl, s);
        return h('div', { class: 'tn-side' + (c.turn() === s && !over ? ' turn' : '') },
          raw('span', { class: 'tn-pc' }, CP.svg(s + 'k', 'width="34" height="34"', true)),
          h('div', { class: 'tn-nm' }, h('div', {}, e.title ? h('b', { class: 'tn-title' }, e.title) : null, e.name || '?'), h('div', { class: 'dim small' }, [s === 'w' ? 'White' : 'Black', e.rating].filter(Boolean).join(' · '))),
          cl ? h('div', { class: 'tn-clock num' + (running ? ' run' : '') + (left < 60000 ? ' low' : ''), 'data-side': s }, clockText(left)) : null,
          cl && canRun() ? h('div', { class: 'tn-adj' }, h('button', { class: 'sm ghost', 'aria-label': `Take 10 seconds off ${s === 'w' ? 'white' : 'black'}`, onclick: () => go('clock', { action: 'adjust', side: s, ms: -10000 }) }, '−10s'), h('button', { class: 'sm ghost', 'aria-label': `Give ${s === 'w' ? 'white' : 'black'} 10 seconds`, onclick: () => go('clock', { action: 'adjust', side: s, ms: 10000 }) }, '+10s')) : null);
      };
      const moves = [];
      for (let i = 0; i < hist.length; i += 2) moves.push(h('div', { class: 'tn-mv' }, h('span', { class: 'dim' }, i / 2 + 1 + '.'), h('span', {}, hist[i].san), h('span', {}, hist[i + 1] ? hist[i + 1].san : '')));
      const mins = h('select', { 'aria-label': 'Minutes each' }, [1, 3, 5, 10, 15, 25, 30, 45, 60, 90].map((m) => h('option', { value: m, selected: cl ? cl.base === m * 60000 : m === 10 }, m + ' min')));
      const inc = h('select', { 'aria-label': 'Increment' }, [0, 1, 2, 3, 5, 10, 30].map((s) => h('option', { value: s, selected: cl ? cl.inc === s * 1000 : s === 0 }, '+' + s + 's')));
      const status = over ? `${colourText[toColour(gres)]}${g.status ? ' · ' + g.status : ''}` : g.status === 'check' ? 'Check' : (c.turn() === 'w' ? 'White' : 'Black') + ' to move';
      const matchLine = multi ? h('div', { class: 'card tn-match' }, h('div', { class: 'spread' },
        h('div', {}, h('b', {}, `Best of ${p.bestOf} · game ${p.gameNo}`), h('div', { class: 'dim small' }, `First to ${B.half(p.need)} points. Colours swap every game.`)),
        h('div', { class: 'tn-msc num' }, `${nm(v, p.a)} ${B.half(p.score.a)} – ${B.half(p.score.b)} ${nm(v, p.b)}`),
        p.result ? h('span', { class: 'pill ok' }, `${nm(v, p.result === 'A' || p.result === 'AF' ? p.a : p.b)} wins the match`)
          : g.result && canRun() ? h('button', { class: 'primary', onclick: () => go('nextGame') }, `Start game ${p.gameNo + 1}`) : null)) : null;
      const air = onAirHere(id), isAir = air && Number(air.round) === round && Number(air.board) === board;
      const idx = boards.findIndex((x) => x.board === board);
      el.replaceChildren(
        h('div', { class: 'spread', style: { marginBottom: '12px' } },
          h('div', {}, h('a', { href: '#/tournament/' + id, class: 'dim' }, '← ' + v.name), h('h1', { style: { margin: '2px 0 0' } }, `${r.name} · Board ${board}`)),
          h('div', { class: 'row tn-nav' },
            h('button', { class: 'ghost', disabled: idx <= 0, onclick: () => { location.hash = `#/chess/${id}/${round}/${boards[idx - 1].board}`; } }, '← Board'),
            h('select', { 'aria-label': 'Board', onchange: (e) => { location.hash = `#/chess/${id}/${round}/${e.target.value}`; } }, boards.map((x) => h('option', { value: x.board, selected: x.board === board }, `Board ${x.board}: ${nm(v, x.a)} – ${nm(v, x.b)}${x.result ? ' (' + x.resultText + ')' : ''}`))),
            h('button', { class: 'ghost', disabled: idx < 0 || idx >= boards.length - 1, onclick: () => { location.hash = `#/chess/${id}/${round}/${boards[idx + 1].board}`; } }, 'Board →'),
            canAir() ? h('button', { class: isAir ? 'primary' : '', title: 'The chess board, clocks and players graphics show this board', onclick: () => setAir(id, round, board).then(paint) }, isAir ? 'On air' : 'Put this board on air') : null)),
        matchLine,
        h('div', { class: 'tn-play' },
          h('div', { class: 'tn-left' }, side(flip ? 'w' : 'b'), boardEl, side(flip ? 'b' : 'w'),
            h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'ghost sm', onclick: () => { flip = !flip; paint(); } }, 'Flip board'), h('span', { class: 'dim small' }, run ? 'Click a piece, then where it goes. Space presses the clock.' : ''))),
          h('div', { class: 'tn-right' },
            h('div', { class: 'card' }, h('div', { class: 'spread' }, h('b', {}, status), over ? h('span', { class: 'pill ok' }, colourText[toColour(gres)]) : null),
              h('div', { class: 'tn-moves num' }, moves.length ? moves : h('span', { class: 'dim' }, 'No moves yet.')),
              canRun() ? h('div', { class: 'row', style: { marginTop: '10px' } },
                h('button', { class: 'ghost sm', disabled: !hist.length, onclick: () => go('undo', { clearResult: over }) }, 'Take back a move'),
                h('button', { class: 'ghost sm danger', disabled: !hist.length, onclick: async () => { if (await confirmBox('Clear every move of this game?', 'Clear')) go('gameReset'); } }, 'Clear the game')) : null),
            canRun() ? h('div', { class: 'card' }, h('h2', {}, 'Clock'),
              h('div', { class: 'row' }, mins, inc, h('button', { onclick: () => go('clock', { action: 'set', minutes: Number(mins.value), increment: Number(inc.value) }) }, cl ? 'Set again' : 'Set')),
              cl ? h('div', { class: 'row', style: { marginTop: '8px' } },
                cl.running ? h('button', { onclick: () => go('clock', { action: 'pause' }) }, 'Pause') : h('button', { class: 'primary', disabled: over, onclick: () => go('clock', { action: 'start' }) }, 'Start'),
                h('button', { disabled: !cl.running, onclick: () => go('clock', { action: 'press' }) }, 'Press clock (space)')) : null) : null,
            canRun() ? h('div', { class: 'card' }, h('h2', {}, 'Result'),
              h('div', { class: 'row' }, [['W', '1-0'], ['D', '½-½'], ['L', '0-1'], ['', 'No result']].map(([k, l]) => h('button', { class: toColour(gres) === k ? 'primary' : 'ghost',
                onclick: () => go('result', { result: k === 'D' ? 'D' : !k ? '' : (k === 'W') === wA ? 'A' : 'B', game: multi }) }, l))),
              h('p', { class: 'dim small', style: { marginBottom: 0 } }, 'Checkmate, stalemate and too little material are seen by themselves. Resignation, a draw by agreement or a flag: choose it here.')) : null)));
    }
    const tick = () => { if (!v) return; const p = pairing(), cl = p && p.game && p.game.clock; if (!cl) return; el.querySelectorAll('.tn-clock').forEach((x) => { const t = clockText(clockLeft(cl, x.dataset.side)); if (x.textContent !== t) x.textContent = t; x.classList.toggle('low', clockLeft(cl, x.dataset.side) < 60000); }); };
    timer = setInterval(() => { if (!document.body.contains(el)) { clearInterval(timer); document.removeEventListener('keydown', key); return; } tick(); }, 100);
    const key = (e) => {
      if (!document.body.contains(el)) { document.removeEventListener('keydown', key); return; }
      if (e.code !== 'Space' || e.target.matches('input,textarea,select,button') || !canRun()) return;
      const p = pairing(); if (!p || !p.game || !p.game.clock || !p.game.clock.running) return;
      e.preventDefault(); go('clock', { action: 'press' });
    };
    document.addEventListener('keydown', key);
    refresh();
    return { el, keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc' && m.doc.id === id && !busy) refresh(); }, 120) };
  };
})();
