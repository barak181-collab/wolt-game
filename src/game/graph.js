// The street network: OSM centre lines split at shared vertices, with routing, lanes and traffic-light timing. No rendering.
const CELL = 40, key = (i, j) => `${i},${j}`;
export const CYCLE = 44, GREEN = .40, AMBER = .455;
export function createGraph(map) {
  const seen = new Map(), k = (x, z) => x * 1e7 + z; for (const s of map.streets) for (let i = 0; i < s.p.length; i += 2) seen.set(k(s.p[i], s.p[i + 1]), (seen.get(k(s.p[i], s.p[i + 1])) ?? 0) + 1);
  const nodes = [], ids = new Map(), edges = [], grid = new Map();
  const node = (x, z) => { const q = k(x, z); let i = ids.get(q); if (i === undefined) { ids.set(q, i = nodes.length); nodes.push({ i, x: x / 100, z: z / 100, e: [], sig: -1 }); } return i; };
  for (const s of map.streets) {
    let run = [s.p[0], s.p[1]];
    for (let i = 2; i < s.p.length; i += 2) {
      run.push(s.p[i], s.p[i + 1]); if (i < s.p.length - 2 && seen.get(k(s.p[i], s.p[i + 1])) < 2) continue;
      const pts = []; for (let q = 0; q < run.length; q += 2) pts.push([run[q] / 100, run[q + 1] / 100]); const cum = [0]; for (let q = 1; q < pts.length; q++) cum.push(cum[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]));
      if (cum.at(-1) > .3) { const e = { i: edges.length, a: node(run[0], run[1]), b: node(run.at(-2), run.at(-1)), pts, cum, len: cum.at(-1), w: s.w / 100, cls: s.c, name: s.n, one: !!s.o, cross: [], drive: s.c !== 'service' && s.c !== 'living_street' }; edges.push(e); nodes[e.a].e.push(e); nodes[e.b].e.push(e); }
      run = [s.p[i], s.p[i + 1]];
    }
  }
  for (const e of edges) for (let q = 1; q < e.pts.length; q++) { const [a, b] = e.pts[q - 1], [c, d] = e.pts[q]; for (let i = Math.floor((Math.min(a, c) - 20) / CELL); i <= Math.floor((Math.max(a, c) + 20) / CELL); i++) for (let j = Math.floor((Math.min(b, d) - 20) / CELL); j <= Math.floor((Math.max(b, d) + 20) / CELL); j++) { const g = key(i, j); (grid.get(g) ?? grid.set(g, []).get(g)).push([e, q]); } }
  /** nearest edge point: { e, s, d, x, z, h } */
  const project = (x, z, ok = null, max = 60) => { let best = null, bd = max; for (const [e, q] of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) { if (ok && !ok(e)) continue; const [a, b] = e.pts[q - 1], [c, d] = e.pts[q], ux = c - a, uz = d - b, L = ux * ux + uz * uz || 1e-9, t = Math.max(0, Math.min(1, ((x - a) * ux + (z - b) * uz) / L)), px = a + ux * t, pz = b + uz * t, r = Math.hypot(x - px, z - pz); if (r < bd) { bd = r; best = { e, s: e.cum[q - 1] + Math.sqrt(L) * t, d: r, x: px, z: pz, h: Math.atan2(ux, uz) }; } } return best; };
  const at = (e, s) => { s = Math.max(0, Math.min(e.len, s)); let q = 1; while (q < e.pts.length - 1 && e.cum[q] < s) q++; const [a, b] = e.pts[q - 1], [c, d] = e.pts[q], L = e.cum[q] - e.cum[q - 1] || 1e-9, t = (s - e.cum[q - 1]) / L; return [a + (c - a) * t, b + (d - b) * t, Math.atan2(c - a, d - b)]; };
  const cut = (e, s0, s1) => { const back = s1 < s0, a = Math.min(s0, s1), b = Math.max(s0, s1), o = [at(e, a).slice(0, 2)]; for (let q = 1; q < e.pts.length - 1; q++) if (e.cum[q] > a + .01 && e.cum[q] < b - .01) o.push(e.pts[q]); o.push(at(e, b).slice(0, 2)); return back ? o.reverse() : o; };
  /** shortest legal-ish ride: riding against a one-way counts three times its length */
  function route(x0, z0, x1, z1) {
    const A = project(x0, z0), B = project(x1, z1); if (!A || !B) return null;
    const pay = (e, fwd, l) => l * (fwd || !e.one ? 1 : 12) * (e.cls === 'service' ? 1.6 : 1);
    const near = { pts: cut(A.e, A.s, B.s), len: Math.abs(A.s - B.s) }; if (A.e === B.e && (!A.e.one || B.s >= A.s || near.len < 25)) return near;
    const g = new Map(), from = new Map(), heap = [], H = i => Math.hypot(nodes[i].x - B.x, nodes[i].z - B.z);
    const push = (i, c, via) => { if (c >= (g.get(i) ?? 1e9)) return; g.set(i, c); from.set(i, via); let n = heap.length; heap.push([c + H(i), i, c]); while (n && heap[(n - 1) >> 1][0] > heap[n][0]) { const p = (n - 1) >> 1; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; } };
    const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let n = 0; for (;;) { let m = n; for (const q of [2 * n + 1, 2 * n + 2]) if (q < heap.length && heap[q][0] < heap[m][0]) m = q; if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } } return r; };
    push(A.e.b, pay(A.e, true, A.e.len - A.s), null); push(A.e.a, pay(A.e, false, A.s), null); let end = null, best = 1e9;
    while (heap.length) { const [f, i, c] = pop(); if (f >= best) break; if (c > g.get(i)) continue; for (const [n, l, fwd] of [[B.e.a, B.s, true], [B.e.b, B.e.len - B.s, false]]) if (i === n && c + pay(B.e, fwd, l) < best) { best = c + pay(B.e, fwd, l); end = i; } for (const e of nodes[i].e) { const fwd = e.a === i; push(fwd ? e.b : e.a, c + pay(e, fwd, e.len), [i, e]); } }
    if (end === null) return A.e === B.e ? near : null; const legs = [cut(B.e, end === B.e.a && best === g.get(end) + pay(B.e, true, B.s) ? 0 : B.e.len, B.s)]; let i = end;
    for (let v = from.get(i); v; v = from.get(i)) { const [p, e] = v; legs.push(e.a === p ? e.pts : [...e.pts].reverse()); i = p; }
    legs.push(cut(A.e, A.s, i === A.e.b && Math.abs(g.get(i) - pay(A.e, true, A.e.len - A.s)) < 1e-6 ? A.e.len : 0));
    const pts = []; for (const l of legs.reverse()) for (const p of l) { const q = pts.at(-1); if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > .05) pts.push(p); }
    let len = 0; for (let q = 1; q < pts.length; q++) len += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]); return { pts, len };
  }
  // ---- pedestrian crossings (centre + travel direction of the road)
  const crossings = []; for (let i = 0; i < (map.crossings?.length ?? 0); i += 5) { const [x, z, dx, dz, w] = map.crossings.slice(i, i + 5), p = project(x / 100, z / 100, e => e.cls !== 'service', 5); if (!p) continue; const c = { x: x / 100, z: z / 100, dx, dz, w: w / 100, e: p.e, s: p.s, busy: 0, sig: -1 }; crossings.push(c); p.e.cross.push(c); }
  // ---- traffic lights: OSM signal nodes grouped into junctions, two alternating phases by approach direction
  const clusters = []; for (let i = 0; i < map.signals.length; i += 4) { const x = map.signals[i] / 100, z = map.signals[i + 1] / 100, h = map.signals[i + 2]; let c = clusters.find(c => Math.hypot(c.x - x, c.z - z) < 34); if (!c) clusters.push(c = { x, z, h, n: 0, sx: 0, sz: 0, off: 0 }); c.n++; c.sx += x; c.sz += z; c.x = c.sx / c.n; c.z = c.sz / c.n; }
  const stops = [];
  clusters.forEach((c, i) => {
    c.i = i; c.off = (i * 13.7) % CYCLE; const near = nodes.filter(n => Math.hypot(n.x - c.x, n.z - c.z) < 30 && n.sig < 0 && n.e.filter(e => e.drive).length > 2); if (!near.length) { const n = nodes.filter(n => n.sig < 0 && n.e.filter(e => e.drive).length > 2).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0]; if (n && Math.hypot(n.x - c.x, n.z - c.z) < 55) near.push(n); }
    for (const n of near) n.sig = i;
  });
  const group = (c, h) => Math.abs(Math.cos(h - c.h)) > .7071 ? 0 : 1;
  for (const e of edges) if (e.drive) for (const fwd of [true, false]) { if (!fwd && e.one) continue; const n = nodes[fwd ? e.b : e.a], from = nodes[fwd ? e.a : e.b]; if (n.sig < 0 || from.sig === n.sig || e.len < 14) continue;
    const near = e.cross.map(c => fwd ? e.len - c.s : c.s).filter(d => d < 18), half = Math.max(...n.e.filter(o => o !== e).map(o => o.w / 2), 2), d = Math.min(e.len - 3, near.length ? Math.max(...near) + 2.9 : half + 3.4), s = fwd ? e.len - d : d, [x, z, h0] = at(e, s), h = fwd ? h0 : h0 + Math.PI, c = clusters[n.sig];
    const lane = e.one ? 0 : e.w / 4, stop = { e, fwd, s, d, x, z, h, sig: n.sig, g: group(c, h), half: e.w / 2, lane }; stops.push(stop); (e.stops ??= {})[fwd ? 'f' : 'b'] = stop; for (const q of e.cross) if (Math.abs((fwd ? e.len - q.s : q.s)) < 18) { q.sig = n.sig; q.g = stop.g; } }
  /** 0 green, 1 amber, 2 red */
  const light = (sig, g, t) => { const c = clusters[sig], f = (((t + c.off) / CYCLE + g * .5) % 1 + 1) % 1; return f < GREEN ? 0 : f < AMBER ? 1 : 2; };
  // ---- streets that cars can loop on for ever: the largest strongly connected part
  const reach = (n0, fwd) => { const q = [n0], ok = new Set(q); while (q.length) { const i = q.pop(); for (const e of nodes[i].e) { if (!e.drive) continue; const out = e.a === i ? e.b : e.a, can = !e.one || (fwd ? e.a === i : e.b === i); if (can && !ok.has(out)) { ok.add(out); q.push(out); } } } return ok; };
  let live = new Set(); for (let t = 0, tried = 0; t < nodes.length && tried < 6; t += 97) { if (!nodes[t].e.some(e => e.drive) || live.has(t)) continue; tried++; const a = reach(t, true), b = reach(t, false), c = new Set([...a].filter(i => b.has(i))); if (c.size > live.size) live = c; }
  for (const e of edges) e.live = e.drive && live.has(e.a) && live.has(e.b) && e.len > .5;
  /** the red light a rider is coming up to: its junction can be hurried along, for a film take or for the first metres of a shift */
  const hurry = (s, dt, t) => { const fx = Math.sin(s.heading), fz = Math.cos(s.heading); for (const l of stops) { const dx = l.x - s.x, dz = l.z - s.z, f = dx * fx + dz * fz; if (f < -1 || f > 70 || Math.abs(dx * fz - dz * fx) > l.half + 2 || Math.cos(l.h - s.heading) < .7 || light(l.sig, l.g, t) !== 2) continue; clusters[l.sig].off += dt * 4; out.hurried++; return true; } return false; };
  const out = { hurried: 0, hurry, nodes, edges, project, at, route, crossings, clusters, stops, light, live, stop: (e, fwd) => e.stops?.[fwd ? 'f' : 'b'] }; return out;
}
/** arc-length walk along a polyline */
export function along(pts, s) { for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], l = Math.hypot(c - a, d - b); if (s <= l || i === pts.length - 1) { const t = l ? Math.min(1, s / l) : 0; return [a + (c - a) * t, b + (d - b) * t, Math.atan2(c - a, d - b)]; } s -= l; } return [...pts[0], 0]; }
