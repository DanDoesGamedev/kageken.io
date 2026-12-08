// DOM overlays: start menu, kill feed, result screen. No game logic.
const $ = id => document.getElementById(id);

export function showMenu(T, onStart, defaults = {}) {
  const o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>Kageken</h1><p>Hide in the crowd, or tell who is who.</p>
    <label>Role <select id="m-role"><option value="random">Random</option><option value="ninja">Ninja</option><option value="samurai">Samurai</option></select></label>
    <label>Players <select id="m-players">${[4, 5, 6, 7, 8].map(n => `<option ${n === (defaults.players ?? 6) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Seed <input id="m-seed" value="${defaults.seed ?? Math.random().toString(36).slice(2, 7)}" maxlength="16"></label>
    <button id="m-go">Play</button><small>Bots fill empty slots. Desktop: WASD, Shift run, F or click attack, 1-5 slots. Touch: drag, double-tap, bottom bar.</small></div>`;
  $('m-role').value = defaults.role ?? 'random';
  $('m-go').onclick = () => { o.hidden = true; onStart({ role: $('m-role').value, players: +$('m-players').value, seed: $('m-seed').value || 'kageken' }); };
}

export function showResult(world, cfg, onAgain, onMenu) {
  const w = world.winner, mine = world.player.role === 'ninja' ? 'ninja' : 'samurai', o = $('overlay');
  o.hidden = false;
  o.innerHTML = `<div class="card"><h1>${w.team === mine ? 'Victory' : 'Defeat'}</h1><p><b>${w.team === 'ninja' ? 'Ninja' : 'Samurai'} win.</b> ${w.why}.</p>
    <p class="mini">${world.feed.slice(-5).map(f => f.text).join('<br>')}</p>
    <button id="r-again">Play again</button><button id="r-menu" class="alt">Menu</button></div>`;
  $('r-again').onclick = () => { o.hidden = true; onAgain(); };
  $('r-menu').onclick = onMenu;
}

export function updateFeed(world) {
  const T = world.T, el = $('feed'), rows = world.feed.filter(f => world.time - f.t < T.feed_show_s).slice(-T.feed_max);
  const html = rows.map(f => `<div>${f.text}</div>`).join('');
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}
