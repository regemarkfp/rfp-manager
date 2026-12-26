'use strict';
// 1.21.9: Graphics control in Ruan's layout – the Comparison graphic and the stream title in the header
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, until, seed, liveClient } = require('./helpers');

test('comparison at this stage + stream title for Graphics control', async () => {
  const app = await boot({});
  try {
    const c = client(app.url);
    await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
    const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
    await seed(c, team);
    const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
    await put('club', 'club_che', { name: 'Eagles', graphicName: 'Eagles', abbreviation: 'EAG', primaryColor: '#f2c200' });
    await put('club', 'club_bul', { name: 'Giants', graphicName: 'Giants', abbreviation: 'GIA', primaryColor: '#b8262a' });
    for (const k of ['a', 'b']) {
      for (let i = 1; i <= 11; i++) await put('player', `player_${k}${i}x`, { name: 'Demo', surname: k.toUpperCase() + i });
      await put('squad', `squad_cr_${k}`, { club: k === 'a' ? 'club_che' : 'club_bul', sport: 'Cricket', players: Array.from({ length: 11 }, (_, i) => ({ number: String(i + 1), player: `player_${k}${i + 1}x` })) });
    }
    await put('fixture', 'fixture_cmp', { sport: 'Cricket', team1: 'squad_cr_a', team2: 'squad_cr_b', startDate: '2026-12-10', startTime: '10:00' });
    const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_cmp', role: 'stats' });
    try {
      await until(() => app.gfx.fixtureId === 'fixture_cmp' && sc.state, 3000, 'on air');
      assert.match(sc.state.rfp.title, /^CRICKET: EAGLES VS GIANTS/);
      const A = sc.state.match.teamA.players, B = sc.state.match.teamB.players;
      const innings = async (bat, bowl, runs, wkt) => {
        await sc.send('score', 'startInnings', { battingTeam: bat === A ? 'A' : 'B' });
        await sc.send('score', 'striker', { id: bat[0].id }); await sc.send('score', 'nonStriker', { id: bat[1].id });
        for (let o = 0; o < 3; o++) {
          await sc.send('score', 'bowler', { id: bowl[10 - o].id });
          for (let b = 0; b < 6; b++) {
            if (wkt && o === 1 && b === 0) { await sc.send('score', 'ball', { runs: 0, wicket: { kind: 'bowled' } }); await sc.send('score', 'striker', { id: bat[2].id }); continue; }
            await sc.send('score', 'ball', { runs });
          }
        }
      };
      await innings(A, B, 2, true);                       // 3 overs: 34-1
      await sc.send('score', 'endInnings', {});
      await innings(B, A, 1, false);                      // 3 overs: 18-0
      const d = (await sc.send('gfx', 'data', { id: 'comparison_lt', params: {} })).data;
      assert.equal(d.line1, 'AFTER 3 OVERS');
      assert.match(d.line2, /EAG WERE 34-1/);
      assert.match(d.line2, /18-0/);
      assert.equal(String(d.compare_runs), '34');
      // keyboard shortcuts are kept for the team (1.21.12)
      await sc.send('gfx', 'hotkeys', { map: { 'g:worm:Worm fullscreen': { key: 'F5', page: 'main' }, take: { key: 'Shift+T' }, bad: { key: '' } } });
      await until(() => sc.state.hotkeys && sc.state.hotkeys.take, 3000, 'hotkeys');
      assert.deepEqual(sc.state.hotkeys, { 'g:worm:Worm fullscreen': { key: 'F5', page: 'main' }, take: { key: 'Shift+T', page: '' } });
      // the F-key grid (1.55.0): one layout per sport, only F1–F10 / Shift+F1–F10, an emptied key stays empty, junk is dropped
      await sc.send('gfx', 'fkeys', { layout: 'cricket', map: { F9: { g: 'weather_fs', p: { team: 'X', extra: 1 } }, 'Shift+F4': { g: 'squad', p: { team: 'B' } }, F3: null, F11: { g: 'worm' }, 'Alt+F1': { g: 'worm' } } });
      await sc.send('gfx', 'fkeys', { layout: 'sport:rugby', map: { F1: { g: 'sport_clock' }, 'Ctrl+F10': { g: 'countdown' }, 'Ctrl+Shift+F1': { g: 'worm' } } });
      await until(() => sc.state.fkeys && sc.state.fkeys['sport:rugby'], 3000, 'F-keys');
      assert.deepEqual(sc.state.fkeys, { cricket: { F9: { g: 'weather_fs', p: {} }, 'Shift+F4': { g: 'squad', p: { team: 'B' } }, F3: null }, 'sport:rugby': { F1: { g: 'sport_clock', p: {} }, 'Ctrl+F10': { g: 'countdown', p: {} } } });
      await sc.send('gfx', 'fkeys', { layout: 'sport:rugby', map: {} });   // all back to the defaults
      await until(() => !sc.state.fkeys['sport:rugby'], 3000, 'F-key layout reset');
      await assert.rejects(sc.send('gfx', 'fkeys', { layout: 'bad layout!', map: {} }), /Unknown F-key layout/);
    } finally { sc.close(); }
  } finally { await app.stop(); }
});

// 1.21.14: the Competition tab – tournament / match boundaries, mini standings (PTS), DRS timer, the competition's colours,
// lower thirds beside the mini score bar
test('competition graphics, competition colours and the score bar turning mini for lower thirds', async () => {
  const app = await boot({});
  try {
    const c = client(app.url);
    await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
    const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
    await seed(c, team);
    const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
    await put('club', 'club_che', { name: 'Eagles', graphicName: 'Eagles', abbreviation: 'EAG', primaryColor: '#f2c200' });
    await put('club', 'club_bul', { name: 'Giants', graphicName: 'Giants', abbreviation: 'GIA', primaryColor: '#b8262a' });
    for (const k of ['a', 'b']) {
      for (let i = 1; i <= 11; i++) await put('player', `player_${k}${i}x`, { name: 'Demo', surname: k.toUpperCase() + i });
      await put('squad', `squad_cr_${k}`, { club: k === 'a' ? 'club_che' : 'club_bul', sport: 'Cricket', players: Array.from({ length: 11 }, (_, i) => ({ number: String(i + 1), player: `player_${k}${i + 1}x` })) });
    }
    await put('competition', 'comp_t20', { name: 'Demo T20', sport: 'Cricket', season: 'Season 5', primaryColor: '#123456', secondaryColor: '#00cc66', teams: [{ team: 'squad_cr_a' }, { team: 'squad_cr_b' }] });
    await put('fixture', 'fixture_c1', { sport: 'Cricket', competition: 'comp_t20', team1: 'squad_cr_a', team2: 'squad_cr_b', startDate: '2026-12-10', startTime: '10:00' });
    const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_c1', role: 'stats' });
    try {
      await until(() => app.gfx.fixtureId === 'fixture_c1' && sc.state, 3000, 'on air');
      const A = sc.state.match.teamA.players, B = sc.state.match.teamB.players;
      await sc.send('score', 'startInnings', { battingTeam: 'A' });
      await sc.send('score', 'striker', { id: A[0].id }); await sc.send('score', 'nonStriker', { id: A[1].id });
      await sc.send('score', 'bowler', { id: B[10].id });
      for (const runs of [4, 6, 4, 1, 0, 6]) await sc.send('score', 'ball', runs >= 4 ? { runs, boundary: true } : { runs });
      const data = async (id, p) => (await sc.send('gfx', 'data', { id, params: p || {} })).data;
      const m4 = await data('match_fours'), m6 = await data('match_sixes');
      assert.equal(String(m4.value), '2'); assert.equal(String(m6.value), '2');
      assert.equal(m6.label1, 'THIS MATCH'); assert.equal(m6.label2, 'SIXES');
      // another scored match of the competition counts for the tournament
      await app.save(team, 'fixture', 'fixture_c0', { sport: 'Cricket', competition: 'comp_t20', team1: 'squad_cr_b', team2: 'squad_cr_a', startDate: '2026-12-09', startTime: '10:00', live: { kind: 'cricket', match: sc.state.match } }, '');
      const t6 = await data('tour_sixes');
      assert.equal(t6.label1, 'TOURNAMENT'); assert.equal(String(t6.value), '4');
      // every graphic carries the competition's colours
      assert.equal(t6.comp_color1, '#123456'); assert.equal(t6.comp_color2, '#00cc66'); assert.equal(m4.comp_name, 'DEMO T20');
      assert.equal((await data('scorebug')).comp_color1, '#123456');
      // standings: PTS, short names
      const st = await data('standings_mini');
      assert.equal(st.h5, 'PTS'); assert.equal(st.r1_short.length > 0, true); assert.match(st.line1, /STANDINGS/);
      assert.equal((await data('standings_fs')).h5, 'PTS');
      // DRS timer counts down from 15
      assert.equal((await data('drs_timer')).value, '15');
      // the mini batting card: first names and surnames
      const bm = await data('batting_mini');
      assert.equal(bm.b1_first, 'DEMO'); assert.equal(bm.b1_last, 'A1'); assert.equal(bm.subtitle, 'BATTING ORDER');
      // squad with pictures: 11
      assert.equal(String((await data('squad', { team: 'A' })).count), '11');
      // a lower third turns the large score bar mini, and it grows back when it goes off
      await sc.send('gfx', 'show', { id: 'scorebug', params: {}, overrides: {}, preview: false });
      await until(() => sc.state.gfx.bugSize === 'large', 3000, 'bug large');
      await sc.send('gfx', 'show', { id: 'batter_lt', params: {}, overrides: {}, preview: false });
      assert.equal(app.gfx.bugSize, 'mini');
      await sc.send('gfx', 'hide', { id: 'batter_lt' });
      await until(() => app.gfx.bugSize === 'large', 3000, 'bug large again');
      // the operator's own mini stays mini after a lower third
      const key = app.gfx.onAirList().find((e) => e.graphicId === 'scorebug').key;
      await sc.send('gfx', 'invoke', { key, method: 'mini' });
      await sc.send('gfx', 'show', { id: 'batter_lt', params: {}, overrides: {}, preview: false });
      await sc.send('gfx', 'hide', { id: 'batter_lt' });
      await new Promise((r) => setTimeout(r, 1000));
      assert.equal(app.gfx.bugSize, 'mini');
      // NEXT on the score bar switches size; straight in as the mini bar
      await sc.send('gfx', 'invoke', { key, method: 'next' });
      assert.equal(app.gfx.bugSize, 'large');
      await sc.send('gfx', 'hide', { id: 'scorebug' });
      await sc.send('gfx', 'show', { id: 'scorebug', params: { size: 'mini' }, overrides: {}, preview: false });
      assert.equal(app.gfx.bugSize, 'mini');
    } finally { sc.close(); }
  } finally { await app.stop(); }
});

// 1.21.15: big moments go on the score bar's strip for a while, then the operator's own text comes back
test('score bar strip: moments (wicket, fifty) and back to the typed text', async () => {
  const app = await boot({ caspar: { momentMs: 400 } });
  try {
    const c = client(app.url);
    await c.post('/api/auth/signup', { name: 'Tester', email: 'tester@example.com', password: 'correct horse' });
    const team = (await c.post('/api/orgs', { name: 'Test Org' })).data.id;
    await seed(c, team);
    const put = (type, id, data) => c.put(`/api/docs/${type}/${id}?team=${team}`, { data });
    await put('club', 'club_che', { name: 'Eagles', graphicName: 'Eagles', abbreviation: 'EAG' });
    await put('club', 'club_bul', { name: 'Giants', graphicName: 'Giants', abbreviation: 'GIA' });
    for (const k of ['a', 'b']) {
      for (let i = 1; i <= 11; i++) await put('player', `player_${k}${i}x`, { name: 'Demo', surname: k.toUpperCase() + i });
      await put('squad', `squad_cr_${k}`, { club: k === 'a' ? 'club_che' : 'club_bul', sport: 'Cricket', players: Array.from({ length: 11 }, (_, i) => ({ number: String(i + 1), player: `player_${k}${i + 1}x` })) });
    }
    await put('fixture', 'fixture_m', { sport: 'Cricket', team1: 'squad_cr_a', team2: 'squad_cr_b', startDate: '2026-12-10', startTime: '10:00' });
    const sc = await liveClient(app, { cookie: c.cookie(), fixture: 'fixture_m', role: 'stats' });
    try {
      await until(() => app.gfx.fixtureId === 'fixture_m' && sc.state, 3000, 'on air');
      const A = sc.state.match.teamA.players, B = sc.state.match.teamB.players;
      await sc.send('score', 'startInnings', { battingTeam: 'A' });
      await sc.send('score', 'striker', { id: A[0].id }); await sc.send('score', 'nonStriker', { id: A[1].id });
      await sc.send('score', 'bowler', { id: B[10].id });
      await sc.send('gfx', 'strip', { text: 'DRINKS BREAK' });
      await sc.send('score', 'ball', { runs: 0, wicket: { kind: 'bowled' } });
      assert.match(app.gfx.strip, /^WICKET!/);
      assert.equal(app.gfx.momentText, app.gfx.strip);
      await until(() => app.gfx.strip === 'DRINKS BREAK', 3000, 'typed text back');
      // switched off: nothing changes
      await sc.send('gfx', 'autoStrip', { enabled: false });
      await sc.send('score', 'striker', { id: A[2].id });
      await sc.send('score', 'ball', { runs: 0, wicket: { kind: 'bowled' } });
      assert.equal(app.gfx.strip, 'DRINKS BREAK');
    } finally { sc.close(); }
  } finally { await app.stop(); }
});
