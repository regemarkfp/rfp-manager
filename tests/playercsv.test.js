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
