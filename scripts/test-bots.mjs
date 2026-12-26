// Usage: node scripts/test-bots.mjs — bot behaviours and a full bot-only simulation.
import { assignLoadout } from '../consumables.js';
import { T, data, make, tick, runRound } from './sim.mjs';
import { scoutSpot, fightScore } from '../bots.js';
import { spawn } from '../world.js';
import { attack } from '../combat.js';
import { pointAt } from '../target.js';
const res = [], t = (n, r) => res.push([n, r]);
{ const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const n = w.entities.find(e => e.bot && e.role === 'ninja'); const tg = w.target;
  n.x = 50; n.y = 50; n.dir = { x: 1, y: 0 }; tg.x = 58; tg.y = 50; tg.order = { type: 'stop' };
  for (let i = 0; i < 80; i++) tick(w); t('ninja bot sees the target and hunts it (damages it)', tg.hp < tg.maxHp || !tg.alive);
  const w2 = make('b'); w2.village.buildings = []; w2.village.propGrid = {}; const n2 = w2.entities.find(e => e.bot && e.role === 'ninja'); n2.x = 50; n2.y = 50; n2.dir = { x: -1, y: 0 }; n2.ai.wait = 999;
  w2.target.x = 50 + w2.data.units.ninja.view_range + 3; w2.target.y = 50; // #176: out of range (ninja see all round) w2.target.order = { type: 'stop' }; w2.target.cowerUntil = 1e9;
  for (let i = 0; i < 4; i++) tick(w2); const moved = Math.hypot(n2.x - 50, n2.y - 50);
  t('easy ninja bot does not know a target out of sight', w2.target.hp === w2.target.maxHp); }
{ const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), tg = w.target;
  const nj = w.entities.find(e => e.bot && e.role === 'ninja'), civ = w.entities.find(e => e.role === 'civilian');
  w.entities.filter(e => ![sm, nj, tg, civ].includes(e)).forEach(e => { e.alive = false; });
  nj.ai = null; nj.bot = false; civ.ai.wait = 999; tg.order = { type: 'stop' }; tg.x = 60; tg.y = 60;
  const a = (sm.id * 2.4) % (Math.PI * 2), out = { x: Math.cos(a), y: Math.sin(a) }; // outward from the target
  sm.x = 60 + Math.cos(a) * T.bot_escort_ring; sm.y = 60 + Math.sin(a) * T.bot_escort_ring; sm.dir = out;
  civ.x = sm.x + out.x * 3 + out.y * 2; civ.y = sm.y + out.y * 3 - out.x * 2; civ.speed = 0; nj.x = sm.x + out.x * 4 - out.y * 1; nj.y = sm.y + out.y * 4 + out.x * 1;
  for (let i = 0; i < 40; i++) tick(w); t('samurai bot leaves an unmarked civilian alone', civ.alive && nj.hp === 4);
  nj.markedUntil = 1e9; for (let i = 0; i < 100; i++) tick(w); t('samurai bot kills a visible marked ninja', !nj.alive);
  t('samurai bot stays within the leash of the target', Math.hypot(sm.x - tg.x, sm.y - tg.y) < T.bot_escort_leash + 3); }
{ const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const n = w.entities.find(e => e.bot && e.role === 'ninja'); n.x = 50; n.y = 50; n.swingUntil = w.time + 1; n.ai.wait = 0;
  for (let i = 0; i < 10; i++) tick(w); t('bot does not move while swinging', n.x === 50 && n.y === 50); for (let i = 0; i < 40; i++) tick(w); t('bot moves again after the swing', n.x !== 50 || n.y !== 50); }
{ // #199 samurai bots do not flicker between walking and idle: under 3 flips per second on average over 60 s (was ~15 before the fix)
  const w = make('a'), sam = w.entities.filter(e => e.role === 'samurai' && e.bot), prev = sam.map(() => false); let flips = 0;
  for (let i = 0; i < 20 * 60; i++) { tick(w); sam.forEach((s, k) => { const m = s.speed > 0; if (m !== prev[k]) flips++; prev[k] = m; }); }
  t('samurai bots do not flicker walk/idle (#199)', flips / sam.length / 60 < 3); }
{ // #209 a marked ninja standing inside a smoke cloud is not attacked by a samurai bot until it steps out
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), tg = w.target;
  const nj = w.entities.find(e => e.bot && e.role === 'ninja'); w.entities.filter(e => ![sm, nj, tg].includes(e)).forEach(e => { e.alive = false; });
  nj.ai = null; nj.bot = false; tg.order = { type: 'stop' }; tg.x = 60; tg.y = 60; sm.x = 60; sm.y = 64; sm.dir = { x: 1, y: 0 }; nj.x = 64; nj.y = 64; nj.markedUntil = 1e9;
  w.clouds.push({ x: 64, y: 64, r: 3, until: w.time + 30 }); for (let i = 0; i < 60; i++) tick(w);
  t('samurai bot does not attack a marked ninja inside smoke (#209)', nj.hp === nj.unit.hp && Math.hypot(sm.x - 64, sm.y - 64) > 2);
  w.clouds.length = 0; for (let i = 0; i < 45; i++) tick(w); sm.x = 60; sm.y = 64; sm.dir = { x: 1, y: 0 }; for (let i = 0; i < 100; i++) tick(w); t('...and does once the smoke is gone', !nj.alive); }
{ // #225 with a samurai already on the target, the other samurai bots patrol away from the escort ring but stay within the hunt radius; the lowest-id bot stays on the target
  const w = make('a'), sam = w.entities.filter(e => e.role === 'samurai' && e.bot).sort((a, b) => a.id - b.id), tg = w.target; tg.order = { type: 'stop' };
  const keep = [T.bot_patrol_share, T.bot_hunt_radius]; T.bot_patrol_share = 0.5; T.bot_hunt_radius = 10; // patrols are off by default: on the small maps every samurai bot guards
  const far = sam.map(() => 0); let n = 0; for (let i = 0; i < 20 * 60; i++) { tick(w); if (i > 20 * 10) { n++; sam.forEach((s, k) => { if (Math.hypot(s.x - tg.x, s.y - tg.y) > T.bot_escort_leash) far[k]++; }); } }
  t('lowest-id samurai bot stays on the target (#225)', far[0] / n < 0.1);
  t('other samurai bots patrol away from the target (#225)', far.slice(1).every(f => f / n > 0.3)); [T.bot_patrol_share, T.bot_hunt_radius] = keep; }
{ // #224 a ninja bot stalks: it approaches a walking target from behind (backstab angle) instead of running straight at it
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const n = w.entities.find(e => e.bot && e.role === 'ninja'), tg = w.target;
  w.entities.filter(e => e !== n && e !== tg).forEach(e => { e.alive = false; });
  tg.x = 60; tg.y = 60; tg.dir = { x: 1, y: 0 }; tg.order = { type: 'stop' }; tg.cowerUntil = 1e9; n.x = 44; n.y = 60; n.dir = { x: 1, y: 0 }; let ranEarly = false;
  for (let i = 0; i < 400 && tg.hp === tg.maxHp; i++) { tick(w); tg.dir = { x: 1, y: 0 }; if (n.speed > T.ninja_walk_speed + 0.01 && Math.hypot(n.x - tg.x, n.y - tg.y) > T.bot_commit_dist) ranEarly = true; }
  t('ninja bot does not run at the target from afar (#224)', !ranEarly);
  t('ninja bot reaches the target and hits it from behind (#224)', tg.hp < tg.maxHp && n.x < tg.x); }
{ // #203 suspicion: a running person near a samurai becomes suspicious, a walking one does not; a ninja at full suspicion is revealed to that samurai only
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), nj = w.entities.find(e => e.bot && e.role === 'ninja'), tg = w.target;
  w.entities.filter(e => ![sm, nj, tg].includes(e)).forEach(e => { e.alive = false; });
  tg.order = { type: 'stop' }; tg.x = 90; tg.y = 90; sm.x = 60; sm.y = 60; sm.dir = { x: 1, y: 0 }; nj.ai = null; nj.bot = false; nj.x = 64; nj.y = 60;
  for (let i = 0; i < 20; i++) { nj.speed = 0; sm.x = 60; sm.y = 60; sm.dir = { x: 1, y: 0 }; tick(w); }
  t('standing still is not suspicious (#203)', (nj.sus?.[sm.id] ?? 0) === 0);
  for (let i = 0; i < 60 * 1; i++) { nj.speed = nj.unit.run_speed; sm.x = 60; sm.y = 60; sm.dir = { x: 1, y: 0 }; tick(w); }
  t('running next to a samurai builds suspicion (#203)', nj.sus[sm.id] > 0.5 || nj.nearTo?.[sm.id] > w.time);
  for (let i = 0; i < 60 * 6; i++) { nj.speed = nj.unit.run_speed; sm.x = 60; sm.y = 60; sm.dir = { x: 1, y: 0 }; tick(w); }
  t('full suspicion reveals a ninja to that samurai (#203)', nj.sus[sm.id] >= 1 && Object.keys(nj.nearTo ?? {}).includes(String(sm.id))); }

// --- 1.2 bot tests: abilities, kit, waiting, dodge, leads, scout, debug state
const clear = (w, keep) => w.entities.filter(e => !keep.includes(e)).forEach(e => { e.alive = false; });
const charges = (e, id) => e.loadout.find(s => s.id === id).charges;
{ // #70 an exposed ninja bot with a samurai close uses smoke; every ninja bot uses something in a normal round
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const n = w.entities.find(e => e.bot && e.role === 'ninja'), sm = w.entities.find(e => e.role === 'samurai'), tg = w.target;
  clear(w, [n, sm, tg]); tg.order = { type: 'stop' }; tg.x = 90; tg.y = 90; n.x = 50; n.y = 50; sm.x = 54; sm.y = 50; sm.dir = { x: -1, y: 0 }; sm.bot = false; n.markedUntil = 1e9;
  for (let i = 0; i < 20; i++) tick(w); t('exposed ninja bot with a samurai near uses smoke (#70)', charges(n, 'smoke') === 0 && w.clouds.length > 0);
  const w2 = make('a'), ninjas = w2.entities.filter(e => e.bot && e.role === 'ninja'); ninjas.forEach(e => assignLoadout(w2, e, ['kunai', 'disguise', 'noisemaker'])); w2.target.order = { type: 'stop' }; for (let i = 0; i < 20 * 70; i++) tick(w2);
  t('each ninja bot with a noisemaker uses at least one item in a round (#70)', ninjas.every(e => e.loadout.some(s => s.charges < data.units.ninja.loadout.find(l => l.id === s.id).charges))); }
{ // #71 samurai bot Yell on a pinged unit, and on a crowd round the target, Direct target stops the target near a threat
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), nj = w.entities.find(e => e.role === 'ninja' && e.bot), tg = w.target;
  clear(w, [sm, nj, tg]); nj.ai = null; nj.bot = false; tg.x = 60; tg.y = 60; sm.x = 60; sm.y = 64; sm.dir = { x: 1, y: 0 }; nj.x = 66; nj.y = 64; nj.pingUntil = 1e9; T.bot_yell_on_ping = true;
  for (let i = 0; i < 20; i++) tick(w); T.bot_yell_on_ping = false;
  t('samurai bot yells at a pinged ninja (#71)', nj.markedUntil > 0);
  const w2 = make('b'); w2.village.buildings = []; w2.village.propGrid = {}; const s2 = w2.entities.find(e => e.bot && e.role === 'samurai'), t2 = w2.target; clear(w2, [s2, t2]); t2.x = 60; t2.y = 60; s2.x = 60; s2.y = 64;
  for (let i = 0; i < 5; i++) spawn(w2, 'civilian', 61 + i * 0.5, 61, { look: 0, ai: { wps: [{ x: 61, y: 61 }], i: 0, wait: 99 } });
  for (let i = 0; i < 20; i++) tick(w2); t('samurai bot yells at a crowd round the target (#71)', (s2.cd.yell ?? 0) > 0);
  const w3 = make('b'); w3.village.buildings = []; const s3 = w3.entities.find(e => e.bot && e.role === 'samurai'), t3 = w3.target, n3 = w3.entities.find(e => e.role === 'ninja' && e.bot); clear(w3, [s3, t3, n3]); n3.ai = null; n3.bot = false;
  t3.x = 60; t3.y = 60; s3.x = 60; s3.y = 64; s3.dir = { x: 1, y: 0 }; n3.x = 66; n3.y = 64; n3.markedUntil = 1e9; for (let i = 0; i < 10; i++) tick(w3);
  t('samurai bot stops the target while a threat is near it (#71)', t3.order?.type === 'stop' || t3.cowerUntil > 0 || s3.cd.direct_target > 0); }
{ // #72 / #170 with a samurai weight, a lone ninja bot holds back from a guarded target; an ally near the target makes it go
  const mk = () => { const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const n = w.entities.find(e => e.bot && e.role === 'ninja'), sm = w.entities.find(e => e.role === 'samurai'), tg = w.target;
    clear(w, [n, sm, tg]); n.ai.wait = 0; tg.order = { type: 'stop' }; tg.cowerUntil = 1e9; tg.x = 60; tg.y = 60; tg.dir = { x: 1, y: 0 }; sm.bot = false; sm.x = 61; sm.y = 63; sm.dir = { x: 0, y: -1 }; n.x = 50; n.y = 60; n.dir = { x: 1, y: 0 }; return { w, n, tg, sm }; };
  T.bot_w_samurai = 2; { const { w, n, tg } = mk(); for (let i = 0; i < 20 * 4; i++) tick(w); t('ninja bot holds back when a samurai guards the target (#72, #170)', tg.hp >= tg.maxHp - 2 && Math.hypot(n.x - tg.x, n.y - tg.y) > 5);
    t('...fight score is negative (#170)', fightScore(w, n, tg) < 0); }
  { const { w, n, tg, sm } = mk(); const ally = spawn(w, 'ninja', 56, 58, { look: 0 }); ally.bot = false; sm.x = 61; sm.y = 63; T.bot_w_samurai = 0.5; T.bot_ally_radius = 16; const keep = T.bot_w_ally; T.bot_w_ally = 1;
    t('an ally near the target lifts the score (#170)', fightScore(w, n, tg) >= 0); T.bot_w_ally = keep; }
  T.bot_w_samurai = 0; T.bot_ally_radius = 16;
  { const { w, n, tg } = mk(); w.entities.find(e => e.role === 'samurai').alive = false; for (let i = 0; i < 20 * 25 && tg.hp === tg.maxHp; i++) tick(w); t('with no samurai guarding, the ninja bot goes in (#72)', tg.hp < tg.maxHp); } }
{ // #189 a ninja bot backs off when a samurai winds up a swing at it
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const n = w.entities.find(e => e.bot && e.role === 'ninja'), sm = w.entities.find(e => e.role === 'samurai'), tg = w.target;
  clear(w, [n, sm, tg]); tg.order = { type: 'stop' }; tg.x = 90; tg.y = 90; n.x = 50; n.y = 50; sm.bot = false; sm.x = 52; sm.y = 50; sm.dir = { x: -1, y: 0 }; const keep = T.bot_evade_chance; T.bot_evade_chance = 1;
  attack(w, sm); for (let i = 0; i < 8; i++) tick(w); T.bot_evade_chance = keep; t('ninja bot runs from a samurai who winds up a swing (#189)', n.x < 48.5 && n.hp === n.maxHp); }
{ // #92 a samurai loses sight of a ninja, goes to where it was last seen, then returns to the target
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), tg = w.target;
  clear(w, [sm, tg]); tg.order = { type: 'stop' }; tg.x = 60; tg.y = 60; const a = (sm.id * 2.4) % (Math.PI * 2); sm.x = 60 + Math.cos(a) * T.bot_escort_ring; sm.y = 60 + Math.sin(a) * T.bot_escort_ring;
  sm.lead = { x: 60 + 12, y: 60, t: w.time }; const x0 = Math.hypot(sm.x - 72, sm.y - 60); tick(w, 0.5); tick(w, 0.5);
  t('samurai bot heads for a lost ninja\'s last position (#92)', Math.hypot(sm.x - 72, sm.y - 60) < x0 && sm.aiState === 'lost');
  for (let i = 0; i < 20 * 25; i++) tick(w); t('...and returns to the target afterwards (#92)', Math.hypot(sm.x - tg.x, sm.y - tg.y) <= T.bot_escort_leash); }
{ // #117 one samurai bot at a time is the scout; it rotates every bot_scout_period_s, and the spot is ahead or behind along the route
  const w = make('a'), bots = w.entities.filter(e => e.role === 'samurai' && e.bot).sort((p, q) => p.id - q.id); w.target.routeS = 50;
  const s0 = scoutSpot(w, bots[0], w.target); w.time = T.bot_scout_period_s + 1; const s1 = scoutSpot(w, bots[1], w.target), s1b = scoutSpot(w, bots[0], w.target);
  t('exactly one scout at a time, rotating (#117)', !!s0 && !!s1 && !s1b);
  t('scout direction alternates between behind and ahead (#117)', Math.hypot(s0.x - w.target.x, s0.y - w.target.y) > 0.5 && Math.hypot(s1.x - s0.x, s1.y - s0.y) > 1); }
{ // #91 a samurai chasing a revealed ninja exposes aiState 'aware' for the debug overlay
  const w = make('b'); w.village.buildings = []; w.village.propGrid = {}; const sm = w.entities.find(e => e.bot && e.role === 'samurai'), nj = w.entities.find(e => e.role === 'ninja' && e.bot), tg = w.target;
  clear(w, [sm, nj, tg]); nj.ai = null; nj.bot = false; tg.order = { type: 'stop' }; tg.x = 60; tg.y = 60; sm.x = 60; sm.y = 64; sm.dir = { x: 1, y: 0 }; nj.x = 72; nj.y = 64; nj.markedUntil = 1e9; tick(w);
  t('samurai bot state is data for the debug overlay (#91)', sm.aiState === 'aware'); }
// #23 levels: open ground, only the given people, target standing still.
const level = (id, keep) => { const w = make('b', 6, { ninja: id, samurai: id }); w.village.buildings = []; w.village.propGrid = {}; clear(w, keep(w)); w.target.order = { type: 'stop' }; w.target.x = 60; w.target.y = 60; return w; };
const samAndNinja = w => [w.entities.find(e => e.bot && e.role === 'samurai'), w.entities.find(e => e.bot && e.role === 'ninja'), w.target];
for (const [id, turns] of [['easy', false], ['normal', true], ['hard', true]]) { // a runner behind a holding samurai: only bots that hear turn round
  const w = level(id, samAndNinja), [sm, nj] = samAndNinja(w); nj.ai = null; nj.bot = false; const a = (sm.id * 2.4) % (Math.PI * 2);
  sm.x = 60 + Math.cos(a) * T.bot_escort_ring; sm.y = 60 + Math.sin(a) * T.bot_escort_ring; nj.x = 60 - Math.cos(a) * 5; nj.y = 60 - Math.sin(a) * 5; sm.dir = { x: Math.cos(a), y: Math.sin(a) };
  let faced = false; for (let i = 0; i < 20; i++) { nj.noise = { id: 'ninja_run', r: 20, t: w.time }; tick(w); const d = Math.hypot(nj.x - sm.x, nj.y - sm.y); if ((sm.dir.x * (nj.x - sm.x) + sm.dir.y * (nj.y - sm.y)) / d > 0.5) faced = true; }
  t(`${id} samurai bot ${turns ? 'turns to' : 'ignores'} noise behind it (#23)`, faced === turns); }
for (const id of ['easy', 'normal', 'hard']) { // the mark ran out; every bot still knows the ninja it sees
  const w = level(id, samAndNinja), [sm, nj] = samAndNinja(w); nj.ai = null; nj.bot = false; sm.x = 60; sm.y = 64; nj.x = 63; nj.y = 64; sm.dir = { x: 1, y: 0 }; nj.markedUntil = w.time + 0.06; tick(w); nj.markedUntil = 0; sm.lead = null; const hp = nj.hp;
  for (let i = 0; i < 60; i++) { nj.hp = Math.max(nj.hp, 1); tick(w); } t(`${id} samurai bot still knows a ninja once the mark is gone (#23)`, nj.hp < hp); }
for (const id of ['easy', 'normal', 'hard']) for (const [what, act] of [['sprints', n => { n.speed = n.unit.run_speed; }], ['has its sword out', (n, w) => { n.armedAt = w.time; }], ['only walks', n => { n.speed = n.unit.walk_speed; }]]) {
  const w = level(id, samAndNinja), [sm, nj] = samAndNinja(w); nj.ai = null; nj.bot = false; sm.x = 60; sm.y = 64; nj.x = 69; nj.y = 64; sm.dir = { x: 1, y: 0 };
  let chased = false; for (let i = 0; i < 20; i++) { act(nj, w); tick(w); chased ||= sm.aiState === 'aware'; } t(`${id} samurai bot ${what === 'only walks' ? 'lets a ninja be who' : 'goes for a ninja who'} ${what}`, chased === (what !== 'only walks')); }
{ const w = level('hard', samAndNinja), [sm, nj] = samAndNinja(w); nj.ai = null; nj.bot = false; sm.x = 60; sm.y = 64; nj.x = 63; nj.y = 64; sm.dir = { x: 1, y: 0 }; nj.markedUntil = w.time + 0.06; tick(w); const knew = !!sm.mem?.[nj.id];
  nj.markedUntil = 0; nj.look = nj.look + 1; sm.dir = { x: 1, y: 0 }; tick(w); t('a new look (Disguise) breaks a hard samurai\'s memory (#23)', knew && !sm.mem[nj.id]); }
{ const w = level('hard', samAndNinja), [, nj] = samAndNinja(w), tg = w.target, goal = pointAt(w, 40 + data.bots.hard.set.bot_ambush_lead); clear(w, [nj, tg]); nj.x = goal.x; nj.y = goal.y - 14; tg.x = goal.x; tg.y = goal.y + 60; tg.routeS = 40;
  for (let i = 0; i < 40; i++) { tg.routeS = 40; tick(w); } const near = Math.hypot(nj.x - goal.x, nj.y - goal.y); t('hard ninja bot walks (silent) to the route instead of idling (#23)', near < 14 - T.ninja_walk_speed && nj.speed <= T.ninja_walk_speed + 0.01); }
{ // #23 a bot cannot hold the target for ever because a villager loiters next to it
  const w = level('easy', w => [w.entities.find(e => e.bot && e.role === 'samurai'), w.entities.find(e => e.role === 'civilian'), w.target]), sm = w.entities.find(e => e.alive && e.role === 'samurai'), c = w.entities.find(e => e.alive && e.role === 'civilian'), tg = w.target;
  tg.order = null; let held = 0; for (let i = 0; i < 20 * 40; i++) { c.x = tg.x + 2; c.y = tg.y; c.sus = { [sm.id]: 1 }; sm.dir = { x: c.x - sm.x, y: c.y - sm.y }; tick(w); if (tg.order?.type === 'stop') held += 1 / 20; }
  t('a bot stop order is released after bot_stop_max_s (#23)', held > 0 && held < 34); }
const outcomes = {}; let longest = 0;
for (const seed of ['s1', 's2', 's3', 's4', 's5', 's6']) { const r = runRound(seed, 8); outcomes[r.team] = (outcomes[r.team] ?? 0) + 1; longest = Math.max(longest, r.time); }
console.log('6 bot-only rounds (8 players):', JSON.stringify(outcomes), 'longest', longest.toFixed(0) + ' s');
t('bot-only rounds finish without crashing and produce winners', Object.keys(outcomes).some(k => k !== 'none'));
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
