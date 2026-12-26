// Arcade street-racing dynamics on a plane: heavy, planted at speed, and happy to hang the tail out.
// `setup` runs from 0 (grip) to 1 (drift), the way a tuner would dial the car.
import { clamp, wrapAngle } from './geometry.js';
export const SPEC = { power: 10.6, top: 74, brake: 15.5, reverse: 11, wheelbase: 2.62, lock: .58, length: 4.45, width: 1.94, nitroPush: 9.5, nitroTop: 86, gears: [0, 13.5, 23, 34, 46, 60, 90] };
const STEP = 1 / 120, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export const createCar = (x, z, heading, setup = .5) => ({
  x, z, heading, vx: 0, vz: 0, yaw: 0, steer: 0, setup, drifting: false, slip: 0, speed: 0, forward: 0, gear: 1, rpm: .15, throttle: 0, braking: 0, nitro: 1, boosting: false,
  roll: 0, pitch: 0, rollV: 0, pitchV: 0, y: 0, vy: 0, wheel: 0, impact: 0, hitX: 0, hitZ: 0, shift: 0, onRoad: true, clock: 0, driftTime: 0, damage: 0, power: 1, grip: 0, tank: 1,
});
export const lateralLimit = car => 15.5 - 3.2 * car.setup + (car.grip ?? 0);

/** input: { gas, brake, steer (+ = left, towards +heading), handbrake, nitro }; world: { collide(car) , surface(x, z) } */
export function stepCar(car, input, world, dt) {
  car.impact = 0; car.clock = Math.min(car.clock + dt, .1);
  while (car.clock >= STEP - 1e-9) { car.clock -= STEP; tick(car, input, world, STEP); }
  return car;
}
function tick(c, i, world, dt) {
  const s = Math.sin(c.heading), k = Math.cos(c.heading); let f = c.vx * s + c.vz * k, l = c.vx * k - c.vz * s; const V = Math.hypot(f, l), dir = f < -.3 ? -1 : 1;
  const surface = world.surface?.(c.x, c.z) ?? 1; c.onRoad = surface >= 1;
  // --- driveline
  c.throttle = damp(c.throttle, i.gas, 9, dt); c.boosting = !!i.nitro && c.nitro > 0 && i.gas > 0 && f > 4; c.nitro = clamp(c.nitro + (c.boosting ? -dt / (3.4 * (c.tank ?? 1)) : (c.drifting ? .16 : .035) * dt), 0, 1); if (c.shift > 0) c.shift -= dt;
  const top = c.boosting ? SPEC.nitroTop : SPEC.top; let a = 0;
  if (i.gas > 0) a += (f < -.5 ? SPEC.brake * i.gas : c.throttle * SPEC.power * (c.power ?? 1) * (1 - (Math.max(0, f) / top) ** 1.7) * (c.shift > 0 ? .35 : 1)); if (c.boosting) a += SPEC.nitroPush * Math.max(0, 1 - f / top);
  if (i.brake > 0) a -= f > .5 ? SPEC.brake * i.brake : f > -SPEC.reverse ? 6 * i.brake : 0; c.braking = i.brake > 0 && f > .5 ? 1 : 0;
  if (i.handbrake) a -= clamp(f, -1, 1) * 5.2; a -= f * (.018 + (1 - surface) * .55) + (i.gas ? 0 : clamp(f, -1, 1) * 1.5);
  // --- steering: less lock with speed, quicker to unwind than to wind on
  c.steer = damp(c.steer, i.steer, i.steer && Math.sign(i.steer) === Math.sign(c.steer || i.steer) ? 6.5 : 11, dt);
  const limit = lateralLimit(c) * (.6 + .4 * surface), lock = SPEC.lock / (1 + (V / 21) ** 1.5), kin = f * Math.tan(c.steer * lock) / SPEC.wheelbase, most = limit / Math.max(4, V), want = clamp(kin, -most, most);
  // --- does the rear let go?
  const slip = V > 2 ? Math.atan2(-l, Math.abs(f)) * dir : 0, hard = Math.abs(c.steer) > .55 && V > 11 && V < 56;
  if (!c.drifting && V > 8 && f > 0 && ((i.handbrake && Math.abs(c.steer) > .12) || (hard && c.setup > .45 && i.gas > .8 && c.throttle > .8 && V < 14 + 26 * c.setup) || (hard && i.brake > 0 && c.setup > .3))) c.drifting = true;
  if (c.drifting) c.driftTime += dt; else c.driftTime = 0;
  if (c.drifting && (V < 6 || f < 0 || (Math.abs(slip) < .09 && Math.abs(c.steer) < .3 && c.driftTime > .35 && !i.handbrake))) c.drifting = false;
  if (c.drifting) {
    // the wheel sets an angle to hold; the car swings to it and the assist keeps it from spinning
    const hold = clamp(c.steer * (.62 + .30 * c.setup) + (i.handbrake ? c.steer * .22 : 0), -1.05, 1.05), curve = f * hold * .55 / Math.max(7, V * .62);
    c.yaw = damp(c.yaw, clamp(curve + (hold - slip) * (2.5 + .8 * c.setup), -2.7, 2.7), 7.5, dt);
    const grip = (i.handbrake ? .75 : 1.75 - .55 * c.setup) + (Math.abs(c.steer) < .1 ? 1.6 : 0), side = clamp(-l * grip, -limit, limit); l += side * dt;
    // tyres scrub speed, but power out of the slide keeps most of it alive
    a -= Math.abs(Math.sin(slip)) * (i.gas ? 1.2 : 6.5) * clamp(V / 14, 0, 1); if (i.gas) a += Math.abs(Math.sin(slip)) * 3.4 * c.throttle * (1 - V / SPEC.top);
  } else { c.yaw = damp(c.yaw, V < .4 ? 0 : want, 10, dt); l += clamp(-l * (12 - 3 * c.setup), -limit * 2.4, limit * 2.4) * dt; }
  f += a * dt; if (!i.gas && !i.brake && Math.abs(f) < .12) f = 0; if (!i.gas && !i.brake && V < .4) l = 0;
  // --- velocity stays put in the world while the body turns under it
  c.vx = s * f + k * l; c.vz = k * f - s * l; c.heading += c.yaw * dt; c.x += c.vx * dt; c.z += c.vz * dt;
  const hit = world.collide?.(c); if (hit) bounce(c, hit);
  c.speed = Math.hypot(c.vx, c.vz); c.forward = c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading); c.slip = c.speed > 2 && c.forward > 0 ? wrapAngle(c.heading - Math.atan2(c.vx, c.vz)) : 0; c.wheel = (c.wheel + c.forward * dt / .34) % 6.28318530718;
  // --- body on its springs
  const lat = c.drifting ? c.yaw * V * .55 : c.yaw * f; c.rollV += ((clamp(lat * .0058, -.085, .085) - c.roll) * 120 - c.rollV * 13) * dt; c.roll += c.rollV * dt; c.pitchV += ((clamp(-a * .0032, -.035, .05) - c.pitch) * 120 - c.pitchV * 12) * dt; c.pitch += c.pitchV * dt;
  const ground = surface < 1 && surface > .8 ? .15 : 0; c.vy += ((ground - c.y) * 380 - c.vy * 27) * dt; c.y += c.vy * dt;
  // --- gearbox for the ear and the dial
  const G = SPEC.gears, v = Math.max(0, c.forward); let g = c.gear; if (v > G[g] * .97 && g < 6) g++; else if (g > 1 && v < G[g - 1] * .74) g--; if (g !== c.gear) { c.shift = g > c.gear ? .13 : .05; c.gear = g; }
  c.rpm = damp(c.rpm, clamp(.14 + .84 * v / G[c.gear] + (c.drifting ? .18 * c.throttle : 0) + (v < 3 ? .35 * c.throttle : 0), .12, 1.02), c.shift > 0 ? 18 : 9, dt);
}
function bounce(c, h) {
  c.x += h.nx * h.depth; c.z += h.nz * h.depth; const rx = c.vx - (h.vx ?? 0), rz = c.vz - (h.vz ?? 0), into = rx * h.nx + rz * h.nz; if (into >= 0) return;
  const hard = -into, tx = rx - h.nx * into, tz = rz - h.nz * into, rub = 1 - Math.min(.32, hard * .014); c.vx = tx * rub + h.nx * hard * .22 + (h.vx ?? 0); c.vz = tz * rub + h.nz * hard * .22 + (h.vz ?? 0);
  // slide along the wall instead of sticking to it: ease the nose towards the direction of travel
  const V = Math.hypot(c.vx, c.vz); if (V > 3 && c.forward > 0) { const turn = wrapAngle(Math.atan2(c.vx, c.vz) - c.heading); if (Math.abs(turn) < 1.5) c.heading += turn * Math.min(.5, .05 + hard * .012); }
  if (hard > c.impact) { c.impact = hard; c.hitX = h.nx; c.hitZ = h.nz; } if (hard > 6) { c.drifting = false; c.damage = Math.min(1, c.damage + hard * .004); }
}
