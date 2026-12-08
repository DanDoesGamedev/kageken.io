// Usage: node scripts/test-noise.mjs — footsteps, radii, fade, combat ping.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { emitNoise, updateNoise, noiseMarked } from '../noise.js';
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
for (const [n, r] of ok) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(ok.every(o => o[1]) ? 0 : 1);
