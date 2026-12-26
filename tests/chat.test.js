'use strict';
// 1.57.0: production chat – the team room and a production's room (its crew and the Admins / Producers), unread counts,
// read receipts (seen / read), and a production PC asking the website for the person signed in on it
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('production chat: rooms, who may read them, unread counts and read receipts', async (t) => {
  const cloud = await boot({ mode: 'cloud', allowSignup: true, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const admin = client(cloud.url), crew = client(cloud.url), other = client(cloud.url);
  await admin.post('/api/auth/signup', { name: 'Alex Demo', email: 'alex@example.com', password: 'correct horse' });
  await crew.post('/api/auth/signup', { name: 'Sam Example', email: 'sam@example.com', password: 'correct horse' });
  await other.post('/api/auth/signup', { name: 'Jamie Sample', email: 'jamie@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Demo Productions' })).data.id;
  const q = (u) => u + (u.includes('?') ? '&' : '?') + 'team=' + team;
  for (const email of ['sam@example.com', 'jamie@example.com']) assert.equal((await admin.post(q('/api/members'), { email, role: 'Crew' })).status, 200);
  const put = (type, id, data) => admin.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  await put('crewMember', 'cm_sam', { name: 'Sam', surname: 'Example', email: 'Sam@Example.com' });
  await put('fixture', 'fx_one', { sport: 'Rugby', startDate: new Date().toISOString().slice(0, 10), startTime: '15:00' });
  await put('production', 'prod_one', { name: 'Lions v Eagles', date: new Date().toISOString().slice(0, 10), crew: [{ crewMember: 'cm_sam' }], fixtures: [{ fixture: 'fx_one' }] });

  // Alex (Admin) and Sam (on the call sheet) see the production's room; Jamie (crew, not on it) only the team room
  const rooms = async (c, extra = '') => (await c.get(q('/api/chat/rooms' + extra))).data;
  assert.deepEqual((await rooms(admin)).rooms.map((r) => r.key), ['team', 'p:prod_one']);
  assert.deepEqual((await rooms(crew)).rooms.map((r) => r.key), ['team', 'p:prod_one']);
  assert.deepEqual((await rooms(other)).rooms.map((r) => r.key), ['team']);
  assert.equal((await rooms(crew, '?fixture=fx_one')).current, 'p:prod_one', 'the match on air opens its production\'s room');
  assert.equal((await other.get(q('/api/chat/messages?room=p:prod_one'))).status, 403);
  assert.equal((await other.post('/api/chat/messages', { team, room: 'p:prod_one', text: 'Hi' })).status, 403);
  assert.equal((await client(cloud.url).get(q('/api/chat/rooms'))).status, 401);

  // a message: the sender has read it, the others have one unread
  const m1 = (await admin.post('/api/chat/messages', { team, room: 'p:prod_one', text: '  Cameras at 14:00 please\u0007 ' })).data.msg;
  assert.equal(m1.text, 'Cameras at 14:00 please');
  assert.equal((await admin.post('/api/chat/messages', { team, room: 'p:prod_one', text: '   ' })).status, 400);
  assert.equal((await rooms(crew)).unread, 1);
  assert.equal((await rooms(admin)).unread, 0);
  let view = (await admin.get(q('/api/chat/messages?room=p:prod_one'))).data;
  assert.deepEqual(view.messages.map((m) => m.text), ['Cameras at 14:00 please']);
  const sam = () => view.members.find((m) => m.name === 'Sam Example');
  assert.deepEqual(view.members.map((m) => m.name).sort(), ['Alex Demo', 'Sam Example']);
  assert.equal(sam().seen, 0);

  // Sam's screen gets it (seen: grey ticks), then Sam opens the room (read: green ticks)
  await crew.post('/api/chat/mark', { team, room: 'p:prod_one', what: 'seen', at: m1.at });
  view = (await admin.get(q('/api/chat/messages?room=p:prod_one'))).data;
  assert.ok(sam().seen >= m1.at && sam().read === 0);
  await crew.post('/api/chat/mark', { team, room: 'p:prod_one', what: 'read', at: m1.at });
  view = (await admin.get(q('/api/chat/messages?room=p:prod_one'))).data;
  assert.ok(sam().read >= m1.at);
  assert.equal((await rooms(crew)).unread, 0);

  // a production PC asks for the person signed in on it, with its machine key
  const key = (await admin.post('/api/keys', { name: 'OB truck' })).data.key;
  const asPc = (path, as, opts = {}) => fetch(cloud.url + path + (path.includes('?') ? '&' : '?') + 'as=' + encodeURIComponent(as), { ...opts, headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', ...(opts.headers || {}) } });
  let r = await asPc(q('/api/chat/messages', ) + '&room=p:prod_one', 'sam@example.com');
  assert.equal(r.status, 200);
  r = await asPc('/api/chat/messages', 'sam@example.com', { method: 'POST', body: JSON.stringify({ team, room: 'p:prod_one', text: 'Ready in the OB truck' }) });
  assert.equal((await r.json()).msg.name, 'Sam Example');
  assert.equal((await asPc(q('/api/chat/messages') + '&room=p:prod_one', 'jamie@example.com')).status, 403, 'the PC cannot read a room for someone who may not');
  assert.equal((await fetch(cloud.url + q('/api/chat/rooms') + '&as=sam@example.com', { headers: { authorization: 'Bearer mk_wrongwrongwrongwrongwrong' } })).status, 401);
  assert.equal((await rooms(admin)).unread, 1);

  // the chat stays on the website: nothing of it in what production PCs sync
  const pulled = await fetch(cloud.url + '/api/sync/pull', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ since: 0 }) }).then((x) => x.json());
  assert.ok(pulled.docs.some((d) => d.type === 'production'), 'the pull itself works');
  assert.ok(!pulled.docs.some((d) => d.type === 'chatmsg' || d.type === 'chatroom'));

  // the room list, newest first; and the Studio's live connection tells the people in the room
  await until(async () => (await rooms(admin)).rooms[0].key === 'team', 1000, 'team room first');
});

test('production chat on a production PC: passed on to the website for the person signed in there', async (t) => {
  const cloud = await boot({ mode: 'cloud', allowSignup: true, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const web = client(cloud.url);
  await web.post('/api/auth/signup', { name: 'Alex Demo', email: 'alex@example.com', password: 'correct horse' });
  const team = (await web.post('/api/orgs', { name: 'Demo Productions' })).data.id;
  const sam = client(cloud.url);
  await sam.post('/api/auth/signup', { name: 'Sam Example', email: 'sam@example.com', password: 'battery staple' });
  await web.post(`/api/members?team=${team}`, { email: 'sam@example.com', role: 'Crew' });

  const pc = await boot({ defaultCloudUrl: cloud.url, fallbackCloudUrls: [], syncSeconds: 30, machineName: 'OB truck', standalone: false });
  t.after(() => pc.stop());
  const first = client(pc.url);
  assert.equal((await first.post('/api/auth/login', { email: 'alex@example.com', password: 'correct horse' })).status, 200);     // the Admin links the PC
  const onPc = client(pc.url);
  assert.equal((await onPc.post('/api/auth/login', { email: 'sam@example.com', password: 'battery staple' })).status, 200);
  const sent = await onPc.post('/api/chat/messages', { team, room: 'team', text: 'From the OB truck' });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.msg.name, 'Sam Example', 'sent as the person signed in on the PC, not the Admin who linked it');
  // the website has it, and the PC shows it again
  assert.deepEqual((await web.get(`/api/chat/messages?team=${team}&room=team`)).data.messages.map((m) => [m.name, m.text]), [['Sam Example', 'From the OB truck']]);
  assert.equal((await web.get(`/api/chat/rooms?team=${team}`)).data.unread, 1);
  assert.equal((await onPc.get(`/api/chat/rooms?team=${team}`)).data.unread, 0);
  assert.equal((await onPc.post('/api/chat/mark', { team, room: 'team', what: 'read' })).status, 200);
  assert.equal((await client(pc.url).get(`/api/chat/rooms?team=${team}`)).status, 401, 'nobody signed in on the PC: no chat');
});
