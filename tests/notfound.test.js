'use strict';
// 1.23.1: a page that does not exist gets the "off air" 404 page (status 404); files and the API keep plain answers
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');

test('404 page for people, plain 404 for files', async (t) => {
  const app = await boot({ publicName: 'Demo Site' });
  t.after(() => app.stop());
  const html = { accept: 'text/html,application/xhtml+xml' };
  let r = await fetch(app.url + '/no/such/page', { headers: html });
  assert.equal(r.status, 404);
  assert.match(r.headers.get('content-type'), /text\/html/);
  const page = await r.text();
  assert.ok(page.includes('This page is off air') && page.includes('/no/such/page') && page.includes('Demo Site') && page.includes('NO SIGNAL') && page.includes('class="bars"'));
  assert.ok(!page.includes('{{'));
  r = await fetch(app.url + '/x%22%3E%3Cscript%3Ealert(1)%3C/script%3E', { headers: html });
  assert.ok(!(await r.text()).includes('<script>alert'), 'the path is escaped');
  r = await fetch(app.url + '/missing.js', { headers: html });
  assert.equal(r.status, 404); assert.match(r.headers.get('content-type'), /text\/plain/);
  r = await fetch(app.url + '/no/such/page');
  assert.equal(r.status, 404); assert.match(r.headers.get('content-type'), /text\/plain/, 'no Accept: html → plain');
  r = await fetch(app.url + '/api/nothing-here', { headers: html });
  assert.equal(r.status, 404); assert.match(r.headers.get('content-type'), /json/);
});
