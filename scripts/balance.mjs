// Usage: node scripts/balance.mjs [--rounds 60] [--set key=value,key=value | key=json;key=json] [--seeds a,b,c] [--players 4,6,8] [--tier easy | --ninja-tier hard --samurai-tier easy] [--round 2 (ninja bring random kits, not the fixed one)] [--biome city] [--jobs N]
// Headless bot-only rounds; prints win % with a 95 % interval, round length, win causes and a PASS/FAIL balance gate (thresholds: tunables gate_*).
// #174: every round has its own seed (size + round index) so one change in a round's random draws never shifts the rest; rounds run in parallel worker threads; the gate uses the interval, not one number.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { T, data, runRound } from './sim.mjs';
// --set key=value,key=value overrides tunables for this run only (read at runtime by the sim; unit rows resolved at import keep their values).
const setArg = process.argv.indexOf('--set'); if (setArg > 0) for (const kv of process.argv[setArg + 1].split(process.argv[setArg + 1].includes(';') ? ';' : ',')) { const [k, v] = kv.split('='); T[k] = JSON.parse(v); }
// --tier-set hard.bot_fight_min=1,normal.bot_evade_chance=0.3 overrides a bot level's own settings for this run (#23).
const tierArg = process.argv.indexOf('--tier-set'); if (tierArg > 0) for (const kv of process.argv[tierArg + 1].split(',')) { const [k, v] = kv.split('='), [id, key] = k.split('.'); data.bots[id].set[key] = JSON.parse(v); }
if (!isMainThread) { // worker: run one chunk of rounds
  parentPort.postMessage(workerData.jobs.map(j => ({ n: j.n, ...runRound(j.seed, j.n, 600, workerData.tiers, workerData.round) })));
} else {
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const rounds = +arg('rounds', 60), players = arg('players', '4,6,8').split(',').map(Number), tier = arg('tier', 'easy');
const tiers = { ninja: arg('ninja-tier', tier), samurai: arg('samurai-tier', tier) };
const biome = arg('biome', '') && arg('biome', '') + ':', seeds = arg('seeds', null)?.split(','), jobsN = Math.max(1, +arg('jobs', Math.min(cpus().length, 8)));
for (const t of Object.values(tiers)) if (!data.bots[t]) { console.error(`Unknown bot tier "${t}" (use ${Object.keys(data.bots).join(', ')})`); process.exit(2); }
const pct = (n, d) => (100 * n / d).toFixed(0) + '%', q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
// 95 % Wilson score interval for k wins in n rounds.
const wilson = (k, n) => { if (!n) return [0, 1]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - m) / d, (c + m) / d]; };
const t0 = Date.now(), list = [];
for (const n of players) for (let i = 0; i < (seeds ? seeds.length : rounds); i++) list.push({ n, seed: seeds ? seeds[i] : `${biome}bal${n}-${i}` });
const chunks = Array.from({ length: jobsN }, (_, k) => list.filter((_, i) => i % jobsN === k)).filter(c => c.length);
const parts = await Promise.all(chunks.map(jobs => new Promise((res, rej) => { const w = new Worker(new URL(import.meta.url), { workerData: { jobs, tiers, round: +arg('round', 1) }, argv: process.argv.slice(2) }); w.on('message', res); w.on('error', rej); })));
const all = parts.flat(), simS = all.reduce((s, r) => s + r.time, 0);
const rows = players.map(n => ({ n, rs: all.filter(r => r.n === n) }));
const stat = rs => { const times = rs.map(r => r.time).sort((a, b) => a - b), nj = rs.filter(r => r.team === 'ninja').length, sm = rs.filter(r => r.team === 'samurai').length;
  return { ninja: nj / rs.length, samurai: sm / rs.length, nI: wilson(nj, rs.length), sI: wilson(sm, rs.length),
    median: q(times, 0.5), p10: q(times, 0.1), early: rs.filter(r => r.time < T.gate_early_s).length / rs.length }; };
// Gate: pass unless the interval is wholly outside the allowed band (a noisy small sample cannot fail a side; a clear miss does).
const inBand = ([lo, hi]) => hi >= T.gate_win_min && lo <= T.gate_win_max;
const gate = s => inBand(s.nI) && inBand(s.sI) && s.median >= T.gate_median_min_s && s.median <= T.gate_median_max_s && s.early < T.gate_early_max;
const iv = ([lo, hi]) => `${Math.max(0, lo * 100).toFixed(0)}-${Math.min(100, hi * 100).toFixed(0)}%`;
console.log(`${all.length} rounds, ninja ${tiers.ninja} v samurai ${tiers.samurai}, ${jobsN} workers, ${(simS / ((Date.now() - t0) / 1000)).toFixed(0)}x real time\n`);
console.log('players | n | ninja (95%) | samurai | median s | p10 s | <60s | gate');
for (const r of [...rows.map(r => ({ label: r.n, rs: r.rs })), { label: 'all', rs: all }]) { const s = stat(r.rs);
  console.log(`${String(r.label).padEnd(7)} | ${r.rs.length} | ${pct(s.ninja, 1)} [${iv(s.nI)}] | ${pct(s.samurai, 1)} | ${s.median.toFixed(0)} | ${s.p10.toFixed(0)} | ${pct(s.early, 1)} | ${gate(s) ? 'PASS' : 'FAIL'}`); }
console.log('\nWin causes:'); const why = {}; all.forEach(r => { why[r.why] = (why[r.why] ?? 0) + 1; });
for (const [k, v] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`  ${pct(v, all.length)}  ${k}`);
const g = gate(stat(all)); console.log(`\nGATE: ${g ? 'PASS' : 'FAIL'} (each side's 95% interval reaches ${T.gate_win_min * 100}-${T.gate_win_max * 100}%, median ${T.gate_median_min_s}-${T.gate_median_max_s} s, <${T.gate_early_max * 100}% under ${T.gate_early_s} s)`);
process.exit(0);
}
