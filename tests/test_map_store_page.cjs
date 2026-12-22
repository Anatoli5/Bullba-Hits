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
const RAW_VERSION = require('../web/playback/map-raw.js').MANIFEST_VERSION;   // the raw set's format the page reads

const WEB = path.join(__dirname, '..', 'web');
const BASE = 'file:///C:/G/mods/configs/local.armor_inspector/web/';
let passed = 0;
async function test(name, fn) {
  try { await fn(); } catch (e) { process.exitCode = 1; console.log('FAILED - ' + name + '\n' + (e && e.stack || e)); return; }
  passed++; console.log('ok - ' + name);
}

/* IndexedDB 'bullba-map-build' as a Map; every open and every write recorded */
function fakeIdb(initial) {
  const data = new Map(initial || []), log = { opens: 0, puts: [], deletes: [] };
  function req(fn) { const r = {}; setTimeout(() => { try { r.result = fn(); if (r.onsuccess) r.onsuccess(); } catch (e) { r.error = e; if (r.onerror) r.onerror(); } }, 0); return r; }
  const db = {
    transaction() {
      const tx = {};
      tx.objectStore = () => ({
        get: (k) => req(() => structuredClone(data.get(k))),   // a copy each time, as a browser gives it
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
function entryOf(v) { return { keys: v.keys, kinds: v.kinds, res: v.res, builder: 'B', resv: 'p3', sig: 'S1', recipe: [], at: 1, by: 'game' }; }

/* the page's script in a sandbox: window, location, indexedDB */
function loadPage(idb, extra) {
  const ctx = vm.createContext(Object.assign({ console, setTimeout, Promise, URL, performance, Set, Map, Uint8Array, Float32Array, Uint16Array, ArrayBuffer, JSON, Object, Array, String, Math, Date, Error, IDBKeyRange: { bound: () => null } }, extra || {}));
  ctx.window = ctx; ctx.self = ctx; ctx.location = { href: BASE + 'playback.html' }; ctx.indexedDB = idb.api;
  ctx.MapStore = MS; ctx.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
  // 21.12: the switch 'no copy of its own' is off as shipped (backlog 221: the user's choice); the tests of what it does
  // turn it on - `extra.shipped` leaves it
  const src = fs.readFileSync(path.join(WEB, 'playback', 'mapbuild-page.js'), 'utf8'), on = src.replace('var DROP_OWN_COPY = false;', 'var DROP_OWN_COPY = true;');
  assert.notStrictEqual(on, src, 'the switch as shipped');
  // `extra.ownFirst`: the trial of 21.12 (maps read from the shared store first) switched back
  const text = extra && extra.shipped ? src : on;
  vm.runInContext(extra && extra.ownFirst ? text.replace('var STORE_FIRST = true;', 'var STORE_FIRST = false;') : text, ctx);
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
  const manB = { arena: 'b', version: RAW_VERSION, files: [{ name: 'space.bin', path: 'spaces/b/space.bin', crc: 11 }], res: [], parts: [] };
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
    const entry = { keys: P.a, kinds: [K, TX], res: [], builder: P.page.MapBuild.VERSION, resv: 'p3', sig: 'S1', recipe: [], at: 1, by: 'game' };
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
    const entry = { keys: P.a, kinds: [K, TX], res: [], builder: P.page.MapBuild.VERSION, resv: 'p3', sig: 'S1', recipe: [], at: 1, by: 'game' };
    const pub = MS.publication(null, 'a', 'domination|chunks', entry, [P.a.arena, P.a.map, K, TX].map((k) => [k, P.idb.data.get(k)]));
    P.idb.data.delete(P.a.map);
    assert.deepStrictEqual(await plain(o), {}, 'the record without its map: not prepared');
    pub.files.forEach((f) => P.disk.set(CFG + 'mapstore/' + f.name, Buffer.from(f.bytes).toString('utf8')));
    P.disk.set(CFG + 'mapstore/packages.js', 'MapStore.packages(' + JSON.stringify({ sig: 'S1', client: null, at: 1, maps: ['a'] }) + ');');
    assert.deepStrictEqual(await plain(o), { a: { domination: true } }, 'the shared store holds it: prepared');
    P.disk.set(CFG + 'mapstore/packages.js', 'MapStore.packages(' + JSON.stringify({ sig: 'S2', client: null, at: 1, maps: ['a'] }) + ');');
    assert.deepStrictEqual(await plain(o), {}, 'the game\'s packages changed since: not prepared');
    assert.deepStrictEqual(P.idb.log.puts.concat(P.idb.log.deletes), ['built|a|domination|chunks'], 'looking writes only what the record of before 21.12 lacked');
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
    const man = { arena: 'b', version: RAW_VERSION, files: [], parts: [], res: [{ path: 'vegetation/broadleaves/poplar/poplar_regular.srt', crc: 2964841684 }, { path: 'vegetation/broadleaves/poplar/poplar_am.dds', crc: 965368592 }] };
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
  const manOf = (arena, nx, nz) => ({ arena, version: RAW_VERSION, res: [], parts: [], files: [{ name: 'space.bin', path: 'spaces/' + arena + '/space.bin', crc: 11 }]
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

  // ---- 21.12 (backlog 222, 223, 224, 198; outputs/map-storage-audit-2026-12-21.md): one stored map every page reads -------
  // A small game folder (disk: path -> bytes or text), the real publishing worker and the real build worker with the
  // builder's build() stubbed and counted; the game's page (the mod's upload channel) or one outside it (folder handles,
  // the real game-folder.js reader).
  const MOD = 'mods/configs/local.armor_inspector/', TOP = 'file:///C:/G/';
  const textOf = (b) => (typeof b === 'string' ? b : Buffer.from(b).toString('utf8'));
  function world() {
    const disk = new Map(), W = { disk, builds: 0, sent: [], collected: 0 };
    ['map-store.js', 'game-folder.js', 'battle/vehicles.js', 'playback/sky.js', 'playback/mapbuild.js', 'playback/mapbuild9.js', 'playback/replay-files.js', 'playback/map-raw.js']
      .forEach((n) => disk.set(MOD + 'web/' + n, fs.readFileSync(path.join(WEB, n), 'utf8')));
    const at = (url) => { const u = new URL(url).href.replace(/[?#].*$/, ''); return u.indexOf(TOP) === 0 ? u.slice(TOP.length) : u; };
    W.sig = (sig, checked) => disk.set(MOD + 'mapstore/packages.js', 'MapStore.packages(' + JSON.stringify({ sig, client: null, at: 1, checked: checked ? sig : null,
      maps: Array.from(disk.keys()).map((k) => (/mapstore\/maps\/(.*)\.js$/.exec(k) || [])[1]).filter(Boolean) }) + ');');
    // the mod's check of the stored maps (map_raw.check_steps), its outcome: still the game's files -> marked, else deleted
    W.check = (sig, changed) => {
      Array.from(disk.keys()).filter((k) => /mapstore\/maps\//.test(k)).forEach((k) => {
        const arena = /maps\/(.*)\.js$/.exec(k)[1], doc = W.doc(arena);
        if ((changed || []).indexOf(arena) >= 0) { Object.keys(doc.packs).forEach((id) => disk.delete(MOD + 'mapstore/packs/' + id + '.js')); disk.delete(k); disk.delete(MOD + 'mapraw/' + arena + '/manifest.js'); return; }
        Object.keys(doc.variants).forEach((v) => { doc.variants[v].sig = sig; });
        disk.set(k, Buffer.from(MS.docText(doc)).toString('utf8'));
      });
      W.sig(sig, true);
    };
    W.prepared = async (page, more) => {
      const o = Object.assign({ client: null, rawRoot: '../mapraw/', builderBase: 'playback/', arenas: W.arenas }, page.READER ? { reader: page.READER, ask: null } : { ask: async () => { throw new Error('the mod was asked'); } }, more || {});
      return JSON.parse(JSON.stringify(await page.MapBuildPage.prepared(o)));
    };
    W.arenas = ['11_murovanka', '37_caucasus', '04_himmelsdorf'].map((name) => ({ name, modes: [{ gameplay: 'ctf' }, { gameplay: 'comp7' }] }));
    W.raw = (man) => { disk.set(MOD + 'mapraw/' + man.arena + '/manifest.js', 'MapRaw.manifest(' + JSON.stringify(man) + ');\n'); disk.set(MOD + 'mapraw/' + man.arena + '/part-000.js', ''); };
    W.doc = (arena) => { const b = disk.get(MOD + 'mapstore/maps/' + arena + '.js'); return b ? MS.parseDoc(textOf(b).replace(/\/\*mapstore:.*$/m, ''), arena) : null; };
    // a worker of the page: its main in a context of its own, its scripts from the disk (outside the game: from the files given)
    W.worker = (idb) => (main, files) => {
      const w = vm.createContext({ console, performance, Set, Map, Uint8Array, Uint16Array, Float32Array, Float64Array, Int32Array, Uint32Array, Int8Array, Int16Array, Uint8ClampedArray, ArrayBuffer, DataView, JSON, Object, Array, Math, Promise, Error, String, Number, Date, TextEncoder, TextDecoder, URL, setTimeout, IDBKeyRange: { bound: () => null }, atob: (x) => Buffer.from(x, 'base64').toString('binary'), btoa: (x) => Buffer.from(x, 'binary').toString('base64') });
      const outer = { stop() {}, postMessage(m) { Promise.resolve(w.onmessage({ data: m })).catch((e) => outer.onmessage({ data: { error: String(e) } })); } };
      w.self = w; w.indexedDB = idb.api; w.postMessage = (m) => outer.onmessage({ data: m });
      w.importScripts = function () {
        for (const u of arguments) {
          const href = new URL(u).href;
          if (files && !files[href]) throw new Error('the browser does not import ' + href);
          const t = disk.get(at(href)); if (t == null) throw new Error('no script ' + href);
          vm.runInContext(textOf(t), w);
          if (/mapbuild9\.js$/.test(href)) w.MapBuild.build = async (raw, o) => {
            W.builds++;
            if (W.needs && W.needs.length) {   // the build needs what was held back (mapbuild.js opts.more)
              try { raw.manifest = await o.more(W.needs); } catch (x) { throw Object.assign(new Error('the map needs ' + W.needs[0]), { heldMissing: W.needs[0] }); }
            }
            if (!o.cache.get(K)) o.cache.put(K, kindProd());
            if (!o.cache.get(TX)) o.cache.put(TX, { rgba: new Uint8Array([1, 2, 3, 4]) });
            const kp = o.cache.get(K), kind = { name: 'poplar', geo: [{ n: 3, p: kp.geo[0].p, uv: kp.geo[0].uv, i: kp.geo[0].i }], tex: { leaf: { w: 2, rgba: o.cache.get(TX).rgba } } };
            return { arena: o.have.arena || { arena: raw.manifest.arena }, fit: o.minimapFit && !o.have.fit ? { cells: new Float32Array([1]) } : null, map: { gameplay: o.gameplay, trees: { kinds: [kind] } }, kindKeys: [{ kind: K, tex: { leaf: TX } }], times: {} };
          };
          if (/map-raw\.js$/.test(href)) {   // the packages read outside the game: the manifest they give now
            w.BullbaMapRaw.Packs = function () { this.p = { index: async () => {} }; };
            w.BullbaMapRaw.collect = async () => { W.collected++; return { manifest: W.packagesNow, bytes: {}, recipe: {}, deps: {}, report: {} }; };
          }
        }
      };
      vm.runInContext('(' + main.toString() + ')()', w);
      return outer;
    };
    // the game's page, opened anew: its browser's IndexedDB stays
    W.game = (idb) => {
      const page = loadPage(idb, { shipped: W.shipped, ownFirst: W.ownFirst, Uint32Array, Int32Array, Float64Array, Int8Array, Int16Array, Uint8ClampedArray, DataView, Number, TextDecoder, TextEncoder, atob: (x) => Buffer.from(x, 'base64').toString('binary') });
      page.document = { createElement: () => ({ remove() {} }), head: { appendChild(x) { setTimeout(() => { const t = disk.get(at(x.src)); if (t == null) x.onerror(); else { vm.runInContext(textOf(t), page); x.onload(); } }, 0); } } };
      ['mapbuild.js', 'mapbuild9.js'].forEach((n) => vm.runInContext(disk.get(MOD + 'web/playback/' + n), page));
      page.BullbaGameFolder = { MOD_DIR: MOD.slice(0, -1), worker: W.worker(idb) };
      page.BullbaHost = { canSend: () => true, upload: async (purpose, b) => { const t = textOf(b), n = /\/\*mapstore:(.*?)\*\/\n$/.exec(t)[1]; W.sent.push(n); disk.set(MOD + 'mapstore/' + n, t); return { state: 'done', sentChunks: 1 }; } };
      return page;
    };
    // the folder's handles (File System Access): a File is a snapshot, one changed since is not read
    function dirHandle(p) {
      const under = () => Array.from(disk.keys()).filter((k) => k.indexOf(p) === 0).map((k) => k.slice(p.length));
      return { kind: 'directory', name: p.split('/').slice(-2)[0], queryPermission: async () => 'granted',
        async getDirectoryHandle(n, o) { if (!(o && o.create) && !under().some((k) => k.indexOf(n + '/') === 0)) throw new Error('no folder ' + p + n); return dirHandle(p + n + '/'); },
        async getFileHandle(n, o) { if (!disk.has(p + n) && !(o && o.create)) throw new Error('no file ' + p + n); return fileHandle(p + n); },
        async * values() { const seen = new Set(); for (const k of under()) { const n = k.split('/')[0]; if (!seen.has(n)) { seen.add(n); yield k === n ? fileHandle(p + n) : dirHandle(p + n + '/'); } } } };
    }
    function fileHandle(p) {
      return { kind: 'file', name: p.split('/').pop(),
        async getFile() { const v = disk.get(p), b = Buffer.from(typeof v === 'string' ? v : Buffer.from(v)); return { size: b.length, lastModified: 0, arrayBuffer: async () => { if (disk.get(p) !== v) throw new Error('changed'); return new Uint8Array(b).buffer; } }; },
        async createWritable() { const c = []; return { write: async (b) => { c.push(Buffer.from(b)); }, close: async () => { W.sent.push(p); disk.set(p, new Uint8Array(Buffer.concat(c))); }, abort: async () => {} }; } };
    }
    // a page outside the game, from disk: the real game-folder.js; `pk` what the game's packages hold now
    W.outside = (idb, pk) => {
      const page = W.game(idb); delete page.BullbaHost;
      vm.runInContext(disk.get(MOD + 'web/game-folder.js'), page);
      page.BullbaGameFolder.worker = W.worker(idb);
      page.BattleVehicles = { Packages: { of: () => ({ signatureList: async () => pk.list, find: async (p) => (p in pk.crcs ? [0, 0, 0, 0, 0, pk.crcs[p]] : null), chunks: async () => pk.chunks || [] }) } };
      page.READER = page.BullbaGameFolder.reader(dirHandle(''));
      return page;
    };
    W.open = async (page, arena, more) => {
      const asks = [], o = Object.assign({ arena, gameplay: 'ctf', client: 'v1', rawRoot: '../mapraw/', builderBase: 'playback/', minimapFit: !!page.MapBuild.MINIMAP_RENDERED[arena] },
        page.READER ? { reader: page.READER, ask: null } : { ask: async (q) => { asks.push(q); if (W.mod) W.mod(q); } }, more || {});
      const r = await page.MapBuildPage.obtain(o), S = r.info.worker.store;
      for (let i = 0; i < 400 && (S.publish === 'waiting' || (S.publish && !S.settled)); i++) await new Promise((k) => setTimeout(k, 5));
      return { r, S, asks };
    };
    return W;
  }
  const manFor = (arena, crc, sig) => Object.assign({ arena, version: RAW_VERSION }, sig ? { sig } : {}, { files: [{ name: 'space.bin/BWT2', path: 'spaces/' + arena + '/space.bin', pkg: arena + '.pkg', crc, part: 0 }], res: [{ path: 'p/m.model', crc: 5, part: 0 }], parts: ['part-000.js'] });

  await test('backlog 222: a map without a minimap fit (real keys, which name one) is published whole; a map with one carries it', async () => {
    const W = world(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1')); W.raw(manFor('05_prohorovka', 12, 'S1'));
    const idb = fakeIdb(), a = await W.open(W.game(idb), '11_murovanka');
    assert.strictEqual(a.r.info.source, 'built');
    assert.strictEqual(a.S.publish, 'done');
    assert.ok(!W.doc('11_murovanka').variants.ctf.keys.fit, 'the entry names no product nobody made');
    const again = await W.open(W.game(fakeIdb()), '11_murovanka');   // another browser
    assert.strictEqual(again.r.info.source, 'store'); assert.strictEqual(W.builds, 1);
    const p = await W.open(W.game(idb), '05_prohorovka'), e = W.doc('05_prohorovka').variants.ctf;
    assert.strictEqual(p.S.publish, 'done');
    assert.ok(e.keys.fit && MS.locate(W.doc('05_prohorovka')).has(e.keys.fit), 'the fit made is in the store');
  });

  await test('backlog 224: after a client update a stored map whose files did not change is not built, and is fresh for the next opening', async () => {
    const W = world(), idb = fakeIdb(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1'));
    await W.open(W.game(idb), '11_murovanka');
    assert.strictEqual(W.builds, 1);
    W.sig('S2'); W.raw(manFor('11_murovanka', 11, 'S2')); W.sent.length = 0;
    const one = await W.open(W.game(idb), '11_murovanka', { client: 'v2' });
    assert.strictEqual(W.builds, 1, 'the first opening after the update built nothing');
    assert.strictEqual(one.r.info.source, 'store');
    assert.deepStrictEqual(W.sent, ['maps/11_murovanka.js'], 'the document alone is written');
    assert.strictEqual(W.doc('11_murovanka').variants.ctf.sig, 'S2');
    const two = await W.open(W.game(idb), '11_murovanka', { client: 'v2' });
    assert.strictEqual(two.r.info.source, 'store'); assert.strictEqual(two.S.how, 'signature');
    assert.strictEqual(two.asks.length, 0, 'the mod is not asked'); assert.strictEqual(W.builds, 1);
  });

  await test('backlog 224 outside the game: a map the game stored, its files unchanged, is not built from the packages', async () => {
    const W = world(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1'));
    await W.open(W.game(fakeIdb()), '11_murovanka');
    W.disk.delete(MOD + 'mapraw/11_murovanka/manifest.js'); W.packagesNow = manFor('11_murovanka', 11);
    const pk = { list: [['a.pkg', 2, 2]], crcs: {} }, one = await W.open(W.outside(fakeIdb(), pk), '11_murovanka', { client: 'v2' });
    assert.strictEqual(W.collected, 1); assert.strictEqual(W.builds, 1);
    assert.strictEqual(one.r.info.source, 'store');
    assert.strictEqual(W.doc('11_murovanka').variants.ctf.sig, MS.signature(pk.list));
    const two = await W.open(W.outside(fakeIdb(), pk), '11_murovanka', { client: 'v2' });
    assert.strictEqual(two.S.how, 'signature'); assert.strictEqual(W.collected, 1);
  });

  await test('a stored map whose pack cannot be read: built once, this browser keeps its own copy', async () => {
    const W = world(), idb = fakeIdb(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1'));
    await W.open(W.game(idb), '11_murovanka');
    Object.keys(W.doc('11_murovanka').packs).forEach((id) => W.disk.delete(MOD + 'mapstore/packs/' + id + '.js'));
    await W.open(W.game(idb), '11_murovanka'); assert.strictEqual(W.builds, 2);
    const r = await W.open(W.game(idb), '11_murovanka');
    assert.strictEqual(r.r.info.source, 'IndexedDB'); assert.strictEqual(W.builds, 2);
  });

  await test('backlog 223 in the game: a raw set of other packages is not read, nor a map recorded from one', async () => {
    const W = world(), idb = fakeIdb(), page = W.game(idb), old = manFor('37_caucasus', 1), now = manFor('37_caucasus', 2, 'S2');
    W.sig('S2'); W.raw(old);
    await assert.rejects(page.MapBuildPage.manifest('37_caucasus', '../mapraw/'), /other game files/);
    // the owner's Caucasus: the old set's map kept under the new client's name (a record of 1.67: no signature)
    const ok = page.MapBuild.keys(old, 'ctf');
    [[ok.arena, { arena: 'old' }], [ok.map, { trees: { kinds: [] } }], ['built|37_caucasus|ctf', { keys: ok, client: 'v2', builder: page.MapBuild.VERSION }]].forEach((p) => idb.data.set(p[0], p[1]));
    W.mod = () => W.raw(now);   // the mod makes the set anew
    const a = await W.open(page, '37_caucasus', { client: 'v2' });
    assert.strictEqual(a.r.info.source, 'built'); assert.strictEqual(a.asks.length, 1);
    assert.strictEqual(W.doc('37_caucasus').variants.ctf.keys.map, page.MapBuild.keys(now, 'ctf').map);
  });

  await test('a map kept by 1.67 (no signature) of unchanged files: checked once against the raw set, not built, published', async () => {
    const W = world(), idb = fakeIdb(), page = W.game(idb), man = manFor('04_himmelsdorf', 3, 'S1'), k = page.MapBuild.keys(man, 'ctf');
    W.sig('S1'); W.raw(man);
    [[k.arena, { arena: 'h' }], [k.map, { trees: { kinds: [] } }], ['geo|p/m.model|5|p3', { x: 1 }], ['built|04_himmelsdorf|ctf', { keys: k, client: 'v1', builder: page.MapBuild.VERSION, res: ['geo|p/m.model|5|p3'] }]].forEach((p) => idb.data.set(p[0], p[1]));
    const a = await W.open(page, '04_himmelsdorf');
    assert.strictEqual(a.r.info.source, 'IndexedDB'); assert.strictEqual(a.S.publish, 'done'); assert.strictEqual(W.builds, 0);
    assert.deepStrictEqual(Array.from(W.doc('04_himmelsdorf').variants.ctf.res), ['geo|p/m.model|5|p3'], 'its resources\' products with it');
  });

  await test('backlog 223 outside the game: a raw set is taken only when the packages hold its files', async () => {
    for (const [crc, chunks, taken] of [[11, [], true], [12, [], false], [11, ['spaces/11_murovanka/00000000o.cdata_processed'], false]]) {
      const W = world(); W.raw(manFor('11_murovanka', 11)); W.packagesNow = manFor('11_murovanka', crc);
      const page = W.outside(fakeIdb(), { list: [['a.pkg', 1, 1]], crcs: { 'spaces/11_murovanka/space.bin': crc, 'p/m.model': 5 }, chunks });
      const a = await W.open(page, '11_murovanka');
      assert.strictEqual(a.r.info.from === 'packages', !taken, 'crc ' + crc + ', chunks ' + chunks.length);
      assert.strictEqual(a.r.info.keys.map, page.MapBuild.keys(W.packagesNow, 'ctf').map);
    }
  });

  await test('a map kept outside the game from files the packages no longer hold: not opened, not published, built from the files of now', async () => {
    const W = world(), idb = fakeIdb(), page = W.outside(idb, { list: [['a.pkg', 2, 2]], crcs: { 'spaces/a/space.bin': 2 } });
    [['arena|a|k', { arena: 'a' }], ['map|a|ctf|k', { trees: { kinds: [] } }], ['built|a|ctf', { keys: { arena: 'arena|a|k', map: 'map|a|ctf|k' }, client: 'v1', builder: page.MapBuild.VERSION, recipe: [['spaces/a/space.bin', 1]] }]].forEach((p) => idb.data.set(p[0], p[1]));
    W.packagesNow = Object.assign(manFor('a', 2), { res: [] });
    assert.deepStrictEqual(await W.prepared(page, { client: 'v1', arenas: [{ name: 'a', modes: [{ gameplay: 'ctf' }] }] }), {}, 'not marked, though the record names the client');
    const a = await W.open(page, 'a');   // a battle of the earlier client
    assert.strictEqual(a.r.info.source, 'built'); assert.strictEqual(W.doc('a').variants.ctf.keys.map, page.MapBuild.keys(W.packagesNow, 'ctf').map);
  });

  await test('backlog 198: a page from disk outside the game publishes (the real game-folder.js paths and reader)', async () => {
    const W = world(); W.raw(manFor('11_murovanka', 11));
    const page = W.outside(fakeIdb(), { list: [['a.pkg', 1, 1]], crcs: { 'spaces/11_murovanka/space.bin': 11, 'p/m.model': 5 } });
    const a = await W.open(page, '11_murovanka');
    assert.strictEqual(a.S.publish, 'done'); assert.strictEqual(a.S.publishedBy, 'browser');
    assert.ok(W.sent.length > 1 && W.sent.every((p) => p.indexOf(MOD + 'mapstore/') === 0));
    assert.strictEqual(a.S.confirmed, true);
  });

  // ---- 21.12 (backlog 221): the mark, an opening and the clean-up go by one rule - are the map's files still the game's ----
  const settle = async (S) => { for (let i = 0; i < 200 && S.tidied == null; i++) await new Promise((k) => setTimeout(k, 5)); };
  await test('backlog 221 in the game: after an update an unchanged stored map is prepared with nothing opened, a changed one is not; an opening agrees', async () => {
    const W = world(), idb = fakeIdb(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1')); W.raw(manFor('37_caucasus', 1, 'S1'));
    await W.open(W.game(idb), '11_murovanka'); await W.open(W.game(idb), '37_caucasus');
    W.sig('S1'); assert.deepStrictEqual(await W.prepared(W.game(idb)), { '11_murovanka': { ctf: true }, '37_caucasus': { ctf: true } });
    W.check('S2', ['37_caucasus']);
    assert.deepStrictEqual(await W.prepared(W.game(idb)), { '11_murovanka': { ctf: true } });
    const a = await W.open(W.game(idb), '11_murovanka', { client: 'v2' });
    assert.strictEqual(a.r.info.source, 'store'); assert.strictEqual(a.asks.length, 0); assert.strictEqual(W.builds, 2);
  });
  await test('backlog 221 outside the game: the mark after an update by the packages themselves, before the game was started', async () => {
    for (const [crc, taken] of [[11, true], [12, false]]) {
      const W = world(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1'));
      await W.open(W.game(fakeIdb()), '11_murovanka');
      const page = W.outside(fakeIdb(), { list: [['a.pkg', 2, 2]], crcs: { 'spaces/11_murovanka/space.bin': crc, 'p/m.model': 5 } });
      assert.deepStrictEqual(await W.prepared(page), taken ? { '11_murovanka': { ctf: true } } : {});
      if (!taken) continue;
      Object.keys(W.doc('11_murovanka').packs).slice(0, 1).forEach((id) => W.disk.delete(MOD + 'mapstore/packs/' + id + '.js'));
      assert.deepStrictEqual(await W.prepared(page), {}, 'a pack is gone: an opening could not read it');
    }
  });
  await test('backlog 221: the mark on this browser\'s own maps claims no more than an opening delivers', async () => {
    const W = world(), idb = fakeIdb(), page = W.game(idb), V = page.MapBuild.VERSION, one = { arenas: [W.arenas[2]], maxTexture: 4096 };
    W.sig('S1');
    const put = (rec, map, arena) => { idb.data.set('arena|04_himmelsdorf|k', arena || {}); idb.data.set('map|04_himmelsdorf|ctf|k', map); idb.data.set('built|04_himmelsdorf|ctf', Object.assign({ keys: { arena: 'arena|04_himmelsdorf|k', map: 'map|04_himmelsdorf|ctf|k' }, sig: 'S1', builder: V }, rec)); };
    const good = { trees: { kinds: [] } }, yes = { '04_himmelsdorf': { ctf: true } };
    put({}, good); assert.deepStrictEqual(await W.prepared(page, one), yes);
    put({ builder: 'old' }, good); assert.deepStrictEqual(await W.prepared(page, one), {}, 'another builder');
    put({ sig: 'S0' }, good); assert.deepStrictEqual(await W.prepared(page, one), {}, 'other packages, no raw set to tell by');
    put({}, stub()); assert.deepStrictEqual(await W.prepared(page, one), {}, 'its plant kind is gone');
    put({}, Object.assign({ atlas: { w: 8192, h: 64 } }, good)); assert.deepStrictEqual(await W.prepared(page, one), {}, 'its atlas is too large here');
    put({}, good, { glob: { extent: [-500, -500, 500, 700] } }); assert.deepStrictEqual(await W.prepared(page, one), {}, 'its ground is of before glob.pz');
    // the user's records of 1.67 (the client's name, no signature): told by the raw set the mod has checked, once
    const man = manFor('04_himmelsdorf', 3, 'S1'), k = page.MapBuild.keys(man, 'ctf'); W.raw(man);
    idb.data.set(k.arena, {}); idb.data.set(k.map, good); idb.data.set('built|04_himmelsdorf|ctf', { keys: k, client: 'v1', builder: V });
    assert.deepStrictEqual(await W.prepared(page, one), yes); assert.strictEqual(idb.data.get('built|04_himmelsdorf|ctf').sig, 'S1');
    W.raw(manFor('04_himmelsdorf', 4, 'S1')); idb.data.set('built|04_himmelsdorf|ctf', { keys: k, client: 'v1', builder: V });
    assert.deepStrictEqual(await W.prepared(page, one), {}, 'the raw set gives another map');
  });
  await test('backlog 221: the maps list in the game loads packages.js once and only the documents there are, together', async () => {
    const W = world(), idb = fakeIdb(); W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1')); W.raw(manFor('37_caucasus', 1, 'S1'));
    await W.open(W.game(idb), '11_murovanka'); await W.open(W.game(idb), '37_caucasus'); W.sig('S1');
    const page = W.game(fakeIdb()), loads = [], add = page.document.head.appendChild;
    let open = 0, most = 0;
    page.document.head.appendChild = (x) => { loads.push(x.src.replace(/^.*mapstore\/|\?.*$/g, '')); most = Math.max(most, ++open); const done = x.onload; x.onload = () => { open--; done(); }; add(x); };
    await W.prepared(page);
    assert.deepStrictEqual(loads.sort(), ['maps/11_murovanka.js', 'maps/37_caucasus.js', 'packages.js']); assert.strictEqual(most, 2);
  });
  await test('backlog 221: this browser\'s storage follows the files - what no standing record names is deleted, the rest stays', async () => {
    const W = world(), idb = fakeIdb(); W.shipped = W.ownFirst = true; W.sig('S1'); W.raw(manFor('11_murovanka', 11, 'S1')); W.raw(manFor('37_caucasus', 1, 'S1'));
    await W.open(W.game(idb), '11_murovanka'); await W.open(W.game(idb), '37_caucasus');
    assert.ok(Array.from(idb.data.keys()).some((k) => /^map\|11_murovanka/.test(k)), 'as shipped the browser keeps its own copy');
    const superseded = ['arena|11_murovanka|k0', 'map|11_murovanka|ctf|k0', 'fit|x|k0', 'geo|p/old.model|1|p3', 'kind|p/old.srt|1|2|p3'];
    superseded.forEach((k) => idb.data.set(k, {})); idb.data.set('built|05_x|ctf', { keys: { arena: 'arena|05_x|k', map: 'map|05_x|ctf|k' }, client: 'v1', builder: 'old' });
    // the packages changed and the mod has not checked yet: nothing is deleted
    W.sig('S2'); W.mod = () => W.raw(manFor('11_murovanka', 11, 'S2')); let r = await W.open(W.game(idb), '11_murovanka'); await new Promise((k) => setTimeout(k, 50));
    assert.ok(superseded.every((k) => idb.data.has(k)) && r.S.tidied === undefined);
    // checked, Caucasus changed: its map goes, Murovanka's stays with its plants and opens from here
    W.check('S2', ['37_caucasus']); W.raw(manFor('11_murovanka', 11, 'S2'));
    r = await W.open(W.game(idb), '11_murovanka'); await settle(r.S);
    assert.strictEqual(r.r.info.source, 'IndexedDB'); assert.strictEqual(W.builds, 2);
    const left = Array.from(idb.data.keys());
    assert.ok(!left.some((k) => /caucasus|05_x/.test(k) || superseded.indexOf(k) >= 0), left.join(' '));
    assert.ok(idb.data.has(K) && idb.data.has(TX) && left.some((k) => /^arena\|11_mur/.test(k)));
    assert.strictEqual((await W.open(W.game(idb), '11_murovanka')).r.info.source, 'IndexedDB');
  });
  await test('backlog 221, no copy of its own (the switch on): the map and its raw set given up once stored, the record and the plants stay; read only keeps all', async () => {
    const W = world(), idb = fakeIdb(); W.sig('S1', true); W.raw(manFor('11_murovanka', 11, 'S1'));
    const a = await W.open(W.game(idb), '11_murovanka'); await settle(a.S);
    assert.strictEqual(a.S.only, true, 'the report tells the mod');
    assert.deepStrictEqual(Array.from(idb.data.keys()).sort(), ['built|11_murovanka|ctf', K, TX].sort());
    const R = world(), own = fakeIdb(); R.raw(manFor('11_murovanka', 11));
    const page = R.outside(own, { list: [['a.pkg', 1, 1]], crcs: { 'spaces/11_murovanka/space.bin': 11, 'p/m.model': 5 } });
    page.READER.handle.queryPermission = async () => 'prompt';
    const b = await R.open(page, '11_murovanka'); await settle(b.S);
    assert.strictEqual(b.S.publish, 'read only'); assert.ok(!b.S.only);
    assert.ok(Array.from(own.data.keys()).some((k) => /^map\|/.test(k))); assert.strictEqual((await R.open(page, '11_murovanka')).r.info.source, 'IndexedDB');
  });

  // ---- 21.12 (backlog 221): the trial - maps are read from the shared store though this browser has its own copy; nothing
  // is given up for it, and one switch back the own copies serve again at once
  await test('the trial: a stored map is read from the store, its own copy and raw set stay; switched back the own copy opens it at once', async () => {
    const W = world(), idb = fakeIdb(), list = [['a.pkg', 1, 1]], sig = MS.signature(list); W.shipped = true; W.sig(sig, true); W.raw(manFor('11_murovanka', 11, sig));
    assert.strictEqual((await W.open(W.game(idb), '11_murovanka')).r.info.source, 'built');
    const own = () => Array.from(idb.data.keys()).sort(), before = own();
    assert.ok(before.some((k) => /^map\|/.test(k)) && before.some((k) => /^arena\|/.test(k)));
    const a = await W.open(W.game(idb), '11_murovanka'); await settle(a.S);
    assert.strictEqual(a.r.info.source, 'store'); assert.strictEqual(a.asks.length, 0); assert.strictEqual(W.builds, 1);
    assert.ok(!a.S.only, 'the mod is not told to give up the raw set');
    assert.deepStrictEqual(own(), before); assert.ok(W.disk.has(MOD + 'mapraw/11_murovanka/manifest.js'));
    // outside the game the same
    const out = W.outside(idb, { list, crcs: { 'spaces/11_murovanka/space.bin': 11, 'p/m.model': 5 } });
    assert.strictEqual((await W.open(out, '11_murovanka')).r.info.source, 'store');
    // the store cannot be read: the own copy opens it, nothing is built
    const packs = Array.from(W.disk).filter(([k]) => /mapstore\/packs\//.test(k)); packs.forEach(([k]) => W.disk.delete(k));
    const b = await W.open(W.game(idb), '11_murovanka');
    assert.strictEqual(b.r.info.source, 'IndexedDB'); assert.ok(/unreadable/.test(b.S.miss)); assert.strictEqual(W.builds, 1);
    packs.forEach(([k, v]) => W.disk.set(k, v));
    W.ownFirst = true;
    const c = await W.open(W.game(idb), '11_murovanka');
    assert.strictEqual(c.r.info.source, 'IndexedDB'); assert.strictEqual(c.asks.length, 0); assert.strictEqual(W.builds, 1);
    assert.deepStrictEqual(own(), before);
  });
  // 21.12 (backlog 225; the owner's Westwall 11.8 s and then 10.5 s): only what the build lacks is asked for, meanwhile
  await test('backlog 225: a build that needs a resource held back asks for that one, not for the whole map; refused, for the whole', async () => {
    const W = world(), held = manFor('14_siegfried_line_nom', 1, 'S1'), added = JSON.parse(JSON.stringify(held));
    held.res[0] = { path: 'p/m.model', crc: 5, held: true, sourceSize: 9 }; added.parts.push('part-001.js'); added.res[0].part = 1;
    W.sig('S1'); W.needs = ['p/m.model']; W.disk.set(MOD + 'mapraw/14_siegfried_line_nom/part-001.js', '');
    W.mod = (q) => W.raw(q.need ? added : held);
    const a = await W.open(W.game(fakeIdb()), '14_siegfried_line_nom');
    assert.deepStrictEqual(a.asks.map((q) => [q.need || null, !!q.whole]), [[null, false], [['p/m.model'], false]].map((x) => [x[0] && Array.from(x[0]), x[1]]));
    assert.strictEqual(W.builds, 1); assert.strictEqual(a.r.info.worker.again.path, 'p/m.model'); assert.strictEqual(a.r.info.worker.again.count, 1);
    assert.ok(a.r.info.times.copyMs >= 0 && a.r.info.worker.again.ms >= 0 && !a.r.info.times.rebuiltWhole);
    const R = world(); R.sig('S1'); R.needs = ['p/m.model'];
    R.mod = (q) => { if (q.need) throw new Error('no'); if (q.whole) R.needs = null; R.raw(q.whole ? manFor('14_siegfried_line_nom', 1, 'S1') : held); };
    const b = await R.open(R.game(fakeIdb()), '14_siegfried_line_nom');
    assert.deepStrictEqual(b.asks.map((q) => !!q.whole), [false, false, true]); assert.strictEqual(b.r.info.times.rebuiltWhole, 'p/m.model');
    assert.strictEqual(b.r.info.source, 'built');
  });

  console.log(passed + ' passed');
}()).catch((e) => { console.error(e); process.exit(1); });
