/** Aiming check: every shot the game can fire can be pointed at, and the seed really passes through the firefly. */
import { LEAD, shotThrough, spotOf } from '../src/game/aim';
import { DT, Sim } from '../src/sim/sim';
import type { LevelDef } from '../src/sim/types';
let all = 0, same = 0, near = 0, worst = 0, lost = 0;
const open: LevelDef = { id: 'open', theme: 'noon', world: { width: 60, height: 40 }, launcher: { x: 5, y: 20 }, seeds: { vine: 1 }, first: 'vine', spread: 1, blocks: [], machines: [{ x: 55, y: 0.5 }] } as LevelDef;
for (let i = 0; i <= 480; i++) for (let p = 18; p <= 100; p++) {
  const s = { kind: 'vine' as const, angle: -35 + i / 4, power: p / 100 }, w = spotOf(s), q = shotThrough('vine', w); all++;
  if (!q) near++; else if (q.angle === s.angle && q.power === s.power) same++; else lost++;
  if (i % 40 === 0 && p % 9 === 0) { const m = new Sim(open); m.launch(s); for (let n = 0; n < Math.round(LEAD / DT); n++) m.step(); const b = m.seed!.body.getPosition(); worst = Math.max(worst, Math.hypot(b.x - 5 - w.x, b.y - 20 - w.y)); }
}
const ok = lost === 0 && worst < 0.12 && near / all < 0.02;
console.log(`${ok ? 'PASS' : 'FAIL'}  of ${all} possible shots ${same} can be pointed at exactly, ${near} sit on the plant itself (that spot means "cancel"), ${lost} come out different; the seed misses the firefly by ${(worst * 100).toFixed(1)} cm at most`);
process.exit(ok ? 0 : 1);
