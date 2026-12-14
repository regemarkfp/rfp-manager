/* RFP Manager – OGraf renderer page (1.22.0). The server sends what to do over an event stream; the page loads OGraf graphics
   (Web Components, https://ograf.ebu.io) layer by layer, calls load / playAction / updateAction / stopAction / customAction /
   dispose on them and posts each answer back. */
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const rid = (q.get('r') || 'pgm').replace(/[^\w.-]/g, '') || 'pgm';
  const stage = document.getElementById('stage'), hudEl = document.getElementById('hud');
  const W = 1920, H = 1080;
  let token = '', connected = false, rname = '';
  const insts = new Map();            // instance id -> { el, layer, graphic }
  const tags = new Map();             // graphic id + version -> custom element name
  let tagN = 0;

  const BGS = ['transparent', 'checker', 'black', 'green', 'blue'];
  let bg = (q.get('bg') || 'transparent').toLowerCase();
  function applyBg() { BGS.forEach((b) => document.body.classList.remove('bg-' + b)); document.body.style.background = ''; if (BGS.includes(bg)) document.body.classList.add('bg-' + bg); else if (/^[0-9a-f]{3,8}$/i.test(bg)) document.body.style.background = '#' + bg; }
  applyBg();
  if (q.get('mode') === 'key') document.body.classList.add('key');
  if (q.get('hud') === '1') document.body.classList.add('hud');
  function fit() { const k = Math.min(innerWidth / W, innerHeight / H); stage.style.transform = `scale(${k})`; stage.style.left = (innerWidth - W * k) / 2 + 'px'; stage.style.top = (innerHeight - H * k) / 2 + 'px'; }
  addEventListener('resize', fit); fit();

  function layerBox(n) {
    let el = stage.querySelector(`.layer[data-l="${n}"]`);
    if (!el) { el = document.createElement('div'); el.className = 'layer'; el.dataset.l = n; el.style.zIndex = String(Math.max(0, Math.min(9999, Number(n) || 0))); stage.appendChild(el); }
    return el;
  }
  async function tagFor(g) {
    const k = g.id + '@' + g.version;
    if (tags.has(k)) return tags.get(k);
    const mod = await import(new URL(g.main, location.origin + g.base).href + '?v=' + encodeURIComponent(g.version));
    const Base = mod.default;
    if (typeof Base !== 'function') throw new Error('The graphic has no default export');
    const name = 'ograf-g' + (++tagN) + '-' + String(g.id).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
    customElements.define(name, class extends Base {});   // a subclass, so one graphic class can be defined under several names
    tags.set(k, name);
    return name;
  }
  const RC = { resolution: { width: W, height: H }, frameRate: 50, accessToPublicInternet: true };
  async function run(m) {
    const p = m.params || {};
    if (m.op === 'fill') {   // position and scale from the Visual editor (1.28.0), like CasparCG's MIXER FILL
      const b = layerBox(m.layer), f = p, on = f && (f.x || f.y || (f.s && f.s !== 100));
      b.style.transformOrigin = '50% 50%'; b.style.transform = on ? `translate(${(Number(f.x) || 0) / 1920 * W}px, ${(Number(f.y) || 0) / 1080 * H}px) scale(${(Number(f.s) || 100) / 100})` : '';
      return { statusCode: 200 };
    }
    if (m.op === 'load') {
      for (const [id, x] of insts) if (x.layer === m.layer) { insts.delete(id); try { await x.el.dispose({}); } catch (e) { /* gone */ } x.el.remove(); }
      const el = document.createElement(await tagFor(m.graphic));
      layerBox(m.layer).appendChild(el);
      insts.set(m.inst, { el, layer: m.layer, graphic: m.graphic });
      const r = await el.load({ data: p.data, renderType: 'realtime', renderCharacteristics: RC });
      hud();
      return r;
    }
    const x = insts.get(m.inst);
    if (!x) return { statusCode: 404, statusMessage: 'Not loaded on this page' };
    let r;
    if (m.op === 'play') r = await x.el.playAction(p);
    else if (m.op === 'stop') r = await x.el.stopAction(p);
    else if (m.op === 'update') r = await x.el.updateAction(p);
    else if (m.op === 'custom') r = await x.el.customAction({ id: p.id, payload: p.payload, skipAnimation: p.skipAnimation });
    else if (m.op === 'dispose') { insts.delete(m.inst); try { r = await x.el.dispose({}); } finally { x.el.remove(); } }
    hud();
    return r;
  }
  function answer(callId, ok, result, error) {
    fetch('/ograf/renderer/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, callId, ok, result: result || {}, error: error || '' }) }).catch(() => {});
  }
  // calls to the same graphic run in order; different layers run side by side
  const chains = new Map();
  function onCall(m) {
    const k = m.op === 'load' ? 'L' + m.layer : (insts.get(m.inst) ? 'L' + insts.get(m.inst).layer : 'x');
    const prev = chains.get(k) || Promise.resolve();
    const next = prev.then(() => run(m)).then((r) => answer(m.callId, true, r && typeof r === 'object' ? r : {}), (e) => { console.warn('OGraf', m.op, e); answer(m.callId, false, { statusCode: 500 }, e && e.message); });
    chains.set(k, next.catch(() => {}));
  }
  // a page that opens (or reconnects) shows what is on air: load, then straight to the step, without animation
  async function sync(list) {
    for (const [id, x] of insts) { try { await x.el.dispose({}); } catch (e) { /* gone */ } x.el.remove(); insts.delete(id); }
    for (const s of list || []) {
      try {
        await run({ op: 'load', inst: s.inst, layer: s.layer, graphic: s.graphic, params: { data: s.data } });
        await run({ op: 'play', inst: s.inst, params: s.step > 0 ? { goto: s.step, skipAnimation: true } : { skipAnimation: true } });
      } catch (e) { console.warn('OGraf sync', e); }
    }
    hud();
  }
  function hud() {
    const rows = [...insts.entries()].sort((a, b) => a[1].layer - b[1].layer).map(([, x]) => `${String(x.layer).padStart(4, ' ')}  ${x.graphic.id}`);
    hudEl.innerHTML = `<b>OGRAF · ${rname || rid}</b>  <span class="${connected ? 'on' : 'off'}">${connected ? '● connected' : '○ RFP Manager not reachable'}</span>\n` + rows.join('\n');
  }
  function connect() {
    const es = new EventSource('/ograf/renderer/events?r=' + encodeURIComponent(rid) + (q.get('name') ? '&name=' + encodeURIComponent(q.get('name')) : ''));
    es.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hello') { token = m.token; rname = m.name; connected = true; hud(); }
      else if (m.t === 'sync') sync(m.list);
      else if (m.t === 'call') onCall(m);
    };
    es.onerror = () => { connected = false; hud(); };
  }
  document.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); }
    if (k === 'h') document.body.classList.toggle('hud');
    if (k === 'b') { bg = BGS[(BGS.indexOf(bg) + 1) % BGS.length]; applyBg(); }
  });
  hud();
  connect();
})();
