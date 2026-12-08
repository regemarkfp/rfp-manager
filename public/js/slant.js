/* RegemarkFP website: every slant at 20 degrees (1.15.2). A slanted edge leans tan(20°) × its height, so each slanted
   element gets its own --sl (how far the edge leans) and --sh (how tall the slanted part is) from its height. Low things
   (buttons, fields, tags, rows) are parallelograms; on tall panels only the corners are cut, still at 20°, so nothing
   inside is cut off. Elements with class "sl-full" always slant over their whole height. */
(function () {
  'use strict';
  if (typeof ResizeObserver === 'undefined') return;
  const TAN = Math.tan((20 * Math.PI) / 180), CAP = 40;
  const SEL = ['button', '.btn-big', '.dl', '.thumb', '.svc', '.tcard', '.match', '.up-row', '.land-hero', '.land-live', '.review', '.rate-card', '.track-now', '.desc-box', 'details.rel',
    '.alerts', '.push-inline', '.fanzone .fz-row', '.modal-box', '.banner', '.me-menu', '.side a', '.search button', '.search input', 'input', 'select', 'textarea', '.chat .msg',
    '.legal-tabs a', '.rd-bar', '.app-shot', '.sl-full'].join(',');
  const seen = new WeakSet();
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const el = e.target, b = e.borderBoxSize && e.borderBoxSize[0], h = b ? b.blockSize : el.offsetHeight;
      if (!h) continue;
      const sh = el.classList.contains('sl-full') ? h : Math.min(h, CAP);
      const sl = (sh * TAN).toFixed(2) + 'px', shv = sh.toFixed(2) + 'px';
      if (el.style.getPropertyValue('--sl') !== sl) el.style.setProperty('--sl', sl);
      if (el.style.getPropertyValue('--sh') !== shv) el.style.setProperty('--sh', shv);
    }
  });
  const add = (el) => { if (!seen.has(el)) { seen.add(el); ro.observe(el); } };
  const scan = (root) => { if (root.matches && root.matches(SEL)) add(root); if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(add); };
  const drop = (root) => { const one = (el) => { if (seen.has(el)) { seen.delete(el); ro.unobserve(el); } }; if (root.matches && root.matches(SEL)) one(root); if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(one); };
  const start = () => {
    scan(document.body);
    new MutationObserver((ms) => { for (const m of ms) { m.addedNodes.forEach((n) => { if (n.nodeType === 1) scan(n); }); m.removedNodes.forEach((n) => { if (n.nodeType === 1 && !n.isConnected) drop(n); }); } })
      .observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
