'use strict';
// 1.47.0: players from a spreadsheet on the team page – reading the CSV (separators, quotes, ages and dates), the plan
// (new / update / skipped with the reason, other teams by name) and the template download.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../shared/playercsv');
const { boot, client } = require('./helpers');

test('player CSV: read, ages and dates, plan', () => {
  assert.deepEqual(P.ageOrDob('17'), { age: 17 });
  assert.deepEqual(P.ageOrDob('2008-03-14'), { dob: '2008-03-14' });
  assert.deepEqual(P.ageOrDob('14/03/2008'), { dob: '2008-03-14' }, 'day first');
  assert.deepEqual(P.ageOrDob('4 Feb 2009'), { dob: '2009-02-04' });
  assert.equal(P.ageOrDob('31/02/2008'), null); assert.equal(P.ageOrDob('soon'), null); assert.deepEqual(P.ageOrDob(''), {});
  // Excel in South Africa: semicolons, a byte-order mark, quotes; the example rows are skipped
  const csv = '\uFEFFName;Surname;Position;Number;Age/date of birth;Team;Headshot URL\r\n' +
    'Example;Player;Flyhalf;10;2008-03-14;;\r\n' +
    'Demo;"van der Test";"Lock; second row";4;14/03/2008;;https://example.com/a.jpg\r\n' +
    'Alex;Demo;Prop;1;17;Other Demo XV;\r\n' +
    ';Nameless;;;;;\r\n' +
    'Sam;Example;Hooker;2;soon;Nowhere FC;ftp://x\r\n' +
    'Demo;van der Test;Lock;4;;;\r\n';
  const r = P.parse(csv);
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows.length, 5);
  assert.deepEqual([r.rows[0].name, r.rows[0].surname, r.rows[0].position, r.rows[0].number, r.rows[0].dob, r.rows[0].headshot], ['Demo', 'van der Test', 'Lock; second row', '4', '2008-03-14', 'https://example.com/a.jpg']);
  assert.equal(r.rows[1].age, 17);
  const plan = P.plan(r.rows, { thisTeam: 'squad_a', sport: 'Rugby', players: [{ id: 'player_1', name: 'alex', surname: 'DEMO' }],
    teams: [{ id: 'squad_a', names: ['demo xv'], sport: 'Rugby' }, { id: 'squad_b', names: ['other demo xv'], sport: 'Rugby' }] });
  assert.deepEqual(plan.map((x) => [x.action, x.team]), [['new', 'squad_a'], ['update', 'squad_b'], ['skip', 'squad_a'], ['skip', 'squad_a'], ['skip', 'squad_a']]);
  assert.equal(plan[1].player, 'player_1');
  assert.deepEqual(plan[2].problems, ['No name']);
  assert.equal(plan[3].problems.length, 3, 'bad age, bad link, unknown team');
  assert.deepEqual(plan[4].problems, ['In the file twice']);
  assert.match(P.parse('Surname,Team\nA,B').errors[0], /No "Name" column/);
  // the template reads back with its examples skipped
  assert.equal(P.parse(P.template('Demo XV')).rows.length, 0);
  assert.ok(P.template('A, B').includes('"A, B"'));
});

test('player CSV: the template download', async (t) => {
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  assert.equal((await c.get('/api/players/template.csv')).status, 401);
  await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'demo@example.com', password: 'correct horse' });
  const r = await c.get('/api/players/template.csv?team=' + encodeURIComponent('Demo High 1st XV · Rugby'));
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/csv/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="Demo High 1st XV Rugby players template\.csv"/);
  const text = typeof r.data === 'string' ? r.data : String(r.data);
  assert.ok(text.startsWith('\uFEFFName,Surname,Position,Number,Age/date of birth,Team,Headshot URL'));
  assert.ok(text.includes('Demo High 1st XV · Rugby'));
});

test('team photo per team and the coach photo (1.48.0)', () => {
  const Schema = require('../shared/schema');
  const docs = { club_a: { name: 'Demo Club' }, player_a: { name: 'Jordan', surname: 'Demo', image: 'img_own' }, player_b: { name: 'Sam', surname: 'Testing', image: 'img_b' },
    squad_a: { club: 'club_a', sport: 'Rugby', coach: 'Chris Coach', coachImage: 'img_coach', players: [{ player: 'player_a', number: '10', image: 'img_team' }, { player: 'player_b', number: '9' }] } };
  const t = Schema.snapshotTeam((id) => docs[id] || null, 'squad_a', '');
  assert.equal(t.coachImage, 'img_coach');
  assert.deepEqual(t.players.map((p) => p.image), ['img_team', 'img_b'], 'the team photo wins, else the player\'s own');
});

test('player CSV: nationality, height, weight, graphic names, cricket styles (1.49.0)', () => {
  const r = P.parse('Name,Surname,Nationality,Height (cm),Weight (kg),Graphic name,Graphic surname,Batting style,Bowling style\nDemo,Batter,South Africa,182 cm,80,DEMO,BATTER,Left hand bat,Right arm medium fast\nTall,One,,3,999,,,,\n');
  assert.deepEqual([r.rows[0].nationality, r.rows[0].height, r.rows[0].weight, r.rows[0].graphicFirstName, r.rows[0].graphicLastName, r.rows[0].battingStyle, r.rows[0].bowlingStyle],
    ['South Africa', '182', '80', 'DEMO', 'BATTER', 'Left hand bat', 'Right arm medium fast']);
  const plan = P.plan(r.rows, { thisTeam: 'squad_a', players: [], teams: [] });
  assert.equal(plan[0].action, 'new'); assert.equal(plan[1].action, 'skip'); assert.equal(plan[1].problems.length, 2);
  assert.equal(P.parse(P.template('X')).header.length, 15, '1.62.0: + Player ID');
});

// 1.62.0: a cricket squad no longer overwrites a rugby player with the same name; Excel in and out
test('player import: same-name players are only taken when sure, else asked (1.62.0)', () => {
  const players = [
    { id: 'player_rugby', name: 'Tom', surname: 'Demo', sports: ['Rugby'], dob: '1990-01-01', teams: ['squad_rugby'] },
    { id: 'player_cr', name: 'Sam', surname: 'Demo', sports: ['Cricket'], dob: '', teams: [] },
    { id: 'player_in', name: 'Alex', surname: 'Demo', sports: ['Rugby'], dob: '', teams: ['squad_cr'] },
    { id: 'player_id', name: 'Jo', surname: 'Demo', sports: ['Cricket'], dob: '', teams: [] },
  ];
  const r = P.parse('sep=,\nName,Surname,Age/date of birth,Player ID\nTom,Demo,,\nSam,Demo,,\nAlex,Demo,,\nTom,Demo,1990-01-01,\nJo,Renamed,,player_id\n').rows;
  assert.equal(r.length, 5, 'Excel\'s "sep=," line is skipped');
  const plan = P.plan(r, { thisTeam: 'squad_cr', sport: 'Cricket', players, teams: [] });
  assert.deepEqual(plan.map((x) => [x.action, x.player, x.ask]), [
    ['new', '', true],                      // a rugby player with that name: new, but you may choose them
    ['update', 'player_cr', true],          // a cricketer with that name: probably them – asked
    ['update', 'player_in', false],         // already in this team: sure
    ['update', 'player_rugby', false],      // the same birthday: sure
    ['update', 'player_id', false]]);       // the Player ID wins over the name
  assert.deepEqual(plan[0].choices, ['player_rugby']);
  assert.match(plan[0].why, /another sport/);
  // the sheet with a team's players carries their IDs and reads back the same
  const sheet = P.sheet('Demo XI', [{ id: 'player_cr', name: 'Sam', surname: 'Demo', number: '7', dob: '2001-02-03' }]);
  const back = P.grid(sheet).rows[0];
  assert.deepEqual([back.name, back.number, back.dob, back.team, back.id], ['Sam', '7', '2001-02-03', 'Demo XI', 'player_cr']);
});

test('player import: the Excel template and reading an Excel file (1.62.0)', async (t) => {
  const X = require('../lib/xlsx');
  const app = await boot({});
  t.after(() => app.stop());
  const c = client(app.url);
  await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'demo@example.com', password: 'correct horse' });
  const res = await c.get('/api/players/template.xlsx?name=' + encodeURIComponent('Demo XI · Cricket'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /spreadsheetml/);
  assert.match(res.headers.get('content-disposition'), /Demo XI Cricket players template\.xlsx/);
  const rows = X.read(res.data);
  assert.deepEqual(rows[0], P.COLUMNS, 'every column in its own cell');
  assert.equal(rows[1][5], 'Demo XI · Cricket');
  // an Excel file uploaded → its rows; a file that is not Excel → a plain message
  const up = await c.post('/api/players/read', X.write([['Name', 'Surname'], ['Alex', 'Démo']]));
  assert.deepEqual(up.data.rows, [['Name', 'Surname'], ['Alex', 'Démo']]);
  assert.equal((await c.post('/api/players/read', Buffer.from('Name,Surname\n'))).status, 400);
});
