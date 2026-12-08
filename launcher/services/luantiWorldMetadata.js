// Luanti 5.18.1 v7 metadata writer allowlist; no arbitrary settings passthrough.
const { TextDecoder } = require('node:util');
const TYPES = Object.freeze({
  "mg_name": "set",
  "seed": "setU64",
  "water_level": "setS16",
  "mapgen_limit": "setS16",
  "mg_flags": "setFlagStr",
  "chunksize": "setV3F",
  "mgv7_spflags": "setFlagStr",
  "mgv7_mount_zero_level": "setS16",
  "mgv7_floatland_ymin": "setS16",
  "mgv7_floatland_ymax": "setS16",
  "mgv7_floatland_taper": "setS16",
  "mgv7_float_taper_exp": "setFloat",
  "mgv7_floatland_density": "setFloat",
  "mgv7_floatland_ywater": "setS16",
  "mgv7_cave_width": "setFloat",
  "mgv7_large_cave_depth": "setS16",
  "mgv7_small_cave_num_min": "setU16",
  "mgv7_small_cave_num_max": "setU16",
  "mgv7_large_cave_num_min": "setU16",
  "mgv7_large_cave_num_max": "setU16",
  "mgv7_large_cave_flooded": "setFloat",
  "mgv7_cavern_limit": "setS16",
  "mgv7_cavern_taper": "setS16",
  "mgv7_cavern_threshold": "setFloat",
  "mgv7_dungeon_ymin": "setS16",
  "mgv7_dungeon_ymax": "setS16",
  "mgv7_np_terrain_base": "setNoiseParams",
  "mgv7_np_terrain_alt": "setNoiseParams",
  "mgv7_np_terrain_persist": "setNoiseParams",
  "mgv7_np_height_select": "setNoiseParams",
  "mgv7_np_filler_depth": "setNoiseParams",
  "mgv7_np_mount_height": "setNoiseParams",
  "mgv7_np_ridge_uwater": "setNoiseParams",
  "mgv7_np_mountain": "setNoiseParams",
  "mgv7_np_ridge": "setNoiseParams",
  "mgv7_np_floatland": "setNoiseParams",
  "mgv7_np_cavern": "setNoiseParams",
  "mgv7_np_cave1": "setNoiseParams",
  "mgv7_np_cave2": "setNoiseParams",
  "mgv7_np_dungeons": "setNoiseParams",
  "mg_biome_np_heat": "setNoiseParams",
  "mg_biome_np_heat_blend": "setNoiseParams",
  "mg_biome_np_humidity": "setNoiseParams",
  "mg_biome_np_humidity_blend": "setNoiseParams"
});
function bad() { const e = new Error('Luanti unsupported generation/environment metadata'); e.code = 'LUANTI_WORLD_METADATA'; throw e; }
const number = value => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value) && Number.isFinite(Number(value));
const vector = value => { const m = /^\(([^)]+)\)$/.exec(value); return !!m && m[1].split(',').length === 3 && m[1].split(',').every(v => number(v.trim())); };
function flags(value, names) { return value.split(',').every(v => { const name = v.trim().replace(/^no/, ''); return names.includes(name); }); }
function projectWorldMetadata(bytes, kind) {
 if (bytes.length > 65536) bad(); let text;
 try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { bad(); }
 if (text.includes('\0')) bad();
 const entries = new Map(); let group = null, nested = null, ended = false;
 for (const raw of text.split(/\r?\n/)) {
  const line = raw.trim(); if (!line || line.startsWith('#')) continue;
  if (ended) bad();
  if (line === (kind === 'map' ? '[end_of_params]' : 'EnvArgsEnd')) { if (group) bad(); ended = true; continue; }
  if (line === '}') { if (!group) bad(); entries.set(group, nested); group = null; continue; }
  const m = /^([a-zA-Z0-9_]+)\s*=\s*(.*?)$/.exec(line); if (!m) bad();
  const key = m[1], value = m[2], target = group ? nested : entries;
  if (target.has(key)) bad();
  if (value === '{') { if (group || kind !== 'map' || TYPES[key] !== 'setNoiseParams') bad(); group = key; nested = new Map(); continue; }
  if (group) {
   if (!['offset','scale','spread','seed','octaves','persistence','lacunarity','flags'].includes(key)) bad();
   if (key === 'spread' ? !vector(value) : key === 'flags' ? !flags(value, ['defaults','eased','absvalue']) : !number(value)) bad();
  } else if (kind === 'map') {
   const type = TYPES[key]; if (!type) bad();
   if (key === 'mg_name') { if (value !== 'v7') bad(); }
   else if (key === 'seed') { if (!/^\d{1,20}$/.test(value) || BigInt(value) > 18446744073709551615n) bad(); }
   else if (type === 'setFlagStr') { if (!flags(value, key === 'mg_flags' ? ['caves','dungeons','light','decorations','biomes','ores'] : ['mountains','ridges','floatlands','caverns'])) bad(); }
   else if (key === 'chunksize') { if (!number(value) && !vector(value)) bad(); }
   else if (type === 'setNoiseParams' || !number(value)) bad();
  } else {
   if (key === 'lbm_introduction_times') { if (!/^(?:[a-zA-Z0-9_:.-]+~\d+;)*$/.test(value)) bad(); }
   else if (!['game_time','time_of_day','last_clear_objects_time','lbm_introduction_times_version','day_count'].includes(key) || !/^\d+$/.test(value)) bad();
  }
  target.set(key, value);
 }
 if (group || !ended) bad();
 for (const key of kind === 'map' ? ['mg_name','seed','water_level','mapgen_limit','mg_flags','chunksize'] : ['game_time','time_of_day']) if (!entries.has(key)) bad();
 const lines = [...entries].sort(([a],[b]) => a.localeCompare(b)).map(([key,value]) => value instanceof Map ? key + ' = {\n' + [...value].sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => '  '+k+' = '+v+'\n').join('') + '}\n' : key+' = '+value+'\n');
 return lines.join('') + (kind === 'map' ? '[end_of_params]\n' : 'EnvArgsEnd\n');
}
module.exports = { projectWorldMetadata };
