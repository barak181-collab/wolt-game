const KEY = 'verdigrow.v1';
export interface Save { best: Record<string, number>; played: boolean; muted: boolean }
const blank: Save = { best: {}, played: false, muted: false };
export const save: Save = (() => {
  try { return { ...blank, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>) }; } catch { return { ...blank }; }
})();
export function store(): void { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } }
