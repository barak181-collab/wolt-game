// What the rear wheel leaves behind: a fine spray off the wet road, and dark-bright tracks where the tyre lets go.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, length, mx_noise_float, positionGeometry, positionWorld, smoothstep, uv, varying, vec2, vec3, vec4, cameraProjectionMatrix } from 'three/tsl';
import { irradiance } from '../env.js';

export function buildWake() {
  const group = new THREE.Group(); group.name = 'wake';
  // ---- spray: soft camera-facing puffs lit by whatever light is on the road there
  const N = 70, a = new Float32Array(N * 4), k = new Float32Array(N * 2), geo = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv);
  geo.setAttribute('puff', new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('fade', new THREE.InstancedBufferAttribute(k, 2).setUsage(THREE.DynamicDrawUsage)); geo.instanceCount = N;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), P = attribute('puff', 'vec4'), F = varying(attribute('fade', 'vec2')), c = varying(P.xyz);
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(P.xyz, 1)).add(vec4(positionGeometry.xy.mul(P.w), 0, 0)));
  const d = length(uv().sub(.5)).mul(2), puffy = mx_noise_float(vec3(uv().mul(3.1), F.y)).mul(.5).add(.6);
  m.fog = false; m.colorNode = irradiance(c, vec3(0, 1, 0)).mul(1.5).add(vec3(.045, .036, .036)); m.opacityNode = smoothstep(1, .1, d).mul(puffy).mul(F.x).mul(smoothstep(1.6, 4.2, cameraPosition.sub(c).length()));
  const spray = new THREE.Mesh(geo, m); spray.frustumCulled = false; spray.renderOrder = 6; group.add(spray);
  const parts = Array.from({ length: N }, () => ({ t: 9, life: 1 })); let next = 0, debt = 0;
  // ---- tracks: a ring buffer of quads just above the tarmac
  const M = 260, tp = new Float32Array(M * 12), ta = new Float32Array(M * 8), ti = []; for (let i = 0; i < M; i++) { const b = i * 4; ti.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('ink', new THREE.BufferAttribute(ta, 2).setUsage(THREE.DynamicDrawUsage)); tg.setIndex(ti);
  const tm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), ink = varying(attribute('ink', 'vec2')); tm.polygonOffset = true; tm.polygonOffsetFactor = tm.polygonOffsetUnits = -4;
  tm.colorNode = vec3(.006, .006, .007); tm.opacityNode = smoothstep(1, .35, ink.x.abs()).mul(ink.y).mul(mx_noise_float(positionWorld.mul(7)).mul(.45).add(.72));
  const tracks = new THREE.Mesh(tg, tm); tracks.frustumCulled = false; tracks.renderOrder = 2; group.add(tracks); let ring = 0, last = null;
  return { group,
    update(s, dt) {
      const v = Math.abs(s.speed), fx = Math.sin(s.heading), fz = Math.cos(s.heading), x = s.x - fx * .62, z = s.z - fz * .62, slide = s.drifting ? Math.min(1, Math.abs(s.slip) * 2.2) : 0;
      debt = s.road && s.down <= 0 ? Math.min(6, debt + dt * (Math.max(0, v - 4.5) * 2.0 + slide * 34)) : 0;
      while (debt >= 1) { debt--; const p = parts[next++ % N], r = () => Math.random() - .5, up = .5 + v * .05 + slide * .5, dx = Math.sin(s.dir), dz = Math.cos(s.dir); Object.assign(p, { t: 0, life: .38 + Math.random() * .4, x: x + r() * .12, y: .09 + Math.random() * .1, z: z + r() * .12, vx: dx * s.speed * .36 + r() * (.9 + slide * 2.4), vy: up + Math.random() * .7, vz: dz * s.speed * .36 + r() * (.9 + slide * 2.4), size: .16 + Math.random() * .14 + slide * .2, a: Math.min(.55, .10 + v * .020) + slide * .3, n: Math.random() * 40 }); }
      parts.forEach((p, i) => { p.t += dt; const u = p.t / p.life; if (u >= 1) { a[i * 4 + 3] = 0; k[i * 2] = 0; return; } p.x += p.vx * dt; p.y = Math.max(.04, p.y + p.vy * dt); p.z += p.vz * dt; p.vy -= 3.2 * dt; const f = Math.exp(-2.6 * dt); p.vx *= f; p.vz *= f; a.set([p.x, p.y, p.z, p.size * (1 + u * 3.4)], i * 4); k[i * 2] = p.a * (1 - u) * Math.min(1, u * 7); k[i * 2 + 1] = p.n; });
      geo.attributes.puff.needsUpdate = geo.attributes.fade.needsUpdate = true;
      const on = s.road && s.down <= 0 && v > 2 && slide > .12 ? .35 + slide * .45 : 0; if (!on) { last = null; return; }
      if (last && Math.hypot(x - last[0], z - last[1]) < .22) return;
      const w = .055 + slide * .05, nx = Math.cos(s.dir), nz = -Math.sin(s.dir), now = [x, z, nx * w, nz * w, on];
      if (last) { const b = ring++ % M; tp.set([last[0] - last[2], .012, last[1] - last[3], last[0] + last[2], .012, last[1] + last[3], x - now[2], .012, z - now[3], x + now[2], .012, z + now[3]], b * 12); ta.set([-1, last[4], 1, last[4], -1, on, 1, on], b * 8); tg.attributes.position.needsUpdate = tg.attributes.ink.needsUpdate = true; }
      last = now;
    } };
}
