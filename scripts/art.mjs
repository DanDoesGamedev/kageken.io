// Usage: node scripts/art.mjs list | add <module...> | update   [--from <dir>]
// Copies art modules from a source stack (--from <dir>, or $DDGD_ART_STACK, or stack/art; in Kageken that is DDGD.io/stack/art) into art/modules/.
// Never overwrites: a file that already exists and differs is reported and kept (your local edits win).
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2), fi = argv.indexOf('--from');
const from = path.resolve(fi >= 0 ? argv.splice(fi, 2)[1] : process.env.DDGD_ART_STACK ?? 'stack/art');
const [cmd, ...names] = argv, dest = path.resolve('art/modules'), cfgPath = path.resolve('art/art.json');
const dirs = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : [];
const readCfg = () => fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : { modules: [], groups: {} };

function copyKeep(src, dst) {
  const out = { added: 0, same: 0, kept: [] };
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { const r = copyKeep(s, d); out.added += r.added; out.same += r.same; out.kept.push(...r.kept); }
    else if (!fs.existsSync(d)) { fs.copyFileSync(s, d); out.added++; }
    else if (fs.readFileSync(s).equals(fs.readFileSync(d))) out.same++;
    else out.kept.push(path.relative(process.cwd(), d));
  }
  return out;
}
const report = (n, r) => console.log(`${n}: ${r.added} added, ${r.same} unchanged${r.kept.length ? `, ${r.kept.length} differ (kept): ${r.kept.join(', ')}` : ''}`);

if (!fs.existsSync(from)) { console.error(`Source stack not found: ${from} (use --from <dir>)`); process.exit(1); }
if (cmd === 'list') {
  const cfg = readCfg();
  console.log('available:', dirs(from).join(', '));
  console.log('installed:', dirs(dest).join(', ') || '(none)', '| in art.json:', cfg.modules.join(', ') || '(none)');
} else if (cmd === 'add' && names.length) {
  const cfg = readCfg();
  for (const n of ['.core', ...names]) {
    if (!dirs(from).includes(n)) { console.error(`Unknown module: ${n}`); process.exit(1); }
    report(n, copyKeep(path.join(from, n), path.join(dest, n)));
  }
  fs.mkdirSync(path.join(dest, '.game'), { recursive: true });
  const gm = path.join(dest, '.game/module.json'); // list override files here, e.g. "presets": ["motion", "fx"]
  if (!fs.existsSync(gm)) fs.writeFileSync(gm, JSON.stringify({ name: '.game', kind: 'game', presets: [] }, null, 2) + '\n');
  for (const n of names) if (!n.startsWith('.') && !cfg.modules.includes(n)) cfg.modules.push(n);
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
} else if (cmd === 'update') {
  for (const n of dirs(dest).filter(n => n !== '.game')) report(n, copyKeep(path.join(from, n), path.join(dest, n)));
} else { console.error('Usage: node scripts/art.mjs list | add <module...> | update [--from <dir>]'); process.exit(1); }
