// Usage: node scripts/validate-art.mjs — checks art/art.json: modules installed, sprite files exist, match rules resolve.
// A game that has not adopted art modules yet (no art/art.json) passes.
import fs from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
if (!fs.existsSync(root + 'art/art.json')) { console.log('no art/art.json: skipped'); process.exit(0); }
const { validateArt } = await import('../art/modules/.core/resolve.js');
const cfg = JSON.parse(fs.readFileSync(root + 'art/art.json', 'utf8'));
const T = JSON.parse(fs.readFileSync(root + 'data/tunables.json', 'utf8'));
const errors = validateArt(cfg, { exists: p => fs.existsSync(root + p), installed: n => fs.existsSync(`${root}art/modules/${n}/module.json`), looks: T.civilian_looks ?? 1 });
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('art.json ok');
