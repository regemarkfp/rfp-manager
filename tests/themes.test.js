'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { boot, client, until } = require('./helpers');
const fakeMongo = require('./fake-mongo');

// 1.21.0: a theme is a folder of templates loaded on the website; the PC that uses it copies it and makes its graphics.
const TPL = '<!doctype html><html><head><meta name="rfp-fields" content="teamA_name, title"><script src="lib/run.js"></script></head><body><div data-f="teamA_name"></div><div data-f="title"></div></body></html>';

test('theme folders: loaded on the website, copied by the PC that uses the theme, archived and deleted', async (t) => {
  const cloud = await boot({ mode: 'cloud', allowSignup: true, themesDir: fs.mkdtempSync(path.join(os.tmpdir(), 'rfp-themes-')), mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => cloud.stop());
  const web = client(cloud.url);
  await web.post('/api/auth/signup', { name: 'Demo Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await web.post('/api/orgs', { name: 'Demo Sport' })).data.id;
  const key = (await web.post('/api/keys', { name: 'OB truck' })).data.key;

  // ---- load a folder (dropped as one folder: its contents are the theme)
  const st = await web.post(`/api/themes/upload?team=${team}`, { name: 'Demo League' });
  assert.equal(st.status, 200, JSON.stringify(st.data));
  const put = (up, p, body) => fetch(`${cloud.url}/api/themes/upload/${up}?team=${team}&path=${encodeURIComponent(p)}`, { method: 'PUT', headers: { cookie: web.cookie(), 'x-rfp': '1' }, body });
  assert.equal((await put(st.data.upload, 'Demo/scorebar.html', TPL)).status, 200);
  assert.equal((await put(st.data.upload, 'Demo/lower_third.html', TPL)).status, 200);
  assert.equal((await put(st.data.upload, 'Demo/batter_lt.html', TPL)).status, 200);     // named after one graphic (1.21.13)
  assert.equal((await put(st.data.upload, 'Demo/lib/run.js', 'window.x=1')).status, 200);
  assert.equal((await put(st.data.upload, '../evil.html', 'x')).status, 400, 'no paths out of the theme');
  const done = await web.post(`/api/themes/upload/${st.data.upload}/done?team=${team}`, {});
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.deepEqual(done.data.templates, ['batter_lt', 'lower_third', 'scorebar']);
  const thId = done.data.theme.id;
  assert.equal(done.data.theme.data.templateFolder, 'demo-league');
  assert.deepEqual(done.data.theme.data.files.map((f) => f.path), ['batter_lt.html', 'lib/run.js', 'lower_third.html', 'scorebar.html']);
  // a preview in the Studio for team members only
  assert.equal((await web.get(`/themefiles/${thId}/scorebar.html`)).status, 200);
  assert.equal((await client(cloud.url).get(`/themefiles/${thId}/scorebar.html`)).status, 403);

  // ---- a PC whose team uses the theme by default copies it into its template folder and makes the graphics
  const org = (await web.get('/api/docs?team=' + team)).data.docs.find((d) => d.type === 'org');
  await web.put(`/api/docs/org/${team}?team=${team}`, { data: { ...org.data, defaultTheme: thId } });
  const tdir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfp-casparcg-'));
  const pc = await boot({ syncSeconds: 2, templatesPath: tdir });
  t.after(() => pc.stop());
  const c = client(pc.url);
  assert.equal((await c.post('/api/setup/link', { url: cloud.url, key })).status, 200);
  await until(async () => (await pc.store.get(thId)) && pc.gfx.activeTheme() && pc.gfx.activeTheme().id === thId, 6000, 'the theme to reach the PC');
  await pc.themeSync.run();
  assert.equal(fs.readFileSync(path.join(tdir, 'demo-league', 'scorebar.html'), 'utf8'), TPL);
  assert.ok(fs.existsSync(path.join(tdir, 'demo-league', 'lib', 'run.js')));
  const gfxOf = async () => (await pc.store.list(team, 'graphic')).filter((g) => !g.deleted && g.data.theme === thId);
  await until(async () => (await gfxOf()).length === 1, 3000, 'a graphic per template');
  const sb = (await gfxOf()).find((g) => g.data.template === 'demo-league/lower_third');
  assert.equal(sb.data.fields.find((f) => f.key === 'teamA_name').value, '{teamA_name}', 'linked to the live value of the same name');
  await pc.themeSync.run();
  assert.equal((await gfxOf()).length, 1, 'made once; scorebar is named like a built-in template: no graphic of its own (1.21.2)');

  // ---- the built-in graphics are hidden, except the ones whose template the theme holds (they play the theme's file);
  // the theme's own are listed
  const cat = pc.gfx.publicCatalog();
  const bug = cat.find((g) => g.id === 'scorebug');
  assert.ok(!bug.hidden && bug.template === 'demo-league/scorebar', 'the score bug plays the theme\'s scorebar.html');
  const bat = cat.find((g) => g.id === 'batter_lt');
  assert.ok(!bat.hidden && bat.template === 'demo-league/batter_lt', 'a file named after a graphic replaces just that graphic (1.21.13)');
  assert.equal(cat.find((g) => g.id === 'bowler_lt').template, 'rfp/lowerthird', 'the other lower thirds keep theirs');
  assert.ok(cat.filter((g) => !g.user && g.template.startsWith('rfp/')).every((g) => g.hidden), 'the other built-in graphics hidden');
  assert.ok(cat.some((g) => g.user && !g.hidden && g.template === 'demo-league/lower_third'));

  // ---- archive one template: out of Graphics control
  await pc.save(team, 'graphic', sb.id, { ...sb.data, archived: true });
  assert.ok(pc.gfx.publicCatalog().find((g) => g.id === 'tpl_' + sb.id).hidden);

  // ---- delete a template on the website: its file and graphics go, the PC drops its copy of the file
  await until(async () => (await web.get('/api/docs?team=' + team)).data.docs.some((d) => d.type === 'graphic' && d.data.template === 'demo-league/lower_third'), 6000, 'the PC\'s graphics to reach the website');
  const del = await web.del(`/api/themes/${thId}/file?team=${team}&path=lower_third`);
  assert.equal(del.status, 200, JSON.stringify(del.data));
  assert.deepEqual(del.data.templates, ['batter_lt', 'scorebar']);
  assert.ok(!(await web.get('/api/docs?team=' + team)).data.docs.some((d) => d.type === 'graphic' && !d.deleted && d.data.template === 'demo-league/lower_third'));
  await until(async () => { const d = await pc.store.get(thId); return d && d.data.files.length === 3; }, 6000, 'the smaller theme to reach the PC');
  await pc.themeSync.run();
  assert.ok(!fs.existsSync(path.join(tdir, 'demo-league', 'lower_third.html')));

  // ---- delete the theme: record, graphics and files go, and the PC removes its folder
  assert.equal((await web.del(`/api/themes/${thId}?team=${team}`)).status, 200);
  assert.equal((await web.get(`/themefiles/${thId}/scorebar.html`)).status, 404);
  await until(async () => { const d = await pc.store.get(thId); return !d || d.deleted; }, 6000, 'the deletion to reach the PC');
  await pc.themeSync.run();
  assert.ok(!fs.existsSync(path.join(tdir, 'demo-league')), 'the PC\'s copy is gone');
});
