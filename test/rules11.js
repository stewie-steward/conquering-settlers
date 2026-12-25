// Checks for what rules 11 changed, and that games of rules 10 go on unchanged. Run with: node test/rules11.js
const S = require('../sim.js'), frozen = require('./frozen10.json'), R = S.R11, T = S.TPS;
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const run = (g, t) => { for (let i = 0; i < t && !g.over; i++) S.tick(g); };
for (const f of frozen) {
  const r = S.newReplay(S.decodeReplay(f.code)); while (S.replayTick(r)); const g = r.g;
  ok(g.rules === 10 && g.tick === f.tick && S.hash(g) === f.hash && g.kills === f.kills, 'rules 10 game ' + f.code.slice(0, 20) + ' ends as before'); ok(S.encodeReplay(g, 'A').slice(0, 5) === 'CS10.', 'and it is still written as CS10');
}
{ const g = S.newGame({ seed: 4 }), code = S.encodeReplay(g, 'A'); ok(g.rules === 11 && S.VERSION === 'rules 11' && S.CODE === 'CS11' && code.slice(0, 5) === 'CS11.' && S.decodeReplay(code).rules === 11, 'new games use rules 11'); }
// a quiet game: no enemy buildings planned, no waves, much of everything, flat grass around your town center
const quiet = (rules, seed) => {
  const g = S.newGame({ seed: seed || 4, rules }), c = g.tcs[0]; g.ai.slots.length = 0; g.ai.nextWave = 1e9; g.rs[0].fill(5000);
  for (let y = Math.max(1, Math.floor(c.cy) - 24); y < Math.min(g.N - 1, c.cy + 24); y++) for (let x = Math.max(1, Math.floor(c.cx) - 24); x < Math.min(g.N - 1, c.cx + 24); x++) { const i = y * g.N + x; if (!g.occ[i]) { g.ter[i] = S.GRASS; g.amt[i] = 0; S.setBlk(g, i); } } g.dirty++; return g;
};
const unit = (g, o, k, x, y) => { const f = S.nearestFree(g, Math.floor(x), Math.floor(y), 9); return S.addUnit(g, o, k, f[0] + .5, f[1] + .5); }, far = (u, p) => Math.hypot(u.x - p[0], u.y - p[1]);
// --- prices and refunds go by the rules of the game ---
for (const rules of [10, 11]) {
  const g = quiet(rules), c = g.tcs[0], b = S.addBuilding(g, 0, 'archery', Math.floor(c.cx) + 6, Math.floor(c.cy), true), want = rules === 11 ? R.archer.map(v => v * 5) : [40, 40, 0, 0], a = g.rs[0].slice();
  ok(S.act(g, { a: 't', id: b.id }) === null && a.every((v, i) => v - g.rs[0][i] === want[i]), 'rules ' + rules + ': the price of an archer squad'); S.act(g, { a: 'x', id: b.id }); ok(a.every((v, i) => v === g.rs[0][i]), 'rules ' + rules + ': cancelling gives it back');
}
// --- a forester between houses plants, in rules 10 it does not ---
for (const rules of [10, 11]) {
  const g = quiet(rules), c = g.tcs[0], x = Math.floor(c.cx) + 6, y = Math.floor(c.cy) - 8, f = S.addBuilding(g, 0, 'forester', x, y, true); for (let dy = -10; dy <= 10; dy += 5) for (let dx = -10; dx <= 10; dx += 5) if (dx || dy) S.addBuilding(g, 0, 'store', x + dx, y + dy, true);
  run(g, 90 * T); ok(rules === 11 ? g.sap.length > 1 : g.sap.length === 0, 'rules ' + rules + ': a forester in a dense village ' + (rules === 11 ? 'plants' : 'does nothing') + ' (' + g.sap.length + ' saplings)');
  let near = 0; for (const s of g.sap) for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) if (g.occ[s.i + yy * g.N + xx]) near++; ok(!near, 'and it leaves a way around every house');
}
// --- can a producer still work? ---
{
  const g = quiet(11), c = g.tcs[0], x = Math.floor(c.cx) + 8, y = Math.floor(c.cy), b = S.addBuilding(g, 0, 'timber', x, y, true), i = (y + 5) * g.N + x; ok(S.workState(g, b) === 'empty', 'no tree in reach: empty');
  g.ter[i] = S.SAP; ok(S.workState(g, b) === 'soon', 'only a sapling: soon'); g.ter[i] = S.TREE; ok(S.workState(g, b) === 'ok', 'a tree: it can work');
  const m = S.addBuilding(g, 0, 'miner', x + 4, y, true); ok(S.workState(g, m) === 'empty', 'a miner without rock'); g.ter[y * g.N + x + 8] = S.ORE; ok(S.workState(g, m) === 'empty', 'ore does not help a stone miner'); m.mode = 1; ok(S.workState(g, m) === 'ok', 'an ore miner can dig it');
}
// --- what is in the way ---
{ const g = quiet(11), c = g.tcs[0], x = Math.floor(c.cx) + 8, y = Math.floor(c.cy); ok(!S.blockedBy(g, 'store', x, y).length, 'a free place'); g.ter[y * g.N + x] = S.TREE; g.ter[y * g.N + x + 1] = S.WATER; S.addBuilding(g, 0, 'forester', x, y + 1, true); ok([...new Set(S.blockedBy(g, 'store', x, y).map(q => q.why))].sort().join() === 'building,trees,water' && S.placeError(g, 0, 'store', x, y) === 'blocked', 'every reason is named'); }
// --- hold: a squad stays within two tiles while a building ten tiles away is hit; without the order it goes and helps ---
for (const on of [0, 1]) {
  const g = quiet(11), c = g.tcs[0], x = Math.floor(c.cx) - 10, y = Math.floor(c.cy), b = S.addBuilding(g, 0, 'store', x, y, true), a = unit(g, 0, 's', x + 10, y), a2 = unit(g, 0, 's', x + 11, y + 1), p = [a.x, a.y];
  if (on) ok(S.act(g, { a: 'h', ids: [a.id, a2.id], on: 1 }) === null && a.ho === 1, 'the order to hold is taken'); const foe = unit(g, 1, 's', x - 2, y); let m = 0; for (let i = 0; i < 25 * T; i++) { foe.hp = foe.mhp; a.hp = a.mhp; a2.hp = a2.mhp; b.hp = b.mhp; foe.tg = b.id; b.ht = g.tick; S.tick(g); m = Math.max(m, far(a, p)); }
  ok(on ? m <= 2 : m > 4, (on ? 'holding: ' : 'free: ') + 'it went ' + m.toFixed(1) + ' tiles away'); if (on) { S.act(g, { a: 'n', ids: [a.id], x: Math.floor(a.x) + 3, y: Math.floor(a.y) }); ok(!a.ho && a2.ho === 1, 'an order to move ends it, for this squad only'); S.act(g, { a: 'h', ids: [a2.id], on: 0 }); ok(!a2.ho, 'and it can be taken back'); }
}
// --- standing squads do not run into clearly stronger attackers ---
for (const [n, goes] of [[1, true], [6, false]]) {
  const g = quiet(11), c = g.tcs[0], x = Math.floor(c.cx) - 14, y = Math.floor(c.cy), b = S.addBuilding(g, 0, 'store', x, y, true), a = unit(g, 0, 's', x + 11, y), p = [a.x, a.y], foes = []; for (let i = 0; i < n; i++) foes.push(unit(g, 1, 's', x - 3, y - 3 + i)); let m = 0;
  for (let i = 0; i < 12 * T; i++) { for (const f of foes) { f.hp = f.mhp; f.tg = b.id; } a.hp = a.mhp; b.hp = b.mhp; b.ht = g.tick; S.tick(g); m = Math.max(m, far(a, p)); } ok(goes ? m > 3 : m <= 3, n + ' enemy squads against one: it went ' + m.toFixed(1) + ' tiles');
}
// --- automatic recruiting leaves the goods for the building you have chosen ---
{
  const g = quiet(11), c = g.tcs[0], b = S.addBuilding(g, 0, 'barracks', Math.floor(c.cx) + 6, Math.floor(c.cy), true), sq = S.squadCost('s', g).map(v => v * 5), arm = S.BT.archery.cost; g.rs[0] = sq.map((v, i) => Math.max(v, arm[i])); S.act(g, { a: 'w', k: 'archery' }); S.act(g, { a: 'z', id: b.id });
  const both = sq.some((v, i) => v && arm[i] && g.rs[0][i] < v + arm[i]); run(g, 20); ok(!both || !b.todo, 'no squad is started while it would take what the building needs'); S.act(g, { a: 'w', k: '' }); run(g, 20); ok(b.todo === 1, 'and it goes on when you build or cancel');
}
// --- the new orders are in the codes, and old codes do not know them ---
{
  const g = S.newGame({ seed: 9, size: 'small' }), c = g.tcs[0]; g.over = false; S.act(g, { a: 'w', k: 'tower' }); run(g, 200); const own = g.un.filter(u => u.o === 0 && !S.UT[u.k].civ).map(u => u.id); S.act(g, { a: 'w', k: '' }); if (own.length) S.act(g, { a: 'h', ids: own, on: 1 }); run(g, 400);
  const code = S.encodeReplay(g, 'A'), rp = S.decodeReplay(code), r = S.newReplay(rp); while (S.replayTick(r)); ok(S.hash(r.g) === S.hash(g) && r.g.tick === g.tick, 'a game with the new orders replays exactly'); ok(/:ws|:w[a-z]/.test(code), 'the chosen building is in the code');
  ok(!S.decodeReplay(code.replace('CS11', 'CS10')), 'a CS10 code with such an order is refused'); const o = S.newGame({ seed: 9, rules: 10 }); ok(S.act(o, { a: 'w', k: 'tower' }) !== null && S.act(o, { a: 'h', ids: [1], on: 1 }) !== null, 'a game of rules 10 does not take them');
}
// --- the clock's words ---
{ const g = S.newGame({ seed: 4 }); ok(S.waveState(g) === '', 'not due yet'); g.ai.n = 5; g.ai.nextWave = g.tick; ok(S.waveState(g) === 'gathering', 'due and not gone: gathering'); const E = g.tcs[1]; for (let i = 0; i < 3; i++) unit(g, 0, 's', E.cx - 12, E.cy + i); ok(S.waveState(g) === 'held', 'your army at its village: held back'); ok(S.strengthAt(g, 0, E.cx, E.cy, 22).n === 15, 'soldiers near a place are counted in figures'); }
console.log(fail ? fail + ' FAILED, ' + pass + ' passed' : 'all ' + pass + ' checks passed'); process.exit(fail ? 1 : 0);
