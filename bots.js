// Bots. Pure (no DOM). Levels are rows in data/bots.json (#23): Easy knows only what its own vision cone shows; Normal also hears noise; Hard also remembers ninja it has identified, ambushes the route and uses abilities well.
// Ninja bot: blends in as a civilian on routine loops; if it sees the target it hunts it.
// Samurai bot: escorts the target in a ring around it, scans left and right, and attacks only visible, obviously hostile people.
import { inCloud, smokeAlpha, smokeHides, smokeReach, canSee as coneSees } from './vision.js';
import { attack, revealedTo, isRevealed, knows } from './combat.js';
import { useAbility, cooldownLeft } from './abilities.js';
import { useConsumable } from './consumables.js';
import { pointAt } from './target.js';
import { step } from './player.js';
import { updateCivilian, routeWaypoints } from './civilians.js';
import { noiseMarked } from './noise.js';

// #209: smoke blinds bots too: anyone standing inside a cloud is not seen (the cloud draws them as an outline only).
const canSee = (world, viewer, e) => coneSees(world, viewer, e) && !inCloud(world, e);

// #23 this bot's level row, and the tunables as this level sees them (the row's `set` laid over world.T).
export const tierOf = (world, b) => world.data.bots?.[world.tiers?.[b.role] ?? 'easy'] ?? { set: {} };
function tuning(world, b) {
  const row = tierOf(world, b); world.botT ??= {};
  return world.botT[row.id] ??= Object.assign(Object.create(world.T), row.set);
}
// People this bot hears right now but may not see. Hearing gives a place, never an identity: civilians sound like ninja.
const heardBy = (world, b, pred) => tierOf(world, b).hears ? world.entities.filter(e => pred(e) && noiseMarked(world, b, e)).sort((p, q) => dist(p, b) - dist(q, b)) : [];

// What no villager ever does: running, or having a sword out.
const givesAway = (world, e) => e.role === 'ninja' && (e.speed > e.unit.walk_speed * 1.05 || !!e.windup || world.time - (e.armedAt ?? -99) < world.T.ninja_sword_show_s);
// Samurai memory: a ninja it has seen exposed stays known to it (position and look) for remembers_s; it acts on it after bot_react_s. A new look (Disguise) breaks it.
function remember(world, b) {
  const keep = tierOf(world, b).remembers_s; if (!keep) return;
  b.mem ??= {}; const react = tuning(world, b).bot_react_s;
  for (const e of world.entities) if (e.alive && e.role === 'ninja' && canSee(world, b, e) && (e.pingUntil > world.time || e.markedUntil > world.time || revealedTo(world, b, e) || knows(world, b, e) || givesAway(world, e) || b.mem[e.id])) {
    const m = b.mem[e.id]; if (m && m.look !== e.look && !revealedTo(world, b, e)) { delete b.mem[e.id]; continue; }
    if (!m) b.lead = { x: e.x, y: e.y, t: world.time }; // look up and go and see at once; it takes bot_react_s to be sure
    b.mem[e.id] = { x: e.x, y: e.y, look: e.look, t: m && !givesAway(world, e) ? m.t : world.time, at: m?.at ?? world.time + react };
  }
  for (const [id, m] of Object.entries(b.mem)) if (world.time - m.t > keep || !world.entities[id].alive) delete b.mem[id];
}
const remembers = (world, b, e) => b.mem?.[e.id]?.look === e.look && world.time >= b.mem[e.id].at;

export function initBot(world, b) {
  if (b.role !== 'ninja') return;
  const wps = routeWaypoints(world).filter(w => Math.hypot(w.x - b.x, w.y - b.y) < world.T.chunk_size * 2);
  b.ai = { wps: wps.length ? wps : [{ x: b.x, y: b.y }], i: 0, wait: 0, state: 'routine', until: 0, from: null, delay: 0, stuckT: 0, lx: b.x, ly: b.y, kitT: 0, lastKit: 0, waitS: 0 };
}

const toward = (b, p) => ({ x: p.x - b.x, y: p.y - b.y });
// Obviously hostile: pinged, marked, mid-swing, or (while the target is under attack) anyone close to the target.
const hostile = (world, b, e) => e.role !== 'samurai' && e.role !== 'target' && (e.pingUntil > world.time || e.markedUntil > world.time || revealedTo(world, b, e) || knows(world, b, e) || remembers(world, b, e)
  || (world.time - (world.target.hurtAt ?? -99) < world.T.bot_alarm_s && Math.hypot(e.x - world.target.x, e.y - world.target.y) < world.T.bot_alarm_radius));

// #225 hunt rule: a samurai bot leaves the escort to patrol when another living samurai is already on the target and is a human or a bot with a lower id (the lowest-id bot always stays).
function shouldHunt(world, b) {
  const t = world.target, T = tuning(world, b);
  return world.entities.some(o => o !== b && o.alive && o.role === 'samurai' && (!o.bot || o.id < b.id) && Math.hypot(o.x - t.x, o.y - t.y) <= T.bot_escort_leash * (b.hunt ? 1.5 : 1));
}
// Patrol: walk to a waypoint within bot_hunt_radius of the target, scan there a few seconds, pick another. Attacks still go through the shared `foe` check above.
function hunt(world, b, dt, far = false) {
  const T = tuning(world, b), t = world.target, h = b.hunt ??= { wp: null, wait: 0 };
  if (!far && (!h.wp || h.wait < 0)) { const pts = routeWaypoints(world).filter(w => Math.hypot(w.x - t.x, w.y - t.y) <= T.bot_hunt_radius); h.wp = pts[Math.floor(world.rand() * pts.length)] ?? { x: t.x, y: t.y }; h.wait = 0; h.at = false; }
  const d = toward(b, h.wp), dist = Math.hypot(d.x, d.y);
  if (!h.at && dist > T.civ_arrive) { step(b, { ...d, run: false }, dt, world.village, T); return; }
  if (!h.at) { h.at = true; h.wait = T.bot_hunt_wait_s[0] + world.rand() * (T.bot_hunt_wait_s[1] - T.bot_hunt_wait_s[0]); }
  h.wait -= dt; if (h.wait <= 0) { h.wp = null; h.wait = -1; }
  const ang = Math.atan2(b.dir.y, b.dir.x) + Math.sin(world.time * T.bot_scan_speed * 2 + b.id) * T.bot_scan_rad * dt * 3;
  b.dir = { x: Math.cos(ang), y: Math.sin(ang) }; step(b, { x: 0, y: 0 }, dt, world.village, T);
}

// #261 patrol: like hunt, but waypoints anywhere in the village (up to bot_patrol_radius from the target). Foes, leads, noise and suspicion are checked before this in updateBot, so a patrol still reacts.
function patrol(world, b, dt) {
  const T = tuning(world, b), t = world.target, h = b.hunt ??= { wp: null, wait: 0 };
  if (!h.wp || h.wait < 0) { const pts = routeWaypoints(world).filter(w => Math.hypot(w.x - t.x, w.y - t.y) <= T.bot_patrol_radius); h.wp = pts[Math.floor(world.rand() * pts.length)] ?? { x: t.x, y: t.y }; h.wait = 0; h.at = false; }
  hunt(world, b, dt, true);
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const exposed = (world, b) => b.markedUntil > world.time || b.knownUntil > world.time || b.pingUntil > world.time || isRevealed(world, b); // a ninja knows when it is marked (HUD) or has been seen
const seenSamurai = (world, b) => world.entities.filter(e => e.alive && e.role === 'samurai' && canSee(world, b, e));
const has = (b, id) => b.loadout?.find(s => s.id === id && s.charges > 0);

// #170 fight score: how good a strike on the target looks, from what this bot can see. Allies near the target and a hurt target help; visible samurai near the target hurt. Weights are tunables.
export function fightScore(world, b, t) {
  const T = tuning(world, b);
  const sam = seenSamurai(world, b).filter(s => dist(s, t) <= T.bot_gap_radius).length;
  const ally = world.entities.filter(e => e.alive && e.role === 'ninja' && e !== b && dist(e, t) <= T.bot_ally_radius).length; // ninja know their teammates (#204)
  return ally * T.bot_w_ally + (1 - t.hp / t.maxHp) * T.bot_w_hurt - sam * T.bot_w_samurai;
}

// #70 ninja kit rules (checked every bot_kit_check_s). Returns true if something was used.
function useKit(world, b, t) {
  const T = tuning(world, b), near = seenSamurai(world, b).filter(s => dist(s, b) < T.bot_threat_radius), ex = exposed(world, b);
  if (ex && near.length) { if (has(b, 'smoke')) return useConsumable(world, b, 'smoke'); if (has(b, 'grapple') && useConsumable(world, b, 'grapple')) return true;
    if (has(b, 'rope') && near.some(s => dist(s, b) < T.bot_threat_radius * 0.7)) return useConsumable(world, b, 'rope'); if (has(b, 'caltrops')) return useConsumable(world, b, 'caltrops'); } // #254 traps slow a chaser // grapple is an escape: the bot drops again after bot_roof_s
  if (ex && !near.length && has(b, 'disguise')) return useConsumable(world, b, 'disguise');
  if (has(b, 'kunai') && t.alive && canSee(world, b, t)) { const d = dist(b, t); // harass the target when a strike would be unwise
    if (d >= T.bot_kunai_min && d <= T.bot_kunai_max && fightScore(world, b, t) < T.bot_fight_min) { b.dir = { x: (t.x - b.x) / d, y: (t.y - b.y) / d }; return useConsumable(world, b, 'kunai', { x: t.x, y: t.y }); } }
  if (world.time - b.ai.lastKit > T.bot_kit_idle_s && has(b, 'noisemaker')) return useConsumable(world, b, 'noisemaker', { x: b.x + b.dir.x * 6, y: b.y + b.dir.y * 6 }); // idle: draw a crowd
  return false;
}
// #189 evade: a samurai drawing back for a swing within reach is a moment to step out of it. Decided once per wind-up, from what the bot sees.
function tryEvade(world, b) {
  const T = tuning(world, b), s = seenSamurai(world, b).find(s => s.windup && s.windup !== b.ai.dodged && dist(s, b) < T.bot_evade_dist); if (!s) return;
  b.ai.dodged = s.windup; if (world.rand() < T.bot_evade_chance) b.ai.retreatUntil = Math.max(b.ai.retreatUntil ?? 0, world.time + T.bot_evade_s);
}

// #71 samurai ability rules, checked every bot_kit_check_s. Yell: someone suspicious in earshot of it, or a crowd round the target. Direct target: stop it while a threat is near, resume when clear.
function useSamuraiKit(world, b, t) {
  const T = tuning(world, b), odd = world.entities.some(e => e.alive && e !== b && e.role !== 'samurai' && e.role !== 'target' && e.markedUntil <= world.time && dist(e, b) <= T.yell_range * 0.9 && canSee(world, b, e)
    && ((T.bot_yell_on_ping && e.pingUntil > world.time) || remembers(world, b, e) || (e.sus?.[b.id] ?? 0) >= T.bot_yell_sus));
  const crowd = t.alive && dist(b, t) <= T.yell_range * 0.5 && world.entities.filter(e => e.alive && e.role === 'civilian' && dist(e, t) <= T.bot_clear_radius).length > T.bot_clear_count;
  const struck = world.time - (t.hurtAt ?? -99) < T.bot_yell_hurt_s && dist(b, t) <= T.yell_range * 0.7; // someone just cut the target: whoever it was is close by
  if ((odd || crowd || struck) && useAbility(world, b, 'yell')) return true;
  if (!t.alive) return false;
  const heldTooLong = t.botStop && world.time - (t.botStopAt ?? 0) > T.bot_stop_max_s; if (heldTooLong) t.botStopRest = world.time + T.bot_stop_rest_s; // a villager loitering by the target must not hold it for ever
  const threat = world.time >= (t.botStopRest ?? 0) && world.entities.some(e => e.alive && e.role !== 'samurai' && e.role !== 'target' && dist(e, t) <= T.bot_stop_radius && canSee(world, b, e) && (hostile(world, b, e) || (e.sus?.[b.id] ?? 0) >= T.suspicion_investigate));
  if (threat) { t.threatAt = world.time; if (t.order?.type !== 'stop' && dist(b, t) <= T.direct_range && useAbility(world, b, 'direct_target', { x: t.x, y: t.y })) { t.botStop = true; t.botStopAt = world.time; return true; } }
  else if (t.botStop && t.order?.type === 'stop' && (heldTooLong || world.time - (t.threatAt ?? -99) > T.bot_go_s) && dist(b, t) <= T.direct_range) { if (useAbility(world, b, 'direct_target', { x: t.x, y: t.y })) { t.botStop = false; return true; } return false; } // retried each check if the target is cowering and ignores it // toggles stop -> go; bots only release a stop a bot gave (a human's stays)
  else if (t.botStop && t.order?.type !== 'stop') t.botStop = false;
  return false;
}
// #117 scout: one samurai bot at a time stands bot_scout_dist ahead of or behind the target along the route; who and which way rotate every bot_scout_period_s.
export function scoutSpot(world, b, t) {
  const T = tuning(world, b), bots = world.entities.filter(e => e.alive && e.role === 'samurai' && e.bot).sort((p, q) => p.id - q.id); if (bots.length < 2) return null;
  const k = Math.floor(world.time / T.bot_scout_period_s);
  if (bots[k % bots.length] !== b) return null;
  return pointAt(world, t.routeS + (k % 2 ? T.bot_scout_dist : -T.bot_scout_dist));
}

// #23 where a ninja that cannot see the target goes instead of its idle loop: towards a fight it hears (Normal, Hard), or to the route just ahead of the target (Hard: the progress bar tells every ninja how far it has come).
function ninjaGoal(world, b, t, T) {
  if (!t.alive || b.markedUntil > world.time) return null;
  const fight = heardBy(world, b, e => e.role !== 'civilian' && e.noise?.id === 'combat')[0];
  if (fight) b.ai.fight = { x: fight.x, y: fight.y, t: world.time };
  if (b.ai.fight && world.time - b.ai.fight.t < T.bot_join_s && dist(b, b.ai.fight) > T.bot_wait_dist * 0.5) return b.ai.fight;
  if (!tierOf(world, b).ambush) return null;
  const p = pointAt(world, t.routeS + T.bot_ambush_lead);
  return dist(b, p) > T.bot_ambush_near ? p : null;
}

export function updateBot(world, b, dt) {
  const T = tuning(world, b), t = world.target;
  if (world.time < (b.swingUntil ?? 0)) { step(b, { x: 0, y: 0 }, dt, world.village, T); return; } // rooted while swinging (#54)
  if (b.role === 'ninja') {
    if (b.channel) { step(b, { x: 0, y: 0 }, dt, world.village, T); return; } // changing clothes
    if (b.onRoof) { b.ai.roofT = (b.ai.roofT ?? 0) + dt; step(b, { x: 0, y: 0, interact: b.ai.roofT > T.bot_roof_s }, dt, world.village, T); if (!b.onRoof) b.ai.roofT = 0; return; } // grappled to a roof: wait a moment, then climb down
    tryEvade(world, b);
    b.ai.kitT -= dt; if (b.ai.kitT <= 0) { b.ai.kitT = T.bot_kit_check_s; if (useKit(world, b, t)) { b.ai.lastKit = world.time; b.ai.kitT = T.bot_kit_gap_s; } }
    if (b.ai.retreatUntil > world.time) { // #251 hurt after a strike: break away from the nearest samurai (or the target) and blend back in
      const s = seenSamurai(world, b).sort((p, q) => dist(p, b) - dist(q, b))[0] ?? t, d = toward(s, b); step(b, { ...d, run: true }, dt, world.village, T); return;
    }
    if (exposed(world, b) && b.hp <= b.maxHp * T.bot_retreat_hp && seenSamurai(world, b).some(s => dist(s, b) < T.bot_threat_radius)) { b.ai.retreatUntil = world.time + T.bot_retreat_s; return; }
    const smoker = T.bot_smoke_strike > 0 && (b.ai.smoker ??= world.rand() < T.bot_smoke_strike); // rolled once a round
    if (t.alive && (canSee(world, b, t) || (smoker && dist(b, t) < T.bot_smoke_reach))) { // hunt (up close, an outline in smoke is enough for a bot that strikes from smoke)
      const d = toward(b, t), dist2 = Math.hypot(d.x, d.y);
      // #72 / #170: wait for an opening instead of beelining. Commit only when the fight score is good, or after bot_wait_max_s of waiting.
      const go = fightScore(world, b, t) >= T.bot_fight_min || b.ai.waitS > T.bot_wait_max_s;
      if (go) b.ai.waitS = 0; else b.ai.waitS += dt;
      if (!go && dist2 <= T.bot_wait_dist) { b.dir = { x: d.x / dist2, y: d.y / dist2 }; step(b, { x: 0, y: 0 }, dt, world.village, T); return; } // hold, blending in
      if (dist2 <= b.unit.sword_range * T.bot_engage_ratio) { b.dir = { x: d.x / dist2, y: d.y / dist2 }; step(b, { x: 0, y: 0 }, dt, world.village, T);
        if (smoker && !inCloud(world, t) && has(b, 'smoke') && world.entities.some(s => s.alive && s.role === 'samurai' && dist(s, t) < T.bot_threat_radius)) useConsumable(world, b, 'smoke'); // #23 Hard: blind the escort, then strike inside the cloud
        attack(world, b, t); }
      else if (!go || dist2 > T.bot_commit_dist) { // #224 stalk: walk (silent) to a point behind the target instead of running straight at it, then commit
        const behind = { x: t.x - t.dir.x * T.bot_stalk_offset, y: t.y - t.dir.y * T.bot_stalk_offset }, w = toward(b, behind);
        step(b, { ...(Math.hypot(w.x, w.y) < 1 ? d : w), run: false }, dt, world.village, T);
      } else step(b, { ...d, run: true }, dt, world.village, T);
    } else {
      b.ai.waitS = 0; const goal = ninjaGoal(world, b, t, T);
      if (goal) step(b, { ...toward(b, goal), run: false }, dt, world.village, T); else updateCivilian(world, b, dt);
    }
    return;
  }
  // samurai
  remember(world, b);
  b.aiState = null; // #91: read by the debug overlay ('aware' = chasing, 'lost' = searching or investigating)
  b.kitT = (b.kitT ?? 0) - dt; if (b.kitT <= 0) { b.kitT = T.bot_kit_check_s; useSamuraiKit(world, b, t); }
  const foe = world.entities.filter(e => e.alive && e !== b && hostile(world, b, e) && canSee(world, b, e) && (!t.alive || dist(e, t) <= T.bot_chase_leash))
    .sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
  if (foe) {
    b.lead = { x: foe.x, y: foe.y, t: world.time }; b.aiState = 'aware';
    const d = toward(b, foe), dist2 = Math.hypot(d.x, d.y);
    if (dist2 <= b.unit.sword_range * T.bot_engage_ratio) { b.dir = { x: d.x / dist2, y: d.y / dist2 }; step(b, { x: 0, y: 0 }, dt, world.village, T); attack(world, b, foe); }
    else step(b, { ...d, run: true }, dt, world.village, T);
    return;
  }
  const call = world.calls.find(k => world.time - k.t < 1.5 && !(k.heard ??= new Set()).has(b.id) && dist(k, b) <= k.r && k.src !== b); // #260 a dog bark: go and look
  if (call) { call.heard.add(b.id); b.lead = { x: call.x, y: call.y, t: world.time + T.bot_call_s - T.bot_lead_s, call: true }; }
  if (!t.alive) return;
  // #92 lead: a pinged ninja we cannot see is a lead too; after losing sight, go to where it was last known for bot_lead_s, then return to the target.
  const heard = world.entities.filter(e => e.alive && e.role !== 'samurai' && e.role !== 'target' && e.pingUntil > world.time && dist(e, t) <= T.bot_chase_leash).sort((p, q) => dist(p, b) - dist(q, b))[0];
  if (heard && T.bot_lead_on_ping) b.lead = { x: heard.x, y: heard.y, t: world.time };
  if (b.lead && world.time - b.lead.t < T.bot_lead_s && (b.lead.call || dist(b.lead, t) <= T.bot_chase_leash)) {
    b.aiState = 'lost'; const d = toward(b, b.lead), dist2 = Math.hypot(d.x, d.y);
    if (dist2 > T.civ_arrive) { b.dir = { x: d.x / dist2, y: d.y / dist2 }; step(b, { ...d, run: dist2 > 6 }, dt, world.village, T); return; }
    const ang = Math.atan2(b.dir.y, b.dir.x) + Math.sin(world.time * T.bot_scan_speed * 2 + b.id) * T.bot_scan_rad * dt * 3; b.dir = { x: Math.cos(ang), y: Math.sin(ang) }; step(b, { x: 0, y: 0 }, dt, world.village, T); return; // searching on the spot
  }
  // #203 investigate: a visible person this samurai is suspicious of (>= bot suspicion threshold) gets a look: turn to them and stay close until the check is done (updateProbes), no attack.
  const sus = world.entities.filter(e => e.alive && e !== b && e.sus && (e.sus[b.id] ?? 0) >= T.suspicion_investigate && canSee(world, b, e))
    .sort((p, q) => q.sus[b.id] - p.sus[b.id])[0];
  if (sus && Math.hypot(sus.x - t.x, sus.y - t.y) <= T.bot_escort_leash * 1.5) {
    b.aiState = 'lost';
    const d = toward(b, sus), dist2 = Math.hypot(d.x, d.y); b.dir = { x: d.x / (dist2 || 1), y: d.y / (dist2 || 1) };
    step(b, dist2 > T.bot_inspect_dist ? { ...d, run: false } : { x: 0, y: 0 }, dt, world.village, T); return;
  }
  if (world.time - (t.hurtAt ?? -99) < T.bot_alarm_s) { // target under attack: turn towards it and look for the attacker
    b.aiState = 'lost';
    const d = toward(b, t); b.dir = { x: d.x / (Math.hypot(d.x, d.y) || 1), y: d.y / (Math.hypot(d.x, d.y) || 1) };
    if (Math.hypot(d.x, d.y) > T.bot_escort_ring) { step(b, { ...d, run: true }, dt, world.village, T); return; }
  }
  const sc = scoutSpot(world, b, t);
  if (sc) { // #117 the scout holds its spot and scans outward instead of ringing the target
    const d = toward(b, sc), off = Math.hypot(d.x, d.y);
    if (off > T.bot_hold_enter) b.escorting = true; else if (off < T.bot_hold_exit) b.escorting = false;
    if (b.escorting) step(b, { ...d, run: off > T.bot_escort_leash }, dt, world.village, T);
    else { const base = Math.atan2(sc.y - t.y, sc.x - t.x), ang = base + Math.sin(world.time * T.bot_scan_speed + b.id) * T.bot_scan_rad; b.dir = { x: Math.cos(ang), y: Math.sin(ang) }; step(b, { x: 0, y: 0 }, dt, world.village, T); }
    return;
  }
  if (shouldHunt(world, b)) { // #225 / #261: with an escort in place, some bots patrol the whole village instead of staying near the target
    b.patrol ??= world.rand() < T.bot_patrol_share; if (b.patrol) patrol(world, b, dt); else hunt(world, b, dt); return; }
  b.hunt = null;
  const dt2 = Math.hypot(t.x - b.x, t.y - b.y), a = (b.id * 2.4) % (Math.PI * 2);
  const spot = { x: t.x + Math.cos(a) * T.bot_escort_ring, y: t.y + Math.sin(a) * T.bot_escort_ring }, d = toward(b, spot);
  // #199 hysteresis: start walking to the spot only once it is bot_hold_enter away, stop once within bot_hold_exit, so the samurai never flickers walk/idle.
  const off = Math.hypot(d.x, d.y);
  if (dt2 > T.bot_escort_leash) b.escorting = true; else if (off > T.bot_hold_enter) b.escorting = true; else if (off < T.bot_hold_exit) b.escorting = false;
  if (b.escorting) {
    step(b, { ...d, run: dt2 > T.bot_escort_leash * 2 }, dt, world.village, T);
  } else { // hold position and scan, so the cone sweeps the crowd; a bot that hears someone running nearby turns to look at them (#23)
    const heard = heardBy(world, b, e => e.role !== 'samurai' && e.role !== 'target' && dist(e, t) <= T.bot_chase_leash)[0];
    const base = heard ? Math.atan2(heard.y - b.y, heard.x - b.x) : Math.atan2(t.y - b.y, t.x - b.x) + Math.PI, ang = base + Math.sin(world.time * T.bot_scan_speed + b.id) * T.bot_scan_rad;
    b.dir = { x: Math.cos(ang), y: Math.sin(ang) }; step(b, { x: 0, y: 0 }, dt, world.village, T);
  }
}
