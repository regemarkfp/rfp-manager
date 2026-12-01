/* Rocket League results (1.11.5): #/rlmatch/<match id>. The games of a Rocket League match typed in or corrected by hand –
 * each game's goals (and which team played blue), overtime, finished – and, if wanted, each player's line. The match's
 * result follows by itself (lib/rlresults.js): the series score for a best of 3 / 5 / 7 / 9, the goals for a single game.
 * Games kept from the game feed by the production PC show up here too and can be corrected. */
'use strict';
(() => {
  const S = window.RFPRlStats;
  const STATS = [['score', 'Score'], ['goals', 'Goals'], ['assists', 'Assists'], ['saves', 'Saves'], ['shots', 'Shots'], ['demos', 'Demos']];
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  App.pages.rlmatch = (id) => {
    const fxDoc = () => App.docs.get(id);
    const el = h('div', {});
    let drafts = null;                     // { gameId: data } being edited (not yet saved)
    let dirty = new Set(), removed = new Set(), openStats = new Set();
    const squadName = (sid, fb) => (sid ? App.title('squad', sid) : fb);
    function load() {
      drafts = {};
      for (const g of App.list('rlgame').filter((d) => d.data.series === id)) drafts[g.id] = JSON.parse(JSON.stringify(g.data));
      dirty = new Set(); removed = new Set();
    }
    // the players of both teams (for the player picker and "Add the team sheets")
    function roster(sid) {
      const sq = App.get(sid); if (!sq) return [];
      return (sq.players || []).map((r) => { const p = App.get(r.player); return p ? { id: r.player, name: p.gamertag || [p.name, p.surname].filter(Boolean).join(' ') } : null; }).filter(Boolean);
    }
    function paint() {
      const d = fxDoc();
      if (!d) { el.replaceChildren(h('div', { class: 'card' }, 'Match not found.')); return; }
      const f = d.data, t1 = squadName(f.team1, 'Team 1'), t2 = squadName(f.team2, 'Team 2');
      if (!drafts) load();
      const can = App.canEdit('rlgame') && App.editable('rlgame');
      const games = Object.entries(drafts).filter(([gid]) => !removed.has(gid)).sort((a, b) => n(a[1].gameNo) - n(b[1].gameNo));
      const bo = [1, 3, 5, 7, 9].includes(n(f.bestOf)) ? n(f.bestOf) : 1;
      const res = S.matchResult({ team1: f.team1, team2: f.team2, bestOf: bo }, games.map(([, g]) => g));
      const sideOfT1 = (g) => (g.squadB === f.team1 ? 'B' : 'A');
      const mark = (gid) => { dirty.add(gid); paintSave(); };
      // ---- header: best of, final score
      const head = h('div', { class: 'card' },
        h('div', { class: 'row', style: { alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
          h('div', { style: { flex: '1 1 260px' } }, h('div', { class: 'dim small' }, [f.startDate, f.startTime, App.title('competition', f.competition)].filter(Boolean).join(' · ')),
            h('div', { style: { fontSize: '22px', fontWeight: 800, marginTop: '4px' } }, `${t1}  v  ${t2}`)),
          h('label', { class: 'f', style: { flex: '0 0 170px' } }, h('span', {}, 'Format'),
            h('select', { disabled: !App.canEdit('fixture'), onchange: async (e) => { try { await App.save('fixture', id, Object.assign({}, f, { bestOf: Number(e.target.value) })); toast('Format saved'); paint(); } catch (err) { oops(err); } } },
              [[1, 'Single game'], [3, 'Best of 3'], [5, 'Best of 5'], [7, 'Best of 7'], [9, 'Best of 9']].map(([v, l]) => h('option', { value: v, selected: v === bo }, l)))),
          h('div', { style: { textAlign: 'center', minWidth: '170px' } },
            h('div', { class: 'dim small' }, bo > 1 ? 'Final score (games won)' : 'Final score (goals)'),
            h('div', { id: 'rlres-score', style: { fontSize: '34px', fontWeight: 900, lineHeight: 1.1 } }, res ? `${res.a} – ${res.b}` : '–'),
            h('div', { class: 'small', style: { color: res && res.finished ? 'var(--accent)' : 'var(--dim, #999)' } }, res ? (res.finished ? res.status : bo > 1 ? `First to ${Math.ceil(bo / 2)}` : 'Game not finished') : 'No games yet'))));
      // ---- the games
      const cards = games.map(([gid, g], i) => {
        const t1Blue = sideOfT1(g) === 'A';
        const setSides = (blueIsT1) => { g.squadA = blueIsT1 ? f.team1 : f.team2; g.squadB = blueIsT1 ? f.team2 : f.team1; g.teamA = squadName(g.squadA, 'Blue'); g.teamB = squadName(g.squadB, 'Orange'); };
        const winOf = () => { g.winner = g.inProgress ? '' : n(g.scoreA) > n(g.scoreB) ? 'A' : n(g.scoreB) > n(g.scoreA) ? 'B' : ''; };
        const num = (key, w = '70px') => h('input', { type: 'number', min: 0, value: n(g[key]), disabled: !can, style: { width: w }, oninput: (e) => { g[key] = n(e.target.value); winOf(); mark(gid); paintResult(); } });
        const level = !g.inProgress && n(g.scoreA) === n(g.scoreB);
        const players = g.players || (g.players = []);
        const sumGoals = (side) => players.filter((p) => p.team === side).reduce((s, p) => s + n(p.goals), 0);
        const mismatch = players.length && (sumGoals('A') !== n(g.scoreA) || sumGoals('B') !== n(g.scoreB));
        const statsOpen = openStats.has(gid);
        const pickList = [...roster(f.team1), ...roster(f.team2)];
        const playerRow = (p, pi) => h('tr', {},
          h('td', {}, h('input', { value: p.name || '', list: 'rl-roster', placeholder: 'Gamertag', disabled: !can, style: { width: '150px' }, oninput: (e) => { p.name = e.target.value; const m = pickList.find((x) => x.name.toLowerCase() === p.name.trim().toLowerCase()); p.player = m ? m.id : p.player && pickList.some((x) => x.id === p.player && x.name === p.name) ? p.player : ''; mark(gid); } })),
          h('td', {}, h('select', { disabled: !can, onchange: (e) => { p.team = e.target.value; mark(gid); paint(); } }, [['A', g.teamA || 'Blue'], ['B', g.teamB || 'Orange']].map(([v, l]) => h('option', { value: v, selected: p.team === v }, l)))),
          STATS.map(([k]) => h('td', {}, h('input', { type: 'number', min: 0, value: n(p[k]), disabled: !can, style: { width: k === 'score' ? '70px' : '54px' }, oninput: (e) => { p[k] = n(e.target.value); mark(gid); } }))),
          h('td', {}, h('input', { type: 'checkbox', checked: !!p.mvp, disabled: !can, title: 'MVP', onchange: (e) => { players.forEach((x) => { x.mvp = false; }); p.mvp = e.target.checked; mark(gid); paint(); } })),
          h('td', {}, can ? h('button', { class: 'sm ghost danger', onclick: () => { players.splice(pi, 1); mark(gid); paint(); } }, '✕') : null));
        return h('div', { class: 'card', style: { borderLeft: '4px solid ' + (g.inProgress ? 'var(--accent)' : 'transparent') } },
          h('div', { class: 'row', style: { alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
            h('b', { style: { minWidth: '70px' } }, 'Game ' + (g.gameNo || i + 1)),
            h('label', { class: 'small dim' }, 'Blue: ', h('select', { disabled: !can, onchange: (e) => { setSides(e.target.value === '1'); mark(gid); paint(); } }, h('option', { value: '1', selected: t1Blue }, t1), h('option', { value: '2', selected: !t1Blue }, t2))),
            h('span', { style: { color: '#1f7cff', fontWeight: 700 } }, g.teamA || 'Blue'), num('scoreA'), h('b', {}, '–'), num('scoreB'), h('span', { style: { color: '#ff7a1a', fontWeight: 700 } }, g.teamB || 'Orange'),
            h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: !!g.overtime, disabled: !can, onchange: (e) => { g.overtime = e.target.checked; mark(gid); } }), ' Overtime'),
            h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: !g.inProgress, disabled: !can, onchange: (e) => { g.inProgress = !e.target.checked; winOf(); mark(gid); paint(); } }), ' Finished'),
            h('span', { style: { flex: 1 } }),
            h('button', { class: 'sm', onclick: () => { if (statsOpen) openStats.delete(gid); else openStats.add(gid); paint(); } }, (statsOpen ? '▾' : '▸') + ` Player stats${players.length ? ` (${players.length})` : ''}`),
            can ? h('button', { class: 'sm ghost danger', onclick: () => { removed.add(gid); dirty.delete(gid); paintSave(); paint(); } }, 'Delete game') : null),
          level ? h('div', { class: 'small', style: { color: 'var(--warn, #ffb648)', marginTop: '6px' } }, 'A finished game cannot end level – overtime decides it.') : null,
          g.inProgress ? h('div', { class: 'small dim', style: { marginTop: '6px' } }, 'Still being played (kept from the game on goals and the controller\'s Update stats interval): its numbers carry a * in the stats until it is finished.') : null,
          statsOpen ? h('div', { style: { marginTop: '10px' } },
            h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'Team'), STATS.map(([, l]) => h('th', {}, l)), h('th', {}, 'MVP'), h('th', {}))),
              h('tbody', {}, players.map(playerRow)))),
            mismatch ? h('div', { class: 'small', style: { color: 'var(--warn, #ffb648)', margin: '4px 0' } }, `The players' goals (${sumGoals('A')} – ${sumGoals('B')}) do not add up to the game's score.`) : null,
            can ? h('div', { class: 'row', style: { marginTop: '6px', gap: '8px' } },
              h('button', { class: 'sm', onclick: () => { players.push({ name: '', team: 'A', player: '', score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, mvp: false }); mark(gid); paint(); } }, '+ Player'),
              h('button', { class: 'sm', title: 'A row for every player of both teams (by gamertag)', onclick: () => {
                for (const [sid, side] of [[g.squadA, 'A'], [g.squadB, 'B']]) for (const r of roster(sid)) if (!players.some((p) => p.player === r.id || (p.name || '').toLowerCase() === r.name.toLowerCase())) players.push({ name: r.name, team: side, player: r.id, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, mvp: false });
                mark(gid); paint();
              } }, 'Add the team sheets')) : null) : null);
      });
      const datalist = h('datalist', { id: 'rl-roster' }, [...roster(f.team1), ...roster(f.team2)].map((r) => h('option', { value: r.name })));
      const addBtn = can ? h('button', { onclick: () => {
        const gid = App.newId('rlgame'), last = games.length ? games[games.length - 1][1] : null, t1Blue = last ? sideOfT1(last) === 'A' : true;
        drafts[gid] = { series: id, competition: f.competition || '', gameNo: games.reduce((m, [, g]) => Math.max(m, n(g.gameNo)), 0) + 1, bestOf: bo, date: f.startDate || '', time: f.startTime || '',
          squadA: t1Blue ? f.team1 : f.team2, squadB: t1Blue ? f.team2 : f.team1, teamA: t1Blue ? t1 : t2, teamB: t1Blue ? t2 : t1, scoreA: 0, scoreB: 0, winner: '', overtime: false, inProgress: false, seconds: 300, arena: '', players: [], source: 'manual', guid: '', notes: '' };
        dirty.add(gid); paint(); paintSave();
      } }, '+ Game') : null;
      el.replaceChildren(pageHead('Rocket League results', h('a', { class: 'btn', href: '#/rlstats' }, 'Stats'), h('a', { class: 'btn', href: '#/edit/fixture/' + id }, 'Match')),
        head, ...cards, games.length ? null : h('div', { class: 'card empty' }, 'No games yet. Add each game with its score; player stats are optional.'),
        h('div', { class: 'row', style: { gap: '8px', margin: '8px 0 24px' } }, addBtn, saveBtn, h('span', { class: 'dim small', id: 'rlres-note' })), datalist);
      paintSave();
      function paintResult() {
        const r = S.matchResult({ team1: f.team1, team2: f.team2, bestOf: bo }, games.map(([, x]) => x));
        const big = head.querySelector('#rlres-score'); if (big) big.textContent = r ? `${r.a} – ${r.b}` : '–';
      }
    }
    const saveBtn = h('button', { class: 'primary', onclick: async () => {
      const f = fxDoc() && fxDoc().data; if (!f) return;
      try {
        for (const gid of removed) if (App.docs.get(gid)) await App.remove('rlgame', gid);
        for (const gid of dirty) { const g = drafts[gid]; if (!g || removed.has(gid)) continue; g.bestOf = [1, 3, 5, 7, 9].includes(n(f.bestOf)) ? n(f.bestOf) : 1; await App.save('rlgame', gid, g); }
        toast('Results saved – the match\'s result follows'); load(); paint();
      } catch (e) { oops(e); }
    } }, 'Save');
    function paintSave() { const k = dirty.size + removed.size; saveBtn.disabled = !k; saveBtn.textContent = k ? `Save (${k})` : 'Saved'; }
    paint();
    // games kept from the game feed while this page is open: picked up unless something here is being edited
    return { el, keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc' && !dirty.size && !removed.size) { load(); paint(); } }, 300) };
  };
})();
