/* The agency workflow (1.63.0), from a lead to an approved video:
 *   · "Needs you" on the Dashboard: new requests, quotes not signed, late invoices (Send reminder), changes the client
 *     asked for and deliverables due (lib/needs.js)
 *   · #/requests – the booking requests as a board: New → Given to a producer → Accepted → Quoted → Booked, with the
 *     client's steps on each card (the form, the quote, the deposit)
 *   · #/deliverables – every production's deliverables as a board: Script → Film → Edit → Review → Approved
 *   · on a production: its deliverables with the client's answers and the rounds of changes used
 * Cards move by dragging (computer) or with the step list on the card (phone, keyboard). */
'use strict';
(() => {
  const { h, toast, oops } = UI;
  const api = (m, u, b) => UI.api(m, u, b);
  const T = () => 'team=' + encodeURIComponent(App.team || '');
  const STAGES = Schema.DELIVERABLE_STAGES;

  // ---- a board: columns, cards, drag to move (and a list on each card to move without dragging)
  function board({ columns, cards, colOf, card, move, moveLabel, canMove }) {
    const wrap = h('div', { class: 'kb' });
    for (const c of columns) {
      const mine = cards.filter((x) => colOf(x) === c.key);
      const col = h('section', { class: 'kb-col', 'aria-label': c.label, ondragover: (e) => { if (canMove) { e.preventDefault(); col.classList.add('over'); } }, ondragleave: () => col.classList.remove('over'),
        ondrop: (e) => { e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); const x = cards.find((y) => y.key === id); if (x && colOf(x) !== c.key) move(x, c.key); } },
        h('div', { class: 'kb-head', style: c.color ? { '--kb': c.color } : null }, h('b', {}, c.label), h('span', { class: 'kb-n' }, String(mine.length))),
        mine.length ? mine.map((x) => h('div', { class: 'kb-card', draggable: canMove ? 'true' : 'false', ondragstart: (e) => { e.dataTransfer.setData('text/plain', x.key); } }, card(x),
          canMove ? h('select', { class: 'kb-move', 'aria-label': moveLabel, onchange: (e) => move(x, e.target.value) }, columns.map((o) => h('option', { value: o.key, selected: o.key === c.key }, o.label))) : null))
          : h('div', { class: 'kb-empty dim small' }, '—'));
      wrap.append(col);
    }
    return wrap;
  }

  // ---- the requests board
  const REQ = [['New', 'New', '#00ff82'], ['Assigned', 'With a producer', '#3fa9ff'], ['Accepted', 'Accepted', '#9b7bff'], ['Quoted', 'Quote sent', '#ffaa00'], ['Booked', 'Booked', '#00ff82']];
  const CLOSED = ['Declined by producer', 'Not going ahead'];
  App.pages.requests = () => {
    const body = h('div', {});
    let showClosed = false;
    const paint = () => {
      const all = App.list('booking').sort((a, b) => String(b.data.received || '').localeCompare(String(a.data.received || '')));
      const cols = REQ.map(([key, label, color]) => ({ key, label, color })).concat(showClosed ? [{ key: 'closed', label: 'Not going ahead', color: '#777' }] : []);
      const cards = all.filter((b) => showClosed || !CLOSED.includes(b.data.status)).map((b) => ({ key: b.id, doc: b }));
      const tick = (ok, label) => h('span', { class: 'kb-tick' + (ok ? ' ok' : '') }, (ok ? '✓ ' : '○ ') + label);
      body.replaceChildren(
        h('p', { class: 'dim small' }, 'Every booking request from the website as a card. Drag a card to its next step (Admins), or use the step list on it. Open a card for the details, to give it to a producer, and to make the quote.'),
        board({ columns: cols, cards, canMove: App.can('admin'), moveLabel: 'Move to',
          colOf: (x) => (CLOSED.includes(x.doc.data.status) ? 'closed' : x.doc.data.status || 'New'),
          card: (x) => { const d = x.doc.data;
            return h('a', { href: '#/edit/booking/' + x.doc.id, class: 'kb-link' }, h('b', {}, d.name || 'Request'), d.organisation ? h('div', { class: 'small' }, d.organisation) : null,
              h('div', { class: 'small dim' }, [d.service, d.date, d.budget].filter(Boolean).join(' · ')),
              d.producer ? h('div', { class: 'small dim' }, 'Producer: ' + d.producer) : null,
              h('div', { class: 'kb-ticks' }, tick(true, 'Form'), tick(['Quoted', 'Booked'].includes(d.status), 'Quote'), Number(d.deposit) > 0 ? tick(!!d.depositPaidAt, 'Deposit') : null, tick(d.status === 'Booked', 'Booked'))); },
          move: async (x, to) => { try { await App.save('booking', x.doc.id, { ...x.doc.data, status: to === 'closed' ? 'Not going ahead' : to }); toast(`${x.doc.data.name}: ${to === 'closed' ? 'not going ahead' : REQ.find((r) => r[0] === to)[1]}`); paint(); } catch (e) { oops(e); paint(); } } }));
    };
    paint();
    return { el: h('div', {}, pageHead('Requests board', h('label', { class: 'row small', style: { gap: '6px' } }, h('input', { type: 'checkbox', onchange: (e) => { showClosed = e.target.checked; paint(); } }), 'Show the ones not going ahead'),
      h('a', { class: 'btn', href: '#/list/booking' }, 'As a list')), body), onMessage: (m) => { if (m.type === 'doc' && m.doc.type === 'booking') paint(); } };
  };

  // ---- the deliverables board
  App.pages.deliverables = () => {
    const body = h('div', {});
    let only = '';
    const paint = () => {
      const prods = App.list('production').filter((p) => (p.data.deliverables || []).length && p.data.status !== 'Cancelled');
      const cards = [];
      for (const p of prods) (p.data.deliverables || []).forEach((r, i) => { if (!only || p.id === only) cards.push({ key: p.id + '|' + (r.id || i), p, r, i }); });
      const today = UI.today();
      body.replaceChildren(
        h('div', { class: 'row', style: { marginBottom: '10px', flexWrap: 'wrap' } }, h('select', { 'aria-label': 'Production', onchange: (e) => { only = e.target.value; paint(); } },
          h('option', { value: '' }, 'Every production'), prods.map((p) => h('option', { value: p.id, selected: p.id === only }, `${p.data.name}${p.data.date ? ' · ' + p.data.date : ''}`))),
          h('span', { class: 'dim small' }, 'Move a card to Review and the client gets an email to watch and approve it, or to ask for changes.')),
        cards.length ? board({ columns: STAGES.map((s) => ({ key: s, label: s })), cards, canMove: App.can('edit'), moveLabel: 'Step',
          colOf: (x) => (STAGES.includes(x.r.stage) ? x.r.stage : 'Script'),
          card: (x) => { const rv = (x.p.data.reviews || {})[x.r.id] || {}, rounds = x.p.data.revisionRounds === '' || x.p.data.revisionRounds == null ? 2 : Number(x.p.data.revisionRounds) || 0;
            const late = x.r.due && x.r.due < today && x.r.stage !== 'Approved';
            return h('a', { href: '#/edit/production/' + x.p.id, class: 'kb-link' }, h('b', {}, x.r.title || `Deliverable ${x.i + 1}`), h('div', { class: 'small dim' }, x.p.data.name),
              h('div', { class: 'small' + (late ? ' bad-text' : ' dim') }, [x.r.due ? (late ? 'Late: ' : 'Due ') + x.r.due : '', x.r.who].filter(Boolean).join(' · ')),
              rv.state === 'changes' && x.r.stage !== 'Approved' ? h('div', { class: 'kb-note' }, `Changes: "${String(((rv.history || []).slice(-1)[0] || {}).note || '').slice(0, 90)}"`) : null,
              h('div', { class: 'kb-ticks' }, h('span', { class: 'kb-tick' + ((rv.used || 0) > rounds ? ' bad' : '') }, `Rounds ${rv.used || 0} of ${rounds}`), rv.state === 'approved' ? h('span', { class: 'kb-tick ok' }, '✓ Client approved') : null)); },
          move: async (x, to) => {
            const cur = App.docs.get(x.p.id); if (!cur) return;
            const list = (cur.data.deliverables || []).map((r, i) => ((r.id ? r.id === x.r.id : i === x.i) ? { ...r, stage: to } : r));
            if (to === 'Review' && !x.r.link && !(await UI.confirmBox('There is no link to watch it on this deliverable yet. Move it to Review anyway? The client is told it is ready.', 'Move to Review'))) { paint(); return; }
            try { await App.save('production', cur.id, { ...cur.data, deliverables: list }); toast(`${x.r.title || 'Deliverable'}: ${to}${to === 'Review' ? ' – the client is told' : ''}`); paint(); } catch (e) { oops(e); paint(); } } })
          : h('div', { class: 'card empty' }, 'No deliverables yet. Open a production and add them under Deliverables (one row per video), or use "Add deliverables" on the production.'));
    };
    paint();
    return { el: h('div', {}, pageHead('Deliverables'), body), onMessage: (m) => { if (m.type === 'doc' && m.doc.type === 'production') paint(); } };
  };

  // ---- on a production: its deliverables, the client's answers and the rounds
  const prev = App.panels.production;
  App.panels.production = (doc, form) => {
    const inner = prev(doc, form);
    const p = App.docs.get(doc.id);
    if (!p || !(p.data.deliverables || []).length || !App.can('edit')) return inner;
    const d = p.data, rounds = d.revisionRounds === '' || d.revisionRounds == null ? 2 : Number(d.revisionRounds) || 0, list = d.deliverables;
    const approved = list.filter((r) => r.stage === 'Approved').length, waiting = list.filter((r) => r.stage === 'Review').length;
    const card = h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', {}, 'Deliverables'), h('a', { class: 'btn sm', href: '#/deliverables' }, 'Board')),
      h('p', { class: 'dim small', style: { marginTop: 0 } }, `${approved} of ${list.length} approved · ${waiting} with the client · ${rounds} round${rounds === 1 ? '' : 's'} of changes included each. Change them on the Deliverables tab.`),
      h('div', { class: 'dv-mini' }, list.map((r, i) => { const rv = (d.reviews || {})[r.id] || {}, last = (rv.history || []).slice(-1)[0];
        return h('div', { class: 'dv-mini-row' }, h('b', {}, r.title || `Deliverable ${i + 1}`), h('span', { class: 'pill' + (r.stage === 'Approved' ? ' ok' : r.stage === 'Review' ? ' warn' : '') }, r.stage),
          h('span', { class: 'small' + ((rv.used || 0) > rounds ? ' bad-text' : ' dim') }, `Rounds ${rv.used || 0} of ${rounds}${(rv.used || 0) > rounds ? ' – extra, to charge' : ''}`),
          last ? h('div', { class: 'small dim', style: { flexBasis: '100%' } }, `${new Date(last.at).toLocaleDateString('en-ZA')} · ${last.name || 'Client'} ${last.action === 'approve' ? 'approved it' : 'asked for changes'}${last.note ? ': "' + last.note + '"' : ''}`) : null); })));
    const box = h('div', {}, card, inner);
    box.repaint = () => { if (inner && inner.repaint) inner.repaint(); };
    return box;
  };

  // ---- "Needs you" on the Dashboard
  const home0 = App.pages.dashboard;
  App.pages.dashboard = () => {
    const page = home0();
    if (!App.can('edit') || App.cfg.bridge || !App.team) return page;
    const card = h('div', { class: 'card needs', hidden: true });
    const ICON = { booking: '✉', quote: '✍', invoice: 'R', changes: '↺', due: '⏱' };
    const load = async () => {
      let r; try { r = await api('GET', '/api/needs?' + T()); } catch { return; }
      card.hidden = !r.items.length;
      card.replaceChildren(h('div', { class: 'spread' }, h('h2', {}, 'Needs you', h('span', { class: 'kb-n', style: { marginLeft: '8px' } }, String(r.total))),
        h('div', { class: 'row' }, h('a', { class: 'btn sm', href: '#/requests' }, 'Requests board'), h('a', { class: 'btn sm', href: '#/deliverables' }, 'Deliverables'))),
        h('div', { class: 'needs-list' }, r.items.map((x) => h('div', { class: 'needs-row ' + x.kind }, h('span', { class: 'needs-ico', 'aria-hidden': 'true' }, ICON[x.kind] || '•'),
          h('a', { href: x.link, class: 'grow' }, h('b', {}, x.title), h('div', { class: 'small dim' }, x.sub)),
          x.remind ? h('button', { class: 'sm', onclick: async (e) => { e.target.disabled = true; try { const s = await api('POST', `/api/invoices/${encodeURIComponent(x.remind)}/remind?${T()}`); toast('Reminder sent to ' + s.to); load(); } catch (err) { oops(err); e.target.disabled = false; } } }, 'Send reminder')
            : h('a', { class: 'btn sm', href: x.link }, 'Open')))));
    };
    load();
    const el = h('div', {}, card, page.el);
    return { ...page, el, onMessage: (m) => { if (page.onMessage) page.onMessage(m); if (m.type === 'doc' && ['booking', 'production', 'invoice'].includes(m.doc.type)) { clearTimeout(card.t); card.t = setTimeout(load, 800); } } };
  };
})();
