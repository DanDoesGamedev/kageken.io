// #203 Suspicion: each samurai builds a 0..1 suspicion of every person it can see, from behaviour only (so civilians and ninja rise by the same rules and the gauge is never a tell).
// Rises while the person is within suspicion_radius and: running, showing a weapon, or hanging near the target. Decays otherwise.
// At 1 a ninja is revealed to that samurai for suspicion_reveal_s (per-samurai `nearTo`, like the proximity reveal); civilians just stay suspicious. Pure (no DOM).
import { canSee, lineClear, smokeHides } from './vision.js';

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

// Close-up check: a samurai who stays within probe_radius of someone finds out who they are, after a time drawn afresh from probe_s for every check, so nobody can count it out.
// A ninja is marked for all samurai; a villager walks off and is left alone for probe_rest_s. `probe`: samurai id -> { t: seconds so far, need, on: being checked right now }, by the same rule for both, so it says nothing until it is done.
export function updateProbes(world, dt) {
  const T = world.T, now = world.time, sam = world.entities.filter(e => e.alive && e.role === 'samurai');
  for (const e of world.entities) {
    if (!e.alive || (e.role !== 'ninja' && e.role !== 'civilian')) continue;
    const known = e.markedUntil > now || e.knownUntil > now || now < (e.probeRest ?? 0); e.probe ??= {};
    for (const s of sam) {
      let p = e.probe[s.id]; const near = !known && s.onRoof === e.onRoof && Math.hypot(e.x - s.x, e.y - s.y) <= T.probe_radius && !smokeHides(world, s, e) && lineClear(world.village, T, s.x, s.y, e.x, e.y);
      if (near && !p && e.ai?.state === 'routine' && e.role === 'civilian' && world.rand() < T.probe_shy) Object.assign(e.ai, { state: 'scared', delay: world.rand() * T.civ_react_delay_s, from: { x: s.x, y: s.y } }); // some villagers would rather not be looked at
      if (near) p = e.probe[s.id] ??= { t: 0, need: T.probe_s[0] + world.rand() * (T.probe_s[1] - T.probe_s[0]), on: true };
      if (!p) continue;
      p.on = near; p.t += near ? dt : -dt; if (p.t <= 0) { delete e.probe[s.id]; continue; } // stepping away undoes it as fast as it built up
      if (near && p.t >= p.need - 1e-9) {
        e.probe = {};
        if (e.role === 'ninja') { e.markedUntil = now + T.mark_duration_s; e.markedAt = now; }
        else { e.probeRest = now + T.probe_rest_s; if (e.ai) Object.assign(e.ai, { state: 'scared', delay: 0, from: { x: s.x, y: s.y } }); }
        break;
      }
    }
  }
}
