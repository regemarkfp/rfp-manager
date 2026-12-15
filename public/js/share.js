/* Share (1.39.0): a button that shares a live stream, a video or a match with friends.
   Phones open their own share sheet (WhatsApp, Messages, Instagram …); computers get a small panel with the link to
   copy and WhatsApp, Facebook, X, Telegram and email. A video can be shared from the moment it is at (?at=seconds).
   RFPShare.button({ title, text, url: () => '/match/…', time: () => seconds or 0, label }) */
(function () {
  'use strict';
  const STYLE = `
  .rshare{display:inline-flex;align-items:center;gap:6px;cursor:pointer;font:inherit;font-weight:600;color:var(--text,#fff);background:var(--card,#262626);
    border:1px solid var(--line,#3a3a3a);border-radius:999px;padding:6px 14px;white-space:nowrap}
  .rshare:hover{border-color:var(--accent,#00ff82)}
  .rshare svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .rshare-back{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.35)}
  .rshare-box{position:fixed;z-index:9999;left:50%;top:50%;transform:translate(-50%,-50%);width:min(420px,calc(100vw - 32px));background:#1c1c1c;color:#fff;
    border:1px solid #333;border-radius:12px;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.6);font-family:inherit}
  .rshare-box h3{margin:0 0 4px;font-size:18px}.rshare-box .sub{color:#aaa;font-size:13px;margin:0 0 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rshare-x{position:absolute;right:10px;top:8px;background:none;border:0;color:#aaa;font-size:20px;cursor:pointer}
  .rshare-apps{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:14px}
  .rshare-apps a{display:flex;flex-direction:column;align-items:center;gap:6px;color:#ddd;text-decoration:none;font-size:12px}
  .rshare-apps a i{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-style:normal;font-weight:800;font-size:18px;color:#fff}
  .rshare-apps a:hover i{filter:brightness(1.15)}
  .rshare-link{display:flex;gap:8px}.rshare-link input{flex:1;min-width:0;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:8px 10px;font:13px monospace}
  .rshare-link button{background:var(--accent,#00ff82);color:#111;border:0;border-radius:8px;padding:0 14px;font-weight:700;cursor:pointer}
  .rshare-at{display:flex;align-items:center;gap:8px;margin-top:12px;color:#ccc;font-size:14px;cursor:pointer}`;
  let styled = false;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
  const mmss = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  // the address to share: this site, without sign-in leftovers or the embed switch
  function full(u) {
    const a = new URL(u || location.href, location.href);
    ['signin', 'next', 'embed', 'paid', 'at', 'pf'].forEach((k) => a.searchParams.delete(k));
    return a.toString();
  }
  function mk(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v); }
    kids.flat().forEach((c) => { if (c != null && c !== false) e.append(c); });
    return e;
  }
  function panel(o) {
    const t = o.time ? Math.floor(o.time() || 0) : 0;
    let url = full(typeof o.url === 'function' ? o.url() : o.url), withAt = false;
    const msg = (u) => (o.text || o.title || '') + ' ' + u;
    const back = mk('div', { class: 'rshare-back' }), inp = mk('input', { readonly: true, value: url, 'aria-label': 'Link' });
    const apps = mk('div', { class: 'rshare-apps' });
    const paintApps = () => {
      const e = encodeURIComponent, list = [
        ['WhatsApp', '#25d366', 'W', 'https://wa.me/?text=' + e(msg(url))],
        ['Facebook', '#1877f2', 'f', 'https://www.facebook.com/sharer/sharer.php?u=' + e(url)],
        ['X', '#000', 'X', 'https://twitter.com/intent/tweet?text=' + e(o.text || o.title || '') + '&url=' + e(url)],
        ['Telegram', '#229ed9', 'T', 'https://t.me/share/url?url=' + e(url) + '&text=' + e(o.text || o.title || '')],
        ['Email', '#555', '@', 'mailto:?subject=' + e(o.title || '') + '&body=' + e(msg(url))]];
      apps.replaceChildren(...list.map(([n, c, l, href]) => mk('a', { href, target: '_blank', rel: 'noopener', onclick: () => setTimeout(close, 300) }, mk('i', { style: 'background:' + c + (n === 'X' ? ';border:1px solid #444' : '') }, l), n)));
    };
    const setUrl = () => { const a = new URL(full(typeof o.url === 'function' ? o.url() : o.url)); if (withAt && t > 0) a.searchParams.set('at', String(t)); url = a.toString(); inp.value = url; paintApps(); };
    const copy = mk('button', { type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(url); } catch (e) { inp.select(); try { document.execCommand('copy'); } catch (e2) { /* select it at least */ } }
      copy.textContent = 'Copied ✓'; setTimeout(() => { copy.textContent = 'Copy'; }, 1800);
    } }, 'Copy');
    const at = t > 5 ? mk('label', { class: 'rshare-at' }, mk('input', { type: 'checkbox', onchange: (e) => { withAt = e.target.checked; setUrl(); } }), 'Start at ' + mmss(t)) : null;
    const box = mk('div', { class: 'rshare-box', role: 'dialog', 'aria-label': 'Share' },
      mk('button', { class: 'rshare-x', type: 'button', 'aria-label': 'Close', onclick: () => close() }, '×'),
      mk('h3', {}, 'Share'), mk('p', { class: 'sub' }, o.title || ''), apps, mk('div', { class: 'rshare-link' }, inp, copy), at);
    function close() { back.remove(); box.remove(); document.removeEventListener('keydown', esc); }
    function esc(e) { if (e.key === 'Escape') close(); }
    back.addEventListener('click', close); document.addEventListener('keydown', esc);
    paintApps();
    document.body.append(back, box);
    inp.addEventListener('focus', () => inp.select());
  }
  function button(o) {
    if (!styled) { styled = true; document.head.append(mk('style', {}, STYLE)); }
    return mk('button', { type: 'button', class: 'rshare' + (o.cls ? ' ' + o.cls : ''), title: 'Share with friends', onclick: async (e) => {
      e.preventDefault(); e.stopPropagation();
      const url = full(typeof o.url === 'function' ? o.url() : o.url);
      // phones and tablets: their own share sheet (WhatsApp, Messages, Instagram …)
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: o.title || document.title, text: o.text || '', url }); return; } catch (er) { if (er && er.name === 'AbortError') return; }
      }
      panel(o);
    } }, mk('span', { html: ICON, style: 'display:inline-flex' }), o.label || 'Share');
  }
  window.RFPShare = { button, panel, full };
})();
