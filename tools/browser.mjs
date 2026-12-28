// Plays the built game in a phone-sized browser and fails on any error. Usage: npm run test:browser
import { createServer } from 'node:http';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const html = readFileSync('dist/index.html');
const srv = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
mkdirSync('reports', { recursive: true });
const out = []; let bad = 0;
const say = (ok, s) => { const l = `${ok ? 'PASS' : 'FAIL'}  ${s}`; out.push(l); console.log(l); if (!ok) bad++; };
const b = await pw.chromium.launch();

async function open(w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.scene.sim);
  await page.waitForTimeout(2000);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const st = () => page.evaluate(() => { const s = window.__game.scene.sim; return { phase: s.phase, shots: s.shotsUsed, plants: s.plants.length, dead: s.machines.filter((m) => !m.alive).length, stars: s.stars, hash: s.hash() }; });
  const full = Math.min(150, Math.max(90, Math.max(w, h) * 0.16)), turned = h > w;
  // drag exactly as a thumb would: angle in degrees, power 0..1
  const drag = async (angle, power, hold) => {
    const a = angle * Math.PI / 180, dx = -Math.cos(a) * power * full, dy = Math.sin(a) * power * full;
    const X = turned ? w / 2 : w / 2, Y = h / 2, p = (k) => turned ? [X - dy * k, Y + dx * k] : [X + dx * k, Y + dy * k];
    await touch('touchStart', X, Y); for (let i = 1; i <= 8; i++) { await touch('touchMove', ...p(i / 8)); await page.waitForTimeout(16); }
    if (hold) await hold(); await touch('touchEnd');
  };
  const rest = async () => { await page.waitForFunction(() => { const g = window.__game.scene; return !g.whip && g.sim.shotsUsed > 0 && g.sim.phase !== 'moving'; }, null, { timeout: 40000 }); await page.waitForTimeout(150); };
  return { page, errors, st, drag, rest, ctx };
}

const { shots: PLAN, afterFirst } = JSON.parse(readFileSync('reports/plan.json', 'utf8')); // a win found by "npm run check"
await Promise.all([
  (async () => {
    const g = await open(844, 390);
    await g.page.screenshot({ path: 'reports/1-start.png' });
    let first = true;
    for (const s of PLAN) {
      if (await g.page.locator('#' + s.kind + ':not(.sel)').count()) await g.page.tap('#' + s.kind);
      await g.drag(s.angle, s.power, first ? () => g.page.screenshot({ path: 'reports/2-aim.png' }) : null);
      if (first) { await g.page.waitForTimeout(450); await g.page.screenshot({ path: 'reports/3-flight.png' }); }
      await g.rest(); 
      if (first) { await g.page.screenshot({ path: 'reports/4-plant.png' }); const h = (await g.st()).hash; say(h === afterFirst, `slow motion does not change the shot: browser ${h}, no-screen run ${afterFirst}`); }
      else if ((await g.st()).phase !== 'won') await g.page.screenshot({ path: 'reports/5-sequence.png' });
      first = false;
    }
    const s = await g.st();
    say(s.phase === 'won', `won by real touch drags on an 844x390 phone: ${PLAN.length} shots, ${s.dead} machines, ${s.stars} stars`);
    const snd = await g.page.evaluate(() => { const s = window.__game.scene.sound2; for (const m of ['wood', 'glass', 'stone']) { s.last = {}; s.hit(m, 9); s.break(m); } s.dead(); s.bounce(); s.grow('vine'); s.grow('mushroom'); s.grab(); s.fail(); const a = s.ctx.createAnalyser(); s.out.connect(a); return new Promise((r) => setTimeout(() => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); r({ state: s.ctx.state, peak: Math.max(...d) }); }, 60)); });
    say(snd.state === 'running' && snd.peak > 0.01, `sound engine runs and produces a signal (${snd.state}, peak ${snd.peak.toFixed(2)})`);
    await g.page.waitForTimeout(2600); await g.page.screenshot({ path: 'reports/6-won.png' });
    say(await g.page.locator('#end').isVisible(), 'end card shows');
    const ms = await g.page.evaluate(() => new Promise((r) => { const t = performance.now(); document.getElementById('again').click(); requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - t))); }));
    const z = await g.st();
    say(ms < 500 && z.phase === 'ready' && z.shots === 0, `retry to playable: ${ms.toFixed(0)} ms (limit 500)`);
    const saved = await g.page.evaluate(() => JSON.parse(localStorage.getItem('verdigrow.v1')));
    say(saved.best['1-1'] === s.stars, 'best result saved on the device');
    say(g.errors.length === 0, `no errors or warnings in landscape${g.errors.length ? ': ' + g.errors.join(' | ') : ''}`);
    await g.ctx.close();
  })(),
  (async () => {
    const g = await open(390, 760);
    const s0 = PLAN[0], run = async () => { await g.drag(s0.angle, s0.power); await g.rest(); return (await g.st()).hash; };
    const a = await run(); await g.page.tap('#retry'); await g.page.waitForTimeout(300); 
    await g.page.waitForTimeout(700); // waiting before the shot must not matter
    const c = await run();
    say(a === c, `same drag twice in the browser gives the same result: ${a} / ${c}`);
    await g.page.screenshot({ path: 'reports/7-upright-phone.png' });
    say(g.errors.length === 0, `no errors or warnings on an upright 390x760 phone${g.errors.length ? ': ' + g.errors.join(' | ') : ''}`);
    await g.ctx.close();
  })(),
]);
await b.close(); srv.close();
writeFileSync('reports/browser.txt', out.join('\n') + '\n');
process.exit(bad ? 1 : 0);
