/* The vehicles of a battle from files (17.12.2026, BACKLOG 131 part E): every input parts A-D name as "the client's code",
   for a vehicle's base64 compact descriptor, read with no game running.
   Two sources, in this order:
     1. the mod's own files (CFG/data): a vehicle file of this very compact descriptor written by this client
        (data/playback/vehicles/<type>--<crc>.js, data/vehicles/<type>.js), the type's characteristics file (data/ttx),
        the battle's aim inputs (data/playback/aim-<battle>.js) and the model files (data/models/<key>.js);
     2. the game's own files: res/packages/*.pkg - scripts.pkg's item_defs (the vehicle XML, its nation's components,
        list.xml, shells.xml, the common vehicle.xml) and each part's .havok - computed as the mod's Python does
        (vehicle_xml.py, armor.ArmorCatalog, exporter.scene_statics / aim_block / shooter_block / shot_candidates,
        geometry.extract / client_box) and as the client's items package reads its XML.
   A figure the files cannot give is left out - never a nominal one in its place.
   Files are reached through ONE reader: {size(path), read(path, offset, length) -> Promise<Uint8Array>, list(dir)}, paths
   relative to the game folder ('res/packages/scripts.pkg', 'mods/configs/local.armor_inspector/data/...'); a .pkg is a
   zip read by its directory, never whole.
     var v = await BattleVehicles.load(reader, compacts, options)   options: {client (the battle's version.xml text or
       'v.2.4.2.1 #1012'), battle (its id: the aim file), cfg (the mod's folder, default mods/configs/local.armor_inspector),
       sources: ['mod', 'game'] (the order; one of them alone for a comparison)}
     v.statics(compact)          scene.js source.statics
     v.model(resource)           scene.js source.model -> [key, document]
     v.gunInputs(compact)        aim-other.js inputs(compact)
     v.client                    assemble.js options.client {typeOf, shooter, identity, devices}
   Classic script, no DOM: the page, a Web Worker (after playback/mapbuild.js and mapbuild9.js) and node. */
(function (root) {
  'use strict';
  function lib(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') { var m = require(file); return root[name] || m; }
    throw new Error(name + ' is not loaded');
  }
  function MB() { if (!root.MapBuild && typeof require === 'function') { require('../playback/mapbuild.js'); require('../playback/mapbuild9.js'); } return root.MapBuild; }
  var td = new TextDecoder('utf-8');

  // ---- the client's packages: THE ONE reader of them for the pages (map_raw.Packages: a path's first package in name
  // order wins). 18.12.2026 (the user's case, Edge outside the game: 29_el_hallouf's files took 41.4 s to collect, the
  // build 1.2 s - the browser's price per read, awaited one by one; outputs/shared-map-store-design-2026-12-18.md):
  //  - one directory index per reader, shared by every user in a worker (the map's files, the vehicles' batches, Hits'
  //    builder: Packages.of(reader)), held as columns of the mod's own key (map_raw.path_key: crc32 and adler32 of the
  //    lower-case path) instead of 500 000 strings; outside the game kept in IndexedDB 'bullba-packages' a package a
  //    record, valid while the package's size and modification time are the same (a client update reads only the
  //    packages it changed);
  //  - a member's reads asked together are read together: the requests of one turn of the event loop are grouped by
  //    package, ranges at most GAP bytes apart read in one call of at most SPAN bytes, LANES calls at a time; the
  //    member's local header rides in the same range as its data (its length is the central directory's, checked);
  //  - keep(true) ... keep(false): the ranges read meanwhile are kept, so a second pass over the same members (map-raw.js
  //    reads every object's files concurrently first, then in its own order) reads nothing again.
  //    pk.io: the reader's calls and bytes - {listCalls, statCalls, dirCalls, dirBytes, memberCalls, memberBytes,
  //    requests, cacheHits, indexKept, indexParsed, indexStored, indexMs}
  var PK_INDEX_V = 1, PK_DB = 'bullba-packages', PK_STORE = 'p';
  // measured on 29_el_hallouf in node, 18.12.2026 (cold, nothing held): 6919 reads of 69 MB before; gap 128 KB, ahead 16 KB,
  // 4 lanes: about 1000 reads of 105 MB (4096 / 0: 4028 reads, 68 MB; 512 KB / 16 KB: 678 reads, 128 MB) - the browser's
  // price of a read against a megabyte is not known: these are the middle of the measured trade
  var PK_GAP = 128 << 10, PK_AHEAD = 16 << 10, PK_SPAN = 4 << 20, PK_LANES = 4, PK_CACHE_MAX = 256 << 20;
  async function inflateRaw(bytes) {
    var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
    w.write(bytes); w.close();
    var r = ds.readable.getReader(), parts = [], n = 0;
    for (;;) { var x = await r.read(); if (x.done) break; parts.push(x.value); n += x.value.length; }
    if (parts.length === 1) return parts[0];
    var out = new Uint8Array(n), p = 0;
    parts.forEach(function (a) { out.set(a, p); p += a.length; });
    return out;
  }
  function u16(b, at) { return b[at] | b[at + 1] << 8; }
  function u32(b, at) { return (b[at] | b[at + 1] << 8 | b[at + 2] << 16) + b[at + 3] * 16777216; }
  function u64(b, at) { return u32(b, at) + u32(b, at + 4) * 4294967296; }
  var CRC_T = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  }());
  var pkKey = [0, 0];   // the last key computed (keyBytes): [crc32, adler32]
  /* map_raw.path_key of the bytes [from, to) of a UTF-8 path, ASCII capitals lowered on the way (`lower`) */
  function keyBytes(b, from, to, lower) {
    var c = 0xffffffff, a = 1, s = 0, big = to - from >= 5552;
    for (var i = from; i < to; i++) {
      var x = b[i];
      if (lower && x >= 65 && x <= 90) x += 32;
      c = CRC_T[(c ^ x) & 255] ^ (c >>> 8);
      a += x; s += a;
      if (big) { a %= 65521; s %= 65521; }
    }
    pkKey[0] = (c ^ 0xffffffff) >>> 0; pkKey[1] = ((s % 65521) * 65536 + a % 65521) >>> 0;
    return pkKey;
  }
  var te = typeof TextEncoder === 'function' ? new TextEncoder() : null, pkCodes = new Uint8Array(1024);
  function keyText(low) {
    var n = low.length, ascii = n <= pkCodes.length;
    for (var i = 0; ascii && i < n; i++) { var c = low.charCodeAt(i); if (c > 127) ascii = false; else pkCodes[i] = c; }
    return ascii ? keyBytes(pkCodes, 0, n, false) : (function (b) { return keyBytes(b, 0, b.length, false); }(te.encode(low)));
  }
  // names the index keeps as text: the terrain chunks (map-raw.js) and the vehicles' list.xml (Game.roots)
  var KEEP_END = ['o.cdata_processed', 'list.xml'].map(function (s) { return Array.from(s).map(function (c) { return c.charCodeAt(0); }); });
  function keepName(low) {
    return (low.indexOf('spaces/') === 0 && low.slice(-17) === 'o.cdata_processed') || (low.slice(-9) === '/list.xml' && low.indexOf('scripts/item_defs/vehicles/') >= 0);
  }
  function endsLike(b, p, e, tail) {
    if (e - p < tail.length) return false;
    for (var i = 0, at = e - tail.length; i < tail.length; i++) { var x = b[at + i]; if (x >= 65 && x <= 90) x += 32; if (x !== tail[i]) return false; }
    return true;
  }
  /* map_raw.read_directory of one package -> its record: the members' columns in the directory's order (k1, k2 the path
     key; lho, csize, usize, crc, method; hdr = 30 + name + extra lengths, the local header's length when it repeats the
     central one) and the kept names */
  function directoryRecord(name, cd, n) {
    var k1 = new Uint32Array(n), k2 = new Uint32Array(n), lhoA = new Float64Array(n), cs = new Float64Array(n), us = new Float64Array(n);
    var crcA = new Uint32Array(n), hdr = new Uint16Array(n), meth = new Uint8Array(n), kept = [], m = 0, q = 0;
    for (var k = 0; k < n; k++) {
      var method = u16(cd, q + 10), crc = u32(cd, q + 16), csize = u32(cd, q + 20), usize = u32(cd, q + 24);
      var nl = u16(cd, q + 28), xl = u16(cd, q + 30), cl = u16(cd, q + 32), lho = u32(cd, q + 42), p0 = q + 46, p1 = p0 + nl;
      if (csize === 0xffffffff || usize === 0xffffffff || lho === 0xffffffff) {
        for (var x = p1, xe = x + xl; x + 4 <= xe; x += 4 + u16(cd, x + 2)) {
          if (u16(cd, x) !== 1) continue;
          var z = x + 4;
          if (usize === 0xffffffff) { usize = u64(cd, z); z += 8; }
          if (csize === 0xffffffff) { csize = u64(cd, z); z += 8; }
          if (lho === 0xffffffff) lho = u64(cd, z);
        }
      }
      q = p1 + xl + cl;
      if (nl && cd[p1 - 1] === 0x2f) continue;   // a folder
      var ascii = true;
      for (var j = p0; j < p1; j++) if (cd[j] > 127) { ascii = false; break; }
      var key = ascii ? keyBytes(cd, p0, p1, true) : keyText(td.decode(cd.subarray(p0, p1)).toLowerCase());
      if (!ascii || endsLike(cd, p0, p1, KEEP_END[0]) || endsLike(cd, p0, p1, KEEP_END[1])) {
        var low = td.decode(cd.subarray(p0, p1)).toLowerCase();
        if (keepName(low)) kept.push(low);
      }
      k1[m] = key[0]; k2[m] = key[1]; lhoA[m] = lho; cs[m] = csize; us[m] = usize; crcA[m] = crc; hdr[m] = Math.min(65535, 30 + nl + xl); meth[m] = method; m++;
    }
    // offsets and sizes as u32 unless one passes 4 GB (zip64): 20 MB of records for the client's 500 000 members -> 14 MB
    function fit(a) { a = a.subarray(0, m); for (var i = 0; i < m; i++) if (a[i] > 0xffffffff) return a.slice(); return Uint32Array.from(a); }
    return { v: PK_INDEX_V, name: name, n: m, k1: k1.slice(0, m), k2: k2.slice(0, m), lho: fit(lhoA), csize: fit(cs), usize: fit(us),
      crc: crcA.slice(0, m), hdr: hdr.slice(0, m), method: meth.slice(0, m), kept: kept };
  }
  /* the records of every package (in name order) as one table: an open-addressing hash of the path keys, the first row of
     a key kept - the first package in name order, the first entry of a package */
  function PackIndex(recs) {
    var n = 0, i;
    for (i = 0; i < recs.length; i++) n += recs[i].n;
    var size = 1; while (size < n * 2) size *= 2;
    this.recs = recs; this.mask = size - 1; this.slots = new Int32Array(size); this.pkgOf = new Uint16Array(n); this.rowOf = new Uint32Array(n);
    this.k1 = new Uint32Array(n); this.k2 = new Uint32Array(n); this.kept = [];
    var r = 0;
    for (i = 0; i < recs.length; i++) {
      var rec = recs[i];
      this.k1.set(rec.k1, r); this.k2.set(rec.k2, r);
      for (var j = 0; j < rec.n; j++, r++) {
        this.pkgOf[r] = i; this.rowOf[r] = j;
        var h = (rec.k1[j] ^ Math.imul(rec.k2[j], 0x9e3779b1)) & this.mask;
        for (;;) {
          var s = this.slots[h];
          if (!s) { this.slots[h] = r + 1; break; }
          if (this.k1[s - 1] === rec.k1[j] && this.k2[s - 1] === rec.k2[j]) break;   // the first one stays
          h = (h + 1) & this.mask;
        }
      }
      for (j = 0; j < rec.kept.length; j++) this.kept.push(rec.kept[j]);
    }
  }
  /* [package, local header offset, method, compressed size, size, crc32, local header length (when it repeats the central
     one)] of a lower-case path, or null */
  PackIndex.prototype.find = function (low) {
    var key = keyText(low), a = key[0], b = key[1], h = (a ^ Math.imul(b, 0x9e3779b1)) & this.mask;
    for (;;) {
      var s = this.slots[h];
      if (!s) return null;
      if (this.k1[s - 1] === a && this.k2[s - 1] === b) {
        var rec = this.recs[this.pkgOf[s - 1]], j = this.rowOf[s - 1];
        return [rec.name, rec.lho[j], rec.method[j], rec.csize[j], rec.usize[j], rec.crc[j], rec.hdr[j]];
      }
      h = (h + 1) & this.mask;
    }
  };
  // the records kept between visits (outside the game): IndexedDB, a package a record; none where there is no IndexedDB
  var idbStore = {
    available: function () { return typeof indexedDB !== 'undefined'; },
    open: function () {
      return new Promise(function (ok, fail) {
        var r = indexedDB.open(PK_DB, 1);
        r.onupgradeneeded = function () { r.result.createObjectStore(PK_STORE); };
        r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); };
      });
    },
    all: async function () {
      var db = await this.open();
      return new Promise(function (ok, fail) {
        var r = db.transaction(PK_STORE, 'readonly').objectStore(PK_STORE).getAll();
        r.onsuccess = function () { db.close(); ok(r.result || []); }; r.onerror = function () { db.close(); fail(r.error); };
      });
    },
    write: async function (put, drop) {
      var db = await this.open();
      return new Promise(function (ok, fail) {
        var tx = db.transaction(PK_STORE, 'readwrite'), st = tx.objectStore(PK_STORE);
        put.forEach(function (rec) { st.put(rec, rec.name); });
        drop.forEach(function (name) { st.delete(name); });
        tx.oncomplete = function () { db.close(); ok(); }; tx.onerror = function () { db.close(); fail(tx.error); };
      });
    }
  };
  // the next turn of the event loop, after every pending promise (the requests of one turn are read together)
  var nextTurn = (function () {
    if (typeof setImmediate === 'function') return function (fn) { setImmediate(fn); };
    if (typeof MessageChannel === 'function') {
      var ch = null, fns = [];
      return function (fn) {
        if (!ch) { ch = new MessageChannel(); ch.port1.onmessage = function () { var f = fns.shift(); if (f) f(); }; }
        fns.push(fn); ch.port2.postMessage(0);
      };
    }
    return function (fn) { setTimeout(fn, 0); };
  }());
  var shared = typeof WeakMap === 'function' ? new WeakMap() : null;
  function Packages(reader, folder, o) {
    o = o || {};
    this.reader = reader; this.dir = folder || 'res/packages'; this.list = null; this.files = new Map(); this.idx = null;
    this.store = o.store === undefined ? (idbStore.available() ? idbStore : null) : o.store;
    this.gap = o.gap == null ? PK_GAP : o.gap; this.span = o.span || PK_SPAN; this.lanes = o.lanes || PK_LANES; this.ahead = o.ahead == null ? PK_AHEAD : o.ahead;
    this.q = []; this.armed = false; this.active = 0; this.at = new Map(); this.last = null;
    this.cache = null; this.cacheBytes = 0; this.keeping = 0;
    this.io = { listCalls: 0, statCalls: 0, dirCalls: 0, dirBytes: 0, memberCalls: 0, memberBytes: 0, requests: 0, cacheHits: 0,
      indexKept: 0, indexParsed: 0, indexStored: 0, indexMs: 0 };
  }
  /* the one Packages of a reader (its index read once for everyone in this worker or page) */
  Packages.of = function (reader, folder) {
    if (!shared || folder) return new Packages(reader, folder);
    // 18.12 (wave 2): one per FOLDER - game-folder.js's tagged(purpose) readers are distinct objects over one handle
    var at = reader && reader.handle && typeof reader.handle === 'object' ? reader.handle : reader;
    var p = shared.get(at);
    if (!p) shared.set(at, p = new Packages(reader));
    return p;
  };
  Packages.prototype.names = async function () {
    if (!this.list) { this.io.listCalls++; this.list = (await this.reader.list(this.dir)).filter(function (n) { return /\.pkg$/i.test(n); }).sort(); }
    return this.list;
  };
  /* [size, modification time in whole seconds or null] of a package */
  Packages.prototype.stat = async function (name) {
    var p = this.dir + '/' + name;
    this.io.statCalls++;
    if (typeof this.reader.file === 'function') {
      var f = await this.reader.file(p);
      if (f && f.size != null) return [f.size, f.lastModified != null ? Math.floor(f.lastModified / 1000) : null];
    }
    return [await this.reader.size(p), null];
  };
  Packages.prototype.dirRead = async function (p, off, len) {
    var b = await this.reader.read(p, off, len);
    this.io.dirCalls++; this.io.dirBytes += b.length;
    return b;
  };
  /* one package's directory read and made a record */
  Packages.prototype.parse = async function (name, size) {
    var p = this.dir + '/' + name, tail = Math.min(size, 65557 + 20);
    var buf = await this.dirRead(p, size - tail, tail), e = -1;
    for (var i = buf.length - 22; i >= 0; i--) if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 5 && buf[i + 3] === 6) { e = i; break; }
    if (e < 0) throw new Error('no end of central directory: ' + name);
    var n = u16(buf, e + 10), cdSize = u32(buf, e + 12), cdOff = u32(buf, e + 16);
    if (n === 0xffff || cdOff === 0xffffffff) {
      var l = -1;
      for (i = e - 20; i >= 0; i--) if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 6 && buf[i + 3] === 7) { l = i; break; }
      var r = await this.dirRead(p, u64(buf, l + 8), 56);
      n = u64(r, 32); cdSize = u64(r, 40); cdOff = u64(r, 48);
    }
    // the directory often lies inside the tail read already
    var cd = cdOff >= size - tail && cdOff + cdSize <= size ? buf.subarray(cdOff - (size - tail), cdOff - (size - tail) + cdSize) : await this.dirRead(p, cdOff, cdSize);
    return directoryRecord(name, cd, n);
  };
  /* the index: the kept records of unchanged packages, the others' directories read (LANES at a time) */
  Packages.prototype.index = function () {
    if (!this.idx) {
      var self = this, locks = typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function' && this.store ? navigator.locks : null;
      // the workers of one page start together (the map, the vehicles, Hits' builder): one reads the directories and
      // keeps them, the others wait for it and take what it kept
      var load = function () { return self.loadIndex(); };
      var locked = null;
      if (locks) { try { locked = locks.request('bullba-packages-index', load).catch(function () { return load(); }); } catch (e) { locked = null; } }   // no lock here: alone
      this.idx = (locked || load()).catch(function (e) { self.idx = null; throw e; });
    }
    return this.idx;
  };
  Packages.prototype.loadIndex = async function () {
    var t0 = Date.now(), self = this, names = await this.names(), kept = new Map(), stats = new Array(names.length), recs = new Array(names.length);
    if (this.store) { try { (await this.store.all()).forEach(function (r) { if (r && r.v === PK_INDEX_V) kept.set(r.name, r); }); } catch (e) { /* none kept */ } }
    async function each(fn) {
      var next = 0;
      async function lane() { while (next < names.length) { var i = next++; await fn(i); } }
      var ls = []; for (var k = 0; k < Math.min(self.lanes, names.length); k++) ls.push(lane());
      await Promise.all(ls);
    }
    await each(async function (i) { stats[i] = await self.stat(names[i]); });
    var fresh = [];
    await each(async function (i) {
      var k = kept.get(names[i]), st = stats[i];
      if (k && st[1] != null && k.size === st[0] && k.mtime === st[1]) { recs[i] = k; self.io.indexKept++; return; }
      recs[i] = await self.parse(names[i], st[0]); recs[i].size = st[0]; recs[i].mtime = st[1];
      self.io.indexParsed++;
      if (st[1] != null) fresh.push(recs[i]);
    });
    var gone = Array.from(kept.keys()).filter(function (n) { return names.indexOf(n) < 0; });
    if (this.store && (fresh.length || gone.length)) {
      try { await this.store.write(fresh, gone); this.io.indexStored += fresh.length; } catch (e) { /* kept for this visit only */ }
    }
    var idx = new PackIndex(recs);
    // [lower-case name, size, whole seconds] of every package: map-store.js signature (the mod's map_raw.store_signature)
    this.statList = names.map(function (n, i) { return [n.toLowerCase(), stats[i][0], stats[i][1]]; });
    this.io.indexMs += Date.now() - t0;
    return idx;
  };
  /* the packages' [name, size, mtime] list the index was made under (map-store.js signature) */
  Packages.prototype.signatureList = async function () { await this.index(); return this.statList || []; };
  /* (entry or null) of a client path, the first package in name order that has it */
  Packages.prototype.find = async function (path) {
    return (await this.index()).find(String(path).toLowerCase());
  };
  /* the kept names (the terrain chunks, the vehicles' list.xml) of every package in name order, lower case */
  Packages.prototype.keptNames = async function () { return (await this.index()).kept; };
  /* the terrain chunks' paths of one arena (map_raw.Packages.chunks; a name in two packages twice) */
  Packages.prototype.chunks = async function (arena) {
    var sp = ('spaces/' + arena + '/').toLowerCase();
    return (await this.keptNames()).filter(function (path) {
      return path.slice(-17) === 'o.cdata_processed' && path.indexOf(sp) === 0 && path.length - sp.length === 25;
    }).sort();
  };
  // ---- the bytes: requests of one turn read together ----
  Packages.prototype.keep = function (on) {
    if (on) { if (!this.keeping++) { this.cache = new Map(); this.cacheBytes = 0; } }
    else if (this.keeping && !--this.keeping) { this.cache = null; this.cacheBytes = 0; }
  };
  Packages.prototype.cached = function (pkg, off, end) {
    var list = this.cache.get(pkg);
    if (!list) return null;
    for (var i = list.length - 1; i >= 0; i--) { var c = list[i]; if (c[0] <= off && end <= c[0] + c[1].length) return c[1].subarray(off - c[0], end - c[0]); }
    return null;
  };
  /* bytes [off, off + len) of a package */
  Packages.prototype.raw = function (pkg, off, len) {
    this.io.requests++;
    if (!(len > 0)) return Promise.resolve(new Uint8Array(0));
    var hit = this.cache && this.cached(pkg, off, off + len);
    if (hit) { this.io.cacheHits++; return Promise.resolve(hit); }
    var self = this;
    return new Promise(function (ok, no) {
      self.q.push({ pkg: pkg, off: off, end: off + len, ok: ok, no: no });
      if (!self.armed) { self.armed = true; nextTurn(function () { self.armed = false; self.flush(); }); }
    });
  };
  // the requests wait while every lane is busy: when one frees, all that wait are grouped (by package, by offset; ranges
  // at most `gap` apart and at most `span` long in one read) and as many reads start as lanes are free - the rest wait on
  // with what comes meanwhile, so a read stays as large as the walk's requests allow
  Packages.prototype.flush = function () { this.pump(); };
  Packages.prototype.pump = function () {
    var self = this;
    if (this.active >= this.lanes || !this.q.length) return;
    var q = this.q, by = new Map(), jobs = [];
    q.forEach(function (r) { var l = by.get(r.pkg); if (!l) by.set(r.pkg, l = []); l.push(r); });
    by.forEach(function (list, pkg) {
      list.sort(function (a, b) { return a.off - b.off || a.end - b.end; });
      var job = null;
      list.forEach(function (r) {
        if (job && r.off <= job.end + self.gap && Math.max(job.end, r.end) - job.off <= self.span) { job.end = Math.max(job.end, r.end); job.reqs.push(r); }
        else { job = { pkg: pkg, off: r.off, end: r.end, reqs: [r] }; jobs.push(job); }
      });
    });
    // while the ranges are kept, a read takes `ahead` bytes more: the next files of a model lie right after it
    if (this.cache && this.ahead) jobs.forEach(function (job) { job.end += Math.min(self.ahead, Math.max(0, self.span - (job.end - job.off))); });
    var start = jobs.slice(0, this.lanes - this.active);
    this.q = [];
    jobs.slice(start.length).forEach(function (job) { Array.prototype.push.apply(self.q, job.reqs); });
    start.forEach(function (job) {
      self.active++; self.io.memberCalls++;
      self.reader.read(self.dir + '/' + job.pkg, job.off, job.end - job.off).then(function (b) {
        self.io.memberBytes += b.length;
        if (self.cache && self.cacheBytes + b.length <= PK_CACHE_MAX) {
          var l = self.cache.get(job.pkg); if (!l) self.cache.set(job.pkg, l = []);
          l.push([job.off, b]); self.cacheBytes += b.length;
        }
        job.reqs.forEach(function (r) { r.ok(b.subarray(r.off - job.off, r.end - job.off)); });
      }, function (err) { job.reqs.forEach(function (r) { r.no(err); }); }).then(function () {
        self.active--;
        // the requests the answer brought come in the next turn: wait for them before grouping
        if (!self.armed) { self.armed = true; nextTurn(function () { self.armed = false; self.pump(); }); }
      });
    });
  };
  /* where a member's data starts (its local header read) */
  Packages.prototype.dataAt = async function (e) {
    var k = e[0] + '|' + e[1];
    if (!this.at.has(k)) { var h = await this.raw(e[0], e[1], 30); this.at.set(k, e[1] + 30 + u16(h, 26) + u16(h, 28)); }
    return this.at.get(k);
  };
  /* bytes [start, start + length) of a member: a stored one read by offset (its local header asked in the same turn, so
     both come in one read when near), a deflated one inflated whole (the last one kept) */
  Packages.prototype.member = async function (e, start, length) {
    start = start || 0;
    var k = e[0] + '|' + e[1], at = this.at.get(k);
    if (e[2] !== 0) {
      var w;
      if (this.last && this.last[0] === k) w = this.last[1];
      else { w = await inflateRaw(await this.raw(e[0], at == null ? await this.dataAt(e) : at, e[3])); this.last = [k, w]; }
      return w.subarray(start, length == null ? undefined : start + length);
    }
    if (length == null) length = e[4] - start;
    if (at != null) return this.raw(e[0], at + start, length);
    if (!e[6]) return this.raw(e[0], (await this.dataAt(e)) + start, length);
    var hp = this.raw(e[0], e[1], 30), dp = this.raw(e[0], e[1] + e[6] + start, length), h = await hp;
    at = e[1] + 30 + u16(h, 26) + u16(h, 28); this.at.set(k, at);
    if (at === e[1] + e[6]) return dp;
    dp.catch(function () {});
    return this.raw(e[0], at + start, length);
  };
  Packages.prototype.read = function (entry) { return this.member(entry, 0, null); };
  Packages.prototype.bytes = async function (path) {
    var e = await this.find(path);
    if (!e) throw new Error('not in the client packages: ' + path);
    return this.read(e);
  };
  Packages.prototype.xml = async function (path) {
    if (this.files.has(path)) return this.files.get(path);
    var e = await this.find(path);
    if (!e) throw new Error('not in the client packages: ' + path);
    var tree = MB().packedXml(await this.read(e), path);
    this.files.set(path, tree);
    return tree;
  };

  // ---- small helpers ----------------------------------------------------------------------------------------------
  var f32 = Math.fround, RAD = Math.PI / 180;
  var KMH_TO_MS = 0.27778;   // component_constants.KMH_TO_MS (speedLimits: 60 km/h -> 16.6668, the stores' own value)
  // nations.NAMES of the client (scripts/common/nations.pyc's constant tuple, read 17.12.2026)
  var NATIONS = ['ussr', 'germany', 'usa', 'china', 'france', 'uk', 'japan', 'czech', 'sweden', 'poland', 'italy'];
  var ITEM_DEFS = 'scripts/item_defs/vehicles/';
  var CLASS_TAGS = ['lightTank', 'mediumTank', 'heavyTank', 'AT-SPG', 'SPG'];   // exporter.VEHICLE_CLASS_TAGS (its order)
  function b64bytes(s) {
    s = String(s).trim(); s += '==='.slice((s.length + 3) % 4);
    var bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('latin1'), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function child(node, tag) { if (!node) return null; for (var i = 0; i < node.kids.length; i++) if (node.kids[i].tag === tag) return node.kids[i]; return null; }
  function kids(node) { return node ? node.kids : []; }
  function path(node, p) { var parts = p.split('/'); for (var i = 0; i < parts.length && node; i++) node = child(node, parts[i]); return node || null; }
  function text(node, p) { var n = p ? path(node, p) : node; return n ? String(n.text == null ? '' : n.text).trim() : null; }
  // A float as the client holds it: a text float of a vehicle's own XML is float32, of a component or common file a double
  // (tests/fixtures-local/ttx-offline/README.txt: measured against 95 in-game exports); a packed binary float is float32 already.
  function num(node) { var v = parseFloat(text(node)); if (!isFinite(v)) throw new Error('not a number: ' + (node && node.tag)); return node.v ? f32(v) : v; }
  function numOr(node, d) { return node ? num(node) : d; }
  function vec3(node) {
    var v = (text(node) || '').split(/\s+/).filter(Boolean).map(function (x) { return f32(parseFloat(x)); });
    if (v.length !== 3 || v.some(function (x) { return !isFinite(x); })) throw new Error('not a vector of 3: ' + (node && node.tag));
    return v;
  }
  // A number the mod's Python reads itself from its packed_xml text (a wheel's body): a packed binary float is written there
  // by Python 2's str(), 12 significant digits ('0.572237014771'); a text float stays as written.
  function py2float(t) {
    var v = parseFloat(t);
    return isFinite(v) && f32(v) === v && String(t).replace(/^-?0*\.?0*/, '').replace(/\./, '').length > 12 ? parseFloat(v.toPrecision(12)) : v;
  }
  function own(node) { (function mark(n) { n.v = 1; n.kids.forEach(mark); })(node); return node; }
  function translation(v) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, +v[0], +v[1], +v[2], 1]; }
  function copy(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function clientOf(text) { var m = /v\.([0-9.]+ #\d+)/.exec(String(text || '')); return m ? m[1] : String(text || ''); }
  async function sha256hex(bytes) {
    var d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), s = '';
    for (var i = 0; i < d.length; i++) s += (d[i] < 16 ? '0' : '') + d[i].toString(16);
    return s;
  }
  function hex8(n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); }

  /* The compact descriptor's head (vehicles.VehicleDescriptor.__initFromCompactDescr, vehicle_xml.descriptor_ids): byte 0
     the header (nation = header >> 4 & 15), the type id (a second byte when header & 2), then chassis, engine, fuel tank,
     radio and per turret slot turret and gun, each u16 LE. `slots` turret slots (the type's turretsN count). */
  function parseCompact(compact, slots) {
    var b = b64bytes(compact), p = b[0] & 2 ? 3 : 2, w = function (at) { return b[at] | b[at + 1] << 8; };
    var out = { bytes: b, nation: (b[0] >> 4) & 15, typeId: b[0] & 2 ? b[1] | b[2] << 8 : b[1],
      chassis: w(p), engine: w(p + 2), fuelTank: w(p + 4), radio: w(p + 6), turrets: [] };
    for (var i = 0; i < (slots || 1); i++) out.turrets.push([w(p + 8 + 4 * i), w(p + 10 + 4 * i)]);
    out.end = p + 8 + 4 * (slots || 1);
    return out;
  }

  // ---- source 2: the game's files ---------------------------------------------------------------------------------
  function Game(reader) { this.pk = Packages.of(reader); this.reader = reader; this.nations = new Map(); this.types = new Map(); this.havok = new Map(); this.mo = new Map(); }
  Game.prototype.xml = async function (p, isOwn) {
    // a Game's own parsed trees (own() marks them): the packages are shared by every Game of a reader, the trees are not
    if (!this.trees) this.trees = new Map();
    var tree = this.trees.get(p);
    if (!tree) { tree = MB().packedXml(await this.pk.bytes(p), p); this.trees.set(p, tree); }
    if (isOwn && !tree.v) own(tree);
    return tree;
  };
  /* The folders the vehicles' item_defs lie in: '' (scripts.pkg) and every extension's '<name>/' (an event's vehicles:
     grinch/scripts/item_defs/vehicles/germany/list.xml ...) */
  Game.prototype.roots = async function () {
    if (this.rootList) return this.rootList;
    var found = new Set(['']);
    (await this.pk.keptNames()).forEach(function (p) {   // every package's list.xml paths (Packages keeps them by name)
      var m = /^(?:([^/]+)\/)?scripts\/item_defs\/vehicles\/[a-z]+\/list\.xml$/.exec(p);
      if (m) found.add(m[1] ? m[1] + '/' : '');
    });
    return (this.rootList = Array.from(found).sort());
  };
  /* One nation: every root's list.xml (type id -> name, its listing and root), components/<kind>.xml (ids, shared
     sections; an extension's over the main ones), shells.xml */
  Game.prototype.nation = async function (index) {
    if (this.nations.has(index)) return this.nations.get(index);
    var name = NATIONS[index];
    if (!name) throw new Error('unknown nation ' + index);
    var n = { name: name, byId: new Map(), roots: new Map(), comps: {}, shells: new Map() }, roots = await this.roots(), self = this;
    var kinds = ['chassis', 'turrets', 'guns', 'engines', 'fuelTanks', 'radios'];
    kinds.forEach(function (k) { n.comps[k] = { ids: new Map(), shared: { tag: 'shared', kids: [] } }; });
    for (var r = 0; r < roots.length; r++) {
      var base = roots[r] + ITEM_DEFS + name + '/';
      if (!(await this.pk.find(base + 'list.xml'))) continue;
      kids(await this.xml(base + 'list.xml')).forEach(function (c) {
        var id = parseInt(text(c, 'id'), 10);
        if (isFinite(id) && !n.byId.has(id)) { n.byId.set(id, c); n.roots.set(c.tag, roots[r]); }
      });
      /* the client's floats of japan's component files are float32 like a vehicle's own file, every other nation's
         double (measured: gravity 9.81 * 0.64 of all 157 japan shells in the stores is 6.278400268554689, of 2900
         other nations' 6.278400000000001; the packed files do not differ - the mechanism is not found) */
      var f32Nation = name === 'japan';
      for (var i = 0; i < kinds.length; i++) {
        if (!(await this.pk.find(base + 'components/' + kinds[i] + '.xml'))) continue;
        var tree = await this.xml(base + 'components/' + kinds[i] + '.xml', f32Nation), comp = n.comps[kinds[i]];
        kids(child(tree, 'ids')).forEach(function (c) { if (!comp.ids.has(c.tag)) comp.ids.set(c.tag, parseInt(text(c), 10)); });
        kids(child(tree, 'shared')).forEach(function (c) { if (!child(comp.shared, c.tag)) comp.shared.kids.push(c); });
      }
      if (await this.pk.find(base + 'components/shells.xml'))
        kids(await this.xml(base + 'components/shells.xml', f32Nation)).forEach(function (c) { if (child(c, 'id') && !n.shells.has(c.tag)) n.shells.set(c.tag, c); });
    }
    this.nations.set(index, n);
    return n;
  };
  Game.prototype.typeOf = async function (compact) {
    var c = parseCompact(compact), n = await this.nation(c.nation), listing = n.byId.get(c.typeId);
    if (!listing) throw new Error('type id ' + c.typeId + ' not in ' + n.name + '/list.xml');
    return n.name + ':' + listing.tag;
  };
  /* A type: its listing, its own XML (vehicle_xml.vehicle_doc's inputs) and its turret slots */
  /* siege: the type's second-mode file <name>_siege_mode.xml (VehicleDescriptor.siegeVehicleDescr's type) */
  Game.prototype.type = async function (name, siege) {
    var key = name + (siege ? '#siege' : '');
    if (this.types.has(key)) return this.types.get(key);
    var nation = name.split(':')[0], vname = name.split(':')[1], index = NATIONS.indexOf(nation), n = await this.nation(index);
    var listing = null;
    n.byId.forEach(function (c) { if (c.tag === vname) listing = c; });
    var tree = await this.xml((n.roots.get(vname) || '') + ITEM_DEFS + nation + '/' + vname + (siege ? '_siege_mode' : '') + '.xml', true), slots = 0;
    while (child(tree, 'turrets' + slots)) slots++;
    var t = { name: name, nation: n, listing: listing, tree: tree, slots: Math.max(slots, 1),
      tags: (text(listing, 'tags') || '').split(/\s+/).filter(Boolean) };
    this.types.set(key, t);
    return t;
  };
  /* A component node of the vehicle XML: [id, own node, shared node or null] (vehicle_xml.Components.resolve) */
  function resolve(comp, node) {
    var id = comp.ids.has(node.tag) ? comp.ids.get(node.tag) : null;
    return [id, node, text(node) === 'shared' ? child(comp.shared, node.tag) : null];
  }
  function pick(local, shared, tag) { var n = child(local, tag); return n || (shared ? child(shared, tag) : null); }
  function collisionModel(hitTester) {
    var m = hitTester ? text(hitTester, 'collisionModelClient') : null;
    if (!m) throw new Error('no hitTester/collisionModelClient');
    return m;
  }
  function pitchCurve(node) {   // vehicle_xml.pitch_curve: degrees
    var v = node ? (text(node) || '').split(/\s+/).filter(Boolean).map(parseFloat) : [];
    if (v.length === 1) return [[0, v[0]], [1, v[0]]];
    var out = []; for (var i = 0; i + 1 < v.length; i += 2) out.push([v[i], v[i + 1]]);
    return out;
  }

  /* One built vehicle of the game's files: the components the compact descriptor names, resolved in its type's XML. */
  Game.prototype.config = async function (compact, siege) {
    var type = await this.type(await this.typeOf(compact), siege), c = parseCompact(compact, type.slots), comps = type.nation.comps;
    var tree = type.tree, cfg = { compact: compact, type: type, ids: c };
    function find(section, comp, id, what) {
      var hit = null;
      kids(child(tree, section)).forEach(function (node) { var r = resolve(comp, node); if (r[0] === id && !hit) hit = r; });
      if (!hit) throw new Error(what + ' id ' + id + ' not in the type ' + type.name);
      return hit;
    }
    cfg.chassis = find('chassis', comps.chassis, c.chassis, 'chassis');
    cfg.turret = find('turrets0', comps.turrets, c.turrets[0][0], 'turret');
    var tBody = cfg.turret[2] || cfg.turret[1], guns = child(cfg.turret[1], 'guns') || (cfg.turret[2] && child(cfg.turret[2], 'guns'));
    cfg.gun = null;
    // a gun is always the nation's shared gun with the turret's local sections over it (_readGun + _readGunLocals): a
    // second-mode file names it without the word 'shared' (the Contriver's salvo mode)
    kids(guns).forEach(function (g) { var r = resolve(comps.guns, g); if (r[0] === c.turrets[0][1] && !cfg.gun) cfg.gun = [r[0], r[1], r[2] || child(comps.guns.shared, g.tag)]; });
    if (!cfg.gun) throw new Error('gun id ' + c.turrets[0][1] + ' not in the turret ' + cfg.turret[1].tag);
    cfg.engine = null;
    kids(child(tree, 'engines')).forEach(function (node) { var r = resolve(comps.engines, node); if (r[0] === c.engine && !cfg.engine) cfg.engine = r; });
    cfg.hull = bestHull(tree, comps, c);
    cfg.turretBody = tBody;
    return cfg;
  };
  /* The hull node the descriptor takes (vehicle_xml.read_variants + best_hull: selectBestHull) */
  function bestHull(tree, comps, c) {
    var hull = child(tree, 'hull'), variants = child(hull, 'variants');
    if (!variants) return { node: hull, hitTester: child(hull, 'hitTester'), turretPositions: child(hull, 'turretPositions') };
    var chassisIds = new Map(), slots = [];
    kids(child(tree, 'chassis')).forEach(function (n) { chassisIds.set(n.tag, comps.chassis.ids.has(n.tag) ? comps.chassis.ids.get(n.tag) : null); });
    for (var s = 0; child(tree, 'turrets' + s); s++) {
      var m = new Map(); kids(child(tree, 'turrets' + s)).forEach(function (n) { m.set(n.tag, comps.turrets.ids.has(n.tag) ? comps.turrets.ids.get(n.tag) : null); }); slots.push(m);
    }
    var base = { name: null, node: hull, hitTester: child(hull, 'hitTester'), turretPositions: child(hull, 'turretPositions') }, list = [];
    var nTurrets = kids(child(hull, 'turretPositions')).length || 1;
    kids(variants).forEach(function (v) {
      var from = base, bn = text(v, 'base');
      if (bn) from = list.filter(function (p) { return p.name === bn; })[0] || base;
      var out = { name: v.tag, node: v, hitTester: child(v, 'hitTester') || from.hitTester, turretPositions: child(v, 'turretPositions') || from.turretPositions,
        chassis: null, turrets: [] };
      for (var i = 0; i < nTurrets; i++) out.turrets.push(null);
      kids(v).forEach(function (x) {
        if (x.tag === 'chassis') out.chassis = chassisIds.has(text(x)) ? chassisIds.get(text(x)) : null;
        else if (/^turret\d+$/.test(x.tag)) { var i = parseInt(x.tag.slice(6), 10); if (i < out.turrets.length) out.turrets[i] = i < slots.length && slots[i].has(text(x)) ? slots[i].get(text(x)) : null; }
      });
      list.push(out);
    });
    var best = base, bestWeight = 0, ids = [c.turrets[0][0]];
    list.forEach(function (v) {
      var weight = 0;
      if (v.chassis !== null) { if (v.chassis !== c.chassis) return; weight = 100; }
      for (var i = 0; i < Math.min(ids.length, v.turrets.length); i++) {
        if (v.turrets[i] === null) continue;
        if (ids[i] === v.turrets[i]) weight += 1; else { weight = -1; break; }
      }
      if (bestWeight < weight) { best = v; bestWeight = weight; }
    });
    return best;
  }

  // ---- the static parts (exporter.static_parts / scene_statics, vehicle_xml.read_chassis) -----------------------------
  var PARTS = ['chassis', 'hull', 'turret', 'gun'];
  /* [{id, name, node (the component whose hitTester it is), resource}] of the static collision parts: 0-3, then the extra
     track pairs (trackPair1...) of a tracked chassis with trackPairParams */
  function staticParts(cfg) {
    var chassis = cfg.chassis[2] || cfg.chassis[1], wheeled = cfg.type.tags.indexOf('wheeledVehicle') >= 0, out = [], pairs = [];
    var chassisTester = child(chassis, 'hitTester');
    if (!wheeled && child(chassis, 'trackPairParams')) {
      var byIdx = new Map(), count = kids(chassis).filter(function (k) { return k.tag === 'trackPairParams'; }).length;
      kids(chassis).forEach(function (t) { if (t.tag === 'hitTester' && child(t, 'trackPairIdx')) byIdx.set(parseInt(text(t, 'trackPairIdx'), 10), t); });
      for (var i = 0; i < count; i++) if (!byIdx.has(i)) throw new Error('hit testers for ' + count + ' track pairs');
      chassisTester = byIdx.get(0);
      for (i = 1; i < count; i++) pairs.push(byIdx.get(i));
    }
    var gunTester = pick(cfg.gun[1], cfg.gun[2], 'hitTester');
    var hull = child(cfg.type.tree, 'hull'), hullArmour = child(cfg.hull.node, 'armor') ? cfg.hull.node : hull;
    [[chassis, chassisTester], [hullArmour, cfg.hull.hitTester], [cfg.turretBody, child(cfg.turretBody, 'hitTester')], [cfg.gun[1], gunTester, cfg.gun[2]]]
      .forEach(function (x, idx) { out.push({ id: idx, name: PARTS[idx], node: x[0], tester: x[1], shared: x[2] || null, resource: collisionModel(x[1]) }); });
    pairs.forEach(function (t, n) { out.push({ id: 4 + n, name: 'trackPair' + (n + 1), node: chassis, tester: t, shared: null, resource: collisionModel(t) }); });
    return out;
  }
  var FLAGS = ['useHitAngle', 'mayRicochet', 'collideOnceOnly', 'checkCaliberForRicochet', 'checkCaliberForHitAngleNorm', 'useArmorHomogenization'];
  var NUMBERS = ['armor', 'vehicleDamageFactor', 'chanceToHitByProjectile'];
  /* The armour table of one static part (armor.live_materials of the live component; armor.ArmorCatalog.materials' rules
     read on the component the descriptor mounts, not looked up by its model: two chassis of the IS-3-II share one model):
     the common materials of common/vehicle.xml, the component's own armour over them (a track pair's from its
     trackPairParams), homogenised where the material says so. */
  Game.prototype.armour = async function (component, tester, shared) {
    var pair = text(tester, 'trackPairIdx') || '', armor = pair ? null : child(component, 'armor') || (shared && child(shared, 'armor'));
    if (!armor) {
      pair = pair || '0';
      var tracks = kids(component).filter(function (p) { return p.tag === 'trackPairParams' && (text(p, 'trackPairIdx') || '') === pair; }).map(function (p) { return child(p, 'armor'); });
      if (tracks.length === 1) armor = tracks[0];
      if (!armor) armor = child(component, 'armor');
    }
    if (!armor) throw new Error('Armor table unavailable for this component');
    var result = commonMaterials(await this.xml(ITEM_DEFS + 'common/vehicle.xml'));
    // the live descriptor's values: float32 of the vehicle's own XML (num), as the stores hold them (25.399999618530273)
    var h = child(component, 'armorHomogenization') || (shared && child(shared, 'armorHomogenization')), homog = h ? num(h) : 1;
    kids(armor).forEach(function (node) {
      if (!(node.tag in result)) throw new Error('Unknown armor material ' + node.tag);
      var value = result[node.tag];
      value.armor = num(node);
      kids(node).forEach(function (prop) {
        if (FLAGS.indexOf(prop.tag) >= 0) value[prop.tag] = (text(prop) || '').toLowerCase() === 'true';
        else if (NUMBERS.indexOf(prop.tag) >= 0) value[prop.tag] = num(prop);
      });
      if (value.useArmorHomogenization) value.armor *= homog;
    });
    return result;
  };
  function commonMaterials(common) {
    var result = {};
    kids(child(common, 'materials')).forEach(function (node) {
      var v = {};
      FLAGS.forEach(function (k) { v[k] = (text(node, k) || '').toLowerCase() === 'true'; });
      v.armor = text(node, 'extra') ? 0.0 : null;
      v.vehicleDamageFactor = parseFloat(text(node, 'vehicleDamageFactor') || 0);
      v.chanceToHitByProjectile = parseFloat(text(node, 'chanceToHitByProjectile') || 1);
      result[node.tag] = v;
    });
    return result;
  }
  function havokPath(resource) { return String(resource).replace(/\.[^.]*$/, '') + '.havok'; }
  /* The .havok of a part: {entry, bytes, path} once read */
  Game.prototype.havokOf = async function (resource) {
    var p = havokPath(resource);
    if (this.havok.has(p)) return this.havok.get(p);
    var entry = await this.pk.find(p), h = null;
    if (entry) h = { path: p, entry: entry, bytes: await this.pk.read(entry) };
    this.havok.set(p, h);
    return h;
  };
  /* geometry.client_box: HKBodyFlagsData's minBounds_ / maxBounds_; Exporter.part_box: null unless every extent > 1e-6 */
  function clientBox(bytes) {
    var root = new (MB().TagFile)(bytes).item(1)[0], handles = root.get('namedVariants')[0].get('variant').get('resourceHandles');
    for (var i = 0; i < handles.length; i++) {
      if (handles[i].get('name') !== 'HKBodyFlagsData') continue;
      var flags = handles[i].get('variant'), lo = flags.get('minBounds_'), hi = flags.get('maxBounds_');
      var box = [lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]];
      return box.every(function (x, j) { return j >= 3 || box[j + 3] - x > 1e-6; }) ? box : null;
    }
    return null;
  }
  /* vehicle_xml.wheels_of + exporter.wheel_shapes: the collision wheels of a chassis */
  function wheelsOf(chassis) {
    var out = [], flag = function (n, k) { return (text(n, k) || '').toLowerCase() === 'true'; };
    kids(child(chassis, 'wheels')).forEach(function (node) {
      if (node.tag !== 'wheel') return;
      try {
        if (!flag(node, 'nonTrack') || !flag(node, 'proceduralCollisionBody')) return;
        var name = text(node, 'name'), index = parseInt(text(node, 'index'), 10);
        var radius = py2float(child(node, 'radius') ? text(node, 'radius') : text(node, 'geometry/radius')), width = py2float(text(node, 'geometry/width'));
        var position = (text(node, 'wheelPos') || '').split(/\s+/).filter(Boolean).map(py2float);
        if (!name || !isFinite(index) || position.length !== 3 || !(radius > 0 && width > 0)) return;
        out.push({ index: index, name: name, radius: radius, width: width, position: position });
      } catch (e) { /* left out, never guessed */ }
    });
    return out.sort(function (a, b) { return a.index - b.index; });
  }

  /* The absolute pitch limits of the mounted gun (_validatePitchLimits 'absolute': min of minPitch, max of maxPitch, its
     locals merged per key), radians */
  function gunCurves(cfg) {
    var out = {};
    ['minPitch', 'maxPitch'].forEach(function (key) {
      var n = child(child(cfg.gun[1], 'pitchLimits'), key);
      if (!n && cfg.gun[2]) n = child(child(cfg.gun[2], 'pitchLimits'), key);
      out[key] = pitchCurve(n);
    });
    if (!out.minPitch.length || !out.maxPitch.length) throw new Error('no pitchLimits');
    return out;
  }
  function absolutePitch(cfg) {
    var c = gunCurves(cfg);
    return [Math.min.apply(null, c.minPitch.map(function (p) { return p[1]; })) * RAD, Math.max.apply(null, c.maxPitch.map(function (p) { return p[1]; })) * RAD];
  }
  var WHEEL_SIDES = 16, CLIENT_ARMOR = 'client vehicle descriptor';
  /* exporter.scene_statics + SceneSource.statics (the parts' boxes from their .havok) + scene_extras (wheels; armoured
     prefabs are not read from files: a vehicle with a prefab slot gets 'extrasError') */
  Game.prototype.statics = async function (compact, siege) {
    var cfg = await this.config(compact, siege), type = cfg.type, parts = [], self = this;
    var chassis = cfg.chassis[2] || cfg.chassis[1];
    var pitches = kids(child(child(type.tree, 'hull'), 'turretPitches'));   // a hull variant keeps the default hull's
    var list = staticParts(cfg);
    for (var i = 0; i < list.length; i++) {
      var p = list[i], part = { id: p.id, name: p.name };
      try { part.armor = await self.armour(p.node, p.tester, p.shared); } catch (e) { /* as live_materials: left out */ }
      part.resource = p.resource;
      var h = await self.havokOf(p.resource), box = h ? clientBox(h.bytes) : null;
      if (box) part.bounds = [box.slice(0, 3), box.slice(3)];
      parts.push(part);
    }
    var out = { type: type.name, hullPosition: vec3(child(chassis, 'hullPosition')), turretPosition: vec3(kids(cfg.hull.turretPositions)[0]),
      turretPitch: pitches.length ? parseFloat(text(pitches[0])) * RAD : 0.0, gunPosition: vec3(child(cfg.turretBody, 'gunPosition')),
      pitchLimits: absolutePitch(cfg), parts: parts };
    // the mounted components' slot prefabs: one whose prefab carries its own armour and collider (BW::ArmorComponent,
    // BW::DynamicCollisionLinker - the CAV mod. 71's crest, the AS-XX 40 t's containers) is an armoured part
    // (exporter.prefab_statics) that is not read from files here; any other prefab adds no part
    var slots = false, prefabs = [];
    [chassis, cfg.hull.node, cfg.turretBody, cfg.gun[1], cfg.gun[2]].forEach(function (n) { kids(n && child(n, 'slotPrefabs')).forEach(function (x) { prefabs.push(text(x)); }); });
    for (var q = 0; q < prefabs.length && !slots; q++) {
      var e = await this.pk.find(prefabs[q]);
      if (!e) continue;
      var body = td.decode(await this.pk.read(e));
      slots = body.indexOf('BW::ArmorComponent') >= 0 && body.indexOf('DynamicCollisionLinker') >= 0;
    }
    var wheels = [];
    wheelsOf(chassis).forEach(function (w) {
      var node = kids(child(chassis, 'wheels')).filter(function (n) { return n.tag === 'wheel' && text(n, 'name') === w.name; })[0], armor = child(node, 'armor');
      if (!armor || !kids(armor).length) return;
      wheels.push({ w: w, armor: armor });
    });
    if (slots) out.extrasError = 'armoured prefabs are not read from the game files';
    else {
      var common = commonMaterials(await this.xml(ITEM_DEFS + 'common/vehicle.xml'));
      out.wheels = wheels.map(function (x) {
        var table = copy(common), kind = kids(x.armor)[0].tag;
        kids(x.armor).forEach(function (node) {
          if (!(node.tag in table)) return;
          table[node.tag].armor = parseFloat(text(node));
          kids(node).forEach(function (prop) {
            if (FLAGS.indexOf(prop.tag) >= 0) table[node.tag][prop.tag] = (text(prop) || '').toLowerCase() === 'true';
            else if (NUMBERS.indexOf(prop.tag) >= 0) table[node.tag][prop.tag] = parseFloat(text(prop));
          });
        });
        return { id: -(x.w.index + 1), name: x.w.name, material: kind, armor: table, armorSource: CLIENT_ARMOR,
          wheel: { radius: x.w.radius, width: x.w.width, sides: WHEEL_SIDES }, transform: translation(x.w.position), poseFrom: 'rest' };
      });
      out.prefabs = [];
    }
    return out;
  };

  // ---- a part's model file (geometry.extract, exporter.model_document / model_content_key) ---------------------------
  var MODEL_FILE_FORMAT = 1;
  // a uint64 array of a TAG0 struct, raw: TagFile.item reads it as lo + hi * 2^32, which a double cannot hold whole
  function rawPairs(hs, field) {
    var tag = hs._tag, fm = hs._type.fields()[field], idx = tag.dv.getUint32(hs._off + fm[0], true), out = [];
    if (!idx) return out;
    var q = tag.itemsAt + 12 * idx, offset = tag.dv.getUint32(q + 4, true), count = tag.dv.getUint32(q + 8, true), at = tag.ds + offset;
    for (var i = 0; i < count; i++) out.push([tag.dv.getUint32(at + 8 * i, true), tag.dv.getUint32(at + 8 * i + 4, true)]);
    return out;
  }
  function round6(x) { return Number(x.toFixed(6)); }   // Python round(x, 6): the exact value, half away from zero
  function compressedMesh(shape) {
    var tree = shape.get('data').get('meshTree'), dom = tree.get('domain'), lo = dom.get('min'), hi = dom.get('max');
    var sscale = [21, 21, 22].map(function (bits, i) { return (hi[i] - lo[i]) / (Math.pow(2, bits) - 1); });
    var shared = rawPairs(tree, 'sharedVertices').map(function (w) {   // 21, 21, 22 bits from the low end
      var x = w[0] & 0x1fffff, y = (w[0] >>> 21) | ((w[1] & 0x3ff) << 11), z = w[1] >>> 10;
      return [lo[0] + x * sscale[0], lo[1] + y * sscale[1], lo[2] + z * sscale[2]];
    });
    var packed = tree.get('packedVertices'), prims = tree.get('primitives'), sharedIndex = tree.get('sharedVerticesIndex');
    var vertices = [], indices = [];
    tree.get('sections').forEach(function (section) {
      var start = section.get('firstPackedVertexIndex'), count = section.get('numPackedVertices'), codec = section.get('codecParms');
      var local = [];
      for (var i = start; i < start + count; i++) {
        var v = packed[i] >>> 0;
        local.push([codec[0] + (v & 0x7ff) * codec[3], codec[1] + ((v >>> 11) & 0x7ff) * codec[4], codec[2] + (v >>> 22) * codec[5]]);
      }
      var first = section.get('firstPrimitiveIndex'), list = [];
      for (i = first; i < first + section.get('numPrimitives') && i < prims.length; i++) {
        var ix = prims[i].get('indices'), a = ix[0], b = ix[1], c = ix[2], d = ix[3];
        if ((a !== b && b !== c && a !== c) || (a !== c && c !== d && a !== d)) list.push([a, b, c, d]);
      }
      var largest = -1;
      list.forEach(function (p) { largest = Math.max(largest, p[0], p[1], p[2], p[3]); });
      for (i = count; i <= largest; i++) local.push(shared[sharedIndex[section.get('firstSharedVertexIndex') + i - count]]);
      var offset = vertices.length;
      local.forEach(function (v) {
        for (var k = 0; k < 3; k++) if (!isFinite(v[k]) || !(lo[k] - 0.02 <= v[k] && v[k] <= hi[k] + 0.02)) throw new Error('Decoded vertex outside collision bounds');
        vertices.push(v);
      });
      list.forEach(function (p) {
        var a = p[0], b = p[1], c = p[2], d = p[3];
        if (a !== b && b !== c && a !== c) indices.push(offset + a, offset + b, offset + c);
        if (d !== c && a !== c && c !== d && a !== d) indices.push(offset + a, offset + c, offset + d);
      });
    });
    return [vertices, indices];
  }
  function place(v, p, q) {   // geometry.transform
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty + p[0], v[1] + w * ty + z * tx - x * tz + p[1], v[2] + w * tz + x * ty - y * tx + p[2]];
  }
  function extract(bytes) {
    var root = new (MB().TagFile)(bytes).item(1)[0], handles = root.get('namedVariants')[0].get('variant').get('resourceHandles');
    var system = handles.filter(function (h) { return h.get('name') === 'Collision Physics Data'; })[0];
    if (!system) throw new Error('Shot collision system not found');
    var groups = [];
    system.get('variant').get('bodyCinfos').forEach(function (body) {
      var shape = body.get('shape');
      if (shape.get('__type') !== 'hknpCompressedMeshShape') throw new Error('Unsupported collision shape: ' + shape.get('__type'));
      var mesh = compressedMesh(shape), p = body.get('position'), q = body.get('orientation'), name = body.get('name');
      groups.push({ material: name.indexOf('s_') === 0 ? name.slice(2) : name,
        vertices: mesh[0].map(function (v) { return place(v, p, q).map(round6); }), indices: mesh[1] });
    });
    if (!groups.length) throw new Error('Empty shot collision model');
    return { kind: 'client-shot-collision', groups: groups };
  }
  /* [key, document] of a part's model from the game's files: the content key (model_content_key of the .havok's path,
     CRC-32 and size in the packages) and model_document of its bytes */
  /* exporter.model_content_key: sha256 of the havok's path, crc and size in the package - the mod's file name too */
  Game.prototype.modelKey = async function (h) {
    return sha256hex(new TextEncoder().encode('model-file ' + MODEL_FILE_FORMAT + '\n' + h.path + '\n' + hex8(h.entry[5]) + '\n' + h.entry[4]));
  };
  Game.prototype.model = async function (resource) {
    var h = await this.havokOf(resource);
    if (!h) throw new Error('Collision model not found in client');
    if (!h.doc) {
      h.key = await this.modelKey(h);
      var doc = extract(h.bytes);
      doc.resource = h.path; doc.sha256 = await sha256hex(h.bytes);
      h.doc = doc;
    }
    return [h.key, h.doc];
  };

  // ---- the gun (vehicles._readGun / _readGunLocals: a local section replaces the shared one whole) ---------------------
  function gunField(cfg, tag) { return pick(cfg.gun[1], cfg.gun[2], tag); }
  /* The gun's tags (_readGun, then _readGunLocals over them): its XML tags, 'clip' with a clip of more than one,
     'autoreload', 'autoShoot' (+ 'unlimitedClip' when the clip holds all of maxAmmo), 'twinGun', 'dualGun', 'dualAccuracy'
     and 'controllableReload' with their section */
  function gunTags(cfg) {
    var tags = new Set((text(cfg.gun[2] || cfg.gun[1], 'tags') || '').split(/\s+/).filter(Boolean));
    var clip = gunClip(gunField(cfg, 'clip')), set = function (tag, on) { if (on) tags.add(tag); else tags.delete(tag); };
    set('clip', clip[0] !== 1);
    set('autoreload', !!gunField(cfg, 'autoreload'));
    if (gunField(cfg, 'autoShoot')) { tags.add('autoShoot'); set('unlimitedClip', clip[0] === parseInt(text(gunField(cfg, 'maxAmmo')), 10)); }
    else { tags.delete('autoShoot'); tags.delete('unlimitedClip'); }
    ['twinGun', 'dualGun', 'dualAccuracy', 'controllableReload'].forEach(function (t) { set(t, !!gunField(cfg, t)); });
    return Array.from(tags).sort();
  }
  function autoShoot(cfg) {   // _readAutoShootGun
    var a = gunField(cfg, 'autoShoot'), f = function (k) { var n = child(a, k); return n ? num(n) : 0.0; };
    return { shotDispersionPerShot: f('shotDispersionPerShot'), maxShotDispersion: f('maxShotDispersion'), aimingDelay: f('aimingDelay'),
      groupSize: child(a, 'groupSize') ? parseInt(text(a, 'groupSize'), 10) : 0 };
  }
  function dualAccuracy(cfg) {   // _readGunDualAccuracyParams
    var a = gunField(cfg, 'dualAccuracy');
    return { afterShotDispersionAngle: Math.atan(num(child(a, 'afterShotDispersionRadius')) / 100.0), coolingDelay: num(child(a, 'coolingDelay')) };
  }
  function gunFactors(cfg) {   // _readGunShotDispersionFactors
    var s = gunField(cfg, 'shotDispersionFactors'), f = {};
    f.turretRotation = num(child(s, 'turretRotation')) / (Math.PI / 180);
    f.afterShot = num(child(s, 'afterShot'));
    f.whileGunDamaged = num(child(s, 'whileGunDamaged'));
    f.afterShotInBurst = child(s, 'afterShotInBurst') ? num(child(s, 'afterShotInBurst')) : f.afterShot;
    return f;
  }
  function gunClip(node) {   // _readGunClip: (count, 60 / rate), (1, 0.0) without one
    if (!node) return [1, 0.0];
    var count = parseInt(text(node, 'count'), 10);
    return [count, count !== 1 ? 60.0 / num(child(node, 'rate')) : 0.0];
  }
  function gunBurst(cfg) {
    var b = gunField(cfg, 'burst');
    if (!b) return [1, 0.0, false];
    var c = gunClip(b);
    return [c[0], c[1], (text(b, 'syncReloading') || '').toLowerCase() === 'true'];
  }
  function hasSiegeMode(cfg) { return cfg.type.tags.indexOf('siegeMode') >= 0; }   // VehicleType.__init__: 'siegeMode' in tags
  /* exporter.aim_estimate_inputs of a bare compact descriptor (no equipment, no crew): what replay_aim_other needs */
  Game.prototype.aimInputs = async function (compact) {
    var cfg = await this.config(compact), chassis = cfg.chassis[2] || cfg.chassis[1], f = gunFactors(cfg), sdf = child(chassis, 'shotDispersionFactors');
    var out = {
      dispersion: Math.atan(num(gunField(cfg, 'shotDispersionRadius')) / 100.0),
      aimingTime: num(gunField(cfg, 'aimingTime')),
      movementFactor: num(child(sdf, 'vehicleMovement')) / KMH_TO_MS,
      rotationFactor: num(child(sdf, 'vehicleRotation')) * (180 / Math.PI),
      turretRotationFactor: f.turretRotation,
      afterShotFactor: f.afterShot,
      turretRotationSpeed: num(child(cfg.turretBody, 'rotationSpeed')) * RAD,
      gunPitchSpeed: num(gunField(cfg, 'rotationSpeed')) * RAD,
      gunTags: gunTags(cfg)
    };
    var burst = gunBurst(cfg);
    if (burst[0] > 1) out.burst = [burst[0], burst[1], burst[2]];
    if (out.gunTags.indexOf('autoShoot') >= 0) out.autoShoot = autoShoot(cfg);
    if (out.gunTags.indexOf('dualAccuracy') >= 0) out.dualAccuracy = dualAccuracy(cfg);
    out.pitchLimits = absolutePitch(cfg);
    out.hasSiegeMode = hasSiegeMode(cfg);
    return out;
  };

  // ---- names (the client's gettext catalogues res/text/lc_messages/<domain>.mo) --------------------------------------
  Game.prototype.catalogue = async function (domain) {
    if (this.mo.has(domain)) return this.mo.get(domain);
    var out = new Map(), p = 'res/text/lc_messages/' + domain + '.mo';
    try {
      var size = await this.reader.size(p), b = await this.reader.read(p, 0, size), le = u32(b, 0) === 0x950412de;
      var r = le ? function (at) { return u32(b, at); } : function (at) { return ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3]; };
      var n = r(8), orig = r(12), trans = r(16);
      for (var i = 0; i < n; i++) {
        var k = td.decode(b.subarray(r(orig + 8 * i + 4), r(orig + 8 * i + 4) + r(orig + 8 * i)));
        out.set(k, td.decode(b.subarray(r(trans + 8 * i + 4), r(trans + 8 * i + 4) + r(trans + 8 * i))));
      }
    } catch (e) { /* no catalogue: the key stays */ }
    this.mo.set(domain, out);
    return out;
  };
  /* an item's shortUserString: its own 'shortUserString', else the '_short' entry of its userString, else that */
  Game.prototype.shortName = async function (node) {
    if (child(node, 'shortUserString')) return (await this.names(text(node, 'shortUserString')))[0];
    return child(node, 'userString') ? (await this.names(text(node, 'userString')))[1] : null;
  };
  /* i18n of a '#domain:key' text: [userString, shortUserString] (the '_short' entry where the catalogue has one) */
  Game.prototype.names = async function (key) {
    var m = /^#([^:]+):(.*)$/.exec(String(key || ''));
    if (!m) return [key, key];
    var c = await this.catalogue(m[1]), full = c.has(m[2]) ? c.get(m[2]) : m[2];
    return [full, c.has(m[2] + '_short') ? c.get(m[2] + '_short') : full];
  };

  // ---- shells (vehicles._readShell / _readShot, armor.shot_parameters) -----------------------------------------------
  var SHELL_KINDS = ['ARMOR_PIERCING', 'ARMOR_PIERCING_CR', 'HOLLOW_CHARGE', 'HIGH_EXPLOSIVE'];
  // constants.SHELL_TYPES_INDICES of the client (HE 1, AP 2, APCR 4 in every stored shell; HC 0, APHE 3 their order)
  var SHELL_TYPES_INDICES = { HOLLOW_CHARGE: 0, HIGH_EXPLOSIVE: 1, ARMOR_PIERCING: 2, ARMOR_PIERCING_HE: 3, ARMOR_PIERCING_CR: 4 };
  function pairOf(node) {   // shared_readers.readFloatPair: one value counts for both
    var v = (text(node) || '').split(/\s+/).filter(Boolean).map(function (x) { var f = parseFloat(x); return node.v ? f32(f) : f; });
    return v.length === 1 ? [v[0], v[0]] : [v[0], v[1]];
  }
  Game.prototype.effectsIndex = async function (name) {
    if (!this.shotEffects) {
      /* the main file's effects, then each extension's after them in package order (grinch_large = 75 right after the
         main 75: measured on the grinch stores; last_stand after grinch is inferred) */
      var m = new Map(), roots = await this.roots();
      for (var r = 0; r < roots.length; r++) {
        var p = roots[r] + ITEM_DEFS + 'common/shot_effects.xml';
        if (!(await this.pk.find(p))) continue;
        kids(await this.xml(p)).forEach(function (c) { if (!/^xmlns/.test(c.tag) && !m.has(c.tag)) m.set(c.tag, m.size); });
      }
      this.shotEffects = m;
    }
    if (!this.shotEffects.has(name)) throw new Error('unknown shot effects ' + name);
    return this.shotEffects.get(name);
  };
  /* armor.shot_parameters of one shot of a gun: its shell (shells.xml) and the shot's own speed, gravity, distance and
     penetration (projectileSpeedFactor of common/vehicle.xml) */
  /* a node with the local section's children over it (_readShotLocal / _readShellLocal: only what the local names) */
  function over(base, local, deep) {
    if (!local) return base;
    var out = { tag: base.tag, text: base.text, v: base.v, kids: base.kids.slice() };
    local.kids.forEach(function (k) {
      var i = -1; out.kids.forEach(function (x, j) { if (x.tag === k.tag && i < 0) i = j; });
      var merged = deep.indexOf(k.tag) >= 0 && i >= 0 ? over(out.kids[i], k, []) : k;
      if (i >= 0) out.kids[i] = merged; else out.kids.push(merged);
    });
    return out;
  }
  Game.prototype.shell = async function (nation, shotNode, source, local, raw) {
    var shell = nation.shells.get(shotNode.tag);
    if (!shell) throw new Error('unknown shell type name ' + shotNode.tag);
    // a gun's local shot (a second-mode file): its shell fields and its speed, gravity, distance, penetration
    if (local) { shell = over(shell, local, ['damage', 'blastWave', 'shellFragments', 'armorSpalls']); shotNode = over(shotNode, local, []); }
    var kind = text(shell, 'kind'), misc = child(await this.xml(ITEM_DEFS + 'common/vehicle.xml'), 'miscParams');
    var speedFactor = num(child(misc, 'projectileSpeedFactor')), he = kind === 'HIGH_EXPLOSIVE';
    var mechanics = he ? text(shell, 'mechanics') || 'LEGACY' : 'LEGACY', modern = he && mechanics === 'MODERN';
    var armor = pairOf(path(shell, 'damage/armor')), devices = pairOf(path(shell, 'damage/devices'));
    var spalls = modern ? impact(child(shell, 'armorSpalls')) : null, impacts = modern ? ['blastWave', 'shellFragments', 'armorSpalls'].map(function (k) { return impact(child(shell, k)); }) : [];
    var maxDamage = null;
    if (modern) {
      maxDamage = -Infinity;
      impacts.forEach(function (x) { maxDamage = Math.max(maxDamage, Math.max.apply(null, x.armorDamage), Math.max.apply(null, x.deviceDamage)); });
    }
    var caliber = num(child(shell, 'caliber')), explosion = 0;
    if (he) explosion = child(shell, 'explosionRadius') ? num(child(shell, 'explosionRadius')) : modern ? 0.0 : caliber * caliber / 5555.0;
    if (mechanics === 'NON_PIERCING_DAMAGE') throw new Error('non-piercing damage shells are not read from files');
    var out = { alpha: armor[0], alphaFar: armor[1], deviceDamage: devices[0],
      damageRandomization: child(shell, 'damageRandomization') ? num(child(shell, 'damageRandomization')) : 0.25,
      damageRandomizationType: text(shell, 'damageRandomizationType') || 'NORMAL',
      mechanics: mechanics, maxDamage: maxDamage, explosionRadius: explosion,
      spallDamage: spalls && spalls.isActive ? spalls.armorDamage[0] : null, spallRadius: spalls && spalls.isActive ? spalls.radius : null,
      spallAbsorption: null, nonPiercingArmorDamage: 0,
      name: child(shell, 'userString') ? (await this.names(text(shell, 'userString')))[0] : '', kind: kind, typeIndex: SHELL_TYPES_INDICES[kind], caliber: caliber,
      penetration100: pairOf(child(shotNode, 'piercingPower'))[0], penetration500: pairOf(child(shotNode, 'piercingPower'))[1],
      normalization: /^ARMOR_PIERCING/.test(kind) ? num(child(shell, 'normalizationAngle')) * RAD : 0,
      ricochetCos: kind === 'HIGH_EXPLOSIVE' ? -1 : Math.cos(num(child(shell, 'ricochetAngle')) * RAD),
      jetLossPerMeter: kind === 'HOLLOW_CHARGE' ? num(child(shell, 'piercingPowerLossFactorByDistance')) * 10.0 : 0,
      traceRicochet: he ? true : child(shell, 'enableTraceRicochet') ? text(shell, 'enableTraceRicochet').toLowerCase() === 'true' : true,
      randomization: child(shell, 'piercingPowerRandomization') ? num(child(shell, 'piercingPowerRandomization')) : 0.25,
      randomizationType: text(shell, 'piercingPowerRandomizationType') || 'NORMAL',
      shieldPenetration: modern ? (child(shell, 'shieldPenetration') ? text(shell, 'shieldPenetration').toLowerCase() === 'true' : true) : false,
      speed: num(child(shotNode, 'speed')) * speedFactor, gravity: num(child(shotNode, 'gravity')) * Math.pow(speedFactor, 2),
      maxDistance: shotMaxDistance(num(child(shotNode, 'maxDistance')), pairOf(child(shotNode, 'piercingPower')), [armor, devices].concat(impacts.reduce(function (a, x) { return a.concat([x.armorDamage, x.deviceDamage]); }, []))),
      effectsIndex: await this.effectsIndex(text(shell, 'effects')), source: source };
    // armorSpalls/damageAbsorption: a label of DamageAbsorptionLabelToType (battle_modifiers _damageAbsorptionReader:
    // FRAGMENTS 0, BLAST 1, SPALLS 2), the shell type's damageAbsorptionType that armor.shell_parameters records
    if (spalls && spalls.isActive && child(child(shell, 'armorSpalls'), 'damageAbsorption')) {
      var absorption = { FRAGMENTS: 0, BLAST: 1, SPALLS: 2 }[text(child(shell, 'armorSpalls'), 'damageAbsorption').trim()];
      if (absorption === undefined) throw new Error('armorSpalls/damageAbsorption ' + text(child(shell, 'armorSpalls'), 'damageAbsorption') + ' is not known');
      out.spallAbsorption = absorption;
    }
    if (raw) {   // the descriptor's own values the modifications change (fieldModified)
      raw.armor = armor; raw.devices = devices; raw.piercing = pairOf(child(shotNode, 'piercingPower'));
      raw.spalls = spalls ? { armor: spalls.armorDamage, devices: spalls.deviceDamage } : null;
      raw.nominal = num(child(shotNode, 'maxDistance')); raw.impacts = impacts.reduce(function (a, x) { return a.concat([x.armorDamage, x.deviceDamage]); }, []);
    }
    return out;
  };
  /* helpers_common.computeShotMaxDistance with no battle modifiers: the XML maxDistance, cut where a falling damage or
     penetration pair (at 50 and 500 m, constants.*_INTERPOLATION_DIST_*) reaches zero */
  function shotMaxDistance(nominal, piercing, damages) {
    var zero = function (p) { return p[1] < p[0] ? 50.0 + (0.0 - p[0]) * (500.0 - 50.0) / (p[1] - p[0]) : 1000000.0; };
    var d = Math.min(zero(damages[0]), zero(damages[1]));
    for (var i = 2; i < damages.length; i++) d = Math.min(d, zero(damages[i]));
    return Math.min(d, nominal, zero(piercing));
  }
  function impact(node) {   // vehicles._readImpactParams
    var p = { radius: 0.0, armorDamage: [0.0, 0.0], deviceDamage: [0.0, 0.0], isActive: false };
    if (!node) return p;
    p.radius = child(node, 'impactRadius') ? num(child(node, 'impactRadius')) : 0.0;
    p.armorDamage = path(node, 'damage/armor') ? pairOf(path(node, 'damage/armor')) : [0.0, 0.0];
    p.deviceDamage = path(node, 'damage/devices') ? pairOf(path(node, 'damage/devices')) : [0.0, 0.0];
    var active = child(node, 'isActive') ? text(node, 'isActive').toLowerCase() === 'true' : true;
    p.isActive = active && (p.armorDamage.some(Boolean) || p.deviceDamage.some(Boolean));
    return p;
  }
  /* armor.shot_candidates of the mounted gun: every AP, APCR, HEAT and HE shot ('installation' 0; a secondary gun's
     slot 1 is the client's code: refused) */
  Game.prototype.shells = async function (cfg, effectsIndex, raws, installation) {
    var out = await this.gunShells(cfg, effectsIndex, raws, 0), s = secondaryCfg(cfg);   // armor.gun_installations: 0, then 1
    return s ? out.concat(await this.gunShells(s, effectsIndex, raws, 1)) : out;
  };
  Game.prototype.gunShells = async function (cfg, effectsIndex, raws, installation) {
    // the shared gun's shots; the turret's own 'shots' section changes single fields of them (_readShotLocal)
    var shared = cfg.gun[2] ? child(cfg.gun[2], 'shots') : null, local = shared ? child(cfg.gun[1], 'shots') : null;
    var shots = kids(shared || child(cfg.gun[1], 'shots')), out = [], gunNode = cfg.gun[2] || cfg.gun[1];
    // armor.shot_parameters: the gun's shortUserString, its name where it has none
    var gunName = (await this.shortName(gunNode)) || gunNode.tag;
    for (var i = 0; i < shots.length; i++) {
      var sh = cfg.type.nation.shells.get(shots[i].tag);
      if (!sh || SHELL_KINDS.indexOf(text(sh, 'kind')) < 0) continue;
      var raw = raws ? { index: i, installation: installation } : null;   // index: shotN of the gun's shots (descr_modify_attrs)
      var s = await this.shell(cfg.type.nation, shots[i], effectsIndex == null ? 'attacker descriptor gun shots' : 'attacker descriptor matched by effectsIndex', local && child(local, shots[i].tag), raw);
      if (effectsIndex != null && s.effectsIndex !== effectsIndex) continue;
      s.gunInstallation = installation; s.gun = gunName;
      out.push(s);
      if (raws) raws.push(raw);
    }
    return out;
  };

  // ---- identity (exporter.vehicle_identity) ------------------------------------------------------------------------
  var ROLE_LEVELS = [6, 7, 8, 9, 10, 11];   // constants.ROLE_LEVELS of the client (read 17.12.2026)
  // exporter.DEFAULT_MODE_TAGS with the client's constants.BATTLE_MODE_VEHICLE_TAGS (read 17.12.2026): group_mode_tags
  var MODE_TAGS = ['event_battles', 'comp7', 'comp7_light', 'epic_battles', 'battle_royale', 'fun_random', 'fallout', 'bob',
    'clanWarsBattles', 'maps_training', 'regular_battles'];
  Game.prototype.identity = async function (compact) {
    var type = await this.type(await this.typeOf(compact)), tags = type.tags, out = {};
    out.name = (await this.names(text(type.listing, 'userString')))[1];
    out.level = parseInt(text(type.listing, 'level'), 10);
    for (var i = 0; i < tags.length; i++) if (CLASS_TAGS.indexOf(tags[i]) >= 0) { out['class'] = tags[i]; break; }
    // VehicleType.__getRoleFromTags: the one role_* tag of a vehicle of ROLE_LEVELS, else NotDefined (left out)
    var roles = tags.filter(function (t) { return /^role_/.test(t); });
    if (ROLE_LEVELS.indexOf(out.level) >= 0 && roles.length === 1) out.role = roles[0];
    out.nation = type.name.split(':')[0];
    out.groupTags = tags.filter(function (t) { return /^lock/.test(t) || MODE_TAGS.indexOf(t) >= 0; }).sort();
    return out;
  };

  // ---- the aim block (exporter.aim_block of a descriptor built from a compact descriptor) ----------------------------
  function metres(v) { var r = Math.round(v * 10000) / 10000; return r === 0 ? 0.0 : r; }   // exporter.metres: 0.1 mm, never -0.0
  function vadd(a, b) { return [f32(a[0] + b[0]), f32(a[1] + b[1]), f32(a[2] + b[2])]; }   // Math.Vector3 sums in float32
  function shotOffsets(cfg, secondary) {   // exporter.shot_offsets of the main gun, or of a secondary one (cfg.gun its own)
    // the barrels are the turret's (_readTurret 'multiGun', handed to its guns and secondary guns by _readInstallableComponents)
    var joint = vec3(child(cfg.turretBody, 'gunPosition')), multi = child(cfg.turretBody, 'multiGun') || gunField(cfg, 'multiGun'), tags = gunTags(cfg);
    if (kids(multi).length && (secondary || tags.indexOf('dualGun') >= 0 || tags.indexOf('twinGun') >= 0))
      return kids(multi).map(function (b) {
        var p = vadd(vec3(child(b, 'position')), child(b, 'shotOffset') ? vec3(child(b, 'shotOffset')) : [0, 0, 0]);
        return [metres(p[0] - joint[0]), metres(p[1] - joint[1]), metres(p[2] - joint[2])];
      });
    var o = gunField(cfg, 'shotOffset') ? vec3(gunField(cfg, 'shotOffset')) : [0, 0, 0], v = o.map(metres);
    return v.some(Boolean) ? [v] : null;
  }
  function boolOf(node, d) { return node ? text(node).trim().toLowerCase() === 'true' : d; }
  function modeKind(cfg) {   // exporter.mode_kind
    var tags = cfg.type.tags, has = function (t) { return tags.indexOf(t) >= 0; };
    if (has('hydraulicChassis')) return 'hydraulic';
    if (has('autoSiege')) return 'auto';
    if (has('turboshaftEngine')) return 'turboshaft';
    if (has('wheeledVehicle')) return 'wheeled';
    if (gunTags(cfg).indexOf('twinGun') >= 0) return 'twinGun';
    if (has('dualgun')) return 'dualGun';
    return 'gun';
  }
  function modeFields(cfg) {   // exporter.aim_mode_fields
    var out = {}, tree = cfg.type.tree;
    ['staticPitch', 'staticTurretYaw'].forEach(function (k) { var n = gunField(cfg, k); if (n) out[k] = num(n) * RAD; });
    var pitch = path(tree, 'hull_aiming/pitch'), hull = child(tree, 'hull_aiming');
    var yaw = !!hull && !child(hull, 'yawDisabled');   // _readHullAimingParams
    if (pitch || yaw) {
      var a = function (k) { var n = path(pitch, 'wheelsCorrectionAngles/' + k); return n ? num(n) * RAD : 0.0; };
      out.hullAiming = { pitch: { available: !!pitch, enabled: boolOf(child(pitch, 'isEnabled'), false), flexible: boolOf(child(pitch, 'isFlexible'), false),
        speed: child(pitch, 'wheelsCorrectionSpeed') ? num(child(pitch, 'wheelsCorrectionSpeed')) * RAD : 0.0, min: a('pitchMin'), max: a('pitchMax') },
        yawAvailable: yaw };
    }
    if (hasSiegeMode(cfg)) {   // _readSiegeModeParams
      var s = child(tree, 'siege_mode'), mode = { kind: modeKind(cfg) }, f = function (k, d) { return child(s, k) ? num(child(s, k)) : d; };
      if (s) {
        mode.switchOnTime = f('switchOnTime', 2.0); mode.switchOffTime = f('switchOffTime', 2.0);
        mode.switchCancelEnabled = boolOf(child(s, 'switchCancelEnabled'), false); mode.stopEngineOnSwitch = boolOf(child(s, 'stopEngineOnSwitch'), true);
        mode.device = text(s, 'device') || 'engine'; mode.engineDamageCoeff = f('engineDamageCoeff', 2.0);
        if (mode.kind === 'auto' && cfg.type.tags.indexOf('autoSiege') >= 0) {
          mode.autoOn = f('autoSwitchOnRequiredVehicleSpeed', 0.1) * KMH_TO_MS; mode.autoOff = f('autoSwitchOffRequiredVehicleSpeed', 1.0) * KMH_TO_MS;
        }
      }
      out.siegeMode = mode;
    }
    return out;
  }
  function mechanicTuple(cfg, key) {   // the gun's namedtuple of a tagged mechanic, by field name (json_safe)
    var n = gunField(cfg, key), f = function (k, d) { return child(n, k) ? num(child(n, k)) : d; };
    var i = function (k, d) { return child(n, k) ? parseInt(text(n, k), 10) : d; };
    var floats = function (k) { return (text(n, k) || '').split(/\s+/).filter(Boolean).map(function (x) { return n.v ? f32(parseFloat(x)) : parseFloat(x); }); };
    if (key === 'twinGun') return { afterShotDelay: f('afterShotDelay'), gunMarkerOffset: f('gunMarkerOffset', 0.0), shootImpulse: i('shootImpulse', 0), twinGunReloadTime: f('twinGunReloadTime', 0.0) };
    if (key === 'dualGun') return { chargeTime: f('chargeTime'), shootImpulse: i('shootImpulse'), reloadLockTime: f('reloadLockTime'), reloadTimes: floats('reloadTimes'),
      rateTime: f('rateTime'), chargeThreshold: f('chargeThreshold'), afterShotDelay: f('afterShotDelay'), preChargeIndication: f('preChargeIndication'), chargeCancelTime: f('chargeCancelTime', 0.2) };
    // the autoreload's reloadTime list is a double even in a vehicle's own file (measured: the Gryphon's 8.6 in the stores)
    if (key === 'autoreload') return { reloadTime: (text(n, 'reloadTime') || '').split(/\s+/).filter(Boolean).map(parseFloat), boostStartTime: f('boostStartTime', 0.0), boostResidueTime: f('boostResidueTime', 0.0), boostFraction: f('boostFraction', 1.0) };
    if (key === 'dualAccuracy') return dualAccuracy(cfg);
    if (key === 'autoShoot') return autoShoot(cfg);
  }
  // The mechanics sections the descriptor carries (telemetry.mechanics_params): not read from files - their presence is.
  var GUN_MECHANICS = ['shellParamsSwitcher', 'lowChargeShot', 'shellCalibration', 'bustleFeed', 'chargeShot', 'propellantAfterburnerGun',
    'overheatStacks', 'chargeableBurst', 'secondaryGun'];
  /* exporter AIM_GUN_MECHANICS of the descriptor's mechanicsParams (__updateAttributes: the type's and the mounted gun's
     sections by tag, the inactive ones dropped - isActiveMechanics: shellParamsSwitcher with a siege mode,
     shellCalibration and extraShotClip with a clip of more than one, chargeableBurst with a burst, secondaryGun never on
     the main gun), sorted */
  function gunMechanics(cfg, aim) {
    var names = new Set();
    kids(child(cfg.type.tree, 'mechanics')).concat(kids(gunField(cfg, 'mechanics'))).forEach(function (n) { names.add(n.tag); });
    var active = { shellParamsSwitcher: hasSiegeMode(cfg), shellCalibration: aim.gunTags.indexOf('clip') >= 0 && aim.clip[0] > 1,
      chargeableBurst: !!aim.burst && aim.burst[0] > 1, secondaryGun: false };
    var out = Array.from(names).filter(function (n) { return GUN_MECHANICS.indexOf(n) >= 0 && active[n] !== false; });
    // __updateAttributes merges every gun installation's mechanics; SecondaryGunParams.isActiveMechanics: not the main
    // installation and 'secondaryGun' in that gun's tags (read from bytecode)
    var sec = secondaryCfg(cfg);
    if (sec) kids(gunField(sec, 'mechanics')).forEach(function (n) {
      if (n.tag === 'secondaryGun' && gunTags(sec).indexOf('secondaryGun') >= 0 && out.indexOf('secondaryGun') < 0) out.push('secondaryGun');
      else if (n.tag !== 'secondaryGun') throw new Error('mechanics ' + n.tag + ' of a secondary gun is not read from files');
    });
    return out.sort();
  }
  /* exporter.gun_heat of the gun's mechanics (shared_components TemperatureGunParams, OverheatGunParams
     _readMechanicsParams: the states ascending by their maxTemperature, the hottest one's the gun's maxTemperature;
     a state's modifiers as items/attributes_helpers readModifiers keeps them) */
  function gunHeat(cfg) {
    var out = {}, m = gunField(cfg, 'mechanics'), t = child(m, 'temperatureGun'), o = child(m, 'overheatGun');
    // heatingZonesGun: not read here (its zones' object is not known); the recorder's own gun_heat fails on the one gun
    // that has it (the STK-2's records: aim.unavailable ['temperatureGun'], no heat block), and so it is named alike
    if (child(m, 'heatingZonesGun')) return { unavailable: ['temperatureGun'] };
    if (t) {
      var states = kids(child(t, 'thermalStates')).filter(function (x) { return x.tag === 'state'; }).map(function (x) {
        var e = { maxTemperature: num(child(x, 'maxTemperature')) }, mods = [];
        kids(child(x, 'modifiers')).forEach(function (op) {
          var q = { op: op.tag, name: text(op, 'name'), value: num(child(op, 'value')) }, f = text(op, 'filter');
          if (f && f !== 'common') q.filter = f;
          mods.push(q);
        });
        if (mods.length) e.modifiers = mods;
        return e;
      });
      states.sort(function (a, b) { return a.maxTemperature - b.maxTemperature; });
      out.temperatureGun = { heatingPerShot: num(child(t, 'heatingPerShot')), coolingDelay: num(child(t, 'coolingDelay')), coolingPerSec: num(child(t, 'coolingPerSec')),
        maxTemperature: states[states.length - 1].maxTemperature, thermalStateHysteresis: num(child(t, 'thermalStateHysteresis')), thermalStates: states };
    }
    if (o) {
      var on = num(child(o, 'tempOverheatOnThreshold'));
      out.overheatGun = { coolingPerSecFactor: num(child(o, 'coolingPerSecFactor')), tempOverheatOnThreshold: on,
        tempOverheatOffThreshold: num(child(o, 'tempOverheatOffThreshold')), tempOverheatWarnThreshold: child(o, 'tempOverheatWarnThreshold') ? num(child(o, 'tempOverheatWarnThreshold')) : on };
    }
    return out;
  }
  /* The turret's first secondary gun (gun installation 1: _readInstallableComponents of 'secondaryGuns'), as a
     configuration whose gun it is */
  function secondaryCfg(cfg) {
    var list = kids(child(cfg.turretBody, 'secondaryGuns'));
    if (!list.length) return null;
    var comps = cfg.type.nation.comps, r = resolve(comps.guns, list[0]);
    return Object.assign({}, cfg, { gun: [r[0], r[1], r[2] || child(comps.guns.shared, list[0].tag)] });
  }
  /* exporter.secondary_aim: the secondary gun's own circle, reload, tags and gun_statics */
  function secondaryAim(cfg) {
    var s = secondaryCfg(cfg);
    if (!s) return null;
    var f = gunFactors(s), b = { installation: 1, name: (s.gun[2] || s.gun[1]).tag };
    b.dispersion = Math.atan(num(gunField(s, 'shotDispersionRadius')) / 100.0);
    b.aimingTime = num(gunField(s, 'aimingTime'));
    b.turretRotationFactor = f.turretRotation; b.afterShotFactor = f.afterShot;
    if (f.afterShotInBurst > 0 && f.afterShotInBurst !== f.afterShot) b.afterShotInBurstFactor = f.afterShotInBurst;
    b.reloadTime = num(gunField(s, 'reloadTime'));
    b.clip = gunClip(gunField(s, 'clip'));
    var burst = gunBurst(s);
    if (burst[0] > 1) b.burst = burst;
    b.gunTags = gunTags(s);
    b.gunPitchSpeed = numOr(gunField(s, 'rotationSpeed'), 0) * RAD;   // none in its sections: 0 (the stores' Taschenratte)
    var offsets = shotOffsets(s, true);
    if (offsets) b.shotOffsets = offsets;
    return b;
  }
  Game.prototype.aimBlock = async function (cfg) {
    var chassis = cfg.chassis[2] || cfg.chassis[1], f = gunFactors(cfg), sdf = child(chassis, 'shotDispersionFactors'), aim = {};
    aim.dispersion = Math.atan(num(gunField(cfg, 'shotDispersionRadius')) / 100.0);
    aim.aimingTime = num(gunField(cfg, 'aimingTime'));
    aim.turretRotationFactor = f.turretRotation;
    aim.afterShotFactor = f.afterShot;
    if (f.afterShotInBurst > 0 && f.afterShotInBurst !== f.afterShot) aim.afterShotInBurstFactor = f.afterShotInBurst;
    aim.movementFactor = num(child(sdf, 'vehicleMovement')) / KMH_TO_MS;
    aim.rotationFactor = num(child(sdf, 'vehicleRotation')) * (180 / Math.PI);
    aim.turretRotationSpeed = num(child(cfg.turretBody, 'rotationSpeed')) * RAD;
    aim.hullRotationSpeed = num(child(chassis, 'rotationSpeed')) * RAD;
    aim.gunPitchSpeed = num(gunField(cfg, 'rotationSpeed')) * RAD;
    var offsets = shotOffsets(cfg);
    if (offsets) aim.shotOffsets = offsets;
    var yaw = gunField(cfg, 'turretYawLimits');
    if (yaw) {
      var y = (text(yaw) || '').split(/\s+/).filter(Boolean).map(function (x) { return (yaw.v ? f32(parseFloat(x)) : parseFloat(x)); });
      if (y[0] > -179 || y[1] < 179) aim.turretYawLimits = [y[0] * RAD, y[1] * RAD];
    }
    Object.assign(aim, modeFields(cfg));
    var limits = child(cfg.type.tree, 'speedLimits');
    aim.speedForward = num(child(limits, 'forward')) * KMH_TO_MS;
    aim.speedBackward = num(child(limits, 'backward')) * KMH_TO_MS;
    aim.multFactor = 1.0; aim.additiveFactor = 1.0; aim.aimingTimeFactor = 1.0;   // miscAttrs of a descriptor with no devices
    aim.reloadTime = num(gunField(cfg, 'reloadTime'));
    aim.clip = gunClip(gunField(cfg, 'clip'));
    aim.reloadTimeFactor = 1.0;
    var burst = gunBurst(cfg);
    if (burst[0] > 1) aim.burst = burst;
    aim.crewRoles = kids(child(cfg.type.tree, 'crew')).map(function (c) { return [c.tag].concat((text(c) || '').split(/\s+/).filter(Boolean)); });
    aim.gunTags = gunTags(cfg);
    ['autoreload', 'dualGun', 'twinGun', 'dualAccuracy', 'autoShoot'].forEach(function (k) { if (aim.gunTags.indexOf(k) >= 0) aim[k] = mechanicTuple(cfg, k); });
    var mechanics = gunMechanics(cfg, aim);
    if (mechanics.length) aim.gunMechanics = mechanics;
    Object.assign(aim, gunHeat(cfg));
    var secondary = secondaryAim(cfg);
    if (secondary) aim.secondary = secondary;
    return aim;
  };
  /* What of exporter.shooter_block the files here do not give, for this configuration: [field] (empty: nothing) */
  Game.prototype.unported = function (cfg) {
    var out = [], mech = child(cfg.type.tree, 'mechanics'), gunMech = gunField(cfg, 'mechanics');
    return out;
  };
  /* exporter.shooter_block(vehicle_descr(compact), compact): the block of a compact descriptor with no extData */
  Game.prototype.shooterBlock = async function (compact) { return (await this.shooterParts(compact)).block; };
  /* The block and what a field modification or a battle modifier changes in it (composeShooter): per mode (def, and
     siege for a vehicle with a second mode) its aim, its shells with their descriptor values (raws), its pitch curves */
  Game.prototype.shooterParts = async function (compact) {
    var cfg = await this.config(compact), st = await this.statics(compact), id = await this.identity(compact), block = {};
    var gunNode = cfg.gun[2] || cfg.gun[1];
    block.name = id.name; block.type = cfg.type.name; block.compactDescriptor = compact;
    ['level', 'class', 'role', 'nation', 'groupTags'].forEach(function (k) { if (id[k] !== undefined) block[k] = id[k]; });
    var aim = await this.aimBlock(cfg);
    block.gunDispersion = aim.dispersion;
    block.gun = (await this.shortName(gunNode)) || '';   // no userString: an empty shortUserString
    block.gunHeight = vadd(vadd(st.hullPosition, st.turretPosition), st.gunPosition)[1];
    block.gunHeightFrom = 'ground';
    block.gunName = gunNode.tag;
    block.turretName = (cfg.turret[2] || cfg.turret[1]).tag;
    block.aim = aim;
    if (!st.extrasError) {   // parts_from_descr + wheel_parts in the rest pose (rest_columns)
      var hull = st.hullPosition, turret = vadd(hull, st.turretPosition), gun = vadd(turret, st.gunPosition);
      var cols = [[0, 0, 0], hull, turret, gun].map(translation), pitch = aim.staticPitch;
      if (pitch) { var c = Math.cos(pitch), s = Math.sin(pitch); cols[3].splice(4, 8, 0.0, c, s, 0.0, 0.0, -s, c, 0.0); }
      block.parts = st.parts.map(function (p) {
        var q = { id: p.id, name: p.name };
        if (p.armor) { q.armor = p.armor; q.armorSource = REPLAY_ARMOR; }
        q.resource = p.resource; q.transform = cols[p.id] || cols[0];
        return q;
      }).concat(st.wheels.map(function (w) {   // wheel_parts: the wheel's body, its place and pose as the statics row has them
        var q = { id: w.id, name: w.name }; if (w.material) q.material = w.material; q.armor = w.armor; q.armorSource = REPLAY_ARMOR;
        ['wheel', 'poseFrom', 'transform'].forEach(function (k) { if (w[k] !== undefined) q[k] = copy(w[k]); });
        return q;
      }));
      block.partsFrom = 'rest pose';
    }
    var rawsA = [], parts = { block: block, def: { aim: copy(aim), shells: await this.shells(cfg, null, rawsA), raws: rawsA, curves: gunCurves(cfg) }, siege: null,
      tree: postProgressionTree(cfg), slots: cfg.type.slots, supplySlots: (text(cfg.type.tree, 'supplySlots') || '').split(/\s+/).filter(Boolean).map(Number), speedFactor: num(path(await this.xml(ITEM_DEFS + 'common/vehicle.xml'), 'miscParams/projectileSpeedFactor')) };
    if (hasSiegeMode(cfg)) {   // mode_shell_block / mode_aim_block: the default and the siege descriptor
      var siegeCfg = await this.config(compact, true), rawsB = [], b = await this.shells(siegeCfg, null, rawsB), second = await this.aimBlock(siegeCfg);
      parts.siege = { aim: copy(second), shells: b, raws: rawsB, curves: gunCurves(siegeCfg), tree: postProgressionTree(siegeCfg) };
      modeFieldsOf(block, parts.def.aim, parts.def.shells, second, b);
    }
    return parts;
  };
  /* block.vehicleMode and the second mode's shells and aim where they differ from the first (mode_shell_block, mode_aim_block) */
  function modeFieldsOf(block, aim, shells, second, secondShells) {
    ['modeShells', 'modeShellsMode', 'modeShellsFrom', 'modeAim', 'modeAimMode'].forEach(function (k) { delete block[k]; });
    block.vehicleMode = 0;
    if (JSON.stringify(shells) !== JSON.stringify(secondShells)) { block.modeShells = copy(secondShells); block.modeShellsMode = 1; block.modeShellsFrom = 'siege descriptor'; }
    if (JSON.stringify(second) !== JSON.stringify(aim)) { block.modeAim = copy(second); block.modeAimMode = 1; }
  }
  var REPLAY_ARMOR = 'client descriptor from the replay';   // exporter.REPLAY_ARMOR_SOURCE

  // ---- source 1: the mod's own files ------------------------------------------------------------------------------
  async function readText(reader, p) {
    var size = await reader.size(p);
    if (size == null || size < 0) return null;
    return td.decode(await reader.read(p, 0, size));
  }
  async function dataFile(reader, p) {   // ArmorInspectorData.receive([key, value]) -> value; null when there is none
    var t;
    try { t = await readText(reader, p); } catch (e) { return null; }
    if (t == null) return null;
    return JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')))[1];
  }
  function Mod(reader, cfg, client) { this.reader = reader; this.cfg = cfg.replace(/\/+$/, ''); this.client = client; }
  /* the vehicle file of this compact descriptor written by this client and built from it alone (a 'catalogue' export:
     a battle's or the garage's carries that battle's field modifications or the garage's devices) */
  Mod.prototype.vehicle = async function (type, compact) {
    var id = type.replace(':', '-').replace(/[^-A-Za-z0-9_]/g, '_'), v = await dataFile(this.reader, this.cfg + '/data/vehicles/' + id + '.js');
    return v && v.compactDescriptor === compact && clientOf(v.clientVersion) === this.client && v.source === 'catalogue' ? v : null;
  };
  Mod.prototype.aims = async function (battle) {   // the battle's aim inputs file, of this client
    if (!battle) return null;
    var a = await dataFile(this.reader, this.cfg + '/data/playback/aim-' + battle + '.js');
    return a && (!a.clientVersion || clientOf(a.clientVersion) === this.client) ? a : null;
  };
  Mod.prototype.model = async function (key) {   // data/models/<content key>.js, or the alias models-index.json gives it
    var doc = await dataFile(this.reader, this.cfg + '/data/models/' + key + '.js');
    if (doc) return [key, doc];
    if (this.aliases === undefined) {
      try { this.aliases = JSON.parse(await readText(this.reader, this.cfg + '/data/models-index.json')).aliases || {}; } catch (e) { this.aliases = {}; }
    }
    var alias = this.aliases[key];
    doc = alias ? await dataFile(this.reader, this.cfg + '/data/models/' + alias + '.js') : null;
    return doc ? [alias, doc] : null;
  };
  /* The block of a vehicle file in the shape of shooter_block (the fields the file shares with it) */
  var BLOCK_KEYS = ['name', 'type', 'compactDescriptor', 'level', 'class', 'role', 'nation', 'groupTags', 'gunDispersion', 'gun', 'gunHeight',
    'gunHeightFrom', 'gunName', 'turretName', 'aim', 'parts', 'partsFrom', 'vehicleMode', 'modeShells', 'modeShellsMode', 'modeShellsFrom', 'modeAim', 'modeAimMode'];
  function fileBlock(v) {
    var b = {};
    BLOCK_KEYS.forEach(function (k) { if (v[k] !== undefined) b[k] = copy(v[k]); });
    // the block's parts say they come from the replay's descriptor (shooter_block: REPLAY_ARMOR_SOURCE)
    if (b.parts) b.parts = b.parts.map(function (p) { delete p.modelKey; if (p.armorSource) p.armorSource = REPLAY_ARMOR; return p; });
    return b;
  }

  // ---- field modifications (post_progression_common, items.vehicles.getActiveModifications, descr_modify_attrs) ------
  /* The vehicle's post-progression tree: its XML 'postProgressionTree' by name (VehicleType.__init__); the second-mode
     file's own, else the first one's (inference: the siege type file repeats the tree where it has one) */
  function postProgressionTree(cfg) { return text(cfg.type.tree, 'postProgressionTree') || null; }
  var PP = 'scripts/item_defs/vehicles/common/post_progression/';
  var ACTION = { modification: 1, pair_modification: 2, feature: 3 };
  /* g_cache.postProgression(): the modifications (id -> modifiers), the pairs (id -> [first, second] modification id)
     and the trees (name -> id, id -> actions in ppBattleIndex order: the steps sorted by their id) */
  Game.prototype.postProgression = async function () {
    if (this.pp) return this.pp;
    var self = this;
    async function items(file) {
      var out = new Map();
      kids(await self.xml(PP + file)).forEach(function (n) { if (/^xmlns/.test(n.tag)) return; var id = parseInt(text(n, 'id'), 10); if (isFinite(id)) out.set(n.tag, { id: id, node: n }); });
      return out;
    }
    var mods = await items('modifications.xml'), pairs = await items('pairs.xml'), feats = await items('features.xml'), trees = await items('trees.xml');
    var pp = { mods: new Map(), pairs: new Map(), trees: new Map(), treeIDs: new Map() };
    mods.forEach(function (m, name) {
      var list = [];
      kids(child(m.node, 'modifiers')).forEach(function (op) {
        // _readModifiers: a tag mul/add/set, its 'name' ('descrAttrs/gun/aimingTime', 'miscAttrs/...'), readFloat 'value'
        // (the client's readFloat: float32, measured 17.12.2026: aimingTime 2 + f32(-0.1)), 'filter' ('common' when absent)
        var full = text(op, 'name') || '', cut = full.indexOf('/');
        list.push({ op: op.tag, kind: full.slice(0, cut + 1), name: full.slice(cut + 1), value: f32(num(child(op, 'value'))), filter: text(op, 'filter') || 'common' });
      });
      pp.mods.set(m.id, { name: name, modifiers: list });
    });
    var modId = function (n) { var m = mods.get(n); return m ? m.id : null; };
    pairs.forEach(function (p) { pp.pairs.set(p.id, [modId(text(p.node, 'first/name')), modId(text(p.node, 'second/name'))]); });
    trees.forEach(function (t, name) {
      var steps = kids(child(t.node, 'steps')).filter(function (s) { return s.tag === 'step'; }).map(function (s) {
        var type = ACTION[text(s, 'action/type')], value = text(s, 'action/value'), item = null;
        if (type === 1) item = modId(value); else if (type === 2) item = pairs.has(value) ? pairs.get(value).id : null; else if (type === 3) item = feats.has(value) ? feats.get(value).id : null;
        return { id: parseInt(text(s, 'id'), 10), action: [type, item] };
      });
      steps.sort(function (a, b) { return a.id - b.id; });
      pp.trees.set(t.id, steps); pp.treeIDs.set(name, t.id);
    });
    return (this.pp = pp);
  };
  /* items.vehicles.getActiveModifications(actionCDs, cache, treeID): the bit-packed list (unpackActiveModifications:
     the packed codes, 28 bits each, walked along the tree - a pair takes 2 bits (1 first, 2 second), a modification
     and a feature 1), then every single code (type 1 a modification, 2 a pair with its side in bits 18-31) */
  function activeModifications(pp, cds, treeName) {
    var result = [], packed = 0n, n = 0;
    cds.forEach(function (cd) { if (cd % 16 === 4) { packed |= BigInt(Math.floor(cd / 16)) << BigInt(28 * n); n++; } });
    var tree = treeName != null ? pp.trees.get(pp.treeIDs.get(treeName)) : null;
    if (packed && tree) {
      var pos = 0n;
      tree.forEach(function (step) {
        var type = step.action[0], item = step.action[1];
        if (type === 2) {
          var v = Number((packed >> pos) & 3n); pos += 2n;
          if (v === 1 || v === 2) result.push(pairSide(pp, item, v));
        } else { if (type === 1 && (packed >> pos) & 1n) result.push(item); pos += 1n; }
      });
    }
    cds.forEach(function (cd) {
      var type = cd % 16, item = Math.floor(cd / 16) & 16383, sub = Math.floor(cd / 262144) & 16383;
      if (type === 1) result.push(item);
      else if (type === 2 && (sub === 1 || sub === 2)) result.push(pairSide(pp, item, sub));
    });
    return result;
  }
  function pairSide(pp, id, side) { var p = pp.pairs.get(id); if (!p || p[side - 1] == null) throw new Error('unknown field modification pair ' + id); return p[side - 1]; }
  /* installModifications + __updateAttributes for one mode's filter (getModificationsFilter: ('common', 'default') or
     ('common', 'siege')): descrAttrs merged per (name, op) in install order (mergeDescrModifyAttrs: mul from 1.0 as
     cur + v - 1, add from 0 as cur + v, set v), miscAttrs per (name, op) from 0.0 (AggregatedCollectorHelper: mul
     cur + (v - 1), add cur + v) */
  function fieldModifiers(pp, ids, siege) {
    var filters = ['common', siege ? 'siege' : 'default'], descr = new Map(), misc = new Map();
    ids.forEach(function (id) {
      var m = pp.mods.get(id);
      if (!m) throw new Error('unknown field modification ' + id);
      m.modifiers.forEach(function (x) {
        if (filters.indexOf(x.filter) < 0) return;
        var key = x.name + '|' + x.op;
        if (x.kind === 'descrAttrs/') {
          var cur = descr.has(key) ? descr.get(key).value : x.op === 'mul' ? 1.0 : 0;
          descr.set(key, { name: x.name, op: x.op, value: x.op === 'mul' ? cur + x.value - 1 : x.op === 'add' ? cur + x.value : x.value });
        } else if (x.kind === 'miscAttrs/') {
          var c = misc.has(key) ? misc.get(key).value : 0.0;
          misc.set(key, { name: x.name, op: x.op, value: x.op === 'mul' ? c + (x.value - 1) : x.op === 'add' ? c + x.value : NaN });
        }
      });
    });
    return { descr: Array.from(descr.values()), misc: Array.from(misc.values()) };
  }

  // ---- the descriptor's values a modification changes, and back into the block --------------------------------------
  /* One mode's descriptor values (the client's units) from its aim, shells and pitch curves */
  function descrView(mode) {
    var a = mode.aim, d = {};
    d.gun = { shotDispersionAngle: a.dispersion, aimingTime: a.aimingTime, reloadTime: a.reloadTime, clip: a.clip.slice(),
      burst: a.burst ? a.burst.slice() : [1, 0.0, false], turretYawLimits: a.turretYawLimits ? a.turretYawLimits.slice() : null, rotationSpeed: a.gunPitchSpeed };
    d.gunShotDispersionFactors = { turretRotation: a.turretRotationFactor, afterShot: a.afterShotFactor,
      afterShotInBurst: a.afterShotInBurstFactor !== undefined ? a.afterShotInBurstFactor : a.afterShotFactor };
    d.chassis = { rotationSpeed: a.hullRotationSpeed, shotDispersionFactors: [a.movementFactor, a.rotationFactor] };
    d.turret = { rotationSpeed: a.turretRotationSpeed };
    d.speedLimits = [a.speedForward, a.speedBackward];
    ['twinGun', 'autoShoot', 'dualGun', 'dualAccuracy'].forEach(function (k) { d[k] = a[k] ? copy(a[k]) : null; });
    d.siegeModeParams = a.siegeMode ? copy(a.siegeMode) : null;
    d.hullAimingParamsPitch = a.hullAiming && a.hullAiming.pitch && a.hullAiming.pitch.available ? copy(a.hullAiming.pitch) : null;
    d.pitch = { minPitch: mode.curves.minPitch.map(function (p) { return [p[0], p[1] * RAD]; }), maxPitch: mode.curves.maxPitch.map(function (p) { return [p[0], p[1] * RAD]; }) };
    d.shots = mode.raws.map(function (r, i) {
      var s = mode.shells[i];
      return { index: r.index, installation: r.installation, speed: s.speed, gravity: s.gravity, piercingPower: r.piercing.slice(), damageRandomization: s.damageRandomization,
        armorDamage: r.armor.slice(), deviceDamage: r.devices.slice(), spalls: r.spalls ? { armorDamage: r.spalls.armor.slice(), deviceDamage: r.spalls.devices.slice() } : null,
        nominal: r.nominal, impacts: r.impacts, maxDistance: s.maxDistance };
    });
    d.secondary = a.secondary ? { shotDispersionAngle: a.secondary.dispersion, aimingTime: a.secondary.aimingTime, reloadTime: a.secondary.reloadTime,
      clip: a.secondary.clip.slice(), burst: a.secondary.burst ? a.secondary.burst.slice() : [1, 0.0, false], rotationSpeed: a.secondary.gunPitchSpeed } : null;
    d.misc = { multShotDispersionFactor: 1.0, additiveShotDispersionFactor: 1.0, gunAimingTimeFactor: 1.0, gunReloadTimeFactor: 1.0 };
    // getDefaultMechanicsMiscAttributes of the gun's heat mechanics: added to (heatingPerShot, coolingDelay) or
    // multiplying (the rest) the parameters by _applyMechanicsAttrs
    if (a.temperatureGun) Object.assign(d.misc, { 'temperatureGun/heatingPerShot': 0.0, 'temperatureGun/coolingDelay': 0.0, 'temperatureGun/coolingPerSec': 1.0 });
    if (a.overheatGun) Object.assign(d.misc, { 'overheatGun/coolingPerSecFactor': 1.0, 'overheatGun/tempOverheatOnThreshold': 1.0, 'overheatGun/tempOverheatOffThreshold': 1.0, 'overheatGun/tempOverheatWarnThreshold': 1.0 });
    return d;
  }
  /* The view back into the mode's aim and shells (exporter.aim_block, armor.shot_parameters) */
  function viewBack(mode, d) {
    var a = copy(mode.aim), shells = copy(mode.shells), g = d.gun;
    a.dispersion = g.shotDispersionAngle; a.aimingTime = g.aimingTime; a.reloadTime = g.reloadTime;
    a.clip = [Math.trunc(g.clip[0]), g.clip[1]];
    if (Math.trunc(g.burst[0]) > 1) a.burst = [Math.trunc(g.burst[0]), g.burst[1], !!g.burst[2]]; else delete a.burst;
    if (g.turretYawLimits) a.turretYawLimits = g.turretYawLimits.slice();
    a.gunPitchSpeed = g.rotationSpeed;
    a.turretRotationFactor = d.gunShotDispersionFactors.turretRotation; a.afterShotFactor = d.gunShotDispersionFactors.afterShot;
    var inBurst = d.gunShotDispersionFactors.afterShotInBurst;
    if (inBurst > 0 && inBurst !== a.afterShotFactor) a.afterShotInBurstFactor = inBurst; else delete a.afterShotInBurstFactor;
    a.movementFactor = d.chassis.shotDispersionFactors[0]; a.rotationFactor = d.chassis.shotDispersionFactors[1];
    a.turretRotationSpeed = d.turret.rotationSpeed; a.hullRotationSpeed = d.chassis.rotationSpeed;
    a.speedForward = d.speedLimits[0]; a.speedBackward = d.speedLimits[1];
    a.multFactor = d.misc.multShotDispersionFactor; a.additiveFactor = d.misc.additiveShotDispersionFactor;
    a.aimingTimeFactor = d.misc.gunAimingTimeFactor; a.reloadTimeFactor = d.misc.gunReloadTimeFactor;
    ['twinGun', 'autoShoot', 'dualGun', 'dualAccuracy'].forEach(function (k) { if (a[k] && d[k]) a[k] = d[k]; });
    if (a.temperatureGun) {
      a.temperatureGun.heatingPerShot += d.misc['temperatureGun/heatingPerShot']; a.temperatureGun.coolingDelay += d.misc['temperatureGun/coolingDelay'];
      a.temperatureGun.coolingPerSec *= d.misc['temperatureGun/coolingPerSec'];
    }
    if (a.overheatGun) Object.keys(a.overheatGun).forEach(function (k) { a.overheatGun[k] *= d.misc['overheatGun/' + k]; });
    if (a.secondary && d.secondary) {
      var sg = d.secondary, sa = a.secondary;
      sa.dispersion = sg.shotDispersionAngle; sa.aimingTime = sg.aimingTime; sa.reloadTime = sg.reloadTime; sa.gunPitchSpeed = sg.rotationSpeed;
      sa.clip = [Math.trunc(sg.clip[0]), sg.clip[1]];
      if (Math.trunc(sg.burst[0]) > 1) sa.burst = [Math.trunc(sg.burst[0]), sg.burst[1], !!sg.burst[2]]; else delete sa.burst;
    }
    if (a.siegeMode && d.siegeModeParams) a.siegeMode = d.siegeModeParams;
    if (d.hullAimingParamsPitch) a.hullAiming.pitch = d.hullAimingParamsPitch;
    d.shots.forEach(function (x, i) {
      var s = shells[i];
      s.speed = x.speed; s.gravity = x.gravity; s.penetration100 = x.piercingPower[0]; s.penetration500 = x.piercingPower[1];
      s.alpha = x.armorDamage[0]; s.alphaFar = x.armorDamage[1]; s.deviceDamage = x.deviceDamage[0]; s.damageRandomization = x.damageRandomization;
      if (s.spallDamage != null && x.spalls) s.spallDamage = x.spalls.armorDamage[0];
      s.maxDistance = x.maxDistance;
    });
    var pitch = [Math.min.apply(null, d.pitch.minPitch.map(function (p) { return p[1]; })), Math.max.apply(null, d.pitch.maxPitch.map(function (p) { return p[1]; }))];
    return { aim: a, shells: shells, pitchLimits: pitch };
  }

  var DEG = 180 / Math.PI;   // math.degrees: x * (180 / pi); math.radians: x * (pi / 180) (RAD)
  var APPLY = { mul: function (x, v) { return x * v; }, add: function (x, v) { return x + v; }, set: function (x, v) { return v; } };
  var MS_TO_KMH = 3.5999712;   // component_constants (read from the client's bytecode 17.12.2026)
  /* descrAttrs that change nothing the block or its shells carry (the hull's health, the vision, the engine's fire and
     power, the camouflage at a shot, the ammunition count - the gun's tags are read before) */
  var DESCR_SILENT = /^(hull\/(maxHealth|armorHomogenization|primaryArmor)|turret\/(circularVisionRadius|maxHealth|armorHomogenization)|engine\/(power|fireStartingChance|minFireStartingDamage|rpm_max|rpm_min|armorHomogenization)|gun\/(invisibilityFactorAtShot|maxAmmo|forcedReloadTime|impulse|armorHomogenization)|radio\/|fuelTank\/|chassis\/(brakeForce|specificFriction|terrainResistance|terrainResistanceRotation|bulkHealthFactor|armorHomogenization|minPlaneNormalY)|secondaryGun\d+\/(invisibilityFactorAtShot|maxAmmo|forcedReloadTime|impulse|armorHomogenization))/;
  /* applyMergedDescrModifyAttrs: the merged items sorted by op (mul, add, set; stable), each through its custom
     processor or processValue (an array attribute applies to every element, or to /index) */
  function applyDescr(d, items) {
    var order = { mul: 1, add: 2, set: 3 }, refused = [];
    items = items.slice().sort(function (a, b) { return order[a.op] - order[b.op]; });
    items.forEach(function (it) {
      var parts = it.name.split('/'), obj = parts[0], field = parts[1], index = parts.length > 2 ? parseInt(parts[2], 10) : null;
      var f = APPLY[it.op], v = it.value, m, shot;
      function arr(list, conv) { (index == null ? list.map(function (_, i) { return i; }) : [index]).forEach(function (i) { if (i < list.length) list[i] = conv ? conv(f(list[i], v), i) : f(list[i], v); }); }
      if (DESCR_SILENT.test(it.name)) return;
      var gun = obj === 'gun' ? d.gun : obj === 'secondaryGun0' ? d.secondary : undefined;
      if (gun === null) return;   // no secondary gun: the wrapper's secondaryGun0 is None
      if (gun && field === 'shotDispersionRadius' && index == null) {   // GunWrapper: tan(angle) * 100 out, atan(max(r, 0.01) / 100) in
        gun.shotDispersionAngle = Math.atan(Math.max(f(Math.tan(gun.shotDispersionAngle) * 100.0, v), 0.01) / 100.0);
      } else if (gun && ['aimingTime', 'reloadTime', 'rotationSpeed', 'shotDispersionAngle'].indexOf(field) >= 0 && index == null) {
        gun[field] = f(gun[field], v);
      } else if (gun && (field === 'clip' || field === 'burst')) {   // type(x)(applier(x)): int, float, bool
        arr(gun[field], function (x, i) { return i === 0 ? Math.trunc(x) : i === 2 ? !!x : x; });
      } else if (field === 'turretYawLimitsDegrees' && obj === 'gun') {   // gunTurretYawLimitsDegrees: none - nothing
        var y = d.gun.turretYawLimits;
        if (!y) return;
        var deg = function (i, val) { y[i] = f(y[i] * DEG, val) * RAD; };
        if (index == null) { deg(0, it.op === 'mul' ? v : -v); deg(1, v); } else deg(index, v);
      } else if (obj === 'gunShotDispersionFactors' && index == null && field in d.gunShotDispersionFactors) {
        d.gunShotDispersionFactors[field] = f(d.gunShotDispersionFactors[field], v);
      } else if (it.name.indexOf('chassis/shotDispersionFactors') === 0) {
        arr(d.chassis.shotDispersionFactors);
      } else if (it.name === 'chassis/rotationSpeedDegrees') {   // chassisRotationSpeedDegrees: value in radians for add/set
        d.chassis.rotationSpeed = f(d.chassis.rotationSpeed, it.op === 'mul' ? v : v * RAD);
      } else if (it.name === 'chassis/rotationSpeed') {
        d.chassis.rotationSpeed = f(d.chassis.rotationSpeed, v);
      } else if (it.name === 'turret/rotationSpeedDegrees') {   // TurretWrapper: degrees out, radians in
        d.turret.rotationSpeed = f(d.turret.rotationSpeed * DEG, v) * RAD;
      } else if (it.name === 'turret/rotationSpeed') {
        d.turret.rotationSpeed = f(d.turret.rotationSpeed, v);
      } else if (it.name === 'engine/maxSpeedForward' || it.name === 'engine/maxSpeedBack') {   // EngineWrapper.setSpeedLimits
        var k = field === 'maxSpeedForward' ? 0 : 1;
        d.speedLimits[k] = f(d.speedLimits[k] * MS_TO_KMH, v) * KMH_TO_MS;
      } else if (obj === 'gunPitchLimits' && (field === 'minPitchDegrees' || field === 'maxPitchDegrees')) {   // gunPitchLimitsProcessor
        var list = d.pitch[field === 'minPitchDegrees' ? 'minPitch' : 'maxPitch'];
        (index == null ? list.map(function (_, i) { return i; }) : [index]).forEach(function (i) { if (i < list.length) list[i][1] = f(list[i][1] * DEG, v) * RAD; });
      } else if ((m = /^(twinGun|autoShoot|dualGun|dualAccuracy|siegeModeParams|hullAimingParamsPitch)$/.exec(obj))) {
        var t = d[m[1]];
        if (!t) return;   // a default tuple the block does not carry
        var key = m[1] === 'hullAimingParamsPitch' ? { wheelsCorrectionSpeed: 'speed' }[field] : field;
        if (!key || !(key in t)) { refused.push(it.name); return; }
        if (Array.isArray(t[key])) arr(t[key]); else if (index == null) t[key] = f(t[key], v); else refused.push(it.name);
      } else if ((m = /^(shot|shell|shellTypeArmorSpalls|secondaryGunShot|secondaryGunShell)(\d+)$/.exec(obj))) {
        var inst = /^secondary/.test(m[1]) ? 1 : 0, kind = m[1].replace(/^secondaryGunS/, 's');
        shot = d.shots.filter(function (x) { return x.index === +m[2] && x.installation === inst; })[0];
        if (!shot) return;   // a shot the block does not list (not AP, APCR, HEAT, HE)
        m = [m[0], kind];
        if (m[1] === 'shot' && field === 'speed') shot.speed = f(shot.speed, v * d.speedFactor);   // shotSpeedProcessor
        else if (m[1] === 'shot' && field === 'gravity') shot.gravity = f(shot.gravity, v);
        else if (m[1] === 'shot' && field === 'piercingPower') arr(shot.piercingPower);
        else if (m[1] === 'shell' && (field === 'armorDamage' || field === 'deviceDamage')) {
          if (shot.spalls) {   // armorSpallProcessor: the spalls by the same, an add or set scaled by spall / shell
            var sp = shot.spalls[field][0], sh = shot[field][0], k2 = it.op === 'add' || it.op === 'set' ? (sp && sh ? sp / sh : 0.5) : 1, w = k2 === 1 ? v : v * k2;
            (index == null ? [0, 1] : [index]).forEach(function (i) { shot.spalls[field][i] = f(shot.spalls[field][i], w); });
          }
          arr(shot[field]);
        } else refused.push(it.name);
      } else refused.push(it.name);
    });
    return refused;
  }
  /* applyModificationsAttrs: miscAttrs total * (merged + 1) or total + merged, a merged 0 skipped */
  function applyMisc(d, misc) {
    var refused = [];
    misc.forEach(function (it) {
      if (!(it.name in d.misc) || it.value === 0) return;   // the other miscAttrs are not in the block
      if (it.op === 'mul') d.misc[it.name] = d.misc[it.name] * (it.value + 1); else if (it.op === 'add') d.misc[it.name] = d.misc[it.name] + it.value; else refused.push('miscAttrs/' + it.name);
    });
    return refused;
  }

  // ---- battle modifiers (battle_modifiers_ext: BattleModifiers, ModificationTree, VehicleModifier) -------------------
  /* A modifier [param, gameplayImpact, tree]; its tree's 'root' node [packed, value, (min), (max)] (useType = packed >> 2
     & 3: 1 val, 2 mul, 3 add; packed & 2 a min follows, & 1 a max). A node under a shell or vehicle filter is not read. */
  function battleNode(mod) {
    var tree = mod[2], root = null, other = false;
    (Array.isArray(tree) ? tree : []).forEach(function (n) { if (n && n[0] === 'root') root = n[1]; else other = true; });
    if (!root || other) return null;
    var packed = root[0], at = 2, node = { use: (packed >> 2) & 3, value: root[1], min: null, max: null };
    if (packed & 2) node.min = root[at++];
    if (packed & 1) node.max = root[at];
    return node.use >= 1 && node.use <= 3 ? node : null;
  }
  /* The parameters whose domain changes nothing of the vehicle type the block reads (battle_params.xml: no domain, or
     vehType's statics chances, the vehicle's health, the engine's fire) */
  var BATTLE_SILENT = ['battleLength', 'envTankmanDamageChance', 'envModuleDamageChance', 'vehicleHealth', 'equipmentCooldown', 'visionMinRadius', 'engineFireFactor'];
  /* The read ones: their battle_params.xml restrictions (min, max) */
  var BATTLE_LIMITS = { shotDispersionRadius: [0.0, null], deviceDamageFirst: [0.0, null], deviceDamageLast: [0.0, null], damageRandomization: [0.0, null] };
  /* ModificationNode.__call__: the use type's applier, then the limiter (none for val; the node's limits, else the
     parameter's: MinMaxLimiter, MinLimiter, MaxLimiter) */
  function battleApply(node, param, x) {
    var out = node.use === 1 ? node.value : node.use === 2 ? x * node.value : x + node.value;
    if (node.use === 1) return out;
    var lim = BATTLE_LIMITS[param] || [null, null], lo = node.min != null ? node.min : lim[0], hi = node.max != null ? node.max : lim[1];
    if (lo != null) out = Math.max(out, lo);
    if (hi != null) out = Math.min(out, hi);
    return out;
  }
  /* VehicleModifier: the gun (__modifyGun: the circle through tan * 100, the dual accuracy's after-shot one alike) and
     every shot's shell (__modifyShell: damage randomization, device damage first and last; __modifyShot: maxDistance by
     computeShotMaxDistance again). [names refused] */
  function applyBattle(d, modifiers) {
    var nodes = {}, refused = [];
    (modifiers || []).forEach(function (m) {
      var p = String(m[0]);
      if (BATTLE_SILENT.indexOf(p) >= 0) return;
      var n = BATTLE_LIMITS[p] && battleNode(m);
      if (!n) { refused.push(p); return; }
      nodes[p] = n;
    });
    if (nodes.shotDispersionRadius) {
      var r = function (angle) { return Math.atan(battleApply(nodes.shotDispersionRadius, 'shotDispersionRadius', Math.tan(angle) * 100.0) / 100.0); };
      d.gun.shotDispersionAngle = r(d.gun.shotDispersionAngle);
      if (d.dualAccuracy) d.dualAccuracy.afterShotDispersionAngle = r(d.dualAccuracy.afterShotDispersionAngle);
      if (d.secondary) d.secondary.shotDispersionAngle = r(d.secondary.shotDispersionAngle);   // __modifyTurret: its secondaryGuns too
    }
    var shell = ['damageRandomization', 'deviceDamageFirst', 'deviceDamageLast'].filter(function (k) { return nodes[k]; });
    if (shell.length) d.shots.forEach(function (s) {
      if (nodes.damageRandomization) s.damageRandomization = battleApply(nodes.damageRandomization, 'damageRandomization', s.damageRandomization);
      s.deviceDamage = [nodes.deviceDamageFirst ? battleApply(nodes.deviceDamageFirst, 'deviceDamageFirst', s.deviceDamage[0]) : s.deviceDamage[0],
        nodes.deviceDamageLast ? battleApply(nodes.deviceDamageLast, 'deviceDamageLast', s.deviceDamage[1]) : s.deviceDamage[1]];
      s.maxDistance = shotMaxDistance(s.nominal, s.piercingPower, [s.armorDamage, s.deviceDamage].concat(s.impacts));
    });
    return refused;
  }

  // ---- optional devices packed in the compact descriptor (artefacts.StaticOptionalDevice.updateVehicleDescrAttrs) ------
  /* common/optional_devices.xml: id -> {name, script, factors: [{attribute, type, values}]} (LevelsFactor:
     readTupleOfFloats 'valueByLevel') */
  Game.prototype.optionalDevices = async function () {
    if (this.od) return this.od;
    var out = new Map();
    kids(await this.xml(ITEM_DEFS + 'common/optional_devices.xml')).forEach(function (n) {
      var id = parseInt(text(n, 'id'), 10);
      if (!isFinite(id)) return;
      var script = child(n, 'script'), factors = kids(child(script, 'factors')).map(function (f) {
        return { attribute: text(f, 'attribute'), type: text(f, 'type'), values: (text(f, 'valueByLevel') || '').split(/\s+/).filter(Boolean).map(parseFloat) };
      });
      // OptionalDevice._readCategories: the device's own 'categories', else none
      out.set(id, { name: n.tag, script: text(script) || '', factors: factors, categories: (text(n, 'categories') || '').split(/\s+/).filter(Boolean) });
    });
    return (this.od = out);
  };
  /* The devices a compact descriptor packs after its components (VehicleDescriptor.makeCompactDescr, read from
     bytecode): per optional-device slot in order the flags are shifted left and set when the slot holds a device, whose
     u16 id is put IN FRONT of the ids so far - the first slot is the highest bit, its id the last. [{id, bit}] ([] with
     nothing packed; measured on the WZ-113G FT's rammer in its firepower slot, 0.885 in the stores);
     null for a tail of another shape */
  function packedDevices(compact, slots) {
    var p = parseCompact(compact, slots), b = p.bytes, at = p.end;
    if (b.length <= at) return [];
    var flags = b[at++], bits = [], out = [];
    for (var bit = 0; bit < 8; bit++) if (flags & (1 << bit)) bits.push(bit);
    for (var i = 0; i < bits.length; i++) { if (at + 1 >= b.length) return null; out.push({ id: b[at] | b[at + 1] << 8, bit: bits[i] }); at += 2; }
    return at === b.length ? out : null;
  }
  Game.prototype.supplySlotTypes = async function () {   // supply_slot_types.xml: id -> {type, categories}
    if (this.sst) return this.sst;
    var out = new Map();
    kids(child(await this.xml(ITEM_DEFS + 'common/supply_slot_types.xml'), 'slots')).forEach(function (n) {
      out.set(parseInt(text(n, 'id'), 10), { type: text(n, 'type'), categories: (text(n, 'categories') || '').split(/\s+/).filter(Boolean) });
    });
    return (this.sst = out);
  };
  /* OptionalDevice.defineActiveLevel: the device's slot (iterOptDevsWithSlots: the descriptor's optionalDevices zipped
     with the type's optional-device supply slots in order) - IMPROVED 1 when the slot's categories meet the device's,
     else REGULAR 0 (SupplySlotFilter.defineActiveValuesLevel); null where the slot is not known */
  function deviceLevels(devices, packed, supplySlots, types) {
    var opt = supplySlots.filter(function (id) { return types.has(id) && types.get(id).type === 'optionalDevice'; });
    return devices.map(function (dev, i) {
      var slot = types.get(opt[opt.length - 1 - packed[i].bit]);
      if (!slot || opt.length > 8) return null;
      return slot.categories.some(function (c) { return dev.categories.indexOf(c) >= 0; }) ? 1 : 0;
    });
  }
  var DEVICE_SCRIPTS = ['StaticOptionalDevice', 'UpgradedStaticDevice', 'RotationMechanisms', 'UpgradedRotationMechanisms', 'ExtraHealthReserve',
    'UpgradedExtraHealthReserve', 'LowNoiseTracks'];
  /* applyOptionalDevicesMiscAttrs, after the field modifications: each factor on a miscAttrs value the block carries,
     mul x * v, add x + v, by the value of the device's level (getActiveValue: values[level], else the last; dev.level of
     deviceLevels) - a device whose values differ by level and whose level is not known is refused */
  function applyDevices(d, devices) {
    var refused = [];
    (devices || []).forEach(function (dev) {
      dev.factors.forEach(function (f) {
        var m = /^miscAttrs\/(.+)$/.exec(f.attribute || ''), key = m && m[1];
        if (!key || !(key in d.misc)) return;
        if (DEVICE_SCRIPTS.indexOf(dev.script) < 0) { refused.push('optional device ' + dev.name + ' (' + dev.script + ')'); return; }
        var level = dev.level, v;
        if (level == null) { if (f.values.some(function (x) { return x !== f.values[0]; })) { refused.push('the level of optional device ' + dev.name); return; } level = 0; }
        v = level < f.values.length ? f.values[level] : f.values[f.values.length - 1];   // LevelsFactor.getActiveValue
        if (f.type === 'mul') d.misc[key] = d.misc[key] * v; else if (f.type === 'add') d.misc[key] = d.misc[key] + v; else refused.push('optional device ' + dev.name + ' ' + f.type);
      });
    });
    return refused;
  }

  // ---- a shooter of this battle: the descriptor with its extData (VehicleDescriptor.__init__) ----------------------
  /* ext (assemble.js arenaExt) -> {block, shells, pitchLimits} or null when it changes nothing; the battle modifiers
     change the type first (__initFromCompactDescr), the field modifications the descriptor after (__applyExternalData,
     __updateAttributes). The role slot changes no figure of the block (inference: installCustomRoleSlot sets the
     equipment slot's role). Throws naming what is not read. */
  function composeShooter(parts, ext, pp, devices) {
    ext = ext || {};
    var cds = (ext.progression || []).filter(function (x) { return x != null; }), refused = [];
    var mods = ext.modifiers && ext.modifiers.length ? ext.modifiers : null;
    if (!mods && !cds.some(Boolean) && !(devices && devices.length)) return null;
    function mode(m, siege, tree) {
      var d = descrView(m), fm;
      d.speedFactor = parts.speedFactor;
      if (mods) refused = refused.concat(applyBattle(d, mods));
      if (cds.some(Boolean)) {
        fm = fieldModifiers(pp, activeModifications(pp, cds, tree), siege);
        refused = refused.concat(applyDescr(d, fm.descr), applyMisc(d, fm.misc));
      }
      if (devices && devices.length) {
        // a role slot (extData customRoleSlotTypeId, 0 none: _updateSupplySlots tests it for truth) takes the first category-less optional-device slot
        // (_updateSupplySlots): the levels are not known then
        var devs = ext.slot ? devices.map(function (x) { return Object.assign({}, x, { level: null }); }) : devices;
        refused = refused.concat(applyDevices(d, devs));
      }
      return viewBack(m, d);
    }
    var a = mode(parts.def, false, parts.tree), block = copy(parts.block);
    block.aim = a.aim; block.gunDispersion = a.aim.dispersion;
    if (parts.siege) { var b = mode(parts.siege, true, parts.siege.tree || parts.tree); modeFieldsOf(block, a.aim, a.shells, b.aim, b.shells); }
    if (refused.length) throw new Error('not read from files: ' + Array.from(new Set(refused)).join(', '));
    return { block: block, shells: a.shells, pitchLimits: a.pitchLimits };
  }

  // ---- load: everything a battle's compact descriptors need, read once; then synchronous answers ---------------------
  async function versionOf(reader) {
    var t = await readText(reader, 'version.xml');
    return clientOf(t);
  }
  /* ext of assemble.js arenaExt: what of it changes the descriptor (VehicleDescr extData) - the field modifications
     (progression) and the battle modifiers, applied by composeShooter; the role slot changes no figure of the block */
  function extChanges(ext) { ext = ext || {}; return !!(ext.modifiers && ext.modifiers.length) || !!(ext.progression && ext.progression.some(Boolean)); }
  /* kept for callers of the earlier API: null - the field modifications and battle modifiers are applied (shooter) */
  function extRefusal() { return null; }
  async function load(reader, compacts, options) {
    options = options || {};
    var sources = options.sources || ['mod', 'game'], game = new Game(reader);
    var client = options.client ? clientOf(options.client) : await versionOf(reader);
    var mod = new Mod(reader, options.cfg || 'mods/configs/local.armor_inspector', client);
    var useMod = sources.indexOf('mod') >= 0, useGame = sources.indexOf('game') >= 0;
    var aims = useMod ? await mod.aims(options.battle) : null;
    var per = new Map(), models = new Map(), from = { statics: {}, gunInputs: {}, shooter: {}, model: {} }, errors = {};
    function count(kind, src) { from[kind][src] = (from[kind][src] || 0) + 1; }
    function fail(what, e) { errors[what] = e && e.message || String(e); }
    var list = Array.from(new Set(compacts || []));
    for (var i = 0; i < list.length; i++) {
      var c = list[i], o = { type: null, statics: null, inputs: null, block: null, shells: null, identity: null };
      per.set(c, o);
      try { o.type = await game.typeOf(c); } catch (e) { fail('type ' + c, e); continue; }
      try { o.identity = await game.identity(c); } catch (e) { fail('identity ' + c, e); }
      // statics: the mod's files keep only the parts' summed places, not the descriptor's own positions - game only
      if (useGame) try { o.statics = await game.statics(c); count('statics', 'game'); } catch (e) { fail('statics ' + c, e); }
      var inp = aims && aims.inputs && aims.inputs[c];
      if (inp && !inp.reason) { o.inputs = copy(inp); count('gunInputs', 'mod'); }
      else if (useGame) try { o.inputs = await game.aimInputs(c); count('gunInputs', 'game'); } catch (e) { fail('gunInputs ' + c, e); }
      var file = useMod ? await mod.vehicle(o.type, c) : null;
      if (useGame) try {   // the game's parts also where the mod's file gives the bare block: a battle's extData needs them
        var cfg = await game.config(c);
        o.parts = await game.shooterParts(c); o.unported = game.unported(cfg);
      } catch (e) { fail('shooter ' + c, e); }
      if (o.parts) try {   // the optional devices the compact descriptor packs (the mod's file block carries them already)
        var packed = packedDevices(c, o.parts.slots);
        if (packed === null) o.devicesError = 'a compact descriptor tail of an unknown shape';
        else if (packed.length) {
          var od = await game.optionalDevices(), devs = packed.map(function (x) { var dv = od.get(x.id); if (!dv) throw new Error('unknown optional device ' + x.id); return dv; });
          var levels = deviceLevels(devs, packed, o.parts.supplySlots, await game.supplySlotTypes());
          o.devices = devs.map(function (dv, i) { return Object.assign({}, dv, { level: levels[i] }); });
        }
      } catch (e) { o.devicesError = e.message; }
      if (file && file.shells) { o.block = fileBlock(file); o.shells = copy(file.shells); count('shooter', 'mod'); }
      else if (o.parts) { o.block = o.parts.block; o.shells = o.parts.def.shells; count('shooter', 'game'); }
      o.pitchLimits = o.statics ? o.statics.pitchLimits : o.inputs ? o.inputs.pitchLimits : null;
    }
    // the parts' collision models
    var resources = new Set();
    (options.resources || []).forEach(function (r) { resources.add(r); });
    for (var [c2, o2] of per) {   // the parts' resources: the type's XML names them whatever the source of the figures
      var st2 = o2.statics;
      if (!st2 && o2.type) try { st2 = await game.statics(c2); } catch (e) { st2 = null; }
      ((st2 && st2.parts) || []).forEach(function (p) { if (p.resource) resources.add(p.resource); });
    }
    for (var r of resources) {
      try {
        var made = null;
        if (useMod) {   // the content key (exporter.model_content_key), else the older key of this client's version text
          var h = await game.havokOf(r); if (h) made = await mod.model(await game.modelKey(h));
          if (!made && options.client) made = await mod.model(await sha256hex(new TextEncoder().encode(String(options.client).replace(/^\ufeff/, '').replace(/\r\n/g, '\n') + '\n' + r)));
          if (made) count('model', 'mod');
        }
        if (!made && useGame) { made = await game.model(r); count('model', 'game'); }
        if (made) models.set(r, made);
      } catch (e) { fail('model ' + r, e); }
    }
    var pp = null;
    if (useGame) try { pp = await game.postProgression(); } catch (e) { fail('post-progression', e); }
    function of(c) { var o = per.get(c); if (!o) throw new Error('compact descriptor not loaded: ' + c); return o; }
    function need(v, what) { if (v == null) throw new Error(what + ' unavailable'); return v; }
    return {
      client: {
        typeOf: function (c) { return need(of(c).type, 'vehicle type'); },
        identity: function (c) { return copy(need(of(c).identity, 'vehicle identity')); },
        shooter: function (c, ext) {
          var o = of(c), made = null, key = JSON.stringify(ext || {});
          if (extChanges(ext) || (o.parts && (o.devices || o.devicesError))) {
            if (!o.parts) throw new Error(o.block ? 'field modifications and battle modifiers need the game\'s files' : 'shooter descriptor unavailable');
            if (o.devicesError) throw new Error('optional devices: ' + o.devicesError);
            if (!pp && ext && ext.progression && ext.progression.some(Boolean)) throw new Error('field modifications are not read from files: post_progression unavailable');
            o.made = o.made || new Map();
            if (!o.made.has(key)) { try { o.made.set(key, composeShooter(o.parts, ext, pp, o.devices)); } catch (e) { o.made.set(key, e); } }
            made = o.made.get(key);
            if (made instanceof Error) throw made;
          }
          need(o.block, 'shooter descriptor');
          var shells = made ? made.shells : o.shells;
          return { block: copy(made ? made.block : o.block), shells: copy(shells), pitchLimits: made ? made.pitchLimits : o.pitchLimits,
            candidates: function (effectsIndex, slot) {
              var out = shells.filter(function (s) { return s.gunInstallation === (slot || 0) && s.effectsIndex === effectsIndex; }).map(function (s) {
                var x = copy(s); x.source = 'attacker descriptor matched by effectsIndex'; return x; });
              return out;
            } };
        },
        devices: function (c) {   // descr_devices: a compact descriptor with nothing after its components packs none
          var o = of(c), p = parseCompact(c, 1);
          if (p.bytes.length > p.end + 1) throw new Error('optional devices of a compact descriptor are not read from files');
          return { type: need(o.type, 'vehicle type'), devices: ['', '', ''] };
        }
      },
      statics: function (c) { return copy(need(of(c).statics, 'vehicle statics')); },
      gunInputs: function (c) { return copy(need(of(c).inputs, 'gun inputs')); },
      model: function (resource) { var m = models.get(resource); if (!m) throw new Error('Collision model not found in client'); return m; },
      unported: function (c) { return (of(c).unported || []).slice(); },
      from: from, errors: errors, version: client
    };
  }

  var api = { Packages: Packages, inflateRaw: inflateRaw, parseCompact: parseCompact, Game: Game, NATIONS: NATIONS, load: load, extRefusal: extRefusal,
    modifications: { activeModifications: activeModifications, fieldModifiers: fieldModifiers, composeShooter: composeShooter } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BattleVehicles = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
