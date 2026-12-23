// Movement logic. Pure (no DOM): input in, state out, so it can be tested in Node.
// input: { x, y } direction in -1..1, run: bool, interact: bool (edge-triggered by caller; runs the best available context action)

export function makePlayer(unit, village) {
  return { unit, x: village.A.x + 2, y: village.A.y, dir: { x: 1, y: 0 }, straightT: 0, sprinting: false,
           onRoof: false, speed: 0, events: [] };
}

// Ground collision: building wall rings are solid except door gaps. Roof walking ignores walls.
export function solidAt(x, y, village, T) {
  for (const p of village.propGrid?.[Math.floor(x) + ',' + Math.floor(y)] ?? []) if (p.solid && Math.hypot(x - p.x, y - p.y) < p.r) return true; // #262 crates, barrels, stalls
  for (const b of village.buildings) {
    const [wx, wy, ww, wh] = b.walls;
    if (x < wx || y < wy || x >= wx + ww || y >= wy + wh) continue;
    const [ix, iy, iw, ih] = b.interior;
    if (x >= ix && y >= iy && x < ix + iw && y < iy + ih) return false;
    for (const d of b.doors) if (Math.abs(x - d.x) < T.door_width / 2 + 0.5 && y >= d.y && y < d.y + 1) return false;
    return true;
  }
  return false;
}

// #171 dodge roll position: ease in-out (slow, fast, slow) over roll.dur; stops at walls. Input is ignored while rolling.
export const rollEase = u => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
function stepRoll(p, dt, village, T) {
  p.vx = 0; p.vy = 0;
  const r = p.roll, prev = rollEase(r.t / r.dur); r.t += dt; const k = rollEase(r.t / r.dur), d = (k - prev) * r.dist;
  const nx = p.x + r.dx * d, ny = p.y + r.dy * d;
  if (p.onRoof || !solidAt(nx, ny, village, T)) { p.x = Math.max(0, Math.min(village.width, nx)); p.y = Math.max(0, Math.min(village.height, ny)); } else r.t = r.dur; // hit a wall: roll ends
  p.speed = dt > 0 ? Math.abs(d) / dt : 0; p.sprinting = false; p.straightT = 0;
  if (r.t >= r.dur) { p.roll = null; p.speed = 0; }
}

export function step(p, input, dt, village, T) {
  if (p.roll) { stepRoll(p, dt, village, T); return; }
  const len = Math.hypot(input.x, input.y);
  const moving = len > 0;
  const u = p.unit;
  if (moving) {
    const dx = input.x / len, dy = input.y / len;
    // Samurai sprint: straight lines only. The heading is compared with where the straight run started (#175), so a slow curve ends it too.
    const h = p.straightDir ?? p.dir, turned = Math.acos(Math.max(-1, Math.min(1, dx * h.x + dy * h.y))) * 180 / Math.PI > T.samurai_sprint_turn_deg;
    if (turned || !p.straightDir) p.straightDir = { x: dx, y: dy };
    p.straightT = turned ? 0 : p.straightT + dt;
    p.dir = { x: dx, y: dy };
    p.sprinting = !!(input.run && u.sprint_speed && p.straightT >= T.samurai_sprint_delay_s);
    p.speed = (p.sprinting ? u.sprint_speed : input.run ? u.run_speed : u.walk_speed) * (p.speedMult ?? u.speed_mult ?? 1) * (p.slowMult ?? 1); // speedMult: debug command (#118)
    const nx = p.x + dx * p.speed * dt, ny = p.y + dy * p.speed * dt;
    const free = (x, y) => p.onRoof || !solidAt(x, y, village, T);
    if (free(nx, ny)) { p.x = nx; p.y = ny; }
    else if (free(nx, p.y)) p.x = nx;      // slide along walls
    else if (free(p.x, ny)) p.y = ny;
    p.vx = dx * p.speed; p.vy = dy * p.speed; // last real velocity, for the slide below
  } else {
    p.straightT = 0; p.straightDir = null; p.sprinting = false; p.speed = 0;
    // #197: stopping (no input, rooted for a swing, channelling) is a sharp slide, not a freeze: the last velocity bleeds off at `slide_decel` tiles/s². Speed stays 0 so a slide makes no footstep noise.
    const s = Math.hypot(p.vx ?? 0, p.vy ?? 0);
    if (s > 0) {
      const k = Math.max(0, s - T.slide_decel * dt) / s; p.vx *= k; p.vy *= k;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, free = (x, y) => p.onRoof || !solidAt(x, y, village, T);
      if (free(nx, ny)) { p.x = nx; p.y = ny; } else if (free(nx, p.y)) p.x = nx; else if (free(p.x, ny)) p.y = ny; else { p.vx = 0; p.vy = 0; }
    }
  }
  p.x = Math.max(0, Math.min(village.width, p.x)); p.y = Math.max(0, Math.min(village.height, p.y));

  if (input.interact) {
    const act = availableInteract(p, village, T);
    if (act === 'climb') for (const b of village.buildings) for (const l of b.ladders) {
      if (Math.hypot(p.x - l.x, p.y - l.y) <= T.ladder_reach) { p.onRoof = true; p.x = b.walls[0] + b.walls[2] / 2; p.y = b.walls[1] + b.walls[3] / 2; }
    }
    else if (act === 'drop') {
      p.onRoof = false;
      p.events.push({ type: 'noise', source: 'landing', x: p.x, y: p.y }); // consumed by the noise system (#7)
      // Land outside the wall ring if we dropped onto solid ground.
      if (solidAt(p.x, p.y, village, T)) p.y += 4;
    }
  }
  return p;
}

// Context actions the unit can do right now. Highest-priority one (order in tunables `interact_priority`) is what the interact key does.
const CAN = { climb: (p, v, T) => !p.onRoof && v.buildings.some(b => b.ladders.some(l => Math.hypot(p.x - l.x, p.y - l.y) <= T.ladder_reach)), drop: p => p.onRoof };
export const availableInteract = (p, village, T) => T.interact_priority.find(id => CAN[id]?.(p, village, T)) ?? null;
