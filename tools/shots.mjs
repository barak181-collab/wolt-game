// Real-browser screenshots. Usage: node tools/shots.mjs [name ...] [--gl] [--size=1280x720] [--out=shots]
// Expects a server on :5173 (npm run dev) or pass --url=
import { mkdirSync } from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const [k, v = ''] = a.slice(2).split('='); return [k, v]; })), names = process.argv.slice(2).filter(a => !a.startsWith('--'));
const [W, H] = (opt.size ?? '1280x720').split('x').map(Number), out = opt.out ?? 'shots', url = opt.url ?? 'http://localhost:5173/'; mkdirSync(out, { recursive: true });
// x,z are local metres (east, south); follow = ride camera at that spot, else a free camera
export const VIEWS = {
  ride: { near: [0, -582] }, ride2: { near: [60, -440] }, square: { near: [-52, -680] }, rothschild: { near: [66, 803] }, roth2: { near: [347, 370] }, signal: { near: [25, -500], abs: [[30, 1.8, -509], [29, 2.2, -540]], fov: 55 }, side: { near: [-150, -300] },
  scooter: { near: [0, -582], rel: [[1.9, 1.15, 2.0], [0, .8, 0]], fov: 45 }, back: { near: [0, -582], rel: [[-.9, 1.5, -2.6], [0, .95, 0]], fov: 45 }, facade: { near: [0, -582], rel: [[2.5, 1.7, -4], [-14, 7.5, 9]], fov: 62 }, facade2: { near: [0, -582], rel: [[-2.5, 1.7, -2], [13, 6, 14]], fov: 62 }, shop: { near: [0, -582], rel: [[0, 1.7, 0], [-9, 2.2, 4]], fov: 55 }, ground: { near: [0, -582], rel: [[0, 1.1, -3], [0, 0, 7]], fov: 55 }, up: { near: [0, -582], rel: [[0, 26, -30], [0, 4, 30]], fov: 60 },
};
const b = await chromium.launch({ args: opt.gl !== undefined ? ['--disable-gpu-watchdog', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--disable-gpu-watchdog', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: W, height: H } }); const seen = new Set();
p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !seen.has(m.text()) && seen.size < 12 && !m.text().includes('ReadPixels')) { seen.add(m.text()); console.log(`[${m.type()}]`, m.text().slice(0, 900)); } }); p.on('pageerror', e => String(e.message).includes('Instance') || console.log('[pageerror]', String(e.stack ?? e).slice(0, 900)));
const T = Date.now(); await p.goto(`${url}?still&q=${opt.q ?? 'medium'}${opt.gl !== undefined ? '&gl' : ''}`);
await p.waitForFunction('window.__ready||window.__error||window.__boot===undefined&&performance.now()>15000', null, { timeout: 110000 }); const err = await p.evaluate('window.__error'); if (err || !(await p.evaluate('window.__boot'))) { console.log(err ?? 'main.js never ran (syntax or import error)'); process.exit(1); }
console.log('boot', Date.now() - T, 'ms', await p.evaluate('window.__game.backend')); await p.addStyleTag({ content: '#intro{display:none!important}' }); if (opt.hud !== undefined) await p.evaluate('window.__game.play()');
for (const n of names.length ? names : ['ride']) {
  const v = VIEWS[n], t0 = Date.now();
  const st = await p.evaluate(async v => {
    const G = window.__game, n = G.world.street(...v.near), s = G.s; s.x = n.t[0]; s.z = n.t[1]; s.heading = n.heading + (v.turn ? Math.PI : 0); s.speed = 0;
    const f = Math.sin(s.heading), g = Math.cos(s.heading), R = ([a, y, d]) => [s.x + g * a + f * d, y, s.z - f * a + g * d];       // rel: right-handed (left, up, forward)
    G.view(v.abs ? { eye: v.abs[0], at: v.abs[1], fov: v.fov } : v.rel ? { eye: R(v.rel[0]), at: R(v.rel[1]), fov: v.fov } : null); G.cam(0); G.frame(0); G.settle();
    // three renders a pass once per animation frame, so step the clock before the frame we photograph
    const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await tick(); G.frame(.016); await tick(); await G.renderer.backend.device?.queue.onSubmittedWorkDone(); return { street: n.name, ...G.stats() };
  }, v);
  await p.screenshot({ path: `${out}/${n}.png` }); console.log(n, JSON.stringify(st), Date.now() - t0, 'ms');
}
await b.close();
