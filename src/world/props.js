// Everything that stands on the pavement: ficus trees, street lamps, parked cars, benches, bins, shelters.
// Instances are re-binned by distance whenever the rider moves a few metres.
import * as THREE from 'three/webgpu';
import { abs, attribute, dot, float, fract, instanceIndex, instancedBufferAttribute, max, min, mix, mx_noise_float, normalGeometry, normalize, positionGeometry, positionLocal, positionWorld, saturate, select, sin, step, texture, uniform, varying, vec2, vec3, vec4, cos } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plateTexture } from './signs.js';
import { U, lit, rng, smoothstep } from '../env.js';

export async function loadModel(name) {
  const b = await fetch(`models/${name}.bin`).then(r => r.arrayBuffer()), n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o = 4 + n, lods = [];
  for (const h of head) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, o + h.p, h.v * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, o + h.n, h.v * 4), 4, true));
    // vec3 view of the packed normals keeps both backends happy
    const q = new Float32Array(h.v * 3), s = new Int8Array(b, o + h.n, h.v * 4); for (let i = 0; i < h.v; i++) for (let k = 0; k < 3; k++) q[i * 3 + k] = s[i * 4 + k] / 127; g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
    g.setIndex(new THREE.BufferAttribute(h.w === 2 ? new Uint16Array(b, o + h.x, h.i) : new Uint32Array(b, o + h.x, h.i), 1)); (lods[h.lod] ??= {})[h.mat] = g; }
  return lods;
}

// ------------------------------------------------------------------ foliage
export function leafTexture() {                           // a ficus sprig: glossy pointed ovals on a thin twig
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), R = rng(5);
  g.fillStyle = 'rgba(40,56,24,0)'; g.fillRect(0, 0, N, N);
  const leaf = (x, y, a, l) => { g.save(); g.translate(x, y); g.rotate(a); const w = l * .25, h = 74 + R() * 26, v = 26 + R() * 13, gr = g.createLinearGradient(0, -w, 0, w); gr.addColorStop(0, `hsl(${h},${40 + R() * 12}%,${v + 7}%)`); gr.addColorStop(.5, `hsl(${h},44%,${v}%)`); gr.addColorStop(1, `hsl(${h},46%,${v - 9}%)`); g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .25, -w * 1.25, l * .75, -w, l, 0); g.bezierCurveTo(l * .75, w, l * .25, w * 1.25, 0, 0); g.fill(); g.strokeStyle = `hsla(${h - 8},45%,${v + 20}%,.75)`; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * .95, 0); g.stroke(); g.restore(); };
  for (let t = 0; t < 7; t++) { let x = 256, y = 500, a = -1.57 + (t - 3) * .32; g.strokeStyle = '#4a4030'; g.lineWidth = 3; for (let k = 0; k < 8; k++) { const nx = x + Math.cos(a) * 54, ny = y + Math.sin(a) * 54; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (R() - .5) * .3; if (x < 50 || x > 462 || y < 50) break; for (const s of [-1, 1]) leaf(x, y, a + s * (.7 + R() * .5), 48 + R() * 28); } }
  // bleed colour under the alpha edge so mips do not darken
  const d = g.getImageData(0, 0, N, N); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = 44; d.data[i + 1] = 62; d.data[i + 2] = 26; d.data[i + 3] = 1; } g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.premultiplyAlpha = false; return t;
}
function ficus(seed) {                                    // Ficus microcarpa: fused multi-stem trunk, wide dense dome
  const R = rng(seed + 77), wood = { p: [], u: [], i: [] }, tips = []; let foot;
  const ring = (c, t, r, S, v, us) => {                    // one bark ring; neighbours share it, so a limb has no seams
    const x = new THREE.Vector3(1, 0, .1).cross(t).normalize(), y = t.clone().cross(x), o = wood.p.length / 3, e = us > .42 ? 1 : 0;
    for (let i = 0; i <= S; i++) { const h = i / S * 6.2832, k = r * (1 + e * (.22 * Math.sin(h * 3 + seed + c.y * 1.4) + .1 * Math.sin(h * 7 + c.y * 3))), q = c.clone().addScaledVector(x, Math.cos(h) * k).addScaledVector(y, Math.sin(h) * k); wood.p.push(q.x, q.y, q.z); wood.u.push(i / S * us, v); }
    seams.push([o, o + S]); return o; };
  const seams = [], band = (o, q, S) => { for (let i = 0; i < S; i++) wood.i.push(o + i, o + i + 1, q + i, o + i + 1, q + i + 1, q + i); };
  const grow = (p, d, r, l, k) => { const n = k > 2 ? 4 : 2; let a = p.clone().addScaledVector(d, -r * .5), v = d.clone(); const S = k > 3 ? 18 : k > 1 ? 8 : 5, us = Math.max(.4, r * 6); let o = ring(a, d, r, S, 0, us); for (let i = 0; i < n; i++) { v.add(new THREE.Vector3((R() - .5) * .35, k < 3 ? .10 : .02, (R() - .5) * .35)).normalize(); const b = a.clone().addScaledVector(v, l / n), r2 = r * (1 - .3 * (i + 1) / n); const q = ring(b, v, r2, S, l * (i + 1) / n, us); band(o, q, S); o = q; a = b; if (k > 3 && !i) foot = b; if (k <= 1) tips.push(a.clone()); if (k === 0) tips.push(a.clone().add(new THREE.Vector3(0, -.55, 0))); }
    if (!k) return; const m = k > 3 ? 4 : 3; for (let i = 0; i < m; i++) { const h = (i + R() * .7) / m * 6.2832 + seed, s = k > 3 ? .95 : .8, w = new THREE.Vector3(Math.cos(h) * s, .55 + R() * .35, Math.sin(h) * s).addScaledVector(v, .5).normalize(); grow(a, w, r * .56, l * (k > 3 ? .62 : .74), k - 1); } };
  grow(new THREE.Vector3(0, -.05, 0), new THREE.Vector3((R() - .5) * .12, 1, (R() - .5) * .12), .24, 2.35, 4);
  for (let i = 0; i < 6; i++) {                             // buttress roots: each follows the trunk down and runs out into the soil
    const h = i / 6 * 6.28 + seed + R() * .5, H = .5 + R() * .25, dir = new THREE.Vector3(Math.cos(h), 0, Math.sin(h)), up = new THREE.Vector3(0, 1, 0); let o = -1;
    for (let j = 0; j <= 4; j++) { const t = j / 4, c = foot.clone().multiplyScalar(t * H / foot.y).setY(-.08 + t * (H + .08)).addScaledVector(dir, .10 + .24 * (1 - t) ** 2.2), q = ring(c, up, .035 + .065 * (1 - t), 8, t * H, .4); if (o >= 0) band(o, q, 8); o = q; } }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wood.p, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(wood.u, 2)); wg.setIndex(wood.i);
  wg.computeVertexNormals(); { const n = wg.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3(); for (const [i, j] of seams) { a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, j)).normalize(); n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(j, a.x, a.y, a.z); } }
  const c = tips.reduce((a, t) => a.add(t), new THREE.Vector3()).divideScalar(tips.length), ext = Math.max(...tips.map(t => t.distanceTo(c)));
  const cards = (N, size) => { const p = [], n = [], u = [], ao = [], ix = [];
    for (let i = 0; i < N; i++) { const t = tips[R() * tips.length | 0], o = t.clone().add(new THREE.Vector3(R() - .5, R() - .5, R() - .5).multiplyScalar(1.25)), dir = o.clone().sub(c), rad = Math.min(1, dir.length() / ext); dir.y *= 1.2; dir.normalize();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - .5) * 2.2, R() * 6.28, (R() - .5) * 2.2)), s = size * (.7 + R() * .6), b = p.length / 3;
      for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = new THREE.Vector3(a * s, d * s, a * d * s * .18).applyQuaternion(q).add(o); p.push(v.x, v.y, v.z); const m = dir.clone().addScaledVector(new THREE.Vector3(a, d, 0).applyQuaternion(q), .35).normalize(); n.push(m.x, m.y, m.z); u.push((a + 1) / 2, (d + 1) / 2); ao.push(.25 + .75 * rad * rad, R()); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('ao2', new THREE.Float32BufferAttribute(ao, 2)); g.setIndex(ix); return g; };
  return { wood: wg, hi: cards(5200, .25), mid: cards(1300, .48), lo: cards(280, .98) };
}

/** distance-binned instancing of one placement list */
class Swarm {
  constructor(group, items, lods, cap) {                  // items: {x,z,m:Matrix4,v,c?}; lods: [{r, parts:[variant -> [geo, mat]]}]
    this.items = items; this.lods = lods.map(l => ({ r: l.r, layer: l.layer ?? 0, sets: l.parts.map(ps => ps.map(([g0, m]) => { const n = l.cap ?? cap, g = items[0]?.c ? g0.clone() : g0; if (g !== g0) g.setAttribute('icol', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.count = 0; i.layers.set(l.layer ?? 0); group.add(i); return i; })) }));
    this.grid = new Map(); for (const it of items) { const k = `${it.x >> 6},${it.z >> 6}`; (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push(it); }
  }
  update(x, z, fx, fz, half) {                             // skip what is well outside the view wedge; refreshed every 3 m or 7 degrees
    const A = Math.min(1.5, half + .13), ca = Math.cos(A), sa = Math.sin(A);
    for (const l of this.lods) for (const s of l.sets) for (const m of s) m.count = 0;
    const R = this.lods.at(-1).r, g = Math.ceil(R / 64);
    for (let i = -g; i <= g; i++) for (let j = -g; j <= g; j++) for (const it of this.grid.get(`${(x >> 6) + i},${(z >> 6) + j}`) ?? []) {
      const dx = it.x - x, dz = it.z - z, d = Math.hypot(dx, dz); if (d > R || (half < 9 && d > 26 && Math.abs(dx * fz - dz * fx) * ca - (dx * fx + dz * fz) * sa > 11)) continue;
      const l = this.lods.find(l => d < l.r), set = l?.sets[it.v % l.sets.length]; if (!set) continue;
      for (const m of set) if (m.count < m.instanceMatrix.count) { m.setMatrixAt(m.count, it.m); if (it.c) it.c.toArray(m.geometry.attributes.icol.array, m.count * 3); m.count++; }
    }
    for (const l of this.lods) for (const s of l.sets) for (const m of s) { m.instanceMatrix.needsUpdate = true; if (m.geometry.attributes.icol) m.geometry.attributes.icol.needsUpdate = true; m.visible = m.count > 0; }
  }
}
const M = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));
const rows = (a, n, f) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(f(a.slice(i, i + n))); return o; };
const bx = (w, h, d, x, y, z, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z).toNonIndexed();
const cy = (r0, r1, h, x, y, z, s = 14) => new THREE.CylinderGeometry(r0, r1, h, s).translate(x, y, z).toNonIndexed();
const merge = a => mergeGeometries(a.map(g => g.index ? g.toNonIndexed() : g));

const CAR = { hatch: { W: .86, h: 1.52, belt: .93, a: [.80, .10], c: [-1.62, -1.40], f: 1.9, b: -1.98, hl: [.68, .62], tl: [.70, .92], py: .80 }, sedan: { W: .90, h: 1.46, belt: .92, a: [.86, .06], c: [-1.42, -.98], f: 2.1, b: -2.3, hl: [.66, .60], tl: [.72, .86], py: .74 }, suv: { W: .93, h: 1.71, belt: 1.08, a: [.82, .10], c: [-1.86, -1.70], f: 2.0, b: -2.15, hl: [.70, .78], tl: [.72, 1.05], py: .90 } };
export function carBody(c, on = 0) {                      // needs a per-instance `icol`. paint / glass / lamps separated per pixel in model space
  const p = positionGeometry, n = normalGeometry, X = abs(p.x), roof = c.h - .115, k = saturate(p.y.sub(c.belt).div(roof - c.belt)), aa = .006;
  const inside = d => smoothstep(aa, -aa, d);
  const side = max(max(max(p.z.sub(mix(float(c.a[0]), float(c.a[1]), k)), mix(float(c.c[0]), float(c.c[1]), k).sub(p.z)), max(float(c.belt + .025).sub(p.y), p.y.sub(roof))), max(float(.035).sub(abs(p.z.add(.42))), float(.55).sub(abs(n.x)).mul(.3)));
  const lim = float(c.W - .115).sub(k.mul(.20)), ends = max(max(float(c.belt + .05).sub(p.y), p.y.sub(c.h - .075)), max(X.sub(lim), float(.18).sub(abs(n.z)).mul(.3)));
  const gl = max(inside(side), inside(ends));
  const el = (cx, cy_, rx, ry, z) => inside(vec2(X.sub(cx).div(rx), p.y.sub(cy_).div(ry)).length().sub(1).mul(.05)).mul(z);
  const head = el(c.hl[0], c.hl[1], .20, .095, step(c.f - .42, p.z)), wrap = float(c.W).sub(X).add(p.z.sub(c.b)).sub(.20), tq = max(abs(vec2(wrap, p.y.sub(c.tl[1]))).sub(vec2(.13, .055)), 0), tail = inside(tq.length().sub(.035)).mul(step(p.z, c.b + .5)), grille = inside(max(X.sub(.42), abs(p.y.sub(c.hl[1] - .20)).sub(.075))).mul(step(c.f - .25, p.z));
  const seam = z => smoothstep(.0055, .002, abs(p.z.sub(z))).mul(step(.6, abs(n.x))).mul(step(.32, p.y)).mul(step(p.y, c.belt + .03));
  const gaps = max(max(seam(c.a[0] + .06), seam(-.42)), max(seam(-1.18), smoothstep(.006, .002, abs(p.y.sub(c.belt - .02).add(p.z.mul(.10)).sub(.10))).mul(step(c.a[0] + .2, p.z)).mul(step(p.z, c.f - .1)).mul(0)));
  const drops = smoothstep(.45, .62, mx_noise_float(p.mul(95))).mul(.5), film = mx_noise_float(p.mul(3)).mul(.5).add(.5);
  const paint = varying(attribute('icol', 'vec3'));
  const col = mix(mix(mix(paint, vec3(.008, .010, .012), gl), vec3(.42, .43, .45), head), vec3(.34, .012, .010), tail).mul(gaps.mul(.9).oneMinus()).mul(grille.mul(.94).oneMinus());
  const m = lit({ color: col, rough: mix(mix(float(.24).add(film.mul(.08)).sub(drops.mul(.2)), float(.04), gl), float(.10), max(head, tail)).add(grille.mul(.4)), metal: mix(float(.25), float(0), gl).mul(tail.oneMinus()), spec: true, env: 1.5,
    glow: on ? vec3(1, .93, .8).mul(head.mul(9)).add(vec3(1, .02, .015).mul(tail.mul(2.6))) : null });
  return m;
}

export async function buildProps(map, sets, leafTex, sceneInfo) {
  const group = new THREE.Group(); group.name = 'props'; const swarms = [];
  // trees
  const ao = varying(attribute('ao2', 'vec2')), lf = texture(leafTex, attribute('uv', 'vec2')), hue = mix(vec3(.86, .98, .74), vec3(1.12, 1.02, .82), ao.y);
  const leaf = lit({ color: lf.rgb.mul(hue).mul(ao.x), rough: .42, env: .25, side: THREE.DoubleSide, alphaTest: .42, spec: false }); leaf.opacityNode = lf.a; leaf.alphaToCoverage = true;
  const sway = sin(U.time.mul(1.3).add(positionWorld.x.mul(.6))).mul(.012).mul(positionLocal.y.sub(2).max(0)); leaf.positionNode = positionLocal.add(vec3(sway, 0, sway.mul(.6)));
  const bark = lit({ color: mix(texture(sets.bark.diff, attribute('uv', 'vec2')).rgb.mul(1.9), vec3(.23, .20, .17), .45), rough: .8, env: .2 });
  const sp = [0, 1, 2].map(ficus), trees = rows(map.trees, 4, ([x, z, s, v]) => { const q = { x: x / 100, z: z / 100, v }; q.m = M(q.x, .13, q.z, (x * 7 + z) % 628 / 100, s * (.92 + (x & 15) / 100)); return q; });
  swarms.push(new Swarm(group, trees, [{ r: 38, cap: 90, parts: sp.map(s => [[s.wood, bark], [s.hi, leaf]]) }, { r: 120, cap: 260, parts: sp.map(s => [[s.wood, bark], [s.mid, leaf]]) }, { r: 380, cap: 900, parts: sp.map(s => [[s.lo, leaf]]) }]));
  // square iron tree grates + soil
  const soil = lit({ color: '#1d1712', rough: .9, env: .2 }); swarms.push(new Swarm(group, trees.map(t => ({ ...t, m: M(t.x, .145, t.z, 0) })), [{ r: 90, cap: 400, layer: 1, parts: [[[merge([bx(1.15, .012, 1.15, 0, 0, 0)]), soil]]] }]));
  // street lamps
  const steel = lit({ color: '#23262a', rough: .42, metal: .3, spec: true, env: .7 }), ledM = new THREE.MeshBasicNodeMaterial(); ledM.colorNode = vec3(1, .76, .50).mul(26); ledM.fog = true;
  const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 7.2, 0], [.05, 7.75, 0], [.45, 8.0, 0], [1.5, 8.05, 0]].map(p => new THREE.Vector3(...p))), 18, .042, 8);
  const pole = merge([cy(.055, .085, 7.2, 0, 3.6, 0, 16), cy(.12, .14, .9, 0, .45, 0, 16), cy(.17, .19, .06, 0, .03, 0, 16), arm, new THREE.CapsuleGeometry(.12, .5, 6, 14).scale(1, 1, .42).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).translate(1.7, 8.03, 0)]), led = bx(.52, .02, .16, 1.7, 7.965, 0);
  const lamps = rows(map.lamps, 5, ([x, z, nx, nz, w]) => { const q = { x: x / 100, z: z / 100, v: 0, w, nx, nz }; q.m = M(q.x, .13, q.z, Math.atan2(-nz, nx)); q.head = [q.x + nx * 1.7, 8.05, q.z + nz * 1.7]; return q; });
  swarms.push(new Swarm(group, lamps, [{ r: 420, cap: 700, parts: [[[pole, steel], [led, ledM]]] }]));
  // parked cars
  const names = ['hatch', 'sedan', 'suv'], mods = await Promise.all(names.map(loadModel)), rub = lit({ color: '#0d0d0e', rough: .72, env: .3 }), rimM = lit({ color: '#8b8d90', rough: .28, metal: .85, spec: true }), blk = lit({ color: '#101113', rough: .45, env: .5 }), pl = plateTexture(), pRow = varying(attribute('icol', 'vec3')).z.mul(64).fract().mul(8).floor(), pu = select(normalGeometry.z.lessThan(0), positionGeometry.x.negate(), positionGeometry.x).div(.52).add(.5), plateOf = (y, back) => lit({ color: texture(pl, vec2(pu, pRow.add(select(normalGeometry.z.lessThan(0), positionGeometry.y.sub(back), positionGeometry.y.sub(y)).div(.11).add(.5).clamp(.02, .98)).div(8))).rgb, rough: .4 }), plates = names.map(n => plateOf(.42, CAR[n].py)), plate = lit({ color: '#d9a50a', rough: .4 });
  const paints = ['#e9e9e6', '#e4e5e3', '#dcdedd', '#a7abad', '#8c9093', '#3a3d41', '#121315', '#1c2f4d', '#6b1414'].map(c => new THREE.Color(c)), body = [0, 1].flatMap(on => names.map(n => carBody(CAR[n], on))), mp = i => ({ body: body[i], under: blk, tire: rub, rim: rimM, mirror: blk, trim: blk, plate: plates[i % 3] });
  const tagged = (c, i) => { const q = c.clone(); q.b = (Math.floor(q.b * 64) + (i + .5) / 8) / 64; return q; };   // the plate number rides in the low bits of the blue channel
  const cars = rows(map.cars, 5, ([x, z, h, v, c]) => ({ x: x / 100, z: z / 100, h, v: v + ((x * 13 + z * 7) % 11 === 3 ? 3 : 0), c: tagged(paints[c], (x * 31 + z * 17) & 7), m: M(x / 100, 0, z / 100, h) }));
  const L = (l, r, cap) => ({ r, cap, parts: [...mods, ...mods].map((m, i) => Object.entries(m[l]).map(([k, g]) => [g, mp(i)[k]])) });
  swarms.push(new Swarm(group, cars, [L(0, 22, 40), L(1, 95, 260), L(2, 300, 900)]));
  // street furniture from OSM points
  const wood = lit({ color: texture(sets.bark.diff, positionWorld.xy.mul(.8)).rgb.mul(vec3(1.0, .72, .48)), rough: .45, spec: true, env: .5 }), grey = lit({ color: '#50555a', rough: .45, metal: .4, spec: true }), green = lit({ color: '#1f4d3a', rough: .4, spec: true }), red = lit({ color: '#8e1512', rough: .4, spec: true }), glassP = lit({ color: '#0b0f12', rough: .05, spec: true, env: 2 });
  const adM = new THREE.MeshBasicNodeMaterial(); adM.colorNode = mix(vec3(.10, .34, .42), vec3(.95, .62, .20), smoothstep(.5, 1.9, positionGeometry.y)).mul(1.3).mul(step(.12, abs(fract(positionGeometry.y.mul(1.7).add(positionGeometry.z)).sub(.5))).mul(.35).add(.65)); adM.fog = true;
  const slats = []; for (let i = 0; i < 5; i++) slats.push(bx(1.8, .035, .075, 0, .46, -.17 + i * .085)); for (let i = 0; i < 4; i++) slats.push(bx(1.8, .075, .03, 0, .58 + i * .1, -.25 - i * .03));
  const bench = [[merge(slats), wood], [merge([-.7, .7].flatMap(x => [bx(.05, .46, .42, x, .23, -.02), bx(.05, .5, .05, x, .68, -.29), bx(.05, .04, .42, x, .66, -.03)])), steel]];
  const bin = [[merge([cy(.24, .20, .82, 0, .45, 0, 22), cy(.26, .26, .05, 0, .88, 0, 22)]), green], [cy(.15, .15, .012, 0, .912, 0, 18), blk]];
  const stop = [[merge([bx(.07, 2.5, .07, -1.8, 1.25, -.65), bx(.07, 2.5, .07, 1.8, 1.25, -.65), bx(4.1, .11, 1.7, 0, 2.52, 0), bx(3.0, .05, .36, -.1, .46, -.42), bx(.16, 2.1, 1.25, 1.86, 1.15, 0)]), steel], [bx(3.6, 1.9, .02, 0, 1.3, -.66), glassP], [merge([bx(.17, 1.75, 1.05, 1.86, 1.2, 0), bx(3.9, .02, .06, 0, 2.455, .4)]), adM]];
  const bike = [[merge([bx(.5, 1.15, .22, 0, .57, 0), ...[1, 2, 3, 4].map(i => bx(.12, .8, .12, i * .8, .4, 0))]), green]], rec = [[merge([bx(1.2, 1.35, 1.0, 0, .68, 0), bx(1.25, .08, 1.05, 0, 1.39, 0)]), lit({ color: '#c46a10', rough: .4, spec: true })]], hyd = [[merge([cy(.09, .11, .6, 0, .3, 0, 16), cy(.11, .11, .08, 0, .6, 0, 16), new THREE.CylinderGeometry(.05, .05, .32, 12).rotateZ(1.5708).translate(0, .42, 0)]), red]];
  const furn = rows(map.props, 4, ([x, z, a, k]) => ({ x: x / 100, z: z / 100, v: k, m: M(x / 100, .14, z / 100, a) })); swarms.push(new Swarm(group, furn, [{ r: 160, cap: 120, parts: [bench, bin, stop, bike, rec, hyd] }]));
  // traffic signals: 40 s cycle, crossing directions out of phase
  const ph = varying(attribute('icol', 'vec3')).x, cyc = fract(U.time.add(9).div(40).add(ph.mul(.5))), sg = new THREE.MeshBasicNodeMaterial(), gy = positionGeometry.y, face = smoothstep(.088, .078, vec2(positionGeometry.x, fract(gy.sub(2.45).div(.27)).sub(.5).mul(.27)).length()), slot = gy.sub(2.45).div(.27).floor();
  const go = step(cyc, .45), amber = step(.45, cyc).mul(step(cyc, .5)), red2 = step(.5, cyc); sg.fog = true;
  sg.colorNode = mix(vec3(.004), vec3(1, .03, .015).mul(red2).mul(step(1.5, slot)).add(vec3(1, .42, .02).mul(amber).mul(step(.5, slot)).mul(step(slot, 1.5))).add(vec3(.03, 1, .42).mul(go).mul(step(slot, .5))).mul(13).add(.012), face);
  const sigs = rows(map.signals, 4, ([x, z, a, k]) => ({ x: x / 100, z: z / 100, v: 0, c: new THREE.Color(k, 0, 0), m: M(x / 100, .13, z / 100, a) }));
  swarms.push(new Swarm(group, sigs, [{ r: 260, cap: 120, parts: [[[merge([cy(.055, .06, 3.4, 0, 1.7, -.1, 14), bx(.27, .88, .16, 0, 2.855, 0)]), steel], [new THREE.PlaneGeometry(.24, .81).translate(0, 2.855, .084), sg]]] }]));
  // delivery and private scooters parked on the pavement edge, where Tel Aviv leaves them
  const [sc0, sc1, sc2] = await loadModel('scooter'), R = rng(99), solid = new Map(), hash = (x, z) => `${x >> 1},${z >> 1}`; for (const a of [trees, lamps, furn, sigs]) for (const o of a) solid.set(hash(o.x, o.z), 1);
  const body2 = lit({ color: varying(attribute('icol', 'vec3')), rough: .24, metal: .1, spec: true, env: 1.4 }), lens = lit({ color: '#9aa0a4', rough: .08, spec: true }), tl = lit({ color: '#5a0808', rough: .15, spec: true });
  const sm = { paint: body2, black: rub, seat: blk, metal: rimM, tire: rub, head: lens, tail: tl, blink: lit({ color: '#a8560c', rough: .2 }), glassm: rimM, plate }, tone = ['#e8e8e4', '#17181a', '#7a1512', '#20344e', '#b9bcbe', '#d8cfb6'].map(c => new THREE.Color(c)), bikes = [];
  for (const c of map.curbs) { let skip = 9; for (let i = 4; i < c.k.length - 4; i++) { if (--skip > 0 || c.k[i] !== 1 && c.k[i] !== 0) continue; skip = 6 + R() * 40 | 0; const nx = c.n[i * 2], nz = c.n[i * 2 + 1], n = 1 + (R() * 4 | 0);
      for (let q = 0; q < n; q++) { const j = i + q, x = c.p[j * 2] / 100 - nx * 1.15, z = c.p[j * 2 + 1] / 100 - nz * 1.15; if (j >= c.k.length - 1 || [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => solid.has(`${(x >> 1) + a},${(z >> 1) + b}`))) continue; const h = Math.atan2(nx, nz) + .35 + (R() - .5) * .2; bikes.push({ x, z, v: 0, c: tone[R() * tone.length | 0], m: M(x, .14, z, h).multiply(new THREE.Matrix4().makeRotationZ(-.13)) }); } } }
  swarms.push(new Swarm(group, bikes, [{ r: 16, cap: 24, parts: [Object.entries(sc0).map(([k, g]) => [g, sm[k]])] }, { r: 38, cap: 80, parts: [Object.entries(sc1).map(([k, g]) => [g, sm[k]])] }, { r: 110, cap: 260, parts: [Object.entries(sc2).map(([k, g]) => [g, sm[k]])] }]));
  // pavement tables outside open cafes, bars and kitchens
  const top = lit({ color: '#6e4a2c', rough: .3, spec: true, env: .7 }), iron = lit({ color: '#16181a', rough: .4, spec: true }), candle = new THREE.MeshBasicNodeMaterial(); candle.colorNode = vec3(1, .52, .16).mul(7);
  const chair = a => { const g = merge([bx(.42, .03, .42, 0, .46, 0), bx(.42, .30, .025, 0, .80, .20), ...[[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]].map(([x, z]) => cy(.012, .012, z > 0 ? .95 : .46, x, z > 0 ? .475 : .23, z, 6))]); return g.translate(0, 0, .66).rotateY(a); };
  const set = [[cy(.34, .34, .03, 0, .74, 0, 28), top], [merge([cy(.02, .02, .72, 0, .36, 0, 10), cy(.2, .22, .025, 0, .015, 0, 20), chair(.3), chair(3.3)]), iron], [cy(.03, .025, .07, .05, .79, .04, 10), candle]], tables = [];
  sceneInfo.shops.pos.forEach(([x, z, nx, nz], i) => { const t = sceneInfo.shops.info[sceneInfo.shops.k[i]].type; if (!sceneInfo.shops.lit[i] || !['cafe', 'bar', 'food'].includes(t) || i % 3 === 2) return; const w = sceneInfo.shops.w[i]; for (let o = -w / 2 + .9; o < w / 2 - .6; o += 1.75) { const a = x + nx * .95 - nz * o, b = z + nz * .95 + nx * o; if (!solid.has(hash(a, b))) tables.push({ x: a, z: b, v: 0, m: M(a, .14, b, R() * 6) }); } });
  swarms.push(new Swarm(group, tables, [{ r: 75, cap: 160, parts: [set] }]));
  let lx = 1e9, lz = 1e9, la = 9;
  return { group, lamps, cars, trees, furn, swarms, async more(items, lods) { const s = new Swarm(group, items, lods); swarms.push(s); lx = 1e9; return s; },
    update(x, z, dir, half = .9) { const a = Math.atan2(dir.x, dir.z); if (Math.hypot(x - lx, z - lz) < 3 && Math.abs(Math.atan2(Math.sin(a - la), Math.cos(a - la))) < .12) return; lx = x; lz = z; la = a; for (const s of swarms) s.update(x, z, dir.x / Math.hypot(dir.x, dir.z), dir.z / Math.hypot(dir.x, dir.z), half); } };
}
