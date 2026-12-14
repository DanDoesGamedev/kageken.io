// #203 Suspicion: each samurai builds a 0..1 suspicion of every person it can see, from behaviour only (so civilians and ninja rise by the same rules and the gauge is never a tell).
// Rises while the person is within suspicion_radius and: running, showing a weapon, or hanging near the target. Decays otherwise.
// At 1 a ninja is revealed to that samurai for suspicion_reveal_s (per-samurai `nearTo`, like the proximity reveal); civilians just stay suspicious. Pure (no DOM).
import { canSee } from './vision.js';

export function updateSuspicion(world, dt) {
  const T = world.T, t = world.target;
  for (const s of world.entities) {
    if (!s.alive || s.role !== 'samurai') continue;
    for (const e of world.entities) {
      if (e === s || !e.alive || (e.role !== 'ninja' && e.role !== 'civilian')) continue;
      e.sus ??= {};
      const d = Math.hypot(e.x - s.x, e.y - s.y), seen = d <= T.suspicion_radius && s.onRoof === e.onRoof && canSee(world, s, e);
      let rate = 0;
      if (seen) {
        if (e.speed > e.unit.walk_speed * 1.05) rate += T.suspicion_run_rate;
        if (world.time - (e.armedAt ?? -99) < T.ninja_sword_show_s) rate += T.suspicion_armed_rate;
        if (t?.alive && Math.hypot(e.x - t.x, e.y - t.y) <= T.suspicion_target_radius) rate += T.suspicion_target_rate;
      }
      const v = e.sus[s.id] ?? 0;
      e.sus[s.id] = Math.max(0, Math.min(1, rate > 0 ? v + rate * dt : v - T.suspicion_decay * dt));
      if (e.role === 'ninja' && e.sus[s.id] >= 1) { e.nearTo ??= {}; e.nearTo[s.id] = Math.max(e.nearTo[s.id] ?? 0, world.time + T.suspicion_reveal_s); }
    }
  }
}
