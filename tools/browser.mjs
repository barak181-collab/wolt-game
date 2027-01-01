// Plays every level of the built game by touch in phone-sized browsers and fails on any error. Run "npm run check" first.
import { createServer } from 'node:http';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const html = readFileSync('dist/index.html'), PLANS = JSON.parse(readFileSync('reports/plan.json', 'utf8')), IDS = Array.from({ length: 10 }, (_, i) => `1-${i + 1}`);
const srv = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
mkdirSync('reports', { recursive: true });
const out = []; let bad = 0;
const say = (ok, s) => { const l = `${ok ? 'PASS' : 'FAIL'}  ${s}`; out.push(l); console.log(l); if (!ok) bad++; };
const b = await pw.chromium.launch();

async function open(w, h, saved) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text()); });
  if (saved) await page.addInitScript((s) => { if (!localStorage.getItem('verdigrow.v1')) localStorage.setItem('verdigrow.v1', JSON.stringify(s)); }, saved);
  const boot = async () => { await page.goto(url); await page.waitForFunction(() => window.__game?.scene.sim); await page.waitForTimeout(600); };
  await boot();
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const st = () => page.evaluate(() => { const s = window.__game.scene.sim; return { id: s.level.id, phase: s.phase, shots: s.shotsUsed, bloom: s.bloom, hash: s.hash() }; });
  const turned = h > w;
  /** exactly as a person would: touch the firefly and drag it to a place on the screen (metres from the plant, the spot the seed passes after 0.6 s) */
  const lead = async (x, y, hold) => {
    const q = await page.evaluate(([x, y]) => { const g = window.__game.scene, l = g.level, m = g.pxPerMetre, at = (a, b) => [(a - l.world.width / 2) * m, -(b + 1.35) * m]; return [at(g.fly.x, g.fly.y), at(l.launcher.x + x, l.launcher.y + y)]; }, [x, y]);
    const H = turned ? w : h, [s, e] = q.map(([cx, cy]) => turned ? [w / 2 - (cy + H / 2), h / 2 + cx] : [w / 2 + cx, h + cy]);
    if (e[0] < 0 || e[1] < 0 || e[0] > w || e[1] > h) say(false, `the thumb runs off the screen for ${x.toFixed(1)}, ${y.toFixed(1)}`);
    await touch('touchStart', ...s); for (let i = 1; i <= 6; i++) { await touch('touchMove', s[0] + (e[0] - s[0]) * i / 6, s[1] + (e[1] - s[1]) * i / 6); await page.waitForTimeout(16); }
    if (hold) await hold(); await touch('touchEnd');
  };
  const drag = (angle, power, hold) => { const a = angle * Math.PI / 180, v = 16.5 * power; return lead(v * Math.cos(a) * 0.6, v * Math.sin(a) * 0.6 - 2.52, hold); };
  const rest = async (n) => { await page.waitForFunction((n) => { const g = window.__game.scene; return !g.breath && g.sim.shotsUsed === n && g.sim.phase !== 'moving'; }, n, { timeout: 60000 }); };
  const shot = (n) => page.screenshot({ path: `reports/${n}.png` });
  const tap = async (sel) => { const q = await page.locator(sel).boundingBox(); await page.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); }; // whatever is really on top there gets the touch
  const play = async (id, pics) => {
    const plan = PLANS[id]; let same = false, n = 0;
    await page.evaluate(() => { const g = window.__game.scene; g.coach = 0; g.clearGuide(); }); // this run plays its own plan
    for (const s of plan.shots) {
      if (await page.locator(`#${s.kind}:not(.sel)`).count()) await tap('#' + s.kind);
      await drag(s.angle, s.power, pics && !n ? () => shot(`level${id}-aim`) : null);
      await rest(++n);
      if (n === 1) { const h = (await st()).hash; same = h === plan.afterFirst || (await st()).phase === 'won'; if (pics) await shot(`level${id}-after-shot-1`); }
    }
    const r = await st();
    say(r.phase === 'won' && r.id === id && r.bloom === plan.bloom && same, `level ${id}: won by touch in ${n} shot${n > 1 ? 's' : ''}, garden ${r.bloom}% in bloom, same outcome as the no-screen run`);
    await page.waitForSelector('#end:not([hidden])', { timeout: 15000 });
    const shown = await page.evaluate(() => [document.querySelector('#bloom b').textContent, document.querySelector('#endbloom b').textContent]);
    if (shown.some((t) => t !== `${r.bloom}%`)) say(false, `level ${id}: the screen shows ${shown.join(' and ')} instead of ${r.bloom}%`);
  };
  return { page, errors, st, drag, lead, rest, ctx, shot, play, boot, tap };
}
const clean = (g, what) => say(g.errors.length === 0, `no errors or warnings: ${what}${g.errors.length ? ': ' + g.errors.join(' | ') : ''}`);
const bests = (n) => Object.fromEntries(IDS.slice(0, n).map((k, i) => [k, [100, 86, 64, 93][i % 4]]));

/** plays levels from..to using the game's own Next button */
async function run(from, to) {
  const g = await open(844, 390, from ? { v: 3, best: bests(from), played: true, muted: false } : null);
  if (from) { say(await g.page.locator('#map').isVisible(), `a returning player opens on the map (level ${from + 1} next)`); await g.shot(`map-${from}-done`); await g.tap(`#nodes [data-i="${from}"]`); await g.page.waitForTimeout(500); }
  else {
    await g.page.waitForSelector('#say:not([hidden])', { timeout: 9000 }).catch(() => {});
    say(!(await g.page.locator('#map').isVisible()) && (await g.st()).id === '1-1' && await g.page.locator('#say i svg').isVisible(), 'a new player lands in level 1, with the first step explained in words and a moving picture'); await g.page.waitForTimeout(1500); await g.shot('start');
  }
  for (let i = from; i < to; i++) {
    await g.shot(`level${IDS[i]}`);
    await g.play(IDS[i], [2, 3, 6, 7, 9].includes(i));
    if (i === 9) { await g.page.waitForTimeout(900); await g.shot('won'); }
    if (i < to - 1 || to === 10) { await g.tap('#next'); await g.page.waitForTimeout(500); }
  }
  if (to === 10) say(await g.page.locator('#map').isVisible(), 'after the last level the map opens');
  clean(g, `levels ${from + 1}-${to}`);
  const saved = await g.page.evaluate(() => JSON.parse(localStorage.getItem('verdigrow.v1')).best);
  await g.boot();
  say(await g.page.evaluate((n) => [...document.querySelectorAll('#nodes button')].filter((e) => e.getAttribute('aria-disabled') === 'false').length === n, Math.min(10, to + 1)) && Object.keys(saved).length === to, `progress survives closing the game: ${to} levels done`);
  if (to === 10) await g.shot('map-all-done');
  await g.ctx.close();
}

/** a beginner who never asks for help: reads "here", looks at the arrow and drags straight onto it, about as exactly as a thumb can */
async function byArrow(levels) {
  const g = await open(844, 390, { v: 3, best: {}, open: 10, played: true, muted: true }); let seed = 11; const off = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.8;
  for (const i of levels) {
    await g.page.evaluate((i) => { window.__game.openLevel(i); window.__game.scene.coach = 1; }, i); let n = 0;
    while ((await g.st()).phase === 'ready' && n < 9) {
      if (!(await g.page.waitForFunction(() => window.__game.scene.guide, null, { timeout: 20000 }).then(() => true, () => false))) break;
      const [x, y] = await g.page.evaluate(() => { const g = window.__game.scene, s = g.guide.step, t = s.via ?? s.goal ?? s.plant, L = g.level.launcher; return [t.x - L.x, t.y + 0.3 - L.y]; });
      await g.lead(x + off(), y + Math.abs(off()) * 0.5); await g.rest(++n);
    }
    say((await g.st()).phase === 'won', `level 1-${i + 1}: won by dragging straight to the arrow, in ${n} shots`);
  }
  clean(g, `arrows, levels ${levels.map((i) => i + 1).join(', ')}`); await g.ctx.close();
}

/** someone who understands nothing and only does what the bulb says, with a thumb that is a little off every time */
async function byHints(levels) {
  const g = await open(844, 390, { v: 3, best: {}, open: 10, played: true, muted: true });
  for (const i of levels) {
    await g.page.evaluate((i) => { window.__game.openLevel(i); window.__game.scene.coach = 0; }, i); await g.page.waitForTimeout(400);
    let n = 0;
    while ((await g.st()).phase === 'ready' && n < 9) {
      await g.tap('#bulb'); if (!(await g.page.waitForFunction(() => window.__game.scene.guide, null, { timeout: 20000 }).then(() => true, () => false))) break;
      if (!n) await g.shot(`hint-${i + 1}-a`);
      await g.tap('#bulb'); await g.page.waitForTimeout(150); if (!n) { await g.page.waitForTimeout(1700); await g.shot(`hint-${i + 1}-b`); }
      const s = await g.page.evaluate(() => window.__game.scene.guide.step.shot), r = s.angle * Math.PI / 180, x = s.power * Math.cos(r) * 9.9 + 0.3, y = s.power * Math.sin(r) * 9.9 - 0.2;
      await g.drag(Math.atan2(y, x) * 180 / Math.PI, Math.hypot(x, y) / 9.9); await g.rest(++n);
    }
    say((await g.st()).phase === 'won', `level 1-${i + 1}: won by doing only what the hint button says, in ${n} shots with a clumsy thumb`);
  }
  clean(g, `hints, levels ${levels.map((i) => i + 1).join(', ')}`); await g.ctx.close();
}

const only = process.argv[2]; // "phones": only the short checks. "hints": only the hint button
await Promise.all([...(only ? [] : [run(0, 4), run(4, 7), run(7, 10)]), ...(only === 'phones' ? [] : [byHints([0, 1, 2, 3, 4, 5]), byHints([6, 7, 8, 9]), byArrow([0, 1, 2, 3, 4, 5, 6])]), ]);
if (only !== 'hints') await (async () => { // on its own: with seven phones running at once the sound meter misses short knocks
  { // an upright phone, retry, repeatability, sound, the losing card
    const g = await open(390, 760, { v: 3, best: bests(3), played: true, muted: false });
    await g.shot('upright-map');
    await g.tap('#nodes [data-i="6"]'); say(await g.page.locator('#map').isVisible(), 'a locked level stays locked');
    await g.tap('#nodes [data-i="3"]'); await g.page.waitForTimeout(400);
    const once = async () => { await g.drag(30, 0.9); await g.rest(1); return (await g.st()).hash; };
    const a = await once(); await g.tap('#retry'); await g.page.waitForTimeout(900); const c = await once();
    say(a === c, `same drag twice gives the same result: ${a} / ${c}`);
    const ms = await g.page.evaluate(() => new Promise((r) => { const t = performance.now(); document.getElementById('retry').click(); requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - t))); }));
    say(ms < 500 && (await g.st()).shots === 0, `retry to playable: ${ms.toFixed(0)} ms (limit 500)`);
    await g.shot('upright-level');
    const snd = await g.page.evaluate(async () => {
      const s = window.__game.scene.sound2, a = s.ctx.createAnalyser(); a.fftSize = 32768; s.out.connect(a); const d = new Float32Array(a.fftSize), wait = (t) => new Promise((r) => setTimeout(r, t)), res = {};
      // the window holds the last 0.7 s, so a short knock cannot slip between two looks
      const peak = () => { a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
      await wait(1500); res.music = peak(); s.music(null); await wait(4000); res.silence = peak();
      for (const [n, f] of Object.entries({ bamboo: () => s.hit('bamboo', 9), 'bamboo snaps': () => s.break('bamboo'), clay: () => s.break('clay'), scrap: () => s.hit('scrap', 9), 'scrap falls apart': () => s.break('scrap'), 'machine freed': () => s.freed(), splash: () => s.splash(), petal: () => s.petal(3), bounce: () => s.bounce(), vine: () => s.grow('vine'), mushroom: () => s.grow('mushroom'), root: () => s.grow('root') })) { s.last = {}; f(); await wait(450); res[n] = peak(); await wait(1900); }
      return res;
    });
    const { silence, ...loud } = snd;
    say(Object.values(loud).every((v) => v > 0.05 && v <= 1) && silence < 0.01, `music and every sound produce a signal without clipping: ${Object.entries(loud).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
    clean(g, 'upright 390x760 phone'); await g.ctx.close();
  }
  { // smallest phone with the fullest tray
    const g = await open(640, 320, { v: 3, best: bests(9), played: true, muted: true });
    await g.tap('#nodes [data-i="9"]'); await g.page.waitForTimeout(500);
    const gap = await g.page.evaluate(() => document.getElementById('right').getBoundingClientRect().left - document.getElementById('tray').getBoundingClientRect().right);
    say(gap > 0, `buttons do not overlap on a small 640x320 phone (${gap.toFixed(0)} px apart)`); await g.shot('small-phone');
    for (let i = 1; i <= 13; i++) { await g.drag(84, 0.4); await g.rest(i); }
    await g.page.waitForSelector('#end.lost:not([hidden])', { timeout: 9000 }); say(!(await g.page.locator('#next').isVisible()) && await g.page.locator('#help').isVisible(), 'running out of seeds offers another try and a hint'); await g.shot('lost');
    await g.tap('#help'); say(await g.page.waitForFunction(() => window.__game.scene.guide, null, { timeout: 20000 }).then(() => true, () => false) && await g.page.locator('#say').isVisible(), 'the bulb on the losing card starts again with a hint'); await g.shot('small-phone-hint');
    await g.page.evaluate(() => { const h = window.__game.scene.hud; h.end(null); h.end(0); h.end(null); h.end(0); }); say(await g.page.locator('#next').isVisible(), 'after three losses in a row the level can be skipped');
    clean(g, 'small phone'); await g.ctx.close();
  }
  { // someone who played the older version, with its other levels and its stars
    const g = await open(844, 390, { v: 2, best: { '1-1': 3, '1-2': 2 }, played: true, muted: true });
    const first = (await g.st()).id === '1-1' && !(await g.page.locator('#map').isVisible()) ; // the rules are new, so they see the first hint again
    await g.play('1-1', false); const kept = await g.page.evaluate(() => JSON.parse(localStorage.getItem('verdigrow.v1')));
    if (!first || !kept.old) console.log(first, JSON.stringify(kept)); say(first && kept.old?.['1-1'] === 3 && kept.old?.['1-2'] === 2 && kept.best['1-1'] > 3 && kept.muted, 'an old save starts the new levels from the beginning, and its old ratings are kept aside, not deleted'); clean(g, 'old save'); await g.ctx.close();
  }
})();
await b.close(); srv.close();
out.push('', bad ? `${bad} FAILED` : 'ALL PASSED'); console.log(out.at(-1));
if (!only) writeFileSync('reports/browser.txt', out.join('\n') + '\n');
process.exit(bad ? 1 : 0);
