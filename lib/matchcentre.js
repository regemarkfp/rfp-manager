'use strict';
// The public match centre: everything a viewer may see about one match, live or finished, from the match as the
// scorer saved it (fixture.data.live). Used by the match page on the public website (/match/<id>) and under the
// video on watch pages. Never names who scored it, and nothing that is not on air anyway.
const Cricket = require('../shared/cricket');
const Sports = require('../shared/sports');
const Scoring = require('../shared/scoring');
const Career = require('./career');
const Schema = require('../shared/schema');
const Meet = require('../shared/meet');
const Athletics = require('../shared/athletics');

const clockNow = (c, now) => { if (!c) return 0; const base = Number(c.baseMs) || 0; return c.running ? base + (c.direction < 0 ? -1 : 1) * (now - (Number(c.startedAt) || now)) : base; };

function makeMatchCentre(app) {
  const get = async (id) => { const d = id ? await app.store.get(id) : null; return d && !d.deleted ? d : null; };

  // may the public see this match? Its team shows matches on the website, or it is in a production that streams.
  async function isPublic(f) {
    const org = await get(f.team), comp = await get(f.data.competition);
    if (Schema.onWebsite(org && org.data, comp && comp.data, f.data)) return true;
    if (f.data.website === 'Hide') return false;                   // hidden on purpose: not even through a stream
    for (const p of await app.store.list(f.team, 'production')) if (!p.deleted && p.data.streamChannel && (p.data.fixtures || []).some((r) => r && r.fixture === f.id)) return true;
    return false;
  }

  function cricketPart(live) {
    const m = live.match, s = Cricket.compute(m);
    const name = (k) => (k === 'A' ? m.teamA : m.teamB).name;
    return {
      kind: 'cricket', statusText: s.statusText || '', finished: !!s.matchComplete,
      innings: s.innings.map((i) => ({
        team: i.battingTeam, title: `${name(i.battingTeam)}${i.superOver ? ' (super over)' : ` – innings ${i.number}`}`, score: i.score, overs: i.overs, runRate: i.runRate,
        target: i.target, runsNeeded: i.runsNeeded, requiredRate: i.requiredRate, complete: !!i.complete,
        batting: i.batting.map((b) => ({ id: b.playerId || '', name: b.tvName || b.name, howOut: b.howOut || '', runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, sr: b.strikeRate, batting: b.status === 'batting', onStrike: !!b.onStrike })),
        yetToBat: i.yetToBat.map((b) => b.tvName || b.name),
        extras: i.extras ? { total: i.extras.total, detail: i.extras.detail } : null,
        bowling: i.bowling.map((b) => ({ id: b.playerId || '', name: b.tvName || b.name || '', overs: b.overs, maidens: b.maidens, runs: b.runs, wickets: b.wickets, econ: b.economy, current: !!b.current })),
        fow: i.fow.map((w) => ({ wicket: w.wicket, score: w.score, over: w.over, name: w.name })),
        thisOver: (i.thisOver || []).map((x) => (typeof x === 'string' ? x : x && (x.label || x.text) ? x.label || x.text : '')).filter(Boolean),
        // per over for the Manhattan and the worm, and every partnership (1.21.8)
        perOver: (i.overList || []).map((o) => ({ over: o.over, runs: o.runs, wickets: o.wickets, total: o.cumulative, bowler: o.bowlerName || '' })),
        partnerships: (i.partnerships || []).map((p) => ({ wicket: p.forWicket, runs: p.runs, balls: p.balls, a: p.batter1Name || '', aRuns: p.batter1Runs, b: p.batter2Name || '', bRuns: p.batter2Runs, current: !!p.current && !i.complete && !i.closed })),
        fours: i.batting.reduce((n, b) => n + (Number(b.fours) || 0), 0), sixes: i.batting.reduce((n, b) => n + (Number(b.sixes) || 0), 0),
        dots: i.bowling.reduce((n, b) => n + (Number(b.dots) || 0), 0),
        // the stand at the crease (1.20.18)
        partnership: (() => { const p = !i.complete && (i.partnerships || []).find((x) => x.current); return p ? { runs: p.runs, balls: p.balls } : null; })(),
      })),
    };
  }

  function sportPart(live, now) {
    const v = Sports.compute(live.setup, live.events || []);
    const g = live.clocks && live.clocks.game;
    const at = new Map((live.events || []).map((e) => [e.id, Number(e.t) || 0]));          // when each event was logged (for replays)
    const timeline = (v.timeline || []).filter((t) => ['score', 'card', 'sub', 'status', 'period', 'stat'].includes(t.kind) || t.kind === 'shootout').map((t) => ({ id: t.id || '', kind: t.kind, team: t.team || '', text: t.text || '', ct: t.ct || '', icon: t.icon || '', t: at.get(t.id) || 0 })).reverse();
    const labels = { points: 'Points' };
    try { for (const a of Sports.actions(v.sport, v.variant, v.options)) if (a.player) labels[a.stat || a.key] = labels[a.stat || a.key] || a.label; } catch { /* no actions */ }
    try { for (const c of Sports.cards(v.sport, v.options)) labels[c.key + '_cards'] = c.label.replace(/\s*\(.*\)/, '') + 's'; } catch { /* no cards */ }
    const players = (k) => v.players.filter((p) => p.team === k).map((p) => ({ id: /^player_/.test(p.id || '') ? p.id : '', number: p.number || '', name: p.tvName || p.name || '', position: p.position || '', lineup: p.lineup || '',
      stats: Object.entries(p.stats || {}).filter(([key, n]) => typeof n === 'number' && n > 0 && labels[key]).map(([key, n]) => [labels[key], n]), statsText: p.statsText || '' }));
    return {
      kind: v.kind || 'timed', statusText: v.status || '', finished: !!v.finished, phase: (v.extra && v.extra.phase) || '',
      clock: g ? { ms: Math.max(0, Math.round(clockNow(g, now))), running: !!g.running, dir: g.direction < 0 ? -1 : 1, at: now } : null,
      teamStats: (v.teamStats || []).filter((s) => s && s.label),
      timeline: timeline.slice(0, 120),
      leaders: (v.leaders || []).slice(0, 8).map((l) => ({ label: l.label || l.cat || '', name: l.name || '', team: l.team || '', value: l.value !== undefined ? String(l.value) : l.big || '' })),
      players: { A: players('A'), B: players('B') },
    };
  }

  // an athletics meeting (1.34.0): the schedule (the programme's events) and every event's heats with the live start lists
  // and results from the scorer; events the scorer or a timing system has that are not on the programme come after them
  function meetPart(d) {
    const live = d.live && d.live.kind === 'sport' && d.live.setup && d.live.setup.sport === 'athletics' ? d.live : null;
    const prog = (Array.isArray(d.programme) ? d.programme : []).slice().sort((a, b) => (parseInt(a.num, 10) || 9999) - (parseInt(b.num, 10) || 9999) || String(a.time || '').localeCompare(String(b.time || '')));
    if (!prog.length && !live) return null;
    const def = Sports.SPORTS.athletics;
    let st = null, evs = [], cur = '';
    if (live) {
      st = def.init(live.setup);
      for (const ev of live.events || []) if (!ev.void) { try { def.apply(st, ev); } catch { /* a bad event is left out */ } }
      evs = (live.setup.ath && live.setup.ath.events) || []; cur = (live.setup.ath && live.setup.ath.current) || '';
    }
    const row = (r) => ({ rank: r.rank || '', lane: r.lane || '', bib: r.bib || '', name: r.tvName || r.name || '', team: r.team || '', pb: r.pb || '', sb: r.sb || '', result: r.result || '', note: r.note || '', reaction: r.reaction || '', attempts: (r.attempts || []).map(String).slice(0, 12) });
    const heatOf = (e) => {
      const v = def.eventView(st, e);
      const done = new Set(v.results.map((r) => r.id));
      return { id: e.id, label: v.round || 'Final', live: e.id === cur, wind: v.wind || '', kind: v.kind, complete: !!v.complete, hasResults: v.hasResults,
        rows: v.results.map(row).concat(v.startlist.filter((r) => !done.has(r.id)).map((r) => row(Object.assign({}, r, { rank: '' })))) };
    };
    const items = prog.map((it) => {
      const s = Meet.summary(it);
      let heats = evs.filter((e) => e.prog === it.id).map(heatOf);
      if (!heats.length) {        // not on the scorer yet: the heats from the programme
        const n = Meet.heatCount(it) || 1, round = n > 1 && ['Final', 'Timed final'].includes(it.round) ? (s.kind === 'field' ? 'Qualification' : 'Heat') : (it.round || 'Final');
        heats = Array.from({ length: n }, (_, i) => ({ id: `${it.id}-h${i + 1}`, label: Athletics.roundLabel(round, n > 1 ? String(i + 1) : ''), live: false, wind: '', kind: s.kind, complete: false, hasResults: false,
          rows: (it.athletes || []).filter((a) => n === 1 || String(a.heat || '1') === String(i + 1)).sort((a, b) => (Number(a.lane) || 99) - (Number(b.lane) || 99)).map((a) => row(a)) }));
      }
      const on = heats.some((h) => h.live);
      return { id: it.id, num: s.num, name: s.name, age: s.age, area: s.area, time: s.time, kind: s.kind, status: on && s.status !== 'Finished' ? 'Currently live' : s.status, athletes: s.athletes, heats };
    });
    for (const e of evs.filter((x) => !x.prog)) {
      const h = heatOf(e);
      items.push({ id: e.id, num: e.num || '', name: e.name || '', age: e.age || '', area: e.area || '', time: e.time || '', kind: h.kind, status: h.live ? 'Currently live' : h.complete ? 'Finished' : 'Upcoming', athletes: h.rows.length, heats: [h] });
    }
    return { events: items, live: items.some((x) => x.status === 'Currently live') };
  }

  // a player's career for the stats bar before play (1.20.7): ten numbers, batting first for batters, bowling first for bowlers
  function careerBar(s) {
    if (!s) return [];
    const b = s.total.bat, w = s.total.bowl;
    const bat = [['RUNS', b.runs], ['HS', b.hs], ['AVG', b.avg], ['SR', b.sr], ['100S', b.hundreds], ['50S', b.fifties]];
    const bowl = [['WKTS', w.wkts], ['BEST', w.bb], ['ECON', w.econ], ['AVG', w.avg]];
    const list = s.kind === 'bowl' ? [['MAT', s.matches], ...bowl, ['SR', w.sr], ['5W', w.fivew], ['RUNS', b.runs], ['HS', b.hs], ['BAT SR', b.sr]] : s.kind === 'bat' ? [['MAT', s.matches], ...bat, ['4S', b.fours], ['6S', b.sixes], ['NO', b.no]] : [['MAT', s.matches], ...bat.slice(0, 4), ['WKTS', w.wkts], ['BEST', w.bb], ['ECON', w.econ], ['100S', b.hundreds], ['50S', b.fifties]];
    return list.slice(0, 10).map(([k, v]) => [k, String(v)]);
  }

  async function build(fid) {
    const f = await get(fid);
    if (!f || f.type !== 'fixture' || !(await isPublic(f))) return null;
    const d = f.data, now = Date.now();
    let teams = [{}, {}]; try { teams = await app.domain.snapshotTeams(d); } catch { /* teams gone */ }
    const comp = await get(d.competition), venue = await get(d.venue);
    const sum = d.result || Scoring.summary(d.live);
    const out = {
      id: f.id, name: d.name || d.autoName || '', sport: d.sport || '', date: d.startDate || '', time: d.startTime || '', status: d.status || 'Upcoming',
      competition: comp ? [comp.data.name, comp.data.season].filter(Boolean).join(' ') : '', venue: venue ? [venue.data.name, venue.data.city].filter(Boolean).join(', ') : '',
      description: String(d.description || (comp && comp.data.description) || '').trim(),   // the match's own, else its competition's (1.17.3)
      teams: teams.slice(0, 2).map((t, i) => ({ id: [d.team1, d.team2][i] || '', name: t.name || '', short: t.short || '', logo: t.logo || '', color: t.color1 || '' })),
      score: sum && sum.started ? (sum.kind === 'cricket' ? String(sum.text || '').split(' | ') : [String(sum.a), String(sum.b)]) : null,
      period: sum && sum.started ? sum.period || '' : '', commentators: String(d.commentators || '').split('\n').map((x) => x.trim()).filter(Boolean),
      officials: String(d.officials || '').split('\n').map((x) => x.trim()).filter(Boolean), updated: f.updatedAt || '',
    };
    try {
      if (d.live && d.live.kind === 'cricket' && d.live.match) Object.assign(out, cricketPart(d.live));
      else if (d.live && d.live.kind === 'sport' && d.live.setup && d.live.setup.sport) Object.assign(out, sportPart(d.live, now));
    } catch (e) { out.error = 'The match details could not be read'; }
    if (/athlet/i.test(String(d.sport || '')) || (Array.isArray(d.programme) && d.programme.length)) { try { out.meet = meetPart(d); } catch (e) { out.meet = null; } }
    // replays by moment: a recording of a stream showing this match that covers the moment → watch from 10 s before it
    if (out.timeline && out.timeline.some((x) => x.t) && app.streaming && !app.isLocal) {
      try {
        const recs = [];
        for (const p of await app.streaming.allStreams(f.team)) {
          if (!(p.fixtureId === f.id || (!p.fixtureId && (p.data.fixtures || []).some((r) => r && r.fixture === f.id))) || !p.data.streamSlug || p.data.streamVod === false) continue;
          for (const v of app.streaming.videosOf(p.data.streamSlug)) { const s0 = Date.parse(v.start); if (s0) recs.push({ slug: p.data.streamSlug, start: v.start, from: s0, to: s0 + (Number(v.duration) || 0) * 1000 }); }
        }
        for (const x of out.timeline) {
          const r = x.t && recs.find((y) => x.t >= y.from && x.t <= y.to);
          if (r) x.replay = `/watch/${r.slug}?v=${encodeURIComponent(r.start)}&at=${Math.max(0, Math.round((x.t - r.from) / 1000) - 10)}`;
        }
      } catch { /* no replays */ }
    }
    for (const x of out.timeline || []) delete x.t;
    const org = await get(f.team);
    out.players_public = !!(org && org.data.publicPlayers);
    // the squads as player cards (1.20.5): the team sheet for this match when there is one, else the squad
    if (out.players_public) {
      out.squads = [];
      for (const [i, t] of teams.slice(0, 2).entries()) {
        const sq = await get([d.team1, d.team2][i]), ps = [];
        for (const r of t.players || []) {
          const p = await get(r.id);
          if (!p || p.deleted || p.type !== 'player') continue;
          ps.push({ id: p.id, first: String(p.data.name || '').trim(), last: String(p.data.surname || '').trim(), image: r.image || p.data.image || '', number: r.number || '', position: r.position || '', captain: !!r.captain,
            tags: (Array.isArray(p.data.tags) ? p.data.tags : String(p.data.tags || '').split(',')).map((x) => String(x).trim()).filter(Boolean).slice(0, 6), stats: ((s) => (s ? s.head : []))(Career.summary(p)), career: careerBar(Career.summary(p)), careerComp: ((s) => (s ? s.competition : ''))(Career.summary(p)) });
        }
        if (ps.length) out.squads.push({ id: sq ? sq.id : '', name: t.full || t.name || '', logo: t.logo || '', color: t.color1 || '', color2: t.color2 || '', players: ps });
      }
    }
    return out;
  }

  // the match to show under a stream: the one asked for, else the one that is live, else the first of the production
  async function forStream(prod, matchId) {
    const ids = prod.fixtureId ? [prod.fixtureId] : (prod.data.fixtures || []).map((r) => r && r.fixture).filter(Boolean);
    if (matchId && ids.includes(matchId)) return matchId;
    for (const id of ids) { const f = await get(id); if (f && f.data.status === 'Live') return id; }
    return ids[0] || '';
  }

  return { build, isPublic, forStream };
}

module.exports = { makeMatchCentre };
