/* Bullba Hits' 3D replay player (BACKLOG 104): the page side of the map builder (ported from the trial's
   work/map-playback/mapbuild-page.js). MapBuildPage.obtain(o) -> Promise<{arena, map, info}>:
     0. 21.12 (backlog 221-224): what is stored is taken as current when its files are still the game's, not by its age or
        the client's name - ONE rule (MapStore.fresh; `standing` for this browser's own record) for an opening, the maps
        list's mark (prepared) and the clean-up (tidy): the packages' signature it was made or checked under, else every
        file's crc. In the game the mod checks everything stored once a session and marks it with the signature of now, or
        deletes it (map_raw.check_steps); outside the game the page reads the packages itself.
     0b. 21.12, a trial (STORE_FIRST): a variant the shared store holds whole and current is read from there, though step 1
        would find it here too.
     1. IndexedDB 'bullba-map-build' has the map built before for this arena and gameplay (record 'built|<arena>|<gameplay>':
        the keys, the packages' signature, what it was made from) and it stands -> the arena and map records are the result; the
        map's plant kinds and their textures are records of their own (shared by every map), read by the keys the map
        lists. Nothing is asked of the mod and no raw file is read (19.11).
     2. else the mod's raw set: in the game, o.ask({arena, held, resv}) asks the mod for it ('mapRaw') and resolves when the
        mod says it is ready - `held` the digest of the builder's products this IndexedDB holds (FNV-1a of each key), so
        the mod leaves out the resources they cover; outside the game the files must be there. <rawRoot><arena>/
        manifest.js (a classic script the mod's map_raw.py writes: names, sizes, the source entries' zip CRCs, every
        resource with its part) gives the keys; a map stored under them is the result (and gets its 'built|' record);
     3. else a classic blob worker loads sky.js + mapbuild.js + mapbuild9.js (from o.builderBase), the part scripts of the arena's own
        inputs and, when the builder first needs one of its resources, that resource's part, with importScripts (file://
        works there; fetch / XHR and new Worker(file) are blocked in CEF 109); the worker builds what is missing, stores it,
        posts it back. A build that needs a resource held back (or a LOD the mod copied in part) asks the mod meanwhile for
        that resource alone (o.ask({arena, need: [paths]}), 21.12; the manifest read again) and goes on; only when it cannot
        be given is the whole set asked for (o.ask({..., whole: true})) and the map built again.
   The main thread only waits: the build never runs on it. o: {arena, gameplay, minimapFit, rawRoot, builderBase, client,
   ask, progress(text), maxTexture, extent ('chunks' or none, 29.11)}. MapBuildPage.manifest(arena, rawRoot) -> Promise: the arena's manifest loaded.
   17.12.2026 (BACKLOG 111, outside the game): o.reader (web/game-folder.js) and no o.ask - the mod's raw set is read
   through the reader when it is there in RAW_VERSION and its files are the packages' (its parts handed to the worker as files: the browser refuses
   importScripts of file://), else the worker reads the map's files from the game's packages itself (map-raw.js, the
   port of map_raw.py, over the folder's handle) and builds from them in memory; nothing is written into the game
   folder. The worker is started by BullbaGameFolder.worker, the pages' one starter.
   17.12 (the user's case: Surroundings on read every object's files of the map again): the packages are read as the mod
   reads them in the game - the worker gets heldDigest of this IndexedDB, so map-raw.js leaves out the resources whose
   products are stored (a build that needs one after all reads it alone, map-raw.js more; heldMissing: collected again whole), and the references found
   in the resources (map_raw's deps3.txt) are kept in IndexedDB 'bullba-map-deps' (another database, so heldDigest never
   counts them as products).
   18.12 (the user's case in Edge: 29_el_hallouf's files 41.4 s of a 46.6 s opening): the packages' index comes from
   IndexedDB 'bullba-packages' (vehicles.js Packages, a package a record, valid by its size and time), and the map's
   reads are grouped (map-raw.js reads every object's files at once first). The worker's times carry the reader's own
   calls apart from the logical count: packageIndex (ms), pkIndexKept / pkIndexParsed (packages), pkStatCalls,
   pkDirCalls / pkDirBytes, pkMemberCalls / pkMemberBytes, pkRequests / pkCacheHits, readTerrain / readWarm (ms). */
(function () {
  'use strict';
  var DB = 'bullba-map-build', STORE = 'products', MAP_RECORDS = /^(arena|relief|fit|map|built)\|/;
  var base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  function idb() {
    return new Promise(function (ok, fail) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); };
    });
  }
  function getAll(db, keys) {
    return new Promise(function (ok, fail) {
      var tx = db.transaction(STORE, 'readonly'), st = tx.objectStore(STORE), out = {};
      keys.forEach(function (k) { var r = st.get(k); r.onsuccess = function () { if (r.result !== undefined) out[k] = r.result; }; });
      tx.oncomplete = function () { ok(out); }; tx.onerror = function () { fail(tx.error); };
    });
  }
  function put(db, key, value) {
    return new Promise(function (ok, fail) {
      var tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(value, key);
      tx.oncomplete = ok; tx.onerror = function () { fail(tx.error); };
    });
  }
  // the builder's per-resource products this IndexedDB holds: base64 of their keys' FNV-1a hashes (u32 little-endian)
  // 18.12 (wave 2): `extra` - the keys the shared map store holds (its products cover their resources the same way)
  function heldDigest(db, extra) {
    return allKeys(db).then(function (have) {
      var keys = have.concat(extra || []).filter(function (k) { return typeof k === 'string' && !MAP_RECORDS.test(k); });
      keys = Array.from(new Set(keys));
      var u = new Uint32Array(keys.map(function (k) { return MapBuild.fnv(k); })), b = new Uint8Array(u.buffer), bin = '';
      for (var i = 0; i < b.length; i += 8192) bin += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      return { held: btoa(bin), count: keys.length };
    });
  }
  function allKeys(db) {
    return new Promise(function (ok, fail) {
      var r = db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys();
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); };
    });
  }
  // the record of a map built here for a gameplay (and extent)
  function builtKeyOf(arena, gameplay, extent) { return 'built|' + arena + '|' + gameplay + (extent ? '|' + extent : ''); }
  /* does what this browser built stand - this builder's, and of files that are still the game's: the store's rule
     (MapStore.fresh), asked of the 'built|' record. now: gameNow's; `entry`: the store's variant found fresh, or none
     -> true | false (made by another builder, or its files changed) | null (not to be told from these). Only with nothing
     known of the packages does the client's name decide, as before 21.12 */
  async function standing(o, rec, now, entry) {
    if (!rec || !rec.keys || rec.builder !== MapBuild.VERSION) return false;
    if (!now.sig && !now.find) return !!o.client && rec.client === o.client ? true : null;
    var f = await window.MapStore.fresh(rec, now);
    return f.ok || (f.changed ? false : entry && entry.keys.map === rec.keys.map ? true : null);
  }
  function script(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement('script'); s.src = src; s.onload = function () { s.remove(); ok(); };
      s.onerror = function () { fail(new Error('cannot load ' + src)); }; document.head.appendChild(s);
    });
  }
  // the worker: everything heavy happens here (base64 decode, inflate, parsing, grids, blurs, the IndexedDB writes)
  function workerMain() {
    var DB = 'bullba-map-build', STORE = 'products';
    function idb() { return new Promise(function (ok, fail) { var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore(STORE); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); }; }); }
    function getAll(db, keys) { return new Promise(function (ok, fail) { var tx = db.transaction(STORE, 'readonly'), st = tx.objectStore(STORE), out = {}; keys.forEach(function (k) { var r = st.get(k); r.onsuccess = function () { if (r.result !== undefined) out[k] = r.result; }; }); tx.oncomplete = function () { ok(out); }; tx.onerror = function () { fail(tx.error); }; }); }
    // the references found in the game's resources (map-raw.js deps), keyed by path + zip crc: a database of their own
    function depsDb() { return new Promise(function (ok, fail) { var r = indexedDB.open('bullba-map-deps', 1); r.onupgradeneeded = function () { r.result.createObjectStore('deps'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); }; }); }
    function depsRead(db, pre) {
      return new Promise(function (ok, fail) {
        var st = db.transaction('deps', 'readonly').objectStore('deps'), range = IDBKeyRange.bound(pre, pre + '\uffff'), ks = st.getAllKeys(range), vs = st.getAll(range);
        vs.onsuccess = function () { var out = {}; ks.result.forEach(function (k, i) { out[k.slice(pre.length)] = vs.result[i]; }); ok(out); };
        vs.onerror = function () { fail(vs.error); };
      });
    }
    function depsWrite(db, pre, add) {
      var keys = Object.keys(add || {});
      if (!keys.length) return Promise.resolve();
      return new Promise(function (ok, fail) {
        var tx = db.transaction('deps', 'readwrite'), st = tx.objectStore('deps');
        keys.forEach(function (k) { st.put(add[k], pre + k); });
        tx.oncomplete = ok; tx.onerror = function () { fail(tx.error); };
      });
    }
    function buffers(v, set, seen) {  // every ArrayBuffer reachable from v (transferred, not copied)
      if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v);
      if (ArrayBuffer.isView(v)) { set.add(v.buffer); return; }
      Object.keys(v).forEach(function (k) { buffers(v[k], set, seen); });
    }
    var answered = null;   // the page's answer to `need`: {more: the manifest} or {more: null}
    self.onmessage = async function (e) {
      if (e.data.more !== undefined) { answered(e.data.more); return; }
      var d = e.data, T = {}, t = performance.now(), t0 = t;
      try {
        importScripts(d.base + 'sky.js', d.base + 'mapbuild.js', d.base + 'mapbuild9.js', d.base + '../map-store.js');   // sky.js: the panorama's horizon row (29.11)
        T.loadBuilder = performance.now() - t; t = performance.now();
        // 18.12 (wave 2): the shared map store (web/map-store.js) - d.store {urls: {pack id: URL}, at: {key: pack id}}; a
        // product it holds is taken from its pack (a classic script) and never kept in IndexedDB too
        var S = { products: 0, packs: 0, ms: 0 }, packsIn = {};
        function fromStore(keys) {
          var q = performance.now(), out = {}, want = [];
          if (!d.store) return out;
          keys.forEach(function (k) { var id = d.store.at[k]; if (id && !packsIn[id]) { packsIn[id] = true; want.push(d.store.urls[id]); } });
          // a pack that cannot be read: its products are not here, the build makes them
          want.forEach(function (u) { try { importScripts(u); S.packs++; } catch (x) { S.unreadable = true; } });
          keys.forEach(function (k) { if (MapStore.loaded[k] !== undefined) { out[k] = MapStore.loaded[k]; S.products++; } });
          S.ms += performance.now() - q;
          return out;
        }
        // the variant whole from the store: the arena, its fit, the map and the map's plant kinds
        function wholeFromStore(E) {
          var got = fromStore([E.keys.arena, E.keys.map].concat(E.keys.fit ? [E.keys.fit] : [], E.kinds || []));
          if (!got[E.keys.arena] || !got[E.keys.map]) throw new Error('the stored map is incomplete');
          var SM = got[E.keys.map];
          SM.trees.kinds = MapBuild.hydrateKinds(SM.trees.kinds, got);
          T.storeRead = S.ms; T.workerTotal = performance.now() - t0;
          var tr0 = new Set(); buffers({ a: got[E.keys.arena], m: SM }, tr0, new Set());
          self.postMessage({ arena: got[E.keys.arena], map: SM, keys: E.keys, times: T, store: S, fromStore: true }, Array.from(tr0));
        }
        if (d.storeOnly) { wholeFromStore(d.storeOnly); return; }
        var raw = new MapBuild.Raw(), loaded = {}, resMs = 0, moreMs = 0, more = null;
        if (d.port) {
          // 17.12 (outside the game, no raw set of the mod): the map's files read from the game's packages here
          importScripts(d.base + '../game-folder.js', d.base + '../battle/vehicles.js', d.base + 'replay-files.js', d.base + 'map-raw.js');
          var dpre = 'v' + BullbaMapRaw.DEPS_VERSION + '|', ddb = null, deps = {};
          try { ddb = await depsDb(); deps = await depsRead(ddb, dpre); } catch (x) { ddb = null; deps = {}; }   // no cache: found again
          T.depsRead = performance.now() - t; t = performance.now();
          // 18.12: the packages' directory index first (kept in IndexedDB 'bullba-packages' by vehicles.js Packages: only
          // a package changed since is read), then the map's files (the reads of one turn grouped)
          var rd = BullbaGameFolder.reader(d.port.handle), packs = new BullbaMapRaw.Packs(rd);
          await packs.p.index();
          T.packageIndex = performance.now() - t; t = performance.now();
          var set = await BullbaMapRaw.collect(rd, d.arena, { packs: packs, whole: d.port.whole, held: d.port.held, resv: d.port.resv, deps: deps,
            progress: function (stage, done, total) { self.postMessage({ progress: { stage: stage, done: done, total: total } }); } });
          if (ddb) { try { await depsWrite(ddb, dpre, set.deps); } catch (x) { /* kept next time */ } }
          d.manifest = set.manifest; d.keys = MapBuild.keys(set.manifest, d.gameplay, d.extent);
          d.recipe = MapStore.recipe(set.manifest, set.recipe);
          raw.manifest = set.manifest; raw.bytes = set.bytes;
          raw.loadRes = function (en) { throw new Error('the map file ' + en.path + ' was not read'); };
          more = function (paths) { return BullbaMapRaw.more(packs, set, paths); };
          T.readPackages = performance.now() - t; t = performance.now();
          var rc = set.report.counts || {};   // the opening's record (playback.js report): how much was read
          T.readCalls = rc['members read'] || 0; T.readBytes = rc['bytes read from packages'] || 0;   // logical: members asked
          // the reader's own calls and bytes (vehicles.js Packages.io), apart from the logical count above
          var io = set.report.io || {}, st = set.report.stages || {};
          // 21.12 (backlog 224): the packages give the very map the store holds from before a client update: taken, not built
          if (d.stored && d.stored.keys.map === d.keys.map) {
            try { wholeFromStore(d.stored); return; } catch (x) { S.unreadable = true; t = performance.now(); }
          }
          T.pkIndexKept = io.indexKept || 0; T.pkIndexParsed = io.indexParsed || 0;   // packages taken from IndexedDB / read
          T.pkStatCalls = io.statCalls || 0; T.pkDirCalls = io.dirCalls || 0; T.pkDirBytes = io.dirBytes || 0;
          T.pkMemberCalls = io.memberCalls || 0; T.pkMemberBytes = io.memberBytes || 0; T.pkRequests = io.requests || 0; T.pkCacheHits = io.cacheHits || 0;
          T.readTerrain = st.terrain == null ? null : st.terrain; T.readWarm = st.warm == null ? null : st.warm;
        } else {
          raw.manifest = d.manifest;
          self.MapRaw = { put: function (n, s) { raw.put(n, s); }, manifest: function () {} };
          var part = function (i) { if (!loaded[i]) { loaded[i] = true; importScripts(d.rawBase + d.manifest.parts[i]); } };
          raw.loadRes = function (en) { var q = performance.now(); part(en.part); resMs += performance.now() - q; };
          d.manifest.files.forEach(function (f) { part(f.part); });
          more = function (paths) {
            return new Promise(function (ok) { answered = ok; self.postMessage({ need: paths }); }).then(function (m) {
              if (!m || MapBuild.keys(m, d.gameplay, d.extent).map !== d.keys.map) throw new Error('not given');
              return d.manifest = m;
            });
          };
        }
        T.loadRawScripts = performance.now() - t; t = performance.now();
        var db = await idb(), pkeys = MapBuild.productKeys(d.manifest);
        var have = await getAll(db, [d.keys.arena, d.keys.fit].concat(pkeys));
        T.idbReadHave = performance.now() - t; T.productKeys = pkeys.length; t = performance.now();
        var gone = [d.keys.arena, d.keys.fit].concat(pkeys).filter(function (k) { return have[k] === undefined; }), sg = fromStore(gone);
        Object.keys(sg).forEach(function (k) { have[k] = sg[k]; });
        T.storeRead = S.ms; t = performance.now();
        var newProducts = [];
        var cache = { get: function (k) { return have[k]; }, put: function (k, v) { have[k] = v; newProducts.push(k); } };
        MapBuild.resetCounts();
        var res = await MapBuild.build(raw, { gameplay: d.gameplay, minimapFit: d.minimapFit, cache: cache, maxTexture: d.maxTexture, extent: d.extent,
          more: async function (paths) {
            var q = performance.now();
            T.again = { path: paths[0], count: paths.length + (T.again ? T.again.count : 0) };
            try { return await more(paths); } finally { moreMs += performance.now() - q; T.again.ms = moreMs; }
          },
          have: { arena: have[d.keys.arena] || null, relief: have[d.keys.relief] || null, fit: have[d.keys.fit] || null } });
        T.build = performance.now() - t - resMs - moreMs; T.resScriptsLoad = resMs; t = performance.now();
        var rawDecodedTwice = Object.keys(MapBuild.counts.rawDecoded).filter(function (k) { return MapBuild.counts.rawDecoded[k] > 1; });
        var stored = Object.assign({}, res.map, { trees: Object.assign({}, res.map.trees, { kinds: MapBuild.stripKinds(res.map.trees.kinds, res.kindKeys) }) });
        // 18.12 after 1.61: the map record kept here stands on its arena and plant kinds read from HERE (obtain's first
        // steps read no store) - the ones taken from the store go into IndexedDB with it, or every later opening would
        // find the record unusable and build the map again
        var fromStoreKept = MapBuild.kindRecordKeys(stored.trees.kinds).filter(function (k) { return sg[k] !== undefined && newProducts.indexOf(k) < 0; });
        await new Promise(function (ok, fail) {
          var tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
          if (!have[d.keys.arena] || sg[d.keys.arena] !== undefined) st.put(res.arena, d.keys.arena);
          fromStoreKept.forEach(function (k) { st.put(sg[k], k); });
          // 19.11: the relief terms (19.6 MB an arena, ~0.2 s to compute) are not kept - only a second gameplay of the
          // arena would read them, and it computes them again; the ones an older build kept go
          st.delete(IDBKeyRange.bound('relief|', 'relief|￿'));
          if (res.fit) st.put(res.fit, d.keys.fit);
          newProducts.forEach(function (k) { st.put(have[k], k); });
          st.put(stored, d.keys.map);
          tx.oncomplete = ok; tx.onerror = function () { fail(tx.error); };
        });
        T.idbWrite = performance.now() - t; T.productsWritten = newProducts.length; T.workerTotal = performance.now() - t0;
        // what the store needs to keep this variant (mapbuild-page.js publish): its products' keys and what it was made from
        var made = { kinds: MapBuild.kindRecordKeys(stored.trees.kinds), res: pkeys.filter(function (k) { return have[k] !== undefined; }),
          recipe: d.recipe || MapStore.recipe(d.manifest) };
        var tr = new Set(); buffers({ a: res.arena, m: res.map }, tr, new Set());
        var parsed = {}; Object.keys(MapBuild.counts.parsed).forEach(function (k) { var m = MapBuild.counts.parsed[k], v = Object.keys(m).map(function (n) { return m[n]; }); parsed[k] = { files: v.length, maxTimes: Math.max.apply(null, v) }; });
        self.postMessage({ arena: res.arena, map: res.map, keys: d.keys, times: T, store: S, made: made, buildTimes: res.times, built: { arena: !have[d.keys.arena], relief: !!res.relief, fit: !!res.fit, map: true },
          counts: { rawDecoded: Object.keys(MapBuild.counts.rawDecoded).length, rawDecodedTwice: rawDecodedTwice, resScriptsLoaded: MapBuild.counts.resLoaded, resInManifest: (d.manifest.res || []).length,
            resHeld: (d.manifest.res || []).filter(function (x) { return x.held; }).length, partsLoaded: Object.keys(loaded).length, parts: d.manifest.parts.length,
            parsed: parsed, stages: MapBuild.counts.stages, productsBuilt: MapBuild.counts.cacheBuilt, productsReused: MapBuild.counts.cacheHit } }, Array.from(tr));
      } catch (err) { self.postMessage({ error: String(err && err.stack || err), heldMissing: err && err.heldMissing || null }); }
    };
  }
  // the raw set's format the builder reads (map_raw.MANIFEST_VERSION): an older set on disk is the one the mod is copying
  // again - read meanwhile (the page's look while it waits), it would be built from the old files
  var RAW_VERSION = 9;   // 4 (21.11): the map's scenarios (scenario.json); 5 (29.11, BACKLOG 148): sky.dds, objects to the chunks' end;
  //                       6 (29.11, BACKLOG 148): outland/height_0.png (the far relief); 7 (29.11 after 1.43): the
  //                       outland's tile maps and tiles (outland/tile_<n>.png, outland/tiles/<i>.dds: the relief's colour);
  //                       8 (22.12): the normal maps of the objects' cut-out materials; 9 (22.12): the models by their placed box,
  //                       the giants round every map, flora.xml with its far models, the outland's tiles from 256 px
  var manifests = {};
  window.MapRaw = { manifest: function (m) { manifests[m.arena] = m; }, put: function () {} };
  // 21.12 (backlog 223): a set made or checked by the mod under other packages (its `sig` is not packages.js') is not
  // read: the page looks for the manifest while the mod checks the set or copies it anew (playback.js askMap)
  async function manifest(arena, rawRoot) {
    var sig = await gameSignature({ rawRoot: rawRoot });
    delete manifests[arena];
    await script(new URL(rawRoot, base).href + arena + '/manifest.js?read=' + Date.now());
    if (!manifests[arena] || manifests[arena].version !== RAW_VERSION) throw new Error('the map files of ' + arena + ' are not readable');
    if (sig && manifests[arena].sig !== sig) throw new Error('the map files of ' + arena + ' are of other game files');
    return manifests[arena];
  }
  // 23.11: a stored map whose objects' atlas (atlasOf) is larger than this renderer's largest texture is built again
  function fitsRenderer(a, maxTexture) { return !(maxTexture > 0 && a && (a[0] > maxTexture || a[1] > maxTexture)); }
  /* a stored map's plant kinds read back (their products are records of their own, shared by every map) -> the number of
     records read, or null when one is missing: the map is then not usable from here (18.12, the owner's Pilsen of 1.61:
     the product had been dropped - see dropServed) and the caller drops the map record and builds the map again */
  function hydrated(db, M) {
    var want = MapBuild.kindRecordKeys(M.trees.kinds);
    return getAll(db, want).then(function (rec) {
      if (want.some(function (k) { return rec[k] === undefined; })) return null;
      M.trees.kinds = MapBuild.hydrateKinds(M.trees.kinds, rec); return Object.keys(rec).length;
    });
  }
  function drop(db, keys) {
    return new Promise(function (ok, fail) {
      var tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE); keys.forEach(function (k) { st.delete(k); });
      tx.oncomplete = ok; tx.onerror = function () { fail(tx.error); };
    });
  }
  // ---- the shared map store (18.12.2026, wave 2; web/map-store.js, outputs/shared-map-store-design-2026-12-18.md) ----
  // ONE switch: false = the game's page never publishes into the store (it still reads it)
  var PUBLISH_IN_GAME = true;
  // ONE switch: does a page drop its own IndexedDB copy once the store is confirmed to hold the variant (no map kept
  // twice). Measured 18.12 in node on 29_el_hallouf (23.9 MB of binary = 33.5 MB of store text in 2 packs): the store's
  // files read in 0.02 s and decoded in 0.07-0.21 s; the same data in IndexedDB's own format 0.02 s.
  // OFF since 21.12 (backlog 221): in the game (the mod's log, 19-21.12) a stored map is read in 0.7 s (Prokhorovka, 42 MB)
  // against 0.09-0.14 s from IndexedDB, a reopening 1.65 s against 0.8-1.15 s - one copy or the faster opening is the user's choice. True also gives
  // up the map's raw set (S.only -> the opening's report -> the mod, playback_report)
  var DROP_OWN_COPY = false;
  // ONE switch, a trial (21.12, backlog 221: the user opens maps from the store alone and judges the wait): a map the store
  // holds whole and current is read from there though this browser has its own copy. Only what is READ first: the copies
  // here and the raw sets stay (giving them up is DROP_OWN_COPY). false = back: this browser's own copy first, at once
  var STORE_FIRST = true;
  // a publication starts when the page says the battle is on screen (o.shown, a promise the caller settles) - saving a map
  // for later openings must not compete with opening this one; a caller that gives no o.shown gets it at the next frame
  function storeRoot(o) { return new URL('../' + 'mapstore/', new URL(o.rawRoot, base)).href; }
  function storeDir() { return BullbaGameFolder.MOD_DIR + '/mapstore/'; }
  var storeLib = null;
  function needStore(o) { return window.MapStore ? Promise.resolve(window.MapStore) : storeLib || (storeLib = script(new URL(o.builderBase, base).href + '../map-store.js').then(function () { return window.MapStore; })); }
  function vehiclesLib(o) { return window.BattleVehicles ? Promise.resolve(window.BattleVehicles) : script(new URL(o.builderBase, base).href + '../battle/vehicles.js').then(function () { return window.BattleVehicles; }); }
  /* the arena's store document and how to tell freshness: {doc, sig, find, chunks, at (key -> pack id)}; in the game the
     mod's packages.js and the document as classic scripts, outside the game through the folder's reader */
  // 21.12 (backlog 216): one look at a time - in the game a look goes through MapStore's shared fields (docs, packagesInfo),
  // and the maps list looks (prepared) while a map may be opening
  var looking = Promise.resolve();
  function inTurn(fn) {
    var next = looking.then(fn);
    looking = next.catch(function () {});
    return next;
  }
  function storeLook(o, now) { return inTurn(function () { return storeLookNow(o, now); }); }
  /* what the mod wrote for this game session (mapstore/packages.js): {sig, maps, checked}, or {} */
  async function readPackages(o) {
    window.MapStore.packagesInfo = null;
    await script(storeRoot(o) + 'packages.js?read=' + Date.now()).catch(function () {});
    return window.MapStore.packagesInfo || {};
  }
  function gameInfo(o) { return inTurn(function () { return needStore(o).then(function () { return readPackages(o); }); }).catch(function () { return {}; }); }
  function gameSignature(o) { return gameInfo(o).then(function (i) { return i.sig || null; }); }
  /* the game's packages as MapStore.fresh asks them: outside the game themselves, else the signature the mod wrote */
  async function gameNow(o) {
    if (!(o.reader && !o.ask)) return { sig: await gameSignature(o) };
    try { await needStore(o); return await packagesNow(o); } catch (e) { return { sig: null }; }
  }
  /* outside the game: the game's packages as MapStore.fresh asks them: {sig, find(path) -> crc | null, chunks(arena)} */
  async function packagesNow(o) {
    var pk = (await vehiclesLib(o)).Packages.of(o.reader), sig = window.MapStore.signature(await pk.signatureList());
    return { sig: sig, find: async function (p) { var e = await pk.find(p); return e ? e[5] : null; }, chunks: function (a) { return pk.chunks(a); } };
  }
  async function storeLookNow(o, now) {
    var MS = await needStore(o), out = { doc: null, sig: null, find: null, chunks: null, at: new Map() };
    if (o.reader && !o.ask) {
      try { out.doc = MS.parseDoc(await o.reader.text(storeDir() + 'maps/' + o.arena + '.js'), o.arena); } catch (e) { out.doc = null; }
      if (out.doc) Object.assign(out, now || await packagesNow(o).catch(function () { return {}; }));
    } else {
      var root = storeRoot(o);
      delete MS.docs[o.arena];
      await script(root + 'maps/' + o.arena + '.js?read=' + Date.now()).catch(function () {});
      out.doc = MS.docs[o.arena] && MS.docs[o.arena].v === MS.STORE_V ? MS.docs[o.arena] : null;
      out.sig = now ? now.sig : (await readPackages(o)).sig || null;
    }
    out.at = MS.locate(out.doc);
    return out;
  }
  /* the worker's store message: the packs' URLs (and, outside the game, the files behind them) */
  async function storeMessage(o, look, files) {
    if (!look || !look.doc) return null;
    var root = storeRoot(o), urls = {}, at = {};
    for (var id of Object.keys(look.doc.packs)) {
      urls[id] = root + 'packs/' + id + '.js';
      if (files) files[urls[id]] = await o.reader.file(storeDir() + 'packs/' + id + '.js').catch(function () { return null; });
      if (files && !files[urls[id]]) { delete urls[id]; continue; }
      look.doc.packs[id].keys.forEach(function (k) { if (!at[k]) at[k] = id; });
    }
    return { urls: urls, at: at };
  }
  /* is this variant in the store whole and fresh -> {entry, how} or {why, stale} (MapStore.choose) */
  async function storeVariant(o, look, extent) {
    return window.MapStore.choose(look.doc, window.MapStore.variantKey(o.gameplay, extent), look, MapBuild.VERSION, o.maxTexture);
  }
  /* may this page write into the store now: in the game through the mod (PUBLISH_IN_GAME), outside the game when the
     folder's handle is granted 'readwrite' (game-folder.js, the user's own choice) */
  async function storeWriter(o) {
    if (o.ask) return PUBLISH_IN_GAME && window.BullbaHost && BullbaHost.canSend() ? 'game' : null;
    var h = o.reader && o.reader.handle;
    try { return h && h.queryPermission && await h.queryPermission({ mode: 'readwrite' }) === 'granted' ? 'browser' : null; } catch (e) { return null; }
  }
  // the publisher's worker: the products read from IndexedDB, the packs and the document made (map-store.js)
  function publishMain() {
    self.onmessage = async function (e) {
      var d = e.data;
      try {
        importScripts(d.storeJs);
        var db = await new Promise(function (ok, fail) { var r = indexedDB.open('bullba-map-build', 1); r.onupgradeneeded = function () { r.result.createObjectStore('products'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); }; });
        var got = await new Promise(function (ok, fail) { var tx = db.transaction('products', 'readonly'), st = tx.objectStore('products'), out = {}; d.keys.forEach(function (k) { var r = st.get(k); r.onsuccess = function () { if (r.result !== undefined) out[k] = r.result; }; }); tx.oncomplete = function () { ok(out); }; tx.onerror = function () { fail(tx.error); }; });
        db.close();
        var at = MapStore.locate(d.doc), lost = d.whole.filter(function (k) { return got[k] === undefined && !at.has(k); });
        if (lost.length) { self.postMessage({ error: 'not held here: ' + lost.slice(0, 3).join(', ') }); return; }
        var pub = MapStore.publication(d.doc, d.arena, d.vk, d.entry, d.keys.filter(function (k) { return got[k] !== undefined; }).map(function (k) { return [k, got[k]]; }));
        self.postMessage({ files: pub.files, bytes: pub.bytes, packs: pub.packs }, pub.files.map(function (f) { return f.bytes.buffer; }));
      } catch (err) { self.postMessage({ error: String(err && err.stack || err) }); }
    };
  }
  /* the variant into the store, after the scene is shown: what this page holds of it that the store lacks (copied from
     IndexedDB, which keeps its own) -> S (info.worker.store) gets publish*. 21.12 (backlog 223, 224): v.proven - its
     files are the packages' of now; else (nothing known of the packages: a record kept by the client's name) it is not
     published, so an old map is never marked current for every page. In the store already: its signature is brought up to date */
  async function publish(o, S, v) {
    var t0 = performance.now();
    try {
      var how = await storeWriter(o);
      if (!how) { S.publish = o.ask ? 'off' : 'read only'; return; }
      var look = await storeLook(o), MS = window.MapStore, vk = MS.variantKey(o.gameplay, v.extent), old = look.doc && look.doc.variants[vk];
      var pkNow = !look.sig && o.reader && !o.ask ? await packagesNow(o) : look, sig = pkNow.sig;
      if (!sig && !(v.recipe && v.recipe.length)) { S.publish = 'no packages signature'; return; }
      if (!v.proven) { S.publish = 'the game files it was made from are not known to be current'; return; }
      async function send(pub) { return how === 'game' ? await MS.uploadTo(BullbaHost, pub) : await MS.publishTo(o.reader.handle, pub, BullbaGameFolder.MOD_DIR); }
      if (old && old.keys.map === v.keys.map && old.builder === MapBuild.VERSION && MS.wholeKeys(old).every(function (k) { return look.at.has(k); })) {
        // a pack of it could not be read in this opening: this browser's copy is the only good one
        if (S.unreadable) { S.publish = 'in the store, but not readable there'; return; }
        if (sig && old.sig !== sig) {
          var rs = await send(MS.refreshed(look.doc, old.keys.arena, sig));
          if (rs.error) { S.publish = 'failed: ' + rs.error; return; }
          S.refreshed = true;
        }
        S.publish = 'there'; if (DROP_OWN_COPY) await dropServed(o, S, vk, v.keys.map, 1); return;
      }
      // 21.12 (backlog 222): MB.keys names a fit for every map, but one is made only where the minimap fit is on - the entry
      // names what was made, or the variant would wait for a product nobody makes
      var entry = { keys: o.minimapFit ? v.keys : Object.assign({}, v.keys, { fit: null }), kinds: v.kinds || [], res: v.res || [], builder: MapBuild.VERSION, resv: MapBuild.RESV, sig: sig, recipe: v.recipe || [],
        client: o.client || null, at: Date.now(), by: how, atlas: v.atlas || null };
      var whole = MS.wholeKeys(entry), keys = Array.from(new Set(whole.concat(entry.res))).filter(function (k) { return !look.at.has(k); });
      var files = null, sj = new URL(o.builderBase, base).href + '../map-store.js';
      // 21.12 (backlog 198): as the build's scripts - the one place that makes a page's URL a path of the folder (this one
      // keeps 'playback/../'); from a web address nothing (the worker imports it natively)
      if (o.reader && !o.ask) files = await BullbaGameFolder.scripts(o.reader, [sj]);
      var w = BullbaGameFolder.worker(publishMain, files);
      var r = await new Promise(function (ok) { w.onmessage = function (e) { ok(e.data); }; w.onerror = function (e) { ok({ error: e.message || String(e) }); };
        w.postMessage({ storeJs: sj, keys: keys, whole: whole, doc: look.doc, arena: o.arena, vk: vk, entry: entry }); });
      w.stop();
      if (r.error) { S.publish = 'failed: ' + r.error.split('\n')[0]; return; }
      S.publishFiles = r.files.length; S.publishPacks = r.packs; S.publishMade = Math.round(performance.now() - t0);
      var res = await send(r);
      S.publishSeconds = +((performance.now() - t0) / 1000).toFixed(3);   // before the copy here is given up, which waits
      S.publish = res.error ? 'failed: ' + res.error : 'done'; S.publishedBy = how; S.publishedBytes = res.bytes;
      if (res.chunks != null) S.publishedChunks = res.chunks;
      if (res.longestMs != null) S.publishLongestMs = res.longestMs;
      // in the game the mod puts the files in place on its own thread: the document is looked for until it is there
      if (!res.error && DROP_OWN_COPY) await dropServed(o, S, vk, v.keys.map, how === 'game' ? CONFIRM_TRIES : 1);
    } catch (e) { S.publish = 'failed: ' + (e && e.message || e); }
  }
  /* no lasting duplicate (the brief section 3): once the store is READ BACK holding the variant whole (its document in
     place naming this map; outside the game every pack it needs there), this page's own IndexedDB copy of the
     products the store serves is dropped (less keptHere) - the store serves them from now on. Not confirmed: kept as before. */
  /* 18.12 after 1.61 (the owner's Pilsen: 'plant kind product missing' - dropping Prohorovka's copy deleted the poplar
     kind Pilsen's map record in this IndexedDB still names): what dropServed leaves here although the store serves it -
     the variant's plant kinds and their textures (shared by every map: any other map record here may name them, and
     knowing which would mean reading every map record), and the arena / fit another map record of the same arena and
     raw set here stands on (told by the keys alone: map|<arena>|<gameplay>|<k> stands on arena|<arena>|<k>) */
  function keptHere(db, mapKey, entry) {
    var kept = new Set((entry && entry.kinds) || []);
    return new Promise(function (ok, fail) {
      var r = db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys();
      r.onsuccess = function () {
        r.result.forEach(function (k) {
          var m = typeof k === 'string' && k !== mapKey && /^map\|([^|]+)\|[^|]+\|(.+)$/.exec(k);
          if (m) { kept.add('arena|' + m[1] + '|' + m[2]); kept.add('fit|' + m[1] + '|' + m[2]); }
        });
        ok(kept);
      };
      r.onerror = function () { fail(r.error); };
    });
  }
  var CONFIRM_TRIES = 30, CONFIRM_EVERY_MS = 1000;
  async function dropServed(o, S, vk, mapKey, tries) {
    var MS = window.MapStore;
    for (var i = 0; i < tries; i++) {
      if (i) await new Promise(function (r) { setTimeout(r, CONFIRM_EVERY_MS); });
      var look = await storeLook(o).catch(function () { return null; });
      var exists = o.reader && !o.ask ? function (id) { return o.reader.stat(storeDir() + 'packs/' + id + '.js').then(function (st) { return !!st && !st.dir; }, function () { return false; }); } : null;
      if (look && await MS.confirm(look.doc, vk, mapKey, exists)) {
        var db = await idb(), keys = MS.served(look.doc, vk, mapKey), kept = await keptHere(db, mapKey, look.doc.variants[vk]);
        keys = keys.filter(function (k) { return !kept.has(k); });
        await drop(db, keys);
        S.confirmed = S.only = true; S.droppedFromIndexedDB = keys.length;
        return keys;
      }
    }
    S.confirmed = false;
    return [];
  }
  // S.settled: the publication is over - the opening's record waits for it (playback.js report)
  function later(o, S, v) {
    if (v) S.publish = 'waiting';
    var go = async function () {
      if (v) await publish(o, S, v);
      S.settled = true;
      await tidy(o, S).catch(function (e) { console.warn('Bullba Replays: maps built here before not cleaned up: ' + (e && e.message || e)); });
    };
    var frame = function () { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { setTimeout(go, 0); }); else setTimeout(go, 0); };
    if (o.shown && typeof o.shown.then === 'function') o.shown.then(frame, frame); else frame();
  }

  // man null with o.reader: the port (the worker reads the packages); `whole`: no LOD read in part and nothing held back
  // (the builder needed one); `dg`: heldDigest of this IndexedDB (the port leaves out what its products cover); `look`:
  // the store (its products taken by the worker); `only`: the store's variant entry, nothing built
  // 21.12 (BACKLOG 225): `more(paths)` -> Promise<manifest | null>: the mod's set with the resources the build needed after all
  var PORT_STAGES = { terrain: 'the terrain', objects: 'the objects and plants' };
  async function build(o, man, keys, whole, dg, look, only, more) {
    var rawBase = new URL(o.rawRoot, base).href + o.arena + '/', builder = new URL(o.builderBase, base).href, files = null, rd = o.reader;
    if (rd) {
      var scripts = ['sky.js', 'mapbuild.js', 'mapbuild9.js', '../map-store.js'].concat(man || only ? [] : ['../game-folder.js', '../battle/vehicles.js', 'replay-files.js', 'map-raw.js']);
      files = await BullbaGameFolder.scripts(rd, scripts.map(function (n) { return builder + n; }));
      if (man) for (var i = 0; i < man.parts.length; i++) files[rawBase + man.parts[i]] = await rd.file(BullbaGameFolder.MOD_DIR + '/mapraw/' + o.arena + '/' + man.parts[i]);
    }
    var store = await storeMessage(o, look, rd && !o.ask ? files : null);
    var w = BullbaGameFolder.worker(workerMain, files);
    window.__mapWorker = { started: performance.now() };
    return new Promise(function (ok, fail) {
      w.onmessage = function (e) {
        var pr = e.data && e.data.progress;
        if (pr) { if (o.progress) o.progress('Reading the map from the game files: ' + (PORT_STAGES[pr.stage] || pr.stage) + (pr.total ? ' (' + pr.done + ' / ' + pr.total + ')' : '') + '...'); return; }
        if (e.data && e.data.need) {
          (more ? more(e.data.need) : Promise.resolve(null)).catch(function (x) { console.warn('Bullba Replays: ' + (x && x.message || x)); return null; })
            .then(function (m) { w.postMessage({ more: m }); });
          return;
        }
        ok(e.data);
      };
      w.onerror = function (e) { fail(new Error('map build worker: ' + (e.message || e))); };
      w.postMessage({ base: builder, rawBase: rawBase, manifest: man, keys: keys, arena: o.arena, gameplay: o.gameplay, minimapFit: !!o.minimapFit, maxTexture: o.maxTexture || 0, extent: o.extent || null,
        stored: look && look.stale ? { keys: look.stale.keys, kinds: look.stale.kinds } : null,
        store: store, storeOnly: only ? { keys: only.keys, kinds: only.kinds } : null,
        port: man || only ? null : { handle: rd.handle, whole: !!whole, held: !whole && dg ? dg.held : null, resv: MapBuild.RESV } });
    }).then(function (r) { w.stop(); window.__mapWorker.done = performance.now(); return r; });
  }
  // the mod's raw set read through the game folder's reader (outside the game), or null when it is not there in RAW_VERSION
  // or (21.12, backlog 223) not every file of it is what the game's packages hold now (map_raw.set_matches, the same rule)
  async function readManifest(o, now) {
    var rd = o.reader, arena = o.arena;
    try {
      var t = await rd.text(BullbaGameFolder.MOD_DIR + '/mapraw/' + arena + '/manifest.js'), m = JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')));
      // a set with resources held back was made for the game's own IndexedDB, not this browser's: the packages then
      if (!m || m.version !== RAW_VERSION || (m.res || []).some(function (e) { return e.held; })) return null;
      var MS = await needStore(o);
      return (await MS.fresh({ sig: m.sig, recipe: MS.recipe(m) }, now || await packagesNow(o))).ok ? m : null;
    } catch (e) { return null; }
  }
  function storeKeysHeld(look) { return look ? Array.from(look.at.keys()) : []; }
  function atlasOf(M) { return M && M.atlas ? [M.atlas.w, M.atlas.h] : null; }
  /* a 'built|' record judged: `standing`, and where that cannot tell - a record of before 21.12 or of the packages before
     an update - by the map's raw set, when it is of the packages of now: the keys its files give are the map's, or not.
     A record that stands is marked with the signature of now and gets what it lacked (what the map was made from, its
     resources' products), so it is asked once. entry(arena, gameplay, extent): the store's fresh variant (a Promise);
     raws: the raw sets read so far -> true | false | null, as standing */
  async function verdict(o, db, key, rec, now, have, entry, raws) {
    var w = key.split('|'), ok = await standing(o, rec, now), man = null, inStore = null;
    if (ok === null && (now.sig || now.find)) {
      inStore = await entry(w[1], w[2], w[3] || null); ok = await standing(o, rec, now, inStore);
      if (ok === null) {
        if (!(w[1] in raws)) raws[w[1]] = await (o.reader && !o.ask ? readManifest(Object.assign({}, o, { arena: w[1] }), now) : manifest(w[1], o.rawRoot)).catch(function () { return null; });
        delete manifests[w[1]];
        man = raws[w[1]];
        if (man) ok = MapBuild.keys(man, w[2], w[3] || null).map === rec.keys.map;
      }
    }
    if (ok && now.sig && rec.sig !== now.sig) {
      rec.sig = now.sig;
      if (man) rec.recipe = window.MapStore.recipe(man);
      if (!(rec.res && rec.res.length)) rec.res = rec.recipe && rec.recipe.length ? heldProducts(rec.recipe, have) : inStore && inStore.res || [];
      await put(db, key, rec);
    }
    return ok;
  }
  // the products of the resources a map was made from (its recipe) that are here
  function heldProducts(recipe, have) { return MapBuild.productKeys({ res: recipe.map(function (r) { return { path: r[0], crc: r[1] }; }) }).filter(function (k) { return have.has(k); }); }
  /* would an opening take the map of a standing record from this IndexedDB: its products are here, its ground is not from
     before glob.pz, its atlas fits this renderer. A record of before 21.12 does not say it: read from the map once, kept */
  async function usable(o, db, key, rec, have) {
    if (!have.has(rec.keys.arena) || !have.has(rec.keys.map)) return false;
    if (!rec.kinds) {
      var g = await getAll(db, [rec.keys.arena, rec.keys.map]), M = g[rec.keys.map];
      if (!M || !g[rec.keys.arena]) return false;
      rec.kinds = MapBuild.kindRecordKeys(M.trees.kinds); rec.atlas = atlasOf(M); rec.staleGround = MapBuild.arenaStale(g[rec.keys.arena]);
      await put(db, key, rec);
    }
    return !rec.staleGround && fitsRenderer(rec.atlas, o.maxTexture) && rec.kinds.every(function (k) { return have.has(k); });
  }
  /* 21.12 (backlog 216, 221; the maps list's 'prepared' mark): which maps obtain would open with nothing built and nothing
     asked, by its own two sources and rules - the shared store's variant whole and fresh (storeVariant; outside the game
     its packs there too), this browser's record that stands and is usable. o: obtain's (client, reader, ask, rawRoot,
     builderBase, maxTexture, extent) and arenas [{name, modes: [{gameplay}]}] -> {arena: {gameplay: true}}. Only the maps
     the store has are looked at - named by packages.js in the game, by the folder outside it -, their documents together. */
  async function prepared(o) {
    var extent = o.extent === 'chunks' ? 'chunks' : null, out = {}, db = await idb(), have = new Set(await allKeys(db)), looks = {}, raws = {}, now, maps, packs = null;
    function yes(arena, g) { (out[arena] = out[arena] || {})[g] = true; }
    if (o.reader && !o.ask) {
      var list = function (dir) { return o.reader.entries(storeDir() + dir).then(function (es) { return es.map(function (e) { return String(e.name).toLowerCase().replace(/\.js$/, ''); }); }, function () { return []; }); };
      now = await gameNow(o); maps = await list('maps'); packs = new Set(maps.length ? await list('packs') : []);
    } else { var info = await gameInfo(o); now = { sig: info.sig || null }; maps = info.maps || []; }
    maps = new Set(maps);
    var asked = o.arenas.filter(function (a) { return maps.has(a.name); });
    await inTurn(function () {
      return Promise.all(asked.map(async function (a) {
        looks[a.name] = await storeLookNow(Object.assign({}, o, { arena: a.name }), now).catch(function () { return null; });
        if (window.MapStore) delete window.MapStore.docs[a.name];
      }));
    });
    async function entry(arena, gameplay, ext) {
      var look = looks[arena], sv = look && look.doc ? await storeVariant(Object.assign({}, o, { gameplay: gameplay }), look, ext) : {};
      return sv.entry && (!packs || await window.MapStore.confirm(look.doc, window.MapStore.variantKey(gameplay, ext), sv.entry.keys.map, function (id) { return packs.has(id); })) ? sv.entry : null;
    }
    for (var a of o.arenas) for (var m of a.modes) {
      if (await entry(a.name, m.gameplay, extent)) { yes(a.name, m.gameplay); continue; }
      var key = builtKeyOf(a.name, m.gameplay, extent);
      if (!have.has(key)) continue;
      var rec = (await getAll(db, [key]))[key];
      if (await verdict(o, db, key, rec, now, have, entry, raws).catch(function () { return null; }) && await usable(o, db, key, rec, have)) yes(a.name, m.gameplay);
    }
    return out;
  }
  /* 21.12 (backlog 221, the user: why keep maps that will never be used): once a page, after the opening and its
     publication, this browser's own storage follows the game's files: a 'built|' record that does not stand is deleted, then
     every arena, map and resource product no remaining record names. A map kept in the shared store alone keeps its record,
     and with it its plant kinds (keptHere says why). In the game only once the mod has checked what is stored under these
     packages: until then a record cannot be told from a changed one. Nothing but this database is touched; a record
     deleted wrongly costs one build of its map */
  var tidied = false;
  async function tidy(o, S) {
    if (tidied) return;
    var outside = !!o.reader && !o.ask, info = outside ? null : await gameInfo(o), now = outside ? await gameNow(o) : { sig: info.sig };
    if (tidied || !now.sig || (info && info.checked !== info.sig)) return;
    tidied = true;
    var db = await idb(), have = new Set(await allKeys(db)), raws = {}, named = new Set(), gone = [];
    async function entry(arena, gameplay, ext) {
      var one = Object.assign({}, o, { arena: arena, gameplay: gameplay }), look = await storeLook(one, now);
      return look.doc ? (await storeVariant(one, look, ext)).entry || null : null;
    }
    for (var key of Array.from(have)) {
      if (typeof key !== 'string' || key.indexOf('built|') !== 0) continue;
      var rec = (await getAll(db, [key]))[key], ok = await verdict(o, db, key, rec, now, have, entry, raws);
      if (ok && have.has(rec.keys.map)) { await usable(o, db, key, rec, have); ok = !rec.staleGround; }
      if (!ok) { gone.push(key); continue; }
      [rec.keys.arena, rec.keys.map, rec.keys.fit].concat(rec.kinds || [], rec.res || []).forEach(function (k) { named.add(k); });
    }
    have.forEach(function (k) {
      if (typeof k === 'string' && k.indexOf('built|') !== 0 && !named.has(k)) gone.push(k);
    });
    for (var i = 0; i < gone.length; i += 500) await drop(db, gone.slice(i, i + 500));
    S.tidied = gone.length;
  }
  window.MapBuildPage = {
    manifest: manifest,
    prepared: prepared,
    // in the game, is the mod's check of the stored maps after a client update still ahead (the marks may change by it)
    checking: function (o) { return o.reader && !o.ask ? Promise.resolve(false) : gameInfo(o).then(function (i) { return !!i.sig && i.checked !== i.sig; }); },
    heldDigest: function () { return idb().then(function (db) { return heldDigest(db); }); },
    PUBLISH_IN_GAME: PUBLISH_IN_GAME,
    STORE_FIRST: STORE_FIRST,
    _workerMain: workerMain, _dropServed: dropServed, _tidy: tidy,   // tests/test_map_store_page.cjs
    obtain: async function (o) {
      var T = { waitMod: 0 }, t = performance.now(), t0 = t, progress = o.progress || function () {};
      // 29.11 (BACKLOG 148): o.extent 'chunks' - the map to the terrain chunks' end, stored apart from the default one
      // (its own keys and record), so a switch builds it once and both stay
      var extent = o.extent === 'chunks' ? 'chunks' : null;
      var db = await idb(), builtKey = builtKeyOf(o.arena, o.gameplay, extent);
      // the store's numbers for the opening's record (playback.js openingLine prints info.worker.store)
      var S = { hit: false, miss: null, products: 0, packs: 0 };
      function done(r, v) { r.info.worker = r.info.worker || {}; r.info.worker.store = S; later(o, S, v ? Object.assign({ extent: extent }, v) : null); return r; }
      // 1. what is stored and stands: no raw file, no word to the mod. The shared store's variant (STORE_FIRST), else what this
      // browser built before
      var now = await gameNow(o), sig = now.sig, rec = (await getAll(db, [builtKey]))[builtKey], look = null, sv = null;
      var stands = rec ? await standing(o, rec, now).catch(function () { return null; }) : false;
      async function lookInStore() {
        var q = performance.now();
        try { look = await storeLook(o, now); sv = await storeVariant(o, look, extent); } catch (e) { look = null; S.miss = 'store unreadable: ' + (e && e.message || e); }
        T.storeLook = performance.now() - q;
      }
      // the store's entry read by the worker as the result; one not proven by the signature is marked current (publish)
      function stored(sr, entry, how) {
        S.hit = true; S.miss = null; S.only = DROP_OWN_COPY; S.how = how; S.by = entry.by; S.products = sr.store.products; S.packs = sr.store.packs; S.readMs = Math.round(sr.store.ms);
        T.storeRead = performance.now() - t; T.total = performance.now() - t0;
        return done({ arena: sr.arena, map: sr.map, info: { source: 'store', keys: entry.keys, builtAt: entry.at, times: T, worker: sr.times } },
          how === 'signature' ? null : { keys: entry.keys, proven: true });
      }
      // -> the result, or null (built below)
      async function take(entry, how) {
        progress('Reading the stored map...'); t = performance.now();
        var sr = await build(o, null, null, false, null, look, entry);
        if (sr.error) { S.unreadable = true; S.miss = 'stored map unreadable: ' + String(sr.error).split('\n')[0]; return null; }
        if (MapBuild.arenaStale(sr.arena)) { T.staleGlob = true; S.miss = 'stored map built before 21.12 on a non-square map'; return null; }
        return stored(sr, entry, how);
      }
      // the store's variant, asked for once an opening; null: not there, or not to be used (S.miss says why)
      var tried = false;
      async function fromStoreFirst() {
        if (tried) return null;
        if (!look) await lookInStore();
        tried = true;
        if (!look) return null;
        if (sv.entry) return take(sv.entry, sv.how);
        S.miss = sv.why; look.stale = sv.stale || null;
        return null;
      }
      var hit = STORE_FIRST ? await fromStoreFirst() : null;
      if (hit) return hit;
      // a record of the packages before an update: the store's variant of the same map, marked current, says it stands
      if (stands === null && (sig || now.find)) { if (!look) await lookInStore(); if (sv && sv.entry) stands = await standing(o, rec, now, sv.entry).catch(function () { return null; }); }
      // 21.11: the record also names the builder it was made by - a newer builder (new kinds of objects) never reuses an
      // older builder's map (1.24: the scenario buildings were not drawn, the map of 1.23 came from here)
      if (stands) {
        t = performance.now();
        var g = await getAll(db, [rec.keys.arena, rec.keys.map]), at0 = atlasOf(g[rec.keys.map]);
        // 21.12: a non-square map built before glob.pz (Paris' black ground) is built again under its new keys
        if (MapBuild.arenaStale(g[rec.keys.arena])) T.staleGlob = true;
        else if (g[rec.keys.arena] && g[rec.keys.map] && fitsRenderer(at0, o.maxTexture)) {
          var kinds0 = MapBuild.kindRecordKeys(g[rec.keys.map].trees.kinds);
          var n = await hydrated(db, g[rec.keys.map]);
          if (n === null) { await drop(db, [rec.keys.map]); T.kindsMissing = true; }   // built again below
          else {
            if (!rec.kinds || (sig && rec.sig !== sig)) await put(db, builtKey, Object.assign({}, rec, { sig: sig || rec.sig, kinds: kinds0, atlas: at0 }));
            T.idbRead = performance.now() - t; T.total = performance.now() - t0;
            if (!tried) S.miss = 'IndexedDB first';
            // 18.12: a map this IndexedDB holds goes into the store too (copied; IndexedDB keeps its own)
            return done({ arena: g[rec.keys.arena], map: g[rec.keys.map], info: { source: 'IndexedDB', keys: rec.keys, builtAt: rec.builtAt, times: T, kindRecords: n } },
              { keys: rec.keys, kinds: kinds0, res: rec.res || [], recipe: rec.recipe || [], atlas: at0, proven: !!(sig || now.find) });
          }
        }
      }
      // 2. 18.12: the shared store - this variant whole and fresh: nothing built, nothing read from the packages, nothing
      // kept in IndexedDB (the store keeps it)
      hit = await fromStoreFirst();
      if (hit) return hit;
      t = performance.now();
      var storeHeld = storeKeysHeld(look);
      function made(r, keys) {
        S.products = r.store ? r.store.products : 0; S.packs = r.store ? r.store.packs : 0;
        if (r.store && r.store.unreadable) S.unreadable = true;
        return Object.assign({ keys: keys, atlas: atlasOf(r.map), proven: true }, r.made || {});
      }
      function record(keys, m) { return { keys: keys, client: o.client || null, sig: sig, builder: MapBuild.VERSION, builtAt: Date.now(), res: m.res || [], recipe: m.recipe || [], kinds: m.kinds || [], atlas: m.atlas || null }; }
      // `missing`: what the build needed of the set there - only that (true: all of it, when that could not be given)
      async function raw(missing) {
        if (o.ask) {
          progress('Asking the game for the map files...');
          var q = performance.now(), dg = missing ? null : await heldDigest(db, storeHeld);
          await o.ask(Object.assign({ arena: o.arena }, missing === true ? { whole: true } : missing ? { need: missing } : { held: dg.held, resv: MapBuild.RESV }));
          q = performance.now() - q; T.waitMod += q;
          if (!missing) T.copyMs = q;
        }
        return manifest(o.arena, o.rawRoot);
      }
      // 17.12: outside the game the mod's raw set when it is there, else the game's packages (the worker reads them)
      if (o.reader && !o.ask) {
        var held = await readManifest(o, now.find ? now : null);
        if (!held) {
          T.manifestAndKeys = performance.now() - t; t = performance.now();
          progress('Reading the map from the game files...');
          var p = await build(o, null, null, false, await heldDigest(db, storeHeld), look);
          if (p.error && p.heldMissing) { T.rebuiltWhole = p.heldMissing; p = await build(o, null, null, true, null, look); }
          if (p.error) throw new Error('map build: ' + p.error);
          if (p.fromStore) return stored(p, look.stale, 'keys');
          var mp = made(p, p.keys), rp = record(p.keys, mp);
          await put(db, builtKey, rp);
          T.worker = performance.now() - t; T.total = performance.now() - t0;
          return done({ arena: p.arena, map: p.map, info: { source: 'built', from: 'packages', keys: p.keys, builtAt: rp.builtAt, times: T, worker: p.times, build: p.buildTimes, built: p.built, counts: p.counts } }, mp);
        }
      }
      var man = o.reader && !o.ask ? held : await raw(false), keys = MapBuild.keys(man, o.gameplay, extent);
      T.manifestAndKeys = performance.now() - t; t = performance.now();
      // 2b. stored under the raw set's keys (built before this record existed, or under another client's record)
      var got = await getAll(db, [keys.arena, keys.map]), kr = null;
      if (got[keys.arena] && got[keys.map] && fitsRenderer(atlasOf(got[keys.map]), o.maxTexture)) {
        var kinds2 = MapBuild.kindRecordKeys(got[keys.map].trees.kinds), at2 = atlasOf(got[keys.map]);
        kr = await hydrated(db, got[keys.map]);
        if (kr === null) { await drop(db, [keys.map]); T.kindsMissing = true; }   // built again below
      }
      if (kr !== null) {
        // the same map recorded before: the products of its resources are known, and go into the store with it
        var m2 = { recipe: MapStore.recipe(man), kinds: kinds2, atlas: at2,
          res: rec && rec.keys.map === keys.map && rec.res && rec.res.length ? rec.res : heldProducts(MapStore.recipe(man), new Set(await allKeys(db))) };
        await put(db, builtKey, record(keys, m2));
        T.idbRead = performance.now() - t; T.total = performance.now() - t0;
        return done({ arena: got[keys.arena], map: got[keys.map], info: { source: 'IndexedDB', keys: keys, times: T, kindRecords: kr } },
          Object.assign({ keys: keys, proven: true }, m2));
      }
      T.idbRead = performance.now() - t; t = performance.now();
      // 2c. 21.12 (backlog 224): the files of now give the very map the store holds from before a client update
      if (look && look.stale && look.stale.keys.map === keys.map) {
        var kept = await take(look.stale, 'keys');
        if (kept) return kept;
      }
      // 3. built here; what it needed of the resources held back is asked for meanwhile (raw), and only when that could not
      // be given is the map built once more, from the whole set
      progress('Building the map...');
      var r = await build(o, man, keys, false, null, look, null, o.ask ? function (paths) { return raw(paths).then(function (m) { progress('Building the map...'); return m; }); } : null);
      if (r.error && r.heldMissing && o.ask) {
        T.rebuiltWhole = r.heldMissing; t = performance.now();
        man = await raw(true); keys = MapBuild.keys(man, o.gameplay, extent);
        T.wholeMs = performance.now() - t; t = performance.now();
        progress('Building the map...');
        r = await build(o, man, keys, false, null, look);
      }
      if (r.error) throw new Error('map build: ' + r.error);
      var m3 = made(r, keys), r3 = record(keys, m3);
      await put(db, builtKey, r3);
      T.worker = performance.now() - t; T.total = performance.now() - t0;
      return done({ arena: r.arena, map: r.map, info: { source: 'built', keys: keys, builtAt: r3.builtAt, times: T, worker: r.times, build: r.buildTimes, built: r.built, counts: r.counts } }, m3);
    }
  };
})();
