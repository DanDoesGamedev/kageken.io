// Usage: node scripts/test-civilians.mjs — civilians move, keep their loops, flee on scare, gather at a lure.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, spawn } from '../world.js';
import { spawnCivilians, updateCivilian, scare } from '../civilians.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), chunks: by(read('chunks')) };
const w = makeWorld(data, generateVillage('c', data), 'c'); spawnCivilians(w);
const sim = secs => { for (let t = 0; t < secs; t += 1 / 30) { w.time += 1 / 30; w.entities.forEach(c => updateCivilian(w, c, 1 / 30)); } };
const start = w.entities.map(c => [c.x, c.y]); sim(60);
const moved = w.entities.filter((c, i) => Math.hypot(c.x - start[i][0], c.y - start[i][1]) > 1).length;
const c0 = w.entities[0]; scare(w, c0.x - 2, c0.y, 5, 2); const d0 = Math.hypot(c0.x - (c0.x - 2), 0); sim(3);
const ok = [['30 civilians', w.entities.length === T.civilian_count], ['most moved in 60 s', moved > T.civilian_count * 0.6],
  ['scared civilian ran', c0.ai.state === 'flee' || c0.speed > 0]];
{ // #206 a ninja showing a weapon next to a civilian scares it; an unarmed ninja and a samurai do not
  const near = w.entities.find(e => e.role === 'civilian' && e !== c0 && e.ai.state === 'routine'); const nin = spawn(w, 'ninja', near.x + 2, near.y, {}), sam = spawn(w, 'samurai', near.x - 2, near.y, {});
  w.time += 0.1; updateCivilian(w, near, 1 / 30); ok.push(['unarmed ninja and samurai do not scare (#206)', near.ai.state === 'routine']);
  nin.armedAt = w.time; updateCivilian(w, near, 1 / 30); ok.push(['civilian scared by an armed ninja (#206)', near.ai.state === 'scared']); }
{ // #216 civilians part around a samurai, but a lure (noisemaker) overrides it
  const w2 = makeWorld(data, generateVillage('c', data), 'c'); w2.village.buildings = []; const c = spawn(w2, 'civilian', 50, 50, { ai: { wps: [{ x: 80, y: 50 }], i: 0, wait: 0, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: 50, ly: 50 } });
  const sam = spawn(w2, 'samurai', 52, 50, {}); for (let i = 0; i < 30; i++) { w2.time += 1 / 30; updateCivilian(w2, c, 1 / 30); }
  ok.push(['civilian steers away from a nearby samurai (#216)', c.x < 50.5 || Math.hypot(c.x - sam.x, c.y - sam.y) > 2.2]);
  const c2 = spawn(w2, 'civilian', 50, 70, { ai: { wps: [{ x: 50, y: 70 }], i: 0, wait: 99, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: 50, ly: 70 } });
  spawn(w2, 'samurai', 51, 70, {}); w2.lures.push({ x: 56, y: 70, radius: 12, until: w2.time + 20 }); for (let i = 0; i < 60; i++) { w2.time += 1 / 30; updateCivilian(w2, c2, 1 / 30); }
  ok.push(['a noisemaker still pulls civilians past a samurai (#216)', c2.x > 51]); }
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n, n.includes('moved') ? moved : '');
process.exit(ok.every(o => o[1]) ? 0 : 1);
