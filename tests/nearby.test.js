'use strict';
// Near the venue on the call sheet (1.41.0): OpenStreetMap places around the venue by category, the production's radius,
// hospitals / emergency services looked for further out when none is close, kept so OpenStreetMap is asked once.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { boot, client } = require('./helpers');
const zlib = require('node:zlib');
const { km } = require('../lib/nearby');

// a 256 × 256 light map tile (PNG, RGB) with a road across it
function tilePng(seed) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc(257 * 256 * 3 / 3 * 3 + 256);
  let o = 0;
  for (let y = 0; y < 256; y++) { raw[o++] = 0; for (let x = 0; x < 256; x++) { const road = Math.abs(y - ((x + seed * 37) % 256)) < 3 || Math.abs(x - 128) < 2; raw[o++] = road ? 255 : 236; raw[o++] = road ? 255 : 232; raw[o++] = road ? 255 : 223; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw.subarray(0, o))), chunk('IEND', Buffer.alloc(0))]);
}

const V = { lat: -29.1, lon: 26.2 };
// a place d km north of the venue
const at = (d) => ({ lat: V.lat + d / 111.2, lon: V.lon });
const PLACES = [
  { id: 1, ...at(12), tags: { amenity: 'hospital', name: 'Sample Hospital', emergency: 'yes', phone: '051 000 0001' } },
  { id: 2, ...at(2), tags: { amenity: 'police', name: 'Sample Police Station', phone: '051 000 0002' } },
  { id: 3, ...at(1), tags: { amenity: 'fuel', brand: 'Demo Fuel', opening_hours: '24/7' } },
  { id: 4, ...at(0.5), tags: { amenity: 'atm', operator: 'Test Bank' } },
  { id: 5, ...at(3), tags: { tourism: 'guest_house', name: 'Example Guest House', 'addr:street': 'Example Street', 'addr:housenumber': '4', 'addr:suburb': 'Testpark' } },
  { id: 6, ...at(0.2), tags: { amenity: 'restaurant', name: 'Demo Diner' } },
  { id: 7, ...at(7), tags: { amenity: 'restaurant', name: 'Far Restaurant' } },
  { id: 8, ...at(0.3), tags: { amenity: 'restaurant' } },                       // no name: left out
];

test('call sheet: what is near the venue', async (t) => {
  const asked = [];
  let tilesAsked = 0;
  const srv = http.createServer((req, res) => {
    if (req.url.startsWith('/tiles/')) { tilesAsked++; res.writeHead(200, { 'content-type': 'image/png' }); res.end(tilePng(tilesAsked)); return; }
    let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
      const q = decodeURIComponent(b.replace(/^data=/, '').replace(/\+/g, ' '));
      const m = /around:(\d+),([-\d.]+),([-\d.]+)/.exec(q), r = Number(m[1]) / 1000;
      asked.push(r);
      const els = PLACES.filter((p) => km({ lat: Number(m[2]), lon: Number(m[3]) }, p) <= r).map((p) => ({ type: 'node', id: p.id, lat: p.lat, lon: p.lon, tags: p.tags }));
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ elements: els }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const app = await boot({ nearby: { overpass: `http://127.0.0.1:${srv.address().port}/api/interpreter`, tiles: `http://127.0.0.1:${srv.address().port}/tiles/{z}/{x}/{y}.png` } });
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_1', { name: 'Test Park', city: 'Testville', country: 'South Africa', lat: V.lat, lon: V.lon });
  await put('production', 'production_1', { name: 'Test Day', date: '2026-12-20', venue: 'venue_1', hospitals: [{ name: 'Own Clinic', phone: '051 000 0009' }] });

  const n = (await c.get(`/api/productions/production_1/nearby?team=${team}`)).data;
  assert.equal(n.radius, 5);
  assert.deepEqual(asked, [5, 25]);                         // no hospital within 5 km: looked for further out
  const cat = (id) => n.categories.find((x) => x.id === id);
  assert.deepEqual(cat('hospital').items.map((x) => [x.name, x.km, x.emergency]), [['Sample Hospital', 12, true]]);
  assert.equal(cat('hospital').wider, true);
  assert.deepEqual(cat('emergency').items.map((x) => [x.name, x.kind, x.phone]), [['Sample Police Station', 'Police', '051 000 0002']]);
  assert.deepEqual(cat('fuel').items.map((x) => [x.name, x.km, x.open]), [['Demo Fuel', 1, '24 hours']]);
  assert.deepEqual(cat('atm').items.map((x) => x.name), ['Test Bank']);
  assert.deepEqual(cat('stay').items.map((x) => [x.name, x.kind, x.address]), [['Example Guest House', 'Guest house', '4 Example Street, Testpark']]);
  assert.deepEqual(cat('food').items.map((x) => x.name), ['Demo Diner']);   // the far one and the nameless one left out
  assert.match(n.numbers, /10111/);

  // kept: the next sheet does not ask again
  await c.get(`/api/productions/production_1/nearby?team=${team}`);
  assert.equal(asked.length, 2);
  // the call sheet carries it (email sections and PDF)
  const prod = await app.store.get('production_1');
  const cs = await app.callsheet.build(prod);
  const secs = app.callsheet.sections(cs);
  const em = secs.find((s) => s.heading === 'Emergency near the venue'), near = secs.find((s) => /^Near the venue \(within 5 km\)/.test(s.heading));
  assert.ok(em.rows.some((r) => /Sample Hospital/.test(r[0])) && em.rows.some((r) => r[0] === 'Emergency numbers'));
  assert.ok(near.rows.some((r) => r[0] === 'Demo Diner'));
  // the map: tiles around the venue, the venue first, every place numbered as in the lists
  assert.ok(cs.map && cs.map.tiles.length >= 2 && cs.map.tiles.every((x) => x.img));
  assert.equal(cs.map.points[0].cat, 'venue');
  assert.deepEqual(cs.map.points.slice(1).map((p) => p.n), [1, 2, 3, 4, 5, 6]);
  assert.ok(cs.map.points.every((p) => p.x >= 0 && p.x <= cs.map.w && p.y >= 0 && p.y <= cs.map.h));
  const before = tilesAsked;
  await app.callsheet.build(prod);
  assert.equal(tilesAsked, before);                         // the tiles are kept
  const pdf = await c.get(`/api/productions/production_1/callsheet.pdf?team=${team}`);
  assert.equal(pdf.status, 200);

  // 10 km: the far restaurant too; Off: nothing
  await put('production', 'production_1', { ...prod.data, nearbyRadius: '10 km' });
  const n10 = (await c.get(`/api/productions/production_1/nearby?team=${team}`)).data;
  assert.equal(n10.radius, 10);
  assert.deepEqual(n10.categories.find((x) => x.id === 'food').items.map((x) => x.name), ['Demo Diner', 'Far Restaurant']);
  await put('production', 'production_1', { ...prod.data, nearbyRadius: 'Off' });
  assert.equal((await c.get(`/api/productions/production_1/nearby?team=${team}`)).data.off, true);
  // a production without a venue: a note, no error
  await put('production', 'production_2', { name: 'No venue' });
  const nv = (await c.get(`/api/productions/production_2/nearby?team=${team}`)).data;
  assert.deepEqual(nv.categories, []); assert.match(nv.note, /venue/);
});
