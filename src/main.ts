import './sim/detmath'; // first, before physics loads
import Phaser from 'phaser';
import level01 from './levels/level01.json';
import { GameScene } from './game/scene';
import { Sound } from './game/audio';
import { save, store } from './save';
import type { LevelDef, SeedKind } from './sim/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage'), view = $('view');
const sound = new Sound();
sound.muted = save.muted;

/** The game is always landscape. On an upright phone the picture is turned, so tilting the phone just works, even with rotation locked. */
let turned = false, W = 0, H = 0;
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

const scene = new GameScene();
scene.level = level01 as LevelDef;
scene.sound2 = sound;
$('stars').innerHTML = [0, 1, 2].map(() => star(true, '')).join('');
scene.hud = {
  update(sim, sel) {
    for (const k of ['vine', 'mushroom'] as SeedKind[]) {
      const b = $(k); b.querySelector('b')!.textContent = String(sim.left[k]);
      b.classList.toggle('sel', sel === k && sim.left[k] > 0); b.classList.toggle('empty', sim.left[k] === 0);
    }
    // stars still within reach if the very next shot wins
    const s = scene.level.stars, n = sim.phase === 'won' ? sim.stars : sim.shotsUsed + (sim.phase === 'ready' ? 1 : 0), reach = sim.phase === 'won' ? n : sim.phase === 'failed' ? 0 : n <= s.three ? 3 : n <= s.two ? 2 : 1;
    [...$('stars').children].forEach((e, i) => e.classList.toggle('off', i >= reach));
  },
  end(stars) {
    $('end').hidden = stars === null;
    if (stars === null) return;
    $('endstars').innerHTML = stars ? [0, 1, 2].map((i) => star(i < stars, i < stars ? 'got' : '', i)).join('') : '';
    for (let i = 0; i < stars; i++) setTimeout(() => { if (!$('end').hidden) sound.star(i); }, i * 220 + 60);
  },
};

const game = new Phaser.Game({
  type: Phaser.AUTO, parent: view, backgroundColor: '#8d7fb0', banner: false,
  scale: { mode: Phaser.Scale.NONE, width: Math.round(W * dpr), height: Math.round(H * dpr) },
  input: { mouse: false, touch: false, keyboard: false, gamepad: false },
  audio: { noAudio: true }, render: { antialias: true, powerPreference: 'high-performance' }, scene,
});
function fit(): void {
  measure();
  game.scale.resize(Math.round(W * dpr), Math.round(H * dpr));
  game.canvas.style.width = W + 'px'; game.canvas.style.height = H + 'px';
  if (scene.sim) scene.layout();
}
game.events.once(Phaser.Core.Events.READY, fit);
window.addEventListener('resize', fit);

// ---- one finger, anywhere on the screen
let finger: number | null = null, x0 = 0, y0 = 0;
const local = (e: PointerEvent) => (turned ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });
stage.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (finger !== null || (e.target as Element).closest('button')) return;
  if (!$('end').hidden) { scene.restart(); sound.tap(); return; }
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
const again = () => { scene.restart(); sound.tap(); };
press('retry', again); press('again', again);
press('vine', () => scene.select('vine')); press('mushroom', () => scene.select('mushroom'));
const paintSound = () => $('sound').classList.toggle('muted', sound.muted);
press('sound', () => { sound.setMuted(!sound.muted); save.muted = sound.muted; store(); paintSound(); });
paintSound();
$('full').hidden = !document.fullscreenEnabled;
press('full', () => {
  if (document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); return; }
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
});

(window as unknown as { __game: unknown }).__game = { scene, game };
