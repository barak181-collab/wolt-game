// Watches frame times and trades effects, then a little sharpness, for smoothness. Reacts within a second, and remembers what this machine can do.
export const LEVELS = [
  { scale: 1 }, { scale: .88 }, { scale: .85, motion: false, detail: .8 }, { scale: .78, motion: false, detail: .7, every: 2 }, { scale: .75, motion: false, mirror: false, detail: .6, every: 3 }, { scale: .67, motion: false, mirror: false, haze: false, detail: .5, every: 4 }, { scale: .60, motion: false, mirror: false, haze: false, detail: .4, every: 6 },
];
export function createGovernor(start = 0) {
  const g = { level: Math.max(0, Math.min(LEVELS.length - 1, start | 0)), ms: 0, locked: false, /** too slow even at the last level */ over: false }; let times = [], good = 0, rest = 0, bad = -1, over = 0, from = null;
  /** real: ms since the last frame. Returns true when the level changed. */
  g.frame = real => {
    if (g.locked || !(real > 0) || real > 1000) return false; /* a hidden tab, not a slow one */ if (rest > 0) { rest -= real; times = []; return false; }
    times.push(real); let sum = 0; for (const t of times) sum += t; if (times.length < 4 || sum < (times.length < 12 ? 1600 : 700)) return false;
    const mid = [...times].sort((a, b) => a - b)[times.length >> 1]; g.ms = mid; times = [];
    if (mid > 21) { good = 0; from ??= { level: g.level, ms: mid };
      /* a screen or a battery mode that runs at 30 a second does not get faster for a poorer picture: give the picture back */ if (g.level - from.level >= 3 && mid > from.ms * .9) { g.level = from.level; g.locked = true; return true; }
      if (g.level >= LEVELS.length - 1) { if (mid > 34 && ++over >= 4) g.over = true; return false; } bad = Math.max(bad, g.level); g.level = Math.min(LEVELS.length - 1, g.level + (mid > 60 ? 3 : mid > 34 ? 2 : 1)); rest = 500; return true; }
    from = null; good = mid < 18.5 ? good + sum : 0; /* climb back one step at a time, never to a level already found too heavy */
    if (good > 7000 && g.level > bad + 1) { g.level--; good = 0; rest = 500; return true; } return false;
  };
  return g;
}
