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
type Seq = { shots: Shot[]; won: boolean; kills: number; dead: string; plants: number; steps: number; phaseWon: boolean; bloom: number; near: number; used: number };

if (process.send) {
  process.on('message', ({ file, jobs }: { file: string; jobs: Job[] }) => {
    const level = load(file);
    process.send!(jobs.map(({ shots, inert }) => { const r = play(level, shots, inert); return { shots, won: r.won && r.shots === shots.length, kills: r.kills, dead: r.dead, plants: r.plants, steps: r.steps, phaseWon: r.won, bloom: r.bloom, near: r.near, used: r.shots }; }));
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
  const plans: Record<string, { shots: Shot[]; bloom: number; afterFirst: string }> = {};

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
    verdict(!wins.length, `no single shot wins: ${wins.length} of ${one.length}`);
    const secs = one.map((r) => r.steps / 60).sort((a, b) => a - b);
    say(`        a shot takes ${secs[secs.length >> 1].toFixed(1)} s until the next, ${secs[Math.floor(secs.length * 0.95)].toFixed(1)} s at the slow end`);

    let seed = 12345 + i;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    // someone who fires at random until the bag is empty: the fair way to compare difficulty
    const blind: Job[] = Array.from({ length: 1500 }, () => {
      const bag = kinds.flatMap((k) => Array<typeof k>(level.seeds[k]!).fill(k)), shots: Shot[] = [];
      while (bag.length) shots.push({ kind: bag.splice(Math.floor(rnd() * bag.length), 1)[0], angle: pick(ANGLES), power: pick(POWERS) });
      return { shots };
    });
    const played = await pool.run(file, blind), luck = (100 * played.filter((r) => r.phaseWon).length) / blind.length;
    // the same games with seeds that never sprout must all be lost
    const barren = (await pool.run(file, blind.map((j) => ({ ...j, inert: true })))).filter((r) => r.phaseWon).length;
    verdict(!barren, `without plants nobody wins: ${barren} of ${blind.length} whole games`);
    say(`        difficulty: firing blindly until the seeds run out wins ${luck.toFixed(1)}% of games`);

    // look for wins the way a player would: keep the promising attempts and add one more shot
    let pre = one; const all: Seq[] = [];
    for (let depth = 2; depth <= total && pre.length && (depth <= 2 || all.length < 40); depth++) {
      const best = Math.max(...pre.map((r) => r.kills)), good = pre.filter((r) => r.kills === best), any = pre.filter((r) => r.plants > 0);
      const close = [...(good.length > 60 ? good : any)].sort((a, b) => a.near - b.near).slice(0, 150);
      const jobs: Job[] = [];
      for (let k = 0; k < 60000 && jobs.length < 2400; k++) {
        const base = pick([good, any, close][k % 3].length ? [good, any, close][k % 3] : pre).shots, kind = pick(kinds);
        if (base.filter((s) => s.kind === kind).length < level.seeds[kind]!) jobs.push({ shots: [...base, { kind, angle: pick(ANGLES), power: pick(POWERS) }] });
      }
      const res = await pool.run(file, jobs), w = res.filter((r) => r.won);
      say(`        ${depth} shots, searching: ${w.length} wins in ${res.length} tries, up to ${Math.max(...res.map((r) => r.kills))} of ${level.machines.length} machines freed`);
      all.push(...w); pre = res.filter((r) => !r.won);
    }
    if (all.length) {
      const n = (await pool.run(file, all.slice(0, 600).map((r) => ({ shots: r.shots, inert: true })))).filter((r) => r.won).length;
      verdict(!n, `every win leans on an earlier plant: ${n} of ${Math.min(600, all.length)} wins survive without them`);
      const short = Math.min(...all.map((r) => r.shots.length));
      say(`        shortest win: ${short} shots; kinds used in short wins: ${[...new Set(all.filter((r) => r.shots.length === short).map((r) => [...new Set(r.shots.map((s) => s.kind))].sort().join('+')))].join(' or ')}`);
      if (kinds.length > 1) { // 6000 more games, cut off at the moment they are won: a sample big enough to trust
        const more: Job[] = Array.from({ length: 6000 }, () => { const bag = kinds.flatMap((k) => Array<typeof k>(level.seeds[k]!).fill(k)), shots: Shot[] = []; while (bag.length) shots.push({ kind: bag.splice(Math.floor(rnd() * bag.length), 1)[0], angle: pick(ANGLES), power: pick(POWERS) }); return { shots }; });
        const got = (await pool.run(file, more)).filter((r) => r.phaseWon), used = got.map((r) => r.shots.slice(0, r.used).map((s) => s.kind)), skip = kinds.map((k) => [k, used.filter((u) => !u.includes(k)).length] as const);
        const worst = Math.max(...skip.map((s) => s[1]));
        verdict(worst / got.length <= 0.15, `every seed in the bag has a job: of ${got.length} wins, ${skip.map(([k, n]) => `${pct(n, got.length)} did without ${k}`).join(', ')} (at most 15%)`);
      }
      say(`        typical bloom: ${[...new Set(all.map((r) => r.shots.length))].sort().map((n) => { const b = all.filter((r) => r.shots.length === n).map((r) => r.bloom).sort((x, y) => x - y); return `${b[b.length >> 1]}% (best ${b[b.length - 1]}%) in ${n} shots`; }).join(', ')}`);
      verdict(all.some((r) => r.bloom === 100), 'a garden in full bloom (100%) is possible');
    }
    const found = all.sort((a, b) => a.shots.length - b.shots.length || b.bloom - a.bloom).slice(0, 48).map((r) => r.shots);

    // the kindest win: nudge each shot a little, as a thumb would, and count how often it still works
    let proof: Shot[] | undefined, kind = -1;
    const step = Math.max(1, Math.floor(found.length / 32)), cand = found.filter((_, k) => k % step === 0).slice(0, 32);
    const nudges: [number, number][] = [[-1.5, 0], [1.5, 0], [0, -0.03], [0, 0.03], [-1, -0.02], [1, 0.02], [1, -0.02], [-1, 0.02]];
    const tries = cand.flatMap((c) => c.flatMap((_, k) => nudges.map(([a, p]) => ({ shots: c.map((s, n) => (n === k ? { ...s, angle: s.angle + a, power: s.power + p } : s)) }))));
    const res = await pool.run(file, tries);
    let at = 0;
    for (const c of cand) { const n = c.length * nudges.length, ok = res.slice(at, at + n).filter((r) => r.won).length / n; at += n; if (ok > kind) { kind = ok; proof = c; } }
    const p = proof ? play(level, proof) : null;
    verdict(!!p?.won, `can be won: ${proof ? proof.map((s) => `${s.kind} ${s.angle}° at ${Math.round(s.power * 100)}%`).join(', then ') + ` (${p!.bloom}% in bloom)` : 'no win found'}`);
    verdict(kind >= 0.4, `not a fluke: that win survives ${pct(kind, 1)} of small slips of the thumb (at least 40%)`);
    if (proof) plans[level.id] = { shots: proof, bloom: p!.bloom, afterFirst: play(level, [proof[0]]).hash };
    console.log(out.join('\n'));
    return { out, bad, luck };
  };

  const chosen = files.map((f, i) => [f, i] as const).filter(([, i]) => !only.length || only.includes(i + 1));
  const res = await Promise.all(chosen.map(([f, i]) => level1(f, i)));
  pool.close();
  const curve = [`\ndifficulty from level to level, blind wins: ${res.map((r) => r.luck.toFixed(1) + '%').join('  ')}`];
  let steep = 0;
  res.forEach((r, k) => { if (!k || chosen[k][1] !== chosen[k - 1][1] + 1) return; const q = r.luck / res[k - 1].luck; if (q < 0.55 || q > 1.1) { steep++; curve.push(`  FAIL  level ${chosen[k][1]} to ${chosen[k][1] + 1}: ${q > 1 ? 'gets easier' : 'too big a jump'} (x${q.toFixed(2)}, allowed 0.55 to 1.10)`); } });
  if (!steep) curve.push('  PASS  no level is much harder, or easier, than the one before it (x0.55 to x1.10)');
  console.log(curve.join('\n'));
  const bad = res.reduce((n, r) => n + r.bad, steep), end = `\n${chosen.length} levels, ${bad ? bad + ' FAILED' : 'ALL PASSED'} (${Math.round((Date.now() - t0) / 1000)} s)`;
  console.log(end);
  if (!only.length) { mkdirSync('reports', { recursive: true }); writeFileSync('reports/check.txt', [...res.flatMap((r) => r.out), ...curve].join('\n').trimStart() + '\n' + end + '\n'); writeFileSync('reports/plan.json', JSON.stringify(plans, null, 1) + '\n'); }
  process.exit(bad ? 1 : 0);
}
