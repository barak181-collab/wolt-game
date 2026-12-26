// Reputation, money, scoring and street events.
import { createCar, stepCar } from './vehicle.js'; import { followLine, nearestOn } from './driver.js'; import { sample } from './nav.js'; import { createRng, hashSeed } from './rng.js';
export const REP = ['speed', 'style', 'build', 'crew', 'outlaw'];
export const PARTS = { engine: { name: 'מנוע', cost: [4000, 9000, 18000] }, tires: { name: 'צמיגים', cost: [3000, 7000, 14000] }, nitro: { name: 'ניטרו', cost: [3500, 8000, 15000] } };
export const RIVALS = [{ name: 'נועה', color: '#d8dde2' }, { name: 'רוקו', color: '#c8451b' }, { name: 'דין', color: '#2a4f8f' }];
export const levelOf = rep => 1 + Math.floor(Math.sqrt(rep / 900));

export function createCareer(saved = {}) {
  const c = { rep: Object.assign(Object.fromEntries(REP.map(k => [k, 0])), saved.rep), cash: saved.cash ?? 2500, parts: Object.assign({ engine: 0, tires: 0, nitro: 0 }, saved.parts), look: Object.assign({ paint: 0, wrap: 0, glow: 0, setup: .65 }, saved.look), best: { ...saved.best } };
  Object.defineProperties(c, { total: { get: () => REP.reduce((s, k) => s + c.rep[k], 0) }, level: { get: () => levelOf(c.total) } });
  return Object.assign(c, { award(k, n) { c.rep[k] += Math.round(n); },
    buy(part) { const cost = PARTS[part].cost[c.parts[part]]; if (cost === undefined || c.cash < cost) return false; c.cash -= cost; c.parts[part]++; c.award('build', 250); return true; }, save: () => JSON.parse(JSON.stringify({ rep: c.rep, cash: c.cash, parts: c.parts, look: c.look, best: c.best })) });
}

/** Turns driving into points. A combo banks when the driver settles down and is lost in a crash. */
export function createScorer(career) {
  const s = { combo: 0, chain: 1, kind: '', quiet: 0, drift: 0, longest: 0, events: [] }, gaps = new Map();
  s.update = (dt, car, traffic) => {
    let busy = false; if (car.drifting && car.speed > 8 && Math.abs(car.slip) > .16) { const v = car.speed * Math.min(1.1, Math.abs(car.slip)) * 11 * dt; s.combo += v * s.chain; s.drift += dt; s.kind = 'דריפט'; busy = true; } else if (s.drift > 0) { s.longest = Math.max(s.longest, s.drift); if (s.drift > 1.2) s.chain = Math.min(5, s.chain + .5); s.drift = 0; }
    if (car.speed > 47 && !car.drifting) { s.combo += (car.speed - 40) * 1.6 * dt * s.chain; s.kind = 'מהירות'; busy = true; }
    for (const t of traffic) { if (!t.live || t.wreck) continue; const d = Math.hypot(t.x - car.x, t.z - car.z), was = gaps.get(t.id); if (d < 3.7 && car.speed > 20 && Math.hypot(car.vx - t.vx, car.vz - t.vz) > 12) gaps.set(t.id, Math.min(was ?? 9, d)); else if (was !== undefined) { gaps.delete(t.id); if (d < 14 && car.impact < 1) { s.combo += 120 * s.chain; s.chain = Math.min(5, s.chain + .25); s.kind = 'כמעט'; s.events.push({ type: 'near' }); busy = true; } } }
    if (car.impact > 7) { if (s.combo > 60) s.events.push({ type: 'lost', points: Math.round(s.combo) }); s.combo = 0; s.chain = 1; gaps.clear(); return; }
    s.quiet = busy ? 0 : s.quiet + dt; if (s.quiet > 1.6 && s.combo > 0) { const n = Math.round(s.combo); if (n > 20) { career.award(s.kind === 'מהירות' ? 'speed' : 'style', n); career.cash += Math.round(n * .4); s.events.push({ type: 'banked', points: n, chain: s.chain }); } s.combo = 0; s.chain = 1; }
  };
  return s;
}

export const EVENT_KINDS = { sprint: { name: 'ספרינט', rep: 'speed' }, drift: { name: 'אזור דריפט', rep: 'style' }, trial: { name: 'נגד השעון', rep: 'speed' }, outlaw: { name: 'מבוקש', rep: 'outlaw' } };
/** Fixed event starts spread over the city, each with its own route. */
export function planEvents(city, nav) {
  const r = createRng(hashSeed(city.seed, 77)), kinds = ['sprint', 'drift', 'trial', 'sprint', 'outlaw', 'drift', 'sprint', 'trial', 'drift', 'sprint'], out = [], N = city.nodes.filter(n => n.edges.length > 2);
  const titles = ['קו הנמל', 'שדרות הנאון', 'הטבעת', 'חוצה מרכז', 'חם בגב', 'פינת הברזל', 'ריצת זכוכית', 'צפון־דרום', 'אורות צהובים', 'מיל אחרון'];
  for (let t = 0; out.length < kinds.length && t < 900; t++) { const a = r.pick(N), b = r.pick(N), kind = kinds[out.length], far = Math.hypot(a.x - b.x, a.z - b.z), span = kind === 'drift' ? [260, 480] : [650, 1200]; if (far < span[0] || far > span[1] || out.some(o => Math.hypot(o.x - a.x, o.z - a.z) < 170)) continue; const mid = r.pick(N), first = nav.route(a.id, mid.id), rest = nav.route(mid.id, b.id); let ids = kind === 'drift' ? nav.route(a.id, b.id) : [...first, ...rest.slice(1)]; if (!ids || new Set(ids).size < ids.length) continue; const line = nav.trace(ids), [x, z, heading] = sample(line, 16); if (line.length > 3400) continue; out.push({ id: out.length, kind, title: titles[out.length], x, z, heading, line, length: line.length, gates: ids.slice(1).map(n => [city.nodes[n].x, city.nodes[n].z]), target: kind === 'drift' ? Math.round(line.length * 2.2 / 50) * 50 : kind === 'trial' ? Math.round(line.length / 27) : 0 }); }
  return out;
}

export function createRace(ev, world, career) {
  const rivals = ev.kind === 'sprint' ? RIVALS.map((p, i) => { const [x, z, h] = sample(ev.line, 16 + 7 * (i >> 1) + 5), o = i % 2 ? 2.3 : -2.3; return { ...p, car: createCar(x - Math.cos(h) * o, z + Math.sin(h) * o, h, .3), input: {}, brain: { line: ev.line, s: 20 }, pace: .8 + i * .07 }; }) : [];
  const race = { ev, rivals, phase: 'count', clock: 3.4, time: 0, gate: 0, s: 16, place: rivals.length + 1, score: 0, result: null };
  race.update = (dt, me, bodies, gained = 0) => {
    if (race.phase === 'count') { race.clock -= dt; if (race.clock <= 0) race.phase = 'run'; return; } if (race.phase !== 'run') return; race.time += dt; race.score += gained; const [s, off] = nearestOn(ev.line, me.x, me.z, race.s, 90); race.off = off; if (off < 26) race.s = Math.max(race.s, s); while (race.gate < ev.gates.length && Math.hypot(ev.gates[race.gate][0] - me.x, ev.gates[race.gate][1] - me.z) < 30) race.gate++;
    race.place = 1; for (const v of rivals) { const ahead = v.brain.s - race.s, band = Math.max(.72, Math.min(1.22, 1 - ahead * .0016)); followLine(v.brain, v.car, v.input, dt, { pace: v.pace * band, others: bodies, limit: 52 * v.pace * band + 8 }); if ((v.brain.jams ?? 0) > 2) { const [x, z, h] = sample(ev.line, v.brain.s + 4); Object.assign(v.car, createCar(x, z, h, .3)); v.brain.jams = 0; } stepCar(v.car, v.done ? { gas: 0, brake: 1, steer: 0 } : v.input, { collide: c => world.collide(c, bodies), surface: world.surface }, dt); if (v.brain.s > ev.length - 14) v.done ??= race.time; if (v.done || v.brain.s > race.s) race.place++; }
    const over = race.s > ev.length - 14; if (over || (ev.kind === 'trial' && race.time > ev.target)) finish(over);
  };
  const finish = over => { const won = ev.kind === 'sprint' ? race.place === 1 : ev.kind === 'drift' ? race.score >= ev.target : over; race.phase = 'done'; const rep = won ? 900 : 260, cash = won ? 3200 : 500; career.award(EVENT_KINDS[ev.kind].rep, rep); if (ev.kind === 'sprint') career.award('crew', won ? 300 : 120); career.cash += cash; race.result = { won, rep, cash, place: race.place, time: race.time, score: Math.round(race.score) }; if (over && !(career.best[ev.id] <= race.time)) career.best[ev.id] = race.time; };
  return race;
}
