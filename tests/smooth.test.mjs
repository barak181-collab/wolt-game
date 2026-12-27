import test from 'node:test'; import assert from 'node:assert/strict';
import { LEVELS, createGovernor } from '../src/core/governor.js'; import { generateCity } from '../src/core/city.js'; import { createCollision } from '../src/core/collision.js'; import { createCar, stepCar } from '../src/core/vehicle.js';
const run = (g, cost, seconds) => { let t = 0, n = 0; while (t < seconds * 1000) { const ms = Math.max(16.7, cost(LEVELS[g.level])); t += ms; if (g.frame(ms)) n++; } return n; };
const load = (ms, l) => ms * (.25 + .5 * l.scale ** 2) * (l.mirror === false ? .6 : 1) * (l.detail ?? 1) ** .5 / .75;
test('a slow machine is smoothed out within four seconds', () => { const g = createGovernor(); run(g, l => load(48, l), 4); assert.ok(load(48, LEVELS[g.level]) < 21, `level ${g.level}`); });
test('a picture that gets no faster for being poorer is given back in full', () => { const g = createGovernor(); run(g, () => 33.3, 12); assert.equal(g.level, 0); assert.ok(g.locked); });
test('the picture is never drawn under six tenths of its size', () => { for (const l of LEVELS) assert.ok(l.scale >= .6); });
test('a fast machine keeps every effect, and one hitch or a hidden tab changes nothing', () => { const g = createGovernor(); let n = 0; run(g, () => ++n % 90 ? 16.7 : 180, 40); g.frame(9000); assert.equal(g.level, 0); });
test('the picture does not keep switching back and forth', () => { const g = createGovernor(); run(g, l => 24 * l.scale ** 2, 5); assert.ok(run(g, l => 24 * l.scale ** 2, 240) <= 3); });
const city = generateCity(2015), col = createCollision(city);
test('holding the throttle against a wall, tree or lamp never leaves the player stuck', () => {
  for (const [x, z, h] of [[77.2, -84.2, 1.45], [21.3, -172.2, -.85], [-284.1, -289.6, -1.85], [7.8, -87.6, 3.86], [18.6, -71.3, -.26], [78.4, -287.6, -3.11], [13.3, -216.7, -.03], [-108.3, -286.2, -2.25], [-12.7, -87.5, 2.4]]) for (const steer of [0, 1, -1]) {
    const c = createCar(x, z, h); c.guide = true; let far = 0; for (let i = 0; i < 60 * 4; i++) { stepCar(c, { gas: 1, brake: 0, steer: i < 40 ? steer : 0, handbrake: 0, nitro: 0 }, { collide: q => col.collide(q, []), surface: col.surface }, 1 / 60); far = Math.max(far, Math.hypot(c.x - x, c.z - z)); } assert.ok(far > 5, `${x},${z} steer ${steer}: moved ${far.toFixed(1)} m`); } });
