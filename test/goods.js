// How scarce and how plentiful are goods, and who wins? Bot games, run with: node test/goods.js
// env: SEEDS (default 10), SEED0 (1), DIFF (normal), AT (army sizes the bot attacks with, comma list, default 60), MINUTES (30), RULES (default newest), TRADE=0 (the bot does not trade), SIM / BOT (other files)
// short = seconds in which exactly one of timber, food and stone is below 50 while the other two are not (or only ore is); top = highest stock of any good before minute 20
const path = require('path'), S = require(process.env.SIM ? path.resolve(process.env.SIM) : '../sim.js'), makeBot = require(process.env.BOT ? path.resolve(process.env.BOT) : './bot.js');
const E = process.env, SEEDS = +E.SEEDS || 10, SEED0 = +E.SEED0 || 1, MAXT = S.TPS * 60 * (+E.MINUTES || 30);
const pc = v => Math.round(v * 100) + '%', mid = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
for (const diff of (E.DIFF || 'normal').split(',')) for (const at of (E.AT || '60').split(',')) {
  const short = [0, 0, 0, 0], tops = [], time = [], shares = []; let n = 0, won = 0, lost = 0, kills = 0, dead = 0, waves = 0, said = 0, kept = 0, early = 1e9;
  for (let s = 0; s < SEEDS; s++) {
    const g = S.newGame({ seed: SEED0 + s, difficulty: diff, size: E.SIZE || 'normal', rules: +E.RULES || undefined }), bot = makeBot(S, { mode: +at ? 'attack' : at, attackAt: +at, trade: E.TRADE !== '0' }); let top = 0, m = 0, k = 0;
    while (!g.over && g.tick < MAXT) {
      if (g.tick % S.TPS === 0) { bot.step(g); m++; const low = [0, 1, 2].filter(i => g.res[i] < 50); if (!low.length && g.res[3] < 50) low.push(3); if (low.length === 1) { short[low[0]]++; k++; } if (g.tick < S.TPS * 1200) top = Math.max(top, ...g.res); }
      S.tick(g);
    }
    n += m; shares.push(k / m); tops.push(Math.round(top)); if (g.over) { if (g.won) { won++; time.push(g.tick / S.TPS); } else lost++; } kills += g.kills; dead += g.lost; waves += g.waveLog.length; for (const w of g.waveLog) if (w.plan) { said++; if (Math.abs(w.size / w.plan - 1) <= 0.25) kept++; early = Math.min(early, w.notice / S.TPS); }
  }
  console.log(`${diff} at ${at}: won ${won} lost ${lost} open ${SEEDS - won - lost} of ${SEEDS}, win after ${time.length ? (mid(time) / 60).toFixed(1) : '-'} min | short of one good ${pc(short.reduce((a, b) => a + b) / n)} (T F S O ${short.map(v => pc(v / n)).join(' ')}), worst game ${pc(Math.max(...shares))} | top stock ${Math.max(...tops)} (${tops.join(' ')}) | kills ${Math.round(kills / SEEDS)} own dead ${Math.round(dead / SEEDS)} waves ${(waves / SEEDS).toFixed(1)}${said ? `, as announced (within 25%) ${kept} of ${said}, at least ${Math.round(early)} s before` : ''}`);
}
