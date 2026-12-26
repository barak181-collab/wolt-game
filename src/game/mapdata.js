// map.json carries the small lists; ground.bin the bulky ones. Everything comes out in absolute centimetres, as typed arrays.
export function unpack(map, buf) {
  const { ground, curbs, paint } = map.bin, T = map.tile * 100; map.ground = {};
  for (const [kind, by] of Object.entries(ground)) { const g = map.ground[kind] = {}; for (const [key, [o, n]] of Object.entries(by)) { const [i, j] = key.split(',').map(Number), a = new Int16Array(buf, o, n), q = new Int32Array(n); for (let k = 0; k < n; k += 2) { q[k] = a[k] + i * T; q[k + 1] = a[k + 1] + j * T; } g[key] = q; } }
  map.curbs = curbs.map(([p, k, n]) => ({ p: new Int32Array(buf, ...p), k: new Uint8Array(buf, ...k), n: Float32Array.from(new Int16Array(buf, ...n), v => v / 10000) }));
  map.paint = Float32Array.from(new Int32Array(buf, ...paint)); for (let i = 0; i < map.paint.length; i += 7) { map.paint[i + 2] /= 10000; map.paint[i + 3] /= 10000; }
  delete map.bin; return map;
}
