// 21.12.2026 (the user on build 1.64, Bullba Replays as the desktop program, his replay of 21.12 02:50 on Paris,
// Surroundings on): over the south part of Paris the ground was plain black with a sharp straight border, the north part
// coloured. The ground's colour is the game's global_am.dds, a 4096 x 4096 picture stretched over the whole chunk
// extent. Paris (112_eiffel_tower_ctf) is the only battle map whose chunks are not a square: 10 x 12 chunks, 1000 m
// west-east and 1200 m north-south, so one pixel is 0.244 m along x and 0.293 m along z (measured: the Seine's bed in
// the heights, z 375..520, lies under the picture's sandy band only with 1200 m over 4096 rows). mapbuild.js
// globalMap took one pixel size for both axes from the width, so the rows it asked for ran past the picture's 4096
// rows south of z = 700 - 1000 = -300: blocks outside the picture stay zero - black - and the north was misplaced.
// Here: a synthetic non-square map (always) and the user's Paris (tests/fixtures-local/paris-black-ground-2026-12-21,
// made by `node tests/test_map_global_aspect.cjs --write [game folder]` from his client's 112_eiffel_tower_ctf.pkg).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), FIX = path.join(ROOT, 'tests', 'fixtures-local', 'paris-black-ground-2026-12-21');
['mapbuild.js', 'mapbuild9.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'playback', f), 'utf8'), { filename: f }));
const MB = globalThis.MapBuild;

if (process.argv.includes('--write')) {   // the fixture from the client's package (read only)
  const game = process.argv[process.argv.indexOf('--write') + 1] || 'C:/Games/World_of_Tanks_NA';
  const pkg = fs.readFileSync(path.join(game, 'res/packages/112_eiffel_tower_ctf.pkg'));
  let e = pkg.length - 22; while (pkg.readUInt32LE(e) !== 0x06054b50) e--;   // the zip's central directory
  const n = pkg.readUInt16LE(e + 10), entries = {};
  for (let i = 0, p = pkg.readUInt32LE(e + 16); i < n; i++) {
    const nl = pkg.readUInt16LE(p + 28), xl = pkg.readUInt16LE(p + 30), cl = pkg.readUInt16LE(p + 32), name = pkg.toString('latin1', p + 46, p + 46 + nl);
    entries[name] = { method: pkg.readUInt16LE(p + 10), size: pkg.readUInt32LE(p + 20), off: pkg.readUInt32LE(p + 42) };
    p += 46 + nl + xl + cl;
  }
  const read = name => { const x = entries[name], d = x.off + 30 + pkg.readUInt16LE(x.off + 26) + pkg.readUInt16LE(x.off + 28), z = pkg.subarray(d, d + x.size);
    return x.method === 0 ? z : zlib.inflateRawSync(z); };
  const sp = 'spaces/112_eiffel_tower_ctf/', bin = read(sp + 'space.bin'), secs = bin.readUInt32LE(20);
  let bwt2 = null;
  for (let i = 0; i < secs; i++) { const q = 24 + 24 * i; if (bin.toString('latin1', q, q + 4) === 'BWT2') { const o = Number(bin.readBigUInt64LE(q + 8)), l = Number(bin.readBigUInt64LE(q + 16)); bwt2 = bin.subarray(o, o + l); } }
  const chunks = Object.keys(entries).filter(k => /^spaces\/112_eiffel_tower_ctf\/[0-9a-f]{8}o\.cdata_processed$/i.test(k)).map(k => k.slice(sp.length, sp.length + 8).toLowerCase());
  fs.mkdirSync(FIX, { recursive: true });
  fs.writeFileSync(path.join(FIX, 'global_am.dds'), read(sp + 'global_AM.dds'));
  fs.writeFileSync(path.join(FIX, 'BWT2.bin'), bwt2);
  fs.writeFileSync(path.join(FIX, 'chunks.json'), JSON.stringify(chunks));
  console.log('wrote ' + FIX + ': global_am.dds, BWT2.bin, ' + chunks.length + ' chunk names');
  process.exit(0);
}

let passed = 0, failed = 0;
function ok(what, fn) { try { fn(); passed++; console.log('ok - ' + what); } catch (e) { failed++; console.log('not ok - ' + what + ': ' + e.message.split('\n')[0]); } }
// a raw set holding global_am.dds and the chunk names (their heights are not read by globalMap)
function rawOf(dds, chunks, bwt2) {
  const raw = new MB.Raw();
  raw.bytes['global_am.dds'] = dds;
  chunks.forEach(c => { raw.bytes['chunk/' + c + '/heights'] = new Uint8Array(0); });
  if (bwt2) raw.bytes['space.bin/BWT2'] = bwt2;
  return raw;
}
const pz = g => g.pz || g.px;   // the z pixel size; before the fix there was only px
// blocks of level 0 under the world box `b` whose colour half is zero (outside the picture: black)
function blackUnder(g, b) {
  const L = g.bc1[0], bw = L.w >> 2, bh = L.h >> 2, u = L.bc1;
  let black = 0, all = 0;
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    const x = g.x0 + (i + 0.5) * 4 * g.px, z = g.z0 + (j + 0.5) * 4 * pz(g);
    if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
    all++; const o = (j * bw + i) * 8; if (!(u[o] | u[o + 1] | u[o + 2] | u[o + 3])) black++;
  }
  return { black, all };
}
function covers(g, b) { return g.x0 <= b[0] + 1e-6 && g.x0 + g.w * g.px >= b[2] - 1e-6 && g.z0 <= b[1] + 1e-6 && g.z0 + g.h * pz(g) >= b[3] - 1e-6; }

// ---- synthetic: 10 x 12 chunks (x -5..4, z -5..6 as Paris), a 64 x 64 DXT5 whose block row r (north first) has the
// colour c0 = r + 1 (blue bits), so a block's colour names the picture row it came from
(function () {
  const S = 64, nb = S / 4, mips = 3, sizes = [];
  for (let l = 0, s = S; l < mips; l++, s >>= 1) sizes.push(s);
  const total = 128 + sizes.reduce((a, s) => a + (s / 4) * (s / 4) * 16, 0), dds = new Uint8Array(total), dv = new DataView(dds.buffer);
  dds.set([68, 68, 83, 32]); dv.setUint32(12, S, true); dv.setUint32(16, S, true); dv.setUint32(28, mips, true); dds.set([68, 88, 84, 53], 84);
  let p = 128;
  sizes.forEach(s => { const b = s / 4; for (let r = 0; r < b; r++) for (let c = 0; c < b; c++, p += 16) { dv.setUint16(p + 8, Math.floor(r * nb / b) + 1, true); } });
  const chunks = []; for (let x = -5; x <= 4; x++) for (let z = -5; z <= 6; z++) chunks.push(((x & 0xffff).toString(16).padStart(4, '0') + (z & 0xffff).toString(16).padStart(4, '0')));
  const raw = rawOf(dds, chunks), ext = MB.chunkBox(raw), box = [-440, -440, 340, 540];
  assert.deepStrictEqual(ext, [-500, -500, 500, 700]);
  const g = MB.globalMap(raw, { files: [] }, ext, box, 'synthetic').glob;
  ok('synthetic 1000 x 1200 m map: the colour map covers the built box', () => assert.ok(covers(g, box), JSON.stringify({ x0: g.x0, z0: g.z0, w: g.w, h: g.h, px: g.px, pz: g.pz })));
  ok('synthetic 1000 x 1200 m map: no black block under the built box', () => { const r = blackUnder(g, box); assert.strictEqual(r.black, 0, r.black + ' of ' + r.all + ' blocks black'); });
  ok('synthetic 1000 x 1200 m map: a place takes the picture row of its own z (1200 m over the picture\'s rows)', () => {
    const L = g.bc1[0], bw = L.w >> 2;
    [-410, -95, 10, 240, 490].forEach(z => {
      const j = Math.floor((z - g.z0) / (4 * pz(g))), i = Math.floor((0 - g.x0) / (4 * g.px)), o = (j * bw + i) * 8;
      const row = (L.bc1[o] | L.bc1[o + 1] << 8) - 1, want = Math.floor((700 - z) / 1200 * nb);
      assert.strictEqual(row, want, 'z ' + z + ': picture block row ' + row + ', want ' + want);
    });
  });
})();

// ---- the user's Paris
if (!['global_am.dds', 'BWT2.bin', 'chunks.json'].every(f => fs.existsSync(path.join(FIX, f)))) {
  console.log('SKIP Paris: the fixture is not on this machine (node tests/test_map_global_aspect.cjs --write makes it)');
} else {
  const raw = rawOf(new Uint8Array(fs.readFileSync(path.join(FIX, 'global_am.dds'))), JSON.parse(fs.readFileSync(path.join(FIX, 'chunks.json'), 'utf8')), new Uint8Array(fs.readFileSync(path.join(FIX, 'BWT2.bin'))));
  const ext = MB.chunkBox(raw), bb = MB.bwt2(raw.get('space.bin/BWT2')), box = MB.extentBox(raw, bb), g = MB.globalMap(raw, { files: [] }, ext, box, '112_eiffel_tower_ctf').glob;
  const r = blackUnder(g, bb);
  console.log('# Paris: chunks ' + ext.join(' ') + ', playable box ' + bb.map(Math.round).join(' ') + ', colour map ' + g.w + ' x ' + g.h + ' px, px ' + g.px.toFixed(4) + ' pz ' + pz(g).toFixed(4) + ', black blocks under the playable box ' + r.black + ' of ' + r.all);
  ok('Paris: the colour map covers the built box', () => assert.ok(covers(g, box)));
  ok('Paris: no black block under the playable box', () => assert.strictEqual(r.black, 0, r.black + ' of ' + r.all + ' blocks black'));
  ok('Paris: 1200 m of z over the picture\'s 4096 rows', () => assert.ok(Math.abs(pz(g) - 1200 / 4096) < 1e-9, 'pz ' + pz(g)));
}
console.log('# ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
