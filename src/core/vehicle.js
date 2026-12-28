// Arcade street-racing dynamics on a plane: heavy, planted at speed, and happy to hang the tail out.
// `setup` runs from 0 (grip) to 1 (drift), the way a tuner would dial the car.
import { clamp, wrapAngle } from './geometry.js';
/** any car that is not one of the four: patrol cars, tests */
export const SPEC = { push: 10.6, top: 74, brake: 15.5, wheelbase: 2.62, length: 4.45, width: 1.94, hold: 15.5, turn: 1, slide: 1, keep: 1, gears: [0, 13.5, 23, 34, 46, 60, 90], redline: 7500 };
const KERB = .15, REVERSE = 11, LOCK = .58, NITRO = 9.5;
/* slip angle where a tyre grips best (about 6 degrees), and how lazily the body turns, in m2 */ const PEAK = .105, INERTIA = 1.55;
/** sideways push of a tyre, -1..1, by slip angle: rises steeply, peaks, then lets go a little */
export const tyre = a => { const x = Math.abs(a) / PEAK, v = x < 1 ? x * (1.5 - .5 * x * x) : 1 - .22 * (1 - Math.exp(-(x - 1) * .8)); return Math.sign(a) * v; };
/** 1 for a sound car, down to .86 with the whole nose pushed in; light knocks cost nothing */
export const health = c => { const d = c.dents; return d ? 1 - .14 * clamp((Math.max(d[0], d[1]) - .4) / .6, 0, 1) : 1; };
const STEP = 1 / 120, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export const createCar = (x, z, heading, setup = .5, spec = SPEC) => ({
  spec, w: spec.width, d: spec.length, draft: 0, launch: 0, pop: 0,
  x, z, heading, vx: 0, vz: 0, yaw: 0, steer: 0, setup, drifting: false, slip: 0, speed: 0, forward: 0, gear: 1, rpm: .15, throttle: 0, braking: 0, nitro: 1, boosting: false,
  roll: 0, pitch: 0, rollV: 0, pitchV: 0, y: 0, vy: 0, wheel: 0, ride: [0, 0, 0, 0], tilt: 0, lean: 0, bump: 0, impact: 0, hitX: 0, hitZ: 0, shift: 0, onRoad: true, clock: 0, driftTime: 0, damage: 0, dents: [0, 0, 0, 0, 0, 0], power: 1, grip: 0, tank: 1,
});
export const lateralLimit = car => (car.spec ?? SPEC).hold - 3.2 * car.setup + (car.grip ?? 0);

/** input: { gas, brake, steer (+ = left, towards +heading), handbrake, nitro }; world: { collide(car) , surface(x, z) } */
export function stepCar(car, input, world, dt) {
  car.impact = 0; car.clock = Math.min(car.clock + dt, .1);
  while (car.clock >= STEP - 1e-9) { car.clock -= STEP; tick(car, input, world, STEP); }
  return car;
}
/** 0..1: how much of a hole in the air the cars ahead are punching */
export function slipstream(c, others) {
  if (c.speed < 20) return 0; const s = Math.sin(c.heading), k = Math.cos(c.heading); let best = 0;
  for (const o of others) { if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * s + dz * k, side = Math.abs(dx * k - dz * s); if (f < 3.5 || f > 24 || side > 1.9 || Math.cos(o.heading - c.heading) < .85 || (o.speed ?? 0) < 12) continue; best = Math.max(best, (1 - f / 28) * (1 - side / 2.6)); }
  return Math.min(1, best * 1.4);
}
function tick(c, i, world, dt) {
  const P = c.spec;
  const s = Math.sin(c.heading), k = Math.cos(c.heading); let f = c.vx * s + c.vz * k, l = c.vx * k - c.vz * s; const V = Math.hypot(f, l), dir = f < -.3 ? -1 : 1;
  const surface = world.surface?.(c.x, c.z) ?? 1; c.onRoad = surface >= 1;
  // --- driveline
  c.throttle = damp(c.throttle, i.gas, 9, dt); c.boosting = !!i.nitro && c.nitro > 0 && i.gas > 0 && f > 4; c.nitro = clamp(c.nitro + (c.boosting ? -dt / (3.4 * (c.tank ?? 1)) : (c.drifting ? .16 : .035) * dt), 0, 1); if (c.shift > 0) c.shift -= dt;
  const top = (c.boosting ? P.top + 12 : P.top) + c.draft * 5; let a = 0;
  if (i.gas > 0) a += (f < -.5 ? P.brake * i.gas : c.throttle * P.push * (c.power ?? 1) * health(c) * (1 - (Math.max(0, f) / top) ** 1.7) * (c.shift > 0 ? .35 : 1)); if (i.gas > 0 && f > 0) a += c.draft * 2.6; if (c.launch > 0) { c.launch -= dt; a += 4.5 * i.gas; } else if (c.launch < 0) { c.launch = Math.min(0, c.launch + dt); a *= .55; }
  if (c.boosting) a += NITRO * Math.max(0, 1 - f / top);
  if (i.brake > 0) a -= f > .5 ? P.brake * i.brake : f > -REVERSE ? 6 * i.brake : 0; c.braking = i.brake > 0 && f > .5 ? 1 : 0; c.heat = Math.max(0, Math.min(1, (c.heat ?? 0) + ((c.braking || i.handbrake ? Math.max(0, V - 8) * .028 : 0) - .38 * (c.heat ?? 0)) * dt));
  if (i.handbrake) a -= clamp(f, -1, 1) * 5.2; a -= f * (.018 + (1 - surface) * .55) + (i.gas ? 0 : clamp(f, -1, 1) * 1.5);
  // --- steering. The stick asks for a share of the turn this speed allows, evenly from the middle to the rim; the car answers at once and does not swing past it
  c.steer = damp(c.steer, i.steer, 15, dt);
  const limit = lateralLimit(c) * (1 + .20 * Math.min(1, V / 60) ** 2) /* the air presses a fast car down */ * (.6 + .4 * surface), most = limit / Math.max(4, V), F0 = Math.max(3, Math.abs(f)), want = dir * c.steer * Math.min(most * .97, F0 * Math.tan(LOCK) / P.wheelbase), angle = clamp(dir * want * P.wheelbase / F0 + PEAK * .30 * c.steer ** 3 * P.turn, -LOCK, LOCK);
  // --- does the rear let go?
  const slip = V > 2 ? Math.atan2(-l, Math.abs(f)) * dir : 0, loose = c.setup > .8 && Math.abs(slip) > .17 && V > 9 && V < 58; /* a slide starts when the driver asks for one; only a car set up for drifting also breaks away on the throttle alone */
  if (!c.drifting && V > 8 && f > 0 && ((i.handbrake && Math.abs(c.steer) > .12) || (loose && i.gas > .5 && Math.abs(c.steer) > .12))) c.drifting = true;
  if (c.drifting) c.driftTime += dt; else c.driftTime = 0;
  if (c.drifting && (V < 6 || f < 0 || (Math.abs(slip) < .11 && Math.abs(c.steer) < .5 && c.driftTime > .25 && !i.handbrake))) c.drifting = false;
  if (c.drifting) {
    // the wheel sets an angle to hold; the car swings to it and the assist keeps it from spinning
    const hold = clamp(c.steer * (.62 + .30 * c.setup) * (.55 + .45 * P.slide) + (i.handbrake ? c.steer * .22 : 0), -1.05, 1.05), curve = f * hold * .55 / Math.max(7, V * .62);
    c.yaw = damp(c.yaw, clamp(curve + (hold - slip) * (2.5 + .8 * c.setup) * P.turn, -2.7, 2.7), 7.5, dt);
    const grip = (i.handbrake ? .75 : 1.75 - .55 * c.setup) + (Math.abs(c.steer) < .1 ? 1.6 : 0), side = clamp(-l * grip, -limit, limit); l += side * dt;
    // tyres scrub speed, but power out of the slide keeps most of it alive
    a -= Math.abs(Math.sin(slip)) * (i.gas ? 1.2 : 6.5) * clamp(V / 14, 0, 1); if (i.gas) a += Math.abs(Math.sin(slip)) * 3.4 * P.keep * c.throttle * (1 - V / P.top);
  } else {
    /* rolling slowly the car follows its wheels; faster, each axle has a tyre that must slip a little to push */
    const roll = 1 - clamp((V - 3) / 5, 0, 1), y0 = damp(c.yaw, V < .4 ? 0 : want, 10, dt), l0 = l + clamp(-l * (12 - 3 * c.setup), -limit * 2.4, limit * 2.4) * dt;
    if (roll >= 1 || f < 0) { c.yaw = y0; l = l0; } else {
      const half = P.wheelbase / 2, F = Math.max(3, f), shift = clamp(-a * .012, -.13, .16); /* weight goes to the nose under braking, to the tail under power */
      /* a tyre has one budget for turning, braking and driving together */ const push = i.gas ? Math.max(0, a) / limit : 0, stop = c.braking ? P.brake * i.brake / limit : 0, left = u => Math.sqrt(1 - Math.min(.85, u) ** 2);
      const tail = 1.10 - .16 * c.setup * P.slide, nose = limit * (1 + shift) * left(stop * .62), rear = limit * (1 - shift) * tail * left(Math.max(push * (.45 + .35 * c.setup), stop * .40));
      const front = -nose * tyre(Math.atan2(l + half * c.yaw, F) - angle), back = -rear * tyre(Math.atan2(l - half * c.yaw, F));
      let y1 = c.yaw + ((front - back) * half / 2 / INERTIA) * dt; const l1 = l + (front + back) / 2 * dt; /* the car's own stability control: catches the tail late, later still on a loose setup */
      const past = Math.max(0, Math.abs(slip) - .06 - .03 * c.setup); y1 -= y1 * Math.min(1, past * (90 - 35 * c.setup) * dt) + (y1 - want) * (9.5 - 2.5 * c.setup) * P.turn * dt; a -= Math.abs(front) / 2 * Math.abs(Math.sin(angle)) * .8;
      c.yaw = y0 * roll + y1 * (1 - roll); l = l0 * roll + l1 * (1 - roll); }
  }
  /* full stick and still not enough: the car's own electronics ease the throttle until the bend fits */
  c.over = damp(c.over ?? 0, !c.drifting && i.gas && V > 20 && Math.abs(i.steer) > .93 ? 1 : 0, 2.2, dt); if (a > 0) a *= 1 - .8 * c.over; a -= 2.6 * c.over;
  f += a * dt; if (!i.gas && !i.brake && Math.abs(f) < .12) f = 0; if (!i.gas && !i.brake && V < .4) l = 0;
  // --- velocity stays put in the world while the body turns under it
  c.vx = s * f + k * l; c.vz = k * f - s * l; c.heading += c.yaw * dt; c.x += c.vx * dt; c.z += c.vz * dt;
  const hit = world.collide?.(c); if (hit) bounce(c, hit); if (c.guide) unwedge(c, hit, i, dt);
  c.speed = Math.hypot(c.vx, c.vz); c.forward = c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading); c.slip = c.speed > 2 && c.forward > 0 ? wrapAngle(c.heading - Math.atan2(c.vx, c.vz)) : 0; c.wheel = (c.wheel + c.forward * dt / .34) % 6.28318530718;
  // --- body on its springs
  const lat = c.drifting ? c.yaw * V * .55 : c.yaw * f * 1.15; c.rollV += ((clamp(lat * .0058, -.085, .085) - c.roll) * 120 - c.rollV * 13) * dt; c.roll += c.rollV * dt; c.pitchV += ((clamp(-a * .0032, -.035, .05) - c.pitch) * 120 - c.pitchV * 12) * dt; c.pitch += c.pitchV * dt;
  /* every wheel stands on the ground under it, so a car half on the pavement is half up; the body follows on its springs */
  { const s2 = Math.sin(c.heading), k2 = Math.cos(c.heading), r = c.ride, quick = 1 - Math.exp(-(16 + V * 2.2) * dt); c.bump = 0; for (let j = 0; j < 4; j++) { const f2 = j < 2 ? 1.28 : -1.28, x2 = j % 2 ? -.78 : .78, to = (world.surface?.(c.x + s2 * f2 + k2 * x2, c.z + k2 * f2 - s2 * x2) ?? 1) < 1 ? KERB : 0; if (Math.abs(to - r[j]) > .1) c.bump = Math.min(1, V / 22); r[j] += (to - r[j]) * quick; }
    const soft = 1 - Math.exp(-11 * dt); c.tilt += (Math.atan((r[2] + r[3] - r[0] - r[1]) / 5.12) - c.tilt) * soft; c.lean += (Math.atan((r[0] + r[2] - r[1] - r[3]) / 3.12) - c.lean) * soft; c.vy += (((r[0] + r[1] + r[2] + r[3]) / 4 - c.y) * 380 - c.vy * 27) * dt; c.y += c.vy * dt; }
  // --- gearbox for the ear and the dial
  const G = P.gears, v = Math.max(0, c.forward); let g = c.gear; if (v > G[g] * .97 && g < 6) g++; else if (g > 1 && v < G[g - 1] * .74) g--; c.pop = Math.max(0, c.pop - dt * 6); if (g !== c.gear) { if (g > c.gear && c.throttle > .7) c.pop = 1; c.shift = g > c.gear ? .13 : .05; c.gear = g; }
  c.rpm = damp(c.rpm, clamp(.14 + .84 * v / G[c.gear] + (c.drifting ? .18 * c.throttle : 0) + (v < 3 ? .35 * c.throttle : 0), .12, 1.02), c.shift > 0 ? 18 : 9, dt);
}
/** nose against a wall or a post with the throttle down: roll the nose round until the car can pull away. Never against another car. */
function unwedge(c, h, i, dt) {
  c.touch = h && !h.car ? .3 : Math.max(0, (c.touch ?? 0) - dt); const s = Math.sin(c.heading), k = Math.cos(c.heading);
  if (!i.gas || i.brake || h?.car || (c.back ?? 0) <= 0 && Math.hypot(c.vx, c.vz) > 3.5) { c.wedge = c.back = 0; return; }
  if (c.back > 0) { /* boxed into a corner: roll back a little, then try again */ c.back -= dt; c.vx = -s * 4.5; c.vz = -k * 4.5; c.heading += c.free * 1.2 * dt; return; }
  if (!c.touch) { c.wedge = Math.max(0, (c.wedge ?? 0) - dt * .5); return; }
  if (!c.wedge) { const side = h ? k * h.nx - s * h.nz : 1; c.free = Math.abs(i.steer) > .2 ? Math.sign(i.steer) : Math.sign(side) || 1; } c.wedge = (c.wedge ?? 0) + dt; if (c.wedge < .12) return;
  if (c.wedge > 1.4) { c.wedge = .1; c.back = .7; return; } c.heading += c.free * 1.9 * dt; if (h) { const out = Math.min(2.2, c.wedge * 2.5); c.x += h.nx * out * dt; c.z += h.nz * out * dt; }
}
/** Marks a blow on the bodywork. `dents` holds 0..1 for: front left, front right, rear left, rear right, left door, right door. (nx, nz) points from the obstacle to the car. A badly crushed nose also costs the engine some of its pull: see health(). */
export function dent(c, nx, nz, hard) {
  if (hard < .4) return; const s = Math.sin(c.heading), k = Math.cos(c.heading), f = -(nx * s + nz * k), l = -(nx * k - nz * s), d = c.dents ??= [0, 0, 0, 0, 0, 0], door = l > 0 ? 4 : 5;
  if (hard < 3) { /* rubbing along something only scratches */ if (Math.abs(f) < .5) d[door] = Math.max(d[door], Math.min(.28, d[door] + .004)); return; }
  const a = Math.min(.75, (hard - 1.5) * .024), add = (i, v) => { d[i] = Math.min(1, d[i] + v); }; if (Math.abs(f) > .5) { const i = f > 0 ? 0 : 2; add(i, a * Math.min(1, Math.max(.15, .85 + l))); add(i + 1, a * Math.min(1, Math.max(.15, .85 - l))); } else add(door, a * .8);
}
function bounce(c, h) {
  c.x += h.nx * h.depth; c.z += h.nz * h.depth; const rx = c.vx - (h.vx ?? 0), rz = c.vz - (h.vz ?? 0), into = rx * h.nx + rz * h.nz; if (into >= 0) return;
  const hard = -into, tx = rx - h.nx * into, tz = rz - h.nz * into, rub = 1 - Math.min(.32, hard * .014); c.vx = tx * rub + h.nx * hard * .22 + (h.vx ?? 0); c.vz = tz * rub + h.nz * hard * .22 + (h.vz ?? 0);
  // slide along the wall instead of sticking to it: ease the nose towards the direction of travel
  const V = Math.hypot(c.vx, c.vz); if (V > 3 && c.forward > 0) { const turn = wrapAngle(Math.atan2(c.vx, c.vz) - c.heading); if (Math.abs(turn) < 1.5) c.heading += turn * Math.min(.5, .05 + hard * .012); }
  dent(c, h.nx, h.nz, hard); if (hard > c.impact) { c.impact = hard; c.hitX = h.nx; c.hitZ = h.nz; } if (hard > 6) { c.drifting = false; c.damage = Math.min(1, c.damage + hard * .004); }
}
