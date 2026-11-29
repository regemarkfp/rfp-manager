'use strict';
// Score reader (1.11.0): reads numbers and short words off a picture – an EA FC game HUD, an in-venue LED scoreboard, a
// scoreboard program's window – and turns them into live values. The reading happens in the browser page /ocr on the
// production PC (capture card / webcam, NDI through NDI Virtual Input, or a screen / window); this keeps the boxes drawn
// on that picture and the values read.
//   - every box gives a live value {ocr_<key>} (templates, triggers, dashboards, vMix Data Sources)
//   - a box can replace a variable of the sport ("replaces": scoreA, clock_text, teamA_short, period …): while the reader
//     sends a fresh value, every graphic, template and vMix address of the match on air uses it instead
// Profiles: one per kind of picture (EA FC HUD, the venue's scoreboard …), each with its boxes and the characters it has
// been taught; one is active.
const { fail } = require('./util');

const FRESH_MS = 15000;                 // a value older than this (the reader stopped) no longer replaces anything
const TYPES = ['7seg', 'chars', 'match'];
const slug = (s, n = 24) => String(s || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, n);
const num = (v, lo, hi, def) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
const str = (v, n) => String(v == null ? '' : v).slice(0, n);

function cleanRegion(r, i) {
  r = r && typeof r === 'object' ? r : {};
  const rect = r.rect || {};
  const x = num(rect.x, 0, 1, 0.1), y = num(rect.y, 0, 1, 0.1);
  return {
    id: /^r_[\w-]{2,20}$/.test(r.id || '') ? r.id : 'r_' + Math.random().toString(36).slice(2, 10),
    name: str(r.name || 'Box ' + (i + 1), 40), key: slug(r.key || r.name || 'box' + (i + 1)) || 'box' + (i + 1),
    type: TYPES.includes(r.type) ? r.type : 'chars',
    rect: { x, y, w: num(rect.w, 0.005, 1 - x, 0.1), h: num(rect.h, 0.005, 1 - y, 0.05) },
    invert: !!r.invert, threshold: num(r.threshold, -1, 255, -1),          // -1 = automatic
    stable: num(r.stable, 1, 10, 3) | 0, on: r.on !== false,
    replaces: str(r.replaces, 60).replace(/[^\w]/g, ''),
    allow: ['digits', 'clock', 'letters', 'any'].includes(r.allow) ? r.allow : 'any',
    clock: !!r.clock,                                                       // 4 digits read without a colon → mm:ss
    slant: num(r.slant, -0.5, 0.5, 0),                                      // italic LED digits
    matchText: str(r.matchText, 40), ref: /^[A-Za-z0-9+/=]{0,4000}$/.test(r.ref || '') ? str(r.ref, 4000) : '', similarity: num(r.similarity, 0.5, 0.99, 0.85),
  };
}
function cleanGlyphs(g) {
  const out = {};
  if (!g || typeof g !== 'object') return out;
  for (const [ch, list] of Object.entries(g).slice(0, 120)) {
    if (typeof ch !== 'string' || [...ch].length !== 1 || !Array.isArray(list)) continue;
    const ok = list.filter((b) => typeof b === 'string' && /^[01]{192}$/.test(b)).slice(-20);
    if (ok.length) out[ch] = ok;
  }
  return out;
}
function cleanProfile(p, i) {
  p = p && typeof p === 'object' ? p : {};
  return {
    id: /^op_[\w-]{2,20}$/.test(p.id || '') ? p.id : 'op_' + Math.random().toString(36).slice(2, 10),
    name: str(p.name || 'Profile ' + (i + 1), 60), preset: str(p.preset, 20), fps: num(p.fps, 1, 15, 5) | 0,
    regions: (Array.isArray(p.regions) ? p.regions : []).slice(0, 40).map(cleanRegion), glyphs: cleanGlyphs(p.glyphs),
  };
}

function makeOcr(app) {
  let config = { on: true, active: '', profiles: [] };
  const values = new Map();             // key → { v, conf, at }
  let lastSeen = 0, refreshT = null;
  const loaded = app.store.kvGet('ocr:config').then((v) => { if (v && typeof v === 'object') config = clean(v); }).catch(() => {});
  function clean(c) {
    const profiles = (Array.isArray(c.profiles) ? c.profiles : []).slice(0, 20).map(cleanProfile);
    for (const p of profiles) { const seen = new Set(); for (const r of p.regions) { let k = r.key, n = 2; while (seen.has(k)) k = r.key + '_' + n++; r.key = k; seen.add(k); } }
    return { on: c.on !== false, active: profiles.some((p) => p.id === c.active) ? c.active : (profiles[0] || {}).id || '', profiles };
  }
  const active = () => config.profiles.find((p) => p.id === config.active) || null;
  const fresh = (x) => x && Date.now() - x.at < FRESH_MS;
  function refresh() {
    clearTimeout(refreshT);
    refreshT = setTimeout(() => { if (app.gfx) app.gfx.refreshLive().catch(() => {}); }, 40);
    if (refreshT.unref) refreshT.unref();
  }

  async function save(c) {
    await loaded;
    config = clean(c || {});
    await app.store.kvSet('ocr:config', config);
    const keys = new Set((active() || { regions: [] }).regions.map((r) => r.key));
    for (const k of [...values.keys()]) if (!keys.has(k)) values.delete(k);
    refresh();
    return state();
  }
  // the page sends what it read: { profile, values: { key: { v, conf } | 'text' } }
  async function report(b) {
    await loaded;
    const p = active();
    if (!p || (b.profile && b.profile !== p.id)) fail(409, 'Another score reader profile is active – reload the page');
    const keys = new Map(p.regions.map((r) => [r.key, r]));
    let changed = false;
    for (const [k, x] of Object.entries((b && b.values) || {})) {
      if (!keys.has(k)) continue;
      const v = str(x && typeof x === 'object' ? x.v : x, 80), conf = num(x && typeof x === 'object' ? x.conf : 1, 0, 1, 1);
      const old = values.get(k);
      if (!old || old.v !== v) changed = true;
      values.set(k, { v, conf, at: Date.now() });
    }
    lastSeen = Date.now();
    if (changed) { refresh(); app.emit('ocr', vars()); }
    return { ok: true };
  }
  // {ocr_<key>} for every box of the active profile ('' when the reader has stopped)
  function vars() {
    const p = active(), out = {};
    if (!p) return out;
    for (const r of p.regions) { const x = values.get(r.key); out['ocr_' + r.key] = fresh(x) ? x.v : ''; }
    return out;
  }
  // { sport variable: value } for the boxes that replace one, while fresh and not empty
  function overrides() {
    const p = active(), out = {};
    if (!p || !config.on) return out;
    for (const r of p.regions) { if (!r.on || !r.replaces) continue; const x = values.get(r.key); if (fresh(x) && x.v !== '') out[r.replaces] = x.v; }
    return out;
  }
  function state() {
    return { config, values: Object.fromEntries([...values].map(([k, x]) => [k, { v: x.v, conf: x.conf, age: Date.now() - x.at }])), reading: Date.now() - lastSeen < FRESH_MS, freshMs: FRESH_MS };
  }
  return { save, report, vars, overrides, state: async () => { await loaded; return state(); }, get config() { return config; } };
}

module.exports = { makeOcr, cleanRegion, cleanProfile };
