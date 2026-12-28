// People on the pavements. Each walks up and down a clear stretch of one side of a block, and gets out of the way of cars.
import { SIDEWALK } from './city.js'; import { createRng, hashSeed } from './rng.js'; import { SpatialGrid } from './geometry.js';
/** who somebody is: 0-3 women, 4-9 men, in the order of public/assets/people.json */
export const whoOf = look => Math.floor((look * 17 - Math.floor(look * 17)) * 10) % 10;
/** metres in one full walking or running step cycle, as the recorded movements cover them, so that no foot slides */
export const STRIDE = { f: [1.46, 2.12], m: [1.21, 2.11] };
const BUSY = { downtown: 3, neon: 4, residential: 1.4, industrial: .5 }, INSET = 3.2, ROOM = 2.1;
export function createWalkers(city) {
  const grid = new SpatialGrid(16), all = []; for (const p of city.props) grid.insert(p.x - 1, p.z - 1, p.x + 1, p.z + 1, p);
  for (const b of city.blocks) { if (b.kind !== 'built') continue; for (let side = 0; side < 4; side++) {
    if (b.cls[side] === 'highway') continue; const r = createRng(hashSeed(city.seed, 140, b.id, side)), a = b.corners[side], c = b.corners[(side + 1) % 4], L = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], n = [-t[1], t[0]], at = u => [a[0] + t[0] * u + n[0] * INSET, a[1] + t[1] * u + n[1] * INSET];
    // the longest run with nothing standing in it
    let from = 9, best = [0, 0]; for (let u = 9; u <= L - 9; u += .5) { const [x, z] = at(u); if (grid.at(x, z).some(p => Math.hypot(p.x - x, p.z - z) < Math.min(p.r, .9) + .35)) { from = u + .5; continue; } if (u - from > best[1] - best[0]) best = [from, u]; }
    if (best[1] - best[0] < 10) continue; const k = BUSY[b.zone], count = Math.floor(k) + (r.chance(k % 1) ? 1 : 0);
    for (let i = 0; i < count; i++) all.push({ x: 0, z: 0, a, t, n, lo: best[0], hi: best[1], u: r.range(...best), dir: r.chance(.5) ? 1 : -1, pace: r.range(1.05, 1.6), lane: r.range(-.35, .55), stop: 0, off: [0, 0], phase: r.range(0, 6.28), look: r.next(), walk: 1, heading: 0, seen: false, alarm: 0, face: 0, flee: 0 });
  } }
  for (const w of all) { const v = INSET + w.lane; w.x = w.a[0] + w.t[0] * w.u + w.n[0] * v; w.z = w.a[1] + w.t[1] * w.u + w.n[1] * v; }
  const near = []; return { all, near, scared: 0,
    /** a crash at (x, z): whoever is close runs from it along the pavement */
    startle(x, z, reach = 20) { for (const w of near) { if (Math.hypot(w.x - x, w.z - z) > reach) continue; w.flee = 2.2 + w.look; w.stop = w.alarm = 0; w.dir = (w.x - x) * w.t[0] + (w.z - z) * w.t[1] >= 0 ? 1 : -1; } },
    update(dt, x, z, cars, reach = 120) {
      near.length = 0; this.scared = 0; for (const w of all) {
        if (Math.abs(w.x - x) > reach || Math.abs(w.z - z) > reach) { w.off[0] = w.off[1] = w.alarm = w.flee = 0; continue; } near.push(w); w.alarm = Math.max(0, w.alarm - dt * .7); w.flee = Math.max(0, w.flee - dt);
        if (w.stop > 0) w.stop -= dt; else { w.u += w.dir * w.pace * (w.flee > 0 ? 2.7 : 1) * dt; if (w.u > w.hi) { w.u = w.hi; w.dir = -1; w.stop = 1.2; w.flee = 0; } else if (w.u < w.lo) { w.u = w.lo; w.dir = 1; w.stop = 1.2; w.flee = 0; } }
        const v = INSET + w.lane, bx = w.a[0] + w.t[0] * w.u + w.n[0] * v, bz = w.a[1] + w.t[1] * w.u + w.n[1] * v; let px = bx + w.off[0], pz = bz + w.off[1], ran = false;
        // jump clear of any car on the pavement: nobody is ever run over
        for (const c of cars) { const dx = px - c.x, dz = pz - c.z; if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue; /* a car tearing past stops them in their tracks, and they turn to look at it */ if ((c.speed ?? 0) > 17 && !w.flee) { w.alarm = 1; w.stop = Math.max(w.stop, 1.1); w.face = Math.atan2(-dx, -dz); } const s = Math.sin(c.heading), k = Math.cos(c.heading), f = dx * s + dz * k, q = dx * k - dz * s, ahead = 2.6 + Math.min(4, (c.speed ?? 0) * .22); if (f < -3 || f > ahead || Math.abs(q) > ROOM) continue; const g = q >= 0 ? 1 : -1, push = Math.min(ROOM - Math.abs(q), Math.abs(f) < 2.9 ? 9 : 7.5 * dt); px += k * g * push; pz -= s * g * push; ran = true; }
        if (ran) { w.off[0] = px - bx; w.off[1] = pz - bz; if (!w.ran) this.scared++; } else { const f = Math.exp(-1.1 * dt); w.off[0] *= f; w.off[1] *= f; } w.ran = ran;
        const ox = w.x, oz = w.z; w.x = bx + w.off[0]; w.z = bz + w.off[1]; const h = w.stop > 0 && !ran ? w.alarm > 0 ? w.face : w.heading : ran ? Math.atan2(w.x - ox, w.z - oz) : Math.atan2(w.t[0] * w.dir, w.t[1] * w.dir), turn = Math.atan2(Math.sin(h - w.heading), Math.cos(h - w.heading)); w.heading += turn * Math.min(1, dt * 6); w.walk += ((ran || w.flee > 0 ? 1.8 : w.stop > 0 ? 0 : 1) - w.walk) * Math.min(1, dt * 6); { const s = STRIDE[whoOf(w.look) < 4 ? 'f' : 'm'], fast = ran || w.flee > 0; w.phase = (w.phase + Math.min(1, w.walk) * w.pace * (fast ? 2.7 / s[1] : 1 / s[0]) * 6.28318530718 * dt) % 6.28318530718; }
      } return near; } };
}
export { SIDEWALK };
