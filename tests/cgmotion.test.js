'use strict';
// 1.61.0: CG Motion's own page on the website (/cg-motion), the online app inside the website (/cg-motion/app) and the
// newest release to download
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

async function withCgMotion(t) {
  const cloud = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://tv.example.com', publicName: 'RegemarkFP', siteAdmins: ['ruan@example.com'], mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const admin = client(cloud.url);
  await admin.post('/api/auth/signup', { name: 'Alex Demo', email: 'ruan@example.com', password: 'correct horse' });
  const prod = await admin.post('/api/software', { name: 'CG Motion', slug: 'cg-motion', tagline: 'Broadcast graphics, made easy', description: 'Design animated graphics.', visible: true });
  assert.equal(prod.status, 200, JSON.stringify(prod.data));
  const file = Buffer.from('MZ demo installer');
  const up = (await admin.post('/api/software/cg-motion/upload', { name: 'CG-Motion-Setup-1.16.1.exe', size: file.length })).data;
  assert.equal((await admin.put(`/api/software/cg-motion/upload/${up.upload}`, file, { 'content-type': 'application/octet-stream' })).status, 200);
  const rel = await admin.post('/api/software/cg-motion/release', { version: '1.16.1', notes: 'Faster renders.', uploads: [up.upload] });
  assert.equal(rel.status, 200, JSON.stringify(rel.data));
  return { cloud, admin };
}

test('CG Motion page: its own page and the online app, served as website pages that may frame the app', async (t) => {
  const { cloud } = await withCgMotion(t);
  const web = client(cloud.url);
  for (const p of ['/cg-motion', '/cg-motion/app']) {
    const r = await fetch(cloud.url + p);
    assert.equal(r.status, 200, p);
    assert.match(await r.text(), /\/js\/public\.js/);
    assert.match(r.headers.get('content-security-policy'), /frame-src[^;]*https:\/\/cg-motion\.vercel\.app/, 'the online app may be shown inside the page');
  }
  const own = await (await fetch(cloud.url + '/cg-motion')).text();
  assert.match(own, /<title>CG Motion – Broadcast graphics, made easy/);
  assert.match(own, /"@type":"SoftwareApplication"/, 'the app for search engines');
  assert.doesNotMatch(own, /"price":"199"/, 'no plan prices while the plans are off');
  // the page's data: the newest release and its download
  const p = (await web.get('/api/public/software/cg-motion')).data;
  assert.deepEqual([p.name, p.releases[0].version, p.canDownload], ['CG Motion', '1.16.1', true]);
  const a = p.releases[0].assets[0];
  assert.equal(a.platform, 'windows');
  const dl = await fetch(cloud.url + a.url);
  assert.equal(dl.status, 200);
  assert.equal(Buffer.from(await dl.arrayBuffer()).toString(), 'MZ demo installer');
  // the plans are off until they are switched on (the page shows prices only then)
  assert.equal((await web.get('/api/licenses/status/cg-motion')).data.enforce, false);
  // in the sitemap as /cg-motion
  assert.match(await (await fetch(cloud.url + '/sitemap.xml')).text(), /<loc>https:\/\/tv\.example\.com\/cg-motion<\/loc>/);
});
