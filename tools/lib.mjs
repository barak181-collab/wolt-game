// Shared by the browser checks: opens the game in headless Chromium and collects every console error.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
export async function open({ q = 'low', gl = true, w = 960, h = 540, extra = '', url = 'http://localhost:5173/', scale = 1 } = {}) {
  const b = await chromium.launch({ args: ['--disable-gpu-watchdog', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...(gl ? [] : ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'])] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale }), errs = []; p.on('pageerror', e => String(e.message).includes('Instance') || errs.push(String(e.stack).slice(0, 700))); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 700)));
  await p.goto(`${url}?q=${q}${gl ? '&gl' : ''}&bg${extra}`); await p.waitForFunction('window.__ready||window.__error', null, { timeout: 100000 }); const err = await p.evaluate('window.__error'); if (err) errs.push(err); return { b, p, errs };
}
