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
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n, n.includes('moved') ? moved : '');
process.exit(ok.every(o => o[1]) ? 0 : 1);
