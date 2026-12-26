// The target: walks the route at 0.6x ninja walk speed, cowers near combat, runs to a samurai when hit, obeys samurai orders and returns to the route.
import { spawn, living } from './world.js';
import { step } from './player.js';
import { civAi, blockadeHolds } from './events.js';

export function spawnTarget(world, ninjaCount) {
  const T = world.T, v = world.village;
  const t = spawn(world, 'target', v.A.x, v.A.y, { hp: (T.target_hp_base + T.target_hp_per_ninja * ninjaCount) * (v.biome?.target_hp_mult ?? 1), look: 0 });
  t.maxHp = t.hp;
  const cum = [0]; v.route.forEach((p, i) => { if (i) cum.push(cum[i - 1] + Math.hypot(p.x - v.route[i - 1].x, p.y - v.route[i - 1].y)); });
  Object.assign(t, { routeS: 0, route: { cum, total: cum[cum.length - 1] }, order: null, cowerUntil: 0, arrived: false });
  world.target = t;
  return t;
}

export function pointAt(world, s) {
  const r = world.village.route, { cum, total } = world.target.route; s = Math.max(0, Math.min(total, s));
  let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
  const f = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
  return { x: r[i - 1].x + (r[i].x - r[i - 1].x) * f, y: r[i - 1].y + (r[i].y - r[i - 1].y) * f };
}

// #217: arc length of the route point nearest (x, y), so a target led off the path and back resumes from the closest segment, not its old spot.
export function nearestS(world, x, y) {
  const r = world.village.route, { cum } = world.target.route; let best = Infinity, bs = 0;
  for (let i = 1; i < r.length; i++) {
    const ax = r[i - 1].x, ay = r[i - 1].y, vx = r[i].x - ax, vy = r[i].y - ay, l2 = vx * vx + vy * vy || 1;
    const f = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)), d = Math.hypot(ax + vx * f - x, ay + vy * f - y);
    if (d < best) { best = d; bs = cum[i - 1] + f * (cum[i] - cum[i - 1]); }
  }
  return bs;
}

// Samurai "Direct target": {type:'stop'} | {type:'move', x, y} | {type:'go'} (resume). Ignored while cowering.
export function orderTarget(world, order, by = null) {
  const t = world.target; if (!t?.alive || world.time < t.cowerUntil) return false;
  t.order = order.type === 'go' ? null : order;
  t.leader = order.type === 'go' ? null : (by ?? t.leader ?? null); // #216: the last samurai to command it; once a move is done the target follows them until 'go'
  return true;
}

export function updateTarget(world, dt) {
  const t = world.target, T = world.T; if (!t?.alive) return;
  // Combat nearby (heard within the combat radius) makes it cower.
  for (const e of living(world)) if (e !== t && e.noise?.id === 'combat' && world.time - e.noise.t < 1 && Math.hypot(e.x - t.x, e.y - t.y) <= T.target_cower_radius) t.cowerUntil = world.time + T.target_cower_s;
  let gx = 0, gy = 0, run = false;
  // Hit: run to the nearest living samurai for target_flee_s (data flag `flee_on_hit`, #110). No samurai left: cower instead.
  const fleeing = t.unit.flee_on_hit && world.time - (t.hurtAt ?? -99) < T.target_flee_s;
  const guard = fleeing && living(world, e => e.role === 'samurai').sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
  if (fleeing && !guard) t.cowerUntil = Math.max(t.cowerUntil, world.time + T.target_cower_s);
  if (guard) {
    t.offRoute = true;
    if (Math.hypot(guard.x - t.x, guard.y - t.y) > T.target_flee_arrive) { gx = guard.x - t.x; gy = guard.y - t.y; run = true; }
  } else if (t.arrived || world.time < t.cowerUntil || t.order?.type === 'stop') { if (t.order?.type === 'stop' || guard) t.offRoute = true; }
  else if (!t.order && t.leader && !t.leader.alive) { t.leader = null; } // #216: leader died: back to the route
  else if (!t.order && t.leader) { // #216 follow the commanding samurai, holding target_follow_dist away
    t.offRoute = true; const dx = t.leader.x - t.x, dy = t.leader.y - t.y;
    if (Math.hypot(dx, dy) > T.target_follow_dist) { gx = dx; gy = dy; }
  }
  else if (t.order?.type === 'move') {
    t.offRoute = true; gx = t.order.x - t.x; gy = t.order.y - t.y;
    if (Math.hypot(gx, gy) < 1) { t.order = null; gx = gy = 0; }
  } else if (blockadeHolds(world) && Math.hypot(world.blockade.x - t.x, world.blockade.y - t.y) < T.blockade_stop_dist) { t.offRoute = false; // #271 held up by a civilian blockade until it breaks
  } else if (t.stop || (!t.offRoute && t.stops?.some(x => !x.done && t.routeS >= x.s))) { // #272 step off the route to a house door and chat with a civilian
    const st = t.stop ??= t.stops.find(x => !x.done && t.routeS >= x.s); t.offRoute = true;
    st.start ??= world.time;
    if (!st.at && world.time - st.start > T.target_stop_timeout_s) { st.done = true; t.stop = null; } // could not reach the door (a wall in the way): skip it
    else if (!st.at) { if (Math.hypot(st.x - t.x, st.y - t.y) > 1) { gx = st.x - t.x; gy = st.y - t.y; } else { st.at = world.time; t.chatUntil = world.time + T.target_stop_s; st.pal = spawn(world, 'civilian', st.x + 1, st.y, { look: Math.floor(world.rand() * T.civilian_looks), ai: civAi(st.x + 1, st.y, { state: 'chat', until: world.time + T.target_stop_s, partner: t }) }); st.pal.chatUntil = t.chatUntil; } }
    else if (world.time - st.at >= T.target_stop_s) { st.done = true; t.stop = null; if (st.pal?.alive && st.pal.ai.state === 'chat') st.pal.ai.state = 'routine'; }
  } else if (world.lures.some(l => l.until > world.time && l !== t.lureDone && Math.hypot(l.x - t.x, l.y - t.y) <= T.target_lure_radius)) { // #269 a noisemaker draws the target too: walk over, linger, resume
    const l = world.lures.find(l => l.until > world.time && l !== t.lureDone && Math.hypot(l.x - t.x, l.y - t.y) <= T.target_lure_radius); t.offRoute = true;
    if (Math.hypot(l.x - t.x, l.y - t.y) > T.target_lure_arrive) { gx = l.x - t.x; gy = l.y - t.y; t.lureHold = null; }
    else { t.lureHold ??= world.time + T.target_lure_pause_s; if (world.time >= t.lureHold) { t.lureDone = l; t.lureHold = null; } }
  } else {
    if (t.offRoute) { t.routeS = nearestS(world, t.x, t.y); t.offRoute = false; } // #217: resume from the nearest route point
    const here = pointAt(world, t.routeS), far = Math.hypot(here.x - t.x, here.y - t.y) > T.target_return_dist;
    const goal = far ? here : pointAt(world, t.routeS + T.target_lead);
    gx = goal.x - t.x; gy = goal.y - t.y;
    if (!far) t.routeS = Math.min(t.route.total, t.routeS + t.speed * dt);
    if (Math.hypot(world.village.B.x - t.x, world.village.B.y - t.y) < T.target_arrive) t.arrived = true;
  }
  // Unstick: wanting to move but not moving (wedged on a wall or prop, e.g. after being lured or sent to a door) puts the target back on the nearest route point.
  const px = t.x, py = t.y; step(t, { x: gx, y: gy, run }, dt, world.village, T);
  if ((gx || gy) && Math.hypot(t.x - px, t.y - py) < 0.2 * dt * t.unit.walk_speed) { t.stuckT = (t.stuckT ?? 0) + dt; if (t.stuckT > T.target_stuck_s) { const s = nearestS(world, t.x, t.y), p = pointAt(world, s); t.x = p.x; t.y = p.y; t.routeS = s; t.offRoute = false; t.stuckT = 0; t.lureDone = world.lures[0] ?? t.lureDone; if (t.stop) { t.stop.done = true; t.stop = null; } } } else t.stuckT = 0;
}
