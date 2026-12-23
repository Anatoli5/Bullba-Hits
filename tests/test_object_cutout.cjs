// 22.12.2026 (the user's screenshot of build 1.68, Lakeville): on the hillside beyond the play area dozens of trees stand
// as dark opaque boards with a faint tree in them, beside normal 3D trees. They are an object model, not vegetation:
// content/Decor/hd_dec_UNI_014_OutTrees (_01, _02: 23 flat cards each, one LOD). Its material asks for the alpha test
// (alphaTestEnable, alphaReference 128), and the opacity is the RED channel of its normal map - the colour texture (DXT1)
// is opaque everywhere, padded around the leaves. The builder read neither the setting nor the mask: the share of a card
// drawn was 1.00 on every atlas level; the mask passes 0.41 of it.
// Two more objects: hd_env_UNI_063_Container (Lost City), whose colour texture is DXT5, and hd_env_EU_028_Flowerpot_12
// (Lakeville), a model with opaque and cut groups.
// Here: the objects' files from the game's packages (tests/fixtures-local/object-cutout-2026-12-22, made by
// `node tests/test_object_cutout.cjs --write [game folder]`, read only) -> map-raw.js collects them as it does a map's ->
// mapbuild9.js builds them -> each cut group's triangles sampled over each atlas level as the page samples them (bilinear
// alpha tested at 0.5). Part 1, always: the block rewriting on synthetic blocks.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), FIX = path.join(ROOT, 'tests', 'fixtures-local', 'object-cutout-2026-12-22');
const MR = require('../web/playback/map-raw.js');
require('../web/playback/mapbuild.js'); require('../web/playback/mapbuild9.js');
const MB = globalThis.MapBuild;
const TREES = ['content/Decor/hd_dec_UNI_014_OutTrees/normal/lod0/hd_dec_UNI_014_OutTrees_01.primitives', 'content/Decor/hd_dec_UNI_014_OutTrees/normal/lod0/hd_dec_UNI_014_OutTrees_02.primitives'];
const BOX = 'content/Environment/hd_env_UNI_063_Container/normal/lod0/hd_env_UNI_063_Container.primitives';
const POT = 'content/Environment/hd_env_EU_028_Flowerpot/normal/lod0/hd_env_EU_028_Flowerpot_12.primitives';
const PRIMS = TREES.concat(BOX, POT);

// a package set of plain files: find / read as map-raw.js Packs
function packs(files, seen) {
  return {
    async find(p) { const low = p.toLowerCase(), f = await files(low); if (f && seen) seen.set(low, f); return f ? { pkg: 'x.pkg', low, method: 0, csize: f.length, usize: f.length, crc: MB.fnv(low) } : null; },
    async read(e, start, length) { const f = await files(e.low); start = start || 0; return f.subarray(start, length == null ? undefined : start + length); }
  };
}
async function collected(pk, prims, held) {
  const parts = new MR.Parts(), R = new MR.Resources(pk, parts, false, held, MB.RESV);
  await MR.collectResources(R, prims.map((p) => [p, null]), [], () => {});
  parts.flush();
  const raw = new MB.Raw();
  raw.manifest = { res: Array.from(R.entries.values()).filter(Boolean) }; raw.bytes = parts.bytes;
  return raw;
}
const at = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const objects = (prims) => new Map(prims.map((p, i) => [p, { k0: p, t: at(i * 10) }]));

let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }

// a level's alpha, texel by texel
function alphas(l) {
  const a = new Uint8Array(l.w * l.h), b = l.bc1;
  for (let by = 0, p = 0; by < l.h >> 2; by++) for (let bx = 0; bx < l.w >> 2; bx++, p += 8) {
    const three = (b[p] | b[p + 1] << 8) <= (b[p + 2] | b[p + 3] << 8), bits = (b[p + 4] | b[p + 5] << 8 | b[p + 6] << 16 | b[p + 7] << 24) >>> 0;
    for (let t = 0; t < 16; t++) a[(by * 4 + (t >> 2)) * l.w + bx * 4 + (t & 3)] = three && ((bits >>> (2 * t)) & 3) === 3 ? 0 : 1;
  }
  return { w: l.w, h: l.h, a };
}
// the share of the triangles' area drawn on each atlas level: rec.i from `from` to `to`, as playback.js withAtlas samples
function drawn(rec, atlas, levels, from, to) {
  const W = atlas.w, H = atlas.h, sum = levels.map(() => 0); let all = 0;
  for (let q = from; q < to; q += 3) {
    const T = [0, 1, 2].map((k) => { const v = rec.i[q + k]; return [rec.umin[0] + rec.uv[v * 2] / 65535 * rec.urange[0], rec.umin[1] + rec.uv[v * 2 + 1] / 65535 * rec.urange[1]]; });
    const r = rec.rects[rec.tile[rec.i[q]]], dx = [T[1][0] - T[0][0], T[2][0] - T[0][0]], dy = [T[1][1] - T[0][1], T[2][1] - T[0][1]];
    const area = Math.abs(dx[0] * dy[1] - dx[1] * dy[0]) / 2 * r[2] * W * r[3] * H, n = Math.max(1, Math.min(60, Math.ceil(Math.sqrt(area)))), w = area / (n * (n + 1) / 2);
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      const s = (i + 1 / 3) / n, t = (j + 1 / 3) / n, u = T[0][0] + s * dx[0] + t * dx[1], v = T[0][1] + s * dy[0] + t * dy[1];
      const X = r[0] + 0.5 / W + (u - Math.floor(u)) * (r[2] - 1 / W), Y = r[1] + 0.5 / H + (v - Math.floor(v)) * (r[3] - 1 / H);
      all += w;
      levels.forEach((l, k) => {
        const x = X * l.w - 0.5, y = Y * l.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        const g = (a, b) => l.a[Math.max(0, Math.min(l.h - 1, b)) * l.w + Math.max(0, Math.min(l.w - 1, a))];
        if ((g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy >= 0.5) sum[k] += w;
      });
    }
  }
  return sum.map((s) => s / all);
}
const show = (a) => a.map((x) => x.toFixed(2)).join(' ');

(async function () {
  if (process.argv.includes('--write')) {
    const game = process.argv[process.argv.indexOf('--write') + 1] || 'C:/Games/World_of_Tanks_NA', real = new MR.Packs(require('./parity/reader.cjs')(game)), kept = new Map();
    const files = async (low) => { if (!kept.has(low)) { const e = await real.find(low); kept.set(low, e ? (await real.read(e)).slice() : null); } return kept.get(low); };
    await collected(packs(files), PRIMS);
    kept.forEach((b, low) => { if (!b || !/^content\//.test(low)) return; const f = path.join(FIX, low); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); console.log('wrote ' + f + ' ' + b.length + ' B'); });
    process.exit(0);
  }

  // ---- part 1: synthetic blocks
  const lv = (b, w) => ({ size: w, w, h: w, bw: w >> 2, bh: w >> 2, b: Uint8Array.from(b) });
  const four = [0xff, 0xff, 0x00, 0x00, 0x1b, 0x1b, 0x1b, 0x1b];   // 4-colour, white over black: each row 3 2 1 0
  const red = (f) => ({ w: 4, h: 4, a: Uint8Array.from({ length: 16 }, (_, i) => f(i)) });
  const idx = (b, t) => (b[4 + (t >> 2)] >> (2 * (t & 3))) & 3, mode3 = (b) => (b[0] | b[1] << 8) <= (b[2] | b[3] << 8);
  ok('a block with nothing cut stays as it was', () => assert.deepStrictEqual(Array.from(MB.cutLevels([lv(four, 4)], red(() => 255), 128)[0].b), four));
  ok('a block cut in part: 3-colour mode, the cut texels transparent, the rest at their ends and the middle', () => {
    const b = MB.cutLevels([lv(four, 4)], red((i) => i < 4 ? 0 : 255), 128)[0].b;
    assert(mode3(b)); assert.deepStrictEqual([0, 1, 2, 3].map((t) => idx(b, t)), [3, 3, 3, 3]);
    assert.deepStrictEqual([4, 5, 6, 7].map((t) => idx(b, t)), [2, 2, 0, 1]);   // the ends swapped: black is colour 0 now
    assert.deepStrictEqual([b[0] | b[1] << 8, b[2] | b[3] << 8], [0, 0xffff]);
  });
  ok('a 3-colour block\'s own black is not transparent where the mask keeps it', () => {
    const b = MB.cutLevels([lv([0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], 4)], red((i) => i ? 255 : 0), 128)[0].b;
    assert.strictEqual(idx(b, 0), 3); for (let t = 1; t < 16; t++) assert.notStrictEqual(idx(b, t), 3);
  });
  ok('a smaller level keeps the first level\'s share where averages alone would drop it (a quarter kept, spread out)', () => {
    const R = { w: 16, h: 16, a: Uint8Array.from({ length: 256 }, (_, i) => (i & 1) + (i >> 4 & 1) === 0 ? 200 - (i >> 6) * 8 - (i & 15) : 0) };
    const L = MB.cutLevels([lv(new Array(128).fill(0), 16), lv(new Array(32).fill(0), 8)], R, 128)[1], n = Array.from({ length: 4 }, (_, k) => L.b.subarray(k * 8, k * 8 + 8)).reduce((s, b) => s + Array.from({ length: 16 }, (_, t) => mode3(b) && idx(b, t) === 3 ? 0 : 1).reduce((x, y) => x + y), 0);
    assert.strictEqual(n, 16, n + ' of 64 kept');
  });

  // ---- part 2: his trees
  if (!fs.existsSync(FIX)) { console.log('SKIP the objects are not on this machine (node tests/test_object_cutout.cjs --write makes them)'); console.log('# ' + passed + ' passed'); return; }
  const files = async (low) => { const f = path.join(FIX, low); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
  const raw = await collected(packs(files), PRIMS), cache = new Map();
  ok('the raw set holds the normal map of the cards (their mask), from 512 px down', () => {
    const e = raw.resEntry('content/decor/hd_dec_uni_014_outtrees/hd_dec_uni_014_outtrees_anm.dds');
    assert(e && !e.held && e.size > 0, 'no normal map in the set');
  });
  const V = MB.objectModels(raw, objects(PRIMS), 4096, { get: (k) => cache.get(k), put: (k, v) => cache.set(k, v) }), levels = V.atlas.levels.map(alphas);
  const rec = (n) => V.recs.filter((r) => r.name.toLowerCase() === n.toLowerCase())[0];
  const cutAt = (r) => { const x = r.runs[r.runs.length - 1]; return x[0] === 2 ? x[1] : null; };   // the cut groups' first index: the last run
  ok('both tree models are cut out whole', () => ['hd_dec_UNI_014_OutTrees_01', 'hd_dec_UNI_014_OutTrees_02'].forEach((n) => assert.strictEqual(cutAt(rec(n)), 0, n)));
  ok('the share of a card drawn: the mask\'s 0.41 on every atlas level (1.00 before), neither thinning out nor filling up', () => {
    ['hd_dec_UNI_014_OutTrees_01', 'hd_dec_UNI_014_OutTrees_02'].forEach((n) => {
      const r = rec(n), s = drawn(r, V.atlas, levels, cutAt(r) || 0, r.i.length);
      console.log('# ' + n + ': ' + show(s));
      s.forEach((x) => assert(x > 0.37 && x < 0.45, show(s)));
    });
  });
  ok('a DXT5 colour (the container): cut by its mask, 0.97 of it drawn, on every level', () => {
    const r = rec('hd_env_UNI_063_Container'), s = drawn(r, V.atlas, levels, cutAt(r), r.i.length);
    console.log('# container: cut from ' + cutAt(r) + ' of ' + r.i.length + ', ' + show(s));
    s.forEach((x) => assert(x > 0.95 && x < 0.99, show(s)));
  });
  ok('the flower pot: its opaque groups first and opaque on every level, its flowers cut', () => {
    const r = rec('hd_env_EU_028_Flowerpot_12'); assert(cutAt(r) > 0 && cutAt(r) < r.i.length, 'cut from ' + cutAt(r) + ' of ' + r.i.length);
    const whole = drawn(r, V.atlas, levels, 0, cutAt(r)), cut = drawn(r, V.atlas, levels, cutAt(r), r.i.length);
    console.log('# flower pot: whole ' + show(whole) + '; cut ' + show(cut));
    whole.forEach((x) => assert(x > 0.999, show(whole))); cut.slice(0, 4).forEach((x) => assert(x < 0.6 && Math.abs(x - cut[0]) < 0.08, show(cut)));
  });
  const digest = Array.from(cache.keys());
  const again = await collected(packs(files), PRIMS, digest.map((k) => MB.fnv(k)));
  ok('with the builder\'s products held, no texture is copied again, and the build makes the same map', () => {
    again.manifest.res.filter((e) => /\.dds$/.test(e.path)).forEach((e) => assert(e.held, e.path));
    assert.deepStrictEqual(MB.objectModels(again, objects(PRIMS), 4096, { get: (k) => cache.get(k), put: () => assert.fail('built again') }).atlas, V.atlas);
  });

  // ---- part 3: the page (playback.js withAtlas, buildVisual) with these records: which material draws what
  const T = require('../web/vendor/three.min.js'), src = fs.readFileSync(path.join(ROOT, 'web', 'playback', 'playback.js'), 'utf8');
  const part = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert(a >= 0 && b > a, from); return src.slice(a, b); };
  const code = [part('  function bytes(b64)', '\n  }') + '\n  }', part('  var f32 =', '  // u16 quantised'), part('  function deq(', '\n  }') + '\n  }',
    part('  function bc1Texture(', '\n  }') + '\n  }', part('  function placementMatrix(', '\n  }') + '\n  }', part('  var ATLAS_AT', '  // round 11: rocks and cliffs'), part('  function visualMesh(', '\n  }') + '\n  }', part('  function buildVisual(', '\n  }') + '\n  }'].join('\n');
  const page = new Function('T', 's3tc', "var renderer = { capabilities: { getMaxAnisotropy: () => 1 } }, info = {}, visRecs = [], layers = { visual: new T.Group() }, outsideU = { value: 1 }, MOD_SHADER = '', atlasTexel = { value: new T.Vector2() };" +
    'function withCut() {} function withModules(m) { m.modules = true; return m; }\n' + code + '\nreturn { buildVisual, visRecs, info };')(T, true);
  ok('the page: cut groups by a two-sided material that leaves the transparent texels out, their shadow too; the rest as before', () => {
    page.buildVisual(V.recs, V.atlas);
    const mesh = (n) => page.visRecs[V.recs.indexOf(rec(n))].mesh, tree = mesh('hd_dec_UNI_014_OutTrees_01'), pot = mesh('hd_env_EU_028_Flowerpot_12'), at = cutAt(rec('hd_env_EU_028_Flowerpot_12'));
    assert.strictEqual(tree.material.side, T.DoubleSide); assert.strictEqual(tree.material.map.format, T.RGBA_S3TC_DXT1_Format);
    assert.deepStrictEqual(pot.geometry.groups.map((g) => [g.start, g.count, g.materialIndex]), [[0, at, 0], [at, pot.geometry.index.count - at, 1]]);
    assert.strictEqual(pot.material[1], tree.material); assert.strictEqual(pot.material[0].side, T.FrontSide);
    const shader = (m, lib) => { const sh = { uniforms: {}, vertexShader: T.ShaderLib[lib].vertexShader, fragmentShader: T.ShaderLib[lib].fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };
    assert(/if \(tc\.a < 0\.5\) discard;/.test(shader(tree.material, 'lambert'))); assert(!/discard/.test(shader(pot.material[0], 'lambert')));
    assert.strictEqual(tree.customDepthMaterial, pot.customDepthMaterial); assert(/vRect\.w < 0\.0\)[^}]*discard/.test(shader(pot.customDepthMaterial, 'depth')));
    assert.strictEqual(new Set([tree.material, pot.material[0], pot.customDepthMaterial].map((m) => m.customProgramCacheKey())).size, 3);
    const I = pot.geometry.index.array, R = pot.geometry.attributes.aRect; I.forEach((v, i) => assert.strictEqual(R.getW(v) < 0, i >= at));
  });
  console.log('# ' + passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
