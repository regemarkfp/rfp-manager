'use strict';
// The security log (1.54.0): who signed in, wrong passwords, blocked attempts, new devices and password changes, for
// the Universe page's Security tab. Kept in memory and saved (the last 2000 events) every few seconds.
//   log(kind, { email, user, ip, ua, note })   kinds: signin, fail, blocked, locked, device, password, super, superfail
//   lockedOut(email) / failed(email)           an account gets 8 wrong passwords in 15 minutes, then waits 15 minutes
//   newDevice(user, req)                       a sign-in from a browser this account has not used in 90 days: logged,
//                                              and the person gets an email ("Was this you?") when email is set up
//   view({ hours })                            events, counts per kind, the busiest addresses (for the Universe)
const crypto = require('node:crypto');
const { fail, log: say } = require('./util');

const KEEP = 2000, LOCK_N = 8, LOCK_MS = 15 * 60 * 1000, DEVICE_DAYS = 90;
const LABEL = { signin: 'Signed in', fail: 'Wrong password', blocked: 'Too many attempts (blocked)', locked: 'Account locked for 15 minutes', device: 'New device', password: 'Password changed', super: 'Universe sign-in', superfail: 'Universe: wrong password' };
const LEVEL = { signin: 'ok', super: 'ok', password: 'info', device: 'warn', fail: 'warn', superfail: 'bad', blocked: 'bad', locked: 'bad' };

// "Chrome on Windows" from a user-agent: enough to recognise a device without keeping the whole string
function deviceName(ua) {
  ua = String(ua || '');
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /RFPManagerAndroid/.test(ua) ? 'RFP app' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ua ? 'Browser' : 'Unknown';
  const o = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return o ? `${b} on ${o}` : b;
}

function makeSeclog(app) {
  let events = null, dirty = false, timer = null;
  const fails = new Map(), locks = new Map(), lastBlock = new Map();
  async function load() { if (!events) { const s = await app.store.kvGet('sec:log').catch(() => null); events = Array.isArray(s) ? s : []; } return events; }
  function save() { dirty = true; if (timer) return; timer = setTimeout(async () => { timer = null; if (!dirty) return; dirty = false; await app.store.kvSet('sec:log', events.slice(-KEEP)).catch(() => {}); }, 3000); if (timer.unref) timer.unref(); }
  function log(kind, o = {}) {
    const e = { at: Date.now(), kind, email: String(o.email || '').toLowerCase().slice(0, 160), ip: String(o.ip || '').slice(0, 60), device: o.ua !== undefined ? deviceName(o.ua) : String(o.device || ''), note: String(o.note || '').slice(0, 200) };
    load().then((ev) => { ev.push(e); if (ev.length > KEEP + 200) ev.splice(0, ev.length - KEEP); save(); }).catch(() => {});
    if (LEVEL[kind] === 'bad') say(`Security: ${LABEL[kind] || kind} ${e.email} ${e.ip}`);
    return e;
  }
  // a blocked address: once a minute in the log, not on every refused request
  function blocked(ip, what) {
    const k = ip + '|' + (what || ''), t = lastBlock.get(k) || 0;
    if (Date.now() - t < 60000) return;
    lastBlock.set(k, Date.now()); if (lastBlock.size > 5000) lastBlock.clear();
    log('blocked', { ip, note: what || '' });
  }
  // wrong passwords per account (an attacker with many addresses still gets 8 tries an account)
  function lockedOut(email) {
    email = String(email || '').toLowerCase();
    const until = locks.get(email) || 0;
    if (until > Date.now()) fail(429, 'Too many wrong passwords for this account. Wait 15 minutes, or set a new password with "Forgot your password?".');
  }
  function failed(email, ip, ua, kind = 'fail') {
    email = String(email || '').toLowerCase().slice(0, 160);
    log(kind, { email, ip, ua });
    if (!email) return;
    const now = Date.now(), a = (fails.get(email) || []).filter((t) => now - t < LOCK_MS);
    a.push(now); fails.set(email, a); if (fails.size > 20000) fails.clear();
    if (a.length >= LOCK_N) { locks.set(email, now + LOCK_MS); fails.delete(email); log('locked', { email, ip, ua }); }
  }
  function succeeded(email) { fails.delete(String(email || '').toLowerCase()); }

  // a browser this account has not signed in from lately: log it and tell the person
  async function newDevice(user, req, ip) {
    if (!user) return;
    const ua = String(req.headers['user-agent'] || ''), name = deviceName(ua);
    const h = crypto.createHash('sha256').update(user.id + '|' + name).digest('hex').slice(0, 16);
    const key = 'sec:dev:' + user.id, now = Date.now();
    const list = ((await app.store.kvGet(key).catch(() => null)) || []).filter((d) => now - d.at < DEVICE_DAYS * 86400000);
    const seen = list.find((d) => d.h === h);
    if (seen) seen.at = now; else list.push({ h, name, at: now });
    await app.store.kvSet(key, list.slice(-30)).catch(() => {});
    const email = user.data && user.data.email;
    log('signin', { email, ip, ua });
    if (seen || list.length === 1) return;                // the first device ever is not news
    log('device', { email, ip, ua });
    if (app.isLocal || !app.mail || !app.mail.enabled() || !email) return;
    const when = new Date().toLocaleString('en-GB', { timeZone: app.config.timezone || 'Africa/Johannesburg', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    app.mail.send(email, { essential: true, subject: 'New sign-in to your account', title: 'Was this you?',
      lines: [`Your account was just used to sign in from ${name} (${when}).`, 'If this was you, there is nothing to do. If not, change your password now (Settings → My account) and tell us.'],
      button: { label: 'Check my account', url: (app.config.adminUrl || app.config.publicUrl || '') + '/app#/settings' } }).catch((e) => say('New-device email: ' + e.message));
  }

  async function view({ hours = 24 } = {}) {
    const ev = await load(), since = Date.now() - Math.max(1, Math.min(24 * 90, Number(hours) || 24)) * 3600000;
    const recent = ev.filter((e) => e.at >= since);
    const counts = {}; for (const e of recent) counts[e.kind] = (counts[e.kind] || 0) + 1;
    const ips = new Map(); for (const e of recent) if (e.ip && LEVEL[e.kind] !== 'ok') ips.set(e.ip, (ips.get(e.ip) || 0) + 1);
    return { hours: Number(hours) || 24, counts, labels: LABEL, levels: LEVEL, locked: [...locks].filter(([, t]) => t > Date.now()).map(([email, until]) => ({ email, until })),
      busiest: [...ips].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([ip, n]) => ({ ip, n })), events: recent.slice(-300).reverse() };
  }
  return { log, blocked, lockedOut, failed, succeeded, newDevice, view, deviceName, LABEL };
}
module.exports = { makeSeclog, deviceName };
