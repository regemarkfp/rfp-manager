'use strict';
// 1.30.0: the home page's slideshow, background video and photos on the services
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('landing page: slideshow pictures, a background video (upload, ranges) and service photos', async (t) => {
  const cloud = await boot({ mode: 'cloud', allowSignup: true, publicName: 'RegemarkFP', siteAdmins: ['admin@example.com'], mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const admin = client(cloud.url);
  await admin.post('/api/auth/signup', { name: 'Site Admin', email: 'admin@example.com', password: 'correct horse' });
  await admin.post('/api/orgs', { name: 'RegemarkFP' });
  const cur = (await admin.get('/api/site/landing')).data;
  const put = await admin.put('/api/site/landing', { ...cur, image: 'img_a', slides: [{ image: 'img_b' }, 'img_c', { image: '' }, 'img_a'], slideSeconds: 99, video: 'javascript:alert(1)',
    services: [{ title: 'Streaming', text: 'Live', image: 'img_s1', image2: 'img_s2' }, { title: 'Photos', text: 'Stills', image: 'img_s3' }] });
  assert.equal(put.status, 200);
  assert.equal(put.data.slideSeconds, 20, 'kept between 3 and 20');
  assert.equal(put.data.video, '', 'only https:// or an uploaded video');
  let l = (await client(cloud.url).get('/api/public/landing')).data;
  assert.deepEqual(l.slides, ['img_a', 'img_b', 'img_c'], 'the background picture first, no repeats, no empties');
  assert.equal(l.services[0].image2, 'img_s2');
  assert.equal(l.services[1].image, 'img_s3');

  // a video: only site admins, only MP4 / WebM, served with byte ranges
  const body = Buffer.alloc(4096, 7);
  const up = (type, cookie) => fetch(cloud.url + '/api/site/hero-video', { method: 'POST', headers: { 'content-type': type, 'x-rfp': '1', cookie: cookie || '' }, body });
  assert.ok([401, 403].includes((await up('video/mp4')).status));
  assert.equal((await up('image/png', admin.cookie())).status, 415);
  const r = await up('video/mp4', admin.cookie());
  assert.equal(r.status, 200);
  const { url } = await r.json();
  assert.match(url, /^\/site-media\/hero-[a-z0-9]+\.mp4$/);
  assert.equal((await admin.put('/api/site/landing', { ...put.data, video: url })).data.video, url);
  l = (await client(cloud.url).get('/api/public/landing')).data;
  assert.equal(l.video, url);
  const g = await fetch(cloud.url + url, { headers: { range: 'bytes=0-99' } });
  assert.equal(g.status, 206);
  assert.equal(g.headers.get('content-type'), 'video/mp4');
  assert.equal((await g.arrayBuffer()).byteLength, 100);
  assert.equal((await fetch(cloud.url + '/site-media/..%2Fconfig.json')).status, 404);
  // a new upload replaces the old file
  const url2 = (await (await up('video/webm', admin.cookie())).json()).url;
  assert.match(url2, /\.webm$/);
  assert.equal((await fetch(cloud.url + url)).status, 404);
});
