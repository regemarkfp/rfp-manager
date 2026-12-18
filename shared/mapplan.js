/* A small map from OpenStreetMap tiles (1.41.0, the call sheet): the zoom that fits every point in a box, which tiles
 * cover it and where each point lands. Used by the call sheet page (tile <img>s + SVG markers) and the PDF (tiles as
 * images, markers drawn). Web Mercator, 256 px tiles. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MapPlan = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const world = (lat, lon, z) => {
    const n = 256 * Math.pow(2, z), s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
    return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
  };
  // points: [{ lat, lon }] (the first is the centre: the venue); w, h: the box in pixels; pad: room around the points
  function plan(points, w, h, { pad = 28, minZ = 8, maxZ = 16 } = {}) {
    const pts = (points || []).filter((p) => p && isFinite(p.lat) && isFinite(p.lon));
    if (!pts.length) return null;
    let z = maxZ;
    for (; z > minZ; z--) {
      const xy = pts.map((p) => world(p.lat, p.lon, z));
      const c = xy[0];
      // centred on the venue: every point must fit on its side of the centre
      const fits = xy.every(([x, y]) => Math.abs(x - c[0]) <= w / 2 - pad && Math.abs(y - c[1]) <= h / 2 - pad);
      if (fits) break;
    }
    const [cx, cy] = world(pts[0].lat, pts[0].lon, z);
    // between two zoom levels: the tiles drawn a little bigger so the points fill the box (1 – 1.9 ×)
    let sc = 1.9;
    for (const p of pts.slice(1)) { const [x, y] = world(p.lat, p.lon, z); if (x !== cx) sc = Math.min(sc, (w / 2 - pad) / Math.abs(x - cx)); if (y !== cy) sc = Math.min(sc, (h / 2 - pad) / Math.abs(y - cy)); }
    sc = Math.max(1, sc);
    const tiles = [], max = Math.pow(2, z), T = 256 * sc;
    const x0 = cx - w / 2 / sc, x1 = cx + w / 2 / sc, y0 = cy - h / 2 / sc, y1 = cy + h / 2 / sc;
    for (let tx = Math.floor(x0 / 256); tx <= Math.floor(x1 / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor(y1 / 256); ty++) {
      if (ty < 0 || ty >= max) continue;
      tiles.push({ z, x: ((tx % max) + max) % max, y: ty, left: w / 2 + (tx * 256 - cx) * sc, top: h / 2 + (ty * 256 - cy) * sc, size: T });
    }
    const at = (lat, lon) => { const [x, y] = world(lat, lon, z); return { x: w / 2 + (x - cx) * sc, y: h / 2 + (y - cy) * sc }; };
    return { z, w, h, scale: sc, tiles, at, kmPerPx: 40075.016 * Math.cos(pts[0].lat * Math.PI / 180) / (256 * Math.pow(2, z)) / sc };
  }
  // a scale bar about a sixth of the box: 0.2, 0.5, 1, 2, 5, 10 or 20 km
  function scaleBar(kmPerPx, w) { const want = kmPerPx * w / 6; const k = [0.2, 0.5, 1, 2, 5, 10, 20].reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)); return { km: k, px: k / kmPerPx, label: k < 1 ? k * 1000 + ' m' : k + ' km' }; }
  const COLORS = { venue: '#111111', hospital: '#c62828', emergency: '#1f4e9c', fuel: '#ef6c00', atm: '#2e7d32', stay: '#6a1b9a', food: '#00897b' };
  return { plan, world, scaleBar, COLORS };
}));
