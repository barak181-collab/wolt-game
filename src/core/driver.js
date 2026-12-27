// A driver for rivals and patrol cars: pure pursuit on a line, braking for what the line does next.
import { clamp, wrapAngle } from './geometry.js'; import { polyline, sample } from './nav.js';
export const nearestOn = (line, x, z, from = 0, span = 60) => { let best = from, bd = 1e9; for (let s = Math.max(0, from - 8); s <= Math.min(line.length, from + span); s += 3) { const [a, b] = sample(line, s), d = Math.hypot(a - x, b - z); if (d < bd) { bd = d; best = s; } } return [best, bd]; };
/** the way by road from a car to a moving target */
export function pursuitLine(city, nav, c, me) { const a = nav.project(c.x, c.z), b = nav.project(me.x + me.vx * .8, me.z + me.vz * .8); if (!a || !b) return null; const n = city.nodes, d = id => Math.hypot(n[id].x - c.x, n[id].z - c.z), A = Math.cos(a.heading - Math.atan2(me.x - c.x, me.z - c.z)) > 0 ? a.edge.b : a.edge.a, B = d(b.edge.a) < d(b.edge.b) ? b.edge.a : b.edge.b, ids = a.edge === b.edge ? null : nav.route(A, B); return polyline([[c.x, c.z], ...(ids ? ids.map(i => [n[i].x, n[i].z]) : []), [me.x, me.z]]); }
export function followLine(d, car, input, dt, { pace = 1, others = [], limit = 70 } = {}) {
  const [s, off] = nearestOn(d.line, car.x, car.z, d.s ?? 0); d.s = s; d.off = off; const V = car.speed, look = 7 + V * .42, [tx0, tz0, th] = sample(d.line, Math.min(d.line.length, s + look)); let side = 0;
  // go round whatever is slower ahead
  for (const o of others) { if (o === car) continue; const dx = o.x - car.x, dz = o.z - car.z, f = dx * Math.sin(car.heading) + dz * Math.cos(car.heading), r = -dx * Math.cos(car.heading) + dz * Math.sin(car.heading), closing = V - (o.speed ?? 0) * Math.cos((o.heading ?? 0) - car.heading); if (f > 0 && f < 8 + closing * 1.4 && Math.abs(r) < 2.6 && closing > 0) side = r > 0 ? -2.9 : 2.9; }
  d.side = (d.side ?? 0) + (side - (d.side ?? 0)) * Math.min(1, dt * 3); const tx = tx0 - Math.cos(th) * d.side, tz = tz0 + Math.sin(th) * d.side;
  let vmax = limit; for (let m = 6; m < 30 + V * 1.9; m += 9) { const a = sample(d.line, Math.min(d.line.length, s + m))[2], b = sample(d.line, Math.min(d.line.length, s + m + 10))[2], bend = Math.abs(wrapAngle(b - a)) / 10; if (bend > .004) vmax = Math.min(vmax, Math.sqrt((11.5 * pace / bend) + 2 * 10.5 * Math.max(0, m - 5))); }
  const e = wrapAngle(Math.atan2(tx - car.x, tz - car.z) - car.heading); input.steer = clamp(e * 3.1, -1, 1); if (Math.abs(e) > .8) vmax = Math.min(vmax, 9);
  input.gas = V < vmax ? 1 : 0; input.brake = V > vmax + 1.5 ? clamp((V - vmax) * .25, .15, 1) : 0; input.handbrake = 0; input.nitro = 0;
  // wedged against something: reverse out
  d.stuck = V < 1.2 ? (d.stuck ?? 0) + dt : 0; if (d.stuck > 1.6) { d.back = 1.1; d.stuck = 0; d.jams = (d.jams ?? 0) + 1; } if (d.back > 0) { d.back -= dt; input.gas = 0; input.brake = 1; input.steer = -input.steer; } if (V > 12) d.jams = 0; return input;
}
