/* Rocket League stats (Sport → Rocket League stats, 1.11.0): every game the production PC kept (rlgame records) as
 * player, team and series tables, filtered by competition, series, team, player and dates. Export CSV; a game opens its
 * record to correct it (link a player, fix a score). */
'use strict';
(() => {
  const S = window.RFPRlStats;
  const F = { competition: '', series: '', squad: '', player: '', from: '', to: '', tab: 'Players', sort: 'score' };
  const num = (x, d = 0) => (Number(x) || 0).toFixed(d);
  // a value that includes a game still being played: * until that game is finished (1.11.2)
  const star = (v, partial) => (partial ? h('span', { title: 'Includes a game still being played – not final yet' }, String(v), h('b', { style: { color: 'var(--accent)' } }, '*')) : v);
  const csv = (name, head, rows) => {
    const q = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    const blob = new Blob([[head, ...rows].map((r) => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
    const a = h('a', { href: URL.createObjectURL(blob), download: name + '.csv' }); document.body.appendChild(a); a.click(); a.remove();
  };
  App.pages.rlstats = () => {
    const body = h('div', {}), filters = h('div', { class: 'row list-filters' }), tabs = h('div', { class: 'tabs' });
    const paint = () => {
      const games = App.list('rlgame');
      const series = App.list('fixture').filter((d) => /rocket/i.test(d.data.sport || '') || games.some((g) => g.data.series === d.id));
      const agg = S.aggregate(games, F);
      const sel = (key, label, opts) => h('select', { class: F[key] ? 'on' : '', onchange: (e) => { F[key] = e.target.value; paint(); } }, h('option', { value: '' }, label), opts.map(([v, l]) => h('option', { value: v, selected: F[key] === v }, l)));
      const ids = (k) => [...new Set(games.map((g) => g.data[k]).filter(Boolean))];
      filters.replaceChildren(
        sel('competition', 'Every competition', ids('competition').map((id) => [id, App.title('competition', id)])),
        sel('series', 'Every series', series.sort((a, b) => String(b.data.startDate).localeCompare(String(a.data.startDate))).map((d) => [d.id, `${d.data.startDate || ''} ${App.fixtureName(d.data)}`])),
        sel('squad', 'Every team', [...new Set([...ids('squadA'), ...ids('squadB')])].map((id) => [id, App.title('squad', id)])),
        h('input', { type: 'search', placeholder: 'Player…', value: F.player, style: { width: '140px' }, oninput: UI.debounce((e) => { F.player = e.target.value.trim(); paint(); }, 250) }),
        h('label', { class: 'dim small' }, 'From ', h('input', { type: 'date', value: F.from, onchange: (e) => { F.from = e.target.value; paint(); } })),
        h('label', { class: 'dim small' }, 'to ', h('input', { type: 'date', value: F.to, onchange: (e) => { F.to = e.target.value; paint(); } })),
        Object.entries(F).some(([k, v]) => !['tab', 'sort'].includes(k) && v) ? h('button', { class: 'sm ghost', onclick: () => { Object.assign(F, { competition: '', series: '', squad: '', player: '', from: '', to: '' }); paint(); } }, '✕ Clear') : null);
      const T = { Players: agg.players.length, Teams: agg.teams.length, Series: agg.series.length, Games: agg.games.length };
      tabs.replaceChildren(...Object.keys(T).map((t) => h('button', { class: t === F.tab ? 'on' : '', onclick: () => { F.tab = t; paint(); } }, `${t} (${T[t]})`)));
      if (!games.length) { body.replaceChildren(h('div', { class: 'card empty' }, 'No Rocket League games kept yet. The production PC keeps every game when it ends (Rocket League control → "Keep every game\'s stats"), linked to the Rocket League match on air. Give players their gamertag (Players → Gamertag) so their games count for them.')); return; }
      const th = (label, key) => h('th', { style: { cursor: key ? 'pointer' : '', textAlign: key ? 'right' : 'left' }, onclick: key ? () => { F.sort = key; paint(); } : null }, label + (F.sort === key ? ' ▾' : ''));
      const td = (v, right = true) => h('td', { style: { textAlign: right ? 'right' : 'left' } }, v);
      let table, exp;
      if (F.tab === 'Players') {
        const k = F.sort, rows = agg.players.slice().sort((a, b) => (k === 'shootingPct' ? b.shootingPct - a.shootingPct : k.startsWith('pg_') ? b.perGame[k.slice(3)] - a.perGame[k.slice(3)] : (b[k] || 0) - (a[k] || 0)) || b.score - a.score);
        const cols = [['GP', 'games'], ['W', 'wins'], ['MVP', 'mvps'], ['Score', 'score'], ['Goals', 'goals'], ['Ast', 'assists'], ['Saves', 'saves'], ['Shots', 'shots'], ['Sh %', 'shootingPct'], ['Demos', 'demos'], ['Score / game', 'pg_score'], ['Goals / game', 'pg_goals']];
        table = h('table', { class: 't' }, h('thead', {}, h('tr', {}, th('#'), th('Player'), th('Team'), cols.map(([l, key]) => th(l, key)))),
          h('tbody', {}, rows.map((p, i) => h('tr', {}, td(i + 1), h('td', {}, p.player ? h('a', { href: '#/edit/player/' + p.player }, p.name) : h('span', { title: 'Not linked to a player: give the player this gamertag' }, p.name, ' ', h('span', { class: 'dim small' }, '(gamertag)'))),
            td(p.teams.join(' / '), false), cols.map(([, key]) => td(star(key === 'shootingPct' ? num(p.shootingPct, 1) : key.startsWith('pg_') ? num(p.perGame[key.slice(3)], 2) : p[key], p.partial)))))));
        exp = () => csv('rocket-league-players', ['Player', 'Team', ...cols.map(([l]) => l), 'Not final'], rows.map((p) => [p.name, p.teams.join(' / '), ...cols.map(([, key]) => (key === 'shootingPct' ? p.shootingPct : key.startsWith('pg_') ? p.perGame[key.slice(3)] : p[key])), p.partial ? '*' : '']));
      } else if (F.tab === 'Teams') {
        table = h('table', { class: 't' }, h('thead', {}, h('tr', {}, th('Team'), ['Series', 'Series won', 'Games', 'W', 'L', 'Goals for', 'Against', '+/-', 'Shots', 'Saves', 'Demos', 'Win %'].map((l) => th(l, '')))),
          h('tbody', {}, agg.teams.map((t) => h('tr', {}, h('td', {}, t.squad ? h('a', { href: '#/edit/squad/' + t.squad }, t.name) : t.name), [t.series, t.seriesWins, t.games, t.wins, t.losses, t.goalsFor, t.goalsAgainst, (t.goalsFor - t.goalsAgainst > 0 ? '+' : '') + (t.goalsFor - t.goalsAgainst), t.shots, t.saves, t.demos, num(t.winPct, 1)].map((v) => td(star(v, t.partial)))))));
        exp = () => csv('rocket-league-teams', ['Team', 'Series', 'Series won', 'Games', 'W', 'L', 'Goals for', 'Against', 'Shots', 'Saves', 'Demos', 'Win %'], agg.teams.map((t) => [t.name, t.series, t.seriesWins, t.games, t.wins, t.losses, t.goalsFor, t.goalsAgainst, t.shots, t.saves, t.demos, t.winPct]));
      } else if (F.tab === 'Series') {
        table = h('table', { class: 't' }, h('thead', {}, h('tr', {}, th('Date'), th('Series'), th('Score', ''), th('Games', ''), th('Goals', ''), th('Winner'))),
          h('tbody', {}, agg.series.map((s) => h('tr', {}, td(s.date, false), h('td', {}, s.series ? h('a', { href: '#/rlmatch/' + s.series, title: 'The games and player stats of this match' }, `${s.teamA} v ${s.teamB}`) : `${s.teamA} v ${s.teamB}`, s.bestOf ? h('span', { class: 'dim small' }, ` · best of ${s.bestOf}`) : null),
            td(star(`${s.winsA} – ${s.winsB}`, s.partial)), td(star(s.games.length, s.partial)), td(star(`${s.goalsA} – ${s.goalsB}`, s.partial)), td(s.finished ? s.winner : h('span', { class: 'dim' }, s.partial ? 'game being played' : 'not decided'), false)))));
        exp = () => csv('rocket-league-series', ['Date', 'Blue', 'Orange', 'Series', 'Games', 'Goals', 'Winner'], agg.series.map((s) => [s.date, s.teamA, s.teamB, `${s.winsA}-${s.winsB}`, s.games.length, `${s.goalsA}-${s.goalsB}`, s.winner]));
      } else {
        table = h('table', { class: 't' }, h('thead', {}, h('tr', {}, th('Date'), th('Game', ''), th('Blue'), th('Score', ''), th('Orange'), th('OT', ''), th('MVP'), th('Arena'))),
          h('tbody', {}, agg.games.slice().reverse().map((g) => h('tr', { style: { cursor: 'pointer' }, onclick: () => { location.hash = '#/edit/rlgame/' + g.id; } }, td(`${g.date || ''} ${g.time || ''}`, false), td(g.gameNo || ''), td(g.teamA, false),
            td(h('b', {}, star(`${g.scoreA} – ${g.scoreB}`, g.inProgress))), td(g.teamB, false), td(g.inProgress ? h('span', { class: 'dim' }, 'playing') : g.overtime ? 'OT' : ''), td(((g.players || []).find((p) => p.mvp) || {}).name || '', false), td(g.arena || '', false)))));
        exp = () => { const rows = []; for (const g of agg.games) for (const p of g.players || []) rows.push([g.date, g.gameNo, g.teamA, g.scoreA, g.scoreB, g.teamB, p.team === 'B' ? g.teamB : g.teamA, p.name, p.score, p.goals, p.assists, p.saves, p.shots, p.demos, p.mvp ? 'MVP' : '']); csv('rocket-league-games', ['Date', 'Game', 'Blue', 'Blue goals', 'Orange goals', 'Orange', 'Player team', 'Player', 'Score', 'Goals', 'Assists', 'Saves', 'Shots', 'Demos', 'MVP'], rows); };
      }
      const anyLive = agg.games.some((g) => g.inProgress);
      body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '8px' } },
        h('span', { class: 'dim small' }, anyLive ? h('span', {}, h('b', { style: { color: 'var(--accent)' } }, '*'), ' includes a game still being played (kept on goals and the controller\'s Update stats interval) – the * goes when the game is finished') : ''),
        h('button', { class: 'sm', onclick: exp }, 'Export CSV')), h('div', { class: 'tablewrap' }, table)));
    };
    paint();
    return { el: h('div', {}, pageHead('Rocket League stats', h('a', { class: 'btn', href: '#/list/rlgame' }, 'All games')), filters, tabs, body), keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc') paint(); }, 300) };
  };
})();
