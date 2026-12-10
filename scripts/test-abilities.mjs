// Usage: node scripts/test-abilities.mjs — yell, direct target, clear area, cooldowns.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { generateVillage } from '../village.js';
import { makeWorld, spawn } from '../world.js';
import { spawnTarget } from '../target.js';
import { cooldownArcs } from '../render.js';
import { useAbility } from '../abilities.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), abilities: by(read('abilities')), chunks: by(read('chunks')) };
const mk = () => { const w = makeWorld(data, generateVillage('x', data), 'x'); w.village.buildings = []; return w; };
const civ = (w, x, y) => spawn(w, 'civilian', x, y, { dir: { x: -1, y: 0 }, ai: { state: 'routine', wps: [], i: 0, wait: 0, delay: 0 } });
const res = [], t = (n, r) => res.push([n, r]);
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), n = spawn(w, 'ninja', 108, 50), c = civ(w, 108, 56);
  t('yell hits a ninja, 30 s mark', useAbility(w, s, 'yell', { x: 108, y: 50 }) === 'hit' && n.markedUntil === 30);
  t('yell on cooldown (60 s)', useAbility(w, s, 'yell', { x: 108, y: 50 }) === false);
  w.time = 61; t('yell ready after 60 s', useAbility(w, s, 'yell', { x: 108, y: 56 }) === 'miss' && c.markedUntil === 0);
  t('yell records yellAt for the shout animation', s.yellAt === 61 && Number.isFinite(s.yellDir));
  t('miss still starts the cooldown', s.cd.yell === 121);
  const ninja = spawn(w, 'ninja', 100, 50, {}); t('ninja cannot use samurai abilities', useAbility(w, ninja, 'yell', { x: 108, y: 50 }) === false); }
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), tg = spawnTarget(w, 3); tg.x = 110; tg.y = 50;
  t('direct: tap ground = move order', useAbility(w, s, 'direct_target', { x: 105, y: 60 }) === 'ok' && tg.order.type === 'move');
  t('direct: order recorded for feedback', tg.lastOrder?.type === 'move' && tg.lastOrder.by === s);
  t('direct: tap target = stop', useAbility(w, s, 'direct_target', { x: 110, y: 50 }) === 'ok' && tg.order.type === 'stop');
  t('direct: tap target again = resume', useAbility(w, s, 'direct_target', { x: 110, y: 50 }) === 'ok' && tg.order === null);
  tg.cowerUntil = 99; t('direct ignored while cowering', useAbility(w, s, 'direct_target', { x: 105, y: 60 }) === false); }
{ const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }), near = civ(w, 104, 50), far = civ(w, 140, 50);
  t('clear area scares nearby only, delay ≤ 2 s', useAbility(w, s, 'clear_area') === 'ok' && near.ai.state === 'scared' && near.ai.delay <= 2 && far.ai.state === 'routine');
  t('clear area cooldown 30 s', useAbility(w, s, 'clear_area') === false && s.cd.clear_area === 30); }
{ // #56 cooldown arcs
  const w = mk(), s = spawn(w, 'samurai', 100, 50, { dir: { x: 1, y: 0 } }); t('no arcs when everything is ready', cooldownArcs(w, s).length === 0);
  useAbility(w, s, 'clear_area'); s.cd.attack = w.time + T.attack_cooldown_s / 2;
  const a = cooldownArcs(w, s); t('attack + soonest ability arcs', a.length === 2 && Math.abs(a[0].frac - 0.5) < 1e-9 && a[1].secs === 30); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
