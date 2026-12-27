import test from 'node:test'; import assert from 'node:assert/strict'; import { straight } from '../src/world/ground.js';
const curb = (pts, k, n) => ({ p: Int32Array.from(pts.flat()), k: Uint8Array.from(k), n: Float32Array.from(n.flat()) });
test('a straight kerb becomes one piece, and stops at a colour change or a bend', () => {
  const pts = [], k = [], n = []; for (let i = 0; i < 12; i++) { pts.push([i * 50, 0]); k.push(i < 6 ? 1 : 2); n.push([0, 1]); }
  assert.equal(straight(curb(pts, k, n), 0), 6); assert.equal(straight(curb(pts, k.fill(1), n), 0) >= 11, true);
  pts[5] = [250, 40]; assert.ok(straight(curb(pts, k, n), 0) <= 4);
});
test('pieces always move forward and never swallow a gap', () => {
  const pts = [[0, 0], [50, 0], [100, 0], [900, 0], [950, 0]], n = pts.map(() => [0, 1]), r = curb(pts, [0, 0, 0, 0, 0], n);
  for (let i = 0; i < 5; i++) assert.ok(straight(r, i) > i); assert.equal(straight(r, 0), 2);
});
