// Night traffic around the player. Cars are recycled from a fixed pool, never allocated while driving.
import { createRng } from './rng.js'; import { sample } from './nav.js'; import { wrapAngle } from './geometry.js';
export const FLEET = [{ d: 4.05, w: 1.81 }, { d: 4.62, w: 1.79 }, { d: 4.34, w: 1.82 }, { d: 5.6, w: 1.96 }];
export function createTraffic(city, nav, { count = 38, seed = 5 } = {}) {
  const r = createRng(seed), pool = Array.from({ length: count }, (_, id) => ({ id, live: false, x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0, w: 1.86, d: 4.5, model: 0, paint: 0, s: 0, seg: null, next: null, brake: 0, blink: 0, wheel: 0, wreck: 0, spin: 0, cruise: 13 })); let time = 0;
  const release = c => { if (c.seg) c.seg.cars.splice(c.seg.cars.indexOf(c), 1); c.seg = null; c.live = false; c.x = 1e5; };
  const choose = l => { const e = r.pick(nav.exits(l)); if (!e) return null; const fwd = e.a === l.to; return nav.lane(e, fwd, Math.min(e.lanes - 1, l.k)); };
  const ring = city.edges.filter(e => e.cls === 'highway'), onRing = me => nav.project(me.x, me.z)?.edge.cls === 'highway';
  /* on the ring road most new cars are put there too, so it is never an empty strip */
  const spawn = (c, me, near, far, hidden) => { const fast = onRing(me); for (let t = 0; t < 10; t++) { const e = r.pick(fast && t < 8 ? ring : city.edges), l = nav.lane(e, r.chance(.5), r.int(0, e.lanes - 1)), s = r.range(2, Math.max(4, l.length - 26)), [x, z, h] = sample(l, s), dist = Math.hypot(x - me.x, z - me.z); if (l.length < 20 || dist < near || dist > far || (dist < 190 && !hidden(x, z)) || pool.some(o => o.live && Math.hypot(o.x - x, o.z - z) < 13)) continue; const model = r.int(0, 3); Object.assign(c, FLEET[model], { live: true, x, z, heading: h, s, seg: l, next: choose(l), model, paint: r.int(0, 9), speed: 9, cruise: r.range(11, 16) * (e.cls === 'highway' ? 1.6 : 1), wreck: 0, spin: 0, brake: 0, blink: 0, dents: null }); l.cars.push(c); return true; } return false; };
  const drive = (c, dt, bodies) => {
    const l = c.seg; let gap = 1e3, lead = 0; const see = (list, base) => { for (const o of list) { const g = base + o.s - c.s - (o.d + c.d) / 2; if (o !== c && base + o.s > c.s && g < gap) { gap = g; lead = o.speed; } } }; see(l.cars, 0); const link = !l.link && c.next ? nav.link(l, c.next) : null; if (link) { see(link.cars, l.length); see(c.next.cars, l.length + link.length); } else if (l.link) see(l.next.cars, l.length);
    let cruise = l.link ? Math.min(c.cruise, 15 - Math.abs(l.turn) * 5.4) : c.cruise * (l.edge.cls === 'highway' ? 1 : Math.min(1, 15 / c.cruise));
    if (link) { const end = l.length - c.s - c.d / 2, state = nav.light(l.to, sample(l, l.length)[2], time), busy = nodeBusy(l.to, c, link); if ((state === 2 || (state === 1 && end > c.speed * c.speed / 9) || (busy && end < 26)) && end > -1 && end < gap) { gap = end + 1.6; lead = 0; } if (Math.abs(link.turn) > .5 && end < 30) cruise = Math.min(cruise, 6 + end * .4); c.blink = Math.abs(link.turn) > .5 && end < 45 ? Math.sign(link.turn) : 0; }
    const s = Math.sin(c.heading), k = Math.cos(c.heading); for (const b of bodies) { if (b === c) continue; const dx = b.x - c.x, dz = b.z - c.z, f = dx * s + dz * k, q = Math.abs(dx * k - dz * s), g = f - c.d / 2 - 2.4; if (f > 0 && q < 2 && g < gap) { gap = Math.max(.1, g); lead = Math.max(0, (b.vx ?? 0) * s + (b.vz ?? 0) * k); } }
    const want = 2.2 + Math.max(0, c.speed * 1.1 + c.speed * (c.speed - lead) / 7), a = Math.max(-9, 2.3 * (1 - (c.speed / cruise) ** 4 - (want / Math.max(.4, gap)) ** 2)); c.brake = a < -.9 || c.speed < .3 ? 1 : 0; c.speed = Math.max(0, c.speed + a * dt); c.s += c.speed * dt;
    while (c.s > c.seg.length) { const from = c.seg, to = from.link ? from.next : c.next && nav.link(from, c.next); if (!to) return release(c); c.s -= from.length; from.cars.splice(from.cars.indexOf(c), 1); to.cars.push(c); c.seg = to; if (!to.link) { c.next = choose(to); c.blink = 0; } }
    const [x, z, h] = sample(c.seg, c.s); c.x = x; c.z = z; c.heading += wrapAngle(h - c.heading) * Math.min(1, dt * 7); c.vx = Math.sin(h) * c.speed; c.vz = Math.cos(h) * c.speed; c.wheel = (c.wheel + c.speed * dt / .33) % 6.2832;
  };
  // one direction at a time through a junction, so crossing paths never meet
  const nodeBusy = (n, me, mine) => { const h = mine.points, dir = Math.abs(h[1][0] - h[0][0]) > Math.abs(h[1][1] - h[0][1]) ? 1 : 0; for (const o of pool) { if (!o.live || o === me || !o.seg?.link || o.seg.node !== n) continue; const q = o.seg.points, d = Math.abs(q[1][0] - q[0][0]) > Math.abs(q[1][1] - q[0][1]) ? 1 : 0; if (d !== dir || Math.abs(o.seg.turn) > .5) return true; } return false; };
  return { cars: pool, get time() { return time; }, setTime(t) { time = t; }, clear() { for (const c of pool) if (c.live) release(c); },
    update(dt, me, hidden = () => true, bodies = [me]) {
      time += dt; const fresh = !pool.some(c => c.live); let made = 0;
      for (const c of pool) { if (c.live && Math.hypot(c.x - me.x, c.z - me.z) > 330) release(c); if (!c.live && (fresh || made < 1)) { spawn(c, me, fresh ? 30 : 110, 300, fresh ? () => true : hidden); made++; }
        if (!c.live) continue; if (c.wreck > 0) { c.wreck -= dt; const f = Math.exp(-1.5 * dt); c.vx *= f; c.vz *= f; c.spin *= f; c.x += c.vx * dt; c.z += c.vz * dt; c.heading += c.spin * dt; c.speed = Math.hypot(c.vx, c.vz); c.brake = 1; if (c.wreck <= 0) hidden(c.x, c.z) ? release(c) : c.wreck = 1; } else drive(c, dt, bodies); }
    },
    /** the player hit this car: it stops being a commuter and becomes a loose body */
    knock(c, vx, vz) { if (c.seg) { c.seg.cars.splice(c.seg.cars.indexOf(c), 1); c.seg = null; } c.vx = vx; c.vz = vz; c.spin = (vx * Math.cos(c.heading) - vz * Math.sin(c.heading)) * .16; c.wreck = 9; },
  };
}
