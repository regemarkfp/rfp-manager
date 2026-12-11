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
    } finally { sc.close(); }
  } finally { await app.stop(); }
});
