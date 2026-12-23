// Kageken signalling Worker: one Durable Object per room code relays WebRTC offers, answers and ICE candidates between the host and each joiner.
// Sockets use the hibernation API, so an idle room costs nothing while the game itself runs peer to peer.
import { DurableObject } from 'cloudflare:workers';
import { roomOf, originAllowed, admit, relay, MAX_PER_10S, CLOSE } from './rules.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url), code = roomOf(url.pathname);
    if (url.pathname === '/') return new Response('Kageken signalling is up.\n');
    if (!code) return new Response('Not found\n', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only\n', { status: 426 });
    if (!originAllowed(req.headers.get('Origin'), env.ALLOWED_ORIGINS)) return new Response('Origin not allowed\n', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
};

// STUN is free and needs no account. TURN (relay for strict networks) is used only when both secrets are set.
async function iceServers(env) {
  const stun = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return stun;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
      { method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 4 * 3600 }) });
    const got = r.ok ? [(await r.json()).iceServers].flat() : [];
    return got.length ? got : stun;
  } catch { return stun; }
}

const OPEN = 1;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // keepalive without waking the object
  }

  // Live sockets with their { id, key }. A socket being replaced or closed is marked `gone`.
  peers() { return this.ctx.getWebSockets().map(ws => ({ ws, ...ws.deserializeAttachment() })).filter(p => p.id && !p.gone && p.ws.readyState === OPEN); }
  send(id, text) { for (const p of this.peers()) if (p.id === id) { try { p.ws.send(text); } catch { /* closing */ } } }

  async fetch(req) {
    const q = new URL(req.url).searchParams, as = q.get('as') === 'host' ? 'host' : 'join', key = (q.get('key') ?? '').slice(0, 64);
    const ice = await iceServers(this.env); // before the checks: nothing below awaits, so two joiners cannot race
    const [client, server] = Object.values(new WebSocketPair()), open = this.peers(), host = open.find(p => p.id === 'host');
    const no = admit(as, key, open.map(p => p.id), host ? host.key : null);
    if (no) { server.accept(); server.close(...no); return new Response(null, { status: 101, webSocket: client }); } // accepted first so the browser can read the reason
    if (as === 'host' && host) { host.ws.serializeAttachment({ id: 'host', gone: true }); try { host.ws.close(1000, 'Replaced'); } catch { /* already gone */ } }
    const id = as === 'host' ? 'host' : crypto.randomUUID().slice(0, 8);
    this.ctx.acceptWebSocket(server); server.serializeAttachment({ id, key: as === 'host' ? key : undefined });
    server.send(JSON.stringify({ t: 'welcome', id, ice }));
    if (as === 'join') this.send('host', JSON.stringify({ t: 'join', id }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, raw) {
    const { id, gone } = ws.deserializeAttachment() ?? {}; if (!id || gone) return;
    const now = Date.now(), r = this.rate.get(id); if (!r || now - r.t > 10000) this.rate.set(id, { t: now, n: 1 });
    else if (++r.n > MAX_PER_10S) { this.left(ws); ws.close(...CLOSE.noisy); return; }
    const out = relay(id, raw); if (out) this.send(out.to, out.text);
  }

  left(ws) {
    const { id, gone } = ws.deserializeAttachment() ?? {}; if (!id || gone) return;
    ws.serializeAttachment({ id, gone: true }); this.rate.delete(id);
    const text = JSON.stringify({ t: 'leave', id });
    if (id === 'host') for (const p of this.peers()) { try { p.ws.send(text); } catch { /* closing */ } } else this.send('host', text);
  }
  webSocketClose(ws) { this.left(ws); try { ws.close(); } catch { /* already closed */ } }
  webSocketError(ws) { this.left(ws); }
}
