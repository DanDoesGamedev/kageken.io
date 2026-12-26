// Shared headless simulation helpers for scripts (no DOM, no browser).
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { setupRound, checkWin } from '../round.js';
import { initBot } from '../bots.js';
import { advance } from '../tick.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
export const T = read('tunables');
const by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
export const data = { tunables: T, units: by(read('units')), chunks: by(read('chunks')), consumables: by(read('consumables')), noise: by(read('noise')), abilities: by(read('abilities')), props: by(read('props')), debug: by(read('debug')), bots: by(read('bots')), biomes: by(read('biomes')) };
export const make = (seed, players = 6, tiers, round = 1) => { const w = setupRound(data, { seed, role: 'ninja', players, tiers, round }); w.entities.forEach(e => e.bot && initBot(w, e)); return w; };
export const tick = (w, dt = 1 / 20) => { w.time += dt; advance(w, dt); return checkWin(w); };
// Run one all-bot round (the local player is a bot too) to a winner or the time cap. Returns { team, why, time }.
export function runRound(seed, players, cap = 600, tiers = undefined, round = 1) {
  const w = make(seed, players, tiers, round); w.player.bot = true; initBot(w, w.player);
  let win = null; while (!win && w.time < cap) win = tick(w);
  return { team: win ? win.team : 'none', why: win ? win.why : 'Time cap', time: w.time };
}
