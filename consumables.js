// Ninja consumables: smoke, grapple, noisemaker, kunai, disguise. Loadout = loadout_types random types x loadout_charges. Pure (no DOM).
import { insideBuilding } from './vision.js';
import { solidAt } from './player.js';
import { isBlocking, damage } from './combat.js';

export function assignLoadout(world, e) {
  const T = world.T, ids = Object.keys(world.data.consumables), pick = [];
  while (pick.length < Math.min(T.loadout_types, ids.length)) { const id = ids[Math.floor(world.rand() * ids.length)]; if (!pick.includes(id)) pick.push(id); }
  e.loadout = pick.map(id => ({ id, charges: T.loadout_charges }));
}

export const inCloud = (world, e) => world.clouds.some(c => c.until > world.time && Math.hypot(c.x - e.x, c.y - e.y) <= c.r);

// tap = {x, y} world point (aim for kunai, drop point for noisemaker). Returns true if a charge was spent.
export function useConsumable(world, user, id, tap = null) {
  const T = world.T, c = world.data.consumables[id], slot = user.loadout?.find(s => s.id === id);
  if (!user.alive || !c || !slot || slot.charges <= 0 || user.channel) return false;
  const dirTo = p => { const d = Math.hypot(p.x - user.x, p.y - user.y) || 1; return { x: (p.x - user.x) / d, y: (p.y - user.y) / d }; };
  const aim = tap ? dirTo(tap) : null;
  switch (c.effect) {
    case 'cloud': world.clouds.push({ x: user.x, y: user.y, r: c.radius, until: world.time + c.duration }); break;
    case 'climb': {
      if (user.onRoof || insideBuilding(world.village, user.x, user.y)) return false; // can't grapple under a roof
      const b = world.village.buildings.filter(b => b.roof?.grapple).map(b => [b, Math.hypot(b.walls[0] + b.walls[2] / 2 - user.x, b.walls[1] + b.walls[3] / 2 - user.y)])
        .filter(x => x[1] <= T.grapple_range).sort((p, q) => p[1] - q[1])[0];
      if (!b) return false;
      user.onRoof = true; user.x = b[0].walls[0] + b[0].walls[2] / 2; user.y = b[0].walls[1] + b[0].walls[3] / 2; break;
    }
    case 'lure': {
      if (!tap) return false;
      const d = Math.hypot(tap.x - user.x, tap.y - user.y), k = d > T.throw_range ? T.throw_range / d : 1;
      world.lures.push({ x: user.x + (tap.x - user.x) * k, y: user.y + (tap.y - user.y) * k, radius: c.radius, until: world.time + c.duration }); break;
    }
    case 'projectile':
      if (!tap) return false;
      if (!user.onRoof) world.projectiles.push({ x: user.x, y: user.y, ox: user.x, oy: user.y, dx: aim.x, dy: aim.y, speed: c.speed, range: c.range, damage: c.damage, owner: user });
      break; // thrown from a roof: charge spent, kunai wasted
    case 'disguise': user.channel = { id, start: world.time, until: world.time + c.channel_s }; break;
  }
  slot.charges--;
  return true;
}

export function updateConsumables(world, dt) {
  const T = world.T;
  world.clouds = world.clouds.filter(c => c.until > world.time);
  world.lures = world.lures.filter(l => l.until > world.time);
  for (const e of world.entities) if (e.channel && e.alive && world.time >= e.channel.until) { // disguise done
    e.look = (e.look + 1 + Math.floor(world.rand() * (T.civilian_looks - 1))) % T.civilian_looks;
    e.markedUntil = 0; e.pingUntil = 0; e.channel = null;
  } else if (e.channel && !e.alive) e.channel = null;
  world.projectiles = world.projectiles.filter(k => {
    const move = k.speed * dt; k.x += k.dx * move; k.y += k.dy * move;
    if (Math.hypot(k.x - k.ox, k.y - k.oy) > k.range || solidAt(k.x, k.y, world.village, T)) return false;
    for (const v of world.entities) {
      if (!v.alive || v === k.owner || v.onRoof || Math.hypot(v.x - k.x, v.y - k.y) > T.kunai_hit_radius) continue;
      if (isBlocking(T, v, k.ox, k.oy) || v.attackUntil > world.time) return false; // blocked, or swiped out of the air
      damage(world, v, k.damage, k.owner); return false;
    }
    return true;
  });
}
