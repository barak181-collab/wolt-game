import test from 'node:test'; import assert from 'node:assert/strict';
import { buildSamples } from '../src/audio/samples.js'; import { bands } from '../tools/tone.mjs';
const S = buildSamples();
test('every sample is finite, audible and never clips', () => { for (const [k, chs] of Object.entries(S)) for (const c of chs) { let m = 0; for (const v of c) { assert.ok(Number.isFinite(v), k); m = Math.max(m, Math.abs(v)); } assert.ok(m > .02 && m <= .9001, `${k} ${m}`); } });
test('loops have no seam: the step from the end to the start is no bigger than steps inside', () => { for (const k of ['skid', 'roll', 'spray', 'rain', 'roof', 'wind', 'scrape']) for (const c of S[k]) { let big = 0; for (let i = 1; i < c.length; i++) big = Math.max(big, Math.abs(c[i] - c[i - 1])); assert.ok(Math.abs(c[0] - c[c.length - 1]) <= big, k); } });
test('tyres, scrapes and crashes have weight and do not screech', () => { for (const k of ['skid', 'scrape', 'crash1', 'crash2']) { const b = bands(S[k][0]); assert.ok(b.harsh < -7, `${k} harsh ${b.harsh}`); assert.ok(Math.max(b.bass, b.low) > -5, `${k} thin`); } });
test('stereo sounds differ between the ears', () => { for (const k of ['rain', 'wind', 'roll', 'thunder']) { const [a, b] = S[k]; let d = 0, e = 0; for (let i = 0; i < a.length; i++) { d += (a[i] - b[i]) ** 2; e += a[i] ** 2; } assert.ok(d > e * .5, k); } });
