'use strict';
// Graphics playout (ported from CricketCG's GraphicsController / GraphicsCatalog / SportGraphics).
// Every graphic's data is a flat key -> text map. It goes to CasparCG over AMCP (CG ADD / UPDATE / STOP / NEXT /
// INVOKE), is mirrored to the browser output pages, and live graphics are refreshed whenever the score changes.
// On top of that: countdown, log table, fixtures and adverts for productions.
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const Cricket = require('../shared/cricket');
const Schema = require('../shared/schema');
const Scoring = require('../shared/scoring');
const CF = require('../shared/cricketfield');
const Career = require('./career');
const Brackets = require('../shared/brackets');
const { Chess } = require('../shared/vendor/chess');
const { Amcp, cmd, quote } = require('./amcp');
const { detId, log, fail } = require('./util');
const actor = require('./actor');

const up = (s) => String(s === undefined || s === null ? '' : s).toUpperCase();
const txt = (v) => (v === undefined || v === null ? '' : v === true ? '1' : v === false ? '' : String(v));
// Small helper to build flat string maps.
class D { set(k, v) { this[k] = txt(v); return this; } }
// black or white, whichever reads on a colour (1.21.13, for CG Motion templates that cannot work it out themselves)
const textOn = (h) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(h || '')); if (!m) return '#ffffff'; const l = (x) => { x = parseInt(x, 16) / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * l(m[1]) + 0.7152 * l(m[2]) + 0.0722 * l(m[3]) > 0.4 ? '#111111' : '#ffffff'; };
const last = (a, f) => { for (let i = a.length - 1; i >= 0; i--) if (!f || f(a[i])) return a[i]; return null; };
const joinDot = (...p) => p.filter((x) => String(x || '').trim()).join('  ·  ');

// ============================================================================ cricket builders
function addTeam(d, prefix, t) { d.set(`${prefix}_name`, t.name).set(`${prefix}_short`, t.shortName).set(`${prefix}_logo`, t.logo).set(`${prefix}_color1`, t.color1).set(`${prefix}_color2`, t.color2).set(`${prefix}_text`, textOn(t.color1)).set(`${prefix}_coach_photo`, t.coachPhoto || ''); }   // _text (1.21.13): black or white on the team colour
function common(c, layout) {
  const m = c.m, d = new D();
  d.set('layout', layout).set('tournament', m.tournament).set('match_title', String(m.matchTitle || '').trim() ? m.matchTitle : `${m.teamA.name} vs ${m.teamB.name}`)
    .set('match_number', m.matchNumber).set('venue', m.venue).set('city', m.city).set('format', m.format);
  addTeam(d, 'teamA', m.teamA); addTeam(d, 'teamB', m.teamB);
  d.set('status_text', c.s.statusText).set('toss_text', c.s.tossText).set('result_text', c.s.resultText);
  const dls = c.s.dls, showPar = dls.par !== null && m.dls.enabled && c.s.currentIndex === 1;
  d.set('dls_par', showPar ? dls.par : null).set('dls_diff', showPar ? dls.diff : null).set('dls_par_text', showPar ? dls.parText : '').set('dls_par_if_wicket', showPar ? dls.parIfWicket : null)
    .set('dls_target', dls.applied ? dls.target : null).set('dls_target_text', dls.applied ? dls.targetText : '').set('dls_applied', dls.applied);
  return d;
}
const cur = (c) => (c.s.currentIndex >= 0 && c.s.currentIndex < c.s.innings.length ? c.s.innings[c.s.currentIndex] : null);
function inn(c) {
  let i = c.p.innings === null || c.p.innings === undefined ? c.s.currentIndex : Number(c.p.innings);
  if (!(i >= 0 && i < c.s.innings.length)) i = c.s.innings.length - 1;
  return i >= 0 ? c.s.innings[i] : null;
}
function addInningsTeams(c, d, s) {
  if (!s) return;
  addTeam(d, 'bat', Cricket.team(c.m, s.battingTeam)); addTeam(d, 'bowl', Cricket.team(c.m, s.bowlingTeam));
  d.set('innings_no', s.number).set('innings_label', s.superOver ? 'SUPER OVER' : s.number === 1 ? '1ST INNINGS' : s.number === 2 ? '2ND INNINGS' : `INNINGS ${s.number}`)
    .set('runs', s.runs).set('wickets', s.wickets).set('score', s.score).set('score_dash', `${s.runs}-${s.wickets}`)
    .set('overs', s.overs).set('max_overs', s.maxBalls ? s.maxBalls / Math.max(1, c.m.ballsPerOver) : '').set('crr', s.runRate).set('extras', s.extras.total).set('extras_detail', s.extras.detail);
}
function lastBowlerId(c, s) {
  if (s.bowlerId) return s.bowlerId;
  const b = last(c.m.innings[s.index].balls, (x) => Cricket.isDelivery(x) && x.bowlerId);
  return b ? b.bowlerId : '';
}
// first name (light) and surname (bold) for Ruan's cards (1.21.14): "Faf du Plessis" → FAF / DU PLESSIS
const SURNAME_PARTICLES = /^(du|de|van|von|der|den|le|la|da|di|st\.?|mac|bin|al|ten|ter)$/i;
function nameParts(n) {
  const w = String(n || '').trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return ['', w[0] || ''];
  let i = w.length - 1;
  while (i > 1 && SURNAME_PARTICLES.test(w[i - 1])) i--;
  return [w.slice(0, i).join(' '), w.slice(i).join(' ')];
}
const firstOf = (n) => up(nameParts(n)[0]);
const flName = (n) => { const [a, b] = nameParts(n); return up(a) + '|' + up(b); };   // "FAF|DU PLESSIS": CG Motion rich text (light | bold)
const lastOf = (n, tv) => up(nameParts(n)[1] || tv || '');
function addBatter(d, p, b) {
  b = b || null;
  d.set(`${p}_name`, b && b.tvName).set(`${p}_fullname`, b && b.name).set(`${p}_runs`, b && b.runs).set(`${p}_balls`, b && b.balls).set(`${p}_fours`, b && b.fours).set(`${p}_sixes`, b && b.sixes)
    .set(`${p}_first`, b ? firstOf(b.name) : '').set(`${p}_last`, b ? lastOf(b.name, b.tvName) : '').set(`${p}_fl`, b ? flName(b.name || b.tvName) : '')
    .set(`${p}_runs_s`, b ? b.runs + star(b) : '').set(`${p}_bg`, b && (b.status === 'batting' || b.status === 'notout') ? '#bbbbbb' : '#ffffff')
    .set(`${p}_sr`, b && b.strikeRate).set(`${p}_onstrike`, !!(b && b.onStrike)).set(`${p}_status`, b && b.status).set(`${p}_howout`, b && b.howOut).set(`${p}_captain`, !!(b && b.captain)).set(`${p}_keeper`, !!(b && b.keeper));
}
// career numbers kept on the player (1.20.3, lib/career.js): <p>_career_* and <p>_career_line for lower thirds and profiles
function addCareer(d, c, p, id) {
  const s = c.career ? c.career(id) : null, b = s && s.total.bat, w = s && s.total.bowl;
  d.set(`${p}_career_line`, s ? Career.tvLine(s) : '').set(`${p}_career_comp`, s ? up(s.competition) : '').set(`${p}_career_matches`, s ? s.matches : '')
    .set(`${p}_career_runs`, b && b.runs).set(`${p}_career_hs`, b && b.hs).set(`${p}_career_avg`, b && b.avg).set(`${p}_career_sr`, b && b.sr).set(`${p}_career_100s`, b && b.hundreds).set(`${p}_career_50s`, b && b.fifties)
    .set(`${p}_career_wkts`, w && w.wkts).set(`${p}_career_bb`, w && w.bb).set(`${p}_career_econ`, w && w.econ).set(`${p}_career_bowl_avg`, w && w.avg);
  return d;
}
function addBowler(d, p, b) {
  b = b || null;
  d.set(`${p}_name`, b && b.tvName).set(`${p}_fullname`, b && b.name).set(`${p}_overs`, b && b.overs).set(`${p}_maidens`, b && b.maidens).set(`${p}_runs`, b && b.runs).set(`${p}_wickets`, b && b.wickets)
    .set(`${p}_first`, b ? firstOf(b.name) : '').set(`${p}_last`, b ? lastOf(b.name, b.tvName) : '').set(`${p}_fl`, b ? flName(b.name || b.tvName) : '')
    .set(`${p}_econ`, b && b.economy).set(`${p}_dots`, b && b.dots).set(`${p}_figures`, b ? b.figures : '').set(`${p}_analysis`, b ? `${b.overs}-${b.maidens}-${b.runs}-${b.wickets}` : '');
}
const atCrease = (s) => (s ? s.batting.filter((b) => b.status === 'batting').sort((a, b) => a.order - b.order) : []);
const ordinal = (n) => (n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`);
const star = (b) => (b.status === 'batting' || b.status === 'notout' ? '*' : '');
const venueLine = (m) => up([m.venue, m.city].filter((x) => String(x || '').trim()).join(', '));

// ---- field placings, shots, wagon wheels (1.11.7): coordinates on the ground drawing of shared/cricketfield.js
// (circle of radius 1, striker at the bottom end, x > 0 = a right-hander's off side), as numbers with 3 decimals
function addLastBall(d, s) {
  const lb = s && s.lastBall;
  d.set('last_ball_text', lb ? lb.text : '').set('last_ball_what', lb ? lb.what : '').set('last_ball_region', lb ? lb.region : '').set('last_ball_over', lb ? lb.over : '')
    .set('last_ball_bowler', lb ? lb.bowler : '').set('last_ball_batter', lb ? lb.batter : '');
  const sh = lb && lb.shot ? s.shots.find((x) => x.seq === lb.seq) : null;
  d.set('last_shot_x', sh ? sh.x : '').set('last_shot_y', sh ? sh.y : '').set('last_shot_runs', sh ? sh.runs : '').set('last_shot_boundary', sh ? sh.boundary : '');
}
function addField(d, s) {
  const f = s && s.field, list = f ? f.positions : [];
  d.set('striker_y', CF.STRIKER_Y).set('circle_r', CF.CIRCLE).set('field_name', f ? f.name : '').set('field_count', list.length).set('field_outside', f ? f.outside : '')
    .set('field_since', f ? f.since : '').set('field_left', f ? f.left : false);
  for (let i = 0; i < 11; i++) { const p = list[i] || null; d.set(`f${i + 1}_x`, p && p.x).set(`f${i + 1}_y`, p && p.y).set(`f${i + 1}_label`, p ? up(p.label) : '').set(`f${i + 1}_key`, p && p.k).set(`f${i + 1}_deep`, !!(p && p.deep)); }
  return d;
}
// a wagon wheel's lines w1… (up to 150) and its numbers
function addWagon(d, shots, left) {
  const list = shots.slice(-150);
  d.set('shots', list.length).set('wagon_left', !!left);
  list.forEach((x, i) => d.set(`w${i + 1}_x`, x.x).set(`w${i + 1}_y`, x.y).set(`w${i + 1}_runs`, x.runs).set(`w${i + 1}_boundary`, x.boundary));
  const n = (f) => shots.filter(f).length, z = CF.zones(shots, left), runs = shots.reduce((t, x) => t + x.runs, 0);
  const pct = (v) => (runs ? Math.round((v * 100) / runs) + '%' : '');
  d.set('wagon_runs', runs).set('wagon_ones', n((x) => x.runs === 1)).set('wagon_twos', n((x) => x.runs === 2)).set('wagon_threes', n((x) => x.runs === 3))
    .set('wagon_fours', n((x) => x.boundary && x.runs === 4)).set('wagon_sixes', n((x) => x.boundary && x.runs === 6))
    .set('wagon_off', z.off).set('wagon_leg', z.leg).set('wagon_off_pct', pct(z.off)).set('wagon_leg_pct', pct(z.leg)).set('wagon_straight', z.straight).set('wagon_behind', z.behind);
  return d;
}
// the batter a wagon wheel / milestone is about: the one chosen, else the last to reach 50 / 100, else the striker
function wagonBatter(c, s) {
  if (!s) return null;
  if (c.p.playerId) return s.batting.find((x) => x.playerId === c.p.playerId) || last(c.s.innings.flatMap((x) => x.batting), (x) => x.playerId === c.p.playerId);
  return s.batting.find((x) => x.playerId === s.strikerId) || last(s.batting) || null;
}

// a team name on two lines for Ruan's fixture: "JOBURG / SUPER KINGS", "MI / CAPE TOWN"; one word stays on the second line
function twoLines(n) { const w = up(n).trim().split(/\s+/).filter(Boolean); return w.length < 2 ? ['', w[0] || ''] : [w[0], w.slice(1).join(' ')]; }
const CB = {
  // FOURS / SIXES THIS MATCH (1.21.14, Ruan's TOURNAMENT_NUMBERS design): label1 / label2 / value (line1 / line2 for plain lower thirds)
  matchBoundaries: (kind) => (c) => {
    const n = c.s.innings.reduce((t, s) => t + s.batting.reduce((a, b) => a + (Number(b[kind]) || 0), 0), 0);
    const word = kind === 'sixes' ? 'SIXES' : 'FOURS';
    return common(c, 'numbers').set('label1', 'THIS MATCH').set('label2', word).set('value', n).set('line1', word + ' THIS MATCH').set('line2', n);
  },
  scoreBug(c) {
    const d = common(c, 'bug'), s = cur(c) || last(c.s.innings);
    d.set('strip_text', c.strip);
    if (!s) return d.set('score', '').set('overs', '');
    addInningsTeams(c, d, s);
    addBatter(d, 'striker', s.batting.find((b) => b.playerId === s.strikerId)); addBatter(d, 'nonstriker', s.batting.find((b) => b.playerId === s.nonStrikerId));
    let ac = atCrease(s);
    // a batter just out stays in his place (greyed by the score bar) until the next one walks in (1.21.2)
    const lwOut = last(s.fow), outB = lwOut && ac.length < 2 && !s.complete ? s.batting.find((b) => b.playerId === lwOut.playerId) : null;
    if (outB && !ac.includes(outB)) ac = ac.concat(outB).sort((a, b) => a.order - b.order);
    addBatter(d, 'bat1', ac[0]); addBatter(d, 'bat2', ac[1]);
    const bid = lastBowlerId(c, s);
    addBowler(d, 'bowler', s.bowling.find((b) => b.playerId === bid));
    // his over is done and the next bowler is not chosen yet: the score bar greys him (1.21.2)
    const lastDel = last(c.m.innings[s.index].balls, (x) => Cricket.isDelivery(x) && x.bowlerId);
    d.set('bowler_done', !!(s.overComplete && bid && (!s.bowlerId || (lastDel && s.bowlerId === lastDel.bowlerId))));
    d.set('this_over', s.thisOver.join(' ')).set('this_over_runs', s.thisOverRuns);
    for (let i = 0; i < 10; i++) d.set(`ball${i + 1}`, i < s.thisOver.length ? s.thisOver[i] : '');
    addLastBall(d, s);
    d.set('field_name', s.field ? s.field.name : '').set('field_outside', s.field ? s.field.outside : '');
    d.set('last_ball', s.lastBallLabel).set('target', s.target).set('runs_needed', s.runsNeeded).set('balls_remaining', s.ballsRemaining).set('rrr', s.requiredRate).set('projected', s.projectedScore)
      .set('need_text', s.target !== null ? c.s.statusText : '').set('powerplay', s.powerplayName || '').set('free_hit', s.freeHit ? 'FREE HIT' : '');
    const p = last(s.partnerships, (x) => x.current), lw = last(s.fow);
    d.set('partnership', p ? `${p.runs} (${p.balls})` : '').set('last_wicket', lw ? `${lw.name} ${lw.playerRuns}` : '');
    const lwb = lw ? s.batting.find((b) => b.playerId === lw.playerId) : null;   // the score bars show the out batter's balls too
    d.set('lw_text', '');                                   // the white strip under the score, typed by the operator (1.21.2)
    d.set('lw_name', lw ? lw.name : '').set('lw_runs', lw ? lw.playerRuns : '').set('lw_balls', lwb ? lwb.balls : '');
    // CG Motion score bar (1.21.14): the white strip as rich text (light | bold | light), the tags as on / off
    const typed = String(c.strip || '').trim();
    d.set('lw_rich', typed ? '|' + up(typed) : lw ? `LAST WICKET:|${up(lw.name)} ${lw.playerRuns}|${lwb ? lwb.balls : ''}` : p ? `PARTNERSHIP:|${p.runs} (${p.balls})` : '');
    const pp = up(s.powerplayName || '').trim();
    d.set('powerplay_on', pp ? '1' : '0').set('powerplay_label', pp === 'P' || pp === 'PP' ? 'POWERPLAY' : /^P\d$/.test(pp) ? 'POWERPLAY ' + pp.slice(1) : pp).set('free_hit_on', s.freeHit ? '1' : '0');
    d.set('bat1_strike', d.bat1_onstrike === '1' ? '1' : '0').set('bat2_strike', d.bat2_onstrike === '1' ? '1' : '0');
    const prev = s.index > 0 ? c.s.innings[s.index - 1] : null;
    return d.set('prev_team_short', prev ? prev.battingTeamShort : '').set('prev_score', prev ? prev.score : '');
  },
  matchIntro: (c) => common(c, 'intro').set('sport', 'CRICKET')
    .set('teamA_l1', twoLines(c.m.teamA.name)[0]).set('teamA_l2', twoLines(c.m.teamA.name)[1]).set('teamB_l1', twoLines(c.m.teamB.name)[0]).set('teamB_l2', twoLines(c.m.teamB.name)[1]).set('title', c.m.tournament).set('subtitle', String(c.m.matchNumber || '').trim() ? `MATCH ${c.m.matchNumber}` : '').set('line1', up(`${c.m.teamA.name} v ${c.m.teamB.name}`)).set('line2', venueLine(c.m)),
  matchIntroLt: (c) => common(c, 'versus').set('line1', up(`${c.m.teamA.name} V ${c.m.teamB.name}`)).set('line2', up(c.m.tournament)),
  venueLt: (c) => common(c, 'text').set('line1', 'LIVE FROM').set('line2', venueLine(c.m)),
  tossLt(c) {
    const w = c.m.toss.winner ? Cricket.team(c.m, c.m.toss.winner) : null;
    return common(c, 'toss').set('line1', 'TOSS').set('line2', c.s.tossText).set('winner_name', w && w.name).set('winner_logo', w && w.logo).set('decision', c.m.toss.decision === 'bat' ? 'BAT' : c.m.toss.decision === 'field' ? 'FIELD' : '');
  },
  statusLt(c) {
    const d = common(c, 'status'), s = cur(c);
    addInningsTeams(c, d, s);
    d.set('line1', s ? up(`${s.battingTeamName} ${s.score} (${s.overs} OV)`) : up(c.m.tournament)).set('line2', c.s.statusText);
    if (s) d.set('target', s.target).set('runs_needed', s.runsNeeded).set('balls_remaining', s.ballsRemaining).set('rrr', s.requiredRate).set('projected', s.projectedScore);
    return d;
  },
  dlsParLt(c) {
    const d = common(c, 'text'), dls = c.s.dls;
    addInningsTeams(c, d, cur(c));
    return d.set('line1', 'DLS PAR SCORE').set('line2', dls.par === null ? '' : dls.parText + (dls.parIfWicket !== null ? `  ·  PAR ${dls.parIfWicket} IF A WICKET FALLS` : ''));
  },
  dlsTargetLt(c) {
    const d = common(c, 'text'), s = c.s.innings.length > 1 ? c.s.innings[1] : null;
    addInningsTeams(c, d, s || cur(c));
    const t = s ? up(Cricket.team(c.m, s.battingTeam).name) : '';
    return d.set('line1', 'REVISED TARGET (DLS)').set('line2', !s || s.target === null ? c.s.dls.targetText : `${t} NEED ${s.target} TO WIN FROM ${s.maxBalls / Math.max(1, c.m.ballsPerOver)} OVERS`);
  },
  // the other innings at the same stage (1.21.9): "SA WERE 32-3 AFTER 4 OVERS"
  comparisonLt(c) {
    const d = common(c, 'text'), s = cur(c), i = c.s.currentIndex, prev = i > 0 ? c.s.innings[i - 1] : null;
    addInningsTeams(c, d, s);
    const n = s ? Math.floor(parseFloat(s.overs) || 0) : 0, o = prev && n ? (prev.overList || [])[n - 1] : null;
    if (!o) return d.set('line1', 'AT THIS STAGE').set('line2', prev ? up(`${prev.battingTeamName} ${prev.score} (${prev.overs} OV)`) : '');
    const now = (s.overList || [])[n - 1];
    return d.set('line1', `AFTER ${n} OVER${n === 1 ? '' : 'S'}`).set('line2', up(`${prev.battingTeamShort || prev.battingTeamName} WERE ${o.cumulative}-${o.cumulativeWickets}` + (now ? `  ·  ${s.battingTeamShort || s.battingTeamName} ${now.cumulative}-${now.cumulativeWickets}` : '')))
      .set('compare_overs', n).set('compare_runs', o.cumulative).set('compare_wickets', o.cumulativeWickets);
  },
  resultLt: (c) => common(c, 'result').set('line1', 'RESULT').set('line2', c.s.resultText || c.s.statusText),
  matchSummary: (layout) => (c) => {
    const d = common(c, layout);
    d.set('title', layout === 'innings_break' ? 'INNINGS BREAK' : 'MATCH SUMMARY').set('innings_count', c.s.innings.length);
    for (let n = 0; n < 4; n++) {
      const p = `in${n + 1}`, s = c.s.innings[n] || null, t = s ? Cricket.team(c.m, s.battingTeam) : null;
      d.set(`${p}_team`, t && t.name).set(`${p}_short`, t && t.shortName).set(`${p}_logo`, t && t.logo).set(`${p}_score`, s && s.score).set(`${p}_overs`, s && s.overs).set(`${p}_label`, s ? `${s.overs} OVERS` : '');
      const bats = s ? s.batting.slice().sort((a, b) => (b.runs - a.runs) || (a.balls - b.balls)).slice(0, 3) : [];
      const bowls = s ? s.bowling.slice().sort((a, b) => (b.wickets - a.wickets) || (a.runs - b.runs)).slice(0, 3) : [];
      for (let k = 0; k < 3; k++) {
        const b = bats[k], w = bowls[k];
        d.set(`${p}_bat${k + 1}_name`, b && b.tvName).set(`${p}_bat${k + 1}_runs`, b ? b.runs + star(b) : '').set(`${p}_bat${k + 1}_balls`, b && b.balls)
          .set(`${p}_bowl${k + 1}_name`, w && w.tvName).set(`${p}_bowl${k + 1}_fig`, w && w.figures).set(`${p}_bowl${k + 1}_overs`, w && w.overs);
      }
    }
    return d.set('footer', c.s.statusText);
  },
  chart: (layout) => (c) => {
    const d = common(c, layout);
    d.set('title', layout === 'worm' ? 'THE WORM' : 'MANHATTAN').set('max_overs', c.m.oversPerInnings || '');
    const only = layout === 'manhattan' ? inn(c) : null;
    let slot = 0;
    for (const s of c.s.innings) {
      if (only && s.index !== only.index) continue;
      if (++slot > 2) break;
      const p = `in${slot}`, t = Cricket.team(c.m, s.battingTeam);
      d.set(`${p}_team`, t.name).set(`${p}_short`, t.shortName).set(`${p}_color`, t.color1).set(`${p}_score`, s.score).set(`${p}_overs_played`, s.overs)
        .set(`${p}_runs_per_over`, s.overList.map((o) => o.runs).join(',')).set(`${p}_cumulative`, s.overList.map((o) => o.cumulative).join(',')).set(`${p}_wickets_per_over`, s.overList.map((o) => o.wickets).join(','));
    }
    // 1.21.13: the same as one chart field for CG Motion charts – "EAG: 14, 20w, 34 …" a line per innings (w = a wicket in that over), colours in chart_c1 / chart_c2
    const lines = [];
    for (let k = 1; k <= Math.min(2, slot); k++) {
      const vals = String(d[`in${k}_${layout === 'worm' ? 'cumulative' : 'runs_per_over'}`] || '').split(',').filter((x) => x !== ''), wk = String(d[`in${k}_wickets_per_over`] || '').split(',');
      lines.push(`${d[`in${k}_short`] || 'INNINGS ' + k}: ${(layout === 'worm' ? ['0'] : []).concat(vals.map((v, i) => v + 'w'.repeat(Number(wk[i]) || 0))).join(', ')}`);
      d.set(`chart_c${k}`, d[`in${k}_color`]);
    }
    // innings joined with ';' (1.21.16): CasparCG hands the data to the template as a JavaScript string without escaping a
    // backslash, so the JSON's \n turned into a real line break and the template could not read any of the data (the worm showed empty)
    return d.set('chart', lines.join('; ')).set('series_count', Math.min(2, slot));
  },
  battingCard(c) {
    const d = common(c, 'batting_card'), s = inn(c), rows = s ? s.batting : [];
    addInningsTeams(c, d, s);
    d.set('title', 'BATTING');
    for (let i = 0; i < 11; i++) { addBatter(d, `b${i + 1}`, rows[i]); d.set(`b${i + 1}_on`, rows[i] ? '1' : '0'); }   // _on (1.21.13): a row is there – CG Motion templates show / hide it
    return d.set('rows', rows.length).set('yet_to_bat', s ? s.yetToBat.map((x) => x.tvName).join(', ') : '').set('fow_text', s ? s.fow.map((f) => `${f.wicket}-${f.score} (${f.name}, ${f.over})`).join('  ') : '')
      .set('total_line', s ? `TOTAL ${s.score} (${s.overs} OVERS, RR ${s.runRate})` : '').set('footer', c.s.statusText);
  },
  bowlingCard(c) {
    const d = common(c, 'bowling_card'), s = inn(c), rows = s ? s.bowling : [];
    addInningsTeams(c, d, s);
    d.set('title', 'BOWLING');
    for (let i = 0; i < 11; i++) { addBowler(d, `w${i + 1}`, rows[i]); d.set(`w${i + 1}_on`, rows[i] ? '1' : '0'); }
    return d.set('rows', rows.length).set('footer', c.s.statusText);
  },
  batterLt(c) {
    const d = common(c, 'batter'), s = inn(c);
    addInningsTeams(c, d, s);
    const id = c.p.playerId || (s && s.strikerId);
    const b = s ? s.batting.find((x) => x.playerId === id) || last(c.s.innings.flatMap((x) => x.batting), (x) => x.playerId === id) : null;
    addBatter(d, 'player', b); addCareer(d, c, 'player', b && b.playerId);
    const p = Cricket.findPlayer(c.m, b && b.playerId), t = p ? Cricket.team(c.m, Cricket.teamKeyOf(c.m, p.id) || 'A') : null;
    return d.set('player_team', t && t.name).set('player_logo', t && t.logo).set('player_photo', p && p.photo).set('line1', b && b.tvName)
      .set('line2', b ? `${b.runs}${star(b)} (${b.balls})   4s ${b.fours}   6s ${b.sixes}   SR ${b.strikeRate}` : '');
  },
  battersLt(c) {
    const d = common(c, 'batters'), s = cur(c), ac = atCrease(s);
    addInningsTeams(c, d, s);
    addBatter(d, 'bat1', ac[0]); addBatter(d, 'bat2', ac[1]);
    const p = s ? last(s.partnerships, (x) => x.current) : null;
    return d.set('partnership', p ? `PARTNERSHIP ${p.runs} (${p.balls})` : '');
  },
  addPartnership(d, x, p, m) {
    p = p || null;
    // 1.21.15: names as FIRST|LAST and each batter's share of the partnership's runs (0–1) for the slanted bar graphs
    const full = (id, tv) => { const pl = m && id ? Cricket.findPlayer(m, id) : null; return pl && pl.name ? flName(pl.name) : '|' + up(tv || ''); };
    const tot = p ? (Number(p.batter1Runs) || 0) + (Number(p.batter2Runs) || 0) : 0, share = (r) => (tot ? ((Number(r) || 0) / tot).toFixed(3) : '0.5');
    d.set(`${x}_b1_fl`, p ? full(p.batter1Id, p.batter1Name) : '').set(`${x}_b2_fl`, p ? full(p.batter2Id, p.batter2Name) : '')
      .set(`${x}_b1_part`, p ? share(p.batter1Runs) : '0').set(`${x}_b2_part`, p ? share(p.batter2Runs) : '0')
      .set(`${x}_b1_pct`, p ? Math.round(Number(share(p.batter1Runs)) * 100) + '%' : '').set(`${x}_b2_pct`, p ? (100 - Math.round(Number(share(p.batter1Runs)) * 100)) + '%' : '');
    d.set(`${x}_wicket`, p && p.forWicket).set(`${x}_runs`, p && p.runs).set(`${x}_balls`, p && p.balls).set(`${x}_b1_name`, p && p.batter1Name).set(`${x}_b1_runs`, p && p.batter1Runs).set(`${x}_b1_balls`, p && p.batter1Balls)
      .set(`${x}_b2_name`, p && p.batter2Name).set(`${x}_b2_runs`, p && p.batter2Runs).set(`${x}_b2_balls`, p && p.batter2Balls);
  },
  partnershipLt(c) {
    const d = common(c, 'partnership'), s = cur(c), p = s ? last(s.partnerships) : null;
    addInningsTeams(c, d, s);
    CB.addPartnership(d, 'p', p, c.m);
    return d.set('line1', p ? `${ordinal(p.forWicket)} WICKET PARTNERSHIP` : 'PARTNERSHIP')
      .set('line2', p ? `${p.runs} RUNS (${p.balls} BALLS)   ${p.batter1Name} ${p.batter1Runs} (${p.batter1Balls})   ${p.batter2Name} ${p.batter2Runs} (${p.batter2Balls})` : '');
  },
  partnershipsFs(c) {
    const d = common(c, 'partnerships'), s = inn(c), rows = s ? s.partnerships : [];
    addInningsTeams(c, d, s);
    d.set('title', 'PARTNERSHIPS');
    // bar graphs (1.21.15): p{n}_share = the partnership's runs against the biggest one, p{n}_b1_share = batter 1's part of that
    const most = Math.max(1, ...rows.slice(0, 10).map((r) => Number(r.runs) || 0));
    for (let i = 0; i < 10; i++) {
      const r = rows[i];
      CB.addPartnership(d, `p${i + 1}`, r, c.m); d.set(`p${i + 1}_on`, r ? '1' : '0');
      d.set(`p${i + 1}_share`, r ? ((Number(r.runs) || 0) / most).toFixed(3) : '0').set(`p${i + 1}_b1_share`, r ? ((Number(r.batter1Runs) || 0) / most).toFixed(3) : '0');
    }
    return d.set('rows', Math.min(10, rows.length));
  },
  fowFs(c) {
    const d = common(c, 'fow'), s = inn(c), rows = s ? s.fow : [];
    addInningsTeams(c, d, s);
    d.set('title', 'FALL OF WICKETS');
    for (let i = 0; i < 10; i++) { const f = rows[i] || null; d.set(`f${i + 1}_on`, f ? '1' : '0').set(`f${i + 1}_wicket`, f && f.wicket).set(`f${i + 1}_score`, f && f.score).set(`f${i + 1}_over`, f && f.over).set(`f${i + 1}_name`, f && f.name).set(`f${i + 1}_runs`, f && f.playerRuns); }
    return d.set('rows', rows.length);
  },
  fowLt(c) {
    const d = common(c, 'fow_lt'), s = inn(c);
    addInningsTeams(c, d, s);
    return d.set('line1', 'FALL OF WICKETS').set('line2', s ? s.fow.map((f) => `${f.wicket}-${f.score}`).join('   ') : '');
  },
  batterOut(c) {
    const d = common(c, 'batter_out'), s = cur(c), f = s ? last(s.fow) : null, b = f ? s.batting.find((x) => x.playerId === f.playerId) : null;
    addInningsTeams(c, d, s);
    addBatter(d, 'player', b);
    return d.set('line1', b && b.tvName).set('line2', b ? up(`${b.howOut}   ${b.runs} (${b.balls})   4s ${b.fours}  6s ${b.sixes}`) : '').set('fow', f ? `${f.wicket}-${f.score} (${f.over} OV)` : '');
  },
  bowlerLt(c) {
    const d = common(c, 'bowler'), s = inn(c);
    addInningsTeams(c, d, s);
    let b = null;
    if (s) {
      const id = c.p.playerId || lastBowlerId(c, s);
      b = s.bowling.find((x) => x.playerId === id) || null;
      const pl = !b && id ? Cricket.findPlayer(c.m, id) : null;
      if (pl) b = { playerId: pl.id, name: pl.name, tvName: Cricket.display(pl), overs: '0', maidens: 0, runs: 0, wickets: 0, economy: '0.00', dots: 0, figures: '0-0' };
    }
    addBowler(d, 'player', b); addCareer(d, c, 'player', b && b.playerId);
    const p = Cricket.findPlayer(c.m, b && b.playerId);
    return d.set('player_photo', p && p.photo).set('line1', b && b.tvName).set('line2', b ? `${b.overs} OV   ${b.maidens} M   ${b.runs} R   ${b.wickets} W   ECON ${b.economy}` : '');
  },
  overLt(c) {
    const d = common(c, 'over'), s = cur(c), o = s ? last(s.overList) : null;
    addInningsTeams(c, d, s);
    d.set('line1', o ? `OVER ${o.over}  -  ${o.bowlerName}` : 'THIS OVER').set('line2', o ? `${o.balls.join('  ')}     ${o.runs} RUNS` : '');
    for (let i = 0; i < 10; i++) d.set(`ball${i + 1}`, o && i < o.balls.length ? o.balls[i] : '').set(`ball${i + 1}_on`, o && i < o.balls.length ? '1' : '0');
    return d;
  },
  teamParam: (c) => Cricket.team(c.m, c.p.team || 'A'),
  squad(c) {
    const d = common(c, 'squad'), t = CB.teamParam(c);
    addTeam(d, 'team', t);
    d.set('title', 'SQUAD').set('coach', t.coach);
    for (let i = 0; i < 16; i++) { const p = t.players[i] || null; d.set(`p${i + 1}_name`, p && Cricket.display(p)).set(`p${i + 1}_fullname`, p && p.name).set(`p${i + 1}_role`, p && p.role).set(`p${i + 1}_captain`, !!(p && p.captain)).set(`p${i + 1}_keeper`, !!(p && p.keeper)); }
    return d.set('rows', Math.min(16, t.players.length));
  },
  playerLt(c) {
    const d = common(c, 'player'), p = Cricket.findPlayer(c.m, c.p.playerId), t = p ? Cricket.team(c.m, Cricket.teamKeyOf(c.m, p.id) || 'A') : null;
    d.set('player_name', p && Cricket.display(p)).set('player_fullname', p && p.name).set('player_role', p && p.role).set('player_photo', p && p.photo).set('player_team', t && t.name).set('player_color1', t && t.color1).set('player_text', t ? textOn(t.color1) : '').set('player_logo', t && t.logo)
      .set('player_captain', !!(p && p.captain)).set('player_keeper', !!(p && p.keeper));
    addCareer(d, c, 'player', p && p.id);
    return d.set('line1', p ? up(p.name + (p.captain ? ' (C)' : '') + (p.keeper ? ' (WK)' : '')) : '').set('line2', up([t && t.name, p && p.role].filter((x) => String(x || '').trim()).join('  |  ')));
  },
  coachLt(c) { const d = common(c, 'text'), t = CB.teamParam(c); addTeam(d, 'team', t); return d.set('line1', up(t.coach)).set('line2', up(`${t.name} HEAD COACH`)).set('coach_photo', t.coachPhoto || '').set('player_photo', t.coachPhoto || ''); },
  addOfficials(c, d) { const o = c.m.officials; return d.set('umpire1', up(o.umpire1)).set('umpire2', up(o.umpire2)).set('tv_umpire', up(o.tvUmpire)).set('fourth_umpire', up(o.fourthUmpire)).set('referee', up(o.referee)); },
  umpiresLt(c) {
    const o = c.m.officials;
    return CB.addOfficials(c, common(c, 'double')).set('line1', 'UMPIRES').set('line2', up(`${o.umpire1} & ${o.umpire2}`)).set('left_title', 'UMPIRE').set('left_name', up(o.umpire1)).set('right_title', 'UMPIRE').set('right_name', up(o.umpire2));
  },
  tvRefLt(c) {
    const o = c.m.officials;
    return CB.addOfficials(c, common(c, 'double')).set('line1', 'TV UMPIRE & MATCH REFEREE').set('line2', up(`${o.tvUmpire} & ${o.referee}`)).set('left_title', 'TV UMPIRE').set('left_name', up(o.tvUmpire)).set('right_title', 'MATCH REFEREE').set('right_name', up(o.referee));
  },
  officialsFs: (c) => CB.addOfficials(c, common(c, 'officials')).set('title', 'MATCH OFFICIALS'),
  commentatorsLt(c) {
    const d = common(c, 'commentators'), list = c.m.commentators || [];
    for (let i = 0; i < 4; i++) d.set(`comm${i + 1}`, i < list.length ? up(list[i]) : '');
    return d.set('count', list.length).set('line1', list.length === 1 ? 'COMMENTATOR' : 'COMMENTATORS').set('line2', up(list.join('  &  ')));
  },
  wipe: (type) => (c) => {
    const d = common(c, 'wipe'), s = cur(c);
    d.set('type', type).set('text', type);
    addInningsTeams(c, d, s);
    if (s) {
      const lastB = last(c.m.innings[s.index].balls, Cricket.isDelivery);
      const id = type === 'WICKET' ? lastB && lastB.wicket && lastB.wicket.playerOutId : lastB && lastB.strikerId;
      const b = s.batting.find((x) => x.playerId === id) || null;
      d.set('player_name', b && b.tvName).set('player_runs', b && b.runs).set('player_balls', b && b.balls).set('player_howout', type === 'WICKET' ? b && b.howOut : '');
    }
    return d;
  },
  // ---- 1.11.7: the field and where the ball went
  fieldMap(c) {                         // the small field in the corner (like the cricket games): fielders, the striker, the last shot
    const d = common(c, 'fieldmap'), s = cur(c) || last(c.s.innings);
    addInningsTeams(c, d, s);
    addField(d, s); addLastBall(d, s);
    if (s) { addBatter(d, 'striker', s.batting.find((b) => b.playerId === s.strikerId)); addBowler(d, 'bowler', s.bowling.find((b) => b.playerId === lastBowlerId(c, s))); }
    return d.set('title', 'FIELD').set('line2', s && s.field ? up(s.field.name) : '');
  },
  fieldFs(c) {
    const d = common(c, 'field'), s = cur(c) || last(c.s.innings);
    addInningsTeams(c, d, s);
    addField(d, s); addLastBall(d, s);
    if (s) { addBatter(d, 'striker', s.batting.find((b) => b.playerId === s.strikerId)); addBowler(d, 'bowler', s.bowling.find((b) => b.playerId === lastBowlerId(c, s))); }
    const f = s && s.field;
    return d.set('title', 'FIELD PLACINGS').set('subtitle', f ? up([f.name, `${f.outside} OUTSIDE THE CIRCLE`].filter(Boolean).join('  ·  ')) : 'NO FIELD SET')
      .set('footer', s && s.lastBall ? 'LAST BALL: ' + s.lastBall.text : '');
  },
  wagonFs(c) {                          // a batter's wagon wheel (chosen batter, else the striker); the innings' when 'team' is asked
    const d = common(c, 'wagon'), s = inn(c);
    addInningsTeams(c, d, s);
    const b = c.p.team === 'innings' ? null : wagonBatter(c, s);
    const shots = s ? s.shots.filter((x) => !b || x.batterId === b.playerId) : [];
    addBatter(d, 'player', b);
    addWagon(d, shots, !!(b && b.left));
    return d.set('title', b ? b.tvName : (s ? up(s.battingTeamName) : 'WAGON WHEEL')).set('subtitle', b ? `${b.runs}${star(b)} (${b.balls})   4s ${b.fours}   6s ${b.sixes}   SR ${b.strikeRate}` : (s ? `${s.score} (${s.overs} OV)` : ''))
      .set('footer', shots.length ? `WAGON WHEEL  ·  ${d.wagon_off_pct} OFF SIDE  ·  ${d.wagon_leg_pct} LEG SIDE` : 'WAGON WHEEL');
  },
  milestone(c) {                        // 50 / 100 / 150 / 200 with the wagon wheel of the innings so far
    const d = common(c, 'milestone'), s = inn(c);
    addInningsTeams(c, d, s);
    let b = c.p.playerId ? wagonBatter(c, s) : null;
    if (!b && s) b = s.batting.filter((x) => x.runs >= 50).sort((x, y) => (y.status === 'batting') - (x.status === 'batting') || y.runs - x.runs)[0] || wagonBatter(c, s);
    const r = b ? b.runs : 0, mark = r >= 200 ? 'DOUBLE HUNDRED' : r >= 150 ? '150' : r >= 100 ? 'HUNDRED' : r >= 50 ? 'FIFTY' : '';
    addBatter(d, 'player', b);
    const p = Cricket.findPlayer(c.m, b && b.playerId);
    addWagon(d, s && b ? s.shots.filter((x) => x.batterId === b.playerId) : [], !!(b && b.left));
    return d.set('player_photo', p && p.photo).set('milestone', mark).set('title', b ? b.tvName : '').set('subtitle', mark)
      .set('line1', b ? `${b.runs}${star(b)} (${b.balls})` : '').set('line2', b ? `4s ${b.fours}   6s ${b.sixes}   SR ${b.strikeRate}` : '');
  },
  lastBallLt(c) {
    const d = common(c, 'text'), s = cur(c) || last(c.s.innings);
    addInningsTeams(c, d, s); addLastBall(d, s);
    return d.set('line1', s && s.lastBall ? `LAST BALL  ·  OVER ${s.lastBall.over}` : 'LAST BALL').set('line2', s && s.lastBall ? s.lastBall.text : '');
  },
  fieldLt(c) {
    const d = common(c, 'text'), s = cur(c) || last(c.s.innings), f = s && s.field;
    addInningsTeams(c, d, s); addField(d, s);
    return d.set('line1', f ? 'FIELD CHANGE' + (f.name ? '  ·  ' + up(f.name) : '') : 'FIELD').set('line2', f ? `${f.outside} OUTSIDE THE CIRCLE  ·  ` + f.positions.filter((x) => x.deep).map((x) => up(x.label)).join(', ') : '');
  },
};

// ============================================================================ other sports builders
const F = (c, k) => (c.sport && c.sport.flat && c.sport.flat[k] !== undefined ? c.sport.flat[k] : '');
const num = (n) => (String(n || '').trim() ? '#' + n + ' ' : '');
const teamKey = (c) => (c.p.team === 'B' ? 'B' : 'A');
function sdata(c, layout) {
  const d = new D();
  if (c.sport) { Object.assign(d, c.sport.flat || {}); Object.assign(d, c.liveKeys()); }
  return d.set('layout', layout);
}
const lower = (c, layout, l1, l2) => sdata(c, layout).set('line1', l1).set('line2', l2);
const sportPlayers = (c) => (c.sport && c.sport.derived && Array.isArray(c.sport.derived.players) ? c.sport.derived.players : []);
const teamStats = (c) => (c.sport && c.sport.derived && Array.isArray(c.sport.derived.teamStats) ? c.sport.derived.teamStats : []);
const blank = (x) => /^(0|0\/0|–|-|)$/.test(String(x == null ? '' : x).trim());
function statHead(c, title) {
  const d = sdata(c, 'compare').set('title', title);
  return d;
}
const SB = {
  // n = 1: the statistic chosen in graphics control (c.p.stat = its label); n = 3: the first three with numbers
  statCompare: (n) => (c) => {
    const all = teamStats(c), d = statHead(c, 'MATCH STATS');
    let rows;
    if (n === 1) { const pick = all.find((s) => s.label === c.p.stat) || all.find((s) => !blank(s.a) || !blank(s.b)) || all[0]; rows = pick ? [pick] : []; }
    else rows = all.filter((s) => !blank(s.a) || !blank(s.b)).slice(0, n);
    d.set('rows', rows.length);
    rows.forEach((s, i) => d.set(`row${i + 1}_label`, s.label).set(`row${i + 1}_a`, s.a).set(`row${i + 1}_b`, s.b));
    return d;
  },
  statShares(c) {
    const all = teamStats(c), d = statHead(c, 'MATCH STATS'), rows = all.filter((s) => s.label === 'POSSESSION' || s.label === 'TERRITORY');
    d.set('rows', rows.length);
    rows.forEach((s, i) => d.set(`row${i + 1}_label`, s.label).set(`row${i + 1}_a`, s.a).set(`row${i + 1}_b`, s.b));
    return d;
  },
  playerStats(c) {
    const p = sportPlayers(c).find((x) => String(x.id) === String(c.p.playerId)) || null, d = sdata(c, 'player'), t = p ? p.team : '';
    const list = (p && Array.isArray(p.statList) ? p.statList : []).slice(0, 8);
    d.set('player_name', p ? p.tvName : '').set('player_number', p ? p.number : '').set('player_position', p ? up(p.position) : '').set('player_team', t === 'A' || t === 'B' ? F(c, `team${t}_name`) : up(p ? p.teamName : ''));
    if (t === 'A' || t === 'B') d.set('player_logo', F(c, `team${t}_logo`)).set('player_color', F(c, `team${t}_color1`));
    d.set('boxes', list.length);
    list.forEach((x, i) => d.set(`box${i + 1}_label`, x[0]).set(`box${i + 1}_value`, x[1]));
    return d;
  },
  lastEvent(c) {
    const t = F(c, 'last_team'), d = lower(c, 'text', F(c, 'last_text'), joinDot(F(c, 'last_team_name'), F(c, 'period')));
    if (t === 'A' || t === 'B') d.set('team_logo', F(c, `team${t}_logo`)).set('team_color1', F(c, `team${t}_color1`)).set('bat_color1', F(c, `team${t}_color1`));
    return d;
  },
  player(c) {
    const p = sportPlayers(c).find((x) => String(x.id) === String(c.p.playerId)) || null, S = (k) => (p ? txt(p[k]) : '');
    const t = S('team'), tn = t === 'A' || t === 'B' ? F(c, `team${t}_name`) : up(S('teamName'));
    const d = lower(c, 'player', num(S('number')) + S('tvName'), joinDot(tn, up(S('position')), S('statsText')));
    d.set('player_name', S('tvName')).set('player_fullname', S('name')).set('player_number', S('number')).set('player_position', S('position')).set('player_team', tn).set('player_stats', S('statsText')).set('player_result', S('result')).set('player_rank', S('rank'));
    if (t === 'A' || t === 'B') d.set('player_logo', F(c, `team${t}_logo`)).set('bat_color1', F(c, `team${t}_color1`));
    return d;
  },
  // athletics: one athlete – lane (or order), team, and the result, the attempts and best mark, or PB / SB
  athlete(c, id) {
    const p = sportPlayers(c).find((x) => String(x.id) === String(id == null ? c.p.playerId : id)) || null, S = (k) => (p ? txt(p[k]) : '');
    const field = S('kind') === 'field', where = S('lane') ? `${field ? 'ORDER' : 'LANE'} ${S('lane')}` : '';
    const detail = S('result') ? joinDot(S('rank') ? 'POS ' + S('rank') : '', S('result'), up(S('note')))
      : field && S('attemptsText') ? joinDot(up(S('attemptsText')), S('best') ? 'BEST ' + S('best') : '')
        : joinDot(S('pb') ? 'PB ' + S('pb') : '', S('sb') ? 'SB ' + S('sb') : '');
    const d = lower(c, 'player', S('tvName'), joinDot(where, up(S('teamName')), detail));
    d.set('player_name', S('tvName')).set('player_fullname', S('name')).set('player_number', S('bib')).set('player_position', where).set('player_team', up(S('teamName')))
      .set('player_stats', detail).set('player_result', S('result')).set('player_rank', S('rank')).set('player_lane', S('lane')).set('player_pb', S('pb')).set('player_sb', S('sb')).set('player_attempts', up(S('attemptsText'))).set('player_best', S('best'));
    return d;
  },
  lineup(c) {
    const k = teamKey(c), d = sdata(c, 'lineup');
    d.set('title', 'TEAM LINE-UP').set('team_name', F(c, `team${k}_name`)).set('team_logo', F(c, `team${k}_logo`)).set('team_color1', F(c, `team${k}_color1`)).set('team_color2', F(c, `team${k}_color2`)).set('coach', F(c, `team${k}_coach`));
    let i = 0;
    for (const p of sportPlayers(c)) {
      if (p.team !== k) continue;
      i++;
      d.set(`p${i}_number`, p.number).set(`p${i}_name`, p.tvName).set(`p${i}_fullname`, p.name).set(`p${i}_position`, p.position);
      if (i >= 30) break;
    }
    return d.set('rows', i);
  },
  wipe: (fixed) => (c) => {
    const d = sdata(c, 'wipe');
    let text = fixed === null ? '' : fixed;
    if (fixed === null) { const le = c.sport && c.sport.derived && c.sport.derived.lastEvent; text = (le && le.wipe) || 'GOAL'; }
    const t = F(c, 'last_team');
    d.set('type', text).set('text', text).set('player_name', '');
    if (t === 'A' || t === 'B') d.set('team_color1', F(c, `team${t}_color1`)).set('team_name', F(c, `team${t}_name`));
    return d;
  },
};

// ============================================================================ catalog
const G = (id, name, group, kind, template, layer, build, extra) => Object.assign({ id, name, group, kind, template, channel: 0, layer, format: null, param: 'none', live: false, autoClearMs: 0, inputs: [], description: '', mode: 'cricket', build }, extra || {});
function createCatalog(prod) {
  const L = { live: true }, W = { autoClearMs: 3500 }, S = { mode: 'sport' }, SL = { mode: 'sport', live: true };
  return [
    G('scorebug', 'Score Bug (large ⇄ mini)', 'Main', 'bug', 'scorebar', 20, CB.scoreBug, { live: true, inputs: ['lw_text'], invokes: [{ label: 'Mini', method: 'mini', actions: [{ do: 'invoke', target: '', method: 'mini', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Large', method: 'large', actions: [{ do: 'invoke', target: '', method: 'large', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Toggle size', method: 'toggle', actions: [{ do: 'invoke', target: '', method: 'toggle', field: '', value: '', ms: 0, delay: 0 }] }],
      description: 'Ruan\'s score bars. Comes in large (batters, score box with the last wicket, bowler); the Mini / Large buttons (or NEXT) animate it to the small bar (logos, score, overs) and back. Updates every ball.' }),
    G('scorebug_classic', 'Score Bug – classic', 'Main', 'bug', 'scorebug', 20, CB.scoreBug, { live: true, description: 'Main score ticker. Updates automatically every ball.' }),
    G('match_intro', 'Match Intro (FS)', 'Match', 'fs', 'fullframe', 40, CB.matchIntro, { invokes: [{ label: 'Open', method: 'open', actions: [{ do: 'invoke', target: '', method: 'open', field: '', value: '', ms: 0, delay: 0 }] }],
      description: 'Ruan\'s fixture: comes in closed (both teams split on the slant), Open (or NEXT) opens it to the match title.' }),
    G('match_intro_lt', 'Match Intro (LT)', 'Match', 'lt', 'lowerthird', 30, CB.matchIntroLt),
    G('venue_lt', 'Live From Venue', 'Match', 'lt', 'strip', 30, CB.venueLt, { strip: true }),
    G('toss', 'Toss Result', 'Match', 'lt', 'strip', 30, CB.tossLt, { strip: true }),
    G('status_lt', 'Match Situation / Target', 'Match', 'lt', 'strip', 30, CB.statusLt, { live: true, strip: true }),
    G('innings_break', 'Innings Break (FS)', 'Match', 'fs', 'fullframe', 40, CB.matchSummary('innings_break'), L),
    G('comparison_lt', 'Comparison at this stage', 'Match', 'lt', 'strip', 30, CB.comparisonLt, { live: true, strip: true }),
    G('match_summary', 'Match Summary (FS)', 'Match', 'fs', 'fullframe', 40, CB.matchSummary('summary'), L),
    G('dls_par_lt', 'DLS Par Score', 'Match', 'lt', 'strip', 30, CB.dlsParLt, { live: true, strip: true }),
    G('dls_target_lt', 'DLS Revised Target', 'Match', 'lt', 'strip', 30, CB.dlsTargetLt, { live: true, strip: true }),
    G('result_lt', 'Result (LT)', 'Match', 'lt', 'strip', 30, CB.resultLt, { live: true, strip: true }),
    G('worm', 'Worm', 'Match', 'fs', 'fullframe', 40, CB.chart('worm'), L),
    G('manhattan', 'Manhattan', 'Match', 'fs', 'fullframe', 40, CB.chart('manhattan'), { live: true, param: 'innings' }),
    G('batting_card', 'Batting Card', 'Batting', 'fs', 'fullframe', 40, CB.battingCard, { live: true, param: 'innings' }),
    G('batter_lt', 'Batter Lower Third', 'Batting', 'lt', 'lowerthird', 30, CB.batterLt, { live: true, param: 'batter' }),
    G('batters_lt', 'Current Batters', 'Batting', 'lt', 'lowerthird', 30, CB.battersLt, L),
    G('partnership_lt', 'Partnership', 'Batting', 'lt', 'lowerthird', 30, CB.partnershipLt, L),
    G('partnerships_fs', 'Partnerships (FS)', 'Batting', 'fs', 'fullframe', 40, CB.partnershipsFs, { live: true, param: 'innings' }),
    G('fow_fs', 'Fall of Wickets (FS)', 'Batting', 'fs', 'fullframe', 40, CB.fowFs, { live: true, param: 'innings' }),
    G('fow_lt', 'Fall of Wicket (LT)', 'Batting', 'lt', 'lowerthird', 30, CB.fowLt, { param: 'innings' }),
    G('batter_out', 'Batter Out', 'Batting', 'lt', 'lowerthird', 30, CB.batterOut),
    G('bowling_card', 'Bowling Card', 'Bowling', 'fs', 'fullframe', 40, CB.bowlingCard, { live: true, param: 'innings' }),
    G('bowler_lt', 'Bowler Lower Third', 'Bowling', 'lt', 'lowerthird', 30, CB.bowlerLt, { live: true, param: 'bowler' }),
    G('over_summary', 'This Over', 'Bowling', 'lt', 'lowerthird', 30, CB.overLt, L),
    // ---- Competition (1.21.14): Ruan's tournament numbers, the standings and the DRS timer
    G('tour_fours', 'Tournament 4\'s', 'Competition', 'lt', 'lowerthird', 30, prod.boundaries('tour', 'fours'), { live: true, description: 'Fours hit in the competition so far (every scored match of it, this one live).' }),
    G('tour_sixes', 'Tournament 6\'s', 'Competition', 'lt', 'lowerthird', 30, prod.boundaries('tour', 'sixes'), { live: true, description: 'Sixes hit in the competition so far (every scored match of it, this one live).' }),
    G('match_sixes', '6\'s This match', 'Competition', 'lt', 'lowerthird', 30, CB.matchBoundaries('sixes'), L),
    G('match_fours', '4\'s This match', 'Competition', 'lt', 'lowerthird', 30, CB.matchBoundaries('fours'), L),
    G('standings_mini', 'Mini Standings', 'Competition', 'lt', 'lowerthird', 30, (c) => prod.standingsMini(c), { live: true, description: 'Ruan\'s MINI_STANDINGS: the log beside the mini score bar (short names).' }),
    G('drs_timer', 'DRS Timer', 'Competition', 'lt', 'lowerthird', 31, (c) => common(c, 'drs').set('label1', 'DRS').set('label2', 'TIMER').set('seconds', '15').set('line1', 'DRS TIMER'),
      { ticking: true, inputs: ['seconds'], autoClearMs: 20000, description: 'Counts down from 15 seconds (change it in the Data panel) and goes off by itself.' }),
    G('batting_mini', 'Mini Batting Card', 'Batting', 'lt', 'lowerthird', 30, (c) => { const d = CB.battingCard(c).set('layout', 'batting_mini').set('subtitle', 'BATTING ORDER'), s = inn(c);
      return d.set('line1', up(`${d.bat_name || ''} BATTING ORDER`)).set('line2', s ? s.batting.map((b) => `${b.tvName} ${b.runs}${star(b)}`).join('  ·  ') : ''); }, { live: true, param: 'innings' }),
    G('bowling_mini', 'Mini Bowling Card', 'Bowling', 'lt', 'lowerthird', 30, (c) => { const d = CB.bowlingCard(c).set('layout', 'bowling_mini').set('subtitle', 'BOWLING'), s = inn(c);
      return d.set('line1', up(`${d.bowl_name || ''} BOWLING`)).set('line2', s ? s.bowling.map((b) => `${b.tvName} ${b.figures}`).join('  ·  ') : ''); }, { live: true, param: 'innings' }),
    G('squad_classic', 'Squad / Team Sheet – classic', 'Teams', 'fs', 'fullframe', 40, CB.squad, { param: 'team' }),
    G('player_lt', 'Player Name + Team', 'Teams', 'lt', 'lowerthird', 30, CB.playerLt, { param: 'player' }),
    G('coach_lt', 'Head Coach', 'Teams', 'lt', 'lowerthird', 30, CB.coachLt, { param: 'team' }),
    G('umpires_lt', 'Umpires', 'Officials', 'lt', 'lowerthird', 30, CB.umpiresLt),
    G('tv_ref_lt', 'TV Umpire & Referee', 'Officials', 'lt', 'lowerthird', 30, CB.tvRefLt),
    G('officials_fs', 'Match Officials (FS)', 'Officials', 'fs', 'fullframe', 40, CB.officialsFs),
    G('commentators_lt', 'Commentators', 'Officials', 'lt', 'lowerthird', 30, CB.commentatorsLt),
    G('custom_lt', 'Custom Lower Third', 'Custom', 'lt', 'lowerthird', 30, (c) => common(c, 'text').set('line1', '').set('line2', ''), { inputs: ['line1', 'line2'], mode: 'any' }),
    G('custom_fs', 'Custom Full Frame', 'Custom', 'fs', 'fullframe', 40, (c) => common(c, 'text').set('title', '').set('subtitle', '').set('body', ''), { inputs: ['title', 'subtitle', 'body'], mode: 'any' }),
    G('field_map', 'Field Map (corner)', 'Field', 'bug', 'fieldmap', 22, CB.fieldMap, { live: true, description: 'The field in a small circle next to the score bug, like the cricket games: every fielder, the striker and where the last ball went. Updates by itself.' }),
    G('field_fs', 'Field Placings (FS)', 'Field', 'fs', 'fullframe', 40, CB.fieldFs, { live: true, description: 'The whole field with every position named.' }),
    G('field_lt', 'Field Change (LT)', 'Field', 'lt', 'lowerthird', 30, CB.fieldLt, L),
    G('last_ball_lt', 'Last Ball (LT)', 'Field', 'lt', 'lowerthird', 30, CB.lastBallLt, { live: true, description: 'Who bowled to whom and what happened: "RABADA TO DU PLESSIS, FOUR THROUGH COVER".' }),
    G('wagon_fs', 'Wagon Wheel (FS)', 'Field', 'fs', 'fullframe', 40, CB.wagonFs, { live: true, param: 'batter', description: 'Where a batter\'s runs went (the striker unless you choose one).' }),
    G('milestone_fs', 'Batter Milestone + Wagon Wheel', 'Batting', 'fs', 'fullframe', 40, CB.milestone, { live: true, param: 'batter', description: 'FIFTY / HUNDRED with the batter\'s wagon wheel. Put it on a game trigger (fifty, hundred) to show it by itself.' }),
    G('wipe_four', 'FOUR', 'Wipes', 'wipe', 'wipe', 60, CB.wipe('FOUR'), W),
    G('wipe_six', 'SIX', 'Wipes', 'wipe', 'wipe', 60, CB.wipe('SIX'), W),
    G('wipe_wicket', 'WICKET', 'Wipes', 'wipe', 'wipe', 60, CB.wipe('WICKET'), W),
    G('wipe_freehit', 'FREE HIT', 'Wipes', 'wipe', 'wipe', 60, CB.wipe('FREE HIT'), W),
    // ---- other sports
    G('sport_bug', 'Score Bug', 'Sport Main', 'bug', 'sport_bug', 20, (c) => sdata(c, 'bug'), Object.assign({ description: 'Score bug with clock / sets / count – updates automatically.' }, SL)),
    // 1.58.0: the match ident for every sport, in the cricket intro's full frame
    G('sport_intro_fs', 'Match Intro (FS)', 'Sport Main', 'fs', 'fullframe', 40, (c) => { const d = sdata(c, 'intro'), a = twoLines(d.teamA_name), b = twoLines(d.teamB_name);
      return d.set('sport', d.sport_name).set('teamA_l1', a[0]).set('teamA_l2', a[1]).set('teamB_l1', b[0]).set('teamB_l2', b[1]).set('title', d.competition).set('subtitle', '').set('line1', `${d.teamA_name} v ${d.teamB_name}`).set('line2', d.venue); }, SL),
    G('sport_clock', 'Clock Only', 'Sport Main', 'bug', 'sport_bug', 21, (c) => sdata(c, 'clock'), SL),
    G('sport_score_lt', 'Score Lower Third', 'Sport Main', 'lt', 'lowerthird', 30, (c) => lower(c, 'text', F(c, 'match_line'), joinDot(F(c, 'period'), F(c, 'status_text'))), SL),
    G('sport_status_lt', 'Status / Match Point', 'Sport Main', 'lt', 'lowerthird', 30, (c) => lower(c, 'text', F(c, 'status_text'), F(c, 'match_line')), SL),
    G('sport_last_lt', 'Last Event (score / card)', 'Sport Main', 'lt', 'lowerthird', 30, SB.lastEvent, S),
    G('sport_sub_lt', 'Substitution', 'Sport Main', 'lt', 'lowerthird', 30, (c) => lower(c, 'double', 'SUBSTITUTION', F(c, 'last_team_name')).set('left_title', 'ON').set('left_name', num(F(c, 'sub_on_number')) + F(c, 'sub_on')).set('right_title', 'OFF').set('right_name', num(F(c, 'sub_off_number')) + F(c, 'sub_off')), S),
    G('sport_commentators_lt', 'Commentators', 'Sport Officials', 'lt', 'lowerthird', 30, (c) => lower(c, 'commentators', Number(F(c, 'commentators_count')) === 1 ? 'COMMENTATOR' : 'COMMENTATORS', F(c, 'commentators')).set('count', F(c, 'commentators_count')), S),
    G('sport_referee_lt', 'Referee', 'Sport Officials', 'lt', 'lowerthird', 30, (c) => lower(c, 'text', F(c, 'referee'), F(c, 'referee_title') || 'REFEREE'), S),
    G('sport_officials_lt', 'Officials 1 & 2', 'Sport Officials', 'lt', 'lowerthird', 30, (c) => lower(c, 'double', 'MATCH OFFICIALS', [F(c, 'official1_name'), F(c, 'official2_name')].filter(Boolean).join(' & ')).set('left_title', F(c, 'official1_role')).set('left_name', F(c, 'official1_name')).set('right_title', F(c, 'official2_role')).set('right_name', F(c, 'official2_name')), S),
    G('sport_officials34_lt', 'Officials 3 & 4', 'Sport Officials', 'lt', 'lowerthird', 30, (c) => lower(c, 'double', 'MATCH OFFICIALS', [F(c, 'official3_name'), F(c, 'official4_name')].filter(Boolean).join(' & ')).set('left_title', F(c, 'official3_role')).set('left_name', F(c, 'official3_name')).set('right_title', F(c, 'official4_role')).set('right_name', F(c, 'official4_name')), S),
    G('sport_officials_fs', 'Match Officials (FS)', 'Sport Officials', 'fs', 'sport_full', 40, (c) => sdata(c, 'officials').set('title', 'MATCH OFFICIALS'), S),
    G('sport_summary_fs', 'Score Summary (FS)', 'Sport Scores', 'fs', 'sport_full', 40, (c) => sdata(c, 'summary').set('title', F(c, 'competition') || F(c, 'sport_name')), SL),
    G('sport_stats_fs', 'Team Stats (FS)', 'Sport Scores', 'fs', 'sport_full', 40, (c) => sdata(c, 'stats').set('title', 'MATCH STATS'), SL),
    G('sport_stats2_fs', 'Team Stats – page 2 (FS)', 'Sport Scores', 'fs', 'sport_full', 40, (c) => sdata(c, 'stats').set('title', 'MATCH STATS').set('stats_from', '10'), SL),
    G('sport_stats3_fs', 'Team Stats – page 3 (FS)', 'Sport Scores', 'fs', 'sport_full', 40, (c) => sdata(c, 'stats').set('title', 'MATCH STATS').set('stats_from', '19'), SL),
    G('sport_stat_lt', 'Stat comparison (LT)', 'Sport Stats', 'lt', 'sport_stat', 30, SB.statCompare(1), Object.assign({ param: 'stat', description: 'One statistic for both teams with badges and a bar. Choose the statistic on the right.' }, SL)),
    G('sport_keystats_lt', 'Key stats (LT)', 'Sport Stats', 'lt', 'sport_stat', 30, SB.statCompare(3), Object.assign({ description: 'The first three statistics that have numbers. Change them in the Data panel if you want others.' }, SL)),
    G('sport_poss_lt', 'Possession & territory (LT)', 'Sport Stats', 'lt', 'sport_stat', 30, SB.statShares, Object.assign({ description: 'Possession, and territory where the sport has it.' }, SL)),
    G('sport_playerstats_lt', 'Player stats (LT)', 'Sport Stats', 'lt', 'sport_stat', 30, SB.playerStats, { mode: 'sport', live: true, param: 'player', description: 'Badge, name and every counted statistic of one player.' }),
    G('sport_timeline_fs', 'Timeline (FS)', 'Sport Scores', 'fs', 'sport_full', 40, (c) => sdata(c, 'timeline').set('title', 'KEY MOMENTS'), SL),
    G('sport_leaders_fs', 'Leaders (FS)', 'Sport Scores', 'fs', 'sport_full', 40, (c) => sdata(c, 'leaders').set('title', 'LEADERS'), SL),
    G('sport_lineup_fs', 'Team Line-up (FS)', 'Sport Teams', 'fs', 'sport_full', 40, SB.lineup, { mode: 'sport', param: 'team' }),
    G('sport_player_lt', 'Player Name', 'Sport Teams', 'lt', 'lowerthird', 30, SB.player, { mode: 'sport', live: true, param: 'player' }),
    G('sport_coach_lt', 'Coach', 'Sport Teams', 'lt', 'lowerthird', 30, (c) => lower(c, 'text', F(c, `team${teamKey(c)}_coach`), `${F(c, `team${teamKey(c)}_name`)} HEAD COACH`).set('team_logo', F(c, `team${teamKey(c)}_logo`)).set('coach_photo', F(c, `team${teamKey(c)}_coach_photo`)).set('player_photo', F(c, `team${teamKey(c)}_coach_photo`)), { mode: 'sport', param: 'team' }),
    G('ath_startlist_fs', 'Start List (FS)', 'Athletics', 'fs', 'sport_full', 40, (c) => sdata(c, 'startlist').set('title', F(c, 'ath_event')).set('subtitle', joinDot(F(c, 'ath_round'), 'START LIST')), SL),
    G('ath_results_fs', 'Results (FS)', 'Athletics', 'fs', 'sport_full', 40, (c) => sdata(c, 'results').set('title', F(c, 'ath_event')).set('subtitle', joinDot(F(c, 'ath_round'), 'RESULTS', F(c, 'ath_wind') ? 'WIND ' + F(c, 'ath_wind') : '')), SL),
    G('ath_field_fs', 'Field Standings (FS)', 'Athletics', 'fs', 'sport_full', 40, (c) => sdata(c, 'results').set('title', F(c, 'ath_event')).set('subtitle', joinDot(F(c, 'ath_round'), F(c, 'ath_attempt_round') ? 'ROUND ' + F(c, 'ath_attempt_round') : 'STANDINGS')), Object.assign({ description: 'Field event standings with every athlete’s series and best mark.' }, SL)),
    G('ath_medals_fs', 'Medallists (FS)', 'Athletics', 'fs', 'sport_full', 40, (c) => sdata(c, 'results').set('title', F(c, 'ath_event')).set('subtitle', 'MEDALLISTS'), Object.assign({ description: 'Gold, silver and bronze of the event.' }, SL)),
    G('ath_athlete_lt', 'Athlete Lower Third', 'Athletics', 'lt', 'lowerthird', 30, (c) => SB.athlete(c), { mode: 'sport', live: true, param: 'player' }),
    G('ath_up_lt', 'Field: Athlete Up', 'Athletics', 'lt', 'lowerthird', 30, (c) => { const d = SB.athlete(c, F(c, 'ath_up_id')); d.set('line2', joinDot(F(c, 'ath_bar') ? 'BAR ' + F(c, 'ath_bar') : 'ROUND ' + F(c, 'ath_attempt_round'), 'ATTEMPT ' + F(c, 'ath_up_try'), F(c, 'ath_up_attempts'), F(c, 'ath_up_best') ? 'BEST ' + F(c, 'ath_up_best') : '')); return d; }, { mode: 'sport', live: true, description: 'The field athlete who is up now, with their attempts and best mark.' }),
    G('ath_winner_lt', 'Winner', 'Athletics', 'lt', 'lowerthird', 30, (c) => lower(c, 'text', F(c, 'ath_winner_name'), joinDot(F(c, 'ath_winner_team'), F(c, 'ath_winner_result'), F(c, 'ath_winner_note'), F(c, 'ath_event'))), SL),
    G('ath_event_lt', 'Event Title', 'Athletics', 'lt', 'lowerthird', 30, (c) => lower(c, 'text', F(c, 'ath_event'), joinDot(F(c, 'ath_event_num') ? 'EVENT ' + F(c, 'ath_event_num') : '', F(c, 'ath_round'), F(c, 'ath_area'), F(c, 'competition'))), S),
    G('ath_clock', 'Race Clock', 'Athletics', 'bug', 'athclock', 21, (c) => sdata(c, 'clock').set('clock_label', joinDot(F(c, 'ath_event'), F(c, 'ath_round'))), Object.assign({ description: 'The race clock bottom right in the status strip look: the event in the dark box, the running time in the accent box (stops on the time). Lap: the last lap above it (the scorer\'s LAP button). Laps to go: 3 LAPS TO GO … LAST LAP, from the event\'s distance, one fewer with every LAP.', invokes: [{ label: 'Lap', method: 'laps', actions: [{ do: 'invoke', target: '', method: 'laps', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Hide lap', method: 'hideLaps', actions: [{ do: 'invoke', target: '', method: 'hideLaps', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Laps to go', method: 'lapsToGo', actions: [{ do: 'invoke', target: '', method: 'lapsToGo', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Hide laps to go', method: 'hideLapsToGo', actions: [{ do: 'invoke', target: '', method: 'hideLapsToGo', field: '', value: '', ms: 0, delay: 0 }] }] }, SL)),
    // the event strip bottom left (1.38.0): the item and its round, opening the start list, the results or the athlete's attempts
    G('ath_strip', 'Event strip (start list / results / attempts)', 'Athletics', 'lt', 'athstrip', 33, (c) => sdata(c, 'strip'), Object.assign({ description: 'Status strip bottom left with the item\'s name and round. Its buttons open the start list, the results or the attempts of the athlete in focus (the one a field unit made live, else the one up) under it, World Athletics style, and follow the scorer while open.', invokes: [{ label: 'Start list', method: 'startlist', actions: [{ do: 'invoke', target: '', method: 'startlist', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Results', method: 'results', actions: [{ do: 'invoke', target: '', method: 'results', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Attempts', method: 'attempts', actions: [{ do: 'invoke', target: '', method: 'attempts', field: '', value: '', ms: 0, delay: 0 }] }, { label: 'Close list', method: 'hideList', actions: [{ do: 'invoke', target: '', method: 'hideList', field: '', value: '', ms: 0, delay: 0 }] }] }, SL)),
    G('sport_wipe', 'Wipe (last event)', 'Sport Wipes', 'wipe', 'wipe', 60, SB.wipe(null), Object.assign({}, S, W)),
    G('sport_wipe_goal', 'GOAL', 'Sport Wipes', 'wipe', 'wipe', 60, SB.wipe('GOAL'), Object.assign({}, S, W)),
    G('sport_wipe_try', 'TRY', 'Sport Wipes', 'wipe', 'wipe', 60, SB.wipe('TRY'), Object.assign({}, S, W)),
    G('sport_wipe_ace', 'ACE', 'Sport Wipes', 'wipe', 'wipe', 60, SB.wipe('ACE'), Object.assign({}, S, W)),
    G('sport_wipe_hr', 'HOME RUN', 'Sport Wipes', 'wipe', 'wipe', 60, SB.wipe('HOME RUN'), Object.assign({}, S, W)),
    G('sport_wipe_custom', 'Custom wipe', 'Sport Wipes', 'wipe', 'wipe', 60, (c) => SB.wipe('')(c).set('text', ''), Object.assign({ inputs: ['text'] }, S, W)),
    // ---- production graphics (any event, or none)
    G('countdown', 'Countdown clock', 'Production', 'lt', 'strip', 25, prod.countdown, { mode: 'any', strip: true, inputs: ['label', 'time'], description: 'Ruan\'s status strip: the label (STARTING IN) in the dark box, counting down to a time of day (HH:MM) in the accent box, e.g. the start of a service or kick-off.' }),
    G('status_strip', 'Status strip (your text)', 'Status', 'lt', 'strip', 33, prod.statusStrip(''), { mode: 'any', inputs: ['line1', 'line2'], description: 'Ruan\'s status strip: the match in the dark box, your text in the accent box. Small enough to stay up during a delay or a highlights package.' }),
    G('status_weather', 'Play suspended: weather', 'Status', 'lt', 'strip', 33, prod.statusStrip('PLAY SUSPENDED: INCLEMENT WEATHER'), { mode: 'any', inputs: ['line1', 'line2'] }),
    G('status_rain', 'Rain delay', 'Status', 'lt', 'strip', 33, prod.statusStrip('RAIN DELAY'), { mode: 'any', inputs: ['line1', 'line2'] }),
    G('status_lightning', 'Play suspended: lightning', 'Status', 'lt', 'strip', 33, prod.statusStrip('PLAY SUSPENDED: LIGHTNING'), { mode: 'any', inputs: ['line1', 'line2'] }),
    G('status_drinks', 'Drinks break', 'Status', 'lt', 'strip', 33, prod.statusStrip('DRINKS BREAK'), { mode: 'any', inputs: ['line1', 'line2'] }),
    G('status_highlights', 'Highlights', 'Status', 'lt', 'strip', 33, prod.statusStrip('HIGHLIGHTS'), { mode: 'any', inputs: ['line1', 'line2'], description: 'Up while a highlights package plays.' }),
    G('weather_lt', 'Weather (LT)', 'Weather', 'lt', 'weather', 30, prod.weatherBar, { mode: 'any', live: true, own: true, inputs: ['version'], description: 'Ruan\'s weather bar: MAX / MIN for the day or the feels-like temperature now (Graphics control → Weather → Version), wind, rain chance and conditions at the venue of the match on air (OpenWeatherMap, the team\'s key in Settings). Updates while on air.' }),
    G('weather_fs', 'Weather (FS)', 'Weather', 'fs', 'table', 40, prod.weatherFs, { mode: 'any', live: true, description: 'The weather at the venue now and for the next hours, as a full frame.' }),
    G('lightning_lt', 'Lightning (LT)', 'Weather', 'lt', 'strip', 30, prod.lightningLt, { mode: 'any', live: true, strip: true, description: 'The lightning watch (Graphics control header): PLAY SUSPENDED / LIGHTNING WARNING, the nearest strike and the all-clear countdown. Needs the lightning watch on.' }),
    G('standings_table', 'Log table – classic (FS)', 'Production', 'fs', 'table', 40, prod.standings, { mode: 'any', live: true, description: 'Competition log worked out from completed matches.' }),
    G('fixtures_fs', 'Fixtures & results (FS)', 'Production', 'fs', 'table', 40, prod.fixtures, { mode: 'any', live: true }),
    G('team_fixtures_fs', 'Team fixtures & results (FS)', 'Production', 'fs', 'table', 40, prod.teamFixtures, { mode: 'any', live: true, param: 'team', description: 'One team\'s results and next matches (1.58.0).' }),
    G('h2h_fs', 'Head to head (FS)', 'Production', 'fs', 'table', 40, prod.headToHead, { mode: 'any', live: true, description: 'Earlier matches between today\'s two teams, with the wins and draws (1.58.0).' }),
    G('standings_fs', 'Standings / log (FS)', 'Production', 'fs', 'slant', 40, prod.standingsSlant, { mode: 'any', live: true, description: 'Ruan\'s standings design: POS, logo, TEAM, P W L DIF PTS; today\'s two teams in their colours. DIF is the net run rate in cricket.' }),
    G('squads_fs', 'Both squads (FS)', 'Production', 'fs', 'slant', 40, prod.squadsSlant, { mode: 'any', description: 'Ruan\'s squads design: both teams, 11 names each. The scorer\'s team sheet when there is one, else the squad.' }),
    G('squad', 'Squad with pictures (FS)', 'Teams', 'fs', 'slant', 40, prod.squadPics, { mode: 'any', param: 'team', description: 'Ruan\'s squad-with-pictures design: 11 players (6 + 5) with headshots, surname below (the team logo when there is no headshot).' }),
    // ---- event graphics (1.40.0): a production on air that is not a match (corporate event, conference, awards …) – in its
    // own colours and logos (production → Graphics)
    G('event_lt', 'Lower third (name & title)', 'Event', 'lt', 'event', 30, prod.eventLt, { mode: 'any', inputs: ['line1', 'line2'], description: 'A speaker or guest: the name in the main colour, the title or company in the accent colour, the event\'s logo beside it.' }),
    G('event_strip', 'Status strip', 'Event', 'lt', 'strip', 33, prod.eventStrip, { mode: 'any', strip: true, inputs: ['line1', 'line2'], description: 'Ruan\'s status strip in the event\'s colours: the event in the dark box, what is going on (STARTING SOON, BREAK …) in the accent box.' }),
    G('event_fs', 'Full screen', 'Event', 'fs', 'event', 40, prod.eventFs, { mode: 'any', inputs: ['title', 'subtitle', 'body'], description: 'A full screen in the event\'s look: the logo, a title, a line under it and text (one point per line: an agenda, a welcome, a thank-you).' }),
    // ---- tournaments (1.51.0): the tournament on air (competition → Tournament → On air), its round and board
    G('t_pairings', 'Pairings (FS)', 'Tournament', 'fs', 'tourney', 40, prod.tourney.pairings, { mode: 'any', live: true, inputs: ['page'], description: 'The round\'s pairings: board, both players (or teams) with their points before the round, and the results as they come in. Ten boards a page (page 2 …).' }),
    G('t_standings', 'Standings / crosstable (FS)', 'Tournament', 'fs', 'tourney', 40, prod.tourney.standings, { mode: 'any', live: true, inputs: ['page'], description: 'The standings with tiebreaks (Buchholz, Sonneborn-Berger) and the crosstable: per round the opponent\'s place, the colour and the result (5w1).' }),
    G('t_pools', 'Score pools (FS)', 'Tournament', 'fs', 'tourney', 40, prod.tourney.pools, { mode: 'any', live: true, description: 'Swiss: how many players are on each score after every round, with the flow from one round to the next (win up, draw across, loss down).' }),
    G('t_bracket', 'Knockout bracket (FS)', 'Tournament', 'fs', 'tourney', 40, prod.tourney.bracket, { mode: 'any', live: true, description: 'Knockout: the bracket up to the final (the last five rounds), winners in the accent colour.' }),
    G('chess_board', 'Chess board (live)', 'Tournament', 'fs', 'chess', 40, prod.tourney.chessBoard, { mode: 'any', live: true, ticking: true, description: 'The board on air, move by move: the last move marked, the players, their clocks and the last moves.' }),
    G('chess_clock', 'Chess bar (in game)', 'Tournament', 'bug', 'chess', 20, prod.tourney.chessClock, { mode: 'any', live: true, ticking: true, description: 'Ruan\'s in-game bar along the bottom: black left, white right, both clocks in the middle, the round (GRAND FINAL BEST OF 11) and match number above, and in a longer match a box per point needed (filled as they score).' }),
    G('chess_players_lt', 'Chess players (LT)', 'Tournament', 'lt', 'chess', 30, prod.tourney.chessPlayers, { mode: 'any', live: true, description: 'White against black: names, titles, ratings, the round and board, the result when it is in.' }),
    G('advert', 'Advert', 'Production', 'fs', 'advert', 50, prod.advert, { mode: 'any', inputs: ['image', 'layout', 'text'], description: 'Sponsor board. Play adverts and playlists from RFP Manager → Adverts.' }),
  ];
}

// ============================================================================ controller
function makeGfx(app) {
  const amcp = new Amcp(() => app.config.caspar);
  const onAir = new Map();          // "ch-layer" -> entry
  const pendingClear = new Map();
  const listeners = new Set();
  const amcpLog = [];
  let fixtureId = null, eventId = null, tourney = null, strip = '', autoWipes = false, playlist = null, adTimer = null, refreshTimer = null, provider = () => null;
  const AD_LAYER = 50;

  const doc = (id) => { const d = id && app.cache.get(id); return d && !d.deleted ? d : null; };
  const get = (id) => { const d = doc(id); return d ? d.data : null; };
  const list = (team, type) => [...app.cache.values()].filter((d) => !d.deleted && d.team === team && d.type === type);
  // the production on air with its own event graphics (1.40.0) – only while no match is on air
  const eventDoc = () => { const d = !fixtureId && eventId ? doc(eventId) : null; return d && d.type === 'production' ? d : null; };
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '').trim()) ? String(v).trim() : '');
  function eventLook(d) {
    d = d || eventDoc();
    if (!d) return null;
    const e = d.data || {}, org = get(d.team) || {};
    return { id: d.id, team: d.team, name: String(e.gfxName || e.name || '').trim(), type: e.type || '', color1: hex(e.gfxColor1) || '#232323', color2: hex(e.gfxColor2) || hex(org.accentColor) || '#00ff82',
      logo: e.gfxLogo || '', logo2: e.gfxLogo2 || '', bg: e.gfxBg || '',
      people: (Array.isArray(e.gfxPeople) ? e.gfxPeople : []).filter((x) => x && String(x.name || x.title || '').trim()).slice(0, 200).map((x) => ({ name: String(x.name || ''), title: String(x.title || '') })),
      strips: (Array.isArray(e.gfxStrips) ? e.gfxStrips : []).map((x) => String((x && x.text) || '').trim()).filter(Boolean).slice(0, 60) };
  }
  const emit = (msg) => { for (const fn of listeners) { try { fn(msg); } catch { /* ignore */ } } };
  const changed = () => emit({ type: 'changed' });
  const C = () => app.config.caspar || {};
  const programCh = () => Number(C().channel) || 1, previewCh = () => Number(C().previewChannel) || 2;
  const keyOf = (ch, layer) => `${ch}-${layer}`;

  function addLog(direction, text, error) {
    const entry = { time: new Date().toISOString(), direction, text: String(text).length > 600 ? String(text).slice(0, 600) + '…' : String(text), error: !!error };
    amcpLog.push(entry); if (amcpLog.length > 300) amcpLog.shift();
    emit({ type: 'log', entry });
  }
  async function send(command) {
    if (!amcp.enabled) return;
    addLog('>>', command);
    try { const r = await amcp.send(command); addLog('<<', `${r.code} ${r.text}`); }
    catch (e) { addLog('<<', e.message, true); }
  }
  amcp.on('state', () => { addLog('sys', amcp.connected ? `Connected to CasparCG ${amcp.status().host}:${amcp.status().port}` : (amcp.enabled ? 'CasparCG not connected' : 'CasparCG output switched off')); changed(); });

  // ---- production builders ------------------------------------------------------------------
  const niceDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : iso || '');
  function table(d, title, subtitle, headers, rows) {
    d.set('layout', 'table').set('title', title).set('subtitle', subtitle).set('cols', headers.length).set('rows', rows.length);
    headers.forEach((h, i) => d.set(`h${i + 1}`, h));
    rows.forEach((r, i) => { r.cells.forEach((x, j) => d.set(`r${i + 1}_c${j + 1}`, x)); d.set(`r${i + 1}_hl`, !!r.hl); });
    return d;
  }
  const base = (c) => { const org = get(c.team) || {}; return new D().set('accent', org.accentColor || '#00ff82').set('org_name', org.name); };

  // ---- tournaments (1.51.0): pairings, standings / crosstable, score pools and the knockout bracket of the tournament on
  // air, and the chess board, clock and players of its board. Flat keys (p1_a, s1_r3, c2_g1_score, k1_m2_a …) so the
  // operator's own templates can use them too.
  const TPAGE = 10;
  const clockText = (ms) => { ms = Math.max(0, Number(ms) || 0); const t = Math.ceil(ms / 1000), h0 = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return h0 ? `${h0}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`; };
  function tview(c) {
    if (!c.tourney || !app.tournament) return null;
    try { return app.tournament.view(c.tourney.competition); } catch { return null; }
  }
  const tround = (v, c) => (v.rounds.find((r) => r.n === Number(c.tourney.round)) || v.rounds[v.rounds.length - 1] || null);
  const tbase = (c, v, layout) => base(c).set('layout', layout).set('title', up(v ? v.name : 'TOURNAMENT')).set('season', up(v ? v.season : '')).set('format', up(v ? v.formatName : ''))
    .set('sport', up(v ? v.sport : '')).set('individual', v ? v.individual : '');
  const tname = (v, id) => (id && v.byId[id] ? v.byId[id].gfxName || v.byId[id].name : '');
  const tpage = (c, n) => { const pages = Math.max(1, Math.ceil(n / TPAGE)), p = Math.min(pages, Math.max(1, Number(c.p.page) || 1)); return { p, pages, from: (p - 1) * TPAGE }; };
  function tperson(d, k, v, id) {
    const e = (id && v.byId[id]) || {};
    d.set(k, up(tname(v, id))).set(k + '_title', e.title || '').set(k + '_rating', e.rating || '').set(k + '_logo', e.logo || '').set(k + '_image', e.image || '').set(k + '_nat', up(e.nationality || ''));
  }
  // the chess board on air: straight from the competition (the clock ticks: no standings worked out twice a second)
  function boardOf(c) {
    const t = c.tourney, comp = t ? doc(t.competition) : null, b = comp && comp.data.bracket;
    if (!b || !Array.isArray(b.rounds) || !b.rounds.length) return null;
    const r = b.rounds.find((x) => x.n === Number(t.round)) || b.rounds[b.rounds.length - 1];
    const p = (r.pairings || []).find((x) => x.board === (Number(t.board) || 1)) || (r.pairings || [])[0];
    if (!p) return null;
    const ent = new Map(app.tournament.entrantsOf(comp).map((e) => [e.id, e]));
    return { comp, r, p, a: ent.get(p.a) || null, b: ent.get(p.b) || null };
  }
  function chessBase(c, layout) {
    const B = boardOf(c), d = base(c).set('layout', layout);
    if (!B) return d.set('white', 'WHITE').set('black', 'BLACK').set('fen', new Chess().fen()).set('label', 'START THE TOURNAMENT FIRST');
    const { comp, r, p } = B, g = p.game || {}, now = Date.now();
    const who = (k, e) => d.set(k, up(e ? e.gfxName || e.name : p.b ? '' : 'BYE')).set(k + '_first', up(e ? e.first : '')).set(k + '_last', up(e ? e.last : ''))
      .set(k + '_title', e ? e.title : '').set(k + '_rating', e && e.rating ? e.rating : '').set(k + '_nat', up(e ? e.nationality : '')).set(k + '_image', e ? e.image : '');
    // a match over several games swaps colours every game (1.52.0)
    const S = app.tournament.seriesOf(comp, r, p), wA = S.white === 'a';
    who('white', wA ? B.a : B.b); who('black', wA ? B.b : B.a);
    const fmt = comp.data.bracket.format, rname = fmt === 'ko' ? up(Brackets.roundName(Math.max(1, r.pairings.length))) : 'ROUND ' + r.n;
    d.set('title', up(comp.data.name || '')).set('round', r.n).set('board', p.board).set('label', `${rname} · BOARD ${p.board}`);
    // the result of this game in colours (1-0 = white won)
    const gr = S.bestOf > 1 ? g.result || '' : p.result || '';
    const wWon = (gr === 'A' || gr === 'AF') === wA && (gr === 'A' || gr === 'B' || gr === 'AF' || gr === 'BF');
    d.set('result', gr === 'D' ? '½-½' : gr ? (wWon ? '1-0' : '0-1') : '').set('status', up(g.status || '')).set('ply', (g.moves || []).length);
    // the match: best of, points each (by colour), the bar's two labels
    const wPts = wA ? S.score.a : S.score.b, bPts = wA ? S.score.b : S.score.a;
    d.set('best_of', S.bestOf).set('need', S.bestOf > 1 ? S.need : '').set('game_no', S.gameNo).set('w_pts', wPts).set('b_pts', bPts).set('w_score', Brackets.half(wPts)).set('b_score', Brackets.half(bPts));
    d.set('label_left', S.bestOf > 1 ? `${S.final ? 'GRAND FINAL' : rname} BEST OF ${S.bestOf}` : fmt === 'ko' ? rname : `${up(comp.data.gfxName || comp.data.name || '')} · ${rname}`.replace(/^ · /, ''))
      .set('label_right', S.bestOf > 1 ? `MATCH ${S.gameNo}` : `BOARD ${p.board}`);
    const cl = g.clock;
    if (cl) {
      const left = (s) => Math.max(0, (Number(cl[s]) || 0) - (cl.running === s ? now - (cl.at || now) : 0));
      d.set('w_text', clockText(left('w'))).set('b_text', clockText(left('b'))).set('running', p.result || g.result ? '' : cl.running || '').set('w_low', left('w') < 60000).set('b_low', left('b') < 60000).set('clock', '1');
    } else d.set('w_text', '').set('b_text', '').set('running', '').set('clock', '');
    return { d, B, g };
  }
  const tprod = {
    pairings(c) {
      const v = tview(c), d = tbase(c, v, 'pairings');
      const r = v && tround(v, c);
      if (!r) return d.set('subtitle', 'NO ROUNDS YET').set('rows', 0);
      const k = v.rounds.indexOf(r), H = Brackets.history(v.entrants, v.rounds.slice(0, k), { points: v.points });
      const pg = tpage(c, r.pairings.length), rows = r.pairings.slice(pg.from, pg.from + TPAGE);
      d.set('subtitle', up(r.name) + (pg.pages > 1 ? ` · ${pg.p}/${pg.pages}` : '')).set('rows', rows.length).set('round', r.n);
      rows.forEach((p, i) => {
        const n = i + 1;
        d.set(`p${n}_board`, p.board);
        tperson(d, `p${n}_a`, v, p.a); d.set(`p${n}_a_pts`, H[p.a] ? Brackets.half(H[p.a].points) : '');
        if (p.b) { tperson(d, `p${n}_b`, v, p.b); d.set(`p${n}_b_pts`, H[p.b] ? Brackets.half(H[p.b].points) : ''); } else d.set(`p${n}_b`, 'BYE').set(`p${n}_b_pts`, '');
        let res = p.resultText || '';
        if (!v.individual && p.fixture) { const f = get(p.fixture); if (f && f.result && f.result.a !== undefined && f.result.a !== '') res = `${f.result.a}-${f.result.b}`; }
        d.set(`p${n}_res`, p.b ? res : '').set(`p${n}_bye`, !p.b).set(`p${n}_live`, !p.result && p.game && p.game.ply > 0);
      });
      return d;
    },
    standings(c) {
      const v = tview(c), d = tbase(c, v, 'standings');
      if (!v || !v.rounds.length) return d.set('subtitle', 'NO ROUNDS YET').set('rows', 0);
      const st = v.standings, done = v.rounds.filter((r) => r.complete).length, nR = Math.min(11, v.rounds.length);
      const pg = tpage(c, st.rows.length), rows = st.rows.slice(pg.from, pg.from + TPAGE);
      d.set('subtitle', `${done ? 'AFTER ROUND ' + done : 'STANDINGS'}${pg.pages > 1 ? ` · ${pg.p}/${pg.pages}` : ''}`).set('rows', rows.length).set('rounds', nR);
      const tb = st.tiebreaks.filter((t) => t !== 'rating' && t !== 'wins').slice(0, 2);
      const short = { bh1: 'BH-1', bh: 'BH', sb: 'SB' };
      tb.forEach((t, i) => d.set(`tb${i + 1}_label`, short[t] || up(t)));
      d.set('tbs', tb.length);
      rows.forEach((r, i) => {
        const n = i + 1;
        d.set(`s${n}_rank`, r.rank); tperson(d, `s${n}_name`, v, r.id);
        d.set(`s${n}_pts`, r.pointsText).set(`s${n}_wdl`, `${r.wins}-${r.draws}-${r.losses}`).set(`s${n}_played`, r.played).set(`s${n}_out`, r.withdrawn);
        tb.forEach((t, j) => d.set(`s${n}_tb${j + 1}`, Brackets.half(r[t])));
        for (let j = 0; j < nR; j++) { const cell = r.cells[j] || {}; d.set(`s${n}_r${j + 1}`, cell.text || '').set(`s${n}_r${j + 1}_res`, cell.res || ''); }
      });
      return d;
    },
    pools(c) {
      const v = tview(c), d = tbase(c, v, 'pools');
      if (!v || v.format !== 'swiss' || !v.rounds.length) return d.set('subtitle', v && v.format !== 'swiss' ? 'SCORE POOLS ARE FOR SWISS' : 'NO ROUNDS YET').set('cols', 0);
      const cols = v.pools.map((x) => ({ label: `ROUND ${x.round}`, groups: x.groups.map((g) => ({ score: g.score, label: g.label, count: g.ids.length })) }));
      if (v.rounds[v.rounds.length - 1].complete) {                  // after the last round in: where they stand now
        const m = new Map(); for (const r of v.standings.rows) m.set(r.points, (m.get(r.points) || 0) + 1);
        cols.push({ label: 'NOW', groups: [...m].sort((a, b) => b[0] - a[0]).map(([score, count]) => ({ score, label: Brackets.half(score), count })) });
      }
      const show = cols.slice(-8);
      d.set('subtitle', 'SCORE GROUPS').set('cols', show.length).set('win', v.points.win).set('draw', v.points.draw);
      show.forEach((col, j) => {
        d.set(`c${j + 1}_label`, col.label).set(`c${j + 1}_n`, Math.min(12, col.groups.length));
        col.groups.slice(0, 12).forEach((g, k) => d.set(`c${j + 1}_g${k + 1}_score`, g.label).set(`c${j + 1}_g${k + 1}_value`, g.score).set(`c${j + 1}_g${k + 1}_count`, g.count));
      });
      return d;
    },
    bracket(c) {
      const v = tview(c), d = tbase(c, v, 'bracket');
      if (!v || v.format !== 'ko' || !v.tree.length) return d.set('subtitle', v && v.format !== 'ko' ? 'THE BRACKET IS FOR KNOCKOUTS' : 'NO ROUNDS YET').set('cols', 0);
      const tree = v.tree.slice(-5);
      d.set('subtitle', up(tree[0].name === v.tree[0].name ? 'KNOCKOUT' : 'FROM THE ' + tree[0].name)).set('cols', tree.length);
      tree.forEach((col, j) => {
        d.set(`k${j + 1}_name`, up(col.name)).set(`k${j + 1}_n`, col.matches.length);
        col.matches.forEach((m, i) => {
          const k = `k${j + 1}_m${i + 1}`;
          d.set(`${k}_a`, up(m.a ? tname(v, m.a) : m.b ? '' : 'TBC')).set(`${k}_b`, up(m.b ? tname(v, m.b) : m.a ? 'BYE' : 'TBC'));
          d.set(`${k}_a_logo`, (v.byId[m.a] || {}).logo || '').set(`${k}_b_logo`, (v.byId[m.b] || {}).logo || '');
          let as = '', bs = '';
          if (m.fixture) { const f = get(m.fixture); if (f && f.result && f.result.a !== undefined && f.result.a !== '') { as = f.result.a; bs = f.result.b; } }
          else if (m.result && m.b) { const t = (Brackets.RESULT_TEXT[m.result] || '').split('-'); as = t[0] || ''; bs = t[1] || ''; }
          d.set(`${k}_as`, as).set(`${k}_bs`, bs).set(`${k}_w`, m.winner && m.winner === m.a ? 'a' : m.winner && m.winner === m.b ? 'b' : '');
        });
      });
      const fin = v.tree[v.tree.length - 1].matches[0];
      d.set('champion', fin && fin.winner ? up(tname(v, fin.winner)) : '');
      return d;
    },
    chessBoard(c) {
      const r = chessBase(c, 'board');
      if (!r.d) return r;
      const { d, g } = r, chess = new Chess();
      let last = null;
      for (const m of g.moves || []) last = chess.move(m, { sloppy: true }) || last;
      d.set('fen', (g.fen || chess.fen()).split(' ')[0]).set('turn', chess.turn()).set('from', last ? last.from : '').set('to', last ? last.to : '').set('check', chess.in_check());
      const moves = g.moves || [], start = Math.max(0, moves.length - 12 - (moves.length % 2));
      const out = []; for (let i = start; i < moves.length; i += 2) out.push(`${i / 2 + 1}. ${moves[i]}${moves[i + 1] ? ' ' + moves[i + 1] : ''}`);
      return d.set('moves', out.join('\n')).set('last', moves.length ? `${Math.floor((moves.length - 1) / 2) + 1}.${moves.length % 2 ? '' : '..'} ${moves[moves.length - 1]}` : '');
    },
    chessClock(c) { const r = chessBase(c, 'clock'); return r.d || r; },
    chessPlayers(c) { const r = chessBase(c, 'players'); return r.d || r; },
  };
  const prod = {
    tourney: tprod,
    // event graphics (1.40.0): the look comes from buildData (event_* / comp_* keys); these send the text
    eventLt: (c) => base(c).set('layout', 'lt').set('line1', '').set('line2', ''),
    eventStrip: (c) => base(c).set('layout', 'strip').set('line1', up((c.event && c.event.name) || (get(c.team) || {}).name || '')).set('line2', ''),
    eventFs: (c) => base(c).set('layout', 'fs').set('title', (c.event && c.event.name) || '').set('subtitle', '').set('body', ''),
    countdown: (c) => base(c).set('layout', 'countdown').set('label', 'STARTING IN').set('time', ''),
    // Ruan's status strip (1.25.2): the match in the dark box, what is going on in the accent box (weather delay, drinks,
    // highlights …). line1 "SA v BAN - 3RD T20" from the match on air (team short names, the match's own name, else the
    // competition); the team's dark grey when the match has no competition colours
    statusStrip: (text) => (c) => {
      const d = base(c).set('layout', 'strip'), f = c.fixture ? c.fixture.data : null, comp = f ? get(f.competition) : null;
      let l1 = '';
      if (f) {
        const A = Schema.snapshotTeam(get, f.team1, 'Home'), B = Schema.snapshotTeam(get, f.team2, 'Away');
        l1 = `${up(A.short || A.name)} v ${up(B.short || B.name)}` + ((f.name || (comp && comp.name)) ? ' - ' + up(f.name || comp.name) : '');
      } else { const org = get(c.team) || {}; l1 = up(org.name || ''); }
      if (!comp || !comp.primaryColor) d.set('comp_color1', '#232323');
      return d.set('line1', l1).set('line2', text);
    },
    // weather at the venue (1.25.0): from app.weather (empty lines until the first answer comes in)
    weatherLt(c) {
      const w = app.weather ? app.weather.vars(c.fixture) : {}, d = base(c).set('layout', 'text');
      Object.entries(w).forEach(([k, v]) => d.set(k, v));
      if (w.weather_on !== '1') return d.set('line1', 'WEATHER').set('line2', c.fixture ? 'Waiting for the weather at the venue' : 'Choose a match with a venue first');
      return d.set('line1', ['WEATHER', w.weather_venue].filter(Boolean).join(' · ')).set('line2', up(w.weather_line));
    },
    // Ruan's weather bar (1.26.0, templates/rfp/weather.html): version day (MAX / MIN) or now (feels like); Automatic
    // shows the day before the match and now once it is Live (or over). Graphics control → Weather → Version.
    weatherBar(c) {
      const w = app.weather ? app.weather.vars(c.fixture) : {}, d = base(c).set('layout', 'weather'), f = c.fixture ? c.fixture.data : null;
      const comp = f ? get(f.competition) : null;
      if (!comp || !comp.primaryColor) d.set('comp_color1', '#262626');
      const pick = weatherVersion === 'day' || weatherVersion === 'now' ? weatherVersion : (f && ['Live', 'Completed'].includes(f.status) ? 'now' : 'day');
      d.set('version', pick);
      if (w.weather_on !== '1') return d.set('venue', c.fixture ? 'WAITING FOR THE WEATHER' : 'CHOOSE A MATCH WITH A VENUE').set('city', '');
      return d.set('venue', w.weather_venue).set('city', w.weather_city).set('max', w.weather_max).set('min', w.weather_min).set('feels', w.weather_feels || w.weather_temp)
        .set('wind', w.weather_wind_kmh ? w.weather_wind_kmh + 'km/h' : '').set('wind_dir', w.weather_wind_dir).set('rain', w.weather_rain_chance || '0%').set('conditions', w.weather_conditions);
    },
    lightningLt(c) {
      const v = app.lightning ? app.lightning.vars() : {}, d = base(c).set('layout', 'text');
      Object.entries(v).forEach(([k, x]) => d.set(k, x));
      if (v.lightning_on !== '1' && !v.lightning_line) return d.set('line1', 'LIGHTNING').set('line2', 'Switch the lightning watch on in Graphics control');
      return d.set('line1', v.lightning_level === 'danger' ? 'PLAY SUSPENDED: LIGHTNING' : v.lightning_status || 'LIGHTNING').set('line2', up([v.lightning_line, v.lightning_allclear].filter(Boolean).join(' · ')));
    },
    weatherFs(c) {
      const w = app.weather ? app.weather.vars(c.fixture) : {}, d = base(c);
      if (w.weather_on !== '1') return table(d, 'WEATHER', c.fixture ? 'Waiting for the weather at the venue' : 'Choose a match with a venue first', [], []);
      const rows = [{ cells: ['NOW', w.weather_temp, up(w.weather_desc), w.weather_wind, w.weather_rain_chance], hl: true }];
      for (let i = 1; i <= 6; i++) if (w[`weather_h${i}_time`]) rows.push({ cells: [w[`weather_h${i}_time`], w[`weather_h${i}_temp`], up(w[`weather_h${i}_desc`]), w[`weather_h${i}_wind`], w[`weather_h${i}_rain`]] });
      table(d, 'WEATHER', up([w.weather_venue, w.weather_today].filter(Boolean).join(' · ')), ['', 'TEMP', 'SKY', 'WIND', 'RAIN'], rows);
      Object.entries(w).forEach(([k, v]) => d.set(k, v));
      return d;
    },
    standings(c) {
      const f = c.fixture ? c.fixture.data : null, comp = f ? get(f.competition) : null, d = base(c);
      if (!f || !comp) return table(d, 'LOG', 'Choose a match that belongs to a competition', [], []);
      const n = (v, def) => (v === undefined || v === '' || v === null ? def : Number(v));
      const rows = Scoring.standings(list(c.team, 'fixture').map((x) => Object.assign({ id: x.id }, x.data)).filter((x) => x.competition === f.competition), { win: n(comp.pointsWin, 3), draw: n(comp.pointsDraw, 1), loss: n(comp.pointsLoss, 0), teams: (comp.teams || []).map((t) => t && t.team), name: (id) => Schema.snapshotTeam(get, id, '').name });
      return table(d, up(comp.name), up([comp.season, 'LOG'].filter(Boolean).join(' · ')), ['', 'TEAM', 'P', 'W', 'D', 'L', '+/-', 'PTS'],
        rows.slice(0, 12).map((r, i) => ({ cells: [i + 1, up(r.name), r.P, r.W, r.D, r.L, r.PD > 0 ? '+' + r.PD : r.PD, r.Pts], hl: r.id === f.team1 || r.id === f.team2 }))).set('logo', comp.logo).set('color1', comp.primaryColor);
    },
    fixtures(c) {
      const f = c.fixture ? c.fixture.data : null, d = base(c);
      if (!f) return table(d, 'FIXTURES', 'Choose a match first', [], []);
      const comp = get(f.competition) || {};
      const all = list(c.team, 'fixture').filter((x) => (f.competition ? x.data.competition === f.competition : x.data.startDate === f.startDate)).sort((a, b) => String(a.data.startDate + a.data.startTime).localeCompare(String(b.data.startDate + b.data.startTime)));
      const same = all.filter((x) => x.data.startDate === f.startDate), use = (same.length > 1 ? same : all).slice(0, 10);
      const names = (x) => { const r = x.data.result; return r && r.teams ? r.teams : [Schema.snapshotTeam(get, x.data.team1, 'Home').name, Schema.snapshotTeam(get, x.data.team2, 'Away').name]; };
      return table(d, up(comp.name || 'Fixtures'), up(same.length > 1 ? niceDate(f.startDate) : 'Fixtures & Results'), ['', '', ''], use.map((x) => {
        const r = x.data.result, t = names(x);
        return { cells: [up(t[0]), r && r.started ? r.text : (x.data.startTime || 'v'), up(t[1])], hl: x.id === c.fixture.id };
      })).set('noheader', '1').set('center', '1').set('logo', comp.logo).set('color1', comp.primaryColor);
    },
    // 1.58.0: one team's fixtures and results (Home = team 1 of the match on air, Away = team 2), the five before this
    // match and the five after
    teamFixtures(c) {
      const f = c.fixture ? c.fixture.data : null, d = base(c);
      if (!f) return table(d, 'FIXTURES', 'Choose a match first', [], []);
      const side = c.p.team === 'B' ? 'B' : 'A', id = side === 'A' ? f.team1 : f.team2, me = Schema.snapshotTeam(get, id, side === 'A' ? 'Home' : 'Away');
      const mine = list(c.team, 'fixture').filter((x) => id && (x.data.team1 === id || x.data.team2 === id)).sort((a, b) => String(a.data.startDate + a.data.startTime).localeCompare(String(b.data.startDate + b.data.startTime)));
      const i = Math.max(0, mine.findIndex((x) => x.id === c.fixture.id)), use = mine.slice(Math.max(0, i - 5), i + 6);
      const names = (x) => { const r = x.data.result; return r && r.teams ? r.teams : [Schema.snapshotTeam(get, x.data.team1, 'Home').name, Schema.snapshotTeam(get, x.data.team2, 'Away').name]; };
      const short = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
      return table(d, up(me.name), 'FIXTURES & RESULTS', ['', '', ''], use.map((x) => {
        const r = x.data.result, t = names(x);
        return { cells: [up(t[0]), r && r.started ? r.text : up([short(x.data.startDate), x.data.startTime].filter(Boolean).join(' ')) || 'v', up(t[1])], hl: x.id === c.fixture.id };
      })).set('noheader', '1').set('center', '1').set('team', side).set('color1', me.color1 || '');
    },
    // 1.58.0: head to head – the earlier matches between the two teams of the match on air (the same clubs, any squad of
    // theirs), newest first, with the wins and draws
    headToHead(c) {
      const f = c.fixture ? c.fixture.data : null, d = base(c);
      if (!f) return table(d, 'HEAD TO HEAD', 'Choose a match first', [], []);
      const clubOf = (id) => { const sq = id ? get(id) : null; return (sq && sq.club) || id || ''; };
      const kA = clubOf(f.team1), kB = clubOf(f.team2), A = Schema.snapshotTeam(get, f.team1, 'Home'), B = Schema.snapshotTeam(get, f.team2, 'Away');
      const meet = list(c.team, 'fixture').filter((x) => x.id !== c.fixture.id && x.data.result && x.data.result.finished && kA && kB
        && ((clubOf(x.data.team1) === kA && clubOf(x.data.team2) === kB) || (clubOf(x.data.team1) === kB && clubOf(x.data.team2) === kA)))
        .sort((a, b) => String(b.data.startDate).localeCompare(String(a.data.startDate)));
      let wA = 0, wB = 0, dr = 0;
      for (const x of meet) { const w = x.data.result.winner, k = w === 0 ? clubOf(x.data.team1) : w === 1 ? clubOf(x.data.team2) : ''; if (k === kA) wA++; else if (k === kB) wB++; else dr++; }
      const sub = meet.length ? `${up(A.shortName || A.name)} ${wA} WIN${wA === 1 ? '' : 'S'}  ·  ${dr} DRAW${dr === 1 ? '' : 'S'}  ·  ${up(B.shortName || B.name)} ${wB} WIN${wB === 1 ? '' : 'S'}` : 'THE FIRST TIME THESE TEAMS MEET';
      return table(d, 'HEAD TO HEAD', sub, ['', '', ''], meet.slice(0, 8).map((x) => {
        const r = x.data.result, t = r.teams || [Schema.snapshotTeam(get, x.data.team1, 'Home').name, Schema.snapshotTeam(get, x.data.team2, 'Away').name];
        return { cells: [up(t[0]), r.text + (x.data.startDate ? '  ·  ' + x.data.startDate.slice(0, 4) : ''), up(t[1])] };
      })).set('noheader', '1').set('center', '1').set('wins_a', wA).set('wins_b', wB).set('draws', dr).set('meetings', meet.length);
    },
    advert: (c) => base(c).set('layout', 'full').set('image', '').set('sponsor', '').set('name', '').set('text', '').set('clip', ''),
    // ---- the slanted full frames (1.20.0): the website's look on air – log, both squads, a squad with pictures
    standingsMini(c) {
      const d = prod.standingsSlant(c).set('layout', 'standings_mini'), n = Number(d.rows) || 0, rows = [];
      for (let i = 1; i <= n; i++) rows.push(`${i} ${d[`r${i}_short`] || d[`r${i}_name`]} ${d[`r${i}_c5`]}`);
      return d.set('line1', [d.title, 'STANDINGS'].filter(Boolean).join(' ')).set('line2', rows.join('  ·  '));
    },
    // tournament fours / sixes: every match of the competition that was scored here (this one live)
    boundaries: (scope, kind) => (c) => {
      const f = c.fixture ? c.fixture.data : null, word = kind === 'sixes' ? 'SIXES' : 'FOURS', d = base(c).set('layout', 'numbers');
      let n = c.s.innings.reduce((t, s) => t + s.batting.reduce((a, b) => a + (Number(b[kind]) || 0), 0), 0);
      if (f && f.competition) for (const x of list(c.team, 'fixture')) if (x.id !== c.fixture.id && x.data.competition === f.competition) n += boundaryCount(x)[kind];
      return d.set('label1', 'TOURNAMENT').set('label2', word).set('value', n).set('line1', 'TOURNAMENT ' + word).set('line2', n);
    },
    standingsSlant(c) {
      const f = c.fixture ? c.fixture.data : null, comp = f ? get(f.competition) : null, d = base(c).set('layout', 'standings');
      if (!f || !comp) return d.set('title', 'LOG').set('subtitle', 'Choose a match that belongs to a competition').set('rows', 0).set('cols', 0);
      const n = (v, def) => (v === undefined || v === '' || v === null ? def : Number(v));
      const cricket = String(f.sport || comp.sport || '').toLowerCase() === 'cricket';
      const rows = Scoring.standings(list(c.team, 'fixture').map((x) => Object.assign({ id: x.id }, x.data)).filter((x) => x.competition === f.competition),
        { win: n(comp.pointsWin, cricket ? 4 : 3), draw: n(comp.pointsDraw, cricket ? 2 : 1), loss: n(comp.pointsLoss, 0), teams: (comp.teams || []).map((t) => t && t.team), name: (id) => Schema.snapshotTeam(get, id, '').name });
      const nrr = (r) => (Number.isFinite(r.NRR) ? (r.NRR >= 0 ? '+' : '') + r.NRR.toFixed(3) : '–');
      // Ruan's design: P W L DIF PTS – DIF is the net run rate in cricket (else points difference). BP became PTS in 1.21.14
      const cols = [['P', (r) => r.P], ['W', (r) => r.W], ['L', (r) => r.L], ['DIF', cricket ? nrr : (r) => (r.PD > 0 ? '+' + r.PD : r.PD)], ['PTS', (r) => r.Pts]];
      d.set('title', up(comp.name)).set('subtitle', up([comp.season, 'STANDINGS'].filter(Boolean).join(' '))).set('logo', comp.logo).set('color1', comp.primaryColor || '#1d1d3a').set('color2', comp.secondaryColor || '')
        .set('cols', cols.length).set('rows', Math.min(rows.length, 10));
      cols.forEach(([h], j) => d.set(`h${j + 1}`, h));
      // _on and _text (1.21.13): which rows are there, and a readable text colour on a highlighted row – for CG Motion templates
      for (let i = 0; i < 10; i++) d.set(`r${i + 1}_on`, i < rows.length ? '1' : '0');
      rows.slice(0, 10).forEach((r, i) => {
        const t = Schema.snapshotTeam(get, r.id, r.name);
        d.set(`r${i + 1}_text`, r.id === f.team1 || r.id === f.team2 ? textOn(t.color1) : '#111111');
        d.set(`r${i + 1}_pos`, i + 1).set(`r${i + 1}_name`, up(t.long || t.name || r.name)).set(`r${i + 1}_short`, up(t.short || '')).set(`r${i + 1}_logo`, t.logo).set(`r${i + 1}_color`, t.color1).set(`r${i + 1}_hl`, r.id === f.team1 || r.id === f.team2);
        cols.forEach(([, v], j) => d.set(`r${i + 1}_c${j + 1}`, v(r)));
      });
      return d;
    },
    squadsSlant(c) {
      const f = c.fixture ? c.fixture.data : null, d = base(c).set('layout', 'squads');
      if (!f) return d.set('title', 'SQUADS').set('a_count', 0).set('b_count', 0);
      const comp = get(f.competition) || {};
      d.set('title', up(comp.name || '')).set('subtitle', 'SQUADS').set('logo', comp.logo).set('color1', comp.primaryColor || '#23214f');
      for (const [k, side] of [['a', 'A'], ['b', 'B']]) {
        const t = sideTeam(f, side), ps = sidePlayers(f, side).slice(0, 11);
        d.set(`${k}_name`, up(t.long || t.name)).set(`${k}_logo`, t.logo).set(`${k}_color`, t.color1).set(`${k}_color2`, t.color2).set(`${k}_count`, ps.length);
        for (let i = 0; i < 11; i++) d.set(`${k}${i + 1}_on`, i < ps.length ? '1' : '0');
        d.set(`${k}_text`, textOn(t.color1));
        ps.forEach((p, i) => d.set(`${k}${i + 1}_first`, up(p.first)).set(`${k}${i + 1}_last`, up(p.last)).set(`${k}${i + 1}_fl`, up(p.first) + '|' + up(p.last)).set(`${k}${i + 1}_role`, p.role).set(`${k}${i + 1}_c`, p.captain).set(`${k}${i + 1}_wk`, p.keeper).set(`${k}${i + 1}_os`, p.overseas));
      }
      return d;
    },
    squadPics(c) {
      const f = c.fixture ? c.fixture.data : null, d = base(c).set('layout', 'squadpics');
      if (!f) return d.set('name', 'SQUAD').set('count', 0);
      const side = String((c.p && c.p.team) || 'A').toUpperCase() === 'B' ? 'B' : 'A', t = sideTeam(f, side), o = sideTeam(f, side === 'A' ? 'B' : 'A'), comp = get(f.competition) || {};
      const ps = sidePlayers(f, side).slice(0, 11);   // the design has 6 + 5 (1.21.14; 5 + 5 before)
      d.set('name', up(t.long || t.name)).set('subtitle', o.name ? 'SQUAD vs ' + up(o.long || o.name) : 'SQUAD').set('team_logo', t.logo).set('logo', comp.logo).set('comp_color', comp.primaryColor || '#1e1f4f')
        .set('color1', t.color1).set('color2', t.color2).set('count', ps.length);
      for (let i = 0; i < 11; i++) d.set(`p${i + 1}_on`, i < ps.length ? '1' : '0');
      d.set('text_color', textOn(t.color1));
      ps.forEach((p, i) => d.set(`p${i + 1}_first`, up(p.first)).set(`p${i + 1}_last`, up(p.last)).set(`p${i + 1}_img`, p.image).set(`p${i + 1}_role`, p.role).set(`p${i + 1}_c`, p.captain).set(`p${i + 1}_wk`, p.keeper).set(`p${i + 1}_os`, p.overseas));
      return d;
    },
  };
  // a side of a match: its team, and its players – the scorer's team sheet (playing XI first) when there is one, else the squad
  function sideTeam(f, side) { return Schema.snapshotTeam(get, side === 'B' ? f.team2 : f.team1, side === 'B' ? 'Away' : 'Home'); }
  function sidePlayers(f, side) {
    const kind = (x) => { x = String(x || '').toLowerCase(); return /keep|\bwk\b/.test(x) ? 'wk' : /all.?round/.test(x) ? 'ar' : /bowl/.test(x) ? 'bowl' : /bat/.test(x) ? 'bat' : ''; };
    const doc0 = (id) => (id ? get(id) : null) || {};
    const tagsOf = (p) => (Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',')).map((x) => String(x).trim().toLowerCase());
    const one = (id, name, role, captain, keeper, photo) => {
      const p = doc0(id), w = String(name || '').trim().split(/\s+/);
      const first = p.name || (w.length > 1 ? w[0] : ''), last = p.surname || (w.length > 1 ? w.slice(1).join(' ') : w[0] || '');
      const r = kind(role || p.position || p.positionType);
      return { first, last, role: r, captain: !!captain, keeper: !!keeper || r === 'wk', overseas: tagsOf(p).some((x) => x === 'overseas' || x === 'international'), image: photo || p.image || '' };
    };
    const live = f.live && f.live.kind === 'cricket' && f.live.match ? f.live.match[side === 'B' ? 'teamB' : 'teamA'] : null;
    if (live && (live.players || []).length) return live.players.map((x) => one(x.id, x.name, x.role, x.captain, x.keeper, x.photo));
    const t = sideTeam(f, side), starters = t.players.filter((x) => x.starter);
    return (starters.length >= 2 ? starters : t.players).map((x) => one(x.id, x.name, x.position || x.positionType, x.captain, false, x.image));
  }
  // fours and sixes of a stored match (its live scoring), worked out once per version of it
  const bcCache = new Map();
  function boundaryCount(x) {
    const m = x.data.live && x.data.live.kind === 'cricket' ? x.data.live.match : null, stamp = x.updatedAt || x.updated || x.rev || x.v || '';
    if (!m) return { fours: 0, sixes: 0 };
    const hit = bcCache.get(x.id);
    if (hit && hit.stamp === stamp && stamp !== '') return hit;
    let fours = 0, sixes = 0;
    try { for (const s of Cricket.compute(m).innings) for (const b of s.batting) { fours += Number(b.fours) || 0; sixes += Number(b.sixes) || 0; } } catch { /* a broken match counts nothing */ }
    const r = { stamp, fours, sixes }; bcCache.set(x.id, r);
    return r;
  }
  const catalog = createCatalog(prod);
  for (const g of catalog) {
    const o = (app.config.graphics || {})[g.id];
    if (!o) continue;
    if (String(o.template || '').trim()) g.customTemplate = o.template;
    if (o.channel > 0) g.channel = Number(o.channel);
    if (o.layer > 0) g.layer = Number(o.layer);
    if (String(o.format || '').trim()) g.format = o.format;
  }

  // ---- context ------------------------------------------------------------------------------
  const cleanFolder = (x) => String(x || '').replace(/["\r\n]/g, '').replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..').join('/');
  // The theme of the match on air (through its competition), and the folder used when a theme does not have a template.
  // Which theme is in use: the one chosen for this PC in Graphics control, else the competition's, else the production team's default.
  // themeChoice: '' = automatic, 'none' = always the standard graphics, or a theme id.
  let themeChoice = '';
  function activeTheme() {
    if (themeChoice === 'none') return null;
    const fx = doc(fixtureId), comp = fx && get(fx.data.competition), org = fx ? get(fx.team) : null;
    const anyOrg = org || ([...app.cache.values()].find((d) => d.type === 'org' && !d.deleted && d.data.defaultTheme) || {}).data || null;
    for (const [id, source] of [[themeChoice, 'chosen'], [comp && comp.theme, 'competition'], [anyOrg && anyOrg.defaultTheme, 'default']]) {
      const th = id && get(id);
      if (th && !th.archived) return { id, name: th.name || '', folder: cleanFolder(th.templateFolder), source };
    }
    return null;
  }
  async function setTheme(choice) {
    choice = String(choice || '');
    if (choice && choice !== 'none' && !(doc(choice) && doc(choice).type === 'theme')) fail(404, 'Theme not found');
    themeChoice = choice;
    await app.store.kvSet('gfx:theme', themeChoice);
    emit({ type: 'catalog' });
    await refreshLive();
    changed();
  }
  const themeState = () => { const at = activeTheme(); return { choice: themeChoice, active: at ? { id: at.id, name: at.name, source: at.source } : null,
    themes: [...app.cache.values()].filter((d) => d.type === 'theme' && !d.deleted).map((d) => ({ id: d.id, name: d.data.name || '' })).sort((a, b) => a.name.localeCompare(b.name)) }; };
  function baseFolder() { const fx = doc(fixtureId), org = (fx && get(fx.team)) || {}; return cleanFolder(org.templateFolder || C().templateFolder) || 'rfp'; }
  // A theme folder replaces a built-in template simply by holding a file of the same name (scorebug.html, lowerthird.html …);
  // anything it does not hold comes from the standard folder.
  function folderFor(template) {
    const th = activeTheme();
    if (th && th.folder) {
      let has = true;
      // 1.21.3: also when the PC uses RFP Manager's own template folder (no template path set) – before, every graphic then
      // looked in the theme's folder, also for templates the theme does not have
      try { has = !app.templates || !!app.templates.fileOf(`${th.folder}/${template}`); } catch { has = false; }
      if (has) return th.folder;
    }
    return baseFolder();
  }
  const folder = () => baseFolder();
  // 1.21.13: a theme can also replace one built-in graphic by holding a file named after it (batter_lt.html, bowling_card.html …):
  // that graphic alone plays it, with the same data – a whole TV package made in CG Motion, one template per graphic
  const themeFileFor = (id) => { const th = activeTheme(); if (!th || !th.folder || !app.templates || !id) return ''; try { return app.templates.fileOf(`${th.folder}/${id}`) ? `${th.folder}/${id}` : ''; } catch { return ''; } };
  // Ruan's status strip and weather bar (1.26.1: g.strip / g.own) stay the look of their graphics even while a theme has a
  // file of the same name; a template chosen for the graphic in Settings still wins
  const templateOf = (g) => g.customTemplate || (!g.user && !g.strip && !g.own && themeFileFor(g.id)) || `${folderFor(g.template)}/${g.template}`;
  // ---- graphics made from templates loaded out of this PC's template folder ("graphic" records) ----
  // A field value may contain {tokens} that are filled from the match on air, e.g. "{teamA_name} v {teamB_name}".
  let userCache = null;
  function liveMap(c, base) {
    let m = {};
    try { m = Object.assign({}, c.sport ? sdata(c, '') : Object.assign({}, common(c, ''), CB.scoreBug(c))); } catch { /* nothing on air */ }
    // a themed graphic that stands in for a built-in one can use everything that built-in graphic sends (line1, player_name …)
    // (only when that graphic belongs to the kind of match on air: a cricket graphic has nothing to say about a rugby match)
    if (base && (base.mode === 'any' || (base.mode === 'sport') === !!c.sport)) { try { Object.assign(m, base.build(c)); } catch { /* the built-in graphic has no data right now */ } }
    // the same names work for cricket and the other sports where they mean the same thing
    if (m.competition === undefined && m.tournament !== undefined) m.competition = m.tournament;
    if (m.tournament === undefined && m.competition !== undefined) m.tournament = m.competition;
    if (m.match_title === undefined && m.title !== undefined) m.match_title = m.title;
    if (!c.sport) {                                    // commentators under the same names for cricket as for the other sports
      const list = (c.m && c.m.commentators) || [];
      m.commentators = up(list.join('  &  ')); m.commentators_count = String(list.length);
      for (let i = 0; i < 4; i++) { m[`commentator${i + 1}`] = up(list[i] || ''); m[`comm${i + 1}`] = up(list[i] || ''); }
    }
    // the competition of the match on air: its logo and colours (tournament_* are the same values under the cricket name)
    const comp = c.fixture ? get(c.fixture.data.competition) : null;
    m.competition_logo = comp ? comp.logo || '' : ''; m.competition_color1 = comp ? comp.primaryColor || '' : ''; m.competition_color2 = comp ? comp.secondaryColor || '' : '';
    m.tournament_logo = m.competition_logo; m.tournament_color1 = m.competition_color1; m.tournament_color2 = m.competition_color2;
    const o = doc(c.team);
    m.org_name = o ? o.data.name || '' : ''; m.org_logo = o ? o.data.image || '' : ''; m.accent = o ? o.data.accentColor || '' : '';
    const d = new Date(c.now);
    m.date_text = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); m.time_text = d.toTimeString().slice(0, 5);
    if (app.devices) Object.assign(m, app.devices.vars());
    if (app.timeline) Object.assign(m, app.timeline.vars());
    if (app.automation) Object.assign(m, app.automation.vars());
    if (app.ocr) { Object.assign(m, app.ocr.vars()); if (!c.alt) Object.assign(m, app.ocr.overrides()); }   // score reader: {ocr_…}, and the sport values its boxes replace (the match on air only)
    if (app.weather && !c.alt) Object.assign(m, app.weather.vars(c.fixture));
    if (app.lightning && !c.alt) Object.assign(m, app.lightning.vars());   // the lightning watch: {lightning_line}, {lightning_allclear} …   // weather at the venue (1.25.0): {weather_temp}, {weather_line} …
    if (app.rocket && app.rocket.on) Object.assign(m, app.rocket.values());   // Rocket League {rl_…}    // custom variables {var_<key>} for the match on air   // the show timeline last started: timeline_section, timeline_next_in …   // vMix / ATEM / HyperDeck: vmix_streaming_time, atem_dsk1_onair …
    delete m.layout; delete m.graphic_id; delete m._anim;
    return m;
  }
  // Every value RFP Manager can feed a template right now, for linking template variables: [{ key, value (as a browser would show it), group }]
  function variables(graphicIds, others) {
    const c = context({}, '');
    const ids = String(graphicIds || '').split(',').filter(Boolean), fits = (g) => g && (g.mode === 'any' || (g.mode === 'sport') === !!c.sport);
    const linkedTo = ids.map((id) => catalog.find((g) => g.id === id)).filter(Boolean);
    const base = linkedTo.find(fits) || null;
    const _c = c, m = liveMap(_c, base), own = new Set(base ? (() => { try { return Object.keys(base.build(c)); } catch { return []; } })() : []), web = resolve(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, txt(v)])), 'web');
    const devIds = app.devices ? app.devices.ids() : [], isDev = (k) => devIds.some((d) => k.startsWith(d + '_'));
    const group = (k) => (isDev(k) ? 'Devices (vMix, ATEM, HyperDeck)' : /^weather_/.test(k) ? 'Weather at the venue' : /^lightning_/.test(k) ? 'Lightning watch' : /^ocr_/.test(k) ? 'Score reader (OCR)' : /^rl_/.test(k) ? 'Rocket League' : /^timeline_/.test(k) ? 'Timeline' : /^var_/.test(k) ? 'Custom variables' : /^team[AB]_cards?/.test(k) ? 'Cards and last event' : /^team[AB]_|^bat_|^bowl_/.test(k) ? 'Teams' : /^(org_|accent|date_text|time_text)/.test(k) ? 'Production' : /^(stat\d|leader\d|ev\d|col\d|xcol|set\d|scorers|table_|stats_|events_)/.test(k) ? 'Statistics and tables'
      : /(clock|shot|gt_ms|sinbin|_ms$|_sig$)/.test(k) ? 'Clocks' : /^(competition|tournament|venue|city|title|match_|format|sport|variant)/.test(k) ? 'Match' : /^(card_|last_|team[AB]_cards?)/.test(k) ? 'Cards and last event' : 'Score and state');
    const vars = Object.keys(web).sort().map((k) => ({ key: k, value: web[k], group: base && own.has(k) && !/^team[AB]_/.test(k) ? 'This graphic (' + base.name + ')' : /^(sl|rs)\d/.test(k) ? 'Lists and rows' : group(k) }));
    // Every other variable stays selectable too, whatever is on air: cricket values during a rugby match, the values of the
    // other sports, and what the other linked built-in graphics send. They are empty until a match of that kind is on air.
    const seen = new Set(vars.map((v) => v.key));
    const more = (key, grp, note) => { if (!key || seen.has(key) || key === 'layout' || key === 'graphic_id' || key === '_anim') return; seen.add(key); vars.push({ key, value: '', group: grp, note: note || '', away: true }); };
    // cricket: a sample match with an innings under way, so the batter, bowler and over values are listed before a ball is bowled
    let cc = Object.assign({}, c, { sport: null });
    try { const e = new Cricket.Engine(Cricket.newMatch()); e.startInnings('A'); cc = Object.assign(cc, { m: e.match, s: Cricket.compute(e.match) }); } catch { /* the match on air will do */ }
    try { for (const k of Object.keys(liveMap(cc, null)).sort()) more(k, c.sport ? 'Cricket (empty until a cricket match is on air)' : 'Cricket (empty until the innings starts)', 'cricket'); } catch { /* no cricket sample */ }
    for (const g of linkedTo) { if (g === base) continue; let keys = []; try { keys = Object.keys(g.build(Object.assign({}, c, { sport: g.mode === 'sport' ? c.sport : null }))); } catch { /* needs a match of its own kind */ } for (const k of keys.sort()) more(k, 'Linked graphic: ' + g.name, g.mode === 'sport' ? 'other sports' : 'cricket'); }
    if (app.automation) for (const v of [...app.cache.values()].filter((d) => d.type === 'variable' && !d.deleted)) more('var_' + app.automation.keyOf(v.data.key || v.data.name), 'Custom variables', (v.data.name || '') + ' (not for the match on air)');
    for (const k of ['timeline_name', 'timeline_state', 'timeline_time', 'timeline_remaining', 'timeline_section', 'timeline_section_left', 'timeline_next', 'timeline_next_in']) more(k, 'Timeline', 'empty until a timeline runs');
    if (app.devices) for (const x of app.devices.keys()) more(x.key, 'Devices (vMix, ATEM, HyperDeck)', x.device + ' (empty while not connected)');
    for (const o of [].concat(others || []).sort((a, b) => a.key.localeCompare(b.key))) more(o.key, 'Other sports (empty until that sport is on air)', o.note);
    // what each built-in graphic sends (player name, line 1, table rows …): filled in when this template is linked to that graphic
    const byGraphic = new Map();
    for (const g of catalog) {
      if (linkedTo.includes(g)) continue;
      let keys = [];
      try { keys = Object.keys(g.build(g.mode === 'sport' ? c : cc)); } catch { /* needs a player or a match of its own */ }
      for (const k of keys) { if (seen.has(k)) continue; if (!byGraphic.has(k)) byGraphic.set(k, []); byGraphic.get(k).push(g.name); }
    }
    for (const [k, names] of [...byGraphic].sort((a, b) => a[0].localeCompare(b[0]))) more(k, 'Built-in graphics (link this template to the graphic to fill these)', names.length > 3 ? names.slice(0, 3).join(', ') + ' +' + (names.length - 3) : names.join(', '));
    return { onAir: !!doc(fixtureId), mode: c.sport ? 'sport' : 'cricket', theme: themeState(), builtIn: catalog.filter((g) => g.group !== 'Custom').map((g) => ({ id: g.id, name: g.name, group: g.group, mode: g.mode })), devices: devicesBrief(), vars };
  }
  // ---- the Variables screen: every value a template can use, for every sport, with an example and what it is ----------
  // samples: [{ id, name, kind, sport (a computed sample match), liveKeys }] from live.js
  function reference(samples) {
    const cNow = context({}, ''), nowMap = (() => { try { return resolve(Object.fromEntries(Object.entries(liveMap(cNow, null)).map(([k, v]) => [k, txt(v)])), 'web'); } catch { return {}; } })();
    // cricket sample: an innings under way
    let cc = Object.assign({}, cNow, { sport: null, fixture: null });
    try {
      const m = Cricket.newMatch();
      Object.assign(m.teamA, { name: 'Home Lions', shortName: 'HOM' }); Object.assign(m.teamB, { name: 'Away Eagles', shortName: 'AWY' });
      const e = new Cricket.Engine(m); e.startInnings('A'); cc = Object.assign(cc, { m: e.match, s: Cricket.compute(e.match) });
    } catch { /* a blank match will do */ }
    const keysOf = (c) => { let m = {}; try { m = Object.assign({}, liveMap(c, null)); } catch { return {}; } for (const k of Object.keys(m)) if (k.startsWith('rl_')) delete m[k]; return m; };   // the Rocket League game values have their own section
    const ctxFor = (x) => Object.assign({}, cNow, { sport: x.sport, liveKeys: x.liveKeys, fixture: null, m: cNow.m, s: cNow.s });
    const sports = [{ id: 'cricket', name: 'Cricket', ctx: cc }].concat(samples.map((x) => ({ id: x.id, name: x.name, ctx: ctxFor(x) })));
    // what each sport sends, and what its graphics add (lower thirds, tables …)
    for (const sp of sports) {
      sp.flat = keysOf(sp.ctx);
      sp.graphic = {};
      for (const g of catalog) {
        if (g.group === 'Custom' || (g.mode === 'sport') !== (sp.id !== 'cricket') && g.mode !== 'any') continue;
        let d = {};
        try { d = g.build(Object.assign({}, sp.ctx, { p: { playerId: sp.id === 'cricket' ? null : (sp.ctx.sport && sp.ctx.sport.derived && sp.ctx.sport.derived.players[0] || {}).id } })); } catch { continue; }
        for (const [k, v] of Object.entries(d)) { if (k === 'layout' || k === 'graphic_id' || k === '_anim' || sp.flat[k] !== undefined) continue; (sp.graphic[k] = sp.graphic[k] || { ex: txt(v), by: [] }).by.push(g.name); }
      }
    }
    const isProd = (k) => /^(org_|accent$|date_text$|time_text$|competition_(logo|color)|tournament_(logo|color)|timeline_|var_)/.test(k) || (app.devices && app.devices.ids().some((d) => k.startsWith(d + '_')));
    // in every sport (and cricket): one list for all
    const all = Object.keys(sports[0].flat).filter((k) => !isProd(k) && sports.every((sp) => sp.flat[k] !== undefined));
    const common = new Set(all);
    // numbered series (sl1_name … sl16_name) become one row with a number to choose
    const series = (keys) => {
      const out = [], seen = new Map();
      for (const k of keys) {
        const m = /^([a-z_]*?[a-z])(\d+)(_[a-z0-9_]+)?$/i.exec(k);
        if (!m || ['team', 'set', 'quarter', 'period'].includes(m[1]) && !m[3]) { out.push({ key: k }); continue; }
        const pat = `${m[1]}{n}${m[3] || ''}`;
        if (!seen.has(pat)) { const row = { key: k, pattern: pat, nums: [] }; seen.set(pat, row); out.push(row); }
        seen.get(pat).nums.push(Number(m[2]));
      }
      for (const r of out) if (r.nums) { r.nums.sort((a, b) => a - b); if (r.nums.length < 2) { delete r.pattern; delete r.nums; } else { r.min = r.nums[0]; r.max = r.nums[r.nums.length - 1]; delete r.nums; } }
      return out;
    };
    const GROUPS = [
      ['Statistics by name', /^stat_[a-z]/],
      ['Leaders by name', /^leader_[a-z]/],
      ['Players by shirt number', /^player[AB]\w*_/],
      ['Match', /^(title|competition|tournament|venue|city|match_|format|sport|variant|status|result|toss|date|day|session|period|half|innings_|finished|winner|strip_text)/],
      ['Commentators and officials', /^(comm|commentator|official|referee|umpire)/],
      ['Teams', /^(team[AB]_(name|short|logo|color|coach|abbr|full)|bat_|bowl_|batting_team|bowling_team)/],
      ['Score', /^(score|team[AB]_(score|runs|wickets|overs|points|tries|goals|sets|games|lead)|runs|wickets|overs|target|need|req|crr|rrr|lead|margin|games|set\d|sets_|points|tiebreak|server|serv|flag|bonus|dls|par|extras|free_hit|powerplay|projected|prev_|max_overs|balls_remaining|last_ball|trybonus|losingbonus|logpts|centre_pass)/],
      ['Clocks', /(clock|shot|gt_ms|sinbin|countdown|_ms$|_sig$|_running$|_dir$|_limit)/],
      ['Players', /^(bat\d|bowl\d|batter|striker|nonstriker|non_striker|bowler|keeper|captain|player|p\d|batsman|partnership|last_wicket|fow)/],
      ['Cards and last event', /^(card|last_|team[AB]_cards?|red|yellow|reds)/],
      ['Statistics', /^(stat|leader|stats_|poss|terr|team[AB]_(stat|poss|terr|pen|fouls|timeouts)|teamfouls|timeouts|pens|corners|shots)/],
      ['Lists and tables', /^(sl|rs|ev|col|xcol|table_|events_|scorers|lineup|row|ball\d|over_balls|this_over|recent)/],
      ['Athletics: events', /^ath_(event|round|wind|kind|status|gender|age|discipline|winner)/],
      ['Athletics: field events', /^ath_(up|bar|attempt)/],
      ['Baseball', /^(inning$|half|balls$|strikes|outs|count|base\d|batting$|pitch|batter_|pitcher_|runs[AB]|hits[AB]|errors[AB])/],
    ];
    const groupOf = (k) => (GROUPS.find(([, re]) => re.test(k)) || ['Other'])[0];
    const ex = (sp, k) => { const v = sp.flat[k]; return v === undefined ? '' : String(txt(v)).slice(0, 60); };
    const grouped = (keys, exampleOf) => {
      const map = new Map();
      for (const r of series(keys.sort())) { const g = groupOf(r.key); if (!map.has(g)) map.set(g, []); map.get(g).push(Object.assign(r, { ex: exampleOf(r.key), now: nowMap[r.key] !== undefined ? String(nowMap[r.key]).slice(0, 60) : undefined })); }
      const order = GROUPS.map((x) => x[0]).concat(['Other']);
      return [...map].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([name, vars]) => ({ name, vars }));
    };
    const sections = [];
    sections.push({ id: 'all', name: 'Every sport', note: 'The same names in cricket and every other sport.', groups: grouped([...common], (k) => ex(sports[1] || sports[0], k)) });
    // the other sports share most names (clocks, cards, statistics …): listed once
    const rest = sports.slice(1);
    const shared = new Set(rest.length ? Object.keys(rest[0].flat).filter((k) => !common.has(k) && !isProd(k) && rest.every((sp) => sp.flat[k] !== undefined)) : []);
    const sharedG = new Set(rest.length ? Object.keys(rest[0].graphic).filter((k) => !common.has(k) && rest.every((sp) => sp.graphic[k])) : []);
    if (rest.length) {
      const groups = grouped([...shared], (k) => ex(rest[0], k));
      if (sharedG.size) groups.push({ name: 'Sent by their graphics (lower thirds, tables …)', vars: series([...sharedG].sort()).map((r) => Object.assign(r, { ex: rest[0].graphic[r.key].ex.slice(0, 60), note: [...new Set(rest[0].graphic[r.key].by)].slice(0, 3).join(', ') })) });
      sections.push({ id: 'sports', name: 'All sports except cricket', note: 'Rugby, football, hockey, netball, basketball, tennis, padel, badminton, volleyball, baseball and athletics all send these.', groups });
    }
    for (const sp of sports) {
      const own = Object.keys(sp.flat).filter((k) => !common.has(k) && !isProd(k) && (sp.id === 'cricket' || !shared.has(k)));
      const groups = grouped(own, (k) => ex(sp, k));
      const gk = Object.keys(sp.graphic).filter((k) => !common.has(k) && (sp.id === 'cricket' || !sharedG.has(k)));
      if (gk.length) groups.push({ name: 'Sent by its graphics (lower thirds, tables …)', vars: series(gk.sort()).map((r) => Object.assign(r, { ex: sp.graphic[r.key].ex.slice(0, 60), note: [...new Set(sp.graphic[r.key].by)].slice(0, 3).join(', ') + (new Set(sp.graphic[r.key].by).size > 3 ? ' …' : '') })) });
      // where the same key also exists
      const others = (k) => sports.filter((x) => x !== sp && x.flat[k] !== undefined).map((x) => x.name);
      for (const g of groups) for (const r of g.vars) if (!r.note) { const o = others(r.key); if (o.length && o.length < sports.length - 1) r.note = 'also ' + (o.length > 3 ? o.slice(0, 3).join(', ') + ' +' + (o.length - 3) : o.join(', ')); }
      sections.push({ id: sp.id, name: sp.name, groups });
    }
    // Rocket League: straight from the game (SOS plugin or the Stats API), for its graphics and triggers
    if (app.rocket && app.rocket.on) {
      const rv = app.rocket.values(), live = app.rocket.status === 'connected';
      const R = [['Game', /^rl_(connected|source|clock|seconds|ot|replay|arena|ball_|winner)/], ['Teams and series', /^rl_(title|subtitle|team_|tag_|score_|series_|best_of|game_no)/], ['Spectated player', /^rl_target/], ['Last goal', /^rl_last_goal/]];
      const rmap = new Map(R.map(([n]) => [n, []]));
      for (const k of Object.keys(rv).sort()) { const g = (R.find(([, re]) => re.test(k)) || ['Game'])[0]; rmap.get(g).push({ key: k, ex: '', now: live ? String(rv[k]).slice(0, 60) : undefined }); }
      sections.push({ id: 'rocketleague-game', name: 'Rocket League game (live)', note: 'Straight from Rocket League (the SOS plugin or the official Stats API), updated many times a second. For triggers (IF rl_seconds <= 60 …), dashboards and your own templates. The Rocket League sport above has the same names as the other sports for its scorer and results.', groups: [...rmap].filter(([, v]) => v.length).map(([name, vars]) => ({ name, vars })) });
    }
    // production, timeline, devices and your own variables
    const prodKeys = new Set(Object.keys(sports[0].flat).filter(isProd));
    for (const k of ['timeline_name', 'timeline_state', 'timeline_time', 'timeline_remaining', 'timeline_section', 'timeline_section_left', 'timeline_next', 'timeline_next_in']) prodKeys.add(k);
    if (app.devices) for (const x of app.devices.keys()) prodKeys.add(x.key);
    if (app.automation) for (const v of [...app.cache.values()].filter((d) => d.type === 'variable' && !d.deleted)) prodKeys.add('var_' + app.automation.keyOf(v.data.key || v.data.name));
    const pgroup = (k) => (/^timeline_/.test(k) ? 'Timeline' : /^var_/.test(k) ? 'Your variables (Live & graphics → Variables & triggers)' : /^(org_|accent|date_text|time_text|competition_|tournament_)/.test(k) ? 'Production' : 'Devices (vMix, ATEM, HyperDeck)');
    const pmap = new Map();
    for (const k of [...prodKeys].sort()) { const g = pgroup(k); if (!pmap.has(g)) pmap.set(g, []); pmap.get(g).push({ key: k, ex: sports[0].flat[k] !== undefined ? String(txt(sports[0].flat[k])).slice(0, 60) : '', now: nowMap[k] !== undefined ? String(nowMap[k]).slice(0, 60) : undefined }); }
    sections.push({ id: 'production', name: 'Production and devices', groups: ['Production', 'Your variables (Live & graphics → Variables & triggers)', 'Timeline', 'Devices (vMix, ATEM, HyperDeck)'].filter((g) => pmap.has(g)).map((g) => ({ name: g, vars: pmap.get(g) })) });
    // what built-in graphics send, whatever the sport (line1, line2, title …)
    const gmap = new Map();
    for (const g of catalog) {
      if (g.group === 'Custom') continue;
      const sp = g.mode === 'sport' ? sports[1] || sports[0] : sports[0];
      let d = {}; try { d = g.build(Object.assign({}, sp.ctx, { p: {} })); } catch { continue; }
      for (const k of Object.keys(d)) { if (k === 'layout' || k === 'graphic_id' || k === '_anim' || sp.flat[k] !== undefined) continue; if (!gmap.has(k)) gmap.set(k, new Set()); gmap.get(k).add(g.name); }
    }
    sections.push({ id: 'graphics', name: 'Graphic fields', note: 'What the built-in graphics send to their template (a template linked to that graphic gets them).', groups: [{ name: 'Fields', vars: series([...gmap.keys()].sort()).map((r) => Object.assign(r, { note: [...gmap.get(r.key)].slice(0, 3).join(', ') + (gmap.get(r.key).size > 3 ? ' +' + (gmap.get(r.key).size - 3) : '') })) }] });
    // what each counted statistic is called on the scorer's buttons (playerA{n}_sot = "Shot on target")
    const statLabels = {};
    try { for (const d of Object.values(require('../shared/sports').SPORTS)) { const acts = typeof d.actions === 'function' ? d.actions((d.variants && d.variants[d.defaultVariant] && d.variants[d.defaultVariant].options) || {}) : (d.actions || []); for (const a of acts) { const k = a.stat || a.key; if (k && a.label && !statLabels[k]) statLabels[k] = a.label.replace(/\s*\(.*\)$/, ''); } } } catch { /* labels are a nicety */ }
    return { onAir: !!doc(fixtureId), mode: cNow.sport ? 'sport' : 'cricket', sections, statLabels };
  }
  const devicesBrief = () => (app.devices ? app.devices.state().map((d) => ({ id: d.id, name: d.name, type: d.type, connected: d.connected, commands: d.commands })) : []);
  // every live value for the match on air, as a browser would show it (dashboards)
  function liveValues(alt) { let m = {}; try { m = liveMap(context({}, '', alt), null); } catch { /* nothing on air */ } return resolve(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, txt(v)])), 'web'); }
  const fill = (v, map) => String(v == null ? '' : v).replace(/\{([A-Za-z_]\w*)\}/g, (m, k) => (map[k] === undefined || map[k] === null ? (k === 'nl' ? '\n' : '') : String(map[k]))); // {nl} = a line break
  // Fields that are a choice, not free text: the layout of a template that can draw several, and any field given options.
  function optionsFor(x, fields) {
    const out = {};
    for (const f of fields) {
      const own = Array.isArray(f.options) ? f.options : typeof f.options === 'string' ? f.options.split(/[,\n]/) : [];
      let list = own.map((o) => String(o).trim()).filter(Boolean);
      if (!list.length && /^layout$/i.test(f.key) && app.templates) { try { list = app.templates.layouts(x.template); } catch { list = []; } }
      if (list.length > 1) out[f.key] = list.slice(0, 80);
    }
    return out;
  }
  // ---- buttons on a graphic: one press does several things at once (invoke a method, take or clear another graphic, set a field …)
  const DO = ['invoke', 'show', 'hide', 'update', 'set', 'amcp', 'wait', 'macro', 'device', 'timeline', 'hideall', 'setvar', 'advert', 'playlist', 'adstop', 'rocket'];
  const strMap = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 80).map(([k, v]) => [String(k).slice(0, 80), String(v == null ? '' : v).slice(0, 2000)]).filter(([k]) => k));
  const cleanActions = (list) => (Array.isArray(list) ? list : []).filter((a) => a && DO.includes(a.do)).slice(0, 16)
    .map((a) => ({ do: a.do, target: String(a.target || '').slice(0, 80), method: String(a.method || '').trim().slice(0, 200), field: String(a.field || '').slice(0, 80), value: String(a.value == null ? '' : a.value).slice(0, 2000), values: strMap(a.values), ms: Math.max(0, Math.min(10000, Number(a.ms) || 0)), delay: Math.max(0, Math.min(600, Number(a.delay) || 0)) }))
    .filter((a) => (a.do === 'invoke' ? a.method : a.do === 'rocket' ? a.method : a.do === 'show' || a.do === 'macro' ? a.target : a.do === 'device' ? a.target && a.method : a.do === 'timeline' ? ['go', 'play', 'pause', 'stop', 'prev'].includes(a.method) : a.do === 'setvar' || a.do === 'advert' || a.do === 'playlist' ? !!a.target : a.do === 'set' ? a.field : a.do === 'amcp' ? a.value.trim() : a.do === 'wait' ? a.ms > 0 : true));
  const cleanButtons = (list) => (Array.isArray(list) ? list : []).map((v) => {
    if (!v) return null;
    const acts = cleanActions(v.actions).slice(0, 12);
    if (String(v.method || '').trim()) acts.unshift({ do: 'invoke', target: '', method: String(v.method).trim().slice(0, 200), field: '', value: '', ms: 0, delay: 0 });   // the first, simple form: one method
    if (!acts.length) return null;
    const first = acts[0];
    return { label: String(v.label || first.method || first.do).trim().slice(0, 30), method: first.do === 'invoke' && !first.target ? first.method : '', actions: acts };
  }).filter(Boolean).slice(0, 24);
  // Runs button n of a graphic. `key` is where that graphic is on air ("1-35"); other graphics are found by their own layer.
  // What the operator has in the Data panel when a button is pressed travels with the press, so an "update" that follows an
  // invoke sends those values (not the ones the graphic was taken with).
  const freshOf = (f) => (f && typeof f === 'object' && f.overrides && typeof f.overrides === 'object' ? { params: Object.assign({}, f.params || {}), overrides: Object.fromEntries(Object.entries(f.overrides).slice(0, 400).map(([k, v]) => [String(k), String(v == null ? '' : v)])) } : null);
  const stash = (key, id, fresh) => { const e = onAir.get(key), f = freshOf(fresh); if (e && f && (!id || e.graphicId === id)) e.next = f; };
  const latest = (e) => { const x = e.next || e; e.next = null; return x; };
  // Runs a list of actions: from a button on a graphic (o.ownId / o.own = that graphic and where it is on air), from a scorer
  // button or a macro (no graphic of its own: every action names its graphic). o.vars fill {team}, {other} and the like.
  function macrosFor(team) {
    const th = activeTheme(), src = th ? get(th.id) : null, org = team ? get(team) : null;
    return (src && Array.isArray(src.macros) && src.macros.length ? src.macros : null) || (org && Array.isArray(org.macros) ? org.macros : []);
  }
  async function runActions(list, o) {
    o = o || {};
    const depth = o.depth || 0, label = o.label || 'Button';
    const own = o.own || '', ownG = o.ownId ? get0(o.ownId) : null;
    const vars = Object.assign({}, o.vars || {});
    if (vars.team === 'A' || vars.team === 'B') { vars.other = vars.team === 'A' ? 'B' : 'A'; }
    const mapNow = (e) => Object.assign({}, liveMap(context(e ? e.params : {}, e ? e.team : o.team), null), vars);
    const fillT = (v, e) => { let t = String(v || ''); if (vars.team) t = t.replace(/\{team\}/g, vars.team).replace(/\{other\}/g, vars.other || ''); return fill(t, mapNow(e)); };
    const where = (t) => { if (!t) return ownG ? { g: ownG, key: own } : null; const x = get0(t); return { g: x, key: keyOf(channelFor(x, false), x.layer) }; };
    const valuesOf = (a, e) => Object.fromEntries(Object.entries(a.values || {}).map(([k, v]) => [k, fillT(v, e)]));
    const run = async (a) => {
      try {
        if (a.do === 'wait') { await new Promise((r) => setTimeout(r, a.ms)); return; }
        if (a.do === 'macro') {
          const m = macrosFor(o.team).find((x) => x && x.id === a.target);
          if (m && depth < 4) await runActions(cleanActions(m.actions), Object.assign({}, o, { depth: depth + 1, label: 'Macro ' + (m.name || '') }));
          return;
        }
        if (a.do === 'hideall') { await hideAll(false); return; }
        if (a.do === 'setvar') { if (!app.automation) return; app.automation.set(a.target, fillT(a.value)); return; }
        if (a.do === 'advert') { const tm = o.team || (doc(fixtureId) || {}).team || ''; await playAdvert(tm, a.target, {}); changed(); return; }
        if (a.do === 'playlist') { const tm = o.team || (doc(fixtureId) || {}).team || ''; await startPlaylist(tm, a.target); changed(); return; }
        if (a.do === 'adstop') { await stopPlaylist(); changed(); return; }
        if (a.do === 'timeline') { const tid = a.target || (app.timeline && app.timeline.current()); if (!tid) throw new Error('No timeline has been started yet'); await app.timeline.control(tid, a.method); return; }
        if (a.do === 'rocket') { if (!app.rocket || !app.rocket.on) throw new Error('Rocket League graphics run on the production PC'); await app.rocket.run(fillT(a.method), fillT(a.target)); return; }
        if (a.do === 'device') { if (!app.devices) throw new Error('Devices are driven from the production PC'); await app.devices.command(a.target, fillT(a.method), fillT(a.value)); return; }
        if (a.do === 'amcp') { const [ch, layer] = (own || keyOf(programCh(), 0)).split('-'); await send(fillT(a.value.replace(/\{channel\}/gi, ch).replace(/\{layer\}/gi, layer))); return; }
        const w = where(a.target); if (!w) return;
        const e = onAir.get(w.key), there = e && e.graphicId === w.g.id;
        const params = Object.assign({}, there ? e.params : {}, vars.team && !(there && e.params && e.params.team) ? { team: vars.team } : {});
        if (a.do === 'invoke') { if (there) await invoke(w.key, fillT(a.method, e)); }
        else if (a.do === 'show') await show(w.g.id, params, Object.assign({}, there ? e.overrides : {}, valuesOf(a, e)), false, o.team);
        else if (a.do === 'hide') { if (there) await hideKey(w.key); }
        else if (a.do === 'update') { if (there) { const x = latest(e); await update(w.g.id, x.params, Object.assign({}, x.overrides, valuesOf(a, e)), false, e.team); } }
        else if (a.do === 'set') { if (there) { const x = latest(e); await update(w.g.id, x.params, Object.assign({}, x.overrides, { [a.field]: fillT(a.value, e) }), false, e.team); } }
      } catch (err) { log(`${label}: ${a.do} failed -`, err.message); }
    };
    // actions without a delay go out together, in the order listed; a delayed one follows that many seconds after the press
    for (const a of list.filter((x) => !x.delay)) await run(a);
    for (const a of list.filter((x) => x.delay > 0)) { const t = setTimeout(() => { run(a).then(changed).catch(() => {}); }, a.delay * 1000); t.unref(); }
    changed();
  }
  async function runButton(id, n, key, team, fresh) {
    const g = get0(id), b = (g.invokes || [])[Number(n)];
    if (!b) fail(400, 'That button no longer exists');
    const own = onAir.get(key) && onAir.get(key).graphicId === id ? key : keyOf(channelFor(g, false), g.layer);
    stash(own, id, fresh);
    await runActions(b.actions, { own, ownId: id, team, label: `Button "${b.label}" of ${g.name}` });
  }

  // ---- triggers: "IF a live value … THEN show / hide / update this graphic, or set one of its fields"
  const OPS = ['=', '!=', '>', '<', '>=', '<=', 'contains', 'empty', 'notempty', 'changes'];
  const cleanRules = (list) => (Array.isArray(list) ? list : []).filter((r) => r && String(r.when || '').trim() && OPS.includes(r.op) && ['show', 'hide', 'update', 'set'].includes(r.then)).slice(0, 40)
    .map((r) => ({ when: String(r.when).trim().replace(/^\{|\}$/g, ''), op: r.op, value: String(r.value == null ? '' : r.value), then: r.then, seconds: Math.max(0, Math.min(3600, Number(r.seconds) || 0)), field: String(r.field || ''), to: String(r.to == null ? '' : r.to), off: !!r.off, delay: Math.max(0, Math.min(600, Number(r.delay) || 0)) }));
  function ruleTrue(r, map) {
    if (r.off) return false;
    const a = String(map[r.when] == null ? '' : map[r.when]).trim(), b = fill(r.value, map).trim();
    const na = parseFloat(a.replace(',', '.')), nb = parseFloat(b.replace(',', '.')), num = Number.isFinite(na) && Number.isFinite(nb);
    switch (r.op) {
      case '=': return num ? na === nb : a.toLowerCase() === b.toLowerCase();
      case '!=': return num ? na !== nb : a.toLowerCase() !== b.toLowerCase();
      case '>': return num && na > nb; case '<': return num && na < nb; case '>=': return num && na >= nb; case '<=': return num && na <= nb;
      case 'contains': return b !== '' && a.toLowerCase().includes(b.toLowerCase());
      case 'empty': return a === ''; case 'notempty': return a !== '';
      default: return false;
    }
  }
  let triggersOn = true, triggering = false;
  let weatherVersion = 'auto';   // the weather bar: auto | day | now (Graphics control → Weather)
  async function fireRule(g, r, team, now) {
    if (!(actor.who() && actor.who().via === 'Trigger')) return actor.also({ via: 'Trigger', name: `${g.name}: IF ${r.when} ${r.op} ${r.value || ''}`.trim() }, () => fireRule(g, r, team, now));
    if (r.delay > 0 && !now) { const t = setTimeout(() => { fireRule(g, r, team, true).then((ok) => { if (ok) changed(); }).catch(() => {}); }, r.delay * 1000); t.unref(); return false; }
    const key2 = keyOf(channelFor(g, false), g.layer);
    try {
      clearTimeout(trigTimers.get(key2));
      if (r.then === 'hide') await hideKey(key2);
      else if (r.then === 'update') { const e = onAir.get(key2); if (e && e.graphicId === g.id) { const x = latest(e); await update(g.id, x.params, x.overrides, false, e.team); } }
      else {
        await show(g.id, {}, {}, false, team);
        if (r.seconds > 0) { const t = setTimeout(() => { const e = onAir.get(key2); if (e && e.graphicId === g.id) hideKey(key2).then(changed).catch(() => {}); }, r.seconds * 1000); t.unref(); trigTimers.set(key2, t); }
      }
      log(`Trigger: ${g.name} – IF ${r.when} ${r.op} ${r.value} THEN ${r.then}`);
      return true;
    } catch (e) { log('Trigger failed for', g.name, '-', e.message); return false; }
  }
  // "IF invoke is page(2) THEN update this graphic": rules on the word invoke run each time a method is invoked on that graphic.
  // An empty value, "changes" or "has a value" means any method; otherwise the method name is compared (with or without brackets).
  async function invoked(key, method) {
    const e = onAir.get(key), g = e ? find0(e.graphicId) : null;
    if (!triggersOn || !g || !g.rules || method === 'next' && !g.rules.some((r) => /next/i.test(r.value))) return;
    const m = String(method).trim(), name = m.replace(/\(.*$/, '').trim();
    for (const r of g.rules) {
      if (r.off || r.when !== 'invoke' || r.then === 'set') continue;
      const v = r.value.trim(), same = (x) => x.toLowerCase() === v.toLowerCase();
      const hit = r.op === 'changes' || r.op === 'notempty' || (v === '' && r.op === '=') ? true : r.op === '=' ? same(m) || same(name) : r.op === '!=' ? !(same(m) || same(name)) : r.op === 'contains' ? m.toLowerCase().includes(v.toLowerCase()) : false;
      if (hit) await fireRule(g, r, e.team);
    }
  }
  const trigState = new Map(), trigTimers = new Map();
  async function runTriggers() {
    if (triggering) return;
    if (!triggersOn || !doc(fixtureId)) { trigState.clear(); return; }
    triggering = true;
    try {
      const c = context({}, '');
      let map = null, acted = false;
      const seen = new Set();
      for (const g of userGraphics()) {
        if (!g.rules || !g.rules.some((r) => r.then !== 'set')) continue;
        map = map || liveMap(c, null);
        for (const r of g.rules) {
          if (r.then === 'set' || r.off || r.when === 'invoke') continue;      // IF invoke … runs when a method is invoked, see invoked()
          const key = g.id + '|' + JSON.stringify(r); seen.add(key);
          const cur = String(map[r.when] == null ? '' : map[r.when]), truth = r.op === 'changes' ? false : ruleTrue(r, map), was = trigState.get(key);
          trigState.set(key, { cur, truth });
          if (!was) continue;                                                  // first look: remember, never fire on what was already so
          if (!(r.op === 'changes' ? cur !== was.cur && cur !== '' : truth && !was.truth)) continue;
          if (await fireRule(g, r, c.team)) acted = true;
        }
      }
      for (const k of trigState.keys()) if (!seen.has(k)) trigState.delete(k);
      if (acted) changed();
    } finally { triggering = false; }
  }
  function userGraphics() {
    if (userCache) return userCache;
    userCache = [];
    for (const d of app.cache.values()) {
      if (d.type !== 'graphic' || d.deleted || !String(d.data.template || '').trim()) continue;
      const x = d.data, fields = (Array.isArray(x.fields) ? x.fields : []).filter((f) => f && f.key);
      const rules = cleanRules(x.triggers), sets = rules.filter((r) => r.then === 'set');
      const linked = fields.some((f) => /\{[A-Za-z_]\w*\}/.test(String(f.value || ''))) || sets.length > 0;
      const live = linked && x.autoUpdate !== false;                    // "Update automatically while on air"
      const th = x.theme && get(x.theme);
      // archived (1.21.0): the graphic, or its whole theme, is out of sight until it is brought back
      const away = !!x.archived || !!(th && th.archived);
      const clear = ['transparent', '#00000000', 'rgba(0,0,0,0)'].includes(x.transparentAs) ? x.transparentAs : 'transparent';
      // one template can stand in for several built-in graphics (the cricket bug and the bug of the other sports, say)
      const bases = [].concat(x.replaces || []).map((id) => catalog.find((g) => g.id === id)).filter(Boolean);
      const baseFor = (c) => bases.find((g) => g.mode === 'any' || (g.mode === 'sport') === !!c.sport) || null;
      // a colour field can be switched to transparent, and a linked colour that has no value can fall back to transparent
      const value = (f, map) => {
        let v = linked ? fill(f.value, map) : (f.value == null ? '' : String(f.value));
        if (f.type === 'color') { if (/^transparent$/i.test(v.trim()) || (!v.trim() && f.emptyTransparent)) v = clear; }
        return v;
      };
      userCache.push(G('tpl_' + d.id, x.name || x.template, th ? 'Theme: ' + (th.name || 'Theme') : 'My templates', ['lt', 'fs', 'bug', 'wipe'].includes(x.kind) ? x.kind : 'lt', x.template, Number(x.layer) > 0 ? Number(x.layer) : 35,
        (c) => {
          const out = new D(), map = linked ? liveMap(c, c.base || baseFor(c)) : {};
          for (const f of fields) { if (f.type === 'image' && !f.value) continue; const v = value(f, map); if (f.type === 'image' && !v) continue; out.set(f.key, v); }
          // IF … THEN set a field: the last rule that is true wins
          for (const r of sets) if (r.field && ruleTrue(r, map)) { const f = fields.find((y) => y.key === r.field); let v = fill(r.to, map); if (f && f.type === 'color' && /^transparent$/i.test(v.trim())) v = clear; out.set(r.field, v); }
          return out;
        },   // an empty picture keeps the template's own
        { mode: 'any', live, ticking: live && fields.some((f) => /\{(\w*clock\w*|\w*_text|time_text|shot\w*|sinbin\d+_\w+|team[AB]_cards?\w*)\}/.test(String(f.value || ''))), user: true, hidden: !!x.hidden || away, archived: away, rules, invokes: cleanButtons(x.invokes), types: Object.fromEntries(fields.map((f) => [f.key, f.type || 'text'])), folder: String(x.template).split('/').slice(th ? 1 : 0, -1).join('/'), themeId: th ? x.theme : '', replaces: bases.map((g) => g.id), team: d.team, inputs: fields.map((f) => f.key), labels: Object.fromEntries(fields.map((f) => [f.key, f.label || f.key])), options: optionsFor(x, fields), customTemplate: String(x.template).replace(/["\r\n]/g, ''),
          channel: Number(x.channel) > 0 ? Number(x.channel) : 0, autoClearMs: Number(x.autoClear) > 0 ? Number(x.autoClear) * 1000 : 0, format: x.format === 'xml' || x.format === 'json' ? x.format : null, description: x.description || x.template }));
    }
    userCache.sort((a, b) => a.name.localeCompare(b.name));
    return userCache;
  }
  const all = () => catalog.concat(userGraphics());
  // With a theme in use, a built-in graphic is played by the theme's graphic that is set to replace it: same button, same
  // parameters (player, team, innings), but the theme's template, layer and linked variables.
  function replacement(id) { const at = activeTheme(); return at ? userGraphics().find((g) => g.themeId === at.id && g.replaces.includes(id)) || null : null; }
  function find0(id) {
    const g = all().find((x) => x.id === id);
    if (!g || g.user) return g || null;
    const r = replacement(id);
    return r ? Object.assign({}, r, { id: g.id, name: g.name, group: g.group, param: g.param, mode: g.mode, kind: g.kind, replacedBy: r.id, replacedByName: r.name, user: false, hidden: false,
      build: (c) => r.build(Object.assign({}, c, { base: g })) }) : g;
  }
  const get0 = (id) => find0(id) || fail(400, `Unknown graphic '${id}'`);
  // 1.21.0: the graphics that come with RFP Manager are hidden unless a team switches them back on (Settings → Team);
  // one a theme's graphic stands in for shows, as that graphic
  // the theme in use holds a template of this name: the built-in graphic plays the theme's file, so it is listed (1.21.2)
  const themeHas = (template) => { const at = activeTheme(); if (!at || !at.folder || !app.templates) return false; try { return !!app.templates.fileOf(`${at.folder}/${template}`); } catch { return false; } };
  // 1.21.5: only while a theme with loaded files is in use – with no theme (or an old theme folder) the built-in graphics
  // are all there is, so they stay (10 Dec: the match graphics buttons had gone in the middle of a production)
  const themeFilesInUse = () => { const at = activeTheme(), d = at && doc(at.id); return !!(d && Array.isArray(d.data.files) && d.data.files.length); };
  const builtInOn = () => !!app.config.builtInGraphics || [...app.cache.values()].some((d) => d.type === 'org' && !d.deleted && d.data.builtInGraphics) || !themeFilesInUse();
  const publicCatalog = () => { const at = activeTheme(), bi = builtInOn(); return all().map((x) => find0(x.id) || x).map(({ build, customTemplate, ...g }) => Object.assign(g, !g.user && !g.replacedBy && !bi && !themeHas(g.template) && !themeHas(g.id) ? { hidden: true, builtIn: true } : {}, { template: templateOf(Object.assign({ customTemplate }, g)), activeTheme: !!(at && g.themeId && g.themeId === at.id) })); };

  // alt (1.10.1, vMix Data Sources for any match): { fixtureId, live } – another match than the one on air, from its session
  function context(p, team, alt) {
    const live = (alt ? alt.live : provider()) || {};
    const fx = doc(alt ? alt.fixtureId : fixtureId);
    const ev = alt ? null : eventDoc();
    return { m: live.match || Cricket.newMatch(), s: live.stats || Cricket.compute(Cricket.newMatch()), p: p || {}, strip, sport: live.sport || null, liveKeys: live.liveKeys || (() => ({})),
      career: (id) => (id ? Career.summary(doc(id)) : null), now: Date.now(), fixture: fx, event: ev ? eventLook(ev) : null, tourney: alt ? null : tourneyOn(), team: (fx && fx.team) || (ev && ev.team) || team || live.team || (tourneyOn() && doc(tourney.competition).team) || '', alt: !!alt };
  }

  function buildData(g, p, overrides, team, alt) {
    let data, ctx;
    try { ctx = context(p, team, alt); data = Object.assign({}, g.build(ctx)); }
    catch (e) { data = { layout: 'error', line1: 'DATA ERROR', line2: e.message }; }
    data.graphic_id = g.id;
    if (g.strip) {
      data.line1 = up(data.line1 || ''); data.line2 = up(data.line2 || '');
      const fx0 = doc(alt ? alt.fixtureId : fixtureId), comp0 = fx0 ? get(fx0.data.competition) : null;
      if (!comp0 || !comp0.primaryColor) data.comp_color1 = '#232323';
    }
    // the competition's colours on every graphic (1.21.14): Ruan's designs use the competition's two colours – templates bind
    // comp_color1 / comp_color2, so a match of another competition takes its colours; without them RFP's own dark and green
    // (1.38.0, before: SA20's navy and green)
    {
      // a tournament on air (1.51.0): its graphics in the tournament's colours; other graphics too while no match is on air
      const fx = doc(alt ? alt.fixtureId : fixtureId), tc = !alt && tourneyOn() ? doc(tourney.competition) : null, own = tc && (g.group === 'Tournament' || !fx);
      const comp = own ? tc.data : fx ? get(fx.data.competition) : null, org = own ? get(tc.team) : fx ? get(fx.team) : null;
      const c1 = (comp && comp.primaryColor) || '#232323', c2 = (comp && comp.secondaryColor) || (org && org.accentColor) || '#00ff82';
      const put = (k, v) => { if (data[k] === undefined || data[k] === null || data[k] === '') data[k] = v; };
      put('comp_color1', c1); put('comp_color2', c2); put('comp_text1', textOn(c1)); put('comp_text2', textOn(c2));
      put('comp_logo', (comp && comp.logo) || ''); put('comp_name', up((comp && comp.name) || data.tournament || ''));
      put('comp_season', up((comp && comp.season) || ''));
      put('comp_title', [data.comp_name, data.comp_season ? '- ' + data.comp_season : ''].filter(Boolean).join(' '));
      // an event on air (1.40.0): its own colours and logo on every graphic, not a competition's
      const ev = !fx && !(own && g.group === 'Tournament') && ctx && ctx.event;
      if (ev) {
        Object.assign(data, { comp_color1: ev.color1, comp_color2: ev.color2, comp_text1: textOn(ev.color1), comp_text2: textOn(ev.color2) });
        put('comp_logo', ev.logo); put('comp_name', up(ev.name)); put('comp_title', up(ev.name));
        put('event_name', up(ev.name)); put('event_logo', ev.logo); put('event_logo2', ev.logo2); put('event_bg', ev.bg);
        data.event_color1 = ev.color1; data.event_color2 = ev.color2; data.event_text1 = textOn(ev.color1); data.event_text2 = textOn(ev.color2);
      }
    }
    // the name on Ruan's lower third: first name light, surname bold ("FAF|DU PLESSIS"); other lines all bold (1.21.14)
    if (data.line1 !== undefined && !data.line1_fl) data.line1_fl = data.player_fullname ? flName(data.player_fullname) : g.id === 'coach_lt' ? flName(data.line1) : '|' + up(data.line1 || '');
    // Update animations (templates/rfp/lib/cgx.js): templates skip them when _anim is "0". An override can still set it per graphic.
    data._anim = C().updateAnimations === false ? '0' : '1';
    if (app.ocr && !alt) for (const [k, v] of Object.entries(app.ocr.overrides())) if (k in data) data[k] = v;   // score reader boxes that replace a sport value
    // a typed value may hold {variables} (1.26.1, Data panel → variables / visual editor): filled from the match on air and
    // from what this graphic sends, again on every update, so a live graphic follows them
    let vmap = null;
    for (const [k, v] of Object.entries(overrides || {})) {
      if (!k) continue;
      const t = txt(v);
      if (/\{[A-Za-z_]\w*\}/.test(t)) { if (!vmap) { vmap = Object.assign({}, data); try { Object.assign(vmap, ctx ? liveMap(ctx, g) : {}, data); } catch { /* nothing on air */ } } data[k] = fill(t, vmap); }
      else data[k] = t;
    }
    if (g.id === 'scorebug' && String(data.lw_text || '').trim() && !String(data.strip_text || '').trim()) data.lw_rich = '|' + up(data.lw_text);
    if (g.id === 'countdown') {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(data.time || '').trim()), now = Date.now();
      let target = 0;
      if (m) { const d = new Date(now); d.setHours(Number(m[1]), Number(m[2]), 0, 0); if (d.getTime() < now - 12 * 3600000) d.setDate(d.getDate() + 1); target = d.getTime(); }
      data.countdown_ms = String(Math.max(0, target - now)); data.countdown_sig = String(target); data.target_text = data.time || '';
      if (g.strip) { data.line1 = up(data.label || ''); data.line2 = ''; }   // Ruan's status strip: the label in the dark box, the clock in the accent box
    }
    if (g.id === 'drs_timer') {                      // 15 seconds from the take (p.started), whole seconds
      const total = Number(data.seconds) > 0 ? Number(data.seconds) : 15, started = Number(p && p.started) || Date.now();
      const left = Math.max(0, Math.ceil(total - (Date.now() - started) / 1000));
      data.drs_seconds = String(left); data.value = String(left).padStart(2, '0'); data.line2 = data.value;
    }
    for (const k of Object.keys(data)) data[k] = txt(data[k]);
    return data;
  }

  // Logos and photos are image ids: CasparCG gets the file in this machine's image folder, browsers get /media/<id>.
  function imgUrl(id, mode) {
    const d = doc(id);
    if (!d || d.type !== 'image') return '';
    if (mode === 'web') return '/media/' + id;
    const p = C().images === 'http' ? null : app.blobs.localPath(d);
    return p && fs.existsSync(p) ? pathToFileURL(p).href : `${C().httpBase || 'http://127.0.0.1:' + app.config.port}/media/${id}`;
  }
  function resolve(data, mode) {
    const out = {};
    for (const [k, v] of Object.entries(data)) {
      // a picture is known by its id (img_…). One chosen in Graphics control or kept in a preset arrives as the web address
      // /media/img_…, which only a browser understands: CasparCG gets the file on this PC (or the full address) for it too.
      const m = typeof v === 'string' ? /^(?:\/media\/)?(img_[\w-]{6,40})$/.exec(v.trim()) : null;
      // a picture in a text (1.28.0, <img=img_…> from the Visual editor): the same address, inside the text
      if (!m) { out[k] = typeof v === 'string' && v.includes('<img=') ? v.replace(/<img=(?:\/media\/)?(img_[\w-]{6,40})\s*\/?>/g, (all, id) => { const u = imgUrl(id, mode); return u ? `<img=${u}>` : ''; }) : v; continue; }
      out[k] = imgUrl(m[1], mode);
    }
    return out;
  }
  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/\r?\n/g, '&#10;'); // a line break survives as &#10;
  const formatFor = (g) => g.format || C().format || 'json';
  function payloadOf(g, data) {
    const d = resolve(data, 'caspar');
    if (String(formatFor(g)).toLowerCase() === 'xml') return '<templateData>' + Object.entries(d).map(([k, v]) => `<componentData id="${xmlEsc(k)}"><data id="text" value="${xmlEsc(v)}"/></componentData>`).join('') + '</templateData>';
    // theme templates (CG Motion …): a line break goes as the two characters \n (1.21.16). CasparCG passes the JSON to the page
    // without escaping its backslashes, so a real line break inside a value broke the whole update.
    let theme = false; try { theme = !!(g && g.id) && !/^rfp\//.test(String(templateOf(g) || '')); } catch { /* not a catalog graphic */ }
    if (theme) for (const k of Object.keys(d)) if (typeof d[k] === 'string' && /[\r\n]/.test(d[k])) d[k] = d[k].replace(/\r?\n/g, '\\n');
    return JSON.stringify(d);
  }
  // Clock values move all the time; they must not count as a "change" or every refresh would resend.
  const sig = (data) => JSON.stringify(Object.assign({}, data, { clock_ms: '', clock_text: '', shot_ms: '', shot_text: '', gt_ms: '', countdown_ms: '' }, Object.fromEntries(Object.keys(data).filter((k) => /^sinbin\d+_(ms|text)$/.test(k)).map((k) => [k, '']))));
  // every output step also goes to the OGraf outputs (1.22.0, lib/ograf.js)
  const out = (action, ch, layer, template, data, method) => { const m = { type: 'output', action, channel: ch, layer, template: template || null, data: data || null, method: method || null }; emit(m); if (app.ograf) { try { app.ograf.onOutput(m); } catch (e) { log('OGraf:', e.message); } } };
  const channelFor = (g, preview) => (preview ? previewCh() : (g.channel > 0 ? g.channel : programCh()));

  function cancelClear(key) { const t = pendingClear.get(key); if (t) { clearTimeout(t); pendingClear.delete(key); } }
  function scheduleClear(key, ms) {
    cancelClear(key);
    const t = setTimeout(async () => {
      if (pendingClear.get(key) !== t) return;
      pendingClear.delete(key);
      const [ch, layer] = key.split('-').map(Number);
      plEnd(key);
      const removed = onAir.delete(key);
      out('clear', ch, layer);
      await send(cmd.clearLayer(ch, layer));
      if (removed) changed();
    }, ms);
    pendingClear.set(key, t);
  }

  // ---- play log: every graphic taken to program, when it came off and for how long (adverts are logged with their sponsor in adlog)
  const plOpen = new Map(), plQueue = [];
  let plTimer = null;
  const plTeam = (t) => t || (doc(fixtureId) || {}).team || (([...app.cache.values()].find((x) => x.type === 'org' && !x.deleted) || {}).id) || '';
  // the production a match is part of (productions list their matches); cached for a minute
  const prodCache = new Map();
  function productionOf(fid) {
    if (!fid) return '';
    const c = prodCache.get(fid); if (c && Date.now() - c.t < 60000) return c.name;
    let name = '';
    for (const d of app.cache.values()) if (d.type === 'production' && !d.deleted && (d.data.fixtures || []).some((r) => r && r.fixture === fid)) { name = d.data.name || ''; break; }
    prodCache.set(fid, { t: Date.now(), name });
    return name;
  }
  const whoNow = () => { const w = actor.who() || {}; return { by: String(w.name || '').slice(0, 80), ip: String(w.ip || '').slice(0, 60), via: String(w.via || '').slice(0, 60) }; };
  function plStart(e, how) {
    if (!e || e.preview || e.graphicId === 'advert') return;
    const fx = doc(fixtureId);
    let line = ''; try { const d = JSON.parse(e.lastJson || '{}'); line = [d.line1 || d.title || d._heading || '', d.line2 || ''].filter(Boolean).join(' · '); } catch { /* not JSON */ }
    const rec = { id: Math.random().toString(36).slice(2, 10), graphic: e.graphicId, name: e.name || e.graphicId, template: e.template, channel: e.channel, layer: e.layer, at: Date.now(), how: how || 'take', text: String(line).slice(0, 120),
      match: fx ? fx.data.name || fx.data.autoName || '' : '', production: productionOf(fixtureId), team: plTeam(e.team), machine: app.config.machineName || require('node:os').hostname(), ...whoNow() };
    plOpen.set(e.key, rec); plQueue.push(rec); plFlush();
  }
  function plEnd(key) {
    const r = plOpen.get(key); if (!r) return;
    plOpen.delete(key); r.ended = Date.now(); { const w = whoNow(); r.offBy = [w.via, w.by].filter(Boolean).join(' · '); r.offIp = w.ip; } r.seconds = Math.round((r.ended - r.at) / 100) / 10; plQueue.push(r); plFlush();
  }
  function plFlush() {
    if (plTimer) return;
    plTimer = setTimeout(async () => {
      plTimer = null;
      const batch = plQueue.splice(0), byDoc = new Map();
      for (const r of batch) { if (!r.team) continue; const date = new Date(r.at).toLocaleDateString('en-CA'), id = detId('playlog_', r.team, date, app.config.machineId || ''); if (!byDoc.has(id)) byDoc.set(id, { team: r.team, date, recs: new Map() }); byDoc.get(id).recs.set(r.id, Object.assign({}, r)); }
      for (const [id, x] of byDoc) {
        try {
          const c0 = app.cache.get(id), list = ((c0 && !c0.deleted && c0.data.entries) || []).slice();
          for (const r of x.recs.values()) { const i = list.findIndex((e) => e.id === r.id); if (i >= 0) list[i] = r; else list.push(r); }
          await app.save(x.team, 'playlog', id, { date: x.date, machine: app.config.machineName || '', entries: list.slice(-8000) }, '');
        } catch (e) { log('Play log:', e.message); }
      }
    }, 1500);
    plTimer.unref();
  }

  // ---- moments on the score bar's strip (1.21.15): a wicket, a fifty, a partnership … replaces the strip for a while,
  // then the operator's own text comes back. The operator setting the strip ends the moment.
  let autoStrip = true, momentTimer = null, stripBefore = '';
  function clearMoment() { if (momentTimer) { clearTimeout(momentTimer); momentTimer = null; } }
  async function endMoment() { clearMoment(); strip = stripBefore; await refreshLive(); changed(); }
  async function moment(text, ms) {
    if (!autoStrip || !String(text || '').trim()) return false;
    if (!momentTimer) stripBefore = strip;
    clearMoment();
    strip = String(text).trim().toUpperCase().slice(0, 120);
    momentTimer = setTimeout(() => { momentTimer = null; endMoment().catch(() => {}); }, Number(ms) || Number(C().momentMs) || 45000);
    if (momentTimer.unref) momentTimer.unref();
    await refreshLive(); changed();
    return true;
  }
  // ---- the score bar's size (1.21.14): lower thirds are designed beside the MINI score bar – taking one turns a large bar
  // mini first, and the last one off turns it back. Kept here so every Graphics control (and the LTs) know which it is.
  let bugSize = 'large', autoMini = false, autoTimer = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const bugEntry = () => [...onAir.values()].find((e) => e.graphicId === 'scorebug' && !e.preview) || null;
  const ltOnAir = (except) => [...onAir.values()].some((e) => !e.preview && e.key !== except && (find0(e.graphicId) || {}).kind === 'lt');
  // does a template file have a function (CG Motion invokes)? read once per file version
  const tplCache = new Map();
  function templateHas(template, word) {
    try {
      const at = activeTheme(), file = app.templates && app.templates.fileOf(template.includes('/') ? template : `${(at && at.folder) || ''}/${template}`);
      if (!file || !fs.existsSync(file)) return false;
      const st = fs.statSync(file), k = file + '|' + st.mtimeMs, hit = tplCache.get(k);
      const txt0 = hit !== undefined ? hit : fs.readFileSync(file, 'utf8');
      if (hit === undefined) tplCache.set(k, txt0.length > 30e6 ? '' : txt0);
      return new RegExp(`["']${word}["']`).test(txt0);
    } catch { return false; }
  }
  // position and scale of a graphic (1.26.1, Graphics control → Visual editor): { x, y } in pixels of 1920 × 1080 and s in %,
  // scaled around the middle of the frame. Played with MIXER FILL on the graphic's layer, so it works for every template.
  const filled = new Set();
  const posOf = (g) => { const o = (app.config.graphicPos || {})[g.id]; if (!o) return null; const x = Number(o.x) || 0, y = Number(o.y) || 0, s = Number(o.s) || 100; return x || y || s !== 100 ? { x, y, s } : null; };
  function fillArgs(pos) {
    const k = pos.s / 100, fx = 0.5 - 0.5 * k + pos.x / 1920, fy = 0.5 - 0.5 * k + pos.y / 1080, f = (v) => String(Math.round(v * 100000) / 100000);
    return `${f(fx)} ${f(fy)} ${f(k)} ${f(k)}`;
  }
  async function placeLayer(g, ch, layer) {
    const pos = posOf(g), key = keyOf(ch, layer);
    // the browser outputs and the built-in OGraf renderer get the same move (1.28.0)
    if (pos) { filled.add(key); out('fill', ch, layer, null, JSON.stringify(pos)); await send(`MIXER ${ch}-${layer} FILL ${fillArgs(pos)}`); }
    else if (filled.has(key)) { filled.delete(key); out('fill', ch, layer, null, JSON.stringify({ x: 0, y: 0, s: 100 })); await send(`MIXER ${ch}-${layer} FILL 0 0 1 1`); }
  }
  async function setPos(id, o) {
    const g = get0(id);
    const pos = { x: Math.max(-1920, Math.min(1920, Math.round(Number(o.x) || 0))), y: Math.max(-1080, Math.min(1080, Math.round(Number(o.y) || 0))), s: Math.max(10, Math.min(400, Math.round((Number(o.s) || 100) * 10) / 10)) };
    app.config.graphicPos = Object.assign({}, app.config.graphicPos || {}, { [g.id]: pos });
    if (!pos.x && !pos.y && pos.s === 100) delete app.config.graphicPos[g.id];
    if (app.saveConfig) app.saveConfig();
    for (const e of onAir.values()) if (e.graphicId === g.id) await placeLayer(g, e.channel, e.layer).catch(() => {});   // on air: moves now
    changed();
    return posOf(g) || { x: 0, y: 0, s: 100 };
  }
  const positions = () => Object.assign({}, app.config.graphicPos || {});
  async function show(id, p, overrides, preview, team) {
    const g = get0(id), ch = channelFor(g, preview), key = keyOf(ch, g.layer), template = templateOf(g);
    if (g.id === 'drs_timer') p = Object.assign({}, p || {}, { started: Date.now() });
    const bigBug = !preview && g.kind === 'lt' && bugSize === 'large' && bugEntry();
    if (bigBug) { clearTimeout(autoTimer); autoMini = true; await invoke(bigBug.key, 'mini', false, true); await sleep(Number(C().miniBeforeLtMs) || 450); }
    else if (!preview && g.kind === 'lt') clearTimeout(autoTimer);
    const mini = g.id === 'scorebug' && p && p.size === 'mini';
    if (g.id === 'scorebug' && !preview) { bugSize = mini ? 'mini' : 'large'; autoMini = false; if (mini) overrides = Object.assign({}, overrides || {}, { size: 'mini' }); }
    const data = buildData(g, p, overrides, team);
    cancelClear(key);
    const prev = onAir.get(key);
    if (prev && prev.clip) await send(cmd.stop(ch, g.layer));
    const json = JSON.stringify(resolve(data, 'web'));
    out('add', ch, g.layer, template, json);
    if (prev) plEnd(key);
    onAir.set(key, { key, graphicId: g.id, name: g.name, template, channel: ch, layer: g.layer, preview: !!preview, params: Object.assign({}, p || {}), overrides: Object.assign({}, overrides || {}), since: new Date().toISOString(), team: team || '', sig: sig(data), lastJson: json });
    plStart(onAir.get(key));
    await send(`CG ${ch}-${g.layer} ADD 1 ${quote(template)} 1 ${quote(payloadOf(g, data))}`);
    await placeLayer(g, ch, g.layer).catch((e) => log('Position:', e.message));
    // straight to the mini bar: CG Motion's score bar plays "minin" (the mini comes in on its own); the built-in one reads size
    if (mini) { out('invoke', ch, g.layer, null, null, 'minin'); await send(`CG ${ch}-${g.layer} INVOKE 1 "minin"`); }
    if (g.autoClearMs > 0) {                         // "take off after N seconds": a normal OUT (CG STOP), not a hard clear
      cancelClear(key);
      const t = setTimeout(() => { if (pendingClear.get(key) !== t) return; pendingClear.delete(key); hideKey(key).then(changed).catch(() => {}); }, g.autoClearMs);
      t.unref(); pendingClear.set(key, t);
    }
    return onAir.get(key);
  }
  async function update(id, p, overrides, preview, team) {
    const g = get0(id), ch = channelFor(g, preview), key = keyOf(ch, g.layer), entry = onAir.get(key);
    if (!entry || entry.graphicId !== id) return show(id, p, overrides, preview, team);
    const data = buildData(g, p, overrides, team || entry.team), json = JSON.stringify(resolve(data, 'web'));
    out('update', ch, g.layer, entry.template, json);
    Object.assign(entry, { params: Object.assign({}, p || {}), overrides: Object.assign({}, overrides || {}), sig: sig(data), lastJson: json });
    await send(cmd.cgUpdate(ch, g.layer, payloadOf(g, data)));
    return entry;
  }
  async function hideKey(key) {
    if (key === adKey && adRef) { const r = adRef; adRef = null; endPlay(r).catch(() => {}); }   // an advert taken off early: log its real air time
    const entry = onAir.get(key);
    const g0 = entry && !entry.preview ? find0(entry.graphicId) : null;
    if (g0 && g0.kind === 'lt' && autoMini && !ltOnAir(key)) {   // the last lower third off: the score bar grows back once it has gone
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => { const b = bugEntry(); if (autoMini && b && !ltOnAir()) { autoMini = false; invoke(b.key, 'large', false, true).then(changed).catch(() => {}); } }, Number(C().largeAfterLtMs) || 700);
      autoTimer.unref && autoTimer.unref();
    }
    // a CG Motion score bar that is large goes out by playing its in backwards (its STOP is the mini's out)
    if (entry && entry.graphicId === 'scorebug' && !entry.preview && bugSize === 'large' && templateHas(entry.template, 'lgout')) {
      plEnd(key); onAir.delete(key); autoMini = false;
      const [c0, l0] = String(key).split('-').map(Number);
      out('stop', c0, l0);
      await send(`CG ${c0}-${l0} INVOKE 1 "lgout"`);
      return;
    }
    if (entry && entry.graphicId === 'scorebug' && !entry.preview) autoMini = false;
    plEnd(key);
    onAir.delete(key);
    const [ch, layer] = String(key).split('-').map(Number);
    if (!Number.isFinite(ch) || !Number.isFinite(layer)) return;
    if ((layer === AD_LAYER && ch === programCh()) || key === adKey) { playlist = null; clearTimeout(adTimer); }
    out('stop', ch, layer);
    await send(entry && entry.clip ? cmd.stop(ch, layer) : cmd.cgStop(ch, layer));
    // OUT sends CG STOP only, so the template plays its own out animation to the end. A CLEAR follows only if a time is set for it
    // (Graphics control → Settings). The older "clearAfterStopMs" (1.5 s by default) cut long out animations short and is no longer read.
    const ms = Number(C().clearAfterOutMs) || 0;
    if (ms > 0 && !(entry && entry.clip)) scheduleClear(key, ms);
  }
  const hide = (id, preview) => { const g = get0(id); return hideKey(keyOf(channelFor(g, preview), g.layer)); };
  async function hideAll(includePreview) { for (const e of [...onAir.values()]) if (includePreview || !e.preview) await hideKey(e.key); }
  async function invoke(key, method, fresh, auto) {
    stash(key, '', fresh);
    const [ch, layer] = String(key).split('-').map(Number);
    if (!Number.isFinite(ch) || !Number.isFinite(layer)) return;
    const e0 = onAir.get(key);
    if (e0 && e0.graphicId === 'scorebug' && !e0.preview) {
      // NEXT on the score bar switches size (CG Motion's next would take a mini bar out); the same size again does nothing
      if (method === 'next' || method === 'toggle') method = bugSize === 'mini' ? 'large' : 'mini';
      if (method === 'mini' || method === 'large' || method === 'minin') {
        const to = method === 'large' ? 'large' : 'mini';
        if (!auto) { autoMini = false; clearTimeout(autoTimer); }
        if (to === bugSize && method !== 'minin') return;
        bugSize = to; changed();
      }
    }
    out(method === 'next' ? 'next' : 'invoke', ch, layer, null, null, method);
    await send(method === 'next' ? cmd.cgNext(ch, layer) : `CG ${ch}-${layer} INVOKE 1 ${quote(method)}`);
    await invoked(key, method);
  }
  // Anything outside the catalog (worship slides, speaker lower thirds): the caller owns the template, channel, layer and data.
  async function custom(o) {
    const ch = Number(o.channel) > 0 ? Number(o.channel) : programCh(), layer = Number(o.layer), key = keyOf(ch, layer);
    const template = String(o.template || '').includes('/') ? o.template : `${folderFor(o.template)}/${o.template}`;
    const json = JSON.stringify(resolve(o.data, 'web')), prev = onAir.get(key);
    cancelClear(key);
    if (prev && prev.graphicId === o.id && prev.template === template) {
      if (prev.lastJson === json) return prev;
      prev.lastJson = json; prev.name = o.name || prev.name;
      out('update', ch, layer, template, json);
      await send(cmd.cgUpdate(ch, layer, payloadOf({}, o.data)));
      return prev;
    }
    if (prev && prev.clip) await send(cmd.stop(ch, layer));
    out('add', ch, layer, template, json);
    if (prev) plEnd(key);
    onAir.set(key, { key, graphicId: o.id, name: o.name || o.id, template, channel: ch, layer, preview: false, params: {}, overrides: {}, since: new Date().toISOString(), team: o.team || '', sig: '', lastJson: json, custom: true });
    plStart(onAir.get(key), 'custom');
    await send(`CG ${ch}-${layer} ADD 1 ${quote(template)} 1 ${quote(payloadOf({}, o.data))}`);
    changed();
    return onAir.get(key);
  }
  async function customStop(channel, layer) {
    const key = keyOf(Number(channel) > 0 ? Number(channel) : programCh(), Number(layer));
    if (onAir.has(key)) { await hideKey(key); changed(); }
  }

  // Called after every score change: push fresh data to live graphics that are on air.
  async function refreshLive() {
    for (const e of [...onAir.values()]) {
      const g = find0(e.graphicId);
      if (!g || !g.live || e.clip) continue;
      const data = buildData(g, e.params, e.overrides, e.team), s = sig(data);
      if (s === e.sig) continue;
      e.sig = s; e.lastJson = JSON.stringify(resolve(data, 'web'));
      out('update', e.channel, e.layer, e.template, e.lastJson);
      await send(cmd.cgUpdate(e.channel, e.layer, payloadOf(g, data)));
    }
  }
  let ticker = null, ticking = false;
  async function tick() {
    runTriggers().catch(() => {});
    if (ticking || !onAir.size) return;
    ticking = true;
    try {
      for (const e of [...onAir.values()]) {
        const g = find0(e.graphicId);
        if (!g || !g.ticking || e.clip) continue;
        const data = buildData(g, e.params, e.overrides, e.team), json = JSON.stringify(resolve(data, 'web'));
        if (json === e.lastJson) continue;
        e.lastJson = json; e.sig = sig(data);
        out('update', e.channel, e.layer, e.template, json);
        await send(cmd.cgUpdate(e.channel, e.layer, payloadOf(g, data)));
      }
    } finally { ticking = false; }
  }
  app.on('doc', (d) => { if (d.type === 'graphic' || d.type === 'theme' || d.type === 'competition' || d.type === 'org') { userCache = null; emit({ type: 'catalog' }); if (d.type !== 'graphic') changed(); }
    if (d.type === 'production' && d.id === eventId) changed();       // the event's look or speakers changed (1.40.0): Graphics control follows
    if (!onAir.size || d.type === 'adlog') return; clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refreshLive().catch((e) => log('Graphics refresh:', e.message)), 60); });

  // ---- adverts ------------------------------------------------------------------------------
  // Proof of play: one line per play, with where and how long it was on air (ended early when it is taken off sooner).
  async function logPlay(team, advertId, a, seconds, more) {
    const date = new Date().toLocaleDateString('en-CA'), id = detId('adlog_', team, date, app.config.machineId || ''), c0 = app.cache.get(id);
    const fx = doc(fixtureId), entry = Object.assign({ id: Math.random().toString(36).slice(2, 10), advert: advertId, name: a.name || '', sponsor: a.sponsor || '', kind: a.kind || 'Image', layout: a.layout || 'Full screen',
      at: Date.now(), seconds, planned: seconds, match: fx ? fx.data.name || fx.data.autoName || '' : '', production: productionOf(fixtureId), playlist: playlist ? playlist.name || '' : '', machine: app.config.machineName || require('node:os').hostname(), ...whoNow() }, more || {});
    const entries = [...((c0 && !c0.deleted && c0.data.entries) || []), entry].slice(-5000);
    await app.save(team, 'adlog', id, { date, machine: app.config.machineName || '', entries }, '');
    return { id, entry: entry.id, team };
  }
  async function endPlay(ref) {                      // taken off before its time: the log keeps the real air time
    if (!ref) return;
    const c0 = app.cache.get(ref.id); if (!c0 || c0.deleted) return;
    const entries = (c0.data.entries || []).map((e) => (e.id === ref.entry && !e.ended ? Object.assign({}, e, { seconds: Math.max(0, Math.round((Date.now() - e.at) / 100) / 10), ended: Date.now() }) : e));
    await app.save(ref.team, 'adlog', ref.id, Object.assign({}, c0.data, { entries }), '');
  }
  const playsToday = (advertId) => { const date = new Date().toLocaleDateString('en-CA'); let n = 0; for (const d of app.cache.values()) if (d.type === 'adlog' && !d.deleted && d.data.date === date) n += (d.data.entries || []).filter((e) => e.advert === advertId).length; return n; };
  const runsToday = (a) => { const t = new Date().toLocaleDateString('en-CA'); return !(a.from && t < a.from) && !(a.until && t > a.until); };
  let adKey = null, adRef = null;
  async function playAdvert(team, advertId, { hold, seconds } = {}) {
    const a = get(advertId), d = doc(advertId);
    if (!a) fail(404, 'Advert not found');
    const secs = Math.max(1, Number(seconds) || Number(a.duration) || 10);
    const ch = Number(a.channel) > 0 ? Number(a.channel) : programCh(), layer = Number(a.layer) > 0 ? Number(a.layer) : AD_LAYER, key = keyOf(ch, layer);
    clearTimeout(adTimer);
    if (adKey && adKey !== key && onAir.has(adKey) && !playlist) await hideKey(adKey);
    await endPlay(adRef); adRef = null;
    const tsecs = Math.max(0, Math.min(5, a.transitionSecs === '' || a.transitionSecs == null ? 0.4 : Number(a.transitionSecs) || 0));
    const trans = ({ Fade: 'fade', 'Slide up': 'up', 'Slide from left': 'left', 'Slide from right': 'right', Cut: 'cut' })[a.transition] || 'fade';
    if (a.kind === 'CasparCG clip' && a.clip) {
      cancelClear(key);
      const json = JSON.stringify({ layout: 'clip', name: a.name || '', sponsor: a.sponsor || '', clip: a.clip, accent: (get(d.team) || {}).accentColor || '#00ff82' });
      onAir.set(key, { key, graphicId: 'advert', name: 'Ad: ' + a.name, template: `${folderFor('advert')}/advert`, channel: ch, layer, preview: false, params: {}, overrides: {}, since: new Date().toISOString(), team: d.team, sig: '', lastJson: json, clip: true });
      out('add', ch, layer, `${folderFor('advert')}/advert`, json);
      // as before: a half-second mix in, unless the advert sets its own transition
      const frames = a.transitionSecs === '' || a.transitionSecs == null ? 12 : Math.round(tsecs * 25);
      await send(`PLAY ${ch}-${layer} ${quote(a.clip)}${a.loop ? ' LOOP' : ''}${trans !== 'cut' && frames > 0 ? ` MIX ${frames}` : ''}`);
      if (a.volume !== undefined && a.volume !== '' && Number(a.volume) !== 100) await send(`MIXER ${ch}-${layer} VOLUME ${Math.max(0, Math.min(2, (Number(a.volume) || 0) / 100))}`);
    } else {
      const layout = ({ 'Full screen': 'full', 'Lower banner': 'lower', 'Corner bug': 'bug', 'Side panel': 'side', 'Custom position': 'custom' })[a.layout] || 'full';
      const num = (v, dflt) => (v === '' || v == null || !Number.isFinite(Number(v)) ? dflt : String(Number(v)));
      const data = { layout, image: a.image || '', sponsor: a.sponsor || '', name: a.name || '', text: a.text || '', fit: ({ 'Fill (crop)': 'cover', Stretch: 'fill' })[a.fit] || 'contain',
        bg: a.background || '', trans, tsecs: String(tsecs), x: num(a.x, '0'), y: num(a.y, '0'), w: num(a.width, '1920'), h: num(a.height, '1080'), accent: (get(d.team) || {}).accentColor || '#00ff82' };
      const tpl = String(a.template || '').trim().replace(/\.html?$/i, '');
      if (tpl || ch !== programCh() || layer !== AD_LAYER) await custom({ id: 'advert', name: 'Ad: ' + a.name, template: tpl || 'advert', channel: ch, layer, data, team: d.team });
      else { const e = await show('advert', {}, data, false, d.team); e.name = 'Ad: ' + a.name; }
    }
    adKey = key;
    adRef = await logPlay(d.team, advertId, a, secs, { channel: ch, layer, how: playlist ? 'playlist' : hold ? 'held' : 'manual' });
    if (playlist) adTimer = setTimeout(() => nextAd().catch((e) => log('Ad playlist:', e.message)), secs * 1000);
    else if (!hold) adTimer = setTimeout(() => { adRef = null; hideKey(key).then(changed).catch(() => {}); }, secs * 1000);
    changed();
  }
  async function nextAd() {
    if (!playlist) return;
    if (!(actor.who() && actor.who().via === 'Ad playlist')) return actor.also({ via: 'Ad playlist', name: playlist.name || '' }, nextAd);
    const p = get(playlist.id), items = ((p && p.items) || []).filter((i) => get(i.advert));
    const key = keyOf(programCh(), AD_LAYER);
    if (!items.length) { playlist = null; await hideKey(key); return changed(); }
    const ok = (i) => { const x = get(items[i].advert); return x && (!x.approval || x.approval === 'Approved') && runsToday(x) && !(Number(x.maxPerDay) > 0 && playsToday(items[i].advert) >= Number(x.maxPerDay)); };
    let tries = 0;
    do {
      playlist.index++;
      if (playlist.index >= items.length) {
        if (!p.loop) { playlist = null; await endPlay(adRef); adRef = null; await hideKey(adKey || key); return changed(); }
        playlist.index = 0;
      }
    } while (!ok(playlist.index) && ++tries <= items.length);
    if (tries > items.length) { log('Ad playlist: no advert in it may run today (dates or daily limits)'); playlist = null; await hideKey(adKey || key); return changed(); }
    await playAdvert(playlist.team, items[playlist.index].advert, { seconds: items[playlist.index].duration });
  }
  async function startPlaylist(team, id) {
    const p = get(id);
    if (!p) fail(404, 'Playlist not found');
    playlist = { id, team, index: -1, name: p.name };
    await nextAd();
  }
  async function stopPlaylist() { playlist = null; clearTimeout(adTimer); await endPlay(adRef); adRef = null; await hideKey(adKey || keyOf(programCh(), AD_LAYER)); changed(); }

  // ---- music: a track's CasparCG clip on its own layer, logged for the cue sheet --------------------------------------------
  const MUSIC_LAYER = 60;
  let music = null, musicTimer = null;               // { track, title, channel, layer, since, ref, usage }
  async function stopMusic(fadeFrames) {
    clearTimeout(musicTimer);
    const m = music; music = null;
    if (!m) return changed();
    const f = Math.max(0, Number(fadeFrames) || 0);
    if (f) { await send(`MIXER ${m.channel}-${m.layer} VOLUME 0 ${f}`).catch(() => {}); setTimeout(() => send(`STOP ${m.channel}-${m.layer}`).then(() => send(`MIXER ${m.channel}-${m.layer} VOLUME 1`)).catch(() => {}), f * 40 + 50); }
    else await send(`STOP ${m.channel}-${m.layer}`).catch(() => {});
    if (app.music) await app.music.end(m.ref).catch(() => {});
    changed();
  }
  async function playMusic(team, trackId, { usage, loop, force } = {}) {
    const d = doc(trackId), t = d && d.type === 'track' ? d.data : null;
    if (!t) fail(404, 'Track not found');
    const ok = app.music ? app.music.clearance(t, ['TV broadcast', 'Live stream']) : { ok: true };
    if (!ok.ok && !force) fail(409, ok.why);
    if (!t.casparClip) fail(400, `"${t.title}" has no CasparCG clip set`);
    await stopMusic(0);
    const ch = programCh(), layer = MUSIC_LAYER;
    await send(`PLAY ${ch}-${layer} ${quote(t.casparClip)}${loop ? ' LOOP' : ''}`);
    const vol = t.volume === undefined || t.volume === '' ? 100 : Number(t.volume) || 0;
    if (vol !== 100) await send(`MIXER ${ch}-${layer} VOLUME ${Math.max(0, Math.min(2, vol / 100))}`);
    const ref = app.music ? await app.music.start(d.team || team, { track: trackId, usage: usage || t.usage, source: 'CasparCG', fixtureId }).catch(() => null) : null;
    music = { track: trackId, title: t.title || '', usage: usage || t.usage || 'Background', channel: ch, layer, since: Date.now(), ref, loop: !!loop };
    const secs = Schema.parseDuration ? Schema.parseDuration(t.duration || '') : 0;
    if (secs > 0 && !loop) musicTimer = setTimeout(() => { if (music && music.track === trackId) { const m = music; music = null; app.music && app.music.end(m.ref).catch(() => {}); changed(); } }, secs * 1000);
    changed();
  }

  // ---- state --------------------------------------------------------------------------------
  const onAirList = () => [...onAir.values()].sort((a, b) => (a.preview - b.preview) || (a.layer - b.layer)).map(({ sig: _s, lastJson: _j, ...e }) => e);
  const outputSnapshot = () => [...onAir.values()].map((e) => ({ channel: e.channel, layer: e.layer, template: e.template, data: e.lastJson, fill: (() => { const g = find0(e.graphicId); return (g && posOf(g)) || null; })() }));
  function casparState() {
    const a = amcp.status(), c = C();
    return { connected: a.connected, enabled: a.enabled, endpoint: `${a.host}:${a.port}`, version: a.version,
      settings: { enabled: a.enabled, host: a.host, port: Number(a.port), programChannel: programCh(), previewChannel: previewCh(), defaultFormat: c.format || 'json', clearAfterStopMs: Number(c.clearAfterOutMs) || 0, images: c.images || 'file', templateFolder: c.templateFolder || 'rfp', updateAnimations: c.updateAnimations !== false } };
  }
  function saveCasparSettings(d) {
    const c = app.config.caspar;
    if (String(d.host || '').trim()) c.host = String(d.host).trim();
    if (Number(d.port) > 0) c.port = Number(d.port);
    if (Number(d.programChannel) > 0) c.channel = Number(d.programChannel);
    if (Number(d.previewChannel) > 0) c.previewChannel = Number(d.previewChannel);
    if (d.clearAfterStopMs !== undefined && Number(d.clearAfterStopMs) >= 0) c.clearAfterOutMs = Number(d.clearAfterStopMs);
    if (d.enabled !== undefined) c.enabled = !!d.enabled;
    if (d.defaultFormat === 'json' || d.defaultFormat === 'xml') c.format = d.defaultFormat;
    if (d.images === 'file' || d.images === 'http') c.images = d.images;
    if (d.updateAnimations !== undefined) c.updateAnimations = String(d.updateAnimations) !== 'false';
    if (d.templateFolder !== undefined) c.templateFolder = String(d.templateFolder || 'rfp').replace(/[^\w/-]/g, '') || 'rfp';
    app.saveConfig();
    amcp.reconnect();
  }
  async function setFixture(id) {
    const d = id ? doc(id) : null;
    if (id && (!d || d.type !== 'fixture')) fail(404, 'Match not found');
    fixtureId = id || null;
    await app.store.kvSet('gfx:fixture', fixtureId);
    if (fixtureId && eventId) { eventId = null; await app.store.kvSet('gfx:event', null); }   // one thing on air: a match or an event
    if (app.themeSync) setTimeout(() => app.themeSync.run(), 200);          // its competition's theme comes down to this PC (1.21.0)
    emit({ type: 'fixture', fixtureId });
    emit({ type: 'catalog' });                         // the active theme may have changed with the match
    await refreshLive();
    changed();
  }
  // a production on air as an event (1.40.0): Graphics control gets its Event page; a match on air goes off air
  async function setEvent(id) {
    const d = id ? doc(id) : null;
    if (id && (!d || d.type !== 'production')) fail(404, 'Production not found');
    eventId = id || null;
    await app.store.kvSet('gfx:event', eventId);
    if (eventId && fixtureId) { fixtureId = null; await app.store.kvSet('gfx:fixture', null); }
    emit({ type: 'fixture', fixtureId });
    emit({ type: 'catalog' });
    await refreshLive();
    changed();
  }
  // a tournament on air (1.51.0): its competition, and the round and board the Tournament graphics show. Next to a match or
  // an event – a chess tournament has no match of its own
  const tourneyOn = () => (tourney && doc(tourney.competition) && doc(tourney.competition).type === 'competition' ? tourney : null);
  async function setTournament(o) {
    o = o || {};
    const id = String(o.competition || '');
    if (id) { const d = doc(id); if (!d || d.type !== 'competition') fail(404, 'Competition not found'); }
    tourney = id ? { competition: id, round: Number(o.round) || 0, board: Number(o.board) || 0 } : null;
    await app.store.kvSet('gfx:tournament', tourney);
    emit({ type: 'catalog' });
    await refreshLive();
    changed();
  }
  async function start() {
    tourney = (await app.store.kvGet('gfx:tournament')) || null;
    if (tourney && !doc(tourney.competition)) tourney = null;
    fixtureId = (await app.store.kvGet('gfx:fixture')) || null;
    eventId = (await app.store.kvGet('gfx:event')) || null;
    if (eventId && !doc(eventId)) eventId = null;
    themeChoice = String((await app.store.kvGet('gfx:theme')) || '');
    if (themeChoice && themeChoice !== 'none' && !doc(themeChoice)) themeChoice = '';
    ticker = setInterval(() => { tick().catch(() => {}); }, 500); ticker.unref();
    if (fixtureId && !doc(fixtureId)) fixtureId = null;
    // a device value changed (streaming time, a keyer, program input …): graphics showing it update, triggers see it on the next tick
    if (app.devices) {
      app.devices.on('change', () => { if (!onAir.size) return; clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refreshLive().catch((e) => log('Graphics refresh:', e.message)), 60); });
      app.devices.on('status', () => changed());
    }
    amcp.start();
  }
  function stop() { clearInterval(ticker); clearTimeout(adTimer); clearTimeout(musicTimer); clearTimeout(refreshTimer); for (const t of pendingClear.values()) clearTimeout(t); amcp.stop(); }

  return { amcp, start, stop, catalog, publicCatalog, get: get0, buildData: (id, p, o, team, alt) => resolve(buildData(get0(id), p, o, team, alt), 'web'), show, update, hide, hideKey, hideAll, invoke, refreshLive,
    onAirList, runButton, liveValues, reference, runActions: (list, o) => runActions(cleanActions(list), o), cleanActions, macrosFor, outputSnapshot, casparState, saveCasparSettings, setFixture, setTheme, themeState, custom, customStop, variables, playAdvert, startPlaylist, stopPlaylist, playMusic, stopMusic, musicState: () => (music ? { track: music.track, title: music.title, usage: music.usage, since: music.since, loop: music.loop } : null), raw: (c) => send(c), log: () => amcpLog.slice(),
    get fixtureId() { return fixtureId; }, get tourney() { return tourneyOn(); }, setTournament, get eventId() { return eventDoc() ? eventId : null; }, setEvent, eventLook: (id) => eventLook(id ? doc(id) : null), get bugSize() { return bugEntry() ? bugSize : ''; }, get strip() { return strip; }, set strip(v) { strip = String(v || ''); clearMoment(); },
    get autoStrip() { return autoStrip; }, set autoStrip(v) { autoStrip = !!v; if (!autoStrip && momentTimer) endMoment().catch(() => {}); }, moment, get momentText() { return momentTimer ? strip : ''; }, get autoWipes() { return autoWipes; }, set autoWipes(v) { autoWipes = !!v; }, setPos, positions, get triggersOn() { return triggersOn; }, set triggersOn(v) { triggersOn = !!v; }, get weatherVersion() { return weatherVersion; }, set weatherVersion(v) { weatherVersion = ['day', 'now'].includes(v) ? v : 'auto'; },
    activeTheme, builtInOn, changed, playlistState: () => (playlist ? Object.assign({}, playlist) : null), setProvider: (fn) => { provider = fn; }, onMessage: (fn) => listeners.add(fn), templateFolder: folder };
}

module.exports = { makeGfx };
