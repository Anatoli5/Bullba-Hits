// 22.12.2026 (the user's Lakeville, his yes to "the mountains with the forest"): the flat tree cards of the far forest
// (content/Decor/hd_dec_UNI_014_OutTrees, 35 groups of 23 cards) partly hung over nothing - the game stands them on its own
// mountains (content/Outland/hd_out_EU_003_SwissMountains and _Cut, 8 models), which the page did not draw; 22 groups were
// left out with them. Before the change: 299 cards drawn whatever the far relief switch says, 56 of them with ground within
// 3 m of the foot (relief off).
// Here: Lakeville's own files (tests/fixtures-local/far-forest-2026-12-22, made by `node tests/test_far_forest.cjs --write
// [game folder]`, read only: the space, and of the models only the mountains and the cards) -> map-raw.js collects them as it
// does a map's -> mapbuild.js builds both extents -> every card the page draws, with the switch on (visual + backdrop) and off
// (visual alone), against the ground it draws then: the terrain grid, with the switch the relief (as the backdrop replaces
// it) and the mountains. A card's foot is the middle of its lower edge; it has ground when some lies no more than 3 m below.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), v8 = require('v8'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), WEB = process.env.BULLBA_WEB || path.join(ROOT, 'web'), ARENA = '07_lakeville';
const FIX = path.join(ROOT, 'tests', 'fixtures-local', 'far-forest-2026-12-22', 'lakeville.v8.gz');
const MR = require(path.join(WEB, 'playback/map-raw.js'));
require(path.join(WEB, 'playback/sky.js')); require(path.join(WEB, 'playback/mapbuild.js')); require(path.join(WEB, 'playback/mapbuild9.js'));
const MB = globalThis.MapBuild, REACH = 3;
const MODELS = /^content\/(outland\/hd_out_eu_003_swissmountains(_cut)?|outland\/hd_out_eu_001_seacliff_merge|decor\/hd_dec_uni_014_outtrees)\//;

// a package set of the fixture's members: `find`, `read`, `chunks` as map-raw.js Packs
function packs(F) {
  return { count: {}, recipe: {},
    async find(p) { const low = p.toLowerCase(), m = F.members[low]; return m ? { pkg: m.pkg, low, method: 0, csize: m.size, usize: m.size, crc: m.crc } : null; },
    async read(e, start, length) {
      start = start || 0; if (length == null) length = e.usize - start;
      const r = F.members[e.low].ranges.find((x) => x[0] <= start && start + length <= x[0] + x[1].length);
      if (!r) throw new Error('not in the fixture: ' + e.low + ' ' + start + ' ' + length);
      return r[1].subarray(start - r[0], start - r[0] + length);
    },
    async chunks() { return F.chunks; },
    async inflate(b) { return new Uint8Array(zlib.inflateRawSync(b)); } };
}
async function write(game) {
  const real = new MR.Packs(require('./parity/reader.cjs')(game)), F = { members: {}, chunks: await real.chunks(ARENA) }, bin = await real.find('spaces/' + ARENA + '/space.bin');
  const space = Buffer.from(await real.read(bin)).toString('latin1'), prims = new Set(space.match(/content\/[\w\/]+\.primitives/g).filter((p) => MODELS.test(p.toLowerCase()))), own = new Set();
  // the models' own files: whatever a collection of them alone looks up
  await MR.collectResources(new MR.Resources({ find: async (p) => { const e = await real.find(p); if (e) own.add(e.low); return e; }, read: (e, a, n) => real.read(e, a, n) },
    new MR.Parts(), false, null, MB.RESV), Array.from(prims).map((p) => [p, null]), [], () => {});
  const keep = (e, start, b) => { const m = F.members[e.low] = F.members[e.low] || { pkg: e.pkg, size: e.usize, crc: e.crc, ranges: [] }; if (!m.ranges.some((r) => r[0] <= start && start + b.length <= r[0] + r[1].length)) m.ranges.push([start, b.slice()]); };
  await MR.collect({}, ARENA, { warm: false, packs: { count: {}, recipe: {}, chunks: async () => F.chunks, inflate: (b) => real.inflate(b),
    async find(p) { const e = await real.find(p); if (!e || /^(content|vegetation|particles|system|objects)\//.test(e.low) && !own.has(e.low) && !/outland/.test(e.low)) return null; if (/^content\//.test(e.low)) keep(e, 0, await real.read(e)); return e; },
    async read(e, start, length) { const b = await real.read(e, start, length); keep(e, start || 0, b); return b; } } });
  fs.mkdirSync(path.dirname(FIX), { recursive: true }); fs.writeFileSync(FIX, zlib.gzipSync(v8.serialize(F)));
  console.log('wrote ' + FIX + ' ' + fs.statSync(FIX).size + ' B, ' + Object.keys(F.members).length + ' members');
}

// 22.12.2026 (the user on 1.69, screenshots of Lakeville's east edge: trees in the air, a smeared wall, a slope cut off): the
// cliff hd_out_EU_001_Seacliff_Merge (505 m) was left out as one of the outland's giants; these trees of the map stand on its
// ledges, 26-101 m over the terrain it hides (feet x, y, z measured in space.bin)
const LEDGE_TREES = [[398.1, 86.9, 136.6], [399.6, 91.4, 165.5], [444.2, 71, 61.3], [440.4, 75.3, 66.8], [411.8, 75.6, 65.7], [453.9, 43.8, 46.1], [445.7, 45.1, 40.5], [470.5, 81.6, 45.4], [419.3, 35.7, 41.2], [410.4, 143, 148.2], [412.3, 145.4, 143.8], [522.9, 89, 48.6]];

let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }

// a record's vertices in the world (game axes), one Float32Array per placement
function world(rec) {
  const out = [];
  for (let k = 0; k < rec.n; k++) {
    const m = rec.m.subarray(k * 12, k * 12 + 12), W = new Float32Array(rec.nv * 3);
    for (let v = 0; v < rec.nv; v++) {
      const p = [0, 1, 2].map((c) => rec.pmin[c] + rec.p[v * 3 + c] / 65535 * rec.prange[c]);
      for (let c = 0; c < 3; c++) W[v * 3 + c] = p[0] * m[c] + p[1] * m[3 + c] + p[2] * m[6 + c] + m[9 + c];
    }
    out.push(W);
  }
  return out;
}
// the cards of the OutTrees records: [foot x, y, z] (two triangles a card, in the model's order)
function cards(recs) {
  const out = [];
  recs.filter((r) => /outtrees/i.test(r.name)).forEach((rec) => world(rec).forEach((W) => {
    for (let q = 0; q < rec.i.length; q += 6) {
      const v = Array.from(new Set(rec.i.slice(q, q + 6))).map((i) => [W[i * 3], W[i * 3 + 1], W[i * 3 + 2]]).sort((a, b) => a[1] - b[1]);
      assert(v.length >= 4 && v.length <= 6, 'a card of ' + v.length + ' corners');
      const same = v.filter((p, i) => v.findIndex((o) => Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < 0.05) === i);
      assert.strictEqual(same.length, 4, 'a card of ' + same.length + ' corners');
      out.push([0, 1, 2].map((c) => (same[0][c] + same[1][c]) / 2));
    }
  }));
  return out;
}
// the highest point of the triangles [positions, indices] over (x, z), or -Infinity
function ground(soups) {
  const C = 50, cells = new Map();
  soups.forEach(([W, I]) => {
    for (let q = 0; q < I.length; q += 3) {
      const v = [I[q] * 3, I[q + 1] * 3, I[q + 2] * 3], x = v.map((a) => W[a]), z = v.map((a) => W[a + 2]), lim = (n) => Math.max(-60, Math.min(60, Math.floor(n / C)));
      for (let a = lim(Math.min(...x)); a <= lim(Math.max(...x)); a++) for (let b = lim(Math.min(...z)); b <= lim(Math.max(...z)); b++) { const k = a * 1000 + b; if (!cells.has(k)) cells.set(k, []); cells.get(k).push([W, v]); }
    }
  });
  return (x, z) => {
    let top = -Infinity;
    (cells.get(Math.floor(x / C) * 1000 + Math.floor(z / C)) || []).forEach(([W, [a, b, c]]) => {
      const bx = W[b] - W[a], bz = W[b + 2] - W[a + 2], cx = W[c] - W[a], cz = W[c + 2] - W[a + 2], D = bx * cz - cx * bz; if (!D) return;
      const X = x - W[a], Z = z - W[a + 2], s = (X * cz - cx * Z) / D, t = (bx * Z - X * bz) / D;
      if (s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6) top = Math.max(top, W[a + 1] * (1 - s - t) + W[b + 1] * s + W[c + 1] * t);
    });
    return top;
  };
}
function terrainAt(t) {
  const h = (i, j) => t.hmin + t.heights[j * t.nx + i] / 100;
  return (x, z) => {
    const a = (x - t.x0) / t.cell, b = (z - t.z0) / t.cell; if (a < 0 || b < 0 || a > t.nx - 1 || b > t.nz - 1) return -Infinity;
    const i = Math.min(t.nx - 2, Math.floor(a)), j = Math.min(t.nz - 2, Math.floor(b)), u = a - i, v = b - j;
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
}

// the page (playback.js buildBackdrop, withBackdrop) with the built record: what draws the mountains and the cards
function page(B, visual, atlas, content) {
  const T = require(path.join(WEB, 'vendor/three.min.js')), src = fs.readFileSync(path.join(WEB, 'playback/playback.js'), 'utf8').replace(/\r\n/g, '\n');
  require(path.join(WEB, 'playback/far-relief.js'));
  const part = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert(a >= 0 && b > a, from); return src.slice(a, b); }, fn = (n) => part('  function ' + n + '(', '\n  }') + '\n  }';
  const code = [fn('bytes'), part('  var f32 =', '  // u16 quantised'), fn('deq'), fn('bc1Texture'), fn('placementMatrix'), part('  var ATLAS_AT', '  function buildVisual('), fn('buildVisual'), fn('fitDepth')].join('\n');
  const P = new Function('T', 's3tc', 'CONTENT', 'BACK', "var renderer = { capabilities: { getMaxAnisotropy: () => 1 } }, info = { farTris: 0 }, visRecs = [], layers = { visual: new T.Group() }, farRoot = new T.Group(), farLayers = [{ mesh: {}, ext: [-5000, 0, -5000, 5000, 100, 5000] }], backdropMeshes = [], nearMeshes = [], groundUniforms = { uArena: { value: null } }, farOn = false, dirty = 0, root = farRoot, mapTop = null, skyMesh = null, skyOn = false, scene = { fog: { near: -1 } }, depthInfo, camera = new T.PerspectiveCamera(50, 1.5, 1, 1000), mapContent = CONTENT, mapData = { backdrop: BACK }, BullbaFarRelief = globalThis.BullbaFarRelief;" +
    "function shadowDirty() { dirty++; } var outsideU = { value: 1 }, MOD_SHADER = '';" +
    'function withCut() {} function withModules(m) { return m; }\n' + code + '\nreturn { buildBackdrop, buildVisual, backdropMeshes, nearMeshes, farRoot, visRecs, layers, info, draw: (on) => { farOn = on; fitDepth(); return dirty; } };')(T, true, content, B);
  ok('the page: every mesh in the far scene alone, hidden until the far relief is on, without shadows, known to nothing that picks', () => {
    P.buildBackdrop(B);
    assert.strictEqual(P.backdropMeshes.length, B.visual.length); assert.deepStrictEqual(P.farRoot.children, P.backdropMeshes); assert.strictEqual(P.visRecs.length, 0); assert.strictEqual(P.layers.visual.children.length, 0);
    P.backdropMeshes.forEach((m) => { assert(!m.visible && !m.castShadow && !m.receiveShadow, m.name); const e = m.userData.ext; assert(e.every(isFinite) && e[3] - e[0] > 100, m.name + ' ' + e); });
    console.log('# far scene: ' + P.info.farTris + ' triangles, ' + P.backdropMeshes.length + ' draws');
  });
  ok('the page: the mountains by the rock shader with its masks from an array of their own, or by the atlas; the cards cut out; dimmed as the relief', () => {
    const sh = (m) => { const s = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader }; m.material.onBeforeCompile(s); return s; };
    const kinds = new Set();
    P.backdropMeshes.forEach((m) => {
      const s = sh(m), tree = /OutTrees/.test(m.name), rock = /Huge|Mountain_02/.test(m.name); kinds.add(m.material.customProgramCacheKey());
      assert(s.fragmentShader.includes(globalThis.BullbaFarRelief.OUT_DIM) && /if \(dOut > 0\.0 && vOutDim > 0\.5\)/.test(s.fragmentShader) && !/iOut >/.test(s.vertexShader), m.name + ': the dimming');
      assert.strictEqual(/vOutDim > 1\.5\) discard/.test(s.fragmentShader), tree); assert.strictEqual(/tc\.a < 0\.5\) discard/.test(s.fragmentShader), tree); assert.strictEqual(m.material.side, T.DoubleSide);
      if (rock) { assert.strictEqual((s.fragmentShader.match(/texture\(uRockBig, vec3\(vUv2/g) || []).length, 3); assert(s.uniforms.uRockBig.value.image.width === 1024 && s.uniforms.uRockTex.value.image.width === 256); }
      else assert.strictEqual(s.uniforms.uTexel.value.x, 0.5 / B.atlas.w);
    });
    assert.deepStrictEqual(Array.from(kinds).sort(), ['atlas-cut-forest', 'atlas-mountains', 'rock-mountains']);
  });
  ok('the page: a giant\'s part over the map is drawn while the backdrop is not, and only then', () => {
    P.buildVisual(visual, atlas); const near = visual.map((r, i) => i).filter((i) => visual[i].near).map((i) => P.visRecs[i].mesh); assert(near.length > 0); assert.deepStrictEqual(P.nearMeshes, near);
    const seen = (L) => L.every((m) => m.visible) ? true : L.some((m) => m.visible) ? 'some' : false;
    P.draw(false); assert.strictEqual(seen(near), true); assert.strictEqual(seen(P.backdropMeshes), false);
    const d = P.draw(true); assert.strictEqual(seen(near), false); assert.strictEqual(seen(P.backdropMeshes), true); assert.strictEqual(P.draw(true), d, 'the shadows only on a change'); assert.strictEqual(P.draw(false), d + 1); assert.strictEqual(seen(near), true);
    assert(P.layers.visual.children.filter((m) => near.indexOf(m) < 0).every((m) => m.visible), 'the other objects always');
  });
}

// 22.12.2026 (the user: in both modes, on every map, the edge drawn right): the builder's own functions of the edge
const edge = (function () {
  const src = fs.readFileSync(path.join(WEB, 'playback/mapbuild9.js'), 'utf8').replace(/\r\n/g, '\n'), part = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert(i >= 0 && j > i, a); return src.slice(i, j); };
  return new Function('MB', 'f', 'rhe', 'ruinRow', part('  var GIANT =', '  // every product key a manifest can need') + part('  function quant32(', '\n  }') + '\n  }\n' + part('  function storedNormals(', '\n  }') + '\n  }\n' + part('  var UNIT =', '\n') + '\n' +
    part('  // the part of rec\'s placement k', '  // the records of V (visualModels\')') + part('  function key2(', '\n') .replace('pyRound(t[i * 16 + k], 2)', 't[i * 16 + k].toFixed(2)') + '\n' + part('  function physicalObjects(', '\n  }') + '\n  }\n' + part('  function farObjects(', '\n  }') + '\n  }\nreturn { placedBox, meetsBox, cutRec, around, physicalObjects, farObjects };')(MB, Math.fround, Math.round, () => false);
})();
// a space of models [own box, primitives path] placed at [model, x, z, scale]
function space(models, rows) {
  const t = new Float32Array(rows.length * 16); rows.forEach(([, x, z, k], n) => t.set([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, x, 0, z, 1], n * 16));
  return { st: new Map(models.map((m, i) => [i + 1, m[1]])), bsmo: { prim: models.map((m, i) => i + 1), havok: models.map(() => 0), box: Float32Array.from([].concat(...models.map((m) => m[0]))) },
    bsmi: { n: rows.length, t, vis: new Uint32Array(rows.length).fill(1), model: rows.map((r) => r[0]) } };
}
ok('a model belongs to the map when its placed box meets the map\'s, not when its origin does', () => {
  const S = space([[[-250, 0, -250, 250, 100, 250], 'content/a/cliff.primitives'], [[-5, 0, -5, 5, 5, 5], 'content/a/rock.primitives']], [[0, 500, 0, 1], [0, 811, 0, 1], [1, 559, 0, 1], [1, 564, 0, 1], [1, 566, 0, 1]]), box = [-560, -560, 560, 560];
  assert.deepStrictEqual(Array.from(edge.physicalObjects(S, 0, box).values()).map((o) => o.t[12]), [500, 559, 564]);
  assert.deepStrictEqual(edge.placedBox([-1, 0, -2, 1, 3, 2], [0, 0, 2, 0, 0, 1, 0, 0, -1, 0, 0, 0, 10, 20, 30, 1]), [8, 20, 28, 12, 23, 32], 'turned and scaled');
  S.bsmo.box = new Float32Array(0); assert.deepStrictEqual(Array.from(edge.physicalObjects(S, 0, box).values()).map((o) => o.t[12]), [500, 559], 'without boxes (a scenario\'s models): by the origin');
});
ok('the backdrop: giants running past the map\'s pass, what is over 100 m wholly beyond, the far forest; nothing past the far relief', () => {
  const S = space([[[-250, 0, -250, 250, 100, 250], 'content/a/cliff.primitives'], [[-60, 0, -60, 60, 50, 60], 'content/a/crag.primitives'], [[-5, 0, -5, 5, 5, 5], 'content/a/rock.primitives'], [[-5, 0, -5, 5, 5, 5], 'content/Decor/hd_dec_UNI_014_OutTrees/normal/lod0/x.primitives']],
    [[0, 500, 0, 1], [0, 511, 0, 1], [0, 2000, 0, 1], [0, 9000, 0, 1], [0, 600, 0, 0.5], [0, 640, 0, 0.5], [1, 540, 0, 1], [1, 900, 0, 1], [2, 900, 0, 1], [3, 0, 0, 1]]);
  assert.deepStrictEqual(Array.from(edge.farObjects(S, 0, [-560, -560, 560, 560], [-5000, -5000, 5000, 5000], 200).values()).map((o) => o.t[12]), [511, 2000, 640, 900, 0]);   // 640: 250 m wide, meets the map, ends 205 m past it
});
ok('a model cut at the edge: nothing beyond it, the whole of it inside, two parts along the border', () => {
  // a slope 100 m square rising in x, placed mirrored; its two triangles by quant16
  const rec = { n: 1, nv: 4, nt: 2, pmin: [-50, 0, -50], prange: [100, 100, 100], p: Uint16Array.from([0, 0, 0, 65535, 65535, 0, 65535, 65535, 65535, 0, 0, 65535]), uv: Uint16Array.from([0, 0, 65535, 0, 65535, 65535, 0, 65535]), tile: new Uint8Array(4), i: Uint16Array.from([0, 2, 1, 0, 3, 2]), runs: [[0, 0]], m: Float32Array.from([-1, 0, 0, 0, 1, 0, 0, 0, 1, 100, 0, 0]) };
  const area = (r) => { const W = world(r)[0]; let s = 0, up = true; for (let q = 0; q < r.i.length; q += 3) { const [a, b, c] = [0, 1, 2].map((k) => r.i[q + k] * 3), n = (W[b + 2] - W[a + 2]) * (W[c] - W[a]) - (W[b] - W[a]) * (W[c + 2] - W[a + 2]); s += Math.abs(n) / 2; up = up && n > 0; } return [Math.round(s), up]; };
  const box = [-120, -40, 120, 200], arena = [-80, -20, 80, 100], near = edge.cutRec(rec, 0, [arena], false), rim = edge.cutRec(rec, 0, edge.around(box, arena), true);
  assert.deepStrictEqual(area(near), [30 * 70, true]); assert.deepStrictEqual(area(rim), [70 * 90 - 30 * 70, true]); assert(!near.out && rim.out[0] === 1);
  [near, rim].forEach((r) => { const W = world(r)[0]; for (let v = 0; v < r.nv; v++) { assert(W[v * 3] <= 120.01 && W[v * 3 + 2] >= -40.01); assert(Math.abs(W[v * 3 + 1] - (150 - W[v * 3])) < 0.01, 'on the slope'); assert(Math.abs(r.uv[v * 2] / 65535 - (150 - W[v * 3]) / 100) < 1e-3, 'its texture stays in place'); assert(r.nrm[v * 3] > 0 && r.nrm[v * 3 + 1] > 0, 'its normal'); } });
  assert.strictEqual(edge.cutRec(rec, 0, [[200, 0, 300, 100]], false), null);
});
(async function () {
  if (process.argv.includes('--write')) { await write(process.argv[process.argv.indexOf('--write') + 1] || 'C:/Games/World_of_Tanks_NA'); process.exit(0); }
  ok('one rule of the edge in the mod\'s copy, the page\'s and the builder', () => {
    const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'), py = read('mod/local_armor_inspector/map_raw.py'), raw = read('web/playback/map-raw.js'), b9 = read('web/playback/mapbuild9.js');
    const part = (s) => { const a = s.indexOf('  var GIANT ='); return s.slice(a, s.indexOf('  function isForest', a)); };
    assert(part(raw).length > 500); assert.strictEqual(part(b9), part(raw));
    assert(raw.includes("var GIANT = 400, BEYOND = 100, PASS = 200, FOREST = 'content/decor/hd_dec_uni_014_outtrees/';") && py.includes("GIANT, BEYOND, PASS, FOREST = 400, 100, 200, 'content/decor/hd_dec_uni_014_outtrees/'"));
    assert(raw.includes("BACKDROP_TEX = 1024, BACKDROP_ROCK = 256, BACKDROP_MASK = 1024, BACKDROP_OWN = 'content/outland/'") && py.includes("BACKDROP_TEX, BACKDROP_ROCK, BACKDROP_MASK, BACKDROP_OWN = 1024, 256, 1024, 'content/outland/'"));
  });
  if (!fs.existsSync(FIX)) { console.log('SKIP Lakeville\'s files are not on this machine (node tests/test_far_forest.cjs --write makes them)'); return; }
  const F = v8.deserialize(zlib.gunzipSync(fs.readFileSync(FIX))), set = await MR.collect({}, ARENA, { warm: false, packs: packs(F) });
  let red = 0, last = null;
  for (const extent of ['chunks', 'border']) {
    const raw = new MB.Raw(), cache = new Map(); raw.manifest = set.manifest; raw.bytes = Object.assign({}, set.bytes);
    const o = await MB.build(raw, { gameplay: 'ctf', extent, maxTexture: 4096, cache: { get: (k) => cache.get(k), put: (k, v) => cache.set(k, v) } });
    const A = o.arena, B = o.map.backdrop, terr = terrainAt(A.terrain), pos = (r, n) => [B && B[n] ? B[n].pos : r.pos, r.idx];
    const mountains = [].concat.apply([], (B ? B.visual : []).filter((r) => /swissmountain/i.test(r.name)).map((r) => world(r).map((W) => [W, r.i])));
    const far = ground([pos(A.far, 'far'), pos(A.far.ring, 'ring')].concat(mountains));
    const off = cards(o.map.visual), on = off.concat(B ? cards(B.visual) : []);
    const bare = (list, tops) => list.map((c) => c[1] - Math.max.apply(null, tops.map((t) => t(c[0], c[2])))).filter((d) => d > REACH);
    last = () => page(B, o.map.visual, o.map.atlas, [A.terrain.x0, 0, A.terrain.z0, -A.terrain.x0, 200, -A.terrain.z0]);
    if (B && extent === 'chunks') {   // the page's second time: what it holds is not copied again, and the same backdrop comes of it
      const again = await MR.collect({}, ARENA, { warm: false, packs: packs(F), resv: MB.RESV, held: Array.from(cache.keys()).map((k) => MB.fnv(k)) }), r2 = new MB.Raw(); r2.manifest = again.manifest; r2.bytes = Object.assign({}, again.bytes);
      const o2 = await MB.build(r2, { gameplay: 'ctf', extent, maxTexture: 4096, cache: { get: (k) => cache.get(k), put: (k) => assert.fail('built again: ' + k) } });
      ok('the mountains\' colour (1024 px) held is not copied again, and the same backdrop comes of it', () => {
        const colour = (s) => s.manifest.res.filter((e) => /swissmountain_01_am\.dds$/.test(e.path) && /hd_out_eu_003_swissmountains/.test(e.path));
        assert(colour(set).length && colour(set).every((e) => !e.held && e.slice === 1024), JSON.stringify(colour(set))); assert(colour(again).every((e) => e.held));
        assert.deepStrictEqual(o2.map.backdrop, B);
      });
    }
    const offBare = bare(off, [terr]), onBare = bare(on, [terr, far]);
    console.log('# ' + extent + ': switch on ' + on.length + ' cards, ' + (on.length - onBare.length) + ' with ground, ' + onBare.length + ' without (' + onBare.map((d) => d.toFixed(0)).sort((a, b) => a - b).join(' ') +
      ' m); off ' + off.length + ' cards, ' + offBare.length + ' without ground; mountains ' + mountains.length);
    const check = (what, fn) => { try { ok(extent + ': ' + what, fn); } catch (e) { red++; console.log('not ok - ' + extent + ': ' + what + '\n  ' + e.message.split('\n')[0]); } };
    check('switch on: the 805 cards and the 8 mountains are drawn', () => { assert.strictEqual(on.length, 805); assert.strictEqual(mountains.length, 8); });
    check('switch on: no drawn card is without ground, but the few the game itself sets above it (none by more than 15 m)', () => { assert(onBare.length <= 34, onBare.length + ' cards'); assert(onBare.every((d) => d < 15), String(Math.max(...onBare))); });
    // off (the user: with the surroundings off the edge is to be right too): its parts within the 60 m rim, the switch being off they are the ones drawn
    check('the cliff at the east edge is drawn, and the trees on its ledges have it under their feet', () => {
      const cliff = o.map.visual.filter((r) => /seacliff_merge/i.test(r.name)); assert.strictEqual(cliff.length, extent === 'chunks' ? 1 : 2, 'the cliff is not drawn'); assert(cliff.every((r) => r.n === 1 && (extent === 'chunks' ? !r.near : r.near)));
      const stood = LEDGE_TREES.filter(([x]) => extent === 'chunks' || x <= 460);   // the playable border is at 400 m
      if (extent === 'border') cliff.forEach((r) => { const W = world(r)[0]; for (let v = 0; v < W.length; v += 3) assert(W[v] <= 460.01, 'cut at the rim'); });
      const soups = cliff.map((r) => [world(r)[0], r.i]);
      // the cliff's surfaces straight under or over a foot and 1.5 m beside it (a trunk at a ledge's rim): one within REACH under it, or up to 10 m over it (the game sinks one trunk 6 m into the rock)
      const off = (x, z, y) => {
        let best = Infinity;   // metres from the foot down to the surface; under 0: the rock covers the foot
        for (const [W, I] of soups) for (let q = 0; q < I.length; q += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => I[q + k] * 3), bx = W[b] - W[a], bz = W[b + 2] - W[a + 2], cx = W[c] - W[a], cz = W[c + 2] - W[a + 2], D = bx * cz - cx * bz; if (!D) continue;
          const X = x - W[a], Z = z - W[a + 2], u = (X * cz - cx * Z) / D, v = (bx * Z - X * bz) / D;
          if (u >= 0 && v >= 0 && u + v <= 1) { const g = y - (W[a + 1] * (1 - u - v) + W[b + 1] * u + W[c + 1] * v); if (Math.abs(g) < Math.abs(best)) best = g; }
        }
        return best;
      };
      const gaps = stood.map(([x, y, z]) => [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].map(([a, b]) => off(x + a, z + b, y)).sort((a, b) => Math.abs(a) - Math.abs(b))[0]);
      console.log('# from the feet to the cliff: ' + gaps.map((g) => g.toFixed(1)).join(' ') + ' m'); const hung = stood.filter((_, k) => !(gaps[k] <= REACH && gaps[k] >= -10));
      assert.deepStrictEqual(hung, []); assert(stood.every(([x, y, z]) => y - terr(x, z) > 25), 'the terrain alone does not hold them');
    });
    check('switch off: every drawn card stands on the terrain', () => { assert.strictEqual(offBare.length, 0); assert(off.length > 0 || extent === 'border', 'none drawn'); });
  }
  if (last) last();
  console.log('# ' + passed + ' passed, ' + red + ' failed'); process.exit(red ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
