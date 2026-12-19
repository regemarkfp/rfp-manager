'use strict';
// Email: Brevo or Resend over their web APIs (work from Render, which blocks mail ports), or plain SMTP (your own
// server, Gmail / Google Workspace with an app password). Mail never stops the work it is about: failures are logged.
//   config.mail = { provider: 'brevo' | 'resend' | 'smtp' | 'test' | '', from: 'RegemarkFP <info@example.com>', apiKey, smtp: 'smtps://user:pass@host:465', brand: 'RegemarkFP' (the name on every email) }
const net = require('node:net');
const tls = require('node:tls');
const os = require('node:os');
const { log } = require('./util');

const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const parseFrom = (from) => { const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(String(from || '')); return m ? { name: m[1].replace(/^"|"$/g, ''), email: m[2] } : { name: '', email: String(from || '').trim() }; };

// A plain message laid out as a simple email: heading, lines, optional sections (a call sheet: headed tables of
// [label, value] or [a, b, c] rows), an optional button.
// The email (1.28.0, "RegemarkFP" on every email, a more modern look): a dark header with the logo and the name, a white
// card with rounded corners, green buttons with dark text, section labels with a green bar, and a quiet footer.
const BRAND = 'RegemarkFP';
function layout({ title, lines = [], sections = [], button, buttons = [], footer, brand = BRAND, logo = '', site = '', company = '', unsub = '' }) {
  const secText = sections.flatMap((sec) => ['', String(sec.heading || '').toUpperCase(), ...(sec.rows || []).map((r) => r.filter((x) => x !== undefined && x !== null && x !== '').join('  ·  '))]);
  const text = [brand, '', title, '', ...lines, ...(buttons || []).map((b) => `${b.label}: ${b.url}`), ...secText, button ? `\n${button.label}: ${button.url}` : '', footer ? `\n--\n${footer}` : '', company ? company : '', unsub ? `Unsubscribe: ${unsub}` : ''].join('\n');
  const font = "'Barlow','Segoe UI',Roboto,Helvetica,Arial,sans-serif", head = "'Saira','Barlow','Segoe UI',Arial,sans-serif";
  // phones: a row of 3+ columns (crew, rundown) is one cell, its first column bold and the rest underneath, so nothing
  // runs off the side of a narrow screen; label/value rows stay two columns
  const td = 'padding:9px 10px 9px 0;border-bottom:1px solid #eceef0;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;';
  const row = (r) => {
    const cells = r.map((c) => (c === undefined || c === null ? '' : String(c)));
    if (cells.length === 2) return `<tr><td style="${td}color:#6b7075;width:34%;font-size:13px${r.mine ? ';font-weight:700;color:#111' : ''}">${esc(cells[0])}</td><td style="${td}color:#16181a${r.mine ? ';font-weight:700' : ''}">${esc(cells[1])}</td></tr>`;
    const rest = cells.slice(1).filter(Boolean);
    return `<tr><td style="${td}${r.mine ? 'background:#e8fff3;padding-left:8px;' : ''}"><b style="color:#16181a">${esc(cells[0])}</b>${rest.length ? `<br><span style="color:#555b61;font-size:13px">${rest.map(esc).join(' &nbsp;·&nbsp; ')}</span>` : ''}</td></tr>`;
  };
  const table = (sec) => `<div style="margin:26px 0 8px;border-left:4px solid #00ff82;padding:2px 0 2px 10px;font:700 12px/1.2 ${head};letter-spacing:.12em;text-transform:uppercase;color:#16181a">${esc(sec.heading)}</div>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed">${(sec.rows || []).map(row).join('')}</table>`;
  const btn = (b, primary) => `<a href="${esc(b.url)}" style="display:inline-block;margin:0 8px 8px 0;background:${primary ? '#00ff82' : '#ffffff'};color:#0b0b0b;border:2px solid ${primary ? '#00ff82' : '#16181a'};padding:11px 22px;border-radius:8px;text-decoration:none;font:700 14px ${head};letter-spacing:.03em;text-transform:uppercase">${esc(b.label)}</a>`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only">
${site ? `<link href="${esc(site)}/fonts/fonts.css" rel="stylesheet">` : ''}</head>
<body style="margin:0;background:#eef0f2;font-family:${font};color:#16181a">
<div style="max-width:600px;margin:0 auto;padding:20px 12px">
<div style="background:#161616;border-radius:14px 14px 0 0;padding:18px 24px;border-bottom:4px solid #00ff82">
<table role="presentation" style="width:100%;border-collapse:collapse"><tr>
<td style="vertical-align:middle">${logo ? `<img src="${esc(logo)}" alt="${esc(brand)}" height="34" style="height:34px;width:auto;display:block;border:0">` : `<span style="font:700 20px ${head};color:#00ff82;letter-spacing:.02em">${esc(brand)}</span>`}</td>
${logo ? `<td style="vertical-align:middle;text-align:right;font:700 15px ${head};color:#ffffff;letter-spacing:.04em">${esc(brand)}</td>` : ''}</tr></table></div>
<div style="background:#ffffff;padding:28px 24px 26px;border-radius:0 0 14px 14px;box-shadow:0 10px 30px rgba(0,0,0,.06)">
<h1 style="margin:0 0 16px;font:700 24px/1.25 ${head};color:#0b0b0b">${esc(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;line-height:1.6;font-size:15px;color:#33383d">${esc(l)}</p>`).join('')}
${(buttons || []).length ? `<p style="margin:18px 0 6px">${buttons.map((b, i) => btn(b, !i)).join('')}</p>` : ''}
${sections.filter((sec) => sec.rows && sec.rows.length).map(table).join('')}
${button ? `<p style="margin:24px 0 2px">${btn(button, true)}</p>` : ''}</div>
<div style="text-align:center;padding:16px 10px 4px;color:#8a9096;font-size:12px;line-height:1.5">${footer ? `<p style="margin:0 0 6px">${esc(footer)}</p>` : ''}<p style="margin:0;font:700 11px ${head};letter-spacing:.14em;text-transform:uppercase;color:#a3a9ae">${site ? `<a href="${esc(site)}" style="color:#a3a9ae;text-decoration:none">${esc(brand)}</a>` : esc(brand)}</p>${company ? `<p style="margin:6px 0 0">${esc(company)}</p>` : ''}${unsub ? `<p style="margin:6px 0 0"><a href="${esc(unsub)}" style="color:#6b7075">Unsubscribe</a></p>` : ''}</div>
</div></body></html>`;
  return { text, html };
}

// the body of a message: text + html, and files attached (multipart/mixed around them)
const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/.{76}/g, '$&\r\n');
function mimeBody(boundary, text, html, attachments = []) {
  const alt = (b) => [`Content-Type: multipart/alternative; boundary="${b}"`, '', `--${b}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(text),
    `--${b}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(html), `--${b}--`];
  if (!attachments.length) return alt(boundary);
  const mixed = boundary + 'm';
  const ascii = (n) => String(n).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return [`Content-Type: multipart/mixed; boundary="${mixed}"`, '', `--${mixed}`, ...alt(boundary),
    ...attachments.flatMap((a) => [`--${mixed}`, `Content-Type: ${a.contentType || 'application/octet-stream'}; name="${ascii(a.filename)}"`, 'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${ascii(a.filename)}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`, '', b64(a.content)]), `--${mixed}--`];
}

// ---- SMTP (implicit TLS on 465, STARTTLS on 587 / 25)
function smtpSend(url, from, to, subject, text, html, attachments = [], headers = {}) {
  const u = new URL(url);
  const port = Number(u.port) || (u.protocol === 'smtps:' ? 465 : 587);
  const user = decodeURIComponent(u.username), pass = decodeURIComponent(u.password);
  const boundary = 'rfp' + Date.now().toString(36);
  const enc = (s) => `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`;
  const f = parseFrom(from);
  const body = [`From: ${f.name ? enc(f.name) + ' ' : ''}<${f.email}>`, `To: ${to.join(', ')}`, `Subject: ${enc(subject)}`, `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0', ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
    `Message-ID: <${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@${f.email.split('@')[1] || 'rfp'}>`,
    ...mimeBody(boundary, text, html, attachments), ''].join('\r\n');
  return new Promise((resolve, reject) => {
    let sock, buf = '', waiting = null;
    const timer = setTimeout(() => { fail(new Error('SMTP timed out')); }, 30000);
    const fail = (e) => { clearTimeout(timer); try { sock.destroy(); } catch { /* closed */ } reject(e); };
    const onData = (d) => {
      buf += d.toString();
      const lines = buf.split('\r\n');
      const last = lines.filter(Boolean).pop() || '';
      if (/^\d{3} /.test(last) && waiting) { const w = waiting; waiting = null; const all = buf; buf = ''; w(all, Number(last.slice(0, 3))); }
    };
    const cmd = (line, ok) => new Promise((res, rej) => { waiting = (all, code) => (ok.includes(code) ? res(all) : rej(new Error(`SMTP: ${all.trim().split('\r\n').pop()}`))); if (line !== null) sock.write(line + '\r\n'); });
    const attach = (s) => { sock = s; sock.on('data', onData); sock.on('error', fail); };
    const go = async () => {
      try {
        await cmd(null, [220]);
        const ehlo = await cmd('EHLO ' + os.hostname(), [250]);
        if (u.protocol !== 'smtps:' && /STARTTLS/i.test(ehlo)) {
          await cmd('STARTTLS', [220]);
          sock.removeListener('data', onData);
          attach(tls.connect({ socket: sock, servername: u.hostname }));
          await new Promise((r) => sock.once('secureConnect', r));
          await cmd('EHLO ' + os.hostname(), [250]);
        }
        if (user) { await cmd('AUTH LOGIN', [334]); await cmd(Buffer.from(user).toString('base64'), [334]); await cmd(Buffer.from(pass).toString('base64'), [235]); }
        await cmd(`MAIL FROM:<${f.email}>`, [250]);
        for (const t of to) await cmd(`RCPT TO:<${t}>`, [250, 251]);
        await cmd('DATA', [354]);
        await cmd(body.replace(/\r\n\./g, '\r\n..') + '\r\n.', [250]);
        sock.write('QUIT\r\n'); clearTimeout(timer); sock.end(); resolve();
      } catch (e) { fail(e); }
    };
    attach(u.protocol === 'smtps:' ? tls.connect({ host: u.hostname, port, servername: u.hostname }) : net.connect({ host: u.hostname, port }));
    go();
  });
}

function makeMailer(app) {
  const conf = () => app.config.mail || {};
  const brand = () => conf().brand || BRAND;                                         // the name on every email (1.28.0)
  const site = () => String(app.config.publicUrl || '').replace(/\/+$/, '');
  const look = () => ({ brand: brand(), site: site(), logo: site() ? site() + '/brand/rfp-logo.png' : '' });
  const fromLine = () => { const f = parseFrom(conf().from); return `${brand()} <${f.email}>`; };
  const outbox = [];                                   // provider 'test': kept here
  const enabled = () => { const c = conf(); return !!(c.from && (c.provider === 'test' || (c.provider === 'smtp' ? c.smtp : c.apiKey && ['brevo', 'resend'].includes(c.provider)))); };

  async function deliver({ to, subject, text, html, attachments = [], headers = {} }) {
    const c = conf();
    if (c.provider === 'test') { outbox.push({ to, subject, text, html, attachments, headers }); return; }
    if (c.provider === 'smtp') return smtpSend(c.smtp, fromLine(), to, subject, text, html, attachments, headers);
    const hdr = Object.keys(headers).length ? { headers } : {};
    const files = attachments.map((a) => ({ name: a.filename, content: Buffer.from(a.content).toString('base64') }));
    const from = parseFrom(c.from);
    const r = c.provider === 'brevo'
      ? await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': c.apiKey, 'content-type': 'application/json', accept: 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ sender: { email: from.email, name: brand() }, to: to.map((email) => ({ email })), subject, textContent: text, htmlContent: html, ...hdr, ...(files.length ? { attachment: files } : {}) }) })
      : await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + c.apiKey, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ from: fromLine(), to, subject, text, html, ...hdr, ...(files.length ? { attachments: files.map((f) => ({ filename: f.name, content: f.content })) } : {}) }) });
    if (!r.ok) throw new Error(`${c.provider} answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }

  // ---- unsubscribe (1.45.0): every email carries a link (and the List-Unsubscribe headers mail apps show as a button)
  // that stops that kind of email for that address without signing in: 'all' (every email; an address without an
  // account is kept in kv "mail:off:<email>"), 'new' (new events), 'channel:<id>' (a channel's "is live" emails).
  // Emails someone cannot do without (a parent or guardian notice, …) are sent with essential: true and no link.
  let secretP = null;
  const secret = () => secretP || (secretP = app.store.kvGet('mail:secret').then(async (v) => { if (v) return v; const n = require('node:crypto').randomBytes(32).toString('hex'); await app.store.kvSet('mail:secret', n); return n; }));
  const hmac = async (s) => require('node:crypto').createHmac('sha256', await secret()).update(s).digest('base64url').slice(0, 32);
  async function unsubToken(email, kind) { const body = Buffer.from(JSON.stringify({ e: email, k: kind })).toString('base64url'); return body + '.' + (await hmac(body)); }
  async function readToken(t) {
    const [body, sig] = String(t || '').split('.');
    if (!body || !sig || sig !== (await hmac(body))) return null;
    try { const o = JSON.parse(Buffer.from(body, 'base64url').toString()); return o && o.e && o.k ? { email: String(o.e), kind: String(o.k) } : null; } catch { return null; }
  }
  const KIND_TEXT = { all: 'every email', new: 'emails about new events' };
  async function unsubInfo(t) {
    const x = await readToken(t);
    if (!x) return null;
    let what = KIND_TEXT[x.kind] || 'these emails';
    if (x.kind.startsWith('channel:')) { const ch = await app.store.get(x.kind.slice(8)).catch(() => null); what = `the "is live" emails from ${(ch && ch.data && ch.data.name) || 'this channel'}`; }
    return { ...x, what };
  }
  async function unsubscribe(t) {
    const x = await readToken(t);
    if (!x) return null;
    const u = await app.auth.userByEmail(x.email).catch(() => null);
    if (x.kind === 'all') { if (u) await app.save('', 'user', u.id, { ...u.data, emailOff: true }, u.id); else await app.store.kvSet('mail:off:' + x.email, { at: Date.now() }); }
    else if (x.kind === 'new' && u) await app.save('', 'user', u.id, { ...u.data, emailNoNew: true }, u.id);
    else if (x.kind.startsWith('channel:') && u) await app.save('', 'user', u.id, { ...u.data, subscriptions: (u.data.subscriptions || []).filter((id) => id !== x.kind.slice(8)) }, u.id);
    log(`Email: ${x.email} unsubscribed from ${x.kind}`);
    return unsubInfo(t);
  }
  // the sender's name and address under every email (from Settings → Website → Legal & company)
  let legalAt = 0, legal = {};
  const companyLine = async () => {
    if (Date.now() - legalAt > 60e3) { legal = (await app.store.kvGet('site:legal').catch(() => null)) || {}; legalAt = Date.now(); }
    return [legal.company, String(legal.address || '').replace(/\s*\n\s*/g, ', ')].filter(Boolean).join(' · ');
  };

  // send(to, { title, lines, button, subject, unsub, essential }) – to: emails; people who switched email off are skipped
  async function send(to, msg) {
    if (!enabled()) return { sent: 0, error: 'email is not set up' };
    const list = [];
    let error = '';
    const kind = msg.unsub || (msg.kind === 'newEvent' ? 'new' : 'all');
    for (const e of [...new Set((Array.isArray(to) ? to : [to]).map((x) => String(x || '').trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))]) {
      const u = await app.auth.userByEmail(e).catch(() => null);
      if (!msg.essential && u && u.data.emailOff) { error = 'they switched emails off'; continue; }
      if (!msg.essential && !u && (await app.store.kvGet('mail:off:' + e).catch(() => null))) { error = 'they unsubscribed'; continue; }
      if (u && msg.kind === 'newEvent' && u.data.emailNoNew) continue;
      list.push(e);
    }
    if (!list.length) return { sent: 0, error };
    const company = await companyLine();
    let sent = 0;
    for (const t of list) {                             // one message each: nobody sees the others' addresses
      const unsub = !msg.essential && site() ? `${site()}/email/off?t=${await unsubToken(t, kind)}` : '';
      const { text, html } = layout({ ...look(), ...msg, company, unsub, footer: msg.footer || `You get this because you are in a production team on ${brand()}.` });
      const headers = unsub ? { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};
      try { await deliver({ to: [t], subject: msg.subject || msg.title, text, html, attachments: msg.attachments || [], headers }); sent++; } catch (e) { error = e.message; log(`Email to ${t} not sent: ${e.message}`); }
    }
    return { sent, error: sent ? '' : error };
  }
  // a test message to one person, straight through (for Settings → My account): the real error if it fails
  async function test(email) {
    if (!enabled()) { const c = conf(); return { ok: false, error: !c.provider ? 'Email is not set up on this server (MAIL_PROVIDER, MAIL_FROM and SMTP_URL or MAIL_API_KEY).' : !c.from ? 'MAIL_FROM is missing.' : c.provider === 'smtp' ? 'SMTP_URL is missing.' : 'MAIL_API_KEY is missing.' }; }
    const { text, html } = layout({ ...look(), title: 'Test email', lines: ['If you can read this, emails from ' + brand() + ' reach you.'], footer: 'Sent because you pressed "Send me a test email".' });
    try { await deliver({ to: [email], subject: 'Test email – ' + brand(), text, html }); return { ok: true, provider: conf().provider, server: app.config.publicUrl || '' }; }
    catch (e) { log('Test email to ' + email + ' failed: ' + e.message); return { ok: false, error: e.message, provider: conf().provider, server: app.config.publicUrl || '' }; }
  }
  return { enabled, send, test, outbox, layout: (o) => layout({ ...look(), ...o }), brand, unsubInfo, unsubscribe, unsubToken };
}

module.exports = { makeMailer, layout, smtpSend, mimeBody };
