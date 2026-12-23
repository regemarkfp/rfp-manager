'use strict';
// The Trust centre (1.54.0): regemarkfp.com/trust, a status board of how the website looks after people's data,
// payments and safety. Most lamps are worked out live from the server's own settings and the security log; the dates
// of the last security and legal checks are typed by a site admin (Settings → Website → Trust centre), from the
// weekly check reports.
//   view()          → { updated, version, uptime, items: [{ id, group, title, state: ok|warn|off, value, text }], checks }
//   setChecks(b)    site admin: { securityCheck, legalCheck, securityNote, legalNote }
const { fail } = require('./util');

const DAY = 86400000;
function makeTrust(app) {
  const cfg = app.config;
  const kv = async (k) => (await app.store.kvGet(k).catch(() => null)) || {};
  const ago = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? Math.floor((Date.now() - t) / DAY) : null; };
  let cache = null;
  async function view() {
    if (cache && Date.now() - cache.at < 60000) return cache.v;
    const legal = await kv('site:legal'), checks = await kv('site:trust');
    const sec = app.seclog ? await app.seclog.view({ hours: 24 * 7 }) : { counts: {} };
    const blocked = (sec.counts.blocked || 0) + (sec.counts.locked || 0);
    const https = /^https:\/\//.test(String(cfg.publicUrl || ''));
    const pay = app.pay && app.pay.enabled && app.pay.enabled();
    const mail = app.mail && app.mail.enabled && app.mail.enabled();
    const sAge = ago(checks.securityCheck), lAge = ago(checks.legalCheck);
    const item = (id, group, title, state, value, text) => ({ id, group, title, state, value, text });
    const items = [
      item('https', 'Security', 'Encrypted connection', https ? 'ok' : 'warn', https ? 'HTTPS' : 'Setting up', 'Everything between your browser and us travels encrypted (HTTPS through Cloudflare).'),
      item('passwords', 'Security', 'Passwords', 'ok', 'Scrambled', 'Passwords are stored scrambled with scrypt: nobody, us included, can read them. Or sign in with Google and we keep no password at all.'),
      item('signin', 'Security', 'Sign-in protection', 'ok', `${blocked} blocked`, `Ten tries a minute per address and eight wrong passwords per account, then a pause. A sign-in from a new device gets a "Was this you?" email. ${blocked} attempt${blocked === 1 ? ' was' : 's were'} stopped in the past 7 days.`),
      item('seccheck', 'Security', 'Weekly security check', sAge === null ? 'off' : sAge <= 14 ? 'ok' : 'warn', sAge === null ? 'Starting' : sAge === 0 ? 'Today' : `${sAge} day${sAge === 1 ? '' : 's'} ago`, checks.securityNote || 'Every week the whole website and app are checked for ways in: pages anyone could open, leaks, weak spots. Problems are fixed before the next match day.'),
      item('payments', 'Payments', 'Card payments', pay ? 'ok' : 'off', pay ? 'PayFast' : 'Not in use', 'Cards are paid on PayFast\'s secure page. Card numbers never reach our servers.'),
      item('popia', 'Your data', 'Privacy (POPIA)', legal.infoOfficer ? 'ok' : 'warn', legal.infoOfficer ? 'Information officer named' : 'Policy published', 'What we keep, why, for how long and how to see, fix or delete it: read the privacy policy. Ask us any time.'),
      item('children', 'Your data', 'Children', 'ok', '13+ accounts', 'No accounts under 13; 13 to 17 with a parent or guardian\'s email. Players\' pictures and details show only when their team allows it.'),
      item('releases', 'Your data', 'Filming permission', 'ok', 'Signed digitally', 'People on camera sign a release on a phone or on our tablet at the venue, a parent or guardian for children. They can withdraw it later.'),
      item('email', 'Your data', 'Emails', mail ? 'ok' : 'off', mail ? 'One-click unsubscribe' : 'Off', 'Every email we send has an unsubscribe link, and we only send news to people who asked for it.'),
      item('company', 'Company', 'Registered company', legal.company && legal.regNo ? 'ok' : 'warn', legal.regNo ? legal.regNo : 'Details published', `${legal.company || cfg.publicName || 'We'} ${legal.regNo ? 'is a registered company' : 'publish our company details'}: name, address, how to complain.`),
      item('legalcheck', 'Company', 'Legal & accessibility check', lAge === null ? 'off' : lAge <= 14 ? 'ok' : 'warn', lAge === null ? 'Starting' : lAge === 0 ? 'Today' : `${lAge} day${lAge === 1 ? '' : 's'} ago`, checks.legalNote || 'Every week privacy, consumer law, copyright and accessibility (screen readers, keyboards, phones) are checked.'),
      item('copyright', 'Company', 'Copyright', 'ok', 'Takedown page', 'Music, footage and logos are used with permission. Something of yours used wrongly? The copyright page says how to have it removed.'),
    ];
    const v = { updated: new Date().toISOString(), version: app.version, uptime: Math.round(process.uptime()), company: legal.company || cfg.publicName || '', email: legal.email || '', items,
      allOk: items.every((i) => i.state !== 'warn') };
    cache = { at: Date.now(), v };
    return v;
  }
  async function setChecks(b = {}) {
    const d = (v) => (v === '' || v === undefined || v === null ? '' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && Date.parse(v) <= Date.now() + DAY ? String(v) : fail(400, 'Use a date (YYYY-MM-DD), not in the future'));
    const out = { securityCheck: d(b.securityCheck), legalCheck: d(b.legalCheck), securityNote: String(b.securityNote || '').trim().slice(0, 300), legalNote: String(b.legalNote || '').trim().slice(0, 300) };
    await app.store.kvSet('site:trust', out);
    cache = null;
    return out;
  }
  return { view, setChecks, checks: () => kv('site:trust') };
}
module.exports = { makeTrust };
