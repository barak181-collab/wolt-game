// The four main cars. Dimensions, weight, power and rev limits are the factory figures; the driving numbers are tuned from them so each has its own job.
// push: acceleration at full throttle, top: m/s, hold: lateral grip, turn: how eagerly the nose follows, slide: how readily the tail goes, keep: how much speed a slide keeps
export const CARS = {
  gt86: { name: 'Toyota GT86', short: 'GT86', hp: 200, kg: 1240, engine: 'בוקסר 4, 2.0 ל׳', length: 4.24, width: 1.775, height: 1.285, wheelbase: 2.57, push: 10.0, top: 70, brake: 15.6, hold: 15.4, turn: 1.12, slide: 1.18, keep: 1.12, gears: [0, 13, 22, 32, 43, 55, 84], redline: 7400, voice: 'boxer', paint: 4, about: 'קל ומאוזן. נכנס לדריפט הכי בקלות' },
  s2000: { name: 'Honda S2000', short: 'S2000', hp: 240, kg: 1260, engine: 'טורי 4, 2.0 ל׳ VTEC', length: 4.135, width: 1.75, height: 1.285, wheelbase: 2.40, push: 10.5, top: 72, brake: 15.8, hold: 16.0, turn: 1.20, slide: 1.04, keep: 1.0, gears: [0, 14.5, 24, 34.5, 45, 57, 86], redline: 9000, voice: 'vtec', paint: 7, about: 'חד ועצבני. חי בסל״ד גבוה' },
  z370: { name: 'Nissan 370Z', short: '370Z', hp: 328, kg: 1496, engine: 'V6, 3.7 ל׳', length: 4.25, width: 1.845, height: 1.315, wheelbase: 2.55, push: 10.9, top: 74, brake: 15.5, hold: 15.5, turn: 1.0, slide: 1.10, keep: 1.06, gears: [0, 13.5, 23, 34, 46, 60, 90], redline: 7500, voice: 'v6', paint: 0, about: 'כוח ישר מהסל״ד הנמוך. הכי מאוזן מכולם' },
  m4: { name: 'BMW M4', short: 'M4', hp: 431, kg: 1572, engine: 'טורי 6 טווין־טורבו, 3.0 ל׳', length: 4.671, width: 1.87, height: 1.383, wheelbase: 2.812, push: 11.9, top: 78, brake: 16.2, hold: 15.6, turn: .92, slide: 1.0, keep: 1.0, gears: [0, 14.5, 25, 37, 50, 65, 95], redline: 7600, voice: 'turbo6', paint: 3, about: 'הכי מהיר בישורת. כבד בפניות' },
};
export const CAR_IDS = Object.keys(CARS), DEFAULT_CAR = 'z370';
/** 0..1 bars for the garage */
export const stats = id => { const c = CARS[id], f = (v, a, b) => Math.max(.06, Math.min(1, (v - a) / (b - a))); return { 'תאוצה': f(c.push, 9.2, 12), 'מהירות': f(c.top, 64, 79), 'היגוי': f(c.turn, .8, 1.22), 'דריפט': f(c.slide, .85, 1.2) }; };
