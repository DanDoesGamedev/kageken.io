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
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
