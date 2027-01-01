import '../sim/detmath';
import { Sim } from '../sim/sim';
import type { LevelDef, SeedKind, Shot } from '../sim/types';
import { shotThrough, spotOf } from './aim';

/** What one shot does, told in the terms a player needs. */
export interface Step {
  shot: Shot;
  /** the plant it leaves behind; length: how far a bridge reaches */
  plant: { kind: SeedKind; x: number; y: number; length: number } | null;
  /** the machine it frees */
  goal: { x: number; y: number } | null;
  /** what helped it along */
  by: 'bridge' | 'mushroom' | null;
  /** where it first meets that plant: the place to aim at */
  via: { x: number; y: number } | null;
}
export interface Hint { step: Step; /** shots still needed, this one included */ left: number }

function replay(level: LevelDef, shots: Shot[]): Sim | null {
  const sim = new Sim(level);
  for (const s of shots) { if (!sim.launch(s)) return null; while (sim.phase === 'moving') { sim.step(); sim.events.length = 0; } }
  return sim;
}
/** Shots needed until the level is won, or 0 if this does not win it. */
function wins(level: LevelDef, done: Shot[], more: Shot[]): number {
  const sim = replay(level, done);
  if (!sim) return 0;
  for (const [i, s] of more.entries()) {
    if (!sim.launch(s)) return 0;
    while (sim.phase === 'moving') { sim.step(); sim.events.length = 0; }
    if (sim.phase === 'won') return i + 1;
  }
  return 0;
}
function describe(level: LevelDef, done: Shot[], shot: Shot): Step {
  const sim = replay(level, done)!, step: Step = { shot, plant: null, goal: null, by: null, via: null };
  const met = (by: 'bridge' | 'mushroom') => { if (by === 'mushroom' || !step.by) step.by = by; const p = sim.seed?.body.getPosition(); if (p) step.via ??= { x: p.x, y: p.y - 0.25 }; };
  const before = sim.plants.length;
  sim.launch(shot);
  while (sim.phase === 'moving') {
    sim.step();
    for (const e of sim.events) { if (e.t === 'bounce') met('mushroom'); if (e.t === 'freed') step.goal ??= { x: e.x, y: e.y }; if (e.t === 'root') step.plant = { kind: e.kind, x: e.x, y: e.y, length: 0 }; }
    sim.events.length = 0;
    if (sim.seed && !step.by) for (let c = sim.seed.body.getContactList(); c; c = c.next) if (c.contact.isTouching() && (c.other?.getUserData() as { type?: string } | null)?.type === 'plant') met('bridge');
  }
  if (step.plant) step.plant.length = sim.plants.slice(before).at(-1)?.length ?? 0;
  return step;
}

/** Looks for a way to win from exactly where the player stands. Every answer has been played to the end, so a hint is never a guess.
 *  Yields after each try, so the picture keeps moving; the last value is the hint, or null when no way was found. */
export function* solve(level: LevelDef, done: Shot[], plan: Shot[], tries = 260): Generator<null, Hint | null> {
  const here = replay(level, done);
  if (!here || here.phase !== 'ready') return null;
  const left = here.left, kinds = (Object.keys(left) as SeedKind[]).filter((k) => left[k] > 0);
  const made = (more: Shot[], n: number): Hint => ({ step: describe(level, done, more[0]), left: n });
  // what is left of the plan: from the current step on, then from any other
  let best: { more: Shot[]; n: number } | null = null;
  const same = plan.slice(0, done.length).every((s, i) => s.kind === done[i]?.kind && s.angle === done[i].angle && s.power === done[i].power);
  if (same && plan.length > done.length) { const more = plan.slice(done.length), n = wins(level, done, more); if (n) return made(more, n); }
  for (let k = plan.length - 1; k >= 0; k--) { const more = plan.slice(k), n = wins(level, done, more); if (n && (!best || n < best.n)) best = { more, n }; yield null; if (best && best.n === 1) break; }
  // a single shot that wins from here, near the ones that are known to work, then anywhere
  let s = 7 + done.length * 31;
  const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
  const some = (n: number): Shot | null => { const a = any(n); return a && level.launcher.y + spotOf(a).y > 0.15 ? a : null; }; // the firefly has to stay in sight
  const any = (n: number): Shot | null => {
    const near = n % 2 === 0 ? plan[Math.floor(rnd() * plan.length)] : null, kind = kinds[Math.floor(rnd() * kinds.length)];
    if (near) { const w = spotOf(near); return shotThrough(left[near.kind] > 0 ? near.kind : kind, { x: w.x + (rnd() - 0.5) * 4, y: w.y + (rnd() - 0.5) * 3 }); }
    return shotThrough(kind, { x: 1 + rnd() * 9, y: -3 + rnd() * 6 });
  };
  for (let n = 0; n < tries && (!best || best.n > 1); n++) {
    const a = some(n); if (!a) continue;
    if (!best || n % 3 === 0) { if (wins(level, done, [a])) return made([a], 1); } // one is enough
    if (!best && n % 3) { // or one that opens the way for the rest of the plan
      const more = [a, ...plan.slice(plan.length - 1 - (n % Math.max(1, plan.length - 1)))], k = wins(level, done, more);
      if (k) best = { more, n: k };
    }
    yield null;
  }
  return best ? made(best.more, best.n) : null;
}
