// Where to stop: a ring of light on the wet road and a thin shaft that can be seen over the traffic.
import * as THREE from 'three/webgpu';
import { float, positionGeometry, sin, uniform, vec3, atan, mix } from 'three/tsl';
import { U, smoothstep } from '../env.js';
export function buildMarker() {
  const group = new THREE.Group(); group.visible = false; const c = uniform(new THREE.Color('#f6b414')), near = uniform(1), P = positionGeometry, opt = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const ring = new THREE.MeshBasicNodeMaterial(opt), r = P.xz.length(), dash = smoothstep(.15, .35, sin(atan(P.z, P.x).mul(12).add(U.time.mul(1.6))).abs()); ring.fog = false; ring.colorNode = vec3(c).mul(smoothstep(2.0, 2.08, r).mul(smoothstep(2.32, 2.24, r)).mul(dash).mul(2.2).add(smoothstep(.2, 2.1, r).mul(smoothstep(2.15, 2.05, r)).mul(.10)));
  const shaft = new THREE.MeshBasicNodeMaterial(opt); shaft.fog = false; shaft.colorNode = vec3(c).mul(smoothstep(11, 0, P.y).pow(2)).mul(near).mul(mix(float(.10), float(.16), sin(P.y.mul(2.2).sub(U.time.mul(3))).mul(.5).add(.5)));
  const a = new THREE.Mesh(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2).translate(0, .03, 0), ring), b = new THREE.Mesh(new THREE.CylinderGeometry(2.16, 2.16, 11, 48, 1, true).translate(0, 5.5, 0), shaft); a.layers.set(1); a.renderOrder = b.renderOrder = 6; group.add(a, b);
  return { group, set(p, drop, eye) { a.visible = b.visible = !!p; if (!p) return; group.visible = true; near.value = Math.min(1, Math.max(0, (Math.hypot(eye.x - p.x, eye.z - p.z) - 7) / 16)); group.position.set(p.x, .0, p.z); c.value.set(drop ? '#5ff0b8' : '#f6b414'); } };
}
