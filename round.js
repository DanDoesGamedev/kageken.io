// Round setup and win flow. Pure (no DOM).
import { generateVillage } from './village.js';
import { makeWorld, spawn, living } from './world.js';
import { spawnCivilians } from './civilians.js';
import { spawnTarget } from './target.js';
import { assignLoadout } from './consumables.js';

// cfg: { seed, role: 'ninja'|'samurai'|'random', players: 4..8 }. Everyone except the local player is a bot.
export function setupRound(data, cfg) {
  const T = data.tunables, n = Math.max(T.min_players, Math.min(T.lobby_cap, cfg.players ?? 6));
  const [ninjas, samurai] = T.team_split[n];
  const village = generateVillage(cfg.seed, data), world = makeWorld(data, village, cfg.seed);
  const roles = [...Array(ninjas).fill('ninja'), ...Array(samurai).fill('samurai')];
  const mine = cfg.role === 'ninja' || cfg.role === 'samurai' ? cfg.role : roles[Math.floor(world.rand() * roles.length)];
  roles.splice(roles.indexOf(mine), 1); roles.unshift(mine);
  // Samurai start with the target at A; ninja start spread along the route ahead, blending into the crowd.
  const ninjaAt = f => { let s = f * routeLength(village), r = village.route; for (let k = 1; k < r.length; k++) { const l = Math.hypot(r[k].x - r[k - 1].x, r[k].y - r[k - 1].y); if (s <= l) return { x: r[k - 1].x + (r[k].x - r[k - 1].x) * s / l, y: r[k - 1].y + (r[k].y - r[k - 1].y) * s / l }; s -= l; } return r[r.length - 1]; };
  let ni = 0; const [f0, f1] = T.ninja_spawn_range, nn = roles.filter(x => x === 'ninja').length;
  roles.forEach((r, i) => {
    const at = r === 'ninja' ? ninjaAt(f0 + (f1 - f0) * (ni++ + world.rand() * 0.5) / nn) : { x: village.A.x + 2 + i * T.spawn_spacing, y: village.A.y + (i % 2 ? 1.5 : -1.5) };
    const e = spawn(world, r, at.x, at.y,
      { name: i === 0 ? 'You' : `Bot ${i + 1}`, bot: i > 0, look: Math.floor(world.rand() * T.civilian_looks) });
    if (r === 'ninja') assignLoadout(world, e);
    if (i === 0) world.player = e;
  });
  world.view = world.player;
  spawnCivilians(world);
  const t = spawnTarget(world, ninjas); t.name = 'the target';
  return world;
}

const routeLength = v => v.routeLength;

export function checkWin(world) {
  if (world.winner) return world.winner;
  const t = world.target, alive = r => living(world, e => e.role === r).length;
  let w = null, why = '';
  if (!t.alive) { w = 'ninja'; why = 'The target was killed'; }
  else if (!alive('samurai')) { w = 'ninja'; why = 'Every samurai is dead'; }
  else if (t.arrived) { w = 'samurai'; why = 'The target reached B'; }
  else if (!alive('ninja')) { w = 'samurai'; why = 'Every ninja is dead'; }
  if (w) world.winner = { team: w, why };
  return world.winner;
}

// Spectate: while the local player is dead, follow a living teammate (else anyone); `next` cycles.
export function updateView(world, next = false) {
  const p = world.player;
  if (p.alive) { world.view = p; return; }
  const pool = living(world, e => e.role === p.role).concat(living(world, e => e.role === 'ninja' || e.role === 'samurai'));
  if (!pool.length) return;
  const i = pool.indexOf(world.view);
  world.view = i < 0 ? pool[0] : next ? pool[(i + 1) % pool.length] : world.view;
}
