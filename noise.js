// Noise: moving and fighting make noise; anyone within hearing range sees the source marked until 1 s after it stops.
// Pure (no DOM).

// Record a noise from entity e. Combat also pings the emitter to everyone.
export function emitNoise(world, e, id) {
  const n = world.data.noise[id]; if (!n) return;
  e.noise = { id, r: n.radius, t: world.time };
  if (n.pings_all) e.pingUntil = Math.max(e.pingUntil, world.time + world.T.noise_mark_fade_s);
}

// Once per frame after movement: events (landing...) and ambient footstep noise.
export function updateNoise(world) {
  for (const e of world.entities) {
    if (!e.alive) continue;
    for (const ev of e.events) if (ev.type === 'noise') emitNoise(world, e, ev.source);
    e.events.length = 0;
    if (e.speed > 0) {
      const running = e.speed > e.unit.walk_speed + 0.01 || e.sprinting;
      const id = running ? e.unit.run_noise : e.unit.walk_noise;
      if (id) emitNoise(world, e, id);
    }
  }
}

const inCloud = (world, e) => world.clouds.some(c => c.until > world.time && Math.hypot(c.x - e.x, c.y - e.y) <= c.r);

// The loudest thing `viewer` hears `e` do right now, as { r, t }, or null. Smoke hides it (#12).
export function heardNoise(world, viewer, e) {
  if (viewer === e || !e.alive || inCloud(world, e)) return null;
  const T = world.T, d = Math.hypot(viewer.x - e.x, viewer.y - e.y), n = e.noise && world.time - e.noise.t <= T.noise_mark_fade_s && d <= e.noise.r ? e.noise : null;
  const talk = e.speech?.until > world.time && e.role === 'samurai' && viewer.role === 'ninja' && d <= T.samurai_voice_range ? { r: T.samurai_voice_range, t: world.time } : null; // #22 speech marks samurai to ninja, never the other way
  return talk && (!n || talk.r > n.r) ? talk : n;
}
export const noiseMarked = (world, viewer, e) => heardNoise(world, viewer, e) !== null;
