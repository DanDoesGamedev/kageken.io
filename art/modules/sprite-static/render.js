// sprite-static: single image, procedural motion. State is read from the entity; the module never changes game state.
// FX are only spawned for entities that get drawn, so fog of war hides particles from units the viewer cannot see.
export function create({ cfg, motion: M, images, fx, T }) {
  const mem = new WeakMap(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function stateOf(world, e, s, spd) {
    const t = world.time;
    if (e.channel) return 'channel';
    if (e.attackUntil > t) return 'attack';
    if (t - s.hitT < (M.states.hit?.dur ?? 0.25)) return 'hit';
    if (e.cowerUntil > t) return 'cower';
    if (e.ai?.state === 'flee') return 'flee';
    if (e.sprinting) return 'sprint';
    if (spd > (e.unit?.walk_speed ?? 4) * (M.run_mult ?? 1.25)) return 'run';
    return spd > 0.1 ? 'walk' : 'idle';
  }

  function drawEntity(ctx, world, e, outline, dt, id) {
    const img = images[id], sp = cfg.sprites[id];
    if (!img || outline) return false;   // smoke shows outlines only: caller draws its outline shape
    const t = world.time;
    let s = mem.get(e);
    if (!s || t - s.t > 0.3) s = { ph: 0, x: e.x, y: e.y, hp: e.hp, atk: e.attackUntil ?? 0, roof: e.onRoof, hitT: -9, run: 0, acc: {} };
    s.t = t;
    let moved = Math.hypot(e.x - s.x, e.y - s.y); if (moved > 3) moved = 0;   // teleport (grapple): no stride
    const spd = dt > 0 ? moved / dt : 0, dir = e.dir ?? { x: 1, y: 0 };
    if (e.hp < s.hp - 0.01) { s.hitT = t; fx.emit(M.events?.hit, e.x, e.y, { dir }); }
    if (e.attackUntil > t && e.attackUntil !== s.atk) fx.emit(M.events?.attack, e.x, e.y, { dir });
    if (s.roof && !e.onRoof) fx.emit(M.events?.land, e.x, e.y);
    const state = stateOf(world, e, s, spd), P = M.states[state] ?? {};
    // Effort: continuous running builds sweat.
    s.run = state === 'run' || state === 'sprint' || state === 'flee' ? s.run + dt : Math.max(0, s.run - dt * 2);
    const every = (key, period, fn) => { s.acc[key] = (s.acc[key] ?? 0) + dt; if (s.acc[key] >= period) { s.acc[key] = 0; fn(); } };
    for (const em of M.emit?.[state] ?? []) every(state + em.fx, em.every, () => fx.emit(em.fx, e.x, e.y, { dir }));
    if (M.sweat && s.run > M.sweat.after_s) every('sweat', M.sweat.every, () => fx.emit(M.sweat.fx, e.x, e.y, { dir }));

    // Pose: squash/stretch, hop, tilt, shake. Volume roughly preserved (wider = shorter).
    let sx = 1, sy = 1, rot = 0, ox = 0, oy = 0;
    if (P.freq) { s.ph += moved * P.freq * 2 * Math.PI; const w = Math.sin(s.ph); oy -= Math.abs(w) * (P.bob ?? 0); sy += Math.sin(2 * s.ph) * (P.squash ?? 0); rot += w * (P.tilt ?? 0); sx -= (sy - 1) * 0.5; }
    else if (P.breathe) sy += Math.sin(t * (P.rate ?? 1.2) * 2 * Math.PI) * P.breathe;
    if (P.lean) rot += P.lean * dir.x;
    if (P.stretch && state !== 'attack') { sx += P.stretch; sy -= P.stretch * 0.5; }
    if (state === 'attack') { const k = Math.sin(Math.PI * clamp(1 - (e.attackUntil - t) / T.attack_flash_s, 0, 1)); sx += P.stretch * k; sy -= P.squash * k * 0.5; rot += P.lean * k * dir.x; }
    if (state === 'hit') { const k = 1 - (t - s.hitT) / P.dur; sx += P.squash * k; sy -= P.squash * k; ox += Math.sin(t * 80) * P.shake * k; }
    if (state === 'cower') { sx *= P.scale; sy *= P.scale; ox += Math.sin(t * P.rate) * P.shake; }
    if (state === 'channel') { const k = Math.sin(t * P.rate) * P.pulse; sx += k; sy -= k; }

    s.x = e.x; s.y = e.y; s.hp = e.hp; s.atk = e.attackUntil ?? 0; s.roof = e.onRoof; mem.set(e, s);

    const feetY = e.y + 0.4, h = sp.height, w = h * img.naturalWidth / img.naturalHeight, flip = sp.mirror !== false && dir.x < 0 ? -1 : 1;
    ctx.save();
    ctx.globalAlpha = T.art_shadow_alpha ?? 0.18; ctx.fillStyle = T.ink; ctx.beginPath(); ctx.ellipse(e.x, feetY, 0.5, 0.2, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate(e.x + ox, feetY + oy); ctx.rotate(rot); ctx.scale(flip * sx, sy);
    ctx.drawImage(img, -w * sp.anchor[0], -h * sp.anchor[1], w, h);
    ctx.restore();
    return true;
  }

  return { drawEntity };
}
