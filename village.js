// Seeded village generator. Pure (no DOM): same seed + same data => identical output.
// World units are tiles (1 tile = 1 body width). Cell (c,r) covers tiles [c*S,(c+1)*S) x [r*S,(r+1)*S).

function hash(str) { let h = 1779033703 ^ str.length; for (const ch of String(str)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; }
export function rng(seed) { let a = hash(seed); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function pick(rand, rows) {
  let total = rows.reduce((s, r) => s + (r.weight ?? 1), 0), x = rand() * total;
  for (const r of rows) if ((x -= r.weight ?? 1) < 0) return r;
  return rows[rows.length - 1];
}

export function generateVillage(seed, data) {
  const T = data.tunables, S = T.chunk_size, cols = T.village_cols, rows = T.village_rows;
  const rand = rng(seed);
  const chunks = Object.values(data.chunks);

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

  // 2. Fill every other cell: a building if it sits N/S of a road cell, else filler.
  const cells = [], buildings = [], waypoints = [];
  const walls = new Map(); // `${c},${r}` -> [x0, x1] of the building's outer wall inside its cell (for the gap rule)
  for (let rr = 0; rr < rows; rr++) for (let c = 0; c < cols; c++) {
    const key = `${c},${rr}`, ox = c * S, oy = rr * S;
    let row;
    if (onRoad.has(key)) row = { id: 'road', kind: 'road' };
    else {
      const southOfRoad = onRoad.has(`${c},${rr - 1}`), northOfRoad = onRoad.has(`${c},${rr + 1}`);
      const side = northOfRoad ? 'n' : southOfRoad ? 's' : null;
      const fits = chunks.filter(k => side ? k.kind === 'building' && k.side === side : k.kind === 'filler');
      const fill = chunks.filter(k => k.kind === 'filler');
      row = pick(rand, fits.length && rand() < 0.8 ? fits : fill);
      // #259: an alley (filler cell) replaces a house that sits too close to the one before it, or at random.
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
        doors: row.doors.map(d => ({ ...d, x: d.x + ox, y: d.y + oy })),
        ladders: row.ladders.map(l => ({ x: l.x + ox, y: l.y + oy })), roof: row.roof });
    }
    for (const w of row.waypoints ?? []) waypoints.push({ x: w.x + ox, y: w.y + oy });
  }

  // 3. Route: tile-space polyline through road cell centres, A at the west edge, B at the east edge.
  const mid = S / 2;
  const route = path.map(p => ({ x: p.c * S + mid, y: p.r * S + mid }));
  route.unshift({ x: 0, y: rowA * S + mid });
  route.push({ x: cols * S, y: rowB * S + mid });
  const length = route.reduce((s, p, i) => i ? s + Math.hypot(p.x - route[i - 1].x, p.y - route[i - 1].y) : 0, 0);

  return { seed: String(seed), cols, rows, chunkSize: S, width: cols * S, height: rows * S,
           cells, buildings, waypoints, route, A: route[0], B: route[route.length - 1], routeLength: length };
}

function shift(rect, ox, oy) { return [rect[0] + ox, rect[1] + oy, rect[2], rect[3]]; }
