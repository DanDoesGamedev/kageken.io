// Input: keyboard + mouse (desktop) and touch (mobile). No game logic; game.js reads the state.
// Touch: the left half of the screen is a stick for moving (past the ring: run), the right half one for looking and aiming; a quick swipe on the right strikes that way.
// One tap on a button (Direct target: then tap where); pinch zooms. Desktop: WASD/arrows, Shift run, the mouse points, click, Space or F attack, 1-9 slots, E interact (climb or drop; touch button), wheel or PgUp / PgDn zoom.
export function createInput(canvas, T, toWorld) {
  const keys = new Set();
  const inp = { x: 0, y: 0, run: false, joy: null, eye: null, mouse: null, touch: false, selected: null, slots: [], _attack: null, _tap: null, _poke: false, _interact: false, _slotCb: null, zoom: 1, zoomAt: -Infinity };
  // Zoom: 1 is the default view, bigger is closer. Only the camera changes; who may be seen is decided elsewhere.
  inp.setZoom = z => { inp.zoom = Math.max(T.zoom_min, Math.min(T.zoom_max, Number.isFinite(z) ? z : 1)); };
  const zoomBy = f => { inp.setZoom(inp.zoom * f); inp.zoomAt = performance.now(); inp.onZoom?.(inp.zoom); };
  const bar = document.getElementById('bar');

  const tip = document.getElementById('tip'), TIP_LONG_MS = 450, TIP_HOVER_MS = 250;
  const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  function showTip(b, s) {
    if (!tip || !s.tip) return; const [name, ...rest] = s.tip();
    tip.innerHTML = `<b>${esc(name)}</b>` + rest.map(l => `<span>${esc(l)}</span>`).join(''); tip.hidden = false;
    const r = b.getBoundingClientRect(), w = tip.offsetWidth, m = 8;
    tip.style.left = Math.max(m, Math.min(innerWidth - w - m, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.bottom = (innerHeight - r.top + 8) + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }
  inp.setSlots = slots => { hideTip();
    inp.slots = slots; bar.innerHTML = ''; const rows = slots.length > 8 ? 2 : 1; document.documentElement.style.setProperty('--n', Math.ceil(slots.length / rows)); document.documentElement.style.setProperty('--rows', rows); // #168: slot size depends on the count
    let n = 0;
    slots.forEach(s => {
      const b = document.createElement('button');
      b.dataset.id = s.id; b.innerHTML = `<span class="ico">${s.icon ?? s.label[0]}</span><span class="lbl">${s.label}</span><span class="key">${s.key ?? ++n}</span><span class="cd"></span><span class="pips"></span><span class="fill"></span>`;
      // #166 tooltip: hover (mouse) or long-press (touch). Touch fires on release so a long-press only shows the tip.
      b.addEventListener('pointerdown', e => { e.preventDefault();
        if (e.pointerType === 'mouse') { inp.pick(s.id); return; }
        b._long = false; clearTimeout(b._t); b._t = setTimeout(() => { b._long = true; showTip(b, s); }, TIP_LONG_MS); });
      b.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') return; clearTimeout(b._t); if (!b._long) inp.pick(s.id); hideTip(); });
      b.addEventListener('pointercancel', () => { clearTimeout(b._t); hideTip(); });
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(b._t); b._t = setTimeout(() => showTip(b, s), TIP_HOVER_MS); } });
      b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { clearTimeout(b._t); hideTip(); } });
      bar.appendChild(b);
    });
    refresh();
  };
  // Selecting a slot: abilities with no target fire instantly via callback; others wait for a target tap.
  inp.pick = id => {
    const s = inp.slots.find(x => x.id === id); if (!s) return;
    if (!s.needsTarget) { inp.selected = null; inp._slotCb?.(s, null); }
    else inp.selected = inp.selected === id ? null : id;
    refresh();
  };
  inp.clearSelection = () => { inp.selected = null; refresh(); };
  inp.onSlot = cb => { inp._slotCb = cb; };
  inp.slotState = (id, text, ready, frac = 0, pips = null) => { const b = bar.querySelector(`[data-id="${id}"]`); if (b) { b.querySelector('.cd').textContent = text ?? '';
    if (pips) { const el = b.querySelector('.pips'), key = pips.n + '/' + pips.max; if (el.dataset.k !== key) { el.dataset.k = key; el.innerHTML = Array.from({ length: pips.max }, (_, i) => `<i class="${i < pips.n ? 'on' : ''}"></i>`).join(''); } } // #256 one pip per charge: filled = left, hollow = used
 b.classList.toggle('off', !ready); b.style.setProperty('--f', frac); } };
  // #196: a selected slot lifts, pulses and gets a tick, and a hint above the bar says what to do next.
  const hint = document.getElementById('selhint');
  const routeTop = () => { const y = document.getElementById('route')?.getBoundingClientRect().top; return y > innerHeight / 2 ? y : Infinity; }; // held sideways, a phone has the route bar at the top
  function refresh() {
    for (const b of bar.children) b.classList.toggle('sel', b.dataset.id === inp.selected);
    const s = inp.slots.find(x => x.id === inp.selected);
    if (hint) { hint.hidden = !s; if (s) { const touch = matchMedia('(pointer: coarse)').matches;
      hint.innerHTML = `<span class="chip">${esc(s.label)} ✓</span><span class="do">${touch ? 'Tap' : 'Click'} ${esc(s.aim ?? 'a target')}</span><span class="undo">${touch ? 'Tap the icon again' : 'Esc'} to cancel</span>`;
      hint.style.bottom = (innerHeight - Math.min(bar.getBoundingClientRect().top, routeTop()) + 42) + 'px'; } }
  }

  inp.consumeAttack = () => { const a = inp._attack; inp._attack = null; return a; };
  inp.consumePoke = () => { const a = inp._poke; inp._poke = false; return a; }; // a plain tap: next person to watch, once you are out
  inp.consumeTap = () => { const a = inp._tap; inp._tap = null; return a; };
  inp.consumeInteract = () => { const a = inp._interact; inp._interact = false; return a; };
  // Touch interact button: shown only while an action is available (game.js passes the action id or null).
  const ib = document.getElementById('interact');
  inp.setInteract = act => { ib.hidden = !act; ib.textContent = act === 'drop' ? 'Jump down' : act === 'climb' ? 'Climb' : ''; ib.title = act === 'drop' ? 'Jump down from the roof. The landing makes noise.' : act === 'climb' ? 'Climb the ladder to the roof' : ''; }; // #200: 'Drop' read like an item action
  ib.addEventListener('pointerdown', e => { e.preventDefault(); inp._interact = true; });

  // ---- keyboard ----
  // Physical keys (e.code) so Shift+1 and non-QWERTY layouts work. Ignored while typing in a field or while a menu/settings overlay is open.
  const CODES = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyE: 'e', KeyF: 'f', KeyQ: 'q', ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright', ShiftLeft: 'shift', ShiftRight: 'shift', Space: ' ', Escape: 'escape' };
  const keyOf = e => CODES[e.code] ?? (/^(Digit|Numpad)[1-9]$/.test(e.code) ? e.code.slice(-1) : e.key.toLowerCase());
  const blocked = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName) || !document.getElementById('overlay')?.hidden;
  addEventListener('keydown', e => {
    if (blocked(e)) return;
    const k = keyOf(e);
    if (k === 'pageup' || k === 'pagedown') { e.preventDefault(); zoomBy(k === 'pageup' ? T.zoom_step : 1 / T.zoom_step); return; } // holding the key keeps zooming
    if (e.repeat) { if (k === ' ') e.preventDefault(); return; }
    keys.add(k);
    if (k === 'e') inp._interact = true;
    if (k === ' ') { inp._attack = { aim: null }; e.preventDefault(); } // Space attacks; preventDefault stops page scroll / focused-button click
    if (k === 'f') inp._attack = { aim: null };
    const keyed = inp.slots.find(s => s.key && s.id !== 'attack' && s.key.toLowerCase() === k); if (keyed) inp.pick(keyed.id); // slots may name their own key
    const numbered = inp.slots.filter(s => !s.key); // slots with their own key (Attack: Space) are not on the digits
    if (/^[1-9]$/.test(k) && numbered[+k - 1]) inp.pick(numbered[+k - 1].id);
    if (k === 'escape') { inp.selected = null; refresh(); }
  });
  addEventListener('keyup', e => keys.delete(keyOf(e)));
  addEventListener('blur', () => keys.clear());

  // ---- mouse ----
  // Where the mouse points, in screen px; null until it has moved, so a keyboard-only player faces the way they walk.
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { inp.mouse = { x: e.clientX, y: e.clientY }; inp.touch = false; } });
  canvas.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    const w = toWorld(e.clientX, e.clientY);
    if (inp.selected) { inp._tap = { ...w, slot: inp.selected }; inp.selected = null; refresh(); }
    else inp._attack = { aim: w };
  });
  canvas.addEventListener('wheel', e => { e.preventDefault(); const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1); zoomBy(T.zoom_step ** (-Math.max(-200, Math.min(200, px)) / 100)); }, { passive: false }); // one mouse notch (about 100 px) = one step
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // ---- touch ----
  let joyId = null, eyeId = null, down = new Map(), pinch = null; // pinch = { a, b: touch ids, d: last distance in px }
  const apart = p => { const [a, b] = [down.get(p.a), down.get(p.b)]; return Math.hypot(a.cx - b.cx, a.cy - b.cy); }, left = x => x < innerWidth / 2;
  const when = e => e.timeStamp ?? performance.now(); // when the finger moved, not when a busy page got round to it: a swipe stays a swipe at a low frame rate
  inp.touch = matchMedia('(pointer: coarse)').matches;
  // Where the two sticks wait, in screen px: low in each half, clear of the buttons.
  inp.rests = () => { const r = T.touch_run_px, top = Math.min(bar.getBoundingClientRect().top || innerHeight, innerHeight), wide = innerWidth > innerHeight, y = Math.min(innerHeight - r - 40, wide ? Infinity : top - r - 44), x = Math.max(r + 22, innerWidth * (wide ? 0.13 : 0.2)); return { move: { x, y }, look: { x: innerWidth - x, y: wide ? Math.min(y, top - r - 14) : y } }; };
  // Two fingers close together, the second landing before the first has moved, are a pinch. One thumb on each side is two sticks.
  const maybePinch = id => {
    const o = [...down].find(([k]) => k !== id); if (pinch || inp.selected || down.size !== 2 || !o) return;
    const d = o[1], n = down.get(id); if (Math.hypot(d.cx - d.x, d.cy - d.y) > T.touch_deadzone_px || (left(d.x) !== left(n.x) && Math.hypot(n.x - d.x, n.y - d.y) > T.touch_pinch_px)) return;
    pinch = { a: o[0], b: id }; pinch.d = apart(pinch); joyId = eyeId = null; inp.joy = inp.eye = null; for (const t of down.values()) t.used = true;
  };
  canvas.addEventListener('touchstart', e => {
    e.preventDefault(); inp.touch = true; inp.mouse = null;
    for (const t of e.changedTouches) {
      down.set(t.identifier, { x: t.clientX, y: t.clientY, cx: t.clientX, cy: t.clientY, t: when(e) }); maybePinch(t.identifier); if (pinch) continue;
      if (inp.selected) continue; const s = { ox: t.clientX, oy: t.clientY, px: t.clientX, py: t.clientY };
      if (left(t.clientX)) { if (joyId === null) { joyId = t.identifier; inp.joy = s; } } else if (eyeId === null) { eyeId = t.identifier; inp.eye = s; }
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const d = down.get(t.identifier); if (d) { d.cx = t.clientX; d.cy = t.clientY; }
      for (const [id, s] of [[joyId, inp.joy], [eyeId, inp.eye]]) if (t.identifier === id && s) { s.px = t.clientX; s.py = t.clientY; }
    }
    if (pinch) { const n = apart(pinch); if (n > 0 && pinch.d > 0 && n !== pinch.d) zoomBy(n / pinch.d); pinch.d = n; }
  }, { passive: false });
  const end = e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const d = down.get(t.identifier); down.delete(t.identifier); if (pinch && (t.identifier === pinch.a || t.identifier === pinch.b)) pinch = null;
      if (t.identifier === joyId) { joyId = null; inp.joy = null; } const right = t.identifier === eyeId; if (right) { eyeId = null; inp.eye = null; }
      if (!d || d.used) continue; // a finger that pinched never taps
      const ms = when(e) - d.t, dx = t.clientX - d.x, dy = t.clientY - d.y, moved = Math.hypot(dx, dy);
      if (right && e.type !== 'touchcancel' && ms < T.touch_flick_ms && moved >= T.touch_flick_px) { inp._attack = { aim: null, way: { x: dx / moved, y: dy / moved } }; continue; } // a quick swipe on the right: strike that way
      if (moved >= 14 || ms >= 250) continue;
      if (inp.selected) { inp._tap = { ...toWorld(t.clientX, t.clientY), slot: inp.selected }; inp.selected = null; refresh(); } else inp._poke = true;
    }
  };
  canvas.addEventListener('touchend', end, { passive: false });
  canvas.addEventListener('touchcancel', end, { passive: false });

  // Called once per frame: merges keyboard and joystick into x, y, run.
  inp.poll = () => {
    const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const ky = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    inp.x = kx; inp.y = ky; inp.run = keys.has('shift');
    if (inp.joy) {
      const dx = inp.joy.px - inp.joy.ox, dy = inp.joy.py - inp.joy.oy, m = Math.hypot(dx, dy);
      if (m > T.touch_deadzone_px) { inp.x = dx / m; inp.y = dy / m; inp.run = m > T.touch_run_px; }
    }
    const s = inp.eye, ex = s ? s.px - s.ox : 0, ey = s ? s.py - s.oy : 0, em = Math.hypot(ex, ey); inp.look = em > T.touch_deadzone_px ? { x: ex / em, y: ey / em } : null; // the right stick, as a direction on screen
    return inp;
  };
  return inp;
}
