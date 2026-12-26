import { inCloud, smokeAlpha, smokeHides, smokeReach, canSee, insideBuilding, rayReach } from './vision.js';
import { noiseMarked } from './noise.js';
import { windLeft } from './player.js';
import { bodyR } from './world.js';
import { revealedTo, knows } from './combat.js';
import { riverX } from './village.js';
// Drawing. Reads world state; never changes it.
export function draw(ctx, canvas, world, cam, input) {
  const T = world.T, v = world.village, p = world.view, d = devicePixelRatio;
  ctx.fillStyle = T.background; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const s = cam.s = Math.min(canvas.width, canvas.height) / T.view_tiles * (cam.zoom ?? 1);
  ctx.save();
  ctx.translate(canvas.width / 2 - cam.x * s, canvas.height / 2 - cam.y * s); ctx.scale(s, s);
  drawMap(ctx, world);
  const inside = insideBuilding(v, p.x, p.y);
  // Units: only what the viewer's cone and line of sight reveal. Samurai always know the target (#68); ninja must find it (#69).
  const { shown, dying } = shownTo(world, p);
  for (const e of dying) drawDeath(ctx, world, e);
  for (const e of shown) if (!e.onRoof) drawFacingCone(ctx, world, e);
  if (p.role === 'ninja') drawTraps(ctx, world);
  for (const e of shown) drawWindup(ctx, world, e);
  for (const e of shown) if (!e.onRoof) drawBody(ctx, world, e, p);
  for (const k of world.projectiles) { ctx.strokeStyle = T.ink; ctx.lineWidth = 0.2; ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(k.x - k.dx, k.y - k.dy); ctx.stroke(); }
  for (const b of v.buildings) { // roofs hide interiors unless the viewer is inside or a door is open
    if (b === inside || b.doors.some(dr => dr.open)) continue;
    ctx.fillStyle = v.biome?.roof ?? '#7d6f5a'; ctx.fillRect(...b.walls);
    ctx.strokeStyle = T.ink; ctx.lineWidth = 0.25; ctx.strokeRect(b.walls[0], b.walls[1], b.walls[2], b.walls[3]);
    drawWindows(ctx, T, b);
  }
  for (const e of shown) if (e.onRoof) drawFacingCone(ctx, world, e);
  for (const e of shown) if (e.onRoof) drawBody(ctx, world, e, p);
  if (p.role === 'samurai') for (const e of shown) if ((e.sus?.[p.id] ?? 0) > 0.08) drawSuspicion(ctx, world, e, e.sus[p.id]);
  for (const e of shown) if (e.chatUntil > world.time) drawChat(ctx, world, e);
  for (const e of world.entities) if (e.alive && e.role === 'dog' && e.barkAt !== undefined) drawBark(ctx, world, e, p);
  for (const e of shown) if (e.role === 'civilian' && (e.ai?.state === 'scared' || e.ai?.state === 'flee')) drawPanic(ctx, world, e);
  if (world.debug?.ai && !world.online) for (const e of shown) if (e.bot && e.role === 'samurai' && e.aiState) drawAiState(ctx, world, e); // #91 debug overlay
  for (const c of world.clouds) { ctx.fillStyle = 'rgba(120,120,120,0.55)'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 7); ctx.fill(); }
  drawBlood(ctx, world, p);
  drawFog(ctx, world, p);
  for (const e of [...shown, ...dying]) drawHit(ctx, world, e);
  drawRoute(ctx, world, p);
  const marks = world.entities.filter(e => e.alive && e !== p).map(e => [e, markKind(world, p, e)]).filter(m => m[1]);
  for (const e of world.entities) if (e.alive && world.time - (e.yellAt ?? -99) < T.yell_anim_s && (e === p || canSee(world, p, e))) drawYell(ctx, world, e);
  if (p.role === 'samurai' && world.target?.alive) drawOrder(ctx, world, p);
  for (const f of world.fx) if (world.time - f.at < f.s && (canSee(world, p, f) || Math.hypot(f.x - p.x, f.y - p.y) < 1)) drawFx(ctx, world, f);
  if (p === world.player && p.alive) drawCooldowns(ctx, world, p);
  for (const e of shown) if (isTeammate(p, e)) drawNameplate(ctx, world, e);
  for (const e of probesFor(p, shown)) drawProbe(ctx, world, e);
  if (p === world.player) drawAim(ctx, world, p);
  for (const [e, k] of marks) drawRing(ctx, world, e, k);
  for (const [e, k] of marks) if (k === 'mark') drawMarkTimer(ctx, world, e);
  if (p.markedUntil > world.time && p.role === 'ninja') drawMarkTimer(ctx, world, p); // #59: a ninja sees its own mark
  ctx.restore();
  drawEdgeIndicators(ctx, canvas, world, cam, [...marks, ...trackArrows(world, p)]);
  drawStick(ctx, canvas, world, input);
}
// The touch stick and the status line (screen space).
export function drawStick(ctx, canvas, world, input, halo = 0) { // halo: paper outline in px, for text over the 3D scene
  const T = world.T, p = world.view, v = world.village, d = devicePixelRatio;
  if (input.touch && p === world.player && p.alive) {
    const R = T.touch_run_px, at = input.rests(), run = input.joy && Math.hypot(input.joy.px - input.joy.ox, input.joy.py - input.joy.oy) > R, wind = windLeft(p);
    stick(ctx, T, input.joy, at.move, run, p.winded ? 'OUT OF BREATH' : p.sprinting ? 'SPRINT' : run ? 'RUN' : 'MOVE', run ? wind : 0);
    stick(ctx, T, input.eye, at.look, false, input.eye ? (p.unit.faces_look ? 'LOOK' : 'AIM') : `${p.unit.faces_look ? 'LOOK' : 'AIM'} · SWIPE: STRIKE`, 0);
  }
  // #167 status line sits bottom-left just above the route bar (and so above the ability bar); the interact button owns the bottom-right.
  ctx.fillStyle = T.ink; ctx.font = `${12 * d}px system-ui`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const st = p.sprinting ? 'sprint' : p.speed ? (p.speed > p.unit.walk_speed ? 'run' : 'walk') : 'idle';
  const top = Math.min(...['route', 'bar'].map(id => globalThis.document?.getElementById(id)?.getBoundingClientRect()).filter(r => r?.height && r.top > canvas.height / d / 2 && r.left < canvas.width / d / 2).map(r => r.top), Infinity);
  const y = (Number.isFinite(top) ? top - T.status_gap_px : canvas.height / d - 12) * d;
  ctx.font = `bold ${12 * d}px system-ui`; const say = (t, x, y) => { if (halo) { ctx.strokeStyle = T.background; ctx.lineWidth = halo * d; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); } ctx.fillText(t, x, y); };
  if (!input.touch || !world.player.alive) say(`${world.player.alive ? '' : 'SPECTATING · '}${p.role.toUpperCase()} · ${st.toUpperCase()}`, 12 * d, y - 14 * d);
  ctx.globalAlpha = halo ? 0.8 : 0.55; ctx.font = `${11 * d}px system-ui`; say(`${v.biome ? v.biome.name + ' · ' : ''}seed ${v.seed}`, 12 * d, y); ctx.globalAlpha = 1;
  const za = (performance.now() - (input.zoomAt ?? -Infinity)) / 1000; // the zoom level, for a moment after it changes
  if (za < T.zoom_show_s) { ctx.globalAlpha = Math.min(1, (T.zoom_show_s - za) * 4); ctx.font = `bold ${14 * d}px system-ui`; ctx.textAlign = 'center'; halo ||= 3; const z = input.zoom; say(`Zoom ${Math.round(z * 100)}%${z <= T.zoom_min ? ' (furthest)' : z >= T.zoom_max ? ' (closest)' : ''}`, canvas.width / 2, canvas.height * 0.2); ctx.textAlign = 'left'; ctx.globalAlpha = 1; }
}

// One touch stick. Held: a ring where the finger landed. At rest: a faint one where the thumb would go. `fill` = how much of the ring is drawn bold (breath left while running).
function stick(ctx, T, j, rest, hot, label, fill) {
  const d = devicePixelRatio, R = T.touch_run_px * d, x = (j?.ox ?? rest.x) * d, y = (j?.oy ?? rest.y) * d, ink = hot ? T.accent : T.ink; ctx.save(); ctx.lineJoin = 'round';
  ctx.globalAlpha = hot ? 0.16 : 0.12; ctx.fillStyle = hot ? T.accent : T.background; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
  ctx.globalAlpha = j ? 0.8 : 0.45; for (const [c, w] of [[T.background, 5], [ink, 2]]) { ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.stroke(); }
  if (fill) { ctx.lineWidth = 6 * d; ctx.beginPath(); ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + fill * Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = j ? 0.9 : 0.5; ctx.fillStyle = j ? T.accent : T.ink; ctx.beginPath(); ctx.arc((j?.px ?? rest.x) * d, (j?.py ?? rest.y) * d, (j ? 18 : 14) * d, 0, 7); ctx.fill();
  ctx.globalAlpha = j ? 1 : 0.75; ctx.font = `bold ${11 * d}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; const w = ctx.measureText(label).width / 2 + 6 * d, tx = Math.max(w, Math.min(ctx.canvas.width - w, x)), ty = y - R - 9 * d;
  ctx.strokeStyle = T.background; ctx.lineWidth = 3 * d; ctx.strokeText(label, tx, ty); ctx.fillStyle = ink; ctx.fillText(label, tx, ty); ctx.restore();
}

// #31 the stream, with its bridges on top unless `planks` is null (the isometric view builds those).
export function drawRiver(ctx, v, water, planks) {
  const r = v.river; ctx.fillStyle = water; ctx.beginPath();
  for (let y = 0; y <= v.height; y += 2) ctx.lineTo(riverX(r, y) - r.w / 2, y);
  for (let y = v.height; y >= 0; y -= 2) ctx.lineTo(riverX(r, y) + r.w / 2, y);
  ctx.fill();
  if (planks) for (const b of r.bridges) { ctx.fillStyle = planks; ctx.fillRect(riverX(r, b.y) - r.w / 2 - 0.8, b.y - b.h / 2, r.w + 1.6, b.h); }
}
function drawMap(ctx, world) {
  const v = world.village, T = world.T, S = v.chunkSize, rw = T.road_width;
  ctx.fillStyle = v.biome?.ground ?? '#d9cfb4'; ctx.fillRect(0, 0, v.width, v.height);
  ctx.fillStyle = v.biome?.road ?? '#c8bb98';
  const road = new Set(v.cells.filter(c => c.kind === 'road').map(c => `${c.c},${c.r}`));
  for (const c of v.cells) if (c.kind === 'road') {
    ctx.fillRect(c.c * S, c.r * S + S / 2 - rw / 2, S, rw);
    if (road.has(`${c.c},${c.r + 1}`)) ctx.fillRect(c.c * S + S / 2 - rw / 2, c.r * S + S / 2, rw, S);
  }
  if (v.river) drawRiver(ctx, v, v.biome?.water ?? '#7f9fae', '#8a6a4a');
  for (const b of v.buildings) {
    ctx.fillStyle = T.ink; ctx.fillRect(...b.walls);
    ctx.fillStyle = '#6b5e4a'; ctx.fillRect(...b.interior);
    ctx.fillStyle = T.accent; for (const dr of b.doors) ctx.fillRect(dr.x - 1, dr.y, 2, 1);
    drawWindows(ctx, T, b);
    ctx.fillStyle = '#e8dfc8'; for (const l of b.ladders) ctx.fillRect(l.x, l.y, 1, 2);
  }
  drawProps(ctx, world);
  for (const l of world.lures) if (l.until > world.time) { ctx.strokeStyle = T.accent; ctx.lineWidth = 0.2; ctx.beginPath(); ctx.arc(l.x, l.y, 1, 0, 7); ctx.stroke(); }
}

// #93 windows: a paper pane with a cross bar, set in the wall tile. Drawn on the roof edge too, so houses read as lookouts from the street.
function drawWindows(ctx, T, b) {
  ctx.save(); ctx.lineWidth = T.window_bar_w; ctx.strokeStyle = T.ink; ctx.fillStyle = T.window_color;
  for (const w of b.windows ?? []) {
    ctx.fillRect(w.x + 0.12, w.y + 0.12, 0.76, 0.76); ctx.strokeRect(w.x + 0.12, w.y + 0.12, 0.76, 0.76);
    ctx.beginPath(); ctx.moveTo(w.x + 0.5, w.y + 0.12); ctx.lineTo(w.x + 0.5, w.y + 0.88); ctx.moveTo(w.x + 0.12, w.y + 0.5); ctx.lineTo(w.x + 0.88, w.y + 0.5); ctx.stroke();
  }
  ctx.restore();
}

// #262 props: drawn from data rows (`style`), flat paper-and-ink shapes.
function drawProps(ctx, world) {
  const T = world.T, rows = world.data.props ?? {}; ctx.save(); ctx.lineWidth = 0.12; ctx.strokeStyle = T.ink;
  for (const p of world.village.props ?? []) {
    const st = rows[p.type]?.style, x = p.x, y = p.y, r = p.r;
    if (st === 'tree') { ctx.fillStyle = '#9aa17a'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#7d6f5a'; ctx.beginPath(); ctx.arc(x, y, 0.2, 0, 7); ctx.fill(); }
    else if (st === 'bush') { ctx.fillStyle = '#6f8455'; for (const [a, b, k] of [[-0.4, 0, 0.62], [0.4, -0.1, 0.62], [0, 0.35, 0.6], [0, -0.35, 0.55]]) { ctx.beginPath(); ctx.arc(x + a * r, y + b * r, k * r, 0, 7); ctx.fill(); } ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
    else if (st === 'brush') { ctx.save(); ctx.strokeStyle = '#7d8a4e'; ctx.lineWidth = 0.14; ctx.beginPath(); for (let i = 0; i < 14; i++) { const a = i * 2.4, d = r * Math.sqrt((i + 0.5) / 14), gx = x + Math.cos(a) * d, gy = y + Math.sin(a) * d; ctx.moveTo(gx - 0.2, gy - 0.45); ctx.lineTo(gx, gy); ctx.lineTo(gx + 0.2, gy - 0.45); } ctx.stroke(); ctx.restore(); }
    else if (st === 'well') { ctx.fillStyle = '#b8ae94'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#6f8ea0'; ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, 7); ctx.fill(); }
    else if (st === 'crate') { ctx.fillStyle = '#a9895a'; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2); ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke(); }
    else if (st === 'barrel') { ctx.fillStyle = '#8a6a4a'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, r * 0.6, 0, 7); ctx.stroke(); }
    else if (st === 'stall') { ctx.fillStyle = T.accent; ctx.fillRect(x - r, y - r * 0.6, r * 2, r * 1.2); ctx.strokeRect(x - r, y - r * 0.6, r * 2, r * 1.2); ctx.fillStyle = T.background; for (let i = -r + 0.3; i < r; i += 0.6) ctx.fillRect(x + i, y - r * 0.6, 0.3, r * 1.2); }
    else if (st === 'lantern') { ctx.fillStyle = '#e9b44c'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); }
    else if (st === 'laundry') { ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.stroke(); ctx.fillStyle = T.background; for (const k of [-0.9, 0, 0.9]) ctx.fillRect(x + k - 0.25, y, 0.5, 0.7); }
  }
  ctx.restore();
}

// #69: the target is always on a samurai's screen (unless in smoke); a ninja sees it only in its own cone and line of sight.
export const targetKnown = (world, viewer, e) => e.role === 'target' && viewer.role !== 'ninja' && !inCloud(world, e);

// Target route, shown to everyone above roofs and fog (#102): travelled part faint, the rest dashed red, A and B labelled.
// #69: ninja see the whole route dashed (no travelled split), so the line does not pin the target; they use the progress bar.
export function drawRoute(ctx, world, viewer) {
  const v = world.village, T = world.T, t = viewer?.role === 'ninja' ? null : world.target, r = v.route;
  const path = pts => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); };
  const done = t ? t.route.cum.findIndex(c => c > t.routeS) : 0, cut = done < 0 ? r.length : Math.max(1, done);
  const here = t ? { x: t.x, y: t.y } : r[0];
  ctx.lineWidth = T.route_line_w; ctx.strokeStyle = T.accent;
  ctx.globalAlpha = T.route_done_alpha; path([...r.slice(0, cut), here]);
  ctx.globalAlpha = T.route_alpha; ctx.setLineDash(T.route_dash); path([here, ...r.slice(cut)]); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.fillStyle = T.accent; ctx.font = 'bold 5px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('A', v.A.x + 3, v.A.y - 3); ctx.fillText('B', v.B.x - 3, v.B.y - 3);
}

// Sword swipe (#62, #197). The blade IS the held sword (never longer than it): it whips across a wide arc from the body, a slash trail follows the blade, then it pivots back to the held pose.
// Timing: the swing is `swipe_swing_frac` of swipe_vis_s, the rest is the return. In the swing, the first `swipe_fast_time` of the time covers `swipe_fast_arc` (85 %) of the arc, the rest is slower but still fast.
const lerp = (a, b, k) => a + (b - a) * k, ease = k => 1 - (1 - k) * (1 - k);
// Wind-up progress 0..1, or null: the sword goes back before the swing (combat.attack).
export const windupOf = (world, e) => e.windup && world.time < e.windup.hit ? Math.max(0, Math.min(1, (world.time - e.windup.at) / (e.windup.hit - e.windup.at))) : null;
// The ground a coming blow will cover: a wedge that fills up while the sword goes back. Everyone who can see the fighter sees it.
export function drawWindup(ctx, world, e) {
  const k = windupOf(world, e), T = world.T; if (k === null) return;
  const a = Math.atan2(e.dir.y, e.dir.x), h = e.unit.sword_arc_deg * Math.PI / 360, R = e.unit.sword_range + bodyR(world, e), fan = r => { ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.arc(e.x, e.y, r, a - h, a + h); ctx.closePath(); };
  ctx.save(); ctx.fillStyle = ctx.strokeStyle = T.accent; ctx.globalAlpha = 0.18; fan(R); ctx.fill(); ctx.globalAlpha = 0.4; fan(R * k); ctx.fill(); ctx.globalAlpha = 0.9; ctx.lineWidth = 0.1; fan(R); ctx.stroke(); ctx.restore();
}
const heldPose = (world, e) => { const a = Math.atan2(e.dir.y, e.dir.x), r = bodyR(world, e) * 0.9; return { ha: a + 0.9, hr: 0.45, ta: a - 0.5, tr: 0.45 + world.T.sword_len, r }; }; // hand and tip as polar points round the body
function drawBlade(ctx, world, e, p, alpha = 1, wt = 1) { // #267 a sword: a slim curved steel blade with a dark back, small guard and wrapped grip
  const T = world.T, hx = e.x + Math.cos(p.ha) * p.hr, hy = e.y + Math.sin(p.ha) * p.hr, tx = e.x + Math.cos(p.ta) * p.tr, ty = e.y + Math.sin(p.ta) * p.tr;
  const L = Math.hypot(tx - hx, ty - hy) || 1, ux = (tx - hx) / L, uy = (ty - hy) / L, grip = Math.min(T.sword_grip, L * 0.4), w = T.sword_w * wt, bend = L * T.sword_curve;
  const at = (a, s) => [hx + ux * a - uy * s, hy + uy * a + ux * s], line = (...q) => { ctx.beginPath(); q.forEach((v, i) => i ? ctx.lineTo(...v) : ctx.moveTo(...v)); }; // a = along the sword, s = sideways
  const blade = k => { ctx.beginPath(); ctx.moveTo(...at(grip, w * k)); ctx.quadraticCurveTo(...at((grip + L) / 2, bend + w * k), ...at(L + w * (k - 0.5), 0)); ctx.quadraticCurveTo(...at((grip + L) / 2, bend - w * k), ...at(grip, -w * k)); ctx.closePath(); };
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = T.ink; blade(0.75); ctx.fill(); ctx.fillStyle = T.sword_steel; blade(0.45); ctx.fill();
  ctx.strokeStyle = T.ink; ctx.lineWidth = w * 0.9; line(at(0, 0), at(grip, 0)); ctx.stroke();
  ctx.lineWidth = w * 0.7; const g = T.sword_guard * wt * 0.7; line(at(grip, -g), at(grip, g)); ctx.stroke();
  ctx.restore();
}
// Swing progress 0..1 of the arc at swing time u (0..1): fast first, then slower.
export const swingArc = (T, u) => u < T.swipe_fast_time ? T.swipe_fast_arc * (u / T.swipe_fast_time) : T.swipe_fast_arc + (1 - T.swipe_fast_arc) * ((u - T.swipe_fast_time) / (1 - T.swipe_fast_time));
// Ninja swords go away after sword_show_s: a short sheathe (fade and slide to the hip) over swipe_sheathe_s. Samurai always hold theirs.
export const swordAlpha = (world, e) => { if (e.unit.sword_always) return 1; const T = world.T, el = world.time - (e.armedAt ?? -99), s = e.unit.sword_show_s; return !(s > 0) ? 0 : el < s ? 1 : Math.max(0, 1 - (el - s) / T.swipe_sheathe_s); };
function drawSwipe(ctx, world, e, blade = true) {
  const T = world.T, f = (world.time - (e.swipeAt ?? -99)) / T.swipe_vis_s; if (f < 0 || f > 1) return;
  const tilt = (Math.sin(e.id * 12.9898 + (e.swipeAt ?? 0) * 78.233) < 0 ? -1 : 1) * T.swipe_tilt_deg * Math.PI / 180; // varies swing to swing so repeats do not look copied
  const a = Math.atan2(e.dir.y, e.dir.x) + tilt, h = e.unit.sword_arc_deg * Math.PI / 360, R = e.unit.sword_range, H = h * T.swipe_arc_scale, wt = e.unit.swipe_weight ?? 1; // #63: heavier samurai swipe
  const r0 = bodyR(world, e) * 0.9, RV = r0 + T.sword_len, held = heldPose(world, e), start = a + H, end = a - H, sw = T.swipe_swing_frac;
  let pose, trail = 0, tAng;
  if (f < sw) { const k = swingArc(T, f / sw); tAng = lerp(start, end, k); pose = { ha: tAng, hr: r0, ta: tAng, tr: RV }; trail = 1; }
  else { const k = ease((f - sw) / (1 - sw)); tAng = end; pose = { ha: lerp(end, held.ha, k), hr: lerp(r0, held.hr, k), ta: lerp(end, held.ta, k), tr: lerp(RV, held.tr, k) }; trail = 1 - k; }
  if (trail > 0) { // slash: one crescent behind the blade, thin at the tail and widest just behind the tip, pale with a red outer edge
    const cur = f < sw ? tAng : end, len = Math.min(Math.abs(start - cur), T.swipe_trail_rad), dir = Math.sign(cur - start) || -1, N = 16, edge = [], inner = [];
    for (let n = 0; n <= N; n++) { const k = n / N, b = cur - dir * len * (1 - k), wide = (RV - r0) * 0.8 * Math.pow(k, 1.4) * (1 - 0.35 * k); edge.push([e.x + Math.cos(b) * RV, e.y + Math.sin(b) * RV]); inner.push([e.x + Math.cos(b) * (RV - wide), e.y + Math.sin(b) * (RV - wide)]); }
    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = trail * 0.8; ctx.fillStyle = T.slash_color; ctx.beginPath(); [...edge, ...inner.reverse()].forEach((q, n) => n ? ctx.lineTo(...q) : ctx.moveTo(...q)); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = trail * 0.9; ctx.strokeStyle = T.accent; ctx.lineWidth = T.slash_edge_w * wt; ctx.beginPath(); edge.slice(N >> 2).forEach((q, n) => n ? ctx.lineTo(...q) : ctx.moveTo(...q)); ctx.stroke(); ctx.restore();
  }
  if (!blade) return;
  drawBlade(ctx, world, e, pose, 1, wt * 1.2);
}

// #64 death: blink, then collapse flat and fade, over death_anim_s. Reduced motion: a plain fade.
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// #223: seppuku (permanentDeath) gets its own, longer animation: the samurai kneels, a blade flashes across, a red ring spreads, then it fades.
export const deathDur = (T, e) => e.permanentDeath ? T.seppuku_anim_s : T.death_anim_s;
function drawSeppuku(ctx, world, e) {
  const T = world.T, f = (world.time - e.diedAt) / T.seppuku_anim_s, kneel = Math.min(1, f / 0.25), fade = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3, r = bodyR(world, e);
  ctx.save(); ctx.globalAlpha = fade; ctx.translate(e.x, e.y); ctx.scale(1 + kneel * 0.15, 1 - kneel * 0.45); ctx.translate(-e.x, -e.y);
  drawEntity(ctx, world, { ...e, attackUntil: 0, swipeAt: -99, blockedAt: -99, hitAt: -99, channel: null, hp: e.maxHp, sprinting: false }, false); ctx.restore();
  ctx.save(); ctx.strokeStyle = T.accent; ctx.lineCap = 'round';
  if (f > 0.2 && f < 0.5) { const g = (f - 0.2) / 0.3; ctx.globalAlpha = 1 - g; ctx.lineWidth = 0.2; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(e.x - r * 1.4 + g * r * 1.6, e.y); ctx.lineTo(e.x - r * 0.4 + g * r * 1.6, e.y); ctx.stroke(); ctx.strokeStyle = T.accent; }
  if (f > 0.3) { const g = (f - 0.3) / 0.7; ctx.globalAlpha = (1 - g) * 0.8; ctx.lineWidth = 0.2 * (1 - g) + 0.05; ctx.beginPath(); ctx.arc(e.x, e.y, r + g * 2.2, 0, 7); ctx.stroke(); }
  ctx.restore();
}
export function drawDeath(ctx, world, e) {
  if (e.permanentDeath) return drawSeppuku(ctx, world, e);
  const T = world.T, f = (world.time - e.diedAt) / T.death_anim_s, rm = reducedMotion();
  const blink = !rm && f < T.death_blink_frac && Math.floor(f * T.death_anim_s * T.death_blink_hz * 2) % 2 === 1;
  if (blink) return;
  const squash = rm || f < T.death_blink_frac ? 1 : 1 - (f - T.death_blink_frac) / (1 - T.death_blink_frac);
  ctx.save(); ctx.globalAlpha = 1 - (rm ? f : Math.max(0, f - T.death_blink_frac) / (1 - T.death_blink_frac)) * 0.9;
  ctx.translate(e.x, e.y); ctx.scale(1 + (1 - squash) * 0.6, Math.max(0.08, squash)); ctx.translate(-e.x, -e.y);
  drawEntity(ctx, world, { ...e, attackUntil: 0, swipeAt: -99, blockedAt: -99, hitAt: -99, channel: null, hp: e.maxHp, sprinting: false }, false);
  ctx.restore();
}

// #165 silhouettes per unit row (`shape`): circle (ninja and civilians share it, so it is never a tell), square (samurai), diamond (target).
// Square and diamond keep roughly the circle's area and turn with the unit's facing.
export const SHAPES = ['circle', 'square', 'diamond'];
export function bodyPath(ctx, shape, x, y, r, a = 0) {
  ctx.beginPath();
  if (shape === 'square' || shape === 'diamond') {
    const h = shape === 'square' ? r * 0.89 : r * 1.25, pts = shape === 'square' ? [[1, 1], [-1, 1], [-1, -1], [1, -1]] : [[1, 0], [0, 1], [-1, 0], [0, -1]];
    pts.forEach(([px, py], i) => { const sx = px * h, sy = py * h, c = Math.cos(a), s = Math.sin(a);
      const X = x + sx * c - sy * s, Y = y + sx * s + sy * c; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.closePath();
  } else ctx.arc(x, y, r, 0, 7);
}

export const swordShown = (world, e) => !!e.unit.sword_always || (e.unit.sword_show_s > 0 && world.time - (e.armedAt ?? -99) < e.unit.sword_show_s);

// #222: sprinting units trail three speed streaks behind them (visible to anyone who can see the unit).
function drawSprintStreaks(ctx, world, e) {
  const T = world.T, a = Math.atan2(e.dir.y, e.dir.x), r = bodyR(world, e), wob = (world.time * 14) % 1;
  ctx.save(); ctx.strokeStyle = T.ink; ctx.lineCap = 'round'; ctx.lineWidth = 0.14;
  for (const k of [-1, 0, 1]) { const len = T.sprint_streak_len * (0.7 + 0.3 * ((wob + k * 0.33 + 1) % 1)), ox = -Math.sin(a) * k * r * 0.6, oy = Math.cos(a) * k * r * 0.6, sx = e.x - Math.cos(a) * (r + 0.3) + ox, sy = e.y - Math.sin(a) * (r + 0.3) + oy;
    ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - Math.cos(a) * len, sy - Math.sin(a) * len); ctx.stroke(); }
  ctx.restore();
}
// #90 facing cone: its own pass, drawn before every body on its layer so it sits underneath all units and never covers one.
// Google Maps style fan, solid at the body fading to nothing; identical on every unit, so it is never a tell.
export function drawFacingCone(ctx, world, e) {
  const T = world.T, r = bodyR(world, e), a = Math.atan2(e.dir.y, e.dir.x), half = T.facing_cone_deg * Math.PI / 360, len = T.facing_cone_len, g = ctx.createRadialGradient(e.x, e.y, r * 0.6, e.x, e.y, len);
  g.addColorStop(0, T.ink); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = T.facing_alpha; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(e.x, e.y);
  for (let i = 0, n = T.facing_cone_rays; i <= n; i++) { const b = a - half + 2 * half * i / n, d = rayReach(world.village, T, e.x, e.y, b, len); ctx.lineTo(e.x + Math.cos(b) * d, e.y + Math.sin(b) * d); } // stops at walls
  ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
}
// How solid `e` is drawn for `viewer`. Smoke: samurai see people fade back in; ninja see through it, and see themselves and each other half there while samurai cannot see them.
export function bodyAlpha(world, viewer, e) { const a = smokeAlpha(world, e); return viewer.role === 'samurai' ? a : 0.4 + 0.6 * a; }
function drawBody(ctx, world, e, viewer) { ctx.save(); ctx.globalAlpha = bodyAlpha(world, viewer, e); drawEntity(ctx, world, e, viewer.role === 'samurai' && inCloud(world, e)); ctx.restore(); }
export function drawEntity(ctx, world, e, outline = false) {
  if (e.sprinting && !outline) drawSprintStreaks(ctx, world, e);
  // #266 bob and wobble while moving, scaled by speed; the same for every unit
  const T = world.T, k = Math.min(1, (e.speed ?? 0) / T.bob_ref_speed), chatting = e.chatUntil > world.time;
  if (chatting) { ctx.save(); ctx.translate(Math.sin(world.time * 45 + e.id) * T.chat_jiggle, Math.cos(world.time * 38 + e.id) * T.chat_jiggle); drawEntityBody(ctx, world, e, outline); ctx.restore(); return; } // #264 vibrate while chatting
  if (!(k > 0.02)) return drawEntityBody(ctx, world, e, outline);
  const ph = world.time * T.bob_hz * 6.283 * (0.6 + 0.4 * k) + e.id * 1.7;
  ctx.save(); ctx.translate(e.x, e.y - Math.abs(Math.sin(ph)) * T.bob_amp * k); ctx.rotate(Math.sin(ph) * T.wobble_deg * k * Math.PI / 180); ctx.translate(-e.x, -e.y);
  drawEntityBody(ctx, world, e, outline); ctx.restore();
}
function drawEntityBody(ctx, world, e, outline = false) {
  const T = world.T;
  ctx.fillStyle = e.role === 'samurai' ? T.ink : e.role === 'target' ? T.accent : e.role === 'dog' ? '#b58b5a' : T.look_colors[e.look % T.look_colors.length];
  ctx.strokeStyle = T.ink; ctx.lineWidth = 0.15;
  const r = bodyR(world, e);
  bodyPath(ctx, e.unit.shape, e.x, e.y, r, Math.atan2(e.dir.y, e.dir.x)); outline ? ctx.stroke() : (ctx.fill(), ctx.stroke());
  if (e.role === 'target') { // #66: halo ring + floating diamond marker, never worn by anyone else
    ctx.strokeStyle = T.accent; ctx.lineWidth = T.target_halo_w; ctx.beginPath(); ctx.arc(e.x, e.y, r + T.target_halo_gap, 0, 7); ctx.stroke();
    const my = e.y - r - T.target_marker_up, z = T.target_marker_size; ctx.fillStyle = T.accent;
    ctx.beginPath(); ctx.moveTo(e.x, my - z); ctx.lineTo(e.x + z * 0.7, my); ctx.lineTo(e.x, my + z); ctx.lineTo(e.x - z * 0.7, my); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = T.ink; ctx.lineWidth = 0.08; ctx.stroke(); ctx.lineWidth = 0.15;
  }
  if (e.role === 'samurai' && !outline) { // #65 silhouette: paper crest band, readable at a glance
    ctx.strokeStyle = T.background; ctx.lineWidth = T.samurai_crest_w; ctx.beginPath(); ctx.arc(e.x, e.y, r * 0.55, 0, 7); ctx.stroke(); ctx.strokeStyle = T.ink; ctx.lineWidth = 0.15;
  }
  drawGear(ctx, world, e, r); drawBars(ctx, world, e);
}
// Swords, slash, block and hit flash. Apart from the body so the isometric view (iso-view.js) can use them too.
export function drawGear(ctx, world, e, r = bodyR(world, e), blade = true) { // blade: false when the sprite already holds a sword
  const T = world.T, sa = swordAlpha(world, e), swinging = world.time - (e.swipeAt ?? -99) < T.swipe_vis_s && world.time >= (e.swipeAt ?? -99);
  if (blade && sa > 0 && !swinging) { // held sword (#84): samurai always, ninja for sword_show_s after a swipe or kunai, then a short sheathe
    const p = heldPose(world, e), k = windupOf(world, e); if (k !== null) { const b = ease(k); p.ha += 0.5 * b; p.ta += (0.5 + e.unit.sword_arc_deg * Math.PI / 360 * T.swipe_arc_scale + 0.5) * b; p.tr += 0.15 * b; } if (sa < 1) { p.tr = lerp(0.45, p.tr, sa); p.ta = lerp(p.ha, p.ta, sa); } drawBlade(ctx, world, e, p, sa);
  }
  drawSwipe(ctx, world, e, blade);
  const bf = (world.time - (e.blockedAt ?? -99)) / T.block_flash_s;
  if (bf >= 0 && bf < 1) { // #60 block: paper shield arc toward the attacker with an ink rim (a damage hit flashes red instead)
    const h = T.block_deg * Math.PI / 180, R = r + 0.35;
    ctx.globalAlpha = 1 - bf; ctx.lineCap = 'round';
    ctx.strokeStyle = T.ink; ctx.lineWidth = 0.42; ctx.beginPath(); ctx.arc(e.x, e.y, R, e.blockFrom - h, e.blockFrom + h); ctx.stroke();
    ctx.strokeStyle = T.block_color; ctx.lineWidth = 0.26; ctx.beginPath(); ctx.arc(e.x, e.y, R, e.blockFrom - h, e.blockFrom + h); ctx.stroke();
    ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
  }
  const hf = (world.time - (e.hitAt ?? -99)) / T.hit_flash_s;
  if (hf >= 0 && hf < 1) { ctx.globalAlpha = 0.6 * (1 - hf); ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(e.x, e.y, r + 0.15, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
}
// A landed blow: a white cut across the body, and drops thrown the way the blow went. Drawn upright round the unit; the same for anyone who is hit.
export function drawHit(ctx, world, e, ang = e.hitDir ?? 0) {
  const T = world.T, f = (world.time - (e.hitAt ?? -99)) / T.hit_burst_s; if (f < 0 || f >= 1) return;
  const rnd = n => { const v = Math.sin((e.hitAt * 97 + n) * 127.1) * 43758.5453; return v - Math.floor(v); };
  ctx.save(); ctx.lineCap = 'round';
  if (f < 0.35 && !reducedMotion()) { const g = f / 0.35, c = ang + Math.PI / 2 + (rnd(0) - 0.5), R = T.hit_cut_len * (0.6 + 0.4 * g); ctx.strokeStyle = T.block_color; ctx.globalAlpha = 1 - g * g; ctx.lineWidth = 0.22 * (1 - g) + 0.03; ctx.beginPath(); ctx.moveTo(e.x - Math.cos(c) * R, e.y - Math.sin(c) * R); ctx.lineTo(e.x + Math.cos(c) * R, e.y + Math.sin(c) * R); ctx.stroke(); }
  ctx.strokeStyle = T.blood_color; ctx.globalAlpha = Math.min(1, (1 - f) * 1.8); const out = 1 - (1 - f) * (1 - f);
  for (let n = 0; n < T.hit_drops; n++) { const a = ang + (rnd(n + 1) - 0.5) * 1.7, d = T.hit_spray * (0.35 + rnd(n + 20) * 0.65), r0 = d * out, x = e.x + Math.cos(a) * r0, y = e.y + Math.sin(a) * r0 + f * f * 0.9, l = 0.3 * (1 - f); ctx.lineWidth = 0.09 + rnd(n + 40) * 0.12; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * l, y - Math.sin(a) * l); ctx.stroke(); }
  ctx.restore();
}
// The blood trail on the ground: only the spots the viewer can see right now.
export function drawBlood(ctx, world, p) {
  const T = world.T; ctx.save(); ctx.fillStyle = T.blood_color;
  for (const b of world.blood ?? []) { if (Math.hypot(b.x - p.x, b.y - p.y) > p.unit.view_range || !canSee(world, p, b)) continue;
    const k = b.x * 12.9 + b.y * 78.2, j = n => { const v = Math.sin(k + n * 3.7) * 43758.5; return v - Math.floor(v) - 0.5; }; ctx.globalAlpha = 0.85 * (1 - (world.time - b.at) / T.blood_fade_s);
    for (let n = 0; n < 3; n++) { ctx.beginPath(); ctx.arc(b.x + j(n) * 0.6, b.y + j(n + 5) * 0.6, T.blood_r * (1 - n * 0.3), 0, 7); ctx.fill(); } }
  ctx.restore();
}
// The blow you just landed or took, or null. game.js holds time for a blink on it and shakes the camera.
export function freshBlow(world, within) {
  const p = world.player, T = world.T; if (!p) return null;
  for (const e of world.entities) { const age = world.time - (e.hitAt ?? -99); if (age < 0 || age >= within) continue;
    if (e === p) return { age, ang: e.hitDir ?? 0 }; const swing = e.hitAt - (p.swipeAt ?? -99); if (swing >= -0.05 && swing < 0.05 && Math.hypot(e.x - p.x, e.y - p.y) < p.unit.sword_range + 2) return { age, ang: e.hitDir ?? 0 }; }
  return null;
}
export function shakeCam(world, cam) {
  const T = world.T, b = reducedMotion() ? null : freshBlow(world, T.hit_shake_s); if (!b) return;
  const k = (1 - b.age / T.hit_shake_s) ** 2 * T.hit_shake, w = Math.cos(b.age * 70); cam.x += Math.cos(b.ang) * k * w; cam.y += Math.sin(b.ang) * k * w;
}
export function drawBars(ctx, world, e) {
  const T = world.T;
  if (e.channel) { // disguise progress, visible to everyone
    const f = (world.time - e.channel.start) / (e.channel.until - e.channel.start);
    ctx.fillStyle = T.ink; ctx.fillRect(e.x - 1, e.y - 1.7, 2, 0.3); ctx.fillStyle = T.accent; ctx.fillRect(e.x - 1, e.y - 1.7, 2 * Math.min(1, f), 0.3);
  }
  if (e.hp < e.maxHp && (e.role !== 'civilian' || e.bar)) { // hp bar
    ctx.fillStyle = T.ink; ctx.fillRect(e.x - 0.8, e.y - 1.1, 1.6, 0.25);
    ctx.fillStyle = T.accent; ctx.fillRect(e.x - 0.8, e.y - 1.1, 1.6 * Math.max(0, e.hp / e.maxHp), 0.25);
  }
}

// Dim everything outside the viewer's cone (map stays readable).
function drawFog(ctx, world, p) {
  const u = p.unit, v = world.village, a = Math.atan2(p.dir.y, p.dir.x), half = (u.view_deg / 2) * Math.PI / 180, n = 48;
  ctx.fillStyle = `rgba(43,43,43,${world.T.fog_alpha})`;
  ctx.beginPath(); ctx.rect(0, 0, v.width, v.height); ctx.moveTo(p.x, p.y);
  for (let i = 0; i <= n; i++) { const b = a - half + 2 * half * i / n, r = smokeReach(world, p, b, u.view_range); ctx.lineTo(p.x + Math.cos(b) * r, p.y + Math.sin(b) * r); }
  ctx.closePath(); ctx.fill('evenodd');
}

// What marks (if any) does `viewer` see on `e`? ping: visible to all; mark: yell, visible to samurai; noise: heard.
export function markKind(world, viewer, e) {
  if (inCloud(world, e) || smokeHides(world, viewer, e)) return null; // smoke hides indicators
  if (e.pingUntil > world.time) return 'ping';
  if (e.markedUntil > world.time && viewer.role === 'samurai') return 'mark';
  if (revealedTo(world, viewer, e)) return 'reveal'; // #83 hit, #111 too close; distinct from a Yell mark
  if (knows(world, viewer, e) && canSee(world, viewer, e)) return 'reveal';
  if (noiseMarked(world, viewer, e)) return 'noise';
  return null;
}

// #59 Yell mark: glow, "!" badge and a ring that empties over the mark's duration; pops in on apply, fades in the last mark_fade_s.
export function drawMarkTimer(ctx, world, e) {
  const T = world.T, left = e.markedUntil - world.time, total = T.mark_duration_s, since = world.time - (e.markedAt ?? -99);
  const pop = since < T.mark_pop_s ? 1 + (1 - since / T.mark_pop_s) * 0.6 : 1, R = T.mark_timer_r * pop;
  ctx.save(); ctx.globalAlpha = Math.min(1, left / T.mark_fade_s);
  ctx.fillStyle = T.mark_glow; ctx.beginPath(); ctx.arc(e.x, e.y, R + 0.3, 0, 7); ctx.fill();
  ctx.strokeStyle = T.accent; ctx.lineWidth = T.mark_timer_w; ctx.beginPath(); ctx.arc(e.x, e.y, R, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * left / total); ctx.stroke();
  const by = e.y - R - 0.55; ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(e.x + R * 0.8, by + 0.2, 0.42, 0, 7); ctx.fill();
  ctx.fillStyle = T.background; ctx.font = 'bold 0.65px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', e.x + R * 0.8, by + 0.23);
  ctx.restore();
}

// #57 Yell: rings race out to yell_range and fade; three speech lines burst toward where they yelled.
export function drawYell(ctx, world, e) {
  const T = world.T, f = (world.time - e.yellAt) / T.yell_anim_s;
  ctx.save(); ctx.strokeStyle = T.accent;
  for (let i = 0; i < T.yell_rings; i++) { const g = f - i * 0.15; if (g <= 0 || g >= 1) continue;
    ctx.globalAlpha = (1 - g) * 0.8; ctx.lineWidth = 0.25 * (1 - g) + 0.05; ctx.beginPath(); ctx.arc(e.x, e.y, 0.8 + g * (T.yell_range - 0.8), 0, 7); ctx.stroke(); }
  ctx.globalAlpha = Math.max(0, 1 - f * 2); ctx.lineWidth = 0.18; ctx.lineCap = 'round';
  for (const da of [-0.45, 0, 0.45]) { const a = e.yellDir + da, r0 = 0.8 + f * 1.2, r1 = r0 + 0.9;
    ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * r0, e.y + Math.sin(a) * r0); ctx.lineTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1); ctx.stroke(); }
  ctx.restore();
}

// #58 Direct target: the issuing samurai gets a line flash to the order point; samurai see the current order as a badge on the target
// (stop square / move arrow with a flag at the destination / go triangle for a moment after resuming).
export function drawOrder(ctx, world, viewer) {
  const T = world.T, t = world.target, o = t.lastOrder; if (!o) return;
  const since = world.time - o.at, cur = t.order?.type ?? (since < T.order_go_show_s ? 'go' : null);
  if (o.by === viewer && since < T.order_flash_s) {
    ctx.save(); ctx.globalAlpha = 1 - since / T.order_flash_s; ctx.strokeStyle = T.accent; ctx.lineWidth = 0.18; ctx.setLineDash([0.5, 0.3]);
    const to = o.type === 'move' ? o : t; ctx.beginPath(); ctx.moveTo(viewer.x, viewer.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(to.x, to.y, 0.6 + since * 2, 0, 7); ctx.stroke(); ctx.restore();
  }
  if (!cur) return;
  if (cur === 'move') { const m = t.order; ctx.strokeStyle = T.ink; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x, m.y - 1.4); ctx.stroke();
    ctx.fillStyle = T.accent; ctx.beginPath(); ctx.moveTo(m.x, m.y - 1.4); ctx.lineTo(m.x + 0.9, m.y - 1.1); ctx.lineTo(m.x, m.y - 0.8); ctx.fill(); }
  const bx = t.x + 1.1, by = t.y + 0.9, z = 0.42;
  ctx.fillStyle = T.background; ctx.strokeStyle = T.ink; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.arc(bx, by, z + 0.15, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = T.accent; ctx.beginPath();
  if (cur === 'stop') ctx.rect(bx - z * 0.6, by - z * 0.6, z * 1.2, z * 1.2);
  else if (cur === 'go') { ctx.moveTo(bx - z * 0.5, by - z * 0.7); ctx.lineTo(bx + z * 0.7, by); ctx.lineTo(bx - z * 0.5, by + z * 0.7); }
  else { const a = Math.atan2(t.order.y - t.y, t.order.x - t.x); for (const [r, da] of [[z, 0], [z * 0.8, 2.5], [z * 0.8, -2.5]]) ctx.lineTo(bx + Math.cos(a + da) * r, by + Math.sin(a + da) * r); }
  ctx.fill();
}

// #61 generic ability / consumable animations from each row's `anim` (kind, s). Radius comes from the row, so the area shown is the real one.
export function drawFx(ctx, world, f) {
  const T = world.T, g = (world.time - f.at) / f.s; ctx.save(); ctx.strokeStyle = T.accent; ctx.fillStyle = T.accent; ctx.globalAlpha = 1 - g;
  if (f.kind === 'ring') { ctx.lineWidth = 0.25; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * Math.min(1, g * 1.6), 0, 7); ctx.stroke();
    ctx.globalAlpha = 0.15 * (1 - g); ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); }
  else if (f.kind === 'line' || f.kind === 'throw') { const k = Math.min(1, g * 2); ctx.lineWidth = 0.15; ctx.setLineDash([0.4, 0.3]);
    ctx.beginPath(); ctx.moveTo(f.fx, f.fy); ctx.lineTo(f.fx + (f.x - f.fx) * k, f.fy + (f.y - f.fy) * k); ctx.stroke(); ctx.setLineDash([]);
    if (f.kind === 'throw' && g > 0.4) { ctx.lineWidth = 0.2; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (g - 0.4) / 0.6, 0, 7); ctx.stroke(); } }
  else if (f.kind === 'puff') for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, d = 0.6 + g * 1.2; ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 0.25 * (1 - g) + 0.08, 0, 7); ctx.fill(); }
  ctx.restore();
}

// Close-up check (suspicion.updateProbes): "inspecting" with counting dots over the person a samurai stands beside. No gauge: nobody knows how long is left. A ninja being checked sees it over itself.
export function probesFor(viewer, shown) {
  return viewer.role === 'samurai' ? shown.filter(e => e.probe?.[viewer.id]?.on) : Object.values(viewer.probe ?? {}).some(p => p.on) ? [viewer] : [];
}
export function drawProbe(ctx, world, e) {
  const T = world.T, word = 'inspecting ', y = e.y - bodyR(world, e) - 1.1; ctx.save(); ctx.font = 'bold 0.72px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const x = e.x - ctx.measureText(word + '...').width / 2, text = word + '.'.repeat(1 + Math.floor(world.time * T.probe_dots_hz) % 3); // placed by its full width, so the word stays put
  ctx.strokeStyle = T.background; ctx.lineWidth = 0.24; ctx.strokeText(text, x, y); ctx.fillStyle = T.ink; ctx.fillText(text, x, y); ctx.restore();
}
// Where your next strike or throw goes, when your body does not already show it (a ninja keeps facing the way it walks). Only you see it.
export function drawAim(ctx, world, p) {
  if (!p.alive || !p.pointing || p.unit.faces_look) return; const T = world.T, a = Math.atan2(p.pointing.y, p.pointing.x), at = (r, b) => [p.x + Math.cos(a + b) * r, p.y + Math.sin(a + b) * r];
  ctx.save(); ctx.fillStyle = T.background; ctx.strokeStyle = T.ink; ctx.lineWidth = 0.08; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(...at(2.2, 0)); ctx.lineTo(...at(1.5, 0.27)); ctx.lineTo(...at(1.7, 0)); ctx.lineTo(...at(1.5, -0.27)); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
}
// Traps on the ground, for ninja only: a red area, with spikes or a rope across it (`art` false: the isometric view stands its own on top).
export function drawTraps(ctx, world, art = true) {
  const T = world.T;
  for (const tr of world.traps ?? []) { ctx.save(); ctx.fillStyle = ctx.strokeStyle = T.accent; ctx.globalAlpha = T.trap_hint_alpha * 0.4; ctx.beginPath(); ctx.arc(tr.x, tr.y, tr.r, 0, 7); ctx.fill();
    ctx.globalAlpha = T.trap_hint_alpha; ctx.lineWidth = 0.14; ctx.setLineDash([0.5, 0.3]); ctx.stroke(); ctx.setLineDash([]);
    if (art) { ctx.globalAlpha = 1; ctx.strokeStyle = T.ink; ctx.fillStyle = T.ink; ctx.lineWidth = 0.16;
      if (tr.kind === 'slow') for (const [x, y] of trapSpots(tr)) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + x, r = i % 2 ? 0.1 : 0.34; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(tr.x - tr.r, tr.y); ctx.lineTo(tr.x + tr.r, tr.y); ctx.stroke(); for (const k of [-1, 1]) { ctx.beginPath(); ctx.arc(tr.x + k * tr.r, tr.y, 0.22, 0, 7); ctx.fill(); } } }
    ctx.restore(); }
}
// Where a patch's spikes lie: spread over the whole patch, always the same for the same trap.
export const trapSpots = tr => Array.from({ length: 16 }, (_, i) => { const a = i * 2.39996 + tr.x, r = tr.r * 0.92 * Math.sqrt((i + 0.5) / 16); return [tr.x + Math.cos(a) * r, tr.y + Math.sin(a) * r]; });

// #203: a samurai's suspicion of someone: a "?" with a filling arc above them. Same for civilians and ninja (behaviour only), so it is never a tell by itself.
export function drawSuspicion(ctx, world, e, v) {
  const T = world.T, x = e.x, y = e.y - bodyR(world, e) - 1.0;
  ctx.save(); ctx.globalAlpha = 0.5 + v * 0.5; ctx.lineWidth = 0.16; ctx.lineCap = 'round';
  ctx.strokeStyle = '#2b2b2b33'; ctx.beginPath(); ctx.arc(x, y, 0.5, 0, 7); ctx.stroke();
  ctx.strokeStyle = v >= 1 ? T.accent : '#d9a400'; ctx.beginPath(); ctx.arc(x, y, 0.5, -Math.PI / 2, -Math.PI / 2 + v * Math.PI * 2); ctx.stroke();
  ctx.fillStyle = T.ink; ctx.font = 'bold 0.7px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', x, y + 0.03); ctx.restore();
}

// #219: panicking civilians (scared, then fleeing) wear a bobbing "!" bubble; it flashes while they are still in the scared delay.
// #264/#265/#270 chat bubble: a random nonsense symbol that changes a few times a second. Shouts get a red rim.
export function drawChat(ctx, world, e) {
  const T = world.T, sy = T.chat_symbols, ch = sy[Math.floor(world.time * 3 + e.id * 7) % sy.length], x = e.x + 0.5, y = e.y - bodyR(world, e) - 0.9 + Math.sin(world.time * 5 + e.id) * 0.06;
  ctx.save(); ctx.fillStyle = '#f4efe2'; ctx.strokeStyle = e.shout ? T.accent : T.ink; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.arc(x, y, 0.45, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 0.2, y + 0.38); ctx.lineTo(x - 0.35, y + 0.7); ctx.lineTo(x, y + 0.42); ctx.fill();
  ctx.fillStyle = e.shout ? T.accent : T.ink; ctx.font = 'bold 0.7px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ch, x, y + 0.04); ctx.restore();
}
// #260 a barking dog: a red ring and a "!" for dog_alert_s, shown to anyone within the bark's hearing range.
export function drawBark(ctx, world, e, v) {
  const T = world.T, f = (world.time - e.barkAt) / T.dog_alert_s; if (f < 0 || f > 1 || Math.hypot(e.x - v.x, e.y - v.y) > T.bark_noise_radius) return;
  ctx.save(); ctx.globalAlpha = 1 - f; ctx.strokeStyle = T.accent; ctx.lineWidth = 0.15; ctx.beginPath(); ctx.arc(e.x, e.y, 0.8 + f * 2.2, 0, 7); ctx.stroke();
  ctx.fillStyle = T.accent; ctx.font = 'bold 1.1px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', e.x, e.y - 1.2); ctx.restore();
}
export function drawPanic(ctx, world, e) {
  const T = world.T, fleeing = e.ai.state === 'flee', bob = Math.sin(world.time * T.panic_bob_hz * 6.28 + e.id) * 0.12, x = e.x, y = e.y - bodyR(world, e) - 1.1 + bob;
  if (!fleeing && Math.floor(world.time * 6) % 2) return;
  ctx.save(); ctx.fillStyle = '#f4efe2'; ctx.strokeStyle = T.accent; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.arc(x, y, 0.5, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 0.15, y + 0.45); ctx.lineTo(x, y + 0.75); ctx.lineTo(x + 0.15, y + 0.45); ctx.fill();
  ctx.fillStyle = T.accent; ctx.font = 'bold 0.8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x, y + 0.04); ctx.restore();
}

// #91 debug overlay: "!" while an AI samurai is aware of a ninja (chasing), "?" while it searches or checks a suspect. Reads `aiState` set by bots.js; no logic here.
export function drawAiState(ctx, world, e) {
  const T = world.T, aware = e.aiState === 'aware', x = e.x, y = e.y - bodyR(world, e) - 1.1 + Math.sin(world.time * T.panic_bob_hz * 6.28 + e.id) * 0.1;
  ctx.save(); ctx.fillStyle = aware ? T.accent : T.ink; ctx.beginPath(); ctx.arc(x, y, 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = T.background; ctx.font = 'bold 0.8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(aware ? '!' : '?', x, y + 0.04); ctx.restore();
}

// #56 cooldown reticle on the player: inner arc = attack, outer arc = the ability that is ready soonest. Each hides when ready.
export function cooldownArcs(world, p) {
  const T = world.T, out = [], atk = (p.cd.attack ?? 0) - world.time;
  if (atk > 0) out.push({ ring: 0, frac: atk / T.attack_cooldown_s });
  const ab = (p.unit.abilities ?? []).map(id => ({ id, left: (p.cd[id] ?? 0) - world.time, total: world.data.abilities[id].cooldown_s })).filter(a => a.left > 0 && a.total > 0).sort((a, b) => a.left - b.left)[0];
  if (ab) out.push({ ring: 1, frac: ab.left / ab.total, secs: Math.ceil(ab.left) });
  const w = windLeft(p); if (w < 1) out.push({ ring: 2, frac: w, color: p.winded ? T.accent : T.wind_color }); // sprint left: shrinks while you sprint, red once you are out of breath
  return out;
}
export function drawCooldowns(ctx, world, p) {
  const T = world.T, r0 = (p.unit.body_r ?? T.body_r) + T.cd_ring_gap;
  for (const a of cooldownArcs(world, p)) { const r = r0 + a.ring * T.cd_ring_step;
    ctx.globalAlpha = 0.25; ctx.strokeStyle = T.ink; ctx.lineWidth = T.cd_ring_w; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = a.color ?? T.accent; ctx.beginPath(); ctx.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * a.frac); ctx.stroke(); ctx.globalAlpha = 1;
    if (a.secs) { ctx.fillStyle = T.accent; ctx.font = 'bold 0.6px system-ui'; ctx.textAlign = 'center'; ctx.fillText(a.secs, p.x, p.y + r + 0.75); } }
}

// #67 nameplates: same-team players only (ninja see ninja, samurai see samurai), and only units already drawn for the viewer.
export const isTeammate = (viewer, e) => e !== viewer && (e.role === 'ninja' || e.role === 'samurai') && e.role === viewer.role;
export function drawNameplate(ctx, world, e) {
  const T = world.T, y = e.y - (e.unit.body_r ?? T.body_r) - T.nameplate_up;
  ctx.font = `${T.nameplate_px}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(e.name).width + 0.5, h = T.nameplate_px * 1.3;
  ctx.fillStyle = 'rgba(232,223,200,0.85)'; ctx.fillRect(e.x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = T.ink; ctx.fillText(e.name, e.x, y + 0.03);
}

export function drawRing(ctx, world, e, kind) {
  const T = world.T; ctx.lineWidth = 0.2; ctx.strokeStyle = kind === 'noise' ? T.ink : kind === 'reveal' ? T.reveal_color : T.accent;
  ctx.setLineDash(kind === 'noise' ? [0.4, 0.4] : kind === 'reveal' ? [0.9, 0.35] : []);
  ctx.beginPath(); ctx.arc(e.x, e.y, kind === 'noise' ? 1.3 : 1.1, 0, 7); ctx.stroke(); ctx.setLineDash([]);
}

// #116 arrow size (css px): noise scales with its radius (louder = bigger, sqrt so 24 is not 3x 8); pings, marks and reveals use the top size.
export function edgeSize(T, kind, e) {
  if (kind === 'ally' || kind === 'target') return T.edge_track_px;
  if (kind !== 'noise') return T.edge_px_max;
  return Math.max(T.edge_px_min, Math.min(T.edge_px_max, T.edge_px_base * Math.sqrt((e.noise?.r ?? T.edge_ref_radius) / T.edge_ref_radius)));
}

// #68 samurai always know where their teammates and the target are: hollow edge arrows (filled ones are marks / noise).
// #204 ninja now know their ninja teammates the same way, but never the target (#69).
export const trackArrows = (world, viewer) => world.entities
  .filter(e => e.alive && e !== viewer && ((viewer.role === 'samurai' && e.role === 'target') || (e.role === viewer.role && (e.role === 'samurai' || e.role === 'ninja'))))
  .map(e => [e, e.role === 'target' ? 'target' : 'ally']);

// Off-screen marked people show as arrows on the screen edge.
export function drawEdgeIndicators(ctx, canvas, world, cam, marks) {
  const m = world.T.edge_margin_px * devicePixelRatio, W = canvas.width, H = canvas.height;
  for (const [e, kind] of marks) {
    const sx = (e.x - cam.x) * cam.s + W / 2, sy = (e.y - cam.y) * cam.s + H / 2;
    if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) continue;
    const dx = sx - W / 2, dy = sy - H / 2, k = Math.min((W / 2 - m) / Math.abs(dx || 1e-9), (H / 2 - m) / Math.abs(dy || 1e-9));
    const x = W / 2 + dx * k, y = H / 2 + dy * k, a = Math.atan2(dy, dx), r = edgeSize(world.T, kind, e) * devicePixelRatio;
    const T = world.T, hollow = kind === 'ally' || kind === 'target';
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.lineTo(x + Math.cos(a + 2.5) * r, y + Math.sin(a + 2.5) * r); ctx.lineTo(x + Math.cos(a - 2.5) * r, y + Math.sin(a - 2.5) * r); ctx.closePath();
    if (hollow) { ctx.strokeStyle = kind === 'target' ? T.edge_target_color : T.edge_ally_color; ctx.lineWidth = T.edge_track_w * devicePixelRatio; ctx.stroke(); continue; }
    ctx.fillStyle = kind === 'noise' ? T.ink : kind === 'reveal' ? T.reveal_color : T.accent; ctx.fill();
  }
}

// Who `p` may be shown, and whose fall they may watch. The only place this is decided: the flat and the isometric view both ask here, so neither can leak a hidden player.
export function shownTo(world, p) {
  const T = world.T, shown = world.entities.filter(e => e.alive && !e.unseen && (world.debug?.revealAll || !smokeHides(world, p, e)) && (world.debug?.revealAll || targetKnown(world, p, e) || canSee(world, p, e) || (p.role === 'samurai' && (e.markedUntil > world.time || revealedTo(world, p, e)))));
  const dying = world.entities.filter(e => !e.alive && world.time - (e.diedAt ?? -99) < deathDur(T, e) && (targetKnown(world, p, e) || canSee(world, p, e)));
  return { shown, dying };
}
