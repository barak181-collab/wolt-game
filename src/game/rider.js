import * as THREE from 'three/webgpu';
import { abs, attribute, cos, float, length, max, mix, mx_noise_float, positionGeometry, positionLocal, sin, step, texture, uniform, uv, dot, vec2, vec3, vec4, normalGeometry, normalLocal } from 'three/tsl';
import { U, lit, smoothstep } from '../env.js';
import { plateTexture } from '../world/signs.js';
import { loadModel } from '../world/props.js';

export const BRAND = { name: 'ינשוף', tag: 'משלוחי לילה', color: '#f6b414', ink: '#14120d' };
export function drawOwl(g, x, y, s, ink, eye) {           // original mark: an owl made of two headlights
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = ink; g.beginPath(); g.moveTo(-50, -52); g.quadraticCurveTo(-30, -34, 0, -34); g.quadraticCurveTo(30, -34, 50, -52); g.bezierCurveTo(62, -10, 56, 52, 0, 58); g.bezierCurveTo(-56, 52, -62, -10, -50, -52); g.fill();
  for (const k of [-1, 1]) { g.fillStyle = eye; g.beginPath(); g.arc(k * 22, -6, 17, 0, 7); g.fill(); g.fillStyle = ink; g.beginPath(); g.arc(k * 19, -6, 7.5, 0, 7); g.fill(); } g.fillStyle = eye; g.beginPath(); g.moveTo(-6, 12); g.lineTo(6, 12); g.lineTo(0, 24); g.fill(); g.restore();
}
function logo() { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = BRAND.color; g.fillRect(0, 0, 512, 512); drawOwl(g, 256, 186, 2.2, BRAND.ink, '#fff3d0'); g.direction = 'rtl'; g.textAlign = 'center'; g.fillStyle = BRAND.ink; g.font = '900 116px Rubik'; g.fillText(BRAND.name, 256, 428); g.font = '500 38px Rubik'; g.fillText(BRAND.tag, 256, 482); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

// left leg: rest joints as modelled (hip, knee, ankle) and a two-bone solve that puts the foot on the road when the scooter stands
const J0 = [[.082, .865, -.17], [.172, .815, .255], [.125, .43, .175]].map(v => new THREE.Vector3(...v)), STAND = new THREE.Vector3(.315, .122, .03);
function leg(f, m1, m2, off) {
  const [h, k, a] = J0, l1 = h.distanceTo(k), l2 = k.distanceTo(a), e = f * f * (3 - 2 * f), t = a.clone().lerp(STAND, e); t.x += Math.sin(e * Math.PI) * .09;
  const d = t.clone().sub(h), D = Math.min(d.length(), l1 + l2 - .002); d.normalize(); const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), r = Math.sqrt(Math.max(0, l1 * l1 - x * x)), pole = new THREE.Vector3(.25, .35, 1); pole.addScaledVector(d, -pole.dot(d)).normalize();
  const rest = a.clone().sub(h).normalize(), p0 = k.clone().sub(h); p0.addScaledVector(rest, -p0.dot(rest)).normalize(); pole.lerp(p0, 1 - e); pole.addScaledVector(d, -pole.dot(d)).normalize();
  const nk = h.clone().addScaledVector(d, x).addScaledVector(pole, r), q = new THREE.Quaternion(), T = (m, o, to) => m.makeRotationFromQuaternion(q).setPosition(to.clone().sub(o.clone().applyQuaternion(q)));
  q.setFromUnitVectors(k.clone().sub(h).normalize(), nk.clone().sub(h).normalize()); T(m1, h, h); q.setFromUnitVectors(a.clone().sub(k).normalize(), t.clone().sub(nk).normalize()); T(m2, k, nk); off.copy(t).sub(a);
}

export async function buildRider() {
  const [[s], [bag], [r], ] = await Promise.all(['scooter', 'bag', 'rider'].map(loadModel)), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const p = positionGeometry, weave = sin(p.x.mul(900)).mul(sin(p.y.mul(900))).mul(.08).add(.94), cloth = mx_noise_float(p.mul(9)).mul(.16).add(.92), beads = smoothstep(.42, .6, mx_noise_float(p.mul(120)));
  const spin = uniform(0), brake = uniform(0), blink = uniform(0);
  const wheelPos = () => { const f = step(0, positionLocal.z), hub = vec3(0, .25, mix(float(-.62), float(.70), f)), q = positionLocal.sub(hub), on = step(length(q.yz), .262).mul(step(abs(q.x), .078)), c = cos(spin), k = sin(spin); return mix(positionLocal, vec3(q.x, q.y.mul(c).sub(q.z.mul(k)), q.y.mul(k).add(q.z.mul(c))).add(hub), on); };
  const plateC = texture(plateTexture(), vec2(p.x.negate().div(.17).add(.5), p.y.sub(.40).div(.11).add(.5).clamp(.02, .98).add(5).div(8))).rgb;
  // lamp internals: two rows of LEDs behind the red lens, a round projector and a daylight bar behind the clear one
  const row = v => smoothstep(.0075, .004, p.y.sub(v).abs()), led = max(row(.705), row(.755)).mul(smoothstep(.0085, .005, p.x.add(5).mod(.020).sub(.010).abs())).mul(smoothstep(.078, .070, p.x.abs()));
  const headC = s.head.boundingBox ?? (s.head.computeBoundingBox(), s.head.boundingBox), hy = (headC.min.y + headC.max.y) / 2, hh = headC.max.y - headC.min.y, q2 = vec2(p.x, p.y.sub(hy + hh * .06)), lens = max(smoothstep(.050, .036, length(q2)), smoothstep(.006, .003, p.y.sub(hy - hh * .30).abs()).mul(.55), smoothstep(.014, .006, length(q2).sub(.066).abs()).mul(.18));
  const M = {
    paint: lit({ color: '#0d3a3f', rough: float(.16).sub(beads.mul(.1)), metal: .1, spec: true, env: 1.6 }), black: lit({ color: vec3(.016, .016, .018).mul(cloth), rough: .5, spec: true, env: .8 }), seat: lit({ color: '#17110e', rough: .42, spec: true, env: .7 }),
    metal: lit({ color: '#85878a', rough: .28, metal: .85, spec: true, env: 1.3 }), tire: lit({ color: '#0c0c0d', rough: .62, spec: true, env: .5 }), plate: lit({ color: plateC, rough: .4, glow: plateC.mul(.12) }),
    head: lit({ color: '#dfe6ea', rough: .05, glow: vec3(1, .95, .84).mul(lens.mul(13).add(1.1)) }), tail: lit({ color: '#3a0404', rough: .1, glow: vec3(1, .015, .01).mul(led.mul(brake.mul(11).add(2.6)).add(brake.mul(1.2).add(.22))) }), blink: lit({ color: '#c26a10', rough: .15, glow: vec3(1, .32, .02).mul(blink.mul(6)) }), glassm: lit({ color: '#8d9499', rough: .03, metal: 1, env: 2 }),
    box: lit({ color: vec3(...new THREE.Color(BRAND.color).toArray()).mul(cloth), rough: .5, spec: true, env: .7 }), trim: lit({ color: '#15130f', rough: .5, spec: true }),
    denim: lit({ color: vec3(.040, .055, .090).mul(weave).mul(cloth), rough: .85, env: .4 }), jacket: lit({ color: vec3(.052, .056, .062).mul(cloth), rough: .74, env: .35 }), reflect: lit({ color: '#c9ced2', rough: .35, spec: true, env: 1.4, glow: vec3(.10, .105, .11) }),
    shoe: lit({ color: '#141416', rough: .6 }), sole: lit({ color: '#c9c5ba', rough: .7 }), glove: lit({ color: '#111214', rough: .55, spec: true }), helmet: lit({ color: mix(vec3(.72, .71, .68), vec3(...new THREE.Color(BRAND.color).toArray()), step(abs(p.x), .022)), rough: .14, spec: true, env: 1.5 }), visor: lit({ color: '#050607', rough: .04, spec: true, env: 2.4 }), skin: lit({ color: '#1a1b1d', rough: .8 }),
  };
  // the ridden scooter has its side stand up
  { const g = s.black, q = g.attributes.position, ix = [...g.index.array], keep = []; for (let i = 0; i < ix.length; i += 3) { const at = f => (f.call(q, ix[i]) + f.call(q, ix[i + 1]) + f.call(q, ix[i + 2])) / 3, x = at(q.getX), y = at(q.getY), z = at(q.getZ); if (!(x < -.10 && y < .235 && z > -.16 && z < -.02)) keep.push(ix[i], ix[i + 1], ix[i + 2]); } g.setIndex(keep); }
  const m1 = uniform(new THREE.Matrix4()), m2 = uniform(new THREE.Matrix4()), foot = uniform(new THREE.Vector3()), V = v => vec3(v.x, v.y, v.z), dirA = J0[1].clone().sub(J0[0]).normalize(), dirB = J0[2].clone().sub(J0[1]).normalize(), left = step(.0, p.x);
  const wHip = smoothstep(-.02, .13, dot(p.sub(V(J0[0])), V(dirA))).max(smoothstep(.80, .70, p.y)).mul(left), wKnee = smoothstep(-.05, .06, dot(p.sub(V(J0[1])), V(dirB.clone().add(dirA).normalize())));
  M.denim.positionNode = mix(p, mix(m1.mul(vec4(p, 1)).xyz, m2.mul(vec4(p, 1)).xyz, wKnee), wHip); M.shoe.positionNode = M.sole.positionNode = p.add(foot.mul(left));
  const setLeg = f => leg(f, m1.value, m2.value, foot.value); setLeg(0);
  M.metal.positionNode = wheelPos(); M.tire.positionNode = wheelPos();
  for (const part of [s, bag, r]) for (const [k, g] of Object.entries(part)) { const m = new THREE.Mesh(g, M[k]); m.frustumCulled = false; m.name = k; body.add(m); }
  const lm = lit({ color: texture(logo(), uv()).rgb, rough: .45, spec: true, env: .7, glow: texture(logo(), uv()).rgb.mul(.03) });
  for (const [w, x, y, z, ry] of [[.36, 0, 1.04, -.9995, Math.PI], [.32, .2395, 1.04, -.77, Math.PI / 2], [.32, -.2395, 1.04, -.77, -Math.PI / 2]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, w), lm); q.position.set(x, y, z); q.rotation.y = ry; body.add(q); }
  return { root, body, setLeg, spin, brake, blink, parked: { model: 'scooter' } };
}
