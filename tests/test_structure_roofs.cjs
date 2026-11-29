// The replay viewer's broken houses (28.11.2026, the user in the game on 1.38): Prokhorovka, his battle in the 60TP
// Lewandowskiego at 19:53; his platoon mate (Tiger_SOBR, the other 60TP) drove through a house - it fell apart, its roof
// stayed standing in the air. Diagnosis docs/DEFECTS.md D-126: the house is hd_bld_SU_207_Shed_01 at
// x 102.3, z 82.1; the replay names its four walls broken (destroyedModules, modules 0-3 at 89.5-106.5 s) and never its
// four roofs (modules 4-7): a wall 'n_wood0_1_5' carries the roof 'n_wood1_5', and the game drops a carried module with
// its carrier without a word in the replay. A second cause in the same battle: hd_bld_EU_252_MiddleWoodShed_01's
// materials n_wood0_1 / n_wood2_1 / n_wood3_1 belong to the module n_wood1_1 by their id, but were drawn as the whole
// object (never hidden, their remains never shown) since no module has that exact name.
// Part 1 (always): mapbuild9.js structureModules / moduleOf / MB.destruction on synthetic names and a one-object lookup.
// Part 2 (his battle, tests/fixtures-local/structure-roofs-2026-11-28, skipped when absent): the battle built by
// battle.js from his .wotreplay, the map built by mapbuild.js + mapbuild9.js from the mod's copy of Prokhorovka, the
// destruction resolved as the page does; each vertex shown or hidden by playback.js MOD_SHADER's rule.
// RED on 1.38; green once the fix lands.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), WEB = path.join(ROOT, 'web', 'playback');
const FIX = path.join(__dirname, 'fixtures-local', 'structure-roofs-2026-11-28'), BATTLE = '2310514380649494419-2c4fe1828e2b';
['mapbuild.js', 'mapbuild9.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(WEB, f), 'utf8'), { filename: f }));
const MB = globalThis.MapBuild;
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }

// ---- part 1: synthetic
const SHED = { n_wood0_1_5: 73, n_wood0_2_6: 74, n_wood0_3_7: 75, n_wood0_4_8: 76, n_wood1_5: 77, n_wood1_6: 78, n_wood1_7: 79, n_wood1_8: 80 };
const MWS = { n_wood1_1: 73, n_wood1_2: 74 };
ok('a wall carries its roof (n_wood0_1_5 -> n_wood1_5)', () => {
  assert.ok(MB.structureModules, 'MB.structureModules exists');
  assert.deepStrictEqual(MB.structureModules(SHED).carry, [[0, 4], [1, 5], [2, 6], [3, 7]]);
  assert.deepStrictEqual(MB.structureModules(MWS).carry, []);
});
ok('a material is the module of its id', () => {
  assert.ok(MB.moduleOf, 'MB.moduleOf exists');
  const m = MB.moduleOf;
  assert.deepStrictEqual([m('n_wood1_5', SHED), m('d_wood1_5', SHED), m('n_wood0_1_5', SHED), m('s_ramp0', SHED)], [5, -5, 1, 0]);
  assert.deepStrictEqual([m('n_wood1_1', MWS), m('n_wood0_1', MWS), m('n_wood3_2', MWS), m('d_wood2_1', MWS), m('d_wood0_2', MWS)], [1, 1, 2, -1, -2]);
  assert.deepStrictEqual([m('n_0_7', SHED), m('n_wood0_9', SHED), m('d_wood0_9', SHED), m('d_other', {})], [0, 0, -100, -100]);
});
// 28.11 after 1.39 (the user in the game client 2.4.2.0): a roof whose wall broke is GONE in the game - no roof piece over
// the rubble; 1.39 showed its destroyed-state model (d_wood1_*, a battered roof at 3-7 m) in the air. A module that fell
// with its carrier is marked (7th field 1: hidden whole, intact and remains); its own break keeps the remains swap.
const shedLookup = () => ({ wgde: { chunks: Uint32Array.from([0x7f80, 0, 1]), ranges: Uint32Array.from([0, 0]), inst: Uint32Array.from([7]) },
  bsmi: Int32Array.from([7, 0, 0]), tree: Int32Array.from([]), groupCls: [], carry: { 0: MB.structureModules(SHED).carry } });
ok('a broken wall takes its roof away at the same time (marked: fell with its carrier), the item keeps its own event', () => {
  const cid = 0x7f80;
  const d = MB.destruction([[10, 0, cid, 'destroyedModules', [0, 0, 73 << 1]], [12, 0, cid, 'destroyedModules', [0, 0, 77 << 1]]], shedLookup(), [], { explosions: [] });
  assert.deepStrictEqual(d.events, [[10, 0, 0, 0, 0, 0], [10, 0, 0, 0, 0, 4, 1], [12, 0, 0, 0, 0, 4]]);
  assert.deepStrictEqual(d.byItem[0], [10, 0, 0, 0, 0, 0]);
  assert.strictEqual(d.stats['module carried by a broken one'], 1);
});
ok('a roof broken by its own hit keeps its remains; its wall falling later takes it away (carrier wins from then)', () => {
  const cid = 0x7f80;
  const d = MB.destruction([[5, 0, cid, 'destroyedModules', [0, 0, 77 << 1]], [10, 0, cid, 'destroyedModules', [0, 0, 73 << 1]]], shedLookup(), [], { explosions: [] });
  assert.deepStrictEqual(d.events, [[5, 0, 0, 0, 0, 4], [10, 0, 0, 0, 0, 0], [10, 0, 0, 0, 0, 4, 1]]);
  const own = MB.destruction([[5, 0, cid, 'destroyedModules', [0, 0, 77 << 1]]], shedLookup(), [], { explosions: [] });
  assert.deepStrictEqual(own.events, [[5, 0, 0, 0, 0, 4]]);
});

// ---- part 2: his battle
if (!fs.existsSync(path.join(FIX, BATTLE + '.wotreplay'))) { console.log('SKIP his battle: no local fixture (' + FIX + ')'); console.log(passed + ' passed'); process.exit(0); }
const PB = require(path.join(WEB, 'battle.js'));
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
function loadRaw(dir) {
  const raw = new MB.Raw();
  const ctx = { MapRaw: { put: (n, s) => raw.put(n, s), manifest: m => { raw.manifest = m; } } }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'manifest.js'), 'utf8'), ctx);
  raw.manifest.parts.forEach(p => vm.runInContext(fs.readFileSync(path.join(dir, p), 'utf8'), ctx));
  raw.loadRes = e => { throw new Error('not in the parts: ' + e.path); };
  return raw;
}
// playback.js MOD_SHADER: is a vertex of code c shown under the instance's destroyed-mask dm and gone-mask gm (28.11 after
// 1.39: a module that fell with its carrier - neither its intact nor its remains drawn)
function shown(c, dm, gm) {
  const whole = ((dm >>> 23) & 1) === 1;
  if (c > 0.5) return !whole && ((dm >>> (c - 1)) & 1) === 0 && ((gm >>> (c - 1)) & 1) === 0;
  if (c < -99) return whole;
  if (c < -0.5) return (whole || ((dm >>> (-c - 1)) & 1) === 1) && ((gm >>> (-c - 1)) & 1) === 0;
  return !whole;
}

(async () => {
  const info = data(path.join(FIX, BATTLE + '.js')), defs = data(path.join(FIX, info.defs + '.js'));
  const stream = await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, BATTLE + '.wotreplay'))), info.id);
  const b = PB.build(defs, info, stream).battle;
  const map = (await MB.build(loadRaw(path.join(FIX, '05_prohorovka')), { gameplay: info.record.gameplay, minimapFit: false, cache: null })).map;
  const objs = map.objects;
  const d = MB.destruction(b.destroyed, map.lookup, b.scenario || [], { explosions: [], kindOf: ri => objs[ri] ? objs[ri].destructible : null });
  // the instance of a structure by its name and place; its intact / remains vertices shown at time t (or under the given
  // masks), and the highest shown vertex above the model's origin (metres)
  function instance(name, x, z) {
    const ri = objs.findIndex(o => o.name === name); assert.ok(ri >= 0, name + ' on the map');
    const o = objs[ri], vr = map.visual[o.vis];
    let best = -1, bd = Infinity;
    for (let k = 0; k < o.n; k++) { const q = o.visK[k], dd = Math.hypot(vr.m[q * 12 + 9] - x, vr.m[q * 12 + 11] - z); if (dd < bd) { bd = dd; best = k; } }
    assert.ok(bd < 1, name + ' near ' + x + ', ' + z + ' (' + bd.toFixed(1) + ' m)');
    function masked(dm, gm) {
      const M = vr.mod || new Int8Array(vr.nv), out = { intact: 0, remains: 0, whole: 0, top: -Infinity };
      for (let i = 0; i < M.length; i++) if (shown(M[i], dm, gm)) {
        out[M[i] > 0 ? 'intact' : M[i] < 0 ? 'remains' : 'whole']++;
        out.top = Math.max(out.top, +(vr.pmin[1] + vr.p[i * 3 + 1] / 65535 * vr.prange[1]).toFixed(2));
      }
      return out;
    }
    return { ri, k: best, vr, masked, at: (t) => {
      let dm = 0, gm = 0;
      d.events.forEach(e => {
        if (!(e[0] <= t && e[3] === ri && e[4] === best && (e[2] === 0 || e[2] === 1))) return;
        if (e[2] === 0 && e[6] === 1) gm = (gm | (1 << e[5])) >>> 0; else dm = (dm | (1 << (e[2] === 1 ? 23 : e[5]))) >>> 0;
      });
      return masked(dm, gm);
    } };
  }
  const end = b.meta.end;
  const house = instance('hd_bld_SU_207_Shed_01', 102.3, 82.1), h = house.at(end);
  console.log('# his house (Shed_01 at 102.3, 82.1) at the end: shown intact ' + h.intact + ', remains ' + h.remains + ', whole ' + h.whole
    + ', highest shown ' + h.top + ' m; events ' + d.events.filter(e => e[2] === 0 && e[3] === house.ri && e[4] === house.k).map(e => e[0] + ':' + e[5] + (e[6] ? 'c' : '')).join(' '));
  ok('his house: nothing of it standing once its four walls broke (1.38: the four roofs, 1267 vertices)', () => assert.strictEqual(h.intact + h.whole, 0, JSON.stringify(h)));
  ok('his house: the walls\' remains on the ground (354 vertices)', () => assert.ok(h.remains >= 354, JSON.stringify(h)));
  // 1.39: the four roofs' remains (d_wood1_5..8, 1218 vertices, up to 7.3 m) shown in the air
  ok('his house: no roof in the air once its four walls broke - no shown vertex above 2 m (1.39: 7.31 m)', () => assert.ok(h.top <= 2, JSON.stringify(h)));
  const own = house.masked(1 << 4, 0);
  ok('a roof broken by its own hit while its walls stand keeps its destroyed-state model (d_wood1_5, 248 vertices)', () => {
    const M = house.vr.mod; let n5 = 0, r5 = 0;
    for (let i = 0; i < M.length; i++) if (shown(M[i], 1 << 4, 0)) { if (M[i] === 5) n5++; if (M[i] === -5) r5++; }
    assert.ok(n5 === 0 && r5 === 248 && own.top > 6, JSON.stringify({ n5, r5, own }));
  });
  const shed = instance('hd_bld_EU_252_MiddleWoodShed_01', 98.7, -41.2), s = shed.at(end);
  console.log('# MiddleWoodShed_01 at 98.7, -41.2 (both modules broken at 64.5 s) at the end: ' + JSON.stringify(s));
  // its static floor 's_nd0' (no module: it stays in the game too) is the 'whole' left
  ok('a shed whose two modules broke: none of its modules standing (1.38: 464 vertices of n_wood0/2/3 drawn as the whole)', () => assert.ok(s.intact === 0 && s.whole <= 20, JSON.stringify(s)));
  ok('the shed\'s remains on the ground (1.38: those of n_wood0/2/3 never shown)', () => assert.ok(s.remains > 129, JSON.stringify(s)));
  const ruin = instance('hd_bld_SU_204_VHouse_02', -559, 41.8), r = ruin.at(0);
  console.log('# the ruin SU_204_VHouse_02 at -559, 41.8 (six walls broken before the battle) at the start: ' + JSON.stringify(r));
  ok('a house ruined before the battle has no roof in the air at the start (1.38: six roofs; 1.39: their remains up to 6.4 m)', () => assert.ok(r.intact === 0 && r.top <= 2, JSON.stringify(r)));
  console.log('# carried modules broken with their carrier in this battle: ' + (d.stats['module carried by a broken one'] || 0));
  console.log(passed + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
