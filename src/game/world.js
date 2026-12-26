// Collision + map queries over the OSM geometry (uniform grids, no rendering).
const CELL = 12, key = (i, j) => i * 73856093 ^ j * 19349663;
class Grid { constructor() { this.m = new Map(); } add(x0, z0, x1, z1, v) { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = key(i, j); const a = this.m.get(k); a ? a.push(v) : this.m.set(k, [v]); } } at(x, z) { return this.m.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []; } }
export function createWorld(map) {
  const walls = new Grid(), discs = new Grid(), roads = new Grid(), tris = new Grid(), P = .6;
  for (const b of map.buildings) if (b.b < 250) for (let i = 0; i < b.e.length; i += 8) { const [ax, az, bx, bz] = b.e.slice(i, i + 4).map(v => v / 100); walls.add(Math.min(ax, bx) - P, Math.min(az, bz) - P, Math.max(ax, bx) + P, Math.max(az, bz) + P, [ax, az, bx, bz, b.e[i + 4], b.e[i + 5]]); }
  const disc = (x, z, r) => discs.add(x - r - P, z - r - P, x + r + P, z + r + P, [x, z, r]);
  for (let i = 0; i < map.trees.length; i += 4) disc(map.trees[i] / 100, map.trees[i + 1] / 100, .28);
  for (let i = 0; i < map.lamps.length; i += 5) disc(map.lamps[i] / 100, map.lamps[i + 1] / 100, .12);
  for (let i = 0; i < map.props.length; i += 4) disc(map.props[i] / 100, map.props[i + 1] / 100, .4);
  for (let i = 0; i < map.cars.length; i += 5) { const x = map.cars[i] / 100, z = map.cars[i + 1] / 100, h = map.cars[i + 2]; for (const o of [-1.45, -.72, 0, .72, 1.45]) disc(x + Math.sin(h) * o, z + Math.cos(h) * o, .84); }
  for (const s of map.streets) for (let i = 0; i < s.p.length - 2; i += 2) { const q = s.p.slice(i, i + 4).map(v => v / 100), [a, b, c, d] = q; roads.add(Math.min(a, c) - 14, Math.min(b, d) - 14, Math.max(a, c) + 14, Math.max(b, d) + 14, [a, b, c, d, s]); }
  for (const t of Object.values(map.ground.road)) for (let i = 0; i < t.length; i += 6) { const q = Array.from(t.subarray(i, i + 6), v => v / 100); tris.add(Math.min(q[0], q[2], q[4]), Math.min(q[1], q[3], q[5]), Math.max(q[0], q[2], q[4]), Math.max(q[1], q[3], q[5]), q); }
  const sea = new Grid(); for (const t of Object.values(map.ground.sea ?? {})) for (let i = 0; i < t.length; i += 6) { const q = Array.from(t.subarray(i, i + 6), v => v / 100); sea.add(Math.min(q[0], q[2], q[4]), Math.min(q[1], q[3], q[5]), Math.max(q[0], q[2], q[4]), Math.max(q[1], q[3], q[5]), q); }
  const within = (g, x, z) => { for (const q of g.at(x, z)) { const c = (a, b, d, e) => (d - a) * (z - b) - (e - b) * (x - a), p = c(q[0], q[1], q[2], q[3]), r = c(q[2], q[3], q[4], q[5]), s = c(q[4], q[5], q[0], q[1]); if ((p >= 0 && r >= 0 && s >= 0) || (p <= 0 && r <= 0 && s <= 0)) return true; } return false; };
  let dry = [0, 0]; const world = { bodies: null };
  const [X0, Z0, X1, Z1] = map.bounds.map(v => v / 100);
  const m = 8;                                            // the ride stops this far inside the map edge
  const fixed = (x, z, r) => {
      let dx = 0, dz = 0, nx = 0, nz = 0, hit = false; const out = (ux, uz, d) => { dx += ux * d; dz += uz * d; nx = ux; nz = uz; hit = true; };
      // map edge, then posts and cars, then walls: walls get the last word, and corners need a few passes
      for (let pass = 0; pass < 3; pass++) {
        const px = x + dx, pz = z + dz; if (px < X0 + m) out(1, 0, X0 + m - px); if (px > X1 - m) out(-1, 0, px - X1 + m); if (pz < Z0 + m) out(0, 1, Z0 + m - pz); if (pz > Z1 - m) out(0, -1, pz - Z1 + m);
        for (const [cx, cz, cr] of discs.at(x + dx, z + dz)) { const vx = x + dx - cx, vz = z + dz - cz, d = Math.hypot(vx, vz) || 1e-6; if (d < cr + r) out(vx / d, vz / d, cr + r - d); }
        for (const [ax, az, bx, bz, ex, ez] of walls.at(x + dx, z + dz)) { const px = x + dx, pz = z + dz, ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * ux + (pz - az) * uz) / (ux * ux + uz * uz))), vx = px - ax - ux * t, vz = pz - az - uz * t, d = Math.hypot(vx, vz), s = vx * ex + vz * ez; if (d >= r) continue; if (s < 0 && t > 0 && t < 1) out(ex, ez, r + d); else if (d > 1e-6 && s >= 0) out(vx / d, vz / d, r - d); }
      }
      return hit ? [dx, dz, nx, nz] : null;
    };
  return Object.assign(world, {
    post: (x, z, r) => disc(x, z, r), clear: fixed, solid: (x, z, r) => !!fixed(x, z, r), wet: (x, z) => within(sea, x, z),
    inBounds: (x, z) => x > X0 + m && x < X1 - m && z > Z0 + m && z < Z1 - m,
    /** static world first, then whatever is driving or walking nearby: a hit on those carries their velocity */
    push(x, z, r) {
      if (within(sea, x, z)) { const dx = dry[0] - x, dz = dry[1] - z, d = Math.hypot(dx, dz) || 1; return [dx, dz, dx / d, dz / d]; } dry[0] = x; dry[1] = z;
      let h = fixed(x, z, r); for (const [cx, cz, cr, vx, vz, who] of world.bodies?.(x, z) ?? []) { const ax = x + (h?.[0] ?? 0) - cx, az = z + (h?.[1] ?? 0) - cz, d = Math.hypot(ax, az) || 1e-6; if (d < cr + r) { h = [(h?.[0] ?? 0) + ax / d * (cr + r - d), (h?.[1] ?? 0) + az / d * (cr + r - d), ax / d, az / d, vx, vz]; if (who) who.hit = 1; } }
      return h;
    },
    onRoad: (x, z) => within(tris, x, z),
    street(x, z) { let best = null, bd = 16; for (const [a, b, c, d, s] of roads.at(x, z)) { if (!s.n) continue; const ux = c - a, uz = d - b, t = Math.max(0, Math.min(1, ((x - a) * ux + (z - b) * uz) / (ux * ux + uz * uz || 1))), k = Math.hypot(x - a - ux * t, z - b - uz * t); if (k < bd) { bd = k; best = { name: s.n, heading: Math.atan2(ux, uz), oneway: !!s.o, dist: k, t: [a + ux * t, b + uz * t] }; } } return best; },
  });
}
