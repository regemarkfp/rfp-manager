'use strict';
// 1.23.2: approximate prices in other currencies. Prices stay in rand (PayFast charges ZAR); the website only shows
// "≈ $11" next to them. Rates come once a day from the European Central Bank's reference rates (Frankfurter API,
// no key), kept in kv fx:rates; a site admin can type a rate by hand (kv fx:manual) which wins.
const CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'NZD', 'CAD', 'INR'];
const DAY = 86400000;

function makeFx(app) {
  const url = () => app.config.fxUrl || `https://api.frankfurter.dev/v1/latest?base=ZAR&symbols=${CURRENCIES.join(',')}`;
  let busy = null;
  const log = (...a) => { if (app.log) app.log(...a); };
  async function fetchRates() {
    const r = await fetch(url(), { headers: { Accept: 'application/json', 'User-Agent': 'RFP-Manager' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('rates answered ' + r.status);
    const j = await r.json(), out = {};
    for (const c of CURRENCIES) { const v = Number(j && j.rates && j.rates[c]); if (v > 0 && v < 1000) out[c] = v; }
    if (!Object.keys(out).length) throw new Error('no rates in the answer');
    const saved = { rates: out, date: String((j && j.date) || '').slice(0, 10), at: Date.now(), source: 'ECB reference rates' };
    await app.store.kvSet('fx:rates', saved);
    return saved;
  }
  function refresh() {
    if (!busy) busy = fetchRates().catch((e) => { log('Exchange rates:', e.message); return null; }).finally(() => { busy = null; });
    return busy;
  }
  // { base: 'ZAR', rates: {USD: 0.054 …} (1 rand in that currency), date, source, manual: [codes typed by hand] }
  async function rates() {
    let saved = await app.store.kvGet('fx:rates').catch(() => null);
    if (!saved || !saved.rates) saved = (await Promise.race([refresh(), new Promise((r) => setTimeout(() => r(null), 5000))])) || null;
    else if (Date.now() - (saved.at || 0) > DAY / 2) refresh();
    const manual = (await app.store.kvGet('fx:manual').catch(() => null)) || {};
    const out = { ...((saved && saved.rates) || {}) }, mine = [];
    for (const c of CURRENCIES) if (Number(manual[c]) > 0) { out[c] = Number(manual[c]); mine.push(c); }
    return { base: 'ZAR', currencies: CURRENCIES.filter((c) => out[c]), rates: out, date: (saved && saved.date) || '', at: (saved && saved.at) || 0, source: (saved && saved.source) || '', manual: mine };
  }
  // site admin: rates typed by hand as "1 USD = 18.40 ZAR" (easier to check than 0.054); '' or 0 = automatic
  async function setManual(b = {}) {
    const m = {};
    for (const c of CURRENCIES) { const zarPer = Number(b[c]); if (zarPer > 0) m[c] = Math.round((1 / zarPer) * 1e8) / 1e8; }
    await app.store.kvSet('fx:manual', m);
    if (b.refresh) await refresh();
    return rates();
  }
  return { rates, refresh, setManual, CURRENCIES };
}

module.exports = { makeFx, CURRENCIES };
