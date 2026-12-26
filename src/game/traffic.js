// Cars, buses, a patrol car and people around the rider. Pure simulation on the street graph; world/actors.js draws it.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const KIND = { hatch: { L: 3.95, W: 1.74, wb: 2.5 }, sedan: { L: 4.5, W: 1.82, wb: 2.72 }, suv: { L: 4.3, W: 1.88, wb: 2.62 }, bus: { L: 12, W: 2.55, wb: 5.9 } };
const line = pts => { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, len: cum.at(-1), on: [] }; };
const point = (l, s) => { if (l.pts.length < 2) return l.pts[0]; let q = 1; while (q < l.pts.length - 1 && l.cum[q] < s) q++; const a = l.pts[q - 1], b = l.pts[q], d = l.cum[q] - l.cum[q - 1] || 1e-6, t = (s - l.cum[q - 1]) / d; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };

/** lateral lane offset to the right of the centre line; kerb parking takes 2 m */
export const laneOffset = e => e.one ? 0 : Math.max(1.3, (e.w / 2 - 2.05) / 2);
export function createLanes(graph) {
  const { nodes, at } = graph, memo = new Map(), links = new Map();
  const trim = (n, e) => { const o = n.e.filter(q => q !== e && q.drive); return Math.min(e.len * .4, o.length > 1 ? Math.max(...o.map(q => q.w / 2)) + 2.2 : o.length ? 1.2 : .2); };
  const lane = (e, fwd) => { const k = e.i * 2 + (fwd ? 1 : 0); let l = memo.get(k); if (l) return l; const o = laneOffset(e), a = trim(nodes[e.a], e), b = trim(nodes[e.b], e), n = Math.max(1, Math.round((e.len - a - b) / 4)), pts = []; for (let i = 0; i <= n; i++) { const s = a + (e.len - a - b) * i / n, [x, z, h] = at(e, s), d = fwd ? o : -o; pts.push([x - Math.cos(h) * d, z + Math.sin(h) * d]); } if (!fwd) pts.reverse();
    l = line(pts); Object.assign(l, { e, fwd, k, to: fwd ? e.b : e.a, from: fwd ? e.a : e.b }); const st = graph.stop(e, fwd); l.stop = st ? clamp((fwd ? st.s - a : e.len - b - st.s), .5, l.len) : null; l.sig = st?.sig ?? -1; l.g = st?.g; l.cross = e.cross.map(c => ({ c, s: fwd ? c.s - a : e.len - b - c.s })).sort((p, q) => p.s - q.s); memo.set(k, l); return l; };
  const dirAt = (l, end) => { const [a, b] = end ? [l.pts.at(-2), l.pts.at(-1)] : [l.pts[0], l.pts[1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  const link = (a, b) => { const k = a.k * 1e6 + b.k; let c = links.get(k); if (c) return c; const p = a.pts.at(-1), q = b.pts[0], u = dirAt(a, true), v = dirAt(b, false), d = Math.hypot(q[0] - p[0], q[1] - p[1]) * .45, P = [p, [p[0] + u[0] * d, p[1] + u[1] * d], [q[0] - v[0] * d, q[1] - v[1] * d], q], pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8, m = 1 - t; pts.push([0, 1].map(j => m ** 3 * P[0][j] + 3 * m * m * t * P[1][j] + 3 * m * t * t * P[2][j] + t ** 3 * P[3][j])); } c = line(pts); Object.assign(c, { link: true, node: a.to, src: a, dst: b, turn: Math.abs(wrap(Math.atan2(v[0], v[1]) - Math.atan2(u[0], u[1]))) }); links.set(k, c); return c; };
  const exits = l => { const o = nodes[l.to].e.filter(e => e.live && (e !== l.e) && (e.a === l.to || !e.one)).map(e => lane(e, e.a === l.to)); return o.length || l.e.one ? o : [lane(l.e, !l.fwd)]; };   // a dead end is a U-turn
  /** forget the cars of an earlier traffic simulation on the same streets */
  const clear = () => { for (const l of [...memo.values(), ...links.values()]) l.on.length = 0; for (const n of nodes) n.active = null; };
  return { lane, link, exits, dirAt, clear };
}
const clash = (a, b) => { if (a.src === b.src) return false; if (a.dst === b.dst) return true; (a.vs ??= new Map()); let r = a.vs.get(b); if (r === undefined) { r = a.pts.some(p => b.pts.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.1)); a.vs.set(b, r); } return r; };

/** parked cars, posts and trees that stick into a driving lane are taken away before the game starts */
export function towBlocking(map, graph, lanes) {
  const C = 8, lists = [['cars', 5], ['lamps', 5], ['trees', 4], ['props', 4]], g = new Map(), bad = lists.map(() => new Set());
  lists.forEach(([n, w], q) => { for (let i = 0; i < map[n].length; i += w) { const k = `${Math.floor(map[n][i] / 100 / C)},${Math.floor(map[n][i + 1] / 100 / C)}`; (g.get(k) ?? g.set(k, []).get(k)).push([q, i]); } });
  const scan = l => { for (let s = 0; s <= l.len; s += 1.2) { const [x, z] = point(l, s); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [q, i] of g.get(`${Math.floor(x / C) + a},${Math.floor(z / C) + b}`) ?? []) { const m = map[lists[q][0]], dx = x - m[i] / 100, dz = z - m[i + 1] / 100; if (q) { if (Math.hypot(dx, dz) < 1.35) bad[q].add(i); continue; } const h = m[i + 2], f = dx * Math.sin(h) + dz * Math.cos(h), r = dx * Math.cos(h) - dz * Math.sin(h); if (Math.abs(f) < 3 && Math.abs(r) < 1.95) bad[0].add(i); } } };
  for (const e of graph.edges) if (e.live) { scan(lanes.lane(e, true)); if (!e.one) scan(lanes.lane(e, false)); for (const f of [true, false]) if (f || !e.one) for (const x of lanes.exits(lanes.lane(e, f))) scan(lanes.link(lanes.lane(e, f), x)); }
  return lists.map(([n, w], q) => { const o = [], a = map[n]; for (let i = 0; i < a.length; i += w) if (!bad[q].has(i)) for (let k = 0; k < w; k++) o.push(a[i + k]); map[n] = o; return bad[q].size; });
}

export function createTraffic({ map, graph, lanes, world, rng = Math.random, cars = 34, buses = 3, people = 46 }) {
  lanes.clear();
  const V = [], P = [], events = [], pick = a => a[Math.floor(rng() * a.length)]; let id = 0, clock = 0;
  const live = graph.edges.filter(e => e.live), main = new Set(live.filter(e => e.cls === 'secondary' || e.cls === 'tertiary')), cell = new Map(), CL = 60;
  for (const e of live) { const [x, z] = graph.at(e, e.len / 2), k = `${Math.floor(x / CL)},${Math.floor(z / CL)}`; (cell.get(k) ?? cell.set(k, []).get(k)).push(e); }
  const nearEdges = (x, z, r) => { const o = [], n = Math.ceil(r / CL); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const e of cell.get(`${Math.floor(x / CL) + i},${Math.floor(z / CL) + j}`) ?? []) o.push(e); return o; };
  const halts = new Map(); for (let i = 0; i < map.props.length; i += 4) if (map.props[i + 3] === 2) { const x = map.props[i] / 100, z = map.props[i + 1] / 100, p = graph.project(x, z, e => main.has(e), 14); if (!p) continue; const right = -(x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), fwd = p.e.one || right > 0, l = lanes.lane(p.e, fwd), s = p.s / p.e.len * l.len; if (s > 8 && s < l.len - 6) (halts.get(l.k) ?? halts.set(l.k, []).get(l.k)).push(s); }
  const pose = (v, first) => { const [x, z] = point(v.seg, v.s), k = KIND[v.kind], h = first ? Math.atan2(...lanes.dirAt(v.seg, false)) : v.h; if (first) { v.rx = x - Math.sin(h) * k.wb; v.rz = z - Math.cos(h) * k.wb; } const d = Math.hypot(x - v.rx, z - v.rz) || 1; v.rx = x - (x - v.rx) / d * k.wb; v.rz = z - (z - v.rz) / d * k.wb; const nh = Math.atan2(x - v.rx, z - v.rz); v.steer = clamp(wrap(nh - v.h) * 0, -1, 1); v.h = nh; v.x = (x + v.rx) / 2; v.z = (z + v.rz) / 2; };
  const choose = (v, l) => { const x = lanes.exits(l), ok = v.kind === 'bus' ? x.filter(q => main.has(q.e) && lanes.link(l, q).turn < 1.75) : x; const c = (ok.length ? ok : x).filter(q => lanes.link(l, q).turn < 2.5), from = c.length ? c : x; if (!from.length) return null; const w = from.map(q => (lanes.link(l, q).turn < .5 ? 3 : 1) * (main.has(q.e) ? 1.6 : 1)); let r = rng() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < from.length; i++) if ((r -= w[i]) <= 0) return from[i]; return from[0]; };
  function spawn(kind, x, z, r0, r1, hidden) {
    const E = nearEdges(x, z, r1).filter(e => kind !== 'bus' || (main.has(e) && e.len > 26)); for (let t = 0; t < 14 && E.length; t++) { const e = pick(E), l = lanes.lane(e, e.one || rng() < .5), s = 1 + rng() * Math.max(0, l.len - 2), [px, pz] = point(l, s), d = Math.hypot(px - x, pz - z); if (d < r0 || d > r1 || (d < 170 && !hidden(px, pz))) continue; if (l.on.some(o => Math.abs(o.s - s) < 14) || V.some(o => Math.hypot(o.x - px, o.z - pz) < (kind === 'bus' ? 16 : 9))) continue;
      const v = { id: id++, kind, seg: l, s, v: 4, v0: kind === 'bus' ? 9.5 : 10 + rng() * 4.5, a: 0, wait: 0, stuck: 0, tone: Math.floor(rng() * 9), plate: Math.floor(rng() * 8), roll: 0, honk: 0, gap: 99, cool: 0, brake: 0, halt: 0, done: null, h: 0, blink: 0 }; if (kind === 'police') { v.kind = 'sedan'; v.police = true; v.v0 = 8.5; } else if (kind === 'sedan' && rng() < .3) v.taxi = true;
      // face along the lane from the start
      const q = Math.max(1, l.pts.findIndex((_, i) => i > 0 && l.cum[i] >= s)), a = l.pts[q - 1], b = l.pts[q]; v.h = Math.atan2(b[0] - a[0], b[1] - a[1]); const wb = KIND[v.kind].wb; v.rx = px - Math.sin(v.h) * wb; v.rz = pz - Math.cos(v.h) * wb; v.next = choose(v, l); l.on.push(v); pose(v); V.push(v); return v; } return null;
  }
  const leave = v => { v.seg.on.splice(v.seg.on.indexOf(v), 1); const n = v.res; if (n) { n.active.splice(n.active.indexOf(v), 1); v.res = null; } };
  const limit = (v, gap, dv, a) => { const T = 1.25, s0 = 1.9, want = s0 + Math.max(0, v.v * T + v.v * dv / (2 * Math.sqrt(1.6 * 2.6))); return Math.min(a, 1.6 * (1 - (v.v / v.v0) ** 4 - (want / Math.max(.3, gap)) ** 2)); };
  function drive(v, dt, me) {
    const k = KIND[v.kind], l = v.seg, front = v.s + (k.L - k.wb) / 2, curve = l.link ? clamp(9 - l.turn * 3.4, 3.4, 12) : 99; let a = 1.6 * (1 - (v.v / Math.min(v.v0, curve)) ** 4), why = '';
    // cars ahead on this piece of road, then on the next ones
    let best = 1e9, bv = 0; const see = (list, base) => { for (const o of list) { if (o === v) continue; const d = base + o.s - v.s - (KIND[o.kind].L + KIND[o.kind].wb) / 2 - (k.L - k.wb) / 2; if (base + o.s > v.s + (base ? 0 : 1e-3) && d < best) { best = d; bv = o.v; } } };
    see(l.on, 0); const nx = l.link ? l.dst : v.next, lk = l.link ? null : v.next && lanes.link(l, v.next); if (lk) { see(lk.on, l.len); see(nx.on, l.len + lk.len); } else if (nx) see(nx.on, l.len);
    if (best < 60) a = limit(v, best, v.v - bv, a);
    if (!l.link) {
      const n = graph.nodes[l.to], end = l.len - front + .2; let hold = false;
      // red light: stop at the line
      if (l.sig >= 0 && l.stop !== null && front < l.stop + 1.2) { const c = graph.light(l.sig, l.g, clock), d = l.stop - front; if (c === 2 || (c === 1 && d > v.v * v.v / 7)) { a = limit(v, Math.max(.2, d + 1.4), v.v, a); why = 'red'; } }
      // people on the crossing
      for (const { c, s } of l.cross) { const d = s - 3 - front; if (d > -1.5 && d < 22 && c.busy > 0) { a = limit(v, Math.max(.2, d + 1.6), v.v, a); why = 'people'; } }
      // take the junction only when nobody conflicting is inside and there is room behind it
      if (lk && !v.res && end < v.v * v.v / 4 + 5 && why !== 'red') { const act = n.active ??= [], room = nx.on.every(o => o.s - (KIND[o.kind].L + KIND[o.kind].wb) / 2 > k.L * .35), free = act.every(o => o === v || !clash(lk, o.via ?? lk)); if ((room && free) || (v.stuck > 9 && act.every(o => o.v < .2))) { v.res = n; v.via = lk; act.push(v); } else hold = true; }
      if (lk && !v.res && end < 26 && (hold || n.active?.length)) a = limit(v, Math.max(.2, end + 1.2), v.v, a);
      if (!lk) a = limit(v, Math.max(.2, end), v.v, a);
      if (v.kind === 'bus') for (const s of halts.get(l.k) ?? []) { const d = s - v.s; if (v.done === s || d < -2) continue; if (d < 30) a = limit(v, Math.max(.15, d + 1.6), v.v, a); if (d < 1.4 && v.v < .4) { v.halt += dt; if (v.halt > 6) { v.done = s; v.halt = 0; } } }
      v.blink = lk && lk.turn > .6 && end < 28 ? Math.sign(wrap(Math.atan2(...lanes.dirAt(nx, false)) - Math.atan2(...lanes.dirAt(l, true)))) : 0;
    }
    // the rider, wherever they are, if they are in the way
    if (me) { const dx = me.x - v.x, dz = me.z - v.z, f = dx * Math.sin(v.h) + dz * Math.cos(v.h), r = Math.abs(dx * Math.cos(v.h) - dz * Math.sin(v.h)), gap = f - k.L / 2 - .9; if (f > 0 && gap < 28 && r < k.W / 2 + .45 + Math.min(.5, gap * .02)) { const mv = me.speed * Math.cos(me.dir - v.h); a = Math.min(a, limit(v, Math.max(.2, gap), v.v - mv, a)); if (gap < 7 && v.v < 1.5) { v.honk += dt; if (v.honk > 2.6) { v.honk = -5 - rng() * 5; events.push({ type: 'honk', v }); } } else if (v.v - mv > 7 && gap < 12 && v.honk >= 0) { v.honk = -5; events.push({ type: 'honk', v }); } } else if (v.honk < 0) v.honk = Math.min(0, v.honk + dt); else v.honk = 0; }
    a = clamp(a, -8, 2); v.a = a; v.brake = a < -.7 || v.v < .2 ? 1 : 0; const was = v.v; v.v = Math.max(0, v.v + a * dt); const ds = (was + v.v) / 2 * dt; v.s += ds; v.roll = (v.roll + ds / .32) % TAU; v.stuck = v.v < .15 && why !== 'red' && !v.halt ? v.stuck + dt : 0;
    while (v.s > v.seg.len) { const c = v.seg, to = c.link ? c.dst : v.next && lanes.link(c, v.next); if (!to) { v.s = c.len; v.gone = true; break; } v.s -= c.len; c.on.splice(c.on.indexOf(v), 1); to.on.push(v); v.seg = to; if (!to.link) { v.next = choose(v, to); v.done = null; } }
    if (v.res && !v.seg.link && v.seg === v.via?.dst && v.s > k.L * .55) { v.res.active.splice(v.res.active.indexOf(v), 1); v.res = null; v.via = null; }
    pose(v);
  }
  // ---- people: they stroll along the kerb line, wait at crossings, and jump when a scooter comes at them
  const rings = map.curbs.filter(r => r.k.length > 40), ringCell = new Map(), RC = 24; rings.forEach((r, ri) => { for (let i = 0; i < r.k.length; i += 3) { const k = `${Math.floor(r.p[i * 2] / 100 / RC)},${Math.floor(r.p[i * 2 + 1] / 100 / RC)}`; (ringCell.get(k) ?? ringCell.set(k, []).get(k)).push([ri, i]); } });
  const spots = (x, z, r) => { const o = [], n = Math.ceil(r / RC); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const q of ringCell.get(`${Math.floor(x / RC) + i},${Math.floor(z / RC) + j}`) ?? []) o.push(q); return o; };
  const walkAt = (r, i, off) => { const n = r.k.length, a = ((Math.floor(i) % n) + n) % n, b = (a + 1) % n, t = i - Math.floor(i), l = (u, v) => u + (v - u) * t; return [l(r.p[a * 2], r.p[b * 2]) / 100 - l(r.n[a * 2], r.n[b * 2]) * off, l(r.p[a * 2 + 1], r.p[b * 2 + 1]) / 100 - l(r.n[a * 2 + 1], r.n[b * 2 + 1]) * off]; };
  const clear = (x, z) => !world.solid(x, z, .55) && !world.onRoad(x, z);
  const crossCell = new Map(); for (const c of graph.crossings) { const k = `${Math.floor(c.x / RC)},${Math.floor(c.z / RC)}`; (crossCell.get(k) ?? crossCell.set(k, []).get(k)).push(c); }
  const crossNear = (x, z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of crossCell.get(`${Math.floor(x / RC) + i},${Math.floor(z / RC) + j}`) ?? []) for (const s of [-1, 1]) { const ex = c.x - c.dz * s * (c.w / 2 + 1), ez = c.z + c.dx * s * (c.w / 2 + 1); if (Math.hypot(ex - x, ez - z) < 2.6) return { c, s }; } return null; };
  function person(x, z, r0, r1, hidden) { const S = spots(x, z, r1); for (let t = 0; t < 12 && S.length; t++) { const [ri, i] = pick(S), r = rings[ri], off = 1.5 + rng() * 1.6, [px, pz] = walkAt(r, i, off), d = Math.hypot(px - x, pz - z); if (d < r0 || d > r1 || (d < 60 && !hidden(px, pz)) || !clear(px, pz) || P.some(q => Math.hypot(q.x - px, q.z - pz) < 1)) continue; const idle = rng() < .22, p = { id: id++, r, i, off, o: off, dir: rng() < .5 ? 1 : -1, v: 0, v0: idle ? 0 : 1.05 + rng() * .6, x: px, z: pz, h: rng() * TAU, phase: rng() * TAU, look: Math.floor(rng() * 64), size: .94 + rng() * .12, st: 'walk', wait: 0, jump: 0, jx: 0, jz: 0, cool: 0, last: null, gap: 99 }; P.push(p); return p; } return null; }
  function stroll(p, dt, me) {
    p.cool = Math.max(0, p.cool - dt); let tx = p.x, tz = p.z, v0 = p.v0;
    if (p.st === 'walk' && v0) {
      const i = p.i + p.dir * p.v * dt, off = [0, -.5, .5, -1, 1].map(d => p.off + d).find(o => o > .9 && clear(...walkAt(p.r, i + p.dir * 1.3, o))); if (off === undefined) { p.dir *= -1; p.turns = (p.turns ?? 0) + 1; if (p.turns > 3) p.gone = true; } else { p.i = i; p.o += clamp(off - p.o, -dt * .9, dt * .9); if (rng() < dt * .1) p.turns = 0; } [tx, tz] = walkAt(p.r, p.i, p.o);
      if (p.cool <= 0) { const c = crossNear(p.x, p.z); if (c) { p.cool = 9; if (c.c !== p.last && rng() < .55) { p.st = 'wait'; p.wait = 0; p.c = c.c; p.s = c.s; } } }
    } else if (p.st === 'wait') { v0 = 0; p.wait += dt; const c = p.c; tx = c.x - c.dz * p.s * (c.w / 2 + .75); tz = c.z + c.dx * p.s * (c.w / 2 + .75); const d = Math.hypot(tx - p.x, tz - p.z); if (d > .15) { v0 = 1.2; const m = Math.min(d, p.v * dt); tx = p.x + (tx - p.x) / d * m; tz = p.z + (tz - p.z) / d * m; }
      const red = c.sig < 0 ? V.every(v => v.v < .6 || Math.hypot(v.x - c.x, v.z - c.z) > 13 + v.v) : graph.light(c.sig, c.g, clock) === 2 && graph.light(c.sig, c.g, clock + c.w / 1.5) === 2; if (d < .3 && p.wait > .8 && red && !(me && Math.hypot(me.x - c.x, me.z - c.z) < 5 + Math.abs(me.speed) * 1.1 && Math.abs(me.speed) > 2)) { p.st = 'cross'; p.u = 0; c.busy++; p.x0 = p.x; p.z0 = p.z; } if (p.wait > 40) { p.st = 'walk'; p.last = c; } }
    else if (p.st === 'cross') { const c = p.c; v0 = 1.5; const ex = c.x + c.dz * p.s * (c.w / 2 + 1.1), ez = c.z - c.dx * p.s * (c.w / 2 + 1.1), L = Math.hypot(ex - p.x0, ez - p.z0); p.u += p.v * dt / L; tx = p.x0 + (ex - p.x0) * p.u; tz = p.z0 + (ez - p.z0) * p.u; if (p.u >= 1) { c.busy--; p.last = c; p.cool = 8; p.st = 'walk'; let b = null, bd = 9; for (const [ri, i] of spots(ex, ez, 8)) { const r = rings[ri], [qx, qz] = walkAt(r, i, 1.4), d = Math.hypot(qx - ex, qz - ez); if (d < bd) { bd = d; b = [r, i]; } } if (b) { [p.r, p.i] = b; p.o = p.off = 1.4; [p.sx, p.sz] = [tx, tz]; p.merge = 1; } else p.gone = true; } }
    if (p.merge > 0) { const k = p.merge -= dt * .7; if (k > 0) { tx = tx * (1 - k) + p.sx * k; tz = tz * (1 - k) + p.sz * k; } }
    p.v += clamp(v0 - p.v, -dt * 3, dt * 2.2);
    // a scooter bearing down: hop sideways and freeze for a breath
    if (p.hit) { p.hit = 0; if (me && Math.abs(me.speed) > 1.5 && !(p.jump > .2)) { p.jump = 1.5; const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz) || 1; p.gx = dx / d * 1.6; p.gz = dz / d * 1.6; events.push({ type: 'bump', p }); } }
    if (me && Math.abs(me.speed) > 3 && p.jump <= 0) { const dx = p.x - me.x, dz = p.z - me.z, f = dx * Math.sin(me.dir) + dz * Math.cos(me.dir), r = dx * Math.cos(me.dir) - dz * Math.sin(me.dir); if (f > -.5 && f < Math.abs(me.speed) * .75 + 1 && Math.abs(r) < 1.5) { p.jump = 1.5; const s = Math.sign(r) || 1; p.gx = Math.cos(me.dir) * s * 1.7; p.gz = -Math.sin(me.dir) * s * 1.7; events.push({ type: 'startle', p }); } }
    if (p.jump > 0) { p.jump -= dt; const k = p.jump > 1.1 ? (1.5 - p.jump) / .4 : 1; if (!world.solid(p.x + p.gx * .3, p.z + p.gz * .3, .3)) { p.jx = p.gx * k; p.jz = p.gz * k; } if (p.jump <= 0) p.relax = 1; } else if (p.relax > 0) { p.relax -= dt * .8; p.jx = p.gx * Math.max(0, p.relax); p.jz = p.gz * Math.max(0, p.relax); }
    const nx = tx + p.jx, nz = tz + p.jz, d = Math.hypot(nx - p.x, nz - p.z); if (d > dt * .25) { const h = Math.atan2(nx - p.x, nz - p.z); p.h += wrap(h - p.h) * Math.min(1, dt * 7); } p.gait = d / Math.max(dt, 1e-4); p.phase = (p.phase + d * (p.step ?? 4.3)) % TAU; p.x = nx; p.z = nz;
  }
  // ---- close calls
  const watch = (o, gap, rel, me, dt) => { o.cool2 = Math.max(0, (o.cool2 ?? 0) - dt); if (gap > 3) { o.gap = 99; return; } if (gap < o.gap) { o.gap = gap; o.rel = rel; } else if (gap > o.gap + .25 && o.gap < .95 && o.cool2 <= 0) { if (o.gap > .02 && o.rel > 5.5 && Math.abs(me.speed) > 6 && !(me.crash > .05)) events.push({ type: 'near', gap: o.gap, x: o.x, z: o.z, o }); o.cool2 = 5; o.gap = 99; } };
  const boxGap = (v, x, z) => { const k = KIND[v.kind], dx = x - v.x, dz = z - v.z, f = Math.abs(dx * Math.sin(v.h) + dz * Math.cos(v.h)) - k.L / 2, r = Math.abs(dx * Math.cos(v.h) - dz * Math.sin(v.h)) - k.W / 2; return Math.hypot(Math.max(f, 0), Math.max(r, 0)) + Math.min(0, Math.max(f, r)); };
  let acc = 0;
  return {
    V, P, events, get time() { return clock; }, set time(v) { clock = v; }, boxGap,
    /** me: the scooter state; hidden(x, z): true where the camera cannot see */
    update(dt, me, hidden = () => true, play = true) {
      const x = me.x, z = me.z; clock += dt; for (let i = V.length; i--;) { const v = V[i], d = Math.hypot(v.x - x, v.z - z); if (d > 300 || (v.gone && hidden(v.x, v.z)) || (v.stuck > 22 && hidden(v.x, v.z)) || (v.stuck > 45 && d > 60)) { leave(v); V.splice(i, 1); } } for (let i = P.length; i--;) { const p = P[i]; if (p.gone || Math.hypot(p.x - x, p.z - z) > 125) { if (p.st === 'cross') p.c.busy--; P.splice(i, 1); } }
      const nb = V.filter(v => v.kind === 'bus').length, first = V.length < 4; for (let t = 0; t < (first ? 60 : 1); t++) { if (V.filter(v => v.kind === 'bus').length < buses) spawn('bus', x, z, first ? 40 : 120, 260, hidden); if (!V.some(v => v.police)) spawn('police', x, z, first ? 70 : 130, 240, hidden); if (V.length < cars + buses + 1) spawn(pick(['hatch', 'hatch', 'sedan', 'suv']), x, z, first ? 25 : 90, 250, first ? () => true : hidden); if (P.length < people) person(x, z, first ? 6 : 35, 105, first ? () => true : hidden); }
      acc = Math.min(acc + dt, .1); const H = 1 / 30; while (acc >= H) { acc -= H; for (const v of V) drive(v, H, play ? me : null); }
      for (const v of V) { v.dx = v.x; v.dz = v.z; } for (const p of P) stroll(p, dt, play ? me : null);
      if (play) { for (const v of V) { const g = boxGap(v, x, z) - .38, vx = Math.sin(me.dir) * me.speed - Math.sin(v.h) * v.v, vz = Math.cos(me.dir) * me.speed - Math.cos(v.h) * v.v; watch(v, g, Math.hypot(vx, vz), me, dt); } for (const p of P) watch(p, Math.hypot(p.x - x, p.z - z) - .7, Math.abs(me.speed), me, dt); }
    },
    /** solid bodies near a point, as discs with a velocity, for the scooter's collision */
    bodies(x, z) { const o = []; for (const v of V) { if (Math.hypot(v.x - x, v.z - z) > 9) continue; const k = KIND[v.kind], r = k.W / 2, s = Math.sin(v.h), c = Math.cos(v.h), n = Math.ceil(k.L / 1.1), m = k.L / 2 - r * .82; for (let i = 0; i <= n; i++) { const f = -m + 2 * m * i / n; o.push([v.x + s * f, v.z + c * f, r, s * v.v, c * v.v]); } } for (const p of P) if (Math.abs(p.x - x) < 2 && Math.abs(p.z - z) < 2) o.push([p.x, p.z, .2, 0, 0, p]); return o; },
    near(x, z, R) { const o = []; for (const v of V) { if (Math.hypot(v.x - x, v.z - z) > R + 6) continue; const k = KIND[v.kind], s = Math.sin(v.h), c = Math.cos(v.h), m = k.L / 2 - k.W / 2; for (const f of [-m, 0, m]) o.push([v.x + s * f, v.z + c * f, k.W / 2, s * v.v, c * v.v]); } for (const p of P) if (Math.hypot(p.x - x, p.z - z) < R) o.push([p.x, p.z, .3, 0, 0]); return o; },
    density(x, z) { let n = 0; for (const v of V) n += v.v / 10 * Math.max(0, 1 - Math.hypot(v.x - x, v.z - z) / 60); return Math.min(1, n / 3); },
  };
}

/** the three things the city fines you for */
export function createLaw(graph, traffic, world) {
  const near = new Map(), C = 30; for (const s of graph.stops) { const k = `${Math.floor(s.x / C)},${Math.floor(s.z / C)}`; (near.get(k) ?? near.set(k, []).get(k)).push(s); }
  let fast = 0, walk = 0, cool = { red: 0, speed: 0, walk: 0 }, px = 0, pz = 0, warn = 0;
  return { get walk() { return walk; }, get police() { return warn; },
    update(dt, s, target) {
      const out = [], kmh = Math.abs(s.speed) * 3.6; for (const k in cool) cool[k] = Math.max(0, cool[k] - dt);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const l of near.get(`${Math.floor(s.x / C) + i},${Math.floor(s.z / C) + j}`) ?? []) { const fx = Math.sin(l.h), fz = Math.cos(l.h), a = (px - l.x) * fx + (pz - l.z) * fz, b = (s.x - l.x) * fx + (s.z - l.z) * fz, r = Math.abs((s.x - l.x) * fz - (s.z - l.z) * fx); if (a < 0 && b >= 0 && b < 4 && r < l.half + .8 && kmh > 9 && Math.cos(s.dir - l.h) > .6 && graph.light(l.sig, l.g, traffic.time) === 2 && !cool.red) { cool.red = 7; out.push('red'); } }
      px = s.x; pz = s.z;
      const cop = traffic.V.find(v => v.police && Math.hypot(v.x - s.x, v.z - s.z) < 70); warn = cop ? 1 : 0; fast = kmh > 62 ? fast + dt * (cop ? 3 : 1) : Math.max(0, fast - dt * 2); if (fast > 4.5 && !cool.speed) { cool.speed = 25; fast = 0; out.push('speed'); }
      const pave = !s.road && kmh > 11 && !(target && Math.hypot(target.x - s.x, target.z - s.z) < 14); walk = pave ? walk + dt : Math.max(0, walk - dt * 1.5); if (walk > 3 && !cool.walk) { cool.walk = 14; walk = 0; out.push('walk'); }
      return out;
    } };
}
