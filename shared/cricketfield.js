/* RFP Manager – cricket field placements and where the ball went (1.11.7).
   One drawing of the ground for the scorer, the graphics and the website: a circle of radius 1 (the boundary), the pitch
   up the middle, the striker at the bottom end (0, STRIKER_Y) and the bowler running in from the top. Seen like that (the
   keeper's view) a right-hander's off side is on the right: x > 0. A field is stored for a right-hander and drawn mirrored
   while a left-hander is on strike – captains turn the field round, so the picture follows. A shot is stored where the ball
   really went (no mirroring); its region name (cover, midwicket …) depends on the batter's hand.
   Runs in the server (Node) and in the browser (window.CricketField). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CricketField = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STRIKER_Y = 0.15;                // the striker's crease (bottom end of the pitch): a 20 m pitch on a ~65 m ground
  const CIRCLE = 0.5;                    // the 30-yard circle (inner ring)
  const DEEP = 0.92;                     // where the deep fielders stand, just inside the rope
  const rad = (d) => (d * Math.PI) / 180;
  // [key, name, angle (° clockwise from straight down the ground, off side positive for a right-hander), distance from the
  // striker – 'deep' for a fielder on the boundary]
  const P = [
    ['wk', 'Wicket-keeper', 180, 0.2], ['slip1', 'First slip', 162, 0.26], ['slip2', 'Second slip', 153, 0.27], ['slip3', 'Third slip', 144, 0.28],
    ['gully', 'Gully', 125, 0.3], ['sillypoint', 'Silly point', 92, 0.12], ['point', 'Point', 92, 0.42], ['backpoint', 'Backward point', 110, 0.42],
    ['coverpoint', 'Cover point', 76, 0.45], ['cover', 'Cover', 58, 0.48], ['extracover', 'Extra cover', 40, 0.52], ['midoff', 'Mid-off', 14, 0.55],
    ['sillymidoff', 'Silly mid-off', 20, 0.18], ['shortleg', 'Short leg', -98, 0.12], ['legslip', 'Leg slip', -162, 0.26], ['shortfine', 'Short fine leg', -150, 0.38],
    ['midon', 'Mid-on', -14, 0.55], ['midwicket', 'Midwicket', -55, 0.5], ['squareleg', 'Square leg', -92, 0.42], ['backsquare', 'Backward square leg', -118, 0.42],
    ['thirdman', 'Third man', 150, 'deep'], ['deepbackpoint', 'Deep backward point', 115, 'deep'], ['deeppoint', 'Deep point', 92, 'deep'], ['deepcoverpoint', 'Deep cover point', 76, 'deep'],
    ['deepcover', 'Deep cover', 58, 'deep'], ['deepextracover', 'Deep extra cover', 40, 'deep'], ['longoff', 'Long-off', 12, 'deep'], ['longon', 'Long-on', -12, 'deep'],
    ['cowcorner', 'Cow corner', -36, 'deep'], ['deepmidwicket', 'Deep midwicket', -58, 'deep'], ['deepsquare', 'Deep square leg', -92, 'deep'], ['deepbacksquare', 'Deep backward square', -118, 'deep'],
    ['fineleg', 'Fine leg', -150, 'deep'], ['longstop', 'Long stop', 180, 'deep'],
  ];
  // how far from the striker, along that angle, the line meets a circle of radius r round the middle
  const reach = (angle, r) => { const dx = Math.sin(rad(angle)), dy = -Math.cos(rad(angle)), b = 2 * STRIKER_Y * dy, c = STRIKER_Y * STRIKER_Y - r * r; return (-b + Math.sqrt(b * b - 4 * c)) / 2; };
  const at = (angle, dist) => ({ x: +(dist * Math.sin(rad(angle))).toFixed(3), y: +(STRIKER_Y - dist * Math.cos(rad(angle))).toFixed(3) });
  const POSITIONS = Object.fromEntries(P.map(([k, name, a, d]) => { const dist = d === 'deep' ? reach(a, DEEP) : d; return [k, Object.assign({ key: k, name, angle: a, dist: +dist.toFixed(3) }, at(a, dist))]; }));
  // standard fields: the keeper and nine fielders (the bowler is bowling)
  const PRESETS = [
    ['t20pp', 'T20 powerplay', ['slip1', 'point', 'cover', 'midoff', 'midon', 'midwicket', 'squareleg', 'thirdman', 'fineleg']],
    ['t20middle', 'T20 middle overs', ['point', 'cover', 'midoff', 'midon', 'squareleg', 'deepcover', 'longon', 'deepmidwicket', 'fineleg']],
    ['t20death', 'T20 death overs', ['shortfine', 'point', 'midoff', 'midon', 'deeppoint', 'longoff', 'longon', 'deepmidwicket', 'deepsquare']],
    ['newball', 'New ball, attacking', ['slip1', 'slip2', 'slip3', 'gully', 'point', 'cover', 'midoff', 'midon', 'fineleg']],
    ['oneday', 'One-day middle overs', ['point', 'cover', 'midoff', 'midon', 'midwicket', 'deepcover', 'longon', 'deepsquare', 'thirdman']],
    ['spinattack', 'Spin, attacking', ['slip1', 'shortleg', 'sillypoint', 'point', 'cover', 'midoff', 'midon', 'midwicket', 'deepsquare']],
    ['spindefend', 'Spin, defensive', ['point', 'cover', 'midoff', 'midon', 'midwicket', 'deepcover', 'longoff', 'longon', 'deepmidwicket']],
  ].map(([key, name, keys]) => ({ key, name, positions: ['wk'].concat(keys).map((k) => ({ k, x: POSITIONS[k].x, y: POSITIONS[k].y })) }));

  const clamp = (v) => Math.max(-1.05, Math.min(1.05, Number(v) || 0));
  // a field as the scorer sent it: up to 11 dots, each { k: position key or '', x, y } – inside the ground
  function cleanField(f) {
    const list = Array.isArray(f && f.positions) ? f.positions : [];
    const out = [];
    for (const p of list.slice(0, 11)) {
      if (!p) continue;
      let x = clamp(p.x), y = clamp(p.y);
      const r = Math.hypot(x, y);
      if (r > 1) { x /= r; y /= r; }
      out.push({ k: POSITIONS[p.k] ? p.k : '', x: +x.toFixed(3), y: +y.toFixed(3) });
    }
    return { name: String((f && f.name) || '').slice(0, 40), positions: out };
  }
  // angle (° clockwise from straight, off side positive for a right-hander) and distance from the striker
  function polar(x, y, left) {
    const dx = left ? -x : x, dy = STRIKER_Y - y;
    return { angle: (Math.atan2(dx, dy) * 180) / Math.PI, dist: Math.hypot(dx, dy) };
  }
  // the named position nearest to a point (a dragged fielder keeps a name)
  function nearest(x, y, left) {
    const p = polar(x, y, left);
    let best = null, bd = Infinity;
    for (const q of Object.values(POSITIONS)) {
      let da = Math.abs(p.angle - q.angle); if (da > 180) da = 360 - da;
      const d = (da / 180) * 1.2 + Math.abs(p.dist - q.dist);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  // where a shot went, in words: "through cover", "over long-on", "fine leg" …
  function region(x, y, left) {
    const p = polar(x, y, left), a = p.angle, deep = Math.hypot(x, y) > CIRCLE + 0.12, aa = Math.abs(a), off = a > 0;
    if (p.dist < 0.06) return 'blocked';
    let name;
    if (aa < 8) name = 'straight';
    else if (aa < 30) name = off ? (deep ? 'long-off' : 'mid-off') : (deep ? 'long-on' : 'mid-on');
    else if (aa < 68) name = off ? (deep ? 'deep cover' : 'cover') : (deep ? 'deep midwicket' : 'midwicket');
    else if (aa < 102) name = off ? (deep ? 'deep point' : 'point') : (deep ? 'deep square leg' : 'square leg');
    else if (aa < 135) name = off ? (deep ? 'deep backward point' : 'backward point') : (deep ? 'deep backward square' : 'backward square leg');
    else if (aa < 172) name = off ? (deep ? 'third man' : 'the slips') : 'fine leg';
    else name = deep ? 'long stop' : 'the keeper';
    return name;
  }
  const side = (x, y, left) => (polar(x, y, left).angle > 0 ? 'off' : 'leg');
  // "FOUR THROUGH COVER", "SIX OVER LONG-ON", "1 TO MIDWICKET"
  function shotText(runs, boundary, reg) {
    const r = String(reg || '').toUpperCase();
    if (!r) return '';
    if (boundary && runs === 6) return `SIX OVER ${r}`;
    if (boundary && runs === 4) return `FOUR ${/^(STRAIGHT|FINE LEG|THIRD MAN|THE SLIPS)$/.test(r) ? (r === 'STRAIGHT' ? 'STRAIGHT DOWN THE GROUND' : 'TO ' + r) : 'THROUGH ' + r}`;
    if (r === 'BLOCKED') return runs ? `${runs} PUSHED` : 'BLOCKED';
    return `${runs || 'NO RUN'} ${runs ? 'TO' : '-'} ${r}`.replace(' - ', ', ');
  }
  // zones for a wagon wheel's numbers: off / leg, behind / in front of square
  function zones(shots, left) {
    const z = { off: 0, leg: 0, straight: 0, behind: 0 };
    for (const s of shots) {
      const p = polar(s.x, s.y, left);
      if (Math.abs(p.angle) < 30) z.straight += s.runs;
      if (Math.abs(p.angle) > 100) z.behind += s.runs;
      if (p.angle > 0) z.off += s.runs; else z.leg += s.runs;
    }
    return z;
  }
  const isLeft = (player) => /left|^l(h|hb)?$/i.test(String((player && player.battingStyle) || ''));
  const mirror = (positions, left) => (positions || []).map((p) => Object.assign({}, p, { x: left ? -p.x : p.x }));
  return { STRIKER_Y, CIRCLE, DEEP, POSITIONS, PRESETS, cleanField, nearest, region, side, shotText, zones, polar, isLeft, mirror };
});
