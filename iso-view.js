// The isometric view, the default (?flat=1 for the flat one). Same job as draw() in render.js: reads world state, never changes it, and shows only what draw() would show.
// The village becomes 3D here; people are sprites from assets/iso; every ring, bubble and slash is still drawn by render.js, through kit.flat (on the ground) or kit.upright (facing you).
import { createIso, Builder, MAT } from './isokit.js';
import { smokeReach, canSee, insideBuilding, rayReach } from './vision.js';
import { addSword, trapMesh } from './iso-gear.js';
import { bodyR } from './world.js';
import * as R from './render.js';
import { rng, riverX } from './village.js';

const near = (r, x, y, pad = 0) => x >= r[0] - pad && y >= r[1] - pad && x <= r[0] + r[2] + pad && y <= r[1] + r[3] + pad;
const CELL = 16; // props are grouped in squares this big, so far ones are skipped

export async function createIsoView(canvas, data) {
  const get = async f => (await fetch(f)).json(), [C, art] = await Promise.all([get('data/iso.json'), get('assets/iso/art.json')]); let K = C.colors;
  const kit = await createIso(canvas, { elev: C.elev, yaw: C.yaw, maxDpr: C.maxDpr, sprites: art.sprites, folder: 'assets/iso/' }), forced = C.times[new URLSearchParams(location.search).get('time')], slope = Math.tan(C.elev * Math.PI / 180);
  let sun = C.times.day, built = null, V = null, last = 0;
  const roofZ = (b, x, y) => { const [bx, by, w, h] = b.walls, e = C.eave; return C.wallH + .12 + C.roofSlope * Math.max(0, Math.min(x - bx + e, bx + w + e - x, y - by + e, by + h + e - y)); };

  // ---- the village as triangles ----
  function buildHouse(b) {
    const B = new Builder(), [x0, y0, w, h] = b.walls, x1 = x0 + w, y1 = y0 + h, H = C.wallH, half = data.tunables.door_width / 2;
    B.quad([x0 + 1, y0 + 1, .03], [x1 - 1, y0 + 1, .03], [x1 - 1, y1 - 1, .03], [x0 + 1, y1 - 1, .03], [0, 0, 1], K.floor, MAT.wood, .75);
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { // the ring of wall tiles, with gaps for doors and windows
      if (i && j && i < w - 1 && j < h - 1) continue; const x = x0 + i, y = y0 + j, door = b.doors.some(d => d.y === y && x >= d.x - half && x < d.x + half), win = b.windows?.some(q => q.x === x && q.y === y), post = (!i || i === w - 1) && (!j || j === h - 1);
      if (!door || post) B.quad([x, y, C.cutTo - .01], [x + 1, y, C.cutTo - .01], [x + 1, y + 1, C.cutTo - .01], [x, y + 1, C.cutTo - .01], [0, 0, 1], K.section, MAT.plain, 1); // buried in the wall: it closes the top when the house is cut open
      if (post) { B.box(x, y, 0, x + 1, y + 1, H, K.timber, MAT.wood); continue; }
      if (door) { B.box(x, y, 2.05, x + 1, y + 1, H, K.timber, MAT.wood, { foot: .9, bottom: true }); continue; }
      B.box(x, y, 0, x + 1, y + 1, .5, K.timber, MAT.wood); if (!win) B.box(x + .06, y + .06, .5, x + .94 + .06, y + .94 + .06, H, K.plaster, MAT.plaster, { foot: .85 });
      else { B.box(x, y, .5, x + 1, y + 1, .95, K.plaster, MAT.plaster, { foot: .85 }); B.box(x, y, 1.8, x + 1, y + 1, H, K.plaster, MAT.plaster, { foot: 1, bottom: true }); const alongX = !j || j === h - 1; B.box(x + (alongX ? 0 : .4), y + (alongX ? .4 : 0), .95, x + (alongX ? 1 : .6), y + (alongX ? .6 : 1), 1.8, K.paper, MAT.glow); }
    }
    const e = C.eave, a0 = x0 - e, a1 = x1 + e, c0 = y0 - e, c1 = y1 + e, m = Math.min(a1 - a0, c1 - c0) / 2, lo = H + .12, hi = lo + m * C.roofSlope, wide = a1 - a0 >= c1 - c0; // a hipped roof
    const r0 = wide ? [a0 + m, (c0 + c1) / 2, hi] : [(a0 + a1) / 2, c0 + m, hi], r1 = wide ? [a1 - m, (c0 + c1) / 2, hi] : [(a0 + a1) / 2, c1 - m, hi], P = [[a0, c0, lo], [a1, c0, lo], [a1, c1, lo], [a0, c1, lo]], roof = (a, b2, c, d, n) => B.quad(a, b2, c, d, n, K.roof, MAT.tiles, [.9, .9, 1, 1]);
    if (wide) { roof(P[0], P[1], r1, r0, [0, -1, 1]); roof(P[2], P[3], r0, r1, [0, 1, 1]); roof(P[1], P[2], r1, r1, [1, 0, 1]); roof(P[3], P[0], r0, r0, [-1, 0, 1]); } else { roof(P[1], P[2], r1, r0, [1, 0, 1]); roof(P[3], P[0], r0, r1, [-1, 0, 1]); roof(P[0], P[1], r0, r0, [0, -1, 1]); roof(P[2], P[3], r1, r1, [0, 1, 1]); }
    B.box(a0, c0, lo - .16, a1, c1, lo, K.ridge, MAT.wood, { foot: .8, bottom: true }); B.box(r0[0] - .2, r0[1] - .2, hi - .08, r1[0] + .2, r1[1] + .2, hi + .16, K.ridge, MAT.plain);
    for (const l of b.ladders) { const ax = l.x >= x1 ? 0 : l.x < x0 ? 1 : .1; for (const k of [.15, .85]) B.box(l.x + ax * .8 + .05, l.y + k * 2 - .1, 0, l.x + ax * .8 + .17, l.y + k * 2 + .02, H + .9, K.paper, MAT.wood); for (let z = .3; z < H + .8; z += .4) B.box(l.x + ax * .8 + .07, l.y + .25, z, l.x + ax * .8 + .15, l.y + 1.65, z + .08, K.paper, MAT.wood); }
    const doors = b.doors.map(d => { const D = new Builder(); D.box(d.x - half, d.y + .38, 0, d.x + half, d.y + .62, 2.05, K.door, MAT.wood); return { d, mesh: kit.mesh(D) }; });
    return { b, mesh: kit.mesh(B), doors, cut: 99 };
  }
  function buildProp(B, p, style, n) {
    const { x, y, r } = p, box = (a, b, c, d, z0, z1, col, m = MAT.wood) => B.box(x + a, y + b, z0, x + c, y + d, z1, col, m);
    if (style === 'tree') { const c = K.leaf[n % K.leaf.length], k = r / 1.1; B.lathe(x, y, [[.2, 0], [.13, .5], [.12, 1.3]], K.timber, MAT.wood, 7); for (const [z, s, ox, oy] of [[1, 1, 0, 0], [1.55, .72, .22, -.18], [1.95, .45, -.1, .1]]) B.lathe(x + ox * k, y + oy * k, [[.05, z], [.75 * s * k, z + .08], [.95 * s * k, z + .3], [.7 * s * k, z + .58], [.02, z + .72]], c, MAT.plain, 9, .55 + z * .2); }
    else if (style === 'bush') { for (const [a, b, k, h] of [[-.45, .05, .6, .95], [.45, -.1, .6, 1.1], [0, .45, .55, .85], [.05, -.45, .55, 1]]) B.lathe(x + a * r, y + b * r, [[k * r * .75, 0], [k * r, h * .35], [k * r * .8, h * .75], [.02, h]], K.leaf[n % 2], MAT.plain, 8, .7); }
    else if (style === 'brush') for (let i = 0; i < 16; i++) { const a = i * 2.4, d = r * Math.sqrt((i + .5) / 16); B.lathe(x + Math.cos(a) * d, y + Math.sin(a) * d, [[.1, 0], [.16, .25], [.01, .55 + (i % 3) * .1]], i % 2 ? '#8d8f52' : '#76804a', MAT.plain, 5, .8); }
    else if (style === 'well') { B.lathe(x, y, [[r, 0], [r, .75], [r - .2, .75], [r - .2, .3], [.01, .3]], '#a29a88', MAT.stone, 14); for (const s of [-1, 1]) box(s * .75 - .07, -.07, s * .75 + .07, .07, .7, 2, K.timber); box(-1, -.5, 1, .5, 2, 2.12, K.roof, MAT.tiles); }
    else if (style === 'crate') { box(-r, -r, r, r, 0, 1.05, '#a07c4c'); box(-r - .03, -r - .03, r + .03, r + .03, .88, 1.08, '#7d5d38'); }
    else if (style === 'barrel') B.lathe(x, y, [[r * .85, 0], [r * 1.05, .35], [r * 1.05, .7], [r * .85, 1.05], [.01, 1.05]], '#8a6440', MAT.wood, 12);
    else if (style === 'stall') { box(-r, -r * .5, r, r * .5, 0, .85, '#8f7048'); for (const [a, b] of [[-r, -r * .5], [r - .1, -r * .5], [-r, r * .5 - .1], [r - .1, r * .5 - .1]]) box(a, b, a + .1, b + .1, .8, 1.9, K.timber); for (let i = 0; i < 6; i++) { const w = (r * 2 + .3) / 6; box(-r - .15 + i * w, -r * .65, -r - .15 + (i + 1) * w, r * .65, 1.9, 2, i % 2 ? K.paper : K.door, MAT.plain); } }
    else if (style === 'lantern') { box(-.05, -.05, .05, .05, 0, 1.6, K.timber); box(-.16, -.16, .16, .16, 1.1, 1.55, '#ffc062', MAT.glow); box(-.22, -.22, .22, .22, 1.55, 1.63, K.ridge); }
    else if (style === 'laundry') { for (const s of [-1, 1]) box(s * r - .05, -.05, s * r + .05, .05, 0, 1.7, K.timber); box(-r, -.02, r, .02, 1.62, 1.66, K.timber); for (const k of [-.9, 0, .9]) box(k - .3, -.02, k + .3, .02, .8, 1.62, k ? K.paper : '#8fa0ad', MAT.plain); }
  }
  function build(v) {
    K = { ...C.colors, ...v.biome?.iso }; // a kind of map can have its own colours (data/biomes.json)
    sun = forced ?? (rng(v.seed + ':light')() < C.duskChance ? C.times.dusk : C.times.day); // each map has its own light: same seed, same light, for everyone in the round
    if (built) { for (const h of built.houses) { kit.free(h.mesh); h.doors.forEach(d => kit.free(d.mesh)); } for (const g of built.groups) kit.free(g.mesh); kit.free(built.ground); }
    const g = new Builder(), pad = 90; /* past what a tall phone can see from the edge */ g.quad([-pad, -pad, 0], [v.width + pad, -pad, 0], [v.width + pad, v.height + pad, 0], [-pad, v.height + pad, 0], [0, 0, 1], K.earth, MAT.ground);
    const q = 8, cv = document.createElement('canvas'), c = cv.getContext('2d'), S = v.chunkSize, rw = data.tunables.road_width; cv.width = v.width * q; cv.height = v.height * q; c.scale(q, q); c.fillStyle = K.earth; c.fillRect(0, 0, v.width, v.height); // the ground is painted on a canvas; the shader roughens the edges
    c.fillStyle = K.moss; for (const f of v.cells) if (f.kind !== 'road') { c.globalAlpha = .5; c.beginPath(); c.arc((f.c + .5) * S + Math.sin(f.c * 7 + f.r) * 3, (f.r + .5) * S + Math.cos(f.r * 5 + f.c) * 3, 7, 0, 7); c.fill(); } c.globalAlpha = 1;
    c.fillStyle = K.road; const road = new Set(v.cells.filter(f => f.kind === 'road').map(f => f.c + ',' + f.r)); for (const f of v.cells) if (f.kind === 'road') { c.fillRect(f.c * S, f.r * S + S / 2 - rw / 2, S, rw); if (road.has(f.c + ',' + (f.r + 1))) c.fillRect(f.c * S + S / 2 - rw / 2, f.r * S + S / 2, rw, S); }
    if (v.river) R.drawRiver(c, v, K.water ?? '#4f7480', null);
    c.fillStyle = 'rgba(60,48,30,.35)'; for (const b of v.buildings) c.fillRect(b.walls[0] - .5, b.walls[1] - .5, b.walls[2] + 1, b.walls[3] + 1); kit.setPaint(cv, v.width, v.height);
    const cells = new Map(); (v.props ?? []).forEach((p, i) => { const k = Math.floor(p.x / CELL) + ',' + Math.floor(p.y / CELL); if (!cells.has(k)) cells.set(k, new Builder()); buildProp(cells.get(k), p, data.props?.[p.type]?.style, i); });
    if (v.river) for (const b of v.river.bridges) { // planks across the water with a rail on each side
      const x = riverX(v.river, b.y), w = v.river.w / 2 + .9, k = Math.floor(x / CELL) + ',' + Math.floor(b.y / CELL); if (!cells.has(k)) cells.set(k, new Builder()); const B = cells.get(k), y0 = b.y - b.h / 2, y1 = b.y + b.h / 2;
      B.quad([x - w, y0, .04], [x + w, y0, .04], [x + w, y1, .04], [x - w, y1, .04], [0, 0, 1], '#8f7048', MAT.wood);
      for (const y of [y0, y1 - .12]) { B.box(x - w, y, .55, x + w, y + .12, .67, K.timber, MAT.wood); for (let i = 0; i <= 4; i++) { const px = x - w + i * (w * 2 - .14) / 4; B.box(px, y, 0, px + .14, y + .12, .75, K.timber, MAT.wood); } } }
    built = { village: v, ground: kit.mesh(g), houses: v.buildings.map(buildHouse), groups: [...cells].map(([k, b]) => { const [x, y] = k.split(','); return { x: (+x + .5) * CELL, y: (+y + .5) * CELL, mesh: kit.mesh(b) }; }),
      lanterns: (v.props ?? []).filter(p => data.props?.[p.type]?.style === 'lantern') };
  }

  // Does house b stand between the camera and someone at (x, y, z)? Walks from them toward the camera.
  const CX = Math.sin(C.yaw * Math.PI / 180), CY = Math.cos(C.yaw * Math.PI / 180);
  function hides(b, x, y, z) { for (let d = .3; d < 7.5; d += .6) { const px = x + CX * d, py = y + CY * d; if (near(b.walls, px, py, C.eave) && roofZ(b, px, py) > z + d * slope) return true; } return false; }
  const headZ = (world, e) => e.onRoof ? roofZ(world.village.buildings.find(b => near(b.walls, e.x, e.y)) ?? { walls: [e.x, e.y, 0, 0] }, e.x, e.y) : 0;
  const sheetOf = e => e.role === 'civilian' || e.role === 'ninja' ? 'villager' : e.role;

  // Legs and turning as they look, kept per person and the same for everyone, so it never gives a ninja away: steps add up over distance walked, and a body swings round instead of snapping.
  const gait = new Map();
  function gaitOf(e, dt, now) {
    const to = Math.atan2(e.dir.y, e.dir.x); let g = gait.get(e.id); if (!g || now - g.at > .5 || now < g.at) gait.set(e.id, g = { steps: e.id * .37, face: to });
    g.at = now; g.steps += (e.speed ?? 0) * dt / C.strideTiles; g.face += Math.atan2(Math.sin(to - g.face), Math.cos(to - g.face)) * Math.min(1, dt * C.turnRate); return g;
  }
  function spriteOf(world, e, viewer, dt) {
    const T = world.T, sheet = sheetOf(e), age = world.time - (e.swipeAt ?? -99), dead = !e.alive, g = gaitOf(e, dt, world.time), wind = R.windupOf(world, e);
    const anim = dead ? 'fall' : wind !== null || age >= 0 && age < T.swipe_vis_s && sheet !== 'dog' ? 'attack' : (e.speed ?? 0) > .2 && !e.skid ? 'walk' : 'idle', a = kit.sheets[sheet].anims[anim] ?? {}, f = dead ? (world.time - e.diedAt) / R.deathDur(T, e) : 0;
    const t = dead ? world.time - e.diedAt : anim === 'attack' ? (wind !== null ? 0 : 1 + age / T.swipe_vis_s * (a.frames - 1)) / a.fps : anim === 'walk' ? g.steps * a.frames / a.fps : world.time + e.id * .7;
    const solid = R.bodyAlpha(world, viewer, e), hit = 1 - (world.time - (e.hitAt ?? -99)) / T.hit_flash_s;
    return { sheet, anim, t, x: e.x, y: e.y, z: headZ(world, e), face: anim === 'attack' ? Math.atan2(e.dir.y, e.dir.x) : g.face, scale: C.unitScale[sheet], sy: wind === null ? 1 : 1 - .06 * wind,
      tint: sheet === 'villager' ? T.look_colors[e.look % T.look_colors.length] : null, flash: hit > 0 && hit <= 1 ? T.accent : null, flashA: hit * .6, alpha: dead ? 1 - Math.max(0, f - .6) / .4 : solid, ghost: dead || solid < 1 ? null : e === viewer ? T.ink : C.ghost };
  }

  const traps = new Map(), trapKey = t => [t.x.toFixed(2), t.y.toFixed(2), t.kind].join(); // meshes kept while the trap lies there
  function draw(ctx, cv, world, cam, input) {
    const T = world.T, v = world.village, p = world.view, dpr = devicePixelRatio, dt = Math.max(0, Math.min(.1, world.time - last)); last = world.time; V = world;
    if (built?.village !== v) { build(v); gait.clear(); }
    const s = cam.s = Math.min(Math.sqrt(cv.width * cv.height) / C.viewTiles, cv.width / 2 / C.minSideTiles) * (cam.zoom ?? 1), /* the player's own zoom goes on top */ reachX = Math.hypot(cv.width, cv.height / Math.sin(C.elev * Math.PI / 180)) / s / 2 + 4; kit.look(cam.x, cam.y, s, .6);
    const { shown, dying } = R.shownTo(world, p); // the flat view's own rule
    // Houses open up when you are inside, when someone you can see is inside, or when they would hide you or someone you can see
    const eyes = [[p.x, p.y, .3], ...[[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].map(([a, b]) => [p.x + a, p.y + b, .1]), ...shown.filter(e => !e.onRoof).map(e => [e.x, e.y, .6])], inside = insideBuilding(v, p.x, p.y), meshes = [{ mesh: built.ground, cast: false }];
    for (const h of built.houses) { const [bx, by, w, d] = h.b.walls; if (Math.hypot(bx + w / 2 - cam.x, by + d / 2 - cam.y) > reachX + 9) continue;
      const onTop = p.onRoof && near(h.b.walls, p.x, p.y), open = !onTop && (h.b === inside || shown.some(e => !e.onRoof && near(h.b.walls, e.x, e.y)) || (!p.onRoof && eyes.some(q => hides(h.b, ...q)))), top = 5.6, goal = open ? C.cutTo : top; h.cut = Math.min(top, h.cut); h.cut += (goal - h.cut) * Math.min(1, dt * C.cutSpeed); const cut = h.cut > top - .05 ? 99 : h.cut;
      meshes.push({ mesh: h.mesh, cut }); for (const q of h.doors) if (!q.d.open) meshes.push({ mesh: q.mesh, cut }); }
    for (const g of built.groups) if (Math.hypot(g.x - cam.x, g.y - cam.y) < reachX + CELL) meshes.push({ mesh: g.mesh });
    const smoke = (a, r) => smokeReach(world, p, a, r), loose = [], B = new Builder(); for (const e of shown) if (e.role === 'ninja') addSword(B, world, e, gait.get(e.id)?.face ?? Math.atan2(e.dir.y, e.dir.x), headZ(world, e), C);
    if (B.v.length) { loose.push(kit.mesh(B)); meshes.push({ mesh: loose[0] }); }
    const laid = p.role === 'ninja' ? world.traps ?? [] : []; for (const [k, m] of traps) if (!laid.some(t => trapKey(t) === k)) { kit.free(m); traps.delete(k); }
    for (const t of laid) { const k = trapKey(t); if (!traps.has(k)) traps.set(k, kit.mesh(trapMesh(t, C))); meshes.push({ mesh: traps.get(k) }); } // only ninja see traps
    const u = p.unit, sight = { ...v, buildings: v.buildings.filter(b => near(b.walls, p.x, p.y, u.view_range)) };
    kit.draw({ meshes, sprites: [...dying, ...shown].map(e => spriteOf(world, e, p, dt)), time: world.time, sun, radius: Math.min(34, reachX), cutColor: K.section, glow: 1 + sun.lanterns * .5,
      lights: built.lanterns.map(l => ({ x: l.x, y: l.y, z: 1.4, r: 7, color: '#ffb85c', power: sun.lanterns })),
      marks: [{ kind: 5, x: p.x, y: p.y, z: headZ(world, p), r: .75, color: C.you, a: .75 }, ...world.lures.filter(l => l.until > world.time).map(l => ({ kind: 5, x: l.x, y: l.y, r: 1, color: T.accent }))],
      eye: { x: p.x, y: p.y, face: Math.atan2(p.dir.y, p.dir.x), half: u.view_deg * Math.PI / 360, range: u.view_range, dark: u.view_deg < 360 ? C.outsideCone : C.outsideSight, reach: a => smoke(a, p.onRoof ? 99 : rayReach(sight, T, p.x, p.y, a, u.view_range)) } });
    for (const m of loose) kit.free(m);

    // ---- everything else: the flat view's own drawing, laid on the ground or stood up ----
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.save();
    const flat = (e, f, z = 0) => { ctx.save(); kit.flat(ctx, (e ? headZ(world, e) : 0) + z); f(); ctx.restore(); }, up = (e, f, z = 1.35, k = .8) => { ctx.save(); kit.upright(ctx, e.x, e.y, headZ(world, e) + z, 1, k); f(); ctx.restore(); }, tall = e => e.role === 'dog' ? .4 : 1.35;
    flat(null, () => R.drawBlood(ctx, world, p), .04);
    flat(null, () => { R.drawRoute(ctx, world, p); if (p.role === 'ninja') R.drawTraps(ctx, world, false); }, .05);
    if (u.view_deg < 360 && p.alive) flat(p, () => { // a cone of sight gets a drawn edge that stops at walls, so its sides read at a glance in any light
      const a0 = Math.atan2(p.dir.y, p.dir.x), h = u.view_deg * Math.PI / 360, reach = a => smoke(a, p.onRoof ? u.view_range : rayReach(sight, T, p.x, p.y, a, u.view_range)); ctx.strokeStyle = C.coneEdge; ctx.lineCap = 'round';
      for (const [w, al] of [[C.coneEdgeW * 3, .22], [C.coneEdgeW, .9]]) { ctx.lineWidth = w; ctx.globalAlpha = al; for (const a of [a0 - h, a0 + h]) { const r = reach(a); ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a), p.y + Math.sin(a)); ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); if (r > 1) ctx.stroke(); } } }, .06);
    for (const e of shown) flat(e, () => { R.drawFacingCone(ctx, world, e); if (e.role === 'target') { ctx.strokeStyle = T.accent; ctx.lineWidth = T.target_halo_w; ctx.beginPath(); ctx.arc(e.x, e.y, bodyR(world, e) + T.target_halo_gap, 0, 7); ctx.stroke(); } }, .05);
    for (const e of shown) flat(e, () => R.drawWindup(ctx, world, e), .06);
    for (const e of shown) if (world.time - (e.swipeAt ?? -99) < T.swipe_vis_s || world.time - (e.blockedAt ?? -99) < T.block_flash_s) flat(e, () => R.drawGear(ctx, world, { ...e, hitAt: -99 }, undefined, false), .85); // the swords themselves are 3D (iso-gear.js) or part of the sprite
    flat(null, () => { for (const q of world.projectiles) { ctx.strokeStyle = T.ink; ctx.lineWidth = .2; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.dx, q.y - q.dy); ctx.stroke(); } }, .9);
    for (const c of world.clouds) up(c, () => { for (const [a, b, r] of [[-.45, .1, .6], [.45, .05, .6], [0, -.3, .7]]) { const g = ctx.createRadialGradient(c.x + a * c.r, c.y + b * c.r, 0, c.x + a * c.r, c.y + b * c.r, r * c.r); g.addColorStop(0, 'rgba(150,146,138,.85)'); g.addColorStop(1, 'rgba(150,146,138,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x + a * c.r, c.y + b * c.r, r * c.r, 0, 7); ctx.fill(); } }, .8, 1);
    for (const e of [...shown, ...dying]) up(e, () => { const [a, b] = kit.at(e.x + Math.cos(e.hitDir ?? 0), e.y + Math.sin(e.hitDir ?? 0)), [c, d] = kit.at(e.x, e.y); R.drawHit(ctx, world, e, Math.atan2(b - d, a - c)); }, .9, 1); // the blow's direction as it looks on screen
    for (const e of shown) { up(e, () => R.drawBars(ctx, world, e), tall(e)); if (p.role === 'samurai' && (e.sus?.[p.id] ?? 0) > .08) up(e, () => R.drawSuspicion(ctx, world, e, e.sus[p.id])); if (e.chatUntil > world.time) up(e, () => R.drawChat(ctx, world, e)); if (e.role === 'civilian' && (e.ai?.state === 'scared' || e.ai?.state === 'flee')) up(e, () => R.drawPanic(ctx, world, e)); if (world.debug?.ai && !world.online && e.bot && e.role === 'samurai' && e.aiState) up(e, () => R.drawAiState(ctx, world, e)); if (R.isTeammate(p, e)) up(e, () => R.drawNameplate(ctx, world, e), 1.6, C.nameplateScale); }
    for (const e of shown) if (e.role === 'target') { // a flag over the target, the same size on screen at every zoom, drawn over houses and people
      const [x, y0] = kit.at(e.x, e.y, headZ(world, e) + 2.5), z = C.targetFlagPx * dpr, y = y0 - z - Math.abs(Math.sin(world.time * 3)) * 4 * dpr; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x, y + z); ctx.lineTo(x - z * .72, y); ctx.lineTo(x, y - z); ctx.lineTo(x + z * .72, y); ctx.closePath(); ctx.strokeStyle = T.ink; ctx.lineWidth = 7 * dpr; ctx.stroke(); ctx.strokeStyle = T.background; ctx.lineWidth = 4 * dpr; ctx.stroke(); ctx.fillStyle = T.accent; ctx.fill(); ctx.restore(); }
    for (const e of world.entities) if (e.alive && e.role === 'dog' && e.barkAt !== undefined) up(e, () => R.drawBark(ctx, world, e, p), .4);
    const marks = world.entities.filter(e => e.alive && e !== p).map(e => [e, R.markKind(world, p, e)]).filter(m => m[1]);
    for (const e of world.entities) if (e.alive && world.time - (e.yellAt ?? -99) < T.yell_anim_s && (e === p || canSee(world, p, e))) flat(e, () => R.drawYell(ctx, world, e), .1);
    if (p.role === 'samurai' && world.target?.alive) flat(null, () => R.drawOrder(ctx, world, p), .1);
    for (const f of world.fx) if (world.time - f.at < f.s && (canSee(world, p, f) || Math.hypot(f.x - p.x, f.y - p.y) < 1)) flat(null, () => R.drawFx(ctx, world, f), .1);
    if (p === world.player && p.alive) flat(p, () => R.drawCooldowns(ctx, world, p), .05);
    for (const e of R.probesFor(p, shown)) up(e, () => R.drawProbe(ctx, world, e));
    if (p === world.player) flat(p, () => R.drawAim(ctx, world, p), .06);
    for (const [e, k] of marks) { flat(e, () => R.drawRing(ctx, world, e, k), .05); if (k === 'mark') flat(e, () => R.drawMarkTimer(ctx, world, e), .05); } if (p.markedUntil > world.time && p.role === 'ninja') flat(p, () => R.drawMarkTimer(ctx, world, p), .05);
    ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    R.drawEdgeIndicators(ctx, cv, world, { x: 0, y: 0, s: 1 }, [...marks, ...R.trackArrows(world, p)].map(([e, k]) => { const [x, y] = kit.at(e.x, e.y); return [{ ...e, x: x - cv.width / 2, y: y - cv.height / 2 }, k]; }));
    R.drawStick(ctx, cv, world, input, C.textHalo);
  }
  return { kit, draw, sheets: art.sprites, toWorld: (px, py) => kit.pick(px * devicePixelRatio, py * devicePixelRatio, V?.view?.onRoof ? C.wallH : .6) };
}
