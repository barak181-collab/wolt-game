// Builds every shader before the first picture, in the background. Built on first use they all arrive at once, and the page
// freezes: half a minute on a slow machine, and far longer under Windows, where Chrome then offers to close the page.
import { rehearsal } from './env.js';
/** Compiles what `camera` could ever see into the current target. One mesh stands in for all that share its material and layout. */
export async function warm(renderer, scene, camera, compile, onStep) {
  const seen = new Set(), undo = [];
  scene.traverseVisible(o => {
    if (!o.isMesh || !o.layers.test(camera.layers)) return; const g = o.geometry, key = `${[o.material].flat().map(m => m.id)}|${Object.keys(g.attributes).sort().map(k => k + g.attributes[k].itemSize)}|${!!g.index}|${!!o.isInstancedMesh}|${!!g.isInstancedBufferGeometry}|${!!o.instanceColor}`;
    if (!seen.has(key)) { seen.add(key); if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); } } else if (!o.children.length) undo.push(o);
  });
  for (const o of undo) if (o.isMesh) o.visible = false;
  rehearsal.on = true; let last = performance.now(), n = 0; const step = e => { last = performance.now(); onStep(++n, e?.total ?? 0); };
  try {
    // a driver that never answers must not hold the game for ever: after a silent minute on screen, go on without waiting
    let watch; await Promise.race([compile(step), new Promise(ok => { watch = setInterval(() => { if (document.hidden) last = performance.now(); else if (performance.now() - last > 60000) ok(); }, 1000); })]); clearInterval(watch);
  } finally { rehearsal.on = false; for (const o of undo) if (o.isMesh) o.visible = true; else o(); }
}
