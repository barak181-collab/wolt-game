// What lines the ring road. Everything stands behind the outer wall, so nothing here can be hit and driving is unchanged.
import { createRng, hashSeed } from './rng.js';
export const MAST = { every: 36, back: 1.3, arm: 5.6, y: 11.2 }, VERGE = 14, SEA = 235, WALL_RADIUS = 93;
/** distance outside the wall; negative inside the city */
export function shoreDistance(city, x, z) { const [x0, z0, x1, z1] = city.bounds, a = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + WALL_RADIUS, b = Math.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 + WALL_RADIUS; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - WALL_RADIUS; }
export function planHighway(city) {
  const W = city.wall, cum = [0]; W.forEach((p, i) => { const q = W[(i + 1) % W.length]; cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }); const length = cum.at(-1), [x0, z0, x1, z1] = city.bounds, r = createRng(hashSeed(city.seed, 150));
  /** a point `out` metres behind the wall; `run` is the way the outer lanes drive */
  const at = (s, out = 0) => { s = ((s % length) + length) % length; let i = 0; while (cum[i + 1] <= s) i++; const a = W[i], b = W[(i + 1) % W.length], l = cum[i + 1] - cum[i], t = (s - cum[i]) / l, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], o = [u[1], -u[0]], x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return { x: x + o[0] * out, z: z + o[1] * out, out: o, run: [o[1], -o[0]], bend: Math.min(x - x0, x1 - x) < WALL_RADIUS - 1 && Math.min(z - z0, z1 - z) < WALL_RADIUS - 1 }; };
  const head = (x, z) => Math.atan2(x, z), n = Math.round(length / MAST.every), step = length / n, masts = [], gantries = [], boards = [], studs = [], chevrons = [], palms = [];
  for (let i = 0; i < n; i++) { const s = (i + .5) * step, p = at(s, MAST.back); masts.push({ x: p.x, z: p.z, heading: head(-p.out[0], -p.out[1]) });
    const g = at(s + step / 2, MAST.back); if (i % 9 === 2 && !g.bend && !at(s + step / 2 + 30).bend) gantries.push({ x: g.x, z: g.z, heading: head(-g.run[0], -g.run[1]), out: g.out, run: g.run, face: gantries.length });
    const b = at(s + step / 2, 8.5); if (i % 9 === 6 && !b.bend) { const q = [-b.run[0] * .86 - b.out[0] * .5, -b.run[1] * .86 - b.out[1] * .5]; boards.push({ x: b.x, z: b.z, heading: head(...q), out: b.out, face: boards.length }); } }
  for (let s = 0; s < length; s += 9) { const p = at(s, -.03); studs.push({ x: p.x, z: p.z, heading: head(-p.out[0], -p.out[1]) }); }
  for (let s = 0; s < length; s += 11) { const p = at(s, .25); if (p.bend) chevrons.push({ x: p.x, z: p.z, heading: head(-p.run[0] * .8 - p.out[0] * .6, -p.run[1] * .8 - p.out[1] * .6) }); }
  for (let s = 8; s < length; s += r.range(11, 26)) { const p = at(s, r.range(4.5, 11)); if ([...gantries, ...boards].some(b => { const dx = p.x - b.x, dz = p.z - b.z; return Math.hypot(dx, dz) < (boards.includes(b) ? 34 : 9); }) || p.z > z1 - 40) continue; palms.push({ x: p.x, z: p.z, heading: r.range(0, 6.28), scale: r.range(.8, 1.15) }); }
  return { length, at, masts, gantries, boards, studs, chevrons, palms };
}
/** every street light in one list: where the bulb is, its colour and how strong */
export const lampHeads = (city, hw) => [...city.props.filter(p => p.kind === 'lamp').map(p => ({ x: p.x + Math.sin(p.heading) * 2.1, y: 8, z: p.z + Math.cos(p.heading) * 2.1, warm: p.warm, size: 34, power: .75 + .5 * ((p.x * 7.13 + p.z * 3.7) % 1 + 1) % 1 * .6 })), ...hw.masts.map(p => ({ x: p.x + Math.sin(p.heading) * MAST.arm, y: MAST.y, z: p.z + Math.cos(p.heading) * MAST.arm, warm: 1, size: 50, power: 1.75 }))];
