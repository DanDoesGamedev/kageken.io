// Entry point. Convention: content lives in data/*.json, logic lives in modules beside this file.
import { loadData } from './data.js';
import { generateVillage } from './village.js';
import { makeWorld, spawn, regen } from './world.js';
import { spawnTarget, updateTarget } from './target.js';
import { step } from './player.js';
import { createInput } from './input.js';
import { spawnCivilians, updateCivilian } from './civilians.js';
import { draw } from './render.js';
import { updateDoors } from './vision.js';
import { updateNoise } from './noise.js';
import { attack } from './combat.js';
import { useAbility, cooldownLeft } from './abilities.js';
import { assignLoadout, useConsumable, updateConsumables } from './consumables.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const data = await loadData();
const q = new URLSearchParams(location.search);
const seed = q.get('seed') ?? 'kageken';
const role = q.get('role') === 'samurai' ? 'samurai' : 'ninja';
const village = generateVillage(seed, data);
const world = makeWorld(data, village, seed);
world.player = spawn(world, role, village.A.x + 2, village.A.y, { look: 1, name: 'You' });
if (role === 'ninja') assignLoadout(world, world.player);
spawnCivilians(world);
spawnTarget(world, 3);

const cam = { x: 0, y: 0, s: 1 };
const toWorld = (px, py) => ({ x: cam.x + (px * devicePixelRatio - canvas.width / 2) / cam.s, y: cam.y + (py * devicePixelRatio - canvas.height / 2) / cam.s });
const input = createInput(canvas, data.tunables, toWorld);
const P = world.player;
input.setSlots(P.loadout
  ? P.loadout.map(l => ({ id: l.id, label: data.consumables[l.id].name, needsTarget: ['lure', 'projectile'].includes(data.consumables[l.id].effect) }))
  : (data.units[role].abilities ?? []).map(id => ({ id, label: data.abilities[id].name, needsTarget: id !== 'clear_area' })));
const useSlot = (id, tap) => P.loadout ? useConsumable(world, P, id, tap) : useAbility(world, P, id, tap);
input.onSlot(s => useSlot(s.id, null));

function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; }
addEventListener('resize', resize); resize();
window.__kk = { world, player: world.player, village }; // debug/test hook

let last = performance.now();
function frame(now = last) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now; world.time += dt;
  const p = world.player, i = input.poll();
  if (p.alive) step(p, p.channel ? { x: 0, y: 0 } : { x: i.x, y: i.y, run: i.run, climb: input.consumeClimb(), drop: input.consumeDrop() }, dt, village, data.tunables);
  const atk = input.consumeAttack(); if (atk && p.alive) attack(world, p, atk.aim);
  const tap = input.consumeTap(); if (tap && p.alive) useSlot(tap.slot, tap);
  for (const s of input.slots) {
    if (p.loadout) { const n = p.loadout.find(l => l.id === s.id).charges; input.slotState(s.id, '×' + n, n > 0); }
    else { const cd = cooldownLeft(world, p, s.id); input.slotState(s.id, cd > 0 ? Math.ceil(cd) : '', cd <= 0); }
  }
  for (const e of world.entities) if (e.alive && e.ai) updateCivilian(world, e, dt);
  updateConsumables(world, dt);
  updateTarget(world, dt); regen(world, dt);
  updateNoise(world);
  updateDoors(world);
  cam.x = p.x; cam.y = p.y;
  draw(ctx, canvas, world, cam, input);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
