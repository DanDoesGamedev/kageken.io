// Usage: node scripts/test-all.mjs — runs every data check and logic test.
import { spawnSync } from 'node:child_process';
const list = ['validate-manifest', 'validate-data', 'validate-art', 'test-art', 'test-village', 'test-terrain', 'test-movement', 'test-input', 'test-civilians', 'test-vision', 'test-noise', 'test-target', 'test-combat', 'test-abilities', 'test-consumables', 'test-round', 'test-bots', 'test-debug', 'test-options', 'test-signal', 'test-online', 'test-filter', 'test-speech'];
let bad = 0;
for (const s of list) { const r = spawnSync('node', [new URL(`./${s}.mjs`, import.meta.url).pathname], { encoding: 'utf8' }); console.log(r.status === 0 ? 'ok  ' : 'FAIL', s); if (r.status) { bad++; console.log(r.stdout + r.stderr); } }
process.exit(bad ? 1 : 0);
