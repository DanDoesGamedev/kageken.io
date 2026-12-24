// Combat: sword sweeps, backstab, marked-ninja bonus, samurai auto-block, friendly fire, deaths, strikes. Pure (no DOM).
import { emitNoise } from './noise.js';
import { scare } from './civilians.js';
import { canSee } from './vision.js';
import { hitPad } from './world.js';

const deg = r => r * 180 / Math.PI;
const angleBetween = (ax, ay, bx, by) => { const m = Math.hypot(ax, ay) * Math.hypot(bx, by); return m ? deg(Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / m)))) : 0; };

// Is the attacker behind the victim (outside its back 120° ... i.e. more than backstab_deg from its facing)?
export const isBackstab = (T, attacker, victim) => angleBetween(victim.dir.x, victim.dir.y, attacker.x - victim.x, attacker.y - victim.y) >= T.backstab_deg;

// Samurai block while standing still and facing the incoming attack.
export const isBlocking = (T, victim, fromX, fromY) =>
  victim.alive && victim.unit.can_block && victim.speed === 0 && angleBetween(victim.dir.x, victim.dir.y, fromX - victim.x, fromY - victim.y) <= T.block_deg;

export function attack(world, a, aim = null) {
  const T = world.T, u = a.unit;
  if (!a.alive || !u.sword_dmg || a.roll || world.time < (a.cd.attack ?? 0)) return false; // no attacks mid dodge roll (#171)
  if (aim) { const d = Math.hypot(aim.x - a.x, aim.y - a.y); if (d > 0.01) a.dir = { x: (aim.x - a.x) / d, y: (aim.y - a.y) / d }; }
  a.cd.attack = world.time + T.attack_cooldown_s; a.attackUntil = world.time + T.attack_flash_s; a.swingUntil = world.time + T.attack_root_s; a.swipeAt = world.time; a.armedAt = world.time; // rooted while swinging (#54); swipeAt drives the arc (#62)
  emitNoise(world, a, 'combat');
  for (const v of world.entities) {
    if (v === a || !v.alive || v.role === 'dog' || v.onRoof !== a.onRoof) continue;
    const dx = v.x - a.x, dy = v.y - a.y;
    if (a.role === 'samurai' && v.unit.samurai_immune) continue; // data flag: the target they guard
    if (Math.hypot(dx, dy) > u.sword_range + hitPad(world, v) || angleBetween(a.dir.x, a.dir.y, dx, dy) > u.sword_arc_deg / 2) continue;
    let dmg = u.sword_dmg;
    if (isBackstab(T, a, v)) dmg += T.backstab_bonus;
    if (a.role === 'samurai' && v.role === 'ninja' && v.markedUntil > world.time) dmg += T.marked_ninja_bonus;
    if (isBlocking(T, v, a.x, a.y)) { blocked(world, v, a.x, a.y); continue; }
    damage(world, v, dmg, a);
  }
  return true;
}

// #60: a blocked hit flashes a shield toward the attacker and queues a sound hook for #28 (world.sfx).
export function blocked(world, v, fromX, fromY) {
  v.blockedAt = world.time; v.blockFrom = Math.atan2(fromY - v.y, fromX - v.x);
  world.sfx.push({ id: 'block', x: v.x, y: v.y, t: world.time });
}

export function damage(world, v, dmg, by) {
  if (!v.alive) return;
  v.hp -= dmg; v.hitAt = world.time; v.hitDir = by ? Math.atan2(v.y - by.y, v.x - by.x) : 0; // which way the blow went: the spray flies that way
  if (by?.role === 'samurai' && v.role === 'ninja') { v.cut = true; v.bleedUntil = world.time + world.T.bleed_s; }
  if (v.role === 'target') v.hurtAt = world.time;
  if (by?.role === 'ninja' && v.role === 'samurai' && dmg > 0) hitReveal(world, by); // #83: no damage bonus
  if (v.hp <= 0) kill(world, v, by);
}

// #83: a revealed ninja stays revealed while any living samurai can see it.
// #111: a ninja within proximity_reveal_radius of any samurai is shown to all samurai, fading noise_mark_fade_s after.
// #178 reveals are per samurai (`revealTo` / `nearTo`: samurai id -> until). A samurai knows only what it could sense.
export const revealedTo = (world, viewer, e) => viewer.role === 'samurai' && ((e.revealTo?.[viewer.id] ?? 0) > world.time || (e.nearTo?.[viewer.id] ?? 0) > world.time);
export const isRevealed = (world, e) => [...Object.values(e.revealTo ?? {}), ...Object.values(e.nearTo ?? {})].some(u => u > world.time);
// Hit reveal reaches samurai who see the ninja (any distance) or are inside the melee combat noise radius.
function hitReveal(world, n) {
  const T = world.T, r = world.data.noise.combat?.radius ?? 0;
  for (const s of world.entities) if (s.alive && s.role === 'samurai' && (canSee(world, s, n) || Math.hypot(s.x - n.x, s.y - n.y) <= r)) n.revealTo[s.id] = world.time + T.hit_reveal_s;
}

export function updateReveals(world) {
  const T = world.T, sam = world.entities.filter(e => e.alive && e.role === 'samurai');
  for (const n of world.entities) {
    if (!n.alive || n.role !== 'ninja') continue;
    for (const s of sam) {
      if (n.roll && canSee(world, s, n)) n.nearTo[s.id] = Math.max(n.nearTo[s.id] ?? 0, n.roll.at + n.roll.reveal_s); // #171 a samurai that sees the roll knows it is a ninja for reveal_s (not refreshed by watching, unlike a hit)
      if ((n.revealTo[s.id] ?? 0) > world.time && canSee(world, s, n)) n.revealTo[s.id] = world.time + T.hit_reveal_s; // each samurai refreshes its own while it watches
      if (s.onRoof === n.onRoof && Math.hypot(s.x - n.x, s.y - n.y) <= T.proximity_reveal_radius) n.nearTo[s.id] = Math.max(n.nearTo[s.id] ?? 0, world.time + T.noise_mark_fade_s); // only the samurai that is that close
    }
  }
}

// A cut ninja drips blood while someone knows who it is: for bleed_s after the blow, and whenever it is marked or revealed again. A finished disguise stops it (consumables.js).
// The drops stay and fade over blood_fade_s, so they show where it went. Seeing one still needs sight of that spot (render.js, sync.js).
export function updateBlood(world) {
  const T = world.T, now = world.time; world.blood = (world.blood ?? []).filter(b => now - b.at < T.blood_fade_s);
  for (const n of world.entities) {
    if (n.role !== 'ninja' || !n.alive || !n.cut || n.onRoof || !(n.bleedUntil > now || n.markedUntil > now || isRevealed(world, n))) { n.dripAt = null; continue; }
    if (n.dripAt && Math.hypot(n.x - n.dripAt.x, n.y - n.dripAt.y) < T.blood_step) continue;
    n.dripAt = { x: n.x, y: n.y }; world.blood.push({ x: n.x, y: n.y, at: now });
  }
}

export function kill(world, v, by) {
  const T = world.T; v.alive = false; v.hp = 0; v.diedAt = world.time;
  world.feed.push({ t: world.time, text: by ? `${by.name} killed ${v.name}` : `${v.name} died`, killer: by?.id, victim: v.id });
  if (v.role === 'civilian') scare(world, v.x, v.y, T.civilian_kill_flee_radius, 0.5);
  if (!by) return;
  if (by.role === 'ninja' && v.role === 'civilian') by.pingUntil = Math.max(by.pingUntil, world.time + T.civilian_kill_ping_s);
  if (by.role === 'samurai' && (v.role === 'civilian' || v.role === 'samurai') && by !== v) {
    by.strikes++;
    if (by.strikes >= T.samurai_strike_limit) { by.alive = false; by.hp = 0; by.diedAt = world.time; by.permanentDeath = true; world.feed.push({ t: world.time, text: `${by.name} committed seppuku`, victim: by.id }); } // seppuku is permanent: no respawn (#88)
  }
}
