// Seeded village generator. Pure (no DOM): same seed + same data => identical output.
// World units are tiles (1 tile = 1 body width). Cell (c,r) covers tiles [c*S,(c+1)*S) x [r*S,(r+1)*S).

function hash(str) { let h = 1779033703 ^ str.length; for (const ch of String(str)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; }
export function rng(seed) { let a = hash(seed); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function pick(rand, rows) {
  let total = rows.reduce((s, r) => s + (r.weight ?? 1), 0), x = rand() * total;
  for (const r of rows) if ((x -= r.weight ?? 1) < 0) return r;
  return rows[rows.length - 1];
}

// The kind of map (a row in data/biomes.json), by weight from the seed's own stream, so village maps keep their layout. A seed that starts with a biome id and a colon ("city:abc") asks for that one.
export function pickBiome(seed, data) {
  const s = String(seed), rows = data.biomes ?? {}, named = s.includes(':') && Object.hasOwn(rows, s.split(':')[0]) ? rows[s.split(':')[0]] : null;
  return named ?? (Object.keys(rows).length ? pick(rng(s + ':biome'), Object.values(rows)) : null);
}

// How much of the full map (village_cols x village_rows, by floor area) a round gets: village_share_min at 2 players up to village_share_max at 8, evenly in between.
export const villageShare = (T, players) => T.village_share_min + (T.village_share_max - T.village_share_min) * Math.max(0, Math.min(1, (players - 2) / 6));

// players: null = the full map.
export function generateVillage(seed, data, players = null) {
  const biome = pickBiome(seed, data), T = { ...data.tunables, ...biome?.set }, S = T.chunk_size, want = players ? villageShare(T, players) : 1, cols = Math.round(T.village_cols * Math.sqrt(want)), rows = Math.round(T.village_rows * Math.sqrt(want));
  const rand = rng(seed), houseRand = rng(seed + ':houses'); // houses draw from their own stream so door counts never shift the layout
  const chunks = Object.values(data.chunks).filter(k => (k.biomes ?? ['village']).includes(biome?.id ?? 'village'));

  // 1. Road: monotone west->east staircase of cells. Seed picks the A and B rows.
  const path = [];
  let r = Math.floor(rand() * rows);
  const rowA = r;
  for (let c = 0; c < cols; c++) {
    path.push({ c, r });
    if (c < cols - 1 && rand() < T.road_step_chance) {
      const steps = 1 + Math.floor(rand() * T.road_step_max), dir = rand() < 0.5 ? -1 : 1;
      for (let i = 0; i < steps; i++) {
        const nr = r + dir;
        if (nr < 0 || nr >= rows) break;
        r = nr; path.push({ c, r });
      }
    }
  }
  const rowB = r;
  const onRoad = new Set(path.map(p => `${p.c},${p.r}`));
  const river = biome?.river_width > 0 ? makeRiver(rng(seed + ':river'), path, T, biome.river_width, cols, rows) : null;

  // 2. Fill every other cell: a building if it sits N/S of a road cell, else filler.
  const cells = [], buildings = [], waypoints = [], props = [], propRows = Object.values(data.props ?? {}).map(p => ({ ...p, ...biome?.props?.[p.id] })); // a biome may change how often a prop turns up
  const ring = (rows, key) => { const t = rows.reduce((a, p) => a + (p[key] ?? 0), 0); let x = rand() * t; for (const p of rows) if ((x -= p[key] ?? 0) < 0) return p; return rows[rows.length - 1]; };
  // #262 scatter: seeded props on open ground (not inside a building ring) and along the street edges (never on the road band, so the route stays clear).
  function scatterProps(row, ox, oy) {
    const rows = propRows.filter(p => p.scatter > 0); if (!rows.length) return;
    for (let i = 0; i < T.prop_per_cell; i++) { const p = ring(rows, 'scatter'), x = ox + 1 + rand() * (S - 2), y = oy + 1 + rand() * (S - 2);
      if (row.kind === 'building' && x > ox + row.walls[0] - 1.5 && x < ox + row.walls[0] + row.walls[2] + 1.5 && y > oy + row.walls[1] - 1.5 && y < oy + row.walls[1] + row.walls[3] + 1.5) continue;
      props.push({ type: p.id, x, y }); }
  }
  function streetProps(ox, oy, c, rr) {
    const rows = propRows.filter(p => p.street > 0); if (!rows.length) return;
    for (let i = 0; i < T.street_props_per_cell; i++) { const p = ring(rows, 'street'), side = rand() < 0.5 ? -1 : 1;
      const x = ox + 1 + rand() * (S - 2), vertical = onRoad.has(`${c},${rr - 1}`) || onRoad.has(`${c},${rr + 1}`);
      if (vertical && Math.abs(x - (ox + S / 2)) < T.road_width / 2 + 1.2) continue; // keep the road's vertical links clear so the route is never blocked
      props.push({ type: p.id, x, y: oy + S / 2 + side * (T.road_width / 2 + 0.6 + rand() * 0.8) }); }
  }
  const walls = new Map(); // `${c},${r}` -> outer wall x-end of the building in its cell (for the gap rule)
  for (let rr = 0; rr < rows; rr++) for (let c = 0; c < cols; c++) {
    const key = `${c},${rr}`, ox = c * S, oy = rr * S;
    let row;
    if (onRoad.has(key)) row = { id: 'road', kind: 'road' };
    else {
      const southOfRoad = onRoad.has(`${c},${rr - 1}`), northOfRoad = onRoad.has(`${c},${rr + 1}`);
      const side = northOfRoad ? 'n' : southOfRoad ? 's' : null;
      const inner = !side && biome?.inner_houses > 0 && rand() < biome.inner_houses; // dense biomes also build away from the road
      const fits = chunks.filter(k => side ? k.kind === 'building' && k.side === side : k.kind === (inner ? 'building' : 'filler'));
      const fill = chunks.filter(k => k.kind === 'filler');
      row = pick(rand, fits.length && rand() < (biome?.house_chance ?? 0.8) ? fits : fill);
      // #259: an alley (filler cell) replaces a house that sits too close to the one before it, or at random.
      if (river?.c === c && row.kind === 'building') row = pick(rand, fill); // no houses in the river
      if (row.kind === 'building') {
        const prev = walls.get(`${c - 1},${rr}`), gap = prev ? ox + row.walls[0] - prev : Infinity;
        if (rand() < T.alley_chance || gap < T.house_gap_min) row = pick(rand, fill);
      }
    }
    if (row.kind === 'building') walls.set(key, ox + row.walls[0] + row.walls[2]);
    cells.push({ c, r: rr, id: row.id, kind: row.kind });
    if (row.kind === 'building') {
      buildings.push({ chunk: row.id, ox, oy,
        walls: shift(row.walls, ox, oy), interior: shift(row.interior.rect, ox, oy),
        doors: pickDoors(houseRand, row).map(d => ({ ...d, x: d.x + ox, y: d.y + oy })),
        windows: (row.windows ?? []).map(w => ({ x: w.x + ox, y: w.y + oy })),
        ladders: row.ladders.map(l => ({ x: l.x + ox, y: l.y + oy })), roof: row.roof });
    }
    const backStreet = row.kind === 'building' && !onRoad.has(`${c},${rr - 1}`) && !onRoad.has(`${c},${rr + 1}`); // nobody loiters at houses off the road, so the crowd gathers on the streets and markets
    if (!backStreet) for (const w of row.waypoints ?? []) waypoints.push({ x: w.x + ox, y: w.y + oy });
    for (const p of row.props ?? []) props.push({ type: p.type, x: p.x + ox, y: p.y + oy });
    if (row.kind !== 'road') scatterProps(row, ox, oy);
    else streetProps(ox, oy, c, rr);
  }

  // Nothing stands in the water, and people make for the banks, not the stream.
  if (river) for (const list of [props, waypoints]) for (let i = list.length; i--;) if (Math.abs(list[i].x - riverX(river, list[i].y)) < river.w / 2 + 1.8) list.splice(i, 1);
  if (biome?.keep_paths) for (let i = props.length; i--;) { const d = data.props[props[i].type]; if (d.solid && waypoints.some(w => Math.hypot(w.x - props[i].x, w.y - props[i].y) < d.r + 0.7)) props.splice(i, 1); } // no tree grows where people walk to

  // 3. Route: tile-space polyline through road cell centres, A at the west edge, B at the east edge.
  const mid = S / 2;
  const route = path.map(p => ({ x: p.c * S + mid, y: p.r * S + mid }));
  route.unshift({ x: 0, y: rowA * S + mid });
  route.push({ x: cols * S, y: rowB * S + mid });
  const length = route.reduce((s, p, i) => i ? s + Math.hypot(p.x - route[i - 1].x, p.y - route[i - 1].y) : 0, 0);

  const propGrid = {}; // tile -> props overlapping it, so collision and sight checks stay O(1)
  for (const p of props) { const r = data.props?.[p.type]?.r ?? 0.5; p.r = r; p.solid = !!data.props?.[p.type]?.solid; p.cover = !!data.props?.[p.type]?.cover; if (data.props?.[p.type]?.hides) p.hides = true; if (data.props?.[p.type]?.noise) p.noise = data.props[p.type].noise; if (data.props?.[p.type]?.grapple) p.grapple = true;
    for (let tx = Math.floor(p.x - r); tx <= Math.floor(p.x + r); tx++) for (let ty = Math.floor(p.y - r); ty <= Math.floor(p.y + r); ty++) (propGrid[tx + ',' + ty] ??= []).push(p); }
  return { seed: String(seed), biome, civilians: T.civilian_count, players, share: cols * rows / (T.village_cols * T.village_rows), cols, rows, chunkSize: S, width: cols * S, height: rows * S,
           cells, buildings, waypoints, props, propGrid, river, route, A: route[0], B: route[route.length - 1], routeLength: length };
}

// #31 a river from the north edge to the south, down a column the road crosses straight, so the road always has a bridge. One more narrow footbridge is somewhere off the road.
function makeRiver(rand, path, T, w, cols, rows) {
  const S = T.chunk_size, count = c => path.filter(p => p.c === c).length, ok = path.filter(p => p.c > 1 && p.c < cols - 2 && count(p.c) === 1);
  if (!ok.length) return null;
  const at = ok[Math.floor(rand() * ok.length)], others = [...Array(rows).keys()].filter(r => r !== at.r), foot = others[Math.floor(rand() * others.length)];
  const river = { c: at.c, x: at.c * S + S / 2, w, bend: 1.5, phase: rand() * 6.28, bridges: [{ y: at.r * S + S / 2, h: T.road_width + T.bridge_side * 2 }] };
  if (foot !== undefined) river.bridges.push({ y: foot * S + S / 2, h: T.footbridge_width });
  return river;
}
export const riverX = (river, y) => river.x + Math.sin(y / 7 + river.phase) * river.bend; // the middle of the stream at height y
export const inRiver = (village, x, y) => { const r = village?.river; return !!r && Math.abs(x - riverX(r, y)) < r.w / 2 && !r.bridges.some(b => Math.abs(y - b.y) < b.h / 2); };
// The props whose circle covers (x, y).
export const propsAt = (village, x, y) => (village?.propGrid?.[Math.floor(x) + "," + Math.floor(y)] ?? []).filter(p => Math.hypot(x - p.x, y - p.y) < p.r);

// #93 entrances: a preset lists every possible door; `door_count` [min, max] says how many this house gets. The first (street) door is always kept.
function pickDoors(rand, row) {
  const [lo, hi] = row.door_count ?? [row.doors.length, row.doors.length], n = lo + Math.floor(rand() * (hi - lo + 1)), rest = row.doors.slice(1);
  while (rest.length > n - 1) rest.splice(Math.floor(rand() * rest.length), 1);
  return [row.doors[0], ...rest];
}

function shift(rect, ox, oy) { return [rect[0] + ox, rect[1] + oy, rect[2], rect[3]]; }
