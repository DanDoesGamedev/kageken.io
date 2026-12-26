// Vision: cone + range + line of sight. Pure (no DOM).
// Fog rule: outside your cone you see the map only, never units. Outsiders can't see into a building unless a door is open.
// Windows (#93) are one way: a viewer inside a house sees out through that house's windows; nobody outside sees in.

import { propsAt } from './village.js';

const inRect = (x, y, r) => x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3];

// Doors open while anyone stands near them (auto doors); call once per frame.
export function updateDoors(world) {
  const R = world.T.door_open_radius;
  for (const b of world.village.buildings) for (const d of b.doors) {
    d.open = world.entities.some(e => e.alive && Math.hypot(e.x - d.x, e.y - (d.y + 0.5)) < R);
  }
}

// True if the tile at (x,y) is a wall that blocks sight (the wall ring, except open door gaps). `from` = the building the viewer stands in, if any: its windows are clear from the inside.
export function blocksSight(x, y, village, T, from = null) {
  for (const p of village.propGrid?.[Math.floor(x) + ',' + Math.floor(y)] ?? []) if (p.cover && Math.hypot(x - p.x, y - p.y) < p.r) return true; // #262 cover props
  for (const b of village.buildings) {
    if (!inRect(x, y, b.walls) || inRect(x, y, b.interior)) continue;
    for (const d of b.doors) if (d.open && Math.abs(x - d.x) < T.door_width / 2 + 0.5 && y >= d.y && y < d.y + 1) return false;
    if (b === from && b.windows?.some(w => inRect(x, y, [w.x, w.y, 1, 1]))) return false;
    return true;
  }
  return false;
}

export function lineClear(village, T, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.hypot(dx, dy) / T.los_step), from = insideBuilding(village, x0, y0);
  for (let i = 1; i < n; i++) if (blocksSight(x0 + dx * i / n, y0 + dy * i / n, village, T, from)) return false;
  return true;
}

// Distance a ray from (x,y) along angle `a` travels before a sight-blocking wall, capped at `len` (the facing cone stops at barriers).
export function rayReach(village, T, x, y, a, len) {
  const c = Math.cos(a), s = Math.sin(a), n = Math.ceil(len / T.los_step), from = insideBuilding(village, x, y);
  for (let i = 1; i <= n; i++) { const d = Math.min(len, i * len / n); if (blocksSight(x + c * d, y + s * d, village, T, from)) return Math.max(0, d - len / n); }
  return len;
}

export function insideBuilding(village, x, y) {
  return village.buildings.find(b => inRect(x, y, b.interior)) ?? null;
}

export function inCone(viewer, x, y) {
  const u = viewer.unit, dx = x - viewer.x, dy = y - viewer.y, d = Math.hypot(dx, dy);
  if (d > u.view_range) return false;
  if (d < 0.001) return true;
  return (dx * viewer.dir.x + dy * viewer.dir.y) / d >= Math.cos((u.view_deg / 2) * Math.PI / 180);
}

// ---- Smoke. It is a wall to samurai: they see neither into, out of nor through it. Ninja see through it.
export const inCloud = (world, e) => world.clouds.some(c => c.until > world.time && Math.hypot(c.x - e.x, c.y - e.y) <= c.r);
// How visible smoke leaves someone to samurai, 0..1: nothing inside and for smoke_hide_s after leaving, then a fade over smoke_fade_s. Villagers too, so it never tells who is a ninja.
export function smokeAlpha(world, e) {
  if (e.role !== 'ninja' && e.role !== 'civilian') return 1;
  if (inCloud(world, e)) return 0; if (e.smokedAt === undefined) return 1;
  return Math.max(0, Math.min(1, (world.time - e.smokedAt - world.T.smoke_hide_s) / world.T.smoke_fade_s));
}
export const smokeHides = (world, viewer, e) => viewer.role === 'samurai' && smokeAlpha(world, e) === 0;
// Distance a samurai's look along angle `a` gets before smoke stops it, up to `len`.
export function smokeReach(world, viewer, a, len) {
  if (viewer.role !== 'samurai') return len;
  const c = Math.cos(a), s = Math.sin(a);
  for (const k of world.clouds) { if (k.until <= world.time) continue;
    const x = k.x - viewer.x, y = k.y - viewer.y, along = x * c + y * s, off2 = x * x + y * y - along * along, h2 = k.r * k.r - off2;
    if (x * x + y * y <= k.r * k.r) len = Math.min(len, world.T.smoke_near); else if (h2 > 0 && along > 0) len = Math.min(len, Math.max(world.T.smoke_near, along - Math.sqrt(h2))); }
  return len;
}

// #31 a bush hides whoever stands in it (anyone at all, so it never tells who is a ninja) from people further off than bush_see_dist. Showing a sword gives you away.
export const bushHides = (world, viewer, e) => !e.onRoof && Math.hypot(e.x - viewer.x, e.y - viewer.y) > world.T.bush_see_dist && !(e.role === 'ninja' && world.time - (e.armedAt ?? -99) < world.T.ninja_sword_show_s) && propsAt(world.village, e.x, e.y).some(p => p.hides);

// Can `viewer` see entity `e`? Viewers on a roof look over walls.
export function canSee(world, viewer, e) {
  if (viewer === e) return true;
  if (!viewer.unit.view_range || !inCone(viewer, e.x, e.y)) return false;
  if (e.onRoof && !viewer.onRoof && Math.hypot(e.x - viewer.x, e.y - viewer.y) > world.T.roof_see_dist) return false; // #257 street level cannot see up onto a roof from afar
  if (viewer.role === 'samurai' && world.clouds.length) { const dx = e.x - viewer.x, dy = e.y - viewer.y, d = Math.hypot(dx, dy); if (smokeHides(world, viewer, e) || smokeReach(world, viewer, Math.atan2(dy, dx), d) < d) return false; }
  else if (smokeHides(world, viewer, e)) return false;
  if (bushHides(world, viewer, e)) return false;
  if (viewer.onRoof) return true;
  return lineClear(world.village, world.T, viewer.x, viewer.y, e.x, e.y);
}
