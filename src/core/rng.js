/** Small deterministic generator (mulberry32). The same seed always builds the same city. */
export function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: list => list[Math.floor(next() * list.length)],
    chance: p => next() < p,
  };
}
/** Independent stream per object, so adding a bench never reshuffles the towers. */
export const hashSeed = (...parts) => parts.reduce((h, p) => Math.imul(h ^ (p | 0), 0x01000193) >>> 0, 0x811c9dc5);
