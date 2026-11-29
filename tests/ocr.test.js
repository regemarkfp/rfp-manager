'use strict';
// Score reader (1.11.0): the recogniser on drawn pictures (LED digits, a HUD font, a half-time screen), and the server side:
// boxes, values {ocr_…}, boxes that replace a sport value in the graphics and the vMix addresses.
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../public/js/ocr-core');
const { boot, client, seed, liveClient, until } = require('./helpers');

// a grey picture with a background level and some noise
function canvas(w, h, bg = 20) { const g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, bg + ((i * 7919) % 13) - 6)); return { w, h, g }; }
function rect(img, x, y, w, h, v = 230, slant = 0) {
  x = Math.floor(x); y = Math.floor(y); w = Math.round(w); h = Math.round(h);
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const sx = Math.round(xx + slant * ((img.h / 2) - yy));
    if (sx >= 0 && sx < img.w && yy >= 0 && yy < img.h) img.g[yy * img.w + sx] = v;
  }
}
// a seven-segment digit, 22 × 40, segments 5 thick
const SEGS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g' };
function seg7(img, ch, x, y, slant = 0, v = 230) {
  const W = 22, H = 40, t = 5;
  const parts = { a: [t, 0, W - 2 * t, t], b: [W - t, t, t, H / 2 - t], c: [W - t, H / 2, t, H / 2 - t], d: [t, H - t, W - 2 * t, t], e: [0, H / 2, t, H / 2 - t], f: [0, t, t, H / 2 - t], g: [t, H / 2 - t / 2, W - 2 * t, t] };
  for (const s of SEGS[ch]) { const [px, py, pw, ph] = parts[s]; rect(img, x + px, y + py, pw, ph, v, slant); }
}
// a 5 × 7 font, drawn 5 times bigger (a game HUD's font stand-in)
const FONT = { 0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], 2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], 4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'], 8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'], C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'] };
function text(img, s, x, y, k = 5, gap = 2) {
  for (const ch of s) {
    if (ch === ' ') { x += 4 * k; continue; }
    const rows = FONT[ch];
    rows.forEach((row, ry) => [...row].forEach((bit, rx) => { if (bit === '1') rect(img, x + rx * k, y + ry * k, k, k); }));
    x += (ch === ':' ? 3 : 5) * k + gap * k;
    if (ch === ':') x -= 2 * k;
  }
}

test('recogniser: LED digits (upright, italic, a clock with a colon, dark on light)', () => {
  let img = canvas(200, 60);
  [...'1234'].forEach((c, i) => seg7(img, c, 10 + i * 34, 10));
  assert.equal(O.read(img, { type: '7seg' }).text, '1234');
  img = canvas(200, 60);
  [...'5678'].forEach((c, i) => seg7(img, c, 14 + i * 34, 10));
  assert.equal(O.read(img, { type: '7seg' }).text, '5678');
  img = canvas(200, 60);
  [...'9012'].forEach((c, i) => seg7(img, c, 12 + i * 34, 10));
  assert.equal(O.read(img, { type: '7seg' }).text, '9012');
  // a clock: 12:07 with the two colon dots
  img = canvas(220, 60);
  seg7(img, '1', 10, 10); seg7(img, '2', 44, 10); rect(img, 76, 20, 5, 5); rect(img, 76, 36, 5, 5); seg7(img, '0', 92, 10); seg7(img, '7', 126, 10);
  assert.equal(O.read(img, { type: '7seg' }).text, '12:07');
  // without the colon: four digits become mm:ss when the box is a clock
  img = canvas(200, 60); [...'4500'].forEach((c, i) => seg7(img, c, 10 + i * 34, 10));
  assert.equal(O.read(img, { type: '7seg', clock: true }).text, '45:00');
  // italic display: the slant brings it upright
  img = canvas(220, 60); [...'2048'].forEach((c, i) => seg7(img, c, 16 + i * 40, 10, 0.2));
  assert.equal(O.read(img, { type: '7seg', slant: 0.2 }).text, '2048');
  // dark digits on a light board flip by themselves
  img = canvas(200, 60, 220); [...'36'].forEach((c, i) => seg7(img, c, 20 + i * 34, 10, 0, 15));
  assert.equal(O.read(img, { type: '7seg' }).text, '36');
});

test('recogniser: taught characters (a HUD score, clock and team codes), and a stored picture', () => {
  let glyphs = {};
  const teachOn = (s, region) => { const img = canvas(420, 50); text(img, s, 6, 8); const t = O.teach(img, region, s); assert.ok(t.ok, t.error); glyphs = O.addGlyphs(glyphs, t.glyphs); };
  teachOn('0123456789', { type: 'chars' });
  teachOn('CHE', { type: 'chars' });
  teachOn('TA', { type: 'chars' });
  // a wrong count is refused with the reason
  const bad = O.teach((() => { const i = canvas(100, 50); text(i, '12', 6, 8); return i; })(), { type: 'chars' }, '123');
  assert.equal(bad.ok, false); assert.match(bad.error, /Found 2 characters/);
  const readOf = (s, region) => { const img = canvas(420, 50); text(img, s, 6, 8); return O.read(img, Object.assign({ type: 'chars' }, region), glyphs); };
  assert.equal(readOf('2', {}).text, '2');
  assert.equal(readOf('45:13', { allow: 'clock' }).text, '45:13');
  assert.equal(readOf('9087', { allow: 'clock' }).text, '90:87');
  assert.equal(readOf('CHE', { allow: 'letters' }).text, 'CHE');
  assert.equal(readOf('CHE 3', {}).text, 'CHE 3');
  assert.ok(readOf('CHE', {}).conf > 0.9);
  // something never taught: a ?
  assert.match(readOf('H', { allow: 'digits' }).text, /\?/);
  // a stored picture: the half-time screen, or not
  const ht = canvas(160, 90); rect(ht, 20, 20, 120, 50, 200); text(ht, 'HT', 50, 28);
  const ref = O.reference(ht);
  assert.equal(O.read(ht, { type: 'match', ref, matchText: 'HALF TIME' }).text, 'HALF TIME');
  const game = canvas(160, 90); text(game, '12', 10, 10);
  assert.equal(O.read(game, { type: 'match', ref, matchText: 'HALF TIME' }).text, '');
});

test('score reader on the PC: boxes, {ocr_…} values, a box replacing a sport value in graphics and vMix, going stale', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  await seed(c, team);
  await app.gfx.setFixture('fixture_one');
  const l = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_one', role: 'sport' });
  t.after(() => l.close());
  await until(() => l.state && l.state.sport.setup, 3000, 'sport session');

  assert.equal((await fetch(app.url + '/ocr')).status, 200);
  assert.equal((await client(app.url).get('/api/ocr')).status, 401);
  // a profile with three boxes: home score replaces scoreA, the clock replaces clock_text, one only gives a value
  let r = await c.put('/api/ocr', { active: 'op_venue', profiles: [{ id: 'op_venue', name: 'Venue board', regions: [
    { key: 'home', type: '7seg', rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, replaces: 'scoreA' },
    { key: 'clock', type: '7seg', rect: { x: 0.4, y: 0.1, w: 0.2, h: 0.2 }, replaces: 'clock_text', clock: true },
    { key: 'Home', name: 'Same key twice', type: 'chars', rect: { x: 2, y: -1, w: 5, h: 5 } },
    { key: 'period', type: 'match', rect: { x: 0.1, y: 0.5, w: 0.3, h: 0.2 }, matchText: 'HALF TIME', replaces: 'period' }] }] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const regs = r.data.config.profiles[0].regions;
  assert.deepEqual(regs.map((x) => x.key), ['home', 'clock', 'home_2', 'period']);
  assert.deepEqual(regs[2].rect, { x: 1, y: 0, w: 0.005, h: 1 });
  // the page reports what it read
  r = await c.post('/api/ocr/values', { profile: 'op_venue', values: { home: { v: '17', conf: 0.98 }, clock: '23:41', period: '', nope: '9' } });
  assert.equal(r.status, 200);
  assert.equal((await c.post('/api/ocr/values', { profile: 'op_other', values: { home: '1' } })).status, 409);
  const vals = (await c.get('/live/api/variables')).data.vars;
  assert.equal(vals.find((v) => v.key === 'ocr_home').value, '17');
  assert.equal(vals.find((v) => v.key === 'ocr_home').group, 'Score reader (OCR)');
  assert.equal(vals.find((v) => v.key === 'scoreA').value, '17');                 // replaced
  assert.equal(vals.find((v) => v.key === 'clock_text').value, '23:41');
  // the graphics get it too (built-in score bug data), and vMix
  const d = await l.send('gfx', 'data', { id: 'sport_bug', params: {} });
  assert.deepEqual([(d.data || d).scoreA, (d.data || d).clock_text], ['17', '23:41']);
  const v = (await (await fetch(app.url + '/live/api/vmix/values?keys=scoreA,ocr_clock,period')).json())[0];
  assert.deepEqual([v.scoreA, v.ocr_clock], ['17', '23:41']);
  assert.notEqual(v.period, '');                                                 // an empty read replaces nothing
  // switched off: the values stay, nothing is replaced
  await c.put('/api/ocr', Object.assign({}, (await c.get('/api/ocr')).data.config, { on: false }));
  let vars2 = (await c.get('/live/api/variables')).data.vars;
  assert.equal(vars2.find((x) => x.key === 'scoreA').value, '0');
  assert.equal(vars2.find((x) => x.key === 'ocr_home').value, '17');
  // stale (the reader stopped): nothing from it
  await c.put('/api/ocr', Object.assign({}, (await c.get('/api/ocr')).data.config, { on: true }));
  const st = (await c.get('/api/ocr')).data;
  assert.equal(st.reading, true);
  assert.equal(st.values.home.v, '17');
  const realNow = Date.now; Date.now = () => realNow() + 20000;
  try {
    vars2 = (await c.get('/live/api/variables')).data.vars;
    assert.equal(vars2.find((x) => x.key === 'ocr_home').value, '');
    assert.equal(vars2.find((x) => x.key === 'scoreA').value, '0');
  } finally { Date.now = realNow; }
});
