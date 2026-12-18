'use strict';
// The call sheet of a production, on the server: the same content as the Call sheet page in the app, laid out as
// email sections (the email body) and as a PDF (the attachment). send() emails it to the crew a Producer picks.
const Schema = require('../shared/schema');
const { makePdf, loadImage } = require('./pdf');
const MapPlan = require('../shared/mapplan');
const GAP = 20;                     // space above each section of the call sheet PDF (1.43.1; was 10)
const WxIcons = require('../shared/wxicons');
// "Fri 18 Dec 2026, 14:05" in the production team's time zone (South Africa unless config.timezone says otherwise)
const stamp = (t, tz) => { try { return new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz || 'Africa/Johannesburg' }).replace(/ at /, ', '); } catch { return new Date(t).toISOString().slice(0, 16).replace('T', ' '); } };
const { fail, log } = require('./util');

const shortDate = (iso) => { const t = new Date(String(iso) + 'T12:00:00Z'); return isNaN(t) ? String(iso || '') : t.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const longDate = (iso) => { const t = new Date(String(iso) + 'T12:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') && !isNaN(t) ? t.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : String(iso || ''); };
const full = (m) => [m.name, m.surname].filter(Boolean).join(' ');
const up = (s) => String(s || '').toUpperCase();
const okEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());

function makeCallsheet(app) {
  const get = async (id) => { const d = id ? await app.store.get(id) : null; return d && !d.deleted ? d.data : null; };

  // the weather forecast at the venue for each day of the production (1.26.1): OpenWeatherMap through the team's key,
  // about a week ahead – further ahead the sheet says from when it is there. Never stops the sheet.
  async function forecast(prod) {
    const p = prod.data || {}, out = { rows: [], note: '' };
    if (!app.weather || !/^\d{4}-\d{2}-\d{2}$/.test(p.date || '')) return out;
    let venueId = p.venue && (await get(p.venue)) ? p.venue : '';
    if (!venueId) for (const r of p.fixtures || []) { const f = r.fixture ? await app.store.get(r.fixture) : null; if (f && !f.deleted) { venueId = await app.weather.venueOfFixtureAsync(f); if (venueId) break; } }
    if (!venueId) return out;
    const { dirOf, clock } = require('./weather');
    const n = Math.min(7, Math.max(1, Number(p.days) || 1));
    for (let i = 0; i < n; i++) {
      const date = new Date(Date.parse(p.date + 'T12:00:00Z') + i * 86400e3).toISOString().slice(0, 10);
      const r = await app.weather.forecast(prod.team, venueId, date).catch((e) => ({ reason: e.message }));
      if (!r.day) {
        if (i === 0 && r.reason === 'too far ahead') out.note = `The weather forecast is added from ${shortDate(new Date(Date.parse(date + 'T12:00:00Z') - 7 * 86400e3).toISOString().slice(0, 10))} (about a week before).`;
        else if (i === 0 && !['past', 'no venue or date'].includes(r.reason)) log('Call sheet weather:', r.reason);
        continue;
      }
      const d = r.day;
      out.rows.push({ date, day: shortDate(date), sky: d.desc || '', temp: d.min !== null && d.max !== null ? `${d.min}° – ${d.max}°` : '',
        rain: d.pop !== null ? `${d.pop}%${d.rainMm ? ' · ' + d.rainMm + ' mm' : ''}` : '', wind: d.windKmh !== null ? `${d.windKmh} km/h ${dirOf(d.windDeg)}${d.gustKmh ? ' (gusts ' + d.gustKmh + ')' : ''}`.trim() : '',
        sun: d.sunrise && d.sunset ? `${clock(d.sunrise, r.tz)} – ${clock(d.sunset, r.tz)}` : '', uv: d.uvi !== null && d.uvi !== undefined ? String(d.uvi) : '', icon: d.icon || '',
        kind: WxIcons.kind(d.icon), windDeg: d.windDeg === null || d.windDeg === undefined ? null : Number(d.windDeg), windShort: d.windKmh !== null ? `${d.windKmh} km/h ${dirOf(d.windDeg)}`.trim() : '', gust: d.gustKmh ? `gusts ${d.gustKmh}` : '', rainPct: d.pop !== null ? `${d.pop}%` : '', rainMm: d.rainMm ? `${d.rainMm} mm` : '' });
    }
    if (out.rows.length) { out.note = ''; out.at = Date.now(); out.atText = 'Forecast as at ' + stamp(out.at, (app.config || {}).timezone); }
    return out;
  }

  // everything on the sheet, as plain values
  async function build(prod, { fresh } = {}) {
    const p = prod.data, team = prod.team;
    const org = (await get(team)) || {}, venue = (await get(p.venue)) || {};
    const people = new Map();
    const person = async (id) => { if (!id) return {}; if (!people.has(id)) people.set(id, (await get(id)) || {}); return people.get(id); };
    const fx = [];
    for (const r of p.fixtures || []) { const f = await get(r.fixture); if (f) fx.push(f); }
    const comps = [];
    for (const f of fx) { const c = await get(f.competition); if (c && c.name && !comps.includes(c.name)) comps.push(c.name); }
    const event = p.event || comps.join(', ') || p.type || '';
    const fixtureLine = fx.map((f) => String(f.name || f.autoName || '').replace(/\s*\([^)]*\)$/, '')).filter(Boolean).join('  ·  ');

    const contacts = [];
    for (const c of p.contacts || []) { if (!(c.title || c.name || c.crewMember)) continue; const m = await person(c.crewMember); contacts.push({ title: c.title || 'Contact', name: c.name || full(m), phone: c.phone || m.phone || '', email: m.email || '', crewMember: c.crewMember || '' }); }

    const roleName = new Map();
    const groups = [];
    for (const r of p.crew || []) {
      if (!(r.role || r.crewMember)) continue;
      if (r.role && !roleName.has(r.role)) roleName.set(r.role, ((await get(r.role)) || {}).name || '');
      const m = await person(r.crewMember);
      const k = r.location || '';
      let g = groups.find((x) => x.name === k); if (!g) { g = { name: k, rows: [] }; groups.push(g); }
      g.rows.push({ crewMember: r.crewMember || '', role: roleName.get(r.role) || 'Crew', name: full(m), phone: m.phone || '', email: m.email || '', call: r.callTime || '', tx: r.productionTime || p.txTime || '', location: k, confirmed: !!r.confirmed });
    }
    const where = { Venue: venue.city || venue.name || '', Gallery: p.remoteStudio ? (String(p.remoteStudioAddress || '').split(',').slice(-2, -1)[0] || '').trim() : '' };
    for (const g of groups) g.where = where[g.name] || '';

    const info = String(p.crewNotes || '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^([^:]{2,40}):\s*(.+)$/.exec(x); return m ? [m[1], m[2]] : ['', x]; });
    const equipment = [];
    for (const r of p.equipment || []) { const it = await get(r.item); if (!it) continue; const cat = it.category || 'Other'; let e = equipment.find((x) => x[0] === cat); if (!e) { e = [cat, []]; equipment.push(e); } e[1].push(`${r.quantity || 1} × ${it.name}${r.notes ? ' (' + r.notes + ')' : ''}`); }
    const rundown = Schema.rundownTimes(p.rundown || [], '').map((r, i) => ({ n: i + 1, time: r.startText, content: r.content || '', description: r.description || '', source: r.source || '', audio: r.audio || '', graphics: r.graphics || '', duration: r.duration ? Schema.fmtDuration(Schema.parseDuration(r.duration)) : '', color: r.color || '' }));

    let logo = null;
    if (org.image) { try { const img = await app.store.get(org.image); if (img && !img.deleted) logo = loadImage(await app.blobs.get(img)); } catch { logo = null; } }

    const autoName = venue.name && p.date && p.name === `${venue.name} – ${p.date}`;
    const nearby = app.nearby ? await app.nearby.forProduction(prod, { fresh }) : { categories: [] };   // near the venue + the map (1.41.0)
    return {
      id: prod.id, team, orgName: org.name || 'Production', name: p.name || 'Production', date: p.date || '', dateText: p.date ? longDate(p.date) + (Number(p.days) > 1 ? ` (${p.days} days)` : '') : '',
      number: p.number || '',
      details: [['Production no.', p.number || ''], ['Date', p.date ? longDate(p.date) + (Number(p.days) > 1 ? ` (${p.days} days)` : '') : ''], ['Production', !fx.length || !autoName ? p.name : ''], ['Event', event], ['Fixture', fixtureLine],
        ['Venue', [venue.name, venue.city].filter(Boolean).join(', ')], ['Venue address', venue.address || ''], ['Remote studio', [p.remoteStudio, p.remoteStudioAddress].filter(Boolean).join(', ')], ['TX time', p.txTime || '']].filter((r) => r[1]),
      contacts, groups, description: p.description || '', info,
      hospitals: (p.hospitals || []).filter((x) => x.name).map((x) => ({ name: x.name, area: x.area || '', phone: x.phone || '' })),
      equipment, rundown, logo, weather: await forecast(prod),
      nearby, map: nearby.categories.length && app.nearby ? await app.nearby.mapFor(nearby).catch(() => null) : null,
      company: [org.address, org.phone, org.email, org.website].filter(Boolean).join('  ·  '),
    };
  }

  // near the venue (1.41.0): the emergency part first (numbers, hospitals, police / fire / ambulance), then the rest
  const cat = (n, id) => ((n && n.categories) || []).find((c) => c.id === id) || { items: [] };
  const where = (x) => [x.kind, `${x.km} km`, x.open, x.phone, x.address].filter(Boolean).join('  ·  ');
  function nearSections(n) {
    if (!n || !(n.categories || []).some((c) => c.items.length)) return [];
    const emerg = [...(n.numbers ? [['Emergency numbers', n.numbers]] : []), ...cat(n, 'hospital').items.map((x) => [x.name + (x.emergency ? ' (24h emergency)' : ''), where(x)]), ...cat(n, 'emergency').items.map((x) => [x.name, where(x)])];
    const rest = [];
    for (const id of ['fuel', 'atm', 'stay', 'food']) { const c = cat(n, id); if (c.items.length) { rest.push(Object.assign([up(c.label), ''], { mine: true })); for (const x of c.items) rest.push([x.name, where(x)]); } }
    return [{ heading: 'Emergency near the venue', rows: emerg }, { heading: `Near the venue (within ${n.radius} km)`, rows: rest }];
  }
  function nearPdf(doc, n) {
    if (!n || !(n.categories || []).some((c) => c.items.length)) return;
    const row = (x) => ({ cells: [[{ text: String(x.n || ''), bold: true }], [{ text: x.name, bold: true }, ...(x.kind || x.emergency || x.open ? [{ text: '\n' + [x.kind, x.emergency ? '24h emergency' : '', x.open].filter(Boolean).join(' · ') }] : [])], `${x.km} km`, x.phone, x.address] });
    const cols = [{ label: '#', w: 0.45, align: 'center' }, { label: 'Name', w: 3.2 }, { label: 'Distance', w: 1, align: 'center' }, { label: 'Phone', w: 1.8 }, { label: 'Address', w: 3 }];
    const em = [...cat(n, 'hospital').items, ...cat(n, 'emergency').items];
    if (em.length || n.numbers) {
      doc.heading('Emergency near the venue', { before: GAP, color: '#c62828' });
      if (n.numbers) doc.para([{ text: 'Emergency numbers: ', bold: true }, { text: n.numbers }], { size: 8.5, after: 3 });
      if (em.length) doc.table(cols, em.map(row), { size: 8, pad: 3, headFill: '#c62828' });
    }
    const rows = [];
    for (const id of ['fuel', 'atm', 'stay', 'food']) { const c = cat(n, id); if (!c.items.length) continue; rows.push({ span: true, fill: '#e3f6ec', cells: [[{ text: up(c.label), bold: true }]] }); for (const x of c.items) rows.push(row(x)); }
    if (rows.length) { doc.heading(`Near the venue (within ${n.radius} km)`, { before: GAP }); doc.table(cols, rows, { size: 8, pad: 3 }); }
    doc.para(`From OpenStreetMap${n.at ? ' (' + new Date(n.at).toISOString().slice(0, 10) + ')' : ''}. Distances are in a straight line from the venue${(n.categories || []).some((c) => c.wider) ? `; hospitals and emergency services up to ${n.wideKm} km away when none is closer` : ''}. Check opening hours before you go.`, { size: 7.5, color: '#777777', after: 2 });
  }

  // a weather icon (shared/wxicons.js) at x, top, size points
  function icon(doc, name, x, top, size, deg) {
    const s = size / 24, X = (v) => x + v * s, Y = (v) => top - v * s;
    for (const sh of WxIcons.shapes(name, deg)) {
      if (sh.c) doc.circle(X(sh.c[0]), Y(sh.c[1]), sh.c[2] * s, sh.fill);
      else if (sh.p) doc.poly(sh.p.map((q) => [X(q[0]), Y(q[1])]), sh.fill);
      else doc.line(X(sh.l[0]), Y(sh.l[1]), X(sh.l[2]), Y(sh.l[3]), sh.stroke, sh.w * s);
    }
  }
  // the weather (1.41.0): a row a day with icons – the sky, rain (drop), wind (arrow to where it blows), sunrise – and
  // when the forecast was taken
  function weatherPdf(doc, wx) {
    const L = doc.left, W = doc.width, RH = 22, cols = [0.07, 0.15, 0.26, 0.13, 0.13, 0.15, 0.11].map((f) => f * W);
    const xs = cols.reduce((a, w, i) => (a.push(i ? a[i - 1] + cols[i - 1] : L), a), []);
    doc.heading('Weather forecast at the venue', { before: 10, color: '#1f4e9c' });
    doc.ensure(16 + RH * wx.rows.length + 14);
    let top = doc.y;
    doc.rect(L, top, W, 15, '#1f4e9c');
    ['', 'Day', 'Sky', 'Temp', 'Rain', 'Wind', 'Sun'].forEach((h, i) => { if (h) doc.text(xs[i] + 4, top - 10.5, h, { size: 7.5, bold: true, color: '#ffffff' }); });
    top -= 15;
    wx.rows.forEach((w, i) => {
      if (i % 2) doc.rect(L, top, W, RH, '#f3f6fb');
      const mid = top - RH / 2;
      icon(doc, w.kind || 'cloudy', xs[0] + (cols[0] - 19) / 2, mid + 9.5, 19);
      doc.text(xs[1] + 4, mid - 3, w.day, { size: 8.5, bold: true });
      doc.text(xs[2] + 4, mid - 3, w.sky, { size: 8 });
      doc.text(xs[3] + 4, mid - 3, w.temp, { size: 8, bold: true });
      if (w.rainPct) { icon(doc, 'drop', xs[4] + 2, mid + 5, 10); doc.text(xs[4] + 17, mid + 0.5, w.rainPct, { size: 8, bold: true }); if (w.rainMm) doc.text(xs[4] + 17, mid - 7, w.rainMm, { size: 6.5, color: '#555555' }); }
      if (w.windShort) { icon(doc, 'wind', xs[5] + 2, mid + 5, 10, w.windDeg); doc.text(xs[5] + 17, mid + 0.5, w.windShort, { size: 8, bold: true }); if (w.gust) doc.text(xs[5] + 17, mid - 7, w.gust, { size: 6.5, color: '#555555' }); }
      if (w.sun) { icon(doc, 'sunrise', xs[6] + 1, mid + 5, 10); doc.text(xs[6] + 15, mid - 3, w.sun.replace(/\s*–\s*/, '–'), { size: 7.5 }); }
      doc.hline(L, L + W, top - RH, '#dddddd');
      top -= RH;
    });
    doc.y = top - 3;
    doc.para(wx.atText || '', { size: 7.5, color: '#777777', after: 2 });
  }

  // the small map at the bottom (1.41.0): OpenStreetMap tiles, the venue and every numbered place
  function mapPdf(doc, m) {
    if (!m || !m.tiles.length) return;
    const k = doc.width / m.w, H = m.h * k, L = doc.left;
    doc.ensure(H + 40);
    doc.heading('Map', { before: GAP });
    const top = doc.y;
    doc.clip(L, top, doc.width, H, () => {
      for (const t of m.tiles) doc.imageAt(t.img, L + t.left * k, top - t.top * k, t.size * k + 0.4, t.size * k + 0.4);
      // a scale bar bottom left
      const sb = MapPlan.scaleBar(m.kmPerPx, m.w), bw = sb.px * k;
      doc.rect(L + 6, top - H + 22, bw + 12, 17, '#ffffff');
      doc.hline(L + 12, L + 12 + bw, top - H + 9, '#111111', 1.5);
      doc.text(L + 12, top - H + 12.5, sb.label, { size: 6.5, bold: true, color: '#111111' });
      const v = m.points[0], vx = L + v.x * k, vy = top - v.y * k;
      doc.circle(vx, vy, 8, '#111111', '#00ff82', 2.5);
      doc.rect(vx + 11, vy + 7, doc.widthOf('VENUE', true, 7.5) + 8, 12, '#111111');
      doc.text(vx + 15, vy - 2, 'VENUE', { size: 7.5, bold: true, color: '#00ff82' });
      for (const p of m.points.slice(1).reverse()) {
        const x = L + p.x * k, y = top - p.y * k;
        doc.circle(x, y, 6.5, MapPlan.COLORS[p.cat] || '#333333', '#ffffff', 1.2);
        const s = String(p.n || ''), sz = s.length > 1 ? 6 : 7;
        doc.text(x - doc.widthOf(s, true, sz) / 2, y - sz * 0.36, s, { size: sz, bold: true, color: '#ffffff' });
      }
    });
    doc.strokeRect(L, top, doc.width, H, '#999999', 0.75);
    doc.y = top - H - 4;
    const legend = [['hospital', 'Hospital'], ['emergency', 'Emergency services'], ['fuel', 'Petrol'], ['atm', 'ATM'], ['stay', 'Accommodation'], ['food', 'Restaurant']].filter(([c]) => m.points.some((p) => p.cat === c));
    let lx = L; const ly = doc.y - 7;
    for (const [c, l] of legend) { doc.circle(lx + 4, ly + 2.5, 3.5, MapPlan.COLORS[c]); doc.text(lx + 10, ly, l, { size: 7.5, color: '#333333' }); lx += 18 + doc.widthOf(l, false, 7.5); }
    doc.y = ly - 6;
    doc.para('Map © OpenStreetMap contributors. The numbers match the lists above.', { size: 7, color: '#777777', after: 2 });
  }

  // the email body: sections for mail.layout; `me` = the crew member it goes to (their rows in bold)
  function sections(cs, me) {
    const crewRows = [];
    for (const g of cs.groups) {
      if (g.name || cs.groups.length > 1) crewRows.push(Object.assign([up(g.name || 'Crew') + (g.where ? ` (${g.where})` : ''), '', '', '', ''], { mine: true }));
      for (const r of g.rows) { const row = [r.role, r.name || 'To be confirmed', r.phone, r.call ? 'Call ' + r.call : '', r.tx ? 'TX ' + r.tx : '']; if (me && r.crewMember === me) row.mine = true; crewRows.push(row); }
    }
    return [
      { heading: `${cs.orgName} call sheet`, rows: cs.details },
      { heading: 'Key contacts', rows: cs.contacts.map((c) => [c.title, [c.name, c.phone].filter(Boolean).join('  ')]) },
      { heading: 'Weather forecast at the venue', rows: cs.weather.rows.map((w) => [w.day, [w.sky, w.temp, w.rain ? 'rain ' + w.rain : '', w.wind ? 'wind ' + w.wind : '', w.sun ? 'sun ' + w.sun : ''].filter(Boolean).join('  ·  ')]) },
      { heading: 'Crew', rows: crewRows },
      { heading: 'Additional information', rows: [...(cs.description ? [['', cs.description]] : []), ...cs.info] },
      { heading: 'Emergency: nearest hospitals', rows: cs.hospitals.map((x) => [x.name, [x.area, x.phone].filter(Boolean).join('  ·  ')]) },
      ...nearSections(cs.nearby),
      { heading: 'Equipment', rows: cs.equipment.map(([c, items]) => [c, items.join(', ')]) },
      { heading: 'Rundown', rows: cs.rundown.map((r) => [String(r.n), r.time, [up(r.content), up(r.description)].filter(Boolean).join(' – '), [r.source, r.audio, r.graphics].filter(Boolean).map(up).join(' / '), r.duration]) },
    ];
  }

  // the PDF: laid out like the printed call sheet
  function pdf(cs) {
    const doc = makePdf({ title: `${cs.orgName} call sheet – ${cs.name}`, footer: [cs.orgName, cs.company].filter(Boolean).join('  ·  ') });
    const L = doc.left, top = doc.y;
    // header: title and details on the left, logo on the right
    const logoW = cs.logo ? 130 : 0;
    const colW = doc.width - logoW - (logoW ? 14 : 0);
    if (cs.logo) doc.image(cs.logo, L + doc.width - logoW, top, logoW, 70);
    doc.para([{ text: `${up(cs.orgName)} CALL SHEET`, bold: true }], { size: 16, width: colW, after: 6 });
    for (const [k, v] of cs.details) doc.para([{ text: k + ': ', bold: true }, { text: v }], { size: 9, width: colW, after: 1 });
    for (const c of cs.contacts) doc.para([{ text: c.title + ': ', bold: true }, { text: [c.name, c.phone].filter(Boolean).join('  ') }], { size: 9, width: colW, after: 1 });
    if (cs.logo && doc.y > top - 76) doc.y = top - 76;
    doc.space(8);

    if (cs.weather.rows.length) weatherPdf(doc, cs.weather);
    // the crew stand out (1.43.1): a bigger heading and table; everything else on the sheet is a little smaller
    doc.heading('Crew', { before: GAP + 2, size: 13.5 });
    const rows = [];
    for (const g of cs.groups) {
      if (g.name || cs.groups.length > 1) rows.push({ span: true, fill: '#e3f6ec', cells: [[{ text: up(g.name || 'Crew'), bold: true }, { text: g.where ? `  (${g.where})` : '' }]] });
      for (const r of g.rows) rows.push({ cells: [[{ text: r.role, bold: true }], r.name || 'To be confirmed', r.phone, r.call, r.tx] });
    }
    if (rows.length) doc.table([{ label: 'Role', w: 3 }, { label: 'Name', w: 3 }, { label: 'Contact', w: 2.2 }, { label: 'Call time', w: 1.3, align: 'center' }, { label: 'TX time', w: 1.3, align: 'center' }], rows, { size: 11, pad: 5 });
    else doc.para('No crew booked yet.', { color: '#666666' });

    if (cs.description || cs.info.length) {
      doc.heading('Additional information', { before: GAP });
      if (cs.description) doc.para(cs.description, { size: 9 });
      for (const [k, v] of cs.info) doc.para(k ? [{ text: k + ': ', bold: true }, { text: v }] : v, { size: 9 });
    }
    if (cs.hospitals.length) {
      doc.heading('Emergency: nearest hospitals', { before: GAP, color: '#c62828' });
      doc.table([{ label: 'Hospital', w: 3 }, { label: 'Area', w: 2 }, { label: 'Phone', w: 2 }], cs.hospitals.map((x) => ({ cells: [[{ text: x.name, bold: true }], x.area, x.phone] })), { size: 8.5, headFill: '#c62828' });
    }
    nearPdf(doc, cs.nearby);
    if (cs.equipment.length) {
      doc.heading('Equipment', { before: GAP });
      for (const [c, items] of cs.equipment) doc.para([{ text: c + ': ', bold: true }, { text: items.join(', ') }], { size: 9 });
    }
    mapPdf(doc, cs.map);
    if (cs.rundown.length) {
      doc.heading('Rundown', { before: GAP });
      doc.table([{ label: '#', w: 0.5, align: 'center' }, { label: 'Time', w: 1.2, align: 'center' }, { label: 'Content', w: 4 }, { label: 'Source', w: 1.5 }, { label: 'Sound', w: 1.5 }, { label: 'Graphics', w: 1.6 }, { label: 'Duration', w: 1.2, align: 'center' }],
        cs.rundown.map((r) => ({ fill: /^#?[0-9a-f]{6}$/i.test(r.color) ? r.color : '', cells: [String(r.n), r.time, [{ text: up(r.content), bold: true }, ...(r.description ? [{ text: '\n' + up(r.description) }] : [])], up(r.source), up(r.audio), up(r.graphics), r.duration] })),
        { size: 7.5, headFill: '#1f4e9c' });
    }
    return doc.finish();
  }

  const fileName = (cs) => `Call sheet - ${cs.name}${cs.date && !cs.name.includes(cs.date) ? ' - ' + cs.date : ''}.pdf`.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 120);

  // who can get it: the crew (and key contacts picked from the crew list), one entry per person
  function recipients(cs) {
    const out = new Map();
    for (const g of cs.groups) for (const r of g.rows) {
      if (!r.crewMember) continue;
      const cur = out.get(r.crewMember);
      if (cur) { if (!cur.roles.includes(r.role)) cur.roles.push(r.role); cur.confirmed = cur.confirmed || r.confirmed; continue; }
      out.set(r.crewMember, { crewMember: r.crewMember, name: r.name, email: r.email, roles: [r.role], call: r.call, location: r.location, confirmed: r.confirmed, contact: false });
    }
    for (const c of cs.contacts) if (c.crewMember && !out.has(c.crewMember)) out.set(c.crewMember, { crewMember: c.crewMember, name: c.name, email: c.email, roles: [c.title], call: '', location: '', confirmed: false, contact: true });
    return [...out.values()];
  }

  // email the call sheet. to: crew member ids; extra: more addresses; note: a line from the Producer
  async function send(prod, { to = [], extra = [], note = '' } = {}, by) {
    if (!app.mail.enabled()) fail(400, 'Email is not set up on this website yet (Settings → My account → Send me a test email shows what is missing).');
    const cs = await build(prod);
    const list = recipients(cs);
    const picked = new Set((Array.isArray(to) ? to : []).map(String));
    const people = list.filter((r) => picked.has(r.crewMember));
    const skipped = people.filter((r) => !okEmail(r.email)).map((r) => ({ name: r.name, why: 'no email address on their crew record' }));
    const targets = people.filter((r) => okEmail(r.email)).map((r) => ({ email: r.email.trim(), name: r.name, crewMember: r.crewMember, row: r }));
    for (const e of (Array.isArray(extra) ? extra : String(extra || '').split(/[\s,;]+/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 30)) {
      if (!okEmail(e)) { skipped.push({ name: e, why: 'not an email address' }); continue; }
      if (!targets.some((t) => t.email.toLowerCase() === e.toLowerCase())) targets.push({ email: e, name: '', crewMember: '' });
    }
    if (!targets.length) fail(400, skipped.length ? 'None of the people picked has an email address. Add one on their crew record.' : 'Pick who gets the call sheet');
    const attachment = { filename: fileName(cs), content: pdf(cs), contentType: 'application/pdf' };
    const byName = (by && by.data && (by.data.name || by.data.email)) || '';
    const base = String(app.config.adminUrl || app.config.publicUrl || '').replace(/\/+$/, '');
    let sent = 0;
    const failed = [];
    for (const t of targets) {
      const r = t.row;
      const lines = [
        `${t.name ? 'Hi ' + t.name.split(' ')[0] + ', here' : 'Here'} is the call sheet for ${cs.name}${cs.dateText ? ' on ' + cs.dateText : ''}. It is also attached as a PDF.`,
        r && (r.roles.length || r.call) ? `You: ${[r.roles.join(', '), r.location, r.call && 'call time ' + r.call].filter(Boolean).join(' · ')}.` : '',
        note ? String(note).slice(0, 1000) : '',
        byName ? `Sent by ${byName}.` : ''].filter(Boolean);
      const res = await app.mail.send(t.email, {
        kind: 'callsheet', subject: `Call sheet: ${cs.name}${cs.dateText ? ' – ' + cs.dateText : ''}`, title: `Call sheet: ${cs.name}`, lines, sections: sections(cs, t.crewMember),
        // crew answer straight from the email (no sign-in): I'm in / Can't make it
        buttons: t.crewMember && app.crewtools ? await app.crewtools.respondLinks(cs.id, t.crewMember).then((l) => (l ? [{ url: l.yes, label: '✓ I\'m in' }, { url: l.no, label: '✗ Can\'t make it' }] : [])).catch(() => []) : [],
        attachments: [attachment], footer: `Sent from ${app.mail.brand ? app.mail.brand() : 'RegemarkFP'} because you are on the crew of ${cs.name}.` });
      if (res.sent) sent++; else failed.push({ name: t.name || t.email, why: res.error || 'could not be sent' });
      if (app.push && !app.isLocal) app.push.send([t.email], { kind: 'callsheet', title: `Call sheet: ${cs.name}`, body: [cs.dateText, r && r.call && 'call ' + r.call].filter(Boolean).join(' · '), url: base ? `${base}/app/#/callsheet/${cs.id}` : '' }).catch(() => {});
    }
    log(`Call sheet for ${cs.name} emailed to ${sent} of ${targets.length}${byName ? ' by ' + byName : ''}.`);
    return { sent, failed, skipped, file: attachment.filename };
  }

  // the sheet for the Call sheet page (1.42.0): the same content as the PDF, as plain JSON (no pictures: the page shows
  // the logo itself and the map tiles from OpenStreetMap)
  function view(cs) {
    const { logo, map, ...rest } = cs;
    return Object.assign(rest, { hasLogo: !!logo, map: map ? { w: map.w, h: map.h, kmPerPx: map.kmPerPx, points: map.points, tiles: map.tiles.map(({ z, x, y, left, top, size }) => ({ z, x, y, left, top, size })) } : null });
  }

  return { forecast, build, view, sections, pdf, recipients, send, fileName };
}

module.exports = { makeCallsheet };
