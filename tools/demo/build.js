'use strict';
// 1.56.0: builds public/demo/data.json for the website's /demo page. Boots a throwaway local RFP Manager, makes an
// invented match for each sport, and keeps the data the real graphics engine sends each graphic (no real people).
// Run: node tools/demo/build.js   (needs Node 22, like the app)
const fs = require('node:fs');
const path = require('node:path');
const { boot, client, liveClient, until } = require('../../tests/helpers');

const OUT = path.join(__dirname, '..', '..', 'public', 'demo', 'data.json');
const CLUBS = {
  A: { name: 'Riverside Lions', graphicName: 'Lions', abbreviation: 'LIO', primaryColor: '#e8a317', secondaryColor: '#1b1b1b' },
  B: { name: 'Hillcrest Eagles', graphicName: 'Eagles', abbreviation: 'EAG', primaryColor: '#1478d8', secondaryColor: '#ffffff' },
};
const FIRST = ['Alex', 'Sam', 'Jordan', 'Chris', 'Taylor', 'Morgan', 'Jamie', 'Casey', 'Riley', 'Drew', 'Quinn', 'Robin', 'Kai', 'Lee', 'Max'];
const LAST = ['Demo', 'Example', 'Sample', 'Mockup', 'Pretend', 'Model', 'Prototype', 'Draft', 'Sketch', 'Proof', 'Trial', 'Pilot', 'Preview', 'Rehearsal', 'Showcase'];
const OFFICIALS = [{ role: 'Referee', name: 'Robin Demo' }, { role: 'Assistant referee 1', name: 'Jamie Example' }, { role: 'Assistant referee 2', name: 'Casey Sample' }];

// what each sport shows: [graphic id, params] – the buttons on the page are made from these
const SPORTS = {
  rugby: { sport: 'Rugby', size: 15, gfx: [['sport_bug'], ['sport_score_lt'], ['sport_last_lt'], ['sport_lineup_fs', { team: 'A' }], ['sport_player_lt', { player: 'A1' }], ['sport_referee_lt'], ['sport_stats_fs'], ['sport_summary_fs'], ['sport_wipe_try']],
    events: [['score', 'try', 'A', 11], ['score', 'conv', 'A', 10], ['score', 'pen', 'B', 10], ['score', 'try', 'B', 14]] },
  football: { sport: 'Football', size: 11, gfx: [['sport_bug'], ['sport_score_lt'], ['sport_last_lt'], ['sport_lineup_fs', { team: 'A' }], ['sport_player_lt', { player: 'A1' }], ['sport_referee_lt'], ['sport_stats_fs'], ['sport_summary_fs'], ['sport_wipe_goal']],
    events: [['score', 'goal', 'A', 9]] },
  netball: { sport: 'Netball', size: 7, gfx: [['sport_bug'], ['sport_score_lt'], ['sport_lineup_fs', { team: 'A' }], ['sport_player_lt', { player: 'A1' }], ['sport_referee_lt'], ['sport_stats_fs'], ['sport_summary_fs'], ['sport_wipe']],
    events: [['score', 'goal', 'A', 1], ['score', 'goal', 'B', 1], ['score', 'goal', 'A', 2], ['score', 'goal', 'A', 1]] },
  basketball: { sport: 'Basketball', size: 10, gfx: [['sport_bug'], ['sport_score_lt'], ['sport_lineup_fs', { team: 'A' }], ['sport_player_lt', { player: 'A1' }], ['sport_referee_lt'], ['sport_stats_fs'], ['sport_summary_fs'], ['sport_wipe']],
    events: [['score', 'two', 'A', 1], ['score', 'three', 'B', 2], ['score', 'two', 'A', 3], ['score', 'ft', 'B', 1]] },
};

(async () => {
  const app = await boot();
  try {
    const c = client(app.url);
    await c.post('/api/auth/signup', { name: 'Alex Demo', email: 'alex.demo@example.com', password: 'demo password ' + Math.random() });
    const team = (await c.post('/api/orgs', { name: 'Demo Productions' })).data.id;
    const put = async (type, id, data) => { const r = await c.put(`/api/docs/${type}/${id}?team=${team}`, { data }); if (r.status !== 200) throw new Error(type + ' ' + id + ': ' + JSON.stringify(r.data)); };
    await put('venue', 'venue_demo', { name: 'Demo Park', city: 'Demo City', country: 'South Africa' });
    for (const k of ['A', 'B']) await put('club', 'club_' + k, CLUBS[k]);
    const out = { built: new Date().toISOString().slice(0, 10), sports: {} };
    for (const [key, sp] of Object.entries(SPORTS)) {
      for (const k of ['A', 'B']) {
        for (let i = 1; i <= sp.size; i++) await put('player', `p_${key}_${k}${i}`, { name: FIRST[(i - 1 + (k === 'B' ? 7 : 0)) % FIRST.length], surname: LAST[(i - 1 + (k === 'B' ? 4 : 0)) % LAST.length], dateOfBirth: '2000-01-01' });
        await put('squad', `sq_${key}_${k}`, { club: 'club_' + k, sport: sp.sport, ageGroup: '1st', players: Array.from({ length: sp.size }, (_, i) => ({ number: String(i + 1), player: `p_${key}_${k}${i + 1}`, captain: i === 0 })) });
      }
      await put('fixture', 'fx_' + key, { sport: sp.sport, team1: `sq_${key}_A`, team2: `sq_${key}_B`, venue: 'venue_demo', startDate: '2026-12-31', startTime: '15:00', referee: 'Robin Demo' });
      const lc = await liveClient(app, { cookie: c.cookie(), fixture: 'fx_' + key, role: 'control' });
      try {
        await lc.send('rfp', 'onAir', { fixtureId: 'fx_' + key });
        const setup = Object.assign({}, lc.state.sport.setup, { officials: OFFICIALS });
        const events = sp.events.map(([type, k, t, p], i) => ({ id: 'e' + i, type, key: k, team: t, player: `p_${key}_${t}${p}`, gt: (i + 1) * 240000, ct: `${(i + 1) * 4}'` }));
        await lc.send('sport', 'apply', { version: lc.state.sport.version, setup, events });
        await until(() => lc.state.sport.events && lc.state.sport.events.length === events.length, 3000, 'events');
        const gfx = [];
        for (const [id, p0] of sp.gfx) {
          const g = lc.catalog.find((x) => x.id === id);
          if (!g) { console.warn('no graphic', id); continue; }
          const params = Object.assign({}, p0); if (params.player) params.player = params.playerId = `p_${key}_${params.player}`;
          const data = (await lc.send('gfx', 'data', { id, params })).data;
          gfx.push({ id, name: g.name.replace(/\s*\((FS|LT)\)$/, ''), kind: g.kind, template: g.template, data });
        }
        // what every graphic of the sport shares is kept once (base); each graphic keeps only its own values
        const base = {};
        for (const [k, v] of Object.entries(gfx[0].data)) if (gfx.every((g) => g.data[k] === v)) base[k] = v;
        for (const g of gfx) g.data = Object.fromEntries(Object.entries(g.data).filter(([k, v]) => base[k] !== v));
        out.sports[key] = { name: sp.sport, base, gfx };
        console.log(key, gfx.map((g) => g.id).join(' '));
      } finally { lc.close(); }
    }
    // cricket (1.60.0): a T20 innings scored ball by ball through the real cricket engine
    {
      const key = 'cricket';
      for (const k of ['A', 'B']) {
        for (let i = 1; i <= 11; i++) await put('player', `player_cr_${k}${i}`, { name: FIRST[(i - 1 + (k === 'B' ? 7 : 0)) % FIRST.length], surname: LAST[(i - 1 + (k === 'B' ? 4 : 0)) % LAST.length], dateOfBirth: '2000-01-01' });
        await put('squad', `squad_cr_${k}`, { club: 'club_' + k, sport: 'Cricket', ageGroup: '1st', players: Array.from({ length: 11 }, (_, i) => ({ number: String(i + 1), player: `player_cr_${k}${i + 1}`, captain: i === 0, position: i === 5 ? 'Wicketkeeper' : '' })) });
      }
      await put('fixture', 'fixture_cr', { sport: 'Cricket', team1: 'squad_cr_A', team2: 'squad_cr_B', venue: 'venue_demo', startDate: '2026-12-31', startTime: '10:00' });
      const lc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_cr', role: 'control' });
      try {
        await lc.send('rfp', 'onAir', { fixtureId: 'fixture_cr' });
        const A = lc.state.match.teamA.players, B = lc.state.match.teamB.players;
        await lc.send('score', 'toss', { winner: 'A', decision: 'bat' });
        await lc.send('score', 'startInnings', { battingTeam: 'A' });
        await lc.send('score', 'striker', { id: A[0].id }); await lc.send('score', 'nonStriker', { id: A[1].id });
        // eight overs: [runs, extras] per ball; W = a wicket (the next batter comes in on strike)
        const overs = ['1 0 4 0 1 1', '0 4 1 1 6 0', '1 W 0 2 1 4', '0 1 1 0 4 1', '6 1 0 1 1 2', '0 0 4 1 W 1', '1 1 2 0 4 1', '0 6 1 1 0 1'];
        let next = 2;
        for (let o = 0; o < overs.length; o++) {
          await lc.send('score', 'bowler', { id: B[10 - (o % 4)].id, force: true });
          for (const b of overs[o].split(' ')) {
            if (b === 'W') { await lc.send('score', 'ball', { runs: 0, wicket: { kind: 'caught', fielderId: B[3].id } }); await lc.send('score', 'striker', { id: A[next++].id }); }
            else await lc.send('score', 'ball', { runs: Number(b), boundary: b === '4' || b === '6' });
          }
        }
        await until(() => lc.state.stats.innings[0] && lc.state.stats.innings[0].overs === '8', 3000, 'eight overs');
        const ids = [['scorebug'], ['batters_lt'], ['bowler_lt'], ['partnership_lt'], ['over_summary'], ['batting_card', { innings: 0 }], ['bowling_card', { innings: 0 }], ['match_intro'], ['squad', { team: 'A' }], ['wipe_four'], ['wipe_six'], ['wipe_wicket']];
        const gfx = [];
        for (const [id, p0] of ids) {
          const g = lc.catalog.find((x) => x.id === id);
          if (!g || g.hidden) { console.warn('no graphic', id); continue; }
          const data = (await lc.send('gfx', 'data', { id, params: p0 || {} })).data;
          gfx.push({ id, name: g.name.replace(/\s*\((FS|LT)\)$/, '').replace(' (large ⇄ mini)', ''), kind: g.kind, template: g.template, data });
        }
        const base = {};
        for (const [k, v] of Object.entries(gfx[0].data)) if (gfx.every((g) => g.data[k] === v)) base[k] = v;
        for (const g of gfx) g.data = Object.fromEntries(Object.entries(g.data).filter(([k, v]) => base[k] !== v));
        // the batters still to come, for the demo's WICKET button
        const order = A.slice(next).map((p) => { const w = String(p.name || '').trim().split(/\s+/); return { first: w[0] || '', last: w.slice(1).join(' ') || w[0] || '' }; });
        out.sports[key] = { name: 'Cricket', base, gfx, order };
        console.log(key, gfx.map((g) => g.id).join(' '));
      } finally { lc.close(); }
    }
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(out));
    console.log('wrote', OUT, Math.round(fs.statSync(OUT).size / 1024) + ' KB');
  } finally { await app.stop(); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
