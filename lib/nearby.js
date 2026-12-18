'use strict';
// What is near a venue (1.41.0), for the call sheet: hospitals, emergency services (police, fire, ambulance), petrol
// stations, ATMs, places to stay and places to eat – from OpenStreetMap (Overpass API, free, no key). Every category is
// looked for within the production's radius (5 km unless chosen otherwise); hospitals and emergency services that are
// not that close are looked for further out (up to 25 km), so a sheet for a country venue still has them.
// The answer is kept 14 days per place and radius, so a sheet does not ask OpenStreetMap again every time.
const { fail, log } = require('./util');
const MapPlan = require('../shared/mapplan');
const { loadImage } = require('./pdf');

const CATS = [
  { id: 'hospital', label: 'Hospitals', max: 3, min: 1, wide: true, q: ['nwr["amenity"="hospital"]', 'nwr["healthcare"="hospital"]'] },
  { id: 'emergency', label: 'Emergency services', max: 4, min: 1, wide: true, q: ['nwr["amenity"="police"]', 'nwr["amenity"="fire_station"]', 'nwr["emergency"="ambulance_station"]'] },
  { id: 'fuel', label: 'Petrol stations', max: 3, min: 1, wide: false, q: ['nwr["amenity"="fuel"]'] },
  { id: 'atm', label: 'ATMs', max: 3, min: 1, wide: false, q: ['nwr["amenity"="atm"]', 'nwr["amenity"="bank"]["atm"="yes"]'] },
  { id: 'stay', label: 'Accommodation', max: 4, min: 1, wide: false, q: ['nwr["tourism"~"^(hotel|guest_house|motel|hostel|apartment|chalet)$"]'] },
  { id: 'food', label: 'Restaurants', max: 5, min: 1, wide: false, q: ['nwr["amenity"~"^(restaurant|fast_food|cafe)$"]'] },
];
const WIDE_KM = 25;
const RADII = [5, 10, 20];
const radiusOf = (v) => { const s = String(v == null || v === '' ? '5 km' : v).toLowerCase(); if (s === 'off') return 0; const n = parseFloat(s); return RADII.includes(n) ? n : 5; };

// South Africa's national emergency numbers (shown when the venue is in South Africa, or has no country)
const SA_NUMBERS = 'Police 10111  ·  Ambulance & fire 10177  ·  From a cell phone 112';

function km(a, b) {
  const R = 6371, rad = (x) => x * Math.PI / 180, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
const kindOf = (t) => {
  if (t.amenity === 'police') return 'Police';
  if (t.amenity === 'fire_station') return 'Fire station';
  if (t.emergency === 'ambulance_station') return 'Ambulance';
  if (t.amenity === 'fast_food') return 'Fast food';
  if (t.amenity === 'cafe') return 'Café';
  if (t.amenity === 'bank') return 'Bank ATM';
  if (t.tourism) return { guest_house: 'Guest house', apartment: 'Self-catering', chalet: 'Chalet', hostel: 'Hostel', motel: 'Motel', hotel: 'Hotel' }[t.tourism] || 'Accommodation';
  return '';
};
const addressOf = (t) => [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:suburb'] || t['addr:city'] || ''].filter(Boolean).join(', ');
const catOf = (t) => CATS.find((c) => (c.id === 'hospital' && (t.amenity === 'hospital' || t.healthcare === 'hospital')) || (c.id === 'emergency' && (t.amenity === 'police' || t.amenity === 'fire_station' || t.emergency === 'ambulance_station'))
  || (c.id === 'fuel' && t.amenity === 'fuel') || (c.id === 'atm' && (t.amenity === 'atm' || (t.amenity === 'bank' && t.atm === 'yes'))) || (c.id === 'stay' && /^(hotel|guest_house|motel|hostel|apartment|chalet)$/.test(t.tourism || ''))
  || (c.id === 'food' && /^(restaurant|fast_food|cafe)$/.test(t.amenity || '')));

function makeNearby(app) {
  const cfg = () => app.config.nearby || {};
  // Overpass servers (1.42.0): the main one is often busy (502 / time-outs), so the next one is tried
  // (checked 18 Dec 2026: private.coffee answered in 1.5 s while overpass-api.de timed out)
  const ENDPOINTS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const endpoints = () => { const c = cfg().overpass; return c ? [].concat(c).map(String) : ENDPOINTS; };
  const geocoder = () => String(cfg().nominatim || 'https://nominatim.openstreetmap.org').replace(/\/+$/, '');
  const UA = 'RFP Manager (regemarkfp.com) call sheets';

  async function overpass(cats, at, radiusKm) {
    const r = Math.round(radiusKm * 1000);
    // nodes and ways only (relations are slow and rare for these), centre points, tags only
    const body = '[out:json][timeout:25];(' + cats.flatMap((c) => c.q.map((q) => `${q.replace(/^nwr/, 'nw')}(around:${r},${at.lat},${at.lon});`)).join('') + ');out center tags qt;';
    let last = null;
    for (const url of endpoints()) {
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA, accept: 'application/json' }, body: 'data=' + encodeURIComponent(body), signal: AbortSignal.timeout(Number(cfg().timeoutMs) || 20000) });
        if (!res.ok) { last = new Error('OpenStreetMap (Overpass) answered ' + res.status); continue; }
        const j = await res.json();
        if (j && j.remark && /runtime error|timed out|out of memory/i.test(j.remark) && !(j.elements || []).length) { last = new Error('OpenStreetMap (Overpass) was too busy'); continue; }
        return Array.isArray(j.elements) ? j.elements : [];
      } catch (e) { last = e.name === 'TimeoutError' || e.name === 'AbortError' ? new Error('OpenStreetMap (Overpass) took too long') : e; }
    }
    throw Object.assign(last || new Error('OpenStreetMap (Overpass) could not be reached'), { status: 424 });
  }

  // where the venue is: its own latitude / longitude, else its address looked up once on OpenStreetMap (kept in kv)
  async function placeOf(venue) {
    const v = venue.data || {}, lat = parseFloat(v.lat), lon = parseFloat(v.lon);
    if (!isNaN(lat) && !isNaN(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon, how: 'venue' };
    const q = [v.address, v.city, v.country].map((x) => String(x || '').trim()).filter(Boolean).join(', ') || [v.name, v.city].filter(Boolean).join(', ');
    if (!q) fail(400, 'Give the venue its address or latitude and longitude (Venue → Location) for what is near it');
    const ck = 'nearby:geo:' + q.toLowerCase();
    const known = await app.store.kvGet(ck);
    if (known && known.lat !== undefined) return Object.assign({ how: 'address' }, known);
    const tries = [q, [v.name, v.city, v.country].filter(Boolean).join(', '), [v.city, v.country].filter(Boolean).join(', ')].filter((x, i, a) => x && a.indexOf(x) === i);
    for (const t of tries) {
      const res = await fetch(`${geocoder()}/search?format=json&limit=1&q=${encodeURIComponent(t)}`, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      const j = await res.json().catch(() => []);
      if (Array.isArray(j) && j[0]) { const p = { lat: Number(j[0].lat), lon: Number(j[0].lon), found: j[0].display_name || t }; await app.store.kvSet(ck, p); return Object.assign({ how: 'address' }, p); }
    }
    fail(404, `OpenStreetMap does not know "${q}": add the venue's latitude and longitude (Venue → Location)`);
  }

  // what is near a place: { radius, categories: [{ id, label, wide, items: [{ name, kind, km, phone, address, lat, lon, emergency, open }] }] }
  async function around(at, radiusKm, { fresh } = {}) {
    const key = `nearby:${at.lat.toFixed(3)},${at.lon.toFixed(3)}:${radiusKm}`;
    const had = await app.store.kvGet(key);
    if (!fresh && had && had.at && Date.now() - had.at < 14 * 86400e3) return had;
    const found = new Map(CATS.map((c) => [c.id, []]));
    const take = (els, only, maxKm) => {
      for (const e of els) {
        const t = e.tags || {}, c = catOf(t);
        const p = e.type === 'node' ? { lat: e.lat, lon: e.lon } : e.center ? { lat: e.center.lat, lon: e.center.lon } : null;
        if (!c || !p || (only && !only.includes(c)) || km(at, p) > maxKm + 0.05) continue;
        const name = String(t.name || t.brand || t.operator || '').trim();
        if (!name && c.id !== 'atm' && c.id !== 'fuel') continue;          // a nameless restaurant or hospital is no help on a sheet
        const list = found.get(c.id);
        const it = { name: name || (c.id === 'atm' ? 'ATM' : 'Petrol station'), kind: kindOf(t), km: Math.round(km(at, p) * 10) / 10, phone: String(t.phone || t['contact:phone'] || '').split(';')[0].trim(),
          address: addressOf(t), lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5, emergency: c.id === 'hospital' && t.emergency === 'yes', open: t.opening_hours === '24/7' ? '24 hours' : '' };
        if (!list.some((x) => x.name === it.name && Math.abs(x.km - it.km) < 0.3)) list.push(it);
      }
    };
    try { take(await overpass(CATS, at, radiusKm), null, radiusKm); } catch (e) { if (had && had.categories) return had; throw e; }   // all servers busy: the last answer, however old
    const thin = CATS.filter((c) => c.wide && found.get(c.id).length < c.min && radiusKm < WIDE_KM);
    let wider = [];
    if (thin.length) { try { take(await overpass(thin, at, WIDE_KM), thin, WIDE_KM); wider = thin.map((c) => c.id); } catch (e) { log('Nearby (wider):', e.message); } }
    const out = { at: Date.now(), radius: radiusKm, wideKm: WIDE_KM, source: 'OpenStreetMap', place: { lat: at.lat, lon: at.lon },
      categories: CATS.map((c) => ({ id: c.id, label: c.label, wider: wider.includes(c.id), items: found.get(c.id).sort((a, b) => (b.emergency - a.emergency) || a.km - b.km).slice(0, c.max) })) };
    // a hospital with a 24-hour emergency unit first, then the closest
    await app.store.kvSet(key, out);
    return out;
  }

  // the call sheet's list for a production: its venue (or its first match's), its radius; never throws
  async function forProduction(prod, { fresh } = {}) {
    const p = prod.data || {}, radius = radiusOf(p.nearbyRadius);
    if (!radius) return { off: true, categories: [] };
    let venueId = p.venue || '';
    if (!venueId && app.weather) for (const r of p.fixtures || []) { const f = r.fixture ? await app.store.get(r.fixture) : null; if (f && !f.deleted) { venueId = await app.weather.venueOfFixtureAsync(f); if (venueId) break; } }
    const venue = venueId ? await app.store.get(venueId) : null;
    if (!venue || venue.deleted) return { categories: [], note: 'Choose the venue to see what is near it.' };
    try {
      const at = await placeOf(venue);
      const r0 = await around(at, radius, { fresh });
      // numbered in the order the sheet lists them, so the map's markers match the lists
      let num = 0;
      const r = Object.assign({}, r0, { categories: r0.categories.map((c) => Object.assign({}, c, { items: c.items.map((x) => Object.assign({}, x, { n: ++num })) })) });
      const country = String((venue.data || {}).country || '').trim().toLowerCase();
      return Object.assign({}, r, { venue: venue.data.name || '', numbers: !country || /^(south africa|za|rsa)$/.test(country) ? SA_NUMBERS : '' });
    } catch (e) {
      log('Nearby:', e.message);
      return { categories: [], note: 'What is near the venue could not be found right now: ' + e.message };
    }
  }

  // the call sheet's small map (1.41.0): OpenStreetMap tiles around the venue that fit every place listed, kept 30 days
  const TILE_TTL = 30 * 86400e3;
  async function tile(t) {
    const k = `nearby:tile:${t.z}/${t.x}/${t.y}`, had = await app.store.kvGet(k);
    if (had && had.png && Date.now() - had.at < TILE_TTL) return Buffer.from(had.png, 'base64');
    const url = String(cfg().tiles || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png').replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error('Map tile ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    await app.store.kvSet(k, { at: Date.now(), png: buf.toString('base64') });
    return buf;
  }
  async function mapFor(n, w = 700, h = 380) {
    if (!n || !n.place || !(n.categories || []).some((c) => c.items.length)) return null;
    const pts = [{ lat: n.place.lat, lon: n.place.lon, cat: 'venue' }];
    for (const c of n.categories) for (const x of c.items) pts.push({ lat: x.lat, lon: x.lon, cat: c.id, n: x.n });
    const p = MapPlan.plan(pts, w, h);
    if (!p) return null;
    const tiles = [];
    try {
      for (let i = 0; i < p.tiles.length; i += 3) {                    // a few at a time: OpenStreetMap's tile servers are shared
        const part = await Promise.all(p.tiles.slice(i, i + 3).map(async (t) => ({ z: t.z, x: t.x, y: t.y, left: t.left, top: t.top, size: t.size, img: loadImage(await tile(t)) })));
        tiles.push(...part);
      }
    } catch (e) { log('Nearby map:', e.message); return null; }
    return { w, h, tiles: tiles.filter((t) => t.img), points: pts.map((q) => Object.assign({}, q, p.at(q.lat, q.lon))), kmPerPx: p.kmPerPx };
  }

  return { around, placeOf, forProduction, mapFor, radiusOf, CATS };
}

module.exports = { makeNearby, CATS, radiusOf, km };
