// Collision queries against the city plan.
import { PROPS } from './city.js'; import { SpatialGrid, boxCorners, boxDistance, insideConvex } from './geometry.js'; import { SPEC } from './vehicle.js';
export function createCollision(city) {
  const solids = new SpatialGrid(16), posts = new SpatialGrid(16), blocks = new SpatialGrid(32);
  const bound = (box, m) => { const c = boxCorners(box), x = c.map(p => p[0]), z = c.map(p => p[1]); return [Math.min(...x) - m, Math.min(...z) - m, Math.max(...x) + m, Math.max(...z) + m]; };
  const addBox = b => solids.insert(...bound(b, 1.5), b);
  for (const b of city.buildings) addBox(b);
  for (const p of city.parked) addBox({ x: p.x, z: p.z, heading: p.heading, w: 1.86, d: 4.4, parked: p });
  for (const p of city.props) if (p.kind === 'container') addBox({ x: p.x, z: p.z, heading: p.heading, w: 2.44, d: 6.06 }); else posts.insert(p.x - 2, p.z - 2, p.x + 2, p.z + 2, p);
  for (const b of city.blocks) { const x = b.outline.map(p => p[0]), z = b.outline.map(p => p[1]); blocks.insert(Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z), b); }
  const smashed = [];
  const probe = (x, z, r, test) => {
    let best = null; const take = (depth, nx, nz) => { if (depth > 0 && (!best || depth > best.depth)) best = { depth, nx, nz }; };
    for (const b of solids.at(x, z)) { const d = boxDistance(b, x, z); take(r - d.dist, d.nx, d.nz); }
    for (const p of posts.at(x, z)) { if (p.down) continue; const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1e-6, pr = p.solid ? Math.min(p.r, .3) : p.r * .7; if (d < r + pr) p.solid ? take(r + pr - d, dx / d, dz / d) : test?.(p); }
    for (let i = 0, W = city.wall; i < W.length; i++) { const a = W[i], b = W[(i + 1) % W.length], ux = b[0] - a[0], uz = b[1] - a[1], l = Math.hypot(ux, uz); if (l < 1e-6) continue; const d = (ux * (z - a[1]) - uz * (x - a[0])) / l; take(r - d, -uz / l, ux / l); }
    return best;
  };
  const surface = (x, z) => { for (const b of blocks.at(x, z)) if (b.kind !== 'lot' && insideConvex(b.outline, x, z)) return b.kind === 'park' ? .7 : .9; return 1; };
  return {
    smashed, surface, probe, isRoad: (x, z) => surface(x, z) === 1,
    /** three circles along the car; the deepest contact wins */
    collide(c, others = null) {
      let best = null; const R = (c.w ?? SPEC.width) / 2, reach = (c.d ?? SPEC.length) / 2 - R, s = Math.sin(c.heading), k = Math.cos(c.heading), smash = p => { if (c.speed > 3) { p.down = true; smashed.push({ prop: p, vx: c.vx, vz: c.vz }); c.vx *= .985; c.vz *= .985; } };
      for (const o of [-reach, 0, reach]) { const x = c.x + s * o, z = c.z + k * o, h = probe(x, z, R, smash); if (h && (!best || h.depth > best.depth)) best = h;
        for (const q of others ?? []) { if (q === c || Math.abs(q.x - c.x) > 9 || Math.abs(q.z - c.z) > 9) continue; const d = boxDistance({ x: q.x, z: q.z, heading: q.heading, w: q.w ?? SPEC.width, d: q.d ?? SPEC.length }, x, z), depth = R - d.dist; if (depth > 0 && (!best || depth > best.depth)) best = { depth, nx: d.nx, nz: d.nz, vx: q.vx ?? 0, vz: q.vz ?? 0, car: q }; } }
      return best;
    },
  };
}
export { PROPS };
