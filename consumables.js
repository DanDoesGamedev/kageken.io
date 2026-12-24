// Ninja consumables: smoke, grapple, noisemaker, kunai, disguise (tooltip says Clothes change, #166). A ninja carries `kit_size` of the items in the unit's `loadout` row. Pure (no DOM).
import { insideBuilding, canSee } from './vision.js';
import { solidAt } from './player.js';
import { isBlocking, damage, blocked } from './combat.js';
import { hitPad, playFx } from './world.js';
import { emitNoise } from './noise.js';
import { answerChat } from './civilians.js';
const CLEARS = { mark: e => { e.markedUntil = 0; }, ping: e => { e.pingUntil = 0; }, reveal: e => { e.revealTo = {}; e.nearTo = {}; } }; // #178: reveals are per samurai

// The items a ninja may pick from. #172: rows with `enabled: false` are dropped.
export const kitPool = data => (data.units.ninja.loadout ?? []).filter(s => data.consumables[s.id]?.enabled !== false);
// `kit_size` different items from the pool: the valid picks first, any gaps filled from the fixed first-round kit. Safe on anything a joiner sends.
export function cleanKit(data, picks) {
  const pool = kitPool(data).map(s => s.id), want = [...(Array.isArray(picks) ? picks : []), ...data.units.ninja.first_kit, ...pool];
  return [...new Set(want)].filter(id => pool.includes(id)).slice(0, data.tunables.kit_size);
}
export function randomKit(world) {
  const pool = [...world.data.units.ninja.bot_kit], out = []; // only items bots know how to use
  while (pool.length && out.length < world.T.kit_size) out.push(pool.splice(Math.floor(world.rand() * pool.length), 1)[0]);
  return out;
}
// picks = item ids, or null for the fixed kit. A slot without `charges` takes the consumable row's `charges` (default 1).
export function assignLoadout(world, e, picks = null) {
  const pool = kitPool(world.data);
  e.loadout = cleanKit(world.data, picks).map(id => { const n = pool.find(s => s.id === id).charges ?? world.data.consumables[id].charges ?? 1; return { id, charges: n, max: n }; });
}

export const inCloud = (world, e) => world.clouds.some(c => c.until > world.time && Math.hypot(c.x - e.x, c.y - e.y) <= c.r);

// Where a kunai goes with no aim given: the way you face, or at the samurai or target in view closest to that line, within `kunai_assist_deg`.
function throwDir(world, user, range) {
  let best = user.dir, off = world.T.kunai_assist_deg * Math.PI / 180;
  for (const e of world.entities) {
    if (!e.alive || (e.role !== 'samurai' && e.role !== 'target')) continue;
    const dx = e.x - user.x, dy = e.y - user.y, d = Math.hypot(dx, dy); if (d < 0.01 || d > range) continue;
    const a = Math.acos(Math.max(-1, Math.min(1, (dx * user.dir.x + dy * user.dir.y) / d)));
    if (a < off && canSee(world, user, e)) { off = a; best = { x: dx / d, y: dy / d }; }
  }
  return best;
}

// tap = {x, y} world point (aim for kunai, drop point for noisemaker and whistle); null = one tap: thrown the way you face. Returns true if a charge was spent.
export function useConsumable(world, user, id, tap = null) {
  const T = world.T, c = world.data.consumables[id], slot = user.loadout?.find(s => s.id === id);
  if (!user.alive || !c || c.enabled === false || !slot || slot.charges <= 0 || user.channel) return false;
  const dirTo = p => { const d = Math.hypot(p.x - user.x, p.y - user.y) || 1; return { x: (p.x - user.x) / d, y: (p.y - user.y) / d }; };
  const spot = tap ?? { x: user.x + user.dir.x * T.throw_ahead, y: user.y + user.dir.y * T.throw_ahead };
  switch (c.effect) {
    case 'cloud': world.clouds.push({ x: user.x, y: user.y, r: c.radius, until: world.time + c.duration }); playFx(world, c, user.x, user.y); break;
    case 'climb': {
      if (user.onRoof || insideBuilding(world.village, user.x, user.y)) return false; // can't grapple under a roof
      const b = world.village.buildings.filter(b => b.roof?.grapple).map(b => [b, Math.hypot(b.walls[0] + b.walls[2] / 2 - user.x, b.walls[1] + b.walls[3] / 2 - user.y)])
        .filter(x => x[1] <= T.grapple_range).sort((p, q) => p[1] - q[1])[0];
      if (!b) return false;
      const from = { fx: user.x, fy: user.y };
      user.onRoof = true; user.x = b[0].walls[0] + b[0].walls[2] / 2; user.y = b[0].walls[1] + b[0].walls[3] / 2; playFx(world, c, user.x, user.y, from); break;
    }
    case 'lure': {
      const d = Math.hypot(spot.x - user.x, spot.y - user.y), k = d > T.throw_range ? T.throw_range / d : 1;
      const lx = user.x + (spot.x - user.x) * k, ly = user.y + (spot.y - user.y) * k;
      world.lures.push({ x: lx, y: ly, radius: c.radius, until: world.time + c.duration }); playFx(world, c, lx, ly, { fx: user.x, fy: user.y }); break;
    }
    case 'whistle': { // #254 a call samurai bots walk to; thrown like the noisemaker
      const d = Math.hypot(spot.x - user.x, spot.y - user.y), k = d > T.throw_range ? T.throw_range / d : 1, wx = user.x + (spot.x - user.x) * k, wy = user.y + (spot.y - user.y) * k;
      world.calls.push({ x: wx, y: wy, t: world.time, r: c.radius, kind: 'whistle', src: user }); playFx(world, c, wx, wy); break;
    }
    case 'trap': world.traps.push({ x: user.x, y: user.y, r: c.radius, kind: c.trap, until: world.time + c.duration, owner: user }); playFx(world, c, user.x, user.y); break;
    case 'chat': // #265 fake chat: the same vibrate and symbol bubble as villagers, a small noise, villagers may answer
      if (user.chatUntil > world.time) return false;
      user.chatUntil = world.time + T.fake_chat_s; user.shout = false; emitNoise(world, user, 'chat'); answerChat(world, user); playFx(world, c, user.x, user.y); break;
    case 'projectile': {
      const aim = tap ? dirTo(tap) : throwDir(world, user, c.range);
      user.armedAt = world.time; // kunai throw shows the sword (#84)
      playFx(world, c, user.x, user.y);
      if (!user.onRoof) world.projectiles.push({ x: user.x, y: user.y, ox: user.x, oy: user.y, dx: aim.x, dy: aim.y, speed: c.speed, range: c.range, damage: c.damage, owner: user });
      break; // thrown from a roof: charge spent, kunai wasted
    }
    case 'disguise': user.channel = { id, start: world.time, until: world.time + c.channel_s }; break;
  }
  slot.charges--;
  return true;
}

export function updateConsumables(world, dt) {
  const T = world.T;
  world.clouds = world.clouds.filter(c => c.until > world.time);
  world.lures = world.lures.filter(l => l.until > world.time);
  // #201 samurai who watch a clothes change remember who did it: they are noted while the channel runs, and know the ninja for `watched_reveal_s` after the new look.
  for (const e of world.entities) if (e.channel && e.alive && world.data.consumables[e.channel.id].watched_reveal_s) {
    e.channel.seenBy ??= new Set(); for (const s of world.entities) if (s.alive && s.role === 'samurai' && canSee(world, s, e)) e.channel.seenBy.add(s.id);
  }
  for (const e of world.entities) if (e.channel && e.alive && world.time >= e.channel.until) { // disguise done
    e.look = (e.look + 1 + Math.floor(world.rand() * (T.civilian_looks - 1))) % T.civilian_looks;
    playFx(world, world.data.consumables[e.channel.id], e.x, e.y);
    e.cut = false; e.bleedUntil = 0; // clean clothes: the blood trail stops here (combat.js)
    for (const k of world.data.consumables[e.channel.id].clears ?? []) CLEARS[k](e); // data: which timers a finished disguise ends (#177 adds reveal)
    const wr = world.data.consumables[e.channel.id].watched_reveal_s; // survives the clears above: the watchers saw who changed
    if (wr && e.channel.seenBy?.size) { e.nearTo ??= {}; for (const id of e.channel.seenBy) e.nearTo[id] = world.time + wr; }
    e.channel = null;
  } else if (e.channel && !e.alive) e.channel = null;
  world.projectiles = world.projectiles.filter(k => {
    const move = k.speed * dt; k.x += k.dx * move; k.y += k.dy * move;
    if (Math.hypot(k.x - k.ox, k.y - k.oy) > k.range || solidAt(k.x, k.y, world.village, T)) return false;
    for (const v of world.entities) {
      if (!v.alive || v === k.owner || v.onRoof || Math.hypot(v.x - k.x, v.y - k.y) > T.kunai_hit_radius + hitPad(world, v)) continue;
      if (isBlocking(T, v, k.ox, k.oy)) { blocked(world, v, k.ox, k.oy); return false; }
      if (v.attackUntil > world.time) return false; // swiped out of the air
      damage(world, v, k.damage, k.owner); return false;
    }
    return true;
  });
}
