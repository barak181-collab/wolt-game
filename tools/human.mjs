// How easy the cars are to drive with thumbs: node tools/human.mjs [--root=<other checkout>] [--cars=z370,m4] [--gains=2,3] [--raw: thumb straight to the wheels] [--nohelp]
// A made-up player drives every race route alone: sees everything 0.2 s late, has a shaky thumb, two on/off pedals and only a rough idea of how fast a corner can be taken.
import { pathToFileURL } from 'node:url'; import path from 'node:path';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d, root = path.resolve(arg('root', '.')), core = n => import(pathToFileURL(`${root}/src/core/${n}.js`));
const [{ createCar, stepCar }, { CARS }, { generateCity }, { createCollision }, { createNav, sample }, { nearestOn }, { planEvents }, { createRng }, { wrapAngle, clamp }] = await Promise.all(['vehicle', 'garage', 'city', 'collision', 'nav', 'driver', 'career', 'rng', 'geometry'].map(core)), { racingLine, roomFor, paceOf, paceAt } = await import('../src/core/line.js');
const { createSteering, alongLine } = arg('raw') === undefined && !process.argv.includes('--raw') ? await core('steer').catch(e => { console.error('no steering layer:', e.message); return {}; }) : {}; const city = generateCity(2015), nav = createNav(city), col = createCollision(city), events = planEvents(city, nav), DT = 1 / 40, AHEAD = +arg('ahead', '.35'), LATE = 8, free = roomFor(col), world = { collide: c => col.collide(c), surface: col.surface };
for (const e of events) { e.line = racingLine(e.line, free); e.pace = paceOf(e.line, 1, 1.1); }
function lap(ev, spec, gain, bold, seed) {
  const r = createRng(seed).next, [x, z, h] = sample(ev.line, 16), c = createCar(x, z, h, .65, spec), seen = [], out = { t: 0, hits: 0, hard: 0, off: 0, wide: 0, turns: 0, stuck: 0 }; let s = 16, thumb = 0, foot = 0, guess = 1, last = 0, hitAt = -9, steerWas = 0, slow = 0; c.guide = true; const wheel = createSteering?.(nav.project, col.probe), route = alongLine?.(ev.line, sample, nearestOn, () => s);
  while (s < ev.line.length - 14 && out.t < 240) {
    seen.push({ x: c.x, z: c.z, h: c.heading, v: c.speed, m: c.speed > 4 ? Math.atan2(c.vx, c.vz) : c.heading }); const p = seen[Math.max(0, seen.length - 1 - LATE)]; const near = nearestOn(ev.line, p.x, p.z, s, 60); s = Math.max(s, near[0]);
    if (Math.floor(out.t * 1.5) !== last) { last = Math.floor(out.t * 1.5); guess = 1 + (r() - .5) * .3; }
    /* reads the bend of the road where the car will be when the thumb takes effect, and corrects for being beside the line or pointing off it */
    const at = d => sample(ev.line, Math.max(0, Math.min(ev.line.length, near[0] + d))), m = p.v * AHEAD, [lx, lz] = at(0), h0 = at(m - 7)[2], h1 = at(m + 7)[2], bend = wrapAngle(h1 - h0) / 14, hn = at(p.v * .2)[2], side = (p.x - lx) * Math.cos(hn) - (p.z - lz) * Math.sin(hn), aim = wrapAngle(hn - Math.atan2(side, 9 + p.v * .8) - (p.v > 4 ? p.m : p.h)), e = bend * p.v * p.v / 13.4 * guess + aim * (.6 + p.v * .05) * gain;
    const vmax = Math.min(60, paceAt(ev.line, ev.pace, Math.min(ev.line.length, s + p.v * .2 + 2)) * Math.sqrt(bold * guess));
    const want = clamp(e + (r() - .5) * .16, -1, 1); thumb += (want - thumb) * Math.min(1, DT / .07); foot = p.v > vmax + 2 ? -1 : p.v < vmax - 1 ? 1 : foot === -1 ? 0 : foot;
    const i = { steer: 0, gas: foot > 0 ? 1 : 0, brake: foot < 0 ? 1 : 0, handbrake: 0, nitro: 0 }; i.steer = wheel ? wheel.step(thumb, c, DT, process.argv.includes('--nohelp') ? null : route) : thumb; stepCar(c, i, world, DT); out.t += DT;
    out.drift = (out.drift ?? 0) + (c.drifting ? DT : 0); if (c.impact > 2.5 && out.t - hitAt > .6) { out.hits++; if (c.impact > 7) out.hard++; hitAt = out.t; } const d = nearestOn(ev.line, c.x, c.z, s, 40)[1]; out.off += d * DT; if (d > 6) out.wide += DT; if (Math.abs(thumb - steerWas) > .35) { out.turns++; steerWas = thumb; }
    slow = c.speed < 1.5 && out.t > 3 ? slow + DT : 0; if (slow > 2.5) { const [a, b, g] = sample(ev.line, s + 6); Object.assign(c, createCar(a, b, g, .65, spec)); out.stuck++; slow = 0; }
  }
  out.off /= out.t; out.km = ev.line.length / 1000; return out;
}
export { lap, events };
for (const id of arg('cars', 'z370,m4,s2000,gtr,gt86').split(',')) for (const gain of arg('gains', '1,1.6').split(',').map(Number)) { const T = { t: 0, hits: 0, hard: 0, off: 0, wide: 0, turns: 0, stuck: 0, km: 0, drift: 0 }; let n = 0; for (const ev of events) for (const [k, bold] of [9, 11.5].entries()) { const o = lap(ev, CARS[id], gain, bold, ev.id * 7 + k); for (const q in T) T[q] += o[q]; n++; }
  console.log(id.padEnd(6), `gain ${gain}`, `km/h ${(T.km / T.t * 3600).toFixed(1)}  hits/10km ${(T.hits / T.km * 10).toFixed(1)}  hard ${(T.hard / T.km * 10).toFixed(1)}  from line ${(T.off / n).toFixed(2)}m  wide ${(T.wide / T.t * 100).toFixed(1)}%  corrections/km ${(T.turns / T.km).toFixed(1)}  drifting ${(T.drift / T.t * 100).toFixed(1)}%  stuck ${T.stuck}`); }
