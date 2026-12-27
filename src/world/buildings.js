// Facade generator. One layout() per building feeds two levels of detail:
//   far  - walls, glass and balcony slabs merged per tile
//   near - carved window reveals, shutter boxes, parapets with round ends, AC units, pipes, awnings
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, clamp, cross, dot, float, floor, fract, max, min, mix, mx_noise_float, normalWorldGeometry, normalize, positionWorld, pow, reflect,
  saturate, select, sin, step, texture, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { U, bump, irradiance, lit, loadTexture, rng, toView, smoothstep } from '../env.js';
import { cellUV, styleOf } from './signs.js';

const PLASTER = [[.86, .83, .76], [.88, .87, .83], [.80, .76, .67], [.78, .79, .78], [.84, .77, .62], [.72, .66, .56], [.83, .80, .78], [.76, .72, .70], [.70, .74, .74]];

/** growable typed vertex buffers for one material */
class Buf {
  constructor(spec) { this.spec = spec; this.cap = 256; this.n = 0; this.a = {}; for (const k in spec) this.a[k] = new Float32Array(this.cap * spec[k]); }
  grow() { this.cap *= 2; for (const k in this.spec) { const o = this.a[k]; (this.a[k] = new Float32Array(this.cap * this.spec[k])).set(o); } }
  quad(p, n, extra) {                                   // p: 4 corners CCW from outside; extra: name -> per-corner or constant arrays
    if (this.n + 4 > this.cap) this.grow();
    const { position: P, normal: N } = this.a, o = this.n * 3; for (let k = 0; k < 12; k++) P[o + k] = p[k]; for (let k = 0; k < 4; k++) { N[o + k * 3] = n[0]; N[o + k * 3 + 1] = n[1]; N[o + k * 3 + 2] = n[2]; }
    for (const q in extra) { const e = extra[q], s = this.spec[q], A = this.a[q], b = this.n * s, one = e.length === s; for (let k = 0; k < 4; k++) for (let c = 0; c < s; c++) A[b + k * s + c] = e[one ? c : k * s + c]; }
    this.n += 4;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), I = new Uint32Array(this.n / 4 * 6);
    for (let i = 0, v = 0; v < this.n; v += 4) { I[i++] = v; I[i++] = v + 1; I[i++] = v + 2; I[i++] = v; I[i++] = v + 2; I[i++] = v + 3; }
    for (const k in this.spec) g.setAttribute(k, new THREE.BufferAttribute(this.a[k].slice(0, this.n * this.spec[k]), this.spec[k])); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
  }
}
const WALL = { position: 3, normal: 3, uv: 2, tint: 4 }, WIN = { position: 3, normal: 3, w0: 4, w1: 4 }, DET = { position: 3, normal: 3, uv: 2, tint: 4 }, SIGN = { position: 3, normal: 3, uv: 2, amp: 1 };

/** local frame on a facade: u along the wall, y up, d outward */
const frame = e => { const L = Math.hypot(e.bx - e.ax, e.bz - e.az), tx = (e.bx - e.ax) / L, tz = (e.bz - e.az) / L, f = tx * e.nz - tz * e.nx < 0;
  // flip so that (tangent, up, normal) is right-handed and quads wind the same way on every wall
  const o = f ? [e.bx, e.bz, -tx, -tz] : [e.ax, e.az, tx, tz];
  return { L, tx: o[2], tz: o[3], nx: e.nx, nz: e.nz, P: (u, y, d = 0) => [o[0] + o[2] * u + e.nx * d, y, o[1] + o[3] * u + e.nz * d] }; };

class Facade {
  constructor(out, f, tint) { Object.assign(this, { o: out, f, tint }); }
  q(buf, u0, y0, u1, y1, d, ex) { const { P } = this.f; buf.quad([...P(u0, y0, d), ...P(u1, y0, d), ...P(u1, y1, d), ...P(u0, y1, d)], [this.f.nx, 0, this.f.nz], ex); }
  wall(u0, y0, u1, y1, d = 0, glow = 0, tint = this.tint) { if (u1 - u0 < .01 || y1 - y0 < .01) return; this.q(this.o.wall, u0, y0, u1, y1, d, { uv: [u0, y0, u1, y0, u1, y1, u0, y1], tint: [...tint, glow] }); }
  /** axis-aligned box in facade space */
  box(buf, u0, y0, d0, u1, y1, d1, tint, uv = [0, 0, 0, 0, 0, 0, 0, 0], skip = '') {
    const { P, nx, nz, tx, tz } = this.f, e = { uv, tint }, wl = buf === this.o.wall;
    const F = (a, b, c, d, n, s) => buf.quad([...a, ...b, ...c, ...d], n, wl ? { uv: s, tint } : e);
    F(P(u0, y0, d1), P(u1, y0, d1), P(u1, y1, d1), P(u0, y1, d1), [nx, 0, nz], [u0, y0, u1, y0, u1, y1, u0, y1]);
    if (!skip.includes('t')) F(P(u0, y1, d1), P(u1, y1, d1), P(u1, y1, d0), P(u0, y1, d0), [0, 1, 0], [u0, d1, u1, d1, u1, d0, u0, d0]);
    if (!skip.includes('b')) F(P(u0, y0, d0), P(u1, y0, d0), P(u1, y0, d1), P(u0, y0, d1), [0, -1, 0], [u0, d0, u1, d0, u1, d1, u0, d1]);
    if (!skip.includes('s')) { F(P(u1, y0, d1), P(u1, y0, d0), P(u1, y1, d0), P(u1, y1, d1), [tx, 0, tz], [d1, y0, d0, y0, d0, y1, d1, y1]); F(P(u0, y0, d0), P(u0, y0, d1), P(u0, y1, d1), P(u0, y1, d0), [-tx, 0, -tz], [d0, y0, d1, y0, d1, y1, d0, y1]); }
  }
  tube(buf, pts, r, tint, sides = 6) {                  // polyline of [u,y,d]
    const { P } = this.f;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = new THREE.Vector3(...P(...pts[k])), b = new THREE.Vector3(...P(...pts[k + 1])), t = b.clone().sub(a).normalize(), s = new THREE.Vector3(0, 1, 0); if (Math.abs(t.y) > .9) s.set(1, 0, 0);
      const x = s.cross(t).normalize(), y = t.clone().cross(x);
      for (let i = 0; i < sides; i++) { const c = [i, i + 1].map(j => { const h = j / sides * 6.2832; return x.clone().multiplyScalar(Math.cos(h)).addScaledVector(y, Math.sin(h)); }), n = c[0].clone().add(c[1]).normalize(), v = (o, q) => o.clone().addScaledVector(q, r).toArray();
        buf.quad([...v(a, c[0]), ...v(a, c[1]), ...v(b, c[1]), ...v(b, c[0])], n.toArray(), { uv: [0, 0, 0, 0, 0, 0, 0, 0], tint }); }
    }
  }
  /** carved opening filled with a room-mapped pane */
  opening(u0, y0, u1, y1, near, w1, depth = .16, d = 0, cell = null) {
    if (cell) { const [a, b, c, e] = cell, g = cell[4] ?? 0; this.wall(a, b, c, y0, d, g); this.wall(a, y1, c, e, d, g); this.wall(a, y0, u0, y1, d, g); this.wall(u1, y0, c, y1, d, g); }
    const back = d - (near ? depth : -.012);
    this.q(this.o.win, u0, y0, u1, y1, back, { w0: [0, 0, u1 - u0, y1 - y0, 1, 0, u1 - u0, y1 - y0, 1, 1, u1 - u0, y1 - y0, 0, 1, u1 - u0, y1 - y0], w1 });
    if (!near) return;
    const { P, tx, tz } = this.f, t = { tint: [...this.tint, .04] }, B = this.o.wall;
    B.quad([...P(u0, y1, back), ...P(u1, y1, back), ...P(u1, y1, d), ...P(u0, y1, d)], [0, -1, 0], { uv: [u0, 0, u1, 0, u1, depth, u0, depth], ...t });
    B.quad([...P(u0, y0, d), ...P(u1, y0, d), ...P(u1, y0, back), ...P(u0, y0, back)], [0, 1, 0], { uv: [u0, 0, u1, 0, u1, depth, u0, depth], ...t });
    B.quad([...P(u0, y0, d), ...P(u0, y0, back), ...P(u0, y1, back), ...P(u0, y1, d)], [tx, 0, tz], { uv: [0, y0, depth, y0, depth, y1, 0, y1], ...t });
    B.quad([...P(u1, y0, back), ...P(u1, y0, d), ...P(u1, y1, d), ...P(u1, y1, back)], [-tx, 0, -tz], { uv: [0, y0, depth, y0, depth, y1, 0, y1], ...t });
  }
  /** balcony tray whose plan outline may have quarter-round ends (the Bauhaus signature) */
  balcony(u0, u1, y, dep, rl, rr, kind, near, tint, glow) {
    const { P, nx, nz, tx, tz } = this.f, pts = [[u0, 0]], arc = (cu, cd, r, a0, a1) => { const n = near ? 7 : 3; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cu + Math.cos(a) * r, cd + Math.sin(a) * r]); } };
    rl ? arc(u0 + dep, 0, dep, Math.PI, Math.PI / 2) : pts.push([u0, dep]); rr ? arc(u1 - dep, 0, dep, Math.PI / 2, 0) : pts.push([u1, dep]); pts.push([u1, 0]);
    const W = this.o.wall, D = this.o.det, th = .16, soft = r => r ? 1 : 0; let run = 0;
    const strip = (B, off, ya, yb, tn, sg = 1) => { let s = 0;
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .001) continue;
        const nu = -(b[1] - a[1]) / l * -1, nd = (b[0] - a[0]) / l, m = [(tx * -nu + nx * nd) * sg, 0, (tz * -nu + nz * nd) * sg], A = P(a[0] + nu * off, ya, a[1] - nd * off), C = P(b[0] + nu * off, ya, b[1] - nd * off), U = (p, h) => [p[0], h, p[2]];
        const q = sg > 0 ? [...A, ...C, ...U(C, yb), ...U(A, yb)] : [...C, ...A, ...U(A, yb), ...U(C, yb)];
        B.quad(q, m, { uv: B === W ? [s, ya, s + l, ya, s + l, yb, s, yb] : [0, 0, 0, 0, 0, 0, 0, 0], tint: tn }); s += l; } };
    const cap = (B, yy, up, tn, inset = 0) => { const c = P((u0 + u1) / 2, yy, 0); for (let i = 0; i < pts.length - 1; i++) { const a = P(pts[i][0], yy, pts[i][1]), b = P(pts[i + 1][0], yy, pts[i + 1][1]); B.quad(up ? [...a, ...b, ...c, ...c] : [...b, ...a, ...c, ...c], [0, up ? 1 : -1, 0], { uv: B === W ? [a[0], a[2], b[0], b[2], c[0], c[2], c[0], c[2]].map((v, k) => up || k > 3 ? v : v) : [0, 0, 0, 0, 0, 0, 0, 0], tint: tn }); } };
    const T_ = [...tint, 0]; strip(W, 0, y - th, y, T_); cap(W, y - th, false, [...tint, glow * .35]); if (near) cap(W, y, true, [...tint.map(v => v * .7), glow]);
    const solid = kind === 'solid' ? .92 : kind === 'slit' ? .62 : kind === 'closed' ? .9 : 0;
    if (solid) { strip(W, 0, y, y + solid, T_); if (near) { strip(W, .11, y, y + solid, [...tint, glow * .8], -1); this.lid(pts, .11, y + solid, T_); } }
    if (kind === 'slit' && near) for (const h of [.74, .86, .98]) this.rail(pts, y + h, .02, [.5, .5, .5, .3]);
    if (kind === 'rail') { if (near) { this.rail(pts, y + 1.02, .022, [.10, .10, .11, .4]); this.rail(pts, y + .1, .014, [.10, .10, .11, .4]);
        for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / .12); for (let k = 0; k <= n; k++) { const t = k / Math.max(1, n), u = a[0] + (b[0] - a[0]) * t, d = a[1] + (b[1] - a[1]) * t; this.box(D, u - .008, y, d - .008, u + .008, y + 1.02, d + .008, [.10, .10, .11, .4], undefined, 'tb'); } } }
      else strip(D, 0, y + .92, y + 1.02, [.12, .12, .13, .4]); }
    if (kind === 'glass') { strip(D, 0, y + .06, y + 1.05, [.05, .065, .07, .06]); if (near) this.rail(pts, y + 1.07, .02, [.5, .5, .52, .3]); }
    return pts;
  }
  lid(pts, w, y, tint) { const { P } = this.f; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .001) continue; const nu = (b[1] - a[1]) / l, nd = -(b[0] - a[0]) / l; this.o.wall.quad([...P(a[0], y, a[1]), ...P(b[0], y, b[1]), ...P(b[0] + nu * w, y, b[1] + nd * w), ...P(a[0] + nu * w, y, a[1] + nd * w)], [0, 1, 0], { uv: [0, 0, l, 0, l, w, 0, w], tint }); } }
  rail(pts, y, r, tint) { this.tube(this.o.det, pts.map(p => [p[0], y, p[1] - (p[1] > .05 ? .05 : 0)]), r, tint, 5); }
  ac(u, y, d, seed) { const D = this.o.det, t = [.80, .79, .75, .55]; this.box(D, u, y, d + .06, u + .82, y + .56, d + .36, t, undefined); this.q(D, u, y, u + .82, y + .56, d + .362, { uv: [0, 0, .5, 0, .5, .5, 0, .5], tint: t });
    for (const k of [.12, .66]) this.box(D, u + k, y - .05, d, u + k + .04, y, d + .38, [.3, .3, .3, .6]);
    this.tube(D, [[u + .8, y + .15, d + .15], [u + .92, y + .1, d + .1], [u + .92, y - .5 - seed * 1.3, d + .03], [u + .92, y - .6 - seed * 1.3, d - .02]], .018, [.62, .61, .58, .7], 5); }
}

export function parse(map) {
  return map.buildings.map((b, id) => {
    const e = []; for (let i = 0; i < b.e.length; i += 8) { const v = b.e; e.push({ ax: v[i] / 100, az: v[i + 1] / 100, bx: v[i + 2] / 100, bz: v[i + 3] / 100, nx: v[i + 4], nz: v[i + 5], kind: v[i + 6], shop: v[i + 7] }); }
    return { id, e, h: b.h / 100, base: b.b / 100, fl: b.f, cls: b.c, name: b.n, street: b.s, area: b.a, roof: b.r, holes: b.i };
  });
}

function emit(b, out, near, shops, meta) {
  const R = rng(b.id + 1), pick = a => a[R() * a.length | 0];
  const tall = b.fl >= 8, tint = tall ? pick([[.62, .63, .64], [.74, .73, .70], [.5, .5, .5]]) : pick(PLASTER), trim = R() < .3 ? tint.map(v => v * .78) : tint;
  const hasShop = b.e.some(e => e.shop >= 0), H = b.h, g0 = b.base > 0 ? 0 : hasShop ? 3.95 : 3.2, up = H - b.base - g0 - .75, nf0 = Math.max(0, b.fl - 1), nf = nf0 && up / nf0 > 4.3 ? Math.round(up / 3.6) : nf0, fh = nf ? up / nf : 0, over = b.base > 3 && b.base < 9, big = !tall && (b.area > 1700 || over);
  const bau = !tall && R() < .62, bk = tall ? pick(['glass', 'rail']) : bau ? pick(['solid', 'solid', 'slit']) : pick(['solid', 'rail', 'closed', 'closed']), dep = 1.05 + R() * .5, side = R() < .5, bandF = .42 + R() * .3;
  const maxL = Math.max(0, ...b.e.filter(e => e.kind === 2).map(e => Math.hypot(e.bx - e.ax, e.bz - e.az)));
  // roof slab, parapet lining
  const roof = b.roof, ry = H - .55;
  for (let i = 0; i < roof.length; i += 6) { const p = [0, 2, 4].map(k => [roof[i + k] / 100, ry, roof[i + k + 1] / 100]); out.wall.quad([...p[0], ...p[2], ...p[1], ...p[1]], [0, 1, 0], { uv: [p[0], p[2], p[1], p[1]].flatMap(q => [q[0], q[2]]), tint: [.42, .42, .42, 0] }); }
  // the underside of a skybridge
  if (over) for (let i = 0; i < roof.length; i += 6) { const p = [0, 2, 4].map(k => [roof[i + k] / 100, b.base, roof[i + k + 1] / 100]); out.wall.quad([...p[0], ...p[1], ...p[2], ...p[2]], [0, -1, 0], { uv: [p[0], p[1], p[2], p[2]].flatMap(q => [q[0], q[2]]), tint: [.50, .49, .47, .10] }); }
  for (const hole of b.holes) for (let i = 0; i < hole.length - 2; i += 2) { const [ax, az, bx, bz] = hole.slice(i, i + 4).map(v => v / 100), l = Math.hypot(bx - ax, bz - az) || 1; for (const s of [1, -1]) { const q = [ax, 0, az, bx, 0, bz, bx, H, bz, ax, H, az]; out.wall.quad(s > 0 ? q : [...q.slice(3, 6), ...q.slice(0, 3), ...q.slice(9, 12), ...q.slice(6, 9)], [s * -(bz - az) / l, 0, s * (bx - ax) / l], { uv: [0, 0, l, 0, l, H, 0, H], tint: [...tint, 0] }); } }
  for (const e of b.e) {
    const f = frame(e), F = new Facade(out, f, tint), L = f.L, y0 = b.base > 0 ? b.base : -.05;
    if (near) { F.lid([[0, 0], [L, 0]], .22, H, [...trim, 0]); const { P } = f; out.wall.quad([...P(L, ry, -.22), ...P(0, ry, -.22), ...P(0, H, -.22), ...P(L, H, -.22)], [-f.nx, 0, -f.nz], { uv: [0, ry, L, ry, L, H, 0, H], tint: [...tint, 0] }); }
    if (e.kind === 0 || L < 1.7 || b.fl < 1) { F.wall(0, y0, L, H); continue; }
    const street = e.kind === 2, main = street && !big && L > maxL * .55 && L > 6, n = Math.max(1, Math.round(L / (tall ? 3.0 : street ? 3.3 : 3.7))), bw = L / n;
    // --- ground floor
    if (g0) {
      if (e.shop >= 0) shopfront(F, L, g0, y0, e, shops, near, R, out);
      else { const door = street && main ? n >> 1 : -1;
        for (let i = 0; i < n; i++) { const u = i * bw, c = [u, y0, u + bw, g0, i === door ? .5 : 0], s = [R() * 1000 | 0, 0, 0, 0];
          if (i === door && bw > 2) { F.opening(u + bw / 2 - .85, .12, u + bw / 2 + .85, 2.55, near, [s[0], .9, 0, 3], .5, 0, c); if (near) { F.box(out.wall, u + bw / 2 - 1.5, 2.72, 0, u + bw / 2 + 1.5, 2.86, 1.15, [...trim, .25]); meta.name && 0; } }
          else if (R() < .62 && bw > 1.6) { s[1] = R() < .25 ? .5 + R() * .5 : 0; s[2] = R() < .5 ? R() : 0; F.opening(u + bw / 2 - .55, 1.35, u + bw / 2 + .55, 2.5, near, s, .16, 0, c); if (near) for (let k = 0; k < 9; k++) F.box(out.det, u + bw / 2 - .55 + k * .1375 - .007, 1.35, .015, u + bw / 2 - .55 + k * .1375 + .007, 2.5, .029, [.14, .14, .14, .5], undefined, 'tb'); }
          else F.wall(...c.slice(0, 4)); } }
    }
    // --- upper floors
    const w = Math.max(1, Math.round(n * bandF)), i0 = main ? side ? 0 : n - w : -9, stair = main && n > 3 && !tall ? side ? n - 1 : 0 : -1, second = main && !bau && n > 4 && R() < .6;
    const inBand = i => main && !(i === stair) && ((i >= i0 && i < i0 + w) || (second && !(i >= i0 - 1 && i < i0 + w + 1)));
    const yb = b.base + g0;
    for (let k = 0; k < nf; k++) {
      const y = yb + k * fh, top = y + fh;
      for (let i = 0; i < n; i++) {
        const u = i * bw, m = u + bw / 2, seed = R() * 1000 | 0, on = R() < (tall ? .34 : .46), li = on ? .7 + R() * 1.3 : 0, sh = R() < .42 ? .15 + R() * .85 : 0;
        // malls and office blocks: clad panels, ribbon windows between fins, whole bays left blind
        if (big) { const bay = (i / 4 | 0) + (k >> 1) * 3, blind = ((bay * 37 + b.id) % 7) < 3; if (blind) F.wall(u, y, u + bw, top, 0, 0, tint.map(v => v * (.80 + ((i * 13 + k * 7) % 5) * .035))); else F.opening(u + .07, y + .85, u + bw - .07, y + Math.min(2.75, fh - .35), near, [seed, li, R() < .3 ? .3 + R() * .6 : 0, 0], .10, 0, [u, y, u + bw, top]);
          if (near && street) { if (k === 0) F.box(out.wall, u - .06, yb, 0, u + .06, yb + nf * fh, .26, [...trim.map(v => v * .8), 0]); if (i === 0) F.box(out.wall, 0, y - .09, 0, L, y + .09, .16, [...trim, 0]); } continue; }
        if (i === stair) { if (k === 0) { const yt = yb + nf * fh; F.opening(m - .42, yb + .5, m + .42, yt - .4, near, [seed, .55, 0, 4], .14, 0, [u, yb, u + bw, yt, 0]); } continue; }
        if (inBand(i)) { const g = on ? .55 : .02; F.opening(m - Math.min(bw * .42, 1.25), y + .06, m + Math.min(bw * .42, 1.25), y + 2.3, near, [seed, li, sh, 0], .12, 0, [u, y, u + bw, top, g]);
          if (near && R() < .22) F.ac(u + .1, y + 1.75, 0, 0); continue; }
        const small = !street && R() < .3, hw = small ? .32 : tall ? bw * .42 : bau && street ? Math.min(bw * .44, 1.2) : Math.min(bw * .36, .8), a = small ? 1.45 : tall ? .5 : .95, z = small ? 2.05 : 2.32;
        if (R() < .06 && !tall) { F.wall(u, y, u + bw, top); continue; }
        F.opening(m - hw, y + a, m + hw, y + Math.min(z, fh - .3), near, [seed, small ? li * .6 : li, small ? 0 : sh, 0], .16, 0, [u, y, u + bw, top]);
        if (near && !small && !tall) { F.box(out.wall, m - hw - .06, y + a - .07, 0, m + hw + .06, y + a, .07, [...trim, 0]); if (R() < .5) F.box(out.det, m - hw - .02, y + z, 0, m + hw + .02, y + z + .2, .13, [.80, .78, .72, .5]); }
        if (near && !tall && !small && R() < (street ? .26 : .45)) F.ac(m - .4, y + a - .72, 0, R());
      }
      if (main && y > 2) { const spans = [[i0, i0 + w]]; if (second) side ? spans.push([i0 + w + 1, n - (stair === n - 1)]) : spans.push([stair === 0 ? 1 : 0, i0 - 1]);
        for (const [a, c] of spans) { if (c - a < 1) continue; const u0 = a * bw + .1, u1 = c * bw - .1, d = Math.min(dep, (u1 - u0) / 2 - .05), rnd = bau && u1 - u0 > 3;
          F.balcony(u0, u1, y, d, rnd && side === (a !== 0) || (rnd && a > 0), rnd && c < n, bk, near, trim, R() < .5 ? .35 : .05);
          if (bk === 'closed') { const m2 = Math.max(1, Math.round((u1 - u0) / 2.6)), s = (u1 - u0) / m2; for (let q = 0; q < m2; q++) if (R() < .72) F.opening(u0 + q * s + .02, y + .9, u0 + (q + 1) * s - .02, top - .17, false, [R() * 1000 | 0, R() < .3 ? .6 : 0, R() < .75 ? .55 + R() * .45 : .1, 5], 0, d - .02); }
          if (near && bk !== 'glass' && R() < .55) plants(out, F, u0 + .4 + R() * (u1 - u0 - 1), y + (bk === 'rail' ? .3 : .9), d - .15, R); } }
    }
    if (bau && main && near && nf) for (let k = 0; k < nf; k++) if (R() < .7 && k === nf - 1) F.box(out.wall, i0 * bw, yb + nf * fh - .02, 0, (i0 + w) * bw, yb + nf * fh + .12, dep * .8, [...trim, .05]);
    F.wall(0, nf ? yb + nf * fh : g0, L, H, 0, 0, trim);
    if (near) { for (const u of [.18, L - .18]) if (R() < .6) F.tube(out.det, [[u, .3, .07], [u, H - .3, .07]], .05, [.55, .54, .50, .6], 7);
      if (street && R() < .5 && L > 5) { const u = R() < .5 ? .5 : L - .9; F.box(out.det, u, 1, 0, u + .42, 1.6, .16, [.52, .53, .52, .5]); F.tube(out.det, [[u + .2, 1.6, .06], [u + .2, g0 + .5, .05]], .022, [.2, .2, .2, .7], 5); } }
  }
  // rooftop: solar boilers, an unmistakable part of the skyline
  if (b.area > 90 && !tall && b.base < 1) {
    const xs = [], zs = []; for (const e of b.e) { xs.push(e.ax); zs.push(e.az); } const cx = xs.reduce((a, v) => a + v) / xs.length, cz = zs.reduce((a, v) => a + v) / zs.length;
    const fr = frame({ ax: cx - 50, az: cz, bx: cx + 50, bz: cz, nx: 0, nz: 1 }), F = new Facade(out, fr, tint), c = Math.min(6, 1 + b.area / 90 | 0);
    for (let k = 0; k < c; k++) { const u = 50 + (k % 3 - 1) * 2.4 + R() * .4, d = (k / 3 | 0) * 2.6 - 1.3; F.tube(out.det, [[u - .6, H + .95, d], [u + .6, H + .95, d]], .29, [.80, .80, .78, .35], near ? 12 : 6);
      const { P } = fr; out.det.quad([...P(u - .5, H - .35, d + 1.5), ...P(u + .5, H - .35, d + 1.5), ...P(u + .5, H + .75, d + .3), ...P(u - .5, H + .75, d + .3)], [0, .74, .67], { uv: [0, 0, 0, 0, 0, 0, 0, 0], tint: [.02, .025, .045, .12] });
      if (near) for (const q of [-.5, .5]) F.box(out.det, u + q - .02, ry, d - .02, u + q + .02, H + .7, d + .02, [.4, .4, .4, .5]); }
    F.box(out.wall, 47.2, ry, -4.4, 50, H + 1.7, -2, [...tint, 0]);
  }
}

function plants(out, F, u, y, d, R) {                    // trailing balcony greenery
  for (let k = 0; k < 16; k++) { const a = u + (R() - .5) * 1.1, b = y + (R() - .62) * .7, e = d + R() * .28, s = .10 + R() * .13, { P } = F.f, an = R() * 3.1, c = Math.cos(an) * s, z = Math.sin(an) * s;
    out.leaf.quad([...P(a - c, b - s, e - z), ...P(a + c, b - s, e + z), ...P(a + c, b + s, e + z), ...P(a - c, b + s, e - z)], [F.f.nx * .8, .6, F.f.nz * .8], { uv: [0, 0, 1, 0, 1, 1, 0, 1] }); }
}

/** rows of interiors.webp that suit each kind of shop; the rest are living rooms */
const INSIDE = { food: [2, 4, 8], cafe: [2, 8], bar: [6, 8], kiosk: [5], shop: [3, 5, 6] };
function shopfront(F, L, g, y0, e, shops, near, R, out) {
  const D = out.det, W = out.wall, flip = F.f.tx * (e.bx - e.ax) + F.f.tz * (e.bz - e.az) < 0; let id = e.shop, n = 0; const w = shops.w[id]; n = Math.max(1, Math.round(L / w));
  for (let i = 0; i < n; i++) {
    const s = id + (flip ? n - 1 - i : i), u = i * L / n, uw = L / n, k = shops.k[s], lit_ = shops.lit[s], a = u + .22, b = u + uw - .22, seed = (s * 37) % 1000, info = shops.info[k], col = shops.rgb[k];
    F.wall(u, y0, a, g); F.wall(b, y0, u + uw, g); F.wall(a, 3.85, b, g);
    F.opening(a, .5, b, 2.95, near, lit_ ? [seed, 1.5, -(INSIDE[info.type] ?? INSIDE.shop)[s % (INSIDE[info.type] ?? INSIDE.shop).length], 1] : [seed, 0, 1, 2], .32, 0);
    if (near) F.box(W, a, y0, -.32, b, .5, -.03, [.16, .15, .14, .02], undefined, 'bs'); else F.wall(a, y0, b, .5, 0, 0, [.16, .15, .14]);
    F.wall(a, 2.95, b, 3.85, 0, .02, [.12, .11, .10]);
    const [q0, v0, q1, v1] = cellUV(k), amp = lit_ ? [4.2, 1.15, 1.35][styleOf(k)] * (seed % 17 === 3 ? -1 : 1) : .05, sw = Math.min(b - a - .1, 3.6), m = (a + b) / 2, d = near ? .17 : .06;
    F.q(out.sign, m - sw / 2, 2.99, m + sw / 2, 2.99 + sw / 4 > 3.86 ? 3.84 : 2.99 + sw / 4, d, { uv: [q0, v0, q1, v0, q1, v1, q0, v1], amp: [amp] });
    if (near) F.box(D, m - sw / 2 - .03, 2.96, 0, m + sw / 2 + .03, Math.min(3.87, 3.02 + sw / 4), d - .003, [.05, .05, .055, .4]);
    if (lit_ && seed % 4 === 1) for (const h of [2.9, 3.93]) F.box(D, a, h, .1, b, h + .035, .135, [...col, -1]);        // neon outline (negative roughness = emissive)
    const { P, tx, tz } = F.f;
    if (lit_ && seed % 5 < 3 && uw > 3.6) {                  // blade sign over the pavement
      const [c0, w0, c1, w1] = cellUV(k + 32), uu = u + .1, h0 = 4.12, h1 = 4.80, d0 = .16, d1 = 1.52, h = (c0 + c1) / 2, am = { amp: [amp > 0 ? 2.8 : -2.8] };
      out.sign.quad([...P(uu + .06, h0, d1), ...P(uu + .06, h0, d0), ...P(uu + .06, h1, d0), ...P(uu + .06, h1, d1)], [tx, 0, tz], { uv: [c0, w0, h, w0, h, w1, c0, w1], ...am });
      out.sign.quad([...P(uu - .06, h0, d0), ...P(uu - .06, h0, d1), ...P(uu - .06, h1, d1), ...P(uu - .06, h1, d0)], [-tx, 0, -tz], { uv: [c0, w0, h, w0, h, w1, c0, w1], ...am });
      if (near) { F.box(D, uu - .058, h0 - .02, d0 - .02, uu + .058, h1 + .02, d1 + .02, [.05, .05, .055, .4]); F.box(D, uu - .015, 4.35, 0, uu + .015, 4.4, d0, [.1, .1, .1, .4]); }
    }
    if (seed % 7 < 3 && (info.type === 'food' || info.type === 'cafe') && uw > 3.6) {     // striped awning
      const N = near ? Math.round((b - a) / .3) : 1, yb = 2.55, yt = 2.96, dp = 1.25, sl = Math.hypot(dp, yt - yb), nn = (y, d) => [F.f.nx * y, d, F.f.nz * y];
      for (let j = 0; j < N; j++) { const p = a + (b - a) * j / N, q = a + (b - a) * (j + 1) / N, t = (near ? j % 2 : 1) ? [.72, .68, .60] : col.map(v => v * .55); const gl = lit_ ? .34 : 0;
        D.quad([...P(p, yb, dp), ...P(q, yb, dp), ...P(q, yt, .02), ...P(p, yt, .02)], nn((yt - yb) / sl, dp / sl), { uv: [0, 0, 0, 0, 0, 0, 0, 0], tint: [...t, .8] });
        W.quad([...P(q, yb, dp), ...P(p, yb, dp), ...P(p, yt, .02), ...P(q, yt, .02)], nn(-(yt - yb) / sl, -dp / sl), { uv: [0, 0, 1, 0, 1, 1, 0, 1], tint: [...t, gl] });
        F.q(D, p, yb - .2, q, yb, dp + .004, { uv: [0, 0, 0, 0, 0, 0, 0, 0], tint: [...t, .8] }); }
    }
    if (near && lit_) for (let q = 1; q < Math.round(uw / 1.5); q++) { const x = a + (b - a) * q / Math.round(uw / 1.5); F.box(D, x - .025, .5, -.31, x + .025, 2.95, -.25, [.035, .035, .04, .35], undefined, 'tb'); }
  }
}

function materials(sets, interiors, signTex, leafTex) {
  const P = positionWorld, N = normalWorldGeometry, up = vec3(0, 1, 0), Tn = normalize(cross(up, N).add(vec3(1e-5, 0, 0)));
  const tint = varying(attribute('tint', 'vec4')), uv = attribute('uv', 'vec2');
  // --- plaster, aged by rain streaks and street dirt
  const ps = texture(sets.plaster.diff, uv.div(sets.plaster.size)).rgb, pn = texture(sets.plaster.nor, uv.div(sets.plaster.size));
  const streak = mx_noise_float(vec3(uv.x.mul(3.1), uv.y.mul(.16), 4)), blot = mx_noise_float(vec3(uv.mul(.42), 11)), vertical = abs(N.y).oneMinus();
  const grime = saturate(streak.mul(.16).mul(blot.add(.5)).add(blot.mul(.34)).add(.12)).mul(vertical).add(smoothstep(1.4, 0, P.y).mul(.32));
  const base = tint.rgb.mul(ps.div(max(dot(ps, vec3(.333)), .001)).mul(dot(ps, vec3(.333)).mul(.55).add(.66)));
  const wallC = base.mul(mix(vec3(1), vec3(.48, .44, .38), grime.min(.85)));
  const wall = lit({ color: wallC, normal: null, rough: float(.86).sub(grime.mul(.2)), env: .5, glow: wallC.mul(vec3(1, .66, .36)).mul(tint.w.mul(1.25)) });
  wall.normalNode = toView(bump(pn, Tn, up, N, .9));
  // --- glass + interior mapping
  const w0 = varying(attribute('w0', 'vec4')), w1 = varying(attribute('w1', 'vec4'));
  const winNode = Fn(() => {
    const seed = floor(w1.x.add(.5)), lit1 = w1.y, shut = w1.z, kind = floor(w1.w.add(.5)), sz = w0.zw, p = w0.xy.mul(sz);
    const h1 = fract(sin(seed.mul(12.9898)).mul(43758.5453)), h2 = fract(sin(seed.mul(78.233)).mul(24634.6345)), h3 = fract(sin(seed.mul(37.719)).mul(35791.123));
    const isShop = step(.5, kind).mul(step(kind, 1.5)), roller = step(1.5, kind).mul(step(kind, 2.5)), lobby = step(2.5, kind).mul(step(kind, 3.5)), stair = step(3.5, kind).mul(step(kind, 4.5)), closed = step(4.5, kind);
    const I = normalize(P.sub(cameraPosition)), d = vec3(dot(I, Tn), I.y, max(dot(I, N).negate(), .02)).toVar();
    // room box around the pane, metres
    const rw = mix(max(sz.x.add(1.4), 3.4), sz.x.add(.1), isShop), room = vec3(rw, mix(float(2.75), float(3.1), isShop), mix(float(4), float(7.5), isShop));
    const o = vec3(p.x.sub(sz.x.mul(.5)), p.y.sub(sz.y.mul(.5)).add(.1), 0), hs = vec3(room.x.mul(.5), room.y.mul(.5), room.z);
    const tx = hs.x.mul(d.x.sign()).sub(o.x).div(select(abs(d.x).lessThan(1e-4), float(1e-4), d.x)), ty = hs.y.mul(d.y.sign()).sub(o.y).div(select(abs(d.y).lessThan(1e-4), float(1e-4), d.y)), tz = hs.z.div(d.z);
    const t = min(min(tx, ty), tz), hit = o.add(d.mul(t)), c = hit.sub(vec3(0, -.25, hs.z.mul(.5)));
    // sample a photographed CC0 interior, re-projected onto the room box
    const nI = float(interiors.rows), row = floor(mix(h1.mul(2), shut.negate().add(.5), isShop)), ang = c.x.atan(c.z).div(6.28318).add(h3.mul(.25).add(floor(h2.mul(4)).mul(.25))), el = c.normalize().y.asin().div(3.14159).add(.5);
    const photo = texture(interiors, vec2(fract(ang), row.add(clamp(el.oneMinus(), .01, .99)).div(nI))).level(isShop.mul(-1).add(1).mul(1)).rgb;
    const wallCol = mix(mix(vec3(.75, .66, .52), vec3(.62, .68, .70), h1), vec3(.72, .55, .42), step(.75, h2));
    const lampGlow = saturate(float(1.5).div(c.sub(vec3(0, hs.y.mul(.8), 0)).length().add(.6)));
    const inside = mix(mix(photo, wallCol.mul(lampGlow), .22), photo.mul(1.35), isShop);
    const warm = mix(vec3(1, .56, .24), mix(vec3(1, .78, .52), vec3(.55, .74, 1), step(.86, h3)), h2.mul(h2)).mul(1.15);
    const curtain = step(.52, h1).mul(isShop.oneMinus()).mul(lobby.oneMinus()), fold = sin(p.x.mul(26).add(sin(p.x.mul(7)).mul(2))).mul(.13).add(.72), open = smoothstep(h2.mul(.42), h2.mul(.42).add(.02), abs(w0.x.sub(.5)).mul(1.0).add(.02));
    const cloth = warm.mul(fold).mul(mix(float(.55), float(1.0), w0.y)).mul(.55);
    let em = mix(inside.mul(warm), cloth, curtain.mul(max(open, step(.8, h1)))).mul(lit1);
    // aluminium frame + mullions
    const bw = .045, fx = min(p.x, sz.x.sub(p.x)), fy = min(p.y, sz.y.sub(p.y)), nM = max(floor(sz.x.div(.85).add(.5)), 1), mu = abs(fract(p.x.div(sz.x).mul(nM).add(.5)).sub(.5)).mul(sz.x).div(nM), sm = abs(fract(p.y.div(1.0)).sub(.5)).mul(-1).add(.5);
    const frm = max(max(step(fx, bw), step(fy, bw)), max(step(mu, .028).mul(isShop.oneMinus()), step(sm, .02).mul(stair)));
    // roll-down slats (trissim) / steel shop roller
    const slatP = mix(float(.052), float(.085), roller), sl = fract(p.y.div(slatP)), cover = max(step(w0.y.oneMinus(), shut), roller), slat = smoothstep(0, .35, sl).mul(smoothstep(1, .82, sl));
    const slatCol = mix(mix(vec3(.72, .70, .64), vec3(.52, .47, .40), step(.6, h2)), vec3(.52, .53, .55), roller).mul(mix(slat.mul(.55).add(.45), float(1), roller)).mul(mx_noise_float(vec3(p.mul(vec2(1.2, .5)), seed)).mul(.25).add(.85));
    const rs = texture(sets.shutter.diff, vec2(P.xz.dot(Tn.xz), p.y).mul(.5)).rgb;
    const leak = step(sl, .10).mul(lit1).mul(.35).mul(warm);
    const irr = irradiance(P, N), nv = saturate(dot(I.negate(), N)), fres = pow(float(1).sub(nv), 5).mul(.92).add(.05);
    const frameC = mix(vec3(.62, .61, .58), vec3(.05, .05, .055), max(isShop, step(.7, h3))).mul(irr);
    const R = reflect(I, N), skyR = mix(vec3(.030, .026, .036), vec3(.012, .015, .026), saturate(R.y.mul(2))).add(irradiance(P.add(R.mul(vec3(9, 0, 9))), R).mul(.10));
    const glass = em.mul(fres.oneMinus()).mul(mix(float(1.15), float(1.0), isShop)).add(skyR.mul(fres).mul(2.2)).add(vec3(.004, .005, .007));
    return mix(mix(glass, frameC, frm), slatCol.mul(mix(vec3(1), rs.mul(1.7), roller)).mul(irr).add(leak), cover);
  });
  const win = new THREE.MeshBasicNodeMaterial(); win.colorNode = winNode(); win.fog = true;
  // --- painted metal, plastic, fabric. tint.w = roughness
  const atlas = detailAtlas(), da = texture(atlas, uv);
  const det = lit({ color: tint.rgb.mul(da.rgb), rough: abs(tint.w), spec: true, env: .7, side: THREE.DoubleSide, glow: mix(tint.rgb, vec3(1), .12).mul(step(tint.w, -.5)).mul(7) });
  // --- signs
  const amp = varying(attribute('amp', 'float')), flick = step(.0, sin(U.time.mul(31)).add(sin(U.time.mul(7.3))).add(sin(U.time.mul(2.1)).mul(1.4)).add(1.1)).mul(.85).add(.15);
  const sg = new THREE.MeshBasicNodeMaterial(); const st = texture(signTex, uv).rgb; sg.fog = true;
  sg.colorNode = st.mul(mix(flick, float(1), step(0, amp))).mul(abs(amp)).add(st.mul(irradiance(P, N)).mul(.5));
  const lf = texture(leafTex, uv), leaf = lit({ color: lf.rgb, rough: .5, env: .4, side: THREE.DoubleSide, alphaTest: .45 }); leaf.opacityNode = lf.a; leaf.alphaToCoverage = true;
  return { wall, win, det, sign: sg, leaf };
}
function detailAtlas() {                                  // AC grille in the lower-left quarter, white elsewhere (uv 0,0 .. .5,.5 -> grille)
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.save(); g.translate(0, 256);
  g.fillStyle = '#e8e6df'; g.fillRect(1, 0, 255, 255); g.fillStyle = '#15171a'; g.beginPath(); g.ellipse(95, 128, 78, 104, 0, 0, 7); g.fill(); g.strokeStyle = '#c9c7c0'; g.lineWidth = 2.5; for (let r = 12; r < 78; r += 11) { g.beginPath(); g.ellipse(95, 128, r, r * 1.33, 0, 0, 7); g.stroke(); } for (let a = 0; a < 6.3; a += .785) { g.beginPath(); g.moveTo(95, 128); g.lineTo(95 + Math.cos(a) * 78, 128 + Math.sin(a) * 104); g.stroke(); }
  g.fillStyle = '#9a988f'; for (let y = 24; y < 230; y += 14) g.fillRect(190, y, 54, 4); g.restore(); g.fillStyle = '#fff'; g.fillRect(0, 508, 3, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export { emit as _emit, Buf as _Buf, WALL, WIN, DET, SIGN };
export async function buildBuildings(map, shopInfo, sets, signTex, leafTex) {
  const interiors = await loadTexture('data/interiors.webp', true, false); interiors.wrapT = THREE.ClampToEdgeWrapping; interiors.rows = interiors.image.height / interiors.image.width * 2;
  const S = { w: [], k: [], lit: [], pos: [], info: shopInfo, rgb: shopInfo.map(s => new THREE.Color(s.color).toArray()) };
  for (let i = 0; i < map.shops.length; i += 7) { S.w.push(map.shops[i + 4] / 100); S.k.push(map.shops[i + 5]); S.lit.push(map.shops[i + 6]); S.pos.push([map.shops[i] / 100, map.shops[i + 1] / 100, map.shops[i + 2], map.shops[i + 3]]); }
  const list = parse(map), mats = materials(sets, interiors, signTex, leafTex), tiles = new Map(), group = new THREE.Group(); group.name = 'buildings';
  for (const b of list) { const x = b.e.reduce((a, e) => a + e.ax, 0) / b.e.length, z = b.e.reduce((a, e) => a + e.az, 0) / b.e.length, k = `${Math.floor(x / map.tile)},${Math.floor(z / map.tile)}`; (tiles.get(k) ?? tiles.set(k, { list: [], c: k.split(',').map(v => (+v + .5) * map.tile) }).get(k)).list.push(b); }
  const start = (t, near) => ({ t, near, i: 0, ks: null, g: new THREE.Group(), tris: 0, out: { wall: new Buf(WALL), win: new Buf(WIN), det: new Buf(DET), sign: new Buf(SIGN), leaf: new Buf({ position: 3, normal: 3, uv: 2 }) } });
  /** one building or one buffer of a tile; true when the tile is complete */
  const work = j => {
    const { t, near, out, g } = j; if (j.i < t.list.length) { const b = t.list[j.i++]; emit(b, out, near, S, b); return false; }
    j.ks ??= Object.keys(out).filter(k => out[k].n); const k = j.ks.pop();
    if (k) { j.tris += out[k].n / 2; const m = new THREE.Mesh(out[k].geometry(), mats[k]); m.matrixAutoUpdate = false; m.name = k; if (near && (k === 'wall' || k === 'det')) { m.castShadow = true; m.receiveShadow = true; } g.add(m); }
    g.userData.tris = j.tris; return !j.ks.length;
  };
  const NEAR = 1.9;                                       // near ring radius, in tiles
  const free = g => { group.remove(g); g.traverse(o => o.geometry?.dispose()); };
  let queue = [], job = null;
  return {
    group, list, shops: S,
    update(x, z, budget = 1) {
      queue = [];
      for (const t of tiles.values()) {
        const d = Math.hypot(t.c[0] - x, t.c[1] - z) / map.tile, want = d < NEAR, vis = d < 5.2;
        if (vis && !t.far) queue.push([d + 2, t, 'far']); if (want && !t.near) queue.push([d, t, 'near']);
        if (!want && t.near && d > NEAR + .6) { free(t.near); t.near = null; } if (t.far && d > 7) { free(t.far); t.far = null; }
        if (t.far) t.far.visible = vis && !t.near;
      }
      queue.sort((a, b) => a[0] - b[0]);
      // budget > 1 (loading) builds whole tiles; in play a tile is spread over frames, about two milliseconds each
      const end = budget > 1 ? Infinity : performance.now() + 2; let made = 0;
      while (made < budget && (job || queue.length)) {
        if (!job) { const [, t, k] = queue.shift(); job = start(t, k === 'near'); }
        let done; do done = work(job); while (!done && performance.now() < end); if (!done) break;
        const { t, near, g } = job, k = near ? 'near' : 'far'; job = null; made++; if (t[k]) continue; t[k] = g; group.add(g); if (near && t.far) t.far.visible = false;
        if (performance.now() > end) break;
      }
      return queue.length + (job ? 1 : 0);
    },
  };
}
