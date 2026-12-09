'use strict';
// vMix Data Sources (1.9.8): JSON tables vMix can read, so a vMix GT title shows RFP Manager's data
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until, seed, liveClient, PNG } = require('./helpers');

async function world(t) {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
  const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
  await seed(c, team);
  const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
  for (const k of ['a', 'b']) {
    for (let i = 1; i <= 11; i++) await put('player', `player_${k}${i}x`, { name: k === 'a' ? 'Alpha' : 'Beta', surname: 'Player' + i });
    await put('squad', `squad_cr_${k}`, { club: k === 'a' ? 'club_che' : 'club_bul', sport: 'Cricket', ageGroup: '1st XI', players: Array.from({ length: 11 }, (_, i) => ({ number: String(i + 1), player: `player_${k}${i + 1}x`, captain: i === 0 })) });
  }
  await put('fixture', 'fixture_cric', { sport: 'Cricket', team1: 'squad_cr_a', team2: 'squad_cr_b', startDate: '2026-10-11', startTime: '10:00', venue: 'venue_toyota', competition: 'comp_cc' });
  return { app, c, team, put };
}
const get = async (app, p) => { const r = await fetch(app.url + p); return { status: r.status, data: await r.json(), cache: r.headers.get('cache-control') }; };

test('vMix data sources: index, values, list, teams, graphic rows, on air', async (t) => {
  const { app, c, team, put } = await world(t);
  app.config.builtInGraphics = true;       // 1.21.0: the built-in graphics are hidden unless switched on
  const logo = (await c.post(`/api/images?team=${team}&name=Cheetahs.png`, PNG, { 'content-type': 'image/png' })).data.doc;
  await put('club', 'club_che', { name: 'Toyota Cheetahs', graphicName: 'Cheetahs', abbreviation: 'CHE', primaryColor: '#ff8a00', image: logo.id });
  const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_cric', role: 'stats' });
  const ctl = await liveClient(app, { cookie: c.cookie(), role: 'control' });
  t.after(() => { sc.close(); ctl.close(); });
  await until(() => app.gfx.fixtureId === 'fixture_cric' && sc.state && sc.state.match.teamA.name === 'Cheetahs', 3000, 'match on air');
  const A = sc.state.match.teamA.players, B = sc.state.match.teamB.players;
  await sc.send('score', 'startInnings', { battingTeam: 'A' });
  await sc.send('score', 'striker', { id: A[0].id }); await sc.send('score', 'nonStriker', { id: A[1].id }); await sc.send('score', 'bowler', { id: B[10].id });
  await sc.send('score', 'ball', { runs: 4, boundary: true });

  // the index: a table of addresses (vMix can read it too)
  let r = await get(app, '/live/api/vmix');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data) && r.data.find((x) => x.name === 'values').url.endsWith('/live/api/vmix/values'));
  assert.equal(r.cache, 'no-store');
  // every live value in one row; pictures as full addresses
  r = await get(app, '/live/api/vmix/values');
  assert.equal(r.data.length, 1);
  const v = r.data[0];
  assert.equal(v.teamA_name, 'Cheetahs');
  assert.equal(v.score, '4/0');
  assert.equal(v.teamA_logo, app.url + '/media/' + logo.id);
  assert.ok(Object.values(v).every((x) => typeof x === 'string'));
  // fewer columns: ?keys= in that order, ?only= by prefix
  assert.deepEqual(Object.keys((await get(app, '/live/api/vmix/values?keys=score,teamA_name,nope')).data[0]), ['score', 'teamA_name', 'nope']);
  assert.ok(Object.keys((await get(app, '/live/api/vmix/values?only=teamB_')).data[0]).every((k) => k.startsWith('teamB_')));
  // the file on this PC instead of an address
  const local = (await get(app, '/live/api/vmix/values?keys=teamA_logo&images=file')).data[0].teamA_logo;
  assert.ok(!local.startsWith('http') && /cheetahs_\w{8}\.png$/i.test(local));
  // linked to a website: pictures from the website server (1.17.1); ?images=local keeps this PC's address
  const before = app.config.cloud;
  app.config.cloud = { ...(before || {}), url: 'https://site.example.com/' };
  assert.equal((await get(app, '/live/api/vmix/values?keys=teamA_logo')).data[0].teamA_logo, 'https://site.example.com/media/' + logo.id);
  assert.equal((await get(app, '/live/api/vmix/values?keys=teamA_logo&images=local')).data[0].teamA_logo, app.url + '/media/' + logo.id);
  app.config.cloud = before;
  // one row per value
  r = await get(app, '/live/api/vmix/list');
  assert.deepEqual(Object.keys(r.data[0]), ['key', 'value', 'group']);
  assert.equal(r.data.find((x) => x.key === 'teamA_name').value, 'Cheetahs');
  // the two teams as two rows with the same columns
  r = await get(app, '/live/api/vmix/teams');
  assert.deepEqual(r.data.map((x) => [x.team, x.name, x.short]), [['A', 'Cheetahs', 'CHE'], ['B', 'Bulls', 'BUL']]);
  assert.deepEqual(Object.keys(r.data[0]), Object.keys(r.data[1]));
  // every graphic with its addresses
  r = await get(app, '/live/api/vmix/graphics');
  const bc = r.data.find((g) => g.id === 'batting_card');
  assert.ok(bc && bc.rows.endsWith('/live/api/vmix/rows/batting_card') && bc.kind === 'fs');
  // a graphic, one row; its numbered lines as rows
  r = await get(app, '/live/api/vmix/graphic/scorebug');
  assert.deepEqual([r.data.length, r.data[0].graphic_id, r.data[0].onair, r.data[0].score], [1, 'scorebug', '0', '4/0']);
  assert.equal(r.data[0].layout, undefined);
  r = await get(app, '/live/api/vmix/rows/batting_card');
  assert.ok(r.data.length >= 2);
  assert.deepEqual([r.data[0].row, r.data[0].name, r.data[0].runs], ['1', 'PLAYER1', '4']);
  assert.deepEqual(Object.keys(r.data[0]), Object.keys(r.data[1]));
  r = await get(app, '/live/api/vmix/rows/batting_card?rows=nothing');
  assert.equal(r.status, 404);
  assert.match(r.data.error || JSON.stringify(r.data), /there are: /);
  assert.equal((await get(app, '/live/api/vmix/graphic/no_such_graphic')).status, 400);
  // on air: follows what Graphics control takes, with the same parameters
  r = await get(app, '/live/api/vmix/onair/lt');
  assert.deepEqual([r.data.length, r.data[0].onair, r.data[0].graphic_id], [1, '0', '']);
  await ctl.send('gfx', 'show', { id: 'batter_lt', params: { playerId: A[0].id }, overrides: { line2: 'FIRST BOUNDARY' } });
  await until(() => app.gfx.onAirList().some((e) => e.graphicId === 'batter_lt'), 3000, 'lower third on air');
  r = await get(app, '/live/api/vmix/onair/lt');
  assert.deepEqual([r.data[0].onair, r.data[0].graphic_id, r.data[0].line1, r.data[0].line2], ['1', 'batter_lt', 'PLAYER1', 'FIRST BOUNDARY']);
  r = await get(app, '/live/api/vmix/graphic/batter_lt');
  assert.deepEqual([r.data[0].onair, r.data[0].line2], ['1', 'FIRST BOUNDARY']);
  r = await get(app, '/live/api/vmix/graphic/batter_lt?playerId=' + encodeURIComponent(A[1].id));   // asked for someone else: not the one on air
  assert.notEqual(r.data[0].line2, 'FIRST BOUNDARY');
  r = await get(app, '/live/api/vmix/onair');
  assert.ok(r.data.some((e) => e.graphic_id === 'batter_lt' && e.kind === 'lt'));
  assert.equal((await get(app, '/live/api/vmix/onair/nope')).status, 404);
  assert.equal((await get(app, '/live/api/vmix/nope')).status, 404);

  // the screen key (needed from another machine, as for Companion) is carried on in the addresses of the index
  const k = app.config.outputKey;
  assert.ok(k);
  const keyed = await get(app, '/live/api/vmix?key=' + encodeURIComponent(k));
  assert.ok(keyed.data.every((x) => x.url.endsWith('?key=' + encodeURIComponent(k))));
});

test('vMix data sources: a sport line-up as rows (its own list comes first)', async (t) => {
  const { app, c } = await world(t);
  await app.gfx.setFixture('fixture_one');
  const l = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_one', role: 'sport' });
  t.after(() => l.close());
  await until(() => l.state && l.state.sport.setup, 3000, 'sport session');
  let r = await get(app, '/live/api/vmix/rows/sport_lineup_fs?team=A');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.data[0]), ['row', 'number', 'name', 'fullname', 'position']);
  assert.equal(r.data[0].number, '10');
  // the match statistics are rows too, when asked for
  r = await get(app, '/live/api/vmix/rows/sport_lineup_fs?rows=stat');
  assert.deepEqual(Object.keys(r.data[0]), ['row', 'label', 'a', 'b']);
  assert.ok(r.data.length > 5);
});

test('vMix data sources: any match, every match, tournaments and their log tables', async (t) => {
  const { app, c, team, put } = await world(t);
  await put('fixture', 'fixture_two', { sport: 'Rugby', competition: 'comp_cc', team1: 'squad_bul', team2: 'squad_che', startDate: '2026-10-03', startTime: '15:00', venue: 'venue_toyota', status: 'Completed' });
  // a finished match as the scorer leaves it (its result is the scorer's, not editable through the API)
  app.cache.get('fixture_two').data.result = { kind: 'timed', started: true, finished: true, a: 24, b: 17, text: '24 – 17', period: 'Full time', status: 'BULLS WIN', winner: 0, teams: ['Bulls', 'Cheetahs'] };
  // the cricket match is on air
  const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_cric', role: 'stats' });
  t.after(() => sc.close());
  await until(() => app.gfx.fixtureId === 'fixture_cric' && sc.state && sc.state.match.teamA.name === 'Cheetahs', 3000, 'cricket on air');

  // every match: one row each, the same columns, by date
  let r = await get(app, '/live/api/vmix/matches');
  assert.deepEqual(r.data.map((m) => m.id), ['fixture_two', 'fixture_one', 'fixture_cric']);
  assert.ok(r.data.every((m) => JSON.stringify(Object.keys(m)) === JSON.stringify(Object.keys(r.data[0]))));
  const two = r.data[0];
  assert.deepEqual([two.teamA_name, two.teamB_short, two.scoreA, two.scoreB, two.score, two.winner, two.finished, two.status], ['Bulls', 'CHE', '24', '17', '24 – 17', 'Bulls', '1', 'Completed']);
  assert.equal(r.data.find((m) => m.id === 'fixture_cric').onair, '1');
  assert.ok(two.values.endsWith('/live/api/vmix/match/fixture_two'));
  // filters
  assert.deepEqual((await get(app, '/live/api/vmix/matches?status=completed')).data.map((m) => m.id), ['fixture_two']);
  assert.deepEqual((await get(app, '/live/api/vmix/matches?sport=cricket')).data.map((m) => m.id), ['fixture_cric']);
  assert.deepEqual((await get(app, '/live/api/vmix/matches?from=2026-10-04&to=2026-10-10')).data.map((m) => m.id), ['fixture_one']);
  assert.deepEqual((await get(app, '/live/api/vmix/matches?team=club_bul&limit=1')).data.map((m) => m.id), ['fixture_two']);

  // any match, not only the one on air: the same values a graphic would get
  r = await get(app, '/live/api/vmix/match/fixture_one');
  assert.deepEqual([r.data[0].teamA_name, r.data[0].teamB_name, r.data[0].sport_name], ['CHEETAHS', 'BULLS', 'RUGBY']);
  assert.deepEqual((await get(app, '/live/api/vmix/values?match=fixture_one&keys=teamA_short')).data, [{ teamA_short: 'CHE' }]);
  r = await get(app, '/live/api/vmix/match/fixture_one/teams');
  assert.deepEqual(r.data.map((x) => x.short), ['CHE', 'BUL']);
  r = await get(app, '/live/api/vmix/match/fixture_one/rows/sport_lineup_fs?team=A');
  assert.equal(r.data[0].number, '10');
  r = await get(app, '/live/api/vmix/match/fixture_one/graphic/sport_lineup_fs');
  assert.deepEqual([r.data[0].onair, r.data[0].team_name], ['0', 'CHEETAHS']);
  // the one on air is still the default
  assert.equal((await get(app, '/live/api/vmix/values?keys=teamA_name')).data[0].teamA_name, 'Cheetahs');
  assert.equal((await get(app, '/live/api/vmix/match/onair?keys=teamA_name')).data[0].teamA_name, 'Cheetahs');
  assert.equal((await get(app, '/live/api/vmix/match/nope')).status, 404);
  assert.equal((await get(app, '/live/api/vmix/values?match=comp_cc')).status, 404);

  // tournaments
  r = await get(app, '/live/api/vmix/tournaments');
  const cc = r.data.find((x) => x.id === 'comp_cc');
  assert.deepEqual([cc.name, cc.season, cc.matches, cc.played], ['Carling Currie Cup', '2026', '3', '1']);
  assert.ok(cc.standings_url.endsWith('/live/api/vmix/tournament/comp_cc/standings'));
  assert.deepEqual((await get(app, '/live/api/vmix/tournament/comp_cc')).data.map((m) => m.id), ['fixture_two', 'fixture_one', 'fixture_cric']);
  r = await get(app, '/live/api/vmix/tournament/comp_cc/standings');
  assert.deepEqual(r.data.map((x) => [x.pos, x.name, x.short, x.P, x.W, x.L, x.PD, x.Pts]), [['1', 'Bulls', 'BUL', '1', '1', '0', '+7', '4'], ['2', 'Cheetahs', 'CHE', '0', '0', '0', '0', '0'], ['3', 'Bulls', 'BUL', '0', '0', '0', '0', '0'], ['4', 'Cheetahs', 'CHE', '1', '0', '1', '-7', '0']]);   // teams with matches still to come are in the log on nothing (1.17.8)
  r = await get(app, '/live/api/vmix/tournament/comp_cc/live');
  assert.deepEqual([r.data[0].match_id, r.data[0].onair, r.data[0].teamA_name], ['fixture_cric', '1', 'Cheetahs']);
  assert.equal((await get(app, '/live/api/vmix/tournament/nope')).status, 404);
  assert.ok((await get(app, '/live/api/vmix')).data.some((x) => x.name === 'tournaments'));
  // every match of the tournament, a row each with every value of that match (1.11.6): pick the row in vMix
  r = await get(app, '/live/api/vmix/tournament/comp_cc/all');
  assert.deepEqual(r.data.map((x) => [x.row, x.match_id, x.match_onair]), [['1', 'fixture_two', '0'], ['2', 'fixture_one', '0'], ['3', 'fixture_cric', '1']]);
  assert.ok(r.data.every((x) => JSON.stringify(Object.keys(x)) === JSON.stringify(Object.keys(r.data[0]))), 'the same columns on every row');
  assert.deepEqual(r.data.map((x) => x.teamA_name), ['BULLS', 'CHEETAHS', 'Cheetahs']);
  assert.equal(r.data[0].match_score, '24 – 17');
  assert.deepEqual(r.data[1].teamA_name, (await get(app, '/live/api/vmix/match/fixture_one')).data[0].teamA_name, 'the same values as /match/<id>');
  r = await get(app, '/live/api/vmix/tournament/comp_cc/all?keys=teamA_short,teamB_short');
  assert.deepEqual(r.data.map((x) => [x.match_id, x.teamA_short, x.teamB_short]), [['fixture_two', 'BUL', 'CHE'], ['fixture_one', 'CHE', 'BUL'], ['fixture_cric', r.data[2].teamA_short, r.data[2].teamB_short]]);
  assert.ok(cc.all_url.endsWith('/live/api/vmix/tournament/comp_cc/all'));
  assert.match((await (await fetch(app.url + '/live/api/data/tournament/comp_cc/all.csv')).text()).split('\r\n')[0], /^row,match_id,match_name,/);
});

test('the data addresses as CSV and TSV for spreadsheets (Google Sheets IMPORTDATA)', async (t) => {
  const { app, put } = await world(t);
  await put('fixture', 'fixture_q', { sport: 'Rugby', competition: 'comp_cc', team1: 'squad_che', team2: 'squad_bul', startDate: '2026-12-01', startTime: '10:00', name: 'Quote "test", with comma', venue: 'venue_toyota' });
  await put('fixture', 'fixture_f', { sport: 'Rugby', team1: 'squad_che', team2: 'squad_bul', startDate: '2026-12-02', name: '=HYPERLINK("x")' });
  // .csv on the address
  let r = await fetch(app.url + '/live/api/vmix/matches.csv');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/csv; charset=utf-8/);
  assert.match(r.headers.get('content-disposition'), /^inline; filename="rfp-matches\.csv"/);
  let text = await r.text();
  const lines = text.trim().split('\r\n');
  const head = lines[0].split(',');
  assert.deepEqual(head.slice(0, 6), ['id', 'name', 'sport', 'date', 'time', 'status']);
  const json = await (await fetch(app.url + '/live/api/vmix/matches')).json();
  assert.equal(lines.length, json.length + 1);
  assert.ok(text.includes('"Quote ""test"", with comma"'));
  assert.ok(text.includes(`'=HYPERLINK(""x"")`), 'no formulas');
  // the same through /live/api/data and ?format=; TSV
  r = await fetch(app.url + '/live/api/data/tournament/comp_cc.tsv?download=1');
  assert.match(r.headers.get('content-type'), /^text\/tab-separated-values/);
  assert.match(r.headers.get('content-disposition'), /^attachment; filename="rfp-tournament-comp_cc\.tsv"/);
  text = await r.text();
  assert.equal(text.split('\r\n')[0].split('\t')[0], 'id');
  assert.ok(text.includes('Quote "test", with comma'));
  r = await fetch(app.url + '/live/api/vmix/teams?format=csv');
  assert.equal((await r.text()).split('\r\n')[0].split(',')[0], 'team');
  // the index lists its addresses in the same format
  text = await (await fetch(app.url + '/live/api/data.csv')).text();
  assert.ok(text.includes('/live/api/vmix/matches.csv'));
  // JSON is still JSON
  assert.ok(Array.isArray(await (await fetch(app.url + '/live/api/data/matches.json')).json()));
});
