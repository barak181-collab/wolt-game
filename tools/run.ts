import { Sim } from '../src/sim/sim';
import type { LevelDef, Shot } from '../src/sim/types';

export interface Result { won: boolean; kills: number; hash: string; steps: number; shots: number; bloom: number; ready: boolean; plants: number; dead: string; near: number }
export function play(level: LevelDef, shots: Shot[], inert = false): Result {
  const sim = new Sim(level, inert);
  for (const s of shots) {
    if (!sim.launch(s)) break;
    while (sim.phase === 'moving') { sim.step(); sim.events.length = 0; }
  }
  return { won: sim.phase === 'won', kills: sim.machines.filter((m) => !m.alive).length, hash: sim.hash(), steps: sim.steps, shots: sim.shotsUsed, bloom: sim.bloom, ready: sim.phase === 'ready', plants: sim.plants.length, dead: sim.machines.map((m) => (m.alive ? '0' : '1')).join(''), near: sim.near };
}
export const ANGLES: number[] = []; for (let a = -20; a <= 85; a += 2.5) ANGLES.push(a);
export const POWERS: number[] = []; for (let p = 0.3; p <= 1.0001; p += 0.05) POWERS.push(Math.round(p * 100) / 100);
