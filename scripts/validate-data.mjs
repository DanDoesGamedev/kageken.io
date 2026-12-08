// Usage: node scripts/validate-data.mjs
import { readFileSync } from 'node:fs';
import { FILES, validate } from '../data.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const tunables = read('tunables');
const raw = Object.fromEntries(FILES.map(f => [f, read(f)]));
const errors = validate(raw, tunables);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('data OK');
