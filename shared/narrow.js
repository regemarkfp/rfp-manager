/* Phones (1.53.0): pages only scroll up and down. Tables that are wider than a phone turn into one card per row there
 * (the CSS of each site does that below 700 px); for that every cell needs the name of its column, which this puts in
 * data-label from the table's header row. Runs once and again (debounced) whenever the page changes; a table with the
 * class "keep" keeps its columns. No dependencies; safe to load twice. */
(function () {
  if (window.RFPNarrow) return;
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/[▲▼↑↓⇅]/g, '').trim();
  function headOf(table) {
    const thead = table.tHead;
    let row = thead && thead.rows[thead.rows.length - 1];
    // no <thead>: a first row of header cells is the header (hidden on phones with the class rfp-headrow)
    if (!row && table.rows[0] && table.rows[0].cells.length && [...table.rows[0].cells].every((c) => c.tagName === 'TH')) { row = table.rows[0]; row.classList.add('rfp-headrow'); }
    if (!row) return null;
    const out = [];
    for (const th of row.cells) { const span = th.colSpan || 1; const t = clean(th.innerText || th.textContent); for (let i = 0; i < span; i++) out.push(t); }
    return out;
  }
  function label(root) {
    for (const table of (root || document).querySelectorAll('table')) {
      if (table.classList.contains('keep')) continue;
      const head = headOf(table);
      if (!head) continue;
      for (const body of table.tBodies) for (const tr of body.rows) {
        let i = 0;
        if (tr.classList.contains('rfp-headrow')) continue;
        for (const td of tr.cells) {
          const t = head[i] || '';
          if (td.getAttribute('data-label') !== t) { if (t) td.setAttribute('data-label', t); else td.removeAttribute('data-label'); }
          i += td.colSpan || 1;
        }
      }
    }
  }
  let timer = 0;
  const run = () => { clearTimeout(timer); timer = setTimeout(() => label(document), 120); };
  window.RFPNarrow = { label };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { label(document); new MutationObserver(run).observe(document.body, { childList: true, subtree: true }); });
  else { label(document); new MutationObserver(run).observe(document.body, { childList: true, subtree: true }); }
})();
