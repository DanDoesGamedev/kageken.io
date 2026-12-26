// Usage: node scripts/test-combat.mjs — damage table, backstab, mark, block, strikes, balance.
import { readFileSync } from 'node:fs';
import { resolve } from '../data.js';
import { makeWorld, spawn } from '../world.js';
import { attack as start, updateSwings, updateReveals, updateBlood, revealedTo, isRevealed } from '../combat.js';
import { swordShown } from '../render.js';
const read = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const T = read('tunables'), by = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, T)]));
const data = { tunables: T, units: by(read('units')), noise: by(read('noise')) };
const mk = () => makeWorld(data, { buildings: [], waypoints: [], route: [], A: { x: 0, y: 0 } }, 's');
const put = (w, u, x, y, dx = 1) => spawn(w, u, x, y, { dir: { x: dx, y: 0 }, ai: u === 'civilian' ? { state: 'routine', wps: [], i: 0, wait: 0 } : undefined });
const attack = (w, a, aim) => { const ok = start(w, a, aim), t0 = w.time; if (ok) { w.time = a.windup.hit; updateSwings(w); w.time = t0; } return ok; }; // the whole blow at once: wind-up, then the hit, with the clock put back
const res = [];
const t = (n, r) => res.push([n, r]);
{ const w = mk(), n = put(w, 'ninja', 0, 0), v = put(w, 'ninja', 1, 0, -1); attack(w, n); t('face to face ninja hit = 2', v.hp === 2); }
{ const w = mk(), n = put(w, 'ninja', 0, 0), v = put(w, 'ninja', 1, 0, 1); attack(w, n); t('backstab +1 = 3', v.hp === 1); }
{ const w = mk(), s = put(w, 'samurai', 0, 0), n = put(w, 'ninja', 1.5, 0, -1); attack(w, s); t('samurai 3 dmg', n.hp === 1); }
{ const w = mk(), s = put(w, 'samurai', 0, 0), n = put(w, 'ninja', 1.5, 0, -1); n.markedUntil = 99; attack(w, s); t('marked ninja dies in one hit (3+1)', !n.alive); }
{ const w = mk(), n = put(w, 'ninja', 0, 0), s = put(w, 'samurai', 1.5, 0, -1); attack(w, n); t('samurai blocks frontal attack when still', s.hp === 8);
  s.speed = 4; w.time = 5; attack(w, n); t('moving samurai cannot block', s.hp === 6); }
{ const w = mk(), s = put(w, 'samurai', 0, 0), c = put(w, 'civilian', 1, 0, -1); attack(w, s); t('civilian dies, 1 strike', !c.alive && s.strikes === 1);
  put(w, 'civilian', 1, 0, -1); w.time = 5; attack(w, s); t('2nd strike: still alive', s.alive && s.strikes === 2);
  put(w, 'civilian', 1, 0, -1); w.time = 10; attack(w, s); t('3rd strike = seppuku, permanent', T.samurai_strike_limit === 3 && !s.alive && s.permanentDeath && w.feed.some(f => /seppuku/.test(f.text))); }
{ const w = mk(), n = put(w, 'ninja', 0, 0), c = put(w, 'civilian', 1, 0, -1); attack(w, n); t('ninja civilian kill pings 10 s', n.pingUntil === T.sword_windup_s + T.civilian_kill_ping_s); }
{ const w = mk(), a = put(w, 'ninja', 0, 0), b = put(w, 'ninja', 1, 0, -1); attack(w, a); t('friendly fire on', b.hp < 4); }
{ // Samurai (faces the nearest ninja, blocks it) vs ninja that attack from front and back.
  const duel = flank => { const w = mk(); const s = put(w, 'samurai', 0, 0), n = [put(w, 'ninja', 1.4, 0, -1)];
    if (flank) n.push(put(w, 'ninja', -1.4, 0, 1));
    for (let k = 0; k < 60 && s.alive && n.some(x => x.alive); k++) { w.time = k * (T.attack_cooldown_s + T.sword_windup_s) + 0.01;
      n.forEach(x => { if (x.alive) { x.dir = { x: Math.sign(s.x - x.x), y: 0 }; attack(w, x); } });
      const tgt = n.filter(x => x.alive).sort((p, q) => Math.abs(p.x) - Math.abs(q.x))[0]; if (s.alive && tgt) { s.dir = { x: Math.sign(tgt.x), y: 0 }; attack(w, s); } }
    return s.alive; };
  t('samurai beats 1 ninja', duel(false) === true); t('2 flanking ninja beat 1 samurai', duel(true) === false); }
{ const w = mk(), sm = put(w, 'samurai', 0, 0), tg = put(w, 'target', 1, 0, -1); tg.hp = tg.maxHp = 8; attack(w, sm); t('samurai sweep skips the target', tg.hp === tg.maxHp);
  const w2 = mk(), n = put(w2, 'ninja', 0, 0), tg2 = put(w2, 'target', 1, 0, -1); tg2.hp = tg2.maxHp = 8; attack(w2, n); t('ninja sweep still hurts the target', tg2.hp === tg2.maxHp - 2 * T.ninja_target_mult && T.ninja_target_mult > 1); }
{ const w = mk(), n = put(w, 'ninja', 0, 0); attack(w, n); t('attack roots the attacker for attack_root_s', Math.abs(n.swingUntil - (w.time + T.sword_windup_s + T.attack_root_s)) < 1e-9 && T.attack_root_s <= T.attack_cooldown_s); }
{ // #83 hit reveal, per samurai (#178): seen at any distance or within the combat noise radius
  const R = data.noise.combat.radius;
  const w = mk(), n = put(w, 'ninja', 0, 0), s = put(w, 'samurai', 1, 0, 1); attack(w, n);
  t('hit on samurai reveals ninja to the victim for hit_reveal_s', s.hp < 8 && n.revealTo[s.id] === T.sword_windup_s + T.hit_reveal_s && revealedTo(w, s, n));
  const w2 = mk(), n2 = put(w2, 'ninja', 0, 0), s3 = put(w2, 'samurai', 1.5, 0, -1); n2.revealTo[s3.id] = 99; w2.time = 1; attack(w2, s3);
  t('reveal gives no marked bonus (3 dmg, not 4)', n2.hp === 1);
  const w3 = mk(), n3 = put(w3, 'ninja', 0, 0), watch = put(w3, 'samurai', 5, 0, -1); n3.revealTo[watch.id] = 2; w3.time = 1.5; updateReveals(w3);
  t('reveal refreshes while that samurai sees the ninja', n3.revealTo[watch.id] === 1.5 + T.hit_reveal_s);
  watch.dir = { x: 1, y: 0 }; n3.revealTo[watch.id] = 2; updateReveals(w3); t('no refresh when unseen', n3.revealTo[watch.id] === 2);
  const w4 = mk(), n4 = put(w4, 'ninja', 0, 0), s4 = put(w4, 'samurai', 1.5, 0, -1); attack(w4, n4); t('blocked hit does not reveal', !isRevealed(w4, n4));
  const w5 = mk(), n5 = put(w5, 'ninja', 0, 0), v5 = put(w5, 'samurai', 1, 0, 1), near = put(w5, 'samurai', -(R - 2), 0, -1), far = put(w5, 'samurai', -(R + 5), 0, -1), seer = put(w5, 'samurai', R + 5, 0, -1);
  seer.unit = { ...seer.unit, view_range: R + 10 }; attack(w5, n5);
  t('heard within combat noise radius (facing away)', revealedTo(w5, near, n5));
  t('not revealed to a samurai beyond the radius that cannot see', !revealedTo(w5, far, n5));
  t('seen beyond the radius is revealed', revealedTo(w5, seer, n5)); }
{ // the wind-up: 0.2 s in which nothing is hit, the feet are planted and the direction is fixed
  const w = mk(), s = put(w, 'samurai', 0, 0), n = put(w, 'ninja', 1.5, 0, -1), late = put(w, 'ninja', 0, 1.5, -1); start(w, s, { x: 5, y: 0 }); updateSwings(w);
  t('a swing starts with a 0.2 s wind-up', T.sword_windup_s === 0.2 && n.hp === 4 && s.windup.hit === 0.2 && s.swipeAt === undefined && start(w, s) === false); s.dir = { x: 1, y: 0 }; n.x = 6; w.time = 0.2; updateSwings(w);
  t('stepping out in time dodges it', n.hp === 4 && s.swipeAt === 0.2 && s.windup === null); w.time = 5; n.x = 1.5; start(w, s); s.alive = false; w.time = 5.3; updateSwings(w); t('no blow from the dead', n.hp === 4 && !s.windup);
  const q = put(w, 'ninja', 20, 20); q.vx = 12; q.pointing = { x: 0, y: 1 }; start(w, q); t('a ninja strikes the way it points, feet planted even from a sprint', q.dir.y === 1 && q.vx === 0); const st = put(w, 'samurai', 30, 30); st.stunUntil = 99; t('no swinging while stunned', start(w, st) === false); t('late is untouched', late.hp === 4); }
{ // #63: the samurai swipe is wider, longer and heavier than a ninja's (data), and the drawn arc is the hit area
  const S = data.units.samurai, N = data.units.ninja; t('samurai arc wider, range longer, swipe heavier', S.sword_arc_deg > N.sword_arc_deg && S.sword_range > N.sword_range && S.swipe_weight > N.swipe_weight);
  const w = mk(), s = put(w, 'samurai', 0, 0), edge = put(w, 'ninja', S.sword_range - 0.01, 0, -1), out = put(w, 'ninja', S.sword_range + 0.01, 0.3, -1); s.speed = 1; attack(w, s);
  t('hit area = drawn arc (inside hit, just outside missed)', edge.hp < 4 && out.hp === 4); }
{ // #84 held sword: samurai always; ninja only for sword_show_s after a swipe; civilians never
  const w = mk(), s = put(w, 'samurai', 0, 0), n = put(w, 'ninja', 5, 0), c = put(w, 'civilian', 9, 0);
  t('samurai always show a sword; idle ninja and civilians do not', swordShown(w, s) && !swordShown(w, n) && !swordShown(w, c));
  attack(w, n); w.time = T.ninja_sword_show_s - 0.1; t('ninja shows a sword after swiping', swordShown(w, n));
  w.time = T.sword_windup_s + T.ninja_sword_show_s + 0.1; t('and hides it again after sword_show_s', !swordShown(w, n)); }
{ // #65: samurai body is bigger and hit area grows with it
  const w = mk(), n = put(w, 'ninja', 0, 0), s = put(w, 'samurai', data.units.ninja.sword_range + 0.1, 0, 1); s.speed = 1; attack(w, n);
  t('samurai body bigger, so a ninja reaches it slightly further out', data.units.samurai.body_r > T.body_r && s.hp < 8);
  const w2 = mk(), n2 = put(w2, 'ninja', 0, 0), m = put(w2, 'ninja', data.units.ninja.sword_range + 0.1, 0, 1); attack(w2, n2); t('normal body not hit at that range', m.hp === 4); }
{ // #60 block feedback
  const w = mk(), n = put(w, 'ninja', 0, 0), s = put(w, 'samurai', 1.5, 0, -1); attack(w, n);
  t('blocked hit: blockedAt + sound hook, no hit flash', s.blockedAt === T.sword_windup_s && w.sfx.some(x => x.id === 'block') && s.hitAt === undefined && Math.abs(s.blockFrom - Math.PI) < 1e-6);
  const w2 = mk(), n2 = put(w2, 'ninja', 0, 0), v = put(w2, 'ninja', 1, 0, -1); attack(w2, n2); t('damage hit sets hitAt, no block', v.hitAt === T.sword_windup_s && !v.blockedAt); }
{ // blood trail: only a ninja cut by a samurai, only while identified, and the drops outlive the bleeding
  const w = mk(), s = put(w, 'samurai', 0, 0), n = put(w, 'ninja', 1.5, 0, -1), walk = k => { for (let i = 0; i < k; i++) { n.x += T.blood_step + 0.01; updateBlood(w); } };
  walk(3); t('an unhurt ninja leaves no blood', w.blood.length === 0); n.x = 1.5; attack(w, s); walk(4); t('a cut ninja drips as it moves', w.blood.length === 4 && n.hitDir === 0);
  updateBlood(w); t('standing still adds nothing', w.blood.length === 4); w.time = T.bleed_s + 1; walk(3); t('no more drops once nobody knows who it is, but the old ones stay', w.blood.length === 4);
  n.markedUntil = w.time + 5; walk(1); t('a mark starts the trail again', w.blood.length === 5); w.time = T.blood_fade_s + 0.1; n.markedUntil = 0; updateBlood(w); t('old drops fade away', w.blood.length === 1); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
