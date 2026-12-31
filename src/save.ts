const KEY = 'verdigrow.v1';
/** best: how much of each garden has bloomed, 1 to 100 */
export interface Save { v: number; best: Record<string, number>; played: boolean; muted: boolean; /** levels opened by skipping: this many are open whatever was won */ open?: number; /** star ratings from the older, different levels: kept, not used */ old?: Record<string, number> }
const blank = (): Save => ({ v: 3, best: {}, played: false, muted: false });
/** The levels of version 3 are all new, so progress starts again; the old ratings are put aside, not deleted. */
export function upgrade(old: Partial<Save> | null): Save {
  if (!old || old.v === 3) return { ...blank(), ...(old ?? {}) };
  return { ...blank(), muted: old.muted ?? false, ...(old.best ? { old: old.best } : {}) };
}
export const save: Save = (() => {
  try { return upgrade(JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null); } catch { return blank(); }
})();
export function store(): void { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } }
