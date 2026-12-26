// Film shots around the scooter. Every shot returns { eye, at, fov, roll } from the scooter state and its own clock.
const L = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
export const SHOTS = {
  low: { len: 6, f: (o, t) => o.rel([.55, .55, -3.4 + t * .12], [0, 1.05, 4], 46) }, side: { len: 6, f: (o, t) => o.rel([L(3.6, 3.0, t / 6), .95, L(-.9, 1.1, ease(Math.min(1, t / 6)))], [0, .95, .25], 40) },
  front: { len: 6, f: (o, t) => o.rel([-.9 + t * .12, 1.05, 5.0 - t * .15], [0, 1.0, 0], 36) }, pass: { len: 7, still: true, f: (o, t, m) => ({ eye: m.eye, at: [o.s.x, .95, o.s.z], fov: Math.max(16, Math.min(46, 330 / (5 + Math.hypot(m.eye[0] - o.s.x, m.eye[2] - o.s.z)))) }) },
  crane: { len: 7, f: (o, t) => { const k = ease(Math.min(1, t / 7)); return o.rel([.6, L(1.4, 11, k), L(-4.5, -11, k)], [0, L(1, .4, k), L(3, 7, k)], 50); } }, wheel: { len: 5, f: (o, t) => o.rel([.95, .34, -1.5 + t * .1], [.1, .55, 1.8], 52) },
  shoulder: { len: 6, f: o => o.rel([-.62, 1.72, -1.7], [.5, 1.18, 6], 44) }, orbit: { len: 8, f: (o, t) => { const a = 2.4 - t * .42; return o.rel([Math.sin(a) * 3.7, 1.25, Math.cos(a) * 3.7], [0, .95, 0], 40); } },
};
const ORDER = ['low', 'side', 'pass', 'front', 'crane', 'wheel', 'orbit', 'shoulder'];
export function createCinema(world, ahead) {
  let k = 0, t = 0, name = ORDER[0], mem = null, lock = null, yaw = null, tries = 0;
  const cut = (s, n) => { name = n; t = 0; mem = null; yaw = s.heading; if (SHOTS[n].still) { const [x, z, h] = ahead(20 + Math.abs(s.speed) * .8), side = [2.6, -2.6, 3.6, -3.6].find(d => !world.solid(x + Math.cos(h) * d, z - Math.sin(h) * d, .4)); if (side === undefined) return next(s); mem = { eye: [x + Math.cos(h) * side, .62, z - Math.sin(h) * side] }; } };
  const next = s => { if (++tries > 12) { tries = 0; name = 'low'; t = 0; return; } k = (k + 1) % ORDER.length; cut(s, ORDER[k]); };
  return {
    names: Object.keys(SHOTS), get name() { return name; }, get locked() { return lock; },
    pick(s, i) { if (i === null) lock = null; else if (Object.keys(SHOTS)[i]) { lock = Object.keys(SHOTS)[i]; cut(s, lock); } }, start(s) { k = 0; cut(s, lock ?? ORDER[0]); },
    update(s, dt, clock) {
      t += dt; let d = s.heading - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * (1 - Math.exp(-3.2 * dt)); const f = Math.sin(yaw), g = Math.cos(yaw), P = ([a, y, q]) => [s.x + g * a + f * q, y + s.y, s.z - f * a + g * q], o = { s, rel: (e, a, fov) => ({ eye: P(e), at: P(a), fov }) };
      if (t > SHOTS[name].len || (name === 'pass' && mem && t > 2 && Math.hypot(mem.eye[0] - s.x, mem.eye[2] - s.z) > 42)) lock ? cut(s, lock) : next(s);
      let v = SHOTS[name].f(o, t, mem ?? { eye: P([3, .8, 6]) }); for (let q = 0; q < 8 && !lock && !SHOTS[name].still && world.solid(v.eye[0], v.eye[2], .25) && v.eye[1] < 9; q++) { next(s); v = SHOTS[name].f(o, t, mem ?? { eye: P([3, .8, 6]) }); } tries = 0;
      // a hand on the camera: slow drift, never a buzz
      const n = (a, b) => Math.sin(clock * a) * .6 + Math.sin(clock * b + 1.7) * .4, w = .018; return { ...v, eye: [v.eye[0] + n(.9, 1.7) * w, v.eye[1] + n(1.1, 2.3) * w * .7, v.eye[2] + n(.8, 1.9) * w], at: [v.at[0] + n(.7, 1.3) * w * 1.6, v.at[1] + n(.6, 1.5) * w, v.at[2] + n(1, 1.6) * w * 1.6], roll: n(.5, .8) * .004 };
    },
  };
}
