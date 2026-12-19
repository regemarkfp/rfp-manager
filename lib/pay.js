'use strict';
// Paid streams with PayFast (one PayFast account for the whole website).
//  · A production can have a ticket price (live + its recordings); a channel can sell a pass for N days that covers
//    every paid stream on it. Prices are set by the channel's / production's team (Producers and Admins).
//  · Signed-in viewers: the purchase is on their account (any device). Others give an email address and get a
//    ticket link (…?ticket=tk_…) by email and on the return page.
//  · PayFast tells us about the payment on notify_url (ITN): signature, source address, amount and a confirmation
//    call back to PayFast are checked before a purchase counts as paid.
// Purchases are kept as "purchase" records outside the teams (team ''), with data.team = the team that sold it.
// The same checkout also takes: invoices paid online (kind 'invoice', from the client page), booking deposits (kind
// 'deposit', from the booking's tracking page) and software (kind 'software', on /software/<app>). What a paid one does
// is registered with onPaid(kind, fn) by the module it belongs to.
// The merchant details are set by a site admin (Settings → Server → PayFast, kept in kv "pay:config") or in the
// config / PAYFAST_* variables; the merchant key and passphrase never go back to the browser.
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const { newId, fail, log } = require('./util');

const PAYFAST_HOSTS = ['www.payfast.co.za', 'sandbox.payfast.co.za', 'w1w.payfast.co.za', 'w2w.payfast.co.za'];
const PAYFAST_RANGES = ['197.97.145.144/28', '41.74.179.192/27', '102.216.36.0/28', '102.216.36.128/28', '144.126.193.139/32'];

// PHP urlencode, as PayFast's signature expects: spaces as +, and !'()*~ encoded
const pfEncode = (v) => encodeURIComponent(String(v === undefined || v === null ? '' : v).trim()).replace(/%20/g, '+').replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
// the checkout form: fields in the order sent, blanks left out, passphrase last
function formSignature(pairs, passphrase) {
  const s = pairs.filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');
  return md5(s + (passphrase ? `&passphrase=${pfEncode(passphrase)}` : ''));
}
// the notification: every posted field in the order received except the signature
const itnParamString = (pairs) => pairs.filter(([k]) => k !== 'signature').map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');

function inRange(ip, cidr) {
  const [base, bits] = cidr.split('/'), n = (a) => a.split('.').reduce((x, y) => (x << 8) + (Number(y) & 255), 0) >>> 0;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false;
  const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (n(ip) & mask) === (n(base) & mask);
}
const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);

function makePay(app) {
  let saved = {};
  const loaded = app.store.kvGet('pay:config').then((v) => { saved = v || {}; }).catch(() => {});
  const conf = () => { const c = { ...(app.config.payfast || {}) }; for (const k of ['merchantId', 'merchantKey', 'passphrase']) if (saved[k]) c[k] = saved[k]; if (saved.sandbox !== undefined) c.sandbox = !!saved.sandbox; return c; };
  async function view() {
    await loaded;
    const c = conf();
    return { on: enabled(), sandbox: !!c.sandbox, merchantId: c.merchantId || '', hasKey: !!c.merchantKey, hasPassphrase: !!c.passphrase, notifyUrl: String(app.config.publicUrl || '').replace(/\/+$/, '') + '/api/pay/payfast/itn' };
  }
  async function setConfig(b = {}) {
    await loaded;
    const n = { ...saved };
    const str = (v, len) => String(v === undefined || v === null ? '' : v).trim().slice(0, len);
    if (b.merchantId !== undefined) { const v = str(b.merchantId, 20); if (v && !/^\d{5,15}$/.test(v)) fail(400, 'The merchant ID is the number on PayFast → Settings → Developer settings'); n.merchantId = v; }
    if (b.merchantKey) { const v = str(b.merchantKey, 40); if (!/^[a-z0-9]{8,40}$/i.test(v)) fail(400, 'The merchant key is letters and numbers, from PayFast → Settings → Developer settings'); n.merchantKey = v; }
    if (b.passphrase) n.passphrase = str(b.passphrase, 100);
    if (b.clearPassphrase) n.passphrase = '';
    if (b.sandbox !== undefined) n.sandbox = !!b.sandbox;
    if (b.off) { n.merchantId = ''; n.merchantKey = ''; n.passphrase = ''; }
    await app.store.kvSet('pay:config', n);
    saved = n;
    return view();
  }
  const enabled = () => !!(conf().merchantId && conf().merchantKey);
  // Test: send PayFast a signed R5.00 payment form (nothing is saved and nobody pays) and report what PayFast says:
  // its payment page (all good) or its error page, with the reasons PayFast lists there
  async function test({ email, base } = {}) {
    await loaded;
    if (!enabled()) fail(400, 'Type the merchant ID and key and save them first');
    const c = conf();
    base = String(base || app.config.publicUrl || '').replace(/\/+$/, '');
    const pairs = [['merchant_id', c.merchantId], ['merchant_key', c.merchantKey], ['return_url', base + '/'], ['cancel_url', base + '/'], ['notify_url', `${base}/api/pay/payfast/itn`],
      ['email_address', String(email || '').trim().toLowerCase()], ['m_payment_id', 'test_' + Date.now()], ['amount', '5.00'], ['item_name', 'Test payment']].filter(([, v]) => v);
    pairs.push(['signature', formSignature(pairs, c.passphrase)]);
    let r, text = '';
    try {
      r = await fetch(processUrl(), { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: pairs.map(([k, v]) => `${k}=${pfEncode(v)}`).join('&'), signal: AbortSignal.timeout(20000) });
      text = await r.text();
    } catch (e) { return { ok: false, sandbox: !!c.sandbox, url: processUrl(), status: 0, message: 'Could not reach PayFast from the server: ' + e.message }; }
    const plain = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/(p|li|div|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const bad = r.status >= 400 || plain.some((l) => /bad request|unable to process|signature does not match|is invalid|is required|not found/i.test(l));
    const reasons = plain.filter((l) => /signature|merchant|invalid|required|match|email|amount|passphrase|not found|unable|error/i.test(l) && l.length < 300).slice(0, 8);
    const loc = r.headers.get('location') || '';
    return { ok: !bad, sandbox: !!c.sandbox, url: processUrl(), status: r.status, redirect: loc, reasons, message: bad ? (reasons.find((l) => !/bad request|unable to process/i.test(l)) || reasons[0] || `PayFast answered ${r.status}`) : 'PayFast accepted the test payment form: its payment page opens. Payments from the website should work.' };
  }
  const host = () => (conf().sandbox ? 'sandbox.payfast.co.za' : 'www.payfast.co.za');
  const processUrl = () => conf().processUrl || `https://${host()}/eng/process`;
  const validateUrl = () => conf().validateUrl || `https://${host()}/eng/query/validate`;
  const data = async (id) => { const d = id ? await app.store.get(id) : null; return d && !d.deleted ? d : null; };
  const key = () => app.streaming && app.streaming.signKey ? app.streaming.signKey() : (app.payKey || (app.payKey = crypto.randomBytes(32).toString('hex')));
  const sign = (s) => crypto.createHmac('sha256', 'ticket:' + key()).update(s).digest('base64url').slice(0, 24);
  const ticketOf = (purchaseId) => `tk_${purchaseId}.${sign(purchaseId)}`;
  function purchaseIdOf(t) {
    const m = /^tk_([\w-]{6,80})\.([\w-]{24})$/.exec(String(t || ''));
    if (!m) return null;
    const a = Buffer.from(m[2]), b = Buffer.from(sign(m[1]));
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
  }

  // what a stream costs: { ticket, pass: {amount, days} | null } (0 / null = not sold)
  function prices(prod, ch) {
    const ticket = Number(prod && prod.data.streamPrice) || 0;
    const pp = Number(ch && ch.data.passPrice) || 0;
    return { ticket: ticket > 0 ? Number(money(ticket)) : 0, pass: pp > 0 && ticket > 0 ? { amount: Number(money(pp)), days: Math.max(1, Math.round(Number(ch.data.passDays) || 30)) } : null, currency: 'ZAR' };
  }
  const isPaid = (prod, ch) => prices(prod, ch).ticket > 0 && (app.streaming && app.streaming.accessOf ? app.streaming.accessOf(prod, ch).access : ch.data.access || 'Public') === 'Public';

  // Does this person (signed in, and/or with ticket links) have a paid ticket or a pass for this stream?
  async function entitled(prod, ch, user, tickets = []) {
    const now = Date.now();
    const email = user ? String(user.data.email || '').toLowerCase() : '';
    const fromTickets = new Set((Array.isArray(tickets) ? tickets : [tickets]).map(purchaseIdOf).filter(Boolean));
    const fits = (p) => p.data.status === 'Paid' && ((p.data.kind === 'ticket' && p.data.production === (prod.parentId || prod.id)) || (p.data.kind === 'pass' && p.data.channel === ch.id && Number(p.data.expiresAt) > now));
    const mine = (p) => fromTickets.has(p.id) || (user && (p.data.userId === user.id || (email && String(p.data.email || '').toLowerCase() === email)));
    for (const p of await app.store.find('purchase', 'production', prod.parentId || prod.id)) if (fits(p) && mine(p)) return p;
    for (const p of await app.store.find('purchase', 'channel', ch.id)) if (p.data.kind === 'pass' && fits(p) && mine(p)) return p;
    return null;
  }

  // Start paying: a purchase waiting for PayFast, and the form the browser posts to PayFast.
  async function start({ slug, kind, user, email, name, base, giftTo }) {
    if (!enabled()) fail(400, 'Payments are not set up on this website yet');
    const s = await app.streaming.streamOf(slug);
    if (!s || s.ch.data.disabled) fail(404, 'There is no stream at this address');
    const { prod, ch } = s;
    const pr = prices(prod, ch);
    if (!isPaid(prod, ch)) fail(400, 'This stream is free to watch');
    if (kind === 'pass' && !pr.pass) fail(400, 'This channel does not sell passes');
    if (kind !== 'pass') kind = 'ticket';
    const payer = String((user && user.data.email) || email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payer)) fail(400, 'Type your email address: the ticket is sent there');
    // a gift: the ticket or pass is for someone else (emailed to them), paid by this person
    const gift = String(giftTo || '').trim().toLowerCase();
    if (gift && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(gift)) fail(400, 'Type the email address of the person the gift is for');
    email = gift || payer;
    if (!gift && await entitled(prod, ch, user, [])) fail(409, 'You already have a ticket for this stream');
    const amount = kind === 'pass' ? pr.pass.amount : pr.ticket;
    const title = prod.data.streamTitle || prod.data.name || 'Live stream';
    const item = kind === 'pass' ? `${ch.data.name} pass (${pr.pass.days} days)` : `${title} – ticket`;
    const watch = `/watch/${encodeURIComponent(prod.data.streamSlug)}`;
    return checkout({ kind, amount, item, payer, name: name || (user && user.data.name) || '', user, base, returnPath: watch, cancelPath: watch,
      data: { team: kind === 'pass' ? ch.team : prod.team, channel: ch.id, production: kind === 'ticket' ? prod.parentId || prod.id : '', slug: prod.data.streamSlug, email,
        name: gift ? '' : String(name || (user && user.data.name) || '').slice(0, 80), userId: user && !gift ? user.id : '', giftFrom: gift ? String(name || (user && user.data.name) || payer).slice(0, 80) : '', days: kind === 'pass' ? pr.pass.days : 0 } });
  }

  // any payment: a purchase waiting for PayFast, and the form the browser posts to PayFast
  async function checkout({ kind, amount, item, payer, name = '', user = null, base, returnPath, cancelPath, data: extra = {}, pf = [] }) {
    await loaded;
    if (!enabled()) fail(400, 'Payments are not set up on this website yet');
    if (!(Number(amount) > 0)) fail(400, 'Nothing to pay');
    payer = String(payer || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payer)) fail(400, 'Type your email address: the receipt is sent there');
    const id = newId('pur_') + crypto.randomBytes(6).toString('hex');
    await app.save('', 'purchase', id, { kind, item: String(item).slice(0, 200), amount: Number(money(amount)), currency: 'ZAR', email: payer, payer, status: 'Pending', createdAt: Date.now(), userId: user ? user.id : '', ...extra }, user ? user.id : '');
    base = String(base || '').replace(/\/+$/, '');
    const c = conf();
    const [first, ...rest] = String(name || '').trim().split(/\s+/);
    const sep = String(returnPath).includes('?') ? '&' : '?';
    const pairs = [
      ['merchant_id', c.merchantId], ['merchant_key', c.merchantKey],
      ['return_url', `${base}${returnPath}${sep}paid=${id}`], ['cancel_url', `${base}${cancelPath || returnPath}`],
      ['notify_url', `${base}/api/pay/payfast/itn`],
      ['name_first', (first || '').slice(0, 100)], ['name_last', rest.join(' ').slice(0, 100)], ['email_address', payer],
      ['m_payment_id', id], ['amount', money(amount)], ['item_name', String(item).slice(0, 100)],
    ].filter(([, v]) => v !== '' && v !== undefined);
    // PayFast subscriptions (licences, 1.23.0): subscription_type, recurring_amount, frequency, cycles come last, in that order
    for (const [k, v] of pf || []) if (v !== '' && v !== undefined) pairs.push([k, String(v)]);
    pairs.push(['signature', formSignature(pairs, c.passphrase)]);
    return { id, url: processUrl(), fields: pairs };
  }
  const paidHandlers = {};
  const onPaid = (kind, fn) => { paidHandlers[kind] = fn; };

  // PayFast's notification (ITN). pairs: [[name, value]] in the order posted.
  async function notify(pairs, ip) {
    const f = Object.fromEntries(pairs);
    const c = conf();
    const p = await data(f.m_payment_id);
    if (!p || p.type !== 'purchase') { log('PayFast: notification for an unknown payment', f.m_payment_id); return { ok: false, why: 'unknown' }; }
    const paramString = itnParamString(pairs);
    const want = md5(paramString + (c.passphrase ? `&passphrase=${pfEncode(c.passphrase)}` : ''));
    if (!f.signature || f.signature !== want) { log('PayFast: wrong signature for', p.id); return { ok: false, why: 'signature' }; }
    if (c.checkIp !== false && !(await fromPayfast(ip))) { log('PayFast: notification from an unknown address', ip); return { ok: false, why: 'ip' }; }
    if (Math.abs(Number(f.amount_gross) - Number(p.data.amount)) > 0.01) { log('PayFast: amount does not match for', p.id); return { ok: false, why: 'amount' }; }
    if (String(f.merchant_id || '') !== String(c.merchantId)) return { ok: false, why: 'merchant' };
    try {
      const r = await fetch(validateUrl(), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: paramString, signal: AbortSignal.timeout(15000) });
      const txt = (await r.text()).trim();
      if (txt !== 'VALID') { log('PayFast: confirmation said', txt.slice(0, 40), 'for', p.id); return { ok: false, why: 'confirm' }; }
    } catch (e) { log('PayFast: could not confirm', p.id, e.message); return { ok: false, why: 'confirm' }; }
    const status = { COMPLETE: 'Paid', FAILED: 'Failed', CANCELLED: 'Cancelled', PENDING: 'Pending' }[String(f.payment_status || '').toUpperCase()] || p.data.status;
    // a PayFast subscription (licences): every later payment comes with the same m_payment_id and a new pf_payment_id;
    // a cancelled subscription keeps what was paid for until its period ends
    if (p.data.subscription && p.data.status === 'Paid') {
      const ref = String(f.pf_payment_id || '');
      if (status === 'Paid' && ref && ref !== p.data.pfPaymentId && !(p.data.renewals || []).includes(ref)) {
        const next = { ...p.data, renewals: [...(p.data.renewals || []), ref].slice(-120), lastPaidAt: Date.now(), token: String(f.token || p.data.token || '') };
        await app.save('', 'purchase', p.id, next, p.updatedBy);
        if (paidHandlers[p.data.kind + ':renew']) await Promise.resolve(paidHandlers[p.data.kind + ':renew']({ ...p, data: next }, ref)).catch((e) => log('PayFast: renewal:', e.message));
        return { ok: true, status: 'Paid' };
      }
      if (status === 'Cancelled') {
        await app.save('', 'purchase', p.id, { ...p.data, subscriptionCancelled: Date.now() }, p.updatedBy);
        if (paidHandlers[p.data.kind + ':cancel']) await Promise.resolve(paidHandlers[p.data.kind + ':cancel'](p)).catch((e) => log('PayFast: cancel:', e.message));
        return { ok: true, status: 'Paid' };
      }
    }
    if (p.data.status === 'Paid' && status !== 'Paid') return { ok: true, status: 'Paid' };          // never undo a paid ticket by a late message
    const was = p.data.status;
    const next = { ...p.data, status, pfPaymentId: String(f.pf_payment_id || ''), fee: Number(f.amount_fee) || 0, net: Number(f.amount_net) || 0, ...(f.token ? { token: String(f.token) } : {}) };
    if (status === 'Paid' && was !== 'Paid') { next.paidAt = Date.now(); if (p.data.kind === 'pass') next.expiresAt = Date.now() + (Number(p.data.days) || 30) * 86400e3; }
    await app.save('', 'purchase', p.id, next, p.updatedBy);
    if (status === 'Paid' && was !== 'Paid') {
      log(`PayFast: ${p.data.item} paid by ${p.data.email} (${money(p.data.amount)})`);
      const done = { ...p, data: next };
      if (['ticket', 'pass'].includes(p.data.kind)) sendTicket(done).catch((e) => log('Ticket email:', e.message));
      else sendReceipt(done).catch((e) => log('Receipt email:', e.message));
      if (paidHandlers[p.data.kind]) await Promise.resolve(paidHandlers[p.data.kind](done)).catch((e) => log(`PayFast: after paying (${p.data.kind}):`, e.message));
      app.emit('purchase', done);
    }
    return { ok: true, status };
  }

  let ipCache = { at: 0, ips: new Set() };
  async function fromPayfast(ip) {
    ip = String(ip || '').replace(/^::ffff:/, '');
    if (PAYFAST_RANGES.some((r) => inRange(ip, r))) return true;
    if (Date.now() - ipCache.at > 3600e3) {
      const ips = new Set();
      for (const h of PAYFAST_HOSTS) { try { for (const a of await dns.lookup(h, { all: true })) ips.add(a.address); } catch { /* not resolvable now */ } }
      ipCache = { at: Date.now(), ips };
    }
    return ipCache.ips.has(ip);
  }

  async function sendTicket(p) {
    if (!app.mail || !app.mail.enabled()) return;
    const base = String(app.config.publicUrl || '').replace(/\/+$/, '');
    const ch = await data(p.data.channel);
    const t = ticketOf(p.id);
    const url = p.data.kind === 'pass' && ch ? `${base}/c/${ch.data.slug}?ticket=${t}` : `${base}/watch/${p.data.slug}?ticket=${t}`;
    await app.mail.send(p.data.email, { subject: p.data.kind === 'pass' ? `Your pass: ${ch ? ch.data.name : 'channel'}` : `Your ticket: ${p.data.item.replace(/ – ticket$/, '')}`,
      title: p.data.kind === 'pass' ? 'Your channel pass' : 'Your ticket',
      lines: [...(p.data.giftFrom ? [`A gift from ${p.data.giftFrom}.`] : []), p.data.item, `Paid: ZAR ${money(p.data.amount)}`, p.data.kind === 'pass' ? `Valid until ${new Date(p.data.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} for every paid stream on this channel.` : 'Watch it live, and the recordings afterwards.',
        'Keep this email: the button below opens it on any device. Please do not share it.'],
      button: base ? { url, label: p.data.kind === 'pass' ? 'Open the channel' : 'Watch' } : null,
      footer: `You get this because you paid for it on ${app.mail.brand ? app.mail.brand() : 'RegemarkFP'}.` });
  }

  async function sendReceipt(p) {
    if (!app.mail || !app.mail.enabled()) return;
    const site = app.config.publicName || app.config.name || 'RFP Manager';
    await app.mail.send(p.data.email, { subject: `Payment received: ${p.data.item}`, title: 'Thank you – payment received',
      lines: [p.data.item, `Paid: ZAR ${money(p.data.amount)}`, p.data.pfPaymentId ? `PayFast reference: ${p.data.pfPaymentId}` : ''].filter(Boolean),
      footer: `You get this because you paid ${site} through PayFast.` });
  }

  // after the PayFast page: the buyer comes back with ?paid=<id>
  async function statusOf(id) {
    const p = await data(id);
    if (!p || p.type !== 'purchase') fail(404, 'Payment not found');
    return { status: p.data.status, kind: p.data.kind, item: p.data.item, amount: p.data.amount, ticket: p.data.status === 'Paid' ? ticketOf(p.id) : '', expiresAt: p.data.expiresAt || 0 };
  }

  // sales of a team (Producers and Admins), newest first
  async function sales(team) {
    const list = (await app.store.find('purchase', 'team', team)).filter((p) => p.data.status !== 'Pending' || Date.now() - (p.data.createdAt || 0) < 86400e3);
    return list.sort((a, b) => (b.data.createdAt || 0) - (a.data.createdAt || 0)).map((p) => ({ id: p.id, ...p.data }));
  }

  // stop a PayFast subscription (1.45.0: the buyer's "Stop renewing" button) through PayFast's API: PUT
  // /subscriptions/<token>/cancel with merchant-id, version, timestamp and an MD5 signature of those (+ passphrase),
  // sorted by name. The sandbox takes ?testing=true. config.payfastApi changes the address (tests).
  async function cancelSubscription(token) {
    const c = conf();
    if (!enabled()) throw new Error('PayFast is not set up');
    if (!/^[\w-]{8,80}$/.test(String(token || ''))) throw new Error('No PayFast subscription to stop');
    const p2 = (n) => String(n).padStart(2, '0'), d = new Date();
    const timestamp = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}+00:00`;
    const head = { 'merchant-id': String(c.merchantId), version: 'v1', timestamp };
    const all = { ...head, ...(c.passphrase ? { passphrase: c.passphrase } : {}) };
    const signature = md5(Object.keys(all).sort().map((k) => `${k}=${pfEncode(all[k])}`).join('&'));
    const url = `${String(app.config.payfastApi || 'https://api.payfast.co.za').replace(/\/+$/, '')}/subscriptions/${encodeURIComponent(token)}/cancel${c.sandbox ? '?testing=true' : ''}`;
    const r = await fetch(url, { method: 'PUT', headers: { ...head, signature }, signal: AbortSignal.timeout(20000) });
    const txt = await r.text().catch(() => '');
    if (!r.ok) throw new Error(`PayFast answered ${r.status}${txt ? ': ' + txt.slice(0, 160) : ''}`);
    return true;
  }
  return { enabled, prices, isPaid, entitled, start, checkout, onPaid, notify, statusOf, sales, ticketOf, purchaseIdOf, view, setConfig, test, cancelSubscription, ready: () => loaded, sandbox: () => !!conf().sandbox };
}

module.exports = { makePay, formSignature, itnParamString, pfEncode, inRange };
