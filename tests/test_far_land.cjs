// 22.12.2026, the far land finer (outputs/far-relief-look-2026-12-22): what is new in it, beside test_far_backdrop.cjs (the relief's
// mesh, the shader of its ground) and test_far_forest.cjs (the mountains).
//  1. THE DEFECT: 13 maps have 9-15 ground tiles on their far land and were painted with wrong ones - the tile map's
//     indices were read as 3 bits, they are 4 (weight in the low byte, then the leading tile, then the other one);
//  2. the fog numbers: each map's own from environment.xml (before: Prokhorovka's on all but one), in the game's formula;
//     the look "game"; the page's fog chunk put together with them (text only: no WebGL here);
//  3. the far forest on Prokhorovka from the game's packages, read only (skipped without the client).
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), CLIENT = 'C:/Games/World_of_Tanks_NA';
const MR = require('../web/playback/map-raw.js');
['sky', 'mapbuild', 'mapbuild9', 'far-relief'].forEach((f) => require('../web/playback/' + f + '.js'));
const MB = globalThis.MapBuild, S = globalThis.BullbaSky, FR = globalThis.BullbaFarRelief;
const js = fs.readFileSync(path.join(ROOT, 'web/playback/playback.js'), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
async function ok(what, fn) { await fn(); passed++; console.log('ok - ' + what); }
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, what + ': ' + a + ' / ' + b);

function png16(w, h, v) {   // 16-bit grey, unfiltered rows; the checksums are not read
  const rows = Buffer.alloc(h * (1 + w * 2)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) rows.writeUInt16BE(v[j * w + i], j * (1 + w * 2) + 1 + i * 2);
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 16;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}
// the game's own words of its shader (report.md, "The game's atmosphere"): powers of 2
function gameFog(g, c, p) {
  const w = p.map((v, i) => v - c[i]), d = Math.hypot(...w), fd = w[1] * g.F, K = g.D * Math.pow(2, -g.F * (c[1] - g.H)), q = Math.abs(fd) > 1e-9 ? K * (1 - Math.pow(2, -fd)) / fd : K * Math.LN2;
  return 1 - Math.pow(2, -Math.max(d - g.S, 0) * q);
}

(async () => {
  await ok('a tile map with tiles past the eighth is painted with those tiles', async () => {
    const mean = Array.from({ length: 16 }, (_, i) => [i * 16, 255 - i * 16, i]), raw = new MB.Raw(), px = [0x21FF, 0x9AFF, 0xF880, 0x08FF];
    raw.manifest = { files: [{ name: 'outland/tile_0.png', path: 'x', box: [-1, 0, -1, 1, 1, 1] }] }; raw.bytes = { 'outland/tile_0.png': png16(2, 2, px) };
    const t = await MB.tileMap(raw, 0, { mean, lin: [] }), C = FR.baked(t), at = (i) => Array.from(C.subarray(i * 4, i * 4 + 3));
    assert.deepStrictEqual([at(0), at(1), at(3)], [mean[1], mean[10], mean[8]], 'texels wholly of tile 1, 10 and 8');
    const w = 128 / 255; at(2).forEach((v, c) => near(v, mean[8][c] * w + mean[15][c] * (1 - w), 1, 'half tile 8, half tile 15'));
  });

  const G = { D: 0.0012, H: 50, F: 0.005, S: 25, color: [0.4, 0.6, 1], glow: [1, 0.8, 0.5], glowS: 100, glowE: 6, lo: 0.03, hi: 0.45 }, ar = [-500, -500, 500, 500];
  await ok('the map\'s own fog numbers in the page\'s haze = the game\'s formula, up and down, level, inside the start distance', () => {
    const E = S.gameHaze(G);
    [[[0, 60, 0], [900, 20, 300]], [[0, 20, 0], [400, 300, 0]], [[-400, 90, 10], [2000, 90, 10]], [[0, 60, 0], [10, 55, 0]], [[0, 700, 0], [300, 0, 300]]].forEach(([c, p]) =>
      near(1 - Math.exp(-S.hazeOD(E, ar, c, p.map((v, i) => v - c[i]), true)), gameFog(G, c, p), 2e-3, 'from ' + c + ' to ' + p));
    // against black a dense haze is held at the old strength (Himmelsdorf went dark), a thin one and any under a sky stay
    { const D = { D: 0.004, H: 0, F: 0.003, S: 0, k: 1 }, hid = (E, k) => 1 - Math.exp(-S.hazeOD(E, ar, [0, 80, 0], [500, -60, 0], true, k)); assert(hid(D, 1) > 0.4 && Math.abs(hid(D, S.hazeOnBlack(D, 20)) - 0.13) < 0.002); assert.strictEqual(S.hazeOnBlack(Object.assign({}, D, { D: 1e-5 }), 20), 1); }
    assert.strictEqual(S.hazeOD(S.gameHaze(null), ar, [0, 0, 0], [900, 0, 0], true), 0, 'a map without the numbers: no haze, none invented');
    assert.ok(/E = BullbaSky\.gameHaze\(mapData\.fog\)/.test(js) && /fog: A\.fog \|\| null/.test(js) && !/HAZE_ENV/.test(js), 'the page takes them from the map');
  });
  await ok('the look "game": chosen, kept, drawn; the default look stays the default; the sliders\' and a file\'s looks do not turn it on', () => {
    const R = S.looks(), U = S.uniforms();
    assert.notStrictEqual(R.drawn(), S.GAME_LOOK); assert.deepStrictEqual(R.pick(S.GAME), { list: false, redraw: true });
    assert.strictEqual(R.drawn(), S.GAME_LOOK); assert.strictEqual(R.wanted(), S.GAME);
    S.setLook(U, S.GAME_LOOK, { on: true, sky: null }); assert.strictEqual(U.uSfX.value[3], 1);
    S.setLook(U, S.GAME_LOOK, { on: false, sky: null }); assert.strictEqual(U.uSfX.value[3], 0, 'off with the surroundings');
    S.setLook(U, S.fileLook(S.DEFAULT_LOOK), { on: true, sky: null }); assert.strictEqual(U.uSfX.value[3], 0);
    R.pick(''); assert.deepStrictEqual(R.drawn(), S.fileLook(S.DEFAULT_LOOK));
  });
  await ok('the fog chunk with and without a map\'s numbers: every name declared before its use, brackets closed, numbers as floats', () => {
    [G, null].forEach((g) => {
      const s = S.LOOK_GLSL + '\n' + S.FOG_GLSL({ ar, y0: 0, E: S.gameHaze(g), game: g, band: [0.5, 0.6, 0.7] });
      ['()', '{}', '[]'].forEach((b) => assert.strictEqual(s.split(b[0]).length, s.split(b[1]).length, b));
      assert.ok(!/undefined|NaN|Infinity/.test(s));
      ['sfGameCol', 'sfGameGlow', 'sfGame', 'hazeOD', 'sfSky', 'sfAt'].forEach((n) => {
        const def = s.search(new RegExp('(float|vec3|vec4) ' + n + '\\(')); assert.ok(def >= 0, n);
        assert.ok(s.search(new RegExp('\\b' + n + '\\(')) >= def, n + ' used before its definition'); assert.strictEqual((s.match(new RegExp('(float|vec3|vec4) ' + n + '\\(', 'g')) || []).length, 1, n + ' once');
      });
      assert.strictEqual((s.match(/uniform[^;]*\buSfSun\b[^;]*;/g) || []).length, 1);
    });
    assert.ok(/uSfX\.w > 0\.5 \) col = sfGame\( mix\( col, a\.yzw, a\.x \), c, w \);/.test(js) && /FOG_U\.uSfSun/.test(js));
  });
  // 24.12, the user: the game's fog for the distance, our own close by
  await ok('game + near fog: the game\'s fog over layers of ours, thick just beyond the border, gone farther out, in the game\'s colour', () => {
    const R = S.looks(), U = S.uniforms(); R.pick(S.NEAR); assert.strictEqual(R.wanted(), S.NEAR);
    const o = S.setLook(U, R.drawn(), { on: true, sky: null });
    assert.ok(o.game && o.fog && U.uSfX.value[3] === 1 && U.uSfX.value[2] === 2 && U.uSfX.value[0] > 0, 'both at once');
    S.setLook(U, R.drawn(), { on: false, sky: null }); assert.ok(U.uSfX.value[3] === 0 && U.uSfX.value[0] === 0, 'both off with the surroundings');
    const F = S.lookFog(R.drawn()), at = (d) => S.fogAt({ ar, y0: 0 }, [500 + d, 0, 0], F).total;
    assert.ok(at(-10) === 0 && at(150) > 0.6 && at(600) > 0.5 && at(5000) === 0 && at(20000) === 0, 'none on the map, none far out');
    // no ring of clear ground between the two, also under the thinnest fog of the game's maps (Prokhorovka's)
    const thin = S.gameHaze({ D: 0.0004, H: 1, F: 0.004, S: 100 }), hid = [200, 600, 1000, 1500, 2000, 3000, 4000, 5000, 8000].map((d) => 1 - (1 - at(d)) * Math.exp(-S.hazeOD(thin, ar, [500, 60, 0], [d, -60, 0], true)));
    assert.ok(Math.min(...hid) > 0.5, hid.map((v) => v.toFixed(2)).join(' '));
    S.setLook(U, S.GAME_LOOK, { on: true, sky: null }); assert.ok(U.uSfX.value[2] === 0 && U.uSfX.value[0] === 0, 'the look game itself as it was');
    const col = S.gameColours(G, [0.5, 0.6, 0.7]).color.map((v) => { const t = String(+v); return t; }).join(', ');
    assert.ok(S.FOG_GLSL({ ar, y0: 0, E: S.gameHaze(G), game: G, band: [0.5, 0.6, 0.7] }).indexOf('hz = uSfX.w > 0.5 ? vec3( ' + col + ' ) : lookHor(') > 0, 'a layer without a tint: the game\'s fog\'s colour');
  });

  if (!fs.existsSync(path.join(CLIENT, 'res/packages/05_prohorovka.pkg'))) { console.log('SKIP the far forest: no client in ' + CLIENT); console.log('# ' + passed + ' passed'); return; }
  const pk = new MR.Packs(require('./parity/reader.cjs')(CLIENT)), set = await MR.collect({}, '05_prohorovka', { warm: false, packs: pk }), raw = new MB.Raw();
  raw.manifest = set.manifest; raw.bytes = set.bytes;
  const again = async (total) => { const O = MB.farFlora; let got; MB.farFlora = (r, A, RU, t) => got = O(r, A, RU, total || t); try { const M = await MB.build(raw, { gameplay: 'ctf', minimapFit: false, cache: null }); return { F: got, M }; } finally { MB.farFlora = O; } };
  const one = await again(), F = one.F, A = one.M.arena, B = one.M.map.backdrop, each = (f, D) => (D || F).models.forEach((m) => { for (let i = 0; i < m.at.a.length; i += 8) f(m.at.a.subarray(i, i + 8), m); });
  await ok('the far forest on Prokhorovka: thousands of trees and houses, none on the map\'s own ground or in water, each on the relief as drawn', () => {
    let n = 0, worst = 0; const own = A.glob.extent, wet = MB.waterBodies(raw), P = (B && B.far ? B.far.pos : A.far.pos), I = A.far.idx, cells = new Map();
    for (let q = 0; q < I.length; q += 3) {
      const v = [0, 1, 2].map((k) => I[q + k] * 3), x = v.map((a) => P[a]), z = v.map((a) => P[a + 2]);
      for (let a = Math.floor(Math.min(...x) / 60); a <= Math.floor(Math.max(...x) / 60); a++) for (let b = Math.floor(Math.min(...z) / 60); b <= Math.floor(Math.max(...z) / 60); b++) { const k = a * 1000 + b; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(v); }
    }
    each((a, m) => {
      n++;
      assert.ok(!(a[0] > own[0] && a[0] < own[2] && a[2] > own[1] && a[2] < own[3]), 'on the map at ' + a[0] + ', ' + a[2]);
      assert.ok(!wet.some((w) => a[0] > w.x0 && a[0] < w.x1 && a[2] > w.z0 && a[2] < w.z1 && a[1] < w.y), 'in water');
      if (!m.off || n % 7) return;
      const y = (cells.get(Math.floor(a[0] / 60) * 1000 + Math.floor(a[2] / 60)) || []).map((v) => {
        const [i, j, k] = v, D = (P[j] - P[i]) * (P[k + 2] - P[i + 2]) - (P[k] - P[i]) * (P[j + 2] - P[i + 2]), s = ((a[0] - P[i]) * (P[k + 2] - P[i + 2]) - (P[k] - P[i]) * (a[2] - P[i + 2])) / D, t = ((P[j] - P[i]) * (a[2] - P[i + 2]) - (a[0] - P[i]) * (P[j + 2] - P[i + 2])) / D;
        return s >= -1e-4 && t >= -1e-4 && s + t <= 1.0002 ? P[i + 1] + s * (P[j + 1] - P[i + 1]) + t * (P[k + 1] - P[i + 1]) : NaN;
      }).filter((v) => v === v);
      assert.ok(y.length, 'no relief under ' + a[0] + ', ' + a[2]); worst = Math.max(worst, Math.min(...y.map((v) => Math.abs(v - a[1]))));
    });
    assert.ok(n > 3000 && worst < 0.1, n + ' placed, feet off the ground by ' + worst); assert.strictEqual(F.asked, F.tris);
    assert.ok(F.models.some((m) => m.off) && F.models.some((m) => !m.off), 'trees (cards turned to the camera) and houses');
    F.models.forEach((m) => assert.strictEqual(m.at.n.reduce((s, v) => s + v), m.at.a.length / 8, 'the quarters are the whole'));
    console.log('# ' + n + ' placed, ' + F.tris + ' triangles, ' + F.models.length + ' models, ' + F.textures.length + ' pictures');
  });
  const two = await again(F.tris * 10);   // a map of so few triangles that 5 % of them is half the forest
  await ok('the same on every build; past 5 % of the map\'s triangles it is thinned, the far end more', async () => {
    const same = await again(); assert.deepStrictEqual(same.F.models.map((m) => MB.fnv(Array.from(m.at.a).join())), F.models.map((m) => MB.fnv(Array.from(m.at.a).join())));
    near(two.F.tris / F.tris, 0.5, 0.03, 'half of it'); assert.strictEqual(two.F.asked, F.tris);
    const mean = (D) => { let s = 0, n = 0; each((a) => { s += Math.hypot(a[0], a[2]); n++; }, D); return s / n; }; assert.ok(mean(two.F) < mean(F) - 20, mean(two.F) + ' / ' + mean(F));
  });
  await ok('its meshes: one a model and quarter, no shadow, their shader from three.js\'s own text', () => {
    globalThis.self = globalThis; const T = require('../web/vendor/three.min.js'), u = { value: 0 }, L = FR.flora(T, F, u, () => new T.Texture());
    assert.strictEqual(L.length, F.models.reduce((s, m) => s + m.at.n.filter(Boolean).length, 0)); assert.ok(L.length <= 16);
    assert.strictEqual(L.reduce((s, m) => s + m.geometry.instanceCount * m.geometry.index.count / 3, 0), F.tris);
    L.forEach((m) => assert.ok(!m.castShadow && !m.receiveShadow && m.material.alphaTest > 0 && !m.material.transparent && m.userData.top > 0 && m.geometry.attributes.iPlace && m.geometry.attributes.normal));
    const s = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader }; L[0].material.onBeforeCompile(s);
    assert.strictEqual(s.uniforms.uOutside, u); assert.strictEqual((s.vertexShader.match(/vec3 transformed\b/g) || []).length, 1); assert.ok(!/#include <begin_vertex>/.test(s.vertexShader), 'the plain start replaced');
    ['objectNormal.xz = ', 'gl_Position = vec4(0.0, 0.0, 2.0, 1.0)'].forEach((t) => assert.ok(s.vertexShader.includes(t), t)); assert.ok(s.fragmentShader.includes('normal = normalize(vNormal)'));
  });
  await ok('its density (the user: too dense at times): a share of the placements, spread evenly near and far, a smaller one part of a larger; all back at 100 %', () => {
    const T = require('../web/vendor/three.min.js'), L = FR.flora(T, F, { value: 0 }, () => new T.Texture()), m = L.reduce((a, b) => (b.geometry.instanceCount > a.geometry.instanceCount ? b : a));
    const n = m.geometry.instanceCount, all = m.userData.all.slice(), at = () => { const a = m.geometry.attributes.iPlace.data.array, s = []; for (let i = 0; i < m.geometry.instanceCount; i++) s.push(a.slice(i * 8, i * 8 + 8).join()); return s; }, whole = at();
    FR.thin(m, 0.5); const half = at(), first = whole.slice(0, n >> 1), near = half.filter((x) => first.includes(x)).length;
    assert.ok(n > 100 && Math.abs(half.length - n / 2) < 3 && Math.abs(near - half.length / 2) < 3, n + ' -> ' + half.length + ', the nearer half ' + near);
    FR.thin(m, 0.2); const fifth = at(), set = new Set(half); assert.ok(Math.abs(fifth.length - n / 5) < 3 && fifth.every((x) => set.has(x)));
    FR.thin(m, 0); assert.ok(!m.visible && m.geometry.instanceCount === 0);
    FR.thin(m, 1); assert.ok(m.visible); assert.deepStrictEqual(at(), whole); assert.deepStrictEqual(m.userData.all, all);
  });
  console.log('# ' + passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
