/* CricketCG – scorer for the other sports (rules in js/sports.js). */
(function () {
  'use strict';
  const { $, $$, esc, h } = CG;
  const U = Sports.U;

  let page = new URLSearchParams(location.search).get('page') || CG.store.get('sportPage', 'score');
  let statsOpen = CG.store.get('sportStatsOpen', '') === '1';
  let askPlayer = CG.store.get('sportStatsAsk', '1') === '1';
  const pend = { serve2: false, net: { A: false, B: false } };   // tennis: details of the point being played
  let draft = null;          // setup being edited on the Setup tab
  let draftDirty = false;
  let athEdit = null;        // athletics event id being edited in setup
  let focusNext = '';        // athletics: the result box to go to after Enter

  const sm = () => CG.state && CG.state.sport;
  const view = () => CG.sportView();
  const hasEvent = () => !!(sm() && sm().setup && sm().setup.sport);

  // ================================================================ tabs
  $$('#tabs .tab').forEach(t => t.onclick = async () => {
    if (page === 'setup' && t.dataset.page !== 'setup' && draftDirty && canScoreHere()) {
      if (!(await saveSetup(true))) CG.toast('The setup is not saved yet: press Save setup', 'err');
    }
    page = t.dataset.page; CG.store.set('sportPage', page); render();
  });

  // ================================================================ committing changes (optimistic concurrency)
  let waiters = [];
  // Rocket League is never scored by hand here (1.11.5): the Rocket League controller on the production PC, the results
  // page on the website
  let rlAway = false;
  CG.on('state', () => {
    const su = CG.state && CG.state.sport && CG.state.sport.setup, fid = (CG.state && CG.state.rfp && CG.state.rfp.fixtureId) || new URLSearchParams(location.search).get('fixture') || '';
    if (rlAway || !su || su.sport !== 'rocketleague') return;
    rlAway = true;
    fetch('/live/api/info', { credentials: 'same-origin' }).then((r) => r.json()).then((i) => { location.replace(i.mode === 'local' && !new URLSearchParams(location.search).get('pc') ? '/rl/control' + (fid ? '?fixture=' + encodeURIComponent(fid) : '') : '/app#/rlmatch/' + encodeURIComponent(fid)); }).catch(() => { rlAway = false; });
  });
  CG.on('state', () => { waiters.splice(0).forEach(f => f()); render(); });
  const nextState = () => new Promise(r => { waiters.push(r); setTimeout(r, 1500); });

  function derivedOf(v) {
    return {
      kind: v.kind, timing: v.timing, sinbins: v.sinbins, lastEvent: v.lastEvent, periodLabel: v.periodLabel, score: v.score,
      players: v.players.map(p => ({ id: p.id, team: p.team, name: p.name, tvName: p.tvName, number: p.number, position: p.position,
        statsText: p.statsText, teamName: p.teamName || '', result: p.result || '', rank: p.rank === undefined ? '' : String(p.rank) })),
    };
  }

  /** Apply a mutation to (setup, events), recompute and send. Retries on version conflicts. */
  async function commit(mutate, newEventId) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const cur = sm();
      const setup = U.clone(cur && cur.setup && cur.setup.sport ? cur.setup : Sports.newSetup('rugby'));
      const events = U.clone((cur && cur.events) || []);
      if (mutate(setup, events) === false) return null;
      let v;
      try { v = Sports.compute(setup, events); } catch (e) { CG.toast('Rules error: ' + e.message, 'err'); return null; }
      const last = v.timeline[v.timeline.length - 1];
      const wipe = newEventId && last && last.id === newEventId && v.lastEvent ? (v.lastEvent.wipe || '') : '';
      try {
        await CG.send('sport', 'apply', { version: cur ? cur.version : 0, setup, events, derived: derivedOf(v), flat: v.flat, wipe });
        return v;
      } catch (e) {
        if (e.message !== 'VERSION_CONFLICT') { if (e.message !== 'offline') CG.toast(e.message, 'err'); return null; }
        await nextState();
      }
    }
    CG.toast('Another scorer is updating at the same time – try again', 'err');
    return null;
  }

  /** Time stamp for timed sports: continuous game time (for sin bins) and a display time. */
  function stamp() {
    const v = view();
    if (!v || v.kind !== 'timed') return {};
    const ms = CG.clockMs('game');
    const g = v.clock.game;
    const ct = g.dir > 0 && v.timing.continuous ? `${Math.floor(ms / 60000) + 1}'` : `${v.table.cols[v.timing.period - 1] || ''} ${CG.fmtClock(ms)}`.trim();
    return { gt: Sports.gameTime(v, ms), ct, period: v.timing.period };
  }

  function addEvent(ev) {
    const id = U.id();
    return commit((setup, events) => { events.push(Object.assign({ id, t: Date.now() }, stamp(), ev)); }, id);
  }
  const removeEvent = id => commit((setup, events) => { const i = events.findIndex(e => e.id === id); if (i < 0) return false; events.splice(i, 1); });

  // ---------------------------------------------------------------- clocks
  const clock = (action, extra) => CG.send('sport', 'clock', Object.assign({ name: 'game', action }, extra || {})).catch(() => { });
  function resetClockFor(v, name) {
    const c = v && v.clock[name || 'game'];
    if (!c) return;
    CG.send('sport', 'clock', { name: name || 'game', action: 'reset', dir: c.dir, limitMs: c.limitMs, startMs: c.startMs, stopAtLimit: !!c.stopAtLimit }).catch(() => { });
  }
  function parseClock(s) {
    const m = String(s || '').trim().match(/^(\d+)(?::(\d{1,2}))?(?:\.(\d))?$/);
    if (!m) return null;
    return m[2] !== undefined ? (+m[1] * 60 + +m[2]) * 1000 + (m[3] ? +m[3] * 100 : 0) : +m[1] * 60000;
  }
  // athletics: the race clock with decimals (setup.ath.clockDigits, hundredths unless chosen), drawn every frame
  const raceDigits = () => { const s0 = sm() && sm().setup; if (!s0 || s0.sport !== 'athletics') return null; const n = s0.ath && s0.ath.clockDigits; return n === undefined || n === null || n === '' ? 2 : Math.max(0, Math.min(3, +n || 0)); };
  let lastTick = 0;
  function tickClocks(now) {
    const dg = raceDigits();
    if (dg >= 2 || now - lastTick >= 100) {
      lastTick = now;
      $$('[data-sclock]').forEach(el => {
        const name = el.dataset.sclock, c = sm() && sm().clocks && sm().clocks[name];
        const t = dg !== null && name === 'game' ? CG.raceClock(CG.clockMs(name), dg) : CG.fmtClock(CG.clockMs(name), name === 'shot' ? 10 : (c && c.direction < 0 && view() && view().sport === 'basketball' ? 60 : 0));
        if (el.textContent !== t) el.textContent = t;
        el.classList.toggle('run', !!(c && c.ticking));
      });
    }
    requestAnimationFrame(tickClocks);
  }
  requestAnimationFrame(tickClocks);

  // ================================================================ player picker
  function pickPlayer(team, title, opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const v = view();
      const players = (v ? v.players : []).filter(p => !team || p.team === team);
      const back = h(`<div class="modal-back"><div class="modal" style="width:min(760px,96vw)"><h3>${esc(title)}</h3>
        <div class="pgrid">${players.map(p => `<button class="btn" data-id="${esc(p.id)}"><b>${esc(p.number)}</b>${esc(p.tvName)}</button>`).join('')}</div>
        ${players.length ? '' : '<p class="muted">No players in this squad – add them on the Setup tab.</p>'}
        <div class="modal-actions">${opts.allowNone !== false ? '<button class="btn" data-id="">No player / team only</button>' : ''}<button class="btn ghost" data-cancel>Cancel</button></div></div></div>`);
      const done = v2 => { back.remove(); document.removeEventListener('keydown', key, true); resolve(v2); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      document.addEventListener('keydown', key, true);
      back.addEventListener('click', e => {
        const b = e.target.closest('[data-id]');
        if (b) done(b.dataset.id);
        else if (e.target.closest('[data-cancel]') || e.target === back) done(null);
      });
      document.body.appendChild(back);
    });
  }

  // ================================================================ render
  function render() {
    $$('#tabs .tab').forEach(t => t.classList.toggle('active', t.dataset.page === page));
    $$('.page').forEach(s => s.classList.toggle('active', s.id === 'page-' + page));
    const st = CG.state;
    if (!st) return;
    const v = view();
    const live = st.mode === 'sport';
    const mb = $('#btn-mode');
    mb.textContent = live ? 'LIVE EVENT ✓' : 'MAKE LIVE EVENT';
    mb.className = 'btn sm ' + (live ? 'go' : 'warn');
    $('#matchline').innerHTML = v ? `${esc(v.name)} · ${esc(v.flat.match_line)}<span class="sub">${esc(v.periodLabel)} · ${esc(v.status)}</span>` : 'No sport event yet – set one up on the Setup tab';
    if (st.rfp && st.rfp.pullError) $('#matchline').innerHTML += `<span class="sub" style="color:var(--red)">${esc(st.rfp.pullError)}</span>`;
    if (page === 'score') renderScore(v);
    if (page === 'setup') renderSetup(v);
    if (page === 'timeline') renderTimeline(v);
    if (page === 'stats') renderStats(v);
    if (page === 'entry') renderEntry(v);
    // athletics: photo-finish systems and timers (Timing tab)
    const ath = !!(v && v.kind === 'athletics');
    $('#tab-timing').hidden = !ath;
    if (page === 'timing' && !ath && v) { page = 'score'; CG.store.set('sportPage', page); render(); return; }
    if (page === 'timing' && window.RFPTimingUI) window.RFPTimingUI.show($('#timing-root')); else if (window.RFPTimingUI) window.RFPTimingUI.hide();
  }

  $('#btn-mode').onclick = () => {
    const live = CG.state && CG.state.mode === 'sport';
    CG.send('sport', 'mode', { mode: live ? 'cricket' : 'sport' }).then(() => CG.toast(live ? 'Cricket is the live event again' : 'This sport is now the live event', 'ok')).catch(() => { });
  };

  // ---------------------------------------------------------------- SCORE
  function header(v, extra) {
    const t = v.teams;
    return `<div class="panel"><div class="board">
      <div class="tm">${CG.badge(t.A, 64)}<span class="sw" style="background:${esc(t.A.color1)}"></span><span class="up">${esc(U.up(t.A.name))}</span></div>
      <div class="mid"><div class="sc">${esc(v.score.A)}<span>–</span>${esc(v.score.B)}</div><div class="per">${esc(v.periodLabel)}</div><div class="st">${esc(v.status)}</div></div>
      <div class="tm b"><span class="up">${esc(U.up(t.B.name))}</span><span class="sw" style="background:${esc(t.B.color1)}"></span>${CG.badge(t.B, 64)}</div>
    </div>${extra || ''}</div>`;
  }

  function renderScore(v) {
    const root = $('#score-root');
    if (root.contains(document.activeElement) && document.activeElement.matches('input,select,textarea')) return;
    if (!v) {
      root.innerHTML = `<div class="banner info"><span class="grow">No sport event set up yet.</span><button class="btn primary" id="go-setup">Set up an event</button></div>`;
      $('#go-setup').onclick = () => { page = 'setup'; CG.store.set('sportPage', page); render(); };
      return;
    }
    const common = `<div class="row" style="margin-top:12px"><button class="btn" id="btn-undo">↶ Undo <span class="kbd">Ctrl+Z</span></button>
      <button class="btn" id="btn-note2">+ Note</button><span class="grow"></span>
      ${v.finished ? '<span class="badge live">FINISHED</span>' : '<button class="btn warn" id="btn-end">End match</button>'}</div>`;
    if (v.kind === 'timed') { root.innerHTML = timedHtml(v); wireTimed(v); return; }
    if (v.kind === 'sets') root.innerHTML = setsHtml(v) + common;
    else if (v.kind === 'baseball') root.innerHTML = baseballHtml(v) + common;
    else if (v.kind === 'athletics') root.innerHTML = athleticsHtml(v) + common.replace(/<button class="btn warn" id="btn-end">End match<\/button>/, '');
    root.appendChild(h(`<div class="panel" style="margin-top:12px"><h4>Latest</h4><table class="t" id="recent"></table></div>`));
    $('#recent').innerHTML = v.timeline.slice(-8).reverse().map(e => `<tr><td class="mono muted">${esc(e.ct || '')}</td><td>${e.team ? `<span class="badge" style="background:${esc(v.teams[e.team].color1)}">${esc(v.teams[e.team].short)}</span>` : ''}</td><td>${esc(e.text)}</td>
      <td class="n"><button class="btn sm ghost" data-del="${esc(e.id)}" title="Delete this event">✕</button></td></tr>`).join('') || '<tr><td class="muted">Nothing yet</td></tr>';
    wireCommon(v);
    if (v.kind === 'timed') wireTimed(v);
    if (v.kind === 'sets') wireSets(v);
    if (v.kind === 'baseball') wireBaseball(v);
    if (v.kind === 'athletics') {
      wireAthletics(v);
      if (focusNext) { const b = document.querySelector(focusNext); focusNext = ''; if (b) { b.focus(); b.select(); } }
    }
  }

  function wireCommon(v) {
    const u = $('#btn-undo'); if (u) u.onclick = () => CG.send('sport', 'undo', {}).then(() => CG.toast('Undone', 'ok')).catch(e => CG.toast(e.message, 'err'));
    const e = $('#btn-end'); if (e) e.onclick = async () => {
      const r = await CG.modal('End match', '<p>Mark the match as finished?</p>', { ok: 'End match', danger: true });
      if (r) { await addEvent({ type: 'end' }); if (v.kind === 'timed') clock('stop'); }
    };
    const n = $('#btn-note2'); if (n) n.onclick = addNote;
    $$('[data-del]', $('#score-root')).forEach(b => b.onclick = () => removeEvent(b.dataset.del));
  }

  async function addNote() {
    const r = await CG.modal('Add note to timeline', `<label class="f"><span>Text</span><input type="text" name="text" autofocus></label>
      <label class="f"><span>Team</span><select name="team"><option value="">—</option><option value="A">${esc(view().teams.A.name)}</option><option value="B">${esc(view().teams.B.name)}</option></select></label>`);
    if (r && r.text) addEvent({ type: 'note', text: r.text, team: r.team || '' });
  }

  // ---------------------------------------------------------------- timed sports
  // ---------------------------------------------------------------- timed sports: the tap scorer (laid out like LIGR's)
  // One row per event, the home team on the left and the away team on the right; tap a side to log it for that team.
  // Above: the match phase button (start / end of each period), the clock, and how many players each side has on.
  const PHASE_WORDS = { pre: 'NOT STARTED', live: '', break: '', final: 'FULL TIME' };
  function tapRows(v) {
    const o = v.options || {}, actions = Sports.actions(v.sport, v.variant, o);
    const rows = [];
    actions.filter(a => !a.type).forEach(a => rows.push({ kind: 'score', key: a.key, label: a.label, pts: a.pts, a, big: a.btn === 'big' }));
    actions.filter(a => a.type === 'miss').forEach(a => rows.push({ kind: 'miss', key: a.key, label: a.label, a }));
    actions.filter(a => a.type === 'stat' && a.group !== 'stats').forEach(a => rows.push({ kind: 'stat', key: a.key, label: a.label, a }));
    Sports.cards(v.sport, o).forEach(c => rows.push({ kind: 'card', key: c.key, label: c.label.replace(/\s*\(.*\)/, ''), c }));
    rows.push({ kind: 'sub', key: 'sub', label: v.sport === 'rugby' ? 'Interchange' : 'Substitution' });
    if (v.sport === 'basketball') { rows.push({ kind: 'foul', key: 'foul', label: 'Foul' }); rows.push({ kind: 'timeout', key: 'timeout', label: 'Timeout' }); }
    const soActive = !!Sports.SPORTS[v.sport].shootout && (sm().events || []).some(e => e.type === 'period' && e.to > o.periods);
    if (soActive || o.kickingComp) { rows.push({ kind: 'so', key: '1', label: 'Shoot-out scored' }); rows.push({ kind: 'so', key: '0', label: 'Shoot-out missed' }); }
    return rows;
  }
  function tapCounts() {
    const n = {};
    for (const e of (sm().events || [])) {
      if (e.void || !e.team) continue;
      const k = e.type === 'score' || e.type === 'miss' || e.type === 'stat' || e.type === 'card' ? `${e.type === 'card' ? 'card' : e.type}:${e.key}` : e.type === 'shootout' ? `so:${e.scored ? 1 : 0}` : `${e.type}:${e.type}`;
      n[k + ':' + e.team] = (n[k + ':' + e.team] || 0) + 1;
    }
    return n;
  }
  const rowKey = r => `${r.kind}:${r.kind === 'sub' ? 'sub' : r.key}`;
  const asks = (v, r) => {
    const pe = (v.options && v.options.playerEvents) || 'all';
    if (pe === 'none' || r.kind === 'timeout' || r.kind === 'sub') return r.kind === 'sub' && pe !== 'none';
    if (r.kind === 'card' || r.kind === 'foul' || r.kind === 'so') return true;
    if (r.a && !r.a.player) return false;
    if (pe === 'scoring') return r.kind === 'score';
    return r.kind === 'stat' && r.a && r.a.group === 'stats' ? askPlayer : true;
  };
  function onFieldNow(v, k) {
    const gtNow = Sports.gameTime(v, CG.clockMs('game'));
    const binned = v.sinbins.filter(s => s.team === k && s.untilGt > gtNow).length;
    const adj = (sm().setup.onFieldAdj && +sm().setup.onFieldAdj[k]) || 0;
    return Math.max(0, (v.extra.onFieldCount ? v.extra.onFieldCount[k] : 0) - binned + adj);
  }
  function phaseButtons(v) {
    const x = v.extra || {}, ph = x.phase || 'live', o = v.options || {};
    const evs = sm().events || [], logged = key => evs.some(e => e.type === 'status' && e.key === key);
    const lastReg = v.timing && (sm().events || []).filter(e => e.type === 'period').reduce((a, e) => Math.max(a, e.to || 0), 1) >= o.periods;
    if (ph === 'pre') return (logged('entering') ? '' : '<button class="btn" data-ph="entering">Players entering</button>') + (logged('about') ? '' : '<button class="btn" data-ph="about">About to start</button>')
      + `<button class="btn primary lgph" data-ph="kickoff">START ${esc(x.periodName || '')}</button>`;
    if (ph === 'live') return `<button class="btn primary lgph" data-ph="periodEnd">END ${esc(x.periodName || '')}</button>`;
    if (ph === 'break') return lastReg
      ? `<button class="btn" data-ph="next">${esc(o.overtime === false ? 'Start ' : 'Extra time: start ')}${esc(U.up(x.nextPeriodName || ''))}</button><button class="btn primary lgph" data-ph="final">FULL TIME</button>`
      : `<button class="btn" data-ph="final" title="The match ends here (abandoned, called off)">End match</button><button class="btn primary lgph" data-ph="next">START ${esc(x.nextPeriodName || '')}</button>`;
    return '<span class="badge live">FULL TIME</span>';
  }
  function timedHtml(v) {
    const t = v.teams, o = v.options || {}, counts = tapCounts(), x = v.extra || {};
    const cA = esc(t.A.color1 || '#1f6feb'), cB = esc(t.B.color1 || '#d92d34');
    const row = r => {
      const lab = `<span class="lab">${esc(U.up(r.label))}${r.pts ? `<small>+${r.pts}</small>` : ''}</span>`;
      const n = k => `<span class="n">${counts[rowKey(r) + ':' + k] || 0}</span>`;
      const dis = x.phase === 'final' ? 'disabled' : '';
      return `<div class="lgrow${r.big ? ' big' : ''}"><button class="lgs a" ${dis} data-tap="${esc(rowKey(r))}" data-team="A">${lab}${n('A')}</button><span class="lgmid"></span><button class="lgs b" ${dis} data-tap="${esc(rowKey(r))}" data-team="B">${n('B')}${lab}</button></div>`;
    };
    const rows = tapRows(v);
    const statRows = o.coverage === 'minimum' ? [] : Sports.actions(v.sport, v.variant, o).filter(a => a.group === 'stats');
    const cats = [];
    statRows.forEach(a => { const c = a.cat || 'Statistics'; if (!cats.includes(c)) cats.push(c); });
    const shares = o.coverage === 'minimum' ? '' : (v.shareDefs || []).map(d => {
      const sh = (x.shares || {})[d.key] || { A: 0, B: 0, cur: '', any: false };
      const b = (k, label) => `<button class="btn sm ${sh.cur === k ? 'on' : ''}" data-share="${d.key}" data-team="${k}">${esc(label)}${k && sh.any ? ` <b>${sh[k]}%</b>` : ''}</button>`;
      return `<div class="row lgshare"><span class="muted small">${esc(U.up(d.label))}</span>${b('A', t.A.short)}${b('B', t.B.short)}${b('', 'Stopped')}</div>`;
    }).join('');
    const field = k => `<div class="lgfield"><button class="btn sm ghost" data-onf="${k}" data-d="-1">−</button><span>${esc(U.up(t[k].short))} · <b data-onfn="${k}">${onFieldNow(v, k)}</b> ON FIELD</span><button class="btn sm ghost" data-onf="${k}" data-d="1">+</button></div>`;
    const shot = v.clock.shot;
    const ask = (o.playerEvents || 'all') === 'all' && statRows.length ? `<label class="chk small"><input type="checkbox" class="stats-ask" ${askPlayer ? 'checked' : ''}> Ask the player for statistics</label>` : '';
    return `<div class="lg" style="--ca:${cA};--cb:${cB}">
      <div class="lgbar"><button class="btn sm ghost" data-go="timeline">◷ HISTORY</button><button class="btn sm ghost" id="lg-lineup">☰ LINEUP</button><button class="btn sm ghost" data-go="setup">ⓘ MATCH INFO</button>
        <span class="grow"></span><button class="btn sm ghost" id="btn-undo" title="Ctrl+Z">↶ UNDO</button><button class="btn sm ghost" id="lg-moment" title="Mark this moment for highlights">⚑ MOMENT</button>${phaseButtons(v)}</div>
      <div class="lghead"><div class="per">${esc(PHASE_WORDS[x.phase] || v.periodLabel)}</div>
        <div class="lgsc"><span class="tm">${CG.badge(t.A, 40)}<b>${esc(U.up(t.A.short))}</b></span><span class="num">${esc(v.score.A)}</span><span class="num">${esc(v.score.B)}</span><span class="tm b"><b>${esc(U.up(t.B.short))}</b>${CG.badge(t.B, 40)}</span></div>
        <div class="lgfields">${field('A')}${field('B')}</div></div>
      <div class="lgclock"><button class="btn ghost" id="ck-set" title="Set the clock">✎</button><button class="btn ghost" id="ck-toggle" title="Start / stop (Space)">${sm().clocks && sm().clocks.game && sm().clocks.game.running ? '❚❚' : '▶'}</button>
        <div class="clock" data-sclock="game">--:--</div><button class="btn ghost" data-adj="-1000" title="−1 second">−</button><button class="btn ghost" data-adj="1000" title="+1 second">+</button>
        ${shot ? `<span class="shotclock" data-sclock="shot">--</span><button class="btn sm" data-shot="toggle">Shot ▶/❚❚</button><button class="btn sm" data-shot="full">${shot.limitMs / 1000}</button>${shot.reset2 ? `<button class="btn sm" data-shot="short">${shot.reset2 / 1000}</button>` : ''}` : ''}</div>
      <div class="lggrid">${rows.map(row).join('')}</div>
      ${statRows.length || shares ? `<div class="lgstats"><div class="row" style="margin:6px 4px"><b class="small muted">MATCH STATISTICS</b><span class="grow"></span>${ask}</div>${shares}
        ${cats.map(c => `<div class="lgcat">${esc(U.up(c))}</div><div class="lggrid">${statRows.filter(a => (a.cat || 'Statistics') === c).map(a => row({ kind: 'stat', key: a.key, label: a.label, a })).join('')}</div>`).join('')}</div>` : ''}
    </div>`;
  }

  // the player picker: on the field first, then the bench
  function squadOf(v, team) {
    const all = (v ? v.players : []).filter(p => p.team === team);
    const on = new Set((v.extra && v.extra.onField && v.extra.onField[team]) || []);
    const marked = (sm().setup.teams[team].players || []).some(p => p.lineup);
    const lu = id => ((sm().setup.teams[team].players || []).find(p => p.id === id) || {}).lineup || '';
    const field = marked ? all.filter(p => on.has(p.id)) : all, bench = marked ? all.filter(p => !on.has(p.id) && lu(p.id) !== 'out') : [];
    const byNo = (a, b) => (parseInt(a.number, 10) || 999) - (parseInt(b.number, 10) || 999);
    return { field: field.sort(byNo), bench: bench.sort(byNo) };
  }
  function pickFrom(team, title, which, allowNone) {
    return new Promise(resolve => {
      const v = view(), sq = squadOf(v, team);
      const btns = list => list.map(p => `<button class="btn" data-id="${esc(p.id)}"><b>${esc(p.number)}</b>${esc(p.tvName)}<small>${esc(p.position || '')}</small></button>`).join('');
      const parts = which === 'bench' ? [['BENCH', sq.bench], ['ON THE FIELD', sq.field]] : [['ON THE FIELD', sq.field], ['BENCH', sq.bench]];
      const body = parts.filter(([, l]) => l.length).map(([h2, l]) => `<div class="lgcat">${h2}</div><div class="pgrid">${btns(l)}</div>`).join('') || '<p class="muted">No players in this squad. Add them in RFP Manager (Assets → Teams) or on the Setup tab.</p>';
      const back = h(`<div class="modal-back"><div class="modal" style="width:min(760px,96vw)"><h3>${esc(title)}</h3>${body}
        <div class="modal-actions">${allowNone !== false ? '<button class="btn" data-id="">Team only</button>' : ''}<button class="btn ghost" data-cancel>Cancel</button></div></div></div>`);
      const done = x => { back.remove(); document.removeEventListener('keydown', key, true); resolve(x); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      document.addEventListener('keydown', key, true);
      back.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) done(b.dataset.id); else if (e.target.closest('[data-cancel]') || e.target === back) done(null); });
      document.body.appendChild(back);
    });
  }

  // the line-up for this match: who starts and who is on the bench, with their numbers and positions
  function lineupEditor() {
    const v = view(); if (!v) return;
    const setup = U.clone(sm().setup);
    let k = 'A';
    const size = (v.extra && v.extra.lineupSize) || 0, bench = +((v.options || {}).benchSize || 0);
    const back = h(`<div class="modal-back"><div class="modal" style="width:min(820px,96vw)"><h3>Line-up</h3><div class="tabs lgtabs"></div><div class="lu"></div>
      <div class="modal-actions"><button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-save>Save line-up</button></div></div></div>`);
    const paint = () => {
      const ps = setup.teams[k].players || [];
      if (!ps.some(p => p.lineup)) ps.forEach((p, i) => { p.lineup = !size || i < size ? 'start' : 'bench'; });
      const n = w => ps.filter(p => p.lineup === w).length;
      back.querySelector('.lgtabs').innerHTML = ['A', 'B'].map(t => `<button class="tab ${t === k ? 'active' : ''}" data-t="${t}">${esc(U.up(setup.teams[t].name))} (${(setup.teams[t].players || []).filter(p => p.lineup === 'start').length})</button>`).join('');
      back.querySelector('.lu').innerHTML = `<p class="small muted">Starting ${n('start')}${size ? ' / ' + size : ''} · Bench ${n('bench')}${bench ? ' / ' + bench : ''}${size && n('start') !== size ? ' <b style="color:var(--amber)">· not ' + size + ' starters</b>' : ''}</p>
        <table class="t"><tr><th>No.</th><th>Player</th><th>Position</th><th class="n">Starting</th><th class="n">Bench</th><th class="n">Not playing</th></tr>
        ${ps.map((p, i) => `<tr><td><input data-i="${i}" data-f="number" value="${esc(p.number || '')}" style="width:56px"></td><td>${esc(p.tvName || p.name)}</td><td><input data-i="${i}" data-f="position" value="${esc(p.position || '')}" style="width:140px"></td>
          ${['start', 'bench', 'out'].map(w => `<td class="n"><input type="radio" name="lu${i}" data-i="${i}" data-lu="${w}" ${p.lineup === w ? 'checked' : ''}></td>`).join('')}</tr>`).join('') || '<tr><td colspan="6" class="muted">No players in this squad.</td></tr>'}</table>`;
    };
    back.addEventListener('click', e => {
      const tb = e.target.closest('[data-t]'); if (tb) { k = tb.dataset.t; paint(); return; }
      if (e.target.closest('[data-cancel]') || e.target === back) { back.remove(); return; }
      if (e.target.closest('[data-save]')) {
        back.remove();
        commit((su) => { ['A', 'B'].forEach(t => { su.teams[t].players = setup.teams[t].players; }); su.lineupSet = true; }).then(r => { if (r) CG.toast('Line-up saved', 'ok'); });
      }
    });
    back.addEventListener('change', e => {
      const i = e.target.dataset.i; if (i === undefined) return;
      const p = setup.teams[k].players[+i];
      if (e.target.dataset.lu) p.lineup = e.target.dataset.lu; else p[e.target.dataset.f] = e.target.value;
      if (e.target.dataset.lu) paint();
    });
    paint();
    document.body.appendChild(back);
  }

  // ---------------------------------------------------------------- detailed statistics (same buttons on the scorer panel and the Stats entry tab)
  function statsEntryHtml(v, big) {
    const actions = Sports.actions(v.sport, v.variant, v.options).filter(a => a.group === 'stats' || (big && a.type));
    const cats = [];
    actions.forEach(a => { const c = a.cat || 'General'; if (!cats.includes(c)) cats.push(c); });
    const shares = (v.shareDefs || []).map(d => {
      const sh = (v.extra.shares || {})[d.key] || { A: 0, B: 0, cur: '', any: false };
      const b = (k, label) => `<button class="btn ${big ? '' : 'sm'} ${sh.cur === k ? 'on' : ''}" data-share="${d.key}" data-team="${k}">${esc(label)}${k && sh.any ? ` <b>${sh[k]}%</b>` : ''}</button>`;
      return `<div class="row" style="margin-bottom:8px"><span class="muted" style="min-width:90px">${esc(U.up(d.label))}</span>${b('A', v.teams.A.short)}${b('B', v.teams.B.short)}${b('', 'Nobody / stopped')}</div>`;
    }).join('');
    const col = k => `<div><div class="muted small" style="margin-bottom:6px;display:flex;align-items:center;gap:6px">${CG.badge(v.teams[k], 22)}<span class="sw" style="display:inline-block;width:10px;height:12px;border-radius:2px;background:${esc(v.teams[k].color1)}"></span> ${esc(U.up(v.teams[k].name))}</div>
      ${cats.map(c => `<div class="statcat"><span>${esc(c)}</span><div class="statgrid ${big ? 'big' : ''}">${actions.filter(a => (a.cat || 'General') === c).map(a =>
        `<button class="btn ${big ? '' : 'sm'}" data-stat="${a.key}" data-kind="${a.type}" data-team="${k}">${esc(a.label)} <b>${(v.raw && v.raw[k][a.stat || a.key]) || 0}</b></button>`).join('')}</div></div>`).join('')}</div>`;
    return `${shares}<div class="row" style="margin-bottom:8px"><label class="chk"><input type="checkbox" class="stats-ask" ${askPlayer ? 'checked' : ''}> Ask which player (off = team totals only, one click per stat)</label></div>
      <div class="grid cols-2">${col('A')}${col('B')}</div>`;
  }
  function wireStatsEntry(v, root) {
    const actions = Sports.actions(v.sport, v.variant, v.options);
    const ask = $(".stats-ask", root); if (ask) ask.onchange = () => { askPlayer = ask.checked; CG.store.set('sportStatsAsk', askPlayer ? '1' : '0'); };
    $$('[data-stat]', root).forEach(b => b.onclick = async () => {
      const a = actions.find(x => x.key === b.dataset.stat), team = b.dataset.team;
      let player = '';
      if (a.player && askPlayer) { player = await pickPlayer(team, `${a.label} – ${v.teams[team].name}`); if (player === null) return; }
      addEvent({ type: a.type, key: a.key, team, player });
    });
    $$('[data-share]', root).forEach(b => b.onclick = () => addEvent({ type: 'share', key: b.dataset.share, team: b.dataset.team }));
  }
  function renderEntry(v) {
    const root = $('#entry-root');
    if (!v) { root.innerHTML = '<div class="banner info"><span class="grow">No match yet.</span></div>'; return; }
    if (v.kind !== 'timed') {
      root.innerHTML = `<div class="panel"><h4>Statistics</h4><p class="muted">For ${esc(v.name.toLowerCase())}, statistics come from how each point is recorded on the Score tab (ace, winner, error, second serve, net point). The Stats tab shows the full table.</p></div>`;
      return;
    }
    root.innerHTML = header(v, `<div class="row" style="justify-content:center;margin-top:10px"><div class="clock" data-sclock="game" style="font-size:36px">--:--</div></div>`)
      + `<div class="panel" style="margin-top:12px"><h4>Statistics entry <span class="sp"></span><button class="btn sm" id="entry-undo">↶ Undo last</button></h4>${statsEntryHtml(v, true)}</div>`;
    wireStatsEntry(v, root);
    $('#entry-undo').onclick = () => CG.send('sport', 'undo', {}).then(() => CG.toast('Undone', 'ok')).catch(e => CG.toast(e.message, 'err'));
  }

  function wireTimed(v) {
    const root = $('#score-root'), o = v.options || {};
    const rows = tapRows(v), statActs = Sports.actions(v.sport, v.variant, o).filter(a => a.group === 'stats');
    const ask = $('.stats-ask', root); if (ask) ask.onchange = () => { askPlayer = ask.checked; CG.store.set('sportStatsAsk', askPlayer ? '1' : '0'); };
    $$('[data-go]', root).forEach(b => b.onclick = () => { page = b.dataset.go; CG.store.set('sportPage', page); render(); });
    $('#lg-lineup').onclick = lineupEditor;
    $('#btn-undo').onclick = () => CG.send('sport', 'undo', {}).then(() => CG.toast('Undone', 'ok')).catch(e => CG.toast(e.message, 'err'));
    $('#lg-moment').onclick = () => addEvent({ type: 'moment', moment: true }).then(r => { if (r) CG.toast('Moment marked', 'ok'); });
    // match phase
    $$('[data-ph]', root).forEach(b => b.onclick = async () => {
      const ph = b.dataset.ph;
      if (ph === 'entering' || ph === 'about') return addEvent({ type: 'status', key: ph });
      if (ph === 'kickoff') { const r = await addEvent({ type: 'status', key: 'kickoff' }); if (r) clock('start'); return; }
      if (ph === 'periodEnd') { clock('stop'); return addEvent({ type: 'status', key: 'periodEnd' }); }
      if (ph === 'final') { clock('stop'); return addEvent({ type: 'end' }); }
      if (ph === 'next') {
        const to = (sm().events || []).filter(e => e.type === 'period').reduce((a, e) => Math.max(a, e.to || 0), 1) + 1;
        const id1 = U.id(), id2 = U.id();
        const nv = await commit((setup, events) => { events.push({ id: id1, t: Date.now(), type: 'period', to }); events.push({ id: id2, t: Date.now(), type: 'status', key: 'kickoff' }); });
        if (nv) { resetClockFor(nv, 'game'); if (nv.clock.shot) resetClockFor(nv, 'shot'); setTimeout(() => clock('start'), 150); }
      }
    });
    // clock
    $('#ck-toggle').onclick = () => clock('toggle');
    $$('[data-adj]', root).forEach(b => b.onclick = () => clock('adjust', { delta: +b.dataset.adj }));
    $('#ck-set').onclick = async () => {
      const r = await CG.modal('Set the clock', `<label class="f"><span>Clock (mm:ss)</span><input type="text" name="v" value="${CG.fmtClock(CG.clockMs('game'))}" autofocus></label>`,
        { extraButtons: '<button type="button" class="btn" data-value="reset">Back to the start of this period</button>' });
      if (!r) return;
      if (r.__button === 'reset') return resetClockFor(v, 'game');
      const ms = parseClock(r.v); if (ms != null) clock('set', { ms });
    };
    $$('[data-shot]', root).forEach(b => b.onclick = () => {
      const s = v.clock.shot;
      if (b.dataset.shot === 'toggle') CG.send('sport', 'clock', { name: 'shot', action: 'toggle' }).catch(() => { });
      else CG.send('sport', 'clock', { name: 'shot', action: 'reset', dir: -1, limitMs: s.limitMs, startMs: b.dataset.shot === 'full' ? s.limitMs : s.reset2, stopAtLimit: true }).then(() => {
        if (sm().clocks.game && sm().clocks.game.running) CG.send('sport', 'clock', { name: 'shot', action: 'start' });
      }).catch(() => { });
    });
    // players on the field: a correction on top of line-up, subs, sin bins and red cards
    $$('[data-onf]', root).forEach(b => b.onclick = () => commit(su => { su.onFieldAdj = su.onFieldAdj || {}; su.onFieldAdj[b.dataset.onf] = (+su.onFieldAdj[b.dataset.onf] || 0) + +b.dataset.d; }));
    $$('[data-share]', root).forEach(b => b.onclick = () => addEvent({ type: 'share', key: b.dataset.share, team: b.dataset.team }));
    // the rows
    $$('[data-tap]', root).forEach(b => b.onclick = async () => {
      const team = b.dataset.team, [kind, key] = b.dataset.tap.split(':');
      const r = rows.find(x => rowKey(x) === b.dataset.tap) || (kind === 'stat' && { kind, key, label: (statActs.find(a => a.key === key) || {}).label || key, a: statActs.find(a => a.key === key) });
      if (!r) return;
      const tname = v.teams[team].name;
      if (kind === 'sub') {
        if (!asks(v, r)) return addEvent({ type: 'sub', team });
        const off = await pickFrom(team, `${r.label} – ${tname}: player OFF`, 'field'); if (off === null) return;
        const on = await pickFrom(team, `${r.label} – ${tname}: player ON`, 'bench'); if (on === null) return;
        return addEvent({ type: 'sub', team, on, off });
      }
      if (kind === 'timeout') { addEvent({ type: 'timeout', team }); return clock('stop'); }
      let player = '';
      if (asks(v, r)) { player = await pickFrom(team, `${r.label} – ${tname}`, 'field'); if (player === null) return; }
      if (kind === 'so') return addEvent({ type: 'shootout', team, scored: key === '1', player });
      if (kind === 'card') return addEvent({ type: 'card', key, team, player });
      if (kind === 'foul') return addEvent({ type: 'foul', team, player });
      addEvent({ type: r.a && r.a.type ? r.a.type : 'score', key, team, player });
    });
    // the on-field count follows the sin-bin timers
    clearInterval(wireTimed.t);
    wireTimed.t = setInterval(() => { const vv = view(); if (!vv || vv.kind !== 'timed') return; ['A', 'B'].forEach(k => { const el = document.querySelector(`[data-onfn="${k}"]`); if (el) el.textContent = onFieldNow(vv, k); }); const tg = $('#ck-toggle'); if (tg) tg.textContent = sm().clocks.game && sm().clocks.game.running ? '❚❚' : '▶'; }, 1000);
  }

  // ---------------------------------------------------------------- sets sports
  function setsHtml(v) {
    const x = v.extra, t = v.teams, racket = v.sport === 'tennis' || v.sport === 'padel';
    const table = `<table class="t" style="margin-top:12px"><tr><th></th><th></th>${v.table.cols.map(c => `<th class="n">${esc(c)}</th>`).join('')}<th class="n">${racket ? 'GAMES' : ''}</th><th class="n">PTS</th></tr>
      ${['A', 'B'].map(k => `<tr><td class="srvdot">${x.server === k ? '●' : ''}</td><td>${CG.badge(t[k], 22)} <b>${esc(U.up(t[k].name))}</b></td>${v.table[k].map(c => `<td class="n">${esc(c)}</td>`).join('')}
        <td class="n"><b>${racket && x.games ? x.games[k] : ''}</b></td><td class="n" style="font-size:22px"><b>${esc(x.points[k])}</b></td></tr>`).join('')}</table>`;
    const flag = x.flag ? `<div class="banner warn" style="margin-top:10px"><span class="grow">${esc(x.flag)}${x.flagTeam ? ' – ' + esc(U.up(t[x.flagTeam].name)) : ''}</span></div>` : '';
    const hows = racket
      ? k => `<button class="btn sm" data-pt="${k}" data-how="ace" ${x.server !== k ? 'disabled' : ''}>Ace</button><button class="btn sm" data-pt="${k}" data-how="winner">Winner</button>
              <button class="btn sm" data-pt="${U.other(k)}" data-how="df" ${x.server !== k ? 'disabled' : ''}>Double fault</button><button class="btn sm" data-pt="${U.other(k)}" data-how="ue">Unforced error</button><button class="btn sm" data-pt="${U.other(k)}" data-how="fe">Forced error</button>`
      : k => Sports.hows(v.sport).map(([key, label]) => `<button class="btn sm" data-pt="${k}" data-how="${key}">${esc(label)}</button>`).join('')
        + (v.sport === 'volleyball' ? `<button class="btn sm" data-to="${k}">Timeout (${x.timeouts ? x.timeouts[k] : 0})</button>` : '');
    const col = k => `<div class="panel"><h4>${CG.badge(t[k], 22)}${esc(U.up(t[k].name))}<span class="sp"></span><button class="btn sm ghost" data-srv="${k}">Set as server</button></h4>
      <button class="btn primary bigpt" style="width:100%" data-pt="${k}" data-how="">POINT ${esc(U.up(t[k].short))} <span class="kbd">${k === 'A' ? 'Q' : 'P'}</span></button>
      <div class="row" style="margin-top:8px">${hows(k)}</div>
      ${racket ? `<div class="row" style="margin-top:8px">${x.server === k ? `<button class="btn sm ${pend.serve2 ? 'on' : ''}" data-serve2 title="First serve was a fault: the next point counts as played on the second serve">1st serve fault</button>` : ''}
        <button class="btn sm ${pend.net[k] ? 'on' : ''}" data-net="${k}" title="This side came to the net during the point">At the net</button></div>` : ''}
      ${v.sport !== 'tennis' && v.sport !== 'padel' ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-scard="${k}" data-key="yellow">Yellow card</button><button class="btn sm" data-scard="${k}" data-key="red">Red card</button></div>` : ''}</div>`;
    return header(v, table + flag + `<div class="row" style="margin-top:10px"><button class="btn sm" id="btn-ovr">Correct score…</button>${x.note ? `<span class="badge fh">${esc(x.note)}</span>` : ''}</div>`)
      + `<div class="grid cols-2" style="margin-top:12px">${col('A')}${col('B')}</div>`;
  }

  function wireSets(v) {
    $$('[data-pt]').forEach(b => b.onclick = () => {
      const ev = { type: 'point', team: b.dataset.pt, how: b.dataset.how || '' };
      if (v.sport === 'tennis' || v.sport === 'padel') { ev.serve = pend.serve2 || ev.how === 'df' ? 2 : 1; ev.net = (pend.net.A ? 'A' : '') + (pend.net.B ? 'B' : ''); pend.serve2 = false; pend.net = { A: false, B: false }; }
      addEvent(ev);
    });
    $$('[data-serve2]').forEach(b => b.onclick = () => { pend.serve2 = !pend.serve2; render(); });
    $$('[data-net]').forEach(b => b.onclick = () => { pend.net[b.dataset.net] = !pend.net[b.dataset.net]; render(); });
    $$('[data-srv]').forEach(b => b.onclick = () => addEvent({ type: 'server', team: b.dataset.srv }));
    $$('[data-to]').forEach(b => b.onclick = () => addEvent({ type: 'timeout', team: b.dataset.to }));
    $$('[data-scard]').forEach(b => b.onclick = async () => {
      const team = b.dataset.scard, player = await pickPlayer(team, 'Card'); if (player === null) return;
      addEvent({ type: 'card', team, key: b.dataset.key, player });
    });
    $('#btn-ovr').onclick = async () => {
      const racket = v.sport === 'tennis' || v.sport === 'padel', x = v.extra;
      const r = await CG.modal('Correct the current score', `<p class="small muted">Completed ${racket ? 'sets' : 'games/sets'} can be fixed by deleting points in the timeline or with Undo.</p>
        <div class="form-grid">
          ${racket ? `<label class="f"><span>Games ${esc(v.teams.A.short)}</span><input type="number" name="gamesA" value="${x.games.A}"></label><label class="f"><span>Games ${esc(v.teams.B.short)}</span><input type="number" name="gamesB" value="${x.games.B}"></label>` : ''}
          <label class="f"><span>Points ${esc(v.teams.A.short)} ${racket ? '(0,1,2,3,4 = 0/15/30/40/AD)' : ''}</span><input type="number" name="pointsA" value="${racket && !x.tiebreak ? ({ '0': 0, '15': 1, '30': 2, '40': 3, AD: 4 })[x.points.A] : x.points.A}"></label>
          <label class="f"><span>Points ${esc(v.teams.B.short)}</span><input type="number" name="pointsB" value="${racket && !x.tiebreak ? ({ '0': 0, '15': 1, '30': 2, '40': 3, AD: 4 })[x.points.B] : x.points.B}"></label>
          ${racket ? `<label class="chk"><input type="checkbox" name="tiebreak" ${x.tiebreak ? 'checked' : ''}> In a tie-break</label>` : ''}
        </div>`, { ok: 'Apply correction' });
      if (!r) return;
      addEvent({ type: 'override', gamesA: r.gamesA, gamesB: r.gamesB, pointsA: r.pointsA, pointsB: r.pointsB, tiebreak: !!r.tiebreak });
    };
  }

  // ---------------------------------------------------------------- baseball
  function baseballHtml(v) {
    const x = v.extra, t = v.teams;
    const table = `<table class="t" style="margin-top:12px"><tr><th></th>${v.table.cols.map(c => `<th class="n">${esc(c)}</th>`).join('')}${v.table.extraCols.map(c => `<th class="n">${c}</th>`).join('')}</tr>
      ${['A', 'B'].map(k => `<tr class="${x.batting === k ? 'hl' : ''}"><td><b>${esc(U.up(t[k].short))}</b></td>${v.table[k].map(c => `<td class="n">${esc(c)}</td>`).join('')}${v.table['extra' + k].map(c => `<td class="n"><b>${esc(c)}</b></td>`).join('')}</tr>`).join('')}</table>`;
    const fld = U.other(x.batting);
    const pitcherOpts = `<option value="">— pitcher —</option>` + t[fld].players.map(p => `<option value="${esc(p.id)}" ${x.pitcher && x.pitcher.id === p.id ? 'selected' : ''}>${esc(p.number ? '#' + p.number + ' ' : '')}${esc(p.name)}</option>`).join('');
    const batterOpts = t[x.batting].players.map((p, i) => `<option value="${i}" ${x.batter && x.batter.id === p.id ? 'selected' : ''}>${i + 1}. ${esc(p.number ? '#' + p.number + ' ' : '')}${esc(p.name)}</option>`).join('');
    const state = `<div class="grid cols-3" style="margin-top:12px;grid-template-columns:1fr 1fr 1fr">
      <div class="panel"><h4>Count</h4><div class="count">${x.balls}-${x.strikes}</div><div style="text-align:center" class="outs">${[1, 2].map(i => `<i class="${x.outs >= i ? 'on' : ''}"></i>`).join('')} <span class="muted">${x.outs} OUT</span></div></div>
      <div class="panel"><h4>Bases (click to toggle)</h4><div class="diamond">
        <span></span><button class="btn ${x.bases[1] ? 'on' : ''}" data-base="2"><span>2</span></button><span></span>
        <button class="btn ${x.bases[2] ? 'on' : ''}" data-base="3"><span>3</span></button><span></span><button class="btn ${x.bases[0] ? 'on' : ''}" data-base="1"><span>1</span></button></div></div>
      <div class="panel"><h4>At bat · pitching</h4>
        <label class="f"><span>Batter (${esc(t[x.batting].short)})</span><select id="bb-batter">${batterOpts || '<option>add a line-up in Setup</option>'}</select></label>
        <div class="small muted" style="margin:4px 0 8px">${x.batter ? esc(x.batter.line) : ''}</div>
        <label class="f"><span>Pitcher (${esc(t[fld].short)})${x.pitcher ? ` · ${x.pitcher.pitches} pitches` : ''}</span><select id="bb-pitcher">${pitcherOpts}</select></label></div></div>`;
    const btn = (attrs, label, cls) => `<button class="btn ${cls || ''}" ${attrs}>${label}</button>`;
    const pad = `<div class="grid cols-3" style="margin-top:12px;grid-template-columns:1fr 1fr 1fr">
      <div class="panel"><h4>Pitch</h4><div class="actgrid">${btn('data-pitch="ball"', 'Ball', 'big')}${btn('data-pitch="strike"', 'Strike', 'big')}${btn('data-pitch="foul"', 'Foul')}</div></div>
      <div class="panel"><h4>Reaches base</h4><div class="actgrid">${btn('data-hit="1"', 'Single', 'primary')}${btn('data-hit="2"', 'Double', 'primary')}${btn('data-hit="3"', 'Triple', 'primary')}${btn('data-hit="4"', 'Home run', 'danger')}
        ${btn('data-ev="walk"', 'Walk')}${btn('data-ev="hbp"', 'Hit by pitch')}${btn('data-ev="error"', 'Error')}${btn('data-run="1"', 'Run scores +1')}</div></div>
      <div class="panel"><h4>Out</h4><div class="actgrid">${btn('data-out="k"', 'Strikeout')}${btn('data-out="fly"', 'Fly out')}${btn('data-out="ground"', 'Ground out')}${btn('data-out="line"', 'Line out')}
        ${btn('data-out="dp"', 'Double play')}${btn('data-out="fc"', "Fielder's choice")}${btn('data-rout="1"', 'Runner out')}${btn('data-halfend="1"', 'End half-inning', 'warn')}</div></div></div>`;
    return header(v, table) + state + pad;
  }

  function wireBaseball(v) {
    const x = v.extra;
    $$('[data-pitch]').forEach(b => b.onclick = () => addEvent({ type: 'pitch', kind: b.dataset.pitch }));
    $$('[data-hit]').forEach(b => b.onclick = () => addEvent({ type: 'hit', bases: +b.dataset.hit }));
    $$('[data-ev]').forEach(b => b.onclick = () => addEvent({ type: b.dataset.ev }));
    $$('[data-out]').forEach(b => b.onclick = () => addEvent({ type: 'out', how: b.dataset.out }));
    $$('[data-run]').forEach(b => b.onclick = () => addEvent({ type: 'run', n: 1 }));
    $$('[data-halfend]').forEach(b => b.onclick = () => addEvent({ type: 'halfend' }));
    $$('[data-rout]').forEach(b => b.onclick = async () => {
      const r = await CG.modal('Runner out', `<label class="f"><span>From which base?</span><select name="base"><option value="1">1st</option><option value="2">2nd</option><option value="3">3rd</option></select></label>`);
      if (r) addEvent({ type: 'runner_out', base: +r.base });
    });
    $$('[data-base]').forEach(b => b.onclick = () => {
      const bases = x.bases.slice(); const i = +b.dataset.base - 1; bases[i] = !bases[i];
      addEvent({ type: 'bases', b1: bases[0], b2: bases[1], b3: bases[2] });
    });
    const bs = $('#bb-batter'); if (bs) bs.onchange = () => addEvent({ type: 'batter', team: x.batting, index: +bs.value });
    const ps = $('#bb-pitcher'); if (ps) ps.onchange = () => addEvent({ type: 'pitcher', team: U.other(x.batting), player: ps.value });
  }

  // ---------------------------------------------------------------- athletics
  const NOTES = ['', 'PB', 'SB', 'NR', 'AR', 'CR', 'MR', 'WR', 'Q', 'q', 'DNF', 'DNS', 'DQ'];
  // 1.35.0: one scorer per field of play. Tabs for the track and every field (the areas the events are at); each unit
  // remembers its own tab and the event chosen there. Track: a final time per athlete. Jumps and throws: six attempt boxes.
  // High jump / pole vault: the bar with O / X / – per athlete. "Live" (field pages) loads that athlete's data into the
  // graphics PC for its field; the graphics PC plays the graphics.
  const areaOf = e => e.area || (e.kind === 'field' ? 'Field' : 'Track');
  function athFull(id) {
    const s0 = sm(); if (!s0 || !s0.setup || !s0.setup.ath) return null;
    const def = Sports.SPORTS.athletics, st = def.init(s0.setup);
    (s0.events || []).forEach(ev => { if (!ev.void) def.apply(st, ev); });
    const e = (s0.setup.ath.events || []).find(x => x.id === id);
    return e ? def.eventView(st, e) : null;
  }
  function athPick(v) {
    const x = v.extra, fields = (x.fields || []).map(f => f.area);
    let field = CG.store.get('athField', 'Track');
    if (!fields.includes(field)) field = fields[0] || 'Track';
    const evs = x.events.filter(e => areaOf(e) === field);
    let id = CG.store.get('athEv:' + field, '');
    if (!evs.some(e => e.id === id)) id = (evs.find(e => e.status === 'Currently live' && !e.complete) || evs.find(e => !e.complete) || evs[0] || {}).id || '';
    return { field, fields, evs, c: id ? athFull(id) : null };
  }
  function athleticsHtml(v) {
    const x = v.extra, { field, fields, evs, c } = athPick(v);
    const dg = x.clockDigits === undefined || x.clockDigits === null || x.clockDigits === '' ? 2 : +x.clockDigits;
    const clockRow = `<div class="row" style="justify-content:center;margin-top:12px;gap:14px"><span class="muted">RACE CLOCK</span><div class="clock" data-sclock="game" style="min-width:3.6em;text-align:right">--:--</div>
      <button class="btn go" id="ck-toggle">START / STOP <span class="kbd">Space</span></button><button class="btn" id="ck-lap" title="Lap: the time now, for the graphics (L)">LAP <span class="kbd">L</span></button><button class="btn" id="ck-zero">Reset to 0</button>
      <select id="ck-digits" style="width:auto" title="Decimals on the race clock (scorer and graphics)">${[[0, '9'], [1, '9.8'], [2, '9.87'], [3, '9.876']].map(([n, l]) => `<option value="${n}" ${n === dg ? 'selected' : ''}>${l}</option>`).join('')}</select></div>${(() => { const g = (sm().clocks || {}).game || {}, l = g.laps || []; return `<div class="row small" style="justify-content:center;gap:12px;margin-top:6px;flex-wrap:wrap" id="ck-laps">${l.length ? l.map((ms, i) => `<span><span class="muted">LAP ${i + 1}</span> <b>${esc(CG.raceClock(ms - (i ? l[i - 1] : 0), dg))}</b> <span class="muted">(${esc(CG.raceClock(ms, dg))})</span></span>`).join('') + ' <button class="btn sm ghost" id="ck-lapundo" title="Remove the last lap">✕ last lap</button>' : '<span class="muted">Laps: press LAP (L) as the leader passes the line – Graphics control shows them on the race clock.</span>'}</div>`; })()}`;
    const liveHere = ((x.fields || []).find(f => f.area === field) || {}).live;
    const tabs = `<div class="ath-fields">${fields.map(f => { const lf = (x.fields.find(y => y.area === f) || {}).live; return `<button class="btn ${f === field ? 'on' : ''}" data-afield="${esc(f)}">${esc(f)}${lf ? ' <span class="ath-dot" title="Live athlete on the graphics PC">●</span>' : ''}</button>`; }).join('')}</div>`;
    const pick = `<div class="row" style="gap:10px;margin-top:10px;flex-wrap:wrap"><select id="ath-ev" style="min-width:280px;max-width:100%">${evs.map(e => `<option value="${esc(e.id)}" ${c && c.id === e.id ? 'selected' : ''}>${e.num ? '#' + esc(e.num) + ' · ' : ''}${esc(e.name)}${e.round ? ' · ' + esc(e.round) : ''}${e.time ? ' · ' + esc(e.time) : ''} (${e.results}/${e.entries})${e.complete ? ' ✓' : e.status === 'Currently live' ? ' ●' : ''}</option>`).join('') || '<option value="">No events at this field</option>'}</select>
      ${c ? (x.current && x.current.id === c.id ? '<span class="badge live" title="The event the graphics show">GRAPHICS EVENT</span>' : '<button class="btn sm" id="ath-gfx" title="Make this the event the graphics show (start lists, results, the race clock)">Use for graphics</button>') : ''}<span class="grow"></span>
      ${liveHere ? `<span class="small muted">Live on graphics PC: <b>${esc(liveHere.name)}</b> <button class="btn sm ghost" id="ath-unlive" title="Stop sending this athlete">✕</button></span>` : ''}</div>`;
    const top = `<div class="panel">${tabs}${pick}${field === 'Track' && c && c.kind !== 'field' ? clockRow : ''}</div>`;
    if (!c) return top + `<div class="panel" style="margin-top:12px"><p class="muted">${evs.length ? 'Choose an event.' : 'No events at this field yet. Add them to the match\'s Events on the website (each with its field of play), or on the Setup tab.'}</p></div>`;
    const title = `<h4>${c.num ? 'EVENT ' + esc(c.num) + ' · ' : ''}${esc(U.up(c.name))} ${c.round ? '· ' + esc(U.up(c.round)) : ''} ${c.wind ? '· WIND ' + esc(c.wind) : ''}</h4>`;
    const noteSel = r => `<select data-note>${NOTES.map(n => `<option ${n === r.note ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const isLive = r => liveHere && liveHere.entry === r.id && liveHere.eventId === c.id;
    const liveBtn = r => `<button class="btn sm ${isLive(r) ? 'go' : ''}" data-live="${esc(r.id)}" title="Load this athlete's data into the graphics PC for ${esc(field)}">${isLive(r) ? '● Live' : 'Live'}</button>`;
    if (c.kind !== 'field') {
      const rows = c.startlist.map(r => `<tr data-entry="${esc(r.id)}"><td class="n">${esc(r.lane)}</td><td class="muted">${esc(r.bib)}</td><td><b>${esc(r.tvName)}</b></td><td class="muted">${esc(r.team)}</td><td class="muted small">${esc(r.pb)}${r.sb ? ' / ' + esc(r.sb) : ''}</td>
        <td><input type="text" data-res style="width:100px" value="${esc(r.result)}" placeholder="10.23" inputmode="decimal">${r.reaction ? ` <span class="small muted" title="Reaction time">RT ${esc(r.reaction)}</span>` : ''}</td>
        <td>${noteSel(r)}</td><td class="n"><b>${esc(r.rank || '')}</b></td></tr>`).join('');
      return top + `<div class="panel" style="margin-top:12px">${title}
        <table class="t"><tr><th class="n">Lane</th><th>Bib</th><th>Athlete</th><th>Team</th><th>PB / SB</th><th>Final time</th><th>Note</th><th class="n">Pos</th></tr>${rows}</table>
        <p class="small muted">Type the final time (10.23 or 1:45.32) and press Enter for the next athlete.</p></div>`;
    }
    if (c.vertical) {
      const heights = (() => { const l = []; const lo = /pole/i.test(c.discipline || c.name) ? 100 : 60, hi = /pole/i.test(c.discipline || c.name) ? 650 : 260; for (let hh = lo; hh <= hi; hh++) l.push((hh / 100).toFixed(2)); return l; })();
      const chips = r => (r.attempts.length ? r.attempts : []).map(a => `<span class="att ${/X/i.test(a) ? 'x' : /O/i.test(a) ? 'ok' : 'p'}">${esc(String(a).toUpperCase())}</span>`).join('') || '<span class="muted small">–</span>';
      const rows = c.startlist.map(r => { const done = r.out || r.status || /[O-]/.test(r.atBar || '') || (r.atBar || '').length >= 3;
        return `<tr data-entry="${esc(r.id)}" class="${r.out || r.status ? 'out' : ''} ${isLive(r) ? 'hl' : ''}"><td class="n">${esc(r.lane)}</td><td><b>${esc(r.tvName)}</b></td><td class="muted">${esc(r.team)}</td><td class="fe-chips">${chips(r)}</td><td><b>${esc(r.result)}</b></td><td class="n"><b>${esc(r.rank || '')}</b></td><td>${noteSel(r)}</td>
        <td class="n" style="white-space:nowrap">${c.bar && !done ? `<button class="btn sm go" data-vmk="O">O</button><button class="btn sm danger" data-vmk="X">X</button><button class="btn sm" data-vmk="-">–</button>` : `<span class="small muted">${esc(r.atBar || '')}</span>`}<button class="btn sm ghost" data-undo="${esc(r.id)}" title="Remove the last try" ${r.attempts.length ? '' : 'disabled'}>↶</button>${liveBtn(r)}</td></tr>`; }).join('');
      return top + `<div class="panel" style="margin-top:12px">${title}<div class="row" style="gap:8px;margin-bottom:8px"><span class="small muted">Bar</span><select id="fe-bar" style="width:auto"><option value="">–</option>${heights.map(hh => `<option ${hh === c.bar ? 'selected' : ''}>${hh}</option>`).join('')}</select><button class="btn sm" data-raise="0.03">+3 cm</button><button class="btn sm" data-raise="0.05">+5 cm</button><button class="btn sm" data-raise="0.10">+10 cm</button></div>
        <table class="t"><tr><th class="n">Order</th><th>Athlete</th><th>Team</th><th>Tries</th><th>Best</th><th class="n">Pos</th><th>Note</th><th></th></tr>${rows}</table>
        <p class="small muted">O = cleared, X = failed, – = passed, at the bar height above. Three failures in a row and the athlete is out.</p></div>`;
    }
    const n = Math.max(1, Math.min(12, c.rounds || 6));
    const rows = c.startlist.map(r => `<tr data-entry="${esc(r.id)}" class="${r.out || r.status ? 'out' : ''} ${isLive(r) ? 'hl' : ''}"><td class="n">${esc(r.lane)}</td><td><b>${esc(r.tvName)}</b></td><td class="muted small">${esc(r.team)}</td>
      ${Array.from({ length: n }, (_, i) => `<td><input type="text" class="att-in ${/^X$/i.test(r.attempts[i] || '') ? 'x' : ''}" data-att="${i}" value="${esc(r.attempts[i] || '')}" inputmode="decimal" autocomplete="off" style="width:64px"></td>`).join('')}
      <td><b>${esc(r.result)}</b></td><td class="n"><b>${esc(r.rank || '')}</b></td><td>${noteSel(r)}</td><td>${liveBtn(r)}</td></tr>`).join('');
    return top + `<div class="panel" style="margin-top:12px">${title}
      <table class="t"><tr><th class="n">Order</th><th>Athlete</th><th>Team</th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>Best</th><th class="n">Pos</th><th>Note</th><th></th></tr>${rows}</table>
      <p class="small muted">Type each attempt: a mark (7.85), X for a foul, – for a pass. Enter goes to the next athlete in the same round.</p></div>`;
  }

  function wireAthletics(v) {
    const { field, c } = athPick(v);
    $$('[data-afield]').forEach(b => b.onclick = () => { CG.store.set('athField', b.dataset.afield); render(); });
    const sel = $('#ath-ev'); if (sel) sel.onchange = () => { CG.store.set('athEv:' + field, sel.value); render(); };
    const ck = $('#ck-toggle'); if (ck) ck.onclick = () => clock('toggle');
    const cd = $('#ck-digits'); if (cd) cd.onchange = () => CG.send('sport', 'athClock', { digits: +cd.value }).catch(e => CG.toast(e.message, 'err'));
    const cl = $('#ck-lap'); if (cl) cl.onclick = () => CG.send('sport', 'clock', { name: 'game', action: 'lap' }).catch(e => CG.toast(e.message, 'err'));
    const cu = $('#ck-lapundo'); if (cu) cu.onclick = () => CG.send('sport', 'clock', { name: 'game', action: 'lapUndo' }).catch(e => CG.toast(e.message, 'err'));
    const cz = $('#ck-zero'); if (cz) cz.onclick = () => CG.send('sport', 'clock', { name: 'game', action: 'reset', dir: 1, limitMs: 0, startMs: 0, stopAtLimit: false }).catch(() => { });
    const un = $('#ath-unlive'); if (un) un.onclick = () => commit(setup => { const l = Object.assign({}, setup.ath.live || {}); delete l[field]; setup.ath.live = l; });
    if (!c) return;
    const g = $('#ath-gfx'); if (g) g.onclick = () => commit(setup => { setup.ath.current = c.id; });
    $$('[data-live]').forEach(b => b.onclick = () => commit(setup => {
      const l = Object.assign({}, setup.ath.live || {}), was = l[field];
      if (was && was.eventId === c.id && was.entry === b.dataset.live) delete l[field]; else l[field] = { eventId: c.id, entry: b.dataset.live, at: Date.now() };
      setup.ath.live = l;
    }));
    const ev = setup => setup.ath.events.find(e => e.id === c.id);
    $$('tr[data-entry]').forEach(tr => {
      const id = tr.dataset.entry, note = $('[data-note]', tr), res = $('[data-res]', tr);
      if (res) {
        const save = () => addEvent({ type: 'result', eventId: c.id, entry: id, value: res.value.trim(), note: note.value });
        res.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); res.onchange = null; const rows = $$('tr[data-entry]'), i = rows.indexOf(tr); focusNext = rows[i + 1] ? `tr[data-entry="${CSS.escape(rows[i + 1].dataset.entry)}"] [data-res]` : ''; res.blur(); save(); };
        res.onchange = save;
        note.onchange = save;
      } else note.onchange = () => addEvent({ type: 'result', eventId: c.id, entry: id, value: '', note: note.value });
      $$('[data-att]', tr).forEach(inp => {
        const i = +inp.dataset.att;
        const save = () => {
          let value = inp.value.trim().toUpperCase().replace(',', '.');
          if (value === '—' || value === '–') value = '-';
          if (value && !/^(X|-|\d+(\.\d+)?)$/.test(value)) { CG.toast('A mark like 7.85, or X / –', 'err'); return; }
          if (value === ((c.rows.find(r => r.id === id) || {}).attempts || [])[i]) return;
          addEvent({ type: 'attempt_set', eventId: c.id, entry: id, index: i, value });
        };
        inp.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); inp.onchange = null; const rows = $$('tr[data-entry]'), k = rows.indexOf(tr); const nx = rows[k + 1] ? rows[k + 1].dataset.entry : rows[0] && i + 1 < 12 ? rows[0].dataset.entry : ''; focusNext = nx ? `tr[data-entry="${CSS.escape(nx)}"] [data-att="${rows[k + 1] ? i : i + 1}"]` : ''; inp.blur(); save(); };
        inp.onchange = save;
      });
      $$('[data-vmk]', tr).forEach(b => b.onclick = () => { if (!c.bar) { CG.toast('Choose the bar height first', 'err'); return; } addEvent({ type: 'attempt', eventId: c.id, entry: id, value: `${c.bar} ${b.dataset.vmk}` }); });
    });
    $$('[data-undo]').forEach(b => b.onclick = () => commit((setup, events) => {
      for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'attempt' && events[i].eventId === c.id && events[i].entry === b.dataset.undo) { events.splice(i, 1); return; }
      return false;
    }));
    const bar = $('#fe-bar'); if (bar) bar.onchange = () => commit(setup => { const e = ev(setup); if (e) { e.bar = bar.value; e.up = ''; } });
    $$('[data-raise]').forEach(b => b.onclick = () => commit(setup => { const e = ev(setup); if (!e) return false; const h0 = parseFloat(e.bar) || (/pole/i.test(c.discipline || c.name) ? 3.00 : 1.50); e.bar = (h0 + Number(b.dataset.raise)).toFixed(2); e.up = ''; }));
  }

  // ---------------------------------------------------------------- keyboard
  document.addEventListener('keydown', e => {
    if (page !== 'score' || document.querySelector('.modal-back')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); const u = $('#btn-undo'); if (u) u.click(); return; }
    if (e.target.matches('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const v = view(); if (!v) return;
    if (v.kind === 'athletics' && !document.getElementById('ck-toggle')) return;   // field pages: no race clock
    if (e.key === ' ' && (v.kind === 'timed' || v.kind === 'athletics')) { e.preventDefault(); clock('toggle'); }
    if ((e.key === 'l' || e.key === 'L') && v.kind === 'athletics' && document.getElementById('ck-lap')) { e.preventDefault(); CG.send('sport', 'clock', { name: 'game', action: 'lap' }).catch(er => CG.toast(er.message, 'err')); }
    if (v.kind === 'sets' && (e.key === 'q' || e.key === 'Q')) addEvent({ type: 'point', team: 'A', how: '' });
    if (v.kind === 'sets' && (e.key === 'p' || e.key === 'P')) addEvent({ type: 'point', team: 'B', how: '' });
  });

  // ---------------------------------------------------------------- SETUP
  function renderSetup(v) {
    const root = $('#setup-root');
    if (draftDirty && root.childElementCount) return; // keep the operator's edits
    if (root.contains(document.activeElement) && document.activeElement.matches('input,select,textarea')) return;
    draft = U.clone(hasEvent() ? sm().setup : Sports.newSetup('rugby'));
    if (draft.sport === 'athletics' && !draft.ath) draft.ath = { events: [], current: '' };
    buildSetup(root);
  }

  function buildSetup(root) {
    const d = draft, list = Sports.list(), sp = list.find(s => s.id === d.sport) || list[0];
    const kind = sp.kind;
    const opt = (k, def) => (d.options && d.options[k] !== undefined ? d.options[k] : def);
    root.innerHTML = `
      <div class="grid cols-2">
        <div class="panel"><h4>Event</h4>
          <div class="form-grid">
            <label class="f"><span>Sport</span><select id="s-sport">${list.map(s => `<option value="${s.id}" ${s.id === d.sport ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
            <label class="f"><span>Format</span><select id="s-variant">${sp.variants.map(x => `<option value="${x.id}" ${x.id === d.variant ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
            <label class="f"><span>Title / match</span><input type="text" data-k="title" value="${esc(d.title)}"></label>
            <label class="f"><span>Competition</span><input type="text" data-k="competition" value="${esc(d.competition)}"></label>
            <label class="f"><span>Venue</span><input type="text" data-k="venue" value="${esc(d.venue)}"></label>
            ${kind === 'sets' ? `<label class="f"><span>First to serve</span><select data-o="firstServer"><option value="A" ${opt('firstServer', 'A') === 'A' ? 'selected' : ''}>Team / player A</option><option value="B" ${opt('firstServer', 'A') === 'B' ? 'selected' : ''}>Team / player B</option></select></label>` : ''}
            ${d.sport === 'netball' ? `<label class="f"><span>First centre pass</span><select data-o="centreFirst"><option value="A" ${opt('centreFirst', 'A') === 'A' ? 'selected' : ''}>A</option><option value="B" ${opt('centreFirst', 'A') === 'B' ? 'selected' : ''}>B</option></select></label>` : ''}
            ${kind === 'timed' ? `<label class="f"><span>Clock</span><select data-o="clockDir"><option value="">Default</option><option value="up" ${opt('clockDir', '') === 'up' ? 'selected' : ''}>Counts up</option><option value="down" ${opt('clockDir', '') === 'down' ? 'selected' : ''}>Counts down</option></select></label>
              <label class="f"><span>Period length (min, blank = default)</span><input type="number" data-o="periodMin" data-num value="${esc(d.options && d.options.periodMin != null ? d.options.periodMin : '')}"></label>` : ''}
          </div>
          <div class="row" style="margin-top:12px"><button class="btn primary" id="s-save">Save setup</button><button class="btn ghost" id="s-discard">Discard edits</button><span class="grow"></span>
            <button class="btn danger" id="s-new">New match (clear score)</button></div>
          <p class="small muted">Saving keeps the score. Changing the sport or format starts a fresh score.</p>
        </div>
        <div><div class="panel"><h4>Commentators and officials</h4><div class="form-grid">
            <label class="f" style="grid-column:1/-1"><span>Commentators (one per line)</span><textarea id="s-comms" rows="3" placeholder="One per line">${esc((d.commentators || []).join('\n'))}</textarea></label>
            <div class="f" style="grid-column:1/-1"><span>Match officials</span>
              <div id="s-offs">${Sports.officialsOf(d).concat([{ role: '', name: '' }]).map(o => `<div class="row" style="flex-wrap:nowrap;margin-bottom:4px"><select data-orole style="max-width:240px">${roleOptions(d.sport, o.role)}</select><input type="text" data-oname value="${esc(o.name)}" placeholder="Name"></div>`).join('')}</div></div>
          </div><p class="small muted" style="margin:8px 0 0">Saved with "Save setup". They also come from the match in RFP Manager (Fixtures).</p></div>
        <div class="panel"><h4>Tips</h4><p class="small muted" style="margin:0">${tipsFor(d.sport)}</p></div></div>
      </div>
      ${kind === 'athletics' ? athSetupHtml(d) : `<div class="grid cols-2" style="margin-top:12px">${teamEditor('A')}${teamEditor('B')}</div>`}`;
    wireSetup(root);
  }

  function tipsFor(sport) {
    return ({
      rugby: 'Players: enter shirt numbers so scorers show as "#10 POLLARD". Yellow cards start a sin-bin timer that runs with the game clock (sevens: 2 min).',
      hockey: 'Green card = 2 min, yellow = 5 min suspension timers. Use "Next period" beyond the last quarter to start a shoot-out.',
      netball: 'Missed shots feed the shooting %. Centre pass alternates automatically after each goal and at each quarter.',
      basketball: 'Shot clock buttons reset to 24 / 14. Team fouls reset each quarter; the bonus shows from the 5th foul.',
      tennis: 'Q = point A, P = point B. Ace / double fault are only enabled for the server. Break, set and match points are flagged automatically.',
      padel: 'Q = point A, P = point B. Golden point is flagged at 40-40.',
      badminton: 'Rally scoring: the rally winner serves next. Intervals at 11 are flagged.',
      volleyball: 'Timeouts are counted per set. Change of courts is flagged in the deciding set.',
      baseball: 'Team A is the visiting team (bats first). Hits advance all runners by the same number of bases; fix runners with the base diamond.',
      athletics: 'Add events and entries below. Track results sort fastest first; field events use the best attempt.',
    })[sport] || '';
  }

  function teamEditor(k) {
    const t = draft.teams[k];
    return `<div class="panel" data-team="${k}"><h4>${k === 'A' ? 'Team / player A' : 'Team / player B'}${draft.sport === 'baseball' ? (k === 'A' ? ' (visitors)' : ' (home)') : ''}</h4>
      <div class="form-grid">
        <label class="f"><span>Name</span><input type="text" data-t="name" value="${esc(t.name)}"></label>
        <label class="f"><span>Short name</span><input type="text" data-t="short" value="${esc(t.short)}"></label>
        <label class="f"><span>Logo key</span><input type="text" data-t="logo" value="${esc(t.logo)}"></label>
        <label class="f"><span>Coach</span><input type="text" data-t="coach" value="${esc(t.coach)}"></label>
        <label class="f"><span>Colours</span><span class="row"><input type="color" data-t="color1" value="${esc(t.color1 || '#1f6feb')}"><input type="color" data-t="color2" value="${esc(t.color2 || '#ffffff')}"></span></label>
      </div><hr>
      <table class="t" data-players><tr><th>No.</th><th>Name</th><th>TV name</th><th>Position</th><th></th></tr>
        ${(t.players || []).map(p => playerRow(p)).join('')}</table>
      <div class="row" style="margin-top:8px"><button class="btn sm" data-addp>+ Player</button><button class="btn sm" data-bulk>Bulk paste…</button></div></div>`;
  }
  const playerRow = p => `<tr data-pid="${esc(p.id || '')}"><td><input type="text" data-p="number" value="${esc(p.number == null ? '' : p.number)}" style="width:56px"></td>
    <td><input type="text" data-p="name" value="${esc(p.name || '')}"></td><td><input type="text" data-p="tvName" value="${esc(p.tvName || '')}" placeholder="auto"></td>
    <td><input type="text" data-p="position" value="${esc(p.position || '')}"></td><td><button class="btn sm ghost" data-delp>✕</button></td></tr>`;

  // ---- athletics setup: events are built from dropdowns (gender, age group, discipline, round, heat)
  const A = window.Athletics;
  const sel = (attr, list, cur, blank) => `<select ${attr}>${blank !== undefined ? `<option value="">${esc(blank)}</option>` : ''}${list.map(x => { const v = typeof x === 'string' ? x : x.value, l = typeof x === 'string' ? x : x.label; return `<option value="${esc(v)}" ${String(v) === String(cur == null ? '' : cur) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}${cur && !list.some(x => String(typeof x === 'string' ? x : x.value) === String(cur)) ? `<option selected>${esc(cur)}</option>` : ''}</select>`;
  const discSelect = (attr, cur) => `<select ${attr}><option value="">Choose…</option>${A.groups().map(g => `<optgroup label="${esc(g.group)}">${g.list.map(x => `<option ${x.name === cur ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>`;
  function roleOptions(sport, cur) {
    const list = [...new Set([...Sports.officialRoles(sport), ...(sport === 'athletics' ? A.ROLES : ['Referee', 'Assistant referee', 'Umpire', 'Judge', 'Timekeeper', 'Scorer', 'Commissioner', 'Match commissioner', 'Technical official'])])];
    return `<option value="">Role…</option>` + list.concat(cur && !list.includes(cur) ? [cur] : []).map(r => `<option ${r === cur ? 'selected' : ''}>${esc(r)}</option>`).join('');
  }
  // an event's name and type follow from its dropdowns
  function athFix(e) {
    if (e.discipline) {
      const dd = A.byName(e.discipline);
      e.name = A.eventName(e);
      if (dd) e.kind = dd.kind;
      if (dd && !dd.wind) e.wind = '';
    }
    if (e.roundType !== undefined) e.round = A.roundLabel(e.roundType, e.heat);
    return e;
  }
  // events from older setups or a timing system: fill the dropdowns from the name
  function athUpgrade(e) {
    if (e.discipline !== undefined) return e;
    const p = A.parseEvent(`${e.name || ''} ${e.round || ''}`);
    Object.assign(e, { discipline: p.discipline, gender: p.gender, age: p.age || 'Open', roundType: p.round || (e.round ? '' : ''), heat: p.heat || '' });
    if (!p.discipline) { e.discipline = ''; }
    if (!p.round && e.round) { delete e.roundType; }
    return athFix(e);
  }
  function athKnown(d) {
    const people = new Map(), teams = new Set(), bibs = new Set();
    for (const e of d.ath.events) for (const en of e.entries || []) {
      if (en.name && !people.has(en.name)) people.set(en.name, en);
      if (en.team) teams.add(en.team);
      if (en.bib) bibs.add(en.bib);
    }
    ['A', 'B'].forEach(k => { const t = d.teams && d.teams[k]; if (t && t.name && !/^(HOME|AWAY)$/.test(t.name)) teams.add(t.name); });
    return { people, teams: [...teams].sort(), bibs: [...bibs] };
  }
  function athSetupHtml(d) {
    d.ath.events.forEach(athUpgrade);
    if (d.ath.events.length && d.ath.events.every(e => !e.num)) d.ath.events.forEach((e, i) => { e.num = String(i + 1); });   // older meets: number them in order
    const evs = d.ath.events;
    if (!athEdit || !evs.find(e => e.id === athEdit)) athEdit = evs.length ? evs[0].id : null;
    const e = evs.find(x => x.id === athEdit);
    const known = athKnown(d);
    const dd = e && A.byName(e.discipline);
    const field = e && e.kind === 'field';
    const numbered = e && A.NUMBERED.includes(e.roundType);
    return `<datalist id="a-people">${[...known.people.keys()].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="a-teams">${known.teams.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="a-bibs">${known.bibs.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="grid cols-2" style="margin-top:12px">
      <div class="panel" data-nofold><h4>Events <span class="sp"></span><button class="btn sm" id="a-many">+ Several events</button><button class="btn sm" id="a-add">+ Event</button></h4>
        <table class="t"><tr><th>No.</th><th>Event</th><th>Gender</th><th>Age group</th><th>Round</th><th>Type</th><th>Entries</th><th></th></tr>${evs.map(x => `<tr class="click ${x.id === athEdit ? 'sel' : ''}" data-aev="${esc(x.id)}"><td class="muted">${esc(x.num || '')}</td><td><b>${esc(x.name)}</b></td><td class="muted">${esc(x.gender || '')}</td><td>${esc(x.age || 'Open')}</td><td class="muted">${esc(x.round || '')}</td><td class="muted">${x.kind === 'field' ? 'Field' : 'Track'}</td><td>${x.entries.length}</td><td class="n">${d.ath.current === x.id ? '<span class="badge live">CURRENT</span>' : ''}${x.timing ? ' <span class="badge" title="From the timing system">⏱</span>' : ''}</td></tr>`).join('') || '<tr><td class="muted" colspan="8">No events yet. Add them here, or let the timing system bring its start lists (Timing tab).</td></tr>'}</table></div>
      <div class="panel" data-nofold>${e ? `<h4>Edit event<span class="sp"></span><button class="btn sm" id="a-dup">Copy as next heat</button><button class="btn sm" id="a-cur">Make current</button><button class="btn sm ghost" id="a-del">Delete event</button></h4>
        <div class="form-grid">
          <label class="f"><span>Event no.</span>${sel('data-ae="num"', Array.from({ length: 300 }, (_, i) => String(i + 1)), e.num, '–')}</label>
          <label class="f"><span>Gender</span>${sel('data-ae="gender"', A.GENDERS, e.gender, 'Choose…')}</label>
          <label class="f"><span>Age group</span>${sel('data-ae="age"', A.AGES, e.age || 'Open')}</label>
          <label class="f"><span>Discipline</span>${discSelect('data-ae="discipline"', e.discipline)}</label>
          <label class="f"><span>Round</span>${sel('data-ae="roundType"', A.ROUNDS, e.roundType !== undefined ? e.roundType : e.round, 'None')}</label>
          ${numbered ? `<label class="f"><span>${e.roundType === 'Qualification' ? 'Group' : e.roundType === 'Race' ? 'Race' : 'Number'}</span>${sel('data-ae="heat"', A.HEATS.map(n => ({ value: n, label: e.roundType === 'Qualification' ? String.fromCharCode(64 + Number(n)) : n })), e.heat, '–')}</label>` : ''}
          ${!e.discipline ? `<label class="f"><span>Name (no discipline chosen)</span><input type="text" data-ae="name" value="${esc(e.name || '')}"></label><label class="f"><span>Type</span>${sel('data-ae="kind"', [{ value: 'track', label: 'Track (time)' }, { value: 'field', label: 'Field (distance / height)' }], e.kind || 'track')}</label>` : ''}
          ${!e.discipline || (dd && dd.wind) ? `<label class="f"><span>Wind (m/s)</span>${sel('data-ae="wind"', windList(), e.wind, '–')}</label>` : ''}
        </div>
        <p class="small muted" style="margin:6px 0 0">Shows as <b>${esc(e.name || '…')}</b>${e.round ? ' · ' + esc(e.round) : ''}${dd ? ` · ${dd.kind === 'field' ? 'field event, best mark counts' : 'track event, fastest time first'}` : ''}</p><hr>
        <table class="t" id="a-entries"><tr><th>${field ? 'Order' : 'Lane'}</th><th>Bib</th><th>Name</th><th>Team</th><th>PB</th><th>SB</th><th></th></tr>
          ${e.entries.map(en => `<tr data-eid="${esc(en.id)}"><td>${sel('data-en="lane"', field ? A.HEATS : A.LANES, en.lane, '–')}</td>
            <td><input type="text" data-en="bib" list="a-bibs" value="${esc(en.bib == null ? '' : en.bib)}" style="width:70px"></td>
            <td><input type="text" data-en="name" list="a-people" value="${esc(en.name || '')}" placeholder="Pick or type a name"></td>
            <td><input type="text" data-en="team" list="a-teams" value="${esc(en.team || '')}" style="width:120px" placeholder="Pick or type"></td>
            <td><input type="text" data-en="pb" value="${esc(en.pb || '')}" style="width:70px"></td><td><input type="text" data-en="sb" value="${esc(en.sb || '')}" style="width:70px"></td>
            <td><button class="btn sm ghost" data-dele>✕</button></td></tr>`).join('')}</table>
        <div class="row" style="margin-top:8px"><button class="btn sm" id="a-adde">+ Entry</button><button class="btn sm" id="a-fill">Fill lanes</button><button class="btn sm" id="a-bulk">Bulk paste…</button></div>` : '<p class="muted">Add an event to start.</p>'}</div></div>`;
  }
  function windList() { const l = []; for (let w = -50; w <= 50; w++) { const v = w / 10; l.push((v > 0 ? '+' : v === 0 ? '±' : '') + v.toFixed(1)); } return l.concat(['NWI']); }
  const nextNum = () => String(Math.max(0, ...draft.ath.events.map(e => parseInt(e.num, 10) || 0)) + 1);
  function newAthEvent(o) {
    return athFix(Object.assign({ id: U.id(), num: nextNum(), name: '', gender: '', age: 'Open', discipline: '', roundType: 'Final', heat: '', round: '', kind: 'track', wind: '', entries: [] }, o || {}));
  }

  // Saving the setup. quiet: leaving the Setup tab with changes saves them by itself (unless the sport or format changed,
  // which clears the score: that one is only done with "Save setup").
  async function saveSetup(quiet) {
    const root = $('#setup-root');
    if (!draft) return true;
    if (!canScoreHere()) { CG.toast(VIEW_ONLY, 'err'); return false; }
    collectDraft(root);
    const cur = sm() && sm().setup;
    const reset = !cur || !cur.sport || cur.sport !== draft.sport || cur.variant !== draft.variant;
    if (reset && sm() && (sm().events || []).length) {
      if (quiet) return false;
      const ok = await CG.modal('Change sport / format', '<p>Changing the sport or format clears the current score and timeline. Continue?</p>', { ok: 'Change and clear', danger: true });
      if (!ok) return false;
    }
    const d = U.clone(draft);
    // what graphics control or the timing system changed meanwhile (current event, automatic changes, clock) is kept
    const v = await commit((setup, events) => {
      const keep = quiet && setup.ath ? { current: setup.ath.current, auto: setup.ath.auto, clockDigits: setup.ath.clockDigits } : null;
      Object.keys(setup).forEach(k => delete setup[k]); Object.assign(setup, d);
      if (keep && setup.ath) Object.assign(setup.ath, Object.fromEntries(Object.entries(keep).filter(([, x]) => x !== undefined)));
      if (reset) events.length = 0;
    });
    if (v) {
      draftDirty = false; CG.toast('Setup saved', 'ok'); markDirty();
      if (reset) { resetClockFor(v, 'game'); if (v.clock.shot) resetClockFor(v, 'shot'); }
      if (!quiet && CG.state.mode !== 'sport') CG.toast('Tip: press MAKE LIVE EVENT so the graphics use this sport', '');
    }
    return !!v;
  }
  // "Save setup •" while there are changes that are not saved
  function markDirty() {
    const b = $('#s-save'); if (!b) return;
    b.textContent = draftDirty ? 'Save setup •' : 'Save setup';
    b.title = draftDirty ? 'There are changes that are not saved yet' : '';
  }
  // scoring is done in the RFP Manager app (production PC, or the Android app), not in a web browser
  const VIEW_ONLY = 'View only: scoring and setup are saved from the RFP Manager app (on the production PC or the Android app), not from a web browser.';
  const canScoreHere = () => !CG.rfp || CG.rfp.canScore !== false;
  function viewOnlyBanner() {
    let b = document.getElementById('view-only-banner');
    if (canScoreHere()) { if (b) b.remove(); return; }
    if (b) return;
    b = h(`<div id="view-only-banner" class="banner warn" style="margin:12px 12px 0;padding:10px 14px;border-radius:8px;background:#5a4300;color:#ffe08a;font-weight:600"></div>`);
    b.textContent = VIEW_ONLY + ' Open this match in RFP Manager on the production PC to make changes.';
    const main = document.querySelector('main'); main.parentNode.insertBefore(b, main);
  }
  CG.on('rfp', viewOnlyBanner);

  function collectDraft(root) {
    $$('[data-k]', root).forEach(i => { draft[i.dataset.k] = i.value; });
    const cm = $('#s-comms', root); if (cm) draft.commentators = cm.value.split('\n').map(x => x.trim()).filter(Boolean);
    const ob = $('#s-offs', root); if (ob) draft.officials = $$('.row', ob).map(r => ({ role: r.querySelector('[data-orole]').value.trim(), name: r.querySelector('[data-oname]').value.trim() })).filter(o => o.role || o.name);
    draft.options = draft.options || {};
    $$('[data-o]', root).forEach(i => {
      const k = i.dataset.o;
      if (i.value === '') delete draft.options[k];
      else draft.options[k] = i.hasAttribute('data-num') ? +i.value : i.value;
    });
    $$('[data-team]', root).forEach(box => {
      const k = box.dataset.team, t = draft.teams[k];
      $$('[data-t]', box).forEach(i => { t[i.dataset.t] = i.value; });
      t.players = $$('tr[data-pid]', box).map(tr => {
        const g = f => $(`[data-p="${f}"]`, tr).value.trim();
        return { id: tr.dataset.pid || U.id(), number: g('number'), name: g('name'), tvName: g('tvName'), position: g('position') };
      }).filter(p => p.name);
    });
    if (draft.sport === 'athletics' && athEdit) {
      const e = draft.ath.events.find(x => x.id === athEdit);
      if (e) {
        $$('[data-ae]', root).forEach(i => { e[i.dataset.ae] = i.value; });
        if (!A.NUMBERED.includes(e.roundType)) e.heat = '';
        athFix(e);
        e.entries = $$('tr[data-eid]', root).map(tr => {
          const en = { id: tr.dataset.eid || U.id() };
          $$('[data-en]', tr).forEach(i => { en[i.dataset.en] = i.value.trim(); });
          return en;
        }).filter(en => en.name);
      }
    }
  }

  function wireSetup(root) {
    const dirty = () => { draftDirty = true; markDirty(); };
    root.addEventListener('input', dirty);
    root.addEventListener('change', dirty);
    markDirty();
    $('#s-sport').onchange = e => {
      collectDraft(root);
      const keepTeams = draft.teams;
      draft = Object.assign(Sports.newSetup(e.target.value), { title: draft.title, competition: draft.competition, venue: draft.venue, commentators: draft.commentators || [], officials: (draft.officials || []).some(o => o.name) ? draft.officials : undefined, teams: keepTeams });
      if (draft.sport === 'athletics' && !draft.ath) draft.ath = { events: [], current: '' };
      draftDirty = true; buildSetup(root);
    };
    $('#s-variant').onchange = e => { collectDraft(root); draft.variant = e.target.value; draftDirty = true; };
    $('#s-discard').onclick = () => { draftDirty = false; renderSetup(view()); };
    $('#s-save').onclick = () => saveSetup(false);
    $('#s-new').onclick = async () => {
      const ok = await CG.modal('New match', '<p>Clear the score and timeline and keep the setup (teams, players, format)?</p>', { ok: 'Clear score', danger: true });
      if (!ok) return;
      const v = await commit((setup, events) => { events.length = 0; });
      if (v) { resetClockFor(v, 'game'); if (v.clock.shot) resetClockFor(v, 'shot'); CG.toast('New match started', 'ok'); }
    };
    $$('[data-team]', root).forEach(box => {
      const tbl = $('[data-players]', box);
      $('[data-addp]', box).onclick = () => { tbl.appendChild(h(`<table>${playerRow({})}</table>`).querySelector('tr')); dirty(); wireRows(); };
      $('[data-bulk]', box).onclick = async () => {
        const r = await CG.modal('Bulk paste players', `<p class="small muted">One per line: <span class="mono">number | Full Name | TV NAME | position</span>, or just <span class="mono">7 Full Name</span>. Replaces the list.</p><textarea name="text" rows="14"></textarea>`, { ok: 'Use list' });
        if (!r) return;
        $$('tr[data-pid]', tbl).forEach(tr => tr.remove());
        r.text.split('\n').map(x => x.trim()).filter(Boolean).forEach(line => {
          let parts = line.split('|').map(x => x.trim());
          if (parts.length === 1) { const m = line.match(/^(\d+)[\s.)-]+(.+)$/); parts = m ? [m[1], m[2]] : ['', line]; }
          tbl.appendChild(h(`<table>${playerRow({ number: parts[0], name: parts[1] || '', tvName: parts[2] || '', position: parts[3] || '' })}</table>`).querySelector('tr'));
        });
        dirty(); wireRows();
      };
    });
    const wireRows = () => $$('[data-delp]', root).forEach(b => b.onclick = () => { b.closest('tr').remove(); dirty(); });
    wireRows();
    // athletics
    const aAdd = $('#a-add');
    const cur0 = () => draft.ath.events.find(x => x.id === athEdit);
    if (aAdd) aAdd.onclick = () => { collectDraft(root); const p = cur0(); const e = newAthEvent(p ? { gender: p.gender, age: p.age } : {}); draft.ath.events.push(e); athEdit = e.id; if (!draft.ath.current) draft.ath.current = e.id; dirty(); buildSetup(root); };
    // a field that changes the event (discipline, round, …): rebuild so the name, the heat and the wind follow
    $$('[data-ae]', root).forEach(i => { i.onchange = () => { collectDraft(root); dirty(); buildSetup(root); }; });
    // a known athlete: bib and team come with the name
    $$('tr[data-eid] [data-en="name"]', root).forEach(i => i.onchange = () => {
      const p = athKnown(draft).people.get(i.value.trim()), tr = i.closest('tr');
      if (!p) return;
      ['bib', 'team', 'pb', 'sb'].forEach(k => { const f = $(`[data-en="${k}"]`, tr); if (f && !f.value && p[k]) f.value = p[k]; });
      dirty();
    });
    const aDup = $('#a-dup'); if (aDup) aDup.onclick = () => {
      collectDraft(root);
      const p = cur0(); if (!p) return;
      const roundType = A.NUMBERED.includes(p.roundType) ? p.roundType : 'Heat';
      const heat = String((Number(p.heat) || (A.NUMBERED.includes(p.roundType) ? 1 : 0)) + 1);
      if (!A.NUMBERED.includes(p.roundType)) { p.roundType = 'Heat'; p.heat = '1'; athFix(p); }
      const e = newAthEvent({ num: p.num, gender: p.gender, age: p.age, discipline: p.discipline, kind: p.kind, roundType, heat });
      draft.ath.events.splice(draft.ath.events.indexOf(p) + 1, 0, e); athEdit = e.id; dirty(); buildSetup(root);
    };
    const aMany = $('#a-many'); if (aMany) aMany.onclick = async () => {
      collectDraft(root);
      let form = null;
      const chk = (name, list, on) => `<div class="row" style="flex-wrap:wrap;gap:4px 14px">${list.map(x => `<label class="row" style="gap:4px"><input type="checkbox" name="${name}" value="${esc(x)}" ${on.includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}</div>`;
      const r = await CG.modal('Add several events', `<div class="form-grid">
          <label class="f"><span>Discipline</span>${discSelect('name="discipline"', '')}</label>
          <label class="f"><span>Round</span>${sel('name="roundType"', A.ROUNDS, 'Final')}</label>
          <label class="f"><span>How many (heats, groups, races)</span>${sel('name="count"', A.HEATS, '1')}</label></div>
        <p class="small muted" style="margin:10px 0 4px">Gender</p>${chk('gender', A.GENDERS, ['Men', 'Women'])}
        <p class="small muted" style="margin:10px 0 4px">Age groups</p>${chk('age', A.AGES, ['Open'])}
        <p class="small muted" style="margin:10px 0 0">One event is made for every gender and age group ticked (and every heat).</p>`, { ok: 'Add events', onOpen: f => { form = f; } });
      if (!r || !r.discipline) return;
      const pick = n => $$(`input[name="${n}"]`, form).filter(c => c.checked).map(c => c.value);
      const genders = pick('gender').length ? pick('gender') : [''], ages = pick('age').length ? pick('age') : ['Open'];
      const n = A.NUMBERED.includes(r.roundType) ? Number(r.count) || 1 : 1;
      let first = null;
      for (const g of genders) for (const a of ages) for (let i = 1; i <= n; i++) {
        const e = newAthEvent({ gender: g, age: a, discipline: r.discipline, roundType: r.roundType, heat: A.NUMBERED.includes(r.roundType) && n > 1 ? String(i) : '' });
        draft.ath.events.push(e); if (!first) first = e;
      }
      if (first) { athEdit = first.id; if (!draft.ath.current) draft.ath.current = first.id; }
      dirty(); buildSetup(root);
    };
    const aFill = $('#a-fill'); if (aFill) aFill.onclick = () => {
      collectDraft(root);
      const e = cur0(); if (!e) return;
      const free = (e.kind === 'field' ? A.HEATS : A.LANES).filter(l => !e.entries.some(x => x.lane === l));
      e.entries.forEach(x => { if (!x.lane && free.length) x.lane = free.shift(); });
      dirty(); buildSetup(root);
    };
    $$('[data-aev]', root).forEach(tr => tr.onclick = () => { collectDraft(root); athEdit = tr.dataset.aev; buildSetup(root); });
    const aCur = $('#a-cur'); if (aCur) aCur.onclick = () => { collectDraft(root); draft.ath.current = athEdit; dirty(); buildSetup(root); };
    const aDel = $('#a-del'); if (aDel) aDel.onclick = () => { draft.ath.events = draft.ath.events.filter(e => e.id !== athEdit); if (draft.ath.current === athEdit) draft.ath.current = draft.ath.events[0] ? draft.ath.events[0].id : ''; athEdit = null; dirty(); buildSetup(root); };
    const aAddE = $('#a-adde'); if (aAddE) aAddE.onclick = () => {
      collectDraft(root);
      const e = draft.ath.events.find(x => x.id === athEdit);
      const free = (e.kind === 'field' ? A.HEATS : A.LANES).find(l => !e.entries.some(x => x.lane === l)) || '';
      e.entries.push({ id: U.id(), lane: free, bib: '', name: '', team: '', pb: '', sb: '', _new: true });
      dirty(); buildSetup(root);
      const last = $$('tr[data-eid] [data-en="name"]', root).pop(); if (last) last.focus();
    };
    $$('[data-dele]', root).forEach(b => b.onclick = () => { b.closest('tr').remove(); dirty(); });
    const aBulk = $('#a-bulk'); if (aBulk) aBulk.onclick = async () => {
      const r = await CG.modal('Bulk paste entries', `<p class="small muted">One per line: <span class="mono">lane | Name | Team | PB | SB | bib</span>. Replaces the entries of this event.</p><textarea name="text" rows="12"></textarea>`, { ok: 'Use list' });
      if (!r) return;
      collectDraft(root);
      const e = draft.ath.events.find(x => x.id === athEdit);
      e.entries = r.text.split('\n').map(x => x.trim()).filter(Boolean).map(line => {
        const p = line.split('|').map(x => x.trim());
        return { id: U.id(), lane: p[0] || '', name: p[1] || '', team: p[2] || '', pb: p[3] || '', sb: p[4] || '', bib: p[5] || '' };
      });
      dirty(); buildSetup(root);
    };
  }

  // ---------------------------------------------------------------- TIMELINE / STATS
  // black or white text, whichever reads on the team colour
  const ink = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return '#fff'; const n = parseInt(m[1], 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? '#111' : '#fff'; };
  function renderTimeline(v) {
    const evs = (sm() && sm().events) || [];
    const byId = {};
    if (v) v.timeline.forEach(e => { byId[e.id] = e; });
    const timed = v && v.kind === 'timed';
    $('#tl').className = 't hist';
    $('#tl').innerHTML = `<tr><th>#</th><th>Time</th><th>Team</th><th>Event</th><th></th></tr>` + evs.slice().reverse().map((e, i) => {
      const t = byId[e.id];
      const desc = e.type === 'moment' ? 'MOMENT' : t ? t.text : [e.type, e.key || e.how || e.kind || '', e.value || ''].filter(Boolean).join(' ').toUpperCase();
      const team = e.team && v ? v.teams[e.team] : null;
      const when = (e.type === 'status' || e.type === 'moment') && e.t ? new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : e.ct || (t && t.ct) || '';
      const editable = timed && ['score', 'miss', 'stat', 'card', 'foul', 'sub', 'shootout'].includes(e.type);
      return `<tr><td class="muted">${evs.length - i}</td><td class="mono">${esc(when)}</td><td>${team ? `<span class="badge" style="background:${esc(team.color1)};color:${ink(team.color1)}">${esc(team.short)}</span>` : ''}</td><td>${esc(desc)}</td>
        <td class="n" style="white-space:nowrap"><button class="btn sm ghost tag ${e.moment ? 'on' : ''}" data-tag="${esc(e.id)}" title="Mark as a moment for highlights">⚑</button>${editable ? `<button class="btn sm ghost" data-edit="${esc(e.id)}" title="Change the team, player or time">✎</button>` : ''}<button class="btn sm ghost" data-del="${esc(e.id)}" title="Delete">✕</button></td></tr>`;
    }).join('');
    $$('[data-del]', $('#tl')).forEach(b => b.onclick = async () => {
      const ok = await CG.modal('Delete event', '<p>Delete this event? Everything after it is recalculated.</p>', { ok: 'Delete', danger: true });
      if (ok) removeEvent(b.dataset.del);
    });
    $$('[data-tag]', $('#tl')).forEach(b => b.onclick = () => commit((setup, events) => { const e = events.find(x => x.id === b.dataset.tag); if (!e) return false; e.moment = !e.moment; }));
    $$('[data-edit]', $('#tl')).forEach(b => b.onclick = () => editEvent(b.dataset.edit));
    const add = $('#btn-addev'); if (add) { add.hidden = !timed; add.onclick = () => editEvent(''); }
  }
  // Add an event afterwards, or change the team / player / time of one already logged.
  async function editEvent(id) {
    const v = view(); if (!v || v.kind !== 'timed') return;
    const cur = id ? (sm().events || []).find(e => e.id === id) : null;
    const rows = tapRows(v).concat(Sports.actions(v.sport, v.variant, v.options).filter(a => a.group === 'stats').map(a => ({ kind: 'stat', key: a.key, label: a.label, a })));
    const curKey = cur ? (cur.type === 'card' ? 'card:' + cur.key : cur.type === 'shootout' ? 'so:' + (cur.scored ? 1 : 0) : cur.type === 'sub' ? 'sub:sub' : cur.type === 'foul' ? 'foul:foul' : cur.type + ':' + cur.key) : '';
    const players = k => v.players.filter(p => p.team === k);
    const popts = sel => ['A', 'B'].map(k => `<optgroup label="${esc(v.teams[k].name)}">${players(k).map(p => `<option value="${esc(p.id)}" ${sel === p.id ? 'selected' : ''}>${esc(p.number)} ${esc(p.tvName)}</option>`).join('')}</optgroup>`).join('');
    const r = await CG.modal(id ? 'Change event' : 'Add event', `
      <label class="f"><span>Event</span><select name="what">${rows.map(x => `<option value="${esc(rowKey(x))}" ${rowKey(x) === curKey ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
      <label class="f"><span>Team</span><select name="team"><option value="A" ${cur && cur.team === 'B' ? '' : 'selected'}>${esc(v.teams.A.name)}</option><option value="B" ${cur && cur.team === 'B' ? 'selected' : ''}>${esc(v.teams.B.name)}</option></select></label>
      <label class="f"><span>${cur && cur.type === 'sub' ? 'Player ON' : 'Player'}</span><select name="player"><option value="">– team only –</option>${popts(cur ? (cur.type === 'sub' ? cur.on : cur.player) : '')}</select></label>
      ${cur && cur.type === 'sub' ? `<label class="f"><span>Player OFF</span><select name="off"><option value="">–</option>${popts(cur.off)}</select></label>` : ''}
      <label class="f"><span>Time</span><input name="ct" value="${esc(cur ? cur.ct || '' : stamp().ct || '')}" placeholder="23'"></label>`, { ok: id ? 'Save' : 'Add' });
    if (!r) return;
    const [kind, key] = r.what.split(':'), row = rows.find(x => rowKey(x) === r.what);
    const ev = kind === 'card' ? { type: 'card', key } : kind === 'so' ? { type: 'shootout', scored: key === '1' } : kind === 'sub' ? { type: 'sub', on: r.player, off: r.off || '' }
      : kind === 'foul' || kind === 'timeout' ? { type: kind } : { type: row && row.a && row.a.type ? row.a.type : 'score', key };
    Object.assign(ev, { team: r.team, ct: r.ct || '' }, ev.type === 'sub' ? {} : { player: r.player || '' });
    if (id) commit((setup, events) => { const i = events.findIndex(e => e.id === id); if (i < 0) return false; const keep = { id, t: events[i].t, gt: events[i].gt, period: events[i].period, moment: events[i].moment }; events[i] = Object.assign(keep, ev); });
    else addEvent(Object.assign(ev, { ct: r.ct || stamp().ct || '' }));
  }
  $('#btn-note').onclick = () => { if (view()) addNote(); };

  // Every counted statistic per player, in the order the sport defines them.
  function playerColumns(v) {
    if (v.kind !== 'timed') return [];
    const cols = [{ key: 'points', label: 'PTS' }], seen = new Set(['points']);
    Sports.actions(v.sport, v.variant, v.options).filter(a => a.player).forEach(a => {
      const key = a.stat || a.key;
      if (seen.has(key)) return; seen.add(key);
      cols.push({ key, label: a.abbr || U.up(a.label).replace(/[^A-Z0-9 ]/g, '').split(' ').map(w => w.slice(0, 3)).join(' ').slice(0, 7), title: a.label });
    });
    Sports.cards(v.sport).forEach(c => cols.push({ key: c.key + '_cards', label: U.up(c.key).slice(0, 3), title: c.label }));
    return cols.filter(c => v.players.some(p => p.stats && p.stats[c.key]));
  }
  function statsCsv(v) {
    const q = x => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`;
    const cols = playerColumns(v);
    const lines = [['TEAM STATISTICS'], ['Stat', v.teams.A.name, v.teams.B.name], ...v.teamStats.map(s => [s.label, s.a, s.b]), [],
      ['PLAYER STATISTICS'], ['Team', 'No.', 'Player', 'Position', ...cols.map(c => c.title || c.label), 'Summary'],
      ...v.players.map(p => [p.team ? v.teams[p.team].name : p.teamName || '', p.number, p.name, p.position || '', ...cols.map(c => (p.stats && p.stats[c.key]) || 0), p.statsText || '']), [],
      ['TIMELINE'], ['Time', 'Team', 'Event'], ...v.timeline.map(e => [e.ct || '', e.team ? v.teams[e.team].name : '', e.text])];
    return '\ufeff' + lines.map(r => r.map(q).join(',')).join('\r\n');
  }
  function renderStats(v) {
    if (!v) { $('#tstats').innerHTML = ''; $('#pstats').innerHTML = ''; return; }
    $('#tstats').innerHTML = `<tr><th>Stat</th><th class="n">${CG.badge(v.teams.A, 26)} ${esc(v.teams.A.short)}</th><th class="n">${CG.badge(v.teams.B, 26)} ${esc(v.teams.B.short)}</th></tr>` +
      v.teamStats.map(s => `<tr><td>${esc(s.label)}</td><td class="n"><b>${esc(s.a)}</b></td><td class="n"><b>${esc(s.b)}</b></td></tr>`).join('');
    const cols = playerColumns(v);
    $('#pstats').innerHTML = `<tr><th>No.</th><th>Player</th><th>Team</th>${cols.map(c => `<th class="n" title="${esc(c.title || '')}">${esc(c.label)}</th>`).join('')}${cols.length ? '' : '<th>Stats</th>'}</tr>` +
      v.players.map(p => `<tr><td class="muted">${esc(p.number)}</td><td><b>${esc(p.tvName)}</b></td><td class="muted">${p.team ? CG.badge(v.teams[p.team], 16) + ' ' : ''}${esc(p.team ? v.teams[p.team].short : p.teamName || '')}</td>
        ${cols.length ? cols.map(c => `<td class="n">${(p.stats && p.stats[c.key]) || ''}</td>`).join('') : `<td>${esc(p.statsText || '')}${p.result ? ' · ' + esc(p.result) : ''}</td>`}</tr>`).join('');
    const ex = $('#stats-export');
    if (ex) ex.onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([statsCsv(v)], { type: 'text/csv' }));
      a.download = `${v.teams.A.short}-v-${v.teams.B.short}-stats.csv`.replace(/[^\w.-]+/g, '_');
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  render();
  CG.connect('sport');
})();
