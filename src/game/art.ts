/** All art is painted in code. PX = texture pixels per metre. */
import type Phaser from 'phaser';
import type { Material, Theme } from '../sim/types';
export const PX = 64;   // Phaser units per metre
const HD = 2;           // extra sharpness for baked textures
export const TEX = PX * HD;
export const C = { dot: 0x120c16, ink: 0x3a2440, vine: 0x4fa862, vineDark: 0x2f7a50, leaf: 0x8fdc86, paper: 0xfff6e6, gold: 0xffcf5c, rust: 0xd9683a };

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
type Ctx = CanvasRenderingContext2D;

function bake(tx: Phaser.Textures.TextureManager, key: string, wm: number, hm: number, res: number, draw: (c: Ctx) => void): string {
  if (tx.exists(key)) return key;
  const t = tx.createCanvas(key, Math.ceil(wm * res), Math.ceil(hm * res))!;
  const c = t.getContext(); c.scale(res, res); draw(c); t.refresh();
  return key;
}
function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); }

export function blockTexture(tx: Phaser.Textures.TextureManager, mat: Material, w: number, h: number, cracked: boolean): string {
  const key = `b-${mat}-${w.toFixed(2)}-${h.toFixed(2)}-${cracked ? 1 : 0}`;
  return bake(tx, key, w, h, TEX, (c) => {
    const r = rng(Math.round(w * 971 + h * 7919) + mat.length);
    c.save();
    rr(c, 0, 0, w, h, mat === 'stone' ? 0.1 : mat === 'wood' ? 0.07 : 0.05); c.clip();
    const flat = w >= h, L = flat ? w : h, T = flat ? h : w;
    if (mat === 'wood') {
      c.fillStyle = '#e0a45e'; c.fillRect(0, 0, w, h);
      if (!flat) { c.translate(w, 0); c.rotate(Math.PI / 2); }
      for (let i = 0; i < 5; i++) {
        c.strokeStyle = i % 2 ? '#c98947' : '#edbb78'; c.lineWidth = 0.02 + r() * 0.03;
        const y = T * (0.12 + i * 0.19); c.beginPath(); c.moveTo(0, y);
        for (let x = 0; x <= L; x += 0.3) c.lineTo(x, y + (r() - 0.5) * 0.05); c.stroke();
      }
      c.strokeStyle = '#b87436'; c.lineWidth = 0.03;
      for (let i = 0; i < Math.max(1, L / 1.6); i++) { c.beginPath(); c.ellipse(0.3 + r() * (L - 0.6), T * (0.35 + r() * 0.3), 0.09, 0.05, 0, 0, 7); c.stroke(); }
      c.fillStyle = '#c98947'; c.fillRect(0, 0, 0.07, T); c.fillRect(L - 0.07, 0, 0.07, T);
    } else if (mat === 'glass') {
      const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#c9f6f5cc'); g.addColorStop(0.5, '#8fdfe88c'); g.addColorStop(1, '#b8f0f2b8');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ffffff'; c.lineWidth = 0.07; rr(c, 0, 0, w, h, 0.05); c.stroke();
      c.globalAlpha = 0.65; c.fillStyle = '#fff';
      for (let k = 0.25; k < L; k += 0.85) { c.beginPath(); if (flat) { c.moveTo(k, 0); c.lineTo(k + 0.18, 0); c.lineTo(k, h); c.lineTo(k - 0.18, h); } else { c.moveTo(0, k + 0.18); c.lineTo(w, k); c.lineTo(w, k + 0.16); c.lineTo(0, k + 0.34); } c.fill(); }
      c.globalAlpha = 1;
    } else {
      c.fillStyle = '#7f87a3'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < w * h * 16 + 5; i++) { c.fillStyle = r() > 0.5 ? '#8f97b3' : '#717995'; c.beginPath(); c.ellipse(r() * w, r() * h, 0.05 + r() * 0.13, 0.04 + r() * 0.07, r() * 3, 0, 7); c.fill(); }
      c.fillStyle = '#6f9e6c'; // a little moss on the shoulders
      for (let x = 0; x < w; x += 0.12) if (r() > 0.45) { c.beginPath(); c.arc(x, 0, 0.04 + r() * 0.08, 0, 7); c.fill(); }
    }
    c.restore(); c.save();
    if (mat !== 'glass') { // light from the upper left
      c.lineWidth = 0.06; c.strokeStyle = mat === 'wood' ? '#f7d199' : '#a9b1ca'; c.beginPath(); c.moveTo(0.05, h - 0.08); c.lineTo(0.05, 0.05); c.lineTo(w - 0.08, 0.05); c.stroke();
      c.strokeStyle = mat === 'wood' ? '#a8652e' : '#565d7c'; c.beginPath(); c.moveTo(0.08, h - 0.03); c.lineTo(w - 0.03, h - 0.03); c.lineTo(w - 0.03, 0.08); c.stroke();
    }
    if (cracked) {
      c.strokeStyle = mat === 'wood' ? '#6d3d1f' : '#3f4460'; c.lineWidth = 0.035; c.lineJoin = 'round';
      for (let k = 0; k < Math.max(2, L * 1.2); k++) {
        let x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y);
        for (let i = 0; i < 4; i++) { x += (r() - 0.5) * 0.4; y += (r() - 0.5) * 0.4; c.lineTo(x, y); } c.stroke();
      }
    }
    c.restore();
  });
}

/** Everything whose size never changes. */
export function bakeAll(tx: Phaser.Textures.TextureManager): void {
  // machine: a squat boiler on stub feet with a chimney. 1.5 x 1.5 m canvas, body centred.
  const LOOKS = [
    { lo: '#a4452f', mid: '#d9683a', hi: '#f08a4b', dark: '#8f3e2c', foot: '#6b3a2e', rivet: '#ffc48a' },
    { lo: '#2f6f78', mid: '#4b9a98', hi: '#7cc7b8', dark: '#2a5a66', foot: '#274a57', rivet: '#d6f3df' },
    { lo: '#a8772a', mid: '#dca63c', hi: '#f7cf6b', dark: '#8a5a24', foot: '#6b4526', rivet: '#fff0bd' },
  ];
  const machine = (look: number) => (c: Ctx) => {
    const K = LOOKS[look];
    c.translate(0.75, 0.75);
    c.fillStyle = K.foot; rr(c, -0.42, 0.34, 0.26, 0.17, 0.06); c.fill(); rr(c, 0.16, 0.34, 0.26, 0.17, 0.06); c.fill();
    if (look === 0) { c.fillStyle = '#8a4630'; rr(c, 0.12, -0.7, 0.18, 0.3, 0.04); c.fill(); c.fillStyle = '#a95737'; rr(c, 0.08, -0.72, 0.26, 0.09, 0.03); c.fill(); }
    if (look === 1) { // an old watering can: spout and handle
      c.strokeStyle = K.dark; c.lineWidth = 0.1; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.4, 0.1); c.lineTo(-0.62, -0.3); c.stroke();
      c.fillStyle = K.mid; c.beginPath(); c.moveTo(-0.73, -0.27); c.lineTo(-0.54, -0.42); c.lineTo(-0.5, -0.33); c.lineTo(-0.68, -0.18); c.fill();
      c.lineWidth = 0.075; c.beginPath(); c.arc(0.1, -0.42, 0.24, 3.3, 6.2); c.stroke();
    }
    if (look === 2) { // clockwork: a wind-up key and an antenna
      c.fillStyle = K.dark; for (const y of [-0.12, 0.12]) { c.beginPath(); c.ellipse(0.62, y, 0.1, 0.12, 0, 0, 7); c.fill(); } c.fillRect(0.42, -0.04, 0.2, 0.08);
      c.strokeStyle = K.dark; c.lineWidth = 0.05; c.beginPath(); c.moveTo(-0.1, -0.5); c.lineTo(-0.16, -0.66); c.stroke(); c.fillStyle = '#ff7f6b'; c.beginPath(); c.arc(-0.17, -0.67, 0.065, 0, 7); c.fill();
    }
    const g = c.createLinearGradient(-0.5, -0.4, 0.5, 0.4); g.addColorStop(0, K.hi); g.addColorStop(0.55, K.mid); g.addColorStop(1, K.lo);
    c.fillStyle = g; c.beginPath(); c.moveTo(-0.3, -0.5); c.quadraticCurveTo(0, -0.58, 0.3, -0.5); c.quadraticCurveTo(0.47, -0.42, 0.45, -0.1); c.lineTo(0.5, 0.26); c.quadraticCurveTo(0.5, 0.43, 0.36, 0.43); c.lineTo(-0.36, 0.43); c.quadraticCurveTo(-0.5, 0.43, -0.5, 0.26); c.lineTo(-0.45, -0.1); c.quadraticCurveTo(-0.47, -0.42, -0.3, -0.5); c.fill();
    c.save(); c.clip();
    const r = rng(77);
    for (let i = 0; i < 16; i++) { c.fillStyle = r() > 0.5 ? '#8f3e2c88' : look === 1 ? '#d9683a77' : '#5fb3a366'; c.beginPath(); c.ellipse((r() - 0.5) * 0.95, (r() - 0.5) * 0.9, 0.03 + r() * 0.08, 0.02 + r() * 0.05, r() * 3, 0, 7); c.fill(); }
    c.fillStyle = K.dark; c.fillRect(-0.5, 0.2, 1, 0.06); c.restore();
    c.fillStyle = K.rivet; for (const x of [-0.38, -0.13, 0.13, 0.38]) { c.beginPath(); c.arc(x, 0.23, 0.028, 0, 7); c.fill(); }
    c.fillStyle = '#5e2f2c'; c.beginPath(); c.arc(0, -0.13, 0.27, 0, 7); c.fill();
    c.fillStyle = '#ffb27a'; c.beginPath(); c.arc(0, -0.13, 0.235, 0, 7); c.fill();
    c.fillStyle = '#fff3c9'; c.beginPath(); c.arc(0, -0.13, 0.2, 0, 7); c.fill();
    c.strokeStyle = '#5e2f2c'; c.lineWidth = 0.035; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.15, 0.335); c.lineTo(-0.05, 0.31); c.lineTo(0.05, 0.345); c.lineTo(0.15, 0.32); c.stroke();
  };
  for (const k of [0, 1, 2]) {
    bake(tx, 'machine-' + k, 1.5, 1.5, TEX, machine(k));
    bake(tx, 'lid-' + k, 0.56, 0.56, TEX, (c) => { c.fillStyle = LOOKS[k].mid; c.beginPath(); c.arc(0.28, 0.28, 0.24, 0, 7); c.fill(); c.strokeStyle = '#5e2f2c'; c.lineWidth = 0.035; c.beginPath(); c.arc(0.28, 0.2, 0.2, 0.5, 2.64); c.stroke(); });
  }
  bake(tx, 'pupil', 0.26, 0.26, TEX, (c) => { c.fillStyle = '#3a2440'; c.beginPath(); c.arc(0.13, 0.13, 0.115, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0.09, 0.085, 0.036, 0, 7); c.fill(); });

  const seed = (body: string, light: string, mark: (c: Ctx) => void) => (c: Ctx) => {
    c.translate(0.45, 0.45); c.fillStyle = body; c.beginPath(); c.arc(0, 0, 0.34, 0, 7); c.fill();
    c.fillStyle = light; c.beginPath(); c.ellipse(-0.1, -0.13, 0.15, 0.1, -0.6, 0, 7); c.fill(); mark(c);
    c.fillStyle = '#3a2440'; for (const x of [0.02, 0.2]) { c.beginPath(); c.ellipse(x, 0.0, 0.035, 0.055, 0, 0, 7); c.fill(); }
  };
  bake(tx, 'seed-vine', 0.9, 0.9, TEX, seed('#58b56b', '#9fe59a', (c) => { c.fillStyle = '#c9f5b4'; c.beginPath(); c.moveTo(-0.02, -0.3); c.quadraticCurveTo(0.02, -0.5, 0.2, -0.42); c.quadraticCurveTo(0.16, -0.28, -0.02, -0.3); c.fill(); }));
  bake(tx, 'seed-mushroom', 0.9, 0.9, TEX, seed('#ff7f9c', '#ffc0cd', (c) => { c.fillStyle = '#fff1dc'; for (const [x, y, r] of [[-0.18, 0.12, 0.06], [0.07, 0.21, 0.05], [0.13, -0.22, 0.05]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } }));

  bake(tx, 'seed-root', 0.9, 0.9, TEX, seed('#b98a5e', '#e6c08d', (c) => { c.strokeStyle = '#8a5d3d'; c.lineWidth = 0.045; c.lineCap = 'round'; for (const k of [-0.6, 0, 0.6]) { c.beginPath(); c.moveTo(Math.sin(k) * 0.3, -Math.cos(k) * 0.3); c.quadraticCurveTo(Math.sin(k) * 0.42, -Math.cos(k) * 0.36, Math.sin(k * 1.5) * 0.4, -Math.cos(k * 1.3) * 0.43); c.stroke(); } c.beginPath(); c.arc(0, 0, 0.24, 1.9, 2.9); c.stroke(); }));
  bake(tx, 'seed-gourd', 0.9, 0.9, TEX, seed('#f2c84b', '#fff0a8', (c) => { c.strokeStyle = '#5f9e4d'; c.lineWidth = 0.05; for (const k of [-0.22, 0.24]) { c.beginPath(); c.moveTo(0, -0.33); c.quadraticCurveTo(k * 1.7, 0, k * 0.3, 0.33); c.stroke(); } c.fillStyle = '#5f9e4d'; rr(c, -0.045, -0.43, 0.09, 0.14, 0.03); c.fill(); }));
  bake(tx, 'gourd', 2.2, 2.2, TEX, (c) => {
    c.translate(1.1, 1.1);
    const g = c.createRadialGradient(-0.35, -0.4, 0.1, 0, 0, 1); g.addColorStop(0, '#fff0a8'); g.addColorStop(0.45, '#f2c84b'); g.addColorStop(1, '#c98a2f'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 0.95, 0, 7); c.fill();
    c.save(); c.clip(); c.lineCap = 'round';
    for (const k of [-0.95, -0.5, 0, 0.5, 0.95]) { c.strokeStyle = '#6aa34f'; c.lineWidth = 0.13; c.beginPath(); c.moveTo(0, -0.95); c.quadraticCurveTo(k * 1.75, 0, 0, 0.95); c.stroke(); c.strokeStyle = '#8fc765'; c.lineWidth = 0.04; c.beginPath(); c.moveTo(-0.02, -0.95); c.quadraticCurveTo(k * 1.75 - 0.03, 0, -0.02, 0.95); c.stroke(); }
    c.restore(); c.strokeStyle = '#4b7d3c'; c.lineWidth = 0.17; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -0.86); c.quadraticCurveTo(0.02, -1, 0.1, -1.0); c.stroke();
    c.fillStyle = '#3a2440'; for (const x of [-0.24, 0.24]) { c.beginPath(); c.ellipse(x, 0.02, 0.075, 0.12, 0, 0, 7); c.fill(); } c.strokeStyle = '#3a2440'; c.lineWidth = 0.05; c.beginPath(); c.arc(0, 0.17, 0.12, 0.3, 2.84); c.stroke();
    c.fillStyle = '#ff9d6b88'; for (const x of [-0.44, 0.44]) { c.beginPath(); c.ellipse(x, 0.2, 0.12, 0.07, 0, 0, 7); c.fill(); }
  });
  bake(tx, 'root', 1.2, 2.7, TEX, (c) => {
    const g = c.createLinearGradient(0.1, 0, 1.1, 0); g.addColorStop(0, '#d9ae7c'); g.addColorStop(0.5, '#b98a5e'); g.addColorStop(1, '#7d5239'); c.fillStyle = g;
    c.beginPath(); c.moveTo(0.15, 2.7); c.bezierCurveTo(0.05, 2, 0.25, 1.4, 0.14, 0.3); c.quadraticCurveTo(0.2, 0.08, 0.6, 0.06); c.quadraticCurveTo(1, 0.08, 1.06, 0.3); c.bezierCurveTo(0.95, 1.2, 1.15, 1.9, 1.05, 2.7); c.fill();
    c.lineCap = 'round'; for (const [x, k, col, w] of [[0.35, 0.1, '#8a5d3d', 0.05], [0.55, -0.12, '#e6c08d', 0.05], [0.72, 0.1, '#8a5d3d', 0.06], [0.88, -0.08, '#6b4430', 0.04]] as const) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, 0.22); c.bezierCurveTo(x + k, 0.9, x - k, 1.7, x + k * 0.6, 2.7); c.stroke(); }
    c.fillStyle = '#8fdc86'; for (const [x, y, a] of [[0.17, 0.9, 2.6], [1.03, 1.35, 0.4], [0.16, 1.9, 2.8]]) { c.save(); c.translate(x, y); c.rotate(-a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0.1, -0.1, 0.2, 0); c.quadraticCurveTo(0.1, 0.1, 0, 0); c.fill(); c.restore(); }
  });
  for (const [k, col, mid] of [[0, '#ff9db2', '#ffcf5c'], [1, '#fff1dc', '#ff9d4d'], [2, '#b79bff', '#ffe28a']] as const) bake(tx, 'flower-' + k, 1, 1.4, TEX, (c) => {
    c.strokeStyle = '#4fa862'; c.lineWidth = 0.07; c.lineCap = 'round'; c.beginPath(); c.moveTo(0.5, 1.4); c.quadraticCurveTo(0.42, 1, 0.5, 0.45); c.stroke();
    c.fillStyle = '#6cc276'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0.47, 1.2); c.quadraticCurveTo(0.47 + s * 0.2, 0.9, 0.5 + s * 0.4, 0.98); c.quadraticCurveTo(0.5 + s * 0.25, 1.2, 0.47, 1.2); c.fill(); }
    c.fillStyle = col; for (let i = 0; i < 7; i++) { c.save(); c.translate(0.5, 0.45); c.rotate((i / 7) * 6.283); c.beginPath(); c.ellipse(0, -0.25, 0.12, 0.19, 0, 0, 7); c.fill(); c.restore(); }
    c.fillStyle = mid; c.beginPath(); c.arc(0.5, 0.45, 0.13, 0, 7); c.fill();
  });

  bake(tx, 'stem', 0.9, 0.9, TEX, (c) => { const g = c.createLinearGradient(0, 0, 0.9, 0); g.addColorStop(0.2, '#fff6e2'); g.addColorStop(0.8, '#e5cdb8'); c.fillStyle = g; c.beginPath(); c.moveTo(0.27, 0); c.lineTo(0.63, 0); c.quadraticCurveTo(0.62, 0.6, 0.76, 0.88); c.quadraticCurveTo(0.45, 0.94, 0.14, 0.88); c.quadraticCurveTo(0.28, 0.6, 0.27, 0); c.fill(); });
  bake(tx, 'cap', 2.5, 1.05, TEX, (c) => {
    c.fillStyle = '#d9557a'; c.beginPath(); c.ellipse(1.25, 0.76, 1.18, 0.24, 0, 0, 7); c.fill();
    c.fillStyle = '#ffd9d0'; c.beginPath(); c.ellipse(1.25, 0.8, 0.95, 0.15, 0, 0, 7); c.fill();
    const g = c.createLinearGradient(0, 0, 0, 0.9); g.addColorStop(0, '#ff9db2'); g.addColorStop(1, '#f2668a'); c.fillStyle = g;
    c.beginPath(); c.moveTo(0.06, 0.74); c.bezierCurveTo(0.12, 0.2, 0.75, 0.04, 1.25, 0.04); c.bezierCurveTo(1.75, 0.04, 2.38, 0.2, 2.44, 0.74); c.quadraticCurveTo(1.25, 0.96, 0.06, 0.74); c.fill();
    c.fillStyle = '#fff1f0'; for (const [x, y, a, b] of [[0.6, 0.45, 0.15, 0.1], [1.1, 0.24, 0.13, 0.08], [1.5, 0.52, 0.17, 0.11], [1.95, 0.4, 0.11, 0.08], [0.98, 0.63, 0.08, 0.05]]) { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 7); c.fill(); }
  });
  bake(tx, 'leaf', 0.6, 0.34, TEX, (c) => { c.fillStyle = '#8fdc86'; c.beginPath(); c.moveTo(0, 0.17); c.quadraticCurveTo(0.22, -0.08, 0.59, 0.15); c.quadraticCurveTo(0.24, 0.42, 0, 0.17); c.fill(); c.strokeStyle = '#4fa862'; c.lineWidth = 0.025; c.beginPath(); c.moveTo(0.02, 0.17); c.lineTo(0.5, 0.16); c.stroke(); });

  // The launcher: "Tumble", a sleepy onion-bulb whose stalk is a spring.
  bake(tx, 'bulb', 2, 1.7, TEX, (c) => {
    c.strokeStyle = '#e9d6c2'; c.lineWidth = 0.06; c.lineCap = 'round'; for (const x of [0.6, 0.85, 1.15, 1.4]) { c.beginPath(); c.moveTo(x, 1.45); c.quadraticCurveTo(x + (x - 1) * 0.3, 1.6, x + (x - 1) * 0.7, 1.66); c.stroke(); }
    const g = c.createRadialGradient(0.75, 0.6, 0.1, 1, 0.9, 0.95); g.addColorStop(0, '#fff3dd'); g.addColorStop(0.6, '#f3cfd6'); g.addColorStop(1, '#c78bb0'); c.fillStyle = g;
    c.beginPath(); c.moveTo(1, 0.05); c.bezierCurveTo(1.12, 0.4, 1.85, 0.5, 1.82, 1.05); c.bezierCurveTo(1.8, 1.45, 1.4, 1.56, 1, 1.56); c.bezierCurveTo(0.6, 1.56, 0.2, 1.45, 0.18, 1.05); c.bezierCurveTo(0.15, 0.5, 0.88, 0.4, 1, 0.05); c.fill();
    c.strokeStyle = '#b8739e66'; c.lineWidth = 0.035; for (const k of [-0.5, -0.22, 0.22, 0.5]) { c.beginPath(); c.moveTo(1, 0.2); c.quadraticCurveTo(1 + k * 1.4, 0.8, 1 + k * 0.9, 1.5); c.stroke(); }
    c.fillStyle = '#ff9db255'; for (const x of [0.55, 1.45]) { c.beginPath(); c.ellipse(x, 1.12, 0.13, 0.08, 0, 0, 7); c.fill(); }
    c.fillStyle = '#fff'; for (const x of [0.76, 1.24]) { c.beginPath(); c.ellipse(x, 0.95, 0.15, 0.17, 0, 0, 7); c.fill(); }
    c.strokeStyle = '#3a2440'; c.lineWidth = 0.04; c.beginPath(); c.arc(1, 1.12, 0.09, 0.3, 2.84); c.stroke();
  });
  bake(tx, 'cup', 1.3, 1.1, TEX, (c) => { c.fillStyle = '#2f7a50'; for (const [a, l] of [[-0.75, 0.62], [0.75, 0.62]]) { c.save(); c.translate(0.65, 0.95); c.rotate(a); c.beginPath(); c.moveTo(-0.13, 0); c.quadraticCurveTo(-0.24, -l * 0.6, 0, -l * 1.25); c.quadraticCurveTo(0.24, -l * 0.6, 0.13, 0); c.fill(); c.restore(); } c.fillStyle = '#4fa862'; c.beginPath(); c.moveTo(0.22, 0.55); c.quadraticCurveTo(0.65, 0.88, 1.08, 0.55); c.quadraticCurveTo(1.0, 1.06, 0.65, 1.07); c.quadraticCurveTo(0.3, 1.06, 0.22, 0.55); c.fill(); });

  // bits that fly
  bake(tx, 'p-wood', 0.3, 0.1, TEX, (c) => { c.fillStyle = '#e8b26d'; c.beginPath(); c.moveTo(0, 0.02); c.lineTo(0.3, 0); c.lineTo(0.25, 0.09); c.lineTo(0.03, 0.1); c.fill(); });
  bake(tx, 'p-glass', 0.24, 0.24, TEX, (c) => { c.fillStyle = '#d6fbfa'; c.beginPath(); c.moveTo(0.02, 0.22); c.lineTo(0.12, 0); c.lineTo(0.23, 0.18); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.03; c.stroke(); });
  bake(tx, 'p-stone', 0.22, 0.2, TEX, (c) => { c.fillStyle = '#8b93af'; c.beginPath(); c.moveTo(0.03, 0.06); c.lineTo(0.13, 0); c.lineTo(0.21, 0.09); c.lineTo(0.15, 0.2); c.lineTo(0.02, 0.17); c.fill(); });
  bake(tx, 'p-dust', 0.5, 0.5, 48, (c) => { const g = c.createRadialGradient(0.25, 0.25, 0, 0.25, 0.25, 0.25); g.addColorStop(0, '#fff3e0'); g.addColorStop(1, '#fff3e000'); c.fillStyle = g; c.fillRect(0, 0, 0.5, 0.5); });
  bake(tx, 'p-petal', 0.24, 0.16, TEX, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0.12, 0.08, 0.115, 0.07, 0, 0, 7); c.fill(); });
  bake(tx, 'p-gear', 0.36, 0.36, TEX, (c) => { c.translate(0.18, 0.18); c.fillStyle = '#b5532f'; for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillRect(-0.035, -0.175, 0.07, 0.1); } c.beginPath(); c.arc(0, 0, 0.125, 0, 7); c.fill(); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 0, 0.05, 0, 7); c.fill(); });
  bake(tx, 'ring', 1, 1, 96, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 0.07; c.beginPath(); c.arc(0.5, 0.5, 0.45, 0, 7); c.stroke(); });
  bake(tx, 'hand', 1.4, 1.6, TEX, (c) => {
    c.lineJoin = 'round'; c.fillStyle = '#fff6e6'; c.strokeStyle = '#3a2440'; c.lineWidth = 0.07;
    c.beginPath(); c.moveTo(0.28, 0.26); c.quadraticCurveTo(0.36, 0.04, 0.54, 0.22); c.lineTo(0.72, 0.72); c.quadraticCurveTo(0.86, 0.6, 0.93, 0.78); c.quadraticCurveTo(1.06, 0.7, 1.12, 0.88); c.quadraticCurveTo(1.28, 0.84, 1.3, 1.06); c.quadraticCurveTo(1.34, 1.5, 0.9, 1.54); c.quadraticCurveTo(0.6, 1.54, 0.44, 1.2); c.lineTo(0.2, 0.98); c.quadraticCurveTo(0.2, 0.78, 0.5, 0.88); c.closePath(); c.fill(); c.stroke();
  });

}

export interface Palette { sky: [number, string][]; sun: [number, number, string]; rib: string; far: string; near: string; soil: [string, string, string, string]; turf: string; blade: [string, string]; mote: number }
export const THEMES: Record<Theme, Palette> = {
  dawn: { sky: [[0, '#8d7fb0'], [0.45, '#c9a0b9'], [0.8, '#f5c3a8'], [1, '#fde0b4']], sun: [0.62, 13.6, '#fff3cf'], rib: '#a583ab66', far: '#b98fb0', near: '#a582ab', soil: ['#6a4358', '#3a2440', '#7d5468', '#54344c'], turf: '#4d9463', blade: ['#5fab6c', '#7cc47f'], mote: 0xfff3cf },
  noon: { sky: [[0, '#4f9fb8'], [0.5, '#93cfc9'], [0.85, '#d8ebc0'], [1, '#f4f1c4']], sun: [0.3, 9.5, '#fffbe0'], rib: '#4d93a255', far: '#a5d0bd', near: '#86bcae', soil: ['#6b4a45', '#3d2c3d', '#80604f', '#553b3d'], turf: '#4b9a57', blade: ['#5aae5f', '#86cf74'], mote: 0xffffff },
  dusk: { sky: [[0, '#2c2852'], [0.4, '#5a3b78'], [0.75, '#b4597f'], [1, '#f0986f']], sun: [0.8, 16.8, '#ffd29a'], rib: '#8e64a455', far: '#7e4d85', near: '#5f3f78', soil: ['#4a3052', '#231a38', '#5e4064', '#38264a'], turf: '#3b7d66', blade: ['#3f8a6c', '#62b286'], mote: 0xffe07a },
};
const hex6 = (c: string, a: string) => c + a;

/** The garden behind a level. Covers x -9..w+9 and y 19..-4 metres. */
export function bakeBackdrop(tx: Phaser.Textures.TextureManager, theme: Theme, worldW: number): [string, string] {
  const T = THEMES[theme], id = `${theme}-${worldW}`;
  // backdrop, covers x -9..w+9, y 19..-4 (metres)
  const W = worldW + 18, H = 23, ground = 19;
  bake(tx, 'backdrop-' + id, W, H, Math.min(48, 4000 / W), (c) => {
    const r = rng(2024);
    const g = c.createLinearGradient(0, 4, 0, ground); for (const [k, col] of T.sky) g.addColorStop(k, col);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (theme === 'dusk') for (let i = 0; i < 130; i++) { c.globalAlpha = 0.25 + r() * 0.6; c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(r() * W, 6 + r() * 6.5, 0.02 + r() * 0.035, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    const [sx, sy, sc] = T.sun, sun = c.createRadialGradient(W * sx, sy, 0.3, W * sx, sy, 7); sun.addColorStop(0, hex6(sc, 'ee')); sun.addColorStop(0.16, hex6(sc, '77')); sun.addColorStop(1, hex6(sc, '00')); c.fillStyle = sun; c.fillRect(0, 0, W, H);
    // old glasshouse ribs
    c.strokeStyle = T.rib;
    for (const [x, s] of [[W * 0.36, 7.5], [W * 0.78, 6]]) { c.lineWidth = 0.16; for (const k of [1, 0.55]) { c.beginPath(); c.moveTo(x - s * k, ground); c.lineTo(x - s * k, ground - s * 0.6); c.quadraticCurveTo(x - s * k, ground - s * 1.25, x, ground - s * 1.35); c.quadraticCurveTo(x + s * k, ground - s * 1.25, x + s * k, ground - s * 0.6); c.lineTo(x + s * k, ground); c.stroke(); } c.lineWidth = 0.1; for (const y of [0.35, 0.7, 1]) { const hw = y > 0.9 ? s * 0.88 : s; c.beginPath(); c.moveTo(x - hw, ground - s * y); c.lineTo(x + hw, ground - s * y); c.stroke(); } c.beginPath(); c.moveTo(x, ground - s * 1.35); c.lineTo(x, ground); c.stroke(); }
    const frond = (x: number, y: number, len: number, a: number, col: string) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 0.08; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0, -len * 0.6, len * 0.3, -len); c.stroke(); for (let t = 0.15; t < 1; t += 0.09) { const px = 0.3 * len * t * t, py = -len * (1.2 * t - 0.2 * t * t), l = len * 0.32 * (1.1 - t); for (const s of [-1, 1]) { c.save(); c.translate(px, py); c.rotate(s * 1.15 + t * 0.5); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.16, -l * 0.5, 0, -l); c.quadraticCurveTo(-l * 0.16, -l * 0.5, 0, 0); c.fill(); c.restore(); } } c.restore(); };
    for (const [col, n, lo, hi] of [[T.far, 24, 2.5, 4.5], [T.near, 26, 1.4, 3.2]] as const) for (let i = 0; i < n; i++) frond((i + r()) * W / n, ground + 0.2, lo + r() * (hi - lo), (r() - 0.5) * 0.9, col);
    // hills of soil
    const soil = c.createLinearGradient(0, ground, 0, H); soil.addColorStop(0, T.soil[0]); soil.addColorStop(1, T.soil[1]); c.fillStyle = soil; c.fillRect(0, ground, W, H - ground);
    for (let i = 0; i < 150; i++) { c.fillStyle = r() > 0.5 ? T.soil[2] : T.soil[3]; c.beginPath(); c.ellipse(r() * W, ground + 0.4 + r() * 3.4, 0.05 + r() * 0.17, 0.04 + r() * 0.09, 0, 0, 7); c.fill(); }
    c.fillStyle = T.turf; c.beginPath(); c.moveTo(0, ground); c.lineTo(W, ground); for (let x = W; x >= 0; x -= 0.5) c.quadraticCurveTo(x - 0.12, ground + 0.42 + r() * 0.18, x - 0.5, ground + 0.2); c.fill();
    c.fillStyle = T.blade[1]; c.fillRect(0, ground, W, 0.09);
  });
  bake(tx, 'grass-' + id, W, 0.7, Math.min(64, 4000 / W), (c) => { const r = rng(9); for (let x = 0; x < W; x += 0.11) { const h = 0.12 + r() * 0.26, l = (r() - 0.5) * 0.25; c.fillStyle = T.blade[r() > 0.5 ? 0 : 1]; c.beginPath(); c.moveTo(x - 0.045, 0.7); c.quadraticCurveTo(x, 0.7 - h * 0.6, x + l, 0.7 - h); c.quadraticCurveTo(x + 0.05, 0.7 - h * 0.5, x + 0.05, 0.7); c.fill(); } });
  return ['backdrop-' + id, 'grass-' + id];
}

/** Raised earth, drawn a little deeper than it is so it joins the ground. */
export function terrainTexture(tx: Phaser.Textures.TextureManager, theme: Theme, w: number, h: number): string {
  const T = THEMES[theme];
  return bake(tx, `earth-${theme}-${w}-${h}`, w, h, TEX / 1.4, (c) => {
    const r = rng(Math.round(w * 300 + h * 77));
    c.fillStyle = T.soil[0]; rr(c, 0, 0, w, h + 0.3, 0.2); c.fill(); c.save(); c.clip();
    for (let i = 0; i < w * h * 4; i++) { c.fillStyle = r() > 0.5 ? T.soil[2] : T.soil[3]; c.beginPath(); c.ellipse(r() * w, 0.4 + r() * h, 0.05 + r() * 0.14, 0.04 + r() * 0.08, 0, 0, 7); c.fill(); }
    c.fillStyle = T.turf; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); for (let x = w; x > 0; x -= 0.4) c.quadraticCurveTo(x - 0.1, 0.36 + r() * 0.14, x - 0.4, 0.17); c.lineTo(0, 0); c.fill(); c.fillStyle = T.blade[1]; c.fillRect(0, 0, w, 0.08); c.restore();
  });
}
