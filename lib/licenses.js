'use strict';
// Licences for RegemarkFP's apps (1.23.0) – CG Motion first.
// Plans per app (kv lic:settings, defaults below): Free (nothing to buy), monthly and yearly PayFast subscriptions, a once-off
// licence with a year of updates, and an updates renewal. A paid plan gives a licence ("license" record, its own key
// CGM-XXXX-XXXX-XXXX-XXXX) that the app activates on up to `seats` computers. Activation returns a token signed with this
// website's ECDSA P-256 key, so the app keeps working offline until the token's checkBy date (+ the app's own grace).
// "Enforce" is off by default: during the beta every app is Pro, and the shop and licences are already there to try.
const crypto = require('node:crypto');
const { fail, log, newId } = require('./util');

const DAY = 86400e3;
const GRACE = 7 * DAY;                       // a subscription stays valid this long after its period, while PayFast retries
const CHECK_DAYS = 30;                       // a token says "check in again within 30 days"
const DEFAULT_PLANS = {
  'cg-motion': [
    { id: 'pro-month', name: 'Pro – monthly', tier: 'pro', kind: 'month', price: 199, seats: 2, note: 'No watermark, commercial use, every format. Cancel any time.' },
    { id: 'pro-year', name: 'Pro – yearly', tier: 'pro', kind: 'year', price: 1990, seats: 2, note: 'Two months free.' },
    { id: 'pro-once', name: 'Pro – once-off', tier: 'pro', kind: 'once', price: 2999, seats: 2, updatesDays: 365, note: 'Yours to keep, with a year of updates.' },
    { id: 'studio-year', name: 'Studio – yearly', tier: 'studio', kind: 'year', price: 4990, seats: 3, note: 'Three seats and priority support, for production companies.' },
    { id: 'updates-year', name: 'Another year of updates', tier: 'pro', kind: 'updates', price: 990, seats: 0, forOnce: true, note: 'For a once-off licence.' },
  ],
};
const PREFIX = { 'cg-motion': 'CGM' };
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const clean = (s, n) => String(s === undefined || s === null ? '' : s).trim().slice(0, n);
const normEmail = (e) => String(e || '').trim().toLowerCase();

function makeLicenses(app) {
  const get = async (id) => { const d = id ? await app.store.get(id) : null; return d && !d.deleted ? d : null; };
  // ---------------------------------------------------------------- settings: enforce per app, plans per app
  async function settings() { return (await app.store.kvGet('lic:settings').catch(() => null)) || {}; }
  async function plansOf(slug) { const s = await settings(); const p = (s.plans || {})[slug]; return Array.isArray(p) ? p : (DEFAULT_PLANS[slug] || []); }
  async function enforced(slug) { const s = await settings(); return !!((s.enforce || {})[slug]); }
  async function setSettings(b = {}) {
    const s = await settings();
    s.enforce = s.enforce || {}; s.plans = s.plans || {};
    if (b.slug && b.enforce !== undefined) s.enforce[clean(b.slug, 60)] = !!b.enforce;
    if (b.slug && Array.isArray(b.plans)) {
      s.plans[clean(b.slug, 60)] = b.plans.slice(0, 12).map((p) => ({
        id: clean(p.id, 30).replace(/[^\w-]/g, '') || newId('plan_'), name: clean(p.name, 60) || 'Plan', tier: p.tier === 'studio' ? 'studio' : 'pro',
        kind: ['month', 'year', 'once', 'updates'].includes(p.kind) ? p.kind : 'once', price: Math.max(0, Math.round(Number(p.price) * 100) / 100 || 0),
        seats: Math.max(0, Math.min(50, Math.round(Number(p.seats)) || 0)), updatesDays: Math.max(0, Math.round(Number(p.updatesDays)) || 0), forOnce: p.kind === 'updates', note: clean(p.note, 200), hidden: !!p.hidden,
      }));
    }
    if (b.slug && b.plans === null) delete s.plans[clean(b.slug, 60)];
    await app.store.kvSet('lic:settings', s);
    return status(b.slug || 'cg-motion');
  }
  async function status(slug) {
    slug = clean(slug, 60);
    return { product: slug, enforce: await enforced(slug), payments: !!(app.pay && app.pay.enabled()), plans: (await plansOf(slug)).filter((p) => !p.hidden),
      server: String(app.config.publicUrl || '').replace(/\/+$/, ''), fx: app.fx ? await app.fx.rates().catch(() => null) : null, message: (await enforced(slug)) ? '' : 'Free while in beta: everything is unlocked.' };
  }

  // ---------------------------------------------------------------- keys and signing
  const keyFor = (slug) => (PREFIX[slug] || slug.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase() || 'RFP') + '-' + Array.from({ length: 4 }, () => Array.from(crypto.randomBytes(4), (b) => B32[b % 32]).join('')).join('-');
  const normKey = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{3})(\w{4})(\w{4})(\w{4})(\w{4})$/, '$1-$2-$3-$4-$5');
  async function byKey(key) { const id = await app.store.kvGet('lic:key:' + normKey(key)).catch(() => null); return id ? get(id) : null; }
  let signer = null;
  async function keys() {
    if (signer) return signer;
    let k = await app.store.kvGet('lic:signing').catch(() => null);
    if (!k || !k.priv) {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
      k = { pub: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), priv: privateKey.export({ type: 'pkcs8', format: 'pem' }), at: Date.now() };
      await app.store.kvSet('lic:signing', k);
    }
    signer = { pub: k.pub, key: crypto.createPrivateKey(k.priv) };
    return signer;
  }
  const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function sign(payload) {
    const s = await keys(), body = b64u(JSON.stringify(payload));
    const sig = crypto.sign('sha256', Buffer.from(body), { key: s.key, dsaEncoding: 'ieee-p1363' });
    return body + '.' + b64u(sig);
  }
  async function publicKey() { return { alg: 'ES256', spki: (await keys()).pub }; }

  // ---------------------------------------------------------------- licences
  const active = (l, now = Date.now()) => l.data.status !== 'revoked' && (!l.data.validUntil || l.data.validUntil > now);
  const view = (l, { full } = {}) => {
    const d = l.data;
    return { id: l.id, product: d.product, plan: d.plan, planName: d.planName || d.plan, tier: d.tier, key: full ? d.key : d.key.slice(0, 9) + '-••••-••••', email: d.email, seats: d.seats,
      status: d.status !== 'revoked' && d.validUntil && d.validUntil < Date.now() ? 'expired' : d.status, validUntil: d.validUntil || 0, updatesUntil: d.updatesUntil || 0, renews: !!d.subscription && d.status === 'active',
      activations: (d.activations || []).map((a) => ({ machine: a.machine, name: a.name, at: a.at, seen: a.seen, version: a.version || '' })), note: full ? d.note || '' : undefined, createdAt: d.createdAt };
  };
  async function create({ slug, plan, email, userId = '', seats, validUntil = 0, updatesUntil = 0, subscription = false, purchase = '', note = '', by = '' }) {
    const id = newId('lic_') + crypto.randomBytes(4).toString('hex');
    let key = keyFor(slug);
    while (await app.store.kvGet('lic:key:' + key).catch(() => null)) key = keyFor(slug);
    const data = { product: slug, plan: plan.id, planName: plan.name, tier: plan.tier || 'pro', key, email: normEmail(email), userId, seats: Number(seats) || plan.seats || 1, status: 'active',
      validUntil, updatesUntil, subscription, purchases: purchase ? [purchase] : [], activations: [], note: clean(note, 300), createdAt: Date.now(), createdBy: by };
    await app.save('', 'license', id, data, userId || by);
    await app.store.kvSet('lic:key:' + key, id);
    return get(id);
  }
  const periodEnd = (kind, from) => (kind === 'month' ? addMonths(from, 1) : kind === 'year' ? addMonths(from, 12) : 0);
  function addMonths(t, n) { const d = new Date(t); d.setMonth(d.getMonth() + n); return d.getTime(); }

  // a purchase from the app's page on the website (signed in, so the licence is on the account)
  async function buy(slug, planId, { user, base, licenseId }) {
    if (!user) fail(401, 'Sign in first: the licence is kept on your account');
    const prod = await app.software.product(slug);
    if (!prod || prod.visible === false) fail(404, 'No such app');
    const plan = (await plansOf(slug)).find((p) => p.id === planId && !p.hidden);
    if (!plan || !(plan.price > 0)) fail(404, 'No such plan');
    const email = normEmail(user.data.email);
    let lic = null;
    if (plan.kind === 'updates') {
      lic = licenseId ? await get(licenseId) : null;
      if (!lic || lic.type !== 'license' || lic.data.email !== email || lic.data.validUntil) fail(400, 'Choose the once-off licence to add a year of updates to (My licences)');
    }
    const sub = plan.kind === 'month' || plan.kind === 'year';
    return app.pay.checkout({ kind: 'license', amount: plan.price, item: `${prod.name} ${plan.name}`, payer: email, name: user.data.name || '', user, base,
      returnPath: `/software/${prod.slug}`, data: { team: '', product: prod.id, slug, plan: plan.id, planKind: plan.kind, subscription: sub, license: lic ? lic.id : '' },
      pf: sub ? [['subscription_type', '1'], ['recurring_amount', plan.price.toFixed(2)], ['frequency', plan.kind === 'month' ? '3' : '6'], ['cycles', '0']] : [] });
  }
  async function paid(p, { renewal } = {}) {
    const slug = p.data.slug, plan = (await plansOf(slug)).find((x) => x.id === p.data.plan) || { id: p.data.plan, name: p.data.plan, tier: 'pro', kind: p.data.planKind, seats: 1 };
    const prod = await app.software.product(slug).catch(() => null);
    let lic = p.data.license ? await get(p.data.license) : null;
    if (plan.kind === 'updates' && lic) {
      const from = Math.max(Date.now(), lic.data.updatesUntil || 0);
      lic = await app.save('', 'license', lic.id, { ...lic.data, updatesUntil: from + (plan.updatesDays || 365) * DAY, purchases: [...(lic.data.purchases || []), p.id] }, lic.data.userId);
    } else if (lic) {                                    // a subscription renewed
      const from = Math.max(Date.now(), (lic.data.validUntil || Date.now()) - GRACE);
      lic = await app.save('', 'license', lic.id, { ...lic.data, status: 'active', validUntil: periodEnd(plan.kind, from) + GRACE, purchases: [...(lic.data.purchases || []), p.id + (renewal ? ':' + renewal : '')] }, lic.data.userId);
    } else {
      lic = await create({ slug, plan, email: p.data.email, userId: p.data.userId, seats: plan.seats, subscription: plan.kind === 'month' || plan.kind === 'year',
        validUntil: plan.kind === 'month' || plan.kind === 'year' ? periodEnd(plan.kind, Date.now()) + GRACE : 0, updatesUntil: plan.kind === 'once' ? Date.now() + (plan.updatesDays || 365) * DAY : 0, purchase: p.id });
      await app.save('', 'purchase', p.id, { ...p.data, license: lic.id }, p.updatedBy);
    }
    if (renewal) return lic;
    const site = String(app.config.publicUrl || '').replace(/\/+$/, ''), name = prod ? prod.name : slug;
    if (app.mail && app.mail.enabled()) await app.mail.send(lic.data.email, { subject: `Your ${name} licence`, title: `Thank you – ${name} ${plan.name}`,
      lines: [plan.kind === 'updates' ? `Updates now run until ${new Date(lic.data.updatesUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : `Your licence key: ${lic.data.key}`,
        plan.kind === 'updates' ? '' : `In ${name}: Help → Licence…, paste the key and press Activate. It works on ${lic.data.seats} computer${lic.data.seats === 1 ? '' : 's'}.`,
        plan.kind === 'month' || plan.kind === 'year' ? 'It renews automatically through PayFast. You can cancel any time.' : ''].filter(Boolean),
      button: site ? { url: `${site}/account/licences`, label: 'My licences' } : null }).catch((e) => log('Licence email:', e.message));
    log(`Licence: ${name} ${plan.name} for ${lic.data.email}`);
    return lic;
  }
  if (app.pay) {
    app.pay.onPaid('license', (p) => paid(p));
    app.pay.onPaid('license:renew', (p, ref) => paid(p, { renewal: ref || 'renewal' }));
    app.pay.onPaid('license:cancel', async (p) => { const lic = p.data.license ? await get(p.data.license) : null; if (lic && lic.data.status === 'active') await app.save('', 'license', lic.id, { ...lic.data, status: 'cancelled', cancelledAt: Date.now() }, lic.data.userId); });
  }

  // ---------------------------------------------------------------- the app: activate / check in / deactivate
  async function activate({ key, machine, name, product, version }) {
    const lic = await byKey(key);
    machine = clean(machine, 80).replace(/[^\w.-]/g, '');
    if (!machine) fail(400, 'The app sent no computer id');
    if (!lic) fail(404, 'That licence key is not known. Check it on the website under My licences.');
    if (product && lic.data.product !== clean(product, 60)) fail(400, 'That key is for another app');
    if (lic.data.status === 'revoked') fail(403, 'That licence was switched off. Contact info@regemarkfp.com.');
    if (!active(lic)) fail(402, 'That licence has run out. Renew it on the website (My licences).');
    const acts = (lic.data.activations || []).slice(), now = Date.now();
    let a = acts.find((x) => x.machine === machine);
    if (!a) {
      if (acts.length >= (lic.data.seats || 1)) fail(409, `This licence is already on ${acts.length} computer${acts.length === 1 ? '' : 's'} (${acts.map((x) => x.name || x.machine).join(', ')}). Deactivate one in the app or on the website (My licences).`);
      a = { machine, name: clean(name, 60) || machine, at: now };
      acts.push(a);
    }
    a.seen = now; a.version = clean(version, 20); if (name) a.name = clean(name, 60);
    await app.save('', 'license', lic.id, { ...lic.data, activations: acts }, lic.data.userId);
    const payload = { v: 1, product: lic.data.product, key: lic.data.key, tier: lic.data.tier, plan: lic.data.planName || lic.data.plan, email: lic.data.email, machine,
      validUntil: lic.data.validUntil || 0, updatesUntil: lic.data.updatesUntil || 0, issued: now, checkBy: now + CHECK_DAYS * DAY };
    return { ok: true, token: await sign(payload), license: payload, enforce: await enforced(lic.data.product) };
  }
  async function deactivate({ key, machine }) {
    const lic = await byKey(key);
    if (!lic) fail(404, 'That licence key is not known');
    const acts = (lic.data.activations || []).filter((x) => x.machine !== clean(machine, 80));
    await app.save('', 'license', lic.id, { ...lic.data, activations: acts }, lic.data.userId);
    return { ok: true };
  }

  // ---------------------------------------------------------------- the buyer's own licences, and the site admin's list
  async function mine(user) {
    const list = (await app.store.find('license', 'email', normEmail(user.data.email))).sort((a, b) => b.data.createdAt - a.data.createdAt).map((l) => view(l, { full: true })), names = {};
    for (const l of list) {
      if (!(l.product in names)) names[l.product] = await app.software.product(l.product).then((p) => (p ? p.name : l.product), () => l.product);
      l.productName = names[l.product];
      const up = !l.validUntil && (await plansOf(l.product)).find((p) => p.kind === 'updates' && !p.hidden);
      l.updatesPrice = up ? up.price : 0;
    }
    return list;
  }
  async function mineDeactivate(user, id, machine) {
    const lic = await get(id);
    if (!lic || lic.type !== 'license' || lic.data.email !== normEmail(user.data.email)) fail(404, 'Licence not found');
    return deactivate({ key: lic.data.key, machine });
  }
  // "Stop renewing" (1.45.0): PayFast stops the subscription; the licence keeps working to the end of the paid period
  async function mineStop(user, id) {
    const lic = await get(id);
    if (!lic || lic.type !== 'license' || lic.data.email !== normEmail(user.data.email)) fail(404, 'Licence not found');
    if (!lic.data.subscription || lic.data.status !== 'active') fail(409, 'This licence does not renew');
    const pid = (lic.data.purchases || []).map((x) => String(x).split(':')[0]).find(Boolean);
    const p = pid ? await get(pid) : null;
    const token = p && p.data.token;
    if (!token) fail(409, 'PayFast has not given us this subscription yet. Try again in a few minutes, or write to us and we stop it.');
    try { await app.pay.cancelSubscription(token); } catch (e) { log('Licence: stop renewing failed:', e.message); fail(502, 'PayFast did not stop it (' + e.message + '). Try again, or write to us and we stop it.'); }
    await app.save('', 'purchase', p.id, { ...p.data, subscriptionCancelled: Date.now(), cancelledBy: 'buyer' }, p.updatedBy);
    const next = await app.save('', 'license', lic.id, { ...lic.data, status: 'cancelled', cancelledAt: Date.now() }, lic.data.userId);
    log(`Licence: ${lic.data.email} stopped renewing ${lic.id}`);
    return view(next, { full: true });
  }
  async function list(slug) { return (await app.store.find('license', 'product', clean(slug, 60))).sort((a, b) => b.data.createdAt - a.data.createdAt).map((l) => view(l, { full: true })); }
  async function issue(b, by) {
    const slug = clean(b.product || 'cg-motion', 60), plans = await plansOf(slug);
    const plan = plans.find((p) => p.id === b.plan) || { id: 'manual', name: b.planName ? clean(b.planName, 60) : 'Pro (issued)', tier: b.tier === 'studio' ? 'studio' : 'pro', seats: 2 };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normEmail(b.email))) fail(400, 'Type the email address the licence is for');
    const days = Math.round(Number(b.days) || 0);
    const lic = await create({ slug, plan, email: b.email, seats: Number(b.seats) || plan.seats || 1, validUntil: days > 0 ? Date.now() + days * DAY : 0, updatesUntil: days > 0 ? 0 : Date.now() + 365 * DAY, note: b.note || 'Issued by hand', by });
    if (b.send && app.mail && app.mail.enabled()) {
      const site = String(app.config.publicUrl || '').replace(/\/+$/, ''), prod = await app.software.product(slug).catch(() => null), name = prod ? prod.name : slug;
      await app.mail.send(lic.data.email, { subject: `Your ${name} licence`, title: `A ${name} licence for you`, lines: [`Your licence key: ${lic.data.key}`, `In ${name}: Help → Licence…, paste the key and press Activate.`, days > 0 ? `Valid until ${new Date(lic.data.validUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : ''].filter(Boolean),
        button: site ? { url: `${site}/account/licences`, label: 'My licences' } : null }).catch(() => {});
    }
    return view(lic, { full: true });
  }
  async function change(id, b) {
    const lic = await get(id);
    if (!lic || lic.type !== 'license') fail(404, 'Licence not found');
    const d = { ...lic.data };
    if (['active', 'cancelled', 'revoked'].includes(b.status)) d.status = b.status;
    if (b.seats !== undefined) d.seats = Math.max(1, Math.min(50, Math.round(Number(b.seats)) || 1));
    if (b.validUntil !== undefined) d.validUntil = Number(b.validUntil) || 0;
    if (b.note !== undefined) d.note = clean(b.note, 300);
    if (b.clearActivations) d.activations = [];
    await app.save('', 'license', id, d, lic.updatedBy);
    return view(await get(id), { full: true });
  }

  return { status, setSettings, plansOf, enforced, buy, paid, activate, deactivate, publicKey, mine, mineDeactivate, mineStop, list, issue, change, byKey, normKey, DEFAULT_PLANS };
}

module.exports = { makeLicenses, DEFAULT_PLANS };
