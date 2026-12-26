// The walk: planted feet stay put, soles stay on the pavement, hips move smoothly.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
globalThis.self ??= globalThis; const { CAST, POSE, makeRig, pose } = await import('../src/world/folk.js');
const rigs = CAST.map(n => { const b = readFileSync(new URL(`../public/people/${n}.bin`, import.meta.url)), l = b.readUInt32LE(0); return [n, makeRig(JSON.parse(b.subarray(4, 4 + l)).joints)]; });
const at = (b, x, y, z) => [0, 4, 8].map(q => POSE[b * 12 + q] * x + POSE[b * 12 + q + 1] * y + POSE[b * 12 + q + 2] * z + POSE[b * 12 + q + 3]);
const still = { x: 0, y: 0, z: 0, h: 0, size: 1, stride: 0, gait: 0, t: 0, seed: .3 };

test('a planted foot does not skate and no shoe sinks into the pavement', () => {
  for (const [n, rig] of rigs) { const N = 240, run = k => { pose(rig, 0, { ...still, z: rig.stride * k / N, stride: k / N, gait: 1 }); return rig.foot.map(f => f.map(([b, x, y, z]) => at(b, rig.J[b].x + x, rig.J[b].y + y, rig.J[b].z + z))); };
    let prev = run(0); for (let k = 1; k <= N; k++) { const q = run(k), slip = Math.min(...q.flatMap((f, i) => f.map((p, j) => p[1] < .006 && prev[i][j][1] < .006 ? Math.hypot(p[0] - prev[i][j][0], p[2] - prev[i][j][2]) * N : 9)));
      assert.ok(slip < .45, `${n}: slides ${slip.toFixed(2)} m per stride at phase ${k / N}`); for (const f of q) for (const p of f) assert.ok(p[1] > -.025, `${n}: sole ${p[1].toFixed(3)} at phase ${k / N}`); prev = q; } }
});
test('hips rise and fall like a person, without jolts', () => {
  for (const [n, rig] of rigs) { const y = []; for (let k = 0; k <= 200; k++) { pose(rig, 0, { ...still, stride: k / 200, gait: 1 }); y.push(at(0, ...rig.J[0])[1]); } const bob = Math.max(...y) - Math.min(...y); assert.ok(bob > .015 && bob < .065, `${n} bob ${bob}`); for (let k = 1; k <= 200; k++) assert.ok(Math.abs(y[k] - y[k - 1]) < .008, `${n} jolt at ${k / 200}`); }
});
test('every pose is finite, and standing people keep both feet down', () => {
  for (const [n, rig] of rigs) for (let i = 0; i < 40; i++) { pose(rig, 0, { ...still, t: i * 1.7, seed: i / 40, phone: i % 2, alarm: i % 3 / 2, glance: Math.sin(i) }); assert.ok(POSE.subarray(0, 264).every(Number.isFinite), n); for (const f of rig.foot) for (const [b, x, y, z] of f) assert.ok(Math.abs(at(b, rig.J[b].x + x, rig.J[b].y + y, rig.J[b].z + z)[1]) < .03, n); }
});
