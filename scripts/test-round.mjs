// Usage: node scripts/test-round.mjs — team split, win conditions, spectate.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { setupRound, checkWin, updateView, dealSides, splitSeats, openSeat } from '../round.js';
import { kill } from '../combat.js';
import { isTeammate, targetKnown, SHAPES } from '../render.js';
import { useConsumable } from '../consumables.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), chunks: by(read('chunks')), consumables: by(read('consumables')), noise: by(read('noise')), abilities: by(read('abilities')) };
const res = [], t = (n, r) => res.push([n, r]);
const cnt = (w, r) => w.entities.filter(e => e.role === r).length;
for (const [n, nn, ss] of [[2, 1, 1], [3, 2, 1], [4, 2, 2], [5, 3, 2], [6, 4, 2], [7, 5, 2], [8, 5, 3]]) { const w = setupRound(data, { seed: 's', role: 'random', players: n }); t(`${n} players = ${nn}N:${ss}S, ninja_per_samurai 2, min 2 per team from 4 up (#221)`, cnt(w, 'ninja') === nn && cnt(w, 'samurai') === ss); }
{ const w = setupRound(data, { seed: 's', role: 'samurai', players: 8 }); t('chosen role honoured, 1 human + bots', w.player.role === 'samurai' && w.entities.filter(e => e.bot).length === 7);
  t('every ninja has a loadout', w.entities.filter(e => e.role === 'ninja').every(e => e.loadout?.map(l => l.id).join() === 'kunai,smoke,disguise')); t('civilian_count civilians + target', cnt(w, 'civilian') === Math.round(T.civilian_count * w.village.share) && cnt(w, 'target') === 1);
  t('no winner at start', !checkWin(w)); }
{ const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }); kill(w, w.target, w.player); t('target dead = ninja win', checkWin(w)?.team === 'ninja'); }
{ const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }); w.entities.filter(e => e.role === 'samurai').forEach(e => kill(w, e, null)); t('all samurai dead = ninja win', checkWin(w)?.team === 'ninja'); }
{ const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }); w.entities.filter(e => e.role === 'ninja').forEach(e => kill(w, e, null)); t('all ninja dead = samurai win', checkWin(w)?.team === 'samurai'); }
{ const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }); w.target.arrived = true; t('target at B = samurai win', checkWin(w)?.team === 'samurai'); }
{ const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }); kill(w, w.player, null); updateView(w);
  t('dead player spectates a living ninja', w.view !== w.player && w.view.alive && w.view.role === 'ninja'); const a = w.view; updateView(w, true); t('spectate cycles', w.view !== a);
  t('feed has a death line', w.feed.length === 1 && /You died/.test(w.feed[0].text)); }
{ // #108 spawns: target at A, samurai 5-15 % of the route, ninja 60-80 %, same every time for a seed
  const routeF = (w, e) => { const r = w.village.route; let best = 1e9, bs = 0, acc = 0;
    for (let k = 1; k < r.length; k++) { const l = Math.hypot(r[k].x - r[k - 1].x, r[k].y - r[k - 1].y);
      for (let j = 0; j <= 20; j++) { const x = r[k - 1].x + (r[k].x - r[k - 1].x) * j / 20, y = r[k - 1].y + (r[k].y - r[k - 1].y) * j / 20, d = Math.hypot(e.x - x, e.y - y); if (d < best) { best = d; bs = acc + l * j / 20; } } acc += l; }
    return bs / w.village.routeLength; };
  const inR = (f, [a, b]) => f >= a - 0.01 && f <= b + 0.01;
  for (const seed of ['s', 'x1', 'q9']) { const w = setupRound(data, { seed, role: 'random', players: 8 });
    t(`${seed}: target at A`, Math.hypot(w.target.x - w.village.A.x, w.target.y - w.village.A.y) < 0.01);
    t(`${seed}: samurai within samurai_spawn_range`, w.entities.filter(e => e.role === 'samurai').every(e => inR(routeF(w, e), T.samurai_spawn_range)));
    t(`${seed}: ninja within ninja_spawn_range`, w.entities.filter(e => e.role === 'ninja').every(e => inR(routeF(w, e), T.ninja_spawn_range)));
    const w2 = setupRound(data, { seed, role: 'random', players: 8 }); t(`${seed}: deterministic`, w.entities.every((e, i) => e.x === w2.entities[i].x && e.y === w2.entities[i].y)); } }
{ // #113: charges spent in one round are back at the start of the next
  const cfg = { seed: 's', role: 'ninja', players: 6 }, w = setupRound(data, cfg), p = w.player, full = JSON.stringify(p.loadout);
  useConsumable(w, p, 'smoke'); const spent = p.loadout.find(l => l.id === 'smoke').charges;
  const w2 = setupRound(data, { ...cfg, seed: 'next' }); t('charges refresh each round', spent === 0 && JSON.stringify(w2.player.loadout) === full);
  const kits = c => setupRound(data, { ...cfg, ...c }).entities.filter(e => e.role === 'ninja').map(e => e.loadout.map(l => l.id).join()), mine = ['rope', 'grapple', 'caltrops'];
  t('round 1 is the fixed kit even with a pick sent', kits({ round: 1, kit: mine }).every(k => k === 'kunai,smoke,disguise'));
  const r2 = kits({ round: 2, kit: mine }); t('round 2: your pick, bots a random one', r2[0] === mine.join() && r2.slice(1).some(k => k !== r2[0] && k !== 'kunai,smoke,disguise'));
  const on = kits({ round: 2, humans: [{ id: 'host', name: 'A', role: 'ninja' }, { id: 'b', name: 'B', role: 'ninja', kit: mine }] }); t('online: each their own pick, fixed kit if none was sent', on[0] === 'kunai,smoke,disguise' && on[1] === mine.join()); }
{ // #67 nameplates only on same-team players
  const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }), p = w.player, by = r => w.entities.find(e => e.role === r && e !== p);
  t('nameplates: ninja see ninja, not samurai, civilians or the target', isTeammate(p, by('ninja')) && !isTeammate(p, by('samurai')) && !isTeammate(p, by('civilian')) && !isTeammate(p, w.target) && !isTeammate(p, p)); }
{ // #69 the target is always known to samurai, never to ninja (they need their own sight of it)
  const w = setupRound(data, { seed: 's', role: 'ninja', players: 6 }), n = w.player, s = w.entities.find(e => e.role === 'samurai'), civ = w.entities.find(e => e.role === 'civilian');
  t('target: known to samurai, not to ninja, never applies to other units', targetKnown(w, s, w.target) && !targetKnown(w, n, w.target) && !targetKnown(w, s, civ)); }
{ // #165 shapes come from unit rows; ninja share the civilian shape so shape is never a tell
  const u = data.units; t('shapes: samurai, target and civilian differ; ninja match civilians', u.ninja.shape === u.civilian.shape && new Set([u.samurai.shape, u.target.shape, u.civilian.shape]).size === 3 && Object.values(u).every(x => SHAPES.includes(x.shape))); }
{ // #20 dealing sides online: every mix of 1-8 humans in 2-8 seats, over a whole match
  let fits = true, both = true, near = true, fair = true;
  for (let players = 2; players <= 8; players++) for (let h = 1; h <= players; h++) { const { ninjas, samurai } = splitSeats(data.tunables, players), ids = Array.from({ length: h }, (_, i) => 'p' + i), turns = {};
    for (let round = 0; round < 5; round++) { const d = dealSides(data.tunables, players, ids, turns), g = ids.filter(i => d[i] === 'samurai').length; ids.forEach(i => { if (d[i] === 'samurai') turns[i] = (turns[i] ?? 0) + 1; });
      if (g > samurai || h - g > ninjas) fits = false; if (h > 1 && (!g || g === h)) both = false; if (h > 1 && Math.abs(g - h * samurai / players) > 1) near = false; }
    const n = ids.map(i => turns[i] ?? 0); if (h > 1 && Math.max(...n) - Math.min(...n) > 1) fair = false; }
  t('online: humans always fit the split table (#20)', fits); t('online: two or more humans are on both sides (#20)', both); t('online: humans are spread like the seats (#20)', near); t('online: everyone gets samurai turns evenly (#20)', fair);
  const w = setupRound(data, { seed: 'h', players: 6, humans: [{ id: 'host', name: 'Hana', role: 'samurai' }, { id: 'a', name: 'Ken', role: 'ninja' }] }), n = r => w.entities.filter(e => e.role === r).length;
  t('online: humans get their side, bots fill the table (#20)', w.player.name === 'Hana' && w.player.role === 'samurai' && w.entities[1].peer === 'a' && w.entities[1].role === 'ninja' && n('ninja') === 4 && n('samurai') === 2 && w.entities.filter(e => e.bot).length === 4);
  let right = true; for (let players = 2; players <= 8; players++) for (let h = 1; h <= players; h++) { const ids = Array.from({ length: h }, (_, i) => 'p' + i), d = dealSides(data.tunables, players, ids), q = setupRound(data, { seed: 's' + h, players, humans: ids.map(id => ({ id, name: id, role: d[id] })) }), { ninjas } = splitSeats(data.tunables, players);
    if (!ids.every((id, i) => q.entities[i].peer === id && q.entities[i].role === d[id] && !q.entities[i].bot) || q.entities.filter(e => e.role === 'ninja').length !== ninjas) right = false; }
  t('online: every human gets the side they were dealt (#20)', right);
  const s1 = openSeat(w); s1.bot = false; t('a late joiner goes to the side with fewer humans (#20)', s1.role === 'ninja'); w.entities.forEach(e => { if (e.bot) e.alive = false; }); t('no living bot, no seat (#20)', openSeat(w) === null); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
