/* The superuser page (universe.<website> or /super): sign in, set the password from the emailed link, and see the
 * website's health and every production company. Only Admins who accepted the terms are named. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'class') n.className = v; else n.setAttribute(k, v); }
    for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  };
  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    return j;
  }
  let nasBanner = null;     // the NAS not mounted (1.21.0): on top of every tab
  const show = (...kids) => $('main').replaceChildren(...[nasBanner, ...kids].flat(Infinity).filter(Boolean));
  const bytes = (n) => (n >= 1e12 ? (n / 1e12).toFixed(2) + ' TB' : n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(0) + ' MB' : Math.max(0, Math.round(n / 1e3)) + ' KB');
  const dur = (s) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
  const yes = (b, on = 'On', off = 'Off') => el('span', { class: b ? 'ok' : 'bad' }, b ? on : off);

  const setToken = new URLSearchParams(location.search).get('set');
  // auto refresh: every 30 seconds while the page is open and showing (not while you are typing something)
  let filterQ = '', timer = null, auto = true;
  try { auto = localStorage.getItem('su-auto') !== '0'; } catch (e) { /* private window */ }
  const later = () => { clearTimeout(timer); if (auto) timer = setTimeout(() => { const typing = (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) || [...document.querySelectorAll('#main input:not([type=search]):not([type=checkbox]):not([type=file])')].some((x) => x.value); if (document.visibilityState === 'visible' && !typing) load(true); else later(); }, 30000); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && auto && timer) load(true); });

  function loginForm(note) {
    const email = el('input', { type: 'email', autocomplete: 'username', placeholder: 'info@…' });
    const pw = el('input', { type: 'password', autocomplete: 'current-password' });
    const msg = el('div', { class: 'msg small' }, note || '');
    const go = async (e) => {
      e.preventDefault(); msg.textContent = '';
      try { await api('POST', '/api/super/login', { email: email.value, password: pw.value }); load(); } catch (err) { msg.className = 'msg small bad'; msg.textContent = err.message; }
    };
    const reset = async () => {
      msg.className = 'msg small';
      if (!email.value) { msg.textContent = 'Type the superuser email first.'; return; }
      try { const r = await api('POST', '/api/super/reset', { email: email.value }); msg.className = 'msg small ok'; msg.textContent = r.message; } catch (err) { msg.className = 'msg small bad'; msg.textContent = err.message; }
    };
    show(el('div', { class: 'card login' }, el('h1', {}, 'Universe sign-in'),
      el('form', { onsubmit: go }, el('label', { class: 'small dim' }, 'Email'), email, el('label', { class: 'small dim' }, 'Password'), pw,
        el('div', { class: 'row' }, el('button', { type: 'submit' }, 'Sign in'), el('button', { type: 'button', class: 'ghost', onclick: reset }, 'Set or reset password'))),
      msg));
  }

  function setForm() {
    const pw = el('input', { type: 'password', autocomplete: 'new-password', minlength: '10' });
    const pw2 = el('input', { type: 'password', autocomplete: 'new-password' });
    const msg = el('div', { class: 'msg small' });
    const go = async (e) => {
      e.preventDefault();
      if (pw.value !== pw2.value) { msg.className = 'msg small bad'; msg.textContent = 'The two passwords are not the same.'; return; }
      try { await api('POST', '/api/super/password', { token: setToken, password: pw.value }); history.replaceState(null, '', location.pathname); load(); } catch (err) { msg.className = 'msg small bad'; msg.textContent = err.message; }
    };
    show(el('div', { class: 'card login' }, el('h1', {}, 'Set your password'), el('p', { class: 'small dim' }, 'At least 10 characters. Only you know it: it is stored scrambled.'),
      el('form', { onsubmit: go }, el('label', { class: 'small dim' }, 'New password'), pw, el('label', { class: 'small dim' }, 'Again'), pw2, el('button', { type: 'submit' }, 'Save and sign in')), msg));
  }

  // ---- the security log (1.54.0): a ticker like a score bug's strip, lamps for the last hours, the events
  let secHours = 24;
  function securityCards(r, reload) {
    const n = (k) => r.counts[k] || 0;
    const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
    const lamp = (val, label, level) => el('div', { class: 'sec-lamp ' + (val ? level : 'ok') }, el('i', {}), el('b', {}, String(val)), el('span', {}, label));
    const bad = n('blocked') + n('locked') + n('superfail');
    const items = r.events.slice(0, 24);
    const tick = el('div', { class: 'sec-strip' }, el('div', { class: 'sec-tag ' + (bad ? 'bad' : 'ok') }, bad ? 'ALERT' : 'ALL CLEAR'),
      el('div', { class: 'sec-roll' }, el('div', { class: 'sec-track' }, [...items, ...items].map((e) => el('span', { class: 'sec-it ' + (r.levels[e.kind] || '') }, el('b', {}, r.labels[e.kind] || e.kind), ` ${e.email || e.ip || ''} · ${e.device || ''} · ${ago(e.at)}`)))));
    if (!items.length) tick.querySelector('.sec-track').replaceChildren(el('span', { class: 'sec-it' }, 'Nothing yet in this period.'));
    const period = el('select', { onchange: (e) => { secHours = Number(e.target.value); reload(); } }, [[24, 'Last 24 hours'], [168, 'Last 7 days'], [720, 'Last 30 days']].map(([v, t]) => el('option', { value: v, selected: v === secHours ? '' : null }, t)));
    return el('div', {}, tick,
      el('div', { class: 'card' }, el('h2', {}, 'Security'), el('div', { class: 'row', style: 'margin-bottom:10px' }, period, el('span', { class: 'small dim' }, 'Sign-ins, wrong passwords, blocked attempts and new devices. An account gets 8 wrong passwords, then waits 15 minutes; an address 10 tries a minute.')),
        el('div', { class: 'sec-lamps' }, lamp(n('signin') + n('super'), 'Sign-ins', 'ok'), lamp(n('device'), 'New devices', 'warn'), lamp(n('fail') + n('superfail'), 'Wrong passwords', 'warn'), lamp(n('blocked'), 'Blocked', 'bad'), lamp(n('locked'), 'Accounts locked', 'bad'), lamp(n('password'), 'Passwords changed', 'info'))),
      r.locked.length ? el('div', { class: 'card' }, el('h2', {}, 'Locked right now'), r.locked.map((x) => el('div', { class: 'small' }, `${x.email} · until ${new Date(x.until).toLocaleTimeString('en-GB')}`))) : null,
      r.busiest.length ? el('div', { class: 'card' }, el('h2', {}, 'Busiest addresses'), el('div', { class: 'small dim', style: 'margin-bottom:6px' }, 'Wrong passwords and blocked attempts by address. Many from one address = someone guessing.'), r.busiest.map((x) => el('span', { class: 'pill' }, `${x.ip} · ${x.n}`))) : null,
      el('div', { class: 'card' }, el('h2', {}, 'Events'), el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['When', 'What', 'Who', 'Device', 'Address'].map((t) => el('th', {}, t)))),
        el('tbody', {}, r.events.map((e) => el('tr', {}, el('td', { class: 'small' }, new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), el('td', { class: r.levels[e.kind] || '' }, r.labels[e.kind] || e.kind), el('td', {}, e.email || '–'), el('td', { class: 'small' }, e.device || ''), el('td', { class: 'small dim' }, e.ip || ''))))))));
  }
  function healthCard(hl) {
    const mem = hl.memory || {}, disk = hl.disk;
    const diskFree = disk ? disk.free / disk.total : 1;
    return el('div', { class: 'card' }, el('h2', {}, 'Website health'),
      el('div', { class: 'tiles' },
        el('div', { class: 'tile' }, el('b', {}, hl.version), el('span', {}, 'Version · ' + hl.node)),
        el('div', { class: 'tile' }, el('b', {}, dur(hl.uptime)), el('span', {}, 'Up since the last restart')),
        el('div', { class: 'tile' }, el('b', { class: hl.db && hl.db.ok ? 'ok' : 'bad' }, hl.db && hl.db.ok ? hl.db.ms + ' ms' : 'Down'), el('span', {}, 'Database')),
        el('div', { class: 'tile' }, el('b', {}, (hl.load || [0])[0].toFixed(2)), el('span', {}, `Load (1 min, ${hl.cpus} CPUs)`)),
        el('div', { class: 'tile' }, el('b', {}, bytes(mem.rss || 0)), el('span', {}, `App memory · ${bytes(mem.free || 0)} of ${bytes(mem.total || 0)} free`)),
        disk ? el('div', { class: 'tile' }, el('b', { class: diskFree < 0.1 ? 'bad' : diskFree < 0.2 ? 'warn' : '' }, bytes(disk.free)), el('span', {}, `Disk free of ${bytes(disk.total)}`)) : null,
        el('div', { class: 'tile' }, el('b', {}, String(hl.users)), el('span', {}, 'Accounts')),
        el('div', { class: 'tile' }, el('b', {}, String(hl.pcsOnline)), el('span', {}, 'Production PCs online')),
        el('div', { class: 'tile' }, el('b', {}, hl.streaming ? `${hl.streaming.live} live` : '–'), el('span', {}, hl.streaming && hl.streaming.on ? `${hl.streaming.watching} watching now` : 'Streaming off'))),
      el('p', { class: 'small', style: 'margin:12px 0 0' },
        'Email: ', yes(hl.mail), ' · Payments: ', hl.payments ? yes(hl.payments.on, hl.payments.sandbox ? 'Sandbox' : 'Live') : '–',
        ' · WhatsApp: ', hl.whatsapp ? yes(hl.whatsapp.on) : '–', ' · Push: ', hl.push ? yes(hl.push.on) : '–'));
  }

  function companiesCard(list) {
    const tot = list.reduce((o, c) => ({ users: o.users + c.users, productions: o.productions + c.productions, viewers: o.viewers + c.viewers30 }), { users: 0, productions: 0, viewers: 0 });
    const filter = el('input', { type: 'search', placeholder: 'Filter companies', style: 'max-width:280px;margin:0', value: filterQ });
    const body = el('tbody');
    const paint = () => {
      const q = filter.value.trim().toLowerCase();
      body.replaceChildren(...list.filter((c) => !q || c.name.toLowerCase().includes(q)).map((c) => el('tr', {},
        el('td', {}, el('div', { class: 'co' }, c.logo ? el('img', { class: 'logo', src: c.logo, alt: '', loading: 'lazy' }) : el('span', { class: 'logo ph' }, c.name.slice(0, 1).toUpperCase()), el('div', {}, el('b', {}, c.name), el('div', {}, Object.entries(c.roles).map(([r, n]) => el('span', { class: 'pill' }, `${n} ${r}`)))))),
        el('td', { class: 'n' }, String(c.users)),
        el('td', {}, c.admins.length ? c.admins.map((a) => el('div', { class: 'small' }, a.hidden ? el('span', { class: 'dim' }, 'Admin (has not accepted the terms yet)') : [a.name || '(no name)', ' · ', el('a', { href: 'mailto:' + a.email }, a.email), a.marketing ? '' : el('span', { class: 'dim' }, ' · no marketing')])) : el('span', { class: 'dim small' }, 'No Admin')),
        el('td', { class: 'n' }, `${c.productions}`, el('div', { class: 'dim small' }, `${c.productions30} in 30 days`)),
        el('td', { class: 'n' }, String(c.matches)),
        el('td', { class: 'n' }, String(c.bookings)),
        el('td', { class: 'n' }, `${c.clients} / ${c.invoices}`),
        el('td', { class: 'n' }, String(c.viewers30), el('div', { class: 'dim small' }, `${c.watchHours30} h watched`)))));
    };
    filter.addEventListener('input', () => { filterQ = filter.value; paint(); }); paint();
    return el('div', { class: 'card' },
      el('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:10px' }, el('h2', { style: 'margin:0' }, `Production companies (${list.length})`), filter,
        el('a', { class: 'btn ghost', href: '/api/super/contacts.csv' }, 'Admin emails (CSV)')),
      el('p', { class: 'small dim', style: 'margin-top:0' }, `${tot.users} users · ${tot.productions} productions · ${tot.viewers} viewers in the last 30 days. Only Admins who accepted the terms are named; nobody else is.`),
      el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Company'), el('th', { class: 'n' }, 'Users'), el('th', {}, 'Admins'), el('th', { class: 'n' }, 'Productions'), el('th', { class: 'n' }, 'Matches'), el('th', { class: 'n' }, 'Bookings'), el('th', { class: 'n' }, 'Clients / docs'), el('th', { class: 'n' }, 'Viewers 30d'))), body)));
  }

  // the NAS: space, the RAID 1 mirror (both disks working?), and what takes the room
  // the NAS as a map of RFP slants (as on Live): used space in a shade per folder, free space dark, files lighting up
  // while they are written (cyan) and read (yellow) – the lights come from /api/super/live every 2 seconds
  function nasMap(n) {
    const CS = window.RFPCS;
    if (!CS || !n.total) return null;
    const TB = n.total >= 1e12, f = (x) => (TB ? (x / 1e12).toFixed(1) : (x / 1e9).toFixed(0));
    const box = el('div', { class: 'cs-mapbox', style: 'height:clamp(220px, 42vh, 460px)' });
    const map = CS.hexMap(box);
    const known = (n.folders || []).reduce((a, x) => a + x.bytes, 0);
    const segs = (n.folders || []).map((x) => ({ key: x.name, name: x.name, size: x.bytes }));
    map.set({ total: n.total, used: n.used, segments: segs, hot: [] });
    const legend = el('div', { class: 'cs-legend', style: 'margin-top:8px' }, (n.folders || []).slice(0, 10).map((x, i) => el('span', {}, el('i', { style: 'background:' + CS.colors.used[i % CS.colors.used.length] }), `${x.name} ${CS.bytes(x.bytes)}`)),
      n.used > known * 1.02 && known ? el('span', {}, el('i', { style: 'background:#0d7a43' }), 'Other ' + CS.bytes(n.used - known)) : null,
      el('span', {}, el('i', { style: 'background:#232323;outline:1px solid #333' }), 'Free ' + CS.bytes(n.free)),
      el('span', {}, el('i', { style: 'background:' + CS.colors.in }), 'Writing'), el('span', {}, el('i', { style: 'background:' + CS.colors.out }), 'Reading'));
    const card = el('div', { class: 'card' }, el('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-end;margin-bottom:10px' },
      el('div', { class: 'cs-big' }, el('b', {}, f(n.used)), el('i', {}, '/'), f(n.total), el('sup', {}, TB ? 'TB' : 'GB')), el('span', { class: 'small dim' }, n.path + (n.device ? ' · ' + n.device : ''))), box, legend);
    const poll = async () => {
      if (!card.isConnected) { if (card.dataset.seen) return; setTimeout(poll, 500); return; }
      card.dataset.seen = '1';
      if (document.visibilityState === 'visible') { try { const d = await api('GET', '/api/super/live'); map.set({ total: n.total, used: n.used, segments: segs, hot: d.hot }); } catch (e) { /* next time */ } }
      setTimeout(poll, 2000);
    };
    poll();
    return card;
  }
  // the NAS mirror not mounted (1.21.0): a red card on every tab, with the fix one press away
  function nasAlert(st, reload) {
    if (!st || !st.problem) return null;
    const g = st.guard || {}, msg = el('div', { class: 'small' });
    const run = (url, body, label) => el('button', { onclick: async (e) => { e.target.disabled = true; msg.textContent = label + '…'; try { await api('POST', url, body || {}); msg.textContent = 'Done.'; reload(); } catch (x) { msg.textContent = x.message; e.target.disabled = false; } } }, label);
    const files = /written into/.test(g.lastResult || '');
    return el('div', { class: 'card bad nasalert' }, el('h2', {}, '⚠ The NAS is not mounted'),
      el('p', {}, `${st.dir} is a bare folder on the system disk right now: the mirror (RAID 1) is not attached to it, so File Sharing, recordings and the \\\\NAS share cannot use it. New shared files are refused until it is back. The server tries to mount it every 5 minutes and emails the superusers.`),
      g.since ? el('p', { class: 'small dim' }, `Missing since ${new Date(g.since).toLocaleString('en-GB')}` + (g.tries ? ` · ${g.tries} tr${g.tries === 1 ? 'y' : 'ies'}, last: ${g.lastResult || '–'}` : '')) : null,
      el('div', { class: 'row' }, run('/api/super/nas/mount', {}, 'Mount the NAS now'), files ? run('/api/super/nas/mount', { force: true }, 'Mount anyway (the files written meanwhile stay hidden under it)') : null, run('/api/super/nas/harden', {}, 'Make it mount on every start')),
      msg);
  }
  function nasCards(n) {
    if (!n.exists) return el('div', { class: 'card' }, el('p', {}, `No NAS folder at ${n.path}. Set NAS_DIR on the server if it is somewhere else.`));
    const usedPct = n.total ? Math.round((n.used / n.total) * 100) : 0;
    const r = n.raid;
    const bar = el('div', { class: 'meter' }, el('span', { style: `width:${usedPct}%;background:${usedPct > 90 ? 'var(--bad)' : usedPct > 80 ? 'var(--warn)' : 'var(--acc)'}` }));
    const max = Math.max(1, ...(n.folders || []).map((f) => f.bytes));
    return [nasAlert(n.problem ? { dir: n.path, problem: n.problem, guard: n.guard } : null, () => load()),
      !n.problem && n.expected ? el('div', { class: 'card' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('span', { class: 'small dim' }, `Mounted from ${n.device || 'its disk'}${n.guard && n.guard.fixedAt ? ' · mounted again by the server ' + new Date(n.guard.fixedAt).toLocaleString('en-GB') : ''}. If it ever goes missing (after a restart), the server mounts it again by itself.`),
        el('button', { class: 'ghost', onclick: async (e) => { e.target.disabled = true; try { const r = await api('POST', '/api/super/nas/harden'); e.target.textContent = r.result || 'Done'; } catch (x) { e.target.textContent = x.message; } } }, 'Check it mounts on every start'))) : null,
      nasMap(n),
      el('div', { class: 'card' }, el('h2', {}, 'Space'),
        el('div', { class: 'tiles' },
          el('div', { class: 'tile' }, el('b', { class: usedPct > 90 ? 'bad' : usedPct > 80 ? 'warn' : '' }, bytes(n.free || 0)), el('span', {}, `free of ${bytes(n.total || 0)}`)),
          el('div', { class: 'tile' }, el('b', {}, usedPct + '%'), el('span', {}, `used (${bytes(n.used || 0)})`)),
          el('div', { class: 'tile' }, el('b', { style: 'font-size:15px;word-break:break-all' }, n.path), el('span', {}, [n.device, n.fs].filter(Boolean).join(' · ') || 'folder')),
          n.share ? el('div', { class: 'tile' }, el('b', {}, '\\\\' + n.share), el('span', {}, 'Shared on the network (Samba)')) : null),
        bar),
      el('div', { class: 'card' }, el('h2', {}, 'Mirror (RAID)'),
        r ? [el('div', { class: 'tiles' },
          el('div', { class: 'tile' }, el('b', { class: r.healthy ? 'ok' : 'bad' }, r.healthy ? 'Healthy' : 'Degraded'), el('span', {}, `${r.device} · ${r.level} · ${r.state}`)),
          el('div', { class: 'tile' }, el('b', { class: r.working < r.wanted ? 'bad' : '' }, `${r.working} of ${r.wanted}`), el('span', {}, 'disks working')),
          r.progress ? el('div', { class: 'tile' }, el('b', { class: 'warn' }, r.progress.percent + '%'), el('span', {}, `${r.progress.kind}${r.progress.finish ? ' · ' + r.progress.finish + ' left' : ''}`)) : null),
          el('p', { class: 'small', style: 'margin:12px 0 0' }, r.disks.map((d) => el('span', { class: 'pill', style: d.failed ? 'color:var(--bad)' : '' }, `${d.name}${d.failed ? ' failed' : d.spare ? ' spare' : ' ok'}`))),
          r.healthy ? null : el('p', { class: 'bad small' }, 'One disk is missing or failed: the files are still there on the other disk, but there is no copy. Replace the disk soon.')]
          : el('p', { class: 'dim small' }, 'No RAID mirror found for this folder (or /proc/mdstat is not readable).')),
      el('div', { class: 'card' }, el('h2', {}, 'What takes the room'),
        (n.folders || []).length ? el('table', {}, el('tbody', {}, n.folders.map((f) => el('tr', {}, el('td', {}, f.name), el('td', { style: 'width:45%' }, el('div', { class: 'meter thin' }, el('span', { style: `width:${Math.max(1, Math.round(f.bytes / max * 100))}%;background:var(--acc)` }))), el('td', { class: 'n' }, bytes(f.bytes))))))
          : el('p', { class: 'dim small' }, n.measuring ? 'Measuring the folders… (this page refreshes by itself)' : 'Nothing measured yet.'),
        n.measuredAt ? el('p', { class: 'dim small', style: 'margin:8px 0 0' }, `Measured ${new Date(n.measuredAt).toLocaleString('en-GB')} (every 15 minutes at most).`) : null),
    ];
  }

  // ---- NAS users (Samba): the same login on the house network and over Tailscale
  // access: the whole NAS (read and write / read only), only chosen folders (each read, or read and write), or nothing
  const MODE_OPTS = [['full', 'Whole NAS: read and write'], ['read', 'Whole NAS: read only'], ['folders', 'Only folders I choose'], ['none', 'No access']];
  let openAccess = '';
  const drafts = {};
  function accessText(x) {
    const a = x.access || { mode: 'full' };
    if (a.mode === 'full') return 'Whole NAS · read and write';
    if (a.mode === 'read') return 'Whole NAS · read only';
    if (a.mode === 'none') return el('span', { class: 'dim' }, 'No access');
    const f = Object.entries(a.folders || {});
    if (!f.length) return el('span', { class: 'warn' }, 'No folders chosen yet');
    return f.map(([rel, lv], i) => [i ? ', ' : '', el('b', {}, rel), lv === 'write' ? '' : ' (read)']);
  }
  function accessEditor(x, u, act) {
    const d = drafts[x.name] || (drafts[x.name] = { mode: (x.access || {}).mode || 'full', folders: { ...((x.access || {}).folders || {}) } });
    const all = [...new Set([...(u.folders || []), ...Object.keys(d.folders)])].sort((a, b) => a.localeCompare(b));
    const box = el('div', { class: 'access' });
    const paint = () => {
      const list = d.mode === 'folders' ? el('div', { class: 'acc-folders' },
        all.length ? all.map((rel) => el('div', { class: 'acc-row' + (rel.includes('/') ? ' sub' : '') },
          el('span', {}, rel.includes('/') ? '↳ ' + rel.split('/').pop() : rel),
          el('select', { class: 'sel', onchange: (e) => { if (e.target.value) d.folders[rel] = e.target.value; else delete d.folders[rel]; } },
            [['', 'No access'], ['read', 'Read only'], ['write', 'Read and write']].map(([v, l]) => el('option', { value: v, selected: (d.folders[rel] || '') === v ? '' : null }, l))))) : el('p', { class: 'dim small' }, 'No folders on the NAS yet (make them under Files).'),
        el('p', { class: 'dim small', style: 'margin:8px 0 0' }, 'Each chosen folder is its own share: they open \\\\server\\FolderName and only see the folders they may use. A folder deeper than two levels: make it under Files first.')) : null;
      box.replaceChildren(
        el('div', { class: 'row' }, el('b', {}, `Access for ${x.name}`),
          el('select', { class: 'sel', onchange: (e) => { d.mode = e.target.value; paint(); } }, MODE_OPTS.map(([v, l]) => el('option', { value: v, selected: v === d.mode ? '' : null }, l)))),
        list,
        el('div', { class: 'row', style: 'margin-top:10px' },
          el('button', { onclick: () => act('access', { name: x.name, access: { mode: d.mode, folders: d.mode === 'folders' ? d.folders : {} } }, `Access saved for ${x.name}`).then(() => { openAccess = ''; load(true); }).catch(() => {}) }, 'Save access'),
          el('button', { class: 'ghost', onclick: () => { delete drafts[x.name]; openAccess = ''; load(true); } }, 'Cancel')));
    };
    paint();
    return box;
  }

  function usersCard(u) {
    const box = el('div', { class: 'card' }, el('h2', {}, 'NAS users'));
    if (!u.ready) {
      box.append(el('p', { class: 'small' }, 'User management needs a small helper on the server. Run this once on rfp-server, then refresh:'),
        el('pre', { class: 'code' }, 'curl -fsSL https://raw.githubusercontent.com/regemarkfp/rfp-manager/main/tools/server/github-update.sh | sudo bash -s -- --install --force'),
        u.info && u.info.error ? el('p', { class: 'dim small' }, u.info.error) : '');
      return box;
    }
    const i = u.info, msg = el('div', { class: 'msg small' });
    const act = async (action, body, done) => { msg.className = 'msg small'; msg.textContent = 'Working…'; try { await api('POST', '/api/super/nas/users/' + action, body); msg.className = 'msg small ok'; msg.textContent = done; delete drafts[body.name]; load(true); } catch (e) { msg.className = 'msg small bad'; msg.textContent = e.message; throw e; } };
    const ask = (q) => { const v = prompt(q); return v === null ? null : v; };
    const nu = { name: '', password: '', mode: 'folders' };
    box.append(
      el('p', { class: 'small dim', style: 'margin-top:0' }, 'Connect from Windows File Explorer (\\\\name\\NAS), a Mac (smb://name/NAS) or a phone file app. The same user name and password work at home and over Tailscale.'),
      el('div', { class: 'tiles' },
        el('div', { class: 'tile' }, el('b', { style: 'font-size:15px' }, `\\\\${i.host}\\NAS`), el('span', {}, 'At home (house network)')),
        i.tailscale ? el('div', { class: 'tile' }, el('b', { style: 'font-size:15px;word-break:break-all' }, `\\\\${i.tailscale}\\NAS`), el('span', {}, 'Over Tailscale')) : null,
        i.tailscaleIp ? el('div', { class: 'tile' }, el('b', { style: 'font-size:15px' }, `\\\\${i.tailscaleIp}\\NAS`), el('span', {}, 'Over Tailscale (IP)')) : null),
      el('table', { style: 'margin-top:12px' }, el('tbody', {}, u.users.length ? u.users.map((x) => [el('tr', {},
        el('td', {}, el('b', {}, x.name), x.madeHere ? null : el('span', { class: 'dim small' }, ' · also a login on the server')),
        el('td', {}, el('span', { class: x.enabled ? 'ok' : 'bad' }, x.enabled ? 'Active' : 'Switched off')),
        el('td', { class: 'small' }, accessText(x)),
        el('td', { class: 'n' },
          el('button', { class: 'ghost sm' + (openAccess === x.name ? ' on' : ''), onclick: () => { openAccess = openAccess === x.name ? '' : x.name; load(true); } }, 'Access'), ' ',
          el('button', { class: 'ghost sm', onclick: () => { const pw = ask(`New password for ${x.name} (8+ characters)`); if (pw) act('passwd', { name: x.name, password: pw }, `Password changed for ${x.name}`); } }, 'Password'), ' ',
          el('button', { class: 'ghost sm', onclick: () => act(x.enabled ? 'disable' : 'enable', { name: x.name }, `${x.name} ${x.enabled ? 'switched off' : 'switched on'}`) }, x.enabled ? 'Switch off' : 'Switch on'), ' ',
          el('button', { class: 'ghost sm', onclick: () => { if (confirm(`Take ${x.name} off the NAS?${x.madeHere ? '' : ' Their login on the server itself stays.'}`)) act('remove', { name: x.name }, `${x.name} removed`); } }, 'Remove'))),
        openAccess === x.name ? el('tr', {}, el('td', { colspan: '4' }, accessEditor(x, u, act))) : null]) : el('tr', {}, el('td', { class: 'dim' }, 'No NAS users yet.')))),
      el('div', { class: 'row', style: 'margin-top:12px' },
        el('input', { placeholder: 'user name (e.g. ruan)', autocomplete: 'off', style: 'max-width:220px;margin:0', oninput: (e) => { nu.name = e.target.value; } }),
        el('input', { type: 'password', placeholder: 'password (8+ characters)', autocomplete: 'new-password', style: 'max-width:240px;margin:0', oninput: (e) => { nu.password = e.target.value; } }),
        el('select', { class: 'sel', onchange: (e) => { nu.mode = e.target.value; } }, MODE_OPTS.map(([v, l]) => el('option', { value: v, selected: v === nu.mode ? '' : null }, l))),
        el('button', { onclick: () => act('add', { name: nu.name, password: nu.password, access: { mode: nu.mode, folders: {} } }, nu.mode === 'folders' ? `${nu.name} added: choose their folders under Access` : `${nu.name} can now open the NAS`).then(() => { if (nu.mode === 'folders') { openAccess = nu.name.trim().toLowerCase(); load(true); } }).catch(() => {}) }, 'Add user')),
      u.managed ? '' : el('p', { class: 'dim small' }, 'Until you change someone\'s access, every NAS user can open the whole NAS (as it was set up).'),
      msg);
    return box;
  }

  // ---- the file browser: the NAS folder, open, download, upload (drag and drop too), new folder, rename, delete
  let filesPath = '', uploading = 0;
  const enc = encodeURIComponent;
  const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const PREVIEW = /\.(jpe?g|png|gif|webp|pdf|mp4|webm|mov|mp3|wav|m4a|txt|csv|json)$/i;
  function sendFile(file, dir, bar) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('POST', `/api/super/files/upload?path=${enc(dir)}&name=${enc(file.name)}`);
      x.setRequestHeader('x-rfp', '1');
      x.upload.onprogress = (e) => { if (e.lengthComputable) bar(e.loaded / e.total); };
      x.onload = () => { if (x.status < 300) resolve(); else { let m = 'Upload failed'; try { m = JSON.parse(x.responseText).error || m; } catch (e) { /* not JSON */ } reject(new Error(m)); } };
      x.onerror = () => reject(new Error('Upload failed (connection)'));
      x.send(file);
    });
  }
  async function filesCard() {
    const r = await api('GET', '/api/super/files?path=' + enc(filesPath));
    const box = el('div', { class: 'card drop' });
    const msg = el('div', { class: 'msg small' });
    const go = (p) => { filesPath = p; history.replaceState(null, '', '#files' + (p ? '/' + p : '')); load(); };
    const post = async (url, body, ok) => { try { await api('POST', url, body); if (ok) { msg.className = 'msg small ok'; msg.textContent = ok; } load(true); } catch (e) { msg.className = 'msg small bad'; msg.textContent = e.message; } };
    const parts = r.path ? r.path.split('/') : [];
    const crumbs = el('div', { class: 'crumbs' }, el('a', { href: '#', onclick: (e) => { e.preventDefault(); go(''); } }, 'NAS'), parts.map((p, i) => [' / ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); go(parts.slice(0, i + 1).join('/')); } }, p)]));
    const progress = el('div', { class: 'small' });
    const file = el('input', { type: 'file', multiple: '', style: 'display:none', onchange: () => { upload([...file.files]); file.value = ''; } });
    async function upload(list) {
      if (!list.length) return;
      uploading++;
      const dir = r.path;
      for (const f of list) {
        const meter = el('span', { style: 'width:0%;background:var(--acc)' });
        const row = el('div', { class: 'up' }, el('span', {}, f.name), el('div', { class: 'meter thin', style: 'flex:1' }, meter));
        progress.append(row);
        try { await sendFile(f, dir, (x) => { meter.style.width = Math.round(x * 100) + '%'; }); row.firstChild.textContent = '✓ ' + f.name; }
        catch (e) { row.firstChild.textContent = '✗ ' + f.name + ': ' + e.message; row.firstChild.className = 'bad'; }
      }
      uploading--;
      if (!uploading) setTimeout(() => load(true), 600);
    }
    box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('over'); });
    box.addEventListener('dragleave', () => box.classList.remove('over'));
    box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('over'); upload([...(e.dataTransfer.files || [])]); });
    const href = (it, inline) => `/api/super/files/get?path=${enc((r.path ? r.path + '/' : '') + it.name)}${inline ? '&inline=1' : ''}`;
    const rel = (it) => (r.path ? r.path + '/' : '') + it.name;
    box.append(
      el('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:10px' }, crumbs,
        el('div', { class: 'row' }, el('button', { onclick: () => file.click() }, 'Upload'), el('button', { class: 'ghost', onclick: () => { const n = prompt('Name of the new folder'); if (n) post('/api/super/files/mkdir', { path: r.path, name: n }, 'Folder made'); } }, 'New folder'), file)),
      el('p', { class: 'dim small', style: 'margin-top:0' }, 'Drop files here to upload them to this folder. Over Cloudflare a single file can be up to 100 MB; at home or over Tailscale use the NAS share for bigger files.'),
      progress, msg,
      el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Name'), el('th', { class: 'n' }, 'Size'), el('th', {}, 'Changed'), el('th', {}))),
        el('tbody', {}, r.path ? el('tr', {}, el('td', { colspan: '4' }, el('a', { href: '#', onclick: (e) => { e.preventDefault(); go(parts.slice(0, -1).join('/')); } }, '↑ Up'))) : null,
          r.items.length ? r.items.map((it) => el('tr', {},
            el('td', {}, it.dir ? el('a', { href: '#', onclick: (e) => { e.preventDefault(); go(rel(it)); } }, '📁 ' + it.name) : el('a', { href: href(it, PREVIEW.test(it.name)), target: '_blank', rel: 'noopener' }, it.name)),
            el('td', { class: 'n' }, it.dir ? '' : bytes(it.size)), el('td', { class: 'small dim' }, when(it.mtime)),
            el('td', { class: 'n' }, it.dir ? null : el('a', { class: 'btn ghost sm', href: href(it, false) }, 'Download'), ' ',
              el('button', { class: 'ghost sm', onclick: () => { const n = prompt('New name', it.name); if (n && n !== it.name) post('/api/super/files/rename', { path: rel(it), to: n }, 'Renamed'); } }, 'Rename'), ' ',
              el('button', { class: 'ghost sm', onclick: () => { if (confirm(it.dir ? `Delete the folder "${it.name}" and everything in it? This cannot be undone.` : `Delete "${it.name}"? This cannot be undone.`)) post('/api/super/files/delete', { path: rel(it) }, 'Deleted'); } }, 'Delete')))) : el('tr', {}, el('td', { colspan: '4', class: 'dim' }, 'This folder is empty.'))))));
    return box;
  }

  // ---- Updates: this server from GitHub – check, install now, at a set time, or on a schedule
  const at2 = (t) => (t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
  const DAYN = { daily: 'Every day', weekdays: 'Weekdays (Mon–Fri)', mon: 'Mondays', tue: 'Tuesdays', wed: 'Wednesdays', thu: 'Thursdays', fri: 'Fridays', sat: 'Saturdays', sun: 'Sundays' };
  function updatesCards(u, reload) {
    const sv = u.server || {};
    const act = (label, fn, cls) => el('button', { class: cls || '', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (err) { alert(err.message); } b.disabled = false; reload(); } }, label);
    const sel = (opts, value, attrs = {}) => el('select', { class: 'sel', ...attrs }, opts.map(([v, t]) => el('option', { value: v, selected: v === value ? '' : null }, t)));
    // 1. this version and GitHub's
    const state = u.error ? el('b', { class: 'bad' }, 'Could not check') : !u.latest ? el('b', { class: 'dim' }, 'Not checked yet') : u.newer ? el('b', { class: 'warn' }, `${u.latest} is available`) : el('b', { class: 'ok' }, 'Up to date');
    const status = el('div', { class: 'card' }, el('h2', {}, 'Version'),
      el('div', { class: 'tiles' },
        el('div', { class: 'tile' }, el('b', {}, u.version), el('span', {}, 'Running now')),
        el('div', { class: 'tile' }, el('b', {}, u.latest || '–'), el('span', {}, 'On GitHub (' + u.repo + ')')),
        el('div', { class: 'tile' }, state, el('span', {}, 'Checked ' + (u.checkedAt ? at2(u.checkedAt) : 'never'))),
        sv.ready ? el('div', { class: 'tile' }, el('b', { class: sv.running ? 'warn' : sv.result === 'success' || !sv.result ? '' : 'bad' }, sv.running ? 'Updating…' : sv.result === 'success' ? 'OK' : sv.result || '–'), el('span', {}, 'Last run ' + at2(sv.lastEnd || sv.lastStart))) : null),
      u.error ? el('p', { class: 'bad small' }, u.error) : null,
      el('div', { class: 'row', style: 'margin-top:14px' },
        act('Check for updates', () => api('POST', '/api/super/updates/check'), 'ghost'),
        sv.ready ? act(u.newer ? `Install ${u.latest} now` : 'Install now', async () => {
          if (!confirm(`Install ${u.newer ? u.latest : 'the newest version'} now? The website restarts (about a minute); live streams keep running in MediaMTX. If the new version does not start, the old one is put back.`)) throw new Error('Not started');
          await api('POST', '/api/super/updates/install', {}); setTimeout(reload, 4000);
        }) : null,
        sv.ready && !u.newer ? act('Reinstall', async () => { if (!confirm('Download and install the same version again?')) throw new Error('Not started'); await api('POST', '/api/super/updates/install', { force: true }); }, 'ghost') : null,
        sv.running ? el('span', { class: 'warn small' }, 'An update is running: the page may be away for a minute.') : null),
      !sv.ready ? el('p', { class: 'small warn' }, sv.error ? `Installing from here is not set up yet (${sv.error}).` : 'Installing from here is not set up yet.', ' Run once on the server: ', el('code', {}, 'sudo rfp-autoupdate'), '.') : null);
    // 2. what is new
    const notes = u.newer && u.notes.length ? el('div', { class: 'card' }, el('h2', {}, `What is new (${u.notes.length} version${u.notes.length > 1 ? 's' : ''})`),
      u.notes.map((n) => el('div', { style: 'margin-bottom:12px' }, el('b', {}, n.version), el('ul', { class: 'small', style: 'margin:6px 0 0;padding-left:20px' },
        n.text.split('\n').filter((l) => /^- /.test(l)).map((l) => el('li', {}, l.slice(2).replace(/\*\*/g, '').replace(/`/g, '')))))) ) : null;
    // 3. install later / on a schedule (the server's timer)
    const oDate = el('input', { type: 'date', style: 'width:auto;margin:0', value: new Date(Date.now() + 864e5).toISOString().slice(0, 10) }), oTime = el('input', { type: 'time', style: 'width:auto;margin:0', value: '02:00' });
    const sDays = sel(Object.entries(DAYN), sv.days || 'daily'), sTime = el('input', { type: 'time', style: 'width:auto;margin:0', value: sv.time || '04:30' });
    const plan = sv.ready ? el('div', { class: 'card' }, el('h2', {}, 'Install later'),
      el('p', { class: 'small dim', style: 'margin-top:0' }, 'Times are the server\'s clock. Each run installs only when GitHub has a newer version.'),
      el('div', { class: 'row' }, el('b', { style: 'min-width:150px' }, 'Once'), oDate, oTime, act(sv.once ? 'Move it' : 'Plan it', () => api('POST', '/api/super/updates/once', { date: oDate.value, time: oTime.value })),
        sv.once ? [el('span', { class: 'ok small' }, 'Planned for ' + at2(sv.once)), act('Cancel', () => api('POST', '/api/super/updates/cancel'), 'ghost sm')] : null),
      el('div', { class: 'row', style: 'margin-top:12px' }, el('b', { style: 'min-width:150px' }, 'Automatically'), sDays, sTime,
        act(sv.auto ? 'Save' : 'Turn on', () => api('POST', '/api/super/updates/schedule', { days: sDays.value, time: sTime.value })),
        sv.auto ? act('Turn off', () => api('POST', '/api/super/updates/schedule', { off: true }), 'ghost') : null,
        el('span', { class: 'small ' + (sv.auto ? 'ok' : 'dim') }, sv.auto ? `${DAYN[sv.days] || sv.calendar} at ${sv.time} · next ${at2(sv.next)}` : 'Off: updates only when you install them'))) : null;
    // 4. checking (here): how often, and the email
    const st = u.settings;
    const check = el('div', { class: 'card' }, el('h2', {}, 'Checking for updates'),
      el('div', { class: 'row' }, el('b', { style: 'min-width:150px' }, 'Check GitHub'),
        sel([['hourly', 'Every hour'], ['6h', 'Every 6 hours'], ['daily', 'Once a day'], ['off', 'Never (only with the button)']], st.check, { onchange: async (e) => { await api('PUT', '/api/super/updates/settings', { check: e.target.value }).catch((err) => alert(err.message)); reload(); } }),
        el('label', { class: 'small', style: 'display:flex;gap:6px;align-items:center;cursor:pointer' }, el('input', { type: 'checkbox', style: 'width:auto;margin:0', checked: st.email ? '' : null, onchange: async (e) => { await api('PUT', '/api/super/updates/settings', { email: e.target.checked }).catch((err) => alert(err.message)); } }), 'Email the superusers when a new version is out')));
    // 5. the updater's own log
    const logBox = el('pre', { class: 'code', style: 'max-height:360px;overflow:auto;display:none' });
    const logCard = sv.ready ? el('div', { class: 'card' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('h2', { style: 'margin:0' }, 'Update log'),
      el('button', { class: 'ghost sm', onclick: async () => { const r = await api('GET', '/api/super/updates/log').catch((e) => ({ log: e.message })); logBox.textContent = r.log || r.error || 'Nothing yet.'; logBox.style.display = ''; logBox.classList.add('open'); logBox.scrollTop = logBox.scrollHeight; } }, 'Show')), logBox) : null;
    return [status, notes, plan, check, logCard];
  }

  // ---- channels: every channel with its numbers; click one for its days, streams and subscribers
  let chDays = 30, chOpen = '', chQ = '';
  try { chDays = Number(localStorage.getItem('su-ch-days')) || 30; } catch (e) { /* private window */ }
  const whenD = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const dayText = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  function channelsCards(r, reload) {
    const t = r.totals;
    const tiles = el('div', { class: 'tiles' }, [[t.channels, 'channels'], [t.subscribers, 'subscriptions'], [t.people, 'people subscribed'], [t.live ? `${t.live} live` : '–', t.live ? `${t.watchingNow} watching now` : 'nothing live now'],
      [t.viewers, `viewers, last ${r.days} days`], [t.watchHours + ' h', `watched, last ${r.days} days`]].map(([v, l]) => el('div', { class: 'tile' }, el('b', {}, String(v)), el('span', {}, l))));
    const period = el('select', { class: 'sel', onchange: (e) => { chDays = Number(e.target.value); try { localStorage.setItem('su-ch-days', String(chDays)); } catch (x) { /* private */ } reload(); } },
      [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']].map(([v, l]) => el('option', { value: v, selected: v === r.days ? '' : null }, l)));
    const filter = el('input', { type: 'search', placeholder: 'Filter channels', style: 'max-width:240px;margin:0', value: chQ });
    const body = el('tbody');
    const detail = el('div');
    const paint = () => {
      const q = filter.value.trim().toLowerCase();
      body.replaceChildren(...r.list.filter((c) => !q || [c.name, c.company, c.category, c.owner].join(' ').toLowerCase().includes(q)).map((c) => el('tr', { style: 'cursor:pointer' + (c.id === chOpen ? ';background:#00ff8214' : ''), onclick: () => { chOpen = chOpen === c.id ? '' : c.id; paint(); openDetail(); } },
        el('td', {}, el('div', { class: 'co' }, c.logo ? el('img', { class: 'logo', src: c.logo, alt: '', loading: 'lazy', style: 'border-radius:50%' }) : el('span', { class: 'logo ph', style: `border-radius:50%;${c.color ? 'background:' + c.color : ''}` }, c.name.slice(0, 1).toUpperCase()),
          el('div', {}, el('b', {}, c.name), el('div', { class: 'small dim' }, [c.company, c.category, c.owner !== 'Production company' ? c.owner : ''].filter(Boolean).join(' · ')),
            el('div', {}, c.access !== 'Public' ? el('span', { class: 'pill' }, c.access) : null, c.disabled ? el('span', { class: 'pill bad' }, 'Switched off') : null, c.slug ? el('a', { class: 'small', href: '/c/' + c.slug, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, '/c/' + c.slug + ' ↗') : null)))),
        el('td', { class: 'n' }, el('b', {}, String(c.subscribers)), c.newSubscribers ? el('div', { class: 'small ok' }, `+${c.newSubscribers} new`) : null),
        el('td', { class: 'n' }, c.live ? [el('span', { class: 'bad' }, '● LIVE'), el('div', { class: 'small dim' }, `${c.watchingNow} watching`)] : el('span', { class: 'dim' }, '–')),
        el('td', { class: 'n' }, String(c.streams), el('div', { class: 'small dim' }, c.nextStream ? 'next ' + dayText(c.nextStream) : c.lastStream ? 'last ' + dayText(c.lastStream) : '')),
        el('td', { class: 'n' }, String(c.viewers)), el('td', { class: 'n' }, c.watchHours + ' h'), el('td', { class: 'n' }, String(c.peak)),
        el('td', { class: 'n' }, String(c.vods), el('div', { class: 'small dim' }, `${c.vodPlays} plays`)))));
    };
    async function openDetail() {
      if (!chOpen) { detail.replaceChildren(); return; }
      detail.replaceChildren(el('div', { class: 'card dim' }, 'Loading…'));
      let d; try { d = await api('GET', `/api/super/channels/${encodeURIComponent(chOpen)}?days=${r.days}`); } catch (e) { detail.replaceChildren(el('div', { class: 'card bad' }, e.message)); return; }
      const max = Math.max(1, ...d.perDay.map((x) => x.viewers));
      const chart = el('div', { style: 'display:flex;align-items:flex-end;gap:2px;height:120px;margin:6px 0 4px' }, d.perDay.map((x) => el('div', { title: `${dayText(x.day)}: ${x.viewers} viewers, ${Math.round(x.seconds / 360) / 10} h`, style: `flex:1;min-width:2px;background:${x.viewers ? 'var(--acc)' : '#2a2a2a'};height:${Math.max(2, Math.round((x.viewers / max) * 120))}px` })));
      detail.replaceChildren(el('div', { class: 'card' },
        el('div', { class: 'row', style: 'justify-content:space-between' }, el('h2', { style: 'margin:0' }, d.name), el('button', { class: 'ghost sm', onclick: () => { chOpen = ''; paint(); openDetail(); } }, 'Close')),
        el('h3', {}, `Viewers per day, last ${d.days} days`), chart, el('div', { class: 'row small dim', style: 'justify-content:space-between' }, el('span', {}, dayText(d.perDay[0].day)), el('span', {}, dayText(d.perDay[d.perDay.length - 1].day))),
        el('h3', {}, `Subscribers (${d.subscribers.length})`),
        d.subscribers.length ? [el('div', { class: 'scroll', style: 'max-height:360px;overflow-y:auto' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Name'), el('th', {}, 'Email'), el('th', { class: 'n' }, 'Subscribed'))),
          el('tbody', {}, d.subscribers.map((x) => el('tr', {}, el('td', {}, x.name || el('span', { class: 'dim' }, '(no name)')), el('td', {}, el('a', { href: 'mailto:' + x.email }, x.email)), el('td', { class: 'n small dim' }, x.since ? whenD(x.since) : 'before 1.8.0')))))),
          el('p', {}, el('a', { class: 'btn ghost sm', href: `/api/super/channels/${encodeURIComponent(d.id)}/subscribers.csv` }, 'Subscribers (CSV)'))] : el('p', { class: 'dim' }, 'Nobody has subscribed yet.'),
        el('h3', {}, `Streams (${d.streams.length})`),
        d.streams.length ? el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', {}, 'Stream'), el('th', {}, 'Company'), el('th', { class: 'n' }, `Viewers (${d.days} d)`))),
          el('tbody', {}, d.streams.map((x) => el('tr', {}, el('td', { class: 'small' }, dayText(x.date)), el('td', {}, x.live ? el('span', { class: 'bad' }, '● ') : null, x.slug ? el('a', { href: '/watch/' + x.slug, target: '_blank', rel: 'noopener' }, x.title) : x.title), el('td', { class: 'small dim' }, x.company), el('td', { class: 'n' }, String(x.viewers))))))) : el('p', { class: 'dim' }, 'No streams on this channel yet.')));
    }
    filter.addEventListener('input', () => { chQ = filter.value; paint(); }); paint(); openDetail();
    return [el('div', { class: 'card' }, el('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:10px' }, el('h2', { style: 'margin:0' }, 'All channels'), el('div', { class: 'row' }, filter, period)), tiles),
      el('div', { class: 'card' }, el('p', { class: 'small dim', style: 'margin-top:0' }, `Viewers are different people watching each stream (counted per stream), from ${dayText(r.from)}. Click a channel for its days, streams and subscribers.`),
        r.list.length ? el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Channel'), el('th', { class: 'n' }, 'Subscribers'), el('th', { class: 'n' }, 'Now'), el('th', { class: 'n' }, 'Streams'), el('th', { class: 'n' }, 'Viewers'), el('th', { class: 'n' }, 'Watched'), el('th', { class: 'n' }, 'Peak'), el('th', { class: 'n' }, 'Videos'))), body))
          : el('p', { class: 'dim' }, 'No channels yet.')), detail];
  }

  // ---- Live (1.9.0): the NAS as a map of cells, who is connected and how fast, the network ports and the machine,
  // every 2 seconds while the page is open on this tab (after Blackmagic's Cloud Store screen)
  let liveT = null, liveScr = null;
  function liveScreen() {
    const CS = window.RFPCS;
    if (!CS) return el('div', { class: 'card bad' }, 'The live screen did not load (cloudstore.js).');
    const big = el('div', { class: 'cs-big' }), bigSub = el('div', { class: 'small dim' }), bar = el('div', { class: 'cs-bar' }, el('span'));
    const svc = el('div', { class: 'cs-kv' }), hwBox = el('div', { class: 'cs-kv' }), ppl = el('div', { class: 'cs-well' }), legend = el('div', { class: 'cs-legend' }), ports = el('div', { class: 'cs-ports' });
    const mapBox = el('div', { class: 'cs-mapbox' }), stamp = el('small', {});
    const map = CS.hexMap(mapBox);
    const portEls = new Map();
    const kv = (label, value, cls) => el('span', { class: cls || '' }, label, el('b', {}, value));
    const root = el('div', { class: 'cs-screen' },
      el('div', { class: 'cs-left' },
        el('div', { class: 'cs-panel' }, big, bigSub, bar),
        el('div', { class: 'cs-panel' }, el('h4', {}, 'Streaming & website'), svc),
        el('div', { class: 'cs-panel' }, el('h4', {}, 'Connected', el('span', { class: 'grow' }), el('small', {}, el('span', { class: 'cs-in' }, '▼ in'), ' ', el('span', { class: 'cs-out' }, '▲ out'), ' MB/s')), ppl),
        el('div', { class: 'cs-panel' }, el('h4', {}, 'Hardware', el('span', { class: 'grow' }), stamp), hwBox)),
      el('div', { class: 'cs-right' }, el('div', { class: 'cs-panel cs-mappanel' }, mapBox, legend), ports));
    const paint = (d) => {
      const st = d.storage || {};
      const TB = st.total >= 1e12;
      const f = (n) => (TB ? (n / 1e12).toFixed(1) : (n / 1e9).toFixed(0));
      big.replaceChildren(el('b', {}, f(st.used)), el('i', {}, '/'), f(st.total), el('sup', {}, TB ? 'TB' : 'GB'));
      bigSub.textContent = st.exists ? `NAS ${st.path} · ${CS.bytes(st.free)} free` + (st.device ? ' · ' + st.device : '') : 'No NAS folder (' + (st.path || '') + ')';
      bar.firstChild.style.width = (st.total ? Math.min(100, (100 * st.used) / st.total) : 0) + '%';
      const known = (st.folders || []).reduce((a, x) => a + x.bytes, 0);
      map.set({ total: st.total, used: st.used, segments: (st.folders || []).map((x) => ({ key: x.name, name: x.name, size: x.bytes })), hot: d.hot });
      legend.replaceChildren(...(st.folders || []).slice(0, 8).map((x, i) => el('span', {}, el('i', { style: 'background:' + CS.colors.used[i % CS.colors.used.length] }), `${x.name} ${CS.bytes(x.bytes)}`)),
        ...(st.used > known * 1.02 && known ? [el('span', {}, el('i', { style: 'background:#0d7a43' }), 'Other ' + CS.bytes(st.used - known))] : []),
        el('span', {}, el('i', { style: 'background:#232323;outline:1px solid #333' }), 'Free ' + CS.bytes(st.free)),
        el('span', {}, el('i', { style: 'background:' + CS.colors.in }), 'Writing'), el('span', {}, el('i', { style: 'background:' + CS.colors.out }), 'Reading'),
        ...(st.measuring ? [el('span', { class: 'dim' }, 'measuring folders…')] : []));
      svc.replaceChildren(kv('Live streams', String(d.streams.live), d.streams.live ? 'ok' : ''), kv('Watching', String(d.streams.watching)), kv('Version', d.version), kv('Running', dur(d.uptime)), kv('Database', d.db.ok ? d.db.ms + ' ms' : 'down', d.db.ok ? 'ok' : 'bad'));
      const ps = d.people || [];
      const tot = ps.reduce((a, x) => [a[0] + x.in, a[1] + x.out], [0, 0]);
      const sumHist = ps.length ? ps[0].hist.map((_, i) => ps.reduce((a, x) => [a[0] + (x.hist[i] || [0, 0])[0], a[1] + (x.hist[i] || [0, 0])[1]], [0, 0])) : [];
      ppl.replaceChildren(...(ps.length ? ps.map((x) => el('div', { class: 'cs-row' }, el('span', { class: 'ico' }, x.name && x.name.startsWith('Link:') ? '🔗' : x.name ? '👤' : '🖥'),
        el('div', { class: 'who' }, el('b', { title: x.name || x.ip }, x.name || x.ip || 'Someone'), el('small', {}, el('span', { class: 'tag' }, x.area || 'Web'), x.name ? x.ip : '')),
        el('span', { class: 'sp' }, el('span', { class: 'cs-in' }, CS.num(x.in)), ' ', el('span', { class: 'cs-out' }, CS.num(x.out))), CS.spark(x.hist)))
        : [el('div', { class: 'cs-empty' }, 'Nobody is sending or downloading right now.')]),
        el('div', { class: 'cs-row total' }, el('span', {}), el('div', { class: 'who' }, el('b', {}, 'Total'), el('small', {}, `${ps.length} connection${ps.length === 1 ? '' : 's'}`)), el('span', { class: 'sp' }, el('span', { class: 'cs-in' }, CS.num(tot[0])), ' ', el('span', { class: 'cs-out' }, CS.num(tot[1]))), CS.spark(sumHist)));
      const h = d.hardware || {};
      const raid = st.raid;
      hwBox.replaceChildren(kv('Processor', (h.cpu || 0) + '%', h.cpu > 85 ? 'warn' : ''), kv('Memory', h.mem ? Math.round(100 * (1 - h.mem.free / h.mem.total)) + '% of ' + CS.bytes(h.mem.total) : '–'),
        kv('Temperature', h.temp != null ? h.temp + '°C' : '–', h.temp > 80 ? 'bad' : h.temp > 70 ? 'warn' : ''), kv('Load', h.load ? h.load[0].toFixed(2) : '–'),
        raid ? kv('RAID ' + (raid.level || '').replace('raid', ''), raid.progress ? `${raid.progress.kind} ${raid.progress.percent}%` : raid.healthy ? `OK ${raid.working}/${raid.wanted} disks` : `DEGRADED ${raid.working}/${raid.wanted}`, raid.healthy ? (raid.progress ? 'warn' : 'ok') : 'bad') : kv('RAID', 'none'),
        kv('Machine', (h.host || '') + (h.uptime ? ' · up ' + dur(h.uptime) : '')));
      stamp.textContent = new Date(d.at).toLocaleTimeString('en-GB');
      // one graph per network port (bits per second, like the switch shows)
      const seen = new Set();
      for (const pt of d.ports || []) {
        seen.add(pt.name);
        let p = portEls.get(pt.name);
        if (!p) {
          const v = el('span', { class: 'v' }), sc = el('span', { class: 'sc' }), g = el('div', { class: 'g' }, sc);
          const box = el('div', { class: 'cs-port' }, el('div', { class: 't' }, el('span', {}, pt.label), pt.speed ? el('span', { class: 'tag' }, pt.speed >= 1000 ? pt.speed / 1000 + 'G' : pt.speed + 'M') : null, el('span', { class: 'grow' }), v), g, el('div', { class: 'ax' }, el('span', {}, '60 s'), el('span', {}, '30'), el('span', {}, 'now')));
          p = { box, v, gr: CS.graph(g, { scale: sc, fmt: (t) => CS.bits(t), min: 8e3 }) };
          portEls.set(pt.name, p); ports.append(box);
        }
        p.v.replaceChildren(el('span', { class: 'cs-in' }, CS.num(pt.in / 8, 'Mb')), ' ', el('span', { class: 'cs-out' }, CS.num(pt.out / 8, 'Mb')), el('span', { class: 'dim', style: 'font-weight:400' }, ' Mb/s'));
        p.gr.set(pt.hist);
      }
      for (const [k, p] of portEls) if (!seen.has(k)) { p.box.remove(); portEls.delete(k); }
      if (!(d.ports || []).length && !ports.firstChild) ports.append(el('div', { class: 'cs-port dim small' }, 'No network ports to show (the server is not Linux).'));
    };
    const poll = async () => {
      clearTimeout(liveT);
      if (location.hash !== '' && location.hash !== '#' && location.hash !== '#live') return;
      if (document.visibilityState === 'visible') { try { paint(await api('GET', '/api/super/live')); } catch (e) { stamp.textContent = e.message; } }
      liveT = setTimeout(poll, 2000);
    };
    poll();
    return root;
  }

  async function load(quiet) {
    clearTimeout(timer); timer = null;
    document.body.classList.remove('wide');
    const y = window.scrollY;
    if (setToken) return setForm();
    const me = await api('GET', '/api/super/me').catch(() => ({}));
    if (!me.email) { $('who').replaceChildren(); if (quiet) return; return loginForm(); }
    $('who').replaceChildren(me.email + ' · ', el('a', { href: '#', onclick: async (e) => { e.preventDefault(); await api('POST', '/api/super/logout'); load(); } }, 'Sign out'));
    const tab = location.hash === '#security' ? 'security' : location.hash === '#nas' ? 'nas' : location.hash === '#channels' ? 'channels' : location.hash === '#updates' ? 'updates' : location.hash.startsWith('#files') ? 'files' : location.hash === '#overview' ? 'overview' : 'live';
    if (tab === 'live' && quiet && liveScr && liveScr.isConnected) return;          // it keeps itself up to date
    clearTimeout(liveT);
    if (tab === 'files' && !quiet) filesPath = decodeURIComponent(location.hash.slice(7).replace(/^\//, ''));
    const tabs = el('div', { class: 'tabs' }, [['live', 'Live'], ['overview', 'Overview'], ['security', 'Security'], ['channels', 'Channels'], ['nas', 'NAS'], ['files', 'Files'], ['updates', 'Updates']].map(([k, label]) => el('a', { href: k === 'live' ? '#' : '#' + k, class: k === tab ? 'on' : '', onclick: (e) => { e.preventDefault(); history.replaceState(null, '', k === 'live' ? location.pathname : '#' + k); load(); } }, label)));
    const stamp = el('span', { class: 'small dim' }, `Updated ${new Date().toLocaleTimeString('en-GB')}`);
    const autoBox = el('label', { class: 'small dim', style: 'display:flex;gap:6px;align-items:center;cursor:pointer' }, el('input', { type: 'checkbox', checked: auto ? '' : null, style: 'width:auto;margin:0', onchange: (e) => { auto = e.target.checked; try { localStorage.setItem('su-auto', auto ? '1' : '0'); } catch (x) { /* ignore */ } later(); } }), 'Auto refresh (30 s)');
    const head = (title) => el('div', { class: 'row', style: 'justify-content:space-between' }, el('h1', {}, title), el('div', { class: 'row' }, stamp, autoBox, el('button', { class: 'ghost', onclick: () => load() }, 'Refresh')));
    const nst = await api('GET', '/api/super/nas/state').catch(() => null);
    nasBanner = tab !== 'nas' ? nasAlert(nst, () => load()) : null;
    try {
      if (tab === 'updates') { const u = await api('GET', '/api/super/updates'); if (quiet && document.querySelector('#main pre.code.open')) return later(); show(tabs, head('Updates'), updatesCards(u, () => load(true))); if (u.server && u.server.running) setTimeout(() => { if (location.hash === '#updates') load(true); }, 5000); }
      else if (tab === 'channels') { if (quiet && document.activeElement && document.activeElement.tagName === 'SELECT') return later(); const r = await api('GET', '/api/super/channels?days=' + chDays); show(tabs, head('Channels'), channelsCards(r, () => load(true))); }
      else if (tab === 'security') { const r = await api('GET', '/api/super/security?hours=' + secHours); show(tabs, head('Security log'), securityCards(r, () => load(true))); }
      else if (tab === 'files') { if (uploading && quiet) return later(); show(tabs, head('Files'), await filesCard()); }
      else if (tab === 'nas') { const [n, u] = await Promise.all([api('GET', '/api/super/nas'), api('GET', '/api/super/nas/users').catch((e) => ({ ready: false, users: [], info: { error: e.message } }))]); show(tabs, head('NAS'), nasCards(n), usersCard(u)); if (n.measuring) setTimeout(() => { if (location.hash === '#nas') load(true); }, 8000); }
      else if (tab === 'live') { liveScr = liveScreen(); show(tabs, liveScr); document.body.classList.add('wide'); return; }
      else { const o = await api('GET', '/api/super/overview'); show(tabs, head('RegemarkFP overview'), healthCard(o.health), companiesCard(o.companies)); }
    } catch (e) { if (!quiet) show(tabs, el('div', { class: 'card bad' }, e.message)); }
    if (quiet) window.scrollTo(0, y);
    later();
  }
  fetch('/api/config').then((r) => r.json()).then((c) => { if (c.copyright) $('foot').textContent = c.copyright; }).catch(() => {});
  load();
})();
