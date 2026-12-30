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
    const r = rng(Math.round(w * 971 + h * 7919) + mat.length), flat = w >= h, L = flat ? w : h, T = flat ? h : w;
    c.save();
    if (mat === 'bamboo') { // one or two canes, lashed together
      if (!flat) { c.translate(w, 0); c.rotate(Math.PI / 2); }
      const n = T > 0.3 ? 2 : 1, d = T / n;
      for (let k = 0; k < n; k++) {
        const y = k * d, g = c.createLinearGradient(0, y, 0, y + d); g.addColorStop(0, '#dfe48a'); g.addColorStop(0.35, '#b9cf62'); g.addColorStop(1, '#6f9440'); c.fillStyle = g; rr(c, 0, y, L, d, d * 0.32); c.fill();
        c.strokeStyle = '#45642c'; c.lineWidth = 0.045; rr(c, 0.02, y + 0.02, L - 0.04, d - 0.04, d * 0.3); c.stroke();
        for (let x = 0.42 + k * 0.24; x < L - 0.15; x += 0.62) { c.fillStyle = '#56773a'; c.fillRect(x, y + 0.03, 0.05, d - 0.06); c.fillStyle = '#eef0a8'; c.fillRect(x + 0.05, y + 0.04, 0.035, d - 0.08); }
        c.fillStyle = '#f7f7c8aa'; c.fillRect(0.12, y + d * 0.2, L - 0.24, 0.025);
      }
      if (L > 1.5) for (const x of [0.2, L - 0.34]) { c.fillStyle = '#a9743f'; rr(c, x, 0, 0.14, T, 0.03); c.fill(); c.strokeStyle = '#6d4526'; c.lineWidth = 0.02; for (const q of [0.045, 0.095]) { c.beginPath(); c.moveTo(x + q, 0); c.lineTo(x + q, T); c.stroke(); } }
    } else if (mat === 'clay') { // a flower pot
      const rim = Math.min(0.22, h * 0.28), g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#f0a06a'); g.addColorStop(0.45, '#d9744a'); g.addColorStop(1, '#a24a34');
      c.fillStyle = g; c.strokeStyle = '#6e2f28'; c.lineWidth = 0.055; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(0.05, rim); c.lineTo(w - 0.05, rim); c.lineTo(w * 0.88, h - 0.03); c.lineTo(w * 0.12, h - 0.03); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#6e2f2844'; c.fillRect(0.07, rim, w - 0.14, 0.08);
      c.fillStyle = g; rr(c, 0.03, 0.03, w - 0.06, rim, 0.05); c.fill(); c.stroke();
      c.fillStyle = '#ffd9b577'; c.fillRect(w * 0.2, rim + 0.12, 0.05, h * 0.42); c.fillRect(0.1, 0.07, w * 0.4, 0.03);
      c.strokeStyle = '#f6c08f'; c.lineWidth = 0.035; c.beginPath(); for (let x = w * 0.2; x <= w * 0.8; x += 0.02) c.lineTo(x, h * 0.62 + Math.sin(x * 26) * 0.035); c.stroke();
    } else { // riveted scrap: rust, old paint, a cog
      rr(c, 0, 0, w, h, 0.05); c.clip();
      const g = c.createLinearGradient(0, 0, w * 0.5, h); g.addColorStop(0, '#b56a48'); g.addColorStop(0.55, '#8d4a3a'); g.addColorStop(1, '#5f3236'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let i = 0; i < w * h * 14 + 5; i++) { c.fillStyle = r() > 0.55 ? '#d98a5444' : '#3d202a44'; c.beginPath(); c.ellipse(r() * w, r() * h, 0.04 + r() * 0.16, 0.03 + r() * 0.09, r() * 3, 0, 7); c.fill(); }
      c.fillStyle = '#4f8f8a'; for (let i = 0; i < 2 + L; i++) { const x = r() * w, y = r() * h; c.beginPath(); for (let k = 0; k < 7; k++) c.lineTo(x + Math.cos(k * 0.9) * (0.08 + r() * 0.16), y + Math.sin(k * 0.9) * (0.06 + r() * 0.12)); c.fill(); }
      const seams = Math.round(L / 0.8); for (let i = 1; i < seams; i++) { const p = (i / seams) * L; for (const [o, col] of [[0, '#3a1c24cc'], [0.03, '#e6a27a77']] as const) { c.fillStyle = col; if (flat) c.fillRect(p + o, 0, 0.03, h); else c.fillRect(0, p + o, w, 0.03); } }
      if (T > 0.65) { c.save(); c.translate(w / 2, h / 2); c.fillStyle = '#3d2029'; for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillRect(-0.045, -0.25, 0.09, 0.12); } c.beginPath(); c.arc(0, 0, 0.18, 0, 7); c.fill(); c.fillStyle = '#c98a62'; c.beginPath(); c.arc(0, 0, 0.07, 0, 7); c.fill(); c.restore(); }
      c.strokeStyle = '#eab08a99'; c.lineWidth = 0.05; c.beginPath(); c.moveTo(0.06, h - 0.08); c.lineTo(0.06, 0.06); c.lineTo(w - 0.08, 0.06); c.stroke();
      c.strokeStyle = '#3a1c24'; c.lineWidth = 0.08; rr(c, 0, 0, w, h, 0.05); c.stroke();
      c.fillStyle = '#f0c49e'; for (const x of [0.11, w - 0.11]) for (const y of [0.11, h - 0.11]) { c.beginPath(); c.arc(x, y, 0.032, 0, 7); c.fill(); }
    }
    c.restore();
    if (cracked) {
      c.lineJoin = 'round'; c.strokeStyle = mat === 'bamboo' ? '#33491f' : '#3a161c'; c.lineWidth = 0.04;
      for (let k = 0; k < Math.max(2, L * 1.2); k++) { let x = w * (0.2 + r() * 0.6), y = h * (0.2 + r() * 0.6); c.beginPath(); c.moveTo(x, y); for (let i = 0; i < 4; i++) { x = Math.min(w - 0.05, Math.max(0.05, x + (r() - 0.5) * 0.4)); y = Math.min(h - 0.05, Math.max(0.05, y + (r() - 0.5) * 0.4)); c.lineTo(x, y); } c.stroke(); }
    }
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
    const body = () => { c.beginPath(); c.moveTo(-0.3, -0.5); c.quadraticCurveTo(0, -0.58, 0.3, -0.5); c.quadraticCurveTo(0.47, -0.42, 0.45, -0.1); c.lineTo(0.5, 0.26); c.quadraticCurveTo(0.5, 0.43, 0.36, 0.43); c.lineTo(-0.36, 0.43); c.quadraticCurveTo(-0.5, 0.43, -0.5, 0.26); c.lineTo(-0.45, -0.1); c.quadraticCurveTo(-0.47, -0.42, -0.3, -0.5); };
    c.fillStyle = g; body(); c.fill();
    c.save(); c.clip();
    const r = rng(77);
    for (let i = 0; i < 16; i++) { c.fillStyle = r() > 0.5 ? '#8f3e2c88' : look === 1 ? '#d9683a77' : '#5fb3a366'; c.beginPath(); c.ellipse((r() - 0.5) * 0.95, (r() - 0.5) * 0.9, 0.03 + r() * 0.08, 0.02 + r() * 0.05, r() * 3, 0, 7); c.fill(); }
    c.fillStyle = K.dark; c.fillRect(-0.5, 0.2, 1, 0.06);
    const under = c.createLinearGradient(0, 0.05, 0, 0.45); under.addColorStop(0, '#2a122000'); under.addColorStop(1, '#2a122088'); c.fillStyle = under; c.fillRect(-0.6, 0, 1.2, 0.5);
    c.fillStyle = '#ffffff55'; c.beginPath(); c.ellipse(-0.27, -0.36, 0.13, 0.05, -0.5, 0, 7); c.fill(); c.fillStyle = '#ffffff30'; rr(c, -0.42, -0.2, 0.06, 0.34, 0.03); c.fill();
    c.strokeStyle = '#4a2028'; c.lineWidth = 0.075; body(); c.stroke(); c.restore();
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
    c.save(); c.clip(); const sh = c.createLinearGradient(0, 0.9, 0, 1.6); sh.addColorStop(0, '#7d3f7d00'); sh.addColorStop(1, '#7d3f7d99'); c.fillStyle = sh; c.fillRect(0, 0.8, 2, 0.9); c.fillStyle = '#ffffff99'; c.beginPath(); c.ellipse(0.56, 0.74, 0.09, 0.2, 0.7, 0, 7); c.fill(); c.restore();
    c.strokeStyle = '#b8739e66'; c.lineWidth = 0.035; for (const k of [-0.5, -0.22, 0.22, 0.5]) { c.beginPath(); c.moveTo(1, 0.2); c.quadraticCurveTo(1 + k * 1.4, 0.8, 1 + k * 0.9, 1.5); c.stroke(); }
    c.fillStyle = '#ff9db255'; for (const x of [0.55, 1.45]) { c.beginPath(); c.ellipse(x, 1.12, 0.13, 0.08, 0, 0, 7); c.fill(); }
    c.fillStyle = '#fff'; for (const x of [0.76, 1.24]) { c.beginPath(); c.ellipse(x, 0.95, 0.15, 0.17, 0, 0, 7); c.fill(); }
    c.strokeStyle = '#3a2440'; c.lineWidth = 0.04; c.beginPath(); c.arc(1, 1.12, 0.09, 0.3, 2.84); c.stroke();
    for (const [q, l, col] of [[-1.25, 0.62, '#2f7a50'], [1.25, 0.62, '#2f7a50'], [-0.75, 0.5, '#4fa862'], [0.75, 0.5, '#4fa862']] as const) { c.save(); c.translate(1, 0.34); c.rotate(q); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0.08); c.quadraticCurveTo(-0.16, -l * 0.5, 0, -l); c.quadraticCurveTo(0.16, -l * 0.5, 0, 0.08); c.fill(); c.strokeStyle = '#a8e6a188'; c.lineWidth = 0.02; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -l * 0.8); c.stroke(); c.restore(); }
  });
  bake(tx, 'cup', 1.3, 1.1, TEX, (c) => { c.fillStyle = '#2f7a50'; for (const [a, l] of [[-0.75, 0.62], [0.75, 0.62]]) { c.save(); c.translate(0.65, 0.95); c.rotate(a); c.beginPath(); c.moveTo(-0.13, 0); c.quadraticCurveTo(-0.24, -l * 0.6, 0, -l * 1.25); c.quadraticCurveTo(0.24, -l * 0.6, 0.13, 0); c.fill(); c.restore(); } c.fillStyle = '#4fa862'; c.beginPath(); c.moveTo(0.22, 0.55); c.quadraticCurveTo(0.65, 0.88, 1.08, 0.55); c.quadraticCurveTo(1.0, 1.06, 0.65, 1.07); c.quadraticCurveTo(0.3, 1.06, 0.22, 0.55); c.fill(); });

  // bits that fly
  bake(tx, 'p-bamboo', 0.32, 0.1, TEX, (c) => { c.fillStyle = '#b9cf62'; rr(c, 0, 0, 0.32, 0.1, 0.03); c.fill(); c.fillStyle = '#56773a'; c.fillRect(0.15, 0, 0.03, 0.1); });
  bake(tx, 'p-clay', 0.24, 0.24, TEX, (c) => { c.fillStyle = '#d9744a'; c.beginPath(); c.moveTo(0.02, 0.2); c.lineTo(0.1, 0.02); c.lineTo(0.23, 0.1); c.lineTo(0.17, 0.23); c.fill(); c.strokeStyle = '#f0a06a'; c.lineWidth = 0.03; c.stroke(); });
  bake(tx, 'p-scrap', 0.24, 0.2, TEX, (c) => { c.fillStyle = '#8d4a3a'; c.beginPath(); c.moveTo(0.02, 0.05); c.lineTo(0.2, 0); c.lineTo(0.23, 0.13); c.lineTo(0.06, 0.2); c.fill(); c.fillStyle = '#e6a27a'; c.beginPath(); c.arc(0.12, 0.09, 0.03, 0, 7); c.fill(); });
  bake(tx, 'p-drop', 0.16, 0.16, TEX, (c) => { c.fillStyle = '#c9f3f5'; c.beginPath(); c.arc(0.08, 0.08, 0.07, 0, 7); c.fill(); });
  bake(tx, 'p-dust', 0.5, 0.5, 48, (c) => { const g = c.createRadialGradient(0.25, 0.25, 0, 0.25, 0.25, 0.25); g.addColorStop(0, '#fff3e0'); g.addColorStop(1, '#fff3e000'); c.fillStyle = g; c.fillRect(0, 0, 0.5, 0.5); });
  bake(tx, 'p-petal', 0.24, 0.16, TEX, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0.12, 0.08, 0.115, 0.07, 0, 0, 7); c.fill(); });
  bake(tx, 'p-gear', 0.36, 0.36, TEX, (c) => { c.translate(0.18, 0.18); c.fillStyle = '#b5532f'; for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillRect(-0.035, -0.175, 0.07, 0.1); } c.beginPath(); c.arc(0, 0, 0.125, 0, 7); c.fill(); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 0, 0.05, 0, 7); c.fill(); });
  bake(tx, 'ring', 1, 1, 96, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 0.07; c.beginPath(); c.arc(0.5, 0.5, 0.45, 0, 7); c.stroke(); });
  bake(tx, 'glow', 2, 2, 48, (c) => { const g = c.createRadialGradient(1, 1, 0, 1, 1, 1); g.addColorStop(0, '#ffe9b0'); g.addColorStop(0.3, '#ffd27a88'); g.addColorStop(1, '#ffb45000'); c.fillStyle = g; c.fillRect(0, 0, 2, 2); });
  bake(tx, 'floor-shade', 2, 0.5, 48, (c) => { c.scale(1, 0.25); const g = c.createRadialGradient(1, 1, 0, 1, 1, 1); g.addColorStop(0, '#140a1ccc'); g.addColorStop(0.5, '#140a1c77'); g.addColorStop(1, '#140a1c00'); c.fillStyle = g; c.fillRect(0, 0, 2, 2); });
  bake(tx, 'firefly', 0.5, 0.6, TEX, (c) => { // dark body, lit tail: reads on a pale sky and at night
    c.fillStyle = '#fff6e6'; c.beginPath(); c.ellipse(0.25, 0.32, 0.17, 0.25, 0, 0, 7); c.fill();
    c.fillStyle = '#2a1b35'; c.beginPath(); c.ellipse(0.25, 0.32, 0.135, 0.215, 0, 0, 7); c.fill();
    const g = c.createRadialGradient(0.25, 0.42, 0, 0.25, 0.42, 0.14); g.addColorStop(0, '#fffbd0'); g.addColorStop(1, '#ffc933'); c.fillStyle = g; c.beginPath(); c.ellipse(0.25, 0.4, 0.105, 0.115, 0, 0, 7); c.fill();
    c.fillStyle = '#fff'; for (const x of [0.2, 0.3]) { c.beginPath(); c.arc(x, 0.2, 0.034, 0, 7); c.fill(); }
    c.strokeStyle = '#2a1b35'; c.lineWidth = 0.025; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0.25 + s * 0.04, 0.12); c.quadraticCurveTo(0.25 + s * 0.07, 0.04, 0.25 + s * 0.14, 0.04); c.stroke(); }
  });
  bake(tx, 'wing', 0.26, 0.4, TEX, (c) => { c.fillStyle = '#ffffffdd'; c.strokeStyle = '#2a1b35aa'; c.lineWidth = 0.02; c.beginPath(); c.moveTo(0.13, 0.39); c.bezierCurveTo(-0.08, 0.2, 0.02, 0.02, 0.13, 0.02); c.bezierCurveTo(0.24, 0.02, 0.34, 0.2, 0.13, 0.39); c.fill(); c.stroke(); });
  bake(tx, 'hand', 1.4, 1.6, TEX, (c) => {
    c.lineJoin = 'round'; c.fillStyle = '#fff6e6'; c.strokeStyle = '#3a2440'; c.lineWidth = 0.07;
    c.beginPath(); c.moveTo(0.28, 0.26); c.quadraticCurveTo(0.36, 0.04, 0.54, 0.22); c.lineTo(0.72, 0.72); c.quadraticCurveTo(0.86, 0.6, 0.93, 0.78); c.quadraticCurveTo(1.06, 0.7, 1.12, 0.88); c.quadraticCurveTo(1.28, 0.84, 1.3, 1.06); c.quadraticCurveTo(1.34, 1.5, 0.9, 1.54); c.quadraticCurveTo(0.6, 1.54, 0.44, 1.2); c.lineTo(0.2, 0.98); c.quadraticCurveTo(0.2, 0.78, 0.5, 0.88); c.closePath(); c.fill(); c.stroke();
  });

}

export interface Palette { sky: [number, string][]; sun: [number, number, string]; rib: string; far: string; near: string; soil: [string, string, string, string]; turf: string; blade: [string, string]; mote: number; hills: [string, string, string]; mist: string; cloud: string; ray: string; rayA: number; fore: string; bloom: [string, string, string]; dry: [string, string, string]; water: [string, string] }
export const THEMES: Record<Theme, Palette> = {
  dawn: { sky: [[0, '#8d7fb0'], [0.45, '#c9a0b9'], [0.8, '#f5c3a8'], [1, '#fde0b4']], sun: [0.62, 13.6, '#fff3cf'], rib: '#a583ab66', far: '#b98fb0', near: '#a582ab', soil: ['#6a4358', '#3a2440', '#7d5468', '#54344c'], turf: '#4d9463', blade: ['#5fab6c', '#7cc47f'], mote: 0xfff3cf, hills: ['#c7a3be', '#b590b4', '#a27fa6'], mist: '#ffe1c4', cloud: '#ffe6d6', ray: '#ffe2b0', rayA: 0.13, fore: '#4a2f55', bloom: ['#ff9db2', '#fff1dc', '#ffcf5c'], dry: ['#8a6f62', '#a3866c', '#bd9f7c'], water: ['#9fc3d6', '#4c6f94'] },
  noon: { sky: [[0, '#4f9fb8'], [0.5, '#93cfc9'], [0.85, '#d8ebc0'], [1, '#f4f1c4']], sun: [0.3, 9.5, '#fffbe0'], rib: '#4d93a255', far: '#a5d0bd', near: '#86bcae', soil: ['#6b4a45', '#3d2c3d', '#80604f', '#553b3d'], turf: '#4b9a57', blade: ['#5aae5f', '#86cf74'], mote: 0xffffff, hills: ['#8cc6c4', '#79b8ac', '#68a894'], mist: '#f3f6d2', cloud: '#ffffff', ray: '#fffbe0', rayA: 0.17, fore: '#1f5a50', bloom: ['#ffffff', '#ffcf5c', '#ff8f9f'], dry: ['#96814f', '#ae985c', '#c9b473'], water: ['#8fe0dc', '#2f8c9c'] },
  dusk: { sky: [[0, '#2c2852'], [0.4, '#5a3b78'], [0.75, '#b4597f'], [1, '#f0986f']], sun: [0.8, 16.8, '#ffd29a'], rib: '#8e64a455', far: '#7e4d85', near: '#5f3f78', soil: ['#4a3052', '#231a38', '#5e4064', '#38264a'], turf: '#3b7d66', blade: ['#3f8a6c', '#62b286'], mote: 0xffe07a, hills: ['#7a4685', '#623a78', '#4d3069'], mist: '#ef9a86', cloud: '#e58aa0', ray: '#ffb98a', rayA: 0.09, fore: '#1b1434', bloom: ['#b79bff', '#ffb3c7', '#8fe0ff'], dry: ['#6a4f62', '#806374', '#9a7c86'], water: ['#b084c4', '#46396f'] },
};
const hex6 = (c: string, a: string) => c + a;

function frond(c: Ctx, x: number, y: number, len: number, a: number, col: string): void {
  c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 0.08; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0, -len * 0.6, len * 0.3, -len); c.stroke();
  for (let t = 0.15; t < 1; t += 0.09) { const px = 0.3 * len * t * t, py = -len * (1.2 * t - 0.2 * t * t), l = len * 0.32 * (1.1 - t); for (const s of [-1, 1]) { c.save(); c.translate(px, py); c.rotate(s * 1.15 + t * 0.5); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.16, -l * 0.5, 0, -l); c.quadraticCurveTo(-l * 0.16, -l * 0.5, 0, 0); c.fill(); c.restore(); } }
  c.restore();
}
/** The garden behind a level. Covers x -9..w+9 and y 19..-4 metres. */
export function bakeBackdrop(tx: Phaser.Textures.TextureManager, theme: Theme, worldW: number): [string, string] {
  const T = THEMES[theme], id = `${theme}-${worldW}`;
  // backdrop, covers x -9..w+9, y 19..-4 (metres)
  const W = worldW + 18, H = 23, ground = 19;
  bake(tx, 'backdrop-' + id, W, H, Math.min(60, 4000 / W), (c) => {
    const r = rng(2024);
    const g = c.createLinearGradient(0, 4, 0, ground); for (const [k, col] of T.sky) g.addColorStop(k, col);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (theme === 'dusk') for (let i = 0; i < 130; i++) { c.globalAlpha = 0.25 + r() * 0.6; c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(r() * W, 6 + r() * 6.5, 0.02 + r() * 0.035, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    const [sx, sy, sc] = T.sun, sun = c.createRadialGradient(W * sx, sy, 0.3, W * sx, sy, 7); sun.addColorStop(0, hex6(sc, 'ee')); sun.addColorStop(0.16, hex6(sc, '77')); sun.addColorStop(1, hex6(sc, '00')); c.fillStyle = sun; c.fillRect(0, 0, W, H);
    // drifting cloud banks
    for (let i = 0; i < 9; i++) { const x = r() * W, y = 6.5 + r() * 5, s = 1.3 + r() * 1.8; c.save(); c.translate(x, y); c.scale(1, 0.32); for (let k = 0; k < 5; k++) { const px = (k - 2) * s * 0.75, q = s * (1.15 - Math.abs(k - 2) * 0.25), g2 = c.createRadialGradient(px, 0, 0, px, 0, q); g2.addColorStop(0, hex6(T.cloud, theme === 'dusk' ? '2e' : '55')); g2.addColorStop(1, hex6(T.cloud, '00')); c.fillStyle = g2; c.beginPath(); c.arc(px, 0, q, 0, 7); c.fill(); } c.restore(); }
    // hills and far trees, each a little nearer and stronger than the last
    T.hills.forEach((col, k) => {
      const y0 = ground - 4.6 + k * 1.35; const hg = c.createLinearGradient(0, y0 - 1.5, 0, ground); hg.addColorStop(0, col); hg.addColorStop(1, T.mist); c.fillStyle = hg;
      c.beginPath(); c.moveTo(0, ground); for (let x = 0; x <= W; x += 0.25) c.lineTo(x, y0 + Math.sin(x * 0.23 + k * 2.1) * 0.8 + Math.sin(x * 0.61 + k) * 0.25); c.lineTo(W, ground); c.fill();
      c.fillStyle = hg; for (let i = 0; i < 26; i++) { const x = r() * W, y = y0 + Math.sin(x * 0.23 + k * 2.1) * 0.8 + 0.1, s = 0.35 + r() * 0.55; for (const [ox, oy, q] of [[0, 0, 1], [-0.7, 0.35, 0.7], [0.7, 0.35, 0.75]]) { c.beginPath(); c.arc(x + ox * s, y + oy * s, s * q, 0, 7); c.fill(); } }
    });
    // the old glasshouse: tinted panes, ribs, a few glints
    for (const [x, s] of [[W * 0.36, 7.5], [W * 0.78, 6]]) {
      const dome = (k: number) => { c.beginPath(); c.moveTo(x - s * k, ground); c.lineTo(x - s * k, ground - s * 0.6); c.quadraticCurveTo(x - s * k, ground - s * 1.25, x, ground - s * 1.35); c.quadraticCurveTo(x + s * k, ground - s * 1.25, x + s * k, ground - s * 0.6); c.lineTo(x + s * k, ground); };
      const pane = c.createLinearGradient(x - s, ground - s * 1.3, x + s, ground); pane.addColorStop(0, '#ffffff40'); pane.addColorStop(0.5, '#ffffff10'); pane.addColorStop(1, '#ffffff2a'); c.fillStyle = pane; dome(1); c.fill();
      c.save(); dome(1); c.clip(); c.fillStyle = '#ffffff1c'; for (const k of [-0.7, -0.15, 0.45]) { c.beginPath(); c.moveTo(x + s * k, ground - s * 1.4); c.lineTo(x + s * (k + 0.16), ground - s * 1.4); c.lineTo(x + s * (k - 0.34), ground); c.lineTo(x + s * (k - 0.5), ground); c.fill(); } c.restore();
      c.strokeStyle = T.rib; c.lineWidth = 0.15; dome(1); c.stroke(); c.lineWidth = 0.09; dome(0.55); c.stroke(); c.lineWidth = 0.08;
      for (const y of [0.35, 0.7, 1]) { const hw = y > 0.9 ? s * 0.88 : s; c.beginPath(); c.moveTo(x - hw, ground - s * y); c.lineTo(x + hw, ground - s * y); c.stroke(); } c.beginPath(); c.moveTo(x, ground - s * 1.35); c.lineTo(x, ground); c.stroke();
      c.fillStyle = T.rib; c.beginPath(); c.arc(x, ground - s * 1.35 - 0.2, 0.22, 0, 7); c.fill();
    }
    const mist = (y: number, a: string) => { const m = c.createLinearGradient(0, ground - y, 0, ground); m.addColorStop(0, hex6(T.mist, '00')); m.addColorStop(1, hex6(T.mist, a)); c.fillStyle = m; c.fillRect(0, ground - y, W, y); };
    mist(5, '99');
    for (let i = 0; i < 26; i++) { c.globalAlpha = 0.6; frond(c, (i + r()) * W / 26, ground + 0.2, 2 + r() * 2.2, (r() - 0.5) * 0.9, T.far); } c.globalAlpha = 1;
    mist(3.2, 'aa');
    for (let i = 0; i < 12; i++) { c.globalAlpha = 0.62; frond(c, (i + r()) * W / 12, ground + 0.1, 1.5 + r() * 1.7, (r() - 0.5) * 0.7, T.near); } c.globalAlpha = 1;
    // shafts of light, painted once: as moving layers they cost a third of the frame rate
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = T.rayA;
    for (const o of [W * 0.1, W * 0.55]) for (const [x, w, s] of [[3, 0.9, 0.5], [5, 1.7, 0.35], [8, 0.7, 0.5], [9.6, 2.1, 0.3], [13, 1, 0.42]]) { const l = c.createLinearGradient(0, 4, 0, ground); l.addColorStop(0, hex6(T.ray, '00')); l.addColorStop(0.2, hex6(T.ray, Math.round(s * 255).toString(16))); l.addColorStop(1, hex6(T.ray, '00')); c.fillStyle = l; c.beginPath(); c.moveTo(o + x, 4); c.lineTo(o + x + w * 0.5, 4); c.lineTo(o + x + w * 1.4 - 2.2, ground); c.lineTo(o + x - w * 0.4 - 2.2, ground); c.fill(); }
    c.restore();
    // cut through the soil: layers, stones, roots and the odd lost cog
    const soil = c.createLinearGradient(0, ground, 0, ground + 2.2); soil.addColorStop(0, T.soil[0]); soil.addColorStop(1, T.soil[1]); c.fillStyle = soil; c.fillRect(0, ground, W, H - ground);
    for (const y of [0.75, 1.15]) { c.fillStyle = hex6(T.soil[3], '99'); c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 0.4) c.lineTo(x, ground + y + Math.sin(x * 0.9 + y * 9) * 0.07); c.lineTo(W, H); c.fill(); }
    for (let i = 0; i < 130; i++) { const x = r() * W, y = ground + 0.45 + r() * 1.6, s = 0.05 + r() * 0.13; c.fillStyle = T.soil[3]; c.beginPath(); c.ellipse(x, y + 0.03, s * 1.25, s * 0.75, 0, 0, 7); c.fill(); c.fillStyle = T.soil[2]; c.beginPath(); c.ellipse(x, y, s * 1.2, s * 0.68, 0, 0, 7); c.fill(); c.fillStyle = '#ffffff22'; c.beginPath(); c.ellipse(x - s * 0.3, y - s * 0.25, s * 0.5, s * 0.2, 0, 0, 7); c.fill(); }
    for (let i = 0; i < 7; i++) { c.save(); c.translate(W * (i + 0.2 + r() * 0.6) / 7, ground + 0.85 + r() * 0.3); c.rotate(r() * 3); c.globalAlpha = 0.55; c.fillStyle = '#b5633f'; for (let k = 0; k < 8; k++) { c.rotate(Math.PI / 4); c.fillRect(-0.05, -0.27, 0.1, 0.14); } c.beginPath(); c.arc(0, 0, 0.19, 0, 7); c.fill(); c.fillStyle = T.soil[1]; c.beginPath(); c.arc(0, 0, 0.08, 0, 7); c.fill(); c.restore(); }
    c.strokeStyle = hex6(T.soil[2], 'cc'); c.lineCap = 'round'; for (let i = 0; i < 40; i++) { let x = r() * W, y = ground + 0.25; c.lineWidth = 0.03 + r() * 0.03; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 3; k++) { x += (r() - 0.5) * 0.3; y += 0.12 + r() * 0.16; c.lineTo(x, y); } c.stroke(); }
    const fringe = (d: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, ground); c.lineTo(W, ground); for (let x = W; x >= 0; x -= 0.42) c.quadraticCurveTo(x - 0.12, ground + d + r() * 0.2, x - 0.42, ground + d * 0.5); c.fill(); };
    fringe(0.5, hex6(T.soil[1], '88')); fringe(0.38, T.dry[0]); fringe(0.2, T.dry[1]); c.fillStyle = T.dry[2]; c.fillRect(0, ground, W, 0.07);
  });
  // one near fern, reused and swayed by the scene
  bake(tx, 'fern-' + theme, 3, 3.6, 64, (c) => { frond(c, 1.2, 3.55, 3.2, 0, T.near); });
  bake(tx, 'fore-' + theme, 2.4, 2.4, 48, (c) => { for (const [q, l] of [[-0.9, 1.5], [0.85, 1.4], [-0.42, 2.0], [0.4, 1.9], [0, 2.2]]) { c.save(); c.translate(1.2, 2.4); c.rotate(q); c.fillStyle = T.fore; c.beginPath(); c.moveTo(-0.08, 0); c.quadraticCurveTo(-0.42, -l * 0.55, 0, -l); c.quadraticCurveTo(0.42, -l * 0.55, 0.08, 0); c.fill(); c.strokeStyle = '#ffffff18'; c.lineWidth = 0.035; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -l * 0.9); c.stroke(); c.restore(); } });
  // the garden starts out parched
  bake(tx, 'grass-' + id, W, 0.9, Math.min(64, 4000 / W), (c) => { const r = rng(9); for (const [hi, col] of [[0.3, T.dry[0]], [0.24, T.dry[1]], [0.16, T.dry[2]]] as const) for (let x = 0; x < W; x += 0.15) { const h = hi * (0.35 + r() * 0.65), l = (r() - 0.5) * 0.4, q = x + r() * 0.12; c.fillStyle = col; c.beginPath(); c.moveTo(q - 0.035, 0.9); c.quadraticCurveTo(q, 0.9 - h * 0.6, q + l, 0.9 - h); c.quadraticCurveTo(q + 0.04, 0.9 - h * 0.5, q + 0.04, 0.9); c.fill(); } });
  // and comes back half a metre at a time. Ground level is 0.5 up from the bottom of the picture.
  for (const k of [0, 1, 2]) bake(tx, `bed-${theme}-${k}`, 1, 1.7, TEX, (c) => {
    const r = rng(31 + k * 7), g = 1.2;
    for (const [d, col] of [[0.4, T.turf], [0.24, T.blade[0]]] as const) { c.fillStyle = col; c.beginPath(); c.moveTo(0.12, g); c.quadraticCurveTo(0.2, g + d, 0.38, g + d * 0.6); c.quadraticCurveTo(0.5, g + d * 1.25, 0.64, g + d * 0.6); c.quadraticCurveTo(0.8, g + d, 0.88, g); c.fill(); }
    for (const [hi, col] of [[0.5, T.turf], [0.42, T.blade[0]], [0.3, T.blade[1]]] as const) for (let x = 0.12; x < 0.86; x += 0.06) { const h = hi * (0.5 + r() * 0.5), l = (r() - 0.5) * 0.24; c.fillStyle = col; c.beginPath(); c.moveTo(x - 0.045, g + 0.05); c.quadraticCurveTo(x, g - h * 0.6, x + l, g - h); c.quadraticCurveTo(x + 0.05, g - h * 0.5, x + 0.05, g + 0.05); c.fill(); }
    for (let i = 0; i < 3; i++) {
      const x = 0.24 + i * 0.25 + (r() - 0.5) * 0.12, y = g - 0.3 - r() * 0.42, s = 0.062 + r() * 0.035, col = T.bloom[(i + k) % 3];
      c.strokeStyle = T.turf; c.lineWidth = 0.035; c.beginPath(); c.moveTo(x, g); c.lineTo(x, y); c.stroke();
      for (const [e, q] of [['#2a123a55', 0.02], [col, 0]] as const) { c.fillStyle = e; for (let n = 0; n < 5; n++) { c.beginPath(); c.arc(x + Math.cos(n * 1.257 + i) * s, y + Math.sin(n * 1.257 + i) * s, s * 0.74 + q, 0, 7); c.fill(); } }
      c.fillStyle = col === '#ffcf5c' ? '#d9683a' : '#ffcf5c'; c.beginPath(); c.arc(x, y, s * 0.6, 0, 7); c.fill();
    }
  });
  return ['backdrop-' + id, 'grass-' + id];
}

/** Raised earth, drawn a little deeper than it is so it joins the ground. */
export function terrainTexture(tx: Phaser.Textures.TextureManager, theme: Theme, w: number, h: number, top: boolean): string {
  const T = THEMES[theme];
  return bake(tx, `earth-${theme}-${w}-${h}-${top ? 1 : 0}`, w, h, TEX / 1.4, (c) => {
    const r = rng(Math.round(w * 300 + h * 77));
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, T.soil[0]); g.addColorStop(1, T.soil[1]); c.fillStyle = g; rr(c, 0, 0, w, h, top ? 0.14 : 0.01); c.fill(); c.save(); c.clip();
    for (let y = 0.8; y < h; y += 0.65) { c.fillStyle = hex6(T.soil[3], '66'); c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w + 0.2; x += 0.3) c.lineTo(x, y + Math.sin(x * 1.1 + y * 5) * 0.09); c.lineTo(w, y + 0.3); for (let x = w; x >= -0.2; x -= 0.3) c.lineTo(x, y + 0.24 + Math.sin(x * 1.4 + y * 3) * 0.06); c.fill(); }
    for (let i = 0; i < w * h * 2.4; i++) { const x = r() * w, y = 0.5 + r() * h, s = 0.05 + r() * 0.13; c.fillStyle = T.soil[3]; c.beginPath(); c.ellipse(x, y + 0.03, s * 1.25, s * 0.75, 0, 0, 7); c.fill(); c.fillStyle = T.soil[2]; c.beginPath(); c.ellipse(x, y, s * 1.2, s * 0.68, 0, 0, 7); c.fill(); }
    const side = c.createLinearGradient(0, 0, w, 0); side.addColorStop(0, '#ffffff26'); side.addColorStop(0.08, '#ffffff00'); side.addColorStop(0.9, '#00000000'); side.addColorStop(1, '#00000044'); c.fillStyle = side; c.fillRect(0, 0, w, h);
if (top) { for (const [d, col] of [[0.5, hex6(T.soil[1], '88')], [0.38, T.dry[0]], [0.2, T.dry[1]]] as const) { c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); for (let x = w; x > 0; x -= 0.4) c.quadraticCurveTo(x - 0.1, d + r() * 0.16, x - 0.4, d * 0.5); c.lineTo(0, 0); c.fill(); } c.fillStyle = T.dry[2]; c.fillRect(0, 0, w, 0.07); }
    c.restore();
  });
}

/** A piece of the old glasshouse: iron ribs with panes between. Nothing breaks it. */
export function frameTexture(tx: Phaser.Textures.TextureManager, w: number, h: number): string {
  return bake(tx, `frame-${w}-${h}`, w, h, 64, (c) => {
    const flat = w > h, L = flat ? w : h, T = flat ? h : w; if (!flat) { c.translate(w, 0); c.rotate(Math.PI / 2); }
    const g = c.createLinearGradient(0, 0, L, T); g.addColorStop(0, '#d8fbf5'); g.addColorStop(1, '#8fd0d0'); c.fillStyle = g; c.fillRect(0, 0, L, T);
    c.fillStyle = '#ffffffaa'; for (let x = 0.3; x < L; x += 1.5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 0.3, 0); c.lineTo(x + 0.1, T); c.lineTo(x - 0.2, T); c.fill(); }
    for (const [col, k] of [['#173a3c', 0], ['#3f7f78', 0.025]] as const) { c.fillStyle = col; const t = 0.11 - k * 2; c.fillRect(0, k, L, t); c.fillRect(0, T - 0.11 + k, L, t); for (let x = 0; x < L; x += 1.5) c.fillRect(x + k, 0, t, T); c.fillRect(L - 0.11 + k, 0, t, T); }
    c.fillStyle = '#c9efe4'; for (let x = 0.055; x < L; x += 1.5) for (const y of [0.055, T - 0.055]) { c.beginPath(); c.arc(x, y, 0.022, 0, 7); c.fill(); }
  });
}
/** Water with its banks, 1.8 m deep; the top edge of the picture is ground level. */
export function pondTexture(tx: Phaser.Textures.TextureManager, theme: Theme, w: number): string {
  const T = THEMES[theme], W = w + 0.5;
  return bake(tx, `pond-${theme}-${w}`, W, 1.9, 64, (c) => {
    const r = rng(Math.round(w * 100)), x0 = 0.25;
    c.fillStyle = T.soil[1]; c.fillRect(x0, 0, w, 1.9);
    const g = c.createLinearGradient(0, 0.34, 0, 1.8); g.addColorStop(0, T.water[0]); g.addColorStop(1, T.water[1]); c.fillStyle = g; c.fillRect(x0, 0.34, w, 1.6);
    c.fillStyle = '#ffffffcc'; c.fillRect(x0, 0.34, w, 0.05); c.fillStyle = '#ffffff44'; for (let i = 0; i < w * 3; i++) rr(c, x0 + r() * (w - 0.6), 0.5 + r() * 0.9, 0.2 + r() * 0.5, 0.03, 0.015), c.fill();
    for (let i = 0; i < w / 1.5; i++) { const x = x0 + 0.5 + (i + r() * 0.5) * 1.4; if (x > x0 + w - 0.5) break; c.fillStyle = T.turf; c.beginPath(); c.ellipse(x, 0.36, 0.3, 0.07, 0, 0, 7); c.fill(); c.fillStyle = T.blade[1]; c.beginPath(); c.ellipse(x - 0.04, 0.345, 0.2, 0.035, 0, 0, 7); c.fill(); }
    for (const s of [0, 1]) for (let i = 0; i < 5; i++) { const x = s ? W - 0.22 : 0.22, y = 0.2 + i * 0.4; c.fillStyle = '#2a1b35'; c.beginPath(); c.ellipse(x, y + 0.03, 0.22, 0.2, 0, 0, 7); c.fill(); c.fillStyle = ['#8f8aa0', '#a39db0', '#7d778f'][(i + s) % 3]; c.beginPath(); c.ellipse(x, y, 0.19, 0.17, 0, 0, 7); c.fill(); c.fillStyle = '#ffffff33'; c.beginPath(); c.ellipse(x - 0.05, y - 0.06, 0.09, 0.05, 0, 0, 7); c.fill(); }
  });
}
