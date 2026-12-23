/* "Painted" art style: painted terrain and rendered miniatures. Render-only, reads the game state and never changes it. */
(function (root) {
  const P = root.Paint;
  const BK = ['tc', 'tower', 'timber', 'miner', 'hunter', 'forester', 'store', 'barracks', 'archery', 'armory'];
  const names = ['grass', 'water', 'tree1', 'tree2', 'tree3', 'sap', 'rock', 'ore'];
  for (const t of ['p', 'e']) { for (const k of BK) names.push(k + '_' + t); for (const k of 'wcsak') names.push('u' + k + '_' + t); }
  let loading = false, last = 0, lastGame = null;
  const parts = P.Particles(500), cache = new Map(), mem = new Map(), bmem = new Map();

  const load = () => { if (!loading) { loading = true; P.load('assets/painted/', names); } };
  const ready = () => { load(); return !!(P.get('grass') && P.get('tree1') && P.get('tc_p') && P.get('uw_p')); };

  // a picture scaled once to the size it is drawn at (sharper and much cheaper than scaling every frame)
  function scaled(name, maxW, maxH, dpr) {
    const im = P.get(name); if (!im) return null;
    const s = Math.min(maxW / im.width, maxH / im.height), w = Math.max(1, Math.round(im.width * s * dpr)), h = Math.max(1, Math.round(im.height * s * dpr)), key = name + ':' + w;
    let e = cache.get(key);
    if (!e) {
      let src = im, sw = im.width, sh = im.height;
      while (sw > w * 2) { const c = document.createElement('canvas'); c.width = sw >> 1; c.height = sh >> 1; c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
      e = document.createElement('canvas'); e.width = w; e.height = h; const g = e.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
      if (cache.size > 600) cache.clear();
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

  // The ground is painted in blocks of 8 x 8 tiles and kept: a frame only copies the blocks in view.
  const CH = 8, ground = new Map();
  function paintBlock(g, S, v, bx, by) {
    const { T, hash, dpr } = v, N = g.N, ter = g.ter, c = document.createElement('canvas');
    c.width = c.height = Math.ceil(CH * T * dpr) + 1;
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ox = bx * CH, oy = by * CH, sx = x => (x - ox) * T, sy = y => (y - oy) * T;
    const x0 = Math.max(0, ox - 2), y0 = Math.max(0, oy - 2), x1 = Math.min(N - 1, ox + CH + 1), y1 = Math.min(N - 1, oy + CH + 1);
    const pat = (name, tiles) => { const p = ctx.createPattern(P.get(name), 'repeat'); if (p.setTransform && window.DOMMatrix) p.setTransform(new DOMMatrix([T * tiles / 512, 0, 0, T * tiles / 512, sx(0), sy(0)])); return p; };
    ctx.fillStyle = pat('grass', 9); ctx.fillRect(0, 0, CH * T + 1, CH * T + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const h = hash((y * N + x) * 7 + 3); if (h < .05) P.shadow(ctx, sx(x), sy(y), T * 2.2, T * 1.7, .1 + h * 2); }
    ctx.fillStyle = 'rgba(120,108,92,.62)'; ctx.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = ter[y * N + x]; if (t === S.ROCK || t === S.ORE) { const px = sx(x) + T / 2, py = sy(y) + T / 2; ctx.moveTo(px + T * .72, py); ctx.arc(px, py, T * .72, 0, 6.3); } }
    ctx.fill();
    const wet = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ter[y * N + x] === S.WATER) wet.push([sx(x) + T / 2, sy(y) + T / 2]);
    if (wet.length) {
      const shape = r => { ctx.beginPath(); for (const [px, py] of wet) { ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, 6.3); } };
      ctx.fillStyle = 'rgba(70,90,30,.28)'; shape(T * .95); ctx.fill();
      ctx.fillStyle = '#9c8a5a'; shape(T * .76); ctx.fill();
      ctx.fillStyle = pat('water', 6); shape(T * .69); ctx.fill();
    }
    return c;
  }
  function terrain(ctx, g, S, v, x0, y0, x1, y1) {
    const { T, sx, sy, dpr } = v, N = g.N, ter = g.ter;
    for (let by = Math.floor(y0 / CH); by <= Math.floor(y1 / CH); by++) for (let bx = Math.floor(x0 / CH); bx <= Math.floor(x1 / CH); bx++) {
      let sig = 0;                       // water, rock and ore in and around the block
      for (let y = Math.max(0, by * CH - 1); y <= Math.min(N - 1, by * CH + CH); y++) for (let x = Math.max(0, bx * CH - 1); x <= Math.min(N - 1, bx * CH + CH); x++) {
        const t = ter[y * N + x]; sig = (Math.imul(sig, 31) + (t === S.WATER || t === S.ROCK || t === S.ORE ? t : 0)) | 0;
      }
      const key = bx + ':' + by + ':' + T.toFixed(2) + ':' + dpr;
      let e = ground.get(key);
      if (!e || e.sig !== sig) { if (ground.size > 48) ground.clear(); ground.set(key, e = { sig, c: paintBlock(g, S, v, bx, by) }); }
      const w = Math.min(CH, N - bx * CH), h = Math.min(CH, N - by * CH);
      ctx.drawImage(e.c, 0, 0, w * T * dpr, h * T * dpr, sx(bx * CH), sy(by * CH), w * T + .6, h * T + .6);
    }
  }

  function resources(ctx, g, S, v, x0, y0, x1, y1) {
    const { T, sx, sy, hash, dpr } = v, N = g.N, ter = g.ter;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * N + x, t = ter[i]; if (t !== S.TREE && t !== S.SAP && t !== S.ROCK && t !== S.ORE) continue;
      const h = hash(i * 5 + 9), px = sx(x) + T / 2 + (hash(i * 3) - .5) * T * .3, py = sy(y) + T;
      if (t === S.TREE) {
        const s = 1 + hash(i * 23) * .25;
        P.shadow(ctx, px + T * .16, py - T * .16, T * .48, T * .2, .6);
        put(ctx, 'tree' + (1 + ((h * 3) | 0)), px, py + T * .02, T * 1.45 * s, T * 1.75 * s, dpr, hash(i * 29) < .5);
      } else if (t === S.SAP) put(ctx, 'sap', px, py - T * .08, T * .7, T * .7, dpr);
      else { P.shadow(ctx, px, py - T * .15, T * .48, T * .18, .5); put(ctx, t === S.ORE ? 'ore' : 'rock', px, py + T * .04, T * 1.2, T * 1.05, dpr, h < .5); }
    }
  }

  const look = o => (o === 0 ? '_p' : '_e');
  // the body of a building; the game keeps drawing its bars, texts and badges on top
  function building(ctx, b, v) {
    const { T, sx, sy, dpr, BT } = v, name = b.k + look(b.o);
    if (!P.get(name)) return false;
    const x = sx(b.x) + b.w * T / 2, y = sy(b.y) + b.h * T, tall = b.k === 'tower';
    P.shadow(ctx, x + T * .25, y - T * .35, b.w * T * .55, b.h * T * (tall ? .14 : .28), .75);
    put(ctx, name, x, y + T * .06, b.w * T * (tall ? 1.6 : 1.18), b.h * T * (tall ? 1.3 : 1.3), dpr);
    if (b.done && (b.k === 'armory' || b.k === 'tc')) P.light(ctx, '#ff9a2a', x, y - b.h * T * .25, T * .9, T * .6, .16 + .05 * Math.sin(performance.now() / 110 + b.id));
    return true;
  }

  function figure(ctx, u, x, y, h, v, selected) {
    const name = 'u' + u.k + look(u.o); if (!P.get(name)) return false;
    let m = mem.get(u.id);
    if (!m) mem.set(u.id, m = { x: u.x, y: u.y, flip: false, mt: 0 });
    const now = performance.now() / 1000;
    if (Math.abs(u.x - m.x) > .002) m.flip = u.x < m.x;
    if (u.x !== m.x || u.y !== m.y) m.mt = now;
    m.x = u.x; m.y = u.y; m.seen = now; m.o = u.o;
    const bob = now - m.mt < .12 ? Math.abs(Math.sin(now * 10 + u.id + x * .05)) * v.T * .08 : 0;
    put(ctx, name, x, y - bob, h * 1.15, h, v.dpr, m.flip);
    return true;
  }
  // ground mark of a squad or a worker: team colour, so friend and foe read at a glance
  function mark(ctx, x, y, rx, o, a) {
    ctx.strokeStyle = o === 0 ? `rgba(80,180,255,${a})` : `rgba(255,70,50,${a})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * .5, 0, 0, 6.3); ctx.stroke();
  }

  function shots(ctx, g, v) {
    const { T, sx, sy } = v;
    for (const f of g.fx) {
      const p = Math.min(1, Math.max(0, 1 - f.t / 7)), x0 = sx(f.x1), y0 = sy(f.y1) - T * .45, x1 = sx(f.x2), y1 = sy(f.y2) - T * .3;
      const x = x0 + (x1 - x0) * p, y = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * T * .5, a = Math.atan2(y1 - y0, x1 - x0);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      P.light(ctx, f.o === 0 ? '#7fc8ff' : '#ff6a4a', -T * .22, 0, T * .4, T * .1, .8);
      ctx.strokeStyle = '#2e1f0e'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-T * .36, 0); ctx.lineTo(T * .08, 0); ctx.stroke();
      ctx.fillStyle = '#f2f4f8'; ctx.beginPath(); ctx.moveTo(T * .18, 0); ctx.lineTo(T * .04, -T * .07); ctx.lineTo(T * .04, T * .07); ctx.fill();
      ctx.restore();
    }
  }

  // smoke from damaged buildings, dust when one is finished, fire when one falls, a puff when a figure dies
  function effects(ctx, g, v) {
    const { T, sx, sy } = v, now = performance.now() / 1000, dt = Math.min(.05, now - last || .016); last = now;
    if (g !== lastGame) { lastGame = g; mem.clear(); bmem.clear(); parts.clear(); cache.clear(); ground.clear(); }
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
    const living = new Set(); for (const u of g.un) if (u.hp > 0) living.add(u.id);
    for (const [id, m] of mem) if (!living.has(id)) {
      parts.emit(sx(m.x), sy(m.y), 14, { v0: 15, v1: T * 3, c: m.o === 0 ? ['#9fd0ff', '#3b82f6', '#ffffff'] : ['#ff7a4a', '#c22a1c', '#7a1a12'], r0: T * .07, r1: T * .16, l0: .3, l1: .8 });
      mem.delete(id);
    }
    // camera moves shift the particles with the map
    parts.draw(ctx, dt);
  }
  root.Painted = { load, ready, terrain, resources, building, figure, mark, shots, effects };
})(window);
