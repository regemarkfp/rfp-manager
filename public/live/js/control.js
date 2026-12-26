/* CricketCG – Graphics control surface */
(function () {
  'use strict';
  const { $, $$, esc, h } = CG;

  let page = CG.store.get('ctlPage', 'main');
  let sel = null;            // { id, params, overrides }
  let data = null;           // last computed data for the selection
  let dataSeq = 0;
  let viewInnings = null;    // innings shown on Batting/Bowling tabs
  let viewTeam = 'A';
  let frame = null, frameTemplate = null, frameReady = false, framePlayed = false;

  const def = id => CG.catalog.find(g => g.id === id);
  let fixtureList = null, fixtureAt = 0;
  CG.on('rfpFixtures', list => { const first = !fixtureList; fixtureList = list; if (first && page === 'production') renderCenter(); });
  let venueList = null, venueAt = 0;
  CG.on('rfpVenues', list => { const first = !venueList; venueList = list; if (first && page === 'production') renderCenter(); });
  const st = () => CG.state;

  // ================================================================ text formatting (1.27.0): Ctrl+B / Ctrl+I / Ctrl+U in a text field
  // wrap the selected text in <b> / <i> / <u> (again: takes them off). Templates show these tags as bold / italic / underline.
  const RICH_TAGS = /&lt;(\/?)(b|strong|i|em|u|s|sup|sub)&gt;|&lt;br\s*\/?&gt;/gi;
  // 1.28.0: <color=#hex>…</color> and <size=150>…</size> (per cent) as well
  const richHtml = t => esc(t == null ? '' : t).replace(RICH_TAGS, (m, c, n) => n ? `<${c}${n.toLowerCase()}>` : '<br>')   // only these exact tags come back
    .replace(/&lt;color=(#[0-9a-f]{3}|#[0-9a-f]{6}|#[0-9a-f]{8})&gt;/gi, '<span style="color:$1">').replace(/&lt;size=(\d{2,3})&gt;/gi, (m, n) => `<span style="font-size:${Math.max(20, Math.min(400, +n))}%">`).replace(/&lt;case=(upper|lower|title|none)&gt;/gi, (m, n) => `<span style="text-transform:${{ upper: 'uppercase', lower: 'lowercase', title: 'capitalize', none: 'none' }[n.toLowerCase()]}">`).replace(/&lt;\/(color|size|case)&gt;/gi, '</span>')
    .replace(/&lt;img=([^\s"'&<>]{1,600})&gt;/gi, (m, u) => { u = /^img_[\w-]+$/.test(u) ? '/media/' + u : u; return /^(https?:\/\/|file:\/\/|\/)/i.test(u) ? `<img src="${u}" alt="" style="height:1.1em;width:auto;vertical-align:-0.2em">` : ''; });
  const hasRich = t => /<\/?(b|strong|i|em|u|s|sup|sub|br|color|size|case)(=[#\w.]{1,12})?\s*\/?>|<img=/i.test(String(t || ''));
  function toggleTag(inp, tag, openTag) {
    const v = inp.value, a = inp.selectionStart, b = inp.selectionEnd;
    if (a == null) return false;
    const open = openTag || `<${tag}>`, close = `</${tag}>`;
    let nv, s0, s1;
    const selTxt = v.slice(a, b);
    if (v.slice(Math.max(0, a - open.length), a).toLowerCase() === open && v.slice(b, b + close.length).toLowerCase() === close) {
      nv = v.slice(0, a - open.length) + selTxt + v.slice(b + close.length); s0 = a - open.length; s1 = s0 + selTxt.length;           // <b>|text|</b> → text
    } else if (selTxt.length >= open.length + close.length && selTxt.slice(0, open.length).toLowerCase() === open && selTxt.slice(-close.length).toLowerCase() === close) {
      const inner = selTxt.slice(open.length, -close.length); nv = v.slice(0, a) + inner + v.slice(b); s0 = a; s1 = a + inner.length;  // |<b>text</b>| → text
    } else {
      nv = v.slice(0, a) + open + selTxt + close + v.slice(b); s0 = a + open.length; s1 = s0 + selTxt.length;                        // text → <b>text</b>
    }
    inp.value = nv; inp.setSelectionRange(s0, s1);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const tag = { b: 'b', i: 'i', u: 'u' }[String(e.key).toLowerCase()]; if (!tag) return;
    const inp = e.target;
    if (!inp.matches || !inp.matches('#fields input[type="text"][data-k], #fields textarea[data-k], [data-rich]')) return;
    e.preventDefault(); e.stopPropagation();
    if (!toggleTag(inp, tag)) return;
    // the graphic follows: the preview straight away, and the graphic on air when this one is on air
    if (inp.dataset.k && sel) {
      const on = st() && st().gfx.onAir.some(x => x.graphicId === sel.id && !x.preview);
      if (on) CG.gfx('update', payload(false)).catch(err => CG.toast(err.message, 'err'));
    }
  }, true);

  // ================================================================ navigation (depends on the live event: cricket or another sport)
  const NAV = {
    // 1.21.9 (Ruan's design): the Match page's quick graphics live on Main / Bug, the rest under "All match graphics" there
    cricket: [['main', 'Main / Bug'], ['batting', 'Batting'], ['bowling', 'Bowling'], ['competition', 'Competition'], ['teams', 'Teams'], ['officials', 'Officials'], ['custom', 'Captions'], ['wipes', 'Wipes'], ['weather', 'Weather'], ['production', 'Production']],
    // a production on air as an event (1.40.0): corporate events, conferences, awards …
    event: [['event', 'Event'], ['elook', 'Look & speakers'], ['custom', 'Captions']],
    sport: [['smain', 'Main / Bug'], ['sscores', 'Scores & Stats'], ['steams', 'Teams & Players'], ['sofficials', 'Officials'], ['sath', 'Athletics'], ['custom', 'Captions'], ['wipes', 'Wipes'], ['weather', 'Weather'], ['production', 'Production']],
  };
  let navMode = null;
  let bugDraft = null;      // text typed for the score bar strip, kept while the page redraws (1.21.15)
  const evOn = () => (st() && st().rfp && st().rfp.event) || null;
  const tnOn = () => (st() && st().rfp && st().rfp.tourney) || null;
  const mode = () => (evOn() ? 'event' : CG.isSportMode() ? 'sport' : 'cricket');
  function renderSide() {
    const m = mode();
    const items = NAV[m].filter(([p]) => p !== 'sath' || (CG.sportView() && CG.sportView().kind === 'athletics'));
    if (tnOn()) items.splice(m === 'event' ? 1 : 0, 0, ['tourney', 'Tournament']);   // a tournament on air (1.51.0)
    const key = m + items.length;
    if (navMode !== key) {
      navMode = key;
      $('#side').innerHTML = items.map(([p, l]) => `<button class="tab${p === 'production' || p === 'weather' ? ' sm' : ''}" data-page="${p}" data-hk="tab:${p}">${l}</button>`).join('') +
        '<button class="tab sm" data-page="log" data-hk="tab:log">AMCP Log</button><button class="tab sm" data-page="settings" data-hk="tab:settings">Settings</button>';
      $$('#side .tab').forEach(t => t.onclick = () => { page = t.dataset.page; CG.store.set('ctlPage', page); renderCenter(); });
    }
    if (page === 'match' && m === 'cricket') page = 'main';
    if (!items.some(([p]) => p === page) && page !== 'log' && page !== 'settings') page = items[0][0];
    $$('#side .tab').forEach(t => t.classList.toggle('active', t.dataset.page === page));
  }
  setInterval(() => {
    $$('[data-sclock]').forEach(el => { el.textContent = CG.fmtClock(CG.clockMs(el.dataset.sclock), el.dataset.sclock === 'shot' ? 10 : 0); });
  }, 200);

  CG.on('catalog', () => renderCenter());
  CG.on('state', () => {
    renderHeader();
    renderCenter(true);
    renderOnAir();
    markButtons();
    if (sel) requestData();
  });
  CG.on('log', e => { if (page === 'log') appendLog(e); });
  CG.on('logReset', () => { if (page === 'log') renderCenter(); });

  // weather at the venue (1.25.0): a small tag in the header; the Weather graphics are on the Production tab
  function renderWeather(w) {
    const el = $('#gc-wx'); if (!el) return;
    if (!w || (!w.on && !w.error) || !w.venue) { el.hidden = true; return; }
    el.hidden = false;
    if (!w.on) { el.className = 'gc-wx off'; el.textContent = 'WEATHER –'; el.title = w.error; return; }
    el.className = 'gc-wx';
    el.innerHTML = (w.icon ? `<img src="${esc(w.icon)}" alt="" onerror="this.remove()">` : '') + `<b>${esc(w.temp)}</b> <small>${esc(w.wind)}${w.rain ? ' · RAIN ' + esc(w.rain) : ''}</small>` + (w.alert ? ` <span class="wx-alert">${esc(w.alert)}</span>` : '');
    el.title = `Click for the Weather tab.\n${w.place}: ${w.line}${w.today ? '\n' + w.today : ''}${w.alert ? '\nWarning: ' + w.alert : ''}\nUpdated ${w.updated}${w.error ? ' (last try: ' + w.error + ')' : ''}`;
  }
  // the weather tag and the lightning button in the header open the Weather tab (1.26.0)
  function goWeather() { page = 'weather'; CG.store.set('ctlPage', page); renderCenter(); }
  { const wx = $('#gc-wx'); if (wx) { wx.style.cursor = 'pointer'; wx.onclick = goWeather; } }
  // the lightning watch (1.25.0): a button in the header (on / off, nearest strike), a banner and a beep when it gets close
  let ltLevel = '', ltOn = null;
  const ltBeep = (n) => { try { const a = new (window.AudioContext || window.webkitAudioContext)(); for (let i = 0; i < n; i++) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); const t = a.currentTime + i * 0.35; g.gain.setValueAtTime(0.25, t); g.gain.setValueAtTime(0, t + 0.2); o.start(t); o.stop(t + 0.22); } } catch (e) { /* no sound */ } };
  function renderLightning(l) {
    const b = $('#gc-lt'), banner = $('#gc-ltb'); if (!b) return;
    if (!l) { b.hidden = true; banner.hidden = true; return; }
    b.hidden = false;
    if (ltOn === null) b.onclick = () => goWeather();
    ltOn = l.on;
    const n = l.nearest, lvl = l.on ? l.level : 'off';
    b.className = 'gc-lt ' + lvl;
    b.innerHTML = !l.on ? '⚡ <small>WATCH OFF</small>' : n ? `⚡ <b>${esc(n.km)} km</b> <small>${esc(n.bearing)}</small>` : '⚡ <small>' + (l.checked ? 'CLEAR' : 'CHECKING…') + '</small>';
    b.title = (l.on ? 'Lightning watch on: click for the Weather tab.\n' : 'Lightning watch off: start it on the Weather tab.\n') + (l.line || '') + (l.allclear ? '\n' + l.allclear : '') +
      (l.cfg ? `\nWarning within ${l.cfg.warnKm} km, danger within ${l.cfg.dangerKm} km, all clear ${l.cfg.clearMin} min after the last close strike. Checked every ${l.cfg.everyMin} min.` : '') + (l.error ? '\n' + (l.errorAt ? 'Last check failed at ' + new Date(l.errorAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ': ' + l.error + (l.on ? '. Trying again in a minute.' : '') : l.error) : '');
    const show = l.on && (lvl === 'danger' || lvl === 'warn');
    banner.hidden = !show;
    if (show) { banner.className = 'gc-ltb ' + lvl; banner.innerHTML = `<b>${lvl === 'danger' ? 'LIGHTNING WITHIN ' + esc(l.cfg.dangerKm) + ' KM' : 'LIGHTNING WITHIN ' + esc(l.cfg.warnKm) + ' KM'}</b> ${esc(l.line || '')} <span>${esc(l.allclear || '')}</span>`; }
    if (l.on && lvl !== ltLevel && (lvl === 'danger' || lvl === 'warn') && (ltLevel === '' || ltLevel === 'clear' || ltLevel === 'near' || (ltLevel === 'warn' && lvl === 'danger'))) ltBeep(lvl === 'danger' ? 3 : 1);
    ltLevel = lvl;
  }
  // header (1.21.9): the stream title in the middle, the innings and what is needed on the right
  const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
  const dash = x => String(x == null ? '' : x).replace('/', '-');
  function renderHeader() {
    const s = st(), r = s.rfp || {};
    renderWeather(s.weather);
    renderLightning(s.lightning);
    $('#gc-title').textContent = r.title || r.name || '';
    if (r.event) {                                   // an event on air (1.40.0)
      $('#gc-title').textContent = String(r.event.name || '').toUpperCase();
      $('#matchline').innerHTML = `<span class="acc">EVENT</span> - ${esc(String(r.event.type || 'Production').toUpperCase())}`;
      renderMatchNav();
      return;
    }
    if (CG.isSportMode()) {
      const v = CG.sportView();
      $('#matchline').innerHTML = v ? `<span class="acc">${esc(v.periodLabel || '')}</span> - ${esc(v.flat.match_line)}` : 'No sport event set up';
      if (!r.title && v) $('#gc-title').textContent = v.name.toUpperCase();
      renderMatchNav();
      return;
    }
    const m = s.match, c = CG.currentInnings();
    if (!r.title) $('#gc-title').textContent = `${m.teamA.name} v ${m.teamB.name}`.toUpperCase();
    const sh = c ? esc(c.battingTeamShort || c.battingTeamName) : '';
    $('#matchline').innerHTML = !c ? esc(s.stats.statusText || 'NOT STARTED') :
      `<span class="acc">${ord(c.number)} INNINGS</span> - <small>${sh}</small> <b>${esc(dash(c.score))}</b> <small>OVERS</small> <b>${esc(c.overs)}</b>` +
      (c.target != null && c.runsNeeded > 0 ? ` - <small>${sh} NEED</small> <b>${esc(c.runsNeeded)}</b> <small>OFF</small> <b>${esc(c.ballsRemaining)}</b> <small>BALLS</small>` : c.target == null ? ` - <small>RR</small> <b>${esc(c.runRate)}</b>` : '');
    renderMatchNav();
  }
  // the CASPARCG / SERVER tags of the design (common.js fills them; we keep its colours)
  const statusOf = CG.renderStatus.bind(CG);
  CG.renderStatus = function () {
    statusOf();
    const s = st(), cas = $('#pill-caspar'), srv = $('#pill-server');
    if (cas && s) cas.textContent = s.caspar.enabled === false ? 'BROWSER OUTPUT' : 'CASPARCG';
    if (srv) srv.innerHTML = CG.connected ? `SERVER<br>${esc((s && s.rfp && s.rfp.version) || '')}` : 'SERVER<br>OFFLINE';
  };
  const phone = () => document.documentElement.classList.contains('gc-phone-doc');
  // PREVIOUS MATCH / NEXT MATCH: the match before / after the one on air (same sport, by date and time). Press twice: it changes what is on air.
  let sure = null;
  function nearMatches() {
    const r = st().rfp || {}, cur = (fixtureList || []).find(f => f.id === r.onAirFixture);
    const list = (fixtureList || []).filter(f => !cur || !cur.sport || f.sport === cur.sport).slice().sort((a, b) => String(a.date + ' ' + a.time).localeCompare(String(b.date + ' ' + b.time)));
    return { list, i: list.findIndex(f => f.id === r.onAirFixture) };
  }
  function renderMatchNav() {
    const r = st().rfp || {};
    if (!fixtureList && r.local && Date.now() - fixtureAt > 15000) { fixtureAt = Date.now(); CG.send('rfp', 'fixtures', {}).catch(() => { }); }
    const { list, i } = nearMatches();
    for (const [id, step] of [['#gc-prev', -1], ['#gc-next', 1]]) {
      const b = $(id), f = i >= 0 ? list[i + step] : null;
      b.disabled = !r.local || !f;
      b.title = f ? `${step < 0 ? 'Before' : 'After'} this: ${f.name} · ${f.date} ${f.time}` + '\nPress twice to put it on air' : r.local ? 'No other match' : 'Only on the production PC';
      if (!(sure && sure.id === id)) { b.classList.remove('sure'); b.textContent = phone() ? (step < 0 ? '◀ MATCH' : 'MATCH ▶') : step < 0 ? 'PREVIOUS MATCH' : 'NEXT MATCH'; }
      b.onclick = () => {
        if (!f) return;
        if (sure && sure.id === id && sure.f === f.id) {
          clearTimeout(sure.t); sure = null;
          CG.send('rfp', 'onAir', { fixtureId: f.id }).then(() => CG.toast('On air: ' + f.name, 'ok')).catch(e => CG.toast(e.message, 'err'));
          return renderMatchNav();
        }
        if (sure) clearTimeout(sure.t);
        sure = { id, f: f.id, t: setTimeout(() => { sure = null; renderMatchNav(); }, 4000) };
        b.classList.add('sure'); b.textContent = phone() ? 'SURE?' : 'SURE? ' + (f.name || '').toUpperCase().slice(0, 26);
      };
    }
  }
  CG.on('rfpFixtures', () => renderMatchNav());

  // ================================================================ graphic buttons
  function gbtn(id, opts) {
    opts = opts || {};
    const d = def(id);
    if (!d) return '';
    const params = opts.params || {};
    const kind = { bug: 'BUG', lt: 'LT', fs: 'FS', wipe: 'WIPE' }[d.kind] || '';
    return `<button class="gbtn" data-g="${id}" data-hk="${esc('g:' + id + ':' + (opts.label || d.name))}" data-name="${esc(opts.label || d.name)}" data-params='${esc(JSON.stringify(params))}' title="${esc(d.name + (d.description ? ' – ' + d.description : ''))}">
      <span class="kind">${kind}${d.replacedBy ? ' · THEME' : ''}</span><span class="nm">${esc(opts.label || d.name)}</span>${opts.sub ? `<span class="ds">${esc(opts.sub)}</span>` : ''}</button>`;
  }
  function groupButtons(group, params) {
    const list = CG.catalog.filter(g => g.group === group && !g.hidden);
    const twice = n => list.filter(g => g.name === n).length > 1;      // same name from two sub-folders: say which is which
    return `<div class="gbtns">${list.map(g => gbtn(g.id, { params: params && paramsFor(g, params), sub: g.user && g.folder && twice(g.name) ? g.folder : '' })).join('')}</div>`;
  }
  function paramsFor(g, p) {
    const out = {};
    if (['innings', 'batter', 'bowler'].includes(g.param) && p.innings != null) out.innings = p.innings;
    if (g.param === 'team' && p.team) out.team = p.team;
    return out;
  }

  function wireButtons(root) {
    $$('[data-g]', root).forEach(b => {
      b.onclick = () => select(b.dataset.g, JSON.parse(b.dataset.params || '{}'));
      b.ondblclick = async () => { select(b.dataset.g, JSON.parse(b.dataset.params || '{}')); take(); };
    });
    markButtons();
  }

  // a button is on air when its graphic is – for the same player / team when the button is for one (1.21.9)
  const sameFor = (e, p) => ['playerId', 'team'].every(k => p[k] == null || String((e.params || {})[k] || '') === String(p[k]));
  function markButtons() {
    const onAir = st() ? st().gfx.onAir : [];
    $$('[data-g]').forEach(b => {
      const id = b.dataset.g, p = JSON.parse(b.dataset.params || '{}');
      b.classList.toggle('pgm', onAir.some(e => e.graphicId === id && !e.preview && sameFor(e, p)));
      b.classList.toggle('pvw', onAir.some(e => e.graphicId === id && e.preview && sameFor(e, p)));
      b.classList.toggle('sel', !!sel && sel.id === id && ['playerId', 'team'].every(k => String(sel.params[k] || '') === String(p[k] || '')));
    });
    // segments: red outline while one of their graphics is on air, green while one is in preview
    $$('[data-seg]').forEach(seg => {
      const on = $$('[data-g]', seg), pg = on.filter(b => b.classList.contains('pgm')), pv = on.filter(b => b.classList.contains('pvw'));
      seg.classList.toggle('pgm', !!pg.length); seg.classList.toggle('pvw', !pg.length && !!pv.length);
      const tag = $('.st', seg);
      if (tag && !seg.dataset.own) { const b = pg[0] || pv[0]; tag.textContent = b ? `${(b.dataset.name || '').toUpperCase()} ${pg.length ? 'ON AIR' : 'IN PREVIEW'}` : 'OFF AIR'; }
    });
  }

  // ================================================================ center pages
  function renderCenter(fromState) {
    if (!st() || !CG.catalog.length) return;
    renderSide();
    const center = $('#center');
    // Avoid wiping inputs the operator is typing in
    if (fromState && center.contains(document.activeElement) && document.activeElement.matches('input,textarea,select')) return;
    const fn = pages[page] || evPages()[page] || (page === 'tourney' && tnOn() ? tnPage : null) || pages.main;
    const scroll = center.scrollTop;
    center.innerHTML = '';
    center.appendChild(fn());
    wireButtons(center);
    center.scrollTop = scroll;
    if (CG.paintKeys) CG.paintKeys();
  }

  function inningsPicker(onPick) {
    const s = st().stats;
    if (viewInnings == null || viewInnings >= s.innings.length) viewInnings = s.currentIndex;
    const wrap = h(`<div class="row" style="margin-bottom:10px"><span class="muted">Innings:</span></div>`);
    if (!s.innings.length) wrap.appendChild(h('<span class="muted">none yet</span>'));
    s.innings.forEach(i => {
      const b = h(`<button class="btn sm ${i.index === viewInnings ? 'on' : ''}">${i.number}. ${esc(i.battingTeamName)} ${i.score} (${i.overs})</button>`);
      b.onclick = () => { viewInnings = i.index; onPick ? onPick() : renderCenter(); };
      wrap.appendChild(b);
    });
    return wrap;
  }

  // the other innings at the same stage (end of the same over) – COMPARISON button / graphic (1.21.9)
  function compareAt(stats, idx) {
    const now = stats.innings[idx], prev = idx > 0 ? stats.innings[idx - 1] : null;
    if (!now || !prev) return null;
    const n = Math.floor(parseFloat(now.overs) || 0), o = (prev.overList || [])[n - 1];
    if (!n || !o) return null;
    return { overs: n, prevShort: prev.battingTeamShort || prev.battingTeamName, prevRuns: o.cumulative, prevWkts: o.cumulativeWickets };
  }
  // ---- the weather map (1.28.0): the venue, the lightning rings and strikes, and a weather layer (rain, clouds, wind,
  // temperature) from OpenWeatherMap through the website, on OpenStreetMap
  const WX_LAYERS = [['precipitation_new', 'Rain'], ['clouds_new', 'Clouds'], ['wind_new', 'Wind'], ['temp_new', 'Temperature'], ['', 'None']];
  const WX_VIEWS = [[25, 10], [50, 9], [100, 8], [200, 7]];
  // what each colour on the map means (1.56.1)
  const WX_LAYER_KEY = { precipitation_new: 'Rain: blue patches, the darker the heavier', clouds_new: 'Clouds: white patches, the brighter the thicker', wind_new: 'Wind: coloured patches, the stronger the colour the stronger the wind', temp_new: 'Temperature: blue is cold, through green and yellow, to red for hot' };
  function wxLegend(cfg, layer) {
    const dot = (cls, r) => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="${r}" class="${cls}"/></svg>`;
    const ring = cls => `<svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true"><circle cx="11" cy="8" r="6.5" class="wxm-ring ${cls}" style="stroke-dasharray:4 2.5"/></svg>`;
    return `<ul class="wxm-key" aria-label="Map legend">
      <li>${dot('wxm-venue', 5)}The venue</li>
      <li>${ring('danger')}Danger: lightning within ${esc(cfg.dangerKm)} km</li>
      <li>${ring('warn')}Warning: lightning within ${esc(cfg.warnKm)} km</li>
      <li>${dot('wxm-strike cg', 5)}Lightning strike to the ground</li>
      <li>${dot('wxm-strike ic', 3.5)}Lightning inside a cloud</li>
      <li>${dot('wxm-strike cg', 5).replace('class="wxm-strike cg"', 'class="wxm-strike cg" style="opacity:.35"')}Faded: an older strike (up to 30 min)</li>
      ${WX_LAYER_KEY[layer] ? `<li class="wxm-key-layer"><span class="wxm-key-sw ${layer.replace('_new', '')}" aria-hidden="true"></span>${esc(WX_LAYER_KEY[layer])}</li>` : ''}
    </ul>`;
  }
  function weatherMap(w, l) {
    const lat = Number(w.lat), lon = Number(w.lon);
    if (!isFinite(lat) || !isFinite(lon) || (w.lat == null)) return h('<p class="muted">The map shows once the weather at the venue has come in.</p>');
    const layer = CG.store.get('wxLayer', 'precipitation_new'), view = Number(CG.store.get('wxView', 50)), z = (WX_VIEWS.find(v => v[0] === view) || WX_VIEWS[1])[1];
    const W = 760, H = 380, n = 256 * 2 ** z;
    const px = (la, lo) => { const s = Math.sin(la * Math.PI / 180); return [(lo + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
    const [cx, cy] = px(lat, lon), ox = cx - W / 2, oy = cy - H / 2;
    const t0x = Math.floor(ox / 256), t1x = Math.floor((ox + W) / 256), t0y = Math.floor(oy / 256), t1y = Math.floor((oy + H) / 256);
    const fresh = Math.floor(Date.now() / 600000);                           // new weather tiles every 10 minutes
    let tilesHtml = '';
    for (let tx = t0x; tx <= t1x; tx++) for (let ty = t0y; ty <= t1y; ty++) {
      if (ty < 0 || ty >= 2 ** z) continue;
      const wx = ((tx % 2 ** z) + 2 ** z) % 2 ** z, st0 = `left:${Math.round(tx * 256 - ox)}px;top:${Math.round(ty * 256 - oy)}px`;
      tilesHtml += `<img class="wxm-base" alt="" style="${st0}" src="https://tile.openstreetmap.org/${z}/${wx}/${ty}.png">`;
      if (layer) tilesHtml += `<img class="wxm-wx" alt="" style="${st0}" onerror="this.remove()" src="/api/weather/tile/${layer}/${z}/${wx}/${ty}?team=${encodeURIComponent(w.team || '')}&t=${fresh}">`;
    }
    const mpp = 156543.03392 * Math.cos(lat * Math.PI / 180) / 2 ** z, ring = km => km * 1000 / mpp;
    const cfg = (l && l.cfg) || { warnKm: 20, dangerKm: 10 };
    const now = Date.now(), pts = ((l && l.on && l.points) || []).map(p => { const [x, y] = px(p.lat, p.lon); const age = now - (p.at || now); return `<circle cx="${(x - ox).toFixed(1)}" cy="${(y - oy).toFixed(1)}" r="${p.type === 'IC' ? 3.5 : 5}" class="wxm-strike ${p.type === 'IC' ? 'ic' : 'cg'}" style="opacity:${Math.max(0.35, 1 - age / 1800000).toFixed(2)}"><title>${esc(p.km)} km · ${p.type === 'IC' ? 'in cloud' : 'to ground'}</title></circle>`; }).join('');
    const el = h(`<div class="wxm"><div class="wxm-bar">
        <select id="wxm-layer" title="Weather layer">${WX_LAYERS.map(([k, n2]) => `<option value="${k}" ${k === layer ? 'selected' : ''}>${n2}</option>`).join('')}</select>
        <select id="wxm-view" title="How far around the venue">${WX_VIEWS.map(([k]) => `<option value="${k}" ${k === view ? 'selected' : ''}>${k} km around</option>`).join('')}</select>
        <span class="small muted">${l && l.on ? (l.points || []).length + ' strikes in the past minutes' : 'Start the lightning watch to see strikes'}</span></div>
      <div class="wxm-map" style="width:${W}px;height:${H}px">${tilesHtml}
        <svg class="wxm-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
          <circle cx="${W / 2}" cy="${H / 2}" r="${ring(cfg.warnKm).toFixed(1)}" class="wxm-ring warn"/><circle cx="${W / 2}" cy="${H / 2}" r="${ring(cfg.dangerKm).toFixed(1)}" class="wxm-ring danger"/>
          <text x="${W / 2 + 4}" y="${(H / 2 - ring(cfg.warnKm) + 12).toFixed(1)}" class="wxm-lbl">${esc(cfg.warnKm)} km</text><text x="${W / 2 + 4}" y="${(H / 2 - ring(cfg.dangerKm) + 12).toFixed(1)}" class="wxm-lbl">${esc(cfg.dangerKm)} km</text>
          ${pts}<circle cx="${W / 2}" cy="${H / 2}" r="6" class="wxm-venue"/></svg>
        <div class="wxm-attr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · weather © OpenWeatherMap</div></div>
      ${wxLegend(cfg, layer)}</div>`);
    $('#wxm-layer', el).onchange = e => { CG.store.set('wxLayer', e.target.value); renderCenter(); };
    $('#wxm-view', el).onchange = e => { CG.store.set('wxView', Number(e.target.value)); renderCenter(); };
    return el;
  }

  // ---- the tournament on air (1.51.0): which round and board the Tournament graphics show, and their buttons
  function tnPage() {
    const t = tnOn(), r = t.rounds.find(x => x.n === t.round) || t.rounds[t.rounds.length - 1] || null;
    const setT = (round, board) => CG.send('rfp', 'onAirTournament', { competition: t.competition, round, board }).catch(e => CG.toast(e.message, 'err'));
    const el = h(`<div class="grid cols-2">
      <div>
        <div class="panel"><h4>TOURNAMENT ON AIR</h4>
          <p class="small" style="margin:0 0 8px"><b>${esc(t.name)}</b> <span class="muted">${esc([t.formatName, t.sport].filter(Boolean).join(' · '))}</span></p>
          <div class="row"><label class="small">ROUND <select id="tn-round">${t.rounds.map(x => `<option value="${x.n}" ${r && x.n === r.n ? 'selected' : ''}>${esc(x.name)}${x.complete ? ' ✓' : ''}</option>`).join('')}</select></label>
            ${t.individual && r ? `<label class="small">BOARD <select id="tn-board">${r.boards.filter(b => b.b !== 'bye').map(b => `<option value="${b.board}" ${b.board === (t.board || 1) ? 'selected' : ''}>${b.board}: ${esc(b.a)} – ${esc(b.b)}${b.result ? ' (' + esc(b.result) + ')' : b.moves ? ' · move ' + Math.ceil(b.moves / 2) : ''}</option>`).join('')}</select></label>` : ''}</div>
          ${t.rounds.length ? '' : '<p class="small muted">Start the tournament in RFP Manager first.</p>'}
          <div class="row" style="margin-top:10px"><a class="btn" href="/#/tournament/${encodeURIComponent(t.competition)}">Tournament in RFP Manager ↗</a>${t.individual && r ? `<a class="btn" href="/#/chess/${encodeURIComponent(t.competition)}/${r.n}/${t.board || 1}">Live board ↗</a>` : ''}<button class="btn ghost" id="tn-off">Take off air</button></div>
        </div>
        <div class="panel" style="margin-top:12px"><h4>FULL SCREENS</h4>
          <div class="gbtns">${gbtn('t_pairings')}${gbtn('t_standings')}${t.format === 'swiss' ? gbtn('t_pools') : ''}${t.format === 'ko' ? gbtn('t_bracket') : ''}</div>
          <p class="small muted">Pairings and standings show ten a page: Page in the Data panel for the next ten.</p>
        </div>
      </div>
      <div>${t.individual ? `<div class="panel"><h4>CHESS · THE BOARD ON AIR</h4><div class="gbtns">${gbtn('chess_board')}${gbtn('chess_clock')}${gbtn('chess_players_lt')}</div>
        <p class="small muted">The board, the clocks and the result follow every move made on the live board.</p></div>` : ''}</div>
    </div>`);
    const rs = $('#tn-round', el), bs = $('#tn-board', el);
    if (rs) rs.onchange = () => setT(Number(rs.value), 1);
    if (bs) bs.onchange = () => setT(r ? r.n : 0, Number(bs.value));
    $('#tn-off', el).onclick = () => CG.send('rfp', 'onAirTournament', { competition: '' }).then(() => CG.toast('Tournament off air', 'ok')).catch(e => CG.toast(e.message, 'err'));
    return el;
  }

  // ---- event pages (1.40.0): lower thirds for the speakers, the status strip and a full screen, in the event's look
  const EV_STRIPS = ['STARTING SOON', 'WELCOME', 'WE ARE LIVE', 'BREAK - BACK SHORTLY', 'LUNCH BREAK', 'Q&A', 'PANEL DISCUSSION', 'AWARDS', 'THANK YOU FOR WATCHING'];
  let evDraft = { name: '', title: '', strip: '', fsTitle: null, fsSub: '', fsBody: '' }, evPick = '';
  const evSave = (patch, msg) => CG.send('rfp', 'eventSave', patch).then(() => { if (msg) CG.toast(msg, 'ok'); }).catch(e => CG.toast(e.message, 'err'));
  function evPages() {
    return {
      event() {
        const ev = evOn() || { people: [], strips: [] };
        if (evDraft.fsTitle === null) evDraft.fsTitle = ev.name || '';
        const strips = [...new Set(EV_STRIPS.concat(ev.strips || []))];
        const el = h(`<div class="grid cols-2">
          <div>
            <div class="panel" data-seg><h4>LOWER THIRDS <span class="st">OFF AIR</span></h4>
              ${(ev.people || []).length ? `<div class="gbtns">${ev.people.map((p, i) => `<button class="gbtn${evPick === 'p' + i ? ' sel' : ''}" data-person="${i}" title="Click: load · double-click: take"><span class="kind">LT</span><span class="nm">${esc(p.name)}</span><span class="ds">${esc(p.title)}</span></button>`).join('')}</div>`
                : '<p class="small muted">No speakers yet: type one below and "Save as speaker", or add them on the Look &amp; speakers tab.</p>'}
              <div class="stack" style="margin-top:10px">
                <input type="text" id="ev-name" data-rich placeholder="Name" value="${esc(evDraft.name)}">
                <input type="text" id="ev-title" data-rich placeholder="Title / company (optional)" value="${esc(evDraft.title)}">
                <div class="row"><button class="btn" id="ev-lt-load">Load</button><button class="btn" id="ev-lt-take">Load &amp; TAKE</button><button class="btn ghost" id="ev-lt-save">Save as speaker</button></div>
              </div>
              <div style="display:none">${gbtn('event_lt')}</div>
            </div>
            <div class="panel" data-seg style="margin-top:12px"><h4>FULL SCREEN <span class="st">OFF AIR</span></h4>
              <div class="stack">
                <input type="text" id="ev-fs-title" data-rich placeholder="Title" value="${esc(evDraft.fsTitle)}">
                <input type="text" id="ev-fs-sub" data-rich placeholder="Line under it (optional)" value="${esc(evDraft.fsSub)}">
                <textarea id="ev-fs-body" rows="6" placeholder="Text: one point per line. A line starting with a time (09:30 Welcome) shows the time in the accent colour.">${esc(evDraft.fsBody)}</textarea>
                <div class="row"><button class="btn" id="ev-fs-load">Load</button><button class="btn" id="ev-fs-take">Load &amp; TAKE</button></div>
              </div>
              <div style="display:none">${gbtn('event_fs')}</div>
            </div>
          </div>
          <div>
            <div class="panel" data-seg><h4>STATUS STRIP <span class="st">OFF AIR</span></h4>
              <div class="gbtns">${strips.map(t => `<button class="gbtn${evPick === 's' + t ? ' sel' : ''}" data-strip="${esc(t)}" title="Click: load · double-click: take"><span class="kind">STRIP</span><span class="nm">${esc(t)}</span></button>`).join('')}</div>
              <div class="row" style="margin-top:10px"><input type="text" id="ev-strip" class="grow" data-rich placeholder="Your own text" value="${esc(evDraft.strip)}">
                <button class="btn" id="ev-strip-load">Load</button><button class="btn ghost" id="ev-strip-save">Save</button></div>
              <div style="display:none">${gbtn('event_strip')}</div>
              <div style="margin-top:12px">${gbtn('countdown', { label: 'Countdown (STARTING IN … to a time)' })}</div>
            </div>
            <div class="panel" style="margin-top:12px"><h4>EVENT ON AIR</h4>
              <p class="small" style="margin:0 0 8px"><b>${esc(ev.name || '')}</b></p>
              <div class="row"><a class="btn" href="/#/edit/production/${esc(ev.id || '')}">Production in RFP Manager ↗</a><button class="btn ghost" id="ev-off">Take the event off air</button></div>
              <p class="small muted">Colours, logos and speakers: Look &amp; speakers tab. The graphics follow at once, also while on air.</p>
            </div>
          </div>
        </div>`);
        const v = id => $(id, el).value;
        const keep = () => { evDraft = { name: v('#ev-name'), title: v('#ev-title'), strip: v('#ev-strip'), fsTitle: v('#ev-fs-title'), fsSub: v('#ev-fs-sub'), fsBody: v('#ev-fs-body') }; };
        $$('input,textarea', el).forEach(i => i.addEventListener('input', keep));
        const pick = (key, id, o) => { evPick = key; select(id, {}, o); $$('[data-person],[data-strip]', el).forEach(b => b.classList.toggle('sel', (b.dataset.person != null ? 'p' + b.dataset.person : 's' + b.dataset.strip) === key)); };
        $$('[data-person]', el).forEach(b => {
          const p = ev.people[Number(b.dataset.person)];
          b.onclick = () => pick('p' + b.dataset.person, 'event_lt', { line1: p.name, line2: p.title });
          b.ondblclick = () => { pick('p' + b.dataset.person, 'event_lt', { line1: p.name, line2: p.title }); take(); };
        });
        $$('[data-strip]', el).forEach(b => {
          b.onclick = () => pick('s' + b.dataset.strip, 'event_strip', { line2: b.dataset.strip });
          b.ondblclick = () => { pick('s' + b.dataset.strip, 'event_strip', { line2: b.dataset.strip }); take(); };
        });
        const ltLoad = () => { if (!v('#ev-name').trim()) { CG.toast('Type a name first', 'err'); return false; } pick('', 'event_lt', { line1: v('#ev-name').trim(), line2: v('#ev-title').trim() }); return true; };
        $('#ev-lt-load', el).onclick = ltLoad;
        $('#ev-lt-take', el).onclick = () => { if (ltLoad()) take(); };
        $('#ev-lt-save', el).onclick = () => {
          const name = v('#ev-name').trim(), title = v('#ev-title').trim();
          if (!name) { CG.toast('Type a name first', 'err'); return; }
          evDraft.name = ''; evDraft.title = '';
          evSave({ gfxPeople: (ev.people || []).concat([{ name, title }]) }, name + ' saved');
        };
        const fsLoad = () => { pick('', 'event_fs', { title: v('#ev-fs-title'), subtitle: v('#ev-fs-sub'), body: v('#ev-fs-body') }); };
        $('#ev-fs-load', el).onclick = fsLoad;
        $('#ev-fs-take', el).onclick = () => { fsLoad(); take(); };
        $('#ev-strip-load', el).onclick = () => { const t = v('#ev-strip').trim(); if (t) pick('', 'event_strip', { line2: t }); };
        $('#ev-strip-save', el).onclick = () => { const t = v('#ev-strip').trim(); if (!t) return; evDraft.strip = ''; evSave({ gfxStrips: (ev.strips || []).concat([t]) }, 'Saved'); };
        $('#ev-off', el).onclick = () => CG.send('rfp', 'onAirEvent', { productionId: '' }).then(() => CG.toast('Event off air', 'ok')).catch(e => CG.toast(e.message, 'err'));
        return el;
      },
      // the look of the event and its speakers: saved on the production (Producers and Admins)
      elook() {
        const ev = evOn() || {};
        const el = h(`<div class="grid cols-2">
          <div class="panel"><h4>LOOK</h4>
            <div class="stack">
              <label class="small">NAME ON THE GRAPHICS<input type="text" id="el-name" placeholder="The production name" value="${esc(ev.name || '')}"></label>
              <div class="row"><label class="small grow">MAIN COLOUR <input type="color" id="el-c1" value="${esc(ev.color1 || '#232323')}"></label>
                <label class="small grow">ACCENT COLOUR <input type="color" id="el-c2" value="${esc(ev.color2 || '#00ff82')}"></label></div>
              ${[['logo', 'LOGO (lower third, full screen)'], ['logo2', 'SECOND LOGO (sponsor, bottom right of the full screen)'], ['bg', 'FULL-SCREEN BACKGROUND PICTURE']].map(([k, l]) => `<label class="small">${l}<select data-img="${k}"><option value="">None</option>${ev[k] ? `<option value="${esc(ev[k])}" selected>Chosen now</option>` : ''}</select></label>`).join('')}
              <p class="small muted" style="margin:0">Pictures come from the team's image library. Upload a new one in RFP Manager (production → Graphics) or Images.</p>
              <div class="row"><button class="btn" id="el-save">Save look</button><a class="btn ghost" href="/#/edit/production/${esc(ev.id || '')}">Production ↗</a></div>
            </div>
          </div>
          <div class="panel"><h4>SPEAKERS &amp; PEOPLE</h4>
            <textarea id="el-people" rows="12" placeholder="One per line: Name | Title or company">${esc((ev.people || []).map(p => p.title ? p.name + ' | ' + p.title : p.name).join('\n'))}</textarea>
            <h4 style="margin-top:12px">YOUR STATUS STRIP TEXTS</h4>
            <textarea id="el-strips" rows="5" placeholder="One per line">${esc((ev.strips || []).join('\n'))}</textarea>
            <div class="row" style="margin-top:8px"><button class="btn" id="el-psave">Save speakers &amp; texts</button></div>
          </div>
        </div>`);
        fetch('api/picks' + (CG.query || '')).then(r => (r.ok ? r.json() : null)).then(pj => {
          if (!pj) return;
          $$('[data-img]', el).forEach(sel0 => {
            const cur = sel0.value, groups = new Map();
            for (const x of (pj.images || [])) { if (!/^\/media\/img_/.test(x.url)) continue; if (!groups.has(x.group)) groups.set(x.group, []); groups.get(x.group).push(x); }
            sel0.innerHTML = '<option value="">None</option>' + [...groups].map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(x => `<option value="${esc(x.url.replace('/media/', ''))}">${esc(x.label)}</option>`).join('')}</optgroup>`).join('');
            sel0.value = cur; if (sel0.value !== cur && cur) sel0.insertAdjacentHTML('afterbegin', `<option value="${esc(cur)}" selected>Chosen now</option>`);
          });
        }).catch(() => { });
        $('#el-save', el).onclick = () => {
          const patch = { gfxName: $('#el-name', el).value.trim(), gfxColor1: $('#el-c1', el).value, gfxColor2: $('#el-c2', el).value };
          $$('[data-img]', el).forEach(x => { patch['gfx' + { logo: 'Logo', logo2: 'Logo2', bg: 'Bg' }[x.dataset.img]] = x.value; });
          if (patch.gfxName === (ev.name || '')) delete patch.gfxName;   // the production name stays the default
          evSave(patch, 'Look saved');
        };
        $('#el-psave', el).onclick = () => {
          const people = $('#el-people', el).value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf('|'); return i < 0 ? { name: l, title: '' } : { name: l.slice(0, i).trim(), title: l.slice(i + 1).trim() }; });
          evSave({ gfxPeople: people, gfxStrips: $('#el-strips', el).value.split('\n').map(l => l.trim()).filter(Boolean) }, 'Saved');
        };
        return el;
      },
    };
  }

  const pages = {
    // Main / Bug (1.21.9, Ruan's design): the score, quick graphics in segments, the score bar, both cards of the innings
    main() {
      const s = st(), c = CG.currentInnings(), m = s.match, stats = s.stats, ci = stats.currentIndex;
      const inn = c ? { innings: ci } : {};
      const bat = c ? c.batting.filter(b => b.status === 'batting') : [], striker = bat.find(b => b.onStrike) || bat[0], other = bat.find(b => b !== striker);
      const P = (id, label, params, sub) => gbtn(id, { label, params: params || {}, sub });
      const who = b => (b ? { playerId: b.playerId } : {});
      const cmp = compareAt(stats, ci);
      const bowlNow = c ? c.bowling.find(b => b.current) : null;
      const seg = (cls, title, body, extra) => `<div class="panel ${cls || ''}" data-seg ${extra || ''}><h4>${title} <span class="st">OFF AIR</span></h4>${body}</div>`;
      const el = h(`<div class="gc-main">
        <div class="wide gc-score" id="gc-score"></div>
        <div class="bat">
          ${seg('', 'BATTING - QUICK GRAPHICS', `<div class="gbtns">
            ${P('batting_card', 'Batting card fullscreen', inn)}${P('player_lt', 'On strike batsman LT', who(striker))}${P('batter_lt', 'On strike batsman stats', Object.assign(who(striker), inn))}${P('partnerships_fs', 'Partnerships fullscreen', inn)}
            ${P('batting_mini', 'Batting card mini', inn)}${P('player_lt', 'Off strike batsman LT', who(other))}${P('batter_lt', 'Off strike batsman stats', Object.assign(who(other), inn))}${P('partnership_lt', 'Current partnership')}</div>`)}
          <div class="panel gc-bug" data-seg data-own="1"><h4>SCOREBAR <span class="st" id="bug-st">OFF AIR</span></h4>
            <div class="acts"><button class="gc-b" id="bug-to" data-hk="bug:to" title="Takes the score bar to air, or animates it to the variant chosen below">ANIMATE TO</button><button class="gc-b" id="bug-out" data-hk="bug:out" title="Takes the score bar off air">ANIMATE OUT</button></div>
            <div class="kv"><span>VARIANT</span><select id="bug-var"><option value="large">LARGE SCOREBAR</option><option value="mini">MINI SCOREBAR</option></select>
              <span>LABEL</span><select id="bug-pick" title="The line under the score (bug strip / ticker line). Picking one shows it straight away."></select>
              <span>TEXT</span><div class="bl-row"><input id="bug-label" placeholder="TYPE, THEN UPDATE" title="Type your own line. Viewers only see it when you press UPDATE (or Enter)."><button class="gc-b" id="bug-set" title="Shows the typed text on the score bar">UPDATE</button></div>
              <span>AUTO</span><label class="chk bl-auto"><input type="checkbox" id="bug-auto"> MOMENTS (WICKET, 50, 100, PARTNERSHIPS…) <b id="bug-moment"></b></label></div>
            <div class="gbtns" style="display:none">${gbtn('scorebug')}</div></div>
        </div>
        ${seg('q3', 'BOWLING - QUICK GRAPHICS', `<div class="gbtns">
          ${P('bowling_card', 'Bowling card fullscreen', inn)}${P('player_lt', 'Bowler lower third', who(bowlNow))}${P('wagon_fs', 'Wagon wheel', {}, striker ? striker.tvName : '')}
          ${P('bowling_mini', 'Bowling card mini', inn)}${P('bowler_lt', 'Bowler stats', Object.assign(who(bowlNow), inn))}${P('fow_fs', 'Fall of wickets', inn)}</div>`)}
        ${seg('q3', 'MATCH - QUICK GRAPHICS', `<div class="gbtns">
          ${P('match_intro', 'Ident fullscreen')}${P('status_lt', 'Match situation')}${P('worm', 'Worm fullscreen')}
          ${P('comparison_lt', 'Comparison', {}, cmp ? `${cmp.prevShort} were ${cmp.prevRuns}-${cmp.prevWkts}` : '')}${P('match_summary', 'Match summary fullscreen')}${P('manhattan', 'Manhattan fullscreen', inn)}</div>`)}
        <div class="panel gc-tbl" data-seg data-own="1" id="t-bat"></div>
        <div class="panel gc-tbl" data-seg data-own="1" id="t-bowl"></div>
        <div class="panel wide gc-tl" id="gc-tl"></div>
      </div>`);
      $$('.panel', el).forEach(x => { x.dataset.nofold = ''; });      // segments do not fold here
      // the score above the buttons
      const sc = $('#gc-score', el);
      if (!c) sc.innerHTML = `<div class="big">${esc(m.teamA.shortName || m.teamA.name)} <small>v</small> ${esc(m.teamB.shortName || m.teamB.name)}</div><div class="lines"><span>${esc(stats.statusText || stats.tossText || 'Not started')}</span></div>`;
      else {
        const part = c.partnerships.length && c.partnerships[c.partnerships.length - 1].current ? c.partnerships[c.partnerships.length - 1] : null;
        const prev = stats.innings.filter(i => i.index !== ci).slice(-1)[0];
        const chip = l => `<span class="${/W/.test(l) ? 'w' : l === '4' ? 'b4' : l === '6' ? 'b6' : ''}">${esc(l)}</span>`;
        const over = (c.thisOver || []).map(b => typeof b === 'string' ? b : b && (b.label || b.text) || '').filter(Boolean);
        sc.innerHTML = `<div class="big"><small>${esc(c.battingTeamShort || c.battingTeamName)}</small>${esc(dash(c.score))}</div>
          <div class="ov">OVERS <b>${esc(c.overs)}</b>${c.maxOvers ? ' / ' + esc(c.maxOvers) : ''}</div>
          <div class="lines">${c.target != null ? `<span class="need">${esc(stats.statusText)}</span>` : ''}<span>CRR <b>${esc(c.runRate)}</b>${c.target != null ? ` · RRR <b>${esc(c.requiredRate)}</b>` : c.projectedScore ? ` · PROJECTED <b>${esc(c.projectedScore)}</b>` : ''}${part ? ` · PARTNERSHIP <b>${part.runs}</b> (${part.balls})` : ''}</span>
            ${over.length ? `<span class="chips">${over.map(chip).join('')}</span>` : ''}</div>
          ${prev ? `<div class="other">${esc(prev.battingTeamShort || prev.battingTeamName)}<b>${esc(dash(prev.score))}</b>${esc(prev.overs)} OV</div>` : ''}`;
      }
      // current innings: batting and bowling
      const nameCell = (id, tv, extra) => {
        const p = CG.team('A').players.concat(CG.team('B').players).find(x => x.id === id) || {};
        const full = String(p.name || tv || '').trim(), sur = String(tv || full.split(' ').slice(-1)[0] || '').toUpperCase();
        const first = full.toUpperCase().endsWith(sur) ? full.slice(0, full.length - sur.length).trim() : full.split(' ').slice(0, -1).join(' ');
        return `<td class="nm"><i>${esc(first.toUpperCase())}</i> <b>${esc(sur)}</b>${extra ? `<span class="st">${esc(extra)}</span>` : ''}</td>`;
      };
      const sb = (id, label, params) => def(id) ? `<button class="sb" data-g="${id}" data-hk="${esc(`g:${id}:${label}:${params.playerId || ''}`)}" data-name="${esc(label)}" data-params='${esc(JSON.stringify(params))}'>${label}</button>` : '';
      const tb = $('#t-bat', el), tw = $('#t-bowl', el);
      tb.innerHTML = `<h4>CURRENT INNINGS - <b>BATTING</b> <span class="st"></span></h4>`;
      tw.innerHTML = `<h4>CURRENT INNINGS - <b>BOWLING</b> <span class="st"></span></h4>`;
      if (c) {
        tb.insertAdjacentHTML('beforeend', `<table><tr><th>NAME</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th></th><th></th></tr>${c.batting.concat(c.yetToBat).map(b => {
          const dnb = b.status === 'dnb';
          return `<tr class="${b.status === 'batting' ? 'on' : ''} ${b.status === 'out' ? 'out' : ''}">${nameCell(b.playerId, b.tvName, b.onStrike ? '▶' : '')}
            <td>${dnb ? 0 : b.runs}${b.status === 'batting' ? '*' : ''}</td><td>${dnb ? 0 : b.balls}</td><td>${dnb ? 0 : b.fours}</td><td>${dnb ? 0 : b.sixes}</td>
            <td class="b">${dnb ? '' : sb('batter_lt', 'STATS', { playerId: b.playerId, innings: ci })}</td><td class="b">${sb('player_lt', 'LT', { playerId: b.playerId })}</td></tr>`;
        }).join('')}
          <tr class="fow"><td colspan="7"><span>FOW:</span> ${c.fow.length ? c.fow.map(f => `<b>${esc(f.score)}</b><small>${esc(f.over)}</small>`).join(' ') : '–'}</td></tr>
          <tr class="tot"><td></td>${['runs', 'balls', 'fours', 'sixes'].map(k => `<td>${c.batting.reduce((n, b) => n + (Number(b[k]) || 0), 0)}</td>`).join('')}<td></td><td></td></tr></table>`);
        const rows = c.bowling;                                  // only those who have bowled (1.21.9)
        tw.insertAdjacentHTML('beforeend', `<table><tr><th>NAME</th><th>O</th><th>M</th><th>R</th><th>W</th><th>ECON</th><th></th><th></th></tr>${rows.map(b => `<tr class="${b.current ? 'on' : ''}">${nameCell(b.playerId, b.tvName, b.current ? '●' : '')}
            <td>${b.none ? 0 : b.overs}</td><td>${b.none ? 0 : b.maidens}</td><td>${b.none ? 0 : b.runs}</td><td>${b.none ? 0 : b.wickets}</td><td>${b.none ? '0.00' : b.economy}</td>
            <td class="b">${b.none ? '' : sb('bowler_lt', 'STATS', { playerId: b.playerId, innings: ci })}</td><td class="b">${sb('player_lt', 'LT', { playerId: b.playerId })}</td></tr>`).join('')}</table>`);
      } else { tb.insertAdjacentHTML('beforeend', '<p class="small muted">No innings yet.</p>'); tw.insertAdjacentHTML('beforeend', '<p class="small muted">No innings yet.</p>'); }
      // timeline (1.21.9): wickets, fours and sixes of the innings along its length
      const tl = $('#gc-tl', el);
      if (c) {
        const bpo = m.ballsPerOver || 6, evs = [];
        let at = 0;
        (c.overList || []).forEach(o => { let n = 0; (o.balls || []).forEach(l => { const legal = !/wd|nb/.test(l); const pos = (o.over - 1) * bpo + n; if (/W/.test(l)) evs.push(['w', 'W', pos, o.over, n]); else if (/^(4|6)$/.test(l)) evs.push(['b', l, pos, o.over, n]); if (legal) n++; }); at = Math.max(at, (o.over - 1) * bpo + n); });
        const len = Math.max(c.maxBalls || 0, at, 1);
        let last = -9, up = false;      // two events close together: the second one sits above
        tl.innerHTML = `<span class="tl-l">TIMELINE:</span><div class="tl-line">${evs.map(([k, l, pos, ov, n]) => { const x = pos / len * 100; up = x - last < 1.6 ? !up : false; last = x; return `<span class="${k}${up ? ' up' : ''}" style="left:${x.toFixed(2)}%" title="Over ${ov - 1}.${n + 1}">${esc(l)}</span>`; }).join('')}<i style="left:${(at / len * 100).toFixed(2)}%"></i>${Array.from({ length: Math.floor(len / bpo) }, (_, o) => `<em class="${(o + 1) % 5 ? '' : 'five'}" style="left:${((o + 1) * bpo / len * 100).toFixed(2)}%" title="End of over ${o + 1}">${(o + 1) % 5 ? '' : `<span>${o + 1}</span>`}</em>`).join('')}</div>`;
      } else tl.remove();
      // the score bar: variant (large / mini) and label (the line under the score)
      const bugE = () => st().gfx.onAir.find(x => x.graphicId === 'scorebug' && !x.preview);
      // the size on air comes from the server (lower thirds turn the bar mini by themselves, 1.21.14); off air it is the one chosen
      const size = () => (bugE() && st().gfx.bugSize) || CG.store.get('bugSize', 'large');
      const bugSeg = $('.gc-bug', el), on = bugE();
      bugSeg.classList.toggle('pgm', !!on);
      $('#bug-st', el).textContent = on ? `CRICKET ${size().toUpperCase()} SCOREBAR ON AIR` : 'OFF AIR';
      $('#bug-to', el).classList.toggle('on', !!on);
      $('#bug-var', el).value = size();
      $('#bug-to', el).onclick = () => {
        const e = bugE(), v = ($('#bug-var') || {}).value || size();
        CG.store.set('bugSize', v);
        if (e) CG.gfx('invoke', { key: e.key, method: v });
        else CG.gfx('show', { id: 'scorebug', params: v === 'mini' ? { size: 'mini' } : {}, overrides: {}, preview: false });   // mini: straight in as the mini bar
      };
      $('#bug-out', el).onclick = () => CG.gfx('hide', { id: 'scorebug' });
      $('#bug-var', el).onchange = e => { CG.store.set('bugSize', e.target.value); const x = bugE(); if (x) CG.gfx('invoke', { key: x.key, method: e.target.value }); renderCenter(); };
      const o = m.officials;
      const strips = [
        ['MATCH SITUATION', stats.statusText],
        ['DLS PAR', stats.dls && stats.dls.par != null && m.dls.enabled && stats.currentIndex === 1 ? stats.dls.parText : ''],
        ['DLS TARGET', stats.dls && stats.dls.applied ? stats.dls.targetText : ''],
        ['TOSS', stats.tossText],
        ['VENUE', [m.venue, m.city].filter(Boolean).length ? `LIVE FROM ${[m.venue, m.city].filter(Boolean).join(', ')}`.toUpperCase() : ''],
        ['MATCH', `${m.teamA.name} V ${m.teamB.name}`.toUpperCase()],
        ['TOURNAMENT', (m.tournament + (m.matchNumber ? ` · MATCH ${m.matchNumber}` : '')).toUpperCase()],
        ['UMPIRES', o.umpire1 || o.umpire2 ? `UMPIRES: ${o.umpire1} & ${o.umpire2}`.toUpperCase() : ''],
        ['PARTNERSHIP', c && c.partnerships.length && c.partnerships[c.partnerships.length - 1].current ? `PARTNERSHIP ${c.partnerships[c.partnerships.length - 1].runs} (${c.partnerships[c.partnerships.length - 1].balls})` : ''],
        // 1.21.15: required and current rate on their own or together
        ['CURRENT RATE', c ? `CURRENT RATE ${c.runRate}` : ''],
        ['REQUIRED RATE', c && c.target != null ? `REQUIRED RATE ${c.requiredRate}` : ''],
        ['REQUIRED + CURRENT RATE', c && c.target != null ? `REQUIRED RATE ${c.requiredRate}  ·  CURRENT RATE ${c.runRate}` : ''],
        ['RUN RATE + PROJECTED', c && c.target == null && c.projectedScore ? `RUN RATE ${c.runRate}  ·  PROJECTED ${c.projectedScore}` : ''],
        ['LAST WICKET', c && c.fow.length ? (() => { const f = c.fow[c.fow.length - 1]; return `LAST WICKET: ${f.name} ${f.playerRuns}  ·  ${f.wicket}-${f.score} (${f.over})`; })() : ''],
        ['COMMENTATORS', (m.commentators || []).length ? `COMMENTARY: ${m.commentators.join(' & ')}`.toUpperCase() : ''],
        ['DRINKS', 'DRINKS BREAK'], ['STRATEGIC TIME OUT', 'STRATEGIC TIME OUT'], ['REVIEW', 'REVIEW'],
      ].filter(x => x[1]);
      // 1.21.15: a real drop-down (every option always there) and typed text that only goes on air with UPDATE
      const pick = $('#bug-pick', el), lab = $('#bug-label', el), cur = s.gfx.moment ? '' : (s.gfx.strip || '');
      const opts = [['', 'AUTOMATIC – LAST WICKET / PARTNERSHIP']].concat(strips.map(([l, t]) => [t, l + ': ' + t]));
      if (cur && !opts.some(o => o[0] === cur)) opts.push([cur, 'TYPED: ' + cur]);
      pick.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
      pick.value = cur;
      pick.onchange = () => { bugDraft = null; CG.gfx('strip', { text: pick.value }); };
      lab.value = bugDraft != null ? bugDraft : '';
      lab.oninput = () => { bugDraft = lab.value; };
      const setLabel = () => { const t = lab.value.trim(); bugDraft = null; CG.gfx('strip', { text: t }); lab.value = ''; };
      $('#bug-set', el).onclick = setLabel;
      lab.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); setLabel(); lab.blur(); } };
      const au = $('#bug-auto', el); au.checked = s.gfx.autoStrip !== false; au.onchange = () => CG.gfx('autoStrip', { enabled: au.checked });
      $('#bug-moment', el).textContent = s.gfx.moment ? 'ON AIR: ' + s.gfx.moment : '';
      return el;
    },

    match() {
      const el = h(`<div><div class="panel"><h4>Match graphics</h4></div></div>`);
      const p = el.firstElementChild;
      p.appendChild(inningsPicker());
      p.appendChild(h(groupButtons('Match', { innings: viewInnings })));
      p.appendChild(h(`<p class="small muted">Manhattan uses the innings selected above. Worm always shows both innings.</p>`));
      return el;
    },

    batting() {
      const s = st(), el = h(`<div></div>`);
      el.appendChild(inningsPicker());
      const inn = s.stats.innings[viewInnings];
      el.appendChild(h(`<div class="panel"><h4>Batting graphics</h4>${groupButtons('Batting', { innings: viewInnings })}</div>`));
      const tbl = h(`<div class="panel"><h4>${inn ? esc(inn.battingTeamName) + ' – click a batter for a lower third' : 'No innings'}</h4><table class="t"></table></div>`);
      if (inn) {
        const t = $('table', tbl);
        t.innerHTML = `<tr><th>Batter</th><th></th><th class="n">R</th><th class="n">B</th><th class="n">4s</th><th class="n">6s</th><th class="n">SR</th><th></th></tr>`;
        inn.batting.concat(inn.yetToBat).forEach(b => {
          const tr = h(`<table><tr class="click ${b.status === 'batting' ? 'hl' : ''} ${b.status === 'out' ? 'out' : ''}">
            <td>${b.onStrike ? '▶ ' : ''}<b>${esc(b.tvName)}</b></td><td class="how">${esc(b.status === 'dnb' ? 'yet to bat' : b.howOut)}</td>
            <td class="n"><b>${b.status === 'dnb' ? '' : b.runs}</b></td><td class="n">${b.status === 'dnb' ? '' : b.balls}</td><td class="n">${b.status === 'dnb' ? '' : b.fours}</td><td class="n">${b.status === 'dnb' ? '' : b.sixes}</td><td class="n">${b.status === 'dnb' ? '' : b.strikeRate}</td>
            <td class="n"><button class="btn sm" data-pl="${b.playerId}">Name LT</button></td></tr></table>`).querySelector('tr');
          tr.onclick = e => {
            if (e.target.closest('[data-pl]')) select('player_lt', { playerId: b.playerId });
            else select('batter_lt', { playerId: b.playerId, innings: viewInnings });
          };
          tr.ondblclick = () => take();
          if (sel && sel.id === 'batter_lt' && sel.params.playerId === b.playerId) tr.classList.add('sel');
          t.appendChild(tr);
        });
      }
      el.appendChild(tbl);
      return el;
    },

    bowling() {
      const s = st(), el = h(`<div></div>`);
      el.appendChild(inningsPicker());
      const inn = s.stats.innings[viewInnings];
      el.appendChild(h(`<div class="panel"><h4>Bowling graphics</h4>${groupButtons('Bowling', { innings: viewInnings })}</div>`));
      const tbl = h(`<div class="panel"><h4>${inn ? esc(inn.bowlingTeamName) + ' – click a bowler for a lower third' : 'No innings'}</h4><table class="t"></table></div>`);
      if (inn) {
        const t = $('table', tbl);
        t.innerHTML = `<tr><th>Bowler</th><th class="n">O</th><th class="n">M</th><th class="n">R</th><th class="n">W</th><th class="n">Econ</th><th class="n">Dots</th></tr>`;
        const bowled = new Set(inn.bowling.map(b => b.playerId));
        const rows = inn.bowling.concat(CG.team(inn.bowlingTeam).players.filter(p => !bowled.has(p.id)).map(p => ({ playerId: p.id, tvName: p.tvName || p.name, none: true })));
        rows.forEach(b => {
          const tr = h(`<table><tr class="click ${b.current ? 'hl' : ''}"><td>${b.current ? '▶ ' : ''}<b>${esc(b.tvName)}</b></td>
            ${b.none ? '<td colspan="6" class="how">has not bowled</td>' : `<td class="n">${b.overs}</td><td class="n">${b.maidens}</td><td class="n">${b.runs}</td><td class="n"><b>${b.wickets}</b></td><td class="n">${b.economy}</td><td class="n">${b.dots}</td>`}</tr></table>`).querySelector('tr');
          tr.onclick = () => select('bowler_lt', { playerId: b.playerId, innings: viewInnings });
          tr.ondblclick = () => take();
          if (sel && sel.id === 'bowler_lt' && sel.params.playerId === b.playerId) tr.classList.add('sel');
          t.appendChild(tr);
        });
      }
      el.appendChild(tbl);
      return el;
    },

    teams() {
      const m = st().match, el = h(`<div></div>`);
      const pick = h(`<div class="row" style="margin-bottom:10px"><span class="muted">Team:</span>
        <button class="btn sm ${viewTeam === 'A' ? 'on' : ''}" data-t="A">${esc(m.teamA.name)}</button>
        <button class="btn sm ${viewTeam === 'B' ? 'on' : ''}" data-t="B">${esc(m.teamB.name)}</button></div>`);
      $$('[data-t]', pick).forEach(b => b.onclick = () => { viewTeam = b.dataset.t; renderCenter(); });
      el.appendChild(pick);
      el.appendChild(h(`<div class="panel"><h4>Team graphics</h4>${groupButtons('Teams', { team: viewTeam })}</div>`));
      const t = CG.team(viewTeam);
      const list = h(`<div class="panel"><h4>Squad – click a player for a name lower third</h4><table class="t"><tr><th>#</th><th>Name</th><th>TV name</th><th>Role</th></tr></table></div>`);
      const tbl = $('table', list);
      t.players.forEach((p, i) => {
        const tr = h(`<table><tr class="click"><td class="muted">${i + 1}</td><td><b>${esc(p.name)}</b>${p.captain ? ' (c)' : ''}${p.keeper ? ' †' : ''}</td><td>${esc(p.tvName)}</td><td class="muted">${esc(p.role)}</td></tr></table>`).querySelector('tr');
        tr.onclick = () => select('player_lt', { playerId: p.id });
        tr.ondblclick = () => take();
        if (sel && sel.id === 'player_lt' && sel.params.playerId === p.id) tr.classList.add('sel');
        tbl.appendChild(tr);
      });
      if (!t.players.length) tbl.appendChild(h('<table><tr><td colspan="4" class="muted">No players. Add the squad in the Stats surface → Teams.</td></tr></table>').querySelector('tr'));
      el.appendChild(list);
      return el;
    },

    sofficials() {
      const su = (st().sport && st().sport.setup) || {}, offs = Sports.officialsOf(su), t = su.teams || { A: {}, B: {} };
      return h(`<div><div class="panel"><h4>Officials & commentators</h4>${groupButtons('Sport Officials')}</div>
        <div class="panel"><h4>Names (edit in the scorer → Setup, or on the match in RFP Manager)</h4>
          <table class="t">
            ${offs.map(o => `<tr><td class="muted">${esc(o.role)}</td><td>${esc(o.name) || '<span class="muted">–</span>'}</td></tr>`).join('')}
            <tr><td class="muted">Commentators</td><td>${esc((su.commentators || []).join(', ')) || '<span class="muted">–</span>'}</td></tr>
            <tr><td class="muted">Coaches</td><td>${esc(t.A.coach || '')} (${esc(t.A.short || '')}) · ${esc(t.B.coach || '')} (${esc(t.B.short || '')})</td></tr>
          </table></div></div>`);
    },

    // Competition (1.21.14): the tournament and this match's boundaries, the standings and the DRS timer
    competition() {
      const comp = (st().match && st().match.tournament) || '';
      return h(`<div><div class="panel"><h4>Competition${comp ? ` <span class="small muted">${esc(comp)}</span>` : ''}</h4>
        <div class="gbtns">${['tour_fours', 'tour_sixes', 'match_sixes', 'match_fours', 'standings_mini', 'standings_fs', 'drs_timer'].map(id => gbtn(id, id === 'standings_fs' ? { label: 'Fullscreen Standings' } : {})).join('')}</div>
        <p class="small muted">The tournament numbers add up every match of the competition scored in RFP Manager, this one live. A lower third turns a large score bar mini while it is on, and the bar grows back when the last one goes off.</p></div></div>`);
    },

    officials() {
      const m = st().match, o = m.officials;
      return h(`<div><div class="panel"><h4>Officials & commentators</h4>${groupButtons('Officials')}</div>
        <div class="panel"><h4>Names (edit in Stats → Match Setup)</h4>
          <table class="t">
            <tr><td class="muted">Umpires</td><td>${esc(o.umpire1)} &amp; ${esc(o.umpire2)}</td></tr>
            <tr><td class="muted">TV umpire</td><td>${esc(o.tvUmpire)}</td></tr>
            <tr><td class="muted">4th umpire</td><td>${esc(o.fourthUmpire)}</td></tr>
            <tr><td class="muted">Referee</td><td>${esc(o.referee)}</td></tr>
            <tr><td class="muted">Commentators</td><td>${esc((m.commentators || []).join(', '))}</td></tr>
            <tr><td class="muted">Coaches</td><td>${esc(m.teamA.coach)} (${esc(m.teamA.shortName)}) · ${esc(m.teamB.coach)} (${esc(m.teamB.shortName)})</td></tr>
          </table></div></div>`);
    },

    custom() {
      const s = st();
      const el = h(`<div class="grid cols-2">
        <div class="panel"><h4>Caption presets <span class="sp"></span><span class="small muted">click = load into Custom LT</span></h4>
          <div class="row" style="margin-bottom:8px"><input type="text" id="cap-search" class="grow" placeholder="Search…"></div>
          <div class="captions" id="caps"></div>
          <hr>
          <div class="stack">
            <input type="text" id="cap-l1" data-rich placeholder="Line 1 (Ctrl+B bold, Ctrl+I italic)">
            <input type="text" id="cap-l2" data-rich placeholder="Line 2 (optional)">
            <div class="row"><button class="btn" id="cap-add">Add preset</button></div>
          </div>
        </div>
        <div><div class="panel"><h4>Custom graphics</h4>${groupButtons('Custom')}
          <p class="small muted">Select a custom graphic, then type in the Data panel on the right (orange fields), then TAKE.</p></div>
        ${(() => {
          const ps = ((st() && st().presets) || []).filter(p => def(p.graphic));
          return ps.length ? `<div class="panel" style="margin-top:12px"><h4>Presets</h4><div class="gbtns">${ps.map(p => `<button class="gbtn" data-preset="${esc(p.id)}" title="${esc(def(p.graphic).name)}"><span class="kind">PRESET</span><span class="nm">${esc(p.name)}</span><span class="ds">${esc(def(p.graphic).name)}</span></button>`).join('')}</div>
            <p class="small muted">A preset is a graphic with its values already filled in. Make one with "Save as preset" above the Data fields.</p></div>` : '';
        })()}
        ${(() => {
          const groups = [...new Set(CG.catalog.filter(g => g.user && !g.hidden).map(g => g.group))].sort((a, b) => (CG.catalog.some(g => g.group === b && g.activeTheme) - CG.catalog.some(g => g.group === a && g.activeTheme)) || (a === 'My templates') - (b === 'My templates') || a.localeCompare(b));
          if (!groups.length) return `<div class="panel" style="margin-top:12px"><h4>My templates <span class="sp"></span><a class="btn sm" href="/#/templates">Manage templates ↗</a></h4><p class="small muted">Templates and themes loaded from your template folder appear here. Load them in RFP Manager → Templates.</p></div>`;
          return groups.map((g, i) => `<div class="panel" style="margin-top:12px"><h4>${esc(g)} ${CG.catalog.some(x => x.group === g && x.activeTheme) ? '<span class="badge live">THIS COMPETITION</span>' : ''}<span class="sp"></span>${i === 0 ? '<a class="btn sm" href="/#/templates">Manage templates ↗</a>' : ''}</h4>${groupButtons(g)}${(n => n ? `<p class="small muted" style="margin:8px 0 0">${n} hidden · <a href="/#/templates">show or hide buttons ↗</a></p>` : '')(CG.catalog.filter(x => x.group === g && x.hidden).length)}</div>`).join('')
            + '<p class="small muted">Select one, change its fields in the Data panel on the right (orange), then TAKE. Linked fields follow the match by themselves.</p>';
        })()}</div>
      </div>`);
      $$('[data-preset]', el).forEach(b => b.onclick = e => { e.stopPropagation(); const p = (st().presets || []).find(x => x.id === b.dataset.preset); if (p) applyPreset(p); });
      const caps = $('#caps', el);
      const draw = () => {
        const q = $('#cap-search', el).value.toLowerCase();
        caps.innerHTML = '';
        s.captions.forEach((c, i) => {
          if (q && !(c.line1 + ' ' + c.line2).toLowerCase().includes(q)) return;
          const it = h(`<div class="caption"><div><div class="l1">${richHtml(c.line1)}</div>${c.line2 ? `<div class="l2">${richHtml(c.line2)}</div>` : ''}</div><button class="btn sm ghost" title="Delete">✕</button></div>`);
          it.onclick = e => {
            if (e.target.closest('button')) {
              const list = s.captions.slice(); list.splice(i, 1);
              CG.gfx('captions', { list });
              return;
            }
            select('custom_lt', {}, { line1: c.line1, line2: c.line2 });
          };
          it.ondblclick = () => take();
          caps.appendChild(it);
        });
      };
      $('#cap-search', el).oninput = draw;
      $('#cap-add', el).onclick = () => {
        const l1 = $('#cap-l1', el).value.trim(), l2 = $('#cap-l2', el).value.trim();
        if (!l1) return;
        CG.gfx('captions', { list: s.captions.concat([{ line1: l1, line2: l2 }]) });
        $('#cap-l1', el).value = ''; $('#cap-l2', el).value = '';
      };
      draw();
      return el;
    },

    // ------------------------------------------------------------ other sports
    smain() {
      const s = st(), v = CG.sportView();
      const bugOn = s.gfx.onAir.some(e => e.graphicId === 'sport_bug' && !e.preview);
      const timed = v && (v.kind === 'timed' || v.kind === 'athletics');
      const el = h(`<div>
        <div class="panel">
          <h4>Score bug <span class="sp"></span>${bugOn ? '<span class="badge live">ON AIR</span>' : ''}</h4>
          <div class="row">
            <button class="btn lg danger" data-bug="show">TAKE BUG</button>
            <button class="btn lg primary" data-bug="update">UPDATE</button>
            <button class="btn lg" data-bug="hide">OUT</button>
            <span class="grow"></span>
            <label class="chk"><input type="checkbox" id="auto-wipes" ${s.gfx.autoWipes ? 'checked' : ''}> Auto wipes (try, goal, ace, home run…)</label>
          </div>
          <p class="small muted" style="margin:8px 0 0">${v ? `${esc(v.name)} · ${esc(v.periodLabel)} · ${esc(v.status)}` : 'No sport event yet – open the Sports scorer and press MAKE LIVE EVENT.'}</p>
          <div class="gbtns" style="margin-top:8px">${gbtn('sport_bug')}${gbtn('sport_clock')}</div>
        </div>
        ${timed ? `<div class="panel"><h4>Clock (from the scorer)</h4><div class="row"><span style="font-size:40px;font-weight:800" class="mono" data-sclock="game">--:--</span>
          ${v.clock.shot ? '<span style="font-size:30px;font-weight:800;color:#ff9b9e" class="mono" data-sclock="shot">--</span>' : ''}
          <span class="grow"></span><button class="btn" id="ck-t">Start / stop</button></div>
          <p class="small muted" style="margin:6px 0 0">Templates tick the clock themselves; data is only re-sent when the scorer starts, stops or changes it.</p></div>` : ''}
        <div class="panel"><h4>Quick graphics</h4>${groupButtons('Sport Main')}</div>
      </div>`);
      $$('[data-bug]', el).forEach(b => b.onclick = () => CG.gfx(b.dataset.bug, { id: 'sport_bug' }));
      $('#auto-wipes', el).onchange = e => CG.gfx('autoWipes', { enabled: e.target.checked });
      const ck = $('#ck-t', el); if (ck) ck.onclick = () => CG.send('sport', 'clock', { name: 'game', action: 'toggle' }).catch(() => { });
      return el;
    },

    sscores() {
      const v = CG.sportView();
      const el = h(`<div><div class="panel"><h4>Scores & stats graphics</h4>${groupButtons('Sport Scores')}</div>
        <div class="panel"><h4>Statistics with team badges</h4>${groupButtons('Sport Stats')}
          <p class="small muted">Stat comparison and Player stats: choose the statistic or player in the panel on the right, then TAKE. They update themselves while on air.</p></div></div>`);
      if (v) {
        el.appendChild(h(`<div class="panel"><h4>${esc(v.table.title)}</h4><table class="t"><tr><th></th>${v.table.cols.map(c => `<th class="n">${esc(c)}</th>`).join('')}<th class="n">T</th></tr>
          ${['A', 'B'].map(k => `<tr><td><b>${esc(v.teams[k].short)}</b></td>${v.table[k].map(c => `<td class="n">${esc(c)}</td>`).join('')}<td class="n"><b>${esc(v.score[k])}</b></td></tr>`).join('')}</table></div>`));
        el.appendChild(h(`<div class="panel"><h4>Team stats</h4><table class="t"><tr><th>Stat</th><th class="n">${esc(v.teams.A.short)}</th><th class="n">${esc(v.teams.B.short)}</th></tr>
          ${v.teamStats.map(x => `<tr><td>${esc(x.label)}</td><td class="n">${esc(x.a)}</td><td class="n">${esc(x.b)}</td></tr>`).join('')}</table></div>`));
        el.appendChild(h(`<div class="panel"><h4>Latest events</h4><table class="t">${v.timeline.slice(-10).reverse().map(e => `<tr><td class="mono muted">${esc(e.ct || '')}</td><td>${e.team ? esc(v.teams[e.team].short) : ''}</td><td>${esc(e.text)}</td></tr>`).join('') || '<tr><td class="muted">—</td></tr>'}</table></div>`));
      }
      return el;
    },

    steams() {
      const v = CG.sportView();
      const el = h(`<div></div>`);
      const pick = h(`<div class="row" style="margin-bottom:10px"><span class="muted">Team:</span>
        <button class="btn sm ${viewTeam === 'A' ? 'on' : ''}" data-t="A">${esc(v ? v.teams.A.name : 'A')}</button>
        <button class="btn sm ${viewTeam === 'B' ? 'on' : ''}" data-t="B">${esc(v ? v.teams.B.name : 'B')}</button></div>`);
      $$('[data-t]', pick).forEach(b => b.onclick = () => { viewTeam = b.dataset.t; renderCenter(); });
      el.appendChild(pick);
      el.appendChild(h(`<div class="panel"><h4>Team graphics</h4>${groupButtons('Sport Teams', { team: viewTeam })}</div>`));
      const list = h(`<div class="panel"><h4>Players – click for a name lower third</h4><table class="t"><tr><th>No.</th><th>Name</th><th>Position</th><th>Today</th></tr></table></div>`);
      const tbl = $('table', list);
      (v ? v.players.filter(p => p.team === viewTeam) : []).forEach(p => {
        const tr = h(`<table><tr class="click"><td class="muted">${esc(p.number)}</td><td><b>${esc(p.tvName)}</b></td><td class="muted">${esc(p.position)}</td><td>${esc(p.statsText)}</td></tr></table>`).querySelector('tr');
        tr.onclick = () => select('sport_player_lt', { playerId: p.id });
        tr.ondblclick = () => take();
        if (sel && sel.id === 'sport_player_lt' && sel.params.playerId === p.id) tr.classList.add('sel');
        tbl.appendChild(tr);
      });
      el.appendChild(list);
      return el;
    },

    sath() {
      const v = CG.sportView();
      const el = h(`<div><div class="panel"><h4>Athletics graphics</h4>${groupButtons('Athletics')}</div></div>`);
      const c = v && v.extra.current;
      if (c) {
        const rows = (c.hasResults ? c.results : c.startlist);
        const tbl = h(`<div class="panel"><h4>${esc(c.name)} ${esc(c.round || '')}${c.area ? ' · ' + esc(c.area) : ''} – ${c.hasResults ? 'results' : 'start list'} (click an athlete for a lower third)</h4><table class="t"><tr><th>Pos</th><th>Lane</th><th>Athlete</th><th>Team</th><th>Result</th></tr></table></div>`);
        rows.forEach(r => {
          const tr = h(`<table><tr class="click"><td>${esc(r.rank || '')}</td><td>${esc(r.lane)}</td><td><b>${esc(r.tvName)}</b></td><td class="muted">${esc(r.team)}</td><td>${esc(r.result)} ${esc(r.note)}</td></tr></table>`).querySelector('tr');
          tr.onclick = () => select('ath_athlete_lt', { playerId: r.id });
          tr.ondblclick = () => take();
          $('table', tbl).appendChild(tr);
        });
        el.appendChild(tbl);
      }
      return el;
    },

    // RFP Manager: which match is on air, plus production graphics that work with or without a match.
    // Weather (1.26.0): the weather at the venue live, the lightning watch and the weather graphics with the version
    weather() {
      const s = st(), w = s.weather, l = s.lightning, r = s.rfp || {}, v = (w && w.values) || {};
      const cell = (label, value, sub) => `<div class="wxc"><small>${esc(label)}</small><b>${esc(value || '–')}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
      const ago = t => { if (!t) return ''; const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'just now' : m + ' min ago'; };
      const hm = t => t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      let wxHtml;
      if (!w || !w.venue) wxHtml = `<p class="muted">${r.onAirFixture ? 'The match on air has no venue: choose one on the Production tab.' : 'Put a match with a venue on air (Production tab) to see its weather.'}</p>`;
      else if (!w.on) wxHtml = `<p class="muted">${w.error ? esc(w.error) : 'Asking for the weather at the venue…'}</p>`;
      else {
        const hours = [1, 2, 3, 4, 5, 6].filter(i => v[`weather_h${i}_time`]);
        wxHtml = `<div class="wxnow">${v.weather_icon ? `<img src="${esc(v.weather_icon)}" alt="" onerror="this.remove()">` : ''}<div><b class="wxt">${esc(v.weather_temp)}</b><span class="wxd">${esc(v.weather_desc)}</span>
            <div class="small muted">Feels like ${esc(v.weather_feels || '–')} · today ${esc(v.weather_min || '–')} to ${esc(v.weather_max || '–')}</div></div></div>
          ${v.weather_alert ? `<div class="wxalert">⚠ ${esc(v.weather_alert)}</div>` : ''}
          <div class="wxgrid">${cell('Wind', v.weather_wind_kmh ? v.weather_wind_kmh + ' km/h' : '', [v.weather_wind_dir, v.weather_gust_kmh ? 'gusts ' + v.weather_gust_kmh + ' km/h' : ''].filter(Boolean).join(' · '))}
            ${cell('Rain chance', v.weather_rain_chance, v.weather_rain_mm && v.weather_rain_mm !== '0 mm' ? v.weather_rain_mm + ' in the last hour' : '')}
            ${cell('Humidity', v.weather_humidity)}${cell('Clouds', v.weather_clouds)}${cell('UV index', v.weather_uv)}${cell('Sunset', v.weather_sunset, v.weather_sunrise ? 'sunrise ' + v.weather_sunrise : '')}</div>
          ${hours.length ? `<table class="wxh"><tr><th></th>${hours.map(i => `<th>${esc(v[`weather_h${i}_time`])}</th>`).join('')}</tr>
            <tr><td>Temp</td>${hours.map(i => `<td><b>${esc(v[`weather_h${i}_temp`])}</b></td>`).join('')}</tr>
            <tr><td>Sky</td>${hours.map(i => `<td>${v[`weather_h${i}_icon`] ? `<img src="${esc(v[`weather_h${i}_icon`])}" alt="" title="${esc(v[`weather_h${i}_desc`])}" onerror="this.remove()">` : esc(v[`weather_h${i}_desc`])}</td>`).join('')}</tr>
            <tr><td>Rain</td>${hours.map(i => `<td>${esc(v[`weather_h${i}_rain`])}</td>`).join('')}</tr>
            <tr><td>Wind</td>${hours.map(i => `<td>${esc(v[`weather_h${i}_wind`])}</td>`).join('')}</tr></table>` : ''}
          <p class="small muted">Updated ${esc(v.weather_updated || '')} (asked again every 10 minutes while a match with a venue is on air)${w.error ? ' · last try: ' + esc(w.error) : ''}</p>`;
      }
      // the lightning watch
      let ltHtml;
      if (!l) ltHtml = '<p class="muted">The lightning watch runs on the production PC.</p>';
      else {
        const n = l.nearest, lvl = l.on ? l.level : 'off', LV = { off: 'OFF', clear: 'CLEAR', near: 'LIGHTNING IN THE AREA', warn: 'WARNING', danger: 'DANGER – PLAY SUSPENDED' };
        ltHtml = `<div class="ltrow"><span class="ltlvl ${lvl}">${LV[lvl] || lvl}</span><span class="sp"></span>
            <button class="btn ${l.on ? '' : 'on'}" id="lt-go">${l.on ? 'Stop the watch' : 'Start the lightning watch'}</button></div>
          ${l.on ? `<div class="wxgrid">${cell('Nearest strike', n ? n.km + ' km' : 'none', n ? [n.bearing, ago(n.at), n.type === 'IC' ? 'in cloud' : 'cloud to ground'].filter(Boolean).join(' · ') : 'within 100 km')}
              ${cell('Strikes', String(l.count || 0), 'within 100 km, past minutes')}
              ${cell('All clear', l.allclear ? l.allclear.replace(/^All clear in /i, '') : (lvl === 'danger' || lvl === 'warn' ? '' : 'now'), l.allClearAt ? 'at ' + hm(l.allClearAt) : '')}
              ${cell('Checks', l.checked ? hm(l.checked) : '–', l.next ? 'next ' + hm(l.next) : '')}</div>
            ${(l.strikes || []).length ? `<table class="wxh"><tr><th>Closest strikes</th><th>km</th><th>Direction</th><th>When</th><th>Type</th></tr>${l.strikes.map(x => `<tr><td></td><td><b>${esc(x.km)}</b></td><td>${esc(x.bearing)}</td><td>${esc(ago(x.at))}</td><td>${x.type === 'IC' ? 'in cloud' : 'to ground'}</td></tr>`).join('')}</table>` : ''}` : ''}
          ${l.error ? `<p class="lterr">${esc(l.errorAt ? 'Last check failed at ' + hm(l.errorAt) + ': ' + l.error + (l.on ? '. Trying again in a minute.' : '') : l.error)}</p>` : ''}
          <p class="small muted">${l.cfg ? `Warning within ${esc(l.cfg.warnKm)} km, danger within ${esc(l.cfg.dangerKm)} km, all clear ${esc(l.cfg.clearMin)} min after the last close strike, checked every ${esc(l.cfg.everyMin)} min. ` : ''}A banner and a beep come up on every tab when it gets close. Distances and key: <a href="/#/settings" target="_blank">Settings → Production team → Weather ↗</a></p>`;
      }
      const ver = s.gfx.weatherVersion || 'auto';
      const el = h(`<div>
        <div class="panel"><h4>Weather <b>${esc((v.weather_venue || '') + (v.weather_city ? ' · ' + v.weather_city : ''))}</b><span class="sp"></span>${w && w.venue ? '<button class="btn sm" id="wx-refresh">Refresh</button>' : ''}</h4>${wxHtml}</div>
        <div class="panel"><h4>Map</h4><div id="wxm-slot"></div></div>
        <div class="panel"><h4>Lightning watch</h4>${ltHtml}</div>
        <div class="panel"><h4>Weather graphics</h4>
          <div class="row" style="margin-bottom:10px"><label class="muted" for="wx-ver">Weather bar version</label>
            <select id="wx-ver"><option value="auto" ${ver === 'auto' ? 'selected' : ''}>Automatic: MAX / MIN before the match, FEELS LIKE once it is live</option>
              <option value="day" ${ver === 'day' ? 'selected' : ''}>MAX / MIN (the day)</option><option value="now" ${ver === 'now' ? 'selected' : ''}>FEELS LIKE (now)</option></select></div>
          ${groupButtons('Weather')}
          <div class="gbtns" style="margin-top:10px">${['status_weather', 'status_rain', 'status_lightning'].map(id => gbtn(id)).join('')}</div>
          <p class="small muted">The weather bar changes over straight away when you pick another version while it is on air.</p></div>
      </div>`);
      if (w && w.venue) $('#wxm-slot', el).appendChild(weatherMap(w, l)); else $('#wxm-slot', el).appendChild(h('<p class="muted">Put a match with a venue on air to see the map.</p>'));
      $('#wx-ver', el).onchange = e => CG.gfx('weatherVersion', { version: e.target.value }).then(() => CG.toast('Weather bar: ' + e.target.selectedOptions[0].textContent.split(':')[0], 'ok')).catch(err => CG.toast(err.message, 'err'));
      const rf = $('#wx-refresh', el); if (rf) rf.onclick = () => { rf.disabled = true; CG.gfx('weatherRefresh', {}).then(() => CG.toast('Weather updated', 'ok')).catch(err => { rf.disabled = false; CG.toast(err.message, 'err'); }); };
      const go = $('#lt-go', el);
      if (go) go.onclick = () => { const on = !(st().lightning || {}).on; go.disabled = true; CG.gfx('lightning', { enabled: on }).then(() => CG.toast(on ? 'Lightning watch on' : 'Lightning watch off', 'ok')).catch(e => { go.disabled = false; CG.toast(e.message, 'err'); }); };
      return el;
    },

    production() {
      const s = st(), r = s.rfp || {};
      const el = h(`<div>
        ${mode() === 'cricket' ? `<div class="panel" data-seg data-nofold><h4>ALL MATCH GRAPHICS <span class="st">OFF AIR</span></h4>${groupButtons('Match', { innings: s.stats.currentIndex })}</div>
        <div class="panel" data-nofold><h4>MATCH IN THE STREAM</h4><div class="gc-more">
          <button class="btn" data-strm="on" title="Starts this match's part of the production's stream (one stream key for the whole production)">▶ MATCH STARTS</button>
          <button class="btn" data-strm="off" title="Ends this match's part of the stream">■ MATCH ENDS</button>
          <span>also by itself when the scorer starts / finishes the match</span></div></div>` : ''}
        <div class="panel"><h4>Match on air</h4>
          <div class="row"><select id="rfp-fx" class="grow"><option value="">${esc(r.name ? r.name : 'No match (captions, countdown and adverts only)')}</option></select>
          <a class="btn" href="/#/fixtures">Fixtures in RFP Manager ↗</a></div>
          <p class="small muted">Every screen opened without a match in its address (control, outputs, commentary, rundown monitor) follows this match.</p>
          ${r.venue ? `<div class="row" style="margin-top:10px"><label class="small" style="min-width:60px">VENUE</label><select id="rfp-venue" class="grow"></select>
          <a class="btn" href="/#/list/venue">Venues ↗</a></div>
          <p class="small muted">Saved on the match: the scorer, the venue lines on graphics, the weather and the lightning watch follow it.</p>` : ''}</div>
        <div class="panel"><h4>Theme <span class="sp"></span>${r.theme && r.theme.active ? `<span class="badge pp">${esc(r.theme.active.name)}</span>` : '<span class="small muted">standard graphics</span>'}</h4>
          <div class="row"><select id="rfp-theme" class="grow"><option value="" ${r.theme && !r.theme.choice ? 'selected' : ''}>Automatic: the competition's theme, else the team's default</option>
            <option value="none" ${r.theme && r.theme.choice === 'none' ? 'selected' : ''}>Standard graphics only</option>
            ${((r.theme && r.theme.themes) || []).map(t => `<option value="${esc(t.id)}" ${r.theme.choice === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
          <a class="btn" href="/#/templates">Templates ↗</a></div>
          <p class="small muted">With a theme in use, its graphics are listed first under Captions / Custom, and any built-in graphic it replaces plays the theme's template instead${r.theme && r.theme.active ? ` (${CG.catalog.filter(g => g.replacedBy).length} replaced now)` : ''}.</p></div>
        <div class="panel"><h4>Template triggers</h4>
          <label class="chk"><input type="checkbox" id="trig-on" ${s.gfx.triggersOn ? 'checked' : ''}> Let templates show, hide and update by themselves (${CG.catalog.filter(g => g.rules && g.rules.some(r => r.then !== 'set' && !r.off)).length} template${CG.catalog.filter(g => g.rules && g.rules.some(r => r.then !== 'set' && !r.off)).length === 1 ? '' : 's'} with triggers)</label>
          <p class="small muted">Triggers are the IF … THEN rules set on a template in RFP Manager → Templates. Untick to take full manual control; rules that only set a field keep working.</p></div>
        <div class="panel"><h4>Status strip</h4>${groupButtons('Status')}
          <p class="small muted">The match and what is going on, small enough to stay up during a weather delay, a drinks break or a highlights package. Change the text in the Data panel; TAKE another one to swap.</p></div>
        <div class="panel"><h4>Production graphics</h4>${groupButtons('Production')}
          <p class="small muted">Countdown: type a label and a time of day (HH:MM) in the Data panel, then TAKE. Log table and fixtures use the competition of the match on air.
          Adverts and ad playlists are played from <a href="/#/adverts">RFP Manager → Adverts</a>${r.playlist ? ` · playlist running: <b>${esc(r.playlist.name)}</b>` : ''}.</p></div>
      </div>`);
      $('#rfp-theme', el).onchange = e => CG.send('rfp', 'theme', { theme: e.target.value }).then(() => CG.toast('Theme changed', 'ok')).catch(err => CG.toast(err.message, 'err'));
      const sel = $('#rfp-fx', el);
      const fill = list => {
        sel.innerHTML = '<option value="">No match (captions, countdown and adverts only)</option>' + list.map(f => `<option value="${esc(f.id)}" ${f.id === r.onAirFixture ? 'selected' : ''}>${f.status === 'Live' ? '● ' : ''}${esc(f.name)} · ${esc(f.sport)} · ${esc(f.date)} ${esc(f.time)}</option>`).join('');
      };
      if (fixtureList) fill(fixtureList);
      if (!fixtureList || Date.now() - fixtureAt > 15000) { fixtureAt = Date.now(); CG.send('rfp', 'fixtures', {}).catch(() => { }); }
      $$('[data-strm]', el).forEach(b => b.onclick = () => CG.send('rfp', 'streamMatch', { on: b.dataset.strm === 'on' }).then(() => CG.toast(b.dataset.strm === 'on' ? 'The match has started in the stream' : 'The match has ended in the stream')).catch(err => CG.toast(err.message, 'err')));
      const vs = $('#rfp-venue', el);
      if (vs) {
        const fillV = list => {
          const cur = r.venue.id || '', known = list.some(v => v.id === cur);
          vs.innerHTML = `<option value="">${esc(r.venue.home ? 'Home team\'s ground: ' + r.venue.home : 'No venue')}</option>` + (cur && !known ? `<option value="${esc(cur)}" selected>${esc(r.venue.name || cur)}</option>` : '') +
            list.map(v => `<option value="${esc(v.id)}" ${v.id === cur ? 'selected' : ''}>${esc(v.name)}${v.city ? ' · ' + esc(v.city) : ''}</option>`).join('');
        };
        fillV(venueList || []);
        if (!venueList || Date.now() - venueAt > 15000) { venueAt = Date.now(); CG.send('rfp', 'venues', {}).catch(() => { }); }
        vs.onchange = () => CG.send('rfp', 'setVenue', { venue: vs.value }).then(() => CG.toast('Venue changed', 'ok')).catch(e => { CG.toast(e.message, 'err'); renderCenter(); });
      }
      sel.onchange = () => CG.send('rfp', 'onAir', { fixtureId: sel.value }).then(() => CG.toast('Match on air changed', 'ok')).catch(e => CG.toast(e.message, 'err'));
      const tg = $('#trig-on', el); if (tg) tg.onchange = e => CG.gfx('triggers', { enabled: e.target.checked });
      return el;
    },

    wipes() {
      const s = st();
      const el = h(`<div><div class="panel"><h4>Wipes & stingers</h4>${groupButtons(CG.isSportMode() ? 'Sport Wipes' : 'Wipes')}
        <p class="small muted">Wipes clear themselves after a few seconds.</p>
        <label class="chk"><input type="checkbox" id="aw" ${s.gfx.autoWipes ? 'checked' : ''}> Fire FOUR / SIX / WICKET automatically when the scorer enters them</label></div></div>`);
      $('#aw', el).onchange = e => CG.gfx('autoWipes', { enabled: e.target.checked });
      return el;
    },

    log() {
      const el = h(`<div class="panel"><h4>AMCP traffic <span class="sp"></span><button class="btn sm" id="log-clear">Clear view</button></h4>
        <div class="log" id="log"></div>
        <div class="row" style="margin-top:8px"><input type="text" id="raw-cmd" class="grow mono" placeholder='Raw AMCP, e.g. INFO  or  CLEAR 1-30'><button class="btn" id="raw-send">Send</button></div>
        <p class="small muted">Raw commands go straight to CasparCG. Be careful on air.</p></div>`);
      const box = $('#log', el);
      CG.log.forEach(e => box.appendChild(logLine(e)));
      setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
      $('#log-clear', el).onclick = () => { CG.log.length = 0; box.innerHTML = ''; };
      const send = () => { const v = $('#raw-cmd', el).value.trim(); if (v) CG.send('caspar', 'raw', { command: v }).catch(() => { }); $('#raw-cmd', el).value = ''; };
      $('#raw-send', el).onclick = send;
      $('#raw-cmd', el).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); send(); } };
      return el;
    },

    settings() {
      const s = st(), c = s.caspar.settings;
      const keys = Object.entries(s.hotkeys || {}).sort((a, b) => String(a[1].key).localeCompare(String(b[1].key)));
      const nice = hk => { const [t, a, b, pid] = hk.split(':'); if (t === 'g') { const d = def(a); const pl = pid ? (CG.team('A').players.concat(CG.team('B').players).find(x => x.id === pid) || {}).name : ''; return `${b || (d ? d.name : a)}${pl ? ' · ' + pl : ''}`; } return { tab: 'Tab: ' + a, inv: 'Invoke ' + (Number(a) + 1), bug: a === 'to' ? 'Scorebar: animate to' : 'Scorebar: animate out', pvw: 'PREVIEW', take: 'TAKE', update: 'UPDATE', out: 'OUT', hideall: 'HIDE ALL', clearpvw: 'Clear preview', prev: 'Previous match', next: 'Next match' }[t] || hk; };
      const el0 = h(`<div class="panel" data-nofold><h4>KEYBOARD SHORTCUTS <span class="sp"></span><button class="btn sm" data-hk-go>Assign shortcuts</button>${keys.length ? '<button class="btn sm ghost" data-hk-clear>Remove all</button>' : ''}</h4>
        <p class="small muted">Press <b>Assign shortcuts</b> (or OPEN → Keyboard shortcuts), click any button, then press its key. A graphic's key takes it to air, and off again while it is on air. Always there: Enter = TAKE, Esc = HIDE ALL (every graphic off air), O = OUT, P = PREVIEW, U = UPDATE, F1–F10, Shift+F1–F10 and Ctrl+F1–F10 = the Shortcuts under every page (a key you choose wins over Enter, Esc, O, P and U). Kept for the team.</p>
        <table class="t">${keys.length ? keys.map(([hk, v]) => `<tr><td style="width:120px"><kbd>${esc(v.key)}</kbd></td><td>${esc(nice(hk))}</td><td class="n"><button class="btn sm ghost" data-hk-del="${esc(hk)}">Remove</button></td></tr>`).join('') : '<tr><td class="muted">No shortcuts yet.</td></tr>'}</table></div>`);
      $('[data-hk-go]', el0).onclick = () => hkStart();
      const clr = $('[data-hk-clear]', el0); if (clr) clr.onclick = () => { if (clr.dataset.sure) { st().hotkeys = {}; CG.gfx('hotkeys', { map: {} }); } else { clr.dataset.sure = '1'; clr.textContent = 'Sure? Press again'; } };
      $$('[data-hk-del]', el0).forEach(b => b.onclick = () => saveKey(b.dataset.hkDel, '', ''));
      const el = h(`<div>
        <div class="panel"><h4>CasparCG connection</h4>
          <label class="chk" style="margin-bottom:10px"><input type="checkbox" id="cs-enabled" ${c.enabled !== false ? 'checked' : ''}> Send to CasparCG (untick for standalone: graphics only in the browser outputs)</label>
          <div class="form-grid" id="cs">
            <label class="f"><span title="Templates animate values that change on air: the score rolls, figures flip, a new ball pops in">Update animations</span><select name="updateAnimations"><option value="true" ${c.updateAnimations !== false ? 'selected' : ''}>On</option><option value="false" ${c.updateAnimations === false ? 'selected' : ''}>Off</option></select></label>
            <label class="f"><span>Host / IP</span><input type="text" name="host" value="${esc(c.host)}"></label>
            <label class="f"><span>AMCP port</span><input type="number" name="port" value="${c.port}"></label>
            <label class="f"><span>Program channel</span><input type="number" name="programChannel" value="${c.programChannel}"></label>
            <label class="f"><span>Preview channel</span><input type="number" name="previewChannel" value="${c.previewChannel}"></label>
            <label class="f"><span>Default data format</span><select name="defaultFormat"><option value="json" ${c.defaultFormat === 'json' ? 'selected' : ''}>JSON</option><option value="xml" ${c.defaultFormat === 'xml' ? 'selected' : ''}>XML (templateData)</option></select></label>
            <label class="f"><span title="OUT sends CG STOP so the template plays its out animation. Set a time here only if a template has no out animation and must be cleared.">Clear layer after OUT (ms, 0 = never, only STOP)</span><input type="number" name="clearAfterStopMs" value="${c.clearAfterStopMs}"></label>
          </div>
          <div class="row" style="margin-top:10px"><button class="btn primary" id="cs-save">Save & reconnect</button><button class="btn" id="cs-rc">Reconnect</button>
            <span class="muted small">${s.caspar.connected ? 'Connected · ' + esc(s.caspar.version) : 'Not connected'}</span></div>
        </div>
        <div class="panel"><h4>Graphics catalog <span class="sp"></span><span class="small muted">override template / channel / layer / format per graphic in config.json → "graphics"</span></h4>
          <table class="t"><tr><th>Id</th><th>Name</th><th>Template</th><th class="n">Ch</th><th class="n">Layer</th><th>Format</th><th>Live</th></tr>
          ${CG.catalog.map(g => `<tr><td class="mono">${g.id}</td><td>${esc(g.name)}</td><td class="mono">${esc(g.template)}</td><td class="n">${g.channel || 'PGM'}</td><td class="n">${g.layer}</td><td>${g.format || c.defaultFormat}</td><td>${g.live ? '●' : ''}</td></tr>`).join('')}</table>
        </div></div>`);
      $('#cs-save', el).onclick = () => {
        const d = {};
        $$('#cs [name]', el).forEach(i => d[i.name] = i.type === 'number' ? +i.value : i.value);
        d.enabled = $('#cs-enabled', el).checked;
        CG.send('caspar', 'settings', d).then(() => CG.toast('Saved – reconnecting', 'ok')).catch(e => CG.toast(e.message, 'err'));
      };
      $('#cs-rc', el).onclick = () => CG.send('caspar', 'reconnect', {}).catch(() => { });
      if (s.ograf) el.appendChild(ografPanel(s.ograf));
      if (s.devices) el.appendChild(devicesPanel(s.devices));
      el.prepend(el0);
      return el;
    },
  };

  // ================================================================ OGraf (1.22.0)
  // Every TAKE / UPDATE / OUT / NEXT / invoke also goes to these outputs: RFP Manager's own renderer pages, or any OGraf server.
  // Unsaved edits live in ogDraft so a status update from the server does not wipe them.
  let ogDraft = null;
  function ografPanel(O) {
    const list = ogDraft || (O.outputs || []).map(o => Object.assign({}, o));
    const st = id => ((O.outputs || []).find(o => o.id === id) || {}).status || { state: 'waiting', message: 'Not saved yet' };
    const dot = s => s.state === 'ok' ? '<span style="color:var(--ok,#2c9)">●</span>' : s.state === 'error' ? '<span style="color:#e55">●</span>' : '<span class="muted">○</span>';
    const rendOpts = (o) => { const have = (st(o.id).renderers || (o.url === 'builtin' ? (O.renderers || []) : [])); const ids = have.map(r => r.id); if (o.renderer && !ids.includes(o.renderer)) ids.unshift(o.renderer); return ids.map(id => `<option value="${esc(id)}" ${id === o.renderer ? 'selected' : ''}>${esc(((have.find(r => r.id === id) || {}).name) || id)}</option>`).join(''); };
    const el = h(`<div class="panel"><h4><img class="og-logo" src="/brand/ograf/ograf-logo-mono-white.svg" alt="OGraf" width="54" height="18"> outputs <span class="sp"></span><span class="small muted">EBU open graphics standard · ograf.ebu.io</span></h4>
      <p class="small muted">Graphics also play as <b>OGraf</b> graphics, next to CasparCG: on RFP Manager's own renderer page (a browser input in vMix, OBS or CasparCG) or on any OGraf server on the network. Every template works – CasparCG templates through RFP Manager's adapter, CG Motion's OGraf exports as they are.</p>
      <div class="small" style="margin:6px 0 10px;line-height:1.7"><img class="og-logo sm" src="/brand/ograf/ograf-logo-mono-white.svg" alt="OGraf" width="39" height="13"> Renderer page: <code class="mono">${esc(O.rendererUrl)}?r=pgm</code> <button class="btn sm ghost" data-og-copy="${esc(O.rendererUrl)}?r=pgm">Copy</button>
        <span class="muted">(1920×1080, transparent · add &amp;hud=1 to see what is loaded · ${(O.renderers || []).map(r => `${esc(r.id)}: ${r.pages} page${r.pages === 1 ? '' : 's'} open`).join(' · ') || 'no page open'})</span><br>
        Server API for other OGraf controllers: <code class="mono">${esc(O.apiUrl)}</code> <button class="btn sm ghost" data-og-copy="${esc(O.apiUrl)}">Copy</button>
        · <a href="${esc(O.packageUrl)}" download>Download all graphics as an OGraf package (.zip)</a></div>
      ${list.length ? `<table class="t" id="og-rows"><tr><th></th><th>Name</th><th>Where</th><th>Renderer</th><th title='JSON, {layer} and {channel} are filled in. RFP Manager renderer: {"layer":{layer}}'>Render target</th><th>Channel</th><th>Status</th><th></th></tr>
        ${list.map((o, i) => `<tr data-i="${i}"><td><input type="checkbox" data-k="enabled" ${o.enabled !== false ? 'checked' : ''} title="On"></td>
          <td><input type="text" data-k="name" value="${esc(o.name || '')}" style="width:150px"></td>
          <td>${o.url === 'builtin' ? '<span class="small">RFP Manager renderer</span>' : `<input type="text" data-k="url" value="${esc(o.url)}" placeholder="http://server:8080/ograf/v1" style="width:230px">`}</td>
          <td><select data-k="renderer" style="width:150px">${rendOpts(o)}</select>${o.url === 'builtin' ? '' : ` <input type="text" data-k="rendererText" placeholder="or type an id" style="width:90px">`}</td>
          <td><input type="text" class="mono" data-k="target" value="${esc(o.target || '{"layer":{layer}}')}" style="width:150px"></td>
          <td><select data-k="channel"><option value="pgm" ${o.channel === 'pgm' ? 'selected' : ''}>Program</option><option value="pvw" ${o.channel === 'pvw' ? 'selected' : ''}>Preview</option></select></td>
          <td class="small">${dot(st(o.id))} ${esc(st(o.id).message || '')}</td>
          <td class="n">${o.url !== 'builtin' ? `<button class="btn sm ghost" data-og-up="${esc(o.id)}" title="Send every graphic to this server (SuperFly ograf-server)">Upload graphics</button>` : ''}<button class="btn sm ghost" data-og-del="${i}">Remove</button></td></tr>`).join('')}</table>`
        : '<p class="muted">No OGraf outputs yet.</p>'}
      <div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap"><button class="btn" id="og-add-b">+ RFP Manager renderer</button><button class="btn" id="og-add-s">+ OGraf server</button><button class="btn primary" id="og-save">Save</button>
        ${ogDraft ? '<span class="small muted">Not saved yet</span>' : ''}</div></div>`);
    const read = () => { const rows = $$('#og-rows tr[data-i]', el); return list.map((o, i) => { const r = rows.find(x => +x.dataset.i === i); if (!r) return o; const v = k => { const f = $(`[data-k="${k}"]`, r); return f ? (f.type === 'checkbox' ? f.checked : f.value) : undefined; };
      const typed = (v('rendererText') || '').trim(); return Object.assign({}, o, { enabled: v('enabled'), name: v('name'), url: o.url === 'builtin' ? 'builtin' : (v('url') || '').trim(), renderer: typed || v('renderer') || o.renderer || 'pgm', target: v('target'), channel: v('channel') }); }); };
    const redraw = () => { const p = el.parentNode; if (p) p.replaceChild(ografPanel(O), el); };
    $$('input,select', el).forEach(f => { f.oninput = f.onchange = () => { ogDraft = read(); }; });
    $('#og-add-b', el).onclick = () => { ogDraft = read().concat([{ id: 'og' + Date.now().toString(36), name: 'RFP Manager renderer', url: 'builtin', renderer: 'pgm', target: '{"layer":{layer}}', channel: 'pgm', enabled: true }]); redraw(); };
    $('#og-add-s', el).onclick = () => { ogDraft = read().concat([{ id: 'og' + Date.now().toString(36), name: 'OGraf server', url: 'http://', renderer: '', target: '{"layer":{layer}}', channel: 'pgm', enabled: true }]); redraw(); };
    $$('[data-og-del]', el).forEach(b => b.onclick = () => { const l = read(); l.splice(+b.dataset.ogDel, 1); ogDraft = l; redraw(); });
    $('#og-save', el).onclick = () => CG.send('caspar', 'ograf', { outputs: read() }).then(() => { ogDraft = null; CG.toast('OGraf outputs saved', 'ok'); }).catch(e => CG.toast(e.message, 'err'));
    $$('[data-og-up]', el).forEach(b => b.onclick = () => { b.disabled = true; b.textContent = 'Uploading…'; CG.send('caspar', 'ografUpload', { id: b.dataset.ogUp }).then(() => CG.toast('Graphics uploaded', 'ok')).catch(e => CG.toast(e.message, 'err')).finally(() => { b.disabled = false; b.textContent = 'Upload graphics'; }); });
    $$('[data-og-copy]', el).forEach(b => b.onclick = () => { try { navigator.clipboard.writeText(b.dataset.ogCopy); CG.toast('Copied', 'ok'); } catch (e) { CG.toast(b.dataset.ogCopy, 'ok'); } });
    return el;
  }

  // ================================================================ vMix / ATEM / HyperDeck
  // Unsaved edits live in devDraft so a status update from the server does not wipe them.
  function devicesPanel(D) {
    const kinds = D.kinds || {}, live = D.list || [];
    const el = h(`<div class="panel"><h4>Devices <span class="sp"></span><a class="small" href="/#/settings" target="_blank">Set up in Settings → Connections ↗</a></h4>
      ${live.length ? `<table class="t"><tr><th>Device</th><th>Id</th><th>Status</th></tr>${live.map(d => `<tr><td><b>${esc(d.name)}</b> <span class="muted small">${esc((kinds[d.type] || {}).name || d.type)}</span></td><td class="mono">${esc(d.id)}</td>
        <td class="small">${d.enabled === false ? '<span class="muted">off</span>' : d.connected ? '<span style="color:var(--ok,#2c9)">● connected</span> ' + esc(d.summary || '') : '<span class="muted">○ ' + esc(d.error || 'not connected') + '</span>'}</td></tr>`).join('')}</table>
      <h4 style="margin-top:14px">Try a command</h4><div class="row" style="gap:6px;flex-wrap:wrap">
        <select id="dv-dev" style="width:auto;min-width:160px">${live.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select>
        <input type="text" id="dv-cmd" list="dv-cmds" placeholder="command" style="width:200px"><datalist id="dv-cmds"></datalist>
        <input type="text" id="dv-val" placeholder="value" style="width:220px"><button class="btn" id="dv-send">Send</button></div>`
      : '<p class="muted">No devices yet. Add vMix, ATEM, HyperDeck, OBS, Companion, OSC, Art-Net, MIDI, X-keys or a Pi GPIO box in RFP Manager → Settings → Connections.</p>'}</div>`);
    const send = $('#dv-send', el);
    if (send) send.onclick = () => CG.send('caspar', 'device', { id: $('#dv-dev', el).value, command: $('#dv-cmd', el).value.trim(), value: $('#dv-val', el).value.trim() }).then(() => CG.toast('Sent', 'ok')).catch(er => CG.toast(er.message, 'err'));
    const fillCmds = () => { const sel = $('#dv-dev', el), dl = $('#dv-cmds', el); if (!sel || !dl) return; const d = live.find(x => x.id === sel.value); dl.innerHTML = ((d && d.commands) || []).map(c => `<option value="${esc(c)}">`).join(''); };
    const sel = $('#dv-dev', el); if (sel) { sel.onchange = fillCmds; fillCmds(); }
    return el;
  }

  function logLine(e) {
    const cls = e.error ? 'e' : e.direction === '>>' ? 'o' : e.direction === '<<' ? 'i' : 's';
    const t = new Date(e.time);
    const ts = isNaN(t) ? '' : t.toTimeString().slice(0, 8);
    const div = document.createElement('div');
    div.className = cls;
    div.textContent = `${ts} ${e.direction} ${e.text}`;
    return div;
  }
  function appendLog(e) {
    const box = $('#log');
    if (!box) return;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    box.appendChild(logLine(e));
    while (box.childElementCount > 400) box.firstElementChild.remove();
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  // ================================================================ selection / right panel
  function select(id, params, overrides) {
    const d = def(id);
    if (!d) return;
    if (rowsEl) { rowsEl.remove(); rowsEl = null; }
    sel = { id, params: params || {}, overrides: overrides || {} };
    data = null;
    $('#sel-title').textContent = d.name;
    $('.gc-take').dataset.sel = d.name;                       // phones: the bar at the bottom says what TAKE takes
    renderParams();
    requestData();
    markButtons();
    renderInvokes();
    if (page === 'batting' || page === 'bowling' || page === 'teams') renderCenter();
  }

  function target(d, preview) {
    const c = st().caspar.settings;
    const ch = preview ? c.previewChannel : (d.channel || c.programChannel);
    return `${ch}-${d.layer}`;
  }

  function renderParams() {
    const box = $('#sel-params');
    box.innerHTML = '';
    if (!sel) return;
    const d = def(sel.id), s = st(), stats = s.stats;
    $('#sel-target').textContent = `${d.template} → ${target(d)}`;
    const add = (label, html, onchange) => {
      const w = h(`<label class="f grow"><span>${label}</span><select>${html}</select></label>`);
      $('select', w).onchange = e => { onchange(e.target.value); requestData(); markButtons(); };
      box.appendChild(w);
    };
    const innOpts = cur => stats.innings.map(i => `<option value="${i.index}" ${i.index === cur ? 'selected' : ''}>${i.number}. ${esc(i.battingTeamShort || i.battingTeamName)} ${i.score}</option>`).join('');
    const curInn = sel.params.innings != null ? sel.params.innings : stats.currentIndex;
    if (['innings', 'batter', 'bowler'].includes(d.param) && stats.innings.length)
      add('Innings', innOpts(curInn), v => { sel.params.innings = +v; renderParams(); });
    if (d.param === 'batter' || d.param === 'bowler') {
      const inn = stats.innings[curInn];
      if (inn) {
        const teamKey = d.param === 'batter' ? inn.battingTeam : inn.bowlingTeam;
        add(d.param === 'batter' ? 'Batter' : 'Bowler', CG.playerOptions(teamKey, sel.params.playerId || '', { blankLabel: d.param === 'batter' ? '(striker)' : '(current bowler)' }), v => sel.params.playerId = v || undefined);
      }
    }
    const sv = CG.isSportMode() ? CG.sportView() : null;
    if (sv && d.param === 'stat') {
      const cur = sel.params.stat || '';
      add('Statistic', '<option value="">(first with numbers)</option>' + sv.teamStats.map(x => `<option value="${esc(x.label)}" ${x.label === cur ? 'selected' : ''}>${esc(x.label)} · ${esc(x.a)} – ${esc(x.b)}</option>`).join(''), v => sel.params.stat = v || undefined);
      return;
    }
    if (sv && (d.param === 'player' || d.param === 'team')) {
      if (d.param === 'player') {
        const grp = k => { const ps = sv.players.filter(p => p.team === k); return ps.length ? `<optgroup label="${esc(k ? sv.teams[k].name : 'Entries')}">${ps.map(p => `<option value="${esc(p.id)}" ${p.id === sel.params.playerId ? 'selected' : ''}>${esc(p.number ? '#' + p.number + ' ' : '')}${esc(p.tvName)}</option>`).join('')}</optgroup>` : ''; };
        add('Player', '<option value="">— select —</option>' + grp('A') + grp('B') + grp(''), v => sel.params.playerId = v || undefined);
      } else {
        const t = sel.params.team || 'A';
        add('Team', `<option value="A" ${t === 'A' ? 'selected' : ''}>${esc(sv.teams.A.name)}</option><option value="B" ${t === 'B' ? 'selected' : ''}>${esc(sv.teams.B.name)}</option>`, v => sel.params.team = v);
      }
      return;
    }
    if (d.param === 'player') {
      const opt = k => `<optgroup label="${esc(CG.team(k).name)}">${CG.playerOptions(k, sel.params.playerId || '', { blank: false })}</optgroup>`;
      add('Player', '<option value="">— select —</option>' + opt('A') + opt('B'), v => sel.params.playerId = v || undefined);
    }
    if (d.param === 'team') {
      const t = sel.params.team || 'A';
      add('Team', `<option value="A" ${t === 'A' ? 'selected' : ''}>${esc(s.match.teamA.name)}</option><option value="B" ${t === 'B' ? 'selected' : ''}>${esc(s.match.teamB.name)}</option>`, v => sel.params.team = v);
    }
  }

  let reqTimer = null;
  function requestData() {
    clearTimeout(reqTimer);
    reqTimer = setTimeout(() => {
      if (!sel) return;
      const my = ++dataSeq, id = sel.id;
      CG.send('gfx', 'data', { id, params: sel.params }).then(msg => {
        if (my !== dataSeq || !sel || sel.id !== id) return;
        data = msg.data || {};
        if (Object.values(sel.overrides || {}).some(v => /\{[A-Za-z_]\w*\}/.test(String(v)))) loadVars(id).then(() => pushPreview());
        renderFields();
        pushPreview();
      }).catch(() => { });
    }, 60);
  }

  const rawMerged = () => Object.assign({}, data || {}, sel ? sel.overrides : {});
  function merged() {
    const o = Object.assign({}, data || {});
    if (sel) for (const [k, v] of Object.entries(sel.overrides)) o[k] = /\{[A-Za-z_]\w*\}/.test(String(v)) ? fillVars(v, data) : v;   // {variables} as they are now (1.26.1)
    return o;
  }

  // ---------------------------------------------------------------- table templates: rows editor
  // A template whose variables are numbered (_t1name1 … _t1name12, _time1 …) is a table. Its rows are edited as a grid, and
  // variables like _fixtures-opacity3 / _results-opacity3 / _heading-opacity3 become one "kind of row" choice per row.
  const FLAG = /[-_]?(opacity|visible|visibility|show|alpha|vis)[-_]?$/i;
  function rowModel(keys) {
    const by = new Map();
    keys.forEach(k => { const m = /^(.*?)(\d+)$/.exec(k); if (!m || !m[1]) return; if (!by.has(m[1])) by.set(m[1], new Set()); by.get(m[1]).add(Number(m[2])); });
    const bases = [...by].filter(([, s]) => s.size >= 3).map(([b]) => b);
    if (bases.length < 2) return null;
    const flags = bases.filter(b => FLAG.test(b)), cols = bases.filter(b => !FLAG.test(b));
    if (!cols.length) return null;
    const nice = b => b.replace(FLAG, '').replace(/^[_-]+|[_-]+$/g, '');
    const find = re => cols.find(b => re.test(nice(b))) || '';
    const role = { heading: find(/^(head|title|date|round)/i), t1: find(/^(t1|home|team1|teama|a)(name)?$/i), t2: find(/^(t2|away|team2|teamb|b)(name)?$/i), time: find(/^(time|score|result|info)/i), image: find(/^(image|img|logo|pic|badge)/i),
      s1: find(/^(t1|home|team1|teama|a)[-_]?(score|pts|points|runs|goals|total)$/i) || find(/^(score|pts|points)[-_]?(1|a|home)$/i), s2: find(/^(t2|away|team2|teamb|b)[-_]?(score|pts|points|runs|goals|total)$/i) || find(/^(score|pts|points)[-_]?(2|b|away)$/i) };
    const flagFor = re => flags.find(b => re.test(nice(b))) || '';
    const kind = { heading: flagFor(/^head/i), fixture: flagFor(/^fixt/i), result: flagFor(/^res/i) };
    const label = b => ({ [role.heading]: 'Heading', [role.t1]: 'Team 1', [role.t2]: 'Team 2', [role.time]: role.s1 && role.s2 ? 'Time' : 'Time / score', [role.image]: 'Picture', [role.s1]: 'Score 1', [role.s2]: 'Score 2' })[b] || nice(b);
    // a column that has the same name as a kind of row belongs to that kind (the heading text of a heading row)
    const owner = c => flags.find(f => nice(f).toLowerCase().replace(/s$/, '') === nice(c).toLowerCase().replace(/s$/, '')) || '';
    return { n: Math.max(...bases.map(b => Math.max(...by.get(b)))), flags, cols, role, kind, label, nice, owner, has: (b, i) => by.get(b).has(i),
      keys: new Set(keys.filter(k => { const m = /^(.*?)(\d+)$/.exec(k); return m && bases.includes(m[1]); })) };
  }
  const rv = k => { const m = rawMerged(); return m[k] == null ? '' : String(m[k]); };
  function rset(k, v) {
    if (!sel || !data || !(k in data || (def(sel.id).inputs || []).includes(k))) return;    // an empty picture is not in the data yet
    v = v == null ? '' : String(v);
    if (v === (data[k] == null ? '' : String(data[k]))) delete sel.overrides[k]; else sel.overrides[k] = v;
  }
  const isOn = v => { const n = parseFloat(v); return Number.isFinite(n) ? n > 0 : /^(true|yes|on)$/i.test(String(v).trim()); };
  const typeOf = (rm, i) => rm.flags.find(f => rm.has(f, i) && isOn(rv(f + i))) || '';
  const rowsInUse = rm => { let n = 0; for (let i = 1; i <= rm.n; i++) if (rm.flags.length ? typeOf(rm, i) : rm.cols.some(c => rm.has(c, i) && rv(c + i))) n++; return n; };
  function onValue(rm) {
    let v = ''; try { v = localStorage.getItem('rfp-rows-on-' + sel.id) || ''; } catch (e) { /* default */ }
    if (v) return v;
    for (let i = 1; i <= rm.n; i++) for (const f of rm.flags) { const x = parseFloat(rv(f + i)); if (x > 0) return String(x); }
    return rm.flags.some(f => /opacity|alpha/i.test(f)) ? '100' : '1';
  }
  let rowsEl = null, matchList = null;
  function closeRows() { if (rowsEl) { rowsEl.remove(); rowsEl = null; } if (sel) { $('#fields').dataset.keys = ''; renderFields(); } }
  function openRows() {
    if (!sel || !data) return;
    const d = def(sel.id), rm = rowModel([...new Set((d.inputs || []).concat(Object.keys(data)))]);
    if (!rm) return;
    if (rowsEl) rowsEl.remove();
    let on = onValue(rm);
    const after = () => { pushPreview(); const u = $('#rows-used'); if (u) u.textContent = rowsInUse(rm) + ' in use'; };
    const setType = (i, f) => rm.flags.forEach(x => { if (rm.has(x, i)) rset(x + i, x === f ? on : '0'); });
    const clearRow = i => { setType(i, ''); rm.cols.forEach(c => { if (rm.has(c, i)) rset(c + i, ''); }); };
    const readRow = i => ({ type: typeOf(rm, i), v: Object.fromEntries(rm.cols.map(c => [c, rv(c + i)])) });
    const writeRow = (i, r) => { setType(i, r.type); rm.cols.forEach(c => { if (rm.has(c, i)) rset(c + i, r.v[c] || ''); }); };
    const enabled = (c, t) => { const o = rm.owner(c); return !rm.flags.length ? true : !t ? false : o ? o === t : !rm.cols.some(x => rm.owner(x) === t); };
    const imgOpts = cur => `<option value="">–</option>${cur && !picks.images.some(x => x.url === cur) ? `<option value="${esc(cur)}" selected>${esc(cur.split('/').pop().slice(0, 18))}</option>` : ''}${picks.images.map(x => `<option value="${esc(x.url)}" ${x.url === cur ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}`;
    const canFill = !!(rm.role.t1 && rm.role.t2);
    // A template with one "time / score" text per row and no score of its own per team: a result row still gets a score box
    // per team, and the two are written into that text as "24 - 17".
    const joined = !(rm.role.s1 && rm.role.s2) && !!rm.role.time && !!rm.kind.result;
    const split = v => { v = String(v || ''); let m = /^(.*?)\s+[-–—]\s+(.*)$/.exec(v) || /^([^-–—]*)[-–—](.*)$/.exec(v); return m ? [m[1].trim(), m[2].trim()] : [v.trim(), '']; };
    const join = (a, b) => (a === '' && b === '' ? '' : `${a} - ${b}`);
    rowsEl = h(`<div style="position:fixed;left:176px;right:432px;top:52px;bottom:12px;z-index:60;background:var(--bg2,#1c1c1c);border:1px solid var(--line2);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden">
      <div style="display:flex;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line)">
        <b style="font-size:15px">${esc(d.name)} – rows</b><span class="muted small">The preview on the right follows as you type. TAKE or UPDATE when it is right.</span><span style="flex:1"></span>
        ${rm.flags.length ? `<label class="small muted" title="What the template expects for a row that is shown: 100 for an opacity in percent, 1 for on/off">Shown = <input type="text" id="rw-on" value="${esc(on)}" style="width:54px;padding:3px 6px"></label>` : ''}
        <button class="btn sm" id="rw-clear">Clear all</button><button class="btn sm primary" id="rw-close">Done</button></div>
      ${canFill ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 14px;border-bottom:1px solid var(--line);background:var(--panel2)">
        <b class="small">Fill from matches</b>
        <select id="rf-comp" style="width:auto;max-width:220px"><option value="">Loading…</option></select>
        <select id="rf-what" style="width:auto"><option value="both">Results and fixtures</option><option value="fixtures">Fixtures only</option><option value="results">Results only</option></select>
        <input type="date" id="rf-from" style="width:auto"><span class="muted small">to</span><input type="date" id="rf-to" style="width:auto">
        <label class="chk small"><input type="checkbox" id="rf-head" ${rm.kind.heading ? 'checked' : 'disabled'}> Date headings</label>
        <label class="chk small"><input type="checkbox" id="rf-short"> Short names</label>
        ${rm.role.image ? '<select id="rf-img" style="width:auto"><option value="">No row picture</option><option value="logo1">Team 1 logo</option><option value="logo2">Team 2 logo</option><option value="comp">Competition logo</option></select>' : ''}
        <button class="btn sm primary" id="rf-go">Fill</button><span class="small muted" id="rf-note"></span></div>` : ''}
      <div style="flex:1;overflow:auto;padding:8px 14px"><table class="t" id="rw-table" style="width:100%"></table></div></div>`);
    document.body.appendChild(rowsEl);
    const table = rowsEl.querySelector('#rw-table');
    const draw = () => {
      table.innerHTML = `<tr><th style="width:34px">#</th>${rm.flags.length ? '<th style="width:130px">Kind of row</th>' : ''}${rm.cols.map(c => `<th>${esc(joined && c === rm.role.time ? 'Time, or score per team' : rm.label(c))}</th>`).join('')}<th style="width:128px"></th></tr>` +
        Array.from({ length: rm.n }, (_, x) => x + 1).map(i => {
          const t = typeOf(rm, i);
          return `<tr data-i="${i}" style="${rm.flags.length && !t ? 'opacity:.55' : ''}"><td class="muted num">${i}</td>
            ${rm.flags.length ? `<td><select data-type style="padding:4px 6px"><option value="">Off</option>${rm.flags.filter(f => rm.has(f, i)).map(f => `<option value="${esc(f)}" ${f === t ? 'selected' : ''}>${esc(rm.nice(f).replace(/s$/, '').replace(/^./, ch => ch.toUpperCase()))}</option>`).join('')}</select></td>` : ''}
            ${rm.cols.map(c => {
              if (!rm.has(c, i)) return '<td></td>';
              const off = !enabled(c, t), cur = rv(c + i);
              if (c === rm.role.image || (d.types && d.types[c + i] === 'image')) return `<td><select data-c="${esc(c)}" ${off ? 'disabled' : ''} style="padding:4px 6px;max-width:150px">${imgOpts(cur)}</select></td>`;
              if (joined && c === rm.role.time && t === rm.kind.result) { const sc = split(cur); return `<td><div style="display:flex;gap:6px;align-items:center"><input type="text" data-s="0" value="${esc(sc[0])}" placeholder="Team 1" title="Score of team 1" style="padding:4px 6px;width:100%;text-align:center"><span class="muted">–</span><input type="text" data-s="1" value="${esc(sc[1])}" placeholder="Team 2" title="Score of team 2" style="padding:4px 6px;width:100%;text-align:center"></div></td>`; }
              return `<td><input type="text" data-c="${esc(c)}" value="${esc(cur)}" ${off ? 'disabled' : ''} ${c === rm.role.t1 || c === rm.role.t2 ? 'list="dl-names"' : ''} style="padding:4px 6px;width:100%;${off ? 'opacity:.3' : ''}"></td>`;
            }).join('')}
            <td class="nowrap"><button class="btn sm ghost" data-up title="Move up" ${i === 1 ? 'disabled' : ''}>↑</button><button class="btn sm ghost" data-down title="Move down" ${i === rm.n ? 'disabled' : ''}>↓</button><button class="btn sm ghost" data-x title="Clear this row">✕</button></td></tr>`;
        }).join('');
    };
    draw();
    table.addEventListener('input', e => {
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      if (e.target.dataset.s !== undefined) { const b = tr.querySelectorAll('input[data-s]'); rset(rm.role.time + tr.dataset.i, join(b[0].value.trim(), b[1].value.trim())); after(); return; }
      if (!e.target.dataset.c) return;
      rset(e.target.dataset.c + tr.dataset.i, e.target.value); after();
    });
    table.addEventListener('change', e => {
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      if (e.target.matches('[data-type]')) { setType(Number(tr.dataset.i), e.target.value); draw(); after(); }
      else if (e.target.dataset.c) { rset(e.target.dataset.c + tr.dataset.i, e.target.value); after(); }
    });
    table.addEventListener('click', e => {
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      const i = Number(tr.dataset.i), swap = j => { const a = readRow(i), b = readRow(j); writeRow(i, b); writeRow(j, a); draw(); after(); };
      if (e.target.closest('[data-up]') && i > 1) swap(i - 1);
      else if (e.target.closest('[data-down]') && i < rm.n) swap(i + 1);
      else if (e.target.closest('[data-x]')) { clearRow(i); draw(); after(); }
    });
    rowsEl.querySelector('#rw-close').onclick = closeRows;
    rowsEl.querySelector('#rw-clear').onclick = () => { for (let i = 1; i <= rm.n; i++) clearRow(i); draw(); after(); };
    const onIn = rowsEl.querySelector('#rw-on');
    if (onIn) onIn.onchange = () => { const v = onIn.value.trim() || '1'; const types = Array.from({ length: rm.n }, (_, x) => typeOf(rm, x + 1)); on = v; try { localStorage.setItem('rfp-rows-on-' + sel.id, v); } catch (e) { /* not kept */ } types.forEach((t, x) => setType(x + 1, t)); after(); };
    if (!canFill) return;
    // ---- fill from the matches in RFP Manager
    const q = id => rowsEl.querySelector(id), day = n => { const t = new Date(Date.now() + n * 86400000); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
    q('#rf-from').value = day(-7); q('#rf-to').value = day(7);
    const comps = j => { q('#rf-comp').innerHTML = `<option value="">All competitions</option>${j.competitions.map(c => `<option value="${esc(c.id)}" ${c.id === j.current ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}`; };
    const load = () => fetch('api/matches' + CG.query).then(r => (r.ok ? r.json() : Promise.reject(new Error('Could not read the matches')))).then(j => { matchList = j; return j; });
    load().then(comps).catch(e => { q('#rf-note').textContent = e.message; });
    q('#rf-go').onclick = async () => {
      let j; try { j = await load(); } catch (e) { q('#rf-note').textContent = e.message; return; }
      const comp = q('#rf-comp').value, what = q('#rf-what').value, from = q('#rf-from').value, to = q('#rf-to').value, short = q('#rf-short').checked, heads = q('#rf-head').checked && rm.kind.heading, img = q('#rf-img') ? q('#rf-img').value : '';
      const cdoc = j.competitions.find(c => c.id === comp);
      const list = j.matches.filter(x => (!comp || x.competition === comp) && (!from || !x.date || x.date >= from) && (!to || !x.date || x.date <= to) && (what === 'both' || (what === 'results') === !!(x.finished || x.started)));
      const rows = []; let last = null;
      for (const x of list) {
        if (heads && x.date !== last) { last = x.date; const dt = x.date ? new Date(x.date + 'T12:00:00') : null; rows.push({ type: rm.kind.heading, v: { [rm.role.heading || '_']: dt ? dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase() : 'DATE TO BE CONFIRMED' } }); }
        const res = x.finished || x.started, v = { [rm.role.t1]: (short ? x.short1 : x.team1).toUpperCase(), [rm.role.t2]: (short ? x.short2 : x.team2).toUpperCase() };
        if (rm.role.s1 && rm.role.s2) { v[rm.role.s1] = res ? x.score1 : ''; v[rm.role.s2] = res ? x.score2 : ''; if (rm.role.time) v[rm.role.time] = res ? '' : x.time || ''; }
        else if (rm.role.time) v[rm.role.time] = res ? join(x.score1, x.score2) : x.time || '';
        if (rm.role.image && img) v[rm.role.image] = img === 'comp' ? ((j.competitions.find(c => c.id === x.competition) || {}).logo || '') : x[img] || '';
        rows.push({ type: (res ? rm.kind.result : rm.kind.fixture) || rm.kind.fixture || rm.kind.result || rm.flags[0] || '', v });
      }
      // never leave a date heading as the last line of the table
      let fit = rows.slice(0, rm.n); while (fit.length && fit[fit.length - 1].type === rm.kind.heading && rm.kind.heading) fit = fit.slice(0, -1);
      for (let i = 1; i <= rm.n; i++) { clearRow(i); if (fit[i - 1]) writeRow(i, fit[i - 1]); }
      // the title of the table follows the competition that was chosen
      if (cdoc && rm.role.heading) { const top = rm.role.heading.replace(/[-_]$/, ''); if (top in data) rset(top, cdoc.name.toUpperCase()); }
      const left = list.length - fit.filter(r => r.type !== rm.kind.heading || !rm.kind.heading).length;
      q('#rf-note').textContent = !list.length ? 'No matches in that range.' : `${list.length - Math.max(0, left)} match${list.length - Math.max(0, left) === 1 ? '' : 'es'} filled` + (left > 0 ? `, ${left} did not fit. Narrow the dates, or untick date headings.` : '.');
      draw(); after();
    };
  }

  // What a field can be chosen from: the people, pictures and colours of the match (asked for when a template is selected).
  let picks = { names: [], images: [], colors: [] }, picksAt = 0;
  function loadPicks() {
    if (Date.now() - picksAt < 8000) return;
    picksAt = Date.now();
    fetch('api/picks' + CG.query).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!j) return;
      const before = JSON.stringify(picks); picks = j;
      let dl = $('#dl-names'); if (!dl) { dl = h('<datalist id="dl-names"></datalist>'); document.body.appendChild(dl); }
      dl.innerHTML = j.names.map(x => `<option value="${esc(x.name)}">${esc(x.group)}</option>`).join('');
      if (before !== JSON.stringify(j) && sel && def(sel.id) && def(sel.id).user) { $('#fields').dataset.keys = ''; renderFields(); }
    }).catch(() => { });
  }
  let allValues = false;
  // a box of several lines grows with its text (up to 8 lines)
  function fit(t) { t.rows = Math.min(8, Math.max(2, String(t.value || '').split('\n').length)); }
  function renderFields() {
    const box = $('#fields');
    if (!sel || !data) { box.innerHTML = '<span class="muted small">—</span>'; return; }
    const d = def(sel.id);
    if (d.user) loadPicks();
    const keys = Object.keys(data).filter(k => k !== 'graphic_id');
    const inputs = (d.inputs || []);
    const ordered = inputs.concat(keys.filter(k => !inputs.includes(k)));
    const m = rawMerged();   // the fields show what was typed ({variables} and all)
    const rm = d.user ? rowModel(ordered) : null;        // a table template (fixtures, results, standings…): its rows get their own editor
    const same = box.dataset.keys === ordered.join('|') && box.dataset.gid === sel.id;
    if (same) {
      // update values in place, leave focused / edited fields alone
      // a value that now has line breaks needs a box of several lines
      if ($$('input[data-k]', box).some(i => i.type === 'text' && String(m[i.dataset.k] == null ? '' : m[i.dataset.k]).includes('\n') && !(i.dataset.k in sel.overrides))) box.dataset.keys = '';
      else {
        $$('[data-k]', box).forEach(i => {
          if (i === document.activeElement || (i.dataset.k in sel.overrides)) return;
          i.value = m[i.dataset.k] == null ? '' : m[i.dataset.k];
          if (i.tagName === 'TEXTAREA') fit(i);
          if (i.__rp) i.__rp();
        });
        return;
      }
    }
    box.dataset.keys = ordered.join('|');
    box.dataset.gid = sel.id;
    box.innerHTML = '';
    if (rm) {
      const used = rowsInUse(rm);
      const blk = h(`<div style="grid-column:1/-1;display:flex;gap:8px;align-items:center;padding:6px 8px;margin-bottom:4px;border:1px solid var(--line2);border-radius:6px;background:var(--panel2)">
        <b>${rm.n} rows</b><span class="muted small" id="rows-used">${used} in use</span><span style="flex:1"></span><button class="btn sm primary" id="rows-open">Edit rows…</button></div>`);
      box.appendChild(blk);
      blk.querySelector('#rows-open').onclick = () => openRows();
    }
    ordered.forEach(k => {
      if (rm && rm.keys.has(k)) return;                  // edited in the rows editor, not one by one
      const isInput = inputs.includes(k);
      const lab = h(`<label class="${isInput ? 'inp' : ''}" title="${esc(k)}">${esc((d.labels && d.labels[k]) || k)}</label>`);
      if (isInput) lab.style.color = 'var(--amber)';
      // a field with a fixed set of choices (the layout of a template, say) is a list to pick from
      const cur = m[k] == null ? '' : String(m[k]), opts = d.options && d.options[k];
      const type = (d.types && d.types[k]) || (d.user ? 'text' : '');
      // text of several lines: a "Text, several lines" field, a value that has line breaks, or one switched with ¶
      const plain = !opts && type !== 'image' && type !== 'color';
      const mlKey = 'cg.ml.' + sel.id + '.' + k, mlSet = CG.store.get(mlKey, '');
      const ml = plain && (cur.includes('\n') || (type === 'multiline' ? mlSet !== '0' : mlSet === '1'));
      const inp = opts ? h(`<select data-k="${esc(k)}">${(opts.includes(cur) ? opts : [cur].concat(opts)).map(o => `<option value="${esc(o)}">${esc(o ? o.replace(/[_-]+/g, ' ') : '–')}</option>`).join('')}</select>`)
        : ml ? h(`<textarea data-k="${esc(k)}" rows="2" spellcheck="false" placeholder="Several lines – Enter for a new line, Ctrl+Enter to send"></textarea>`)
        : h(`<input type="text" data-k="${esc(k)}" ${(type === 'text' || type === 'multiline') && picks.names.length ? 'list="dl-names"' : ''}>`);
      inp.value = cur;
      let cell = inp;
      if (ml) { fit(inp); inp.addEventListener('input', () => fit(inp)); }
      if (plain) {
        // ¶ switches the field between one line and several lines
        const tg = h(`<button type="button" class="ml-tg${ml ? ' on' : ''}" tabindex="-1" title="${ml ? 'Back to one line (line breaks become spaces)' : 'Several lines of text (or press Shift+Enter in the field)'}">¶</button>`);
        const swap = (to, insert) => {
          const v = inp.value, at = inp.selectionStart == null ? v.length : inp.selectionStart, end = inp.selectionEnd == null ? at : inp.selectionEnd;
          CG.store.set(mlKey, to ? '1' : '0');
          let nv = v, caret = at;
          if (insert != null) { nv = v.slice(0, at) + insert + v.slice(end); caret = at + insert.length; }
          if (!to) nv = nv.replace(/\s*\r?\n\s*/g, ' ');
          if (nv !== v) { sel.overrides[k] = nv; }
          box.dataset.keys = ''; renderFields(); pushPreview();
          const again = box.querySelector(`[data-k="${CSS.escape(k)}"]`);
          if (again) { if (nv !== v) { again.value = nv; again.oninput && again.oninput(); } again.focus(); try { again.setSelectionRange(caret, caret); } catch (e) { /* not text */ } }
        };
        tg.onclick = () => swap(!ml);
        const vb = h('<button type="button" class="ml-tg ve-tg" tabindex="-1" title="Variables and the Visual editor: build this field from text and variables of the match">{x}</button>');
        vb.onclick = () => openVisual(k);
        if (!ml) {
          inp.addEventListener('paste', e => {
            const t = (e.clipboardData || window.clipboardData) ? (e.clipboardData || window.clipboardData).getData('text') : '';
            if (/\r?\n/.test(t.trim())) { e.preventDefault(); swap(true, t.replace(/\r\n?/g, '\n').replace(/\n+$/, '')); }
          });
          inp.__shiftEnter = () => swap(true, '\n');
        }
        cell = h('<div class="fcell"></div>'); cell.append(inp, vb, tg);
      }
      const setVal = v => { inp.value = v; inp.oninput(); };
      if (!opts && type === 'image') {
        // a picture: choose from the logos and photos of this match or the image library
        const groups = [...new Set(picks.images.map(x => x.group))];
        const pick = h(`<select title="Choose a picture" style="flex:1;min-width:0"><option value="__pick__">Choose a picture…</option><option value="">No picture (the template's own)</option>${groups.map(g => `<optgroup label="${esc(g)}">${picks.images.filter(x => x.group === g).map(x => `<option value="${esc(x.url)}">${esc(x.label)}</option>`).join('')}</optgroup>`).join('')}</select>`);
        const thumb = h('<img alt="" style="height:26px;width:34px;object-fit:contain;flex:none;background:repeating-conic-gradient(#333 0 25%,#222 0 50%) 0 0/10px 10px;border-radius:3px">');
        const show = () => { thumb.src = inp.value || ''; thumb.style.visibility = inp.value ? '' : 'hidden'; pick.value = picks.images.some(x => x.url === inp.value) ? inp.value : '__pick__'; };
        pick.onchange = () => { if (pick.value !== '__pick__') setVal(pick.value); show(); };
        inp.addEventListener('input', show); inp.style.display = 'none'; show();
        cell = h('<div class="fcell" style="gap:6px;align-items:center"></div>'); cell.append(thumb, pick, inp);
      } else if (!opts && type === 'color') {
        // a colour: the colour box, or one of the colours of this match, or transparent
        const hex = v => (window.ColorPicker && window.ColorPicker.toHex(v)) || (/^#[0-9a-f]{6}$/i.test(v) ? v : '#000000');
        const box = h('<input type="color" title="Choose a colour" style="width:34px;height:26px;padding:0;flex:none">');
        const pick = h(`<select title="Colours of this match" style="width:112px;flex:none"><option value="__pick__">Pick…</option><option value="transparent">Transparent</option>${picks.colors.map(x => `<option value="${esc(x.value)}">${esc(x.label)}</option>`).join('')}</select>`);
        const show = () => { box.value = hex(inp.value); box.style.opacity = !inp.value ? '.35' : '1'; };
        if (window.ColorPicker) window.ColorPicker.setSuggestions(picks.colors);
        box.oninput = () => setVal(box.value);
        pick.onchange = () => { if (pick.value !== '__pick__') setVal(pick.value); pick.value = '__pick__'; show(); };
        inp.addEventListener('input', show); inp.style.cssText = 'flex:1;min-width:0'; show();
        cell = h('<div class="fcell" style="gap:6px;align-items:center"></div>'); cell.append(box, inp, pick);
      } else if (!opts && type === 'text' && d.user) {
        // a name chosen from the list brings its picture and colour along (…name → …image / …photo / …logo and …color)
        inp.addEventListener('change', () => {
          const hit = picks.names.find(x => x.name.toLowerCase() === inp.value.trim().toLowerCase()); if (!hit) return;
          const pre = k.replace(/(name|text|title|line\d?)$/i, '');
          if (pre === k) return;
          ordered.forEach(o => {
            if (o === k || !o.startsWith(pre)) return;
            const rest = o.slice(pre.length).toLowerCase(), t = (d.types && d.types[o]) || 'text';
            const v = t === 'image' && /^(image|img|photo|logo|pic|picture|badge)$/.test(rest) ? hit.image : t === 'color' && /^(colou?r|bg|background)$/.test(rest) ? hit.color : null;
            const el = v ? box.querySelector(`[data-k="${CSS.escape(o)}"]`) : null;
            if (el) { el.value = v; el.dispatchEvent(new Event('input')); }
          });
        });
      }
      if (plain) {
        // formatted text (1.27.0): how <b> / <i> / <u> look, under the field while it has any
        const rp = h('<div class="rich-pv" title="How the formatting looks (Ctrl+B bold, Ctrl+I italic, Ctrl+U underline)"></div>');
        const showRp = () => { const on = hasRich(inp.value); rp.hidden = !on; if (on) rp.innerHTML = richHtml(inp.value).replace(/<br>|\n/g, ' ⏎ '); };
        inp.addEventListener('input', showRp); inp.__rp = showRp; showRp(); cell.appendChild(rp);
        inp.title = 'Ctrl+B bold · Ctrl+I italic · Ctrl+U underline (on the selected text)';
      }
      if (k in sel.overrides) inp.classList.add('ovr');
      inp.oninput = () => {
        if (inp.value === (data[k] == null ? '' : String(data[k]))) { delete sel.overrides[k]; inp.classList.remove('ovr'); }
        else { sel.overrides[k] = inp.value; inp.classList.add('ovr'); }
        pushPreview();
      };
      if (opts) inp.onchange = inp.oninput;
      inp.onkeydown = e => {
        if (e.key !== 'Enter') return;
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); takeOrUpdate(); return; }
        if (inp.tagName === 'TEXTAREA') { e.stopPropagation(); return; }   // a new line
        if (e.shiftKey && inp.__shiftEnter) { e.preventDefault(); e.stopPropagation(); inp.__shiftEnter(); return; }
        e.preventDefault(); e.stopPropagation(); take();
      };
      if (!isInput && inputs.length + (rm ? 1 : 0) > 0 || (!isInput && !d.user && ordered.length > 14)) { lab.classList.add('extra'); cell.classList.add('extra'); if (k in sel.overrides) { lab.classList.add('ovr-on'); cell.classList.add('ovr-on'); } }
      box.appendChild(lab); box.appendChild(cell);
    });
    const nx = box.querySelectorAll('label.extra').length;
    if (nx) {
      const more = h(`<button class="btn sm ghost" style="grid-column:1/-1;justify-self:start;margin-top:4px"></button>`);
      const txt = () => { more.textContent = box.classList.contains('all') ? 'Show only the fields to fill in' : `All ${nx} values this graphic gets…`; };
      more.onclick = () => { box.classList.toggle('all'); allValues = box.classList.contains('all'); txt(); };
      box.classList.toggle('all', allValues); txt();
      box.appendChild(more);
    } else box.classList.remove('all');
    renderPresets();
    const first = box.querySelector('[data-k="' + CSS.escape(inputs[0] || '') + '"]:not(select)');
    if (first && inputs.length && !first.value) setTimeout(() => first.focus(), 0);
  }
  // ---------------------------------------------------------------- presets: a graphic with its values filled in, under a name
  const presetsOf = id => ((st() && st().presets) || []).filter(p => p.graphic === id);
  function applyPreset(p) {
    if (!def(p.graphic)) { CG.toast('That graphic is no longer loaded', 'err'); return; }
    select(p.graphic, Object.assign({}, p.params || {}), Object.assign({}, p.overrides || {}));
    $('#fields').dataset.keys = '';
  }
  function renderPresets() {
    const box = $('#presets'); if (!box) return;
    const list = sel ? presetsOf(sel.id) : [];
    box.innerHTML = list.map(p => `<span class="btn sm" data-pre="${esc(p.id)}" style="display:inline-flex;gap:6px;align-items:center">${esc(p.name)}<b data-del title="Delete this preset" style="opacity:.6">✕</b></span>`).join('');
    $$('[data-pre]', box).forEach(b => b.onclick = async e => {
      const p = list.find(x => x.id === b.dataset.pre); if (!p) return;
      if (e.target.closest('[data-del]')) { CG.gfx('presets', { list: st().presets.filter(x => x.id !== p.id) }); return; }
      applyPreset(p);
    });
  }
  $('#btn-save-preset').onclick = async () => {
    if (!sel || !data) { CG.toast('Select a graphic first', 'err'); return; }
    const d = def(sel.id), m = rawMerged();
    // what is kept: everything typed or chosen here, plus the fields this graphic is filled in by hand
    const keep = Object.assign({}, sel.overrides);
    (d.inputs || []).forEach(k => { if (!(k in keep) && d.user && m[k] != null && !d.live) keep[k] = String(m[k]); });
    const guess = keep.layout ? String(keep.layout).replace(/[_-]+/g, ' ') : (keep.line1 || keep.title || d.name);
    const r = await CG.modal('Save as preset', `<label class="f"><span>Name of the preset</span><input type="text" name="name" value="${esc(String(guess).slice(0, 40))}" autofocus></label>
      <p class="small muted">Saves the ${Object.keys(keep).length} value${Object.keys(keep).length === 1 ? '' : 's'} you set here for "${esc(d.name)}". Values you did not touch keep following the match. The preset appears above the Data fields and under Captions / Custom → Presets.</p>`, { ok: 'Save' });
    if (!r || !String(r.name || '').trim()) return;
    const all = ((st() && st().presets) || []).filter(p => !(p.graphic === sel.id && p.name.toLowerCase() === String(r.name).trim().toLowerCase()));
    CG.gfx('presets', { list: all.concat([{ name: String(r.name).trim(), graphic: sel.id, params: sel.params, overrides: keep }]) });
    CG.toast('Preset saved', 'ok');
  };
  CG.on('state', () => renderPresets());

  $('#btn-reset-ovr').onclick = () => { if (sel) { sel.overrides = {}; $('#fields').dataset.keys = ''; renderFields(); pushPreview(); } };

  // ================================================================ variables in fields and the Visual editor (1.26.1)
  // A typed value can hold {variables} ({teamA_short} v {teamB_short} - {competition}): RFP Manager fills them from the match on
  // air every time the graphic is played or updated. The Visual editor builds those values from text and variable dropdowns,
  // and moves / scales the graphic: position and scale go to CasparCG as MIXER FILL on the graphic's layer.
  const TOKEN = /\{([A-Za-z_]\w*)\}/g;
  let varList = null, varFor = '', varAt = 0;
  function loadVars(id, fresh) {
    if (!fresh && varList && varFor === id && Date.now() - varAt < 15000) return Promise.resolve(varList);
    return CG.send('gfx', 'vars', { id }).then(m => { varList = m.vars || []; varFor = id; varAt = Date.now(); return varList; }).catch(() => varList || []);
  }
  const varValue = (k, base) => { if (base && base[k] != null && base[k] !== '') return String(base[k]); const v = (varList || []).find(x => x.key === k); return v ? String(v.value) : (k === 'nl' ? '\n' : ''); };
  const fillVars = (t, base) => String(t == null ? '' : t).replace(TOKEN, (m, k) => varValue(k, base));
  const partsOf = (t) => { const out = []; let at = 0, m; t = String(t || ''); TOKEN.lastIndex = 0; while ((m = TOKEN.exec(t))) { if (m.index > at) out.push({ text: t.slice(at, m.index) }); out.push({ key: m[1] }); at = TOKEN.lastIndex; } if (at < t.length || !out.length) out.push({ text: t.slice(at) }); return out; };
  const joinParts = (ps) => ps.map(p => (p.key ? `{${p.key}}` : p.text || '')).join('');
  function varOptions(cur) {
    const groups = new Map();
    for (const v of varList || []) { if (!groups.has(v.group)) groups.set(v.group, []); groups.get(v.group).push(v); }
    const known = (varList || []).some(v => v.key === cur);
    return (cur && !known ? `<option value="${esc(cur)}" selected>{${esc(cur)}}</option>` : '<option value="">Choose a variable…</option>') +
      [...groups].map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(v => `<option value="${esc(v.key)}" ${v.key === cur ? 'selected' : ''}>${esc(v.key)}${v.value !== '' ? ' · ' + esc(String(v.value).replace(/\s+/g, ' ').slice(0, 40)) : ''}</option>`).join('')}</optgroup>`).join('');
  }

  async function openVisual(focusKey) {
    if (!sel || !data) { CG.toast('Select a graphic first', 'err'); return; }
    const d = def(sel.id); if (!d) return;
    await loadVars(sel.id, true);
    try { const pj = await fetch('api/picks' + CG.query).then(r => (r.ok ? r.json() : null)); if (pj) picks = pj; } catch (e) { /* no pictures listed */ }
    const base = Object.assign({}, data), draft = Object.assign({}, sel.overrides);
    const cur = k => (k in draft ? draft[k] : (base[k] == null ? '' : String(base[k])));
    // pictures for a text (1.28.0): the logos and photos of the match and the image library, and the picture variables
    const imgChoices = () => {
      const groups = new Map();
      for (const x of (picks.images || [])) { if (!groups.has(x.group)) groups.set(x.group, []); groups.get(x.group).push([x.url, x.label]); }
      const vimg = (varList || []).filter(v => /(_logo|_image|_photo|_flag|_badge)$/.test(v.key)).map(v => [`{${v.key}}`, v.key + (v.value ? '' : ' (empty now)')]);
      if (vimg.length) groups.set('Variables (follow the match)', vimg);
      return '<option value="">Picture…</option>' + [...groups].map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(([u, n2]) => `<option value="${esc(u)}">${esc(n2)}</option>`).join('')}</optgroup>`).join('') + '<option value="__url">Address of a picture…</option>';
    };
    const askImg = async v => { if (v !== '__url') return v; const r = await CG.modal('Picture', '<label class="f"><span>Address (https://… or /media/…)</span><input type="text" name="u" autofocus></label>', { ok: 'Put in' }); const u = r && String(r.u || '').trim(); return u && /^(https?:\/\/|\/|file:\/\/)/i.test(u) ? u : ''; };
    const pos0 = Object.assign({ x: 0, y: 0, s: 100 }, ((st().gfx || {}).pos || {})[sel.id] || {}), pos = Object.assign({}, pos0);
    // the fields: the ones to fill in, the usual text lines, and any other chosen from the list
    const plainKey = k => !(d.options && d.options[k]) && !['image', 'color'].includes((d.types && d.types[k]) || '') && typeof base[k] !== 'object';
    const all = Object.keys(base).filter(k => k !== 'graphic_id' && plainKey(k));
    const shown = [...new Set([].concat(d.inputs || [], ['line1', 'line2', 'line3', 'title', 'subtitle', 'label'].filter(k => k in base), focusKey ? [focusKey] : [], Object.keys(sel.overrides)))].filter(k => all.includes(k) || k in draft);
    const SC = 1 / 3;
    const wrap = h(`<div class="ve-back"><div class="ve" role="dialog" aria-label="Visual editor">
      <div class="ve-head"><b>Visual editor</b> <span class="muted">${esc(d.name)}</span><span class="sp"></span><label class="ve-state small" title="Show the graphic as it looks after NEXT (its states / steps) to edit the texts there. Only the preview here changes, not what is on air.">State <select data-x="state"><option value="0">1 · after TAKE</option></select></label><button class="btn sm ghost" data-x="close">✕</button></div>
      <div class="ve-body">
        <div class="ve-left">
          <div class="ve-stage"><div class="ve-g"><iframe title="Preview" scrolling="no"></iframe></div><div class="ve-safe"></div><div class="ve-grab" title="Drag to move the graphic"></div></div>
          <div class="ve-pos">
            <label>X <input type="number" data-p="x" step="1"></label><label>Y <input type="number" data-p="y" step="1"></label>
            <label class="grow">Scale <input type="range" data-p="sr" min="25" max="200" step="1"></label><label><input type="number" data-p="s" min="10" max="400" step="1"> %</label>
            <button class="btn sm ghost" data-x="reset">Reset position</button>
          </div>
          <p class="small muted"><b>Click a text on the graphic to type in it</b> – it changes as you type (the bar over it has bold, italic, underline, colour, size and the variables; Ctrl+B / I / U work too; Enter or Esc to finish). Drag the graphic, or type X / Y (pixels of 1920 × 1080) and the scale. It goes to CasparCG as MIXER FILL on layer ${esc(d.layer)}, every time this graphic is played (and straight away when it is on air). Arrow keys nudge 1 px, with Shift 10 px.</p>
        </div>
        <div class="ve-right"><div class="ve-fields"></div>
          <div class="row"><select class="ve-more"><option value="">Add another field…</option>${all.filter(k => !shown.includes(k)).map(k => `<option value="${esc(k)}">${esc((d.labels && d.labels[k]) || k)}</option>`).join('')}</select></div>
          <p class="small muted">Each field is text and variables in a row: pick a variable from the list (its value now is shown next to it), add text between them. Variables follow the match by themselves while the graphic is on air.</p>
        </div>
      </div>
      <div class="ve-foot"><span class="sp"></span><button class="btn ghost" data-x="close">Cancel</button><button class="btn primary" data-x="apply">Apply</button></div>
    </div></div>`);
    document.body.appendChild(wrap);
    const frameEl = $('iframe', wrap), g = $('.ve-g', wrap), stage = $('.ve-stage', wrap);
    let ready = false;
    frameEl.src = `templates/${d.template}.html` + (CG.pcQuery || '');
    const filled = () => { const o = Object.assign({}, base); for (const [k, v] of Object.entries(draft)) o[k] = fillVars(v, base); return o; };
    let editing = null;   // { key, el, mode: 'inline' | 'box' } while typing on the graphic
    const paintFrame = () => { if (!ready || (editing && editing.mode === 'inline')) return; try { frameEl.contentWindow.update(JSON.stringify(filled())); } catch (e) { /* not a template */ } };
    const editors = {};
    // states (1.29.0): the preview plays, then NEXT as often as the chosen state needs, so the texts of every state can be edited
    const stateSel = $('[data-x=state]', wrap);
    let wantState = 0, stateRun = 0;
    const fillStates = () => {
      let n = 4;
      try { const w = frameEl.contentWindow; const c = typeof w.stateCount === 'function' ? w.stateCount() : w.stateCount; if (Number(c) > 0) n = Math.min(20, Math.round(Number(c))); } catch (e) { /* another origin */ }
      stateSel.innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i}">${i + 1} · ${i ? `after ${i}× NEXT` : 'after TAKE'}</option>`).join('');
      stateSel.value = String(Math.min(wantState, n - 1));
    };
    const toState = async () => {
      const run = ++stateRun;
      try { frameEl.contentWindow.play(); } catch (e) { /* none */ }
      for (let i = 0; i < wantState; i++) {
        await new Promise(r => setTimeout(r, 450));
        if (run !== stateRun) return;
        try { frameEl.contentWindow.next(); } catch (e) { return; }
      }
    };
    stateSel.onchange = () => {
      const n = Number(stateSel.value) || 0;
      if (editing) stopEditing();
      if (n > wantState && ready) {             // further on: only the extra NEXTs
        const extra = n - wantState; wantState = n; const run = ++stateRun;
        (async () => { for (let i = 0; i < extra; i++) { if (i) await new Promise(r => setTimeout(r, 450)); if (run !== stateRun) return; try { frameEl.contentWindow.next(); } catch (e) { return; } } })();
        return;
      }
      wantState = n; ready = false; stateRun++;   // back: start the preview again
      frameEl.src = frameEl.src;
    };
    frameEl.onload = () => { ready = true; fillStates(); paintFrame(); toState(); };
    // while the graphic is on air (or in preview), moving it here moves it in CasparCG and the outputs straight away (1.28.0)
    let liveT = null, liveSent = JSON.stringify(pos0);
    const liveMove = () => {
      if (liveT) return;
      liveT = setTimeout(() => {
        liveT = null;
        const now = JSON.stringify({ x: pos.x, y: pos.y, s: pos.s });
        if (now === liveSent || !(st() && st().gfx.onAir.some(e => e.graphicId === d.id))) return;
        liveSent = now; CG.send('gfx', 'position', { id: d.id, x: pos.x, y: pos.y, s: pos.s }).catch(() => {});
      }, 120);
    };
    const paintPos = () => {
      liveMove();
      g.style.transform = `translate(${pos.x}px, ${pos.y}px) scale(${pos.s / 100})`;
      $('[data-p=x]', wrap).value = pos.x; $('[data-p=y]', wrap).value = pos.y; $('[data-p=s]', wrap).value = pos.s; $('[data-p=sr]', wrap).value = Math.max(25, Math.min(200, pos.s));
    };
    paintPos();
    $$('.ve-pos input', wrap).forEach(i => i.oninput = () => { const v = Number(i.value) || 0; if (i.dataset.p === 'sr' || i.dataset.p === 's') pos.s = Math.max(10, Math.min(400, v || 100)); else pos[i.dataset.p] = Math.round(v); paintPos(); });
    // drag to move
    const grab = $('.ve-grab', wrap);
    grab.onpointerdown = e => {
      grab.setPointerCapture(e.pointerId); const sx = e.clientX, sy = e.clientY, x0 = pos.x, y0 = pos.y, k = stage.getBoundingClientRect().width / 1920;
      let moved = false;
      grab.onpointermove = m => { if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return; moved = true; pos.x = Math.round(x0 + (m.clientX - sx) / k); pos.y = Math.round(y0 + (m.clientY - sy) / k); paintPos(); };
      grab.onpointerup = u => { grab.onpointermove = null; grab.onpointerup = null; if (!moved) editAt(u.clientX, u.clientY); };
    };
    grab.tabIndex = 0;
    grab.onkeydown = e => { const n = e.shiftKey ? 10 : 1, mv = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key]; if (!mv) return; e.preventDefault(); pos.x += mv[0]; pos.y += mv[1]; paintPos(); };
    $('[data-x=reset]', wrap).onclick = () => { pos.x = 0; pos.y = 0; pos.s = 100; paintPos(); };
    const fitStage = () => { const w = stage.clientWidth; $('.ve-g', wrap).parentElement.style.setProperty('--k', w / 1920); };
    fitStage(); window.addEventListener('resize', fitStage);
    // the field editors
    const box = $('.ve-fields', wrap);
    function fieldEditor(k) {
      const ps = partsOf(cur(k));
      const el = h(`<div class="ve-field"><div class="ve-fh"><b>${esc((d.labels && d.labels[k]) || k)}</b><span class="sp"></span><span class="ve-fmt"><button class="btn sm ghost" data-f="b" title="Bold (Ctrl+B): the selected text, or the variable last clicked"><b>B</b></button><button class="btn sm ghost" data-f="i" title="Italic (Ctrl+I)"><i>I</i></button><button class="btn sm ghost" data-f="u" title="Underline (Ctrl+U)"><u>U</u></button><input type="color" class="ve-col" value="#ffb000" title="Colour of the selected text (or the variable last clicked)"><select class="ve-size" title="Size of the selected text, per cent of the line"><option value="">Size</option>${[50, 75, 90, 110, 125, 150, 200].map(v => `<option value="${v}">${v}%</option>`).join('')}</select><select class="ve-case" title="ALL CAPS, lowercase or Title Case for this whole field"><option value="">Case</option><option value="upper">ALL CAPS</option><option value="lower">lowercase</option><option value="title">Title Case</option><option value="none">As typed</option></select></span><select class="ve-img" title="Put a picture in this field (as high as the text)">${imgChoices().replace('Picture…', '+ Picture')}</select><button class="btn sm ghost" data-a="var">+ Variable</button><button class="btn sm ghost" data-a="text">+ Text</button><button class="btn sm ghost" data-a="clear" title="Back to what the graphic sends by itself">Reset</button></div>
        <div class="ve-parts"></div><div class="ve-out" title="What goes out now"></div></div>`);
      const list = $('.ve-parts', el), outEl = $('.ve-out', el);
      const save = () => { draft[k] = joinParts(ps); if (draft[k] === (base[k] == null ? '' : String(base[k]))) delete draft[k]; const ft = fillVars(cur(k), base); outEl.innerHTML = ft ? richHtml(ft).replace(/\n/g, '<br>') : '–'; outEl.classList.toggle('same', !(k in draft)); paintFrame(); };
      let lastPart = -1;   // the part last clicked: B / I / U work on its selected text, or on the whole variable
      const paint = () => {
        list.innerHTML = '';
        ps.forEach((p, i) => {
          const row = p.key != null ? h(`<div class="ve-part var"><select>${varOptions(p.key)}</select><span class="ve-val"></span><span class="ve-vstyle" title="Style of this variable"><button class="btn sm ghost" data-vf="b"><b>B</b></button><button class="btn sm ghost" data-vf="i"><i>I</i></button><button class="btn sm ghost" data-vf="u"><u>U</u></button><input type="color" class="ve-vcol" value="#ffffff" title="Colour of this variable"><select class="ve-vsize" title="Size of this variable"><option value="">%</option>${[50, 75, 90, 110, 125, 150, 200].map(v => `<option value="${v}">${v}%</option>`).join('')}</select><select class="ve-vcase" title="ALL CAPS, lowercase or Title Case for this variable"><option value="">Aa</option><option value="upper">ALL CAPS</option><option value="lower">lowercase</option><option value="title">Title Case</option><option value="none">As typed</option></select></span></div>`) : h(`<div class="ve-part txt"><input type="text" spellcheck="false" placeholder="text"></div>`);
          const tools = h(`<span class="ve-tools"><button class="btn sm ghost" title="Move left / up" data-m="-1">↑</button><button class="btn sm ghost" title="Move right / down" data-m="1">↓</button><button class="btn sm ghost" title="Remove" data-m="x">✕</button></span>`);
          row.appendChild(tools);
          if (p.key != null) { const s = $('select', row), val = $('.ve-val', row); const sv = () => { val.textContent = p.key ? '= ' + (varValue(p.key) || '(empty now)') : ''; }; s.onchange = () => { p.key = s.value; sv(); save(); }; s.onfocus = () => { lastPart = i; }; sv();
            // the variable's own style (1.28.0): bold / italic / underline / colour / size around it
            $$('[data-vf]', row).forEach(bb => { bb.onmousedown = e => e.preventDefault(); bb.onclick = () => { lastPart = i; fmtPart(bb.dataset.vf); }; });
            $('.ve-vcol', row).onchange = e => { lastPart = i; fmtPart('color', `<color=${e.target.value}>`); };
            $('.ve-vcase', row).onchange = e => { const v = e.target.value; e.target.value = ''; if (!v) return; lastPart = i; fmtPart('case', `<case=${v}>`); };
            $('.ve-vsize', row).onchange = e => { const v = e.target.value; if (!v) return; lastPart = i; fmtPart('size', `<size=${v}>`); }; }
          else { const t = $('input', row); t.value = p.text; t.dataset.rich = ''; t.title = 'Ctrl+B bold · Ctrl+I italic · Ctrl+U underline on the selected text'; t.oninput = () => { p.text = t.value; save(); }; t.onfocus = () => { lastPart = i; }; }
          $$('[data-m]', tools).forEach(b => b.onclick = () => { const m = b.dataset.m; if (m === 'x') ps.splice(i, 1); else { const j = i + Number(m); if (j < 0 || j >= ps.length) return; [ps[i], ps[j]] = [ps[j], ps[i]]; } if (!ps.length) ps.push({ text: '' }); paint(); save(); });
          list.appendChild(row);
        });
      };
      // B / I / U: the selected text of a text part (as Ctrl+B), or a whole variable: <b>{teamA_name}</b>
      const fmtPart = (tag, openTag) => {
        if (editing && editing.key === k) { stageFmt(tag, openTag); return; }   // typing on the graphic: format there
        const p = ps[lastPart], rows = $$('.ve-part', list);
        if (!p) { CG.toast('Click a text or a variable first', 'err'); return; }
        if (p.key == null) { const t = $('input', rows[lastPart]); if (t) { t.focus(); if (t.selectionStart === t.selectionEnd) t.select(); toggleTag(t, tag, openTag); } return; }
        const before = ps[lastPart - 1], after = ps[lastPart + 1], open = openTag || `<${tag}>`, close = `</${tag}>`;
        if (before && before.key == null && before.text.endsWith(open) && after && after.key == null && after.text.startsWith(close)) { before.text = before.text.slice(0, -open.length); after.text = after.text.slice(close.length); }
        else { ps.splice(lastPart + 1, 0, { text: close }); ps.splice(lastPart, 0, { text: open }); lastPart++; }
        paint(); save();
      };
      $$('[data-f]', el).forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => fmtPart(b.dataset.f); });
      $('.ve-col', el).onchange = e => fmtPart('color', `<color=${e.target.value}>`);
      // the case of the whole field: <case=upper> around everything (again: changes it; As typed: takes it off)
      $('.ve-case', el).onchange = e => {
        const v = e.target.value; e.target.value = ''; if (!v) return;
        if (editing && editing.key === k) { const doc = frameEl.contentDocument, rg = doc.createRange(); rg.selectNodeContents(editing.el); const sl = doc.getSelection(); sl.removeAllRanges(); sl.addRange(rg); stageFmt('case', `<case=${v}>`); return; }
        let txt = joinParts(ps).replace(/^<case=\w+>([\s\S]*)<\/case>$/i, '$1');
        if (v !== 'none') txt = `<case=${v}>${txt}</case>`;
        ps.splice(0, ps.length, ...partsOf(txt)); paint(); save();
      };
      $('.ve-size', el).onchange = e => { if (e.target.value) fmtPart('size', `<size=${e.target.value}>`); e.target.value = ''; };
      $('.ve-img', el).onchange = async e => { const v = await askImg(e.target.value); e.target.value = ''; if (!v) return; if (editing && editing.key === k) { stageImg(v); return; } ps.push({ text: `<img=${v}>` }); paint(); save(); };
      $('[data-a=var]', el).onclick = () => { if (ps.length && ps[ps.length - 1].key != null) ps.push({ text: ' ' }); ps.push({ key: '' }); paint(); save(); const ss = $$('select', list); ss[ss.length - 1].focus(); };
      $('[data-a=text]', el).onclick = () => { ps.push({ text: '' }); paint(); save(); const ii = $$('input', list); if (ii.length) ii[ii.length - 1].focus(); };
      $('[data-a=clear]', el).onclick = () => { delete draft[k]; ps.splice(0, ps.length, ...partsOf(cur(k))); paint(); save(); };
      paint(); save();
      editors[k] = { el, reload: () => { ps.splice(0, ps.length, ...partsOf(cur(k))); paint(); const ft = fillVars(cur(k), base); outEl.innerHTML = ft ? richHtml(ft).replace(/\n/g, '<br>') : '–'; outEl.classList.toggle('same', !(k in draft)); } };
      return el;
    }
    shown.forEach(k => box.appendChild(fieldEditor(k)));
    const fieldFor = k => { if (!editors[k]) { box.appendChild(fieldEditor(k)); const o2 = $('.ve-more', wrap).querySelector(`option[value="${CSS.escape(k)}"]`); if (o2) o2.remove(); } return editors[k]; };

    // ---- typing on the graphic itself (1.28.0): click a text on the stage and type – the graphic changes as you type.
    // A field without variables is edited right in the graphic (Ctrl+B / I / U too); one with {variables} opens a box over
    // it with the text and the variables, and the graphic follows each key.
    const ALLOWED = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', SUP: 'sup', SUB: 'sub' };
    function serialize(node) {
      let out = '';
      node.childNodes.forEach((c, idx) => {
        if (c.nodeType === 3) { out += c.nodeValue; return; }
        if (c.nodeType !== 1) return;
        if (c.tagName === 'BR') { out += '<br>'; return; }
        if (c.tagName === 'IMG') { const src = c.getAttribute('data-src') || c.getAttribute('src') || ''; if (src) out += `<img=${src}>`; return; }
        if ((c.tagName === 'DIV' || c.tagName === 'P') && (idx > 0 || out)) out += '<br>';
        let tags = []; const t = ALLOWED[c.tagName]; if (t) tags.push(t);
        const st = c.style || {};
        if (/^(bold|[6-9]00)$/.test(st.fontWeight || '')) tags.push('b');
        if (st.fontStyle === 'italic') tags.push('i');
        if (/underline/.test(st.textDecoration || st.textDecorationLine || '')) tags.push('u');
        tags = [...new Set(tags)];
        const opens = tags.map(x => `<${x}>`), names = tags.slice();
        const col = toHex(st.color || (c.tagName === 'FONT' ? c.getAttribute('color') : ''));
        if (col) { opens.push(`<color=${col}>`); names.push('color'); }
        const tcase = { uppercase: 'upper', lowercase: 'lower', capitalize: 'title' }[st.textTransform || ''];
        if (tcase) { opens.push(`<case=${tcase}>`); names.push('case'); }
        const fsz = /^(\d+(\.\d+)?)%$/.exec(st.fontSize || '');
        if (fsz) { opens.push(`<size=${Math.round(+fsz[1])}>`); names.push('size'); }
        out += opens.join('') + serialize(c) + names.reverse().map(x => `</${x}>`).join('');
      });
      return out.replace(/\u00a0/g, ' ');
    }
    function toHex(c) {
      c = String(c || '').trim(); if (!c) return '';
      if (/^#[0-9a-f]{3,8}$/i.test(c)) return c.toLowerCase();
      const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c); return m ? '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join('') : '';
    }
    // format on the stage: the text being typed in the graphic (B / I / U, colour, size) or in the box over it
    function stageFmt(tag, openTag) {
      if (!editing) return;
      if (editing.mode === 'box') { const t = editing.box; t.focus(); if (t.selectionStart === t.selectionEnd) t.select(); toggleTag(t, tag, openTag); return; }
      const doc = frameEl.contentDocument, el2 = editing.el; el2.focus();
      const sl = doc.getSelection(); if (!sl.rangeCount || sl.isCollapsed) { const rg = doc.createRange(); rg.selectNodeContents(el2); sl.removeAllRanges(); sl.addRange(rg); }
      if (tag === 'b' || tag === 'i' || tag === 'u') doc.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[tag]);
      else if (tag === 'color') { doc.execCommand('styleWithCSS', false, true); doc.execCommand('foreColor', false, /=(#[0-9a-f]+)/i.exec(openTag)[1]); doc.execCommand('styleWithCSS', false, false); }
      else if (tag === 'size') { const rg = sl.getRangeAt(0), sp = doc.createElement('span'); sp.style.fontSize = /=(\d+)/.exec(openTag)[1] + '%'; sp.appendChild(rg.extractContents()); rg.insertNode(sp); }
      else if (tag === 'case') { const rg = sl.getRangeAt(0), sp = doc.createElement('span'); sp.setAttribute('data-tag', 'case'); sp.style.textTransform = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize', none: 'none' }[/=(\w+)/.exec(openTag)[1]]; sp.appendChild(rg.extractContents()); rg.insertNode(sp); }
      el2.oninput();
    }
    // a variable at the caret: in the graphic it shows as {name} until you finish, then its value
    function stageImg(src) {
      if (!editing || !src) return;
      if (editing.mode === 'box' || /^\{/.test(src)) { if (editing.mode === 'inline') { const doc = frameEl.contentDocument; editing.el.focus(); doc.execCommand('insertText', false, `<img=${src}>`); editing.el.oninput(); return; } const t = editing.box, a = t.selectionStart; t.value = t.value.slice(0, a) + `<img=${src}>` + t.value.slice(t.selectionEnd); t.oninput(); return; }
      const doc = frameEl.contentDocument, u = /^img_/.test(src) ? '/media/' + src : src; editing.el.focus();
      doc.execCommand('insertHTML', false, `<img data-src="${esc(src)}" src="${esc(u)}" alt="" style="height:1.1em;width:auto;vertical-align:-0.2em">`); editing.el.oninput();
    }
    function stageVar(key) {
      if (!editing || !key) return;
      if (editing.mode === 'box') { const t = editing.box, a = t.selectionStart, b = t.selectionEnd; t.value = t.value.slice(0, a) + `{${key}}` + t.value.slice(b); t.focus(); t.setSelectionRange(a + key.length + 2, a + key.length + 2); t.oninput(); return; }
      const doc = frameEl.contentDocument; editing.el.focus(); doc.execCommand('insertText', false, `{${key}}`); editing.el.oninput();
    }
    // the little toolbar over the text being typed: B / I / U, colour, size and a variable to put in
    const tb = h(`<div class="ve-tb" hidden><button class="btn sm" data-t="b" title="Bold (Ctrl+B)"><b>B</b></button><button class="btn sm" data-t="i" title="Italic (Ctrl+I)"><i>I</i></button><button class="btn sm" data-t="u" title="Underline (Ctrl+U)"><u>U</u></button>
      <input type="color" value="#ffb000" title="Colour"><select data-t="size" title="Size"><option value="">Size</option>${[50, 75, 90, 110, 125, 150, 200].map(v => `<option value="${v}">${v}%</option>`).join('')}</select>
      <select data-t="case" title="ALL CAPS, lowercase or Title Case for the selected text"><option value="">Aa</option><option value="upper">ALL CAPS</option><option value="lower">lowercase</option><option value="title">Title Case</option><option value="none">As typed</option></select><select data-t="img" title="Put a picture in at the caret (as high as the text)">${imgChoices()}</select><select data-t="var" title="Put a variable in at the caret">${varOptions('').replace('Choose a variable…', '+ Variable…')}</select><button class="btn sm primary" data-t="done">Done</button></div>`);
    stage.appendChild(tb);
    $$('button, select, input', tb).forEach(x => x.addEventListener('mousedown', e => { if (x.tagName === 'BUTTON') e.preventDefault(); e.stopPropagation(); }));
    tb.addEventListener('pointerdown', e => e.stopPropagation());
    $$('[data-t=b],[data-t=i],[data-t=u]', tb).forEach(b => b.onclick = () => stageFmt(b.dataset.t));
    $('input[type=color]', tb).onchange = e => stageFmt('color', `<color=${e.target.value}>`);
    $('[data-t=size]', tb).onchange = e => { if (e.target.value) stageFmt('size', `<size=${e.target.value}>`); e.target.value = ''; };
    $('[data-t=case]', tb).onchange = e => { const v = e.target.value; e.target.value = ''; if (v) stageFmt('case', `<case=${v}>`); };
    $('[data-t=img]', tb).onchange = async e => { const v = await askImg(e.target.value); e.target.value = ''; if (v) stageImg(v); };
    $('[data-t=var]', tb).onchange = e => { const v = e.target.value; e.target.value = ''; if (v) stageVar(v); };
    $('[data-t=done]', tb).onclick = () => stopEditing();
    const showTb = (el2) => {
      const r = stage.getBoundingClientRect(), br = el2.getBoundingClientRect(), k2 = r.width / 1920, sc2 = pos.s / 100;
      const lx = ((br.left - 960) * sc2 + 960 + pos.x) * k2, ly = ((br.top - 540) * sc2 + 540 + pos.y) * k2;
      tb.hidden = false; tb.style.left = Math.max(0, Math.min(r.width - 470, lx)) + 'px'; tb.style.top = Math.max(0, ly - 40) + 'px';
    };
    function fieldAt(el, doc) {
      const vals = Object.keys(base).filter(k => all.includes(k) || k in draft).map(k => [k, fillVars(cur(k), base).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()]).filter(x => x[1]);
      for (let n = el, i = 0; n && n !== doc.body && i < 5; n = n.parentElement, i++) {
        if (n.getAttribute && n.getAttribute('data-f')) return { key: n.getAttribute('data-f'), el: n };
        const txt = (n.textContent || '').replace(/\s+/g, ' ').trim();
        const hit = txt && vals.find(x => x[1].toLowerCase() === txt.toLowerCase());
        if (hit) return { key: hit[0], el: n };
      }
      return null;
    }
    function stopEditing() {
      if (!editing) return;
      const e = editing; editing = null;
      if (e.mode === 'inline') { e.el.contentEditable = 'false'; e.el.style.outline = ''; e.el.style.minWidth = ''; }
      if (e.box) e.box.remove();
      tb.hidden = true;
      paintFrame();
    }
    function editAt(cx, cy) {
      if (!ready) return;
      const doc = frameEl.contentDocument; if (!doc) return;
      const r = stage.getBoundingClientRect(), k = r.width / 1920, sc = pos.s / 100;
      const gx = (cx - r.left) / k, gy = (cy - r.top) / k;
      const ix = (gx - 960 - pos.x) / sc + 960, iy = (gy - 540 - pos.y) / sc + 540;
      stopEditing();
      const hit = fieldAt(doc.elementFromPoint(ix, iy), doc);
      if (!hit) { CG.toast('Click on a text of the graphic to type in it', 'err'); return; }
      const key = hit.key, ed = fieldFor(key);
      ed.el.scrollIntoView({ block: 'nearest' });
      if (!/\{[A-Za-z_]\w*\}/.test(cur(key))) {
        // right in the graphic
        editing = { key, el: hit.el, mode: 'inline' };
        hit.el.contentEditable = 'true'; hit.el.style.outline = '3px dashed #ffb000'; hit.el.style.minWidth = '40px'; hit.el.spellcheck = false;
        hit.el.focus();
        try { const rg = doc.caretRangeFromPoint(ix, iy); if (rg) { const sel2 = doc.getSelection(); sel2.removeAllRanges(); sel2.addRange(rg); } } catch (er) { /* caret at the start */ }
        hit.el.oninput = () => { draft[key] = serialize(hit.el); if (draft[key] === (base[key] == null ? '' : String(base[key]))) delete draft[key]; ed.reload(); };
        hit.el.onkeydown = ev => {
          const m = (ev.ctrlKey || ev.metaKey) && !ev.altKey && { b: 'bold', i: 'italic', u: 'underline' }[String(ev.key).toLowerCase()];
          if (m) { ev.preventDefault(); doc.execCommand(m); hit.el.oninput(); return; }
          if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); stopEditing(); }
          if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stopEditing(); }
        };
        hit.el.onblur = () => setTimeout(() => { if (editing && editing.el === hit.el && doc.activeElement !== hit.el && !tb.contains(document.activeElement)) stopEditing(); }, 150);
        showTb(hit.el);
        return;
      }
      // a field with variables: a box over the text
      const br = hit.el.getBoundingClientRect(), lx = ((br.left - 960) * sc + 960 + pos.x) * k, ly = ((br.top - 540) * sc + 540 + pos.y) * k;
      const inp = h(`<input type="text" class="ve-inbox" data-rich spellcheck="false" title="Type here: the graphic follows. {variables} stay variables. Enter or Esc to finish.">`);
      inp.style.left = Math.max(0, lx) + 'px'; inp.style.top = Math.max(0, ly - 34) + 'px'; inp.style.width = Math.max(220, br.width * sc * k + 40) + 'px';
      inp.value = cur(key); stage.appendChild(inp); inp.focus();
      editing = { key, el: hit.el, mode: 'box', box: inp };
      inp.oninput = () => { draft[key] = inp.value; if (draft[key] === (base[key] == null ? '' : String(base[key]))) delete draft[key]; ed.reload(); paintFrame(); };
      inp.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stopEditing(); } };
      inp.onblur = () => setTimeout(() => { if (editing && editing.box === inp && document.activeElement !== inp && !tb.contains(document.activeElement)) stopEditing(); }, 150);
      showTb(hit.el); tb.style.top = Math.max(0, parseFloat(inp.style.top) - 40) + 'px';
    }
    $('.ve-more', wrap).onchange = e => { const k = e.target.value; if (!k) return; box.appendChild(fieldEditor(k)); e.target.selectedOptions[0].remove(); e.target.value = ''; };
    if (focusKey) { const f = [...$$('.ve-field', box)].find(x => $('b', x).textContent === ((d.labels && d.labels[focusKey]) || focusKey)); if (f) f.scrollIntoView({ block: 'nearest' }); }
    const close = () => { wrap.remove(); window.removeEventListener('resize', fitStage); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (editing) stopEditing(); else cancel(); } };
    document.addEventListener('keydown', onKey, true);
    const cancel = () => { if (liveSent !== JSON.stringify(pos0)) CG.send('gfx', 'position', { id: d.id, x: pos0.x, y: pos0.y, s: pos0.s }).catch(() => {}); close(); };
    $$('[data-x=close]', wrap).forEach(b => b.onclick = cancel);
    $('[data-x=apply]', wrap).onclick = async () => {
      stopEditing();
      if (!sel || sel.id !== d.id) { close(); return; }
      sel.overrides = Object.assign({}, draft);
      $('#fields').dataset.keys = ''; renderFields(); pushPreview();
      try {
        clearTimeout(liveT); liveT = null;
        if (pos.x !== pos0.x || pos.y !== pos0.y || pos.s !== pos0.s || liveSent !== JSON.stringify(pos0)) await CG.send('gfx', 'position', { id: d.id, x: pos.x, y: pos.y, s: pos.s });
        const on = st() && st().gfx.onAir.some(e => e.graphicId === d.id && !e.preview);
        if (on) await CG.gfx('update', payload(false));
        CG.toast(on ? 'Updated on air' : 'Saved – TAKE to put it on air', 'ok');
      } catch (e) { CG.toast(e.message, 'err'); }
      close();
    };
  }
  $('#btn-visual').onclick = () => openVisual();

  // ---------------------------------------------------------------- in-browser preview
  const pv = $('#preview');
  const scaleFrame = () => { if (frame) frame.style.transform = `scale(${pv.clientWidth / 1920})`; };
  new ResizeObserver(scaleFrame).observe(pv);

  function pushPreview() {
    if (!sel || !data) return;
    const d = def(sel.id);
    if (frameTemplate !== d.template) {
      if (frame) frame.remove();
      frameReady = false; framePlayed = false;
      frameTemplate = d.template;
      frame = document.createElement('iframe');
      frame.src = `templates/${d.template}.html` + (CG.pcQuery || '');
      frame.onload = () => { frameReady = true; framePlayed = false; sendToFrame(); };
      pv.appendChild(frame);
      scaleFrame();
      $('#preview-ph').textContent = 'Loading template…';
      return;
    }
    sendToFrame();
  }

  function sendToFrame() {
    if (!frame || !frameReady || !sel || !data) return;
    const w = frame.contentWindow;
    try {
      if (typeof w.update !== 'function') throw new Error('no update()');
      w.update(JSON.stringify(merged()));
      if (!framePlayed && typeof w.play === 'function') { w.play(); framePlayed = true; }
      $('#preview-ph').textContent = '';
    } catch (e) {
      $('#preview-ph').innerHTML = `Preview unavailable for <span class="mono">${esc(frameTemplate)}</span>.<br>The template isn't in the server's templates folder (it may only exist on the CasparCG machine).`;
    }
  }

  // ---------------------------------------------------------------- actions
  function payload(preview) {
    return { id: sel.id, params: sel.params, overrides: sel.overrides, preview: !!preview };
  }
  function take() { if (sel) CG.gfx('show', payload(false)); }
  // Ctrl+Enter in a field: changes the graphic if it is on air already, otherwise takes it
  function takeOrUpdate() {
    if (!sel) return;
    const on = st() && st().gfx.onAir.some(e => e.graphicId === sel.id && !e.preview);
    if (on) { CG.gfx('update', payload(false)); CG.toast('Updated on air', 'ok'); } else take();
  }
  $('#btn-take').onclick = take;
  $('#btn-pvw').onclick = () => { if (sel) CG.gfx('show', payload(true)); };
  $('#btn-update').onclick = () => { if (sel) CG.gfx('update', payload(false)); };
  $('#btn-out').onclick = () => { if (sel) CG.gfx('hide', { id: sel.id }); };
  $('#btn-hideall').onclick = () => CG.gfx('hideAll', { includePreview: false });
  $('#btn-clear-pvw').onclick = () => {
    (st() ? st().gfx.onAir : []).filter(e => e.preview).forEach(e => CG.gfx('hideKey', { key: e.key }));
  };

  function renderOnAir() {
    const box = $('#onair'), list = st().gfx.onAir;
    box.innerHTML = list.length ? '' : '<span class="muted small">Nothing on air</span>';
    list.forEach(e => {
      const it = h(`<div class="onair-item ${e.preview ? 'pv' : ''}"><span class="badge ${e.preview ? '' : 'live'}" style="${e.preview ? 'background:var(--green)' : ''}">${e.preview ? 'PVW' : 'PGM'}</span>
        <span><b>${esc(e.name)}</b> <span class="ly">${e.key}</span></span>
        <button class="btn sm" data-next title="Template next()">NEXT</button><button class="btn sm" data-out>OUT</button></div>`);
      $('[data-out]', it).onclick = () => CG.gfx('hideKey', { key: e.key });
      $('[data-next]', it).onclick = () => CG.gfx('invoke', { key: e.key, method: 'next' });
      $('b', it).style.cursor = 'pointer';
      $('b', it).onclick = () => select(e.graphicId, e.params || {}, e.overrides || {});
      box.appendChild(it);
    });
    renderInvokes();
  }
  // The selected graphic is in Program: its invoke buttons (set on the template in RFP Manager), NEXT, and a box for any other method.
  const btnTitle = v => (v.actions || []).map(a => ({ invoke: `invoke ${a.method}`, show: 'take', hide: 'take off', update: 'update', set: `set ${a.field}`, amcp: 'AMCP command', wait: `wait ${a.ms} ms`, macro: 'macro', device: `${a.target} ${a.method}` })[a.do] + (a.target && def(a.target) ? ' → ' + def(a.target).name : '')).join('  +  ');
  // the values in the Data panel go along with a press, for the graphic they belong to
  const freshFor = id => (sel && data && sel.id === id ? { params: sel.params, overrides: sel.overrides } : undefined);
  // INVOKE 1–4 (1.21.9): the selected graphic's own buttons (set on the template in RFP Manager), live while it is on air
  function renderInvokes() {
    const box = $('#invokes'); if (!box) return;
    const e = sel && st() ? st().gfx.onAir.find(x => x.graphicId === sel.id && !x.preview) : null;
    const list = sel ? (def(sel.id) || {}).invokes || [] : [];
    const n = Math.max(4, list.length);
    const sig = (e ? e.key : '') + '|' + (sel ? sel.id : '') + '|' + JSON.stringify(list);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = Array.from({ length: n }, (_, i) => { const v = list[i]; return `<button class="gc-b inv" data-inv="${i}" data-hk="inv:${i}" ${e && v ? '' : 'disabled'} title="${esc(v ? v.label + ' – ' + btnTitle(v) + (e ? '' : ' (take the graphic first)') : 'No invoke ' + (i + 1) + ' on this graphic')}">${esc(v ? v.label : 'INVOKE ' + (i + 1))}</button>`; }).join('');
    $$('[data-inv]', box).forEach(b => b.onclick = () => { const x = st().gfx.onAir.find(y => y.graphicId === sel.id && !y.preview); if (x) CG.gfx('button', { graphic: sel.id, index: Number(b.dataset.inv), key: x.key, fresh: freshFor(sel.id) }); });
  }

  document.addEventListener('click', e => { $$('details.pill-menu[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('a')) d.removeAttribute('open'); }); });

  // ================================================================ SHORTCUTS: the F-key grid (1.55.0; 1.58.0: one layout for every sport)
  // A strip under every page: F1–F10, Shift+F1–F10 and Ctrl+F1–F10, one graphic each. The key takes it to air, and off
  // again when it is on air. The F and Shift rows are the same for every sport (Ruan's layout), so an operator finds the
  // same graphic on the same key whatever is on air; the Ctrl row has what each sport needs besides. A key whose graphic
  // the sport does not have stays in its place, greyed out. Right-click a key (or CHANGE KEYS) to put another graphic on
  // it: for every sport, or only the one on air. Kept for the team.
  const FK_KEYS = ['', 'Shift+', 'Ctrl+'].flatMap(m => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => m + 'F' + n));
  const fkCap = k => k.replace('Shift+', '⇧').replace('Ctrl+', 'CTRL ');   // the key as shown on the button
  const A = { team: 'A' }, B = { team: 'B' }, PA = { pick: 'A' }, PB = { pick: 'B' };
  // Rows by layer (Ruan's choice, 1.58.0): F = lower thirds, Shift+F = full screens, Ctrl+F = the scorebar and its bar;
  // Home on the left, Away on the right. [name, cricket, other sports, athletics, event, { sport: graphic }]; a graphic
  // is an id or [id, params]; { pick: 'A' } = the Home team's player (the last scorer, or in cricket the batter on strike
  // / the bowler), chosen on the key; name null = the graphic's own name (the wipes: TRY, GOAL, FOUR …)
  const WIPE = { rugby: 'sport_wipe_try', football: 'sport_wipe_goal', netball: 'sport_wipe_goal', hockey: 'sport_wipe_goal', basketball: 'sport_wipe' };
  const FK_SHARED = [
    // F: lower thirds
    ['Home player', ['player_lt', PA], ['sport_player_lt', PA]],
    ['Home player stats', ['batter_lt', PA], ['sport_playerstats_lt', PA]],
    ['Home substitution', null, 'sport_sub_lt'],
    ['Home coach', ['coach_lt', A], ['sport_coach_lt', A]],
    ['Away player', ['player_lt', PB], ['sport_player_lt', PB]],
    ['Away player stats', ['batter_lt', PB], ['sport_playerstats_lt', PB]],
    ['Away substitution', null, 'sport_sub_lt'],
    ['Away coach', ['coach_lt', B], ['sport_coach_lt', B]],
    ['Match officials', 'umpires_lt', 'sport_officials_lt'],
    ['Weather', 'weather_lt', 'weather_lt', 'weather_lt', 'weather_lt'],
    // Shift+F: full screens
    ['Home team sheet', ['squad', A], ['sport_lineup_fs', A]],
    ['Home fixtures & results', ['team_fixtures_fs', A], ['team_fixtures_fs', A]],
    ['Away team sheet', ['squad', B], ['sport_lineup_fs', B]],
    ['Away fixtures & results', ['team_fixtures_fs', B], ['team_fixtures_fs', B]],
    ['Match ident', 'match_intro', 'sport_intro_fs', 'ath_startlist_fs', 'event_fs'],
    ['Standings', 'standings_fs', 'standings_fs', 'ath_medals_fs'],
    ['Head to head', 'h2h_fs', 'h2h_fs'],
    ['Match statistics', 'match_summary', 'sport_stats_fs', 'ath_results_fs'],
    [null, 'batting_card', 'sport_summary_fs', 'ath_field_fs'],
    [null, 'bowling_card', 'sport_timeline_fs'],
    // Ctrl+F: the scorebar and its bar
    ['Scorebar', ['scorebug', { size: 'large' }], 'sport_bug', 'ath_clock'],
    ['Scorebar mini', ['scorebug', { size: 'mini' }], null, 'ath_strip'],
    ['Score confirmation', 'result_lt', 'sport_score_lt', 'ath_winner_lt'],
    ['Match status', 'status_lt', 'sport_status_lt', null, 'event_strip'],
    ['Last event', 'last_ball_lt', 'sport_last_lt', 'ath_up_lt'],
    [null, 'over_summary', 'sport_clock', 'ath_event_lt'],
    ['Your own strip text', 'status_strip', 'status_strip', 'status_strip', 'status_strip'],
    [null, 'wipe_four', 'sport_wipe', null, null, WIPE],
    [null, 'wipe_six', null],
    [null, 'wipe_wicket', null],
  ];
  const fkLayout = () => { const m = mode(); if (m !== 'sport') return m; const v = CG.sportView(), su = st().sport && st().sport.setup; return 'sport:' + (v && v.kind === 'athletics' ? 'athletics' : String((su && su.sport) || 'other').toLowerCase().replace(/[^\w-]/g, '')); };
  const fkLayoutName = lk => lk === 'cricket' ? 'Cricket' : lk === 'event' ? 'Event' : (lk.split(':')[1] || '').replace(/^\w/, c => c.toUpperCase());
  const fkSide = side => { const su = st() && st().sport && st().sport.setup, t = mode() === 'cricket' && CG.team ? CG.team(side) : mode() === 'sport' && su && su.teams ? su.teams[side] : null;
    return (t && (t.shortName || t.short || t.name)) || (side === 'A' ? 'Home' : 'Away'); };
  // a graphic can go to air for what is on air now: cricket ones for cricket, sport ones for the other sports, the
  // athletics ones for athletics only, "any" ones always (the others show greyed out, so a key keeps its place)
  const fkUsable = id => { const d = def(id); if (!d || d.hidden) return false; const m = mode(), v = CG.sportView(), ath = m === 'sport' && !!v && v.kind === 'athletics';
    if (d.group === 'Athletics') return ath;
    if (ath && /^Sport (Main|Teams|Stats|Scores)$/.test(d.group)) return false;
    return d.mode === 'any' || d.mode === m; };
  const asSlot = (x, n) => x ? (Array.isArray(x) ? { g: x[0], p: Object.assign({}, x[1]), n } : { g: x, p: {}, n }) : null;
  function fkDefault(lk, i) {
    const r = FK_SHARED[i];
    if (!r) return null;
    const col = lk === 'cricket' ? 1 : lk === 'event' ? 4 : lk === 'sport:athletics' ? 3 : 2, sp = lk.startsWith('sport:') ? lk.slice(6) : '';
    const x = col === 2 && r[5] && sp in r[5] ? r[5][sp] : r[col];
    return asSlot(x, r[0] || '') || { g: '', p: {}, n: r[0] || (def(r[1]) || {}).name || '—' };
  }
  // the player a { pick } key starts on: the team's last scorer; in cricket the batter on strike or the bowler
  function fkAutoPlayer(side) {
    if (mode() === 'cricket') {
      const s = CG.currentInnings && CG.currentInnings();
      if (!s) return '';
      return s.battingTeam === side ? (s.strikerId || '') : s.bowlingTeam === side ? (s.bowlerId || '') : '';
    }
    const v = CG.sportView(), tl = (v && v.timeline) || [];
    for (let i = tl.length - 1; i >= 0; i--) if (tl[i].team === side && tl[i].player && tl[i].kind === 'score') return String(tl[i].player);
    return '';
  }
  function fkPlayers(side) {
    if (mode() === 'cricket') { const t = CG.team && CG.team(side); return ((t && t.players) || []).map(p => ({ id: p.id, name: p.name, number: p.number || '' })); }
    const su = st().sport && st().sport.setup, t = su && su.teams && su.teams[side];
    return ((t && t.players) || []).map(p => ({ id: p.id, name: p.name || '', number: p.number || '' }));
  }
  const fkPlayerName = (side, id) => { const p = fkPlayers(side).find(x => String(x.id) === String(id)); return p ? (p.number ? '#' + p.number + ' ' : '') + p.name : ''; };
  // cricket: a player's stats are batting stats for the batting side, bowling stats for the fielding side
  function fkCricketStats(v) {
    if (mode() !== 'cricket' || v.g !== 'batter_lt' || !v.p.pick) return v;
    const s = CG.currentInnings && CG.currentInnings();
    return s && s.bowlingTeam === v.p.pick ? Object.assign({}, v, { g: 'bowler_lt' }) : v;
  }
  function fkSlots(lk) {   // { key: { g, p, n, off?, pick?, player? } or null }
    const all = ((st() && st().fkeys) || {}).all || {}, mine = ((st() && st().fkeys) || {})[lk] || {};
    const out = {};
    FK_KEYS.forEach((k, i) => {
      let v = k in mine ? mine[k] : k in all ? all[k] : fkDefault(lk, i);
      if (!v) { out[k] = null; return; }
      v = fkCricketStats({ g: v.g || '', p: Object.assign({}, v.p || {}), n: v.n || '' });
      if (!v.g || !fkUsable(v.g)) { out[k] = Object.assign(v, { off: true }); return; }
      if (v.p.pick) { const id = fkAutoPlayer(v.p.pick); v.player = id; if (id) v.p.playerId = id; }
      out[k] = v;
    });
    return out;
  }
  const fkLabel = v => { const d = def(v.g), name = v.n || (d ? d.name : v.g).replace(/\s*\((FS|LT)\)$/, '');
    return name + (v.p && v.p.team && !v.n ? ' · ' + fkSide(v.p.team) : ''); };
  let fkEdit = false;
  function renderFk() {
    const box = $('#fk'); if (!box || !st() || !CG.catalog.length) return;
    const lk = fkLayout(), slots = fkSlots(lk);
    const sig = JSON.stringify([lk, slots, fkEdit, fkSide('A'), fkSide('B')]);
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      const key = k => { const v = slots[k], d = v && def(v.g), kind = d ? ({ bug: 'BUG', lt: 'LT', fs: 'FS', wipe: 'WIPE' }[d.kind] || '') : '';
        if (v && v.off) return `<button class="gbtn fk off" data-fk="${k}" aria-disabled="true" title="${esc(k + ': ' + fkLabel(v) + ' – not for what is on air now')}"><span class="fk-k">${fkCap(k)}</span><span class="nm">${esc(fkLabel(v))}</span></button>`;
        if (v && v.p.pick) {   // a player key: the player it starts on, greyed while there is none yet (it still opens the team list)
          const who = v.player ? fkPlayerName(v.p.pick, v.player) : '';
          return `<button class="gbtn fk pick${who ? '' : ' dim'}" data-fk="${k}" data-g="${esc(v.g)}" data-name="${esc(fkLabel(v))}" data-params='${esc(JSON.stringify(v.p))}' title="${esc(k + ': ' + fkLabel(v) + ' – opens the ' + fkSide(v.p.pick) + ' team list, Enter takes it to air')}"><span class="fk-k">${fkCap(k)}</span><span class="nm">${esc(fkLabel(v))}</span><span class="fk-pl">${esc(who || 'Choose a player')}</span><span class="fk-t">${kind}</span></button>`;
        }
        return v ? `<button class="gbtn fk" data-fk="${k}" data-g="${esc(v.g)}" data-name="${esc(fkLabel(v))}" data-params='${esc(JSON.stringify(v.p))}' title="${esc(k + ': ' + fkLabel(v) + ' – press to take it to air, again to take it off. Right-click to change.')}"><span class="fk-k">${fkCap(k)}</span><span class="nm">${esc(fkLabel(v))}</span><span class="fk-t">${kind}</span></button>`
          : `<button class="gbtn fk empty" data-fk="${k}" title="${esc(k + ': no graphic. Click to choose one.')}"><span class="fk-k">${fkCap(k)}</span><span class="nm">${fkEdit ? 'Choose…' : '—'}</span></button>`; };
      box.innerHTML = `<div class="fk-head"><b>SHORTCUTS</b><span>${esc(fkLayoutName(lk))}</span><span class="sp"></span>${fkEdit ? '<span class="fk-hint">Click a key to choose its graphic</span>' : ''}<button class="btn sm${fkEdit ? ' primary' : ' ghost'}" data-fk-edit>${fkEdit ? 'Done' : 'Change keys'}</button></div>
        ${[0, 10, 20].map(i => `<div class="fk-row">${FK_KEYS.slice(i, i + 10).map(key).join('')}</div>`).join('')}`;
      $('[data-fk-edit]', box).onclick = () => { fkEdit = !fkEdit; renderFk(); };
      $$('[data-fk]', box).forEach(b => {
        b.onclick = () => { if (b.classList.contains('off') && !fkEdit) return; if (fkEdit || !b.dataset.g) return fkPick(b.dataset.fk); if (b.classList.contains('pick')) return fkToggle(b.dataset.fk); select(b.dataset.g, JSON.parse(b.dataset.params || '{}')); };
        b.ondblclick = () => { if (!fkEdit && b.dataset.g && !b.classList.contains('pick')) fkToggle(b.dataset.fk); };
        b.oncontextmenu = e => { e.preventDefault(); fkPick(b.dataset.fk); };
      });
    }
    markButtons();
    // a player key is on air when its graphic is, whichever player is on it
    $$('.gbtn.fk.pick', box).forEach(b => { const on = st().gfx.onAir.some(x => x.graphicId === b.dataset.g && !x.preview); b.classList.toggle('pgm', on); if (on) b.classList.remove('dim'); });
  }
  const fkOnAir = (g, p) => st().gfx.onAir.find(x => x.graphicId === g && !x.preview && sameFor(x, p));
  async function fkToggle(k) {
    const v = fkSlots(fkLayout())[k];
    if (!v) return CG.toast(`${k} has no graphic yet. Right-click it to choose one.`, 'err');
    if (v.off) return CG.toast(`${k}: ${fkLabel(v)} is not for what is on air now`, 'err');
    if (v.p.pick) {   // a player key: off air if that graphic is on air, else the team list first (Enter takes it)
      const on = st().gfx.onAir.find(x => x.graphicId === v.g && !x.preview);
      if (on) return CG.gfx('hide', { id: v.g });
      const id = await fkChoosePlayer(v);
      if (!id) return;
      const p = Object.assign({}, v.p, { playerId: id }); delete p.pick;
      select(v.g, p); return take();
    }
    if (v.g === 'scorebug' && v.p.size) {   // the cricket scorebar: large on one key, mini on the other; the other key switches size
      const e = fkOnAir('scorebug', {}), now = (e && st().gfx.bugSize) || 'large';
      CG.store.set('bugSize', v.p.size);
      if (!e) return CG.gfx('show', { id: 'scorebug', params: v.p.size === 'mini' ? { size: 'mini' } : {}, overrides: {}, preview: false });
      return now === v.p.size ? CG.gfx('hide', { id: 'scorebug' }) : CG.gfx('invoke', { key: e.key, method: v.p.size });
    }
    if (fkOnAir(v.g, v.p)) CG.gfx('hide', { id: v.g }); else { select(v.g, v.p); take(); }
  }
  // the team list for a player key: starts on the last scorer (cricket: on strike / bowling); Enter takes it to air
  function fkChoosePlayer(v) {
    const side = v.p.pick, list = fkPlayers(side);
    if (!list.length) { CG.toast(`No ${fkSide(side)} players on this match yet`, 'err'); return Promise.resolve(''); }
    const cur = v.player || '';
    return CG.modal(`${fkLabel(v)} · ${fkSide(side)}`, `<label>Player<select name="player" size="${Math.min(12, list.length)}" autofocus aria-label="${esc(fkSide(side))} player">${list.map(p => `<option value="${esc(p.id)}"${String(p.id) === String(cur) ? ' selected' : ''}>${esc((p.number ? '#' + p.number + '  ' : '') + p.name)}</option>`).join('')}</select></label>
      <p class="muted small">${cur ? 'Starts on ' + esc(mode() === 'cricket' ? 'the player on strike / bowling' : 'the last scorer') + '. ' : ''}Arrow keys to choose, Enter to take it to air.</p>`, {
      ok: 'TAKE', onOpen: form => {
        const sel = form.querySelector('select');
        if (sel.selectedIndex < 0) sel.selectedIndex = 0;
        sel.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit(); } });
        sel.addEventListener('dblclick', () => form.requestSubmit());
      } }).then(r => (r && r.player) || '');
  }
  async function fkPick(k) {
    const lk = fkLayout(), cur = fkSlots(lk)[k], m = mode() === 'cricket' ? 'cricket' : 'sport';
    const list = CG.catalog.filter(g => !g.hidden && (g.mode === 'any' || g.mode === m) && !['batter', 'bowler', 'stat'].includes(g.param));
    const groups = [...new Set(list.map(g => g.group))];
    const val = v => v && v.g ? v.g + (v.p && v.p.team ? '|' + v.p.team : v.p && v.p.pick ? '|@' + v.p.pick : '') : '';
    const opt = (value, label) => `<option value="${esc(value)}"${value === val(cur) ? ' selected' : ''}>${esc(label)}</option>`;
    const variants = g => g.param === 'team' ? opt(g.id + '|A', g.name + ' · ' + fkSide('A')) + opt(g.id + '|B', g.name + ' · ' + fkSide('B'))
      : g.param === 'player' ? opt(g.id + '|@A', g.name + ' · ' + fkSide('A') + ' player') + opt(g.id + '|@B', g.name + ' · ' + fkSide('B') + ' player') : opt(g.id, g.name);
    const opts = groups.map(gr => `<optgroup label="${esc(gr)}">${list.filter(g => g.group === gr).map(variants).join('')}</optgroup>`).join('');
    const r = await CG.modal(`Graphic on ${k}`, `<label>Graphic<select name="g" aria-label="Graphic on ${esc(k)}">${opt('', 'No graphic')}${opts}</select></label>
      <fieldset class="fk-scope"><legend class="small">Change it for</legend>
        <label><input type="radio" name="scope" value="all" checked> Every sport</label>
        <label><input type="radio" name="scope" value="one"> Only ${esc(fkLayoutName(lk))}</label></fieldset>
      <p class="muted small">A graphic a sport does not have shows greyed out there. Saved for your team on every PC.</p>`, { ok: 'Save', extraButtons: '<button type="button" class="btn ghost" data-value="default">Back to default</button>' });
    if (!r) return;
    const where = r.scope === 'one' ? lk : 'all', fk = Object.assign({}, st().fkeys || {});
    const saved = Object.assign({}, fk[where] || {});
    if (r.__button === 'default') { delete saved[k]; if (where === 'all') { const mine = Object.assign({}, fk[lk] || {}); delete mine[k]; fk[lk] = mine; CG.gfx('fkeys', { layout: lk, map: mine }); } }
    else { const [g, x] = String(r.g || '').split('|'); saved[k] = g ? { g, p: x === 'A' || x === 'B' ? { team: x } : x === '@A' || x === '@B' ? { pick: x.slice(1) } : {} } : null;
      if (where === 'all' && fk[lk] && k in fk[lk]) { const mine = Object.assign({}, fk[lk]); delete mine[k]; fk[lk] = mine; CG.gfx('fkeys', { layout: lk, map: mine }); } }   // the change for every sport shows here too
    fk[where] = saved;
    st().fkeys = fk;
    renderFk();
    CG.gfx('fkeys', { layout: where, map: saved });
  }
  // F-keys are read before your own shortcuts; true when the key was one of the grid's
  function fkKey(e) {
    if (e.altKey || e.metaKey || (e.ctrlKey && e.shiftKey) || !/^F([1-9]|10)$/.test(e.key)) return false;
    e.preventDefault(); e.stopImmediatePropagation();
    fkToggle((e.ctrlKey ? 'Ctrl+' : e.shiftKey ? 'Shift+' : '') + e.key);
    return true;
  }
  CG.on('state', () => renderFk());
  CG.on('catalog', () => renderFk());

  // ---------------------------------------------------------------- keyboard
  // ---------------------------------------------------------------- keyboard shortcuts you choose (1.21.12)
  // SHORTCUTS: press it, click any button (graphic, STATS / LT, tab, TAKE / OUT, invoke, ANIMATE TO …), then press a key.
  // A graphic's key takes it to air, and takes it off again when it is on air. Kept for the team, on every PC.
  let hkMode = false, hkWait = null;
  const hkMap = () => Object.assign({}, (st() && st().hotkeys) || {});
  const comboOf = e => {
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return '';
    const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : /^Numpad/.test(e.code) ? e.code.replace('Numpad', 'Num ') : e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.metaKey ? 'Cmd+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
  };
  const RESERVED = ['Shift+Escape'];
  function paintKeys() {
    const m = hkMap();
    $$('[data-hk]').forEach(el => { const v = m[el.dataset.hk]; if (v && v.key) el.dataset.key = v.key; else delete el.dataset.key; });
    document.querySelector('.app').classList.toggle('hk-mode', hkMode);
    const bar = $('#hk-bar');
    bar.hidden = !hkMode;
    if (hkMode) bar.innerHTML = hkWait ? `Press a key for <b>${esc(hkWait.label)}</b> · Backspace: no key · Esc: cancel` : `<b>SHORTCUTS</b> · click a button, then press its key <button class="gc-b" id="hk-done">DONE</button>`;
    const d = $('#hk-done'); if (d) d.onclick = () => { hkMode = false; hkWait = null; paintKeys(); };
  }
  CG.paintKeys = paintKeys;
  function hkStart() { hkMode = true; hkWait = null; paintKeys(); }
  const labelOf = el => (el.dataset.name || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50) + (el.dataset.hk.startsWith('g:') && el.closest('tr') ? ' · ' + ((el.closest('tr').querySelector('.nm') || {}).textContent || '').trim() : '');
  document.addEventListener('click', e => {
    if (!hkMode) return;
    const el = e.target.closest('[data-hk]');
    if (!el || e.target.closest('#hk-bar')) return;
    e.preventDefault(); e.stopPropagation();
    $$('.hk-wait').forEach(x => x.classList.remove('hk-wait'));
    el.classList.add('hk-wait');
    hkWait = { hk: el.dataset.hk, page: $('#center').contains(el) ? page : '', label: labelOf(el) };
    paintKeys();
  }, true);
  function saveKey(hk, key, pg) {
    const m = hkMap();
    for (const [k, v] of Object.entries(m)) if (v.key === key || k === hk) delete m[k];
    if (key) m[hk] = { key, page: pg || '' };
    if (st()) st().hotkeys = m;
    CG.gfx('hotkeys', { map: m });
  }
  function runKey(hk, v) {
    let el = document.querySelector(`[data-hk="${CSS.escape(hk)}"]`);
    if (!el && v.page && pages[v.page]) { try { el = pages[v.page]().querySelector(`[data-hk="${CSS.escape(hk)}"]`); } catch (err) { el = null; } }
    if (!el) return CG.toast('That button is not on this match', 'err');
    if (el.disabled) return;
    if (el.dataset.g) {
      const id = el.dataset.g, p = JSON.parse(el.dataset.params || '{}');
      const on = st().gfx.onAir.some(x => x.graphicId === id && !x.preview && sameFor(x, p));
      if (on) CG.gfx('hide', { id }); else { select(id, p); take(); }
    } else el.click();
  }
  document.addEventListener('keydown', e => {
    if (hkWait) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { hkWait = null; $$('.hk-wait').forEach(x => x.classList.remove('hk-wait')); return paintKeys(); }
      const key = (e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey ? '' : comboOf(e);
      if (key === null || (key === '' && e.key !== 'Backspace' && e.key !== 'Delete')) return;
      if (RESERVED.includes(key)) return CG.toast('Shift+Esc is HIDE ALL', 'err');
      if (/^(Shift\+|Ctrl\+)?F([1-9]|10)$/.test(key)) return CG.toast('F1–F10, Shift+F1–F10 and Ctrl+F1–F10 belong to the Shortcuts strip', 'err');   // 1.55.0
      saveKey(hkWait.hk, key, hkWait.page);
      hkWait = null; $$('.hk-wait').forEach(x => x.classList.remove('hk-wait'));
      return paintKeys();
    }
    if (hkMode && e.key === 'Escape') { hkMode = false; return paintKeys(); }
    if (document.querySelector('.modal')) return;
    if (fkKey(e)) return;   // 1.55.0: F-keys type nothing, so they work in a field too
    if (e.target.matches('input,textarea,select')) return;
    const combo = comboOf(e);
    const hit = combo && Object.entries(hkMap()).find(([, v]) => v.key === combo);
    if (hit) { e.preventDefault(); e.stopImmediatePropagation(); runKey(hit[0], hit[1]); }
  }, true);
  CG.on('state', () => paintKeys());
  $('#hk-open').onclick = e => { e.preventDefault(); hkStart(); };

  document.addEventListener('keydown', e => {
    if (document.querySelector('.modal')) return;
    const typing = e.target.matches('input,textarea,select');
    if (e.key === 'Escape' && e.shiftKey) { e.preventDefault(); $('#btn-hideall').click(); return; }
    if (typing) return;
    if (e.key === 'Enter') { e.preventDefault(); take(); }
    else if (e.key === 'Escape') { e.preventDefault(); $('#btn-hideall').click(); }      // 1.58.0: Esc clears every graphic (was OUT)
    else if ((e.key === 'o' || e.key === 'O') && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); $('#btn-out').click(); }   // 1.58.0: O = OUT
    else if (e.ctrlKey || e.altKey || e.metaKey) return;
    else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); $('#btn-pvw').click(); }      // 1.55.0: was F2 (the F-keys are the grid's now)
    else if (e.key === 'u' || e.key === 'U') { e.preventDefault(); $('#btn-update').click(); }   // 1.55.0: was F4
  });

  // one 16:9 screen (1.21.10): the 1920 × 1080 page is scaled to fit the window, black bars where the window is another shape
  // it fills the window: at least 1920 × 1080 of layout, the longer side gets more room (no black bars, never a scroll bar)
  // phones and tablets held upright (1.21.11): no scaling – one column that scrolls, TAKE / OUT always at the bottom
  const fitScreen = () => {
    const a = document.querySelector('.app.gc'), small = innerWidth < 900 || innerHeight > innerWidth * 1.1;
    const was = a.classList.contains('gc-phone');
    a.classList.toggle('gc-phone', small); document.documentElement.classList.toggle('gc-phone-doc', small);
    if (small) { a.style.width = a.style.height = ''; a.style.removeProperty('--gcs'); }
    else { const k = Math.min(innerWidth / 1920, innerHeight / 1080); a.style.setProperty('--gcs', k); a.style.width = (innerWidth / k) + 'px'; a.style.height = (innerHeight / k) + 'px'; }
    if (was !== small && st()) renderMatchNav();
  };
  addEventListener('resize', fitScreen); fitScreen();
  renderCenter(); renderFk();
  CG.connect('control');
})();
