import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { pack, unpackLines } from '../src/binary.js';
test('models survive the trip through JSON byte for byte', () => {
  const real = readFileSync(new URL('../public/models/bag.bin', import.meta.url));
  for (const b of [real, new Uint8Array(0), new Uint8Array([255]), new Uint8Array(24576).fill(200), new Uint8Array(24577).fill(7)]) assert.ok(Buffer.from(unpackLines(JSON.parse(pack(b)))).equals(Buffer.from(b)));
});
