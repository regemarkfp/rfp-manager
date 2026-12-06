/* cgx-field.js – draws the cricket ground for the field and wagon-wheel graphics (RFP Manager 1.11.7).
 * Data comes flat from RFP Manager (shared/cricketfield.js drawing): a circle of radius 1 is the boundary, the pitch runs
 * up the middle, the striker is at the bottom end (striker_y), x > 0 is a right-hander's off side.
 *   f1_x, f1_y, f1_label, f1_deep … f11_…    the fielders (keeper first)
 *   w1_x, w1_y, w1_runs, w1_boundary … (shots)  the wagon wheel
 *   last_shot_x, last_shot_y, last_shot_runs  where the last ball went
 * CGXField.svg(d, { size, labels, fielders, wagon, last, ring }) gives an <svg> string. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  var COL = { 1: '#ffffff', 2: '#f4c20d', 3: '#f4c20d', 4: '#2f8cff', 6: '#ff3b5c', 0: 'rgba(255,255,255,.35)' };
  function svg(d, o) {
    o = o || {};
    var S = o.size || 400, R = S / 2 - 6, C = S / 2, sy = num(d.striker_y) || 0.15, circ = num(d.circle_r) || 0.5;
    var X = function (x) { return (C + x * R).toFixed(1); }, Y = function (y) { return (C + y * R).toFixed(1); };
    var id = 'g' + Math.random().toString(36).slice(2, 7);
    var h = '<svg xmlns="http://www.w3.org/2000/svg" width="' + S + '" height="' + S + '" viewBox="0 0 ' + S + ' ' + S + '">'
      + '<defs><radialGradient id="' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#3f8f3a"/><stop offset=".75" stop-color="#2d7a2b"/><stop offset="1" stop-color="#1f5e20"/></radialGradient></defs>'
      + '<circle cx="' + C + '" cy="' + C + '" r="' + R + '" fill="url(#' + id + ')" stroke="#fff" stroke-width="' + Math.max(2, S / 160) + '"/>'
      + (o.ring === false ? '' : '<circle cx="' + C + '" cy="' + C + '" r="' + (circ * R).toFixed(1) + '" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="' + Math.max(1, S / 300) + '" stroke-dasharray="' + (S / 60) + ' ' + (S / 80) + '"/>');
    // the pitch and the stumps
    var pw = R * 0.05, ph = R * (sy * 2 + 0.04);
    h += '<rect x="' + (C - pw / 2).toFixed(1) + '" y="' + (C - ph / 2).toFixed(1) + '" width="' + pw.toFixed(1) + '" height="' + ph.toFixed(1) + '" fill="#d8c79a" rx="' + (pw / 6).toFixed(1) + '"/>';
    // the wagon wheel: a line from the striker to where each ball went (sixes and fours on top)
    if (o.wagon) {
      var shots = [];
      for (var i = 1; i <= (+d.shots || 0); i++) { var x = num(d['w' + i + '_x']), y = num(d['w' + i + '_y']); if (x !== null && y !== null) shots.push({ x: x, y: y, r: +d['w' + i + '_runs'] || 0, b: !!d['w' + i + '_boundary'] }); }
      shots.sort(function (a, b) { return a.r - b.r; });
      shots.forEach(function (s) {
        var len = Math.hypot(s.x, s.y - sy), x2 = s.x, y2 = s.y;
        if (s.b && len > 0) { var k = 1, cx = s.x, cy = s.y; while (Math.hypot(cx, cy) < 0.985 && k < 4) { k *= 1.04; cx = s.x * k; cy = sy + (s.y - sy) * k; } x2 = cx; y2 = cy; }   // a boundary reaches the rope
        h += '<line x1="' + X(0) + '" y1="' + Y(sy) + '" x2="' + X(x2) + '" y2="' + Y(y2) + '" stroke="' + (COL[s.r] || COL[1]) + '" stroke-width="' + (s.r >= 4 ? Math.max(2, S / 180) : Math.max(1.2, S / 300)).toFixed(1) + '" stroke-linecap="round" opacity="' + (s.r ? .95 : .5) + '"/>';
      });
    }
    // the fielders
    if (o.fielders !== false) {
      var fr = o.dot || Math.max(4, S / 45);
      for (var f = 1; f <= 11; f++) {
        var fx = num(d['f' + f + '_x']), fy = num(d['f' + f + '_y']);
        if (fx === null || fy === null) continue;
        var keeper = d['f' + f + '_key'] === 'wk';
        h += '<circle cx="' + X(fx) + '" cy="' + Y(fy) + '" r="' + fr.toFixed(1) + '" fill="' + (keeper ? (o.keeper || '#f4c20d') : (o.dotColor || '#ffffff')) + '" stroke="rgba(0,0,0,.55)" stroke-width="' + Math.max(1, S / 300).toFixed(1) + '"/>';
        if (o.labels && d['f' + f + '_label']) {
          var behind = fy > sy + 0.1 && Math.abs(fx) < 0.3, lx2 = +X(fx), ly = +Y(fy) + (fy > sy + 0.05 ? fr * 2.6 : -fr * 1.5), anchor = fx > 0.55 ? 'end' : fx < -0.55 ? 'start' : 'middle';
          if (behind) { anchor = keeper || fx <= 0 ? 'end' : 'start'; lx2 += (anchor === 'end' ? -1 : 1) * fr * 1.6; ly = +Y(fy) + fr * 0.6; }   // keeper and slips: names beside them
          h += '<text x="' + lx2.toFixed(1) + '" y="' + ly.toFixed(1) + '" fill="#fff" font-size="' + (o.labelSize || S / 32).toFixed(1) + '" font-weight="700" text-anchor="' + anchor + '" style="paint-order:stroke;stroke:rgba(0,0,0,.6);stroke-width:' + (S / 220).toFixed(1) + 'px">' + esc(d['f' + f + '_label']) + '</text>';
        }
      }
    }
    // the striker, and where the last ball went
    h += '<circle cx="' + X(0) + '" cy="' + Y(sy) + '" r="' + Math.max(3, S / 70).toFixed(1) + '" fill="' + (o.batter || '#ff3b5c') + '"/>';
    if (o.last) {
      var lx = num(d.last_shot_x), ly2 = num(d.last_shot_y);
      if (lx !== null && ly2 !== null) {
        var r = +d.last_shot_runs || 0;
        h += '<line x1="' + X(0) + '" y1="' + Y(sy) + '" x2="' + X(lx) + '" y2="' + Y(ly2) + '" stroke="' + (COL[r] || COL[1]) + '" stroke-width="' + Math.max(2, S / 140).toFixed(1) + '" stroke-dasharray="' + (S / 70) + ' ' + (S / 110) + '"/>'
          + '<circle cx="' + X(lx) + '" cy="' + Y(ly2) + '" r="' + Math.max(4, S / 55).toFixed(1) + '" fill="none" stroke="' + (COL[r] || COL[1]) + '" stroke-width="' + Math.max(2, S / 140).toFixed(1) + '"/>';
      }
    }
    return h + '</svg>';
  }
  window.CGXField = { svg: svg, colours: COL };
})();
