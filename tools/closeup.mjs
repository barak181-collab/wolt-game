// Studio close-ups of the rider and one parked car of each kind, in the real game scene. Usage: node tools/closeup.mjs [view ...] [--size=] [--out=]
import { mkdirSync } from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const [k, v = ''] = a.slice(2).split('='); return [k, v]; })), names = process.argv.slice(2).filter(a => !a.startsWith('--'));
const [W, H] = (opt.size ?? '1280x720').split('x').map(Number), out = opt.out ?? 'shots/close'; mkdirSync(out, { recursive: true });
// eye and target in the subject's own frame: [left, up, forward]
const V = { 'rider-foot': [[2.4, 1.2, 2.3], [.1, .72, 0], 40], 'rider-side': [[2.3, 1.25, .1], [0, .92, -.1], 45], 'rider-front': [[1.3, 1.45, 2.1], [0, .98, 0], 42], 'rider-back': [[-1.1, 1.6, -2.2], [0, 1.0, -.1], 42], 'rider-face': [[.75, 1.62, .95], [0, 1.45, -.02], 38], 'rider-hands': [[.75, 1.45, 1.0], [.12, 1.02, .28], 40] };
for (const [i, n] of ['hatch', 'sedan', 'suv'].entries()) Object.assign(V, { [`${n}-front`]: [[2.6, 1.35, 4.0], [0, .72, .5], 40, i], [`${n}-rear`]: [[2.5, 1.45, -4.2], [0, .75, -.5], 40, i], [`${n}-side`]: [[4.9, 1.2, 0], [0, .72, 0], 48, i], [`${n}-lamp`]: [[1.5, .95, 3.2], [.5, .65, 1.9], 38, i] });
const b = await chromium.launch({ args: ['--disable-gpu-watchdog', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600))); p.on('pageerror', e => String(e.message).includes('Instance') || console.log(String(e.stack).slice(0, 600)));
await p.goto('http://localhost:5173/?still&q=medium&gl'); await p.waitForFunction('window.__ready||window.__error', null, { timeout: 90000 }); await p.addStyleTag({ content: '#intro{display:none!important}' });
for (const n of names.length ? names : Object.keys(V)) {
  const st = await p.evaluate(async ([eye, at, fov, kind]) => {
    const G = window.__game, n = G.world.street(0, -582), s = G.s; G.traffic.V.length = G.traffic.P.length = 0; s.x = n.t[0]; s.z = n.t[1]; s.heading = n.heading; s.speed = 0; let o = { x: s.x, z: s.z, h: s.heading };
    // the parked car of that kind with the most open air on its street side
    if (kind !== undefined) { const c = G.props.cars.filter(c => c.v % 3 === kind).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0], k = Math.sin(c.h) * (s.x - c.x), r = Math.cos(c.h) * (s.x - c.x) - Math.sin(c.h) * (s.z - c.z); o = { x: c.x, z: c.z, h: c.h, f: r > 0 ? 1 : -1 }; s.x += Math.sin(s.heading) * 40; s.z += Math.cos(s.heading) * 40; }
    const f = Math.sin(o.h), g = Math.cos(o.h), m = o.f ?? 1, R = ([a, y, d]) => [o.x + g * a * m + f * d, y, o.z - f * a * m + g * d]; G.view({ eye: R(eye), at: R(at), fov }); G.frame(0); G.settle();
    const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await tick(); G.frame(.016); await tick(); return G.stats();
  }, V[n]);
  await p.screenshot({ path: `${out}/${n}.png` }); console.log(n, JSON.stringify(st));
}
await b.close();
