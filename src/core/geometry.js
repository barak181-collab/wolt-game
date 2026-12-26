// Plane geometry shared by the generator and the collision code. Points are [x, z].
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function lineIntersection(p, d, q, e) {
  const k = d[0] * e[1] - d[1] * e[0];
  const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / k;
  return [p[0] + d[0] * t, p[1] + d[1] * t];
}

/** Moves each side of a convex counter-clockwise polygon inwards by its own distance. */
export function insetPolygon(points, distances) {
  const n = points.length;
  const sides = points.map((a, i) => {
    const b = points[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return { p: [a[0] - d[1] * distances[i], a[1] + d[0] * distances[i]], d };
  });
  return sides.map((s, i) => { const prev = sides[(i + n - 1) % n]; return lineIntersection(prev.p, prev.d, s.p, s.d); });
}

/** Replaces sharp corners with arcs. */
export function roundCorners(points, radii, step = 0.18, share = 0.48) {
  const n = points.length, out = [];
  points.forEach((c, i) => {
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n], r = radii[i];
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const u = [(a[0] - c[0]) / la, (a[1] - c[1]) / la], v = [(b[0] - c[0]) / lb, (b[1] - c[1]) / lb];
    const half = Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)) / 2;
    const cut = Math.min(r / Math.tan(half), la * share, lb * share), radius = cut * Math.tan(half);
    const m = [u[0] + v[0], u[1] + v[1]], ml = Math.hypot(...m), k = radius / Math.sin(half);
    const o = [c[0] + m[0] / ml * k, c[1] + m[1] / ml * k];
    const s = Math.atan2(c[1] + u[1] * cut - o[1], c[0] + u[0] * cut - o[0]);
    const sweep = wrapAngle(Math.atan2(c[1] + v[1] * cut - o[1], c[0] + v[0] * cut - o[0]) - s);
    const steps = Math.max(2, Math.ceil(Math.abs(sweep) / step));
    for (let q = 0; q <= steps; q++) { const t = s + sweep * q / steps; out.push([o[0] + Math.cos(t) * radius, o[1] + Math.sin(t) * radius]); }
  });
  return out;
}

export function insideConvex(points, x, z) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
  }
  return true;
}

/** Oriented box { x, z, heading, w (across), d (along heading) }. */
export function boxCorners({ x, z, heading, w, d }, grow = 0) {
  const s = Math.sin(heading), c = Math.cos(heading), hw = w / 2 + grow, hd = d / 2 + grow;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [x + c * u + s * v, z - s * u + c * v]);
}
export function boxesOverlap(a, b, gap = 0) {
  const A = boxCorners(a, gap), B = boxCorners(b);
  for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
    const s = Math.sin(h), c = Math.cos(h), pa = A.map(p => p[0] * s + p[1] * c), pb = B.map(p => p[0] * s + p[1] * c);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}
/** Distance from a point to an oriented box with the outward normal; negative inside. */
export function boxDistance(b, x, z) {
  const s = Math.sin(b.heading), c = Math.cos(b.heading), dx = x - b.x, dz = z - b.z;
  const u = dx * c - dz * s, v = dx * s + dz * c, qu = Math.abs(u) - b.w / 2, qv = Math.abs(v) - b.d / 2;
  let nu, nv, dist;
  if (qu > 0 && qv > 0) { dist = Math.hypot(qu, qv); nu = Math.sign(u) * qu / dist; nv = Math.sign(v) * qv / dist; }
  else if (qu > qv) { dist = qu; nu = Math.sign(u) || 1; nv = 0; } else { dist = qv; nu = 0; nv = Math.sign(v) || 1; }
  return { dist, nx: nu * c + nv * s, nz: -nu * s + nv * c };
}

/** Uniform hash grid for broad-phase queries. */
export class SpatialGrid {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  insert(x0, z0, x1, z1, item) {
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const k = this.key(i, j), list = this.map.get(k); list ? list.push(item) : this.map.set(k, [item]);
    }
  }
  at(x, z) { return this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) ?? EMPTY; }
}
const EMPTY = [];
