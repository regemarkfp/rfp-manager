/* Production chat in the Studio (1.57.0): the team's room and a room per production, kept on the website.
   New messages and read receipts arrive over the Studio's live connection (lib/hub.js); a production PC asks the website
   for them (no live connection there), so the page also checks every few seconds.
   Ticks on your own messages: ✓ sent · ✓✓ grey: on everyone's screen · ✓✓ green: everyone has read it. */
(function () {
  'use strict';
  const { h, oops } = UI;
  const api = (m, u, b) => UI.api(m, u, b);
  const q = (u) => u + (u.includes('?') ? '&' : '?') + 'team=' + encodeURIComponent(App.team || '');
  const fmtTime = (at) => new Date(at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });
  const fmtDay = (at) => { const d = new Date(at), t = new Date(); const y = new Date(t); y.setDate(t.getDate() - 1);
    return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' }); };

  // ---- the unread count in the menu (and the Android app bar), kept for every page
  App.chat = { unread: 0, rooms: [] };
  function paintUnread(n) {
    App.chat.unread = n;
    const a = document.querySelector('.nav a[href="#/chat"]');
    if (a) a.textContent = 'Chat' + (n ? ` (${n})` : '');
    const b = document.querySelector('.appbar a[href="#/chat"]');
    if (b) { const x = b.querySelector('.badge'); if (x) x.remove(); if (n) b.append(h('span', { class: 'badge' }, n > 99 ? '99+' : String(n))); }
  }
  App.chat.refresh = async () => {
    if (!App.me || !App.team || App.role === 'Guest') return;
    try {
      const r = await api('GET', q('/api/chat/rooms'));
      App.chat.rooms = r.rooms;
      paintUnread(r.unread);
      // the messages reached this screen: grey ticks for whoever sent them
      for (const x of r.rooms) if (x.unread && x.last && !(seenAt[x.key] >= x.last.at)) { seenAt[x.key] = x.last.at; api('POST', '/api/chat/mark', { team: App.team, room: x.key, what: 'seen', at: x.last.at }).catch(() => {}); }
    } catch (e) { /* no chat here (PC not linked, signed out): no count */ }
  };
  const seenAt = {};
  setTimeout(() => App.chat.refresh(), 2500);
  setInterval(() => { if (!document.hidden) App.chat.refresh(); }, 30000);

  // the live connection: a new message anywhere, or someone reading
  const prevOnMessage = App.onMessage;
  App.onMessage = function (m) {
    if (m.type === 'chat' || m.type === 'chat-read') {
      if (m.type === 'chat' && m.msg && App.me && m.msg.userId !== App.me.id) {
        const open = App.chat.openRoom === m.room && !document.hidden;
        if (!open) { api('POST', '/api/chat/mark', { team: App.team, room: m.room, what: 'seen', at: m.msg.at }).catch(() => {}); App.chat.refresh(); }
      }
      return this.notify(m);
    }
    return prevOnMessage.call(this, m);
  };

  // ---- the page: #/chat (rooms) and #/chat/<room>
  App.pages.chat = (roomKey) => {
    let room = roomKey ? decodeURIComponent(roomKey.split('?')[0]) : '', view = null, timer = null, sending = false;
    const wide = () => innerWidth >= 860;
    const list = h('div', { class: 'chat-rooms', role: 'list' });
    const thread = h('div', { class: 'chat-thread' });
    const el = h('div', { class: 'chat-page' + (room ? ' has-room' : '') }, pageHead('Chat'), h('div', { class: 'chat-wrap' }, list, thread));

    function paintRooms() {
      list.replaceChildren(...App.chat.rooms.map((x) => h('a', { href: '#/chat/' + encodeURIComponent(x.key), role: 'listitem', class: 'chat-room' + (x.key === room ? ' on' : '') },
        h('div', { class: 'chat-room-top' }, h('b', {}, x.name), x.unread ? h('span', { class: 'chat-badge', 'aria-label': x.unread + ' unread' }, String(x.unread)) : null),
        h('div', { class: 'dim small chat-room-last' }, x.last ? `${x.last.name}: ${x.last.text}` : x.key === 'team' ? 'Everyone in the production team' : x.date ? 'Crew on the call sheet · ' + x.date : 'No messages yet'))));
      if (!App.chat.rooms.length) list.append(h('div', { class: 'dim' }, 'Loading…'));
    }
    async function loadRooms() { await App.chat.refresh(); if (!room && wide() && App.chat.rooms[0]) { location.replace('#/chat/' + encodeURIComponent(App.chat.rooms[0].key)); return; } paintRooms(); }

    // ---- one room
    const meId = () => (view ? view.me : App.me && App.me.id);
    function ticks(m) {
      if (m.userId !== meId()) return null;
      const others = view.members.filter((p) => p.id !== m.userId);
      const read = others.length && others.every((p) => p.read >= m.at), seen = others.length && others.every((p) => p.seen >= m.at);
      const cls = read ? 'read' : seen ? 'seen' : 'sent';
      return h('span', { class: 'chat-ticks ' + cls, 'aria-label': read ? 'Read by everyone' : seen ? 'Delivered to everyone' : 'Sent' }, read || seen ? '✓✓' : '✓');
    }
    function receipts(m) {
      const others = view.members.filter((p) => p.id !== m.userId);
      const read = others.filter((p) => p.read >= m.at), got = others.filter((p) => p.read < m.at && p.seen >= m.at), not = others.filter((p) => p.seen < m.at);
      const row = (p, when) => h('div', { class: 'row', style: { gap: '8px', padding: '3px 0' } }, App.avatar(p.image, p.name, 24), h('span', { class: 'grow' }, p.name), when ? h('span', { class: 'dim small' }, when) : null);
      const sec = (title, people, when) => people.length ? [h('h3', {}, title), people.map((p) => row(p, when(p)))] : null;
      UI.modal({ title: 'Message info', body: h('div', {},
        h('p', { class: 'chat-info-text' }, m.text), h('p', { class: 'dim small' }, 'Sent ' + fmtDay(m.at) + ' ' + fmtTime(m.at)),
        sec('Read by', read, (p) => fmtDay(p.read) + ' ' + fmtTime(p.read)),
        sec('Delivered to (not read yet)', got, () => ''),
        sec('Not delivered yet', not, () => ''),
        others.length ? null : h('p', { class: 'dim' }, 'Nobody else is in this room yet.')) });
    }
    function paintThread(keepBottom) {
      if (!view) return;
      const box = thread.querySelector('.chat-msgs'), atEnd = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      let lastDay = '', lastUser = '';
      const items = [];
      for (const m of view.messages) {
        const d = fmtDay(m.at);
        if (d !== lastDay) { items.push(h('div', { class: 'chat-day' }, d)); lastDay = d; lastUser = ''; }
        const mine = m.userId === meId(), first = m.userId !== lastUser; lastUser = m.userId;
        items.push(h('button', { type: 'button', class: 'chat-msg' + (mine ? ' mine' : '') + (first ? ' first' : ''), title: mine ? 'Who has read it' : '', onclick: () => receipts(m) },
          !mine && first ? h('div', { class: 'chat-who' }, App.avatar(m.image, m.name, 20), h('b', {}, m.name)) : null,
          h('div', { class: 'chat-text' }, m.text),
          h('div', { class: 'chat-meta' }, fmtTime(m.at), ticks(m))));
      }
      const msgs = h('div', { class: 'chat-msgs', 'aria-live': 'polite' }, view.more ? h('div', { class: 'dim small', style: { textAlign: 'center' } }, 'Older messages are kept; only the latest are shown.') : null,
        items.length ? items : h('div', { class: 'chat-empty dim' }, room === 'team' ? 'Say hello to the whole production team.' : 'Messages here go to the crew on the call sheet and the team\'s Admins and Producers.'));
      const input = thread.querySelector('textarea');
      const draft = input ? input.value : '';
      const ta = h('textarea', { rows: 1, placeholder: 'Type a message', 'aria-label': 'Message', maxlength: 1000,
        onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(ta); } },
        oninput: () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; } });
      ta.value = draft;
      thread.replaceChildren(
        h('div', { class: 'chat-head' }, wide() ? null : h('a', { href: '#/chat', class: 'btn sm ghost', 'aria-label': 'All chats' }, '‹'),
          h('div', { class: 'grow' }, h('b', {}, view.room.name), h('div', { class: 'dim small' }, view.members.length + ' ' + (view.members.length === 1 ? 'person' : 'people') + ' · ' + view.members.map((p) => p.name.split(' ')[0]).join(', ')))),
        msgs,
        h('form', { class: 'chat-send', onsubmit: (e) => { e.preventDefault(); send(ta); } }, ta, h('button', { type: 'submit', class: 'primary' }, 'Send')));
      if (keepBottom || atEnd) msgs.scrollTop = msgs.scrollHeight;
      if (document.activeElement === document.body && wide()) ta.focus();
    }
    async function send(ta) {
      const text = ta.value.trim();
      if (!text || sending) return;
      sending = true;
      ta.value = ''; ta.style.height = 'auto';            // emptied straight away: the live update may draw the page again before the answer
      try {
        const r = await api('POST', '/api/chat/messages', { team: App.team, room, text });
        if (!view.messages.some((m) => m.id === r.msg.id)) view.messages.push(r.msg);
        paintThread(true);
      } catch (e) { const now = thread.querySelector('textarea'); if (now && !now.value) now.value = text; oops(e); } finally { sending = false; const now = thread.querySelector('textarea'); if (now) now.focus(); }
    }
    async function loadThread() {
      try {
        view = await api('GET', q('/api/chat/messages?room=' + encodeURIComponent(room)));
        paintThread(true); markRead();
      } catch (e) { thread.replaceChildren(h('div', { class: 'empty' }, e.message)); }
    }
    let readAt = 0;
    function markRead() {
      if (!view || document.hidden) return;
      const l = view.messages[view.messages.length - 1];
      if (!l || l.at <= readAt) return;
      readAt = l.at;
      api('POST', '/api/chat/mark', { team: App.team, room, what: 'read', at: l.at }).then(() => App.chat.refresh().then(paintRooms)).catch(() => {});
    }
    const onVisible = () => { if (!document.hidden) markRead(); };
    document.addEventListener('visibilitychange', onVisible);

    App.chat.openRoom = room;
    paintRooms(); loadRooms();
    if (room) { thread.append(h('div', { class: 'dim', style: { padding: '20px' } }, 'Loading…')); loadThread(); }
    else thread.append(h('div', { class: 'chat-empty dim' }, 'Choose a chat.'));
    // no live connection on a production PC: ask every few seconds; on the website now and then, in case one was missed
    timer = setInterval(() => { if (document.hidden) return; if (room && (App.cfg.mode === 'local' || !App.wsReady)) loadThread(); else loadRooms(); }, App.cfg.mode === 'local' ? 5000 : 30000);

    return {
      el,
      onMessage(m) {
        if (m.type === 'chat' && m.room === room && view) {
          if (!view.messages.some((x) => x.id === m.msg.id)) view.messages.push(m.msg);
          paintThread(); markRead();
        } else if (m.type === 'chat-read' && m.room === room && view) {
          const p = view.members.find((x) => x.id === m.userId);
          if (p) { p.read = m.read; p.seen = m.seen; paintThread(); }
        }
        if (m.type === 'chat') loadRooms();
      },
      destroy() { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); App.chat.openRoom = null; },
    };
  };
})();
