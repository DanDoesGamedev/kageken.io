// Online play sessions (#18). HostPlay feeds joiners' commands into the real simulation and sends snapshots; JoinPlay predicts and draws. No DOM; the transport is net.js.
import { control } from './tick.js';
import { step } from './player.js';
import { makeWorld } from './world.js';
import { generateVillage } from './village.js';
import { assignLoadout } from './consumables.js';
import { initBot } from './bots.js';
import { nextView, openSeat } from './round.js';
import { hearing, speak, cleanText } from './speech.js';
import { makeCmd, cleanCmd, remember, rewound, snapshot, showAt, unpackMove, moveCmd } from './sync.js';

const MAX_UNSENT = 90; // commands kept for resending, about 1.5 s of frames

// ---- Host: `world` is the live round; every human entity except the host's own has `peer` = its connection id.
export class HostPlay {
  constructor(net, world, game) {
    this.net = net; this.world = world; this.game = game; this.wait = 0; this.fed = 0; this.seats = new Map();
    for (const e of world.entities) if (e.peer && e !== world.player) this.sit(e.peer, e);
  }
  sit(peer, e) { this.seats.set(peer, { peer, e, view: e, ids: new Map(), queue: [], got: 0, done: 0, budget: 0, quiet: 0, next: false }); }
  // A command packet { g: round number, c: [commands, oldest first] }. Repeats are ignored.
  hear(peer, m) {
    const s = this.seats.get(peer); if (!s || m.g !== this.game || !Array.isArray(m.c)) return;
    for (const raw of m.c.slice(-MAX_UNSENT)) { const c = cleanCmd(raw); if (c && c.n > s.got) { s.got = c.n; s.queue.push(c); } }
  }
  // Joiners' moves for this frame. Each may use no more time than has really passed, so a sped-up client gains nothing.
  moves(dt) {
    const w = this.world, T = w.T; remember(w);
    for (const s of this.seats.values()) {
      s.budget = Math.min(T.net_queue_max_s, s.budget + dt); s.quiet += dt;
      let left = s.queue.reduce((a, c) => a + c.d, 0) / 1000;
      while (s.queue.length) {
        const c = s.queue[0], d = c.d / 1000, late = left > s.budget + T.net_queue_max_s; // after a stall: skip old steps rather than lag for ever
        if (!late && d > s.budget + 0.001) break;
        s.queue.shift(); left -= d; s.done = c.n; s.quiet = 0; if (c.v) s.next = true;
        if (!late) s.budget -= d;
        if (s.e.alive) control(w, s.e, { x: c.x, y: c.y, run: c.r, interact: c.i, atk: c.a, tap: c.p, slots: c.s }, late ? 0.0001 : d, f => rewound(w, c.w, s.e, f));
      }
      if (s.quiet > T.net_idle_s && s.e.alive) step(s.e, { x: 0, y: 0 }, dt, w.village, T); // nothing heard: stand still
    }
  }
  // After the simulation step: feed lines at once, snapshots at net_snapshot_hz.
  tell(dt) {
    const w = this.world;
    for (; this.fed < w.feed.length; this.fed++) { const f = w.feed[this.fed]; for (const s of this.seats.values()) this.net.send(s.peer, { t: 'feed', g: this.game, text: f.text, me: f.victim === s.e.id }); }
    if ((this.wait -= dt) > 0) return; this.wait = Math.max(0, this.wait + 1 / w.T.net_snapshot_hz);
    for (const s of this.seats.values()) { s.view = nextView(w, s.e, s.view, s.next); s.next = false; this.net.quick(s.peer, { g: this.game, ...snapshot(w, s.e, s.view, s.done, s.ids) }); }
  }
  // #22 a chat line from a peer ('host' = this browser). Goes to those in earshot and back to the speaker; returns { name, text, dead } when the host should show it.
  say(peer, raw) {
    const w = this.world, T = w.T, text = cleanText(T, raw), me = peer === 'host', e = me ? w.player : this.seats.get(peer)?.e; if (!text || !e) return null;
    const log = (this.said ??= new Map()).get(peer)?.filter(t => t > w.time - T.chat_burst_s) ?? []; if (log.length >= T.chat_burst) return null; this.said.set(peer, [...log, w.time]);
    speak(w, e, T.chat_noise_s); const line = { name: e.name, text, dead: !e.alive };
    for (const s of this.seats.values()) if (s.peer === peer || hearing(w, s.e, s.view, e) > 0) this.net.send(s.peer, { t: 'say', g: this.game, ...line, me: s.peer === peer });
    return me ? { ...line, me } : hearing(w, w.player, w.view, e) > 0 ? line : null;
  }
  // Someone left: their body carries on as a bot.
  drop(peer) { const s = this.seats.get(peer); if (!s) return; this.seats.delete(peer); Object.assign(s.e, { peer: null, bot: true, name: `Bot ${s.e.id + 1}` }); if (s.e.alive) initBot(this.world, s.e); }
  // Someone joined mid-round: they take over a bot (#20). Returns its entity, or null when no bot is alive.
  join(peer, name) { const e = this.world.winner ? null : openSeat(this.world); if (!e) return null; Object.assign(e, { peer, name, bot: false, ai: null, aiState: null, vx: 0, vy: 0, speed: 0 }); this.sit(peer, e); return e; }
}

// ---- Joiner: builds the same village from the seed and fills it from snapshots.
export class JoinPlay {
  // start = { g, seed, role, name, kit }
  constructor(net, data, start, now) {
    const T = data.tunables, w = this.world = makeWorld(data, generateVillage(start.seed, data), start.seed);
    this.net = net; this.game = start.g; this.buf = []; this.sent = []; this.n = 0; this.offset = null; this.delays = []; this.wait = 0; this.err = { x: 0, y: 0 }; this.hold = {}; this.now = now; this.heardAt = now;
    const r = w.village.route, cum = [0]; r.forEach((p, i) => { if (i) cum.push(cum[i - 1] + Math.hypot(p.x - r[i - 1].x, p.y - r[i - 1].y)); });
    w.target = { x: w.village.A.x, y: w.village.A.y, alive: true, routeS: 0, route: { cum, total: cum[cum.length - 1] }, order: null };
    w.player = { id: -1, role: start.role, unit: data.units[start.role], x: w.village.A.x, y: w.village.A.y, dir: { x: 1, y: 0 }, alive: true, hp: 1, maxHp: 1, cd: {}, speed: 0, events: [], name: start.name, strikes: 0 };
    if (start.role === 'ninja') assignLoadout(w, w.player, start.kit); // the host says which items: charges arrive by position
    w.view = w.player; w.online = true; w.known = new Map(); this.T = T;
  }
  get ready() { return this.buf.length > 0; }

  hear(m, now) {
    if (m.g !== this.game || typeof m.t !== 'number' || (this.buf.length && m.t <= this.buf[this.buf.length - 1].t)) return; // late or repeated: a newer one is already here
    this.buf.push(m); if (this.buf.length > 60) this.buf.shift(); this.heardAt = now;
    // Host clock: the quickest recent delivery is the best guess.
    this.delays.push(m.t - now); if (this.delays.length > 45) this.delays.shift(); this.best = Math.max(...this.delays); this.offset ??= this.best;
    const w = this.world, p = w.player;
    if (p.id === -1) { p.id = m.me.i; w.known.set(p.id, p); }
    // Answered commands are history; replay the rest from where the host says we are.
    this.sent = this.sent.filter(c => c.n > m.q);
    const shown = this.pred && { x: this.pred.x + this.err.x, y: this.pred.y + this.err.y }, pred = unpackMove(m.me.m, p.unit);
    for (const c of this.sent) moveCmd(pred, c, w.village, this.T);
    if (shown) { const ex = shown.x - pred.x, ey = shown.y - pred.y; this.err = Math.hypot(ex, ey) > this.T.net_snap_tiles ? { x: 0, y: 0 } : { x: ex, y: ey }; }
    this.pred = pred;
    for (const [id, h] of Object.entries(this.hold)) if (h.n <= m.q) delete this.hold[id];
  }

  // One frame. inp = { x, y, run, interact, atk, tap, slots, next }.
  frame(dt, now, inp) {
    if (!this.ready) return;
    this.offset += (this.best - this.offset) * Math.min(1, dt * 2); this.now = now; // ease the clock so it never jumps
    const w = this.world, p = w.player, T = this.T, last = this.buf[this.buf.length - 1], at = Math.max(w.time, Math.min(now + this.offset - T.net_interp_ms / 1000, last.t + 0.25));
    const local = { swipeAt: p.swipeAt, armedAt: p.armedAt }, wasAlive = p.alive;
    showAt(w, this.buf, at); while (this.buf.length > 2 && this.buf[1].t <= at) this.buf.shift();
    this.own(last, local, at);
    const c = makeCmd(++this.n, dt, p.alive ? inp : { x: 0, y: 0, next: inp.next }, at);
    if (p.alive) this.predict(c, inp, at);
    this.sent.push(c); if (this.sent.length > MAX_UNSENT) this.sent.shift();
    if ((this.wait -= dt) <= 0 || c.a || c.p || c.s) { this.wait = 1 / T.net_input_hz; this.net.quick('host', { g: this.game, c: this.sent.map(({ did, ...m }) => m) }); }
    if (p.alive) this.place(dt); return wasAlive && !p.alive;
  }
  // Own state comes from the newest snapshot, not the delayed one, so HP, charges and cooldowns answer quickly.
  own(s, local, at) {
    const p = this.world.player, row = s.e.find(o => o.i === p.id); if (!row) return;
    if (row.h) [p.hp, p.maxHp] = row.h; p.alive = row.dd === undefined; p.strikes = row.st ?? 0; p.markedUntil = row.mk?.[0] ?? 0;
    p.cd = { ...s.me.cd }; for (const [id, h] of Object.entries(this.hold)) p.cd[id] = Math.max(p.cd[id] ?? 0, h.until);
    p.loadout?.forEach((l, i) => { l.charges = s.me.lo?.[i] ?? 0; }); p.markFail = s.me.mf ? { at: s.me.mf[0], why: s.me.mf[1], x: s.me.mf[2], y: s.me.mf[3] } : null;
    if (this.swung && at - this.swung < 1) Object.assign(p, local); // our own swing is already on screen
  }
  predict(c, inp, at) {
    const p = this.world.player, q = this.pred, T = this.T; q.unit = p.unit;
    moveCmd(q, c, this.world.village, T);
    if (inp.atk && !q.roll && at >= (p.cd.attack ?? 0)) { // same rules as combat.attack: swing, stand still, cool down
      const a = inp.atk.aim, d = a ? Math.hypot(a.x - q.x, a.y - q.y) : 0, dir = d > 0.01 ? { x: (a.x - q.x) / d, y: (a.y - q.y) / d } : { ...q.dir };
      c.did = { dir, root: T.attack_root_s }; q.dir = { ...dir }; q.root = T.attack_root_s; this.hold.attack = { n: c.n, until: at + T.attack_cooldown_s + 0.05 }; p.cd.attack = at + T.attack_cooldown_s; p.swipeAt = p.armedAt = this.swung = at;
    }
    const a = this.world.data.abilities.dodge;
    if (inp.slots?.includes('dodge') && p.unit.abilities.includes('dodge') && a.enabled !== false && !q.roll && at >= (p.cd.dodge ?? 0)) {
      c.did = { ...(c.did ?? {}), roll: { t: 0, dur: a.duration_s, dist: a.distance } }; q.roll = { ...c.did.roll, dx: q.dir.x, dy: q.dir.y }; this.hold.dodge = { n: c.n, until: at + a.cooldown_s }; p.cd.dodge = at + a.cooldown_s;
    }
  }
  // Put the drawn body on the predicted spot; what is left of an old error fades out over net_smooth_s.
  place(dt) {
    const p = this.world.player, q = this.pred, k = Math.exp(-dt / this.T.net_smooth_s); this.err.x *= k; this.err.y *= k;
    Object.assign(p, { x: q.x + this.err.x, y: q.y + this.err.y, dir: { ...q.dir }, speed: q.speed, sprinting: q.sprinting, onRoof: q.onRoof, roll: q.roll ? { ...q.roll } : null });
  }
}
