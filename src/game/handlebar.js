// Keys and touch pads are all or nothing; hands are not. This turns "left is held" into a hand easing the bars over:
// a tap nudges, holding leans further, and the most it asks for is a brisk city turn rather than the limit of the tyres.
// With no key held the rider settles along the street, as anyone on a real scooter does without thinking.
import { LIMITS, authority } from './physics.js';
export const FEEL = { yaw: 1.05, side: 5.0, first: .4, build: .45, settle: 1.7, near: .5 };   // rad/s when slow, m/s² when fast, share at first touch, seconds to full; pull back to the street per second, within so many radians
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export function createHandlebar() {
  let held = 0, side = 0;
  return {
    /** key: -1, 0 or 1; street: its heading in radians, either way along, or null off the road; returns the steering for physics */
    turn(key, s, dt, slide = 0, street = null) {
      if (key !== side) { side = key; held = 0; } held += dt;
      const V = Math.abs(s.speed);
      if (!key) {
        if (street === null || slide || s.drifting || s.speed < 2) return 0; let e = wrap(street - s.heading); if (Math.abs(e) > Math.PI / 2) e = wrap(e + Math.PI);
        const pull = Math.max(0, 1 - (e / FEEL.near) ** 2) * Math.min(1, (V - 2) / 2); return Math.max(-.4, Math.min(.4, e * FEEL.settle * pull / authority(V)));
      }
      if (slide) return key;                              // sliding is a stunt: full lock on purpose
      const most = Math.min(1, FEEL.yaw / authority(V), FEEL.side / LIMITS.wet), u = Math.min(1, held / FEEL.build);
      return key * most * (FEEL.first + (1 - FEEL.first) * u * u * (3 - 2 * u));
    },
    reset() { held = side = 0; },
  };
}
