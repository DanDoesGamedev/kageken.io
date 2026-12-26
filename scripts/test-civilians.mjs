// Usage: node scripts/test-civilians.mjs — civilians move, keep their loops, flee on scare, gather at a lure.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, spawn } from '../world.js';
import { updateProbes } from '../suspicion.js';
import { updateReveals, knows } from '../combat.js';
import { markKind } from '../render.js';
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
  ok.push(['even at a noisemaker they keep out of a samurai\'s way', Math.hypot(c2.x - 51, c2.y - 70) > 2.5]);
  const run = w2.entities.filter(e => e.role === 'civilian'); let top = 0; scare(w2, 50, 50, 99, 0); for (let i = 0; i < 90; i++) { w2.time += 1 / 30; for (const e of run) { updateCivilian(w2, e, 1 / 30); top = Math.max(top, e.speed); } } ok.push(['villagers never run, not even scared', top === data.units.civilian.walk_speed && data.units.civilian.walk_speed === data.units.ninja.walk_speed]); }
{ // close-up check: 1 to 1.7 s beside a samurai. A ninja is marked for 4 s; a villager walks off, unmarked, and is left alone for a while
  const w3 = makeWorld(data, generateVillage('c', data), 'c'); w3.village.buildings = []; w3.village.propGrid = {}; const shy = T.probe_shy; T.probe_shy = 0; const s = spawn(w3, 'samurai', 50, 50, {}), n = spawn(w3, 'ninja', 52, 50, {}), v = spawn(w3, 'civilian', 48, 50, { ai: { wps: [], state: 'routine' } }), off = spawn(w3, 'ninja', 50 + T.probe_radius + 0.5, 50, {}), tick = s2 => { for (let i = 0; i < Math.round(s2 * 30); i++) { w3.time += 1 / 30; updateProbes(w3, 1 / 30); } };
  tick(0.95); ok.push(['a ninja and a villager are checked alike, nobody known before 1 s', n.probe[s.id].on && v.probe[s.id].on && !n.markedUntil && v.ai.state === 'routine' && !off.probe[s.id]]); n.x = 60; tick(0.6); ok.push(['stepping away undoes it', !n.probe[s.id].on && n.probe[s.id].t < 0.5 && !n.markedUntil]); tick(0.5); n.x = 52; tick(1.75);
  ok.push(['by 1.7 s the ninja is marked for 4 s', n.markedUntil > w3.time && Math.abs(n.markedUntil - n.markedAt - T.mark_duration_s) < 1e-6], ['...and the villager walks away without a mark', v.ai.state === 'scared' && !v.markedUntil && v.probeRest > 0]);
  const times = { ninja: [], civilian: [] }; for (let k = 0; k < 60; k++) for (const e of [n, v]) { Object.assign(e, { probe: {}, markedUntil: 0, knownUntil: 0, probeRest: 0 }); const o = e === n ? v : n; o.x = 90; e.x = 51; const t0 = w3.time; while (!e.markedUntil && !e.probeRest) tick(1 / 30); times[e.role].push(w3.time - t0); }
  ok.push(['the time varies between 1 and 1.7 s, for both alike', Object.values(times).every(l => Math.min(...l) >= 0.99 && Math.min(...l) < 1.15 && Math.max(...l) <= 1.74 && Math.max(...l) > 1.55)]); T.probe_shy = shy;
  let left = 0; n.x = 90; v.x = 51; for (let k = 0; k < 300; k++) { Object.assign(v, { probe: {}, probeRest: 0 }); v.ai.state = 'routine'; tick(1 / 30); if (v.ai.state === 'scared') left++; } ok.push(['some villagers walk off as soon as the check starts', Math.abs(left / 300 - shy) < 0.1]);
  Object.assign(n, { x: 52, probe: {}, markedUntil: 0, knownUntil: 0, dir: { x: 1, y: 0 } }); v.x = 90; s.dir = { x: 1, y: 0 }; const look = sec => { for (let i = 0; i < sec * 30; i++) { w3.time += 1 / 30; updateReveals(w3); } };
  tick(1.75); look(T.mark_duration_s + 30); ok.push(['a ninja who was inspected stays known while a samurai has it in sight', n.markedUntil < w3.time && knows(w3, s, n) && markKind(w3, s, n) === 'reveal']);
  s.dir = { x: -1, y: 0 }; look(T.known_s - 1); const still = knows(w3, s, n) && markKind(w3, s, n) === null; look(1.2); ok.push(['...and is forgotten after known_s out of sight, never shown through walls', still && !knows(w3, s, n)]); }
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n, n.includes('moved') ? moved : '');
process.exit(ok.every(o => o[1]) ? 0 : 1);
