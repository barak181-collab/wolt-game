import * as THREE from 'three/webgpu';
import { Fn, clamp, dot, float, max, mix, mx_fractal_noise_float, normalize, positionLocal, positionWorldDirection, cameraPosition, positionWorld, rangeFogFactor, fog, vec2, vec3, densityFogFactor, uniform } from 'three/tsl';
import { LAMP_Y, NLAMPS, U, WetMirror, lightTex, loadSets, loadTexture, smoothstep } from './env.js';
import { buildSigns } from './world/signs.js';
import { buildGround } from './world/ground.js';
import { buildBuildings } from './world/buildings.js';
import { buildProps, leafTexture } from './world/props.js';
import { buildPost } from './post.js';
import { buildRider } from './game/rider.js';
import { createHud } from './game/hud.js';
import { createWorld } from './game/world.js';
import { createScooter, step } from './game/physics.js';

const Q = { low: { dpr: .75, msaa: 0, ao: false, haze: 7, mirror: .35 }, medium: { dpr: 1, msaa: 4, ao: true, haze: 10, mirror: .5 }, high: { dpr: 1.5, msaa: 4, ao: true, haze: 16, mirror: .6 } };
const arg = new URLSearchParams(location.search), q = { ...(Q[arg.get('q')] ?? Q.medium), still: arg.has('still') };
const $ = id => document.getElementById(id), progress = (v, t) => { $('bar').style.width = `${v * 100}%`; if (t) $('load').textContent = t; };

function sky() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }); m.fog = false;
  m.colorNode = Fn(() => {                                // broken cloud after rain, lit from below by the city
    const d = normalize(positionLocal), h = max(d.y, 0), p = d.xz.div(h.add(.16)), n = mx_fractal_noise_float(vec3(p.mul(1.1).add(U.time.mul(.006)), 2), 4).mul(.5).add(.5), c = smoothstep(.38, .78, n);
    const glow = mix(vec3(.105, .060, .038), vec3(.018, .019, .030), smoothstep(0, .55, h)), cloud = mix(vec3(.150, .092, .062), vec3(.044, .038, .044), smoothstep(0, .6, h));
    return mix(glow, cloud, c.mul(.8)).mul(.62);
  })();
  const s = new THREE.Mesh(new THREE.SphereGeometry(560, 32, 20), m); s.frustumCulled = false; s.renderOrder = -9; return s;
}

async function boot() {
  const renderer = new THREE.WebGPURenderer({ canvas: $('view'), antialias: false, forceWebGL: arg.has('gl'), powerPreference: 'high-performance' });
  await renderer.init();
  renderer.toneMapping = THREE.NoToneMapping; renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * q.dpr); renderer.setSize(innerWidth, innerHeight, false); renderer.info.autoReset = false;
  progress(.08); const json = u => fetch(u).then(r => { if (!r.ok) throw Error(`${u}: ${r.status}`); return r.json(); });
  const [map, shops, sets, light] = await Promise.all([json('data/map.json'), json('data/shops.json'), loadSets(['asphalt', 'pavers', 'plaster', 'concrete', 'grass', 'bark', 'shutter']), loadTexture('data/light.webp', false, false)]);
  progress(.4, 'מדליקים שלטים…');
  const b = map.bounds.map(v => v / 100); light.wrapS = light.wrapT = THREE.ClampToEdgeWrapping; lightTex.value = light; U.origin.value.set(b[0], b[1]); U.size.value.set(b[2] - b[0], b[3] - b[1]); U.scale.value = map.lightScale;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .12, 640); camera.layers.enable(1);
  scene.fogNode = fog(vec3(.040, .036, .046), densityFogFactor(float(.0052)));
  const signs = await buildSigns(shops), leaf = leafTexture(), mirror = new WetMirror(q.mirror), dome = sky(); scene.add(dome);
  progress(.5, 'בונים את דיזנגוף…');
  const ground = buildGround(map, sets, mirror), city = await buildBuildings(map, shops, sets, signs, leaf), props = await buildProps(map, sets, leaf, city), rider = await buildRider(), world = createWorld(map);
  scene.add(ground.group, city.group, props.group, rider.root);

  const spawn = { x: -18, z: -625, heading: 0 }, near = world.street(spawn.x, spawn.z);
  const s = createScooter(near?.t[0] ?? spawn.x, near?.t[1] ?? spawn.z, near?.heading ?? 0), hud = createHud(map);
  while (city.update(s.x, s.z, 6)) { progress(.7 + .2 * Math.random() * 0 + .1); await new Promise(r => setTimeout(r)); }

  // image-based light: photograph the street itself once, so paint and glass mirror the real neon
  const env = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(.3, 400, env);
  const capture = (x, z) => { rider.root.visible = false; cube.position.set(x, 2.4, z); props.update(x, z, { x: 0, z: 1 }, Infinity); ground.update(x, z); cube.update(renderer, scene); scene.environment = env.texture; scene.environmentIntensity = 1; env.texture.needsPMREMUpdate = true; rider.root.visible = true; };
  const post = buildPost(renderer, scene, camera, q);

  // ---------------------------------------------------------------- input
  const down = new Set(), input = { gas: 0, brake: 0, steer: 0 }; let camMode = 0, playing = false;
  const MAP = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', Space: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  const reset = () => { const n = world.street(s.x, s.z); if (n && world.inBounds(...n.t)) Object.assign(s, createScooter(n.t[0], n.t[1], n.heading)); };
  addEventListener('keydown', e => { if (MAP[e.code]) { down.add(MAP[e.code]); if (playing) { e.preventDefault(); $('keys').classList.add('off'); } } if (e.repeat || !playing) return; if (e.code === 'KeyC') camMode = (camMode + 1) % 3; if (e.code === 'KeyR') reset(); });
  addEventListener('keyup', e => down.delete(MAP[e.code])); addEventListener('blur', () => down.clear());
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); });

  // ---------------------------------------------------------------- frame
  const CAMS = [[4.3, 1.95, 1.15, 0], [7.2, 3.0, 1.4, 0], [2.6, 1.35, 1.1, .55]], cp = new THREE.Vector3(), ct = new THREE.Vector3(), dir = new THREE.Vector3(); let yaw = s.heading, first = true, free = null, t = 0;
  function place(dt) {
    rider.root.position.set(s.x, s.y, s.z); rider.root.rotation.set(0, s.heading, 0); rider.body.rotation.set(s.pitch, 0, s.lean, 'YXZ'); rider.spin.value = s.wheel % 6.28318; rider.brake.value = input.brake ? 1 : 0;
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading); U.headPos.value.set(s.x + fx * .72, s.y + .85, s.z + fz * .72); U.headDir.value.set(fx, -.075, fz).normalize();
    if (free) { camera.position.fromArray(free.eye); camera.lookAt(...free.at); camera.fov = free.fov ?? 50; camera.updateProjectionMatrix(); return; }
    const [dist, hgt, look, off] = CAMS[camMode], k = first ? 1 : 1 - Math.exp(-4.2 * dt); let dy = s.heading - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * k;
    const D = dist + Math.abs(s.speed) * .045, sx = Math.sin(yaw), sz = Math.cos(yaw); cp.set(s.x - sx * D + sz * off, s.y + hgt, s.z - sz * D - sx * off);
    const h = world.push(cp.x, cp.z, .35); if (h) { cp.x += h[0]; cp.z += h[1]; }
    ct.set(s.x + sx * 3.2, s.y + look, s.z + sz * 3.2); camera.position.copy(cp); if (s.crash) camera.position.y += Math.sin(t * 70) * .05 * s.crash; camera.lookAt(ct); camera.rotateZ(-s.lean * .16); camera.fov = 56 + Math.abs(s.speed) * .75; camera.updateProjectionMatrix(); first = false;
  }
  const lampSort = () => { const L = props.lamps.map(l => [Math.hypot(l.head[0] - camera.position.x - dir.x * 9, l.head[2] - camera.position.z - dir.z * 9), l]).filter(a => a[0] < 70).sort((a, b) => a[0] - b[0]).slice(0, NLAMPS); for (let i = 0; i < NLAMPS; i++) { const [d, l] = L[i] ?? [99], f = l ? Math.max(0, 1 - (d / 70) ** 2) * 30 : 0; U.lampPos.array[i].set(...(l?.head ?? [0, -99, 0]), 0); U.lampCol.array[i].set(1 * f, .76 * f, .50 * f, 0); } };
  let busy = 0;
  function frame(dt) {
    t += dt; if (!q.still) U.time.value = t;
    input.gas = down.has('gas') ? 1 : 0; input.brake = down.has('brake') ? 1 : 0; input.steer = (down.has('left') ? 1 : 0) - (down.has('right') ? 1 : 0);
    if (playing) { step(s, input, world, dt); hud.update(s, world.street(s.x, s.z), dt); }
    place(dt); camera.updateMatrixWorld(); camera.getWorldDirection(dir); dome.position.copy(camera.position);
    const { x, z } = camera.position; busy = city.update(x, z, 1); ground.update(x, z); props.update(x, z, dir, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect)); lampSort();
    renderer.info.reset(); mirror.render(renderer, scene, camera); post.render();
  }
  place(0); camera.getWorldDirection(dir); lampSort(); capture(s.x, s.z); progress(.95, 'עוד רגע…'); frame(0); await new Promise(r => setTimeout(r, 30));
  $('go').disabled = false; $('load').textContent = 'להתחיל משמרת';
  const play = () => { playing = true; $('intro').classList.add('off'); $('hud').hidden = false; $('view').focus(); }; $('go').onclick = play;
  const api = window.__game = { s, world, map, renderer, camera, scene, post, props, city, mirror, U, input, frame, play, reset, capture, down, backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', view: f => { free = f; first = true; }, cam: i => { camMode = i; first = true; }, settle() { while (city.update(camera.position.x, camera.position.z, 8)); }, stats: () => ({ calls: renderer.info.render.drawCalls, tris: renderer.info.render.triangles }) };
  if (!q.still) { let last = performance.now(); renderer.setAnimationLoop(now => { const dt = (now - last) / 1000; last = now; frame(dt); }); }
  return api;
}
window.__boot = true;
boot().then(() => { window.__ready = true; }, e => { console.error(e); $('fail').hidden = false; $('fail').textContent = 'המשחק לא נטען. צריך דפדפן עם WebGPU או WebGL2. נסו לרענן, או לפתוח ב-Chrome מעודכן.'; $('go').hidden = true; window.__error = String(e?.stack ?? e); });
