import * as THREE from 'three/webgpu';
import {
  Fn, Loop, attribute, cameraPosition, cameraViewMatrix, clamp, dot, float, floor, fract, max, mix, mx_noise_float, normalize, positionWorld, pow, saturate,
  screenCoordinate, screenUV, sin, step, texture, vec2, vec3, vec4, varying,
} from 'three/tsl';
import { U, bump, irradiance, lampSpecular, lit, lum, smoothstep } from '../env.js';

const ign = Fn(([p]) => fract(float(52.9829189).mul(fract(dot(p, vec2(.06711056, .00583715))))));

/** blurred planar reflection: rough water smears vertically, like real wet tarmac */
const reflection = (mirror, n, rough, p) => Fn(() => {
  const uv = screenUV.flipX().toVar(), dist = max(cameraPosition.sub(p).length(), 1), j = ign(screenCoordinate.xy);
  uv.y.addAssign(mx_noise_float(p.mul(vec3(2.6, 0, 2.6))).mul(.012).mul(rough.mul(5).min(1).add(.25))); uv.x.addAssign(mx_noise_float(p.mul(vec3(3.7, 1, 3.1))).mul(.005)); const nv = cameraViewMatrix.mul(vec4(n.x, 0, n.z, 0)).xy;
  uv.addAssign(vec2(nv.x.mul(-.10), nv.y.mul(.16)).mul(clamp(float(6).div(dist), .12, 1)));
  const spread = rough.mul(.34).add(.004), sum = vec3(0).toVar(), N = 11;
  Loop(N, ({ i }) => {
    const t = float(i).add(j).div(N).sub(.5), w = float(1).sub(t.abs().mul(1.2));
    sum.addAssign(mirror.tex.sample(uv.add(vec2(t.mul(spread).mul(.10), t.mul(spread)))).level(rough.mul(6).add(.6)).rgb.min(vec3(14)).mul(w));
  });
  return sum.div(N * .70);
})();

function wetMaterial(mirror, { albedo, nrm, rough, wet, puddle, reflGain = 1.3 }) {
  const P = positionWorld, up = vec3(0, 1, 0), v = normalize(cameraPosition.sub(P));
  const ripple = mx_noise_float(vec3(P.xz.mul(9), U.time.mul(.6))).mul(.006);
  const n = normalize(mix(nrm, up.add(vec3(ripple, 0, ripple)), puddle.mul(.97)));
  const r = mix(mix(rough, float(.30), wet), float(.055), puddle);
  const dark = mix(float(1), float(.34), wet.mul(.8).add(puddle.mul(.2)));
  const c = albedo.mul(dark);
  const f = pow(float(1).sub(saturate(dot(up, v))), 4).mul(.95).add(.045);
  const refl = reflection(mirror, n, r, P).mul(f).mul(mix(wet.mul(.9), float(1), puddle)).mul(reflGain);
  const m = new THREE.MeshBasicNodeMaterial(); m.fog = true;
  m.colorNode = c.mul(irradiance(P, n)).add(refl).add(lampSpecular(P, normalize(mix(up, n, .45)), max(r, .2)).mul(wet.mul(.30)));
  return m;
}

/** the point where a kerb that starts at i stops being one straight run of one colour; the stones are drawn by the shader */
export function straight(r, i) {
  const n = r.k.length, X = k => r.p[(k % n) * 2], Z = k => r.p[(k % n) * 2 + 1], long = k => Math.hypot(X(k + 1) - X(k), Z(k + 1) - Z(k)); let j = i + 1; if (long(i) > 300 || long(i) < 1) return j;
  for (; j < n && j - i < 24 && r.k[j] === r.k[i]; j++) {
    const l = long(j); if (l > 300 || l < 1) break; const dx = X(j + 1) - X(i), dz = Z(j + 1) - Z(i), D = Math.hypot(dx, dz), a = i * 2, b = ((j + 1) % n) * 2; if (D > 2400 || D < 1 || r.n[a] * r.n[b] + r.n[a + 1] * r.n[b + 1] < .9995) break;
    let off = 0; for (let k = i + 1; k <= j; k++) off = Math.max(off, Math.abs((X(k) - X(i)) * dz - (Z(k) - Z(i)) * dx) / D); if (off > 1.5) break;   // centimetres
  }
  return j;
}

export function buildGround(map, sets, mirror) {
  const group = new THREE.Group(); group.name = 'ground';
  const P = positionWorld, X = vec3(1, 0, 0), Z = vec3(0, 0, 1), Y = vec3(0, 1, 0);
  const set = (s, uv, k = 1) => ({ c: texture(s.diff, uv).rgb, n: bump(texture(s.nor, uv), X, Z.negate(), Y, k), a: texture(s.arm, uv) });
  const big = mx_noise_float(vec3(P.xz.mul(.11), 3)), mid = mx_noise_float(vec3(P.xz.mul(.55), 7)), low = mx_noise_float(vec3(P.xz.mul(.031), 1));
  const mats = {};
  {
    const a = set(sets.asphalt, P.xz.div(sets.asphalt.size), 1.1), b = set(sets.asphalt, vec2(P.x.mul(.36).add(P.z.mul(.21)), P.z.mul(.36).sub(P.x.mul(.21))).div(sets.asphalt.size), 1);
    const k = smoothstep(-.25, .25, mid), patch = smoothstep(.30, .33, mx_noise_float(vec3(floor(P.xz.div(vec2(3.1, 7.3))).mul(3.7), 5)));
    const alb = mix(a.c, b.c, k).mul(.34).mul(big.mul(.22).add(.95)).mul(mix(float(1), float(.72), patch));
    const h = lum(a.c).sub(.27).mul(.8), puddle = smoothstep(.25, .40, big.mul(.75).add(low.mul(.35)).add(mid.mul(.16)).sub(h.mul(.5)));
    const wet = smoothstep(-.75, .1, low.add(mid.mul(.4)));
    const params = { nrm: normalize(mix(a.n, b.n, k)), rough: mix(a.a.y, b.a.y, k), wet: wet.mul(.45).add(.55), puddle, reflGain: 2.3 };
    mats.road = wetMaterial(mirror, { albedo: alb, ...params });
    const wear = smoothstep(-.75, .05, mx_noise_float(vec3(P.xz.mul(38), 2)).mul(.7).add(mx_noise_float(vec3(P.xz.mul(9), 4)).mul(.35)).add(mx_noise_float(vec3(P.xz.mul(1.1), 9)).mul(.45)));
    mats.paint = wetMaterial(mirror, { albedo: mix(alb.mul(1.3), vec3(.62, .61, .57), wear.mul(.88)), ...params, puddle: puddle.mul(.7) });
    mats.paint.polygonOffset = true; mats.paint.polygonOffsetFactor = -2; mats.paint.polygonOffsetUnits = -4;
  }
  {
    const a = set(sets.pavers, P.xz.div(sets.pavers.size), 1), puddle = smoothstep(.36, .5, big.add(mid.mul(.3)));
    const params = { nrm: a.n, rough: a.a.y, wet: smoothstep(-.6, .3, low.add(mid.mul(.5))).mul(.6).add(.3), puddle: puddle.mul(.85) };
    mats.walk = wetMaterial(mirror, { albedo: a.c.mul(big.mul(.25).add(.95)), ...params });
    mats.cycle = wetMaterial(mirror, { albedo: texture(sets.asphalt.diff, P.xz.div(2)).rgb.mul(vec3(1.35, .82, .70)), ...params });
  }
  {
    const a = set(sets.concrete, P.xz.div(sets.concrete.size), 1);
    // front yards: old exposed-aggregate slabs with grown joints, damp like everything else tonight
    const cell = P.xz.div(vec2(.8, .4)), off = floor(cell.y).mod(2).mul(.5), g2 = vec2(fract(cell.x.add(off)), fract(cell.y)), edge = max(g2.x.sub(.5).abs().sub(.485).mul(.8), g2.y.sub(.5).abs().sub(.47).mul(.4)), joint = smoothstep(-.004, .003, edge), tone = fract(sin(dot(vec2(floor(cell.x.add(off)), floor(cell.y)), vec2(12.99, 78.23))).mul(4375.5));
    mats.yard = wetMaterial(mirror, { albedo: mix(a.c.mul(tone.mul(.35).add(1.0)).mul(mid.mul(.3).add(.95)), vec3(.05, .055, .035), joint.mul(.8)), nrm: a.n, rough: float(.55), wet: float(.55), puddle: smoothstep(.34, .5, big.mul(.75).add(mid.mul(.3))).mul(.7), reflGain: 1.5 });
    const g = set(sets.grass, P.xz.div(sets.grass.size), 1.4);
    mats.grass = lit({ color: g.c.mul(mid.mul(.35).add(.85)), rough: .85, env: .3 });
  }
  {
    // the sea at night: black water that mostly shows what it reflects, long swell, broken foam in the last metres
    const w = P.xz.mul(vec2(.16, .05)), sw = mx_noise_float(vec3(w, U.time.mul(.35))), ch = mx_noise_float(vec3(P.xz.mul(vec2(1.1, .55)), U.time.mul(.8))), n = normalize(vec3(sw.mul(.10).add(ch.mul(.07)), 1, ch.mul(.05)));
    mats.sea = wetMaterial(mirror, { albedo: vec3(.012, .020, .026), nrm: n, rough: float(.16), wet: float(1), puddle: float(0), reflGain: 1.6 });
    const q = P.xz.add(vec2(sw, ch).mul(1.4)), cell = mx_noise_float(vec3(q.mul(vec2(.9, .45)), U.time.mul(.16))), lace = float(1).sub(mx_noise_float(vec3(q.mul(2.1), U.time.mul(.22))).abs().mul(3.2)).max(0), pulse = sin(U.time.mul(.55).add(big.mul(5))).mul(.5).add(.5);
    const foam = k => { const f = saturate(smoothstep(float(.42).sub(k), float(.75).sub(k), cell.add(lace.mul(.45)).add(pulse.mul(.22)))).mul(.9), m = wetMaterial(mirror, { albedo: mix(vec3(.02, .032, .040), vec3(2.1, 2.15, 2.1), f), nrm: n, rough: float(.2).add(f.mul(.5)), wet: float(1), puddle: float(0), reflGain: float(1.6).mul(f.oneMinus()) }); m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -2; return m; };
    mats.surf = foam(.34); mats.swash = foam(-.02);
    const a = set(sets.sand ?? sets.concrete, P.xz.div((sets.sand ?? sets.concrete).size), 1.2); mats.sand = lit({ color: a.c.mul(big.mul(.2).add(.62)), normal: null, rough: .9, env: .25 });
  }
  const Yof = { road: 0, walk: .14, yard: .13, grass: .17, cycle: .14, sea: -.02, surf: 0, swash: 0, sand: .06 };
  const tiles = new Map();
  const add = (key, geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.layers.set(1); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = name; let t = tiles.get(key); if (!t) { tiles.set(key, t = new THREE.Group()); const [i, j] = key.split(',').map(Number); t.userData.c = [(i + .5) * map.tile, (j + .5) * map.tile]; group.add(t); } t.add(m); };
  for (const [kind, by] of Object.entries(map.ground)) for (const [key, t] of Object.entries(by)) {
    const n = t.length / 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const s = i - i % 3 + [0, 2, 1][i % 3]; pos[i * 3] = t[s * 2] / 100; pos[i * 3 + 1] = Yof[kind]; pos[i * 3 + 2] = t[s * 2 + 1] / 100; nor[i * 3 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); add(key, g, mats[kind], kind);
  }
  // lane paint
  const byTile = new Map(), push = (k, ...v) => { let a = byTile.get(k); if (!a) byTile.set(k, a = []); a.push(...v); };
  for (let i = 0; i < map.paint.length; i += 7) {
    const [x, z, dx, dz, l, w] = map.paint.slice(i, i + 6).map((v, k) => k === 2 || k === 3 ? v : v / 100), a = l / 2, b = w / 2, c = (p, q) => [x + dx * p * a - dz * q * b, .004, z + dz * p * a + dx * q * b];
    push(`${Math.floor(x / map.tile)},${Math.floor(z / map.tile)}`, ...c(-1, -1), ...c(-1, 1), ...c(1, 1), ...c(-1, -1), ...c(1, 1), ...c(1, -1));
  }
  for (const [k, p] of byTile) {                      // every quad must face up whatever the street direction
    for (let i = 0; i < p.length; i += 9) { const s = (p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]); if (s < 0) for (let q = 0; q < 3; q++) [p[i + 3 + q], p[i + 6 + q]] = [p[i + 6 + q], p[i + 3 + q]]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); add(k, g, mats.paint, 'paint');
  }
  // kerbs: 0.5 m stones, blue/white = paid parking, red/white = no stopping
  const kerb = new Map(), kk = k => { let a = kerb.get(k); if (!a) kerb.set(k, a = { p: [], n: [], c: [], i: [] }); return a; };
  for (const r of map.curbs) {
    const n = r.k.length; let run = 0;
    for (let i = 0, next; i < n; i = next) {
      next = straight(r, i); const j = next % n, ax = r.p[i * 2] / 100, az = r.p[i * 2 + 1] / 100, bx = r.p[j * 2] / 100, bz = r.p[j * 2 + 1] / 100, L = Math.hypot(bx - ax, bz - az); if (next === i + 1 && L > 3 || L < .01) continue;
      const nx = r.n[i * 2], nz = r.n[i * 2 + 1], mx = r.n[j * 2], mz = r.n[j * 2 + 1], o = kk(`${Math.floor(ax / map.tile)},${Math.floor(az / map.tile)}`), b = o.p.length / 3, h = .155, w = .17, s = .03;
      const ring = [[0, 0, 1, 0], [0, h - s, 1, .2], [s, h, .5, 1], [w, h, 0, 1]];
      for (const [x, z, u, v, d] of [[ax, az, nx, nz, run], [bx, bz, mx, mz, run + L]]) for (const [a, y, s1, s2] of ring) { o.p.push(x - u * a, y, z - v * a); const l = Math.hypot(s1, s2); o.n.push(u * s1 / l, s2 / l, v * s1 / l); o.c.push(d, r.k[i], y + a); }
      const flip = (bx - ax) * nz - (bz - az) * nx > 0;
      for (let q = 0; q < 3; q++) { const [a, c, e, f] = [b + q, b + q + 1, b + q + 4, b + q + 5]; flip ? o.i.push(a, e, c, c, e, f) : o.i.push(a, c, e, c, f, e); }
      run += L;
    }
  }
  const kd = attribute('kerb', 'vec3'), kind = varying(kd.y), alt = step(1, kd.x.mod(2)), joint = smoothstep(.0, .012, kd.x.mod(1)).mul(smoothstep(.0, .012, float(1).sub(kd.x.mod(1))));
  const stone = texture(sets.concrete.diff, vec2(kd.x.mul(.6), kd.z.mul(1.2))).rgb, worn = smoothstep(-.5, .1, mx_noise_float(P.mul(5)).add(mx_noise_float(P.mul(1.1)).mul(.6)));
  const isB = step(.5, kind).mul(step(kind, 1.5)), isR = step(1.5, kind).mul(step(kind, 2.5)), col = mix(vec3(.72, .72, .70), mix(vec3(.035, .13, .42), vec3(.48, .035, .03), isR), alt);
  const mk = lit({ color: mix(stone.mul(.85), col, isB.add(isR).mul(worn).mul(.9)).mul(joint.mul(.6).add(.4)), rough: .32, spec: true, env: .5 });
  for (const [k, o] of kerb) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('kerb', new THREE.Float32BufferAttribute(o.c, 3)); g.setIndex(o.i); add(k, g, mk, 'kerb'); }
  kerb.clear(); byTile.clear();                         // the closure below would keep these big arrays alive
  return { group, update(x, z) { for (const t of group.children) { const d = Math.max(Math.abs(t.userData.c[0] - x), Math.abs(t.userData.c[1] - z)); t.visible = d < 430; if (d > 620 && t.userData.on) { t.userData.on = false; for (const m of t.children) m.geometry.dispose(); } else if (t.visible) t.userData.on = true; for (const m of t.children) if (m.name === 'kerb' || m.name === 'yard') m.visible = d < 260; } } };
}
