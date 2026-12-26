'use strict';
// 1.56.0: the website's live graphics demo (/demo) – the page, its invented match data and the templates it plays
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('graphics demo: the page, its data and the templates it uses', async () => {
  const cloud = await boot({ mode: 'cloud', publicUrl: 'https://tv.example.com', publicName: 'RegemarkFP', mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  try {
    const c = client(cloud.url);
    const page = await c.get('/demo');
    assert.equal(page.status, 200);
    assert.match(String(page.data), /\/js\/demo\.js/);
    const d = (await c.get('/demo/data.json')).data;
    assert.deepEqual(Object.keys(d.sports), ['rugby', 'football', 'netball', 'basketball', 'cricket']);
    for (const [key, s] of Object.entries(d.sports)) {
      if (key === 'cricket') {   // 1.60.0: a T20 innings scored by the real engine, and the batters still to come
        const bar = Object.assign({}, s.base, s.gfx.find((g) => g.id === 'scorebug').data);
        assert.match(bar.score, /^\d+\/\d+$/); assert.equal(bar.overs, '8'); assert.ok(bar.striker_name && bar.bowler_name && s.order.length >= 5);
      } else assert.ok(s.base.teamA_name && s.base.scoreA !== undefined && s.base.match_line, key + ': a match to show');
      assert.ok(s.gfx.some((g) => g.kind === 'bug') && s.gfx.some((g) => g.kind === 'wipe'), key + ': a score bug and a wipe');
      for (const g of s.gfx) {
        assert.ok(fs.existsSync(path.join(__dirname, '..', 'templates', g.template + '.html')), `${key}: template ${g.template}`);
        assert.equal((await c.get('/demo/gfx/' + g.template + '.html')).status, 200, 'the website serves ' + g.template);
      }
    }
    // 1.61.1: the files a graphic loads come from the website too (never through a production PC), and nothing outside templates/
    assert.equal((await c.get('/demo/gfx/rfp/lib/rfp-slant.css')).status, 200);
    assert.notEqual((await c.get('/demo/gfx/%2e%2e/package.json')).status, 200);
    // invented people only (DESIGN.md: demo data is always made up)
    assert.match(JSON.stringify(d), /ALEX DEMO|Alex Demo/);
    assert.doesNotMatch(JSON.stringify(d), /@(?!example\.com)[\w-]+\.\w+/);
  } finally { await cloud.stop(); }
});
