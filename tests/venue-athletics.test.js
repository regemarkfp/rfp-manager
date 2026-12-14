'use strict';
// 1.31.0: a venue used for Athletics has its field of play areas (track, jumps, throws)
const test = require('node:test');
const assert = require('node:assert/strict');
const Schema = require('../shared/schema');

test('venue: athletics field of play areas show for Athletics venues and start with the usual ones', () => {
  const f = Schema.ENTITIES.venue.fields.find((x) => x.k === 'athleticsAreas');
  assert.ok(f, 'the field exists');
  assert.equal(f.t, 'list');
  assert.equal(f.when({ sports: ['Rugby', 'Athletics'] }), true);
  assert.equal(f.when({ sports: ['Cricket'] }), false);
  assert.equal(f.when({}), false);
  const names = f.defShown.map((r) => r.name);
  for (const n of ['Track', 'Long Jump', 'Triple Jump', 'High Jump', 'Pole Vault', 'Shot Put', 'Discus', 'Hammer', 'Javelin']) assert.ok(names.includes(n), n);
  for (const r of f.defShown) assert.ok(Schema.ATHLETICS_AREA_KINDS.includes(r.kind), r.name + ' has a known kind');
  assert.deepEqual(f.fields.map((x) => x.k), ['name', 'kind']);
});
