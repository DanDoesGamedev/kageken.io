// Data layer: loads data/*.json, resolves tunable references, validates.
// Pure functions (no DOM) so scripts/validate-data.mjs can import this file in Node.
export const FILES = ['units', 'noise', 'abilities', 'consumables', 'chunks', 'debug'];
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
  for (const c of raw.chunks ?? []) {
    if (!Array.isArray(c.size) || c.size[0] !== tunables.chunk_size || c.size[1] !== tunables.chunk_size) errors.push(`chunk ${c.id}: size must be chunk_size square`);
    for (const d of c.doors ?? []) if (d.x < 0 || d.y < 0 || d.x >= c.size[0] || d.y >= c.size[1]) errors.push(`chunk ${c.id}: door outside chunk`);
  }
  return errors;
}

export async function loadData(base = 'data/') {
  const get = async n => (await fetch(`${base}${n}.json`)).json();
  const tunables = await get('tunables');
  const raw = {};
  for (const f of FILES) raw[f] = await get(f);
  const errors = validate(raw, tunables);
  if (errors.length) throw new Error('Data errors:\n' + errors.join('\n'));
  const byId = rows => Object.fromEntries(rows.map(r => [r.id, resolve(r, tunables)]));
  return { tunables, units: byId(raw.units), noise: byId(raw.noise), abilities: byId(raw.abilities),
           consumables: byId(raw.consumables), chunks: byId(raw.chunks), debug: byId(raw.debug) };
}
