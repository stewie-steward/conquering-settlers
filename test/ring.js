// Where do the enemy's guard towers stand? Run with: node test/ring.js
// env: SEEDS (4), SEED0 (1), DIFF (normal), SIZE (normal), MODE (passive), AT (comma list of minutes, default 12,18,25)
// For each seed and time: the towers that stand, as radius from the enemy town center and angle from the direction toward your town center (0 = toward you, 180 = the back).
const S = require('../sim.js'), makeBot = require('./bot.js');
const SEEDS = +process.env.SEEDS || 4, SEED0 = +process.env.SEED0 || 1, DIFF = process.env.DIFF || 'normal', SIZE = process.env.SIZE || 'normal', MODE = process.env.MODE || 'passive';
const AT = (process.env.AT || '12,18,25').split(',').map(Number);
const deg = (vx, vy, ux, uy) => { const dot = (vx * ux + vy * uy) / (Math.sqrt(vx * vx + vy * vy) * Math.sqrt(ux * ux + uy * uy)); let a = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI; return a * ((ux * vy - uy * vx) >= 0 ? 1 : -1); };
for (let s = 0; s < SEEDS; s++) {
  const g = S.newGame({ seed: SEED0 + s, difficulty: DIFF, size: SIZE }), bot = makeBot(S, { mode: MODE }), E = g.tcs[1], P = g.tcs[0];
  const ux = P.cx - E.cx, uy = P.cy - E.cy; let ai = 0;
  while (!g.over && ai < AT.length) {
    if (g.tick % S.TPS === 0) bot.step(g);
    S.tick(g);
    if (g.tick === AT[ai] * 60 * S.TPS) {
      const tw = g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'tower' && b.done);
      const spots = tw.map(b => { const dx = b.cx - E.cx, dy = b.cy - E.cy; return Math.round(Math.sqrt(dx * dx + dy * dy)) + '@' + Math.round(deg(ux, uy, dx, dy)); }).sort();
      console.log(`${DIFF} ${SIZE} seed ${SEED0 + s} at ${AT[ai]} min: ${tw.length} towers [radius@angle] ${spots.join(' ')} | stone ${Math.floor(g.rs[1][2])} timber ${Math.floor(g.rs[1][0])} | enemy army ${g.un.filter(u => u.o === 1 && !S.UT[u.k].civ).reduce((a, u) => a + S.figs(u), 0)}`);
      ai++;
    }
  }
  if (g.over) console.log(`seed ${SEED0 + s}: game over at ${Math.round(g.tick / S.TPS)} s (${g.won ? 'you won' : 'you lost'})`);
}
