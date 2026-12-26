// Civilian AI: civilian_count villagers (times the village's share of full size) looping routine waypoints; flee from kills and Clear Area; gather at noisemakers.
import { spawn, living } from './world.js';
import { step } from './player.js';
import { emitNoise } from './noise.js';

export function routeWaypoints(world) {
  const v = world.village;
  // Chunk waypoints plus points along the road so civilians fill the streets too.
  return [...v.waypoints, ...v.route.slice(1, -1).map(p => ({ x: p.x, y: p.y + (world.rand() - 0.5) * 3 }))];
}

export function spawnCivilians(world) {
  const T = world.T, wps = routeWaypoints(world);
  for (let i = 0; i < Math.round((world.village.civilians ?? T.civilian_count) * (world.village.share ?? 1)); i++) {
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

const samuraiNear = (world, c, r) => { let best = null; for (const e of world.entities) if (e.alive && e.role === 'samurai') { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < r) { r = d; best = e; } } return best; };
export function updateCivilian(world, c, dt) {
  const T = world.T, ai = c.ai; let dx = 0, dy = 0; // villagers never run
  // #206 civilians react to a ninja who shows a weapon (sword swipe or kunai) close by: they get scared and walk away from that spot. Samurai always carry swords, so they do not trigger this.
  if (c.role === 'civilian' && ai.state === 'routine') {
    const w = world.entities.find(e => e.alive && e.role === 'ninja' && world.time - (e.armedAt ?? -99) < T.ninja_sword_show_s && Math.hypot(e.x - c.x, e.y - c.y) <= T.civ_react_radius);
    if (w) { ai.delay = world.rand() * T.civ_react_delay_s; ai.from = { x: w.x, y: w.y }; ai.state = 'scared'; }
  }
  if (ai.state === 'scared') { ai.delay -= dt; if (ai.delay <= 0) { ai.state = 'flee'; ai.until = world.time + T.civ_flee_s; } }
  if (ai.state === 'chat') { // #264 stop and chat: face the partner, vibrate (render), then move on
    if (world.time >= ai.until || samuraiNear(world, c, T.civ_part_radius)) { ai.state = 'routine'; c.chatUntil = Math.min(c.chatUntil ?? 0, world.time); }
    else { const o = ai.partner; if (o?.alive) { const d = Math.hypot(o.x - c.x, o.y - c.y); if (d > 0.1) c.dir = { x: (o.x - c.x) / d, y: (o.y - c.y) / d }; } step(c, { x: 0, y: 0 }, dt, world.village, T); return; }
  }
  if (ai.state === 'block') { // #271 blockade member: walk to the spot, then stand across the road
    const g = ai.goal, d = Math.hypot(g.x - c.x, g.y - c.y);
    if (d > 0.5) step(c, { x: g.x - c.x, y: g.y - c.y }, dt, world.village, T); else { c.dir = ai.face; step(c, { x: 0, y: 0 }, dt, world.village, T); }
    return;
  }
  const lure = c.role !== 'dog' && ai.state !== 'flee' && ai.state !== 'scared' && world.lures.find(l => l.until > world.time && Math.hypot(l.x - c.x, l.y - c.y) <= l.radius);
  if (ai.state === 'flee') {
    if (world.time > ai.until) ai.state = 'routine';
    else { dx = c.x - ai.from.x; dy = c.y - ai.from.y; }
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
  if (c.role === 'civilian' && ai.state === 'routine' && !lure) maybeChatOrShout(world, c, dt);
  if (c.role === 'dog') bark(world, c);
  // #216 parting the sea: villagers steer away from a samurai close by, whatever they were doing (walking, waiting, chatting, gathering at a noisemaker).
  if (ai.state === 'routine') {
    // Once moving aside, keep going a little past the edge, and turn smoothly: without both, someone on the edge steps and stops, or swings to and fro, many times a second.
    const sam = samuraiNear(world, c, T.civ_part_radius + (ai.aside ? T.civ_part_margin : 0));
    if (sam) { const sx = c.x - sam.x, sy = c.y - sam.y, sd = Math.hypot(sx, sy) || 1, k = (1 - sd / (T.civ_part_radius + T.civ_part_margin)) * T.civ_part_strength, l = Math.hypot(dx, dy) || 1; dx = dx / l + (sx / sd) * k; dy = dy / l + (sy / sd) * k;
      const m = Math.hypot(dx, dy) || 1, f = Math.min(1, dt * T.civ_part_turn), h = ai.aside ?? { x: dx / m, y: dy / m }; ai.aside = { x: h.x + (dx / m - h.x) * f, y: h.y + (dy / m - h.y) * f }; dx = ai.aside.x; dy = ai.aside.y; }
    else ai.aside = null;
  } else ai.aside = null;
  // Stuck on a wall: skip to the next waypoint.
  if (dx || dy) {
    ai.stuckT += dt;
    if (ai.stuckT > T.civ_stuck_s) { if (Math.hypot(c.x - ai.lx, c.y - ai.ly) < 0.5 && ai.state === 'routine') ai.i = (ai.i + 1) % ai.wps.length; ai.stuckT = 0; ai.lx = c.x; ai.ly = c.y; }
  } else ai.stuckT = 0;
  step(c, { x: dx, y: dy }, dt, world.village, T);
}

// #264 random pair chat and #270 rare shout at a samurai or the target. Both are small noises and show a symbol bubble; a chatting civilian is still a normal civilian.
function maybeChatOrShout(world, c, dt) {
  const T = world.T;
  if (world.rand() < T.chat_chance_per_s * dt) {
    const o = world.entities.filter(e => e.alive && e !== c && e.role === 'civilian' && e.ai.state === 'routine' && Math.hypot(e.x - c.x, e.y - c.y) <= T.chat_radius)[0];
    if (o) { const s = T.chat_s[0] + world.rand() * (T.chat_s[1] - T.chat_s[0]); for (const [a, b] of [[c, o], [o, c]]) { a.ai.state = 'chat'; a.ai.until = world.time + s; a.ai.partner = b; a.chatUntil = world.time + s; } return; }
  }
  if (world.rand() < T.shout_chance_per_s * dt) {
    const at = world.entities.find(e => e.alive && (e.role === 'samurai' || e.role === 'target') && Math.hypot(e.x - c.x, e.y - c.y) <= T.shout_range);
    if (at) { const d = Math.hypot(at.x - c.x, at.y - c.y) || 1; c.dir = { x: (at.x - c.x) / d, y: (at.y - c.y) / d }; c.chatUntil = world.time + T.shout_s; c.shout = true; emitNoise(world, c, 'shout'); }
  }
}
// #265 a ninja's fake chat: nearby civilians may answer (look at the ninja and chat back).
export function answerChat(world, user) {
  const T = world.T;
  for (const c of world.entities) if (c.alive && c.role === 'civilian' && c.ai.state === 'routine' && Math.hypot(c.x - user.x, c.y - user.y) <= T.chat_answer_radius && world.rand() < T.chat_answer_chance) {
    const s = T.chat_s[0] + world.rand() * (T.chat_s[1] - T.chat_s[0]); c.ai.state = 'chat'; c.ai.until = world.time + s; c.ai.partner = user; c.chatUntil = world.time + s; c.shout = false;
  }
}
// #260 dog: barks at a ninja that comes within dog_bark_radius; the bark is a noise and a call samurai bots go and look at.
function bark(world, d) {
  const T = world.T; if (world.time < (d.barkReady ?? 0)) return;
  const n = world.entities.find(e => e.alive && e.role === 'ninja' && !e.onRoof && Math.hypot(e.x - d.x, e.y - d.y) <= T.dog_bark_radius);
  if (!n) return;
  d.barkAt = world.time; d.barkReady = world.time + T.dog_bark_cd_s; emitNoise(world, d, 'bark');
  world.calls.push({ x: n.x, y: n.y, t: world.time, r: T.bark_noise_radius, kind: 'bark', src: d });
}
