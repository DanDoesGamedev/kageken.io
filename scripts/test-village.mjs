// Usage: node scripts/test-village.mjs   — determinism + route length checks over 200 seeds.
import { readFileSync } from 'node:fs';
import { FILES, resolve } from '../data.js';
import { generateVillage } from '../village.js';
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
process.exit(fail ? 1 : 0);
