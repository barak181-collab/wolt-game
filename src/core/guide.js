// The way to a place on the map: a line along the streets, the next turn, and a new line when the driver goes another way.
import { wrapAngle } from './geometry.js'; import { nearestOn } from './driver.js'; import { polyline, sample } from './nav.js';
const TURN = .6, REACH = 24;
/** streets from one spot to another, as one line. `corners` holds the arc length of every junction passed. */
export function planWay(city, nav, from, to) {
  const a = nav.project(from.x, from.z), b = nav.project(to.x, to.z); if (!a || !b) return null; const cut = (e, s0, s1) => { const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 8)), l = { points: e.points, cum: e.cum }; return Array.from({ length: n + 1 }, (_, i) => sample(l, s0 + (s1 - s0) * i / n).slice(0, 2)); };
  const facing = (e, s, node) => { const h = sample({ points: e.points, cum: e.cum }, s)[2] + (node === e.a ? Math.PI : 0); return Math.cos(h - (from.heading ?? h)); }; let best = null;
  const span = e => e.cum.at(-1), offer = (pts, corners, cost) => { if (!best || cost < best.cost) best = { pts, corners, cost }; }, back = 90; /* turning round in the street is worth a detour of about this much */
  if (a.edge === b.edge) { const node = b.s > a.s ? a.edge.b : a.edge.a; offer(cut(a.edge, a.s, b.s), [], Math.abs(b.s - a.s) + (facing(a.edge, a.s, node) < 0 ? back : 0)); }
  for (const n of [a.edge.a, a.edge.b]) for (const m of [b.edge.a, b.edge.b]) { const ids = n === m ? [n] : nav.route(n, m); if (!ids) continue; const steps = ids.slice(1).map((id, i) => [nav.between(ids[i], id), ids[i]]); if (steps.some(([e]) => e === a.edge || e === b.edge)) continue; const parts = [cut(a.edge, a.s, n === a.edge.a ? 0 : span(a.edge)), ...steps.map(([e, at]) => e.a === at ? cut(e, 0, span(e)) : cut(e, span(e), 0)), cut(b.edge, m === b.edge.a ? 0 : span(b.edge), b.s)], pts = [], corners = []; let len = 0; parts.forEach((p, i) => { p.forEach((q, k) => { if (i && !k) return; if (pts.length) len += Math.hypot(q[0] - pts.at(-1)[0], q[1] - pts.at(-1)[1]); pts.push(q); }); if (i < parts.length - 1) corners.push(len); }); offer(pts, corners, len + (facing(a.edge, a.s, n) < 0 ? back : 0)); }
  if (!best) return null; const line = polyline(best.pts.length > 1 ? best.pts : [best.pts[0], [to.x, to.z]]);
  const turns = best.corners.map(s => { const h0 = sample(line, Math.max(0, s - REACH))[2], h1 = sample(line, Math.min(line.length, s + REACH))[2], d = wrapAngle(h1 - h0), [x, z] = sample(line, s); return { s, x, z, h: h0, dir: Math.sign(d), bend: Math.abs(d) }; }).filter(t => t.bend > TURN); return { line, turns };
}
export function createGuide(city, nav) {
  const g = { target: null, way: null, s: 0, left: 0, turn: null, events: [] }; let wait = 0, astray = 0, most = 0;
  const plan = car => { g.way = planWay(city, nav, car, g.target); g.s = most = astray = 0; if (!g.way) g.clear(); };
  g.clear = () => { g.target = g.way = g.turn = null; g.left = 0; }; g.set = (target, car) => { g.target = target; plan(car); if (g.target) look(car); return !!g.target; };
  const look = car => { const [s, off] = nearestOn(g.way.line, car.x, car.z, Math.max(0, g.s - 40), 140); g.s = s; most = Math.max(most, s); g.left = Math.max(0, g.way.line.length - s); const t = g.way.turns.find(t => t.s > s - 4); g.turn = t ? { ...t, dist: Math.max(0, t.s - s) } : null; return off; };
  g.update = (dt, car) => { if (!g.target) return; if (Math.hypot(g.target.x - car.x, g.target.z - car.z) < 13) { g.events.push({ type: 'arrived', target: g.target }); g.clear(); return; } wait -= dt; if (wait > 0) return; wait = .2; const off = look(car); astray = off > 30 || g.s < most - 45 ? astray + .2 : 0; if (astray > .5) { plan(car); if (g.target) look(car); } };
  return g;
}
