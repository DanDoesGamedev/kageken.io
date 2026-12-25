// Online lobby (#17): create a room, share the code or link, join. The host owns the lobby state and sends it to everyone. DOM + messages, no game logic.
import { connect, makeCode, cleanCode, cleanName, CODE_LEN } from './net.js';
import { esc } from './ui.js';
const $ = id => document.getElementById(id), NAME_KEY = 'kageken.name';
const loadName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } }, saveName = n => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private mode */ } };

// Signalling address: `signal_url` in tunables. `?signal=` replaces it for local testing, on localhost only.
export function signalUrl(T, loc = location) {
  const q = new URLSearchParams(loc.search).get('signal');
  return q && /^(localhost|127\.0\.0\.1)$/.test(loc.hostname) && /^wss?:\/\//.test(q) ? q : T.signal_url;
}

// deps: { T, data, version, onBack, game }. One lobby at a time. `game` (game.js) takes over once the host starts: { opened(host), linked(id, transceiver), start(), joined(player), msg(id, m), fast(id, m), drop(id), left() }.
export function createLobby({ T, data, version, onBack, game }) {
  let net = null, me = null, state = null; // state = { phase: 'room' | 'play', players: [{ id, name }], cfg: { players, bots, toWin } }
  const url = signalUrl(T), card = html => { const o = $('overlay'); o.hidden = false; o.innerHTML = `<div class="card">${html}</div>`; };
  const link = () => { const u = new URL(location.href); const s = u.searchParams.get('signal'); u.search = ''; u.hash = ''; u.searchParams.set('room', net.code); if (s) u.searchParams.set('signal', s); return u.href; };

  function leave(why = '', code = '') { net?.close(); net = null; state = null; playing = false; game.left(); entry(code, why); }

  function entry(code = '', msg = '') {
    card(`<h1>Play online</h1><p>One player hosts. The others join with the room code. Bots fill empty seats.</p>
      <label>Your name <input id="o-name" maxlength="12" autocomplete="off" value="${esc(loadName())}" placeholder="Player"></label>
      <button id="o-host" class="${code ? 'alt' : ''}">Create a room</button>
      <label>Room code <input id="o-code" maxlength="${CODE_LEN}" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(code)}" placeholder="ABCDE"></label>
      <button id="o-join" class="${code ? '' : 'alt'}">Join</button><p id="o-msg" class="mini warn" role="status">${esc(msg)}</p><button id="o-back" class="alt">Back</button>`);
    const name = () => { const n = cleanName($('o-name').value); saveName(n); return n; };
    $('o-code').oninput = e => { e.target.value = cleanCode(e.target.value); };
    $('o-code').onkeydown = e => { if (e.key === 'Enter') $('o-join').click(); };
    $('o-host').onclick = () => start(true, makeCode(), name());
    $('o-join').onclick = () => { const c = cleanCode($('o-code').value); if (c.length < CODE_LEN) { $('o-msg').textContent = `A room code has ${CODE_LEN} letters.`; return; } start(false, c, name()); };
    $('o-back').onclick = () => onBack();
  }

  function start(host, code, name) {
    card(`<h1>${host ? 'Opening a room' : 'Joining ' + esc(code)}</h1><p class="mini">One moment…</p><button id="o-stop" class="alt">Cancel</button>`);
    $('o-stop').onclick = () => leave();
    net = connect({ url, code, host, timeoutS: T.net_join_timeout_s, lostS: T.net_lost_s, on: {
      open: id => { me = id; game.opened(host); if (host) { state = { phase: 'room', players: [{ id, name }], cfg: { players: 6, bots: 'normal', toWin: T.rounds_to_win } }; render(); } },
      peer: id => { if (!host) { net.send(id, { t: 'hello', name, version }); game.linked(id, net.peers.get(id).tx); } },
      drop: (id, up, lost) => { if (!host) return lost ? leave('Lost the connection to the host. If the room is still open, join again.', code) : leave('The host left the room.'); if (state?.players.some(p => p.id === id)) { state.players = state.players.filter(p => p.id !== id); game.drop(id); share(); } },
      msg: (id, m) => (host ? hostHears : joinerHears)(id, m),
      fast: (id, m) => game.fast(id, m),
      fail: why => leave(why),
    } });
  }

  function hostHears(id, m) {
    if (state.players.some(p => p.id === id)) return game.msg(id, m);
    if (m.t !== 'hello') return;
    if (m.version !== version) return refuse(id, 'The host runs a different version of the game. Both of you: refresh the page.');
    if (state.players.length >= T.lobby_cap) return refuse(id, 'The room is full.');
    const p = { id, name: freeName(cleanName(m.name)) }; state.players.push(p); fit(); game.linked(id, net.peers.get(id)?.tx); share(); if (state.phase === 'play') game.joined(p);
  }
  const refuse = (id, why) => net.send(id, { t: 'refused', why }); // the joiner closes the link
  // Two people may pick the same name: the second becomes "Name 2".
  const freeName = n => { const taken = new Set(state.players.map(p => p.name)); if (!taken.has(n)) return n; for (let i = 2; ; i++) { const s = `${n.slice(0, 10).trim()} ${i}`; if (!taken.has(s)) return s; } };
  const fit = () => { state.cfg.players = Math.max(state.cfg.players, state.players.length); }; // never fewer seats than people
  const share = () => { net.all({ t: 'lobby', state }); render(); };

  function joinerHears(id, m) {
    if (m.t === 'refused') return leave(String(m.why));
    if (m.t === 'lobby') { state = m.state; if (state.phase === 'room') playing = false; render(); } else game.msg(id, m);
  }

  let playing = false; // a joiner that got the start of a round
  const phase = p => { state.phase = p; playing = p === 'play'; share(); };
  const options = (rows, now) => rows.map(([v, l]) => `<option value="${v}" ${String(v) === String(now) ? 'selected' : ''}>${l}</option>`).join('');
  function render() {
    if (state.phase === 'play' && (net.host || playing)) return; // the game has the screen
    const c = state.cfg, h = net.host, botN = Math.max(0, c.players - state.players.length), matches = [1, 2, 3].map(n => [n, `${2 * n - 1} round${n > 1 ? 's' : ''}`]), levels = Object.values(data.bots).map(b => [b.id, b.label]);
    const seats = state.players.map(p => `<li><b>${esc(p.name)}</b><span>${[p.id === me && 'you', p.id === 'host' && 'host'].filter(Boolean).join(' · ')}</span></li>`).join('') + (botN ? `<li class="bot"><b>${botN} bot${botN === 1 ? '' : 's'}</b><span>${esc(data.bots[c.bots]?.label ?? '')}</span></li>` : '');
    card(`<h1>Room</h1><p class="roomcode" aria-label="Room code ${net.code.split('').join(' ')}">${net.code}</p><button id="o-copy" class="alt">Copy invite link</button><ul class="seats">${seats}</ul>
      ${h ? `<label>Players <select id="o-players">${options([2, 3, 4, 5, 6, 7, 8].filter(n => n >= state.players.length).map(n => [n, n]), c.players)}</select></label>
      <label>Bots <select id="o-bots">${options(levels, c.bots)}</select></label><label>Match <select id="o-wins">${options(matches, c.toWin)}</select></label><button id="o-start">Start</button>`
      : `<p class="mini">${c.players} players · ${esc(data.bots[c.bots]?.label ?? '')} bots · ${2 * c.toWin - 1} round${c.toWin > 1 ? 's' : ''}. ${state.phase === 'play' ? 'A round is being played: you join the next one.' : 'Waiting for the host to start.'}</p>`}
      <button id="o-leave" class="alt">Leave room</button>`);
    $('o-copy').onclick = async e => { try { await navigator.clipboard.writeText(link()); e.target.textContent = 'Copied'; } catch { prompt('Copy this link', link()); } };
    $('o-leave').onclick = () => leave(); if (h) $('o-start').onclick = () => { $('overlay').hidden = true; phase('play'); game.start(); };
    if (h) for (const [id, k, f] of [['o-players', 'players', Number], ['o-bots', 'bots', String], ['o-wins', 'toWin', Number]]) $(id).onchange = e => { c[k] = f(e.target.value); share(); };
  }

  return { available: !!url, show: (code = '') => entry(cleanCode(code)), get net() { return net; }, get state() { return state; }, leave, room: () => phase('room'), joined() { playing = true; $('overlay').hidden = true; } };
}
