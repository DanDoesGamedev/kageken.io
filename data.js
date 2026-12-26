// Data layer: loads data/*.json, resolves tunable references, validates.
// Pure functions (no DOM) so scripts/validate-data.mjs can import this file in Node.
export const FILES = ['units', 'noise', 'abilities', 'consumables', 'chunks', 'props', 'debug', 'bots', 'biomes'];
const DEBUG_EFFECTS = ['spawn', 'kill_nearest', 'heal', 'toggle', 'speed', 'route_jump', 'charges']; // keep in step with debug.js (#118)

// Any string value that names a tunables key is replaced by that value.
export function resolve(value, tunables) {
  if (typeof value === 'string') return value in tunables ? tunables[value] : value;
  if (Array.isArray(value)) return value.map(v => resolve(v, tunables));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, tunables)]));
  }
  return value;
}

export function validate(raw, tunables) {
  const errors = [];
  const ids = {};
  for (const f of FILES) {
    if (!Array.isArray(raw[f])) { errors.push(`${f}.json must be an array`); continue; }
    ids[f] = new Set();
    for (const row of raw[f]) {
      if (!row.id) errors.push(`${f}.json: row without id`);
      else if (ids[f].has(row.id)) errors.push(`${f}.json: duplicate id ${row.id}`);
      else ids[f].add(row.id);
    }
  }
  const has = (f, id) => ids[f]?.has(id);
  for (const u of raw.units ?? []) {
    for (const k of ['walk_noise', 'run_noise']) if (u[k] && !has('noise', u[k])) errors.push(`unit ${u.id}: unknown noise ${u[k]}`);
    for (const a of u.abilities ?? []) if (!has('abilities', a)) errors.push(`unit ${u.id}: unknown ability ${a}`);
    for (const s of u.loadout ?? []) if (!has('consumables', s.id)) errors.push(`unit ${u.id}: unknown consumable ${s.id}`);
  }
  // Fields that hold a number or a tunables key: a string here must exist in tunables.
  const NUM = new Set(['hp', 'regen_per_s', 'walk_speed', 'run_speed', 'sprint_speed', 'speed_mult', 'view_deg',
    'view_range', 'radius', 'duration', 'channel_s', 'base', 'per_ninja', 'cooldown_s', 'sword_show_s', 'body_r']);
  const walk = (v, where, key) => {
    if (typeof v === 'string' && NUM.has(key) && !(v in tunables)) errors.push(`${where}: unknown tunable ${v}`);
    else if (Array.isArray(v)) v.forEach(x => walk(x, where, key));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, `${where}.${k}`, k));
  };
  for (const f of FILES) for (const row of raw[f] ?? []) walk(row, `${f}.${row.id}`, '');
  const ANIMS = ['shout', 'order', 'ring', 'line', 'throw', 'puff']; // #61: every ability and consumable has an animation row
  for (const f of ['abilities', 'consumables']) for (const r of raw[f] ?? []) if (!ANIMS.includes(r.anim?.kind)) errors.push(`${f}.${r.id}: anim.kind must be one of ${ANIMS.join(', ')}`);
  for (const u of raw.units ?? []) if (!['circle', 'square', 'diamond'].includes(u.shape)) errors.push(`unit ${u.id}: shape must be circle, square or diamond (#165)`);
  for (const f of ['abilities', 'consumables']) for (const r of raw[f] ?? []) for (const k of ['desc', 'use']) if (typeof r[k] !== 'string' || !r[k]) errors.push(`${f}.${r.id}: needs a ${k} string (#166 tooltip)`);
  for (const r of raw.consumables ?? []) for (const k of r.clears ?? []) if (!['mark', 'ping', 'reveal'].includes(k)) errors.push(`consumables.${r.id}: unknown clears '${k}'`); // #177
  for (const f of ['abilities', 'consumables']) for (const r of raw[f] ?? []) { // #172: switchable and tunable as data
    if ('enabled' in r && typeof r.enabled !== 'boolean') errors.push(`${f}.${r.id}: enabled must be true or false`);
    if ('charges' in r && !(Number.isInteger(r.charges) && r.charges >= 0)) errors.push(`${f}.${r.id}: charges must be a whole number`);
  }
  for (const r of raw.debug ?? []) { if (!DEBUG_EFFECTS.includes(r.effect)) errors.push(`debug.${r.id}: unknown effect ${r.effect}`); if (typeof r.label !== 'string') errors.push(`debug.${r.id}: needs a label`); }
  for (const r of raw.bots ?? []) { // #23 bot tiers: flags plus tunables this tier overrides for its own decisions
    for (const k of ['label', 'desc']) if (typeof r[k] !== 'string' || !r[k]) errors.push(`bots.${r.id}: needs a ${k} string`);
    if (!(r.remembers_s >= 0)) errors.push(`bots.${r.id}: remembers_s must be 0 or more`);
    for (const [k, v] of Object.entries(r.set ?? {})) if (!(k in tunables) || typeof v !== typeof tunables[k]) errors.push(`bots.${r.id}.set.${k}: must be an existing tunable of the same type`);
  }
  for (const b of raw.biomes ?? []) { // #30 map types: chunks name the biomes they belong to; `set` overrides tunables for building and filling the map
    for (const k of ['name', 'desc', 'ground', 'road', 'roof']) if (typeof b[k] !== 'string' || !b[k]) errors.push(`biomes.${b.id}: needs a ${k} string`);
    for (const k of ['house_chance', 'inner_houses']) if (k in b && !(b[k] >= 0 && b[k] <= 1)) errors.push(`biomes.${b.id}: ${k} must be 0 to 1`);
    if (!(b.weight > 0)) errors.push(`biomes.${b.id}: weight must be above 0`);
    for (const [k, v] of Object.entries(b.set ?? {})) if (!(k in tunables) || typeof v !== typeof tunables[k]) errors.push(`biomes.${b.id}.set.${k}: must be an existing tunable of the same type`);
    if ('target_hp_mult' in b && !(b.target_hp_mult > 0)) errors.push(`biomes.${b.id}: target_hp_mult must be above 0`);
    if ('river_width' in b && !(b.river_width > 0)) errors.push(`biomes.${b.id}: river_width must be above 0`);
    for (const k of Object.keys(b.props ?? {})) if (!has('props', k)) errors.push(`biomes.${b.id}: unknown prop ${k}`);
    const own = (raw.chunks ?? []).filter(c => (c.biomes ?? ['village']).includes(b.id)), sides = own.map(c => c.kind === 'building' ? c.side : c.kind);
    for (const k of ['n', 's', 'filler']) if (!sides.includes(k)) errors.push(`biomes.${b.id}: needs at least one ${k === 'filler' ? 'filler chunk' : `house for side ${k}`}`);
  }
  for (const c of raw.chunks ?? []) for (const id of c.biomes ?? []) if (!has('biomes', id)) errors.push(`chunk ${c.id}: unknown biome ${id}`);
  for (const r of raw.props ?? []) { if (!(r.r > 0)) errors.push(`props.${r.id}: needs r > 0`); if (typeof r.style !== 'string') errors.push(`props.${r.id}: needs a style`); if (r.noise && !has('noise', r.noise)) errors.push(`props.${r.id}: unknown noise ${r.noise}`); }
  for (const c of raw.chunks ?? []) {
    for (const p of c.props ?? []) if (!has('props', p.type)) errors.push(`chunk ${c.id}: unknown prop ${p.type}`);
    if (!Array.isArray(c.size) || c.size[0] !== tunables.chunk_size || c.size[1] !== tunables.chunk_size) errors.push(`chunk ${c.id}: size must be chunk_size square`);
    for (const d of c.doors ?? []) if (d.x < 0 || d.y < 0 || d.x >= c.size[0] || d.y >= c.size[1]) errors.push(`chunk ${c.id}: door outside chunk`);
    if (c.kind !== 'building') continue; // #93 house presets
    const [lo, hi] = c.door_count ?? [];
    if (!(Number.isInteger(lo) && Number.isInteger(hi) && lo >= 1 && lo <= hi && hi <= c.doors.length)) errors.push(`chunk ${c.id}: door_count must be [min, max] with 1 <= min <= max <= ${c.doors.length} doors`);
    if (!Array.isArray(c.windows)) errors.push(`chunk ${c.id}: needs a windows list`);
    const [x0, y0, w, h] = c.walls;
    for (const p of c.windows ?? []) {
      const edgeX = p.x === x0 || p.x === x0 + w - 1, edgeY = p.y === y0 || p.y === y0 + h - 1;
      if (edgeX === edgeY || p.x < x0 || p.y < y0 || p.x >= x0 + w || p.y >= y0 + h) errors.push(`chunk ${c.id}: window ${p.x},${p.y} must sit on a wall, not a corner`);
      if (c.doors.some(d => d.y === p.y && Math.abs(d.x - (p.x + 0.5)) < 2)) errors.push(`chunk ${c.id}: window ${p.x},${p.y} overlaps a door`);
    }
  }
  return errors;
}

// Resolve every file's rows against the tunables. `tunables` is kept by identity (modules hold it), so overrides mutate it in place (#173).
export function build(raw, tunables) {
  const byId = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, tunables)]));
  return { tunables, units: byId(raw.units), noise: byId(raw.noise), abilities: byId(raw.abilities),
           consumables: byId(raw.consumables), chunks: byId(raw.chunks), props: byId(raw.props), debug: byId(raw.debug), bots: byId(raw.bots), biomes: byId(raw.biomes) };
}

export async function loadData(base = 'data/') {
  const get = async n => (await fetch(`${base}${n}.json`)).json();
  const tunables = await get('tunables');
  const raw = {};
  for (const f of FILES) raw[f] = await get(f);
  const errors = validate(raw, tunables);
  if (errors.length) throw new Error('Data errors:\n' + errors.join('\n'));
  const data = build(raw, tunables);
  Object.defineProperty(data, 'base', { value: { tunables: structuredClone(tunables), raw }, enumerable: false }); // defaults, for overrides and reset (#173)
  return data;
}

// #173 advanced options: a JSON object { tunables: {key: value}, abilities: {id: {field: value}}, consumables: {id: {field: value}} }.
// Only keys that already exist, with the same type, are accepted; numbers must be finite and within +-10000. Returns a list of error strings (empty = OK).
const LIMIT = 10000, SECTIONS = ['tunables', 'abilities', 'consumables'];
const sameKind = (old, v, tunables) => typeof old === typeof v || (typeof old === 'string' && old in tunables && typeof v === 'number'); // a row field that names a tunable may be set to a number
function checkValue(where, old, v, tunables, errors) {
  if (Array.isArray(old)) { if (!Array.isArray(v) || v.length !== old.length || !v.every((x, i) => typeof x === typeof old[i])) errors.push(`${where}: must be a list of ${old.length} ${typeof old[0]}s`); else v.forEach(x => typeof x === 'number' && !(Math.abs(x) <= LIMIT) && errors.push(`${where}: ${x} out of range`)); return; }
  if (old === null || typeof old === 'object') { errors.push(`${where}: this value cannot be edited here`); return; }
  if (!sameKind(old, v, tunables)) { errors.push(`${where}: expected ${typeof old}, got ${typeof v}`); return; }
  if (typeof v === 'number' && !(Math.abs(v) <= LIMIT)) errors.push(`${where}: ${v} out of range (+-${LIMIT})`);
}
export function validateOverrides(o, data) {
  const errors = [], base = data.base;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['Options must be a JSON object'];
  for (const [sec, body] of Object.entries(o)) {
    if (!SECTIONS.includes(sec)) { errors.push(`unknown section "${sec}" (use ${SECTIONS.join(', ')})`); continue; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) { errors.push(`${sec}: must be an object`); continue; }
    if (sec === 'tunables') { for (const [k, v] of Object.entries(body)) k in base.tunables ? checkValue(`tunables.${k}`, base.tunables[k], v, base.tunables, errors) : errors.push(`tunables.${k}: unknown key`); continue; }
    for (const [id, fields] of Object.entries(body)) {
      const row = base.raw[sec].find(r => r.id === id);
      if (!row) { errors.push(`${sec}.${id}: unknown id`); continue; }
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) { errors.push(`${sec}.${id}: must be an object`); continue; }
      for (const [k, v] of Object.entries(fields)) k === 'id' ? errors.push(`${sec}.${id}.id: cannot change`) : k in row ? checkValue(`${sec}.${id}.${k}`, row[k], v, base.tunables, errors) : errors.push(`${sec}.${id}.${k}: unknown field`);
    }
  }
  return errors;
}
// Reset to the defaults, apply `o` (already validated), rebuild the resolved rows in place. Returns errors from the full data check (empty = applied).
export function applyOverrides(data, o = {}) {
  const base = data.base, T = data.tunables, rows = structuredClone(base.raw), next = { ...structuredClone(base.tunables), ...(o.tunables ?? {}) };
  for (const sec of ['abilities', 'consumables']) for (const [id, fields] of Object.entries(o[sec] ?? {})) Object.assign(rows[sec].find(r => r.id === id), fields);
  const errors = validate(rows, next); if (errors.length) return errors;
  for (const k of Object.keys(T)) delete T[k]; Object.assign(T, next);
  Object.assign(data, build(rows, T));
  return [];
}

// Fingerprint of the content files. Online, host and joiner must match: both build the village from the seed and these rows (#17).
export function dataVersion(data) {
  let h = 2166136261; const s = JSON.stringify(data); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
