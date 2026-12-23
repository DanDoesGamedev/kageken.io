// Who hears whom, for text chat (#22) and voice (#21). Pure (no DOM).
// Range 12; samurai speak and hear at 24. Speech marks a samurai to ninja for a moment; ninja speech never marks anyone (noise.js).
const isSamurai = e => e.role === 'samurai';
export const speechRange = (T, a, b) => isSamurai(a) || isSamurai(b) ? T.samurai_voice_range : T.voice_range;

// How well `ear` hears `mouth`, 0..1. `view` = who the listener's camera follows (itself while alive). Once a round is decided everyone hears everyone.
// The dead hear the living around the person they watch, and all the other dead. The living never hear the dead.
export function hearing(world, ear, view, mouth) {
  if (ear === mouth) return 0;
  if (world.winner || (!ear.alive && !mouth.alive)) return 1;
  if (!mouth.alive) return 0;
  const T = world.T, r = speechRange(T, ear.alive ? ear : view, mouth), d = Math.hypot(view.x - mouth.x, view.y - mouth.y);
  return d > r ? 0 : Math.min(1, (1 - d / r) / (1 - T.voice_full_frac)); // full volume close by, fading to nothing at the edge of the range
}

// Talking makes noise for `s` seconds. Kept apart from footsteps and fighting, so talking never hides a louder noise.
export const speak = (world, e, s) => { if (e.alive) e.speech = { until: Math.max(e.speech?.until ?? 0, world.time + s) }; };

// Chat text: one line, no control characters, at most chat_max_len long. '' = nothing to send.
export const cleanText = (T, s) => typeof s === 'string' ? s.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, T.chat_max_len) : '';
