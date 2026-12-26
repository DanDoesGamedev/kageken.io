// DOM overlays: start menu, kill feed, result screen. No game logic.
import { drawEntity } from './render.js';
const $ = id => document.getElementById(id);
export const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// How to play: a picture and a line or two for each unit row with an `explainer`, on the title and loading screens. `sheets` = the isometric view's sprite sheets; without them the flat view's shapes are drawn.
let unitData = null, sheets = null; const PORTRAIT = { ninja: 'villager', samurai: 'samurai', target: 'target' }, images = {};
export const setUnitData = (d, s = null) => { unitData = d; sheets = s; };
export function unitCards() {
  return `<div class="units">${Object.values(unitData.units).filter(u => u.explainer).map(u => `<figure><canvas data-unit="${u.id}" width="112" height="112"></canvas><figcaption><b>${u.label ?? u.id}</b>${u.explainer}</figcaption></figure>`).join('')}</div>`;
}
export function drawUnitCards(root) {
  for (const c of root.querySelectorAll('canvas[data-unit]')) {
    const u = unitData.units[c.dataset.unit], ctx = c.getContext('2d'), T = unitData.tunables, s = c.width / 2.7, sheet = sheets?.[PORTRAIT[u.id]];
    if (sheet) { // the middle of the first standing frame, facing the reader
      const k = sheet.px * 0.62, at = 14, x = (at % sheet.cols + 0.5) * sheet.px - k / 2, y = (Math.floor(at / sheet.cols) + 0.5) * sheet.px - k / 2;
      (images[sheet.file] ??= fetch('assets/iso/' + sheet.file).then(r => r.blob()).then(b => createImageBitmap(b))).then(im => { ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(im, x, y, k, k, 0, 0, c.width, c.height); }).catch(() => {});
      continue;
    }
    const e = { unit: u, role: u.id, x: 0, y: 0.3, dir: { x: 0.6, y: 0.8 }, look: 2, alive: true, hp: u.hp, maxHp: u.hp, armedAt: -99, swipeAt: -99, blockedAt: -99, hitAt: -99, cd: {} };
    ctx.clearRect(0, 0, c.width, c.height); ctx.save(); ctx.translate(c.width / 2, c.height / 2); ctx.scale(s, s);
    drawEntity(ctx, { T, time: 0, data: unitData }, e); ctx.restore();
  }
}
// The basic controls for the device in use, for the title screen. Everything else is in Settings and on the buttons themselves.
const basics = () => (isTouch() ? [['Left thumb', 'walk. Past the ring: run'], ['Right thumb', 'look and aim'], ['Swipe right side', 'strike that way'], ['Buttons', 'one tap. Hold to read about it'], ['Pinch', 'zoom']]
  : [['W A S D', 'walk. With Shift: run'], ['Mouse', 'look and aim. Click: strike'], ['1 \u2013 4', 'other buttons. Hover to read'], ['Wheel', 'zoom']]).map(([k, d]) => `<tr><td><b>${k}</b></td><td>${d}</td></tr>`).join('');

// The item picker on the result card. choice = { title, picks, onPick }. `ready(n)` hears how many are still to pick; onPick gets every complete pick.
function kitPicker(root, choice, ready) {
  const T = unitData.tunables, rows = unitData.units.ninja.loadout.map(l => ({ ...unitData.consumables[l.id], n: l.charges ?? unitData.consumables[l.id].charges ?? 1 })).filter(r => r.enabled !== false), size = Math.min(T.kit_size, rows.length); let picks = [...choice.picks];
  root.innerHTML = `<b>${choice.title}</b><div class="grid">${rows.map(r => `<button type="button" data-id="${r.id}">${r.name}${r.n > 1 ? ` <small>\u00d7${r.n}</small>` : ''}</button>`).join('')}</div><p class="mini" role="status"></p>`;
  const show = () => { for (const b of root.querySelectorAll('button')) { const on = picks.includes(b.dataset.id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } ready(size - picks.length); };
  root.querySelector('p').textContent = 'Tap an item to add or remove it.'; show();
  root.querySelector('.grid').onclick = e => { const id = e.target.closest('button')?.dataset.id; if (!id) return;
    picks = picks.includes(id) ? picks.filter(p => p !== id) : [...picks, id].slice(-size); // a fourth takes the place of the oldest
    root.querySelector('p').textContent = `${unitData.consumables[id].name}: ${unitData.consumables[id].desc}`; show(); if (picks.length === size) choice.onPick(picks); };
}

// `online` = opens the lobby (null hides the button: no signalling address set, #17).
export function showMenu(T, onStart, defaults = {}, adv = null, online = null) {
  const o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Kageken</h1><p>Hide in the crowd, or tell who is who.</p>
    <div class="cols"><div>${unitCards()}<table class="keys">${basics()}</table><p class="mini turn">Turn your phone sideways to see more.</p></div><div>
    <button id="m-go">Play</button>
    <label>Role <select id="m-role"><option value="random">Random</option><option value="ninja">Ninja</option><option value="samurai">Samurai</option><option value="watch">Watch (bots only)</option></select></label>
    <label>Match <select id="m-wins">${[1, 2, 3].map(n => `<option value="${n}" ${n === (defaults.toWin ?? T.rounds_to_win) ? 'selected' : ''}>Best of ${2 * n - 1}</option>`).join('')}</select></label>
    <label>Players <select id="m-players">${[2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === (defaults.players ?? 6) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Bots <select id="m-bots">${Object.values(unitData.bots).map(b => `<option value="${b.id}" title="${b.desc}" ${b.id === (defaults.bots ?? 'easy') ? 'selected' : ''}>${b.label}</option>`).join('')}</select></label>
    <label>Seed <input id="m-seed" value="${defaults.seed ?? Math.random().toString(36).slice(2, 7)}" maxlength="16"></label>
    ${online ? '<button id="m-online" class="alt">Play online</button>' : ''}${adv ? `<button id="m-adv" class="alt">Advanced options${adv.active() ? ' (custom)' : ''}</button>` : ''}<a class="cardquit" href="/">Quit game</a></div></div></div>`;
  drawUnitCards(o);
  $('m-role').value = defaults.role ?? 'random';
  const picked = () => ({ role: $('m-role').value, players: +$('m-players').value, seed: $('m-seed').value, toWin: +$('m-wins').value, bots: $('m-bots').value });
  if (adv) $('m-adv').onclick = () => { const keep = { ...defaults, ...picked() }; showAdvanced(adv, () => showMenu(T, onStart, keep, adv, online)); };
  if (online) $('m-online').onclick = online;
  $('m-go').onclick = () => { o.hidden = true; const p = picked(); onStart({ ...p, seed: p.seed || 'kageken' }); };
}

// match = { round, rounds, wins: {you, them}, over, next: your next side offline } or null (single round / watch mode, #96, #119).
// online = { host } in an online match (#18): only the host moves everyone on. kit = the item choice for the next round (kitPicker), or null.
export function showResult(world, cfg, onAgain, onMenu, match = null, online = null, kit = null) {
  const w = world.winner, mine = world.player.role === 'ninja' ? 'ninja' : 'samurai', o = $('overlay'), won = w.team === mine;
  o.hidden = false;
  const title = world.watch ? `${w.team === 'ninja' ? 'Ninja' : 'Samurai'} win` : match?.over ? (match.wins.you > match.wins.them ? 'Match won' : match.wins.you < match.wins.them ? 'Match lost' : 'Match drawn') : won ? 'Victory' : 'Defeat';
  const score = match ? `<span>Round ${match.round} of ${match.rounds} · You ${match.wins.you} – ${match.wins.them} Them</span>` : '';
  o.innerHTML = `<div class="card"><h1>${title}</h1><p class="lines"><b>${w.team === 'ninja' ? 'Ninja' : 'Samurai'} win.</b><span>${w.why}.</span>${score}</p>
    ${kit ? '<div class="kit"></div>' : ''}<p class="mini">${world.feed.slice(kit ? -2 : -5).map(f => esc(f.text)).join('<br>')}</p>
    ${online && !online.host ? '<p class="mini">Waiting for the host…</p>' : `<button id="r-again">${match ? (match.over ? 'New match' : online ? 'Next round' : `Next round: ${match.next}`) : world.watch ? 'Watch again' : 'Play again'}</button>`}<button id="r-menu" class="alt">${!online ? 'Menu' : online.host ? 'Back to room' : 'Leave room'}</button><a class="cardquit" href="/">Quit game</a></div>`;
  if (kit) { const b = $('r-again'), text = b?.textContent; kitPicker(o.querySelector('.kit'), kit, n => { if (b) { b.disabled = n > 0; b.textContent = n > 0 ? `Pick ${n} more` : text; } }); }
  if ($('r-again')) $('r-again').onclick = () => { o.hidden = true; onAgain(); };
  $('r-menu').onclick = onMenu;
}

// #212: show only the controls for the device in use (coarse pointer = touch). Rows are [keys, what, device] with device 'k' (keyboard) or 't' (touch).
export const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const CONTROLS = [['W A S D / arrows', 'Move (walk)', 'k'], ['Shift', 'Run. Samurai pick up speed in a straight line and skid on a sharp turn; a ninja has a short burst', 'k'], ['Mouse wheel, PgUp / PgDn', 'Zoom', 'k'], ['Mouse', 'Look and aim. A ninja\'s body keeps facing the way it walks', 'k'], ['Click, Space or F', 'Attack: the sword goes back, then swings', 'k'], ['1 – 9', 'Use that button. Direct target: then click where', 'k'],
  ['E', 'Interact (context action): climb a ladder, jump down from a roof (landing is noisy)', 'k'], ['Tab', 'Spectate: next player', 'k'], ['Enter', 'Online: type a message to people in earshot', 'k'], ['V or mic button', 'Online: mic on or off', 'k'], ['Mic button', 'Online: mic on or off. People nearby hear you', 't'], ['Esc', 'Cancel selection', 'k'],
  ['Left half', 'Move. Past the ring: run', 't'], ['Right half', 'Look and aim', 't'], ['Pinch', 'Zoom', 't'], ['Quick swipe, right half', 'Attack that way', 't'], ['Buttons', 'One tap each. Direct target: then tap where', 't'], ['Hold a button', 'Read what it does', 't'], ['Climb / Jump down button', 'Interact (shown when available)', 't']];
export const HOTKEYS = (touch = isTouch()) => CONTROLS.filter(r => r[2] === (touch ? 't' : 'k'));

export function showSettings(settings, onChange) {
  const o = $('overlay'); o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Settings</h1>
    <label>SFX volume <input id="s-sfx" type="range" min="0" max="1" step="0.05" value="${settings.sfx}"></label>
    <label>Music volume <input id="s-music" type="range" min="0" max="1" step="0.05" value="${settings.music}"></label>
    <label>Debug: show AI samurai state (! / ?) <input id="s-dbgai" type="checkbox" ${settings.debugAI ? 'checked' : ''}></label>
    <label>Debug: commands panel (key \`) <input id="s-dbg" type="checkbox" ${settings.debug ? 'checked' : ''}></label>
    <table class="keys">${HOTKEYS().map(([k, d]) => `<tr><td><b>${k}</b></td><td>${d}</td></tr>`).join('')}</table>
    <button id="s-close">Close</button></div>`;
  $('s-sfx').oninput = e => onChange({ sfx: +e.target.value });
  $('s-music').oninput = e => onChange({ music: +e.target.value });
  $('s-dbgai').onchange = e => onChange({ debugAI: e.target.checked });
  $('s-dbg').onchange = e => onChange({ debug: e.target.checked });
  $('s-close').onclick = () => { o.hidden = true; };
}

export function updateHud(world) {
  const v = world.view, el = $('hp');
  const frac = Math.max(0, v.hp / v.maxHp);
  el.firstElementChild.style.width = (frac * 100) + '%';
  el.lastElementChild.textContent = `${v === world.player ? '' : v.name + ' · '}HP ${Math.ceil(v.hp)}/${v.maxHp}` + (v.role === 'samurai' ? ` · strikes ${v.strikes}/${world.T.samurai_strike_limit}` : '')
    + (v.role === 'ninja' && v.markedUntil > world.time ? ` · MARKED ${Math.ceil(v.markedUntil - world.time)}s` : v.role === 'ninja' && v.knownUntil > world.time ? ` · KNOWN ${Math.ceil(v.knownUntil - world.time)}s` : ''); // #59
}

// Route progress bar (#109): how far the target is from A to B, shown to both teams.
export const routeProgress = world => { const t = world.target; return t ? Math.max(0, Math.min(1, t.routeS / (t.route.total || 1))) : 0; };
export function updateRouteBar(world) {
  const w = (routeProgress(world) * 100).toFixed(1) + '%', el = $('route').querySelector('i');
  if (el.style.width !== w) el.style.width = w;
}

// #98 team banner at round start (team_banner_s), and a small team panel: names and alive / dead only, never positions.
export function showTeamBanner(world) {
  const el = $('banner'), r = world.player.role, n = world.mates ?? world.entities.filter(e => e.role === r).length - 1; // a joiner is told how many (#18)
  if (world.watch) { el.innerHTML = '<span class="kick">Bots only</span><span class="big">Watching</span><span class="line">Tab or tap: next unit</span>'; el.classList.remove('gone'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('gone'), world.T.team_banner_s * 1000); return; }
  el.innerHTML = `<span class="kick">You are</span><span class="big">${r === 'ninja' ? 'Ninja' : 'Samurai'}</span>
    <span class="line">${r === 'ninja' ? 'Kill the target.' : 'Escort the target to B.'}</span><span class="line">${r === 'ninja' ? 'Blend in.' : 'Spot the ninja.'}</span>
    <span class="chip">${n} teammate${n === 1 ? '' : 's'}</span><span class="line turn">Turn your phone sideways to see more</span>`;
  el.classList.remove('gone'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('gone'), world.T.team_banner_s * 1000);
}
// #205 death moment: a banner says who killed you and how to keep watching (Tab = next player). Shown once per death.
export function showDeathBanner(world) {
  const p = world.player, last = world.feed.filter(f => f.victim === p.id).pop(), el = $('banner'), touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  el.innerHTML = `<span class="kick">${last ? esc(last.text) : 'Defeated'}</span><span class="big">You died</span>
    <span class="line">Now spectating</span><span class="chip">${touch ? 'Tap: next player' : 'Tab: next player'}</span>`;
  el.classList.remove('gone'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('gone'), world.T.death_banner_s * 1000);
}
export const teamRows = world => world.roster ?? world.entities.filter(e => e.role === world.player.role).map(e => ({ name: e.name, alive: e.alive }));
export function updateTeamPanel(world) {
  const m = world.match, el = $('team'), html = (m ? `<b>Round ${m.round}/${2 * m.toWin - 1} · ${m.wins.you}–${m.wins.them}</b><br>` : '') + (world.watch ? '<b>Watching</b>' : `<b>${world.player.role === 'ninja' ? 'Ninja' : 'Samurai'}</b><br>` + teamRows(world).map(r => `<span class="${r.alive ? '' : 'dead'}">${esc(r.name)}</span>`).join('<br>'));
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}

export function updateFeed(world) {
  const T = world.T, el = $('feed'), rows = world.feed.filter(f => world.time - f.t < T.feed_show_s).slice(-T.feed_max);
  const html = rows.map(f => `<div>${esc(f.text)}</div>`).join('');
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}

// #22 text chat: a log of the last lines and, with a keyboard, an input opened by Enter. `canTalk()` = in an online round.
export function createChat(T, canTalk, send) {
  const log = $('chatlog'), box = $('chatin'); box.maxLength = T.chat_max_len;
  const close = () => { box.value = ''; box.hidden = true; box.blur(); };
  addEventListener('keydown', e => { if (e.key !== 'Enter' || e.repeat || !box.hidden || !$('overlay').hidden || !canTalk() || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(e.target?.tagName)) return; e.preventDefault(); box.hidden = false; box.focus(); });
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { const text = box.value.trim(); close(); if (text) send(text); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); } }); // the game and the pause menu never see these keys
  box.addEventListener('blur', () => { box.hidden = true; });
  return {
    add({ name, text, me, dead }) { const row = document.createElement('div'), who = document.createElement('b'); who.textContent = (dead ? '† ' : '') + (me ? 'You' : name); row.append(who, ' ' + text); if (dead) row.className = 'dead'; log.append(row); while (log.children.length > 6) log.firstChild.remove(); setTimeout(() => row.remove(), T.chat_show_s * 1000); },
    clear() { log.replaceChildren(); close(); },
    show(on) { $('chat').hidden = !on; },
  };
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

// #118 debug commands panel: one button per row of data/debug.json. `run(id)` returns a message or null. Never built in online play (caller checks).
export function toggleDebugPanel(rows, run, show = null) {
  const el = $('debug'); el.hidden = show === null ? !el.hidden : !show; if (el.hidden) return;
  el.innerHTML = `<b>Debug</b>${rows.map(r => `<button data-id="${r.id}">${r.label}</button>`).join('')}<span id="dbgmsg"></span>`;
  el.onclick = e => { const id = e.target.dataset?.id; if (!id) return; const m = run(id); $('dbgmsg').textContent = m ?? 'Not available'; };
}

// #173 advanced options: edit tunables and ability / item rows as JSON, export or import a file, reset. `adv` = { get(): text, set(text): errors[], reset(): void, active(): bool }.
export function showAdvanced(adv, onBack) {
  const o = $('overlay'); o.hidden = false;
  o.innerHTML = `<div class="card adv"><h1>Advanced</h1>
    <small>JSON with <code>tunables</code>, <code>abilities</code> and <code>consumables</code>. Only existing keys, same type. Example: <code>{"tunables":{"samurai_walk_speed":3.5},"abilities":{"yell":{"cooldown_s":60}}}</code></small>
    <textarea id="a-text" spellcheck="false" rows="9"></textarea><p id="a-msg" class="mini"></p>
    <button id="a-apply">Apply</button><button id="a-export" class="alt">Export JSON</button><button id="a-import" class="alt">Import JSON</button><button id="a-reset" class="alt">Reset to defaults</button><button id="a-back" class="alt">Back</button>
    <input id="a-file" type="file" accept="application/json,.json" hidden></div>`;
  const text = $('a-text'), msg = $('a-msg'), say = (m, bad = false) => { msg.textContent = m; msg.style.color = bad ? '#b3262b' : ''; };
  text.value = adv.get();
  const apply = src => { const errs = adv.set(src); if (errs.length) { say(errs.slice(0, 6).join('\n') + (errs.length > 6 ? `\n+${errs.length - 6} more` : ''), true); return false; } text.value = adv.get(); say('Applied.'); return true; };
  $('a-apply').onclick = () => apply(text.value);
  $('a-export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text.value || '{}'], { type: 'application/json' })); a.download = 'kageken-options.json'; a.click(); URL.revokeObjectURL(a.href); };
  $('a-import').onclick = () => $('a-file').click();
  $('a-file').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 200000) { say('File too large', true); return; } const src = await f.text(); text.value = src; apply(src); };
  $('a-reset').onclick = () => { adv.reset(); text.value = adv.get(); say('Back to defaults.'); };
  $('a-back').onclick = onBack;
}
