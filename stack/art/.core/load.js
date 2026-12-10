// Browser loader. loadArt(T) reads art/art.json, merges module presets in load order, preloads images, and returns
// an `art` object the renderer calls. A missing image makes drawEntity return false, so the caller draws its fallback shape.
import { loadOrder, mergePresets, pickSprite } from './resolve.js';
import { createFx } from './fx.js';

const getJson = async url => { try { const r = await fetch(url); return r.ok ? r.json() : null; } catch { return null; } };
const loadImage = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

export async function loadArt(T, base = 'art/') {
  const cfg = await getJson(base + 'art.json');
  if (!cfg) return null;
  const order = loadOrder(cfg.modules ?? []);
  const files = {};
  for (const n of order) { // each module.json lists its preset files ("presets": ["motion", "fx"]), so nothing is probed blindly
    const meta = await getJson(`${base}modules/${n}/module.json`); files[n] = {};
    for (const k of meta?.presets ?? []) files[n][k] = await getJson(`${base}modules/${n}/${k}.json`);
  }
  const presets = mergePresets(files, order);
  const fx = createFx(presets.fx, T);
  const groups = {};
  for (const [gname, g] of Object.entries(cfg.groups ?? {})) {
    const images = {};
    await Promise.all(Object.entries(g.sprites ?? {}).map(async ([id, s]) => { images[id] = await loadImage(s.file); }));
    const mod = await import(`./../${g.module}/render.js`);
    groups[gname] = { cfg: g, renderer: mod.create({ cfg: g, motion: presets.motion, images, fx, T }) };
  }
  let last = null, dt = 0;
  return {
    // Once per frame, before drawing units: advances particles.
    begin(world) {
      dt = last === null || world.time < last ? 0 : Math.min(world.time - last, 0.1);
      if (last !== null && world.time < last) fx.clear();
      last = world.time; fx.update(dt);
    },
    drawEntity(ctx, world, e, outline = false) {
      const g = groups.units; if (!g) return false;
      const id = pickSprite(g.cfg, e);
      return !!id && g.renderer.drawEntity(ctx, world, e, outline, dt, id);
    },
    drawFx: ctx => fx.draw(ctx),
    reset() { fx.clear(); last = null; },
  };
}
