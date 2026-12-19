/* Accessibility helper (1.46.0): fills in what screen readers and keyboards need, on every page that loads it, without
 * changing how anything looks. Found by an axe-core audit of every page (website, Studio, live screens):
 *   - a field, drop-down or tick box with no name gets one: its placeholder, title, the "All …" first choice, the
 *     table column it sits in, or "Select all" / "Select this row" for tick boxes in a list;
 *   - a row of tabs (role=tablist) marks its buttons as tabs and the chosen one as selected;
 *   - a table that scrolls sideways can be reached with the keyboard; an empty table header gets hidden text;
 *   - a frame gets a title; a page without a main heading has its first section heading read as the main one.
 * Runs once and again (debounced) whenever the page changes. No dependencies; safe to load twice. */
(function () {
  'use strict';
  if (window.RFPA11y) return;
  const css = document.createElement('style');
  css.textContent = '.rfp-sr{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important;border:0!important}';
  (document.head || document.documentElement).append(css);

  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const named = (el) => {
    if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return true;
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return true;
    const lab = el.closest('label');
    if (lab && clean(lab.textContent.replace(el.textContent || '', ''))) return true;
    return false;
  };
  function columnName(el) {
    const td = el.closest('td, th');
    if (!td) return '';
    const table = td.closest('table'), row = td.parentElement;
    if (!table || !row) return '';
    const i = [...row.children].indexOf(td);
    const head = table.querySelector('thead tr') || table.querySelector('tr');
    const th = head && head !== row ? head.children[i] : null;
    return th ? clean(th.textContent) : '';
  }
  function nameFor(el) {
    const tag = el.tagName;
    if (el.type === 'checkbox' && el.closest('th')) return 'Select all';
    if (el.type === 'checkbox' && el.closest('td') && !columnName(el)) return 'Select this row';
    if (el.title) return clean(el.title);
    if (el.placeholder) return clean(el.placeholder);
    const col = columnName(el);
    if (col) return col;
    if (tag === 'SELECT' && el.options.length) {
      const first = el.options[0];
      if (first && (first.value === '' || /^(all|any|choose|pick)\b/i.test(first.text))) return clean(first.text.replace(/…$/, ''));
    }
    if (el.dataset && (el.dataset.f || el.dataset.k)) return clean((el.dataset.f || el.dataset.k).replace(/([a-z])([A-Z])/g, '$1 $2'));
    const prev = el.previousElementSibling;
    if (prev && /^(SPAN|B|LABEL|SMALL)$/.test(prev.tagName) && clean(prev.textContent)) return clean(prev.textContent);
    if (el.type === 'search') return 'Search';
    if (el.type === 'date') return 'Date';
    if (el.type === 'month') return 'Month';
    if (el.type === 'color') return 'Colour';
    if (tag === 'SELECT' && el.options.length) return clean(el.options[el.selectedIndex >= 0 ? el.selectedIndex : 0].text);
    return '';
  }
  function fix(root) {
    for (const el of root.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')) {
      if (el.classList.contains('hp')) { if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Leave this empty'); continue; }
      if (!named(el)) { const n = nameFor(el); if (n) el.setAttribute('aria-label', n); }
    }
    for (const list of root.querySelectorAll('[role=tablist]')) {
      for (const b of list.querySelectorAll(':scope > button, :scope > a')) {
        if (!b.getAttribute('role')) b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', b.classList.contains('on') || b.classList.contains('active') || b.getAttribute('aria-current') ? 'true' : 'false');
      }
    }
    for (const th of root.querySelectorAll('th')) {
      if (!clean(th.textContent) && !th.querySelector('input, select, button, img[alt]:not([alt=""]), .rfp-sr')) { const s = document.createElement('span'); s.className = 'rfp-sr'; s.textContent = 'Actions'; th.append(s); }
    }
    for (const w of root.querySelectorAll('.tablewrap, .table-wrap, [data-scroll]')) {
      if (w.scrollWidth > w.clientWidth + 2 && !w.hasAttribute('tabindex')) { w.tabIndex = 0; if (!w.getAttribute('aria-label')) w.setAttribute('aria-label', 'Table (scrolls sideways)'); }
    }
    for (const f of root.querySelectorAll('iframe:not([title])')) f.title = clean(f.getAttribute('aria-label') || (f.src ? 'Preview: ' + f.src.replace(/^https?:\/\/[^/]+/, '').split('?')[0] : 'Embedded page'));
    if (!document.querySelector('h1, [role=heading][aria-level="1"]')) {
      const h = document.querySelector('main h2, #main h2, .main h2, h2');
      if (h && !h.getAttribute('role')) { h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '1'); }
    }
  }
  let queued = false;
  const run = () => { queued = false; try { fix(document); } catch (e) { /* never break a page */ } };
  const later = () => { if (!queued) { queued = true; setTimeout(run, 120); } };
  const start = () => { run(); new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.RFPA11y = { fix: run };
})();
