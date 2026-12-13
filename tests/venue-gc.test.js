'use strict';
// Graphics control changes the venue of the match on air (1.25.1): saved on the match, the scorer's venue line and the
// graphics follow; only the team's venues; the home team's ground when it is cleared.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until, liveClient } = require('./helpers');

test('graphics control: change the venue of the match on air', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data, tm = team) => { const x = await c.put(`/api/docs/${type}/${id}?team=${tm}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  await put('venue', 'venue_home', { name: 'Home Park', city: 'Testville' });
  await put('venue', 'venue_oval', { name: 'Test Oval', city: 'Sampleton' });
  await put('club', 'club_a', { name: 'Alpha', defaultVenue: 'venue_home' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Cricket' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Cricket' });
  await put('fixture', 'fixture_1', { sport: 'Cricket', team1: 'squad_a', team2: 'squad_b', startDate: '2026-12-20', startTime: '10:00' });
  const other = (await c.post('/api/orgs', { name: 'Other Org' })).data.id;
  await put('venue', 'venue_else', { name: 'Elsewhere' }, other);

  const gc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_1', role: 'control' });
  await gc.send('rfp', 'onAir', { fixtureId: 'fixture_1' });
  await until(() => app.gfx.fixtureId === 'fixture_1', 3000, 'on air');
  await until(() => gc.state && gc.state.rfp.venue, 3000, 'venue in the state');
  assert.deepEqual(gc.state.rfp.venue, { id: '', name: '', home: 'Home Park' });
  assert.equal(gc.state.match.venue, 'Home Park');

  // the list: the team's venues
  await gc.send('rfp', 'venues', {});
  await until(() => gc.got.find((m) => m.type === 'rfpVenues'), 3000, 'venue list');
  assert.deepEqual(gc.got.find((m) => m.type === 'rfpVenues').venues.map((v) => v.name), ['Home Park', 'Test Oval']);

  await gc.send('rfp', 'setVenue', { venue: 'venue_oval' });
  assert.equal((await app.store.get('fixture_1')).data.venue, 'venue_oval');
  await until(() => gc.state.rfp.venue.id === 'venue_oval' && gc.state.match.venue === 'Test Oval', 3000, 'the match to follow');
  assert.equal(gc.state.match.city, 'Sampleton');
  assert.equal(app.gfx.buildData('venue_lt', {}, {}, team).line2, 'TEST OVAL, SAMPLETON');

  // another team's venue, a viewer
  await assert.rejects(gc.send('rfp', 'setVenue', { venue: 'venue_else' }), /Venue not found/);
  // cleared: the home team's ground again
  await gc.send('rfp', 'setVenue', { venue: '' });
  await until(() => gc.state.rfp.venue.id === '' && gc.state.match.venue === 'Home Park', 3000, 'back to the home ground');
  gc.close();
});
