// Level events and world effects that are not one unit's AI: traps (#254), civilian blockade (#271), target house stops (#272), dogs (#260).
// All chances and sizes are tunables; setting a chance or count to 0 disables the event, so a level config can toggle each. Pure (no DOM).
import { spawn, living } from './world.js';
import { emitNoise } from './noise.js';
import { pointAt } from './target.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const routePoint = (v, f) => { let s = f * v.routeLength; const r = v.route; for (let k = 1; k < r.length; k++) { const l = Math.hypot(r[k].x - r[k - 1].x, r[k].y - r[k - 1].y); if (s <= l) return { x: r[k - 1].x + (r[k].x - r[k - 1].x) * s / l, y: r[k - 1].y + (r[k].y - r[k - 1].y) * s / l }; s -= l; } return r[r.length - 1]; };
export const civAi = (x, y, extra = {}) => ({ wps: [{ x, y }], i: 0, wait: 0, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: x, ly: y, ...extra });

// Called once per round after the target exists.
export function setupEvents(world) {
  const T = world.T, v = world.village, t = world.target;
  // #271 blockade: one site on the road in the middle of the route.
  if (T.blockade_chance > 0 && world.rand() < T.blockade_chance) {
    const [f0, f1] = T.blockade_route_frac, p = routePoint(v, f0 + world.rand() * (f1 - f0));
    world.blockade = { x: p.x, y: p.y, state: 'idle', members: [], formAt: 0, yellAt: 0 };
  }
  // #272 target stops: 1-2 seeded points where the target steps off the route to a house door and chats with a civilian.
  t.stops = [];
  for (let i = 0, n = Math.max(0, Math.round(T.target_stops)); i < n; i++) {
    const s = t.route.total * (0.2 + 0.6 * (i + world.rand()) / n), p = pointAt(world, s); let best = null;
    for (const b of v.buildings) for (const d of b.doors) {
      const out = { x: d.x, y: d.y + (d.y > b.walls[1] + b.walls[3] / 2 ? T.target_stop_detour : -T.target_stop_detour) }, k = dist(out, p);
      if (k <= T.target_stop_reach && (!best || k < best.k) && !t.stops.some(o => dist(o, out) < 4)) best = { k, x: out.x, y: out.y };
    }
    if (best) t.stops.push({ s, x: best.x, y: best.y, done: false, at: null });
  }
  // #260 dogs: rare, 0..dog_max, each placed at a random street waypoint.
  if (world.data.units.dog) for (let i = 0; i < T.dog_max; i++) if (world.rand() < T.dog_chance) {
    const w = v.route[1 + Math.floor(world.rand() * (v.route.length - 2))], near = [...v.waypoints].filter(q => dist(q, w) < T.chunk_size * 1.5).slice(0, 4);
    spawn(world, 'dog', w.x, w.y + (world.rand() - 0.5) * 3, { look: 0, ai: civAi(w.x, w.y, { wps: near.length ? near : [w] }) });
  }
}

const disperse = world => {
  const b = world.blockade; if (!b || b.state === 'done') return; b.state = 'done';
  for (const m of b.members) if (m.alive && m.ai.state === 'block') { m.ai.delay = world.rand() * 0.6; m.ai.from = { x: b.x, y: b.y }; m.ai.state = 'scared'; }
};
export const blockadeHolds = world => world.blockade && (world.blockade.state === 'forming' || world.blockade.state === 'holding');
// A samurai yell near the blockade (human yells call this; bots use it from updateEvents).
export function yellAtBlockade(world, user) {
  const b = world.blockade; if (!b || b.state !== 'holding' || dist(user, b) > world.T.blockade_yell_range) return false;
  disperse(world); return true;
}

export function updateEvents(world, dt) {
  const T = world.T, now = world.time;
  world.calls = (world.calls ?? []).filter(k => now - k.t < 3);
  world.traps = (world.traps ?? []).filter(k => k.until > now && !k.used);
  // traps: only samurai trigger them
  for (const tr of world.traps) for (const e of living(world, x => x.role === 'samurai' && !x.onRoof)) if (dist(e, tr) <= tr.r) {
    if (tr.kind === 'slow') e.slowUntil = now + T.caltrop_slow_s;
    else if (tr.kind === 'root') { e.swingUntil = Math.max(e.swingUntil ?? 0, now + T.rope_root_s); e.roll = null; tr.used = true; }
  }
  for (const e of world.entities) if (e.alive && e.slowUntil !== undefined) e.slowMult = e.slowUntil > now ? T.caltrop_slow : 1;
  const b = world.blockade; if (!b || b.state === 'done') return;
  const t = world.target;
  if (b.state === 'idle' && t?.alive && dist(t, b) <= T.blockade_trigger_dist) {
    const cs = living(world, e => e.role === 'civilian' && e.ai.state === 'routine').sort((p, q) => dist(p, b) - dist(q, b)).slice(0, Math.round(T.blockade_size));
    if (cs.length < 2) { b.state = 'done'; return; }
    cs.forEach((c, i) => { const a = (i / cs.length) * Math.PI, g = { x: b.x + Math.cos(a) * 1.6 - 0.2, y: b.y + Math.sin(a - Math.PI / 2) * 1.6 }; c.ai.state = 'block'; c.ai.goal = g; c.ai.face = { x: -1, y: 0 }; b.members.push(c); });
    b.state = 'forming'; b.formAt = now; return;
  }
  if (b.state === 'forming' || b.state === 'holding') {
    b.members = b.members.filter(m => m.alive && m.ai.state === 'block');
    if (b.members.length < 2) { disperse(world); return; } // scared away
    if (b.state === 'forming' && now - b.formAt >= T.blockade_form_s) b.state = 'holding'; // full size
    if (now - b.formAt > T.blockade_max_s) { disperse(world); return; } // failsafe so a round never hangs on it
    if (b.state === 'holding') {
      const sam = living(world, e => e.role === 'samurai' && e.bot && dist(e, b) <= T.blockade_yell_range).sort((p, q) => dist(p, b) - dist(q, b))[0];
      if (!sam) b.yellAt = 0;
      else {
        const [d0, d1] = T.blockade_yell_delay_s; if (!b.yellAt) b.yellAt = now + d0 + world.rand() * (d1 - d0);
        if (now >= b.yellAt) { sam.yellAt = now; sam.yellDir = Math.atan2(b.y - sam.y, b.x - sam.x); emitNoise(world, sam, 'samurai_voice'); disperse(world); }
      }
    }
  }
}
