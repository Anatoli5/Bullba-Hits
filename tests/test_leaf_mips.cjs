'use strict';
// 22.12: from afar the crowns lost their leaves and went dark (Prokhorovka): a leaf texture's smaller levels keep the share that passes
// the alpha test and the leaves' own colour (playback.js leafMips)
const assert = require('assert'), fs = require('fs'), path = require('path');
const js = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8').replace(/\r\n/g, '\n');
const at = js.indexOf('  var LEAF_CUT = '), end = js.indexOf('\n  function plantTexture(', at); assert(at > 0 && end > at, 'leafMips found');
const leafMips = new Function(js.slice(at, end) + '\nreturn leafMips;')();
const share = (l) => { let n = 0; for (let i = 3; i < l.data.length; i += 4) if (l.data[i] > 102) n++; return n * 4 / l.data.length; };
// small green leaves strewn over empty black, about a third of it
const N = 256, a = new Uint8Array(N * N * 4); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (let n = 0; n < 2100; n++) { const x0 = rnd() * N | 0, y0 = rnd() * N | 0, w = 2 + rnd() * 4 | 0, h = 2 + rnd() * 5 | 0;
  for (let y = y0; y < Math.min(N, y0 + h); y++) for (let x = x0; x < Math.min(N, x0 + w); x++) a.set([60, 140, 40, 255], (y * N + x) * 4); }
const L = leafMips(a, N, N), want = share(L[0]);
assert.deepStrictEqual(L.map((l) => l.width), [256, 128, 64, 32, 16, 8, 4, 2, 1]);
assert(want > 0.25 && want < 0.45, String(want));
for (const l of L.slice(1, 6)) assert(share(l) >= want * 0.8, l.width + ' px: ' + share(l).toFixed(2) + ' of ' + want.toFixed(2));
for (const l of L) for (let i = 0; i < l.data.length; i += 4) if (l.data[i + 3] > 102) assert(l.data[i + 1] > 130, l.width + ' px: green ' + l.data[i + 1]);
const none = leafMips(new Uint8Array(8 * 8 * 4), 8, 8), full = leafMips(new Uint8Array(8 * 8 * 4).fill(255), 8, 8);
assert(none.every((l) => share(l) === 0) && full.every((l) => share(l) === 1 && l.data[0] === 255), 'nothing stays nothing, whole stays whole');
const odd = leafMips(new Uint8Array(64 * 16 * 4).fill(200), 64, 16); assert(odd[odd.length - 1].width === 1 && odd[odd.length - 1].height === 1 && odd.length === 7, 'not square');
console.log('test_leaf_mips: ok');
