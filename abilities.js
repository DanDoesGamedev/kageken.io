// Abilities: samurai Yell (mark), Direct target, Clear area; ninja Dodge roll (#171). Fake chat is an item (consumables.js). Pure (no DOM).
import { canSee } from './vision.js';
import { orderTarget } from './target.js';
import { scare } from './civilians.js';
import { playFx } from './world.js';
import { yellAtBlockade } from './events.js';

const nearestTo = (world, x, y, r, pred) => world.entities.filter(e => e.alive && Math.hypot(e.x - x, e.y - y) <= r && pred(e))
  .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];

// Who a one-tap Yell or Check is for: the nearest villager or ninja in view who is not marked already. The same test for both, so it never hints who is who.
export const personInView = (world, user, range) => nearestTo(world, user.x, user.y, range, e => e !== user && (e.role === 'civilian' || e.role === 'ninja') && !(e.markedUntil > world.time) && canSee(world, user, e));
// The person to put brackets around for this player: whoever Yell or Check would pick now. null = nobody, or neither is ready.
export function focusOf(world, p) {
  if (p.role !== 'samurai' || !p.alive || p !== world.player) return null;
  const ready = effect => p.unit.abilities.some(id => { const a = world.data.abilities[id]; return a.effect === effect && a.enabled !== false && cooldownLeft(world, p, id) <= 0; });
  return (ready('mark') ? personInView(world, p, world.T.yell_range) : ready('inspect') ? personInView(world, p, world.T.inspect_range) : null) ?? null;
}

export const cooldownLeft = (world, user, id) => Math.max(0, (user.cd[id] ?? 0) - world.time);

// tap = {x, y} world point for targeted abilities; null = one tap: Yell and Check go to the nearest person in view. Returns 'hit' | 'miss' | 'ok' | false (not usable).
export function useAbility(world, user, id, tap = null) {
  const T = world.T, a = world.data.abilities[id];
  if (!user.alive || !a || a.enabled === false || !user.unit.abilities.includes(id) || cooldownLeft(world, user, id) > 0) return false;
  let result = 'ok';
  if (!tap && (a.effect === 'mark' || a.effect === 'inspect')) {
    const e = personInView(world, user, a.effect === 'mark' ? T.yell_range : T.inspect_range);
    if (!e) { user.markFail = { at: world.time, why: a.effect === 'mark' ? 'Nobody in view' : 'Nobody close enough', x: user.x, y: user.y }; return false; } // not used up
    tap = { x: e.x, y: e.y };
  }
  if (a.effect === 'mark') {
    user.yellAt = world.time; user.yellDir = Math.atan2(tap.y - user.y, tap.x - user.x); // #57 shout animation
    yellAtBlockade(world, user); // #271 a yell near a civilian blockade breaks it up
    const e = nearestTo(world, tap.x, tap.y, T.tap_pick_radius, x => x !== user && Math.hypot(x.x - user.x, x.y - user.y) <= T.yell_range && canSee(world, user, x));
    if (e && e.role === 'ninja') { e.markedUntil = world.time + a.duration; e.markedAt = world.time; result = 'hit'; } else result = 'miss'; // marking a civilian does nothing
    if (result === 'miss') { // #220: say why, at the tapped spot
      const near = nearestTo(world, tap.x, tap.y, T.tap_pick_radius, x => x !== user);
      const why = !near ? 'Nobody there' : near.role !== 'ninja' && near.role !== 'civilian' ? 'Not a ninja' : Math.hypot(near.x - user.x, near.y - user.y) > T.yell_range ? 'Too far' : !canSee(world, user, near) ? "Can't see them" : 'Not a ninja';
      user.markFail = { at: world.time, why, x: near?.x ?? tap.x, y: near?.y ?? tap.y };
    }
    if (result === 'miss' && !a.cooldown_on_miss) return result;
  } else if (a.effect === 'order_target') {
    if (!tap || !world.target?.alive) return false;
    if (Math.hypot(tap.x - user.x, tap.y - user.y) > T.direct_range) return false;
    const onTarget = Math.hypot(tap.x - world.target.x, tap.y - world.target.y) <= T.tap_pick_radius;
    const order = onTarget ? (world.target.order?.type === 'stop' ? { type: 'go' } : { type: 'stop' }) : { type: 'move', x: tap.x, y: tap.y };
    if (!orderTarget(world, order, user)) return false; // ignored while cowering
    world.target.lastOrder = { type: order.type, x: tap.x, y: tap.y, by: user, at: world.time }; // #58 feedback
  } else if (a.effect === 'dodge') { // #171 dodge roll: short eased burst along facing; no invulnerability; seen samurai get a reveal (combat.updateReveals)
    if (user.roll) return false;
    user.roll = { at: world.time, t: 0, dur: a.duration_s, dist: a.distance, dx: user.dir.x, dy: user.dir.y, ox: user.x, oy: user.y, reveal_s: a.reveal_s };
    playFx(world, a, user.x, user.y);
  } else if (a.effect === 'inspect') { // #253 Check: look closely at one person within inspect_range; a disguised ninja is revealed to this samurai
    const e = nearestTo(world, tap.x, tap.y, T.tap_pick_radius, x => x !== user && (x.role === 'ninja' || x.role === 'civilian'));
    if (e && Math.hypot(e.x - user.x, e.y - user.y) <= T.inspect_range && canSee(world, user, e)) {
      if (e.role === 'ninja') { e.revealTo ??= {}; e.revealTo[user.id] = world.time + T.inspect_reveal_s; result = 'hit'; } else result = 'miss';
      if (result === 'miss') user.markFail = { at: world.time, why: 'Just a civilian', x: e.x, y: e.y };
    } else { result = 'miss'; user.markFail = { at: world.time, why: e ? 'Too far to check' : 'Nobody there', x: e?.x ?? tap.x, y: e?.y ?? tap.y }; }
    playFx(world, a, user.x, user.y);
  } else if (a.effect === 'flee') {
    scare(world, user.x, user.y, a.radius, a.max_delay_s); playFx(world, a, user.x, user.y);
  }
  user.cd[id] = world.time + a.cooldown_s;
  return result;
}
