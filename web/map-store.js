/* The shared file store of prepared maps (18.12.2026, outputs/shared-map-store-design-2026-12-18.md; the brief
   outputs/replays-shared-data-brief-2026-12-18.md section 3): what the map builder made (mapbuild.js + mapbuild9.js) kept
   as files under <game>/mods/configs/local.armor_inspector/mapstore/, so the game's own browser and an ordinary browser
   outside the game take each other's maps instead of building them again (IndexedDB is one browser's own).
     mapstore/packages.js       MapStore.packages({sig, client, at, maps, checked}): the packages' signature, written by the
                                  mod (map_raw.write_packages) - how the game's page checks freshness; the arenas that
                                  have a document; the signature under which the mod has checked every document
                                  (21.12, map_raw.check_steps: still the game's files -> marked with it, else deleted)
     mapstore/maps/<arena>.js   MapStore.arena(doc): ONE arena's document - its packs (id -> the product keys in it) and
                                  its variants ('<gameplay>' or '<gameplay>|chunks' -> the keys of the map's arena, fit,
                                  map, plant kind and per-resource products, the builder's version, the packages'
                                  signature and the recipe it was made under). Written LAST: a reader sees the previous
                                  document until the new one is complete.
     mapstore/packs/<id>.js     MapStore.pack(head, base64): products (JSON skeleton + their typed arrays, base64); id =
                                  crc32 + length of the text, so a pack never changes once written (written to a temporary
                                  name first, then renamed), the same content is the same file.
   A product's key already names its inputs (mapbuild.js MB.keys: the raw set's paths and zip crcs + the builder's version;
   mapbuild9.js per-resource keys 'kind|path|crc|...|RESV'), so a pack is reused by any map, mode or extent asking for
   that key; a variant is taken whole only when it is fresh: the same packages' signature, or (outside the game) every
   path it was made from still at its crc and the same terrain chunks (map_raw.recipe_matches, the same rule). Classic script: the page, a worker, node (tests). */
(function (root) {
  'use strict';
  var STORE_V = 1, DIR = 'mapstore', PACK_MAX = 24 << 20, TAG = '\u0001';
  var TYPES = { Int8Array: 1, Uint8Array: 1, Uint8ClampedArray: 1, Int16Array: 1, Uint16Array: 1, Int32Array: 1, Uint32Array: 1,
    Float32Array: 1, Float64Array: 1, BigInt64Array: 1, BigUint64Array: 1 };

  // ---- small pure helpers --------------------------------------------------------------------------------------------
  function fnv(s, h) { h = h == null ? 0x811c9dc5 : h; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
  function hex8(v) { return ('0000000' + (v >>> 0).toString(16)).slice(-8); }
  var crcT = null;
  function crc32(b) {
    if (!crcT) { crcT = new Int32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c; } }
    var crc = -1; for (var i = 0; i < b.length; i++) crc = crcT[(crc ^ b[i]) & 255] ^ (crc >>> 8); return (~crc) >>> 0;
  }
  function b64enc(b) {
    if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') return Buffer.from(b.buffer, b.byteOffset, b.length).toString('base64');
    var out = [];
    for (var i = 0; i < b.length; i += 0x7ffe) out.push(btoa(String.fromCharCode.apply(null, b.subarray(i, Math.min(b.length, i + 0x7ffe)))));
    return out.join('');   // 0x7ffe is a multiple of 3: every piece is whole base64
  }
  function b64dec(s) {
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') { var nb = Buffer.from(s, 'base64'); return new Uint8Array(nb.buffer, nb.byteOffset, nb.length); }
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function ascii(text) { return text.replace(/[\u007f-\uffff]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); }); }
  function utf8(text) { if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text); var b = Buffer.from(text, 'utf8'); return new Uint8Array(b.buffer, b.byteOffset, b.length); }
  function argOf(text) { return JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')'))); }

  // ---- products <-> a pack's text --------------------------------------------------------------------------------------
  /* the skeleton of a value: JSON with its binary parts replaced by [TAG, kind, offset, length] into one byte block */
  function skeleton(v, blk) {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (v === undefined) return [TAG, 'u'];
    if (typeof v === 'number') return isFinite(v) ? v : [TAG, 'n', String(v)];
    if (typeof v === 'bigint') return [TAG, 'i', String(v)];
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) {
      var kind = v instanceof ArrayBuffer ? 'ArrayBuffer' : v instanceof DataView ? 'DataView' : v.constructor.name;
      if (kind !== 'ArrayBuffer' && kind !== 'DataView' && !TYPES[kind]) throw new Error('map store: no way to keep a ' + kind);
      var bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      blk.n = (blk.n + 7) & ~7; var off = blk.n; blk.parts.push([off, bytes]); blk.n += bytes.length;
      return [TAG, kind, off, kind === 'ArrayBuffer' || kind === 'DataView' ? bytes.length : v.length];
    }
    if (Array.isArray(v)) return v.map(function (x) { return skeleton(x, blk); });
    if (typeof Map !== 'undefined' && v instanceof Map) return [TAG, 'm', Array.from(v).map(function (kv) { return [skeleton(kv[0], blk), skeleton(kv[1], blk)]; })];
    if (typeof Set !== 'undefined' && v instanceof Set) return [TAG, 's', Array.from(v).map(function (x) { return skeleton(x, blk); })];
    var o = {};
    Object.keys(v).forEach(function (k) { o[k] = skeleton(v[k], blk); });
    return o;
  }
  /* a value back from its skeleton; every binary part a copy of its own (never a view of the whole pack: a product kept
     later, an IndexedDB record made from it, holds only its own bytes) */
  function revive(s, buf) {
    if (s === null || typeof s !== 'object') return s;
    if (Array.isArray(s)) {
      if (s[0] === TAG) {
        var k = s[1];
        if (k === 'u') return undefined;
        if (k === 'n') return Number(s[2]);
        if (k === 'i') return BigInt(s[2]);
        if (k === 'm') return new Map(s[2].map(function (kv) { return [revive(kv[0], buf), revive(kv[1], buf)]; }));
        if (k === 's') return new Set(s[2].map(function (x) { return revive(x, buf); }));
        if (k === 'ArrayBuffer') return buf.slice(s[2], s[2] + s[3]);
        if (k === 'DataView') return new DataView(buf.slice(s[2], s[2] + s[3]));
        var C = root[k], n = s[3] * C.BYTES_PER_ELEMENT;
        return new C(buf.slice(s[2], s[2] + n));
      }
      return s.map(function (x) { return revive(x, buf); });
    }
    var o = {};
    Object.keys(s).forEach(function (key) { o[key] = revive(s[key], buf); });
    return o;
  }
  /* products [[key, value], ...] -> the pack's text as bytes */
  function packBytes(products) {
    var blk = { n: 0, parts: [] }, keys = [], skel = [];
    products.forEach(function (p) { keys.push(p[0]); skel.push(skeleton(p[1], blk)); });
    var data = new Uint8Array(blk.n);
    blk.parts.forEach(function (p) { data.set(p[1], p[0]); });
    return utf8('MapStore.pack(' + ascii(JSON.stringify({ v: STORE_V, keys: keys, skel: skel, bytes: data.length })) + ',"' + b64enc(data) + '");\n');
  }
  /* MapStore.pack's arguments -> {key: value} */
  function unpack(head, b64) {
    if (!head || head.v !== STORE_V) throw new Error('map store: a pack of another format');
    var data = b64dec(b64);
    if (data.length !== head.bytes) throw new Error('map store: a pack cut short');
    var buf = data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data.buffer : data.slice().buffer, out = {};
    head.keys.forEach(function (k, i) { out[k] = revive(head.skel[i], buf); });
    return out;
  }
  /* a pack's text (node, tests; the pages load packs as classic scripts) -> {key: value} */
  function parsePack(text) {
    var got = null;
    (new Function('MapStore', text))({ pack: function (h, b) { got = unpack(h, b); } });
    if (!got) throw new Error('map store: not a pack');
    return got;
  }

  // ---- the arena's document --------------------------------------------------------------------------------------------
  function variantKey(gameplay, extent) { return String(gameplay) + (extent === 'chunks' ? '|chunks' : ''); }
  function emptyDoc(arena) { return { v: STORE_V, arena: arena, gen: 0, packs: {}, variants: {} }; }
  function docText(doc) { return utf8('MapStore.arena(' + ascii(JSON.stringify(doc)) + ');\n'); }
  function parseDoc(text, arena) {
    try { var d = argOf(String(text)); return d && d.v === STORE_V && (!arena || d.arena === arena) ? d : null; } catch (e) { return null; }
  }
  /* key -> pack id of every product the document's packs hold */
  function locate(doc) {
    var at = new Map();
    Object.keys(doc && doc.packs || {}).forEach(function (id) { doc.packs[id].keys.forEach(function (k) { if (!at.has(k)) at.set(k, id); }); });
    return at;
  }
  /* the keys a variant needs to be taken whole */
  function wholeKeys(entry) { return [entry.keys.arena, entry.keys.map].concat(entry.keys.fit ? [entry.keys.fit] : [], entry.kinds || []); }
  function packName(id) { return 'packs/' + id + '.js'; }
  function docName(arena) { return 'maps/' + arena + '.js'; }

  /* the packages' signature: [[name, size, whole seconds], ...] in any order (map_raw.store_signature: the same text) */
  function signature(list) {
    var lines = (list || []).map(function (r) { return String(r[0]).toLowerCase() + ':' + r[1] + ':' + (r[2] == null ? '-' : r[2]); }).sort();
    if (!lines.length) return null;
    var t = lines.join('\n');
    return hex8(fnv(t)) + hex8(fnv(t, 0x1234567));
  }
  /* a recipe's '?chunks/<arena>' value: the terrain chunks among `paths` (map_raw.chunk_list, the same text) */
  function chunkList(paths) {
    return Array.from(new Set(paths.map(function (p) { return p.toLowerCase(); }))).filter(function (p) { return /^spaces\/[^\/]+\/[0-9a-f]{8}o\.cdata_processed$/.test(p); }).sort().join('|');
  }
  /* what a build was made from: [[path, crc or null], ...] - the raw manifest's files and resources (its zip crcs), its
     terrain chunks' list, and what was looked up besides (the mod's manifest.lookups, map-raw.js Packs.recipe: misses too) */
  function recipe(manifest, lookups) {
    var m = new Map();
    ((manifest && manifest.files) || []).forEach(function (f) { if (f.pkg && f.path) m.set(String(f.path).toLowerCase(), f.crc); });
    ((manifest && manifest.res) || []).forEach(function (r) { if (r.path) m.set(String(r.path).toLowerCase(), r.crc); });
    if (m.size && manifest.arena) m.set('?chunks/' + manifest.arena, chunkList(Array.from(m.keys())));
    [manifest && manifest.lookups || {}, lookups || {}].forEach(function (l) { Object.keys(l).forEach(function (p) { m.set(p, l[p]); }); });
    return Array.from(m).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  }
  /* is a variant fresh? ctx: {sig (the packages' signature now), find(path) -> crc | null, chunks(arena) -> names}
     -> {ok, how ('signature' | 'recipe'), why} */
  async function fresh(entry, ctx) {
    if (!entry) return { ok: false, why: 'not in the store' };
    if (ctx.sig && entry.sig && ctx.sig === entry.sig) return { ok: true, how: 'signature' };
    // a recipe is the arena's (doc.recipes, by id: variants made from the same files share one) or, older, its own
    var rec = typeof entry.recipe === 'string' ? (ctx.recipes || {})[entry.recipe] : entry.recipe;
    if (!ctx.find || !rec || !rec.length) return { ok: false, why: ctx.sig ? 'the packages changed' : 'no packages signature' };
    var changed = [], arena = entry.keys && String(entry.keys.arena).split('|')[1];
    // a recipe of before 21.12 made from the mod's raw set names its chunks one by one, not their list
    if (arena && !rec.some(function (r) { return r[0].indexOf('?chunks/') === 0; })) rec = rec.concat([['?chunks/' + arena, chunkList(rec.map(function (r) { return r[0]; }))]]);
    for (var i = 0; i < rec.length; i++) {
      var p = rec[i][0], want = rec[i][1], now;
      if (p.indexOf('?chunks/') === 0) { now = ctx.chunks ? chunkList(await ctx.chunks(p.slice(8))) : undefined; want = chunkList(String(want).split('|')); }
      else now = await ctx.find(p);
      if (now !== want) { changed.push(p); if (changed.length >= 8) break; }
    }
    return changed.length ? { ok: false, why: 'changed: ' + changed.join(', '), changed: changed } : { ok: true, how: 'recipe' };
  }

  /* is a variant in the store whole and fresh: doc, vk, ctx (fresh's), builder (MapBuild.VERSION), maxTexture ->
     {entry, how} or {why, stale}. `stale` (21.12, backlog 224): the variant whole and usable but not proven fresh by what
     ctx knows - the caller that learns the map's keys from the files of now takes it when they name it. Whole: every product it needs is in a pack (a variant is never taken in part - the browsers
     outside the game refused a whole raw set for one resource held back; here nothing is held back) */
  async function choose(doc, vk, ctx, builder, maxTexture) {
    var e = doc && doc.variants[vk];
    if (!e) return { why: doc ? 'no ' + vk : 'no map' };
    if (e.builder !== builder) return { why: 'another builder' };
    var at = locate(doc);
    if (wholeKeys(e).some(function (k) { return !at.has(k); })) return { why: 'incomplete' };
    if (e.atlas && maxTexture > 0 && (e.atlas[0] > maxTexture || e.atlas[1] > maxTexture)) return { why: 'atlas too large here' };
    var f = await fresh(e, Object.assign({}, ctx || {}, { recipes: doc.recipes || {} }));
    return f.ok ? { entry: e, how: f.how } : { why: f.why, stale: e };
  }
  /* the variant is in the store whole as published: its entry names this map key and every pack holding what it needs
     is there (exists(pack id) -> bool | Promise: outside the game the folder is asked; in the game the mod places a
     document only when every pack it names is there, so the document's presence is the proof) */
  async function confirm(doc, vk, mapKey, exists) {
    var e = doc && doc.variants[vk];
    if (!e || e.keys.map !== mapKey) return false;
    var at = locate(doc), ids = new Set();
    for (var k of wholeKeys(e)) { if (!at.has(k)) return false; ids.add(at.get(k)); }
    (e.res || []).forEach(function (k) { if (at.has(k)) ids.add(at.get(k)); });
    for (var id of ids) if (exists && !(await exists(id))) return false;
    return true;
  }
  /* the products the store now serves for a confirmed variant: the keys a page may drop from its own IndexedDB copy */
  function served(doc, vk, mapKey) {
    var e = doc && doc.variants[vk];
    if (!e || e.keys.map !== mapKey) return [];
    var at = locate(doc);
    return Array.from(new Set(wholeKeys(e).concat(e.res || []))).filter(function (k) { return at.has(k); });
  }
  /* a publication: the packs for the products the store lacks and the arena's document after them.
     doc: the document read just now (or null); products: [[key, value], ...] (those already in the store are left out);
     entry: the variant's record -> {files: [{name, bytes}] (the document LAST), doc, bytes, packs} */
  function publication(doc, arena, vk, entry, products) {
    doc = doc ? JSON.parse(JSON.stringify(doc)) : emptyDoc(arena);
    var at = locate(doc), files = [], group = [], size = 0, total = 0;
    function flush() {
      if (!group.length) return;
      var b = packBytes(group), id = hex8(crc32(b)) + b.length.toString(16);
      if (!doc.packs[id]) { files.push({ name: packName(id), bytes: b }); total += b.length; }
      doc.packs[id] = { keys: group.map(function (p) { return p[0]; }), size: b.length };
      group = []; size = 0;
    }
    // the products a whole hit reads (wholeKeys) in packs of their own, the per-resource ones (read only by a build)
    // in others: a hit never decodes what it does not use
    var whole = new Set(wholeKeys(entry)), first = products.filter(function (p) { return whole.has(p[0]); }), rest = products.filter(function (p) { return !whole.has(p[0]); });
    first.concat([null], rest).forEach(function (p) {
      if (p === null) { flush(); return; }
      if (at.has(p[0]) || p[1] == null) return;
      at.set(p[0], true);
      var n = approx(p[1]);
      if (group.length && size + n > PACK_MAX) flush();
      group.push(p); size += n;
    });
    flush();
    // one recipe an arena's files: variants made from the same files name it by id (the document stays small)
    entry = Object.assign({}, entry);
    if (Array.isArray(entry.recipe)) {
      var rt = JSON.stringify(entry.recipe), rid = 'r' + hex8(fnv(rt)) + hex8(fnv(rt, 0x1234567));
      doc.recipes = doc.recipes || {}; doc.recipes[rid] = entry.recipe; entry.recipe = rid;
    }
    doc.variants[vk] = entry; doc.gen = (doc.gen || 0) + 1;
    // 21.12 (backlog 221): a variant no page will take again leaves: another builder's, or one of the same extent made of
    // other files under other packages (the published one is of the files of now)
    Object.keys(doc.variants).forEach(function (k) {
      var v = doc.variants[k];
      if (v.builder !== entry.builder || (v.sig !== entry.sig && v.keys.arena !== entry.keys.arena && /\|chunks$/.test(k) === /\|chunks$/.test(vk))) delete doc.variants[k];
    });
    // a pack no variant needs any more leaves the document; the mod deletes such packs (page_upload.py sweep_packs) -
    // the pages never remove a store file
    var need = new Set();
    Object.keys(doc.variants).forEach(function (k) { var v = doc.variants[k]; wholeKeys(v).concat(v.res || []).forEach(function (x) { need.add(x); }); });
    Object.keys(doc.packs).forEach(function (id) { if (!doc.packs[id].keys.some(function (k) { return need.has(k); })) delete doc.packs[id]; });
    if (doc.recipes) {
      var used = new Set(Object.keys(doc.variants).map(function (k) { return doc.variants[k].recipe; }));
      Object.keys(doc.recipes).forEach(function (r) { if (!used.has(r)) delete doc.recipes[r]; });
    }
    var dt = docText(doc);
    files.push({ name: docName(arena), bytes: dt }); total += dt.length;
    return { files: files, doc: doc, bytes: total, packs: files.length - 1 };
  }
  /* 21.12 (backlog 224): the packages changed, the files of these maps did not (the caller found `arenaKey` - a digest of
     every input - under the packages of `sig`): every variant standing on it is marked made under `sig`, so the next
     opening takes it by the signature. A publication of the document alone */
  function refreshed(doc, arenaKey, sig) {
    doc = JSON.parse(JSON.stringify(doc)); doc.gen = (doc.gen || 0) + 1;
    Object.keys(doc.variants).forEach(function (k) { if (doc.variants[k].keys.arena === arenaKey) doc.variants[k].sig = sig; });
    var dt = docText(doc);
    return { files: [{ name: docName(doc.arena), bytes: dt }], doc: doc, bytes: dt.length, packs: 0 };
  }
  function approx(v) {
    if (!v || typeof v !== 'object') return 16;
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.byteLength;
    var n = 0; for (var k in v) n += approx(v[k]) + 8; return n;
  }

  // ---- the writers -----------------------------------------------------------------------------------------------------
  /* outside the game: the publication written through the game folder's handle (granted 'readwrite'). Only under
     mods/configs/local.armor_inspector/mapstore/: the folders down to the mod's own are only opened (never made), the
     store's are made when missing; every file through createWritable (the browser writes a temporary file and swaps it
     in on close: a reader never sees half of it). The document comes last. -> {files, bytes, ms} */
  async function publishTo(top, pub, modDir) {
    var t0 = Date.now(), d = top, parts = String(modDir || 'mods/configs/local.armor_inspector').split('/');
    for (var i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i]);
    var store = await d.getDirectoryHandle(DIR, { create: true }), dirs = {}, bytes = 0;
    for (var j = 0; j < pub.files.length; j++) {
      var f = pub.files[j], segs = f.name.split('/'), at = store;
      if (!/^(packs\/[0-9a-f]{9,24}\.js|maps\/[0-9a-z_]{1,80}\.js)$/.test(f.name)) throw new Error('map store: not a store file name: ' + f.name);
      for (var k = 0; k < segs.length - 1; k++) at = dirs[segs[k]] || (dirs[segs[k]] = await at.getDirectoryHandle(segs[k], { create: true }));
      var fh = await at.getFileHandle(segs[segs.length - 1], { create: true }), w = await fh.createWritable();
      try { await w.write(f.bytes); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* gone */ } throw e; }
      bytes += f.bytes.length;
    }
    return { files: pub.files.length, bytes: bytes, ms: Date.now() - t0 };
  }
  /* in the game: the publication through the page -> mod upload channel (web/host.js upload, purpose 'mapstore'; the
     mod's page_upload.py puts each file in place by the name in its last line and the document only when every pack
     it names is there). One file after another. -> {files, bytes, chunks, ms, longestMs, states} */
  async function uploadTo(host, pub, opts) {
    var t0 = Date.now(), res = { files: 0, bytes: 0, chunks: 0, ms: 0, longestMs: 0, states: [] };
    for (var i = 0; i < pub.files.length; i++) {
      var f = pub.files[i], tail = utf8('/*mapstore:' + f.name + '*/\n'), b = new Uint8Array(f.bytes.length + tail.length);
      b.set(f.bytes, 0); b.set(tail, f.bytes.length);
      var r = await host.upload('mapstore', b, Object.assign({ chunkChars: 262144, statusWait: 0 }, opts || {}));
      res.files++; res.bytes += b.length; res.chunks += r.sentChunks || 0; res.states.push(r.state);
      if (r.ackMax != null) res.longestMs = Math.max(res.longestMs, r.ackMax);
      if (r.state === 'failed') { res.error = r.error || 'upload failed'; break; }
    }
    res.ms = Date.now() - t0;
    return res;
  }

  var api = { STORE_V: STORE_V, DIR: DIR, PACK_MAX: PACK_MAX, packBytes: packBytes, unpack: unpack, parsePack: parsePack, variantKey: variantKey,
    emptyDoc: emptyDoc, docText: docText, parseDoc: parseDoc, locate: locate, wholeKeys: wholeKeys, packName: packName, docName: docName,
    signature: signature, chunkList: chunkList, recipe: recipe, fresh: fresh, choose: choose, confirm: confirm, served: served, publication: publication, refreshed: refreshed, publishTo: publishTo, uploadTo: uploadTo, crc32: crc32, fnv: fnv };
  // a pack loaded as a classic script (importScripts / <script>) lands here: MapStore.loaded {key: value}
  api.loaded = {};
  api.pack = function (h, b) { var got = unpack(h, b); Object.keys(got).forEach(function (k) { api.loaded[k] = got[k]; }); };
  api.docs = {};
  api.arena = function (d) { if (d && d.arena) api.docs[d.arena] = d; };
  api.packagesInfo = null;
  api.packages = function (p) { api.packagesInfo = p; };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MapStore = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
