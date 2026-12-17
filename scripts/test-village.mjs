// Usage: node scripts/test-village.mjs   — determinism + route length checks over 200 seeds.
import { readFileSync } from 'node:fs';
import { FILES, resolve } from '../data.js';
import { generateVillage } from '../village.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const tunables = read('tunables');
const data = { tunables, chunks: Object.fromEntries(read('chunks').map(c => [c.id, resolve(c, tunables)])), props: Object.fromEntries(read('props').map(c => [c.id, resolve(c, tunables)])) };
let min = 1e9, max = 0, fail = 0;
for (let i = 0; i < 200; i++) {
  const a = generateVillage('seed' + i, data), b = generateVillage('seed' + i, data);
  if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('not deterministic', i); fail++; }
  min = Math.min(min, a.routeLength); max = Math.max(max, a.routeLength);
}
const [lo, hi] = tunables.route_walk_minutes, speed = tunables.ninja_walk_speed * tunables.target_speed_mult;
console.log(`route ${min.toFixed(0)}–${max.toFixed(0)} tiles = ${(min / speed / 60).toFixed(1)}–${(max / speed / 60).toFixed(1)} min (want ${lo}–${hi})`);
if (min / speed / 60 < lo || max / speed / 60 > hi) { console.error('route time out of range'); fail++; }
process.exit(fail ? 1 : 0);
