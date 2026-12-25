// Usage: node scripts/test-consumables.mjs
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { makeWorld, spawn } from '../world.js';
import { kitPool, cleanKit, randomKit, assignLoadout, useConsumable, updateConsumables } from '../consumables.js';
import { inCloud, smokeAlpha, canSee } from '../vision.js';
import { attack } from '../combat.js';
import { updateEvents } from '../events.js';
import { shownTo } from '../render.js';
import { updateNoise, noiseMarked, emitNoise } from '../noise.js';
import { updateCivilian } from '../civilians.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), consumables: by(read('consumables')), noise: by(read('noise')) };
const house = { walls: [100, 100, 10, 9], interior: [101, 101, 8, 7], doors: [], ladders: [], roof: { grapple: true } };
const mk = () => makeWorld(data, { buildings: [house], waypoints: [], route: [], A: { x: 0, y: 0 }, width: 300, height: 300 }, 'c');
const ninja = (w, x = 90, y = 104) => spawn(w, 'ninja', x, y, { dir: { x: 1, y: 0 } });
const civ = (w, x, y) => spawn(w, 'civilian', x, y, { dir: { x: -1, y: 0 }, ai: { state: 'routine', wps: [{ x, y }], i: 0, wait: 99, delay: 0, stuckT: 0, lx: x, ly: y } });
const res = [], t = (n, r) => res.push([n, r]);
const run = (w, secs) => { for (let i = 0; i < secs * 30; i++) { w.time += 1 / 30; w.entities.forEach(e => e.ai && e.alive && updateCivilian(w, e, 1 / 30)); updateConsumables(w, 1 / 30); } };
{ const w = mk(), n = ninja(w); assignLoadout(w, n); const c = Object.fromEntries(n.loadout.map(l => [l.id, l.charges]));
  t('first round: the fixed three', JSON.stringify(c) === '{"kunai":3,"smoke":1,"disguise":1}');
  assignLoadout(w, n, ['rope', 'caltrops', 'chat']); t('a pick of three, with its charges', n.loadout.map(l => `${l.id}${l.charges}`).join() === 'rope1,caltrops2,chat5');
  const bad = [null, 'smoke', [], ['smoke', 'smoke', 'smoke'], ['sword', 7, {}, '__proto__'], ['rope', 'grapple', 'caltrops', 'chat', 'whistle']];
  t('any pick ends as three different real items', bad.every(b => { const k = cleanKit(data, b); return k.length === 3 && new Set(k).size === 3 && k.every(id => kitPool(data).some(s => s.id === id)); }) && cleanKit(data, bad[5]).join() === 'rope,grapple,caltrops' && !cleanKit(data, ['whistle']).includes('whistle'));
  t('bots draw three different items', Array.from({ length: 50 }, () => randomKit(w)).every(k => new Set(k).size === 3)); assignLoadout(w, n);
  const n2 = ninja(w); assignLoadout(w, n2); t('first-round kit is the same for every ninja', JSON.stringify(n2.loadout) === JSON.stringify(n.loadout)); }
const give = (e, ...ids) => { e.loadout = ids.map(id => ({ id, charges: 3 })); };
{ // smoke is a wall for samurai: not in, not out, not through; and whoever leaves it stays unseen for 1 s, then fades in over 1 s
  const w = mk(), n = ninja(w), s = spawn(w, 'samurai', 80, 104, { dir: { x: 1, y: 0 } }), mate = ninja(w, 85, 104), back = ninja(w, 97, 104), c = civ(w, 90, 105); give(n, 'smoke'); n.markedUntil = 99; w.entities.forEach(e => { e.ai = null; });
  t('before: all in view', [n, back, c].every(e => canSee(w, s, e))); useConsumable(w, n, 'smoke'); updateConsumables(w, 0.01);
  t('a samurai sees nobody in it, nor behind it', !canSee(w, s, n) && !canSee(w, s, c) && !canSee(w, s, back) && canSee(w, s, mate)); s.x = 90; t('nor out of it', !canSee(w, s, mate) && !canSee(w, s, back)); s.x = 80;
  t('a mark does not show through it, and the ninja still see each other', !shownTo(w, s).shown.includes(n) && shownTo(w, mate).shown.includes(n) && canSee(w, n, back)); n.x = c.x = 85.5; w.time = 0.9; t('just out: still unseen, villagers too', smokeAlpha(w, n) === 0 && !shownTo(w, s).shown.includes(n) && !canSee(w, s, c));
  w.time = 1.5; t('then fading in', smokeAlpha(w, n) > 0.4 && smokeAlpha(w, n) < 0.6 && smokeAlpha(w, c) === smokeAlpha(w, n) && canSee(w, s, n)); w.time = 2.1; t('and fully back', smokeAlpha(w, n) === 1);
  w.time = 0.5; attack(w, n); t('drawing the sword gives it up', smokeAlpha(w, n) === 1); }
{ // traps bite: spikes hurt and slow to a crawl, a rope hurts and floors; ninja and villagers walk over both
  const w = mk(), n = ninja(w, 50, 50), s = spawn(w, 'samurai', 51, 50, {}), v = civ(w, 50, 51); w.target = { alive: false }; give(n, 'caltrops', 'rope'); useConsumable(w, n, 'caltrops'); for (let i = 0; i < 5; i++) updateEvents(w, 0.03);
  t('caltrops: 1 damage once, slowed to about a third for 4 s', s.hp === 7 && s.slowMult === T.caltrop_slow && T.caltrop_slow < 0.4 && s.slowUntil === 4 && !n.slowMult && !v.slowMult); w.time = 5; s.x = 70; updateEvents(w, 0.03); t('...then free again', s.slowMult === 1);
  s.x = 51; w.traps = []; attack(w, s); useConsumable(w, n, 'rope'); updateEvents(w, 0.03); t('rope: 1 damage, down for 2.5 s, the swing is lost', s.hp === 6 && s.swingUntil === 7.5 && !s.windup && attack(w, s) === false && w.traps[0].used); }
{ const w = mk(), n = ninja(w), s = spawn(w, 'samurai', 92, 104); give(n, 'smoke'); n.noise = { id: 'run_soft', r: 8, t: 0 };
  t('smoke cloud 5 s', useConsumable(w, n, 'smoke') && inCloud(w, n) && n.loadout[0].charges === 2);
  t('smoke hides noise mark from samurai', !noiseMarked(w, s, n)); run(w, 5.5); t('smoke expires', !inCloud(w, n)); }
{ const w = mk(), n = ninja(w, 97, 104); give(n, 'grapple'); t('grapple to roof', useConsumable(w, n, 'grapple') && n.onRoof);
  const m = ninja(w, 105, 104); give(m, 'grapple'); t('no grapple under a roof', !useConsumable(w, m, 'grapple') && m.loadout[0].charges === 3); }
{ const w = mk(), n = ninja(w), c = civ(w, 90, 115); give(n, 'noisemaker'); useConsumable(w, n, 'noisemaker', { x: 90, y: 108 }); run(w, 6);
  t('noisemaker pulls civilians in', Math.hypot(c.x - 90, c.y - 108) < 4); run(w, 15); t('lure ends after 15 s', w.lures.length === 0); }
{ const w = mk(), n = ninja(w), c = civ(w, 95, 104); give(n, 'kunai'); useConsumable(w, n, 'kunai', { x: 100, y: 104 }); run(w, 1);
  t('kunai kills civilian (1 dmg)', !c.alive); }
{ const w = mk(), n = ninja(w), s = spawn(w, 'samurai', 96, 104, { dir: { x: -1, y: 0 } }); give(n, 'kunai'); useConsumable(w, n, 'kunai', { x: 96, y: 104 }); run(w, 1);
  t('still samurai blocks kunai', s.hp === 8);
  s.speed = 4; useConsumable(w, n, 'kunai', { x: 96, y: 104 }); run(w, 1); t('moving samurai takes 1', s.hp === 7); }
{ // one tap: no aim given
  const w = mk(), n = ninja(w); give(n, 'kunai', 'noisemaker', 'chat'); useConsumable(w, n, 'kunai'); t('one-tap kunai flies the way you face', w.projectiles[0].dx === 1 && w.projectiles[0].dy === 0);
  civ(w, 95, 105); useConsumable(w, n, 'kunai'); t('it does not bend to a villager (that would be a tell)', w.projectiles[1].dy === 0);
  const s = spawn(w, 'samurai', 95, 105.5); useConsumable(w, n, 'kunai'); t('it bends to a samurai nearly ahead', w.projectiles[2].dy > 0.2);
  s.y = 112; n.loadout[0].charges = 1; useConsumable(w, n, 'kunai'); t('but not to one off to the side', w.projectiles[3].dy === 0);
  useConsumable(w, n, 'noisemaker'); t('one-tap throws land ahead', w.lures[0].x === n.x + T.throw_ahead);
  n.pointing = { x: 0, y: -1 }; n.loadout[0].charges = 1; useConsumable(w, n, 'kunai'); t('...or the way you point', w.projectiles[4].dy === -1 && n.dir.x === 1);
  t('fake chat is an item', useConsumable(w, n, 'chat') && n.chatUntil > w.time && !useConsumable(w, n, 'chat')); }
{ const w = mk(), n = ninja(w); give(n, 'kunai'); n.onRoof = true; useConsumable(w, n, 'kunai', { x: 100, y: 104 }); t('kunai from roof wasted', w.projectiles.length === 0 && n.loadout[0].charges === 2); }
{ const w = mk(), n = ninja(w); give(n, 'disguise'); n.markedUntil = 99; n.pingUntil = 99; n.revealTo = { 1: 99 }; const look = n.look;
  useConsumable(w, n, 'disguise'); run(w, 4.9); t('disguise: still channelling at 4.9 s', !!n.channel && n.markedUntil === 99);
  run(w, 0.2); t('disguise: new look, clears mark and ping after 5 s', n.look !== look && n.markedUntil === 0 && n.pingUntil === 0 && !n.channel);
  t('disguise: clears a hit reveal (#177)', Object.keys(n.revealTo).length === 0); }
{ // #201 a samurai who watches the change keeps a reveal on that ninja; one who does not see it does not
  const w = mk(), n = ninja(w); give(n, 'disguise'); const eye = spawn(w, 'samurai', n.x - 5, n.y, { dir: { x: 1, y: 0 } }), blind = spawn(w, 'samurai', n.x + 5, n.y, { dir: { x: 1, y: 0 } });
  useConsumable(w, n, 'disguise'); run(w, 5.2);
  t('disguise: samurai who watched knows the ninja afterwards (#201)', (n.nearTo?.[eye.id] ?? 0) > w.time && !(n.nearTo?.[blind.id] > w.time)); }
{ const w = mk(), n = ninja(w); give(n, 'smoke'); n.loadout[0].charges = 0; t('no charges, no use', !useConsumable(w, n, 'smoke')); }
{ const w = mk(), n = ninja(w); give(n, 'smoke'); useConsumable(w, n, 'smoke'); t('smoke queues its data animation (#61)', w.fx.some(f => f.kind === 'ring' && f.r === 4)); }
{ // #172 a row with enabled:false is not in the loadout and cannot be used
  const w = mk(), n = ninja(w); w.data.consumables.smoke.enabled = false; assignLoadout(w, n);
  t('disabled consumable is not in the loadout (#172)', !n.loadout.some(s => s.id === 'smoke') && n.loadout.length > 0);
  n.loadout.push({ id: 'smoke', charges: 1 }); t('disabled consumable cannot be used (#172)', !useConsumable(w, n, 'smoke')); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
