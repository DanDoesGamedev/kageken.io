// Usage: node scripts/test-target.mjs — route time, cower, orders, return to route, regen.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, regen } from '../world.js';
import { spawnTarget, updateTarget, orderTarget, pointAt } from '../target.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), chunks: by(read('chunks')) };
const fresh = seed => { const w = makeWorld(data, generateVillage(seed, data), seed); w.village.buildings = []; spawnTarget(w, 3); return w; };
const sim = (w, secs) => { for (let t = 0; t < secs; t += 1 / 30) { w.time += 1 / 30; updateTarget(w, 1 / 30); regen(w, 1 / 30); } };
const w = fresh('a'); let secs = 0; while (!w.target.arrived && secs < 600) { sim(w, 1); secs++; }
const ok = [['hp = base + per_ninja×3', w.target.maxHp === T.target_hp_base + 3 * T.target_hp_per_ninja], ['arrives in 3–5 min', secs >= 180 && secs <= 300]];
const c = fresh('a'); sim(c, 10); const x0 = c.target.x; c.entities.push({ unit: {}, alive: true, noise: { id: 'combat', t: c.time }, x: c.target.x + 5, y: c.target.y }); c.time += 0.01;
c.target.cowerUntil = 0; sim(c, 0.2); const x1 = c.target.x; sim(c, 3);
ok.push(['cowers (stops) near combat', Math.abs(c.target.x - x1) < 1 && c.target.x >= x0 && c.time < c.target.cowerUntil + 1]);
const o = fresh('a'); sim(o, 5); orderTarget(o, { type: 'stop' }); const xs = o.target.x; sim(o, 5);
ok.push(['stop order holds', Math.abs(o.target.x - xs) < 0.1]);
const s0 = o.target.routeS;
orderTarget(o, { type: 'move', x: o.target.x, y: o.target.y + 12 }); sim(o, 8);
ok.push(['moves off route on order', Math.abs(o.target.y - pointAt(o, o.target.routeS).y) > 5]);
orderTarget(o, { type: 'go' }); sim(o, 15);
ok.push(['returns to route and continues', Math.hypot(o.target.x - pointAt(o, o.target.routeS).x, o.target.y - pointAt(o, o.target.routeS).y) < T.target_return_dist + 1 && o.target.routeS > s0]);
const r = fresh('a'); r.target.hp = 5; sim(r, 60); ok.push(['regen 1 HP / 30 s', Math.abs(r.target.hp - 7) < 0.1]);
for (const [n, r2] of ok) console.log(r2 ? 'PASS' : 'FAIL', n);
process.exit(ok.every(x => x[1]) ? 0 : 1);
