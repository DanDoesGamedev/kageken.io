// Room rules, kept free of Cloudflare APIs so scripts/test-signal.mjs can run them in Node.
export const MAX_PEERS = 8;            // host included
export const MAX_MESSAGE = 16 * 1024;  // characters; an SDP offer is about 2-4 KB
export const MAX_PER_10S = 200;        // messages from one socket
export const CLOSE = { noRoom: [4404, 'No room with that code'], taken: [4409, 'Code already in use'], full: [4403, 'The room is full'], noisy: [4429, 'Too many messages'] };

// /room/ABCDE -> 'ABCDE' (letters without I and O), else null.
export const roomOf = path => /^\/room\/([A-HJ-NP-Z]{5})$/.exec(path)?.[1] ?? null;

// `list`: comma-separated origins; a port may be `*`.
export const originAllowed = (origin, list) => !!origin && list.split(',').some(o => { o = o.trim(); return o === origin || (o.endsWith(':*') && origin.startsWith(o.slice(0, -1)) && /^\d+$/.test(origin.slice(o.length - 1))); });

// Who may enter. `open` = ids of the sockets in the room, `hostKey` = the current host's key (null when there is no host).
export function admit(as, key, open, hostKey) {
  if (as === 'host') return hostKey === null || (key && hostKey === key) ? null : CLOSE.taken; // the same key = the host coming back after a drop
  if (hostKey === null) return CLOSE.noRoom;
  return open.length >= MAX_PEERS ? CLOSE.full : null;
}

// A message from `from`: { to, data }. The host may write to anyone, everyone else to the host only. Returns { to, text } or null.
export function relay(from, raw) {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null;
  let m; try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m.to !== 'string' || m.data === undefined || m.to === from || (from !== 'host' && m.to !== 'host')) return null;
  return { to: m.to, text: JSON.stringify({ t: 'msg', from, data: m.data }) };
}
