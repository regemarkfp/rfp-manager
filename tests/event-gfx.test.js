'use strict';
// Event graphics (1.40.0): a production that is not a match (corporate event, conference …) goes on air with its own
// lower thirds, status strip and full screen, in its colours and logos; Graphics control saves its look and speakers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Schema = require('../shared/schema');
const { boot, client, until, liveClient } = require('./helpers');

test('event graphics: set a production on air, its look, speakers and graphics', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('club', 'club_a', { name: 'Alpha' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Cricket' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Cricket' });
  await put('fixture', 'fixture_1', { sport: 'Cricket', team1: 'squad_a', team2: 'squad_b', startDate: '2026-12-20' });
  await put('production', 'production_ev', { name: 'Sample Summit', type: 'Corporate', date: '2026-12-20', gfxColor1: '#14213d', gfxColor2: '#fca311', gfxPeople: [{ name: 'Jordan Example', title: 'Chief Executive' }] });

  // which types have event graphics
  assert.equal(Schema.eventGfx('Other'), true); assert.equal(Schema.eventGfx('Corporate'), true);
  assert.equal(Schema.eventGfx('Sport'), false); assert.equal(Schema.eventGfx('Religion'), false); assert.equal(Schema.eventGfx('E-Sports'), false); assert.equal(Schema.eventGfx(''), false);
  assert.ok(Schema.ENTITIES.production.fields.filter((f) => f.group === 'Graphics').every((f) => f.when({ type: 'Other' }) && !f.when({ type: 'Sport' })));

  // a match on air, then the event: the match goes off air
  await app.gfx.setFixture('fixture_1');
  await app.gfx.setEvent('production_ev');
  assert.equal(app.gfx.fixtureId, null); assert.equal(app.gfx.eventId, 'production_ev');
  assert.equal((await c.get('/api/me')).data.machine.onAirEvent, 'production_ev');

  // the graphics in the event's look
  let d = app.gfx.buildData('event_lt', {}, { line1: 'Jordan Example', line2: 'Chief Executive' }, team);
  assert.equal(d.layout, 'lt'); assert.equal(d.line1, 'Jordan Example'); assert.equal(d.event_color1, '#14213d'); assert.equal(d.event_color2, '#fca311');
  assert.equal(d.comp_color1, '#14213d'); assert.equal(d.event_text2, '#111111');
  d = app.gfx.buildData('event_strip', {}, { line2: 'STARTING SOON' }, team);
  assert.equal(d.line1, 'SAMPLE SUMMIT'); assert.equal(d.line2, 'STARTING SOON'); assert.equal(d.comp_color1, '#14213d'); assert.equal(d.comp_color2, '#fca311');
  d = app.gfx.buildData('event_fs', {}, {}, team);
  assert.equal(d.layout, 'fs'); assert.equal(d.title, 'Sample Summit');
  const cat = app.gfx.catalog.filter((g) => g.group === 'Event');
  assert.deepEqual(cat.map((g) => [g.id, g.template, g.layer]), [['event_lt', 'event', 30], ['event_strip', 'strip', 33], ['event_fs', 'event', 40]]);
  assert.ok(fs.existsSync(path.join(__dirname, '../templates/rfp/event.html')));

  // Graphics control: the event in the state, its look and speakers saved on the production
  const gc = await liveClient(app, { cookie: c.cookie(), role: 'control' });
  await until(() => gc.state && gc.state.rfp.event, 3000, 'the event in the state');
  assert.equal(gc.state.rfp.event.name, 'Sample Summit');
  assert.deepEqual(gc.state.rfp.event.people, [{ name: 'Jordan Example', title: 'Chief Executive' }]);
  await gc.send('rfp', 'eventSave', { gfxName: 'Summit 2026', gfxColor2: '#e63946', gfxLogo: '/media/img_notreal1', gfxColor1: 'red', gfxPeople: [{ name: 'Jordan Example', title: 'CEO' }, { name: 'Sam Sample', title: '' }, { name: '', title: '' }], gfxStrips: ['Networking'] });
  const p = (await app.store.get('production_ev')).data;
  assert.equal(p.gfxName, 'Summit 2026'); assert.equal(p.gfxColor2, '#e63946'); assert.equal(p.gfxColor1, ''); assert.equal(p.gfxLogo, 'img_notreal1');
  assert.deepEqual(p.gfxPeople, [{ name: 'Jordan Example', title: 'CEO' }, { name: 'Sam Sample', title: '' }]);
  assert.deepEqual(p.gfxStrips, [{ text: 'Networking' }]);
  assert.equal(p.name, 'Sample Summit'); assert.equal(p.type, 'Corporate');
  await until(() => gc.state.rfp.event.name === 'Summit 2026' && gc.state.rfp.event.color2 === '#e63946', 3000, 'the state to follow');
  assert.deepEqual(gc.state.rfp.event.strips, ['Networking']);
  d = app.gfx.buildData('event_strip', {}, {}, team);
  assert.equal(d.line1, 'SUMMIT 2026'); assert.equal(d.comp_color1, '#232323'); assert.equal(d.comp_color2, '#e63946');

  // off air from Graphics control; a match on air takes the event off air
  await gc.send('rfp', 'onAirEvent', { productionId: '' });
  assert.equal(app.gfx.eventId, null);
  await gc.send('rfp', 'onAirEvent', { productionId: 'production_ev' });
  assert.equal(app.gfx.eventId, 'production_ev');
  await gc.send('rfp', 'onAir', { fixtureId: 'fixture_1' });
  await until(() => app.gfx.fixtureId === 'fixture_1', 3000, 'the match on air');
  assert.equal(app.gfx.eventId, null);
  await assert.rejects(gc.send('rfp', 'eventSave', { gfxName: 'X' }), /Put an event on air first/);
  gc.close();
});
