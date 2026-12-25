// Usage: node scripts/test-abilities.mjs — yell, direct target, cooldowns, sprint breath.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, spawn } from '../world.js';
import { spawnTarget } from '../target.js';
import { cooldownArcs } from '../render.js';
import { step } from '../player.js';
import { useAbility } from '../abilities.js';
import { tipLines } from '../ui.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), abilities: by(read('abilities')), chunks: by(read('chunks')) };
const mk = () => { const w = makeWorld(data, generateVillage('x', data), 'x'); w.village.buildings = []; return w; };
const civ = (w, x, y) => spawn(w, 'civilian', x, y, { dir: { x: -1, y: 0 }, ai: { state: 'routine', wps: [], i: 0, wait: 0, delay: 0 } });
const res = [], t = (n, r) => res.push([n, r]);
const YC = data.abilities.yell.cooldown_s; // read from data so a retune does not break tests (#218)
{ // one Yell does both jobs: villagers close by leave, ninja close by are marked, whichever way the samurai looks
  const R = T.yell_range, w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), n = spawn(w, 'ninja', 100 - R + 1, 50), far = spawn(w, 'ninja', 100 + R + 1, 50), c = civ(w, 100, 50 + R - 1), away = civ(w, 100, 50 + R + 1);
  t('yell marks every ninja close by for 4 s, not one further off', useAbility(w, s, 'yell') === 'hit' && n.markedUntil === 4 && T.mark_duration_s === 4 && !(far.markedUntil > 0));
  t('yell clears villagers close by, not further off, and marks none', c.ai.state === 'scared' && c.ai.delay <= 1 && away.ai.state === 'routine' && !(c.markedUntil > 0));
  t('yell records yellAt for the shout animation', s.yellAt === 0 && Number.isFinite(s.yellDir)); t('yell cooldown is 45 s', YC === 45 && useAbility(w, s, 'yell') === false);
  w.time = YC + 1; n.x = 10; t('yell with no ninja near still clears and still cools down', useAbility(w, s, 'yell') === 'ok' && s.cd.yell === YC + 1 + YC);
  t('ninja have no abilities', data.units.ninja.abilities.length === 0 && useAbility(w, n, 'yell') === false); t('samurai have two', data.units.samurai.abilities.join() === 'yell,direct_target'); }
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), tg = spawnTarget(w, 3); tg.x = 110; tg.y = 50;
  t('direct: tap ground = move order', useAbility(w, s, 'direct_target', { x: 105, y: 60 }) === 'ok' && tg.order.type === 'move');
  t('direct: order recorded for feedback', tg.lastOrder?.type === 'move' && tg.lastOrder.by === s);
  t('direct: tap target = stop', useAbility(w, s, 'direct_target', { x: 110, y: 50 }) === 'ok' && tg.order.type === 'stop');
  t('direct: tap target again = resume', useAbility(w, s, 'direct_target', { x: 110, y: 50 }) === 'ok' && tg.order === null);
  tg.cowerUntil = 99; t('direct ignored while cowering', useAbility(w, s, 'direct_target', { x: 105, y: 60 }) === false); }
{ // #56 cooldown arcs
  const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }); t('no arcs when everything is ready', cooldownArcs(w, s).length === 0);
  useAbility(w, s, 'yell'); s.cd.attack = w.time + T.attack_cooldown_s / 2;
  const a = cooldownArcs(w, s); t('attack + soonest ability arcs', a.length === 2 && Math.abs(a[0].frac - 0.5) < 1e-9 && a[1].secs === YC);
  const n = spawn(w, 'ninja', 100, 60, {}); n.wind = data.units.ninja.sprint_s / 2; const b = cooldownArcs(w, n); t('sprint breath has its own arc while it is not full', b.length === 1 && Math.abs(b[0].frac - 0.5) < 1e-9); }
{ // a ninja's sprint: half as fast again as before, for a short burst; walking gets it back
  const w = mk(), n = spawn(w, 'ninja', 50, 50, { dir: { x: 1, y: 0 } }), go = (run, s) => { let far = 0; for (let i = 0; i < s * 60; i++) { const x = n.x; step(n, { x: 1, y: 0, run }, 1 / 60, w.village, T); far += n.x - x; } return far; }, U = data.units.ninja;
  t('sprint is 12 tiles/s, for 2 s', U.run_speed === 12 && U.sprint_s === 2 && Math.abs(go(true, 1) - 12) < 0.3 && n.sprinting); go(true, 1.1); t('out of breath: back to a walk', n.winded && !n.sprinting && n.speed === U.walk_speed);
  go(true, 1); t('holding run does not cheat it back', n.speed === U.walk_speed); go(false, U.sprint_refill_s / 4); t('a quarter back: it can sprint again', !n.winded && (go(true, 0.1), n.speed === U.run_speed)); }
{ // #166 tooltips come from data: name, what, how, cooldown / charges / duration
  const cons = by(read('consumables')), d = tipLines(data.abilities.yell, T), g = tipLines(cons.disguise, T, { charges: 1 }), di = tipLines(data.abilities.direct_target, T);
  t('tooltip: ability shows name, desc, use and cooldown', d[0] === 'Yell' && d.includes('Cooldown 45 s'));
  t('tooltip: disguise says Clothes change, charges and channel time', g[0] === 'Disguise' && /Clothes change/.test(g[1]) && g.includes('Charges ×1') && g.includes(`Takes ${T.disguise_channel_s} s`));
  t('tooltip: no-cooldown ability says so', di.includes('No cooldown'));
  t('every ability and consumable row has desc and use', [...Object.values(data.abilities), ...Object.values(cons)].every(r => r.desc && r.use)); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
