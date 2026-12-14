/* RFP Manager – an athletics meeting's programme (1.32.0): the events ("items") of a meeting on its fixture, each with its
 * field of play, age group, status and start list. Heats are made from the start list (lanes per heat, seeded on PB / SB
 * or as listed), and every heat becomes an event in the scorer (setup.ath.events) so Graphics control shows it.
 * The same file runs in the browser (window.Meet) and in Node (lib/live.js, tests). */
(function () {
  'use strict';
  const A = typeof module !== 'undefined' && module.exports ? require('./athletics') : window.Athletics;

  const STATUSES = ['Upcoming', 'Currently live', 'Finished'];
  const SEEDING = [['pb', 'Best PB / SB in the fastest heat'], ['spread', 'Spread the best over the heats'], ['listed', 'In the order listed']];
  // lanes 1–8: the best are drawn into the middle lanes (as World Athletics does for heats)
  const LANE_ORDER = { 6: [3, 4, 2, 5, 1, 6], 7: [4, 3, 5, 2, 6, 1, 7], 8: [4, 5, 3, 6, 7, 2, 8, 1], 9: [5, 4, 6, 3, 7, 2, 8, 9, 1], 10: [5, 6, 4, 7, 3, 8, 2, 9, 10, 1] };
  const laneOrder = (n) => LANE_ORDER[n] || Array.from({ length: n }, (_, i) => i + 1);
  const uid = () => Math.random().toString(36).slice(2, 10);

  const kindOf = (it) => { const d = A.byName(it.discipline); return d ? d.kind : (it.kind === 'field' ? 'field' : 'track'); };
  /** the item's name as people say it: "100m Boys U14" (or the name typed) */
  const nameOf = (it) => (it.discipline ? A.eventName({ discipline: it.discipline, gender: it.gender, age: it.age }) : (it.name || ''));
  /** which kinds of field of play suit the event: the track for races, a pit / fan / circle for the field events */
  function areaKinds(it) {
    const d = A.byName(it.discipline);
    if (!d) return [];
    if (d.kind === 'track') return d.road ? ['Other'] : ['Track'];
    if (/high jump|pole vault/i.test(d.name)) return ['Vertical jump'];
    if (d.group === 'Jumps') return ['Horizontal jump'];
    if (d.group === 'Throws') return ['Throw'];
    return [];
  }
  /** the venue's area that fits best when none is chosen: same name first ("Long Jump"), else the first of the right kind */
  function suggestArea(it, areas) {
    const list = Array.isArray(areas) ? areas.filter((a) => a && a.name) : [];
    const d = A.byName(it.discipline);
    if (!d || !list.length) return '';
    const word = d.name.replace(/ Throw$/, '').toLowerCase();
    const same = list.find((a) => a.name.toLowerCase().includes(word));
    if (same) return same.name;
    const kinds = areaKinds(it);
    const k = list.find((a) => kinds.includes(a.kind));
    return k ? k.name : '';
  }
  const markOf = (s) => { const v = parseFloat(String(s || '').replace(',', '.').replace(/^(\d+):(\d+(?:\.\d+)?)$/, (m, a, b) => String(Number(a) * 60 + Number(b)))); return isNaN(v) ? null : v; };
  /** best seed of an athlete: PB, else SB (track: lower is better, field: higher) */
  function seedOf(a, kind) {
    const pb = markOf(a.pb), sb = markOf(a.sb);
    const vals = [pb, sb].filter((x) => x != null);
    if (!vals.length) return null;
    return kind === 'field' ? Math.max(...vals) : Math.min(...vals);
  }
  /** lanes in one heat: 8 for races on the track, 0 (= everyone in one group) for field events and road races */
  const lanesOf = (it) => { const n = Number(it.lanes); return n >= 0 && it.lanes !== '' && it.lanes != null ? Math.min(20, n) : (kindOf(it) === 'field' || (A.byName(it.discipline) || {}).road ? 0 : 8); };
  /** how many heats (or field groups) the start list makes */
  function heatCount(it) {
    const n = (it.athletes || []).length;
    if (!n) return 0;
    if (it.lockHeats) return Math.max(1, ...it.athletes.map((a) => Number(a.heat) || 1));
    const lanes = lanesOf(it);
    return lanes > 0 ? Math.ceil(n / lanes) : 1;
  }
  /** puts every athlete in a heat and a lane (track) or a competition order (field); keeps it as it is when locked */
  function makeHeats(it) {
    const list = (it.athletes || []).slice();
    if (it.lockHeats || !list.length) return it;
    const kind = kindOf(it), heats = heatCount(it), lanes = lanesOf(it);
    let order = list;
    if (it.seeding !== 'listed') {
      const seeded = list.map((a, i) => ({ a, i, s: seedOf(a, kind) }));
      seeded.sort((x, y) => (x.s == null) - (y.s == null) || (x.s == null ? x.i - y.i : kind === 'field' ? y.s - x.s : x.s - y.s));
      order = seeded.map((x) => x.a);
    }
    const groups = Array.from({ length: heats }, () => []);
    if (it.seeding === 'spread' && heats > 1) order.forEach((a, i) => { const r = Math.floor(i / heats), c = i % heats; groups[r % 2 ? heats - 1 - c : c].push(a); });   // snake: 1 2 3 3 2 1 …
    else {   // in order, heats as even as they can be (9 athletes in 2 heats: 5 and 4)
      const base = Math.floor(order.length / heats), extra = order.length % heats;
      let k = 0;
      for (let hi = 0; hi < heats; hi++) for (let j = 0; j < base + (hi < extra ? 1 : 0); j++) groups[hi].push(order[k++]);
    }
    // the fastest heat runs last: heat 1 gets the slowest group when seeded on PB
    if (it.seeding !== 'listed' && it.seeding !== 'spread') groups.reverse();
    groups.forEach((g, hi) => {
      const lo = lanes > 0 ? laneOrder(Math.max(lanes, g.length)) : null;
      g.forEach((a, i) => {
        a.heat = String(hi + 1);
        // field events compete in the reverse order of their seed (best last); races: best in the middle lanes
        a.lane = kind === 'field' || !lo ? String(it.seeding === 'listed' ? i + 1 : g.length - i) : String(lo[i] || i + 1);
      });
    });
    return it;
  }
  /** one row of the programme: number, name, age group, field of play, heats, athletes, status */
  function summary(it) {
    return { id: it.id, num: it.num || '', name: nameOf(it), age: it.age || 'Open', area: it.area || '', time: it.time || '', heats: heatCount(it), athletes: (it.athletes || []).length, status: STATUSES.includes(it.status) ? it.status : 'Upcoming', kind: kindOf(it) };
  }
  /** keeps only what an item may hold (from a browser) */
  function clean(it) {
    const s = (v, n) => String(v == null ? '' : v).slice(0, n || 80);
    const out = { id: s(it.id, 40) || uid(), num: s(it.num, 10), discipline: A.byName(it.discipline) ? it.discipline : '', name: s(it.name, 120), gender: A.GENDERS.includes(it.gender) ? it.gender : '',
      age: A.AGES.includes(it.age) ? it.age : 'Open', round: A.ROUNDS.includes(it.round) ? it.round : 'Final', area: s(it.area, 80), time: /^\d{2}:\d{2}$/.test(String(it.time || '')) ? it.time : '',
      status: STATUSES.includes(it.status) ? it.status : 'Upcoming', kind: it.kind === 'field' ? 'field' : 'track', lanes: it.lanes === '' || it.lanes == null ? '' : Math.max(0, Math.min(20, Number(it.lanes) || 0)),
      seeding: SEEDING.some(([k]) => k === it.seeding) ? it.seeding : 'pb', lockHeats: !!it.lockHeats, notes: s(it.notes, 1000) };
    out.athletes = (Array.isArray(it.athletes) ? it.athletes : []).slice(0, 400).map((a) => ({ id: s(a.id, 40) || uid(), player: s(a.player, 40), name: s(a.name, 100).trim(), team: s(a.team, 100), bib: s(a.bib, 12), pb: s(a.pb, 16), sb: s(a.sb, 16), heat: s(a.heat, 3), lane: s(a.lane, 3) })).filter((a) => a.name);
    return out;
  }
  /**
   * The scorer's events from the programme: every heat of every item is one event (id <item>-h<heat>), with its start list.
   * Events that came from elsewhere (typed in the scorer, the timing system) stay; programme events keep their ids so results
   * stay with them. An item set to "Currently live" makes its first heat the current event once (when it changes to live).
   */
  function toScorer(ath, programme) {
    ath = ath || { events: [], current: '' };
    ath.events = ath.events || [];
    const prog = (programme || []).slice().sort((a, b) => (parseInt(a.num, 10) || 9999) - (parseInt(b.num, 10) || 9999));
    const old = new Map(ath.events.filter((e) => e.prog).map((e) => [e.id, e]));
    const made = [];
    let goLive = null;
    for (const it of prog) {
      const n = heatCount(it) || 1, kind = kindOf(it);
      const round = n > 1 && ['Final', 'Timed final', 'A Final', 'B Final'].includes(it.round) ? (kind === 'field' ? 'Qualification' : 'Heat') : (it.round || 'Final');
      for (let h = 1; h <= n; h++) {
        const id = `${it.id}-h${h}`, was = old.get(id) || {};
        const heatNo = n > 1 || A.NUMBERED.includes(round) ? String(h) : '';
        const entries = (it.athletes || []).filter((a) => n === 1 || String(a.heat || '1') === String(h))
          .sort((a, b) => (Number(a.lane) || 99) - (Number(b.lane) || 99))
          .map((a) => ({ id: a.id, lane: a.lane || '', bib: a.bib || '', name: a.name, tvName: ((was.entries || []).find((x) => x.id === a.id) || {}).tvName || '', team: a.team || '', pb: a.pb || '', sb: a.sb || '' }));
        const e = Object.assign({}, was, { id, prog: it.id, num: it.num || '', discipline: it.discipline || '', gender: it.gender || '', age: it.age || 'Open', roundType: round, heat: heatNo,
          round: A.roundLabel(round, heatNo), kind, area: it.area || '', time: it.time || '', status: it.status || 'Upcoming', entries });
        e.name = it.discipline ? A.eventName(e) : (it.name || '');
        if (!it.discipline) e.kind = it.kind === 'field' ? 'field' : 'track';
        made.push(e);
        if (h === 1 && it.status === 'Currently live' && was.status !== 'Currently live') goLive = id;
      }
    }
    ath.events = made.concat(ath.events.filter((e) => !e.prog));
    if (goLive) ath.current = goLive;
    if (ath.current && !ath.events.some((e) => e.id === ath.current)) ath.current = ath.events[0] ? ath.events[0].id : '';
    if (!ath.current && ath.events[0]) ath.current = ath.events[0].id;
    return ath;
  }

  const Meet = { STATUSES, SEEDING, kindOf, nameOf, areaKinds, suggestArea, lanesOf, heatCount, makeHeats, summary, clean, toScorer, seedOf, laneOrder, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = Meet; else window.Meet = Meet;
})();
