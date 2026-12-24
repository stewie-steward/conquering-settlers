// Checks for what rules 10 changed (only how the enemy plays), and that games of rules 9 go on unchanged. Run with: node test/rules10.js
const S = require('../sim.js'), frozen = require('./frozen9.json');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const run = (g, t) => { for (let i = 0; i < t && !g.over; i++) S.tick(g); };
for (const f of frozen) {
  const r = S.newReplay(S.decodeReplay(f.code)); while (S.replayTick(r)); const g = r.g;
  ok(g.rules === 9 && g.tick === f.tick && S.hash(g) === f.hash && g.kills === f.kills && S.unitsOf(g, 0).length === f.squads && g.bl.filter(b => !b.dead).length === f.buildings && f.res.every((v, i) => v === g.rs[0][i]), 'rules 9 game ' + f.code.slice(0, 20) + ' is the same as it was');
  ok(S.encodeReplay(g, 'A').slice(0, 4) === 'CS9.', 'and it is still written as CS9');
}
{
  const g = S.newGame({ seed: 4 }), code = S.encodeReplay(g, 'A'); ok(g.rules === 10 && S.VERSION === 'rules 10' && S.CODE === 'CS10' && code.slice(0, 5) === 'CS10.', 'new games use rules 10'); ok(S.decodeReplay(code).rules === 10, 'and their codes are read');
}
// --- the enemy trades at your price, only when a good is short and enough of another is there ---
const stock = (rules, difficulty, rs) => { const g = S.newGame({ seed: 4, rules, difficulty }); g.ai.slots.length = 0; g.rs[1] = rs.slice(); run(g, 31); return g.rs[1].join(); };
ok(stock(10, 'normal', [200, 10, 100, 100]) === '180,20,100,100', 'one lot at a time on Normal: 20 for 10'); ok(stock(10, 'hard', [200, 10, 100, 100]) === '120,50,100,100', 'more at once on Hard, the same price');
ok(stock(10, 'normal', [120, 10, 100, 100]) === '120,10,100,100', 'it keeps at least 110 of what it gives'); ok(stock(10, 'normal', [200, 60, 100, 100]) === '200,60,100,100', 'nothing is short, no trade'); ok(stock(9, 'normal', [200, 10, 100, 100]) === '200,10,100,100', 'not in a rules 9 game');
// --- first waves as before; a late wave stays at home while your army stands at the village ---
for (const difficulty of ['easy', 'normal', 'hard']) { const w = [9, 10].map(rules => { const g = S.newGame({ seed: 6, difficulty, rules }); while (!g.waveLog.length && g.tick < 30 * 600) S.tick(g); return g.waveLog[0]; }); ok(w[0].tick === w[1].tick && w[0].size === w[1].size, difficulty + ': first wave at the same time and of the same size (' + w[1].size + ')'); }
for (const [n, want] of [[1, 2], [2, 3], [6, 5], [12, 5]]) { const g = S.newGame({ seed: 5 }); g.rs[1] = [9999, 9999, 9999, 9999]; g.ai.nextWave = 1e9; g.ai.n = n; run(g, 30 * 400); const d = g.un.filter(u => u.o === 1 && u.df && u.hp > 0).length; ok(d === want, 'after wave ' + n + ' at most ' + want + ' squads stay as defenders: ' + d); }
for (const rules of [9, 10]) {
  const g = S.newGame({ seed: 4, rules }), E = g.tcs[1]; g.ai.slots.length = 0; g.ai.n = 5; g.ai.nextWave = 60; const at = (o, k, dx, dy) => { const f = S.nearestFree(g, Math.floor(E.cx + dx), Math.floor(E.cy + dy), 8); return S.addUnit(g, o, k, f[0] + .5, f[1] + .5); };
  for (let i = 0; i < 6; i++) at(1, 's', 3, 6); const mine = [at(0, 's', -20, -4), at(0, 's', -20, 0)]; for (let i = 0; i < 2100; i++) { for (const u of mine) u.hp = u.mhp; S.tick(g); }
  if (rules === 9) ok(g.waveLog.length > 0, 'rules 9: the wave leaves although it is attacked at home'); else { ok(!g.waveLog.length, 'rules 10: the army stays at home while it is attacked'); for (const u of mine) u.hp = 0; run(g, 120); ok(g.waveLog.length === 1, 'and leaves afterwards'); }
}
console.log(fail ? fail + ' FAILED, ' + pass + ' passed' : 'all ' + pass + ' checks passed'); process.exit(fail ? 1 : 0);
