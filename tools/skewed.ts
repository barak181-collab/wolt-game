/** Plays shots with the engine's own sin/cos/atan2 nudged in the last digits, imitating a different browser. */
import type { LevelDef, Shot } from '../src/sim/types';
if (process.argv[2] === '1') for (const k of ['sin', 'cos', 'atan2', 'pow', 'exp', 'hypot'] as const) {
  const f = Math[k] as (...a: number[]) => number;
  (Math as unknown as Record<string, unknown>)[k] = (...a: number[]) => f(...a) * (1 + 4e-16);
}
const { play } = await import('./run');
process.on('message', ({ level, seqs }: { level: LevelDef; seqs: Shot[][] }) => process.send!(seqs.map((s) => play(level, s).hash)));
