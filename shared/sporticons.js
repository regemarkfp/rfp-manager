/* A small line icon per sport (1.43.0): the same set as the website's match cards (public.js), for the Studio's club and
 * team pickers. SportIcons.kind(sport) → rugby | cricket | soccer | basketball | racket | hockey | esports | athletics | chess | trophy;
 * SportIcons.svg(sport, size) → an <svg> string (stroke = currentColor). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SportIcons = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SVG = {
    rugby: '<ellipse cx="12" cy="12" rx="9.5" ry="5.6" transform="rotate(-35 12 12)"/><path d="M8.2 15.8 15.8 8.2M10 12.2l1.8 1.8M12.2 10l1.8 1.8"/>',
    cricket: '<path d="M14.5 3.5l3 3-9 9-3-3z"/><path d="M5.5 15.5l-2 2 1 1 2-2"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    soccer: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.2 2.3-1.2 3.8h-4l-1.2-3.8zM12 7.5V3.3M15.2 9.8l4-1.4M14 13.6l2.4 3.5M10 13.6l-2.4 3.5M8.8 9.8l-4-1.4"/>',
    basketball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 2.6 3 10.2 0 12.8M18.4 5.6c-3 2.6-3 10.2 0 12.8"/>',
    racket: '<ellipse cx="10" cy="9" rx="5.5" ry="6.5" transform="rotate(-35 10 9)"/><path d="M13.6 13.4l6.4 6.6M7 6.5l6 5M6.5 10l5-4"/>',
    hockey: '<path d="M9 3l2 13c.2 1.6 1.4 2.5 3 2.5h5"/><circle cx="7" cy="19" r="2"/>',
    esports: '<path d="M7 8h10a4 4 0 0 1 4 4v1.5a3 3 0 0 1-5.2 2L14 13.6h-4l-1.8 1.9A3 3 0 0 1 3 13.5V12a4 4 0 0 1 4-4z"/><path d="M7.5 10.2v3M6 11.7h3"/><circle cx="16" cy="11" r=".6"/><circle cx="17.6" cy="12.6" r=".6"/>',
    athletics: '<circle cx="14.5" cy="4.5" r="2"/><path d="M8 21l3-6 3 2v4M7 12l3-4 4 1 3 4M11 15l-1-4"/>',
    chess: '<path d="M7 20h10M8.5 20c0-3 .4-5 2.6-7l-2-1.4-2.4 1.5c-1-.5-1.3-1.5-.8-2.4L10 6.5l.7-2.5 1.6 1.8C16.6 6.6 18 10 17.4 15l-.6 5"/><circle cx="10.6" cy="8.6" r=".6"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.6 3.2M16 6h3.5a3 3 0 0 1-3.6 3.2M12 13v4M8.5 20h7l-.8-3h-5.4z"/>',
  };
  function kind(sport) {
    const s = String(sport || '').toLowerCase();
    if (/chess/.test(s)) return 'chess';
    if (/rugby|league|sevens/.test(s) && !/rocket|legends/.test(s)) return 'rugby';
    if (/cricket/.test(s)) return 'cricket';
    if (/soccer|football|futsal/.test(s)) return 'soccer';
    if (/basket|netball/.test(s)) return 'basketball';
    if (/tennis|padel|badminton|squash|pickle/.test(s)) return 'racket';
    if (/hockey/.test(s)) return 'hockey';
    if (/athlet|track|cross.?country|marathon/.test(s)) return 'athletics';
    if (/rocket|fifa|ea fc|e-?sport|game|lol|league of legends|valorant|cs2|call of duty|dota/.test(s)) return 'esports';
    return 'trophy';
  }
  const svg = (sport, size) => `<svg viewBox="0 0 24 24" width="${size || 14}" height="${size || 14}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[kind(sport)]}</svg>`;
  return { kind, svg, KINDS: Object.keys(SVG) };
}));
