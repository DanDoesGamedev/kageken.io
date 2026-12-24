// Usage: node scripts/test-input.mjs — touch and zoom input: pinch, stick and tap together, zoom limits. A stub page stands in for the browser.
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync(new URL('../data/tunables.json', import.meta.url)));
const el = () => { const h = {}; return { h, hidden: true, style: {}, dataset: {}, children: [], addEventListener: (n, f) => { (h[n] ??= []).push(f); }, appendChild() {}, querySelector: () => null, getBoundingClientRect: () => ({ top: 0 }) }; };
const win = el(), els = {}; let now = 0;
Object.assign(globalThis, { addEventListener: win.addEventListener, innerWidth: 390, innerHeight: 844, document: { getElementById: id => els[id] ??= el(), documentElement: { style: { setProperty() {} } }, createElement: el }, matchMedia: () => ({ matches: true }) });
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
const { createInput } = await import('../input.js');
const res = [], t = (n, r) => res.push([n, r]);
const make = () => { const c = el(), i = createInput(c, T, (x, y) => ({ x, y })), fire = (n, ...ts) => c.h[n].forEach(f => f({ preventDefault() {}, changedTouches: ts.map(([identifier, clientX, clientY]) => ({ identifier, clientX, clientY })) })); return { c, i, down: (...a) => fire('touchstart', ...a), move: (...a) => fire('touchmove', ...a), up: (...a) => fire('touchend', ...a) }; };

{ const { i, down, move, up } = make(); down([1, 150, 400], [2, 250, 400]); move([1, 125, 400], [2, 275, 400]);
  t('two fingers moving apart zoom in by the same ratio', Math.abs(i.zoom - 1.5) < 1e-9); t('a pinch does not steer', !i.joy && i.poll().x === 0);
  move([1, 0, 400], [2, 390, 400]); t('zoom stops at the closest level', i.zoom === T.zoom_max); move([1, 190, 400], [2, 200, 400]); t('zoom stops at the furthest level', i.zoom === T.zoom_min);
  up([1, 190, 400]); up([2, 200, 400]); down([3, 300, 400]); up([3, 300, 400]); t('lifting a pinch then tapping once is not an attack', !i.consumeAttack());
  down([4, 100, 600]); move([4, 100 + T.touch_run_px + 5, 600]); t('one finger steers again after a pinch, and runs past the ring', i.poll().x === 1 && i.run); }
{ const { i, down, move, up } = make(); down([1, 100, 600]); move([1, 160, 600]); down([2, 300, 300]); up([2, 300, 300]); now += 100; down([3, 300, 300]); up([3, 300, 300]);
  t('double-tap while steering still attacks', !!i.consumeAttack()); t('steering goes on and the zoom is untouched', i.poll().x === 1 && i.zoom === 1); }
{ const { c, i } = make(); c.h.wheel[0]({ preventDefault() {}, deltaY: -100, deltaMode: 0 }); t('one wheel notch forward zooms in one step', Math.abs(i.zoom - T.zoom_step) < 1e-9);
  const key = win.h.keydown.at(-1); key({ code: 'PageDown', key: 'PageDown', preventDefault() {}, target: {} }); t('PgDn zooms back out', Math.abs(i.zoom - 1) < 1e-9);
  i.setZoom(NaN); t('a bad saved zoom falls back to the default', i.zoom === 1); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
