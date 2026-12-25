// Usage: node scripts/test-input.mjs — touch and zoom input: pinch, stick and tap together, zoom limits. A stub page stands in for the browser.
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync(new URL('../data/tunables.json', import.meta.url)));
const el = () => { const h = {}; return { h, hidden: true, style: {}, dataset: {}, children: [], addEventListener: (n, f) => { (h[n] ??= []).push(f); }, appendChild() {}, querySelector: () => null, getBoundingClientRect: () => ({ top: 780 }) }; };
const win = el(), els = {}; let now = 0;
Object.assign(globalThis, { addEventListener: win.addEventListener, innerWidth: 390, innerHeight: 844, document: { getElementById: id => els[id] ??= el(), documentElement: { style: { setProperty() {} } }, createElement: el }, matchMedia: () => ({ matches: true }) });
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
const { createInput } = await import('../input.js');
const res = [], t = (n, r) => res.push([n, r]);
const make = () => { const c = el(), i = createInput(c, T, (x, y) => ({ x, y })), fire = (n, ...ts) => c.h[n].forEach(f => f({ preventDefault() {}, changedTouches: ts.map(([identifier, clientX, clientY]) => ({ identifier, clientX, clientY })) })); return { c, i, down: (...a) => fire('touchstart', ...a), move: (...a) => fire('touchmove', ...a), up: (...a) => fire('touchend', ...a) }; };

{ const { i, down, move, up } = make(); down([1, 150, 400], [2, 250, 400]); move([1, 125, 400], [2, 275, 400]);
  t('two fingers moving apart zoom in by the same ratio', Math.abs(i.zoom - 1.5) < 1e-9); t('a pinch does not steer', !i.joy && i.poll().x === 0);
  move([1, 0, 400], [2, 390, 400]); t('zoom stops at the closest level', i.zoom === T.zoom_max); move([1, 190, 400], [2, 200, 400]); t('zoom stops at the furthest level', i.zoom === T.zoom_min);
  up([1, 190, 400]); up([2, 200, 400]); down([3, 300, 400]); up([3, 300, 400]); t('lifting a pinch then tapping is not an attack', !i.consumeAttack());
  down([4, 100, 600]); move([4, 100 + T.touch_run_px + 5, 600]); t('one finger steers again after a pinch, and runs past the ring', i.poll().x === 1 && i.run); }
{ const { i, down, move, up } = make(); down([1, 100, 600]); move([1, 160, 600]); down([2, 300, 600]); now += 20; move([2, 300, 540]); i.poll(); t('two thumbs: the left one walks while the right one looks', i.x === 1 && i.look.y === -1 && i.zoom === 1);
  now += 60; up([2, 300, 540]); const a = i.consumeAttack(); t('a quick swipe on the right strikes that way', a?.way.y === -1 && a.way.x === 0); t('steering goes on, looking stops', i.poll().x === 1 && i.look === null);
  down([3, 300, 600]); move([3, 360, 600]); now += 900; up([3, 360, 600]); t('a slow drag only looks', !i.consumeAttack()); now += 100; down([4, 250, 300]); up([4, 250, 300]); t('a tap is not an attack', !i.consumeAttack() && i.consumePoke() && !i.consumePoke());
  up([1, 160, 600]); down([5, 100, 600]); down([6, 300, 600]); move([5, 100, 540]); move([6, 300, 660]); i.poll(); t('both thumbs landing at once are two sticks, not a pinch', i.y === -1 && i.look.y === 1 && i.zoom === 1); }
{ const { c, i } = make(); c.h.wheel[0]({ preventDefault() {}, deltaY: -100, deltaMode: 0 }); t('one wheel notch forward zooms in one step', Math.abs(i.zoom - T.zoom_step) < 1e-9);
  const key = win.h.keydown.at(-1); key({ code: 'PageDown', key: 'PageDown', preventDefault() {}, target: {} }); t('PgDn zooms back out', Math.abs(i.zoom - 1) < 1e-9);
  i.setZoom(NaN); t('a bad saved zoom falls back to the default', i.zoom === 1); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
