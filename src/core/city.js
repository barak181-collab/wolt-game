// Deterministic city plan: streets, blocks, buildings and street furniture as plain data. Nothing here renders.
// The ground is asphalt everywhere; raised blocks are placed on it, so every gap between blocks is a road and junctions close by themselves.
import { createRng, hashSeed } from './rng.js';
import { SpatialGrid, boxCorners, boxDistance, boxesOverlap, insetPolygon, insideConvex, roundCorners } from './geometry.js';

export const ROAD = { highway: 30, avenue: 23, street: 14 };
export const ZONES = ['downtown', 'neon', 'residential', 'industrial'];
export const STYLES = ['glass', 'concrete', 'brick', 'stucco', 'artdeco', 'warehouse'];
export const SIDEWALK = 4.6;
export const RING_RADIUS = 78;

const ZONE_RULES = {
  downtown: { styles: ['glass', 'glass', 'concrete', 'artdeco'], floors: [9, 38], width: [22, 38], depth: [20, 30], shop: .7 },
  neon: { styles: ['artdeco', 'brick', 'stucco', 'concrete'], floors: [2, 8], width: [12, 26], depth: [15, 24], shop: .95 },
  residential: { styles: ['stucco', 'brick', 'stucco', 'concrete'], floors: [2, 6], width: [13, 24], depth: [12, 20], shop: .3 },
  industrial: { styles: ['warehouse', 'warehouse', 'brick'], floors: [1, 3], width: [24, 46], depth: [22, 34], shop: .06 },
};

export function generateCity(seed = 2015, size = 11) {
  const lay = createRng(hashSeed(seed, 1));
  // ---- street lines
  const axis = salt => {
    const r = createRng(hashSeed(seed, salt)), at = [0]; for (let i = 0; i < size; i++) at.push(at[i] + (i === 0 || i === size - 1 ? r.range(124, 140) : r.range(88, 128)));
    const mid = at[size] / 2; return at.map(v => v - mid);
  };
  const X = axis(2), Z = axis(3), last = size;
  const classOf = i => i === 0 || i === last ? 'highway' : i % 3 === 0 ? 'avenue' : 'street';
  const nodes = [];
  for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) {
    const jx = i === 0 || i === last ? 0 : lay.range(-10, 10), jz = j === 0 || j === last ? 0 : lay.range(-10, 10);
    nodes.push({ id: nodes.length, x: X[i] + jx, z: Z[j] + jz, edges: [], signal: false });
  }
  const node = (i, j) => nodes[j * (size + 1) + i];
  const isCorner = (i, j) => (i === 0 || i === last) && (j === 0 || j === last);

  // ---- edges
  const edges = [];
  const addEdge = (a, b, cls, points) => {
    const cum = [0]; for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const e = { id: edges.length, a: a.id, b: b.id, cls, width: ROAD[cls], points, cum, length: cum.at(-1), lanes: cls === 'street' ? 1 : cls === 'avenue' ? 2 : 3 };
    edges.push(e); a.edges.push(e.id); b.edges.push(e.id);
  };
  const straight = (a, b) => [[a.x, a.z], [b.x, b.z]];
  for (let j = 0; j <= size; j++) for (let i = 0; i < size; i++) if (!isCorner(i, j) && !isCorner(i + 1, j)) addEdge(node(i, j), node(i + 1, j), classOf(j), straight(node(i, j), node(i + 1, j)));
  for (let i = 0; i <= size; i++) for (let j = 0; j < size; j++) if (!isCorner(i, j) && !isCorner(i, j + 1)) addEdge(node(i, j), node(i, j + 1), classOf(i), straight(node(i, j), node(i, j + 1)));
  for (const [i, j] of [[0, 0], [last, 0], [last, last], [0, last]]) {          // the ring bends instead of turning a corner
    const c = node(i, j), a = node(i, j ? last - 1 : 1), b = node(i ? last - 1 : 1, j);
    const tri = roundCorners([[a.x, a.z], [c.x, c.z], [b.x, b.z]], [0.01, RING_RADIUS, 0.01], .1, .98).slice(3, -3);
    addEdge(a, b, 'highway', [[a.x, a.z], ...tri, [b.x, b.z]]);
  }
  for (const n of nodes) n.signal = n.edges.length === 4 && n.edges.some(e => edges[e].cls === 'avenue');

  // ---- outer wall of the ring road
  const pad = ROAD.highway / 2, wall = roundCorners([[X[0] - pad, Z[0] - pad], [X[last] + pad, Z[0] - pad], [X[last] + pad, Z[last] + pad], [X[0] - pad, Z[last] + pad]], Array(4).fill(RING_RADIUS + pad), .06);

  // ---- blocks
  const reach = X[last], zoneAt = (x, z) => {
    const u = x / reach, v = z / Z[last]; if (v > .52) return 'industrial'; if (Math.hypot(u + .08, v + .05) < .36) return 'downtown';
    return Math.abs(v - .2) < .3 && u > -.7 || Math.abs(u) < .22 ? 'neon' : 'residential';
  };
  const blocks = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const quad = [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)].map(n => [n.x, n.z]), cls = [classOf(j), classOf(i + 1), classOf(j + 1), classOf(i)];
    const kerb = insetPolygon(quad, cls.map(c => ROAD[c] / 2)), cx = quad.reduce((s, p) => s + p[0], 0) / 4, cz = quad.reduce((s, p) => s + p[1], 0) / 4;
    const corner = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([p, q]) => isCorner(p, q) ? RING_RADIUS - ROAD.highway / 2 : 7);
    const zone = zoneAt(cx, cz), r = createRng(hashSeed(seed, 10, i, j)), roll = r.next();
    const kind = corner.some(c => c > 20) ? 'park' : zone === 'industrial' && roll < .28 ? 'lot' : zone !== 'downtown' && roll > .93 ? 'park' : zone === 'downtown' && roll > .92 ? 'lot' : 'built';
    blocks.push({ id: blocks.length, i, j, zone, kind, x: cx, z: cz, cls, corners: kerb, outline: roundCorners(kerb, corner, .18, .8) });
  }

  const city = { seed, size, nodes, edges, blocks, wall, buildings: [], props: [], parked: [], bounds: [X[0] - pad, Z[0] - pad, X[last] + pad, Z[last] + pad] };
  const taken = new SpatialGrid(16);
  for (const b of blocks) { if (b.kind === 'built') placeBuildings(city, b, taken); furnish(city, b, taken); }
  return city;
}

function placeBuildings(city, block, taken) {
  const rules = ZONE_RULES[block.zone], plot = insetPolygon(block.corners, [SIDEWALK, SIDEWALK, SIDEWALK, SIDEWALK]), placed = [];
  for (let side = 0; side < 4; side++) {
    const r = createRng(hashSeed(city.seed, 20, block.id, side)), a = plot[side], b = plot[(side + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], inward = [-t[1], t[0]];
    for (let u = .4; u < L - 9;) {
      const w = Math.min(r.range(...rules.width), L - u - .4), style = r.pick(rules.styles), seed = r.int(1, 1e6), k = r.next();
      const floors = Math.round(rules.floors[0] + (rules.floors[1] - rules.floors[0]) * k ** (block.zone === 'downtown' ? 1.5 : 1.1)), shop = r.chance(rules.shop), gap = r.chance(.2) ? r.range(2.5, 6) : .35;
      let done = false;
      for (let d = r.range(...rules.depth); d >= 9 && !done; d *= .8) {
        const m = u + w / 2, heading = Math.atan2(-inward[0], -inward[1]);          // the front looks at the street
        const box = { x: a[0] + t[0] * m + inward[0] * d / 2, z: a[1] + t[1] * m + inward[1] * d / 2, heading, w, d };
        if (!boxCorners(box, -.05).every(p => insideConvex(plot, p[0], p[1])) || placed.some(o => boxesOverlap(box, o, .15))) continue;
        const storey = style === 'warehouse' ? 5.2 : style === 'glass' ? 3.8 : 3.3, ground = shop ? 4.6 : style === 'warehouse' ? 5.2 : 3.8;
        const building = { id: city.buildings.length, block: block.id, zone: block.zone, ...box, style, floors, storey, ground, shop, seed, height: ground + (floors - 1) * storey + .9, tiers: [] };
        if (floors > 15) { const s = r.range(.62, .82), up = Math.round(floors * r.range(.15, .4)); building.tiers.push({ scale: s, from: building.height, height: up * storey }); }
        placed.push(building); city.buildings.push(building); done = true;
        const c = boxCorners(box), xs = c.map(p => p[0]), zs = c.map(p => p[1]); taken.insert(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), { box });
      }
      u += done ? w + gap : 6;
    }
  }
}

/** What stands at the kerb: how often, how much room it needs, whether a car can knock it over. */
export const PROPS = {
  lamp: { every: 27, r: .35, inset: .75, solid: true }, signal: { r: .35, inset: .8, solid: true }, tree: { every: 15, r: .9, inset: 1.35, solid: true }, palm: { every: 17, r: .6, inset: 1.35, solid: true },
  bench: { every: 34, r: 1.1, inset: 2.0 }, bin: { every: 38, r: .45, inset: 1.0 }, hydrant: { every: 58, r: .35, inset: .7 }, meter: { every: 12, r: .2, inset: .55 }, bollard: { every: 21, r: .2, inset: .5 },
  cabinet: { every: 72, r: .7, inset: 3.6 }, newsbox: { every: 64, r: .5, inset: 1.0 }, sign: { every: 46, r: .2, inset: .6 }, shelter: { every: 170, r: 2.4, inset: 2.1, solid: true }, barrier: { every: 9, r: 1.0, inset: .7 }, container: { r: 3.4, solid: true }, cone: { r: .3 },
};
/** a ring walk and four ways in from the corners, as centre lines */
export function parkPaths(b) { const R = 21, ring = Array.from({ length: 33 }, (_, i) => [b.x + Math.sin(i / 16 * Math.PI) * R, b.z + Math.cos(i / 16 * Math.PI) * R]); return [ring, ...b.corners.map(([x, z]) => { const l = Math.hypot(x - b.x, z - b.z), u = [(x - b.x) / l, (z - b.z) / l], far = l - 13, n = 8; return Array.from({ length: n + 1 }, (_, i) => { const d = R + (far - R) * i / n; return [b.x + u[0] * d, b.z + u[1] * d]; }); })]; }
function furnish(city, block, taken) {
  const plant = (kind, x, z, heading, r, extra = {}) => {
    const near = taken.at(x, z), R = PROPS[kind].r;
    for (const o of near) if (o.box ? boxDistance(o.box, x, z).dist < R : Math.hypot(o.x - x, o.z - z) < o.r + R) return false;
    if (!insideConvex(block.outline, x, z)) return false;
    const p = { kind, x, z, heading, r: R, solid: !!PROPS[kind].solid, variant: r.int(0, 7), scale: r.range(.92, 1.1), block: block.id, ...extra }; city.props.push(p); taken.insert(x - 4, z - 4, x + 4, z + 4, p); return true;
  };
  const base = createRng(hashSeed(city.seed, 30, block.id)); let r = base;
  for (let side = 0; side < 4; side++) {
    r = createRng(hashSeed(city.seed, 31, block.id, side)); const a = block.corners[side], b = block.corners[(side + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-t[1], t[0]], cls = block.cls[side], out = Math.atan2(-n[0], -n[1]), clear = block.outline.length > 40 && block.kind === 'park' ? 26 : 11;
    const at = (u, inset) => [a[0] + t[0] * u + n[0] * inset, a[1] + t[1] * u + n[1] * inset], row = (kind, offset = 0, p = 1, extra) => { const o = PROPS[kind], c = Math.max(1, Math.round((L - clear * 2) / o.every)), s = (L - clear * 2) / c; for (let q = 0; q < c; q++) if (r.chance(p)) plant(kind, ...at(clear + (q + .5 + offset) * s, o.inset), out, r, extra); };
    if (cls !== 'highway') plant('signal', ...at(9, PROPS.signal.inset), out, r, { side });
    const street = side % 2 ? 100 + block.i + (side === 1 ? 1 : 0) : block.j + (side === 2 ? 1 : 0); row('lamp', 0, 1, { warm: createRng(hashSeed(city.seed, 33, street)).chance(.42) ? 1 : 0 });
    if (block.kind === 'lot') { row('barrier', 0, .55); continue; }
    if (cls === 'highway') { row('barrier', 0, .9); row(block.zone === 'residential' ? 'palm' : 'tree', .3, .6); continue; }
    if (block.zone !== 'industrial') { row(cls === 'avenue' ? 'palm' : 'tree', .33, .75); row('bench', .2, .6); row('meter', .1, cls === 'street' ? .7 : .2); row('newsbox', .4, .5); if (cls === 'avenue') row('shelter', .25, .8); }
    row('bin', -.3, .7); row('hydrant', .15, .8); row('bollard', .45, .5); row('cabinet', -.2, .7); row('sign', .37, .8);
    if (cls === 'street') for (let u = 14; u < L - 14; u += 6.3) if (r.chance(block.zone === 'industrial' ? .25 : .5)) { const [x, z] = at(u, -1.15); city.parked.push({ x, z, heading: Math.atan2(t[0], t[1]) + (r.chance(.12) ? Math.PI : 0), model: r.int(0, 3), paint: r.int(0, 9), seed: r.int(0, 999) }); }
  }
  r = base;
  if (block.kind === 'lot') {
    const plot = insetPolygon(block.corners, [9, 9, 9, 9]), [p, q, , s] = plot;
    for (let k = 0; k < (block.zone === 'industrial' ? 5 : 0); k++) { const u = r.chance(.5) ? r.range(.02, .12) : r.range(.88, .98), v = r.range(.1, .9); plant('container', p[0] + (q[0] - p[0]) * u + (s[0] - p[0]) * v, p[1] + (q[1] - p[1]) * u + (s[1] - p[1]) * v, Math.atan2(s[0] - p[0], s[1] - p[1]), r, { stack: r.int(1, 3) }); }
  } else if (block.kind === 'park') {
    const inside = insetPolygon(block.corners, [7, 7, 7, 7]), ok = (x, z) => insideConvex(inside, x, z) && insideConvex(block.outline, x, z); parkPaths(block).forEach((way, w) => { way.forEach(([x, z], i) => { if (!ok(x, z)) return; if (w ? i === 4 : i % 8 === 4 && i < 32) { const a = Math.atan2(block.x - x, block.z - z) + (w ? Math.PI / 2 : 0); plant('lamp', x - Math.sin(a) * 2.3, z - Math.cos(a) * 2.3, a, r, { warm: 1 }); } taken.insert(x - 3, z - 3, x + 3, z + 3, { x, z, r: 1.9 }); }); });
    for (let k = 0; k < 46; k++) { const x = block.x + r.range(-52, 52), z = block.z + r.range(-52, 52); if (insideConvex(insetPolygon(block.corners, [6, 6, 6, 6]), x, z) && insideConvex(block.outline, x, z)) plant(r.chance(.75) ? 'tree' : 'bench', x, z, r.range(0, 6.28), r); } }
}
