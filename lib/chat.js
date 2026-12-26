'use strict';
// Production chat (1.57.0): a chat for the whole production team, and one per production (its crew on the call sheet,
// plus the team's Admins and Producers). A match that is not in a production has its own room for Admins, Producers and
// Scorers. Kept on the website only, outside the teams (team ''), so the messages never go to production PCs.
//   chatmsg  { team, key: '<team>|<room>', room, userId, name, image, text, at }
//   chatroom { team, room, reads: { userId: at }, seen: { userId: at } }   (id detId('chr_', team, room))
// Read receipts: "seen" = the message reached the person's screen, "read" = they opened the room.
// Rooms: 'team', 'p:<production id>', 'f:<fixture id>'.
const { newId, detId, fail } = require('./util');

const MAX_LEN = 1000;
const PAGE = 150;
const BOSS = ['Admin', 'Producer'];

function makeChat(app) {
  const store = () => app.store;
  const last = new Map();                                   // user id → time of their last message (slow down floods)
  const clean = (t) => String(t || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, MAX_LEN);
  const roomId = (team, room) => detId('chr_', team, room);
  const keyOf = (team, room) => team + '|' + room;
  const validRoom = (room) => /^(team|p:[\w-]{1,80}|f:[\w-]{1,80})$/.test(String(room || ''));
  const day = 86400000;

  async function crewEmails(p) {
    const out = new Set();
    for (const r of [...(p.data.crew || []), ...(p.data.contacts || [])]) {
      if (!r || !r.crewMember) continue;
      const m = await store().get(r.crewMember);
      if (m && !m.deleted && m.data.email) out.add(String(m.data.email).trim().toLowerCase());
    }
    return out;
  }
  async function productionOf(team, fixtureId) {
    return (await store().list(team, 'production')).find((p) => !p.deleted && (p.data.fixtures || []).some((r) => r && r.fixture === fixtureId)) || null;
  }

  // who may read a room, and what it is called
  async function room(team, key) {
    if (!validRoom(key)) fail(400, 'Unknown chat room');
    if (key === 'team') return { key, name: 'Team', roles: null, crew: null };
    const [kind, id] = key.split(':');
    const doc = await store().get(id);
    if (!doc || doc.deleted || doc.team !== team || doc.type !== (kind === 'p' ? 'production' : 'fixture')) fail(404, 'That chat room is not there any more');
    if (kind === 'p') return { key, name: doc.data.name || 'Production', date: doc.data.date || '', roles: BOSS, crew: await crewEmails(doc) };
    const f = doc.data;
    return { key, name: f.name || [f.team1Name, f.team2Name].filter(Boolean).join(' v ') || 'Match', date: f.startDate || '', roles: [...BOSS, 'Scorer'], crew: null };
  }
  const allowed = (r, role, email) => !r.roles || r.roles.includes(role) || !!(r.crew && r.crew.has(String(email || '').toLowerCase()));

  async function access(user, team, key) {
    const role = await app.auth.roleIn(user, team);
    if (!role) fail(403, 'You are not in this production team');
    const r = await room(team, key);
    if (!allowed(r, role, user.data.email)) fail(403, 'Only the crew of this production can read its chat');
    return { role, r };
  }

  // everyone who may read the room and has an account: { id, name, image }
  async function members(team, r) {
    const out = [];
    for (const m of await store().list(team, 'member')) {
      if (m.deleted || !m.data.email || !allowed(r, m.data.role || 'Crew', m.data.email)) continue;
      const u = await app.auth.userByEmail(m.data.email);
      if (u && !u.deleted) out.push({ id: u.id, email: u.data.email, name: u.data.name || m.data.name || u.data.email, image: u.data.image || m.data.image || '' });
    }
    return out;
  }
  const state = async (team, key) => { const d = await store().get(roomId(team, key)); return d && !d.deleted ? d.data : { team, room: key, reads: {}, seen: {} }; };
  async function messagesOf(team, key) {
    return (await store().find('chatmsg', 'key', keyOf(team, key))).filter((d) => !d.deleted).map((d) => Object.assign({ id: d.id }, d.data)).sort((a, b) => a.at - b.at);
  }

  // the rooms this person sees in a team, with unread counts; `fixture` (the match on air) chooses the current room
  async function rooms(user, team, fixture) {
    const role = await app.auth.roleIn(user, team);
    if (!role) fail(403, 'You are not in this production team');
    const now = Date.now(), list = [{ key: 'team', name: 'Team', date: '' }];
    for (const p of await store().list(team, 'production')) {
      if (p.deleted) continue;
      const t = Date.parse(p.data.date || ''), r = { key: 'p:' + p.id, name: p.data.name || 'Production', date: p.data.date || '', roles: BOSS, crew: null };
      const recent = isFinite(t) && t > now - 3 * day && t < now + 21 * day;
      if (!recent && !(await store().get(roomId(team, r.key)))) continue;        // older or far-off productions show once they have a chat
      if (!BOSS.includes(role)) { r.crew = await crewEmails(p); if (!allowed(r, role, user.data.email)) continue; }
      list.push({ key: r.key, name: r.name, date: r.date });
    }
    let current = 'team';
    if (fixture) {
      const p = await productionOf(team, String(fixture));
      if (p && list.some((x) => x.key === 'p:' + p.id)) current = 'p:' + p.id;
      else if (!p && [...BOSS, 'Scorer'].includes(role)) {
        const f = await store().get(String(fixture));
        if (f && !f.deleted && f.team === team && f.type === 'fixture') { const r = await room(team, 'f:' + f.id); list.push({ key: r.key, name: r.name, date: r.date }); current = r.key; }
      }
      if (p && current === 'team' && !list.some((x) => x.key === 'p:' + p.id) && BOSS.includes(role)) { list.push({ key: 'p:' + p.id, name: p.data.name || 'Production', date: p.data.date || '' }); current = 'p:' + p.id; }
    }
    let unread = 0;
    for (const x of list) {
      const msgs = await messagesOf(team, x.key), st = await state(team, x.key), since = st.reads[user.id] || 0;
      x.unread = msgs.filter((m) => m.at > since && m.userId !== user.id).length;
      const l = msgs[msgs.length - 1];
      x.last = l ? { name: l.name, text: l.text.slice(0, 120), at: l.at } : null;
      unread += x.unread;
    }
    list.sort((a, b) => (a.key === 'team' ? -1 : b.key === 'team' ? 1 : 0) || ((b.last ? b.last.at : 0) - (a.last ? a.last.at : 0)) || String(a.date).localeCompare(String(b.date)));
    return { rooms: list, current, unread };
  }

  async function messages(user, team, key, before) {
    const { r } = await access(user, team, key);
    let msgs = await messagesOf(team, key);
    if (before) msgs = msgs.filter((m) => m.at < Number(before));
    const more = msgs.length > PAGE;
    msgs = msgs.slice(-PAGE);
    const st = await state(team, key);
    const people = (await members(team, r)).map((m) => ({ id: m.id, name: m.name, image: m.image, read: st.reads[m.id] || 0, seen: Math.max(st.seen[m.id] || 0, st.reads[m.id] || 0) }));
    return { room: { key, name: r.name, date: r.date || '' }, me: user.id, messages: msgs.map(({ key: k, team: t, ...m }) => m), members: people, more };
  }

  // tell the people in the room (the Studio's live connection: lib/hub.js)
  async function tell(team, r, event, payload) {
    const ids = new Set((await members(team, r)).map((m) => m.id));
    app.emit('chat-event', team, ids, Object.assign({ type: event, room: r.key }, payload));
  }

  async function post(user, team, key, text) {
    const { r } = await access(user, team, key);
    const t = clean(text);
    if (!t) fail(400, 'Type a message first');
    const now = Date.now();
    if (now - (last.get(user.id) || 0) < 700) fail(429, 'Slow down a little');
    if (last.size > 20000) last.clear();
    last.set(user.id, now);
    const data = { team, key: keyOf(team, key), room: key, userId: user.id, name: user.data.name || user.data.email, image: user.data.image || '', text: t, at: now };
    const doc = await app.save('', 'chatmsg', newId('chm_'), data, user.id);
    await mark(user, team, key, 'read', now, r);
    const msg = { id: doc.id, room: key, userId: data.userId, name: data.name, image: data.image, text: t, at: now };
    await tell(team, r, 'chat', { msg });
    queuePush(team, r, msg);
    return msg;
  }

  // "seen" when a message reaches the screen, "read" when the room is open
  async function mark(user, team, key, what, at, known) {
    const r = known || (await access(user, team, key)).r;
    const id = roomId(team, key), cur = await store().get(id), d = cur && !cur.deleted ? cur.data : { team, room: key, reads: {}, seen: {} };
    const t = Math.min(Number(at) || Date.now(), Date.now());
    const reads = Object.assign({}, d.reads), seen = Object.assign({}, d.seen);
    let changed = false;
    if (what === 'read' && (reads[user.id] || 0) < t) { reads[user.id] = t; changed = true; }
    if ((seen[user.id] || 0) < t) { seen[user.id] = t; changed = true; }
    if (!changed) return { ok: true };
    await app.save('', 'chatroom', id, { team, room: key, reads, seen }, user.id);
    await tell(team, r, 'chat-read', { userId: user.id, read: reads[user.id] || 0, seen: Math.max(seen[user.id] || 0, reads[user.id] || 0) });
    return { ok: true };
  }

  // a push to phones and PCs: at most one per room every 20 s, only to people who have not read the room yet
  const pushQ = new Map();
  function queuePush(team, r, msg) {
    if (!app.push || app.isLocal) return;
    const k = keyOf(team, r.key), q = pushQ.get(k) || { n: 0, last: null, authors: new Set(), t: null };
    q.n++; q.last = msg; q.authors.add(msg.userId); pushQ.set(k, q);
    if (q.t) return;
    q.t = setTimeout(async () => {
      pushQ.delete(k);
      try {
        const st = await state(team, r.key);
        const to = (await members(team, r)).filter((m) => !q.authors.has(m.id) && (st.reads[m.id] || 0) < q.last.at).map((m) => m.email);
        if (!to.length) return;
        await app.push.send(to, { kind: 'crew_chat', title: q.n > 1 ? `${q.n} new messages · ${r.name}` : `${q.last.name} · ${r.name}`, body: q.n > 1 ? `${q.last.name}: ${q.last.text}` : q.last.text, url: '/app#/chat/' + encodeURIComponent(r.key) + '?team=' + encodeURIComponent(team), tag: 'chat-' + k });
      } catch (e) { /* a push is a nice extra: the chat itself has the message */ }
    }, 20000);
    if (q.t.unref) q.t.unref();
  }

  return { rooms, messages, post, mark };
}

module.exports = { makeChat };
