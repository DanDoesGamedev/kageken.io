// isokit: a small isometric WebGL 2 view for a tile game. No dependencies, no build step. The idea and the sprite pipeline come from The Tunnels (iso.js).
// The game keeps its rules and its 2D canvas. This draws the 3D world on a second canvas underneath, and lends the 2D canvas two transforms, so existing 2D drawing code still works:
//   kit.flat(ctx, z)          draw in tile units and it lies on the ground (rings, routes, cones)
//   kit.upright(ctx, x, y, z) draw round (x, y) in tile units and it stands up, facing the player (bubbles, name plates)
// Map x runs down-right on screen, y runs down-left, z is up, one unit is one tile. `yaw` 45 is the classic diamond; 0 keeps the map square to the screen.
const CONE_RAYS = 256, MAX_LIGHTS = 10;
const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
uniform vec3 uCam; uniform vec2 uZoom, uElev, uRT, uFW; uniform float uTime;
vec4 proj(vec3 P) { vec3 q = P - uCam; float f = dot(q.xy, uFW); return vec4(dot(q.xy, uRT) * uZoom.x, (f * uElev.x + q.z * uElev.y) * uZoom.y, (f * uElev.y - q.z * uElev.x) / 80., 1.); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }`;
const LIGHT = `
uniform vec3 uSun, uSunC, uSky, uEarth; uniform mat4 uShM; uniform sampler2DShadow uSh;
uniform vec4 uPt[${MAX_LIGHTS}]; uniform vec3 uPc[${MAX_LIGHTS}]; uniform int uNp;
uniform vec4 uEye; uniform vec3 uCone; uniform float uDark; uniform sampler2D uRays; // uEye: x, y, facing, half angle. uCone: range, soft edge, on. uRays: how far each ray gets before a wall
float sunAt(vec3 P) { vec3 q = (uShM * vec4(P, 1.)).xyz * .5 + .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return 1.; float s = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(uSh, vec3(q.xy + vec2(i, j) / 2048., q.z - .0012)); return s / 9.; }
float seen(vec3 P) { // 1 inside the viewer's sight, uDark outside
  if (uCone.z < .5) return 1.; vec2 d = P.xy - uEye.xy; float r = length(d), a = mod(atan(d.y, d.x) - uEye.z + 3.14159265, 6.2831853) - 3.14159265;
  float reach = texture(uRays, vec2(atan(d.y, d.x) / 6.2831853, .5)).r + .5 + P.z * .35, in1 = uEye.w > 3.1 ? 1. : 1. - smoothstep(uEye.w - .03, uEye.w + .03, abs(a));
  return mix(uDark, 1., max(in1 * (1. - smoothstep(uCone.x - uCone.y, uCone.x, r)) * (1. - smoothstep(reach, reach + .5, r)), 1. - smoothstep(.8, 1.6, r)));
}
vec3 lit(vec3 P, vec3 N, float shadow, float ao) {
  vec3 l = mix(uEarth, uSky, N.z * .5 + .5) * ao + uSunC * max(0., dot(N, uSun)) * shadow;
  for (int i = 0; i < uNp; i++) { vec3 q = uPt[i].xyz - P; float r = length(q) / uPt[i].w; if (r < 1.) l += uPc[i] * (1. - r) * (1. - r) * (max(0., dot(N, normalize(q))) * .85 + .15) * (.5 + .5 * ao); }
  return l * seen(P);
}
vec3 tone(vec3 c) { return pow(c / (1. + max(0., max(c.r, max(c.g, c.b)) - .8) * .55), vec3(1. / 2.2)); }`;
// Vertex: position, normal, colour, (material, ambient occlusion). Materials: 0 plain, 1 painted ground, 2 plaster, 3 planks, 4 roof tiles, 5 stone, 6 glowing.
const SURF_V = COMMON + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec2 aM; out vec3 vP, vN, vC; out vec2 vM; void main() { vP = aP; vN = aN; vC = aC; vM = aM; gl_Position = proj(aP); }`;
const SURF_F = COMMON + LIGHT + `in vec3 vP, vN, vC; in vec2 vM; out vec4 o; uniform float uCut, uGlow; uniform vec3 uCutC; uniform sampler2D uPaint; uniform vec2 uMap;
float hgt(vec3 p, int m, vec3 n) { vec2 q = abs(n.z) > .6 ? p.xy : abs(n.x) > abs(n.y) ? p.yz : p.xz; // small relief, by material
  if (m == 3) return smoothstep(0., .06, abs(fract(q.x * 2.2) - .5) * 2. - .0) * .5 + vn(vec2(q.x * 22., q.y * 2.)) * .35; if (m == 4) { float a = abs(n.x) > abs(n.y) ? p.y : p.x, d = abs(n.x) > abs(n.y) ? p.x : p.y; return abs(sin(a * 6.2831853 * 1.25)) * .9 + smoothstep(.0, .25, fract(d * 1.5)) * .35; }
  if (m == 5) { vec2 b = q * vec2(1., 2.); b.x += floor(b.y) * .5; vec2 f = abs(fract(b) - .5) * 2.; return (1. - smoothstep(.78, .98, max(f.x, f.y))) * .7 + vn(q * 9.) * .3; } return vn(q * 3.) * .5 + vn(q * 11.) * .3; }
void main() {
  if (vP.z > uCut) discard; int m = int(vM.x + .5); vec3 N = normalize(vN), c = vC * vC; float ao = vM.y;
  if (gl_FrontFacing && uCut < 90.) { o = vec4(tone(uCutC * uCutC * seen(vP)), 1.); return; } // the map is mirrored on screen, so "front" is the inside here: a flat section colour closes a cut wall
  float h = hgt(vP, m, N); if (m < 6) { vec3 px = dFdx(vP), py = dFdy(vP); float hx = dFdx(h), hy = dFdy(h); vec3 r1 = cross(py, N), r2 = cross(N, px); float det = dot(px, r1); vec3 g = sign(det) * (hx * r1 + hy * r2); N = normalize(abs(det) * N - (m == 4 ? .11 : m == 5 ? .09 : .05) * g); }
  if (m == 1) { vec2 w = (vec2(vn(vP.xy * 1.3), vn(vP.yx * 1.3 + 9.)) - .5) * .9 + (vec2(vn(vP.xy * 5.), vn(vP.yx * 5. + 3.)) - .5) * .3; vec3 p = texture(uPaint, (vP.xy + w) / uMap).rgb; c = p * p * (.78 + .3 * vn(vP.xy * .6) + .22 * vn(vP.xy * 7.)); }
  else if (m == 4) c *= .55 + .55 * h; else if (m == 3) c *= .7 + .45 * h; else if (m == 5) c *= .5 + .7 * h; else if (m < 6) c *= .82 + .3 * h;
  if (m == 6) { o = vec4(tone(c * uGlow * mix(1., seen(vP), .7)), 1.); return; } o = vec4(tone(c * lit(vP, N, sunAt(vP + normalize(vN) * .05), ao)), 1.);
}`;
const SPR_V = COMMON + `layout(location=0) in vec2 aQ; uniform vec3 uFoot; uniform vec4 uBox, uFrame; uniform vec2 uLight; out vec2 vT; out vec3 vP; // uBox: width, height, foot line, how far up the screen counts as height
void main() { float v = (aQ.y - uBox.z) * uBox.y; vec2 side = uLight.x > 8. ? uRT : uLight; vP = vec3(uFoot.xy + side * (aQ.x - .5) * uBox.x, uFoot.z + v / uElev.y); vT = uFrame.xy + vec2(aQ.x, 1. - aQ.y) * uFrame.zw; gl_Position = proj(vP); gl_Position.z -= .5 / 80.; }`;
const SPR_F = COMMON + LIGHT + `in vec2 vT; in vec3 vP; out vec4 o; uniform sampler2D tCol, tNor; uniform vec4 uTint, uFlash; uniform vec3 uFoot; uniform vec2 uGhost;
void main() { vec4 t = texture(tCol, vT, -.5); if (t.a < .35) discard; vec3 c = pow(t.rgb / t.a, vec3(2.2)), n = texture(tNor, vT, -.4).xyz;
  if (uGhost.x > .5) { o = vec4(uTint.rgb, uGhost.y); return; } c = mix(c, uTint.rgb * uTint.rgb * dot(c, vec3(.3, .5, .2)) * 1.7, n.z * uTint.a); n.xy = n.xy * 2. - 1.; n.z = sqrt(max(.05, 1. - dot(n.xy, n.xy)));
  vec3 N = normalize(vec3(uRT, 0.) * n.x + vec3(uFW * uElev.x, uElev.y) * n.y + vec3(-uFW * uElev.y, uElev.x) * n.z), P = vec3(vP.xy, max(uFoot.z + .02, vP.z));
  float s = sunAt(P + uSun * .9); o = vec4(tone(mix(c * (lit(P, N, s, 1.) + .06), uFlash.rgb, uFlash.a)), smoothstep(.35, .7, t.a) * uGhost.y); }`;
const DEPTH_F = COMMON + `in vec3 vP; uniform float uCut; void main() { if (vP.z > uCut) discard; }`, DEPTH_SF = COMMON + `in vec2 vT; uniform sampler2D tCol; void main() { if (texture(tCol, vT).a < .5) discard; }`;
const SHADOW = s => s.replace(/gl_Position = proj\(([^)]*)\);( gl_Position\.z -= [^;]*;)?/, 'gl_Position = uShM * vec4($1, 1.);').replace('void main', 'uniform mat4 uShM; void main');
// Marks lie on the ground: 0 dot, 1 stripes, 2 dashed frame, 3 frame, 4 soft glow, 5 ring, 6 plain tile
const MARK_V = COMMON + `layout(location=0) in vec2 aQ; uniform vec4 uAt; out vec2 vQ; out vec3 vP; void main() { vQ = aQ * 2. - 1.; vP = vec3(uAt.xy + vQ * uAt.w, uAt.z); gl_Position = proj(vP); gl_Position.z -= .1 / 80.; }`;
const MARK_F = COMMON + `in vec2 vQ; in vec3 vP; out vec4 o; uniform vec4 uCol; uniform int uKind; void main() { float r = length(vQ), m = max(abs(vQ.x), abs(vQ.y)), a = 1., w = fwidth(r) * 1.5;
  if (uKind == 0) a = 1. - smoothstep(1. - w, 1., r); else if (uKind == 1) a = smoothstep(-.12, .12, sin((vP.x + vP.y) * 13. - uTime * 2.)) * .85 + .15; else if (uKind == 2) { float p = abs(vQ.x) > abs(vQ.y) ? vQ.y : vQ.x; a = step(.86, m) * step(.0, sin(p * 12.)); } else if (uKind == 3) a = smoothstep(.84, .86, m);
  else if (uKind == 4) a = (1. - r) * (1. - r) * step(r, 1.); else if (uKind == 5) a = smoothstep(.8 - w, .8, r) * (1. - smoothstep(1. - w, 1., r)); o = vec4(uCol.rgb, uCol.a * a); }`;

const hex = c => { if (typeof c !== 'string') return c; const n = parseInt(c.slice(1, 7), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const MAT = { plain: 0, ground: 1, plaster: 2, wood: 3, tiles: 4, stone: 5, glow: 6 };

/** Collects triangles. Every shape takes a colour, a material and `ao` (0 to 1: how open to the sky it is). */
export class Builder {
  constructor() { this.v = []; }
  tri(a, b, c, n, col, mat, ao) { for (const [p, k] of [[a, 0], [b, 1], [c, 2]]) this.v.push(...p, ...n, ...col, mat, Array.isArray(ao) ? ao[k] : ao); }
  /** Corners in order round the edge; `out` is a rough outward direction, used to pick which side is the front. */
  quad(a, b, c, d, out, col, mat = 0, ao = 1) { col = hex(col); let n = norm(cross(b.map((x, i) => x - a[i]), d.map((x, i) => x - a[i]))); const o = Array.isArray(ao) ? ao : [ao, ao, ao, ao]; if (!isFinite(n[0]) || Math.hypot(...n) < .5) n = norm(cross(c.map((x, i) => x - a[i]), d.map((x, i) => x - a[i])));
    if (dot(n, out) < 0) { [b, d] = [d, b]; n = n.map(x => -x); this.tri(a, b, c, n, col, mat, [o[0], o[3], o[2]]); this.tri(a, c, d, n, col, mat, [o[0], o[2], o[1]]); } else { this.tri(a, b, c, n, col, mat, [o[0], o[1], o[2]]); this.tri(a, c, d, n, col, mat, [o[0], o[2], o[3]]); } return this; }
  /** Sides darken toward the foot (`foot`), which grounds the box. */
  box(x0, y0, z0, x1, y1, z1, col, mat = 0, { foot = .55, top = 1, topCol = col, bottom = false } = {}) { const ao = [foot, foot, 1, 1], s = (a, b, n) => this.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1], n, col, mat, ao);
    s([x0, y0], [x1, y0], [0, -1, 0]); s([x1, y0], [x1, y1], [1, 0, 0]); s([x1, y1], [x0, y1], [0, 1, 0]); s([x0, y1], [x0, y0], [-1, 0, 0]); this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], topCol, mat, top); if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], col, mat, .5); return this; }
  /** A turned shape: rings of [radius, height] from the bottom up. */
  lathe(x, y, rings, col, mat = 0, n = 12, ao = .8) { const p = (r, z, i) => { const a = i / n * Math.PI * 2; return [x + r * Math.cos(a), y + r * Math.sin(a), z]; }; for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) { const [r0, z0] = rings[j], [r1, z1] = rings[j + 1], a = (i + .5) / n * Math.PI * 2, k = z1 - z0, s = r0 - r1; this.quad(p(r0, z0, i), p(r0, z0, i + 1), p(r1, z1, i + 1), p(r1, z1, i), [Math.cos(a) * k, Math.sin(a) * k, s || .001], col, mat, ao); } return this; }
}

/** `canvas` is the game's own 2D canvas; the 3D canvas goes underneath it. Throws without WebGL 2, so the caller can keep its flat view. */
export async function createIso(canvas, { elev = 40, yaw = 45, sprites = {}, folder = '', maxDpr = 2, sun = null, antialias = true, clear = [0, 0, 0, 1] } = {}) {
  const el = document.createElement('canvas'), gl = el.getContext('webgl2', { antialias, alpha: clear[3] < 1, premultipliedAlpha: true }); if (!gl) throw Error('no WebGL 2');
  el.className = 'iso'; el.style.cssText = 'position:absolute;pointer-events:none;z-index:-1;display:block'; canvas.before(el); document.body.style.background = 'none'; // z-index -1 sits above the page colour but would sit under a body colour
  const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); } return { p, u }; };
  const P = { surf: prog(SURF_V, SURF_F), spr: prog(SPR_V, SPR_F), mark: prog(MARK_V, MARK_F), shS: prog(SHADOW(SURF_V), DEPTH_F), shP: prog(SHADOW(SPR_V), DEPTH_SF) };
  const attrs = (buf, list, stride) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, buf); list.reduce((o, [i, n]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); return o + n; }, 0); gl.bindVertexArray(null); return a; };
  const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); const quad = attrs(qb, [[0, 2]], 2);
  const tex = (src, { mip = true, pre = false } = {}) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const image = async f => createImageBitmap(await (await fetch(folder + f)).blob(), { premultiplyAlpha: 'none' });
  const sheets = {}; await Promise.all(Object.entries(sprites).map(async ([k, row]) => { const [a, b] = await Promise.all([image(row.file), image(row.normals)]); sheets[k] = { ...row, col: tex(a, { pre: true }), nor: tex(b) }; }));
  let paint = tex(new ImageData(new Uint8ClampedArray([128, 128, 128, 255]), 1, 1), { mip: false }), mapSize = [1, 1];
  const rays = gl.createTexture(), rayBuf = new Float32Array(CONE_RAYS).fill(99); gl.bindTexture(gl.TEXTURE_2D, rays); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, CONE_RAYS, 1, 0, gl.RED, gl.FLOAT, rayBuf); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const SH = 2048, sh = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, sh); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SH, SH, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sh, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const E = elev * Math.PI / 180, se = Math.sin(E), ce = Math.cos(E); let th, RT, FW, cam = { x: 0, y: 0, z: 0, s: 40 }, W = 1, H = 1, k2 = 1; // s: pixels of the 2D canvas per tile
  const kit = {
    el, gl, MAT, sheets,
    setYaw(d) { kit.yaw = d; th = d * Math.PI / 180; RT = [Math.cos(th), -Math.sin(th)]; FW = [-Math.sin(th), -Math.cos(th)]; },
    mesh(b) { const d = new Float32Array(b.v), buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return { vao: attrs(buf, [[0, 3], [1, 3], [2, 3], [3, 2]], 11), n: d.length / 11, buf }; },
    free(m) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.buf); },
    /** The ground's colours: a canvas that covers the whole map, w by h tiles. The shader roughens its edges. */
    setPaint(cv, w, h) { gl.deleteTexture(paint); paint = tex(cv); mapSize = [w, h]; },
    /** Point the camera at tile (x, y), `s` canvas pixels per tile. Call before anything that converts positions. */
    look(x, y, s, z = 0) { cam = { x, y, z, s }; const r = canvas.getBoundingClientRect(); W = canvas.width; H = canvas.height; k2 = Math.min(1, maxDpr / Math.max(1, W / Math.max(1, r.width)));
      const w = Math.max(1, Math.round(W * k2)), h = Math.max(1, Math.round(H * k2)); if (el.width !== w || el.height !== h) { el.width = w; el.height = h; } el.style.left = canvas.offsetLeft + 'px'; el.style.top = canvas.offsetTop + 'px'; el.style.width = r.width + 'px'; el.style.height = r.height + 'px'; },
    /** Tile position to 2D canvas pixels. */
    at(x, y, z = 0) { const dx = x - cam.x, dy = y - cam.y; return [W / 2 + cam.s * (dx * RT[0] + dy * RT[1]), H / 2 - cam.s * ((dx * FW[0] + dy * FW[1]) * se + (z - cam.z) * ce)]; },
    /** 2D canvas pixels to the tile position on the plane z. */
    pick(px, py, z = 0) { const a = (px - W / 2) / cam.s, b = ((H / 2 - py) / cam.s - (z - cam.z) * ce) / se; return { x: cam.x + a * RT[0] + b * FW[0], y: cam.y + a * RT[1] + b * FW[1] }; },
    /** Screen direction (x right, y down) to map direction, for sticks and free movement. */
    turn(x, y) { return [x * RT[0] - y * FW[0], x * RT[1] - y * FW[1]]; },
    /** `u`: how many drawing units make a tile (1, or the cell size of code that draws in pixels). `k`: shrink or grow what is drawn. */
    flat(ctx, z = 0, u = 1) { const s = cam.s / u, [ox, oy] = kit.at(0, 0, z); ctx.setTransform(s * RT[0], -s * FW[0] * se, s * RT[1], -s * FW[1] * se, ox, oy); },
    upright(ctx, x, y, z = 0, u = 1, k = 1) { const s = cam.s / u * k, [px, py] = kit.at(x, y, z); ctx.setTransform(s, 0, 0, s, px - x * u * s, py - y * u * s); },
    /** Draws one frame.
     *  meshes: [{ mesh, cut }] (cut: hide everything above this height)
     *  sprites: [{ sheet, anim, t, x, y, z, face, scale, sx, sy, tint, tintA, flash, alpha, ghost }] (face: radians on the map; ghost: colour to show it in where something hides it)
     *  marks: [{ kind, x, y, z, r, color, a, add }]   lights: [{ x, y, z, r, color, power }]
     *  sun: { dir, color, sky, earth }   eye: { x, y, face, half, range, dark, reach(angle) } limits what is lit to what someone can see */
    draw({ meshes = [], sprites: list = [], marks = [], lights = [], sun: S = sun, eye = null, time = 0, glow = 1.6, cutColor = '#2b2b2b', radius = 24, shadows = true }) {
      const L = norm(S.dir), up = Math.abs(L[2]) > .95 ? [0, 1, 0] : [0, 0, 1], sx = norm(cross(up, L)), sy = cross(L, sx), R = radius, c0 = [cam.x, cam.y, 0], snap = v => Math.round(v * SH / 2 / R) / SH * 2 * R, ox = snap(dot(sx, c0)), oy = snap(dot(sy, c0)), oz = dot(L, c0), D = 60;
      const M = [sx[0] / R, sy[0] / R, -L[0] / D, 0, sx[1] / R, sy[1] / R, -L[1] / D, 0, sx[2] / R, sy[2] / R, -L[2] / D, 0, -ox / R, -oy / R, oz / D, 1];
      const use = q => { gl.useProgram(q.p); const u = q.u; gl.uniform3f(u.uCam, cam.x, cam.y, cam.z); gl.uniform2f(u.uZoom, 2 * cam.s / W, 2 * cam.s / H); gl.uniform2f(u.uElev, se, ce); gl.uniform2fv(u.uRT, RT); gl.uniform2fv(u.uFW, FW); gl.uniform1f(u.uTime, time); gl.uniformMatrix4fv(u.uShM, false, M); return u; };
      const bind = (u, n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, n); };
      const frame = (u, s, shadow) => { const h = sheets[s.sheet], a = h.anims[s.anim] ?? h.anims.idle, once = s.anim === 'attack' || s.anim === 'fall', f = Math.floor((s.t ?? 0) * a.fps), i = once ? Math.min(a.frames - 1, f) : f % a.frames, T = Math.PI * 2, k = (Math.round((-(s.face ?? 0) - th + Math.PI / 4) / T * a.dirs) % a.dirs + a.dirs) % a.dirs, id = a.at + k * a.frames + i, w = h.units * (s.scale ?? 1);
        gl.uniform3f(u.uFoot, s.x, s.y, s.z ?? 0); gl.uniform4f(u.uBox, w * (s.sx ?? 1), w * (s.sy ?? 1), h.foot, 0); gl.uniform4f(u.uFrame, (id % h.cols) / h.cols, Math.floor(id / h.cols) / h.rows, 1 / h.cols, 1 / h.rows); if (shadow) { const l = Math.hypot(L[0], L[1]) || 1; gl.uniform2f(u.uLight, -L[1] / l, L[0] / l); } else gl.uniform2f(u.uLight, 9, 9); bind(u.tCol, 0, h.col); return h; };
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      if (shadows) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); let u = use(P.shS); for (const m of meshes) if (m.cast !== false) { gl.uniform1f(u.uCut, m.cut ?? 99); gl.bindVertexArray(m.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, m.mesh.n); }
        gl.disable(gl.POLYGON_OFFSET_FILL); u = use(P.shP); gl.bindVertexArray(quad); for (const s of list) if ((s.alpha ?? 1) > .5) { frame(u, s, true); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
      else { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clear(gl.DEPTH_BUFFER_BIT); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, el.width, el.height); gl.clearColor(...clear); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (eye?.reach) { for (let i = 0; i < CONE_RAYS; i++) rayBuf[i] = eye.reach((i + .5) / CONE_RAYS * Math.PI * 2); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rays); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CONE_RAYS, 1, gl.RED, gl.FLOAT, rayBuf); }
      const near = lights.map(l => [Math.hypot(l.x - cam.x, l.y - cam.y) - l.r, l]).sort((a, b) => a[0] - b[0]).slice(0, MAX_LIGHTS).map(l => l[1]);
      const shade = u => { gl.uniform3fv(u.uSun, L); for (const [n, c] of [['uSunC', S.color], ['uSky', S.sky], ['uEarth', S.earth]]) gl.uniform3fv(u[n], c); bind(u.uSh, 3, sh); bind(u.uRays, 4, rays); gl.uniform1i(u.uNp, near.length); if (near.length) { gl.uniform4fv(u.uPt, near.flatMap(l => [l.x, l.y, l.z ?? 1, l.r])); gl.uniform3fv(u.uPc, near.flatMap(l => hex(l.color).map(v => v * v * (l.power ?? 1)))); }
        gl.uniform4f(u.uEye, eye?.x ?? 0, eye?.y ?? 0, eye?.face ?? 0, eye?.half ?? 4); gl.uniform3f(u.uCone, eye?.range ?? 0, eye?.soft ?? 1.5, eye ? 1 : 0); gl.uniform1f(u.uDark, eye?.dark ?? 1); };
      let u = use(P.surf); shade(u); bind(u.uPaint, 5, paint); gl.uniform2fv(u.uMap, mapSize); gl.uniform1f(u.uGlow, glow); gl.uniform3fv(u.uCutC, hex(cutColor)); for (const m of meshes) { gl.uniform1f(u.uCut, m.cut ?? 99); gl.bindVertexArray(m.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, m.mesh.n); }
      gl.enable(gl.BLEND); gl.depthMask(false); gl.bindVertexArray(quad); u = use(P.mark); for (const m of marks) { gl.blendFuncSeparate(gl.SRC_ALPHA, m.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform4f(u.uAt, m.x, m.y, (m.z ?? 0) + .015, m.r ?? .5); gl.uniform4f(u.uCol, ...hex(m.color), m.a ?? 1); gl.uniform1i(u.uKind, m.kind ?? 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); u = use(P.spr); shade(u); const far = s => (s.x - cam.x) * FW[0] + (s.y - cam.y) * FW[1], order = [...list].sort((a, b) => far(b) - far(a)), one = s => { const h = frame(u, s); bind(u.tNor, 1, h.nor); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      gl.depthFunc(gl.GREATER); for (const s of order) if (s.ghost) { gl.uniform4f(u.uTint, ...hex(s.ghost), 1); gl.uniform2f(u.uGhost, 1, .55); one(s); }
      gl.depthFunc(gl.LEQUAL); gl.depthMask(true); for (const s of order) { gl.uniform4f(u.uTint, ...(s.tint ? hex(s.tint) : [1, 1, 1]), s.tint ? s.tintA ?? 1 : 0); gl.uniform4f(u.uFlash, ...(s.flash ? hex(s.flash) : [1, 1, 1]), s.flash ? s.flashA ?? .5 : 0); gl.uniform2f(u.uGhost, 0, s.alpha ?? 1); one(s); }
      gl.bindVertexArray(null);
    },
  };
  kit.setYaw(yaw); return kit;
}
