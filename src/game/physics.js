// Scooter dynamics. The bike has mass: it must fall into a turn before it turns, the fork dives, and the wet rear tyre lets go.
// The state keeps the travel direction (`dir`) apart from where the nose points (`heading`); the gap between them is the slide.
export const LIMITS = { top: 21.5, reverse: 2.2, radius: .42, wet: 7.4, lean: .74 };
const G = 9.81, WHEELBASE = 1.32, H = 1 / 120;
export const createScooter = (x, z, heading) => ({
  x, z, heading, dir: heading, speed: 0, steer: 0, lean: 0, leanV: 0, pitch: 0, pitchV: 0, y: 0, yV: 0, bank: 0, wheel: 0, throttle: 0, rpm: 0,
  slip: 0, drifting: false, driftTime: 0, lat: 0, crash: 0, down: 0, fall: 1, acc: 0, road: true, impact: 0, bump: 0,
});
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** the fastest turn, in rad/s, that full lock and the wet tyres allow at a speed */
export const authority = V => Math.min(Math.max(.1, V) * Math.tan(.60) / WHEELBASE, LIMITS.wet / Math.max(1.5, V));

/** world: { push(x, z, r) -> [dx, dz, nx, nz, soft?] | null, onRoad(x, z) } ; input: { gas, brake, steer, slide } in [-1, 1].
 *  `impact` and `bump` hold the hardest knock of this call, for sound, food and camera. Runs on a fixed 120 Hz clock. */
export function step(s, input, world, dt) {
  s.impact = 0; s.bump = 0; s.acc = Math.min(s.acc + dt, .1);
  while (s.acc >= H - 1e-9) { s.acc -= H; tick(s, input, world, H); }
  return s;
}
function tick(s, i, world, dt) {
  const upright = s.down <= 0, gas = upright ? i.gas : 0, brake = upright ? i.brake : 0, slide = upright ? i.slide ?? 0 : 0, steer = upright ? i.steer : 0, v = s.speed, V = Math.abs(v);
  if (!upright) s.down = Math.max(0, s.down - dt);
  // --- engine: a belt drive that takes a moment to bite
  s.throttle = damp(s.throttle, gas, gas > s.throttle ? 4.2 : 9, dt);
  const top = s.road ? LIMITS.top : 6.5;
  let a = s.throttle * 5.0 * Math.max(0, 1 - (Math.max(0, v) / (LIMITS.top + 1.5)) ** 1.6);
  if (brake > 0) a += v > .15 ? -8.2 * brake : v > -LIMITS.reverse ? -1.6 * brake : 0;
  if (slide > 0 && v > .15) a -= 3.4 * slide;
  a -= v * (.045 + (V > top ? .9 : 0)) + (V > .02 ? Math.sign(v) * (gas ? .1 : .62) : 0) + (upright ? 0 : v * 1.9);
  // --- steering: the rider asks for a lean, the machine's mass decides how fast it gets there
  s.steer = damp(s.steer, steer, steer ? 7 : 10, dt);
  const want = s.steer * authority(V) * Math.sign(v || 1);
  const goal = upright ? clamp(Math.atan(v * want / G), -LIMITS.lean, LIMITS.lean) : 1.32 * s.fall, w0 = upright ? 9.5 - 3.2 * ramp(4, 20, V) : 7;
  s.leanV += ((goal - s.lean) * w0 * w0 - s.leanV * 2 * .82 * w0) * dt; s.lean += s.leanV * dt;
  const byLean = G * Math.tan(clamp(s.lean, -1, 1)) / Math.max(2, V) * Math.sign(v || 1), k = ramp(2.2, 6.5, V);
  let yaw = upright ? want * (1 - k) + byLean * k : 0;
  // --- rear tyre: locked, or spun up while leaned over, it slides and the tail comes round
  const spun = s.throttle > .9 && Math.abs(s.lean) > .52 && V > 5 && V < 13;
  if (V > 5 && upright && ((slide > .3 && (Math.abs(s.steer) > .2 || s.drifting)) || (spun && Math.abs(s.slip) > .05))) s.drifting = true;
  if (s.drifting) { yaw += s.steer * (1.15 + .85 * slide) * ramp(3, 9, V) - s.slip * 1.5; s.driftTime += dt; if ((Math.abs(s.slip) < .07 && !slide) || V < 3 || !upright) s.drifting = false; } else s.driftTime = 0;
  s.heading += yaw * dt;
  const grip = s.drifting ? (slide > .3 ? 2.0 : 3.1) : 13, slip = wrap(s.heading - s.dir), lim = (s.drifting ? 6.2 : LIMITS.wet * 1.5) / Math.max(1, V), turn = clamp(slip * grip, -lim, lim);
  if (V < 1.2) s.dir = s.heading; else s.dir += turn * dt;
  s.slip = V < 1.2 ? 0 : wrap(s.heading - s.dir); if (Math.abs(s.slip) > .95) { s.heading -= Math.sign(s.slip) * (Math.abs(s.slip) - .95); s.slip = Math.sign(s.slip) * .95; }
  a -= Math.sign(v) * Math.abs(Math.sin(s.slip)) * 6.5;
  s.lat = V < 1.2 ? 0 : turn * v;
  s.speed = v + a * dt; if ((v > 0) !== (s.speed > 0) && !gas && !(brake && v <= .15)) s.speed = 0; if (!gas && !brake && Math.abs(s.speed) < .05) s.speed = 0;
  // --- move and collide on the travel direction
  s.x += Math.sin(s.dir) * s.speed * dt; s.z += Math.cos(s.dir) * s.speed * dt;
  const hit = world.push(s.x, s.z, LIMITS.radius); s.crash = Math.max(0, s.crash - dt * 2.4);
  if (hit) {
    s.x += hit[0]; s.z += hit[1]; let vx = Math.sin(s.dir) * s.speed - (hit[4] ?? 0), vz = Math.cos(s.dir) * s.speed - (hit[5] ?? 0); const into = vx * hit[2] + vz * hit[3];
    if (into < 0) {
      const knock = -into; vx -= hit[2] * into * 1.12; vz -= hit[3] * into * 1.12; const rub = Math.max(.35, 1 - knock * .055), sign = Math.sign(s.speed || 1), nv = Math.hypot(vx, vz) * rub;
      if (knock > .6) { s.impact = Math.max(s.impact, knock); s.crash = Math.max(s.crash, Math.min(1, knock / 8)); }
      if (nv > .3) { let d = Math.atan2(vx, vz); if (sign < 0) d += Math.PI; const turnTo = wrap(d - s.dir); if (Math.abs(turnTo) < 1.7) { s.dir += turnTo; s.speed = sign * nv; if (knock < 7) s.heading += wrap(s.dir - s.heading) * .5; } else s.speed = -Math.min(1.6, nv); } else s.speed = 0;
      if (knock > 7.5 && upright) { s.down = 1.9; s.fall = Math.sign(Math.cos(s.heading) * hit[2] - Math.sin(s.heading) * hit[3]) || 1; }
    }
  }
  // --- suspension: brake dive, squat, kerbs and cobbles
  s.pitchV += ((clamp(-a * .0085, -.05, .085) - s.pitch) * 150 - s.pitchV * 13) * dt; s.pitch += s.pitchV * dt;
  const road = world.onRoad(s.x, s.z); if (road !== s.road) { const j = Math.min(1, Math.abs(s.speed) / 9); s.bump = Math.max(s.bump, j); s.yV += (road ? -.35 : .9) * j; s.pitchV += (road ? .8 : -1.5) * j; s.road = road; }
  s.yV += (((road ? 0 : .14) - s.y) * 420 - s.yV * 26) * dt; s.y += s.yV * dt;
  s.wheel += (slide > .3 && V > 1 ? 0 : s.speed) * dt / .25;
  // a virtual gearbox for the sound: revs jump with the throttle, then speed catches up
  s.rpm = damp(s.rpm, clamp(.16 + s.throttle * .42 + V / LIMITS.top * .42 + (spun ? .15 : 0), 0, 1), 6, dt);
}
