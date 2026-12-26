// Movement logic. Pure (no DOM): input in, state out, so it can be tested in Node.
// input: { x, y } direction in -1..1, run: bool, interact: bool (edge-triggered by caller; runs the best available context action)

export function makePlayer(unit, village) {
  return { unit, x: village.A.x + 2, y: village.A.y, dir: { x: 1, y: 0 }, runT: 0, sprinting: false,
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

// Sprint: a unit with `sprint_s` has that many seconds of it (p.wind). Run dry and it only walks until a quarter is back; it refills over `sprint_refill_s` while not running.
export const windLeft = p => p.unit.sprint_s ? Math.max(0, Math.min(1, (p.wind ?? p.unit.sprint_s) / p.unit.sprint_s)) : 1;
function breathe(p, wants, dt) {
  const u = p.unit; if (!u.sprint_s) return wants;
  p.wind ??= u.sprint_s; const run = wants && !p.winded;
  if (run) { p.wind -= dt; if (p.wind <= 0) { p.wind = 0; p.winded = true; } }
  else { p.wind = Math.min(u.sprint_s, p.wind + dt * u.sprint_s / u.sprint_refill_s); if (p.wind >= u.sprint_s / 4) p.winded = false; }
  return run;
}

// input.look = where the player points (kept as p.pointing; p.look is the colour of the clothes) (unit vector) or null. Units with `faces_look` turn to it at once. A ninja does not: a body that walks one way and faces another would give it away in the crowd, so its look only aims.
export function step(p, input, dt, village, T) {
  const len = Math.hypot(input.x, input.y);
  const u = p.unit; p.pointing = input.look ?? null;
  // A samurai sprints in a straight line: small changes of direction are ignored, a bigger one is a skid to a stop before they can set off the new way.
  const v0 = Math.hypot(p.vx ?? 0, p.vy ?? 0), sprint = !!u.sprint_speed && (p.runT ?? 0) >= T.samurai_sprint_delay_s && v0 > 0, fast = sprint && !!input.run;
  const ahead = len > 0 && v0 > 0 && (p.vx * input.x + p.vy * input.y) / (v0 * len) >= Math.cos(T.samurai_sprint_turn_deg * Math.PI / 180);
  if (ahead) p.skid = false; else if (sprint) p.skid = true; // letting go for a moment between two keys is no way round it
  if (p.skid && !v0) p.skid = false;
  const moving = len > 0 && !p.skid;
  const run = breathe(p, moving && !!input.run, dt);
  if (moving) {
    const dx = fast ? p.vx / v0 : input.x / len, dy = fast ? p.vy / v0 : input.y / len;
    p.dir = { x: dx, y: dy };
    p.runT = run ? (p.runT ?? 0) + dt : 0;
    p.sprinting = !!(run && (u.sprint_speed ? p.runT >= T.samurai_sprint_delay_s : u.sprint_s)); // samurai: after a short run-up, for as long as they keep running straight on
    p.speed = (run && u.sprint_speed && p.sprinting ? u.sprint_speed : run ? u.run_speed : u.walk_speed) * (p.speedMult ?? u.speed_mult ?? 1) * (p.slowMult ?? 1); // speedMult: debug command (#118)
    const nx = p.x + dx * p.speed * dt, ny = p.y + dy * p.speed * dt;
    const free = (x, y) => p.onRoof || !solidAt(x, y, village, T);
    if (free(nx, ny)) { p.x = nx; p.y = ny; }
    else if (free(nx, p.y)) p.x = nx;      // slide along walls
    else if (free(p.x, ny)) p.y = ny;
    p.vx = dx * p.speed; p.vy = dy * p.speed; // last real velocity, for the slide below
  } else {
    p.runT = 0; p.sprinting = false; p.speed = 0;
    // #197: stopping (no input, rooted for a swing, channelling) is a sharp slide, not a freeze: the last velocity bleeds off at `slide_decel` tiles/s². Speed stays 0 so a slide makes no footstep noise.
    const s = Math.hypot(p.vx ?? 0, p.vy ?? 0);
    if (p.skid) p.speed = s; // a skid is heard, and nobody blocks during one
    if (s > 0) {
      const k = Math.max(0, s - T.slide_decel * dt) / s; p.vx *= k; p.vy *= k;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, free = (x, y) => p.onRoof || !solidAt(x, y, village, T);
      if (free(nx, ny)) { p.x = nx; p.y = ny; } else if (free(nx, p.y)) p.x = nx; else if (free(p.x, ny)) p.y = ny; else { p.vx = 0; p.vy = 0; }
    }
  }
  if (p.pointing && u.faces_look) p.dir = { ...p.pointing };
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
