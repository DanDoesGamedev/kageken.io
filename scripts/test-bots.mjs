// Usage: node scripts/test-bots.mjs — bot behaviours and a full bot-only simulation.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { setupRound, checkWin } from '../round.js';
import { initBot, updateBot } from '../bots.js';
import { updateCivilian } from '../civilians.js';
import { updateTarget } from '../target.js';
import { updateNoise } from '../noise.js';
import { updateDoors } from '../vision.js';
import { updateConsumables } from '../consumables.js';
import { regen } from '../world.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), chunks: by(read('chunks')), consumables: by(read('consumables')), noise: by(read('noise')), abilities: by(read('abilities')) };
const make = (seed, players = 6) => { const w = setupRound(data, { seed, role: 'ninja', players }); w.entities.forEach(e => e.bot && initBot(w, e)); return w; };
const tick = (w, dt = 1 / 20) => { w.time += dt;
  for (const e of w.entities) if (e.alive && (e.bot || e.ai)) (e.bot ? updateBot : updateCivilian)(w, e, dt);
  updateConsumables(w, dt); updateTarget(w, dt); regen(w, dt); updateNoise(w); updateDoors(w); return checkWin(w); };
const res = [], t = (n, r) => res.push([n, r]);
{ const w = make('b'); w.village.buildings = []; const n = w.entities.find(e => e.bot && e.role === 'ninja'); const tg = w.target;
  n.x = 50; n.y = 50; n.dir = { x: 1, y: 0 }; tg.x = 58; tg.y = 50; tg.order = { type: 'stop' };
  for (let i = 0; i < 80; i++) tick(w); t('ninja bot sees the target and hunts it (damages it)', tg.hp < tg.maxHp || !tg.alive);
  const w2 = make('b'); w2.village.buildings = []; const n2 = w2.entities.find(e => e.bot && e.role === 'ninja'); n2.x = 50; n2.y = 50; n2.dir = { x: -1, y: 0 }; n2.ai.wait = 999;
  w2.target.x = 52; w2.target.y = 50; w2.target.order = { type: 'stop' }; w2.target.cowerUntil = 1e9;
  for (let i = 0; i < 4; i++) tick(w2); const moved = Math.hypot(n2.x - 50, n2.y - 50);
  t('easy ninja bot does not know a target behind it', w2.target.hp === w2.target.maxHp); }
{ const w = make('b'); w.village.buildings = []; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), tg = w.target;
  const nj = w.entities.find(e => e.bot && e.role === 'ninja'), civ = w.entities.find(e => e.role === 'civilian');
  w.entities.filter(e => ![sm, nj, tg, civ].includes(e)).forEach(e => { e.alive = false; });
  nj.ai = null; nj.bot = false; civ.ai.wait = 999; tg.order = { type: 'stop' }; tg.x = 60; tg.y = 60;
  const a = (sm.id * 2.4) % (Math.PI * 2), out = { x: Math.cos(a), y: Math.sin(a) }; // outward from the target
  sm.x = 60 + Math.cos(a) * T.bot_escort_ring; sm.y = 60 + Math.sin(a) * T.bot_escort_ring; sm.dir = out;
  civ.x = sm.x + out.x * 3 + out.y * 2; civ.y = sm.y + out.y * 3 - out.x * 2; civ.speed = 0; nj.x = sm.x + out.x * 4 - out.y * 1; nj.y = sm.y + out.y * 4 + out.x * 1;
  for (let i = 0; i < 40; i++) tick(w); t('samurai bot leaves an unmarked civilian alone', civ.alive && nj.hp === 4);
  nj.markedUntil = 1e9; for (let i = 0; i < 100; i++) tick(w); t('samurai bot kills a visible marked ninja', !nj.alive);
  t('samurai bot stays within the leash of the target', Math.hypot(sm.x - tg.x, sm.y - tg.y) < T.bot_escort_leash + 3); }
const outcomes = {}; let longest = 0;
for (const seed of ['s1', 's2', 's3', 's4', 's5', 's6']) { const w = make(seed, 8); w.player.bot = true; initBot(w, w.player); let win = null, i = 0;
  while (!win && w.time < 600) { win = tick(w); i++; } outcomes[win ? win.team : 'none'] = (outcomes[win ? win.team : 'none'] ?? 0) + 1; longest = Math.max(longest, w.time); }
console.log('6 bot-only rounds (8 players):', JSON.stringify(outcomes), 'longest', longest.toFixed(0) + ' s');
t('bot-only rounds finish without crashing and produce winners', Object.keys(outcomes).some(k => k !== 'none'));
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
