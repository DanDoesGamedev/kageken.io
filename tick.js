// One simulation step, shared by offline play, the online host (#18) and the test harness. Pure (no DOM).
import { step } from './player.js';
import { updateCivilian } from './civilians.js';
import { updateTarget } from './target.js';
import { updateNoise } from './noise.js';
import { updateDoors } from './vision.js';
import { attack, updateSwings, updateReveals, updateBlood } from './combat.js';
import { rewound } from './sync.js';
import { updateSuspicion, updateProbes } from './suspicion.js';
import { updateEvents } from './events.js';
import { regen } from './world.js';
import { useAbility } from './abilities.js';
import { useConsumable, updateConsumables } from './consumables.js';
import { updateBot } from './bots.js';

export const useSlot = (world, p, id, tap) => id === 'attack' ? world.time >= (p.swingUntil ?? 0) && attack(world, p, null)
  : world.data.abilities[id] ? useAbility(world, p, id, tap) : useConsumable(world, p, id, tap);

// One human's controls for dt seconds. c = { x, y, look: unit vector or null, run, interact, atk: { aim } | null, tap: { slot, x, y } | null, slots: [id] }.
export function control(world, p, c, dt, act = f => f()) {
  step(p, p.channel || world.time < (p.swingUntil ?? 0) ? { x: 0, y: 0 } : { x: c.x, y: c.y, look: c.look, run: c.run, interact: c.interact }, dt, world.village, world.T);
  if (c.atk) act(() => attack(world, p, c.atk.aim));
  for (const id of c.slots ?? []) act(() => useSlot(world, p, id, null));
  if (c.tap) act(() => useSlot(world, p, c.tap.slot, c.tap));
}

// Everyone else and the world. The caller moves world.time on first.
export function advance(world, dt) {
  updateSwings(world, (a, f) => a.windup.lag ? rewound(world, world.time - a.windup.lag, a, f) : f());
  for (const e of world.entities) if (e.alive) { if (e.bot) updateBot(world, e, dt); else if (e.ai) updateCivilian(world, e, dt); }
  updateConsumables(world, dt); updateEvents(world, dt); updateTarget(world, dt); regen(world, dt); updateNoise(world); updateDoors(world); updateReveals(world); updateBlood(world); updateSuspicion(world, dt); updateProbes(world, dt);
}
