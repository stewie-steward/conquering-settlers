// Rule checks, run with: node test/rules.js
const S = require('../sim.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(q => [q, x[q]])) : x);
const run = (g, secs) => { for (let i = 0; i < secs * S.TPS && !g.over; i++) S.tick(g); };
const my = (g, k) => g.bl.filter(b => !b.dead && b.o === 0 && b.k === k);
function spot(g, k, o, near) {          // nearest valid place to a point (default: own town center)
  o = o || 0; const tc = g.tcs[o], ref = near || [tc.cx, tc.cy]; let best = null, bd = 1e9;
  for (let y = 2; y < g.N - 3; y++) for (let x = 2; x < g.N - 3; x++) {
    if (S.placeError(g, o, k, x, y)) continue;
    const dx = x + 1 - ref[0], dy = y + 1 - ref[1], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}
function build(g, k, near) { const p = spot(g, k, 0, near); if (!p) return null; const e = S.act(g, { a: 'b', k, x: p[0], y: p[1] }); if (e) return null; return g.bl[g.bl.length - 1]; }
const rich = g => { g.res = [999, 999, 999, 999]; };
const done = (g, b) => { while (!b.done) S.tick(g); };

// --- maps ---
{
  let bad = 0, noRes = 0, t0 = Date.now(), big = 0, rockN = 0, rockW = 0;
  for (const size of ['small', 'normal', 'large']) for (let seed = 1; seed <= 20; seed++) {
    const g = S.newGame({ seed, size }), N = g.N;
    if (N !== S.SIZES[size]) bad++;
    if (!S.connected(g, g.base[0], g.base[1])) bad++;
    S.woodMap(g);
    for (const b of g.base) {
      let trees = 0, ore = 0, rock = 0, wood = 0;
      for (let y = b.y - 16; y <= b.y + 16; y++) for (let x = b.x - 16; x <= b.x + 16; x++) {
        if (x < 0 || y < 0 || x >= N || y >= N) continue; const i = y * N + x;
        if (g.ter[i] === S.TREE) trees++; if (g.ter[i] === S.ORE) ore++; if (g.ter[i] === S.ROCK) rock++; if (S.isWood(g, i)) wood++;
      }
      if (trees < 15 || ore < 3 || rock < 5 || wood < 12) noRes++;
    }
    // the map is deterministic
    const g2 = S.newGame({ seed, size }); if (S.hash(g) !== S.hash(g2) || g.ter.join('') !== g2.ter.join('')) bad++;
    if (size === 'large') big = N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {            // mountains and lakes rarely touch
      const t = g.ter[y * N + x]; if (t !== S.ROCK && t !== S.ORE) continue; rockN++;
      let near = false; for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < N && yy < N && g.ter[yy * N + xx] === S.WATER) { near = true; break; } }
      if (near) rockW++;
    }
  }
  ok(rockN > 1000 && rockW / rockN < 0.03, 'rock almost never lies within 2 tiles of water (' + (rockW / rockN * 100).toFixed(1) + '% of ' + rockN + ' rock tiles)');
  ok(S.SIZES.small === 72 && S.SIZES.normal === 96 && S.SIZES.large === 128 && big === 128, 'map sizes are 72, 96 and 128');
  ok(bad === 0, 'maps connected and deterministic (' + bad + ' bad)');
  ok(noRes === 0, 'every start has woods, rock and ore nearby (' + noRes + ' bad)');
  ok(Date.now() - t0 < 30000, 'map generation is fast: ' + (Date.now() - t0) + ' ms for 60 maps');
}
// --- walking: trees can be walked through, mountains and water cannot, miners walk through mountains ---
{
  const g = S.newGame({ seed: 2 }); const N = g.N;
  const x0 = 30, y0 = 30;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; g.ter[i] = S.GRASS; g.occ[i] = 0; S.setBlk(g, i); }
  const wall = code => { for (let y = 0; y < N; y++) { const i = y * N + x0 + 3; g.ter[i] = code; S.setBlk(g, i); } };
  wall(S.TREE); ok(S.astar(g, x0, y0, x0 + 6, y0, false) !== null, 'units walk through woods');
  wall(S.ROCK); ok(S.astar(g, x0, y0, x0 + 6, y0, false) === null, 'units cannot cross mountains');
  ok(S.astar(g, x0, y0, x0 + 6, y0, false, x0 + 6, y0, g.blkM) !== null, 'miners walk through mountains');
  wall(S.WATER); ok(S.astar(g, x0, y0, x0 + 6, y0, false, x0 + 6, y0, g.blkM) === null, 'nobody crosses a river');
  // the miner worker really is flagged
  const g2 = S.newGame({ seed: 2 }); g2.res = [999, 0, 999, 0]; const m = build(g2, 'miner'); done(g2, m);
  ok(m.crew.length === 1 && g2.ent.get(m.crew[0]).mi === 1, 'the miner\'s worker walks like a miner');
  const ct = S.addUnit(g2, 0, 'w', 5, 5); ok(ct.mi === 0, 'other workers do not');
}
// --- placement ---
{
  const g = S.newGame({ seed: 3 }); rich(g); const N = g.N;
  const tc = g.tcs[0];
  ok(S.placeError(g, 0, 'tower', tc.x, tc.y) === 'blocked', 'cannot build on the town center');
  ok(S.placeError(g, 0, 'tower', 0, 0) === 'edge', 'edge of the map');
  let water = -1; for (let i = 0; i < N * N; i++) if (g.ter[i] === S.WATER && g.ter[i + 1] === S.WATER && g.ter[i + N] === S.WATER && g.ter[i + N + 1] === S.WATER) { water = i; break; }
  if (water >= 0) ok(S.placeError(g, 0, 'tower', water % N, (water / N) | 0) !== null, 'cannot build on water');
  ok(S.placeError(g, 0, 'tower', g.tcs[1].x + 8, g.tcs[1].y) !== null, 'cannot build in the enemy village or next to it');
  let far = null; for (let y = 2; y < N - 3 && !far; y++) for (let x = 2; x < N - 3; x++) { const dx = x - tc.cx, dy = y - tc.cy; if (dx * dx + dy * dy > 30 * 30 && dx * dx + dy * dy < 40 * 40 && g.ter[y * N + x] === 0 && g.ter[y * N + x + 1] === 0 && g.ter[(y + 1) * N + x] === 0 && g.ter[(y + 1) * N + x + 1] === 0) { far = [x, y]; break; } }
  ok(far && S.placeError(g, 0, 'tower', far[0], far[1]) === 'far', 'territory: too far from your own buildings');
  // a timber camp needs trees, a miner needs rock
  let grass = null; for (let y = tc.y - 16; y < tc.y + 16 && !grass; y++) for (let x = tc.x - 16; x < tc.x + 16; x++) { if (x > 1 && y > 1 && S.placeError(g, 0, 'tower', x, y) === null && S.placeError(g, 0, 'timber', x, y) === 'nores') { grass = [x, y]; break; } }
  ok(grass !== null, 'a timber camp needs trees nearby (found a free spot without)');
  ok(!!spot(g, 'timber') && !!spot(g, 'miner') && !!spot(g, 'hunter'), 'valid spots for timber, miner, hunter exist near the start');
  // a hunter needs a wood of 6 trees within reach
  const hg = S.newGame({ seed: 3 }); rich(hg); const hs = spot(hg, 'hunter'); ok(S.placeError(hg, 0, 'hunter', hs[0], hs[1]) === null, 'hunter near a wood');
  for (let i = 0; i < hg.N * hg.N; i++) { const dx = (i % hg.N) - hs[0], dy = ((i / hg.N) | 0) - hs[1]; if (dx * dx + dy * dy < 14 * 14 && hg.ter[i] === S.TREE && (i % 7) < 6) { hg.ter[i] = S.GRASS; S.setBlk(hg, i); } }
  hg.dirty++; ok(S.placeError(hg, 0, 'hunter', hs[0], hs[1]) !== null || S.resNear(hg, { k: 'hunter', cx: hs[0] + 1, cy: hs[1] + 1 }) > 0, 'a hunter is only placed where a wood is in reach');
  ok(S.woodMap(hg).every((v, i) => hg.ter[i] === S.TREE || v === 0), 'the wood map only counts trees');
}
// --- building, selling, no gain ---
{
  const g = S.newGame({ seed: 5 }); g.res = [90, 30, 60, 10]; const before = g.res.slice();
  const b = build(g, 'tower'); ok(b && !b.done, 'building starts as a construction');
  const cost = S.BT.tower.cost; ok(g.res[0] === before[0] - cost[0] && g.res[2] === before[2] - cost[2], 'cost is paid at once');
  run(g, 5); ok(!b.done, 'not finished after 5 s'); run(g, 8); ok(b.done, 'finished after 13 s');
  const mid = g.res.slice(); ok(!S.act(g, { a: 'd', id: b.id }), 'demolish works'); ok(b.dead && g.res[0] === mid[0] + Math.floor(cost[0] / 2) && g.res[2] === mid[2] + Math.floor(cost[2] / 2), 'demolish returns half');
  ok(S.act(g, { a: 'd', id: g.tcs[0].id }) !== null && !g.tcs[0].dead, 'the town center cannot be demolished');
  // build and demolish again and again: never a gain
  const g2 = S.newGame({ seed: 5 }); const r0 = g2.res.slice(); let gain = false;
  for (let i = 0; i < 12; i++) { const x = build(g2, 'barracks'); if (!x) break; if (i % 2) run(g2, 16); S.act(g2, { a: 'd', id: x.id }); for (let k = 0; k < 4; k++) if (g2.res[k] > r0[k]) gain = true; }
  ok(!gain, 'building and demolishing never gives resources');
  ok(S.act(g2, { a: 'b', k: 'tower', x: 1, y: 1 }) !== null, 'edge placement refused by act');
  const g3 = S.newGame({ seed: 5 }); g3.res = [0, 0, 0, 0]; ok(S.act(g3, { a: 'b', k: 'timber', x: 1, y: 1 }) !== null, 'no resources, no building');
}
// --- economy chain: producer -> carrier -> town center ---
{
  const g = S.newGame({ seed: 7 }); rich(g); g.res = [200, 0, 40, 0];
  const t = build(g, 'timber'); ok(!!t, 'timber camp placed'); done(g, t);
  const t0 = g.res[0]; run(g, 60);
  ok(g.res[0] > t0 + 10, 'timber reaches the town center stock through a carrier (' + t0 + ' -> ' + g.res[0] + ')');
  ok(t.crew.length === 1, 'camp has its woodcutter');
  const cut = g.ter.reduce((n, v) => n + (v === S.TREE ? 1 : 0), 0);
  ok(cut > 0, 'trees exist');
  // goods only count once delivered, and production stops when the local stock is full
  const g2 = S.newGame({ seed: 7 }); g2.res = [300, 0, 40, 0];
  const c = g2.tcs[0];
  // a camp that is more than the carrier radius away from every storage
  let p = null; for (let y = 2; y < g2.N - 3 && !p; y++) for (let x = 2; x < g2.N - 3; x++) { if (S.placeError(g2, 0, 'timber', x, y)) continue; const dx = x + 1 - c.cx, dy = y + 1 - c.cy; if (dx * dx + dy * dy > 13.5 * 13.5 && dx * dx + dy * dy < 16.5 * 16.5) { p = [x, y]; break; } }
  if (p) {
    S.act(g2, { a: 'b', k: 'timber', x: p[0], y: p[1] }); const far = g2.bl[g2.bl.length - 1]; done(g2, far); const before = g2.res[0]; run(g2, 90);
    ok(far.out >= 8 && g2.res[0] === before, 'a camp out of carrier reach fills up (' + far.out + ') and nothing is delivered');
    ok(far.out <= 8 + 3, 'it stops working when full');
    // a storage house in between fixes it
    const sp = spot(g2, 'store', 0, [far.cx * 0.7 + c.cx * 0.3, far.cy * 0.7 + c.cy * 0.3]); S.act(g2, { a: 'b', k: 'store', x: sp[0], y: sp[1] }); const st = g2.bl[g2.bl.length - 1]; done(g2, st);
    const b2 = g2.res[0]; run(g2, 60); ok(g2.res[0] > b2, 'a storage house brings the goods in (' + b2 + ' -> ' + g2.res[0] + ')');
    ok(st.crew.length === 2, 'storage house has 2 carriers');
  } else ok(false, 'no far spot found for the reach test');
  // killing the carriers: they come back
  const k = g.tcs[0].crew.slice(); for (const id of k) g.ent.get(id).hp = 0; run(g, 1); ok(g.tcs[0].crew.length === 0, 'carriers killed');
  run(g, 40); ok(g.tcs[0].crew.length === 2, 'carriers are replaced after a while');
}
// --- forester, hunter, miner ---
{
  const g = S.newGame({ seed: 9 }); g.res = [999, 0, 999, 0]; g.ai.nextWave = 1e9;     // no attack during the economy checks
  const f = build(g, 'forester'); done(g, f); run(g, 40);
  ok(g.sap.length > 0 || g.ter.some((v, i) => v === S.TREE && false), 'forester plants saplings (' + g.sap.length + ')');
  const planted = g.sap.length; run(g, 60);
  let grown = 0; for (let i = 0; i < g.N * g.N; i++) { /* count trees near forester */ const dx = (i % g.N) - f.cx, dy = ((i / g.N) | 0) - f.cy; if (dx * dx + dy * dy < 49 && g.ter[i] === S.TREE) grown++; }
  ok(grown > 0, 'saplings grow into trees after 50 s (' + grown + ' trees near the forester)');
  ok(f.sp <= 12, 'at most 12 saplings at once per forester');
  // no sapling next to a building
  let near = false; for (const s of g.sap) { const x = s.i % g.N, y = (s.i / g.N) | 0; for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (g.occ[yy * g.N + xx]) near = true; }
  ok(!near, 'saplings keep a gap to buildings (paths stay open)');
  const h = build(g, 'hunter'); done(g, h); const f0 = g.res[1], trees0 = g.ter.reduce((n, v) => n + (v === S.TREE ? 1 : 0), 0); run(g, 240);
  ok(g.res[1] > f0 + 20, 'hunter brings food from a wood (' + f0 + ' -> ' + g.res[1] + ')');
  ok(g.ter.reduce((n, v) => n + (v === S.TREE ? 1 : 0), 0) >= trees0 - 2, 'hunting does not use up the wood');
  // without a wood (fewer than 6 trees touching each other) nothing is hunted
  S.act(g, { a: 'd', id: f.id }); for (const sp of g.sap) { g.ter[sp.i] = S.GRASS; } g.sap.length = 0;      // no forester growing new trees
  const hx = h.cx, hy = h.cy; let k0 = 0;
  for (let i = 0; i < g.N * g.N; i++) { const dx = (i % g.N) - hx, dy = ((i / g.N) | 0) - hy; if (dx * dx + dy * dy < 18 * 18 && g.ter[i] === S.TREE && !((i % g.N) % 3 === 0 && ((i / g.N) | 0) % 3 === 0)) { g.ter[i] = S.GRASS; S.setBlk(g, i); } }
  g.dirty++; for (let i = 0; i < g.N * g.N; i++) { const dx = (i % g.N) - hx, dy = ((i / g.N) | 0) - hy; if (dx * dx + dy * dy < 18 * 18 && g.ter[i] === S.TREE) { k0++; } }
  ok(S.resNear(g, h) === 0, 'no wood left in reach after thinning the woods out so that no trees touch (trees left: ' + k0 + ')');
  h.out = 0; for (const id of h.crew) { const u = g.ent.get(id); u.st = 0; u.path = null; u.tm = 0; } run(g, 40); h.out = 0; const f1 = g.res[1]; run(g, 100); ok(g.res[1] <= f1 + 1 && h.out === 0, 'a hunter without a wood brings nothing');
  let oreAt = null, od = 1e9; for (let i = 0; i < g.N * g.N; i++) if (g.ter[i] === S.ORE) { const dx = (i % g.N) - g.tcs[0].cx, dy = ((i / g.N) | 0) - g.tcs[0].cy, d = dx * dx + dy * dy; if (d < od) { od = d; oreAt = [i % g.N, (i / g.N) | 0]; } }
  const mp = spot(g, 'miner', 0, oreAt); S.act(g, { a: 'b', k: 'miner', x: mp[0], y: mp[1] }); const m = g.bl[g.bl.length - 1]; done(g, m); const s0 = g.res[2]; run(g, 120);
  ok(g.res[2] > s0 + 5, 'miner brings stone');
  // the gold glitch: switching the mode must not turn the stored stone into ore
  for (const id of m.crew) { const u = g.ent.get(id); u.st = 0; u.path = null; u.tm = 99999; } m.out = 8; m.ot = 2;
  S.act(g, { a: 'o', id: m.id }); ok(m.mode === 1 && m.ot === 2 && m.out === 8, 'switching to ore leaves the 8 stone in the stock as stone');
  { const st0 = g.res[2], or0 = g.res[3]; run(g, 40); ok(g.res[2] === st0 + 8 && g.res[3] === or0 && m.out === 0, 'the stone arrives as stone, no ore appears (stone +' + (g.res[2] - st0) + ', ore +' + (g.res[3] - or0) + ')'); }
  for (const id of m.crew) { const u = g.ent.get(id); u.tm = 0; }
  ok(S.resNear(g, m) > 0, 'there is ore within reach of this miner'); const o0 = g.res[3]; run(g, 200);
  ok(g.res[3] > o0, 'miner brings ore (' + o0 + ' -> ' + g.res[3] + ')');
  S.act(g, { a: 'o', id: m.id }); ok(m.mode === 0, 'miner switches back to stone');
}
// --- military: squads, groups, rally point ---
{
  const g = S.newGame({ seed: 11 }); rich(g); g.ai.nextWave = 1e9;
  const b = build(g, 'barracks'); done(g, b);
  const r0 = g.res.slice(); run(g, 5);
  ok(g.milN[0] === 0 && b.todo === 0 && g.res[1] === r0[1], 'nothing is recruited on its own');
  ok(!S.act(g, { a: 't', id: b.id }), 'recruit a squad');
  ok(r0[1] - g.res[1] === 50 && r0[3] - g.res[3] === 30, 'a squad of 5 swordsmen is paid at once: 50 food, 30 ore (' + (r0[1] - g.res[1]) + ', ' + (r0[3] - g.res[3]) + ')');
  ok(S.act(g, { a: 't', id: b.id }) === 'busy', 'only one squad at a time per building');
  run(g, 30); ok(g.milN[0] === 0 && b.todo === 1, 'nothing yet after 30 s');
  run(g, 10);
  const sq = g.un.filter(u => u.o === 0 && u.k === 's');
  ok(sq.length === 1 && b.todo === 0 && g.milN[0] === 5, 'one squad of 5 comes out after about 37 s (45 s / 1.2) (' + sq.length + ' squads, ' + g.milN[0] + ' soldiers)');
  const u0 = sq[0];
  ok(u0.hp === 350 && u0.mhp === 350 && S.figs(u0) === 5, 'a squad has 5 times the hit points of a swordsman and shows 5 figures');
  ok(u0.sl === 0 && g.slots.every(a => a.length === 0), 'a new squad is in no group');
  ok(S.slotIds(g, 5).length === 1 && g.slots.length === 5, 'there are 5 groups, and All (6th) is every squad (' + S.slotIds(g, 5).length + ')');
  ok(S.unitTicks(b, 's') === 225 && S.squadTicks(b, 'a') === 1250, 'recruiting is 20% faster: a swordsman 7.5 s, an archer squad 41.7 s');
  // figures shrink with the hit points, damage shrinks with the figures, kills count per figure
  u0.hp = 280; ok(S.figs(u0) === 4, '280 of 350 hit points: 4 figures'); u0.hp = 70.5; ok(S.figs(u0) === 2, '70.5 hit points: 2 figures'); u0.hp = 70; ok(S.figs(u0) === 1, '70 hit points: 1 figure'); u0.hp = 350;
  { const gd = S.newGame({ seed: 3 }); const sw = S.addUnit(gd, 0, 's', 20, 20), en = S.addUnit(gd, 1, 's', 21, 20);
    gd.ai.nextWave = 1e9; sw.hp = 140; en.hp = 350; en.mhp = 350;                                   // 2 figures hit a full squad
    S.tick(gd); let guard = 0; while (en.hp === 350 && guard++ < 200) S.tick(gd);
    ok(Math.abs(350 - en.hp - 16) < 0.01, 'a squad with 2 figures hits for 2 x 8 (' + (350 - en.hp) + ')');
  }
  // kills count per figure: a full squad is 5 kills, one with a single figure left is 1
  { const gk = S.newGame({ seed: 4 }); gk.ai.nextWave = 1e9; const v = S.addUnit(gk, 1, 's', 30, 30), t = gk.bl.find(x => x.o === 0 && x.k === 'tc'); const sw = S.addUnit(gk, 0, 's', 31, 30); sw.dx = -1;
    v.hp = 70; v.mhp = 350; const k0 = gk.kills; let guard = 0; while (v.hp > 0 && guard++ < 300) S.tick(gk);
    ok(v.hp <= 0 && gk.kills - k0 === 1, 'a squad with one figure left dies for 1 kill (' + (gk.kills - k0) + ')');
    const v2 = S.addUnit(gk, 1, 's', 31, 31); v2.cd = 1e7; const k1 = gk.kills; guard = 0; while (v2.hp > 0 && guard++ < 600) S.tick(gk);
    ok(v2.hp <= 0 && gk.kills - k1 === 5, 'a full squad is worth 5 kills (' + (gk.kills - k1) + ')'); }
  // rally point
  ok(!S.act(g, { a: 'y', id: b.id, x: Math.floor(b.cx + 7), y: Math.floor(b.cy - 6) }) && S.rallyOf(g, b)[0] === Math.floor(b.cx + 7), 'rally point can be set');
  S.act(g, { a: 't', id: b.id }); run(g, 20);
  ok(S.act(g, { a: 'x', id: b.id }) === null, 'cancel during training'); S.act(g, { a: 't', id: b.id }); run(g, 50);
  const fresh = g.un.filter(u => u.o === 0 && u.k === 's' && u.id !== u0.id);
  ok(fresh.length === 1 && Math.abs(fresh[0].dx - (b.cx + 7)) < 6 || Math.abs(fresh[0].x - (b.cx + 7)) < 6, 'a new squad walks to the rally point');
  run(g, 20);
  // recruit more squads than the old cap of 60 soldiers allowed
  for (let i = 0; i < 20; i++) { const u = S.addUnit(g, 0, 's', g.tcs[0].cx + (i % 5), g.tcs[0].cy + 4 + ((i / 5) | 0)); u.dx = -1; }
  run(g, 1); ok(g.milN[0] > 100, 'no army limit: ' + g.milN[0] + ' soldiers'); ok(S.act(g, { a: 't', id: b.id }) === null, 'recruiting still works above the old limit of 60');
  S.act(g, { a: 'x', id: b.id });
  const sqs = g.un.filter(u => u.o === 0 && u.k === 's'), A = sqs[0], B = sqs[1], C = sqs[2];
  // move a single ungrouped squad, and a hand-picked set
  const tc = g.tcs[0], tx = Math.floor(tc.cx + 10), ty = Math.floor(tc.cy - 6);
  ok(!S.act(g, { a: 'n', ids: [A.id], x: tx, y: ty }), 'an ungrouped squad can be commanded alone');
  ok(S.act(g, { a: 'n', ids: [g.tcs[0].crew[0]], x: tx, y: ty }) === 'none', 'carriers cannot be commanded'); ok(S.act(g, { a: 'n', ids: [], x: 1, y: 1 }) === 'none', 'an empty selection is refused');
  run(g, 25);
  ok(Math.abs(A.x - tx) < 2.5 && Math.abs(A.y - ty) < 2.5, 'the squad walks to the target (' + A.x.toFixed(1) + ',' + A.y.toFixed(1) + ' vs ' + tx + ',' + ty + ')');
  // groups: 5 static groups, a squad joins or leaves by a tap on the group (action g), no group buttons
  ok(!S.act(g, { a: 'g', s: 0, id: A.id }) && A.sl === 1 && g.slots[0].length === 1 && B.sl === 0, 'a squad is added to group 1');
  ok(!S.act(g, { a: 'g', s: 0, id: B.id }) && g.slots[0].length === 2 && C.sl === 0, 'a second squad is added, the third stays in no group');
  ok(!S.act(g, { a: 'g', s: 1, id: B.id }) && B.sl === 2 && g.slots[0].length === 1 && g.slots[1].length === 1, 'a squad is in at most one group: group 2 takes it from group 1');
  ok(!S.act(g, { a: 'g', s: 1, id: B.id }) && B.sl === 0 && g.slots[1].length === 0, 'the same group again takes it out');
  ok(!S.act(g, { a: 'g', s: 4, id: C.id }) && C.sl === 5 && S.act(g, { a: 'g', s: 5, id: C.id }) === 'none', 'group 5 exists, there is no 6th group (6 is All)');
  S.act(g, { a: 'g', s: 4, id: C.id }); S.act(g, { a: 'g', s: 0, id: B.id });
  const sx = Math.floor(tc.cx - 12), sy = Math.floor(tc.cy - 6);
  ok(!S.act(g, { a: 'm', s: 0, x: sx, y: sy }), 'a group moves'); run(g, 20);
  const pts = [A, B].map(u => [u.x, u.y]); const mind = Math.sqrt((pts[0][0] - pts[1][0]) ** 2 + (pts[0][1] - pts[1][1]) ** 2);
  ok(pts.every(q => Math.abs(q[0] - sx) < 5 && Math.abs(q[1] - sy) < 5) && mind > 0.9, 'the group arrives as a block, squads at least 1 tile apart (' + mind.toFixed(1) + ')');
  ok(S.act(g, { a: 'm', s: 3, x: 1, y: 1 }) !== null, 'moving an empty group is refused');
  ok(!S.act(g, { a: 'm', s: 5, x: tx, y: ty - 2 }), 'All commands everybody');
  ok(S.act(g, { a: 'g', s: 0, id: g.tcs[0].crew[0] }) !== null, 'carriers cannot be put into a group');
  ok(!S.act(g, { a: 'c', s: 0 }) && g.slots[0].length === 0 && A.sl === 0 && B.sl === 0 && S.slotIds(g, 5).length > 5, 'disband: the group is emptied, the squads live on');
  S.act(g, { a: 'g', s: 1, id: A.id }); A.hp = 0; run(g, 1); ok(!g.slots.some(a => a.includes(A.id)), 'dead squads leave their group');
  // a big group keeps its order: squads that stand left of each other arrive left of each other (no crossing)
  { const gm = S.newGame({ seed: 12 }); gm.ai.nextWave = 1e9; const cx = 30, cy = 40, us = [];
    for (let i = 0; i < 12; i++) { const u = S.addUnit(gm, 0, 's', cx + (i % 6) * 2, cy + ((i / 6) | 0) * 2); u.dx = -1; us.push(u); }
    S.moveGroup(gm, us.map(u => u.id), cx + 25, cy - 20, false);
    const dest = us.map(u => [u.dx, u.dy]); let uniq = new Set(dest.map(d => d.join(','))).size;
    ok(uniq === 12, 'every squad of a big group gets its own place (' + uniq + ' of 12)');
    // two squads, the left one gets the left place relative to travel direction (travel is up and right)
    const gq = S.newGame({ seed: 12 }); const p = S.addUnit(gq, 0, 's', 30, 40), q = S.addUnit(gq, 0, 's', 40, 40); S.moveGroup(gq, [p.id, q.id], 35, 20, false);
    ok(p.dx < q.dx && Math.abs(p.dy - q.dy) <= 2, 'the squad that stood left stays left (' + p.dx + ' < ' + q.dx + ')');
    // march up to a far target: nobody gets stuck or walks into the same tile
    run(gm, 60); const pos = new Set(us.map(u => Math.floor(u.x) + ',' + Math.floor(u.y))); ok(pos.size >= 8, 'a big group spreads out on the way (' + pos.size + ' tiles)');
  }
  // cancel recruiting: the rest is paid back
  const g1 = S.newGame({ seed: 11 }); rich(g1); const bq = build(g1, 'barracks'); done(g1, bq); S.act(g1, { a: 't', id: bq.id }); run(g1, 12); const rr = g1.res.slice(); ok(!S.act(g1, { a: 'x', id: bq.id }) && bq.todo === 0, 'recruiting can be cancelled');
  ok(g1.res[1] === rr[1] + 50 && g1.res[3] === rr[3] + 30, 'the squad not yet trained is paid back (' + (g1.res[1] - rr[1]) + ' food)');
  // demolishing while recruiting never gains
  const g2 = S.newGame({ seed: 12 }); rich(g2); const pre = g2.res.slice(); const b2 = build(g2, 'barracks'); done(g2, b2); S.act(g2, { a: 't', id: b2.id }); S.act(g2, { a: 'd', id: b2.id });
  ok(g2.res[1] <= pre[1] && g2.res[3] <= pre[3] && g2.res[0] <= pre[0] && g2.res[2] <= pre[2], 'demolishing a recruiting barracks never gains anything');
  // upgrades and repair
  const g4 = S.newGame({ seed: 13 }); g4.res = [9999, 0, 9999, 0]; g4.ai.nextWave = 1e9; const tm = build(g4, 'timber'); done(g4, tm);
  ok(tm.lv === 1 && S.upCost(tm).every(v => v >= 0) && !S.act(g4, { a: 'u', id: tm.id }) && tm.lv === 2, 'upgrade to level 2');
  let prev = S.upCost(tm)[0] + S.upCost(tm)[2]; let costUp = true; while (tm.lv < 9) { const c = S.upCost(tm), t = c[0] + c[2]; if (t < prev) costUp = false; prev = t; if (S.act(g4, { a: 'u', id: tm.id })) break; }
  ok(tm.lv === 9 && costUp, 'levels go up to 9 and get more expensive'); ok(S.act(g4, { a: 'u', id: tm.id }) !== null && tm.lv === 9, 'level 9 is the top');
  g4.res = [0, 0, 0, 0]; const t2 = build(g4, 'tower'); ok(t2 === null, 'no resources: no building');
  const g5 = S.newGame({ seed: 13 }); rich(g5); g5.ai.nextWave = 1e9; const camp = build(g5, 'timber'); done(g5, camp); const camp2 = build(g5, 'timber', [camp.cx + 5, camp.cy]); done(g5, camp2); S.act(g5, { a: 'u', id: camp2.id }); S.act(g5, { a: 'u', id: camp2.id }); S.act(g5, { a: 'u', id: camp2.id });
  for (const c of [camp, camp2]) { c.out = 0; } let d1 = 0, d2 = 0;
  const cutBefore = () => g5.ter.reduce((n, v) => n + (v === S.TREE ? 1 : 0), 0);
  ok(S.bmult(g5, camp2) > S.bmult(g5, camp) && Math.abs(S.bmult(g5, camp2) - 1.36) < 0.001, 'a level 4 camp works 36% faster');
  const bq2 = build(g5, 'barracks'); done(g5, bq2); S.act(g5, { a: 'u', id: bq2.id }); S.act(g5, { a: 'u', id: bq2.id }); ok(S.unitTicks(bq2, 's') < S.unitTicks({ lv: 1 }, 's') * 0.9, 'a higher level recruits faster (' + S.unitTicks(bq2, 's') + ' vs ' + S.unitTicks({ lv: 1 }, 's') + ' ticks)');
  // repair
  const tw = build(g5, 'tower'); done(g5, tw); const tr = g5.res.slice(); ok(S.act(g5, { a: 'e', id: tw.id }) !== null, 'an undamaged building needs no repair');
  tw.hp = tw.mhp / 2; tw.ht = -9999; const rc = S.repairCost(tw); ok(rc[0] === 8 && rc[2] === 16, 'repairing half the HP costs 40% of the cost (' + rc.join('/') + ')');
  ok(!S.act(g5, { a: 'e', id: tw.id }) && tw.hp === tw.mhp && g5.res[0] === tr[0] - 8 && g5.res[2] === tr[2] - 16, 'repair pays and restores the HP');
  tw.hp = 100; tw.ht = g5.tick; ok(S.act(g5, { a: 'e', id: tw.id }) === 'recent', 'no repair while the building is under fire');
  const tcc = g5.tcs[0]; tcc.hp = 1; tcc.ht = -9999; ok(S.repairCost(tcc)[0] > 100 && S.repairCost(tcc)[2] > 100, 'the town center is not repaired for free (' + S.repairCost(tcc).join('/') + ')');
  g5.res = [0, 0, 0, 0]; ok(S.act(g5, { a: 'e', id: tcc.id }) === 'res', 'repair needs the resources');
}
// --- combat ---
{
  const g = S.newGame({ seed: 13 }); const tc = g.tcs[0];
  const a = S.addUnit(g, 0, 's', tc.cx + 8, tc.cy - 12), e = S.addUnit(g, 1, 's', tc.cx + 8, tc.cy - 14);
  run(g, 15); ok(a.hp < a.mhp && e.hp < e.mhp, 'enemy swordsmen fight when they meet');
  run(g, 25); ok((a.hp <= 0) !== (e.hp <= 0) || (a.hp <= 0 && e.hp <= 0), 'one of the duelists dies');
  const g2 = S.newGame({ seed: 13 }); rich(g2); const t = build(g2, 'tower'); done(g2, t);
  const en = S.addUnit(g2, 1, 's', t.cx + 6, t.cy); en.dx = -1; en.hx = en.x; en.hy = en.y;
  const hp0 = en.hp; run(g2, 3); ok(en.hp < hp0, 'a tower shoots enemies in range (' + hp0 + ' -> ' + en.hp + ')');
  const ar = S.addUnit(g2, 0, 'a', t.cx - 8, t.cy), t2 = S.addUnit(g2, 1, 's', t.cx - 8, t.cy - 5); t2.hx = -1; run(g2, 4);
  ok(t2.hp < t2.mhp || t2.hp <= 0, 'archers shoot at range 5');
  // a unit attacks a building
  const g3 = S.newGame({ seed: 13 }); rich(g3); const tw = build(g3, 'tower'); done(g3, tw); tw.hp = 100; for (const u of g3.un) if (u.o === 0) u.hp = 0;     // no carriers around: units are attacked before buildings
  for (let i = 0; i < 4; i++) { const e3 = S.addUnit(g3, 1, 's', tw.cx + 3 + i * 0.3, tw.cy + 2); e3.raid = 1; e3.tg = tw.id; } run(g3, 30);
  ok(tw.dead, 'a raider destroys a building');
  ok(g3.milN[0] === 0 && g3.ev.some(x => x.k === 'lost'), 'a destroyed building raises a lost event');
}
// --- enemy AI ---
{
  let bad = 0, strongSeen = 0, firstOk = 0, total = 0, size1 = 0, villages = 0;
  const t0 = Date.now();
  for (const diff of ['easy', 'normal', 'hard']) for (let seed = 1; seed <= 6; seed++) {
    const g = S.newGame({ seed, difficulty: diff });
    g.tcs[0].hp = g.tcs[0].mhp = 1e9;            // an immortal player; raiders are removed so that the game runs on quickly
    for (let i = 0; i < 25 * 60 && !g.over; i++) { run(g, 1); if (i % 5 === 0) for (const u of g.un) if (u.o === 1 && u.raid) u.hp = 0; }
    const wl = g.waveLog; total += wl.length;
    for (const w of wl) { if (w.n <= 3 && w.strong) bad++; if (w.strong) strongSeen++; }
    if (wl.length >= 3 && wl[0].size >= 3) firstOk++;
    const kinds = new Set(g.bl.filter(b => !b.dead && b.o === 1).map(b => b.k));
    if (kinds.has('barracks') && kinds.has('timber') && kinds.has('tower')) villages++;
    if (diff === 'normal' && wl[0]) size1 += wl[0].tick / S.TPS;
  }
  ok(bad === 0, 'the first three waves are never strong');
  ok(strongSeen > 0, 'strong waves happen later (' + strongSeen + ' of ' + total + ' waves)');
  ok(firstOk === 18, 'every game gets waves with soldiers (' + firstOk + '/18)');
  ok(villages === 18, 'the AI builds a village with camps, barracks and towers (' + villages + '/18)');
  ok(Math.abs(size1 / 6 - 270) < 45, 'first normal wave at about 4:30 (' + Math.round(size1 / 6) + ' s)');
  console.log('  (ai check took ' + (Date.now() - t0) + ' ms)');
  // the AI plays by the rules: no cheating on placement
  const g = S.newGame({ seed: 4 }); g.tcs[0].hp = g.tcs[0].mhp = 1e9; run(g, 400);
  let bad2 = 0; for (const b of g.bl) { if (b.dead || b.o !== 1) continue; for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (g.occ[y * g.N + x] !== b.id) bad2++; }
  ok(bad2 === 0, 'AI buildings occupy their tiles');
  // AI buildings that are destroyed are rebuilt
  const t = g.bl.find(b => !b.dead && b.o === 1 && b.k === 'barracks'); S.act(g, { a: 'b', k: 'tower', x: 1, y: 1 });
  if (t) { t.hp = 1; for (let i = 0; i < 3; i++) { const r = S.addUnit(g, 0, 's', t.cx + i * 0.3, t.y + t.h + 1); r.raid = 1; r.tg = t.id; } run(g, 10); ok(t.dead, 'AI barracks can be destroyed'); const n0 = g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'barracks').length; run(g, 120); ok(g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'barracks').length > n0, 'the AI rebuilds a lost barracks'); }
}
// --- round 4: forester, workers are not hunted, armory ---
{
  // the forester extends and fills existing woods
  const g = S.newGame({ seed: 5 }); rich(g); g.ai.nextWave = 1e9;
  const fo = build(g, 'forester', [g.tcs[0].cx + 6, g.tcs[0].cy]); done(g, fo);
  let planted = 0, touching = 0;
  run(g, 400);
  // count saplings/trees the forester added: check every sapling now alive touches another tree or sapling
  for (const sp of g.sap) { planted++; const x = sp.i % g.N, y = (sp.i / g.N) | 0; let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const t = g.ter[(y + dy) * g.N + x + dx]; if (t === S.TREE || t === S.SAP) n++; } if (n > 0) touching++; }
  ok(planted > 0 && touching === planted, 'every sapling is planted next to a tree or sapling (' + touching + ' of ' + planted + ')');
  // without any tree in reach it still starts a new wood
  const g2 = S.newGame({ seed: 6 }); rich(g2); g2.ai.nextWave = 1e9; const N2 = g2.N;
  for (let i = 0; i < N2 * N2; i++) if (g2.ter[i] === S.TREE) { g2.ter[i] = S.GRASS; S.setBlk(g2, i); }
  const fo2 = build(g2, 'forester'); done(g2, fo2); run(g2, 120); ok(g2.sap.length > 0, 'with no trees in reach the forester starts a new wood (' + g2.sap.length + ' saplings)');
}
{
  // soldiers do not hunt workers: they only hit them when they are in range
  const g = S.newGame({ seed: 7 }); g.ai.nextWave = 1e9; const N = g.N;
  for (let i = 0; i < N * N; i++) { g.ter[i] = S.GRASS; g.occ[i] = 0; S.setBlk(g, i); }
  const sw = S.addUnit(g, 0, 's', 40.5, 40.5), w = S.addUnit(g, 1, 'w', 44.5, 40.5); w.b = g.tcs[1].id; sw.dx = -1;
  for (let i = 0; i < 90; i++) { w.tm = 99; w.st = 0; S.tick(g); }
  ok(w.hp === 25 && Math.abs(sw.x - 40.5) < 0.5, 'a swordsman does not walk after a worker 4 tiles away (worker hp ' + w.hp + ', soldier moved ' + (sw.x - 40.5).toFixed(1) + ')');
  w.x = 41.5; w.y = 40.5; for (let i = 0; i < 90 && w.hp > 0; i++) { S.tick(g); w.x = 41.5; w.y = 40.5; }
  ok(w.hp < 25 || w.hp <= 0, 'a worker within reach is hit (hp ' + w.hp + ')');
  const g3 = S.newGame({ seed: 7 }); g3.ai.nextWave = 1e9; for (let i = 0; i < g3.N * g3.N; i++) { g3.ter[i] = S.GRASS; g3.occ[i] = 0; S.setBlk(g3, i); }
  const sw2 = S.addUnit(g3, 0, 's', 40.5, 40.5), en = S.addUnit(g3, 1, 's', 45.5, 40.5), w2 = S.addUnit(g3, 1, 'w', 44.5, 41.5); w2.b = g3.tcs[1].id; en.dx = -1; sw2.dx = -1; en.cd = 1e6;
  for (let i = 0; i < 60; i++) { w2.tm = 99; S.tick(g3); } ok(sw2.x > 41.5 || en.hp < en.mhp, 'soldiers still go for enemy soldiers in sight');
}
{
  // armory: research up to level 9, kept per player, damage and armor
  const g = S.newGame({ seed: 8 }); rich(g); g.ai.nextWave = 1e9;
  ok(S.BORDER.join() === 'tower,timber,miner,hunter,forester,store,barracks,archery,armory', 'building list order: ' + S.BORDER.join());
  const ar = build(g, 'armory'); ok(!!ar, 'an armory can be built'); done(g, ar);
  ok(S.act(g, { a: 'u', id: ar.id }) === 'none', 'the armory has no building upgrade, it has research');
  const c1 = S.rsCost(0, 1), c9 = S.rsCost(0, 9); ok(c9[3] > 15 * c1[3], 'research gets dearer with each level (' + c1[3] + ' ore at level 1, ' + c9[3] + ' at level 9)');
  const r0 = g.res.slice(); ok(!S.act(g, { a: 'r', id: ar.id, w: 0 }) && g.rl[0][0] === 1 && g.rl[0][1] === 0 && r0[3] - g.res[3] === c1[3], 'swordsmen research level 1, paid');
  for (let L = 2; L <= 9; L++) ok(!S.act(g, { a: 'r', id: ar.id, w: 0 }) && g.rl[0][0] === L, 'swordsmen level ' + L);
  ok(S.act(g, { a: 'r', id: ar.id, w: 0 }) === 'none' && g.rl[0][0] === 9, 'level 9 is the highest');
  ok(S.act(g, { a: 'r', id: ar.id, w: 2 }) === 'none', 'only two tracks');
  g.res = [0, 0, 0, 0]; ok(S.act(g, { a: 'r', id: ar.id, w: 1 }) === 'res' && g.rl[0][1] === 0, 'research needs the resources');
  // a researched squad hits harder and takes less damage
  const run1 = lvl => { const gd = S.newGame({ seed: 3 }); gd.ai.nextWave = 1e9; gd.rl[0][0] = lvl; gd.rl[1][0] = 0; const a = S.addUnit(gd, 0, 's', 20.5, 20.5), e = S.addUnit(gd, 1, 's', 21.5, 20.5); e.dx = -1; a.dx = -1; e.cd = 1e6; a.cd = 0; let t = 0; while (e.hp === e.mhp && t++ < 100) S.tick(gd); return e.mhp - e.hp; };
  const d0 = run1(0), d9 = run1(9); ok(Math.abs(d9 / d0 - 1.9) < 0.01, 'level 9 swordsmen hit 90% harder (' + d0 + ' -> ' + d9 + ')');
  const run2 = lvl => { const gd = S.newGame({ seed: 3 }); gd.ai.nextWave = 1e9; gd.rl[0][0] = lvl; const a = S.addUnit(gd, 0, 's', 20.5, 20.5), e = S.addUnit(gd, 1, 's', 21.5, 20.5); e.dx = -1; a.dx = -1; a.cd = 1e6; let t = 0; while (a.hp === a.mhp && t++ < 100) S.tick(gd); return a.mhp - a.hp; };
  const a0 = run2(0), a9 = run2(9); ok(Math.abs(a0 / a9 - 1.54) < 0.01, 'level 9 swordsmen take 35% less damage (' + a0 + ' -> ' + a9 + ')');
  // replay code of research
  ok(S.encodeReplay(g, 'T').split('.')[0] === 'CS10', 'replay codes start with CS10');
  // the AI builds an armory and researches over a long game
  const ga = S.newGame({ seed: 9 }); ga.tcs[0].hp = ga.tcs[0].mhp = 1e9; ga.ai.nextWave = 1e9; run(ga, 1100);
  const aa = ga.bl.find(b => !b.dead && b.o === 1 && b.k === 'armory'); ok(!!aa, 'the enemy builds an armory'); ok(ga.rl[1][0] + ga.rl[1][1] >= 2, 'and researches (levels ' + ga.rl[1].join('/') + ')'); ok(ga.rl[0][0] === 0, 'your levels are yours alone');
}
// --- round 5: tower and town center strength, trees, miner mode, flank waves, auto recruiting, town center upgrades ---
{
  const clear = (g, cx, cy, r) => { const N = g.N; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = x - cx, dy = y - cy, i = y * N + x; if (dx * dx + dy * dy < r * r && !g.occ[i]) { g.ter[i] = 0; g.amt[i] = 0; g.blk[i] = 0; g.blkM[i] = 0; } } };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7]];
  const duel = (target, kind, n, d, seed) => {
    const g = S.newGame({ seed, size: 'large' }); g.ai.nextWave = 1e9; let tw;
    if (target === 'tower') { clear(g, 60, 60, 22); tw = S.addBuilding(g, 0, 'tower', 58, 59, true); } else { tw = g.tcs[0]; clear(g, tw.cx, tw.cy, 22); }
    const us = [], px = -d[1], py = d[0];
    for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 2; us.push(S.addUnit(g, 1, kind, Math.floor(tw.cx + d[0] * 14 + px * o) + 0.5, Math.floor(tw.cy + d[1] * 14 + py * o) + 0.5)); }
    S.moveGroup(g, us.map(u => u.id), Math.floor(tw.cx), Math.floor(tw.cy), true);
    for (let t = 0; t < 30 * 300 && !tw.dead && !us.every(u => u.hp <= 0); t++) S.tick(g);
    return tw.dead ? -1 : Math.round(tw.hp / tw.mhp * 100);
  };
  // a lone tower beats one swordsman squad and keeps about 10% of its health; a town center beats two squads with about 10% left (swordsmen and archers, from six sides)
  const T1 = [], T2 = [], A1 = [], A2 = [];
  for (const d of dirs) for (const seed of [3, 7]) { T1.push(duel('tower', 's', 1, d, seed)); T2.push(duel('tc', 's', 2, d, seed)); A1.push(duel('tower', 'a', 1, d, seed)); A2.push(duel('tc', 'a', 2, d, seed)); }
  ok(T1.every(v => v >= 3 && v <= 30), 'a tower alone beats one swordsman squad with 3-30% health left (' + T1.join(',') + ')');
  ok(T2.every(v => v >= 3 && v <= 30), 'the town center alone beats two swordsman squads with 3-30% health left (' + T2.join(',') + ')');
  ok(A1.every(v => v > 30), 'a tower beats an archer squad easily (' + A1.join(',') + ')');
  ok(A2.every(v => v > 30), 'the town center out-ranges archers: two archer squads lose clearly (' + A2.join(',') + ')');
  ok(S.BT.tc.shoot[0] > 7.2, 'the town center range is more than archers can stand outside of');
  // towers on trees
  {
    const g = S.newGame({ seed: 5 }), N = g.N; rich(g); let spotT = null;
    for (let y = 3; y < N - 5 && !spotT; y++) for (let x = 3; x < N - 5; x++) {
      let ok2 = true; for (let yy = y; yy < y + S.BT.tower.h; yy++) for (let xx = x; xx < x + S.BT.tower.w; xx++) if (g.ter[yy * N + xx] !== S.TREE) ok2 = false;
      if (ok2 && !S.placeError(g, 0, 'tower', x, y)) { spotT = [x, y]; break; }
    }
    ok(!!spotT, 'a tower may be placed over trees'); if (spotT) {
      ok(S.placeError(g, 0, 'timber', spotT[0], spotT[1]) === 'blocked' && S.placeError(g, 0, 'barracks', spotT[0], spotT[1]) === 'blocked', 'other buildings may not');
      const d0 = g.dirty; ok(!S.act(g, { a: 'b', k: 'tower', x: spotT[0], y: spotT[1] }), 'built');
      let trees = 0; for (let yy = spotT[1]; yy < spotT[1] + S.BT.tower.h; yy++) for (let xx = spotT[0]; xx < spotT[0] + S.BT.tower.w; xx++) if (g.ter[yy * N + xx] === S.TREE) trees++;
      ok(trees === 0 && g.dirty > d0, 'the trees under the tower are cleared');
    }
    // water and rock stay closed, a sapling under the tower is gone with its bookkeeping
    const g2 = S.newGame({ seed: 5 }); const fo = build(g2, 'forester'); rich(g2); done(g2, fo); run(g2, 20);
    const sp = g2.sap.length ? g2.sap[0] : null; ok(!!sp, 'the forester planted a sapling');
    if (sp) { const x = sp.i % g2.N, y = (sp.i / g2.N) | 0, before = fo.sp; const e = S.placeError(g2, 0, 'tower', x, y); if (!e) { S.addBuilding(g2, 0, 'tower', x, y, true); ok(g2.sap.every(q => q.i !== sp.i) && fo.sp === before - 1 + 0 || fo.sp < before, 'a sapling under a tower is removed'); } }
    const wr = S.newGame({ seed: 5 }); let wat = -1; for (let i = 0; i < wr.N * wr.N; i++) if (wr.ter[i] === S.WATER) { wat = i; break; } ok(wat < 0 || S.placeError(wr, 0, 'tower', wat % wr.N, (wat / wr.N) | 0) !== null, 'water is still closed to towers');
  }
  // a miner is placed with its mode
  {
    const g = S.newGame({ seed: 6 }); rich(g);
    let pS = null, pO = null; for (let y = 2; y < g.N - 3; y++) for (let x = 2; x < g.N - 3; x++) { if (!pS && !S.placeError(g, 0, 'miner', x, y, false, 0)) pS = [x, y]; if (!pO && !S.placeError(g, 0, 'miner', x, y, false, 1)) pO = [x, y]; }
    ok(!!pS && !!pO, 'miner spots for stone and for ore exist');
    if (pO) { ok(!S.act(g, { a: 'b', k: 'miner', x: pO[0], y: pO[1], m: 1 }), 'ore miner placed'); const b = g.bl[g.bl.length - 1]; ok(b.mode === 1 && b.ot === S.RNAME.indexOf('Ore') && !b.done, 'it digs ore from the start (mode ' + b.mode + ')'); ok(!S.act(g, { a: 'o', id: b.id }) && b.mode === 0, 'and can be switched while it is built'); }
    if (pS) { const g2 = S.newGame({ seed: 6 }); rich(g2); S.act(g2, { a: 'b', k: 'miner', x: pS[0], y: pS[1] }); const b = g2.bl[g2.bl.length - 1]; ok(b.mode === 0 && b.ot === 2, 'default mode is stone'); }
    const code = (() => { const g3 = S.newGame({ seed: 6 }); rich(g3); if (pO) S.act(g3, { a: 'b', k: 'miner', x: pO[0], y: pO[1], m: 1 }); const q = g3.bl[g3.bl.length - 1]; S.tick(g3); S.act(g3, { a: 'z', id: q.id }); return S.encodeReplay(g3, 'X'); })();
    const rp = S.decodeReplay(code); ok(rp && rp.events.length >= 1 && rp.events[0][1].m === 1 && rp.events[0][1].k === 'miner', 'the miner mode survives the replay code');
    ok(S.decodeReplay('CS8.1.A.1.normal.normal.1:bt3,4,1') === null, 'a mode on a non-miner is refused');
    if (pO) { const r = S.newReplay(S.decodeReplay(code)); r.g.res = [999, 999, 999, 999]; while (S.replayTick(r)); ok(true, 'replay of it runs'); }
  }
  // enemy waves: direct to your town center, now and then around your towers
  {
    let flankN = 0, waveN = 0, bad = 0, direct = 0, first = true, minD = 99;
    for (const seed of [11, 12, 13]) {
      const g = S.newGame({ seed, size: 'normal' }); rich(g); const P = g.tcs[0], E = g.tcs[1]; P.hp = P.mhp = 1e9;
      const vx = E.cx - P.cx, vy = E.cy - P.cy, vl = Math.sqrt(vx * vx + vy * vy);
      const tws = [];
      for (const [dd, lat] of [[14, -3], [14, 3], [20, 0]]) { const x = Math.floor(P.cx + vx / vl * dd - vy / vl * lat), y = Math.floor(P.cy + vy / vl * dd + vx / vl * lat), p = spot(g, 'tower', 0, [x, y]); if (p) tws.push(S.addBuilding(g, 0, 'tower', p[0], p[1], true)); }
      for (let w = 0; w < 9; w++) {
        for (const u of g.un) if (u.o === 1 && !S.UT[u.k].civ) u.hp = 0;
        S.tick(g);
        for (let i = 0; i < 6; i++) { const u = S.addUnit(g, 1, 's', E.cx - 2 + i, E.cy + E.h / 2 + 3); u.hx = u.x; u.hy = u.y; }
        g.ai.nextWave = g.tick + 1; g.ai.force = 1; const nw = g.waveLog.length; S.tick(g); S.tick(g);
        if (g.waveLog.length === nw) continue;
        const wv = g.waveLog[g.waveLog.length - 1], raiders = g.un.filter(u => u.o === 1 && u.raid && u.hp > 0);
        waveN++; if (wv.flank) flankN++; else direct++;
        if (first) { first = false; }
        if (!wv.flank) { ok(raiders.length && raiders.every(u => (u.wp === null || u.wp === undefined) && Math.abs(u.dx - P.cx) < 8 && Math.abs(u.dy - P.cy) < 10), 'a direct wave marches to your town center (' + raiders.map(u => u.dx.toFixed(0) + ',' + u.dy.toFixed(0)).join(' ') + ' vs ' + P.cx + ',' + P.cy + ')'); }
        else {
          ok(raiders.every(u => u.wp && u.wp.every(q => tws.every(t => (q[0] + 0.5 - t.cx) ** 2 + (q[1] + 0.5 - t.cy) ** 2 > 121))), 'flank waypoints');
          let md = 99, hits = 0; const hp0 = raiders.map(u => u.hp);
          for (let t = 0; t < 30 * 120; t++) { S.tick(g); for (const u of raiders) if (u.hp > 0) for (const tw of tws) { const d = Math.sqrt((u.x - tw.cx) ** 2 + (u.y - tw.cy) ** 2); if (d < md) md = d; } }
          for (let i = 0; i < raiders.length; i++) if (raiders[i].hp < hp0[i]) hits++;
          minD = Math.min(minD, md); if (md <= 7.6) bad++;
        }
      }
    }
    ok(waveN >= 15, 'enough waves were launched (' + waveN + ')');
    ok(flankN >= 2 && direct >= 2 * flankN / 2, 'some waves flank, most go direct (' + flankN + ' flank, ' + direct + ' direct)');
    ok(bad === 0, 'a flank wave never comes into the reach of a tower (closest approach ' + minD.toFixed(1) + ' tiles, ' + bad + ' waves too close)');
    // towers all around the town center: no way around, so the wave goes direct
    const g = S.newGame({ seed: 11 }); rich(g); const P = g.tcs[0]; P.hp = P.mhp = 1e9; let nt = 0;
    for (const [ox, oy] of [[-7, 0], [7, 0], [0, -7], [0, 7], [-7, -7], [7, 7], [-7, 7], [7, -7]]) { const p = spot(g, 'tower', 0, [P.cx + ox, P.cy + oy]); if (p) { S.addBuilding(g, 0, 'tower', p[0], p[1], true); nt++; } }
    let fl = 0, wn = 0; for (let w = 0; w < 8; w++) { for (const u of g.un) if (u.o === 1 && !S.UT[u.k].civ) u.hp = 0; S.tick(g); for (let i = 0; i < 6; i++) S.addUnit(g, 1, 's', g.tcs[1].cx - 2 + i, g.tcs[1].cy + 4); g.ai.nextWave = g.tick + 1; g.ai.force = 1; const nw = g.waveLog.length; S.tick(g); S.tick(g); if (g.waveLog.length > nw) { wn++; if (g.waveLog[g.waveLog.length - 1].flank) fl++; } }
    ok(nt >= 6 && wn >= 6 && fl === 0, 'a town center ringed by towers cannot be flanked: every wave goes direct (' + nt + ' towers, ' + wn + ' waves, ' + fl + ' flanks)');
  }
  // auto recruiting
  {
    const g = S.newGame({ seed: 8 }); g.ai.nextWave = 1e9; rich(g); const b = build(g, 'barracks'); done(g, b);
    ok(b.auto === 0, 'auto recruiting is off by default'); ok(S.act(g, { a: 't', id: b.id }) === null, 'one squad'); run(g, 60); ok(b.todo === 0 && g.un.filter(u => u.o === 0 && u.k === 's').length === 1, 'off: one squad, then nothing more');
    ok(!S.act(g, { a: 'z', id: b.id }) && b.auto === 1, 'turned on'); run(g, 1); ok(b.todo === 1, 'on: a squad starts by itself'); run(g, 130);
    const n = g.un.filter(u => u.o === 0 && u.k === 's').length; ok(n >= 4, 'on: squads keep coming (' + n + ' after 2:10)');
    const r0 = g.res.slice(); g.res = [0, 0, 0, 0]; run(g, 45); const n2 = g.un.filter(u => u.o === 0 && u.k === 's').length; run(g, 40); ok(g.un.filter(u => u.o === 0 && u.k === 's').length === n2 && b.todo === 0, 'without resources it waits'); g.res = [999, 999, 999, 999]; run(g, 1); ok(b.todo === 1, 'and starts again once it can pay');
    ok(!S.act(g, { a: 'x', id: b.id }) && b.auto === 0 && b.todo === 0, 'cancelling stops the squad and turns auto off'); run(g, 5); ok(b.todo === 0, 'and it stays off');
    ok(S.act(g, { a: 'z', id: g.tcs[0].id }) === 'none', 'only recruiting buildings have it');
    const t = S.decodeReplay(S.encodeReplay(g, 'A')); ok(t && t.events.some(e => e[1].a === 'z'), 'the toggle is in the replay code');
  }
  // town center upgrades: damage, carrier speed, one more carrier every 2 levels
  {
    const g = S.newGame({ seed: 9 }); g.ai.nextWave = 1e9; rich(g); const tc = g.tcs[0]; const carriers = () => g.un.filter(u => u.o === 0 && u.k === 'c' && u.b === tc.id && u.hp > 0).length;
    ok(carriers() === 2, 'level 1: 2 carriers'); const counts = [];
    for (let L = 2; L <= 9; L++) { rich(g); ok(!S.act(g, { a: 'u', id: tc.id }), 'upgrade to ' + L); counts.push(carriers()); }
    ok(counts.join() === '2,3,3,4,4,5,5,6', 'an extra carrier at once on levels 3, 5, 7 and 9 (' + counts.join() + ')');
    run(g, 1); ok(carriers() === 6, 'no more are made after that');
    const sm = u => u.sm; g.un.filter(u => u.o === 0 && u.k === 'c').forEach(u => { }); run(g, 2); const cu = g.un.find(u => u.o === 0 && u.k === 'c' && u.b === tc.id); ok(Math.abs(cu.sm - 1.8) < 1e-9, 'carriers are 80% faster at level 9 (' + cu.sm + ')');
    // damage: a level 9 town center hits 80% harder
    const en = S.addUnit(g, 1, 's', tc.cx + 6, tc.cy); en.dx = -1; const h0 = en.hp; tc.cd = 0; for (let i = 0; i < 8; i++) S.tick(g);
    ok(h0 - en.hp > 19 * 1.79, 'level 9 arrows do 80% more damage (' + (h0 - en.hp).toFixed(1) + ')');
  }
  // a long game with the round 5 actions (ore miner at placement, auto recruiting, a tower, a town center upgrade, an enemy wave) replays exactly
  {
    const g = S.newGame({ seed: 31 });          // no cheats: a replay starts from the normal stock
    for (let i = 0; i < 30 * 330; i++) {
      if (i === 5) { const pO = (() => { for (let y = 2; y < g.N - 3; y++) for (let x = 2; x < g.N - 3; x++) if (!S.placeError(g, 0, 'miner', x, y, false, 1)) return [x, y]; })(); if (pO) S.act(g, { a: 'b', k: 'miner', x: pO[0], y: pO[1], m: 1 }); const t = spot(g, 'timber', 0); if (t) S.act(g, { a: 'b', k: 'timber', x: t[0], y: t[1] }); const h = spot(g, 'hunter', 0); if (h) S.act(g, { a: 'b', k: 'hunter', x: h[0], y: h[1] }); }
      if (i === 30 * 100) { for (const k of ['barracks', 'tower']) { const p = spot(g, k, 0); if (p) S.act(g, { a: 'b', k, x: p[0], y: p[1] }); } S.act(g, { a: 'u', id: g.tcs[0].id }); }
      if (i === 30 * 160) { const br = my(g, 'barracks')[0]; if (br) S.act(g, { a: 'z', id: br.id }); }
      S.tick(g);
    }
    const code = S.encodeReplay(g, 'Long'), rp = S.decodeReplay(code), r = S.newReplay(rp); const live = r.g; while (S.replayTick(r));
    ok(g.waveLog.length >= 1 && g.moves.some(m => m[1].a === 'z') && g.moves.some(m => m[1].m === 1), 'the long game had a wave, an auto toggle and an ore miner (' + g.waveLog.length + ' waves, ' + g.moves.length + ' moves)');
    ok(S.hash(r.g) === S.hash(g) && r.g.tick === g.tick, 'and it replays exactly (hash)');
  }
  // the building labels
  { const html = require('fs').readFileSync(__dirname + '/../index.html', 'utf8'); ok(html.includes("'Soldiers'") && html.includes("'Archers'") && !/Recruit a squad of/.test(html), 'the recruit buttons are called Soldiers and Archers'); }
}
// --- win and lose ---
{
  const g = S.newGame({ seed: 14 }); const e = g.tcs[1]; for (let i = 0; i < 12; i++) { const u = S.addUnit(g, 0, 's', e.cx, e.y + e.h + 1); u.raid = 1; }
  e.hp = 40; run(g, 20);
  ok(g.over && g.won, 'destroying the enemy town center wins');
  const sc = S.scoreParts(g); ok(sc.win > 0 && sc.total >= sc.sub * g.dm - 1, 'a win gives a bonus');
  const h = S.newGame({ seed: 14, difficulty: 'hard' }); h.won = true; h.tick = 600; h.kills = 10; const n = S.newGame({ seed: 14 }); n.won = true; n.tick = 600; n.kills = 10;
  ok(S.score(h) > S.score(n), 'hard scores more than normal for the same result');
  const g2 = S.newGame({ seed: 14 }); const t = g2.tcs[0]; for (let i = 0; i < 12; i++) { const u = S.addUnit(g2, 1, 's', t.cx, t.y + t.h + 1); u.raid = 1; }
  t.hp = 40; run(g2, 20); ok(g2.over && !g2.won, 'losing your town center loses the game');
  ok(S.act(g2, { a: 'b', k: 'tower', x: 3, y: 3 }) === 'over', 'no actions after the end');
}
// --- replay determinism ---
{
  const g = S.newGame({ seed: 21, difficulty: 'hard' }); rich(g); const rng = S.mulberry32(5);
  for (let i = 0; i < 30 * 240; i++) {
    if (i % 90 === 0) {
      const ks = S.BORDER, k = ks[(rng() * ks.length) | 0], p = spot(g, k, 0, [g.tcs[0].cx + (rng() * 16 - 8), g.tcs[0].cy + (rng() * 16 - 8)]);
      if (p) S.act(g, { a: 'b', k, x: p[0], y: p[1] });
      S.act(g, { a: 'm', s: (rng() * 6) | 0, x: (rng() * g.N) | 0, y: (rng() * g.N) | 0 });
      const sol = g.un.filter(u => u.o === 0 && !S.UT[u.k].civ); if (sol.length) S.act(g, { a: 'g', s: (rng() * 5) | 0, id: sol[(rng() * sol.length) | 0].id });
      if (rng() < 0.1) S.act(g, { a: 'c', s: (rng() * 5) | 0 });
      const sq = g.un.filter(u => u.o === 0 && !S.UT[u.k].civ); if (sq.length && rng() < 0.6) S.act(g, { a: 'n', ids: sq.slice(0, 3).map(u => u.id), x: (rng() * g.N) | 0, y: (rng() * g.N) | 0 }); const ar = my(g, 'armory'); if (ar.length && rng() < 0.7) S.act(g, { a: 'r', id: ar[0].id, w: (rng() * 2) | 0 });
      const bb = g.bl.filter(b => b.o === 0 && !b.dead && b.k !== 'tc'); if (bb.length && rng() < 0.3) S.act(g, { a: 'd', id: bb[(rng() * bb.length) | 0].id });
      const mm = my(g, 'miner'); if (mm.length && rng() < 0.3) S.act(g, { a: 'o', id: mm[0].id });
      const br = my(g, 'barracks').concat(my(g, 'archery')); if (br.length && rng() < 0.5) { const q = br[(rng() * br.length) | 0]; S.act(g, { a: 't', id: q.id }); if (rng() < 0.3) S.act(g, { a: 'y', id: q.id, x: (rng() * g.N) | 0, y: (rng() * g.N) | 0 }); if (rng() < 0.15) S.act(g, { a: 'x', id: q.id }); }
      const any = g.bl.filter(b => b.o === 0 && !b.dead); if (any.length) { const q = any[(rng() * any.length) | 0]; if (rng() < 0.4) S.act(g, { a: 'u', id: q.id }); if (rng() < 0.3) { q.hp = Math.max(1, q.hp - 40); q.ht = -9999; S.act(g, { a: 'e', id: q.id }); } }
    }
    if (i % 60 === 0) rich(g);
    S.tick(g);
  }
  const code = S.encodeReplay(g, 'Tester'), rp = S.decodeReplay(code);
  ok(!!rp && rp.end === g.tick && rp.events.length === g.moves.length, 'replay code decodes (' + g.moves.length + ' moves)');
  const r = S.newReplay(rp); while (S.replayTick(r)) { if (r.g.tick % 7 === 0) rich0(r.g); function rich0() {} }
  // the live game used cheats (rich) that are not in the code: replay without them from a fresh game
  const live = S.newGame({ seed: 22 }); const rng2 = S.mulberry32(9);
  for (let i = 0; i < 30 * 200; i++) {
    if (i % 60 === 0) { const ks = S.BORDER, k = ks[(rng2() * ks.length) | 0], p = spot(live, k); if (p) S.act(live, { a: 'b', k, x: p[0], y: p[1] }); const q = live.bl.find(b => b.o === 0 && !b.dead && S.BT[b.k].train); if (q) S.act(live, { a: 't', id: q.id }); S.act(live, { a: 'm', s: 5, x: (rng2() * live.N) | 0, y: (rng2() * live.N) | 0 }); const lq = live.un.filter(u => u.o === 0 && !S.UT[u.k].civ); if (lq.length) { S.act(live, { a: 'G', s: (rng2() * 4) | 0, ids: lq.map(u => u.id) }); S.act(live, { a: 'n', ids: [lq[0].id], x: (rng2() * live.N) | 0, y: (rng2() * live.N) | 0 }); } const w = live.bl.find(b => b.o === 0 && !b.dead && b.k !== 'tc'); if (w && rng2() < 0.5) S.act(live, { a: 'u', id: w.id }); }
    S.tick(live);
  }
  const c2 = S.encodeReplay(live, 'Bot'), rp2 = S.decodeReplay(c2), rr = S.newReplay(rp2); while (S.replayTick(rr));
  ok(rp2 && S.hash(rr.g) === S.hash(live) && rr.g.tick === live.tick, 'replay reproduces the game exactly (hash)');
  ok(live.moves.length > 2, 'the test game had moves (' + live.moves.length + ')');
  ok(g.moves.some(m => m[1].a === 'n') && g.moves.some(m => m[1].a === 'g') && g.moves.some(m => m[1].a === 'r') && canon(rp.events) === canon(g.moves.map(m => [m[0], m[1]])), 'squad commands (n, g, research) survive the replay code unchanged');
  ok(S.decodeReplay('CS8.zz.bad.1.normal.normal.') !== null, 'decode runs');
  ok(S.decodeReplay('XX9.1.A.1.normal.normal.') === null && S.decodeReplay('CS8.1.A.1.silly.normal.') === null && S.decodeReplay('CS8.1.A.1.normal.normal.1:q5') === null && S.decodeReplay('CS2.1.A.1.normal.normal.') === null && S.decodeReplay('CS8.1.A.1.normal.normal.1:n5,5') === null && S.decodeReplay('CS3.1.A.1.normal.normal.') === null && S.decodeReplay('CS4.1.A.1.normal.normal.') === null && S.decodeReplay('CS8.1.A.1.normal.normal.1:r5,2') === null && S.decodeReplay('CS1.1.A.1.normal.normal.') === null, 'bad codes and codes of the old rules are refused');
}
// round 6: guard towers in a ring, home defenders, later first wave
{
  let okRing = 0, okDef = 0, okEmpty = 0; const rows = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = S.newGame({ seed }); g.tcs[0].hp = g.tcs[0].mhp = 1e9; g.ai.nextWave = 1e9; run(g, 780);
    const E = g.tcs[1], tw = g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'tower' && b.done);
    const oct = new Set(tw.map(b => Math.floor(((Math.atan2(b.cy - E.cy, b.cx - E.cx) + Math.PI) / (Math.PI / 4)) % 8)));
    const far = tw.filter(b => { const dx = b.cx - E.cx, dy = b.cy - E.cy; return dx * dx + dy * dy > 6 * 6; }).length;
    if (tw.length >= 3 && oct.size >= 3 && far >= 3) okRing++; rows.push(tw.length + '/' + oct.size);
  }
  ok(okRing >= 5, 'the enemy builds guard towers around its base, not only on one side (' + okRing + '/6 games, towers/directions ' + rows.join(' ') + ')');
  for (const seed of [2, 3]) {
    const g = S.newGame({ seed }); g.tcs[0].hp = g.tcs[0].mhp = 1e9; g.ai.nextWave = 1e9; g.ai.n = 1; g.rs[1] = [9999, 9999, 9999, 9999];
    run(g, 700); const df = g.un.filter(u => u.o === 1 && u.df && u.hp > 0), tw = g.bl.find(b => !b.dead && b.o === 1 && b.k === 'tower' && b.done);
    if (df.length === 2 && tw) {
      const dist = u => Math.sqrt((u.x - tw.cx) * (u.x - tw.cx) + (u.y - tw.cy) * (u.y - tw.cy));
      const before = Math.min(...df.map(dist)), a = S.addUnit(g, 0, 's', tw.cx + 7, tw.cy); a.dx = -1; a.hp = a.mhp = 1e6; tw.ht = g.tick;
      let minD = 1e9; for (let i = 0; i < 20 * 30; i++) { if (i % 10 === 0) tw.ht = g.tick; S.tick(g); minD = Math.min(minD, ...df.filter(u => u.hp > 0).map(u => Math.sqrt((u.x - a.x) * (u.x - a.x) + (u.y - a.y) * (u.y - a.y)))); }
      if (minD < 4) okDef++;
      console.log('  defender check: seed ' + seed + ' ' + 'defenders ' + df.length + ', closest approach to the attacker ' + minD.toFixed(1) + '\n');
      ok(true, 'seed ' + seed + ': defenders ' + df.length + ', start distance to tower ' + before.toFixed(1) + ', closest approach to the attacker ' + minD.toFixed(1));
    }
  }
  ok(okDef >= 1, 'defenders walk to a soldier that attacks a guard tower');
  { const g = S.newGame({ seed: 5 }); g.ai.nextWave = 1e9; run(g, 600); ok(g.un.every(u => !u.df), 'no defenders before the first wave has left'); }
  { const g = S.newGame({ seed: 5, rules: 9 }); g.rs[1] = [9999, 9999, 9999, 9999]; g.ai.nextWave = 1e9; g.ai.n = 2; run(g, 900); ok(g.un.filter(u => u.o === 1 && u.df && u.hp > 0).length === 2, 'exactly two defender squads'); g.ai.nextWave = g.tick + 1; g.ai.force = 1; run(g, 3); ok(g.un.filter(u => u.o === 1 && u.raid).every(u => !u.df), 'defenders are not sent on waves'); }
}

// round 7: tall towers, a wide ring of guard towers, carriers measured on foot, squads that do not jam, rally point during construction
{
  ok(S.VERSION === 'rules 10', 'version is rules 10');
  const T = S.BT.tower;
  ok(T.w === 1 && T.h === 2, 'a tower is one tile wide and two tall');
  ok(T.hp === 450 && T.shoot.join() === '7.5,24,36' && T.cost.join() === '20,0,40,0' && T.ct === 360, 'tower hit points, range, damage, cost and build time are unchanged');
  { const g = S.newGame({ seed: 4 }); rich(g); const p = spot(g, 'tower'); const b = S.act(g, { a: 'b', k: 'tower', x: p[0], y: p[1] }); const tw = g.bl[g.bl.length - 1];
    let occN = 0; for (let i = 0; i < g.occ.length; i++) if (g.occ[i] === tw.id) occN++;
    ok(!b && tw.w === 1 && tw.h === 2 && occN === 2 && g.occ[(p[1] + 1) * g.N + p[0]] === tw.id, 'a placed tower blocks exactly 1 x 2 tiles'); }
  // rally point while the building is still under construction
  {
    const g = S.newGame({ seed: 1 }); rich(g); const b = build(g, 'barracks'), tc = g.tcs[0];
    ok(b && !b.done, 'barracks placed');
    const rx = Math.floor(tc.cx) + 9, ry = Math.floor(tc.cy) - 6;
    ok(!S.act(g, { a: 'y', id: b.id, x: rx, y: ry }) && b.rx === rx && b.ry === ry, 'the rally point can be set while the barracks is being built');
    done(g, b);
    const got = [];
    for (let i = 0; i < 8; i++) { S.act(g, { a: 't', id: b.id }); b.q = 2; run(g, 1); }
    run(g, 20);
    const sq = g.un.filter(u => u.o === 0 && u.k === 's');
    const tiles = new Set(sq.map(u => Math.floor(u.hy) * g.N + Math.floor(u.hx)));
    ok(sq.length === 8 && tiles.size === 8, 'eight new squads at one rally point each get a tile of their own (' + tiles.size + ' of ' + sq.length + ')');
    ok(sq.every(u => Math.abs(u.x - rx) < 7 && Math.abs(u.y - ry) < 7), 'they all go to the rally point');
  }
  // the enemy's guard towers: a front arc about 19 tiles out, three more on the sides and the back about 12 out
  {
    let okArc = 0, okSide = 0; const rows = [];
    for (const seed of [1, 3, 4]) {
      const g = S.newGame({ seed }); g.tcs[0].hp = g.tcs[0].mhp = 1e9; g.ai.nextWave = 1e9; for (let t = 0; t < 1300 * S.TPS; t++) { if (t % S.TPS === 0) g.rs[1] = [9999, 9999, 9999, 9999]; S.tick(g); }
      const E = g.tcs[1], P = g.tcs[0], ux = P.cx - E.cx, uy = P.cy - E.cy, ul = Math.sqrt(ux * ux + uy * uy), tw = g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'tower' && b.done);
      const info = tw.map(b => { const dx = b.cx - E.cx, dy = b.cy - E.cy, r = Math.sqrt(dx * dx + dy * dy), c = (dx * ux + dy * uy) / (r * ul); return { r, ang: Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI }; });
      const arc = info.filter(t => t.r >= 15 && t.r <= 24 && t.ang <= 75).length, side = info.filter(t => t.r >= 8 && t.r <= 15 && t.ang >= 100).length;
      if (arc >= 5) okArc++; if (side >= 2) okSide++; rows.push(tw.length + ' towers, ' + arc + ' in the front arc, ' + side + ' behind');
    }
    ok(okArc === 3, 'a front arc of towers 15-24 tiles out, toward you (' + rows.join('; ') + ')');
    ok(okSide >= 2, 'more towers at the sides and back, closer in');
  }
  // carriers: a producer behind a long wall is near as the crow flies but far on foot. The carriers must not go there, and must keep serving the near one
  {
    const g = S.newGame({ seed: 2, size: 'large' }); rich(g); g.ai.nextWave = 1e9; const P = g.tcs[0], N = g.N;
    const wx = Math.floor(P.cx) + 12, y0 = Math.floor(P.cy) - 4;
    const wall = (x, ya, yb) => { for (let xx = x; xx < x + 3; xx++) for (let y = ya; y <= yb; y++) { const i = y * N + xx; g.ter[i] = S.ROCK; g.amt[i] = 60; S.setBlk(g, i); } };
    for (let y = y0 - 30; y < y0 + 30; y++) for (let x = wx - 8; x < wx + 10; x++) if (y >= 2 && y < N - 2) { const i = y * N + x; if (g.ter[i] !== S.GRASS || g.occ[i]) { g.ter[i] = S.GRASS; g.amt[i] = 0; S.setBlk(g, i); } }
    wall(wx, y0 - 30, N - 3);
    const store = S.addBuilding(g, 0, 'store', wx - 6, y0, true), nearM = S.addBuilding(g, 0, 'miner', wx - 4, y0 - 4, true), farM = S.addBuilding(g, 0, 'miner', wx + 3, y0, true);
    ok(S.walkReach(g, 0, nearM.x, nearM.y, 2, 2) <= 6, 'the miner on the storage side is a short walk');
    ok(S.walkReach(g, 0, farM.x, farM.y, 2, 2) === Infinity, 'the miner behind the wall is 9 tiles away but no carrier can walk there within reach');
    let maxD = 0, farTaken = 0, nearTaken = 0, prevN = 0;
    for (let t = 0; t < 150 * S.TPS; t++) {
      if (t % 10 === 0) { farM.out = 8; }
      const before = nearM.out; S.tick(g);
      for (const u of g.un) if (u.k === 'c' && u.b === store.id) maxD = Math.max(maxD, Math.sqrt((u.x - store.cx) * (u.x - store.cx) + (u.y - store.cy) * (u.y - store.cy)));
      if (nearM.out < before) nearTaken++;
    }
    ok(maxD < 13, 'carriers never walk far around the wall (furthest ' + maxD.toFixed(1) + ' tiles from the storage, reach is 10)');
    ok(nearTaken >= 3, 'the near producer keeps being served meanwhile (' + nearTaken + ' pick-ups)');
    ok(farM.out === 8 || farM.rsv === 0, 'nobody holds a reservation on the producer behind the wall');
    // a short detour is fine: open a gap in the wall
    const gap = Math.floor(P.cy) - 4; for (let xx = wx; xx < wx + 3; xx++) for (let y = y0 - 1; y <= y0 + 3; y++) { const i = y * N + xx; g.ter[i] = S.GRASS; g.amt[i] = 0; S.setBlk(g, i); }
    ok(S.walkReach(g, 0, farM.x, farM.y, 2, 2) < Infinity, 'with a gap in the wall the producer is within reach');
    let taken = 0; for (let t = 0; t < 120 * S.TPS; t++) { farM.out = Math.max(farM.out, 8); const b = farM.out; S.tick(g); if (farM.out < b) taken++; }
    ok(taken >= 2, 'and it is served through the gap (' + taken + ' pick-ups)');
  }
  // squads that start close together and share a route must not jam each other
  {
    const g = S.newGame({ seed: 2, size: 'large' }), P = g.tcs[0];
    const ids = []; for (const [dx, dy] of [[0, 0], [0.4, 0.1], [0.3, 0.4], [-0.4, 0.4], [-0.4, -0.1], [-0.2, -0.4]]) { const f = S.nearestFree(g, Math.floor(P.cx) + 5, Math.floor(P.cy) + 6, 4); ids.push(S.addUnit(g, 0, 's', f[0] + 0.5 + dx, f[1] + 0.5 + dy).id); }
    const tgt = S.nearestFree(g, Math.floor(P.cx) + 40, Math.floor(P.cy) - 25, 8); S.moveGroup(g, ids, tgt[0], tgt[1], false);
    run(g, 45);
    const left = ids.map(id => g.ent.get(id)).filter(u => Math.abs(u.x - tgt[0]) + Math.abs(u.y - tgt[1]) > 9).length;
    ok(left === 0, 'six squads that start in one tile all reach a target 40 tiles away within 45 s (' + left + ' still on the way)');
  }
  {
    const g = S.newGame({ seed: 3, size: 'large' }), P = g.tcs[0], A = S.nearestFree(g, Math.floor(P.cx) + 8, Math.floor(P.cy) - 8, 4), B = S.nearestFree(g, Math.floor(P.cx) + 30, Math.floor(P.cy) - 8, 6);
    const mk = (f, n) => { const ids = []; for (let i = 0; i < n; i++) { const q = S.nearestFree(g, f[0] + (i % 4), f[1] + ((i / 4) | 0), 6); ids.push(S.addUnit(g, 0, i % 3 === 0 ? 'a' : 's', q[0] + 0.5, q[1] + 0.5).id); } return ids; };
    const ga = mk(A, 10), gb = mk(B, 10); S.moveGroup(g, ga, B[0] + 2, B[1], false); S.moveGroup(g, gb, A[0] - 2, A[1], false);
    run(g, 40);
    const stuck = ids => ids.map(id => g.ent.get(id)).filter(u => u.dx >= 0).length;
    ok(stuck(ga) + stuck(gb) === 0, 'two groups of 10 squads that walk through each other end up at their targets (' + (stuck(ga) + stuck(gb)) + ' not yet arrived)');
  }
  // the same replay of a game gives the same result with the changed walking rules
  { const mk = () => { const g = S.newGame({ seed: 9, size: 'small' }); rich(g); g.ai.nextWave = 1e9; build(g, 'timber'); build(g, 'barracks'); build(g, 'tower'); run(g, 120); return S.hash(g); }; ok(mk() === mk(), 'deterministic'); }
}
  // replay codes (issue #38, round 8): a move beside the map used to log a negative coordinate and the code was "invalid"
  {
    const g = S.newGame({ seed: 3, size: 'small' }), P = g.tcs[0], u = S.addUnit(g, 0, 's', Math.floor(P.cx) + 4, Math.floor(P.cy) + 4); run(g, 1);
    ok(!S.act(g, { a: 'n', ids: [u.id], x: -3, y: 500 }), 'a move to a point beside the map is accepted');
    const mv = g.moves[g.moves.length - 1][1]; ok(mv.x === 0 && mv.y === g.N - 1, 'it is logged clamped to the map (' + mv.x + ',' + mv.y + ')');
    const c = S.encodeReplay(g, 'Neg'); ok(S.decodeReplay(c) !== null, 'the code of a game with such a move is readable');
    ok(S.decodeReplay('CS8.3.Neg.u.normal.small.1:n-3,5,7') !== null, 'codes recorded with a negative coordinate (rules 7 before the fix) are readable too');
    const mess = '  "' + c.slice(0, 20) + '\n' + c.slice(20) + '".  ';
    ok(S.decodeReplay(mess) !== null && S.decodeReplay('Code: ' + c) !== null, 'quotes, line breaks, spaces and a leading word are ignored');
    ok(/older or newer/.test(S.decodeReplayWhy('CS6.1.A.1.normal.normal.').err), 'a code of another rules version says so');
    ok(/cut off/.test(S.decodeReplayWhy('CS8.1.A.1.normal.normal.1:bt3,4_2:m5,1').err), 'a code cut off in the middle of a move says so');
    ok(S.decodeReplayWhy('hello').err && S.decodeReplayWhy('').err, 'nonsense gives a message');
  }
  // enemy economy (rules 8): it keeps growing past its fixed plan and upgrades more than the timber camps
  {
    const g = S.newGame({ seed: 2 }); g.ai.nextWave = 1e9; run(g, 600);
    const E = g.bl.filter(b => !b.dead && b.o === 1 && b.done), prod = E.filter(b => S.BT[b.k].prod != null).length, kinds = new Set(E.filter(b => b.lv > 1).map(b => b.k));
    ok(prod >= 13, 'the enemy owns at least 13 producers after 10 minutes (' + prod + ', rules 7: 9)');
    ok(kinds.size >= 3, 'the enemy has upgraded at least 3 kinds of building after 10 minutes (' + [...kinds].join(',') + ')');
  }
  // rules 8, smarter enemy: it repairs, judges a wave by what it would meet, picks its research track by its army
  {
    const g = S.newGame({ seed: 2 }); g.ai.nextWave = 1e9; run(g, 500);
    const t = g.bl.find(b => !b.dead && b.o === 1 && b.k === 'tower' && b.done);
    ok(!!t, 'the enemy has a finished tower after 500 s');
    if (t) { t.hp = t.mhp * 0.3; t.ht = -9999; run(g, 150); ok(t.hp === t.mhp, 'the enemy repairs a damaged tower (' + Math.round(t.hp) + '/' + t.mhp + ')'); }
    const g2 = S.newGame({ seed: 3 }); g2.ai.nextWave = 1e9; g2.ai.n = 3;
    const at = (o, k, n) => { const c = g2.tcs[o]; for (let i = 0; i < n; i++) S.addUnit(g2, o, k, c.cx + 3 + (i % 5), c.cy + 8 + Math.floor(i / 5)); };
    at(0, 's', 12); at(1, 's', 3);
    g2.tick = 10000; g2.ai.nextWave = 10000;
    ok(!S.waveReady(g2), 'wave 4 waits when its army is far weaker than your defence (' + g2.ai.ratio.toFixed(2) + ')');
    g2.tick = 10000 + 60 * S.TPS; ok(S.waveReady(g2), 'but not for ever: after a minute it goes anyway');
    at(1, 's', 30); g2.tick = 10000 - 20 * S.TPS; ok(S.waveReady(g2), 'a much stronger army leaves up to 30 s before the timer (' + g2.ai.ratio.toFixed(2) + ')');
    g2.ai.n = 1; g2.tick = 10000 - 20 * S.TPS; ok(S.waveReady(g2), 'waves 1-3 are on the timer: readiness is not judged');
  }
  // replay load: the codes of the other two games are named, with a link
  {
    const A = 'SC6.1.Ann.0.normal.', C = 'CS1.1.2n.Cy.0.l.normal.', mine = S.encodeReplay(S.newGame({ seed: 4 }), 'Ann');
    const ra = S.decodeReplayWhy(A), rc = S.decodeReplayWhy(C);
    ok(/Castle Storm/.test(ra.err) && /^https:/.test(ra.href), 'a Castle Storm code is named: ' + ra.err);
    ok(/Col Strat/.test(rc.err) && /^https:/.test(rc.href), 'a Col Strat code (also starts with CS1) is named: ' + rc.err);
    ok(/Col Strat/.test(S.decodeReplayWhy('ST2.1.2n.Cy.0.l.normal.').err), 'a Col Strat ST2 code is named');
    ok(S.apply(S.newGame({ seed: 4 }), { a: 'm', x: 1, y: 1, ids: [] }, 1) === 'slot', 'only slot 0 exists in single player');
    ok(S.decodeReplayWhy('Code: "' + mine + '".').rp, 'own code with a leading word, quotes and a full stop');
    ok(/characters pasted/.test(S.decodeReplayWhy('hello').err), 'nonsense says how much was pasted');
  }
console.log(fail ? ('\n' + fail + ' FAILED, ' + pass + ' passed') : ('\nall ' + pass + ' checks passed'));
process.exit(fail ? 1 : 0);
