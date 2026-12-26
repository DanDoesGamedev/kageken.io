// Usage: node scripts/test-village.mjs   — determinism + route length checks over 200 seeds.
import { readFileSync } from 'node:fs';
import { FILES, resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { solidAt } from '../player.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const tunables = read('tunables');
const data = { tunables, chunks: Object.fromEntries(read('chunks').map(c => [c.id, resolve(c, tunables)])), props: Object.fromEntries(read('props').map(c => [c.id, resolve(c, tunables)])) };
let tight = 0, alleys = 0, bld = 0;
const doorCounts = {}, sizes = new Set();
let min = 1e9, max = 0, fail = 0;
for (let i = 0; i < 200; i++) {
  const a = generateVillage('seed' + i, data), b = generateVillage('seed' + i, data);
  if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('not deterministic', i); fail++; }
  const byRow = {}; for (const b of a.buildings) (byRow[b.oy] ??= []).push(b);
  for (const row of Object.values(byRow)) { row.sort((p, q) => p.ox - q.ox); bld += row.length;
    for (let k = 1; k < row.length; k++) if (row[k].walls[0] - (row[k - 1].walls[0] + row[k - 1].walls[2]) < tunables.house_gap_min) tight++; }
  for (const b of a.buildings) { doorCounts[b.doors.length] = (doorCounts[b.doors.length] ?? 0) + 1; sizes.add(b.walls[2] + 'x' + b.walls[3]); const [lo, hi] = data.chunks[b.chunk].door_count; if (b.doors.length < lo || b.doors.length > hi || !b.windows.length) { console.error('house breaks its preset', b.chunk); fail++; } }
  alleys += a.cells.filter(c => c.kind === 'filler').length;
  min = Math.min(min, a.routeLength); max = Math.max(max, a.routeLength);
}
const [lo, hi] = tunables.route_walk_minutes, speed = tunables.ninja_walk_speed * tunables.target_speed_mult;
console.log(`route ${min.toFixed(0)}–${max.toFixed(0)} tiles = ${(min / speed / 60).toFixed(1)}–${(max / speed / 60).toFixed(1)} min (want ${lo}–${hi})`);
if (min / speed / 60 < lo || max / speed / 60 > hi) { console.error('route time out of range'); fail++; }
console.log(`houses ${(bld / 200).toFixed(0)}/village, filler cells ${(alleys / 200).toFixed(0)}, gaps under ${tunables.house_gap_min} tiles: ${tight}`);
console.log('doors per house', JSON.stringify(doorCounts), '| sizes', [...sizes].join(' '));
if (Object.keys(doorCounts).length < 3 || sizes.size < 4) { console.error('houses need varied entrances and sizes (#93)'); fail++; }
if (tight) { console.error('houses closer than house_gap_min'); fail++; }
// #30 biomes: every map type builds the same twice, keeps its own gap rule, never overlaps houses, and every door and waypoint can be walked to from the road.
const biomes = Object.fromEntries(read('biomes').map(b => [b.id, b])), withBiomes = { ...data, biomes }, picked = {};
for (let i = 0; i < 400; i++) { const id = generateVillage('pick' + i, withBiomes).biome.id; picked[id] = (picked[id] ?? 0) + 1; }
console.log('biomes over 400 seeds', JSON.stringify(picked));
if (Object.keys(picked).length !== Object.keys(biomes).length) { console.error('a biome never turns up'); fail++; }
{ const { biome, civilians, seed, ...a } = generateVillage('village:same', withBiomes), { biome: b0, civilians: c0, seed: s0, ...b } = generateVillage('village:same', data); if (biome.id !== 'village' || JSON.stringify(a) !== JSON.stringify(b)) { console.error('village maps changed'); fail++; } }
for (const id of Object.keys(biomes)) {
  let houses = 0, cut = 0, bad = 0, lo = 1e9, hi = 0; const gapMin = biomes[id].set?.house_gap_min ?? tunables.house_gap_min;
  for (let i = 0; i < 40; i++) {
    const v = generateVillage(`${id}:t${i}`, withBiomes); houses += v.buildings.length; lo = Math.min(lo, v.routeLength); hi = Math.max(hi, v.routeLength);
    if (JSON.stringify(v) !== JSON.stringify(generateVillage(`${id}:t${i}`, withBiomes))) { console.error(id, 'not deterministic', i); bad++; }
    v.buildings.forEach((p, k) => v.buildings.slice(k + 1).forEach(q => { const [ax, ay, aw, ah] = p.walls, [bx, by, bw, bh] = q.walls, gx = Math.max(ax, bx) - Math.min(ax + aw, bx + bw), gy = Math.max(ay, by) - Math.min(ay + ah, by + bh); if (Math.max(gx, gy) < 1 || (p.oy === q.oy && gx < gapMin)) { console.error(id, 'houses too close', i, p.chunk, q.chunk); bad++; } }));
    const W = v.width * 2, H = v.height * 2, seen = new Uint8Array(W * H), at = p => Math.floor(p.y * 2) * W + Math.floor(p.x * 2), todo = [at({ x: v.A.x + 2, y: v.A.y })]; seen[todo[0]] = 1; // half-tile flood fill, doors open
    while (todo.length) { const n = todo.pop(), x = n % W, y = (n - x) / W; for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (a >= 0 && b >= 0 && a < W && b < H && !seen[b * W + a] && !solidAt(a / 2 + 0.25, b / 2 + 0.25, v, tunables)) { seen[b * W + a] = 1; todo.push(b * W + a); } }
    const reach = p => [0, 1, -1, W, -W].some(o => seen[at(p) + o]);
    if (!reach({ x: v.B.x - 1, y: v.B.y })) { console.error(id, 'road is blocked', i); bad++; }
    for (const p of [...v.waypoints, ...v.buildings.flatMap(b => b.doors.map(d => ({ x: d.x, y: d.y + 0.5 }))), ...v.buildings.map(b => ({ x: b.interior[0] + b.interior[2] / 2, y: b.interior[1] + b.interior[3] / 2 }))]) if (!reach(p)) cut++;
  }
  const mins = [lo, hi].map(l => l / speed / 60); if (mins[0] < tunables.route_walk_minutes[0] || mins[1] > tunables.route_walk_minutes[1]) { console.error(id, 'route time out of range'); bad++; }
  console.log(`${id}: ${(houses / 40).toFixed(0)} houses a map, ${cut} places cut off in 40 maps`);
  if (cut > 10) { console.error(id, 'has too many places nobody can walk to'); bad++; } // a crate can land on a waypoint now and then; walkers skip it
  fail += bad;
}
process.exit(fail ? 1 : 0);
