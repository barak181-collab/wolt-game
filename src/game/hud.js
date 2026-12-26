import { BRAND, drawOwl } from './rider.js';
export function createHud(map) {
  const $ = id => document.getElementById(id), mc = $('mini'), g = mc.getContext('2d'), S = 220, D = Math.min(2, devicePixelRatio || 1); mc.width = mc.height = S * D;
  for (const c of document.querySelectorAll('canvas.owl')) { c.width = c.height = 128; drawOwl(c.getContext('2d'), 64, 60, .98, BRAND.color, '#14120d'); }
  const paths = map.streets.map(s => { const p = new Path2D(); for (let i = 0; i < s.p.length; i += 2) p[i ? 'lineTo' : 'moveTo'](s.p[i] / 100, s.p[i + 1] / 100); let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < s.p.length; i += 2) { a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); } return { p, w: s.w / 100, big: s.c !== 'residential' && s.c !== 'service', n: s.n, bb: [a, b, c, d].map(v => v / 100) }; });
  const start = performance.now(); let street = '', tick = 0;
  return {
    update(s, here, dt) {
      const k = Math.round(Math.abs(s.speed) * 3.6); if ($('spd').textContent !== `${k}`) $('spd').textContent = k; $('arc').style.strokeDashoffset = 251 * (1 - Math.min(1, k / 80));
      if (here && here.name !== street) { street = here.name; $('street').textContent = street; const e = $('sign'); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
      const m = 23 * 60 + 40 + (performance.now() - start) / 4000; $('clock').textContent = `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m) % 60).padStart(2, '0')}`;
      if ((tick += dt) < .05) return; tick = 0;
      const z = 1.05 * D, R = S * D / 2, reach = R / z + 20; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S * D, S * D); g.save(); g.beginPath(); g.arc(R, R, R, 0, 7); g.clip(); g.fillStyle = 'rgba(12,14,20,.80)'; g.fillRect(0, 0, S * D, S * D);
      g.translate(R, R * 1.25); g.scale(z, z); g.rotate(s.heading - Math.PI); g.translate(-s.x, -s.z); g.lineCap = g.lineJoin = 'round';
      for (const q of paths) { if (q.bb[0] > s.x + reach * 1.3 || q.bb[2] < s.x - reach * 1.3 || q.bb[1] > s.z + reach * 1.3 || q.bb[3] < s.z - reach * 1.3) continue; g.strokeStyle = q.n === street && street ? BRAND.color : q.big ? '#7f8794' : '#4a5160'; g.lineWidth = q.w * (q.big ? .9 : .8); g.stroke(q.p); }
      g.restore(); g.save(); g.translate(R, R * 1.25); g.fillStyle = '#fff'; g.strokeStyle = '#14120d'; g.lineWidth = 2 * D; g.beginPath(); g.moveTo(0, -10 * D); g.lineTo(7 * D, 8 * D); g.lineTo(0, 4 * D); g.lineTo(-7 * D, 8 * D); g.closePath(); g.stroke(); g.fill(); g.restore();
    },
  };
}
