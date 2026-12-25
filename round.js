// Round setup and win flow. Pure (no DOM).
import { generateVillage } from './village.js';
import { makeWorld, spawn, living } from './world.js';
import { spawnCivilians } from './civilians.js';
import { spawnTarget } from './target.js';
import { assignLoadout, randomKit } from './consumables.js';
import { setupEvents } from './events.js';

// Seats per side for n players (#221).
export function splitSeats(T, n) {
  const least = Math.min(T.min_per_team, Math.floor(n / 2)), ninjas = Math.max(least, Math.min(n - least, Math.round(n * T.ninja_per_samurai / (1 + T.ninja_per_samurai))));
  return { ninjas, samurai: n - ninjas };
}
// #20 deal sides to the humans of an online round: spread over both sides like the seats are, at least one each side from two humans up; bots take the rest.
// `turns` = { id: samurai rounds so far }: whoever has guarded least goes first, ties at random. Returns { id: role }.
export function dealSides(T, players, ids, turns = {}, rand = Math.random) {
  const { ninjas, samurai } = splitSeats(T, players), h = ids.length, low = Math.max(h - ninjas, h > 1 ? 1 : 0), high = Math.min(samurai, h > 1 ? h - 1 : h);
  let guards = Math.max(low, Math.min(high, Math.round(h * samurai / players))); if (h === 1) guards = rand() < samurai / players ? 1 : 0;
  const order = ids.map(id => ({ id, n: turns[id] ?? 0, r: rand() })).sort((a, b) => a.n - b.n || a.r - b.r);
  return Object.fromEntries(order.map((o, i) => [o.id, i < guards ? 'samurai' : 'ninja']));
}
// #20 a bot for someone who joins mid-round: a living one on the side with the smaller share of humans, the healthiest first. null = none left.
export function openSeat(world) {
  const side = r => { const all = world.entities.filter(e => e.role === r); return { bots: all.filter(e => e.bot && e.alive).sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp), share: all.filter(e => !e.bot).length / all.length }; };
  return [side('ninja'), side('samurai')].filter(s => s.bots.length).sort((a, b) => a.share - b.share)[0]?.bots[0] ?? null;
}

// cfg: { seed, role: 'ninja'|'samurai'|'random', players: 4..8 }. Everyone except the local player is a bot. Online (#18) `humans` = [{ id, name, role }] take the first seats, the host first.
// Kits: round 1 gives every ninja the fixed kit; from `round` 2 people bring their pick (`kit`, or `humans[].kit`) and bots a random one. A local player without `kit` counts as a bot (test runs).
export function setupRound(data, cfg) {
  const T = data.tunables, n = Math.max(T.min_players, Math.min(T.lobby_cap, cfg.players ?? 6));
  // #221: seats split by `ninja_per_samurai` (default 2 = two ninja per samurai), each side at least `min_per_team`; target HP scales with the ninja count (spawnTarget).
  const { ninjas, samurai } = splitSeats(T, n);
  const village = generateVillage(cfg.seed, data, n), world = makeWorld(data, village, cfg.seed);
  world.tiers = { ninja: cfg.bots ?? 'easy', samurai: cfg.bots ?? 'easy', ...cfg.tiers }; // #23 bot level per side (rows in data/bots.json); the menu sets both
  const roles = [...Array(ninjas).fill('ninja'), ...Array(samurai).fill('samurai')];
  if (cfg.humans) { for (const h of cfg.humans) roles.splice(roles.indexOf(h.role), 1); roles.unshift(...cfg.humans.map(h => h.role)); } // online: sides are already dealt (dealSides); bots get what is left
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
    const kit = !(cfg.round > 1) ? null : cfg.humans?.[i] ? cfg.humans[i].kit : (i === 0 && cfg.kit) || (r === 'ninja' ? randomKit(world) : null);
    if (r === 'ninja') assignLoadout(world, e, kit); // full charges every round: charges never carry over (#113). A match loop (#96) must call setupRound per round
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
