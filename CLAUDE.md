# RFP Manager (to be renamed RFP Production Controller) – notes for Claude Code

Put this file in the root of the `rfp-manager` repo. Claude Code reads it at the start of every session.

## What it is
RegemarkFP's all-in-one production platform (owner: Ruan, RegemarkFP (Pty) Ltd, Bloemfontein, South Africa).
One Node.js app (no framework, no build step) that runs in two modes:
- **Website / cloud** (`mode: 'cloud'`): regemarkfp.com (public site), admin.regemarkfp.com (the Studio), sharing.,
  universe. (superuser), stream. (MediaMTX). It runs on Ruan's home server (`rfp-server`, Ubuntu, MongoDB, RAID NAS at
  /srv/nas) behind a Cloudflare tunnel. It updates itself from GitHub `main` at 04:30, or straight away with
  `sudo rfp-autoupdate`.
- **Production PC** (local): the same app on the PC at a production (CasparCG graphics, scorers, Graphics control,
  vMix/ATEM, OGraf). It syncs with the website (lib/sync.js) and updates itself from GitHub releases.

## Map
- `lib/api.js`: every HTTP route. `lib/http.js`: static files, `versioned()` (adds `?v=<version>` to scripts).
- `lib/auth.js`: sessions and throttle. `lib/seclog.js`: security log and account lock.
- `lib/hub.js`: WebSocket for the Studio. `lib/live.js`: live screens and `/live/api`.
- `lib/gfx.js`: graphics catalog, `buildData`, CasparCG AMCP.
- Feature modules: `lib/tournament.js`, `lib/trust.js`, `lib/stream.js`, `lib/sync.js`, `lib/pay.js` (PayFast), `lib/mail.js` and others.
- `shared/`: code used by both server and browser (UMD). The key one is `schema.js` (all record types, fields, roles
  `Schema.CAN`). Others include `brackets.js`, `scoring.js`, `cricket.js`, `sports.js`, `a11y.js`, `narrow.js`, `chesspieces.js` and `vendor/chess.js`.
- `public/`: the Studio SPA (`index.html`, `public/js/*.js` with `App`, `h()`, `UI`), the website
  (`home.html`, `public/js/public.js`, `watch.html`), the live screens (`public/live/`), Sharing (`public/sharing/`) and
  Universe (`super.html`).
- `templates/rfp/`: CasparCG HTML templates (`lib/rfx.js` runtime, `onCgData`, `?demo` modes).
- `tests/`: `node --test`. `tests/helpers.js` gives `boot()` (a real server on a free port), `client()` and `until()`.
  `tests/fake-mongo.js` is used for cloud mode.
- `DESIGN.md`: the design system. **Read it before any UI work.**

## House rules (Ruan's, always)
1. **Version every change.** Bump `package.json` and add a `### X.Y.Z` section at the top of README.md's change list,
   in plain English for Ruan. Never reuse a version number.
2. **Never commit or touch `public/app/rfp-manager.apk` or `rfp-manager.json`.** CI builds and commits them.
3. **Ask before committing or pushing**, unless Ruan said "commit". Work on `main` is fine (that's how it has been
   done). Always `git pull` right before committing, because the scheduled agents and CI also push.
4. **Demo and test data is always invented.** Use Alex Demo, `@example.com`, `+27 82 000 0001`. Never real names, phones or IDs.
5. **Secrets.** Never print, commit or repeat keys (Xweather, OpenWeatherMap, PayFast, WhatsApp, Firebase, Google,
   YouTube, machine keys). Never type passwords. Never change Cloudflare or DNS; Ruan does that.
6. **Design.**
   - Ruan's mock-ups win: build them exactly.
   - Fonts: Saira headings, Barlow text. Colours: #232323 dark, #00ff82 green.
   - Every slant is 20° (0.364 px across per px down).
   - No "RFP" text next to the logo.
   - Prefer dropdowns to text boxes.
   - On phones, pages scroll only up and down: stack things, never cut them off.
7. **Writing.** Plain English, short. Comments note the version that added something, e.g. `// 1.54.0`.
8. Keep the website and Studio accessible (WCAG AA). `shared/a11y.js` fills gaps; don't rely on it.
9. The cricket CG Motion package must not be given away in full.
10. No home street address in public data (SEO, Trust centre).

## Working
- Run the tests with `npm test`; it takes about 3 minutes. A known flake that passes when run alone: sync "a new
  production PC links … images included". ("adverts: run dates…" was fixed in 1.65.0: it now waits for the clip volume.)
- Screenshots and checks: the Playwright scripts in the migration kit's `tools/` boot a test server
  (`tests/helpers.js`) and shoot pages.
  - `phonescan.js` checks every page at 390×844 for anything sticking out sideways.
  - `audit.js` runs axe-core.
- Ruan works from his phone a lot. Show screenshots of UI changes, and keep the replies short.

## State at migration (26 Dec 2026)
- `main` = **1.54.3**. 1.54.1 (the smoother website stinger) is committed. History was rewritten on 26 Dec, so
  commit IDs from before then (e.g. 43f9aef for 1.54.0) no longer exist; old clones must be cloned again.
- The scheduled legal check (24 Dec) made **1.54.2-legal** (zip and patch in that run's session) on top of 1.54.0.
  Apply it with `git apply -3 RFPManager-1.54.2-legal.patch` and give it a new version number (1.54.2/1.54.3 are taken).
- **1.54.3 (security):** the Android signing key, its passwords and `config.json` were removed from the repo and its
  history (and so was an old `data/rfpmanager.db`). The keystore is now the Actions secrets `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_PROPERTIES`;
  `android.yml` writes them at build time. `.gitignore` keeps them out. Still to do by Ruan:
  - plan a new signing key (it was public, so treat it as known; phones will need one reinstall, and
    `android.sha256` in `lib/app.js` must change with it);
  - revoke the old machine key and change the output key.
- Two scheduled tasks (claude.ai) check the code every week and write reports to the claude.ai Project
  (`claude/audits/…`):
  - "RFP security watch" on Mondays at 21:43;
  - "RFP legal & cost watch" on Thursdays at 21:17.
- Ideas not built yet:
  - "Cleared to air" consent lamps in Graphics control;
  - the RFP Production Controller rename (display names only);
  - the Graphics control Fields panel (athletics);
  - NDI;
  - F1/OpenF1;
  - rugby graphics fixes (details needed from Tiaan, a coach who sends feedback through Ruan).
- Full history: the claude.ai Project docs `claude/RFPManager-status-latest.md` and `RFPManager-status.md`. Download
  them into `docs/history/` if you want them in the repo.
