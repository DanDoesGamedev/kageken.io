// Easy bots: they only know what their own vision cone shows them. Pure (no DOM).
// Ninja bot: blends in as a civilian on routine loops; if it sees the target it hunts it.
// Samurai bot: escorts the target in a ring around it, scans left and right, and attacks only visible, obviously hostile people.
import { canSee as coneSees } from './vision.js';
import { inCloud } from './consumables.js';
import { attack, revealedTo } from './combat.js';
import { step } from './player.js';
import { updateCivilian, routeWaypoints } from './civilians.js';

// #209: smoke blinds bots too: anyone standing inside a cloud is not seen (the cloud draws them as an outline only).
const canSee = (world, viewer, e) => coneSees(world, viewer, e) && !inCloud(world, e);

export function initBot(world, b) {
  if (b.role !== 'ninja') return;
  const wps = routeWaypoints(world).filter(w => Math.hypot(w.x - b.x, w.y - b.y) < world.T.chunk_size * 2);
  b.ai = { wps: wps.length ? wps : [{ x: b.x, y: b.y }], i: 0, wait: 0, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: b.x, ly: b.y };
}

const toward = (b, p) => ({ x: p.x - b.x, y: p.y - b.y });
// Obviously hostile: pinged, marked, mid-swing, or (while the target is under attack) anyone close to the target.
const hostile = (world, b, e) => e.role !== 'samurai' && e.role !== 'target' && (e.pingUntil > world.time || e.markedUntil > world.time || revealedTo(world, b, e) || e.attackUntil > world.time
  || (world.time - (world.target.hurtAt ?? -99) < world.T.bot_alarm_s && Math.hypot(e.x - world.target.x, e.y - world.target.y) < world.T.bot_alarm_radius));

// #225 hunt rule: a samurai bot leaves the escort to patrol when another living samurai is already on the target and is a human or a bot with a lower id (the lowest-id bot always stays).
function shouldHunt(world, b) {
  const t = world.target, T = world.T;
  return world.entities.some(o => o !== b && o.alive && o.role === 'samurai' && (!o.bot || o.id < b.id) && Math.hypot(o.x - t.x, o.y - t.y) <= T.bot_escort_leash * (b.hunt ? 1.5 : 1));
}
// Patrol: walk to a waypoint within bot_hunt_radius of the target, scan there a few seconds, pick another. Attacks still go through the shared `foe` check above.
function hunt(world, b, dt) {
  const T = world.T, t = world.target, h = b.hunt ??= { wp: null, wait: 0 };
  if (!h.wp || h.wait < 0) { const pts = routeWaypoints(world).filter(w => Math.hypot(w.x - t.x, w.y - t.y) <= T.bot_hunt_radius); h.wp = pts[Math.floor(world.rand() * pts.length)] ?? { x: t.x, y: t.y }; h.wait = 0; h.at = false; }
  const d = toward(b, h.wp), dist = Math.hypot(d.x, d.y);
  if (!h.at && dist > T.civ_arrive) { step(b, { ...d, run: false }, dt, world.village, T); return; }
  if (!h.at) { h.at = true; h.wait = T.bot_hunt_wait_s[0] + world.rand() * (T.bot_hunt_wait_s[1] - T.bot_hunt_wait_s[0]); }
  h.wait -= dt; if (h.wait <= 0) { h.wp = null; h.wait = -1; }
  const ang = Math.atan2(b.dir.y, b.dir.x) + Math.sin(world.time * T.bot_scan_speed * 2 + b.id) * T.bot_scan_rad * dt * 3;
  b.dir = { x: Math.cos(ang), y: Math.sin(ang) }; step(b, { x: 0, y: 0 }, dt, world.village, T);
}

export function updateBot(world, b, dt) {
  const T = world.T, t = world.target;
  if (world.time < (b.swingUntil ?? 0)) { step(b, { x: 0, y: 0 }, dt, world.village, T); return; } // rooted while swinging (#54)
  if (b.role === 'ninja') {
    if (t.alive && canSee(world, b, t)) { // hunt
      const d = toward(b, t), dist = Math.hypot(d.x, d.y);
      if (dist <= b.unit.sword_range * T.bot_engage_ratio) { b.dir = { x: d.x / dist, y: d.y / dist }; step(b, { x: 0, y: 0 }, dt, world.village, T); attack(world, b, t); }
      else if (dist > T.bot_commit_dist) { // #224 stalk: walk (silent) to a point behind the target instead of running straight at it, then commit
        const behind = { x: t.x - t.dir.x * T.bot_stalk_offset, y: t.y - t.dir.y * T.bot_stalk_offset }, w = toward(b, behind);
        step(b, { ...(Math.hypot(w.x, w.y) < 1 ? d : w), run: false }, dt, world.village, T);
      } else step(b, { ...d, run: true }, dt, world.village, T);
    } else updateCivilian(world, b, dt);
    return;
  }
  // samurai
  const foe = world.entities.filter(e => e.alive && e !== b && hostile(world, b, e) && canSee(world, b, e))
    .sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
  if (foe) {
    const d = toward(b, foe), dist = Math.hypot(d.x, d.y);
    if (dist <= b.unit.sword_range * T.bot_engage_ratio) { b.dir = { x: d.x / dist, y: d.y / dist }; step(b, { x: 0, y: 0 }, dt, world.village, T); attack(world, b, foe); }
    else step(b, { ...d, run: true }, dt, world.village, T);
    return;
  }
  if (!t.alive) return;
  // #203 investigate: a visible person this samurai is suspicious of (>= bot suspicion threshold) gets a look: turn to them and close to inspecting range, no attack.
  const sus = world.entities.filter(e => e.alive && e !== b && e.sus && (e.sus[b.id] ?? 0) >= T.suspicion_investigate && canSee(world, b, e))
    .sort((p, q) => q.sus[b.id] - p.sus[b.id])[0];
  if (sus && Math.hypot(sus.x - t.x, sus.y - t.y) <= T.bot_escort_leash * 1.5) {
    const d = toward(b, sus), dist = Math.hypot(d.x, d.y); b.dir = { x: d.x / (dist || 1), y: d.y / (dist || 1) };
    step(b, dist > T.bot_inspect_dist ? { ...d, run: false } : { x: 0, y: 0 }, dt, world.village, T); return;
  }
  if (world.time - (t.hurtAt ?? -99) < T.bot_alarm_s) { // target under attack: turn towards it and look for the attacker
    const d = toward(b, t); b.dir = { x: d.x / (Math.hypot(d.x, d.y) || 1), y: d.y / (Math.hypot(d.x, d.y) || 1) };
    if (Math.hypot(d.x, d.y) > T.bot_escort_ring) { step(b, { ...d, run: true }, dt, world.village, T); return; }
  }
  if (shouldHunt(world, b)) { hunt(world, b, dt); return; } // #225
  b.hunt = null;
  const dt2 = Math.hypot(t.x - b.x, t.y - b.y), a = (b.id * 2.4) % (Math.PI * 2);
  const spot = { x: t.x + Math.cos(a) * T.bot_escort_ring, y: t.y + Math.sin(a) * T.bot_escort_ring }, d = toward(b, spot);
  // #199 hysteresis: start walking to the spot only once it is bot_hold_enter away, stop once within bot_hold_exit, so the samurai never flickers walk/idle.
  const off = Math.hypot(d.x, d.y);
  if (dt2 > T.bot_escort_leash) b.escorting = true; else if (off > T.bot_hold_enter) b.escorting = true; else if (off < T.bot_hold_exit) b.escorting = false;
  if (b.escorting) {
    step(b, { ...d, run: dt2 > T.bot_escort_leash * 2 }, dt, world.village, T);
  } else { // hold position and scan, so the cone sweeps the crowd
    const base = Math.atan2(t.y - b.y, t.x - b.x) + Math.PI, ang = base + Math.sin(world.time * T.bot_scan_speed + b.id) * T.bot_scan_rad;
    b.dir = { x: Math.cos(ang), y: Math.sin(ang) }; step(b, { x: 0, y: 0 }, dt, world.village, T);
  }
}
