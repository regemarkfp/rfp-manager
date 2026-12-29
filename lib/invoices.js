'use strict';
// Quotes and invoices: "invoice" records of a production team (kind quote | invoice), numbered RFPQ0001 / RFPINV0001
// (prefixes and the next numbers in the billing details). Every new one starts with the booking fee line (billing
// details), then the production's costing if it is made from a production. Everything stays editable like in Invoice
// Ninja: client, dates, number, lines (item, date, description, unit cost, quantity, discount %), a discount on the
// whole document (% or an amount), VAT, notes, terms, payments. A quote is signed by the client in their portal
// (lib/portal.js), which confirms the production; it becomes an invoice with Convert.
// The PDF follows RegemarkFP's Invoice Ninja layout: logo and company, the document's numbers and the client, the
// lines with their dates, invoice terms with the bank details and the totals, terms and conditions, the tagline.
// Billing details per team (kv "billing:<team>").
const Schema = require('../shared/schema');
const { makePdf, loadImage } = require('./pdf');
const { fail, log, newId } = require('./util');

const STATUS = { quote: ['Draft', 'Sent', 'Accepted', 'Declined', 'Converted'], invoice: ['Draft', 'Sent', 'Partial', 'Paid', 'Cancelled'] };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n) => (r2(n) < 0 ? '-R' : 'R') + Math.abs(r2(n)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
// text from Invoice Ninja's rich text (HTML): line breaks kept, tags gone, &amp; and friends decoded
function htmlText(s) {
  s = String(s || '');
  if (!/<\/?[a-z][^>]*>|&(amp|lt|gt|quot|nbsp|#\d+);/i.test(s)) return s;
  return s.replace(/\r/g, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '\n- ').replace(/<\/(p|div|h\d|li|ul|ol|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n(\s*-\s*\n)+/g, '\n').replace(/\n{2,}(?=- )/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
// a document's own terms as printed: plain text, without the bank details or a full copy of the terms and conditions
// (documents from Invoice Ninja carry both in their terms; the billing details print them once, in their own place)
function termsOf(x, b = {}) {
  let t = htmlText(x.terms);
  if (t) {
    const ls = t.split('\n'), out = [];
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (b.conditions && /^terms\s*(and|&)\s*conditions:?$/i.test(l)) break;
      if (b.bank && /^banking details:?$/i.test(l)) { while (i + 1 < ls.length && /^[\w .()/'-]{2,40}:\s*\S/.test(ls[i + 1])) i++; continue; }
      out.push(l);
    }
    t = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  return t || htmlText(b.docTerms);
}
const plusDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + (Number(n) || 0) * 86400e3).toISOString().slice(0, 10);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = (d) => (isDate(d) ? `${d.slice(8, 10)}-${MON[Number(d.slice(5, 7)) - 1]}-${d.slice(0, 4)}` : '');
const str = (v, n) => String(v === undefined || v === null ? '' : v).slice(0, n);
const FEE_TEXT = 'Secures your date: covers planning, scheduling the crew and preparing the equipment for your production.';

function makeInvoices(app) {
  const get = async (id) => { const d = id ? await app.store.get(id) : null; return d && !d.deleted ? d : null; };
  const typed = async (team, id, type) => { const d = await get(id); return d && d.team === team && d.type === type ? d : null; };

  // ---- billing details
  const DEFAULTS = { legalName: '', regNo: '', vatNo: '', address: '', email: '', phone: '', website: '', bank: '', vatRate: 0, terms: 14, quoteDays: 30, notes: '', conditions: '', docTerms: '', acknowledge: '', tagline: '',
    bookingFeeOn: true, bookingFee: 1500, remindInvoices: false, remindQuotes: false, bookingFeeLabel: 'Booking fee', bookingFeeText: FEE_TEXT, quotePrefix: 'RFPQ', invoicePrefix: 'RFPINV', digits: 4, accent: '#1a8cff' };
  const billing = async (team) => ({ ...DEFAULTS, ...((await app.store.kvGet('billing:' + team).catch(() => null)) || {}) });
  async function setBilling(team, b) {
    const cur = await billing(team), pick = (k) => (b[k] === undefined ? cur[k] : b[k]);
    const next = { ...cur };
    for (const [k, n] of [['legalName', 120], ['regNo', 40], ['vatNo', 40], ['address', 400], ['email', 120], ['phone', 40], ['website', 120], ['bank', 600], ['notes', 600], ['conditions', 20000], ['docTerms', 4000], ['acknowledge', 400], ['tagline', 120], ['bookingFeeLabel', 80], ['bookingFeeText', 400]]) next[k] = str(pick(k), n);
    next.vatRate = Math.max(0, Math.min(30, Number(pick('vatRate')) || 0));
    next.terms = Math.max(0, Math.min(365, Number(pick('terms')) || 0));
    next.quoteDays = Math.max(1, Math.min(365, Number(pick('quoteDays')) || 30));
    next.bookingFeeOn = pick('bookingFeeOn') !== false;
    next.remindInvoices = pick('remindInvoices') === true; next.remindQuotes = pick('remindQuotes') === true;   // 1.63.0
    next.bookingFee = Math.max(0, r2(pick('bookingFee')));
    next.quotePrefix = str(pick('quotePrefix'), 12).replace(/[^\w-]/g, '') || 'RFPQ';
    next.invoicePrefix = str(pick('invoicePrefix'), 12).replace(/[^\w-]/g, '') || 'RFPINV';
    next.digits = Math.max(1, Math.min(8, Number(pick('digits')) || 4));
    next.accent = /^#[0-9a-f]{6}$/i.test(String(pick('accent'))) ? pick('accent') : DEFAULTS.accent;
    await app.store.kvSet('billing:' + team, next);
    // the next numbers, when the admin sets them (e.g. to carry on from Invoice Ninja)
    for (const kind of ['quote', 'invoice']) { const n = Number(b[kind === 'quote' ? 'nextQuote' : 'nextInvoice']); if (n >= 1) await app.store.kvSet(`invseq:${team}:${kind}`, Math.floor(n) - 1); }
    return { ...next, ...(await nextNumbers(team)) };
  }

  // ---- numbers: one sequence per team and kind, never a number twice
  const all = async (team) => (await app.store.list(team, 'invoice')).filter((d) => !d.deleted);
  async function nextNumbers(team) {
    const b = await billing(team), out = {};
    for (const kind of ['quote', 'invoice']) out[kind === 'quote' ? 'nextQuote' : 'nextInvoice'] = (Number(await app.store.kvGet(`invseq:${team}:${kind}`).catch(() => 0)) || 0) + 1;
    out.nextQuoteNumber = b.quotePrefix + String(out.nextQuote).padStart(b.digits, '0');
    out.nextInvoiceNumber = b.invoicePrefix + String(out.nextInvoice).padStart(b.digits, '0');
    return out;
  }
  let numbering = Promise.resolve();
  function nextNumber(team, kind) {
    const run = async () => {
      const b = await billing(team), prefix = kind === 'quote' ? b.quotePrefix : b.invoicePrefix, key = `invseq:${team}:${kind}`;
      const taken = new Set((await all(team)).map((d) => d.data.number));
      let n = (Number(await app.store.kvGet(key).catch(() => 0)) || 0) + 1, num;
      for (;; n++) { num = prefix + String(n).padStart(b.digits, '0'); if (!taken.has(num)) break; }
      await app.store.kvSet(key, n);
      return num;
    };
    numbering = numbering.then(run, run);
    return numbering;
  }
  // after an import: carry on after the highest number with our prefix
  async function bumpTo(team, kind, number) {
    const b = await billing(team), prefix = kind === 'quote' ? b.quotePrefix : b.invoicePrefix;
    const m = new RegExp(`^${prefix.replace(/[-]/g, '\\-')}(\\d+)$`).exec(String(number || ''));
    if (!m) return;
    const key = `invseq:${team}:${kind}`, cur = Number(await app.store.kvGet(key).catch(() => 0)) || 0;
    if (Number(m[1]) > cur) await app.store.kvSet(key, Number(m[1]));
  }

  // ---- lines and totals
  const cleanLine = (l) => ({ item: str(l.item !== undefined ? l.item : l.label, 160).trim(), description: str(l.description, 2000), date: isDate(l.date) ? l.date : '',
    qty: l.qty === '' || l.qty === undefined || l.qty === null || isNaN(Number(l.qty)) ? 1 : Number(l.qty), rate: r2(l.rate !== undefined ? l.rate : l.amount),
    discount: Math.max(0, Math.min(100, Number(l.discount) || 0)), service: str(l.service, 80), fee: !!l.fee });
  function totals(x) {
    const lineTotals = (x.lines || []).map((l) => r2((Number(l.qty) || 0) * (Number(l.rate) || 0) * (1 - (Number(l.discount) || 0) / 100)));
    const net = r2(lineTotals.reduce((n, v) => n + v, 0));
    const discountAmount = x.discountType === 'amount' ? Math.min(net, r2(x.discount)) : r2((net * (Number(x.discount) || 0)) / 100);
    const subtotal = r2(net - discountAmount), vat = r2((subtotal * (Number(x.vatRate) || 0)) / 100), total = r2(subtotal + vat);
    const paid = r2((x.payments || []).reduce((n, p) => n + (Number(p.amount) || 0), 0));
    return { lineTotals, net, discountAmount, subtotal, vat, total, paid, balance: r2(total - paid) };
  }
  // what the client and the lists show: an invoice past its due date with something owed is Overdue; a sent quote past it Expired
  function statusOf(x) {
    const t = totals(x);
    if (x.kind === 'invoice' && ['Sent', 'Partial'].includes(x.status) && t.balance > 0 && x.due && x.due < today()) return 'Overdue';
    if (x.kind === 'quote' && x.status === 'Sent' && x.due && x.due < today()) return 'Expired';
    return x.status;
  }
  const shape = (d, { full = true } = {}) => {
    if (!d) return null;
    const x = d.data, t = totals(x);
    const out = { id: d.id, ...x, ...t, state: statusOf(x), updatedAt: d.updatedAt };
    if (!full && out.signature) out.signature = { name: out.signature.name, at: out.signature.at };
    if (!full && out.contract) out.contract = { at: out.contract.at, hash: out.contract.hash };
    return out;
  };

  // the lines of a production's costing that are invoiced (crew by role, equipment, other costs, recharged expenses)
  async function linesOf(prod) {
    const cache = new Map();
    for (const r of [...(prod.data.crew || []), ...(prod.data.equipment || [])]) for (const id of [r.role, r.crewMember, r.item]) if (id && !cache.has(id)) cache.set(id, ((await get(id)) || {}).data || null);
    const c = Schema.costing(prod.data, (id) => cache.get(id) || null);
    const out = new Map();
    for (const l of c.lines) {
      if (!(l.invoice > 0)) continue;
      const label = l.group === 'Crew' ? (l.label.split(' – ')[0] || 'Crew') : l.label;
      const k = l.group + ':' + label, cur = out.get(k) || { label: label + (l.days > 1 ? ` (${l.days} days)` : ''), qty: 0, amount: r2(l.invoice / (l.group === 'Equipment' ? l.qty : 1)) };
      cur.qty += l.group === 'Equipment' ? l.qty : 1;
      out.set(k, cur);
    }
    return [...out.values()];
  }

  // the client's CC accounts: the "CC accounts" addresses and contact people ticked CC (not the main address)
  const isEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());
  const ccOf = (c, main) => [...new Set([...String((c && c.data.ccEmails) || '').split(/[\s,;]+/), ...((c && c.data.contacts) || []).filter((x) => x.cc).map((x) => x.email)]
    .map((e) => String(e || '').trim().toLowerCase()).filter((e) => isEmail(e) && e !== String(main || '').trim().toLowerCase()))];
  const clientEmailOf = (c) => (c ? String(c.data.email || ((c.data.contacts || []).find((x) => x.primary && x.email) || (c.data.contacts || []).find((x) => x.email) || {}).email || '').trim() : '');
  // a client's own price for a product or service
  const rateFor = (client, l) => { const r = client && l.service && (client.data.rates || []).find((x) => x.service === l.service); return r && r.rate !== '' && r.rate !== undefined ? r2(r.rate) : l.rate; };

  async function create(team, { kind, client, production, booking, lines, title } = {}, by) {
    if (!STATUS[kind]) fail(400, 'A quote or an invoice?');
    const b = await billing(team);
    const prod = production ? await typed(team, production, 'production') : null;
    if (production && !prod) fail(404, 'No such production');
    let cl = client ? await typed(team, client, 'client') : null;
    if (client && !cl) fail(404, 'No such client');
    if (!cl && prod && prod.data.clientRef) cl = await typed(team, prod.data.clientRef, 'client');
    const date = today(), ls = [];
    if (b.bookingFeeOn && b.bookingFee > 0) ls.push({ item: b.bookingFeeLabel || 'Booking fee', description: b.bookingFeeText, qty: 1, rate: b.bookingFee, fee: true, date: (prod && prod.data.date) || '' });
    if (prod) for (const l of await linesOf(prod)) ls.push({ item: l.label, qty: l.qty, rate: l.amount, date: prod.data.date || '' });
    if (Array.isArray(lines)) ls.push(...lines.slice(0, 200));
    const data = { kind, number: await nextNumber(team, kind), client: cl ? cl.id : '', clientName: cl ? cl.data.name : (prod && prod.data.client) || '', clientEmail: cl ? '' : (prod && prod.data.clientEmail) || '',
      production: prod ? prod.id : '', booking: booking || (prod && prod.data.booking) || '', title: str(title || (prod && prod.data.name) || '', 160), date,
      due: plusDays(date, kind === 'quote' ? b.quoteDays : (cl && Number(cl.data.terms) > 0 ? Number(cl.data.terms) : b.terms)),
      lines: ls.map(cleanLine).map((l) => ({ ...l, rate: rateFor(cl, l) })).filter((l) => l.item || l.description),
      discount: cl ? Math.max(0, Math.min(100, Number(cl.data.discount) || 0)) : 0, discountType: 'percent', vatRate: b.vatRate, notes: '', terms: '', poNumber: '',
      status: 'Draft', payments: [], createdBy: str(by, 120), createdAt: Date.now() };
    const doc = await app.save(team, 'invoice', newId('inv_'), data, '');
    log(`Invoices: ${data.number} made${prod ? ' for ' + prod.data.name : ''}`);
    return shape(doc);
  }
  async function docOf(team, id) { const d = await typed(team, id, 'invoice'); if (!d) fail(404, 'No such quote or invoice'); return d; }
  async function one(team, id) { return shape(await docOf(team, id)); }
  async function list(team, { client, production, kind } = {}) {
    return (await all(team)).filter((d) => (!client || d.data.client === client) && (!production || d.data.production === production) && (!kind || d.data.kind === kind))
      .map((d) => shape(d, { full: false })).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number).localeCompare(String(a.number)));
  }

  async function update(team, id, b, by) {
    const d = await docOf(team, id), x = { ...d.data };
    if (b.number !== undefined && b.number !== x.number) {
      const n = str(b.number, 40).trim();
      if (!n) fail(400, 'Give it a number');
      if ((await all(team)).some((o) => o.id !== id && o.data.number === n)) fail(409, `${n} is already used`);
      x.number = n;
    }
    if (b.client !== undefined) {
      const cl = b.client ? await typed(team, b.client, 'client') : null;
      if (b.client && !cl) fail(404, 'No such client');
      x.client = cl ? cl.id : ''; if (cl) { x.clientName = cl.data.name; x.clientEmail = ''; }
    }
    if (b.clientName !== undefined && !x.client) x.clientName = str(b.clientName, 160);
    if (b.clientEmail !== undefined) x.clientEmail = str(b.clientEmail, 160).trim();
    if (b.production !== undefined) { const p = b.production ? await typed(team, b.production, 'production') : null; x.production = p ? p.id : ''; }
    for (const [k, n] of [['title', 160], ['notes', 4000], ['terms', 4000], ['poNumber', 60]]) if (b[k] !== undefined) x[k] = str(b[k], n);
    for (const k of ['date', 'due']) if (b[k] !== undefined && isDate(b[k])) x[k] = b[k];
    if (Array.isArray(b.lines)) x.lines = b.lines.slice(0, 300).map(cleanLine).filter((l) => l.item || l.description || l.rate);
    if (b.discount !== undefined) x.discount = Math.max(0, Number(b.discount) || 0);
    if (b.discountType !== undefined) x.discountType = b.discountType === 'amount' ? 'amount' : 'percent';
    if (x.discountType === 'percent') x.discount = Math.min(100, x.discount || 0);
    if (b.vatRate !== undefined) x.vatRate = Math.max(0, Math.min(30, Number(b.vatRate) || 0));
    if (b.status !== undefined && b.status !== x.status) {
      if (!STATUS[x.kind].includes(b.status)) fail(400, 'Not a status for this');
      x.status = b.status;
      if (b.status === 'Sent') x.sentAt = x.sentAt || Date.now();
      // marked paid by hand: the rest is recorded as a payment, like Invoice Ninja
      if (b.status === 'Paid') { const t = totals(x); if (t.balance > 0) x.payments = [...(x.payments || []), { amount: t.balance, date: today(), method: 'Marked paid', ref: '', by: str(by, 120), at: Date.now() }]; x.paidAt = Date.now(); }
    }
    const saved = await app.save(team, 'invoice', id, x, '');
    return shape(saved);
  }
  async function addPayment(team, id, p, by) {
    const d = await docOf(team, id), x = { ...d.data };
    if (x.kind !== 'invoice') fail(400, 'Payments are for invoices');
    const amount = r2(p.amount);
    if (!(amount !== 0)) fail(400, 'How much was paid?');
    x.payments = [...(x.payments || []), { amount, date: isDate(p.date) ? p.date : today(), method: str(p.method || 'EFT', 40), ref: str(p.ref, 80), by: str(by, 120), at: Date.now() }];
    const t = totals(x);
    x.status = t.balance <= 0 ? 'Paid' : 'Partial';
    if (x.status === 'Paid') x.paidAt = Date.now();
    return shape(await app.save(team, 'invoice', id, x, ''));
  }
  async function removePayment(team, id, index) {
    const d = await docOf(team, id), x = { ...d.data }, ps = [...(x.payments || [])];
    if (!ps[index]) fail(404, 'No such payment');
    ps.splice(index, 1); x.payments = ps;
    const t = totals(x);
    if (x.kind === 'invoice' && ['Paid', 'Partial'].includes(x.status)) x.status = t.paid <= 0 ? 'Sent' : t.balance <= 0 ? 'Paid' : 'Partial';
    return shape(await app.save(team, 'invoice', id, x, ''));
  }
  async function convert(team, id, by) {
    const d = await docOf(team, id), q = d.data;
    if (q.kind !== 'quote') fail(400, 'Only a quote becomes an invoice');
    if (q.convertedTo && await get(q.convertedTo)) fail(409, 'This quote is an invoice already');
    const b = await billing(team), cl = q.client ? await typed(team, q.client, 'client') : null, date = today();
    const data = { ...q, kind: 'invoice', number: await nextNumber(team, 'invoice'), date, due: plusDays(date, cl && Number(cl.data.terms) > 0 ? Number(cl.data.terms) : b.terms), status: 'Draft', payments: [], quote: d.id,
      signature: undefined, contract: undefined, sentAt: undefined, convertedTo: undefined, source: undefined, createdBy: str(by, 120), createdAt: Date.now() };
    for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
    const inv = await app.save(team, 'invoice', newId('inv_'), data, '');
    await app.save(team, 'invoice', d.id, { ...q, status: q.status === 'Accepted' ? 'Accepted' : 'Converted', convertedTo: inv.id }, '');
    return shape(inv);
  }
  async function duplicate(team, id, kind, by) {
    const d = await docOf(team, id), k = STATUS[kind] ? kind : d.data.kind, b = await billing(team), date = today();
    const data = { ...d.data, kind: k, number: await nextNumber(team, k), date, due: plusDays(date, k === 'quote' ? b.quoteDays : b.terms), status: 'Draft', payments: [], createdBy: str(by, 120), createdAt: Date.now() };
    for (const key of ['signature', 'contract', 'sentAt', 'paidAt', 'convertedTo', 'quote', 'source', 'viewedAt']) delete data[key];
    return shape(await app.save(team, 'invoice', newId('inv_'), data, ''));
  }
  async function remove(team, id, userId) { await docOf(team, id); await app.remove(id, userId || ''); return {}; }

  // ---- many at once (the list's ticks): one action on each; what could not be done is reported, the rest goes ahead
  //   status (opts.status) · paid (the balance, opts.date / opts.method) · send · convert · duplicate · delete
  async function bulk(team, ids, action, opts = {}, by, userId) {
    ids = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, 200);
    if (!ids.length) fail(400, 'Choose quotes or invoices first');
    if (!['status', 'paid', 'send', 'convert', 'duplicate', 'delete'].includes(action)) fail(400, 'Unknown action');
    const done = [], failed = [], made = [];
    for (const id of ids) {
      let d;
      try { d = await docOf(team, id); } catch (e) { failed.push({ id, number: '', error: e.message }); continue; }
      const x = d.data, no = x.number;
      try {
        if (action === 'status') {
          const st = String(opts.status || '');
          if (!(STATUS[x.kind] || []).includes(st)) throw new Error(`${st} is not a status of a ${x.kind}`);
          if (x.status === st) { done.push(id); continue; }
          await update(team, id, { status: st }, by);
        } else if (action === 'paid') {
          if (x.kind !== 'invoice') throw new Error('not an invoice');
          if (['Draft', 'Cancelled'].includes(x.status)) throw new Error(x.status === 'Draft' ? 'still a draft' : 'cancelled');
          const t = totals(x);
          if (!(t.balance > 0)) { done.push(id); continue; }
          await addPayment(team, id, { amount: t.balance, date: opts.date, method: opts.method || 'EFT', ref: opts.ref || '' }, by);
        } else if (action === 'send') {
          await send(team, id, {}, by);
        } else if (action === 'convert') {
          if (x.kind !== 'quote') throw new Error('not a quote');
          made.push(await convert(team, id, by));
        } else if (action === 'duplicate') {
          made.push(await duplicate(team, id, undefined, by));
        } else if (action === 'delete') {
          if (x.kind === 'invoice' && (x.payments || []).length) throw new Error('has payments (cancel it instead)');
          await remove(team, id, userId);
        }
        done.push(id);
      } catch (e) { failed.push({ id, number: no, error: e.message }); }
    }
    return { done, failed, made };
  }
  // the PDFs of many in one ZIP file
  async function pdfZip(team, ids) {
    ids = [...new Set((ids || []).map(String))].slice(0, 200);
    if (!ids.length) fail(400, 'Choose quotes or invoices first');
    const files = [];
    for (const id of ids) { const f = await pdf(team, id); files.push({ name: f.name, data: f.buf }); }
    return { buf: require('./zip').zip(files), name: `Quotes and invoices ${today()}.zip` };
  }
  // a spreadsheet (CSV) of many, or of all when no ids
  async function csv(team, ids) {
    const want = ids && ids.length ? new Set(ids.map(String)) : null;
    const rows = (await list(team)).filter((x) => !want || want.has(x.id)).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)));
    const q = (v) => { const s = String(v === undefined || v === null ? '' : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['Type', 'Number', 'Date', 'Due', 'Client', 'For', 'Status', 'Subtotal', 'VAT', 'Total', 'Paid', 'Balance', 'Sent to'];
    const lines = rows.map((x) => { const t = totals(x); return [x.kind === 'quote' ? 'Quote' : 'Invoice', x.number, x.date, x.due, x.clientName, x.title || '', x.state || x.status, t.subtotal, t.vat, t.total, t.paid, x.kind === 'invoice' ? t.balance : '', x.sentTo || ''].map(q).join(','); });
    return { buf: Buffer.from('\uFEFF' + [head.join(','), ...lines].join('\r\n') + '\r\n', 'utf8'), name: `Quotes and invoices ${today()}.csv` };
  }

  // ---- the client signs a quote (portal): accepted, the production is confirmed, the team hears
  async function sign(team, id, { name, image, email, ip, method, acknowledged }) {
    const d = await docOf(team, id), x = { ...d.data };
    if (x.kind !== 'quote') fail(400, 'Only quotes are signed');
    if (x.status === 'Draft') fail(409, 'This quote is not sent yet');
    if (x.signature) fail(409, `This quote was signed by ${x.signature.name}`);
    if (['Declined', 'Converted'].includes(x.status)) fail(409, 'This quote is not open any more');
    const nm = str(name, 120).trim();
    if (nm.length < 2) fail(400, 'Type your full name');
    const img = String(image || '');
    if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 700000) fail(400, method === 'upload' ? 'Load a picture of your signature (PNG or JPG)' : 'Sign in the box first');
    const b0 = await billing(team);
    if (b0.acknowledge && acknowledged !== true) fail(400, 'Tick that you have read the clauses pointed out');
    const at = Date.now();
    x.signature = { name: nm, image: img, email: str(email, 160), ip: str(ip, 60), at, method: method === 'upload' ? 'upload' : 'draw' };
    // the contract: what was agreed, frozen as it was when they signed (later changes to the terms do not change it)
    const b = await billing(team), t = totals(x);
    const terms = { docTerms: termsOf(x, b), conditions: b.conditions || '' };
    const company = { name: app.config.publicName || b.legalName || ((await get(team)) || { data: {} }).data.name || '', legalName: b.legalName, regNo: b.regNo, vatNo: b.vatNo, address: b.address, email: b.email };
    const body = JSON.stringify({ number: x.number, title: x.title || '', client: x.clientName || '', total: t.total, lines: (x.lines || []).map((l) => [l.item, l.qty, l.rate]), terms, name: nm, email: x.signature.email, at });
    x.contract = { at, number: x.number, title: x.title || '', total: t.total, vat: t.vat, company, terms, acknowledged: b.acknowledge || '', hash: require('node:crypto').createHash('sha256').update(body).digest('hex') };
    x.status = 'Accepted';
    const saved = await app.save(team, 'invoice', id, x, '');
    if (x.production) {
      const p = await typed(team, x.production, 'production');
      if (p && ['Planned', '', undefined].includes(p.data.status)) await app.save(team, 'production', p.id, { ...p.data, status: 'Confirmed', quoteSigned: x.number }, '');
    }
    if (x.booking && app.bookings && app.bookings.refresh) app.bookings.refresh(x.booking).catch(() => {});
    const to = (await app.store.list(team, 'member')).filter((m) => !m.deleted && Schema.CAN.edit(m.data.role)).map((m) => m.data.email);
    const url = String(app.config.adminUrl || app.config.publicUrl || '').replace(/\/+$/, '') + '/app/#/doc/' + id;
    if (app.push) app.push.send(to, { kind: 'booking', title: `Quote ${x.number} signed`, body: `${nm} (${x.clientName || ''}) accepted ${money(totals(x).total)}.${x.production ? ' The production is confirmed.' : ''}`, url }).catch(() => {});
    if (app.mail) app.mail.send(to, { subject: `Quote ${x.number} signed by ${nm}`, title: `Quote ${x.number} accepted`, lines: [`${nm} signed quote ${x.number} for ${x.clientName || 'the client'} (${money(totals(x).total)}).`, x.production ? 'The production is now Confirmed.' : ''].filter(Boolean), button: { url, label: 'Open the quote' } }).catch(() => {});
    log(`Invoices: ${x.number} signed by ${nm}`);
    return shape(saved);
  }

  // ---- the PDF, laid out like RegemarkFP's Invoice Ninja documents
  async function pdf(team, id) {
    const d = await docOf(team, id), x = d.data, t = totals(x), b = await billing(team), org = ((await get(team)) || {}).data || {};
    const cl = x.client ? await typed(team, x.client, 'client') : null, c = cl ? cl.data : {};
    const accent = b.accent || '#1a8cff', quote = x.kind === 'quote';
    const doc = makePdf({ title: `${quote ? 'Quote' : 'Invoice'} ${x.number}`, footer: [b.legalName || org.name, b.regNo && 'Reg. ' + b.regNo, b.vatNo && 'VAT ' + b.vatNo].filter(Boolean).join('  ·  ') });
    const M = doc.left, W = doc.width;
    let logo = null;
    if (org.image) { try { const im = await app.store.get(org.image); if (im && !im.deleted) logo = loadImage(await app.blobs.get(im)); } catch { logo = null; } }
    const top = doc.y;
    let logoH = 0;
    if (logo) { const s = Math.min(200 / logo.w, 78 / logo.h, 1.5), w = logo.w * s; logoH = logo.h * s; doc.image(logo, M - (200 - w), top, 200, 78); }
    // the company (middle) and its address (right)
    const lines = (s) => String(s || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    let yy = top - 10;
    const col = (x0, rows) => { let y = top - 10; for (const r of rows) { doc.text(x0, y, r.text, { size: 9.5, color: r.color || '#1d1d1d', bold: !!r.bold }); y -= 14.5; } return y; };
    const y1 = col(M + 215, [{ text: b.legalName || org.name || '', color: accent }, ...[b.email || org.email, b.phone || org.phone, b.website].filter(Boolean).map((v) => ({ text: v }))]);
    const y2 = col(M + 375, lines(b.address).map((v) => ({ text: v })));
    yy = Math.min(y1, y2, top - logoH) - 22;
    doc.y = yy;
    doc.para([{ text: quote ? 'QUOTE' : (b.vatNo && t.vat ? 'TAX INVOICE' : 'INVOICE'), color: accent }], { size: 10, after: 6 });
    doc.hline(M, M + W, doc.y, '#d0d0d0', 0.8); doc.y -= 12;
    // the document's numbers (left) and the client (right)
    const clientTotal = cl ? r2((await all(team)).filter((o) => o.data.client === cl.id && o.data.kind === 'invoice' && !['Draft', 'Cancelled'].includes(o.data.status)).reduce((n, o) => n + totals(o.data).balance, 0)) : t.balance;
    const meta = quote ? [['Quote Number', x.number], ['Quote Date', dmy(x.date)], ['Valid Until', dmy(x.due)], ['Quote Total', money(t.total)]]
      : [['Invoice Number', x.number], ['Invoice Date', dmy(x.date)], ['Due Date', dmy(x.due)], ['Invoice Total', money(t.total)], ['Balance Due', money(t.balance)], ['Account Balance', money(clientTotal)]];
    if (x.poNumber) meta.push(['PO Number', x.poNumber]);
    const m0 = doc.y;
    let ym = m0;
    for (const [k, v] of meta) { doc.text(M + 2, ym - 9.5, k, { size: 9.5 }); doc.text(M + 106, ym - 9.5, v, { size: 9.5 }); ym -= 15; }
    let yc = m0;
    const crow = (txt, bold) => { if (!txt) return; for (const ln of doc.wrap([{ text: txt, bold }], W - 270, 9.5)) { doc.text(M + 270, yc - 9.5, ln.map((r) => r.text).join(''), { size: 9.5, bold }); yc -= 15; } };
    crow(c.name || x.clientName || '', true);
    crow(c.vatNo ? 'VAT ' + c.vatNo : c.regNo || '');
    for (const l of lines(c.address)) crow(l);
    crow(c.phone || '');
    crow(clientEmailOf(cl) || x.clientEmail || '');
    if (x.title) { yc -= 4; crow((quote ? 'For: ' : 'Re: ') + x.title); }
    doc.y = Math.min(ym, yc) - 8;
    doc.hline(M, M + W, doc.y, '#d0d0d0', 0.8); doc.y -= 6;
    // the lines
    const hasDisc = (x.lines || []).some((l) => Number(l.discount) > 0);
    doc.table([{ label: 'Item', w: 1.55 }, { label: 'Production/\nRental Date', w: 1.2 }, { label: 'Description', w: 2.4 }, { label: 'Unit Cost', w: 1.3 }, { label: 'Quantity', w: 1.05 }, { label: 'Discount', w: 1.05 }, { label: 'Line Total', w: 1.35, align: 'right' }],
      (x.lines || []).map((l, i) => ({ cells: [[{ text: l.item || '', color: accent }], dmy(l.date), htmlText(l.description), money(l.rate), String(l.qty), hasDisc && Number(l.discount) ? `${Number(l.discount)}%` : '', money(t.lineTotals[i])] })),
      { headFill: '#ffffff', headColor: '#111111', size: 9, pad: 6, zebra: '#f4f4f4', lines: '#d6d6d6' });
    // invoice terms + bank (left), totals (right)
    const tot = [['Net', money(t.net)]];
    if (t.discountAmount) tot.push([x.discountType === 'amount' ? 'Discount' : `Discount ${Number(x.discount)}%`, '-' + money(t.discountAmount)]);
    tot.push(['Subtotal', money(t.subtotal)]);
    if (Number(x.vatRate)) tot.push([`VAT ${Number(x.vatRate)}%`, money(t.vat)]);
    tot.push(['Total', money(t.total)]);
    if (!quote) tot.push(['Paid to Date', money(t.paid)], ['Balance Due', money(t.balance)]);
    doc.ensure(Math.max(tot.length * 16 + 30, 140));
    doc.y -= 12;
    const t0 = doc.y;
    tot.forEach(([k, v], i) => { const yv = t0 - 10 - i * 16; doc.text(M + 345, yv, k, { size: 9.5 }); doc.text(M + W - 6 - doc.widthOf(v, false, 9.5), yv, v, { size: 9.5, bold: k === 'Balance Due' || (quote && k === 'Total') }); });
    doc.y = t0 - 8;
    doc.para([{ text: quote ? 'Quote Terms:' : 'Invoice Terms:', bold: true }], { size: 9.5, width: 320, after: 6 });
    const docTerms = termsOf(x, b);
    if (docTerms) doc.para(docTerms, { size: 9.5, width: 320, after: 6 });
    if (b.bank) doc.para([{ text: 'BANKING DETAILS\n' + b.bank, bold: true }], { size: 9.5, width: 320, lead: 1.25, after: 6 });
    if (x.notes) doc.para(htmlText(x.notes), { size: 9.5, width: 320, after: 6 });
    doc.y = Math.min(doc.y, t0 - tot.length * 16 - 14);
    // terms and conditions (always from the top of the page after the totals) and the tagline; the bank details are on the first page only
    if (b.conditions) {
      doc.newPage();
      doc.para([{ text: 'Terms and Conditions', bold: false }], { size: 14, after: 8 });
      for (const raw of String(b.conditions).split(/\n/)) {
        const l = raw.trim();
        if (!l) { doc.space(4); continue; }
        if (/^\d+\.\s+\S/.test(l) && l.length < 70 && !/^\d+\.\d/.test(l)) doc.para([{ text: l, bold: true }], { size: 9.5, after: 4 });
        else if (/^[-•*]\s+/.test(l)) doc.para('•  ' + l.replace(/^[-•*]\s+/, ''), { size: 9.5, x: M + 14, width: W - 14, after: 2 });
        else doc.para(l, { size: 9.5, after: 5 });
      }
    }
    // small print (a copy of the terms and conditions pasted there is left out: they are printed above already)
    const small = htmlText(b.notes);
    if (small && !(b.conditions && /^\W*terms\s*(and|&)\s*conditions\b/i.test(small))) { doc.space(6); doc.para(small, { size: 8.5, color: '#555555' }); }
    if (b.tagline) { doc.space(12); doc.para([{ text: b.tagline.toUpperCase(), color: '#00b85c' }], { size: 10, after: 8 }); }
    if (!quote && x.status === 'Paid') { doc.space(8); doc.para([{ text: `PAID${x.paidAt ? ' on ' + dmy(new Date(x.paidAt).toISOString().slice(0, 10)) : ''}`, bold: true, color: '#1a7f45' }], { size: 12 }); }
    const prod = x.production ? await get(x.production) : null;
    return { buf: doc.finish(), name: `${quote ? 'Quote' : 'Invoice'} ${x.number}${x.title || (prod && prod.data.name) ? ' - ' + (x.title || prod.data.name) : ''}`.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120) + '.pdf' };
  }

  // ---- the signed contract (Quotes & invoices → a signed quote → Contract): the quote's summary, the terms and
  // conditions exactly as they were when the client signed, and the signature with when, who and from where
  async function contractPdf(team, id) {
    const d = await docOf(team, id), x = d.data, s = x.signature, k = x.contract;
    if (x.kind !== 'quote' || !s || !k) fail(404, 'This quote is not signed yet');
    const cl = x.client ? await typed(team, x.client, 'client') : null, c = cl ? cl.data : {};
    const doc = makePdf({ title: `Contract ${x.number}`, footer: [k.company.legalName || k.company.name, k.company.regNo && 'Reg. ' + k.company.regNo, k.company.vatNo && 'VAT ' + k.company.vatNo].filter(Boolean).join('  ·  ') });
    const M = doc.left;
    const when = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    doc.para([{ text: 'Service agreement', bold: true }], { size: 20, after: 4 });
    doc.para(`Acceptance of quote ${x.number}${k.title ? ' – ' + k.title : ''}`, { size: 11, color: '#444444', after: 14 });
    doc.para([{ text: 'Between', bold: true }], { size: 10, after: 2 });
    doc.para([k.company.legalName || k.company.name, k.company.regNo && 'Reg. ' + k.company.regNo, k.company.vatNo && 'VAT ' + k.company.vatNo, k.company.email].filter(Boolean).join(' · '), { size: 10, after: 8 });
    doc.para([{ text: 'and the client', bold: true }], { size: 10, after: 2 });
    doc.para([c.name || x.clientName, c.regNo && 'Reg./ID ' + c.regNo, c.vatNo && 'VAT ' + c.vatNo, String(c.address || '').split(/\n/).filter(Boolean).join(', ')].filter(Boolean).join(' · '), { size: 10, after: 12 });
    doc.para(`The client accepts quote ${x.number} for ${money(k.total)} (VAT ${money(k.vat)} included), the quote's terms and the terms and conditions below, as they stood when this agreement was signed.`, { size: 10, after: 12 });
    if (k.terms.docTerms) { doc.para([{ text: 'Quote terms', bold: true }], { size: 11, after: 4 }); doc.para(k.terms.docTerms, { size: 9.5, after: 10 }); }
    if (k.terms.conditions) {
      doc.para([{ text: 'Terms and conditions', bold: true }], { size: 11, after: 6 });
      for (const raw of String(k.terms.conditions).split(/\n/)) { const l = raw.trim(); if (!l) { doc.space(4); continue; } doc.para(l, { size: 9, after: 3 }); }
      doc.space(8);
    }
    if (k.acknowledged) { doc.para([{ text: 'Pointed out to the client and confirmed: ', bold: true }, { text: k.acknowledged }], { size: 9.5, after: 10 }); }
    doc.ensure(150);
    doc.para([{ text: 'Signed by the client', bold: true }], { size: 11, after: 8 });
    const y0 = doc.y;
    if (s.image) { try { const img = loadImage(Buffer.from(s.image.split(',')[1], 'base64')); doc.image(img, M, y0, 200, 60); } catch { /* the name below still shows */ } }
    const ly = y0 - 66;
    doc.hline(M, M + 210, ly, '#333333', 0.7); doc.hline(M + 235, M + 400, ly, '#333333', 0.7);
    doc.text(M + 237, ly + 4, s.name, { size: 10 });
    doc.text(M, ly - 11, s.method === 'upload' ? 'Signature (picture loaded)' : 'Signature (drawn)', { size: 8.5, color: '#555555' }); doc.text(M + 235, ly - 11, 'Full name', { size: 8.5, color: '#555555' });
    doc.y = ly - 22;
    doc.para(`Signed electronically on ${when(s.at)}${s.email ? ' by ' + s.email : ''}${s.ip ? ' from ' + s.ip : ''}, in the client portal.`, { size: 8.5, color: '#555555', after: 4 });
    doc.para(`Fingerprint of this agreement (SHA-256): ${k.hash}`, { size: 7.5, color: '#777777' });
    return { buf: doc.finish(), name: `Contract ${x.number}${k.title ? ' - ' + k.title : ''}`.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120) + '.pdf' };
  }

  // ---- email it: the PDF attached, and a button to the client's portal (sign the quote / pay the invoice)
  async function send(team, id, { to, note, cc } = {}, by) {
    if (!app.mail || !app.mail.enabled()) fail(400, 'Email is not set up on this website yet');
    let d = await docOf(team, id), x = d.data;
    let cl = x.client ? await typed(team, x.client, 'client') : null;
    const email = String(to || x.clientEmail || clientEmailOf(cl) || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Give the client\'s email address');
    // a client without a record gets one, so they have a portal
    if (!cl && app.portal) {
      cl = await app.save(team, 'client', newId('cli_'), { name: x.clientName || email, email, contacts: [{ name: x.clientName || '', email, primary: true }] }, '');
      d = await app.save(team, 'invoice', id, { ...x, client: cl.id, clientEmail: '' }, ''); x = d.data;
    }
    const portal = cl && app.portal ? await app.portal.linkFor(cl, email, by) : '';
    // copies: the CC accounts given with this email (as typed in the Email box), else the client's
    const copies = (Array.isArray(cc) ? cc : cc !== undefined ? String(cc).split(/[\s,;]+/) : ccOf(cl, email)).map((e) => String(e || '').trim().toLowerCase()).filter((e) => isEmail(e) && e !== email.toLowerCase()).slice(0, 10);
    const f = await pdf(team, id), b = await billing(team), t = totals(x), org = ((await get(team)) || {}).data || {};
    const quote = x.kind === 'quote', what = quote ? 'quote' : 'invoice';
    const buttons = portal ? [{ url: `${portal}?doc=${encodeURIComponent(id)}`, label: quote ? 'Review and sign the quote' : app.pay && app.pay.enabled() && t.balance > 0 ? `Pay ${money(t.balance)} now` : 'Open your client portal' }] : [];
    const message = (btns, copyNote) => ({ kind: 'invoice', buttons: btns, subject: `${quote ? 'Quote' : 'Invoice'} ${x.number} from ${b.legalName || org.name || ''}${x.title ? ': ' + x.title : ''}`, title: `${quote ? 'Quote' : 'Invoice'} ${x.number}`,
      lines: [`Please find our ${what}${x.title ? ' for ' + x.title : ''} attached.`, quote ? 'To go ahead, sign the quote in your client portal: the production is confirmed once it is signed.' : '', portal ? 'Your client portal has all your quotes, invoices, productions and adverts, and you can add colleagues there.' : '', note ? str(note, 1000) : '', by ? `Sent by ${by}.` : ''].filter(Boolean),
      sections: [{ heading: quote ? 'Quote' : 'Invoice', rows: [['Number', x.number], ['Date', dmy(x.date)], [quote ? 'Valid until' : 'Due', dmy(x.due)], [quote ? 'Total' : 'Balance due', money(quote ? t.total : t.balance)]] }, ...(!quote && b.bank ? [{ heading: 'Banking details', rows: [['', b.bank], ['Reference', x.number]] }] : [])],
      attachments: [{ filename: f.name, content: f.buf, contentType: 'application/pdf' }], footer: (copyNote ? copyNote + ' · ' : '') + (b.legalName || org.name || '') });
    const res = await app.mail.send(email, message(buttons, copies.length ? `Copies to ${copies.join(', ')}` : ''));
    if (!res.sent) fail(502, 'The email could not be sent: ' + (res.error || 'unknown'));
    // each CC account gets the same email, with a portal link of their own (they can see and pay it there too)
    const ccSent = [];
    for (const c of copies) {
      try {
        const link = cl && app.portal ? await app.portal.linkFor(cl, c, by) : '';
        const btns = link ? [{ url: `${link}?doc=${encodeURIComponent(id)}`, label: buttons[0] ? buttons[0].label : 'Open your client portal' }] : [];
        const r = await app.mail.send(c, message(btns, `A copy: this was sent to ${email}`));
        if (r.sent) ccSent.push(c);
      } catch (e) { log(`Invoices: copy of ${x.number} to ${c} not sent: ${e.message}`); }
    }
    const cur = (await get(id)).data;
    await app.save(team, 'invoice', id, { ...cur, status: cur.status === 'Draft' ? 'Sent' : cur.status, sentAt: Date.now(), sentTo: email, sentCc: ccSent }, '');
    if (x.booking && app.bookings && app.bookings.refresh) app.bookings.refresh(x.booking).catch(() => {});
    log(`Invoices: ${x.number} emailed to ${email}${ccSent.length ? ' (copies: ' + ccSent.join(', ') + ')' : ''}`);
    return { sent: true, to: email, cc: ccSent, portal };
  }

  // ---- reminders (1.63.0): an unpaid invoice past its due date, or a quote not signed yet. By hand ("Send reminder"),
  // or by themselves when the billing details say so: invoices 1, 7 and 14 days after the due date, quotes 3 and 7 days
  // after they were sent. Every reminder is kept on the document (reminders: [{ at, to, auto }]).
  const DAY = 86400e3;
  const ago = (ms) => Math.floor((Date.now() - ms) / DAY);
  function reminderDue(x) {
    const sent = (x.reminders || []).length, last = sent ? x.reminders[sent - 1].at : 0;
    if (last && Date.now() - last < 2 * DAY) return false;
    if (x.kind === 'invoice' && x.state === 'Overdue') { const late = Math.floor((Date.now() - Date.parse(x.due + 'T12:00:00Z')) / DAY); return [1, 7, 14].filter((d) => late >= d).length > sent; }
    if (x.kind === 'quote' && x.state === 'Sent' && !x.signature && x.sentAt) return [3, 7].filter((d) => ago(x.sentAt) >= d).length > sent;
    return false;
  }
  async function remind(team, id, by, { auto = false } = {}) {
    if (!app.mail || !app.mail.enabled()) fail(400, 'Email is not set up on this website yet');
    const d = await docOf(team, id), x = shape(d);
    const quote = x.kind === 'quote';
    if (quote ? !(x.state === 'Sent' || x.state === 'Expired') || x.signature : !(x.balance > 0) || ['Draft', 'Cancelled', 'Paid'].includes(x.status)) fail(400, quote ? 'Only a sent quote that is not signed yet gets a reminder' : 'Only an invoice with something still owed gets a reminder');
    const cl = x.client ? await typed(team, x.client, 'client') : null;
    const email = String(x.sentTo || x.clientEmail || clientEmailOf(cl) || '').trim();
    if (!isEmail(email)) fail(400, 'Give the client\'s email address (send the document once first)');
    const portal = cl && app.portal ? await app.portal.linkFor(cl, email, by) : '';
    const f = await pdf(team, id), b = await billing(team), org = ((await get(team)) || {}).data || {}, company = b.legalName || org.name || '';
    const late = !quote && x.due ? Math.max(0, Math.floor((Date.now() - Date.parse(x.due + 'T12:00:00Z')) / DAY)) : 0;
    const res = await app.mail.send(email, { kind: 'invoice',
      subject: quote ? `Reminder: quote ${x.number} from ${company} is waiting for your signature` : `Reminder: invoice ${x.number} from ${company}${late ? ` is ${late} day${late === 1 ? '' : 's'} overdue` : ''}`,
      title: quote ? `Quote ${x.number} is waiting for you` : `Invoice ${x.number}: ${money(x.balance)} still due`,
      lines: [quote ? `A friendly reminder: our quote${x.title ? ' for ' + x.title : ''} is waiting for your signature. Your date is confirmed once it is signed.` : `A friendly reminder: ${money(x.balance)} on invoice ${x.number}${x.title ? ' (' + x.title + ')' : ''} was due on ${dmy(x.due)}.`,
        quote ? 'Any questions or changes? Simply reply to this email.' : 'Already paid? Thank you – please send us the proof of payment so we can mark it as paid.'],
      buttons: portal ? [{ url: `${portal}?doc=${encodeURIComponent(id)}`, label: quote ? 'Review and sign the quote' : app.pay && app.pay.enabled() ? `Pay ${money(x.balance)} now` : 'Open your client portal' }] : [],
      sections: !quote && b.bank ? [{ heading: 'Banking details', rows: String(b.bank).split(/\r?\n/).filter(Boolean).map((l) => [l]) }] : [],
      attachments: [{ filename: f.name, content: f.buf, contentType: 'application/pdf' }], footer: company });
    if (!res.sent) fail(502, 'The email could not be sent: ' + (res.error || 'unknown'));
    const cur = (await get(id)).data;
    await app.save(team, 'invoice', id, { ...cur, reminders: [...(cur.reminders || []), { at: Date.now(), to: email, auto: !!auto }].slice(-20) }, '');
    log(`Invoices: ${auto ? 'automatic ' : ''}reminder for ${x.number} emailed to ${email}`);
    return { sent: true, to: email };
  }
  async function autoReminders() {
    if (app.isLocal || !app.mail || !app.mail.enabled()) return;
    const teams = new Set((await app.store.listType('invoice')).filter((d) => !d.deleted).map((d) => d.team));
    for (const team of teams) {
      const b = await billing(team);
      if (!b.remindInvoices && !b.remindQuotes) continue;
      for (const x of await list(team)) {
        if (!(x.kind === 'invoice' ? b.remindInvoices : b.remindQuotes) || !reminderDue(x)) continue;
        await remind(team, x.id, 'automatic reminder', { auto: true }).catch((e) => log(`Invoices: reminder for ${x.number} not sent: ${e.message}`));
      }
    }
  }
  const remindTimer = app.isLocal ? null : setInterval(() => autoReminders().catch((e) => log('Invoice reminders:', e.message)), 3600e3);
  if (remindTimer && remindTimer.unref) remindTimer.unref();

  // ---- everything owed and to pay, for the team: documents (by state) and crew not yet paid on finished productions
  async function overview(team) {
    const prods = new Map((await app.store.list(team, 'production')).filter((d) => !d.deleted).map((d) => [d.id, d]));
    const docs = (await list(team)).map((x) => { const p = prods.get(x.production); return { ...x, productionName: p ? p.data.name : '', productionNumber: p ? p.data.number || '' : '', client: x.clientName || '' }; });
    const crew = [];
    const cache = new Map(); const g = async (id) => { if (!cache.has(id)) cache.set(id, ((await get(id)) || {}).data || null); return cache.get(id); };
    for (const p of prods.values()) {
      if (p.data.date && p.data.date <= today()) for (const r of p.data.crew || []) {
        if (!r.crewMember || r.paid) continue;
        const role = await g(r.role), m = await g(r.crewMember);
        const days = Math.max(1, Number(p.data.days) || 1), rate = Number(r.rate) || Number(role && role.rate) || 0;
        crew.push({ kind: 'fee', production: p.id, productionName: p.data.name, date: p.data.date, person: r.crewMember, name: [m && m.name, m && m.surname].filter(Boolean).join(' '), role: (role && role.name) || '', amount: r2(rate * days) });
      }
    }
    // expenses crew paid out of their own pocket (1.11.8): approved ones are owed until they are marked Paid back; ones
    // still waiting for approval are listed but not counted
    const people = (await app.store.list(team, 'crewMember')).filter((d) => !d.deleted);
    const byEmail = new Map(people.filter((d) => d.data.email).map((d) => [String(d.data.email).trim().toLowerCase(), d]));
    const users = new Map();
    const nameOf = async (x) => {
      const em = String(x.submittedBy || '').trim().toLowerCase(), cm = em && byEmail.get(em);
      if (cm) return { person: cm.id, name: [cm.data.name, cm.data.surname].filter(Boolean).join(' ') };
      // added for someone else ("Paid by: Sam Camera"): that crew member
      const pb = String(x.paidBy || '').trim().toLowerCase();
      const named = pb && people.find((d) => [[d.data.name, d.data.surname].filter(Boolean).join(' '), d.data.name].some((n) => String(n || '').trim().toLowerCase() === pb));
      if (named) return { person: named.id, name: [named.data.name, named.data.surname].filter(Boolean).join(' ') };
      if (pb) return { person: 'paid:' + pb, name: x.paidBy };
      if (em && !users.has(em)) { const u = (await app.store.find('user', 'email', em).catch(() => []))[0]; users.set(em, u && !u.deleted ? u.data.name || '' : ''); }
      const un = em && users.get(em);
      // the account's name is a crew member's name (their crew record has another or no email): that crew member
      const same = un && people.find((d) => [[d.data.name, d.data.surname].filter(Boolean).join(' '), d.data.name].some((n) => String(n || '').trim().toLowerCase() === un.trim().toLowerCase()));
      if (same) return { person: same.id, name: [same.data.name, same.data.surname].filter(Boolean).join(' ') };
      return { person: em ? 'email:' + em : 'paid:' + String(x.paidBy || '').trim().toLowerCase(), name: un || x.paidBy || em || 'Unknown' };
    };
    for (const e of await app.store.list(team, 'expense')) {
      if (e.deleted || !['Approved', 'Submitted'].includes(e.data.status || 'Submitted')) continue;
      const x = e.data, p = prods.get(x.production), who = await nameOf(x);
      crew.push({ kind: 'expense', id: e.id, status: x.status || 'Submitted', counted: (x.status || 'Submitted') === 'Approved', production: x.production || '', productionName: p ? p.data.name : '',
        date: x.date || (p && p.data.date) || '', person: who.person, name: who.name, role: ['Expense', x.description, x.category].filter(Boolean).join(' · '), receipt: x.receipt || '', amount: r2(x.amount) });
    }
    const open = docs.filter((x) => x.kind === 'invoice' && ['Sent', 'Partial', 'Overdue'].includes(x.state));
    return { docs, crew: crew.sort((a, b) => String(a.date).localeCompare(String(b.date))), owed: r2(open.reduce((n, x) => n + x.balance, 0)),
      overdue: r2(docs.filter((x) => x.state === 'Overdue').reduce((n, x) => n + x.balance, 0)), quotesOpen: r2(docs.filter((x) => x.kind === 'quote' && x.state === 'Sent').reduce((n, x) => n + x.total, 0)), crewOwed: r2(crew.filter((c) => c.kind !== 'expense' || c.counted).reduce((n, c) => n + c.amount, 0)),
      expensesOwed: r2(crew.filter((c) => c.kind === 'expense' && c.counted).reduce((n, c) => n + c.amount, 0)), expensesWaiting: crew.filter((c) => c.kind === 'expense' && !c.counted).length };
  }
  const forProduction = async (prod) => (await all(prod.team)).filter((d) => d.data.production === prod.id).map((d) => shape(d, { full: false }));

  // ---- once, on the website: quotes and invoices kept on productions (before 0.1.48) become records of their own
  async function migrate() {
    if (app.isLocal) return 0;
    let n = 0;
    for (const p of await app.store.listType('production')) {
      if (p.deleted || !(p.data.invoices || []).length) continue;
      const have = new Set((await all(p.team)).map((d) => d.data.number));
      for (const x of p.data.invoices) {
        if (have.has(x.number)) continue;
        const data = { kind: x.kind, number: x.number, client: p.data.clientRef || '', clientName: p.data.client || '', clientEmail: p.data.clientEmail || '', production: p.id, booking: p.data.booking || '', title: p.data.name || '',
          date: x.date || today(), due: x.due || x.date || today(), lines: (x.lines || []).map((l) => cleanLine({ item: l.label, qty: l.qty, rate: l.amount, date: p.data.date || '' })), discount: 0, discountType: 'percent', vatRate: Number(x.vatRate) || 0,
          notes: x.notes || '', terms: '', poNumber: '', status: x.status === 'Paid' ? 'Paid' : x.status || 'Draft', payments: [], createdBy: x.createdBy || '', createdAt: x.createdAt || Date.now(), sentAt: x.sentAt, paidAt: x.paidAt };
        if (data.status === 'Paid') data.payments = [{ amount: totals(data).total, date: x.paidAt ? new Date(x.paidAt).toISOString().slice(0, 10) : data.date, method: 'Before 0.1.48', ref: '', at: x.paidAt || Date.now() }];
        for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
        await app.save(p.team, 'invoice', newId('inv_'), data, '');
        n++;
      }
      const cur = await get(p.id);
      if (cur) await app.save(p.team, 'production', p.id, { ...cur.data, invoices: [], invoicesMoved: Date.now() }, '');
    }
    if (n) log(`Invoices: ${n} quotes and invoices moved off their productions`);
    return n;
  }

  return { remind, reminderDue, autoReminders, billing, setBilling, nextNumbers, nextNumber, bumpTo, create, one, list, update, addPayment, removePayment, convert, duplicate, remove, sign, pdf, contractPdf, send, bulk, pdfZip, csv, termsOf, htmlText, overview, forProduction, migrate, linesOf, totals, statusOf, shape, cleanLine, clientEmailOf, ccOf, money, dmy, STATUS };
}

module.exports = { makeInvoices };
