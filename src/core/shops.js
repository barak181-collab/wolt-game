// Who trades behind every shopfront. One shop is one run of windows, one sign and one interior, chosen here together, so a sign can never hang over somebody else's goods.
import { createRng, hashSeed } from './rng.js';
/** what stands inside; the pictures are in render/interiors.js under the same names */
export const KINDS = ['bar', 'books', 'grocery', 'laundry', 'noodles', 'grill', 'burger', 'pizza', 'bakery', 'cafe', 'icecream', 'arcade', 'club', 'karaoke', 'fashion', 'electronics', 'workshop', 'pharmacy', 'barber', 'tattoo', 'cinema', 'gallery', 'estate', 'hotel', 'flowers', 'records', 'music', 'pawn', 'liquor'];
export const SHUT = 31;
/** name on the sign, what it sells, and a second line where the name alone does not say */
export const SHOPS = [['מאפיית הלילה', 'bakery'], ['NOVA', 'estate', 'נדל״ן'], ['RAMEN 24', 'noodles'], ['פלאפל השדרה', 'grill'], ['VOLT', 'electronics', 'אלקטרוניקה'], ['HOTEL ORION', 'hotel'], ['בית קפה', 'cafe'], ['TOKYO DRY', 'laundry', 'מכבסה'], ['פיצה', 'pizza'], ['KARAOKE', 'karaoke'], ['MOTEL', 'hotel'], ['בר 7', 'bar'], ['PHARMA+', 'pharmacy'], ['גלידה', 'icecream'], ['LUNA BAR', 'bar'], ['ARCADE', 'arcade'], ['מכבסה', 'laundry'], ['DINER', 'burger'], ['GARAGE 88', 'workshop', 'מוסך'], ['צמיגים', 'workshop'], ['HALO', 'workshop', 'צמיגים'], ['SUSHI', 'noodles'], ['קיוסק', 'grocery'], ['NEON CLUB', 'club'], ['BURGER', 'burger'], ['תקליטים', 'records'], ['TATTOO', 'tattoo'], ['MARKET', 'grocery'], ['ספרים', 'books'], ['ECHO', 'music', 'כלי נגינה'], ['STUDIO 9', 'gallery', 'גלריה'], ['פרחים', 'flowers'], ['OPEN', 'grocery', 'פיצוצייה'], ['LIQUOR', 'liquor'], ['מספרה', 'barber'], ['CINEMA', 'cinema'], ['NOODLES', 'noodles'], ['PAWN', 'pawn', 'משכון'], ['קולנוע', 'cinema'], ['DELTA', 'fashion', 'אופנה'], ['HYPER', 'grocery', 'סופרמרקט'], ['שווארמה', 'grill'],
  /* the plain name, for a firm's own roof or shed */ ['NOVA', 'estate'], ['VOLT', 'electronics'], ['HALO', 'workshop'], ['ORION', 'hotel'], ['DELTA', 'fashion'], ['HYPER', 'grocery']];
export const TRADERS = 42, FIRMS = [42, 43, 44, 45, 46, 47], WORKSHOPS = [18, 19, 20], kindOf = i => KINDS.indexOf(SHOPS[i][1]);
export const BAY = [1.9, 3.3, 2.9, 3.3, 2.5, 5.4], STYLES = ['glass', 'concrete', 'brick', 'stucco', 'artdeco', 'warehouse'];
/** the runs of windows along a front: three to a shop, and the last shop takes what is left. The facade shader counts the same way. */
export function units(b) { const st = STYLES.indexOf(b.style), n = Math.max(1, Math.floor((b.w - .8) / BAY[st])), bw = (b.w - .8) / n, G = Math.max(1, Math.min(8, Math.floor(n / 3))); return Array.from({ length: G }, (_, g) => { const bays = g === G - 1 ? n - 3 * g : 3; return { u: -b.w / 2 + .4 + (3 * g + bays / 2) * bw, w: bays * bw }; }); }
/** the big sign on a building's roof or side is one of its own shops; only a building with no shop open to the street gets a firm's name */
export const roofSign = (shops, firm) => shops ? (shops.find(s => !s.shut) ?? shops[0]).id : firm;
/** what you would really find in a shed; nobody opens a cinema or a hotel in one */
export const SHED = new Set(['workshop', 'grocery', 'electronics', 'laundry', 'liquor', 'pawn', 'music', 'fashion', 'club', 'arcade', 'records'].map(k => KINDS.indexOf(k)));
/** what the shader is told: five bits a shop, four shops to a number */
export const pack = list => [0, 4].map(o => list.slice(o, o + 4).reduce((s, x, i) => s + (x.shut ? SHUT : kindOf(x.id)) * 32 ** i, 0));

/** every shop in the city, by building id; and a few of them made workshops that work on the player's car */
export function planShops(city, nav, count = 8) {
  const by = new Map(); let last = -1;
  for (const b of city.buildings) { if (!b.shop) continue; const r = createRng(hashSeed(city.seed, 91, b.id)), used = new Set([last]); by.set(b.id, units(b).map(p => { let id = r.int(0, TRADERS - 1); while (used.has(kindOf(id)) || b.style === 'warehouse' && !SHED.has(kindOf(id))) id = (id + 1) % TRADERS; used.add(kindOf(id)); last = kindOf(id); return { ...p, id, shut: r.chance(.13) }; })); }
  const pits = [], r = createRng(hashSeed(city.seed, 92)), all = city.buildings.filter(b => b.shop); if (nav) for (const apart of [330, 240, 170]) for (let t = 0; t < 900 && pits.length < count; t++) {
    const b = r.pick(all), list = by.get(b.id), i = r.int(0, list.length - 1), n = [Math.sin(b.heading), Math.cos(b.heading)], x = b.x + n[0] * b.d / 2 + n[1] * list[i].u, z = b.z + n[1] * b.d / 2 - n[0] * list[i].u, p = nav.project(x, z); if (!p || p.edge.cls === 'highway' || pits.some(o => Math.hypot(o.x - x, o.z - z) < apart)) continue;
    const D = (p.x - x) * n[0] + (p.z - z) * n[1], along = Math.abs((p.x - x) * n[1] - (p.z - z) * n[0]); if (D < 6 || D > 24 || along > 3) continue; /* the street must run past the door */ const out = D - p.edge.width / 4; list[i] = { ...list[i], id: WORKSHOPS[pits.length % 3], shut: false }; pits.push({ id: pits.length, title: SHOPS[WORKSHOPS[pits.length % 3]][0], fx: x, fz: z, nx: n[0], nz: n[1], reach: D + 2, x: x + n[0] * out, z: z + n[1] * out, wait: 0 }); }
  return { by, pits };
}

export const PIT = { rest: 45, wide: 7 };
/** Driving past a workshop's open door puts the bodywork right and fills the tank, at any speed. Returns the workshop that did it. */
export function checkPits(pits, car, dt, chased = false) {
  let done = null; for (const p of pits) { p.wait = Math.max(0, p.wait - dt); if (done || p.wait > 0) continue; const dx = car.x - p.fx, dz = car.z - p.fz, out = dx * p.nx + dz * p.nz; if (out < 0 || out > p.reach || Math.abs(dx * p.nz - dz * p.nx) > PIT.wide) continue; const hurt = car.dents.some(d => d > .02); if (!hurt && car.nitro > .85 && !chased) continue; /* nothing to do: keep it for later */ p.wait = PIT.rest; car.dents.fill(0); car.damage = 0; car.nitro = 1; done = { pit: p, hurt }; } return done;
}
