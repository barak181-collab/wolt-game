import * as THREE from 'three/webgpu';
import { Fn, clamp, dot, float, max, mix, mx_fractal_noise_float, normalize, positionLocal, positionWorldDirection, cameraPosition, positionWorld, rangeFogFactor, fog, vec2, vec3, densityFogFactor, uniform } from 'three/tsl';
import { LAMP_Y, NLAMPS, U, WetMirror, halveTextures, lightTex, loadSets, loadTexture, pictures, smoothstep } from './env.js';
import { get, loadBinary, net } from './binary.js';
import { createTouch, isPhone } from './game/touch.js';
import { warm } from './warm.js';
import { diedLastTime, isBlack, isLight, rescue, stop, watch } from './rescue.js';
import { buildSigns } from './world/signs.js';
import { buildGround } from './world/ground.js';
import { buildBuildings } from './world/buildings.js';
import { buildProps, leafTexture } from './world/props.js';
import { buildPost } from './post.js';
import { buildRider } from './game/rider.js';
import { createHud } from './game/hud.js';
import { createWorld } from './game/world.js';
import { unpack } from './game/mapdata.js';
import { createGraph } from './game/graph.js';
import { createLanes, createLaw, createTraffic, towBlocking } from './game/traffic.js';
import { vehicleKit } from './world/vehicles.js';
import { buildActors } from './world/actors.js';
import { createScooter, step } from './game/physics.js';
import { createHandlebar } from './game/handlebar.js';
import { createAudio } from './game/audio.js';
import { createPlaces, createSession } from './game/session.js';
import { createPilot } from './game/autopilot.js';
import { createCinema } from './game/cinema.js';
import { along } from './game/graph.js';
import { createGovernor } from './game/governor.js';
import { buildWake } from './world/wake.js';
import { buildMarker } from './world/marker.js';

const Q = { low: { dpr: .75, msaa: 0, ao: false, haze: 7, mirror: .35 }, medium: { dpr: 1, msaa: 4, ao: true, haze: 10, mirror: .5 }, high: { dpr: 1.5, msaa: 4, ao: true, haze: 16, mirror: .6 } };
const arg = new URLSearchParams(location.search), rescued = isLight(), lite = rescued || diedLastTime(), level = lite ? Q.low : Q[arg.get('q')] ?? Q[location.hash.slice(1)] ?? (isPhone() ? Q.low : Q.medium), q = { ...level, still: arg.has('still') };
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

// after twenty seconds a small line says what the page is busy with, so that a stuck game can be reported in one screenshot
const busy = { api: '…' }, breathe = () => new Promise(r => setTimeout(r, 0));
const clock0 = setInterval(() => { if (window.__ready || window.__error || window.__broken) { $('diag').hidden = true; return clearInterval(clock0); } const t = performance.now() / 1000 | 0; if (t < 20) return; $('diag').hidden = false; $('diag').textContent = `עדיין עובד, ${t} שניות. במחשב חלש הפעם הראשונה יכולה לקחת כמה דקות. (${busy.api}, ${$('bar').style.width || '0%'}, ${net.bytes / 1e6 | 0}MB)`; }, 1000);

async function boot() {
  const renderer = new THREE.WebGPURenderer({ canvas: $('view'), antialias: false, forceWebGL: arg.has('gl') || rescued, powerPreference: 'high-performance' });
  watch(); halveTextures(level === Q.low); renderer.onDeviceLost = i => rescue(`graphics lost: ${i?.message ?? i?.reason ?? ''}`, broken); await renderer.init();
  renderer.toneMapping = THREE.NoToneMapping; renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * q.dpr); renderer.setSize(innerWidth, innerHeight, false); renderer.info.autoReset = false;
  busy.api = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL'; progress(.08); net.onbytes = n => { progress(.08 + .3 * Math.min(1, n / 17e6), `מורידים את העיר… ${n / 1e6 | 0} מ״ב`); }; const json = u => get(u).then(r => r.json());
  const [map0, bin, shops, sets, light] = await Promise.all([json('data/map.json'), loadBinary('data/ground'), json('data/shops.json'), loadSets(['asphalt', 'pavers', 'plaster', 'concrete', 'grass', 'bark', 'shutter', 'sand']), loadTexture('data/light.webp', false, false)]);
  net.onbytes = null; progress(.4, 'מדליקים שלטים…'); await breathe();
  const map = unpack(map0, bin), graph = createGraph(map), lanes = createLanes(graph); towBlocking(map, graph, lanes);
  const b = map.bounds.map(v => v / 100); light.wrapS = light.wrapT = THREE.ClampToEdgeWrapping; lightTex.value = light; U.origin.value.set(b[0], b[1]); U.size.value.set(b[2] - b[0], b[3] - b[1]); U.scale.value = map.lightScale;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .12, 640); camera.layers.enable(1);
  scene.fogNode = fog(vec3(.040, .036, .046), densityFogFactor(float(.0052)));
  const signs = await buildSigns(shops), leaf = leafTexture(), mirror = new WetMirror(q.mirror), dome = sky(); scene.add(dome);
  progress(.5, 'בונים את דיזנגוף…'); await breathe();
  const ground = buildGround(map, sets, mirror), city = await buildBuildings(map, shops, sets, signs, leaf), kit = vehicleKit(), props = await buildProps(map, sets, leaf, city, kit), rider = await buildRider(), world = createWorld(map), actors = await buildActors(kit, graph, world, { half: level === Q.low, msaa: level.msaa > 0 }), traffic = createTraffic({ map, graph, lanes, world }); world.bodies = traffic.bodies;
  scene.add(ground.group, city.group, props.group, actors.group, rider.root);

  const spawn = { x: -18, z: -625, heading: 0 }, near = world.street(spawn.x, spawn.z), at0 = [near?.t[0] ?? spawn.x, near?.t[1] ?? spawn.z, near?.heading ?? 0];
  const s = createScooter(...at0), places = createPlaces(map, shops, graph, world), audio = createAudio(), pilot = createPilot({ graph, world, traffic }), law = createLaw(graph, traffic, world), marker = buildMarker(), wake = buildWake(); scene.add(marker.group, wake.group);
  while (city.update(s.x, s.z, 6)) { progress(.58); await new Promise(r => setTimeout(r)); }

  // image-based light: photograph the street itself once, so paint and glass mirror the real neon
  const env = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(.3, 400, env); cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem();
  const shown = v => { rider.root.visible = actors.group.visible = marker.group.visible = v; }, aim = (x, z) => { shown(false); cube.position.set(x, 2.4, z); cube.updateMatrixWorld(); props.update(x, z, { x: 0, z: 1 }, Infinity); ground.update(x, z); };
  const capture = (x, z) => { aim(x, z); cube.update(renderer, scene); scene.environment = env.texture; scene.environmentIntensity = 1; env.texture.needsPMREMUpdate = true; shown(true); };
  const post = buildPost(renderer, scene, camera, q);

  // ---------------------------------------------------------------- state: intro -> play <-> pause -> slip
  let mode = 'intro', cine = false, auto = false, camMode = 0, idle = 0, J = createSession({ places, graph }), route = null, routeAt = 0, turn = null, nearBy = {}, nearAt = 0, tell = null;
  const down = new Set(), input = { gas: 0, brake: 0, steer: 0, slide: 0 }, bars = createHandlebar();
  const film = createCinema(world, m => { const p = pilot.path && auto ? pilot.path : null; if (p) { let i = 0, b = 1e9; p.forEach((q, k) => { const d = Math.hypot(q[0] - s.x, q[1] - s.z); if (d < b) { b = d; i = k; } }); return along(p.slice(i), m); } return [s.x + Math.sin(s.dir) * m, s.z + Math.cos(s.dir) * m, s.dir]; });
  const size = () => { const w = cine ? Math.min(innerWidth, innerHeight * 9 / 16) : innerWidth, h = cine ? w * 16 / 9 : innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(Math.round(w), Math.round(h), false); };
  const act = { accept: () => J.accept(), reject: () => J.reject(), code: i => J.tryCode(i) }, hud = createHud(map, act);
  const setCine = v => { if (cine === v) return; cine = v; document.body.classList.toggle('cine', v); marker.group.visible = !v; idle = 9; auto = false; size(); if (v) film.start(s); else { pilot.clear(); first = true; } };
  const setMode = m => { mode = m; $('pause').hidden = m !== 'pause'; $('slip').hidden = m !== 'slip'; $('hud').hidden = m !== 'play'; document.body.classList.toggle('riding', m === 'play'); pads.clear(); down.clear(); bars.reset(); if (m === 'pause') $('resume').focus(); if (m === 'slip') $('again').focus(); audio.pause(m === 'pause'); };
  const reset = () => { const n = world.street(s.x, s.z) ?? (() => { const p = graph.project(s.x, s.z); return p && { t: [p.x, p.z], heading: p.h }; })(); if (!n) return; let h = n.heading; if (Math.cos(h - s.heading) < 0 && !n.oneway) h += Math.PI; if (world.inBounds(...n.t)) Object.assign(s, createScooter(n.t[0], n.t[1], h)); first = true; };
  const finish = () => { const p = J.payslip(); let best = 0; try { best = +localStorage.getItem('owl-best') || 0; if (p.net > best) localStorage.setItem('owl-best', p.net); } catch { /* storage may be blocked in a frame */ } hud.payslip(p, Math.max(best, p.net) > 0 ? Math.max(best, p.net) : 0); audio.ui('cash'); setMode('slip'); };
  const play = () => { if (mode !== 'intro') return; audio.start(); auto = false; pilot.clear(); first = true; blend = 1; blendFrom = { p: camera.position.clone(), q: camera.quaternion.clone(), f: camera.fov }; $('intro').classList.add('off'); setMode('play'); $('view').focus(); };
  $('go').onclick = play; $('resume').onclick = () => setMode('play'); $('quit').onclick = () => { J.end(); J.events.length = 0; finish(); }; $('sound').onclick = () => { $('sound').textContent = audio.mute() ? 'להחזיר סאונד' : 'להשתיק'; };
  $('again').onclick = () => { J = createSession({ places, graph }); api.session = J; hud.reset(); route = null; reset(); setMode('play'); };

  // ---------------------------------------------------------------- keys
  const MAP = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', Space: 'slide', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const c = e.code, live = mode === 'play';
    if (MAP[c] && live) { down.add(MAP[c]); e.preventDefault(); idle = 0; if (MAP[c] === 'gas') $('keys').classList.add('off'); return; } if (e.repeat) return;
    if (c === 'Escape' && !$('pause').hidden) return setMode('play'); if (!live) return;
    if (c === 'Escape' || c === 'KeyP') { if (cine) setCine(false); else setMode('pause'); }
    else if (c === 'KeyV') setCine(!cine); else if (/^Digit\d$/.test(c)) { const n = +c.at(-1); if (cine) film.pick(s, n ? n - 1 : null); else if (n) J.tryCode(n - 1); }
    else if (c === 'KeyC') camMode = (camMode + 1) % 3; else if (c === 'KeyR') reset(); else if (c === 'KeyE') J.accept(); else if (c === 'KeyQ') J.reject(); else if (c === 'KeyH') { audio.honk(0, .22); traffic.scare?.(s); } else if (c === 'KeyM') audio.mute();
  });
  addEventListener('keyup', e => down.delete(MAP[e.code])); addEventListener('blur', () => { down.clear(); if (mode === 'play' && !cine && !api.auto && !arg.has('bg')) setMode('pause'); }); addEventListener('resize', size);

  const pads = createTouch($('pads'), { press: k => { if (mode === 'play') { down.add(k); idle = 0; } }, release: k => down.delete(k), actions: { pause: () => mode === 'play' && setMode('pause'), honk: () => { audio.honk(0, .22); traffic.scare?.(s); }, reset } });

  // ---------------------------------------------------------------- frame
  // an upright phone sees a narrow slice, so its lens is wider
  const tall = f => camera.aspect < 1 ? Math.min(84, Math.atan(Math.tan(f * Math.PI / 360) * Math.min(1.5, 1 / camera.aspect)) * 360 / Math.PI) : f;
  const CAMS = [[4.1, 1.9, 1.15, 0], [7.0, 3.0, 1.4, 0], [2.5, 1.4, 1.15, .5]], cp = new THREE.Vector3(), ct = new THREE.Vector3(), dir = new THREE.Vector3(); let yaw = s.heading, first = true, host = null, legF = 0, legWas = 0, free = null, t = 0, shake = 0, fov = 58, blend = 0, blendFrom = null, reach = 4;
  // the title sits on the right, so the start screen frames its subject left of centre
  // setViewOffset overwrites camera.aspect with the shape of the full size it is given
  const offset = k => { if (k > .001) { const w = 1000 * camera.aspect; camera.setViewOffset(w, 1000, k * w, 0, w, 1000); } else if (camera.view?.enabled) camera.clearViewOffset(); };
  function place(dt) {
    const tip = Math.min(1, Math.abs(s.lean) / 1.3) ** 4; rider.root.position.set(s.x, s.y + tip * .2, s.z); rider.root.rotation.set(0, s.heading, 0); const st = Math.abs(s.speed) < 1.3 && s.down <= 0 ? 1 : 0; legF += (st - legF) * (first || q.still ? 1 : 1 - Math.exp(-(st ? 7 : 10) * dt)); if (Math.abs(legF - legWas) > .002) rider.setLeg(legWas = legF); rider.body.rotation.set(s.pitch, 0, s.lean - legF * .04, 'YXZ'); rider.spin.value = s.wheel % 6.28318; rider.brake.value = input.brake || input.slide ? 1 : 0;
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading); U.headPos.value.set(s.x + fx * .72, s.y + .85, s.z + fz * .72); U.headDir.value.set(fx, -.075, fz).normalize(); shake = Math.max(0, shake - dt * 2.6);
    if (free) { offset(0); camera.position.fromArray(free.eye); camera.lookAt(...free.at); camera.fov = free.fov ?? 50; camera.updateProjectionMatrix(); return; }
    if (cine || mode === 'intro') { const v = film.update(s, dt, t); camera.position.fromArray(v.eye); camera.position.y = Math.max(.18, camera.position.y); camera.lookAt(...v.at); camera.rotateZ(v.roll); camera.fov = cine ? Math.min(82, Math.atan(Math.tan(v.fov * Math.PI / 360) * 1.6) * 360 / Math.PI) : tall(v.fov); offset(cine || camera.aspect < 1 ? 0 : .21); camera.updateProjectionMatrix(); return; }
    offset(camera.aspect < 1 ? 0 : blend * .21);
    // chase camera: hangs on the direction of travel, so a slide shows the scooter's flank
    const [dist, hgt, look, off] = CAMS[camMode], k = first ? 1 : 1 - Math.exp(-(3.4 + Math.abs(s.speed) * .09) * dt), aim = Math.abs(s.speed) < 1.2 ? s.heading : s.dir + s.slip * .35; let dy = aim - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * k;
    const D = dist + Math.abs(s.speed) * .05 + (s.throttle - input.brake * .8) * .25, sx = Math.sin(yaw), sz = Math.cos(yaw); let use = D; for (let d = 1; d <= D; d += .35) if (world.clear(s.x - sx * d + sz * off, s.z - sz * d - sx * off, .22)) { use = Math.max(1.5, d - .35); break; } reach = first ? use : use < reach ? use : reach + (use - reach) * (1 - Math.exp(-3 * dt));
    cp.set(s.x - sx * reach + sz * off, s.y * .6 + hgt - (D - reach) * .12, s.z - sz * reach - sx * off); ct.set(s.x + sx * 3.2, s.y * .6 + look, s.z + sz * 3.2); const j = shake * .09 + Math.max(0, Math.abs(s.speed) - 12) * .0008;
    camera.position.set(cp.x + Math.sin(t * 61) * j, cp.y + Math.sin(t * 73 + 1) * j, cp.z + Math.sin(t * 67 + 2) * j); camera.lookAt(ct); camera.rotateZ(-Math.max(-.8, Math.min(.8, s.lean)) * .2); const want = 55 + Math.abs(s.speed) * .95; fov = first ? want : fov + (want - fov) * (1 - Math.exp(-4 * dt)); camera.fov = tall(fov);
    if (blend > 0 && blendFrom) { blend = Math.max(0, blend - dt / 1.5); const e = blend * blend * (3 - 2 * blend); camera.position.lerp(blendFrom.p, e); camera.quaternion.slerp(blendFrom.q, e); camera.fov += (blendFrom.f - camera.fov) * e; }
    camera.updateProjectionMatrix(); first = false;
  }
  const lampSort = () => { const L = props.lamps.map(l => [Math.hypot(l.head[0] - camera.position.x - dir.x * 9, l.head[2] - camera.position.z - dir.z * 9), l]).filter(a => a[0] < 70).sort((a, b) => a[0] - b[0]).slice(0, NLAMPS); for (let i = 0; i < NLAMPS; i++) { const [d, l] = L[i] ?? [99], f = l ? Math.max(0, 1 - (d / 70) ** 2) * 30 : 0; U.lampPos.array[i].set(...(l?.head ?? [0, -99, 0]), 0); U.lampCol.array[i].set(1 * f, .76 * f, .50 * f, 0); } };
  const hidden = (x, z) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz); return d > 230 || (dx * dir.x + dz * dir.z) / d < Math.cos(Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + .16) - .02; };
  const panOf = o => { const h = Math.atan2(o.x - s.x, o.z - s.z) - yaw; return -Math.sin(h); };
  const loud = map.shops.reduce((o, _, i) => { if (i % 7 === 0 && map.shops[i + 6] && /קוקטיילים|מעדנים|בירה|הופעות|מרגריטה/.test(shops[map.shops[i + 5]].sub)) o.push([map.shops[i] / 100, map.shops[i + 1] / 100]); return o; }, []);

  /** the next real corner on the route, in words */
  function nextTurn(pts) {
    let d = 0, [px, pz] = [s.x, s.z]; for (let i = 0; i < pts.length - 1 && d < 400; i++) { const [x, z] = pts[i], l = Math.hypot(x - px, z - pz); d += l; if (i > 0 || l > 4) { const a = Math.atan2(x - px, z - pz); let q = i + 1; while (q < pts.length - 1 && Math.hypot(pts[q][0] - x, pts[q][1] - z) < 12) q++; const b = Math.atan2(pts[q][0] - x, pts[q][1] - z), w = Math.atan2(Math.sin(b - a), Math.cos(b - a)); if (l > .5 && Math.abs(w) > .7) { const e = graph.project((x + pts[q][0]) / 2, (z + pts[q][1]) / 2, null, 9)?.e; return `<b>${Math.abs(w) > 2.5 ? '↶ פרסה' : w > 0 ? '↰ שמאלה' : '↱ ימינה'}</b>${e?.name && Math.abs(w) <= 2.5 ? ` ל${e.name}` : ''} · ${Math.max(10, Math.round(d / 10) * 10)} מ׳`; } } [px, pz] = [x, z]; }
    return null;
  }
  const SOUND = { offer: 'offer', accept: 'accept', reject: 'reject', msg: 'msg', picked: 'bag', paid: 'cash', late: 'bad', key: 'key', wrong: 'bad', door: 'door', fine: 'fine', near: 'combo' };
  function events() {
    for (const e of J.events.splice(0)) {
      if (SOUND[e.type]) audio.ui(SOUND[e.type]); if (e.type === 'offer' || e.type === 'accept' || e.type === 'picked' || e.type === 'paid' || e.type === 'reject') { route = null; routeAt = 0; }
      if (e.type === 'msg') hud.say(e); else if (e.type === 'picked') hud.toast('note', 'השקית בתיבה. לא לנער'); else if (e.type === 'paid') hud.toast('cash', `+${hud.nis(e.pay)} <small>${e.tip ? `טיפ ${hud.nis(e.tip)}` : 'בלי טיפ'}</small>`); else if (e.type === 'late') hud.toast('note', 'איחור. התשלום מתחיל לרדת');
      else if (e.type === 'spill' && e.by > 6) hud.toast('note', 'משהו נשפך בתיבה'); else if (e.type === 'near') hud.toast('near', `כמעט! +${hud.nis(e.v)}${e.combo > 1 ? ` <small>רצף ×${e.combo}</small>` : ''}`); else if (e.type === 'fine') hud.toast('fine', `<b>${e.name}</b>קנס ${hud.nis(e.sum)}<br><small>עיריית לילה · לתשלום מהמשכורת</small>`); else if (e.type === 'over') finish();
    }
    for (const e of traffic.events.splice(0)) {
      if (e.type === 'honk') { const d = Math.hypot(e.v.x - s.x, e.v.z - s.z); if (d < 60) audio.honk(panOf(e.v), .3 / (1 + d * .09), e.v.kind === 'bus'); } else if (mode !== 'play' || cine) continue;
      else if (e.type === 'near') { J.nearMiss(e.gap, s.speed); audio.whoosh(panOf(e)); } else if (e.type === 'bump') hud.toast('note', ['״היי!! אני הולך פה!״', '״יא אללה, תסתכל קדימה!״', '״זו מדרכה, לא נתיב!״'][e.p.id % 3]);
    }
  }
  function game(dt) {                                      // the shift, the law and what the HUD needs to know
    J.update(dt, s); const T = J.target;
    // somebody waits at the door: the kitchen's runner with the bag, or the customer
    if (T?.door) { const [x, z, nx, nz] = T.door; if (host?.of !== T.door) { host = { of: T.door, x: x + nx * 1.15, z: z + nz * 1.15, look: Math.floor(Math.abs(x * 7 + z * 3)) % 40, size: .97 + (Math.abs(x) % 1) * .07, phase: 0, gait: 0 }; host.h = Math.atan2(nx, nz); } }
    if (host) { const dx = s.x - host.x, dz = s.z - host.z, d = Math.hypot(dx, dz); if (d > 150 && !T) host = null; else if (d < 28) { const w = Math.atan2(dx, dz) - host.h; host.h += Math.atan2(Math.sin(w), Math.cos(w)) * Math.min(1, dt * 3); } } actors.host = host; actors.rider = s; for (const k of law.update(dt, s, T)) J.fine(k);
    if (T && (routeAt -= dt) <= 0) { routeAt = 1.2; route = graph.route(s.x, s.z, T.x, T.z)?.pts ?? null; turn = route && nextTurn(route); } else if (!T) route = turn = null;
    const d = T ? Math.hypot(T.x - s.x, T.z - s.z) : 0, slow = Math.abs(s.speed) >= 1.4; marker.set(T, J.phase === 'toDrop' || J.phase === 'door', camera.position);
    tell = s.down > 0 ? { text: 'אאוץ׳' } : J.phase === 'cooking' ? { text: 'אורזים לך…', fill: J.hold } : T && d < 14 && J.phase !== 'door' ? { text: slow || d < 5.2 ? 'לעצור בתוך העיגול' : 'עוד קצת, לתוך העיגול' } : law.walk > .7 ? { text: 'לרדת מהמדרכה!', warn: true } : J.phase === 'idle' && J.time > 3 ? { text: 'מחכים להזמנה…' } : null;
    hud.update(s, world.street(s.x, s.z), dt, J, { yaw, route, target: T, drop: J.phase === 'toDrop' || J.phase === 'door', turn, prompt: tell, cops: traffic.V.filter(v => v.police && Math.hypot(v.x - s.x, v.z - s.z) < 130) });
  }
  function frame(dt, draw = true) {
    if (mode !== 'pause' && mode !== 'slip') {
      t += dt; if (!q.still) U.time.value = t; idle += dt; const hands = down.size > 0; if (hands) idle = 0; if (mode === 'intro' || cine) { if (hands && mode !== 'intro') { if (auto) { auto = false; pilot.clear(); } } else if (!auto && (mode === 'intro' || idle > 2.5)) { auto = true; pilot.roam(s); } } else if (!api?.auto) auto = false;
      if (api?.auto && mode === 'play' && !cine) { const T = J.target; if (!T) pilot.clear(); else if (!pilot.goal || pilot.goal[0] !== T.x || pilot.goal[1] !== T.z) pilot.to(s, T.x, T.z); auto = true; }
      if (auto) { if (pilot.drive(s, input, dt, { cruise: api?.auto ? 13 : 10.5, stop: !!api?.auto }) && !api?.auto) pilot.roam(s); if (input.reset) reset(); if (!pilot.path) { input.gas = input.steer = 0; input.brake = s.speed > .2 ? 1 : 0; } }
      else { input.gas = down.has('gas') ? 1 : 0; input.brake = down.has('brake') ? 1 : 0; input.slide = down.has('slide') ? 1 : 0; input.steer = bars.turn((down.has('left') ? 1 : 0) - (down.has('right') ? 1 : 0), s, dt, input.slide, s.road ? world.street(s.x, s.z)?.heading ?? null : null); }
      const on = !q.still || q.live; if (on) { traffic.update(Math.min(dt, .1), s, hidden, true); step(s, input, world, dt); wake.update(s, dt); } if (s.impact > .6) shake = Math.max(shake, Math.min(1, s.impact / 8));
      if (on && (mode === 'intro' || cine || J.time < 9)) graph.hurry(s, dt, traffic.time);
      if (mode === 'play' && !cine) game(Math.min(dt, .1)); events();
      if ((nearAt -= dt) < 0) { nearAt = .25; nearBy = { bar: loud.reduce((m, [x, z]) => Math.max(m, 1 - Math.hypot(x - s.x, z - s.z) / 26), 0), traffic: traffic.density(s.x, s.z), crowd: Math.min(1, traffic.P.filter(p => Math.hypot(p.x - s.x, p.z - s.z) < 14).length / 6) }; } audio.update(s, nearBy);
    }
    place(dt); camera.updateMatrixWorld(); camera.getWorldDirection(dir); dome.position.copy(camera.position);
    if (!draw) return; const { x, z } = camera.position, half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect); city.update(x, z, 1); ground.update(x, z); props.update(x, z, dir, half); actors.update(traffic, camera.position, dir, half); lampSort();
    renderer.info.reset(); mirror.render(renderer, scene, camera); post.render();
  }
  let api = null; traffic.update(.016, s, hidden, false); film.start(s); place(0); camera.updateMatrixWorld(); camera.getWorldDirection(dir); lampSort();
  const paint = (from, to) => (n, all) => progress(from + (to - from) * (all ? n / all : 0), `צובעים את הלילה… ${Math.round((from + (to - from) * (all ? n / all : 0)) * 100)}%`), into = (rt, cam) => step => { renderer.setRenderTarget(rt); const p = renderer.compileAsync(scene, cam, null, step); renderer.setRenderTarget(null); return p; };
  for (const [i, t] of pictures.entries()) { await t.image.decode?.().catch(() => {}); renderer.initTexture(t); progress(.58 + .04 * i / pictures.length); await breathe(); }
  progress(.62, 'צובעים את הלילה…'); await breathe(); aim(s.x, s.z); try { await warm(renderer, scene, cube.children[0], into(env, cube.children[0]), paint(.62, .8)); } finally { shown(true); } capture(s.x, s.z); await breathe();
  actors.update(traffic, camera.position, dir, 1.5); props.update(s.x, s.z, { x: 0, z: 1 }, Infinity); const back = mirror.aim(renderer, camera);
  await warm(renderer, scene, camera, post.compile, paint(.8, .93)); await warm(renderer, scene, back, into(mirror.rt, back), paint(.93, .97)); progress(.98, 'עוד רגע…'); await breathe(); frame(0); await breathe();
  $('go').disabled = false; $('load').textContent = 'להתחיל משמרת'; $('go').focus();
  api = window.__game = { s, rider, world, map, graph, traffic, session: J, places, law, pilot, film, audio, actors, renderer, camera, scene, post, props, city, mirror, U, input, frame, play, reset, capture, down, auto: false, setCine, setMode, live: v => { q.live = v; }, get mode() { return mode; }, backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', view: f => { free = f; first = true; }, cam: i => { camMode = i; first = true; }, settle() { while (city.update(camera.position.x, camera.position.z, 8)); }, stats: () => ({ calls: renderer.info.render.drawCalls, tris: renderer.info.render.triangles }) };
  // ?sparse: the game runs at full rate but only draws now and then, so it can be played through on a machine without a GPU
  if (arg.has('sparse')) { let last = performance.now(), drawn = 0; setInterval(() => { const now = performance.now(), dt = Math.min(.1, (now - last) / 1000), draw = api.draw || now - drawn > 15000; last = now; frame(dt, draw); if (draw) { api.draw = false; api.drawn = (api.drawn ?? 0) + 1; drawn = last = performance.now(); } }, 16); }
  else if (!q.still) { let seen = 0; const gov = createGovernor(), ratio = renderer.getPixelRatio(); let last = performance.now(); renderer.setAnimationLoop(now => { const ms = now - last, dt = Math.min(.25, ms / 1000); last = now; const k = arg.has('fixed') ? 0 : gov.tick(ms); if (k) { renderer.setPixelRatio(ratio * k); size(); } frame(dt); if (++seen === 12 && isBlack($('view'))) rescue('black picture', broken); }); }
  return api;
}
/** last resort: say what happened and offer another try */
function broken(why) { $('intro').classList.remove('off'); $('hud').hidden = true; $('go').hidden = true; $('fail').hidden = false; $('fail').textContent = 'כרטיס המסך או הזיכרון במכשיר הזה לא הצליחו להריץ את המשחק. סגרו כרטיסיות אחרות ונסו שוב, או פתחו במחשב.'; const b = document.createElement('button'); b.className = 'retry'; b.textContent = 'לנסות שוב'; b.onclick = () => location.reload(); $('fail').append(document.createElement('br'), b); window.__broken = why; }
window.__boot = true;
boot().then(() => { window.__ready = true; }, e => { console.error(e); if (!e?.file && !isLight()) return rescue(String(e), broken); stop(); $('fail').hidden = false; $('fail').textContent = e?.file ? 'המשחק לא נטען: חלק מהקבצים לא הגיעו. בדקו את החיבור ורעננו.' : 'המשחק לא נטען. צריך דפדפן עם WebGPU או WebGL2. נסו לרענן, או לפתוח ב-Chrome מעודכן.'; $('go').hidden = true; window.__error = String(e?.stack ?? e); });
