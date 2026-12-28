import './sim/detmath'; // first, before physics loads
import Phaser from 'phaser';
import { GameScene } from './game/scene';
import { Sound } from './game/audio';
import { HINTS } from './game/hint';
import { SPOTS, nodeSvg, paintMap } from './game/map';
import { save, store } from './save';
import { KINDS } from './sim/types';
import type { LevelDef, SeedKind } from './sim/types';

const LEVELS = Object.entries(import.meta.glob<LevelDef>('./levels/level*.json', { eager: true, import: 'default' })).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, l]) => l);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage'), view = $('view');
const sound = new Sound();
sound.muted = save.muted;

/** The game is always landscape. On an upright phone the picture is turned, so tilting the phone just works, even with rotation locked. */
let turned = false, W = 0, H = 0, current = 0, onMap = false;
const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
function measure(): void {
  const w = window.innerWidth, h = window.innerHeight;
  turned = h > w;
  W = Math.max(turned ? h : w, 200); H = Math.max(turned ? w : h, 120);
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  stage.style.transform = turned ? `translate(${w}px,0) rotate(90deg)` : '';
}
measure();

const STAR = 'm12 1.8 3.1 6.5 7.1.9-5.2 4.9 1.3 7.1L12 17.7l-6.3 3.5 1.3-7.1L1.8 9.2l7.1-.9Z';
const star = (on: boolean, cls: string, i = 0) => `<svg viewBox="0 0 24 24" class="${cls}" style="animation-delay:${i * 0.22}s"><path d="${STAR}" fill="${on ? '#ffcf5c' : '#6b4a7d'}" stroke="#3a2440" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const ICONS: Record<SeedKind, string> = {
  vine: '<path d="M20 35C20 26 9 27 10 18s13-9 13-2-9 5-7 0" fill="none" stroke="#7fd08a" stroke-width="3.4" stroke-linecap="round"/><path d="M20 30c1-6 6-9 13-8-1 6-6 9-13 8Z" fill="#a8e6a1"/>',
  mushroom: '<path d="M16 20h8l1.5 13q-5.5 3-11 0Z" fill="#fff1dc"/><path d="M4 21C5 9 13 5 20 5s15 4 16 16q-16 5-32 0Z" fill="#ff7f9c"/><g fill="#ffe3e8"><circle cx="13" cy="14" r="2.8"/><circle cx="22" cy="10" r="2.2"/><circle cx="28" cy="16" r="2.6"/></g>',
  root: '<path d="M12 36Q15 24 13 14q1-5 7-5t7 5q-2 10 1 22Z" fill="#c9986a"/><path d="M17 35q2-12 0-20M23 35q-2-10 1-19" fill="none" stroke="#7d5239" stroke-width="1.8" stroke-linecap="round"/><path d="M20 1l6 6H14Z" fill="#fff6e6"/><path d="M4 33h7M29 33h7" stroke="#7fd08a" stroke-width="3" stroke-linecap="round"/>',
  gourd: '<circle cx="20" cy="22" r="14" fill="#f2c84b"/><path d="M20 8Q3 22 20 36M20 8Q37 22 20 36M20 8V36" fill="none" stroke="#6aa34f" stroke-width="2.6"/><path d="M20 8q0-4 5-5" fill="none" stroke="#6aa34f" stroke-width="3.4" stroke-linecap="round"/>',
};

const best = (i: number) => save.best[LEVELS[i].id] ?? 0;
const isOpen = (i: number) => i === 0 || best(i) > 0 || best(i - 1) > 0;

const scene = new GameScene();
scene.level = LEVELS[0];
scene.sound2 = sound;
$('stars').innerHTML = [0, 1, 2].map(() => star(true, '')).join('');
let starTimers: ReturnType<typeof setTimeout>[] = [];
scene.hud = {
  update(sim, sel) {
    for (const b of $('tray').children as HTMLCollectionOf<HTMLElement>) {
      const k = b.id as SeedKind; b.querySelector('b')!.textContent = String(sim.left[k]);
      b.classList.toggle('sel', sel === k && sim.left[k] > 0); b.classList.toggle('empty', sim.left[k] === 0);
    }
    // stars still within reach if the very next shot wins
    const s = scene.level.stars, n = sim.shotsUsed + (sim.phase === 'ready' ? 1 : 0), reach = sim.phase === 'won' ? sim.stars : sim.phase === 'failed' ? 0 : n <= s.three ? 3 : n <= s.two ? 2 : 1;
    [...$('stars').children].forEach((e, i) => e.classList.toggle('off', i >= reach));
  },
  end(stars) {
    starTimers.forEach(clearTimeout); starTimers = [];
    const e = $('end'); e.hidden = stars === null;
    if (stars === null) return;
    e.className = stars ? 'won' : 'lost';
    $('next').hidden = !stars;
    $('endstars').innerHTML = stars ? [0, 1, 2].map((i) => star(i < stars, i < stars ? 'got' : '', i)).join('') : '';
    for (let i = 0; i < stars; i++) starTimers.push(setTimeout(() => sound.star(i), i * 220 + 60));
  },
  fired() { $('hint').hidden = true; },
};

function openLevel(i: number): void {
  current = i; onMap = false;
  const l = LEVELS[i];
  $('tray').innerHTML = KINDS.filter((k) => l.seeds[k]).map((k) => `<button class="seed" id="${k}" aria-label="${k} seed"><svg viewBox="0 0 40 40">${ICONS[k]}</svg><b></b></button>`).join('');
  $('map').hidden = true; $('hud').hidden = false;
  scene.running = true;
  scene.openLevel(l);
  showHint();
  sound.music(l.theme ?? 'dawn');
}
/** A seed the player has not used before gets a little moving picture, until the level is won. */
function showHint(): void {
  const k = LEVELS[current].teaches, h = $('hint');
  h.hidden = !k || best(current) > 0;
  if (h.hidden || !k) return;
  h.innerHTML = HINTS[k];
  const zoom = Math.min(W / (scene.level.world.width * 64), H / ((scene.level.world.height + 1.35) * 64));
  const x = 3.6 * 64 * zoom + (W - scene.level.world.width * 64 * zoom) / 2, y = H - (1.35 + 4.3) * 64 * zoom;
  h.style.left = Math.round(x - 14) + 'px'; h.style.top = Math.max(70, Math.round(y - 116)) + 'px';
}
function openMap(): void {
  onMap = true; scene.running = false;
  scene.hud.end(null); $('hint').hidden = true; $('hud').hidden = true; $('map').hidden = false;
  sound.slow(false); sound.music('map');
  drawMap();
}
function drawMap(): void {
  let done = 0; while (done < LEVELS.length && best(done)) done++;
  paintMap($<HTMLCanvasElement>('mapart'), W, H, dpr, done);
  $('nodes').innerHTML = LEVELS.map((_, i) => `<button data-i="${i}" class="${isOpen(i) && !best(i) ? 'now' : ''}" aria-label="Level ${i + 1}" aria-disabled="${!isOpen(i)}" style="left:${SPOTS[i][0] * 100}%;top:${SPOTS[i][1] * 100}%">${nodeSvg(i + 1, best(i), isOpen(i))}</button>`).join('');
}

const game = new Phaser.Game({
  type: Phaser.AUTO, parent: view, backgroundColor: '#4a3357', banner: false,
  scale: { mode: Phaser.Scale.NONE, width: Math.round(W * dpr), height: Math.round(H * dpr) },
  input: { mouse: false, touch: false, keyboard: false, gamepad: false },
  audio: { noAudio: true }, render: { antialias: true, powerPreference: 'high-performance' }, scene,
});
function fit(): void {
  measure();
  game.scale.resize(Math.round(W * dpr), Math.round(H * dpr));
  game.canvas.style.width = W + 'px'; game.canvas.style.height = H + 'px';
  if (scene.sim) scene.layout();
  if (onMap) drawMap(); else if (!$('hint').hidden) showHint();
}
game.events.once(Phaser.Core.Events.READY, fit);
scene.booted = () => { if (LEVELS.some((_, i) => best(i))) openMap(); else openLevel(0); }; // a new player lands straight in the first level
window.addEventListener('resize', fit);

// ---- one finger, anywhere on the screen
let finger: number | null = null, x0 = 0, y0 = 0;
const local = (e: PointerEvent) => (turned ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });
stage.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (onMap || finger !== null || (e.target as Element).closest('button')) return;
  if (!$('end').hidden) { if ($('end').className === 'lost') again(); return; }
  finger = e.pointerId; ({ x: x0, y: y0 } = local(e));
  try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  scene.pullStart();
});
stage.addEventListener('pointermove', (e) => {
  if (e.pointerId !== finger) return;
  const p = local(e), full = Math.min(150, Math.max(90, W * 0.16));
  scene.pullMove((p.x - x0) / full, -(p.y - y0) / full);
});
const up = (cancel: boolean) => (e: PointerEvent) => { if (e.pointerId === finger) { finger = null; scene.pullEnd(cancel); } };
stage.addEventListener('pointerup', up(false));
stage.addEventListener('pointercancel', up(true));
stage.addEventListener('pointerup', () => sound.unlock()); // iOS counts the release as the gesture
for (const t of ['contextmenu', 'touchmove', 'gesturestart']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });

const press = (id: string, f: () => void) => $(id).addEventListener('click', f);
const again = () => { scene.restart(); showHint(); sound.tap(); };
press('retry', again); press('again', again);
press('tomap', () => { sound.tap(); openMap(); }); press('endmap', () => { sound.tap(); openMap(); });
press('next', () => { sound.tap(); if (current + 1 < LEVELS.length) openLevel(current + 1); else openMap(); });
$('tray').addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (b) scene.select(b.id as SeedKind); });
$('nodes').addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button'); if (!b) return;
  const i = Number(b.dataset.i);
  if (isOpen(i)) { sound.tap(); openLevel(i); } else { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); sound.hit('machine', 4); }
});
const paintSound = () => { for (const id of ['sound', 'sound2']) $(id).classList.toggle('muted', sound.muted); };
const flip = () => { sound.setMuted(!sound.muted); save.muted = sound.muted; store(); paintSound(); };
press('sound', flip); press('sound2', flip); paintSound();
$('full').hidden = !document.fullscreenEnabled;
press('full', () => {
  if (document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); return; }
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
});

(window as unknown as { __game: unknown }).__game = { scene, game, openLevel, openMap, LEVELS };
