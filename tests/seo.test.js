'use strict';
// 1.24.0: each public page carries its own title, description, preview picture and structured data; robots.txt and
// sitemap.xml; private pages say noindex
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

const http = require('node:http');
const getHost = (url, host) => new Promise((res, rej) => http.get(url, { headers: { host } }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => res(b)); }).on('error', rej));
const tag = (html, re) => { const m = html.match(re); return m ? m[1] : null; };
const jsonld = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

test('SEO: titles, previews, structured data, robots.txt, sitemap.xml', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicName: 'Demo Site', publicUrl: 'https://site.example', adminUrl: 'https://admin.site.example', siteAdmins: ['admin@example.com'], mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await admin.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  await put('club', 'club_a', { name: 'Alpha Lions' }); await put('club', 'club_b', { name: 'Beta Bulls' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Rugby' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Rugby' });
  await put('venue', 'venue_v', { name: 'Demo Park' });
  await put('competition', 'competition_c', { name: 'Test Cup', sport: 'Rugby', description: 'The cup of the season.', logo: 'img_cup' });
  await put('fixture', 'fixture_1', { sport: 'Rugby', competition: 'competition_c', team1: 'squad_a', team2: 'squad_b', startDate: day, startTime: '15:00', venue: 'venue_v' });
  const org = await app.store.get(team); await app.save(team, 'org', team, { ...org.data, publicMatches: true });
  await admin.post('/api/software', { name: 'CG Motion', tagline: 'Broadcast graphics for CasparCG' });

  const page = async (p, host) => { const r = await fetch(app.url + p, { headers: { accept: 'text/html', ...(host ? { host } : {}) } }); return { status: r.status, html: await r.text() }; };

  // home: site title, description, company + search box
  let { html } = await page('/');
  assert.match(tag(html, /<title>([^<]*)<\/title>/), /^Demo Site – /);
  assert.ok(tag(html, /<meta name="description" content="([^"]+)"/));
  assert.equal(tag(html, /<link rel="canonical" href="([^"]+)"/), 'https://site.example/');
  let g = jsonld(html);
  assert.ok(g.some((x) => [].concat(x['@type']).includes('Organization') && [].concat(x['@type']).includes('LocalBusiness')) && g.some((x) => x['@type'] === 'WebSite' && x.potentialAction));

  // a match: teams in the title, a preview picture, a SportsEvent
  ({ html } = await page('/match/fixture_1'));
  assert.match(tag(html, /<title>([^<]*)<\/title>/), /Alpha Lions vs Beta Bulls – Test Cup/);
  assert.equal(tag(html, /<meta property="og:image" content="([^"]+)"/), 'https://site.example/media/img_cup');
  assert.match(tag(html, /<meta property="og:description" content="([^"]+)"/), /Demo Park/);
  const ev = jsonld(html).find((x) => x['@type'] === 'SportsEvent');
  assert.equal(ev.homeTeam.name, 'Alpha Lions'); assert.equal(ev.location.name, 'Demo Park'); assert.equal(ev.startDate, `${day}T15:00:00+02:00`);
  assert.equal(html.match(/<title>/g).length, 1, 'one title');

  // a team page, the competition, an app with its plans in rand
  ({ html } = await page('/team/competition_c'));
  assert.match(tag(html, /<title>([^<]*)<\/title>/), /Test Cup/);
  assert.match(tag(html, /<meta name="description" content="([^"]+)"/), /cup of the season/);
  ({ html } = await page('/software/cg-motion'));
  const appLd = jsonld(html).find((x) => x['@type'] === 'SoftwareApplication');
  assert.equal(appLd.name, 'CG Motion'); assert.ok(appLd.offers.some((o) => o.price === '199' && o.priceCurrency === 'ZAR'));

  // private pages, unknown things
  ({ html } = await page('/account/licences'));
  assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">') && !html.includes('rel="canonical"'));
  ({ html } = await page('/match/fixture_nope'));
  assert.ok(html.includes('noindex'));

  // a nasty name can't break out of the tags
  await put('club', 'club_a', { name: 'Alpha "</title><script>x</script>' });
  await new Promise((r) => setTimeout(r, 50));
  const fresh = await page('/team/club_a');
  assert.ok(!fresh.html.includes('<script>x</script>'));

  // robots.txt and the sitemap
  let txt = await getHost(app.url + '/robots.txt', 'site.example');
  assert.match(txt, /Disallow: \/api\//); assert.match(txt, /Sitemap: https:\/\/site.example\/sitemap.xml/);
  assert.equal((await getHost(app.url + '/robots.txt', 'admin.site.example')).trim(), 'User-agent: *\nDisallow: /', 'the Studio address stays out of search');
  const r = await fetch(app.url + '/sitemap.xml');
  assert.match(r.headers.get('content-type'), /xml/);
  txt = await r.text();
  for (const u of ['https://site.example/', 'https://site.example/match/fixture_1', 'https://site.example/team/competition_c', 'https://site.example/team/squad_a', 'https://site.example/software/cg-motion']) assert.ok(txt.includes(`<loc>${u}</loc>`), u);
});
