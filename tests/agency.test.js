'use strict';
// 1.63.0: the agency workflow – deliverables through Script … Review, the client approving or asking for changes on
// their client page (rounds of changes, an extra round), reminders for late invoices and unsigned quotes, "Needs you".
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('deliverables, the client review, reminders and Needs you (1.63.0)', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://site.example', verse: false, mail: { provider: 'test', from: 'RFP <rfp@example.com>' },
    mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), anon = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Alex Demo', email: 'admin@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Demo Productions' })).data.id;
  const q = `?team=${team}`;
  const put = async (type, id, data) => { const x = await admin.put(`/api/docs/${type}/${id}${q}`, { data }); assert.equal(x.status, 200, type + ' ' + JSON.stringify(x.data)); return x.data.doc; };
  const mails = (to) => app.mail.outbox.filter((m) => m.to.includes(to));

  // ---- deliverables get ids and a step; the client's answers are the server's
  let p = await put('production', 'production_1', { name: 'Demo Gala', date: '2026-12-05', clientEmail: 'client@example.com', revisionRounds: 1,
    deliverables: [{ title: 'Highlights', stage: 'Edit', link: 'https://example.com/v1' }, { title: 'Interviews', stage: 'Nope' }] });
  const [d1, d2] = p.data.deliverables;
  assert.match(d1.id, /^dlv_[0-9a-f]{12}$/); assert.equal(d2.stage, 'Script', 'an unknown step becomes Script');
  // a form open from before keeps the ids (same title), and cannot write reviews
  p = await put('production', 'production_1', { ...p.data, deliverables: [{ title: 'Highlights', stage: 'Edit', link: 'https://example.com/v1' }, { title: 'Interviews', stage: 'Script' }], reviews: { [d1.id]: { state: 'approved' } } });
  assert.deepEqual(p.data.deliverables.map((r) => r.id), [d1.id, d2.id]);
  assert.equal(p.data.reviews, undefined);

  // ---- to Review: the client gets an email with their page
  p = await put('production', 'production_1', { ...p.data, deliverables: p.data.deliverables.map((r) => (r.id === d1.id ? { ...r, stage: 'Review' } : r)) });
  await new Promise((r) => setTimeout(r, 300));
  const ready = mails('client@example.com').find((m) => /ready to review/.test(m.subject));
  assert.ok(ready, 'the client is told');
  const key = (await app.store.get('production_1')).data.clientKey;
  assert.ok(key && JSON.stringify(ready).includes('/client/' + key));
  let view = (await anon.get('/api/client/' + key)).data.deliverables;
  assert.deepEqual([view.total, view.rounds, view.list[0].review, view.list[0].link, view.list[1].link], [2, 1, true, 'https://example.com/v1', ''], 'a link only once it is ready');

  // ---- changes: a note is needed; the first round is included, the second is extra
  const rv = (id, b) => anon.post(`/api/client/${key}/review/${id}`, b);
  assert.equal((await rv(d1.id, { action: 'changes', note: '' })).status, 400);
  assert.equal((await rv(d2.id, { action: 'approve' })).status, 409, 'not ready yet');
  let r = (await rv(d1.id, { action: 'changes', note: 'Shorter intro', name: 'Sam Client' })).data;
  assert.deepEqual([r.used, r.extra], [1, false]);
  let cur = (await app.store.get('production_1')).data;
  assert.equal(cur.deliverables[0].stage, 'Edit', 'back to Edit');
  assert.ok(mails('admin@example.com').some((m) => /Changes asked: Highlights/.test(m.subject)), 'the team hears about it');
  // the Studio's Needs you shows it
  let needs = (await admin.get('/api/needs' + q)).data.items;
  assert.ok(needs.some((x) => x.kind === 'changes' && /Shorter intro/.test(x.sub)));
  // back to Review, changes again: an extra round
  await put('production', 'production_1', { ...cur, deliverables: cur.deliverables.map((x) => (x.id === d1.id ? { ...x, stage: 'Review' } : x)) });
  r = (await rv(d1.id, { action: 'changes', note: 'Different music' })).data;
  assert.deepEqual([r.used, r.extra], [2, true]);
  cur = (await app.store.get('production_1')).data;
  await put('production', 'production_1', { ...cur, deliverables: cur.deliverables.map((x) => (x.id === d1.id ? { ...x, stage: 'Review' } : x)) });
  assert.equal((await rv(d1.id, { action: 'approve', name: 'Sam Client' })).status, 200);
  view = (await anon.get('/api/client/' + key)).data.deliverables;
  assert.deepEqual([view.approved, view.list[0].stage, view.list[0].used, view.list[0].history.length], [1, 'Approved', 2, 3]);
  assert.equal((await rv(d1.id, { action: 'approve' })).status, 409, 'approved already');

  // ---- reminders: an overdue invoice and a quote not signed
  await admin.put(`/api/billing${q}`, { legalName: 'Demo Productions', bank: 'Demo Bank\nAccount 000' });
  const inv = (await admin.post(`/api/productions/production_1/invoices${q}`, { kind: 'invoice' })).data.doc;
  assert.equal((await admin.post(`/api/invoices/${inv.id}/remind${q}`, {})).status, 400, 'a draft gets no reminder');
  await admin.post(`/api/invoices/${inv.id}/send${q}`, {});
  await admin.put(`/api/invoices/${inv.id}${q}`, { due: '2026-01-10' });
  const quote = (await admin.post(`/api/productions/production_1/invoices${q}`, { kind: 'quote' })).data.doc;
  await admin.post(`/api/invoices/${quote.id}/send${q}`, {});
  const qd = await app.store.get(quote.id);
  await app.save(team, 'invoice', quote.id, { ...qd.data, sentAt: Date.now() - 4 * 86400e3 }, '');
  needs = (await admin.get('/api/needs' + q)).data.items;
  assert.ok(needs.some((x) => x.kind === 'invoice' && x.remind === inv.id && /late/.test(x.title)));
  assert.ok(needs.some((x) => x.kind === 'quote' && x.remind === quote.id && /hasn't signed/.test(x.title)));
  const n0 = mails('client@example.com').length;
  const sent = await admin.post(`/api/invoices/${inv.id}/remind${q}`, {});
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const last = mails('client@example.com').slice(n0)[0];
  assert.match(last.subject, /^Reminder: invoice RFPINV\d+ .* overdue/);
  assert.equal((await app.store.get(inv.id)).data.reminders.length, 1);
  // automatic reminders: off until the billing details say so; then the quote (4 days) gets one, the invoice not again within 2 days
  await app.invoices.autoReminders();
  assert.equal(mails('client@example.com').length, n0 + 1);
  await admin.put(`/api/billing${q}`, { remindInvoices: true, remindQuotes: true });
  await app.invoices.autoReminders();
  const auto = mails('client@example.com').slice(n0 + 1);
  assert.deepEqual(auto.map((m) => /quote/i.test(m.subject)), [true]);
  assert.equal((await app.store.get(quote.id)).data.reminders[0].auto, true);

  // ---- the requests board's moves are ordinary saves; the portal counts what is waiting for review
  await put('booking', 'booking_1', { name: 'Jordan Demo', email: 'jordan@example.com', status: 'New', service: 'Live stream' });
  needs = (await admin.get('/api/needs' + q)).data.items;
  assert.ok(needs.some((x) => x.kind === 'booking' && /Jordan Demo/.test(x.title)));
  // only Producers and Admins see it
  assert.equal((await anon.get('/api/needs' + q)).status, 401);
});

test('live broadcasts: sign-offs before air, the Broadcast board, the recording, Needs you (1.64.0)', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://site.example', verse: false, mail: { provider: 'test', from: 'RFP <rfp@example.com>' },
    mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), anon = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Alex Demo', email: 'admin@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Demo Productions' })).data.id;
  const q = `?team=${team}`;
  const put = async (type, id, data) => { const x = await admin.put(`/api/docs/${type}/${id}${q}`, { data }); assert.equal(x.status, 200, type + ' ' + JSON.stringify(x.data)); return x.data.doc; };
  const day = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
  const board = async () => Object.fromEntries((await admin.get('/api/broadcasts' + q)).data.list.map((b) => [b.id, b]));

  await put('crewMember', 'crewMember_a', { name: 'Crew', surname: 'One', email: 'crew@example.com' });
  await put('equipment', 'equipment_cam', { name: 'Camera kit' });
  let p = await put('production', 'production_live', { name: 'Demo Final', date: day(2), clientEmail: 'client@example.com',
    signoffs: [{ title: 'Graphics look', stage: 'Preparing' }, { title: 'Sponsor adverts' }], deliverables: [{ title: 'Full recording', stage: 'Script' }] });
  assert.deepEqual(p.data.signoffs.map((r) => r.stage), ['Preparing', 'Preparing']);
  const [s1, s2] = p.data.signoffs;
  // Planning: not confirmed; everything missing shows
  let b = (await board()).production_live;
  assert.equal(b.stage, 'Planning');
  assert.deepEqual(b.checks.filter((c) => !c.ok).map((c) => c.key), ['client', 'crew', 'kit', 'callsheet', 'signoff']);
  // Needs you: in 2 days with things missing
  let needs = (await admin.get('/api/needs' + q)).data.items;
  assert.ok(needs.some((x) => x.kind === 'live' && /Demo Final in 2 days/.test(x.title) && /Sign-off waiting: Graphics look, Sponsor adverts/.test(x.sub)));
  // confirmed → Crew & kit; crew confirmed and kit → Tech check
  p = await put('production', 'production_live', { ...p.data, status: 'Confirmed' });
  assert.equal((await board()).production_live.stage, 'Crew & kit');
  p = await put('production', 'production_live', { ...p.data, crew: [{ crewMember: 'crewMember_a', confirmed: true }], equipment: [{ item: 'equipment_cam', quantity: 1 }] });
  assert.equal((await board()).production_live.stage, 'Tech check');

  // sign-off to Review: the client is asked before the broadcast, and approves on their page
  p = await put('production', 'production_live', { ...p.data, signoffs: p.data.signoffs.map((r) => ({ ...r, stage: 'Review', link: 'https://example.com/look' })) });
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(app.mail.outbox.some((m) => m.to.includes('client@example.com') && /Please approve before the broadcast: Graphics look, Sponsor adverts/.test(m.subject)));
  const key = (await app.store.get('production_live')).data.clientKey;
  const view = (await anon.get('/api/client/' + key)).data;
  assert.deepEqual([view.signoffs.total, view.signoffs.steps, view.signoffs.list[0].link], [2, ['Preparing', 'Review', 'Approved'], 'https://example.com/look']);
  assert.equal((await anon.post(`/api/client/${key}/review/${s1.id}`, { action: 'approve', name: 'Sam Client' })).status, 200);
  assert.equal((await anon.post(`/api/client/${key}/review/${s2.id}`, { action: 'changes', note: 'Swap the bank logo', name: 'Sam Client' })).status, 200);
  const cur = (await app.store.get('production_live')).data;
  assert.deepEqual(cur.signoffs.map((r) => r.stage), ['Approved', 'Preparing'], 'changes send a sign-off back to Preparing');
  needs = (await admin.get('/api/needs' + q)).data.items;
  assert.ok(needs.some((x) => x.kind === 'changes' && /Sponsor adverts/.test(x.title)));

  // its day → On air; completed with a stream → Delivered, and the "Full recording" gets the watch page
  await app.save(team, 'production', 'production_live', { ...cur, date: day(0), streamSlug: 'demo-final' }, '');
  assert.equal((await board()).production_live.stage, 'On air');
  const now = (await app.store.get('production_live')).data;
  await put('production', 'production_live', { ...now, status: 'Completed' });
  await new Promise((r) => setTimeout(r, 300));
  const done = (await app.store.get('production_live')).data;
  assert.deepEqual([done.deliverables[0].link, done.deliverables[0].stage], ['https://site.example/watch/demo-final', 'Edit']);
  b = (await board()).production_live;
  assert.deepEqual([b.stage, b.delivered], ['Delivered', { approved: 0, total: 1 }]);
  // a stream that reached the website counts as tested
  await put('production', 'production_2', { name: 'Demo Stream', date: day(1), status: 'Confirmed' });
  await app.save(team, 'production', 'production_2', { ...(await app.store.get('production_2')).data, streamChannel: 'channel_x', streamSlug: 'demo-stream' }, '');
  assert.equal((await board()).production_2.checks.find((c) => c.key === 'stream').ok, false);
  app.emit('stream', 'demo-stream', { live: true }, false);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await board()).production_2.checks.find((c) => c.key === 'stream').ok, true);
});
