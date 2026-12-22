// web/map-store.js - the shared file store of prepared maps (18.12.2026, wave 2): the acceptance cases of
// outputs/replays-shared-data-brief-2026-12-18.md section 3 on fake products, a fake writable folder and fake package
// lookups. The page's own flow (mapbuild-page.js obtain) takes these decisions from here (choose, publication,
// publishTo, uploadTo); the mod's side of an upload is tests/test_map_store_upload.py.
'use strict';
const assert = require('assert');
const MS = require('../web/map-store.js');
const GF = require('../web/game-folder.js');

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('ok - ' + name); }

// ---- fakes ---------------------------------------------------------------------------------------------------------
const BUILDER = 'r9.10';
function arenaKey(arena, input, chunks) { return 'arena|' + arena + '|' + input + (chunks ? '~chunks' : ''); }
function variantProducts(arena, gameplay, input, chunks, res) {
  const k = input + (chunks ? '~chunks' : '');
  const keys = { arena: 'arena|' + arena + '|' + k, relief: 'relief|' + arena + '|' + k, fit: 'fit|' + arena + '|' + k, map: 'map|' + arena + '|' + gameplay + '|' + k };
  const prods = [
    [keys.arena, { arena: arena, terrain: { h: new Float32Array([1, 2, NaN, Infinity]), w: 2 }, glob: { rgba: new Uint8Array([1, 2, 3, 4, 5]) }, far: null }],
    [keys.map, { arena: arena, gameplay: gameplay, objects: [{ m: new Float64Array([0.5, -1]), none: undefined }], trees: { kinds: [{ kindKey: 'kind|p/tree.xml|11|2|p3', texKeys: { a: 'tex|p/a.dds|12|p3' } }] },
      lookup: new Map([[1, 'a'], [2, 'b']]), set: new Set([3]), dv: new DataView(new Uint8Array([9, 8]).buffer), ab: new Uint8Array([7]).buffer }],
    ['kind|p/tree.xml|11|2|p3', { kind: 'tree', idx: new Uint16Array([1, 2, 3]) }],
    ['tex|p/a.dds|12|p3', { w: 4, px: new Uint8Array(64) }],
  ].concat((res || []).map((r) => ['geo|' + r[0] + '|' + r[1] + '|p3', { pos: new Float32Array(8).fill(r[1]) }]));
  return { keys, prods, kinds: ['kind|p/tree.xml|11|2|p3', 'tex|p/a.dds|12|p3'], res: (res || []).map((r) => 'geo|' + r[0] + '|' + r[1] + '|p3') };
}
function entryOf(v, o) {
  return Object.assign({ keys: { arena: v.keys.arena, fit: null, map: v.keys.map }, kinds: v.kinds, res: v.res, builder: BUILDER, resv: 'p3', sig: 'S1',
    recipe: [['spaces/a/space.bin', 100], ['p/a.dds', 12], ['p/tree.xml', 11]], at: 1, by: 'browser', atlas: [1024, 512] }, o || {});
}
/* the folder as File System Access handles over a Map path -> bytes; every create / write recorded */
function fakeFolder(opts) {
  opts = opts || {};
  const files = new Map(), dirs = new Set(['', 'mods', 'mods/configs', 'mods/configs/local.armor_inspector']), log = [];
  function dirHandle(path) {
    return {
      kind: 'directory', name: path.split('/').pop(),
      async getDirectoryHandle(name, o) {
        const p = path ? path + '/' + name : name;
        if (!dirs.has(p)) { if (!(o && o.create)) { const e = new Error('no ' + p); e.name = 'NotFoundError'; throw e; } dirs.add(p); log.push(['mkdir', p]); }
        return dirHandle(p);
      },
      async getFileHandle(name, o) {
        const p = path ? path + '/' + name : name;
        if (!files.has(p) && !(o && o.create)) { const e = new Error('no ' + p); e.name = 'NotFoundError'; throw e; }
        return {
          kind: 'file', name,
          async getFile() { const b = files.get(p); return { size: b.length, lastModified: 0, arrayBuffer: async () => b.slice().buffer }; },
          async createWritable() {
            let chunks = [];   // the browser's swap: the file changes only on close
            return {
              async write(b) { if (opts.failOn && p.indexOf(opts.failOn) >= 0) throw new Error('disk full'); chunks.push(Uint8Array.from(b)); log.push(['write', p]); },
              async close() { const n = chunks.reduce((a, c) => a + c.length, 0), out = new Uint8Array(n); let at = 0; chunks.forEach((c) => { out.set(c, at); at += c.length; }); files.set(p, out); log.push(['close', p]); },
              async abort() { chunks = null; log.push(['abort', p]); },
            };
          },
        };
      },
      async queryPermission(o) { return o && o.mode === 'readwrite' ? (opts.write ? 'granted' : 'prompt') : 'granted'; },
    };
  }
  return { top: dirHandle(''), files, log };
}
const STORE = 'mods/configs/local.armor_inspector/mapstore/';
function readDoc(fs, arena) { const b = fs.files.get(STORE + 'maps/' + arena + '.js'); return b ? MS.parseDoc(Buffer.from(b).toString('utf8'), arena) : null; }
/* the game's page: the store's files as classic scripts (what <script> / importScripts does) */
function loadInGame(fs, arena, keys) {
  const doc = readDoc(fs, arena), at = MS.locate(doc), out = {};
  const ids = new Set(keys.map((k) => at.get(k)).filter(Boolean));
  ids.forEach((id) => Object.assign(out, MS.parsePack(Buffer.from(fs.files.get(STORE + MS.packName(id))).toString('utf8'))));
  return { doc, out, packs: ids.size };
}
function ctxOf(sig, crcs) { return { sig, find: async (p) => (p in crcs ? crcs[p] : null), chunks: async () => [] }; }
const CRCS = { 'spaces/a/space.bin': 100, 'p/a.dds': 12, 'p/tree.xml': 11 };

(async function main() {
  await test('a product survives the pack: typed arrays, NaN, Infinity, Map, Set, DataView, ArrayBuffer, undefined', async () => {
    const v = variantProducts('a', 'ctf', 'k1', false);
    const back = MS.parsePack(Buffer.from(MS.packBytes(v.prods)).toString('utf8'));
    v.prods.forEach(([k, val]) => assert.deepStrictEqual(back[k], val, k));
    const t = back[v.keys.arena].terrain.h;
    assert.ok(t instanceof Float32Array && t.buffer.byteLength === 16, 'a copy of its own, not a view of the pack');
  });

  await test('cold map: nothing stored -> a miss; the publication writes its packs, then the document last', async () => {
    const fs = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false, [['p/m.model', 5]]);
    assert.strictEqual((await MS.choose(null, 'ctf', ctxOf('S1', CRCS), BUILDER, 4096)).why, 'no map');
    const pub = MS.publication(null, 'a', 'ctf', entryOf(v), v.prods);
    assert.strictEqual(pub.files[pub.files.length - 1].name, 'maps/a.js');
    const r = await MS.publishTo(fs.top, pub);
    const closes = fs.log.filter((l) => l[0] === 'close').map((l) => l[1]);
    assert.strictEqual(closes[closes.length - 1], STORE + 'maps/a.js', 'the document after every pack');
    assert.strictEqual(r.files, pub.files.length);
    console.log('   cold: ' + pub.packs + ' pack(s), ' + r.bytes + ' bytes, ' + v.prods.length + ' products');
  });

  await test('warm reopen and another battle on the same map: a whole hit, nothing built, nothing to publish', async () => {
    const fs = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false, [['p/m.model', 5]]);
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(v), v.prods));
    for (const battle of [1, 2]) {
      const c = await MS.choose(readDoc(fs, 'a'), 'ctf', ctxOf('S1', CRCS), BUILDER, 4096);
      assert.ok(c.entry, 'battle ' + battle + ': ' + c.why);
      const g = loadInGame(fs, 'a', MS.wholeKeys(c.entry));
      assert.ok(g.out[c.entry.keys.arena] && g.out[c.entry.keys.map]);
    }
    const again = MS.publication(readDoc(fs, 'a'), 'a', 'ctf', entryOf(v), v.prods);
    assert.strictEqual(again.packs, 0, 'every product is there: no pack written again');
  });

  await test('game-made store read by the browser (by the packages signature), browser-made store read by the game', async () => {
    const fs = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false);
    // the game's page: a recipe from the mod's raw manifest and packages.js' signature
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(v, { by: 'game', sig: 'S1' }), v.prods));
    const outside = await MS.choose(readDoc(fs, 'a'), 'ctf', ctxOf('S1', CRCS), BUILDER, 4096);
    assert.strictEqual(outside.how, 'signature');
    // 21.12 (backlog 221): after an update a game-made map is told by its files too, as the mod tells it (map_raw.recipe_matches)
    assert.strictEqual((await MS.choose(readDoc(fs, 'a'), 'ctf', ctxOf('S2', CRCS), BUILDER, 4096)).how, 'recipe');
    assert.ok(!(await MS.choose(readDoc(fs, 'a'), 'ctf', ctxOf('S2', Object.assign({}, CRCS, { 'p/a.dds': 13 })), BUILDER, 4096)).entry, 'a changed file');
    const newChunk = Object.assign(ctxOf('S2', CRCS), { chunks: async () => ['spaces/a/00010000o.cdata_processed'] });
    assert.ok(!(await MS.choose(readDoc(fs, 'a'), 'ctf', newChunk, BUILDER, 4096)).entry, 'a new terrain chunk');
    // the browser writes; the game reads the files as scripts with the mod's packages.js signature
    const v2 = variantProducts('a', 'assault', 'k1', false);
    await MS.publishTo(fs.top, MS.publication(readDoc(fs, 'a'), 'a', 'assault', entryOf(v2, { by: 'browser', sig: 'S1' }), v2.prods));
    const inGame = await MS.choose(readDoc(fs, 'a'), 'assault', { sig: 'S1' }, BUILDER, 4096);
    assert.ok(inGame.entry);
    assert.ok(loadInGame(fs, 'a', MS.wholeKeys(inGame.entry)).out[v2.keys.map]);
  });

  await test('a mode change and a surroundings change reuse the base; toggling back takes the finished variant', async () => {
    const fs = fakeFolder({ write: true }), res = [['p/m.model', 5], ['p/n.model', 6]];
    const ctf = variantProducts('a', 'ctf', 'k1', false, res);
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(ctf), ctf.prods));
    // the mode: its own map; the arena, plant kinds and per-resource products are in the store (the worker takes them,
    // heldDigest leaves their resources unread) - only the map is new
    const doc = readDoc(fs, 'a'), at = MS.locate(doc);
    assert.strictEqual((await MS.choose(doc, 'assault', ctxOf('S1', CRCS), BUILDER, 4096)).why, 'no assault');
    const as = variantProducts('a', 'assault', 'k1', false, res);
    const fromStore = as.prods.filter(([k]) => at.has(k)).length;
    assert.strictEqual(fromStore, as.prods.length - 1, 'all but the map from the store');
    const p1 = MS.publication(doc, 'a', 'assault', entryOf(as), as.prods);
    assert.strictEqual(p1.packs, 1); assert.deepStrictEqual(p1.doc.packs[p1.files[0].name.slice(6, -3)].keys, [as.keys.map]);
    await MS.publishTo(fs.top, p1);
    // the surroundings: another arena product (~chunks) and map; the per-resource products are the same keys
    const ch = variantProducts('a', 'ctf', 'k1', true, res), at2 = MS.locate(readDoc(fs, 'a'));
    assert.deepStrictEqual(ch.prods.filter(([k]) => !at2.has(k)).map(([k]) => k.split('|')[0]), ['arena', 'map']);
    const p2 = MS.publication(readDoc(fs, 'a'), 'a', 'ctf|chunks', entryOf(ch), ch.prods);
    await MS.publishTo(fs.top, p2);
    for (const vk of ['ctf', 'assault', 'ctf|chunks']) assert.ok((await MS.choose(readDoc(fs, 'a'), vk, ctxOf('S1', CRCS), BUILDER, 4096)).entry, vk);
    console.log('   mode change: ' + fromStore + ' of ' + as.prods.length + ' products from the store, 1 pack written; surroundings: 2 new products');
  });

  await test('one changed dependency: only its products are new; a version-only client change reuses everything', async () => {
    const fs = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false, [['p/m.model', 5], ['p/n.model', 6]]);
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(v, { recipe: [['spaces/a/space.bin', 100], ['p/m.model', 5], ['p/n.model', 6]] }), v.prods));
    // the client updated, the packages' times changed (S2), no file changed: the recipe proves it fresh
    const same = await MS.choose(readDoc(fs, 'a'), 'ctf', ctxOf('S2', { 'spaces/a/space.bin': 100, 'p/m.model': 5, 'p/n.model': 6 }), BUILDER, 4096);
    assert.strictEqual(same.how, 'recipe');
    // p/n.model changed (crc 7): the variant is not fresh; its rebuild finds every other product by key
    const ch = await MS.choose(readDoc(fs, 'a'), 'ctf', ctxOf('S2', { 'spaces/a/space.bin': 100, 'p/m.model': 5, 'p/n.model': 7 }), BUILDER, 4096);
    assert.ok(!ch.entry && /p\/n\.model/.test(ch.why), ch.why);
    const v2 = variantProducts('a', 'ctf', 'k2', false, [['p/m.model', 5], ['p/n.model', 7]]), at = MS.locate(readDoc(fs, 'a'));
    const fresh = v2.prods.filter(([k]) => !at.has(k)).map(([k]) => k);
    assert.deepStrictEqual(fresh, [v2.keys.arena, v2.keys.map, 'geo|p/n.model|7|p3']);
  });

  await test('an interrupted write: the last good document stays readable, no partial pack is read', async () => {
    const good = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false);
    await MS.publishTo(good.top, MS.publication(null, 'a', 'ctf', entryOf(v), v.prods));
    const before = Buffer.from(good.files.get(STORE + 'maps/a.js')).toString('utf8');
    // the next publication fails at its pack: the document is never written
    const v2 = variantProducts('a', 'assault', 'k1', false), pub = MS.publication(readDoc(good, 'a'), 'a', 'assault', entryOf(v2), v2.prods);
    const fs2 = fakeFolder({ write: true, failOn: 'packs/' });
    for (const [p, b] of good.files) fs2.files.set(p, b);
    await assert.rejects(MS.publishTo(fs2.top, pub), /disk full/);
    assert.strictEqual(Buffer.from(fs2.files.get(STORE + 'maps/a.js')).toString('utf8'), before, 'the document is the previous one');
    assert.ok(![...fs2.files.keys()].some((p) => p.indexOf(STORE + 'packs/') === 0 && !good.files.has(p)), 'no half pack in place');
    assert.ok((await MS.choose(readDoc(fs2, 'a'), 'ctf', ctxOf('S1', CRCS), BUILDER, 4096)).entry);
    // a document naming a pack that is not there is never taken whole
    const d = readDoc(fs2, 'a'); d.packs = {};
    assert.strictEqual((await MS.choose(d, 'ctf', ctxOf('S1', CRCS), BUILDER, 4096)).why, 'incomplete');
  });

  await test('the browser writes only under the mod\'s mapstore folder; read only: nothing is written', async () => {
    const fs = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false);
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(v), v.prods));
    const writes = fs.log.filter((l) => l[0] !== 'abort');
    assert.ok(writes.length > 0 && writes.every((l) => (l[1] + '/').indexOf(STORE) === 0), JSON.stringify(writes));
    await assert.rejects(MS.publishTo(fs.top, { files: [{ name: '../../../WorldOfTanks.exe', bytes: new Uint8Array(1) }] }), /not a store file name/);
    assert.ok(![...fs.files.keys()].some((p) => p.indexOf(STORE) !== 0));
    const ro = fakeFolder({ write: false });
    assert.strictEqual(await ro.top.queryPermission({ mode: 'readwrite' }), 'prompt', 'read only: mapbuild-page.js storeWriter -> null, IndexedDB as before');
    assert.ok(typeof GF.canSave === 'function' && typeof GF.allowSaving === 'function' && /mod's folder/.test(GF.SAVE_TEXT));
  });

  await test('in the game: one upload a file, the name in its last line, the document last', async () => {
    const v = variantProducts('a', 'ctf', 'k1', false), pub = MS.publication(null, 'a', 'ctf', entryOf(v, { by: 'game' }), v.prods), sent = [];
    const host = { upload: async (purpose, b, o) => { sent.push([purpose, Buffer.from(b).toString('utf8').slice(-40), o.chunkChars]); return { state: 'sent, no status answer', sentChunks: Math.ceil(b.length / 196608), ackMax: 3 }; } };
    const r = await MS.uploadTo(host, pub);
    assert.strictEqual(sent.length, pub.files.length);
    assert.ok(sent.every((s) => s[0] === 'mapstore'));
    assert.ok(/\/\*mapstore:maps\/a\.js\*\/\n$/.test(sent[sent.length - 1][1]));
    assert.ok(r.bytes > pub.bytes && r.chunks >= sent.length && r.longestMs === 3);
  });

  await test('confirmed whole: the keys a page may drop from IndexedDB; a missing pack confirms nothing', async () => {
    const fs = fakeFolder({ write: true }), v = variantProducts('a', 'ctf', 'k1', false, [['p/m.model', 5]]);
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(v), v.prods));
    const doc = readDoc(fs, 'a'), there = async (id) => fs.files.has(STORE + MS.packName(id));
    assert.strictEqual(await MS.confirm(doc, 'ctf', v.keys.map, there), true);
    assert.deepStrictEqual(MS.served(doc, 'ctf', v.keys.map).sort(), v.prods.map((p) => p[0]).sort());
    assert.deepStrictEqual(MS.served(doc, 'ctf', 'map|a|ctf|other'), [], 'another build of the variant: nothing dropped');
    fs.files.delete(STORE + MS.packName(Object.keys(doc.packs)[0]));
    assert.strictEqual(await MS.confirm(doc, 'ctf', v.keys.map, there), false);
    assert.strictEqual(await MS.confirm(doc, 'assault', v.keys.map, there), false);
  });

  await test('one recipe an arena; a replaced variant\'s packs leave the document (the mod deletes them)', async () => {
    const fs = fakeFolder({ write: true }), ctf = variantProducts('a', 'ctf', 'k1', false, [['p/m.model', 5]]), dom = variantProducts('a', 'domination', 'k1', false, [['p/m.model', 5]]);
    await MS.publishTo(fs.top, MS.publication(null, 'a', 'ctf', entryOf(ctf), ctf.prods));
    await MS.publishTo(fs.top, MS.publication(readDoc(fs, 'a'), 'a', 'domination', entryOf(dom), dom.prods));
    let doc = readDoc(fs, 'a');
    assert.strictEqual(Object.keys(doc.recipes).length, 1, 'two variants of the same files: one recipe');
    assert.strictEqual(typeof doc.variants.ctf.recipe, 'string');
    assert.strictEqual((await MS.choose(doc, 'domination', ctxOf('S9', CRCS), BUILDER, 4096)).how, 'recipe', 'the shared recipe still proves freshness');
    const before = new Set(Object.keys(doc.packs));
    // a client update changed every input: both variants published again under new keys
    const ctf2 = variantProducts('a', 'ctf', 'k2', false, [['p/m.model', 8]]), dom2 = variantProducts('a', 'domination', 'k2', false, [['p/m.model', 8]]);
    const r2 = [['spaces/a/space.bin', 200], ['p/m.model', 8]];
    await MS.publishTo(fs.top, MS.publication(doc, 'a', 'ctf', entryOf(ctf2, { recipe: r2 }), ctf2.prods));
    await MS.publishTo(fs.top, MS.publication(readDoc(fs, 'a'), 'a', 'domination', entryOf(dom2, { recipe: r2 }), dom2.prods));
    doc = readDoc(fs, 'a');
    // the plant kind products kept their keys: their pack is still needed; every other old pack left the document
    const kept = Object.keys(doc.packs).filter((id) => before.has(id));
    assert.ok(kept.every((id) => doc.packs[id].keys.some((k) => k.indexOf('kind|') === 0 || k.indexOf('tex|') === 0)), JSON.stringify(kept));
    assert.ok(Object.keys(doc.packs).length < before.size + 4);
    assert.strictEqual(Object.keys(doc.recipes).length, 1, 'the old recipe left with its variants');
  });

  await test('the packages signature is the mod\'s (map_raw.store_signature, tests/test_map_store_upload.py)', async () => {
    assert.strictEqual(MS.signature([['B.pkg', 10, 1700000000], ['a.pkg', 5, 1600000000]]), MS.signature([['a.pkg', 5, 1600000000], ['b.pkg', 10, 1700000000]]));
    assert.strictEqual(MS.signature([['a.pkg', 5, 1600000000], ['b.pkg', 10, 1700000000]]), 'a1241a79048fcebb');
  });

  console.log(passed + ' passed');
}()).catch((e) => { console.error(e); process.exit(1); });
