// Round setup and win flow. Pure (no DOM).
import { generateVillage } from './village.js';
import { makeWorld, spawn, living } from './world.js';
import { spawnCivilians } from './civilians.js';
import { spawnTarget } from './target.js';
import { assignLoadout } from './consumables.js';
import { setupEvents } from './events.js';

// cfg: { seed, role: 'ninja'|'samurai'|'random', players: 4..8 }. Everyone except the local player is a bot. Online (#18) `humans` = [{ id, name }] take the first seats, the host first.
export function setupRound(data, cfg) {
  const T = data.tunables, n = Math.max(T.min_players, Math.min(T.lobby_cap, cfg.players ?? 6));
  // #221: seats split by `ninja_per_samurai` (default 2 = two ninja per samurai), each side at least `min_per_team`; target HP scales with the ninja count (spawnTarget).
  const ninjas = Math.max(T.min_per_team, Math.min(n - T.min_per_team, Math.round(n * T.ninja_per_samurai / (1 + T.ninja_per_samurai)))), samurai = n - ninjas;
  const village = generateVillage(cfg.seed, data), world = makeWorld(data, village, cfg.seed);
  world.tiers = { ninja: cfg.bots ?? 'easy', samurai: cfg.bots ?? 'easy', ...cfg.tiers }; // #23 bot level per side (rows in data/bots.json); the menu sets both
  const roles = [...Array(ninjas).fill('ninja'), ...Array(samurai).fill('samurai')];
  if (cfg.humans) for (let i = roles.length - 1; i > 0; i--) { const j = Math.floor(world.rand() * (i + 1)); [roles[i], roles[j]] = [roles[j], roles[i]]; } // online: seats are dealt out at random
  const mine = cfg.humans ? roles[0] : cfg.role === 'ninja' || cfg.role === 'samurai' ? cfg.role : roles[Math.floor(world.rand() * roles.length)];
  roles.splice(roles.indexOf(mine), 1); roles.unshift(mine);
  // Target starts at A. Samurai spawn near it, ninja far along the route (fractions of route length, tunables; #108).
  const along = f => { let s = f * routeLength(village), r = village.route; for (let k = 1; k < r.length; k++) { const l = Math.hypot(r[k].x - r[k - 1].x, r[k].y - r[k - 1].y); if (s <= l) return { x: r[k - 1].x + (r[k].x - r[k - 1].x) * s / l, y: r[k - 1].y + (r[k].y - r[k - 1].y) * s / l }; s -= l; } return r[r.length - 1]; };
  const range = { ninja: T.ninja_spawn_range, samurai: T.samurai_spawn_range }, k = { ninja: 0, samurai: 0 };
  const count = r => roles.filter(x => x === r).length;
  roles.forEach((r, i) => {
    const [f0, f1] = range[r], p = along(f0 + (f1 - f0) * (k[r]++ + world.rand()) / count(r));
    const at = { x: p.x, y: p.y + (i % 2 ? 1 : -1) * T.spawn_spacing };
    const e = spawn(world, r, at.x, at.y,
      { name: cfg.humans?.[i]?.name ?? (i === 0 ? 'You' : `Bot ${i + 1}`), bot: i >= (cfg.humans?.length ?? 1), peer: cfg.humans?.[i]?.id ?? null, look: Math.floor(world.rand() * T.civilian_looks) });
    if (r === 'ninja') assignLoadout(world, e); // full kit every round: charges never carry over (#113). A match loop (#96) must call setupRound per round
    if (i === 0) world.player = e;
  });
  world.view = world.player;
  spawnCivilians(world);
  const t = spawnTarget(world, ninjas); t.name = 'the target';
  setupEvents(world); // #271 blockade, #272 target stops, #260 dogs
  if (cfg.role === 'watch') { world.watch = true; world.player.bot = true; world.player.name = 'Bot 1'; world.view = world.player; } // #119: every slot is a bot; the caller runs initBot on bots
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

// Spectate: while a player is dead, follow a living teammate (else anyone); `next` cycles. Returns who `p` watches now.
export function nextView(world, p, view, next = false) {
  if (p.alive) return p;
  const pool = living(world, e => e.role === p.role).concat(living(world, e => (e.role === 'ninja' || e.role === 'samurai') && e.role !== p.role)), i = pool.indexOf(view);
  return !pool.length ? view : i < 0 ? pool[0] : next ? pool[(i + 1) % pool.length] : view;
}
export function updateView(world, next = false) {
  if (world.watch) { // #119 bot-vs-bot: Tab / tap cycles through every living ninja and samurai; the view moves on when its unit dies
    const pool = living(world, e => e.role === 'ninja' || e.role === 'samurai'), i = pool.indexOf(world.view);
    if (pool.length) world.view = i < 0 ? pool[0] : next ? pool[(i + 1) % pool.length] : world.view; return;
  }
  world.view = nextView(world, world.player, world.view, next);
}
