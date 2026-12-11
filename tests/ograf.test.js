'use strict';
// 1.22.0: OGraf – the built-in Server API, renderer pages (a fake page answers here), Graphics control's OGraf outputs
// (the built-in renderer directly, and an OGraf server over HTTP), and the OGraf package.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, until } = require('./helpers');

// a renderer page as the server sees it: an event stream in, answers posted back
async function fakePage(url, r, answer) {
  const ctrl = new AbortController(), got = [];
  const res = await fetch(`${url}/ograf/renderer/events?r=${r}`, { signal: ctrl.signal });
  let token = '', buf = '';
  const reader = res.body.getReader(), dec = new TextDecoder();
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = chunk.split('\n').find((l) => l.startsWith('data: ')); if (!line) continue;
          const m = JSON.parse(line.slice(6)); got.push(m);
          if (m.t === 'hello') token = m.token;
          if (m.t === 'call') {
            const result = answer ? answer(m) : (m.op === 'play' ? { statusCode: 200, currentStep: (m.params && m.params.delta === 1 ? 1 : 0) } : { statusCode: 200 });
            fetch(`${url}/ograf/renderer/result`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, callId: m.callId, ok: true, result }) }).catch(() => {});
          }
        }
      }
    } catch { /* closed */ }
  })();
  await until(() => token, 3000, 'renderer page hello');
  return { got, calls: () => got.filter((m) => m.t === 'call'), close: () => ctrl.abort() };
}
const J = async (url, method, p, body) => { const r = await fetch(url + '/ograf/v1' + p, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json(), cors: r.headers.get('access-control-allow-origin') }; };

test('OGraf Server API: graphics from the template folders, a renderer page, load / play / update / stop / clear', async () => {
  const app = await boot({});
  try {
    const u = app.url;
    let r = await J(u, 'GET', '/');
    assert.equal(r.status, 200); assert.equal(r.data.name, 'RFP Manager'); assert.equal(r.cors, '*');
    r = await J(u, 'GET', '/graphics');
    const ids = r.data.graphics.map((g) => g.id);
    assert.ok(ids.includes('rfp.scorebug'), 'the built-in templates are OGraf graphics');
    r = await J(u, 'GET', '/graphics/rfp.lowerthird');
    assert.equal(r.data.graphic.$schema, 'https://ograf.ebu.io/v1/specification/json-schemas/graphics/schema.json');
    assert.equal(r.data.graphic.main, 'graphic.mjs');
    assert.equal(r.data.graphic.supportsRealTime, true);
    assert.equal(r.data.graphic.stepCount, -1);
    const mjs = await (await fetch(u + '/ograf/graphics/rfp.lowerthird/graphic.mjs')).text();
    assert.match(mjs, /import \{ make \} from '\.\/cg-adapter\.mjs'/);
    assert.match(mjs, /template: "lowerthird\.html"/);
    assert.equal((await fetch(u + '/ograf/graphics/rfp.lowerthird/lowerthird.html')).status, 200);
    assert.equal((await fetch(u + '/ograf/graphics/rfp.lowerthird/lib/cgx.css')).status, 200, 'files beside the template come with it');
    assert.equal((await fetch(u + '/ograf/graphics/rfp.lowerthird/..%2F..%2Fpackage.json')).status, 404, 'nothing outside the template folders');
    assert.equal((await J(u, 'GET', '/graphics/nope')).status, 404);

    const page = await fakePage(u, 'pgm');
    try {
      const target = { layer: 20 };
      r = await J(u, 'POST', '/renderers/pgm/target/graphicInstance/load', { renderTarget: target, graphicId: 'rfp.lowerthird', params: { data: { line1: 'Demo' } } });
      assert.equal(r.status, 200); assert.ok(r.data.graphicInstanceId);
      const gi = r.data.graphicInstanceId;
      const load = page.calls().find((m) => m.op === 'load');
      assert.equal(load.layer, 20); assert.equal(load.graphic.id, 'rfp.lowerthird'); assert.deepEqual(load.params.data, { line1: 'Demo' });
      r = await J(u, 'POST', '/renderers/pgm/target/graphicInstance/playAction', { renderTarget: target, graphicInstanceId: gi, params: {} });
      assert.equal(r.data.currentStep, 0);
      r = await J(u, 'POST', '/renderers/pgm/target/graphicInstance/updateAction', { renderTarget: target, graphicInstanceId: gi, params: { data: { line2: 'Two' } } });
      assert.equal(r.data.statusCode, 200);
      r = await J(u, 'GET', '/renderers/pgm');
      assert.equal(r.data.renderer.status.status, 'OK');
      assert.equal(r.data.renderer.renderTargets[0].graphicInstances[0].graphicInstanceId, gi);
      // a page opened now gets what is on air
      const late = await fakePage(u, 'pgm');
      const sync = late.got.find((m) => m.t === 'sync');
      assert.equal(sync.list.length, 1); assert.deepEqual(sync.list[0].data, { line1: 'Demo', line2: 'Two' });
      late.close();
      r = await J(u, 'POST', '/renderers/pgm/target/graphicInstance/customActions/highlight', { renderTarget: target, graphicInstanceId: gi, params: { payload: null } });
      assert.equal(page.calls().at(-1).op, 'custom'); assert.equal(page.calls().at(-1).params.id, 'highlight');
      r = await J(u, 'POST', '/renderers/pgm/target/graphicInstance/stopAction', { renderTarget: target, graphicInstanceId: gi, params: {} });
      assert.equal(r.status, 200);
      r = await J(u, 'PUT', '/renderers/pgm/target/graphicInstance/clear', { filters: [{ renderTarget: target }] });
      assert.equal(r.data.graphicInstances.length, 1);
      assert.equal((await J(u, 'POST', '/renderers/pgm/target/graphicInstance/stopAction', { renderTarget: target, graphicInstanceId: gi, params: {} })).status, 404);
    } finally { page.close(); }

    // the package: every graphic in its own folder, adapter included
    const zip = Buffer.from(await (await fetch(u + '/ograf/package.zip?folder=rfp')).arrayBuffer());
    assert.equal(zip.slice(0, 2).toString(), 'PK');
    assert.ok(zip.includes(Buffer.from('rfp.lowerthird/graphic.mjs')));
    assert.ok(zip.includes(Buffer.from('rfp.lowerthird/rfp.lowerthird.ograf.json')));
    assert.ok(zip.includes(Buffer.from('rfp.lowerthird/lib/cgx.js')));
  } finally { await app.stop(); }
});

test('Graphics control → OGraf outputs: the built-in renderer and an OGraf server over HTTP, in order', async () => {
  const app = await boot({});
  try {
    const u = app.url;
    const pgm = await fakePage(u, 'pgm'), ext = await fakePage(u, 'ext');
    try {
      app.ograf.save([{ id: 'own', url: 'builtin', renderer: 'pgm' }, { id: 'far', url: u + '/ograf/v1', renderer: 'ext', target: '{"layer":{layer},"ch":{channel}}' }, { id: 'off', url: 'builtin', renderer: 'pgm', enabled: false }]);
      await app.gfx.custom({ id: 'speaker', name: 'Speaker', channel: 1, layer: 30, template: 'rfp/lowerthird', data: { line1: 'Demo Speaker', line2: 'Guest' } });
      await app.ograf.idle();
      await app.gfx.custom({ id: 'speaker', name: 'Speaker', channel: 1, layer: 30, template: 'rfp/lowerthird', data: { line1: 'Demo Speaker', line2: 'Host' } });
      await app.ograf.idle();
      await app.gfx.customStop(1, 30);
      await app.ograf.idle();
      for (const page of [pgm, ext]) {
        const ops = page.calls().map((m) => m.op);
        assert.deepEqual(ops, ['load', 'play', 'update', 'stop'], 'TAKE = load + play, then update, OUT = stop');
        assert.equal(page.calls()[0].graphic.id, 'rfp.lowerthird');
        assert.equal(page.calls()[0].params.data.line1, 'Demo Speaker');
        assert.equal(page.calls()[2].params.data.line2, 'Host');
      }
      assert.equal(ext.calls()[0].layer, 30);
      const st = app.ograf.state();
      assert.equal(st.outputs.find((o) => o.id === 'far').status.state, 'ok');
      assert.equal(st.outputs.find((o) => o.id === 'off').enabled, false);
      // a server that is not there: the output shows the error, CasparCG and the rest go on
      app.ograf.save([{ id: 'gone', url: 'http://127.0.0.1:9/ograf/v1', renderer: 'x' }]);
      await app.gfx.custom({ id: 'speaker2', name: 'Speaker', channel: 1, layer: 31, template: 'rfp/lowerthird', data: { line1: 'A' } });
      await app.ograf.idle();
      await until(() => (app.ograf.state().outputs[0].status || {}).state === 'error', 5000, 'error shown');
    } finally { pgm.close(); ext.close(); }
  } finally { await app.stop(); }
});
