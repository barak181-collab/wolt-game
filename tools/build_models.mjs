// Original vehicle + rider models, authored as signed distance fields.
// Convention: +z forward, +y up, metres, origin on the ground.  Output: public/models/<name>.bin
import { writeFileSync, mkdirSync } from 'node:fs';
import { mesh, simplify, box, seg, ellipsoid, cylX, poly2, spline, smin, smax, noise, len, clamp } from './sdf.mjs';
const { min, max, abs, sin, cos } = Math;
mkdirSync('public/models', { recursive: true });

function save(name, lods) {                              // lods: [{ mat: mesh }]
  const head = [], bufs = []; let off = 0;
  const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = Buffer.alloc((4 - b.length % 4) % 4); const o = off; bufs.push(b, pad); off += b.length + pad.length; return o; };
  lods.forEach((l, li) => { for (const [mat, m] of Object.entries(l)) {
    const n8 = new Int8Array(m.nor.length / 3 * 4); for (let i = 0; i < m.nor.length / 3; i++) for (let q = 0; q < 3; q++) n8[i * 4 + q] = Math.round(m.nor[i * 3 + q] * 127);
    const small = m.pos.length / 3 < 65536, ix = small ? new Uint16Array(m.idx) : m.idx;
    head.push({ lod: li, mat, v: m.pos.length / 3, i: ix.length, w: small ? 2 : 4, p: put(m.pos), n: put(n8), x: put(ix) });
  } });
  let h = JSON.stringify(head); h += ' '.repeat((4 - (Buffer.byteLength(h) + 4) % 4) % 4);
  const L = Buffer.alloc(4); L.writeUInt32LE(Buffer.byteLength(h));
  writeFileSync(`public/models/${name}.bin`, Buffer.concat([L, Buffer.from(h), ...bufs]));
  console.log(name, lods.map(l => Object.entries(l).map(([k, m]) => `${k}:${m.idx.length / 3 | 0}`).join(' ')).join(' | '), (off / 1024 | 0) + 'KB');
}
const lod = (o, k) => Object.fromEntries(Object.entries(o).map(([n, m]) => [n, simplify(m, max(40, m.idx.length / 3 * k))]));

// ------------------------------------------------------------------ scooter
function scooter() {
  const B = [-.45, 0, -1.05, .45, 1.35, 1.05], H = .0075;
  const rear = poly2(spline([[-.86, .70], [-.62, .80], [-.2, .74], [.05, .66], [.1, .40], [-.12, .33], [-.42, .42], [-.72, .56]]));
  const shield = poly2(spline([[.36, .30], [.43, .30], [.60, .62], [.56, .98], [.50, 1.02], [.47, .80], [.40, .55]]));
  const nose = poly2(spline([[.42, .95], [.60, .93], [.66, .80], [.60, .68], [.5, .72]]));
  const paint = (x, y, z) => {
    const w = .155 + .05 * clamp((-z) / .5, 0, 1) - .13 * clamp((-z - .5) / .4, 0, 1);
    let d = smax(rear(z, y), abs(x) - w + .55 * (y - .6) * (y - .6), .08);
    d = smax(d, -box(abs(x) - .24, y - .58 - .12 * z, z + .33, .055, .035, .32, .03), .03);         // side scallop
    let s = smax(shield(z + x * x * 1.4, y), abs(x) - (.235 - .09 * abs(y - .62) / .4), .05);
    s = smin(s, smax(nose(z + x * x * 2.2, y), abs(x) - .12 + .15 * abs(y - .82), .05), .03);
    d = min(d, s);
    const fz = z - .70, fy = y - .27, r = len(fz, fy);                                                    // front fender
    d = min(d, smax(smax(abs(r - .295) - .010, abs(x) - .075 + .2 * max(0, r - .29), .02), max(-fy - .02 + fz * -.35, fz - .27), .02));
    return min(d, box(abs(x) - .165, y - .285, z - .16, .035, .045, .27, .03));                            // floor side skirts
  };
  const black = (x, y, z) => {
    let d = box(x, y - .30, z - .16, .17, .035, .29, .02);                                                 // floorboard
    d = min(d, box(x, y - .325 - .003 * Math.sign(sin(z * 160)), z - .16, .14, .012, .24, .004));
    d = smin(d, box(x, y - .34, z + .28, .12, .10, .26, .05), .05);                                        // engine
    d = min(d, seg(abs(x) - .09, y, z, [0, .30, -.2], [.0, .26, -.62], .035, .028));                     // swingarm
    d = min(d, box(x, y - .47, z + .84, .085, .012, .13, .01), box(x, y - .40, z + .94, .08, .07, .008, .006)); // tail tidy
    const by = y - 1.03 - .10 * abs(x), bz = z - .42 + .28 * abs(x);
    d = min(d, max(len(by, bz) - .014, abs(x) - .30));                                                     // bars
    d = min(d, smax(ellipsoid(x, y - 1.04, z - .45, .17, .062, .085), .985 - y, .02));                    // bar cowl
    const gx = abs(x) - .315; d = min(d, cylX(gx, y - 1.062, z - .332, .0185 + .0015 * sin(gx * 380), .062)); // grips
    d = min(d, seg(abs(x), y, z, [.23, 1.075, .40], [.34, 1.045, .425], .006));                           // levers
    d = min(d, seg(abs(x), y, z, [.20, 1.07, .40], [.285, 1.235, .44], .0065));                           // mirror stalks
    d = min(d, smax(ellipsoid(abs(x) - .30, y - 1.27, z - .435, .068, .05, .032), -(z - .418), .008));
    d = min(d, seg(abs(x) - .10, y, z, [0, .66, .53], [0, .25, .70], .022));                               // fork legs
    d = min(d, box(x, y - .80, z + .70, .11, .012, .20, .01));                                             // rack
    d = min(d, seg(abs(x) - .1, y, z, [0, .80, -.58], [0, .68, -.55], .009), seg(abs(x) - .1, y, z, [0, .80, -.86], [0, .70, -.7], .009));
    return min(d, seg(x, y, z, [-.10, .22, -.05], [-.19, .02, -.12], .010));                               // side stand
  };
  const seat = (x, y, z) => smax(poly2(spline([[-.60, .80], [-.38, .835], [-.12, .785], [.10, .775], [.13, .72], [-.1, .70], [-.5, .74]]))(z, y + .9 * x * x), abs(x) - .165 + .10 * clamp(z + .1, 0, .3), .045);
  const metal = (x, y, z) => {
    let d = seg(x, y, z, [.135, .27, -.25], [.17, .33, -.86], .036, .048);                                 // exhaust
    d = max(d, -seg(x, y, z, [.166, .322, -.80], [.18, .345, -1.0], .028));
    for (const [wz, wy] of [[.70, .25], [-.62, .25]]) {
      const Y = y - wy, Z = z - wz, r = len(Y, Z), a = Math.atan2(Y, Z), s = abs(((a / (2 * Math.PI) * 5 + 10) % 1) - .5) / 5 * 2 * Math.PI * r;
      d = min(d, smax(abs(r - .165) - .012, abs(x) - .045, .008), smax(max(s - .017 - .02 * (.16 - r), r - .165), abs(x) - .022, .01), cylX(x, Y, Z, .035, .06));
      d = min(d, max(cylX(x - .058, Y, Z, .098, .002, .001), -(r - .055), -(len(((a * 12) % 1) * .02 - .01, r - .078) - .006)));  // disc
    }
    return min(d, seg(abs(x) - .10, y, z, [0, .72, .51], [0, .5, .597], .017), seg(x - .13, y, z, [0, .34, -.6], [0, .62, -.52], .022));
  };
  const tire = (x, y, z) => {
    let d = 9;
    for (const wz of [.70, -.62]) {
      const Y = y - .25, Z = z - wz, r = len(Y, Z), a = Math.atan2(Y, Z);
      let t = len(max(0, abs(x) - .018), r - .212) - .043;
      const g = abs((((a * 9 + abs(x) * 26) % 1) + 1) % 1 - .5); if (r > .235) t = max(t, min(.004, (.09 - g) * .06));
      d = min(d, max(t, -(r - .172)));
    }
    return d;
  };
  const m = {
    paint: mesh(paint, B, H, 16000), black: mesh(black, B, .0065, 26000), seat: mesh(seat, B, H, 3000), metal: mesh(metal, B, .0055, 22000), tire: mesh(tire, B, .0065, 16000),
    head: mesh((x, y, z) => smax(smax(nose(z - .008 + x * x * 2.2, y), abs(x) - .095 + .12 * abs(y - .82), .02), max(.775 - y, .565 - z), .012), [-.2, .6, .4, .2, 1.1, .8], .005, 1500),
    tail: mesh((x, y, z) => smax(rear(z + .012, y), max(abs(x) - .085, z + .79, .60 - y), .012), [-.2, .5, -1, .2, .9, -.7], .005, 1200),
    blink: mesh((x, y, z) => min(ellipsoid(abs(x) - .175, y - .80, z - .515, .035, .014, .03), ellipsoid(abs(x) - .11, y - .47, z + .93, .025, .013, .013)), B, .006, 1000),
    glassm: mesh((x, y, z) => ellipsoid(abs(x) - .30, y - 1.27, z - .417, .060, .043, .004), [-.45, 1.1, .3, .45, 1.4, .5], .004, 800),
    plate: mesh((x, y, z) => box(x, y - .40, z + .951, .085, .055, .003, .002), [-.2, .3, -1.05, .2, .5, -.9], .004, 300),
  };
  save('scooter', [m, lod(m, .16), lod(m, .035)]);
  // thermal delivery box: soft-sided cube with piping and a lid
  const T = [-.32, .78, -1.12, .32, 1.36, -.42], q = (x, y, z) => box(x, y - 1.06, z + .77, .235, .235, .225, .028);
  const g = { box: mesh((x, y, z) => smin(q(x, y, z) + .004 * noise(x * 9, y * 9, z * 9), box(x, y - 1.275, z + .77, .243, .03, .233, .02), .006), T, .006, 7000),
    trim: mesh((x, y, z) => { const a = abs(abs(x) - .235), b = abs(abs(z + .77) - .225); return min(max(len(max(a - .004, 0), max(b - .004, 0)) - .009, abs(y - 1.06) - .22), max(abs(y - 1.243) - .006, q(x, y, z) - .010, -q(x, y, z) - .004), max(abs(y - .835) - .018, q(x, y, z) - .008)); }, T, .005, 7000) };
  save('bag', [g, lod(g, .2)]);
}

// ------------------------------------------------------------------ rider (seated, hands on the grips)
function rider() {
  const B = [-.5, .2, -.5, .5, 1.85, .62], H = .0085;
  const fold = (x, y, z, a, f) => a * (noise(x * f, y * f * 1.8, z * f) + .5 * noise(x * f * 2.1 + 9, y * f * 3.6, z * f * 2.1));
  const legs = (x, y, z) => { const X = abs(x);
    let d = seg(X, y, z, [.075, .86, -.17], [.165, .80, .24], .092, .068);
    d = smin(d, seg(X, y, z, [.165, .80, .24], [.125, .43, .19], .066, .054), .035);
    d = smin(d, ellipsoid(x, y - .885, z + .19, .175, .105, .135), .06);
    return d + fold(X, y, z, .006, 15) + .004 * sin(y * 95 + X * 20) * clamp((.52 - y) * 9, 0, 1); };
  const jacket = (x, y, z) => { const X = abs(x);
    const t = clamp((y - .88) / .55, 0, 1), cz = -.19 + .10 * t;
    let d = ellipsoid(x, y - 1.13, z - cz, .185 + .02 * t, .33, .135);
    d = smin(d, ellipsoid(x, y - 1.33, z + .085, .205, .125, .115), .09);
    d = smin(d, box(x, y - .905, z + .19, .165, .035, .12, .03), .03);                                     // hem
    d = smin(d, seg(X, y, z, [.185, 1.385, -.08], [.31, 1.16, .05], .068, .056), .06);                    // arms
    d = smin(d, seg(X, y, z, [.31, 1.16, .05], [.318, 1.075, .285], .054, .040), .03);
    d = smin(d, max(len(x, z + .055) - .082, abs(y - 1.485) - .045) - .012, .035);                        // collar
    return d + fold(x, y, z, .008, 11) * (1 - .5 * t) + .003 * sin(len(X - .3, y - 1.16, z - .06) * 120) * clamp(1 - len(X - .31, y - 1.16, z - .05) * 7, 0, 1); };
  const shoes = (x, y, z) => { const X = abs(x) - .115;
    let d = smin(ellipsoid(X, y - .375, z - .27, .048, .045, .125), seg(X, y, z, [0, .36, .19], [0, .45, .18], .047, .052), .04); return max(d, .328 - y); };
  const sole = (x, y, z) => { const X = abs(x) - .115; return smax(ellipsoid(X, y - .34, z - .265, .054, .06, .142), abs(y - .3385) - .013, .006); };
  const gloves = (x, y, z) => { const X = abs(x) - .318, by = y - 1.066, bz = z - .332;
    let d = smin(ellipsoid(X, by - .018, bz + .020, .046, .030, .042), seg(X, y, z, [0, 1.075, .305], [0, 1.076, .262], .034, .040), .025);
    for (let i = 0; i < 4; i++) d = smin(d, seg(X - .031 + i * .0205, by, bz, [0, .026, .008], [0, -.012, .030], .0115, .010), .008);
    return smin(d, seg(X, by, bz, [-.04, .01, -.01], [-.045, -.015, .02], .012), .01); };
  // full-face helmet
  const hx = 0, hy = 1.635, hz = -.02;
  const shell0 = (x, y, z) => { const Y = y - hy, Z = z - hz;
    let d = ellipsoid(x, Y, Z + .005, .128, .142, .152); d = smin(d, box(x, Y + .085, Z - .075, .075, .035, .085, .034), .07);
    d = smin(d, ellipsoid(x, Y - .03, Z + .13, .05, .03, .06), .05); return smax(d, -(Y + .135), .02); };
  const eye = (x, y, z) => smax(abs(y - hy - .012 - .25 * (z - hz - .1)) - .052, .035 - (z - hz) - .15 * abs(x), .02);
  const helmet = (x, y, z) => smax(shell0(x, y, z), -eye(x, y, z), .006);
  const visor = (x, y, z) => max(shell0(x, y, z) + .004, eye(x, y, z) - .006);
  const strip = (x, y, z) => { const t = clamp((y - .88) / .55, 0, 1), j = jacket(x, y, z) - .0025;
    const ar = seg(abs(x), y, z, [.31, 1.16, .05], [.318, 1.075, .285], .07), up = seg(abs(x), y, z, [.21, 1.345, -.06], [.31, 1.16, .05], .085);
    const tor = min(abs(y - 1.09) - .021, abs(y - 1.0) - .021), body = ellipsoid(x, y - 1.05, z + .16, .24, .3, .2) < 0 && abs(x) < .225;
    return max(j, body ? tor : min(max(ar, abs(z - .17) - .017), max(up, abs(y - 1.255) - .017))); };
  const m = { denim: mesh(legs, B, H, 14000), jacket: mesh(jacket, B, .008, 22000), reflect: mesh(strip, B, .006, 6000), shoe: mesh(shoes, B, .007, 3500), sole: mesh(sole, B, .006, 2000),
    glove: mesh(gloves, B, .005, 9000), helmet: mesh(helmet, [-.25, 1.4, -.3, .25, 1.9, .3], .0055, 9000), visor: mesh(visor, [-.25, 1.4, -.3, .25, 1.9, .3], .0055, 2500),
    skin: mesh((x, y, z) => len(x, max(0, abs(y - 1.52) - .06), z + .045) - .062, B, .01, 600) };
  save('rider', [m]);
}

// ------------------------------------------------------------------ parked cars
function car(name, side, plan, o) {
  const S = poly2(spline(side)), P = poly2([...plan, ...plan.map(([z, w]) => [z, -w]).reverse()]);
  const [fz, rz] = o.axles, R = o.r, W = o.w;
  const arch = (y, z) => min(len(y - R, z - fz), len(y - R, z - rz)) - R - .045;
  const body = (x, y, z) => {
    const tum = max(0, y - o.belt) * o.tumble, X = abs(x) + tum + .10 * max(0, .5 - y) * max(0, .5 - y);
    let d = smax(S(z, y), P(z, X), .10);
    d += .010 * Math.exp(-(((y - o.belt + .14) / .022) ** 2)) * (abs(x) > W * .8 ? 1 : 0);                  // shoulder crease
    d += .008 * Math.exp(-(((y - .42) / .05) ** 2)) * (abs(x) > W * .8 ? 1 : 0);
    d = smax(d, -max(arch(y, z), W - .27 - abs(x)), .02);
    return d;
  };
  const b = [-W - .1, .05, side.reduce((a, p) => min(a, p[0]), 9) - .1, W + .1, o.h + .1, side.reduce((a, p) => max(a, p[0]), -9) + .1];
  const under = (x, y, z) => min(max(arch(y, z), abs(x) - W + .06, W - .29 - abs(x)) < 0 ? 1 : 1, box(x, y - .24, z - (fz + rz) / 2, W - .13, .06, (b[5] - b[2]) / 2 - .35, .05),
    box(x, y - R - .05, z - fz, W - .30, R, R + .05, .05), box(x, y - R - .05, z - rz, W - .30, R, R + .05, .05));
  const wheel = g => (x, y, z) => { let d = 9; for (const wz of [fz, rz]) d = min(d, g(abs(x) - (W - .125), y - R, z - wz)); return d; };
  const bs = [-W - .1, 0, rz - .45, W + .1, .8, fz + .45];
  const tire = wheel((x, y, z) => { const r = len(y, z); return smax(smax(r - R, abs(x) - .10, .035), -(r - R * .68), .01); });
  const rim = wheel((x, y, z) => { const r = len(y, z), a = Math.atan2(y, z), n = o.spokes, s = abs((((a / 6.2832 * n) % 1) + 1) % 1 - .5) / n * 6.2832 * r;
    const dish = x - .075 + .05 * r / R; return min(smax(abs(r - R * .665) - .014, abs(x) - .095, .01), smax(max(s - .030 + .02 * r, r - R * .67), abs(dish) - .016, .012), smax(r - .055, abs(dish) - .022, .01), smax(r - R * .5, abs(x + .03) - .01, .01)); });
  const mir = (x, y, z) => min(ellipsoid(abs(x) - W - .055, y - o.belt - .07, z - o.mz, .085, .062, .055), seg(abs(x), y, z, [W - .06, o.belt + .0, o.mz], [W + .02, o.belt + .05, o.mz], .022));
  const trim = (x, y, z) => { let d = 9; for (const hz of o.handles) d = min(d, box(abs(x) - W + .012, y - o.belt + .105, z - hz, .02, .013, .085, .01)); return min(d, box(x, y - .2, z - (fz + rz) / 2, W - .05, .02, (fz - rz) / 2 - R - .04, .01)); };
  const front = b[5] - .1, back = b[2] + .1;
  const plate = (x, y, z) => min(box(x, y - .42, z - front - .004, .26, .055, .014, .004), box(x, y - o.plateY, z - back + .004, .26, .055, .02, .004));
  const m = { body: mesh(body, b, .02, 26000), under: mesh(under, b, .03, 1500), tire: mesh(tire, bs, .014, 7000), rim: mesh(rim, bs, .011, 16000),
    mirror: mesh(mir, [-W - .2, .6, o.mz - .2, W + .2, 1.4, o.mz + .2], .009, 2500), trim: mesh(trim, b, .012, 2500), plate: mesh(plate, [b[0], .3, b[2] - .05, b[3], 1.1, b[5] + .05], .01, 400) };
  save(name, [m, lod(m, .13), { body: simplify(m.body, 900), tire: simplify(m.tire, 260) }]);
}
const only = process.argv[2];
if (!only || only === 'scooter') scooter();
if (!only || only === 'rider') rider();
if (!only || only === 'hatch') car('hatch', [[-1.98, .32], [-2.0, .62], [-1.93, .98], [-1.72, 1.30], [-1.35, 1.44], [-.5, 1.50], [.12, 1.46], [.62, 1.20], [1.02, .97], [1.55, .87], [1.88, .72], [1.97, .50], [1.90, .26], [1.4, .20], [-1.5, .20]],
  [[-2.0, .66], [-1.8, .80], [-1.2, .86], [.9, .86], [1.5, .82], [1.8, .72], [1.98, .52]], { axles: [1.22, -1.28], r: .31, w: .86, h: 1.52, belt: .93, tumble: .30, spokes: 10, mz: .62, handles: [-.18, -.98], plateY: .80 });
if (!only || only === 'sedan') car('sedan', [[-2.32, .34], [-2.34, .66], [-2.25, .98], [-1.75, 1.05], [-1.15, 1.32], [-.55, 1.44], [.05, 1.43], [.62, 1.18], [1.05, .96], [1.75, .84], [2.12, .68], [2.2, .48], [2.12, .26], [1.6, .19], [-1.8, .19]],
  [[-2.34, .68], [-2.1, .82], [-1.4, .90], [1.0, .90], [1.7, .85], [2.05, .72], [2.22, .50]], { axles: [1.36, -1.36], r: .325, w: .90, h: 1.46, belt: .92, tumble: .34, spokes: 5, mz: .62, handles: [-.12, -1.02], plateY: .74 });
if (!only || only === 'suv') car('suv', [[-2.16, .40], [-2.19, .75], [-2.12, 1.12], [-1.95, 1.50], [-1.55, 1.64], [-.5, 1.69], [.10, 1.64], [.60, 1.36], [.98, 1.12], [1.62, 1.03], [2.02, .86], [2.12, .60], [2.05, .34], [1.5, .27], [-1.7, .27]],
  [[-2.19, .72], [-2.0, .86], [-1.4, .93], [1.0, .93], [1.6, .89], [1.95, .78], [2.14, .58]], { axles: [1.30, -1.32], r: .36, w: .93, h: 1.71, belt: 1.08, tumble: .27, spokes: 7, mz: .60, handles: [-.16, -1.04], plateY: .90 });
