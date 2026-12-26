// Tiny signed-distance-field modeller: smooth CSG -> surface nets -> simplified mesh.
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;

export const len = Math.hypot, { min, max, abs, sqrt } = Math;
export const clamp = (v, a, b) => min(b, max(a, v));
export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const box = (x, y, z, hx, hy, hz, r = 0) => {
  const a = abs(x) - hx + r, b = abs(y) - hy + r, c = abs(z) - hz + r;
  return len(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r;
};
/** round cone segment a->b, radii ra->rb */
export const seg = (x, y, z, a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return len(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
};
export const ellipsoid = (x, y, z, rx, ry, rz) => { const k = len(x / rx, y / ry, z / rz), g = len(x / rx / rx, y / ry / ry, z / rz / rz); return g ? k * (k - 1) / g : -min(rx, ry, rz); };
export const cylX = (x, y, z, r, h, e = .005) => { const a = len(y, z) - r + e, b = abs(x) - h + e; return min(max(a, b), 0) + len(max(a, 0), max(b, 0)) - e; };
export const poly2 = pts => (px, py) => {            // exact 2-D polygon distance
  let d = 1e9, s = 1;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [vx, vy] = pts[i], [wx, wy] = pts[j], ex = wx - vx, ey = wy - vy, x = px - vx, y = py - vy;
    const h = clamp((x * ex + y * ey) / (ex * ex + ey * ey), 0, 1), bx = x - ex * h, by = y - ey * h;
    d = min(d, bx * bx + by * by);
    const c1 = py >= vy, c2 = py < wy, c3 = ex * y > ey * x;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * sqrt(d);
};
/** Catmull-Rom through points -> dense polyline, for flowing silhouettes */
export const spline = (p, closed = true, n = 8) => {
  const o = [], N = p.length, g = i => closed ? p[(i + N) % N] : p[clamp(i, 0, N - 1)];
  for (let i = 0; i < (closed ? N : N - 1); i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    if (b[2] || c[2]) { o.push([b[0], b[1]]); continue; }      // third value = corner flag
    for (let k = 0; k < n; k++) { const t = k / n, u = t * t, w = u * t;
      o.push([0, 1].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * w))); }
  }
  return o;
};
const h3 = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v), l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1;
};

/** f(x,y,z) -> mesh. b = [minx,miny,minz,maxx,maxy,maxz], h = cell size, tris = target count */
export function mesh(f, b, h, tris = 20000) {
  const n = [0, 1, 2].map(i => Math.ceil((b[i + 3] - b[i]) / h) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz).fill(1);
  const B = 8, id = (i, j, k) => i + nx * (j + ny * k);
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const c = f(b[0] + (I + 4) * h, b[1] + (J + 4) * h, b[2] + (K + 4) * h);
    if (abs(c) > h * B * 1.6) { if (c < 0) for (let k = K; k < min(K + B, nz); k++) for (let j = J; j < min(J + B, ny); j++) for (let i = I; i < min(I + B, nx); i++) V[id(i, j, k)] = -1; continue; }
    for (let k = K; k < min(K + B, nz); k++) for (let j = J; j < min(J + B, ny); j++) for (let i = I; i < min(I + B, nx); i++) V[id(i, j, k)] = f(b[0] + i * h, b[1] + j * h, b[2] + k * h);
  }
  const vid = new Int32Array(V.length).fill(-1), P = [], idx = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let m = 0;
    for (let q = 0; q < 8; q++) { c[q] = V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c[q] < 0) m++; }
    if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, e = 0;
    for (const [p, q] of E) if (c[p] < 0 !== c[q] < 0) { const t = c[p] / (c[p] - c[q]); x += (p & 1) + ((q & 1) - (p & 1)) * t; y += (p >> 1 & 1) + ((q >> 1 & 1) - (p >> 1 & 1)) * t; z += (p >> 2) + ((q >> 2) - (p >> 2)) * t; e++; }
    vid[id(i, j, k)] = P.length / 3; P.push(b[0] + (i + x / e) * h, b[1] + (j + y / e) * h, b[2] + (k + z / e) * h);
  }
  const quad = (a, b, c, d, flip) => flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = V[id(i, j, k)] < 0;
    if (s !== V[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
    if (s !== V[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
    if (s !== V[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
  }
  const pos = new Float32Array(P), nor = new Float32Array(P.length), e = h * .6;
  for (let i = 0; i < pos.length; i += 3) {
    let [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const g = () => { const a = f(x + e, y, z) - f(x - e, y, z), b_ = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = len(a, b_, c) || 1; return [a / l, b_ / l, c / l]; };
    let N = g(); const d = clamp(f(x, y, z), -h, h); x -= N[0] * d; y -= N[1] * d; z -= N[2] * d;
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; N = g(); nor.set(N, i);
  }
  return simplify({ pos, nor, idx: new Uint32Array(idx) }, tris);
}
export function simplify(m, tris) {
  if (m.idx.length / 3 <= tris) return m;
  const [I] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.nor, 3, [.35, .35, .35], null, Math.floor(tris) * 3, .05);
  const map = new Map(), pos = [], nor = [], idx = [];
  for (const v of I) { let k = map.get(v); if (k === undefined) { k = map.size; map.set(v, k); for (let q = 0; q < 3; q++) { pos.push(m.pos[v * 3 + q]); nor.push(m.nor[v * 3 + q]); } } idx.push(k); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}
