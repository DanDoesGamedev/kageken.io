// Usage: node scripts/test-noise.mjs — footsteps, radii, fade, combat ping.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { emitNoise, updateNoise, noiseMarked } from '../noise.js';
import { markKind, edgeSize, trackArrows } from '../render.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), noise: by(read('noise')) };
const world = { data, T, time: 0, entities: [], clouds: [] };
const mk = (u, x, speed = 0, sprinting = false) => { const e = { unit: data.units[u], x, y: 0, speed, sprinting, alive: true, events: [], pingUntil: 0 }; world.entities.push(e); return e; };
const listener = mk('samurai', 0);
const ninjaWalk = mk('ninja', 5, 4), ninjaRun = mk('ninja', 7, 7), samWalk = mk('samurai', 7.5, 4), samRun = mk('samurai', 19, 9, true), far = mk('ninja', 30, 7);
updateNoise(world);
const m = e => noiseMarked(world, listener, e);
const ok = [
  ['ninja walk is silent', !m(ninjaWalk)], ['ninja run (r8) heard at 7', m(ninjaRun)], ['samurai walk (r8) heard at 7.5', m(samWalk)],
  ['samurai sprint (r20) heard at 19', m(samRun)], ['beyond radius not heard', !m(far)],
];
world.time = 0.9; ok.push(['still marked 0.9 s after', m(ninjaRun)]);
world.time = 1.1; ok.push(['faded 1.1 s after', !m(ninjaRun)]);
const f = mk('ninja', 2); world.time = 5; emitNoise(world, f, 'combat');
ok.push(['combat pings everyone', f.pingUntil > world.time]);
{ // #116: every noise source gives an indicator to a listener inside its radius (combat as a ping), none outside; size grows with radius
  const ids = Object.keys(data.noise), sizes = [];
  for (const id of ids) { const r = data.noise[id].radius, w = { data, T, time: 100, entities: [], clouds: [] };
    const lis = { role: 'samurai', x: 0, y: 0 }, inn = { unit: data.units.ninja, x: r - 0.5, y: 0, alive: true, pingUntil: 0, markedUntil: 0 }, out = { ...inn, x: r + 5 };
    emitNoise(w, inn, id); emitNoise(w, out, id); const want = data.noise[id].pings_all ? 'ping' : 'noise';
    ok.push([`indicator for ${id} (r${r})`, markKind(w, lis, inn) === want && (want === 'ping' || markKind(w, lis, out) === null)]);
    sizes.push([r, edgeSize(T, 'noise', inn)]); }
  sizes.sort((a, b) => a[0] - b[0]); ok.push(['edge arrow grows with noise radius', sizes.every((s, i) => !i || s[1] >= sizes[i - 1][1]) && sizes.at(-1)[1] > sizes[0][1]]);
  ok.push(['pings and marks use the top size', edgeSize(T, 'ping', {}) === T.edge_px_max && edgeSize(T, 'mark', {}) === T.edge_px_max]); }
{ // #68: samurai get hollow arrows for living teammates and the target; ninja get none
  const sam = { role: 'samurai', alive: true }, sam2 = { role: 'samurai', alive: true }, dead = { role: 'samurai', alive: false }, tgt = { role: 'target', alive: true }, nin = { role: 'ninja', alive: true }, civ = { role: 'civilian', alive: true };
  const w = { entities: [sam, sam2, dead, tgt, nin, civ] }, a = trackArrows(w, sam);
  ok.push(['samurai track ally + target only', a.length === 2 && a.some(([e, k]) => e === sam2 && k === 'ally') && a.some(([e, k]) => e === tgt && k === 'target')]);
  const nin2 = { ...nin, id: 99 }; w.entities.push(nin2);
  ok.push(['ninja track ninja teammates only, never the target (#204)', (a2 => a2.length === 1 && a2[0][0] === nin2 && a2[0][1] === 'ally')(trackArrows(w, nin))]); }
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
