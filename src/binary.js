// Binary files as JSON: an array of base64 lines. Development reads the .bin itself; builds ship the JSON (see vite.config.js).
const LINE = 3 * 8192;
export function pack(bytes) { const rows = []; for (let i = 0; i < bytes.length; i += LINE) { let s = ''; for (const b of bytes.subarray(i, i + LINE)) s += String.fromCharCode(b); rows.push(JSON.stringify(btoa(s))); } return `[\n${rows.join(',\n')}\n]\n`; }
export function unpackLines(rows) {
  if (!rows.length) return new ArrayBuffer(0);
  const last = atob(rows.at(-1)), out = new Uint8Array((rows.length - 1) * LINE + last.length);
  rows.forEach((r, k) => { const s = k === rows.length - 1 ? last : atob(r); for (let i = 0, o = k * LINE; i < s.length; i++) out[o + i] = s.charCodeAt(i); }); return out.buffer;
}
/** fetch that treats a refused file as an error naming it */
export async function get(url) { const r = await fetch(url).catch(() => null); if (!r?.ok) throw Object.assign(Error(`${url}: ${r?.status ?? 'network'}`), { file: url }); return r; }
export const loadBinary = async path => import.meta.env.DEV ? (await get(`${path}.bin`)).arrayBuffer() : unpackLines(await (await get(`${path}.json`)).json());
