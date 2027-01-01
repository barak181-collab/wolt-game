import './sim/detmath'; // first, before physics loads
import Phaser from 'phaser';
import { GameScene } from './game/scene';
import { Sound } from './game/audio';
import { HINTS } from './game/hint';
import { SPOTS, flower, nodeSvg, paintMap } from './game/map';
import { save, store } from './save';
import { KINDS } from './sim/types';
import type { LevelDef, SeedKind, Shot } from './sim/types';
import PLANS from './levels/hints.json';
import { HEBREW } from './game/text';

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

const ICONS: Record<SeedKind, string> = {
  vine: '<path d="M2 27H11V38H2ZM29 27H38V38H29Z" fill="#c9986a"/><path d="M11 33H29V38H11Z" fill="#7cc4dc"/><path d="M3 25H37" stroke="#4fa862" stroke-width="5.5" stroke-linecap="round"/><path d="M4 23.5H36" stroke="#a8e6a1" stroke-width="2" stroke-linecap="round"/><path d="M12 22q-1-8 7-9 1 8-7 9ZM24 22q0-7 7-8 0 8-7 8Z" fill="#7fd08a"/><path d="M13 7h12m-4-4 4 4-4 4" fill="none" stroke="#fff6e6" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  mushroom: '<path d="M16 20h8l1.5 13q-5.5 3-11 0Z" fill="#fff1dc"/><path d="M4 21C5 9 13 5 20 5s15 4 16 16q-16 5-32 0Z" fill="#ff7f9c"/><g fill="#ffe3e8"><circle cx="13" cy="14" r="2.8"/><circle cx="22" cy="10" r="2.2"/><circle cx="28" cy="16" r="2.6"/></g>',
  root: '<path d="M5 5h12v11H5Z" fill="#b56a48" stroke="#e6a27a" stroke-width="1.5" transform="rotate(-14 11 10)"/><path d="M24 4h12v11H24Z" fill="#b56a48" stroke="#e6a27a" stroke-width="1.5" transform="rotate(16 30 9)"/><path d="M20 36Q19 25 9 19M20 36Q21 25 31 18M20 36V15M20 33Q12 31 5 32M20 33Q28 31 35 32" fill="none" stroke="#c9986a" stroke-width="3.6" stroke-linecap="round"/>',
};

const best = (i: number) => save.best[LEVELS[i].id] ?? 0;
const isOpen = (i: number) => i === 0 || best(i) > 0 || best(i - 1) > 0 || i < (save.open ?? 0);
let fails = 0; // in a row, on this level

const scene = new GameScene();
scene.level = LEVELS[0];
scene.sound2 = sound;
const gauge = (pct: number, big = false) => `<svg viewBox="0 0 62 62">${flower(pct, '#ff9db2', big ? 'got' : '')}</svg><b>${pct}%</b>`;
scene.hud = {
  update(sim, sel) {
    for (const b of $('tray').children as HTMLCollectionOf<HTMLElement>) {
      const k = b.id as SeedKind; b.querySelector('b')!.textContent = String(sim.left[k]);
      b.classList.toggle('sel', sel === k && sim.left[k] > 0); b.classList.toggle('empty', sim.left[k] === 0);
    }
  },
  bloom(pct) { $('bloom').innerHTML = gauge(pct); $('bloom').dataset.pct = String(pct); },
  end(pct) {
    const e = $('end'); e.hidden = pct === null;
    if (pct === null) return;
    e.className = pct ? 'won' : 'lost'; e.classList.toggle('full', pct >= 100);
    fails = pct ? 0 : fails + 1;
    $('next').hidden = !pct && fails < 3; // nobody has to stay stuck
    $('help').hidden = !!pct;
    $('endbloom').innerHTML = pct ? gauge(pct, true) : '';
    if (pct >= 100) for (let i = 0; i < 6; i++) setTimeout(() => sound.petal(4 + i), 150 + i * 110);
  },
  say(text, more, stuck, kind) {
    const s = $('say'); s.hidden = !text; if (text) { s.innerHTML = kind ? `<i>${HINTS[kind]}</i>` : ''; const d = s.appendChild(document.createElement('div')); for (const [t, c] of [[text, 'b'], [more, 'small']] as const) if (t) d.appendChild(document.createElement(c)).textContent = t; }
    $('retry').classList.toggle('look', stuck);
  },
};

function openLevel(i: number): void {
  if (i !== current) fails = 0;
  current = i; onMap = false;
  const l = LEVELS[i];
  scene.plan = (PLANS as Record<string, unknown>)[l.id] as Shot[];
  scene.coach = best(i) ? 0 : i < 2 || l.teaches ? 2 : 0; // the first levels, and every new plant, explain themselves
  $('tray').innerHTML = KINDS.filter((k) => l.seeds[k]).map((k) => `<button class="seed" id="${k}" aria-label="${k} seed"><svg viewBox="0 0 40 40">${ICONS[k]}</svg><b></b></button>`).join('');
  $('map').hidden = true; $('hud').hidden = false;
  scene.running = true;
  scene.openLevel(l);
  sound.music(l.theme ?? 'dawn');
}
function openMap(): void {
  onMap = true; scene.running = false;
  scene.hud.end(null); $('hud').hidden = true; $('map').hidden = false;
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
  if (onMap) drawMap();
}
game.events.once(Phaser.Core.Events.READY, fit);
scene.booted = () => { if (LEVELS.some((_, i) => best(i))) openMap(); else openLevel(0); }; // a new player lands straight in the first level
window.addEventListener('resize', fit);

// ---- one finger, anywhere on the screen: the firefly is always right under it
let finger: number | null = null, x0 = 0, y0 = 0, t0 = 0, dragged = false;
const lead = (x: number, y: number) => { const p = scene.spotAt(x, y, W, H); scene.aimMove(p.x, p.y); };
const local = (e: PointerEvent) => (turned ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });
stage.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (onMap || finger !== null || (e.target as Element).closest('button')) return;
  if (!$('end').hidden) { if ($('end').classList.contains('lost')) again(); return; }
  finger = e.pointerId; ({ x: x0, y: y0 } = local(e));
  try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  t0 = performance.now(); dragged = false;
  scene.aimStart(); lead(x0, y0);
});
stage.addEventListener('pointermove', (e) => {
  if (e.pointerId !== finger) return;
  const p = local(e);
  if (Math.hypot(p.x - x0, p.y - y0) > 10) dragged = true;
  lead(p.x, p.y);
});
const up = (cancel: boolean) => (e: PointerEvent) => { if (e.pointerId === finger) { finger = null; scene.aimEnd(cancel || (!dragged && performance.now() - t0 < 250)); /* a stray tap never costs a seed */ } };
stage.addEventListener('pointerup', up(false));
stage.addEventListener('pointercancel', up(true));
stage.addEventListener('pointerup', () => sound.unlock()); // iOS counts the release as the gesture
for (const t of ['contextmenu', 'touchmove', 'gesturestart']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });

const press = (id: string, f: () => void) => $(id).addEventListener('click', f);
const again = () => { scene.restart(); sound.tap(); };
press('retry', again); press('again', again);
press('bulb', () => { sound.tap(); scene.askHint(); }); press('help', () => { again(); scene.askHint(); });
$('say').dir = HEBREW ? 'rtl' : 'ltr';
press('tomap', () => { sound.tap(); openMap(); }); press('endmap', () => { sound.tap(); openMap(); });
press('next', () => { sound.tap(); if (!best(current)) { save.open = Math.max(save.open ?? 0, current + 2); store(); } if (current + 1 < LEVELS.length) openLevel(current + 1); else openMap(); });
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
