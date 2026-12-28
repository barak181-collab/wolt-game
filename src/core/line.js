// The line a good driver takes: wide in, close to the inside kerb, wide out, and how fast each metre of it can be driven.
import { polyline, sample } from './nav.js'; import { wrapAngle } from './geometry.js';
/** `free(x, z)` says whether the middle of a car may be there. The way is bent like a thin steel ruler, as far as the street allows: first in long pieces, then in short ones. */
export function racingLine(way, free, reach = 11) {
  let line = way; for (const [gap, passes] of [[12, 60], [6, 50]]) line = relax(way, line, free, gap, passes, reach); return line;
}
function relax(way, from, free, gap, passes, reach) {
  const n = Math.max(4, Math.round(from.length / gap)), p = Array.from({ length: n + 1 }, (_, i) => sample(from, from.length * i / n).slice(0, 2)), still = new Uint8Array(n + 1); let s = 0;
  const off = (i, x, z) => { let d = 1e9; for (let k = Math.max(0, near[i] - 6); k <= Math.min(way.points.length - 1, near[i] + 6); k++) d = Math.min(d, Math.hypot(way.points[k][0] - x, way.points[k][1] - z)); return d; }, near = p.map(q => { let b = s, d = 1e9; for (let k = s; k < Math.min(way.points.length, s + 14); k++) { const e = Math.hypot(way.points[k][0] - q[0], way.points[k][1] - q[1]); if (e < d) { d = e; b = k; } } return s = b; });
  for (let k = 0; k < passes; k++) for (let j = 2; j < n - 1; j++) { const i = k & 1 ? n - j : j; if (still[i] > 3) continue; const a = p[i - 2], b = p[i - 1], c = p[i + 1], d = p[i + 2], q = p[i], dx = (4 * (b[0] + c[0]) - a[0] - d[0]) / 6 - q[0], dz = (4 * (b[1] + c[1]) - a[1] - d[1]) / 6 - q[1]; if (dx * dx + dz * dz < 4e-5) { still[i]++; continue; }
    let moved = false; for (const f of [1.25, .5, .15]) { const x = q[0] + dx * f, z = q[1] + dz * f; if (off(i, x, z) < reach && free(x, z)) { q[0] = x; q[1] = z; moved = true; break; } } if (!moved) still[i]++; else for (let m = Math.max(0, i - 2); m <= Math.min(n, i + 2); m++) still[m] = 0; }
  return polyline(p);
}
/** speed in m/s at every point of a line for a car with this much grip and these brakes, both in m/s2; slows down before the corner, not in it */
export function paceOf(line, hold, brake, top = 90) {
  const { points: p, cum } = line, n = p.length, v = new Float32Array(n).fill(top); for (let i = 1; i < n - 1; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), h0 = Math.atan2(p[i][0] - p[a][0], p[i][1] - p[a][1]), h1 = Math.atan2(p[b][0] - p[i][0], p[b][1] - p[i][1]), bend = Math.abs(wrapAngle(h1 - h0)) / ((cum[b] - cum[a]) / 2); if (bend > 1e-4) v[i] = Math.min(top, Math.sqrt(hold / bend)); }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * (cum[i + 1] - cum[i]))); return v;
}
/** the same, between two points */
export const paceAt = (line, pace, s) => { const c = line.cum; let lo = 1, hi = c.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; } const t = Math.max(0, Math.min(1, (s - c[lo - 1]) / (c[lo] - c[lo - 1] || 1))); return pace[lo - 1] + (pace[lo] - pace[lo - 1]) * t; };
/** room for a car: on the road, clear of parked cars, posts and walls */
export const roomFor = col => (x, z) => { for (const [a, b] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (col.surface(x + a, z + b) < 1) return false; const h = col.probe(x, z, 1.5); return !h || h.depth <= 0; };
