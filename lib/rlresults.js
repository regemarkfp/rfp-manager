'use strict';
// Rocket League results (1.11.5): a Rocket League match in Fixtures gets its result from its games (rlgame records – kept
// from the game feed by the production PC, or typed in on the Results page): the series score for a best of 3 / 5 / 7 / 9,
// the goals of each team for a single game. Live while a game is being played or the series is open, Completed when won.
// Runs on the PC and on the website; a result that is already the same is not written again (no ping-pong through sync).
const RlStats = require('../shared/rlstats');
const { log } = require('./util');

function makeRlResults(app) {
  const timers = new Map();
  const isRl = (d) => d && d.type === 'fixture' && /rocket/i.test((d.data && d.data.sport) || '');
  function queue(id) {
    if (!id) return;
    clearTimeout(timers.get(id));
    const t = setTimeout(() => { timers.delete(id); update(id).catch((e) => log('Rocket League result:', e.message)); }, 250);
    if (t.unref) t.unref();
    timers.set(id, t);
  }
  async function update(id) {
    const fx = await app.store.get(id);
    if (!isRl(fx) || fx.deleted) return null;
    if (fx.data.live && (fx.data.live.events || []).length) return null;        // scored by hand in the sport scorer: that result stands
    const games = (await app.store.list(fx.team, 'rlgame')).filter((g) => !g.deleted && g.data && g.data.series === id).map((g) => g.data);
    const result = RlStats.matchResult(fx.data, games);
    let status = fx.data.status;
    if (result) status = result.finished ? 'Completed' : 'Live';
    else if (fx.data.result && ['series', 'esports'].includes(fx.data.result.kind)) status = 'Upcoming';   // every game deleted
    else return null;
    if (JSON.stringify(result || null) === JSON.stringify(fx.data.result || null) && status === fx.data.status) return fx;
    const data = Object.assign({}, fx.data, { status });
    if (result) data.result = result; else delete data.result;
    return app.save(fx.team, 'fixture', fx.id, data, '');
  }
  app.on('doc', (d) => {
    if (!d || !d.data) return;
    if (d.type === 'rlgame' && d.data.series) queue(d.data.series);
    else if (isRl(d)) queue(d.id);                                                // best-of changed
  });
  return { update, queue };
}

module.exports = { makeRlResults };
