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

// ------------------------------------------------------------------ cloth helpers
const gauss = (v, w) => Math.exp(-(v / w) * (v / w));
/** gathered folds that run around a limb a->b and bunch up near the joint at parameter j */
const gather = (x, y, z, a, b, j, amp, n) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / L; return amp * gauss(t - j, .30) * sin(t * n + 2.2 * noise(x * 14, y * 14, z * 14) + 4 * noise(x * 5 + 3, y * 5, z * 5)); };

// ------------------------------------------------------------------ rider (seated, hands on the grips)
function rider() {
  const B = [-.5, .2, -.55, .5, 1.85, .62], H = .0075, wr = (x, y, z, a, f) => a * (noise(x * f, y * f * 1.5, z * f) + .5 * noise(x * f * 2.2 + 9, y * f * 3.1, z * f * 2.2));
  const hip = [.082, .865, -.17], knee = [.172, .815, .255], ank = [.125, .43, .175];
  const legs = (x, y, z) => { const X = abs(x);
    let d = seg(X, y, z, hip, knee, .096, .067);
    d = smin(d, seg(X, y, z, knee, ank, .068, .050), .03);
    d = smin(d, seg(X, y, z, [.150, .60, .19], [.140, .50, .165], .062, .058), .05);                            // calf
    d = smin(d, ellipsoid(x, y - .885, z + .20, .180, .108, .135), .06);
    d += gather(X, y, z, hip, knee, .95, .0065, 34) + gather(X, y, z, hip, knee, .05, .007, 26) + gather(X, y, z, knee, ank, .08, .007, 30) + gather(X, y, z, knee, ank, 1.0, .010, 38);
    d = smax(d, -(len(X - .148, y - .885 - .02, z - .06) - .0), .001);
    d = min(d, abs(seg(X, y, z, [.128, .455, .18], [.125, .40, .178], .060, .066)) - .004 + (y < .398 ? 1 : 0));    // open trouser cuff
    return d + wr(x, y, z, .0035, 13); };
  // padded courier jacket: quilted body, dropped shoulders, stand collar
  const sh = [.172, 1.375, -.095], el = [.318, 1.165, .02], wri = [.318, 1.082, .272];
  const torso = (x, y, z) => { const t = clamp((y - .88) / .55, 0, 1), cz = -.195 + .11 * t, X = abs(x);
    let d = ellipsoid(x, y - 1.10, z - cz, .190 + .018 * t, .34, .142);
    d = smin(d, ellipsoid(x, y - 1.315, z + .088, .212, .115, .122), .10);
    d = smin(d, box(x, y - .93, z + .195, .172, .055, .125, .05), .05);
    d = smin(d, seg(X, y, z, [.05, 1.42, -.07], sh, .075, .074), .06);                                       // trapezius
    d -= .007 * (1 - Math.min(1, abs(((y * 13.5 + .1) % 1) - .5) < .06 ? 1 : 0)) * 0;
    return d; };
  const arms = (x, y, z) => { const X = abs(x); let d = seg(X, y, z, sh, el, .078, .062); d = smin(d, seg(X, y, z, el, wri, .061, .044), .028); return d + gather(X, y, z, sh, el, .92, .0085, 26) + gather(X, y, z, el, wri, .10, .0085, 30) + gather(X, y, z, el, wri, .95, .006, 44) + gather(X, y, z, sh, el, .02, .006, 18); };
  const jacket = (x, y, z) => { const X = abs(x); let d = torso(x, y, z);
    const q = ((y * 12 + 3 * x * x + .35) % 1 + 1) % 1, front = clamp((1.36 - y) * 8, 0, 1) * clamp((y - .95) * 20, 0, 1);
    d += .0065 * gauss(q - .5, .10) * front - .003 * front;                                                    // quilting channels
    d += .008 * gauss(y - (1.01 + .02 * sin(X * 22)), .018) - .006 * gauss(y - .975, .02) + .006 * gauss(y - 1.05 - .3 * X * X, .02);   // folds over the belt
    d = smin(d, arms(x, y, z), .035);
    d = smin(d, max(abs(len(x, z + .058) - .083) - .013, abs(y - 1.462 - .10 * (z + .05)) - .05) - .006, .018);  // collar, open at the throat
    d = smin(d, box(x, y - .888, z + .195, .168, .017, .122, .016), .004);                                    // knitted hem
    if (z > -.1) d = min(d, box(x, y - 1.18, z - (-.052 + .045 * clamp((1.40 - y) / .4, 0, 1)) - .0, .006, .26, .012, .004) + (abs(d) > .012 ? .5 : 0));
    d += .0025 * sin(y * 900) * 0;
    return d + wr(x, y, z, .0045, 12); };
  const cuff = (x, y, z) => { const X = abs(x); return seg(X, y, z, [.318, 1.080, .262], [.318, 1.074, .296], .042, .040) + .0016 * sin(Math.atan2(X - .318, y - 1.078) * 26); };
  const shoes = (x, y, z) => { const X = abs(x) - .118; let d = smin(ellipsoid(X, y - .372, z - .285, .046, .043, .118), seg(X, y, z, [0, .372, .205], [0, .445, .172], .046, .050), .05);
    d += .003 * gauss(z - .235 - .02 * sin(X * 60), .006) + (z > .20 && z < .32 && y > .385 ? .0035 * sin(z * 260) * gauss(X, .02) : 0); return max(d, .332 - y); };
  const sole = (x, y, z) => { const X = abs(x) - .118; return smax(smin(ellipsoid(X, y - .335, z - .30, .052, .07, .118), ellipsoid(X, y - .335, z - .205, .046, .07, .085), .04), abs(y - .3385) - .015, .008) + .0012 * sin(z * 420); };
  const gloves = (x, y, z) => { const X = abs(x) - .318, by = y - 1.066, bz = z - .332;
    let d = smin(ellipsoid(X + .002, by - .017, bz + .022, .044, .026, .042), seg(X, y, z, [0, 1.080, .312], [0, 1.079, .286], .030, .034), .03);
    for (let i = 0; i < 4; i++) { const u = -.031 + i * .0205; d = smin(d, seg(X - u, by, bz, [0, .024, .006], [0, .012, .031], .0112, .0105), .005); d = smin(d, seg(X - u, by, bz, [0, .012, .031], [0, -.017, .020], .0105, .0095), .003); d = smin(d, len(X - u, by - .028, bz - .001) - .0125, .006); }
    d = smin(d, seg(X, by, bz, [-.038, .008, -.012], [-.046, -.010, .010], .0125), .012); return smin(d, seg(X, by, bz, [-.046, -.010, .010], [-.034, -.020, .026], .0112), .006) ; };
  // full-face helmet, a hand lower than before so the chin bar meets the collar
  const hy = 1.600, hz = -.015;
  const shell0 = (x, y, z) => { const Y = y - hy, Z = z - hz; let d = ellipsoid(x, Y - .004, Z + .008, .127, .142, .152);
    d = smin(d, smax(ellipsoid(x, Y + .055, Z - .050, .100, .070, .118), abs(x) - .092, .03), .05);               // chin bar
    d = smin(d, ellipsoid(x, Y + .045, Z + .072, .108, .085, .080), .06);                                       // neck roll
    return smax(d, -(Y + .118 + .16 * (Z + .02)), .022); };
  const eye = (x, y, z) => { const Y = y - hy - .010, Z = z - hz; return smax(smax(Y - .052 + .35 * max(0, .06 - Z), -(Y + .050) + .10 * max(0, .06 - Z), .025), .012 - Z, .02); };
  const helmet = (x, y, z) => { const Y = y - hy, Z = z - hz; let d = smax(shell0(x, y, z), -eye(x, y, z), .008);
    d = smax(d, -box(abs(x) - .034, Y - .112, Z - .070, .014, .02, .018, .006), .006);                          // brow vents
    d = smax(d, -box(x, Y + .068, Z - .165, .030, .0075, .02, .004), .004);
    return min(d, smax(shell0(x, y, z) - .0035, abs(Y + .098 + .16 * (Z + .02)) - .006, .003)); };
  const visor = (x, y, z) => { const Y = y - hy, Z = z - hz; return min(max(shell0(x, y, z) - .0015, eye(x, y, z) + .003), max(shell0(x, y, z) - .007, len(Y - .006, Z - .020) - .021)); };
  const lining = (x, y, z) => max(shell0(x, y, z) + .012, -shell0(x, y + .02, z) - .05);
  const strip = (x, y, z) => { const X = abs(x), j = jacket(x, y, z) - .0022, onArm = arms(x, y, z) < torso(x, y, z) - .004, d = [wri[0] - el[0], wri[1] - el[1], wri[2] - el[2]], t = ((X - el[0]) * d[0] + (y - el[1]) * d[1] + (z - el[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), e = [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]], u = ((X - sh[0]) * e[0] + (y - sh[1]) * e[1] + (z - sh[2]) * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2);
    return max(j, onArm ? min(abs(t - .55) * .26 - .018, abs(u - .55) * .27 - .018) : abs(y - 1.115 - .12 * x * x) - .021); };
  const hb = [-.2, 1.42, -.22, .2, 1.8, .2];
  const m = { denim: mesh(legs, B, H, 18000), jacket: mesh(jacket, B, .0065, 34000), cuff: mesh(cuff, B, .006, 2400), reflect: mesh(strip, B, .0055, 7000), shoe: mesh(shoes, B, .0055, 5000), sole: mesh(sole, B, .0055, 3000),
    glove: mesh(gloves, B, .0042, 14000), helmet: mesh(helmet, hb, .0042, 16000), visor: mesh(visor, hb, .0045, 4000), lining: mesh(lining, hb, .008, 1500),
    skin: mesh((x, y, z) => seg(x, y, z, [0, 1.42, -.06], [0, 1.52, -.035], .056, .058), B, .009, 600) };
  save('rider', [m]);
}

// ------------------------------------------------------------------ people on the pavement, standing; the walk is animated on the GPU
function person(name, o) {
  const B = [-.42, -.02, -.30, .42, 1.86, .34], H = .0105, s = o.sh ?? .19, hipW = o.hip ?? .15, fold = (x, y, z, a, f) => a * (noise(x * f, y * f * 1.4, z * f) + .5 * noise(x * f * 2.3, y * f * 3, z * f * 2.3));
  const leg = (x, y, z, k = 0) => { const X = abs(x); let d = seg(X, y, z, [.088, .90, 0], [.096, .50, .012], .080 + k, .056 + k); d = smin(d, seg(X, y, z, [.096, .50, .012], [.100, .10, -.012], .054 + k, .038 + k * 1.5), .03); return smin(d, ellipsoid(x, y - .93, z + .005, hipW, .10, .105), .06); };
  const top = (x, y, z, k = 0) => { let d = ellipsoid(x, y - 1.17, z, s - .022 + k, .32, .108 + k); d = smin(d, ellipsoid(x, y - 1.335, z + .005, s - .018 + k, .085, .092 + k), .09); if (o.bust) d = smin(d, ellipsoid(abs(x) - .068, y - 1.26, z - .075, .062, .062, .05), .05); return smin(d, seg(abs(x), y, z, [.025, 1.452, -.012], [s - .030, 1.392, -.012], .046, .046 + k), .06); };
  const arm = (x, y, z, k = 0) => { const X = abs(x); return smin(seg(X, y, z, [s - .006, 1.368, -.012], [s + .046, 1.12, -.020], .044 + k, .037 + k), seg(X, y, z, [s + .046, 1.12, -.020], [s + .050, .895, .045], .035 + k, .025 + k), .02); };
  const upper = (x, y, z) => { let d = smin(top(x, y, z, o.coat ? .018 : .004), arm(x, y, z, o.coat ? .012 : .006), .03); const hem = o.coat ? .855 : .93; if (o.coat) d = smin(d, smax(ellipsoid(x, y - .95, z, .175, .34, .125), abs(y - .92) - .19, .02), .05); if (o.hood) d = smin(d, ellipsoid(x, y - 1.45, z + .09, .10, .07, .06), .04); d = smin(d, max(len(x, z) - .068, abs(y - 1.465) - .025), .02); return smax(d, hem - y, .01) + fold(x, y, z, .006, 9) + .004 * sin(y * 46 + x * 20) * gauss(y - 1.0, .06); };
  const lower = o.dress ? (x, y, z) => { const t = clamp((1.02 - y) / .5, 0, 1); return smax(len(x * .92, z * 1.15) - (.135 + .12 * t) + .010 * sin(Math.atan2(x, z) * 9 + noise(x * 5, y * 3, z * 5) * 2) * t, abs(y - .79) - .235, .01); } : (x, y, z) => smax(smax(leg(x, y, z, .008), y - 1.0, .02), (o.shorts ? .50 : .075) - y, .01) + fold(x, y, z, .005, 11) + .004 * sin(y * 70) * gauss(y - .14, .07);
  const head = (x, y, z) => { let d = ellipsoid(x, y - 1.665, z - .004, .074, .098, .090); d = smin(d, ellipsoid(x, y - 1.600, z - .030, .054, .052, .058), .04); d = smin(d, ellipsoid(x, y - 1.645, z - .096, .0125, .022, .018), .014); d = smin(d, ellipsoid(x, y - 1.602, z - .086, .024, .010, .010), .012); d = smax(d, -ellipsoid(abs(x) - .030, y - 1.672, z - .100, .017, .011, .014), .014); d = smin(d, ellipsoid(abs(x) - .076, y - 1.655, z + .004, .010, .028, .018), .006); return smin(d, seg(x, y, z, [0, 1.44, -.012], [0, 1.60, -.004], .050, .048), .02); };
  const hands = (x, y, z) => { const X = abs(x); let d = ellipsoid(X - s - .055, y - .845, z - .060, .017, .046, .030); d = smin(d, seg(X, y, z, [s + .049, .945, .032], [s + .054, .86, .056], .024, .019), .012); d = smin(d, seg(X, y, z, [s + .058, .82, .066], [s + .050, .755, .080], .017, .010), .015); return smin(d, seg(X, y, z, [s + .056, .86, .076], [s + .044, .815, .098], .010, .008), .010); };
  const shin = (x, y, z) => smax(leg(x, y, z, -.006), y - (o.dress ? .75 : .53), .01);
  const skin = (x, y, z) => { let d = min(head(x, y, z), hands(x, y, z)); if (o.dress || o.shorts) d = min(d, shin(x, y, z)); if (o.tee) d = min(d, arm(x, y, z, 0)); return d; };
  const cap = (x, y, z) => ellipsoid(x, y - 1.690, z + .010, .083, .092, .100), face = (x, y, z) => { const t = clamp((y - 1.688) / .052, 0, 1); return z - .004 - .092 * t * t * (3 - 2 * t) + .25 * abs(x) * t; };
  const strands = (x, y, z) => .0035 * sin(Math.atan2(x, z + .02) * 34 + 5 * noise(x * 20, y * 7, z * 20));
  const hair = { short: (x, y, z) => smax(smax(cap(x, y, z), face(x, y, z), .015), 1.628 - y + .3 * max(0, z), .02) + strands(x, y, z), long: (x, y, z) => smin(smax(cap(x, y, z) - .006, face(x, y, z), .015), smax(ellipsoid(x, y - 1.55, z + .055, .098, .175, .058), -(cap(x, y, z) + .02), .01), .04) + strands(x, y, z) * 1.6, bun: (x, y, z) => smin(smax(smax(cap(x, y, z), face(x, y, z), .015), 1.62 - y, .02), len(x, y - 1.765, z + .085) - .040, .012) + strands(x, y, z), cap: (x, y, z) => min(smax(smax(cap(x, y, z) - .008, 1.688 - y, .006), -1, .01), smax(ellipsoid(x, y - 1.692, z - .105, .072, .016, .070), .04 - z, .006)) }[o.hair];
  const shoe = (x, y, z) => { const X = abs(x) - .102; return smax(smin(ellipsoid(X, y - .045, z - .055, .044, .050, .115), seg(X, y, z, [0, .05, -.03], [0, .11, -.018], .042, .040), .04), .004 - y, .006); };
  const bag = o.bag ? (x, y, z) => min(box(x - s - .085, y - .86, z + .02, .035, .13, .16, .03), seg(x, y, z, [s - .045, 1.452, .02], [s + .075, .98, .06], .008), seg(x, y, z, [s - .045, 1.452, .02], [s - .04, 1.42, -.085], .008), seg(x, y, z, [s - .04, 1.42, -.085], [s + .075, .98, -.08], .008)) : null, pack = o.pack ? (x, y, z) => box(x, y - 1.20, z + .19, .14, .20, .065, .05) : null;
  const m = { top: mesh((x, y, z) => o.tee ? smax(upper(x, y, z), 1.20 - y + (abs(x) < s + .01 ? -9 : 0), .008) : upper(x, y, z), B, H, 5200), bottom: mesh(lower, B, H, 3000), skin: mesh(skin, B, .0085, 5200), hair: mesh(hair, [-.16, 1.3, -.2, .16, 1.86, .22], .0085, 2200), shoe: mesh(shoe, B, .009, 900) };
  const x = bag ?? pack; if (x) m.bag = mesh(x, [-.5, .6, -.35, .5, 1.6, .3], .011, 1100); save(name, [m, lod(m, .13)]);
}

// ------------------------------------------------------------------ cars
const curve = pts => { const p = spline(pts, false, 10).sort((a, b) => a[0] - b[0]); p.push(pts.reduce((a, b) => a[0] > b[0] ? a : b).slice(0, 2)); return v => { if (v <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (v <= p[i][0]) { const t = (v - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1); return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t; } return p.at(-1)[1]; }; };
function car(name, o) {
  const low = poly2(spline(o.low)), cab = poly2(spline(o.cab)), W = o.w, R = o.r, [fz, rz] = o.axles, plan = curve(o.plan), F = Math.max(...o.low.map(p => p[0])), K = Math.min(...o.low.map(p => p[0]));
  const arch = (y, z) => min(len(y - R, z - fz), len(y - R, z - rz));
  const half = (y, z) => { const r = arch(y, z); let h = plan(z); h -= .42 * max(0, .46 - y) ** 2 + .16 * max(0, y - o.sh) + .55 * max(0, y - o.sh) ** 2;                       // sill tuck, shoulder roll-in
    h -= .020 * gauss(y - (o.sh - .23), .115) * clamp((fz - z) * 3, 0, 1) * clamp((z - rz) * 3, 0, 1);                  // hollow door skin
    h += .010 * gauss(y - o.sh + .012, .020) + .024 * gauss(r - R - .062, .050) * (y > R * .3 ? 1 : .3); return h; };
  const lower = (x, y, z) => { const X = abs(x), bow = x * x * o.bow; let d = smax(low(z > 0 ? z + bow : z - bow * .55, y), X - half(y, z), .055);
    d = smax(d, -box(x, y - o.grille[1], z - F + bow, o.grille[0], o.grille[2], .055, .02), .012);                      // lower intake
    d = smax(d, -box(X - o.fog[0], y - o.fog[1], z - F + bow, .085, .045, .06, .02), .012);
    d = smax(d, -box(x, y - o.py, z - K, .275, .072, .022, .012), .008);                                             // number-plate recess
    d -= .010 * gauss(y - o.bump, .05) * clamp((K + .35 - z) * 5, 0, 1);
    d += .006 * gauss(X - W * .62, .03) * clamp((z - .95) * 3, 0, 1) * (y > .7 ? 1 : 0);                              // bonnet creases
    return smax(d, -max(arch(y, z) - R - .042, W - .27 - X), .010); };
  const cabin = (x, y, z) => { const X = abs(x), t = clamp((y - o.belt) / (o.h - o.belt), 0, 1.1), zc = z - o.mid, wrapz = x * x * .20; return smax(cab(zc > 0 ? z + wrapz : z - wrapz * .8, y), X - (W - o.in0 - (o.in1 - o.in0) * t - .05 * t * t - .035 * (zc / 1.2) ** 2), .075); };
  const body = (x, y, z) => { let d = smin(lower(x, y, z), cabin(x, y, z), .030); if (o.rails) d = min(d, seg(abs(x), y, z, [W - o.in1 - .10, o.h - .012, .10], [W - o.in1 - .10, o.h - .028, -1.45], .016)); return d; };
  const b = [-W - .08, .08, K - .08, W + .08, o.h + .08, F + .08], bs = [-W - .06, 0, rz - R - .06, W + .06, 2 * R + .08, fz + R + .06];
  const under = (x, y, z) => min(box(x, y - .27, z - (fz + rz) / 2, W - .16, .075, (F - K) / 2 - .28, .05), smax(max(len(y - R, z - fz) - R - .055, abs(x) - W + .10), W - .34 - abs(x), .02) < 0 && 0 ? 1 : 1, box(x, y - R - .06, z - fz, W - .29, R, R + .08, .06), box(x, y - R - .06, z - rz, W - .29, R, R + .08, .06),
    box(x, y - .175, z - F + x * x * o.bow + .13, W - .22, .016, .10, .01));                                         // front splitter
  const wheel = g => (x, y, z) => { let d = 9; for (const wz of [fz, rz]) d = min(d, g(abs(x) - (W - .118), y - R, z - wz)); return d; };
  const tire = wheel((x, y, z) => { const r = len(y, z), a = Math.atan2(y, z); let d = smax(smax(r - R, abs(x) - .102, .030), -(r - R * .665), .012); if (r > R - .02) d += .0045 * gauss(abs(x) - .034, .008); return d + .0022 * gauss(r - R * .84, .008) - .002 * gauss(r - R * .74, .01); });
  const N = o.spokes, tw = o.twin ?? 0;
  const rim = wheel((x, y, z) => { const r = len(y, z), a = Math.atan2(y, z), q = (((a / 6.2832 * N) % 1) + 1) % 1 - .5, arc = abs(q) / N * 6.2832 * r, sp = tw ? abs(arc - (.030 + .035 * r / R)) - .016 : arc - .034 + .030 * r / R, dish = x - .066 + .10 * (r / R - .25) ** 2;
    let d = smax(abs(r - R * .655) - .013, abs(x) - .092, .008); d = min(d, smax(smax(sp, r - R * .655, .006), abs(dish) - .013 - .008 * (1 - r / R), .010)); d = smin(d, smax(r - .058, abs(x - .058) - .020, .010), .014); for (let i = 0; i < 5; i++) d = smax(d, -(len(y - .036 * cos(i * 1.2566), z - .036 * sin(i * 1.2566), (x - .080) * .6) - .0085), .003); return d; });
  const disc = wheel((x, y, z) => { const r = len(y, z); return min(max(abs(x - .006) - .010, r - R * .52, R * .20 - r), max(abs(x - .014) - .030, abs(r - R * .43) - R * .10, .7 - abs(Math.atan2(z, y) - 1.2) < 0 ? 1 : -1)); });
  const mirror = (x, y, z) => { const X = abs(x), mx = X - W - .085, my = y - o.belt - .085, mz = z - o.mz; let d = smax(ellipsoid(mx, my, mz + .015, .100, .072, .095), -(mz + .030), .012); d = smin(d, seg(X, y, z, [W - .045, o.belt + .035, o.mz + .02], [W + .03, o.belt + .045, o.mz + .01], .020), .02);
    for (const hz of o.handles) d = min(d, box(X - half(o.belt - .105, hz) - .010, y - o.belt + .105, z - hz, .010, .011, .080, .009)); return d; };
  const trim = (x, y, z) => { const X = abs(x); let d = box(X - W + .035, y - .235, z - (fz + rz) / 2, .035, .032, (fz - rz) / 2 - R - .07, .018);                                   // sill
    d = min(d, max(lower(x, y, z) - .004, abs(y - .245) - .055, z > K + .5 ? 1 : -1)); const wy = o.wiper; d = min(d, seg(x, y, z, [-.08, wy[0], wy[1]], [.46, wy[0] + .045, wy[1] - .09], .008), seg(x, y, z, [-.55, wy[0] - .01, wy[1] - .02], [-.02, wy[0] + .05, wy[1] - .085], .008)); return d; };
  const pf = z0 => (x, y, z) => box(x, y, z - z0, .26, .055, .009, .004);
  const plate = (x, y, z) => min(pf(F + .006)(x, y - o.fp, z), pf(K + .010)(x, y - o.py, z));
  const m = { body: mesh(body, b, .0165, 36000), under: mesh(under, b, .03, 1400), tire: mesh(tire, bs, .0105, 12000), rim: mesh(rim, bs, .0082, 22000), disc: mesh(disc, bs, .014, 3000),
    mirror: mesh(mirror, [-W - .24, o.belt - .2, rz, W + .24, o.belt + .25, o.mz + .2], .009, 3800), trim: mesh(trim, b, .0125, 3600), plate: mesh(plate, [-.35, .2, K - .06, .35, 1.2, F + .06], .010, 500) };
  save(name, [m, lod(m, .13), { body: simplify(m.body, 900), tire: simplify(m.tire, 260) }]);
}

// ------------------------------------------------------------------ city bus, 12 m low floor
function bus() {
  const W = 1.275, L = 6, H = 3.02, R = .48, ax = [3.35, -2.55], b = [-1.45, .1, -6.15, 1.45, 3.25, 6.15];
  const arch = (y, z) => min(len(y - R, z - ax[0]), len(y - R, z - ax[1])) - R - .07;
  const body = (x, y, z) => { const bow = x * x * .10; let d = box(x, y - (H + .28) / 2, z > 0 ? z + bow : z, W, (H - .28) / 2, L - (z > 0 ? .10 * max(0, y - 1.1) : .03 * max(0, y - 1.1)), .11); d = smin(d, box(x, y - H + .02, z + 1.2, .86, .13, 2.0, .08), .05); d = smax(d, -max(arch(y, z), W - .42 - abs(x)), .015); return d; };
  const wheel = g => (x, y, z) => { let d = 9; for (const wz of ax) d = min(d, g(abs(x) - W + .17, y - R, z - wz)); return d; }, bs = [-1.4, 0, -3.2, 1.4, 1.1, 4];
  const m = { body: mesh(body, b, .036, 16000), under: mesh((x, y, z) => min(box(x, y - .34, z, W - .1, .10, L - .3, .05), box(x, y - .62, z - ax[0], W - .43, .5, .62, .1), box(x, y - .62, z - ax[1], W - .43, .5, .62, .1)), b, .06, 900),
    tire: mesh(wheel((x, y, z) => { const r = len(y, z); return smax(smax(r - R, abs(x) - .14, .04), -(r - R * .60), .01); }), bs, .02, 4000), rim: mesh(wheel((x, y, z) => { const r = len(y, z); let d = min(smax(abs(r - R * .59) - .018, abs(x) - .12, .01), smax(r - R * .6, abs(x - .03 + .16 * gauss(r - .20, .09)) - .014, .01), smax(r - .10, abs(x - .07) - .06, .02)); for (let i = 0; i < 10; i++) d = min(d, len(y - .165 * cos(i * .628), z - .165 * sin(i * .628), max(0, abs(x - .05) - .035)) - .014); return d; }), bs, .014, 7000),
    mirror: mesh((x, y, z) => { const X = abs(x); return min(seg(X, y, z, [1.18, 2.72, 5.72], [1.36, 2.62, 6.02], .025), box(X - 1.36, y - 2.34, z - 6.04, .10, .24, .05, .05)); }, [-1.6, 1.9, 5.4, 1.6, 2.95, 6.3], .018, 1600), plate: mesh((x, y, z) => min(box(x, y - .52, z - 5.86, .26, .055, .02, .004), box(x, y - .62, z + 6.005, .26, .055, .012, .004)), [-.35, .4, -6.1, .35, .75, 6.1], .014, 300) };
  save('bus', [m, lod(m, .2), { body: simplify(m.body, 500), tire: simplify(m.tire, 160) }]);
}
const only = process.argv.slice(2), want = n => !only.length || only.includes(n);
if (want('scooter')) scooter();
if (want('rider')) rider();
if (want('bus')) bus();
if (want('man')) person('man', { sh: .186, hair: 'short', coat: false, hood: true, pack: true });
if (want('coat')) person('coat', { sh: .184, hair: 'cap', coat: true });
if (want('woman')) person('woman', { sh: .150, hip: .150, bust: true, hair: 'long', dress: true, bag: true, coat: false });
if (want('runner')) person('runner', { sh: .152, hip: .146, bust: true, hair: 'bun', tee: true, shorts: true });
if (want('hatch')) car('hatch', { w: .865, h: 1.47, r: .312, belt: .955, sh: .80, axles: [1.24, -1.26], spokes: 5, twin: 1, bow: .20, bump: .52, in0: .045, in1: .215, mid: -.35, mz: .56, fin: .42, handles: [-.20, -1.02], py: .74, fp: .43, grille: [.46, .335, .085], fog: [.66, .345], wiper: [.985, .945],
  low: [[1.80, .20], [1.90, .30], [1.955, .46], [1.935, .62], [1.80, .755], [1.40, .875], [.98, .965], [.4, .96], [-1.2, 1.0], [-1.72, 1.01], [-1.93, .95], [-1.975, .80], [-1.985, .56], [-1.95, .38], [-1.84, .25], [-1.2, .20], [1.0, .19]], cab: [[1.10, .86], [.98, .955], [.62, 1.20], [.24, 1.405], [-.15, 1.465], [-.8, 1.455], [-1.42, 1.385], [-1.66, 1.28], [-1.90, .985], [-1.88, .86], [-.4, .80]], plan: [[-1.99, .70], [-1.80, .81], [-1.35, .857], [-.3, .865], [.9, .862], [1.45, .835], [1.78, .755], [1.96, .60]] });
if (want('sedan')) car('sedan', { w: .905, h: 1.44, r: .328, belt: .955, sh: .80, axles: [1.40, -1.36], spokes: 7, bow: .17, bump: .52, in0: .05, in1: .235, mid: -.35, mz: .62, fin: 1.35, handles: [-.16, -1.02], py: .78, fp: .42, grille: [.50, .325, .085], fog: [.70, .335], wiper: [.985, 1.005],
  low: [[2.02, .19], [2.13, .29], [2.19, .45], [2.17, .61], [2.03, .735], [1.55, .86], [1.05, .955], [.4, .96], [-1.2, .985], [-1.75, 1.005], [-2.18, .985], [-2.31, .92], [-2.335, .72], [-2.33, .52], [-2.28, .33], [-2.12, .23], [-1.4, .19], [1.1, .18]], cab: [[1.18, .86], [1.05, .95], [.66, 1.19], [.24, 1.375], [-.2, 1.435], [-.75, 1.42], [-1.22, 1.32], [-1.62, 1.13], [-1.92, .985], [-1.88, .86], [-.4, .80]], plan: [[-2.34, .74], [-2.15, .835], [-1.5, .893], [-.3, .905], [1.0, .90], [1.60, .868], [1.98, .775], [2.20, .60]] });
if (want('suv')) car('suv', { w: .935, h: 1.64, r: .352, belt: 1.075, sh: .92, axles: [1.32, -1.32], spokes: 5, bow: .16, bump: .60, in0: .045, in1: .205, mid: -.45, mz: .58, fin: .40, handles: [-.18, -1.02], py: .88, fp: .50, grille: [.50, .385, .085], fog: [.72, .40], wiper: [1.105, .945], rails: 1,
  low: [[1.92, .25], [2.02, .36], [2.075, .54], [2.06, .74], [1.95, .885], [1.50, 1.0], [.98, 1.085], [.4, 1.08], [-1.2, 1.11], [-1.85, 1.115], [-2.05, 1.05], [-2.10, .84], [-2.11, .60], [-2.07, .42], [-1.96, .30], [-1.3, .25], [1.0, .24]], cab: [[1.10, .97], [.98, 1.075], [.62, 1.34], [.26, 1.555], [-.15, 1.63], [-.9, 1.625], [-1.62, 1.565], [-1.86, 1.42], [-2.03, 1.09], [-2.0, .96], [-.4, .90]], plan: [[-2.12, .775], [-1.92, .885], [-1.4, .927], [-.3, .935], [.95, .932], [1.52, .905], [1.88, .82], [2.08, .665]] });
