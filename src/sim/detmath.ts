/**
 * Deterministic sin / cos / atan2.
 *
 * Browsers are free to compute these slightly differently, and a difference in
 * the 16th digit is enough to make a falling tower land differently on another
 * phone. These versions use only + - * / and sqrt, which IEEE-754 defines
 * exactly, so every engine gives the same bits.
 *
 * MUST be imported before planck: planck copies Math.sin etc. when it loads.
 */
const P1 = 1.5707963267341256, P2 = 6.077100506506192e-11; // pi/2 split in two

function kSin(x: number): number {
  const z = x * x;
  return x + x * z * (-0.16666666666666632 + z * (0.00833333333332249 + z * (-0.0001984126982985795 +
    z * (2.7557313707070068e-6 + z * (-2.5050760253406863e-8 + z * 1.58969099521155e-10)))));
}
function kCos(x: number): number {
  const z = x * x;
  return 1 - 0.5 * z + z * z * (0.0416666666666666 + z * (-0.001388888888887411 + z * (0.00002480158728947673 +
    z * (-2.7557314351390663e-7 + z * (2.087572321298175e-9 + z * -1.1359647557788195e-11)))));
}
export function sin(x: number): number {
  const n = Math.floor(x / 1.5707963267948966 + 0.5);
  const r = x - n * P1 - n * P2;
  switch (((n % 4) + 4) % 4) { case 0: return kSin(r); case 1: return kCos(r); case 2: return -kSin(r); default: return -kCos(r); }
}
export function cos(x: number): number {
  const n = Math.floor(x / 1.5707963267948966 + 0.5);
  const r = x - n * P1 - n * P2;
  switch (((n % 4) + 4) % 4) { case 0: return kCos(r); case 1: return -kSin(r); case 2: return -kCos(r); default: return kSin(r); }
}
function atan(x: number): number {
  if (x < 0) return -atan(-x);
  if (x > 1) return 1.5707963267948966 - atan(1 / x);
  // Halve the angle three times, then the series converges in a few terms.
  let t = x;
  for (let i = 0; i < 3; i++) t = t / (1 + Math.sqrt(1 + t * t));
  const z = t * t;
  let s = 0;
  for (let k = 10; k >= 0; k--) s = (k % 2 ? -1 : 1) / (2 * k + 1) + z * s;
  return 8 * t * s;
}
export function atan2(y: number, x: number): number {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + Math.PI : atan(y / x) - Math.PI;
  return y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0;
}

Math.sin = sin;
Math.cos = cos;
Math.atan2 = atan2;
