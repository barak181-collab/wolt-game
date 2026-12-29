// Makes the model files small for a phone's connection: node tools/shrink.mjs [files…] (all of public/assets when none are given; the build tools already write small files).
// Positions become 16-bit steps between neighbours (under a tenth of a millimetre on a car), whole numbers become differences, bytes of one kind lie together, and gzip does the rest. `unpack` in src/core/pack.js reads it.
import fs from 'node:fs'; import path from 'node:path'; import { gzipSync, gunzipSync } from 'node:zlib'; import { unpack } from '../src/core/pack.js';
const T = { f32: Float32Array, i8: Int8Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array };
export function shrink(raw) {
  const b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), base = 4 + n, out = [], bytes = [];
  const put = ([t, o, l, s = 1]) => { const src = new T[t](b.slice(base + o, base + o + l * T[t].BYTES_PER_ELEMENT)), W = t === 'f32' ? 2 : T[t].BYTES_PER_ELEMENT, lim = 2 ** (W * 8), fit = []; let v = src;
    if (t === 'f32') { v = new Uint16Array(l); for (let c = 0; c < s; c++) { let lo = Infinity, hi = -Infinity; for (let i = c; i < l; i += s) { lo = Math.min(lo, src[i]); hi = Math.max(hi, src[i]); } const k = (hi - lo) / 65535 || 1; fit.push(lo, k); for (let i = c; i < l; i += s) v[i] = Math.round((src[i] - lo) / k); } }
    const planes = Array.from({ length: W * s }, () => new Uint8Array(l / s)); for (let c = 0; c < s; c++) { let was = 0; for (let i = c, j = 0; i < l; i += s, j++) { let d = ((v[i] - was) % lim + lim) % lim; if (d >= lim / 2) d -= lim; was = v[i]; const z = d >= 0 ? d * 2 : -d * 2 - 1; for (let w = 0; w < W; w++) planes[c * W + w][j] = Math.floor(z / 256 ** w) % 256; } }
    bytes.push(...planes); return [t, l, s, ...(fit.length ? [fit] : [])]; };
  for (const [k, m] of Object.entries(head)) out.push([k, Object.entries(m.a).map(([a, d]) => [a, put(d)]), put(m.index)]);
  const h = new TextEncoder().encode(JSON.stringify(out)), size = new Uint8Array(4); new DataView(size.buffer).setUint32(0, h.length, true); return gzipSync(Buffer.concat([size, h, ...bytes]), { level: 9 });
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const root = 'public/assets', files = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.bin')).map(f => path.join(root, f));
  for (const f of files) { const raw = fs.readFileSync(f); if (raw[0] === 0x1f && raw[1] === 0x8b) { console.log(f, 'is small already'); continue; } const z = shrink(raw); unpack(new Uint8Array(gunzipSync(z))); fs.writeFileSync(f, z); console.log(f, raw.length, '->', z.length); }
}
