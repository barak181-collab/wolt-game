/** The garden path: ten stops from dawn to dusk. Finished stops bloom, the rest are still rusty. */
export const SPOTS: [number, number][] = [[0.09, 0.66], [0.18, 0.45], [0.275, 0.63], [0.37, 0.8], [0.46, 0.58], [0.545, 0.38], [0.635, 0.56], [0.72, 0.78], [0.81, 0.58], [0.905, 0.4]];

/** A flower with ten petals: as many are open as the garden is in bloom. */
export function flower(pct: number, col: string, cls = ''): string {
  const n = Math.max(pct > 0 ? 1 : 0, Math.floor(pct / 10));
  return Array.from({ length: 10 }, (_, i) => `<g transform="rotate(${i * 36} 31 31)"><ellipse class="${i < n ? cls : ''}" style="animation-delay:${i * 0.09}s" cx="31" cy="11.5" rx="7.6" ry="11" fill="${i < n ? col : '#7d6476'}" stroke="#3a2440" stroke-width="1.6" opacity="${i < n ? 1 : 0.45}"/></g>`).join('') + '<circle cx="31" cy="31" r="16.5" fill="#e09a34"/><circle cx="31" cy="30" r="15.5" fill="#ffcf5c"/>';
}
export function nodeSvg(n: number, pct: number, open: boolean): string {
  const num = (c = '#3a2440') => `<text x="31" y="38.5" style="fill:${c}">${n}</text>`;
  const body = pct
    ? `${flower(pct, ['#ff9db2', '#fff1dc', '#c9b3ff'][n % 3])}${num()}<rect x="7" y="57" width="48" height="19" rx="9.5" fill="${pct >= 100 ? '#ffcf5c' : '#fff6e6'}" stroke="#3a2440" stroke-width="1.6"/><text x="31" y="71.5" style="font-size:14px">${pct}%</text>`
    : open
      ? `<circle cx="31" cy="31" r="30" fill="#fff6e6"/><circle cx="31" cy="32" r="25" fill="#a8452a"/><circle cx="31" cy="30" r="24" fill="#ee8048"/><circle cx="31" cy="31" r="17.5" fill="#fff3c9"/>${num()}`
      : `<g fill="#4c3a4c" transform="translate(0 3)"><circle cx="31" cy="31" r="21"/></g><g fill="#7d6476" stroke="#4c3a4c" stroke-width="1.5">${Array.from({ length: 8 }, (_, i) => `<rect x="26" y="3" width="10" height="12" rx="2" transform="rotate(${i * 45} 31 31)"/>`).join('')}<circle cx="31" cy="31" r="21"/></g><circle cx="31" cy="31" r="20.6" fill="#7d6476"/><circle cx="31" cy="31" r="14" fill="#5f4a5c"/><path d="M14.5 24a18 18 0 0 1 13-11" fill="none" stroke="#b9a0b0" stroke-width="2.5" stroke-linecap="round"/>${num('#cdb9c6')}`;
  return `<svg viewBox="0 0 62 74">${body}</svg>`;
}

export function paintMap(cv: HTMLCanvasElement, W: number, H: number, dpr: number, done: number): void {
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d')!; c.scale(dpr, dpr);
  let s = 4242; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const u = H / 100;
  const sky = c.createLinearGradient(0, 0, W, 0); for (const [k, col] of [[0, '#c9a0b9'], [0.3, '#93cfc9'], [0.6, '#8cc6cf'], [0.8, '#7a6aa3'], [1, '#3b3163']] as const) sky.addColorStop(k, col); c.fillStyle = sky; c.fillRect(0, 0, W, H);
  const low = c.createLinearGradient(0, 0, 0, H * 0.5); low.addColorStop(0, '#fff3cf00'); low.addColorStop(1, '#ffe3b8cc'); c.fillStyle = low; c.fillRect(0, 0, W, H * 0.5);
  const orb = (x: number, y: number, q: number, col: string) => { const g = c.createRadialGradient(x, y, q * 0.3, x, y, q * 2.6); g.addColorStop(0, col); g.addColorStop(0.2, col + '88'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = col; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); };
  orb(W * 0.4, H * 0.2, 6 * u, '#fffbe0'); orb(W * 0.79, H * 0.16, 4 * u, '#fff3d6');
  for (let i = 0; i < 40; i++) { c.fillStyle = '#fff3d6'; c.globalAlpha = 0.3 + r() * 0.6; c.beginPath(); c.arc(W * (0.78 + r() * 0.22), H * r() * 0.3, 0.6 + r(), 0, 7); c.fill(); } c.globalAlpha = 1;
  const hill = (y: number, amp: number, k: number, cols: [string, string, string]) => { const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, cols[0]); g.addColorStop(0.5, cols[1]); g.addColorStop(1, cols[2]); c.fillStyle = g; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, H * y + Math.sin(x / W * k + y * 20) * amp * u); c.lineTo(W, H); c.fill(); const d = c.createLinearGradient(0, H * y - amp * u, 0, H * (y + 0.24)); d.addColorStop(0, '#fff3cf3a'); d.addColorStop(0.35, '#fff3cf00'); d.addColorStop(1, '#1a0d2630'); c.fillStyle = d; c.fill(); };
  for (const [x, y, q] of [[0.1, 0.3, 7], [0.3, 0.13, 6], [0.52, 0.2, 7], [0.7, 0.28, 5], [0.93, 0.3, 6]]) { c.fillStyle = '#ffffff55'; for (const [a, b, s] of [[-1, 0.12, 0.55], [0, 0, 0.8], [1, 0.1, 0.6], [1.7, 0.25, 0.35]]) { c.beginPath(); c.ellipse(W * x + a * q * u, H * y + b * q * u, s * q * 1.3 * u, s * q * 0.5 * u, 0, 0, 7); c.fill(); } }
  // glasshouse on the horizon
  c.strokeStyle = '#ffffff66'; c.lineWidth = u * 0.7; for (const [x, q] of [[0.62, 20], [0.245, 15]]) { for (const k of [1, 0.5, 0]) { c.beginPath(); c.moveTo(W * x - q * u * k, H * 0.4); c.quadraticCurveTo(W * x - q * u * k, H * 0.4 - q * 1.2 * u, W * x, H * 0.4 - q * 1.3 * u); c.quadraticCurveTo(W * x + q * u * k, H * 0.4 - q * 1.2 * u, W * x + q * u * k, H * 0.4); c.stroke(); } c.beginPath(); c.moveTo(W * x - q * u, H * 0.4 - q * 0.5 * u); c.lineTo(W * x + q * u, H * 0.4 - q * 0.5 * u); c.stroke(); }
  hill(0.36, 4, 9, ['#b790b0', '#8fc4ae', '#5b4a82']); hill(0.5, 5, 7, ['#8fae8c', '#77b98a', '#46557e']); hill(0.66, 4, 11, ['#6ba671', '#5fae6c', '#3b6a71']); hill(0.86, 3, 8, ['#4d8f5f', '#4b9a57', '#2f5a60']);
  const fern = (x: number, y: number, q: number, col: string) => { c.fillStyle = col; for (let i = -3; i <= 3; i++) { c.save(); c.translate(x, y); c.rotate(i * 0.36 + (r() - 0.5) * 0.15); c.beginPath(); c.moveTo(-q * 0.05, 0); c.quadraticCurveTo(-q * 0.3, -q * 0.6, 0, -q * (1 - Math.abs(i) * 0.09)); c.quadraticCurveTo(q * 0.3, -q * 0.6, q * 0.05, 0); c.fill(); c.restore(); } };
  const tree = (x: number, y: number, q: number, col: string) => {
    c.fillStyle = '#1a0d2622'; c.beginPath(); c.ellipse(x + q * 0.12, y, q * 0.6, q * 0.12, 0, 0, 7); c.fill();
    c.fillStyle = '#6d4a45'; c.fillRect(x - q * 0.06, y - q * 0.45, q * 0.12, q * 0.45);
    const blobs = [[0, -0.86, 0.36], [-0.3, -0.6, 0.3], [0.31, -0.58, 0.31]], puff = (dx: number, dy: number, k: number) => { for (const [a, b, s] of blobs) { c.beginPath(); c.arc(x + (a + dx) * q, y + (b + dy) * q, s * k * q, 0, 7); c.fill(); } };
    c.fillStyle = col; puff(0, 0, 1); c.fillStyle = '#1a0d2626'; puff(0, 0, 1); c.fillStyle = col; puff(-0.05, -0.05, 0.86); c.fillStyle = '#ffffff24'; puff(-0.1, -0.1, 0.5);
  };
  const shade = (x: number, a: string, b: string, d: string) => (x < W * 0.35 ? a : x < W * 0.74 ? b : d);
  for (let i = 0; i < 17; i++) { const x = (i + r()) * W / 17; tree(x, H * (0.47 + r() * 0.05), (9 + r() * 7) * u, shade(x, '#7fa287', '#66ab7c', '#3d4a74')); }
  for (let i = 0; i < 13; i++) { const x = (i + r()) * W / 13; (i % 2 ? tree : fern)(x, H * (0.7 + r() * 0.04), (8 + r() * 6) * u, shade(x, '#5a9a63', '#4f9f5e', '#2f5a66')); }
  for (let i = 0; i < 15; i++) { const x = (i + r()) * W / 15; fern(x, H * 1.02, (10 + r() * 8) * u, shade(x, '#3f7d53', '#3d8a4c', '#254b55')); }
  const P = SPOTS.map(([x, y]) => [x * W, y * H] as const);
  const path = (upto: number) => { c.beginPath(); c.moveTo(-10, H * 0.8); let [px, py] = [-10, H * 0.8]; for (let i = 0; i <= upto; i++) { const [x, y] = P[i], m = (px + x) / 2; c.bezierCurveTo(m, py, m, y, x, y); px = x; py = y; } };
  c.lineCap = 'round'; c.save(); c.translate(0, 1.6 * u); path(9); c.strokeStyle = '#3a244066'; c.lineWidth = 6.2 * u; c.stroke(); c.restore(); path(9); c.strokeStyle = '#7d6354'; c.lineWidth = 6 * u; c.stroke(); path(9); c.strokeStyle = '#a5876f'; c.lineWidth = 5 * u; c.stroke();
  path(Math.min(9, done)); c.strokeStyle = '#d9ab6c'; c.lineWidth = 6 * u; c.stroke(); path(Math.min(9, done)); c.strokeStyle = '#f6dca6'; c.lineWidth = 4.7 * u; c.stroke();
  c.setLineDash([1, 3.2 * u]); path(Math.min(9, done)); c.strokeStyle = '#fff6e6'; c.lineWidth = 1.4 * u; c.stroke(); c.setLineDash([]);
  const bud = (x: number, y: number, q: number, col: string) => { c.strokeStyle = '#2f7a50'; c.lineWidth = q * 0.25; c.beginPath(); c.moveTo(x, y + q * 2.4); c.lineTo(x, y); c.stroke(); c.fillStyle = col; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(x + Math.cos(i * 1.047) * q * 0.75, y + Math.sin(i * 1.047) * q * 0.75, q * 0.52, 0, 7); c.fill(); } c.fillStyle = '#ffcf5c'; c.beginPath(); c.arc(x, y, q * 0.48, 0, 7); c.fill(); };
  const gear = (x: number, y: number, q: number) => { c.save(); c.translate(x, y); c.rotate(r() * 3); c.fillStyle = '#9a5a44'; for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillRect(-q * 0.2, -q, q * 0.4, q * 0.5); } c.beginPath(); c.arc(0, 0, q * 0.7, 0, 7); c.fill(); c.fillStyle = '#5a3a44'; c.beginPath(); c.arc(0, 0, q * 0.28, 0, 7); c.fill(); c.restore(); };
  P.forEach(([x, y], i) => { for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283 + r(), d = (13 + r() * 9) * u, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.62 + 3 * u; if (py < H * 0.42 || py > H * 0.97) continue; if (i < done) bud(px, py, (1.5 + r()) * u, ['#ff9db2', '#fff1dc', '#c9b3ff', '#ff8f6b'][k % 4]); else if (k % 3 === 0) gear(px, py, (1.8 + r() * 1.4) * u); } });
}
