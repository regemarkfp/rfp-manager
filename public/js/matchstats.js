/* The match centre on the public website: a scoreboard, what happened (scores, cards, substitutions), team statistics,
 * players and line-ups, or the full scorecard for cricket. Used on /match/<id> and under the video on watch pages.
 * MatchStats.mount(box, fixtureId, { compact, noBoard (no score box: the page shows the match already, 1.20.15) }) → { stop() }. Updates every few seconds while the match is live. */
'use strict';
(() => {
  const CSS = `
  .ms { --ms-panel: var(--panel, #1b1b1b); --ms-line: var(--line, #333); --ms-dim: var(--dim, #a3a3a3); --ms-accent: var(--accent, #00ff82); --ms-live: var(--live, #ff3b3b); margin: 16px 0; }
  .ms * { box-sizing: border-box; }
  .ms .board { background: var(--ms-panel); border: 1px solid var(--ms-line); border-radius: 10px; padding: 14px 16px; }
  .ms .meta { display: flex; justify-content: space-between; gap: 10px; color: var(--ms-dim); font-size: 13px; flex-wrap: wrap; }
  .ms .live { color: var(--ms-live); font-weight: 700; }
  .ms .teams { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; margin: 12px 0 4px; }
  .ms .team { display: flex; align-items: center; gap: 10px; min-width: 0; font-weight: 700; font-size: 17px; }
  .ms .team.b { justify-content: flex-end; text-align: right; }
  .ms .team img, .ms .team .ph { width: 40px; height: 40px; object-fit: contain; flex: none; border-radius: 6px; }
  .ms .team span { overflow: hidden; text-overflow: ellipsis; }
  .ms .sc { font-size: 32px; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: center; letter-spacing: .02em; }
  .ms .sc.ck { font-size: 18px; display: grid; gap: 2px; }
  .ms .under { text-align: center; color: var(--ms-dim); font-size: 13px; }
  .ms .clock { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--text, #f2f2f2); }
  .ms .tabs { display: flex; gap: 4px; margin: 12px 0 8px; border-bottom: 1px solid var(--ms-line); overflow-x: auto; }
  .ms .tabs button { background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 0; color: var(--ms-dim); padding: 8px 12px; font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .ms .tabs button.on { color: var(--text, #f2f2f2); border-bottom-color: var(--ms-accent); }
  .ms table { width: 100%; border-collapse: collapse; font-size: 14px; }
  .ms td, .ms th { padding: 7px 6px; border-bottom: 1px solid var(--ms-line); text-align: left; vertical-align: top; }
  .ms th { color: var(--ms-dim); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
  .ms .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .ms .tl { display: grid; gap: 0; }
  .ms .ev { display: grid; grid-template-columns: 52px 1fr; gap: 10px; padding: 8px 4px; border-bottom: 1px solid var(--ms-line); align-items: center; }
  .ms .ev .t { color: var(--ms-dim); font-variant-numeric: tabular-nums; font-size: 13px; }
  .ms .ev.B .x { text-align: right; } .ms .ev.status { color: var(--ms-dim); font-size: 13px; } .ms .ev.status .x { text-align: center; text-transform: uppercase; letter-spacing: .05em; }
  .ms .replay { display: inline-grid; place-items: center; width: 22px; height: 22px; margin: 0 6px; border-radius: 50%; background: var(--ms-accent); color: #111; text-decoration: none; font-size: 10px; vertical-align: middle; }
  .ms .ev .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin: 0 6px; vertical-align: middle; }
  .ms .bars { display: grid; gap: 10px; }
  .ms .tsb { display: grid; grid-template-columns: 52px 1fr 52px; gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
  .ms .tsb .l { text-align: center; color: var(--ms-dim); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; grid-column: 1 / -1; margin-bottom: -6px; }
  .ms .tsb .v { font-weight: 700; } .ms .tsb .v.b { text-align: right; }
  .ms .tsb .track { display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: var(--ms-line); }
  .ms .tsb .track i { display: block; height: 100%; }   /* (1.20.18) the bars were inline: no width */
  .ms .lvh { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; margin: 6px 0 2px; }
  .ms .lvt { display: flex; align-items: center; gap: 10px; min-width: 0; } .ms .lvt.B { flex-direction: row-reverse; text-align: right; }
  .ms .lvt img { width: 40px; height: 40px; object-fit: contain; } .ms .lvt b { font-family: Saira, Barlow, sans-serif; font-size: 18px; text-transform: uppercase; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ms .lvt span { font: 800 26px Saira, Barlow, sans-serif; margin: 0 6px; } .ms .lvh .clock { font: 700 18px Saira, Barlow, sans-serif; color: var(--ms-dim); font-variant-numeric: tabular-nums; }
  @media (min-width: 1001px) { .ms .sq2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; align-items: start; } }
  .ms .sq2c { min-width: 0; }
  .ms .charts h4 { margin: 18px 0 6px; } .ms .chart { background: var(--ms-panel); border: 1px solid var(--ms-line); border-radius: 8px; padding: 6px; }
  .ms .chart .gl { stroke: rgba(255,255,255,.08); } .ms .chart .ax { fill: var(--ms-dim); font-size: 17px; font-family: inherit; }
  .ms .legend { display: flex; gap: 18px; flex-wrap: wrap; font-size: 14px; color: var(--ms-dim); } .ms .legend i, .ms .innum .sw { display: inline-block; width: 14px; height: 14px; border-radius: 3px; margin-right: 6px; vertical-align: -2px; }
  .ms .innum { margin-top: 18px; } .ms .innum .hd { display: flex; justify-content: space-between; font-weight: 700; font-size: 16px; }
  .ms .innum .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; margin: 8px 0; }
  .ms .innum .tiles div { background: var(--ms-panel); border: 1px solid var(--ms-line); border-radius: 6px; padding: 6px 10px; } .ms .innum .tiles span { display: block; font-size: 11px; letter-spacing: .1em; color: var(--ms-dim); } .ms .innum .tiles b { font-size: 20px; }
  .ms .pt { display: grid; grid-template-columns: 44px minmax(0, 1fr) 32% 80px; gap: 10px; align-items: center; padding: 4px 0; font-size: 14px; border-bottom: 1px solid var(--ms-line); }
  .ms .pt .w { color: var(--ms-dim); } .ms .pt .who { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .ms .pt .pbar { display: block; position: relative; padding: 0; height: 8px; background: rgba(255,255,255,.06); border-radius: 4px; overflow: hidden; } .ms .pt .pbar i { position: absolute; left: 0; top: 0; bottom: 0; margin: 0; }
  .ms .pt.cur b { color: var(--ms-accent); }
  .ms .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .ms h4 { margin: 14px 0 6px; font-size: 14px; }
  .ms .empty { color: var(--ms-dim); padding: 14px 4px; }
  .ms .small { font-size: 12px; color: var(--ms-dim); }
  .ms .inn { margin-bottom: 16px; } .ms .inn .hd { display: flex; justify-content: space-between; gap: 10px; font-weight: 700; margin: 10px 0 4px; }
  .ms tr.cur td:first-child { font-weight: 700; } .ms .ball { display: inline-block; min-width: 24px; padding: 2px 6px; margin: 2px; border-radius: 12px; background: var(--ms-line); text-align: center; font-size: 12px; }
  @media (max-width: 640px) { .ms .two { grid-template-columns: 1fr; } .ms .sc { font-size: 26px; } .ms .team { font-size: 14px; } .ms .team img, .ms .team .ph { width: 30px; height: 30px; } .ms .hide-s { display: none; } }
  /* 1.20.6: Ruan's PLAYER_STATS bars – the headshot on a 20° panel in the team colour (stepping out over the top), FIRST SURNAME
     in the accent, up to ten stats (label over value), and the shirt number in a flag on the right (else a thin slant).
     One unit --u = 1/100 of the bar's width (2508 design px). */
  .ms .psbs { display: grid; gap: 6px; }
  .ms .psb { container-type: inline-size; color: #fff; text-decoration: none; display: block; }
  .ms .psb-in { --u: 1cqw; position: relative; height: calc(var(--u) * 12.8); font-family: Barlow, 'Segoe UI', sans-serif; }
  .ms .psb-in > * { position: absolute; }
  .ms .psb-band { left: calc(var(--u) * 15); width: calc(var(--u) * 84.1); bottom: 0; height: calc(var(--u) * 9.25); background: #1f1f1f; clip-path: polygon(3.88% 0, 100% 0, 96% 100%, 0 100%); }   /* slanted at both ends, nothing behind it (1.20.8) */
  .ms .psb-l { left: 0; bottom: 0; width: calc(var(--u) * 18.26); height: calc(var(--u) * 9.25); overflow: hidden; clip-path: polygon(18.3% 0, 100% 0, 81.7% 100%, 0 100%);
    background: linear-gradient(165deg, color-mix(in srgb, var(--c) 82%, #fff), var(--c) 45%, color-mix(in srgb, var(--c) 70%, #000)); }
  .ms .psb-l img { position: absolute; left: 14%; top: 4%; width: 72%; height: 92%; object-fit: contain; opacity: .55; }   /* the club's logo behind the player (1.20.8) */
  .ms .psb-ph { left: calc(var(--u) * 3.4); bottom: 0; width: calc(var(--u) * 10.4); height: calc(var(--u) * 12.8); object-fit: contain; object-position: center bottom; }
  .ms .psb-ph.logo { height: calc(var(--u) * 7.4); bottom: calc(var(--u) * .9); left: calc(var(--u) * 4.6); width: calc(var(--u) * 8); }
  .ms .psb-nm { left: calc(var(--u) * 20.5); right: calc(var(--u) * 12); top: calc(var(--u) * 3.9); font-size: calc(var(--u) * 2.35); line-height: 1; color: var(--ms-accent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-style: italic; }
  .ms .psb-nm i { font-weight: 300; } .ms .psb-nm b { font-weight: 800; } .ms .psb-nm small { font-size: .55em; color: var(--ms-dim); font-weight: 400; margin-left: .6em; }
  .ms .psb-st { z-index: 1; left: calc(var(--u) * 17.8); width: calc(var(--u) * 77.4); bottom: calc(var(--u) * .7); height: calc(var(--u) * 5.2); display: grid; grid-auto-flow: column; grid-auto-columns: calc(var(--u) * 7.74); align-items: center; overflow: hidden; }
  .ms .psb-st > div { display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * .35); min-width: 0; }
  .ms .psb-st span { font-style: italic; font-weight: 300; font-size: calc(var(--u) * 1.6); letter-spacing: .02em; white-space: nowrap; }
  .ms .psb-st b { font-weight: 800; font-size: calc(var(--u) * 2.35); line-height: 1; font-variant-numeric: tabular-nums; }
  .ms .psb-r { left: calc(var(--u) * 89.8); bottom: 0; width: calc(var(--u) * 10.2); height: calc(var(--u) * 9.25); background: var(--c); clip-path: polygon(91.2% 0, 100% 0, 67.2% 100%, 58.2% 100%); }
  .ms .psb-r.num { clip-path: polygon(10.2% 0, 100% 0, 67.2% 100%, 58.2% 100%, 80.9% 31.5%, 0 31.5%); }
  .ms .psb-r b { position: absolute; left: 38%; width: 40%; top: 0; height: 31.5%; display: grid; place-items: center; font-weight: 900; font-size: calc(var(--u) * 2.3); color: var(--ct, #111); }
  .ms .psb-tg { display: inline-flex; gap: .25em; margin-left: .45em; vertical-align: .15em; font-size: .5em; font-style: normal; }
  .ms .psb-tg > span { display: inline-grid; place-items: center; min-height: 1.6em; padding: 0 .55em; transform: skewX(-20deg); background: rgba(10,10,10,.9); color: #fff; font-weight: 700; letter-spacing: .06em; }
  .ms .psb-tg > span.capt { background: #fff; color: #0b0b0b; font-weight: 800; }
  .ms .psb-tg svg { width: 1.2em; height: 1.2em; transform: skewX(20deg); color: var(--ms-accent); }
  .ms a.psb:hover .psb-ph { transform: scale(1.04); transform-origin: bottom center; transition: transform .3s; }
  /* phones (1.20.8): a taller bar, the stats in two rows of five inside it, the number before the name */
  @container (max-width: 640px) {
    .ms .psb-in { --u: 1.6cqw; height: calc(var(--u) * 17.5); }
    .ms .psb-band { left: calc(var(--u) * 15); width: calc(var(--u) * 47.5); height: calc(var(--u) * 14.2); clip-path: polygon(10.9% 0, 100% 0, 91% 100%, 0 100%); }
    .ms .psb-l { width: calc(var(--u) * 20); height: calc(var(--u) * 14.2); clip-path: polygon(25.8% 0, 100% 0, 74.2% 100%, 0 100%); }
    .ms .psb-ph { left: calc(var(--u) * 3.2); width: calc(var(--u) * 13.6); height: calc(var(--u) * 17.5); }
    .ms .psb-ph.logo { width: calc(var(--u) * 11); height: calc(var(--u) * 10); left: calc(var(--u) * 4.4); bottom: calc(var(--u) * 2); }
    .ms .psb-nm { left: calc(var(--u) * 21); right: auto; width: calc(var(--u) * 38); top: calc(var(--u) * 4.1); font-size: calc(var(--u) * 2.5); }
    .ms .psb-st { left: calc(var(--u) * 20.3); width: calc(var(--u) * 36); top: calc(var(--u) * 7.2); bottom: auto; height: auto; overflow: visible; grid-auto-flow: row; grid-template-columns: repeat(5, 1fr); grid-auto-columns: auto; row-gap: calc(var(--u) * .5); }
    .ms .psb-st span { font-size: calc(var(--u) * 1.55); } .ms .psb-st b { font-size: calc(var(--u) * 2.2); letter-spacing: -.01em; }   /* every value inside the slanted bar (1.20.9) */
    .ms .psb-r { display: none; }
    .ms .psb-nm .pno { font-weight: 800; font-style: normal; color: #fff; margin-right: .35em; }
    /* five stats or fewer fill one row: a shorter bar with no empty band under them (1.21.8) */
    .ms .psb.one .psb-in { height: calc(var(--u) * 13.6); }
    .ms .psb.one .psb-band, .ms .psb.one .psb-l { height: calc(var(--u) * 10.3); }
    .ms .psb.one .psb-ph { height: calc(var(--u) * 13.6); }
    .ms .psb.one .psb-ph.logo { height: calc(var(--u) * 8); bottom: calc(var(--u) * 1.2); }
    /* no player photo: nothing sticks out above the band, so no room is kept for it (1.21.8) */
    .ms .psb.flat .psb-in { height: calc(var(--u) * 14.2); } .ms .psb.flat.one .psb-in { height: calc(var(--u) * 10.3); }
    .ms .psb.flat .psb-nm { top: calc(var(--u) * .8); } .ms .psb.flat .psb-st { top: calc(var(--u) * 3.9); }
  }
  .ms .psb-nm .pno { display: none; }
  @container (max-width: 640px) { .ms .psb-nm .pno { display: inline; } }
  /* an athletics meeting (1.34.0): the schedule, an event opens to its heats with the live start list and results */
  .ms .mt-ev { border-bottom: 1px solid var(--ms-line); }
  .ms .mt-row { display: grid; grid-template-columns: 34px 52px minmax(0, 1fr) auto; gap: 10px; align-items: center; width: 100%; padding: 10px 6px; background: none; border: 0; border-radius: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .ms .mt-row:hover { background: rgba(255,255,255,.03); }
  .ms .mt-row .no { color: var(--ms-dim); font-variant-numeric: tabular-nums; text-align: right; }
  .ms .mt-row .tm { color: var(--ms-dim); font-variant-numeric: tabular-nums; font-size: 13px; }
  .ms .mt-row .nm b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ms .mt-row .nm span { color: var(--ms-dim); font-size: 12.5px; }
  .ms .mt-row .st { font-size: 11.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--ms-dim); white-space: nowrap; }
  .ms .mt-row .st.lv { color: var(--ms-live); } .ms .mt-row .st.done { color: var(--ms-accent); }
  .ms .mt-row .chev { display: inline-block; margin-left: 8px; transition: transform .2s; color: var(--ms-dim); }
  .ms .mt-ev.open .mt-row .chev { transform: rotate(90deg); }
  .ms .mt-ev.is-live .mt-row .no { color: var(--ms-live); font-weight: 700; }
  .ms .mt-row:focus-visible { outline: 2px solid var(--ms-accent); outline-offset: -2px; }
  .ms .mt-heats { display: grid; gap: 12px; padding: 4px 0 14px 44px; }
  .ms .mt-heat { background: var(--ms-panel); border: 1px solid var(--ms-line); border-radius: 8px; padding: 10px 12px; overflow-x: auto; }
  .ms .mt-heat.on { border-color: var(--ms-live); }
  .ms .mt-heat h4 { margin: 0 0 6px; display: flex; gap: 10px; align-items: baseline; font-size: 14px; }
  .ms .mt-heat h4 small { color: var(--ms-dim); font-weight: 600; font-size: 12px; }
  .ms .mt-heat h4 .lv { color: var(--ms-live); font-size: 11.5px; letter-spacing: .06em; }
  .ms .mt-heat td.res { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .ms .mt-heat td.res small { color: var(--ms-accent); font-weight: 700; margin-left: 6px; }
  .ms .mt-heat .att { color: var(--ms-dim); font-size: 12.5px; white-space: nowrap; }
  @media (max-width: 640px) { .ms .mt-heats { padding-left: 0; } .ms .mt-row { grid-template-columns: 26px 44px minmax(0, 1fr) auto; gap: 8px; } }
`;
  if (!document.getElementById('ms-css')) { const s = document.createElement('style'); s.id = 'ms-css'; s.textContent = CSS; document.head.append(s); }

  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  };
  const img = (id) => (!id ? '' : /^https?:|^\//.test(id) ? id : '/media/' + id);
  const fmt = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const num = (x) => { const n = parseFloat(String(x).replace('%', '')); return Number.isFinite(n) ? n : 0; };


  const ROLE_SVG = {
    bat: '<path d="M14.5 3.5l6 6-9 9a2.1 2.1 0 0 1-3 0l-3-3a2.1 2.1 0 0 1 0-3z"/><path d="M5.5 15.5l-3 3 3 3 3-3"/>',
    ball: '<circle cx="12" cy="12" r="8.5"/><path d="M7.5 5.2c2.6 3.4 2.6 10.2 0 13.6M16.5 5.2c-2.6 3.4-2.6 10.2 0 13.6"/>',
    gloves: '<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 10.5V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12.5V9a1.5 1.5 0 0 1 3 0v6a6.5 6.5 0 0 1-6.5 6.5H12A6 6 0 0 1 6 15.5v-2a1.5 1.5 0 0 1 1-1.5"/>',
    allround: '<path d="M12.5 3.5l5 5-7.5 7.5a1.8 1.8 0 0 1-2.5 0l-2.5-2.5a1.8 1.8 0 0 1 0-2.5z"/><path d="M5 13l-2.5 2.5 2 2 2.5-2.5"/><circle cx="17.5" cy="17.5" r="3.5"/>' };
  ROLE_SVG.plane = '<path d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V8.5l-8 5v2l8-2.5V18l-2.5 1.8V21L11.5 20l4 1v-1.2L13 18v-5z"/>';
  // tags with icons, like the player cards (1.20.9): the role as an icon, C for the captain, the player's own tags (Overseas: a plane)
  const roleKind = (pos) => { const x = String(pos || '').toLowerCase(); return /keep|\bwk\b/.test(x) ? 'gloves' : /all.?round/.test(x) ? 'allround' : /bowl/.test(x) ? 'ball' : /bat/.test(x) ? 'bat' : ''; };
  const icoTag = (kind, label) => { const t = el('span', { class: 'ico', title: label, 'aria-label': label }); t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ROLE_SVG[kind]}</svg>`; return t; };
  function tagsOf(p) {
    const k = roleKind(p.position), out = [];
    if (k && ROLE_SVG[k]) out.push(icoTag(k, p.position)); else if (p.position) out.push(el('span', {}, String(p.position).toUpperCase()));
    if (p.captain) out.push(el('span', { class: 'capt', title: 'Captain' }, 'C'));
    for (const x of (p.tags || []).filter((y) => !/^captain$/i.test(y)).slice(0, 4)) out.push(/^(overseas|international)$/i.test(x) && ROLE_SVG.plane ? icoTag('plane', x) : el('span', {}, String(x).toUpperCase()));
    return out;
  }
  // one player as a stats bar (1.20.6). p: { id, first, last, name, image, number }, t: { color, logo }, stats: [[label, value]]
  const lumOf = (h) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(h || '')); if (!m) return 0; const f = (x) => { x = parseInt(x, 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[1]) + 0.7152 * f(m[2]) + 0.0722 * f(m[3]); };
  const safe = (c, d) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : d);
  function statBar(p, t, stats, { link, note, tags } = {}) {
    const col = safe(t.color, '#3a3a3a');
    let first = String(p.first || '').trim(), last = String(p.last || '').trim();
    if (!last) { const w = String(p.name || '').trim().split(/\s+/); last = w.pop() || ''; first = first || w.join(' '); }
    return el(link ? 'a' : 'div', { class: 'psb' + (stats.length <= 5 ? ' one' : '') + (p.image ? '' : ' flat'), href: link || null, title: [first, last].filter(Boolean).join(' ') },
      el('div', { class: 'psb-in', style: `--c:${col};--ct:${lumOf(col) > 0.4 ? '#111' : '#fff'}` },
        el('div', { class: 'psb-band' }),
        el('div', { class: 'psb-l' }, t.logo ? el('img', { src: img(t.logo), alt: '' }) : null),
        p.image ? el('img', { class: 'psb-ph', src: img(p.image), alt: '', loading: 'lazy' }) : t.logo ? el('img', { class: 'psb-ph logo', src: img(t.logo), alt: '' }) : null,
        el('div', { class: 'psb-nm' }, p.number ? el('span', { class: 'pno' }, '#' + p.number) : null, first ? el('i', {}, first.toUpperCase() + ' ') : null, el('b', {}, last.toUpperCase()), tags && tags.length ? el('span', { class: 'psb-tg' }, tags) : null, note ? el('small', {}, note) : null),
        el('div', { class: 'psb-st' }, stats.slice(0, 10).map(([k, v]) => el('div', {}, el('span', {}, String(k).toUpperCase()), el('b', {}, String(v))))),
        el('div', { class: 'psb-r' + (p.number ? ' num' : '') }, p.number ? el('b', {}, '#' + p.number) : null)));
  }
  function mount(box, id, opts = {}) {
    let data = null, tab = '', timer = null, ticker = null, stopped = false, wasLive = false;
    const root = el('div', { class: 'ms' + (opts.compact ? ' compact' : '') });
    box.replaceChildren(root);
    // team colours, unless both teams share one (or have none): then two that tell them apart
    const colour = (k) => {
      const a = String((data.teams[0] || {}).color || '').toLowerCase(), b = String((data.teams[1] || {}).color || '').toLowerCase();
      if (!a || !b || a === b) return k === 'A' ? '#00a3ff' : '#ff8a00';
      return k === 'A' ? a : b;
    };

    function board() {
      const live = data.status === 'Live', [a, b] = [data.teams[0] || { name: 'Home' }, data.teams[1] || { name: 'Away' }];
      const team = (t, side) => el('div', { class: 'team ' + side }, side === 'b' ? el('span', {}, t.name) : null, t.logo ? el('img', { src: img(t.logo), alt: '' }) : el('span', { class: 'ph', style: { background: t.color || '#555' } }), side === 'a' ? el('span', {}, t.name) : null);
      const sc = data.score ? (data.kind === 'cricket' ? el('div', { class: 'sc ck' }, el('span', {}, data.score[0] || '-'), el('span', {}, data.score[1] || '-')) : el('div', { class: 'sc' }, `${data.score[0]} – ${data.score[1]}`)) : el('div', { class: 'sc', style: { fontSize: '20px' } }, data.time || 'v');
      const clock = data.clock && live ? el('span', { class: 'clock', 'data-clock': '' }, fmt(data.clock.ms)) : null;
      return el('div', { class: 'board' },
        el('div', { class: 'meta' }, el('span', {}, [data.competition, data.venue].filter(Boolean).join(' · ') || data.sport), live ? el('span', { class: 'live' }, '● LIVE') : el('span', {}, data.status === 'Completed' ? 'Full time' : [data.date, data.time].filter(Boolean).join(' '))),
        el('div', { class: 'teams' }, team(a, 'a'), sc, team(b, 'b')),
        el('div', { class: 'under' }, [clock, clock && (data.period || data.statusText) ? ' · ' : '', data.period || '', data.period && data.statusText && data.statusText !== data.period ? ' · ' : '', data.statusText && data.statusText !== data.period ? data.statusText : '']));
    }

    // ---- timed sports
    function timeline() {
      const list = data.timeline || [];
      if (!list.length) return el('div', { class: 'empty' }, data.status === 'Upcoming' ? 'The match has not started yet.' : 'Nothing has happened yet.');
      return el('div', { class: 'tl' }, list.map((e) => {
        const side = e.team === 'B' ? 'B' : e.team === 'A' ? 'A' : '';
        const dot = side ? el('span', { class: 'dot', style: { background: colour(side) } }) : null;
        const rp = e.replay ? el('a', { class: 'replay', href: e.replay, title: 'Watch this moment' }, '▶') : null;
        return el('div', { class: 'ev ' + side + (side ? '' : ' status') }, el('span', { class: 't' }, e.ct || ''), el('span', { class: 'x' }, side === 'B' ? [rp, e.text, dot] : [dot, e.text, rp]));
      }));
    }
    function teamStats() {
      const some = (x) => /[1-9]/.test(String(x === undefined || x === null ? '' : x));
      const rows = (data.teamStats || []).filter((s) => some(s.a) || some(s.b));        // nothing counted yet: left out
      const leaders = data.leaders || [];
      if (!rows.length && !leaders.length) return el('div', { class: 'empty' }, 'No team statistics yet.');
      return el('div', {},
        el('div', { class: 'bars' }, rows.map((s) => {
          const a = num(s.a), b = num(s.b), tot = a + b;
          return el('div', { class: 'tsb' }, el('div', { class: 'l' }, s.label), el('span', { class: 'v' }, String(s.a)),
            el('div', { class: 'track' }, el('i', { style: { width: (tot ? (a / tot) * 100 : 50) + '%', background: colour('A') } }), el('i', { style: { width: (tot ? (b / tot) * 100 : 50) + '%', background: colour('B') } })),
            el('span', { class: 'v b' }, String(s.b)));
        })),
        leaders.length ? [el('h4', {}, 'Leaders'), el('table', {}, el('tbody', {}, leaders.map((l) => el('tr', {}, el('td', {}, l.label), el('td', {}, el('span', { class: 'dot', style: { background: colour(l.team), display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', marginRight: '6px' } }), l.name), el('td', { class: 'n' }, l.value)))))] : null);
    }
    // who a player is (picture, first name / surname, number) from the squads the match centre sends (1.20.6)
    const who = (id) => { for (const t of data.squads || []) { const p = (t.players || []).find((x) => x.id === id); if (p) return { p, t }; } return null; };
    const teamOf = (k) => { const i = k === 'B' ? 1 : 0, t = (data.teams || [])[i] || {}, s = (data.squads || []).find((x) => x.id && x.id === t.id); return { color: (s && s.color) || t.color, logo: t.logo || (s && s.logo) }; };
    const bar = (x, k, stats, note) => { const w = x.id ? who(x.id) : null, t = w ? w.t : teamOf(k);
      return statBar({ ...(w ? w.p : {}), name: x.name, number: (w && w.p.number) || x.number || '' }, t, stats, { link: data.players_public && x.id ? '/player/' + encodeURIComponent(x.id) : '', note, tags: tagsOf({ ...(w ? w.p : {}), position: (w && w.p.position) || x.position || '' }) }); };
    function players() {
      const side = (k, t) => {
        const list = (data.players && data.players[k]) || [];
        if (!list.length) return el('div', {}, el('h4', {}, t.name), el('div', { class: 'empty' }, 'No line-up.'));
        const starters = list.filter((p) => p.lineup !== 'bench'), bench = list.filter((p) => p.lineup === 'bench');
        const row = (p) => bar(p, k, p.stats.length ? p.stats : [], '');
        return el('div', {}, el('h4', {}, t.name), el('div', { class: 'psbs' }, starters.map(row)), bench.length ? [el('h4', {}, 'Replacements'), el('div', { class: 'psbs' }, bench.map(row))] : null);
      };
      return el('div', {}, side('A', data.teams[0] || { name: 'Home' }), side('B', data.teams[1] || { name: 'Away' }));
    }

    // before play (and as a tab after): both squads as stats bars with their career numbers (1.20.7)
    function squads() {
      const list = data.squads || [];
      if (!list.length) return el('div', { class: 'empty' }, 'No squads yet.');
      // 1.20.19: the two squads side by side on a computer
      return el('div', { class: 'sq2' }, list.map((t) => el('div', { class: 'sq2c' }, el('h4', {}, t.name),
        el('div', { class: 'psbs' }, t.players.map((p) => statBar(p, t, p.career || [], { link: data.players_public ? '/player/' + encodeURIComponent(p.id) : '', tags: tagsOf(p), note: p.careerComp && (p.career || []).length ? p.careerComp.toUpperCase() + ' CAREER' : '' }))))));
    }

    // ---- cricket
    function scorecard() {
      const inns = data.innings || [];
      if (!inns.length) return el('div', { class: 'empty' }, 'The match has not started yet.');
      return el('div', {}, inns.slice().reverse().map((i) => el('div', { class: 'inn' },
        el('div', { class: 'hd' }, el('span', {}, i.title), el('span', {}, `${i.score} (${i.overs} ov)`)),
        i.target && !i.complete ? el('div', { class: 'small' }, `Target ${i.target}${i.runsNeeded !== null && i.runsNeeded !== undefined ? ` · need ${i.runsNeeded}` : ''}${i.requiredRate ? ` · RRR ${i.requiredRate}` : ''} · RR ${i.runRate}`) : null,
        i.thisOver && i.thisOver.length && !i.complete ? el('div', { class: 'small' }, 'This over: ', i.thisOver.map((b) => el('span', { class: 'ball' }, b))) : null,
        el('h4', {}, 'Batting'),
        el('div', { class: 'psbs' }, i.batting.map((b) => bar(b, i.team, [['R', b.runs + (b.batting ? '*' : '')], ['B', b.balls], ['4s', b.fours], ['6s', b.sixes], ['SR', b.sr]], b.batting ? (b.onStrike ? 'ON STRIKE' : 'NOT OUT') : b.howOut))),
        i.extras ? el('div', { class: 'small', style: { margin: '6px 0' } }, `Extras ${i.extras.total}${i.extras.detail ? ' (' + i.extras.detail + ')' : ''}`) : null,
        i.yetToBat.length ? el('div', { class: 'small', style: { margin: '6px 0' } }, 'Yet to bat: ' + i.yetToBat.join(', ')) : null,
        i.fow.length ? el('div', { class: 'small', style: { margin: '6px 0' } }, 'Fall of wickets: ' + i.fow.map((w) => `${w.score}-${w.wicket} (${w.name}, ${w.over})`).join(', ')) : null,
        i.bowling.length ? [el('h4', {}, 'Bowling'), el('div', { class: 'psbs' }, i.bowling.map((b) => bar(b, i.team === 'A' ? 'B' : 'A', [['O', b.overs], ['M', b.maidens], ['R', b.runs], ['W', b.wickets], ['ECON', b.econ]], b.current ? 'BOWLING' : '')))] : null)));
    }
    // ---- while the match is live (1.20.18): what matters now, first under the picture
    function liveNow() {
      if (data.kind === 'cricket') {
        const inns = data.innings || [];
        const i = inns.slice().reverse().find((x) => !x.complete) || inns[inns.length - 1];
        if (!i) return el('div', { class: 'empty' }, 'The match has not started yet.');
        const bowlK = i.team === 'A' ? 'B' : 'A';
        const bat = (b) => bar(b, i.team, [['R', b.runs + (b.batting ? '*' : '')], ['B', b.balls], ['4s', b.fours], ['6s', b.sixes], ['SR', b.sr]], b.batting ? (b.onStrike ? 'ON STRIKE' : 'NOT OUT') : b.howOut);
        const bowl = (b) => bar(b, bowlK, [['O', b.overs], ['M', b.maidens], ['R', b.runs], ['W', b.wickets], ['ECON', b.econ]], b.current ? 'BOWLING' : '');
        const crease = i.batting.filter((b) => b.batting).sort((x, y) => (y.onStrike ? 1 : 0) - (x.onStrike ? 1 : 0));
        const now = i.bowling.filter((b) => b.current);
        const facts = [`RR ${i.runRate}`, i.target ? `Target ${i.target}` : '', i.runsNeeded !== null && i.runsNeeded !== undefined && i.target ? `Need ${i.runsNeeded}` : '', i.requiredRate && i.target ? `RRR ${i.requiredRate}` : '', i.partnership ? `Partnership ${i.partnership.runs} (${i.partnership.balls})` : ''].filter(Boolean);
        return el('div', { class: 'inn lv' },
          el('div', { class: 'hd' }, el('span', {}, i.title), el('span', {}, `${i.score} (${i.overs} ov)`)),
          el('div', { class: 'small' }, facts.join(' · ')),
          i.thisOver && i.thisOver.length && !i.complete ? el('div', { class: 'small' }, 'This over: ', i.thisOver.map((b) => el('span', { class: 'ball' }, b))) : null,
          crease.length ? [el('h4', {}, 'At the crease'), el('div', { class: 'psbs' }, crease.map(bat))] : null,
          now.length ? [el('h4', {}, 'Bowler'), el('div', { class: 'psbs' }, now.map(bowl))] : null,
          el('h4', {}, 'Batting card'), el('div', { class: 'psbs' }, i.batting.map(bat)),
          i.extras ? el('div', { class: 'small', style: { margin: '6px 0' } }, `Extras ${i.extras.total}${i.extras.detail ? ' (' + i.extras.detail + ')' : ''}`) : null,
          i.yetToBat.length ? el('div', { class: 'small', style: { margin: '6px 0' } }, 'Yet to bat: ' + i.yetToBat.join(', ')) : null,
          i.fow.length ? el('div', { class: 'small', style: { margin: '6px 0' } }, 'Fall of wickets: ' + i.fow.map((w) => `${w.score}-${w.wicket} (${w.name}, ${w.over})`).join(', ')) : null,
          i.bowling.length ? [el('h4', {}, 'Bowling card'), el('div', { class: 'psbs' }, i.bowling.map(bowl))] : null);
      }
      // other sports: the team numbers the scorer keeps (possession, passes, kicks …) and the latest moments
      const recent = (data.timeline || []).slice(0, 5);
      const tm = (k) => { const t = (data.teams || [])[k === 'A' ? 0 : 1] || {}; return el('div', { class: 'lvt ' + k }, t.logo ? el('img', { src: img(t.logo), alt: '' }) : null, el('b', { style: { color: colour(k) } }, t.name || (k === 'A' ? 'Home' : 'Away')), data.score ? el('span', {}, String(data.score[k === 'A' ? 0 : 1])) : null); };
      return el('div', { class: 'lv' }, el('div', { class: 'lvh' }, tm('A'), data.clock ? el('span', { class: 'clock', 'data-clock': '' }, fmt(data.clock.ms)) : el('span', {}, data.period || ''), tm('B')), el('h4', {}, 'Match stats'), teamStats(),
        recent.length ? [el('h4', {}, 'Latest'), el('div', { class: 'tl' }, recent.map((e) => { const side = e.team === 'B' ? 'B' : e.team === 'A' ? 'A' : ''; const dot = side ? el('span', { class: 'dot', style: { background: colour(side) } }) : null; return el('div', { class: 'ev ' + side + (side ? '' : ' status') }, el('span', { class: 't' }, e.ct || ''), el('span', { class: 'x' }, side === 'B' ? [e.text, dot] : [dot, e.text])); }))] : null);
    }
    // ---- cricket charts (1.21.8): the worm, the Manhattan, partnerships and the innings in numbers
    const SVG = (w, hgt, inner) => { const d = document.createElement('div'); d.className = 'chart'; d.innerHTML = `<svg viewBox="0 0 ${w} ${hgt}" width="100%" preserveAspectRatio="xMidYMid meet" role="img">${inner}</svg>`; return d; };
    const esc2 = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function charts() {
      const inns = (data.innings || []).filter((i) => (i.perOver || []).length);
      if (!inns.length) return el('div', { class: 'empty' }, 'The charts start with the first over.');
      const col = (i) => colour(i.team), name = (i) => i.title.replace(/ – innings \d+$/, '');
      const maxOv = Math.max(...inns.map((i) => i.perOver.length), 1);
      const W = 900, H = 340, L = 46, B = 34, T = 14, R = 14, pw = W - L - R, ph = H - T - B;
      const grid = (max, step) => { let g = ''; for (let v = 0; v <= max; v += step) { const y = T + ph - (v / max) * ph; g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 8}" y="${y + 5}" class="ax" text-anchor="end">${v}</text>`; } return g; };
      const xAxis = (n, xOf) => { let g = ''; const every = n > 30 ? 10 : n > 12 ? 5 : n > 6 ? 2 : 1; for (let o = every; o <= n; o += every) g += `<text x="${xOf(o)}" y="${H - 10}" class="ax" text-anchor="middle">${o}</text>`; return g + `<text x="${W - R}" y="${H - 10}" class="ax" text-anchor="end"></text>`; };
      const legend = el('div', { class: 'legend' }, inns.map((i) => el('span', {}, el('i', { style: { background: col(i) } }), name(i) + ' ' + i.score + ' (' + i.overs + ')')));
      // worm: runs so far after each over, a dot for every wicket
      const maxR = Math.max(...inns.map((i) => i.perOver[i.perOver.length - 1].total), 10);
      const stepR = maxR > 200 ? 50 : maxR > 80 ? 25 : 10, topR = Math.ceil(maxR / stepR) * stepR;
      const xw = (o) => L + (o / maxOv) * pw, yw = (v) => T + ph - (v / topR) * ph;
      let worm = grid(topR, stepR) + xAxis(maxOv, xw);
      for (const i of inns) {
        const pts = [[0, 0]].concat(i.perOver.map((o) => [o.over, o.total]));
        worm += `<polyline points="${pts.map(([o, v]) => xw(o).toFixed(1) + ',' + yw(v).toFixed(1)).join(' ')}" fill="none" stroke="${esc2(col(i))}" stroke-width="3.5" stroke-linejoin="round"/>`;
        for (const o of i.perOver) for (let k = 0; k < o.wickets; k++) worm += `<circle cx="${xw(o.over)}" cy="${yw(o.total) - k * 12}" r="6" fill="${esc2(col(i))}" stroke="#fff" stroke-width="2"><title>${o.wickets} wicket${o.wickets === 1 ? '' : 's'} in over ${o.over}</title></circle>`;
      }
      // Manhattan: runs in each over side by side, wickets as dots on top
      const maxO = Math.max(...inns.flatMap((i) => i.perOver.map((o) => o.runs)), 6), stepO = maxO > 20 ? 5 : 2, topO = Math.ceil(maxO / stepO) * stepO;
      const slot = pw / maxOv, bw = Math.max(2, (slot * .8) / inns.length), ym = (v) => T + ph - (v / topO) * ph;
      let man = grid(topO, stepO) + xAxis(maxOv, (o) => L + (o - .5) * slot);
      inns.forEach((i, n) => {
        for (const o of i.perOver) {
          const x = L + (o.over - 1) * slot + slot * .1 + n * bw, y = ym(o.runs);
          man += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${(T + ph - y).toFixed(1)}" fill="${esc2(col(i))}"><title>Over ${o.over}: ${o.runs} run${o.runs === 1 ? '' : 's'}${o.wickets ? ', ' + o.wickets + ' wkt' : ''}${o.bowler ? ' (' + esc2(o.bowler) + ')' : ''}</title></rect>`;
          for (let k = 0; k < o.wickets; k++) man += `<circle cx="${(x + bw / 2 - .5).toFixed(1)}" cy="${(y - 8 - k * 12).toFixed(1)}" r="5" fill="#ff4d4d" stroke="#fff" stroke-width="1.5"/>`;
        }
      });
      // the innings in numbers, and its partnerships
      const nums = inns.map((i) => el('div', { class: 'innum' }, el('div', { class: 'hd' }, el('span', {}, el('i', { class: 'sw', style: { background: col(i) } }), name(i)), el('span', {}, i.score + ' (' + i.overs + ' ov)')),
        el('div', { class: 'tiles' }, [['RUN RATE', i.runRate], ['FOURS', i.fours], ['SIXES', i.sixes], ['DOTS', i.dots], ['EXTRAS', i.extras ? i.extras.total : 0],
          ['BEST OVER', (() => { const b = i.perOver.slice().sort((x, y) => y.runs - x.runs)[0]; return b ? `${b.runs} (ov ${b.over})` : '–'; })()]].map(([k, v]) => el('div', {}, el('span', {}, k), el('b', {}, String(v == null ? '–' : v))))),
        (i.partnerships || []).length ? el('div', { class: 'parts' }, el('h4', {}, 'Partnerships'), i.partnerships.map((p) => {
          const max = Math.max(...i.partnerships.map((x) => x.runs), 1);
          return el('div', { class: 'pt' + (p.current ? ' cur' : '') }, el('span', { class: 'w' }, ordinal(p.wicket)), el('span', { class: 'who' }, `${p.a} ${p.aRuns} · ${p.b} ${p.bRuns}`),
            el('div', { class: 'pbar' }, el('i', { style: { width: ((p.runs / max) * 100).toFixed(1) + '%', background: col(i) } })), el('b', { style: { textAlign: 'right' } }, `${p.runs}${p.current ? '*' : ''} (${p.balls})`));
        })) : null));
      return el('div', { class: 'charts' }, legend, el('h4', {}, 'Worm – runs after each over'), SVG(W, H, worm), el('h4', {}, 'Manhattan – runs in each over'), SVG(W, H, man), nums);
    }
    const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
    function info() {
      const rows = [['Competition', data.competition], ['Venue', data.venue], ['Date', [data.date, data.time].filter(Boolean).join(' ')], ['Commentators', (data.commentators || []).join(', ')], ...(data.officials || []).map((o) => { const i = o.indexOf(':'); return i > 0 ? [o.slice(0, i), o.slice(i + 1).trim()] : ['Official', o]; })].filter((r) => r[1]);
      return rows.length ? el('table', {}, el('tbody', {}, rows.map(([k, v]) => el('tr', {}, el('td', { class: 'small', style: { width: '36%' } }, k), el('td', {}, v))))) : el('div', { class: 'empty' }, 'No details.');
    }

    // an athletics meeting: the schedule; a click opens an event's heats (kept open while the live data comes in)
    const opened = new Set();
    function meet() {
      const M = data.meet, evs = M.events || [];
      if (!evs.length) return el('div', { class: 'empty' }, 'The schedule of the meeting is not out yet.');
      const stCls = (x) => (x === 'Currently live' ? 'lv' : x === 'Finished' ? 'done' : '');
      const stTxt = (x) => (x === 'Currently live' ? '● Live' : x === 'Finished' ? 'Results' : 'Upcoming');
      const heat = (h, field) => el('div', { class: 'mt-heat' + (h.live ? ' on' : '') },
        el('h4', {}, el('span', {}, h.label || 'Final'), h.wind ? el('small', {}, 'Wind ' + h.wind) : null, h.live ? el('span', { class: 'lv' }, '● LIVE') : h.complete ? el('small', {}, 'Final results') : h.hasResults ? el('small', {}, 'Results so far') : el('small', {}, 'Start list')),
        h.rows.length ? el('table', {}, el('thead', {}, el('tr', {}, el('th', { class: 'n' }, h.hasResults ? 'Pos' : ''), el('th', { class: 'n' }, field ? 'Order' : 'Lane'), el('th', {}, 'Athlete'), el('th', {}, 'Team'), el('th', {}, h.hasResults ? 'Result' : 'PB / SB'), field && h.hasResults ? el('th', {}, 'Attempts') : null)),
          el('tbody', {}, h.rows.map((r) => el('tr', {}, el('td', { class: 'n' }, r.rank || ''), el('td', { class: 'n' }, r.lane || ''), el('td', {}, el('b', {}, r.name)), el('td', { class: 'small' }, r.team || ''),
            el('td', { class: 'res' }, h.hasResults ? [r.result || '', r.note ? el('small', {}, r.note) : null] : [r.pb, r.sb].filter(Boolean).join(' / ')),
            field && h.hasResults ? el('td', { class: 'att' }, (r.attempts || []).join('  ')) : null)))) : el('div', { class: 'empty' }, 'No athletes yet.'));
      return el('div', { class: 'mt' }, evs.map((x) => {
        const open = opened.has(x.id);
        return el('div', { class: 'mt-ev' + (open ? ' open' : '') + (x.status === 'Currently live' ? ' is-live' : '') },
          el('div', { class: 'mt-row', role: 'button', tabindex: '0', 'aria-expanded': open ? 'true' : 'false', onclick: () => { if (opened.has(x.id)) opened.delete(x.id); else opened.add(x.id); paint(); }, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } } },
            el('span', { class: 'no' }, x.num || ''), el('span', { class: 'tm' }, x.time || ''),
            el('span', { class: 'nm' }, el('b', {}, x.name || 'Event'), el('span', {}, [x.area, x.heats.length > 1 ? x.heats.length + ' heats' : '', x.athletes ? x.athletes + ' athletes' : ''].filter(Boolean).join(' · '))),
            el('span', { class: 'st ' + stCls(x.status) }, stTxt(x.status), el('span', { class: 'chev' }, '›'))),
          open ? el('div', { class: 'mt-heats' }, x.heats.map((h) => heat(h, x.kind === 'field'))) : null);
      }));
    }
    function paint() {
      if (!data) return;
      if (data.meet) { root.replaceChildren(el('div', { class: 'tabs', role: 'tablist' }, el('button', { class: 'on', role: 'tab' }, 'Schedule')), meet()); return; }
      const sq = (data.squads || []).length ? [['squads', 'Squads']] : [];
      const started = data.kind === 'cricket' ? (data.innings || []).length > 0 : !!(data.timeline || data.teamStats);
      const live = data.status === 'Live' && started;
      const tabs = data.kind === 'cricket' && started ? [...(live ? [['live', 'Live']] : []), ['card', 'Scorecard'], ['charts', 'Worm & Manhattan'], ...sq, ['info', 'Match info']]
        : started ? [...(live ? [['live', 'Live']] : []), ['tl', 'Match'], ...(live ? [] : [['stats', 'Team stats']]), ['players', 'Players'], ...sq, ['info', 'Match info']] : [...sq, ['info', 'Match info']];
      // the match goes live: its live numbers come up first (1.20.18)
      if (live && !wasLive) tab = 'live';
      wasLive = live;
      if (!tabs.some((t) => t[0] === tab)) tab = tabs[0][0];
      const body = tab === 'live' ? liveNow() : tab === 'charts' ? charts() : tab === 'squads' ? squads() : tab === 'card' ? scorecard() : tab === 'tl' ? timeline() : tab === 'stats' ? teamStats() : tab === 'players' ? players() : info();
      root.replaceChildren(opts.noBoard ? null : board(), opts.noTabs ? null : el('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, l]) => el('button', { class: k === tab ? 'on' : '', role: 'tab', onclick: () => { tab = k; paint(); } }, l))), body);
    }
    // the game clock runs on between updates
    function tick() {
      if (!data || !data.clock || !data.clock.running) return;
      const c = root.querySelector('[data-clock]'); if (!c) return;
      const since = Date.now() - data.clock.seen;
      c.textContent = fmt(data.clock.ms + data.clock.dir * since);
    }
    async function load() {
      if (stopped) return;
      try {
        const r = await fetch('/api/public/match/' + encodeURIComponent(id), { credentials: 'same-origin' });
        if (r.status === 404) { root.replaceChildren(); if (opts.onMissing) opts.onMissing(); return; }
        if (r.ok) { data = await r.json(); if (data.clock) data.clock.seen = Date.now(); paint(); if (opts.onData) opts.onData(data); }
      } catch { /* try again on the next round */ }
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(load, data && (data.status === 'Live' || (data.meet && data.meet.live)) ? 5000 : 60000);
    }
    load();
    ticker = setInterval(tick, 1000);
    return { stop() { stopped = true; clearTimeout(timer); clearInterval(ticker); }, reload: load };
  }
  window.MatchStats = { mount };
})();
