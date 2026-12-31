/** Hint check: a player who only follows the hint button wins every level; and after a stray shot or two the button still tells the truth. */
import { readFileSync, readdirSync } from 'node:fs';
import { fork } from 'node:child_process';
import type { LevelDef, SeedKind, Shot } from '../src/sim/types';
import { solve } from '../src/game/solver';
import { shotThrough, spotOf } from '../src/game/aim';
import { ANGLES, POWERS, play } from './run';
const dir = new URL('../src/levels/', import.meta.url), plans = JSON.parse(readFileSync(new URL('hints.json', dir), 'utf8')) as Record<string, Shot[]>;
const ask = (l: LevelDef, done: Shot[]) => { const g = solve(l, done, plans[l.id]); for (;;) { const r = g.next(); if (r.done) return r.value; } };
function test(l: LevelDef): string[] {
  const out: string[] = [], follow = (done: Shot[]) => { const q = [...done]; for (;;) { const h = ask(l, q); if (!h) return null; q.push(shotThrough(h.step.shot.kind, spotOf(h.step.shot))!); const r = play(l, q); if (r.won) return q; if (!r.ready) return null; } };
  const clean = follow([]);
  out.push(`${clean ? 'PASS' : 'FAIL'}  ${l.id}: following only the hints wins in ${clean?.length} shots (${clean?.map((s) => s.kind).join(', ')})`);
  let s = 5; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296, pick = <T,>(x: T[]) => x[Math.floor(rnd() * x.length)];
  let ok = 0, honest = 0, broken = 0, ms = 0;
  for (let n = 0; n < 20; n++) {
    const kinds = Object.keys(l.seeds) as SeedKind[], q: Shot[] = [{ kind: pick(kinds), angle: pick(ANGLES), power: pick(POWERS) }]; if (n % 2) q.push({ kind: pick(kinds), angle: pick(ANGLES), power: pick(POWERS) });
    const r = play(l, q); if (r.won || !r.ready) continue;
    const t = performance.now(), h = ask(l, q); ms = Math.max(ms, performance.now() - t);
    if (!h) honest++; else if (follow(q)) ok++; else broken++;
  }
  out.push(`${broken || ok < honest ? 'FAIL' : 'PASS'}  ${l.id}: after 1-2 stray shots the hints still won ${ok} games, said "start again" in ${honest}, and misled in ${broken} (longest search ${Math.round(ms)} ms)`);
  return out;
}
const load = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as LevelDef;
if (process.send) process.on('message', (f: string) => { process.send!(test(load(f))); });
else {
  const files = readdirSync(dir).filter((f) => /^level/.test(f)).sort(), todo = [...files], res = new Map<string, string[]>();
  await Promise.all([0, 1, 2, 3].map(() => new Promise<void>((done) => { const w = fork(new URL(import.meta.url).pathname, { execArgv: process.execArgv }); let f: string | undefined; const next = () => { f = todo.shift(); if (f) w.send(f); else { w.disconnect(); done(); } }; w.on('message', (m) => { res.set(f!, m as string[]); next(); }); next(); })));
  const out = files.flatMap((f) => res.get(f)!), bad = out.filter((x) => x.startsWith('FAIL')).length;
  console.log(out.join('\n') + `\n${bad ? bad + ' FAILED' : 'ALL PASSED'}`); process.exit(bad ? 1 : 0);
}
