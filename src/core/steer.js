// Between the driver's thumb and the wheels: takes the tremble out of the thumb, gives the wheel weight that grows with speed, and, with the stick let go, settles the car along the road.
import { clamp, wrapAngle } from './geometry.js';
/** how fast the wheel can be wound on, in full turns a second: quick in town, calm on the highway */
export const winding = v => 21 - 14.5 * clamp((v - 14) / 40, 0, 1);
/** project(x, z): the nearest street, { heading, dist, edge: { width } } or null */
export function createSteering(project = () => null, probe = null) {
  const s = { wheel: 0, hold: 0 }; let calm = 0, last = 0; const streets = (x, z) => { const p = project(x, z); return p && p.dist < p.edge.width / 2 + 2 ? p : null; };
  s.reset = () => { s.wheel = s.hold = calm = last = 0; };
  /** stick: -1..1, + = left; returns what the wheels are asked for. road(x, z): which way it runs there, { heading, oneWay }, or null for no help */
  s.step = (stick, car, dt, road = streets) => {
    const v = car.speed, quick = Math.abs(stick - last) / Math.max(dt, 1e-3); last = stick;
    /* a tremble is small and slow to add up, a real push is neither: the first is smoothed, the second passes */ calm += (stick - calm) * (1 - Math.exp(-(30 + 5 * Math.min(8, quick) + 40 * Math.abs(stick - calm)) * dt)); if (Math.abs(stick) < 1e-3 && Math.abs(calm) < .004) calm = 0;
    /* finer round the middle when fast: the same push asks for less, the rim still gives all */ const a = Math.abs(calm), to = Math.sign(calm) * a ** (1 + .22 * clamp((v - 20) / 40, 0, 1)), out = Math.abs(to) > Math.abs(s.wheel) && to * s.wheel >= 0, rate = winding(v) * (out ? 1 : 1.5) * dt; s.wheel += clamp(to - s.wheel, -rate, rate);
    let want = 0; const free = 1 - clamp((Math.abs(stick) - .2) / .6, 0, 1);
    if (road && free > 0 && v > 8 && car.forward > 0 && !car.drifting && car.onRoad) { const go = Math.atan2(car.vx, car.vz), d = 3 + v * .28, p = road(car.x + Math.sin(go) * d, car.z + Math.cos(go) * d, car); if (p) { let e = wrapAngle(p.heading - go); if (!p.oneWay && Math.abs(e) > Math.PI / 2) e = wrapAngle(e + Math.PI); /* the same street, driven the other way */ /* a stick held against the road means the driver wants to leave it */ const against = stick * e < 0 ? 1 - clamp(Math.abs(stick) / .25, 0, 1) : 1, far = p.oneWay ? .9 : .28; want = clamp(e * (1.1 + v * .035), -.3, .3) * free * against * (1 - clamp((Math.abs(e) - far * .7) / (far * .3), 0, 1)); } }
    /* about to brush a wall, a post or a parked car on one side: a small nudge away, and none against a driver who steers firmly that way */
    if (road && probe && v > 8 && car.forward > 0 && !car.drifting) { const arc = car.yaw * .8; let push = 0; for (const t of [.18, .34, .6]) { const go = Math.atan2(car.vx, car.vz) + arc * t / 2, d = v * t + 1.6, x = car.x + Math.sin(go) * d, z = car.z + Math.cos(go) * d, h = probe(x, z, 1.3); if (!h) continue; const side = h.nx * Math.cos(go) - h.nz * Math.sin(go); if (Math.abs(side) > .35) { push = Math.sign(side) * Math.min(1, h.depth / .7) * (1.15 - t); break; } } if (push * stick < 0) push *= 1 - clamp((Math.abs(stick) - .35) / .4, 0, 1); want = clamp(want + push * .6, -.45, .45); }
    s.hold += (want - s.hold) * (1 - Math.exp(-(Math.abs(stick) > .30 ? 14 : 6) * dt)); return clamp(s.wheel + s.hold, -1, 1);
  };
  return s;
}
/** in a race the road is the route itself, bends and junctions included */
export const alongLine = (line, sample, nearestOn, from) => (x, z) => { const [s, off] = nearestOn(line, x, z, from(), 90); return off < 9 ? { heading: sample(line, s)[2], oneWay: true } : null; };
