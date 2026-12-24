// A scripted player used by the balance runs and the browser smoke checks.
// makeBot(Sim, { mode: 'passive' | 'econ' | 'defend' | 'attack', attackAt: army size, trade: false = never trades }) -> { step(g) }  (call every second of game time)
(function (root) {
  function makeBot(S, o) {
    o = o || {}; const mode = o.mode || 'attack', attackAt = o.attackAt || 24;
    const cnt = (g, k) => g.bl.filter(b => !b.dead && b.o === 0 && b.k === k).length;
    const WANT = [['timber', 1], ['hunter', 1], ['miner', 1], ['timber', 2], ['barracks', 1], ['miner', 2], ['hunter', 2], ['tower', 1], ['timber', 3], ['store', 1], ['archery', 1], ['forester', 1], ['hunter', 3],
      ['tower', 2], ['miner', 3], ['barracks', 2], ['store', 2], ['timber', 4], ['forester', 2], ['archery', 2], ['armory', 1], ['tower', 3], ['miner', 4], ['hunter', 4], ['store', 3], ['tower', 4]];
    const ECON = ['timber', 'hunter', 'miner', 'store', 'forester'];
    let attacking = false, lastCmd = -1000;
    function tiles(g, pred) { const out = []; const tc = g.tcs[0]; for (let i = 0; i < g.N * g.N; i++) if (pred(g, i)) { const dx = (i % g.N) - tc.cx, dy = ((i / g.N) | 0) - tc.cy; out.push([i % g.N, (i / g.N) | 0, dx * dx + dy * dy]); } return out.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]); }
    function reach(g, x, y) { let best = 1e9; for (const b of g.bl) { if (b.dead || b.o !== 0 || !S.BT[b.k].store) continue; const dx = b.cx - x, dy = b.cy - y, d = Math.sqrt(dx * dx + dy * dy) - S.BT[b.k].R; if (d < best) best = d; } return best; }
    function place(g, k, near, needReach, mm) {
      let best = null, bd = 1e18; const tc = g.tcs[0], r = 24;
      for (let y = Math.max(2, Math.floor(tc.cy - r)); y < Math.min(g.N - 3, tc.cy + r); y++) for (let x = Math.max(2, Math.floor(tc.cx - r)); x < Math.min(g.N - 3, tc.cx + r); x++) {
        if (S.placeError(g, 0, k, x, y, false, mm)) continue;
        const dx = x + 1 - near[0], dy = y + 1 - near[1]; let d = dx * dx + dy * dy;
        if (needReach) { const ex = reach(g, x + 1, y + 1); if (ex > -1.5) d += (ex + 1.5) * (ex + 1.5) * 4; else if (S.walkReach(g, 0, x, y, S.BT[k].w, S.BT[k].h) > 14) d += 900; }          // a storage must be reachable on foot
        if (d < bd) { bd = d; best = [x, y]; }
      }
      return best;
    }
    function tryBuild(g, k, n) {
      const d = S.BT[k]; if (!S.canAfford(g, d.cost)) return false;
      const tc = g.tcs[0]; let near = [tc.cx, tc.cy], rch = false, mm = 0;
      if (k === 'timber') { const t = tiles(g, (gg, i) => gg.ter[i] === S.TREE); near = t[Math.min(t.length - 1, n * 3)] || near; rch = true; }
      else if (k === 'hunter') { const t = tiles(g, (gg, i) => S.isWood(gg, i)); near = t[Math.min(t.length - 1, n * 2)] || near; rch = true; }
      else if (k === 'miner') { const ore = n % 2 === 1; mm = ore ? 1 : 0; const t = tiles(g, (gg, i) => gg.ter[i] === (ore ? S.ORE : S.ROCK)); near = t[Math.min(t.length - 1, ((n / 2) | 0) * 2)] || near; rch = true; }
      else if (k === 'forester') { const t = g.bl.filter(b => !b.dead && b.o === 0 && b.k === 'timber'); if (t.length) near = [t[0].cx + 3, t[0].cy + 3]; }
      else if (k === 'store') { const ps = g.bl.filter(b => !b.dead && b.o === 0 && S.BT[b.k].prod != null && reach(g, b.cx, b.cy) > -1); const p = ps[0] || g.bl.find(b => !b.dead && b.o === 0 && S.BT[b.k].prod != null); if (p) near = [p.cx, p.cy]; }
      else { const e = g.tcs[1], vx = e.cx - tc.cx, vy = e.cy - tc.cy, l = Math.sqrt(vx * vx + vy * vy); const dd = k === 'tower' ? 8 + n * 2 : 6; near = [tc.cx + vx / l * dd + (k === 'archery' ? 3 : -3), tc.cy + vy / l * dd]; }
      const p = place(g, k, near, rch, mm); if (!p) return false;
      const e = S.act(g, mm ? { a: 'b', k, x: p[0], y: p[1], m: 1 } : { a: 'b', k, x: p[0], y: p[1] });          // a miner is placed with its mode
      return !e;
    }
    function step(g) {
      if (g.over || mode === 'passive') return;
      if (g.rules >= 9 && o.trade !== false && g.tick % 60 === 0) {          // trade like a careful player: what is short for what lies around
        const r = g.res; let lo = 0, hi = 0; for (let i = 1; i < 4; i++) { if (r[i] < r[lo]) lo = i; if (r[i] > r[hi]) hi = i; }
        const n = r[hi] > 450 ? Math.ceil((r[hi] - 400) / S.TRADE.give) : 0, m = r[lo] < 50 && r[hi] > 170 ? Math.min(Math.floor((r[hi] - 110) / S.TRADE.give), Math.ceil((90 - r[lo]) / S.TRADE.get)) : 0;
        if (lo !== hi && Math.max(n, m) > 0) S.act(g, { a: 'k', f: hi, t: lo, n: Math.min(99, Math.max(n, m)) });
      }
      // keep the stock bounded in what we wait for: build the first missing item of the plan we can afford
      const have = {}; for (const k in S.BT) have[k] = cnt(g, k);
      for (const [k, n] of WANT) {
        if (mode === 'econ' && !ECON.includes(k)) continue;
        if (have[k] >= n) continue;
        if ((k === 'tower') && mode !== 'defend' && mode !== 'attack') continue;
        if (tryBuild(g, k, have[k])) have[k]++;
        break;      // wait for resources rather than skip ahead
      }
      if (o.trade !== undefined && g.tick % 300 === 0 && have.store >= 1) {          // one good runs dry while others lie around: another producer for it
        const r = g.res; let lo = 0; for (let i = 1; i < 4; i++) if (r[i] < r[lo]) lo = i; const k = ['timber', 'hunter', 'miner', 'miner'][lo];
        if (r[lo] < 50 && Math.max(...r) > 150 && have[k] < 9 && tryBuild(g, k, lo === 2 ? have[k] - have[k] % 2 : lo === 3 ? have[k] | 1 : have[k])) have[k]++;
      }
      if (o.trade !== undefined && WANT.every(([k, n]) => have[k] >= n)) for (const k of ['barracks', 'archery']) if (have[k] < 6 && g.res.every(v => v > 150)) { tryBuild(g, k, have[k]); break; }          // rich in everything: more places to recruit
      // upgrades and repairs, like a careful player: the least upgraded producer or recruiting building gets its next level once the plan is done
      if (g.tick % 90 === 0 && !(WANT.some(([k, n]) => have[k] < n && !(mode === 'econ' && !ECON.includes(k)) && !(k === 'tower' && mode !== 'defend' && mode !== 'attack')))) {
        const cap = Math.min(9, 1 + Math.floor(g.tick / S.TPS / 150)); let pick = null;
        for (const bb of g.bl) if (!bb.dead && bb.o === 0 && bb.done && bb.k !== 'tc' && S.BT[bb.k].up && bb.lv < cap && (mode !== 'econ' || ECON.includes(bb.k)) && (bb.k !== 'tower' || mode !== 'econ') && (!pick || bb.lv < pick.lv)) pick = bb;
        if (pick) S.act(g, { a: 'u', id: pick.id });
      }
      // research at the armory (a careful player: the lower track first, once the plan is done)
      if (g.tick % 150 === 0 && mode !== 'econ' && mode !== 'passive') { const ar = g.bl.find(b => !b.dead && b.o === 0 && b.done && b.k === 'armory'); if (ar) { const lv = g.rl[0], w = lv[0] <= lv[1] ? 0 : 1, cap = Math.min(9, Math.floor((g.tick / S.TPS - 360) / 120)); if (lv[w] < cap) S.act(g, { a: 'r', id: ar.id, w }); } }
      if (g.tick % 150 === 0) for (const bb of g.bl) if (!bb.dead && bb.o === 0 && bb.done && bb.hp < bb.mhp * 0.7) { S.act(g, { a: 'e', id: bb.id }); break; }
      // soldiers: recruit a group whenever one fits (barracks first), all go to a defensive spot, or attack when strong enough
      for (const b of g.bl) if (!b.dead && b.o === 0 && b.done && S.BT[b.k].train && b.todo === 0) S.act(g, { a: 't', id: b.id });
      const raiders = g.un.filter(u => u.o === 1 && u.raid && u.hp > 0), tc = g.tcs[0];
      let threat = null, td = 28;
      for (const u of raiders) { for (const b of g.bl) { if (b.dead || b.o !== 0) continue; const dx = u.x - b.cx, dy = u.y - b.cy, d = Math.sqrt(dx * dx + dy * dy); if (d < td) { td = d; threat = u; } } }
      if (threat) {
        if (g.tick - lastCmd >= 60) { S.act(g, { a: 'm', s: 5, x: Math.floor(threat.x), y: Math.floor(threat.y) }); lastCmd = g.tick; }
      } else if (mode === 'defend' || mode === 'attack') {
        const e = g.tcs[1], vx = e.cx - tc.cx, vy = e.cy - tc.cy, l = Math.sqrt(vx * vx + vy * vy), px = Math.floor(tc.cx + vx / l * 9), py = Math.floor(tc.cy + vy / l * 9);
        if (mode === 'attack' && (g.milN[0] >= attackAt || attacking)) {
          if (!attacking) lastCmd = -1000; attacking = true;
          if (g.tick - lastCmd >= 300 && !g.tcs[1].dead) { S.act(g, { a: 'm', s: 5, x: Math.floor(g.tcs[1].cx), y: Math.floor(g.tcs[1].y + 5) }); lastCmd = g.tick; }
          if (g.milN[0] < attackAt / 3) attacking = false;
        } else if (g.tick - lastCmd >= 600) { S.act(g, { a: 'm', s: 5, x: px, y: py }); lastCmd = g.tick; }
      }
    }
    return { step };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = makeBot; else root.makeBot = makeBot;
})(typeof self !== 'undefined' ? self : this);
