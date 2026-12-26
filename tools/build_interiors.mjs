// Packs CC0 Poly Haven interior HDRIs into one tone-mapped equirect atlas (1 column, N rows).
// Usage: node tools/build_interiors.mjs <dir with .exr/.hdr files>   (order = file name)
import { readdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { FloatType } from 'three';
const dir = process.argv[2], W = 1024, H = 512, files = readdirSync(dir).filter(f => /\.(exr|hdr)$/.test(f)).sort();
const layers = [];
for (const f of files) {
  const b = readFileSync(`${dir}/${f}`), L = f.endsWith('exr') ? new EXRLoader() : new HDRLoader(); L.type = FloatType;
  const t = L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), n = t.width * t.height, flip = f.endsWith('exr');
  const lum = []; for (let i = 0; i < n; i += 7) lum.push(.3 * t.data[i * 4] + .6 * t.data[i * 4 + 1] + .1 * t.data[i * 4 + 2]);
  lum.sort((a, c) => a - c); const k = .30 / lum[lum.length * .6 | 0];
  const o = Buffer.alloc(n * 3);
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) { const s = ((flip ? t.height - 1 - y : y) * t.width + x) * 4, d = (y * t.width + x) * 3;
    for (let c = 0; c < 3; c++) { const v = t.data[s + c] * k, m = v * (1 + v / 9) / (1 + v); o[d + c] = 255 * Math.min(1, m) ** (1 / 2.2); } }
  layers.push(await sharp(o, { raw: { width: t.width, height: t.height, channels: 3 } }).resize(W, H, { fit: 'fill' }).png().toBuffer());
  console.log(f, t.width, t.height);
}
await sharp({ create: { width: W, height: H * layers.length, channels: 3, background: '#000' } })
  .composite(layers.map((input, i) => ({ input, left: 0, top: i * H }))).webp({ quality: 86 }).toFile('public/data/interiors.webp');
console.log('layers', layers.length);
