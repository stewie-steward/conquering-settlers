// Rule checks, run with: node test/rules.js
const S = require('../sim.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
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
  let bad = 0, noRes = 0, t0 = Date.now(), big = 0;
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
  }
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
  S.act(g, { a: 'o', id: m.id }); ok(m.mode === 1 && m.ot === 3, 'miner switches to ore'); ok(S.resNear(g, m) > 0, 'there is ore within reach of this miner'); const o0 = g.res[3]; run(g, 200);
  ok(g.res[3] > o0, 'miner brings ore (' + o0 + ' -> ' + g.res[3] + ')');
}
// --- military: recruiting a group, slots, rally point, repair, upgrades ---
{
  const g = S.newGame({ seed: 11 }); rich(g); g.ai.nextWave = 1e9;
  const b = build(g, 'barracks'); done(g, b);
  const r0 = g.res.slice(); run(g, 5);
  ok(g.milN[0] === 0 && b.todo === 0 && g.res[1] === r0[1], 'nothing is recruited on its own');
  ok(!S.act(g, { a: 't', id: b.id }), 'recruit a group');
  ok(r0[1] - g.res[1] === 50 && r0[3] - g.res[3] === 30, 'a group of 5 swordsmen is paid at once: 50 food, 30 ore (' + (r0[1] - g.res[1]) + ', ' + (r0[3] - g.res[3]) + ')');
  ok(S.act(g, { a: 't', id: b.id }) === 'busy', 'only one group at a time per building');
  run(g, 10); ok(g.milN[0] === 1, 'a swordsman every 9 s (' + g.milN[0] + ' after 10 s)');
  run(g, 40);
  ok(g.milN[0] === 5 && b.todo === 0, 'the whole group is trained after about 45 s (' + g.milN[0] + ')');
  const sol = g.un.filter(u => u.o === 0 && u.k === 's');
  ok(g.slots[0].length === 5 && sol.every(u => u.sl === 1), 'the new group takes the first empty slot');
  ok(!S.act(g, { a: 't', id: b.id }), 'recruit a second group'); run(g, 50);
  ok(g.slots[1].length === 5 && g.slots[0].length === 5, 'the second group takes slot 2');
  ok(S.slotIds(g, 4).length === 10, 'slot 5 is all soldiers (' + S.slotIds(g, 4).length + ')');
  // rally point
  ok(!S.act(g, { a: 'y', id: b.id, x: Math.floor(b.cx + 7), y: Math.floor(b.cy - 6) }) && S.rallyOf(g, b)[0] === Math.floor(b.cx + 7), 'rally point can be set');
  S.act(g, { a: 't', id: b.id }); run(g, 20); const fresh = g.un.filter(u => u.o === 0 && u.k === 's' && u.sl === 3);
  ok(fresh.length >= 1 && fresh.every(u => Math.abs(u.dx - (b.cx + 7)) < 6 || Math.abs(u.x - (b.cx + 7)) < 6), 'new soldiers walk to the rally point');
  run(g, 40);
  // move a slot
  const tc = g.tcs[0], tx = Math.floor(tc.cx + 10), ty = Math.floor(tc.cy - 6); ok(!S.act(g, { a: 'm', s: 0, x: tx, y: ty }), 'move accepted');
  run(g, 25);
  let arrived = 0; for (const id of g.slots[0]) { const u = g.ent.get(id); if (u && Math.abs(u.x - tx) < 3 && Math.abs(u.y - ty) < 3) arrived++; } ok(arrived >= 4, 'the group walks to the target (' + arrived + ' of ' + g.slots[0].length + ')');
  ok(S.act(g, { a: 'm', s: 3, x: 1, y: 1 }) !== null, 'moving an empty slot is refused');
  ok(!S.act(g, { a: 'm', s: 4, x: tx, y: ty - 2 }), 'slot 5 commands everybody');
  // slots: add and remove single soldiers
  const u1 = g.ent.get(g.slots[1][0]); ok(!S.act(g, { a: 'g', s: 0, id: u1.id }) && u1.sl === 1 && g.slots[0].length === 6 && g.slots[1].length === 4, 'a soldier tapped into another slot moves there');
  ok(!S.act(g, { a: 'g', s: 0, id: u1.id }) && u1.sl === 0 && g.slots[0].length === 5, 'tapped again it leaves the slot');
  ok(S.act(g, { a: 'g', s: 0, id: g.tcs[0].crew[0] }) !== null, 'carriers cannot be put into a slot');
  ok(!S.act(g, { a: 'c', s: 1 }) && g.slots[1].length === 0 && S.slotIds(g, 4).length === 15, 'a slot can be emptied without killing the soldiers');
  u1.hp = 0; run(g, 1); ok(!g.slots.some(a => a.includes(u1.id)), 'dead soldiers leave their slot');
  // cancel recruiting: the rest is paid back
  const g1 = S.newGame({ seed: 11 }); rich(g1); const bq = build(g1, 'barracks'); done(g1, bq); S.act(g1, { a: 't', id: bq.id }); run(g1, 12); const rr = g1.res.slice(); ok(!S.act(g1, { a: 'x', id: bq.id }) && bq.todo === 0, 'recruiting can be cancelled');
  ok(g1.res[1] === rr[1] + 10 * (5 - 1) && g1.res[3] === rr[3] + 6 * (5 - 1), 'the units not yet trained are paid back (' + (g1.res[1] - rr[1]) + ' food)');
  // demolishing while recruiting never gains
  const g2 = S.newGame({ seed: 12 }); rich(g2); const pre = g2.res.slice(); const b2 = build(g2, 'barracks'); done(g2, b2); S.act(g2, { a: 't', id: b2.id }); S.act(g2, { a: 'd', id: b2.id });
  ok(g2.res[1] <= pre[1] && g2.res[3] <= pre[3] && g2.res[0] <= pre[0] && g2.res[2] <= pre[2], 'demolishing a recruiting barracks never gains anything');
  // army cap
  const g3 = S.newGame({ seed: 12 }); rich(g3); const bb = build(g3, 'barracks'); const aa = build(g3, 'archery'); done(g3, bb); done(g3, aa);
  for (let i = 0; i < 57; i++) S.addUnit(g3, 0, 's', g3.tcs[0].cx, g3.tcs[0].cy + 4); g3.ai.nextWave = 1e9; run(g3, 1);
  ok(S.act(g3, { a: 't', id: bb.id }) === 'cap', 'the army cap stops recruiting (' + g3.milN[0] + ')');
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
  ok(Math.abs(size1 / 6 - 210) < 45, 'first normal wave at about 3:30 (' + Math.round(size1 / 6) + ' s)');
  console.log('  (ai check took ' + (Date.now() - t0) + ' ms)');
  // the AI plays by the rules: no cheating on placement
  const g = S.newGame({ seed: 4 }); g.tcs[0].hp = g.tcs[0].mhp = 1e9; run(g, 400);
  let bad2 = 0; for (const b of g.bl) { if (b.dead || b.o !== 1) continue; for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (g.occ[y * g.N + x] !== b.id) bad2++; }
  ok(bad2 === 0, 'AI buildings occupy their tiles');
  // AI buildings that are destroyed are rebuilt
  const t = g.bl.find(b => !b.dead && b.o === 1 && b.k === 'barracks'); S.act(g, { a: 'b', k: 'tower', x: 1, y: 1 });
  if (t) { t.hp = 1; for (let i = 0; i < 3; i++) { const r = S.addUnit(g, 0, 's', t.cx + i * 0.3, t.y + t.h + 1); r.raid = 1; r.tg = t.id; } run(g, 10); ok(t.dead, 'AI barracks can be destroyed'); const n0 = g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'barracks').length; run(g, 120); ok(g.bl.filter(b => !b.dead && b.o === 1 && b.k === 'barracks').length > n0, 'the AI rebuilds a lost barracks'); }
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
      S.act(g, { a: 'm', s: (rng() * 5) | 0, x: (rng() * g.N) | 0, y: (rng() * g.N) | 0 });
      const sol = g.un.filter(u => u.o === 0 && !S.UT[u.k].civ); if (sol.length) S.act(g, { a: 'g', s: (rng() * 4) | 0, id: sol[(rng() * sol.length) | 0].id });
      if (rng() < 0.1) S.act(g, { a: 'c', s: (rng() * 4) | 0 });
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
    if (i % 60 === 0) { const ks = S.BORDER, k = ks[(rng2() * ks.length) | 0], p = spot(live, k); if (p) S.act(live, { a: 'b', k, x: p[0], y: p[1] }); const q = live.bl.find(b => b.o === 0 && !b.dead && S.BT[b.k].train); if (q) S.act(live, { a: 't', id: q.id }); S.act(live, { a: 'm', s: 4, x: (rng2() * live.N) | 0, y: (rng2() * live.N) | 0 }); const w = live.bl.find(b => b.o === 0 && !b.dead && b.k !== 'tc'); if (w && rng2() < 0.5) S.act(live, { a: 'u', id: w.id }); }
    S.tick(live);
  }
  const c2 = S.encodeReplay(live, 'Bot'), rp2 = S.decodeReplay(c2), rr = S.newReplay(rp2); while (S.replayTick(rr));
  ok(rp2 && S.hash(rr.g) === S.hash(live) && rr.g.tick === live.tick, 'replay reproduces the game exactly (hash)');
  ok(live.moves.length > 2, 'the test game had moves (' + live.moves.length + ')');
  ok(S.decodeReplay('CS2.zz.bad.1.normal.normal.') !== null, 'decode runs');
  ok(S.decodeReplay('XX9.1.A.1.normal.normal.') === null && S.decodeReplay('CS2.1.A.1.silly.normal.') === null && S.decodeReplay('CS2.1.A.1.normal.normal.1:zz') === null && S.decodeReplay('CS1.1.A.1.normal.normal.') === null, 'bad codes and codes of the old rules are refused');
}
console.log(fail ? ('\n' + fail + ' FAILED, ' + pass + ' passed') : ('\nall ' + pass + ' checks passed'));
process.exit(fail ? 1 : 0);
