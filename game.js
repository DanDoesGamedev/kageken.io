// Entry point. Convention: content lives in data/*.json, logic lives in modules beside this file.
import { loadData, validateOverrides, applyOverrides, dataVersion } from './data.js';
import { availableInteract } from './player.js';
import { createInput } from './input.js';
import { cooldownLeft } from './abilities.js';
import { control, advance } from './tick.js';
import { cleanKit } from './consumables.js';
import { setupRound, checkWin, updateView, dealSides } from './round.js';
import { initBot } from './bots.js';
import { draw, freshBlow, shakeCam } from './render.js';
import { createIsoView } from './iso-view.js';
import { createChat, toggleDebugPanel, showMenu, showResult, updateFeed, showSettings, updateHud, updateRouteBar, showTeamBanner, showDeathBanner, updateTeamPanel, tipLines, setUnitData, unitCards, isTouch, drawUnitCards } from './ui.js';
import { loadSettings, saveSettings } from './settings.js';
import { runDebug, debugAllowed } from './debug.js';
import { createLobby } from './lobby.js';
import { HostPlay, JoinPlay } from './online.js';
import { hearing, speak } from './speech.js';
import { Voice } from './voice.js';

const canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
const data = await loadData(), T = data.tunables, version = dataVersion(data);
// #168 ability bar sizing from tunables: slots shrink to fit the screen (min / max) with an edge margin.
for (const [k, v] of [['--slot-max', T.bar_slot_max_px], ['--slot-min', T.bar_slot_min_px], ['--bar-edge', T.bar_edge_px], ['--bar-gap', T.bar_gap_px]]) document.documentElement.style.setProperty(k, v + 'px');
setUnitData(data);
const loading = document.getElementById('loading'); loading.insertAdjacentHTML('beforeend', unitCards()); loading.classList.add('ready'); // #115
let world, cfg, cycle = false, inMenu = false, match = null, shownResult = false, play = null; // play = HostPlay | JoinPlay while online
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
// The isometric view (iso-view.js) is the default. ?flat=1, no WebGL 2, or losing the graphics context mid-game: the flat view.
let iso = null;
const goFlat = why => { if (why) console.warn('Flat view: ' + why); iso = null; document.querySelector('canvas.iso')?.remove(); document.body.style.background = ''; document.documentElement.classList.remove('iso'); };
if (!new URLSearchParams(location.search).has('flat')) try {
  iso = await createIsoView(canvas, data); document.documentElement.classList.add('iso');
  iso.kit.el.addEventListener('webglcontextlost', () => goFlat('the graphics context was lost'));
} catch (e) { goFlat(e.message); }
setUnitData(data, iso?.sheets); drawUnitCards(loading); setTimeout(() => { loading.classList.add('done'); setTimeout(() => loading.remove(), 600); }, T.loading_hold_ms);
const toWorld = (px, py) => iso ? iso.toWorld(px, py) : ({ x: cam.x + (px * devicePixelRatio - canvas.width / 2) / cam.s, y: cam.y + (py * devicePixelRatio - canvas.height / 2) / cam.s });
const input = createInput(canvas, T, toWorld);
input.setZoom(settings.zoom ?? 1); { let t; input.onZoom = z => { clearTimeout(t); t = setTimeout(() => { settings.zoom = +z.toFixed(3); saveSettings(settings); }, 400); }; } // your zoom level is kept for next time
const ATTACK_SLOT = { id: 'attack', label: 'Attack', icon: '⚔', key: 'Spc', needsTarget: false }; // #53: attack on the bar, both teams
const ATTACK_ROW = { name: 'Attack', desc: `The sword goes back for ${T.sword_windup_s} s, then swings the way you point. Samurai who stand still block hits from the front.`, use: 'Space, F or click. Touch: swipe on the right, or tap the slot.', cooldown_s: T.attack_cooldown_s };
const pressed = []; input.onSlot(s => pressed.push(s.id)); // used on the next frame, like every other control
addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); cycle = true; } });

// #96 match: best of 2*toWin-1 rounds; the local player's side flips after every round (T.match_flip_sides) and bots fill the other seats. #119 watch mode has no match.
function startMatch(c) { match = c.role === 'watch' ? null : { toWin: c.toWin ?? T.rounds_to_win, round: 1, wins: { you: 0, them: 0 }, role: null, counted: false }; startRound({ ...c, round: 1 }); }
const matchRounds = m => 2 * m.toWin - 1, matchOver = m => m.wins.you >= m.toWin || m.wins.them >= m.toWin;
// `joined` = a world built from the host's start message (#18); otherwise the round is set up here.
function startRound(c, joined = null) {
  inMenu = false; cfg = c; shownResult = false; pressed.length = 0; world = joined ?? setupRound(data, cfg);
  if (!joined) world.entities.forEach(e => e.bot && initBot(world, e));
  const p = world.player; world.match = match; if (match) { match.role = p.role; match.counted = false; }
  input.selected = null;
  // Bar: Attack, abilities, then consumables. All from data.
  const ab = world.watch ? [] : p.unit.abilities.map(id => data.abilities[id]).filter(a => a.enabled !== false).map(a => ({ id: a.id, label: a.name, key: a.key, aim: a.aim, needsTarget: a.effect === 'order_target', tip: () => tipLines(a, T) }));
  input.setSlots(world.watch ? [] : [...(isTouch() ? [] : [{ ...ATTACK_SLOT, tip: () => tipLines(ATTACK_ROW, T, { attack: true }) }]), ...ab, // on touch a swipe attacks
    ...(world.watch ? [] : p.loadout ?? []).map(l => ({ id: l.id, label: data.consumables[l.id].name, needsTarget: false, tip: () => tipLines(data.consumables[l.id], T, { charges: l.charges }) }))]);
  if (world.watch) world.debug = { ...(world.debug ?? {}) };
  showTeamBanner(world);
  window.__kk = { world, player: p, village: world.village, get play() { return play; }, get voice() { return voice; } }; // debug/test hook
}

// Title menu, and the online lobby behind its Play online button (#17).
const lobby = createLobby({ T, data, version, onBack: () => menu(), game: { opened: startVoice, linked: (id, tx) => voice?.add(id, tx), start: () => hostMatch(), joined: hostSeat, msg: (id, m) => play instanceof HostPlay ? hostMsg(id, m) : joinerMsg(id, m), fast: (id, m) => play?.hear(...(play instanceof HostPlay ? [id, m] : [m, performance.now() / 1000])),
  drop: id => { voice?.remove(id); if (play instanceof HostPlay) play.drop(id); }, left: () => { endPlay(); voice?.close(); voice = null; micBtn.hidden = true; applyOverrides(data, options); } } });
function menu(defaults = {}) { showMenu(T, startMatch, defaults, advanced, lobby.available ? () => lobby.show() : null); }

// #22 text chat: the host decides who hears a line; a joiner's own line comes back from the host.
const chat = createChat(T, () => !!world?.online, text => { if (play instanceof HostPlay) { const l = play.say('host', text); if (l) chat.add(l); } else lobby.net?.send('host', { t: 'say', g: play.game, text }); });

// #21 voice. In the room everyone hears everyone; in a round it follows speech.js. The mic is off until the player turns it on (button or V).
let voice = null; const micBtn = document.getElementById('mic');
const personOf = id => id === 'host' ? { e: world.player, view: world.view } : play.seats.get(id);
function startVoice(host) {
  voice = new Voice({ T, host, level: (from, to) => { if (!play) return 1; const a = personOf(from), b = personOf(to); return a && b ? hearing(world, b.e, b.view, a.e) : 0; },
    heard: id => { const p = play && personOf(id); if (p) speak(world, p.e, T.voice_hold_s); }, onState: showMic }); micBtn.hidden = false; showMic('off');
}
function showMic(s) { micBtn.className = s; micBtn.setAttribute('aria-pressed', s === 'on'); micBtn.title = { on: 'Mic is on. Tap or press V to turn it off', off: 'Mic is off. Tap or press V to talk to people nearby', asking: 'Allow the microphone to talk', blocked: 'The browser blocks the microphone for this page' }[s]; micBtn.setAttribute('aria-label', micBtn.title); }
micBtn.onclick = () => { voice?.toggle(); micBtn.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && voice && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName)) voice.toggle(); });

// #18 online match. Every round is played; each player counts the rounds their own side won. The host decides when to go on.
let om = null, gameNo = 0; // om = { round, rounds, toWin, played, seed, and per connection id: wins, turns as samurai, from = rounds played before they joined }
const newSeed = () => Math.random().toString(36).slice(2, 7);
const matchOf = id => ({ round: om.round, rounds: om.rounds, toWin: om.toWin, wins: { you: om.wins[id] ?? 0, them: om.played - (om.from[id] ?? 0) - (om.wins[id] ?? 0) }, over: om.played >= om.rounds });
function hostMatch() { const { toWin } = lobby.state.cfg; om = { round: 1, rounds: 2 * toWin - 1, toWin, wins: {}, from: {}, turns: om?.turns ?? {}, kits: om?.kits ?? {}, played: 0 }; hostRound(); }
function hostRound() {
  const { cfg: c, players } = lobby.state, sides = dealSides(T, c.players, players.map(p => p.id), om.turns); om.seed = newSeed(); gameNo++; match = null;
  for (const [id, r] of Object.entries(sides)) if (r === 'samurai') om.turns[id] = (om.turns[id] ?? 0) + 1;
  startRound({ seed: om.seed, players: c.players, bots: c.bots, round: om.round, humans: players.map(({ id, name }) => ({ id, name, role: sides[id], kit: id === 'host' ? settings.kit : om.kits[id] })) });
  world.online = true; chat.show(true); world.match = matchOf('host'); play = new HostPlay(lobby.net, world, gameNo);
  for (const { peer, e } of play.seats.values()) sendStart(peer, e);
}
const sendStart = (peer, e) => lobby.net.send(peer, { t: 'start', g: gameNo, seed: om.seed, size: world.village.players, options, role: e.role, name: e.name, kit: e.loadout?.map(l => l.id), mates: world.entities.filter(o => o.role === e.role).length - 1, match: matchOf(peer) });
// #20 someone came in during a round: they take over a bot. No bot left: they watch the room screen and get a seat next round.
function hostSeat({ id, name }) { om.from[id] ??= om.played; const e = play instanceof HostPlay ? play.join(id, name) : null; if (e) sendStart(id, e); }
function hostEnd() {
  om.played++; for (const e of world.entities) if (e.peer && e.role === world.winner.team) om.wins[e.peer] = (om.wins[e.peer] ?? 0) + 1;
  world.match = matchOf('host'); for (const peer of play.seats.keys()) lobby.net.send(peer, { t: 'end', g: gameNo, team: world.winner.team, why: world.winner.why, match: matchOf(peer) });
}
function hostNext() { if (om.played >= om.rounds) hostMatch(); else { om.round++; hostRound(); } }
function endPlay() { if (!play) return; chat.clear(); chat.show(false); play = null; world = null; match = null; }
function hostMsg(id, m) { if (m.t === 'kit') om.kits[id] = cleanKit(data, m.kit); // what they bring when they are next a ninja
  if (m.t === 'say' && m.g === gameNo) { const l = play.say(id, m.text); if (l) chat.add(l); } }
// Messages a joiner gets from the host.
function joinerMsg(id, m) {
  if (m.t === 'start') {
    const o = m.options ?? {}; if (validateOverrides(o, data).length || applyOverrides(data, o).length) return lobby.leave('The host uses settings this version cannot read.');
    if (!['ninja', 'samurai'].includes(m.role)) return;
    lobby.joined(); play = new JoinPlay(lobby.net, data, { g: m.g, seed: String(m.seed), size: Number.isInteger(m.size) ? m.size : null, role: m.role, name: String(m.name), kit: m.kit }, performance.now() / 1000);
    play.world.mates = m.mates; match = null; startRound({ seed: m.seed }, play.world); chat.show(true); world.match = m.match;
  } else if (!(play instanceof JoinPlay) || m.g !== play.game) return;
  else if (m.t === 'feed') world.feed.push({ t: world.time, text: String(m.text), victim: m.me ? world.player.id : -1 });
  else if (m.t === 'say') chat.add({ name: String(m.name), text: String(m.text), me: !!m.me, dead: !!m.dead });
  else if (m.t === 'end') { world.match = m.match; world.winner = { team: m.team, why: String(m.why) }; }
}
// The host's round must go on when its tab is in the background, where animation frames stop: a worker keeps time (its timers are not slowed).
{ const src = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' })); let clock = null;
  document.addEventListener('visibilitychange', () => { clock?.terminate(); clock = null; if (document.hidden && play instanceof HostPlay) { clock = new Worker(src); clock.onmessage = () => turn(performance.now()); } }); }

function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; }
addEventListener('resize', resize); resize();

// A direction on screen as a direction on the map (unit vector).
function onMap(d) { const cx = innerWidth / 2, cy = innerHeight / 2, a = toWorld(cx, cy), b = toWorld(cx + d.x * 50, cy + d.y * 50), x = b.x - a.x, y = b.y - a.y, m = Math.hypot(x, y) || 1; return { x: x / m, y: y / m }; }
// Which way the player points: the right stick, or the mouse. null = nothing says, so the body faces the way it walks.
let pointed = null;
function pointing(p, i) {
  if (i.look) return onMap(i.look); if (!i.mouse) return pointed = null;
  const w = toWorld(i.mouse.x, i.mouse.y), x = w.x - p.x, y = w.y - p.y, m = Math.hypot(x, y); return m < T.look_dead_tiles ? pointed : pointed = { x: x / m, y: y / m }; // right on top of you: keep the last direction
}
function update(dt) {
  const p = world.player, i = input.poll(), active = p.alive && !world.watch;
  const [mx, my] = iso ? iso.kit.turn(i.x, i.y) : [i.x, i.y]; // up on screen is not up on the map in the isometric view
  const inp = { x: mx, y: my, run: i.run, look: active ? pointing(p, i) : null, interact: input.consumeInteract(), atk: input.consumeAttack(), tap: input.consumeTap(), slots: pressed.splice(0) };
  if (inp.slots.includes('attack')) { inp.atk ??= { aim: null }; inp.slots = inp.slots.filter(s => s !== 'attack'); }
  if (inp.atk?.way) { const w = onMap(inp.atk.way); inp.atk = { aim: { x: p.x + w.x * 5, y: p.y + w.y * 5 } }; } // a swipe strikes the way it went
  const poke = input.consumePoke(); inp.next = cycle || (!active && (!!inp.atk || poke)); cycle = false; // Tab, or a tap or click while dead or watching: next person to watch
  if (play instanceof JoinPlay) play.frame(dt, performance.now() / 1000, inp);
  else {
    world.time += dt; world.debug ??= {}; world.debug.ai = !!settings.debugAI; // #91
    if (active) control(world, p, inp, dt);
    play?.moves(dt); advance(world, dt); play?.tell(dt);
    updateView(world, inp.next); checkWin(world);
  }
  if (!p.alive && !world.watch && !world.deathShown) { world.deathShown = true; input.clearSelection(); showDeathBanner(world); } // #205
}

// From round 2 a ninja brings three items of their choice, picked on the result card. The last pick is kept for next time.
const kitChoice = (title, changed = () => {}) => ({ title, picks: cleanKit(data, settings.kit), onPick: kit => { settings.kit = kit; saveSettings(settings); changed(kit); } });

let last = performance.now();
function frame(now = last) {
  turn(now); requestAnimationFrame(frame);
}
function turn(now) {
  voice?.update(now / 1000);
  let dt = Math.min((now - last) / 1000, 0.1); last = now;
  if (world && !world.online && !world.watch && freshBlow(world, T.hit_stop_s)) dt *= T.hit_stop_rate; // a blow you land or take almost stops time for a blink (offline only: online, everyone shares one clock)
  if (world) {
    // #205: after the round ends the world keeps running for result_delay_s so the last kill plays out, then the result card appears.
    if (world.winner && world.winnerAt === undefined) { world.winnerAt = now; if (play instanceof HostPlay) hostEnd(); }
    if (!world.winner || (now - world.winnerAt < T.result_delay_s * 1000)) { if (!inMenu || world.online) update(dt); }
    else if (!shownResult && play) { shownResult = true; const h = play instanceof HostPlay, tell = kit => { if (!h) lobby.net?.send('host', { t: 'kit', kit }); }, kit = world.match.over ? null : kitChoice('If you are a ninja next, bring', tell); if (kit) tell(kit.picks); // sides are dealt when the host goes on
      showResult(world, cfg, hostNext, h ? () => { endPlay(); lobby.room(); } : () => lobby.leave(), world.match, { host: h }, kit); }
    else if (!shownResult) { shownResult = true;
      if (match && !match.counted) { match.counted = true; world.winner.team === world.player.role ? match.wins.you++ : match.wins.them++; }
      const over = match && matchOver(match), next = !match || over ? null : T.match_flip_sides ? (match.role === 'ninja' ? 'samurai' : 'ninja') : match.role, seed = () => Math.random().toString(36).slice(2, 7), again = () => { shownResult = false;
        if (!match) startRound({ ...cfg, seed: seed() });                                    // single round or watch mode: go again
        else if (over) startMatch({ ...cfg, seed: seed(), role: cfg.role });                  // match over: a new match
        else { match.round++; startRound({ ...cfg, seed: seed(), role: next, round: match.round, kit: cleanKit(data, settings.kit) }); } };
      showResult(world, cfg, again, () => { shownResult = false; match = null; menu(cfg); }, match && { ...match, rounds: matchRounds(match), over, next }, null, next === 'ninja' ? kitChoice('Pick three items') : null); }
    const p = world.player, v = world.view;
    for (const s of input.slots) {
      if (s.id === 'attack') { const cd = cooldownLeft(world, p, 'attack'); input.slotState('attack', cd > 0 ? cd.toFixed(1) : '', cd <= 0 && p.alive, cd / T.attack_cooldown_s); }
      else if (!data.abilities[s.id]) { const l = p.loadout.find(l => l.id === s.id), n = l.charges; input.slotState(s.id, '', n > 0 && p.alive, 0, { n, max: l.max ?? n }); }
      else { const cd = cooldownLeft(world, p, s.id); input.slotState(s.id, cd > 0 ? Math.ceil(cd) : '', cd <= 0 && p.alive, cd / (data.abilities[s.id].cooldown_s || 1)); }
    }
    input.setInteract(p.alive && !world.watch && !p.channel && !world.winner ? availableInteract(p, world.village, T) : null);
    cam.x = v.x; cam.y = v.y; cam.zoom = input.zoom; shakeCam(world, cam);
    (iso?.draw ?? draw)(ctx, canvas, world, cam, input); updateFeed(world); updateHud(world); updateRouteBar(world); updateTeamPanel(world);
  }
}
requestAnimationFrame(frame);

// URL params (?seed=&role=&players=&bots=) start straight away; otherwise show the menu.
const q = new URLSearchParams(location.search);
if (q.has('seed') || q.has('role') || q.has('players')) startMatch({ seed: q.get('seed') ?? 'kageken', role: q.get('role') ?? 'random', players: +(q.get('players') ?? 6), bots: data.bots[q.get('bots')] ? q.get('bots') : 'easy', toWin: q.has('wins') ? +q.get('wins') : q.has('role') ? 1 : undefined });
else if (q.has('room') && lobby.available) lobby.show(q.get('room')); // invite link (#17)
else menu();

window.DDGDMenu?.setup({
  get pausable() { return !world?.online; }, // an online match carries on behind the menu
  playing: () => !!world && !inMenu && document.getElementById('overlay').hidden,
  settings: [{ label: () => 'Game settings', close: true, click: () => {
    inMenu = true; // hold the round while the settings card is up (offline only)
    document.getElementById('gear').click();
    document.getElementById('s-close').addEventListener('click', () => { inMenu = false; });
  } }],
});
