// World state and entity factory. One entity = one person on the map (player, bot, target or civilian).
import { makePlayer } from './player.js';
import { rng } from './village.js';

export function makeWorld(data, village, seed) {
  return { data, T: data.tunables, village, rand: rng(seed + ':world'), time: 0, entities: [], player: null,
           feed: [], lures: [], clouds: [], projectiles: [], events: [], winner: null };
}

export function spawn(world, unitId, x, y, extra = {}) {
  const e = makePlayer(world.data.units[unitId], world.village);
  Object.assign(e, { id: world.entities.length, role: unitId, x, y, alive: true, hp: e.unit.hp, look: 0,
                     markedUntil: 0, pingUntil: 0, strikes: 0, cd: {}, name: unitId + world.entities.length, ...extra });
  world.entities.push(e);
  return e;
}

export const living = (world, pred = () => true) => world.entities.filter(e => e.alive && pred(e));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
