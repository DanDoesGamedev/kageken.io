// Usage: node scripts/test-filter.mjs — what a joiner's network data gives away (#19). Everything here reads the raw snapshots, as a cheater would.
import { data, T, make, tick } from './sim.mjs';
import { rig } from './rig.mjs';
import { snapshot, sense } from '../sync.js';
import { canSee } from '../vision.js';
import { initBot } from '../bots.js';
const res = [], t = (n, r) => res.push([n, !!r]), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const viewerOf = (w, role) => w.entities.find(e => e.role === role && e.alive);
const watch = (w, me, ids) => snapshot(w, me, me, 0, ids);

// 1. Live bot rounds: change everything about someone who is out of reach; the data must not change by one byte.
{ let hidden = 0, leaks = 0, rows = 0, sensed = 0, badRole = 0, ninjaRows = 0, named = 0;
  for (const seed of ['f1', 'f2', 'f3', 'f4', 'f5']) for (const role of ['ninja', 'samurai']) {
    const w = make(seed, 8, { ninja: 'hard', samurai: 'easy' }); w.player.bot = true; initBot(w, w.player); w.entities.forEach(e => { e.maxHp = e.hp = e.role === 'civilian' ? e.hp : 500; }); const me = viewerOf(w, role), ids = new Map();
    for (let i = 0; i < 20 * 70; i++) { tick(w); if (i % 20) continue;
      const s = watch(w, me, ids), back = new Map([...ids].map(([id, n]) => [n, w.entities[id]]));
      for (const o of s.e) { rows++; const e = back.get(o.i); if (e && sense(w, me, e)) sensed++;
        if (e.role === 'ninja' && role === 'samurai') { ninjaRows++; if (o.n) named++; const known = e.markedUntil > w.time || e.knownUntil > w.time || Math.max(e.revealTo[me.id] ?? 0, e.nearTo[me.id] ?? 0) > w.time || w.time - (e.armedAt ?? -99) < 3.4; if (o.r === 1 && !known) badRole++; } }
      const base = JSON.stringify(s);
      for (const e of w.entities.filter(e => e.alive && e.role !== me.role && e.role !== 'target' && !sense(w, me, e)).slice(0, 25)) {
        const old = { x: e.x, y: e.y, hp: e.hp, look: e.look, name: e.name, channel: e.channel, dir: e.dir }; hidden++;
        Object.assign(e, { hp: 1, look: (e.look + 1) % 4, name: 'SECRET', channel: { start: 0, until: 1e9 }, dir: { x: -e.dir.x, y: -e.dir.y }, x: e.x + 0.3 }); if (sense(w, me, e)) { Object.assign(e, old); continue; }
        if (JSON.stringify(watch(w, me, new Map(ids))) !== base) leaks++; Object.assign(e, old); } } }
  console.log(`${hidden} hidden people changed, ${rows} rows read (${ninjaRows} of enemy ninja)`);
  t('changing a hidden person changes no data', hidden > 2000 && leaks === 0); t('every row is someone the viewer senses', rows === sensed); t('a ninja in the crowd is sent as a civilian', ninjaRows > 40 && badRole === 0); t('enemy names are not sent', named === 0); }

// 2. A ninja and a villager doing the same thing look the same on the wire.
{ const w = make('twin', 6); w.village.buildings = []; w.village.propGrid = {}; const sam = viewerOf(w, 'samurai'), n = viewerOf(w, 'ninja'), c = viewerOf(w, 'civilian'); sam.x = 50; sam.y = 50; sam.dir = { x: 1, y: 0 };
  for (const e of w.entities) if (![sam, n, c].includes(e)) { e.x = 5; e.y = 5; }
  const twin = { x: 54, y: 50, dir: { x: 0, y: 1 }, speed: 4.5, look: 2, sprinting: false, chatUntil: 9, shout: false, armedAt: undefined, swipeAt: undefined }; w.time = 5;
  const row = e => { Object.assign(e, twin); const o = watch(w, sam, new Map([[e.id, 7], [sam.id, 1]])).e.find(o => o.i === 7); e.x = 5; return o; };
  t('ninja and villager rows are identical', same(row(n), row(c)) && row(n).r === 0);
  n.armedAt = 4.9; twin.armedAt = 4.9; t('a drawn sword gives the ninja away, as on screen', row(n).r === 1); delete twin.armedAt; n.armedAt = undefined; n.markedUntil = 9; t('a mark gives the ninja away to samurai', row(n).r === 1); n.markedUntil = 0;
  // 3. Hearing is a place, not a person.
  sam.dir = { x: -1, y: 0 }; const heard = e => { Object.assign(e, twin); e.noise = { id: 'run_soft', r: 12, t: w.time }; const o = watch(w, sam, new Map([[e.id, 7], [sam.id, 1]])).e.find(o => o.i === 7); e.x = 5; return o; };
  const h = heard(n); t('someone heard behind the viewer is a place only', h.u === 1 && same(Object.keys(h).sort(), ['i', 'nz', 'u', 'x', 'y']) && same(h, heard(c))); }

// 4. Numbers: new ones after every loss of sight, unrelated to roles, and rows are not in spawn order.
{ const w = make('ids', 6); w.village.buildings = []; w.village.propGrid = {}; const sam = viewerOf(w, 'samurai'), c = viewerOf(w, 'civilian'), ids = new Map(); sam.x = 50; sam.y = 50; sam.dir = { x: 1, y: 0 }; for (const e of w.entities) if (e !== sam) { e.x = 5; e.y = 5; } c.x = 54; c.y = 50;
  watch(w, sam, ids); const a = ids.get(c.id), me = ids.get(sam.id); watch(w, sam, ids); t('a person keeps their number while in view', ids.get(c.id) === a); c.x = 5; watch(w, sam, ids); c.x = 54; watch(w, sam, ids); t('...and gets a new one after leaving it', ids.get(c.id) !== a); t('the player keeps its own number', ids.get(sam.id) === me);
  const s = watch(w, sam, ids); t('rows are sorted by number', s.e.every((o, i) => !i || s.e[i - 1].i < o.i)); }

// 5. Doors, traps, orders, throws.
{ const w = make('door', 6), sam = viewerOf(w, 'samurai'); sam.dir = { x: 1, y: 0 }; w.blood = [{ x: sam.x + 1.5, y: sam.y, at: w.time }, { x: sam.x - 6, y: sam.y, at: w.time }]; const bd = watch(w, sam, new Map()).bd ?? [];
  t('a samurai is told only of blood it can see', bd.length === 1 && Math.abs(bd[0][0] - sam.x - 1.5) < 0.1); }
{ const w = make('door', 6), sam = viewerOf(w, 'samurai'), n = viewerOf(w, 'ninja'); w.village.propGrid = {}; const far = w.village.buildings.reduce((a, b) => Math.hypot(b.doors[0].x - sam.x, b.doors[0].y - sam.y) > Math.hypot(a.doors[0].x - sam.x, a.doors[0].y - sam.y) ? b : a);
  for (const b of w.village.buildings) for (const d of b.doors) d.open = false; far.doors[0].open = true; t('a door opening out of sight is not sent', watch(w, sam, new Map()).dr === undefined);
  w.traps.push({ x: sam.x, y: sam.y, r: 2, until: 99, owner: n }); t('samurai are not told about traps, ninja are', watch(w, sam, new Map()).tr === undefined && (n.x = sam.x + 5, watch(w, n, new Map()).tr.length === 1));
  w.target.order = { type: 'stop' }; t('ninja are not told the samurai orders', watch(w, n, new Map()).tg.o === undefined && watch(w, sam, new Map()).tg.o); sam.dir = { x: 1, y: 0 }; w.projectiles.push({ x: sam.x - 10, y: sam.y, dx: -1, dy: 0, speed: 1, owner: n }); t('a kunai behind the viewer is not sent', watch(w, sam, new Map()).pr === undefined && !canSee(w, sam, w.projectiles[0])); }

// 6. End to end: the joiner still sees all it should, and its world never holds more than the host allowed.
{ const r = rig({ seed: 'full', role: 'samurai', loss: 0, jit: 0 }); r.run(4); const seat = r.host.seats.get('j1'), w = r.join.world; t('teammates and target reach a samurai joiner', w.roster.length === r.w.entities.filter(e => e.role === 'samurai').length && w.entities.some(e => e.role === 'target'));
  t('no real ids or enemy names in the joiner world', w.entities.every(e => e.id === w.player.id || !e.name || e.role === 'samurai' || e.role === 'target') && seat.ids.size < r.w.entities.length / 2); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
