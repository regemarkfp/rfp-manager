'use strict';
// Career numbers kept on a player (1.20.3): player.data.careerStats = one row per competition season, typed in or
// imported (e.g. from a league's website). summary() adds them up the way cricket does: averages from dismissals,
// strike rates from balls, best bowling by wickets then fewest runs, overs from balls.
const n = (v) => { const x = Number(String(v === undefined || v === null ? '' : v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(x) ? x : 0; };
const fix = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–');
const overs = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? '.' + (balls % 6) : ''}`;
const bbParse = (s) => { const m = /^(\d+)\s*[\/-]\s*(\d+)$/.exec(String(s || '').trim()); return m ? [Number(m[1]), Number(m[2])] : null; };
const better = (a, b) => (!b ? a : !a ? b : a[0] > b[0] || (a[0] === b[0] && a[1] < b[1]) ? a : b);
const hsNum = (s) => n(String(s || '').replace('*', ''));

function rows(p) {
  const list = Array.isArray(p) ? p : p && p.data && Array.isArray(p.data.careerStats) ? p.data.careerStats : [];
  return list.filter((r) => r && (String(r.season || '').trim() || String(r.team || '').trim()))
    .map((r) => {
      const runs = n(r.runs), outs = r.outs !== undefined && r.outs !== '' ? n(r.outs) : null;
      return { competition: String(r.competition || '').trim(), season: String(r.season || '').trim(), team: String(r.team || '').trim(),
        m: n(r.m), no: n(r.no), runs, hs: String(r.hs || '').trim(), bf: n(r.bf), hundreds: n(r.hundreds), fifties: n(r.fifties), fours: n(r.fours), sixes: n(r.sixes), outs,
        bm: n(r.bm || r.m), balls: n(r.balls), rc: n(r.rc), wkts: n(r.wkts), bb: String(r.bb || '').trim(), fivew: n(r.fivew), avgGiven: n(r.avg) };
    })
    .filter((r) => r.m > 0 || r.runs > 0 || r.balls > 0)                       // a season not played yet (0 matches) is left out
    .sort((a, b) => String(b.season).localeCompare(String(a.season)) || a.competition.localeCompare(b.competition));
}

// dismissals in a season: given, or worked back from the average the league printed
const outsOf = (r) => (r.outs !== null ? r.outs : r.avgGiven > 0 ? Math.round(r.runs / r.avgGiven) : 0);

function line(r) {
  const outs = outsOf(r), bb = bbParse(r.bb);
  return {
    competition: r.competition, season: r.season, team: r.team,
    bat: { m: r.m, no: r.no, runs: r.runs, hs: r.hs || '0', avg: outs ? fix(r.runs / outs) : r.runs ? '–' : '0.00', bf: r.bf, sr: r.bf ? fix((r.runs / r.bf) * 100) : '0.00', hundreds: r.hundreds, fifties: r.fifties, fours: r.fours, sixes: r.sixes },
    bowl: { m: r.bm, balls: r.balls, overs: overs(r.balls), runs: r.rc, wkts: r.wkts, bb: bb ? `${bb[0]}/${bb[1]}` : '–', avg: r.wkts ? fix(r.rc / r.wkts) : '–', econ: r.balls ? fix((r.rc / r.balls) * 6) : '–', sr: r.wkts ? fix(r.balls / r.wkts, 1) : '–', fivew: r.fivew },
  };
}

function summary(p, { competition = '' } = {}) {
  const all = rows(p).filter((r) => !competition || r.competition.toLowerCase() === String(competition).toLowerCase());
  if (!all.length) return null;
  const t = all.reduce((a, r) => {
    a.m += r.m; a.no += r.no; a.runs += r.runs; a.bf += r.bf; a.hundreds += r.hundreds; a.fifties += r.fifties; a.fours += r.fours; a.sixes += r.sixes; a.outs += outsOf(r);
    if (hsNum(r.hs) > hsNum(a.hs) || (hsNum(r.hs) === hsNum(a.hs) && /\*/.test(r.hs))) a.hs = r.hs;
    a.balls += r.balls; a.rc += r.rc; a.wkts += r.wkts; a.fivew += r.fivew; a.bb = better(bbParse(r.bb) && bbParse(r.bb)[0] ? bbParse(r.bb) : null, a.bb);
    return a;
  }, { m: 0, no: 0, runs: 0, bf: 0, hundreds: 0, fifties: 0, fours: 0, sixes: 0, outs: 0, hs: '', balls: 0, rc: 0, wkts: 0, fivew: 0, bb: null });
  const total = line({ ...t, bm: t.m, bb: t.bb ? t.bb.join('/') : '', avgGiven: 0, season: '', competition: '', team: '' });
  const comps = [...new Set(all.map((r) => r.competition).filter(Boolean))];
  // what the player is known for: decides the headline numbers on cards and graphics
  const bats = t.runs >= 100 || t.runs >= t.wkts * 20, bowls = t.wkts >= 5 || t.balls >= 120;
  const kind = bats && bowls ? 'all' : bowls ? 'bowl' : 'bat';
  const head = [];
  if (kind !== 'bowl') head.push({ k: 'RUNS', v: t.runs.toLocaleString('en-ZA').replace(/\s/g, ',') }, { k: 'SR', v: total.bat.sr });
  if (kind !== 'bat') head.push({ k: 'WKTS', v: String(t.wkts) }, { k: 'ECON', v: total.bowl.econ });
  return { competition: comps.length === 1 ? comps[0] : '', seasons: all.map(line), total, matches: t.m, kind, head: kind === 'all' ? [head[0], head[2]] : head };
}

// one line for TV graphics, e.g. "SA20 CAREER  1,276 RUNS  SR 135.20  ·  18 WKTS  ECON 7.21"
function tvLine(s) {
  if (!s) return '';
  const b = s.total.bat, w = s.total.bowl, parts = [];
  if (s.kind !== 'bowl') parts.push(`${b.runs.toLocaleString('en-ZA').replace(/\s/g, ',')} RUNS  SR ${b.sr}`);
  if (s.kind !== 'bat') parts.push(`${w.wkts} WKTS  ECON ${w.econ}`);
  return `${(s.competition || '').toUpperCase()} CAREER  ${s.matches} M  ${parts.join('  ·  ')}`.replace(/^ CAREER/, 'CAREER').trim();
}

module.exports = { rows, summary, tvLine, line };
