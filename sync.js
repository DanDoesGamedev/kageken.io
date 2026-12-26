// Online state sync (#18). Pure (no DOM, no network): commands, snapshots, interpolation, prediction, rewind.
// The host runs the only real simulation. A joiner sends commands, predicts its own movement, and draws everyone else a little in the past.
import { step } from './player.js';
import { inCloud, smokeAlpha, smokeHides, smokeReach, canSee, insideBuilding } from './vision.js';
import { heardNoise, noiseMarked } from './noise.js';
import { revealedTo, knows } from './combat.js';
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const ROLES = ['civilian', 'ninja', 'samurai', 'target', 'dog'], LONG_AGO = -99;

// ---- Commands: one per joiner frame. { n: number, d: ms, x, y, r: run, i: interact, a: 1 | [x, y] attack, s: [slot ids], p: [slot, x, y] tap, v: next view, w: world time on the joiner's screen }
const finite = (v, max = 1e5) => typeof v === 'number' && Math.abs(v) <= max;
export function makeCmd(n, dt, inp, w) {
  const c = { n, d: Math.max(1, Math.min(100, Math.round(dt * 1000))), x: r2(inp.x), y: r2(inp.y) };
  if (inp.look) c.l = r3(Math.atan2(inp.look.y, inp.look.x)); if (inp.run) c.r = 1; if (inp.interact) c.i = 1; if (inp.next) c.v = 1;
  if (inp.atk) c.a = inp.atk.aim ? [r2(inp.atk.aim.x), r2(inp.atk.aim.y)] : 1;
  if (inp.slots?.length) c.s = inp.slots; if (inp.tap) c.p = [inp.tap.slot, r2(inp.tap.x), r2(inp.tap.y)];
  if (c.a || c.p || c.s) c.w = r3(w);
  return c;
}
// Never trust the sender: anything malformed is dropped whole.
export function cleanCmd(c) {
  if (!c || !Number.isInteger(c.n) || c.n < 1 || !finite(c.d, 100) || c.d < 1 || !finite(c.x, 1.01) || !finite(c.y, 1.01)) return null;
  const id = s => typeof s === 'string' && s.length < 24, o = { n: c.n, d: c.d, x: c.x, y: c.y, r: !!c.r, i: !!c.i, v: !!c.v, w: finite(c.w) ? c.w : null, look: finite(c.l, 4) ? { x: Math.cos(c.l), y: Math.sin(c.l) } : null, a: null, p: null, s: [] };
  if (c.a === 1) o.a = { aim: null }; else if (Array.isArray(c.a) && finite(c.a[0]) && finite(c.a[1])) o.a = { aim: { x: c.a[0], y: c.a[1] } };
  if (Array.isArray(c.p) && id(c.p[0]) && finite(c.p[1]) && finite(c.p[2])) o.p = { slot: c.p[0], x: c.p[1], y: c.p[2] };
  if (Array.isArray(c.s)) o.s = c.s.filter(id).slice(0, 4);
  return o;
}

// ---- Rewind: a joiner aims at people where its screen shows them, a moment ago. Hits and taps are judged against those positions, at most `net_rewind_max_s` back.
export function remember(world) {
  const h = world.past ??= [], keep = world.T.net_rewind_max_s + 0.1;
  h.push({ t: world.time, at: world.entities.map(e => [e.x, e.y]) }); while (h.length && h[0].t < world.time - keep) h.shift();
}
export function rewound(world, t, me, fn) {
  const h = world.past ?? [], want = Math.max(t ?? world.time, world.time - world.T.net_rewind_max_s); let k = h.length - 1; while (k > 0 && h[k].t > want) k--;
  if (k < 0 || want >= h[h.length - 1].t) return fn();
  const now = world.entities.map(e => [e.x, e.y]), old = h[k].at;
  world.entities.forEach((e, i) => { if (e !== me && old[i]) [e.x, e.y] = old[i]; });
  try { return fn(); } finally { world.entities.forEach((e, i) => { if (e !== me && now[i]) [e.x, e.y] = now[i]; }); }
}

// ---- Prediction: the parts of a player that movement needs. The host sends them, the joiner replays its unanswered commands on top.
const packMove = (world, p) => [r3(p.x), r3(p.y), r3(p.dir.x), r3(p.dir.y), r3(p.runT ?? 0), p.wind === undefined ? 0 : [r3(p.wind), p.winded ? 1 : 0], r3(p.vx ?? 0), r3(p.vy ?? 0), p.onRoof ? 1 : 0,
  r3(Math.max(0, (p.swingUntil ?? 0) - world.time)), p.channel ? 1 : 0, r2(p.slowMult ?? 1), p.skid ? 1 : 0];
export function unpackMove(m, unit) {
  return { unit, x: m[0], y: m[1], dir: { x: m[2], y: m[3] }, runT: m[4], wind: m[5] ? m[5][0] : undefined, winded: !!(m[5] && m[5][1]), vx: m[6], vy: m[7], onRoof: !!m[8], root: m[9], channel: !!m[10], slowMult: m[11], skid: !!m[12], speed: 0, sprinting: false, events: [] };
}
// Play one command on a predicted player. `c.did` = what the joiner already started locally: { root, dir }.
export function moveCmd(p, c, village, T) {
  const dt = c.d / 1000; step(p, p.channel || p.root > 0 ? { x: 0, y: 0 } : { x: c.x, y: c.y, look: c.l === undefined ? null : { x: Math.cos(c.l), y: Math.sin(c.l) }, run: !!c.r, interact: !!c.i }, dt, village, T);
  p.root = Math.max(0, p.root - dt); p.events.length = 0;
  if (c.did?.dir) p.dir = { ...c.did.dir }; if (c.did?.root) { p.root = c.did.root; p.vx = p.vy = 0; }
}

// ---- Snapshots
// #19 what `view` may know about `e`, by the same rules the screen uses (render.js): 'see' = the body is drawn; 'track' = a teammate or the target out of sight (edge arrow);
// 'hear' = a noise ring or ping, a place without a face; null = nothing, and nothing is sent.
export function sense(world, view, e) {
  const now = world.time, smoke = inCloud(world, e); if (e !== view && smokeHides(world, view, e)) return null; // nothing about someone the smoke hides
  if (e === view || canSee(world, view, e) || (e.role === 'target' && view.role === 'samurai' && !smoke)) return 'see';
  if (!e.alive) return null;
  if (view.role === 'samurai' && (e.markedUntil > now || revealedTo(world, view, e))) return 'see';
  if ((e.role === view.role && (e.role === 'ninja' || e.role === 'samurai')) || (e.role === 'target' && view.role === 'samurai')) return 'track';
  if ((!smoke && e.pingUntil > now) || noiseMarked(world, view, e) || (e.role === 'dog' && now - (e.barkAt ?? LONG_AGO) < world.T.dog_alert_s && Math.hypot(e.x - view.x, e.y - view.y) <= world.T.bark_noise_radius)) return 'hear';
  return null;
}
// A ninja in the crowd goes out as a civilian unless the viewer is a teammate or can tell: marked, revealed, or sword out.
const exposed = (world, view, e) => view.role === 'ninja' || e.markedUntil > world.time || revealedTo(world, view, e) || knows(world, view, e) || world.time - (e.armedAt ?? LONG_AGO) < world.T.ninja_sword_show_s + world.T.swipe_sheathe_s;

const fresh = (t, now, s = 4) => t !== undefined && t > now - s;
// One entity as one viewer senses it. `id` is that viewer's own number for it.
function packEntity(world, view, e, how, id) {
  const now = world.time, o = { i: id, x: r2(e.x), y: r2(e.y) }, mate = e.role === view.role, smoke = inCloud(world, e);
  if (e.pingUntil > now && !smoke) o.pg = r2(e.pingUntil);
  const heard = heardNoise(world, view, e); if (heard) o.nz = [heard.r, r2(heard.t)];
  if (e.role === 'dog' && fresh(e.barkAt, now)) o.bk = r2(e.barkAt);
  if (how !== 'see') { o.u = 1; if (how === 'track' || o.bk) o.r = ROLES.indexOf(e.role); if (how === 'track') o.n = e.name; return o; }
  o.r = ROLES.indexOf(e.role === 'ninja' && !exposed(world, view, e) ? 'civilian' : e.role); o.d = r2(Math.atan2(e.dir.y, e.dir.x)); o.s = r1(e.speed); o.k = e.look;
  const f = (e.sprinting ? 1 : 0) | (e.onRoof ? 2 : 0) | (e.shout ? 4 : 0) | (e.permanentDeath ? 8 : 0); if (f) o.f = f;
  if (e === view) { o.h = [r2(e.hp), e.maxHp]; if (e.role === 'samurai') o.st = e.strikes; }
  else if (e.hp < e.maxHp && e.role !== 'civilian') o.h = [r2(Math.max(0, e.hp) / e.maxHp), 1]; // the bar over a hurt player or the target, as on screen
  if (mate) o.n = e.name;
  if (e.markedUntil > now && (view.role === 'samurai' || e === view)) o.mk = [r2(e.markedUntil), r2(e.markedAt ?? LONG_AGO)];
  if (e.knownUntil > now && (view.role === 'samurai' || e === view)) o.kn = r2(e.knownUntil);
  const rv = Math.max(e.revealTo?.[view.id] ?? 0, e.nearTo?.[view.id] ?? 0); if (rv > now) o.rv = r2(rv);
  if (fresh(e.swipeAt, now)) o.sw = r2(e.swipeAt); if (fresh(e.armedAt, now)) o.ar = r2(e.armedAt); if (fresh(e.hitAt, now)) { o.ht = r2(e.hitAt); o.hd = r2(e.hitDir ?? 0); }
  if (fresh(e.blockedAt, now)) o.bl = [r2(e.blockedAt), r2(e.blockFrom)]; if (fresh(e.yellAt, now)) o.yl = [r2(e.yellAt), r2(e.yellDir)];
  if (e.channel) o.ch = [r2(e.channel.start), r2(e.channel.until)]; if (e.windup) o.wu = [r2(e.windup.at), r2(e.windup.hit)];
  if (smokeAlpha(world, e) < 1) o.sm = r2(e.smokedAt ?? now); if (view.role === 'samurai' ? e.probe?.[view.id]?.on : e === view && Object.values(e.probe ?? {}).some(p => p.on)) o.pb = 1; // being checked, not how far along
  if (e.chatUntil > now) o.ct = r2(e.chatUntil);
  if (view.role === 'samurai' && (e.sus?.[view.id] ?? 0) > 0.05) o.su = r2(e.sus[view.id]);
  if (e.role === 'civilian' && (e.ai?.state === 'scared' || e.ai?.state === 'flee')) o.pn = e.ai.state === 'flee' ? 2 : 1;
  if (!e.alive) o.dd = r2(e.diedAt ?? LONG_AGO);
  return o;
}

// The world as `me` (a remote human) may know it. `view` = who the camera follows (itself, or a teammate once dead). `ids` = Map entity id -> number, kept per joiner:
// numbers are random and change whenever someone drops out of the senses, so they say nothing about roles and cannot be used to follow a person unseen.
export function snapshot(world, me, view, ack, ids = new Map()) {
  const now = world.time, t = world.target, doors = [], sees = (x, y) => canSee(world, view, { x, y }), near = c => Math.hypot(c.x - view.x, c.y - view.y) < world.T.net_near_tiles; let k = 0;
  const known = world.entities.filter(e => e.alive || e === me || now - (e.diedAt ?? LONG_AGO) < 4).map(e => [e, e === me ? 'see' : sense(world, view, e)]).filter(x => x[1]), now_ = new Set(known.map(([e]) => e.id)), used = new Set(ids.values());
  for (const id of ids.keys()) if (!now_.has(id)) ids.delete(id);
  for (const id of now_) if (!ids.has(id)) { let n; do n = 1 + Math.floor(Math.random() * 1e6); while (used.has(n)); used.add(n); ids.set(id, n); }
  const s = { t: r3(now), q: ack, v: ids.get(view.id), me: { i: ids.get(me.id), m: packMove(world, me), cd: Object.fromEntries(Object.entries(me.cd).filter(([, u]) => u > now).map(([id, u]) => [id, r2(u)])), lo: me.loadout?.map(l => l.charges) } };
  s.e = known.map(([e, how]) => packEntity(world, view, e, how, ids.get(e.id))).sort((a, b) => a.i - b.i); // sorted: spawn order would give roles away
  s.tm = world.entities.filter(e => e.role === me.role).map(e => [e.name, e.alive ? 1 : 0]);
  s.tg = { s: r1(t.routeS) };
  if (view.role === 'samurai') { if (t.order) s.tg.o = [t.order.type, r2(t.order.x ?? 0), r2(t.order.y ?? 0)]; if (t.lastOrder && fresh(t.lastOrder.at, now)) s.tg.l = [t.lastOrder.type, r2(t.lastOrder.x), r2(t.lastOrder.y), r2(t.lastOrder.at), t.lastOrder.by === view ? 1 : 0]; }
  const home = insideBuilding(world.village, view.x, view.y);
  for (const b of world.village.buildings) for (const d of b.doors) { if (d.open && (b === home || sees(d.x, d.y + 0.5) || Math.hypot(d.x - view.x, d.y - view.y) < world.T.door_open_radius)) doors.push(k); k++; } // an open door means someone is there
  if (doors.length) s.dr = doors;
  const put = (key, list, f) => { if (list.length) s[key] = list.map(f); };
  put('cl', world.clouds.filter(near), c => [r2(c.x), r2(c.y), c.r, r2(c.until)]); put('lu', world.lures.filter(near), c => [r2(c.x), r2(c.y), r2(c.until)]);
  if (view.role === 'ninja') put('tr', world.traps.filter(near), c => [r2(c.x), r2(c.y), c.r, c.kind]);
  put('bd', (world.blood ?? []).filter(b => near(b) && sees(b.x, b.y)), b => [r1(b.x), r1(b.y), r1(b.at)]);
  put('pr', world.projectiles.filter(p => p.owner === me || sees(p.x, p.y)), p => [r2(p.x), r2(p.y), r3(p.dx), r3(p.dy), p.speed]);
  put('fx', world.fx.filter(f => now - f.at < f.s && (sees(f.x, f.y) || Math.hypot(f.x - view.x, f.y - view.y) < 1)), f => [f.kind, r2(f.x), r2(f.y), f.r, r2(f.at), f.s, r2(f.fx ?? 0), r2(f.fy ?? 0)]);
  return s;
}

// Fill a drawable entity from its row, keeping the object so the camera and HUD can hold on to it.
function unpackEntity(world, e, o, viewId) {
  const role = ROLES[o.r] ?? 'civilian', at = v => v ?? LONG_AGO;
  return Object.assign(e, { id: o.i, role, unit: world.data.units[role], unseen: !!o.u, x: o.x, y: o.y, dir: { x: Math.cos(o.d ?? 0), y: Math.sin(o.d ?? 0) }, speed: o.s ?? 0, look: o.k ?? 0, sprinting: !!(o.f & 1), onRoof: !!(o.f & 2), shout: !!(o.f & 4), permanentDeath: !!(o.f & 8),
    hp: o.h?.[0] ?? 1, maxHp: o.h?.[1] ?? 1, bar: !!o.h, name: o.n ?? '', strikes: o.st ?? 0, markedUntil: o.mk?.[0] ?? 0, markedAt: at(o.mk?.[1]), knownUntil: o.kn ?? 0, pingUntil: o.pg ?? 0, revealTo: {}, nearTo: o.rv ? { [viewId]: o.rv } : {},
    swipeAt: at(o.sw), armedAt: at(o.ar), hitAt: at(o.ht), hitDir: o.hd ?? 0, blockedAt: at(o.bl?.[0]), blockFrom: o.bl?.[1] ?? 0, yellAt: at(o.yl?.[0]), yellDir: o.yl?.[1] ?? 0, barkAt: o.bk, channel: o.ch ? { start: o.ch[0], until: o.ch[1] } : null,
    windup: o.wu ? { at: o.wu[0], hit: o.wu[1] } : null, smokedAt: o.sm, probe: o.pb ? { [viewId]: { on: true } } : {}, chatUntil: o.ct ?? 0, noise: o.nz ? { r: o.nz[0], t: o.nz[1] } : null, sus: o.su ? { [viewId]: o.su } : {}, ai: { state: ['', 'scared', 'flee'][o.pn ?? 0] },
    alive: o.dd === undefined, diedAt: o.dd, cd: e.cd ?? {} });
}

const spin = (a, b, f) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * f; };

// Rebuild a joiner's world for time `at` from the snapshots around it: states from the older one, positions blended towards the newer.
export function showAt(world, buf, at) {
  let k = buf.length - 1; while (k > 0 && buf[k].t > at) k--;
  const a = buf[k], b = buf[k + 1], f = b ? Math.max(0, Math.min(1, (at - a.t) / (b.t - a.t))) : 0, next = new Map((b?.e ?? []).map(o => [o.i, o])), known = world.known ??= new Map(), T = world.T;
  world.time = at; world.entities = a.e.map(o => {
    const n = next.get(o.i), near = n && Math.hypot(n.x - o.x, n.y - o.y) < T.net_snap_tiles;
    let e = known.get(o.i); if (!e) known.set(o.i, e = {});
    return unpackEntity(world, e, near ? { ...o, x: o.x + (n.x - o.x) * f, y: o.y + (n.y - o.y) * f, d: spin(o.d ?? 0, n.d ?? 0, f) } : o, a.v);
  });
  for (const id of known.keys()) if (!a.e.some(o => o.i === id) && id !== a.me.i) known.delete(id);
  world.view = known.get(a.v) ?? world.view; const late = Math.max(0, at - a.t), t = world.target;
  t.routeS = a.tg.s; t.order = a.tg.o ? { type: a.tg.o[0], x: a.tg.o[1], y: a.tg.o[2] } : null; t.lastOrder = a.tg.l ? { type: a.tg.l[0], x: a.tg.l[1], y: a.tg.l[2], at: a.tg.l[3], by: a.tg.l[4] ? world.view : null } : null;
  const seen = world.entities.find(e => e.role === 'target'); t.alive = seen ? seen.alive : true; if (seen) { t.x = seen.x; t.y = seen.y; }
  world.roster = a.tm.map(([name, alive]) => ({ name, alive: !!alive }));
  const open = new Set(a.dr ?? []); let d = 0; for (const h of world.village.buildings) for (const door of h.doors) door.open = open.has(d++);
  world.clouds = (a.cl ?? []).map(c => ({ x: c[0], y: c[1], r: c[2], until: c[3] })); world.traps = (a.tr ?? []).map(c => ({ x: c[0], y: c[1], r: c[2], kind: c[3] })); world.lures = (a.lu ?? []).map(c => ({ x: c[0], y: c[1], until: c[2] }));
  world.blood = (a.bd ?? []).map(b => ({ x: b[0], y: b[1], at: b[2] }));
  world.projectiles = (a.pr ?? []).map(p => ({ x: p[0] + p[2] * p[4] * late, y: p[1] + p[3] * p[4] * late, dx: p[2], dy: p[3] }));
  world.fx = (a.fx ?? []).map(v => ({ kind: v[0], x: v[1], y: v[2], r: v[3], at: v[4], s: v[5], fx: v[6], fy: v[7] }));
}
