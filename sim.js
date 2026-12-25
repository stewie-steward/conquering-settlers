// Conquering Settlers rules. No DOM: runs in node (tests, bots) and in the browser.
// Deterministic: seeded RNG, fixed tick DT, player actions only through Sim.act (logged with their tick).
// No Math.pow / hypot / sin / cos in here (not bit-exact across engines); sqrt, floor and basic arithmetic only.
(function (root) {
  'use strict';
  const TPS = 30, DT = 1 / TPS;
  const RULES = 11, VERSION = 'rules ' + RULES, CODE = 'CS' + RULES;     // new games use RULES; replay codes start with CODE
  // A game keeps the rules it was started with (g.rules): games and replay codes of rules 8 go on exactly as before. Everything rules 9 added asks g.rules >= 9:
  // trading at the town center (both sides), squads that stand still help an attacked building (both sides), and the size of a wave is known 90 s ahead.
  // Rules 10 changed only how the enemy plays (AI10): it trades steadily for what it is short of, keeps more squads at home and sends no wave while your army stands at its village. On Hard it also builds more.
  // Rules 11: a woodcutter brings more timber per trip, saplings grow faster, archers cost less timber and more food, squads can be told to hold their place, standing squads do not run into clearly stronger attackers,
  // and automatic recruiting leaves the goods for the building you have chosen. Its numbers are all in R11.
  const KNOWN = [8, 9, 10, 11], knows = r => KNOWN.includes(r);
  const TRADE = { give: 20, get: 10 };    // one lot: 20 of one good for 10 of another, the same for both sides
  const GUARD_R = 14, GUARD_SEE = 10;      // squads that stand still within GUARD_R tiles of an attacked building walk to the attackers within GUARD_SEE tiles of it
  // trip: timber per trip of a woodcutter (3 before), chop: ticks of felling (90 before), sap: ticks until a sapling is a tree (1500 = 50 s before), archer: price of one archer (8 timber and 8 food before), gap: tiles a forester keeps free around buildings when there is no other ground (2 before, so a forester between houses planted nothing), hold: tiles a squad that holds may step away from its place,
  // odds: standing squads stay where they are when the attackers of a building are more than this many times as strong as the helpers and the towers there,
  // wood, hunt: timber camps and hunters of the enemy on Hard: this many at first, one more every so many seconds, at most ([3, 120, 8] and [2, 90, 9] before; its woods come back now, so it needs fewer)
  const R11 = { trip: 4, chop: 105, sap: 1050, archer: [6, 10, 0, 0], gap: 1, hold: 1.5, odds: 1.3, wood: [2, 120, 5], hunt: [2, 180, 5] };
  const SIZES = { small: 72, normal: 96, large: 128 };
  const DIFFICULTY = { easy: 0.75, normal: 1, hard: 1.3 };
  const TM = 0, FD = 1, ST = 2, OR = 3;                 // resource indices: timber, food, stone, ore
  const RNAME = ['Timber', 'Food', 'Stone', 'Ore'];
  const GSIZE = 5;                         // a squad is one unit with GSIZE figures (drawn as GSIZE soldiers, one hit point pool)
  // terrain codes
  const GRASS = 0, WATER = 1, ROCK = 2, ORE = 3, TREE = 4, SAP = 5;
  const TREE_WOOD = 8, ROCK_STONE = 60, ORE_AMT = 40, SAP_TICKS = 1500, WOOD_MIN = 6, MAXLV = 9;
  const TC_HP = 2500, ROCK_SHORE = 0.42;
  const TOWER_W = 1, TOWER_H = 2;         // a tall tower: one tile wide, two tall (it was 2 x 2); everything else about it is unchanged

  // ---- buildings ----
  // cost = [timber, food, stone, ore]; ct = construction ticks; job: what the crew worker does; rad = work radius; R = carrier radius of a storage
  const BT = {
    tc:       { name: 'Town center', code: 'TC', w: 3, h: 3, hp: TC_HP, cost: [0, 0, 0, 0], rp: [200, 0, 150, 0], up: [20, 0, 20, 0], ct: 0, store: 1, R: 12, crew: 2, shoot: [8, 19, 36],     // range 8 (it was 6.5): archers (range 5.5) must not be able to stand outside it; 19 damage: alone it beats two swordsman squads and keeps about 10% of its HP
                info: 'All goods are kept here. Two carriers collect from producers within 12 tiles. Shoots enemies within 8 tiles (19 damage). Each upgrade: more damage and faster carriers, and an extra carrier every 2 levels. Lose it and the game is lost.' },
    timber:   { name: 'Timber camp', code: 'T', w: 2, h: 2, hp: 300, cost: [25, 0, 0, 0], up: [10, 0, 5, 0], ct: 240, job: 'wood', prod: TM, rad: 9, cap: 8, crew: 1,
                info: 'A woodcutter fells trees within 9 tiles (4 timber per trip). Needs trees nearby.' },
    forester: { name: 'Forester', code: 'Fo', w: 2, h: 2, hp: 250, cost: [30, 0, 0, 0], up: [10, 0, 5, 0], ct: 270, job: 'plant', rad: 6, crew: 1,
                info: 'Plants saplings within 6 tiles. A tree is grown after 35 s, so woods keep coming back.' },
    hunter:   { name: 'Hunter', code: 'H', w: 2, h: 2, hp: 250, cost: [25, 0, 0, 0], up: [10, 0, 5, 0], ct: 240, job: 'hunt', prod: FD, rad: 9, cap: 8, crew: 1,
                info: 'Hunts in a wood (6 or more trees close together) within 9 tiles: 4 food per trip. The wood is not used up, but fell it below 6 trees and the hunting stops.' },
    miner:    { name: 'Miner', code: 'M', w: 2, h: 2, hp: 300, cost: [30, 0, 10, 0], up: [10, 0, 8, 0], ct: 300, job: 'mine', prod: ST, rad: 7, cap: 8, crew: 1,
                info: 'Mines stone or ore (tap to switch) within 7 tiles, and walks straight through mountains. Needs rock nearby.' },
    store:    { name: 'Storage house', code: 'S', w: 2, h: 2, hp: 400, cost: [30, 0, 15, 0], up: [15, 0, 10, 0], ct: 300, store: 1, R: 10, crew: 2,
                info: 'Two carriers fetch the goods of producers within 10 tiles and bring them in. Goods only count once delivered.' },
    barracks: { name: 'Barracks', code: 'B', w: 3, h: 3, hp: 600, cost: [50, 0, 30, 0], up: [30, 0, 20, 0], ct: 450, train: 's',
                info: 'Recruits one squad of 5 swordsmen at a time (10 food and 6 ore per swordsman, 37 s for the squad).' },
    archery:  { name: 'Archery', code: 'A', w: 3, h: 3, hp: 500, cost: [50, 0, 20, 0], up: [30, 0, 15, 0], ct: 450, train: 'a',
                info: 'Recruits one squad of 5 archers at a time (6 timber and 10 food per archer, 42 s for the squad).' },
    armory:   { name: 'Armory', code: 'Ar', w: 3, h: 3, hp: 500, cost: [50, 0, 30, 15], ct: 450, research: 1,
                info: 'Research for your swordsmen and archers, up to level 9 each: +10% damage and 6% less damage taken per level. Stays with you once researched.' },
    tower:    { name: 'Tower', code: 'Tw', w: TOWER_W, h: TOWER_H, hp: 450, cost: [20, 0, 40, 0], up: [15, 0, 25, 0], ct: 360, shoot: [7.5, 24, 36],     // 24 damage: alone it beats one swordsman squad and keeps about 10% of its HP (knight squads, which only come in strong waves, still win)
                info: 'Shoots enemies within 7.5 tiles (24 damage). Can be built over trees (they are cleared).' },
  };
  const crewN = b => BT[b.k].crew + (b.k === 'tc' ? (b.lv - 1) >> 1 : 0);          // the town center gets one more carrier every 2 upgrade levels
  const BORDER = ['tower', 'timber', 'miner', 'hunter', 'forester', 'store', 'barracks', 'archery', 'armory'];
  const RESEARCH = [{ name: 'Swordsmen', base: [0, 0, 10, 8] }, { name: 'Archers', base: [12, 0, 6, 6] }];     // tracks: 0 swordsmen (and knights), 1 archers; cost of level L = base * L * (L + 9) / 10
  const RS_DMG = 0.10, RS_ARM = 0.06;
  // ---- units ----
  const UT = {
    s: { name: 'Swordsman squad', fig: 5, hp: 70, dmg: 8, cd: 27, rng: 1.5, sp: 2.3, aggro: 5, cost: [0, 10, 0, 6], train: 225, pts: 10 },
    a: { name: 'Archer squad', fig: 5, hp: 40, dmg: 6, cd: 33, rng: 5.5, sp: 2.3, aggro: 6.5, cost: [8, 8, 0, 0], train: 250, pts: 10 },
    k: { name: 'Knight squad', fig: 5, hp: 150, dmg: 14, cd: 33, rng: 1.5, sp: 2.0, aggro: 5, cost: [0, 14, 0, 12], train: 350, pts: 24 },
    w: { name: 'Worker', hp: 25, sp: 2.2, civ: 1 },
    c: { name: 'Carrier', hp: 25, sp: 2.2, civ: 1 },
  };
  const GATHER = { wood: { yield: 3, ticks: 90 }, hunt: { yield: 4, ticks: 120 }, stone: { yield: 3, ticks: 150 }, ore: { yield: 2, ticks: 150 }, plant: { yield: 0, ticks: 45 } };
  const START_RES = [100, 40, 40, 12];
  const SCORE = { perKill: 5, perBuilding: 25, perSecond: 1, win: 1500, winTime: 2400 };

  // ---- rng and noise (integer hashing, no trig) ----
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
    const top = a + (b - a) * u, bot = c + (d - c) * u;
    return top + (bot - top) * v;
  }
  function fbm(x, y, s, sc) { return vnoise(x / sc, y / sc, s) * 0.62 + vnoise(x / (sc * 0.47), y / (sc * 0.47), s + 17) * 0.38; }

  // ---- map ----
  // blk: tiles ordinary units cannot enter (water, rock, ore, buildings). Trees can be walked through. blkM: the same for miners, who also walk through mountains.
  function setBlk(g, i) {
    const t = g.ter[i], o = g.occ[i];
    const v = (t === WATER || t === ROCK || t === ORE || o) ? 1 : 0;
    if (g.blk[i] !== v) g.bv++;                 // walkability changed: cached carrier distances are stale
    g.blk[i] = v;
    g.blkM[i] = (t === WATER || o) ? 1 : 0;
  }
  // a wood is a group of at least WOOD_MIN trees that touch each other; g.wood[i] = size of the wood the tree on tile i belongs to (0 elsewhere)
  function woodMap(g) {
    if (g.wkey === g.dirty && g.wood) return g.wood;
    const N = g.N, n2 = N * N, w = g.wood || (g.wood = new Int16Array(n2)), st = g.wst || (g.wst = new Int32Array(n2)), mark = g.wmk || (g.wmk = new Int32Array(n2));
    w.fill(0); mark.fill(0);
    for (let s = 0; s < n2; s++) {
      if (g.ter[s] !== TREE || mark[s]) continue;
      let sp = 0, n = 0; st[sp++] = s; mark[s] = 1;
      const members = [];
      while (sp > 0) {
        const c = st[--sp]; members.push(c); n++;
        const x = c % N, y = (c / N) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
          const ni = yy * N + xx; if (g.ter[ni] === TREE && !mark[ni]) { mark[ni] = 1; st[sp++] = ni; }
        }
      }
      for (const m of members) w[m] = n;
    }
    g.wkey = g.dirty; return w;
  }
  const isWood = (g, i) => woodMap(g)[i] >= WOOD_MIN;
  function nearWater(g, x, y, r) {
    const N = g.N;
    for (let yy = Math.max(0, y - r); yy <= Math.min(N - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(N - 1, x + r); xx++) if (g.ter[yy * N + xx] === WATER) return true;
    return false;
  }
  const sapTicks = g => g.rules >= 11 ? R11.sap : SAP_TICKS;
  function genTerrain(g, P, E) {
    const N = g.N, rng = g.rng, ter = g.ter, amt = g.amt;
    ter.fill(0); amt.fill(0);
    const s1 = (rng() * 1e9) | 0, s2 = (rng() * 1e9) | 0, s3 = (rng() * 1e9) | 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const w = fbm(x, y, s1, 11);
      let t = GRASS;
      // keep a rim of water-free land at the edges
      if (w < 0.30 && x > 1 && y > 1 && x < N - 2 && y < N - 2) t = WATER;
      else {
        const m = fbm(x, y, s2, 9);
        // mountains keep away from lakes: rock only where the water noise is well above the shore, except in a few rare 8x8 blocks
        const rockOk = w > ROCK_SHORE || hash2(x >> 3, y >> 3, s2 + 9) < 0.03;
        if (m > 0.64 && rockOk) { t = ROCK; amt[i] = ROCK_STONE; if (m > 0.75 && hash2(x, y, s2 + 5) < 0.4) { t = ORE; amt[i] = ORE_AMT; } }
        else if (fbm(x, y, s3, 8) > 0.52 && hash2(x, y, s3 + 3) < 0.72) { t = TREE; amt[i] = TREE_WOOD; }
      }
      ter[i] = t;
    }
    // rock never touches a lake (a gap of 2 tiles at least), except in a few rare blocks
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x; if (ter[i] !== ROCK && ter[i] !== ORE) continue;
      if (hash2(x >> 3, y >> 3, s2 + 9) < 0.03) continue;
      if (nearWater(g, x, y, 2)) { ter[i] = GRASS; amt[i] = 0; }
    }
    // clear both start zones (and push water back a bit further)
    for (const b of g.base) {
      for (let y = b.y - 13; y <= b.y + 13; y++) for (let x = b.x - 13; x <= b.x + 13; x++) {
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const d2 = (x - b.x) * (x - b.x) + (y - b.y) * (y - b.y), i = y * N + x;
        if (d2 <= 49) { ter[i] = GRASS; amt[i] = 0; } else if (d2 <= 169 && ter[i] === WATER) { ter[i] = GRASS; amt[i] = 0; }
        else if (d2 <= 100 && ter[i] !== GRASS) { ter[i] = GRASS; amt[i] = 0; }
      }
    }
    // starter clusters around each base: two woods and a rock with ore, in different directions
    const dirs = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
    for (const b of g.base) {
      const ord = dirs.slice(); for (let i = ord.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = ord[i]; ord[i] = ord[j]; ord[j] = t; }
      const lo = 6, hi = N - 7;
      const okDir = d => { const x = Math.round(b.x + d[0] * 7), y = Math.round(b.y + d[1] * 7); return x >= lo && x <= hi && y >= lo && y <= hi; };
      const vd = ord.filter(okDir), dl = vd.length ? vd : ord;
      const pick = k => dl[k % dl.length];
      const at = (d, r) => { for (; r > 7; r--) { const x = Math.round(b.x + d[0] * r), y = Math.round(b.y + d[1] * r); if (x >= lo && x <= hi && y >= lo && y <= hi) break; } return [Math.max(lo, Math.min(hi, Math.round(b.x + d[0] * r))), Math.max(lo, Math.min(hi, Math.round(b.y + d[1] * r)))]; };
      const blob = (c, r, code, a, dens) => {
        for (let y = c[1] - r; y <= c[1] + r; y++) for (let x = c[0] - r; x <= c[0] + r; x++) {
          if (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) continue;
          const i = y * N + x;
          if ((x - b.x) * (x - b.x) + (y - b.y) * (y - b.y) < 36) continue;
          if (code !== TREE && nearWater(g, x, y, 3)) continue;
          if ((x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]) <= r * r + 1 && rng() < dens && ter[i] === GRASS) { ter[i] = code; amt[i] = a; }
        }
      };
      blob(at(pick(0), 10), 4, TREE, TREE_WOOD, 0.85);
      blob(at(pick(1), 9), 3, TREE, TREE_WOOD, 0.85);
      const rc = at(pick(2), 12);
      blob(rc, 3, ROCK, ROCK_STONE, 0.9);
      blob(rc, 1, ORE, ORE_AMT, 0.85);
      // make sure a few ore tiles exist
      for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [-1, 0]]) { const x = rc[0] + ox, y = rc[1] + oy; if (x >= 2 && y >= 2 && x < N - 2 && y < N - 2) { ter[y * N + x] = ORE; amt[y * N + x] = ORE_AMT; } }
    }
    g.blk.fill(0); g.blkM.fill(0); for (let i = 0; i < N * N; i++) setBlk(g, i);
  }
  function genMap(g) {
    const N = g.N, rng = g.rng;
    const jx = () => ((rng() * 5) | 0) - 2;
    const P = { x: Math.round(N * 0.17) + jx(), y: Math.round(N * 0.83) + jx() };
    const E = { x: Math.round(N * 0.83) + jx(), y: Math.round(N * 0.17) + jx() };
    g.base = [P, E];
    // trees can be walked through, so the bases are almost always connected; if rivers and mountains cut them off, the terrain is rolled again
    let ok = false;
    for (let attempt = 0; attempt < 12 && !ok; attempt++) { genTerrain(g, P, E); ok = connected(g, P, E); }
    if (!ok) carve(g, { x: P.x + 4, y: P.y - 4 }, { x: E.x - 4, y: E.y + 4 });
    g.dirty++;
  }
  function connected(g, a, b) {
    const N = g.N, seen = new Uint8Array(N * N), q = new Int32Array(N * N); let h = 0, t = 0;
    const s = (a.y + 2) * N + a.x, goal = (b.y + 2) * N + b.x;
    q[t++] = s; seen[s] = 1;
    while (h < t) {
      const n = q[h++]; if (n === goal) return true;
      const x = n % N, y = (n / N) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx; if (seen[ni] || g.blk[ni]) continue;
        seen[ni] = 1; q[t++] = ni;
      }
    }
    return false;
  }
  function carve(g, a, b) {            // last resort: an L-shaped corridor, 3 wide, through anything
    const N = g.N;
    const cl = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const i = yy * N + xx; g.ter[i] = GRASS; g.amt[i] = 0; setBlk(g, i); } };
    let x = a.x, y = a.y;
    while (x !== b.x) { x += x < b.x ? 1 : -1; cl(x, y); }
    while (y !== b.y) { y += y < b.y ? 1 : -1; cl(x, y); }
  }

  // ---- placement ----
  function rectDist(b, x, y) {
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    return Math.sqrt(dx * dx + dy * dy);
  }
  function countNear(g, cx, cy, rad, pred) {
    const N = g.N, r = Math.ceil(rad); let c = 0;
    for (let y = Math.max(0, (cy | 0) - r); y <= Math.min(N - 1, (cy | 0) + r); y++) for (let x = Math.max(0, (cx | 0) - r); x <= Math.min(N - 1, (cx | 0) + r); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy; if (dx * dx + dy * dy > rad * rad) continue;
      if (pred(g, y * N + x)) c++;
    }
    return c;
  }
  // how many tiles of what a producer works on are within its reach (mode: miner 0 stone / 1 ore)
  function resNear(g, b) {
    const d = BT[b.k]; if (!d.rad) return 0;
    if (d.job === 'wood') return countNear(g, b.cx, b.cy, d.rad, isTree); if (d.job === 'hunt') return countNear(g, b.cx, b.cy, d.rad, isWood);
    if (d.job === 'mine') return countNear(g, b.cx, b.cy, d.rad, (gg, i) => gg.ter[i] === (b.mode ? ORE : ROCK)); return 1;
  }
  const isTree = (g, i) => g.ter[i] === TREE, isRock = (g, i) => g.ter[i] === ROCK || g.ter[i] === ORE;
  // returns null if the building may be placed, otherwise a reason
  function placeError(g, o, k, x, y, ai, mm) {
    const d = BT[k], N = g.N; if (!d || k === 'tc') return 'type';
    if (x < 1 || y < 1 || x + d.w > N - 1 || y + d.h > N - 1) return 'edge';
    for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) { const i = yy * N + xx; const t = g.ter[i]; if (g.occ[i] || (t !== GRASS && !(k === 'tower' && (t === TREE || t === SAP)))) return 'blocked'; }
    const cx = x + d.w / 2, cy = y + d.h / 2;
    if (ai) {      // the AI keeps a 1 tile gap between its buildings so the village stays walkable
      for (let yy = y - 1; yy <= y + d.h; yy++) for (let xx = x - 1; xx <= x + d.w; xx++) if (xx >= 0 && yy >= 0 && xx < N && yy < N && g.occ[yy * N + xx]) return 'blocked';
    }
    let near = false;
    for (const b of g.bl) {
      if (b.dead) continue;
      const dd = rectDist(b, cx, cy);
      if (b.o === o) { if (dd <= (ai && k === 'tower' ? 26 : 17)) near = true; } else if (dd < 14) return 'enemy';
    }
    if (!near) return 'far';
    if (k === 'timber' && countNear(g, cx, cy, d.rad, isTree) < 2) return 'nores';
    if (k === 'hunter' && countNear(g, cx, cy, d.rad, isWood) < 1) return 'nores';
    if (k === 'miner' && countNear(g, cx, cy, d.rad, mm ? (gg, i) => gg.ter[i] === ORE : (gg, i) => gg.ter[i] === ROCK) < 2) return 'nores';
    return null;
  }

  // what is in the way on the plot of a building (nothing here changes the game): [{ x, y, why }], why = building, water, mountain, trees or saplings
  function blockedBy(g, k, x, y) {
    const d = BT[k], N = g.N, out = [];
    for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) {
      if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const i = yy * N + xx, t = g.ter[i];
      const why = g.occ[i] ? 'building' : t === WATER ? 'water' : t === ROCK || t === ORE ? 'mountain' : k === 'tower' ? '' : t === TREE ? 'trees' : t === SAP ? 'saplings' : ''; if (why) out.push({ x: xx, y: yy, why });
    }
    return out;
  }
  // can a producer still work? 'ok', 'soon' (only saplings in reach) or 'empty' (for a forester: no free ground to plant on). Places its worker cannot walk to do not count
  function workState(g, b) {
    const d = BT[b.k]; if (d.job === 'plant' && g.rules >= 11) return b.sp > 0 || plantSpot(g, b) >= 0 ? 'ok' : 'empty'; if (d.prod == null) return 'ok'; const can = (gg, i) => gg.noreach[i] <= gg.tick;
    if (d.job === 'mine') return countNear(g, b.cx, b.cy, d.rad, (gg, i) => gg.ter[i] === (b.mode ? ORE : ROCK) && can(gg, i)) ? 'ok' : 'empty';
    if (countNear(g, b.cx, b.cy, d.rad, d.job === 'hunt' ? (gg, i) => isWood(gg, i) && can(gg, i) : (gg, i) => isTree(gg, i) && can(gg, i))) return 'ok';
    return countNear(g, b.cx, b.cy, d.rad, (gg, i) => gg.ter[i] === SAP) ? 'soon' : 'empty';
  }

  // ---- entities ----
  function addBuilding(g, o, k, x, y, done) {
    const d = BT[k], N = g.N;
    const b = { id: g.nid++, o, k, x, y, w: d.w, h: d.h, cx: x + d.w / 2, cy: y + d.h / 2, hp: d.hp, mhp: d.hp, done: !!done, ct: done ? 0 : d.ct, tot: d.ct,
      out: 0, ot: d.prod == null ? 0 : d.prod, rsv: 0, crew: [], rt: 0, mode: 0, q: 0, qt: 0, todo: 0, kq: 0, rx: -1, ry: -1, lv: 1, ht: -9999, cd: 0, dead: false, sp: 0, nr: 0, auto: 0 };
    let cleared = false;
    for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) {
      const i = yy * N + xx; g.occ[i] = b.id; g.blk[i] = 1; g.blkM[i] = 1; g.bv++;
      if (g.ter[i] === TREE || g.ter[i] === SAP) {         // a tower may stand on trees: they are cleared
        if (g.ter[i] === SAP) for (let q = g.sap.length - 1; q >= 0; q--) if (g.sap[q].i === i) { const f = g.ent.get(g.sap[q].b); if (f) f.sp--; g.sap.splice(q, 1); }
        g.ter[i] = GRASS; g.amt[i] = 0; cleared = true;
      }
    }
    if (cleared) g.dirty++;
    g.bl.push(b); g.ent.set(b.id, b);
    for (const u of g.un) {         // units standing where a building is placed step out of it
      if (u.hp <= 0 || u.x < x || u.x >= x + d.w || u.y < y || u.y >= y + d.h) continue;
      const f = nearestFree(g, Math.floor(u.x), Math.floor(u.y), 8); if (f) { u.x = f[0] + 0.5; u.y = f[1] + 0.5; u.path = null; u.pw = 0; }
    }
    if (done) onDone(g, b);
    return b;
  }
  function addUnit(g, o, k, x, y) {
    const d = UT[k];
    const hp = d.hp * (d.fig || 1), u = { id: g.nid++, o, k, x, y, hp, mhp: hp, b: 0, st: 0, tm: 0, c: 0, ct: 0, path: null, pi: 0, pg: -1, tg: 0, dx: -1, dy: -1, cd: 0, grp: 0, raid: 0, df: 0, hx: -1, hy: -1, pw: 0, rp: 0, sl: 0, mi: 0, sm: 1, pc: 0, wp: null, wi: 0, to: 0, gd: 0, gh: 0, ho: 0 };
    g.un.push(u); g.ent.set(u.id, u);
    return u;
  }
  function spawnPoint(g, b) {            // a free tile just below the building
    const N = g.N; const x0 = b.x + ((b.w / 2) | 0), y0 = b.y + b.h;
    for (let r = 0; r < 5; r++) for (let dy = 0; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue;
      if (!g.blk[y * N + x]) return [x + 0.5, y + 0.5];
    }
    return [b.cx, b.y + b.h + 0.5];
  }
  function onDone(g, b) {
    b.done = true; b.ct = 0; b.hp = b.mhp;
    const d = BT[b.k];
    if (d.crew) for (let i = 0; i < crewN(b); i++) spawnCrew(g, b);
    if (b.o === 0 && g.tick > 0) g.ev.push({ k: 'built', id: b.id, tick: g.tick });
  }
  function spawnCrew(g, b) {
    const d = BT[b.k], p = spawnPoint(g, b);
    const u = addUnit(g, b.o, d.store ? 'c' : 'w', p[0], p[1]); u.b = b.id; u.mi = b.k === 'miner' ? 1 : 0; b.crew.push(u.id);
    return u;
  }
  function nearestFree(g, tx, ty, maxr, used) {          // used: tiles (index -> true) that are taken already
    const N = g.N; tx = Math.max(0, Math.min(N - 1, tx)); ty = Math.max(0, Math.min(N - 1, ty));
    if (!g.blk[ty * N + tx] && !(used && used[ty * N + tx])) return [tx, ty];
    for (let r = 1; r <= maxr; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = tx + dx, y = ty + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue;
      if (!g.blk[y * N + x] && !(used && used[y * N + x])) return [x, y];
    }
    return null;
  }

  // ---- pathfinding: A* on the tile grid, 8 neighbours, no corner cutting, preallocated work arrays ----
  function pfInit(g) {
    const n = g.N * g.N;
    g.pf = { gs: new Float64Array(n), par: new Int32Array(n), seen: new Int32Array(n), closed: new Int32Array(n), stamp: 0, hn: new Int32Array(n * 6), hf: new Float64Array(n * 6) };
  }
  // goal: with adj = false the tile (gx0, gy0) itself; with adj = true any free tile touching the rectangle (gx0,gy0)-(gx1,gy1), the rectangle itself stays out of the path
  function astar(g, sx, sy, gx0, gy0, adj, gx1, gy1, mask) {
    const N = g.N, pf = g.pf, blk = mask || g.blk, gs = pf.gs, par = pf.par, seen = pf.seen, closed = pf.closed, hn = pf.hn, hf = pf.hf;
    if (gx1 === undefined) { gx1 = gx0; gy1 = gy0; }
    const s = sy * N + sx, t = gy0 * N + gx0;
    const rx0 = gx0 - 1, ry0 = gy0 - 1, rx1 = gx1 + 1, ry1 = gy1 + 1;
    const goalAt = (x, y) => adj ? (x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1) : (x === gx0 && y === gy0);
    if (goalAt(sx, sy)) return [];
    const stamp = ++pf.stamp; let hs = 0; const cap = hn.length - 9;
    gs[s] = 0; par[s] = -1; seen[s] = stamp;
    const hh = (x, y) => {
      let dx, dy;
      if (adj) { dx = Math.max(rx0 - x, 0, x - rx1); dy = Math.max(ry0 - y, 0, y - ry1); } else { dx = Math.abs(x - gx0); dy = Math.abs(y - gy0); }
      return dx + dy - 0.5858 * Math.min(dx, dy);
    };
    hn[0] = s; hf[0] = hh(sx, sy); hs = 1;
    let found = -1, exp = 0;
    while (hs > 0) {
      const n = hn[0];
      hs--; if (hs > 0) {
        const ln = hn[hs], lf = hf[hs]; let i = 0;
        for (;;) {
          let c = 2 * i + 1; if (c >= hs) break;
          if (c + 1 < hs && (hf[c + 1] < hf[c] || (hf[c + 1] === hf[c] && hn[c + 1] < hn[c]))) c++;
          if (hf[c] < lf || (hf[c] === lf && hn[c] < ln)) { hn[i] = hn[c]; hf[i] = hf[c]; i = c; } else break;
        }
        hn[i] = ln; hf[i] = lf;
      }
      if (closed[n] === stamp) continue;
      closed[n] = stamp;
      const x = n % N, y = (n / N) | 0;
      if (goalAt(x, y)) { found = n; break; }
      if (++exp > N * N) break;
      const gn = gs[n];
      for (let d = 0; d < 8; d++) {
        const dx = d === 0 ? 1 : d === 1 ? -1 : d === 4 ? 1 : d === 5 ? -1 : d === 6 ? 1 : d === 7 ? -1 : 0;
        const dy = d === 2 ? 1 : d === 3 ? -1 : d === 4 ? 1 : d === 5 ? 1 : d === 6 ? -1 : d === 7 ? -1 : 0;
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx;
        if (closed[ni] === stamp) continue;
        if (blk[ni] && !(!adj && ni === t)) continue;
        if (dx !== 0 && dy !== 0 && (blk[y * N + nx] || blk[ny * N + x])) continue;
        const ng = gn + (dx !== 0 && dy !== 0 ? 1.4142 : 1);
        if (seen[ni] !== stamp || ng < gs[ni]) {
          seen[ni] = stamp; gs[ni] = ng; par[ni] = n;
          if (hs < cap) {
            const f = ng + hh(nx, ny); let i = hs++;
            while (i > 0) { const p = (i - 1) >> 1; if (hf[p] > f || (hf[p] === f && hn[p] > ni)) { hn[i] = hn[p]; hf[i] = hf[p]; i = p; } else break; }
            hn[i] = ni; hf[i] = f;
          }
        }
      }
    }
    if (found < 0) return null;
    const path = []; let c = found;
    while (c !== s) { path.push(c); c = par[c]; }
    path.reverse();
    return path;
  }
  // 1 = path set, 0 = no way, -1 = out of path budget this tick (try again next tick)
  function pathTo(g, u, gx, gy, adj, gx1, gy1) {
    const N = g.N, cl = v => Math.max(0, Math.min(N - 1, v)); gx = cl(gx); gy = cl(gy); if (gx1 !== undefined) { gx1 = cl(gx1); gy1 = cl(gy1); }
    if (!adj && Math.floor(u.x) === gx && Math.floor(u.y) === gy) { u.path = []; u.pi = 0; u.pg = gy * N + gx; u.rp = 0; return 1; }       // already in the goal tile
    if (g.pbud[u.o] <= 0) return -1;
    g.pbud[u.o]--;
    const p = astar(g, cl(Math.floor(u.x)), cl(Math.floor(u.y)), gx, gy, adj, gx1, gy1, u.mi ? g.blkM : g.blk);
    if (!p) { u.path = null; u.pg = -1; return 0; }
    u.path = p; u.pi = 0; u.pg = gy * N + gx; u.rp = 0;
    return 1;
  }
  const pathToB = (g, u, b) => pathTo(g, u, b.x, b.y, true, b.x + b.w - 1, b.y + b.h - 1);
  function follow(g, u) {
    const p = u.path; if (!p) return true;
    if (u.pi >= p.length) return true;
    const N = g.N, bm = u.mi ? g.blkM : g.blk; let step = UT[u.k].sp * DT * u.sm;
    while (step > 0 && u.pi < p.length) {
      const ti = p[u.pi];
      if (bm[ti]) { u.path = null; u.rp = 1; return false; }
      const tx = (ti % N) + 0.5, ty = ((ti / N) | 0) + 0.5, dx = tx - u.x, dy = ty - u.y, d2 = dx * dx + dy * dy;
      // a node is reached as soon as the unit stands inside its tile (not only at the exact centre): several units pushing each other apart can never all hit the same point, they used to jam there
      if (dx > -0.5 && dx < 0.5 && dy > -0.5 && dy < 0.5) { u.pi++; continue; }
      if (d2 <= step * step) { u.x = tx; u.y = ty; step -= Math.sqrt(d2); u.pi++; }
      else { const d = Math.sqrt(d2); u.x += dx / d * step; u.y += dy / d * step; step = 0; }
    }
    return u.pi >= p.length;
  }

  // ---- game ----
  function newGame(o) {
    o = o || {};
    const seed = o.seed != null ? (o.seed >>> 0) : ((Date.now() ^ ((Math.random() * 4294967296) | 0)) >>> 0);
    const difficulty = DIFFICULTY[o.difficulty] ? o.difficulty : 'normal';
    const size = SIZES[o.size] ? o.size : 'normal';
    const N = SIZES[size], n2 = N * N;
    const g = { rules: knows(o.rules) ? o.rules : RULES, seed, difficulty, size, N, dm: DIFFICULTY[difficulty], rng: mulberry32(seed), tick: 0, over: false, won: false,
      ter: new Uint8Array(n2), amt: new Int16Array(n2), occ: new Int32Array(n2), blk: new Uint8Array(n2), blkM: new Uint8Array(n2), noreach: new Int32Array(n2),
      bl: [], un: [], slots: [[], [], [], [], []], sdest: [null, null, null, null, null, null], rl: [[0, 0], [0, 0]], bv: 0, ent: new Map(), nid: 1, rs: [START_RES.slice(), START_RES.slice()], sap: [], ev: [], fx: [], moves: [], pbud: [0, 0], dirty: 1,
      kills: 0, bkills: 0, lost: 0, built: 0, waveLog: [], milN: [0, 0], base: null, ai: null, trainingN: 0, wkey: -1, sv: '' };
    Object.defineProperty(g, 'res', { get() { return g.rs[0]; }, set(v) { for (let i = 0; i < 4; i++) g.rs[0][i] = v[i]; } });     // the player's stock
    genMap(g); pfInit(g);
    const P = g.base[0], E = g.base[1];
    g.tcs = [addBuilding(g, 0, 'tc', P.x - 1, P.y - 1, true), addBuilding(g, 1, 'tc', E.x - 1, E.y - 1, true)];
    initAI(g);
    return g;
  }

  function nearestEnemyBuilding(g, o, x, y) {
    let best = null, bd = 1e9;
    for (const b of g.bl) { if (b.dead || b.o === o) continue; const d = rectDist(b, x, y); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  // ---- actions ----
  function canAfford(g, cost, o) { const r = g.rs[o || 0]; for (let i = 0; i < 4; i++) if (r[i] < cost[i]) return false; return true; }
  function pay(g, cost, sign, o) { const r = g.rs[o || 0]; for (let i = 0; i < 4; i++) r[i] -= cost[i] * sign; }
  const lvMul = b => 1 + 0.12 * (b.lv - 1);                          // production speed of a producer, forester or recruiting building
  function bmult(g, b) { return lvMul(b) * (b.o === 1 ? g.dm : 1); }  // the enemy's difficulty scales its gathering
  function upCost(b) {            // cost of the next level: grows with the level
    const L = b.lv + 1, f = (L - 1) * (10 + (L - 2)) / 10, u = BT[b.k].up;
    return [Math.ceil(u[0] * f), Math.ceil(u[1] * f), Math.ceil(u[2] * f), Math.ceil(u[3] * f)];
  }
  function repairCost(b) {         // 80% of the building's cost for a building at 0 HP, in proportion to the missing HP
    const base = BT[b.k].rp || BT[b.k].cost, fr = (b.mhp - b.hp) / b.mhp;
    return [Math.ceil(base[0] * 0.8 * fr), Math.ceil(base[1] * 0.8 * fr), Math.ceil(base[2] * 0.8 * fr), Math.ceil(base[3] * 0.8 * fr)];
  }
  const unitTicks = (b, k) => Math.max(20, Math.round(UT[k].train / lvMul(b)));
  const squadTicks = (b, k) => unitTicks(b, k) * GSIZE;
  const squadCost = (k, g) => { const c = k === 'a' && !(g && g.rules < 11) ? R11.archer : UT[k].cost; return [c[0] * GSIZE, c[1] * GSIZE, c[2] * GSIZE, c[3] * GSIZE]; };
  function slotIds(g, s) {          // the squads of group s (0..4); s = 5 is every squad you have
    if (s === 5) { const out = []; for (const u of g.un) if (u.o === 0 && u.hp > 0 && !UT[u.k].civ) out.push(u.id); return out; }
    return g.slots[s].filter(id => { const u = g.ent.get(id); return u && u.hp > 0; });
  }
  function squadIds(g, ids) {       // only your own live squads, once each, in a fixed order
    const out = [], seen = {};
    for (const id of ids) { const u = g.ent.get(id); if (u && u.o === 0 && u.hp > 0 && !UT[u.k].civ && !seen[id]) { seen[id] = 1; out.push(id); } }
    return out.sort((a, b) => a - b);
  }
  const track = k => k === 'a' ? 1 : 0;                                  // research track of a unit kind
  const rsCost = (w, L) => { const b = RESEARCH[w].base, f = L * (L + 9) / 10; return [Math.ceil(b[0] * f), Math.ceil(b[1] * f), Math.ceil(b[2] * f), Math.ceil(b[3] * f)]; };
  function setSlot(g, u, s) {       // s = -1: leave every group (a squad is in at most one group)
    if (u.sl) { const a = g.slots[u.sl - 1]; const i = a.indexOf(u.id); if (i >= 0) a.splice(i, 1); u.sl = 0; }
    if (s >= 0) { g.slots[s].push(u.id); u.sl = s + 1; }
  }
  function apply(g, a, slot) {
    if (g.over) return 'over';
    if (slot) return 'slot';
    const N = g.N, num = v => typeof v === 'number' && isFinite(v);
    switch (a.a) {
      case 'b': {
        const d = BT[a.k]; if (!d || a.k === 'tc' || !num(a.x) || !num(a.y)) return 'type';
        const mm = a.k === 'miner' && a.m ? 1 : 0;
        const e = placeError(g, 0, a.k, a.x, a.y, false, mm); if (e) return e;
        if (!canAfford(g, d.cost)) return 'res';
        pay(g, d.cost, 1); const nb = addBuilding(g, 0, a.k, a.x, a.y, false); g.built++;
        if (mm) { nb.mode = 1; nb.ot = OR; }          // a miner is placed with its mode already chosen
        return null;
      }
      case 'd': {
        const b = g.ent.get(a.id); if (!b || !b.k || !BT[b.k] || b.o !== 0 || b.dead || b.k === 'tc' || !BT[b.k].hp) return 'none';
        const d = BT[b.k];
        // half back for a finished building, everything back if construction has not finished (nothing gained either way); the cost of upgrades is lost
        const f = b.done ? 0.5 : 1;
        for (let i = 0; i < 4; i++) g.rs[0][i] += Math.floor(d.cost[i] * f);
        if (b.todo > 0) { const c = squadCost(b.kq || d.train, g); for (let i = 0; i < 4; i++) g.rs[0][i] += c[i] * b.todo; }          // a squad that was paid but not trained
        removeBuilding(g, b, false); return null;
      }
      case 'm': {            // move group s (0..4), s = 5: every squad
        if (!num(a.s) || a.s < 0 || a.s > 5 || !num(a.x) || !num(a.y)) return 'none';
        const ids = slotIds(g, a.s | 0); if (!ids.length) return 'none';
        const x = Math.max(0, Math.min(N - 1, a.x | 0)), y = Math.max(0, Math.min(N - 1, a.y | 0));
        moveGroup(g, ids, x, y, false); g.sdest[a.s | 0] = [x, y]; return null;
      }
      case 'n': {            // move one squad, or any list of squads
        if (!Array.isArray(a.ids) || !num(a.x) || !num(a.y)) return 'none';
        const ids = squadIds(g, a.ids); if (!ids.length) return 'none';
        moveGroup(g, ids, Math.max(0, Math.min(N - 1, a.x | 0)), Math.max(0, Math.min(N - 1, a.y | 0)), false); return null;
      }
      case 'g': {            // a squad joins group s (0..4); if it is in that group already, it leaves (a squad is in at most one group)
        if (!num(a.s) || a.s < 0 || a.s > 4) return 'none';
        const u = g.ent.get(a.id); if (!u || u.o !== 0 || u.hp <= 0 || !UT[u.k] || UT[u.k].civ) return 'none';
        setSlot(g, u, u.sl === a.s + 1 ? -1 : (a.s | 0)); return null;
      }
      case 'c': {            // disband group s: the squads stay, they are just in no group any more
        if (!num(a.s) || a.s < 0 || a.s > 4) return 'none';
        for (const id of g.slots[a.s | 0].slice()) { const u = g.ent.get(id); if (u) setSlot(g, u, -1); } g.slots[a.s | 0].length = 0; g.sdest[a.s | 0] = null; return null;
      }
      case 'r': {            // research at an armory: w = 0 swordsmen, 1 archers
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || !b.done || !BT[b.k].research || (a.w !== 0 && a.w !== 1)) return 'none';
        const L = g.rl[0][a.w] + 1; if (L > MAXLV) return 'none';
        const c = rsCost(a.w, L); if (!canAfford(g, c)) return 'res';
        pay(g, c, 1); g.rl[0][a.w] = L; return null;
      }
      case 't': {            // recruit one squad (GSIZE soldiers, paid at once, trained as one; there is no limit on the army)
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || !b.done || !BT[b.k].train) return 'none';
        if (b.todo > 0) return 'busy';
        const k = BT[b.k].train, tot = squadCost(k, g); if (!canAfford(g, tot)) return 'res';
        pay(g, tot, 1); b.todo = 1; b.kq = k; b.q = b.qt = squadTicks(b, k); return null;
      }
      case 'x': {            // stop recruiting: the squad that is not trained yet is paid back
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || b.todo <= 0) return 'none';
        const c = squadCost(b.kq, g); for (let i = 0; i < 4; i++) g.rs[0][i] += c[i];
        b.todo = 0; b.q = 0; b.auto = 0; return null;          // cancelling also turns auto recruiting off
      }
      case 'z': {            // auto recruiting on / off (default off): the next squad starts as soon as the last one is out and it can be paid
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || !b.done || !BT[b.k].train) return 'none';
        b.auto = b.auto ? 0 : 1; return null;
      }
      case 'y': {            // rally point of a recruiting building
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || !BT[b.k] || !BT[b.k].train || !num(a.x) || !num(a.y)) return 'none';
        b.rx = Math.max(0, Math.min(N - 1, a.x | 0)); b.ry = Math.max(0, Math.min(N - 1, a.y | 0)); return null;
      }
      case 'e': {            // repair
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || !b.done || b.hp >= b.mhp) return 'none';
        if (g.tick - b.ht < 150) return 'recent';
        const c = repairCost(b); if (!canAfford(g, c)) return 'res';
        pay(g, c, 1); b.hp = b.mhp; return null;
      }
      case 'u': {            // upgrade
        const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.dead || !b.done || b.lv >= MAXLV || !BT[b.k].up) return 'none';
        const c = upCost(b); if (!canAfford(g, c)) return 'res';
        pay(g, c, 1); b.lv++; if (b.k === 'tc' && b.lv % 2 === 1) spawnCrew(g, b); return null;
      }
      case 'k': {            // trade at the town center: n lots of good f for good t
        if (g.rules < 9) return 'type';
        const good = v => v === 0 || v === 1 || v === 2 || v === 3; if (!good(a.f) || !good(a.t) || a.f === a.t || !num(a.n) || a.n < 1 || a.n > 99 || a.n !== Math.floor(a.n)) return 'none';
        return trade(g, 0, a.f, a.t, a.n) ? null : 'res';
      }
      case 'h': {            // rules 11: squads hold their place (on = 1) or are free again; a new order to move ends it
        if (g.rules < 11) return 'type'; if (!Array.isArray(a.ids)) return 'none'; const ids = squadIds(g, a.ids); if (!ids.length) return 'none';
        for (const id of ids) hold(g, g.ent.get(id), a.on ? 1 : 0); return null;
      }
      case 'w': {            // rules 11: the building you have chosen and not built yet (k), or none: automatic recruiting keeps its goods free
        if (g.rules < 11 || (a.k && !(KC[a.k]))) return 'type'; g.sv = a.k || ''; return null;
      }
      case 'o': { const b = g.ent.get(a.id); if (!b || b.o !== 0 || b.k !== 'miner') return 'none'; b.mode = b.mode ? 0 : 1; if (b.out === 0) b.ot = b.mode ? OR : ST; return null; }
    }
    return 'type';
  }
  function spare(g, c) { const r = g.rs[0], d = BT[g.sv].cost; for (let i = 0; i < 4; i++) if (r[i] - c[i] < d[i]) return false; return true; }          // can c be paid with the chosen building still in reach?
  function trade(g, o, f, t, n) { const r = g.rs[o]; if (r[f] < TRADE.give * n) return false; r[f] -= TRADE.give * n; r[t] += TRADE.get * n; return true; }
  // coordinates of a move / rally order are clamped to the map and made whole numbers before they are logged: a tap beside the map (zoomed out) used to log e.g. x = -3, which the replay code could not hold ("invalid code")
  // slot = player slot (SPEC S): single player has only slot 0
  function act(g, a, slot) {
    if ((a.a === 'm' || a.a === 'n' || a.a === 'y') && typeof a.x === 'number' && typeof a.y === 'number' && isFinite(a.x) && isFinite(a.y)) { const c = v => Math.max(0, Math.min(g.N - 1, v | 0)); a = Object.assign({}, a, { x: c(a.x), y: c(a.y) }); }
    const e = apply(g, a, slot); if (!e) g.moves.push([g.tick, a]); return e;
  }
  // a block of squads walks to (x, y): rows face the direction of travel, every squad takes the place that keeps the order it has now, so squads do not cross each other
  function moveGroup(g, ids, x, y, raid) {
    const us = []; for (const id of ids) { const u = g.ent.get(id); if (u && u.hp > 0) us.push(u); }
    const n = us.length; if (!n) return;
    let cx = 0, cy = 0; for (const u of us) { cx += u.x; cy += u.y; } cx /= n; cy /= n;
    let fx = x + 0.5 - cx, fy = y + 0.5 - cy; const fl = Math.sqrt(fx * fx + fy * fy);
    if (fl < 1e-6) { fx = 0; fy = -1; } else { fx /= fl; fy /= fl; }
    const used = {}, lx = -fy, ly = fx, cols = Math.max(1, Math.ceil(Math.sqrt(n))), rows = Math.ceil(n / cols);
    const A = us.map(u => ({ u, a: (u.x - cx) * fx + (u.y - cy) * fy, b: (u.x - cx) * lx + (u.y - cy) * ly }));
    A.sort((p, q) => q.a - p.a || p.u.id - q.u.id);
    for (let r = 0; r < rows; r++) {
      const row = A.slice(r * cols, (r + 1) * cols); row.sort((p, q) => p.b - q.b || p.u.id - q.u.id);
      for (let c = 0; c < row.length; c++) {
        const lat = (c - (row.length - 1) / 2) * 2, fw = ((rows - 1) / 2 - r) * 2, ox = Math.round(lx * lat + fx * fw), oy = Math.round(ly * lat + fy * fw);
        const f = nearestFree(g, x + ox, y + oy, 4, used) || nearestFree(g, x, y, 10, used) || nearestFree(g, x, y, 10); if (!f) continue;
        used[f[1] * g.N + f[0]] = true; const u = row[c].u; u.dx = f[0] + 0.5; u.dy = f[1] + 0.5; u.path = null; u.tg = 0; u.raid = raid ? 1 : 0; u.pw = 0; u.hx = -1; u.wp = null; u.wi = 0; u.gd = 0; u.ho = 0;
      }
    }
  }
  function removeBuilding(g, b, killed) {
    b.dead = true; const N = g.N;
    for (let yy = b.y; yy < b.y + b.h; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) { const i = yy * N + xx; g.occ[i] = 0; setBlk(g, i); }
    g.ent.delete(b.id);
    for (const id of b.crew) { const u = g.ent.get(id); if (u) u.hp = 0; }
    b.crew = [];
    g.dirty++;
    if (b.k === 'tc') { g.over = true; g.won = b.o === 1; g.ev.push({ k: 'end', won: g.won }); }
    else if (killed && b.o === 0) g.ev.push({ k: 'lost', id: b.id, x: b.cx, y: b.cy, tick: g.tick });
    if (killed && b.o === 1) g.bkills++;
    if (b.o === 1 && g.ai) for (const e of g.ai.slots) if (e.id === b.id) { e.id = 0; e.at = g.tick + 60 * TPS; }
  }
  // figures of a unit: a squad shows one figure per fifth of its hit points (rounded up), everything else is one
  function figs(u) { const d = UT[u.k]; if (!d || !d.fig || u.hp <= 0) return u.hp > 0 ? 1 : 0; return Math.min(d.fig, Math.max(1, Math.ceil(u.hp * d.fig / u.mhp - 1e-9))); }
  function damage(g, t, amt, srcO) {
    if (t.hp <= 0 || t.dead) return;
    const f0 = t.w ? 0 : figs(t);
    if (!t.w && UT[t.k].fig) amt /= 1 + RS_ARM * g.rl[t.o][track(t.k)];          // armor from the armory
    t.hp -= amt;
    if (t.w) t.ht = g.tick;
    if (t.hp > 0) { if (f0) { const lostF = f0 - figs(t); if (srcO === 0) g.kills += lostF; else if (t.o === 0 && !UT[t.k].civ) g.lost += lostF; } return; }
    if (t.k && BT[t.k]) { removeBuilding(g, t, true); return; }
    t.hp = 0;
    if (srcO === 0) g.kills += f0; else if (t.o === 0 && !UT[t.k].civ) g.lost += f0;
  }

  // ---- unit behaviour ----
  function distTo(t, x, y) { if (t.w) return rectDist(t, x, y); const dx = t.x - x, dy = t.y - y; return Math.sqrt(dx * dx + dy * dy); }
  function findTarget(g, u) {
    const d = UT[u.k], a2 = d.aggro * d.aggro, ba = u.raid ? 7 : 4.5;
    let best = null, bs = 1e12, pc = null, pd = 1e12; const r2 = (d.rng + 0.05) * (d.rng + 0.05);
    for (const e of g.un) {
      if (e.o === u.o || e.hp <= 0) continue;
      const dx = e.x - u.x, dy = e.y - u.y, d2 = dx * dx + dy * dy; if (d2 > a2) continue;
      if (UT[e.k].civ) { if (d2 <= r2 && d2 < pd) { pd = d2; pc = e; } continue; }        // workers and carriers are never hunted, only hit when they are in range
      if (d2 < bs) { bs = d2; best = e; }
    }
    u.pc = pc ? pc.id : 0;
    if (best) return best;
    for (const b of g.bl) {
      if (b.dead || b.o === u.o) continue;
      const dd = rectDist(b, u.x, u.y); if (dd > ba) continue;
      const s = dd * dd + 30; if (s < bs) { bs = s; best = b; }
    }
    return best;
  }
  function strike(g, u, t) {
    const d = UT[u.k];
    u.cd = d.cd; damage(g, t, d.dmg * figs(u) * (1 + RS_DMG * g.rl[u.o][track(u.k)]), u.o);
    if (d.rng > 2 && g.fx.length < 80) g.fx.push({ x1: u.x, y1: u.y, x2: t.w ? Math.max(t.x, Math.min(u.x, t.x + t.w)) : t.x, y2: t.w ? Math.max(t.y, Math.min(u.y, t.y + t.h)) : t.y, t: 7, o: u.o });
  }
  // ---- holding a place (rules 11) ----
  function hold(g, u, on) {
    if (!on) { if (u.ho) { u.ho = 0; u.hx = -1; u.gh = 0; } return; }
    if (u.ho) return; u.ho = 1; u.gh = 0;
    if (u.gd) { u.gd = 0; u.dx = u.hx; u.dy = u.hy; u.path = null; u.pw = 0; u.tg = 0; }          // it was away helping: back to its place
    else if (u.dx < 0) { u.hx = u.x; u.hy = u.y; u.tg = 0; }                                      // it stands: here. A squad on its way holds where it arrives
  }
  // it fights what comes within its weapon range of its place, and never steps further than R11.hold tiles away from it
  function holdTick(g, u) {
    const d = UT[u.k], N = g.N, R = d.rng + R11.hold; if (u.hx < 0) { u.hx = u.x; u.hy = u.y; } if (u.cd > 0) u.cd--;
    let t = u.tg ? g.ent.get(u.tg) : null; if (t && (t.hp <= 0 || t.dead || distTo(t, u.hx, u.hy) > R)) { t = null; u.tg = 0; }
    if ((g.tick + u.id) % 8 === 0) {          // the nearest soldier, else a worker in range, else a building
      let best = null, bs = 1e9;
      for (const e of g.un) { if (e.o === u.o || e.hp <= 0) continue; const civ = UT[e.k].civ, dd = distTo(e, u.x, u.y); if (civ ? dd > d.rng : distTo(e, u.hx, u.hy) > R) continue; const s = dd + (civ ? 50 : 0); if (s < bs) { bs = s; best = e; } }
      if (!best) for (const b of g.bl) { if (b.dead || b.o === u.o || rectDist(b, u.hx, u.hy) > R) continue; const s = rectDist(b, u.x, u.y); if (s < bs) { bs = s; best = b; } }
      t = best; u.tg = t ? t.id : 0;
    }
    if (t && distTo(t, u.x, u.y) <= d.rng + 0.05) { if (u.cd === 0) strike(g, u, t); return; }
    const gx = !t ? u.hx : t.w ? Math.max(t.x, Math.min(u.x, t.x + t.w)) : t.x, gy = !t ? u.hy : t.w ? Math.max(t.y, Math.min(u.y, t.y + t.h)) : t.y, dx = gx - u.x, dy = gy - u.y, l = Math.sqrt(dx * dx + dy * dy);
    if (l < 0.3) return; const st = Math.min(l, d.sp * DT), nx = u.x + dx / l * st, ny = u.y + dy / l * st, ax = nx - u.hx, ay = ny - u.hy;
    if ((t && ax * ax + ay * ay > R11.hold * R11.hold) || g.blk[Math.floor(ny) * N + Math.floor(nx)]) return;
    u.x = nx; u.y = ny;
  }
  function milTick(g, u) {
    if (u.ho && u.dx < 0) return holdTick(g, u);
    const d = UT[u.k], N = g.N;
    if (u.cd > 0) u.cd--;
    let t = u.tg ? g.ent.get(u.tg) : null;
    if (t && (t.hp <= 0 || t.dead)) { t = null; u.tg = 0; }
    if ((g.tick + u.id) % 8 === 0) {
      const n = findTarget(g, u);
      if (n && (!t || (t.w && !n.w))) { t = n; u.tg = n.id; }      // a unit target beats a building target
    }
    if (u.cd === 0 && u.pc) {            // a worker within reach is hit on the way past (never chased)
      const c = g.ent.get(u.pc);
      if (c && c.hp > 0 && !c.dead && distTo(c, u.x, u.y) <= d.rng + 0.05) { if (!t || distTo(t, u.x, u.y) > d.rng + 0.05) strike(g, u, c); } else u.pc = 0;
    }
    if (t) {
      const dist = distTo(t, u.x, u.y);
      if (dist <= d.rng + 0.05) {
        u.path = null; if (u.cd === 0) strike(g, u, t);
        return;
      }
      // chase (leash: give up a unit that ran far away; raiders and defenders of a building keep going)
      if (!t.w && dist > d.aggro + 7 && !u.raid) { u.tg = 0; t = null; }
      else {
        const gi = t.w ? Math.floor(t.cy) * N + Math.floor(t.cx) : Math.floor(t.y) * N + Math.floor(t.x);
        if (!u.path || u.rp || ((g.tick + u.id) % 15 === 0 && u.pg !== gi && !t.w)) {
          const r = t.w ? pathToB(g, u, t) : pathTo(g, u, Math.floor(t.x), Math.floor(t.y), true);
          if (r === 0) { u.tg = 0; u.pw = g.tick + 90; }
          if (r !== 1) return;
        }
        if (follow(g, u)) { u.path = null; if (u.pg >= 0) u.rp = 1; }
        return;
      }
    }
    // no target: walk to the destination
    if (u.dx >= 0) {
      const ddx = u.dx - u.x, ddy = u.dy - u.y;
      if (ddx * ddx + ddy * ddy < 0.35) { u.dx = -1; u.path = null; if (nextWp(g, u)) return; if (u.raid) raidNext(g, u); return; }
      if (u.pw > g.tick) return;
      if (!u.path || u.rp) { const r = pathTo(g, u, Math.floor(u.dx), Math.floor(u.dy), false); if (r === 0) { u.dx = -1; u.path = null; } if (r !== 1) return; }
      if (follow(g, u)) { u.path = null; u.dx = -1; u.rp = 0; }          // the end of the path is the destination tile: arrived (it used to stay "on the way" and search again every tick when others had pushed it off the centre)
      return;
    }
    if (nextWp(g, u)) return;
    if (u.raid) { raidNext(g, u); return; }
    if (u.gd) { guardHome(g, u); return; }
    if (u.hx >= 0 && (g.tick + u.id) % 30 === 0) { const hx = u.hx - u.x, hy = u.hy - u.y; if (hx * hx + hy * hy > 36) { u.dx = u.hx; u.dy = u.hy; u.path = null; u.pw = 0; } }
  }
  // ---- helping (rules 9): squads that stand still walk to the attackers of a building near them and come back afterwards; a squad on its way keeps its order ----
  // u.gd: 0 nothing, 1 helping, 2 on the way back; u.gh = 1: its place (u.hx, u.hy) was only remembered for this
  function guards(g) {
    for (const b of g.bl) {
      if (b.dead || g.tick - b.ht > 45) continue;
      let foe = null, fd = GUARD_SEE; for (const u of g.un) { if (u.o === b.o || u.hp <= 0 || UT[u.k].civ) continue; const d = rectDist(b, u.x, u.y); if (d < fd) { fd = d; foe = u; } }
      if (!foe || (g.rules >= 11 && !worthHelping(g, b, foe))) continue;
      const used = {}, fx = Math.floor(foe.x), fy = Math.floor(foe.y);
      for (const u of g.un) {
        if (u.o !== b.o || u.hp <= 0 || UT[u.k].civ || u.raid || u.ho || u.tg || u.wp || (u.dx >= 0 && u.gd !== 2) || rectDist(b, u.x, u.y) > GUARD_R) continue;
        const f = nearestFree(g, fx, fy, 4, used); if (!f) continue; used[f[1] * g.N + f[0]] = true;
        if (u.hx < 0) { u.hx = u.x; u.hy = u.y; u.gh = 1; } else if (!u.gd) u.gh = 0;
        u.gd = 1; u.dx = f[0] + 0.5; u.dy = f[1] + 0.5; u.path = null; u.pw = 0;
      }
    }
  }
  // rules 11: are the squads that may help, with the towers near the attackers, a match for them? Squads that hold or walk somewhere do not count
  function worthHelping(g, b, foe) {
    let foes = 0, own = 0;
    for (const u of g.un) {
      if (u.hp <= 0 || UT[u.k].civ) continue; const d = rectDist(b, u.x, u.y);
      if (u.o !== b.o) { if (d < GUARD_SEE) foes += squadPower(g, u); } else if (d <= GUARD_R && !u.raid && !u.ho && (u.dx < 0 || u.gd)) own += squadPower(g, u);
    }
    for (const t of g.bl) if (!t.dead && t.o === b.o && t.done && BT[t.k].shoot && rectDist(t, foe.x, foe.y) <= BT[t.k].shoot[0]) own += towerPower(t);
    return foes <= R11.odds * own;
  }
  function guardHome(g, u) {
    const dx = u.hx - u.x, dy = u.hy - u.y;
    if (u.gd === 2 || u.hx < 0 || dx * dx + dy * dy < 2.25) { u.gd = 0; if (u.gh) { u.hx = -1; u.gh = 0; } return; }
    if ((g.tick + u.id) % 30 === 0) { u.gd = 2; u.dx = u.hx; u.dy = u.hy; u.path = null; u.pw = 0; }
  }
  // a raider on a detour (u.wp = list of tiles, u.wi = next one) walks leg by leg; each unit gets its own free tile near the waypoint
  function nextWp(g, u) {
    if (!u.wp || u.wi >= u.wp.length) { u.wp = null; return false; }
    const w = u.wp[u.wi++], f = nearestFree(g, w[0] + (u.id % 3) - 1, w[1] + (((u.id / 3) | 0) % 3) - 1, 4); if (!f) return false;
    u.dx = f[0] + 0.5; u.dy = f[1] + 0.5; u.path = null; u.pw = 0; return true;
  }
  function raidNext(g, u) {            // a raider with nothing in sight walks on to the nearest enemy building
    if ((g.tick + u.id) % 20 !== 0) return;
    const b = nearestEnemyBuilding(g, u.o, u.x, u.y); if (!b) return;
    const f = nearestFree(g, Math.floor(b.cx), Math.floor(b.y + b.h), 5); if (!f) return;
    u.dx = f[0] + 0.5; u.dy = f[1] + 0.5; u.path = null; u.pw = 0;
  }

  // ---- civilians: workers and carriers ----
  function findRes(g, b, job, mode) {
    const d = BT[b.k], N = g.N, r = d.rad, wd = job === 'hunt' ? woodMap(g) : null; let best = -1, bd = 1e9;
    const cx = b.cx, cy = b.cy;
    for (let y = Math.max(0, Math.floor(cy) - r); y <= Math.min(N - 1, Math.floor(cy) + r); y++) for (let x = Math.max(0, Math.floor(cx) - r); x <= Math.min(N - 1, Math.floor(cx) + r); x++) {
      const i = y * N + x; let ok = false;
      if (job === 'wood') ok = g.ter[i] === TREE; else if (job === 'hunt') ok = wd[i] >= WOOD_MIN; else if (job === 'mine') ok = g.ter[i] === (mode ? ORE : ROCK);
      if (!ok || g.noreach[i] > g.tick) continue;
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy; if (d2 > r * r || d2 >= bd) continue;
      bd = d2; best = i;
    }
    return best;
  }
  const WOOD11 = { yield: R11.trip, ticks: R11.chop }, tripOf = (g, key) => key === 'wood' && g.rules >= 11 ? WOOD11 : GATHER[key];
  // rules 11: where a forester plants next (-1: no free ground). It fills gaps and extends woods, keeps 2 tiles away from buildings where it can and R11.gap tiles where the village is too dense for that
  function plantSpot(g, b) {
    const N = g.N, r = BT[b.k].rad; let best = -1, bs = -1e9;
    for (let y = Math.max(2, Math.floor(b.cy - r)); y <= Math.min(N - 3, Math.floor(b.cy + r)); y++) for (let x = Math.max(2, Math.floor(b.cx - r)); x <= Math.min(N - 3, Math.floor(b.cx + r)); x++) {
      const i = y * N + x; if (g.ter[i] !== GRASS || g.blk[i] || g.noreach[i] > g.tick) continue;
      const dx = x + 0.5 - b.cx, dy = y + 0.5 - b.cy, d2 = dx * dx + dy * dy; if (d2 > r * r) continue;
      let n = 0, gap = 3;
      for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) {
        const j = yy * N + xx, ax = xx < x ? x - xx : xx - x, ay = yy < y ? y - yy : yy - y, q = ax > ay ? ax : ay;
        if (g.occ[j]) { if (q < gap) gap = q; } else if (q === 1 && (g.ter[j] === TREE || g.ter[j] === SAP)) n++;
      }
      if (gap <= R11.gap) continue;
      const sc = (gap > 2 ? 2000 : 0) + n * 100 - d2 + hash2(x, y, g.seed) * 8; if (sc > bs) { bs = sc; best = i; }
    }
    return best;
  }
  function goHome(g, u, b) { return pathToB(g, u, b); }
  function workerTick(g, u) {
    const b = g.ent.get(u.b); if (!b || b.dead) { u.hp = 0; return; }
    const job = BT[b.k].job, N = g.N;
    switch (u.st) {
      case 0: {            // idle at home, choose work
        if (u.tm > 0) { u.tm--; return; }
        if (job === 'plant') {
          if (b.sp >= 12) { u.tm = 60; return; }
          if (g.rules >= 11) {
            const i = plantSpot(g, b); if (i < 0) { u.tm = 45; return; }
            const p = pathTo(g, u, i % N, (i / N) | 0, false); if (p === 0) g.noreach[i] = g.tick + 600; if (p !== 1) { u.tm = 30; return; }
            u.c = i; u.st = 1; return;
          }
          const r = BT[b.k].rad; let tx = -1, ty = -1;
          // prefer the grass tile that touches the most trees and saplings (fills gaps, extends woods); only when there is no tree in reach a new wood is started at random
          let bs = 0;
          for (let y = Math.max(2, Math.floor(b.cy - r)); y <= Math.min(N - 3, Math.floor(b.cy + r)); y++) for (let x = Math.max(2, Math.floor(b.cx - r)); x <= Math.min(N - 3, Math.floor(b.cx + r)); x++) {
            const i = y * N + x; if (g.ter[i] !== GRASS || g.blk[i]) continue;
            const dx = x + 0.5 - b.cx, dy = y + 0.5 - b.cy, d2 = dx * dx + dy * dy; if (d2 > r * r) continue;
            let n = 0;
            for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) { const t = g.ter[yy * N + xx]; if (t === TREE || t === SAP) n++; }
            if (!n) continue;
            let near = false;
            for (let yy = y - 2; yy <= y + 2 && !near; yy++) for (let xx = x - 2; xx <= x + 2; xx++) if (g.occ[yy * N + xx]) { near = true; break; }
            if (near) continue;
            const sc = n * 100 - d2 + hash2(x, y, g.seed) * 8;
            if (sc > bs) { bs = sc; tx = x; ty = y; }
          }
          if (tx < 0) for (let k = 0; k < 10; k++) {
            const x = Math.floor(b.cx + (g.rng() * 2 - 1) * r), y = Math.floor(b.cy + (g.rng() * 2 - 1) * r);
            if (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) continue;
            const i = y * N + x; if (g.ter[i] !== GRASS || g.blk[i]) continue;
            let near = false;
            for (let yy = y - 2; yy <= y + 2 && !near; yy++) for (let xx = x - 2; xx <= x + 2; xx++) if (g.occ[yy * N + xx]) { near = true; break; }
            if (near) continue;
            tx = x; ty = y; break;
          }
          if (tx < 0) { u.tm = 45; return; }
          if (pathTo(g, u, tx, ty, false) !== 1) { u.tm = 30; return; }
          u.c = ty * N + tx; u.st = 1; return;
        }
        const mode = job === 'mine' ? b.mode : 0, key = job === 'mine' ? (mode ? 'ore' : 'stone') : job;
        if (b.out >= BT[b.k].cap || (b.out > 0 && b.ot !== (job === 'wood' ? TM : job === 'hunt' ? FD : (mode ? OR : ST)))) { u.tm = 20; return; }      // full, or still holding the other kind after a mode switch: wait for the carriers
        const i = findRes(g, b, job, mode); if (i < 0) { u.tm = 90; return; }
        const r = pathTo(g, u, i % N, (i / N) | 0, true);
        if (r === -1) return;
        if (r === 0) { g.noreach[i] = g.tick + 600; return; }
        u.c = i; u.ct = key === 'wood' ? 0 : key === 'hunt' ? 1 : key === 'stone' ? 2 : 3; u.st = 1; return;
      }
      case 1: {            // walking to the work site
        if (u.rp) { const i = u.c, r = pathTo(g, u, i % N, (i / N) | 0, job !== 'plant'); if (r !== 1) { if (r === 0) { u.st = 0; u.path = null; } return; } }
        if (follow(g, u)) {
          const i = u.c;
          if (job === 'plant') { if (g.ter[i] !== GRASS || g.blk[i]) { u.st = 3; u.path = null; return; } }
          else { const ok = job === 'wood' ? g.ter[i] === TREE : job === 'hunt' ? isWood(g, i) : g.ter[i] === (b.mode ? ORE : ROCK); if (!ok) { u.st = 0; u.path = null; return; } }
          u.st = 2; u.tm = Math.max(8, Math.round(tripOf(g, job === 'mine' ? (b.mode ? 'ore' : 'stone') : job).ticks / bmult(g, b))); u.path = null;
        }
        return;
      }
      case 2: {            // gathering / planting
        if (--u.tm > 0) return;
        const i = u.c;
        if (job === 'plant') {
          if (g.ter[i] === GRASS && !g.blk[i]) { g.ter[i] = SAP; g.amt[i] = 0; g.sap.push({ i, t: sapTicks(g), b: b.id }); b.sp++; g.dirty++; }
          u.c = 0; u.st = 3; u.path = null; return;
        }
        const key = job === 'mine' ? (b.mode ? 'ore' : 'stone') : job, y = tripOf(g, key).yield;
        let take = 0;
        if (job === 'hunt') { take = isWood(g, i) ? y : 0; }
        else if (g.ter[i] === (job === 'wood' ? TREE : (b.mode ? ORE : ROCK))) { take = Math.min(y, g.amt[i]); g.amt[i] -= take; if (g.amt[i] <= 0) { g.ter[i] = GRASS; g.amt[i] = 0; setBlk(g, i); g.dirty++; } }
        u.c = take; u.st = 3; u.path = null; return;
      }
      case 3: {            // back home
        if (!u.path || u.rp) { const r = goHome(g, u, b); if (r === -1) return; if (r === 0) { u.path = []; } }
        if (follow(g, u)) {
          if (u.c > 0) {
            if (b.out > 0 && b.ot !== u.ct) return;            // the stock still holds the other kind (the miner was switched): wait until it is collected, never relabel it
            b.out += u.c; b.ot = u.ct;
          }
          u.c = 0; u.st = 0; u.path = null; u.tm = job === 'plant' ? Math.round(90 / bmult(g, b)) : 0;
        }
        return;
      }
    }
  }
  // ---- how far a carrier has to WALK (not the straight line): a hill or a lake between a storage and a producer can make the way 10 times longer ----
  // walkMap: steps from the storage to every tile, by breadth-first search over the walkable tiles, up to carryCap(storage). Cached until the walkability of the map changes (g.bv).
  const carryCap = k => Math.round(BT[k].R * 1.8);           // the longest way (in tiles) a carrier takes to a producer: 18 for a storage house, 22 for the town center
  function walkMap(g, s) {
    if (s.wm && s.wv === g.bv) return s.wm;
    const N = g.N, n2 = N * N, cap = carryCap(s.k), m = s.wm || (s.wm = new Uint8Array(n2)), q = g.wq || (g.wq = new Int32Array(n2));
    m.fill(255); let h = 0, t = 0;
    for (let y = s.y - 1; y <= s.y + s.h; y++) for (let x = s.x - 1; x <= s.x + s.w; x++) { if (x < 0 || y < 0 || x >= N || y >= N) continue; const i = y * N + x; if (g.blk[i]) continue; m[i] = 0; q[t++] = i; }
    while (h < t) {
      const n = q[h++], d = m[n]; if (d >= cap) continue;
      const x = n % N, y = (n / N) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx; if (m[ni] !== 255 || g.blk[ni]) continue;
        if (dx && dy && (g.blk[y * N + nx] || g.blk[ny * N + x])) continue;
        m[ni] = d + 1; q[t++] = ni;
      }
    }
    s.wv = g.bv; return m;
  }
  // steps from the storage map m to the nearest tile touching the rectangle (x, y, w, h); Infinity if a carrier cannot get there within the cap
  function wayTo(g, m, x, y, w, h) {
    const N = g.N; let best = 255;
    for (let yy = Math.max(0, y - 1); yy <= Math.min(N - 1, y + h); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(N - 1, x + w); xx++) {
      if (xx >= x && xx < x + w && yy >= y && yy < y + h) continue;
      const v = m[yy * N + xx]; if (v < best) best = v;
    }
    return best === 255 ? Infinity : best;
  }
  // the shortest walk from any finished storage of o to a building (or a place for one) at (x, y, w, h): Infinity when none can collect from it
  function walkReach(g, o, x, y, w, h) {
    let best = Infinity;
    for (const b of g.bl) {
      if (b.dead || b.o !== o || !b.done || !BT[b.k].store) continue;
      const dx = b.cx - (x + w / 2), dy = b.cy - (y + h / 2), R = BT[b.k].R; if (dx * dx + dy * dy > R * R) continue;          // the carriers look only at producers within R of the storage, and only walk there if the way is short enough
      const v = wayTo(g, walkMap(g, b), x, y, w, h); if (v < best) best = v;
    }
    return best;
  }
  function carrierTick(g, u) {
    const s = g.ent.get(u.b); if (!s || s.dead) { u.hp = 0; return; }
    const R = BT[s.k].R, N = g.N; u.sm = 1 + 0.1 * (s.lv - 1);
    switch (u.st) {
      case 0: {
        if ((g.tick + u.id) % 15 !== 0) return;
        // among the producers that are within walking reach, the one with the most goods per step of the way
        const m = walkMap(g, s); let best = null, bs = -1;
        for (const p of g.bl) {
          if (p.dead || p.o !== s.o || !p.done || p.out < 1 || p.rsv || p.nr > g.tick) continue;
          const dx = p.cx - s.cx, dy = p.cy - s.cy, d2 = dx * dx + dy * dy; if (d2 > R * R) continue;
          const way = wayTo(g, m, p.x, p.y, p.w, p.h); if (way === Infinity) continue;
          const sc = p.out / (way + 4); if (sc > bs || (sc === bs && best && p.id < best.id)) { bs = sc; best = p; }
        }
        if (!best) return;
        const r = pathToB(g, u, best); if (r === 0) best.nr = g.tick + 450; if (r !== 1) return;
        best.rsv = u.id; u.tg = best.id; u.st = 1; u.to = g.tick + Math.round((u.path.length / (UT.c.sp * u.sm) * 1.6 + 6) * TPS); return;
      }
      case 1: {
        const p = g.ent.get(u.tg);
        if (!p || p.dead) { u.st = 3; u.path = null; u.tg = 0; return; }
        if (g.tick > u.to) { p.rsv = 0; p.nr = g.tick + 450; u.tg = 0; u.st = 3; u.path = null; return; }        // far longer than the path was measured: give up, go home, never block the producer
        if (u.rp) { const r = pathToB(g, u, p); if (r !== 1) { if (r === 0) { p.rsv = 0; p.nr = g.tick + 450; u.st = 3; u.path = null; } return; } }
        if (follow(g, u)) { const t = Math.min(p.out, 8); p.out -= t; u.c = t; u.ct = p.ot; p.rsv = 0; u.tg = 0; u.st = 3; u.path = null; }
        return;
      }
      case 3: {
        if (!u.path || u.rp) { const r = pathToB(g, u, s); if (r === -1) return; if (r === 0) u.path = []; }
        if (follow(g, u)) { if (u.c > 0) g.rs[u.o][u.ct] += u.c; u.c = 0; u.st = 0; u.path = null; }
        return;
      }
    }
  }

  // ---- buildings: crews, shooting, training ----
  function shootTick(g, b) {
    const d = BT[b.k].shoot; if (b.cd > 0) { b.cd--; return; }
    if ((g.tick + b.id) % 4 !== 0) return;
    let best = null, bd = d[0] * d[0];
    for (const u of g.un) { if (u.o === b.o || u.hp <= 0) continue; const dx = u.x - b.cx, dy = u.y - b.cy, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = u; } }
    if (!best) return;
    b.cd = d[2]; damage(g, best, d[1] * (1 + 0.1 * (b.lv - 1)), b.o);
    if (g.fx.length < 80) g.fx.push({ x1: b.cx, y1: b.cy, x2: best.x, y2: best.y, t: 7, o: b.o });
  }
  function rallyOf(g, b) { return b.rx >= 0 ? [b.rx, b.ry] : [Math.floor(b.x + b.w / 2), Math.floor(b.y + b.h + 2)]; }
  // tiles that squads of owner o already hold: their destination, their home spot, or the tile they stand on. New squads at a rally point take a tile of their own (several squads with the same spot used to push each other around for ever)
  function claimedTiles(g, o, self) {
    const N = g.N, used = {};
    for (const v of g.un) {
      if (v === self || v.o !== o || v.hp <= 0 || UT[v.k].civ) continue;
      const x = v.dx >= 0 ? v.dx : v.hx >= 0 ? v.hx : v.x, y = v.dx >= 0 ? v.dy : v.hx >= 0 ? v.hy : v.y;
      used[Math.floor(y) * N + Math.floor(x)] = true;
    }
    return used;
  }
  function spawnSoldier(g, b, k) {
    const p = spawnPoint(g, b), u = addUnit(g, b.o, k, p[0], p[1]);
    const r = rallyOf(g, b), f = nearestFree(g, r[0], r[1], 9, claimedTiles(g, b.o, u));
    if (f) { u.dx = f[0] + 0.5; u.dy = f[1] + 0.5; u.hx = u.dx; u.hy = u.dy; }
    return u;
  }
  function trainTick(g, b) {
    if (b.todo <= 0) return;
    if (--b.q > 0) return;
    const k = b.kq || BT[b.k].train;
    const u = spawnSoldier(g, b, k);
    if (b.o === 1) { const ai = g.ai, f = nearestFree(g, ai.rally[0] + ((u.id % 5) - 2) * 2, ai.rally[1] + ((u.id % 3) - 1) * 2, 9, claimedTiles(g, 1, u)); if (f) { u.hx = f[0] + 0.5; u.hy = f[1] + 0.5; u.dx = u.hx; u.dy = u.hy; } }          // a free tile of its own for every squad, never a rock
    else g.ev.push({ k: 'squad', id: u.id, tick: g.tick });
    if (b.o === 1) { let nd = 0; for (const x of g.un) if (x.o === 1 && x.df && x.hp > 0) nd++; if (nd < (g.rules >= 10 ? Math.min(AI10[g.difficulty].def, NDEF + (g.ai.n >> 1)) : NDEF) && g.ai.n >= 1) u.df = 1; }       // after the first wave left, the next two squads (and replacements) stay home as defenders
    b.todo = 0; b.q = 0;
  }

  // ---- enemy AI: the same rules as yours. It has workers and carriers, pays real costs from its own stock and places buildings by the same placement rules ----
  // [building, earliest second, miner mode]
  const AI_PLAN = [['timber', 5], ['hunter', 25], ['miner', 45, 0], ['timber', 70], ['forester', 95], ['barracks', 110], ['miner', 85, 1], ['tower', 175, 0, 0], ['hunter', 205], ['store', 235], ['archery', 265], ['tower', 305, 0, 1], ['timber', 335], ['miner', 350, 0], ['barracks', 385], ['tower', 435, 0, 2], ['miner', 480, 0], ['armory', 520], ['archery', 540], ['tower', 590, 0, 3], ['store', 600], ['tower', 660, 0, 4], ['tower', 760, 0, 5], ['tower', 860, 0, 6], ['tower', 950, 0, 7], ['tower', 1040, 0, 8], ['tower', 1140, 0, 9]];
  // Guard towers stand in a wide ring around the enemy town center. RING = [cos, sin, radius] of the angle from the direction toward your town center: a front arc of 7 towers 19 tiles out
  // (centre, then +-22, +-44, +-65 degrees, about 7 tiles apart, so their 7.5-tile ranges overlap into one line), then three on the sides and the back, 12 tiles out. They are built in this order.
  const RING = [[1, 0, 19], [0.927, 0.375, 19], [0.927, -0.375, 19], [0.719, 0.695, 19], [0.719, -0.695, 19], [0.423, 0.906, 19], [0.423, -0.906, 19], [-0.707, 0.707, 12], [-0.707, -0.707, 12], [-1, 0, 12]];
  const WAVE_SHARE = 0.6;                              // share of the home army (without the defenders) a wave from number 4 on takes along, at least
  // rules 10, the enemy's play per difficulty. every: ticks between two trades, lots: most lots per trade, def: most squads kept at home as defenders,
  // all: share of the home army a wave takes along when it is clearly stronger than your defence, grow: more foresters, hunters, barracks and archeries (paid like yours)
  const AI10 = { easy: { every: 60, lots: 1, def: 5, all: 0.6, grow: false }, normal: { every: 60, lots: 1, def: 5, all: 0.6, grow: false }, hard: { every: 60, lots: 99, def: 5, all: 0.9, grow: true } };
  const BARTER = { short: 45, keep: 110, fill: 90 };   // it buys a good below 45, up to 90, and keeps at least 110 of the good it gives
  const NDEF = 2;                                     // squads that stay at home as defenders and are not sent on waves
  function initAI(g) {
    const E = g.tcs[1], dm = g.dm;
    const first = dm < 1 ? 330 : dm > 1 ? 230 : 270;
    const rc = [Math.round(E.cx - 8), Math.round(E.cy + 8)];
    g.ai = { slots: AI_PLAN.map(p => ({ k: p[0], at: p[1] * TPS, mode: p[2] | 0, dir: p[3] | 0, id: 0, fail: 0 })), nextWave: first * TPS, nextUp: 260 * TPS, nextRes: 0, n: 0, strong: false, heavy: 0, rally: rc, nextDef: 0, ratio: 1, plan: null };
  }
  function reachOf(g, o, cx, cy, margin) {       // is a finished storage of o close enough to collect from a building at (cx, cy)? (straight line; the AI uses walkReach, the walking distance)
    for (const b of g.bl) { if (b.dead || b.o !== o || !b.done || !BT[b.k].store) continue; const dx = b.cx - cx, dy = b.cy - cy, R = BT[b.k].R - margin; if (dx * dx + dy * dy <= R * R) return true; }
    return false;
  }
  function aiPlace(g, e) {
    const E = g.tcs[1], P = g.tcs[0], k = e.k, d = BT[k], prod = !!d.job && d.job !== 'plant';
    let best = null, bs = 1e18, pcx = 0, pcy = 0, pn = 0;
    if (k === 'store') { for (const b of g.bl) if (!b.dead && b.o === 1 && b.done && BT[b.k].prod != null) { pcx += b.cx; pcy += b.cy; pn++; } }
    if (!pn) { pcx = E.cx; pcy = E.cy; } else { pcx /= pn; pcy /= pn; }
    const vx = P.cx - E.cx, vy = P.cy - E.cy, vl = Math.sqrt(vx * vx + vy * vy) || 1;
    let tx = E.cx + vx / vl * 7, ty = E.cy + vy / vl * 7;
    let towerR = 0;
    if (k === 'tower') {      // the e.dir-th spot of the ring, rotated from the direction of your town center (kept inside the map)
      const rg = RING[e.dir % RING.length], ux = vx / vl, uy = vy / vl, c = rg[0], sn = rg[1];
      tx = Math.max(4, Math.min(g.N - 5, E.cx + (ux * c - uy * sn) * rg[2])); ty = Math.max(4, Math.min(g.N - 5, E.cy + (ux * sn + uy * c) * rg[2]));
      towerR = 6;
    }
    const R = k === 'tower' ? 27 : 22;
    for (let y = Math.max(2, Math.floor(E.cy - R)); y < Math.min(g.N - 3, E.cy + R); y++) for (let x = Math.max(2, Math.floor(E.cx - R)); x < Math.min(g.N - 3, E.cx + R); x++) {
      if (placeError(g, 1, k, x, y, true, e.mode)) continue;
      const cx = x + d.w / 2, cy = y + d.h / 2;
      let sc;
      if (prod || k === 'forester') {
        if (!reachOf(g, 1, cx, cy, 1.5) || walkReach(g, 1, x, y, d.w, d.h) > 14) continue;                 // a storage has to be reachable on foot, not just near as the crow flies
        if (k === 'miner' && countNear(g, cx, cy, d.rad, (gg, i) => gg.ter[i] === (e.mode ? ORE : ROCK)) < 2) continue;
        const dx = cx - E.cx, dy = cy - E.cy; sc = dx * dx + dy * dy - 9 * (k === 'forester' ? 0 : countNear(g, cx, cy, d.rad, k === 'timber' ? isTree : k === 'hunter' ? isWood : (gg, i) => gg.ter[i] === (e.mode ? ORE : ROCK)));
      } else if (k === 'store') { const dx = cx - pcx, dy = cy - pcy; sc = dx * dx + dy * dy; }
      else {
        const dx = cx - tx, dy = cy - ty; sc = dx * dx + dy * dy;
        if (towerR) {         // a guard tower stays close to its spot and does not crowd another tower
          if (sc > towerR * towerR) continue;
          let crowd = false; for (const b of g.bl) if (!b.dead && b.o === 1 && b.k === 'tower' && (b.cx - cx) * (b.cx - cx) + (b.cy - cy) * (b.cy - cy) < 36) { crowd = true; break; }
          if (crowd) continue;
        }
      }
      sc += hash2(x, y, g.seed) * 6;
      if (sc < bs) { bs = sc; best = [x, y]; }
    }
    return best;
  }
  // The plan above is fixed; this is what the enemy does in addition once it is running: it looks at what it is short of and builds the producer for it (a miner may be switched from stone to ore),
  // adds a storage house for new producers, and puts a surplus into more barracks / archeries. Caps grow with time, so the enemy economy keeps growing like a player's does.
  const GROW_TARGET = [150, 150, 120, 90];            // stock it aims at: timber, food, stone, ore
  function aiGrow(g) {
    const ai = g.ai, rs = g.rs[1], secs = g.tick / TPS; if (secs < 200) return;
    const mine = g.bl.filter(b => !b.dead && b.o === 1), cnt = k => { let n = 0; for (const b of mine) if (b.k === k) n++; return n; };
    const lim = (a, per, mx) => Math.min(mx, Math.floor(a + (secs - 200) / per));
    const miners = mine.filter(b => b.k === 'miner'), stoneM = miners.filter(b => !b.mode), oreM = miners.filter(b => b.mode);
    const build = (k, mode) => {
      const d = BT[k]; if (!canAfford(g, d.cost, 1)) return false;
      const e = { k, mode, dir: 0 }, p = aiPlace(g, e); if (!p) return false;
      pay(g, d.cost, 1, 1); const b = addBuilding(g, 1, k, p[0], p[1], false); if (k === 'miner') { b.mode = mode; b.ot = mode ? OR : ST; } return true;
    };
    const prods = mine.filter(b => BT[b.k].prod != null).length;
    if (cnt('store') * 3 + 3 < prods && cnt('store') < 5) { if (build('store', 0)) return; }
    // the resources it is short of, the scarcest first; the first one it can do something about gets a producer (or a miner switched over)
    const more = g.rules >= 10 && AI10[g.difficulty].grow;
    if (more && cnt('forester') * 3 < cnt('timber') && cnt('forester') < 4 && build('forester', 0)) return;          // woods for its camps
    const order = [0, 1, 2, 3].filter(i => rs[i] < GROW_TARGET[i]).sort((x, y) => rs[x] / GROW_TARGET[x] - rs[y] / GROW_TARGET[y] || x - y);
    for (const w of order) {
      if (w === TM) { if (cnt('timber') < (more ? lim(...(g.rules >= 11 ? R11.wood : [3, 120, 8])) : lim(3, 80, 12)) && build('timber', 0)) return; }
      else if (w === FD) { if (cnt('hunter') < (more ? lim(...(g.rules >= 11 ? R11.hunt : [2, 90, 9])) : lim(2, 180, 5)) && build('hunter', 0)) return; }
      else {
        const want = w === OR ? 1 : 0, from = want ? stoneM : oreM;
        if (rs[want ? ST : OR] > 100 && from.length >= 2) { const m = from.find(b => b.done && b.out === 0 && countNear(g, b.cx, b.cy, BT.miner.rad, (gg, i) => gg.ter[i] === (want ? ORE : ROCK)) >= 2); if (m) { m.mode = want; m.ot = want ? OR : ST; return; } }
        if (miners.length < lim(3, 90, 12) && build('miner', want)) return;
      }
    }
    if (more && secs > 400 && rs[0] > 100 && rs[1] > 100 && rs[2] > 80) { const k = cnt('barracks') <= cnt('archery') ? 'barracks' : 'archery'; if (cnt(k) < 5 && build(k, 0)) return; }
    if (rs[0] + rs[1] + rs[2] + rs[3] > 350) {
      if (cnt('archery') < 4 && secs > 400) { if (build('archery', 0)) return; }
      if (cnt('barracks') < 3 && secs > 600 && rs[3] > 60) { if (build('barracks', 0)) return; }
    }
  }
  // rules 9: the enemy may trade as well, at your price: what it is short of for what it has too much of
  function aiTrade(g) {
    const rs = g.rs[1]; let lo = -1, hi = -1, lv = 0.6, hv = 2;
    for (let i = 0; i < 4; i++) { const v = rs[i] / GROW_TARGET[i]; if (v < lv) { lv = v; lo = i; } if (v > hv) { hv = v; hi = i; } }
    if (lo < 0 || hi < 0) return;
    const n = Math.min(Math.floor((rs[hi] - 1.5 * GROW_TARGET[hi]) / TRADE.give), Math.ceil((GROW_TARGET[lo] - rs[lo]) / TRADE.get)); if (n > 0) trade(g, 1, hi, lo, n);
  }
  // rules 10: a good that has run short is bought with the good it has most of, a little at a time
  function aiBarter(g) {
    const p = AI10[g.difficulty]; if ((g.tick - 30) % p.every) return;
    const rs = g.rs[1]; let lo = 0, hi = 0; for (let i = 1; i < 4; i++) { if (rs[i] < rs[lo]) lo = i; if (rs[i] > rs[hi]) hi = i; }
    if (rs[lo] >= BARTER.short) return;
    const n = Math.min(p.lots, Math.floor((rs[hi] - BARTER.keep) / TRADE.give), Math.ceil((BARTER.fill - rs[lo]) / TRADE.get)); if (n > 0) trade(g, 1, hi, lo, n);
  }
  function aiTick(g) {
    const ai = g.ai, tick = g.tick, rs = g.rs[1];
    if (g.tcs[1].dead) return;
    // buildings
    if (tick % 15 === 0) {
      for (const e of ai.slots) {
        if (e.id || tick < e.at) continue;
        const d = BT[e.k]; if (!canAfford(g, d.cost, 1)) { if ((e.k === 'tower' && e.dir >= 2) || tick - e.at > 120 * TPS) continue; break; }          // a later guard tower, or anything the AI has been unable to pay for 2 minutes (ore that ran out), does not hold up the rest of the plan
        const p = aiPlace(g, e); if (!p) { e.at = ++e.fail >= 4 && e.k === 'tower' ? 1e12 : tick + 300; continue; }          // no spot (a lake, rock): a guard tower tries again, then gives that spot up
        pay(g, d.cost, 1, 1); const b = addBuilding(g, 1, e.k, p[0], p[1], false); e.id = b.id;
        if (e.k === 'miner') { b.mode = e.mode; b.ot = e.mode ? OR : ST; }
        break;
      }
    }
    if (tick % 60 === 0) { let dueNow = false; for (const e of ai.slots) if (!e.id && tick >= e.at && tick - e.at <= 120 * TPS && !(e.k === 'tower' && e.dir >= 2)) { dueNow = true; break; } if (!dueNow) aiGrow(g); }          // beyond the fixed plan: grow where it is short
    if (g.rules >= 9 && tick % 60 === 30) { if (g.rules >= 10) aiBarter(g); else aiTrade(g); }
    if (g.rules >= 9 && !ai.plan && tick >= ai.nextWave - WAVE_NOTICE) planWave(g);
    // due: a building the plan wants now and the AI cannot pay yet, so it does not spend its money on soldiers
    let due = false; for (const e of ai.slots) if (!e.id && tick >= e.at && tick - e.at <= 120 * TPS && !(e.k === 'tower' && e.dir >= 2)) { due = true; break; }
    // upgrades: now and then the least upgraded building of a kind gets its next level
    if (tick >= ai.nextUp && !due) {
      const order = ['timber', 'miner', 'hunter', 'barracks', 'archery', 'store', 'tower', 'tc'], cap = Math.min(MAXLV, 1 + Math.floor(tick / TPS / 150));
      let pick = null, ps = 1e9;          // the kind that is furthest behind (lowest average level, the order only breaks ties), then its lowest building. It used to be the first kind that had any building below the cap, so only timber camps were ever upgraded
      order.forEach((k, ki) => { let n = 0, sum = 0, low = null; for (const b of g.bl) if (!b.dead && b.o === 1 && b.done && b.k === k) { n++; sum += b.lv; if (b.lv < cap && (!low || b.lv < low.lv)) low = b; } if (low && sum / n + ki * 0.01 < ps) { ps = sum / n + ki * 0.01; pick = low; } });
      if (pick) { const c = upCost(pick); if (canAfford(g, c, 1)) { pay(g, c, 1, 1); pick.lv++; ai.nextUp = tick + Math.floor(75 * TPS / g.dm); } }
      else ai.nextUp = tick + 30 * TPS;
    }
    // repair: a damaged building is repaired at the price you would pay (80% of its cost in proportion to the missing hit points), towers and the town center first, not while it is being hit
    if (tick % 90 === 0 && !due) {
      let pick = null, ps = 1e9;
      for (const b of g.bl) { if (b.dead || b.o !== 1 || !b.done || b.hp >= b.mhp * 0.7 || tick - b.ht < 150) continue; const sc = (b.k === 'tower' || b.k === 'tc' ? 0 : 1e6) + b.hp / b.mhp; if (sc < ps) { ps = sc; pick = b; } }
      if (pick) { const c = repairCost(pick); if (canAfford(g, c, 1)) { pay(g, c, 1, 1); pick.hp = pick.mhp; } }
    }
    // armory research: one level now and then, the level cap grows with time (the AI starts later than a careful player)
    if (tick >= ai.nextRes && !due && tick % 30 === 0) {
      let arm = false; for (const b of g.bl) if (!b.dead && b.o === 1 && b.done && BT[b.k].research) { arm = true; break; }
      if (arm) {
        let fs = 0, fa = 0; for (const u of g.un) if (u.o === 1 && u.hp > 0 && !UT[u.k].civ) { if (track(u.k)) fa += figs(u); else fs += figs(u); }
        const cap = Math.min(MAXLV, Math.floor((tick / TPS - 420) / 150)), w = fs > 2 * fa ? 0 : fa > 2 * fs ? 1 : (g.rl[1][0] <= g.rl[1][1] ? 0 : 1);          // the track of the bigger part of its army first, else the lower one
        if (g.rl[1][w] < cap) { const c = rsCost(w, g.rl[1][w] + 1); if (canAfford(g, c, 1)) { pay(g, c, 1, 1); g.rl[1][w]++; ai.nextRes = tick + Math.floor(60 * TPS / g.dm); } }
      }
    }
    let prodN = 0; for (const b of g.bl) if (!b.dead && b.o === 1 && b.done && BT[b.k].prod != null) prodN++;          // the army it keeps grows with its economy (it used to stop at 26 + 3 per wave)
    // training and shooting
    for (const b of g.bl) {
      if (b.dead || b.o !== 1 || !b.done) continue;
      const d = BT[b.k];
      if (d.shoot) shootTick(g, b);
      if (!d.train) continue;
      if (b.todo > 0) { trainTick(g, b); continue; }
      if ((tick + b.id) % 30 !== 0) continue;
      let gar = 0, q = 0; for (const u of g.un) if (u.o === 1 && !UT[u.k].civ && !u.raid && u.hp > 0) gar += figs(u);       // the AI counts soldiers (figures), as before; its own army cap stays
      for (const x of g.bl) if (!x.dead && x.o === 1) q += x.todo * GSIZE;
      if (due && gar >= 3) continue;                    // save up for a building that is due
      const cap = Math.max(26 + 3 * ai.n + 2 * prodN, ai.strong ? Math.floor((3 + 2 * (ai.n + 1)) * g.dm * 1.9) + 4 : 0);
      if (gar + q >= cap) continue;
      let k = d.train;
      if (ai.strong && b.k === 'barracks' && ai.heavy < Math.ceil((5 + ai.n) / GSIZE)) k = 'k';
      else if (b.k === 'barracks' && rs[3] >= 90 && rs[1] >= 90) k = 'k';          // ore it cannot use otherwise goes into knights
      const c = squadCost(k, g); if (!canAfford(g, c, 1)) continue;
      pay(g, c, 1, 1); b.todo = 1; b.kq = k; b.q = b.qt = squadTicks(b, k); if (k === 'k') ai.heavy++;
    }
    // defenders: when a guard tower or the town center is hit, the home squads walk to the nearest of your soldiers around it; afterwards they walk home on their own (u.hx)
    if (tick % 15 === 0 && tick >= ai.nextDef) {
      let hit = null; for (const b of g.bl) if (!b.dead && b.o === 1 && b.done && (b.k === 'tower' || b.k === 'tc') && tick - b.ht < 45) { hit = b; break; }
      if (hit) {
        let near = null, nd = 17 * 17; for (const u of g.un) { if (u.o !== 0 || u.hp <= 0 || UT[u.k].civ) continue; const dx = u.x - hit.cx, dy = u.y - hit.cy, d2 = dx * dx + dy * dy; if (d2 < nd) { nd = d2; near = u; } }
        const ids = []; for (const u of g.un) if (u.o === 1 && u.df && u.hp > 0) ids.push(u.id);
        if (near && ids.length) {
          const home = ids.map(id => { const u = g.ent.get(id); return [u.hx, u.hy]; });
          moveGroup(g, ids, Math.floor(near.x), Math.floor(near.y), false);
          ids.forEach((id, i) => { const u = g.ent.get(id); u.hx = home[i][0]; u.hy = home[i][1]; });
          ai.nextDef = tick + 90;
        }
      }
    }
    // waves
    if (tick >= ai.nextWave - (ai.n >= 3 ? 30 * TPS : 0) && (tick % 15 === 0 || tick >= ai.nextWave) && waveReady(g)) launchWave(g);
  }
  const FLANK_CHANCE = 0.35, TOWER_AVOID = 11;       // avoid radius around a tower's center: its range 7.5, the 7 tiles within which raiders attack a building they pass, and the spread of a marching group
  // route of a flank wave: A* with every tile within TOWER_AVOID of one of your towers closed. Returns { target, wps } or null (no towers, or no way around them)
  function flankRoute(g, send, tc) {
    const N = g.N, towers = g.bl.filter(b => !b.dead && b.o === 0 && b.k === 'tower'); if (!towers.length) return null;
    const mask = new Uint8Array(g.blk), R2 = TOWER_AVOID * TOWER_AVOID;
    for (const t of towers) for (let y = Math.max(0, Math.floor(t.cy - TOWER_AVOID)); y <= Math.min(N - 1, Math.ceil(t.cy + TOWER_AVOID)); y++) for (let x = Math.max(0, Math.floor(t.cx - TOWER_AVOID)); x <= Math.min(N - 1, Math.ceil(t.cx + TOWER_AVOID)); x++) {
      const dx = x + 0.5 - t.cx, dy = y + 0.5 - t.cy; if (dx * dx + dy * dy <= R2) mask[y * N + x] = 1;
    }
    let sx = 0, sy = 0; for (const u of send) { sx += u.x; sy += u.y; } sx = Math.floor(sx / send.length); sy = Math.floor(sy / send.length);
    if (mask[sy * N + sx] || g.blk[sy * N + sx]) { const f = nearestFree(g, sx, sy, 5); if (!f || mask[f[1] * N + f[0]]) return null; sx = f[0]; sy = f[1]; }
    const cands = [tc]; const others = g.bl.filter(b => !b.dead && b.o === 0 && b !== tc && b.k !== 'tower');
    others.sort((p, q) => { const dp = (p.cx - sx) * (p.cx - sx) + (p.cy - sy) * (p.cy - sy), dq = (q.cx - sx) * (q.cx - sx) + (q.cy - sy) * (q.cy - sy); return dp - dq || p.id - q.id; });
    for (const o of others) { if (cands.length >= 7) break; cands.push(o); }
    for (const c of cands) {
      const direct = astar(g, sx, sy, c.x, c.y, true, c.x + c.w - 1, c.y + c.h - 1);
      const path = astar(g, sx, sy, c.x, c.y, true, c.x + c.w - 1, c.y + c.h - 1, mask);
      if (!path || !path.length || (direct && path.length > direct.length * 3 + 20)) continue;
      const wps = []; for (let i = 4; i < path.length; i += 5) wps.push([path[i] % N, (path[i] / N) | 0]);
      const last = path[path.length - 1]; if (!wps.length || wps[wps.length - 1][0] !== last % N || wps[wps.length - 1][1] !== ((last / N) | 0)) wps.push([last % N, (last / N) | 0]);
      return { target: c, wps };
    }
    return null;
  }
  // ---- the enemy's judgement of strength (what is on the map is visible to both sides: there is no fog, nothing is looked up that you could not see) ----
  const POWER = { s: 1, a: 0.85, k: 2.3 };             // fighting value of one figure of a squad
  function armyPower(g, o, homeOnly) {                 // soldiers of side o, in figures, weighted, with the armory levels counted in (+16% per level of either track)
    let sum = 0;
    for (const u of g.un) { if (u.o !== o || u.hp <= 0 || UT[u.k].civ || (homeOnly && (u.raid || u.df))) continue; sum += figs(u) * POWER[u.k] * (1 + 0.16 * g.rl[o][track(u.k)]); }
    return sum;
  }
  const squadPower = (g, u) => figs(u) * POWER[u.k] * (1 + 0.16 * g.rl[u.o][track(u.k)]), towerPower = b => (b.k === 'tc' ? 10 : 8) * (1 + 0.1 * (b.lv - 1));
  // what side o has within r tiles of a place: soldiers, towers, town center, and their fighting value (for the panel, the rules do not use it)
  function strengthAt(g, o, x, y, r) {
    const q = { n: 0, towers: 0, tc: false, power: 0 };
    for (const u of g.un) { if (u.o !== o || u.hp <= 0 || UT[u.k].civ) continue; const dx = u.x - x, dy = u.y - y; if (dx * dx + dy * dy <= r * r) { q.n += figs(u); q.power += squadPower(g, u); } }
    for (const b of g.bl) if (!b.dead && b.o === o && b.done && BT[b.k].shoot && rectDist(b, x, y) <= r) { if (b.k === 'tc') q.tc = true; else q.towers++; q.power += towerPower(b); }
    return q;
  }
  function defencePower(g) {                           // what a wave meets at your place: your soldiers, your towers (about 8 each, they shoot far) and your town center
    let n = 0; for (const b of g.bl) if (!b.dead && b.o === 0 && b.done && b.k === 'tower') n++;
    return armyPower(g, 0) + 8 * n * (1 + 0.1 * (g.tcs[0].lv - 1)) + 10;
  }
  // Is it a good time to send a wave? Waves 1-3 go on the timer as before. From wave 4 on the enemy checks what it would meet: with less than 90% of your defence it waits (up to a minute, it keeps building),
  // and with more than 180% it does not wait for the timer's last half minute. Returns true when the wave should leave now.
  const WAVE_WAIT = 60 * TPS, WAVE_MIN = 0.9, WAVE_EARLY = 1.8;
  function besieged(g) {                               // rules 10: 10 or more of your soldiers within 30 tiles of its town center
    const E = g.tcs[1]; let n = 0; for (const u of g.un) { if (u.o !== 0 || u.hp <= 0 || UT[u.k].civ) continue; const dx = u.x - E.cx, dy = u.y - E.cy; if (dx * dx + dy * dy < 900) n += figs(u); }
    return n >= 10;
  }
  // a wave that is due and has not left: 'held' = the enemy needs its army at home because yours stands at its village, 'gathering' = it waits for more soldiers; '' = not due yet
  function waveState(g) { return g.tick < g.ai.nextWave ? '' : g.rules >= 10 && g.ai.n >= 3 && besieged(g) ? 'held' : 'gathering'; }
  function waveReady(g) {
    const ai = g.ai, n = ai.n + 1; if (n < 4 || ai.force) return true;
    if (g.rules >= 10 && besieged(g)) return false;          // its army is needed at home
    const late = g.tick - ai.nextWave, pa = armyPower(g, 1, true), pd = defencePower(g);
    ai.ratio = pa / pd;
    if (late >= 0) return pa >= WAVE_MIN * pd || late >= WAVE_WAIT;
    return late >= -30 * TPS && pa >= WAVE_EARLY * pd;
  }
  // rules 9: 90 s before a wave is due the enemy decides how many squads it will send, and keeps to it within a fifth. ai.plan = { squads, size } is what the clock shows
  const WAVE_NOTICE = 90 * TPS;
  const allShare = g => g.rules >= 10 ? AI10[g.difficulty].all : 0.9;
  function planWave(g) {
    const ai = g.ai, n = ai.n + 1; let sz = Math.floor((3 + 2 * n) * g.dm * (ai.strong ? 1.9 : 1)), pool = 0, m = 0;
    for (const u of g.un) if (u.o === 1 && !UT[u.k].civ && !u.raid && !u.df && u.hp > 0) { pool += figs(u); m++; }
    for (const b of g.bl) if (!b.dead && b.o === 1 && b.done && BT[b.k].train) { m++; pool += GSIZE; }          // every barracks and archery has one more squad ready by then
    if (n >= 4) sz = Math.max(sz, Math.floor(pool * (armyPower(g, 1, true) / defencePower(g) > 1.3 ? allShare(g) : WAVE_SHARE)));
    const squads = Math.max(1, Math.min(m, Math.ceil((sz - 2) / GSIZE))); ai.plan = { squads, size: squads * GSIZE, at: g.tick };
  }
  function launchWave(g) {
    const ai = g.ai, n = ai.n + 1, dm = g.dm;
    let sz = Math.floor((3 + 2 * n) * dm * (ai.strong ? 1.9 : 1));
    const pool = [];
    for (const u of g.un) if (u.o === 1 && !UT[u.k].civ && !u.raid && !u.df && u.hp > 0) pool.push(u);
    if (n >= 4) { let pf = 0; for (const u of pool) pf += figs(u); sz = Math.max(sz, Math.floor(pf * (ai.ratio > 1.3 ? allShare(g) : WAVE_SHARE))); }       // from wave 4 on it sends most of the army it has at home, not only a fixed number
    pool.sort((a, b) => (b.k === 'k') - (a.k === 'k') || a.id - b.id);
    if (!pool.length && g.tick < ai.nextWave + 120 * TPS) return;     // no squad ready yet: the wave waits for the first one
    const send = []; let sent = 0;                                     // wave sizes are in soldiers; squads go until the size is (nearly) reached
    const most = ai.plan ? ai.plan.size * 1.2 : 1e9, least = ai.plan ? ai.plan.size * 0.88 : 0;
    for (const u of pool) { if (send.length && (sent + figs(u) > most || (sent >= sz - 2 && sent >= least))) break; send.push(u); sent += figs(u); }
    ai.n = n;
    const flankRoll = g.rng() < FLANK_CHANCE;
    let flank = false;
    if (send.length) {
      // a wave marches on your town center, mostly on the direct path. Now and then (from the second wave on, when you have towers) it takes a route that stays out of every tower's reach:
      // to the town center if there is such a way, otherwise to the building that is reachable that way; with no such route it goes direct after all
      let tb = g.tcs[0], wps = null;
      if (n >= 2 && flankRoll) { const r = flankRoute(g, send, tb); if (r) { flank = true; tb = r.target; wps = r.wps; } }
      const f = nearestFree(g, Math.floor(tb.cx), Math.floor(tb.y + tb.h), 6) || [Math.floor(tb.cx), Math.floor(tb.cy)];
      if (wps && wps.length) { const first = wps[0]; moveGroup(g, send.map(u => u.id), first[0], first[1], true); for (const u of send) { u.wp = wps.slice(1).concat([[f[0], f[1]]]); u.wi = 0; } }
      else moveGroup(g, send.map(u => u.id), f[0], f[1], true);
      for (const u of send) u.hx = -1;
      if (ai.strong) ai.heavy = 0;
    }
    g.waveLog.push({ n, strong: ai.strong, tick: g.tick, size: sent, squads: send.length, target: send.length ? 1 : 0, flank, plan: ai.plan ? ai.plan.size : 0, notice: ai.plan ? g.tick - ai.plan.at : 0 }); ai.plan = null;
    if (send.length) g.ev.push({ k: 'wave', n, strong: ai.strong, size: sent, squads: send.length, tick: g.tick, flank });     // no message for a wave with nothing to send
    // schedule the next one; a strong wave is never one of the first three
    const iv = (100 + Math.floor(g.rng() * 40)) * (dm < 1 ? 1.2 : dm > 1 ? 0.85 : 1);
    ai.nextWave = g.tick + Math.floor(iv * TPS);
    ai.strong = (n + 1) >= 4 && g.rng() < 0.34;
    ai.heavy = 0;
  }

  // ---- crowd separation: military units push each other apart a little (deterministic order, grid hashed) ----
  function separate(g) {
    const N = g.N, un = g.un, n = un.length; if (n < 2) return;
    const head = g.sh || (g.sh = new Int32Array(N * N)), nxt = g.sn && g.sn.length >= n ? g.sn : (g.sn = new Int32Array(n + 64));
    head.fill(-1);
    for (let i = 0; i < n; i++) { const u = un[i]; if (u.hp <= 0 || UT[u.k].civ) { nxt[i] = -1; continue; } const c = Math.floor(u.y) * N + Math.floor(u.x); nxt[i] = head[c]; head[c] = i; }
    for (let i = 0; i < n; i++) {
      const u = un[i]; if (u.hp <= 0 || UT[u.k].civ) continue;
      const cx = Math.floor(u.x), cy = Math.floor(u.y); let px = 0, py = 0;
      for (let yy = cy - 1; yy <= cy + 1; yy++) { if (yy < 0 || yy >= N) continue; for (let xx = cx - 1; xx <= cx + 1; xx++) {
        if (xx < 0 || xx >= N) continue;
        for (let j = head[yy * N + xx]; j >= 0; j = nxt[j]) {
          if (j === i) continue; const v = un[j], dx = u.x - v.x, dy = u.y - v.y, d2 = dx * dx + dy * dy;
          if (d2 >= 1) continue;
          if (d2 < 0.0004) { px += ((u.id & 1) ? 1 : -1) * 0.02; py += ((u.id & 2) ? 1 : -1) * 0.02; continue; }
          const d = Math.sqrt(d2), f = (1 - d) * 0.2 / d; px += dx * f; py += dy * f;
        }
      } }
      if (px !== 0 || py !== 0) {
        const nx = u.x + px, ny = u.y + py;
        if (nx >= 0 && ny >= 0 && nx < N && ny < N && !g.blk[Math.floor(ny) * N + Math.floor(nx)]) { u.x = nx; u.y = ny; }
      }
    }
  }

  // ---- tick ----
  function tick(g) {
    if (g.over) return;
    g.pbud[0] = 10; g.pbud[1] = 10;
    // saplings
    for (let k = g.sap.length - 1; k >= 0; k--) {
      const s = g.sap[k];
      if (--s.t <= 0) {
        const b = g.ent.get(s.b); if (b) b.sp--;
        if (g.ter[s.i] === SAP) { g.ter[s.i] = TREE; g.amt[s.i] = TREE_WOOD; setBlk(g, s.i); g.dirty++; }
        g.sap[k] = g.sap[g.sap.length - 1]; g.sap.pop();
      }
    }
    // buildings
    let training = 0;
    for (const b of g.bl) {
      if (b.dead) continue;
      if (!b.done) { if (--b.ct <= 0) onDone(g, b); continue; }
      const d = BT[b.k];
      if (d.crew) { const alive = b.crew.length; let n = 0; for (const id of b.crew) { const u = g.ent.get(id); if (u && u.hp > 0) n++; } if (n < alive) { b.crew = b.crew.filter(id => { const u = g.ent.get(id); return u && u.hp > 0; }); } if (b.crew.length < crewN(b)) { if (++b.rt >= 450) { b.rt = 0; spawnCrew(g, b); } } else b.rt = 0; }
      if (b.o === 0) {
        if (d.shoot) shootTick(g, b);
        if (d.train) { trainTick(g, b); if (b.auto && b.todo <= 0) { const k = BT[b.k].train, c = squadCost(k, g); if (canAfford(g, c) && (!g.sv || spare(g, c))) { pay(g, c, 1); b.todo = 1; b.kq = k; b.q = b.qt = squadTicks(b, k); } } training += b.todo; }
      }
    }
    g.trainingN = training;
    if (g.tick % 30 === 0) g.bl = g.bl.filter(b => !b.dead);
    // units
    const un = g.un;
    const n0 = un.length, off = n0 ? g.tick % n0 : 0;           // the start of the round moves every tick, so the units at the end of the list do not always get the path budget last
    for (let k = 0; k < n0; k++) {
      const u = un[(k + off) % n0]; if (u.hp <= 0) continue;
      if (u.k === 'w') workerTick(g, u); else if (u.k === 'c') carrierTick(g, u); else milTick(g, u);
    }
    separate(g);
    if (g.rules >= 9 && g.tick % 15 === 7) guards(g);
    aiTick(g);
    // sweep the dead
    let dead = false; for (let i = 0; i < un.length; i++) if (un[i].hp <= 0) { dead = true; break; }
    if (dead) {
      const keep = [];
      for (const u of un) {
        if (u.hp > 0) { keep.push(u); continue; }
        g.ent.delete(u.id);
        if (u.sl) { const a = g.slots[u.sl - 1], i = a.indexOf(u.id); if (i >= 0) a.splice(i, 1); }
        if (u.k === 'c') { for (const b of g.bl) if (b.rsv === u.id) b.rsv = 0; }
      }
      g.un = keep;
    }
    let m0 = 0, m1 = 0; for (const u of g.un) if (!UT[u.k].civ && u.hp > 0) { if (u.o === 0) m0 += figs(u); else m1 += figs(u); }
    g.milN[0] = m0; g.milN[1] = m1;
    for (let i = g.fx.length - 1; i >= 0; i--) if (--g.fx[i].t <= 0) g.fx.splice(i, 1);
    if (g.ev.length > 60) g.ev.splice(0, g.ev.length - 60);
    g.tick++;
  }

  // ---- score, ranks, replay ----
  function secs(g) { return g.tick / TPS; }
  function scoreParts(g) {
    const t = Math.floor(secs(g));
    const p = { time: t * SCORE.perSecond, kills: g.kills * SCORE.perKill, buildings: g.bkills * SCORE.perBuilding, win: g.won ? SCORE.win + Math.max(0, SCORE.winTime - t) * 2 : 0 };
    p.sub = p.time + p.kills + p.buildings + p.win; p.total = Math.round(p.sub * g.dm);
    return p;
  }
  function score(g) { return scoreParts(g).total; }
  const KC = { timber: 't', forester: 'f', hunter: 'h', miner: 'm', store: 's', barracks: 'b', archery: 'a', tower: 'w', armory: 'r' };
  const CK = {}; for (const k in KC) CK[KC[k]] = k;
  const t36 = v => (v | 0).toString(36);
  function encodeReplay(g, name) {
    const mv = g.moves.map(([t, a]) => {
      const T = t.toString(36) + ':';
      switch (a.a) {
        case 'b': return T + 'b' + KC[a.k] + t36(a.x) + ',' + t36(a.y) + (a.m ? ',1' : '');
        case 'm': return T + 'm' + t36(a.s) + ',' + t36(a.x) + ',' + t36(a.y);
        case 'y': return T + 'y' + t36(a.id) + ',' + t36(a.x) + ',' + t36(a.y);
        case 'g': return T + 'g' + t36(a.s) + ',' + t36(a.id);
        case 'c': return T + 'c' + t36(a.s);
        case 'n': return T + 'n' + t36(a.x) + ',' + t36(a.y) + ',' + a.ids.map(t36).join(',');
        case 'h': return T + 'h' + (a.on ? 1 : 0) + ',' + a.ids.map(t36).join(',');
        case 'w': return T + 'w' + (KC[a.k] || '0');
        case 'k': return T + 'k' + a.f + a.t + ',' + t36(a.n);
        case 'r': return T + 'r' + t36(a.id) + ',' + a.w;
        default: return T + a.a + t36(a.id);
      }
    });
    return 'CS' + g.rules + '.' + g.seed.toString(36) + '.' + name + '.' + g.tick.toString(36) + '.' + g.difficulty + '.' + g.size + '.' + mv.join('_');
  }
  // ---- shared by the three games (the same text sits in each sim.js): clean up pasted replay text and recognise the code of another game ----
  const GAME_ID = 'settlers', SITE = 'https://stewie-steward.github.io/', OTHERS = { settlers: ['Conquering Settlers', 'conquering-settlers/'], storm: ['Castle Storm', 'castle-storm/'], strat: ['Col Strat', 'col-strat/'] };
  // spaces, line breaks, quotes, back ticks and zero-width characters (from a chat, a mail or an issue) are dropped; so are a leading word ("Code: ...") and a trailing full stop or bracket
  function cleanReplayText(code) {
    let txt = String(code == null ? '' : code).replace(/[\s"'`\u200b-\u200d\ufeff\u2018\u2019\u201c\u201d]/g, '');
    const at = txt.search(/(CS|SC|ST)\d+\./); if (at > 0) txt = txt.slice(at);
    return txt.replace(/[,;:)\]]+$/, '');
  }
  // which game wrote this code? Settlers: CSn + 6 more parts, the 6th is the map size. Col Strat: CS1 + 7 parts, the 6th is w or l. Castle Storm: SCn + 5 parts.
  function gameOfCode(p) {
    if (/^SC\d+$/.test(p[0])) return 'storm';
    if (/^ST\d+$/.test(p[0])) return 'strat';     // Col Strat codes since its rules 2
    if (/^CS\d+$/.test(p[0])) { if (p[5] === 'w' || p[5] === 'l') return 'strat'; if (/^(small|normal|large)$/.test(p[5])) return 'settlers'; }
    return null;
  }
  // an error with a link when the code belongs to another game, else null
  function foreignCode(p) {
    const w = gameOfCode(p); if (!w || w === GAME_ID) return null;
    const o = OTHERS[w]; return { err: 'This is a ' + o[0] + ' replay code (' + p[0] + '), not a code of this game. It only plays in ' + o[0] + '.', href: SITE + o[1], hrefText: 'Open ' + o[0] };
  }
  // decodeReplayWhy(code) -> { rp } or { err }; decodeReplay(code) -> rp or null. The text is cleaned first (spaces, line breaks, quotes and back ticks from a chat or an issue are dropped).
  function decodeReplayWhy(code) {
    const txt = cleanReplayText(code);
    if (!txt) return { err: 'Paste a replay code first.' };
    const p = txt.split('.'); if (p.length === 8 && p[7] === '') p.pop();          // a full stop after the code
    const fr = foreignCode(p); if (fr) return fr;
    const m0 = /^CS(\d+)$/.exec(p[0]);
    if (!m0) return { err: 'This does not look like a replay code (it starts with ' + CODE + '., ' + txt.length + ' characters pasted, it begins "' + txt.slice(0, 12) + '").' };
    if (!knows(+m0[1])) return { err: 'This code was recorded with an older or newer version of the game (' + m0[0] + ', this one plays ' + CODE + '). Replays only run in the version they were recorded in.' };
    if (p.length !== 7) return { err: 'The code is incomplete or has a stray dot: it has ' + p.length + ' parts, it needs 7 (' + CODE + '.seed.name.end.difficulty.size.moves). Copy it again with the Copy code button.' };
    const seed = parseInt(p[1], 36), end = parseInt(p[3], 36);
    if (!isFinite(seed) || !isFinite(end)) return { err: 'The seed or the end time in the code is not readable.' };
    if (!DIFFICULTY[p[4]]) return { err: 'Unknown difficulty "' + p[4] + '" in the code.' };
    if (!SIZES[p[5]]) return { err: 'Unknown map size "' + p[5] + '" in the code.' };
    if (!/^[A-Za-z0-9]{1,12}$/.test(p[2])) return { err: 'The name in the code is not valid.' };
    const ev = [], P = v => parseInt(v, 36), B = '[0-9a-z]+', I = '(-?[0-9a-z]+)';
    const toks = p[6] ? p[6].split('_') : [];
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i]; let m;
      if ((m = new RegExp('^(' + B + '):b([a-z])' + I + ',' + I + '(,1)?$').exec(tok))) { if (!CK[m[2]]) return { err: bad(i, tok) }; const be = { a: 'b', k: CK[m[2]], x: P(m[3]), y: P(m[4]) }; if (m[5]) { if (be.k !== 'miner') return { err: bad(i, tok) }; be.m = 1; } ev.push([P(m[1]), be]); }
      else if ((m = new RegExp('^(' + B + '):m(' + B + '),' + I + ',' + I + '$').exec(tok))) ev.push([P(m[1]), { a: 'm', s: P(m[2]), x: P(m[3]), y: P(m[4]) }]);
      else if ((m = new RegExp('^(' + B + '):y(' + B + '),' + I + ',' + I + '$').exec(tok))) ev.push([P(m[1]), { a: 'y', id: P(m[2]), x: P(m[3]), y: P(m[4]) }]);
      else if ((m = new RegExp('^(' + B + '):g(' + B + '),(' + B + ')$').exec(tok))) ev.push([P(m[1]), { a: 'g', s: P(m[2]), id: P(m[3]) }]);
      else if ((m = new RegExp('^(' + B + '):c(' + B + ')$').exec(tok))) ev.push([P(m[1]), { a: 'c', s: P(m[2]) }]);
      else if ((m = new RegExp('^(' + B + '):n' + I + ',' + I + ',([0-9a-z,]+)$').exec(tok))) ev.push([P(m[1]), { a: 'n', x: P(m[2]), y: P(m[3]), ids: m[4].split(',').map(P) }]);
      else if ((m = new RegExp('^(' + B + '):r(' + B + '),([01])$').exec(tok))) ev.push([P(m[1]), { a: 'r', id: P(m[2]), w: +m[3] }]);
      else if (+m0[1] >= 9 && (m = new RegExp('^(' + B + '):k([0-3])([0-3]),(' + B + ')$').exec(tok))) ev.push([P(m[1]), { a: 'k', f: +m[2], t: +m[3], n: P(m[4]) }]);
      else if (+m0[1] >= 11 && (m = new RegExp('^(' + B + '):h([01]),([0-9a-z,]+)$').exec(tok))) ev.push([P(m[1]), { a: 'h', ids: m[3].split(',').map(P), on: +m[2] }]);
      else if (+m0[1] >= 11 && (m = new RegExp('^(' + B + '):w([a-z0])$').exec(tok))) { if (m[2] !== '0' && !CK[m[2]]) return { err: bad(i, tok) }; ev.push([P(m[1]), { a: 'w', k: m[2] === '0' ? '' : CK[m[2]] }]); }
      else if ((m = new RegExp('^(' + B + '):([doteuxz])(' + B + ')$').exec(tok))) ev.push([P(m[1]), { a: m[2], id: P(m[3]) }]);
      else return { err: bad(i, tok) };
    }
    function bad(i, tok) { return 'Move ' + (i + 1) + ' of ' + toks.length + ' ("' + tok.slice(0, 24) + '") is not readable' + (i === toks.length - 1 ? ' - the code may have been cut off at the end, copy it again.' : '.'); }
    return { rp: { rules: +m0[1], seed, end, name: p[2], difficulty: p[4], size: p[5], events: ev } };
  }
  function decodeReplay(code) { const r = decodeReplayWhy(code); return r.rp || null; }
  function newReplay(rp) { return { rp, g: newGame({ rules: rp.rules, seed: rp.seed, difficulty: rp.difficulty, size: rp.size }), next: 0 }; }
  function replayTick(r) {
    const g = r.g, ev = r.rp.events;
    if (g.over || g.tick >= r.rp.end) return false;
    while (r.next < ev.length && ev[r.next][0] <= g.tick) apply(g, ev[r.next++][1]);
    tick(g);
    return !g.over && g.tick < r.rp.end;
  }
  function hash(g) {
    let h = 0; const add = v => { h = (Math.imul(h, 31) + Math.round(v * 1000)) | 0; };
    add(g.tick); for (let i = 0; i < 4; i++) { add(g.rs[0][i]); add(g.rs[1][i]); } add(g.kills); add(g.bkills); for (let i = 0; i < 2; i++) { add(g.rl[i][0]); add(g.rl[i][1]); }
    for (const u of g.un) { add(u.x); add(u.y); add(u.hp); add(u.sl); }
    for (const b of g.bl) if (!b.dead) { add(b.x); add(b.y); add(b.hp); add(b.out); add(b.lv); add(b.todo); add(b.auto); }
    return h;
  }

  const RANKS = [{ name: 'Emperor', stars: 4 }, { name: 'Duke', stars: 3 }, { name: 'Settler', stars: 2 }];
  const rankOf = place => place === 1 ? RANKS[0] : place <= 3 ? RANKS[1] : RANKS[2];
  const unitsOf = (g, o) => g.un.filter(u => u.o === o && !UT[u.k].civ);

  const api = { RULES, KNOWN, knows, R11, TRADE, GUARD_R, GUARD_SEE, VERSION, TPS, DT, SIZES, DIFFICULTY, RNAME, GSIZE, figs, GRASS, WATER, ROCK, ORE, TREE, SAP, TREE_WOOD, SCORE, BT, BORDER, UT, START_RES,
    newGame, tick, act, apply, placeError, blockedBy, resNear, workState, strengthAt, squadPower, waveState, canAfford, moveGroup, scoreParts, score, secs, waveReady, armyPower, defencePower, encodeReplay, decodeReplay, decodeReplayWhy, CODE, newReplay, replayTick, hash, rankOf, RANKS,
    mulberry32, rectDist, unitsOf, rallyOf, astar, nearestFree, addBuilding, addUnit, connected, nearestEnemyBuilding, setBlk,
    MAXLV, WOOD_MIN, RESEARCH, rsCost, RS_DMG, RS_ARM, track, woodMap, isWood, upCost, repairCost, unitTicks, squadTicks, squadCost, slotIds, squadIds, bmult, lvMul, setSlot, reachOf, walkReach, walkMap, carryCap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof self !== 'undefined' ? self : this);
