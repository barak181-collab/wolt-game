// Instancing for everything that repeats. Items sit in grid cells; each frame the visible cells refill fixed buffers, split by distance into levels of detail.
import * as THREE from 'three';
export const STRIDE = 16, NEAR_ONLY = 2, MIRROR_ONLY = 3;          // layers: 0 everywhere, 1 ground, 2 main view only, 3 reflection only
export class Kind {
  /** lods: [{ geometry, material, until, layer? }] nearest first */
  constructor(group, lods, capacity) { this.lods = lods.map(({ geometry, material, until, layer = 0, order = 0 }) => { const g = new THREE.InstancedBufferGeometry(); for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]); g.setIndex(geometry.index); const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE); buf.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.instanceCount = 0; const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.layers.set(layer); mesh.renderOrder = order; group.add(mesh); return { g, buf, mesh, until, n: 0, capacity }; }); this.reach = Math.max(...lods.map(l => l.until)); }
  begin() { for (const l of this.lods) l.n = 0; }
  put(src, at, dist) { for (const l of this.lods) if (dist < l.until) { if (l.n < l.capacity) { const o = l.n++ * STRIDE, d = l.buf.array; for (let i = 0; i < STRIDE; i++) d[o + i] = src[at + i]; } if (l.mesh.layers.mask !== 1 << MIRROR_ONLY && l.mesh.layers.mask !== 1 << NEAR_ONLY) return; } }
  end() { for (const l of this.lods) { l.g.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) { l.buf.clearUpdateRanges(); l.buf.addUpdateRange(0, l.n * STRIDE); l.buf.needsUpdate = true; } } }
}
const CELL = 32;
export class Scatter {
  constructor() { this.group = new THREE.Group(); this.kinds = new Map(); this.cells = new Map(); this.frustum = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.s = new THREE.Sphere(); }
  kind(name, lods, capacity) { const k = new Kind(this.group, lods, capacity); this.kinds.set(name, k); return k; }
  /** returns a handle whose `data`/`at` may be edited later */
  add(name, values) { const [x, , z] = values, key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; let c = this.cells.get(key); if (!c) this.cells.set(key, c = { x: (Math.floor(x / CELL) + .5) * CELL, z: (Math.floor(z / CELL) + .5) * CELL, lists: new Map() }); let l = c.lists.get(name); if (!l) c.lists.set(name, l = []); const at = l.length; for (let i = 0; i < STRIDE; i++) l.push(values[i] ?? 0); return { list: l, at }; }
  seal() { for (const c of this.cells.values()) c.lists = [...c.lists].map(([n, l]) => { const data = Float32Array.from(l); l.sealed = data; return [this.kinds.get(n), data]; }); this.cells = [...this.cells.values()]; }
  update(cam, detail = 1) { const { x, z } = cam.position; this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m); for (const k of this.kinds.values()) k.begin(); this.s.radius = CELL * .72 + 6; for (const c of this.cells) { const d = Math.hypot(c.x - x, c.z - z) - CELL * .72; if (d > 460) continue; this.s.center.set(c.x, 4, c.z); if (d > 0 && !this.frustum.intersectsSphere(this.s)) continue; for (const [k, a] of c.lists) { if (d > k.reach * detail) continue; for (let i = 0; i < a.length; i += STRIDE) k.put(a, i, Math.hypot(a[i] - x, a[i + 2] - z) / detail); } } for (const k of this.kinds.values()) k.end(); }
}
