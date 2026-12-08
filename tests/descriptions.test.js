'use strict';
// Descriptions (1.17.3): a match's own description, else its competition's, on the website's match cards and match centre,
// and the competition's on its page.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('match and competition descriptions on the website', async (t) => {
  const app = await boot({ mode: 'cloud', allowSignup: true, publicUrl: 'https://site.example', mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Test Admin', email: 'admin@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Test Org' })).data.id;
  const put = async (type, id, data) => { const x = await admin.put(`/api/docs/${type}/${id}?team=${team}`, { data }); assert.equal(x.status, 200, JSON.stringify(x.data)); };
  const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  await put('club', 'club_a', { name: 'Alpha' }); await put('club', 'club_b', { name: 'Beta' });
  await put('squad', 'squad_a', { club: 'club_a', sport: 'Rugby' }); await put('squad', 'squad_b', { club: 'club_b', sport: 'Rugby' });
  await put('competition', 'competition_c', { name: 'Test Cup', sport: 'Rugby', description: 'The cup of the season.' });
  await put('fixture', 'fixture_1', { sport: 'Rugby', competition: 'competition_c', team1: 'squad_a', team2: 'squad_b', startDate: day, startTime: '15:00' });
  await put('fixture', 'fixture_2', { sport: 'Rugby', competition: 'competition_c', team1: 'squad_b', team2: 'squad_a', startDate: day, startTime: '17:00', description: 'The return match.' });
  const org = await app.store.get(team); await app.save(team, 'org', team, { ...org.data, publicMatches: true });
  const fan = client(app.url);
  const up = (await fan.get('/api/public/home')).data.matches.upcoming;
  assert.equal(up.find((m) => m.id === 'fixture_1').description, 'The cup of the season.');       // from the competition
  assert.equal(up.find((m) => m.id === 'fixture_2').description, 'The return match.');            // its own
  assert.equal((await fan.get('/api/public/team/competition_c')).data.description, 'The cup of the season.');
  assert.equal((await fan.get('/api/public/match/fixture_2')).data.description, 'The return match.');
});
