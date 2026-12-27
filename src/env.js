// Shared night lighting. Hundreds of street lamps and shop windows are baked into one top-down light map
// (tools/build_map.py); every material reads it through `irradiance`, so light count costs nothing at runtime.
import { get } from './binary.js';
import * as THREE from 'three/webgpu';
import {
  Fn, Loop, abs, attribute, cameraPosition, cameraViewMatrix, clamp, dot, exp, float, fract, max, mix, mx_noise_float, normalWorld, normalMap, positionWorld,
  pow, screenCoordinate, smoothstep as ss, texture, uniform, uniformArray, vec2, vec3, vec4, normalize, saturate, reflect,
} from 'three/tsl';

/** smoothstep that also accepts a falling ramp (edge0 > edge1), which GLSL and WGSL leave undefined */
export const smoothstep = (a, b, x) => typeof a === 'number' && typeof b === 'number' && a > b ? ss(b, a, x).oneMinus() : ss(a, b, x);

export const LAMP_Y = 7.6, NLAMPS = 10;
export const lum = c => dot(c, vec3(.3, .6, .1));
export const U = {
  origin: uniform(new THREE.Vector2()), size: uniform(new THREE.Vector2(1, 1)), scale: uniform(2.2),
  time: uniform(0), gain: uniform(2.1),
  lampPos: uniformArray(Array.from({ length: NLAMPS }, () => new THREE.Vector4(0, -99, 0, 0))),
  lampCol: uniformArray(Array.from({ length: NLAMPS }, () => new THREE.Vector4())),
  headPos: uniform(new THREE.Vector3()), headDir: uniform(new THREE.Vector3(0, 0, 1)), headOn: uniform(1),
  ambient: uniform(new THREE.Color(.026, .034, .062)),
};
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
export const lightTex = texture(blank);

/** rolls off light pools that stack several sources, the way an eye or a camera would, instead of clipping to white */
export const knee = (c, k) => c.div(lum(c).mul(k).add(1));
export const lightAt = (xz, lod = null) => {
  const uv = xz.sub(U.origin).div(U.size), s = (lod === null ? lightTex.sample(uv) : lightTex.sample(uv).level(lod)).rgb;
  return s.mul(s).mul(U.scale);
};
/** how much lamp light survives at height y: luminaires sit at LAMP_Y and point down */
export const heightProfile = y => mix(float(1), float(.05), smoothstep(LAMP_Y - 2.5, LAMP_Y + 6, y));

export const headlight = Fn(([p, n]) => {
  const d = p.sub(U.headPos), l = max(d.length(), .3), dir = d.div(l);
  const c = dot(dir, U.headDir), cone = smoothstep(.86, .985, c).mul(smoothstep(.10, -.02, dir.y.sub(U.headDir.y)));
  return vec3(1, .95, .84).mul(cone.mul(saturate(dot(n, dir.negate()).mul(.9).add(.1))).mul(U.headOn).mul(110).div(l.mul(l).add(9)));
});

/** diffuse irradiance / pi at a surface point */
export const irradiance = Fn(([p, n]) => {
  const q = p.xz.add(n.xz.mul(1.2)), e = 2.4;
  const L = lightAt(q);
  const gx = lum(lightAt(q.add(vec2(e, 0)), 2)).sub(lum(lightAt(q.sub(vec2(e, 0)), 2)));
  const gz = lum(lightAt(q.add(vec2(0, e)), 2)).sub(lum(lightAt(q.sub(vec2(0, e)), 2)));
  const up = lum(L).mul(clamp(float(LAMP_Y).sub(p.y).mul(.16), -.8, .9));
  const dir = normalize(vec3(gx.mul(1.4), up.add(.0001), gz.mul(1.4)));
  const wrap = saturate(dot(n, dir).mul(.62).add(.42));
  return knee(L.mul(heightProfile(p.y)).mul(wrap).mul(U.gain), .72).mul(1.28).add(headlight(p, n)).add(U.ambient.mul(n.y.mul(.35).add(.65)));
});

/** GGX highlights of the nearest street lamps (the light map only carries diffuse) */
export const lampSpecular = Fn(([p, n, rough]) => {
  const v = normalize(cameraPosition.sub(p)), a = max(rough.mul(rough), .002), a2 = a.mul(a), sum = vec3(0).toVar();
  Loop(NLAMPS, ({ i }) => {
    const lp = U.lampPos.element(i), d = lp.xyz.sub(p), l2 = dot(d, d), l = d.div(l2.sqrt()), h = normalize(l.add(v));
    const nh = saturate(dot(n, h)), nl = saturate(dot(n, l)), k = nh.mul(nh).mul(a2.sub(1)).add(1);
    const D = a2.div(k.mul(k).mul(3.1416)), F = pow(float(1).sub(saturate(dot(v, h))), 5).mul(.96).add(.04);
    sum.addAssign(U.lampCol.element(i).rgb.mul(D.mul(F).mul(nl).mul(.25)).div(l2.mul(.02).add(1)));
  });
  return sum.min(6);
});

/** Standard material plugged into the baked lighting. */
export function lit({ color, normal = null, rough = .8, metal = 0, glow = null, spec = false, shine = float(1), env = 1, ...rest }) {
  const m = new THREE.MeshStandardNodeMaterial(rest);
  const c = color.isNode ? color : vec3(...new THREE.Color(color).toArray());
  const r = rough.isNode ? rough : float(rough), mt = metal.isNode ? metal : float(metal);
  m.colorNode = c; m.roughnessNode = r; m.metalnessNode = mt; if (normal) m.normalNode = normal;
  let e = c.rgb.mul(irradiance(positionWorld, normalWorld)).mul(mt.oneMinus().mul(.92).add(.08));
  if (spec) e = e.add(lampSpecular(positionWorld, normalWorld, r).mul(mix(vec3(1), c.rgb.mul(20), mt)).mul(shine));
  if (glow) e = e.add(glow);
  m.emissiveNode = e; m.envMapIntensity = env;
  return m;
}

// ------------------------------------------------------------------ planar mirror of the wet ground (y = 0)
export class WetMirror {
  constructor(scale = .5) {
    this.scale = scale; this.enabled = true;
    this.rt = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
    this.tex = texture(this.rt.texture); this.cam = null; this._v = new THREE.Vector2();
  }
  render(renderer, scene, camera) { if (!this.enabled) return; const c = this.aim(renderer, camera); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); }
  /** sizes the picture and points the mirrored camera */
  aim(renderer, camera) {
    renderer.getDrawingBufferSize(this._v);
    const w = Math.max(4, this._v.x * this.scale | 0), h = Math.max(4, this._v.y * this.scale | 0);
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const c = this.cam ??= camera.clone(); c.layers.set(0);                         // layer 1 = ground + near-only clutter
    // exact reflection of the view, roll included; the right axis is negated to stay right-handed, which `screenUV.flipX()` undoes when sampling
    camera.updateMatrixWorld(); const m = camera.matrixWorld.elements, e = c.matrixWorld.elements; for (let i = 0; i < 16; i++) e[i] = m[i] * (i % 4 === 1 ? -1 : 1) * (i < 3 ? -1 : 1);
    c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.near = camera.near; c.far = 320; c.fov = camera.fov; c.aspect = camera.aspect;
    if (camera.view?.enabled) { const v = camera.view; c.setViewOffset(v.fullWidth, v.fullHeight, -v.offsetX, v.offsetY, v.width, v.height); } else c.clearViewOffset(); c.updateProjectionMatrix(); return c;
  }
}

// ------------------------------------------------------------------ PBR texture sets
let small = false; const waiting = [];
/** phones and small machines: every picture is loaded at half size, a quarter of the memory */
export const halveTextures = v => { small = v; };
/** a texture whose file is here but still packed; `sendPictures` opens it */
export async function packed(url, { srgb = false, flip = true, half = small, anisotropy = small ? 4 : 8 } = {}) {
  const t = new THREE.Texture(), blob = await (await get(url)).blob(); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  waiting.push({ t, blob, flip, half }); return t;
}
/** waits until the graphics card has worked through what it was given, so that the copies on the way there do not pile up */
export const settled = async renderer => { const queue = renderer.backend.device?.queue; if (queue) await Promise.race([queue.onSubmittedWorkDone(), new Promise(r => setTimeout(r, 3000))]); await new Promise(r => setTimeout(r)); };
/** Opens the pictures one at a time, hands each to the graphics card and drops it. Kept open together they fill the page's memory, and Chrome kills the page. */
export async function sendPictures(renderer, onStep) {
  for (let n = waiting.length, k = 1; waiting.length; k++) {
    const { t, blob, flip, half } = waiting.shift(), how = { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    let im = await createImageBitmap(blob, how); if (half) { const full = im; im = await createImageBitmap(full, { resizeWidth: full.width >> 1, resizeHeight: full.height >> 1, resizeQuality: 'high', premultiplyAlpha: 'none' }); full.close(); }
    t.image = im; t.needsUpdate = true; renderer.initTexture(t); t.source.data = { width: im.width, height: im.height }; im.close(); onStep?.(k / n);
    await settled(renderer);
  }
}
/** for things that never change: once drawn, the graphics card has them and the page's own copy goes */
export const rehearsal = { on: false };                   // compiling walks the scene as if drawing it, but sends nothing
export function forget(mesh) {
  mesh.onAfterRender = () => { if (rehearsal.on) return; mesh.onAfterRender = () => {}; const g = mesh.geometry; g.boundingSphere ?? g.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), g.index]) if (a) a.array = new a.array.constructor(0); };
  return mesh;
}
const load = async (url, srgb, flip = true, half = small) => { const t = await packed(url, { srgb, flip, half }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const loadTexture = load;
export async function loadSets(names) {
  const man = await get('textures/manifest.json').then(r => r.json()).catch(() => ({})), out = {};
  await Promise.all(names.map(async n => {
    if (man[n]) { const [d, r, a] = await Promise.all([load(`textures/${n}_diff.webp`, true), load(`textures/${n}_nor.webp`), load(`textures/${n}_arm.webp`)]); out[n] = { diff: d, nor: r, arm: a, size: man[n].size }; }
    else out[n] = synth(n);
  }));
  return out;
}
/** Offline stand-in when a scanned set is not installed: tileable noise with a matching normal map. */
function synth(name) {
  const P = { asphalt: [[58, 58, 60], 22, 16, 3], pavers: [[128, 122, 114], 14, 30, 2], plaster: [[214, 210, 200], 8, 14, 3], concrete: [[140, 138, 134], 14, 22, 3], grass: [[54, 70, 34], 40, 60, 2], bark: [[106, 96, 84], 30, 40, 2], shutter: [[150, 150, 150], 4, 10, 2] }[name];
  const N = 256, H = new Float32Array(N * N); let s = 1; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (const f of [8, 32, 128]) { const g = Float32Array.from({ length: f * f }, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * f, v = y / N * f, i = u | 0, j = v | 0, a = u - i, b = v - j, q = (p, r) => g[(r % f) * f + p % f]; H[y * N + x] += ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b) * (f === 128 ? .5 : .25); } }
  if (name === 'pavers') for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = y >> 5, X = (x + (r & 1) * 32) & 63; if ((y & 31) < 2 || X < 2) H[y * N + x] -= .5; }
  const d = new Uint8Array(N * N * 4), n = new Uint8Array(N * N * 4), a = new Uint8Array(N * N * 4), at = (x, y) => H[((y + N) % N) * N + (x + N) % N];
  for (let i = 0; i < N * N; i++) { const x = i % N, y = i / N | 0, k = (H[i] - .5) * 2; for (let c = 0; c < 3; c++) d[i * 4 + c] = P[0][c] + k * P[1]; n[i * 4] = 128 + (at(x - 1, y) - at(x + 1, y)) * P[2] * 3; n[i * 4 + 1] = 128 + (at(x, y - 1) - at(x, y + 1)) * P[2] * 3; n[i * 4 + 2] = 230; a[i * 4] = 255; a[i * 4 + 1] = 200 + k * 30; d[i * 4 + 3] = n[i * 4 + 3] = a[i * 4 + 3] = 255; }
  const t = (b, srgb) => { const q = new THREE.DataTexture(b, N, N); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.magFilter = THREE.LinearFilter; q.minFilter = THREE.LinearMipmapLinearFilter; q.generateMipmaps = true; q.anisotropy = 8; if (srgb) q.colorSpace = THREE.SRGBColorSpace; q.needsUpdate = true; return q; };
  return { diff: t(d, true), nor: t(n), arm: t(a), size: P[3] };
}
/** world-space normal from a tangent-space map, for surfaces whose tangent frame is known analytically */
export const bump = (nTex, T_, B_, N_, k = 1) => { const t = nTex.xyz.mul(2).sub(1); return normalize(T_.mul(t.x.mul(k)).add(B_.mul(t.y.mul(k))).add(N_.mul(t.z))); };

export const toView = n => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);

/** x,z,seed style deterministic RNG */
export const rng = seed => { let a = (seed * 2654435761 + 1013904223) | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
