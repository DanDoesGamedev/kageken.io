// Usage: node scripts/validate-art.mjs — checks art/art.json: modules installed, sprite files exist, match rules resolve.
import fs from 'node:fs';
import { validateArt } from '../art/modules/.core/resolve.js';
const root = new URL('..', import.meta.url).pathname;
const cfg = JSON.parse(fs.readFileSync(root + 'art/art.json', 'utf8'));
const T = JSON.parse(fs.readFileSync(root + 'data/tunables.json', 'utf8'));
const errors = validateArt(cfg, { exists: p => fs.existsSync(root + p), installed: n => fs.existsSync(`${root}art/modules/${n}/module.json`), looks: T.civilian_looks });
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('art.json ok');
