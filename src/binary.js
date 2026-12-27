// Binary files as JSON: an array of base64 lines. Development reads the .bin itself; builds ship the JSON (see vite.config.js).
const LINE = 3 * 8192;
export function pack(bytes) { const rows = []; for (let i = 0; i < bytes.length; i += LINE) { let s = ''; for (const b of bytes.subarray(i, i + LINE)) s += String.fromCharCode(b); rows.push(JSON.stringify(btoa(s))); } return `[\n${rows.join(',\n')}\n]\n`; }
export function unpackLines(rows) {
  if (!rows.length) return new ArrayBuffer(0);
  const last = atob(rows.at(-1)), out = new Uint8Array((rows.length - 1) * LINE + last.length);
  rows.forEach((r, k) => { const s = k === rows.length - 1 ? last : atob(r); for (let i = 0, o = k * LINE; i < s.length; i++) out[o + i] = s.charCodeAt(i); }); return out.buffer;
}
/** bytes that have arrived so far, for the progress line */
export const net = { bytes: 0, onbytes: null };
/** Fetches a file and returns it whole. A download that goes silent is dropped and tried again; a file that will not come is an error naming it. */
export async function get(url, { quiet = 20000, tries = 3, fresh = false } = {}) {
  for (let n = 1, why = ''; ; n++) {
    const stop = new AbortController(); let timer = 0, had = 0; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), quiet * n); };
    try {
      alive(); const r = await fetch(url, { signal: stop.signal, cache: fresh || n > 1 ? 'reload' : 'default' }); if (!r.ok) { why = r.status; throw Error(why); }
      const parts = []; if (r.body) for (const reader = r.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; alive(); parts.push(value); had += value.length; net.bytes += value.length; net.onbytes?.(net.bytes); } else parts.push(await r.arrayBuffer());
      return new Response(new Blob(parts, { type: r.headers.get('content-type') ?? '' }));
    } catch (e) {
      net.bytes -= had; why ||= stop.signal.aborted ? 'silent' : 'network'; if (n >= tries || why >= 400 && why < 500 && why !== 429) throw Object.assign(Error(`${url}: ${why}`), { file: url }); why = '';
      await new Promise(r => setTimeout(r, 600 * n));
    } finally { clearTimeout(timer); }
  }
}
export const loadBinary = async path => import.meta.env.DEV ? (await get(`${path}.bin`)).arrayBuffer() : unpackLines(await (await get(`${path}.json`)).json());
