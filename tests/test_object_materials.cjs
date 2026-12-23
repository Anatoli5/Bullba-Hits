// 22.12.2026 (the audit of the map's rules, outputs/map-rules-audit-2026-12-22): walls of tiles (PBS_tiled, PBS_tiled_global) were
// drawn with one of their three tiles, without the blend mask, tints and colour texture; what the game marks double-sided was
// drawn from one side. Now the tiles go through the rocks' shader (mapbuild9.js Rocks.tiled, playback.js withRock), group by
// group (rec.runs), and a double-sided group has a material of both sides.
// Here: a ruined town house of Himmelsdorf (atlas, tiled and two-sided tiled groups) and an Icelandic rock of Graf Zeppelin (PBS_tiled_global with a
// global and a colour texture) from the game's packages (tests/fixtures-local/object-materials-2026-12-22, made by
// `node tests/test_object_materials.cjs --write [game folder]`, read only) -> map-raw.js -> mapbuild9.js -> playback.js in node: the shader's text
// is put together, not compiled.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), FIX = path.join(ROOT, 'tests', 'fixtures-local', 'object-materials-2026-12-22');
const MR = require('../web/playback/map-raw.js');
require('../web/playback/mapbuild.js'); require('../web/playback/mapbuild9.js');
const MB = globalThis.MapBuild;
const HOUSE = 'content/Buildings/hd_bld_EU_016_Tohouse/normal/lod0/hd_bld_EU_016_Tohouse_crash_02.primitives', ROCK = 'content/Environment/hd_env_UNI_190_IcelandicRock/normal/lod0/hd_env_UNI_190_IcelandicRock_07.primitives';
const OBJECTS = [[HOUSE, null], [ROCK, null]];

function packs(files) {
  return {
    async find(p) { const low = p.toLowerCase(), f = await files(low); return f ? { pkg: 'x.pkg', low, method: 0, csize: f.length, usize: f.length, crc: MB.fnv(low) } : null; },
    async read(e, start, length) { const f = await files(e.low); start = start || 0; return f.subarray(start, length == null ? undefined : start + length); }
  };
}
async function collected(pk) {
  const parts = new MR.Parts(), R = new MR.Resources(pk, parts, false, [], MB.RESV, null, null, {});
  await MR.collectResources(R, OBJECTS, [], () => {});
  parts.flush();
  const raw = new MB.Raw();
  raw.manifest = { res: Array.from(R.entries.values()).filter(Boolean), own: R.own }; raw.bytes = parts.bytes;
  return raw;
}
const objects = () => new Map(OBJECTS.map((o, i) => [o[0], { k0: o[0], havok: null, t: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 30, 0, 0, 1] }]));
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }

(async function () {
  if (process.argv.includes('--write')) {
    const game = process.argv[process.argv.indexOf('--write') + 1] || 'C:/Games/World_of_Tanks_NA', real = new MR.Packs(require('./parity/reader.cjs')(game)), kept = new Map();
    const files = async (low) => { if (!kept.has(low)) { const e = await real.find(low); kept.set(low, e ? (await real.read(e)).slice() : null); } return kept.get(low); };
    await collected(packs(files));
    kept.forEach((b, low) => { if (!b || !/^content\//.test(low)) return; const f = path.join(FIX, low); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); console.log('wrote ' + low + ' ' + b.length + ' B'); });
    process.exit(0);
  }
  if (!fs.existsSync(FIX)) { console.log('SKIP the objects are not on this machine (node tests/test_object_materials.cjs --write makes them)'); return; }
  const files = async (low) => { const f = path.join(FIX, low); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
  const raw = await collected(packs(files)), cache = new Map(), V = MB.objectModels(raw, objects(), 4096, { get: (k) => cache.get(k), put: (k, v) => cache.set(k, v) });
  const R = V.atlas.rocks, rec = (k) => V.recs[V.index.get(k)[0]], house = rec(HOUSE), rock = rec(ROCK);
  const uses = (r) => Array.from(new Set(r.i)).reduce((s, v) => s.add(r.rock.mat[v]), new Set());
  ok('the house: its groups by their materials - the atlas, the tiles, the tiles from both sides; the rock by the tiles alone', () => {
    assert.deepStrictEqual(house.runs.map((r) => r[0]), [1, 3, 4]); assert.deepStrictEqual(rock.runs, [[3, 0]]);
    assert.strictEqual(house.runs[0][1], 0); house.runs.forEach((r, i) => assert(r[1] % 3 === 0 && r[1] < (i < 2 ? house.runs[i + 1][1] : house.i.length)));
  });
  ok('a tiled wall: three tiles and a mask of its own; the tiles 128 px, the masks 256', () => {
    house.runs.slice(1).forEach((run, i) => {
      const end = i ? house.i.length : house.runs[2][1];
      for (let q = run[1]; q < end; q++) { const m = R.mats[house.rock.mat[house.i[q]]]; assert(Math.min(m[0], m[1], m[2], m[4]) >= 0 && m[31] === 1, JSON.stringify(m)); }
    });
    assert(Array.from(uses(house)).some((i) => new Set(R.mats[i].slice(0, 3)).size === 3));
    assert.deepStrictEqual([R.size, R.big.size, R.mats[0].length], [128, 256, 32]);
    assert(R.layers.every((n) => !/_(gmm|bm|msk)\.dds$/i.test(n)), R.layers.join(' '));
  });
  ok('PBS_tiled_global: its global and its colour texture, shading by brightness, no tints', () => uses(rock).forEach((i) => {
    const m = R.mats[i]; assert(m[5] >= 0 && m[23] >= 0 && m[27] === 1, JSON.stringify(m)); assert.deepStrictEqual(m.slice(8, 11).concat(m.slice(20, 23)), [1, 1, 1, 1, 1, 1]);
  }));
  const T = require('../web/vendor/three.min.js'), src = fs.readFileSync(path.join(ROOT, 'web', 'playback', 'playback.js'), 'utf8').replace(/\r\n/g, '\n');
  const part = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert(a >= 0 && b > a, from); return src.slice(a, b); }, fn = (n) => part('  function ' + n + '(', '\n  }') + '\n  }';
  const code = [fn('bytes'), part('  var f32 =', '  // u16 quantised'), fn('deq'), fn('bc1Texture'), fn('placementMatrix'), part('  var ATLAS_AT', '  // 22.12: the materials of a map\'s backdrop'), fn('rockTexture'), fn('visualMesh'), fn('buildVisual')].join('\n');
  const page = new Function('T', 's3tc', "var renderer = { capabilities: { getMaxAnisotropy: () => 1 } }, info = {}, visRecs = [], nearMeshes = [], layers = { visual: new T.Group() }, outsideU = { value: 1 }, MOD_SHADER = '', atlasTexel = { value: new T.Vector2() }, rockTex = null;" +
    'function withCut() {} function withModules(m) { return m; }\n' + code + '\nreturn { buildVisual, visRecs };')(T, true);
  page.buildVisual(V.recs, V.atlas);
  const mesh = page.visRecs[V.recs.indexOf(house)].mesh, shader = (m) => { const s = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(s); return s; };
  ok('the page: a draw per kind of material, the two-sided ones from both sides, the other from one', () => {
    assert.deepStrictEqual(mesh.material.map((m) => m.side), [T.DoubleSide, T.FrontSide, T.DoubleSide]); assert.deepStrictEqual(mesh.material.map((m) => m.customProgramCacheKey()), ['atlas', 'rock', 'rock']);
    const g = mesh.geometry; assert.strictEqual(g.groups.reduce((s, x) => { assert.strictEqual(x.start, s); return s + x.count; }, 0), g.index.count);
  });
  ok('the page: a two-sided wall casts its shadow as a one-sided one', () => assert.deepStrictEqual(mesh.material.map((m) => m.shadowSide), [T.BackSide, null, T.BackSide]));
  ok('the page: a material\'s numbers read from a texture, a row each, as they were built; the masks from the second array', () => {
    const s = shader(mesh.material[1]), u = s.uniforms, M = u.uRockM.value.image;
    assert.deepStrictEqual([M.width, M.height], [8, R.mats.length]); R.mats.forEach((m, i) => m.forEach((x, k) => assert.strictEqual(M.data[i * 32 + k], Math.fround(x))));
    assert.deepStrictEqual([u.uRockTex.value.image.width, u.uRockBig.value.image.width], [128, 256]);
    assert.strictEqual(s.fragmentShader.match(/texture\(uRockBig, vec3\(vUv2/g).length, 3); assert(s.fragmentShader.indexOf('varying float vRockMat') < s.fragmentShader.indexOf('int(vRockMat'));
    const o = (s.fragmentShader.match(/[{(]/g) || []).length, c = (s.fragmentShader.match(/[})]/g) || []).length; assert.strictEqual(o, c, 'brackets');
  });
  // the finer level near the camera (rec.fine, playback.js splitFine): `near` metres of Settings > object detail, the camera at x
  const N = V.recs.filter((r) => r.fine), HN = 6, many = Object.assign({}, house, { n: HN, m: Float32Array.from([].concat(...Array.from({ length: HN }, (_, k) => [1, 0, 0, 0, 1, 0, 0, 0, 1, k * 100, 0, 0]))) });
  ok('the house has a finer level: more triangles, its own runs, the same materials\' table and no placements of its own', () => {
    assert(N.includes(house)); const F = house.fine; assert(F.nt > 1.25 * house.nt && F.nt <= 3200, F.nt + ' over ' + house.nt);
    assert(F.runs.length > 1 && F.m === undefined && F.n === undefined && Math.max(...F.rock.mat) < R.mats.length);
  });
  ok('the page: near placements by the finer mesh with their states, the usual one leaves them out but casts for them; a step before one goes back', () => {
    const P = new Function('T', 's3tc', "var renderer = { capabilities: { getMaxAnisotropy: () => 1 } }, info = {}, visRecs = [], nearMeshes = [], layers = { visual: new T.Group() }, outsideU = { value: 1 }, MOD_SHADER = '', atlasTexel = { value: new T.Vector2() }, rockTex = null, camGame = new T.Vector3(), tmpV = new T.Vector3(), box = { 'rng-detail': { value: '100' }, 'detail-v': {} }, $ = function (id) { return box[id]; };" +
      'function withCut() {} function withModules(m) { return m; }\n' + code + '\n' + fn('plantFeet') + '\n' + fn('groupSide') + '\n' + part('  var fineStale', '  // the visual instance of a collision') + '\nreturn { buildVisual, visRecs, splitFine, visTouched, setDetail, box, at: (x) => camGame.set(x, 0, 0), layers, visMats: () => visMats };')(T, true);
    P.buildVisual([many], V.atlas); const e = P.visRecs[0], left = () => Array.from(e.near).map((x, k) => (x ? k : -1)).filter((k) => k >= 0).join();
    P.splitFine(); const reach = e.reach; assert(reach > 3 && reach < 40, 'reach ' + reach);
    assert.strictEqual(left(), '0,1'); assert.strictEqual(e.fine.mesh.count, 2); assert(e.fine.mesh.visible && !e.fine.mesh.castShadow && e.mesh.castShadow && e.mesh.count === HN);
    e.dead[1] = 5; e.gone[1] = 2; P.visTouched(e); P.splitFine(); assert.deepStrictEqual([e.fine.dead[1], e.fine.gone[1], e.fine.mesh.instanceMatrix.array[16 + 12]], [5, 2, 100]);
    P.at(200 + 100 + reach - 1); P.splitFine(); assert.strictEqual(left(), '2,3,4'); assert.deepStrictEqual([e.fine.dead[0], e.fine.mesh.instanceMatrix.array[12]], [0, 200]);
    P.at(200 + 100 + reach + 4); P.splitFine(); assert(left().startsWith('2,3,4'), 'kept within the band: ' + left()); P.at(200 + 100 + reach + 8); P.splitFine(); assert(left().startsWith('3,4'), left());
    P.box['rng-detail'].value = '0'; P.setDetail(); P.splitFine(); assert.strictEqual(P.box['detail-v'].textContent, 'off'); assert.strictEqual(left(), ''); assert(!e.fine.mesh.visible && e.fine.mesh.count === 0);
    P.visMats().forEach((m) => assert(/if \(iNear > 0\.5\)/.test(shader(m).vertexShader)));
    const d = { uniforms: {}, vertexShader: T.ShaderLib.depth.vertexShader, fragmentShader: T.ShaderLib.depth.fragmentShader }; if (e.mesh.customDepthMaterial.onBeforeCompile) e.mesh.customDepthMaterial.onBeforeCompile(d); assert(!/iNear >/.test(d.vertexShader));
  });
  ok('textures read for materials that were all turned down make no rock record (Himmelsdorf did not open: the page had an empty table)', () => {
    const r = { vecs: [], out: () => ({ mats: [] }) }; assert.strictEqual(MB.packedRocks(r), null); r.vecs.push([]); assert(MB.packedRocks(r)); assert(V.atlas.rocks.mats.length > 0);
  });
  ok('every product the build reads is among the keys the page reads for it', () => { const keys = new Set(MB.productKeys(raw.manifest)); cache.forEach((v, k) => assert(keys.has(k), k)); });
  console.log('# ' + passed + ' passed');
}()).catch((e) => { console.error(e); process.exit(1); });
