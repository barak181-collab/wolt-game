import '../sim/detmath';
import { GRAVITY, MAX_SPEED, MIN_POWER, clamp, launchVelocity, quantise } from '../sim/sim';
import type { SeedKind, Shot } from '../sim/types';

/** Aiming is pointing ahead: a firefly marks a spot, and the seed passes through it this many seconds after it leaves. */
export const LEAD = 0.6;
/** this close to the plant means "no, wait" */
export const SLACK = 0.5;
export interface Spot { x: number; y: number }

/** The shot that goes through a spot, given in metres from the launcher; null while the spot is still at the plant. */
export function shotThrough(kind: SeedKind, s: Spot): Shot | null {
  if (Math.sqrt(s.x * s.x + s.y * s.y) < SLACK || s.x < -0.2) return null; // at the plant, or behind it: no shot
  const vx = s.x / LEAD, vy = s.y / LEAD + (GRAVITY * LEAD) / 2, a = (Math.atan2(vy, vx) * 180) / Math.PI;
  const angle = a > 85 ? 85 : a < -35 ? (a < -125 ? 85 : -35) : a; // always into the garden
  return quantise({ kind, angle, power: clamp(Math.sqrt(vx * vx + vy * vy) / MAX_SPEED, MIN_POWER, 1) });
}
/** Where a shot is after LEAD seconds, in metres from the launcher. */
export function spotOf(shot: Shot): Spot {
  const v = launchVelocity(shot.angle, shot.power);
  return { x: v.x * LEAD, y: v.y * LEAD - (GRAVITY * LEAD * LEAD) / 2 };
}
