/* Score reader page (1.11.0): the picture, the boxes drawn on it, reading them several times a second and sending what
   changes to RFP Manager (/api/ocr/values). The settings (profiles, boxes, taught characters) are kept by the PC. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const O = window.RFPOcr;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (t) => { const el = $('toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => { el.style.display = 'none'; }, 3200); };
  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: Object.assign({ 'x-rfp': '1' }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { document.body.innerHTML = '<div style="padding:40px;font-size:16px">Sign in to RFP Manager first: <a style="color:#00ff82" href="/app">open RFP Manager</a>, then come back to this page.</div>'; throw new Error('Sign in'); }
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j;
  }

  // ---- settings ---------------------------------------------------------------------------------------------------
  let C = { on: true, active: '', profiles: [] };
  const prof = () => C.profiles.find((p) => p.id === C.active) || null;
  let saveT = null;
  function save(now) {
    clearTimeout(saveT);
    saveT = setTimeout(() => api('PUT', '/api/ocr', C).then((r) => { const sel = selId; C = r.config; selId = sel; }).catch((e) => toast(e.message)), now ? 0 : 500);
  }
  const rid = () => 'r_' + Math.random().toString(36).slice(2, 10);
  const R = (key, name, type, x, y, w, h, extra) => Object.assign({ id: rid(), key, name, type, rect: { x, y, w, h }, invert: false, threshold: -1, stable: 3, on: true, replaces: '', allow: 'any', clock: false, matchText: '', ref: '', similarity: 0.85, slant: 0 }, extra || {});
  const PRESETS = {
    fc: ['EA FC HUD', [
      R('teamA_code', 'Home code', 'chars', 0.045, 0.045, 0.04, 0.03, { allow: 'letters', replaces: 'teamA_short' }),
      R('scoreA', 'Home score', 'chars', 0.088, 0.045, 0.018, 0.03, { allow: 'digits', replaces: 'scoreA' }),
      R('scoreB', 'Away score', 'chars', 0.11, 0.045, 0.018, 0.03, { allow: 'digits', replaces: 'scoreB' }),
      R('teamB_code', 'Away code', 'chars', 0.132, 0.045, 0.04, 0.03, { allow: 'letters', replaces: 'teamB_short' }),
      R('clock', 'Match clock', 'chars', 0.178, 0.045, 0.045, 0.03, { allow: 'clock', clock: true, replaces: 'clock_text' }),
      R('added', 'Added time', 'chars', 0.178, 0.078, 0.03, 0.025, { allow: 'any' }),
      R('half_time', 'Half time screen', 'match', 0.35, 0.4, 0.3, 0.2, { matchText: 'HALF TIME', replaces: 'period' }),
      R('full_time', 'Full time screen', 'match', 0.35, 0.4, 0.3, 0.2, { matchText: 'FULL TIME', replaces: 'period' })]],
    led: ['LED scoreboard', [
      R('home', 'Home score', '7seg', 0.1, 0.3, 0.2, 0.25, { allow: 'digits', replaces: 'scoreA' }),
      R('away', 'Away score', '7seg', 0.7, 0.3, 0.2, 0.25, { allow: 'digits', replaces: 'scoreB' }),
      R('clock', 'Clock', '7seg', 0.38, 0.1, 0.24, 0.2, { clock: true, replaces: 'clock_text' }),
      R('period', 'Period / half', '7seg', 0.46, 0.4, 0.08, 0.15, { allow: 'digits' })]],
    basket: ['Basketball board', [
      R('home', 'Home score', '7seg', 0.08, 0.3, 0.2, 0.22, { allow: 'digits', replaces: 'scoreA' }),
      R('away', 'Away score', '7seg', 0.72, 0.3, 0.2, 0.22, { allow: 'digits', replaces: 'scoreB' }),
      R('clock', 'Game clock', '7seg', 0.36, 0.08, 0.28, 0.2, { clock: true, replaces: 'clock_text' }),
      R('shot', 'Shot clock', '7seg', 0.45, 0.35, 0.1, 0.15, { allow: 'digits', replaces: 'shot_text' }),
      R('period', 'Quarter', '7seg', 0.47, 0.55, 0.06, 0.12, { allow: 'digits' }),
      R('fouls_home', 'Home fouls', '7seg', 0.12, 0.6, 0.06, 0.12, { allow: 'digits' }),
      R('fouls_away', 'Away fouls', '7seg', 0.82, 0.6, 0.06, 0.12, { allow: 'digits' })]],
    blank: ['My scoreboard', []],
  };

  // ---- the picture --------------------------------------------------------------------------------------------------
  const vid = $('vid'), cv = $('cv'), ctx = cv.getContext('2d', { willReadFrequently: true });
  let stream = null, srcName = '';
  async function cameras() {
    try {
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      const cur = $('src').value;
      $('src').innerHTML = '<option value="">Choose a picture …</option>' + list.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Camera / capture ' + (i + 1))}</option>`).join('');
      $('src').value = cur;
    } catch (e) { /* no devices */ }
  }
  async function open(constraints, label, screen) {
    stop();
    try {
      stream = screen ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false }) : await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) { toast('The picture did not open: ' + e.message); return; }
    vid.srcObject = stream; await vid.play().catch(() => {});
    srcName = label || (stream.getVideoTracks()[0] || {}).label || 'Picture';
    stream.getVideoTracks()[0].addEventListener('ended', stop);
    $('empty').hidden = true; $('stop').hidden = false;
    try { localStorage.setItem('rfp-ocr-src', screen ? '' : (constraints.video.deviceId || {}).exact || ''); } catch (e) { /* private window */ }
    cameras();
  }
  function stop() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null; vid.srcObject = null; $('empty').hidden = false; $('stop').hidden = true; srcName = '';
  }
  $('src').onchange = (e) => { if (e.target.value) open({ video: { deviceId: { exact: e.target.value }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }, e.target.selectedOptions[0].textContent); else stop(); };
  $('screen').onclick = () => open(null, 'Screen / window', true);
  $('stop').onclick = () => { stop(); $('src').value = ''; };

  // ---- boxes on the picture: draw, move, resize -------------------------------------------------------------------
  let selId = '', drawing = false, drag = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
  const hit = (p) => { const regs = (prof() || { regions: [] }).regions; for (let i = regs.length - 1; i >= 0; i--) { const r = regs[i].rect; const corner = Math.abs(p.x - (r.x + r.w)) < 0.012 && Math.abs(p.y - (r.y + r.h)) < 0.02; if (corner || (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)) return { reg: regs[i], corner }; } return null; };
  cv.addEventListener('pointerdown', (e) => {
    const p = pos(e), pr = prof(); if (!pr) return;
    cv.setPointerCapture(e.pointerId);
    if (drawing) { const reg = pr.regions.find((r) => r.id === selId); if (reg) { reg.rect = { x: p.x, y: p.y, w: 0.005, h: 0.005 }; drag = { reg, mode: 'size', from: p, start: Object.assign({}, reg.rect) }; } drawing = false; $('addBox').classList.remove('on'); return; }
    const h = hit(p);
    if (!h) return;
    selId = h.reg.id; paintBoxes();
    drag = { reg: h.reg, mode: h.corner ? 'size' : 'move', from: p, start: Object.assign({}, h.reg.rect) };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = pos(e), r = drag.reg.rect, s = drag.start;
    if (drag.mode === 'move') { r.x = Math.max(0, Math.min(1 - s.w, s.x + p.x - drag.from.x)); r.y = Math.max(0, Math.min(1 - s.h, s.y + p.y - drag.from.y)); }
    else { r.w = Math.max(0.005, Math.min(1 - r.x, p.x - r.x)); r.h = Math.max(0.005, Math.min(1 - r.y, p.y - r.y)); }
  });
  cv.addEventListener('pointerup', () => { if (drag) { drag = null; save(); } });
  $('addBox').onclick = () => {
    const pr = prof(); if (!pr) { toast('Make a profile first'); return; }
    const n = pr.regions.length + 1, reg = R('box' + n, 'Box ' + n, 'chars', 0.4, 0.4, 0.1, 0.06);
    pr.regions.push(reg); selId = reg.id; drawing = true; $('addBox').classList.add('on'); paintBoxes(); save();
  };

  // ---- reading -------------------------------------------------------------------------------------------------------
  const reads = new Map();         // region id → { history: [text], text, conf, sent }
  const crops = new Map();         // region id → last grey crop (for teaching / pictures)
  let lastFrame = 0, frames = 0, fpsAt = Date.now(), lastSend = 0, sending = false;
  function frame() {
    requestAnimationFrame(frame);
    const pr = prof();
    const ready = stream && vid.readyState >= 2 && vid.videoWidth;
    if (ready && (cv.width !== vid.videoWidth || cv.height !== vid.videoHeight)) { cv.width = vid.videoWidth; cv.height = vid.videoHeight; }
    if (ready) ctx.drawImage(vid, 0, 0, cv.width, cv.height); else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height); }
    const now = performance.now(), every = 1000 / Math.max(1, (pr && pr.fps) || 5);
    if (ready && pr && now - lastFrame >= every) { lastFrame = now; readAll(pr); frames++; }
    overlay(pr);
    if (Date.now() - fpsAt > 1000) { $('fpsT').textContent = ready ? `${cv.width}×${cv.height} · ${frames} reads/s` : ''; frames = 0; fpsAt = Date.now(); }
  }
  function readAll(pr) {
    const changed = {};
    for (const r of pr.regions) {
      const x = Math.round(r.rect.x * cv.width), y = Math.round(r.rect.y * cv.height), w = Math.max(2, Math.round(r.rect.w * cv.width)), h = Math.max(2, Math.round(r.rect.h * cv.height));
      let img; try { img = O.gray(ctx.getImageData(x, y, w, h)); } catch (e) { continue; }
      crops.set(r.id, img);
      const res = O.read(img, r, pr.glyphs);
      const st = reads.get(r.id) || { history: [], text: '', conf: 0, sent: null };
      st.raw = res.text; st.conf = res.conf; st.history.push(res.text); if (st.history.length > 10) st.history.shift();
      const last = st.history.slice(-Math.max(1, r.stable || 3));
      if (last.length >= (r.stable || 3) && last.every((t) => t === last[0]) && !last[0].includes('?')) st.text = last[0];
      reads.set(r.id, st);
      if (r.on && st.text !== st.sent) changed[r.key] = { v: st.text, conf: Math.round(st.conf * 100) / 100 };
    }
    // send what changed straight away, and everything every 3 s so the PC knows the reader is alive
    const all = Date.now() - lastSend > 3000;
    if ((Object.keys(changed).length || all) && !sending) {
      const values = all ? Object.fromEntries(pr.regions.filter((r) => r.on).map((r) => { const st = reads.get(r.id) || {}; return [r.key, { v: st.text || '', conf: st.conf || 0 }]; })) : changed;
      sending = true;
      api('POST', '/api/ocr/values', { profile: pr.id, values }).then(() => {
        for (const r of pr.regions) { const st = reads.get(r.id); if (st && values[r.key]) st.sent = values[r.key].v; }
        lastSend = Date.now(); pill('pSend', 'ok', 'Sending to RFP Manager');
      }).catch((e) => { pill('pSend', 'bad', e.message); if (/Another score reader profile/.test(e.message)) load(); }).finally(() => { sending = false; });
    }
    paintReads(pr);
  }
  function overlay(pr) {
    if (!pr) return;
    const lw = Math.max(2, cv.width / 640);
    ctx.font = `700 ${Math.round(14 * lw / 2)}px Consolas, monospace`;
    for (const r of pr.regions) {
      const x = r.rect.x * cv.width, y = r.rect.y * cv.height, w = r.rect.w * cv.width, h = r.rect.h * cv.height, sel = r.id === selId;
      ctx.strokeStyle = !r.on ? '#666' : sel ? '#33d6ff' : '#00ff82'; ctx.lineWidth = lw; ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(x + w - lw * 3, y + h - lw * 3, lw * 3, lw * 3);
      const st = reads.get(r.id), label = r.key + (st && st.text ? ' = ' + st.text : '');
      const tw = ctx.measureText(label).width + 8, ty = y > 22 * lw / 2 ? y - 18 * lw / 2 : y + h + 2;
      ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.fillRect(x, ty, tw, 16 * lw / 2); ctx.fillStyle = sel ? '#33d6ff' : '#00ff82'; ctx.fillText(label, x + 4, ty + 12 * lw / 2);
    }
  }
  function pill(id, cls, text) { const el = $(id); el.className = 'pill ' + cls; el.querySelector('span').textContent = text; }
  setInterval(() => {
    pill('pPic', stream ? 'ok' : 'warn', stream ? srcName : 'No picture');
    if (!stream) pill('pSend', 'warn', 'Not sending');
  }, 1000);

  // ---- the panel: profiles and boxes -----------------------------------------------------------------------------------
  function paintProfile() {
    $('prof').innerHTML = C.profiles.map((p) => `<option value="${esc(p.id)}"${p.id === C.active ? ' selected' : ''}>${esc(p.name)}</option>`).join('') + '<option value="">+ New profile …</option>';
    const p = prof();
    $('profEdit').hidden = !p; $('profDel').hidden = !p; $('presetRow').hidden = !!p && !$('presetRow').dataset.show;
    if (p) { if (document.activeElement !== $('profName')) $('profName').value = p.name; if (document.activeElement !== $('fps')) $('fps').value = p.fps; }
    $('replaceOn').checked = C.on !== false;
    paintBoxes();
  }
  $('prof').onchange = (e) => { if (!e.target.value) { $('presetRow').dataset.show = '1'; $('presetRow').hidden = false; return; } C.active = e.target.value; reads.clear(); save(true); paintProfile(); };
  $('profNew').onclick = () => { $('presetRow').dataset.show = '1'; $('presetRow').hidden = false; };
  $('profMake').onclick = () => {
    const [name, regs] = PRESETS[$('preset').value];
    const p = { id: 'op_' + Math.random().toString(36).slice(2, 10), name, preset: $('preset').value, fps: 5, regions: regs.map((r) => Object.assign({}, r, { id: rid(), rect: Object.assign({}, r.rect) })), glyphs: {} };
    C.profiles.push(p); C.active = p.id; delete $('presetRow').dataset.show; reads.clear(); save(true); paintProfile();
    toast('Profile made: put each box over its number (drag to move, corner to resize), then teach the characters');
  };
  $('profDel').onclick = (e) => {
    const b = e.currentTarget;
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Click again to delete'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Delete profile'; }, 3000); return; }
    C.profiles = C.profiles.filter((p) => p.id !== C.active); C.active = (C.profiles[0] || {}).id || ''; save(true); paintProfile();
  };
  $('profName').oninput = (e) => { const p = prof(); if (p) { p.name = e.target.value; save(); } };
  $('fps').onchange = (e) => { const p = prof(); if (p) { p.fps = Math.max(1, Math.min(15, Number(e.target.value) || 5)); save(); } };
  $('replaceOn').onchange = (e) => { C.on = e.target.checked; save(true); };

  const TYPE = [['7seg', 'LED digits'], ['chars', 'Taught characters'], ['match', 'Picture match']];
  const ALLOWS = [['any', 'Anything'], ['digits', 'Digits'], ['clock', 'Clock (digits and :)'], ['letters', 'Letters']];
  const opt = (list, v) => list.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('');
  function paintBoxes() {
    const p = prof(), el = $('boxes');
    if (!p) { el.innerHTML = '<div class="hint">Make a profile first: + New, choose what to start from.</div>'; return; }
    el.innerHTML = p.regions.map((r) => `<div class="box${r.id === selId ? ' sel' : ''}" data-id="${esc(r.id)}">
      <div class="hd" data-sel><b>${esc(r.name)}</b><span class="read" data-read>…</span><label class="chk" title="Read this box"><input type="checkbox" data-f="on"${r.on ? ' checked' : ''}> On</label></div>
      ${r.id === selId ? `
      <div class="row"><label>Name</label><input data-f="name" value="${esc(r.name)}"><label style="min-width:0">Key</label><input data-f="key" value="${esc(r.key)}" style="max-width:110px"></div>
      <div class="row"><label>Reads</label><select data-f="type">${opt(TYPE, r.type)}</select>${r.type !== 'match' ? `<select data-f="allow">${opt(ALLOWS, r.allow)}</select>` : ''}</div>
      <div class="row"><label>Replaces</label><input data-f="replaces" list="vars" value="${esc(r.replaces)}" placeholder="nothing (only {ocr_${esc(r.key)}})"></div>
      ${r.type !== 'match' ? `<div class="row"><label>Threshold</label><label class="chk"><input type="checkbox" data-f="auto"${r.threshold < 0 ? ' checked' : ''}> Auto</label><input type="range" min="0" max="255" data-f="threshold" value="${r.threshold < 0 ? 128 : r.threshold}"${r.threshold < 0 ? ' disabled' : ''} style="flex:1"><label class="chk"><input type="checkbox" data-f="invert"${r.invert ? ' checked' : ''}> Invert</label></div>
      <div class="row"><label>Steady</label><input type="number" min="1" max="10" data-f="stable" value="${r.stable}" style="width:56px;flex:none"><span class="hint">reads in a row</span>${r.type === '7seg' ? `<label style="min-width:0">Slant</label><input type="range" min="-0.4" max="0.4" step="0.02" data-f="slant" value="${r.slant || 0}" style="flex:1">` : ''}<label class="chk"><input type="checkbox" data-f="clock"${r.clock ? ' checked' : ''}> mm:ss</label></div>
      <canvas data-bin width="10" height="10"></canvas>
      ${r.type === 'chars' ? `<div class="row"><input data-teach placeholder="What the box shows now, e.g. 2 or CHE or 45:13"><button class="sm acc" data-teachbtn>Teach</button></div><div class="hint" data-taught></div>` : '<div class="hint">LED digits need no teaching.</div>'}` : `
      <div class="row"><label>Shows</label><input data-f="matchText" value="${esc(r.matchText)}" placeholder="HALF TIME"></div>
      <div class="row"><label>Alike</label><input type="range" min="0.5" max="0.99" step="0.01" data-f="similarity" value="${r.similarity}" style="flex:1"><span class="conf" data-sim></span></div>
      <div class="row"><button class="sm acc" data-ref>${r.ref ? 'Take the picture again' : 'Take the picture now'}</button><span class="hint">while the box shows that screen</span></div>`}
      <div class="row" style="margin:6px 0 0"><span class="conf" data-conf></span><span style="flex:1"></span><button class="sm bad" data-del>Delete box</button></div>` : ''}
    </div>`).join('') || '<div class="hint">No boxes yet: + Box, then drag over a number on the picture.</div>';
    el.querySelectorAll('.box').forEach((b) => {
      const r = p.regions.find((x) => x.id === b.dataset.id); if (!r) return;
      b.querySelector('[data-sel]').onclick = (e) => { if (e.target.closest('label')) return; selId = selId === r.id ? '' : r.id; paintBoxes(); };
      b.querySelectorAll('[data-f]').forEach((inp) => {
        const f = inp.dataset.f, ev = inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input';
        inp.addEventListener(ev, () => {
          if (f === 'auto') r.threshold = inp.checked ? -1 : 128;
          else if (inp.type === 'checkbox') r[f] = inp.checked;
          else if (['threshold', 'stable', 'slant', 'similarity'].includes(f)) r[f] = Number(inp.value);
          else r[f] = inp.value;
          if (f === 'key') r.key = inp.value.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
          reads.delete(r.id); save();
          if (['type', 'auto'].includes(f)) paintBoxes();
        });
      });
      const tb = b.querySelector('[data-teachbtn]');
      if (tb) {
        const t = b.querySelector('[data-teach]');
        const go = () => {
          const img = crops.get(r.id); if (!img) { toast('No picture in the box yet'); return; }
          const res = O.teach(img, r, t.value);
          if (!res.ok) { toast(res.error); return; }
          p.glyphs = O.addGlyphs(p.glyphs, res.glyphs); t.value = ''; reads.delete(r.id); save(true);
          toast('Learnt: ' + res.glyphs.map(([c]) => c).join(' '));
          paintTaught(b, p);
        };
        tb.onclick = go; t.onkeydown = (e) => { if (e.key === 'Enter') go(); };
        paintTaught(b, p);
      }
      const rb = b.querySelector('[data-ref]');
      if (rb) rb.onclick = () => { const img = crops.get(r.id); if (!img) { toast('No picture in the box yet'); return; } r.ref = O.reference(img); save(true); toast('Picture kept'); paintBoxes(); };
      const db = b.querySelector('[data-del]');
      if (db) db.onclick = () => { p.regions = p.regions.filter((x) => x !== r); selId = ''; save(true); paintBoxes(); };
    });
  }
  function paintTaught(b, p) { const el = b.querySelector('[data-taught]'); if (el) { const ks = Object.keys(p.glyphs || {}).sort(); el.textContent = ks.length ? 'Taught in this profile: ' + ks.join(' ') : 'Nothing taught yet in this profile.'; } }
  // live: what each box reads, and the selected box's black-and-white picture
  function paintReads(pr) {
    document.querySelectorAll('#boxes .box').forEach((b) => {
      const r = pr.regions.find((x) => x.id === b.dataset.id), st = r && reads.get(r.id); if (!r) return;
      const rd = b.querySelector('[data-read]');
      if (rd) { rd.textContent = st ? (st.text || '–') : '…'; rd.className = 'read' + (!r.on ? ' off' : st && st.raw !== st.text ? ' unsure' : ''); }
      const cf = b.querySelector('[data-conf]'); if (cf && st) cf.textContent = `now: ${st.raw || '–'} · sure ${Math.round((st.conf || 0) * 100)} %`;
      const sm = b.querySelector('[data-sim]'); if (sm && st) sm.textContent = Math.round((st.conf || 0) * 100) + ' % alike now';
      const c = b.querySelector('[data-bin]'), img = crops.get(r.id);
      if (c && img && r.type !== 'match') {
        const bin = O.binarize(img, r.threshold, r.invert);
        if (c.width !== bin.w || c.height !== bin.h) { c.width = bin.w; c.height = bin.h; }
        const id = c.getContext('2d').createImageData(bin.w, bin.h);
        for (let i = 0; i < bin.b.length; i++) { const v = bin.b[i] ? 255 : 0; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
        c.getContext('2d').putImageData(id, 0, 0);
      }
    });
  }

  // ---- start -------------------------------------------------------------------------------------------------------------
  async function load() {
    const st = await api('GET', '/api/ocr');
    C = st.config; paintProfile();
    if (!C.profiles.length) { $('presetRow').dataset.show = '1'; $('presetRow').hidden = false; }
  }
  async function vars() {
    try { const v = await api('GET', '/live/api/variables'); $('vars').innerHTML = (v.vars || []).filter((x) => !/^ocr_/.test(x.key)).map((x) => `<option value="${esc(x.key)}">${esc(x.group)}${x.value ? ' · ' + esc(String(x.value).slice(0, 24)) : ''}</option>`).join(''); $('match').textContent = v.onAir ? '' : 'No match on air: replaced values show once a match is on air.'; } catch (e) { /* later */ }
  }
  load().then(() => {
    vars(); setInterval(vars, 30000);
    cameras();
    let last = ''; try { last = localStorage.getItem('rfp-ocr-src') || ''; } catch (e) { /* private */ }
    if (last) navigator.mediaDevices.enumerateDevices().then((l) => { if (l.some((d) => d.deviceId === last)) { $('src').value = last; $('src').onchange({ target: $('src') }); } }).catch(() => {});
  }).catch(() => {});
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', cameras);
  requestAnimationFrame(frame);
})();
