/** Checks every level without a screen. Usage: npm run check */
import { fork } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Sim } from '../src/sim/sim';
import type { LevelDef, SeedKind, Shot } from '../src/sim/types';
import { ANGLES, POWERS, play } from './run';

const dir = new URL('../src/levels/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
const load = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as LevelDef;
const KINDS: SeedKind[] = ['vine', 'mushroom'];
type Seq = { shots: Shot[]; won: boolean; kills: number; plants: number };

if (process.send) {
  process.on('message', ({ file, jobs }: { file: string; jobs: Shot[][] }) => {
    const level = load(file);
    process.send!(jobs.map((shots) => { const r = play(level, shots); return { shots, won: r.won && r.shots === shots.length, kills: r.kills, plants: r.plants }; }));
  });
} else await main();

async function pool(file: string, jobs: Shot[][]): Promise<Seq[]> {
  const n = availableParallelism(), out: Seq[] = [];
  const queue: Shot[][][] = [];
  for (let i = 0; i < jobs.length; i += 50) queue.push(jobs.slice(i, i + 50));
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((done, fail) => {
    const w = fork(new URL(import.meta.url).pathname, { execArgv: process.execArgv });
    const next = () => { const j = queue.shift(); if (j) w.send({ file, jobs: j }); else { w.disconnect(); done(); } };
    w.on('message', (r: Seq[]) => { out.push(...r); next(); });
    w.on('error', fail);
    w.on('exit', (c) => { if (c) fail(new Error('worker exit ' + c)); });
    next();
  })));
  return out;
}

async function main() {
  const lines: string[] = [];
  const say = (s: string) => { console.log(s); lines.push(s); };
  let bad = 0;
  const verdict = (ok: boolean, s: string) => { say(`  ${ok ? 'PASS' : 'FAIL'}  ${s}`); if (!ok) bad++; };

  for (const [i, file] of files.entries()) {
    const level = load(file);
    say(`\n${file} (${level.id})`);

    // 1. stands still for 30 s with nobody touching it
    {
      const sim = new Sim(level);
      const all = [...sim.blocks, ...sim.machines];
      const authored = [...level.blocks, ...level.machines];
      const start = all.map((o) => { const p = o.body.getPosition(); return { x: p.x, y: p.y, a: o.body.getAngle() }; });
      let drift = 0;
      for (let k = 0; k < 1800; k++) {
        sim.forceStep();
        all.forEach((o, j) => { if (!o.alive) { drift = 99; return; } const p = o.body.getPosition(); drift = Math.max(drift, Math.hypot(p.x - start[j].x, p.y - start[j].y), Math.abs(o.body.getAngle() - start[j].a)); });
      }
      const settle = Math.max(...start.map((s, j) => Math.abs(s.x - authored[j].x) * 5 + Math.abs(s.y - authored[j].y)));
      verdict(drift < 0.02 && settle < 0.08, `stable for 30 s: moved ${(drift * 100).toFixed(2)} cm at most, settling while loading ${(settle * 100).toFixed(2)} cm`);
    }

    // 2. same shots, same result, including after hundreds of other games in the same process
    {
      const seqs: Shot[][] = [];
      for (let k = 0; k < 40; k++) seqs.push([0, 1, 2].map((n) => ({ kind: KINDS[(k + n) % 2], angle: (k * 7 + n * 13) % 60, power: 0.6 + ((k * 3 + n * 5) % 9) * 0.05 })));
      const a = seqs.map((s) => play(level, s).hash);
      const b = seqs.slice().reverse().map((s) => play(level, s).hash).reverse();
      const same = a.filter((h, k) => h === b[k]).length;
      verdict(same === seqs.length, `same shots, same result: ${same}/${seqs.length} three-shot games identical to the last bit (${new Set(a).size} different outcomes)`);
    }

    // 3. every single shot on the grid
    const singles: Shot[][] = [];
    for (const kind of KINDS) if (level.seeds[kind]) for (const angle of ANGLES) for (const power of POWERS) singles.push([{ kind, angle, power }]);
    const one = await pool(file, singles);
    const wins = one.filter((r) => r.won);
    const pct = (100 * wins.length) / one.length;
    const limit = i >= 3 ? 10 : 100;
    verdict(pct <= limit, `single shots that win: ${wins.length}/${one.length} = ${pct.toFixed(1)}%${i >= 3 ? ' (limit 10%)' : ' (10% limit starts at level 4)'}`);
    for (const k of KINDS) { const g = one.filter((r) => r.shots[0].kind === k); say(`        ${k}: ${g.filter((r) => r.won).length}/${g.length} win, ${g.filter((r) => r.kills > 0 && !r.won).length} clear some machines`); }

    // 4. look for wins the way a player would: keep the promising attempts and add one more shot
    let seed = 12345;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    const total = level.seeds.vine + level.seeds.mushroom;
    let proof: Shot[] | undefined = wins[0]?.shots, pre = one.filter((r) => !r.won);
    for (let depth = 2; depth <= total && pre.length && (depth <= 2 || !proof); depth++) {
      const best = Math.max(...pre.map((r) => r.kills));
      const good = pre.filter((r) => r.kills === best), any = pre.filter((r) => r.plants > 0);
      const jobs: Shot[][] = [];
      for (let k = 0; k < 40000 && jobs.length < 1500; k++) {
        const base = pick(k % 3 && good.length ? good : any.length ? any : pre).shots, kind = pick(KINDS);
        if (base.filter((s) => s.kind === kind).length < level.seeds[kind]) jobs.push([...base, { kind, angle: pick(ANGLES), power: pick(POWERS) }]);
      }
      const res = await pool(file, jobs), w = res.filter((r) => r.won);
      say(`        ${depth} shots, last one random: ${w.length}/${res.length} win = ${((100 * w.length) / res.length).toFixed(1)}%`);
      proof ??= w[0]?.shots;
      pre = res.filter((r) => !r.won);
    }
    const p = proof ? play(level, proof) : null;
    verdict(!!p?.won, `can be won, ${p?.stars ?? 0} stars: ${proof ? proof.map((s) => `${s.kind} ${s.angle}° at ${Math.round(s.power * 100)}%`).join(', then ') : 'no win found'}`);
    if (proof && i === 0) { mkdirSync('reports', { recursive: true }); writeFileSync('reports/plan.json', JSON.stringify({ shots: proof, afterFirst: play(level, [proof[0]]).hash }) + '\n'); }

    // 5. a browser with a slightly different maths library must still agree
    {
      const seqs = singles.filter((_, k) => k % 37 === 0).map((s) => [...s, { kind: 'mushroom' as const, angle: 45, power: 0.8 }]);
      const run = (skew: string) => new Promise<string[]>((done, fail) => { const w = fork(new URL('./skewed.ts', import.meta.url).pathname, [skew], { execArgv: process.execArgv }); w.on('message', (m) => { done(m as string[]); w.disconnect(); }); w.on('error', fail); w.send({ level, seqs }); });
      const [a, b] = await Promise.all([run('0'), run('1')]);
      const same = a.filter((h, k) => h === b[k]).length;
      verdict(same === a.length, `another phone's maths, same result: ${same}/${a.length} identical`);
    }
  }
  say(`\n${bad ? bad + ' FAILED' : 'ALL PASSED'}`);
  mkdirSync('reports', { recursive: true });
  writeFileSync('reports/check.txt', lines.join('\n').trimStart() + '\n');
  process.exit(bad ? 1 : 0);
}
