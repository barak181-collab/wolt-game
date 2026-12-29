// Reads the small model files that tools/shrink.mjs writes: { mesh: { a: { name: [array, size, type] }, index } }.
const T = { f32: Float32Array, i8: Int8Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array };
export function unpack(u) {
  const n = new DataView(u.buffer, u.byteOffset, 4).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + n))), out = {}; let at = 4 + n;
  const take = ([t, l, s, fit]) => { const v = new T[t](l), W = t === 'f32' ? 2 : v.BYTES_PER_ELEMENT, N = l / s; for (let c = 0; c < s; c++) { let was = 0; const lo = fit?.[c * 2], k = fit?.[c * 2 + 1];
      for (let j = 0, i = c; j < N; j++, i += s) { let z = u[at + j]; if (W > 1) z += u[at + N + j] * 256; if (W > 2) z += u[at + 2 * N + j] * 65536 + u[at + 3 * N + j] * 16777216; was += z % 2 ? -(z + 1) / 2 : z / 2; if (fit) { was &= 65535; v[i] = lo + was * k; } else { v[i] = was; was = v[i]; } } at += N * W; } return [v, s, t]; };
  for (const [k, a, index] of head) out[k] = { a: Object.fromEntries(a.map(([name, d]) => [name, take(d)])), index: take(index) }; return out;
}
