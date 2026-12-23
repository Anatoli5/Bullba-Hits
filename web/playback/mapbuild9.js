/* Bullba Hits' 3D replay player (BACKLOG 104), copied from the trial (work/map-playback/mapbuild9.js; the raw
   files now from the mod's map_raw.py); 19.11: plus the rocks (Rocks, the trial's objects_visual.py round 11). Round 9: the rest of the JS map builder - the map stands
   alone on the raw files the copy step wrote (rawcopy.py), with no prebuilt data/<map>.map.js.
   Loaded after mapbuild.js (worker and node). Stages, each named after the Python step it mirrors:
     space.bin  BWST strings, BSMI instances, BSMO models, SpTr plants, WGDE destructibles (spacebin.SpaceBin)
     statics    physical objects and their collision records (build.build_statics; havok: bodies, flags, triangle
                counts only - the collision meshes themselves are a comparison mode, not built here)
     visual     visual models: LOD chain, LOD by budget, BC1 atlas of the game's own blocks (objects_visual.build)
     plants     plant kinds (lowest 3D LOD, textures, hull, crown) and their placements (build.build_trees, plant_kind)
     lookup     the destruction lookup: WGDE member -> object record / plant group (build.build_map's lookup)
   Every parsed resource (a plant kind, a visual LOD, a texture, a havok file, destructibles.xml ...) is a product of
   its own keyed by resource path + zip CRC (opts.cache): built once, then found again by every map that uses it. */
(function (G) {
  'use strict';
  var MB = G.MapBuild, f = Math.fround, C = MB.counts;
  MB.VERSION = 'r9.12';   // r9.12 (22.12): a model's own visual; walls of tiles, two-sided groups, window glass (rec.runs); leaves 256 px; a finer level of the models near the camera (rec.fine); the edge of every map - models by their placed box, the giants round it in the backdrop, cut at the built box where it is not drawn (rec.near); the far land finer: more lines, its tiles' indices of 4 bits, normals and patterns (far.nrm, far.tiles), the far forest (farFlora), the map's fog numbers (arena.fog); the ground on the game's lattice with its holes and decals, its picture at 4096   // r9.11 (22.12): the cut-out of the objects' materials (alphaTestEnable: rec.cutAt, the atlas' cut tiles)   // r9.10 (29.11 after 1.43): the far relief coloured from the outland's own tile maps (arena.far.tex, far.ring.tex; mapbuild.js tileColour).  r9.9 (29.11, BACKLOG 148): the far relief (arena.far, the outland's near cascade; later the same day, still unbuilt so not bumped: its far cascade arena.far.ring, its holes, water rectangles at one level cut apart); the panorama's colour bands at sky.js HORIZON_V
  //   // r9.8 (29.11, BACKLOG 148): the arena's sky (arena.sky, the game's panorama) and extent; maps of extent 'chunks'
  //   // r9.7 (28.11, after 1.38): a structure's materials by module id and its carried modules (lookup.carry)   // r9.6 (28.11): plant kinds drawn with their render states' textures, no collision meshes (KIND_V 2)   // r9.5 (23.11, outputs/reopen-audit-2026-11-23.md D3): each visual record's vertex normals stored (rec.nrm)   // r9.2 (19.11): the rock shader's data (atlas.rocks, rec.rock); r9.3 (21.11): the map's scenarios (lookup.scenario); r9.4 (23.11): no impostor LODs, atlas tiles at one texel density
  var RESV = 'p3';   // version of the per-resource products (p2: a LOD's numeric material properties and uv2; p3 (23.11): textures from 512 px down)
  MB.RESV = RESV;   // the page names it with its digest of the products it holds (mapbuild-page.js heldDigest)
  // the plant kind product's own version, in its key ('kind|<path>|<crc>|<KIND_V>|<RESV>'; the mod's map_raw.py asks for
  // the same key to know whether to copy the .srt): 2 (28.11) - each draw call's texture from its render state, the
  // collision meshes left out (srtTextures). Only the kinds are built again; the other products stay.
  var KIND_V = 2;
  MB.KIND_V = KIND_V;
  var now = (typeof performance !== 'undefined') ? function () { return performance.now(); } : Date.now;
  var reset0 = MB.resetCounts;
  MB.resetCounts = function () { reset0(); C.cacheHit = {}; C.cacheBuilt = {}; C.resLoaded = 0; };
  MB.resetCounts();
  function once(kind, name) { var m = C.parsed[kind] || (C.parsed[kind] = {}); m[name] = (m[name] || 0) + 1; }
  function dvOf(u) { return new DataView(u.buffer, u.byteOffset, u.byteLength); }
  var td = new TextDecoder('utf-8'), latin = function (u) { var s = ''; for (var i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return s; };
  // Python's round(x, d): the correctly rounded decimal, ties (x = odd / 2^(d+1) exactly) to even
  function pyRound(x, d) {
    if (!isFinite(x)) return x;
    var t = x * Math.pow(2, d + 1);
    if (Number.isInteger(t) && Math.abs(t % 2) === 1) { var s = x * Math.pow(10, d), lo = Math.floor(s); return (lo % 2 === 0 ? lo : lo + 1) / Math.pow(10, d); }
    return Number(x.toFixed(d));
  }
  MB.pyRound = pyRound;
  function rhe(x) { var r = Math.round(x); if (r - x === 0.5 && r % 2) r -= 1; return r; }  // np.round: half to even
  // np.percentile(a float32, q) (linear): lerp in float32 with the weak Python float weight, as numpy 2 does
  function pct32(a, q) {
    var s = Float32Array.from(a).sort(), n = s.length, v = (n - 1) * (q / 100), i0 = Math.floor(v), i1 = Math.min(i0 + 1, n - 1), g = v - i0;
    var A = s[Math.max(0, Math.min(i0, n - 1))], B = s[i1], d = f(B - A);
    return g >= 0.5 ? f(B - f(d * f(1 - g))) : f(A + f(d * f(g)));
  }

  // ---------------------------------------------------------------- raw resources: loaded on first use
  MB.Raw.prototype.resIndex = function () {
    if (!this._res) { var m = {}; (this.manifest.res || []).forEach(function (e) { m[e.path] = e; }); this._res = m; }
    return this._res;
  };
  MB.Raw.prototype.resEntry = function (path) { return path ? this.resIndex()[path.toLowerCase()] || null : null; };
  // 19.11: the resources live in the arena's part scripts (e.name, e.part); one the page said it holds (its products in
  // IndexedDB) is listed `held` and not copied - needing its bytes after all is an error with heldMissing: MB.build then
  // asks for it (opts.more), and where it cannot the page asks for the map again, holding nothing back
  MB.Raw.prototype.res = function (path) {
    var e = this.resEntry(path); if (!e) return null;
    var name = e.name || 'res:' + e.path;
    if (!this.has(name)) {
      if (e.held) { var err = new Error('the map needs ' + e.path + ', held back as built before'); err.heldMissing = e.path; throw err; }
      this.loadRes(e); C.resLoaded++;
    }
    var u = this.get(name);
    // a LOD the builder only counts (map_raw.lod_info): the ranges it reads, laid into a zeroed buffer of the file's size
    if (e.sparse && u && u.length !== e.sourceSize) {
      var full = new Uint8Array(e.sourceSize), q = 0;
      e.sparse.forEach(function (r) { full.set(u.subarray(q, q + r[1]), r[0]); q += r[1]; });
      this.bytes[name] = u = full;
    }
    return u;
  };
  MB.needWhole = function (path) { var err = new Error('the map needs the whole ' + path + ', copied in part'); err.heldMissing = path; return err; };
  /* 21.12 (BACKLOG 225): what to ask for when the build needed `path`: it, and every other held resource the build has no
     product of - they would be asked for one after the other (a page that said it holds what it cannot read). A LOD's
     visual and primitives go together; one kept without its geometry (counted, never drawn) only when a LOD is asked for */
  MB.lacking = function (raw, cache, path) {
    var res = raw.manifest.res || [], held = {}, here = {}, lods = /\.(visual|primitives)_processed$/.test(path);
    res.forEach(function (e) { if (e.held) held[e.path] = true; });
    MB.productKeys(raw.manifest).forEach(function (k) {
      var w = k.split('|'), there = !!cache && cache.get(k) !== undefined;
      if (w[0] === 'geo') { if (lods && !there) here[w[1]] = false; } else here[w[1]] = here[w[1]] || there;
    });
    Object.keys(here).forEach(function (p) { if (/\.visual_processed$/.test(p)) { var q = primOf(raw, p.replace(/\.visual_processed$/, '')); here[q] = here[p] && here[q] !== false; } });
    return [path].concat(Object.keys(held).filter(function (p) { return p !== path && here[p] === false; }));
  };
  /* the set with `paths` whole (opts.more's answer): what was laid out of their pieces goes */
  MB.Raw.prototype.extend = function (manifest, paths) {
    var raw = this;
    paths.forEach(function (p) { var e = raw.resEntry(p), n = e && (e.name || 'res:' + e.path); if (e && e.sparse) { delete raw.bytes[n]; delete raw.b64[n]; } });
    this.manifest = manifest; this._res = null;
  };

  // ---------------------------------------------------------------- products keyed by resource path + CRC
  function Products(raw, cache) { this.raw = raw; this.cache = cache || { get: function () {}, put: function () {} }; this.memo = new Map(); }
  Products.prototype.key = function (type, path, extra) {
    var e = this.raw.resEntry(path); if (!e) return null;
    return type + '|' + e.path + '|' + e.crc + (extra != null ? '|' + extra : '') + '|' + RESV;
  };
  Products.prototype.get = function (type, path, extra, make) {
    var k = this.key(type, path, extra); if (!k) return null;
    if (this.memo.has(k)) return this.memo.get(k);
    var v = this.getOnce(type, k, path, make); this.memo.set(k, v); return v;
  };
  Products.prototype.getOnce = function (type, k, path, make) {
    var v = this.cache.get(k);
    if (v !== undefined) { C.cacheHit[type] = (C.cacheHit[type] || 0) + 1; return v; }
    v = make(this.raw.res(path));
    if (v === undefined) v = null;
    this.cache.put(k, v); C.cacheBuilt[type] = (C.cacheBuilt[type] || 0) + 1;
    return v;
  };
  // 22.12.2026: THE EDGE OF THE MAP. A model belongs to the map when its placed box meets the map's (not when its origin does): a
  // cliff whose middle lies beyond the ground still holds the trees on its ledges. And what the game stands round the map -
  // mountains, sea cliffs, the far forest's flat cards on them - is wanted wherever it lies (the backdrop, mapbuild9.js):
  // a placement over GIANT m corner to corner, one over BEYOND m wholly off the ground, one ending more than PASS m past it (where
  // the map's own drawing ends: far-relief.js PAD), any of the models of FOREST. The same in map-raw.js, map_raw.py (what is
  // copied: the models that can go there with textures up to the BACKDROP_ sizes) and mapbuild9.js (tests/test_far_forest.cjs)
  var GIANT = 400, BEYOND = 100, PASS = 200, FOREST = 'content/decor/hd_dec_uni_014_outtrees/';
  var BACKDROP_TEX = 1024, BACKDROP_ROCK = 256, BACKDROP_MASK = 1024, BACKDROP_OWN = 'content/outland/';
  // the placed box [x0, y0, z0, x1, y1, z1] of a model's own box b (six numbers) by the rows of t (16 numbers)
  function placedBox(b, t) {
    var o = [t[12], t[13], t[14], t[12], t[13], t[14]];
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) { var u = b[r] * t[r * 4 + c], v = b[3 + r] * t[r * 4 + c]; o[c] += Math.min(u, v); o[3 + c] += Math.max(u, v); }
    return o;
  }
  function boxSize(o) { return Math.sqrt((o[3] - o[0]) * (o[3] - o[0]) + (o[4] - o[1]) * (o[4] - o[1]) + (o[5] - o[2]) * (o[5] - o[2])); }
  function meetsBox(o, box) { return o[0] <= box[2] && o[3] >= box[0] && o[2] <= box[3] && o[5] >= box[1]; }
  // metres the placed box o runs past `box` [x0, z0, x1, z1], on its farthest side
  function pastBox(o, box) { return Math.max(box[0] - o[0], o[3] - box[2], box[1] - o[2], o[5] - box[3], 0); }
  function isForest(prim) { return (prim || '').toLowerCase().indexOf(FOREST) === 0; }
  // 22.12: several models can share one geometry file, each with a visual (materials) of its own: a visual's geometry is the
  // file it names (its entry's `prim`), and the name of the model of the object o = {k0, havok} is the one the collector found (manifest.own)
  function primOf(raw, vs) { var e = raw.resEntry(vs + '.visual_processed'); return e && e.prim || vs + '.primitives_processed'; }
  function ownStem(raw, o) { var own = (raw.manifest.own || {})[o.k0 + '|' + (o.havok || '')]; return own || String(o.k0).replace(/\.\w+$/, ''); }
  // every product key a manifest can need (the worker reads them from IndexedDB in one transaction before the build)
  MB.productKeys = function (man) {
    var out = [], byPath = {};
    (man.res || []).forEach(function (e) { byPath[e.path] = e; });
    function k(type, e, extra) { out.push(type + '|' + e.path + '|' + e.crc + (extra != null ? '|' + extra : '') + '|' + RESV); }
    (man.res || []).forEach(function (e) {
      var p = e.path;
      if (/\.model$/.test(p)) k('mdl', e);
      else if (/\.visual_processed$/.test(p)) { var pr = byPath[e.prim || p.replace(/\.visual_processed$/, '.primitives_processed')]; if (pr) { k('lod', e, pr.crc); k('geo', e, pr.crc); } }
      else if (/\.atlas_processed$/.test(p)) k('atl', e);
      else if (/\.dds$/.test(p)) { k('tex', e); k('ptex', e, LEAF_MAX); k('ptex', e, 64); if (p.indexOf(BACKDROP_OWN) === 0) k('tex', e, BACKDROP_TEX); }
      else if (/\.havok$/.test(p)) k('hav', e);
      else if (/\.srt$/.test(p)) k('kind', e, KIND_V);
      else if (/destructibles\.xml$/.test(p)) k('destr', e);
      else if (/bushes\.xml$/.test(p)) k('bush', e);
    });
    return out;
  };

  // ---------------------------------------------------------------- space.bin sections (spacebin.SpaceBin)
  function vec(dv, p) { var size = dv.getUint32(p, true), count = dv.getUint32(p + 4, true); return { size: size, count: count, at: p + 8, end: p + 8 + size * count }; }
  function strings(sec) {
    once('space.bin section', 'BWST');
    var dv = dvOf(sec), v = vec(dv, 0), base = v.end + 4, out = new Map();
    for (var i = 0; i < v.count; i++) {
      var q = v.at + i * v.size, h = dv.getUint32(q, true), off = dv.getUint32(q + 4, true), ln = dv.getUint32(q + 8, true);
      out.set(h, td.decode(sec.subarray(base + off, base + off + ln)));
    }
    return out;
  }
  function bsmi(sec) {
    once('space.bin section', 'BSMI');
    var dv = dvOf(sec), a = vec(dv, 0), b = vec(dv, a.end), c = vec(dv, b.end), d = vec(dv, c.end), n = a.count;
    var t = new Float32Array(n * 16), vis = new Uint32Array(n), model = new Uint32Array(n);
    for (var i = 0; i < n; i++) {
      for (var k = 0; k < 16; k++) t[i * 16 + k] = dv.getFloat32(a.at + i * a.size + 4 * k, true);
      vis[i] = dv.getUint32(c.at + i * c.size, true); model[i] = dv.getUint32(d.at + i * d.size, true);
    }
    return { n: n, t: t, vis: vis, model: model };
  }
  function bsmo(sec) {
    once('space.bin section', 'BSMO');
    var dv = dvOf(sec), p = vec(dv, 0).end; p = vec(dv, p).end;
    var b = vec(dv, p); p = b.end;
    for (var i = 0; i < 12; i++) p = vec(dv, p).end;
    var c = vec(dv, p), prim = new Uint32Array(b.count), hav = new Uint32Array(b.count), boxes = new Float32Array(b.count * 6);
    for (i = 0; i < b.count * 6; i++) boxes[i] = dv.getFloat32(b.at + Math.floor(i / 6) * b.size + 4 * (i % 6), true);   // each model's own box: lowest and highest corner
    for (i = 0; i < b.count; i++) { prim[i] = dv.getUint32(b.at + i * b.size + 24, true); hav[i] = dv.getUint32(c.at + i * c.size, true); }
    return { prim: prim, havok: hav, box: boxes };
  }
  function sptr(sec) {
    once('space.bin section', 'SpTr');
    var dv = dvOf(sec), v = vec(dv, 0), n = v.count, m = new Float32Array(n * 16), res = new Uint32Array(n), mask = new Uint32Array(n);
    for (var i = 0; i < n; i++) {
      var q = v.at + i * v.size;
      for (var k = 0; k < 16; k++) m[i * 16 + k] = dv.getFloat32(q + 4 * k, true);
      res[i] = dv.getUint32(q + 64, true); mask[i] = dv.getUint32(q + 76, true);
    }
    return { n: n, m: m, res: res, mask: mask };
  }
  function wgde(sec) {
    once('space.bin section', 'WGDE');
    var dv = dvOf(sec), a = vec(dv, 0), b = vec(dv, a.end), c = vec(dv, b.end), i;
    var chunks = new Uint32Array(a.count * 3), ranges = new Uint32Array(b.count * 2), inst = new Uint32Array(c.count);
    for (i = 0; i < a.count; i++) for (var k = 0; k < 3; k++) chunks[i * 3 + k] = dv.getUint32(a.at + i * a.size + 4 * k, true);
    for (i = 0; i < b.count; i++) { ranges[i * 2] = dv.getUint32(b.at + i * b.size, true); ranges[i * 2 + 1] = dv.getUint32(b.at + i * b.size + 4, true); }
    for (i = 0; i < c.count; i++) inst[i] = dv.getUint32(c.at + i * c.size, true);
    return { chunks: chunks, ranges: ranges, inst: inst };
  }
  // 21.11: the map's scenarios (the game's random events; map_raw.space_scenarios -> scenario.json): their standing and
  // ruin models become more BSMI rows - one input for every object -, each with its part, state and the replay's name
  // of its state entity. A ruin model is kept apart from the same model placed as an ordinary object (its own records:
  // drawn only once its whole-object bit is set, the code MOD_WHOLE_REMAINS on every vertex).
  function scenarioRows(raw, S) {
    if (!raw.has('scenario.json')) return;
    once('raw file', 'scenario.json');
    var sc = JSON.parse(td.decode(raw.get('scenario.json'))), list = sc.instances || [];
    if (!list.length) return;
    var I = S.bsmi, M = S.bsmo, n0 = I.n, m0 = M.prim.length, n = n0 + list.length;
    var t = new Float32Array(n * 16), vis = new Uint32Array(n), model = new Uint32Array(n), prim = new Uint32Array(m0 + list.length), hav = new Uint32Array(m0 + list.length);
    t.set(I.t); vis.set(I.vis); model.set(I.model); prim.set(M.prim); hav.set(M.havok);
    var byPath = new Map(), next = 1;
    function hashOf(path) {
      if (byPath.has(path)) return byPath.get(path);
      while (S.st.has(next)) next++;
      S.st.set(next, path); byPath.set(path, next); return next++;
    }
    list.forEach(function (it, j) {
      t.set(it.m, (n0 + j) * 16); vis[n0 + j] = it.mask >>> 0; model[n0 + j] = m0 + j;
      prim[m0 + j] = hashOf(it.prim); hav[m0 + j] = it.havok ? hashOf(it.havok) : 0;
    });
    S.bsmi = { n: n, t: t, vis: vis, model: model }; S.bsmo = { prim: prim, havok: hav, box: M.box };   // no boxes for these rows (physicalObjects)
    S.scen = { n0: n0, list: list };
  }
  function ruinRow(S, n) { return !!(S.scen && n >= S.scen.n0 && S.scen.list[n - S.scen.n0].state === 'ruin'); }
  // the parts of the scenarios for MB.destruction: per part the replay's names of its standing / ruin state entities and
  // the addresses to switch - [code, record, instance] with code 1 a collision record (its linked visual follows) and 2 a
  // visual record -, and the floor objects: the ordinary '*_scenario' objects standing inside the part's standing box
  // (they rest on its floors; the game breaks them with the destruction record when the part falls)
  function scenarioLookup(S, objs, col, vis) {
    if (!S.scen) return [];
    var keyOf = new Map(), parts = new Map(), out = [];
    objs.forEach(function (o, key) { o.bsmi.forEach(function (n) { keyOf.set(n, key); }); });
    S.scen.list.forEach(function (it, j) {
      var n = S.scen.n0 + j, key = keyOf.get(n); if (key === undefined) return;   // not in this gameplay or outside the box
      var p = parts.get(it.part);
      if (!p) { p = { part: it.part, normalNames: [], ruinNames: [], normal: [], ruin: [], floor: [], box: [Infinity, Infinity, -Infinity, -Infinity] }; parts.set(it.part, p); }
      var names = it.state === 'ruin' ? p.ruinNames : p.normalNames; if (names.indexOf(it.name) < 0) names.push(it.name);
      var c = col.bsmiObj.get(n), v = vis.index.get(key), to = it.state === 'ruin' ? p.ruin : p.normal;
      if (c) to.push(1, c[0], c[1]);
      if (v) {
        to.push(2, v[0], v[1]);
        if (it.state === 'normal') {   // the standing model's box in the map (its drawn LOD's local box through the placement)
          var r = vis.recs[v[0]], m = r.m, o = v[1] * 12;
          for (var q = 0; q < 8; q++) {
            var lx = r.pmin[0] + (q & 1 ? r.prange[0] : 0), ly = r.pmin[1] + (q & 2 ? r.prange[1] : 0), lz = r.pmin[2] + (q & 4 ? r.prange[2] : 0);
            var x = lx * m[o] + ly * m[o + 3] + lz * m[o + 6] + m[o + 9], z = lx * m[o + 2] + ly * m[o + 5] + lz * m[o + 8] + m[o + 11];
            p.box[0] = Math.min(p.box[0], x); p.box[1] = Math.min(p.box[1], z); p.box[2] = Math.max(p.box[2], x); p.box[3] = Math.max(p.box[3], z);
          }
        }
      }
    });
    parts.forEach(function (p) { out.push(p); });
    if (!out.length) return out;
    var I = S.bsmi;
    for (var n = 0; n < S.scen.n0; n++) {
      var c = col.bsmiObj.get(n); if (!c) continue;
      var path = S.st.get(S.bsmo.prim[I.model[n]]) || ''; if (path.toLowerCase().indexOf('_scenario.') < 0) continue;
      var x = I.t[n * 16 + 12], z = I.t[n * 16 + 14], best = null, bd = Infinity;
      out.forEach(function (p) {
        var b = p.box; if (!(b[0] - 0.5 <= x && x <= b[2] + 0.5 && b[1] - 0.5 <= z && z <= b[3] + 0.5)) return;
        var d = Math.hypot(x - (b[0] + b[2]) / 2, z - (b[1] + b[3]) / 2); if (d < bd) { bd = d; best = p; }
      });
      if (best) best.floor.push(1, c[0], c[1]);
    }
    out.forEach(function (p) { p.box = p.box.map(function (v) { return pyRound(v, 2); }); });
    return out;
  }
  MB.wgdeTable = function (W) {  // destr_probe.wgde: (chunk id, index) -> members
    var out = new Map();
    for (var i = 0; i < W.chunks.length / 3; i++) {
      var cid = W.chunks[i * 3], first = W.chunks[i * 3 + 1], count = W.chunks[i * 3 + 2];
      for (var j = 0; j < count; j++) { var a = W.ranges[(first + j) * 2], b = W.ranges[(first + j) * 2 + 1]; out.set(cid * 65536 + j, b === 0xffffffff ? [] : Array.prototype.slice.call(W.inst, a, b + 1)); }
    }
    return out;
  };

  // ---------------------------------------------------------------- destructibles.xml, bushes.xml (build.destructibles, bushes)
  var FIRST_MODULE_KIND = 73, MAX_MODULES = 23, MOD_WHOLE_REMAINS = -100, HELPER_MASK = 12, CAMERA_ONLY = 3;
  function destructibles(data) {
    var root = MB.packedXml(data, 'destructibles.xml'), out = {};
    [['trees', 'tree'], ['fallingAtoms', 'fallingAtom'], ['fragiles', 'fragile'], ['structures', 'structure']].forEach(function (sk) {
      var sec = root.find(sk[0]); if (!sec) return;
      sec.findall('entry').forEach(function (e) {
        var fn = (e.findtext('filename') || '').trim(); if (!fn) return;
        var mods = {};
        if (sk[1] === 'structure') {
          var parsed = [], me = e.find('modules');
          (me ? me.kids : []).forEach(function (m) { var name = (m.findtext('matName') || '').trim(), parts = name.split('_'); if (parts.length >= 3 && /^\d+$/.test(parts[2])) parsed.push([name, parseInt(parts[2], 10)]); });
          var ids = Array.from(new Set(parsed.map(function (x) { return x[1]; }))).sort(function (a, b) { return a - b; });
          parsed.forEach(function (x) { mods[x[0]] = FIRST_MODULE_KIND + ids.indexOf(x[1]); });
        }
        var dens = (e.findtext('density') || '').trim(), stem = fn.lastIndexOf('.') >= 0 ? fn.slice(0, fn.lastIndexOf('.')) : fn;
        out[stem.toLowerCase()] = { kind: sk[1], modules: mods, density: dens ? parseFloat(dens) : null };
      });
    });
    return out;
  }
  // 28.11 (the user's Prokhorovka battle of 28.11 19:53, docs/DEFECTS.md D-126): a structure's module and
  // material names are '<n|d>_<material word><level>_<id>[_<id>...]' (n_wood0_1_5, n_wood1_5, n_stone3_2): the first number
  // is the module the name belongs to, the numbers after it the modules it carries (a wall 'n_wood0_1_5' carries the
  // roof 'n_wood1_5'). The replay reports only the modules that took damage themselves: of the walls' carried roofs 153
  // never came (35 stored battles), so a carried module falls with any module that carries it. A visual material is the
  // module of its id even when its name is no module's matName (MiddleWoodShed: n_wood0_1, n_wood2_1, n_wood3_1 of the
  // module n_wood1_1). Names without a material word (n_0_7) or with an id no module has: none (drawn as the whole).
  function nameNumbers(name) {
    var t = name.split('_').slice(1);
    if (!t.length || !/[a-z]/i.test(t[0])) return null;
    var out = [];
    for (var i = 1; i < t.length; i++) { if (!/^\d+$/.test(t[i])) return null; out.push(parseInt(t[i], 10)); }
    return out.length ? out : null;
  }
  // a structure's modules ({matName: material kind}, the destructibles product) -> {byId: id -> module k, carry: [[k,
  // carried k, ...], ...]} (k = kind - FIRST_MODULE_KIND, the replay's module number)
  function structureModules(mods) {
    var byId = {}, carry = [];
    Object.keys(mods).forEach(function (n) { var x = nameNumbers(n); if (x) byId[x[0]] = mods[n] - FIRST_MODULE_KIND; });
    Object.keys(mods).forEach(function (n) {
      var x = nameNumbers(n); if (!x || x.length < 2) return;
      var cs = x.slice(1).map(function (id) { return byId[id]; }).filter(function (k) { return k != null && k !== byId[x[0]]; });
      if (cs.length) carry.push([byId[x[0]]].concat(cs));
    });
    carry.sort(function (a, b) { return a[0] - b[0]; });
    return { byId: byId, carry: carry };
  }
  MB.structureModules = structureModules;
  function bushNames(data) { var root = MB.packedXml(data, 'bushes.xml'); return root.kids.map(function (c) { return c.tag.toLowerCase(); }); }

  // ---------------------------------------------------------------- havok TAG0 (local_armor_inspector.havok, lazy structs)
  function TagFile(data) {
    this.d = data; this.dv = dvOf(data); this.sections = {}; this.cache = {};
    this.chunks(0, data.length);
    if (!this.sections.TAG0) throw new Error('Not a TAG0 file');
    this.ds = this.sections.DATA[0]; this.de = this.sections.DATA[1];
    this.parseTypes();
    var it = this.sections.ITEM; this.itemsAt = it[0]; this.itemsCount = (it[1] - it[0]) / 12;
  }
  TagFile.prototype.chunks = function (a, end) {
    while (a < end) {
      var word = this.dv.getUint32(a, false), size = word & 0x3fffffff, name = String.fromCharCode(this.d[a + 4], this.d[a + 5], this.d[a + 6], this.d[a + 7]);
      if (size < 8 || a + size > end) throw new Error('Invalid chunk size');
      this.sections[name] = [a + 8, a + size];
      if (!(word & 0x40000000)) this.chunks(a + 8, a + size);
      a += size;
    }
  };
  TagFile.prototype.packed = function () {
    var d = this.d, b = d[this.pos++];
    if (b < 0x80) return b;
    if (b < 0xc0) return ((b & 0x3f) << 8) | d[this.pos++];
    if (b < 0xe0) { var v = ((b & 0x1f) << 16) | (d[this.pos] << 8) | d[this.pos + 1]; this.pos += 2; return v; }
    if (b < 0xe8) { v = ((b & 7) << 24) | (d[this.pos] << 16) | (d[this.pos + 1] << 8) | d[this.pos + 2]; this.pos += 3; return v; }
    if (b === 0xe8) { v = this.dv.getUint32(this.pos, false); this.pos += 4; return v; }
    throw new Error('Unsupported packed integer');
  };
  TagFile.prototype.section = function (names) { for (var i = 0; i < names.length; i++) { var s = this.sections[names[i]]; if (s) { this.pos = s[0]; return s[1]; } } throw new Error('Missing ' + names.join('/')); };
  TagFile.prototype.strs = function (names) { var end = this.section(names), e = end; while (e > this.pos && this.d[e - 1] === 0xff) e--; return td.decode(this.d.subarray(this.pos, e)).split('\0'); };
  function HType() { this.name = ''; this.parent = null; this.flags = 0; this.sub = 0; this.pointer = null; this.size = 0; this.members = []; this._f = null; }
  HType.prototype.base = function () { return this.flags & 1 ? this : this.parent.base(); };
  HType.prototype.fields = function () {
    if (!this._f) { var all = [], t = this; var chain = []; while (t) { chain.unshift(t); t = t.parent; } chain.forEach(function (x) { all = all.concat(x.members); }); var m = {}; all.forEach(function (x) { m[x[0]] = [x[1], x[2]]; }); this._f = m; }
    return this._f;
  };
  TagFile.prototype.parseTypes = function () {
    var names = this.strs(['TST1', 'TSTR']); this.section(['TNA1', 'TNAM']);
    var n = this.packed(), types = this.types = [null], i, j;
    for (i = 1; i < n; i++) types.push(new HType());
    for (i = 1; i < n; i++) { types[i].name = names[this.packed()]; var k = this.packed(); for (j = 0; j < k; j++) { this.packed(); this.packed(); } }
    var fields = this.strs(['FST1', 'FSTR']), end = this.section(['TBDY', 'TBOD']);
    while (this.pos < end) {
      var ti = this.packed(); if (!ti) continue;
      var t = types[ti]; t.parent = types[this.packed()]; t.flags = this.packed();
      if (t.flags & 1) t.sub = this.packed();
      if (t.flags & 2 && (t.sub & 15) >= 6) t.pointer = types[this.packed()];
      if (t.flags & 4) this.packed();
      if (t.flags & 8) { t.size = this.packed(); this.packed(); }
      if (t.flags & 16) this.packed();
      if (t.flags & 32) { var c = this.packed() & 0xffff; for (j = 0; j < c; j++) { var nm = fields[this.packed()]; this.packed(); var off = this.packed(); t.members.push([nm, off, types[this.packed()]]); } }
      if (t.flags & 64) { c = this.packed(); for (j = 0; j < c; j++) { this.packed(); this.packed(); } }
      if (t.flags & 128) throw new Error('Unsupported type flags');
    }
  };
  function intCode(t) { var s = t.sub; return s & 0x2000 ? 1 : s & 0x4000 ? 2 : s & 0x8000 ? 4 : s & 0x10000 ? 8 : 0; }
  TagFile.prototype.scalarRead = function (t, off) {  // -> value of a plain int / float type, or undefined
    var kind = t.sub & 0x7f, dv = this.dv;
    if (kind === 2 || kind === 4) {
      var w = intCode(t), sg = t.sub & 0x200; if (!w) throw new Error('Unknown integer');
      var v = w === 1 ? (sg ? dv.getInt8(off) : dv.getUint8(off)) : w === 2 ? (sg ? dv.getInt16(off, true) : dv.getUint16(off, true)) : w === 4 ? (sg ? dv.getInt32(off, true) : dv.getUint32(off, true)) : dv.getUint32(off, true) + dv.getUint32(off + 4, true) * 4294967296;
      return kind === 2 ? !!v : v;
    }
    if (kind === 5) return t.size === 4 ? dv.getFloat32(off, true) : t.size === 8 ? dv.getFloat64(off, true) : null;
    return undefined;
  };
  TagFile.prototype.item = function (index) {
    if (!index) return [];
    if (this.cache[index]) return this.cache[index];
    if (index >= this.itemsCount) throw new Error('Invalid item index');
    var q = this.itemsAt + 12 * index, flag = this.dv.getUint32(q, true), offset = this.dv.getUint32(q + 4, true), count = this.dv.getUint32(q + 8, true);
    var t = this.types[flag & 0xffffff], b = t.base();
    if (count > 1000000 || offset + count * b.size > this.de - this.ds) throw new Error('Invalid item bounds');
    var start = this.ds + offset, out = [], kind = b.sub & 0x7f;
    this.cache[index] = out;
    for (var i = 0; i < count; i++) out.push(this.object(t, start + i * b.size));
    return out;
  };
  TagFile.prototype.object = function (original, offset) {
    var t = original.base(), kind = t.sub & 0x7f;
    if (kind === 2 || kind === 4 || kind === 5) return this.scalarRead(t, offset);
    if (kind === 3 || kind === 6 || kind === 8) {
      var values = this.item(this.dv.getUint32(offset, true));
      if (kind === 3) { var bytes = values.map(function (v) { return v & 255; }); while (bytes.length && bytes[bytes.length - 1] === 0) bytes.pop(); return td.decode(new Uint8Array(bytes)); }
      if (kind === 6) return values.length === 1 ? values[0] : null;
      return values;
    }
    if (kind === 7) return new HStruct(this, original, offset);
    if (kind === 0x28) { var out = [], pb = t.pointer.base().size; for (var i = 0; i < t.sub >> 8; i++) out.push(this.object(t.pointer, offset + i * pb)); return out; }
    if (kind === 0) return null;
    throw new Error('Unsupported subtype ' + kind + ' (' + original.name + ')');
  };
  function HStruct(tag, type, offset) { this._tag = tag; this._type = type; this._off = offset; this._v = { __type: type.name }; }
  HStruct.prototype.get = function (k) {
    if (!(k in this._v)) { var fm = this._type.fields()[k]; if (!fm) throw new Error('KeyError ' + k); this._v[k] = this._tag.object(fm[1], this._off + fm[0]); }
    return this._v[k];
  };
  HStruct.prototype.has = function (k) { return k in this._v || k in this._type.fields(); };
  // build.model_bodies with geometry.compressed_mesh reduced to what the default view needs: per body its variant,
  // name, collisionFlags and triangle count (the triangles themselves only feed the collision mode)
  function havokBodies(data, name) {
    once('havok', name);
    var root = new TagFile(data).item(1)[0], flags = {}, out = [];
    root.get('namedVariants').forEach(function (nv) {
      var bf = nv.get('variant').get('resourceHandles').filter(function (h) { return h.get('name') === 'HKBodyFlagsData'; })[0];
      if (!bf) return; bf = bf.get('variant');
      bf.get('flags_').forEach(function (fl) { var v; try { v = fl.get('collisionFlags'); } catch (e) { v = 0; } flags[fl.get('name')] = v || 0; });
    });
    root.get('namedVariants').forEach(function (nv) {
      var vname = (nv.has('name') ? nv.get('name') : '') || '';
      var sys = nv.get('variant').get('resourceHandles').filter(function (h) { return h.get('name') === 'Collision Physics Data'; })[0];
      if (!sys) return; sys = sys.get('variant');
      sys.get('bodyCinfos').forEach(function (body) {
        var shape = body.get('shape');
        if (shape.get('__type') !== 'hknpCompressedMeshShape') return;
        var tree = shape.get('data').get('meshTree'), prims = tree.get('primitives'), tris = 0;
        tree.get('sections').forEach(function (s) {
          var first = s.get('firstPrimitiveIndex'), np = s.get('numPrimitives');
          for (var q = first; q < first + np && q < prims.length; q++) {
            var ix = prims[q].get('indices'), a = ix[0], b = ix[1], c = ix[2], d = ix[3];
            var abc = a !== b && b !== c && a !== c, acd = a !== c && c !== d && a !== d;
            if (!(abc || acd)) continue;   // a padding primitive (0xDEADDEAD)
            if (abc) tris++;
            if (d !== c && acd) tris++;
          }
        });
        var bn = body.get('name'), fl = flags[bn];
        if (fl === undefined) { fl = flags[bn.replace(/^[sn]_/, '')]; if (fl === undefined) fl = 0; }
        out.push([vname, bn, fl, tris]);
      });
    });
    return out;
  }
  MB.havokBodies = havokBodies;
  MB.TagFile = TagFile;   // web/battle/vehicles.js reads the vehicles' collision files with it (17.12.2026)

  // ---------------------------------------------------------------- visual models (visual_model, objects_visual)
  function mdlOf(P, path) {
    return P.get('mdl', path, null, function (b) {
      var m = MB.packedXml(b, path), vis = (m.findtext('nodelessVisual') || m.findtext('nodefullVisual') || '').trim(), ext = (m.findtext('extent') || '').trim();
      return { vis: vis, ext: ext ? parseFloat(ext) : null, parent: (m.findtext('parent') || '').trim() };
    });
  }
  function lodChain(P, stem) {
    var out = [], seen = {};
    while (stem && !seen[stem.toLowerCase()]) {
      seen[stem.toLowerCase()] = 1;
      var m = mdlOf(P, stem + '.model'); if (!m) break;
      out.push([m.vis || stem, m.ext]); stem = m.parent;
    }
    return out;
  }
  function primBlocks(data) {
    var dv = dvOf(data), tsize = dv.getUint32(data.length - 4, true), p = data.length - 4 - tsize, pos = 4, out = {};
    while (p < data.length - 4) {
      var size = dv.getUint32(p, true), nlen = dv.getUint32(p + 20, true), name = latin(data.subarray(p + 24, p + 24 + nlen));
      p += 24 + ((nlen + 3) & ~3); out[name] = [pos, size]; pos += (size + 3) & ~3;
    }
    return out;
  }
  function cstr(u, a, n) { var e = a; while (e < a + n && u[e]) e++; return latin(u.subarray(a, e)); }
  function indexHead(data, pos) { var fmt = cstr(data, pos, 64), dv = dvOf(data), n = dv.getUint32(pos + 64, true), ng = dv.getUint32(pos + 68, true), w = fmt === 'list32' ? 4 : 2, gp = pos + 72 + n * w, g = []; for (var i = 0; i < ng; i++) g.push([dv.getUint32(gp + 16 * i, true), dv.getUint32(gp + 16 * i + 4, true)]); return { n: n, w: w, at: pos + 72, groups: g }; }
  function visualXml(data, path) {
    var v = MB.packedXml(data, path), out = [];
    v.findall('renderSet').forEach(function (rs) {
      rs.findall('geometry').forEach(function (g) {
        var groups = [];
        g.findall('primitiveGroup').forEach(function (pg) {
          var m = pg.find('material'), props = {};
          if (m) m.findall('property').forEach(function (pp) {
            var tex = pp.findtext('Texture');
            if (tex) props[(pp.text || '').trim()] = tex.trim();
            // 19.11 (visual_model.visual, round 11): numeric properties too ('#' + name -> the value's text)
            else pp.kids.forEach(function (ch) { if (ROCK_VALUE_TAGS.indexOf(ch.tag) >= 0) props['#' + (pp.text || '').trim()] = (ch.text || '').trim(); });
          });
          groups.push([parseInt((pg.text || '0').trim() || '0', 10), m ? (m.findtext('identifier') || '').trim() : '', props, m ? (m.findtext('fx') || '').trim() : '']);
        });
        out.push([(g.findtext('vertices') || '').trim(), (g.findtext('primitive') || '').trim(), groups]);
      });
    });
    return out;
  }
  // per visual LOD: its groups (material, textures, fx, triangle count) - the LOD choice needs no vertices
  function lodInfo(P, vs) {
    var pp = primOf(P.raw, vs), pe = P.raw.resEntry(pp);
    if (!P.raw.resEntry(vs + '.visual_processed') || !pe) return null;
    return P.get('lod', vs + '.visual_processed', pe.crc, function (vdata) {
      var vis = visualXml(vdata, vs + '.visual_processed'), data = P.raw.res(pp); once('primitives', vs);
      var bl = primBlocks(data), groups = [], sets = {};
      vis.forEach(function (r, ri) {
        if (!bl[r[0]] || !bl[r[1]]) return;
        // 19.11: the blocks that may hold the set's second texcoord stream (visual_model.second_uv's names)
        sets[ri] = [bl[r[0]], bl[r[1]], [r[0].split('vertices').join('uv2'), 'uv2', r[0] + '.uv2'].filter(function (nm) { return bl[nm]; }).map(function (nm) { return bl[nm]; })];
        var ih = indexHead(data, bl[r[1]][0]);
        r[2].forEach(function (g) {
          if (g[0] >= ih.groups.length) return;
          var first = ih.groups[g[0]][0], np = ih.groups[g[0]][1], len = Math.max(0, Math.min(ih.n, first + np * 3) - first);
          groups.push({ rs: ri, gi: g[0], material: g[1], tex: g[2], fx: g[3], ntri: Math.floor(len / 3) });
        });
      });
      return { groups: groups, sets: sets };
    });
  }
  // the geometry of a LOD actually drawn (visual_model.geometry): per render set positions / texcoords, per group
  // triangles; the visual's XML and the block table come from the LOD's product (not parsed again)
  function lodGeometry(P, vs) {
    var pp = primOf(P.raw, vs), pe = P.raw.resEntry(pp), info = lodInfo(P, vs);
    return P.get('geo', vs + '.visual_processed', pe.crc, function () {
      if (pe.sparse) throw MB.needWhole(pe.path);   // the mod judged this LOD never drawn: never draw it from zeros
      var data = P.raw.res(pp), dv = dvOf(data); once('primitives geometry', vs);
      var sets = {}, heads = {};
      info.groups.forEach(function (g) {
        var ri = g.rs; if (sets[ri]) return;
        var vb = info.sets[ri][0], pos = vb[0], size = vb[1], fmt, n, start;
        if (data[pos] === 0x42 && data[pos + 1] === 0x50 && data[pos + 2] === 0x56 && data[pos + 3] === 0x54) { fmt = cstr(data, pos + 68, 64); n = dv.getUint32(pos + 132, true); start = pos + 136; }
        else { fmt = cstr(data, pos, 64); n = dv.getUint32(pos + 64, true); start = pos + 68; }
        var stride = Math.floor((pos + size - start) / Math.max(1, n)), P3 = new Float32Array(n * 3), UV = null;
        for (var i = 0; i < n; i++) for (var k = 0; k < 3; k++) P3[i * 3 + k] = dv.getFloat32(start + i * stride + 4 * k, true);
        if (fmt.split('/').pop().indexOf('xyznuv') === 0) { UV = new Float32Array(n * 2); for (i = 0; i < n; i++) { UV[i * 2] = dv.getFloat32(start + i * stride + 16, true); UV[i * 2 + 1] = dv.getFloat32(start + i * stride + 20, true); } }
        sets[ri] = { pos: P3, uv: UV, n: n, uv2: secondUv(data, dv, info.sets[ri][2] || [], n) };
        heads[ri] = indexHead(data, info.sets[ri][1][0]);
      });
      var tris = info.groups.map(function (g) {
        var ih = heads[g.rs], first = ih.groups[g.gi][0], np = ih.groups[g.gi][1], end = Math.min(ih.n, first + np * 3), t = new Uint32Array(Math.max(0, end - first));
        for (var q = first; q < end; q++) t[q - first] = ih.w === 4 ? dv.getUint32(ih.at + q * 4, true) : dv.getUint16(ih.at + q * 2, true);
        return { rs: g.rs, tri: t };
      });
      return { sets: sets, tris: tris };
    });
  }
  function atlasFirstTile(P, path) {
    var ap = path.slice(0, path.lastIndexOf('.')) + '.atlas_processed';
    if (P.raw.resEntry(ap)) {
      return P.get('atl', ap, null, function (data) {
        var s = latin(data), i = s.indexOf('content/'); if (i < 0) return { tile: null };
        var name = s.slice(i, s.indexOf('\0', i)); name = name.slice(0, name.lastIndexOf('.')) + '.dds';
        var k = name.lastIndexOf('/'), cands = [name, name.slice(0, k) + '/dds/' + name.slice(k + 1)];
        for (var c = 0; c < 2; c++) if (P.raw.resEntry(cands[c])) return { tile: cands[c] };
        return { tile: null };
      }).tile;
    }
    return /\.dds$/i.test(path) && P.raw.resEntry(path) ? path : null;
  }
  function textureOf(P, g) {
    var t = g.tex;
    if ('diffuseMap' in t) return t.diffuseMap;
    if ('albedoHeightTile0' in t) return t.albedoHeightTile0;
    if ('atlasAlbedoHeight' in t) return atlasFirstTile(P, t.atlasAlbedoHeight);
    return t.diffuseMap2 || null;
  }
  // DDS colour blocks (dds._bc1_colors palette, alpha of BC1 / BC3 / BC2 as dds.decode)
  function ddsHead(data) {
    if (!(data[0] === 0x44 && data[1] === 0x44 && data[2] === 0x53 && data[3] === 0x20)) return null;
    var dv = dvOf(data), h = dv.getUint32(12, true), w = dv.getUint32(16, true), mips = Math.max(1, dv.getUint32(28, true)), pf = dv.getUint32(80, true);
    var four = String.fromCharCode(data[84], data[85], data[86], data[87]), p = 128, fmt = null;
    if (four === 'DX10') { fmt = dv.getUint32(128, true); p += 20; }
    return { w: w, h: h, mips: mips, pf: pf, four: four, fmt: fmt, p: p };
  }
  // dds.bc1_levels source: every level from the copied slice (first <= 128 px) as BC1 blocks (BC3 colour half fixed)
  function texLevels(data, path) {
    once('dds', path);
    var H = ddsHead(data); if (!H) return null;
    var four = H.four === 'DX10' ? ({ 71: 'DXT1', 72: 'DXT1', 77: 'DXT5', 78: 'DXT5' })[H.fmt] : H.four, bs = four === 'DXT1' ? 8 : four === 'DXT5' ? 16 : 0;
    if (!bs) return null;
    var out = [], ww = H.w, hh = H.h, p = H.p;
    for (var l = 0; l < H.mips; l++) {
      var bw = Math.max(1, (ww + 3) >> 2), bh = Math.max(1, (hh + 3) >> 2), n = bw * bh, b = new Uint8Array(n * 8);
      for (var i = 0; i < n; i++) {
        var q = p + i * bs + (bs - 8), o = i * 8;
        for (var k = 0; k < 8; k++) b[o + k] = data[q + k];
        if (bs === 16) {  // dds._bc1_from_bc3_colour
          var c0 = b[o] | b[o + 1] << 8, c1 = b[o + 2] | b[o + 3] << 8;
          if (c0 < c1) {
            var t0 = b[o], t1 = b[o + 1]; b[o] = b[o + 2]; b[o + 1] = b[o + 3]; b[o + 2] = t0; b[o + 3] = t1;
            var v = ((b[o + 4] | b[o + 5] << 8 | b[o + 6] << 16 | b[o + 7] << 24) ^ 0x55555555) >>> 0;
            b[o + 4] = v & 255; b[o + 5] = v >>> 8 & 255; b[o + 6] = v >>> 16 & 255; b[o + 7] = v >>> 24;
          } else if (c0 === c1) { b[o + 4] = b[o + 5] = b[o + 6] = b[o + 7] = 0; }
        }
      }
      out.push({ size: Math.max(ww, hh), w: Math.max(1, ww), h: Math.max(1, hh), bw: bw, bh: bh, b: b });
      p += n * bs; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1);
    }
    return out;
  }
  function pal(c0, c1, P) {
    P[0] = (c0 >> 11 & 31) * 255 / 31; P[1] = (c0 >> 5 & 63) * 255 / 63; P[2] = (c0 & 31) * 255 / 31;
    P[3] = (c1 >> 11 & 31) * 255 / 31; P[4] = (c1 >> 5 & 63) * 255 / 63; P[5] = (c1 & 31) * 255 / 31;
    var four = c0 > c1;
    for (var j = 0; j < 3; j++) { P[6 + j] = four ? (2 * P[j] + P[3 + j]) / 3 : (P[j] + P[3 + j]) / 2; P[9 + j] = four ? (P[j] + 2 * P[3 + j]) / 3 : 0; }
    return four;
  }
  function solidBlock(rgb) {  // dds.solid_block
    var r = rhe(rgb[0]), g = rhe(rgb[1]), b = rhe(rgb[2]);
    var c = (Math.min(31, Math.floor(r * 31 / 255)) << 11) | (Math.min(63, Math.floor(g * 63 / 255)) << 5) | Math.min(31, Math.floor(b * 31 / 255)), c1 = Math.max(0, c - 1);
    return new Uint8Array([c & 255, c >> 8, c1 & 255, c1 >> 8, 0, 0, 0, 0]);
  }
  function bc1Levels(L, size, nlevels) {  // dds.bc1_levels on the stored levels
    var out = [];
    for (var l = 0; l < L.length && out.length < nlevels; l++) if (L[l].size <= size || l === L.length - 1) out.push(L[l]);
    while (out.length < nlevels) {
      var last = out[out.length - 1], P = new Float64Array(12), s = [0, 0, 0], n = 0;
      for (var i = 0; i < last.b.length; i += 8) {
        pal(last.b[i] | last.b[i + 1] << 8, last.b[i + 2] | last.b[i + 3] << 8, P);
        var bits = (last.b[i + 4] | last.b[i + 5] << 8 | last.b[i + 6] << 16 | last.b[i + 7] << 24) >>> 0;
        for (var t = 0; t < 16; t++) { var ci = (bits >>> (2 * t)) & 3; s[0] += P[ci * 3]; s[1] += P[ci * 3 + 1]; s[2] += P[ci * 3 + 2]; n++; }
      }
      out.push({ w: Math.max(1, last.w >> 1), h: Math.max(1, last.h >> 1), bw: 1, bh: 1, b: solidBlock([s[0] / n, s[1] / n, s[2] / n]) });
    }
    return out;
  }
  // ---------------------------------------------------------------- 19.11: rocks (objects_visual.py round 11, Rocks)
  // The game's PBS_tiled_atlas_global (rocks, cliffs): three tiles of the albedo-height atlas at the tile scale (uv1),
  // mixed by the model's blend mask (uv2), tints, dirt, the global texture (the trial's objects_visual.py comment has
  // the formula). The page gets every texture as a layer of one DXT5 array (ROCK_SIZE px, the game's own blocks copied
  // at that mip; the mod's map_raw.py copies each texture from that level down) and per material 8 vec4s.
  // 22.12: and PBS_tiled, PBS_tiled_global (walls, floors, cliffs of tiles) by the same shader: the game mixes them alike (its
  // shaders read, docs/KNOWLEDGE.md) - each tile a texture of its own at uv1, the blend mask a whole texture at uv2; PBS_tiled_global has a
  // tile scale and a global texture, no tints, and a colour texture that shifts the hue (Rocks.material).
  // The masks, global and colour textures are layers of a second array, ROCK_MASK px: they lie over tens of metres of a house (in a backdrop
  // of such cliffs alone BACKDROP_TILED px, not BACKDROP_MASK: many of theirs are no larger; beside the other kind's mountains such a
  // piece keeps the atlas look).
  var ROCK_VALUE_TAGS = ['Vector4', 'Float', 'Int', 'Bool'];
  var ROCK_FX = 'pbs_tiled_atlas_global', TILED_FX = /\/pbs_tiled(_global)?\.fx$/i, ROCK_SIZE = 128, ROCK_MASK = 256, BACKDROP_TILED = 512, ROCK_MIN = 4;
  var ROCK_DEFAULTS = { g_atlasSizes: [2, 2, 8, 1], g_tileUVScale: [1, 1, 0, 0], g_atlasIndexes: [0, 0, 0, 0],
    g_tile0Tint: [1, 1, 1, 1], g_tile1Tint: [1, 1, 1, 1], g_tile2Tint: [1, 1, 1, 1], g_dirtColor: [0.47, 0.43, 0.38, 1],
    g_dirtColorParams: [0.1, 0, 0, 0], g_tintParams: [0, 0, 0, 0] };
  // visual_model.second_uv: block 'uv2' ('BPVS', 'set3/uv2pc': n x 2 f32) of a vertex block of n vertices, or null
  function secondUv(data, dv, blocks, n) {
    for (var c = 0; c < blocks.length; c++) {
      var pos = blocks[c][0], size = blocks[c][1];
      if (!(data[pos] === 0x42 && data[pos + 1] === 0x50 && data[pos + 2] === 0x56 && data[pos + 3] === 0x53)) continue;
      var cnt = dv.getUint32(pos + 132, true);
      if (cnt !== n || size - 136 < n * 8) continue;
      var out = new Float32Array(n * 2);
      for (var i = 0; i < n * 2; i++) out[i] = dv.getFloat32(pos + 136 + 4 * i, true);
      return out;
    }
    return null;
  }
  function rockHead(data) {  // objects_visual._dds_head
    if (!data || !(data[0] === 0x44 && data[1] === 0x44 && data[2] === 0x53 && data[3] === 0x20)) return null;
    var dv = dvOf(data), h = dv.getUint32(12, true), w = dv.getUint32(16, true), mips = Math.max(1, dv.getUint32(28, true));
    var four = String.fromCharCode(data[84], data[85], data[86], data[87]), p = 128;
    if (four === 'DX10') { four = ({ 71: 'DXT1', 72: 'DXT1', 77: 'DXT5', 78: 'DXT5' })[dv.getUint32(128, true)]; p += 20; }
    var bs = four === 'DXT1' ? 8 : four === 'DXT5' ? 16 : 0;
    return bs ? { w: w, h: h, mips: mips, p: p, bs: bs } : null;
  }
  // objects_visual.dxt5_region: DXT5 blocks of the square region (x0, y0, cw, ch) at the mip where it is `size` px and
  // the levels below down to ROCK_MIN px ([Uint8Array per level]) or null; DXT1 blocks get an opaque alpha block
  function dxt5Region(data, x0, y0, cw, ch, size) {
    size = size || ROCK_SIZE;
    var hd = rockHead(data);
    if (!hd || cw !== ch || cw < size) return null;
    var bs = hd.bs, p = hd.p, ww = hd.w, hh = hd.h, out = [];
    for (var l = 0; l < hd.mips; l++) {
      var bw = Math.max(1, (ww + 3) >> 2), bh = Math.max(1, (hh + 3) >> 2), n = bw * bh, rw = cw >> l;
      if (size >= rw && rw >= ROCK_MIN) {
        if (rw !== size && !out.length) return null;
        var rx = x0 >> l, ry = y0 >> l;
        if (rx % 4 || ry % 4 || rw % 4) return null;
        if (p + n * bs > data.length) return null;
        var nb = rw >> 2, bx = rx >> 2, by = ry >> 2;
        if (by + nb > bh || bx + nb > bw) return null;   // the region's shape check (numpy slicing clips)
        var o = new Uint8Array(nb * nb * 16), k = 0;
        for (var r = 0; r < nb; r++) for (var c = 0; c < nb; c++) {
          var src = p + ((by + r) * bw + bx + c) * bs;
          if (bs === 8) { o[k] = 255; o[k + 1] = 255; o.set(data.subarray(src, src + 8), k + 8); }
          else o.set(data.subarray(src, src + 16), k);
          k += 16;
        }
        out.push(o);
      }
      p += n * bs; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1);
    }
    var want = 0; for (var s_ = size; s_ >= ROCK_MIN; s_ >>= 1) want++;
    return out.length === want ? out : null;
  }
  function rockVec(props, name) {  // objects_visual._vec
    var v = props['#' + name], d = ROCK_DEFAULTS[name];
    if (v == null) return d.slice();
    var t = String(v).split(/\s+/).filter(Boolean), fv = t.map(Number);
    if (fv.some(function (x) { return isNaN(x); })) return d.slice();
    return fv.concat(d.slice(fv.length));
  }
  function ddsOf(P, path) {  // objects_visual._dds_of
    if (!path) return null;
    var i = path.lastIndexOf('.'), base = i >= 0 ? path.slice(0, i) : path, k = base.lastIndexOf('/');
    var cands = [base + '.dds'].concat(k >= 0 ? [base.slice(0, k) + '/dds/' + base.slice(k + 1) + '.dds'] : []);
    for (var c = 0; c < cands.length; c++) if (P.raw.resEntry(cands[c])) return cands[c];
    return null;
  }
  // objects_visual.atlas_tiles: ['tiles', Map(rect key -> {rect, dds})] for an '.atlas', ['dds', path] for a texture, or null
  function rockAtlasTiles(P, memo, path) {
    if (memo.has(path)) return memo.get(path);
    var out = null;
    if (/\.atlas$/i.test(path)) {
      var data = P.raw.res(path.slice(0, path.lastIndexOf('.')) + '.atlas_processed');
      if (data && data.length > 16) {
        var dv = dvOf(data), W = dv.getUint32(4, true), H = dv.getUint32(8, true), tiles = new Map(), p = 16;
        while (p + 16 < data.length) {
          var x0 = dv.getUint32(p, true), x1 = dv.getUint32(p + 4, true), y0 = dv.getUint32(p + 8, true), y1 = dv.getUint32(p + 12, true); p += 16;
          var e = data.indexOf(0, p); if (e < 0) break;
          var name = latin(data.subarray(p, e)); p = e + 1;
          var dd = ddsOf(P, name);
          if (dd && x1 > x0) tiles.set([x0, x1, y0, y1, W, H].join(','), { r: [x0, x1, y0, y1, W, H], dds: dd });
        }
        out = tiles.size ? ['tiles', tiles] : null;
      }
    } else if (path) {
      var d2 = ddsOf(P, path);
      out = d2 ? ['dds', d2] : null;
    }
    memo.set(path, out);
    return out;
  }
  // 22.12: `size`, `mask`: the tiles' and the dirt's layers at `size` px, the blend masks and global textures in an array of their own at
  // `mask` px (the page's uRockBig): one of their texels covers metres of a mountain in the backdrop, a brick or two of a house
  function Rocks(P, size, mask) {
    this.size = size || ROCK_SIZE; this.big = mask ? new Rocks(P, mask) : null;
    this.P = P; this.layers = new Map(); this.keys = []; this.mats = new Map(); this.same = new Map(); this.vecs = []; this.stats = {}; this.atlases = new Map();
  }
  Rocks.prototype.stat = function (k) { this.stats[k] = (this.stats[k] || 0) + 1; };
  Rocks.prototype.layer = function (key, fn) {
    if (!this.layers.has(key)) {
      var lv = fn();
      if (lv == null) { this.stat('layers unreadable'); return -1; }
      this.layers.set(key, lv); this.keys.push(key);
    }
    return this.keys.indexOf(key);
  };
  Rocks.prototype.full = function (path) {
    var P = this.P, size = this.size;
    return this.layer(JSON.stringify(['full', path.toLowerCase()]), function () {
      var data = P.raw.res(path), hd = rockHead(data);
      return hd ? dxt5Region(data, 0, 0, hd.w, hd.h, size) : null;
    });
  };
  Rocks.prototype.cell = function (path, cols, rows, i) {
    var P = this.P, size = this.size;
    return this.layer(JSON.stringify(['cell', path.toLowerCase(), cols, rows, i]), function () {
      var data = P.raw.res(path), hd = rockHead(data);
      if (!hd) return null;
      var cw = Math.floor(hd.w / cols), ch = Math.floor(hd.h / rows);
      return dxt5Region(data, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch, size);
    });
  };
  Rocks.prototype.push = function (key, v) {   // equal numbers: one material
    v = v.map(function (x) { return pyRound(x, 5); });
    var same = JSON.stringify(v), at = this.same.get(same);
    if (at === undefined) { at = this.vecs.length; this.vecs.push(v); this.same.set(same, at); }
    this.mats.set(key, at);
    return at;
  };
  // a material's 8 vec4 (ROCK_FLOATS; the page's withRock): its layers t0 t1 t2 dirt | blend, global, tile scale | tint0, inset | tint1, dirt
  // strength | tint2, dirtColor.x | the tints' alphas (they weigh the heights), the colour layer | how much of each tile the colour texture
  // shades, 1: by its brightness | how much of each takes its hue, `raw`; a layer of -1: none.
  // raw 1: tints, global and colour textures multiply the stored values, as in the game (its lighting raises the result to a power);
  // 0, the rocks: the linear ones, as the page has drawn them since 19.11
  function rockNumbers(t, layers, inset, scale, tinted, colour, raw) {
    var one = [1, 1, 1, 1], T = ['g_tile0Tint', 'g_tile1Tint', 'g_tile2Tint'].map(function (n) { return tinted ? rockVec(t, n) : one; }), dc = rockVec(t, 'g_dirtColor');
    var s = rockVec(t, 'g_dirtColorParams'), h = tinted ? [0, 0, 0, 0] : rockVec(t, 'g_tintParams'), on = colour >= 0;
    return [layers[0], layers[1], layers[2], layers[3], layers[4], layers[5], scale[0], scale[1], T[0][0], T[0][1], T[0][2], inset, T[1][0], T[1][1], T[1][2], dc[3], T[2][0], T[2][1], T[2][2], dc[0],
      T[0][3], T[1][3], T[2][3], on ? colour : -1, on ? s[1] : 0, on ? s[2] : 0, on ? s[3] : 0, tinted ? 0 : 1, on ? h[1] : 0, on ? h[2] : 0, on ? h[3] : 0, raw];
  }
  // a material of PBS_tiled(_global) -> its index, or null (a texture not square, or smaller than the layers: the atlas look)
  Rocks.prototype.tiled = function (gr) {
    var t = gr.tex, P = this.P, M = this.big, world = /_global\.fx$/i.test(gr.fx), self = this;
    var key = JSON.stringify([gr.fx].concat(Object.keys(t).sort().map(function (k) { return [k, t[k]]; })));
    if (this.mats.has(key)) return this.mats.get(key);
    function of(R, name) { var p = ddsOf(P, t[name]); return p ? R.full(p) : -1; }
    var tl = ['albedoHeightTile0', 'albedoHeightTile1', 'albedoHeightTile2'].map(function (n) { return of(self, n); }), bi = Math.min.apply(null, tl) < 0 ? -1 : of(M, 'blendMask');
    if (bi < 0) { this.stat('tiled: no tile or mask'); this.mats.set(key, null); return null; }
    var s = rockVec(t, 'g_dirtColorParams'), h = rockVec(t, 'g_tintParams'), shaded = s[1] || s[2] || s[3] || world && (h[1] || h[2] || h[3]);
    return this.push(key, rockNumbers(t, tl.concat(of(this, 'dirtMap'), bi, world ? of(M, 'globalTex') : -1), 0, world ? rockVec(t, 'g_tileUVScale') : [1, 1], !world, shaded ? of(M, 'colorTex') : -1, 1));
  };
  // -> material index, or null when its textures cannot be had (the group keeps the atlas look)
  Rocks.prototype.material = function (gr) {
    if (TILED_FX.test(gr.fx)) return this.tiled(gr);
    var t = gr.tex, sizes = rockVec(t, 'g_atlasSizes'), idx = rockVec(t, 'g_atlasIndexes');
    var g4 = sizes.slice(0, 4).map(function (v) { return Math.max(1, rhe(v)); }), cols = g4[0], rows = g4[1], bcols = g4[2], brows = g4[3];
    var own = Object.keys(t).filter(function (k) { return k.charAt(0) === '#'; }).sort().map(function (k) { return [k, t[k]]; });
    var key = JSON.stringify([t.atlasAlbedoHeight, t.atlasBlend, t.globalTex, t.dirtMap].map(function (x) { return x == null ? null : x; }).concat(own));
    if (this.mats.has(key)) return this.mats.get(key);
    var at = rockAtlasTiles(this.P, this.atlases, t.atlasAlbedoHeight || '');
    if (!at) { this.stat('no albedo atlas'); return null; }
    var tl = [];
    for (var k = 0; k < 3; k++) {
      var i = Math.max(0, rhe(idx[k]));
      if (at[0] === 'tiles') {
        var hit = [];
        at[1].forEach(function (x) { var r = x.r; if (Math.floor(r[0] * cols / r[4]) + Math.floor(r[2] * rows / r[5]) * cols === i) hit.push(x.dds); });
        if (!hit.length) { this.stat('tile index missing'); hit = [at[1].values().next().value.dds]; }   // an index past the atlas' tiles: its first tile
        tl.push(this.full(hit[0]));
      } else tl.push(this.cell(at[1], cols, rows, i));
    }
    var inset = at[0] === 'dds' ? 0.0625 : 0.0, bl = ddsOf(this.P, t.atlasBlend);
    if (bl == null || Math.min.apply(null, tl) < 0) { this.stat('no blend or tile'); return null; }
    var M = this.big || this, bi = M.cell(bl, bcols, brows, Math.max(0, rhe(idx[3])));
    if (bi < 0) return null;
    var gt = ddsOf(this.P, t.globalTex), dt = ddsOf(this.P, t.dirtMap), gi = gt ? M.full(gt) : -1, di = dt ? this.full(dt) : -1;
    return this.push(key, rockNumbers(t, tl.concat(di, bi, gi), inset, rockVec(t, 'g_tileUVScale'), true, -1, 0));
  };
  Rocks.prototype.out = function () {
    var n = this.keys.length; if (!n) return null;
    var lv = this.keys.map(function (k) { return this.layers.get(k); }, this), levels = [], s_ = this.size;
    for (var l = 0; l < lv[0].length; l++) {
      var len = 0; lv.forEach(function (x) { len += x[l].length; });
      var b = new Uint8Array(len), at = 0; lv.forEach(function (x) { b.set(x[l], at); at += x[l].length; });
      levels.push({ w: s_, h: s_, dxt5: b }); s_ >>= 1;
    }
    var names = this.keys.map(function (k) { var a = JSON.parse(k); return a[1].split('/').pop() + (a[0] === 'full' ? '' : '#' + a[4]); });
    var out = { size: this.size, n: n, levels: levels, mats: this.vecs, layers: names };
    if (this.big) out.big = this.big.out();
    return out;
  };
  // the record of a map's rock materials, or null: textures read for materials that were all turned down (Himmelsdorf's giants
  // round the map) are no materials, and the page has nothing to draw with them
  MB.packedRocks = function (rocks) { return rocks.vecs.length ? rocks.out() : null; };
  MB.dxt5Region = dxt5Region;

  var LEVELS = 5;
  // 23.11 (NOTEBOOK A6, outputs/building-textures-2026-11-23.md): one texel density for every model's texture - the
  // level the tiled walls had at 64 px (about 30 px per metre); a tile is at most TILE_MAX px (the mod copies the
  // visual models' textures from 512 px down: map_raw.VIS_TEX_MAX), its atlas slot at least SLOT_MIN px and on a
  // SLOT_MIN grid, so that every one of the LEVELS mip levels keeps it in whole 4 x 4 blocks of its own
  var TEXEL_DENSITY = 32, TILE_MAX = 512, SLOT_MIN = 4 << (LEVELS - 1), ATLAS_WIDTHS = [1024, 2048, 4096];
  MB.TEXEL_DENSITY = TEXEL_DENSITY;
  // ---------------------------------------------------------------- 22.12: the cut-out of an object's material
  // The user's Lakeville (build 1.68): far trees drawn as dark opaque boards. A material of the game may ask for the alpha
  // test (alphaTestEnable true, alphaReference 0..255), and its opacity is NOT in the colour texture, which is opaque (padded
  // around the leaves): it is the RED channel of the material's normal map (its normal in A and G, B unused) - so in every
  // one of the 814 such groups of 14 maps. The tile of such a group is the colour's own blocks with the texels below the
  // reference made transparent (BC1's 3-colour mode, index 3): no second atlas. PBS_tiled's materials name the setting
  // too, but have no such normal map (their colour's alpha is a height): drawn whole, as before.
  // CUT_REF: the reference of a material that gives none (51 of 14 maps; 64 is the commonest one given; the shader's own
  // default was not read). CUT_WHOLE: a group with at least this share of its area passing is drawn whole.
  var CUT_REF = 64, CUT_WHOLE = 0.998;
  // {mask: the normal map's path, ref} of a group whose material asks for the cut-out and whose normal map is at hand
  function cutOf(P, gr) {
    var t = gr.tex, n = t.normalMap, r = parseInt(t['#alphaReference'], 10);
    if (t['#alphaTestEnable'] !== 'true' || !t.diffuseMap || !n || !P.raw.resEntry(n)) return null;
    return { mask: n.toLowerCase(), ref: isNaN(r) ? CUT_REF : Math.max(1, Math.min(255, r)) };
  }
  // the red channel of a stored level (texLevels' BC1 blocks) as {w, h, a: bytes}
  function redOf(L) {
    var w = L.w, h = L.h, a = new Uint8Array(w * h), P = new Float64Array(12), b = L.b;
    for (var by = 0, p = 0; by < L.bh; by++) for (var bx = 0; bx < L.bw; bx++, p += 8) {
      pal(b[p] | b[p + 1] << 8, b[p + 2] | b[p + 3] << 8, P);
      var bits = (b[p + 4] | b[p + 5] << 8 | b[p + 6] << 16 | b[p + 7] << 24) >>> 0;
      for (var t = 0; t < 16; t++) { var x = bx * 4 + (t & 3), y = by * 4 + (t >> 2); if (x < w && y < h) a[y * w + x] = Math.round(P[((bits >>> (2 * t)) & 3) * 3]); }
    }
    return { w: w, h: h, a: a };
  }
  // the share of a group's drawn area whose texels pass the reference (sampled about two texels apart; 1: nothing is cut);
  // `use`: how often each texel was asked, added up
  function cutShare(geo, gi, R, ref, use) {
    var t = geo.tris[gi], u = geo.sets[t.rs].uv, tri = t.tri, pass = 0, all = 0;
    if (!u) return 1;
    for (var q = 0; q + 2 < tri.length; q += 3) {
      var a = tri[q] * 2, b = tri[q + 1] * 2, c = tri[q + 2] * 2, x = u[a] * R.w, y = u[a + 1] * R.h;
      var x1 = u[b] * R.w - x, y1 = u[b + 1] * R.h - y, x2 = u[c] * R.w - x, y2 = u[c + 1] * R.h - y, area = Math.abs(x1 * y2 - x2 * y1);
      var n = Math.max(1, Math.min(48, Math.ceil(Math.max(Math.hypot(x1, y1), Math.hypot(x2, y2), Math.hypot(x2 - x1, y2 - y1)) / 2))), k = 0;
      for (var i = 0; i < n; i++) for (var j = 0; j < n - i; j++) {
        var s = (i + 1 / 3) / n, v = (j + 1 / 3) / n, tx = Math.floor(x + s * x1 + v * x2) % R.w, ty = Math.floor(y + s * y1 + v * y2) % R.h;
        var o = (ty < 0 ? ty + R.h : ty) * R.w + (tx < 0 ? tx + R.w : tx);
        if (R.a[o] >= ref) k++;
        if (use) use[o]++;
      }
      all += area; pass += area * k / (n * (n + 1) / 2);
    }
    return all > 0 ? pass / all : 1;
  }
  // a red channel at another size: averaged where smaller, the nearest texel where larger
  function resized(R, w, h) {
    if (R.w === w && R.h === h) return R;
    var a = new Float32Array(w * h), sx = R.w / w, sy = R.h / h, nx = Math.max(1, Math.round(sx)), ny = Math.max(1, Math.round(sy));
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var s = 0, X = Math.floor(x * sx), Y = Math.floor(y * sy);
      for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) s += R.a[Math.min(R.h - 1, Y + j) * R.w + Math.min(R.w - 1, X + i)];
      a[y * w + x] = s / (nx * ny);
    }
    return { w: w, h: h, a: a };
  }
  // the value at or above which the share of R's texels (by their use U) is the nearest to `share`
  function shareRef(R, U, share) {
    var N = 4096, hist = new Float64Array(N), all = 0, sum = 0, best = N;
    for (var i = 0; i < R.a.length; i++) { hist[Math.floor(R.a[i] * 16)] += U.a[i]; all += U.a[i]; }
    var err = share * all;
    for (var v = N - 1; v >= 0; v--) { if (!hist[v]) continue; sum += hist[v]; var e = Math.abs(sum - share * all); if (e < err) { err = e; best = v; } }
    return best / 16;
  }
  // a colour block with the texels of `cut` (16 bits) transparent: BC1's 3-colour mode, the endpoints kept (the two mixed
  // colours of a 4-colour block become their middle); nothing cut: opaque whatever its mode
  function cutBlock(b, p, cut, out, o) {
    var c0 = b[p] | b[p + 1] << 8, c1 = b[p + 2] | b[p + 3] << 8, four = c0 > c1, bits = (b[p + 4] | b[p + 5] << 8 | b[p + 6] << 16 | b[p + 7] << 24) >>> 0, v = 0;
    if (cut === 0xffff) { for (var k = 0; k < 8; k++) out[o + k] = k < 4 ? 0 : 255; return; }
    if (four && !cut) { for (k = 0; k < 8; k++) out[o + k] = b[p + k]; return; }
    for (var t = 0; t < 16; t++) {
      var i = (bits >>> (2 * t)) & 3;
      if (cut >> t & 1) i = 3; else if (four) i = i > 1 ? 2 : 1 - i; else if (i === 3) i = 0;   // a 3-colour block's black, kept: its darker end
      v |= i << (2 * t);
    }
    var e0 = four ? c1 : c0, e1 = four ? c0 : c1;
    out[o] = e0 & 255; out[o + 1] = e0 >> 8; out[o + 2] = e1 & 255; out[o + 3] = e1 >> 8;
    out[o + 4] = v & 255; out[o + 5] = v >>> 8 & 255; out[o + 6] = v >>> 16 & 255; out[o + 7] = v >>> 24;
  }
  // a tile's levels with the cut-out in them: the first by the material's own reference, each smaller one at the reference
  // that keeps the first's share of passing texels, by the texels the groups draw (R.use) - the red channel averaged down
  // against one fixed reference thins the leaves out or fills the gaps between them from level to level
  function cutLevels(levels, R, ref) {
    var U = { w: R.w, h: R.h, a: R.use || new Uint8Array(R.a.length).fill(1) }, pass = 0, all = 0, F = R;
    for (var i = 0; i < R.a.length; i++) { all += U.a[i]; if (R.a[i] >= ref) pass += U.a[i]; }
    return levels.map(function (L) {
      F = resized(F, L.w, L.h); U = resized(U, L.w, L.h);
      var at = F === R ? ref : shareRef(F, U, all ? pass / all : 1), out = new Uint8Array(L.b.length);
      for (var by = 0, p = 0; by < L.bh; by++) for (var bx = 0; bx < L.bw; bx++, p += 8) {
        var cut = 0;
        for (var t = 0; t < 16; t++) if (F.a[Math.min(L.h - 1, by * 4 + (t >> 2)) * L.w + Math.min(L.w - 1, bx * 4 + (t & 3))] < at) cut |= 1 << t;
        cutBlock(L.b, p, cut, out, p);
      }
      return { size: L.size, w: L.w, h: L.h, bw: L.bw, bh: L.bh, b: out };
    });
  }
  MB.cutLevels = cutLevels; MB.redOf = redOf; MB.cutShare = cutShare;
  // a red channel's texels below `ref` and those within `m` texels of one (wrapping: the texture repeats) as 0, the rest 255
  function cutNear(R, ref, m) {
    var w = R.w, h = R.h, a = new Uint8Array(w * h), o = new Uint8Array(w * h), win = 2 * m + 1;
    for (var i = 0; i < a.length; i++) a[i] = R.a[i] < ref ? 1 : 0;
    function pass(from, to, n, lines, step, next) {   // a sliding count along each line of n texels
      for (var l = 0; l < lines; l++) {
        var at = l * next, c = 0;
        for (var k = -m; k <= m; k++) c += from[at + ((k % n + n) % n) * step];
        for (var x = 0; x < n; x++) { to[at + x * step] = c ? 1 : 0; c += from[at + (x + m + 1) % n * step] - from[at + ((x - m) % n + n) % n * step]; }
      }
    }
    if (w >= win && h >= win) { pass(a, o, w, h, 1, w); pass(o, a, h, w, w, 1); }
    for (i = 0; i < a.length; i++) a[i] = a[i] ? 0 : 255;
    return { w: w, h: h, a: a };
  }
  // the fewest tiles for the groups that cut (part[5]: {mask, ref, red}) and those that do not; sets part[1], the tile's key.
  // Materials of one texture whose references cut all but the same texels (CUT_SAME of the texture apart) share the tile of
  // the reference most groups use; the opaque groups of a texture draw from its cut tile where none of them comes near a
  // cut texel (CUT_MARGIN texels), else the texture has its opaque tile beside it
  var CUT_SAME = 0.01, CUT_MARGIN = 4;
  function cutKeys(pending, geometry) {
    var by = new Map();
    pending.forEach(function (pd) { pd.parts.forEach(function (pt) { var p = pt[1].toLowerCase(); if (!by.has(p)) by.set(p, { cut: [], whole: [] }); by.get(p)[pt[5] ? 'cut' : 'whole'].push([pd, pt]); }); });
    by.forEach(function (T) {
      if (!T.cut.length) return;
      var uses = new Map(), kept = [];
      T.cut.forEach(function (x) { var c = x[1][5], k = c.mask + '|' + c.ref; if (!uses.has(k)) uses.set(k, { c: c, n: 0 }); uses.get(k).n++; });
      Array.from(uses.values()).sort(function (a, b) { return b.n - a.n || a.c.ref - b.c.ref; }).forEach(function (u) {
        var to = kept.filter(function (c) {
          if (c.mask !== u.c.mask) return false;
          var lo = Math.min(c.ref, u.c.ref), hi = Math.max(c.ref, u.c.ref), n = 0, a = c.red.a;
          for (var i = 0; i < a.length; i++) if (a[i] >= lo && a[i] < hi) n++;
          return n <= CUT_SAME * a.length;
        })[0];
        if (!to) kept.push(to = u.c);
        u.to = to;
      });
      T.cut.forEach(function (x) { var pt = x[1], to = uses.get(pt[5].mask + '|' + pt[5].ref).to; pt[5] = to; pt[1] = pt[1] + '|' + to.mask + '|' + to.ref; });
      if (!T.whole.length || kept.length !== 1) return;
      var near = cutNear(kept[0].red, kept[0].ref, CUT_MARGIN);
      if (T.whole.every(function (x) { return cutShare(geometry(x[0].vs), x[1][0], near, 1) >= 1; })) T.whole.forEach(function (x) { x[1][1] = T.cut[0][1][1]; });
    });
  }
  // the world area (over every placement: |det|^(2/3) of its matrix) and the texture-space area (in repeats, once per
  // placement) of each drawn texture's triangles in one model
  function textureAreas(P, pd, tiles) {
    var geo = lodGeometry(P, pd.vs), info = lodInfo(P, pd.vs), sc = 0, np = pd.items.length;
    pd.items.forEach(function (it) {
      var t = it[1].t, det = t[0] * (t[5] * t[10] - t[6] * t[9]) - t[1] * (t[4] * t[10] - t[6] * t[8]) + t[2] * (t[4] * t[9] - t[5] * t[8]);
      sc += Math.pow(Math.abs(det), 2 / 3);
    });
    pd.parts.forEach(function (pt) {
      var tl = tiles.get(pt[1]); if (!tl) return;
      var gr = info.groups[pt[0]], tri = geo.tris[pt[0]].tri, S = geo.sets[gr.rs], p = S.pos, u = S.uv, aw = 0, au = 0;
      for (var q = 0; q + 2 < tri.length; q += 3) {
        var a = tri[q], b = tri[q + 1], c = tri[q + 2];
        var x1 = p[b * 3] - p[a * 3], y1 = p[b * 3 + 1] - p[a * 3 + 1], z1 = p[b * 3 + 2] - p[a * 3 + 2];
        var x2 = p[c * 3] - p[a * 3], y2 = p[c * 3 + 1] - p[a * 3 + 1], z2 = p[c * 3 + 2] - p[a * 3 + 2];
        aw += 0.5 * Math.sqrt(Math.pow(y1 * z2 - z1 * y2, 2) + Math.pow(z1 * x2 - x1 * z2, 2) + Math.pow(x1 * y2 - y1 * x2, 2));
        if (u) au += 0.5 * Math.abs((u[b * 2] - u[a * 2]) * (u[c * 2 + 1] - u[a * 2 + 1]) - (u[c * 2] - u[a * 2]) * (u[b * 2 + 1] - u[a * 2 + 1]));
      }
      tl.aw += aw * sc; tl.au += au * np;
    });
  }
  // the size (larger side, px) of the stored level whose density is nearest to `density` (TEXEL_DENSITY by default);
  // without areas: 64 px at TEXEL_DENSITY, scaled with the density
  function tileSize(L, aw, au, density, most) {
    var D = density || TEXEL_DENSITY, plain = 64 * D / TEXEL_DENSITY, best = null, err = Infinity;
    for (var l = 0; l < L.length; l++) {
      if (L[l].size > (most || TILE_MAX)) continue;
      if (!(aw > 0 && au > 0)) { if (L[l].size <= plain) return L[l].size; best = L[l].size; continue; }
      var e = Math.abs(Math.log2(Math.sqrt(au * L[l].w * L[l].h / aw) / D));
      if (e < err - 1e-9) { err = e; best = L[l].size; }
    }
    return best == null ? L[L.length - 1].size : best;
  }
  MB.tileSize = tileSize;
  // shelf packing on the SLOT_MIN grid: slots by height, then width, then path, each into the smallest space left on the
  // shelves so far that holds it (22.12: a lower tile left the shelf above it empty before), else on a new shelf; the width of ATLAS_WIDTHS (those within
  // maxTexture) whose atlas is the smallest, the height no more than twice it (22.12: the narrowest no higher than wide
  // before - never smaller), else the widest -> {w, h}, each tile's xy set
  function packTiles(tiles, maxTexture) {
    var list = Array.from(tiles.keys()).map(function (p) { var t = tiles.get(p); return { p: p, t: t, sw: Math.max(SLOT_MIN, t.levels[0].w), sh: Math.max(SLOT_MIN, t.levels[0].h) }; });
    list.sort(function (a, b) { return b.sh - a.sh || b.sw - a.sw || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0); });
    var widths = ATLAS_WIDTHS.filter(function (w) { return w <= maxTexture; });
    if (!widths.length) widths = [Math.max(SLOT_MIN, Math.floor(maxTexture / SLOT_MIN) * SLOT_MIN)];
    function placed(W) {
      var y = 0, free = [], xy = list.map(function (s) {   // free: [x, y, w, h] left on the shelves
        var at = -1, fit = Infinity;
        free.forEach(function (r, i) { if (r[2] >= s.sw && r[3] >= s.sh && r[2] * r[3] < fit) { fit = r[2] * r[3]; at = i; } });
        var r = at < 0 ? [0, y, W, s.sh] : free.splice(at, 1)[0];
        if (at < 0) y += s.sh;
        if (r[2] > s.sw) free.push([r[0] + s.sw, r[1], r[2] - s.sw, s.sh]);
        if (r[3] > s.sh) free.push([r[0], r[1] + s.sh, r[2], r[3] - s.sh]);
        return [r[0], r[1]];
      });
      return { w: W, h: Math.max(SLOT_MIN, Math.ceil(y / SLOT_MIN) * SLOT_MIN), xy: xy };
    }
    var best = null;
    widths.forEach(function (W, k) {
      var A = placed(W);
      if ((A.h <= Math.min(2 * W, maxTexture) || k === widths.length - 1) && (!best || A.w * A.h < best.w * best.h)) best = A;
    });
    list.forEach(function (s, i) { s.t.xy = best.xy[i]; });
    return { w: best.w, h: best.h };
  }
  // 23.11: the atlas within the renderer's largest texture (gl MAX_TEXTURE_SIZE, the page hands it; 4096 by default):
  // tiles chosen at TEXEL_DENSITY and packed; while the atlas would be larger, the density lowered by a factor of
  // sqrt(2) for the whole map, so that a map never fails to build for its atlas. tiles: Map(path -> {L: stored levels,
  // aw, au}) -> {w, h, density, max}; each tile's want, levels, xy set
  function fitAtlas(tiles, maxTexture, tileMax) {   // tileMax(tile): the largest level it may take (TILE_MAX by default)
    var max = maxTexture > 0 ? maxTexture : 4096, D = TEXEL_DENSITY, packed;
    for (;;) {
      tiles.forEach(function (t) { t.want = tileSize(t.L, t.aw, t.au, D, tileMax && tileMax(t)); t.levels = bc1Levels(t.L, t.want, LEVELS); });
      packed = packTiles(tiles, max);
      if ((packed.w <= max && packed.h <= max) || D < 0.01) break;
      D /= Math.SQRT2;
    }
    return { w: packed.w, h: packed.h, density: D, max: max };
  }
  MB.fitAtlas = fitAtlas;
  function budget(diag, n) { return Math.min(diag > 12 ? 800 : (diag > 4 ? 360 : 160), Math.max(100, Math.floor(50000 / Math.max(1, n)))); }
  // 22.12: the finer level drawn near the camera (rec.fine; playback.js splitFine): a model is drawn so in a few placements at a time, so
  // their number does not count (map_raw's FINE_HI is the largest); a level of less than FINE_MORE x the usual one's triangles is not kept
  var FINE_MORE = 1.25;
  function fineBudget(diag) { return diag > 12 ? 3200 : (diag > 4 ? 800 : 200); }
  function skipPath(p) { var pl = p.toLowerCase(); return pl.indexOf('particles/') === 0 || pl.indexOf('objects/misc/') === 0 || pl.indexOf('system/') === 0 || pl.indexOf('null_model') >= 0; }
  // a visual material's module code (MOD_SHADER): k+1 intact module k, -(k+1) its remains, 0 the whole, MOD_WHOLE_REMAINS
  // the whole's remains; 28.11: a structure's material by its module id (structureModules), not only by an exact matName
  function moduleOf(mid, mods) {
    var intact = mid.indexOf('n_') === 0, remains = mid.indexOf('d_') === 0;
    if (!intact && !remains) return 0;
    var k = null;
    if ('n_' + mid.slice(2) in mods) k = mods['n_' + mid.slice(2)] - FIRST_MODULE_KIND;
    else { var x = nameNumbers(mid); if (x) { var id = structureModules(mods).byId[x[0]]; if (id != null) k = id; } }
    if (k === null) return remains ? MOD_WHOLE_REMAINS : 0;
    return k < MAX_MODULES ? (intact ? k + 1 : -(k + 1)) : 0;
  }
  MB.moduleOf = moduleOf;
  // 23.11 (NOTEBOOK A6): the textures a LOD is drawn with (textureOf per group, lower case)
  function lodTextures(P, g) { var s = new Set(); g.groups.forEach(function (x) { var t = textureOf(P, x); if (t) s.add(t.toLowerCase()); }); return s; }
  // The first LOD whose textured triangles fit the budget, or the last. 23.11 (NOTEBOOK A6): the walk stops before a LOD
  // drawn with a texture the chain's first LOD does not use - the game's far impostor (one texture baked over the whole
  // model, 128 px in the client for a house: 1 px per metre) - so that every model keeps the shared tiled materials and
  // one texel density (map_raw.lod_drawn mirrors this).
  function chooseLod(P, stem, most) {
    var chain = lodChain(P, stem); if (!chain.length) return null;
    var tried = [], pick = null, ref = null;
    for (var c = 0; c < chain.length; c++) {
      var vs = chain[c][0], g = lodInfo(P, vs); if (!g) continue;
      var own = lodTextures(P, g);
      if (!ref) ref = own;
      else if (Array.from(own).some(function (t) { return !ref.has(t); })) break;
      var n = 0; g.groups.forEach(function (x) { if (textureOf(P, x)) n += x.ntri; });
      var parts = vs.split('/'); tried.push([parts[parts.length - 2], n, chain[c][1]]); pick = { vs: vs, info: g };
      if (n <= most) break;
    }
    return pick ? { pick: pick, tried: tried, n: n } : null;
  }
  // `far` (22.12): the map's backdrop - the outland's own colour textures up to BACKDROP_TEX px, the rock
  // shader's layers in the backdrop's sizes (a texture only it uses: a tile of ROCK_SPARE px, never drawn where it works)
  var ROCK_SPARE = 64;
  var FX_SHEET = /volumetric_effect|vector_animation|lightonly_alpha/i;   // the shaders of smoke, clouds, fog and foam: see-through sheets, which round the map would stand as solid walls
  // rec.runs [[kind, first index], ...]: how the record's indices are drawn, by the materials of its groups in this order (22.12;
  // playback.js visualMesh): 0 the atlas, 1 the atlas from both sides (doubleSided), 3 the rock shader, 4 the same from both sides, 5 window
  // glass (22.12: PBS_glass and the windows with a painted room, which have no colour texture; the page's one dark see-through
  // material, no tile; the three cut out by a mask are left out), 2 the cut-out
  var RUN_ORDER = [0, 1, 3, 4, 5, 2], GLASS_FX = /\/(pbs_glass|interior_mapping)\.fx$/i, GLASS = '';
  function visualModels(P, objs, destr, arena, stats, maxTexture, far) {
    var byprim = new Map();
    objs.forEach(function (o, key) { var p = o.k0; if (p && /\.primitives$/.test(p) && !skipPath(p)) { p = ownStem(P.raw, o); var pk = o.ruin ? p + '|ruin' : o.cut ? p + '|cut' : p; if (!byprim.has(pk)) byprim.set(pk, []); byprim.get(pk).push([key, o]); } });
    var mountains = !far || Array.from(byprim.values()).some(function (x) {
      return lodChain(P, ownStem(P.raw, x[0][1])).some(function (c) { var g = lodInfo(P, c[0]); return g && g.groups.some(function (gr) { return gr.fx.toLowerCase().indexOf(ROCK_FX) >= 0; }); });
    });
    var tiles = new Map(), pending = [], rocks = far ? new Rocks(P, BACKDROP_ROCK, mountains ? BACKDROP_MASK : BACKDROP_TILED) : new Rocks(P, ROCK_SIZE, ROCK_MASK), reds = new Map();
    function want(key, path, cut) { if (!tiles.has(key)) tiles.set(key, { path: path, cut: cut, want: 0, aw: 0, au: 0 }); }
    // 22.12: the cut-out of a group (cutOf) with its red channel, null when nothing of what it draws is cut
    function cutting(vs, gr, gi) {
      var c = cutOf(P, gr); if (!c) return null;
      if (!reds.has(c.mask)) { var L = P.get('tex', c.mask, null, function (data) { return texLevels(data, c.mask); }); if (L) { L = redOf(L[0]); L.use = new Uint32Array(L.a.length); } reds.set(c.mask, L || null); }
      c.red = reds.get(c.mask);
      return c.red && cutShare(lodGeometry(P, vs), gi, c.red, c.ref, c.red.use) < CUT_WHOLE ? c : null;
    }
    byprim.forEach(function (items) {
      var ruin = !!items[0][1].ruin, stem = ownStem(P.raw, items[0][1]);
      if (!P.raw.resEntry(stem + '.visual_processed')) { stats['no visual'] = (stats['no visual'] || 0) + 1; return; }
      var c0 = chooseLod(P, stem, budget(0, 1)); if (!c0) { stats['no geometry'] = (stats['no geometry'] || 0) + 1; return; }
      var geo = lodGeometry(P, c0.pick.vs), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      geo.tris.forEach(function (t) { var S = geo.sets[t.rs].pos; for (var i = 0; i < S.length; i++) { var k = i % 3; if (S[i] < lo[k]) lo[k] = S[i]; if (S[i] > hi[k]) hi[k] = S[i]; } });
      var dx = f(hi[0] - lo[0]), dy = f(hi[1] - lo[1]), dz = f(hi[2] - lo[2]), diag = f(Math.sqrt(f(f(f(dx * dx) + f(dy * dy)) + f(dz * dz))));
      var ch = chooseLod(P, stem, budget(diag, items.length)), near = far || items[0][1].cut || forestOf(items[0][1]) ? null : chooseLod(P, stem, fineBudget(diag));
      var d = destr[stem.toLowerCase()] || {}, mods = d.modules || {}, giant = items.some(function (x) { return x[1].giant; }), usual = level(ch);
      if (!usual) { stats['models without textured groups'] = (stats['models without textured groups'] || 0) + 1; return; }
      if (near && near.n > FINE_MORE * ch.n && !P.raw.resEntry(primOf(P.raw, near.pick.vs)).sparse) level(near, usual);   // sparse: a set copied without it
      // the groups of a chosen LOD by their materials -> an entry of `pending`; `of`: the usual level's, whose finer one it is
      function level(chosen, of) {
        var vs = chosen.pick.vs, parts = [];
        chosen.pick.info.groups.forEach(function (gr, gi) {
          var tex = textureOf(P, gr);
          if (!tex && !far && GLASS_FX.test(gr.fx) && gr.tex['#alphaTestEnable'] !== 'true') { stats['glass groups'] = (stats['glass groups'] || 0) + 1; parts.push([gi, GLASS, ruin ? MOD_WHOLE_REMAINS : moduleOf(gr.material, mods), null, 5, null]); return; }
          if (!tex || gr.fx.toLowerCase().indexOf('distortion') >= 0) { stats['groups without texture'] = (stats['groups without texture'] || 0) + 1; return; }
          if ((far || giant) && FX_SHEET.test(gr.fx)) { stats['smoke sheets left out'] = (stats['smoke sheets left out'] || 0) + 1; return; }
          // 19.11 (round 11): a group drawn by the rock shader whose render set has a second texcoord stream
          var rm = null;
          if ((gr.fx.toLowerCase().indexOf(ROCK_FX) >= 0 || TILED_FX.test(gr.fx)) && lodGeometry(P, vs).sets[gr.rs].uv2) rm = rocks.material(gr);
          var cut = rm == null ? cutting(vs, gr, gi) : null, both = gr.tex['#doubleSided'] === 'true' ? 1 : 0;
          parts.push([gi, tex, ruin ? MOD_WHOLE_REMAINS : moduleOf(gr.material, mods), rm, rm != null ? 3 + both : cut ? 2 : both, cut]);
        });
        parts = [].concat.apply([], RUN_ORDER.map(function (kind) { return parts.filter(function (p) { return p[4] === kind; }); }));   // rec.runs
        if (!parts.length) return null;
        var pd = { stem: stem, items: items, vs: vs, tried: chosen.tried, parts: parts, d: d, ruin: ruin, fineOf: of };
        pending.push(pd); return pd;
      }
    });
    // 23.11 (NOTEBOOK A6): each texture's tile at one texel density on the ground it covers (TEXEL_DENSITY px per metre):
    // the world and texture-space areas of its triangles over every placement, then the stored mip level nearest to the
    // density (no larger than TILE_MAX). Before, every tile was 64 or 128 px whatever it covered: a house's baked texture
    // got 1 px per metre beside the 30 of its neighbour's tiled walls.
    cutKeys(pending, function (vs) { return lodGeometry(P, vs); });
    pending.forEach(function (pd) { pd.parts.forEach(function (pt) { if (pt[1] === GLASS) return; want(pt[1], pt[1].split('|')[0], pt[5]); if (pt[5]) tiles.get(pt[1]).cut = pt[5]; if (pt[3] == null) tiles.get(pt[1]).drawn = true; }); });
    pending.forEach(function (pd) { textureAreas(P, pd, tiles); });
    var bad = 0, sizes = {};
    tiles.forEach(function (t, key) {
      t.big = !!far && t.path.toLowerCase().indexOf(BACKDROP_OWN) === 0;
      var L = P.get('tex', t.path, t.big ? BACKDROP_TEX : null, function (data) { return texLevels(data, t.path); });
      if (!L) { tiles.delete(key); bad++; return; }
      t.L = L;
    });
    stats['textures unreadable'] = bad;
    var packed = fitAtlas(tiles, maxTexture, function (t) { return !t.drawn ? ROCK_SPARE : t.big ? BACKDROP_TEX : TILE_MAX; }), W = packed.w, H = packed.h;
    tiles.forEach(function (t) { if (t.cut) { t.levels = cutLevels(t.levels, t.cut.red, t.cut.ref); stats['atlas cut tiles'] = (stats['atlas cut tiles'] || 0) + 1; } });
    tiles.forEach(function (t) { delete t.L; var k = t.levels[0].w + 'x' + t.levels[0].h; sizes[k] = (sizes[k] || 0) + 1; });
    stats['texel density (px per metre)'] = +packed.density.toFixed(2); stats['atlas tile sizes'] = sizes;
    if (packed.density < TEXEL_DENSITY) {
      stats['texel density lowered to fit the largest texture (px)'] = packed.max;
      if (typeof console !== 'undefined') console.log('map atlas: texel density lowered to ' + packed.density.toFixed(2) + ' px/m to fit ' + packed.max + ' px (' + W + 'x' + H + ')');
    }
    var levels = [];
    for (var l = 0; l < LEVELS; l++) {
      var w = W >> l, h = H >> l, bw = w >> 2, bh = h >> 2, blk = new Uint8Array(bw * bh * 8);
      tiles.forEach(function (t) {
        var L = t.levels[l], x = t.xy[0] >> l, y = t.xy[1] >> l;
        for (var r = 0; r < L.bh; r++) blk.set(L.b.subarray(r * L.bw * 8, (r + 1) * L.bw * 8), (((y >> 2) + r) * bw + (x >> 2)) * 8);
      });
      levels.push({ w: w, h: h, bc1: blk });
    }
    function rect(p) { if (p === GLASS) return [0, 0, 0, 0]; var t = tiles.get(p); return [f(t.xy[0] / W), f(t.xy[1] / H), f(t.levels[0].w / W), f(t.levels[0].h / H)]; }
    var recs = [], index = new Map(), ax0 = arena[0], az0 = arena[1], ax1 = arena[2], az1 = arena[3];
    pending.forEach(function (pd) {
      var geo = lodGeometry(P, pd.vs), info = lodInfo(P, pd.vs), Ps = [], Us = [], Rs = [], Ms = [], Is = [], base = 0, nv = 0, ni = 0, runs = [];
      pd.parts.forEach(function (pt) {
        var tex = pt[1]; if (tex !== GLASS && !tiles.has(tex)) return;
        var gr = info.groups[pt[0]], tri = geo.tris[pt[0]].tri, set = geo.sets[gr.rs];
        if (!runs.length || runs[runs.length - 1][0] !== pt[4]) runs.push([pt[4], ni]);
        var used = Array.from(new Set(tri)).sort(function (a, b) { return a - b; }), remap = new Map();
        used.forEach(function (u, i) { remap.set(u, i); });
        Ps.push({ set: set, used: used, rm: pt[3] }); Rs.push(rect(tex)); Ms.push([pt[2], used.length]);
        var I = new Uint32Array(tri.length); for (var i = 0; i < tri.length; i++) I[i] = remap.get(tri[i]) + base;
        Is.push(I); base += used.length; nv += used.length; ni += tri.length;
      });
      if (!Ps.length) return;
      var Pf = new Float32Array(nv * 3), Uf = new Float32Array(nv * 2), Mi = new Int8Array(nv), Ri = new Array(nv), o = 0;
      var U2 = new Float32Array(nv * 2), RM = new Int16Array(nv);   // 19.11: rocks' uv2 and material per vertex (-1: none)
      Ps.forEach(function (ps, pi) {
        var S = ps.set;
        ps.used.forEach(function (u) {
          Pf[o * 3] = S.pos[u * 3]; Pf[o * 3 + 1] = S.pos[u * 3 + 1]; Pf[o * 3 + 2] = S.pos[u * 3 + 2];
          if (S.uv) { Uf[o * 2] = S.uv[u * 2]; Uf[o * 2 + 1] = S.uv[u * 2 + 1]; }
          Mi[o] = Ms[pi][0]; Ri[o] = pi;
          if (ps.rm != null) { U2[o * 2] = S.uv2[u * 2]; U2[o * 2 + 1] = S.uv2[u * 2 + 1]; RM[o] = ps.rm; } else RM[o] = -1;
          o++;
        });
      });
      // np.unique(R, axis=0): the distinct rects sorted by their float32 rows; tile = index into them
      var rk = Rs.map(function (r, i) { return [r, i]; }).sort(function (a, b) { for (var k = 0; k < 4; k++) if (a[0][k] !== b[0][k]) return a[0][k] - b[0][k]; return 0; });
      var rects = [], of = new Array(Rs.length);
      rk.forEach(function (x) { var last = rects[rects.length - 1]; if (!last || last.some(function (v, k) { return v !== x[0][k]; })) rects.push(x[0]); of[x[1]] = rects.length - 1; });
      var tile = rects.length < 256 ? new Uint8Array(nv) : new Uint16Array(nv);
      for (var v = 0; v < nv; v++) tile[v] = of[Ri[v]];
      var q = quant32(Pf, 3, f(1e-4)), qu = quant32(Uf, 2, f(1e-4));
      var I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni), at = 0; Is.forEach(function (x) { I.set(x, at); at += x.length; });
      var mats = new Float32Array(pd.items.length * 12), out = new Uint8Array(pd.items.length), anyOut = false;
      pd.items.forEach(function (it, k) { var t = it[1].t; [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].forEach(function (j, m) { mats[k * 12 + m] = t[j]; }); if (!(ax0 <= t[12] && t[12] <= ax1 && az0 <= t[14] && t[14] <= az1)) { out[k] = 1; anyOut = true; } });
      var parts = pd.vs.split('/');
      if (pd.fineOf && !pd.fineOf.rec) return;
      var rec = { name: pd.stem.split('/').pop(), lod: parts[parts.length - 2], lods: pd.tried, n: pd.items.length, nv: nv, nt: ni / 3,
        pmin: q.min, prange: q.range, umin: qu.min, urange: qu.range, p: q.q, uv: qu.q, tile: tile, tile16: rects.length >= 256,
        rects: rects.map(function (r) { return r.map(function (x) { return pyRound(x, 6); }); }), i: I, i32: nv >= 65536, m: mats,
        collision: pd.items.some(function (it) { return !!it[1].havok; }), destructible: pd.d.kind || null };
      rec.nrm = storedNormals(q, I);
      rec.runs = runs;
      if (runs.some(function (r) { return r[0] === 2; })) {
        stats['cut models'] = (stats['cut models'] || 0) + 1; stats['cut instances'] = (stats['cut instances'] || 0) + pd.items.length;
      }
      if (Mi.some(function (x) { return x !== 0; })) rec.mod = Mi;
      if (pd.ruin) { rec.ruin = 1; stats['scenario ruin models'] = (stats['scenario ruin models'] || 0) + 1; }
      if (runs.some(function (r) { return r[0] > 2; })) {   // some of its groups by the rock shader (the material of another vertex: 0, not read)
        var q2 = quant32(U2, 2, f(1e-4));
        rec.rock = { uv2: q2.q, u2min: q2.min, u2range: q2.range, mat: Uint16Array.from(RM, function (x) { return Math.max(0, x); }) };
        stats['rock models'] = (stats['rock models'] || 0) + 1;
      }
      if (pd.fineOf) {   // the same placements as its usual level: only what is drawn
        ['m', 'n', 'collision', 'destructible', 'lods', 'ruin', 'name'].forEach(function (k) { delete rec[k]; });
        pd.fineOf.rec.fine = rec; stats['finer levels'] = (stats['finer levels'] || 0) + 1;
        return;
      }
      pd.rec = rec;
      if (anyOut) rec.out = out;
      pd.items.forEach(function (it, k) { index.set(it[0], [recs.length, k]); });
      recs.push(rec);
      stats.models = (stats.models || 0) + 1; stats.instances = (stats.instances || 0) + pd.items.length;
    });
    stats['atlas tiles'] = tiles.size;
    var atl = { w: W, h: H, levels: levels }, rk = MB.packedRocks(rocks);
    if (rk) { atl.rocks = rk; stats['rock materials'] = rocks.vecs.length; stats['rock texture layers'] = rk.n; }   // carried with the atlas (the page's buildVisual gets both)
    Object.keys(rocks.stats).forEach(function (k) { stats['rocks: ' + k] = rocks.stats[k]; });
    return { recs: recs, atlas: atl, index: index };
  }
  // the visual records and the atlas of a few objects alone (tests/test_object_cutout.cjs): objs - Map(key -> {k0: the
  // .primitives path, t: a 4 x 4 placement})
  MB.objectModels = function (raw, objs, maxTexture, cache) { var stats = {}, V = visualModels(new Products(raw, cache), objs, {}, [-500, -500, 500, 500], stats, maxTexture); V.stats = stats; return V; };
  // u16 over the float32 range (objects_visual: (P - lo) / rng * 65535 in float32, np.round)
  // A RECORD'S VERTEX NORMALS AS THE PAGE DREW THEM (23.11): the page's positions (playback.js deq: min + q / 65535 * range, in
  // float32) and three.js's computeVertexNormals (each triangle's cb x ab added to its corners, then normalised), stored as
  // int16 normalised (the page reads them as a normalised attribute: within 3e-5 of the float)
  function storedNormals(q, I) {
    var Q = q.q, nv = Q.length / 3, P = new Float32Array(Q.length), N = new Float32Array(Q.length), out = new Int16Array(Q.length);
    for (var i = 0; i < Q.length; i++) { var c = i % 3; P[i] = q.min[c] + Q[i] / 65535 * q.range[c]; }
    for (var t = 0; t < I.length; t += 3) {
      var a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3;
      var cbx = P[d] - P[b], cby = P[d + 1] - P[b + 1], cbz = P[d + 2] - P[b + 2], abx = P[a] - P[b], aby = P[a + 1] - P[b + 1], abz = P[a + 2] - P[b + 2];
      var nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
      N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[d] += nx; N[d + 1] += ny; N[d + 2] += nz;
    }
    for (var v = 0; v < nv; v++) {
      var x = N[v * 3], y = N[v * 3 + 1], z = N[v * 3 + 2], l = Math.sqrt(x * x + y * y + z * z) || 1;
      out[v * 3] = Math.round(x / l * 32767); out[v * 3 + 1] = Math.round(y / l * 32767); out[v * 3 + 2] = Math.round(z / l * 32767);
    }
    return out;
  }
  function quant32(a, k, eps) {
    var n = a.length / k, lo = [], hi = [], rng = [], q = new Uint16Array(a.length), c, i;
    for (c = 0; c < k; c++) { lo[c] = Infinity; hi[c] = -Infinity; }
    for (i = 0; i < a.length; i++) { c = i % k; if (a[i] < lo[c]) lo[c] = a[i]; if (a[i] > hi[c]) hi[c] = a[i]; }
    for (c = 0; c < k; c++) rng[c] = Math.max(f(hi[c] - lo[c]), eps);
    for (i = 0; i < a.length; i++) { c = i % k; q[i] = rhe(f(f(f(a[i] - lo[c]) / rng[c]) * 65535)); }
    return { q: q, min: lo, range: rng };
  }
  // build.quant16: the same in float64
  function quant64(a, k) {
    var lo = [], hi = [], rng = [], q = new Uint16Array(a.length), c, i;
    for (c = 0; c < k; c++) { lo[c] = Infinity; hi[c] = -Infinity; }
    for (i = 0; i < a.length; i++) { c = i % k; if (a[i] < lo[c]) lo[c] = a[i]; if (a[i] > hi[c]) hi[c] = a[i]; }
    for (c = 0; c < k; c++) rng[c] = Math.max(hi[c] - lo[c], 1e-6);
    for (i = 0; i < a.length; i++) { c = i % k; q[i] = rhe((a[i] - lo[c]) / rng[c] * 65535); }
    return { q: q, min: lo, range: rng };
  }

  // ---------------------------------------------------------------- statics (build.build_statics, collision records)
  function key2(t, i) { var s = []; for (var k = 0; k < 16; k++) s.push(String(pyRound(t[i * 16 + k], 2))); return s.join(','); }
  function category(path) {
    var p = path.toLowerCase();
    if (p.indexOf('/hd_bld') >= 0 || p.indexOf('/bld') >= 0 || p.indexOf('house') >= 0 || p.indexOf('building') >= 0) return 0;
    if (p.indexOf('rock') >= 0 || p.indexOf('cliff') >= 0 || p.indexOf('stone') >= 0) return 1;
    if (p.indexOf('fence') >= 0 || p.indexOf('wall') >= 0) return 2;
    if (p.indexOf('bridge') >= 0 || p.indexOf('rail') >= 0 || p.indexOf('road') >= 0 || p.indexOf('pier') >= 0) return 3;
    return 4;
  }
  // the objects whose placed box meets `box` (or whose origin lies in it); `want`(primitives path, the object's placed box or null
  // where the space gives none - a scenario's -, does it belong to the box): those alone instead (the backdrop's, 22.12)
  function physicalObjects(S, bit, box, want) {
    var objs = new Map(), I = S.bsmi, x0 = box[0], z0 = box[1], x1 = box[2], z1 = box[3];
    for (var n = 0; n < I.n; n++) {
      if (!((I.vis[n] >>> bit) & 1)) continue;
      var m = I.model[n], tx = I.t[n * 16 + 12], tz = I.t[n * 16 + 14], own = S.bsmo.box.subarray(m * 6, m * 6 + 6);
      var pb = own.length ? placedBox(own, I.t.subarray(n * 16, n * 16 + 16)) : null, inside = x0 <= tx && tx <= x1 && z0 <= tz && tz <= z1 || !!pb && meetsBox(pb, box);
      if (!want && !inside) continue;
      var ph = S.bsmo.prim[m], hh = S.bsmo.havok[m];
      var prim = S.st.has(ph) ? S.st.get(ph) : null, hav = hh ? (S.st.has(hh) ? S.st.get(hh) : null) : null;
      if (want && !want(prim, pb, inside)) continue;
      var k0 = prim || hav, ruin = ruinRow(S, n), key = (ruin ? 'ruin|' : '') + String(k0) + '|' + key2(I.t, n);
      var o = objs.get(key);
      if (!o) { o = { havok: null, t: Array.prototype.slice.call(I.t, n * 16, n * 16 + 16), bsmi: [], k0: k0, ruin: ruin, box: pb, giant: !!pb && boxSize(pb) > GIANT }; objs.set(key, o); }
      o.bsmi.push(n);
      if (hav) o.havok = hav;
    }
    return objs;
  }
  function collisionRecords(P, objs, destr, arena, stats) {
    var placed = new Map(), out = [], bsmiObj = new Map(), carry = {};
    objs.forEach(function (o, key) { if (o.havok) { var pk = o.ruin ? o.havok + '|ruin' : o.havok; if (!placed.has(pk)) placed.set(pk, []); placed.get(pk).push([key, o]); } });
    placed.forEach(function (os) {
      var hav = os[0][1].havok;
      var bodies = P.get('hav', hav, null, function (data) { return havokBodies(data, hav); });
      if (!bodies) { stats.missing_havok = (stats.missing_havok || 0) + 1; return; }
      var d = destr[hav.slice(0, hav.lastIndexOf('.')).toLowerCase()] || {}, mods = d.modules || {}, mainT = 0, helpT = 0;
      bodies.forEach(function (b) {
        var fl = b[2];
        if ((fl & HELPER_MASK) || (fl & CAMERA_ONLY) === CAMERA_ONLY) { if (b[1].indexOf('c_') !== 0) helpT += b[3]; return; }
        mainT += b[3];
      });
      if (!mainT && !helpT) return;
      var mats = new Float32Array(os.length * 12), outF = new Uint8Array(os.length), anyOut = false;
      os.forEach(function (x, k) { var t = x[1].t; [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].forEach(function (j, m) { mats[k * 12 + m] = t[j]; }); if (!(arena[0] <= t[12] && t[12] <= arena[2] && arena[1] <= t[14] && t[14] <= arena[3])) { outF[k] = 1; anyOut = true; } });
      var rec = { name: hav.split('/').pop().split('.havok').join(''), cat: category(hav), n: os.length, m: mats, destructible: d.kind || null, modules: Object.keys(mods).length };
      if (os[0][1].ruin) rec.ruin = 1;   // 21.11: a scenario's ruin (shown once its whole-object bit is set)
      if (d.kind === 'structure') { var cy = structureModules(mods).carry; if (cy.length) carry[out.length] = cy; }   // 28.11: lookup.carry
      if (anyOut) rec.out = outF;
      if (mainT) rec.nt = mainT;
      rec._keys = os.map(function (x) { return x[0]; });
      os.forEach(function (x, k) { x[1].bsmi.forEach(function (n) { bsmiObj.set(n, [out.length, k]); }); });
      out.push(rec);
    });
    return { recs: out, bsmiObj: bsmiObj, carry: carry };
  }

  // ---------------------------------------------------------------- plants (srt_geom, srt_shape, build.plant_kind)
  var FMT_SIZE = [4, 2, 1, 1];
  // srt_geom.find_decls (port-research2/kernels.js, checked equal on 34 files there); run once per kind (Python: 3 times)
  function entryOk(d, p) {
    var un = true;
    for (var i = 0; i < 9; i++) if (d[p + i] !== 255) { un = false; break; }
    if (un) for (i = 9; i < 14; i++) if (d[p + i] !== 0) { un = false; break; }
    if (un) return 2;
    if (d[p] > 3 || d[p + 13] !== 0) return 0;
    for (var k = 0; k < 4; k++) { var a = d[p + 1 + k], c = d[p + 5 + k]; if (a === 255) { if (c !== 255) return 0; } else if (a > 30 || c > 3) return 0; }
    return 1;
  }
  MB.findDecls = function (d) {
    var out = [], p = 0, n = d.length;
    while (p + 238 <= n) {
      var e1 = p + 14;
      if (d[e1 + 1] === 0 && d[e1 + 9] === 0 && entryOk(d, e1) === 1) {
        var all = true, any = false;
        for (var k = 1; k < 16; k++) { var r = entryOk(d, p + 14 * k); if (!r) { all = false; break; } if (r === 2) any = true; }
        if (all && any) { out.push(p); p += 224; continue; }
      }
      p++;
    }
    return out;
  };
  function decl(d, p) {
    var ents = [];
    for (var k = 0; k < 15; k++) {
      var e = p + 14 * k, un = true;
      for (var i = 0; i < 9; i++) if (d[e + i] !== 255) { un = false; break; }
      if (un) for (i = 9; i < 14; i++) if (d[e + i] !== 0) { un = false; break; }
      if (un) continue;
      ents.push({ fmt: d[e], attr: [d[e + 1], d[e + 2], d[e + 3], d[e + 4]], comp: [d[e + 5], d[e + 6], d[e + 7], d[e + 8]], off: [d[e + 9], d[e + 10], d[e + 11], d[e + 12]] });
    }
    return ents;
  }
  function vsize(ents) { var m = 0; ents.forEach(function (e) { for (var k = 0; k < 4; k++) if (e.attr[k] !== 255) m = Math.max(m, e.off[k] + FMT_SIZE[e.fmt]); }); return m; }
  function srtParse(d, ps) {
    var rs = ps.map(function (p) { return decl(d, p + 14); }), last = ps[ps.length - 1] + 238, dv = dvOf(d);
    function zero(a, b) { for (var i = a; i < b; i++) if (d[i]) return false; return true; }
    function rec(q) {
      if (q + 40 > d.length) return null;
      if (!zero(q, q + 8) || !zero(q + 16, q + 24) || !zero(q + 32, q + 40)) return null;
      var ri = dv.getUint32(q + 8, true), nv = dv.getUint32(q + 12, true), ni = dv.getUint32(q + 24, true), b32 = d[q + 28];
      if (ri >= rs.length || !(nv > 0 && nv < 200000) || ni === 0 || ni % 3 || b32 > 1) return null;
      return [ri, nv, ni, b32];
    }
    for (var q = last; q < d.length - 40; q += 4) {
      var chain = [], r = q, x;
      while ((x = rec(r))) { chain.push(x); r += 40; }
      if (!chain.length) continue;
      var p = r, calls = [];
      chain.forEach(function (c) { var st = vsize(rs[c[0]]), isz = c[3] ? 4 : 2, vb = p; p = (p + c[1] * st + 3) & ~3; var ib = p; p = (p + c[2] * isz + 3) & ~3; calls.push({ rs: c[0], nv: c[1], ni: c[2], b32: c[3], vb: vb, ib: ib, stride: st }); });
      if (p > d.length) continue;
      var ok = calls.every(function (c) { var mx = 0; for (var i = 0; i < c.ni; i++) { var v = c.b32 ? dv.getUint32(c.ib + 4 * i, true) : dv.getUint16(c.ib + 2 * i, true); if (v > mx) mx = v; } return mx < c.nv; });
      if (ok) return { rs: rs, calls: calls, rest: d.length - p };
    }
    throw new Error('no draw calls found');
  }
  function h2f(h) { var s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; if (e === 0) return s * m * Math.pow(2, -24); if (e === 31) return m ? NaN : s * Infinity; return s * (1 + m / 1024) * Math.pow(2, e - 15); }
  function prop(d, c, ents, pid, ncol) {  // srt_geom.prop -> Float32Array nv x ncol (the first ncol columns), or null
    var cols = {}, mx = -1;
    ents.forEach(function (e) { for (var k = 0; k < 4; k++) if (e.attr[k] === pid) { cols[e.comp[k]] = [e.fmt, e.off[k]]; mx = Math.max(mx, e.comp[k]); } });
    if (mx < 0) return null;
    var dv = dvOf(d), out = new Float32Array(c.nv * ncol);
    Object.keys(cols).forEach(function (cc) {
      cc = +cc; if (cc >= ncol) return;
      var fm = cols[cc][0], o = cols[cc][1];
      for (var i = 0; i < c.nv; i++) {
        var a = c.vb + i * c.stride + o;
        out[i * ncol + cc] = fm === 1 ? h2f(dv.getUint16(a, true)) : fm === 0 ? dv.getFloat32(a, true) : f(d[a] / 255);
      }
    });
    return out;
  }
  function hyp32(P, k) { var n = P.length / k, out = new Float32Array(n); for (var i = 0; i < n; i++) out[i] = f(Math.hypot(P[i * k], P[i * k + 2])); return out; }
  // 28.11 (the user's Redshire screenshot, 1.37: pollard willows drawn as huge opaque brown fans): the texture each draw
  // call is drawn with is its render state's own diffuse texture, as the game binds it. The .srt's string table (u32
  // count, then per string u32 0 + u32 padded length, then the strings; the first one empty) sits in the head; the
  // render states follow one another every 680 bytes from the first (findDecls finds some of them one 14-byte entry late
  // or early, never further off), each naming its 6 textures (diffuse, normal, detail, detail normal, specular, transmission) as string
  // indices (u32 index + u32 0) from 178 bytes before its vertex declaration's header. A render state naming no diffuse
  // texture draws the kind's collision meshes (the crown envelope, a solid trunk; their user strings COLLISION / SOLID):
  // the game does not draw them. Measured on every .srt of the user's 20 copied maps (176 kinds, 1 334 render states:
  // every table and texture block found; each named diffuse is the kind's leaf or bark _AM.dds). null when the layout
  // is not this one (another SpeedTree version): the kind is then read by the older rule (vertex attribute 2 = leaf).
  var RS_STRIDE = 680, RS_TEXTURES = 178;
  function srtStrings(d, end) {
    var dv = dvOf(d);
    for (var q = 16; q + 8 <= end; q += 4) {
      var n = dv.getUint32(q, true); if (n < 2 || n > 512 || q + 4 + 8 * n > end) continue;
      var s = q + 4 + 8 * n, out = [], ok = true;
      for (var k = 0; k < n && ok; k++) {
        var z = dv.getUint32(q + 4 + 8 * k, true), len = dv.getUint32(q + 8 + 8 * k, true);
        if (z !== 0 || len === 0 || len % 4 || len > 1024 || s + len > end || (k === 0 && d[s] !== 0)) { ok = false; break; }
        var t = ''; for (var j = 0; j < len && d[s + j]; j++) { var ch = d[s + j]; if (ch < 32 || ch > 126) { ok = false; break; } t += String.fromCharCode(ch); }
        out.push(t); s += len;
      }
      if (ok) return out;
    }
    return null;
  }
  function srtTextures(d, ps) {   // per render state: its diffuse texture's file name, '' for none; or null
    var S = srtStrings(d, ps[0]); if (!S) return null;
    var dv = dvOf(d), best = null, bestN = 0;
    // the first render state itself may be found an entry off: the grid whose every state reads and names most textures
    [0, -14, 14].forEach(function (shift) {
      var base = ps[0] + shift, out = [], named = 0;
      for (var i = 0; i < ps.length; i++) {
        var p = base + RS_STRIDE * i, o = p - RS_TEXTURES;
        if (Math.abs(ps[i] - p) > 14 || o < 0) return;
        for (var w = 0; w < 6; w++) if (dv.getUint32(o + 8 * w + 4, true) !== 0 || dv.getUint32(o + 8 * w, true) >= S.length) return;
        var name = S[dv.getUint32(o, true)];
        if (name && !/\.dds$/i.test(name)) return;
        if (name) named++;
        out.push(name);
      }
      if (named > bestN) { best = out; bestN = named; }
    });
    return best;
  }
  function srtLastLod(d, R, rsTex, leafName, barkName) {
    var lo = Infinity; R.calls.forEach(function (c) { lo = Math.min(lo, c.rs); });
    var start = 0; R.calls.forEach(function (c, i) { if (c.rs === lo) start = i; });
    var out = [];
    R.calls.slice(start).forEach(function (c) {
      var ents = R.rs[c.rs], pos = prop(d, c, ents, 0, 3), uv = prop(d, c, ents, 3, 2) || new Float32Array(c.nv * 2), dv = dvOf(d);
      var hint = ents.some(function (e) { return e.attr.indexOf(2) >= 0; }), idx = new Uint32Array(c.ni);
      for (var i = 0; i < c.ni; i++) idx[i] = c.b32 ? dv.getUint32(c.ib + 4 * i, true) : dv.getUint16(c.ib + 2 * i, true);
      var part = !rsTex ? (hint ? 'leaf' : 'bark') : !rsTex[c.rs] ? 'none' : rsTex[c.rs] === barkName ? 'bark' : 'leaf';
      out.push({ part: part, pos: pos, uv: uv, idx: idx, nv: c.nv });
    });
    // the older rule only: the crown envelope found by its shape (a small non-leaf mesh far from the axis)
    var best = null;
    if (!rsTex) {
      var all = []; out.forEach(function (p) { hyp32(p.pos, 3).forEach(function (v) { all.push(v); }); });
      var crown = Math.max(0.3, pct32(all, 98));
      out.forEach(function (p, i) {
        if (p.part === 'leaf' || p.nv >= 200) return;
        var h = hyp32(p.pos, 3), s = 0; for (var k = 0; k < h.length; k++) s += h[k]; var mean = s / h.length;
        if (mean > 0.45 * crown && (!best || mean >= best[0])) best = [mean, i];
      });
      if (best) out[best[1]].part = 'shell';
    }
    return { parts: out, info: { drawCalls: R.calls.length, lastLodCalls: R.calls.length - start, renderStates: R.rs.length, unreadBytes: R.rest,
      textures: rsTex ? 'render state' : 'attribute 2', collisionDropped: out.filter(function (p) { return p.part === 'none'; }).length } };
  }
  function interp(x, xp, fp) {
    var n = xp.length; if (x <= xp[0]) return x < xp[0] ? fp[0] : fp[0];
    if (x >= xp[n - 1]) return fp[n - 1];
    var j = 0; while (xp[j + 1] <= x) j++;
    if (xp[j] === x) return fp[j];
    return (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j]) * (x - xp[j]) + fp[j];
  }
  var SECT = 8, RINGS = 8, MIN_POINTS = 300, TWO_PI32 = f(2 * Math.PI);
  function hull(pts, lo, hi) {  // srt_shape.hull
    var n = pts.length / 3, ys = [], step = (hi[1] - lo[1]) / (RINGS - 1), k, s, i;
    for (k = 0; k < RINGS; k++) ys.push(k * step + lo[1]); ys[RINGS - 1] = hi[1];
    var r = []; for (k = 0; k < RINGS; k++) { r.push([]); for (s = 0; s < SECT; s++) r[k].push(0); }
    var half = 0.5 * Math.max(hi[0] - lo[0], hi[2] - lo[2]);
    if (n >= MIN_POINTS) {
      var sec = new Int32Array(n), dist = new Float32Array(n);
      for (i = 0; i < n; i++) {
        var dx = pts[i * 3], dz = pts[i * 3 + 2], a = f(Math.atan2(dz, dx)), m = a % TWO_PI32;
        if (m !== 0 && (m < 0) !== (TWO_PI32 < 0)) m = f(m + TWO_PI32); else if (m === 0) m = 0;
        var ang = f(f(m / TWO_PI32) * SECT); sec[i] = Math.min(SECT - 1, Math.trunc(ang)); dist[i] = f(Math.hypot(dx, dz));
      }
      var band = (hi[1] - lo[1]) / (RINGS - 1), ring = [];
      for (k = 0; k < RINGS; k++) {
        var y = ys[k], sel = [], bySec = []; for (s = 0; s < SECT; s++) bySec.push([]);
        for (i = 0; i < n; i++) if (Math.abs(pts[i * 3 + 1] - y) <= band * 0.75) { sel.push(dist[i]); bySec[sec[i]].push(dist[i]); }
        ring.push(sel.length >= 5 ? pct32(sel, 92) : NaN);
        for (s = 0; s < SECT; s++) r[k][s] = bySec[s].length >= 4 ? pct32(bySec[s], 92) : NaN;
      }
      var good = [], gv = []; ring.forEach(function (v, j) { if (isFinite(v)) { good.push(j); gv.push(v); } });
      ring = ring.map(function (v, j) { return good.length ? interp(j, good, gv) : 0; });
      ring[RINGS - 1] = Math.min(ring[RINGS - 1], 0.25 * ring[RINGS - 2]);
      var rmax = -Infinity;
      for (k = 0; k < RINGS; k++) for (s = 0; s < SECT; s++) { var v = isFinite(r[k][s]) ? r[k][s] : ring[k]; v = 0.5 * v + 0.5 * ring[k]; if (k === RINGS - 1) v = ring[k]; r[k][s] = v; }
      for (k = 0; k < RINGS; k++) for (s = 0; s < SECT; s++) if (r[k][s] > rmax) rmax = r[k][s];
      if (rmax > 0) { var fac = Math.min(2.0, Math.max(1.0, half / rmax)); for (k = 0; k < RINGS; k++) for (s = 0; s < SECT; s++) r[k][s] *= fac; }
    } else {
      for (k = 0; k < RINGS; k++) { var fr = (ys[k] - lo[1]) / Math.max(1e-6, hi[1] - lo[1]), val = half * Math.max(0.15, Math.sqrt(Math.max(0.0, 1 - Math.pow((fr - 0.4) / 0.6, 2)))); for (s = 0; s < SECT; s++) r[k][s] = val; }
    }
    for (s = 0; s < SECT; s++) r[0][s] = Math.max(r[0][s], 0.0);
    return { ys: ys, r: r };
  }
  // the kind's own product (no textures, no map-dependent fields): built once per .srt path + CRC
  function kindProduct(d, path) {
    once('srt', path);
    if (!(d[0] === 0x53 && d[1] === 0x52 && d[2] === 0x54 && d[3] === 0x20 && d[4] === 0x30 && d[5] === 0x36 && d[6] === 0x2e)) throw new Error('not SRT 06: ' + path);
    var dv = dvOf(d), a = [0, 1, 2].map(function (k) { return dv.getFloat32(20 + 4 * k, true); }), b = [0, 1, 2].map(function (k) { return dv.getFloat32(32 + 4 * k, true); });
    var lo = a.map(function (v, k) { return Math.min(v, b[k]); }), hi = a.map(function (v, k) { return Math.max(v, b[k]); });
    var ps = MB.findDecls(d), R = srtParse(d, ps);
    var head = latin(d.subarray(0, ps[0])), names = [], re = /([A-Za-z0-9_\-.]+\.dds)\x00/g, mm;
    while ((mm = re.exec(head))) names.push(mm[1]);
    var am = names.filter(function (n) { return /_AM\.dds$/.test(n) && n.toLowerCase().indexOf('billboard') < 0; });
    var leaf = am.filter(function (n) { return n.toLowerCase().indexOf('bark') < 0; })[0] || am[0] || null, bark = am.filter(function (n) { return n.toLowerCase().indexOf('bark') >= 0; })[0] || null;
    var rsTex = srtTextures(d, ps), L = srtLastLod(d, R, rsTex, leaf, bark);
    var shells = L.parts.filter(function (p) { return p.part === 'shell'; }).length, parts = L.parts.filter(function (p) { return p.part !== 'shell' && p.part !== 'none'; });
    var geo = parts.map(function (p) {
      var u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (var i = 0; i < p.nv; i++) { var u = p.uv[i * 2], v = p.uv[i * 2 + 1]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      var m1 = f(-0.1), m2 = f(1.1), qp = quant64(p.pos, 3), qu = quant64(p.uv, 2), i32 = p.nv >= 65536, I = i32 ? Uint32Array.from(p.idx) : Uint16Array.from(p.idx);
      // smallCard: the older rule's guess that a small card read as bark is a leaf (never with the render states' word)
      return { part: p.part, smallCard: !rsTex && u0 > m1 && u1 < m2 && v0 > m1 && v1 < m2 && p.nv < 64, n: p.nv, i: I, i32: i32, nt: p.idx.length / 3,
        p: qp.q, pmin: qp.min, prange: qp.range, uv: qu.q, uvmin: qu.min, uvrange: qu.range };
    });
    var all = [];
    R.calls.forEach(function (c) { var pp = prop(d, c, R.rs[c.rs], 0, 3); for (var i = 0; i < pp.length; i++) all.push(pp[i]); });
    var H = hull(all, lo, hi), hz = []; parts.forEach(function (p) { hyp32(p.pos, 3).forEach(function (v) { hz.push(v); }); });
    var crown = pct32(hz, 98), r3 = function (v) { return pyRound(v, 3); };
    return { name: path.split('/').pop().split('.srt').join(''), lo: lo.map(r3), hi: hi.map(r3), ys: H.ys.map(r3), r: H.r.map(function (row) { return row.map(r3); }),
      crown: r3(crown), geo: geo, leafName: leaf, barkName: bark, srt: L.info, shellsDropped: shells, tris: geo.reduce(function (s, g) { return s + g.nt; }, 0) };
  }
  // dds.decode: RGBA of the first level no larger than max_size; the average colour as plant_kind computes it
  var LEAF_MAX = 256;   // the leaves' texture, px (22.12: was 128; map-raw.js, map_raw.py copy from it down)
  function plantTexture(data, size, path) {
    once('dds rgba', path + ' ' + size);
    var H = ddsHead(data); if (!H) return null;
    var four = H.four === 'DX10' ? ({ 71: 'DXT1', 72: 'DXT1', 74: 'DXT3', 75: 'DXT3', 77: 'DXT5', 78: 'DXT5' })[H.fmt] : H.four, bs = four === 'DXT1' ? 8 : (four === 'DXT3' || four === 'DXT5') ? 16 : 0;
    if (!(H.pf & 4) || !bs) return null;
    var ww = H.w, hh = H.h, p = H.p, P = new Float64Array(12), A = new Float64Array(8);
    for (var l = 0; l < H.mips; l++) {
      var bw = Math.max(1, (ww + 3) >> 2), bh = Math.max(1, (hh + 3) >> 2);
      if (Math.max(ww, hh) <= size || l === H.mips - 1) {
        var w = Math.max(1, ww), h = Math.max(1, hh), img = new Uint8Array(w * h * 4);
        for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) {
          var q = p + (by * bw + bx) * bs, c = q + bs - 8, four4 = pal(data[c] | data[c + 1] << 8, data[c + 2] | data[c + 3] << 8, P);
          var bits = (data[c + 4] | data[c + 5] << 8 | data[c + 6] << 16 | data[c + 7] << 24) >>> 0, ab = null;
          if (four === 'DXT5') {
            var a0 = data[q], a1 = data[q + 1], big = a0 > a1; A[0] = a0; A[1] = a1;
            for (var i = 1; i < 7; i++) A[1 + i] = big ? ((7 - i) * a0 + i * a1) / 7 : 0;
            if (!big) { for (i = 1; i < 5; i++) A[1 + i] = ((5 - i) * a0 + i * a1) / 5; A[6] = 0; A[7] = 255; }
            ab = [data[q + 2], data[q + 3], data[q + 4], data[q + 5], data[q + 6], data[q + 7]];
          }
          for (var t = 0; t < 16; t++) {
            var y = by * 4 + (t >> 2), x = bx * 4 + (t & 3); if (x >= w || y >= h) continue;
            var ci = (bits >>> (2 * t)) & 3, o = (y * w + x) * 4, al;
            if (four === 'DXT5') { var bit = 3 * t, v = 0; for (var z = 0; z < 3; z++) { var bb = bit + z; v |= ((ab[bb >> 3] >> (bb & 7)) & 1) << z; } al = A[v]; }
            else if (four === 'DXT3') al = ((data[q + (t >> 1)] >> (4 * (t & 1))) & 15) * 17;
            else al = (ci === 3 && !four4) ? 0 : 255;
            img[o] = Math.min(255, Math.max(0, P[ci * 3])); img[o + 1] = Math.min(255, Math.max(0, P[ci * 3 + 1])); img[o + 2] = Math.min(255, Math.max(0, P[ci * 3 + 2])); img[o + 3] = Math.min(255, Math.max(0, al));
          }
        }
        var sr = 0, sg = 0, sb = 0, sa = 0;
        for (i = 0; i < w * h; i++) { var wa = img[i * 4 + 3] / 255.0; sr += img[i * 4] * wa; sg += img[i * 4 + 1] * wa; sb += img[i * 4 + 2] * wa; sa += img[i * 4 + 3]; }
        var den = Math.max(1.0, sa / 255.0);
        return { w: w, h: h, rgba: img, avg: [sr / den, sg / den, sb / den].map(function (c) { return pyRound(c / 255, 3); }) };
      }
      p += bw * bh * bs; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1);
    }
    return null;
  }
  MB.plantTexture = plantTexture;
  // ---- 22.12.2026: THE FAR FOREST AND HOUSES (outputs/far-relief-look-2026-12-22): what the game grows on the outland.
  // flora.xml's speedgrass: populations by ground tile (tileType), each with layers: a model, its density a m2, its size
  // (scale +- scaleDeviation), the distances it is drawn at (startat..range), a slope range. The game's own places come from
  // a seed not read; ours from a seed of our own, always the same. The rules kept: only where the near cascade's leading
  // tile is the population's, within the layer's distances - counted from the border, since the game's camera stays inside -,
  // within the slopes (the layer's own, else the population's); none on the map's own ground (its chunks), none under water
  // or under a mountain of the backdrop. Not used: densityMin and sizeLimit (their meaning is not read), alignToSurface.
  // They stand on the relief as it is drawn (taken down under mountains), their feet along its slope (gx, gz: its rise a
  // metre). A tree is cards of 2..16 triangles, each corner = the card's foot + an offset toward the camera's right and up
  // (vertex attribute 4); a house has none. All the map's hold FLORA_MOST of its triangles `total`: past it thinned, the
  // farther the more. -> { models: [{ name, tex, pos, off (or null), uv, idx, nt, h, at: { n: four quarters' counts,
  // a: [x, y, z, size, sin, cos, gx, gz] each, nearest the map first } }], textures: [plantTexture], tris, asked } or null
  var FLORA_MOST = 0.05, FLORA_NEAR = 10, FLORA_THIN = 800;   // the last: metres at which the thinning's weight has halved
  function floraRules(raw, tiles) {   // -> per ground tile [{ model, density, scale, dev, from, to, steep: [sin, sin] }]
    var sg = MB.packedXml(raw.get('flora.xml'), 'flora.xml').find('speedgrass'), out = [], kids = function (e, t) { return e ? e.kids.filter(function (k) { return k.tag === t; }) : []; };
    var num = function (e, t, d) { var v = parseFloat(e.findtext(t)); return isFinite(v) ? v : d; };
    kids(sg, 'population').forEach(function (p) {
      var on = kids(p, 'tileType').map(function (t) { return tiles.indexOf((t.text || '').trim().toLowerCase()); }).filter(function (i) { return i >= 0; });
      if (on.length) kids(p, 'grassType').forEach(function (g) { kids(g, 'layer').forEach(function (l) {
        var r = { model: (l.findtext('model') || '').trim().toLowerCase(), density: num(l, 'density', 0), scale: num(l, 'scale', 1), dev: num(l, 'scaleDeviation', 0), from: num(l, 'startat', 0), to: num(l, 'range', 0) };
        var sin = function (t, d) { return Math.sin(Math.max(0, Math.min(90, num(g, t, num(p, t, d)))) * Math.PI / 180); };
        r.steep = [(p.findtext('enableSlopeMin') || '').trim() === 'true' ? sin('slopeMin', 0) : 0, sin('slopeMax', 90)];
        if (r.model && r.density > 0 && r.to > r.from) on.forEach(function (i) { (out[i] || (out[i] = [])).push(r); });
      }); });
    });
    return out;
  }
  function floraModel(d, path) {   // a far model's one mesh: its whole first LOD
    var ps = MB.findDecls(d), R = srtParse(d, ps), c = R.calls.reduce(function (a, b) { return b.rs < a.rs ? b : a; }), E = R.rs[c.rs], dv = dvOf(d), idx = new Uint16Array(c.ni);
    if (c.b32) return null;
    for (var i = 0; i < c.ni; i++) idx[i] = dv.getUint16(c.ib + 2 * i, true);
    var q = prop(d, c, E, 4, 2), pos = prop(d, c, E, 0, 3), uv = prop(d, c, E, 3, 2), h = 0, r = 0, card = !!q && q.some(function (v) { return Math.abs(v) > 0.01; }), names = srtTextures(d, ps);
    if (!pos || !uv) return null;
    for (i = 0; i < c.nv; i++) { h = Math.max(h, pos[i * 3 + 1] + (card ? q[i * 2 + 1] : 0)); r = Math.max(r, Math.hypot(pos[i * 3], pos[i * 3 + 2]) + (card ? Math.abs(q[i * 2]) : 0)); }
    return { name: path.split('/').pop(), pos: pos, off: card ? q : null, uv: uv, idx: idx, nt: c.ni / 3, h: h, r: r, picture: path.slice(0, path.lastIndexOf('/') + 1) + ((names && names[c.rs]) || '').toLowerCase() };
  }
  // the height and slope of a drawn relief mesh at a point: at(x, z, out) -> out[0..2] = height, rise a m along x and z; false outside
  function onMesh(P, I, e) {
    var C = 50, nx = Math.ceil((e[3] - e[0]) / C) + 1, nz = Math.ceil((e[5] - e[2]) / C) + 1, head = new Int32Array(nx * nz).fill(-1), next = [], tri = [], q, i, j;
    for (q = 0; q < I.length; q += 3) {
      var a = I[q] * 3, b = I[q + 1] * 3, c = I[q + 2] * 3, x0 = Math.min(P[a], P[b], P[c]), x1 = Math.max(P[a], P[b], P[c]), z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]), z1 = Math.max(P[a + 2], P[b + 2], P[c + 2]);
      for (j = Math.floor((z0 - e[2]) / C); j <= Math.floor((z1 - e[2]) / C); j++) for (i = Math.floor((x0 - e[0]) / C); i <= Math.floor((x1 - e[0]) / C); i++) { next.push(head[j * nx + i]); tri.push(q); head[j * nx + i] = tri.length - 1; }
    }
    return function (x, z, out) {
      if (x < e[0] || x > e[3] || z < e[2] || z > e[5]) return false;
      for (var k = head[Math.floor((z - e[2]) / C) * nx + Math.floor((x - e[0]) / C)]; k >= 0; k = next[k]) {
        var a = I[tri[k]] * 3, b = I[tri[k] + 1] * 3, c = I[tri[k] + 2] * 3, bx = P[b] - P[a], bz = P[b + 2] - P[a + 2], cx = P[c] - P[a], cz = P[c + 2] - P[a + 2], D = bx * cz - cx * bz;
        if (!D) continue;
        var X = x - P[a], Z = z - P[a + 2], s = (X * cz - cx * Z) / D, t = (bx * Z - X * bz) / D; if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
        var by = P[b + 1] - P[a + 1], cy = P[c + 1] - P[a + 1];
        out[0] = P[a + 1] + s * by + t * cy; out[1] = (by * cz - cy * bz) / D; out[2] = (cy * bx - by * cx) / D; return true;
      }
      return false;
    };
  }
  MB.farFlora = function (raw, A, RU, total) {
    var F = A.far, X = F.tex; if (!X || !F.nrm || !raw.has('flora.xml')) return null;
    var files = raw.manifest.files, tiles = [], srt = {}, pics = {}, models = [], textures = [], i, j, k;
    files.forEach(function (e) {
      if (/^outland\/tiles\//.test(e.name)) tiles[e.tile] = e.path.toLowerCase();
      if (/^outland\/flora\/t\d+\.dds$/.test(e.name)) pics[e.path.toLowerCase()] = e.name; else if (/^outland\/flora\//.test(e.name)) srt[e.path.toLowerCase()] = e.name;
    });
    var rules = floraRules(raw, tiles), byName = {}, seed = MB.fnv(A.arena);
    function model(p) {
      if (p in byName) return byName[p];
      var m = srt[p] && raw.has(srt[p]) ? floraModel(raw.get(srt[p]), p) : null, n = m && pics[m.picture];
      if (n && raw.has(n)) {
        var at = textures.findIndex(function (t) { return t.path === m.picture; });
        if (at < 0) { var t = plantTexture(raw.get(n), 256, m.picture); if (t) { t.path = m.picture; at = textures.push(t) - 1; } }
        if (at >= 0) { m.tex = at; m.list = []; return byName[p] = models[models.push(m) - 1]; }
      }
      return byName[p] = null;   // no model or no picture: left out
    }
    rules.forEach(function (l) { l.forEach(function (r) { r.m = model(r.model); }); });
    function rnd() { seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    var own = A.glob.extent, bx = A.box, keep = [Math.min(own[0], bx[0]) - FLORA_NEAR, Math.min(own[1], bx[1]) - FLORA_NEAR, Math.max(own[2], bx[2]) + FLORA_NEAR, Math.max(own[3], bx[3]) + FLORA_NEAR];
    var c = F.cascade, cw = (c[3] - c[0]) / X.w, ch = (c[5] - c[2]) / X.h, ar = A.arenaBox, wet = MB.waterBodies(raw), N = F.nrm, on = onMesh(RU && RU.far ? RU.far.pos : F.pos, F.idx, F.ext), over = RU && RU.over, g = [0, 0, 0], tris = 0;
    for (j = 0; j < X.h; j++) for (i = 0; i < X.w; i++) {
      var L = rules[X.tiles[j * X.w + i] >> 8 & 15]; if (!L) continue;
      for (k = 0; k < L.length; k++) {
        var r = L[k], n = r.density * cw * ch; if (!r.m) continue;
        for (n += rnd(); n >= 1; n--) {
          var x = c[0] + (i + rnd()) * cw, z = c[5] - (j + rnd()) * ch, turn = rnd() * 6.2831853, size = r.scale + (rnd() * 2 - 1) * r.dev, luck = rnd();
          if (x > keep[0] && x < keep[2] && z > keep[1] && z < keep[3]) continue;
          var dx = Math.max(ar[0] - x, x - ar[2], 0), dz = Math.max(ar[1] - z, z - ar[3], 0), d = Math.sqrt(dx * dx + dz * dz); if (d < r.from || d >= r.to || !(size > 0.05)) continue;
          var q = (Math.min(N.h - 1, Math.floor((j + 0.5) / X.h * N.h)) * N.w + Math.min(N.w - 1, Math.floor((i + 0.5) / X.w * N.w))) * 2, st = Math.hypot(N.d[q] - 128, N.d[q + 1] - 128) / 127;
          if (st < r.steep[0] || st > r.steep[1] || !on(x, z, g)) continue;
          if (wet.some(function (w) { return x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && g[0] < w.y + 0.5; })) continue;
          if (over) { var oi = Math.floor((x - over.g.x0) / over.g.c), oj = Math.floor((z - over.g.z0) / over.g.c); if (over.top[Math.min(over.g.nz - 1, oj) * over.g.nx + Math.min(over.g.nx - 1, oi)] > g[0]) continue; }
          // a house stands as deep as its lowest corner asks for
          r.m.list.push([x, r.m.off ? g[0] : g[0] - Math.hypot(g[1], g[2]) * r.m.r * size * 0.5, z, size, Math.sin(turn), Math.cos(turn), r.m.off ? g[1] : 0, r.m.off ? g[2] : 0, d, luck]);
          tris += r.m.nt;
        }
      }
    }
    var asked = tris, most = total * FLORA_MOST, hold = Infinity;
    if (tris > most) {   // the share kept of each: hold / (1 + d / FLORA_THIN), at most 1
      var lo = 0, hi = 1; while (left(hi) < most) hi *= 2;
      for (k = 0; k < 24; k++) { var mid = (lo + hi) / 2; if (left(mid) < most) lo = mid; else hi = mid; }
      hold = lo;
    }
    function left(h) { return models.reduce(function (s, m) { return s + m.nt * m.list.reduce(function (n, p) { return n + Math.min(1, h / (1 + p[8] / FLORA_THIN)); }, 0); }, 0); }
    tris = 0; var mx = (ar[0] + ar[2]) / 2, mz = (ar[1] + ar[3]) / 2;
    models.forEach(function (m) {
      var part = function (p) { return (p[0] > mx ? 1 : 0) + (p[2] > mz ? 2 : 0); }, l = m.list.filter(function (p) { return p[9] < hold / (1 + p[8] / FLORA_THIN); }).sort(function (a, b) { return part(a) - part(b) || a[8] - b[8]; });
      m.at = { n: [0, 0, 0, 0], a: new Float32Array(l.length * 8) };
      l.forEach(function (p, i) { m.at.n[part(p)]++; m.at.a.set(p.slice(0, 8), i * 8); });
      tris += l.length * m.nt; delete m.list; delete m.picture; delete m.r;
    });
    models = models.filter(function (m) { return m.at.a.length; });
    return models.length ? { models: models, textures: textures, tris: tris, asked: asked } : null;
  };
  MB.plantKind = kindProduct;   // tests/test_plant_textures.cjs
  function plants(P, S, box, arena, destr, bush, bit, numbered, stats) {
    var T = S.sptr, kinds = [], kindIndex = {}, groups = new Map(), rows = [], treeRef = new Map(), kindKeys = [];
    for (var n = 0; n < T.n; n++) {
      var x = T.m[n * 16 + 12], z = T.m[n * 16 + 14];
      if (!(box[0] <= x && x <= box[2] && box[1] <= z && z <= box[3])) continue;
      if (!((T.mask[n] >>> bit) & 1)) { stats['not in this gameplay (mask)'] = (stats['not in this gameplay (mask)'] || 0) + 1; continue; }
      var path = S.st.has(T.res[n]) ? S.st.get(T.res[n]) : '?';
      if (!(path in kindIndex)) {
        var k = P.get('kind', path, KIND_V, function (d) { return kindProduct(d, path); });
        if (k) {
          var folder = path.slice(0, path.lastIndexOf('/')), tex = {}, texKeys = {};
          [['leaf', k.leafName, LEAF_MAX], ['bark', k.barkName, 64]].forEach(function (x) {
            if (!x[1]) return;
            var tp = folder + '/' + x[1], img = P.get('ptex', tp, x[2], function (data) { return plantTexture(data, x[2], tp); });
            if (img) { tex[x[0]] = { file: x[1], w: img.w, h: img.h, rgba: img.rgba, avg: img.avg }; texKeys[x[0]] = P.key('ptex', tp, x[2]); }
          });
          var dd = destr[path.slice(0, path.lastIndexOf('.')).toLowerCase()] || {};
          var geo = k.geo.map(function (g) {
            var t = (g.part === 'leaf' || tex.bark) ? g.part : 'leaf';
            if (g.part === 'bark' && tex.bark && g.smallCard) t = 'leaf';
            return { part: g.part, tex: t, n: g.n, i: g.i, i32: g.i32, nt: g.nt, p: g.p, pmin: g.pmin, prange: g.prange, uv: g.uv, uvmin: g.uvmin, uvrange: g.uvrange };
          });
          kindIndex[path] = kinds.length;
          kinds.push({ name: k.name, path: path, lo: k.lo, hi: k.hi, ys: k.ys, r: k.r, crown: k.crown, geo: geo, tex: tex, inBushesXml: bush.indexOf(k.name.toLowerCase()) >= 0,
            density: dd.density == null ? null : dd.density, destructible: dd.kind || null, srt: k.srt, shellsDropped: k.shellsDropped, tris: k.tris });
          kindKeys.push({ kind: P.key('kind', path, KIND_V), tex: texKeys });
        } else kindIndex[path] = null;
      }
      var ki = kindIndex[path];
      if (ki == null) { stats['kind unreadable'] = (stats['kind unreadable'] || 0) + 1; continue; }
      var kk = kinds[ki], cls = kk.inBushesXml ? 'bush' : (numbered.has(n) ? 'tree' : 'fixed');
      var outside = !(arena[0] <= x && x <= arena[2] && arena[1] <= z && z <= arena[3]), gk = ki + '|' + cls + '|' + outside;
      if (!groups.has(gk)) { groups.set(gk, { kind: ki, cls: cls, outside: outside, g: groups.size }); rows.push([]); }
      var g = groups.get(gk).g;
      treeRef.set(n, [g, rows[g].length]);
      var m = T.m, o = n * 16; rows[g].push([m[o], m[o + 1], m[o + 2], m[o + 4], m[o + 5], m[o + 6], m[o + 8], m[o + 9], m[o + 10], x, m[o + 13], z]);
      var sk = cls + ' ' + (outside ? 'outside' : 'inside'); stats[sk] = (stats[sk] || 0) + 1;
    }
    var out = [];
    groups.forEach(function (G) { var r = rows[G.g], a = new Float32Array(r.length * 12); r.forEach(function (row, j) { a.set(row, j * 12); }); out.push({ kind: G.kind, cls: G.cls, outside: G.outside, n: r.length, m: a }); });
    kinds.forEach(function (k, ki) { k.count = {}; ['tree', 'bush', 'fixed'].forEach(function (c) { k.count[c] = out.reduce(function (s, o) { return s + (o.kind === ki && o.cls === c ? o.n : 0); }, 0); }); });
    return { trees: { kinds: kinds, groups: out, stats: stats }, treeRef: treeRef, kindKeys: kindKeys };
  }

  // ---------------------------------------------------------------- the edge of the map and the backdrop (22.12.2026, the user's Lakeville)
  // The game stands cliffs, slopes and mountains round every map, up to 60 km wide, and the far forest on them: flat cards, 23 a
  // model, whose models lie on the map's ground, on its edge and beyond it alike. What of it the map's own pass can draw is an
  // object like any other; what runs past what that pass reaches (PASS m beyond the box), and what stands wholly
  // beyond, goes to M.backdrop, which the page draws in the far scene with the far relief alone. But trees and houses of the map
  // stand on such giants too, and nothing may hang when the backdrop is not drawn: the part of the giant within the box stays
  // with the objects as well (rec.near, shown while the backdrop is not). With the extent 'border' everything has faded out at
  // the box's edge (sky.js fade): what runs more than the margin past it is cut there (cutRec) - else its faded rest would
  // stand before the map seen from outside, and shade it. Both kinds of parts are cut along the playable border too: what lies
  // beyond is dimmed or hidden by its place, not by the model's origin.
  // A CARD goes by what is under its foot (the middle of its lower edge): no more than SEAT_REACH m above the map's own terrain - it
  // stays with the map's objects (M.visual, drawn always); else it stands on the mountains and goes with them. Each part of a
  // model's placements is one baked record (one placement, positions in game axes).
  var SEAT_REACH = 3;
  var UNIT = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  // the ground's height at (x, z) on the built terrain grid (bilinear), or null beyond it
  function gridHeight(t, x, z) {
    var a = (x - t.x0) / t.cell, b = (z - t.z0) / t.cell; if (!(a >= 0 && b >= 0 && a <= t.nx - 1 && b <= t.nz - 1)) return null;
    var i = Math.min(t.nx - 2, Math.floor(a)), j = Math.min(t.nz - 2, Math.floor(b)), u = a - i, v = b - j, h = t.heights, q = j * t.nx + i;
    return t.hmin + ((h[q] * (1 - u) + h[q + 1] * u) * (1 - v) + (h[q + t.nx] * (1 - u) + h[q + t.nx + 1] * u) * v) / 100;
  }
  // the cards of a record (visualModels'): triangles joined by a common corner -> [[index of rec.i, ...], ...]
  function cardsOf(rec) {
    var of = [], at = new Map(), cards = [];
    for (var q = 0; q < rec.i.length; q += 3) {
      var ks = [0, 1, 2].map(function (c) { var v = rec.i[q + c] * 3; return rec.p[v] + ',' + rec.p[v + 1] + ',' + rec.p[v + 2]; }), to = null;
      ks.forEach(function (k) { var c = at.get(k); if (c === undefined) return; while (of[c] !== c) c = of[c]; if (to === null) to = c; else of[Math.max(c, to)] = to = Math.min(c, to); });
      if (to === null) { to = cards.length; of.push(to); cards.push([]); }
      ks.forEach(function (k) { at.set(k, to); }); cards[to].push(q);
    }
    cards.forEach(function (c, n) { var r = n; while (of[r] !== r) r = of[r]; if (r !== n) { cards[r] = cards[r].concat(c); cards[n] = null; } });
    return cards.filter(Boolean);
  }
  // the cards of rec for which want(foot [x, y, z], k its placement) holds, over all its placements, as one record; null: none
  function bakeCards(rec, want) {
    var cards = cardsOf(rec), pos = [], src = [], I = [], n = 0;
    for (var k = 0; k < rec.n; k++) {
      var m = rec.m.subarray(k * 12, k * 12 + 12);
      cards.forEach(function (c) {
        var own = new Map(), tri = [], low = [];
        c.forEach(function (q) { for (var j = 0; j < 3; j++) { var v = rec.i[q + j]; if (!own.has(v)) own.set(v, own.size); tri.push(own.get(v)); } });
        var P = Array.from(own.keys()).map(function (v) {
          var p = [0, 1, 2].map(function (a) { return rec.pmin[a] + rec.p[v * 3 + a] / 65535 * rec.prange[a]; });
          return [0, 1, 2].map(function (a) { return p[0] * m[a] + p[1] * m[3 + a] + p[2] * m[6 + a] + m[9 + a]; });
        });
        P.slice().sort(function (a, b) { return a[1] - b[1]; }).forEach(function (p) {   // the two lowest corners
          if (low.length < 2 && !low.some(function (o) { return Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < 0.05; })) low.push(p);
        });
        if (!want([0, 1, 2].map(function (a) { return (low[0][a] + low[low.length - 1][a]) / 2; }), k)) return;
        n++;
        tri.forEach(function (t) { I.push(src.length + t); });
        P.forEach(function (p) { pos.push(p[0], p[1], p[2]); }); own.forEach(function (_, v) { src.push(v); });
      });
    }
    if (!n) return null;
    var q = quant32(Float32Array.from(pos), 3, f(1e-4)), idx = src.length < 65536 ? Uint16Array.from(I) : Uint32Array.from(I);
    var pick = function (a, w) { var o = new a.constructor(src.length * w); src.forEach(function (v, i) { for (var c = 0; c < w; c++) o[i * w + c] = a[v * w + c]; }); return o; };
    var out = Object.assign({}, rec, { n: 1, nv: src.length, nt: idx.length / 3, pmin: q.min, prange: q.range, p: q.q, uv: pick(rec.uv, 2), tile: pick(rec.tile, 1),
      i: idx, i32: src.length >= 65536, m: Float32Array.from(UNIT), nrm: storedNormals(q, idx), cards: n });
    if (rec.out && Array.from(rec.out).every(Boolean)) out.out = Uint8Array.of(1); else delete out.out;
    out.runs = [[rec.runs[rec.runs.length - 1][0], 0]];
    return out;
  }
  // the part of rec's placement k over the rectangles `rects` ([x0, z0, x1, z1], apart from each other) as one record in game axes,
  // `out`: it lies beyond the playable border; null: nothing there. Triangles across an edge are cut along it, a new
  // corner's texture coordinates and normal between its neighbours'; the outer side of a mirrored placement stays the outer
  function cutRec(rec, k, rects, out) {
    var W = MB.placedVertices(rec, k), m = rec.m.subarray(k * 12, k * 12 + 12), I = rec.i.slice(), R = rec.rock, a, q;
    if (m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0) for (q = 0; q < I.length; q += 3) { a = I[q + 1]; I[q + 1] = I[q + 2]; I[q + 2] = a; }
    var N = storedNormals(quant32(W, 3, f(1e-4)), I), at = new Map(), V = [], src = [], J = [], runs = [];
    function corner(v) {   // x y z | uv | uv2 | normal
      return [W[v * 3], W[v * 3 + 1], W[v * 3 + 2], rec.uv[v * 2], rec.uv[v * 2 + 1], R ? R.uv2[v * 2] : 0, R ? R.uv2[v * 2 + 1] : 0, N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
    }
    function side(P, axis, lim, sign) {   // the polygon P on one side of a line
      var o = [];
      P.forEach(function (p, i) {
        var n = P[(i + 1) % P.length], dp = (p[axis] - lim) * sign, dn = (n[axis] - lim) * sign;
        if (dp >= 0) o.push(p);
        if (dp > 0 && dn < 0 || dp < 0 && dn > 0) { var t = dp / (dp - dn), c = p.map(function (x, j) { return x + (n[j] - x) * t; }); c[axis] = lim; o.push(c); }
      });
      return o;
    }
    for (q = 0; q < I.length; q += 3) {
      rec.runs.forEach(function (r) { if (q === r[1]) runs.push([r[0], J.length]); });
      var v = [I[q], I[q + 1], I[q + 2]], x = v.map(function (i) { return W[i * 3]; }), z = v.map(function (i) { return W[i * 3 + 2]; });
      var bx = [Math.min.apply(null, x), Math.min.apply(null, z), Math.max.apply(null, x), Math.max.apply(null, z)];
      rects.forEach(function (r) {
        if (bx[2] <= r[0] || bx[0] >= r[2] || bx[3] <= r[1] || bx[1] >= r[3]) return;
        if (bx[0] >= r[0] && bx[2] <= r[2] && bx[1] >= r[1] && bx[3] <= r[3]) { v.forEach(function (i) { if (!at.has(i)) { at.set(i, V.length); V.push(corner(i)); src.push(i); } J.push(at.get(i)); }); return; }
        var P = side(side(side(side(v.map(corner), 0, r[0], 1), 0, r[2], -1), 2, r[1], 1), 2, r[3], -1), n0 = V.length;
        if (P.length < 3) return;
        P.forEach(function (p) { V.push(p); src.push(v[0]); });
        for (var c = 2; c < P.length; c++) J.push(n0, n0 + c - 1, n0 + c);
      });
    }
    if (!J.length) return null;
    var nv = V.length, pos = new Float32Array(nv * 3), uv = new Uint16Array(nv * 2), uv2 = new Uint16Array(nv * 2), nrm = new Int16Array(nv * 3);
    V.forEach(function (p, i) {
      var l = Math.sqrt(p[7] * p[7] + p[8] * p[8] + p[9] * p[9]) || 1;
      for (var c = 0; c < 3; c++) { pos[i * 3 + c] = p[c]; nrm[i * 3 + c] = Math.round(p[7 + c] / l * 32767); }
      for (c = 0; c < 2; c++) { uv[i * 2 + c] = Math.round(p[3 + c]); uv2[i * 2 + c] = Math.round(p[5 + c]); }
    });
    var Q = quant32(pos, 3, f(1e-4)), pick = function (A) { return A.constructor.from(src, function (i) { return A[i]; }); };
    var o = Object.assign({}, rec, { n: 1, nv: nv, nt: J.length / 3, pmin: Q.min, prange: Q.range, p: Q.q, uv: uv, tile: pick(rec.tile), i: nv < 65536 ? Uint16Array.from(J) : Uint32Array.from(J), i32: nv >= 65536, m: Float32Array.from(UNIT), nrm: nrm });
    if (R) o.rock = Object.assign({}, R, { uv2: uv2, mat: pick(R.mat) });
    if (rec.mod) o.mod = pick(rec.mod);
    o.runs = runs.filter(function (r, i) { return r[1] < (i + 1 < runs.length ? runs[i + 1][1] : J.length); });
    if (out) o.out = Uint8Array.of(1); else delete o.out;
    return o;
  }
  // `box` without the hole, as rectangles
  function around(box, hole) {
    return [[box[0], box[1], hole[0], box[3]], [hole[2], box[1], box[2], box[3]], [hole[0], box[1], hole[2], hole[1]], [hole[0], hole[3], hole[2], box[3]]].filter(function (r) { return r[2] > r[0] && r[3] > r[1]; });
  }
  // the records of V (visualModels') that hold the objects of `placed` for which of(object) holds, each replaced by
  // make(record, its objects' keys by placement) -> records; those objects leave V.index
  function remake(V, placed, of, make) {
    var keys = new Map(), to = [], kept = [];
    placed.forEach(function (o, key) { var r = of(o) && V.index.get(key); if (r) { if (!keys.has(r[0])) keys.set(r[0], []); keys.get(r[0])[r[1]] = key; } });
    V.recs.forEach(function (r, i) { to[i] = keys.has(i) ? -1 : kept.length; (keys.has(i) ? make(r, keys.get(i)) : [r]).forEach(function (x) { kept.push(x); }); });
    V.recs = kept;
    V.index.forEach(function (r, key) { if (to[r[0]] < 0) V.index.delete(key); else r[0] = to[r[0]]; });
  }
  function forestOf(o) { return isForest(o.k0); }
  // the forest's records of V: the cards that want(foot, the placement's key)
  function bakeForest(V, placed, want, stats, count) {
    remake(V, placed, forestOf, function (r, keys) { var b = bakeCards(r, function (p, k) { return want(p, keys[k]); }); if (b) stats[count] = (stats[count] || 0) + b.cards; return b ? [b] : []; });
  }
  // the objects of the backdrop: `reach` the far relief's outer box [x0, z0, x1, z1] (what lies wholly beyond it has faded out), `past` the
  // metres beyond the box from which a giant is one
  function farObjects(S, bit, box, reach, past) {
    return physicalObjects(S, bit, box, function (prim, o, inside) {
      return isForest(prim) || !!o && meetsBox(o, reach) && (inside ? pastBox(o, box) > (boxSize(o) > GIANT ? past : PASS) : boxSize(o) > BEYOND);
    });
  }
  // the map's records `vis` with the parts of the objects cut at the edge (o.cut) and without the cards that stand on the
  // mountains; -> the backdrop's: { visual, atlas, stats } or null
  function edgeOf(P, box, terrain, arena, vis, objs, far, stats, maxTexture) {
    var seated = function (p) { var h = gridHeight(terrain, p[0], p[2]); return h !== null && p[1] - h <= SEAT_REACH; };
    bakeForest(vis, objs, seated, stats, 'forest cards on the terrain');
    remake(vis, objs, function (o) { return o.cut; }, function (r, keys) {
      var out = [];
      keys.forEach(function (key, k) {
        [cutRec(r, k, [arena], false), cutRec(r, k, around(box, arena), true)].forEach(function (c) { if (c) { if (far.has(key)) c.near = 1; out.push(c); } });
      });
      stats['records cut at the edge'] = (stats['records cut at the edge'] || 0) + out.length;
      return out;
    });
    if (!far.size) return null;
    var own = {}, V = visualModels(P, far, {}, arena, own, maxTexture, true);
    bakeForest(V, far, function (p, key) { return !(objs.has(key) && seated(p)); }, stats, 'forest cards of the backdrop');
    if (!V.recs.length) return null;
    stats['backdrop models'] = V.recs.length; stats['backdrop triangles'] = V.recs.reduce(function (s, r) { return s + r.nt * r.n; }, 0);
    return { visual: V.recs, atlas: V.atlas, stats: own };
  }

  // ---------------------------------------------------------------- the objects, plants and lookup of one gameplay
  // reach: the far relief's outer box [x0, z0, x1, z1], null without one (no backdrop then)
  MB.buildObjects = function (raw, opts, box, arenaBox, bit, times, terrain, reach) {
    var P = new Products(raw, opts.cache), t = now();
    var S = { st: strings(raw.get('space.bin/BWST')), bsmi: bsmi(raw.get('space.bin/BSMI')), bsmo: bsmo(raw.get('space.bin/BSMO')), sptr: sptr(raw.get('space.bin/SpTr')) };
    scenarioRows(raw, S);
    var W = wgde(raw.get('space.bin/WGDE'));
    var destr = P.get('destr', 'scripts/destructibles.xml', null, function (d) { return destructibles(d); }) || {};
    var bush = P.get('bush', 'vegetation/bushes.xml', null, function (d) { return bushNames(d); }) || [];
    times.spaceAndTables = now() - t; t = now();
    var past = opts.extent === 'chunks' ? PASS : MB.MARGIN, objs = physicalObjects(S, bit, box), far = reach ? farObjects(S, bit, box, reach, past) : new Map(), ostats = {}, vstats = {};
    objs.forEach(function (o, key) {   // 22.12: cut at the box's edge (edgeOf)
      o.cut = !!o.box && !forestOf(o) && (far.has(key) || opts.extent !== 'chunks' && pastBox(o.box, box) > past && !(destr[ownStem(raw, o).toLowerCase()] || {}).kind);
    });
    times.physicalObjects = now() - t; t = now();
    var col = collisionRecords(P, objs, destr, arenaBox, ostats);
    times.havok = now() - t; t = now();
    var vis = visualModels(P, objs, destr, arenaBox, vstats, opts.maxTexture);
    times.visual = now() - t; t = now();
    // where the models stood, for the light map's footprints and the minimap (below): the edge bakes some into one placement; a
    // giant is a slope of the land, no thing standing on it: no footprint
    var places = vis.recs.map(function (r) { return { name: r.name, pmin: r.pmin, prange: r.prange, m: r.m }; }), giants = new Map();
    objs.forEach(function (o, key) { var r = o.giant && vis.index.get(key); if (r) { if (!giants.has(r[0])) giants.set(r[0], new Set()); giants.get(r[0]).add(r[1]); } });
    giants.forEach(function (ks, i) { places[i].m = places[i].m.filter(function (_, q) { return !ks.has(Math.floor(q / 12)); }); });
    var backdrop = edgeOf(P, box, terrain, arenaBox, vis, objs, far, vstats, opts.maxTexture); times.edge = now() - t; t = now();
    var link = { linked: 0, 'not linked': 0 };
    col.recs.forEach(function (rec) {
      var refs = rec._keys.map(function (k) { return vis.index.get(k) || null; }); delete rec._keys;
      if (refs.length && refs.every(function (r) { return r; }) && new Set(refs.map(function (r) { return r[0]; })).size === 1) {
        rec.vis = refs[0][0]; rec.visK = Uint16Array.from(refs.map(function (r) { return r[1]; })); delete rec.m; delete rec.out; link.linked++;
      } else link['not linked']++;
    });
    vstats['collision records linked to a visual'] = link;
    var numbered = new Set(); MB.wgdeTable(W).forEach(function (members) { members.forEach(function (x) { if (x & 0x80000000) numbered.add(x & 0x7fffffff); }); });
    var pl = plants(P, S, box, arenaBox, destr, bush, bit, numbered, {});
    times.plants = now() - t; t = now();
    var bs = [], tr = [];
    Array.from(col.bsmiObj.keys()).sort(function (a, b) { return a - b; }).forEach(function (n) { var r = col.bsmiObj.get(n); bs.push(n, r[0], r[1]); });
    Array.from(pl.treeRef.keys()).sort(function (a, b) { return a - b; }).forEach(function (n) { var r = pl.treeRef.get(n); tr.push(n, r[0], r[1]); });
    var lookup = { visibilityBit: bit, objects: col.recs.length, groups: pl.trees.groups.length, groupCls: pl.trees.groups.map(function (g) { return g.cls; }), bsmi: Int32Array.from(bs), tree: Int32Array.from(tr), wgde: W,
      scenario: scenarioLookup(S, objs, col, vis), carry: col.carry };
    // the placements the light map's footprints and the minimap white balance read (light5c.masks, ground5.fit_to_minimap)
    var placements = { kinds: pl.trees.kinds.map(function (k) { return k.crown; }), groups: pl.trees.groups.map(function (g) { return { kind: g.kind, m: g.m }; }),
      visual: places };
    times.lookup = now() - t;
    return { objects: col.recs, visual: vis.recs, atlas: vis.atlas, visualStats: vstats, collisionStats: ostats, trees: pl.trees, kindKeys: pl.kindKeys, lookup: lookup, placements: placements, backdrop: backdrop };
  };
  // build.build_destruction with the map's lookup: destroyed items [t, initial, chunk id, kind, tuple] -> page events
  // (28.11: and byItem, each item's own event or null; `extra` - the explosion-list objects, below);
  // 21.11: and the scenarios' switches (`scenario`: battle.js's [t, initial, entity name, 'create' | 'leave' | 'start'])
  // as the same whole-object events (type 1; ev[5] 1 = a scenario's collision record, 2 = its visual record)
  MB.destruction = function (destroyed, lookup, scenario, extra) {
    var table = MB.wgdeTable(lookup.wgde), bo = new Map(), tref = new Map(), ev = [], st = {}, i;
    for (i = 0; i < lookup.bsmi.length; i += 3) bo.set(lookup.bsmi[i], [lookup.bsmi[i + 1], lookup.bsmi[i + 2]]);
    for (i = 0; i < lookup.tree.length; i += 3) tref.set(lookup.tree[i], [lookup.tree[i + 1], lookup.tree[i + 2]]);
    var inc = function (k) { st[k] = (st[k] || 0) + 1; }, r3 = function (v) { return pyRound(v, 3); };
    var byItem = destroyed.map(function () { return null; });   // 28.11: each item's event (or null), by its index
    destroyed.forEach(function (d, di) {
      var n0 = ev.length;
      item(d);
      if (ev.length > n0) byItem[di] = ev[ev.length - 1];
    });
    function item(d) {
      var t = d[0], initial = d[1] ? 1 : 0, cid = d[2], kind = d[3], tup = d[4], members = table.get(cid * 65536 + (tup[0] << 8 | tup[1]));
      if (!members || !members.length) { inc('unresolved'); return; }
      var tree = members.filter(function (m) { return m & 0x80000000; }).map(function (m) { return m & 0x7fffffff; }), mods = members.filter(function (m) { return !(m & 0x80000000); });
      var yaw = (kind === 'fallenTrees' ? tup[4] : tup[2]) / 256.0 * 2 * Math.PI - Math.PI;
      if (tree.length) {
        var ref = tref.get(tree[0]); if (!ref) { inc('tree outside the page'); return; }
        if (lookup.groupCls[ref[0]] !== 'tree') { ev.push([r3(t), initial, 4, ref[0], ref[1], 0]); inc('bush off'); }
        else { ev.push([r3(t), initial, 3, ref[0], ref[1], r3(yaw)]); inc('tree falls'); }
        return;
      }
      var r = null; for (var q = 0; q < mods.length && !r; q++) r = bo.get(mods[q]) || null;
      if (!r) { inc('object outside the page or without collision'); return; }
      if (kind === 'destroyedModules') { var k = (tup[2] >> 1) - FIRST_MODULE_KIND; if (k >= 0 && k < MAX_MODULES) { ev.push([r3(t), initial, 0, r[0], r[1], k]); inc('module'); } else inc('module out of range'); }
      else if (kind === 'destroyedFragiles') { ev.push([r3(t), initial, 1, r[0], r[1], 0]); inc('fragile'); }
      else { ev.push([r3(t), initial, 2, r[0], r[1], r3(yaw)]); inc('object falls'); }
    }
    // 28.11 (BACKLOG 132, outputs/shot-objects-2026-11-28.md A gap 1): objects named only in a shell's explosion list - no
    // AreaDestructibles update reached the recording client (3 of 21 entries) - break too. `extra.explosions`: [t, chunk,
    // the index's low byte, material kind] (shot-context.js shotObjects explosions with no item); the list carries the
    // index's low byte only, so the object is the one WGDE index of that chunk with that low byte whose members fit the
    // kind; none or several: left unbroken and counted. Kind 71 a tree (hidden: its fall direction is not in the list),
    // 73 a fragile or a structure's first module (`extra.kindOf(record)` -> the record's destructible kind tells), 74.. a
    // further module.
    ((extra && extra.explosions) || []).forEach(function (x) {
      var t = x[0], cid = x[1], low = x[2], code = x[3], found = [];
      for (var hi = 0; hi < 256; hi++) {
        var members = table.get(cid * 65536 + (hi << 8 | low));
        if (!members || !members.length) continue;
        var isTree = members.some(function (m) { return m & 0x80000000; });
        if ((code === 71) === isTree) found.push(members);
      }
      if (found.length !== 1) { inc(found.length ? 'explosion list: index ambiguous' : 'explosion list: no such object'); return; }
      var members = found[0];
      if (code === 71) {
        var ref = tref.get(members.filter(function (m) { return m & 0x80000000; })[0] & 0x7fffffff);
        if (!ref) { inc('explosion list: tree outside the page'); return; }
        ev.push([r3(t), 0, 4, ref[0], ref[1], 0]); inc('explosion list: tree hidden'); return;
      }
      var r = null; for (var q = 0; q < members.length && !r; q++) r = bo.get(members[q]) || null;
      if (!r) { inc('explosion list: object outside the page or without collision'); return; }
      var k = code - FIRST_MODULE_KIND, kind = extra.kindOf ? extra.kindOf(r[0]) : null;
      if (k === 0 && kind === 'fragile') { ev.push([r3(t), 0, 1, r[0], r[1], 0]); inc('explosion list: fragile'); }
      else if (k >= 0 && k < MAX_MODULES && (kind === 'structure' || k > 0 && kind == null)) { ev.push([r3(t), 0, 0, r[0], r[1], k]); inc('explosion list: module'); }
      else inc('explosion list: kind not known');
    });
    // 28.11: a structure's carried modules fall with the first module that carries them (structureModules; the replay
    // names only the carrier): per instance each module's earliest break, carried on through the chain, an event for each
    // carried module not broken by then (after byItem, which keeps each item's own event)
    // 28.11 after 1.39 (the user in the game client 2.4.2.0, the same shed): a carried module whose carrier broke is gone
    // in the game - no roof piece over the rubble - while 1.39 showed its remains (d_wood1_*, a battered roof 3-7 m up)
    // in the air. Its event carries a 7th field 1 (fell with its carrier: playback.js hides its intact and remains
    // alike), at its first carrier's break even when it broke by itself before (the carrier wins from then); a module
    // broken only by its own hit keeps its remains (the event without the 7th field).
    var carry = lookup.carry || {}, down = new Map();
    ev.forEach(function (e) {
      if (e[2] !== 0 || !carry[e[3]]) return;
      var key = e[3] + ':' + e[4], m = down.get(key); if (!m) down.set(key, m = { r: e[3], k: e[4], at: new Map(), own: new Map() });
      var o = m.own.get(e[5]); if (!o || e[0] < o[0]) m.own.set(e[5], [e[0], e[1]]);
    });
    down.forEach(function (m) {
      var fell = new Map();   // module k -> its first carrier's break (own or fallen), through the chain
      m.own.forEach(function (v, k) { m.at.set(k, v); });
      for (var changed = true; changed;) {
        changed = false;
        carry[m.r].forEach(function (c) {
          var by = m.at.get(c[0]); if (!by) return;
          for (var q = 1; q < c.length; q++) {
            var f = fell.get(c[q]); if (!f || by[0] < f[0]) { fell.set(c[q], by); changed = true; }
            var was = m.at.get(c[q]); if (!was || by[0] < was[0]) { m.at.set(c[q], by); changed = true; }
          }
        });
      }
      fell.forEach(function (v, k) {
        if (k >= MAX_MODULES) return;
        ev.push([v[0], v[1], 0, m.r, m.k, k, 1]); inc('module carried by a broken one');
      });
    });
    scenarioSwitches(scenario || [], lookup.scenario || []).forEach(function (sw) {
      if (sw.t === null) { inc('scenario part standing'); return; }
      inc('scenario part switched');
      [sw.part.normal, sw.part.ruin, sw.part.floor].forEach(function (a) { for (var q = 0; q < a.length; q += 3) ev.push([r3(sw.t), sw.initial, 1, a[q + 1], a[q + 2], a[q]]); });
    });
    ev.sort(function (a, b) { for (var k = 0; k < 6; k++) if (a[k] !== b[k]) return a[k] - b[k]; return 0; });
    return { events: ev, stats: st, byItem: byItem };
  };
  // A part switches - standing hidden, ruin shown, its floor objects hidden - when its standing state entity leaves
  // after a scenario started (SequenceNetworkSync.state >= 1), or, failing that, when its ruin state entity appears
  // (the owner's choice 21.11: no gap while the game plays the collapse). A part with neither stays standing (t null).
  function scenarioSwitches(records, parts) {
    var start = Infinity;
    records.forEach(function (r) { if (r[3] === 'start' && r[0] < start) start = r[0]; });
    return parts.map(function (p) {
      var t = null, initial = 0;
      records.forEach(function (r) {
        var hit = (r[3] === 'leave' && r[0] >= start && p.normalNames.indexOf(r[2]) >= 0) || (r[3] === 'create' && p.ruinNames.indexOf(r[2]) >= 0);
        if (hit && (t === null || r[0] < t)) { t = r[0]; initial = r[1] ? 1 : 0; }
      });
      return { part: p, t: t, initial: initial };
    });
  }
  MB.scenarioSwitches = scenarioSwitches;
  // the map record keeps its plant kinds as references to their own products (shared by every map): strip / hydrate
  MB.stripKinds = function (kinds, kindKeys) {
    return kinds.map(function (k, i) {
      var s = Object.assign({}, k, { kindKey: kindKeys[i].kind, texKeys: kindKeys[i].tex, tex: {} });
      s.geo = k.geo.map(function (g) { var c = Object.assign({}, g); delete c.p; delete c.uv; delete c.i; return c; });
      Object.keys(k.tex).forEach(function (t) { var c = Object.assign({}, k.tex[t]); delete c.rgba; s.tex[t] = c; });
      return s;
    });
  };
  MB.kindRecordKeys = function (stubs) { var out = []; stubs.forEach(function (s) { out.push(s.kindKey); Object.keys(s.texKeys).forEach(function (t) { out.push(s.texKeys[t]); }); }); return out; };
  MB.hydrateKinds = function (stubs, rec) {
    return stubs.map(function (s) {
      var kp = rec[s.kindKey], k = Object.assign({}, s, { tex: {} });
      if (!kp) throw new Error('plant kind product missing: ' + s.kindKey);
      k.geo = s.geo.map(function (g, i) { return Object.assign({}, g, { p: kp.geo[i].p, uv: kp.geo[i].uv, i: kp.geo[i].i }); });
      Object.keys(s.tex).forEach(function (t) { var tp = rec[s.texKeys[t]]; if (!tp) throw new Error('plant texture product missing: ' + s.texKeys[t]); k.tex[t] = Object.assign({}, s.tex[t], { rgba: tp.rgba }); });
      delete k.kindKey; delete k.texKeys;
      return k;
    });
  };
  // ---------------------------------------------------------------- the ground decals (22.12.2026)
  // Puddles, ruts, paving, leaves lying on the terrain: space.bin's WGSD (docs/KNOWLEDGE.md "Static decals"). A record is a box - the
  // rows X, Y, Z of its matrix are its whole edges, Z the direction it is laid along - whose picture falls on what of the ground lies in
  // it. The page lays them in the ground's own shader (playback.js decalFrag) as the game's own pass does, by a grid of DECAL_CELL m:
  // no triangles of their own, nothing to flicker. Those with what they fall on lacking the terrain (byte 93, bit 1) stay out.
  // -> null without any, else { x0, z0, c, nx, nz: the grid, decals, data: Float32Array of RGBA texels, w wide: the grid's cells
  // (first texel of its list, how many), the lists (the decals' first texels, four a texel, the topmost first), then DECAL_TEXELS a
  // decal: three rows world -> box, (layer, u and v share of the layer, cutoff), (uv wrap, uv offset); tex: a layered
  // picture as the rocks' (atlas.rocks: size, n, levels [{ w, h, dxt5 }]), stats }
  var DECAL_CELL = 4, DECAL_TEXELS = 5, DECAL_SIZE = 256, DECAL_LEVELS = 5, DECAL_W = 2048;
  MB.decalRows = function (sec) {
    once('space.bin section', 'WGSD');
    var dv = dvOf(sec), p = 4, out = [];
    for (var g = sec.length >= 4 ? dv.getUint32(0, true) : 0; g > 0 && p + 12 <= sec.length; g--) {
      var n = dv.getUint32(p + 4, true), size = dv.getUint32(p + 8, true); p += 12;
      if (size < 131 || p + n * size > sec.length) throw new Error('WGSD: a record of ' + size + ' bytes');
      for (var i = 0; i < n; i++, p += size) {
        if (!(sec[p + 93] & 2)) continue;
        var m = new Float64Array(12); for (var k = 0; k < 12; k++) m[k] = dv.getFloat32(p + 9 + 4 * ((k / 3 | 0) * 4 + k % 3), true);
        out.push({ m: m, am: dv.getUint32(p + 73, true), order: dv.getUint32(p + 89, true), off: [dv.getFloat32(p + 95, true), dv.getFloat32(p + 99, true)],
          wrap: [dv.getFloat32(p + 111, true), dv.getFloat32(p + 115, true)], vis: dv.getUint32(p + 119, true), cutoff: dv.getFloat32(p + 127, true), at: out.length });
      }
    }
    return out;
  };
  // the DXT5 levels of one picture as a layer: its blocks repeated over the layer (a picture not square takes a part of it), the
  // largest level first; a picture of plain DXT1 blocks gets a full opacity
  function decalLayer(b) {
    var L = MB.ddsLevels(b), first = 0; while (first < L.length - 1 && Math.max(L[first].w, L[first].h) > DECAL_SIZE) first++;
    var out = []; if (L[first].four !== 'DXT5' && L[first].four !== 'DXT1') return null;
    for (var l = 0; l < DECAL_LEVELS; l++) {
      var S = L[Math.min(L.length - 1, first + l)], bs = DECAL_SIZE >> l >> 2, u = new Uint8Array(bs * bs * 16);
      for (var y = 0; y < bs; y++) for (var x = 0; x < bs; x++) {
        var s = S.off + ((y % S.bh) * S.bw + x % S.bw) * S.bs, d = (y * bs + x) * 16;
        if (S.bs === 8) { u[d] = u[d + 1] = 255; u.set(b.subarray(s, s + 8), d + 8); } else u.set(b.subarray(s, s + 16), d);
      }
      out.push(u);
    }
    return { levels: out, u: L[first].w / DECAL_SIZE, v: L[first].h / DECAL_SIZE };
  }
  MB.groundDecals = function (raw, t, bit) {
    if (!raw.has('space.bin/WGSD')) return null;
    var st = strings(raw.get('space.bin/BWST')), file = {}, layer = new Map(), layers = [], c = DECAL_CELL;
    raw.manifest.files.forEach(function (e) { if (/^decals\//.test(e.name)) file[e.path.toLowerCase()] = e.name; });
    var rows = MB.decalRows(raw.get('space.bin/WGSD')).filter(function (r) {
      if (!((r.vis >>> bit) & 1)) return false;
      var name = (st.get(r.am) || '').toLowerCase();
      if (!layer.has(name)) { var L = file[name] ? decalLayer(raw.get(file[name])) : null; layer.set(name, L ? layers.push(L) - 1 : -1); }
      r.layer = layer.get(name); return r.layer >= 0;
    });
    rows.sort(function (a, b) { return b.order - a.order || b.at - a.at; });   // the topmost first
    var nx = Math.ceil((t.nx - 1) * t.cell / c), nz = Math.ceil((t.nz - 1) * t.cell / c), n = nx * nz, lo = new Float32Array(n).fill(1e9), hi = new Float32Array(n).fill(-1e9), i, j, k;
    var s = c / t.cell;   // the ground's lowest and highest corner about each cell
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      var q = j * nx + i, b1 = Math.min(t.nz - 1, Math.ceil((j + 1) * s)), a1 = Math.min(t.nx - 1, Math.ceil((i + 1) * s));
      for (var b = Math.floor(j * s); b <= b1; b++) for (var a = Math.floor(i * s); a <= a1; a++) { var h = t.hmin + t.heights[b * t.nx + a] / 100; if (h < lo[q]) lo[q] = h; if (h > hi[q]) hi[q] = h; }
    }
    var cells = [], kept = [];
    rows.forEach(function (r) {
      var m = r.m, X = [m[0], m[1], m[2]], Y = [m[3], m[4], m[5]], Z = [m[6], m[7], m[8]];
      function cross(u, v) { return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }
      var A = cross(Y, Z), B = cross(Z, X), C = cross(X, Y), det = X[0] * A[0] + X[1] * A[1] + X[2] * A[2]; if (!(Math.abs(det) > 1e-9)) return;
      var inv = [A, B, C].map(function (v) { v = v.map(function (x) { return x / det; }); return v.concat(-(v[0] * m[9] + v[1] * m[10] + v[2] * m[11])); });
      var ex = (Math.abs(X[0]) + Math.abs(Y[0]) + Math.abs(Z[0])) / 2, ez = (Math.abs(X[2]) + Math.abs(Y[2]) + Math.abs(Z[2])) / 2, any = false;
      var i0 = Math.max(0, Math.floor((m[9] - ex - t.x0) / c)), i1 = Math.min(nx - 1, Math.floor((m[9] + ex - t.x0) / c)), j0 = Math.max(0, Math.floor((m[11] - ez - t.z0) / c)), j1 = Math.min(nz - 1, Math.floor((m[11] + ez - t.z0) / c));
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {   // the cells whose piece of ground (its box) the decal's box can meet
        var q = j * nx + i, px = t.x0 + (i + 0.5) * c, pz = t.z0 + (j + 0.5) * c, py = (lo[q] + hi[q]) / 2, hy = (hi[q] - lo[q]) / 2, out = false;
        for (var a = 0; a < 3 && !out; a++) { var v = inv[a]; out = Math.abs(v[0] * px + v[1] * py + v[2] * pz + v[3]) - (Math.abs(v[0]) + Math.abs(v[2])) * c / 2 - Math.abs(v[1]) * hy > 0.5; }
        if (!out) { (cells[q] = cells[q] || []).push(kept.length); any = true; }
      }
      if (any) { r.inv = inv; kept.push(r); }
    });
    if (!kept.length) return null;
    var lists = 0, refs = 0, most = 0; cells.forEach(function (l) { lists += Math.ceil(l.length / 4); refs += l.length; most = Math.max(most, l.length); });
    var base = n + lists, H = Math.ceil((base + kept.length * DECAL_TEXELS) / DECAL_W), data = new Float32Array(DECAL_W * H * 4), p = n;
    cells.forEach(function (l, q) { data[q * 4] = p; data[q * 4 + 1] = l.length; for (k = 0; k < l.length; k++) data[p * 4 + k] = base + l[k] * DECAL_TEXELS; p += Math.ceil(l.length / 4); });
    kept.forEach(function (r, k) {
      var o = (base + k * DECAL_TEXELS) * 4, L = layers[r.layer];
      for (var a = 0; a < 3; a++) data.set(r.inv[a], o + a * 4);
      data.set([r.layer, L.u, L.v, r.cutoff, r.wrap[0], r.wrap[1], r.off[0], r.off[1]], o + 12);
    });
    var levels = []; for (k = 0; k < DECAL_LEVELS; k++) { var one = layers[0].levels[k].length, all = new Uint8Array(one * layers.length); layers.forEach(function (L, i) { all.set(L.levels[k], i * one); }); levels.push({ w: DECAL_SIZE >> k, h: DECAL_SIZE >> k, dxt5: all }); }
    return { x0: t.x0, z0: t.z0, c: c, nx: nx, nz: nz, decals: kept.length, data: data, w: DECAL_W, h: H, tex: { size: DECAL_SIZE, n: layers.length, levels: levels },
      stats: { decals: kept.length, 'cells with any': cells.filter(Boolean).length / n, 'decals to look through per point of ground (mean, most)': [refs / n, most] } };
  };
  // which maps have a minimap that is a rendered top view (build.MAPS minimapRendered; every map built from a replay: False)
  MB.MINIMAP_RENDERED = { '05_prohorovka': true };
})(typeof globalThis !== 'undefined' ? globalThis : this);
