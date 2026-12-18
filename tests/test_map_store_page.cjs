// web/playback/mapbuild-page.js and the shared map store (18.12.2026): a map taken from the store writes nothing into
// IndexedDB (its worker's store path), and a page drops its own IndexedDB copy of a variant only once the store is READ
// BACK holding it whole (dropServed) - exactly the products the store serves; unconfirmed, nothing. Fakes: IndexedDB,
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
    // whole: the served products go, the rest (another map's product, the record) stays
    disk.set(dir + firstPack, held);
    const dropped = await page.MapBuildPage._dropServed(o, S, 'ctf', v.keys.map, 1);
    assert.strictEqual(S.confirmed, true);
    assert.deepStrictEqual(Array.from(dropped).sort(), v.prods.map((p) => p[0]).sort());
    assert.deepStrictEqual(Array.from(idb.data.keys()).sort(), ['built|a|ctf', other[0]].sort());
    // another build of the variant (another map key) in this page: nothing of it dropped
    idb = fakeIdb(initial); page = loadPage(idb, { BattleVehicles: BV }); page.BullbaGameFolder = { MOD_DIR: 'mods/configs/local.armor_inspector' };
    assert.deepStrictEqual(Array.from(await page.MapBuildPage._dropServed(o, {}, 'ctf', 'map|a|ctf|k0', 1)), []);
    assert.strictEqual(idb.log.deletes.length, 0);
  });

  console.log(passed + ' passed');
}()).catch((e) => { console.error(e); process.exit(1); });
