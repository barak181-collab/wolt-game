// Arcade scooter: throttle, brake, speed-dependent steering with lean, circle-vs-world collision. No rendering here.
export const LIMITS = { top: 21.5, reverse: 2.2, radius: .42 };
export const createScooter = (x, z, heading) => ({ x, z, heading, speed: 0, steer: 0, lean: 0, pitch: 0, y: 0, wheel: 0, crash: 0 });
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/** world: { push(x, z, r) -> [dx, dz, nx, nz] | null, onRoad(x, z) -> bool } ; input: { gas, brake, steer } in [-1, 1] */
export function step(s, input, world, dt) {
  dt = Math.min(dt, .05);
  const road = world.onRoad(s.x, s.z), top = road ? LIMITS.top : 6.5, v = s.speed;
  let a = 0;
  if (input.gas > 0 && v < top) a += 5.6 * input.gas * Math.max(.12, 1 - Math.max(0, v) / LIMITS.top);
  if (input.brake > 0) a += v > .15 ? -9.5 * input.brake : v > -LIMITS.reverse ? -1.6 * input.brake : 0;
  a -= v * (.10 + (v > top ? .9 : 0)) + Math.sign(v) * (input.gas ? 0 : .55);
  s.speed = v + a * dt; if (!input.gas && !input.brake && Math.abs(s.speed) < .06) s.speed = 0;
  s.steer = damp(s.steer, input.steer, 5.5, dt);
  // lateral grip caps the yaw rate, so the turn opens up with speed instead of spinning
  const yaw = s.speed * Math.tan(s.steer * .62) / 1.32, cap = 6.4 / Math.max(2, Math.abs(s.speed)), w = Math.max(-cap, Math.min(cap, yaw));
  s.heading += w * dt;
  s.lean = damp(s.lean, Math.atan(s.speed * w / 9.81) * .95, 7, dt); s.pitch = damp(s.pitch, -a * .006, 6, dt);
  const n = Math.max(1, Math.ceil(Math.abs(s.speed) * dt / .2)); s.crash = Math.max(0, s.crash - dt * 3);
  for (let i = 0; i < n; i++) {
    s.x += Math.sin(s.heading) * s.speed * dt / n; s.z += Math.cos(s.heading) * s.speed * dt / n;
    const hit = world.push(s.x, s.z, LIMITS.radius);
    if (hit) { s.x += hit[0]; s.z += hit[1]; const into = (Math.sin(s.heading) * hit[2] + Math.cos(s.heading) * hit[3]) * Math.sign(s.speed || 1); if (into < 0) { s.crash = Math.max(s.crash, Math.min(1, -into * Math.abs(s.speed) / 9)); s.speed *= 1 + into * .85; } }
  }
  s.y = damp(s.y, road ? 0 : .14, 14, dt); s.wheel += s.speed * dt / .25;
  return s;
}
