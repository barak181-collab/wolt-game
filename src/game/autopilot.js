// Rides the scooter along a route like a person would: keeps right, slows for corners, stops for red lights and traffic.
// Used by the start screen, by cinema mode and by the automated play-through.
import { laneOffset } from './traffic.js';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function createPilot({ graph, world, traffic, rng = Math.random }) {
  let path = null, i = 0, goal = null, stuck = 0, held = 0, back = 0, side = 0, fails = 0;
  // the centre-line route, moved into the right-hand lane and rounded at the corners
  const lay = pts => {
    const o = []; for (let k = 1; k < pts.length; k++) { const [a, b] = pts[k - 1], [c, d] = pts[k], L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L / 2)), h = Math.atan2(c - a, d - b), e = graph.project((a + c) / 2, (b + d) / 2, null, 8)?.e, off = e ? (e.one ? (e.w < 7.6 ? .3 : 1.1) : Math.min(e.w < 7.3 ? .9 : 1.8, laneOffset(e))) : 1; for (let q = 0; q < n; q++) { const t = q / n; o.push([a + (c - a) * t - Math.cos(h) * off, b + (d - b) * t + Math.sin(h) * off]); } if (k === pts.length - 1) o.push([c, d]); }
    for (let r = 0; r < 5; r++) for (let k = 1; k < o.length - 1; k++) { o[k][0] = (o[k - 1][0] + 2 * o[k][0] + o[k + 1][0]) / 4; o[k][1] = (o[k - 1][1] + 2 * o[k][1] + o[k + 1][1]) / 4; } return o; };
  const api = {
    get path() { return path; }, get goal() { return goal; }, clear() { path = null; goal = null; },
    to(s, x, z) { const r = graph.route(s.x, s.z, x, z); if (!r) return false; path = lay(r.pts); i = 0; goal = [x, z]; stuck = back = 0; return true; },
    roam(s) { for (let t = 0; t < 30; t++) { const a = rng() * 6.283, d = 250 + rng() * 450, p = graph.project(s.x + Math.sin(a) * d, s.z + Math.cos(a) * d, e => e.live && e.cls !== 'residential'); if (p && world.inBounds(p.x, p.z) && api.to(s, p.x, p.z)) return true; } return false; },
    /** fills `input`; returns true on arrival */
    drive(s, input, dt, { cruise = 12.5, stop = true } = {}) {
      input.gas = input.brake = input.slide = input.steer = 0; input.reset = false; if (s.speed > 4) fails = 0; if (!path) return true;
      let bd = 1e9; for (let k = Math.max(0, i - 2); k < Math.min(path.length, i + 16); k++) { const d = Math.hypot(path[k][0] - s.x, path[k][1] - s.z); if (d < bd) { bd = d; i = k; } }
      if (bd > 14) { const g = goal; if (!api.to(s, ...g)) return true; }
      const v = Math.max(0, s.speed), ahead = m => path[Math.min(path.length - 1, i + Math.round(m / 2))], left = Math.hypot(goal[0] - s.x, goal[1] - s.z), end = left < 26 && path.length - i < 16;
      if (end && left < 3.2) { input.brake = v > .3 ? 1 : 0; return v < .5; }
      let [tx, tz] = left < 9 && end ? goal : ahead(3.2 + v * .55), vmax = cruise;
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      // corners: compare the heading of the path further on with ours now
      for (const m of [8, 14, 20, 28]) { const p = ahead(m), q = ahead(m + 4); if (p === q) continue; const bend = Math.abs(wrap(Math.atan2(q[0] - p[0], q[1] - p[1]) - s.heading)), vc = bend > .25 ? Math.max(3.6, 9.5 - bend * 4.2) : 99; vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 3.2 * Math.max(0, m - 5))); }
      if (stop && end) vmax = Math.min(vmax, Math.sqrt(2 * 2.6 * Math.max(.2, left - 2)));
      // red lights
      let red = false;
      for (const l of graph.stops) { const dx = l.x - s.x, dz = l.z - s.z, f = dx * fx + dz * fz; if (f < .3 || f > 45 || Math.abs(dx * fz - dz * fx) > l.half + 1 || Math.cos(l.h - s.heading) < .7) continue; const c = graph.light(l.sig, l.g, traffic.time); if (c === 2 && f < 34) red = true; if (c === 2 || c === 1 && f > v * v / 8) vmax = Math.min(vmax, Math.sqrt(2 * 3.6 * Math.max(0, f - 1.6))); }
      // look at a fan of parallel lines and take the one that stays open longest: that is how a scooter filters through a queue
      const reach = 5 + v * 1.25, things = traffic.near(s.x, s.z, reach + 6).filter(b => (b[0] - s.x) * fx + (b[1] - s.z) * fz > -1.2), open = (o, now) => {
        for (let m = 1; m <= reach; m += .9) { const k = i + m / 2, a = path[Math.min(path.length - 1, Math.floor(k))], b = path[Math.min(path.length - 1, Math.floor(k) + 1)], c = path[Math.min(path.length - 1, Math.floor(k) + 2)], h = Math.atan2(c[0] - a[0], c[1] - a[1]) || 0, f = k % 1, L = now + (o - now) * Math.min(1, m / (3 + v * .4)), x = a[0] + (b[0] - a[0]) * f - Math.cos(h) * L, z = a[1] + (b[1] - a[1]) * f + Math.sin(h) * L; if (world.clear(x, z, .5)) return [m, 0]; const t = m / Math.max(2.5, v); for (const [bx, bz, br, vx, vz] of things) if (Math.hypot(bx + vx * t - x, bz + vz * t - z) < br + .62) return [m, Math.max(0, vx * fx + vz * fz)]; } return [reach, 99]; };
      const p0 = path[i], p1 = path[Math.min(path.length - 1, i + 2)], ph = p0 === p1 ? s.heading : Math.atan2(p1[0] - p0[0], p1[1] - p0[1]), now = clamp(-(s.x - p0[0]) * Math.cos(ph) + (s.z - p0[1]) * Math.sin(ph), -4, 4); let best = null;
      for (let o = -3.2; o <= 3.21; o += .4) { const [d, bv] = open(o, now), cost = Math.abs(o) * .55 + Math.abs(o - side) * .5 - Math.min(d, reach) * 1.0 - (bv === 99 ? 2 : bv * .3); if (!best || cost < best.cost) best = { o, d, bv, cost }; }
      side = best.o; if (best.bv !== 99) vmax = Math.min(vmax, Math.sqrt(best.bv ** 2 + 2 * 3.6 * Math.max(0, best.d - 1.5))); if (!(end && left < 9)) { const q = ahead(3.2 + v * .55), q2 = ahead(6 + v * .55), h = q === q2 ? s.heading : Math.atan2(q2[0] - q[0], q2[1] - q[1]); tx = q[0] - Math.cos(h) * side; tz = q[1] + Math.sin(h) * side; }
      if (Math.abs(side - now) > .7 && v < 3) vmax = Math.max(vmax, Math.min(cruise, 2));
      if (v < .4 && vmax > .5) stuck += dt; else stuck = Math.max(0, stuck - dt * .5);
      // nose to nose with something that will not move and no red light to blame: back off and look for another way
      if (v < .4 && !red) held += dt; else held = 0; if (held > 8) { held = 0; stuck = 9; }
      if (stuck > 3.5) { back = 1.3; stuck = 0; if (++fails > 3) { fails = 0; input.reset = true; } } if (back > 0) { back -= dt; input.brake = 1; input.steer = clamp(-wrap(Math.atan2(tx - s.x, tz - s.z) - s.heading), -1, 1); return false; }
      const e = wrap(Math.atan2(tx - s.x, tz - s.z) - s.heading); input.steer = clamp(e * 2.6, -1, 1); if (Math.abs(e) > 1) vmax = Math.min(vmax, 3.2);
      if (v < vmax - .4) input.gas = clamp((vmax - v) * .7, .25, 1); else if (v > vmax + .5) input.brake = clamp((v - vmax) * .5, .2, 1); return false;
    },
  };
  return api;
}
