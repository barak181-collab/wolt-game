// Nothing here may leave a silent black screen. When the graphics driver gives up, draws nothing, or the browser killed the
// page, the game starts again in a light version; if that fails too, it says so and offers a button.
const KEY = 'owl-boot', TAG = 'owl-light', store = f => { try { return f(localStorage); } catch { return null; } };   // storage may be blocked in a frame
/** the light version was asked for; the frame's name is a second memory, in case the reload drops the #hash */
export const isLight = () => location.hash === '#light' || window.name.includes(TAG);
/** How often the browser has killed this page in the last week, usually for memory: a visit that ended without a goodbye left its mark. Remembered, so that the next visit does not walk into the same wall. */
export const deaths = (() => {
  const [n, at] = (store(s => s.getItem(KEY + '-deaths')) ?? '').split('@').map(Number), old = at && Date.now() - at < 7 * 864e5 ? n : 0, t = +store(s => s.getItem(KEY)) || 0; if (Date.now() - t > 15 * 60e3) return old;
  store(s => { s.setItem(KEY + '-deaths', `${old + 1}@${Date.now()}`); s.removeItem(KEY); }); return old + 1;
})();
const mark = () => store(s => s.setItem(KEY, Date.now())), clear = () => store(s => s.removeItem(KEY));
/** leaves a mark while the page is on screen; leaving or hiding it in the normal way wipes the mark */
export function watch() { mark(); setInterval(() => { if (!document.hidden && !done) mark(); }, 20000); addEventListener('pagehide', clear); document.addEventListener('visibilitychange', () => document.hidden ? clear() : mark()); }
let done = false;
export function rescue(why, show) {
  if (done) return; done = true; console.warn(`rescue: ${why}`); clear();
  if (isLight()) return show(why);
  window.name += TAG; location.hash = 'light'; location.reload(); setTimeout(() => show(why), 4000);   // a frame that may not reload still gets the message
}
export const stop = () => { done = true; clear(); };
/** true when a canvas that was drawn this very moment holds nothing but black */
export function isBlack(canvas) {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, 16, 16);
  return g.getImageData(0, 0, 16, 16).data.every((v, i) => i % 4 === 3 || v < 6);
}
