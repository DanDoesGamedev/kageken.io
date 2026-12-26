// Things the isometric view stands up in 3D that are not part of the village: the ninja's sword, and traps on the ground. Shapes only; who may see them is decided by the caller.
import { Builder, MAT } from './isokit.js';
import { bodyR } from './world.js';
import { swordAlpha, swingArc, windupOf, trapSpots } from './render.js';

const lerp = (a, b, k) => a + (b - a) * k, ease = k => 1 - (1 - k) * (1 - k);
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Where the hand and the blade are: `ha` hand's direction round the body, `hr` how far out, `hz` height, `ta` way the blade points, `tz` how far it tilts up. `face` = the way the body looks as drawn.
function pose(world, e, face) {
  const T = world.T, a = Math.atan2(e.dir.y, e.dir.x), H = e.unit.sword_arc_deg * Math.PI / 360 * T.swipe_arc_scale, r = bodyR(world, e);
  const held = { ha: face + 0.9, hr: r * 0.85, hz: 0.72, ta: face + 0.15, tz: 0.55 }, back = { ha: a + 1.5, hr: r * 0.9, hz: 1.2, ta: a + H + 1.1, tz: 0.6 }, start = { ha: a + H * 0.8, hr: r, hz: 1, ta: a + H, tz: 0.12 }, end = { ha: a - H * 0.8, hr: r, hz: 0.75, ta: a - H, tz: -0.12 };
  const mix = (p, q, k) => Object.fromEntries(Object.keys(p).map(n => { let d = q[n] - p[n]; if (n === 'ha' || n === 'ta') d = Math.atan2(Math.sin(d), Math.cos(d)); return [n, p[n] + d * k]; }));
  const w = windupOf(world, e); if (w !== null) return mix(held, back, ease(w));
  const f = (world.time - (e.swipeAt ?? -99)) / T.swipe_vis_s; if (f < 0 || f >= 1) return held;
  if (f >= T.swipe_swing_frac) return mix(end, held, ease((f - T.swipe_swing_frac) / (1 - T.swipe_swing_frac)));
  const k = swingArc(T, f / T.swipe_swing_frac), p = {}; for (const n of Object.keys(start)) p[n] = lerp(start[n], end[n], k); return p; // the long way round, across the front
}
// A katana: a slim curved blade with a bright edge, a round guard and a wrapped grip. z = the ground under the body.
export function addSword(B, world, e, face, z, C) {
  const show = swordAlpha(world, e); if (!(show > 0) && windupOf(world, e) === null) return false;
  const p = pose(world, e, face), L = C.swordLen * Math.max(0.15, show), G = 0.26, W = 0.1, K = C.colors;
  const dir = unit([Math.cos(p.ta) * Math.cos(p.tz), Math.sin(p.ta) * Math.cos(p.tz), Math.sin(p.tz)]), side = unit(cross(dir, [0, 0, 1])), up = cross(side, dir), hand = [e.x + Math.cos(p.ha) * p.hr, e.y + Math.sin(p.ha) * p.hr, z + p.hz];
  const at = (l, u, s = 0) => hand.map((h, i) => h + dir[i] * l + up[i] * u + side[i] * s), neg = v => v.map(x => -x);
  const N = 5, curve = k => 0.13 * L * k * k, wide = k => W * (k > 0.85 ? (1 - k) / 0.15 : 1); // the tip narrows to a point
  for (let i = 0; i < N; i++) { const k0 = i / N, k1 = (i + 1) / N, l0 = k0 * L, l1 = k1 * L, c0 = curve(k0), c1 = curve(k1), w0 = wide(k0), w1 = wide(k1), t = 0.022;
    for (const s of [1, -1]) { const n = s > 0 ? side : neg(side); B.quad(at(l0, c0 + w0, s * t), at(l1, c1 + w1, s * t), at(l1, c1 - w1 * 0.3, s * t), at(l0, c0 - w0 * 0.3, s * t), n, K.steel, MAT.glow); // the flat of the blade
      B.quad(at(l0, c0 - w0 * 0.3, s * t), at(l1, c1 - w1 * 0.3, s * t), at(l1, c1 - w1), at(l0, c0 - w0), n, K.edge, MAT.glow); } // the ground edge catches the light
    for (const s of [1, -1]) B.quad(at(l0, c0 + w0 * 1.5, s * t * 1.3), at(l1, c1 + w1 * 1.5, s * t * 1.3), at(l1, c1 + w1 * 0.8, s * t * 1.3), at(l0, c0 + w0 * 0.8, s * t * 1.3), s > 0 ? side : neg(side), K.spine, MAT.plain); // a dark back, so the blade reads on pale ground
    B.quad(at(l0, c0 + w0 * 1.5, t), at(l1, c1 + w1 * 1.5, t), at(l1, c1 + w1 * 1.5, -t), at(l0, c0 + w0 * 1.5, -t), up, K.spine, MAT.plain); }
  const rod = (l0, l1, r, col) => { const ring = (l, i) => at(l, Math.sin(i / 8 * Math.PI * 2) * r, Math.cos(i / 8 * Math.PI * 2) * r); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2, n = side.map((s, j) => s * Math.cos(a) + up[j] * Math.sin(a)); B.quad(ring(l0, i), ring(l1, i), ring(l1, i + 1), ring(l0, i + 1), n, col, MAT.plain); B.tri(at(l1, 0), ring(l1, i), ring(l1, i + 1), dir, rgb(col), MAT.plain, 1); } };
  rod(-0.03, 0.02, 0.13, K.guard); for (let i = 0; i < 4; i++) rod(-G + i * G / 4, -G + (i + 1) * G / 4 - 0.008, 0.045, i % 2 ? K.wrap : K.door);
  return true;
}
const rgb = c => { const n = parseInt(c.slice(1, 7), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

// Caltrops: a patch of four-pointed spikes. Rope: two stakes with a red rope between them. Bigger than life, so they read from above.
export function trapMesh(tr, C) {
  const B = new Builder(), K = C.colors;
  if (tr.kind === 'slow') for (const [x, y] of trapSpots(tr)) for (let i = 0; i < 4; i++) { // one spike up, three out along the ground
    const a = i * Math.PI * 2 / 3 + x * 5, tip = i === 3 ? [x, y, 0.5] : [x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 0.04], w = 0.09, c = [x, y, 0.14], ax = unit(tip.map((v, j) => v - c[j])), s = unit(cross(ax, i === 3 ? [1, 0, 0] : [0, 0, 1])), u = cross(s, ax);
    const p = j => { const b = j * Math.PI * 2 / 3; return c.map((v, n) => v + (s[n] * Math.cos(b) + u[n] * Math.sin(b)) * w); };
    for (let j = 0; j < 3; j++) { const b = (j + 0.5) * Math.PI * 2 / 3, n = s.map((v, m) => v * Math.cos(b) + u[m] * Math.sin(b)); B.quad(p(j), p(j + 1), tip, tip, n, j ? K.steel : K.edge, MAT.glow); } }
  else { const r = tr.r; for (const k of [-1, 1]) { B.lathe(tr.x + k * r, tr.y, [[0.11, 0], [0.09, 0.62], [0.01, 0.7]], K.timber, MAT.wood, 7); }
    for (let i = 0; i < 10; i++) { const x0 = tr.x - r + i * r / 5, x1 = x0 + r / 5, z = x => 0.42 - 0.1 * (1 - ((x - tr.x) / r) ** 2), t = 0.05; // sags in the middle
      for (const [a, b] of [[t, 0], [0, t], [-t, 0], [0, -t]]) B.quad([x0, tr.y + a, z(x0) + b], [x1, tr.y + a, z(x1) + b], [x1, tr.y - b, z(x1) + a], [x0, tr.y - b, z(x0) + a], [0, a - b, a + b], i % 2 ? K.door : K.paper, MAT.glow); } }
  return B;
}
