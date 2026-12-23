// Usage: node scripts/test-target.mjs — route time, cower, orders, return to route, regen.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, regen, spawn } from '../world.js';
import { spawnTarget, updateTarget, orderTarget, pointAt, nearestS } from '../target.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), chunks: by(read('chunks')), noise: by(read('noise')) };
const fresh = seed => { const w = makeWorld(data, generateVillage(seed, data), seed); w.village.buildings = []; w.village.propGrid = {}; spawnTarget(w, 3); return w; };
const sim = (w, secs) => { for (let t = 0; t < secs; t += 1 / 30) { w.time += 1 / 30; updateTarget(w, 1 / 30); regen(w, 1 / 30); } };
const w = fresh('a'); let secs = 0; while (!w.target.arrived && secs < 600) { sim(w, 1); secs++; }
const ok = [['hp = base + per_ninja×3', w.target.maxHp === T.target_hp_base + 3 * T.target_hp_per_ninja], ['arrives within route_walk_minutes', secs >= T.route_walk_minutes[0] * 60 && secs <= T.route_walk_minutes[1] * 60]];
const c = fresh('a'); sim(c, 10); const x0 = c.target.x; c.entities.push({ unit: {}, alive: true, noise: { id: 'combat', t: c.time }, x: c.target.x + 5, y: c.target.y }); c.time += 0.01;
c.target.cowerUntil = 0; sim(c, 0.2); const x1 = c.target.x; sim(c, 3);
ok.push(['cowers (stops) near combat', Math.abs(c.target.x - x1) < 1 && c.target.x >= x0 && c.time < c.target.cowerUntil + 1]);
const o = fresh('a'); sim(o, 5); orderTarget(o, { type: 'stop' }); const xs = o.target.x; sim(o, 5);
ok.push(['stop order holds', Math.abs(o.target.x - xs) < 0.1]);
const s0 = o.target.routeS;
orderTarget(o, { type: 'move', x: o.target.x, y: o.target.y + (o.target.y > o.village.height / 2 ? -18 : 18) }); sim(o, 8);
ok.push(['moves off route on order', Math.abs(o.target.y - pointAt(o, o.target.routeS).y) > 5]);
orderTarget(o, { type: 'go' }); sim(o, 15);
ok.push(['returns to route and continues', Math.hypot(o.target.x - pointAt(o, o.target.routeS).x, o.target.y - pointAt(o, o.target.routeS).y) < T.target_return_dist + 1 && o.target.routeS > s0]);
const r = fresh('a'); r.target.hp = r.target.maxHp - 3; sim(r, 60); ok.push(['regen 1 HP / 30 s', Math.abs(r.target.hp - (r.target.maxHp - 1)) < 0.1]);
{ // #110: hit -> runs to the nearest living samurai; none alive -> cowers
  const f = fresh('a'); sim(f, 5); const t = f.target, far = spawn(f, 'samurai', t.x + 20, t.y + 10), near = spawn(f, 'samurai', t.x - 8, t.y + 6);
  t.hurtAt = f.time; const d0 = Math.hypot(near.x - t.x, near.y - t.y); sim(f, 2);
  ok.push(['hit: runs to the nearest samurai', Math.hypot(near.x - t.x, near.y - t.y) < d0 - 3]);
  const g = fresh('a'); sim(g, 5); const x0 = g.target.x; g.target.hurtAt = g.time; sim(g, 2);
  ok.push(['hit with no samurai: cowers in place', Math.abs(g.target.x - x0) < 0.1 && g.time < g.target.cowerUntil]); }
{ // #217: led off the path then 'go' resumes from the nearest route point, even if that is further along than the old one
  const f = fresh('a'); sim(f, 5); const s0 = f.target.routeS, p = pointAt(f, s0 + 40);
  orderTarget(f, { type: 'move', x: p.x, y: p.y }); for (let i = 0; i < 200 && f.target.order; i++) sim(f, 0.5); sim(f, 0.5);
  ok.push(['led along the route then released: resumes ahead, no walk back', f.target.routeS > s0 + 30 && Math.abs(nearestS(f, p.x, p.y) - (s0 + 40)) < 3]); }
{ // #216 after a samurai moves it, the target follows that samurai off the route; 'go' (or the leader dying) sends it back
  const f = fresh('a'); sim(f, 5); const t = f.target, sam = spawn(f, 'samurai', t.x, t.y - 20, {});
  orderTarget(f, { type: 'move', x: t.x, y: t.y - 8 }, sam); sim(f, 40);
  ok.push(['target follows the commanding samurai off route (#216)', Math.hypot(t.x - sam.x, t.y - sam.y) < T.target_follow_dist + 2 && Math.abs(t.y - pointAt(f, t.routeS).y) > 5]);
  sam.y -= 15; sim(f, 20); ok.push(['...and keeps following when it walks on (#216)', Math.hypot(t.x - sam.x, t.y - sam.y) < T.target_follow_dist + 2]);
  orderTarget(f, { type: 'go' }, sam); sim(f, 30); ok.push(['go resumes the route (#216)', !t.leader && Math.hypot(t.x - pointAt(f, t.routeS).x, t.y - pointAt(f, t.routeS).y) < T.target_return_dist + 1]);
  orderTarget(f, { type: 'move', x: t.x, y: t.y - 6 }, sam); sim(f, 20); sam.alive = false; sim(f, 30);
  ok.push(['leader dies: target returns to the route (#216)', !t.leader && Math.hypot(t.x - pointAt(f, t.routeS).x, t.y - pointAt(f, t.routeS).y) < T.target_return_dist + 1]); }
for (const [n, r2] of ok) console.log(r2 ? 'PASS' : 'FAIL', n);
process.exit(ok.every(x => x[1]) ? 0 : 1);
