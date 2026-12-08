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
  roles.forEach((r, i) => {
    const e = spawn(world, r, village.A.x + 2 + i * T.spawn_spacing, village.A.y + (i % 2 ? 1.5 : -1.5),
      { name: i === 0 ? 'You' : `Bot ${i + 1}`, bot: i > 0, look: Math.floor(world.rand() * T.civilian_looks) });
    if (r === 'ninja') assignLoadout(world, e);
    if (i === 0) world.player = e;
  });
  world.view = world.player;
  spawnCivilians(world);
  const t = spawnTarget(world, ninjas); t.name = 'the target';
  return world;
}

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
