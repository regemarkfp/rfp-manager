'use strict';
// 1.21.0: the NAS mirror not mounted (9 Dec 2026) – noticed, mounted through the root helper, shown in Universe, the
// superusers emailed, and nothing written to the bare folder meanwhile.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { boot, client } = require('./helpers');
const fakeMongo = require('./fake-mongo');

test('NAS guard: a NAS folder that should be a mount point but is not', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfp-nasguard-'));
  const nas = path.join(tmp, 'nas'); fs.mkdirSync(nas);
  const fstab = path.join(tmp, 'fstab'); fs.writeFileSync(fstab, `# test\nLABEL=nas ${nas} ext4 defaults,nofail 0 2\n`);
  const calls = path.join(tmp, 'calls.txt');
  const helper = path.join(tmp, 'rfp-nas-mount');
  fs.writeFileSync(helper, `#!/bin/sh\necho "$*" >> "${calls}"\nif [ "$1" = mount ]; then echo "The mount did not take" >&2; exit 1; fi\necho "done fstab"\n`, { mode: 0o755 });
  const app = await boot({ mode: 'cloud', allowSignup: true, superUsers: ['boss@site.example'], nasDir: nas, sharingDir: path.join(nas, 'sharing'), fstabFile: fstab, nasMountHelper: helper, nasWatch: false,
    mail: { provider: 'test', from: 'RFP <rfp@example.com>' }, mongo: { uri: 'mongodb://fake-' + Math.random(), db: 'rfp' } }, { mongoDriver: fakeMongo });
  t.after(() => app.stop());
  const admin = client(app.url), su = client(app.url);
  await admin.post('/api/auth/signup', { name: 'Pat', email: 'admin@example.com', password: 'correct horse' });
  const team = (await admin.post('/api/orgs', { name: 'Demo Media' })).data.id;

  // noticed: fstab has a line for the folder, but it is not a mount point
  const st = await app.superUser.checkNas();
  assert.equal(st.problem, 'not-mounted');
  // nothing lands on the system disk meanwhile
  const r = await admin.post('/api/share', { name: 'Interviews', team });
  assert.equal(r.status, 503);
  assert.match(r.data.error, /NAS is not mounted/);
  assert.ok(!fs.existsSync(path.join(nas, 'sharing')), 'no folder written into the bare NAS folder');

  // the watchdog tries to mount it and tells the superusers
  await app.superUser.watchNas();
  assert.match(fs.readFileSync(calls, 'utf8'), /^mount$/m);
  const mail = app.mail.outbox.find((m) => m.to.includes('boss@site.example') && /not mounted/i.test(m.subject));
  assert.ok(mail, 'the superusers are told');
  await app.superUser.watchNas();
  assert.equal(app.mail.outbox.filter((m) => /not mounted/i.test(m.subject)).length, 1, 'once an hour, not every minute');

  // Universe: the state, and the buttons (superusers only)
  assert.equal((await admin.get('/api/super/nas/state')).status, 401);
  await su.post('/api/super/reset', { email: 'boss@site.example' });
  const token = /\?set=([\w-]+)/.exec(app.mail.outbox.find((m) => /superuser password/i.test(m.subject)).text)[1];
  await su.post('/api/super/password', { token, password: 'a long enough secret' });
  const s2 = (await su.get('/api/super/nas/state')).data;
  assert.equal(s2.problem, 'not-mounted');
  assert.ok(s2.guard.since > 0 && s2.guard.tries >= 1);
  const m = await su.post('/api/super/nas/mount', {});
  assert.equal(m.status, 400);
  assert.match(m.data.error, /did not take/);
  assert.equal((await su.post('/api/super/nas/harden', {})).data.result, 'done fstab');
  assert.match(fs.readFileSync(calls, 'utf8'), /^harden$/m);
  assert.equal((await su.get('/api/super/nas')).data.problem, 'not-mounted');

  // a folder with no fstab line and no mirror is just a folder: no alarm
  fs.writeFileSync(fstab, '# nothing\n');
  assert.equal((await app.superUser.checkNas()).problem, '');
  assert.ok(app.mail.outbox.some((x) => /NAS is back/.test(x.subject)), 'and the superusers hear it is back');
  assert.equal((await admin.post('/api/share', { name: 'Interviews', team })).status, 200);
});
