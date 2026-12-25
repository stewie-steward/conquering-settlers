/* The painted art styles: a blended, painted landscape with forests, cliffs and weather. One renderer, three looks (Painted, Samurai, Future samurai),
   each a picture set plus the colours in THEMES. Render-only, reads the game state and never changes it. */
(function (root) {
  const P = root.Paint, F = root.Figures;
  const BK = ['tc', 'tower', 'timber', 'miner', 'hunter', 'forester', 'store', 'barracks', 'archery', 'armory'];
  const TEX = ['grass', 'grass2', 'meadow', 'forest', 'dirt', 'sand', 'gravel', 'water'];
  const TREES = ['oak', 'beech', 'linden', 'birch', 'pine', 'pines'], CRAGS = ['crag1', 'crag2', 'crag3'];
  const PROPS = [...TREES, ...CRAGS, 'boulder1', 'boulder2', 'ore1', 'ore2', 'sap', 'bush1', 'bush2', 'fern', 'tuft', 'flowers1', 'flowers2', 'stump', 'log', 'shrooms', 'pebbles'];
  const names = [...TEX.map(t => 'g_' + t), ...PROPS];
  for (const t of ['p', 'e']) { for (const k of BK) names.push(k + '_' + t); for (const k of 'wcsak') names.push('u' + k + '_' + t); }
  // Every look uses the same picture names in its own folder; THEMES holds what differs besides the pictures.
  const BASE = {
    ground: '#5d8f35', sun: [255, 246, 176, .1], shade: [4, 36, 12, .16], wood: [11, 42, 18, .45], stone: [14, 18, 8, .4],
    shore: [30, 58, 18, .35], bank: [58, 42, 16, .55], shallow: [127, 224, 216, .42], foam: [233, 251, 255], soft: .05, deep: [2, 24, 44, .42],
    cast: '#0a1430', glint: '#ffe27a', ripple: '230,252,255', cloud: [8, 20, 46], clouds: .2,
    grade: [[0, 'rgba(255,214,120,.20)'], [.45, 'rgba(255,214,120,.04)'], [1, 'rgba(30,40,110,.16)']], vignette: 'rgba(10,8,20,.46)',
    // drawn width of each building in tiles: one scale for all, a little roof over the plot, the town centre is the biggest and the tower the tallest after it
    wide: { tc: 3.6, tower: 1.15, timber: 2.3, miner: 2.2, hunter: 2.2, forester: 2.2, store: 2.35, barracks: 3.3, archery: 3.35, armory: 2.95 },
    steel: [['rgba(255,255,255,.30)', 'rgba(255,255,255,.92)', false], ['rgba(255,255,255,.30)', 'rgba(255,255,255,.92)', false]], forge: '#ff9a2a', smoke: ['tc', 'hunter', 'armory'], glow: null,
    shot: 'arrow', team: ['#7fc8ff', '#ff6a4a'], halo: 0, puff: [['#9fd0ff', '#3b82f6', '#ffffff'], ['#ff7a4a', '#c22a1c', '#7a1a12']], birds: true, drift: null, motes: null, drones: false
  };
  const THEMES = {
    painted: Object.assign({}, BASE, { dir: 'painted/' }),
    samurai: Object.assign({}, BASE, {
      dir: 'samurai/', rim: ['#eaf4ff', '#ffb9a0'], ground: '#5f8a3a', sun: [255, 226, 150, .12], shade: [10, 34, 16, .18], shallow: [120, 214, 184, .38], deep: [4, 34, 40, .45], glint: '#ffd76a',
      grade: [[0, 'rgba(255,190,110,.24)'], [.5, 'rgba(255,170,90,.05)'], [1, 'rgba(70,30,90,.18)']], vignette: 'rgba(18,8,12,.5)',
      wide: { tc: 3.75, tower: 1.6, timber: 2.3, miner: 2.15, hunter: 2.2, forester: 2.2, store: 2.3, barracks: 3.5, archery: 3.25, armory: 2.85 }, smoke: ['tc', 'hunter', 'timber', 'armory'],
      drift: { n: 26, c: ['#ffd1dc', '#ffc0cf', '#fbe3e8', '#ff9fb6'], leaf: ['#e0582a', '#c93a1e', '#f0a03a'] }
    }),
    future: Object.assign({}, BASE, {
      dir: 'future/', ground: '#22403a', sun: [150, 220, 255, .06], shade: [0, 10, 20, .2], wood: [2, 14, 16, .5], stone: [6, 8, 14, .45],
      shore: [10, 30, 34, .35], bank: [20, 24, 34, .5], shallow: [60, 210, 240, .34], foam: [120, 230, 255, .35], soft: .06, deep: [0, 6, 24, .5],
      cast: '#02040e', glint: '#ffc23a', ripple: '150,240,255', cloud: [2, 4, 18], clouds: .24,
      grade: [[0, 'rgba(90,150,255,.14)'], [.5, 'rgba(40,20,90,.08)'], [1, 'rgba(120,20,90,.18)']], vignette: 'rgba(2,4,16,.58)',
      wide: { tc: 3.65, tower: 1.6, timber: 2.25, miner: 2.1, hunter: 2.25, forester: 2.2, store: 2.15, barracks: 3.4, archery: 3.4, armory: 3.05 },
      steel: [['rgba(47,208,224,.7)', '#e6fdff', true], ['rgba(255,42,74,.7)', '#ffd9de', true]], forge: '#3ae8ff', smoke: ['armory'], glow: ['#5ff3ff', '#ff3a5a'],
      shot: 'bolt', team: ['#5ff3ff', '#ff2a4a'], halo: .42, rim: [null, '#ff7f90'], puff: [['#bffaff', '#5ff3ff', '#ffffff'], ['#ff4a6a', '#c0102a', '#20060c']], birds: false, drones: true,
      drift: { n: 14, c: ['#ffb8d8', '#ff9ccc', '#f7d6ff'] }, motes: { n: 34, c: ['#5ff3ff', '#a8fbff', '#7cffd4'] }
    })
  };
  let TH = THEMES.painted;
  const loaded = new Set();
  let last = 0, lastGame = null, lastTheme = TH;
  const parts = P.Particles(500), cache = new Map(), black = new Map(), mem = new Map(), bmem = new Map();
  const img = n => P.get(TH.dir + n);

  const has = k => !!THEMES[k];
  // choose a look (default Painted) and start loading its pictures
  function load(k) {
    TH = THEMES[k] || THEMES.painted;
    if (!loaded.has(TH.dir)) { loaded.add(TH.dir); P.load('assets/', names.map(n => TH.dir + n)); F.load('assets/', TH.dir.slice(0, -1)); }
  }
  const ready = k => { load(k); return TEX.every(t => img('g_' + t)) && !!(img('oak') && img('crag1') && img('tc_p') && img('uw_p')); };

  // a picture scaled once to the size it is drawn at (sharper and much cheaper than scaling every frame)
  function scaled(name, maxW, maxH, dpr) {
    const im = img(name); if (!im) return null;
    const s = Math.min(maxW / im.width, maxH / im.height), w = Math.max(1, Math.round(im.width * s * dpr)), h = Math.max(1, Math.round(im.height * s * dpr)), key = TH.dir + name + ':' + w;
    let e = cache.get(key);
    if (!e) {
      let src = im, sw = im.width, sh = im.height;
      while (sw > w * 2) { const c = document.createElement('canvas'); c.width = sw >> 1; c.height = sh >> 1; c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
      e = document.createElement('canvas'); e.width = w; e.height = h; const g = e.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
      e.key = key;
      if (cache.size > 700) { cache.clear(); black.clear(); }
      cache.set(key, e);
    }
    return e;
  }
  // bottom centre at (x, y)
  function put(ctx, name, x, y, maxW, maxH, dpr, flip) {
    const c = scaled(name, maxW, maxH, dpr); if (!c) return 0;
    const w = c.width / dpr, h = c.height / dpr;
    if (flip) { ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); ctx.drawImage(c, -w / 2, -h, w, h); ctx.restore(); } else ctx.drawImage(c, x - w / 2, y - h, w, h);
    return h;
  }
  // the long shadow of a standing picture: its black outline, laid on the ground towards the upper right
  function cast(ctx, name, x, y, maxW, maxH, dpr, flip, alpha) {
    const c = scaled(name, maxW, maxH, dpr); if (!c) return;
    let s = black.get(c.key);
    if (!s) {
      s = document.createElement('canvas'); s.width = c.width; s.height = c.height;
      const g = s.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = TH.cast; g.fillRect(0, 0, c.width, c.height);
      black.set(c.key, s);
    }
    const w = c.width / dpr, h = c.height / dpr;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.transform(1, 0, -.42, .26, 0, 0); if (flip) ctx.scale(-1, 1); ctx.drawImage(s, -w / 2, -h, w, h); ctx.restore();
  }

  // ---------- value noise for soft, irregular borders ----------
  const rnd = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function noise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = rnd(xi, yi, s), b = rnd(xi + 1, yi, s), c = rnd(xi, yi + 1, s), d = rnd(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ---------- the ground, painted in blocks of 8 x 8 tiles at a fixed resolution and kept ----------
  const CH = 8, TP = 40, ground = new Map(), texes = new Map();
  let tmp = null, msk = null;
  function paths(g) {
    // worn tracks from every finished building to its town centre (only looks, the game knows nothing about them)
    const tcs = g.bl.filter(b => !b.dead && b.k === 'tc'), out = [];
    for (const b of g.bl) {
      if (b.dead || b.k === 'tc' || !b.done) continue;
      let t = null, best = 1e9; for (const c of tcs) if (c.o === b.o) { const d = Math.hypot(c.cx - b.cx, c.cy - b.cy); if (d < best) { best = d; t = c; } }
      if (!t || best > 16) continue;
      const x0 = b.cx, y0 = b.y + b.h + .25, x1 = t.cx, y1 = t.y + t.h + .2, L = Math.hypot(x1 - x0, y1 - y0), bend = (rnd(b.x, b.y, 7) - .5) * L * .45;
      const mx = (x0 + x1) / 2 - (y1 - y0) / (L || 1) * bend, my = (y0 + y1) / 2 + (x1 - x0) / (L || 1) * bend, pts = [], n = Math.max(3, Math.round(L * 1.2));
      for (let i = 0; i <= n; i++) { const k = i / n, a = 1 - k; pts.push([a * a * x0 + 2 * a * k * mx + k * k * x1, a * a * y0 + 2 * a * k * my + k * k * y1]); }
      out.push(pts);
    }
    return out;
  }
  function segDist(px, py, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - a[0] - dx * k, py - a[1] - dy * k); }

  function paintBlock(g, S, bx, by, roads) {
    const N = g.N, ter = g.ter, size = CH * TP, c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d'), ox = bx * CH, oy = by * CH;
    if (!tmp) { tmp = document.createElement('canvas'); tmp.width = tmp.height = size; msk = document.createElement('canvas'); }
    const tctx = tmp.getContext('2d');
    const at = (x, y) => ter[Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x))];
    // share of a terrain around a point (tile coordinates), smooth between tile centres
    const field = (wx, wy, is) => { const fx = wx - .5, fy = wy - .5, x = Math.floor(fx), y = Math.floor(fy), u = fx - x, v = fy - y;
      return (is(at(x, y)) * (1 - u) + is(at(x + 1, y)) * u) * (1 - v) + (is(at(x, y + 1)) * (1 - u) + is(at(x + 1, y + 1)) * u) * v; };
    // a texture scaled once to block pixels, so filling with it needs no resampling
    const texture = (tex, tiles) => { const k = TH.dir + tex + tiles; let t = texes.get(k);
      if (!t) { t = document.createElement('canvas'); t.width = t.height = TP * tiles; t.getContext('2d').drawImage(img('g_' + tex), 0, 0, t.width, t.height); texes.set(k, t); }
      return t; };
    const fill = (c2, tex, tiles, x, y, w, h) => { const t = texture(tex, tiles), dx = -((ox * TP) % t.width), dy = -((oy * TP) % t.height);
      c2.save(); c2.translate(dx, dy); c2.fillStyle = c2.createPattern(t, 'repeat'); c2.fillRect(x - dx, y - dy, w, h); c2.restore(); };
    // a mask at R samples per tile: px(x, y) in tile coordinates returns [r, g, b, a] or null
    function mask(px, R) {
      const M = CH * R + 2; msk.width = msk.height = M;
      const m = msk.getContext('2d'), im = m.createImageData(M, M), d = im.data; let i0 = M, i1 = -1, j0 = M, j1 = -1;
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const q = px(ox + (i - .5) / R, oy + (j - .5) / R); if (!q || q[3] <= .004) continue;
        const k = (j * M + i) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = q[3] >= 1 ? 255 : q[3] * 255 | 0;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      }
      if (i1 < 0) return null;
      m.putImageData(im, 0, 0);
      const k = TP / R, x = Math.max(0, Math.floor((i0 - 2) * k)), y = Math.max(0, Math.floor((j0 - 2) * k));
      return { draw: c2 => c2.drawImage(msk, -k, -k, M * k, M * k), x, y, w: Math.min(size, Math.ceil((i1 + 1) * k)) - x, h: Math.min(size, Math.ceil((j1 + 1) * k)) - y };
    }
    // lay one texture over the block, where alpha(x, y) says so
    function layer(tex, tiles, alpha, res) {
      const b = mask((x, y) => { const a = alpha(x, y); return a > .004 ? [0, 0, 0, a] : null; }, res || 8);
      if (!b || b.w <= 0 || b.h <= 0) return;
      tctx.globalCompositeOperation = 'source-over'; tctx.clearRect(b.x, b.y, b.w, b.h);
      tctx.save(); tctx.beginPath(); tctx.rect(b.x, b.y, b.w, b.h); tctx.clip(); b.draw(tctx);
      tctx.globalCompositeOperation = 'source-in'; fill(tctx, tex, tiles, b.x, b.y, b.w, b.h); tctx.restore();
      ctx.drawImage(tmp, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
    }
    // a plain colour wash
    function tint(px, res) { const b = mask(px, res || 8); if (b) b.draw(ctx); }
    const flat = (rgb, alpha, res) => tint((x, y) => { const a = alpha(x, y); return a > .004 ? [rgb[0], rgb[1], rgb[2], a] : null; }, res);
    // put colour q over colour p (both [r, g, b, a])
    const over = (p, rgb, a) => { if (a <= .004) return p; if (!p) return [rgb[0], rgb[1], rgb[2], a]; const o = a + p[3] * (1 - a), k = p[3] * (1 - a); return [(rgb[0] * a + p[0] * k) / o, (rgb[1] * a + p[1] * k) / o, (rgb[2] * a + p[2] * k) / o, o]; };
    const wob = (x, y, s, amp) => [x + (noise(x * 1.4, y * 1.4, s) - .5) * amp, y + (noise(x * 1.4, y * 1.4, s + 1) - .5) * amp];
    const around = (is, r) => { for (let y = oy - r; y < oy + CH + r; y++) for (let x = ox - r; x < ox + CH + r; x++) if (is(at(x, y))) return true; return false; };

    const C = TH, rgb = q => [q[0], q[1], q[2]];
    ctx.fillStyle = C.ground; ctx.fillRect(0, 0, size, size);
    fill(ctx, 'grass', 6, 0, 0, size, size);
    layer('grass2', 5, (x, y) => smooth(.52, .68, noise(x / 6.5, y / 6.5, 11) * .75 + noise(x / 2, y / 2, 12) * .25) * .95);
    layer('meadow', 6, (x, y) => smooth(.6, .76, noise(x / 8, y / 8, 21) * .75 + noise(x / 2.2, y / 2.2, 22) * .25) * .9);
    flat(rgb(C.sun), (x, y) => smooth(.55, .85, noise(x / 11, y / 11, 31)) * C.sun[3], 2);
    flat(rgb(C.shade), (x, y) => smooth(.55, .85, noise(x / 9, y / 9, 33)) * C.shade[3], 2);

    const isWood = t => +(t === S.TREE || t === S.SAP), isStone = t => +(t === S.ROCK || t === S.ORE), isWet = t => +(t === S.WATER);
    if (around(isWood, 2)) {
      flat(rgb(C.wood), (x, y) => { const [a, b] = wob(x, y, 40, .9); return smooth(.05, .7, field(a, b, isWood)) * C.wood[3]; }, 5);
      layer('forest', 4, (x, y) => { const [a, b] = wob(x, y, 41, 1.1); return smooth(.3, .62, field(a, b, isWood)) * .92; });
    }
    // trampled earth: around buildings and along the tracks between them
    const near = g.bl.filter(b => !b.dead && b.x < ox + CH + 3 && b.x + b.w > ox - 3 && b.y < oy + CH + 3 && b.y + b.h > oy - 3);
    const segs = []; for (const pts of roads) for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (Math.max(a[0], b[0]) > ox - 1 && Math.min(a[0], b[0]) < ox + CH + 1 && Math.max(a[1], b[1]) > oy - 1 && Math.min(a[1], b[1]) < oy + CH + 1) segs.push([a, b]); }
    if (near.length || segs.length) layer('dirt', 4, (x, y) => {
      const n = (noise(x * 2.3, y * 2.3, 51) - .5) * .55; let v = 0;
      for (const b of near) { const dx = (x - b.cx) / (b.w * .72 + .25), dy = (y - (b.y + b.h * .75)) / (b.h * .5 + .35); v = Math.max(v, smooth(1.25, .7, Math.hypot(dx, dy) + n)); }
      for (const s of segs) if (v < 1) v = Math.max(v, smooth(.62, .18, segDist(x, y, s[0], s[1]) + n * .8) * .93);
      return v;
    }, 10);
    if (around(isStone, 2)) {
      flat(rgb(C.stone), (x, y) => { const [a, b] = wob(x, y, 60, .9); return smooth(.04, .6, field(a, b, isStone)) * C.stone[3]; }, 5);
      layer('gravel', 4, (x, y) => { const [a, b] = wob(x, y, 61, 1.1); return smooth(.28, .55, field(a, b, isStone)); });
    }
    if (around(isWet, 2)) {
      const seen = new Map(), wf = (x, y) => { const k = Math.round(x * 24) * 100000 + Math.round(y * 24); let f = seen.get(k); if (f === undefined) { const [a, b] = wob(x, y, 70, .85); seen.set(k, f = field(a, b, isWet)); } return f; };
      flat(rgb(C.shore), (x, y) => smooth(.02, .22, wf(x, y)) * C.shore[3], 6);
      layer('sand', 4, (x, y) => smooth(.14, .3, wf(x, y)), 12);
      const e = C.soft || 0;            // a soft water edge: a hard one shows the steps of the mask
      flat(rgb(C.bank), (x, y) => { const f = wf(x, y); return smooth(.36 - e, .46, f) * (1 - smooth(.47 - e, .5 + e, f)) * C.bank[3]; }, 12);
      layer('water', 5, (x, y) => smooth(.46 - e, .52 + e, wf(x, y)), 12);
      tint((x, y) => {                 // turquoise shallows, a line of foam, dark depths
        const f = wf(x, y); if (f < .45 - e) return null;
        let q = over(null, C.shallow, smooth(.46 - e, .52 + e, f) * (1 - smooth(.6, .92, f)) * C.shallow[3]);
        q = over(q, C.foam, smooth(.43, .5, f) * (1 - smooth(.54, .66, f)) * (.35 + noise(x * 4, y * 4, 71) * .6) * (C.foam[3] === undefined ? 1 : C.foam[3]));
        if (f > .6) { let d = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) d += field(x + dx * .9, y + dy * .9, isWet); q = over(q, C.deep, smooth(.82, 1, d / 9) * C.deep[3] * smooth(.6, .8, f)); }
        return q;
      }, 12);
    }

    // little things in the grass, then the shadows of woods and rocks
    const occ = (x, y) => g.occ[y * N + x];
    for (let y = oy - 1; y <= oy + CH; y++) for (let x = ox - 1; x <= ox + CH; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N || ter[y * N + x] !== S.GRASS || occ(x, y)) continue;
      const px = (x - ox + .15 + rnd(x, y, 80) * .7) * TP, py = (y - oy + .35 + rnd(x, y, 81) * .65) * TP, r = rnd(x, y, 82), flip = rnd(x, y, 83) < .5;
      const edge = isWood(at(x - 1, y)) || isWood(at(x + 1, y)) || isWood(at(x, y - 1)) || isWood(at(x, y + 1)), shore = isWet(at(x - 1, y)) || isWet(at(x + 1, y)) || isWet(at(x, y - 1)) || isWet(at(x, y + 1));
      const deco = (n, w, h) => { P.shadow(ctx, px + w * .1, py - h * .08, w * .34, h * .12, .45); put(ctx, n, px, py, w, h, 1, flip); };
      if (edge && r < .45) deco(r < .15 ? 'bush1' : r < .22 ? 'bush2' : r < .36 ? 'fern' : r < .4 ? 'shrooms' : r < .43 ? 'log' : 'stump', TP * .72, TP * .6);
      else if (shore && r < .25) deco(r < .15 ? 'tuft' : 'pebbles', TP * .55, TP * .45);
      else if (r < .2) deco('tuft', TP * .42, TP * .34);
      else if (r < .26) deco(r < .23 ? 'flowers1' : 'flowers2', TP * .52, TP * .42);
      else if (r < .28) deco('pebbles', TP * .46, TP * .3);
      else if (r < .295) deco(r < .287 ? 'bush1' : 'bush2', TP * .7, TP * .6);
      else if (r < .3) deco('stump', TP * .6, TP * .48);
    }
    for (let y = oy - 1; y <= oy + CH + 2; y++) for (let x = ox - 4; x <= ox + CH; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      for (const q of objects(g, S, x, y)) cast(ctx, q.n, (q.x - ox) * TP, (q.y - oy) * TP - TP * .12, q.w * TP, q.h * TP, 1, q.f, .34);
    }
    return c;
  }

  // what stands on a tile: trees, saplings, rocks and ore (position and size in tiles)
  const memo = new Map();
  let ahead = 0;
  function objects(g, S, x, y) {
    const N = g.N, i = y * N + x, t = g.ter[i];
    if (t !== S.TREE && t !== S.SAP && t !== S.ROCK && t !== S.ORE) return NONE;
    const is = (a, b) => (a < 0 || b < 0 || a >= N || b >= N) ? 1 : +(t === S.TREE ? g.ter[b * N + a] === S.TREE : (g.ter[b * N + a] === S.ROCK || g.ter[b * N + a] === S.ORE));
    const sur = is(x - 1, y) + is(x + 1, y) + is(x, y - 1) + is(x, y + 1), key = i * 64 + t * 8 + sur;
    let o = memo.get(key);
    if (o) return o;
    const r = k => rnd(x, y, 90 + k), cx = x + .5 + (r(1) - .5) * .42, cy = y + .92 + (r(2) - .5) * .3, f = r(3) < .5;
    if (t === S.SAP) o = [{ n: 'sap', x: cx, y: cy - .1, w: .8, h: .85, f }];
    else if (t === S.TREE) {
      const pine = noise(x / 5, y / 5, 95) > .55, kind = k => pine ? (r(k) < .5 ? 'pine' : r(k) < .82 ? 'pines' : 'birch') : TREES[r(k) * 4.6 | 0] || 'oak', s = .9 + r(4) * .28;
      o = [{ n: kind(5), x: cx, y: cy, w: 1.75 * s, h: 2.0 * s, f }];
      if (sur >= 3) o.push({ n: kind(6), x: x + (r(7) < .5 ? .05 : .95), y: y + .45 + r(8) * .2, w: 1.35, h: 1.6, f: !f });
    } else if (t === S.ORE) o = [{ n: r(5) < .5 ? 'ore1' : 'ore2', x: cx, y: cy + .04, w: 1.5, h: 1.45, f, ore: true }];
    else if (sur === 4) o = [{ n: CRAGS[r(5) * 3 | 0], x: cx, y: cy + .12, w: 2.1 + r(6) * .5, h: 2.3 + r(7) * .5, f }];
    else if (sur >= 2) o = [{ n: r(5) < .65 ? CRAGS[r(6) * 3 | 0] : 'boulder1', x: cx, y: cy + .05, w: 1.6, h: 1.55, f }];
    else o = [{ n: r(5) < .6 ? 'boulder1' : 'boulder2', x: cx, y: cy, w: 1.3, h: 1.1, f }];
    if (memo.size > 30000) memo.clear();
    memo.set(key, o);
    return o;
  }
  const NONE = [];

  function terrain(ctx, g, S, v, x0, y0, x1, y1) {
    if (g !== lastGame) { lastGame = g; mem.clear(); bmem.clear(); fallen.length = 0; parts.clear(); ground.clear(); memo.clear(); }
    if (TH !== lastTheme) { lastTheme = TH; ground.clear(); texes.clear(); cache.clear(); black.clear(); parts.clear(); }
    const { T, sx, sy } = v, N = g.N, ter = g.ter, roads = paths(g);
    let painted = 0; const t0 = performance.now();
    for (let by = Math.floor(y0 / CH); by <= Math.floor(y1 / CH); by++) for (let bx = Math.floor(x0 / CH); bx <= Math.floor(x1 / CH); bx++) {
      let sig = 7;                       // terrain and buildings in and around the block
      for (let y = Math.max(0, by * CH - 1); y <= Math.min(N - 1, by * CH + CH + 2); y++) for (let x = Math.max(0, bx * CH - 4); x <= Math.min(N - 1, bx * CH + CH); x++) sig = (Math.imul(sig, 31) + ter[y * N + x]) | 0;
      for (const b of g.bl) if (!b.dead && b.x > bx * CH - 20 && b.x < bx * CH + 28 && b.y > by * CH - 20 && b.y < by * CH + 28) sig = (Math.imul(sig, 31) + b.id * 2 + (b.done ? 1 : 0)) | 0;
      const key = bx + ':' + by;
      let e = ground.get(key);
      // repaint a changed block at once; if many change together, keep the old picture for a frame
      if (!e || (e.sig !== sig && (painted < 2 || performance.now() - t0 < 24))) {
        ground.delete(key); ground.set(key, e = { sig, c: paintBlock(g, S, bx, by, roads) }); painted++;
        const room = Math.max(70, (Math.floor(x1 / CH) - Math.floor(x0 / CH) + 3) * (Math.floor(y1 / CH) - Math.floor(y0 / CH) + 3));       // never fewer than are in view
        while (ground.size > room) ground.delete(ground.keys().next().value);
      }
      else { ground.delete(key); ground.set(key, e); }
      const w = Math.min(CH, N - bx * CH), h = Math.min(CH, N - by * CH);
      ctx.drawImage(e.c, 0, 0, w * TP, h * TP, sx(bx * CH), sy(by * CH), w * T + .7, h * T + .7);
    }
    if (!painted && performance.now() - ahead > 120) {          // one block just outside the view, so scrolling finds it ready
      const last = Math.floor((N - 1) / CH), ax = Math.max(0, Math.floor(x0 / CH) - 1), bx1 = Math.min(last, Math.floor(x1 / CH) + 1), ay = Math.max(0, Math.floor(y0 / CH) - 1), by1 = Math.min(last, Math.floor(y1 / CH) + 1);
      find: for (let by = ay; by <= by1; by++) for (let bx = ax; bx <= bx1; bx++) if (!ground.has(bx + ':' + by)) {
        ground.set(bx + ':' + by, { sig: -1, c: paintBlock(g, S, bx, by, roads) }); ahead = performance.now(); break find;
      }
    }
  }

  // size of a building in tiles as drawn, and how far its foot stands above the lower edge of the plot (low halls stand in the middle of theirs)
  function dims(b) {
    const im = img(b.k + look(b.o)), w = TH.wide[b.k] || b.w * 1.1; if (!im) return { w, h: b.h, foot: 0 };
    const h = w * im.height / im.width; return { w, h, foot: Math.max(0, Math.min(.4, (b.h - h) * .4)) };
  }
  const topOf = b => { const d = dims(b); return b.y + b.h - d.foot - d.h; };          // the map row of its roof top

  // everything that stands up, back to front: woods, rocks, buildings and people
  function scene(ctx, g, S, v, x0, y0, x1, y1, bs, us, drawBuilding, drawUnit) {
    const { T, sx, sy, dpr } = v, N = g.N, list = []; G = g; SIM = S; tick++;
    const clock = performance.now() / 1000; step = Math.min(.05, clock - clockWas || .016); clockWas = clock;
    for (let y = y0; y <= Math.min(N - 1, y1 + 2); y++) for (let x = x0; x <= x1; x++) for (const q of objects(g, S, x, y)) list.push({ y: q.y, q });
    for (const b of bs) list.push({ y: b.y + b.h - .05, b });
    for (const u of us) list.push({ y: u.y + .3, u });
    for (const q of fallen) list.push({ y: q.y + .28, q0: q });
    list.sort((a, b) => a.y - b.y);
    const now = performance.now() / 1000;
    // whatever stands in front of a person turns see-through, so nobody gets lost behind a tree or a roof
    const cells = new Set(), fighters = new Set(); for (const u of us) { const k = Math.round(u.x * 2) + ':' + Math.round(u.y * 2); cells.add(k); if (!S.UT[u.k].civ) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) fighters.add((Math.round(u.x * 2) + a) + ':' + (Math.round(u.y * 2) + b)); }
    const huts = bs.map(b => [b.x + .15, b.x + b.w - .15, topOf(b) + .3, b.y + b.h]);       // a tree in front of a building turns see-through too
    const hides = (x0, x1, y0, y1, set) => { if (set.size) for (let a = Math.ceil(x0 * 2); a <= x1 * 2; a++) for (let b = Math.ceil(y0 * 2); b <= y1 * 2; b++) if (set.has(a + ':' + b)) return true; return false; };
    const covers = q => { const x0 = q.x - q.w * .3, x1 = q.x + q.w * .3, y0 = q.y - q.h * .8; for (const h of huts) if (q.y > h[3] - .05 && y0 < h[3] - .35 && x1 > h[0] && x0 < h[1]) return true; return false; };
    for (const it of list) {
      if (it.b) { const b = it.b; if (hides(b.x - .1, b.x + b.w + .1, topOf(b) + .4, b.y, cells)) { ctx.globalAlpha = .55; drawBuilding(b, false); ctx.globalAlpha = 1; } else drawBuilding(b, false); }
      else if (it.u) drawUnit(it.u);
      else if (it.q0) drop(ctx, it.q0, v);
      else {
        const q = it.q, px = sx(q.x), py = sy(q.y);
        const box = [q.x - q.w * .42, q.x + q.w * .42, q.y - q.h * .85, q.y - .45], thin = q.h > 1 && (hides(...box, fighters) ? .26 : hides(...box, cells) || covers(q) ? .42 : 0);
        if (thin) ctx.globalAlpha = thin;
        put(ctx, q.n, px, py, q.w * T, q.h * T, dpr, q.f);
        if (thin) ctx.globalAlpha = 1;
        if (q.ore) { const k = Math.sin(now * 2.2 + q.x * 7 + q.y * 13); if (k > .9) P.light(ctx, TH.glint, px + (rnd(q.x * 9, q.y * 9, 3) - .5) * T * .8, py - T * (.35 + rnd(q.x * 9, q.y * 9, 4) * .6), T * .3, T * .3, (k - .9) * 9); }
      }
    }
  }

  const look = o => (o === 0 ? '_p' : '_e');
  // the body of a building; the game keeps drawing its bars, texts and badges on top
  function building(ctx, b, v) {
    const { T, sx, sy, dpr } = v, name = b.k + look(b.o);
    if (!img(name)) return false;
const x = sx(b.x) + b.w * T / 2, D = dims(b), y = sy(b.y) + (b.h - D.foot) * T, W = D.w * T, H = D.h * T;
    cast(ctx, name, x, y - T * .24, W * .9, H, dpr, false, .24);
    P.shadow(ctx, x, y - T * .14, W * .46, T * .2, .7);
    put(ctx, name, x, y + T * .04, W, H, dpr);
    const t = performance.now() / 1000;
    if (TH.glow && b.done) P.light(ctx, TH.glow[b.o === 0 ? 0 : 1], x, y - T * .25, b.w * T * .55, T * .42, .16 + .03 * Math.sin(t * 2 + b.id));
    if (b.done && (b.k === 'armory' || TH.smoke.includes(b.k))) {
      if (b.k === 'armory') P.light(ctx, TH.forge, x, y - H * .22, T * .7, T * .5, .22 + .07 * Math.sin(t * 9 + b.id));
      if (TH.smoke.includes(b.k) && Math.random() < .045) parts.emit(x + T * (b.k === 'tc' ? -.7 : b.k === 'armory' ? (TH.dir === 'future/' ? -.85 : .1) : .45), y - H * (b.k === 'tc' ? .55 : b.k === 'armory' ? .96 : .8), 1, { a: -1.35, spread: .2, v0: T * .35, v1: T * .6, c: ['#d8d2c8', '#bdb6ac'], add: false, alpha: .42, r0: T * .09, r1: T * .14, grow: T * .42, l0: 1.8, l1: 3 });
    }
    return true;
  }

  // ---------- people ----------
  let G = null, SIM = null, tick = 0, step = .016, clockWas = 0;
  const fallen = [], TPS = 30;
  // once per frame and unit: how it moves, whom it fights, when the next blow is due
  function mind(u) {
    let m = mem.get(u.id); if (!m) mem.set(u.id, m = Object.assign(F.fresh(), { cd: u.cd || 0, struck: false, spots: [] }));
    if (m.tick === tick) return m;
    const now = clockWas, d = SIM.UT[u.k]; m.tick = tick; m.o = u.o; m.k = u.k;
    m.engaged = false; m.work = false; let tx = null;
    if (!d.civ) {
      if (u.cd > m.cd + 2) m.struck = true; m.cd = u.cd;
      const t = u.tg ? G.ent.get(u.tg) : null;
      if (t && !t.dead && t.hp > 0) {
        const px = t.w ? Math.max(t.x, Math.min(u.x, t.x + t.w)) : t.x, py = t.w ? Math.max(t.y, Math.min(u.y, t.y + t.h)) : t.y;
        if (Math.hypot(px - u.x, py - u.y) <= d.rng + .1) { m.engaged = true; tx = t.w ? t.cx : t.x; }
      }
      m.since = m.struck ? (d.cd - u.cd) / TPS : 99; m.until = u.cd / TPS; m.beat = d.cd / TPS;
      const n = SIM.figs(u); if (m.figs > n) for (let i = n; i < m.figs; i++) { const q = m.spots[i] || [u.x, u.y]; if (fallen.length < 40) fallen.push({ x: q[0], y: q[1], t: now, k: u.k, o: u.o, flip: m.flip, h: m.h }); } m.figs = n;
    } else if (u.k === 'w' && u.st === 2) { m.work = true; if (u.c >= 0) tx = u.c % G.N + .5; }
    F.track(m, u.x, u.y, now, step, m.engaged || m.work);
    if (tx !== null && Math.abs(tx - u.x) > .1) F.face(m, tx < u.x, now);
    return m;
  }
  // i = which man of the squad: they strike one after the other, not all at once
  function figure(ctx, u, x, y, h, v, i) {
    const name = 'u' + u.k + look(u.o), key = u.k + look(u.o), lk = TH.dir.slice(0, -1), anim = F.has(lk, key); if (!anim && !img(name)) return false;
    const m = mind(u), H = h * 1.34, late = (i || 0) * .05, archer = u.k === 'a', dir = m.flip ? -1 : 1; m.h = H / v.T; m.spots[i || 0] = [u.x + (x - v.sx(u.x)) / v.T, u.y + (y - v.sy(u.y)) / v.T];
    let since = 99, until = 99, pose;
    if (m.since !== undefined && m.since < 90) { since = m.since - late; until = m.until + late; if (since < 0) { until = -since; since += m.beat; } }
    if (m.work) { const k = (clockWas * 1.15 + u.id * .37) % 1; pose = k < .55 ? 'raise' : 'cut'; since = pose === 'cut' ? .05 : 99; if (pose === 'cut' && m.last !== 'cut') chips(u, x + dir * h * .42, y - h * .12, v); m.last = pose; }
    else if (SIM.UT[u.k].civ) pose = m.moving ? F.walk(m, .26) : 'idle';
    else pose = archer ? F.bow(m, since, until, m.engaged, m.beat) : F.melee(m, since, until, m.engaged, m.beat);
    const push = m.work ? 0 : F.lunge(pose, since) * H * dir;
    P.shadow(ctx, x + h * .12 + push * .6, y - h * .05, h * .24, h * .09, .75);
    if (TH.halo) P.light(ctx, TH.team[u.o === 0 ? 0 : 1], x, y - h * .42, h * .34, h * .5, TH.halo);      // a rim of team light, so dark armour reads on dark ground
    const bob = pose === 'walk2' ? v.T * .02 : 0;
    if (anim) F.draw(ctx, lk, key, pose, x + push, y - bob + h * .04, H, v.dpr, { flip: m.flip, rim: !SIM.UT[u.k].civ && TH.rim ? TH.rim[u.o === 0 ? 0 : 1] : null });
    else put(ctx, name, x + push, y + h * .04 - (m.moving ? Math.abs(Math.sin(m.way * 9 + (i || 0))) * v.T * .07 : 0), h * 1.5, H, v.dpr, m.flip);
    if (!archer && !SIM.UT[u.k].civ) F.trail(ctx, x + push, y + h * .04, H, m.flip, since, TH.steel[u.o === 0 ? 0 : 1], u.k === 'k');
    return true;
  }
  // what flies off when a worker strikes: wood, stone or earth
  function chips(u, x, y, v) {
    const t = u.c >= 0 ? G.ter[u.c] : -1, c = t === SIM.TREE ? ['#c99a5a', '#8a5f30', '#e2c08a'] : t === SIM.ROCK || t === SIM.ORE ? ['#b8b4ac', '#8f8a82', '#ffe6a0'] : ['#7a5a34', '#9a7a4c'];
    parts.emit(x, y, 5, { a: -1.57, spread: 1.1, v0: v.T * .8, v1: v.T * 2.4, g: v.T * 9, c, add: false, alpha: .95, r0: v.T * .03, r1: v.T * .06, l0: .25, l1: .5 });
  }
  // a fallen fighter tips over and fades
  function drop(ctx, q, v) {
    const a = (clockWas - q.t) / .8; if (a >= 1) return;
    const tip = Math.min(1, a * 2.6), x = v.sx(q.x), y = v.sy(q.y);
    F.draw(ctx, TH.dir.slice(0, -1), q.k + look(q.o), 'idle', x, y, q.h * v.T, v.dpr, { flip: q.flip, angle: (q.flip ? 1 : -1) * tip * tip * 1.45, alpha: Math.min(1, (1 - a) * 1.8) });
  }
  // a banner over every squad that stands in a wood, on top of the trees. It reads without colour: yours is light and square, the enemy's dark and pointed
  function banners(ctx, g, S, v, us) {
    const { T, sx, sy } = v, N = g.N; if (T < 12) return;
    for (const u of us) {
      if (S.UT[u.k].civ) continue; const x0 = Math.floor(u.x), y0 = Math.floor(u.y); let n = 0;
      for (let y = Math.max(0, y0 - 1); y <= Math.min(N - 1, y0 + 2); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(N - 1, x0 + 1); x++) if (g.ter[y * N + x] === S.TREE) n++;
      if (n < 2) continue;
      const own = u.o === 0, k = Math.max(20, T * .85), x = sx(u.x), y = sy(u.y) - T * .55, top = y - k * 1.5, w = k * (own ? .8 : .95), h = k * .72;
      ctx.lineCap = 'round'; ctx.strokeStyle = own ? '#0c1520' : '#fff1e6'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, top); ctx.stroke(); ctx.strokeStyle = own ? '#f4f8ff' : '#1c0808'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, top); if (own) { ctx.lineTo(x + w, top); ctx.lineTo(x + w, top + h); ctx.lineTo(x, top + h); } else { ctx.lineTo(x + w, top + h / 2); ctx.lineTo(x, top + h); } ctx.closePath();
      ctx.lineJoin = 'round'; ctx.strokeStyle = own ? '#0c1520' : '#fff1e6'; ctx.lineWidth = 3.5; ctx.stroke(); ctx.fillStyle = own ? '#eef5ff' : '#3a0508'; ctx.fill();
      if (own) { ctx.fillStyle = '#2f7df0'; ctx.fillRect(x + w * .62, top + 1, w * .38 - 1, h - 2); }
    }
  }
  // ground mark of a squad or a worker: team colour, so friend and foe read at a glance
  function mark(ctx, x, y, rx, o, a) {
    ctx.strokeStyle = o === 0 ? `rgba(90,200,255,${a})` : `rgba(255,80,55,${a})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * .48, 0, 0, 6.3); ctx.stroke();
  }

  // arrows leave the bow or the top of the tower, one per archer, and fly smoothly between two game steps
  const flights = new WeakMap(), VOLLEY = [[0, 0], [-.4, -.3], [.4, -.26], [-.36, .3], [.4, .32]];
  function shots(ctx, g, v) {
    const { T, sx, sy } = v, now = performance.now() / 1000;
    for (const f of g.fx) {
      let q = flights.get(f);
      if (!q) {
        flights.set(f, q = { t: f.t, at: now, n: 1, rise: .62, side: 0 });
        const u = g.un.find(u => u.x === f.x1 && u.y === f.y1 && u.o === f.o); if (u) { q.n = Math.max(1, SIM.figs(u)); q.side = f.x2 < f.x1 ? -.3 : .3; }
        else { const b = g.bl.find(b => b.cx === f.x1 && b.cy === f.y1); if (b) { const d = dims(b); q.rise = b.y + b.h - d.foot - b.cy > 0 ? d.h * (b.k === 'tc' ? .6 : .78) - (b.y + b.h - d.foot - b.cy) : d.h * .7; } }
      }
      if (f.t !== q.t) { q.t = f.t; q.at = now; }
      const p = Math.min(1, Math.max(0, 1 - (f.t - Math.min(1, (now - q.at) * TPS)) / 7));
      for (let i = 0; i < q.n; i++) one(ctx, f, q, p, i, v);
    }
  }
  function one(ctx, f, q, p, i, v) {
    const { T, sx, sy } = v, [ox, oy] = q.n > 1 ? VOLLEY[i] : [0, 0];
      const x0 = sx(f.x1 + ox + q.side), y0 = sy(f.y1 + oy - q.rise), x1 = sx(f.x2 + ox * .5), y1 = sy(f.y2 + oy * .5) - T * .4, lob = Math.min(.5, Math.hypot(f.x2 - f.x1, f.y2 - f.y1) * .09) * T;
      const x = x0 + (x1 - x0) * p, y = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * lob, a = Math.atan2(y1 - y0 - Math.cos(p * Math.PI) * Math.PI * lob, x1 - x0);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      const c = TH.team[f.o === 0 ? 0 : 1];
      if (TH.shot === 'bolt') {              // a bolt of light: bright core, coloured glow, a short trail
        P.light(ctx, c, -T * .3, 0, T * .62, T * .14, .9); P.light(ctx, c, 0, 0, T * .3, T * .2, .8);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-T * .3, 0); ctx.lineTo(T * .12, 0); ctx.stroke(); ctx.lineCap = 'butt';
        ctx.restore(); return;
      }
      P.light(ctx, c, -T * .22, 0, T * .4, T * .1, .8);
      ctx.strokeStyle = '#2e1f0e'; ctx.lineWidth = Math.max(1, T * .035); ctx.beginPath(); ctx.moveTo(-T * .36, 0); ctx.lineTo(T * .08, 0); ctx.stroke();
      ctx.fillStyle = '#f2f4f8'; ctx.beginPath(); ctx.moveTo(T * .15, 0); ctx.lineTo(T * .04, -T * .045); ctx.lineTo(T * .04, T * .045); ctx.fill();
      ctx.restore();
  }

  // smoke from damaged buildings, dust when one is finished, fire when one falls, a puff when a figure dies
  function effects(ctx, g, v) {
    const { T, sx, sy } = v, now = performance.now() / 1000, dt = Math.min(.05, now - last || .016); last = now;
    const alive = new Set();
    for (const b of g.bl) {
      if (b.dead) continue; alive.add(b.id);
      const m = bmem.get(b.id) || { done: b.done }; m.x = b.cx; m.y = b.cy; m.w = b.w;
      if (b.done && !m.done) parts.emit(sx(b.cx), sy(b.y + b.h), 24, { v0: 20, v1: 80, flat: .4, c: P.DUST, add: false, r0: T * .12, r1: T * .28, grow: T * .3, jx: b.w * T * .4, drag: 3, l0: .4, l1: 1 });
      m.done = b.done; bmem.set(b.id, m);
      if (b.done && b.hp < b.mhp * .55 && Math.random() < dt * 10) parts.emit(sx(b.cx), sy(b.cy), 1, { a: -1.57, spread: .35, v0: T * .5, v1: T * 1.2, c: P.SMOKE, add: false, r0: T * .15, r1: T * .3, grow: T * .5, jx: b.w * T * .3, l0: 1, l1: 2.2 });
      if (b.done && b.hp < b.mhp * .3 && Math.random() < dt * 14) parts.emit(sx(b.cx), sy(b.cy) + T * .3, 1, { a: -1.57, spread: .3, v0: T * .4, v1: T, c: P.FIRE, r0: T * .08, r1: T * .18, jx: b.w * T * .3, l0: .3, l1: .8 });
    }
    for (const [id, m] of bmem) if (!alive.has(id)) {
      parts.emit(sx(m.x), sy(m.y), 44, { v0: 30, v1: T * 7, g: 120, c: P.FIRE, r0: T * .12, r1: T * .4, l0: .3, l1: 1.1 });
      parts.emit(sx(m.x), sy(m.y), 18, { v0: 10, v1: T * 2, c: P.SMOKE, add: false, r0: T * .3, r1: T * .7, grow: T * .7, drag: 1.5, l0: .8, l1: 2 });
      bmem.delete(id);
    }
    for (let i = fallen.length; i--;) if (clockWas - fallen[i].t > .8) fallen.splice(i, 1);
    const living = new Set(); for (const u of g.un) if (u.hp > 0) living.add(u.id);
    for (const [id, m] of mem) if (!living.has(id)) {
      if (m.figs && m.spots) for (let i = 0; i < m.figs && fallen.length < 40; i++) if (m.spots[i]) fallen.push({ x: m.spots[i][0], y: m.spots[i][1], t: clockWas, k: m.k, o: m.o, flip: m.flip, h: m.h });      // a squad wiped out
      parts.emit(sx(m.x), sy(m.y), 14, { v0: 15, v1: T * 3, c: TH.puff[m.o === 0 ? 0 : 1], r0: T * .07, r1: T * .16, l0: .3, l1: .8 });
      mem.delete(id);
    }
    // camera moves shift the particles with the map
    parts.draw(ctx, dt);
  }

  // ---------- weather: glittering water, drifting cloud shadows, birds, warm light ----------
  let clouds = null, grade = null, gkey = '';
  const birds = [];
  function cloudTile() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const im = g.createImageData(256, 256), d = im.data, wrap = (x, y, f, s) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, U = u * u * (3 - 2 * u), V = v * v * (3 - 2 * v), r = (a, b) => rnd(a % f, b % f, s);
      return r(xi, yi) * (1 - U) * (1 - V) + r(xi + 1, yi) * U * (1 - V) + r(xi, yi + 1) * (1 - U) * V + r(xi + 1, yi + 1) * U * V; };
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const n = wrap(x / 64, y / 64, 4, 5) * .65 + wrap(x / 24, y / 24, 256 / 24 | 0, 6) * .35, i = (y * 256 + x) * 4;
      d[i] = TH.cloud[0]; d[i + 1] = TH.cloud[1]; d[i + 2] = TH.cloud[2]; d[i + 3] = smooth(.52, .72, n) * 255;
    }
    g.putImageData(im, 0, 0); return c;
  }
  function weather(ctx, g, S, v, x0, y0, x1, y1, CW, CHt) {
    const { T, sx, sy } = v, now = performance.now() / 1000, N = g.N;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g.ter[y * N + x] === S.WATER) {
      const h = rnd(x, y, 120), k = Math.sin(now * 1.6 + h * 40);
      if (k > .72) { const a = (k - .72) * 2.6, px = sx(x + .2 + rnd(x, y, 121) * .6), py = sy(y + .2 + rnd(x, y, 122) * .6); ctx.strokeStyle = `rgba(${TH.ripple},${a * .6})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px - T * .14 * a, py); ctx.lineTo(px + T * .14 * a, py); ctx.stroke(); }
    }
    if (!clouds || clouds.th !== TH) { clouds = cloudTile(); clouds.th = TH; }
    const S2 = T * 26, ox = ((sx(0) + now * T * .35) % S2 + S2) % S2, oy = ((sy(0) + now * T * .14) % S2 + S2) % S2;
    ctx.save(); ctx.globalAlpha = TH.clouds; ctx.translate(ox, oy); ctx.scale(S2 / 256, S2 / 256);       // one seamless repeating fill
    ctx.fillStyle = ctx.createPattern(clouds, 'repeat'); ctx.fillRect(-ox * 256 / S2, -oy * 256 / S2, CW * 256 / S2, CHt * 256 / S2);
    ctx.restore();
    air(ctx, now, CW, CHt);
    if (TH.birds && birds.length < 1 && Math.random() < .004) { const y = Math.random() * CHt * .8, n = 3 + (Math.random() * 4 | 0); birds.push({ x: -30, y, v: 38 + Math.random() * 20, n }); }
    for (let i = birds.length; i--;) {
      const b = birds[i]; b.x += b.v / 60; b.y -= b.v / 260;
      if (b.x > CW + 80) { birds.splice(i, 1); continue; }
      for (let k = 0; k < b.n; k++) {
        const x = b.x - k * 13, y = b.y + (k % 2 ? 1 : -1) * k * 6, w = 4.5, f = Math.sin(now * 9 + k * 1.7) * 3;
        ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 18 - w, y + 40); ctx.lineTo(x + 18, y + 42); ctx.lineTo(x + 18 + w, y + 40); ctx.stroke();
        ctx.strokeStyle = '#f4f1e8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - w, y - f); ctx.quadraticCurveTo(x - 1, y - 1, x, y + 1); ctx.quadraticCurveTo(x + 1, y - 1, x + w, y - f); ctx.stroke();
      }
    }
    if (gkey !== CW + 'x' + CHt + TH.dir) {
      gkey = CW + 'x' + CHt + TH.dir; grade = document.createElement('canvas'); grade.width = CW; grade.height = CHt; const c = grade.getContext('2d');
      const sun = c.createLinearGradient(0, 0, CW, CHt); for (const [at, col] of TH.grade) sun.addColorStop(at, col);
      c.fillStyle = sun; c.fillRect(0, 0, CW, CHt);
      const vg = c.createRadialGradient(CW / 2, CHt / 2, Math.min(CW, CHt) * .45, CW / 2, CHt / 2, Math.hypot(CW, CHt) * .58); vg.addColorStop(0, TH.vignette.replace(/[\d.]+\)$/, '0)')); vg.addColorStop(1, TH.vignette);
      c.fillStyle = vg; c.fillRect(0, 0, CW, CHt);
    }
    ctx.drawImage(grade, 0, 0, CW, CHt);
  }
  // things in the air, drawn over the whole view: drifting blossom and leaves, glowing motes, patrol drones
  const flakes = [], motes = [], drones = [];
  let airT = 0;
  function air(ctx, now, CW, CHt) {
    const dt = Math.min(.05, Math.max(0, now - airT)) || .016; airT = now;
    const d = TH.drift, m = TH.motes;
    if (d) {
      while (flakes.length < d.n) flakes.push({ x: Math.random() * CW, y: Math.random() * CHt, v: 10 + Math.random() * 16, s: 1.6 + Math.random() * 2.2, p: Math.random() * 6.3, leaf: !!d.leaf && Math.random() < .3 });
      flakes.length = d.n;
      ctx.save();
      for (const f of flakes) {
        f.p += dt * 1.7; f.x += (f.v * .9 + Math.sin(f.p) * 9) * dt; f.y += (f.v * .55 + Math.cos(f.p * .7) * 5) * dt;
        if (f.x > CW + 10 || f.y > CHt + 10) { f.x = Math.random() < .5 ? -8 : Math.random() * CW; f.y = f.x < 0 ? Math.random() * CHt : -8; }
        const c = (f.leaf && d.leaf) || d.c; ctx.fillStyle = c[(f.s * 10 | 0) % c.length]; ctx.globalAlpha = .85;
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.p); ctx.scale(1, .45 + .4 * Math.abs(Math.sin(f.p * 1.3)));
        ctx.beginPath(); ctx.ellipse(0, 0, f.s * (f.leaf ? 1.4 : 1), f.s * .7, 0, 0, 6.3); ctx.fill(); ctx.restore();
      }
      ctx.restore();
    } else flakes.length = 0;
    if (m) {
      while (motes.length < m.n) motes.push({ x: Math.random() * CW, y: Math.random() * CHt, a: Math.random() * 6.3, v: 4 + Math.random() * 8, c: m.c[Math.random() * m.c.length | 0], p: Math.random() * 6.3 });
      motes.length = m.n;
      for (const q of motes) {
        q.a += (Math.random() - .5) * dt * 2; q.x += Math.cos(q.a) * q.v * dt; q.y += Math.sin(q.a) * q.v * dt - 3 * dt; q.p += dt * 2.4;
        if (q.x < -10 || q.y < -10 || q.x > CW + 10 || q.y > CHt + 10) { q.x = Math.random() * CW; q.y = Math.random() * CHt; }
        P.light(ctx, q.c, q.x, q.y, 3.2, 3.2, .35 + .35 * Math.sin(q.p));
      }
    } else motes.length = 0;
    if (TH.drones) {
      if (drones.length < 2 && Math.random() < .006) { const l = Math.random() < .5; drones.push({ x: l ? -20 : CW + 20, y: CHt * (.1 + Math.random() * .7), v: (l ? 1 : -1) * (30 + Math.random() * 18), t: Math.random() * 6 }); }
      for (let i = drones.length; i--;) {
        const q = drones[i]; q.x += q.v * dt; q.t += dt; q.y += Math.sin(q.t * 1.3) * 4 * dt;
        if (q.x < -40 || q.x > CW + 40) { drones.splice(i, 1); continue; }
        ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(q.x + 16, q.y + 40, 7, 3, 0, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#1a2230'; ctx.beginPath(); ctx.moveTo(q.x - 8, q.y); ctx.lineTo(q.x, q.y - 3); ctx.lineTo(q.x + 8, q.y); ctx.lineTo(q.x, q.y + 3); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#8fa4b8'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q.x - 9, q.y - 2); ctx.lineTo(q.x + 9, q.y - 2); ctx.stroke();
        P.light(ctx, Math.sin(q.t * 6) > 0 ? '#ff3a5a' : '#5ff3ff', q.x + (q.v > 0 ? 7 : -7), q.y, 5, 5, .9);
      }
    } else drones.length = 0;
  }
  root.Painted = { has, load, ready, topOf, terrain, scene, building, figure, mark, banners, shots, effects, weather };
})(window);
