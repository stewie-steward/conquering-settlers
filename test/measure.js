// Measurements of carrier trips and stuck units in bot games, run with: node test/measure.js
// env: SEEDS (default 4), SEED0 (1), DIFF (normal), MODE (attack), MINUTES (14), SIZE (normal)
// Carrier trips: path length of every pick-up trip, how much longer than the straight line, trip time, how long producers stood full (waiting for a carrier).
// Stuck units: a soldier with a destination (and no target) that did not move 0.3 tile in 6 s. Also how often the per-tick path budget ran out.
const S = require('../sim.js'), makeBot = require('./bot.js');
const SEEDS = +process.env.SEEDS || 4, SEED0 = +process.env.SEED0 || 1, MAXT = S.TPS * 60 * (+process.env.MINUTES || 14);
const DIFF = process.env.DIFF || 'normal', MODE = process.env.MODE || 'attack', SIZE = process.env.SIZE || 'normal';
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const f1 = v => (Math.round(v * 10) / 10).toString();
const tot = { prodSecs: 0, noWalk: 0,  far: [], wfar: [], wtrips: [], wlong: 0,  trips: [], ratio: [], len: [], secs: [], longTrips: 0, fullTicks: 0, prodTicks: 0, stuckSecs: [0, 0], unitSecs: 0, stuckUnits: [0, 0], kA: 0, kB: 0, budOut: [0, 0], ticks: 0, stuckEx: [], idleCar: 0, carTicks: 0 };
for (let s = 0; s < SEEDS; s++) {
  const g = S.newGame({ seed: SEED0 + s, difficulty: DIFF, size: SIZE }), bot = makeBot(S, { mode: MODE, attackAt: 24 });
  const wk = new Map(), car = new Map(), mv = new Map(), stuckSet = new Set();
  while (!g.over && g.tick < MAXT) {
    if (g.tick % S.TPS === 0) bot.step(g);
    // carriers: remember the state before the tick
    const before = new Map(); for (const u of g.un) if (u.k === 'c' && u.hp > 0) before.set(u.id, [u.st, u.tg]);
    S.tick(g);
    tot.ticks++; if (g.pbud[0] <= 0) tot.budOut[0]++; if (g.pbud[1] <= 0) tot.budOut[1]++;
    for (const u of g.un) {
      if (u.k !== 'c' || u.hp <= 0) continue;
      const b = before.get(u.id); if (!b) continue;
      tot.carTicks++; if (u.st === 0) tot.idleCar++;
      { const sb = g.ent.get(u.b); if (sb) { const d = Math.sqrt((u.x - sb.cx) * (u.x - sb.cx) + (u.y - sb.cy) * (u.y - sb.cy)); const R = S.BT[sb.k].R; if (d > R * 1.4 && tot.far.length < 200) tot.far.push(`seed ${SEED0 + s} t=${Math.round(g.tick / S.TPS)}s carrier ${u.id} of ${sb.k} is ${f1(d)} tiles away (R ${R}) st ${u.st}`); } }
      let c = car.get(u.id);
      if (b[0] === 0 && u.st === 1) { const p = g.ent.get(u.tg), sx = u.x, sy = u.y; const dx = p ? p.cx - sx : 0, dy = p ? p.cy - sy : 0; car.set(u.id, { t0: g.tick, len: u.path ? u.path.length : 0, str: Math.sqrt(dx * dx + dy * dy) }); }
      else if (c && b[0] === 3 && u.st === 0) { const secs = (g.tick - c.t0) / S.TPS; tot.trips.push(secs); tot.secs.push(secs); tot.len.push(c.len); tot.ratio.push(c.len / Math.max(2, c.str)); if (secs > 40) tot.longTrips++; car.delete(u.id); }
    }
    for (const u of g.un) {            // workers: home -> work site -> home
      if (u.k !== 'w' || u.hp <= 0 || u.o !== 0) continue; const hb = g.ent.get(u.b); if (!hb) continue;
      const d = Math.sqrt((u.x - hb.cx) * (u.x - hb.cx) + (u.y - hb.cy) * (u.y - hb.cy)), rad = S.BT[hb.k].rad;
      let w = wk.get(u.id); if (!w) { w = { t0: g.tick, st: u.st }; wk.set(u.id, w); }
      if (u.st === 0 && w.st !== 0) { const secs = (g.tick - w.t0) / S.TPS; tot.wtrips.push(secs); if (secs > 40) { tot.wlong++; if (tot.wfar.length < 8) tot.wfar.push(`seed ${SEED0 + s} t=${Math.round(g.tick / S.TPS)}s worker of ${hb.k} trip ${f1(secs)} s`); } }
      if (u.st !== 0 && w.st === 0) w.t0 = g.tick; w.st = u.st;
    }
    if (g.tick % S.TPS === 0) for (const b of g.bl) if (!b.dead && b.done && S.BT[b.k].prod != null) { tot.prodSecs++; if (S.reachOf(g, b.o, b.cx, b.cy, 0) && S.walkReach(g, b.o, b.x, b.y, b.w, b.h) === Infinity) tot.noWalk++; }
    for (const b of g.bl) if (!b.dead && b.done && b.o === 0 && S.BT[b.k].prod != null) { tot.prodTicks++; if (b.out >= S.BT[b.k].cap) tot.fullTicks++; }
    // stuck soldiers of both owners (checked every second):
    //  A: has a path, no target, and neither the path index nor the position moved for 3 s
    //  B: is in its destination tile but never arrives (not moving for 3 s while the destination is still set)
    if (g.tick % S.TPS === 0) {
      for (const u of g.un) {
        if (u.hp <= 0 || S.UT[u.k].civ) continue;
        const o = u.o; tot.unitSecs++;
        let m = mv.get(u.id); if (!m) { m = { x: u.x, y: u.y, pi: u.pi, t: g.tick }; mv.set(u.id, m); continue; }
        const d = Math.sqrt((u.x - m.x) * (u.x - m.x) + (u.y - m.y) * (u.y - m.y));
        const hasPath = !!u.path && u.pi < u.path.length && !u.tg && u.dx >= 0;
        const inTile = u.dx >= 0 && !u.tg && Math.floor(u.x) === Math.floor(u.dx) && Math.floor(u.y) === Math.floor(u.dy);
        const idle = !(hasPath || inTile) || d > 0.3 || u.pi !== m.pi;
        if (idle) { m.x = u.x; m.y = u.y; m.pi = u.pi; m.t = g.tick; continue; }
        if (g.tick - m.t >= 3 * S.TPS) {
          tot.stuckSecs[o]++; const kind = inTile ? 'B' : 'A'; tot['k' + kind]++;
          if (!stuckSet.has(u.id)) { stuckSet.add(u.id); tot.stuckUnits[o]++; if (tot.stuckEx.length < 6) tot.stuckEx.push(`${kind} seed ${SEED0 + s} t=${Math.round(g.tick / S.TPS)}s owner ${o} unit ${u.id} at ${f1(u.x)},${f1(u.y)} dest ${f1(u.dx)},${f1(u.dy)} path ${u.path ? u.path.length + '@' + u.pi : 'none'}`); }
        }
      }
    }
  }
}
console.log(`${DIFF} ${MODE} ${SIZE}, ${SEEDS} seeds, ${MAXT / S.TPS / 60} min`);
console.log(`carrier trips ${tot.trips.length}: time median ${f1(pct(tot.secs, 0.5))} s, p95 ${f1(pct(tot.secs, 0.95))} s, max ${f1(Math.max(0, ...tot.secs))} s, over 40 s: ${tot.longTrips}`);
console.log(`path length (tiles): median ${f1(pct(tot.len, 0.5))}, p95 ${f1(pct(tot.len, 0.95))}, max ${f1(Math.max(0, ...tot.len))}; path / straight line: median ${f1(pct(tot.ratio, 0.5))}, p95 ${f1(pct(tot.ratio, 0.95))}, max ${f1(Math.max(0, ...tot.ratio))}`);
console.log(`worker round trips ${tot.wtrips.length}: median ${f1(pct(tot.wtrips, 0.5))} s, p95 ${f1(pct(tot.wtrips, 0.95))} s, max ${f1(Math.max(0, ...tot.wtrips))} s, over 40 s: ${tot.wlong}`);
console.log(`carriers seen more than 1.4 x R from their storage: ${tot.far.length}`);
console.log(`producers that a storage reaches as the crow flies but not on foot (carriers will not go): ${f1(100 * tot.noWalk / Math.max(1, tot.prodSecs))}% of producer time`);
console.log(`producers full (waiting for a carrier): ${f1(100 * tot.fullTicks / Math.max(1, tot.prodTicks))}% of producer time; carriers idle ${f1(100 * tot.idleCar / Math.max(1, tot.carTicks))}% of carrier time`);
console.log(`stuck soldiers (3 s without progress): you ${tot.stuckUnits[0]} units / ${tot.stuckSecs[0]} s, enemy ${tot.stuckUnits[1]} units / ${tot.stuckSecs[1]} s, of ${tot.unitSecs} unit-seconds (${f1(100 * (tot.stuckSecs[0] + tot.stuckSecs[1]) / Math.max(1, tot.unitSecs))}%); jammed on the way (A) ${tot.kA} s, in the destination tile (B) ${tot.kB} s`);
console.log(`path budget used up in ${f1(100 * tot.budOut[0] / tot.ticks)}% of ticks (you), ${f1(100 * tot.budOut[1] / tot.ticks)}% (enemy)`);
for (const e of tot.stuckEx) console.log('  stuck: ' + e);
for (const e of tot.far.slice(0, 6)) console.log('  far: ' + e);
for (const e of tot.wfar) console.log('  slow worker: ' + e);
