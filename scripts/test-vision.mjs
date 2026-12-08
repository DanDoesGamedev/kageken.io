// Usage: node scripts/test-vision.mjs — cone width, range, walls and doors.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { canSee } from '../vision.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const U = by(read('units'));
const door = { x: 50, y: 20, open: false };
const village = { buildings: [{ walls: [40, 10, 20, 11], interior: [41, 11, 18, 9], doors: [door] }] };
const world = { T, village };
const mk = (u, x, y, dx = 1, dy = 0) => ({ unit: U[u], x, y, dir: { x: dx, y: dy } });
const ninja = mk('ninja', 0, 0), sam = mk('samurai', 0, 0);
const at = (x, y) => ({ x, y, unit: U.civilian });
const ok = [
  ['ninja sees 15 ahead', canSee(world, ninja, at(15, 0))],
  ['samurai range shorter (17 ahead unseen)', !canSee(world, sam, at(17, 0)) && canSee(world, ninja, at(17, 0))],
  ['behind is hidden', !canSee(world, ninja, at(-5, 0))],
  ['ninja 180°: 80° off sees, samurai 135°: 80° off does not', canSee(world, ninja, at(1, 5.6)) && !canSee(world, sam, at(1, 5.6))],
  ['samurai 60° off sees', canSee(world, sam, at(5, 8))],
  ['wall blocks sight into building', !canSee(world, mk('ninja', 30, 15), at(45, 15))],
  ['inside viewer cannot see out through wall', !canSee(world, mk('ninja', 45, 15), at(30, 15))],
  ['roof viewer ignores walls', canSee(world, { ...mk('ninja', 30, 15), onRoof: true }, at(45, 15))],
  ['closed door blocks', !canSee(world, mk('ninja', 50, 28, 0, -1), at(50, 15))],
  ['open door lets sight through', (door.open = true, canSee(world, mk('ninja', 50, 28, 0, -1), at(50, 15)))],
];
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
