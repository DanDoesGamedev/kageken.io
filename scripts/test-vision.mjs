// Usage: node scripts/test-vision.mjs — cone width, range, walls and doors.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { canSee, rayReach } from '../vision.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const U = by(read('units'));
const door = { x: 50, y: 20, open: false };
const village = { buildings: [{ walls: [40, 10, 20, 11], interior: [41, 11, 18, 9], doors: [door] }] };
const world = { T, village };
const mk = (u, x, y, dx = 1, dy = 0) => ({ unit: U[u], x, y, dir: { x: dx, y: dy } });
const ninja = mk('ninja', 0, 0), sam = mk('samurai', 0, 0);
const at = (x, y) => ({ x, y, unit: U.civilian });
const NR = U.ninja.view_range, SR = U.samurai.view_range, off = (deg, d = 5) => at(d * Math.cos(deg * Math.PI / 180), d * Math.sin(deg * Math.PI / 180));
const ok = [ // #176: ninja see all round but short; samurai see further in a narrower cone (numbers from tunables)
  ['ninja see all round (360°)', U.ninja.view_deg >= 360 && canSee(world, ninja, at(-5, 0)) && canSee(world, ninja, off(120))],
  ['ninja range: just inside seen, just outside not', canSee(world, ninja, at(NR - 1, 0)) && !canSee(world, ninja, at(NR + 1, 0))],
  ['samurai see further ahead than ninja', SR > NR && canSee(world, sam, at(NR + 2, 0)) && !canSee(world, ninja, at(NR + 2, 0)) && !canSee(world, sam, at(SR + 1, 0))],
  ['samurai cone is narrow: inside half-angle seen, outside not, behind not', canSee(world, sam, off(U.samurai.view_deg / 2 - 5)) && !canSee(world, sam, off(U.samurai.view_deg / 2 + 5)) && !canSee(world, sam, at(-5, 0))],
  ['wall blocks sight into building', !canSee(world, mk('ninja', 30, 15), at(45, 15))],
  ['inside viewer cannot see out through wall', !canSee(world, mk('ninja', 45, 15), at(30, 15))],
  ['roof viewer ignores walls', canSee(world, { ...mk('ninja', 33, 15), onRoof: true }, at(45, 15))],
  ['closed door blocks', !canSee(world, mk('ninja', 50, 28, 0, -1), at(50, 15))],
  ['open door lets sight through', (door.open = true, canSee(world, mk('ninja', 50, 28, 0, -1), at(50, 15)))],
  ['cone ray stops short of a wall', (door.open = false, rayReach(village, T, 38, 15, 0, 5) < 2.1)],
  ['cone ray in the open is full length', rayReach(village, T, 0, 0, 0, 3) === 3],
  ['cone ray passes an open door', (door.open = true, rayReach(village, T, 50, 25, -Math.PI / 2, 8) === 8)],
  ['window: inside sees out', (door.open = false, canSee(world, mk('ninja', 45, 15.5), at(36, 15.5))) === false && (village.buildings[0].windows = [{ x: 40, y: 15 }], canSee(world, mk('ninja', 45, 15.5), at(36, 15.5)))], // #93
  ['window: outside cannot see in', !canSee(world, mk('ninja', 36, 15.5), at(45, 15.5))],
  ['window: only the viewer\'s own house has clear windows', (village.buildings.push({ walls: [20, 10, 10, 11], interior: [21, 11, 8, 9], doors: [], windows: [{ x: 29, y: 15 }] }), !canSee(world, mk('samurai', 42, 15.5, -1, 0), at(27, 15.5)) && canSee(world, mk('samurai', 42, 15.5, -1, 0), at(31, 15.5)))],
  ['cone ray passes a window from inside only', rayReach(village, T, 42, 15.5, Math.PI, 5) === 5 && rayReach(village, T, 38, 15.5, 0, 5) < 2.6],
];
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
