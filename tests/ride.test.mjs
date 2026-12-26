import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { createScooter, step, LIMITS } from '../src/game/physics.js'; import { createWorld } from '../src/game/world.js';
const map = JSON.parse(readFileSync(new URL('../public/data/map.json', import.meta.url))), world = createWorld(map), open = { push: () => null, onRoad: () => true };
const run = (s, i, w, t, f) => { for (let k = 0; k < t * 60; k++) { step(s, i, w, 1 / 60); f?.(s); } return s; };
test('accelerates to a city-scooter top speed and never past it', () => { const s = run(createScooter(0, 0, 0), { gas: 1, brake: 0, steer: 0 }, open, 25); assert.ok(s.speed > 13 && s.speed <= LIMITS.top, `${s.speed}`); assert.ok(s.z > 0 && Math.abs(s.x) < 1e-9); });
test('brakes to a stop, then creeps backwards', () => { const s = createScooter(0, 0, 0); s.speed = 12; run(s, { gas: 0, brake: 1, steer: 0 }, open, 1.6); assert.ok(s.speed <= .2); run(s, { gas: 0, brake: 1, steer: 0 }, open, 4); assert.ok(s.speed < 0 && s.speed >= -LIMITS.reverse - .1); });
test('left input turns left (+heading) and leans into the turn', () => { const s = createScooter(0, 0, 0); s.speed = 8; run(s, { gas: 1, brake: 0, steer: 1 }, open, 1); assert.ok(s.heading > .5); assert.ok(s.x > 0); assert.ok(s.lean > .2 && s.lean < .9); });
test('coasts to rest without input', () => { const s = createScooter(0, 0, 0); s.speed = 6; run(s, { gas: 0, brake: 0, steer: 0 }, open, 20); assert.equal(s.speed, 0); });
test('frame rate does not change the ride', () => { const a = createScooter(0, 0, 0), b = createScooter(0, 0, 0), i = { gas: 1, brake: 0, steer: .3 }; for (let k = 0; k < 120; k++) step(a, i, open, 1 / 30); for (let k = 0; k < 576; k++) step(b, i, open, 1 / 144); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1.6, `${Math.hypot(a.x - b.x, a.z - b.z)}`); });
test('Dizengoff is on the map, rideable and named from OSM', () => { const n = world.street(-18, -625); assert.equal(n.name, 'דיזנגוף'); assert.ok(world.onRoad(...n.t)); });
test('Rothschild is on the map too', () => assert.ok(map.streets.some(s => s.n === 'שדרות רוטשילד')));
test('never ends up inside a building, from 40 blind full-throttle rides', () => {
  const inside = (x, z) => map.buildings.some(b => { if (b.b >= 250) return false; let c = false; for (let i = 0; i < b.r.length; i += 6) { const q = b.r.slice(i, i + 6).map(v => v / 100), e = (a, d, f, g) => (f - a) * (z - d) - (g - d) * (x - a), p = e(q[0], q[1], q[2], q[3]), r = e(q[2], q[3], q[4], q[5]), s = e(q[4], q[5], q[0], q[1]); if ((p > 0 && r > 0 && s > 0) || (p < 0 && r < 0 && s < 0)) c = true; } return c; });
  let rode = 0; for (let k = 0; rode < 40; k++) { const st = map.streets[(k * 97) % map.streets.length], s = createScooter(st.p[0] / 100, st.p[1] / 100, k); if (!world.inBounds(s.x, s.z) || inside(s.x, s.z)) continue; rode++; run(s, { gas: 1, brake: 0, steer: Math.sin(k) }, world, 8); assert.ok(!inside(s.x, s.z), `ride ${k} ended in a wall at ${s.x.toFixed(1)},${s.z.toFixed(1)}`); }
});
test('open lane on the hero street: 200 m of Dizengoff without touching anything', () => {
  const n = world.street(-18, -625), s = createScooter(...n.t, n.heading); let d = 0, hits = 0;
  while (d < 200) { const h = world.street(s.x, s.z); assert.ok(h); s.x += Math.sin(h.heading) * .5; s.z += Math.cos(h.heading) * .5; d += .5; const q = world.street(s.x, s.z); if (q) [s.x, s.z] = q.t; if (world.push(s.x, s.z, .42)) hits++; }
  assert.equal(hits, 0);
});
