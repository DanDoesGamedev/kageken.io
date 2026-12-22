// Online transport (#17): a signalling WebSocket (worker/) plus WebRTC in a star, host <-> each joiner. No game logic and no DOM.
// Two channels per link: `ctl` (reliable, ordered: lobby, round flow, chat) and `fast` (unordered, never resent: inputs and snapshots).
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O: they read as 1 and 0
export const CODE_LEN = 5;
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint32Array(CODE_LEN)), n => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-HJ-NP-Z]/g, '').slice(0, CODE_LEN);
// Player names: letters, digits, spaces and a few marks only, so they are safe in the feed and team panel.
export const cleanName = (s, fallback = 'Player') => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12).trim() || fallback;

const PING_MS = 30000, RETRY_MS = 2000, RETRIES = 30, BEAT_MS = 1000, DONE_MS = 5000;

// Open a room as host or join one. `on`: open(id), peer(id), drop(id), msg(id, obj), fast(id, obj), fail(text).
// peer(id) fires when both channels to that peer are up; for a joiner the only peer is 'host'.
// #24 both ends send a beat every second. A peer that stays silent for `lostS` is dropped (crash, dead network, locked phone): the browser alone takes up to 30 s to notice. drop(id, wasUp, lost).
export function connect({ url, code, host, timeoutS = 15, lostS = 6, on }) {
  const key = makeCode() + makeCode(), peers = new Map(); let ws, ping, ice = [], id = null, tries = 0, closed = false;
  const giveUp = setTimeout(() => { if (!host && !peers.get('host')?.up) stop('Could not reach the host. One of your networks may block direct connections.'); }, timeoutS * 1000);
  const signal = (to, data) => { if (ws?.readyState === 1) ws.send(JSON.stringify({ to, data })); };
  const stop = why => { if (closed) return; net.close(); on.fail?.(why); };

  let beatAt = performance.now();
  const beat = setInterval(() => {
    const now = performance.now(), slept = now - beatAt > BEAT_MS * 3; beatAt = now; // this page itself was asleep: what the others sent is still on its way in
    for (const [pid, p] of peers) { if (!p.up) continue; if (slept) p.heardAt = now; if (now - p.heardAt > lostS * 1000) drop(pid, true); else net.send(pid, { t: 'beat' }); }
  }, BEAT_MS);

  function open() {
    ws = new WebSocket(`${url.replace(/\/+$/, '')}/room/${code}?as=${host ? 'host' : 'join'}&key=${key}`); const mine = ws;
    ws.onmessage = e => { if (mine !== ws || e.data === 'pong') return; const m = JSON.parse(e.data);
      if (m.t === 'welcome') { tries = 0; ice = m.ice; const first = id === null; id = m.id; if (first) on.open?.(id); }
      else if (m.t === 'join' && host) offer(m.id);
      else if (m.t === 'leave' && !peers.get(m.id)?.up) drop(m.id); // an established link outlives its signalling socket
      else if (m.t === 'msg') heard(m.from, m.data).catch(err => console.warn('kageken net', err)); };
    ws.onclose = e => { if (mine !== ws || closed) return; clearInterval(ping);
      if (e.code >= 4400) return stop(e.reason || 'The room refused the connection');
      if (!host && peers.get('host')?.up) return; // playing already: signalling is no longer needed
      if (id === null && tries >= 2) return stop('Could not reach the lobby server. Check your connection.');
      if (++tries > RETRIES) { if (id === null || !host) stop('Lost the lobby server.'); return; }
      setTimeout(() => { if (!closed) open(); }, id === null ? 500 : RETRY_MS); }; // the host comes back with the same key, so late joiners still find it
    clearInterval(ping); ping = setInterval(() => { if (mine.readyState === 1) mine.send('ping'); }, PING_MS);
  }

  function link(pid) {
    const pc = new RTCPeerConnection({ iceServers: ice }), p = { pc, up: false, queue: [], described: false };
    peers.set(pid, p);
    p.ctl = pc.createDataChannel('ctl', { negotiated: true, id: 0 });
    p.fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    pc.onicecandidate = e => signal(pid, { ice: e.candidate });
    const ready = () => { if (!p.up && p.ctl.readyState === 'open' && p.fast.readyState === 'open') { p.up = true; p.heardAt = performance.now(); if (!host) setTimeout(() => ws?.close(), DONE_MS); on.peer?.(pid); } };
    p.ctl.onopen = p.fast.onopen = ready;
    p.ctl.onmessage = e => { p.heardAt = performance.now(); let m; try { m = JSON.parse(e.data); } catch { return; } if (m?.t === 'beat') return; if (m?.t === 'bye') drop(pid); else if (m && typeof m === 'object') on.msg?.(pid, m); };
    p.fast.onmessage = e => { p.heardAt = performance.now(); let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') on.fast?.(pid, m); };
    p.ctl.onclose = () => { if (peers.get(pid) === p) drop(pid, true); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && peers.get(pid) === p) drop(pid, true); };
    return p;
  }
  async function offer(pid) {
    const p = link(pid); p.tx = p.pc.addTransceiver('audio', { direction: 'sendrecv' }); // the voice line is agreed now (#21), so turning the mic on later needs no new handshake
    await p.pc.setLocalDescription(); signal(pid, { sdp: p.pc.localDescription });
  }
  async function heard(from, d) {
    let p = peers.get(from);
    if (d.sdp?.type === 'offer' && !host) {
      p ??= link(from); await p.pc.setRemoteDescription(d.sdp); for (const t of p.pc.getTransceivers()) { t.direction = 'sendrecv'; p.tx ??= t; }
      await p.pc.setLocalDescription(); signal(from, { sdp: p.pc.localDescription });
    } else if (d.sdp?.type === 'answer' && host && p) await p.pc.setRemoteDescription(d.sdp);
    else if ('ice' in d && p) { if (p.described) await p.pc.addIceCandidate(d.ice ?? undefined).catch(() => {}); else p.queue.push(d.ice); return; }
    if (p && d.sdp) { p.described = true; for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c ?? undefined).catch(() => {}); }
  }
  function drop(pid, lost = false) {
    const p = peers.get(pid); if (!p) { if (!host && pid === 'host' && !closed) stop('The host left.'); return; }
    peers.delete(pid); p.pc.close(); on.drop?.(pid, p.up, lost);
  }

  const net = {
    code, host, peers,
    send(pid, m) { const c = peers.get(pid)?.ctl; if (c?.readyState === 'open') c.send(JSON.stringify(m)); },
    all(m) { for (const pid of peers.keys()) this.send(pid, m); },
    // Late data is worse than none: skip a frame when the last ones are still queued.
    quick(pid, m) { const c = peers.get(pid)?.fast; if (c?.readyState === 'open' && c.bufferedAmount < 65536) c.send(JSON.stringify(m)); },
    close() { if (closed) return; this.all({ t: 'bye' }); closed = true; clearTimeout(giveUp); clearInterval(ping); clearInterval(beat); removeEventListener('pagehide', bye); ws?.close();
      const old = [...peers.values()]; peers.clear(); setTimeout(() => old.forEach(p => p.pc.close()), 200); }, // let the goodbye leave first
    get closed() { return closed; },
  };
  const bye = () => net.close(); addEventListener('pagehide', bye);
  open(); return net;
}
