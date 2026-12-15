// Debug commands (#118): rows in data/debug.json, run by `runDebug`. Pure (no DOM). Off by default (settings.debug); never available in online play (world.online).
import { spawn, living } from './world.js';
import { kill } from './combat.js';
import { pointAt } from './target.js';

export const EFFECTS = ['spawn', 'kill_nearest', 'heal', 'toggle', 'speed', 'route_jump', 'charges'];
export const debugAllowed = world => !!world && !world.online;

// Returns a short message for the player, or null when the command is refused.
export function runDebug(world, id) {
  const row = world.data.debug?.[id], p = world.player; if (!row || !debugAllowed(world) || !p) return null;
  world.debug ??= {};
  switch (row.effect) {
    case 'spawn': for (let i = 0; i < row.count; i++) {
      const a = world.rand() * 6.283, r = 2 + world.rand() * 3, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      spawn(world, row.unit, x, y, { look: Math.floor(world.rand() * world.T.civilian_looks), ai: { wps: [{ x, y }], i: 0, wait: 1, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: x, ly: y } }); }
      return `Spawned ${row.count} ${row.unit}${row.count === 1 ? "" : "s"}`;
    case 'kill_nearest': { const e = living(world, o => o !== p && o !== world.target).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; if (!e) return null; kill(world, e, null); return `Killed ${e.name}`; }
    case 'heal': p.hp = p.maxHp; return 'Full HP';
    case 'toggle': world.debug[row.flag] = !world.debug[row.flag]; return `${row.label.replace(/ \(toggle\)/, '')}: ${world.debug[row.flag] ? 'on' : 'off'}`;
    case 'speed': { const i = (row.steps.indexOf(p.speedMult ?? 1) + 1) % row.steps.length; p.speedMult = row.steps[i]; return `Speed x${p.speedMult}`; }
    case 'route_jump': { const t = world.target; if (!t?.alive) return null; t.routeS = Math.min(t.route.total, t.routeS + t.route.total * row.fraction); const q = pointAt(world, t.routeS); t.x = q.x; t.y = q.y; t.offRoute = false; return `Target at ${Math.round(100 * t.routeS / t.route.total)} %`; }
    case 'charges': for (const s of p.loadout ?? []) s.charges += row.amount; return `+${row.amount} charge`;
  }
  return null;
}
