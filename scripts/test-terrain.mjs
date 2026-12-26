// Usage: node scripts/test-terrain.mjs — Wilderness rules (#31): bushes hide anyone, water and underbrush are loud, bridges are quiet, trees block sight and take a grapple.
import { make } from './sim.mjs';
import { canSee, lineClear } from '../vision.js';
import { updateNoise } from '../noise.js';
import { useConsumable } from '../consumables.js';
import { generateVillage, inRiver, riverX } from '../village.js';
let bad = 0; const t = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) bad++; };
const w = make('wilderness:t', 6), v = w.village, T = w.T, of = r => w.entities.find(e => e.role === r), nin = of('ninja'), sam = of('samurai'), civ = of('civilian');
const prop = (type, x, y) => { const p = { type, x, y, ...w.data.props[type] }; v.props = [p]; v.propGrid = {}; for (let i = Math.floor(x - p.r); i <= x + p.r; i++) for (let j = Math.floor(y - p.r); j <= y + p.r; j++) v.propGrid[i + ',' + j] = [p]; return p; };
v.buildings = [];
const put = (e, x, y) => Object.assign(e, { x, y, onRoof: false, speed: 0, events: [], noise: null, armedAt: -99 });
put(sam, 50, 50); sam.dir = { x: 1, y: 0 };
prop('bush', 58, 50);
for (const e of [nin, civ]) { put(e, 58, 50); t(`a bush hides a ${e.role} from 8 tiles`, !canSee(w, sam, e)); put(sam, 56, 50); t(`a ${e.role} in a bush is seen from 2 tiles`, canSee(w, sam, e)); put(sam, 50, 50); }
put(nin, 54, 50); t('beside a bush you are seen', canSee(w, sam, nin));
put(nin, 58, 50); nin.armedAt = w.time; t('a drawn sword gives a hidden ninja away', canSee(w, sam, nin));
const heard = (e, x, y, speed) => { put(e, x, y); e.speed = speed; updateNoise(w); return e.noise?.id ?? null; };
prop('brush', 58, 50); t('underbrush is noisy at a walk', heard(nin, 58, 50, 2) === 'underbrush'); t('standing still in it is silent', heard(nin, 58, 50, 0) === null); t('open ground is silent at a walk', heard(nin, 64, 50, 2) === null);
const r = v.river, by = r.bridges[0].y, wet = by + r.bridges[0].h / 2 + 3;
t('wading is loud', heard(nin, riverX(r, wet), wet, 2) === 'river'); t('the road bridge is dry', heard(nin, riverX(r, by), by, 2) === null);
prop('pine', 55, 50); t('a tree blocks sight', !lineClear(v, T, 50, 50, 60, 50));
put(nin, 60, 50); nin.loadout = [{ id: 'grapple', charges: 1, max: 1 }]; t('a grapple reaches a tall tree', useConsumable(w, nin, 'grapple') && nin.onRoof && nin.x === 55);
let rivers = 0; for (let i = 0; i < 60; i++) { const m = generateVillage('wilderness:r' + i, w.data, 2 + i % 7); if (!m.river) continue; rivers++;
  for (let k = 1; k < m.route.length; k++) for (let f = 0; f <= 1; f += 0.02) if (inRiver(m, m.route[k - 1].x + (m.route[k].x - m.route[k - 1].x) * f, m.route[k - 1].y + (m.route[k].y - m.route[k - 1].y) * f)) { t('the road stays dry on seed ' + i, false); f = 2; }
  if (m.buildings.some(b => Math.abs(b.walls[0] + b.walls[2] / 2 - m.river.x) < b.walls[2] / 2 + m.river.w / 2 + m.river.bend)) t('no house in the river on seed ' + i, false); }
t(`most small and large maps have a river (${rivers} of 60)`, rivers > 40);
process.exit(bad ? 1 : 0);
