// Watches frame times and trades sharpness, then effects, for smoothness. Reacts within a second, and remembers what this machine can do.
export const LEVELS = [
  { scale: 1 }, { scale: .85 }, { scale: .72 }, { scale: .72, motion: false, detail: .8 }, { scale: .62, motion: false, mirror: false, detail: .7 }, { scale: .55, motion: false, mirror: false, haze: false, detail: .55, every: 3 }, { scale: .45, motion: false, mirror: false, haze: false, detail: .45, every: 6 },
];
export function createGovernor(start = 0) {
  const g = { level: Math.max(0, Math.min(LEVELS.length - 1, start | 0)), ms: 0 }; let times = [], good = 0, rest = 0, ceiling = 0;
  /** real: ms since the last frame. Returns true when the level changed. */
  g.frame = real => {
    if (!(real > 0) || real > 1000) return false; /* a hidden tab, not a slow one */ if (rest > 0) { rest -= real; times = []; return false; }
    times.push(real); let sum = 0; for (const t of times) sum += t; if (times.length < 4 || sum < (times.length < 12 ? 1600 : 700)) return false;
    const mid = [...times].sort((a, b) => a - b)[times.length >> 1]; g.ms = mid; times = [];
    if (mid > 21 && g.level < LEVELS.length - 1) { const jump = mid > 60 ? 3 : mid > 34 ? 2 : 1; g.level = Math.min(LEVELS.length - 1, g.level + jump); ceiling = g.level; good = 0; rest = 500; return true; }
    good = mid < 18 ? good + sum : 0; /* climb back slowly, and never to a level that was too much a moment ago */
    if (good > 20000 && g.level > 0 && g.level > ceiling - 1 + (g.tried ? 1 : 0)) { g.level--; g.tried = true; good = 0; rest = 500; return true; } return false;
  };
  return g;
}
