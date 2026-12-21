/* Chess pieces for RFP Manager (1.51.0; shared/chesspieces.js and templates/rfp/lib/chesspieces.js are the same file – change both): RFP's own flat drawings, 45 × 45, for the chess template and the Studio's live board.
   ChessPieces.svg('wn', attrs, onDark)  → an <svg> string for a white knight ('w' | 'b' + 'p' 'n' 'b' 'r' 'q' 'k')
   ChessPieces.board(fen, { from, to, flip, check, size }) → the whole board as one <svg> string (files a-h, ranks 1-8)  */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChessPieces = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  var BASE = '<path d="M10.5 35.5h24a1.5 1.5 0 0 1 1.5 1.5v2.5h-27v-2.5a1.5 1.5 0 0 1 1.5-1.5z"/>';
  var SHAPES = {
    p: BASE + '<path d="M15 35.5c.6-5 2.4-8.4 5.2-9.6h4.6c2.8 1.2 4.6 4.6 5.2 9.6z"/><ellipse cx="22.5" cy="25.4" rx="6.4" ry="1.9"/><circle cx="22.5" cy="17.6" r="6"/>',
    r: BASE + '<path d="M14 35.5l1.6-17h13.8l1.6 17z"/><path d="M11.5 9.5h5v3.2h3.5V9.5h5v3.2h3.5V9.5h5v7.2l-2 2h-18l-2-2z"/><path class="ln" d="M16 22h13M15.3 31h14.4"/>',
    n: BASE + '<path d="M13.8 35.5v-5.2c0-5 2-8.3 5.4-10.4l-2-2.6-4.4 2.6c-1.9-.9-2.6-2.7-1.8-4.4l7.4-6.8 1.2-3.4 2.6 3c7.6 1.4 10.8 7.2 10.6 15.2l-1.4 12z"/><circle class="dot" cx="19.6" cy="13.4" r="1.2"/><path class="ln" d="M26 9.8c3.4 2.4 4.8 6 4.8 10.4"/>',
    b: BASE + '<path d="M16 35.5c1.2-3.6 2.2-6.6 2.6-9h7.8c.4 2.4 1.4 5.4 2.6 9z"/><ellipse cx="22.5" cy="26.4" rx="6.6" ry="1.9"/><path d="M22.5 8.6c-5.6 5.6-7.4 10.4-5.6 14.4 3.6 2.6 7.6 2.6 11.2 0 1.8-4-.8-9.4-5.6-14.4z"/><circle cx="22.5" cy="7" r="2.2"/><path class="ln" d="M24.6 13.4l-3.6 4.6"/>',
    q: BASE + '<path d="M13 35.5L11 16.5l6 9.4 2.2-13.4 3.3 12.6 3.3-12.6 2.2 13.4 6-9.4-2 19z"/><circle cx="11" cy="14.6" r="2.1"/><circle cx="19.2" cy="10.6" r="2.1"/><circle cx="25.8" cy="10.6" r="2.1"/><circle cx="34" cy="14.6" r="2.1"/><path class="ln" d="M13.6 30.4h17.8"/>',
    k: BASE + '<path d="M13 35.5c-1.6-6.4.2-10.4 4-11.6 3.6-1.2 7.4-1.2 11 0 3.8 1.2 5.6 5.2 4 11.6z"/><path d="M16.6 24.4c-1-5 1.4-7.4 5.9-7.4s6.9 2.4 5.9 7.4"/><path d="M21.3 5.6h2.4v3h3v2.4h-3v5.6h-2.4V11h-3V8.6h3z"/><path class="ln" d="M14.4 30.4h16.2"/>'
  };
  var STYLE = {
    w: 'fill="#f6f6f4" stroke="#141414" stroke-width="1.4" stroke-linejoin="round"',
    b: 'fill="#1d1d1d" stroke="#141414" stroke-width="1.4" stroke-linejoin="round"'
  };
  var LINE = { w: '#141414', b: '#e8e8e8' };
  // onDark: a black piece on a dark background gets a light outline
  function svg(code, extra, onDark) {
    var c = code.charAt(0) === 'b' ? 'b' : 'w', t = SHAPES[code.charAt(1)];
    if (!t) return '';
    var style = onDark && c === 'b' ? STYLE.b.replace('#141414', '#d6d6d6') : STYLE[c];
    var inner = t.replace(/class="ln"/g, 'fill="none" stroke="' + LINE[c] + '" stroke-width="1.2"').replace(/class="dot"/g, 'fill="' + LINE[c] + '" stroke="none"');
    return '<svg viewBox="0 0 45 45" ' + (extra || '') + '><g ' + style + '>' + inner + '</g></svg>';
  }
  // a FEN (or just its board part) → [[rank 8 …], …, [rank 1 …]] of 'wp' / 'bk' / ''
  function grid(fen) {
    var rows = String(fen || '').split(' ')[0].split('/'), out = [];
    for (var r = 0; r < 8; r++) {
      var row = [], s = rows[r] || '8';
      for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        if (/\d/.test(ch)) for (var k = 0; k < Number(ch); k++) row.push('');
        else row.push((ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase());
      }
      while (row.length < 8) row.push('');
      out.push(row.slice(0, 8));
    }
    return out;
  }
  function board(fen, o) {
    o = o || {};
    var g = grid(fen), files = 'abcdefgh', light = o.light || '#e9e6dc', dark = o.dark || '#7a8a80', mark = o.mark || 'rgba(0,255,130,.45)', out = [];
    var kingInCheck = o.check ? (o.turn === 'b' ? 'bk' : 'wk') : '';
    for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
      var rr = o.flip ? 7 - r : r, ff = o.flip ? 7 - f : f, sq = files.charAt(ff) + (8 - rr), x = f * 45, y = r * 45;
      out.push('<rect x="' + x + '" y="' + y + '" width="45" height="45" fill="' + ((rr + ff) % 2 ? dark : light) + '"/>');
      if (sq === o.from || sq === o.to) out.push('<rect x="' + x + '" y="' + y + '" width="45" height="45" fill="' + mark + '"/>');
      var p = g[rr][ff];
      if (p && p === kingInCheck) out.push('<rect x="' + x + '" y="' + y + '" width="45" height="45" fill="rgba(230,40,40,.55)"/>');
      if (p) out.push('<g transform="translate(' + x + ' ' + y + ')">' + svg(p, 'width="45" height="45"') + '</g>');
      if (o.coords !== false) {
        if (f === 0) out.push('<text x="' + (x + 2) + '" y="' + (y + 9) + '" font-size="7" font-weight="700" fill="' + ((rr + ff) % 2 ? light : dark) + '">' + (8 - rr) + '</text>');
        if (r === 7) out.push('<text x="' + (x + 38) + '" y="' + (y + 43) + '" font-size="7" font-weight="700" fill="' + ((rr + ff) % 2 ? light : dark) + '">' + files.charAt(ff) + '</text>');
      }
    }
    return '<svg viewBox="0 0 360 360" ' + (o.attrs || '') + ' font-family="Barlow, Segoe UI, Arial, sans-serif">' + out.join('') + '</svg>';
  }
  return { svg: svg, grid: grid, board: board, SHAPES: SHAPES };
}));
