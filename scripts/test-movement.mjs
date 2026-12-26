// Usage: node scripts/test-movement.mjs — samurai win the long run, ninja the short burst.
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
const ok = [
  ['straight: samurai > ninja', run('samurai', straight, 7) > run('ninja', straight, 7)],
  ['a short burst: ninja > samurai', run('ninja', straight, 1) > run('samurai', straight, 1)],
  ['walk is slower than run', (() => { const p = makePlayer(units.ninja, v); step(p, { x: 1, y: 0 }, 1 / 60, v, T); return p.speed < units.ninja.run_speed; })()],
];
{ const vv = generateVillage('t', data), b = vv.buildings.find(x => x.ladders.length), l = b.ladders[0], p = makePlayer(units.ninja, vv);
  p.x = l.x; p.y = l.y; const near = availableInteract(p, vv, T); step(p, { x: 0, y: 0, interact: true }, 0.05, vv, T); const up = p.onRoof;
  const onRoofAct = availableInteract(p, vv, T); step(p, { x: 0, y: 0, interact: true }, 0.05, vv, T);
  const q = makePlayer(units.ninja, vv); q.x = 1; q.y = 1;
  ok.push(['E at a ladder offers climb and climbs', near === 'climb' && up], ['E on a roof offers drop and drops', onRoofAct === 'drop' && !p.onRoof],
    ['no action away from ladders', availableInteract(q, vv, T) === null], ['priority order comes from tunables', availableInteract({ onRoof: true }, vv, { ...T, interact_priority: ['climb', 'drop'] }) === 'drop']); }
{ // samurai sprint: after a short run-up, for as long as they run straight on; and their body turns to where they look
  const p = makePlayer(units.samurai, v); p.x = 40; p.y = 40; const go = (s, f) => { let all = true; for (let t = 0; t < s; t += 1 / 60) { step(p, { ...f(t), run: true }, 1 / 60, v, T); all &&= p.sprinting; } return all; };
  go(T.samurai_sprint_delay_s, straight); ok.push(['samurai sprint after a run-up', p.sprinting && p.speed === units.samurai.sprint_speed], ['...without end', go(5, straight)]); const y0 = p.y;
  ok.push(['a small change of direction is ignored: straight on', go(1, () => ({ x: Math.cos(0.4), y: Math.sin(0.4) })) && Math.abs(p.y - y0) < 1e-6]);
  const x0 = p.x; let still = 0, skidT = 0; for (let i = 0; i < 60 && !p.runT || i === 0; i++) { step(p, { x: 0, y: 1, run: true }, 1 / 60, v, T); if (p.skid) { skidT += 1 / 60; if (p.y !== y0) still++; } }
  ok.push(['a big one is a skid: on along the old line to a stop, then off the new way, from a run', skidT > 0.2 && skidT < 0.5 && still === 0 && p.x - x0 > 0.5 && p.x - x0 < 2 && !p.sprinting && p.vy > 0 && p.speed === units.samurai.run_speed]); p.x = 40; p.skid = false; p.vx = p.vy = 0;
  go(1, straight); step(p, { x: 0, y: 0 }, 1 / 60, v, T); step(p, { x: -1, y: 0, run: true }, 1 / 60, v, T); ok.push(['letting go between two keys does not dodge the skid', p.skid && p.vx > 0]); go(1, () => ({ x: -1, y: 0 })); p.x = 40; p.vx = p.vy = 0;
  p.runT = 0; step(p, { x: 1, y: 0, look: { x: 0, y: -1 } }, 1 / 60, v, T); ok.push(['a samurai faces where it looks, not where it walks', p.dir.y === -1 && p.vx > 0]);
  const n = makePlayer(units.ninja, v); step(n, { x: 1, y: 0, look: { x: 0, y: -1 } }, 1 / 60, v, T); ok.push(['a ninja keeps facing the way it walks, like villagers', n.dir.x === 1 && n.pointing.y === -1 && n.look === undefined]); }
{ // #197 a stop is a sharp slide, not a freeze: the body keeps moving a little, silently, then rests; walls still stop it
  const v = generateVillage('slide', { tunables: T, chunks: Object.fromEntries(read('chunks').map(c => [c.id, resolve(c, T)])) }); v.buildings = [];
  const p = makePlayer(units.ninja, v); p.x = 60; p.y = 40; for (let i = 0; i < 10; i++) step(p, { x: 1, y: 0, run: true }, 0.05, v, T);
  const x0 = p.x; step(p, { x: 0, y: 0 }, 0.05, v, T); const x1 = p.x; let n = 0; while (Math.hypot(p.vx, p.vy) > 0 && n++ < 100) step(p, { x: 0, y: 0 }, 0.05, v, T);
  ok.push(['stopping slides on for a moment (#197)', x1 > x0 + 0.1], ['...makes no footstep noise (speed 0)', p.speed === 0], ['...and comes to rest in under half a second', n * 0.05 < 0.5 && p.x - x0 < 2.5]); }
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
