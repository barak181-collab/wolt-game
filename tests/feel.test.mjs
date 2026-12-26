import test from 'node:test'; import assert from 'node:assert/strict'; import { human, ride } from '../tools/feel.mjs'; import { createHandlebar } from '../src/game/handlebar.js'; import { createScooter } from '../src/game/physics.js';
const D = 180 / Math.PI, turned = (v, T, all = 2) => ride(v, t => t < T ? 1 : 0, all).s.heading * D;
test('a tap on a key nudges the scooter, it does not throw it', () => { for (const v of [3, 5, 7, 11, 15]) { const a = turned(v, .1); assert.ok(a > .3 && a < 3, `${v} m/s: ${a}`); } });
test('a held key still makes a city corner', () => { for (const v of [4, 5, 7]) { const { log } = ride(v, () => 1, 4), at = log.find(q => q.h * D > 90)?.t; assert.ok(at > 1.4 && at < 3, `${v} m/s: ${at}`); } });
test('a person with slow reactions keeps the lane with on/off keys', () => { for (const v of [4, 7, 11, 15]) { const now = human(v, false), before = human(v, true); assert.ok(now.off < .35, `${v}: ${now.off}`); assert.ok(now.lean < before.lean * .75, `${v}: ${now.lean} of ${before.lean}`); } });
test('hands off, the scooter settles along the street, but never turns into one', () => {
  const go = h => { const r = ride(8, (t, s) => { if (!t) s.heading = s.dir = h; return 0; }, 5, false, 0); return r.s.heading; };
  assert.ok(Math.abs(go(.2)) < .02); assert.ok(Math.abs(go(-.3)) < .03); assert.ok(Math.abs(go(1) - 1) < 1e-6); assert.ok(Math.abs(go(Math.PI - .2) - Math.PI) < .02, 'rides against the drawn direction too'); });
test('left and right are mirror images, and sliding gets full lock', () => { const a = ride(9, () => 1, 2).s.heading, b = ride(9, () => -1, 2).s.heading; assert.ok(Math.abs(a + b) < 1e-9); assert.equal(createHandlebar().turn(1, { ...createScooter(0, 0, 0), speed: 9 }, .016, 1), 1); });
