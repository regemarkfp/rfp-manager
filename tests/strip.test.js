'use strict';
// Ruan's status strip (1.25.2): the match line from the match on air, the status text, colours, and the template file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot, client } = require('./helpers');

test('status strip: match line, status texts, colours', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('club', 'club_a', { name: 'South Africa', abbreviation: 'SA' }); await put('club', 'club_b', { name: 'Bangladesh', abbreviation: 'BAN' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Cricket' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Cricket' });
  await put('competition', 'comp_t', { name: 'T20I Series', sport: 'Cricket', primaryColor: '#221f4f', secondaryColor: '#3df25c' });
  await put('fixture', 'fixture_1', { sport: 'Cricket', team1: 'squad_a', team2: 'squad_b', competition: 'comp_t', name: '3rd T20', startDate: '2026-12-20' });
  await put('fixture', 'fixture_2', { sport: 'Cricket', team1: 'squad_b', team2: 'squad_a', startDate: '2026-12-21' });

  // nothing on air: the team's name
  let d = app.gfx.buildData('status_strip', {}, {}, team);
  assert.equal(d.line1, 'TEST ORG'); assert.equal(d.line2, '');

  await app.gfx.setFixture('fixture_1');
  d = app.gfx.buildData('status_weather', {}, {}, team);
  assert.equal(d.line1, 'SA v BAN - 3RD T20'); assert.equal(d.line2, 'PLAY SUSPENDED: INCLEMENT WEATHER');
  assert.equal(d.comp_color1, '#221f4f'); assert.equal(d.comp_color2, '#3df25c');   // the competition's colours
  assert.equal(app.gfx.buildData('status_drinks', {}, {}, team).line2, 'DRINKS BREAK');
  assert.equal(app.gfx.buildData('status_highlights', {}, {}, team).line2, 'HIGHLIGHTS');
  // typed in Graphics control wins
  assert.equal(app.gfx.buildData('status_strip', {}, { line2: 'BAD LIGHT' }, team).line2, 'BAD LIGHT');
  // a match without a competition: the dark grey box, no " - " part
  await app.gfx.setFixture('fixture_2');
  d = app.gfx.buildData('status_rain', {}, {}, team);
  assert.equal(d.line1, 'BAN v SA'); assert.equal(d.comp_color1, '#232323');
  // all six on one layer (they replace each other), in the Status group
  const cat = app.gfx.catalog.filter((g) => g.group === 'Status');
  assert.deepEqual(cat.map((g) => g.id), ['status_strip', 'status_weather', 'status_rain', 'status_lightning', 'status_drinks', 'status_highlights']);
  assert.ok(cat.every((g) => g.layer === 33 && g.template === 'strip'));
  assert.ok(fs.existsSync(path.join(__dirname, '../templates/rfp/strip.html')));
});
