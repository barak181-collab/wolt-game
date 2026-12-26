// Original Hebrew shop signs, drawn to one atlas. Three constructions: neon tube, lightbox, halo-lit letters.
import * as THREE from 'three/webgpu';
import '@fontsource/rubik/hebrew-900.css'; import '@fontsource/rubik/hebrew-500.css'; import '@fontsource/secular-one/hebrew-400.css';
import '@fontsource/karantina/hebrew-700.css'; import '@fontsource/suez-one/hebrew-400.css'; import '@fontsource/heebo/hebrew-800.css'; import '@fontsource/heebo/latin-800.css'; import '@fontsource/rubik/latin-500.css'; import '@fontsource/rubik/latin-900.css';

const FONTS = ['900 {}px Rubik', '400 {}px "Secular One"', '700 {}px Karantina', '400 {}px "Suez One"', '800 {}px Heebo'];
export const COLS = 4, ROWS = 16;                                  // 1024x256 cells: 32 fascia + 32 blade halves
export const cellUV = i => { const c = i % COLS, r = i / COLS | 0; return [c / COLS, 1 - (r + 1) / ROWS, (c + 1) / COLS, 1 - r / ROWS]; };
export const styleOf = i => [0, 1, 0, 2][i % 4];                                 // 0 neon, 1 lightbox, 2 halo
export async function buildSigns(shops) {
  await Promise.all(FONTS.concat('500 {}px Rubik').map(f => document.fonts.load(f.replace('{}', 60), 'אבגדה פיצה')));
  const W = 1024, H = 256, cv = document.createElement('canvas'); cv.width = W * COLS; cv.height = H * ROWS;
  const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  const fit = (t, f, size, max) => { do g.font = f.replace('{}', size); while (g.measureText(t).width > max && (size -= 4) > 20); return size; };
  const mixc = (c, k) => { const n = parseInt(c.slice(1), 16), q = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))); return `rgb(${q})`; };
  const tube = (t, x, y, c, w) => {
    g.lineJoin = 'round'; g.strokeStyle = c;
    for (const [b, a, l] of [[46, .5, w * 1.6], [22, .7, w * 1.3], [8, 1, w]]) { g.shadowColor = c; g.shadowBlur = b; g.globalAlpha = a; g.lineWidth = l; g.strokeText(t, x, y); }
    g.shadowBlur = 0; g.globalAlpha = 1; g.strokeStyle = mixc(c, .72); g.lineWidth = w * .45; g.strokeText(t, x, y);
  };
  shops.forEach((s, i) => {
    const st = styleOf(i), f = FONTS[(i * 7 + 2) % 5], x0 = i % COLS * W, y0 = (i / COLS | 0) * H, cx = x0 + W / 2;
    g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip();
    if (st === 1) {
      const dark = i % 2 === 0, gr = g.createLinearGradient(0, y0, 0, y0 + H); const bg = dark ? mixc(s.color, -.12) : '#f4efe2';
      gr.addColorStop(0, mixc(s.color, dark ? .10 : .9)); gr.addColorStop(.5, bg); gr.addColorStop(1, dark ? mixc(s.color, -.35) : '#d8cfba'); g.fillStyle = gr; g.fillRect(x0, y0, W, H);
      g.fillStyle = dark ? '#17110d' : mixc(s.color, -.62); fit(s.name, f, 150, W - 90); g.fillText(s.name, cx, y0 + 108); fit(s.sub, '500 {}px Rubik', 46, W - 160); g.fillText(s.sub, cx, y0 + 214);
    } else {
      g.fillStyle = st ? '#1a1410' : '#090a0d'; g.fillRect(x0, y0, W, H);
      if (st) { for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(${k % 2 ? '70,46,30' : '40,28,20'},.35)`; g.fillRect(x0, y0 + k * 29, W, 27); } }
      if (st === 0) { fit(s.name, f, 158, W - 150); tube(s.name, cx, y0 + 110, s.color, 11); fit(s.sub, '500 {}px Rubik', 44, W - 260); g.shadowColor = '#ffe9c8'; g.shadowBlur = 14; g.fillStyle = '#ffe9c8'; g.fillText(s.sub, cx, y0 + 214); g.shadowBlur = 0; }
      else { fit(s.name, f, 150, W - 120); g.shadowColor = '#ffd9a0'; g.fillStyle = '#ffe6bd'; for (const b of [34, 10]) { g.shadowBlur = b; g.fillText(s.name, cx, y0 + 108); } g.shadowBlur = 0; g.fillStyle = '#fff6e4'; g.fillText(s.name, cx, y0 + 108); fit(s.sub, '500 {}px Rubik', 42, W - 200); g.fillStyle = '#e0b981'; g.fillText(s.sub, cx, y0 + 212); }
    }
    g.restore();
    // blade sign: two square faces side by side in the second half of the atlas
    const b = i + 32, bx = b % COLS * W, by = (b / COLS | 0) * H, first = s.name.split(' ').at(i % 2 ? 0 : -1);
    g.save(); g.beginPath(); g.rect(bx, by, W, H); g.clip(); g.fillStyle = '#08090c'; g.fillRect(bx, by, W, H);
    for (const q of [0, 512]) { if (i % 2) { tube(' ', 0, 0, s.color, 1); fit(first, f, 150, 400); tube(first, bx + q + 256, by + 128, s.color, 10); g.strokeStyle = s.color; g.shadowColor = s.color; g.shadowBlur = 24; g.lineWidth = 7; g.beginPath(); g.roundRect(bx + q + 18, by + 18, 476, 220, 40); g.stroke(); g.shadowBlur = 0; }
      else { g.fillStyle = mixc(s.color, .05); g.fillRect(bx + q, by, 512, H); g.fillStyle = '#17110d'; fit(first, f, 150, 440); g.fillText(first, bx + q + 256, by + 132); } }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

/** yellow Israeli-format plates with made-up numbers, one per row */
export function plateTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) { const y = i * 128; g.fillStyle = '#e8b012'; g.fillRect(0, y, 512, 128); g.strokeStyle = '#1a1508'; g.lineWidth = 5; g.strokeRect(6, y + 6, 500, 116); g.fillStyle = '#123a86'; g.fillRect(9, y + 9, 50, 110); g.fillStyle = '#15120a'; g.font = '800 88px Heebo'; g.fillText(`${100 + i * 97}-0${i}-${900 - i * 83}`, 282, y + 70, 420); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
