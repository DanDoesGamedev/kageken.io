// Usage: node scripts/balance.mjs [--rounds 50] [--seeds a,b,c] [--players 4,6,8] [--tier easy]
// Headless bot-only rounds; prints win %, round length, win causes and a PASS/FAIL balance gate (thresholds: tunables gate_*).
import { T, runRound } from './sim.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const rounds = +arg('rounds', 50), players = arg('players', '4,6,8').split(',').map(Number), tier = arg('tier', 'easy');
const seeds = arg('seeds', null)?.split(',');
if (tier !== 'easy') { console.error(`Only the easy bot tier exists (got "${tier}")`); process.exit(2); }
const pct = (n, d) => (100 * n / d).toFixed(0) + '%', q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
const t0 = Date.now(), all = []; let simS = 0;
const rows = players.map(n => {
  const rs = []; for (let i = 0; i < (seeds ? seeds.length : rounds); i++) rs.push(runRound(seeds ? seeds[i] : `bal${n}-${i}`, n));
  all.push(...rs); rs.forEach(r => { simS += r.time; });
  const times = rs.map(r => r.time).sort((a, b) => a - b), why = {}; rs.forEach(r => { why[r.why] = (why[r.why] ?? 0) + 1; });
  return { n, rs, times, why };
});
const stat = rs => { const times = rs.map(r => r.time).sort((a, b) => a - b);
  return { ninja: rs.filter(r => r.team === 'ninja').length / rs.length, samurai: rs.filter(r => r.team === 'samurai').length / rs.length,
    median: q(times, 0.5), p10: q(times, 0.1), early: rs.filter(r => r.time < T.gate_early_s).length / rs.length }; };
const gate = s => s.ninja >= T.gate_win_min && s.ninja <= T.gate_win_max && s.samurai >= T.gate_win_min && s.samurai <= T.gate_win_max
  && s.median >= T.gate_median_min_s && s.median <= T.gate_median_max_s && s.early < T.gate_early_max;
console.log(`${all.length} rounds, tier ${tier}, ${(simS / ((Date.now() - t0) / 1000)).toFixed(0)}x real time\n`);
console.log('players | n | ninja | samurai | median s | p10 s | <60s | gate');
for (const r of [...rows.map(r => ({ label: r.n, rs: r.rs })), { label: 'all', rs: all }]) { const s = stat(r.rs);
  console.log(`${String(r.label).padEnd(7)} | ${r.rs.length} | ${pct(s.ninja, 1)} | ${pct(s.samurai, 1)} | ${s.median.toFixed(0)} | ${s.p10.toFixed(0)} | ${pct(s.early, 1)} | ${gate(s) ? 'PASS' : 'FAIL'}`); }
console.log('\nWin causes:'); const why = {}; all.forEach(r => { why[r.why] = (why[r.why] ?? 0) + 1; });
for (const [k, v] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`  ${pct(v, all.length)}  ${k}`);
const g = gate(stat(all)); console.log(`\nGATE: ${g ? 'PASS' : 'FAIL'} (each side ${T.gate_win_min * 100}-${T.gate_win_max * 100}%, median ${T.gate_median_min_s}-${T.gate_median_max_s} s, <${T.gate_early_max * 100}% under ${T.gate_early_s} s)`);
process.exit(0);
