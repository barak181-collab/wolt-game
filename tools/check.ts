/** Checks levels without a screen. Usage: npm run check            every level
 *                                         npm run check -- 4 7     only levels 4 and 7 */
import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Sim } from '../src/sim/sim';
import { KINDS } from '../src/sim/types';
import type { LevelDef, Shot } from '../src/sim/types';
import { ANGLES, POWERS, play } from './run';

const dir = new URL('../src/levels/', import.meta.url);
const files = readdirSync(dir).filter((f) => /^level\d+\.json$/.test(f)).sort();
const load = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as LevelDef;
type Job = { shots: Shot[]; inert?: boolean };
type Seq = { shots: Shot[]; won: boolean; kills: number; dead: string; plants: number; steps: number; phaseWon: boolean };

if (process.send) {
  process.on('message', ({ file, jobs }: { file: string; jobs: Job[] }) => {
    const level = load(file);
    process.send!(jobs.map(({ shots, inert }) => { const r = play(level, shots, inert); return { shots, won: r.won && r.shots === shots.length, kills: r.kills, dead: r.dead, plants: r.plants, steps: r.steps, phaseWon: r.won }; }));
  });
} else await main();

/** Workers stay up for the whole run; results come back in the order asked. */
function makePool() {
  const queue: { file: string; jobs: Job[]; done: (r: Seq[]) => void }[] = [];
  const idle: ReturnType<typeof fork>[] = [];
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!; w.once('message', (r) => { idle.push(w); q.done(r as Seq[]); pump(); }); w.send({ file: q.file, jobs: q.jobs }); } };
  const all = Array.from({ length: availableParallelism() }, () => { const w = fork(new URL(import.meta.url).pathname, { execArgv: process.execArgv }); w.on('exit', (c) => { if (c) { console.error('worker died', c); process.exit(1); } }); idle.push(w); return w; });
  return {
    async run(file: string, jobs: Job[]): Promise<Seq[]> {
      const parts: Promise<Seq[]>[] = [];
      for (let i = 0; i < jobs.length; i += 30) parts.push(new Promise((done) => { queue.push({ file, jobs: jobs.slice(i, i + 30), done }); }));
      pump();
      return (await Promise.all(parts)).flat();
    },
    close() { for (const w of all) w.disconnect(); },
  };
}

async function main() {
  const only = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number), t0 = Date.now();
  const pool = makePool();
  const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
  const plans: Record<string, { shots: Shot[]; stars: number; afterFirst: string }> = {};

  const level1 = async (file: string, i: number) => {
    const level = load(file), out = [`\n${file} (${level.id})`];
    let bad = 0;
    const say = (s: string) => out.push(s);
    const verdict = (ok: boolean, s: string) => { say(`  ${ok ? 'PASS' : 'FAIL'}  ${s}`); if (!ok) bad++; };
    const kinds = KINDS.filter((k) => level.seeds[k]), total = kinds.reduce((n, k) => n + level.seeds[k]!, 0);

    { // stands still for 30 s with nobody touching it
      const sim = new Sim(level), all = [...sim.blocks, ...sim.machines], authored = [...level.blocks, ...level.machines];
      const start = all.map((o) => { const p = o.body.getPosition(); return { x: p.x, y: p.y, a: o.body.getAngle() }; });
      let drift = 0;
      for (let k = 0; k < 1800; k++) {
        sim.forceStep();
        all.forEach((o, j) => { if (!o.alive) { drift = 99; return; } const p = o.body.getPosition(); drift = Math.max(drift, Math.hypot(p.x - start[j].x, p.y - start[j].y), Math.abs(o.body.getAngle() - start[j].a)); });
      }
      const settle = Math.max(...start.map((s, j) => Math.abs(s.x - authored[j].x) * 5 + Math.abs(s.y - authored[j].y)));
      verdict(drift < 0.02 && settle < 0.12, `stable for 30 s: moved ${(drift * 100).toFixed(2)} cm at most, settling while loading ${(settle * 100).toFixed(1)} cm`);
    }
    { // same shots, same result, however many games came before
      const seqs: Shot[][] = [];
      for (let k = 0; k < 24; k++) { const left = { ...level.seeds }, q: Shot[] = []; for (let n = 0; n < Math.min(3, total); n++) { const av = kinds.filter((x) => left[x]! > 0), kind = av[(k + n) % av.length]; left[kind]!--; q.push({ kind, angle: (k * 7 + n * 13) % 60, power: 0.6 + ((k * 3 + n * 5) % 9) * 0.05 }); } seqs.push(q); }
      const a = seqs.map((s) => play(level, s).hash), b = seqs.slice().reverse().map((s) => play(level, s).hash).reverse();
      const same = a.filter((h, k) => h === b[k]).length;
      const run = (skew: string) => new Promise<string[]>((done, fail) => { const w = fork(new URL('./skewed.ts', import.meta.url).pathname, [skew], { execArgv: process.execArgv }); w.on('message', (m) => { done(m as string[]); w.disconnect(); }); w.on('error', fail); w.send({ level, seqs }); });
      const c = await run('1'), other = a.filter((h, k) => h === c[k]).length;
      verdict(same === seqs.length && other === seqs.length, `same shots, same result: ${same}/${seqs.length} identical here, ${other}/${seqs.length} identical with another phone's maths`);
    }

    const singles: Job[] = [];
    for (const kind of kinds) for (const angle of ANGLES) for (const power of POWERS) singles.push({ shots: [{ kind, angle, power }] });
    const one = await pool.run(file, singles), wins = one.filter((r) => r.won);
    verdict(i < 3 || wins.length / one.length <= 0.1, `single shots that win: ${wins.length}/${one.length} = ${pct(wins.length, one.length)}${i >= 3 ? ' (limit 10%)' : ' (10% limit starts at level 4)'}`);
    for (const k of kinds) { const g = one.filter((r) => r.shots[0].kind === k); say(`        ${k}: wins ${pct(g.filter((r) => r.won).length, g.length)}, clears ${level.machines.map((_, m) => `#${m + 1} ${pct(g.filter((r) => r.dead[m] === '1').length, g.length)}`).join(' ')}`); }

    const secs = one.map((r) => r.steps / 60).sort((a, b) => a - b);
    say(`        a shot takes ${secs[secs.length >> 1].toFixed(1)} s until the next, ${secs[Math.floor(secs.length * 0.95)].toFixed(1)} s at the slow end`);

    // look for wins the way a player would: keep the promising attempts and add one more shot
    let seed = 12345 + i;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    let found = wins.map((r) => r.shots), pre = one.filter((r) => !r.won);
    const multi: Seq[] = [];
    for (let depth = 2; depth <= total && pre.length && (depth <= 2 || found.length < 6); depth++) {
      const best = Math.max(...pre.map((r) => r.kills)), good = pre.filter((r) => r.kills === best), any = pre.filter((r) => r.plants > (level.grown?.length ?? 0));
      const jobs: Job[] = [];
      for (let k = 0; k < 40000 && jobs.length < 1200; k++) {
        const base = pick(k % 3 && good.length ? good : any.length ? any : pre).shots, kind = pick(kinds);
        if (base.filter((s) => s.kind === kind).length < level.seeds[kind]!) jobs.push({ shots: [...base, { kind, angle: pick(ANGLES), power: pick(POWERS) }] });
      }
      const res = await pool.run(file, jobs), w = res.filter((r) => r.won);
      say(`        ${depth} shots, last one random: ${pct(w.length, res.length)} win`);
      multi.push(...w); pre = res.filter((r) => !r.won);
      if (i >= 3 || !found.length) found = [...found, ...w.map((r) => r.shots)];
    }
    // the fair way to compare difficulty: someone who fires at random until the bag is empty
    const blind: Job[] = Array.from({ length: 800 }, () => {
      const bag = kinds.flatMap((k) => Array<typeof k>(level.seeds[k]!).fill(k)), shots: Shot[] = [];
      while (bag.length) shots.push({ kind: bag.splice(Math.floor(rnd() * bag.length), 1)[0], angle: pick(ANGLES), power: pick(POWERS) });
      return { shots };
    });
    const luck = (await pool.run(file, blind)).filter((r) => r.phaseWon).length;
    say(`        difficulty: firing blindly until the seeds run out wins ${pct(luck, blind.length)} of games`);
    // do the plants matter? replay every win with seeds that never sprout
    const allWins = [...wins, ...multi];
    if (allWins.length) { const dead = await pool.run(file, allWins.slice(0, 400).map((r) => ({ shots: r.shots, inert: true }))); const n = dead.filter((r) => r.won).length; verdict(i < 3 || n / dead.length <= 0.25, `the plants matter: ${pct(n, dead.length)} of wins still work if nothing grows${i < 3 ? '' : ' (limit 25%)'}`); }

    // the kindest win: nudge each shot a little, as a thumb would, and count how often it still works
    let proof: Shot[] | undefined, kind = -1;
    const step = Math.max(1, Math.floor(found.length / 24)), cand = found.filter((_, k) => k % step === 0).slice(0, 24);
    const nudges: [number, number][] = [[-1.5, 0], [1.5, 0], [0, -0.03], [0, 0.03], [-1, -0.02], [1, 0.02], [1, -0.02], [-1, 0.02]];
    const tries = cand.flatMap((c) => c.flatMap((_, k) => nudges.map(([a, p]) => ({ shots: c.map((s, n) => (n === k ? { ...s, angle: s.angle + a, power: s.power + p } : s)) }))));
    const res = await pool.run(file, tries);
    let at = 0;
    for (const c of cand) { const n = c.length * nudges.length, ok = res.slice(at, at + n).filter((r) => r.won).length / n; at += n; if (ok > kind) { kind = ok; proof = c; } }
    const p = proof ? play(level, proof) : null;
    verdict(!!p?.won, `can be won: ${proof ? proof.map((s) => `${s.kind} ${s.angle}° at ${Math.round(s.power * 100)}%`).join(', then ') + ` (${p!.stars} stars)` : 'no win found'}`);
    verdict(kind >= 0.4, `not a fluke: that win survives ${pct(kind, 1)} of small slips of the thumb (at least 40%)`);
    if (proof) plans[level.id] = { shots: proof, stars: p!.stars, afterFirst: play(level, [proof[0]]).hash };
    console.log(out.join('\n'));
    return { out, bad };
  };

  const chosen = files.map((f, i) => [f, i] as const).filter(([, i]) => !only.length || only.includes(i + 1));
  const res = await Promise.all(chosen.map(([f, i]) => level1(f, i)));
  pool.close();
  const bad = res.reduce((n, r) => n + r.bad, 0), end = `\n${chosen.length} levels, ${bad ? bad + ' FAILED' : 'ALL PASSED'} (${Math.round((Date.now() - t0) / 1000)} s)`;
  console.log(end);
  if (!only.length) { mkdirSync('reports', { recursive: true }); writeFileSync('reports/check.txt', res.flatMap((r) => r.out).join('\n').trimStart() + '\n' + end + '\n'); writeFileSync('reports/plan.json', JSON.stringify(plans, null, 1) + '\n'); }
  process.exit(bad ? 1 : 0);
}
