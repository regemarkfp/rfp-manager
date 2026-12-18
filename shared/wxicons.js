/* Weather icons for the call sheet (1.41.0): drawn from simple shapes in a 24 × 24 box, so the same icon is SVG on the
 * page and vector in the PDF. Shapes: { c: [cx, cy, r], fill } circle · { p: [[x, y] …], fill } polygon ·
 * { l: [x1, y1, x2, y2], stroke, w } line. kind(code): OpenWeatherMap's icon code (01d … 50n) → an icon name. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WxIcons = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SUN = '#f5a300', CLOUD = '#a7b1bc', DARK = '#7a8592', RAIN = '#1f78d1', MOON = '#8f9aa6', BOLT = '#f5c400';
  const sun = (cx, cy, r, rays) => {
    const out = [{ c: [cx, cy, r], fill: SUN }];
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); out.push({ l: [cx + c * (r + 1.6), cy + s * (r + 1.6), cx + c * (r + rays), cy + s * (r + rays)], stroke: SUN, w: 1.6 }); }
    return out;
  };
  const cloud = (dx, dy, color) => [
    { c: [7.5 + dx, 15 + dy, 4], fill: color }, { c: [12.5 + dx, 12 + dy, 5.5], fill: color }, { c: [17.5 + dx, 15 + dy, 4], fill: color },
    { p: [[7.5 + dx, 15 + dy], [17.5 + dx, 15 + dy], [17.5 + dx, 19 + dy], [7.5 + dx, 19 + dy]], fill: color }];
  const moon = (cx, cy, r) => [{ c: [cx, cy, r], fill: MOON }, { c: [cx + r * 0.55, cy - r * 0.35, r * 0.85], fill: '#ffffff' }];
  const drops = (n) => [[8.5, 19.5], [12.5, 19.5], [16.5, 19.5]].slice(0, n).map(([x, y]) => ({ l: [x, y, x - 1.6, y + 3.6], stroke: RAIN, w: 1.6 }));
  const ICONS = {
    clear: () => sun(12, 12, 4.6, 7),
    night: () => moon(12, 12, 7),
    partly: () => [...sun(8.5, 8.5, 3.4, 5.6), ...cloud(3, 2.5, CLOUD)],
    partlyNight: () => [...moon(8.5, 8, 4.2), ...cloud(2, 1.5, CLOUD)],
    cloudy: () => [...cloud(-2.5, -3.5, '#c9d0d7'), ...cloud(1.5, 0, CLOUD)],
    showers: () => [...sun(8, 7, 3.2, 5.8), ...cloud(1.5, -2.5, DARK), ...drops(3)],
    rain: () => [...cloud(0, -3, DARK), ...drops(3)],
    storm: () => [...cloud(0, -3.5, DARK), { p: [[13.5, 14], [9.5, 19.5], [12.3, 19.5], [10.5, 23.5], [15.8, 17.6], [12.9, 17.6], [14.6, 14]], fill: BOLT }],
    snow: () => [...cloud(0, -3, CLOUD), { c: [8.5, 20.5, 1.2], fill: RAIN }, { c: [12.5, 22, 1.2], fill: RAIN }, { c: [16.5, 20.5, 1.2], fill: RAIN }],
    mist: () => [5, 9, 13, 17].map((y, i) => ({ l: [4 + (i % 2) * 2, y + 2, 20 - ((i + 1) % 2) * 2, y + 2], stroke: CLOUD, w: 1.8 })),
    // the small ones beside the numbers
    drop: () => [{ c: [12, 15, 5], fill: RAIN }, { p: [[12, 4], [7.3, 13.4], [16.7, 13.4]], fill: RAIN }],
    sunrise: () => [{ c: [12, 16, 5], fill: SUN }, ...[-60, -30, 0, 30, 60].map((d) => { const a = (d - 90) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return { l: [12 + c * 6.6, 16 + s * 6.6, 12 + c * 9.6, 16 + s * 9.6], stroke: SUN, w: 1.5 }; }),
      { p: [[2, 16], [22, 16], [22, 22], [2, 22]], fill: '#ffffff' }, { l: [2, 16.5, 22, 16.5], stroke: '#555555', w: 1.4 }],
  };
  // wind: an arrow pointing where the wind blows to (it comes from deg)
  function wind(deg) {
    const to = ((Number(deg) || 0) + 180) * Math.PI / 180, dx = Math.sin(to), dy = -Math.cos(to);
    const tip = [12 + dx * 9, 12 + dy * 9], tail = [12 - dx * 8, 12 - dy * 8], px = -dy, py = dx;
    return [{ l: [tail[0], tail[1], 12 + dx * 3, 12 + dy * 3], stroke: '#555555', w: 2 },
      { p: [tip, [12 + dx * 2 + px * 5, 12 + dy * 2 + py * 5], [12 + dx * 2 - px * 5, 12 + dy * 2 - py * 5]], fill: '#555555' }];
  }
  function kind(code) {
    const m = /^(\d\d)([dn])?$/.exec(String(code || '')), n = m ? m[1] : '', night = m && m[2] === 'n';
    return { '01': night ? 'night' : 'clear', '02': night ? 'partlyNight' : 'partly', '03': 'cloudy', '04': 'cloudy', '09': 'showers', '10': 'rain', '11': 'storm', '13': 'snow', '50': 'mist' }[n] || 'cloudy';
  }
  const shapes = (name, deg) => (name === 'wind' ? wind(deg) : (ICONS[name] || ICONS.cloudy)());
  // as an SVG string (the page)
  function svg(name, size, deg) {
    const body = shapes(name, deg).map((s) => (s.c ? `<circle cx="${s.c[0]}" cy="${s.c[1]}" r="${s.c[2]}" fill="${s.fill}"/>` : s.p ? `<polygon points="${s.p.map((q) => q.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="${s.fill}"/>`
      : `<line x1="${s.l[0].toFixed(2)}" y1="${s.l[1].toFixed(2)}" x2="${s.l[2].toFixed(2)}" y2="${s.l[3].toFixed(2)}" stroke="${s.stroke}" stroke-width="${s.w}" stroke-linecap="round"/>`)).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }
  return { kind, shapes, svg, NAMES: Object.keys(ICONS) };
}));
