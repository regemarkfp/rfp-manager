/* Production chat on the live screens (1.57.0): a CHAT button in the header of Graphics control and the scorers opens a
   drawer on the right. It opens on the chat of the production on air (the team's chat when there is none); messages
   are kept on the website (on a production PC this PC passes them on for the person signed in). The drawer asks for
   new messages every few seconds while it is open, and the unread count now and then while it is closed.
   Ticks on your own messages: ✓ sent · ✓✓ grey: on everyone's screen · ✓✓ green: everyone has read it. */
(function () {
  'use strict';
  const esc = CG.esc;
  let team = '', fixture = '', rooms = [], current = '', view = null, open = false, me = null, busy = false, disabled = '', readAt = 0;
  const api = async (method, url, body) => {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: Object.assign({ 'x-rfp': '1' }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || ('Error ' + r.status)), { status: r.status });
    return d;
  };
  const q = (u) => u + (u.includes('?') ? '&' : '?') + 'team=' + encodeURIComponent(team);
  const time = (at) => new Date(at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });

  // ---- the button in the header and the drawer
  const pill = document.createElement('button');
  pill.type = 'button'; pill.className = 'pill chat-pill'; pill.title = 'Production chat'; pill.innerHTML = 'CHAT';
  pill.hidden = true;
  const box = document.createElement('aside');
  box.className = 'chatdr'; box.setAttribute('aria-label', 'Production chat'); box.hidden = true;
  box.innerHTML = `<div class="chatdr-head"><select aria-label="Chat room"></select><button type="button" class="chatdr-x" aria-label="Close the chat">✕</button></div>
    <div class="chatdr-msgs" aria-live="polite"></div>
    <form class="chatdr-send"><textarea rows="2" maxlength="1000" placeholder="Message the crew" aria-label="Message"></textarea><button type="submit">SEND</button></form>`;
  const sel = box.querySelector('select'), msgs = box.querySelector('.chatdr-msgs'), form = box.querySelector('form'), ta = box.querySelector('textarea');
  function mount() {
    const where = document.querySelector('.gc-pills') || document.querySelector('header .pills');
    if (where && !pill.isConnected) where.insertBefore(pill, document.getElementById('pill-users') || document.getElementById('pill-caspar') || null);
    if (!box.isConnected) document.body.appendChild(box);
  }
  pill.onclick = () => setOpen(!open);
  box.querySelector('.chatdr-x').onclick = () => setOpen(false);
  sel.onchange = () => { current = sel.value; view = null; readAt = 0; loadMessages(); };
  ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape') setOpen(false); });
  form.onsubmit = (e) => { e.preventDefault(); send(); };

  function setOpen(v) {
    open = v; box.hidden = !v; pill.classList.toggle('on', v);
    if (v) { loadRooms().then(loadMessages); setTimeout(() => ta.focus(), 30); }
  }
  function paintPill(n) {
    pill.innerHTML = 'CHAT' + (n ? ` <b class="chat-n">${n > 99 ? '99+' : n}</b>` : '');
    pill.classList.toggle('warn', !!n && !open);
  }

  // ---- rooms and unread counts
  async function loadRooms() {
    if (!team) return;
    try {
      const r = await api('GET', q('/api/chat/rooms' + (fixture ? '?fixture=' + encodeURIComponent(fixture) : '')));
      disabled = ''; rooms = r.rooms;
      if (!current || !rooms.some((x) => x.key === current)) current = r.current;
      sel.innerHTML = rooms.map((x) => `<option value="${esc(x.key)}"${x.key === current ? ' selected' : ''}>${esc(x.name)}${x.unread ? ` (${x.unread})` : ''}</option>`).join('');
      paintPill(r.unread);
      pill.hidden = false;
      for (const x of rooms) if (x.unread && x.last && !(open && x.key === current)) api('POST', '/api/chat/mark', { team, room: x.key, what: 'seen', at: x.last.at }).catch(() => {});
    } catch (e) {
      disabled = e.status === 401 ? 'Sign in to RFP Manager to use the chat.' : e.message;
      pill.hidden = e.status === 401 || e.status === 403;          // a screen opened with its key (no person): no chat
      if (open) msgs.innerHTML = `<p class="chatdr-empty">${esc(disabled)}</p>`;
    }
  }

  // ---- one room
  function ticks(m) {
    if (!view || m.userId !== view.me) return '';
    const others = view.members.filter((p) => p.id !== m.userId);
    const read = others.filter((p) => p.read >= m.at), seen = others.filter((p) => p.seen >= m.at);
    const all = (l) => others.length && l.length === others.length;
    const title = others.length ? 'Read by ' + (read.map((p) => p.name).join(', ') || 'nobody yet') + (seen.length > read.length ? ' · on the screen of ' + seen.filter((p) => p.read < m.at).map((p) => p.name).join(', ') : '') + (others.length > seen.length ? ' · not yet: ' + others.filter((p) => p.seen < m.at).map((p) => p.name).join(', ') : '') : 'Nobody else in this room yet';
    return `<span class="chatdr-ticks ${all(read) ? 'read' : all(seen) ? 'seen' : ''}" title="${esc(title)}">${all(seen) ? '✓✓' : '✓'}</span>`;
  }
  function paint(stick) {
    if (!view) return;
    const atEnd = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 50;
    let lastUser = '';
    msgs.innerHTML = view.messages.length ? view.messages.map((m) => {
      const mine = m.userId === view.me, first = m.userId !== lastUser; lastUser = m.userId;
      return `<div class="chatdr-msg${mine ? ' mine' : ''}">${!mine && first ? `<b>${esc(m.name)}</b>` : ''}<div class="t">${esc(m.text)}</div><div class="meta">${time(m.at)} ${ticks(m)}</div></div>`;
    }).join('') : `<p class="chatdr-empty">${current === 'team' ? 'Messages here go to the whole production team.' : 'Messages here go to the crew of this production and the team\'s Admins and Producers.'}</p>`;
    if (stick || atEnd) msgs.scrollTop = msgs.scrollHeight;
  }
  async function loadMessages() {
    if (!open || !team || !current || disabled) return;
    try {
      const v = await api('GET', q('/api/chat/messages?room=' + encodeURIComponent(current)));
      const grew = !view || v.messages.length !== view.messages.length;
      view = v; paint(grew);
      const l = v.messages[v.messages.length - 1];
      if (l && l.at > readAt && !document.hidden) { readAt = l.at; api('POST', '/api/chat/mark', { team, room: current, what: 'read', at: l.at }).then(loadRooms).catch(() => {}); }
    } catch (e) { msgs.innerHTML = `<p class="chatdr-empty">${esc(e.message)}</p>`; }
  }
  async function send() {
    const text = ta.value.trim();
    if (!text || busy || !current) return;
    busy = true; ta.value = '';
    try { await api('POST', '/api/chat/messages', { team, room: current, text }); await loadMessages(); }
    catch (e) { if (!ta.value) ta.value = text; CG.toast(e.message, 'err'); }
    finally { busy = false; ta.focus(); }
  }

  // ---- follow the match on air
  CG.on('state', (s) => {
    const r = (s && s.rfp) || {};
    const t = r.team || '', f = r.fixtureId || '';
    mount();
    if (t !== team || f !== fixture) { team = t; fixture = f; current = ''; view = null; readAt = 0; loadRooms().then(() => { if (open) loadMessages(); }); }   // another match on air: its chat
  });
  // open: the room every 4 s; closed: the unread count every 16 s (on a production PC each one goes to the website)
  let tick = 0;
  setInterval(() => { if (document.hidden || !team) return; tick++; if (open) loadMessages(); if (tick % 4 === 0) loadRooms(); }, 4000);
})();
