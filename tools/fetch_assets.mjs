// Downloads the CC0 source material from Poly Haven into a cache folder.  node tools/fetch_assets.mjs <cache>
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
export const TEXTURES = ['asphalt_04', 'concrete_pavers_02', 'leafy_grass', 'concrete_floor_worn_001', 'concrete_wall_006', 'brick_wall_006', 'painted_plaster_wall', 'large_sandstone_blocks_01', 'concrete_tile_facade', 'corrugated_iron_02', 'painted_metal_shutter', 'bark_platanus'];
export const MODELS = ['fire_hydrant', 'concrete_road_barrier', 'utility_box_02', 'metal_trash_can', 'covered_car', 'exterior_aircon_unit', 'trashbag', 'painted_wooden_bench', 'planter_box_01', 'modular_street_seating', 'water_manhole_cover'];
const cache = process.argv[1]?.endsWith('fetch_assets.mjs') ? process.argv[2] : null, get = (url, out) => { if (out && fs.existsSync(out)) return; if (out) fs.mkdirSync(path.dirname(out), { recursive: true }); const b = execFileSync('curl', ['-sfL', '--retry', '3', '-A', 'asset-fetch/1.0', url, ...(out ? ['-o', out] : [])], { maxBuffer: 1 << 26 }); return out ? null : JSON.parse(b); };
if (cache) {
  const info = {};
  for (const a of TEXTURES) { const f = get(`https://api.polyhaven.com/files/${a}`); if (!f) { console.log('missing', a); continue; } info[a] = get(`https://api.polyhaven.com/info/${a}`); for (const [k, m] of [['diff', 'Diffuse'], ['nor', 'nor_gl'], ['arm', 'arm']]) get(f[m]['1k'].jpg.url, `${cache}/tex/${a}_${k}.jpg`); }
  for (const a of MODELS) { const g = get(`https://api.polyhaven.com/files/${a}`).gltf['1k'].gltf; info[a] = get(`https://api.polyhaven.com/info/${a}`); get(g.url, `${cache}/models/${a}/${a}.gltf`); for (const [p, v] of Object.entries(g.include)) { if (path.isAbsolute(p) || p.includes('..')) throw Error(p); get(v.url, `${cache}/models/${a}/${p}`); } }
  fs.writeFileSync(`${cache}/info.json`, JSON.stringify(info));
}
