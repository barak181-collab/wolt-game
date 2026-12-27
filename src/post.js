// Frame composition: MSAA scene -> ambient occlusion -> ray-marched haze -> bloom -> grade.
import * as THREE from 'three/webgpu';
import { Fn, Loop, clamp, dot, exp, float, fract, getViewPosition, max, min, mix, mx_noise_float, pass, renderOutput, rtt, screenCoordinate, screenUV, uniform, uv, vec2, vec3, vec4, saturate, sin } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { LAMP_Y, U, knee, lightAt, smoothstep } from './env.js';

export function buildPost(renderer, scene, camera, q) {
  const pipe = new THREE.RenderPipeline(renderer), sp = pass(scene, camera, { samples: q.msaa }), color = sp.getTextureNode(), depth = sp.getTextureNode('depth');
  const world = uniform(camera.matrixWorld), inv = uniform(camera.projectionMatrixInverse), eye = uniform(new THREE.Vector3()), seed = uniform(0), dens = uniform(.045), exposure = uniform(1);
  const layers = new THREE.Layers(); layers.enable(1); sp.setLayers(layers);
  let c = color.rgb;
  if (q.ao) { const g = ao(depth, null, camera); g.resolutionScale = .5; g.distanceExponent.value = 1.4; g.radius.value = .7; g.scale.value = 1.15; const k = g.getTextureNode().r; c = c.mul(mix(float(1), k, .85)); }
  const march = Fn(() => {
    const d = depth.sample(uv()).r, v = getViewPosition(uv(), d, inv), p = world.mul(vec4(v, 1)).xyz, ray = p.sub(eye), len = max(ray.length(), .01), dir = ray.div(len), far = min(len, 95);
    const n = q.haze, j = fract(float(52.9829189).mul(fract(dot(uv().mul(vec2(960, 540)).floor().add(seed), vec2(.06711056, .00583715))))), acc = vec3(0).toVar(), prev = float(0).toVar();
    Loop(n, ({ i }) => {
      const s = float(i).add(j).div(n), t = far.mul(s.mul(s)), dt = t.sub(prev); prev.assign(t);
      const P = eye.add(dir.mul(t)), under = smoothstep(LAMP_Y + .9, LAMP_Y - .6, P.y), wisp = mx_noise_float(vec3(P.xz.mul(.13), P.y.mul(.25).sub(U.time.mul(.12)))).mul(.55).add(.85);
      const L = knee(lightAt(P.xz, 2), .5).mul(under.mul(.9).add(smoothstep(26, 6, P.y).mul(.10)));
      const h = P.sub(U.headPos), hl = max(h.length(), .5), cone = smoothstep(.90, .99, dot(h.div(hl), U.headDir)).mul(U.headOn);
      acc.addAssign(L.add(vec3(1, .94, .82).mul(cone.mul(7).div(hl.mul(hl).mul(.22).add(4)))).mul(wisp).mul(exp(t.mul(-.012))).mul(dt));
    });
    return vec4(acc.mul(dens), 1);
  });
  const haze = rtt(march(), null, null, { resolutionScale: .5, type: THREE.HalfFloatType });
  const px = vec2(1).div(vec2(960, 540)); let hz = vec3(0); for (const [x, y, w] of [[0, 0, .28], [1.3, .4, .18], [-1.3, -.4, .18], [.4, -1.5, .18], [-.4, 1.5, .18]]) hz = hz.add(haze.sample(screenUV.add(px.mul(vec2(x, y)))).rgb.mul(w));
  c = c.add(hz);
  const bl = bloom(vec4(c, 1), .54, .66, 1.6); c = c.add(bl.rgb);
  const o = renderOutput(vec4(c.mul(exposure), 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);
  const vg = smoothstep(1.15, .35, screenUV.sub(.5).mul(vec2(1.05, 1)).length().mul(1.25)), gr = fract(sin(dot(screenCoordinate.xy.add(seed.mul(17)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(.5).mul(.022);
  pipe.outputColorTransform = false; pipe.outputNode = vec4(o.rgb.mul(vg.mul(.5).add(.5)).add(gr), 1);
  /** the scene pass, compiled in the background into the very target it will draw to */
  const compile = step => { const real = renderer.compileAsync; renderer.compileAsync = (s, c) => real.call(renderer, s, c, null, step); try { return sp.compileAsync(renderer); } finally { renderer.compileAsync = real; } };
  return { pipe, compile, haze: dens, exposure, bloom: bl, render() { eye.value.setFromMatrixPosition(camera.matrixWorld); seed.value = q.still ? 0 : (seed.value + 5.588) % 64; pipe.render(); } };
}
