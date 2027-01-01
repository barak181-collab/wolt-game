/** People who do the natural thing. How often does a first idea work, with a thumb that misses by up to half a metre? */
import { readFileSync } from 'node:fs';
import type { LevelDef, Shot } from '../src/sim/types';
import { Sim } from '../src/sim/sim';
import { shotThrough } from '../src/game/aim';
import { solve } from '../src/game/solver';
const plans = JSON.parse(readFileSync(new URL('../src/levels/hints.json', import.meta.url), 'utf8')), want = process.argv.slice(2).map(Number);
let bad = 0;
for (const n of want.length ? want : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
  const l = JSON.parse(readFileSync(new URL(`../src/levels/level${String(n).padStart(2, '0')}.json`, import.meta.url), 'utf8')) as LevelDef, L = l.launcher;
  let s = 3; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296 - 0.5;
  // arrow: drags the firefly onto the arrow that says "here". path: makes the drawn path end at the arrow.
  for (const way of ['arrow', 'path'] as const) {
    let won = 0, first = 0; const fate: Record<string, number> = {}, N = 30;
    for (let g = 0; g < N; g++) {
      const q: Shot[] = [], sim = new Sim(l);
      const phase = (): string => sim.phase; for (let k = 0; k < 9 && phase() === 'ready'; k++) {
        const it = solve(l, q, plans[l.id], 60); let r = it.next(); while (!r.done) r = it.next(); const h = r.value; if (!h) { fate.stuck = (fate.stuck ?? 0) + 1; break; }
        const t = h.step.via ?? h.step.goal ?? h.step.plant ?? { x: 10, y: 0 }, x = t.x - L.x + rnd(), y = t.y + 0.3 - L.y + rnd() * 0.5;
        const T = way === 'arrow' ? 0 : 0.75 + 0.25 * rnd(); // a relaxed arc that comes down on the spot
        const shot = T ? shotThrough(h.step.shot.kind, { x: (x / T) * 0.6, y: ((y + 7 * T * T) / T) * 0.6 - 2.52 }) : shotThrough(h.step.shot.kind, { x, y });
        if (!shot) break; q.push(shot); sim.launch(shot); let e = 'nothing';
        while (phase() === 'moving') { sim.step(); for (const v of sim.events) { if (v.t === 'splash') e = 'water'; if (v.t === 'root') e = Math.abs(v.x - t.x) < 1.2 ? 'there' : 'elsewhere'; if (v.t === 'freed') e = 'machine'; if (v.t === 'lost') e = 'lost'; } sim.events.length = 0; }
        fate[e] = (fate[e] ?? 0) + 1; if (!k && (e === 'there' || e === 'machine')) first++;
      }
      if (phase() === 'won') won++;
    }
    const ok = won / N >= (n === 10 ? 0.6 : 0.8); // the last level may ask for more care
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  level ${n} ${way.padEnd(5)} wins ${Math.round((100 * won) / N)}%, first seed grows where pointed ${Math.round((100 * first) / N)}%, seeds: ${Object.entries(fate).map(([a, b]) => `${a} ${b}`).join(', ')}`);
  }
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
