// 22.12.2026, the map's ground: on the game's own height lattice with the cells its holes leave out, flat places in fewer
// triangles, the baked light on maps whose chunks have another number of heights (Ensk 32, D-Day and Westfeld 128: the light was
// read as if every chunk had 64 - Ensk's came out as no number at all, a dark ground), and the static decals laid in the
// ground's own shader. Synthetic, runs everywhere. (The holes against the rocks of the real maps: docs/KNOWLEDGE.md.)
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), assert = require('assert'), WEB = path.join(__dirname, '..', 'web');
['mapbuild', 'mapbuild9', 'far-relief'].forEach((f) => require(path.join(WEB, 'playback', f + '.js')));
const MB = globalThis.MapBuild, FR = globalThis.BullbaFarRelief;
let passed = 0; const ok = (what, fn) => { fn(); passed++; console.log('ok - ' + what); };
const surface = (x, z) => 5 * Math.sin(x / 30) + 3 * Math.cos(z / 25);
// a map of 2 x 2 chunks with n cells each (n + 5 heights, two of them before the chunk), as terrain2/heights is read
function land(n, holes) {
  const list = [], map = {};
  for (let cx = -1; cx < 1; cx++) for (let cz = -1; cz < 1; cz++) {
    const w = n + 5, a = new Float64Array(w * w);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) a[j * w + i] = surface(cx * 100 + (i - 2) * 100 / n, cz * 100 + (j - 2) * 100 / n);
    const c = { cx, cz, a, w, h: w, holes: holes && cx === 0 && cz === 0 ? holes : null }; list.push(c); map[cx * 65536 + cz] = c;
  }
  return { list, map, n };
}
const bit = (u, q) => u[q >> 3] >> (q & 7) & 1;

ok('the light of a chunk with 32 or 128 heights is that of the same ground with 64', () => {
  const box = [-90, -90, 90, 90], R = [64, 32, 128].map((n) => MB.reliefOf(land(n), box));
  [1, 2].forEach((k) => { let worst = 0; for (let i = 0; i < R[0].length; i++) worst = Math.max(worst, Math.abs(R[k][i] - R[0][i])); assert(worst < 0.02, 'differs by ' + worst); });
});
(async function () {
  // 'hol\0', 64, 64, version 1, rows from the south, the west cell in the lowest bit: the cell 5 east, 9 north of the chunk's corner
  const body = Buffer.alloc(16 + 64 * 8); body.write('hol'); body.writeUInt32LE(64, 4); body.writeUInt32LE(64, 8); body.writeUInt32LE(1, 12); body[16 + 9 * 8] = 1 << 5; body[16 + 10 * 8] = 1 << 5;
  const H = await MB.readHoles(new Uint8Array(Buffer.concat([Buffer.from([0, 0x70, 0x69, 0x7a, 0, 0, 0, 0, 0, 0, 0, 0]), zlib.deflateSync(body)])), 'holes');
  const t = MB.buildTerrain(land(64, H), [-80, -80, 80, 80]), W = t.nx - 1, at = (x, z) => Math.floor((z - t.z0) / t.cell) * W + Math.floor((x - t.x0) / t.cell);
  ok('the ground lies on the game\'s lattice, an even line first, and its holes where the game has them', () => {
    assert.strictEqual(t.cell, 1.5625); assert(t.x0 % 3.125 === 0 && t.x0 <= -80 && t.x0 + W * t.cell >= 80);
    let worst = 0; for (let j = 0; j < t.nz; j++) for (let i = 0; i < t.nx; i++) worst = Math.max(worst, Math.abs(t.hmin + t.heights[j * t.nx + i] / 100 - surface(t.x0 + i * t.cell, t.z0 + j * t.cell)));
    assert(worst < 0.011, 'off by ' + worst);
    let n = 0; for (let q = 0; q < W * (t.nz - 1); q++) n += bit(t.holes, q);
    assert.strictEqual(n, 2); assert(bit(t.holes, at(5.5 * 1.5625, 9.5 * 1.5625)) && bit(t.holes, at(5.5 * 1.5625, 10.5 * 1.5625)));
  });
  // a square plate of a model over [x0, x1] x [z0, z1]
  const plate = (x0, z0, x1, z1, more) => Object.assign({ n: 1, m: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), pmin: [x0, 0, z0], prange: [x1 - x0, 1, z1 - z0], p: new Uint16Array([0, 0, 0, 65535, 0, 0, 65535, 0, 65535, 0, 0, 65535]), i: new Uint16Array([0, 1, 2, 0, 2, 3]), nv: 4, nt: 2 }, more);
  ok('a hole is left out only where a model that stays covers the whole of it', () => {
    const c = 1.5625, over9 = plate(5 * c - 1, 9 * c - 1, 6 * c + 1, 10 * c + 0.01), wide = plate(0, 0, 40, 40, { destructible: 'structure' });
    let r = MB.openHoles(t, [over9, wide]); assert.deepStrictEqual([r.cells, r.open], [2, 1]); assert(bit(r.holes, at(5.5 * c, 9.5 * c)));
    r = MB.openHoles(t, [wide]); assert.deepStrictEqual([r.cells, r.open, r.holes], [2, 0, null]);
  });
  ok('flat ground in fewer triangles: no crack, nothing twice, the hole exact, within a few centimetres', () => {
    // 300 x 200 cells: tiles that end short; half flat, half waves; a step at a tile's border
    const nx = 301, nz = 201, Q = new Float32Array(nx * nz), shade = new Float32Array(nx * nz).fill(1), holes = new Uint8Array(300 * 200 + 7 >> 3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Q[j * nx + i] = i < 100 ? 0 : i === 128 ? 2 : Math.sin(i / 9) * Math.cos(j / 7) * 3;
    [20 * 300 + 40, 20 * 300 + 41, 127 * 300 + 127, 128 * 300 + 128].forEach((q) => { holes[q >> 3] |= 1 << (q & 7); });
    const tile = FR.groundIndex(nx, nz, Q, shade, holes), edges = new Map(), B = FR.FLAT.tile; let area = 0, tris = 0, worst = 0;
    for (let tj = 0; tj < nz - 1; tj += B) for (let ti = 0; ti < nx - 1; ti += B) {
      const w = Math.min(B, nx - 1 - ti) + 1, I = tile(ti, tj);
      for (let f = 0; f < I.length; f += 3) {
        const P = [0, 1, 2].map((k) => [ti + I[f + k] % w, tj + Math.floor(I[f + k] / w)]), d = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]);
        assert(d < 0, 'a triangle turned over'); area -= d / 2; tris++;
        for (let k = 0; k < 3; k++) { const a = P[k], b = P[(k + 1) % 3], key = a + '|' + b; assert(!edges.has(key), 'an edge twice'); edges.set(key, 1); }
        for (let z = Math.min(P[0][1], P[1][1], P[2][1]); z <= Math.max(P[0][1], P[1][1], P[2][1]); z++) for (let x = Math.min(P[0][0], P[1][0], P[2][0]); x <= Math.max(P[0][0], P[1][0], P[2][0]); x++) {
          const u = ((x - P[0][0]) * (P[2][1] - P[0][1]) - (z - P[0][1]) * (P[2][0] - P[0][0])) / d, v = ((P[1][0] - P[0][0]) * (z - P[0][1]) - (P[1][1] - P[0][1]) * (x - P[0][0])) / d;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const h = P.map((q) => Q[q[1] * nx + q[0]]); worst = Math.max(worst, Math.abs(h[0] + u * (h[1] - h[0]) + v * (h[2] - h[0]) - Q[z * nx + x]));
        }
      }
    }
    assert.strictEqual(area, 300 * 200 - 4); assert(worst < 0.12, 'off by ' + worst); assert(tris < 300 * 200 * 2 * 0.8, tris + ' triangles');
    // an edge without its other side is the outer edge or a hole's
    const cellHole = (x, z) => x < 0 || z < 0 || x >= 300 || z >= 200 || bit(holes, z * 300 + x);
    edges.forEach((v, key) => {
      const [a, b] = key.split('|'); if (edges.has(b + '|' + a)) return;
      const [ax, az] = a.split(',').map(Number), [bx, bz] = b.split(',').map(Number);
      const lies = ax === bx ? cellHole(ax, Math.min(az, bz)) || cellHole(ax - 1, Math.min(az, bz)) : az === bz && (cellHole(Math.min(ax, bx), az) || cellHole(Math.min(ax, bx), az - 1));
      assert(lies, 'a crack at ' + key);
    });
  });

  // ---- the decals: a WGSD of one group of four records on flat ground, their textures 256 x 128
  const S = [131, 4], sec = Buffer.alloc(4 + 12 + S[0] * S[1]); sec.writeUInt32LE(1, 0); sec.writeUInt32LE(1, 4); sec.writeUInt32LE(S[1], 8); sec.writeUInt32LE(S[0], 12);
  // [x, z, hash, order, what it falls on, gameplay mask]: 8 x 4 m, its Y axis north, laid downward
  [[10, 10, 1, 5, 2, 1], [10, 10, 2, 9, 2, 1], [10, 10, 2, 99, 16, 1], [10, 10, 2, 99, 2, 2]].forEach((r, k) => {
    const p = 16 + k * S[0]; [8, 0, 0, 0, 0, 0, 4, 0, 0, -2, 0, 0, r[0], 0, r[1], 1].forEach((v, i) => sec.writeFloatLE(v, p + 9 + 4 * i));
    sec.writeUInt32LE(r[2], p + 73); sec.writeUInt32LE(r[3], p + 89); sec[p + 93] = r[4]; sec.writeFloatLE(1, p + 111); sec.writeFloatLE(1, p + 115); sec.writeUInt32LE(r[5], p + 119); sec.writeFloatLE(0.05, p + 127);
  });
  const dds = Buffer.alloc(128 + 256 * 128 * 2); dds.write('DDS '); dds.writeUInt32LE(128, 12); dds.writeUInt32LE(256, 16); dds.writeUInt32LE(9, 28); dds.write('DXT5', 84); dds[128] = 77;
  const names = ['a.dds', 'b.dds'], tail = Buffer.from(names.join('\0') + '\0'), bw = Buffer.alloc(8 + 24 + 4); bw.writeUInt32LE(12, 0); bw.writeUInt32LE(2, 4);
  names.forEach((s, i) => { bw.writeUInt32LE(i + 1, 8 + 12 * i); bw.writeUInt32LE(i * 6, 12 + 12 * i); bw.writeUInt32LE(5, 16 + 12 * i); }); bw.writeUInt32LE(tail.length, 32);
  const raw = new MB.Raw(); raw.manifest = { files: names.map((s, i) => ({ name: 'decals/' + i + '.dds', path: s })) };
  raw.bytes = { 'space.bin/WGSD': new Uint8Array(sec), 'space.bin/BWST': new Uint8Array(Buffer.concat([bw, tail])), 'decals/0.dds': new Uint8Array(dds), 'decals/1.dds': new Uint8Array(dds) };
  const flat = { x0: 0, z0: 0, cell: 1.5625, nx: 33, nz: 33, hmin: 0, heights: new Uint16Array(33 * 33) }, D = MB.groundDecals(raw, flat, 0);
  const texel = (i) => D.data.subarray(i * 4, i * 4 + 4), under = (x, z) => {   // what the shader looks up (playback.js decalFrag)
    const c = texel(Math.floor(z / D.c) * D.nx + Math.floor(x / D.c)), out = [];
    for (let k = 0; k < c[1]; k++) {
      const d = texel(c[0] + (k >> 2))[k & 3], q = [0, 1, 2].map((r) => { const v = texel(d + r); return v[0] * x + v[2] * z + v[3]; });
      if (Math.max(...q.map(Math.abs)) <= 0.5) out.push([texel(d + 3)[0], 0.5 + q[0], 0.5 - q[1]]);
    }
    return out;
  };
  ok('a decal lies on the ground within its box, the topmost first; not those of another gameplay nor those for objects alone', () => {
    assert.strictEqual(D.decals, 2); assert.deepStrictEqual([D.tex.size, D.tex.n, D.tex.levels.length, D.tex.levels[0].dxt5.length], [256, 2, 5, 2 * 256 * 256]);
    const hit = under(7, 11.5); assert.strictEqual(hit.length, 2); assert(Math.abs(hit[0][1] - 0.125) < 1e-6 && Math.abs(hit[0][2] - 0.125) < 1e-6);   // near its north-west corner: the picture's first pixels
    assert.notStrictEqual(hit[0][0], hit[1][0]); assert.strictEqual(under(5.9, 10).length, 0); assert.strictEqual(under(10, 12.1).length, 0);
    // a picture 256 x 128 repeats down its layer, half of which it takes
    assert.strictEqual(D.tex.levels[0].dxt5[0], 77); assert.strictEqual(D.tex.levels[0].dxt5[32 * 64 * 16], 77);
  });
  ok('both ground materials carry the decals: one declaration, one look-up, before the dimming beyond the border', () => {
    const src = fs.readFileSync(path.join(WEB, 'playback/playback.js'), 'utf8'), a = src.indexOf('  var DECAL_DECL ='), z = src.indexOf('  function g5Material(');
    const f = new Function('T', '$', src.slice(a, z) + 'return { decl: DECAL_DECL, frag: decalFrag("P5"), g5: G5_FRAG };')({ Vector3: class {}, Vector4: class {} }, () => ({}));
    assert.strictEqual(f.g5.split(f.frag).length, 2); assert(f.g5.indexOf(f.frag) < f.g5.indexOf('float dOut') && f.g5.indexOf('uGrain > 0.0') < f.g5.indexOf(f.frag));
    [f.decl, f.frag].forEach((s) => { assert.strictEqual(s.split('#ifdef').length, s.split('#endif').length); ['{}', '()', '[]'].forEach((p) => assert.strictEqual(s.split(p[0]).length, s.split(p[1]).length, p)); });
    (f.frag.match(/\bu[A-Z]\w+/g)).forEach((u) => assert(f.decl.includes(u), u + ' is not declared'));
    assert.strictEqual(src.split('sh.fragmentShader = DECAL_DECL +').length, 3); assert.strictEqual(src.split('haloU, decalU').length, 3);
  });
  console.log('# ' + passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
