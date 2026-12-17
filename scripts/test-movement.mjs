// Usage: node scripts/test-movement.mjs  — samurai win straights, ninja win corners.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makePlayer, step, availableInteract } from '../player.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables');
const units = Object.fromEntries(read('units').map(u => [u.id, resolve(u, T)]));
const data = { tunables: T, chunks: Object.fromEntries(read('chunks').map(c => [c.id, resolve(c, T)])) };
const v = generateVillage('t', data);
// Open field: clear buildings so only movement is measured.
v.buildings = [];
function run(unit, pathFn, secs) {
  const p = makePlayer(units[unit], v); p.x = 5; p.y = 5;
  for (let t = 0; t < secs; t += 1 / 60) step(p, pathFn(t), 1 / 60, v, T);
  return Math.hypot(p.x - 5, p.y - 5);
}
const straight = () => ({ x: 1, y: 0, run: true });
const zig = t => ({ x: Math.floor(t * 2) % 2 ? 1 : 0, y: Math.floor(t * 2) % 2 ? 0 : 1, run: true }); // turn every 0.5 s
const ok = [
  ['straight: samurai > ninja', run('samurai', straight, 5) > run('ninja', straight, 5)],
  ['corners: ninja > samurai', run('ninja', zig, 5) > run('samurai', zig, 5)],
  ['walk is slower than run', (() => { const p = makePlayer(units.ninja, v); step(p, { x: 1, y: 0 }, 1 / 60, v, T); return p.speed < units.ninja.run_speed; })()],
];
{ const vv = generateVillage('t', data), b = vv.buildings.find(x => x.ladders.length), l = b.ladders[0], p = makePlayer(units.ninja, vv);
  p.x = l.x; p.y = l.y; const near = availableInteract(p, vv, T); step(p, { x: 0, y: 0, interact: true }, 0.05, vv, T); const up = p.onRoof;
  const onRoofAct = availableInteract(p, vv, T); step(p, { x: 0, y: 0, interact: true }, 0.05, vv, T);
  const q = makePlayer(units.ninja, vv); q.x = 1; q.y = 1;
  ok.push(['E at a ladder offers climb and climbs', near === 'climb' && up], ['E on a roof offers drop and drops', onRoofAct === 'drop' && !p.onRoof],
    ['no action away from ladders', availableInteract(q, vv, T) === null], ['priority order comes from tunables', availableInteract({ onRoof: true }, vv, { ...T, interact_priority: ['climb', 'drop'] }) === 'drop']); }
{ // #175 sprint is straight lines only: a slow curve (small turn each frame) ends it once the heading drifts past samurai_sprint_turn_deg
  const p = makePlayer(units.samurai, v); p.x = 5; p.y = 5; let sprintedStraight = false, stillSprinting = false;
  for (let t = 0; t < 1.5; t += 1 / 60) { step(p, { x: 1, y: 0, run: true }, 1 / 60, v, T); sprintedStraight ||= p.sprinting; }
  const deg = T.samurai_sprint_turn_deg + 10, steps = 120;
  let broke = false; for (let i = 1; i <= steps; i++) { const a = deg * i / steps * Math.PI / 180; step(p, { x: Math.cos(a), y: Math.sin(a), run: true }, 1 / 60, v, T); broke ||= !p.sprinting; }
  stillSprinting = !broke;
  ok.push(['sprint starts on a straight', sprintedStraight], ['slow curve past the turn limit ends the sprint', !stillSprinting]); }
{ // #197 a stop is a sharp slide, not a freeze: the body keeps moving a little, silently, then rests; walls still stop it
  const v = generateVillage('slide', { tunables: T, chunks: Object.fromEntries(read('chunks').map(c => [c.id, resolve(c, T)])) }); v.buildings = [];
  const p = makePlayer(units.ninja, v); p.x = 60; p.y = 40; for (let i = 0; i < 10; i++) step(p, { x: 1, y: 0, run: true }, 0.05, v, T);
  const x0 = p.x; step(p, { x: 0, y: 0 }, 0.05, v, T); const x1 = p.x; let n = 0; while (Math.hypot(p.vx, p.vy) > 0 && n++ < 100) step(p, { x: 0, y: 0 }, 0.05, v, T);
  ok.push(['stopping slides on for a moment (#197)', x1 > x0 + 0.1], ['...makes no footstep noise (speed 0)', p.speed === 0], ['...and comes to rest in under half a second', n * 0.05 < 0.5 && p.x - x0 < 2.5]); }
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
