// Bot games against the AI, run with: node test/balance.js
// env: SEEDS (default 4), SEED0 (default 1), DIFF (default normal), MODES (comma list, default all), MINUTES (cap, default 30), SIZE (default normal)
const Sim = require('../sim.js'), makeBot = require('./bot.js');
const SEEDS = +process.env.SEEDS || 4, SEED0 = +process.env.SEED0 || 1, MAXT = Sim.TPS * 60 * (+process.env.MINUTES || 30);
const DIFFS = (process.env.DIFF || 'normal').split(','), SIZE = process.env.SIZE || 'normal';
const MODES = (process.env.MODES || 'passive,econ,defend,attack').split(',');
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
for (const diff of DIFFS) for (const mode of MODES) {
  const rows = []; const t0 = Date.now();
  for (let s = 0; s < SEEDS; s++) {
    const g = Sim.newGame({ seed: SEED0 + s, difficulty: diff, size: SIZE }), bot = makeBot(Sim, { mode, attackAt: +process.env.ATTACKAT || 24 });
    while (!g.over && g.tick < MAXT) { if (g.tick % Sim.TPS === 0) bot.step(g); Sim.tick(g); }
    rows.push({ t: g.tick / Sim.TPS, won: g.won, over: g.over, kills: g.kills, bk: g.bkills, lost: g.lost, waves: g.waveLog.length, strong: g.waveLog.filter(w => w.strong).length, mil: g.milN[0], score: Sim.score(g), res: g.res.map(Math.floor).join('/') });
  }
  const wins = rows.filter(r => r.won).length, losses = rows.filter(r => r.over && !r.won).length;
  console.log(`${diff.padEnd(6)} ${mode.padEnd(8)} won ${wins}/${SEEDS} lost ${losses}  times ${rows.map(r => fmt(r.t) + (r.won ? 'W' : r.over ? 'L' : '+')).join(' ')}  kills ${rows.map(r => r.kills).join('/')}  waves ${rows.map(r => r.waves + '(' + r.strong + 's)').join(' ')}  army ${rows.map(r => r.mil).join('/')}  [${((Date.now() - t0) / 1000).toFixed(0)} s]`);
}
