// Three small things to do tonight. Finishing one pays and puts the next, harder one in its place.
export const GOALS = [
  { id: 'near', text: n => `${n} כמעט־תאונות`, need: [4, 8, 14, 22] }, { id: 'drift', text: n => `דריפט אחד של ${n} שניות`, need: [3, 5, 7, 10], best: true }, { id: 'duel', text: n => n > 1 ? `נצח ב־${n} דו־קרבות` : 'נצח בדו־קרב', need: [1, 2, 3, 5] },
  { id: 'fast', text: n => `${n} שניות מעל 180 קמ״ש`, need: [10, 25, 45, 80] }, { id: 'bank', text: n => `צבור ${n.toLocaleString('en-US')} נקודות ברצף אחד`, need: [600, 1500, 3000, 6000], best: true }, { id: 'escape', text: n => n > 1 ? `ברח מהמשטרה ${n} פעמים` : 'ברח מהמשטרה', need: [1, 2, 3, 5] },
  { id: 'camera', text: n => `עבור מצלמה ב־${n} קמ״ש`, need: [120, 150, 180, 200], best: true }, { id: 'clean', text: n => `סע ${n} ק״מ בלי להתנגש`, need: [2, 4, 7, 12] }, { id: 'takedown', text: n => n > 1 ? `הוצא ${n} ניידות ממרדף` : 'הוצא ניידת ממרדף', need: [1, 2, 4, 6] }, { id: 'event', text: n => n > 1 ? `נצח ב־${n} אירועים` : 'נצח באירוע', need: [1, 2, 3, 5] },
];
const by = Object.fromEntries(GOALS.map(g => [g.id, g]));
export function createGoals(career, saved = {}) {
  const level = Object.fromEntries(GOALS.map(g => [g.id, Math.max(0, Math.min(g.need.length - 1, saved.level?.[g.id] | 0))])), kept = (saved.active ?? []).filter((a, i, l) => by[a?.id] && Number.isFinite(a.have) && l.findIndex(b => b?.id === a.id) === i).slice(0, 3).map(a => ({ id: a.id, have: a.have })), active = kept, done = []; let turn = saved.turn | 0;
  const next = () => { for (let i = 0; i < GOALS.length; i++) { const g = GOALS[turn++ % GOALS.length]; if (!active.some(a => a.id === g.id)) return { id: g.id, have: 0 }; } }; while (active.length < 3) active.push(next());
  const need = id => by[id].need[level[id]];
  return { active, done, need, list: () => active.map(a => ({ id: a.id, text: by[a.id].text(need(a.id)), have: Math.min(a.have, need(a.id)), need: need(a.id) })),
    /** report something that happened; goals that are not on tonight's list ignore it */
    add(id, n = 1) { const i = active.findIndex(a => a.id === id); if (i < 0) return false; const a = active[i], g = by[id]; a.have = g.best ? Math.max(a.have, n) : Math.max(0, a.have + n); if (a.have < need(id)) return false; const cash = 700 + 500 * level[id], text = g.text(need(id)); career.cash += cash; career.award('style', 200 + 100 * level[id]); level[id] = Math.min(g.need.length - 1, level[id] + 1); active[i] = next(); done.push({ text, cash }); return true; },
    reset(id) { const a = active.find(a => a.id === id); if (a) a.have = 0; }, save: () => ({ level, active: active.map(a => ({ ...a })), turn: turn % GOALS.length }) };
}
