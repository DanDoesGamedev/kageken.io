// Usage: node scripts/test-art.mjs — art load order, sprite matching, particle engine.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deepMerge, loadOrder, mergePresets, pickSprite, validateArt } from '../art/modules/.core/resolve.js';
import { createFx } from '../art/modules/.core/fx.js';

assert.deepEqual(loadOrder(['sprite-static']), ['.core', 'sprite-static', '.game']);
const files = { '.core': { fx: { dust: { life: [1, 1], size: [1, 1] } } }, 'sprite-static': { motion: { run_mult: 1.25 }, fx: { dust: { size: [2, 2] } } }, '.game': { fx: { dust: { size: [3, 3] } } } };
const m = mergePresets(files, loadOrder(['sprite-static']));
assert.deepEqual(m.fx.dust.size, [3, 3], '.game beats module');
assert.deepEqual(m.fx.dust.life, [1, 1], 'core base survives');
assert.equal(m.motion.run_mult, 1.25);
assert.deepEqual(deepMerge({ a: { b: 1, c: 2 } }, { a: { b: 9 } }), { a: { b: 9, c: 2 } });

const g = { match: [{ when: { role: 'samurai' }, sprite: 'samurai' }, { sprite: 'civilian_{look}' }] };
assert.equal(pickSprite(g, { role: 'samurai' }), 'samurai');
assert.equal(pickSprite(g, { role: 'ninja', look: 3 }), 'civilian_3', 'ninja use civilian looks');

const bad = validateArt({ modules: ['x'], groups: { units: { module: 'x', sprites: { a: { file: 'nope.svg', height: 1, anchor: [0, 0] } }, match: [{ sprite: 'b' }] } } }, { exists: () => false, installed: () => false, looks: 1 });
assert.ok(bad.length >= 3, 'validator reports missing module, file and sprite');

const T = JSON.parse(fs.readFileSync(new URL('../data/tunables.json', import.meta.url)));
const core = JSON.parse(fs.readFileSync(new URL('../art/modules/.core/fx.json', import.meta.url)));
let seed = 1; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const fx = createFx(core, { ...T, art_max_particles: 5 }, rand);
for (let i = 0; i < 10; i++) fx.emit('hit', 0, 0);
assert.ok(fx.count <= 5, 'particle cap holds');
for (let i = 0; i < 30; i++) fx.update(0.1);
assert.equal(fx.count, 0, 'particles expire');
fx.emit('nope', 0, 0); assert.equal(fx.count, 0, 'unknown preset ignored');
createFx(core, { ...T, art_fx: false }, rand).emit('hit', 0, 0);
console.log('art ok');
