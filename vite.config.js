import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { pack } from './src/binary.js';

// Some hosts refuse to serve unknown binary types to visitors who are not signed in, so a build ships every .bin as JSON text.
let out; const textModels = { name: 'text-models', apply: 'build', configResolved(c) { out = resolve(c.root, c.build.outDir); },
  closeBundle() { for (const f of readdirSync(out, { recursive: true })) if (f.endsWith('.bin')) { const p = join(out, f); writeFileSync(p.replace(/bin$/, 'json'), pack(readFileSync(p))); rmSync(p); } } };
export default { plugins: [textModels] };
