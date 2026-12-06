/* RFP Manager – cricket scorer: the field and where the ball went (1.11.7).
   Two modes on one drawing of the ground (shared/cricketfield.js):
   - Where the ball went: tap the ground, then press the runs – the shot goes with the ball. "On the last ball" puts it on
     the ball already scored instead.
   - Set the field: pick a standard field, drag fielders, tap the grass to add one, double-tap one to take it off. Every
     change goes to the graphics straight away, and the bowler's field comes back when he bowls again.
   A field is stored for a right-hander; while a left-hander is on strike it is drawn (and dragged) the other way round. */
(function () {
  'use strict';
  const F = window.CricketField;
  if (!F || !document.getElementById('field-box')) return;
  const { $, $$, esc } = CG;
  const box = $('#field-box'), SY = F.STRIKER_Y;
  let mode = CG.store.get('fieldMode', 'shot');
  let pending = null;            // { x, y } tapped, not yet on a ball
  let draft = null;              // the field being dragged: [{ k, x, y }] in drawing coordinates (mirrored for a left-hander)
  let drag = null;               // { i, moved }
  let lastTap = { i: -1, t: 0 };

  const st = () => CG.state;
  const cur = () => CG.currentInnings();
  const raw = () => { const s = st(); return s ? CG.rawInnings(s.match.currentInningsIndex) : null; };
  const strikerLeft = () => { const c = cur(); const b = c && c.batting.find((x) => x.playerId === c.strikerId); return !!(b && b.left); };
  const shown = () => { const c = cur(); return draft || (c && c.field ? c.field.positions.map((p) => ({ k: p.k, x: p.x, y: p.y, label: p.label })) : []); };

  // ---- the drawing
  const X = (x) => (x * 100).toFixed(1), Y = (y) => (y * 100).toFixed(1);
  const COL = { 0: 'rgba(255,255,255,.35)', 1: '#ffffff', 2: '#f4c20d', 3: '#f4c20d', 4: '#2f8cff', 6: '#ff3b5c' };
  function draw() {
    const c = cur(), left = strikerLeft();
    box.classList.toggle('fmode-field', mode === 'field');
    let h = '<svg viewBox="-110 -110 220 220" xmlns="http://www.w3.org/2000/svg"><circle r="100" fill="#2d7a2b" stroke="#fff" stroke-width="1.2"/>'
      + `<circle r="${F.CIRCLE * 100}" fill="none" stroke="rgba(255,255,255,.5)" stroke-dasharray="3 2.5" stroke-width=".8"/>`
      + `<rect x="-2.5" y="${-(SY + 0.02) * 100}" width="5" height="${(SY * 2 + 0.04) * 100}" rx=".8" fill="#d8c79a"/>`
      + '<text x="0" y="-104" fill="rgba(255,255,255,.6)" font-size="6" text-anchor="middle">BOWLER\'S END · STRAIGHT</text>'
      + `<text x="96" y="0" fill="rgba(255,255,255,.55)" font-size="6" text-anchor="end">${left ? 'LEG' : 'OFF'}</text><text x="-96" y="0" fill="rgba(255,255,255,.55)" font-size="6">${left ? 'OFF' : 'LEG'}</text>`;
    // the striker's shots so far (faint), the last ball, the one tapped
    if (c) {
      const mine = (c.shots || []).filter((s) => s.batterId === c.strikerId).slice(-30);
      for (const s of mine) h += `<line x1="0" y1="${Y(SY)}" x2="${X(s.x)}" y2="${Y(s.y)}" stroke="${COL[s.runs] || COL[1]}" stroke-width="${s.runs >= 4 ? 1.1 : 0.7}" opacity=".45"/>`;
    }
    const fl = shown();
    fl.forEach((p, i) => {
      const keeper = p.k === 'wk';
      h += `<circle class="fdot" data-i="${i}" cx="${X(p.x)}" cy="${Y(p.y)}" r="${mode === 'field' ? 4.2 : 3.2}" fill="${keeper ? '#f4c20d' : '#fff'}" stroke="rgba(0,0,0,.6)" stroke-width=".7"/>`;
      if (mode === 'field') {
        const name = p.label || (F.nearest(left ? -p.x : p.x, p.y, false) || {}).name || '';
        const behind = p.y > SY + 0.1 && Math.abs(p.x) < 0.3, anc = behind ? (keeper || p.x <= 0 ? 'end' : 'start') : 'middle';
        h += `<text x="${(p.x * 100 + (behind ? (anc === 'end' ? -6 : 6) : 0)).toFixed(1)}" y="${(p.y * 100 + (behind ? 2 : p.y > SY + 0.05 ? 9 : -6)).toFixed(1)}" fill="#fff" font-size="5.2" text-anchor="${anc}" style="paint-order:stroke;stroke:rgba(0,0,0,.6);stroke-width:1.2px;pointer-events:none">${esc(name)}</text>`;
      }
    });
    h += `<circle cx="0" cy="${Y(SY)}" r="2.6" fill="#ff3b5c"/>`;
    if (pending) h += `<line x1="0" y1="${Y(SY)}" x2="${X(pending.x)}" y2="${Y(pending.y)}" stroke="#ffd27a" stroke-width="1.4" stroke-dasharray="3 2"/><circle cx="${X(pending.x)}" cy="${Y(pending.y)}" r="4" fill="none" stroke="#ffd27a" stroke-width="1.4"/>`;
    box.innerHTML = h + '</svg>';
    info();
  }
  function info() {
    const c = cur(), f = c && c.field;
    $('#field-info').textContent = f ? `${f.name || 'Field'} · ${f.outside} out${f.left ? ' · left-hander' : ''}` : 'no field set';
    const row = $('#shot-row');
    if (mode !== 'shot') { row.innerHTML = '<span class="muted">Drag a fielder · tap the grass to add one · double-tap one to take it off.</span>'; }
    else if (pending) {
      const reg = F.region(pending.x, pending.y, strikerLeft());
      row.innerHTML = `<span class="grow">Next ball: <b>${esc(reg)}</b></span><button class="btn sm" id="shot-last">On the last ball</button><button class="btn sm" id="shot-clear">✕</button>`;
      $('#shot-last').onclick = () => { const p = pending; CG.score('shot', { x: p.x, y: p.y }).then(() => { pending = null; draw(); CG.toast('Put on the last ball', 'ok'); }).catch(() => {}); };
      $('#shot-clear').onclick = () => { pending = null; draw(); };
    } else {
      const lb = c && c.lastBall;
      row.innerHTML = `<span class="grow muted">Tap where the ball goes, then the runs.${lb ? ` Last ball: ${esc(lb.what)}` : ''}</span>` + (lb && lb.shot ? '<button class="btn sm" id="shot-del" title="Take the shot off the last ball">✕ shot</button>' : '');
      const del = $('#shot-del'); if (del) del.onclick = () => CG.score('shot', { x: '' }).catch(() => {});
    }
    $('#field-row').style.display = mode === 'field' ? '' : 'none';
    $('#field-opt').style.display = mode === 'field' ? '' : 'none';
    const m = st() && st().match, chk = $('#chk-bowlerfield');
    if (m && chk !== document.activeElement) chk.checked = m.fieldPerBowler !== false;
  }

  // ---- pointer: tap a shot, or drag / add / remove fielders
  function point(e) {
    const svg = box.querySelector('svg'), r = svg.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2.2 - 1.1, y = ((e.clientY - r.top) / r.height) * 2.2 - 1.1;
    const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    return { x: +x.toFixed(3), y: +y.toFixed(3) };
  }
  box.addEventListener('pointerdown', (e) => {
    if (!box.querySelector('svg')) return;
    const p = point(e);
    if (mode === 'shot') { if (!cur()) return; pending = p; draw(); return; }
    if (!cur()) { CG.toast('Start the innings first', 'err'); return; }
    const t = e.target.closest('.fdot');
    draft = shown().map((q) => ({ k: q.k, x: q.x, y: q.y }));
    if (t) {
      const i = +t.dataset.i, now = Date.now();
      if (lastTap.i === i && now - lastTap.t < 350) { draft.splice(i, 1); lastTap = { i: -1, t: 0 }; send(); return; }   // double-tap: off the field
      lastTap = { i, t: now };
      drag = { i, moved: false };
      box.setPointerCapture(e.pointerId);
    } else {
      if (draft.length >= 11) { CG.toast('Eleven players are on the field already', 'err'); draft = null; return; }
      draft.push({ k: '', x: p.x, y: p.y }); send();
    }
  });
  box.addEventListener('pointermove', (e) => {
    if (!drag || !draft) return;
    const p = point(e);
    draft[drag.i] = { k: '', x: p.x, y: p.y };
    drag.moved = true;
    draw();
  });
  const end = () => { if (!drag) return; const moved = drag.moved; drag = null; if (moved) send(); else draft = null; };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);

  // a field from the drawing (mirrored for a left-hander) back to the right-hander's field that is stored
  function send(list, name) {
    const left = strikerLeft(), c = cur();
    const positions = (list || draft || []).map((p) => {
      const x = left ? -p.x : p.x, near = F.nearest(x, p.y, false), keep = p.k && F.POSITIONS[p.k] && Math.hypot(F.POSITIONS[p.k].x - x, F.POSITIONS[p.k].y - p.y) < 0.05;
      return { k: keep ? p.k : (near && Math.hypot(near.x - x, near.y - p.y) < 0.08 ? near.key : ''), x, y: p.y };
    });
    CG.score('field', { name: name !== undefined ? name : (c && c.field ? c.field.name : ''), positions }).then(() => { draft = null; }).catch(() => { draft = null; draw(); });
  }

  // ---- buttons
  $$('#fmodes [data-fmode]').forEach((b) => b.onclick = () => { mode = b.dataset.fmode; CG.store.set('fieldMode', mode); paintModes(); draw(); });
  function paintModes() { $$('#fmodes [data-fmode]').forEach((b) => b.classList.toggle('on', b.dataset.fmode === mode)); }
  const sel = $('#field-preset');
  sel.innerHTML = '<option value="">Standard fields …</option>' + F.PRESETS.map((p) => `<option value="${p.key}">${esc(p.name)}</option>`).join('');
  sel.onchange = () => {
    const p = F.PRESETS.find((x) => x.key === sel.value); sel.value = '';
    if (!p) return;
    if (!cur()) { CG.toast('Start the innings first', 'err'); return; }
    const left = strikerLeft();
    send(p.positions.map((q) => ({ k: q.k, x: left ? -q.x : q.x, y: q.y })), p.name);
  };
  $('#field-mirror').onclick = () => { const fl = shown(); if (!fl.length) return; send(fl.map((p) => ({ k: '', x: -p.x, y: p.y }))); };
  $('#chk-bowlerfield').onchange = (e) => CG.score('fieldOptions', { perBowler: e.target.checked }).catch(() => {});

  CG.on('state', () => { if (!drag) { draft = null; draw(); } });
  paintModes();
  draw();
  window.FieldPad = { peekShot: () => (pending ? { x: pending.x, y: pending.y } : null), clearShot: () => { pending = null; draw(); } };
})();
