// Pure helpers (no DOM) so Node scripts and tests can import them.
// Load order: .core (base) -> selected modules (art.json order) -> .game (this game's overrides). Later wins.
// This differs from SDDM stacks (autoload beats task stacks): here the game's overrides must beat module defaults.
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

export function deepMerge(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v;
  return out;
}

export const loadOrder = selected => ['.core', ...selected.filter(n => n !== '.core' && n !== '.game'), '.game'];

// files: { moduleName: { motion?, fx? } } -> merged presets, following `order`.
export function mergePresets(files, order) {
  const out = { motion: {}, fx: {} };
  for (const n of order) for (const k of Object.keys(out)) if (files[n]?.[k]) out[k] = deepMerge(out[k], files[n][k]);
  return out;
}

// First `match` rule whose `when` fields all equal the entity's wins. `{look}` in a sprite id becomes e.look.
export function pickSprite(group, e) {
  for (const r of group.match ?? []) {
    if (Object.entries(r.when ?? {}).every(([k, v]) => e[k] === v)) return r.sprite.replace('{look}', e.look ?? 0);
  }
  return null;
}

// Checks art/art.json. exists(path) -> bool; installed(name) -> bool; looks = number of civilian looks.
export function validateArt(cfg, { exists, installed, looks }) {
  const errors = [];
  if (!Array.isArray(cfg.modules)) errors.push('art.json: modules must be an array');
  for (const m of cfg.modules ?? []) if (!installed(m)) errors.push(`art.json: module ${m} not installed (node scripts/art.mjs add ${m})`);
  for (const [gname, g] of Object.entries(cfg.groups ?? {})) {
    if (!(cfg.modules ?? []).includes(g.module)) errors.push(`group ${gname}: module ${g.module} not listed in modules`);
    for (const [id, s] of Object.entries(g.sprites ?? {})) {
      if (!s.file || !exists(s.file)) errors.push(`group ${gname}: sprite ${id}: missing file ${s.file}`);
      if (!(s.height > 0)) errors.push(`group ${gname}: sprite ${id}: height must be > 0`);
      if (!Array.isArray(s.anchor) || s.anchor.length !== 2) errors.push(`group ${gname}: sprite ${id}: anchor must be [x, y]`);
    }
    for (const r of g.match ?? []) {
      const ids = r.sprite.includes('{look}') ? Array.from({ length: looks }, (_, i) => r.sprite.replace('{look}', i)) : [r.sprite];
      for (const id of ids) if (!g.sprites?.[id]) errors.push(`group ${gname}: match rule names unknown sprite ${id}`);
    }
  }
  return errors;
}
