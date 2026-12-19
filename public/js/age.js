/* Age (1.45.0): every account on the website says once whether its owner is 18 or older, or 13 to 17 with a parent or
 * guardian who agrees (their email is asked; they get a notice). Under 13: no account. Used by the Studio sign-up form
 * (RFPAge.fields) and as a one-time question after signing in (RFPAge.gate / RFPAge.ensure) on the Studio, the website
 * and the watch page. No framework: plain DOM, styles injected once. */
(function () {
  'use strict';
  const mk = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  };
  let styled = false;
  const style = () => {
    if (styled) return; styled = true;
    document.head.append(mk('style', {}, `.rfp-age{display:flex;flex-direction:column;gap:8px;margin:4px 0}.rfp-age label.opt{display:flex;gap:10px;align-items:flex-start;cursor:pointer;line-height:1.35}
.rfp-age label.opt{justify-content:flex-start;text-align:left;margin:0;padding:0;font-size:15px;text-transform:none;letter-spacing:0;color:inherit}.rfp-age label.opt span{flex:1;text-align:left}.rfp-age input[type=radio]{width:auto!important;min-width:0;flex:0 0 auto;height:auto;margin:3px 0 0;padding:0;accent-color:#00ff82;clip-path:none}.rfp-age .g{display:flex;flex-direction:column;gap:6px;margin:2px 0 0 26px}.rfp-age .g input{padding:9px 10px;border-radius:6px;border:1px solid #444;background:#111;color:#eee;font:inherit}
.rfp-age [hidden]{display:none!important}.rfp-age .note{font-size:13px;opacity:.75}.rfp-age .stop{color:#ff8a8a;font-size:14px}
.rfp-age-bg{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:16px}
.rfp-age-box{background:#1b1b1b;color:#eee;max-width:460px;width:100%;border-radius:12px;border-top:4px solid #00ff82;padding:22px 22px 18px;font:15px Barlow,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.rfp-age-box h2{font-family:Saira,sans-serif;margin:0 0 6px;color:#00ff82}.rfp-age-box p{margin:0 0 10px;line-height:1.45;color:#c9cdd1}
.rfp-age-box .row{display:flex;gap:10px;justify-content:flex-end;margin-top:14px}.rfp-age-box button{font:700 15px Barlow,sans-serif;border-radius:8px;padding:10px 18px;cursor:pointer;border:2px solid #00ff82;background:#00ff82;color:#0b0b0b}
.rfp-age-box button.ghost{background:transparent;color:#ccc;border-color:#555}.rfp-age-box .err{color:#ff8a8a;min-height:1em;font-size:14px}`));
  };

  // the three answers (+ the parent or guardian's email for 13–17); value() → { age, guardianEmail, guardianName } or null
  function fields() {
    style();
    const name = 'age' + Math.random().toString(36).slice(2, 7);
    const gEmail = mk('input', { type: 'email', placeholder: "Parent or guardian's email", autocomplete: 'off' });
    const gName = mk('input', { type: 'text', placeholder: "Parent or guardian's name (optional)", autocomplete: 'off' });
    const g = mk('div', { class: 'g', hidden: true }, gEmail, gName, mk('span', { class: 'note' }, 'They get an email saying you made an account. You can watch, follow and comment, but not buy anything.'));
    const stop = mk('div', { class: 'stop', hidden: true }, 'You need to be 13 or older to have an account. Ask your parent or guardian to make one.');
    let pick = '';
    const opt = (value, label) => mk('label', { class: 'opt' }, mk('input', { type: 'radio', name, value, onchange: () => { pick = value; g.hidden = value !== 'teen'; stop.hidden = value !== 'child'; } }), mk('span', {}, label));
    const node = mk('div', { class: 'rfp-age', role: 'radiogroup', 'aria-label': 'Your age' },
      opt('adult', "I'm 18 or older"), opt('teen', "I'm 13 to 17, and my parent or guardian agrees"), g, opt('child', "I'm under 13"), stop);
    return {
      node,
      value: () => (pick ? { age: pick, guardianEmail: gEmail.value.trim(), guardianName: gName.value.trim() } : null),
      check: () => (!pick ? 'Say how old you are' : pick === 'child' ? 'You need to be 13 or older to have an account' : pick === 'teen' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(gEmail.value.trim()) ? "Enter your parent or guardian's email" : ''),
    };
  }

  const call = async (method, url, body) => {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'Something went wrong'); e.status = r.status; throw e; }
    return j;
  };

  // the one-time question; resolves when answered (or after signing out, which reloads the page)
  function gate() {
    style();
    return new Promise((resolve) => {
      const f = fields(), err = mk('div', { class: 'err', role: 'alert' });
      const ok = mk('button', { type: 'button', onclick: async () => {
        const why = f.check(); if (why) { err.textContent = why; return; }
        ok.disabled = true; err.textContent = '';
        try { await call('POST', '/api/me', f.value()); bg.remove(); resolve(true); } catch (e) { err.textContent = e.message; ok.disabled = false; }
      } }, 'Continue');
      const out = mk('button', { type: 'button', class: 'ghost', onclick: async () => { try { await call('POST', '/api/auth/logout'); } catch { /* signed out anyway */ } location.reload(); } }, 'Sign out');
      const bg = mk('div', { class: 'rfp-age-bg' }, mk('div', { class: 'rfp-age-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Your age' },
        mk('h2', {}, 'One question first'), mk('p', {}, 'How old are you? We ask everyone once, so that children only use the site with a parent or guardian’s agreement.'),
        f.node, err, mk('div', { class: 'row' }, out, ok)));
      document.body.append(bg);
    });
  }
  // signed in without an answer yet → ask (the watch page and others call this when the server says 428)
  async function ensure() {
    const me = await call('GET', '/api/me').catch(() => null);
    const u = me && (me.user || me);
    if (u && u.email && !u.age) return gate();
    return false;
  }
  window.RFPAge = { fields, gate, ensure };
})();
