'use strict';
// Career numbers on a player (1.20.3): seasons added up like a cricket stats page
const test = require('node:test');
const assert = require('node:assert/strict');
const Career = require('../lib/career');

test('career: totals, averages from dismissals, best bowling, headline numbers, TV line', () => {
  const p = { data: { careerStats: [
    { competition: 'DL', season: '2027', team: 'Eagles', m: 0 },                                   // not played yet: left out
    { competition: 'DL', season: '2026', team: 'Eagles', m: 9, no: 0, runs: 309, hs: '108', avg: '44.14', bf: 202, hundreds: 1, fifties: 1, fours: 31, sixes: 11, balls: 42, rc: 65, wkts: 1, bb: '1/9' },
    { competition: 'DL', season: '2025', team: 'Hawks', m: 13, no: 4, runs: 340, hs: '82', avg: '37.78', bf: 261, fifties: 3, fours: 26, sixes: 10, balls: 126, rc: 169, wkts: 5, bb: '2/15' }] } };
  const s = Career.summary(p);
  assert.equal(s.seasons.length, 2);
  assert.equal(s.seasons[0].season, '2026');
  assert.equal(s.competition, 'DL');
  assert.deepEqual([s.matches, s.total.bat.runs, s.total.bat.hs, s.total.bat.avg, s.total.bat.sr], [22, 649, '108', '40.56', '140.17']);   // 7 + 9 dismissals
  assert.deepEqual([s.total.bowl.wkts, s.total.bowl.bb, s.total.bowl.overs, s.total.bowl.econ], [6, '2/15', '28', '8.36']);
  assert.equal(s.kind, 'all');
  assert.deepEqual(s.head.map((x) => x.k), ['RUNS', 'WKTS']);
  assert.match(Career.tvLine(s), /^DL CAREER {2}22 M {2}649 RUNS {2}SR 140\.17 {2}· {2}6 WKTS {2}ECON 8\.36$/);
  assert.equal(Career.summary({ data: {} }), null);
  const bowler = Career.summary([{ season: '2026', team: 'X', m: 8, runs: 2, bf: 3, avg: '1.00', balls: 138, rc: 172, wkts: 5, bb: '3/12' }]);
  assert.deepEqual([bowler.kind, bowler.head.map((x) => x.k), bowler.total.bat.hs], ['bowl', ['WKTS', 'ECON'], '0']);
});
