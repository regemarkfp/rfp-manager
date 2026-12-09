'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

// (copied from stream.test.js) A stand-in for MediaMTX: its API (what is live, which recordings) and its playback server (the recordings' times).
async function fakeMediaMtx(t) {
  const state = { items: [], recordings: {}, pathConfigs: [], auth: [] };
  const srv = http.createServer((req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/v3/paths/list') return json({ itemCount: state.items.length, pageCount: 1, items: state.items });
    if (u.pathname === '/v3/recordings/list') return json({ items: Object.keys(state.recordings).map((name) => ({ name, segments: state.recordings[name].map((r) => ({ start: r.start })) })) });
    if (u.pathname === '/list') { state.auth.push(req.headers.authorization || ''); return json(state.recordings[u.searchParams.get('path')] || []); }
    if (u.pathname === '/v3/config/paths/list') return json({ items: state.pathConfigs });
    if (u.pathname.startsWith('/v3/config/paths/add/')) { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { state.pathConfigs.push({ name: decodeURIComponent(u.pathname.slice(21)), ...JSON.parse(b) }); json({}); }); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  return { url: 'http://127.0.0.1:' + srv.address().port, state };
}

async function site(t, extra = {}) {
  const mtx = await fakeMediaMtx(t);
  const cloud = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://tv.example.com', siteAdmins: ['ruan@example.com'], mail: { provider: 'test', from: 'RFP <rfp@example.com>' }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' },
    streaming: { host: 'tv.example.com', rtmpPort: 1935, srtPort: 8890, api: mtx.url, playback: mtx.url, hookSecret: 'hook-secret' }, ...extra }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const web = client(cloud.url);
  assert.equal((await web.post('/api/auth/signup', { name: 'Ruan', email: 'ruan@example.com', password: 'correct horse' })).status, 200);
  const team = (await web.post('/api/orgs', { name: 'RegemarkFP' })).data.id;
  const hook = (body) => fetch(cloud.url + '/api/stream/auth?s=hook-secret', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status);
  return { cloud, web, team, mtx, hook };
}


test('one stream key per production, one video per match: marked when each match starts and ends', async (t) => {
  const { cloud, web, team, mtx } = await site(t);
  const put = (type, id, data) => web.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  await put('venue', 'venue_one', { name: 'Free State Stadium' });
  await put('channel', 'channel_tv', { name: 'Schools TV' });
  // two matches on the same day and venue: one production with both, streaming on one key
  assert.equal((await put('fixture', 'fixture_a1', { name: 'Grey v Shimla', sport: 'Rugby', startDate: '2026-10-17', startTime: '10:00', venue: 'venue_one' })).status, 200);
  assert.equal((await put('fixture', 'fixture_b2', { name: 'Grey v Paul Roos', sport: 'Rugby', startDate: '2026-10-17', startTime: '13:00', venue: 'venue_one' })).status, 200);
  const prod = (await cloud.store.list(team, 'production')).find((p) => (p.data.fixtures || []).length === 2);
  assert.ok(prod, 'the matches share a production');
  assert.equal((await put('production', prod.id, { ...prod.data, streamChannel: 'channel_tv' })).status, 200);
  const slug = (await cloud.store.get(prod.id)).data.streamSlug;
  const path = 'live/' + slug;
  const recStart = Date.now() - 3600e3;
  mtx.state.items = [{ name: path, ready: true, readyTime: new Date(recStart).toISOString(), tracks: ['H264'], bytesReceived: 1, readers: [] }];
  mtx.state.recordings[path] = [{ start: new Date(recStart).toISOString(), duration: 7200 }];
  await cloud.streaming.poll(); await cloud.streaming.pollVods();

  // the scorer starts match 1 (it turns Live) and later it ends
  const fx1 = await cloud.store.get('fixture_a1');
  await put('fixture', 'fixture_a1', { ...fx1.data, status: 'Live' });
  await new Promise((r) => setTimeout(r, 300));
  let clips = (await web.get(`/api/productions/${prod.id}/clips?team=${team}`)).data.clips;
  assert.equal(clips.length, 1);
  assert.equal(clips[0].fixture, 'fixture_a1');
  assert.ok(Math.abs(Date.parse(clips[0].start) - (Date.now() - 30000)) < 5000, 'starts 30 s before');
  assert.ok(!clips[0].end);
  await put('fixture', 'fixture_a1', { ...fx1.data, status: 'Live', notes: 'edit while live' });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await web.get(`/api/productions/${prod.id}/clips?team=${team}`)).data.clips[0].start, clips[0].start, 'not moved by another edit');
  await put('fixture', 'fixture_a1', { ...fx1.data, status: 'Completed' });
  await new Promise((r) => setTimeout(r, 300));
  clips = (await web.get(`/api/productions/${prod.id}/clips?team=${team}`)).data.clips;
  assert.ok(clips[0].end);

  // match 2 was not scored: a Producer marks it by hand
  assert.equal((await web.post(`/api/productions/${prod.id}/clips?team=${team}`, { fixture: 'fixture_b2', end: 'now' })).status, 400, 'start first');
  const s2 = new Date(Date.now() - 1800e3).toISOString(), e2 = new Date(Date.now() - 600e3).toISOString();
  assert.equal((await web.post(`/api/productions/${prod.id}/clips?team=${team}`, { fixture: 'fixture_b2', start: s2, end: e2 })).status, 200);
  assert.equal((await web.post(`/api/productions/${prod.id}/clips?team=${team}`, { fixture: 'fixture_x', start: 'now' })).status, 400, 'only matches of this production');
  // a later automatic mark does not overwrite the hand-set one
  const fx2 = await cloud.store.get('fixture_b2');
  await put('fixture', 'fixture_b2', { ...fx2.data, status: 'Live' });
  await new Promise((r) => setTimeout(r, 300));
  clips = (await web.get(`/api/productions/${prod.id}/clips?team=${team}`)).data.clips;
  const c2 = clips.find((c) => c.fixture === 'fixture_b2');
  assert.equal(c2.start, s2);
  assert.equal(c2.auto, false);
  assert.equal(c2.video.duration, 1200);

  // each match is its own video for viewers: watch page, front page, channel page, match card
  const viewer = client(cloud.url);
  const w = (await viewer.get(`/api/watch/${slug}?m=fixture_b2`)).data;
  assert.equal(w.vod.title, 'Grey v Paul Roos');
  assert.equal(w.vod.duration, 1200);
  assert.match(w.vod.url, new RegExp('start=' + encodeURIComponent(s2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '&duration=1200'));
  assert.equal(w.matches.length, 2);
  const home = (await viewer.get('/api/public/home')).data;
  const titles = home.videos.map((v) => v.title);
  assert.ok(titles.includes('Grey v Shimla') && titles.includes('Grey v Paul Roos'), JSON.stringify(titles));
  assert.ok(titles.some((x) => /full stream/.test(x)));
  assert.equal(home.videos.find((v) => v.title === 'Grey v Paul Roos').match, 'fixture_b2');
  const ch = (await viewer.get('/api/public/c/schools-tv')).data;
  assert.equal(ch.streams[0].matches.length, 2);

  // clearing removes the match video, the recording stays
  assert.equal((await web.post(`/api/productions/${prod.id}/clips?team=${team}`, { fixture: 'fixture_b2', clear: true })).status, 200);
  assert.equal((await viewer.get(`/api/watch/${slug}`)).data.matches.length, 1);
  assert.equal((await viewer.get(`/api/watch/${slug}`)).data.videos.length, 1);
});

test('matches added to a stream by hand (another venue too) and cut one after another', async (t) => {
  const { cloud, web, team } = await site(t);
  const put = (type, id, data) => web.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  await put('venue', 'venue_one', { name: 'Field One' });
  await put('venue', 'venue_two', { name: 'Field Two' });
  await put('channel', 'channel_tv', { name: 'Schools TV' });
  await put('fixture', 'fixture_m1', { name: 'Alpha v Beta', sport: 'Rugby', startDate: '2026-10-17', startTime: '09:00', venue: 'venue_one' });
  await put('fixture', 'fixture_m2', { name: 'Gamma v Delta', sport: 'Rugby', startDate: '2026-10-17', startTime: '11:00', venue: 'venue_two' });
  const prod = (await cloud.store.list(team, 'production')).find((p) => (p.data.fixtures || []).some((r) => r.fixture === 'fixture_m1'));
  assert.equal((await put('production', prod.id, { ...prod.data, streamChannel: 'channel_tv' })).status, 200);
  const url = `/api/productions/${prod.id}/matches?team=${team}`;
  assert.equal((await web.post(url, { add: ['fixture_nope'] })).status, 404);
  const r = await web.post(url, { add: ['fixture_m2'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.fixtures.map((x) => x.fixture), ['fixture_m1', 'fixture_m2']);
  // editing the match at the other venue does not take it out again
  const m2 = await cloud.store.get('fixture_m2');
  await put('fixture', 'fixture_m2', { ...m2.data, startTime: '11:30' });
  await new Promise((r2) => setTimeout(r2, 200));
  assert.ok((await cloud.store.get(prod.id)).data.fixtures.some((x) => x.fixture === 'fixture_m2'), 'kept');
  // start match 1, then "next match" ends it where match 2 starts
  const clipUrl = `/api/productions/${prod.id}/clips?team=${team}`;
  const s1 = new Date(Date.now() - 3600e3).toISOString();
  assert.equal((await web.post(clipUrl, { fixture: 'fixture_m1', start: s1 })).status, 200);
  assert.equal((await web.post(clipUrl, { fixture: 'fixture_m2', start: 'now', endOthers: true })).status, 200);
  let clips = (await web.get(clipUrl)).data.clips;
  const c1 = clips.find((c) => c.fixture === 'fixture_m1'), c2 = clips.find((c) => c.fixture === 'fixture_m2');
  assert.equal(c1.end, c2.start, 'match 1 ends where match 2 starts');
  assert.ok(!c2.end);
  // the watch page's holding card shows the match running in the stream (1.19.0)
  const slug = (await cloud.store.get(prod.id)).data.streamSlug;
  const card = (await client(cloud.url).get('/api/watch/' + slug)).data.card;
  assert.equal(card.id, 'fixture_m2');
  assert.equal(card.running, true);
  assert.equal(card.teams.length, 2);
  // taking a match out removes its marks
  assert.equal((await web.post(url, { remove: ['fixture_m2'] })).status, 200);
  clips = (await web.get(clipUrl)).data.clips;
  assert.deepEqual(clips.map((c) => c.fixture), ['fixture_m1']);
  assert.ok(!(await cloud.store.get(prod.id)).data.fixtures.some((x) => x.fixture === 'fixture_m2'));
});

test('the watch page lists the stream’s matches: on now, still to come and finished (1.20.14)', async (t) => {
  const { cloud, web, team, mtx } = await site(t);
  const put = (type, id, data) => web.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  await put('venue', 'venue_one', { name: 'Demo Oval' });
  await put('channel', 'channel_tv', { name: 'Demo TV', access: 'Public' });
  for (const [id, n, tm] of [['fixture_l1', 'Alpha v Beta', '09:00'], ['fixture_l2', 'Gamma v Delta', '12:00'], ['fixture_l3', 'Alpha v Gamma', '15:00']])
    await put('fixture', id, { name: n, sport: 'Cricket', startDate: '2026-10-18', startTime: tm, venue: 'venue_one' });
  const prod = (await cloud.store.list(team, 'production')).find((p) => (p.data.fixtures || []).length === 3);
  assert.ok(prod, 'one production for the day');
  await put('production', prod.id, { ...prod.data, streamChannel: 'channel_tv', streamVisibility: 'Public' });
  const slug = (await cloud.store.get(prod.id)).data.streamSlug;
  const recStart = Date.now() - 4 * 3600e3;
  mtx.state.items = [{ name: 'live/' + slug, ready: true, readyTime: new Date(recStart).toISOString(), tracks: ['H264'], bytesReceived: 1, readers: [] }];
  mtx.state.recordings['live/' + slug] = [{ start: new Date(recStart).toISOString(), duration: 4 * 3600 - 60 }];
  await cloud.streaming.poll(); await cloud.streaming.pollVods();
  const p = await cloud.store.get(prod.id), iso = (ms) => new Date(ms).toISOString();
  await cloud.clips.set(p, 'fixture_l1', { start: iso(recStart + 60e3), end: iso(recStart + 2 * 3600e3) });
  await cloud.clips.set(p, 'fixture_l2', { start: iso(recStart + 2.2 * 3600e3) });
  const w = (await web.get('/api/watch/' + slug)).data;
  assert.deepEqual(w.lineup.map((m) => [m.id, !!m.current, !!m.done]), [['fixture_l1', false, true], ['fixture_l2', true, false], ['fixture_l3', false, false]]);
  assert.equal(w.card.id, 'fixture_l2', 'the card is the match on now');
  assert.ok(w.lineup[0].endedAt, 'a finished match says when it ended');
  assert.deepEqual(w.lineup[2].teams.map((x) => x.name), ['Alpha', 'Gamma']);
  assert.ok(w.matches.find((m) => m.fixture === 'fixture_l1').duration > 3600, 'its video length');
  // watching the finished one: the lineup is still there (no holding card)
  const v = (await web.get('/api/watch/' + slug + '?m=fixture_l1')).data;
  assert.equal(v.lineup.length, 3); assert.equal(v.vod.fixture, 'fixture_l1'); assert.ok(!v.card);
});
