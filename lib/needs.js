'use strict';
// "Needs you" on the Studio's home (1.63.0): what is waiting on the production team, newest worry first –
//   · booking requests: new ones (Admins), and those given to you to accept
//   · quotes sent but not signed for 3 days or more, and invoices past their due date (with "Send reminder")
//   · deliverables and sign-offs: the client asked for changes, or one is due in the next 2 days (or late) and not with the client
//   · 1.64.0: broadcasts in the next 3 days with something missing (crew, rider, call sheet, stream test, sign-offs)
// Each item: { kind, title, sub, link, remind? (an invoice id), at (to sort) }.
const Schema = require('../shared/schema');

function makeNeeds(app) {
  const DAY = 86400e3;
  const today = () => new Date().toISOString().slice(0, 10);
  const days = (ms) => Math.max(0, Math.floor((Date.now() - ms) / DAY));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  return async function needs(team, { user, role }) {
    const items = [], me = String(user.data.email || '').toLowerCase();
    // booking requests
    for (const b of await app.store.list(team, 'booking')) {
      if (b.deleted) continue;
      const d = b.data, who = [d.name, d.organisation].filter(Boolean).join(' · ');
      if (d.status === 'New' && Schema.CAN.admin(role)) items.push({ kind: 'booking', title: `New booking request: ${who}`, sub: [d.service, d.date].filter(Boolean).join(' · ') || 'Give it to a Producer', link: '#/edit/booking/' + b.id, at: Date.parse(d.received || '') || b.updatedAt });
      else if (d.status === 'Assigned' && String(d.producer || '').toLowerCase() === me) items.push({ kind: 'booking', title: `Accept or decline: ${who}`, sub: [d.service, d.date].filter(Boolean).join(' · '), link: '#/edit/booking/' + b.id, at: b.updatedAt });
    }
    // quotes waiting and invoices owed (the money side: Producers and Admins, like the money pages)
    if (app.invoices && !app.isLocal) {
      for (const x of await app.invoices.list(team)) {
        const n = (x.reminders || []).length, rem = n ? ` · ${plural(n, 'reminder')} sent` : '';
        if (x.kind === 'quote' && x.state === 'Sent' && !x.signature && x.sentAt && days(x.sentAt) >= 3) items.push({ kind: 'quote', title: `${x.clientName || 'The client'} hasn't signed yet`, sub: `Quote ${x.number}${x.title ? ' · ' + x.title : ''} · sent ${plural(days(x.sentAt), 'day')} ago${rem}`, link: '#/doc/' + x.id, remind: x.id, at: x.sentAt });
        if (x.kind === 'invoice' && x.state === 'Overdue') { const late = Math.max(1, Math.floor((Date.now() - Date.parse(x.due + 'T12:00:00Z')) / DAY));
          items.push({ kind: 'invoice', title: `Invoice ${x.number} is ${plural(late, 'day')} late`, sub: `${x.clientName || 'Client'} · R ${Number(x.balance).toLocaleString('en-ZA', { minimumFractionDigits: 2 })} owed${rem}`, link: '#/doc/' + x.id, remind: x.id, at: Date.parse(x.due) || 0 }); }
      }
    }
    // deliverables
    if (app.deliverables) {
      const soon = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
      for (const r of await app.deliverables.open(team)) {
        const link = '#/edit/production/' + r.production;
        if (r.state === 'changes' && r.stage !== 'Approved' && r.stage !== 'Review' && r.last) items.push({ kind: 'changes', title: `${r.productionName}: changes asked on ${r.title}`, sub: `"${String(r.last.note || '').slice(0, 120)}" · round ${r.used} of ${r.rounds}${r.used > r.rounds ? ' (extra – to charge)' : ''}`, link, at: r.last.at });
        else if (r.due && r.due <= soon && !['Review', 'Approved'].includes(r.stage)) items.push({ kind: 'due', title: `${r.productionName}: ${r.title} ${r.due < today() ? 'is late' : 'is due ' + (r.due === today() ? 'today' : r.due)}`, sub: `At ${r.stage}${r.who ? ' · ' + r.who : ''}`, link, at: Date.parse(r.due) || 0 });
      }
    }
    // live broadcasts coming up with gaps (lib/broadcasts.js)
    if (app.broadcasts) {
      const t = today();
      for (const b of await app.broadcasts.soon(team)) {
        const n = Math.round((Date.parse(b.date) - Date.parse(t)) / DAY);
        items.push({ kind: 'live', title: `${b.name} ${n <= 0 ? 'is today' : n === 1 ? 'is tomorrow' : 'in ' + n + ' days'}: ${plural(b.missing, 'thing')} missing`, sub: b.checks.filter((c) => !c.ok).map((c) => c.need).join(' · '), link: '#/edit/production/' + b.id, at: Date.now() + 1e9 - n });
      }
    }
    items.sort((a, b) => (b.at || 0) - (a.at || 0));
    return { items: items.slice(0, 40), total: items.length };
  };
}

module.exports = { makeNeeds };
