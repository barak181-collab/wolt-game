import type { Step } from './solver';
export const HEBREW = /^(he|iw)/i.test(navigator.language);
const T = {
  vine: ['Plant a vine here. It grows a bridge to the right', 'שתלו כאן מטפס. הוא יצמיח גשר ימינה'],
  mushroom: ['Plant a mushroom here. It throws the next seed along the pink dots', 'שתלו כאן פטרייה. היא תקפיץ את הזרע הבא לפי הנקודות הוורודות'],
  root: ['Plant a root here. It takes apart what is built around it', 'שתלו כאן שורש. הוא יפרק את מה שבנוי מסביב'],
  ride: ['Drop it on the bridge. It will ride here and grow', 'הנחיתו את הזרע על הגשר. הוא ייסע לכאן ויצמח'],
  haul: ['Drop it on the bridge. It will ride here and take this apart', 'הנחיתו את הזרע על הגשר. הוא ייסע לכאן ויפרק את המבנה'],
  bridge: ['Drop a seed on the bridge. It will ride to the machine', 'הנחיתו זרע על הגשר. הוא ייסע עד המכונה'],
  bounce: ['Drop a seed on the mushroom. It will jump to the machine', 'הנחיתו זרע על הפטרייה. הוא יקפוץ עד המכונה'],
  open: ['The way is open! Send a seed to the machine', 'הדרך פתוחה! העיפו זרע אל המכונה'],
  exact: ['Drag to the yellow ring and let go', 'גררו את האצבע לעיגול הצהוב ושחררו'],
  more: ['Tap the bulb again to see exactly where', 'לחצו שוב על הנורה כדי לראות בדיוק לאן'],
  think: ['Looking for a way…', 'מחפש דרך…'],
  stuck: ['Hard to go on from here. Start again, and tap the bulb', 'קשה להמשיך מכאן. התחילו מחדש ולחצו על הנורה'],
  goal: ['Touch the machine with a seed and the garden will bloom', 'געו במכונה עם זרע, והגינה תפרח'],
} as const;
export const say = (k: keyof typeof T): string => T[k][HEBREW ? 1 : 0];
export const tell = (s: Step): string => s.goal ? say(s.by === 'mushroom' ? 'bounce' : s.by === 'bridge' ? 'bridge' : 'open') : s.by === 'bridge' ? say(s.plant?.kind === 'root' ? 'haul' : 'ride') : say(s.plant?.kind ?? 'open');
