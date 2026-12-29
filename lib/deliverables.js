'use strict';
// Deliverables and the client's review (1.63.0). A production's deliverables (production.data.deliverables: { id,
// title, stage, due, who, link, notes }) move through Script, Film, Edit, Review and Approved. When one reaches Review
// the client gets an email; on their client page (/client/<key>) they approve it or ask for changes. Each change request
// uses a round; the production says how many rounds are included (revisionRounds, 2 when empty) and a request after
// that is marked as an extra round, to charge.
// The client's side is kept by the server, never by the Studio form: production.data.reviews = { <deliverable id>:
// { state: 'approved' | 'changes' | '', used, history: [{ at, action, note, name, round, extra }], sentAt } }.
const crypto = require('node:crypto');
const Schema = require('../shared/schema');
const { fail, log } = require('./util');

const STAGES = Schema.DELIVERABLE_STAGES;
const roundsOf = (d) => (d.revisionRounds === '' || d.revisionRounds == null ? 2 : Math.max(0, Number(d.revisionRounds) || 0));
const newId = () => 'dlv_' + crypto.randomBytes(6).toString('hex');

function makeDeliverables(app) {
  const get = async (id) => { const d = id ? await app.store.get(id) : null; return d && !d.deleted ? d : null; };
  const site = () => String(app.config.publicUrl || app.config.adminUrl || '').replace(/\/+$/, '');
  const studio = (hash) => String(app.config.adminUrl || app.config.publicUrl || '').replace(/\/+$/, '') + '/app/' + hash;

  // ---- on every save of a production (lib/api.js): every row an id (a new row takes the id of an earlier row with
  // the same title, so a Studio form that was open before the ids were given keeps them), and the reviews kept
  function prepare(cur, next) {
    const before = (cur && cur.data.deliverables) || [], used = new Set();
    next.deliverables = (Array.isArray(next.deliverables) ? next.deliverables : []).filter((r) => r && typeof r === 'object').map((r) => {
      let id = /^dlv_[0-9a-f]{12}$/.test(r.id || '') && !used.has(r.id) ? r.id : '';
      if (!id) { const old = before.find((x) => x.id && !used.has(x.id) && String(x.title || '').trim() === String(r.title || '').trim()); id = old ? old.id : newId(); }
      used.add(id);
      return { ...r, id, stage: STAGES.includes(r.stage) ? r.stage : 'Script' };
    });
    if (!next.deliverables.length) delete next.deliverables;
    if (cur && cur.data.reviews) next.reviews = cur.data.reviews; else delete next.reviews;
    return next;
  }

  // who the client is: the production's client email, else the client record's
  async function clientEmail(p) {
    if (p.data.clientEmail) return String(p.data.clientEmail).trim();
    const c = await get(p.data.clientRef);
    if (!c) return '';
    return String(c.data.email || ((c.data.contacts || []).find((x) => x.primary && x.email) || (c.data.contacts || []).find((x) => x.email) || {}).email || '').trim();
  }

  // ---- after a save: a deliverable that just reached Review → an email to the client (once per round)
  async function saved(team, before, after) {
    if (app.isLocal || !after || after.deleted || !app.mail || !app.mail.enabled()) return;
    const was = new Map(((before && before.data.deliverables) || []).map((r) => [r.id, r.stage]));
    const ready = (after.data.deliverables || []).filter((r) => r.stage === 'Review' && was.get(r.id) !== 'Review');
    if (!ready.length) return;
    const email = await clientEmail(after);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
    const key = await app.crewtools.clientKey(after);
    const org = ((await get(team)) || { data: {} }).data, all = after.data.deliverables || [];
    const names = ready.map((r) => r.title || 'A deliverable');
    const res = await app.mail.send(email, { kind: 'review', subject: `${names.length === 1 ? names[0] : names.length + ' videos'} ready to review – ${after.data.name}`,
      title: names.length === 1 ? 'Your video is ready to review' : `${names.length} videos are ready to review`,
      lines: [`${names.join(', ')} for ${after.data.name} ${names.length === 1 ? 'is' : 'are'} ready. Watch, then approve or tell us what to change.`,
        `${all.filter((r) => r.stage === 'Approved').length} of ${all.length} approved so far.`, `Rounds of changes included: ${roundsOf(after.data)} per video.`],
      buttons: [{ url: `${site()}/client/${key}#review`, label: 'Review now' }], footer: org.name || '' }).catch((e) => ({ sent: false, error: e.message }));
    if (!res.sent) { log(`Deliverables: review email for ${after.data.name} not sent: ${res.error || ''}`); return; }
    const cur = await get(after.id);
    const reviews = { ...(cur.data.reviews || {}) };
    for (const r of ready) reviews[r.id] = { ...(reviews[r.id] || {}), state: '', sentAt: Date.now() };
    await app.save(team, 'production', after.id, { ...cur.data, reviews }, '');
  }

  // ---- what the client sees
  function forClient(p) {
    const d = p.data, rounds = roundsOf(d), list = d.deliverables || [];
    return { rounds, approved: list.filter((r) => r.stage === 'Approved').length, total: list.length,
      list: list.map((r, i) => { const rv = (d.reviews || {})[r.id] || {};
        return { id: r.id, n: i + 1, title: r.title || `Deliverable ${i + 1}`, stage: r.stage, due: r.due || '', link: r.stage === 'Review' || r.stage === 'Approved' ? r.link || '' : '',
          used: rv.used || 0, state: rv.state || '', review: r.stage === 'Review', history: (rv.history || []).slice(-6) }; }) };
  }

  // ---- the client approves or asks for changes (from their client page)
  async function review(key, id, { action, note, name } = {}) {
    const p = await app.crewtools.byKey(key);
    const d = p.data, row = (d.deliverables || []).find((r) => r.id === id);
    if (!row) fail(404, 'That deliverable is not on this production');
    if (row.stage !== 'Review') fail(409, row.stage === 'Approved' ? 'This one is approved already' : 'This one is not ready to review yet');
    if (!['approve', 'changes'].includes(action)) fail(400, 'Approve it or ask for changes');
    note = String(note || '').trim().slice(0, 2000); name = String(name || '').trim().slice(0, 80);
    if (action === 'changes' && !note) fail(400, 'Tell us what to change');
    const rv = { ...((d.reviews || {})[id] || {}) }, rounds = roundsOf(d);
    if (action === 'changes') rv.used = (rv.used || 0) + 1;
    const extra = action === 'changes' && rv.used > rounds;
    rv.state = action === 'approve' ? 'approved' : 'changes';
    rv.history = [...(rv.history || []), { at: Date.now(), action, note, name, round: action === 'changes' ? rv.used : undefined, extra: extra || undefined }].slice(-40);
    const deliverables = d.deliverables.map((r) => (r.id === id ? { ...r, stage: action === 'approve' ? 'Approved' : 'Edit' } : r));
    await app.save(p.team, 'production', p.id, { ...d, deliverables, reviews: { ...(d.reviews || {}), [id]: rv } }, '');
    tellTeam(p, row, action, note, name, rv.used, rounds, extra).catch((e) => log('Deliverables: team email:', e.message));
    return { ok: true, used: rv.used || 0, rounds, extra };
  }
  // the producers hear about it: whoever has the deliverable, else the team's Admins and Producers
  async function tellTeam(p, row, action, note, name, used, rounds, extra) {
    if (app.isLocal || !app.mail || !app.mail.enabled()) return;
    const members = (await app.store.list(p.team, 'member')).filter((m) => !m.deleted);
    const own = row.who ? members.filter((m) => m.data.email === row.who || m.id === row.who).map((m) => m.data.email) : [];
    const to = own.length ? own : members.filter((m) => ['Admin', 'Producer'].includes(m.data.role)).map((m) => m.data.email);
    const what = row.title || 'A deliverable';
    for (const email of [...new Set(to)].filter(Boolean)) {
      await app.mail.send(email, { kind: 'review', subject: action === 'approve' ? `Approved: ${what} – ${p.data.name}` : `Changes asked: ${what} – ${p.data.name}${extra ? ' (extra round)' : ''}`,
        title: action === 'approve' ? `${what} is approved` : `The client asked for changes to ${what}`,
        lines: [action === 'approve' ? `${name || 'The client'} approved ${what} for ${p.data.name}.` : `${name || 'The client'}: "${note}"`,
          action === 'changes' ? (extra ? `This is round ${used}, and ${rounds} ${rounds === 1 ? 'is' : 'are'} included: an extra round to charge.` : `Round ${used} of ${rounds} included.`) : ''],
        buttons: [{ url: studio('#/edit/production/' + p.id), label: 'Open the production' }] }).catch(() => {});
    }
  }

  // ---- for the Studio's "Needs you" and the board: every deliverable of the team that is not approved
  async function open(team) {
    const out = [];
    for (const p of await app.store.list(team, 'production')) {
      if (p.deleted) continue;
      for (const r of p.data.deliverables || []) {
        const rv = (p.data.reviews || {})[r.id] || {};
        out.push({ production: p.id, productionName: p.data.name, id: r.id, title: r.title || 'Deliverable', stage: r.stage, due: r.due || '', who: r.who || '',
          state: rv.state || '', used: rv.used || 0, rounds: roundsOf(p.data), last: (rv.history || []).slice(-1)[0] || null });
      }
    }
    return out;
  }

  return { STAGES, roundsOf, prepare, saved, forClient, review, open };
}

module.exports = { makeDeliverables };
