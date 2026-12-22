// A host and one joiner over a simulated bad link, for scripts/test-*.mjs (#18). No browser, no real network.
import { data } from './sim.mjs';
import { setupRound, checkWin } from '../round.js';
import { initBot } from '../bots.js';
import { control, advance } from '../tick.js';
import { HostPlay, JoinPlay } from '../online.js';
import { rng } from '../village.js';

// Two ends of a link. `lag` s each way, `jit` s of jitter, `loss` 0..1 on the lossy channel. Everything goes through JSON, as on the wire.
export function rig({ seed = 'on', players = 6, lag = 0.1, jit = 0.02, loss = 0.05, role = 'ninja', bots = 'easy' } = {}) {
  let now = 0, order = 0; const wire = [], rand = rng(seed + role), bytes = { up: 0, down: 0 };
  const put = (to, m, fast) => { const s = JSON.stringify(m); bytes[to === 'host' ? 'up' : 'down'] += s.length; if (fast && rand() < loss) return; wire.push({ at: now + lag + (fast ? rand() * jit : 0), n: order++, to, m: JSON.parse(s), fast }); };
  const hostNet = { send: (p, m) => put(p, m, false), quick: (p, m) => put(p, m, true) }, joinNet = { quick: (p, m) => put('host', m, true) };
  let w, e, k = 0; do { w = setupRound(data, { seed: seed + k++, players, bots, humans: [{ id: 'host', name: 'Hana' }, { id: 'j1', name: 'Ken' }] }); e = w.entities.find(x => x.peer === 'j1'); } while (e.role !== role);
  w.entities.forEach(x => x.bot && initBot(w, x)); w.online = true;
  const host = new HostPlay(hostNet, w, 1), join = new JoinPlay(joinNet, data, { g: 1, seed: w.village.seed, role: e.role, name: 'Ken' }, 0), feed = [];
  const frame = (inp = {}, dt = 1 / 60) => {
    now += dt; for (const m of wire.filter(x => x.at <= now).sort((a, b) => a.at - b.at || a.n - b.n)) { wire.splice(wire.indexOf(m), 1); if (m.to === 'host') host.hear('j1', m.m); else if (m.fast) join.hear(m.m, now); else feed.push(m.m); }
    w.time += dt; control(w, w.player, { x: 0, y: 0 }, dt); host.moves(dt); advance(w, dt); host.tell(dt); checkWin(w);
    join.frame(dt, now, { x: 0, y: 0, ...inp });
  };
  const run = (s, inp) => { for (let i = 0; i < s * 60; i++) frame(typeof inp === 'function' ? inp(i / 60) : inp); };
  const quiet = () => { for (const x of w.entities) { x.hp = x.maxHp = 9999; if (x !== e && x !== w.player) { x.bot = false; x.ai = null; } } w.village.propGrid = join.world.village.propGrid = {}; w.target.order = { type: 'stop' }; }; // nobody else acts
  return { w, e, host, join, frame, run, feed, quiet, bytes, get now() { return now; } };
}
