// Checks for what rules 9 added, and that games of rules 8 go on unchanged. Run with: node test/rules9.js
const S = require('../sim.js'), makeBot = require('./bot.js'), frozen = require('./frozen8.json');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const run = (g, t) => { for (let i = 0; i < t && !g.over; i++) S.tick(g); };

// --- games recorded under rules 8 (played with the version of that time) end in the same state, tick for tick ---
for (const f of frozen) {
  const r = S.newReplay(S.decodeReplay(f.code)); while (S.replayTick(r));
  const g = r.g; ok(g.rules === 8, 'a CS8 code is played with rules 8');
  ok(g.tick === f.tick && S.hash(g) === f.hash && g.kills === f.kills && S.unitsOf(g, 0).length === f.squads && g.bl.filter(b => !b.dead).length === f.buildings && f.res.every((v, i) => v === g.rs[0][i]), 'rules 8 game ' + f.code.slice(0, 20) + ' is the same as it was');
  g.res = [900, 900, 900, 900]; if (!g.over) ok(S.act(g, { a: 'k', f: 0, t: 1, n: 1 }) === 'type', 'no trade in a rules 8 game'); ok(S.encodeReplay(g, 'A').slice(0, 4) === 'CS8.', 'and it is still written as CS8');
}
// --- trade ---
{
  const g = S.newGame({ seed: 4 }); ok(g.rules === 9 && S.VERSION === 'rules 9' && S.CODE === 'CS9', 'new games use rules 9');
  g.res = [100, 0, 0, 0]; const act = a => S.act(g, Object.assign({ a: 'k' }, a));
  ok(act({ f: 0, t: 3, n: 2 }) === null && g.res[0] === 60 && g.res[3] === 20, '40 timber buy 20 ore'); ok(act({ f: 0, t: 3, n: 4 }) === 'res' && g.res[0] === 60, 'not more than you have');
  for (const a of [{ f: 0, t: 0, n: 1 }, { f: 4, t: 0, n: 1 }, { f: 0, t: 1, n: 0 }, { f: 0, t: 1, n: -3 }, { f: 0, t: 1, n: 0.5 }, { f: 0, t: 1 }]) ok(act(a) === 'none', 'refused: ' + JSON.stringify(a));
  run(g, 60); const code = S.encodeReplay(g, 'A'), rp = S.decodeReplay(code); ok(/:k03,2/.test(code) && rp.events[0][1].n === 2, 'a trade is in the code');
  ok(S.decodeReplay(code.replace('CS9', 'CS8')) === null, 'a CS8 code cannot hold a trade'); ok(S.decodeReplay(code.replace('CS9', 'CS10')) === null, 'codes of later versions are refused');
}
// --- squads that stand still help; squads on their way do not; afterwards they walk back. The same for both sides ---
for (const o of [0, 1]) {
  const g = S.newGame({ seed: 4 }), t = g.tcs[o]; g.ai.nextWave = 1e9; g.ai.slots.length = 0;
  const free = (x, y) => { const f = S.nearestFree(g, Math.floor(x), Math.floor(y), 6); return [f[0] + .5, f[1] + .5]; }, unit = (own, k, x, y) => { const p = free(x, y); return S.addUnit(g, own, k, p[0], p[1]); };
  const s = o ? -1 : 1, spotB = S.nearestFree(g, Math.floor(t.cx + 9 * s), Math.floor(t.cy), 5), b = S.addBuilding(g, o, 'store', spotB[0], spotB[1], true);
  const near = unit(o, 's', b.cx - 9 * s, b.cy + 5), far = unit(o, 's', b.cx - 5 * s, b.cy + 26 * s * (o ? -1 : 1) * (o ? 1 : -1)), busy = unit(o, 's', b.cx - 8 * s, b.cy + 3);
  S.moveGroup(g, [busy.id], Math.floor(busy.x), Math.floor(busy.y + 12 * (o ? 1 : -1)), false); const aim = [busy.dx, busy.dy], home = [near.x, near.y];
  const foe = unit(1 - o, 's', b.cx + 1, b.cy + 2); foe.hp = 40; b.ht = g.tick; let came = false, kept = true, there = false;
  for (let i = 0; i < 30 * 40; i++) { b.hp = b.mhp; if (foe.hp > 0) { b.ht = g.tick; foe.hp = i < 260 ? 300 : Math.min(foe.hp, 20); foe.x = b.x + b.w + 1; } S.tick(g); if (near.gd === 1) came = true; if (busy.dx < 0) there = true; if (!there && (busy.dx !== aim[0] || busy.dy !== aim[1])) kept = false; }
  const d = Math.hypot(near.x - home[0], near.y - home[1]);
  ok(came, 'side ' + o + ': a squad that stands near goes to help'); ok(kept, 'side ' + o + ': a squad with an order keeps it'); ok(far.gd === 0 && S.rectDist(b, far.x, far.y) > S.GUARD_R - 1, 'side ' + o + ': a squad far away stays');
  ok(foe.hp <= 0 && d < 2.5 && near.gd === 0, 'side ' + o + ': the attacker is beaten and the helper is back at its place (' + d.toFixed(1) + ' tiles away)');
}
// --- the size of a wave is announced at least 60 s before and kept within a quarter; a whole game with trades replays exactly ---
{
  let said = 0, kept = 0, worst = 1e9, trades = 0;
  for (const seed of [21, 22]) {
    const g = S.newGame({ seed }), bot = makeBot(S, { mode: 'defend', trade: true }); while (!g.over && g.tick < 30 * 60 * 14) { if (g.tick % 30 === 0) bot.step(g); S.tick(g); }
    for (const w of g.waveLog) { said++; worst = Math.min(worst, w.notice / 30); if (Math.abs(w.size / w.plan - 1) <= 0.25) kept++; } trades += g.moves.filter(m => m[1].a === 'k').length;
    const r = S.newReplay(S.decodeReplay(S.encodeReplay(g, 'A'))); while (S.replayTick(r)); ok(S.hash(r.g) === S.hash(g) && r.g.tick === g.tick, 'seed ' + seed + ' replays exactly');
  }
  ok(said >= 6 && kept === said, 'waves as announced: ' + kept + ' of ' + said); ok(worst >= 59.9, 'announced ' + worst.toFixed(0) + ' s before at the latest'); ok(trades > 0, trades + ' trades by the bot');
}
console.log(fail ? fail + ' FAILED, ' + pass + ' passed' : 'all ' + pass + ' checks passed'); process.exit(fail ? 1 : 0);
