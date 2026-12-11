'use strict';
// Theme folders (1.21.0): the HTML graphic templates of a theme, loaded as a folder in the Studio and kept on the
// website server. A production PC copies the files of the theme it uses into its CasparCG template folder
// (<template folder>/<theme's folder>) and makes a graphic for every template in it. Built-in graphics stay hidden.
//
//   website:  <dataDir>/themes/<themeId>/<files>          (config themesDir)
//   theme record data: templateFolder, files [{ path, size, sha1 }], filesAt, archived, archivedTemplates [path]
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fail } = require('./util');

const MAX_FILE = 95 * 1024 * 1024;           // Cloudflare refuses bodies over 100 MB
const MAX_FILES = 2000;
const ID = /^theme_[a-z0-9]{4,40}$/;
const SKIP = /^(\.|__MACOSX$|Thumbs\.db$|desktop\.ini$)/i;

/** A path inside a theme: forward slashes, no '..', nothing hidden, no odd characters. */
function cleanRel(rel) {
  const parts = String(rel || '').replace(/\\/g, '/').split('/').filter((x) => x !== '' && x !== '.');
  if (!parts.length || parts.length > 10 || parts.some((p) => p === '..' || SKIP.test(p) || /[<>:"|?*\u0000-\u001f]/.test(p) || p.length > 120)) return '';
  return parts.join('/');
}
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 40) || 'theme';

function walk(dir, rel = '', out = []) {
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list.sort((a, b) => a.name.localeCompare(b.name))) {
    if (SKIP.test(e.name) || out.length >= MAX_FILES) continue;
    const p = path.join(dir, e.name), r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) walk(p, r, out);
    else if (e.isFile()) out.push({ path: r, abs: p });
  }
  return out;
}
const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
function manifest(dir) {
  return walk(dir).map((f) => ({ path: f.path, size: fs.statSync(f.abs).size, sha1: sha1(f.abs) }));
}
/** The templates in a theme: its .html files outside lib / js / css / fonts / img folders. */
const LIBDIR = /(^|\/)(lib|js|css|fonts?|img|images|assets|node_modules)\//i;
const templatesOf = (files) => (files || []).filter((f) => /\.html?$/i.test(f.path) && !LIBDIR.test(f.path)).map((f) => f.path.replace(/\.html?$/i, ''));

// ---------------------------------------------------------------------------------------------- the website
function makeThemeFiles(app) {
  const root = () => (app.config.themesDir ? path.resolve(app.config.themesDir) : path.join(app.dataDir(), 'themes'));
  const dirOf = (id) => { if (!ID.test(String(id || ''))) fail(400, 'Bad theme'); return path.join(root(), id); };
  const ups = new Map();                     // upload id → { theme, team, dir, at, files }

  async function themeDoc(id) {
    const d = await app.store.get(id);
    if (!d || d.deleted || d.type !== 'theme') fail(404, 'Theme not found');
    return d;
  }
  // a folder name in CasparCG's template folder that no other theme of the team uses
  async function freeFolder(team, want, selfId) {
    const used = new Set((await app.store.list(team, 'theme')).filter((t) => !t.deleted && t.id !== selfId).map((t) => String(t.data.templateFolder || '').toLowerCase()));
    let name = slug(want), n = 2;
    while (used.has(name) || name === 'rfp') name = slug(want) + '-' + n++;
    return name;
  }

  /** Starts loading a folder: a new theme (name) or new files for one (themeId, replace = all its files are swapped). */
  async function start(team, userId, { themeId = '', name = '', replace = true } = {}) {
    for (const [k, u] of ups) if (Date.now() - u.at > 6 * 3600e3) { fs.rmSync(u.dir, { recursive: true, force: true }); ups.delete(k); }
    let th = themeId ? await themeDoc(themeId) : null;
    if (th && th.team !== team) fail(403, 'That theme belongs to another team');
    if (!th) {
      const id = 'theme_' + crypto.randomBytes(9).toString('hex').slice(0, 14);
      const nm = String(name || 'Theme').trim().slice(0, 80) || 'Theme';
      th = await app.save(team, 'theme', id, { name: nm, templateFolder: await freeFolder(team, nm, id), description: 'Loaded as a folder', files: [], filesAt: '' }, userId);
    }
    const up = 'tu_' + crypto.randomBytes(12).toString('hex');
    const dir = path.join(root(), '.uploads', up);
    fs.mkdirSync(dir, { recursive: true });
    ups.set(up, { theme: th.id, team, dir, at: Date.now(), files: 0, replace: replace !== false });
    return { upload: up, theme: { id: th.id, name: th.data.name, templateFolder: th.data.templateFolder } };
  }
  function upOf(up, team) {
    const u = ups.get(String(up || ''));
    if (!u || u.team !== team) fail(404, 'That upload has ended. Start again.');
    return u;
  }
  function put(team, up, rel, buf) {
    const u = upOf(up, team), r = cleanRel(rel);
    if (!r) fail(400, 'Bad file name: ' + String(rel).slice(0, 80));
    if (buf.length > MAX_FILE) fail(413, 'Files can be up to 95 MB');
    if (++u.files > MAX_FILES) fail(413, 'A theme can hold up to 2000 files');
    const p = path.join(u.dir, r);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, buf);
    u.at = Date.now();
    return { path: r, size: buf.length };
  }
  // the files of the theme that the PCs download, kept on the record so that it syncs
  async function record(th, userId) {
    const files = manifest(dirOf(th.id));
    const doc = await app.save(th.team, 'theme', th.id, { ...th.data, files, filesAt: new Date().toISOString(), templates: templatesOf(files).length }, userId);
    return { theme: doc, files, templates: templatesOf(files) };
  }
  async function done(team, up, userId) {
    const u = upOf(up, team);
    ups.delete(up);
    const th = await themeDoc(u.theme);
    // one folder dropped in holds the theme's files one level down (Theme/scorebar.html): its contents are the theme
    let src = u.dir;
    for (let i = 0; i < 3; i++) {
      const top = fs.readdirSync(src, { withFileTypes: true }).filter((e) => !SKIP.test(e.name));
      if (top.length === 1 && top[0].isDirectory() && !LIBDIR.test(top[0].name + '/')) src = path.join(src, top[0].name); else break;
    }
    if (!walk(src).length) { fs.rmSync(u.dir, { recursive: true, force: true }); fail(400, 'No files arrived'); }
    const dest = dirOf(th.id);
    if (u.replace) fs.rmSync(dest, { recursive: true, force: true });
    for (const f of walk(src)) { const to = path.join(dest, f.path); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f.abs, to); }
    fs.rmSync(u.dir, { recursive: true, force: true });
    return record(th, userId);
  }
  async function removeFile(team, themeId, rel, userId) {
    const th = await themeDoc(themeId);
    if (th.team !== team) fail(403, 'That theme belongs to another team');
    const r = cleanRel(rel);
    if (!r) fail(400, 'Bad file name');
    const base = path.join(dirOf(th.id), r);
    const hit = [base, base + '.html', base + '.htm'].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (!hit) fail(404, 'That file is not in the theme');
    fs.rmSync(hit, { force: true });
    // the graphics made from that template go with it
    const tpl = th.data.templateFolder + '/' + r.replace(/\.html?$/i, '');
    for (const g of await app.store.list(team, 'graphic')) if (!g.deleted && g.data.theme === th.id && g.data.template === tpl) await app.remove(g.id, userId);
    return record(th, userId);
  }
  /** Deletes a theme for good: its files, its graphics and the record (the PCs remove their copy). */
  async function drop(team, themeId, userId) {
    const th = await themeDoc(themeId);
    if (th.team !== team) fail(403, 'That theme belongs to another team');
    for (const g of await app.store.list(team, 'graphic')) if (!g.deleted && g.data.theme === th.id) await app.remove(g.id, userId);
    for (const c of await app.store.list(team, 'competition')) if (!c.deleted && c.data.theme === th.id) await app.save(team, 'competition', c.id, { ...c.data, theme: '' }, userId);
    fs.rmSync(dirOf(th.id), { recursive: true, force: true });
    await app.remove(th.id, userId);
    return { deleted: th.id };
  }
  /** One file of a theme (for the PCs, and previews in the Studio). */
  function fileOf(themeId, rel) {
    const r = cleanRel(rel);
    if (!r) fail(400, 'Bad file name');
    const p = path.join(dirOf(themeId), r);
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) fail(404, 'That file is not in the theme');
    return p;
  }
  return { root, start, put, done, removeFile, drop, fileOf, themeDoc };
}

// ---------------------------------------------------------------------------------------------- linking fields to live values
// (the same names the Templates page links by: an exact name, or a name designers commonly give the same thing)
const nk = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // other names designers commonly give the same thing
const SAME = { teamA_name: ['home', 'hometeam', 'homename', 'team1', 'team1name', 'teama', 'hometeamname'], teamB_name: ['away', 'awayteam', 'awayname', 'team2', 'team2name', 'teamb', 'awayteamname'],
    teamA_short: ['homeshort', 'homeabbr', 'team1short', 'homecode'], teamB_short: ['awayshort', 'awayabbr', 'team2short', 'awaycode'], teamA_logo: ['homelogo', 'homebadge', 'team1logo', 'logo1', 'logoa'], teamB_logo: ['awaylogo', 'awaybadge', 'team2logo', 'logo2', 'logob'],
    teamA_color1: ['homecolor', 'homecolour', 'team1color', 'team1colour'], teamB_color1: ['awaycolor', 'awaycolour', 'team2color', 'team2colour'], scoreA: ['homescore', 'score1', 'team1score', 'scorehome'], scoreB: ['awayscore', 'score2', 'team2score', 'scoreaway'],
    competition: ['tournament', 'league', 'event', 'series', 'competitionname'], competition_logo: ['tournamentlogo', 'leaguelogo', 'eventlogo', 'serieslogo', 'complogo'], card_color: ['cardcolor', 'cardcolour'], venue: ['stadium', 'ground', 'location'], period: ['half', 'quarter', 'periodtext'], clock_text: ['clock', 'matchclock', 'gameclock', 'time'], status_text: ['status', 'matchstatus'], org_name: ['company', 'broadcaster'] };

/** Fills each empty field whose name matches a live value with {that_value}. `keys` = the live value names. */
function linkByName(fields, keys) {
  const have = new Map(keys.map((k) => [nk(k), k]));
  let n = 0;
  for (const f of fields) {
    if (/\{\w+\}/.test(f.value || '')) continue;
    const k = nk(f.key);
    let hit = have.get(k) || '';
    if (!hit) for (const [target, names] of Object.entries(SAME)) if (names.includes(k) && have.has(nk(target))) { hit = target; break; }
    if (hit) { f.value = '{' + hit + '}'; n++; }
  }
  return n;
}

// ---------------------------------------------------------------------------------------------- the production PC
// Copies the active theme's files from the website into <template folder>/<theme folder>, and makes a graphic for each
// template it has not made one for yet. A marker file in the folder says which theme it is, so a theme deleted on the
// website leaves this PC too.
function makeThemeSync(app, { linkFields } = {}) {
  const st = { theme: '', folder: '', files: 0, downloaded: 0, at: 0, error: '', running: false };
  const MARK = '.rfp-theme.json';
  const fileUrl = (id, rel) => '/api/sync/themefile/' + encodeURIComponent(id) + '?path=' + encodeURIComponent(rel);

  async function onePass() {
    if (!app.sync || !app.sync.linked() || !app.gfx || !app.templates) return;
    const base = app.templates.folder();
    // ---- themes deleted (or archived) on the website: their copies go
    let entries = [];
    try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch { /* no folder yet */ }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const mk = path.join(base, e.name, MARK);
      if (!fs.existsSync(mk)) continue;
      let id = ''; try { id = JSON.parse(fs.readFileSync(mk, 'utf8')).theme || ''; } catch { continue; }
      const d = id ? await app.store.get(id) : null;
      if (!d || d.deleted) fs.rmSync(path.join(base, e.name), { recursive: true, force: true });
    }
    // ---- the theme in use
    const at = app.gfx.activeTheme();
    const th = at ? await app.store.get(at.id) : null;
    if (!th || th.deleted || th.data.archived || !Array.isArray(th.data.files) || !th.data.files.length) { st.theme = th ? th.id : ''; return; }
    const folder = String(th.data.templateFolder || '').replace(/[^\w.-]/g, '');
    if (!folder || folder === 'rfp') return;
    const dir = path.join(base, folder);
    fs.mkdirSync(dir, { recursive: true });
    let mark = {};
    try { mark = JSON.parse(fs.readFileSync(path.join(dir, MARK), 'utf8')); } catch { /* first time */ }
    const have = mark.theme === th.id ? new Map((mark.files || []).map((f) => [f.path, f.sha1])) : new Map();
    let n = 0;
    for (const f of th.data.files) {
      const r = cleanRel(f.path);
      if (!r) continue;
      const to = path.join(dir, r);
      if (have.get(r) === f.sha1 && fs.existsSync(to)) continue;
      const res = await app.sync.call('GET', fileUrl(th.id, r));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, Buffer.from(await res.arrayBuffer()));
      n++;
    }
    // files taken out of the theme on the website
    const keep = new Set(th.data.files.map((f) => cleanRel(f.path)));
    for (const f of walk(dir)) if (f.path !== MARK && !keep.has(f.path)) fs.rmSync(f.abs, { force: true });
    fs.writeFileSync(path.join(dir, MARK), JSON.stringify({ theme: th.id, name: th.data.name, files: th.data.files.map((f) => ({ path: f.path, sha1: f.sha1 })), at: new Date().toISOString() }));
    Object.assign(st, { theme: th.id, folder: dir, files: th.data.files.length, at: Date.now(), error: '' });
    st.downloaded += n;
    if (n) console.log(`[themes] ${th.data.name}: ${n} file${n === 1 ? '' : 's'} copied into ${dir}`);
    // ---- a graphic for every template in the theme (made once; the operator links its fields after)
    const graphics = (await app.store.list(th.team, 'graphic')).filter((g) => !g.deleted && g.data.theme === th.id);
    for (const t of templatesOf(th.data.files)) {
      const tpl = folder + '/' + t;
      if (graphics.some((g) => g.data.template === tpl)) continue;
      // named like one of RFP Manager's own templates (scorebar, slant, lowerthird …): that graphic plays it, with all its
      // live data, the same buttons and invokes – no graphic of its own (1.21.2)
      if (!t.includes('/') && (app.gfx.catalog || []).some((b) => b && (b.template === t || b.id === t))) continue;   // 1.21.13: or named after one graphic (batter_lt.html)
      let found = { fields: [], more: [] };
      try { found = app.templates.fields(tpl); } catch { /* unreadable: no fields */ }
      const name = t.split('/').pop().replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
      const kind = /full|fs|frame|table|slant|squad|standing/i.test(t) ? 'fs' : /bug|clock|score/i.test(t) ? 'bug' : /wipe|sting|trans/i.test(t) ? 'wipe' : 'lt';
      const fields = (found.fields || []).map((f) => ({ key: f.key, label: f.label, type: f.type, value: f.type === 'image' ? '' : f.value || '', sample: f.sample || f.value || '' }));
      if (linkFields) { try { linkFields(fields); } catch { /* left as they are */ } }
      const id = 'graphic_' + crypto.randomBytes(9).toString('hex').slice(0, 14);
      await app.save(th.team, 'graphic', id, { name, template: tpl, theme: th.id, archived: (th.data.archivedTemplates || []).includes(t), kind, channel: 0, layer: kind === 'fs' ? 40 : kind === 'bug' ? 20 : kind === 'wipe' ? 60 : 35, fields, description: 'From the theme ' + th.data.name });
    }
  }
  let current = null, timer = null;
  function run() {
    if (current) return current;
    st.running = true;
    current = onePass().catch((e) => { st.error = e.message; console.log('[themes] ' + e.message); }).finally(() => { st.running = false; current = null; });
    return current;
  }
  function start() { clearInterval(timer); timer = setInterval(run, 60e3); timer.unref(); setTimeout(run, 5000).unref(); }
  function stop() { clearInterval(timer); }
  return { run, start, stop, status: () => ({ ...st }) };
}

module.exports = { makeThemeFiles, makeThemeSync, cleanRel, templatesOf, slug, linkByName };
