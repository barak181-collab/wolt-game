// Draws the moving city: instanced cars, buses, people, headlamp pools and traffic lights.
import * as THREE from 'three/webgpu';
import { attribute, float, fract, length, max, mix, positionGeometry, saturate, smoothstep as ss, step, uniform, varying, vec2, vec3 } from 'three/tsl';
import { lit, smoothstep } from '../env.js';
import { loadModel } from './props.js';
import { FLAG } from './vehicles.js';
import { Folk, FACES } from './folk.js';
import { GREEN, AMBER, CYCLE } from '../game/graph.js';

const NIL = new THREE.Matrix4().makeScale(0, 0, 0);
/** instances rewritten every frame, one set per level of detail */
class Movers {
  constructor(group, lods) { this.lods = lods.map(({ r, cap, parts }) => ({ r, n: 0, sets: parts.map(([g0, m]) => { const g = g0.clone(); g.setAttribute('icol', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('mot', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); const i = new THREE.InstancedMesh(g, m, cap); i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.frustumCulled = false; i.count = 0; group.add(i); return i; }), cap })); }
  begin() { for (const l of this.lods) l.n = 0; }
  put(d, mat, col, mot) { const l = this.lods.find(l => d < l.r); if (!l || l.n >= l.cap) return; for (const m of l.sets) { m.setMatrixAt(l.n, mat); m.geometry.attributes.icol.array.set(col, l.n * 3); m.geometry.attributes.mot.array.set(mot, l.n * 4); } l.n++; }
  end() { if (!this.warm) { this.warm = true; for (const l of this.lods) if (!l.n) { for (const m of l.sets) m.setMatrixAt(0, NIL); l.n = 1; } } for (const l of this.lods) for (const m of l.sets) { m.count = l.n; m.visible = l.n > 0; if (l.n) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.icol.needsUpdate = true; m.geometry.attributes.mot.needsUpdate = true; } } }
}
export const PAINTS = ['#e9e9e6', '#e4e5e3', '#dcdedd', '#a7abad', '#8c9093', '#3a3d41', '#121315', '#1c2f4d', '#6b1414'].map(c => new THREE.Color(c));
export const tagged = (c, i) => [c.r, c.g, (Math.floor(c.b * 64) + ((i & 7) + .5) / 8) / 64];

export async function buildActors(kit, graph, world, detail) {
  const group = new THREE.Group(); group.name = 'actors'; const E = (l, m) => Object.entries(l).map(([k, g]) => [g, m[k]]);
  const kinds = {}; for (const [n, far] of [['hatch', 300], ['sedan', 300], ['suv', 300], ['bus', 320]]) { const l = await loadModel(n), m = n === 'bus' ? kit.bus : kit.car[n]; kinds[n] = new Movers(group, [{ r: n === 'bus' ? 26 : 17, cap: 12, parts: E(l[0], m) }, { r: 95, cap: 40, parts: E(l[1], m) }, { r: far, cap: 60, parts: E(l[2], m) }]); }
  const folk = await Folk.load(detail); group.add(folk.group);
  // light thrown on the wet road ahead of and behind each vehicle
  const pool = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), p = positionGeometry, m0 = varying(attribute('mot', 'vec4')), w = float(.55).add(p.z.mul(.30)), beam = smoothstep(1, .15, p.x.abs().sub(.42).abs().div(w)).mul(saturate(p.z.mul(1.4))).mul(ss(9, .6, p.z)), rear = saturate(float(1).sub(length(vec2(p.x.div(1.5), p.z.add(.4).div(1.9)))));
  pool.fog = false; pool.colorNode = mix(vec3(1, .035, .02).mul(rear.mul(rear)).mul(m0.z.mul(.30).add(.06)), vec3(1, .92, .78).mul(beam).mul(.13), step(0, p.z).mul(m0.x)); const pg = new THREE.PlaneGeometry(4.4, 11).rotateX(-Math.PI / 2).translate(0, .012, 3.3), pools = new Movers(group, [{ r: 120, cap: 160, parts: [[pg, pool]] }]); for (const l of pools.lods) for (const m of l.sets) { m.layers.set(1); m.renderOrder = 5; }
  // blue strobes of the patrol car, amber sign of the taxi
  const cap = new THREE.MeshBasicNodeMaterial(), kindOf = m0.y, flip = step(0, p.x), strobe = step(.5, fract(m0.x.add(flip.mul(.5)))), taxi = mix(vec3(1.0, .72, .12).mul(1.6), vec3(.02), step(.10, p.x.abs()).mul(0)); cap.fog = true; cap.colorNode = mix(taxi, vec3(.05, .22, 1).mul(strobe.mul(18).add(.3)), kindOf); const beacons = new Movers(group, [{ r: 200, cap: 24, parts: [[new THREE.BoxGeometry(.95, .11, .24), cap]] }]);

  // ---- traffic lights, one post per approach
  const clock = uniform(0), sigC = varying(attribute('icol', 'vec3')), f = fract(clock.add(sigC.x).div(CYCLE).add(sigC.y.mul(.5))), gy = p.y, face = smoothstep(.090, .080, vec2(p.x, fract(gy.sub(2.45).div(.27)).sub(.5).mul(.27)).length()), slot = gy.sub(2.45).div(.27).floor();
  const blink = step(GREEN - .07, f).mul(step(fract(clock.mul(1.1)), .5)), go = step(f, GREEN).mul(blink.oneMinus()), amber = max(step(GREEN, f).mul(step(f, AMBER)), step(.965, f)), red = step(AMBER, f), sg = new THREE.MeshBasicNodeMaterial(); sg.fog = true;
  sg.colorNode = mix(vec3(.004), vec3(1, .03, .015).mul(red).mul(step(1.5, slot)).add(vec3(1, .42, .02).mul(amber).mul(step(.5, slot)).mul(step(slot, 1.5))).add(vec3(.03, 1, .42).mul(go).mul(step(slot, .5))).mul(13).add(.012), face);
  const steel = lit({ color: '#1b1d20', rough: .42, metal: .3, spec: true, env: .7 }), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), post = [new THREE.CylinderGeometry(.055, .065, 3.4, 14).translate(0, 1.7, -.13), box(.29, .90, .16, 0, 2.855, 0), ...[0, 1, 2].map(i => new THREE.CylinderGeometry(.115, .115, .16, 16, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 2.585 + i * .27, .14))];
  const phases = []; let hurried = 0, posts = []; for (const s of graph.stops) for (const o of [.7, 1.1, 1.6, 2.2]) { const rx = -Math.cos(s.h), rz = Math.sin(s.h), x = s.x + rx * (s.half + o) + Math.sin(s.h) * .8, z = s.z + rz * (s.half + o) + Math.cos(s.h) * .8; if (world.onRoad(x, z) || world.solid(x, z, .3)) continue; world.post(x, z, .10); posts.push([x, z, s.h + Math.PI, graph.clusters[s.sig].off, s.g, s.sig]); break; }
  const col = Float32Array.from(posts.flatMap(q => [q[3], q[4], 0])), mk = (g, m) => { g.setAttribute('icol', new THREE.InstancedBufferAttribute(col, 3)); phases.push(g.attributes.icol); const i = new THREE.InstancedMesh(g, m, Math.max(1, posts.length)); posts.forEach((q, k) => i.setMatrixAt(k, new THREE.Matrix4().makeRotationY(q[2]).setPosition(q[0], .13, q[1]))); i.frustumCulled = false; group.add(i); return i; };
  for (const g of post) mk(g, steel); mk(new THREE.PlaneGeometry(.26, .81).translate(0, 2.855, .084), sg);

  let last = 0; const mat = new THREE.Matrix4(), flat = new THREE.Matrix4();
  return { group, posts, clock, host: null, rider: null,
    update(traffic, cam, dir, half) {
      clock.value = traffic.time; const ease = 1 - Math.exp(-Math.max(0, Math.min(.1, traffic.time - last)) * 4); last = traffic.time; if (graph.hurried !== hurried) { hurried = graph.hurried; posts.forEach((q, i) => { col[i * 3] = graph.clusters[q[5]].off % CYCLE; }); for (const a of phases) a.needsUpdate = true; } for (const k of Object.values(kinds)) k.begin(); folk.begin(); pools.begin(); beacons.begin(); const A = Math.min(1.5, half + .1), ca = Math.cos(A), sa = Math.sin(A), L = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / L, fz = dir.z / L, seen = (x, z, r) => { const dx = x - cam.x, dz = z - cam.z; return Math.abs(dx * fz - dz * fx) * ca - (dx * fx + dz * fz) * sa < r; };
      for (const v of traffic.V) { const d = Math.hypot(v.x - cam.x, v.z - cam.z); if (!seen(v.x, v.z, 9)) continue; mat.makeRotationY(v.h).setPosition(v.x, 0, v.z); const flags = FLAG.lights + FLAG.driver + (v.blink > 0 ? FLAG.left : v.blink < 0 ? FLAG.right : 0) + (v.taxi ? FLAG.taxi : 0) + (v.police ? FLAG.police : 0), c = v.col ??= tagged(PAINTS[v.tone % 9], v.plate); kinds[v.kind].put(d, mat, c, [v.roll, flags, v.brake, v.h]);
        const nose = v.kind === 'bus' ? 5.9 : 2.05; flat.makeRotationY(v.h).setPosition(v.x + Math.sin(v.h) * nose, 0, v.z + Math.cos(v.h) * nose); pools.put(d, flat, c, [1, 0, 0, 0]); flat.setPosition(v.x - Math.sin(v.h) * (nose + .2), 0, v.z - Math.cos(v.h) * (nose + .2)); pools.put(d, flat, c, [0, 0, v.brake, 0]);
        if (v.police || v.taxi) { const y = v.kind === 'suv' ? 1.72 : 1.50; if (v.taxi) { mat.makeRotationY(v.h).scale(new THREE.Vector3(.34, 1, .55)); } mat.setPosition(v.x - Math.sin(v.h) * .3, y, v.z - Math.cos(v.h) * .3); beacons.put(d, mat, c, [traffic.time * 1.7, v.police ? 1 : 0, 0, 0]); } }
      for (const q of this.host ? [...traffic.P, this.host] : traffic.P) { const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (!seen(q.x, q.z, 1.2)) continue; q.step ??= Math.PI * 2 / (folk.cast[q.look % FACES].rig.stride * q.size); const seed = (q.look * .618) % 1, still = q.gait < .15 && !(q.jump > 0);
        // now and then somebody reads a phone, standing or strolling; people close by turn their head to the scooter
        const reads = q !== this.host && seed > .62 && (still || seed > .9) ? 1 : 0, me = this.rider, dx = (me?.x ?? 0) - q.x, dz = (me?.z ?? 0) - q.z, near = me && Math.hypot(dx, dz) < 9, turn = near ? Math.atan2(Math.sin(Math.atan2(dx, dz) - q.h), Math.cos(Math.atan2(dx, dz) - q.h)) : 0; q.glance = (q.glance ?? 0) + ((Math.abs(turn) < 1.7 ? Math.max(-1.05, Math.min(1.05, turn)) : 0) - (q.glance ?? 0)) * ease; q.phone = (q.phone ?? 0) + (reads - (q.phone ?? 0)) * ease;
        folk.put(d, q.look % FACES, { x: q.x, y: world.onRoad(q.x, q.z) ? 0 : .14, z: q.z, h: q.h, size: q.size, stride: q.phase / (Math.PI * 2), gait: Math.min(1, q.gait / 1.1), t: traffic.time, seed, phone: q.phone, glance: q.glance, alarm: Math.max(0, Math.min(1, (q.jump ?? 0) * 1.4)) }); }
      for (const k of Object.values(kinds)) k.end(); folk.end(); pools.end(); beacons.end();
    } };
}
