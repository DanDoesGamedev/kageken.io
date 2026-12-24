// Usage: node scripts/test-abilities.mjs — yell, direct target, clear area, cooldowns.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, spawn } from '../world.js';
import { spawnTarget } from '../target.js';
import { cooldownArcs, rollSquish } from '../render.js';
import { step } from '../player.js';
import { attack, updateReveals, revealedTo } from '../combat.js';
import { useAbility, focusOf } from '../abilities.js';
import { tipLines } from '../ui.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), abilities: by(read('abilities')), chunks: by(read('chunks')) };
const mk = () => { const w = makeWorld(data, generateVillage('x', data), 'x'); w.village.buildings = []; return w; };
const civ = (w, x, y) => spawn(w, 'civilian', x, y, { dir: { x: -1, y: 0 }, ai: { state: 'routine', wps: [], i: 0, wait: 0, delay: 0 } });
const res = [], t = (n, r) => res.push([n, r]);
const YC = data.abilities.yell.cooldown_s, CC = data.abilities.clear_area.cooldown_s; // read from data so a retune does not break tests (#218)
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), n = spawn(w, 'ninja', 108, 50), c = civ(w, 108, 56);
  t('yell hits a ninja, 30 s mark', useAbility(w, s, 'yell', { x: 108, y: 50 }) === 'hit' && n.markedUntil === 30);
  t('yell on cooldown', useAbility(w, s, 'yell', { x: 108, y: 50 }) === false);
  w.time = YC + 1; t('yell ready after its cooldown', useAbility(w, s, 'yell', { x: 108, y: 56 }) === 'miss' && c.markedUntil === 0);
  t('yell records yellAt for the shout animation', s.yellAt === YC + 1 && Number.isFinite(s.yellDir));
  t('failed mark records why: civilian (#220)', s.markFail?.why === 'Not a ninja' && s.markFail.at === YC + 1);
  t('miss still starts the cooldown', s.cd.yell === YC + 1 + YC);
  const ninja = spawn(w, 'ninja', 100, 50, {}); t('ninja cannot use samurai abilities', useAbility(w, ninja, 'yell', { x: 108, y: 50 }) === false); }
{ // one tap: no person given
  const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }); w.player = s; civ(w, 95, 50);
  t('one-tap yell with nobody in view is not used up', useAbility(w, s, 'yell') === false && !s.cd.yell && s.markFail.why === 'Nobody in view' && focusOf(w, s) === null);
  const c = civ(w, 104, 50), n = spawn(w, 'ninja', 110, 50); t('brackets show the nearest person, villager or ninja', focusOf(w, s) === c);
  t('one-tap yell goes to the one in brackets', useAbility(w, s, 'yell') === 'miss' && n.markedUntil === 0); t('then the brackets are for Check, within its short range', focusOf(w, s) === null); c.x = 102; t('and come back close up', focusOf(w, s) === c);
  c.x = 120; w.time = YC + 1; t('one-tap yell marks a ninja', useAbility(w, s, 'yell') === 'hit' && n.markedUntil > w.time);
  w.time += YC; n.markedUntil = w.time + 5; n.x = 102; t('someone already marked is passed over', focusOf(w, s) === c && useAbility(w, s, 'inspect') === false); n.markedUntil = 0; t('one-tap check reveals a ninja close by', useAbility(w, s, 'inspect') === 'hit'); }
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), tg = spawnTarget(w, 3); tg.x = 110; tg.y = 50;
  t('direct: tap ground = move order', useAbility(w, s, 'direct_target', { x: 105, y: 60 }) === 'ok' && tg.order.type === 'move');
  t('direct: order recorded for feedback', tg.lastOrder?.type === 'move' && tg.lastOrder.by === s);
  t('direct: tap target = stop', useAbility(w, s, 'direct_target', { x: 110, y: 50 }) === 'ok' && tg.order.type === 'stop');
  t('direct: tap target again = resume', useAbility(w, s, 'direct_target', { x: 110, y: 50 }) === 'ok' && tg.order === null);
  tg.cowerUntil = 99; t('direct ignored while cowering', useAbility(w, s, 'direct_target', { x: 105, y: 60 }) === false); }
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), near = civ(w, 104, 50), far = civ(w, 140, 50);
  t('clear area scares nearby only, delay ≤ 2 s', useAbility(w, s, 'clear_area') === 'ok' && near.ai.state === 'scared' && near.ai.delay <= 2 && far.ai.state === 'routine');
  t('clear area cooldown', useAbility(w, s, 'clear_area') === false && s.cd.clear_area === CC); }
{ // #56 cooldown arcs
  const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }); t('no arcs when everything is ready', cooldownArcs(w, s).length === 0);
  useAbility(w, s, 'clear_area'); s.cd.attack = w.time + T.attack_cooldown_s / 2;
  const a = cooldownArcs(w, s); t('attack + soonest ability arcs', a.length === 2 && Math.abs(a[0].frac - 0.5) < 1e-9 && a[1].secs === CC); }
{ // #171 dodge roll
  const w = mk(), n = spawn(w, 'ninja', 100, 50, { dir: { x: 1, y: 0 } }), see = spawn(w, 'samurai', 92, 50, { dir: { x: 1, y: 0 } }), away = spawn(w, 'samurai', 92, 52, { dir: { x: -1, y: 0 } });
  const D = data.abilities.dodge, sam = spawn(w, 'samurai', 130, 50, {});
  t('dodge: ninja-only ability, first slot, key Q', data.units.ninja.abilities.includes('dodge') && D.slot === 'first' && D.key === 'Q' && useAbility(w, sam, 'dodge') === false);
  t('dodge: starts a roll along facing, 5 s cooldown', useAbility(w, n, 'dodge') === 'ok' && !!n.roll && n.cd.dodge === w.time + 5);
  t('dodge: no attacks while rolling', attack(w, n) === false);
  updateReveals(w); t('dodge: samurai that sees it gets a 5 s reveal, one facing away does not', revealedTo(w, see, n) && see && (n.nearTo[see.id] === D.reveal_s) && !revealedTo(w, away, n));
  const speeds = []; for (let i = 0; i < 60 && n.roll; i++) { step(n, { x: 0, y: 1 }, 1 / 60, w.village, T); speeds.push(n.speed); }
  const mid = speeds[Math.floor(speeds.length / 2)];
  t('dodge: travels dodge_distance along facing, input ignored', Math.abs(n.x - 100 - D.distance) < 0.05 && Math.abs(n.y - 50) < 1e-9 && !n.roll);
  t('dodge: slow, fast, slow (eased)', mid > speeds[0] * 2 && mid > speeds.at(-1) * 2);
  t('dodge: on cooldown until 5 s', useAbility(w, n, 'dodge') === false && (w.time = 5, useAbility(w, n, 'dodge') === 'ok'));
  t('dodge squish: squashed at take-off, stretched mid-roll, area kept', rollSquish(T, 0.02).along < 1 && rollSquish(T, 0.5).along > 1 && Math.abs(rollSquish(T, 0.5).along * rollSquish(T, 0.5).across - 1) < 1e-9); }
{ // #166 tooltips come from data: name, what, how, cooldown / charges / duration
  const cons = by(read('consumables')), d = tipLines(data.abilities.dodge, T), g = tipLines(cons.disguise, T, { charges: 1 }), di = tipLines(data.abilities.direct_target, T);
  t('tooltip: ability shows name, desc, use and cooldown', d[0] === 'Dodge roll' && d.length === 4 && d.at(-1) === 'Cooldown 5 s');
  t('tooltip: disguise says Clothes change, charges and channel time', g[0] === 'Disguise' && /Clothes change/.test(g[1]) && g.includes('Charges ×1') && g.includes(`Takes ${T.disguise_channel_s} s`));
  t('tooltip: no-cooldown ability says so', di.includes('No cooldown'));
  t('every ability and consumable row has desc and use', [...Object.values(data.abilities), ...Object.values(cons)].every(r => r.desc && r.use)); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
