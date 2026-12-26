// Usage: node scripts/test-online.mjs — host and joiner sessions over a simulated link with delay, jitter and loss (#18).
import { data, T } from './sim.mjs';
import { rig } from './rig.mjs';
import { JoinPlay } from '../online.js';
import { setupRound } from '../round.js';
import { control } from '../tick.js';
import { cleanCmd, makeCmd, remember, rewound } from '../sync.js';
const res = [], t = (n, r) => res.push([n, !!r]);

{ const r = rig(); r.run(1); r.quiet(); r.e.x = 40; r.e.y = r.w.village.route[1].y; r.run(1); const me = r.join.world.player, x0 = me.x;
  let worst = 0, back = 0, wt = 0; const step = (inp, s) => { for (let i = 0; i < s * 60; i++) { const px = me.x, py = me.y; r.frame(inp); worst = Math.max(worst, Math.hypot(me.x - px, me.y - py) * 60); if (r.join.world.time < wt) back++; wt = r.join.world.time; } };
  r.frame({ x: 1, y: 0 }); t('own movement shows on the very next frame', me.x > x0);
  step({ x: 1, y: 0 }, 1.5); step({ x: 0, y: 1 }, 0.4); step({ x: -1, y: 0, run: true }, 1); t('no jumps at 200 ms round trip, 5 % loss', worst < T.ninja_run_speed * 1.15); t('the clock never runs backwards', !back);
  step({}, 1); t('host and joiner end on the same spot', Math.hypot(me.x - r.e.x, me.y - r.e.y) < 0.02);
  step({}, 4); r.frame({ x: 1, y: 0, run: true }); step({ x: 1, y: 0, run: true }, 0.5); t('a sprint and its breath agree on both sides', me.sprinting && Math.abs(me.wind - r.e.wind) < 0.35 && me.wind < 0.7); step({}, 1); t('the sprint ends on the same spot', Math.hypot(me.x - r.e.x, me.y - r.e.y) < 0.05);
  { const r = rig({ role: 'samurai' }); r.run(1); r.quiet(); const me = r.join.world.player; r.e.x = 40; r.e.y = r.w.village.route[1].y; r.run(1); let skid = false; const go = (inp, s) => { for (let i = 0; i < s * 60; i++) { r.frame(inp); skid ||= !!r.e.skid; } };
    go({ x: 1, y: 0, run: true }, 1.2); go({ x: -1, y: 0, run: true }, 1); go({}, 1); t('a samurai skid ends on the same spot for both', skid && me.role === 'samurai' && Math.hypot(me.x - r.e.x, me.y - r.e.y) < 0.05); }
  r.frame({ atk: { aim: null }, look: { x: 0, y: 1 } }); r.frame({ look: { x: 0, y: 1 } }); t('the wind-up starts at once, the way you point', !!me.windup && me.dir.y > 0.99 && r.w.time < 99); step({}, 1); t('the host saw the same swing', r.e.swipeAt > 0 && r.e.dir.y > 0.99);
  r.frame({ slots: ['smoke'] }); step({}, 0.6); t('an item is spent on the host and the joiner sees it', r.e.loadout.find(l => l.id === 'smoke').charges === 0 && me.loadout.find(l => l.id === 'smoke').charges === 0 && r.join.world.clouds.length === 1); }
{ // a runner crossing in front: the joiner strikes so that its own screen shows a hit once the wind-up is over
  const strike = rewind => { const r = rig({ seed: 'hit' }); r.run(1); r.quiet(); const keep = T.net_rewind_max_s; if (!rewind) T.net_rewind_max_s = 0; const v = r.w.entities.find(x => x.role === 'civilian'), y = r.w.village.route[1].y; r.e.x = 30; r.e.y = y; r.e.onRoof = false; v.x = 22; v.y = y - 1; r.run(0.5);
    let hit = false; for (let i = 0; i < 180; i++) { v.x += 7 / 60; const s = r.join.world.entities.find(x => x.id === r.host.seats.get('j1').ids.get(v.id)), go = !hit && s && s.x > 29.1; if (go) hit = true; r.frame(go ? { atk: { aim: { x: s.x + 7 * T.sword_windup_s, y: s.y } } } : {}); }
    T.net_rewind_max_s = keep; return v.hp < 9999; };
  t('a strike on what the screen shows hits a runner (rewind)', strike(true)); t('...and would miss without the rewind', !strike(false)); }
{ const r = rig({ seed: 'fast', loss: 0 }); r.run(1); r.quiet(); r.e.x = 40; r.e.y = r.w.village.route[1].y; const x0 = r.e.x; let n = 1000;
  for (let i = 0; i < 60; i++) { r.host.hear('j1', { g: 1, c: Array.from({ length: 5 }, () => makeCmd(++n, 0.1, { x: 1, y: 0, run: true }, 0)) }); r.w.time += 1 / 60; r.host.moves(1 / 60); }
  t('sending time faster than it passes gains no speed', r.e.x - x0 < T.ninja_run_speed * (1 + T.net_queue_max_s) + 0.5); }
{ const r = rig({ seed: 'stall', loss: 0 }); r.run(1, { x: 1, y: 0 }); const s = r.host.seats.get('j1'); for (let i = 1; i <= 90; i++) s.queue.push(cleanCmd(makeCmd(s.got + i, 1 / 60, { x: 0, y: 0 }, 0))); s.got += 90;
  r.w.time += 1 / 60; r.host.moves(1 / 60); t('after a stall the host catches up instead of lagging', s.queue.reduce((a, c) => a + c.d, 0) / 1000 <= 2 * T.net_queue_max_s + 0.1); }
t('malformed commands are dropped', [null, 1, {}, { n: 1 }, { n: 1, d: 1e9, x: 0, y: 0 }, { n: 1, d: 16, x: NaN, y: 0 }, { n: 1, d: 16, x: 5, y: 0 }, { n: '1', d: 16, x: 0, y: 0 }].every(c => cleanCmd(c) === null));
{ const c = cleanCmd({ n: 1, d: 16, x: 0, y: 0, s: ['constructor', 5, '__proto__'], p: ['__proto__', 1, 2], a: ['x', 1] }), r = rig({ seed: 'odd' }); t('unknown slots do nothing', c.a === null && c.s.length === 2 && (() => { control(r.w, r.e, { x: 0, y: 0, atk: null, tap: c.p, slots: c.s }, 0.016); return true; })()); }
{ const r = rig({ seed: 'die' }); r.run(1); r.quiet(); r.e.hp = 0; r.e.alive = false; r.e.diedAt = r.w.time; r.run(0.6); const a = r.join.world.view; t('a dead joiner watches a living teammate', !r.join.world.player.alive && a !== r.join.world.player && a.role === 'ninja' && a.alive);
  r.frame({ next: true }); r.run(0.5); t('Tab moves the joiner on to the next player', r.join.world.view !== a); r.host.drop('j1'); t('a leaver becomes a bot', r.e.bot && !r.host.seats.size); }
{ const r = rig({ seed: 'late' }); r.run(1); const e = r.host.join('j2', 'Yuki'); t('a late joiner takes over a living bot (#20)', e && e.alive && !e.bot && !e.ai && e.name === 'Yuki' && r.host.seats.has('j2')); const x = e.x, y = e.y; r.run(2); t('...which then stands still until they move', Math.hypot(e.x - x, e.y - y) < 1); r.host.drop('j2'); t('...and goes back to a bot when they leave', e.bot && /^Bot/.test(e.name)); let moved = 0; r.run(10, () => { moved = Math.max(moved, Math.hypot(e.x - x, e.y - y)); return {}; }); t('...that carries on playing', moved > 2);
  r.w.winner = { team: 'ninja', why: '' }; t('nobody is seated after the round is decided', r.host.join('j3', 'Aki') === null); }
{ const w = setupRound(data, { seed: 'rw', role: 'ninja', players: 4 }), e = w.entities[1]; e.x = 10; remember(w); w.time += 0.2; e.x = 12; remember(w); w.time += 0.05; e.x = 13; let seen; rewound(w, w.time - 0.25, null, () => { seen = e.x; }); t('rewind shows the past and puts everyone back', seen === 10 && e.x === 13); }
{ const r = rig({ seed: 'size', players: 8 }); r.run(4); console.log(`traffic per joiner: ${(r.bytes.down / 4 / 1024).toFixed(0)} KB/s down, ${(r.bytes.up / 4 / 1024).toFixed(0)} KB/s up`); }
{ const net = { quick() {} }, kit = ['rope', 'chat', 'caltrops'], w = new JoinPlay(net, data, { g: 1, seed: 'on', role: 'ninja', name: 'Ken', kit }, 0).world; t('a joiner gets the items the host names, in that order', w.player.loadout.map(l => l.id).join() === kit.join()); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
