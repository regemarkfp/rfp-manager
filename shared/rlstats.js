/* Rocket League stats (1.11.0): every game played is kept as a record (type rlgame: the series = the match in Fixtures,
   both teams, the score and each player's line). This turns those records into the series, player and team tables –
   on the production PC (vMix addresses, live values), the website and in the Studio's Rocket League stats page. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RFPRlStats = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STATS = ['score', 'goals', 'assists', 'saves', 'shots', 'demos', 'touches'];
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const keyOf = (p) => (p.player ? 'p:' + p.player : 'n:' + String(p.name || '').trim().toLowerCase());
  const pct = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : 0);

  // a finished game from the game feed (the SOS shape): { arena, seconds, overtime, scoreA, scoreB, winner, players }
  function fromUpdate(d, winnerTeamNum) {
    const g = (d && d.game) || {}, ts = g.teams || [];
    const scoreA = n(ts[0] && ts[0].score), scoreB = n(ts[1] && ts[1].score);
    const winner = winnerTeamNum === 0 || winnerTeamNum === 1 ? (winnerTeamNum ? 'B' : 'A') : scoreA === scoreB ? '' : scoreA > scoreB ? 'A' : 'B';
    const t = n(g.time_seconds), overtime = !!g.isOT;
    const players = Object.values((d && d.players) || {}).filter((p) => p && (p.team === 0 || p.team === 1 || p.team === '0' || p.team === '1')).map((p) => ({
      name: String(p.name || ''), team: Number(p.team) === 1 ? 'B' : 'A', platformId: String(p.primaryID || p.primaryId || ''),
      score: n(p.score), goals: n(p.goals), assists: n(p.assists), saves: n(p.saves), shots: n(p.shots), demos: n(p.demos), touches: n(p.touches), mvp: false }));
    // MVP: the best score on the winning side
    const won = players.filter((p) => p.team === winner).sort((a, b) => b.score - a.score)[0];
    if (won) won.mvp = true;
    return { arena: String(g.arena || ''), seconds: overtime ? 300 + t : Math.max(0, 300 - t), overtime, scoreA, scoreB, winner, guid: String(g.guid || ''), teamNames: [String((ts[0] && ts[0].name) || ''), String((ts[1] && ts[1].name) || '')], players };
  }

  // the tables. games: [{ id, data }] (rlgame records); f: { series, competition, squad, player, from, to }
  function aggregate(games, f) {
    f = f || {};
    const list = games.filter((g) => g && g.data && !g.deleted).filter((g) => {
      const d = g.data;
      return (!f.series || d.series === f.series) && (!f.competition || d.competition === f.competition) && (!f.from || String(d.date || '') >= f.from) && (!f.to || String(d.date || '') <= f.to)
        && (!f.squad || d.squadA === f.squad || d.squadB === f.squad) && (!f.player || (d.players || []).some((p) => p.player === f.player || String(p.name).toLowerCase() === String(f.player).toLowerCase()));
    }).sort((a, b) => String(a.data.date + (a.data.time || '') + String(a.data.gameNo || 0).padStart(3, '0')).localeCompare(String(b.data.date + (b.data.time || '') + String(b.data.gameNo || 0).padStart(3, '0'))));
    const players = new Map(), teams = new Map(), series = new Map();
    const team = (name, squad) => { const k = squad ? 's:' + squad : 'n:' + String(name).toLowerCase(); if (!teams.has(k)) teams.set(k, { key: k, squad: squad || '', name, games: 0, wins: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, series: 0, seriesWins: 0, ...Object.fromEntries(STATS.map((s) => [s, 0])) }); return teams.get(k); };
    for (const g of list) {
      const d = g.data, sides = { A: team(d.teamA || 'Blue', d.squadA), B: team(d.teamB || 'Orange', d.squadB) }, live = !!d.inProgress;   // a game still being played: its numbers are not final (partial)
      for (const [k, o] of [['A', 'B'], ['B', 'A']]) {
        const t = sides[k]; t.games++; if (live) t.partial = true; t.goalsFor += n(k === 'A' ? d.scoreA : d.scoreB); t.goalsAgainst += n(k === 'A' ? d.scoreB : d.scoreA);
        if (d.winner === k) t.wins++; else if (d.winner === o) t.losses++;
      }
      for (const p of d.players || []) {
        const k = keyOf(p);
        if (!players.has(k)) players.set(k, { key: k, player: p.player || '', name: p.name, teams: [], games: 0, wins: 0, mvps: 0, ...Object.fromEntries(STATS.map((s) => [s, 0])) });
        const x = players.get(k), tn = p.team === 'B' ? d.teamB : d.teamA;
        x.games++; if (live) x.partial = true; if (d.winner && d.winner === p.team) x.wins++; if (p.mvp) x.mvps++;
        if (tn && !x.teams.includes(tn)) x.teams.push(tn);
        if (p.name) x.name = p.name;
        for (const s of STATS) x[s] += n(p[s]);
        const t = sides[p.team === 'B' ? 'B' : 'A']; for (const s of STATS) t[s] += n(p[s]);
      }
      const sk = d.series || 'g:' + g.id;
      if (!series.has(sk)) series.set(sk, { series: d.series || '', competition: d.competition || '', date: d.date || '', teamA: d.teamA, teamB: d.teamB, squadA: d.squadA || '', squadB: d.squadB || '', bestOf: n(d.bestOf) || 0, winsA: 0, winsB: 0, goalsA: 0, goalsB: 0, games: [] });
      const s = series.get(sk), flip = s.squadA && d.squadA && s.squadA !== d.squadA;          // sides swapped between games
      const wA = flip ? 'B' : 'A';
      if (d.winner === wA) s.winsA++; else if (d.winner) s.winsB++;
      s.goalsA += n(flip ? d.scoreB : d.scoreA); s.goalsB += n(flip ? d.scoreA : d.scoreB);
      if (n(d.bestOf)) s.bestOf = n(d.bestOf);
      if (live) s.partial = true;
      s.games.push(g.id);
    }
    for (const s of series.values()) {
      const need = s.bestOf ? Math.ceil(s.bestOf / 2) : 0;
      s.finished = !!need && (s.winsA >= need || s.winsB >= need);
      s.winner = s.finished ? (s.winsA > s.winsB ? s.teamA : s.teamB) : '';
      for (const [nm, sq, w] of [[s.teamA, s.squadA, s.winsA > s.winsB], [s.teamB, s.squadB, s.winsB > s.winsA]]) { const t = team(nm || '', sq); t.series++; if (s.finished && w) t.seriesWins++; }
    }
    const out = (x) => Object.assign(x, { perGame: Object.fromEntries(STATS.map((s) => [s, x.games ? Math.round((x[s] / x.games) * 100) / 100 : 0])), shootingPct: pct(x.goals, x.shots), winPct: pct(x.wins, x.games) });
    return {
      games: list.map((g) => ({ id: g.id, ...g.data })),
      players: [...players.values()].map(out).sort((a, b) => b.score - a.score || b.goals - a.goals || a.name.localeCompare(b.name)),
      teams: [...teams.values()].filter((t) => t.games).map(out).sort((a, b) => b.wins - a.wins || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)),
      series: [...series.values()].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    };
  }
  return { fromUpdate, aggregate, STATS };
});
