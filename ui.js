// DOM overlays: start menu, kill feed, result screen. No game logic.
const $ = id => document.getElementById(id);

export function showMenu(T, onStart, defaults = {}) {
  const o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Kageken</h1><p>Hide in the crowd, or tell who is who.</p>
    <label>Role <select id="m-role"><option value="random">Random</option><option value="ninja">Ninja</option><option value="samurai">Samurai</option></select></label>
    <label>Players <select id="m-players">${[4, 5, 6, 7, 8].map(n => `<option ${n === (defaults.players ?? 6) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Seed <input id="m-seed" value="${defaults.seed ?? Math.random().toString(36).slice(2, 7)}" maxlength="16"></label>
    <button id="m-go">Play</button><a class="cardquit" href="/">Quit</a><small>Bots fill empty slots. Desktop: WASD, Shift run, Space, F or click attack, 1-5 slots. Touch: drag, double-tap, bottom bar.</small></div>`;
  $('m-role').value = defaults.role ?? 'random';
  $('m-go').onclick = () => { o.hidden = true; onStart({ role: $('m-role').value, players: +$('m-players').value, seed: $('m-seed').value || 'kageken' }); };
}

export function showResult(world, cfg, onAgain, onMenu) {
  const w = world.winner, mine = world.player.role === 'ninja' ? 'ninja' : 'samurai', o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>${w.team === mine ? 'Victory' : 'Defeat'}</h1><p><b>${w.team === 'ninja' ? 'Ninja' : 'Samurai'} win.</b> ${w.why}.</p>
    <p class="mini">${world.feed.slice(-5).map(f => f.text).join('<br>')}</p>
    <button id="r-again">Play again</button><button id="r-menu" class="alt">Menu</button><a class="cardquit" href="/">Quit</a></div>`;
  $('r-again').onclick = () => { o.hidden = true; onAgain(); };
  $('r-menu').onclick = onMenu;
}

export const HOTKEYS = [['W A S D / arrows', 'Move (walk)'], ['Shift', 'Run'], ['Space, F or click', 'Attack'], ['1 – 9', 'Select ability or item, then click the target'],
  ['E', 'Interact: climb a ladder, drop from a roof'], ['Tab', 'Spectate: next player'], ['Esc', 'Cancel selection'],
  ['Touch: drag', 'Move (short walks, long runs)'], ['Touch: double-tap', 'Attack'], ['Touch: icon, then tap', 'Use ability or item on a target'], ['Touch: Climb / Drop button', 'Interact (shown when available)']];

export function showSettings(settings, onChange) {
  const o = $('overlay'); o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Settings</h1>
    <label>SFX volume <input id="s-sfx" type="range" min="0" max="1" step="0.05" value="${settings.sfx}"></label>
    <label>Music volume <input id="s-music" type="range" min="0" max="1" step="0.05" value="${settings.music}"></label>
    <table class="keys">${HOTKEYS.map(([k, d]) => `<tr><td><b>${k}</b></td><td>${d}</td></tr>`).join('')}</table>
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
  el.innerHTML = `You are ${r === 'ninja' ? 'a Ninja' : 'a Samurai'}<small>${r === 'ninja' ? 'Kill the target. Blend in.' : 'Escort the target to B.'} ${n} teammate${n === 1 ? '' : 's'}</small>`;
  el.classList.remove('gone'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('gone'), world.T.team_banner_s * 1000);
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
