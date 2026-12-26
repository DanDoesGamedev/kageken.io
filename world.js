// World state and entity factory. One entity = one person on the map (player, bot, target or civilian).
import { makePlayer } from './player.js';
import { rng } from './village.js';

export function makeWorld(data, village, seed) {
  return { data, T: data.tunables, village, rand: rng(seed + ':world'), time: 0, entities: [], player: null,
           feed: [], lures: [], clouds: [], calls: [], traps: [], blood: [], projectiles: [], events: [], sfx: [], fx: [], winner: null };
}

export function spawn(world, unitId, x, y, extra = {}) {
  const e = makePlayer(world.data.units[unitId], world.village);
  Object.assign(e, { id: world.entities.length, role: unitId, x, y, alive: true, hp: e.unit.hp, maxHp: e.unit.hp, look: 0,
                     markedUntil: 0, knownUntil: 0, pingUntil: 0, revealTo: {}, nearTo: {}, strikes: 0, cd: {}, name: unitId + world.entities.length, ...extra });
  world.entities.push(e);
  return e;
}

// HP regeneration for units with regen_per_s (samurai slowly, target 1 HP per 30 s).
export function regen(world, dt) {
  for (const e of world.entities) if (e.alive && e.unit.regen_per_s && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.unit.regen_per_s * dt);
}

// Body radius (#65): samurai are drawn and hit bigger. Hit tests add the size above the default body.
export const bodyR = (world, e) => e.unit?.body_r ?? world.T.body_r;
export const hitPad = (world, e) => bodyR(world, e) - world.T.body_r;

// #61: queue a data-driven animation (row.anim) at a point; render.js draws it, game logic never reads it.
export function playFx(world, row, x, y, extra = {}) {
  const a = row?.anim; if (!a?.s) return;
  world.fx.push({ kind: a.kind, x, y, r: row.radius ?? 1, at: world.time, s: a.s, ...extra });
  world.fx = world.fx.filter(f => world.time - f.at < f.s);
}

export const living = (world, pred = () => true) => world.entities.filter(e => e.alive && pred(e));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
