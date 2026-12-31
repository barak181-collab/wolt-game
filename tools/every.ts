/** Fires every single first shot the game can express (each 0.25 degree, each 1% of power) and counts wins.
 *  Usage: tsx tools/every.ts [level numbers]. Slow: about ten minutes for all levels. */
import { fork } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { KINDS } from '../src/sim/types';
import type { LevelDef, SeedKind } from '../src/sim/types';
import { play } from './run';

const dir = new URL('../src/levels/', import.meta.url), load = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as LevelDef;
type Job = { file: string; kind: SeedKind; angle: number };
if (process.send) process.on('message', ({ file, kind, angle }: Job) => {
  const l = load(file); let n = 0, wins = 0;
  for (let p = 18; p <= 100; p++) { n++; if (play(l, [{ kind, angle, power: p / 100 }]).won) wins++; }
  process.send!([n, wins]);
});
else {
  const only = process.argv.slice(2).map(Number), files = readdirSync(dir).filter((f) => /^level/.test(f)).sort().filter((_, i) => !only.length || only.includes(i + 1));
  const jobs: Job[] = files.flatMap((file) => KINDS.filter((k) => load(file).seeds[k]).flatMap((kind) => Array.from({ length: 481 }, (_, i) => ({ file, kind, angle: -35 + i / 4 }))));
  const sum = new Map(files.map((f) => [f, [0, 0]]));
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise<void>((done) => {
    const w = fork(new URL(import.meta.url).pathname, { execArgv: process.execArgv }); let j: Job | undefined;
    const next = () => { j = jobs.pop(); if (j) w.send(j); else { w.disconnect(); done(); } };
    w.on('message', (m) => { const [n, k] = m as number[], s = sum.get(j!.file)!; s[0] += n; s[1] += k; next(); }); next();
  })));
  const out = [...sum].map(([f, [n, k]]) => `${k ? 'FAIL' : 'PASS'}  ${f}: ${k} of all ${n} possible first shots win`);
  console.log(out.join('\n'));
  if (!only.length) writeFileSync('reports/every.txt', out.join('\n') + '\n');
  process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
}
