// Samurai abilities: Yell and Direct target. A ninja has none: it carries items (consumables.js). Pure (no DOM).
import { orderTarget } from './target.js';
import { scare } from './civilians.js';

export const cooldownLeft = (world, user, id) => Math.max(0, (user.cd[id] ?? 0) - world.time);

// tap = {x, y} world point, for Direct target. Returns 'hit' (Yell marked someone) | 'ok' | false (not usable).
export function useAbility(world, user, id, tap = null) {
  const T = world.T, a = world.data.abilities[id];
  if (!user.alive || !a || a.enabled === false || !user.unit.abilities.includes(id) || cooldownLeft(world, user, id) > 0) return false;
  let result = 'ok';
  if (a.effect === 'yell') { // villagers close by walk off, and every ninja close by is marked for all samurai
    user.yellAt = world.time; user.yellDir = Math.atan2(user.dir.y, user.dir.x); // #57 shout animation
    scare(world, user.x, user.y, T.yell_range, a.max_delay_s); // also breaks up a blockade (#271)
    for (const e of world.entities) if (e.alive && e.role === 'ninja' && Math.hypot(e.x - user.x, e.y - user.y) <= T.yell_range) { e.markedUntil = Math.max(e.markedUntil, world.time + a.duration); e.markedAt = world.time; result = 'hit'; }
  } else if (a.effect === 'order_target') {
    if (!tap || !world.target?.alive) return false;
    if (Math.hypot(tap.x - user.x, tap.y - user.y) > T.direct_range) return false;
    const onTarget = Math.hypot(tap.x - world.target.x, tap.y - world.target.y) <= T.tap_pick_radius;
    const order = onTarget ? (world.target.order?.type === 'stop' ? { type: 'go' } : { type: 'stop' }) : { type: 'move', x: tap.x, y: tap.y };
    if (!orderTarget(world, order, user)) return false; // ignored while cowering
    world.target.lastOrder = { type: order.type, x: tap.x, y: tap.y, by: user, at: world.time }; // #58 feedback
  }
  user.cd[id] = world.time + a.cooldown_s;
  return result;
}
