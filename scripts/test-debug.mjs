// Usage: node scripts/test-debug.mjs — debug commands (#118) and bot-vs-bot watch setup (#119).
import { data, make, tick, T } from './sim.mjs';
import { runDebug, debugAllowed } from '../debug.js';
import { setupRound, updateView } from '../round.js';
import { initBot } from '../bots.js';
const res = [], t = (n, r) => res.push([n, r]);
{ const w = make('d'), p = w.player, n = w.entities.length;
  runDebug(w, 'spawn_civilians'); t('spawn adds civilians', w.entities.length === n + 5 && w.entities.slice(-5).every(e => e.role === 'civilian' && e.ai));
  const a = w.entities.filter(e => e.alive).length; runDebug(w, 'kill_nearest'); t('kill_nearest kills one unit, never the player or target', w.entities.filter(e => e.alive).length === a - 1 && p.alive && w.target.alive);
  p.hp = 1; runDebug(w, 'heal'); t('heal restores full HP', p.hp === p.maxHp);
  runDebug(w, 'reveal_all'); t('reveal_all toggles a flag', w.debug.revealAll === true); runDebug(w, 'reveal_all'); t('...and back', w.debug.revealAll === false);
  runDebug(w, 'speed'); t('speed steps to x2', p.speedMult === 2);
  const s0 = w.target.routeS; runDebug(w, 'route_jump'); t('route_jump moves the target on 10 %', Math.abs(w.target.routeS - s0 - 0.1 * w.target.route.total) < 1e-6);
  const c0 = p.loadout[0].charges; runDebug(w, 'give_charges'); t('give_charges adds a charge to each slot', p.loadout[0].charges === c0 + 1);
  w.online = true; t('never available in online play', !debugAllowed(w) && runDebug(w, 'heal') === null); }
{ const w = setupRound(data, { seed: 'w', role: 'watch', players: 6 }); w.entities.forEach(e => e.bot && initBot(w, e));
  t('watch: every player slot is a bot, including the local one', w.watch && w.entities.filter(e => e.role !== 'civilian' && e.role !== 'dog' && e.role !== 'target').every(e => e.bot));
  let win = null; for (let i = 0; i < 20 * 400 && !win; i++) win = tick(w); t('watch: the round plays out with no input', !!win || w.time >= 400);
  const w2 = setupRound(data, { seed: 'w', role: 'watch', players: 6 }); w2.player.alive = false; updateView(w2, false); t('watch: the view leaves a dead unit', w2.view !== w2.player && w2.view.alive);
  const v = w2.view; updateView(w2, true); t('watch: Tab cycles to another unit', w2.view !== v); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
