import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { get } from '../src/binary.js';
const serve = f => new Promise(ok => { const s = http.createServer(f).listen(0, () => ok({ url: `http://localhost:${s.address().port}/x`, close: () => { s.closeAllConnections(); s.close(); } })); });
test('a download that goes silent half way is dropped and fetched again', async () => {
  let n = 0; const s = await serve((q, r) => { r.writeHead(200); if (n++) r.end('whole'); else r.write('ha'); }); assert.equal(await (await get(s.url, { quiet: 100 })).text(), 'whole'); assert.equal(n, 2); s.close();
});
test('a refused file is named at once, a silent one after its last try', async () => {
  let n = 0; const s = await serve((q, r) => { n++; r.writeHead(404).end(); }); await assert.rejects(get(s.url), e => e.file === s.url && /404/.test(e.message)); assert.equal(n, 1); s.close();
  const z = await serve(() => {}); await assert.rejects(get(z.url, { quiet: 40, tries: 2 }), e => /silent/.test(e.message)); z.close();
});
