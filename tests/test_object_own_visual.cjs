// 22.12.2026 (the audit of the map's rules, outputs/map-rules-audit-2026-12-22): Campania's town houses stood without their
// upper floors, and on six maps models wore a sister's textures. Several of the game's models can share one geometry file,
// each with a visual (its materials) of its own, which names that file (primitivesName); the builder and both collectors
// took the visual lying beside the geometry file - for Campania's floors there is none. A model's own name is that of its
// collision file; one without collision is found among the model names of space.bin that no geometry or collision file bears
// Here: the files from the game's packages (tests/fixtures-local/object-own-visual-2026-12-22, made by
// `node tests/test_object_own_visual.cjs --write [game folder]`, read only) -> map-raw.js collects them -> mapbuild9.js builds.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), FIX = path.join(ROOT, 'tests', 'fixtures-local', 'object-own-visual-2026-12-22');
const MR = require('../web/playback/map-raw.js');
require('../web/playback/mapbuild.js'); require('../web/playback/mapbuild9.js');
const MB = globalThis.MapBuild;
const H = 'content/Buildings/hd_bld_EU_049_THouse/normal/lod0/hd_bld_EU_049_THouse_', N = 'content/Environment/hd_env_EU_470_HouseNumbers/normal/lod0/hd_env_EU_470_HouseNumbers_';
const FLOORS = [H + 'UpperFloorsBig_01.primitives', H + 'UpperFloorsBig_04.havok'], OTHERS = [H + 'UpperFloorsBig_02.primitives', H + 'UpperFloorsBig_07.havok'], SAME = [H + 'UpperFloorsBig_03.primitives', H + 'UpperFloorsBig_03.havok'];
const NUMBER = [N + '01.primitives', null], NAMES = { [(N + '01').toLowerCase()]: [N + '31', N + '32'] }, OBJECTS = [FLOORS, OTHERS, SAME, NUMBER];

function packs(files) {
  return {
    async find(p) { const low = p.toLowerCase(), f = await files(low); return f ? { pkg: 'x.pkg', low, method: 0, csize: f.length, usize: f.length, crc: MB.fnv(low) } : null; },
    async read(e, start, length) { const f = await files(e.low); start = start || 0; return f.subarray(start, length == null ? undefined : start + length); }
  };
}
async function collected(pk, held) {
  const parts = new MR.Parts(), R = new MR.Resources(pk, parts, false, held, MB.RESV, null, null, NAMES);
  await MR.collectResources(R, OBJECTS, [], () => {});
  parts.flush();
  const raw = new MB.Raw();
  raw.manifest = { res: Array.from(R.entries.values()).filter(Boolean), own: R.own }; raw.bytes = parts.bytes;
  return raw;
}
const objects = () => new Map(OBJECTS.map((o, i) => [o.join('|'), { k0: o[0], havok: o[1], t: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 10, 0, 0, 1] }]));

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
  if (!fs.existsSync(FIX)) { console.log('SKIP the objects are not on this machine (node tests/test_object_own_visual.cjs --write makes them)'); return; }
  const files = async (low) => { const f = path.join(FIX, low); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
  const raw = await collected(packs(files)), cache = new Map(), store = { get: (k) => cache.get(k), put: (k, v) => cache.set(k, v) };
  const V = MB.objectModels(raw, objects(), 4096, store), at = (o) => { const p = V.index.get(o.join('|')); return p && V.recs[p[0]]; };
  ok('the upper floors with a geometry file of another name are drawn', () => [FLOORS, OTHERS].forEach((o) => { const r = at(o); assert(r && r.nt > 20, 'not drawn: ' + o[1]); }));
  ok('they bear their own names', () => assert.deepStrictEqual([FLOORS, OTHERS, SAME].map((o) => at(o).name.slice(-2)), ['04', '07', '03']));
  ok('the house number without a collision file wears its own texture (_02), not the one of the visual beside its geometry (_01)', () => {
    const r = at(NUMBER); assert(r, 'not drawn'); assert.strictEqual(r.name.slice(-2), '31');
    const seen = raw.manifest.res.map((e) => e.path).filter((p) => /housenumbers_0\d_am\.dds$/.test(p)); assert.deepStrictEqual(seen, [N.slice(0, N.indexOf('normal/')).toLowerCase() + 'hd_env_eu_470_housenumbers_02_am.dds']);
  });
  const again = await collected(packs(files), Array.from(cache.keys()).map((k) => MB.fnv(k)));
  ok('with the builder\'s products held, no visual it drew is copied again, and the build makes the same map', () => {
    const drawn = Array.from(cache.keys()).filter((k) => /^geo\|/.test(k)).join('\n').toLowerCase();
    const seen = again.manifest.res.filter((e) => /\.visual_processed$/.test(e.path) && drawn.includes(e.path)); assert(seen.length > 3); seen.forEach((e) => assert(e.held, e.path));
    assert.deepStrictEqual(MB.objectModels(again, objects(), 4096, { get: (k) => cache.get(k), put: () => assert.fail('built again') }).atlas, V.atlas);
  });
  ok('every product the build reads is among the keys the page reads for it', () => { const keys = new Set(MB.productKeys(raw.manifest)); cache.forEach((v, k) => assert(keys.has(k), k)); });
  console.log('# ' + passed + ' passed');
}()).catch((e) => { console.error(e); process.exit(1); });
