// Entry point. Convention: content lives in data/*.json, logic lives in modules beside this file.
import { loadData, validateOverrides, applyOverrides, dataVersion } from './data.js';
import { step, availableInteract } from './player.js';
import { createInput } from './input.js';
import { updateCivilian } from './civilians.js';
import { updateTarget } from './target.js';
import { updateNoise } from './noise.js';
import { updateDoors } from './vision.js';
import { attack, updateReveals } from './combat.js';
import { updateSuspicion } from './suspicion.js';
import { updateEvents } from './events.js';
import { regen } from './world.js';
import { useAbility, cooldownLeft } from './abilities.js';
import { useConsumable, updateConsumables } from './consumables.js';
import { setupRound, checkWin, updateView } from './round.js';
import { initBot, updateBot } from './bots.js';
import { draw } from './render.js';
import { toggleDebugPanel, showMenu, showResult, updateFeed, showSettings, updateHud, updateRouteBar, showTeamBanner, showDeathBanner, updateTeamPanel, tipLines, setUnitData, unitCards, drawUnitCards } from './ui.js';
import { loadSettings, saveSettings } from './settings.js';
import { runDebug, debugAllowed } from './debug.js';
import { createLobby } from './lobby.js';

const canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
const data = await loadData(), T = data.tunables, version = dataVersion(data);
// #168 ability bar sizing from tunables: slots shrink to fit the screen (min / max) with an edge margin.
for (const [k, v] of [['--slot-max', T.bar_slot_max_px], ['--slot-min', T.bar_slot_min_px], ['--bar-edge', T.bar_edge_px], ['--bar-gap', T.bar_gap_px]]) document.documentElement.style.setProperty(k, v + 'px');
setUnitData(data);
{ const l = document.getElementById('loading'); l.insertAdjacentHTML('beforeend', unitCards(data)); drawUnitCards(l); l.classList.add('ready'); setTimeout(() => { l.classList.add('done'); setTimeout(() => l.remove(), 600); }, T.loading_hold_ms); } // #115
let world, cfg, cycle = false, inMenu = false, match = null;
// #173 advanced options: a JSON override of tunables and ability / item rows, validated before it is applied and kept in localStorage.
const OPT_KEY = 'kageken.options'; let options = {};
const setOptions = o => { const errs = validateOverrides(o, data); if (errs.length) return errs; const bad = applyOverrides(data, o); if (bad.length) return bad; options = o; try { Object.keys(o).length ? localStorage.setItem(OPT_KEY, JSON.stringify(o)) : localStorage.removeItem(OPT_KEY); } catch { /* private mode */ } return []; };
const advanced = { get: () => Object.keys(options).length ? JSON.stringify(options, null, 2) : '', active: () => Object.keys(options).length > 0, reset: () => setOptions({}),
  set: text => { let o; try { o = text.trim() ? JSON.parse(text) : {}; } catch (e) { return ['Not valid JSON: ' + e.message]; } return setOptions(o); } };
try { const saved = JSON.parse(localStorage.getItem(OPT_KEY) ?? 'null'); if (saved && setOptions(saved).length) localStorage.removeItem(OPT_KEY); } catch { /* ignore bad saved options */ }
const settings = loadSettings(T);
const dbgBtn = document.getElementById('dbgbtn'), debugRows = () => Object.values(data.debug).filter(r => r.enabled !== false);
const syncDebug = () => { dbgBtn.hidden = !settings.debug; if (!settings.debug) toggleDebugPanel([], null, false); };
document.getElementById('gear').onclick = () => showSettings(settings, ch => { Object.assign(settings, ch); saveSettings(settings); syncDebug(); });
dbgBtn.onclick = () => { if (world && debugAllowed(world)) toggleDebugPanel(debugRows(), id => runDebug(world, id)); }; // #118 commands: off by default, never online
addEventListener('keydown', e => { if (e.code === 'Backquote' && settings.debug && world && debugAllowed(world) && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName)) { e.preventDefault(); dbgBtn.onclick(); } });
syncDebug();
addEventListener('keydown', e => { if (e.key === 'Escape') document.getElementById('overlay').hidden = document.getElementById('overlay').querySelector('#s-close') ? true : document.getElementById('overlay').hidden; });

const cam = { x: 0, y: 0, s: 1 };
const toWorld = (px, py) => ({ x: cam.x + (px * devicePixelRatio - canvas.width / 2) / cam.s, y: cam.y + (py * devicePixelRatio - canvas.height / 2) / cam.s });
const input = createInput(canvas, T, toWorld);
const useSlot = (id, tap) => { const p = world.player; if (id === 'attack') return p.alive && world.time >= (p.swingUntil ?? 0) && attack(world, p, null); return data.abilities[id] ? useAbility(world, p, id, tap) : useConsumable(world, p, id, tap); };
const ATTACK_SLOT = { id: 'attack', label: 'Attack', icon: '⚔', key: 'Spc', needsTarget: false }; // #53: attack on the bar, both teams
const ATTACK_ROW = { name: 'Attack', desc: 'Sword swipe in front of you. Samurai block hits from the front.', use: 'Space, F, click, or tap the slot.', cooldown_s: T.attack_cooldown_s };
input.onSlot(s => useSlot(s.id, null));
addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); cycle = true; } });

// #96 match: best of 2*toWin-1 rounds; the local player's side flips after every round (T.match_flip_sides) and bots fill the other seats. #119 watch mode has no match.
function startMatch(c) { match = c.role === 'watch' ? null : { toWin: c.toWin ?? T.rounds_to_win, round: 1, wins: { you: 0, them: 0 }, role: null, counted: false }; startRound(c); }
const matchRounds = m => 2 * m.toWin - 1, matchOver = m => m.wins.you >= m.toWin || m.wins.them >= m.toWin;
function startRound(c) {
  inMenu = false; cfg = c; world = setupRound(data, cfg);
  world.entities.forEach(e => e.bot && initBot(world, e));
  const p = world.player; world.match = match; if (match) { match.role = p.role; match.counted = false; }
  input.selected = null;
  // Bar: abilities marked slot "first" (ninja Dodge roll, #171), Attack, other abilities, then consumables. All from data.
  const ab = world.watch ? [] : p.unit.abilities.map(id => data.abilities[id]).filter(a => a.enabled !== false).map(a => ({ id: a.id, label: a.name, key: a.key, first: a.slot === 'first', aim: a.aim, needsTarget: ['mark', 'order_target', 'inspect'].includes(a.effect), tip: () => tipLines(a, T) }));
  input.setSlots(world.watch ? [] : [...ab.filter(s => s.first), { ...ATTACK_SLOT, tip: () => tipLines(ATTACK_ROW, T, { attack: true }) }, ...ab.filter(s => !s.first),
    ...(world.watch ? [] : p.loadout ?? []).map(l => ({ id: l.id, label: data.consumables[l.id].name, aim: data.consumables[l.id].aim, needsTarget: ['lure', 'projectile', 'whistle'].includes(data.consumables[l.id].effect), tip: () => tipLines(data.consumables[l.id], T, { charges: l.charges }) }))]);
  if (world.watch) world.debug = { ...(world.debug ?? {}) };
  showTeamBanner(world);
  window.__kk = { world, player: p, village: world.village }; // debug/test hook
}

// Title menu, and the online lobby behind its Play online button (#17).
const lobby = createLobby({ T, data, version, onBack: () => menu() });
function menu(defaults = {}) { showMenu(T, startMatch, defaults, advanced, lobby.available ? () => lobby.show() : null); }

function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; }
addEventListener('resize', resize); resize();

function update(dt) {
  const p = world.player, i = input.poll();
  world.time += dt;
  world.debug ??= {}; world.debug.ai = !!settings.debugAI; // #91
  if (p.alive && !world.watch) {
    const interact = input.consumeInteract(); // always consumed, so a press during a channel doesn't fire later
    step(p, p.channel || world.time < (p.swingUntil ?? 0) ? { x: 0, y: 0 } : { x: i.x, y: i.y, run: i.run, interact }, dt, world.village, T);
    const atk = input.consumeAttack(); if (atk) attack(world, p, atk.aim);
    const tap = input.consumeTap(); if (tap) useSlot(tap.slot, tap);
  } else { cycle = cycle || !!input.consumeAttack(); input.consumeTap(); }
  for (const e of world.entities) if (e.alive) { if (e.bot) updateBot(world, e, dt); else if (e.ai) updateCivilian(world, e, dt); }
  updateConsumables(world, dt); updateEvents(world, dt); updateTarget(world, dt); regen(world, dt); updateNoise(world); updateDoors(world); updateReveals(world); updateSuspicion(world, dt);
  if (!p.alive && !world.watch && !world.deathShown) { world.deathShown = true; input.clearSelection(); showDeathBanner(world); } // #205
  updateView(world, cycle); cycle = false;
  checkWin(world);
}

let last = performance.now(), shownResult = false;
function frame(now = last) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  if (world) {
    // #205: after the round ends the world keeps running for result_delay_s so the last kill plays out, then the result card appears.
    if (world.winner && world.winnerAt === undefined) world.winnerAt = now;
    if (!world.winner || (now - world.winnerAt < T.result_delay_s * 1000)) { if (!inMenu) update(dt); }
    else if (!shownResult) { shownResult = true;
      if (match && !match.counted) { match.counted = true; world.winner.team === world.player.role ? match.wins.you++ : match.wins.them++; }
      const over = match && matchOver(match), seed = () => Math.random().toString(36).slice(2, 7), again = () => { shownResult = false;
        if (!match) startRound({ ...cfg, seed: seed() });                                    // single round or watch mode: go again
        else if (over) startMatch({ ...cfg, seed: seed(), role: cfg.role });                  // match over: a new match
        else { match.round++; startRound({ ...cfg, seed: seed(), role: T.match_flip_sides ? (match.role === 'ninja' ? 'samurai' : 'ninja') : match.role }); } };
      showResult(world, cfg, again, () => { shownResult = false; match = null; menu(cfg); }, match && { ...match, rounds: matchRounds(match), over }); }
    const p = world.player, v = world.view;
    for (const s of input.slots) {
      if (s.id === 'attack') { const cd = cooldownLeft(world, p, 'attack'); input.slotState('attack', cd > 0 ? cd.toFixed(1) : '', cd <= 0 && p.alive, cd / T.attack_cooldown_s); }
      else if (!data.abilities[s.id]) { const l = p.loadout.find(l => l.id === s.id), n = l.charges; input.slotState(s.id, '', n > 0 && p.alive, 0, { n, max: l.max ?? n }); }
      else { const cd = cooldownLeft(world, p, s.id); input.slotState(s.id, cd > 0 ? Math.ceil(cd) : '', cd <= 0 && p.alive, cd / (data.abilities[s.id].cooldown_s || 1)); }
    }
    input.setInteract(p.alive && !world.watch && !p.channel && !world.winner ? availableInteract(p, world.village, T) : null);
    cam.x = v.x; cam.y = v.y;
    draw(ctx, canvas, world, cam, input); updateFeed(world); updateHud(world); updateRouteBar(world); updateTeamPanel(world);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// URL params (?seed=&role=&players=&bots=) start straight away; otherwise show the menu.
const q = new URLSearchParams(location.search);
if (q.has('seed') || q.has('role') || q.has('players')) startMatch({ seed: q.get('seed') ?? 'kageken', role: q.get('role') ?? 'random', players: +(q.get('players') ?? 6), bots: data.bots[q.get('bots')] ? q.get('bots') : 'easy', toWin: q.has('wins') ? +q.get('wins') : q.has('role') ? 1 : undefined });
else if (q.has('room') && lobby.available) lobby.show(q.get('room')); // invite link (#17)
else menu();

window.DDGDMenu?.setup({
  playing: () => !!world && !inMenu && document.getElementById('overlay').hidden,
  settings: [{ label: () => 'Game settings', close: true, click: () => {
    inMenu = true; // hold the round while the settings card is up
    document.getElementById('gear').click();
    document.getElementById('s-close').addEventListener('click', () => { inMenu = false; });
  } }],
});
