// web/playback/mapbuild-page.js and the shared map store (18.12.2026): a map taken from the store writes nothing into
// IndexedDB (its worker's store path), and a page drops its own IndexedDB copy of a variant only once the store is READ
// BACK holding it whole (dropServed) - the products the store serves less the plant kinds and what other map records here stand on; unconfirmed, nothing. Fakes: IndexedDB,
// the game folder's reader, the worker's importScripts.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const MS = require('../web/map-store.js');

const WEB = path.join(__dirname, '..', 'web');
const BASE = 'file:///C:/G/mods/configs/local.armor_inspector/web/';
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('ok - ' + name); }

/* IndexedDB 'bullba-map-build' as a Map; every open and every write recorded */
function fakeIdb(initial) {
  const data = new Map(initial || []), log = { opens: 0, puts: [], deletes: [] };
  function req(fn) { const r = {}; setTimeout(() => { try { r.result = fn(); if (r.onsuccess) r.onsuccess(); } catch (e) { r.error = e; if (r.onerror) r.onerror(); } }, 0); return r; }
  const db = {
    transaction() {
      const tx = {};
      tx.objectStore = () => ({
        get: (k) => req(() => data.get(k)),
        put: (v, k) => { log.puts.push(k); data.set(k, v); },
        delete: (k) => { log.deletes.push(k); data.delete(k); },
        getAllKeys: () => req(() => Array.from(data.keys())),
      });
      setTimeout(() => setTimeout(() => tx.oncomplete && tx.oncomplete(), 0), 0);
      return tx;
    },
    close() {},
  };
  return { data, log, api: { open() { log.opens++; const r = {}; setTimeout(() => { r.result = db; r.onsuccess && r.onsuccess(); }, 0); return r; } } };
}

/* products of one variant, with a plant kind the map's stub names (MapBuild.hydrateKinds) */
function variant(gameplay) {
  const keys = { arena: 'arena|a|k1', fit: null, map: 'map|a|' + gameplay + '|k1' };
  const kinds = ['kind|p/t.xml|1|2|p3', 'tex|p/t.dds|2|p3'];
  const prods = [
    [keys.arena, { arena: 'a', terrain: { h: new Float32Array([1, 2]) } }],
    [keys.map, { arena: 'a', gameplay, trees: { kinds: [{ kindKey: kinds[0], texKeys: { d: kinds[1] }, geo: [{ n: 3 }], tex: { d: { w: 2 } } }] } }],
    [kinds[0], { geo: [{ p: new Float32Array([0, 1, 2]), uv: new Float32Array([0, 1]), i: new Uint16Array([0, 1, 2]) }] }],
    [kinds[1], { rgba: new Uint8Array([1, 2, 3, 4]) }],
    ['geo|p/m.model|5|p3', { pos: new Float32Array(4) }],
  ];
  return { keys, kinds, prods, res: ['geo|p/m.model|5|p3'] };
}
function entryOf(v) { return { keys: v.keys, kinds: v.kinds, res: v.res, builder: 'B', resv: 'p3', sig: 'S1', recipe: [], recipeFull: false, at: 1, by: 'game' }; }

/* the page's script in a sandbox: window, location, indexedDB */
function loadPage(idb, extra) {
  const ctx = vm.createContext(Object.assign({ console, setTimeout, Promise, URL, performance, Set, Map, Uint8Array, Float32Array, Uint16Array, ArrayBuffer, JSON, Object, Array, String, Math, Date, Error, IDBKeyRange: { bound: () => null } }, extra || {}));
  ctx.window = ctx; ctx.self = ctx; ctx.location = { href: BASE + 'playback.html' }; ctx.indexedDB = idb.api;
  ctx.MapStore = MS; ctx.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
  vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'mapbuild-page.js'), 'utf8'), ctx);
  return ctx;
}

(async function main() {
  await test('a variant from the store: the worker opens no IndexedDB and writes nothing', async () => {
    const v = variant('ctf'), pub = MS.publication(null, 'a', 'ctf', entryOf(v), v.prods), files = {};
    pub.files.forEach((f) => { files[BASE + 'mapstore/' + f.name] = Buffer.from(f.bytes).toString('utf8'); });
    const idb = fakeIdb(), page = loadPage(idb), out = [];
    // the worker: its own global, importScripts read from the web folder or the fake store
    const w = vm.createContext({ console, performance, Set, Map, Uint8Array, Uint16Array, Float32Array, Float64Array, Int32Array, Uint32Array, Int8Array, Int16Array, Uint8ClampedArray, ArrayBuffer, DataView, JSON, Object, Array, Math, Promise, Error, String, Number, Date, TextEncoder, TextDecoder, atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64') });
    w.self = w; w.indexedDB = { open() { throw new Error('the store path opened IndexedDB'); } };
    w.postMessage = (m) => out.push(m);
    w.importScripts = function () {
      for (const u of arguments) {
        const text = files[u] != null ? files[u] : fs.readFileSync(path.join(WEB, decodeURIComponent(u.slice(BASE.length))), 'utf8');
        vm.runInContext(text, w);
      }
    };
    vm.runInContext('(' + page.MapBuildPage._workerMain.toString() + ')()', w);
    const at = {}, urls = {};
    Object.keys(pub.doc.packs).forEach((id) => { urls[id] = BASE + 'mapstore/' + MS.packName(id); pub.doc.packs[id].keys.forEach((k) => { at[k] = id; }); });
    await w.onmessage({ data: { base: BASE + 'playback/', store: { urls, at }, storeOnly: { keys: v.keys, kinds: v.kinds } } });
    assert.strictEqual(out.length, 1, JSON.stringify(out.map((m) => m.error)));
    assert.ok(!out[0].error, out[0].error);
    assert.deepStrictEqual(Array.from(out[0].map.trees.kinds[0].geo[0].p), [0, 1, 2], 'the plant kind hydrated from the store');
    assert.strictEqual(out[0].store.products, 4);
    assert.strictEqual(idb.log.opens + idb.log.puts.length, 0);
  });

  await test('dropServed: the IndexedDB copy dropped only once the store is read back whole; then exactly what it serves', async () => {
    const v = variant('ctf'), other = ['geo|p/other.model|9|p3', { x: 1 }];
    const initial = v.prods.concat([other, ['built|a|ctf', { keys: v.keys }]]);
    const pub = MS.publication(null, 'a', 'ctf', entryOf(v), v.prods), disk = new Map();
    function reader() {
      return {
        handle: {},
        text: async (p) => { const b = disk.get(p); if (!b) throw new Error('missing'); return Buffer.from(b).toString('utf8'); },
        stat: async (p) => (disk.has(p) ? { size: disk.get(p).length, mtime: 0, dir: false } : null),
      };
    }
    const BV = { Packages: { of: () => ({ signatureList: async () => [['a.pkg', 1, 1]], find: async () => null, chunks: async () => [] }) } };
    // nothing in the store yet: nothing dropped
    let idb = fakeIdb(initial), page = loadPage(idb, { BattleVehicles: BV });
    const o = { arena: 'a', gameplay: 'ctf', rawRoot: '../mapraw/', builderBase: 'playback/', reader: reader(), ask: null };
    const S = {};
    page.BullbaGameFolder = { MOD_DIR: 'mods/configs/local.armor_inspector' };
    assert.deepStrictEqual(Array.from(await page.MapBuildPage._dropServed(o, S, 'ctf', v.keys.map, 1)), []);
    assert.strictEqual(S.confirmed, false); assert.strictEqual(idb.log.deletes.length, 0);
    // the document written but one pack missing: still nothing
    const dir = 'mods/configs/local.armor_inspector/mapstore/';
    pub.files.forEach((f) => disk.set(dir + f.name, f.bytes));
    const firstPack = pub.files[0].name;
    const held = disk.get(dir + firstPack); disk.delete(dir + firstPack);
    assert.deepStrictEqual(Array.from(await page.MapBuildPage._dropServed(o, S, 'ctf', v.keys.map, 1)), []);
    assert.strictEqual(idb.log.deletes.length, 0);
    // whole: the served products go, the rest (another map's product, the record) stays; the plant kinds stay too (any
    // other map record here may name them - 18.12 after 1.61, the owner's Pilsen)
    disk.set(dir + firstPack, held);
    const dropped = await page.MapBuildPage._dropServed(o, S, 'ctf', v.keys.map, 1);
    assert.strictEqual(S.confirmed, true);
    assert.deepStrictEqual(Array.from(dropped).sort(), v.prods.map((p) => p[0]).filter((k) => v.kinds.indexOf(k) < 0).sort());
    assert.deepStrictEqual(Array.from(idb.data.keys()).sort(), ['built|a|ctf', other[0]].concat(v.kinds).sort());
    // another build of the variant (another map key) in this page: nothing of it dropped
    idb = fakeIdb(initial); page = loadPage(idb, { BattleVehicles: BV }); page.BullbaGameFolder = { MOD_DIR: 'mods/configs/local.armor_inspector' };
    assert.deepStrictEqual(Array.from(await page.MapBuildPage._dropServed(o, {}, 'ctf', 'map|a|ctf|k0', 1)), []);
    assert.strictEqual(idb.log.deletes.length, 0);
  });

  // ---- the owner's case 18.12 22:11 (1.61, in the game): Pilsen 'plant kind product missing' ----------------------------
  // His session: Prohorovka (map A) opened from IndexedDB, published into the store, its IndexedDB copy dropped (the drop
  // took the 58 plant kind / texture products the variant names); then Pilsen (map B, built 12.12 under client
  // v.2.4.2.1, now v.2.4.2.2) opened: its built| record's client differs -> the mod asked for the raw set -> the map
  // record found under the raw set's keys -> its poplar kind (shared with Prohorovka) read from IndexedDB: gone.
  // (Measured in his IndexedDB: map|114_czech|comp7|e69186573423b7b9~chunks and built|114_czech|comp7|chunks client
  // v.2.4.2.1 present, the poplar kind's record deleted in the log after 21:14; the store's Prohorovka variant names it.)
  const CFG = 'file:///C:/G/mods/configs/local.armor_inspector/';
  const K = 'kind|vegetation/broadleaves/poplar/poplar_regular.srt|2964841684|2|p3', TX = 'ptex|vegetation/broadleaves/poplar/poplar_am.dds|965368592|128|p3';
  const stub = () => ({ trees: { kinds: [{ kindKey: K, texKeys: { leaf: TX }, geo: [{ n: 3 }], tex: { leaf: { w: 2 } } }] } });
  const kindProd = () => ({ geo: [{ p: new Float32Array([0, 1, 2]), uv: new Float32Array([0, 1]), i: new Uint16Array([0, 1, 2]) }] });
  /* the game's page: classic scripts from a fake game folder, MapBuild loaded, a fake build worker */
  function gamePage(idb, disk, worker) {
    const page = loadPage(idb, { Uint32Array, Int32Array, Float64Array, Int8Array, Int16Array, Uint8ClampedArray, DataView, Number, TextDecoder, TextEncoder, atob: (s) => Buffer.from(s, 'base64').toString('binary') });
    page.document = { createElement: () => ({ remove() {} }), head: { appendChild(s) { setTimeout(() => { const t = disk.get(s.src.replace(/\?.*$/, '')); if (t == null) s.onerror(); else { vm.runInContext(t, page); s.onload(); } }, 0); } } };
    vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'mapbuild.js'), 'utf8'), page);
    vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'mapbuild9.js'), 'utf8'), page);
    page.BullbaGameFolder = { MOD_DIR: 'mods/configs/local.armor_inspector', worker: worker || (() => { throw new Error('a build was started'); }) };
    return page;
  }
  const manB = { arena: 'b', version: 7, files: [{ name: 'space.bin', path: 'spaces/b/space.bin', crc: 11 }], res: [], parts: [] };
  function pilsenSession() {
    // Prohorovka: its variant in IndexedDB, built under the client of today; Pilsen: built under the client before
    const a = { arena: 'arena|a|ka~chunks', map: 'map|a|domination|ka~chunks' };
    const disk = new Map(), idb = fakeIdb(), page = gamePage(idb, disk);
    const kb = page.MapBuild.keys(manB, 'comp7', 'chunks');
    [[a.arena, { arena: 'a' }], [a.map, stub()], [K, kindProd()], [TX, { rgba: new Uint8Array([1, 2, 3, 4]) }],
      ['built|a|domination|chunks', { keys: a, client: 'v2', builder: page.MapBuild.VERSION }],
      [kb.arena, { arena: 'b' }], [kb.map, stub()], ['built|b|comp7|chunks', { keys: kb, client: 'v1', builder: page.MapBuild.VERSION }]].forEach((p) => idb.data.set(p[0], p[1]));
    disk.set(CFG + 'mapraw/b/manifest.js', 'MapRaw.manifest(' + JSON.stringify(manB) + ');');
    return { a, kb, disk, idb, page };
  }
  const oB = (asks) => ({ arena: 'b', gameplay: 'comp7', extent: 'chunks', client: 'v2', rawRoot: '../mapraw/', builderBase: 'playback/', ask: async (q) => { asks.push(q); } });

  await test("the owner's Pilsen: Prohorovka published and its copy dropped, then Pilsen opens from IndexedDB with its plant kinds", async () => {
    const P = pilsenSession();
    // Prohorovka into the store (the mod placed its packs and document), confirmed in the game, its copy dropped
    const entry = { keys: P.a, kinds: [K, TX], res: [], builder: P.page.MapBuild.VERSION, resv: 'p3', sig: 'S1', recipe: [], recipeFull: false, at: 1, by: 'game' };
    const pub = MS.publication(null, 'a', 'domination|chunks', entry, [P.a.arena, P.a.map, K, TX].map((k) => [k, P.idb.data.get(k)]));
    pub.files.forEach((f) => P.disk.set(CFG + 'mapstore/' + f.name, Buffer.from(f.bytes).toString('utf8')));
    const oA = { arena: 'a', gameplay: 'domination', extent: 'chunks', rawRoot: '../mapraw/', builderBase: 'playback/', ask: async () => {} };
    const S = {};
    await P.page.MapBuildPage._dropServed(oA, S, 'domination|chunks', P.a.map, 1);
    assert.strictEqual(S.confirmed, true);
    assert.ok(!P.idb.data.has(P.a.map), "Prohorovka's map record dropped (the store serves it)");
    assert.ok(P.idb.data.has(K) && P.idb.data.has(TX), 'the plant kind Pilsen names is kept');
    // Pilsen opens: no build, its map from IndexedDB with the poplar kind
    const asks = [], r = await P.page.MapBuildPage.obtain(oB(asks));
    assert.strictEqual(r.info.source, 'IndexedDB');
    assert.deepStrictEqual(Array.from(r.map.trees.kinds[0].geo[0].p), [0, 1, 2]);
    assert.strictEqual(asks.length, 1, 'the mod asked once (the client of the built record differs)');
  });

  // 21.12 (backlog 216): the maps list's mark - prepared is what obtain would open with nothing built, by the same records
  await test('prepared: this client\'s built record with its products, or the store\'s fresh variant; nothing else', async () => {
    const P = pilsenSession(), arenas = [{ name: 'a', modes: [{ gameplay: 'ctf' }, { gameplay: 'domination' }] }, { name: 'b', modes: [{ gameplay: 'comp7' }] }, { name: 'c', modes: [{ gameplay: 'ctf' }] }];
    const o = { arenas, extent: 'chunks', client: 'v2', rawRoot: '../mapraw/', builderBase: 'playback/', ask: async () => { throw new Error('the mod was asked'); } };
    const plain = async (x) => JSON.parse(JSON.stringify(await P.page.MapBuildPage.prepared(x)));
    assert.deepStrictEqual(await plain(o), { a: { domination: true } }, 'a\'s built mode; not b (built under another client), not c');
    assert.deepStrictEqual(await plain(Object.assign({}, o, { extent: null })), {}, 'the other terrain extent is another map');
    const entry = { keys: P.a, kinds: [K, TX], res: [], builder: P.page.MapBuild.VERSION, resv: 'p3', sig: 'S1', recipe: [], recipeFull: false, at: 1, by: 'game' };
    const pub = MS.publication(null, 'a', 'domination|chunks', entry, [P.a.arena, P.a.map, K, TX].map((k) => [k, P.idb.data.get(k)]));
    P.idb.data.delete(P.a.map);
    assert.deepStrictEqual(await plain(o), {}, 'the record without its map: not prepared');
    pub.files.forEach((f) => P.disk.set(CFG + 'mapstore/' + f.name, Buffer.from(f.bytes).toString('utf8')));
    P.disk.set(CFG + 'mapstore/packages.js', 'MapStore.packages(' + JSON.stringify({ sig: 'S1', client: null, at: 1 }) + ');');
    assert.deepStrictEqual(await plain(o), { a: { domination: true } }, 'the shared store holds it: prepared');
    P.disk.set(CFG + 'mapstore/packages.js', 'MapStore.packages(' + JSON.stringify({ sig: 'S2', client: null, at: 1 }) + ');');
    assert.deepStrictEqual(await plain(o), {}, 'the game\'s packages changed since: not prepared');
    assert.strictEqual(P.idb.log.puts.length + P.idb.log.deletes.length, 0, 'looking writes nothing');
  });

  await test("the owner's IndexedDB as 1.61 left it (the kind gone): Pilsen's map record dropped and the map built again", async () => {
    const P = pilsenSession(), asks = [], sent = [];
    P.idb.data.delete(K); P.idb.data.delete(TX);
    P.page.BullbaGameFolder.worker = () => {
      const w = { stop() {}, postMessage(m) { sent.push(m); setTimeout(() => w.onmessage({ data: { arena: { arena: 'b' }, map: { built: true, trees: { kinds: [] } }, keys: m.keys, times: {}, store: { products: 0, packs: 0 }, made: { kinds: [K, TX], res: [] } } }), 0); } };
      return w;
    };
    const r = await P.page.MapBuildPage.obtain(oB(asks));
    assert.strictEqual(r.info.source, 'built');
    assert.strictEqual(r.map.built, true);
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].keys.map, P.kb.map);
    assert.ok(P.idb.log.deletes.indexOf(P.kb.map) >= 0, 'the unusable map record dropped');
    assert.strictEqual(r.info.times.kindsMissing, true);
  });

  await test('a map built with plant kinds and arena taken from the store keeps them in IndexedDB with its record', async () => {
    // the build worker (real) with the builder's build stubbed: it reads the kind and the arena through its cache
    const idb = fakeIdb(), out = [], files = {};
    const man = { arena: 'b', version: 7, files: [], parts: [], res: [{ path: 'vegetation/broadleaves/poplar/poplar_regular.srt', crc: 2964841684 }, { path: 'vegetation/broadleaves/poplar/poplar_am.dds', crc: 965368592 }] };
    const sk = { arena: 'arena|b|kb', fit: 'fit|b|kb', relief: 'relief|b|kb', map: 'map|b|comp7|kb' };
    const pub = MS.publication(null, 'b', 'ctf', { keys: { arena: sk.arena, map: 'map|b|ctf|kb' }, kinds: [K, TX], res: [] },
      [[sk.arena, { arena: 'b', terrain: { h: new Float32Array([1]) } }], ['map|b|ctf|kb', stub()], [K, kindProd()], [TX, { rgba: new Uint8Array([9, 9, 9, 9]) }]]);
    pub.files.forEach((f) => { files[CFG + 'mapstore/' + f.name] = Buffer.from(f.bytes).toString('utf8'); });
    const page = loadPage(idb);
    const w = vm.createContext({ console, performance, Set, Map, Uint8Array, Uint16Array, Float32Array, Float64Array, Int32Array, Uint32Array, Int8Array, Int16Array, Uint8ClampedArray, ArrayBuffer, DataView, JSON, Object, Array, Math, Promise, Error, String, Number, Date, TextEncoder, TextDecoder, IDBKeyRange: { bound: () => null }, atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64') });
    w.self = w; w.indexedDB = idb.api; w.postMessage = (m) => out.push(m);
    w.importScripts = function () {
      for (const u of arguments) {
        vm.runInContext(files[u] != null ? files[u] : fs.readFileSync(path.join(WEB, decodeURIComponent(u.slice(BASE.length))), 'utf8'), w);
        if (/mapbuild9\.js$/.test(u)) {
          w.MapBuild.build = async (raw, o) => {
            const kp = o.cache.get(K), tp = o.cache.get(TX);
            assert.ok(kp && tp && o.have.arena, 'the store gave the kind, its texture and the arena');
            const kind = { name: 'poplar', geo: [{ n: 3, p: kp.geo[0].p, uv: kp.geo[0].uv, i: kp.geo[0].i }], tex: { leaf: { w: 2, rgba: tp.rgba } } };
            return { arena: o.have.arena, map: { trees: { kinds: [kind] } }, kindKeys: [{ kind: K, tex: { leaf: TX } }], times: {} };
          };
        }
      }
    };
    vm.runInContext('(' + page.MapBuildPage._workerMain.toString() + ')()', w);
    const at = {}, urls = {};
    Object.keys(pub.doc.packs).forEach((id) => { urls[id] = CFG + 'mapstore/' + MS.packName(id); pub.doc.packs[id].keys.forEach((k) => { at[k] = id; }); });
    await w.onmessage({ data: { base: BASE + 'playback/', rawBase: CFG + 'mapraw/b/', manifest: man, keys: sk, gameplay: 'comp7', store: { urls, at } } });
    assert.strictEqual(out.length, 1); assert.ok(!out[0].error, out[0].error);
    assert.ok(idb.data.has(sk.map), 'the map record kept');
    [K, TX, sk.arena].forEach((k) => assert.ok(idb.data.has(k), k + ' kept in IndexedDB with the record'));
    assert.deepStrictEqual(Array.from(idb.data.get(TX).rgba), [9, 9, 9, 9]);
  });

  // ---- 21.12 (the user on 1.64, Paris' ground black in the south; tests/test_map_global_aspect.cjs): a map whose chunk
  // area is not square, stored before glob.pz, is built again under new keys; a square map's stored map stays as it is
  const chunkNames = (nx, nz) => { const o = []; for (let x = -5; x < nx - 5; x++) for (let z = -5; z < nz - 5; z++) o.push('chunk/' + (x & 0xffff).toString(16).padStart(4, '0') + (z & 0xffff).toString(16).padStart(4, '0') + '/heights'); return o; };
  const manOf = (arena, nx, nz) => ({ arena, version: 7, res: [], parts: [], files: [{ name: 'space.bin', path: 'spaces/' + arena + '/space.bin', crc: 11 }]
    .concat(chunkNames(nx, nz).map((n) => ({ name: n, path: 'spaces/' + arena + '/' + n.slice(6, 14) + 'o.cdata_processed', crc: 7, memberCrc: 8 }))) });
  function keys164(page, man, gameplay) {   // MB.inputKey as builds up to 1.64 made it (no '|glob-axes')
    const parts = man.files.map((e) => e.name + ':' + e.path + ':' + e.crc + ':' + (e.memberCrc || '') + ':' + (e.section || '') + ':' + (e.firstLevel || '')).sort();
    const h1 = page.MapBuild.fnv(page.MapBuild.VERSION + '|' + parts.join('|')), h2 = page.MapBuild.fnv(parts.join('#'), 0x1234567), k = ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
    return { arena: 'arena|' + man.arena + '|' + k, relief: 'relief|' + man.arena + '|' + k, fit: 'fit|' + man.arena + '|' + k, map: 'map|' + man.arena + '|' + gameplay + '|' + k };
  }
  function storedBefore(arena, nx, nz) {   // a map built by 1.64 and kept in IndexedDB under this client
    const disk = new Map(), idb = fakeIdb(), sent = [], page = gamePage(idb, disk), man = manOf(arena, nx, nz), old = keys164(page, man, 'ctf');
    const glob = { x0: -500, z0: -500, px: 1000 / 4096, w: 16, h: 16, extent: [-500, -500, 500, -500 + nz * 100] };
    [[old.arena, { arena, glob }], [old.map, { trees: { kinds: [] } }], ['built|' + arena + '|ctf', { keys: old, client: 'v2', builder: page.MapBuild.VERSION }]].forEach((p) => idb.data.set(p[0], p[1]));
    disk.set(CFG + 'mapraw/' + arena + '/manifest.js', 'MapRaw.manifest(' + JSON.stringify(man) + ');');
    page.BullbaGameFolder.worker = () => {
      const w = { stop() {}, postMessage(m) { sent.push(m); setTimeout(() => w.onmessage({ data: { arena: { arena, glob: Object.assign({}, glob, { pz: 1200 / 4096 }) }, map: { built: true, trees: { kinds: [] } }, keys: m.keys, times: {}, store: { products: 0, packs: 0 }, made: { kinds: [], res: [] } } }), 0); } };
      return w;
    };
    const o = { arena, gameplay: 'ctf', client: 'v2', rawRoot: '../mapraw/', builderBase: 'playback/', ask: async () => {} };
    return { page, man, old, sent, o };
  }
  await test('Paris stored by 1.64 (10 x 12 chunks, no glob.pz): built again, under keys of its own', async () => {
    const P = storedBefore('p', 10, 12), r = await P.page.MapBuildPage.obtain(P.o);
    assert.strictEqual(r.info.source, 'built');
    assert.strictEqual(P.sent.length, 1);
    assert.notStrictEqual(P.sent[0].keys.arena, P.old.arena, 'the old arena product is not taken by its key');
    assert.notStrictEqual(P.sent[0].keys.map, P.old.map);
    assert.strictEqual(r.info.times.staleGlob, true);
  });
  await test('a square map stored by 1.64 (14 x 14 chunks, no glob.pz): opened as stored, its keys unchanged', async () => {
    const P = storedBefore('q', 14, 14), r = await P.page.MapBuildPage.obtain(P.o);
    assert.strictEqual(r.info.source, 'IndexedDB');
    assert.strictEqual(P.sent.length, 0, 'nothing built');
    assert.deepStrictEqual(Object.assign({}, P.page.MapBuild.keys(P.man, 'ctf')), P.old);
  });

  console.log(passed + ' passed');
}()).catch((e) => { console.error(e); process.exit(1); });
