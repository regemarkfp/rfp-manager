/* RegemarkFP website: the live graphics demo at /demo (1.56.0).
   A visitor picks a sport, scores, runs the clock and puts graphics on air. The graphics are RFP Manager's own
   templates (templates/rfp, the files CasparCG plays), each on its own layer over a pitch, fed with an invented match
   from public/demo/data.json (made by tools/demo/build.js). Everything runs in the browser: nothing is sent anywhere. */
(function () {
  'use strict';
  const LAYER = { bug: 1, lt: 2, fs: 3, wipe: 4 };              // what sits on top of what, like CasparCG layers
  // the scoring buttons of each sport: [key, label, points, wipe text]
  const SCORE = {
    rugby: [['try', 'Try', 5, 'TRY'], ['conv', 'Conversion', 2, ''], ['pen', 'Penalty', 3, '']],
    football: [['goal', 'Goal', 1, 'GOAL']],
    netball: [['goal', 'Goal', 1, 'GOAL']],
    basketball: [['ft', 'Free throw', 1, ''], ['two', '2 PT', 2, ''], ['three', '3 PT', 3, '3 POINTS']],
  };
  const KEYS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10'];
  let dataP = null;

  function page(el) {
    const root = el('div', { class: 'demo' });
    root.append(el('h1', {}, 'Try our live graphics'),
      el('p', { class: 'sub' }, 'Pick a sport, score a few points and put graphics on air. These are the graphics we use on real broadcasts, running here in your browser with a made-up match.'));
    const body = el('div', { class: 'demo-body' }, el('div', { class: 'empty' }, 'Loading the graphics…'));
    root.append(body);
    dataP = dataP || fetch('/demo/data.json').then((r) => { if (!r.ok) throw new Error('The demo could not load. Please try again later.'); return r.json(); });
    dataP.then((D) => build(el, body, D)).catch((e) => { dataP = null; body.replaceChildren(el('div', { class: 'empty' }, e.message)); });
    return root;
  }

  function build(el, body, D) {
    const sports = Object.keys(D.sports);
    let cur = null, d = null, layers = {}, clock = null, wipeTimer = null;
    const tabs = el('div', { class: 'demo-tabs', role: 'tablist', 'aria-label': 'Sport' });
    const screen = el('div', { class: 'demo-screen' });
    const stage = el('div', { class: 'demo-stage', 'aria-hidden': 'true' });
    screen.append(stage, el('span', { class: 'demo-pgm' }, 'PROGRAM'));
    const panel = el('div', { class: 'demo-panel' });
    body.replaceChildren(tabs, el('div', { class: 'demo-grid' }, screen, panel),
      el('p', { class: 'demo-note' }, 'In our Graphics control software every graphic has its own key: press F1 once to take the score bug to air, and again to take it off.'),
      el('div', { class: 'land-buttons' }, el('a', { class: 'btn-big primary', href: '/book', 'data-nav': '' }, 'Book a production'), el('a', { class: 'btn-big', href: '/software', 'data-nav': '' }, 'See our software')));

    // the 1920 × 1080 graphics are scaled to the width of the screen box
    const fit = () => stage.style.setProperty('--k', String(screen.clientWidth / 1920));
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(screen); else addEventListener('resize', fit);

    const merged = (g) => Object.assign({}, d.base, g.data, extra(g));
    const extra = (g) => {   // values that follow the score
      const b = d.base;
      if (g.id === 'sport_score_lt') return { line1: b.match_line, line1_fl: '|' + b.match_line };
      if (g.id === 'sport_last_lt' || /wipe/.test(g.id)) return d.last[g.id] || {};
      return {};
    };
    const send = (L) => { try { L.frame.contentWindow.update(JSON.stringify(merged(L.g))); } catch (e) { /* not loaded yet: sent on load */ } };
    function layer(g) {
      if (layers[g.id]) return layers[g.id];
      const frame = el('iframe', { src: '/live/templates/' + g.template + '.html', title: g.name, tabindex: '-1', loading: 'eager', style: { zIndex: String(LAYER[g.kind] || 2) } });
      const L = layers[g.id] = { g, frame, ready: false, on: false };
      frame.addEventListener('load', () => { L.ready = true; send(L); if (L.on) L.frame.contentWindow.play(); });
      stage.append(frame);
      return L;
    }
    function set(g, on) {
      const L = layer(g);
      L.on = on;
      if (L.ready) { if (on) { send(L); L.frame.contentWindow.play(); } else L.frame.contentWindow.stop(); }
      paint();
    }
    const refresh = () => Object.values(layers).forEach((L) => { if (L.on) send(L); });

    function choose(key) {
      if (cur === key) return;
      cur = key; clearTimeout(wipeTimer);
      const s = D.sports[key];
      d = { base: Object.assign({}, s.base), gfx: s.gfx, last: {} };
      stopClock(true);
      layers = {}; stage.replaceChildren(); screen.dataset.sport = key;
      tabs.querySelectorAll('[role=tab]').forEach((t) => { const on = t.dataset.sport === key; t.setAttribute('aria-selected', String(on)); t.classList.toggle('on', on); t.tabIndex = on ? 0 : -1; });
      drawPanel();
      const bug = d.gfx.find((g) => g.kind === 'bug'); if (bug) set(bug, true);   // the score bug starts on air
      fit();
    }
    sports.forEach((k, i) => tabs.append(el('button', { type: 'button', role: 'tab', 'data-sport': k, 'aria-selected': 'false', tabindex: '-1', onclick: () => choose(k),
      onkeydown: (e) => { const n = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!n) return; e.preventDefault(); const t = sports[(i + n + sports.length) % sports.length]; choose(t); tabs.querySelector(`[data-sport="${t}"]`).focus(); } }, D.sports[k].name)));

    // ---- scoring and the clock
    function score(team, [key, label, pts, wipe]) {
      const b = d.base, T = team === 'A' ? 'teamA' : 'teamB';
      b['score' + team] = String((Number(b['score' + team]) || 0) + pts);
      if (b['col1' + team] !== undefined) b['col1' + team] = String((Number(b['col1' + team]) || 0) + pts);
      b.match_line = `${b.teamA_name} ${b.scoreA} – ${b.scoreB} ${b.teamB_name}`;
      const name = b[T + '_name'], color = b[T + '_color1'];
      Object.assign(b, { last_text: label.toUpperCase() + ' – ' + name, last_type: 'score', last_team: team, last_key: key, last_color: color, last_team_name: name });
      d.last.sport_last_lt = { line1: b.last_text, line1_fl: '|' + b.last_text, line2: name + '  ·  ' + (b.period || ''), team_color1: color, bat_color1: color };
      const wg = d.gfx.find((g) => g.kind === 'wipe');
      if (wg) d.last[wg.id] = { type: wipe || label.toUpperCase(), text: wipe || label.toUpperCase(), team_color1: color, team_name: name };
      refresh(); drawScores();
      if (wipe && wg) { clearTimeout(wipeTimer); set(wg, true); wipeTimer = setTimeout(() => set(wg, false), 2600); }   // like Auto wipes in Graphics control
    }
    // the clock counts up, or down from the period length (netball, basketball); the templates run it themselves
    const down = () => Number(d.base.clock_dir) < 0, limit = () => Number(d.base.clock_limit_ms) || 0;
    const clockMs = () => { const run = clock ? clock.ms + (clock.at ? Date.now() - clock.at : 0) : 0; return down() ? Math.max(0, limit() - run) : run; };
    function startClock() {
      const shown = clockMs();
      clock = { ms: down() ? limit() - shown : shown, at: Date.now() };
      Object.assign(d.base, { clock_ms: String(shown), clock_running: '1' });
      refresh(); drawScores();
    }
    function stopClock(reset) {
      clock = reset ? null : { ms: clock ? clock.ms + (clock.at ? Date.now() - clock.at : 0) : 0, at: 0 };
      if (d) Object.assign(d.base, { clock_ms: String(clockMs()), clock_running: '' });
      if (!reset) refresh();
      if (d) drawScores();
    }
    const mmss = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    setInterval(() => { const c = panel.querySelector('.demo-clock b'); if (c && clock && clock.at) c.textContent = mmss(clockMs()); }, 250);

    // ---- the control panel
    let scores = null, keys = null;
    function drawPanel() {
      scores = el('div', { class: 'demo-score' });
      keys = el('div', { class: 'demo-keys' });
      panel.replaceChildren(el('h2', {}, 'Scoreboard'), scores,
        el('div', { class: 'demo-keys-head' }, el('h2', {}, 'Graphics'), el('button', { type: 'button', class: 'demo-clear', onclick: () => { clearTimeout(wipeTimer); Object.values(layers).forEach((L) => { if (L.on) set(L.g, false); }); } }, 'Clear all')),
        keys);
      d.gfx.forEach((g, i) => keys.append(el('button', { type: 'button', class: 'demo-key', 'data-g': g.id, 'aria-pressed': 'false', onclick: () => set(g, !(layers[g.id] && layers[g.id].on)) },
        el('span', { class: 'k' }, KEYS[i] || ''), el('span', { class: 'n' }, g.name), el('span', { class: 't' }, { bug: 'BUG', lt: 'LOWER THIRD', fs: 'FULL SCREEN', wipe: 'WIPE' }[g.kind] || ''))));
      drawScores();
    }
    function drawScores() {
      if (!scores) return;
      const b = d.base, acts = SCORE[cur] || [];
      const side = (t) => el('div', { class: 'demo-team' },
        el('div', { class: 'demo-tname', style: { borderColor: b['team' + t + '_color1'] } }, b['team' + t + '_name']),
        el('div', { class: 'demo-num', 'aria-live': 'polite', 'aria-label': b['team' + t + '_name'] + ' score' }, b['score' + t]),
        el('div', { class: 'demo-acts' }, acts.map((a) => el('button', { type: 'button', onclick: () => score(t, a) }, a[1] + ' +' + a[2]))));
      const running = !!(clock && clock.at);
      scores.replaceChildren(side('A'),
        el('div', { class: 'demo-clock' }, el('span', {}, b.period || ''), el('b', {}, mmss(clockMs())),
          el('button', { type: 'button', class: running ? 'on' : '', onclick: () => (running ? stopClock(false) : startClock()) }, running ? 'Stop clock' : 'Start clock')),
        side('B'));
    }
    function paint() {
      if (!keys) return;
      keys.querySelectorAll('.demo-key').forEach((k) => { const L = layers[k.dataset.g], on = !!(L && L.on); k.classList.toggle('on', on); k.setAttribute('aria-pressed', String(on)); });
    }

    choose(sports[0]);
  }

  window.RFPDemo = { page };
})();
