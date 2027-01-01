/** Finds the clearest way to win each level, for the hint button: as few seeds as possible, every one of them needed, forgiving of a clumsy thumb.
 *  Usage: tsx tools/hints.ts [level numbers]. Writes src/levels/hints.json. */
import { fork } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { KINDS } from '../src/sim/types';
import type { LevelDef, Shot } from '../src/sim/types';
import { shotThrough, spotOf } from '../src/game/aim';
import { Sim } from '../src/sim/sim';
import { ANGLES, POWERS, play } from './run';

const dir = new URL('../src/levels/', import.meta.url), load = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as LevelDef;
const CALM = ANGLES.filter((a) => a >= -15 && a <= 50); // easy to point at, easy to follow
const NUDGE = Array.from({ length: 8 }, (_, d) => [Math.cos((d * Math.PI) / 4), Math.sin((d * Math.PI) / 4)]);
function find(l: LevelDef): { shots: Shot[]; ease: number; odd: number } | null {
  let s = 99; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296, pick = <T,>(x: T[]) => x[Math.floor(rnd() * x.length)];
  const kinds = KINDS.filter((k) => l.seeds[k]), fits = (q: Shot[]) => kinds.every((k) => q.filter((x) => x.kind === k).length <= l.seeds[k]!);
  // a shot that is easy to understand: an open way to the firefly, and it lands about where it will grow
  const plain = (q: Shot[]) => { let bad = 0; const sim = new Sim(l); for (const x of q) { const w = spotOf(x), y = l.launcher.y + w.y; let at: { x: number; y: number } | null = null, n = 0; const helped = sim.plants.length > 0; sim.launch(x); while (sim.phase === 'moving') { sim.step(); n++; const s = sim.seed; if (s && s.touched >= 0 && !at) { const p = s.body.getPosition(); at = { x: p.x, y: p.y }; if (n < 34) bad++; else if (n > 44) bad += 0.4; } // best of all: the ring sits right where the seed lands
      const g = sim.events.find((e) => e.t === 'root'); if (g?.t === 'root' && at && !helped && (Math.abs(g.x - at.x) > 3.2 || at.y - g.y > 0.9)) bad++; sim.events.length = 0; } if (y < 0.15) bad++; } return bad; };
  let pre: { shots: Shot[]; near: number; kills: number }[] = [{ shots: [], near: 99, kills: 0 }], wins: Shot[][] = [];
  for (let depth = 1; depth <= 6 && wins.filter((q) => !plain(q)).length < 3 && (!wins.length || depth <= wins[0].length + 1); depth++) {
    const next: typeof pre = [], top = Math.max(...pre.map((p) => p.kills)), good = pre.filter((p) => p.kills === top), close = [...good].sort((a, b) => a.near - b.near).slice(0, 80);
    const aimed = (): Shot | null => shotThrough(pick(kinds), { x: 1.5 + rnd() * (l.world.width - 5), y: pick([0.34, 0.34, 0.5, 1, 1.5, 2, 2.9, 3.2]) - l.launcher.y });
    for (let n = 0; n < (depth > 3 ? 2500 : 4000); n++) {
      const q = [...pick(n % 3 ? good : close).shots, (n % 2 && aimed()) || { kind: pick(kinds), angle: pick(n % 4 ? CALM : ANGLES), power: pick(POWERS) }];
      if (!fits(q) || !shotThrough(q[depth - 1].kind, spotOf(q[depth - 1]))) continue;
      const r = play(l, q);
      if (r.won && r.shots === depth) { if (kinds.every((k) => q.slice(0, -1).some((s) => s.kind === k))) wins.push(q); } // a hint should show what every plant is for
      else if (r.ready && r.plants + r.kills >= depth) next.push({ shots: q, near: r.near, kills: r.kills });
    }
    pre = next; if (!pre.length) break;
  }
  const needed = (q: Shot[]) => q.every((_, k) => k === q.length - 1 || !play(l, q.filter((_, i) => i !== k)).won);
  // how often it still works when one finger movement is a little off (metres of firefly travel)
  const ease = (q: Shot[]) => { let ok = 0, all = 0; q.forEach((x, k) => { const w = spotOf(x); for (const r of [0.2, 0.45]) for (const [a, b] of NUDGE) { all++; const y = shotThrough(x.kind, { x: w.x + a * r, y: w.y + b * r }); if (y && play(l, q.map((z, i) => (i === k ? y : z))).won) ok++; } }); return ok / all; };
  const clear = (h: { shots: Shot[]; ease: number }) => h.ease - plain(h.shots) * 0.35 - h.shots.filter((x) => x.angle > 50 || x.angle < -15).length * 0.2 - h.shots.length * 0.15;
  const list = wins.filter(needed).sort((a, b) => plain(a) - plain(b)).slice(0, 40).map((shots) => ({ shots, ease: ease(shots) })).sort((a, b) => clear(b) - clear(a));
  if (!list.length) return null;
  let best = list[0]; // then polish it
  for (let n = 0; n < 40 && best.ease < 1; n++) {
    const k = Math.floor(rnd() * best.shots.length), q = best.shots.map((x, i) => (i === k ? { ...x, angle: x.angle + (rnd() - 0.5) * 8, power: Math.min(1, x.power + (rnd() - 0.5) * 0.12) } : x)).map((x) => shotThrough(x.kind, spotOf(x))!);
    if (q.some((x) => !x) || !play(l, q).won || !needed(q)) continue;
    const e = { shots: q, ease: ease(q) }; if (clear(e) > clear(best)) best = e;
  }
  return { ...best, odd: plain(best.shots) };
}
if (process.send) process.on('message', (f: string) => { process.send!(find(load(f))); });
else {
  const only = process.argv.slice(2).map(Number), files = readdirSync(dir).filter((f) => /^level/.test(f)).sort().filter((_, i) => !only.length || only.includes(i + 1)), todo = [...files].reverse();
  const file = new URL('hints.json', dir), out: Record<string, Shot[]> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  await Promise.all([0, 1, 2, 3].map(() => new Promise<void>((done) => {
    const w = fork(new URL(import.meta.url).pathname, { execArgv: process.execArgv }); let f: string | undefined;
    const next = () => { f = todo.pop(); if (f) w.send(f); else { w.disconnect(); done(); } };
    w.on('message', (m) => { const r = m as { shots: Shot[]; ease: number; odd: number } | null, id = load(f!).id; if (r) out[id] = r.shots; console.log(id, r ? `${r.shots.map((s) => `${s.kind} ${s.angle}/${s.power}`).join(', ')}  forgiving ${Math.round(r.ease * 100)}%, unclear ${r.odd}` : 'NOTHING FOUND'); next(); }); next();
  })));
  writeFileSync(file, '{\n' + Object.keys(out).sort((a, b) => +a.slice(2) - +b.slice(2)).map((k) => ` "${k}": ${JSON.stringify(out[k])}`).join(',\n') + '\n}\n');
}
