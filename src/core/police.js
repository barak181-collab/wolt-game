// Heat and pursuit. Patrol cars drive the same physics as the player, so they can be out-driven.
import { SPEC, createCar, stepCar } from './vehicle.js'; import { clamp, wrapAngle } from './geometry.js'; import { polyline } from './nav.js'; import { followLine } from './driver.js';
export const HEAT = { max: 5, busted: 3.2, escape: 9, sight: 95 };
export function createPolice(city, nav, world) {
  const units = Array.from({ length: 5 }, (_, id) => ({ id, live: false, car: createCar(1e5, 1e5, 0, .15), input: {}, brain: {}, plan: 0 })), state = { heat: 0, active: false, lost: 0, held: 0, time: 0, seen: false }, events = [];
  const place = (u, me, t) => { const a = t * 2.399 + u.id, d = 120 + u.id * 18, p = nav.project(clamp(me.x + Math.sin(a) * d, city.bounds[0] + 20, city.bounds[2] - 20), clamp(me.z + Math.cos(a) * d, city.bounds[1] + 20, city.bounds[3] - 20)); if (!p || Math.hypot(p.x - me.x, p.z - me.z) < 65) return; let h = p.heading; if (Math.cos(h - Math.atan2(me.x - p.x, me.z - p.z)) < 0) h += Math.PI; Object.assign(u, { live: true, brain: {}, plan: 0 }); Object.assign(u.car, createCar(p.x, p.z, h, .15)); u.car.vx = Math.sin(h) * 14; u.car.vz = Math.cos(h) * 14; };
  const stop = () => { state.active = false; state.heat = 0; state.lost = state.held = state.time = 0; for (const u of units) { u.live = false; u.car.x = u.car.z = 1e5; } };
  return { units, state, events, stop,
    /** amount in heat levels; the first full level starts a pursuit */
    provoke(amount) { state.heat = Math.min(HEAT.max, state.heat + amount); if (!state.active && state.heat >= 1) { state.active = true; state.time = state.lost = 0; events.push({ type: 'pursuit' }); } },
    update(dt, me, bodies = []) {
      if (!state.active) { state.heat = Math.max(0, state.heat - dt * .03); return; } state.time += dt; state.heat = Math.min(HEAT.max, state.heat + dt * .012); const want = Math.min(units.length, 1 + Math.floor(state.heat)); let near = 1e9;
      units.forEach((u, i) => { if (!u.live) { if (i < want) place(u, me, state.time + i); return; } const c = u.car, dx = me.x - c.x, dz = me.z - c.z, d = Math.hypot(dx, dz); if (d > 260 || (u.brain.jams ?? 0) > 3) { u.live = false; return; }
        if (d < 34) { const lead = Math.min(.8, d / 45), tx = me.x + me.vx * lead + Math.cos(me.heading) * (i % 2 ? 2 : -2) * Math.min(1, d / 12), tz = me.z + me.vz * lead, e = wrapAngle(Math.atan2(tx - c.x, tz - c.z) - c.heading); u.input = { gas: Math.abs(e) < 1.4 && (d > 7 || me.speed > 4) ? 1 : 0, brake: (Math.abs(e) > 1 && c.speed > 9) || (d < 8 && c.speed > me.speed + 3) ? 1 : 0, steer: clamp(e * 2.8, -1, 1), handbrake: 0, nitro: 0 }; u.brain.s = 0; u.plan = 0; }
        else { if ((u.plan -= dt) <= 0 || !u.brain.line) { const a = nav.project(c.x, c.z), b = nav.project(me.x + me.vx * .8, me.z + me.vz * .8); if (a && b) { const A = Math.cos(a.heading - Math.atan2(dx, dz)) > 0 ? a.edge.b : a.edge.a, B = Math.hypot(city.nodes[b.edge.a].x - c.x, city.nodes[b.edge.a].z - c.z) < Math.hypot(city.nodes[b.edge.b].x - c.x, city.nodes[b.edge.b].z - c.z) ? b.edge.a : b.edge.b, ids = a.edge === b.edge ? null : nav.route(A, B); u.brain.line = polyline([[c.x, c.z], ...(ids ? ids.map(n => [city.nodes[n].x, city.nodes[n].z]) : []), [me.x, me.z]]); u.brain.s = 0; } u.plan = 1.3; } if (u.brain.line) followLine(u.brain, c, u.input, dt, { pace: .85 + state.heat * .07, others: bodies, limit: 40 + state.heat * 5 }); }
        stepCar(c, u.input, { collide: q => world.collide(q, bodies), surface: world.surface }, dt); near = Math.min(near, d); });
      state.seen = near < HEAT.sight; state.lost = state.seen ? 0 : state.lost + dt; state.held = near < 9 && me.speed < 2.2 ? state.held + dt : Math.max(0, state.held - dt * 2);
      if (state.lost > HEAT.escape) { events.push({ type: 'escaped', heat: state.heat, time: state.time }); stop(); } else if (state.held > HEAT.busted) { events.push({ type: 'busted', heat: state.heat }); stop(); }
    } };
}
export { SPEC };
