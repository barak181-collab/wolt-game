// Every sound that is not an engine, computed once while the game loads: plain arrays, so it can be tested and measured without a browser.
const TAU = Math.PI * 2, RATE = 48000;
const rng = seed => () => (seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 374761393 | 0, (seed >>> 0) / 4294967296);
const make = (sec, ch = 1) => Array.from({ length: ch }, () => new Float32Array(Math.round(sec * RATE)));
/** one-pole low-pass, run in place */
const low = (x, f) => { const k = 1 - Math.exp(-TAU * f / RATE); let y = 0; for (let i = 0; i < x.length; i++) x[i] = y += (x[i] - y) * k; return x; };
const high = (x, f) => { const y = low(x.slice(), f); for (let i = 0; i < x.length; i++) x[i] -= y[i]; return x; };
/** resonant band, rung by whatever is fed to it */
const band = (x, f, q) => { const w = TAU * f / RATE, a = Math.sin(w) / (2 * q), b1 = 2 * Math.cos(w) / (1 + a), b2 = (1 - a) / (1 + a), g = a / (1 + a); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const y = g * (x[i] - x2) + b1 * y1 - b2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; o[i] = y; } return o; };
const add = (o, x, g = 1, at = 0) => { const s = Math.round(at * RATE); for (let i = 0; i < x.length && i + s < o.length; i++) o[i + s] += x[i] * g; return o; };
const white = (sec, r) => make(sec)[0].map(() => r() * 2 - 1);
const level = (chs, peak) => { let m = 0; for (const c of chs) for (const v of c) m = Math.max(m, Math.abs(v)); for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= peak / (m || 1); return chs; };
/** folds the last `fade` seconds over the start, so the loop has no seam */
const seamless = (x, fade = .3) => { const f = Math.round(fade * RATE), n = x.length - f, o = x.slice(0, n); for (let i = 0; i < f; i++) { const t = i / f; o[i] = x[i] * Math.sqrt(t) + x[n + i] * Math.sqrt(1 - t); } return o; };
const wander = (n, r, rate, depth) => { const o = new Float32Array(n), step = RATE / rate; let a = 0, b = r() * 2 - 1; for (let i = 0; i < n; i++) { const t = (i % step) / step; if (i && i % step < 1) { a = b; b = r() * 2 - 1; } o[i] = (a + (b - a) * (3 - 2 * t) * t * t) * depth; } return o; };

/** rubber letting go: a handful of notes that catch and slip, each with its own shake, over the rush of the contact patch */
export function skid(seed = 1) { const r = rng(seed), sec = 2.6, o = make(sec)[0], n = o.length; for (const [f, g] of [[392, .8], [505, 1], [610, .75], [782, .42], [1015, .2]]) { const w = wander(n, r, 9, .035), j = wander(n, r, 70, .014), a = wander(n, r, 13, .45); let p = r(); for (let i = 0; i < n; i++) { p += f * (1 + w[i] + j[i]) / RATE; const s = Math.sin(p * TAU); o[i] += Math.tanh(s * 1.8 + .5 * Math.sin(p * TAU * 2)) * g * (.55 + a[i]) * .3; } } add(o, band(white(sec, r), 640, .8), 1.2); add(o, band(white(sec, r), 240, .9), 1.3); return level([seamless(low(o, 2600))], .8); }
/** the road under four tyres: a deep roll with the grain of the asphalt in it */
export function roll(seed = 2) { const r = rng(seed), sec = 3.3; return level([0, 1].map(() => { const o = low(low(white(sec, r), 150), 190); for (let i = 0; i < o.length; i++) o[i] *= 5; add(o, band(white(sec, r), 330, .8), .55); const g = make(sec)[0]; for (let k = 0; k < 420; k++) g[Math.floor(r() * g.length)] = (r() - .5) * 9; add(o, band(g, 210, 1.4), 1.6); add(o, band(g, 520, 1.6), .5); return seamless(o); }), .8); }
/** water thrown from the tread */
export function spray(seed = 3) { const r = rng(seed), sec = 2.7; return level([0, 1].map(() => { const x = band(white(sec, r), 1500, .5), a = wander(x.length, r, 24, .3); for (let i = 0; i < x.length; i++) x[i] *= .7 + a[i]; return seamless(low(x, 4200)); }), .7); }
/** steady rain, near drops and far hush, different in each ear */
export function rain(seed = 4) { const r = rng(seed), sec = 5.3; return level([0, 1].map(() => { const o = high(low(white(sec, r), 6500), 900); for (let i = 0; i < o.length; i++) o[i] *= .22; for (let k = 0; k < 900; k++) { const f = 900 + r() * r() * 3800, at = Math.floor(r() * (o.length - 900)), g = .05 + .5 * r() ** 4; for (let i = 0; i < 800; i++) o[at + i] += Math.sin(TAU * f * i / RATE * (1 + i * .00012)) * Math.exp(-i / 110) * g; } return seamless(o); }), .7); }
/** drops on the roof and bonnet, heard when the car is quiet */
export function roof(seed = 5) { const r = rng(seed), sec = 4.3; return level([0, 1].map(() => { const x = make(sec)[0], o = make(sec)[0]; for (let k = 0; k < 170; k++) { const at = Math.floor(r() * (x.length - 400)), g = .2 + r() ** 3; for (let i = 0; i < 40; i++) x[at + i] += (r() - .5) * g * (1 - i / 40) * 3; } add(o, band(x, 290, 3), 1.5); add(o, band(x, 540, 4), 1); add(o, band(x, 1150, 3), .5); return seamless(o); }), .7); }
/** air over the body */
export function wind(seed = 6) { const r = rng(seed), sec = 4.3; return level([0, 1].map(() => { const o = low(white(sec, r), 420), a = wander(o.length, r, 3, .35), w = band(white(sec, r), 900, 1.2); for (let i = 0; i < o.length; i++) o[i] = (o[i] * 3 + w[i] * .7) * (.65 + a[i]); return seamless(o); }), .8); }
/** paint and steel along a wall */
export function scrape(seed = 7) { const r = rng(seed), sec = 2.3, x = white(sec, r), a = wander(x.length, r, 38, .8); for (let i = 0; i < x.length; i++) x[i] *= Math.max(0, .35 + a[i]); const o = make(sec)[0]; for (const [f, q, g] of [[185, 5, 1.6], [430, 9, 1], [710, 12, .9], [1240, 14, .6], [2150, 10, .28]]) add(o, band(x, f, q), g * 3); add(o, low(x.slice(), 260), 1.3); return level([seamless(o)], .8); }
/** a hit: the floor drops, panels ring at their own notes, something folds, and in the big ones glass comes down */
export function crash(seed = 8, big = 1) { const r = rng(seed), sec = .7 + big * 1.1; return level([0, 1].map(k => { const o = make(sec)[0], n = o.length; let p = 0; for (let i = 0; i < n; i++) { const t = i / RATE; p += (38 + 62 * Math.exp(-t * 22)) / RATE; o[i] = Math.tanh(Math.sin(p * TAU) * 2.2) * Math.exp(-t * (15 - 5 * big)) * .55; }
  const x = white(sec, r); for (let i = 0; i < n; i++) { const t = i / RATE; let e = Math.exp(-t * 46); for (const [at, g] of [[.045, .7], [.09, .5], [.16, .35]]) if (t > at) e += g * big * Math.exp(-(t - at) * 60); x[i] *= e; } add(o, low(band(x, 520, .6), 2800), 4.4); add(o, low(x.slice(), 900), 1.1);
  for (let m = 0; m < 13; m++) { const f = 128 * (1 + m * .73 + r() * .5) * (1 + k * .004), d = 7 + m * 2.2 + r() * 5, g = .46 / (1 + m * .26); const ph = r() * TAU; for (let i = 0; i < n; i++) { const t = i / RATE; o[i] += Math.sin(TAU * f * t + ph) * Math.exp(-t * d) * g * Math.min(1, i / 60); } }
  if (big > .6) for (let m = 0; m < 34; m++) { const at = Math.floor((.05 + r() * r() * .75) * RATE), f = 2300 + r() * 3600, g = .055 * r(); for (let i = 0; i < 3600 && at + i < n; i++) o[at + i] += Math.sin(TAU * f * i / RATE) * Math.exp(-i / 700) * g; } return o; }), .9); }
/** a bang in the exhaust */
export function pop(seed = 9) { const r = rng(seed), sec = .34, x = white(sec, r), o = make(sec)[0]; let p = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE; p += (58 + 90 * Math.exp(-t * 40)) / RATE; o[i] = Math.tanh(Math.sin(p * TAU) * 2) * Math.exp(-t * 19) * .9; x[i] *= Math.exp(-t * 55) + .3 * Math.exp(-t * 17) * (r() > .985 ? 6 : .4); } add(o, band(x, 300, .7), 5.2); add(o, band(x, 900, 1), 2.0); return level([o], .85); }
/** the lever, the dogs, the driveline taking up */
export function shift(seed = 10) { const r = rng(seed), sec = .22, o = make(sec)[0], x = make(sec)[0]; for (const [at, g] of [[0, .6], [.052, 1]]) for (let i = 0; i < 70; i++) x[Math.floor(at * RATE) + i] += (r() - .5) * g * (1 - i / 70) * 4; add(o, band(x, 95, 2), 3); add(o, band(x, 310, 4), 1.4); add(o, band(x, 1300, 5), .5); return level([o], .7); }
/** far thunder: it arrives in rolls and has lost all its edge */
export function thunder(seed = 11) { const r = rng(seed), sec = 8; const hits = Array.from({ length: 9 }, () => [.2 + r() * 4.2, .25 + r() * .75, .7 + r() * 1.6]); return level([0, 1].map(() => { const x = low(low(white(sec, r), 130), 170); for (let i = 0; i < x.length; i++) { const t = i / RATE; let e = 0; for (const [at, g, d] of hits) if (t > at) e += g * Math.min(1, (t - at) * 9) * Math.exp(-(t - at) * d); x[i] *= e * Math.min(1, (sec - t) * .8); } return x; }), .85); }
/** the answer of a street: slaps off the facades, then a tail that darkens as it dies */
export function street(seed = 12, sec = 1.7, walls = 1) { const r = rng(seed); return [0, 1].map(k => { const o = white(sec, r); let y = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE; y += (o[i] - y) * Math.max(.05, .62 * Math.exp(-t * 3.2)); o[i] = y * Math.exp(-t * (6.9 / sec)) * .34 * Math.min(1, t * 40); } for (const [t, g] of [[.017, .8], [.031, .62], [.046, .55], [.068, .42], [.097, .3], [.141, .2]]) { const at = Math.floor(RATE * t * (1 + k * .17)); for (let i = 0; i < 40; i++) o[at + i] += g * walls * .32 * Math.exp(-i / 11); } return o; }); }
export const RATE_HZ = RATE;
const LIST = { skid, roll, spray, rain, roof, wind, scrape, crash0: () => crash(21, .25), crash1: () => crash(22, .6), crash2: () => crash(23, 1), pop0: () => pop(31), pop1: () => pop(32), pop2: () => pop(33), shift, thunder, street };
export const buildSamples = () => Object.fromEntries(Object.entries(LIST).map(([k, f]) => [k, f()]));
/** the same, letting the page breathe between sounds */
export async function loadSamples() { const o = {}; for (const [k, f] of Object.entries(LIST)) { o[k] = f(); await new Promise(r => setTimeout(r)); } return o; }
