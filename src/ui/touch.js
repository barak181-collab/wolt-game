// Thumb controls: a stick under the left thumb that steers, pedals under the right one.
/** Sideways push of the stick, in pixels, to steering from -1 (left) to 1 (right). A small dead middle, gentle near it, full at the rim. */
export const stickValue = (dx, reach) => { const x = Math.max(-1, Math.min(1, dx / reach)), a = Math.abs(x); return a < .07 ? 0 : Math.sign(x) * ((a - .07) / (1 - .07)) ** 1.2; };
/** Which pedals one finger holds: where it landed and where it is now. Rolling from the gas onto nitro or drift keeps the gas; rolling onto the brake lets it go. */
export const fingerHolds = (from, at) => !at ? [from] : from === 'gas' && (at === 'nitro' || at === 'handbrake') ? ['gas', at] : [at];
export function createTouch({ zone, base, knob, pedals, keys }) {
  const REACH = 54, api = { steer: 0 }, fingers = new Map(); let id = null, cx = 0, cy = 0;
  const show = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  const place = () => { base.style.left = `${cx}px`; base.style.top = `${cy}px`; };
  const drop = () => { id = null; api.steer = 0; base.classList.remove('on'); base.style.left = base.style.top = ''; show(0, 0); };
  const move = e => { if (e.pointerId !== id) return; const r = zone.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let dx = x - cx, dy = y - cy;
    /* a thumb that slides past the rim drags the stick along, so turning back answers at once */ if (Math.abs(dx) > REACH) { cx = x - Math.sign(dx) * REACH; place(); dx = Math.sign(dx) * REACH; } const far = Math.hypot(dx, dy); if (far > REACH) dy *= Math.sqrt(Math.max(0, REACH * REACH - dx * dx)) / Math.max(1, Math.abs(dy)); show(dx, dy); api.steer = stickValue(dx, REACH); };
  zone.addEventListener('pointerdown', e => { e.preventDefault(); if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* a made-up pointer in a test */ } const r = zone.getBoundingClientRect(), m = REACH + 12; cx = Math.max(m, Math.min(r.width - m, e.clientX - r.left)); cy = Math.max(m, Math.min(r.height - m, e.clientY - r.top)); base.classList.add('on'); place(); move(e); });
  zone.addEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(k, e => { if (e.pointerId === id) drop(); });
  const buttons = [...pedals.querySelectorAll('button')], press = () => { const held = new Set([...fingers.values()].flatMap(f => fingerHolds(f.from, f.at))); for (const b of buttons) { const k = b.dataset.k, on = held.has(k); keys[k] = on ? 1 : 0; b.classList.toggle('down', on); } };
  /* a little slack around each pedal: thumbs drift while eyes are on the road */ const under = e => { let best = null, near = 14; for (const b of buttons) { const r = b.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); if (d < near) { near = d; best = b.dataset.k; } } return best; };
  for (const b of buttons) b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* as above */ } fingers.set(e.pointerId, { from: b.dataset.k, at: b.dataset.k }); press(); });
  pedals.addEventListener('pointermove', e => { const f = fingers.get(e.pointerId); if (!f) return; const k = under(e); if (k && k !== f.at) { f.at = k; press(); } });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) pedals.addEventListener(k, e => { if (fingers.delete(e.pointerId)) press(); });
  for (const el of [zone, pedals]) el.addEventListener('contextmenu', e => e.preventDefault());
  /** let go of everything: a menu opened, a call came in */
  api.release = () => { drop(); fingers.clear(); press(); }; return api;
}
