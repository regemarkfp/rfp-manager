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
  const KEYS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', '⇧F1', '⇧F2', '⇧F3', '⇧F4'];
  // cricket (1.60.0): one ball at a time – [key, label, runs, wipe]
  const BALLS = [['dot', 'Dot', 0, ''], ['one', '1', 1, ''], ['two', '2', 2, ''], ['four', 'FOUR', 4, 'wipe_four'], ['six', 'SIX', 6, 'wipe_six'], ['wkt', 'WICKET', 0, 'wipe_wicket']];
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
      el('a', { class: 'land-ograf', href: 'https://ograf.ebu.io/', target: '_blank', rel: 'noopener' }, el('span', {}, 'Graphics built on'), el('img', { src: '/brand/ograf/ograf-logo-mono-white.svg', alt: 'OGraf', width: 92, height: 31 }), el('span', { class: 'sub' }, "the EBU's open standard for broadcast graphics ↗")),   // 1.60.0
      el('div', { class: 'land-buttons' }, el('a', { class: 'btn-big primary', href: '/book', 'data-nav': '' }, 'Book a production'), el('a', { class: 'btn-big', href: '/software', 'data-nav': '' }, 'See our software')));

    // the 1920 × 1080 graphics are scaled to the width of the screen box
    const fit = () => stage.style.setProperty('--k', String(screen.clientWidth / 1920));
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(screen); else addEventListener('resize', fit);

    const merged = (g) => Object.assign({}, d.base, g.data, extra(g), d.live);   // d.live: the cricket innings as the visitor scores it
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
      d = { base: Object.assign({}, s.base), gfx: s.gfx, last: {}, live: {}, order: (s.order || []).slice() };
      if (key === 'cricket') startInnings();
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
    // ---- cricket: the innings goes on from where the recorded one stopped; the score bar, batters and bowler follow
    let cs = null;
    const num = (v) => Number(v) || 0;
    const oversOf = (balls) => Math.floor(balls / 6) + (balls % 6 ? '.' + (balls % 6) : '');
    function startInnings() {
      const v = Object.assign({}, d.base, (d.gfx.find((g) => g.id === 'scorebug') || {}).data);
      const ov = String(v.overs || '0').split('.'), stSlot = v.bat1_onstrike === '1' ? 'bat1' : 'bat2';   // bat1 / bat2: the two batters in the order they came in
      const bat = (p, slot) => ({ slot, first: v[p + '_first'] || '', last: v[p + '_last'] || v[p + '_name'] || '', runs: num(v[p + '_runs']), balls: num(v[p + '_balls']), fours: num(v[p + '_fours']), sixes: num(v[p + '_sixes']) });
      const st = bat('striker', stSlot), ns = bat('nonstriker', stSlot === 'bat1' ? 'bat2' : 'bat1');
      const pm = /^(\d+)\s*\((\d+)\)/.exec(v.partnership || '') || [];
      cs = { runs: num(v.runs), wkts: num(v.wickets), balls: num(ov[0]) * 6 + num(ov[1]), st, ns, over: String(v.this_over || '').split(' ').filter(Boolean),
        bowler: { first: v.bowler_first || '', last: v.bowler_last || v.bowler_name || '', runs: num(v.bowler_runs), wkts: num(v.bowler_wickets), balls: num(String(v.bowler_overs || '0').split('.')[0]) * 6 + num(String(v.bowler_overs || '0').split('.')[1]), maidens: num(v.bowler_maidens) },
        part: { runs: num(pm[1]), balls: num(pm[2]) }, team: v.bat_name || v.teamA_name || '', bowling: v.bowl_name || v.teamB_name || '', short: v.bat_short || v.teamA_short || '',
        fielder: (/ C (\S+) B /.exec(v.strip_text || '') || [])[1] || '' };
      if (cs.over.length >= 6) cs.over = [];
    }
    const up = (t) => String(t || '').toUpperCase();
    function batterKeys(p, prefix, strike) {
      return { [prefix + '_name']: up(p.last), [prefix + '_first']: up(p.first), [prefix + '_last']: up(p.last), [prefix + '_fl']: up(p.first) + '|' + up(p.last), [prefix + '_fullname']: (p.first + ' ' + p.last).trim(),
        [prefix + '_runs']: String(p.runs), [prefix + '_runs_s']: p.runs + '*', [prefix + '_balls']: String(p.balls), [prefix + '_fours']: String(p.fours), [prefix + '_sixes']: String(p.sixes),
        [prefix + '_sr']: p.balls ? (p.runs * 100 / p.balls).toFixed(2) : '0.00', [prefix + '_status']: 'batting', [prefix + '_howout']: 'not out', [prefix + '_onstrike']: strike ? '1' : '', [prefix + '_strike']: strike ? '1' : '0' };
    }
    function writeInnings() {
      const c = cs, bw = c.bowler, ov = oversOf(c.balls), bov = oversOf(bw.balls);
      const balls = {}; for (let i = 1; i <= 6; i++) balls['ball' + i] = c.over[i - 1] || '';
      d.live = Object.assign({ runs: String(c.runs), wickets: String(c.wkts), score: c.runs + '/' + c.wkts, score_dash: c.runs + '-' + c.wkts, overs: String(ov), crr: c.balls ? (c.runs * 6 / c.balls).toFixed(2) : '0.00',
        this_over: c.over.join(' '), this_over_runs: String(c.over.reduce((n, b) => n + (Number(b) || 0), 0)), partnership: `${c.part.runs} (${c.part.balls})`,
        bowler_runs: String(bw.runs), bowler_wickets: String(bw.wkts), bowler_figures: `${bw.wkts}-${bw.runs}`, bowler_overs: String(bov), bowler_analysis: `${bov}-${bw.maidens}-${bw.runs}-${bw.wkts}`, bowler_econ: bw.balls ? (bw.runs * 6 / bw.balls).toFixed(2) : '0.00' },
        balls, batterKeys(c.st, 'striker', true), batterKeys(c.ns, 'nonstriker', false), batterKeys(c.st, c.st.slot, true), batterKeys(c.ns, c.ns.slot, false), c.lastBall || {});
    }
    function ball([key, label, runs, wipe]) {
      const c = cs;
      if (c.wkts >= 10) return;
      c.balls++; c.bowler.balls++;
      if (c.over.length >= 6) c.over = [];
      const who = c.st, bowler = c.bowler;
      if (key === 'wkt') {
        c.wkts++; bowler.wkts++; who.balls++; c.over.push('W');
        const strip = `WICKET!  ${up(who.last)} C ${up(c.fielder || 'FIELDER')} B ${up(bowler.last)}  ${who.runs} (${who.balls})  ·  ${up(c.short || '')} ${c.runs}-${c.wkts}`;   // the white strip under the score bar
        c.lastBall = { last_ball: 'W', last_ball_what: 'WICKET', last_ball_text: `${up(bowler.last)} TO ${up(who.last)}, OUT`, last_wicket: `${up(who.last)} ${who.runs}`, lw_name: up(who.last), lw_runs: String(who.runs), lw_balls: String(who.balls), strip_text: strip, lw_rich: '|' + strip };
        const n = d.order.shift();
        c.st = n ? { slot: who.slot, first: n.first, last: n.last, runs: 0, balls: 0, fours: 0, sixes: 0 } : who;
        c.part = { runs: 0, balls: 0 };
      } else {
        c.runs += runs; bowler.runs += runs; who.runs += runs; who.balls++; c.part.runs += runs; c.part.balls++;
        if (runs === 4) who.fours++; if (runs === 6) who.sixes++;
        c.over.push(runs ? String(runs) : '•');
        c.lastBall = { last_ball: runs ? String(runs) : '•', last_ball_what: runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : runs ? runs + ' RUN' + (runs > 1 ? 'S' : '') : 'NO RUN', last_ball_text: `${up(bowler.last)} TO ${up(who.last)}, ${runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : runs ? runs + ' RUN' + (runs > 1 ? 'S' : '') : 'NO RUN'}` };
        if (runs % 2) { const t = c.st; c.st = c.ns; c.ns = t; }
      }
      if (c.balls % 6 === 0) { const t = c.st; c.st = c.ns; c.ns = t; if (!c.over.some((b) => b !== '•')) bowler.maidens++; }   // end of the over: the other end
      writeInnings(); refresh(); drawScores();
      const wg = wipe && d.gfx.find((g) => g.id === wipe);
      if (wg) { clearTimeout(wipeTimer); Object.values(layers).forEach((L) => { if (L.on && L.g.kind === 'wipe') set(L.g, false); }); set(wg, true); wipeTimer = setTimeout(() => set(wg, false), 2600); }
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
    function drawCricket() {
      const c = cs, bat = (p) => el('div', { class: 'demo-bat' + (p === c.st ? ' on' : '') }, el('span', {}, (p === c.st ? '● ' : '') + up(p.first + ' ' + p.last)), el('b', {}, `${p.runs}* (${p.balls})`));
      scores.className = 'demo-score cricket';
      scores.replaceChildren(
        el('div', { class: 'demo-team' }, el('div', { class: 'demo-tname', style: { borderColor: d.base.teamA_color1 || '' } }, up(c.team) + ' BATTING'),
          el('div', { class: 'demo-num', 'aria-live': 'polite' }, `${c.runs}/${c.wkts}`), el('div', { class: 'dim small' }, `${oversOf(c.balls)} overs · run rate ${c.balls ? (c.runs * 6 / c.balls).toFixed(2) : '0.00'}`),
          el('div', { class: 'demo-acts' }, BALLS.map((b) => el('button', { type: 'button', class: b[0] === 'wkt' ? 'wkt' : '', disabled: c.wkts >= 10 ? '' : null, onclick: () => ball(b) }, b[1])))),
        el('div', { class: 'demo-cric' }, el('div', { class: 'dim small' }, 'This over'), el('div', { class: 'demo-over' }, c.over.length ? c.over.map((b) => el('span', { class: b === 'W' ? 'w' : b === '4' || b === '6' ? 'b' : '' }, b)) : el('span', { class: 'dim' }, 'new over')),
          bat(c.st), bat(c.ns), el('div', { class: 'demo-bat' }, el('span', { class: 'dim' }, 'BOWLING: ' + up(c.bowler.first + ' ' + c.bowler.last)), el('b', {}, `${c.bowler.wkts}-${c.bowler.runs}`))));
    }
    function drawScores() {
      if (!scores) return;
      if (cur === 'cricket' && cs) return drawCricket();
      scores.className = 'demo-score';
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
