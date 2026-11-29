/* Score reader recogniser (1.11.0), no installs: works on a grey picture of one box.
     7seg  – LED / LCD scoreboard digits: each character's seven segments are looked at (slant for italic displays)
     chars – characters taught once (type what the box shows): game HUD digits, team codes, "HT" …
     match – the box looks like a stored picture or not (half-time / full-time screens, a replay wipe …)
   Used by the page /ocr in the browser and by the tests in Node. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RFPOcr = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const GW = 12, GH = 16;                     // a taught character is kept as 12 × 16 dots (192 bits)
  const SEG = { '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4', '1011011': '5', '1011111': '6', '1110000': '7', '1110010': '7', '1111111': '8', '1111011': '9', '1110011': '9', '0000001': '-', '1001111': 'E', '1000111': 'F', '0110111': 'H', '0001110': 'L', '1100111': 'P', '0000000': '' };

  // RGBA (ImageData) → grey
  function gray(img) {
    const n = img.width * img.height, g = new Uint8Array(n), d = img.data;
    for (let i = 0; i < n; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
    return { w: img.width, h: img.height, g };
  }
  // Otsu's threshold
  function otsu(g) {
    const hist = new Array(256).fill(0); for (const v of g) hist[v]++;
    const total = g.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, t = 127;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break;
      sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; t = (mB + mF) / 2; }          // half way between the two groups: steady when one is small
    }
    return Math.round(t);
  }
  // grey → lit (1) / dark (0). The characters are what is lit: bright on dark is normal; on a light background the
  // picture flips by itself (when most of the box is lit), and invert flips it again.
  function binarize(img, threshold, invert) {
    const t = threshold >= 0 ? threshold : otsu(img.g), b = new Uint8Array(img.g.length);
    let lit = 0; for (let i = 0; i < b.length; i++) { b[i] = img.g[i] > t ? 1 : 0; lit += b[i]; }
    let flip = lit > b.length / 2; if (invert) flip = !flip;
    if (flip) for (let i = 0; i < b.length; i++) b[i] ^= 1;
    return { w: img.w, h: img.h, b, t };
  }
  // the characters: runs of lit columns (small gaps joined), each trimmed to its lit rows
  function segment(bin, gapJoin) {
    const { w, h, b } = bin, col = new Array(w).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) col[x] += b[y * w + x];
    const minCol = Math.max(1, Math.round(h * 0.02));
    const runs = []; let s = -1, gap = 0;
    const join = gapJoin >= 0 ? gapJoin : Math.max(1, Math.round(h * 0.05));
    for (let x = 0; x <= w; x++) {
      const on = x < w && col[x] >= minCol;
      if (on) { if (s < 0) s = x; gap = 0; continue; }
      if (s >= 0) { gap++; if (gap > join || x === w) { runs.push([s, x - gap + 1]); s = -1; gap = 0; } }
    }
    const out = [];
    for (const [x0, x1] of runs) {
      let y0 = h, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) if (b[y * w + x]) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (y1 < 0) continue;
      let lit = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x < x1; x++) lit += b[y * w + x];
      out.push({ x0, x1, y0, y1: y1 + 1, lit });
    }
    // dots and colons: much smaller than the characters
    const H = Math.max(1, ...out.map((r) => r.y1 - r.y0));
    for (const r of out) { const rh = r.y1 - r.y0, rw = r.x1 - r.x0; r.small = rh < H * 0.45 && rw < H * 0.45; }
    for (const r of out) if (r.small) {
      // a colon: two small lit parts one above the other in the same columns
      let rows = 0, parts = 0, prev = false;
      for (let y = r.y0; y < r.y1; y++) { let on = false; for (let x = r.x0; x < r.x1; x++) if (b[y * w + x]) { on = true; break; } if (on && !prev) parts++; prev = on; rows++; }
      r.mark = parts >= 2 ? ':' : (r.y0 > H * 0.5 ? '.' : r.y1 < (out.find((x) => !x.small) || { y1: H }).y1 * 0.6 ? "'" : '.');
    }
    // a tall run with two parts on top of each other in a narrow column (colon taller than 45 %)
    for (const r of out) if (!r.small) {
      const rw = r.x1 - r.x0, rh = r.y1 - r.y0;
      if (rw < rh * 0.3) { let parts = 0, prev = false; for (let y = r.y0; y < r.y1; y++) { let on = false; for (let x = r.x0; x < r.x1; x++) if (b[y * w + x]) { on = true; break; } if (on && !prev) parts++; prev = on; } if (parts >= 2) { r.small = true; r.mark = ':'; } }
    }
    return out;
  }
  const spaceBetween = (a, b, H) => !a.small && !b.small && b.x0 - a.x1 > H * 0.6;   // a word gap (never next to : or .)

  // ---- seven segments
  function seg7(bin, r, slant) {
    const { w, b } = bin, rw = r.x1 - r.x0, rh = r.y1 - r.y0;
    if (rw < rh * 0.34) return '1';
    const at = (fx0, fx1, fy0, fy1) => {
      let n = 0, on = 0;
      for (let y = Math.floor(r.y0 + fy0 * rh); y < Math.ceil(r.y0 + fy1 * rh); y++) {
        const sh = Math.round((slant || 0) * ((r.y0 + rh / 2) - y));          // italic displays lean right: shift back
        for (let x = Math.floor(r.x0 + fx0 * rw); x < Math.ceil(r.x0 + fx1 * rw); x++) { const xx = x + sh; if (xx < 0 || xx >= w) continue; n++; on += b[y * w + xx]; }
      }
      return n && on / n > 0.33 ? '1' : '0';
    };
    const bits = at(0.3, 0.7, 0, 0.14) + at(0.78, 1, 0.16, 0.42) + at(0.78, 1, 0.58, 0.84) + at(0.3, 0.7, 0.86, 1) + at(0, 0.22, 0.58, 0.84) + at(0, 0.22, 0.16, 0.42) + at(0.3, 0.7, 0.43, 0.57);
    if (SEG[bits] !== undefined) return SEG[bits];
    // nearest pattern (a segment missed or a reflection)
    let best = '?', bd = 3;
    for (const [k, v] of Object.entries(SEG)) { if (!v) continue; let d = 0; for (let i = 0; i < 7; i++) if (k[i] !== bits[i]) d++; if (d < bd) { bd = d; best = v; } }
    return bd <= 1 ? best : '?';
  }
  // ---- taught characters
  function glyph(bin, r) {
    const { w, b } = bin, rw = r.x1 - r.x0, rh = r.y1 - r.y0;
    let s = '';
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const x0 = r.x0 + Math.floor(gx * rw / GW), x1 = Math.max(x0 + 1, r.x0 + Math.floor((gx + 1) * rw / GW));
      const y0 = r.y0 + Math.floor(gy * rh / GH), y1 = Math.max(y0 + 1, r.y0 + Math.floor((gy + 1) * rh / GH));
      let n = 0, on = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; on += b[y * w + x]; }
      s += on / n >= 0.4 ? '1' : '0';
    }
    return s;
  }
  function nearest(bits, glyphs, allowed) {
    let best = '?', bd = Infinity;
    for (const [ch, list] of Object.entries(glyphs || {})) {
      if (allowed && !allowed(ch)) continue;
      for (const t of list) {
        let d = 0; for (let i = 0; i < 192; i++) if (t.charCodeAt(i) !== bits.charCodeAt(i)) d++;
        if (d < bd) { bd = d; best = ch; }
      }
    }
    return { ch: bd <= 192 * 0.2 ? best : '?', d: bd };
  }
  const ALLOW = { digits: (c) => /[0-9]/.test(c), clock: (c) => /[0-9:.]/.test(c), letters: (c) => /[^0-9]/.test(c), any: null };

  // read one box: { text, conf, chars }
  function read(img, region, glyphs) {
    region = region || {};
    if (region.type === 'match') return matchRef(img, region);
    const bin = binarize(img, region.threshold == null ? -1 : region.threshold, !!region.invert);
    const runs = segment(bin, region.type === '7seg' ? Math.max(1, Math.round(img.h * 0.08)) : -1);
    const H = Math.max(1, ...runs.filter((r) => !r.small).map((r) => r.y1 - r.y0));
    const allowed = ALLOW[region.allow] || null;
    let text = '', sure = 0, n = 0;
    if (region.type === '7seg') {
      // digits without their left or top segments (1, 3, 4, 7) are narrower or shorter than the box of a digit: every
      // digit gets the full height of the row and the width of the widest one, right-aligned
      const big = runs.filter((r) => !r.small), y0 = Math.min(...big.map((r) => r.y0)), y1 = Math.max(...big.map((r) => r.y1)), rowH = y1 - y0;
      const W = Math.max(0, ...big.map((r) => r.x1 - r.x0).filter((w) => w >= rowH * 0.34));
      for (const r of big) { r.y0 = y0; r.y1 = y1; const w = r.x1 - r.x0; if (W && w >= rowH * 0.34 && w < W * 0.92) r.x0 = Math.max(0, r.x1 - W); }
    }
    runs.forEach((r, i) => {
      if (i && spaceBetween(runs[i - 1], r, H) && region.type !== '7seg') text += ' ';
      if (r.small) { if (!allowed || allowed(r.mark)) text += r.mark; return; }
      if (r.y1 - r.y0 < H * 0.5) return;                                    // noise
      n++;
      if (region.type === '7seg') { const c = seg7(bin, r, region.slant || 0); text += c; if (c !== '?') sure++; return; }
      const m = nearest(glyph(bin, r), glyphs, allowed);
      text += m.ch; if (m.ch !== '?') sure += 1 - m.d / 192;
    });
    text = text.trim();
    if ((region.clock || region.allow === 'clock') && /^\d{3,4}$/.test(text)) text = text.slice(0, -2) + ':' + text.slice(-2);
    return { text, conf: n ? sure / n : 0, chars: n };
  }
  // teach: what the box shows now is `text` → new templates per character (spaces ignored)
  function teach(img, region, text) {
    const want = [...String(text || '').replace(/\s+/g, '')];
    const bin = binarize(img, region.threshold == null ? -1 : region.threshold, !!region.invert);
    const runs = segment(bin, -1);
    const H = Math.max(1, ...runs.filter((r) => !r.small).map((r) => r.y1 - r.y0));
    const big = runs.filter((r) => !r.small && r.y1 - r.y0 >= H * 0.5);
    const chars = want.filter((c) => !/[:.']/.test(c));
    if (big.length !== chars.length) return { ok: false, error: `Found ${big.length} character${big.length === 1 ? '' : 's'} in the box, but "${want.join('')}" has ${chars.length}. Make the box tighter or change the threshold.`, found: big.length };
    return { ok: true, glyphs: chars.map((c, i) => [c, glyph(bin, big[i])]) };
  }
  function addGlyphs(store, list) { const g = Object.assign({}, store || {}); for (const [c, bits] of list) { const l = (g[c] || []).filter((x) => x !== bits); l.push(bits); g[c] = l.slice(-20); } return g; }

  // ---- a stored picture: 32 × 18 grey, base64
  function small(img) {
    const W = 32, Hh = 18, out = new Uint8Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * img.w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.w / W)), y0 = Math.floor(y * img.h / Hh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.h / Hh));
      let s = 0, n = 0; for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += img.g[yy * img.w + xx]; n++; }
      out[y * W + x] = s / n;
    }
    return out;
  }
  const b64 = (u8) => (typeof Buffer !== 'undefined' ? Buffer.from(u8).toString('base64') : btoa(String.fromCharCode.apply(null, u8)));
  const unb64 = (s) => (typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(s, 'base64')) : Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  const reference = (img) => b64(small(img));
  function similarity(img, ref) {
    if (!ref) return 0;
    const a = small(img), b = unb64(ref); if (a.length !== b.length) return 0;
    let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
    return 1 - d / (a.length * 255);
  }
  function matchRef(img, region) {
    const s = similarity(img, region.ref), on = !!region.ref && s >= (region.similarity || 0.85);
    return { text: on ? region.matchText || '1' : '', conf: s, chars: 0, similarity: s };
  }
  return { gray, otsu, binarize, segment, read, teach, addGlyphs, reference, similarity, GW, GH };
});
