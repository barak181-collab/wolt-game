// On-screen pads for phones. They press the same virtual keys as the keyboard, so physics and rules are shared.
export const isPhone = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
const PADS = [['right', 'ימינה', '<path d="M9 5l7 7-7 7"/>'], ['left', 'שמאלה', '<path d="M15 5l-7 7 7 7"/>'], ['brake', 'בלם', ''], ['gas', 'גז', '']];
export function createTouch(root, { press, release, actions }) {
  let on = false; const held = new Map();                  // pointer id -> pad, so two thumbs never let go of each other's pad
  const enable = () => { if (on) return; on = true; document.body.classList.add('touch'); root.hidden = false; };
  const drop = id => { const b = held.get(id); if (!b) return; held.delete(id); if (![...held.values()].includes(b)) { b.classList.remove('on'); release(b.dataset.k); } };
  root.innerHTML = PADS.map(([k, name, icon]) => `<button type="button" data-k="${k}" aria-label="${name}">${icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>` : name}</button>`).join('') + '<nav>' + Object.entries({ pause: 'הפסקה', honk: 'צופר', reset: 'חזרה לכביש' }).map(([k, n]) => `<button type="button" data-a="${k}">${n}</button>`).join('') + '</nav>';
  for (const b of root.querySelectorAll('[data-k]')) {
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); held.set(e.pointerId, b); b.classList.add('on'); press(b.dataset.k); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, e => drop(e.pointerId));
  }
  for (const b of root.querySelectorAll('[data-a]')) b.addEventListener('click', () => actions[b.dataset.a]());
  root.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') enable(); }, true); if (isPhone()) enable();
  return { clear() { for (const id of [...held.keys()]) drop(id); } };
}
