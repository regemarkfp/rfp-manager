'use strict';
// Live broadcasts (1.64.0): every production as a card on the Broadcast board, in the column its state puts it in –
// Planning → Crew & kit → Tech check → On air → Delivered – with what is still missing for the day:
//   client confirmed (the status, or a signed quote) · crew booked and confirmed · kit list · tech rider answered ·
//   call sheet sent · stream tested (a signal reached the website once) · client sign-offs approved
// and, once completed, the deliverables approved. "Needs you" lists the gaps of broadcasts in the next 3 days.
// The column follows the work by itself (nothing to drag): confirmed with crew and kit → Tech check, the day(s) of the
// production → On air, Completed → Delivered.
const Schema = require('../shared/schema');
const Riders = require('../shared/riders');

function makeBroadcasts(app) {
  const today = () => new Date().toISOString().slice(0, 10);
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  // a stream that reached the website once counts as tested (kv "streamseen:<slug>")
  app.on('stream', (slug, v, wasLive) => {
    if (!v || !v.live || wasLive || /--[a-z-]+$/.test(String(slug))) return;
    app.store.kvSet('streamseen:' + slug, Date.now()).catch(() => {});
  });

  // the productions with a signed quote (read once for the whole list)
  async function signedOf(team) {
    if (!app.invoices || app.isLocal) return new Set();
    try { return new Set((await app.invoices.list(team, { kind: 'quote' })).filter((x) => x.signature && x.production).map((x) => x.production)); } catch { return new Set(); }
  }
  async function checks(p, signed) {
    const d = p.data, out = [];
    const add = (key, label, ok, need) => out.push({ key, label, ok: !!ok, need: ok ? '' : need });
    if (!signed) signed = await signedOf(p.team);
    add('client', 'Client confirmed', d.status === 'Confirmed' || d.status === 'Completed' || signed.has(p.id), 'Client has not confirmed (quote not signed)');
    const crew = (d.crew || []).filter((r) => r && (r.crewMember || r.role));
    const open = crew.filter((r) => !r.crewMember || !r.confirmed).length;
    add('crew', crew.length ? `Crew (${crew.length})` : 'Crew', crew.length && !open, crew.length ? `${plural(open, 'crew place')} not confirmed` : 'No crew booked');
    add('kit', 'Kit list', (d.equipment || []).some((r) => r && r.item), 'No kit on the list');
    const needs = (d.riderNeeds || []).filter((x) => x && x.item);
    if (needs.length) { const pr = Riders.progress(needs, d.riderReplies); add('rider', 'Tech rider', !pr.mustOpen && !pr.issues, pr.issues ? `Tech rider: ${plural(pr.issues, 'problem')} from the venue` : `Tech rider: ${pr.mustOpen} not answered by the venue`); }
    add('callsheet', 'Call sheet sent', !!d.callsheetSentAt, 'Call sheet not sent');
    if (d.streamChannel) add('stream', 'Stream tested', !!(d.streamSlug && (await app.store.kvGet('streamseen:' + d.streamSlug).catch(() => null))), 'Stream not tested (send a test signal)');
    const so = d.signoffs || [];
    if (so.length) { const left = so.filter((r) => r.stage !== 'Approved'); add('signoff', `Client sign-off (${so.length})`, !left.length, `Sign-off waiting: ${left.map((r) => r.title || 'item').join(', ')}`); }
    return out;
  }

  function stageOf(p, list) {
    const d = p.data, t = today();
    if (d.status === 'Completed') return 'Delivered';
    if (d.date && d.date <= t) return 'On air';                       // its day(s), or over but not completed yet
    const ok = (k) => (list.find((c) => c.key === k) || { ok: true }).ok;
    if (ok('client') && ok('crew') && ok('kit')) return 'Tech check';
    if (ok('client')) return 'Crew & kit';
    return 'Planning';
  }

  // every broadcast worth showing: not cancelled; upcoming, on now, or finished in the last 30 days
  async function list(team) {
    const t = today(), since = addDays(t, -30), out = [], signed = await signedOf(team);
    for (const p of await app.store.list(team, 'production')) {
      const d = p.data;
      if (p.deleted || d.status === 'Cancelled' || (d.date && d.date < since && d.status === 'Completed')) continue;
      const c = await checks(p, signed), stage = stageOf(p, c), dl = d.deliverables || [];
      out.push({ id: p.id, name: d.name, number: d.number || '', date: d.date || '', days: Number(d.days) || 1, status: d.status || '', stage, checks: c,
        missing: c.filter((x) => !x.ok).length, ready: c.every((x) => x.ok), stream: !!d.streamChannel,
        delivered: dl.length ? { approved: dl.filter((r) => r.stage === 'Approved').length, total: dl.length } : null });
    }
    return out.sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
  }

  // for "Needs you": broadcasts in the next 3 days (today included) with something missing
  async function soon(team) {
    const t = today(), end = addDays(t, 3);
    return (await list(team)).filter((b) => b.date && b.date >= t && b.date <= end && b.stage !== 'Delivered' && b.missing);
  }

  return { STAGES: Schema.BROADCAST_STAGES, checks, stageOf, list, soon };
}

module.exports = { makeBroadcasts };
