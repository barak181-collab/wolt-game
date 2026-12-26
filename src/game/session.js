// The shift: offers, pickups, deliveries, money, food and messages. Pure logic; the UI reads `view` and drains `events`.
import { DISHES, FRAGILE, PEOPLE, REVIEW, T } from './messages.js';
export const SHIFT = { length: 480, start: 23 * 60 + 40, minute: 4, reach: 5.2 }, FINES = { red: ['אור אדום', 60], speed: ['מהירות מופרזת', 45], walk: ['רכיבה על מדרכה', 25] };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), round = v => Math.round(v * 10) / 10;
export const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m) % 60).padStart(2, '0')}`;

/** kerbside pickup spots at lit food shops, and street-facing front doors */
export function createPlaces(map, shops, graph, world) {
  const spot = (x, z, nx, nz) => { const p = graph.project(x + nx * 5, z + nz * 5, e => e.cls !== 'service', 26); if (!p || !world.inBounds(p.x, p.z) || world.solid(p.x, p.z, .6)) return null; const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, k = Math.min(p.e.w * .16, d * .5); return { x: p.x + dx / d * k, z: p.z + dz / d * k, street: p.e.name, door: [x + nx * .4, z + nz * .4, nx, nz] }; };
  const food = [], homes = []; for (let i = 0; i < map.shops.length; i += 7) { const [x, z, nx, nz, , k, lit] = map.shops.slice(i, i + 7), s = shops[k]; if (!lit || !DISHES[s.sub]) continue; const p = spot(x / 100, z / 100, nx, nz); if (p?.street) food.push({ ...p, name: s.name, sub: s.sub, color: s.color }); }
  map.buildings.forEach((b, i) => { if (b.b > 0 || b.a < 90) return; for (let q = 0; q < b.e.length; q += 8) { const [ax, az, bx, bz, nx, nz, kind] = b.e.slice(q, q + 7); if (kind !== 2 || Math.hypot(bx - ax, bz - az) < 600) continue; const p = spot((ax + bx) / 200, (az + bz) / 200, nx, nz); if (p?.street) homes.push({ ...p, n: 1 + (i * 37 + q) % 148 }); break; } });
  return { food, homes };
}
export function createSession({ places, graph, rng = Math.random, length = SHIFT.length }) {
  const pick = a => a[Math.floor(rng() * a.length)], log = [], events = [], fines = [], chat = [], bag = {}; let t = 0, wait = 4, order = null, no = 0, phase = 'idle', lock = 0, hold = 0, combo = 0, comboT = 0, style = 0, near = 0, over = null, lastWhere = null;
  const fresh = (name, vars) => { bag[name] = bag[name]?.length ? bag[name] : [...T[name]].sort(() => rng() - .5); return fill(bag[name].pop(), vars); }, fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? '');
  const say = (kind, delay = 0) => order.queue.push({ at: t + delay, kind }), emit = (type, d = {}) => events.push({ type, ...d });
  const text = (from, body) => { chat.push({ from, body, at: clockAt() }); if (chat.length > 30) chat.shift(); emit('msg', { from, body }); };
  const clockAt = () => SHIFT.start + t / SHIFT.minute;
  function offer(s) {
    const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); let r = places.food.filter(p => d(p, s) > 60 && d(p, s) < 480 && p !== lastWhere); if (!r.length) r = [...places.food].sort((a, b) => d(a, s) - d(b, s)).slice(0, 6); if (!r.length) return; const from = pick(r);
    let h = places.homes.filter(p => d(p, from) > 260 && d(p, from) < 780); if (!h.length) h = places.homes; const to = pick(h), a = graph.route(s.x, s.z, from.x, from.z), b = graph.route(from.x, from.z, to.x, to.z); if (!a || !b || b.len < 120) return;
    const base = Math.round(13 + b.len / 1000 * 13 + a.len / 1000 * 5), code = () => String(1000 + Math.floor(rng() * 9000)), c = [code(), code(), code()];
    order = { no: ++no, from, to, dish: pick(DISHES[from.sub]), who: pick(PEOPLE), base, pay: base, len: a.len + b.len, limit: Math.round(26 + b.len / 7.2), eta: 0, food: 100, late: 0, mood: rng(), code: c[0], right: c[1], options: [...c].sort(() => rng() - .5), known: rng() < .72, queue: [], left: 18, cook: rng() < .35 ? 3 + rng() * 4 : .8, tries: 0, crashSaid: false };
    lastWhere = from; phase = 'offer'; emit('offer');
  }
  const vars = () => ({ c: order.code, ok: order.right, st: order.to.street, n: order.to.n, food: order.dish });
  function finish() {
    const o = order, f = o.food / 100, onTime = o.late <= 0, tip = Math.round((3 + o.base * .42) * f ** 1.5 * (onTime ? 1 : Math.max(.15, 1 - o.late / 90)) * (.75 + o.mood * .5)), pay = round(o.pay);
    log.push({ no: o.no, name: o.from.name, dish: o.dish, to: `${o.to.street} ${o.to.n}`, pay, tip, food: Math.round(o.food), late: Math.round(o.late) }); emit('paid', { pay, tip, food: o.food, late: o.late });
    const who = o.who; text(who, fresh(REVIEW.find(([, k]) => f >= k)[0], vars())); order = null; phase = 'idle'; wait = 5 + rng() * 5;
  }
  function payslip() { const sum = k => log.reduce((a, l) => a + l[k], 0), earned = round(sum('pay')), tips = sum('tip'), fine = fines.reduce((a, f) => a + f.sum, 0); return { from: hhmm(SHIFT.start), to: hhmm(clockAt()), hours: round(t / SHIFT.minute / 60), log, fines, earned, tips, style, fine, net: round(earned + tips + style - fine), count: log.length, onTime: log.filter(l => l.late <= 0).length, food: log.length ? Math.round(sum('food') / log.length) : 0, near }; }
  const api = {
    events, chat, log, fines, payslip, get order() { return order; }, get phase() { return phase; }, get over() { return over; }, get time() { return t; }, get clock() { return hhmm(clockAt()); }, get left() { return Math.max(0, length - t); },
    get money() { return round(log.reduce((a, l) => a + l.pay + l.tip, 0) + style - fines.reduce((a, f) => a + f.sum, 0)); }, get combo() { return combo; }, get hold() { return hold; }, get lock() { return lock; },
    get target() { return phase === 'toPickup' || phase === 'cooking' ? order.from : phase === 'toDrop' || phase === 'door' ? order.to : null; },
    accept() { if (phase !== 'offer') return; phase = 'toPickup'; emit('accept'); say('hello', 3 + rng() * 3); }, reject() { if (phase !== 'offer') return; order = null; phase = 'idle'; wait = 3; emit('reject'); },
    tryCode(i) {
      if (phase !== 'door' || lock > 0 || !order.options[i]) return; const c = order.options[i]; emit('key');
      if (c === order.right) { emit('door'); lock = 0; finish(); } else { order.tries++; lock = 3.5; order.options[i] = null; emit('wrong'); if (!order.fixed) { order.fixed = true; order.queue = order.queue.filter(q => q.kind !== 'fix'); order.queue.push({ at: t + 1.4, kind: 'fix' }); } else order.queue.push({ at: t + .8, kind: 'wrong' }); }
    },
    nearMiss(gap, speed) { if (over) return; combo = comboT > 0 ? Math.min(5, combo + 1) : 1; comboT = 6; near++; const v = combo * (gap < .45 ? 2 : 1); style += v; emit('near', { v, combo, gap, speed }); },
    fine(kind) { if (over) return; const [name, sum] = FINES[kind]; fines.push({ kind, name, sum, at: hhmm(clockAt()) }); emit('fine', { name, sum }); },
    end() { if (over) return over; if (phase === 'offer') order = null; phase = 'over'; over = payslip(); emit('over'); return over; },
    update(dt, s) {
      if (over) return; t += dt; comboT -= dt; if (comboT <= 0) combo = 0; lock = Math.max(0, lock - dt); if (s.impact > 4) combo = 0;
      if (phase === 'idle') { if (t >= length) return api.end(); wait -= dt; if (wait <= 0) { offer(s); if (phase === 'idle') wait = 1; } return; }
      const o = order; if (phase === 'offer') { o.left -= dt; if (o.left <= 0) api.reject(); return; }
      for (const q of [...o.queue]) if (q.at <= t) { o.queue.splice(o.queue.indexOf(q), 1); if (q.kind === 'fix') o.fixed = true; text(o.who, fresh(q.kind, vars())); }
      const p = phase === 'toPickup' || phase === 'cooking' ? o.from : o.to, d = Math.hypot(p.x - s.x, p.z - s.z), here = d < SHIFT.reach && Math.abs(s.speed) < 1.4 && !(s.down > 0);
      if (phase === 'toPickup' || phase === 'cooking') {
        hold = here ? Math.min(1, hold + dt / o.cook) : Math.max(0, hold - dt); phase = here ? 'cooking' : 'toPickup';
        if (hold >= 1) { phase = 'toDrop'; hold = 0; o.eta = o.limit; emit('picked'); say('code', 2 + rng() * 2); say('ride', 11 + rng() * 6); if (o.known) say('fix', Math.max(8, o.limit * .5 + rng() * 6)); }
        return;
      }
      // --- food in the box
      let hurt = 0; if (s.impact > 1) { hurt += (s.impact - .5) * 2.1; if (s.impact > 4 && !o.crashSaid) { o.crashSaid = true; say('crash', 1.5); } } hurt += s.bump * 1.4; const g = Math.abs(s.lat); if (g > 5.8) hurt += (g - 5.8) * 2.4 * dt; if (s.drifting) hurt += Math.abs(s.slip) * 7 * dt;
      if (hurt) { const was = o.food; o.food = Math.max(0, o.food - hurt * (FRAGILE[o.from.sub] ?? 1)); if (was - o.food > 3) emit('spill', { by: was - o.food }); }
      // --- the clock: the fee drains in plain sight once late, down to a third
      o.eta -= dt; if (o.eta < 0) { if (o.late === 0) { emit('late'); say('late', 1); } if (Math.floor(o.late / 28) !== Math.floor((o.late + dt) / 28)) say('late'); o.late += dt; o.pay = Math.max(o.base * .33, o.pay - dt * .22); }
      if (phase === 'toDrop' && here) { phase = 'door'; if (o.queue.some(q => q.kind === 'code')) { o.queue = o.queue.filter(q => q.kind !== 'code'); text(o.who, fresh('code', vars())); } emit('atDoor'); } else if (phase === 'door' && d > SHIFT.reach + 2.5) phase = 'toDrop';
    },
  };
  return api;
}
