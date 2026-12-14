// Civilian AI: ~civilian_count villagers looping routine waypoints; flee from kills and Clear Area; gather at noisemakers.
import { spawn, living } from './world.js';
import { step } from './player.js';

export function routeWaypoints(world) {
  const v = world.village;
  // Chunk waypoints plus points along the road so civilians fill the streets too.
  return [...v.waypoints, ...v.route.slice(1, -1).map(p => ({ x: p.x, y: p.y + (world.rand() - 0.5) * 3 }))];
}

export function spawnCivilians(world) {
  const T = world.T, wps = routeWaypoints(world);
  for (let i = 0; i < T.civilian_count; i++) {
    const home = wps[Math.floor(world.rand() * wps.length)];
    const near = wps.filter(w => Math.hypot(w.x - home.x, w.y - home.y) < T.chunk_size * (1 + T.civ_roam_cells)).sort(() => world.rand() - 0.5).slice(0, 3 + Math.floor(world.rand() * 3));
    spawn(world, 'civilian', home.x, home.y, { look: Math.floor(world.rand() * T.civilian_looks),
      ai: { wps: near.length ? near : [home], i: 0, wait: world.rand() * 2, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: home.x, ly: home.y } });
  }
}

// Make civilians near (x,y) flee after a random delay (0..maxDelay seconds). Used by kills (#10) and Clear Area (#11).
export function scare(world, x, y, radius, maxDelay = 0) {
  for (const c of living(world, e => e.role === 'civilian')) {
    if (Math.hypot(c.x - x, c.y - y) <= radius) { c.ai.delay = world.rand() * maxDelay; c.ai.from = { x, y }; c.ai.state = 'scared'; }
  }
}

export function updateCivilian(world, c, dt) {
  const T = world.T, ai = c.ai; let dx = 0, dy = 0, run = false;
  // #206 civilians react to a ninja who shows a weapon (sword swipe or kunai) close by: they get scared and run from that spot. Samurai always carry swords, so they do not trigger this.
  if (c.role === 'civilian' && ai.state === 'routine') {
    const w = world.entities.find(e => e.alive && e.role === 'ninja' && world.time - (e.armedAt ?? -99) < T.ninja_sword_show_s && Math.hypot(e.x - c.x, e.y - c.y) <= T.civ_react_radius);
    if (w) { ai.delay = world.rand() * T.civ_react_delay_s; ai.from = { x: w.x, y: w.y }; ai.state = 'scared'; }
  }
  if (ai.state === 'scared') { ai.delay -= dt; if (ai.delay <= 0) { ai.state = 'flee'; ai.until = world.time + T.civ_flee_s; } }
  const lure = ai.state !== 'flee' && world.lures.find(l => l.until > world.time && Math.hypot(l.x - c.x, l.y - c.y) <= l.radius);
  if (ai.state === 'flee') {
    if (world.time > ai.until) ai.state = 'routine';
    else { dx = c.x - ai.from.x; dy = c.y - ai.from.y; run = true; }
  } else if (lure) {
    if (Math.hypot(lure.x - c.x, lure.y - c.y) > 2.5) { dx = lure.x - c.x; dy = lure.y - c.y; }
  } else if (ai.state === 'routine') {
    if (ai.wait > 0) ai.wait -= dt;
    else {
      const w = ai.wps[ai.i];
      if (Math.hypot(w.x - c.x, w.y - c.y) < T.civ_arrive) { ai.i = (ai.i + 1) % ai.wps.length; ai.wait = T.civ_wait_s[0] + world.rand() * (T.civ_wait_s[1] - T.civ_wait_s[0]); }
      else { dx = w.x - c.x; dy = w.y - c.y; }
    }
  }
  // #216 parting the sea: routine civilians steer away from a samurai close by, like a crowd making room. Lures (noisemakers) win: they skip this because the lure branch above takes over.
  if (ai.state === 'routine' && !lure) {
    const sam = world.entities.find(e => e.alive && e.role === 'samurai' && Math.hypot(e.x - c.x, e.y - c.y) < T.civ_part_radius);
    if (sam) { const sx = c.x - sam.x, sy = c.y - sam.y, sd = Math.hypot(sx, sy) || 1, k = (1 - sd / T.civ_part_radius) * T.civ_part_strength, l = Math.hypot(dx, dy) || 1; dx = dx / l + (sx / sd) * k; dy = dy / l + (sy / sd) * k; }
  }
  // Stuck on a wall: skip to the next waypoint.
  if (dx || dy) {
    ai.stuckT += dt;
    if (ai.stuckT > T.civ_stuck_s) { if (Math.hypot(c.x - ai.lx, c.y - ai.ly) < 0.5 && ai.state === 'routine') ai.i = (ai.i + 1) % ai.wps.length; ai.stuckT = 0; ai.lx = c.x; ai.ly = c.y; }
  } else ai.stuckT = 0;
  step(c, { x: dx, y: dy, run }, dt, world.village, T);
}
