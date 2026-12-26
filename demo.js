/* demo.js: pictures without playing. Loaded only for ?demo (asset sheet) and ?demo=scene (one frozen moment).
   Both use the renderer of the game on staged game states. Nothing is read from or written to saves, scores or settings. &theme=<id> picks the theme. */
(function (root) {
  const S = Sim, BT = S.BT, UT = S.UT, SEED = 20261223;
  const BUILDINGS = ['tc', 'tower', 'timber', 'miner', 'hunter', 'forester', 'store', 'barracks', 'archery', 'armory'];

  // an empty field of grass with nothing on it
  function field() {
    const g = S.newGame({ seed: SEED, size: 'small' });
    g.ter.fill(S.GRASS); g.amt.fill(0); g.occ.fill(0); g.blk.fill(0); g.bl = []; g.un = []; g.ent.clear(); g.fx.length = 0; g.sap.length = 0; g.dirty++;
    return g;
  }
  const unit = (g, o, k, x, y) => S.addUnit(g, o, k, x, y);
  const build = (g, o, k, x, y, more) => Object.assign(S.addBuilding(g, o, k, x, y, true), more || {});
  const ground = (g, t, x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { g.ter[j * g.N + i] = t; g.amt[j * g.N + i] = 20; } g.dirty++; };

  function whenLoaded(api, theme, then) {
    const t0 = Date.now(), look = () => { if ((api.loaded(theme) && Date.now() - t0 > 1100) || Date.now() - t0 > 15000) then(); else setTimeout(look, 50); };
    look();
  }

  // ---------- ?demo=scene: a village defending itself, the same on every load and in every theme ----------
  function compose() {
    const g = S.newGame({ seed: SEED });
    const tc = g.tcs[0], x = tc.x, y = tc.y;
    ground(g, S.GRASS, x - 7, y - 13, 17, 22);
    ground(g, S.TREE, x - 7, y + 3, 3, 4); ground(g, S.TREE, x + 7, y - 10, 3, 5); ground(g, S.SAP, x - 4, y + 6, 2, 1);
    ground(g, S.WATER, x + 7, y - 4, 3, 5); ground(g, S.ROCK, x - 7, y - 9, 2, 2); ground(g, S.ORE, x - 7, y - 7, 2, 2);
    build(g, 0, 'barracks', x - 4, y - 3); const camp = build(g, 0, 'timber', x + 4, y - 3, { out: 8 }); build(g, 0, 'tower', x + 4, y + 2, { lv: 3 });
    build(g, 0, 'store', x - 4, y + 1); build(g, 0, 'hunter', x, y - 3, { hp: BT.hunter.hp * .5 }); const mine = build(g, 0, 'miner', x, y + 5); build(g, 0, 'archery', x + 3, y + 5);
    build(g, 1, 'tower', x + 3, y - 11); build(g, 1, 'barracks', x - 3, y - 13);
    for (const [o, k, dx, dy] of [[0, 's', -1.5, -5], [0, 'a', 1.5, -4.6], [0, 's', 4, -5.2], [1, 's', -1.5, -6.4], [1, 'a', 1.5, -9], [1, 'k', 4, -6.6]]) unit(g, o, k, x + dx, y + dy);
    // the crews that came with the buildings are replaced by three people at fixed places
    g.un = g.un.filter(u => UT[u.k].civ !== 1); for (const b of g.bl) b.crew = [];
    const person = (k, home, px, py, more) => { const u = unit(g, 0, k, x + px, y + py); Object.assign(u, { b: home.id }, more); home.crew.push(u.id); };
    person('w', camp, -5.2, 3.5, { st: 2, tm: 9999, c: (y + 3) * g.N + x - 6 }); person('c', tc, 2, 4.5, { c: 6, ct: 0 }); person('w', mine, -1.5, 4.5, {});
    return g;
  }
  function scene(api) {
    const random = Math.random, now = performance.now.bind(performance);
    let clock = 100000;
    Math.random = S.mulberry32(SEED); performance.now = () => clock;
    try {
      const g = compose(), tc = g.tcs[0];
      api.show(g, tc.cx + .5, tc.cy - 2.5);
      for (let i = 0; i < 40; i++) { clock += 1000 / 30; S.tick(g); g.ev.length = 0; api.frame(); }
    } finally { Math.random = random; performance.now = now; }
  }

  // ---------- ?demo: the asset sheet ----------
  const GROUPS = [['units', 'Units'], ['buildings', 'Buildings'], ['terrain', 'Terrain'], ['effects', 'Effects'], ['files', 'Picture files']];

  // one staged field per group: { g, w, h (tiles), tags: [[x, y, text]], step(tick) }, placed from (X0, Y0)
  const X0 = 20, Y0 = 20;
  function stage(group) {
    const g = field(), tags = [], tag = (x, y, text) => tags.push([x, y, text]);
    const at = (x, y) => [X0 + x, Y0 + y];
    if (group === 'units') {
      const kinds = ['s', 'a', 'k', 'w', 'c'], walkers = [], fighters = [];
      const title = k => UT[k].name.replace(' squad', '');
      kinds.forEach((k, i) => { const x = 1.4 + i * 2.5; unit(g, 0, k, ...at(x, 2)); unit(g, 1, k, ...at(x, 4)); tag(x, .7, title(k)); });
      tag(6.4, 5.4, 'Walking');
      kinds.forEach((k, i) => { const u = unit(g, i % 2, k, ...at(1.4 + i * 2.5, 7)); walkers.push([u, u.y]); if (k === 'c') { u.c = 6; u.ct = 0; } });
      tag(6.4, 9, 'Fighting and working');
      ['s', 'a', 'k'].forEach((k, i) => { const x = 1.4 + i * 4, a = unit(g, 0, k, ...at(x, 11)), b = unit(g, 1, k, ...at(x + 1.3, 11)); a.tg = b.id; b.tg = a.id; fighters.push(a, b); });
      ['timber', 'miner'].forEach((k, i) => { const x = 3 + i * 5, t = i ? S.ROCK : S.TREE; ground(g, t, X0 + x + 1, Y0 + 13, 1, 1); const u = unit(g, 0, 'w', ...at(x, 13.5)); u.st = 2; u.tm = 9999; u.c = (Y0 + 13) * g.N + X0 + x + 1; });
      return { g, w: 13, h: 15, tags, step(n) {
        for (const [u, y] of walkers) { u.y = y - 1 + ((n * UT[u.k].sp / S.TPS) % 2); }
        for (const u of fighters) if (--u.cd < 0) { u.cd = UT[u.k].cd; if (u.k === 'a') { const t = g.ent.get(u.tg); g.fx.push({ x1: u.x, y1: u.y, x2: t.x, y2: t.y, t: 7, o: u.o }); } }
      } };
    }
    if (group === 'buildings') {
      let y = 2;
      for (let i = 0; i < BUILDINGS.length; i++) {
        const k = BUILDINGS[i], d = BT[k];
        for (const o of [0, 1]) build(g, o, k, ...at(1 + o * 6, y));
        tag(5.5, y + d.h / 2, d.name); y += d.h + 3;
      }
      tag(6.5, y - 1.6, 'Being built, damaged, full, upgraded, miner on ore');
      S.addBuilding(g, 0, 'barracks', ...at(1, y), false).ct = BT.barracks.ct / 2;
      build(g, 0, 'store', ...at(5, y), { hp: BT.store.hp * .25 });
      build(g, 0, 'timber', ...at(9, y), { out: BT.timber.cap, lv: 9 });
      build(g, 0, 'miner', ...at(1, y + 4), { mode: 1, out: 4, ot: 3 });
      return { g, w: 13, h: y + 7, tags, step() {} };
    }
    if (group === 'terrain') {
      const patches = [[S.TREE, 'Woods'], [S.SAP, 'Saplings'], [S.ROCK, 'Stone'], [S.ORE, 'Ore'], [S.WATER, 'Water'], [S.GRASS, 'Grass']];
      patches.forEach(([t, name], i) => { const x = 1 + (i % 2) * 6, y = 1 + (i >> 1) * 7; if (t !== S.GRASS) ground(g, t, X0 + x, Y0 + y, 5, 4); tag(x + 2.5, y + 5, name); });
      return { g, w: 13, h: 22, tags, step() {} };
    }
    // effects: arrows or bolts, a building that is finished and one that falls, smoke and fire, fallen fighters
    const a = unit(g, 0, 'a', ...at(2, 2)), b = unit(g, 1, 's', ...at(10, 2)); tag(6, .7, 'Arrows and bolts');
    build(g, 0, 'store', ...at(1, 6), { hp: BT.store.hp * .45 }); tag(2.5, 9, 'Smoke');
    build(g, 0, 'store', ...at(8, 6), { hp: BT.store.hp * .2 }); tag(9.5, 9, 'Fire');
    tag(2.5, 16, 'Finished'); tag(9.5, 16, 'Destroyed');
    tag(6, 21, 'Fallen fighters');
    let made = null, gone = null, f = null;
    return { g, w: 13, h: 22, tags, step(n) {
      const c = n % 90;
      if (--a.cd < 0) { a.cd = UT.a.cd; g.fx.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, t: 7, o: 0 }); g.fx.push({ x1: b.x, y1: b.y - 1, x2: a.x, y2: a.y - 1, t: 7, o: 1 }); }
      if (c === 0) { for (const x of [made, gone]) if (x) { x.dead = true; g.bl.splice(g.bl.indexOf(x), 1); g.un = g.un.filter(u => !x.crew.includes(u.id)); } made = S.addBuilding(g, 0, 'timber', ...at(1, 12), false); made.ct = 1; gone = build(g, 1, 'timber', ...at(8, 12)); f = unit(g, 1, 's', ...at(6, 19)); }
      if (c === 30) { made.done = true; made.ct = 0; gone.dead = true; g.un = g.un.filter(u => !gone.crew.includes(u.id)); }
      if (f) { f.hp = f.mhp * Math.max(0, 1 - c / 60); if (f.hp <= 0) { g.un.splice(g.un.indexOf(f), 1); f = null; } }
    } };
  }

  // every picture file of a theme, from the lists the game itself loads
  function files(api, theme) {
    if (!api.isPainted(theme)) return [];
    const dir = 'assets/' + theme + '/';
    return [['Pictures', api.names.concat('wood').map(n => [n, dir + n + '.webp'])], ['Animation strips', Object.keys((root.FRAMES || {})[theme] || {}).map(k => [k, dir + 'anim/' + k + '.webp'])]];
  }

  function sheet(api) {
    const el = document.createElement('div'); el.id = 'sheet';
    const css = document.createElement('style');
    css.textContent = '#sheet{position:fixed;inset:0;z-index:30;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:var(--gu-bg2,#020c10);color:var(--gu-text,#e6fffd);padding:calc(env(safe-area-inset-top) + 10px) 8px calc(env(safe-area-inset-bottom) + 20px);text-align:center}' +
      '#sheet h1{font-size:20px;margin:4px 0}#sheet h2{font-size:15px;margin:16px 0 6px;color:var(--gu-muted,#7fb8bd)}#sheet p{font-size:12px;color:var(--gu-muted,#7fb8bd);margin:6px 0}' +
      '#sheet .row{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:6px 0;align-items:center}' +
      '#sheet button{min-height:44px;min-width:44px;padding:0 10px;background:var(--gu-panel,#0d3c47);color:inherit;border:2px solid transparent;border-radius:10px;font:inherit;font-weight:700;font-size:13px}#sheet button.on{border-color:var(--gu-accent,#5ff3ff)}' +
      '#sheet .st{position:relative;display:inline-block}#sheet .st canvas{display:block}' +
      '#sheet .tag{position:absolute;transform:translate(-50%,-50%);font-size:11px;font-weight:700;white-space:nowrap;background:rgba(2,12,16,.8);padding:0 3px;pointer-events:none}' +
      '#sheet .pics{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}#sheet figure{margin:0;width:104px;font-size:11px;word-break:break-all}' +
      '#sheet figure div{height:104px;display:flex;align-items:center;justify-content:center;background:var(--gu-panel,#0d3c47)}#sheet figure img{max-width:104px;max-height:104px}' +
      '#sheet figure.miss div{border:2px dashed var(--gu-danger,#ff6a6a);color:var(--gu-danger,#ff6a6a)}';
    document.head.appendChild(css); document.body.appendChild(el);
    let theme = api.theme(), group = 'units', playing = true, st = null, n = 0, acc = 0, last = performance.now();
    const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const buttons = (list, on, pick) => { const r = h('div', 'row'); for (const [id, name] of list) { const b = h('button', id === on ? 'on' : '', name); b.onclick = () => pick(id); r.appendChild(b); } return r; };
    function build() {
      el.textContent = ''; st = null;
      el.appendChild(h('h1', '', 'Asset sheet'));
      el.appendChild(buttons(api.themes(), theme, id => { theme = id; api.setTheme(id); whenLoaded(api, id, build); }));
      el.appendChild(buttons(GROUPS, group, id => { group = id; el.scrollTop = 0; build(); }));
      if (group === 'files') {
        const list = files(api, theme);
        if (!list.length) el.appendChild(h('p', '', 'This theme is drawn in code: it has no picture files.'));
        for (const [title, items] of list) {
          el.appendChild(h('h2', '', title + ' (' + items.length + ')'));
          const grid = h('div', 'pics');
          for (const [name, src] of items) {
            const f = h('figure'), d = h('div'), im = h('img'); im.alt = ''; im.onerror = () => { f.className = 'miss'; d.textContent = 'missing'; }; im.src = src;
            d.appendChild(im); f.appendChild(d); f.appendChild(h('span', '', name)); grid.appendChild(f);
          }
          el.appendChild(grid);
        }
        return;
      }
      el.appendChild(buttons([['play', playing ? 'Pause animation' : 'Play animation']], '', () => { playing = !playing; build(); }));
      if (group === 'effects') el.appendChild(h('p', '', 'Clouds, glittering water, birds, blossom and drones drift over every field, as in the game. The game has no night or storm.'));
      if (group === 'units') {
        const ic = h('div', 'row');
        api.icons().forEach(([name, html]) => { const s = h('span'); s.innerHTML = html + ' '; s.appendChild(document.createTextNode(name)); s.style.fontSize = '12px'; ic.appendChild(s); });
        el.appendChild(h('h2', '', 'Icons')); el.appendChild(ic);
      }
      st = stage(group); n = 0;
      const T = api.tile(), W = Math.min(el.clientWidth - 16, st.w * T), H = st.h * T, box = h('div', 'st'), cv = h('canvas'); st.cv = cv; st.W = W; st.H = H; st.T = Math.min(T, W / st.w);
      box.appendChild(cv);
      for (const [x, y, text] of st.tags) { const s = h('span', 'tag', text); s.style.left = x * st.T + 'px'; s.style.top = y * st.T + 'px'; box.appendChild(s); }
      el.appendChild(box);
      draw();
    }
    function draw() { if (st) api.renderOn(st.cv, st.g, st.T, st.W, st.H, X0 + st.w / 2, Y0 + st.h / 2); }
    function loop(now) {
      acc += Math.min(.1, (now - last) / 1000); last = now;
      if (playing && st) { while (acc >= S.DT) { acc -= S.DT; st.step(n++); for (let i = st.g.fx.length - 1; i >= 0; i--) if (--st.g.fx[i].t <= 0) st.g.fx.splice(i, 1); } draw(); } else { acc = 0; if (st) draw(); }
      GameUI.raf(loop);
    }
    build(); GameUI.raf(loop);
  }

  root.Demo = { run(api, mode) {
    whenLoaded(api, api.theme(), () => { if (mode === 'scene') { scene(api); api.onResize(() => scene(api)); } else sheet(api); document.body.dataset.demo = 'ready'; });
  } };
})(window);
