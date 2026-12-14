'use strict';
// OGraf (1.22.0) – the EBU's open standard for HTML broadcast graphics (https://ograf.ebu.io), next to CasparCG.
//
//  1. A built-in OGraf server: the standard Server API at /ograf/v1. Its renderers are renderer pages (/ograf/renderer?r=pgm)
//     loaded as a browser input in vMix, OBS or CasparCG; every page with the same r shows the same graphics. Any OGraf
//     controller (SuperConductor, Companion, SPX …) can drive it too.
//  2. Graphics: every template in the template folders is offered as an OGraf graphic. A CasparCG HTML template plays through a
//     small adapter (an OGraf Web Component that holds the template in a frame and calls update / play / next / stop on it);
//     a real OGraf graphic (CG Motion: File > Export as OGraf graphic) next to the template, or anywhere in the folder, is used as it is.
//  3. A controller: Graphics control sends every TAKE / UPDATE / OUT / NEXT / invoke also to the OGraf outputs in Settings –
//     the built-in renderer, or any OGraf server on the network (SuperFly ograf-server, SPX, LiveOS …), by renderer and render target.
//  4. /ograf/package.zip: the graphics as an OGraf package, to upload to another OGraf server (same ids, so the controller finds them).
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const os = require('node:os');
const { log } = require('./util');

const SCHEMA = 'https://ograf.ebu.io/v1/specification/json-schemas/graphics/schema.json';
const API = '/ograf/v1';
const SKIP_DIRS = new Set(['lib', 'js', 'css', 'fonts', 'img', 'images', 'assets', 'node_modules', '.git', 'logos', 'lottie']);
const MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST, HEAD, OPTIONS, DELETE', 'Access-Control-Allow-Headers': 'Content-Type, Accept', 'Access-Control-Max-Age': '3600' };
const DEFAULT_TARGET = '{"layer":{layer}}';

/** template path (rfp/scorebug, MyTheme/batter_lt) -> OGraf graphic id (ids may not hold "/") */
const idOf = (tpl) => String(tpl).replace(/\\/g, '/').replace(/\.html?$/i, '').split('/').filter(Boolean).join('.');
const jsStr = (s) => JSON.stringify(String(s));

function makeOgraf(app) {
  const listeners = new Set();
  const changed = () => { for (const f of listeners) { try { f(); } catch { /* a listener failing never stops the rest */ } } };
  const C = () => { const o = app.config.ograf || (app.config.ograf = {}); if (!Array.isArray(o.outputs)) o.outputs = []; return o; };
  const programCh = () => Number((app.config.caspar || {}).channel) || 1, previewCh = () => Number((app.config.caspar || {}).previewChannel) || 2;
  const port = () => Number(app.config.port) || 80;
  const lanIp = () => { for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address; return '127.0.0.1'; };
  const baseUrl = () => `http://${lanIp()}:${port()}`;

  // ================================================================================================ graphics
  const roots = () => { const r = [path.join(app.root, 'templates')]; if (app.config.templatesPath) { const p = path.resolve(app.config.templatesPath); if (!r.includes(p)) r.push(p); } return r; };
  const inside = (root, p) => { const a = path.resolve(root), b = path.resolve(p); return b === a || b.startsWith(a + path.sep); };
  let cache = null;
  /** every graphic: { id, name, template, file, root, dir, native (manifest path) } – kept 4 s */
  function graphics() {
    if (cache && Date.now() - cache.t < 4000) return cache.list;
    const list = [], byId = new Map(), natives = [];
    for (const root of roots()) {
      const walk = (dir, rel, depth) => {
        if (depth > 6 || list.length > 1500) return;
        let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
          if (e.name.startsWith('.')) continue;
          const p = path.join(dir, e.name), r = rel ? rel + '/' + e.name : e.name;
          if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name.toLowerCase())) walk(p, r, depth + 1); continue; }
          if (/\.ograf\.json$/i.test(e.name)) { natives.push(p); continue; }
          if (!/\.html?$/i.test(e.name)) continue;
          const tpl = r.replace(/\.html?$/i, ''), id = idOf(tpl);
          if (byId.has(id)) continue;                         // the same path in the PC's folder and RFP Manager's own: the first wins, as in the browser outputs
          const g = { id, name: e.name.replace(/\.html?$/i, ''), template: tpl, file: p, root, dir };
          byId.set(id, g); list.push(g);
        }
      };
      walk(root, '', 0);
    }
    // real OGraf graphics: next to a template (<name>.ograf.json, or CG Motion's OGraf/<name>/<name>.ograf.json) they replace the adapter
    for (const m of natives) {
      const name = path.basename(m).replace(/\.ograf\.json$/i, ''), d = path.dirname(m);
      const owner = list.find((g) => !g.native && path.basename(g.file).replace(/\.html?$/i, '') === name && (g.dir === d || (/^ograf$/i.test(path.basename(path.dirname(d))) && path.dirname(path.dirname(d)) === g.dir && path.basename(d) === name)));
      if (owner) { owner.native = m; continue; }
      let man = null; try { man = JSON.parse(fs.readFileSync(m, 'utf8')); } catch { continue; }
      const id = String(man.id || name).replace(/\//g, '.');
      if (byId.has(id)) continue;
      const root = roots().find((r) => inside(r, m)) || path.dirname(m);
      const g = { id, name: String(man.name || name), template: '', file: '', root, dir: d, native: m };
      byId.set(id, g); list.push(g);
    }
    cache = { t: Date.now(), list, byId };
    return list;
  }
  const graphic = (id) => { graphics(); return cache.byId.get(String(id)) || null; };

  // what a CasparCG template offers: fields (CG Motion writes them in a comment; otherwise RFP Manager's template reader) and invokes
  function templateInfo(g) {
    let head = ''; try { const fd = fs.openSync(g.file, 'r'); const b = Buffer.alloc(4096); const n = fs.readSync(fd, b, 0, 4096, 0); fs.closeSync(fd); head = b.slice(0, n).toString('utf8'); } catch { /* unreadable */ }
    const cgm = /made with CG Motion/i.test(head);
    let fields = [], actions = [];
    if (cgm) {
      const f = /Data fields:\s*([^\n]*)/.exec(head), a = /Invokes:\s*([^\n]*)/.exec(head);
      fields = f && !/\(none\)/.test(f[1]) ? f[1].split(',').map((s) => ({ key: s.trim(), type: /colou?r/i.test(s) ? 'color' : /logo|image|photo|pic/i.test(s) ? 'image' : 'text' })).filter((x) => x.key) : [];
      actions = a && !/\(none\)/.test(a[1]) ? a[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
    } else if (app.templates) {
      try { const t = app.templates.fields(g.template); fields = (t.fields || []).map((x) => ({ key: x.key, type: x.type, value: x.value })); actions = t.functions || []; } catch { /* not in the PC's folder */ }
    }
    return { cgm, fields: fields.slice(0, 200), actions: actions.slice(0, 40) };
  }
  function manifestOf(g) {
    if (g.native) {
      const m = JSON.parse(fs.readFileSync(g.native, 'utf8'));
      return Object.assign(m, { id: g.id, v_rfp: Object.assign({}, m.v_rfp || {}, { template: g.template || undefined, native: true }) });
    }
    const info = templateInfo(g), props = {};
    info.fields.forEach((f, i) => {
      const p = { type: 'string', title: f.key, order: i };
      if (f.value !== undefined && f.value !== null && f.value !== '') p.default = String(f.value);
      if (f.type === 'image') p.gddType = 'file-path/image-path';
      if (f.type === 'color' && /^#[0-9a-f]{6}$/i.test(p.default || '')) p.gddType = 'color-rrggbb';
      props[f.key] = p;
    });
    let mtime = 0; try { mtime = Math.round(fs.statSync(g.file).mtimeMs); } catch { /* gone */ }
    const m = { $schema: SCHEMA, id: g.id, version: String(mtime), name: g.name, description: `CasparCG template "${g.template}" played through RFP Manager's OGraf adapter`,
      main: 'graphic.mjs', supportsRealTime: true, supportsNonRealTime: false, stepCount: -1, schema: { type: 'object', properties: props },
      renderRequirements: [{ resolution: { width: { ideal: 1920 }, height: { ideal: 1080 } } }],
      v_rfp: { template: g.template, adapter: true, cgMotion: info.cgm } };
    if (info.actions.length) m.customActions = info.actions.map((a) => ({ id: a, name: a, schema: null }));
    return m;
  }
  const versionOf = (g) => { try { return String(Math.round(fs.statSync(g.native || g.file).mtimeMs)); } catch { return '0'; } };
  const adapterSrc = () => fs.readFileSync(path.join(app.root, 'public', 'ograf', 'cg-adapter.mjs'), 'utf8');
  const graphicMjs = (g) => `// ${g.name}: the CasparCG template "${g.template}" as an OGraf graphic (RFP Manager)\nimport { make } from './cg-adapter.mjs';\nexport default make({ template: ${jsStr(path.basename(g.file))}, base: import.meta.url, format: ${jsStr(((app.config.caspar || {}).format) || 'json')} });\n`;
  // a file of a graphic: the adapter's own files, else relative to the template (or the native graphic's folder), never outside its template root
  function resource(g, rel) {
    rel = String(rel || '').replace(/\\/g, '/');
    if (!g.native) {
      if (rel === 'graphic.mjs') return { body: graphicMjs(g), type: MIME['.mjs'] };
      if (rel === 'cg-adapter.mjs') return { body: adapterSrc(), type: MIME['.mjs'] };
      if (rel === g.id + '.ograf.json' || rel === 'manifest.ograf.json') return { body: JSON.stringify(manifestOf(g), null, 2), type: MIME['.json'] };
    } else if (rel === path.basename(g.native)) return { body: JSON.stringify(manifestOf(g), null, 2), type: MIME['.json'] };
    const p = path.resolve(g.native ? path.dirname(g.native) : g.dir, rel);
    if (!inside(g.root, p) || rel.split('/').includes('..') && !inside(g.root, p)) return null;
    try { if (!fs.statSync(p).isFile()) return null; } catch { return null; }
    return { file: p, type: MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' };
  }
  const listInfo = (g) => { const o = { id: g.id, name: g.name }; if (g.native) { try { const m = JSON.parse(fs.readFileSync(g.native, 'utf8')); if (m.description) o.description = m.description; if (Array.isArray(m.thumbnails)) o.thumbnails = m.thumbnails; } catch { /* unreadable */ } } else o.description = `CasparCG template ${g.template}`; return o; };

  // ================================================================================================ built-in renderers
  // A renderer is one or more renderer pages with the same id. The server keeps what is loaded on each layer, so a page that is
  // opened (or reloads) later shows what is on air.
  const renderers = new Map();
  let seq = 0;
  function renderer(id, name) {
    id = String(id || 'pgm').replace(/[^\w.-]/g, '').slice(0, 40) || 'pgm';
    let r = renderers.get(id);
    if (!r) { r = { id, name: name || (id === 'pgm' ? 'RFP Manager – Program' : id === 'pvw' ? 'RFP Manager – Preview' : 'RFP Manager – ' + id), pages: new Map(), instances: new Map() }; renderers.set(id, r); }
    else if (name) r.name = name;
    return r;
  }
  renderer('pgm');
  const pending = new Map();
  function sendPage(pg, msg) { try { pg.res.write('data: ' + JSON.stringify(msg) + '\n\n'); } catch { /* closed */ } }
  // runs one call on every page of a renderer; the first answer counts
  function call(r, msg) {
    if (!r.pages.size) return Promise.resolve({ statusCode: 200, statusMessage: 'No renderer page open: shown when one opens', noPage: true });
    const callId = ++seq;
    return new Promise((resolve) => {
      const t = setTimeout(() => { pending.delete(callId); resolve({ statusCode: 504, statusMessage: 'The renderer page did not answer in time' }); }, 15000);
      pending.set(callId, (res) => { clearTimeout(t); pending.delete(callId); resolve(res); });
      for (const pg of r.pages.values()) sendPage(pg, Object.assign({ t: 'call', callId }, msg));
    });
  }
  const graphicRef = (g) => ({ id: g.id, base: `/ograf/graphics/${encodeURIComponent(g.id)}/`, main: manifestOf(g).main, version: versionOf(g) });
  const targetKey = (t) => JSON.stringify(t && typeof t === 'object' ? Object.keys(t).sort().reduce((o, k) => { o[k] = t[k]; return o; }, {}) : {});
  const layerOf = (t) => { const n = Number(t && t.layer); return Number.isFinite(n) ? n : 0; };
  function syncList(r) { return [...r.instances.values()].filter((x) => x.playing).map((x) => ({ inst: x.id, layer: x.layer, graphic: graphicRef(x.g), data: x.data, step: x.step })); }

  async function rLoad(r, target, graphicId, data) {
    const g = graphic(graphicId); if (!g) return { http: 404, error: `No graphic "${graphicId}"` };
    const key = targetKey(target);
    for (const x of [...r.instances.values()]) if (x.key === key) r.instances.delete(x.id);   // one graphic per render target, like a CasparCG layer
    const inst = { id: 'gi-' + (++seq).toString(36) + '-' + Math.random().toString(36).slice(2, 6), g, key, target, layer: layerOf(target), data: data && typeof data === 'object' ? Object.assign({}, data) : data, step: undefined, playing: false };
    r.instances.set(inst.id, inst);
    const res = await call(r, { op: 'load', inst: inst.id, layer: inst.layer, graphic: graphicRef(g), params: { data } });
    if (res.statusCode >= 300) r.instances.delete(inst.id);      // the graphic could not load: nothing is kept on that target
    changed();
    return Object.assign({ graphicInstanceId: inst.id }, res);
  }
  function findInst(r, target, id) { const x = r.instances.get(String(id || '')); return x && (!target || x.key === targetKey(target)) ? x : null; }
  async function rAction(r, target, instId, op, params) {
    const x = findInst(r, target, instId); if (!x) return { http: 404, error: 'No such graphic instance on that render target' };
    params = params && typeof params === 'object' ? params : {};
    if (op === 'update' && params.data && typeof params.data === 'object' && x.data && typeof x.data === 'object') Object.assign(x.data, params.data);
    else if (op === 'update') x.data = params.data;
    const res = await call(r, { op, inst: x.id, layer: x.layer, params });
    if (op === 'play') { x.playing = res.currentStep !== undefined || res.noPage ? true : x.playing; if (res.currentStep !== undefined) x.step = res.currentStep; else if (res.noPage) x.step = x.step === undefined ? 0 : x.step + 1; else if (res.statusCode < 300) { x.playing = false; x.step = undefined; } }
    if (op === 'stop') { x.playing = false; x.step = undefined; }
    changed();
    return Object.assign({ graphicInstanceId: x.id }, res);
  }
  async function rClear(r, filters) {
    const gone = [];
    for (const x of [...r.instances.values()]) {
      const hit = !filters || !filters.length || filters.some((f) => (!f.renderTarget || targetKey(f.renderTarget) === x.key) && (!f.graphicId || f.graphicId === x.g.id) && (!f.graphicInstanceId || f.graphicInstanceId === x.id));
      if (!hit) continue;
      r.instances.delete(x.id); gone.push({ renderTarget: x.target, graphicInstanceId: x.id });
      call(r, { op: 'dispose', inst: x.id, layer: x.layer, params: {} }).catch(() => {});
    }
    changed();
    return { graphicInstances: gone };
  }
  const rendererInfo = (r) => {
    const byKey = new Map();
    for (const x of r.instances.values()) { if (!byKey.has(x.key)) byKey.set(x.key, { renderTarget: x.target, name: 'Layer ' + x.layer, graphicInstances: [] }); byKey.get(x.key).graphicInstances.push({ graphicInstanceId: x.id, graphic: listInfo(x.g) }); }
    return { id: r.id, name: r.name, description: `Renderer page: ${baseUrl()}/ograf/renderer?r=${encodeURIComponent(r.id)} (open in vMix, OBS or CasparCG as a 1920x1080 browser input)`,
      renderCharacteristics: { resolution: { width: 1920, height: 1080 }, frameRate: 50 },
      renderTargetSchema: { type: 'object', properties: { layer: { type: 'integer', title: 'Layer', default: 20 } }, required: ['layer'] },
      status: r.pages.size ? { status: 'OK', message: r.pages.size + ' renderer page' + (r.pages.size > 1 ? 's' : '') + ' open' } : { status: 'WARNING', message: 'No renderer page open' },
      renderTargets: [...byKey.values()] };
  };

  // ================================================================================================ HTTP: Server API, renderer pages, graphics
  const sendJson = (res, code, body, extra) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, CORS, extra || {})); res.end(JSON.stringify(body)); };
  const problem = (res, code, detail) => sendJson(res, code, { status: code, title: code === 404 ? 'Not Found' : code === 400 ? 'Bad Request' : 'Error', detail });
  const readJson = (req) => new Promise((resolve) => { const ch = []; let n = 0; req.on('data', (c) => { n += c.length; if (n < 2e6) ch.push(c); }); req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(ch).toString('utf8') || '{}')); } catch { resolve(null); } }); req.on('error', () => resolve(null)); });
  function serveFile(res, r) {
    if (!r) { res.writeHead(404, CORS); res.end(); return; }
    const head = Object.assign({ 'Content-Type': r.type, 'Cache-Control': 'no-cache' }, CORS);
    if (r.body !== undefined) { res.writeHead(200, head); res.end(r.body); return; }
    res.writeHead(200, head); fs.createReadStream(r.file).on('error', () => res.end()).pipe(res);
  }

  async function http(req, res, pathname) {
    const url = new URL(req.url, 'http://x'), method = req.method;
    if (method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
    // ---- renderer pages
    if (pathname === '/ograf/renderer' || pathname === '/ograf/renderer/') {
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(path.join(app.root, 'public', 'ograf', 'renderer.html')));
      return;
    }
    if (pathname === '/ograf/renderer.js' || pathname === '/ograf/cg-adapter.mjs') { serveFile(res, { file: path.join(app.root, 'public', 'ograf', path.basename(pathname)), type: MIME[path.extname(pathname)] }); return; }
    if (pathname === '/ograf/renderer/events' && method === 'GET') {
      const r = renderer(url.searchParams.get('r'), url.searchParams.get('name') || ''), token = Math.random().toString(36).slice(2) + Date.now().toString(36);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const pg = { res, token, at: Date.now(), ip: String(req.socket.remoteAddress || '').replace(/^::ffff:/, '') };
      r.pages.set(token, pg);
      res.write('retry: 1500\n\n');
      sendPage(pg, { t: 'hello', token, renderer: r.id, name: r.name });
      sendPage(pg, { t: 'sync', list: syncList(r) });
      const ka = setInterval(() => { try { res.write(': ka\n\n'); } catch { /* closed */ } }, 15000);
      req.on('close', () => { clearInterval(ka); r.pages.delete(token); changed(); });
      changed();
      return;
    }
    if (pathname === '/ograf/renderer/result' && method === 'POST') {
      const b = await readJson(req);
      const known = b && [...renderers.values()].some((r) => r.pages.has(String(b.token)));
      if (!known) return problem(res, 403, 'Unknown renderer page');
      const fn = pending.get(Number(b.callId));
      if (fn) fn(Object.assign({ statusCode: 200 }, b.result && typeof b.result === 'object' ? b.result : {}, b.ok === false ? { statusCode: (b.result && b.result.statusCode) || 500, statusMessage: String(b.error || (b.result && b.result.statusMessage) || 'Failed') } : {}));
      return sendJson(res, 200, {});
    }
    // ---- graphic files
    const gm = /^\/ograf\/graphics\/([^/]+)\/(.+)$/.exec(pathname);
    if (gm && (method === 'GET' || method === 'HEAD')) { const g = graphic(decodeURIComponent(gm[1])); serveFile(res, g ? resource(g, decodeURIComponent(gm[2])) : null); return; }
    if (pathname === '/ograf/package.zip' && method === 'GET') {
      const only = (url.searchParams.get('folder') || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const list = graphics().filter((g) => !only || (g.template || '').startsWith(only + '/'));
      const zip = packageZip(list);
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="rfp-ograf${only ? '-' + only.replace(/[^\w-]/g, '_') : ''}.zip"`, 'Cache-Control': 'no-store' });
      res.end(zip);
      return;
    }
    // ---- the OGraf Server API
    if (!pathname.startsWith(API)) { res.writeHead(404, CORS); res.end(); return; }
    const p = pathname.slice(API.length).replace(/\/+$/, '') || '/';
    let m;
    if (p === '/' && method === 'GET') return sendJson(res, 200, { name: 'RFP Manager', description: 'RFP Manager graphics: every template in its template folders as an OGraf graphic, and renderer pages for vMix, OBS and CasparCG', author: { name: 'RegemarkFP', url: 'https://regemarkfp.com' }, version: String(app.version || '') });
    if (p === '/graphics' && method === 'GET') return sendJson(res, 200, { graphics: graphics().map(listInfo) });
    if ((m = /^\/graphics\/([^/]+)$/.exec(p))) {
      const g = graphic(decodeURIComponent(m[1])); if (!g) return problem(res, 404, 'No graphic with that id');
      if (method === 'GET') { let at = new Date().toISOString(); try { at = fs.statSync(g.native || g.file).mtime.toISOString(); } catch { /* gone */ } return sendJson(res, 200, { graphic: manifestOf(g), metadata: { createdAt: at, updatedAt: at } }); }
      if (method === 'DELETE') return problem(res, 403, 'Graphics are the files in the template folder: remove the file there');
    }
    if ((m = /^\/graphics\/([^/]+)\/thumbnail$/.exec(p)) && method === 'GET') {
      const g = graphic(decodeURIComponent(m[1])), f = url.searchParams.get('file');
      if (!g) return problem(res, 404, 'No graphic with that id');
      if (!f) return problem(res, 400, 'file is required');
      const r = g.native ? resource(g, f) : null;
      if (!r || !/^image\//.test(r.type)) return problem(res, 404, 'No such thumbnail');
      return serveFile(res, r);
    }
    if (p === '/renderers' && method === 'GET') return sendJson(res, 200, { renderers: [...renderers.values()].map((r) => ({ id: r.id, name: r.name, description: rendererInfo(r).description })) });
    if ((m = /^\/renderers\/([^/]+)(\/.*)?$/.exec(p))) {
      const r = renderers.get(decodeURIComponent(m[1])); if (!r) return problem(res, 404, 'No renderer with that id');
      const sub = m[2] || '';
      if (!sub && method === 'GET') return sendJson(res, 200, { renderer: rendererInfo(r) });
      if (sub === '/target' && method === 'GET') {
        let t = null; try { t = JSON.parse(url.searchParams.get('renderTarget') || 'null'); } catch { /* bad */ }
        if (!t) return problem(res, 400, 'renderTarget (JSON) is required');
        const info = rendererInfo(r).renderTargets.find((x) => targetKey(x.renderTarget) === targetKey(t)) || { renderTarget: t, name: 'Layer ' + layerOf(t), graphicInstances: [] };
        return sendJson(res, 200, info);
      }
      if ((m = /^\/customActions\/([^/]+)$/.exec(sub)) && method === 'POST') return problem(res, 404, 'This renderer has no custom actions');
      const b = method === 'GET' ? {} : await readJson(req);
      if (!b) return problem(res, 400, 'Bad JSON');
      const reply = (out) => out.http ? problem(res, out.http, out.error) : sendJson(res, out.statusCode >= 500 ? 550 : 200, Object.assign({}, out, { noPage: undefined }));
      if (sub === '/target/graphicInstance/clear' && method === 'PUT') return sendJson(res, 200, await rClear(r, Array.isArray(b.filters) ? b.filters : []));
      if (sub === '/target/graphicInstance/load' && method === 'POST') { if (!b.graphicId) return problem(res, 400, 'graphicId is required'); return reply(await rLoad(r, b.renderTarget || {}, b.graphicId, b.params ? b.params.data : undefined)); }
      const op = { '/target/graphicInstance/updateAction': 'update', '/target/graphicInstance/playAction': 'play', '/target/graphicInstance/stopAction': 'stop' }[sub];
      if (op && method === 'POST') return reply(await rAction(r, b.renderTarget, b.graphicInstanceId, op, b.params));
      if ((m = /^\/target\/graphicInstance\/customActions\/([^/]+)$/.exec(sub)) && method === 'POST') return reply(await rAction(r, b.renderTarget, b.graphicInstanceId, 'custom', Object.assign({}, b.params || {}, { id: decodeURIComponent(m[1]) })));
    }
    return problem(res, 404, 'Not part of the OGraf Server API');
  }

  // ================================================================================================ package (zip)
  function zipOf(files) {
    const parts = [], cen = []; let off = 0;
    for (const f of files) {
      const name = Buffer.from(f.name, 'utf8'), data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8');
      const crc = zlib.crc32(data), comp = zlib.deflateRawSync(data), useDeflate = comp.length < data.length, body = useDeflate ? comp : data;
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(useDeflate ? 8 : 0, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
      h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(useDeflate ? 8 : 0, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
      c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
      parts.push(h, name, body); cen.push(c, name); off += 30 + name.length + body.length;
    }
    const cl = cen.reduce((n, b) => n + b.length, 0), e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cl, 12); e.writeUInt32LE(off, 16);
    return Buffer.concat([...parts, ...cen, e]);
  }
  // the files a template uses next to it (src="…", href="…", url(…)), so the package plays on another server
  function filesUsed(g) {
    const out = new Set(), seen = new Set();
    const scan = (file, depth) => {
      if (depth > 2 || seen.has(file)) return; seen.add(file);
      let t = ''; try { const st = fs.statSync(file); if (st.size > 40e6) return; t = fs.readFileSync(file, 'utf8'); } catch { return; }
      const re = /(?:src|href)\s*=\s*["']([^"'#?]+)|url\(\s*["']?([^"')#?]+)/gi; let m;
      while ((m = re.exec(t))) {
        const ref = (m[1] || m[2] || '').trim();
        if (!ref || /^(data:|blob:|https?:|\/\/|\/|#|mailto:|javascript:)/i.test(ref) || /[{}$<>]/.test(ref)) continue;
        const p = path.resolve(path.dirname(file), ref);
        if (!inside(g.dir, p)) continue;                      // only files beside or below the template (the package keeps that layout)
        try { if (!fs.statSync(p).isFile()) continue; } catch { continue; }
        out.add(p); if (/\.(css|html?|js)$/i.test(p)) scan(p, depth + 1);
      }
    };
    scan(g.file, 0);
    return [...out];
  }
  function packageZip(list) {
    const files = [];
    for (const g of list) {
      const dir = g.id + '/';
      try {
        if (g.native) {
          const base = path.dirname(g.native);
          const walk = (d, rel, depth) => { if (depth > 3) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), r = rel + e.name; if (e.isDirectory()) walk(p, r + '/', depth + 1); else if (p === g.native) files.push({ name: dir + e.name, data: JSON.stringify(manifestOf(g), null, 2) }); else if (!/\.ograf\.json$/i.test(e.name)) files.push({ name: dir + r, data: fs.readFileSync(p) }); } };
          walk(base, '', 0);
          continue;
        }
        files.push({ name: dir + g.id + '.ograf.json', data: JSON.stringify(manifestOf(g), null, 2) }, { name: dir + 'graphic.mjs', data: graphicMjs(g) }, { name: dir + 'cg-adapter.mjs', data: adapterSrc() }, { name: dir + path.basename(g.file), data: fs.readFileSync(g.file) });
        for (const p of filesUsed(g)) files.push({ name: dir + path.relative(g.dir, p).split(path.sep).join('/'), data: fs.readFileSync(p) });
      } catch (e) { log('OGraf package:', g.id, e.message); }
    }
    return zipOf(files);
  }

  // ================================================================================================ controller: Graphics control → OGraf outputs
  const status = new Map();         // output id -> { state, message, renderers, at }
  const inst = new Map();           // output id + '|' + ch-layer -> { id, graphicId, target }
  const chains = new Map();
  const isBuiltin = (o) => !o.url || o.url === 'builtin';
  const apiBase = (o) => String(o.url || '').trim().replace(/\/+$/, '');
  function setStatus(o, state, message, extra) { const prev = status.get(o.id) || {}; const s = Object.assign({}, prev, { state, message: String(message || '').slice(0, 300), at: Date.now() }, extra || {}); status.set(o.id, s); if (prev.state !== s.state || prev.message !== s.message) changed(); }
  async function api(o, method, p, body) {
    if (isBuiltin(o)) throw new Error('builtin');
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(apiBase(o) + p, { method, headers: { 'content-type': 'application/json', accept: 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
      const txt = await r.text(); let j = {}; try { j = txt ? JSON.parse(txt) : {}; } catch { j = { detail: txt.slice(0, 200) }; }
      if (!r.ok) throw new Error(j.detail || j.title || j.error || j.statusMessage || `HTTP ${r.status}`);
      return j;
    } catch (e) { throw new Error(e.name === 'AbortError' ? 'No answer from ' + apiBase(o) : e.message); } finally { clearTimeout(t); }
  }
  // one OGraf call, to the built-in server directly or over HTTP
  async function ogCall(o, kind, target, x) {
    const rid = String(o.renderer || 'pgm');
    if (isBuiltin(o)) {
      const r = renderer(rid);
      if (kind === 'load') return rLoad(r, target, x.graphicId, x.data);
      if (kind === 'clear') return rClear(r, [{ renderTarget: target }]);
      return rAction(r, target, x.instId, kind, x.params);
    }
    const base = `/renderers/${encodeURIComponent(rid)}/target/graphicInstance`;
    if (kind === 'load') return api(o, 'POST', base + '/load', { renderTarget: target, graphicId: x.graphicId, params: { data: x.data } });
    if (kind === 'clear') return api(o, 'PUT', base + '/clear', { filters: [{ renderTarget: target }] });
    if (kind === 'custom') return api(o, 'POST', base + '/customActions/' + encodeURIComponent(x.params.id), { renderTarget: target, graphicInstanceId: x.instId, params: { payload: x.params.payload === undefined ? null : x.params.payload } });
    return api(o, 'POST', base + '/' + { update: 'updateAction', play: 'playAction', stop: 'stopAction' }[kind], { renderTarget: target, graphicInstanceId: x.instId, params: x.params });
  }
  function targetFor(o, ch, layer) {
    const s = String(o.target || DEFAULT_TARGET).replace(/\{layer\}/g, String(Number(layer) || 0)).replace(/\{channel\}/g, String(Number(ch) || 1));
    try { const t = JSON.parse(s); return t && typeof t === 'object' ? t : { layer: Number(layer) || 0 }; } catch { return { layer: Number(layer) || 0 }; }
  }
  const chOf = (o) => (o.channel === 'pvw' ? previewCh() : o.channel === 'pgm' || !o.channel ? programCh() : Number(o.channel) || programCh());
  // pictures sent as /live/… addresses: another server needs this PC's address in front
  function absolute(o, data) {
    if (isBuiltin(o) || !data || typeof data !== 'object') return data;
    const b = String(o.mediaBase || baseUrl()).replace(/\/+$/, ''), out = {};
    for (const [k, v] of Object.entries(data)) out[k] = typeof v === 'string' && /^\/(live|api|templates|shared|blobs|media)\//.test(v) ? b + v : v;
    return out;
  }
  async function step(o, m) {
    const key = o.id + '|' + m.channel + '-' + m.layer, target = targetFor(o, m.channel, m.layer), cur = inst.get(key);
    let data = null; if (m.data) { try { data = JSON.parse(m.data); } catch { data = null; } }
    const ok = (r) => { if (r && r.statusCode >= 300) throw new Error(r.statusMessage || 'status ' + r.statusCode); return r; };
    const load = async () => {
      const g = idOf(m.template);
      if (!isBuiltin(o) && cur) await ogCall(o, 'clear', target).catch(() => {});
      const r = ok(await ogCall(o, 'load', target, { graphicId: g, data: absolute(o, data) || {} }));
      if (!r.graphicInstanceId) throw new Error('The server gave no graphic instance');
      inst.set(key, { id: r.graphicInstanceId, graphicId: g, target });
      ok(await ogCall(o, 'play', target, { instId: r.graphicInstanceId, params: {} }));
    };
    switch (m.action) {
      case 'add': if (m.template) await load(); return;
      case 'update':
        if (!cur || cur.graphicId !== idOf(m.template || '')) { if (m.template) await load(); return; }
        ok(await ogCall(o, 'update', target, { instId: cur.id, params: { data: absolute(o, data) || {} } })); return;
      case 'stop': if (cur) ok(await ogCall(o, 'stop', target, { instId: cur.id, params: {} })); return;
      case 'next': if (cur) ok(await ogCall(o, 'play', target, { instId: cur.id, params: { delta: 1 } })); return;
      case 'invoke': { if (!cur || !m.method) return; const id = String(m.method).trim(); ok(await ogCall(o, 'custom', target, { instId: cur.id, params: { id, payload: null } })); return; }
      case 'clear': inst.delete(key); await ogCall(o, 'clear', target); return;
      case 'fill': if (isBuiltin(o)) { const r = renderer(String(o.renderer || 'pgm')); if (r.pages.size) await call(r, { op: 'fill', layer: layerOf(target), params: data || {} }); } return;   // Visual editor position (1.28.0); other OGraf servers have no such call
      default:
    }
  }
  /** every graphics output message from Graphics control (the same ones the browser outputs get) */
  function onOutput(m) {
    if (!m || !m.action) return;
    for (const o of C().outputs) {
      if (o.enabled === false || Number(m.channel) !== chOf(o)) continue;
      // one queue per output and layer: the calls go out in order, as AMCP does
      const key = o.id + '|' + m.channel + '-' + m.layer, prev = chains.get(key) || Promise.resolve();
      const next = prev.then(() => step(o, m)).then(() => setStatus(o, 'ok', isBuiltin(o) ? pagesText(o) : 'Connected'),
        (e) => { setStatus(o, 'error', `${m.action}: ${e.message}`); log('OGraf', o.name || o.id, m.action, e.message); });
      chains.set(key, next);
      next.then(() => { if (chains.get(key) === next) chains.delete(key); });
    }
  }
  /** resolves when every queued output call has been sent (tests) */
  const idle = () => Promise.all([...chains.values()]);
  const pagesText = (o) => { const r = renderers.get(String(o.renderer || 'pgm')); const n = r ? r.pages.size : 0; return n ? n + ' renderer page' + (n > 1 ? 's' : '') + ' open' : 'No renderer page open yet'; };

  // ---- settings and health
  const cleanOut = (x, i) => ({
    id: String(x.id || 'og' + Date.now().toString(36) + i).replace(/[^\w-]/g, '').slice(0, 30) || 'og' + i,
    name: String(x.name || '').trim().slice(0, 60) || (String(x.url || 'builtin') === 'builtin' ? 'RFP Manager renderer' : 'OGraf server'),
    url: String(x.url || 'builtin').trim().slice(0, 300) || 'builtin',
    renderer: String(x.renderer || 'pgm').trim().slice(0, 80) || 'pgm',
    target: (() => { const s = String(x.target || DEFAULT_TARGET).trim().slice(0, 300); try { JSON.parse(s.replace(/\{layer\}/g, '1').replace(/\{channel\}/g, '1')); return s; } catch { return DEFAULT_TARGET; } })(),
    channel: x.channel === 'pvw' ? 'pvw' : Number(x.channel) > 0 ? Number(x.channel) : 'pgm',
    mediaBase: String(x.mediaBase || '').trim().slice(0, 200),
    enabled: x.enabled !== false,
  });
  function save(list) {
    C().outputs = (Array.isArray(list) ? list : []).slice(0, 8).map(cleanOut).filter((o) => o.url === 'builtin' || /^https?:\/\/[^\s]+$/i.test(o.url));
    for (const k of [...inst.keys()]) if (!C().outputs.some((o) => k.startsWith(o.id + '|'))) inst.delete(k);
    app.saveConfig();
    check().catch(() => {});
    changed();
  }
  async function check() {
    for (const o of C().outputs) {
      if (o.enabled === false) { setStatus(o, 'off', 'Switched off'); continue; }
      if (isBuiltin(o)) { renderer(o.renderer); setStatus(o, 'ok', pagesText(o), { renderers: [...renderers.values()].map((r) => ({ id: r.id, name: r.name })) }); continue; }
      try { const j = await api(o, 'GET', '/renderers'); setStatus(o, 'ok', 'Connected', { renderers: (j.renderers || []).map((r) => ({ id: String(r.id), name: String(r.name || r.id) })) }); }
      catch (e) { setStatus(o, 'error', e.message); }
    }
  }
  let timer = null;
  function start() { if (timer) return; check().catch(() => {}); timer = setInterval(() => check().catch(() => {}), 10000); if (timer.unref) timer.unref(); }
  function stop() { clearInterval(timer); timer = null; for (const r of renderers.values()) for (const pg of r.pages.values()) { try { pg.res.end(); } catch { /* gone */ } } }
  // SuperFly's ograf-server takes a zip of graphics on its own upload address (not part of the standard)
  async function upload(outputId, folder) {
    const o = C().outputs.find((x) => x.id === outputId);
    if (!o || isBuiltin(o)) throw new Error('Choose an OGraf server output');
    const list = graphics().filter((g) => !folder || (g.template || '').startsWith(String(folder).replace(/\/+$/, '') + '/'));
    const fd = new FormData();
    fd.append('graphic', new Blob([packageZip(list)], { type: 'application/zip' }), 'rfp-ograf.zip');
    const r = await fetch(apiBase(o).replace(/\/ograf\/v1$/, '') + '/serverApi/internal/graphics/graphic', { method: 'POST', body: fd });
    if (!r.ok) throw new Error(`The server did not take the package (HTTP ${r.status}). Uploading works with SuperFly's ograf-server; for other servers download the package and add it there.`);
    return { graphics: list.length };
  }
  function state() {
    return {
      outputs: C().outputs.map((o) => Object.assign({}, o, { status: status.get(o.id) || { state: o.enabled === false ? 'off' : 'waiting', message: '' } })),
      renderers: [...renderers.values()].map((r) => ({ id: r.id, name: r.name, pages: r.pages.size, onAir: [...r.instances.values()].filter((x) => x.playing).length })),
      rendererUrl: baseUrl() + '/ograf/renderer', apiUrl: baseUrl() + API, packageUrl: '/ograf/package.zip',
    };
  }
  return { http, onOutput, save, state, start, stop, check, upload, graphics, idle, onChange: (fn) => listeners.add(fn), idOf, packageZip };
}

module.exports = { makeOgraf, idOf };
