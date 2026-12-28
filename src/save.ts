const KEY = 'verdigrow.v1';
export interface Save { v: number; best: Record<string, number>; played: boolean; muted: boolean }
const blank = (): Save => ({ v: 2, best: {}, played: false, muted: false });
/** Also carries a stage 1 save forward: the prototype's only level is level 4 now. */
export function upgrade(old: Partial<Save> | null): Save {
  const s = { ...blank(), ...(old ?? {}) };
  if (old && old.v === undefined) { const b = old.best?.['1-1']; s.best = b ? { '1-4': b } : {}; s.played = false; s.v = 2; }
  return s;
}
export const save: Save = (() => {
  try { return upgrade(JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null); } catch { return blank(); }
})();
export function store(): void { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } }
