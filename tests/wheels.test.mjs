import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { wheelSet } from '../src/render/wheels.js';
const HOMES = { z370: 1, gt86: 1, s2000: 1, m4: 1, gtr: 1 };
for (const id of ['z370', 'gt86', 's2000', 'm4', 'gtr', 'patrol', 'traffic']) test(`${id}: the tyre faces outwards and stays inside its size at every level of detail`, () => {
  for (const g of wheelSet(id, 1, .7)) { const p = g.attributes.position.array, m = g.attributes.info.array, I = g.index.array; let seen = 0, reach = 0;
    for (const v of p) assert.ok(Number.isFinite(v));
    for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => [...p.slice(I[t + k] * 3, I[t + k] * 3 + 3)]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], o = a.map((v, i) => (v + b[i] + c[i]) / 3), r = Math.hypot(o[1], o[2]), l = Math.hypot(...n); reach = Math.max(reach, ...[a, b, c].map(q => Math.hypot(q[1], q[2]))); if (m[I[t] * 4] !== 14 || l < 1e-10) continue; seen++;
      // the middle of the rubber is the ring at radius .87: every face must look away from it
      assert.ok(n[0] * o[0] + (n[1] * o[1] + n[2] * o[2]) / r * (r - .87) > 0, `triangle ${t / 3} at x ${o[0].toFixed(2)} r ${r.toFixed(2)} looks inwards`); }
    assert.ok(seen > 50); assert.ok(reach < 1.001); } });
test('the five cars stand on the road with the same wheel on every corner', () => { for (const id in HOMES) { const { hubs } = JSON.parse(fs.readFileSync(new URL(`../public/assets/cars/${id}.json`, import.meta.url))); for (const h of hubs) { assert.equal(h[1], h[3]); assert.equal(h[3], hubs[0][3]); } for (const i of [0, 2]) assert.ok(Math.abs(hubs[i][0] + hubs[i + 1][0]) < .002); } });
