import { BRAND, drawOwl } from './rider.js';
import { SHIFT } from './session.js';
const $ = id => document.getElementById(id), nis = v => `${v < 0 ? '−' : ''}₪${(Math.round(Math.abs(v) * 10) / 10).toLocaleString('en-US')}`, esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), clock = s => { const v = Math.abs(Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
const put = (e, k, v) => { if (e[k] !== v) e[k] = v; };
export function createHud(map, act) {
  const mc = $('mini'), g = mc.getContext('2d'), S = 220, D = Math.min(2, devicePixelRatio || 1); mc.width = mc.height = S * D;
  const owls = () => { for (const c of document.querySelectorAll('canvas.owl')) if (c.width !== 128) { c.width = c.height = 128; drawOwl(c.getContext('2d'), 64, 60, .98, BRAND.color, '#14120d'); } }; owls();
  const paths = map.streets.map(s => { const p = new Path2D(); let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < s.p.length; i += 2) { p[i ? 'lineTo' : 'moveTo'](s.p[i] / 100, s.p[i + 1] / 100); a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); } return { p, w: s.w / 100, big: s.c !== 'residential' && s.c !== 'service', n: s.n, bb: [a, b, c, d].map(v => v / 100) }; });
  let street = '', tick = 0, card = '', door = '', money = 0;
  const toast = (cls, html) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; const box = $(cls === 'fine' ? 'tickets' : 'toasts'); box.append(e); e.onanimationend = () => e.remove(); while (box.children.length > 3) box.firstChild.remove(); };
  const say = ({ from, body }) => { const e = document.createElement('li'); e.innerHTML = `<b>${esc(from)}</b>${esc(body).replace(/\b\d{4}\b/g, '<mark>$&</mark>')}`; e.dataset.code = /\d{4}/.test(body) ? 1 : ''; e.t = performance.now(); $('chat').append(e); while ($('chat').children.length > 4) $('chat').firstChild.remove(); };
  const dish = o => `<p>${esc(o.dish)}</p>`;
  const cards = {
    offer: o => `<div class="row"><h2>הזמנה חדשה</h2><b>${nis(o.base)}</b></div><hr><p><strong>${esc(o.from.name)}</strong>, ${esc(o.from.street)}</p><p>אל ${esc(o.to.street)} ${o.to.n}</p><p class="dim">${esc(o.dish)} · ${(o.len / 1000).toFixed(1)} ק״מ</p><div class="do"><button data-a="accept"><kbd>E</kbd>לקחת</button><button data-a="reject"><kbd>Q</kbd>לוותר</button></div><div class="fuse"></div>`,
    pick: o => `<p class="dim">לאסוף מ</p><h2>${esc(o.from.name)}</h2><p>${esc(o.from.street)}</p><hr>${dish(o)}<div class="row"><span>תשלום</span><b>${nis(o.base)}</b></div>`,
    drop: o => `<p class="dim">למסור ל${esc(o.who.replace(/^ה(?=שותף)/, ''))}</p><h2>${esc(o.to.street)} ${o.to.n}</h2>${dish(o)}<hr><div class="row"><span data-k="lt">נשאר</span><b data-k="eta"></b></div><div class="row"><span>תשלום</span><b data-k="pay"></b></div><div class="row"><span>מצב האוכל</span><span data-k="fd"></span></div><div class="food"><i></i></div>`,
  };
  $('docket').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (a) act[a](); }; $('door').onclick = e => { const i = e.target.closest('button')?.dataset.i; if (i !== undefined) act.code(+i); };
  function docket(J) {
    const o = J.order, k = !o ? '' : `${o.no}${J.phase === 'offer' ? 'offer' : J.phase === 'toPickup' || J.phase === 'cooking' ? 'pick' : 'drop'}`, e = $('docket');
    if (k !== card) { card = k; e.hidden = !k; if (k) { e.innerHTML = cards[k.replace(/\d+/, '')](o); e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; } }
    if (!o) return; if (J.phase === 'offer') { e.querySelector('.fuse').style.transform = `scaleX(${o.left / 18})`; return; }
    if (k.endsWith('drop')) { const q = n => e.querySelector(`[data-k=${n}]`), late = o.eta < 0, f = Math.round(o.food); put(q('lt'), 'textContent', late ? 'באיחור' : 'נשאר'); put(q('eta'), 'textContent', clock(o.eta)); put(q('eta'), 'className', late ? 'bad' : ''); put(q('pay'), 'textContent', nis(o.pay)); put(q('pay'), 'className', late ? 'bad' : ''); put(q('fd'), 'textContent', f > 90 ? 'מושלם' : f > 70 ? 'טוב' : f > 45 ? 'מעורבב' : f > 15 ? 'נשפך' : 'דייסה'); const b = e.querySelector('.food'); b.className = `food${f > 70 ? '' : f > 45 ? ' mid' : ' low'}`; b.firstChild.style.width = `${f}%`; }
  }
  function keypad(J) {
    const on = J.phase === 'door', o = J.order, k = on ? `${o.no}|${o.options}|${J.lock > 0}` : ''; if (k === door) return; const was = door; door = k; const e = $('door'); e.hidden = !on; if (!on) return;
    e.innerHTML = `<p>${J.lock > 0 ? 'קוד שגוי. הדלת חושבת על זה' : 'מה הקוד לבניין?'}</p><div>${o.options.map((c, i) => `<button data-i="${i}"${c && !J.lock ? '' : ' disabled'}><kbd>${i + 1}</kbd>${c ?? '----'}</button>`).join('')}</div>`; if (was && J.lock > 0) { e.classList.remove('shut'); void e.offsetWidth; e.classList.add('shut'); }
  }
  function mini(s, V) {
    const z = 1.0 * D, R = S * D / 2, reach = R / z + 20, X = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); }; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S * D, S * D); g.save(); X(R, R, R); g.clip(); g.fillStyle = 'rgba(12,14,20,.82)'; g.fillRect(0, 0, S * D, S * D);
    g.translate(R, R * 1.25); g.scale(z, z); g.rotate(V.yaw - Math.PI); g.translate(-s.x, -s.z); g.lineCap = g.lineJoin = 'round';
    for (const q of paths) { if (q.bb[0] > s.x + reach * 1.3 || q.bb[2] < s.x - reach * 1.3 || q.bb[1] > s.z + reach * 1.3 || q.bb[3] < s.z - reach * 1.3) continue; g.strokeStyle = q.n === street && street ? '#a9b2c2' : q.big ? '#737c8b' : '#454c5a'; g.lineWidth = q.w * (q.big ? .9 : .8); g.stroke(q.p); }
    if (V.route) { g.beginPath(); g.moveTo(s.x, s.z); for (const p of V.route) g.lineTo(p[0], p[1]); g.strokeStyle = '#14120d'; g.lineWidth = 8.5; g.stroke(); g.strokeStyle = BRAND.color; g.lineWidth = 5.5; g.stroke(); }
    for (const v of V.cops) { g.fillStyle = performance.now() % 700 < 350 ? '#3d7bff' : '#ff4438'; X(v.x, v.z, 5); g.fill(); }
    g.restore(); g.save(); g.translate(R, R * 1.25);
    if (V.target) { const dx = V.target.x - s.x, dz = V.target.z - s.z, c = Math.cos(V.yaw - Math.PI), k = Math.sin(V.yaw - Math.PI); let x = (dx * c - dz * k) * z, y = (dx * k + dz * c) * z; const m = R - 13 * D, oy = y + R * .25, l = Math.hypot(x, oy); if (l > m) { x *= m / l; y = oy * m / l - R * .25; } g.fillStyle = V.drop ? '#7df0c0' : BRAND.color; g.strokeStyle = '#14120d'; g.lineWidth = 2.5 * D; g.beginPath(); g.arc(x, y - 9 * D, 7 * D, Math.PI * .85, Math.PI * 2.15); g.lineTo(x, y + 3 * D); g.closePath(); g.stroke(); g.fill(); g.fillStyle = '#14120d'; X(x, y - 9 * D, 2.6 * D); g.fill(); }
    g.rotate(V.yaw - s.heading); g.fillStyle = '#fff'; g.strokeStyle = '#14120d'; g.lineWidth = 2 * D; g.beginPath(); g.moveTo(0, -10 * D); g.lineTo(7 * D, 8 * D); g.lineTo(0, 4 * D); g.lineTo(-7 * D, 8 * D); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
  return {
    toast, say, nis,
    reset() { $('chat').replaceChildren(); $('toasts').replaceChildren(); card = door = ''; money = 0; },
    update(s, here, dt, J, V) {
      const k = Math.round(Math.abs(s.speed) * 3.6); put($('spd'), 'textContent', `${k}`); $('arc').style.strokeDashoffset = 251 * (1 - Math.min(1, k / 80)); $('arc').style.stroke = k > 61 ? '#ff5a3c' : '';
      if (here && here.name !== street) { street = here.name; $('street').textContent = street; const e = $('sign'); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
      put($('turn'), 'innerHTML', V.turn ?? 'תל אביב–יפו'); put($('clock'), 'textContent', J.clock); put($('left'), 'textContent', J.left > 0 ? `עוד ${clock(J.left)} למשמרת` : 'משלוח אחרון');
      if (J.money !== money) { if (J.money > money) { const b = $('money'); b.classList.remove('up'); void b.offsetWidth; b.classList.add('up'); } money = J.money; $('money').textContent = nis(money); }
      docket(J); keypad(J);
      const p = $('prompt'), say = V.prompt; p.hidden = !say; if (say) { put(p.lastChild, 'textContent', say.text); p.firstChild.style.transform = `scaleX(${say.fill ?? 0})`; p.className = say.warn ? 'warn' : ''; }
      const now = performance.now(), keep = J.phase === 'door'; for (const e of [...$('chat').children]) { const age = now - e.t; e.classList.toggle('old', age > 9000 && !(keep && e.dataset.code)); if (age > 60000) e.remove(); }
      if ((tick += dt) < .05) return; tick = 0; mini(s, V);
    },
    payslip(p, best) {
      const row = (a, b, c = '') => `<tr class="${c}"><td>${a}</td><td>${b}</td></tr>`, fines = Object.values(p.fines.reduce((m, f) => { const q = m[f.kind] ??= { name: f.name, n: 0, sum: 0 }; q.n++; q.sum += f.sum; return m; }, {}));
      $('slip').querySelector('article').innerHTML = `<header><div><h2>תלוש שכר</h2><p class="dim">ינשוף משלוחי לילה · משמרת ${p.from}–${p.to}</p></div><canvas class="owl"></canvas></header><hr><table>${p.log.map(l => row(`${esc(l.name)} ← ${esc(l.to)}<br><span class="dim">אוכל ${l.food}%${l.late ? ` · איחור ${clock(l.late)}` : ' · בזמן'}</span>`, nis(l.pay))).join('') || row('לא נמסר כלום. הלקוחות אכלו קורנפלקס', nis(0))}</table><hr><table>${row(`שכר על ${p.count === 1 ? 'משלוח אחד' : `${p.count} משלוחים`}`, nis(p.earned), 'sum')}${row('טיפים', nis(p.tips), 'sum')}${p.style ? row(`בונוס כמעט־תאונה (${p.near}). אל תספרו לביטוח`, nis(p.style), 'sum') : ''}${fines.map(f => row(`קנס: ${f.name}${f.n > 1 ? ` ×${f.n}` : ''}`, nis(-f.sum), 'red')).join('')}</table><hr><div class="net"><span>נטו לתשלום</span><b dir="ltr" class="${p.net < 0 ? 'neg' : ''}">${nis(p.net)}</b></div><p class="dim">${p.net < 0 ? 'את ההפרש ננכה מהמשמרת הבאה. ומזו שאחריה.' : p.fine > p.earned ? 'העירייה מודה לך על תרומתך.' : p.food > 85 && p.count ? 'האוכל הגיע שלם. במשרד חושבים שזו טעות.' : 'פנסיה, ביטוח ונעליים יבשות: על חשבונך.'}${best ? ` השיא: ${nis(best)}.` : ''}</p>`; owls();
    },
  };
}
