// DOM overlays: start menu, kill feed, result screen. No game logic.
import { drawEntity } from './render.js';
const $ = id => document.getElementById(id);

// #164 unit explainer cards: each unit row with an `explainer`, drawn by the in-game renderer (same shape, colour, sword).
let unitData = null;
export const setUnitData = d => { unitData = d; };
export function unitCards(data = unitData) {
  if (!data) return '';
  const rows = Object.values(data.units).filter(u => u.explainer);
  return `<div class="units">${rows.map(u => `<figure><canvas data-unit="${u.id}" width="96" height="96"></canvas><figcaption><b>${u.label ?? u.id}</b>${u.explainer}</figcaption></figure>`).join('')}</div>`;
}
export function drawUnitCards(root, data = unitData) {
  if (!data) return;
  for (const c of root.querySelectorAll('canvas[data-unit]')) {
    const u = data.units[c.dataset.unit], ctx = c.getContext('2d'), T = data.tunables, s = c.width / 2.7;
    const e = { unit: u, role: u.id, x: 0, y: 0.3, dir: { x: 0.6, y: 0.8 }, look: 2, alive: true, hp: u.hp, maxHp: u.hp, armedAt: -99, swipeAt: -99, blockedAt: -99, hitAt: -99, cd: {} };
    ctx.clearRect(0, 0, c.width, c.height); ctx.save(); ctx.translate(c.width / 2, c.height / 2); ctx.scale(s, s);
    drawEntity(ctx, { T, time: 0, data }, e); ctx.restore();
  }
}

export function showMenu(T, onStart, defaults = {}) {
  const o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Kageken</h1><p>Hide in the crowd, or tell who is who.</p>
    <label>Role <select id="m-role"><option value="random">Random</option><option value="ninja">Ninja</option><option value="samurai">Samurai</option></select></label>
    <label>Players <select id="m-players">${[4, 5, 6, 7, 8].map(n => `<option ${n === (defaults.players ?? 6) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Seed <input id="m-seed" value="${defaults.seed ?? Math.random().toString(36).slice(2, 7)}" maxlength="16"></label>
    ${unitCards()}
    <button id="m-go">Play</button><a class="cardquit" href="/">Quit</a><small class="lines"><span>Bots fill empty slots.</span><span>${controlsHint()}</span></small></div>`;
  drawUnitCards(o);
  $('m-role').value = defaults.role ?? 'random';
  $('m-go').onclick = () => { o.hidden = true; onStart({ role: $('m-role').value, players: +$('m-players').value, seed: $('m-seed').value || 'kageken' }); };
}

export function showResult(world, cfg, onAgain, onMenu) {
  const w = world.winner, mine = world.player.role === 'ninja' ? 'ninja' : 'samurai', o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>${w.team === mine ? 'Victory' : 'Defeat'}</h1><p class="lines"><b>${w.team === 'ninja' ? 'Ninja' : 'Samurai'} win.</b><span>${w.why}.</span></p>
    <p class="mini">${world.feed.slice(-5).map(f => f.text).join('<br>')}</p>
    <button id="r-again">Play again</button><button id="r-menu" class="alt">Menu</button><a class="cardquit" href="/">Quit</a></div>`;
  $('r-again').onclick = () => { o.hidden = true; onAgain(); };
  $('r-menu').onclick = onMenu;
}

// #212: show only the controls for the device in use (coarse pointer = touch). Rows are [keys, what, device] with device 'k' (keyboard) or 't' (touch).
export const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const CONTROLS = [['W A S D / arrows', 'Move (walk)', 'k'], ['Shift', 'Run', 'k'], ['Space, F or click', 'Attack', 'k'], ['1 – 9', 'Select ability or item, then click the target', 'k'],
  ['E', 'Interact: climb a ladder, drop from a roof', 'k'], ['Tab', 'Spectate: next player', 'k'], ['Esc', 'Cancel selection', 'k'],
  ['Drag', 'Move (short walks, long runs)', 't'], ['Double-tap', 'Attack', 't'], ['Icon, then tap', 'Use ability or item on a target', 't'], ['Climb / Drop button', 'Interact (shown when available)', 't']];
export const HOTKEYS = (touch = isTouch()) => CONTROLS.filter(r => r[2] === (touch ? 't' : 'k'));
const controlsHint = () => isTouch() ? 'Touch: drag to move, double-tap to attack, tap a bottom-bar icon then a target.' : 'Desktop: WASD, Shift run, Space, F or click attack, 1-9 slots.';

export function showSettings(settings, onChange) {
  const o = $('overlay'); o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Settings</h1>
    <label>SFX volume <input id="s-sfx" type="range" min="0" max="1" step="0.05" value="${settings.sfx}"></label>
    <label>Music volume <input id="s-music" type="range" min="0" max="1" step="0.05" value="${settings.music}"></label>
    <table class="keys">${HOTKEYS().map(([k, d]) => `<tr><td><b>${k}</b></td><td>${d}</td></tr>`).join('')}</table>
    <button id="s-close">Close</button></div>`;
  $('s-sfx').oninput = e => onChange({ sfx: +e.target.value });
  $('s-music').oninput = e => onChange({ music: +e.target.value });
  $('s-close').onclick = () => { o.hidden = true; };
}

export function updateHud(world) {
  const v = world.view, el = $('hp');
  const frac = Math.max(0, v.hp / v.maxHp);
  el.firstElementChild.style.width = (frac * 100) + '%';
  el.lastElementChild.textContent = `${v.name === 'You' ? '' : v.name + ' · '}HP ${Math.ceil(v.hp)}/${v.maxHp}` + (v.role === 'samurai' ? ` · strikes ${v.strikes}/${world.T.samurai_strike_limit}` : '')
    + (v.role === 'ninja' && v.markedUntil > world.time ? ` · MARKED ${Math.ceil(v.markedUntil - world.time)}s` : ''); // #59
}

// Route progress bar (#109): how far the target is from A to B, shown to both teams.
export const routeProgress = world => { const t = world.target; return t ? Math.max(0, Math.min(1, t.routeS / (t.route.total || 1))) : 0; };
export function updateRouteBar(world) {
  const w = (routeProgress(world) * 100).toFixed(1) + '%', el = $('route').querySelector('i');
  if (el.style.width !== w) el.style.width = w;
}

// #98 team banner at round start (team_banner_s), and a small team panel: names and alive / dead only, never positions.
export function showTeamBanner(world) {
  const el = $('banner'), r = world.player.role, n = world.entities.filter(e => e.role === r).length - 1;
  el.innerHTML = `<span class="kick">You are</span><span class="big">${r === 'ninja' ? 'Ninja' : 'Samurai'}</span>
    <span class="line">${r === 'ninja' ? 'Kill the target.' : 'Escort the target to B.'}</span><span class="line">${r === 'ninja' ? 'Blend in.' : 'Spot the ninja.'}</span>
    <span class="chip">${n} teammate${n === 1 ? '' : 's'}</span>`;
  el.classList.remove('gone'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('gone'), world.T.team_banner_s * 1000);
}
// #205 death moment: a banner says who killed you and how to keep watching (Tab = next player). Shown once per death.
export function showDeathBanner(world) {
  const p = world.player, last = world.feed.filter(f => f.victim === p.id).pop(), el = $('banner'), touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  el.innerHTML = `<span class="kick">${last ? last.text : 'Defeated'}</span><span class="big">You died</span>
    <span class="line">Now spectating</span><span class="chip">${touch ? 'Double-tap: next player' : 'Tab: next player'}</span>`;
  el.classList.remove('gone'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('gone'), world.T.death_banner_s * 1000);
}
export const teamRows = world => world.entities.filter(e => e.role === world.player.role).map(e => ({ name: e.name, alive: e.alive }));
export function updateTeamPanel(world) {
  const el = $('team'), html = `<b>${world.player.role === 'ninja' ? 'Ninja' : 'Samurai'}</b><br>` + teamRows(world).map(r => `<span class="${r.alive ? '' : 'dead'}">${r.name}</span>`).join('<br>');
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}

export function updateFeed(world) {
  const T = world.T, el = $('feed'), rows = world.feed.filter(f => world.time - f.t < T.feed_show_s).slice(-T.feed_max);
  const html = rows.map(f => `<div>${f.text}</div>`).join('');
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}

// #166 slot tooltip lines from the data row: name, what it does, how to use it, then cooldown / charges / duration.
export function tipLines(row, T, { charges = null, attack = false } = {}) {
  const out = [row.name, row.desc, row.use];
  if (attack || 'cooldown_s' in row) out.push(row.cooldown_s ? `Cooldown ${row.cooldown_s} s` : 'No cooldown');
  if (charges != null) out.push(`Charges ×${charges}`);
  if (typeof row.duration === 'number') out.push(`Lasts ${row.duration} s`);
  if (typeof row.channel_s === 'number') out.push(`Takes ${row.channel_s} s`);
  return out.filter(Boolean);
}
