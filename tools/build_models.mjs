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
if (want('hatch')) car('hatch', { w: .865, h: 1.47, r: .312, belt: .955, sh: .80, axles: [1.24, -1.26], spokes: 5, twin: 1, bow: .20, bump: .52, in0: .045, in1: .215, mid: -.35, mz: .56, fin: .42, handles: [-.20, -1.02], py: .74, fp: .43, grille: [.46, .335, .085], fog: [.66, .345], wiper: [.985, .945],
  low: [[1.80, .20], [1.90, .30], [1.955, .46], [1.935, .62], [1.80, .755], [1.40, .875], [.98, .965], [.4, .96], [-1.2, 1.0], [-1.72, 1.01], [-1.93, .95], [-1.975, .80], [-1.985, .56], [-1.95, .38], [-1.84, .25], [-1.2, .20], [1.0, .19]], cab: [[1.10, .86], [.98, .955], [.62, 1.20], [.24, 1.405], [-.15, 1.465], [-.8, 1.455], [-1.42, 1.385], [-1.66, 1.28], [-1.90, .985], [-1.88, .86], [-.4, .80]], plan: [[-1.99, .70], [-1.80, .81], [-1.35, .857], [-.3, .865], [.9, .862], [1.45, .835], [1.78, .755], [1.96, .60]] });
if (want('sedan')) car('sedan', { w: .905, h: 1.44, r: .328, belt: .955, sh: .80, axles: [1.40, -1.36], spokes: 7, bow: .17, bump: .52, in0: .05, in1: .235, mid: -.35, mz: .62, fin: 1.35, handles: [-.16, -1.02], py: .78, fp: .42, grille: [.50, .325, .085], fog: [.70, .335], wiper: [.985, 1.005],
  low: [[2.02, .19], [2.13, .29], [2.19, .45], [2.17, .61], [2.03, .735], [1.55, .86], [1.05, .955], [.4, .96], [-1.2, .985], [-1.75, 1.005], [-2.18, .985], [-2.31, .92], [-2.335, .72], [-2.33, .52], [-2.28, .33], [-2.12, .23], [-1.4, .19], [1.1, .18]], cab: [[1.18, .86], [1.05, .95], [.66, 1.19], [.24, 1.375], [-.2, 1.435], [-.75, 1.42], [-1.22, 1.32], [-1.62, 1.13], [-1.92, .985], [-1.88, .86], [-.4, .80]], plan: [[-2.34, .74], [-2.15, .835], [-1.5, .893], [-.3, .905], [1.0, .90], [1.60, .868], [1.98, .775], [2.20, .60]] });
if (want('suv')) car('suv', { w: .935, h: 1.64, r: .352, belt: 1.075, sh: .92, axles: [1.32, -1.32], spokes: 5, bow: .16, bump: .60, in0: .045, in1: .205, mid: -.45, mz: .58, fin: .40, handles: [-.18, -1.02], py: .88, fp: .50, grille: [.50, .385, .085], fog: [.72, .40], wiper: [1.105, .945], rails: 1,
  low: [[1.92, .25], [2.02, .36], [2.075, .54], [2.06, .74], [1.95, .885], [1.50, 1.0], [.98, 1.085], [.4, 1.08], [-1.2, 1.11], [-1.85, 1.115], [-2.05, 1.05], [-2.10, .84], [-2.11, .60], [-2.07, .42], [-1.96, .30], [-1.3, .25], [1.0, .24]], cab: [[1.10, .97], [.98, 1.075], [.62, 1.34], [.26, 1.555], [-.15, 1.63], [-.9, 1.625], [-1.62, 1.565], [-1.86, 1.42], [-2.03, 1.09], [-2.0, .96], [-.4, .90]], plan: [[-2.12, .775], [-1.92, .885], [-1.4, .927], [-.3, .935], [.95, .932], [1.52, .905], [1.88, .82], [2.08, .665]] });
