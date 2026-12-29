'use strict';
// The application object: configuration, database, image store and the services built on them.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { SqliteStore } = require('./store-sqlite');
const { FileBlobs } = require('./blobs');
const { makeAuth } = require('./auth');
const { makeDomain } = require('./domain');
const { makeSyncServer, makeSyncClient } = require('./sync');
const { makeGfx } = require('./gfx');
const { makeWorship } = require('./worship');
const { makeTemplates } = require('./templates');
const { makeLive } = require('./live');
const { makeDevices } = require('./devices');
const { makeAutomation } = require('./automation');
const { clone, log } = require('./util');

const ROOT = path.resolve(__dirname, '..');
const DEFAULTS = {
  mode: 'local',            // "local" = production PC (SQLite + CasparCG)   "cloud" = online site (MongoDB)
  name: 'RFP Manager',          // the production teams' app (Studio)
  publicName: 'RegemarkFP',      // the public website (front page, watch pages, viewer emails)
  port: 8090,
  access: 'lan',            // local mode only: "tailnet" | "lan" | "any"
  dataDir: 'data',
  mediaFolder: '',          // per-machine image folder; empty = <dataDir>/media
  publicUrl: '',
  adminUrl: '',              // the production teams' address (admin.example.com), when it differs from publicUrl
  allowSignup: false,
  syncSeconds: 5,
  google: { clientId: '' },
  mongo: { uri: '', db: 'rfpmanager' },
  cloud: { url: '', key: '' },
  defaultCloudUrl: 'https://admin.regemarkfp.com',   // the website a production PC connects to when someone signs in on it
  fallbackCloudUrls: [],   // other websites to try when that one cannot be reached (none: Render keeps an old copy of the data)
  caspar: { enabled: true, host: '127.0.0.1', port: 5250, channel: 1, previewChannel: 2, clearAfterOutMs: 0, format: 'json', images: 'file', templateFolder: 'rfp' },
  devices: [],            // vMix / ATEM / HyperDeck: [{ id, type: 'vmix'|'atem'|'hyperdeck', name, host, port, enabled }]
  graphics: {},           // per-graphic overrides: { "scorebug": { "template": "mygfx/bug_lottie", "layer": 20, "format": "json" } }
  outputKey: '',
  machineId: '',
  machineName: '',
  streaming: { host: '', rtmpPort: 1935, srtPort: 8890, api: '', playback: '', hookSecret: '' },   // the online site with a MediaMTX server next to it (see tools/server)
  siteAdmins: [],
  payfast: { merchantId: '', merchantKey: '', passphrase: '', sandbox: false },   // paid streams (lib/pay.js); one PayFast account for the website
  mail: { provider: '', from: '', apiKey: '', smtp: '' },   // email notifications: provider brevo | resend | smtp (see lib/mail.js)
  android: { package: 'com.regemarkfp.rfpmanager', sha256: '36:B9:3B:82:0C:3B:C1:4A:7C:63:88:6C:E0:59:17:30:7C:48:C0:E9:B5:6D:D0:23:F3:D9:26:84:F5:E4:5B:A9' },   // the Android app (android/): its signing key, for /.well-known/assetlinks.json           // the online site: who may set up a server for it (emails)
  standalone: false,        // local mode: false = the PC is the CasparCG bridge (linked to the website, records managed there); true = edit everything on the PC (tests / development)
  remote: true,             // local mode: let team members use this PC's live screens through the website (needs the PC linked)
};

function loadConfig(file, overrides = {}) {
  let user = {};
  if (file && fs.existsSync(file)) {
    try { user = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`config.json is not valid JSON: ${e.message}`); }
  }
  const env = process.env, e = {};
  if (env.MODE) e.mode = env.MODE;
  if (env.PORT) e.port = Number(env.PORT);
  if (env.PUBLIC_URL) e.publicUrl = env.PUBLIC_URL;
  if (env.SHARING_URL) e.sharingUrl = env.SHARING_URL;
  if (env.SUPER_URL) e.superUrl = env.SUPER_URL;
  if (env.ADMIN_URL) e.adminUrl = env.ADMIN_URL;
  if (env.DATA_DIR) e.dataDir = env.DATA_DIR;
  if (env.ALLOW_SIGNUP) e.allowSignup = env.ALLOW_SIGNUP === 'true';
  const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(a[k] || {}, v) : v; return o; };
  let cfg = merge(merge(merge(DEFAULTS, user), e), overrides);
  if (env.GOOGLE_CLIENT_ID) cfg.google.clientId = env.GOOGLE_CLIENT_ID;
  if (env.MONGODB_URI) cfg.mongo.uri = env.MONGODB_URI;
  if (env.MONGODB_DB) cfg.mongo.db = env.MONGODB_DB;
  if (env.MEDIA_DIR) cfg.mediaMirror = env.MEDIA_DIR;
  cfg.streaming = { ...cfg.streaming };
  if (env.STREAM_HOST) cfg.streaming.host = env.STREAM_HOST;
  if (env.STREAM_API) cfg.streaming.api = env.STREAM_API;
  if (env.STREAM_PLAYBACK) cfg.streaming.playback = env.STREAM_PLAYBACK;
  if (env.STREAM_HOOK_SECRET) cfg.streaming.hookSecret = env.STREAM_HOOK_SECRET;
  if (env.STREAM_RTMP_PORT) cfg.streaming.rtmpPort = Number(env.STREAM_RTMP_PORT);
  if (env.STREAM_SRT_PORT) cfg.streaming.srtPort = Number(env.STREAM_SRT_PORT);
  if (env.RFP_STANDALONE) cfg.standalone = env.RFP_STANDALONE === 'true';
  cfg.edge = { ...cfg.edge };                       // Vercel in front of the website (lib/edge.js, deploy/vercel)
  if (env.RFP_EDGE_SECRET) cfg.edge.secret = env.RFP_EDGE_SECRET;
  if (env.RFP_EDGE_WS_HOST) cfg.edge.wsHost = env.RFP_EDGE_WS_HOST;
  cfg.mail = { ...cfg.mail };
  if (env.MAIL_PROVIDER) cfg.mail.provider = env.MAIL_PROVIDER;
  if (env.MAIL_FROM) cfg.mail.from = env.MAIL_FROM;
  if (env.MAIL_API_KEY) cfg.mail.apiKey = env.MAIL_API_KEY;
  if (env.SMTP_URL) { cfg.mail.smtp = env.SMTP_URL; if (!cfg.mail.provider) cfg.mail.provider = 'smtp'; }
  if (env.ANDROID_SHA256) cfg.android = { ...cfg.android, sha256: env.ANDROID_SHA256 };
  cfg.payfast = { ...cfg.payfast };
  if (env.PAYFAST_MERCHANT_ID) cfg.payfast.merchantId = env.PAYFAST_MERCHANT_ID;
  if (env.PAYFAST_MERCHANT_KEY) cfg.payfast.merchantKey = env.PAYFAST_MERCHANT_KEY;
  if (env.PAYFAST_PASSPHRASE) cfg.payfast.passphrase = env.PAYFAST_PASSPHRASE;
  if (env.PAYFAST_SANDBOX) cfg.payfast.sandbox = env.PAYFAST_SANDBOX === 'true';
  if (env.SITE_NAME) cfg.name = env.SITE_NAME;
  if (env.PUBLIC_NAME) cfg.publicName = env.PUBLIC_NAME;
  if (env.SITE_ADMINS) cfg.siteAdmins = env.SITE_ADMINS.split(/[,\s]+/).filter(Boolean);
  if (env.RENDER_EXTERNAL_URL && !cfg.publicUrl) cfg.publicUrl = env.RENDER_EXTERNAL_URL;
  cfg.mode = cfg.mode === 'cloud' ? 'cloud' : 'local';
  return cfg;
}

class App extends EventEmitter {
  constructor(config, configPath) {
    super();
    this.setMaxListeners(50);
    this.config = config; this.configPath = configPath || null; this.root = ROOT; this.cache = new Map();
    this.version = require('../package.json').version;
    this.release = Number(require('../package.json').rfpRelease) || 1;     // numbering series: 1 = the 0.2x builds, 2 = from 0.1.0 on
  }

  get isLocal() { return this.config.mode === 'local'; }
  dataDir() { return path.resolve(this.root, this.config.dataDir || 'data'); }
  mediaFolder() { return this.config.mediaFolder ? path.resolve(this.config.mediaFolder) : path.join(this.dataDir(), 'media'); }

  saveConfig() {
    if (!this.configPath) return;
    const { google, ...rest } = this.config;
    const out = { ...rest, google: { clientId: google.clientId || '' } };
    try { fs.writeFileSync(this.configPath, JSON.stringify(out, null, 2)); }
    catch (e) { if (this.isLocal) throw e; log('Could not save ' + this.configPath + ' (' + e.code + '); settings stay in memory until a restart. Set CONFIG to a writable file.'); }
  }

  async init() {
    const c = this.config;
    if (!c.machineId) { c.machineId = crypto.randomBytes(6).toString('hex'); c.machineName = c.machineName || os.hostname(); this.dirtyConfig = true; }
    if (this.isLocal && !c.outputKey) { c.outputKey = crypto.randomBytes(9).toString('base64url'); this.dirtyConfig = true; }
    if (this.dirtyConfig) this.saveConfig();

    if (c.mongo.uri) {
      const { MongoStore, MongoBlobs } = require('./store-mongo');
      let driver;
      try { driver = this.mongoDriver || require('mongodb'); }
      catch { throw new Error('MongoDB is configured but the driver is missing. Run:  npm install'); }
      this.store = new MongoStore(c.mongo.uri, c.mongo.db, driver);
      await this.store.init();
      this.blobs = new MongoBlobs(this.store);
      log('Database: MongoDB (' + (c.mongo.db || 'default') + ')');
      if (c.mediaMirror) {                        // MEDIA_DIR: every image also as a file (a NAS share)
        const { MirrorBlobs } = require('./blobs');
        this.blobs = new MirrorBlobs(this.blobs, new FileBlobs(() => c.mediaMirror));
        this.store.listType('image').then((imgs) => this.blobs.fill(imgs, log)).catch((e) => log('Could not copy the images to ' + c.mediaMirror + ': ' + e.message));
      }
    } else {
      this.store = new SqliteStore(path.join(this.dataDir(), 'rfpmanager.db'));
      await this.store.init();
      this.blobs = new FileBlobs(() => this.mediaFolder());
      log('Database: SQLite ' + this.store.file);
      if (!this.isLocal) log('WARNING: cloud mode without MONGODB_URI. Data is kept in a local file, which free hosts wipe on every restart.');
    }
    if (this.isLocal) for (const d of await this.store.listAll()) this.cache.set(d.id, d);

    this.seclog = require('./seclog').makeSeclog(this);           // the security log (1.54.0)
    this.auth = makeAuth(this);
    this.domain = makeDomain(this);
    this.syncServer = makeSyncServer(this);
    if (this.isLocal) {
      this.sync = makeSyncClient(this);
      this.devices = makeDevices(this);
      this.devices.start();
      this.gfx = makeGfx(this);
      this.ograf = require('./ograf').makeOgraf(this);      // OGraf (1.22.0): Server API + renderer pages + OGraf outputs next to CasparCG
      await this.gfx.start();
      this.ograf.start();
    }
    this.automation = makeAutomation(this);
    await this.automation.load();
    this.meter = require('./meter').makeMeter(this);                 // live speeds per person and network port (Universe → Live, Sharing)
    if (!this.isLocal) this.meter.start();
    this.sharing = require('./sharing').makeSharing(this);        // shared folders on the NAS (sharing.<website>)
    if (!this.isLocal) this.sharing.start();                              // removal dates, emptying the kept files
    this.ocr = this.isLocal ? require('./ocr').makeOcr(this) : null;
    this.weather = require('./weather').makeWeather(this);        // weather at the venue (1.25.0): OpenWeatherMap through the website, for graphics and Graphics control
    this.lightning = require('./lightning').makeLightning(this);    // lightning near the venue (1.25.0): Xweather through the website, the lightning watch in Graphics control
    this.lightning.on(() => { if (this.gfx && this.gfx.refreshLive) this.gfx.refreshLive().catch(() => {}); if (this.gfx && this.gfx.changed) this.gfx.changed(); });
    this.weather.on(() => { if (this.gfx && this.gfx.refreshLive) this.gfx.refreshLive().catch(() => {}); if (this.gfx && this.gfx.changed) this.gfx.changed(); });   // score reader (1.11.0): values read off a game HUD or a venue scoreboard
    this.rlResults = require('./rlresults').makeRlResults(this);   // Rocket League matches: the result from their games (series or goals)
    this.rocket = require('./rocket').makeRocket(this);          // Rocket League: game data (SOS / Stats API) → CasparCG templates and triggers
    this.rocket.start().catch((e) => require('./util').log('Rocket League:', e.message));
    this.siteBibles = require('./sitebibles').makeSiteBibles(this);   // Bibles kept by the website (verse of the day in every language)
    this.software = require('./software').makeSoftware(this);         // RegemarkFP's apps: GitHub releases copied here, downloads
    this.software.start();
    this.invoices = require('./invoices').makeInvoices(this);         // quotes and invoices (RFPQ… / RFPINV…), editable, signed, paid
    this.deliverables = require('./deliverables').makeDeliverables(this);   // 1.63.0: deliverables and the client's review
    this.broadcasts = require('./broadcasts').makeBroadcasts(this);     // 1.64.0: the Broadcast board (live productions, what is missing)
    this.needs = require('./needs').makeNeeds(this);                    // 1.63.0: "Needs you" on the Studio's home
    this.portal = require('./portal').makePortal(this);               // the client portal: /portal/<key>
    this.ninja = require('./ninja').makeNinja(this);                  // importing from Invoice Ninja
    this.superUser = require('./super').makeSuper(this);              // the superuser page: universe.<website> (health, companies)
    if (!this.isLocal) this.superUser.startWatch();                 // keeps the NAS mirror mounted (1.21.0)
    this.serverUpdates = require('./serverupdates').makeServerUpdates(this);   // Universe → Updates: check GitHub, install now / later / on a schedule
    if (!this.isLocal) this.serverUpdates.start();
    this.releases = require('./releases').makeReleases(this);        // release forms: /release/<key>, signed on the phone
    this.invites = require('./invites').makeInvites(this);            // email invitations to a team: /join/<token>, own password or Google
    this.crewtools = require('./crewtools').makeCrewTools(this);      // crew answers, clashes, the client page, sponsor reports
    this.whatsapp = require('./whatsapp').makeWhatsApp(this);         // WhatsApp Business Cloud API: messages, replies, ticks
    this.bookings = require('./bookings').makeBookings(this);         // booking tracking (/track/<key>), replies by email + WhatsApp
    this.fanzone = require('./fanzone').makeFanZone(this);            // predictions, player of the match, player profiles, sermons
    this.health = require('./health').makeHealth(this);               // weak streams, idle scorers, PCs gone during a show
    this.health.start();
    this.verse = require('./verse').makeVerse(this);
    this.mail = require('./mail').makeMailer(this);
    this.notify = require('./notify').makeNotify(this);
    this.pay = require('./pay').makePay(this);
    this.payments = require('./payments').makePayments(this);   // PayFast for invoices, booking deposits and software
    this.fx = this.isLocal ? null : require('./fx').makeFx(this);   // approximate prices in other currencies (1.23.2)
    this.licenses = this.isLocal ? null : require('./licenses').makeLicenses(this);   // app licences: plans, keys, activation (1.23.0)
    this.streaming = require('./stream').makeStreaming(this);
    this.clips = require('./clips').makeClips(this);
    this.vod = require('./vod').makeVod(this);
    this.youtube = require('./youtube').makeYouTube(this);
    this.ytlive = require('./ytlive').makeYtLive(this);          // scheduling YouTube Live broadcasts (the team's channel)
    this.cms = require('./cms').makeCms(this);
    this.comments = require('./comments').makeComments(this);
    this.chat = require('./chat').makeChat(this);   // 1.57.0: production chat (kept on the website)
    this.analytics = require('./analytics').makeAnalytics(this);
    this.analytics.start();
    this.multiaudio = require('./multiaudio').makeMultiAudio(this);
    this.multiaudio.start();
    this.mcr = require('./mcr').makeMcr(this);           // master control: slates, ad breaks, overlays in the app
    this.mcr.start();
    this.restream = require('./restream').makeRestream(this);
    this.restream.start();
    // game events from the scorers go to master control: on the website directly, from a production PC to its website
    this.on('gameevent', (e) => {
      const ev = { fixtureId: e.fixtureId, kind: e.kind, also: e.also || [], team: e.team || '' };
      if (!this.isLocal) { this.store.get(ev.fixtureId).then((f) => f && this.mcr.gameEvent(f.team, ev)).catch(() => {}); return; }
      if (this.sync && this.sync.linked && this.sync.linked()) this.sync.call('POST', '/api/mcr/event', ev).catch(() => {});
    });
    this.tournament = require('./tournament').makeTournament(this);   // Swiss / round robin / knockout + chess boards (1.51.0)
    this.nearby = require('./nearby').makeNearby(this);           // what is near the venue for call sheets (1.41.0): OpenStreetMap
    this.callsheet = require('./callsheet').makeCallsheet(this);
    this.riders = require('./riders').makeRiders(this);                // tech riders: PDF, email, the venue's answers (1.6.0)
    this.guests = require('./guests').makeGuests(this);                // external producers on one production (1.7.0)
    this.guests.start();
    this.matchcentre = require('./matchcentre').makeMatchCentre(this);
    this.follows = require('./follows').makeFollows(this);         // fans follow teams and clubs: match updates   // public match pages and stats under streams
    this.music = require('./music').makeMusic(this);      // music rights: use log, cue sheets, rights reports
    this.prodreport = require('./prodreport').makeProdReport(this);   // the post-production report
    if (this.devices) this.devices.on('polled', (d) => { if (d.type === 'vmix') this.music.vmixTick(d).catch(() => {}); });
    this.push = require('./push').makePush(this);         // push notifications for the apps (Android, Windows)
    this.pushEvents = require('./push-events').wirePush(this);
    this.streaming.start();
    this.live = makeLive(this);
    this.worship = makeWorship(this);
    this.templates = makeTemplates(this);
    // themes (1.21.0): a theme's folder is loaded in the Studio and kept on the website; the production PC copies the files of the
    // theme in use into its template folder (the old copy of RFP Manager's own templates called functions that no longer existed)
    const TF = require('./themefiles');
    if (!this.isLocal) this.themeFiles = TF.makeThemeFiles(this);
    else this.themeSync = TF.makeThemeSync(this, { linkFields: (fields) => TF.linkByName(fields, this.gfx ? this.gfx.variables('', []).vars.map((v) => v.key) : []) });
    await this.live.start();
    this.timing = require('./timing').makeTiming(this);         // photo-finish systems and timers → athletics (production PC)
    await this.timing.load();
    const { makeRelayServer, makeRelayClient } = require('./relay');
    this.updates = require('./update').makeUpdater(this);
    if (this.isLocal) { this.sync.start(); this.themeSync.start(); this.on('doc', (d) => { if (d && ['theme', 'competition', 'org'].includes(d.type)) { clearTimeout(this.themeSoon); this.themeSoon = setTimeout(() => this.themeSync.run(), 1500); this.themeSoon.unref(); } }); this.relay = makeRelayClient(this); this.updates.start(); this.pcPush = require('./pc-push').makePcPush(this); }
    else { this.relayServer = makeRelayServer(this); this.numberProductions().catch((e) => log('Production numbers:', e.message)); this.invoices.migrate().catch((e) => log('Invoices:', e.message)); this.vod.resume().catch((e) => log('VOD:', e.message)); }
    return this;
  }

  // Lowest level write: stores exactly what it is given and tells everyone.
  async put(doc, { dirty = true } = {}) {
    // a production keeps the number it was given (a form or a PC that had not seen it yet does not take it away)
    if (!this.isLocal && doc.type === 'production' && !doc.deleted && doc.data) {
      const was = await this.store.get(doc.id), keep = was && was.data && was.data.number;
      const number = keep || (await this.productionNumber(doc));
      if (doc.data.number !== number) doc = { ...doc, data: { ...doc.data, number } };
    }
    const isDirty = this.isLocal && dirty;
    const saved = await this.store.put(doc, { dirty: isDirty });
    if (this.isLocal) this.cache.set(saved.id, saved);
    this.emit('doc', saved, { dirty: isDirty });
    return saved;
  }

  async save(team, type, id, data, userId) {
    const ADDED_AT = new Set(['player', 'squad', 'club', 'crewMember']);
    const cur = await this.store.get(id);
    // 1.49.0: when a record was first added (lists can show the newest first); kept from then on
    if (data && typeof data === 'object' && !Array.isArray(data) && ADDED_AT.has(type) && !data.addedAt) data = { ...data, addedAt: (cur && cur.data && cur.data.addedAt) || (cur ? cur.updatedAt : Date.now()) };
    return this.put({ id, team: team || '', type, data, updatedAt: Math.max(Date.now(), cur ? cur.updatedAt + 1 : 0), updatedBy: userId || '', deleted: false });
  }

  // Production numbers (P2026-001): per production team and year, in the order the website first sees them, never
  // reused. Only the website gives them (production PCs get them through sync), so two machines never give the same one.
  async productionNumber(doc) {
    const run = async () => {
      const cur = await this.store.get(doc.id);
      if (cur && cur.data && cur.data.number) return cur.data.number;
      const year = /^\d{4}/.test(doc.data.date || '') ? doc.data.date.slice(0, 4) : String(new Date().getFullYear());
      const key = `prodno:${doc.team}:${year}`;
      let n = Number(await this.store.kvGet(key)) || 0;
      if (!n) for (const p of await this.store.list(doc.team, 'production')) { const m = new RegExp(`^P${year}-(\\d+)$`).exec((p.data && p.data.number) || ''); if (m) n = Math.max(n, Number(m[1])); }
      n++;
      await this.store.kvSet(key, n);
      return `P${year}-${String(n).padStart(3, '0')}`;
    };
    this._prodNo = (this._prodNo || Promise.resolve()).then(run, run);
    return this._prodNo;
  }
  // productions saved before numbers existed get theirs, oldest first (on the website, at start)
  async numberProductions() {
    if (this.isLocal) return;
    const all = (await this.store.listType('production')).filter((d) => !d.deleted && !(d.data && d.data.number));
    all.sort((a, b) => String(a.data.date || '').localeCompare(String(b.data.date || '')) || (a.updatedAt || 0) - (b.updatedAt || 0));
    for (const d of all) await this.save(d.team, 'production', d.id, d.data, d.updatedBy || '');
  }

  // A user edit: applies the record rules (match names, automatic productions…) around the save.
  async write(team, type, id, data, userId) {
    const cur = await this.store.get(id);
    const clean = await this.domain.beforeSave(team, type, id, clone(data), cur && !cur.deleted ? cur : null, userId);
    const doc = await this.save(team, type, id, clean, userId);
    await this.domain.afterSave(doc, userId);
    return doc;
  }

  async remove(id, userId) {
    const cur = await this.store.get(id);
    if (!cur || cur.deleted) return null;
    const doc = await this.put({ ...cur, data: {}, deleted: true, updatedAt: Math.max(Date.now(), cur.updatedAt + 1), updatedBy: userId || '' });
    await this.domain.afterSave(doc, userId);
    return doc;
  }

  async close() {
    if (this.streaming) this.streaming.stop();
    if (this.analytics) await this.analytics.stop();
    if (this.multiaudio) this.multiaudio.stop();
    if (this.mcr) this.mcr.stop();
    if (this.restream) this.restream.stop();
    if (this.pushEvents) this.pushEvents.stop();
    if (this.pcPush) this.pcPush.stop();
    if (this.timing) this.timing.stop();
    if (this.software) this.software.stop();
    if (this.guests) this.guests.stop();
    if (this.bookings) this.bookings.stop();
    if (this.whatsapp) this.whatsapp.stop();
    if (this.health) this.health.stop();
    if (this.themeSync) this.themeSync.stop();
    if (this.superUser) this.superUser.stopWatch();
    if (this.live) this.live.close();
    if (this.sync) this.sync.stop();
    if (this.updates) this.updates.stop();
    if (this.serverUpdates) this.serverUpdates.stop();
    if (this.sharing) this.sharing.stop();
    if (this.meter) this.meter.stop();
    if (this.gfx) this.gfx.stop();
    if (this.ograf) this.ograf.stop();
    if (this.rocket) this.rocket.stop();
    if (this.automation && this.automation.stopClock) this.automation.stopClock();
    if (this.devices) this.devices.close();
    if (this.store) await this.store.close();
  }
}

module.exports = { App, loadConfig, ROOT, DEFAULTS };
