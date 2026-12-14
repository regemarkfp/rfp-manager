'use strict';
// Lightning near the venue (1.25.0): the closest strikes from Xweather (formerly Vaisala), a lightning watch with
// warning / danger distances and an all-clear countdown, for Graphics control, graphics and the vMix data.
// The team's Xweather client ID + secret are kept on the website only (kv "lightning:key:<team>", Admin, Settings →
// Production team → Weather) and never sent back. The website asks Xweather; a production PC asks the website with its
// machine key while its operator has the lightning watch on (Graphics control), so the key never sits on a PC.
// Xweather's standard access sees the strikes of the past 5 minutes within 100 km, so the watch asks every 5 minutes
// (the team can choose 1–15) and keeps the time of the last strike inside each distance itself. Answers are shared by
// every PC on the same venue for 4 minutes, and the website counts the requests per month (lightning counts 10× on
// Xweather's allowance). The watch switches itself off after 8 hours.
const { fail, log } = require('./util');

const SHARE_MS = 4 * 60 * 1000, WATCH_MAX_MS = 8 * 3600 * 1000;
const DEF = { warnKm: 20, dangerKm: 10, clearMin: 30, everyMin: 5 };
const num = (v, lo, hi, d) => { const n = Number(v); return isNaN(n) ? d : Math.max(lo, Math.min(hi, Math.round(n))); };
const cleanCfg = (o) => { o = o || {}; const c = { warnKm: num(o.warnKm, 1, 100, DEF.warnKm), dangerKm: num(o.dangerKm, 1, 100, DEF.dangerKm), clearMin: num(o.clearMin, 5, 120, DEF.clearMin), everyMin: num(o.everyMin, 1, 15, DEF.everyMin) }; if (c.dangerKm > c.warnKm) c.dangerKm = c.warnKm; return c; };
const month = () => new Date().toISOString().slice(0, 7);

// Xweather's answer → the strikes we use (closest first)
function strikesOf(list) {
  return (Array.isArray(list) ? list : []).map((x) => {
    const ob = x.ob || {}, rel = x.relativeTo || {}, pulse = ob.pulse || {};
    const t = ob.timestamp ? ob.timestamp * 1000 : (ob.dateTimeISO ? Date.parse(ob.dateTimeISO) : null);
    const loc = x.loc || {};
    return { lat: loc.lat === undefined ? null : Math.round(Number(loc.lat) * 1e4) / 1e4, lon: loc.long === undefined ? (loc.lon === undefined ? null : Math.round(Number(loc.lon) * 1e4) / 1e4) : Math.round(Number(loc.long) * 1e4) / 1e4,   // for the weather map (1.28.0)
      km: rel.distanceKM === undefined ? null : Math.round(Number(rel.distanceKM) * 10) / 10, bearing: rel.bearingENG || '', deg: rel.bearing === undefined ? null : Number(rel.bearing),
      at: t, type: String(pulse.type || '').toUpperCase() === 'IC' ? 'IC' : 'CG', peakamp: pulse.peakamp === undefined ? null : Number(pulse.peakamp) };
  }).filter((s) => s.km !== null).sort((a, b) => a.km - b.km);
}

function makeLightning(app) {
  const api = () => String((app.config.lightning || {}).api || 'https://data.api.xweather.com').replace(/\/+$/, '');
  const shared = new Map();   // website: venue → { at, data } shared between PCs

  // ---------- on the website ----------
  const keyOf = async (team) => (await app.store.kvGet('lightning:key:' + team)) || null;
  async function cfgOf(team) { return cleanCfg(await app.store.kvGet('lightning:cfg:' + team)); }
  async function count(team) { const k = `lightning:use:${team}:${month()}`; await app.store.kvSet(k, (Number(await app.store.kvGet(k)) || 0) + 1); }
  async function xw(path, key) {
    const r = await fetch(api() + path + (path.includes('?') ? '&' : '?') + 'client_id=' + encodeURIComponent(key.id) + '&client_secret=' + encodeURIComponent(key.secret), { signal: AbortSignal.timeout(15000) });
    let j = null; try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok || (j && j.success === false && j.error && j.error.code !== 'warn_no_data')) {
      const code = j && j.error && j.error.code;
      const msg = code === 'invalid_client' ? 'Xweather does not accept this client ID and secret'
        : code === 'insufficient_scope' ? 'This Xweather account has no access to lightning data'
          : code === 'unauthorized_namespace' ? 'Xweather refuses this app: in your Xweather account, set the app\'s namespace (domain) to the website\'s address'
            : /^maxhits/.test(code || '') || r.status === 429 ? 'The Xweather allowance is used up for now (the month, the day or the minute)'
              : (j && j.error && j.error.description) || ('Xweather answered ' + r.status);
      throw Object.assign(new Error(msg), { status: 424, upstream: r.status, code });   // 424 not 502 (Cloudflare swaps a 502 for its own Bad Gateway page and the message is lost); never pass Xweather's 401 on: the app would think its own sign-in ended
    }
    return j || { response: [] };
  }
  async function closest(key, p) {
    return strikesOf((await xw(`/lightning/closest?p=${p.lat},${p.lon}&radius=100km&limit=50`, key)).response);
  }
  // the strikes near a venue (past 5 minutes, 100 km) → { at, venue, cfg, count, nearest, strikes (closest 10) }
  async function near(team, venueId) {
    const key = await keyOf(team);
    if (!key) fail(409, 'No lightning key yet: an Admin adds the Xweather client ID and secret in Settings → Production team → Weather');
    const venue = await app.store.get(venueId);
    if (!venue || venue.deleted || venue.type !== 'venue' || venue.team !== team) fail(404, 'Venue not found');
    const cfg = await cfgOf(team), had = shared.get(venue.id);
    const shareMs = (app.config.lightning || {}).shareMs !== undefined ? Number(app.config.lightning.shareMs) : SHARE_MS;
    if (had && Date.now() - had.at < shareMs) return Object.assign({}, had.data, { cfg });
    const p = await app.weather.place(team, venue);
    const list = await closest(key, p);
    await count(team);
    const data = { at: Date.now(), venue: { id: venue.id, name: venue.data.graphicName || venue.data.name || '' }, count: list.length, nearest: list[0] || null, strikes: list.slice(0, 50) };
    shared.set(venue.id, { at: Date.now(), data });
    return Object.assign({}, data, { cfg });
  }
  async function hasKey(team) { return !!(await keyOf(team)); }
  async function setKey(team, id, secret) {
    id = String(id || '').trim(); secret = String(secret || '').trim();
    if (!id && !secret) { await app.store.kvSet('lightning:key:' + team, null); return { set: false }; }
    if (!/^[\w-]{8,80}$/.test(id) || !/^[\w-]{8,120}$/.test(secret)) fail(400, 'Paste the client ID and the client secret from your Xweather account (Apps)');
    // one look at a quiet spot: refuses keys Xweather does not accept, or without lightning access
    try { await closest({ id, secret }, { lat: 0, lon: 0 }); } catch (e) { fail(400, e.message); }
    await app.store.kvSet('lightning:key:' + team, { id, secret });
    await count(team);
    return { set: true };
  }
  async function settings(team, b) {
    if (b) await app.store.kvSet('lightning:cfg:' + team, cleanCfg(b));
    return { cfg: await cfgOf(team), set: await hasKey(team), used: Number(await app.store.kvGet(`lightning:use:${team}:${month()}`)) || 0, month: month() };
  }

  // ---------- the lightning watch (where graphics run: the production PC) ----------
  const w = { on: false, since: 0, team: '', venue: '', fixture: '', last: null, error: '', cfg: DEF, warnAt: 0, dangerAt: 0, nearAt: 0, next: 0, asks: 0 };
  let timer = null, tick = null, onChange = null;
  const changed = () => { if (onChange) onChange(); };
  async function ask() {
    if (!w.on) return;
    if (Date.now() - w.since > WATCH_MAX_MS) { stop('The lightning watch stopped by itself after 8 hours'); return; }
    try {
      let r;
      if (app.isLocal) {
        if (!app.sync || !app.sync.linked || !app.sync.linked()) fail(409, 'This PC is not linked to the website: lightning comes from there');
        r = (await (await app.sync.call('GET', `/api/lightning?team=${encodeURIComponent(w.team)}&venue=${encodeURIComponent(w.venue)}`)).json()).lightning;
      } else r = await near(w.team, w.venue);
      w.asks++; w.error = ''; w.last = r; w.cfg = cleanCfg(r.cfg);
      // the last strike inside each distance (only strikes of the past minutes come back, so we keep the times ourselves)
      for (const s of r.strikes || []) {
        const t = s.at || r.at;
        if (s.km <= w.cfg.dangerKm) w.dangerAt = Math.max(w.dangerAt, t);
        if (s.km <= w.cfg.warnKm) w.warnAt = Math.max(w.warnAt, t);
        w.nearAt = Math.max(w.nearAt, t);
      }
    } catch (e) { w.error = e.message; w.errorAt = Date.now(); log('Lightning:', e.message); }
    // a failed check is tried again after 1 minute (not the usual 5): no blind spell while lightning may be around
    const wait = w.error ? Math.min(60000, w.cfg.everyMin * 60000) : w.cfg.everyMin * 60000;
    clearTimeout(timer);
    w.next = Date.now() + wait;
    timer = setTimeout(() => ask().catch(() => {}), wait);
    changed();
  }
  async function start(team, fixture) {
    const fx = fixture && (app.cache.get(fixture) || await app.store.get(fixture));
    if (!fx || fx.deleted) fail(400, 'Put a match on air first');
    const venue = app.weather.venueOfFixture(fx) || await app.weather.venueOfFixtureAsync(fx);
    if (!venue) fail(400, 'The match on air has no venue (and its home team no home ground)');
    if (w.venue !== venue) { w.warnAt = 0; w.dangerAt = 0; w.nearAt = 0; w.last = null; }
    Object.assign(w, { on: true, since: Date.now(), team: team || fx.team, venue, fixture: fx.id, error: '', errorAt: 0 });
    clearInterval(tick); tick = setInterval(changed, 30000);   // countdowns and "minutes ago" move on
    await ask();
    return state();
  }
  function stop(why) { w.on = false; w.error = why || ''; w.errorAt = 0; clearTimeout(timer); clearInterval(tick); timer = null; tick = null; changed(); return state(); }
  // where things stand: level clear / near (lightning within 100 km) / warn / danger, and when it is all clear
  function state() {
    const now = Date.now(), c = w.cfg, clr = c.clearMin * 60000, n = w.last && w.last.nearest;
    const level = !w.on && !w.last ? 'off' : now - w.dangerAt < clr ? 'danger' : now - w.warnAt < clr ? 'warn' : (n && now - (n.at || w.last.at) < 15 * 60000) ? 'near' : 'clear';
    const until = level === 'danger' ? w.dangerAt + clr : level === 'warn' ? w.warnAt + clr : 0;
    return { on: w.on, level, since: w.since, venue: w.venue, fixture: w.fixture, cfg: c, error: w.error, errorAt: w.error ? w.errorAt || 0 : 0, next: w.next, asks: w.asks,
      nearest: n ? { km: n.km, bearing: n.bearing, at: n.at || w.last.at, type: n.type } : null, count: w.last ? w.last.count : 0, checked: w.last ? w.last.at : 0, strikes: w.last ? (w.last.strikes || []).slice(0, 5) : [], points: w.last ? (w.last.strikes || []).filter((x) => x.lat !== null && x.lat !== undefined && x.lon !== null && x.lon !== undefined).slice(0, 50).map((x) => ({ lat: x.lat, lon: x.lon, km: x.km, at: x.at, type: x.type })) : [],
      allClearAt: until, lastClose: w.dangerAt || w.warnAt || 0 };
  }
  // {lightning_…} values for graphics
  function vars() {
    const s = state(), n = s.nearest, now = Date.now(), mins = (t) => Math.max(0, Math.floor((now - t) / 60000));
    const left = s.allClearAt ? Math.max(1, Math.ceil((s.allClearAt - now) / 60000)) : 0;
    const LEVEL = { off: '', clear: 'CLEAR', near: 'LIGHTNING IN THE AREA', warn: 'LIGHTNING WARNING', danger: 'PLAY SUSPENDED' };
    const line = !s.on && !s.checked ? '' : n ? `Nearest strike ${n.km} km ${n.bearing}, ${mins(n.at) ? mins(n.at) + ' min ago' : 'just now'}` : 'No lightning within 100 km';
    return { lightning_on: s.on ? '1' : '0', lightning_level: s.level, lightning_status: LEVEL[s.level] || '', lightning_km: n ? String(n.km) : '', lightning_dir: n ? n.bearing : '',
      lightning_ago: n ? (mins(n.at) ? mins(n.at) + ' min' : 'now') : '', lightning_line: line, lightning_count: String(s.count || 0),
      lightning_allclear: left ? `All clear in ${left} min` : '', lightning_allclear_min: left ? String(left) : '' };
  }
  return { near, hasKey, setKey, settings, start, stop: () => stop(''), state, vars, on: (fn) => { onChange = fn; }, strikesOf, cleanCfg };
}

module.exports = { makeLightning, strikesOf, cleanCfg };
