// Lanes, routes and signals over the street graph. Forward is (sin h, cos h); right is (-cos h, sin h). Traffic keeps right.
import { SpatialGrid, wrapAngle } from './geometry.js';
export const SIGNAL = { cycle: 26, green: 10.5, amber: 2.2 };
export function polyline(points) { const cum = [0]; for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])); return { points, cum, length: cum.at(-1) }; }
/** [x, z, heading] at arc length s */
export function sample(line, s) {
  const { points: p, cum } = line; let lo = 1, hi = p.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
  const a = p[lo - 1], b = p[lo], l = cum[lo] - cum[lo - 1] || 1e-6, t = Math.min(1, Math.max(0, (s - cum[lo - 1]) / l)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])];
}
export function shift(points, right) { return points.map((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], h = Math.atan2(b[0] - a[0], b[1] - a[1]); return [p[0] - Math.cos(h) * right, p[1] + Math.sin(h) * right]; }); }

export function createNav(city) {
  const { nodes, edges } = city, other = (e, n) => e.a === n ? e.b : e.a, grid = new SpatialGrid(40);
  for (const e of edges) for (let i = 1; i < e.points.length; i++) { const [a, b] = [e.points[i - 1], e.points[i]]; grid.insert(Math.min(a[0], b[0]) - 45, Math.min(a[1], b[1]) - 45, Math.max(a[0], b[0]) + 45, Math.max(a[1], b[1]) + 45, [e, i]); }
  /** nearest point on a street: { edge, s, dist, x, z, heading } */
  const project = (x, z) => { let best = null; for (const [e, i] of grid.at(x, z)) { const a = e.points[i - 1], b = e.points[i], ux = b[0] - a[0], uz = b[1] - a[1], L = ux * ux + uz * uz || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / L)), px = a[0] + ux * t, pz = a[1] + uz * t, dist = Math.hypot(x - px, z - pz); if (!best || dist < best.dist) best = { edge: e, s: e.cum[i - 1] + Math.sqrt(L) * t, dist, x: px, z: pz, heading: Math.atan2(ux, uz) }; } return best; };
  /** shortest list of node ids, by time rather than distance */
  const route = (from, to) => { const pace = { highway: .62, avenue: .82, street: 1 }, cost = new Map([[from, 0]]), via = new Map(), open = new Set([from]); while (open.size) { let n = null; for (const i of open) if (n === null || cost.get(i) < cost.get(n)) n = i; if (n === to) break; open.delete(n); for (const id of nodes[n].edges) { const e = edges[id], m = other(e, n), c = cost.get(n) + e.length * pace[e.cls]; if (c < (cost.get(m) ?? 1e9)) { cost.set(m, c); via.set(m, n); open.add(m); } } } const out = [to]; while (out[0] !== from) { const v = via.get(out[0]); if (v === undefined) return null; out.unshift(v); } return out; };
  const between = (a, b) => edges[nodes[a].edges.find(id => other(edges[id], a) === b)];
  /** smooth drivable line through a list of nodes, kept a little right of the centre */
  const trace = (ids, right = 2.4) => { const raw = []; for (let i = 1; i < ids.length; i++) { const e = between(ids[i - 1], ids[i]), pts = e.a === ids[i - 1] ? e.points : [...e.points].reverse(), l = polyline(pts); for (let s = i > 1 ? 4 : 0; s < l.length; s += 4) raw.push(sample(l, s).slice(0, 2)); } raw.push([nodes[ids.at(-1)].x, nodes[ids.at(-1)].z]); let p = raw; for (let r = 0; r < 5; r++) p = p.map((q, i) => i && i < p.length - 1 ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] : q); return polyline(shift(p, right)); };
  /** 0 green, 1 amber, 2 red for traffic entering `node` with this heading */
  const light = (n, heading, t) => { if (!nodes[n].signal) return 0; const across = Math.abs(Math.sin(heading)) > .707 ? 1 : 0, f = (t + n * 5.7 + across * SIGNAL.cycle / 2) % SIGNAL.cycle; return f < SIGNAL.green ? 0 : f < SIGNAL.green + SIGNAL.amber ? 1 : 2; };

  const lanes = new Map(), links = new Map(), room = n => Math.max(...nodes[n].edges.map(i => edges[i].width / 2)) + 3.5;
  const lane = (e, fwd, k = 0) => { const key = e.id * 16 + (fwd ? 8 : 0) + k; let l = lanes.get(key); if (l) return l; const pts = fwd ? e.points : [...e.points].reverse(), base = polyline(pts), a = room(fwd ? e.a : e.b), b = room(fwd ? e.b : e.a), out = [], n = Math.max(2, Math.ceil((base.length - a - b) / 6)), half = e.width / 2 - (e.cls === 'street' ? 2.4 : e.cls === 'highway' ? 1.4 : .6), off = half / e.lanes * (e.cls === 'street' ? .52 : k + .5); for (let i = 0; i <= n; i++) { const [x, z, h] = sample(base, a + (base.length - a - b) * i / n); out.push([x - Math.cos(h) * off, z + Math.sin(h) * off]); } l = polyline(out); Object.assign(l, { edge: e, fwd, k, key, to: fwd ? e.b : e.a, cars: [] }); lanes.set(key, l); return l; };
  const link = (a, b) => { const key = a.key * 1e5 + b.key; let l = links.get(key); if (l) return l; const [x0, z0, h0] = sample(a, a.length), [x1, z1, h1] = sample(b, 0), d = Math.hypot(x1 - x0, z1 - z0) * .42, P = [[x0, z0], [x0 + Math.sin(h0) * d, z0 + Math.cos(h0) * d], [x1 - Math.sin(h1) * d, z1 - Math.cos(h1) * d], [x1, z1]], pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10, m = 1 - t; pts.push([0, 1].map(q => m ** 3 * P[0][q] + 3 * m * m * t * P[1][q] + 3 * m * t * t * P[2][q] + t ** 3 * P[3][q])); } l = Object.assign(polyline(pts), { link: true, node: a.to, next: b, turn: wrapAngle(h1 - h0), cars: [] }); links.set(key, l); return l; };
  const exits = l => nodes[l.to].edges.filter(id => id !== l.edge.id).map(id => edges[id]);
  return { project, route, trace, light, lane, link, exits, between, other, room };
}
