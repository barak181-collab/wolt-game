// The people of the city: anatomical bodies (public/people, built by tools/build_people.py) skinned on the GPU.
// The pose of everybody in view is worked out here, 22 bones each, and handed to the vertex shader in one float texture.
import { get, loadBinary } from '../binary.js';
import * as THREE from 'three/webgpu';
import { pictures } from '../env.js';
import { Discard, Fn, positionGeometry, abs, attribute, cameraPosition, dot, float, floor, fract, int, ivec2, max, mix, mx_noise_float, normalLocal, normalMap, normalWorld, normalize, positionWorld, pow, saturate, select, step, texture, textureLoad, varying, vec2, vec3, vec4 } from 'three/tsl';
import { lit, irradiance } from '../env.js';

export const CAST = ['noam', 'maya', 'avi', 'tigist', 'dawit', 'rina', 'yosef', 'lin', 'noga', 'eli'];
const SIDES = ['L', 'R'], NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', ...SIDES.flatMap(s => ['clav', 'uarm', 'farm', 'hand', 'thigh', 'shin', 'foot', 'toe'].map(b => `${b}.${s}`)), 'prop'], N = NAMES.length, B = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const PARENT = NAMES.map(n => { const [b, s] = n.split('.'); return b === 'pelvis' ? -1 : b === 'prop' ? B['hand.R'] : B[{ spine: 'pelvis', chest: 'spine', neck: 'chest', head: 'neck', clav: 'chest', thigh: 'pelvis' }[b] ?? `${{ uarm: 'clav', farm: 'uarm', hand: 'farm', shin: 'thigh', foot: 'shin', toe: 'foot' }[b]}.${s}`]; });
export const FACES = CAST.length, ROWS = 72, WIDE = N * 3, POSE = new Float32Array(WIDE * ROWS * 4);

// ------------------------------------------------------------------ gait: the planted foot stays where it landed, rolls from heel to toe, and the leg is solved from it
const smooth = (...k) => x => { let a = 0; while (a < k.length - 2 && k[a + 1][0] <= x) a++; const n = k.length - 1, at = j => j < 0 ? [k[n + j][0] - 1, k[n + j][1]] : j > n ? [k[j - n][0] + 1, k[j - n][1]] : k[j], p0 = at(a - 1), p1 = k[a], p2 = k[a + 1], p3 = at(a + 2), h = p2[0] - p1[0], u = (x - p1[0]) / h, m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * h, m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * h; return (2 * u ** 3 - 3 * u * u + 1) * p1[1] + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * p2[1] + (u ** 3 - u * u) * m2; };
const LIFT = .62, PITCH = smooth([0, -.36], [.05, -.17], [.10, 0], [.20, 0], [.32, .01], [.42, .15], [.52, .46], [.62, .98], [.72, .92], [.82, .30], [.92, -.24], [1, -.36]);   // foot pitch, toes down positive
/** ankle of one foot at phase f, relative to the point below the hips: [z, y above its height when standing, pitch] */
function ankle(rig, f, out) {
  if (f <= LIFT) { const p = PITCH(f), y = -rig.sole, z = p > 0 ? rig.ball : -.045, c = Math.cos(p), s = Math.sin(p); out[0] = rig.stride * (LIFT * .5 - f) - .035 + z - (y * s + z * c); out[1] = y - (y * c - z * s); out[2] = p; return out; }
  const e = 1e-3, w = 1 - LIFT, u = (f - LIFT) / w, a = ankle(rig, LIFT, A0), b = ankle(rig, 0, B0), a1 = ankle(rig, LIFT - e, A1), b1 = ankle(rig, e, B1), h1 = u ** 3 - 2 * u * u + u, h3 = u ** 3 - u * u, h2 = 3 * u * u - 2 * u ** 3; for (let k = 0; k < 2; k++) out[k] = a[k] * (1 - h2) + b[k] * h2 + (h1 * (a[k] - a1[k]) + h3 * (b1[k] - b[k])) / e * w; out[1] += .052 * Math.sin(Math.PI * Math.pow(u, .62)) ** 2; out[2] = PITCH(f); return out;
}
const MAT = new THREE.Matrix4(), A0 = [0, 0, 0], B0 = [0, 0, 0], A1 = [0, 0, 0], B1 = [0, 0, 0], AT = [[0, 0, 0], [0, 0, 0]];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q0 = new THREE.Quaternion();
const R = Array.from({ length: N }, () => new THREE.Quaternion()), G = Array.from({ length: N }, () => new THREE.Quaternion()), T = Array.from({ length: N }, () => new THREE.Vector3()), FEET = [new THREE.Vector3(), new THREE.Vector3()];
const euler = (q, x, y = 0, z = 0) => { q.setFromAxisAngle(Y, y); if (z) q.multiply(q0.setFromAxisAngle(Z, z)); if (x) q.multiply(q0.setFromAxisAngle(X, x)); return q; }, ease = t => t * t * (3 - 2 * t), clamp01 = x => Math.max(0, Math.min(1, x));

/** Writes the 22 bone matrices of one person. p: { x, y, z, h, size, stride (0..1 phase), gait (0 standing … 1 walking), t (seconds), seed, phone, glance (head yaw), alarm (0..1) } */
export function pose(rig, row, p) {
  const { J, foot } = rig, a = p.gait, t = p.t, sd = p.seed, tau = Math.PI * 2, st = p.stride, leftUp = (sd * 7 | 0) & 1 ? 1 : -1, phone = p.phone ?? 0, al = p.alarm ?? 0;
  // ---- trunk: hips and shoulders turn against each other, the head stays level
  const sw = Math.cos(st * tau), bob = Math.sin(st * tau), sway = Math.sin(t * .37 + sd * 9), breath = Math.sin(t * 1.7 + sd * 5), i = 1 - a, w = sway > 0 ? ease(Math.min(1, sway * 3)) : -ease(Math.min(1, -sway * 3)), lean = w * i;
  euler(R[B.pelvis], .015 * a, sw * -.075 * a, bob * .055 * a + lean * .055); euler(R[B.spine], .02 * a + .01 * i - al * .08, sw * .07 * a, -bob * .05 * a - lean * .04); euler(R[B.chest], .02 * a + breath * .008 + phone * .05 - al * .10, sw * .10 * a, -bob * .035 * a - lean * .045);
  const look = (p.glance ?? 0) * (1 - phone * .8) + i * (1 - phone) * .22 * Math.sin(t * .23 + sd * 3) * Math.sin(t * .61 + sd); euler(R[B.neck], -.02 * a + phone * .22 - al * .05, look * .45 - sw * .05 * a, bob * .012 * a + lean * .015); euler(R[B.head], -.02 * a + phone * .26 + i * .02 * Math.sin(t * .5 + sd * 2), look * .55 - sw * .045 * a, bob * .01 * a);
  // ---- arms
  for (let k = 0; k < 2; k++) { const s = SIDES[k], o = k ? -1 : 1, c = Math.cos((st + (k ? .5 : 0)) * tau), hold = k && phone ? phone : 0, f = 1 - hold, lift = al * f;
    euler(R[B[`clav.${s}`]], 0, 0, o * (.01 * breath + lift * .12)); euler(R[B[`uarm.${s}`]], (c * .36 * a + .05 * a + i * .03) * f - hold * .16 - lift * .55, -o * hold * .30, o * (.02 + (1 - a) * .015 + hold * .06 + lift * .35)); euler(R[B[`farm.${s}`]], (-(.16 + .24 * Math.max(0, -c)) * a - i * .08) * f - hold * 1.98 - lift * 1.25, -o * hold * .42); euler(R[B[`hand.${s}`]], c * .06 * a * f - hold * .12, hold ? -1.05 * hold : 0, o * (-.03 + lift * .1)); }
  R[B.prop].identity();
  // ---- pelvis first, as high as the longer reach allows, then the legs from the ankles
  const bone = b => { const q = PARENT[b]; G[b].copy(G[q]).multiply(R[b]); T[b].copy(J[b]).sub(J[q]).applyQuaternion(G[q]).add(T[q]); }, splay = .13 + .08 * Math.sin(sd * 21), stagger = .05 * Math.sin(sd * 33), leg = rig.l1 + rig.l2;
  G[B.pelvis].copy(R[B.pelvis]); T[B.pelvis].copy(J[B.pelvis]); T[B.pelvis].x += lean * .035 * i - bob * .018 * a; T[B.pelvis].y -= .010 * i + a * (.034 + .010 * Math.cos(2 * tau * st));
  for (let k = 0; k < 2; k++) { const s = SIDES[k], o = k ? -1 : 1, th = B[`thigh.${s}`], ft = th + 2, g = ankle(rig, (st + (k ? .5 : 0)) % 1, AT[k]); const A = FEET[k].copy(J[ft]); A.x = A.x * (1 - .12 * a) + o * .02 * i; A.y += g[1] * a; A.z += o * stagger * i + g[0] * a; v0.copy(J[th]).sub(J[B.pelvis]).applyQuaternion(G[B.pelvis]).add(T[B.pelvis]); const room = A.y + Math.sqrt(Math.max(0, (leg * .9985) ** 2 - (A.x - v0.x) ** 2 - (A.z - v0.z) ** 2)) - v0.y; if (room < 0) T[B.pelvis].y += room; }
  for (let k = 0; k < 2; k++) { const s = SIDES[k], o = k ? -1 : 1, th = B[`thigh.${s}`], sh = th + 1, ft = th + 2, to = th + 3, A = FEET[k], p = AT[k][2] * a, out = splay * (1 - .6 * a);
    const H = T[th].copy(J[th]).sub(J[B.pelvis]).applyQuaternion(G[B.pelvis]).add(T[B.pelvis]), D = v2.copy(A).sub(H), l1 = rig.l1, l2 = rig.l2, d = Math.min(D.length(), leg * .9995), c = (d * d + l1 * l1 - l2 * l2) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - c * c)); D.normalize(); const knee = v3.set(o * out, 0, 1).addScaledVector(D, -(o * out * D.x + D.z)).normalize().multiplyScalar(hh).addScaledVector(D, c);
    G[th].setFromUnitVectors(rig.d1[k], v1.copy(knee).normalize()); T[sh].copy(H).add(knee); G[sh].setFromUnitVectors(rig.d2[k], v1.copy(A).sub(T[sh]).normalize()); T[ft].copy(A); euler(G[ft], p, o * out); const f = (st + (k ? .5 : 0)) % 1; euler(G[to], p > 0 ? p * (f < LIFT ? 0 : clamp01((f - LIFT - .03) / .20)) : p, o * out); T[to].copy(J[to]).sub(J[ft]).applyQuaternion(G[ft]).add(A); }
  for (let b = 1; b < N; b++) if (b < 9 || (b > 12 && b < 17) || b === B.prop) bone(b);
  // ---- into the texture, in world space, soles on the ground
  const c = Math.cos(p.h) * p.size, s = Math.sin(p.h) * p.size, D = POSE; for (let b = 0; b < N; b++) { const q = G[b], j = J[b], k = b === B.prop ? (phone > .5 ? 1 : 0) : 1, o = (row * WIDE + b * 3) * 4, { x, y, z, w: qw } = q;
    const m00 = (1 - 2 * (y * y + z * z)) * k, m01 = 2 * (x * y - z * qw) * k, m02 = 2 * (x * z + y * qw) * k, m10 = 2 * (x * y + z * qw) * k, m11 = (1 - 2 * (x * x + z * z)) * k, m12 = 2 * (y * z - x * qw) * k, m20 = 2 * (x * z - y * qw) * k, m21 = 2 * (y * z + x * qw) * k, m22 = (1 - 2 * (x * x + y * y)) * k;
    const tx = T[b].x - (m00 * j.x + m01 * j.y + m02 * j.z), ty = T[b].y - (m10 * j.x + m11 * j.y + m12 * j.z), tz = T[b].z - (m20 * j.x + m21 * j.y + m22 * j.z);
    D[o] = c * m00 + s * m20; D[o + 1] = c * m01 + s * m21; D[o + 2] = c * m02 + s * m22; D[o + 3] = c * tx + s * tz + p.x; D[o + 4] = m10 * p.size; D[o + 5] = m11 * p.size; D[o + 6] = m12 * p.size; D[o + 7] = ty * p.size + p.y; D[o + 8] = c * m20 - s * m00; D[o + 9] = c * m21 - s * m01; D[o + 10] = c * m22 - s * m02; D[o + 11] = c * tz - s * tx + p.z; }
}

/** joint positions plus the few numbers the walk needs */
export function makeRig(joints) {
  const J = NAMES.map(n => new THREE.Vector3(...joints[n])), foot = SIDES.map(s => { const f = B[`foot.${s}`], t = B[`toe.${s}`]; return [[f, 0, -J[f].y, -.045], [t, 0, -J[t].y, 0], [t, 0, -J[t].y + .006, .06]]; }), len = (a, b) => J[a].distanceTo(J[b]), l1 = len(B['thigh.L'], B['shin.L']), l2 = len(B['shin.L'], B['foot.L']);
  return { J, foot, l1, l2, d1: SIDES.map(s => J[B[`shin.${s}`]].clone().sub(J[B[`thigh.${s}`]]).normalize()), d2: SIDES.map(s => J[B[`foot.${s}`]].clone().sub(J[B[`shin.${s}`]]).normalize()), sole: J[B['foot.L']].y, ball: J[B['toe.L']].z - J[B['foot.L']].z, stride: (l1 + l2) * 1.52 };
}

// ------------------------------------------------------------------ look
const lin = c => vec3(...new THREE.Color(c).toArray()), pick = (list, r) => list.reduceRight((a, c, i) => a === null ? lin(c) : select(r.lessThan((i + 1) / list.length), lin(c), a), null);
const TOPS = ['#e8e6e0', '#15171a', '#24364f', '#7c2b2b', '#5d6b52', '#8f9499', '#c08a3e', '#2f5d66'], WASH = ['#ffffff', '#c9c9d2', '#8f929c', '#f4e6cf', '#a9b6c6'];
function material(atlas, bumps, bones, lod, msaa) {
  const id = attribute('mot', 'vec4'), M = varying(id), info = varying(attribute('info', 'vec3')), uv = varying(attribute('uv', 'vec2')), part = info.x, is = k => step(abs(part.sub(k)), .5), skin = is(0), tint = is(1), hair = is(3), eye = is(4), shoe = is(5), screen = is(6), dark = is(7), seed = k => fract(M.y.mul(k).add(k * .37));
  const a = atlas ? texture(atlas, uv) : vec4(1), nv = saturate(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))), ao = info.y, fold = mix(vec3(ao), pow(vec3(max(ao, .02)), vec3(.62, .92, 1.05)), skin);
  let c = mix(a.rgb, a.rgb.mul(pick(TOPS, seed(7.31))), tint); c = mix(c, a.rgb.mul(pick(WASH, seed(3.17))), is(2)); c = mix(c, vec3(.012), dark); c = mix(c, vec3(.02), screen);
  if (lod === 0) { const pore = mx_noise_float(attribute('position', 'vec3').toVarying().mul(420)).mul(.5).add(mx_noise_float(attribute('position', 'vec3').toVarying().mul(90)).mul(.5)); c = c.mul(pore.mul(skin).mul(.05).add(1)); }
  const m = lit({ color: c.mul(fold.mul(1.18).min(1)), rough: float(.86).sub(skin.mul(.24)).sub(hair.mul(.22)).sub(eye.mul(.80)).sub(shoe.mul(.38)).sub(screen.add(dark).mul(.6)), spec: lod < 2, shine: float(.55).sub(hair.mul(.33)).add(eye.mul(.45)).add(shoe.mul(.2)).mul(ao), env: .45, side: THREE.DoubleSide, alphaTest: msaa ? 0 : [.38, .32, .22][lod],
    normal: lod === 0 ? normalMap(texture(bumps, uv), vec2(.8, -.8)) : null,
    // cloth fuzz and the soft red glow of skin seen edge-on; the phone lights the face of whoever reads it
    glow: (lod < 2 ? c.mul(irradiance(positionWorld, normalWorld)).mul(pow(nv.oneMinus(), 3).min(.4)).mul(skin.mul(vec3(.70, .30, .20)).add(tint.add(is(2)).mul(.55))).mul(ao) : vec3(0)).add(vec3(.55, .72, 1).mul(screen).mul(1.5)).add(c.mul(vec3(.5, .68, 1)).mul(M.z).mul(info.z).mul(skin.mul(.35).add(.2))) });
  m.opacityNode = msaa ? Fn(() => { const o = mix(float(1), a.a.mul([1.25, 1.5, 1.8][lod]).sub(.12), hair); Discard(o.lessThan(.06)); return o.min(1); })() : mix(float(1), a.a, hair); m.alphaToCoverage = true; m.aoNode = ao;
  m.positionNode = Fn(() => { const row = int(id.x.add(.5)), bi = floor(attribute('bi', 'vec4').mul(255).add(.5)), bw = attribute('bw', 'vec4'), r = [0, 1, 2].map(k => { let s = null; for (const q of lod < 2 ? 'xyzw' : 'xy') { const v = textureLoad(bones, ivec2(int(bi[q]).mul(3).add(k), row)).mul(lod < 2 ? bw[q] : bw[q].div(bw.x.add(bw.y))); s = s ? s.add(v) : v; } return s.toVar(); }), p = vec4(lod === 0 ? attribute('position', 'vec3').add(attribute('lid', 'vec4').xyz.mul(id.w.mul(.03))) : attribute('position', 'vec3'), 1), n = vec4(attribute('normal', 'vec3'), 0);
    normalLocal.assign(normalize(vec3(dot(r[0], n), dot(r[1], n), dot(r[2], n)))); return vec3(dot(r[0], p), dot(r[1], p), dot(r[2], p)); })();
  return m;
}

async function image(url, srgb, half) {
  const b = await get(url).then(r => r.blob()), full = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), im = half ? await createImageBitmap(full, { resizeWidth: full.width / 2, resizeHeight: full.height / 2, premultiplyAlpha: 'none', resizeQuality: 'high' }) : full;
  const t = new THREE.Texture(im); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; pictures.push(t); return t;
}

/** both lids shut for a tenth of a second every few seconds */
const blink = (t, s) => { const u = (t * (.21 + s * .08) + s * 17) % 1 / (.21 + s * .08); return u < .22 ? Math.sin(u / .22 * Math.PI) : 0; };

export class Folk {
  static async load({ half = false, msaa = true, cap = [10, 24, 46] } = {}) {
    const f = new Folk(); f.group = new THREE.Group(); f.bones = new THREE.DataTexture(POSE, WIDE, ROWS, THREE.RGBAFormat, THREE.FloatType); f.bones.needsUpdate = true; f.n = 0;
    // the dark patch each shoe presses onto the pavement, and a wide faint one under the body
    const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), q = positionGeometry, r2 = q.x.mul(q.x).add(q.z.mul(q.z)).mul(4); sm.colorNode = vec3(0); sm.opacityNode = pow(saturate(float(1).sub(r2)), 1.6).mul(varying(attribute('dark', 'float'))); f.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), sm, ROWS * 3); f.dark = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * 3), 1).setUsage(THREE.DynamicDrawUsage); f.shade.geometry.setAttribute('dark', f.dark); f.shade.instanceMatrix.setUsage(THREE.DynamicDrawUsage); f.shade.frustumCulled = false; f.shade.renderOrder = 2; f.shade.layers.set(1); f.group.add(f.shade); f.shades = 0;
    f.cast = await Promise.all(CAST.map(async name => {
      const [b, atlas, bumps] = await Promise.all([loadBinary(`people/${name}`), image(`people/${name}.webp`, true, half), image(`people/${name}_n.webp`, false, half)]), hl = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))), rig = makeRig(head.joints);
      const lods = head.lods.map((l, k) => { let o = 4 + hl + l.at; const take = (A, n) => { const r = new A(b, o, n); o += Math.ceil(r.byteLength / 4) * 4; return r; }, v = l.v, qp = take(Int16Array, v * 4), qn = take(Int8Array, v * 4), qu = take(Uint16Array, v * 2), bi = take(Uint8Array, v * 4), bw = take(Uint8Array, v * 4), kind = take(Uint8Array, v * 4), ix = take(Uint16Array, l.i), lid = k ? null : take(Int8Array, v * 4);
        const g = new THREE.InstancedBufferGeometry(), pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), info = new Float32Array(v * 3);   // WebGPU allows eight vertex buffers, and all eight are used
        for (let i = 0; i < v; i++) { for (let q = 0; q < 3; q++) { pos[i * 3 + q] = qp[i * 4 + q] / 32767 * head.scale; nor[i * 3 + q] = qn[i * 4 + q] / 127; } info[i * 3] = kind[i * 4]; info[i * 3 + 1] = qn[i * 4 + 3] / 127; info[i * 3 + 2] = clamp01((pos[i * 3 + 1] - rig.J[B.chest].y) / .3) * clamp01(nor[i * 3 + 2] * .8 + .1); }
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(qu, 2, true)); g.setAttribute('info', new THREE.BufferAttribute(info, 3)); g.setAttribute('bi', new THREE.BufferAttribute(bi, 4, true)); g.setAttribute('bw', new THREE.BufferAttribute(bw, 4, true)); if (lid) g.setAttribute('lid', new THREE.BufferAttribute(lid, 4, true)); g.setIndex(new THREE.BufferAttribute(ix, 1));
        const mot = new THREE.InstancedBufferAttribute(new Float32Array(cap[k] * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('mot', mot); g.instanceCount = 0; const m = new THREE.Mesh(g, material(atlas, bumps, f.bones, k, msaa)); m.frustumCulled = false; m.visible = false; f.group.add(m); return { m, g, mot, n: 0, cap: cap[k] }; });
      return { rig, lods };
    })); return f;
  }
  begin() { this.n = this.shades = 0; for (const c of this.cast) for (const l of c.lods) l.n = 0; }
  put(d, who, p) { const c = this.cast[who], l = c.lods[d < 8 ? 0 : d < 26 ? 1 : 2]; if (l.n >= l.cap || this.n >= ROWS) return; pose(c.rig, this.n, p); if (d < 34) { const co = Math.cos(p.h) * p.size, si = Math.sin(p.h) * p.size, blot = (x, z, w, l, k) => { MAT.makeRotationY(p.h).scale(v0.set(w, 1, l)).setPosition(p.x + co * x + si * z, p.y + .014, p.z + co * z - si * x); this.shade.setMatrixAt(this.shades, MAT); this.dark.array[this.shades++] = k; }; blot(T[0].x, T[0].z, .95, 1.05, .42); for (const s of SIDES) { const t = B[`foot.${s}`], up = clamp01((T[t].y - c.rig.sole) / .16); blot(T[t].x, T[t].z + .055, .17 + up * .1, .40 + up * .1, .85 * (1 - up)); } } l.mot.array.set([this.n, p.seed, p.phone ?? 0, blink(p.t, p.seed)], l.n * 4); l.n++; this.n++; }
  /** the first frame draws one collapsed copy of every body, so that no shader is compiled in the middle of a ride */
  end() { if (!this.warm) { this.warm = true; for (const c of this.cast) for (const l of c.lods) if (!l.n) { l.mot.array[0] = ROWS - 1; l.n = 1; } } for (const c of this.cast) for (const l of c.lods) { l.g.instanceCount = l.n; l.m.visible = l.n > 0; if (l.n) l.mot.needsUpdate = true; } if (this.n) this.bones.needsUpdate = true; this.shade.count = this.shades; this.shade.visible = this.shades > 0; this.shade.instanceMatrix.needsUpdate = this.dark.needsUpdate = true; }
}
