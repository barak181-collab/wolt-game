// Keeps the ride smooth: watches real frame times and trades resolution for speed, slowly and without see-sawing.
export function createGovernor({ min = .5, max = 1, slow = 21, fast = 17.6, window = 40, rest = 1.6 } = {}) {
  let k = max, sum = 0, n = 0, wait = 3, patience = 6, calm = 0;
  return { get scale() { return k; },
    /** frame time in ms; returns the new scale when it changes, otherwise 0 */
    tick(ms) {
      if (ms > 700) return 0;                              // a hidden tab or a load hitch says nothing about the GPU
      wait -= ms / 1000; calm += ms / 1000; if (wait > 0) return 0; sum += ms; if (++n < window) return 0; const avg = sum / n; sum = n = 0;
      if (avg > slow && k > min) { if (calm < 12) patience = Math.min(60, patience * 2); calm = 0; wait = rest; return k = Math.max(min, k * Math.max(.72, Math.min(.93, Math.sqrt(16.7 / avg)))); }
      if (avg < fast && k < max && calm > patience) { calm = 0; wait = rest; return k = Math.min(max, k * 1.1); }
      return 0;
    } };
}
