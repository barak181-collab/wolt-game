// Reputation, money, scoring and street events.
import { createCar, slipstream, stepCar } from './vehicle.js'; import { CARS, CAR_IDS, DEFAULT_CAR } from './garage.js'; import { followLine, nearestOn } from './driver.js'; import { sample } from './nav.js'; import { createRng, hashSeed } from './rng.js';
export const REP = ['speed', 'style', 'build', 'crew', 'outlaw'];
export const PARTS = { engine: { name: 'מנוע', cost: [4000, 9000, 18000] }, tires: { name: 'צמיגים', cost: [3000, 7000, 14000] }, nitro: { name: 'ניטרו', cost: [3500, 8000, 15000] } };
export const RIVALS = [{ name: 'נועה', color: '#d8dde2' }, { name: 'רוקו', color: '#c8451b' }, { name: 'דין', color: '#2a4f8f' }];
/** how far each event has been beaten: every win brings it back harder and richer */
export const TIERS = ['רחוב', 'מתקדם', 'עלית', 'אגדה'];
export const levelOf = rep => 1 + Math.floor(Math.sqrt(rep / 900));

export function createCareer(saved = {}) {
  const c = { rep: Object.assign(Object.fromEntries(REP.map(k => [k, 0])), saved.rep), cash: saved.cash ?? 2500, car: CARS[saved.car] ? saved.car : DEFAULT_CAR, cars: {}, best: { ...saved.best }, tier: { ...saved.tier }, traps: { ...saved.traps }, duels: Math.max(0, saved.duels | 0) };
  // saves from before there were four cars held one set of parts and one look: they go to the first car
  for (const id of CAR_IDS) { const old = saved.cars?.[id] ?? (id === DEFAULT_CAR && !saved.cars ? saved : {}); c.cars[id] = { parts: Object.assign({ engine: 0, tires: 0, nitro: 0 }, old.parts), look: Object.assign({ paint: CARS[id].paint, wrap: 0, glow: 0, setup: .65 }, old.look) }; }
  Object.defineProperties(c, { total: { get: () => REP.reduce((s, k) => s + c.rep[k], 0) }, level: { get: () => levelOf(c.total) }, parts: { get: () => c.cars[c.car].parts }, look: { get: () => c.cars[c.car].look }, spec: { get: () => CARS[c.car] } });
  return Object.assign(c, { award(k, n) { c.rep[k] += Math.round(n); },
    buy(part) { const cost = PARTS[part].cost[c.parts[part]]; if (cost === undefined || c.cash < cost) return false; c.cash -= cost; c.parts[part]++; c.award('build', 250); return true; }, save: () => JSON.parse(JSON.stringify({ rep: c.rep, cash: c.cash, car: c.car, cars: c.cars, best: c.best, tier: c.tier, traps: c.traps, duels: c.duels })) });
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

export const EVENT_KINDS = { sprint: { name: 'ספרינט', rep: 'speed' }, drift: { name: 'אזור דריפט', rep: 'style' }, trial: { name: 'נגד השעון', rep: 'speed' }, outlaw: { name: 'מבוקש', rep: 'outlaw' }, knock: { name: 'נוקאאוט', rep: 'speed' }, speed: { name: 'מלך המהירות', rep: 'speed' } };
/** a knockout needs a fuller grid */
const GRID = [...RIVALS, { name: 'שיר', color: '#7a2fd0' }, { name: 'אדם', color: '#1f9c6b' }];
/** brakes to a stand and stays there: a held brake would go on into reverse */
export const halt = car => { const f = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading); return { gas: 0, brake: f > 1 ? .8 : 0, steer: 0 }; };
/** km/h a camera at each junction must read, on average */
export const SPEED_MARK = 112;
/** Fixed event starts spread over the city, each with its own route. */
export function planEvents(city, nav) {
  const r = createRng(hashSeed(city.seed, 77)), kinds = ['sprint', 'drift', 'trial', 'sprint', 'outlaw', 'drift', 'sprint', 'trial', 'drift', 'sprint', 'knock', 'speed', 'knock', 'speed'], out = [], N = city.nodes.filter(n => n.edges.length > 2);
  const titles = ['קו הנמל', 'שדרות הנאון', 'הטבעת', 'חוצה מרכז', 'חם בגב', 'פינת הברזל', 'ריצת זכוכית', 'צפון־דרום', 'אורות צהובים', 'מיל אחרון', 'אחרון נשאר', 'קו אדום', 'בלי מקום שני', 'רגל על הגז'];
  for (let t = 0; out.length < kinds.length && t < 2400; t++) { const a = r.pick(N), b = r.pick(N), kind = kinds[out.length], far = Math.hypot(a.x - b.x, a.z - b.z), span = kind === 'drift' ? [260, 480] : [650, 1200]; if (far < span[0] || far > span[1] || out.some(o => Math.hypot(o.x - a.x, o.z - a.z) < 170)) continue; const mid = r.pick(N), first = nav.route(a.id, mid.id), rest = nav.route(mid.id, b.id); let ids = kind === 'drift' ? nav.route(a.id, b.id) : [...first, ...rest.slice(1)]; if (!ids || new Set(ids).size < ids.length) continue; const line = nav.trace(ids), [x, z, heading] = sample(line, 16); if (line.length > (kind === 'knock' ? 3000 : 3400) || (kind === 'knock' && line.length < 1700)) continue; out.push({ id: out.length, kind, title: titles[out.length], x, z, heading, line, length: line.length, gates: ids.slice(1).map(n => [city.nodes[n].x, city.nodes[n].z]), target: kind === 'drift' ? Math.round(line.length * 2.2 / 50) * 50 : kind === 'trial' ? Math.round(line.length / 27) : kind === 'speed' ? Math.round((ids.length - 1) * SPEED_MARK / 10) * 10 : 0 }); }
  return out;
}

/** Speed cameras on the fast roads. Each keeps your best and pays the first time you pass a mark. */
export const TRAP_MARKS = [110, 150, 190];
export function planTraps(city, nav) {
  const r = createRng(hashSeed(city.seed, 78)), out = [], roads = city.edges.filter(e => e.cls !== 'street');
  for (let t = 0; out.length < 8 && t < 400; t++) { const e = r.pick(roads), l = nav.lane(e, r.chance(.5), 0); if (l.length < 60) continue; const [x, z, heading] = sample(l, l.length * r.range(.55, .8)); if (out.some(o => Math.hypot(o.x - x, o.z - z) < 180)) continue; const off = (e.width / 2 - (e.cls === 'highway' ? 1.4 : .6)) / e.lanes * .5; out.push({ id: out.length, x, z, heading, kerb: e.width / 2 + .8 - off, armed: true }); }
  return out;
}
/** returns { trap, kmh, stars, best } the moment a camera is passed */
export function checkTraps(traps, car, career) {
  for (const t of traps) { const dx = car.x - t.x, dz = car.z - t.z, f = dx * Math.sin(t.heading) + dz * Math.cos(t.heading), side = Math.abs(dx * Math.cos(t.heading) - dz * Math.sin(t.heading)); if (Math.hypot(dx, dz) > 40) t.armed = true; if (!t.armed || side > 9 || Math.abs(f) > 4 || car.speed < 15) continue; t.armed = false;
    const kmh = Math.round(car.speed * 3.6), was = career.traps[t.id] ?? 0, mark = v => TRAP_MARKS.filter(m => v >= m).length, gained = Math.max(0, mark(kmh) - mark(was)); if (kmh > was) career.traps[t.id] = kmh; career.cash += gained * 500; career.award('speed', gained * 150 + (kmh > was ? 40 : 0)); return { trap: t, kmh, stars: mark(kmh), gained, best: kmh > was }; }
  return null;
}

export function createRace(event, world, career) {
  const tier = Math.min(TIERS.length - 1, career.tier?.[event.id] ?? 0), ev = { ...event, tier, target: event.kind === 'drift' ? Math.round(event.target * (1 + .28 * tier) / 50) * 50 : event.kind === 'trial' ? Math.round(event.target * (1.05 - .04 * tier)) : event.kind === 'speed' ? Math.round(event.target * (1 + .09 * tier) / 10) * 10 : 0 }, others = CAR_IDS.filter(id => id !== career.car);
  const many = ev.kind === 'knock', rivals = ev.kind === 'sprint' || many ? (many ? GRID : RIVALS).map((p, i) => { const [x, z, h] = sample(ev.line, 16 + 7 * (i >> 1) + 5), o = i % 2 ? 2.3 : -2.3; const model = others[(i + event.id) % others.length]; return { ...p, model, car: createCar(x - Math.cos(h) * o, z + Math.sin(h) * o, h, .3, CARS[model]), input: {}, brain: { line: ev.line, s: 20 }, pace: (many ? .50 : .66) + i * (many ? .06 : .07) + tier * .08 }; }) : [], every = many ? Math.max(11, ev.length / 31 / (rivals.length + 1.3)) : 0;
  const race = { ev, rivals, phase: 'count', clock: 3.4, time: 0, gate: 0, s: 16, place: rivals.length + 1, score: 0, result: null, events: [], alive: rivals.length + 1, hits: 0, hitAt: -9, every, next: every * 1.6 /* time to get off the back row */, last: 0 };
  /* one rival's step: racing, or pulling up once it is home or out; cars keep rolling after the player's own finish */ const move = (v, dt, bodies) => { const roads = { collide: c => world.collide(c, bodies), surface: world.surface }; if (v.done != null || v.out) { v.car.draft = 0; stepCar(v.car, halt(v.car), roads, dt); return; } const ahead = v.brain.s - race.s, band = Math.max(.70, Math.min(1.04 + tier * .05, 1 - ahead * (ahead > 0 ? .0026 - tier * .0003 : .0016))) /* a beginner's rivals wait more and chase less */; followLine(v.brain, v.car, v.input, dt, { pace: v.pace * band, others: bodies, limit: 52 * v.pace * band + 8 }); if ((v.brain.jams ?? 0) > 2) { const [x, z, h] = sample(ev.line, v.brain.s + 4); Object.assign(v.car, createCar(x, z, h, .3, CARS[v.model]), { dents: v.car.dents }); v.brain.jams = 0; } v.car.draft = slipstream(v.car, bodies); v.input.nitro = v.input.gas && Math.abs(v.input.steer) < .12 && v.car.speed > 18 && v.car.nitro > (v.burst ? .02 : .55) && ahead < 25 ? 1 : 0; v.burst = v.input.nitro; stepCar(v.car, v.input, roads, dt); };
  race.update = (dt, me, bodies, gained = 0) => {
    if (race.phase === 'count') { race.clock -= dt; if (race.clock <= 0) race.phase = 'run'; return; } if (race.phase === 'done') { for (const v of rivals) { move(v, dt, bodies); if (v.brain.s > ev.length - 14) v.done ??= race.time; } return; } race.time += dt; race.score += gained; if (me.impact > 5 && race.time - race.hitAt > .5) race.hits++; if (me.impact > 5) race.hitAt = race.time; const [s, off] = nearestOn(ev.line, me.x, me.z, race.s, 90); race.off = off; if (off < 26) race.s = Math.max(race.s, s); while (race.gate < ev.gates.length && Math.hypot(ev.gates[race.gate][0] - me.x, ev.gates[race.gate][1] - me.z) < 30) { race.gate++; if (ev.kind === 'speed') { const kmh = Math.round(me.speed * 3.6); race.score += kmh; race.last = kmh; race.events.push({ type: 'camera', kmh }); } }
    race.place = 1; for (const v of rivals) { move(v, dt, bodies); if (!v.out && v.brain.s > ev.length - 14) v.done ??= race.time; if (!v.out && (v.done || v.brain.s > race.s)) race.place++; }
    if (many && !race.result) { race.next -= dt; if (race.next <= 0) { race.next += every; const left = rivals.filter(v => !v.out), back = left.reduce((a, v) => v.done || a && a.brain.s <= v.brain.s ? a : v, null); if (race.place > left.length) { race.events.push({ type: 'out', me: true }); finish(false); return; } back.out = true; back.done ??= race.time; race.alive--; race.events.push({ type: 'out', name: back.name }); if (race.alive === 1) { finish(true); return; } } }
    const over = race.s > ev.length - 14; if (over || (ev.kind === 'trial' && race.time > ev.target)) finish(over);
  };
  const finish = over => { const won = ev.kind === 'sprint' || many ? over && race.place === 1 : ev.kind === 'speed' ? race.score >= ev.target : ev.kind === 'drift' ? race.score >= ev.target : over; race.phase = 'done'; const rep = Math.round((won ? 900 : 260) * (1 + .4 * tier)), cash = Math.round((won ? 3200 : 500) * (1 + .5 * tier)), clean = won && race.hits === 0 ? Math.round(cash * .3) : 0; /* on top of the prize: a win without a single real knock */ if (won) career.tier[event.id] = tier + 1; career.award(EVENT_KINDS[ev.kind].rep, rep); if (ev.kind === 'sprint' || many) career.award('crew', won ? 300 : 120); career.cash += cash + clean; race.result = { won, clean, hits: race.hits, tier, next: won && tier < TIERS.length - 1 ? TIERS[tier + 1] : '', rep, cash, place: race.place, time: race.time, score: Math.round(race.score) }; if (over && !(many && race.s < ev.length - 14) && !(career.best[ev.id] <= race.time)) career.best[ev.id] = race.time; };
  return race;
}
