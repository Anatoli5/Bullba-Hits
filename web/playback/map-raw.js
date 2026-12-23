/* The raw files of one map read from the game's packages by the page (17.12.2026, BACKLOG 111 / 131 part F2): the port of
   the mod's map_raw.py copy (collect, collect_resources, Resources, lod_info, the scenarios, the far relief's files) for
   Bullba Replays outside the game. Where the mod writes CFG/mapraw/<arena>/part-NNN.js + manifest.js, this hands the same
   manifest and the same named bytes to the map builder in its worker (mapbuild-page.js): nothing is written anywhere.
   Same choice of files, same names, same manifest entries; the differences: the terrain chunks' paths in lower case (the
   package directories part E reads keep no other spelling), scenario.json's numbers in JavaScript's spelling (its CRC is
   the page's own), the deps cache handed in and out instead of deps3.txt.
   17.12 (the user's case: Surroundings on built the map again and read all 190 objects' files once more): as the mod does,
   a resource whose every builder product this browser's IndexedDB holds (`held`, mapbuild-page.js heldDigest) is listed
   {path, crc, held: true, sourceSize} and not read; a build that needs it after all has it read alone (`more`), else the page
   collects again `whole`. The references found in a resource (model -> visual -> textures, the LOD ranges) are kept by
   the page (`deps` in, `set.deps` the new ones out), so a held resource's references are not read again either.
     var set = await BullbaMapRaw.collect(reader, arena, {whole, held, resv, deps, progress(stage, done, total)})
       held           base64 of the held product keys' FNV-1a hashes (u32 LE) or a Set of them; resv: MapBuild.RESV
       deps           {key: references} found before (map_raw's deps3.txt, kept by the page)
       set.manifest   map_raw's manifest ({arena, version, files, parts, res, made})
       set.bytes      {name: Uint8Array} - MapBuild.Raw's bytes
       set.deps       the references found by this collection ({key: references}, to keep)
       set.report     counts
   The packages are read through part E's reader of them (web/battle/vehicles.js BattleVehicles.Packages.of: a path's
   first package in name order, as map_raw.Packages finds it; one index a reader). 18.12.2026 (the user's case in Edge:
   29_el_hallouf, 41.4 s collecting, the browser's price per read awaited one by one): the chunks and the space.bin
   sections are asked together, and before the objects' walk the same walk runs over every object and plant at once
   (o.warm, default on): Packages groups the reads of one turn and keeps them, the walk in its own order then reads
   nothing again and takes the references found - the result byte for byte the same (tests/test_package_reader.cjs;
   measured in node on 29_el_hallouf: 6919 reader calls of 69 MB -> about 1000 of 105 MB). set.report.io: the reader's
   own calls and bytes, set.report.stages: {terrain, warm, total} ms. Classic script, no DOM: a Web Worker (after
   mapbuild.js, vehicles.js) and node. */
(function (root) {
  'use strict';
  var MANIFEST_VERSION = 9, PART_BYTES = 8 << 20, MINIMAP_RENDERED = ['05_prohorovka'];
  var SPACE_SECTIONS = ['BWT2', 'BWWa', 'UDOS', 'BWST', 'BSMI', 'BSMO', 'SpTr', 'WGDE', 'WTCP', 'WGSD'], GLOBAL_TOP = 4096, GLOBAL_LEVELS = 4, DECAL_TEX = 256;
  var SCENARIO_PREFIX = 'content/cgfprefabs/map_scenarios/', SKIP_PREFIX = ['particles/', 'objects/misc/', 'system/'];
  var TEX_MAX = 128, LEAF_MAX = 256, VIS_TEX_MAX = 512, ROCK_FX = 'pbs_tiled_atlas_global', TILED_FX = /\/pbs_tiled(_global)?\.fx$/i, ROCK_SIZE = 128, ROCK_MASK = 256, BACKDROP_TILED = 512, ROCK_SIZES = [2, 2, 8, 1];
  var BUDGET_LO = 100, BUDGET_HI = 800, FINE_HI = 3200, KIND_V = 2;   // KIND_V: the plant kind product's version (mapbuild9.js KIND_V, map_raw.KIND_V)
  var DEPS_VERSION = 1;   // the references kept by the page (map_raw's deps3.txt): a new finder's output gets a new number
  function lib(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') { var m = require(file); return root[name] || m; }
    throw new Error(name + ' is not loaded');
  }
  function MB() { if (!root.MapBuild && typeof require === 'function') { require('./mapbuild.js'); require('./mapbuild9.js'); } return root.MapBuild; }
  var latin = new TextDecoder('latin1'), utf = new TextDecoder('utf-8', { fatal: true }), cp1251 = null;
  function dv(b) { return new DataView(b.buffer, b.byteOffset, b.byteLength); }
  function u16(b, at) { return b[at] | b[at + 1] << 8; }
  function u32(b, at) { return (b[at] | b[at + 1] << 8 | b[at + 2] << 16) + b[at + 3] * 16777216; }
  function u64(b, at) { return u32(b, at) + u32(b, at + 4) * 4294967296; }
  function f32(b, at) { return dv(b).getFloat32(at, true); }
  function ascii(b, a, e) { return latin.decode(b.subarray(a, e)); }
  function concat(list) {
    var n = 0; list.forEach(function (a) { n += a.length; });
    var out = new Uint8Array(n), p = 0; list.forEach(function (a) { out.set(a, p); p += a.length; });
    return out;
  }
  function find(b, pat, from) {   // bytes.find
    outer: for (var i = from || 0; i + pat.length <= b.length; i++) { for (var j = 0; j < pat.length; j++) if (b[i + j] !== pat[j]) continue outer; return i; }
    return -1;
  }
  function rfind(b, pat, end) {
    for (var i = (end == null ? b.length : end) - pat.length; i >= 0; i--) { var ok = true; for (var j = 0; j < pat.length; j++) if (b[i + j] !== pat[j]) { ok = false; break; } if (ok) return i; }
    return -1;
  }
  var PK_END = [0x50, 0x4b, 5, 6];

  // ---- the packages: part E's one reader of them (BattleVehicles.Packages.of: one index a reader, the reads of one turn
  // grouped); here a member's entry as map_raw has it and the logical count of the members read ------------------------
  function Packs(reader) {
    var V = lib('BattleVehicles', '../battle/vehicles.js');
    this.rd = reader; this.p = V.Packages.of(reader); this.inflate = V.inflateRaw;
    this.count = { 'members read': 0, 'bytes read from packages': 0 };
    // 18.12 (wave 2, map-store.js): every path looked up -> its zip crc, or null when no package has it, and each
    // arena's terrain chunk list ('?chunks/<arena>' -> the names joined): what a stored map was made from
    this.recipe = {};
  }
  /* {pkg, low, lho, method, csize, usize, crc, e (Packages' entry)} of a client path, or null */
  Packs.prototype.find = async function (path) {
    var e = await this.p.find(path);
    this.recipe[String(path).toLowerCase()] = e ? e[5] : null;
    return e ? { pkg: e[0], low: String(path).toLowerCase(), lho: e[1], method: e[2], csize: e[3], usize: e[4], crc: e[5], e: e } : null;
  };
  /* bytes [start, start + length) of a member: a stored one read by offset, a deflated one inflated whole */
  Packs.prototype.read = async function (e, start, length) {
    this.count['members read']++;
    var b = await this.p.member(e.e, start, length);
    this.count['bytes read from packages'] += b.length;
    return b;
  };
  /* the same packages with a count of its own (the warm pass: its reads are not the collection's) */
  Packs.prototype.view = function () { var v = Object.create(this); v.count = { 'members read': 0, 'bytes read from packages': 0 }; return v; };
  /* the terrain chunks' paths of one arena (Packages.chunks; every package's names, a name in two packages twice) */
  Packs.prototype.chunks = async function (arena) {
    var names = await this.p.chunks(arena);
    this.recipe['?chunks/' + String(arena).toLowerCase()] = names.join('|');
    return names;
  };

  // ---- the part scripts' numbering (map_raw.Parts): kept so the manifest reads as the mod's ---------------------------
  function Parts() { this.n = 0; this.cur = 0; this.names = []; this.bytes = {}; this.written = 0; }
  Parts.prototype.put = function (name, b) {
    if (this.cur && this.n + b.length > PART_BYTES) this.flush();
    this.bytes[name] = b; this.cur++; this.n += b.length;
    return this.names.length;
  };
  Parts.prototype.flush = function () { if (!this.cur) return; this.names.push('part-' + ('00' + this.names.length).slice(-3) + '.js'); this.written += this.n; this.cur = 0; this.n = 0; };

  // ---- a stored zip inside a member (the terrain chunks: inner_member) -------------------------------------------------
  // `members` a list of names: [bytes, crc] of each ([null, null] for one that is not there)
  async function innerMembers(pk, e, members) {
    var size = e.usize, tail = await pk.read(e, Math.max(0, size - 4096), Math.min(size, 4096)), x = rfind(tail, PK_END), out = members.map(function () { return [null, null]; });
    if (x < 0) return out;
    var n = u16(tail, x + 10), cdSize = u32(tail, x + 12), cdOff = u32(tail, x + 16), cd = await pk.read(e, cdOff, cdSize), p = 0;
    for (var i = 0; i < n; i++) {
      var method = u16(cd, p + 10), crc = u32(cd, p + 16), csize = u32(cd, p + 20), nl = u16(cd, p + 28), xl = u16(cd, p + 30), cl = u16(cd, p + 32);
      var lho = u32(cd, p + 42), name = new TextDecoder('utf-8').decode(cd.subarray(p + 46, p + 46 + nl));
      if (members.indexOf(name) >= 0) {
        var h = await pk.read(e, lho, 30), b = await pk.read(e, lho + 30 + u16(h, 26) + u16(h, 28), csize);
        if (method === 8) b = await pk.inflate(b);
        out[members.indexOf(name)] = [b, crc];
      }
      p += 46 + nl + xl + cl;
    }
    return out;
  }

  // ---- space.bin ---------------------------------------------------------------------------------------------------
  function vec(d, p) { var size = u32(d, p), count = u32(d, p + 4); return [size, count, p + 8, p + 8 + size * count]; }
  function spaceText(raw) {
    try { return utf.decode(raw); }
    catch (e) { if (!cp1251) { try { cp1251 = new TextDecoder('windows-1251'); } catch (x) { cp1251 = latin; } } return cp1251.decode(raw); }
  }
  function spaceStrings(d) {
    var v = vec(d, 0), size = v[0], n = v[1], at = v[2], total = u32(d, v[3]), base = v[3] + 4, out = new Map();
    for (var i = 0; i < n; i++) { var q = at + i * size, h = u32(d, q), off = u32(d, q + 4), ln = u32(d, q + 8); out.set(h, spaceText(d.subarray(base + off, base + off + ln))); }
    return out;
  }
  function key2(a, b) { return (a || '') + '\u0000' + (b || ''); }
  function sortPairs(set) {
    return Array.from(set.values()).sort(function (x, y) { var a = key2(x[0], x[1]), b = key2(y[0], y[1]); return a < b ? -1 : a > b ? 1 : 0; });
  }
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
  /* the models (primitives path, havok path) of every instance that is wanted, any gameplay; far: the paths of those
     with a placement the backdrop can take, past the ground or past `rim` - the box built with the surroundings off (its texture sizes) */
  function spaceObjects(bsmi, bsmo, st, box, rim, far) {
    var a = vec(bsmi, 0), s = a[0], n = a[1], ta = a[2], p = a[3];
    p = vec(bsmi, p)[3]; p = vec(bsmi, p)[3];
    var m4 = vec(bsmi, p), s4 = m4[0], ma = m4[2];
    p = 0; p = vec(bsmo, p)[3]; p = vec(bsmo, p)[3];
    var bv = vec(bsmo, p), bs = bv[0], ba = bv[2]; p = bv[3];
    for (var k = 0; k < 12; k++) p = vec(bsmo, p)[3];
    var cv = vec(bsmo, p), cs = cv[0], ca = cv[2];
    var out = new Map(), I = dv(bsmi), O = dv(bsmo), t = new Array(16), b = new Array(6);
    for (var i = 0; i < n; i++) {
      for (k = 0; k < 16; k++) t[k] = I.getFloat32(ta + i * s + 4 * k, true);
      var m = u32(bsmi, ma + i * s4), q = ba + m * bs;
      for (k = 0; k < 6; k++) b[k] = O.getFloat32(q + 4 * k, true);
      var o = placedBox(b, t), size = boxSize(o), prim = st.has(u32(bsmo, q + 24)) ? st.get(u32(bsmo, q + 24)) : null;
      var inside = box[0] <= t[12] && t[12] <= box[2] && box[1] <= t[14] && t[14] <= box[3] || meetsBox(o, box);
      if (!inside && !(size > BEYOND) && !isForest(prim)) continue;
      if (prim && (size > GIANT || size > BEYOND && !meetsBox(o, rim) || pastBox(o, rim) > PASS)) far.add(prim);
      var hh = u32(bsmo, ca + m * cs), hav = hh && st.has(hh) ? st.get(hh) : null;
      out.set(key2(prim, hav), [prim, hav]);
    }
    return sortPairs(out);
  }
  /* the geometry files (without the ending, lower case) of the models without collision whose name no model of the map
     (space.bin's strings) bears -> the map's models that no geometry or collision file is named after: theirs is among them (ownStem) */
  function loneModels(bsmo, st) {
    var p = vec(bsmo, vec(bsmo, 0)[3])[3], bv = vec(bsmo, p), used = new Set(), bare = new Set(), all = new Set(), lone = [], out = {}; p = bv[3];
    for (var k = 0; k < 12; k++) p = vec(bsmo, p)[3];
    var cv = vec(bsmo, p);
    function use(h) { if (h && st.has(h)) used.add(stem(st.get(h)).toLowerCase()); }
    for (var i = 0; i < bv[1]; i++) {
      var g = u32(bsmo, bv[2] + i * bv[0] + 24), h = u32(bsmo, cv[2] + i * cv[0]); use(g); use(h);
      if (!h && st.has(g) && !skipped(st.get(g))) bare.add(stem(st.get(g)).toLowerCase());
    }
    st.forEach(function (v) { if (!/\.model$/.test(v)) return; v = stem(v); all.add(v.toLowerCase()); if (!used.has(v.toLowerCase())) lone.push(v); });
    lone.sort(); bare.forEach(function (g) { if (!all.has(g)) out[g] = lone; });
    return out;
  }
  function spacePlants(sptr, st, box) {
    var v = vec(sptr, 0), size = v[0], n = v[1], at = v[2], out = new Set();
    for (var i = 0; i < n; i++) {
      var q = at + i * size, x = f32(sptr, q + 48), z = f32(sptr, q + 56);
      if (box[0] <= x && x <= box[2] && box[1] <= z && z <= box[3]) { var h = u32(sptr, q + 64); out.add(st.has(h) ? st.get(h) : '?'); }
    }
    return Array.from(out).sort();
  }

  // ---- the scenarios (21.11, map_raw: space_game_objects ... scenario_objects) ----------------------------------------
  function spaceGameObjects(gobj, st) {
    var v = vec(gobj, 0), size = v[0], n = v[1], at = v[2], out = [];
    if (size < 88) return out;
    for (var i = 0; i < n; i++) {
      var q = at + i * size, t = [];
      for (var j = 0; j < 16; j++) t.push(f32(gobj, q + 4 * j));
      var h = u32(gobj, q + 84);
      out.push([st.has(h) ? st.get(h) : null, u32(gobj, q + 80), t]);
    }
    return out;
  }
  function prefabJson(raw) {
    if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) raw = raw.subarray(3);
    return JSON.parse(spaceText(raw));
  }
  function rad(a) { return a * Math.PI / 180; }
  function eulerMatrix(pos, rot, scale) {
    var x = rad(rot[0]), y = rad(rot[1]), z = rad(rot[2]);
    var cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    var r = [[cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx], [cx * sz, cx * cz, -sx], [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]];
    return [[r[0][0] * scale[0], r[0][1] * scale[1], r[0][2] * scale[2], pos[0]], [r[1][0] * scale[0], r[1][1] * scale[1], r[1][2] * scale[2], pos[1]],
      [r[2][0] * scale[0], r[2][1] * scale[1], r[2][2] * scale[2], pos[2]], [0, 0, 0, 1]];
  }
  function matMul(a, b) {
    var out = [];
    for (var i = 0; i < 4; i++) { out.push([]); for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[i][k] * b[k][j]; out[i].push(s); } }
    return out;
  }
  function isDict(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function localTransform(comps) {
    var t = isDict(comps) ? comps['cgf::TransformComponent'] : null;
    t = isDict(t) ? t : {};
    var parts = { position: Object.assign({}, t.position || {}), rotation: Object.assign({}, t.rotation || {}), scale: Object.assign({}, t.scale || {}) };
    if (isDict(comps)) Object.keys(comps).forEach(function (k) {
      if (k.indexOf('cgf::TransformComponent/') === 0) { var bits = k.split('/'); if (bits.length === 3 && parts[bits[1]]) parts[bits[1]][bits[2]] = comps[k]; }
    });
    function g(o, a, d) { return a in o ? parseFloat(o[a]) : d; }
    var p = parts.position, r = parts.rotation, s = parts.scale;
    return eulerMatrix(['x', 'y', 'z'].map(function (a) { return g(p, a, 0); }), ['x', 'y', 'z'].map(function (a) { return g(r, a, 0); }), ['x', 'y', 'z'].map(function (a) { return g(s, a, 1); }));
  }
  function round5(v) { var r = Math.round(Math.abs(v) * 1e5) / 1e5; return v < 0 ? -r : r; }
  function bump(c, k, n) { c[k] = (c[k] || 0) + (n == null ? 1 : n); }
  async function scenarioInstances(read, path, mask, t, counts) {
    var world = [0, 1, 2, 3].map(function (r) { return [0, 1, 2, 3].map(function (c) { return t[4 * c + r]; }); }), out = [];
    async function walk(o, m, part, state, name, off) {
      var comps = o.components || {};
      m = matMul(m, localTransform(comps));
      if ((o.flags || []).indexOf('SelfInactive') >= 0) off = true;
      var ref = o.prefab;
      if (ref) {
        var low = String(ref).split('/').pop().toLowerCase();
        if (/_normal\.prefab$/.test(low)) { state = 'normal'; name = low; if (off) state = 'inactive'; }
        else if (/_destroyed\.prefab$/.test(low)) { state = 'ruin'; name = low; off = false; }
        else if (low.indexOf('_complete') >= 0) part = /\.prefab$/.test(low) ? low.slice(0, -7) : low;
        var raw = await read(ref);
        if (raw === null) bump(counts, 'prefabs missing');
        else await walk(prefabJson(raw).objects || {}, m, part, state, name, off);
      }
      var dm = isDict(comps) ? comps['BW::DynamicModel'] : null;
      if (isDict(dm) && dm.modelName && (state === 'normal' || state === 'ruin')) {
        if (state === 'normal' && off) bump(counts, 'standing models inactive');
        else {
          var col = null;
          (((comps['BW::Colliders'] || {}).colliders) || []).forEach(function (cd) {
            if (isDict(cd) && cd.__ctype__ === 'BW::MeshColliderDesc') col = (cd.__cvalue__ || {}).modelName || null;
          });
          var flat = [];
          for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) flat.push(round5(m[r][c]));
          out.push({ part: part, state: state, name: name, model: dm.modelName, collider: col, m: flat, mask: mask });
        }
      }
      for (var ch of o.children || []) await walk(ch, m, part, state, name, off);
    }
    var raw = await read(path);
    if (raw === null) { bump(counts, 'prefabs missing'); return []; }
    var rootObj = prefabJson(raw).objects || {};
    await walk(rootObj, world, rootObj.name || path.split('/').pop(), null, null, false);
    var have = {};
    out.forEach(function (it) { (have[it.part] = have[it.part] || {})[it.state] = true; });
    function both(p) { var s = Object.keys(have[p]); return s.length === 2 && have[p].normal && have[p].ruin; }
    var dropped = Object.keys(have).filter(function (p) { return !both(p); });
    if (dropped.length) bump(counts, 'parts without both states (left out)', dropped.length);
    return out.filter(function (it) { return both(it.part); });
  }
  async function spaceScenarios(pk, gobj, st) {
    var counts = {}, scen = [];
    async function read(path) { var e = await pk.find(path); return e ? pk.read(e) : null; }
    for (var g of gobj ? spaceGameObjects(gobj, st) : []) {
      var path = g[0];
      if (!path || path.toLowerCase().indexOf(SCENARIO_PREFIX) !== 0) continue;
      var items = await scenarioInstances(read, path, g[1], g[2], counts);
      if (!items.length) { bump(counts, 'scenarios without standing and ruin models (left out)'); continue; }
      scen.push({ path: path, mask: g[1], parts: new Set(items.map(function (it) { return it.part; })).size,
        normal: items.filter(function (it) { return it.state === 'normal'; }).length, ruin: items.filter(function (it) { return it.state === 'ruin'; }).length, instances: items });
    }
    return [scen, counts];
  }
  async function scenarioObjects(pk, scen) {
    var out = new Map();
    for (var s of scen) for (var it of s.instances) {
      var stem = /\.model$/i.test(it.model) ? it.model.slice(0, -6) : it.model, hav = null;
      if (it.collider) { var cs = /\.model$/i.test(it.collider) ? it.collider.slice(0, -6) : it.collider; if (await pk.find(cs + '.havok')) hav = cs + '.havok'; }
      it.prim = stem + '.primitives'; it.havok = hav;
      out.set(key2(it.prim, hav), [it.prim, hav]);
    }
    return sortPairs(out);
  }
  // json.dumps(..., separators=(',', ':'), sort_keys=True): keys sorted, non-ASCII escaped
  function pyJson(v) {
    if (Array.isArray(v)) return '[' + v.map(pyJson).join(',') + ']';
    if (isDict(v)) return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + pyJson(v[k]); }).join(',') + '}';
    if (v === undefined) return 'null';
    return JSON.stringify(v);
  }
  function asciiJson(s) { return s.replace(/[\u0080-￿]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); }); }

  // ---- packed XML readers (map_raw: model_refs, visual_textures, visual_rocks, visual_groups) --------------------------
  function xml(b) { try { return MB().packedXml(b, 'map raw'); } catch (e) { return null; } }
  function kidsOf(el, tag) { return el.kids.filter(function (k) { return k.tag === tag; }); }
  function trim(s) { return String(s == null ? '' : s).trim(); }
  function modelRefs(b) {
    var m = xml(b);
    if (!m) return [];
    return [trim(m.findtext('nodelessVisual') || m.findtext('nodefullVisual') || ''), trim(m.findtext('parent') || '')];
  }
  function groupsOf(v, fn) {
    kidsOf(v, 'renderSet').forEach(function (rs) { kidsOf(rs, 'geometry').forEach(function (g) { fn(g); }); });
  }
  function props(m) {
    var out = {};
    if (m) kidsOf(m, 'property').forEach(function (pp) { var tex = pp.findtext('Texture'); if (tex) out[trim(pp.text)] = trim(tex); });
    return out;
  }
  var PICK = ['diffuseMap', 'albedoHeightTile0', 'atlasAlbedoHeight', 'diffuseMap2'];
  function visualTextures(b) {
    var v = xml(b), out = [];
    if (!v) return out;
    groupsOf(v, function (g) {
      kidsOf(g, 'primitiveGroup').forEach(function (pg) {
        var m = pg.find('material');
        if (!m) return;
        var p = props(m);
        for (var i = 0; i < PICK.length; i++) if (PICK[i] in p) { out.push([PICK[i], p[PICK[i]]]); break; }
      });
    });
    return out;
  }
  /* the normal maps of a visual's groups whose material asks for the alpha test: their red channel is the cut-out (22.12,
     map_raw.visual_cuts) */
  var ALPHA_TEST = Array.from('alphaTestEnable', function (c) { return c.charCodeAt(0); });
  function visualCuts(b) {
    var v = find(b, ALPHA_TEST) >= 0 ? xml(b) : null, out = [];
    if (!v) return out;
    groupsOf(v, function (g) {
      kidsOf(g, 'primitiveGroup').forEach(function (pg) {
        var m = pg.find('material'), pr = {};
        if (!m) return;
        kidsOf(m, 'property').forEach(function (pp) { pr[trim(pp.text)] = trim(pp.findtext('Texture') || pp.findtext('Bool') || ''); });
        if (pr.alphaTestEnable === 'true' && pr.diffuseMap && pr.normalMap && out.indexOf(pr.normalMap) < 0) out.push(pr.normalMap);
      });
    });
    return out;
  }
  /* what the rock shader reads of a visual's groups (mapbuild9.js Rocks): [['atlas' an .atlas | 'tile' | 'mask', path, cells across], ...];
     22.12: PBS_tiled and PBS_tiled_global too, their masks as 'whole' */
  var TILED_TEX = [['tile', 'albedoHeightTile0'], ['tile', 'albedoHeightTile1'], ['tile', 'albedoHeightTile2'], ['whole', 'blendMask'], ['whole', 'globalTex'], ['whole', 'colorTex'], ['tile', 'dirtMap']];
  function visualRocks(b) {
    var v = xml(b), out = [];
    if (!v) return out;
    groupsOf(v, function (g) {
      kidsOf(g, 'primitiveGroup').forEach(function (pg) {
        var m = pg.find('material'), fx = m ? trim(m.findtext('fx') || '') : '', tiled = TILED_FX.test(fx);
        if (!tiled && fx.toLowerCase().indexOf(ROCK_FX) < 0) return;
        var pr = {}, sizes = ROCK_SIZES.slice();
        kidsOf(m, 'property').forEach(function (pp) {
          var name = trim(pp.text), tex = pp.findtext('Texture');
          if (tex) pr[name] = trim(tex);
          else if (name === 'g_atlasSizes') pp.kids.forEach(function (ch) {
            if (['Vector4', 'Float', 'Int', 'Bool'].indexOf(ch.tag) < 0) return;
            var f = trim(ch.text).split(/\s+/).filter(Boolean).map(Number);
            if (f.some(isNaN)) sizes = ROCK_SIZES.slice(); else sizes = f.concat(sizes.slice(f.length));
          });
        });
        var g4 = sizes.slice(0, 4).map(function (x) { return Math.max(1, pyRound(x)); });
        var alb = pr.atlasAlbedoHeight || '';
        (tiled ? TILED_TEX.map(function (x) { return [x[0], pr[x[1]] || '', 1]; }) : [[/\.atlas$/i.test(alb) ? 'atlas' : 'tile', alb, Math.max(g4[0], g4[1])], ['mask', pr.atlasBlend || '', Math.max(g4[2], g4[3])],
          ['mask', pr.globalTex || '', 1], ['tile', pr.dirtMap || '', 1]]).forEach(function (item) {
          if (item[1] && !out.some(function (o) { return o.join('\u0000') === item.join('\u0000'); })) out.push(item);
        });
      });
    });
    return out;
  }
  function pyRound(x) { var r = Math.round(Math.abs(x)); return x < 0 ? -r : r; }   // Python 2's round(): half away from zero
  var PRIMITIVES_NAME = Array.from('primitivesName', function (c) { return c.charCodeAt(0); });
  function visualPrimitives(b) {   // the geometry file a visual names (without its ending), if any
    var v = find(b, PRIMITIVES_NAME) >= 0 ? xml(b) : null, n = v ? trim(v.findtext('primitivesName') || '') : '';
    return n ? [n] : [];
  }
  function visualGroups(b) {
    var v = xml(b), out = [];
    if (!v) return out;
    groupsOf(v, function (g) {
      var groups = [];
      kidsOf(g, 'primitiveGroup').forEach(function (pg) {
        var p = props(pg.find('material')), pick = ['', ''];
        for (var i = 0; i < PICK.length; i++) if (PICK[i] in p) { pick = [PICK[i], p[PICK[i]]]; break; }
        var n = /^\s*([-+]?\d+)/.exec(trim(pg.text || '0') || '0');
        groups.push([n ? parseInt(n[1], 10) : 0].concat(pick));
      });
      out.push([trim(g.findtext('vertices') || ''), trim(g.findtext('primitive') || ''), groups]);
    });
    return out;
  }

  // ---- DDS levels (dds_cut, dds_slice) -------------------------------------------------------------------------------
  function ddsCut(head, size) {
    if (head.length < 128 || ascii(head, 0, 4) !== 'DDS ') return null;
    var hdr = head.slice(0, 128), h = u32(hdr, 12), w = u32(hdr, 16), mips = Math.max(1, u32(hdr, 28)), flags = u32(hdr, 80), four = ascii(hdr, 84, 88);
    var p = 128, extra = new Uint8Array(0), bs;
    if (four === 'DX10') {
      if (head.length < 148) return null;
      extra = head.slice(128, 148); p = 148;
      var fmt = u32(head, 128);
      bs = [70, 71, 72, 79, 80, 81].indexOf(fmt) >= 0 ? 8 : 16;
    } else if (!(flags & 4)) return null;
    else bs = four === 'DXT1' ? 8 : 16;
    var ww = w, hh = h, d = dv(hdr);
    for (var level = 0; level < mips; level++) {
      var nb = Math.max(1, Math.floor((ww + 3) / 4)) * Math.max(1, Math.floor((hh + 3) / 4)) * bs;
      if (Math.max(ww, hh) <= size || level === mips - 1) {
        d.setUint32(12, hh, true); d.setUint32(16, ww, true); d.setUint32(28, mips - level, true);
        return [concat([hdr, extra]), p];
      }
      p += nb; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1);
    }
    return null;
  }
  /* a stored DDS read from its first level no larger than `size` px down, its header first; else null (map_raw.read_cut) */
  async function readCut(pk, e, size) {
    var cut = e.method === 0 ? ddsCut(await pk.read(e, 0, Math.min(e.usize, 148)), size) : null;
    return cut && concat([cut[0], await pk.read(e, cut[1], e.usize - cut[1])]);
  }
  // the colour blocks of DXT5 levels alone (map_raw.colour_half)
  function colourHalf(b) {
    var out = new Uint8Array(b.length >> 1);
    for (var i = 8, o = 0; i < b.length; i += 16, o += 8) for (var k = 0; k < 8; k++) out[o + k] = b[i + k];
    return out;
  }
  function ddsSlice(b, size) { var c = ddsCut(b.subarray(0, 148), size); return c ? concat([c[0], b.subarray(c[1])]) : b; }

  // ---- the resources of one map (map_raw.Resources) ---------------------------------------------------------------------
  /* FNV-1a 32 of a text's characters (mapbuild.js MB.fnv, map_raw.fnv) */
  function fnv(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
  /* the page's digest (base64 of u32 LE hashes; exporter.request_map_raw's decoding) -> a Set of them */
  function heldSet(held) {
    if (!held) return new Set();
    if (typeof held !== 'string') return new Set(held);
    var bin = typeof atob === 'function' ? atob(held) : Buffer.from(held, 'base64').toString('latin1'), out = new Set();
    for (var i = 0; i + 4 <= bin.length; i += 4) out.add((bin.charCodeAt(i) | bin.charCodeAt(i + 1) << 8 | bin.charCodeAt(i + 2) << 16) + bin.charCodeAt(i + 3) * 16777216);
    return out;
  }
  /* `held`, `resv`: map_raw.Resources' (the page's word on its builder's products); `deps`: {key: references} found before */
  function Resources(pk, parts, whole, held, resv, deps, far, names) {
    this.names = names || {}; this.own = {};   // 22.12: loneModels; {'<primitives>|<havok>': the model's own name} where it is not its geometry's (ownStem)
    this.prims = new Map();   // a visual -> its primitives file, where that bears another name (primOf; the manifest entry's `prim`)
    this.far = far || new Set();   // 22.12: the models the backdrop can take (spaceObjects), copied with the backdrop's texture sizes
    this.pk = pk; this.parts = parts; this.whole = !!whole; this.entries = new Map(); this.found = new Map(); this.last = [null, null];
    this.held = whole ? new Set() : heldSet(held); this.resv = resv == null ? null : resv;
    this.deps = new Map(deps ? Object.keys(deps).map(function (k) { return [k, deps[k]]; }) : []); this.depsNew = {};
    this.count = { resources: 0, bytesRead: 0, bytesRaw: 0, depsFromCache: 0, depsFound: 0, texturesCut: 0, held: 0, heldSourceBytes: 0 };
  }
  Resources.prototype.keep = function (k, v) { this.deps.set(k, v); this.depsNew[k] = v; };
  /* the builder's product key of a resource (mapbuild9.js Products.key), or null when the client has no such file */
  Resources.prototype.key = async function (kind, path, extra) {
    var e = await this.entry(path);
    if (!e || this.resv === null) return null;
    return kind + '|' + e.low + '|' + e.crc + (extra == null ? '' : '|' + extra) + '|' + this.resv;
  };
  /* true when the page holds every product of `cover` (keys; an array inside it: any one of them) */
  Resources.prototype.covered = function (cover) {
    if (!cover || !cover.length || !this.held.size) return false;
    var held = this.held;
    return cover.every(function (k) { return (Array.isArray(k) ? k : [k]).some(function (a) { return a != null && held.has(fnv(a)); }); });
  };
  /* find(bytes) of a resource, found once (deps), without the resource joining the set */
  Resources.prototype.peek = async function (path, fn, kind) {
    var e = await this.entry(path);
    if (!e) return null;
    var k = e.low + '|' + e.crc + (kind ? '|' + kind : '');
    if (!this.deps.has(k)) { this.keep(k, await fn(await this.bytes(path))); this.count.depsFound++; }
    return this.deps.get(k);
  };
  /* the primitives file of a visual: the one it names (22.12: several models share one), else the one beside it */
  Resources.prototype.primOf = async function (vs) {
    var named = await this.peek(vs + '.visual_processed', visualPrimitives, 'prim'), beside = vs + '.primitives_processed';
    if (!named || !named.length || (named[0] + '.primitives_processed').toLowerCase() === beside.toLowerCase()) return beside;
    this.prims.set(vs.toLowerCase() + '.visual_processed', (named[0] + '.primitives_processed').toLowerCase());
    return named[0] + '.primitives_processed';
  };
  /* a model's own name by its (primitives path, havok path): its collision file's when that model's visual has these primitives;
     without collision, the first of its `names` (loneModels) whose visual has them; else the geometry's */
  Resources.prototype.ownStem = async function (prim, hav) {
    var st = stem(prim), want = (st + '.primitives_processed').toLowerCase(), own = null;
    if (hav) { if (stem(hav).toLowerCase() !== st.toLowerCase() && await this.exists(stem(hav) + '.visual_processed') && (await this.primOf(stem(hav))).toLowerCase() === want) own = stem(hav); }
    else for (var n of this.names[st.toLowerCase()] || []) {
      var r = await this.peek(n + '.model', modelRefs);
      if (r && r.length && (await this.primOf(r[0] || n)).toLowerCase() === want) { own = n; break; }
    }
    if (own) this.own[prim + '|' + (hav || '')] = own;
    return own || st;
  };
  /* the products of one visual LOD (mapbuild9.js lodInfo, lodGeometry): its groups and its geometry, or null */
  Resources.prototype.lodCover = async function (vs) {
    var pe = await this.entry(await this.primOf(vs));
    if (!pe) return null;
    return [await this.key('lod', vs + '.visual_processed', pe.crc), await this.key('geo', vs + '.visual_processed', pe.crc)];
  };
  function first(cover) { return cover && cover.length ? cover.slice(0, 1) : null; }
  Resources.prototype.entry = async function (path) {
    var low = path.toLowerCase();
    if (!this.found.has(low)) this.found.set(low, await this.pk.find(low));
    return this.found.get(low);
  };
  Resources.prototype.exists = async function (path) { return !!(await this.entry(path)); };
  Resources.prototype.bytes = async function (path) {
    var low = path.toLowerCase();
    if (this.last[0] === low) return this.last[1];
    var b = await this.pk.read(await this.entry(path));
    this.count.bytesRead += b.length; this.last = [low, b];
    return b;
  };
  Resources.prototype.texture = async function (path, size) {
    var b = await readCut(this.pk, await this.entry(path), size);
    if (b) { this.count.bytesRead += b.length; this.count.texturesCut++; return b; }
    return ddsSlice(await this.bytes(path), size);
  };
  /* `cover`: the builder's products made of it (covered); when the page holds them all it is listed, not read - a later
     use the page does not hold reads it after all, and one it does hold leaves what was read for another use (21.12,
     BACKLOG 225: a rock's atlas read for the rock shader was turned into a held one by the next model's colour) */
  Resources.prototype.add = async function (path, texture, cover) {
    var low = path.toLowerCase(), size = texture ? (texture === true ? TEX_MAX : Math.trunc(texture)) : null, held = this.covered(cover);
    if (this.entries.has(low)) {
      var old = this.entries.get(low);
      if (old === null || held) return old;
      if (!old.held && !old.sparse && (size === null || (old.slice || TEX_MAX) >= size)) return old;
      if (old.sparse) { this.count.sparse--; this.count.sparseSourceBytes -= old.sourceSize; this.count.resources--; this.count.bytesRaw -= old.size; }
      else if (old.held) { this.count.held--; this.count.heldSourceBytes -= old.sourceSize; }
      else { this.count.resources--; this.count.bytesRaw -= old.size; }
      this.entries.delete(low);
    }
    var e = await this.entry(path);
    if (!e) { this.entries.set(low, null); return null; }
    if (held) return this.heldEntry(low, e);
    var b = texture ? await this.texture(path, size) : await this.bytes(path);
    var name = 'res:' + low + (size === null || size === TEX_MAX ? '' : '@' + size);
    var ent = { path: low, crc: e.crc, name: name, part: this.parts.put(name, b), size: b.length, sourceSize: e.usize };
    if (size !== null && size !== TEX_MAX) ent.slice = size;
    if (this.prims.has(low)) ent.prim = this.prims.get(low);
    this.count.resources++; this.count.bytesRaw += b.length;
    this.entries.set(low, ent);
    return ent;
  };
  Resources.prototype.heldEntry = function (low, e) {
    var ent = { path: low, crc: e.crc, held: true, sourceSize: e.usize };
    if (this.prims.has(low)) ent.prim = this.prims.get(low);
    this.count.held++; this.count.heldSourceBytes += e.usize;
    this.entries.set(low, ent);
    return ent;
  };
  Resources.prototype.addSparse = async function (path, ranges, cover) {
    if (this.whole) return this.add(path);
    var low = path.toLowerCase(), held = this.covered(cover);
    var old = this.entries.get(low);
    if (old && (!old.held || held)) return old;
    if (old) { this.count.held--; this.count.heldSourceBytes -= old.sourceSize; this.entries.delete(low); }
    var e = await this.entry(path);
    if (!e) { this.entries.set(low, null); return null; }
    if (held) return this.heldEntry(low, e);
    var whole = e.method === 0 ? null : await this.bytes(path), list = [];
    for (var r of ranges) list.push(whole === null ? await this.pk.read(e, r[0], r[1]) : whole.subarray(r[0], r[0] + r[1]));
    var b = concat(list), name = 'res:' + low;
    var ent = { path: low, crc: e.crc, name: name, part: this.parts.put(name, b), size: b.length, sourceSize: e.usize, sparse: ranges.map(function (r) { return [r[0], r[1]]; }) };
    this.count.resources++; this.count.sparse = (this.count.sparse || 0) + 1; this.count.sparseSourceBytes = (this.count.sparseSourceBytes || 0) + e.usize;
    this.count.bytesRead += b.length; this.count.bytesRaw += b.length;
    this.entries.set(low, ent);
    return ent;
  };
  /* the references of a resource (find(bytes) -> [paths]), found once; the resource itself added first (`cover` as add's) */
  Resources.prototype.refs = async function (path, fn, kind, cover) {
    var ent = await this.add(path, false, cover);
    if (!ent) return [];
    var k = ent.path + '|' + ent.crc + (kind ? '|' + kind : '');
    if (this.deps.has(k)) { this.count.depsFromCache++; return this.deps.get(k); }
    var out = await fn(await this.bytes(path));
    this.keep(k, out); this.count.depsFound++;
    return out;
  };

  async function ddsOf(R, path) {
    if (!path) return null;
    var i = path.lastIndexOf('.'), base = i < 0 ? path : path.slice(0, i);
    if (base.indexOf('/') < 0) return null;
    var j = base.lastIndexOf('/');
    for (var cand of [base + '.dds', base.slice(0, j) + '/dds/' + base.slice(j + 1) + '.dds']) if (await R.exists(cand)) return cand;
    return null;
  }
  function stem(p) { var i = p.lastIndexOf('.'); return i < 0 ? p : p.slice(0, i); }
  async function atlasTiles(R, data) {
    var out = [];
    if (!data || data.length <= 16) return out;
    var p = 16;
    while (p + 16 < data.length) {
      var x0 = u32(data, p), x1 = u32(data, p + 4);
      p += 16;
      var e = data.indexOf(0, p);
      if (e < 0) break;
      var name = ascii(data, p, e); p = e + 1;
      var dd = await ddsOf(R, name);
      if (dd && x1 > x0 && out.indexOf(dd) < 0) out.push(dd);
    }
    return out;
  }
  async function atlasTile(R, data) {
    var i = find(data, [0x63, 0x6f, 0x6e, 0x74, 0x65, 0x6e, 0x74, 0x2f]);   // 'content/'
    if (i < 0) return [];
    var e = data.indexOf(0, i), name = stem(ascii(data, i, e < 0 ? data.length : e)) + '.dds', j = name.lastIndexOf('/');
    for (var cand of [name, name.slice(0, j) + '/dds/' + name.slice(j + 1)]) if (await R.exists(cand)) return [cand];
    return [];
  }
  async function rockTextures(R, item, size, mask, whole) {   // size: a tile's px, mask: a mask's (a cell of an atlas of them), whole: PBS_tiled's
    if (item[0] === 'atlas') {
      var ap = stem(item[1]) + '.atlas_processed';
      if (await R.exists(ap)) for (var t of await R.refs(ap, function (b) { return atlasTiles(R, b); }, 'rock-tiles')) await R.add(t, size);
    } else {
      var d = await ddsOf(R, item[1]);
      if (d) await R.add(d, (item[0] === 'mask' ? mask : item[0] === 'whole' ? whole : size) * item[2]);
    }
  }
  async function textureOf(R, kind, tex) {
    if (!tex) return null;
    if (kind === 'atlasAlbedoHeight') {
      var ap = stem(tex) + '.atlas_processed';
      if (await R.exists(ap)) { var tiles = await R.refs(ap, function (b) { return atlasTile(R, b); }, null, [await R.key('atl', ap)]); return tiles[0] || null; }
      return /\.dds$/i.test(tex) && await R.exists(tex) ? tex : null;
    }
    return tex;
  }
  /* (textured triangles, the ranges of the primitives file lodInfo reads, its textures) of one visual LOD, or null */
  async function lodInfo(R, vs) {
    var pp = await R.primOf(vs), pe = await R.entry(pp), ve = await R.entry(vs + '.visual_processed');
    if (!pe || !ve) return null;
    var key = pe.low + '|' + pe.crc + '|' + ve.crc + '|lod1', got = R.deps.get(key), lodKey = [await R.key('lod', vs + '.visual_processed', pe.crc)];
    if (!got) {
      var groups = await R.refs(vs + '.visual_processed', visualGroups, 'groups', lodKey), size = pe.usize;
      var whole = pe.method === 0 ? null : await R.bytes(pp);
      var read = function (o, n) { return whole === null ? R.pk.read(pe, o, n) : Promise.resolve(whole.subarray(o, o + n)); };
      var tsize = u32(await read(size - 4, 4), 0), tp = size - 4 - tsize, table = await read(tp, tsize), ranges = [[tp, tsize + 4]];
      var blocks = {}, p = 0, pos = 4;
      while (p < tsize) {
        var bsize = u32(table, p), nlen = u32(table, p + 20);
        blocks[ascii(table, p + 24, p + 24 + nlen)] = [pos, bsize];
        p += 24 + ((nlen + 3) & ~3); pos += (bsize + 3) & ~3;
      }
      var ntri = [], heads = {};
      for (var gi = 0; gi < groups.length; gi++) {
        var vname = groups[gi][0], pname = groups[gi][1], gl = groups[gi][2];
        if (!(vname in blocks) || !(pname in blocks)) { ntri.push(null); continue; }
        if (!(pname in heads)) {
          var at = blocks[pname][0], hb = await read(at, 72), z = hb.indexOf(0), fmt = ascii(hb, 0, z < 0 || z > 64 ? 64 : z);
          var n = u32(hb, 64), ng = u32(hb, 68), w = fmt === 'list32' ? 4 : 2, gp = at + 72 + n * w, gt = await read(gp, 16 * ng), ig = [];
          for (var q = 0; q < ng; q++) ig.push([u32(gt, 16 * q), u32(gt, 16 * q + 4)]);
          heads[pname] = [n, ig];
          ranges.push([at, 72], [gp, 16 * ng]);
        }
        var hn = heads[pname][0], igs = heads[pname][1];
        ntri.push(gl.map(function (g) {
          var i = g[0];
          return [i, i < igs.length ? Math.floor(Math.max(0, Math.min(hn, igs[i][0] + igs[i][1] * 3) - igs[i][0]) / 3) : null];
        }));
      }
      var seen = new Set(), uniq = [];
      ranges.forEach(function (r) { var k = r[0] + ',' + r[1]; if (!seen.has(k)) { seen.add(k); uniq.push(r); } });
      uniq.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      got = { ntri: ntri, ranges: uniq };
      R.keep(key, got);
    }
    var gr = await R.refs(vs + '.visual_processed', visualGroups, 'groups', lodKey), total = 0, used = new Set();
    for (var k2 = 0; k2 < Math.min(gr.length, got.ntri.length); k2++) {
      var counts = got.ntri[k2], gl2 = gr[k2][2];
      if (counts === null) continue;
      for (var x = 0; x < Math.min(gl2.length, counts.length); x++) {
        var nt = counts[x][1];
        if (nt === null) continue;
        var t = await textureOf(R, gl2[x][1], gl2[x][2]);
        if (t) { total += nt; used.add(t.toLowerCase()); }
      }
    }
    return [total, got.ranges.map(function (r) { return r.slice(); }), used];
  }
  function lodChainWalked(chain) {
    if (!chain.length) return [];
    var ref = chain[0][2];
    for (var i = 1; i < chain.length; i++) {
      if (ref && chain[i][2] && !Array.from(chain[i][2]).every(function (t) { return ref.has(t); })) return chain.slice(0, i);
    }
    return chain;
  }
  function lodDrawn(chain) {
    chain = lodChainWalked(chain).map(function (c) { return [c[0], c[1]]; });
    var out = new Set(), best = null, fine = false;
    chain.forEach(function (c) {
      var vs = c[0], n = c[1];
      if (n <= FINE_HI && !fine) { out.add(vs); fine = true; }   // 22.12: the finer level near the camera (mapbuild9.js fineBudget: this one budget above BUDGET_HI)
      if (n <= BUDGET_HI && (best === null || (n < best && best > BUDGET_LO))) out.add(vs);
      best = best === null ? n : Math.min(best, n);
    });
    if (chain.length && best > BUDGET_LO) out.add(chain[chain.length - 1][0]);
    return out;
  }
  function skipped(prim) {
    var low = prim.toLowerCase();
    return !/\.primitives$/.test(prim) || SKIP_PREFIX.some(function (p) { return low.indexOf(p) === 0; }) || low.indexOf('null_model') >= 0;
  }
  async function collectResources(R, objects, plants, tick) {
    for (var o of objects) {
      tick();
      var prim = o[0], hav = o[1];
      if (hav) await R.add(hav, false, [await R.key('hav', hav)]);
      if (!prim || skipped(prim)) continue;
      var far = R.far.has(prim);
      var st = await R.ownStem(prim, hav);
      await R.add(st + '.visual_processed', false, first(await R.lodCover(st)));
      var seen = new Set(), chain = [], textures = {};
      while (st && !seen.has(st.toLowerCase())) {
        seen.add(st.toLowerCase());
        var r = await R.refs(st + '.model', modelRefs, null, [await R.key('mdl', st + '.model')]);
        if (!r.length) break;
        var vs = r[0] || st, lod = await R.lodCover(vs), info = await lodInfo(R, vs);
        if (info !== null) chain.push([vs, info]);
        var own = textures[vs] = [];
        for (var kt of await R.refs(vs + '.visual_processed', visualTextures, null, first(lod))) {
          var kind = kt[0], tex = kt[1];
          if (kind === 'atlasAlbedoHeight') {
            var ap = stem(tex) + '.atlas_processed';
            if (await R.exists(ap)) own.push.apply(own, await R.refs(ap, function (b) { return atlasTile(R, b); }, null, [await R.key('atl', ap)]));
            else if (/\.dds$/i.test(tex) && await R.exists(tex)) own.push(tex);
          } else own.push(tex);
        }
        st = r[1];
      }
      var drawn = lodDrawn(chain.map(function (c) { return [c[0], c[1][0], c[1][2]]; }));
      for (var c of chain) {
        var lc = await R.lodCover(c[0]);
        if (drawn.has(c[0])) {
          await R.add(c[0] + '.visual_processed', false, lc);
          await R.add(await R.primOf(c[0]), false, lc);
          for (var t of textures[c[0]] || []) {
            if (far && t.toLowerCase().indexOf(BACKDROP_OWN) === 0) await R.add(t, BACKDROP_TEX, [await R.key('tex', t, BACKDROP_TEX), await R.key('tex', t)]);
            else await R.add(t, VIS_TEX_MAX, [await R.key('tex', t)]);
          }
          for (var item of await R.refs(c[0] + '.visual_processed', visualRocks, 'rock2', lc)) await rockTextures(R, item, far ? BACKDROP_ROCK : ROCK_SIZE, far ? BACKDROP_MASK : ROCK_MASK, far ? BACKDROP_TILED : ROCK_MASK);
          for (var cn of await R.refs(c[0] + '.visual_processed', visualCuts, 'cut1', lc)) await R.add(cn, VIS_TEX_MAX, [await R.key('tex', cn)]);   // 22.12: the cut-out's normal maps
        } else await R.addSparse(await R.primOf(c[0]), c[1][1], first(lc));
      }
    }
    for (var path of plants) {
      tick();
      var kcov = [await R.key('kind', path, KIND_V)];
      if (await R.add(path, false, kcov) === null) continue;
      var folder = path.slice(0, path.lastIndexOf('/'));
      var names = await R.refs(path, srtPictures, null, kcov);
      // a leaf (LEAF_MAX px, 22.12: was 128) or a bark (64 px) texture: the kind says which (mapbuild9.js plants)
      for (var n of names) { var tp = folder + '/' + n; await R.add(tp, LEAF_MAX, [[await R.key('ptex', tp, LEAF_MAX), await R.key('ptex', tp, 64)]]); }
    }
    for (var pk2 of [['scripts/destructibles.xml', 'destr'], ['vegetation/bushes.xml', 'bush']]) await R.add(pk2[0], false, [await R.key(pk2[1], pk2[0])]);
  }

  // ---- the arena's own inputs (map_raw.collect) -------------------------------------------------------------------------
  function chunkBox(names, sp) {
    var xs = [], zs = [];
    names.forEach(function (p) {
      var h = p.slice(sp.length, sp.length + 8);
      if (!/^[0-9a-fA-F]{8}$/.test(h)) return;
      var x = parseInt(h.slice(0, 4), 16), z = parseInt(h.slice(4), 16);
      xs.push(x >= 32768 ? x - 65536 : x); zs.push(z >= 32768 ? z - 65536 : z);
    });
    if (!xs.length) return null;
    return [Math.min.apply(null, xs) * 100, Math.min.apply(null, zs) * 100, (Math.max.apply(null, xs) + 1) * 100, (Math.max.apply(null, zs) + 1) * 100];
  }
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function outlandVector(b2) {
    try {
      var q = 4 + 32;
      q = vec(b2, q)[3]; q = vec(b2, q)[3];
      if (u32(b2, q) !== 128) return null;
      q = vec(b2, q + 4 + 128)[3]; q = vec(b2, q)[3];
      var v = vec(b2, q);
      if (v[0] !== 40 || v[3] > b2.length) return null;
      return [v[1], v[2], v[3]];
    } catch (e) { return null; }
  }
  function outlandTiles(b2, st) {
    var v = outlandVector(b2);
    if (!v || v[2] + 8 > b2.length) return [];
    var t = vec(b2, v[2]);
    if (t[0] !== 4 || t[1] > 64 || t[3] > b2.length) return [];
    var out = [];
    for (var i = 0; i < t[1]; i++) { var h = u32(b2, t[2] + 4 * i); out.push(st.has(h) ? st.get(h) : null); }
    return out;
  }
  // the colour pictures a .srt names (not the billboards', which no package holds)
  function srtPictures(b) {
    var s = latin.decode(b), re = /([A-Za-z0-9_\-]+_AM\.dds)\x00/g, m, set = new Set();
    while ((m = re.exec(s))) if (m[1].toLowerCase().indexOf('billboard') < 0) set.add(m[1]);
    return Array.from(set).sort();
  }
  // 22.12 (map_raw.flora_models): the models flora.xml grows on the ground tiles `tiles`, each once, in its order
  function floraModels(b, tiles) {
    var on = new Set(tiles.filter(Boolean).map(function (t) { return t.toLowerCase(); })), x = xml(b), sg = x && x.find('speedgrass'), out = [];
    (sg ? kidsOf(sg, 'population') : []).forEach(function (p) {
      if (!kidsOf(p, 'tileType').some(function (t) { return on.has(trim(t.text).toLowerCase()); })) return;
      kidsOf(p, 'grassType').forEach(function (g) { kidsOf(g, 'layer').forEach(function (l) { var m = trim(l.findtext('model')).toLowerCase(); if (m && out.indexOf(m) < 0) out.push(m); }); });
    });
    return out;
  }
  function outlandCascades(b2, st) {
    var v = outlandVector(b2), out = [];
    if (!v) return out;
    for (var i = 0; i < v[0]; i++) {
      var a = v[1] + 40 * i, box = [];
      for (var j = 0; j < 6; j++) box.push(r3(f32(b2, a + 4 * j)));
      var g = function (k) { var h = u32(b2, a + 24 + 4 * k); return st.has(h) ? st.get(h) : null; };
      out.push({ box: box, height: g(0), normal: g(1), tile: g(2), blend: r3(f32(b2, a + 36)) });
    }
    return out;
  }
  /* the colour textures of the static decals that fall on the terrain, of a WGSD section (map_raw.decal_textures) */
  function decalTextures(b, st) {
    var seen = new Set(), p = 4;
    for (var g = b.length >= 4 ? u32(b, 0) : 0; g > 0 && p + 12 <= b.length; g--) {
      var n = u32(b, p + 4), size = u32(b, p + 8); p += 12;
      if (size < 94 || p + n * size > b.length) break;
      for (var i = 0; i < n; i++, p += size) if (b[p + 93] & 2) { var s = st.get(u32(b, p + 73)); if (s) seen.add(s.toLowerCase()); }
    }
    return Array.from(seen).sort();
  }
  async function collect(pk, arena, out, found, tick) {
    var sp = 'spaces/' + arena + '/';
    async function get(path, required) {
      var e = await pk.find(path);
      if (!e && required !== false) throw new Error('not in the packages: ' + path);
      return e;
    }
    var names = await pk.chunks(arena);
    if (!names.length && !(await get(sp + 'space.bin', false))) throw new Error('no package holds ' + sp);
    // 18.12: the chunks read together (their reads asked in one turn are grouped), written in their order
    var chunkRead = await Promise.all(names.map(async function (path) { var e = await get(path); return [e, await innerMembers(pk, e, ['terrain2/heights', 'terrain2/holes'])]; }));
    for (var i = 0; i < names.length; i++) {
      var path = names[i], e = chunkRead[i][0], im = chunkRead[i][1];
      ['heights', 'holes'].forEach(function (m, k) {
        if (im[k][0] !== null) out('chunk/' + path.slice(sp.length, sp.length + 8).toLowerCase() + '/' + m, im[k][0], { path: path, pkg: e.pkg, crc: e.crc, member: 'terrain2/' + m, memberCrc: im[k][1] });
      });
      if (i % 32 === 31) tick();
    }
    var sb = await get(sp + 'space.bin'), head = await pk.read(sb, 0, 24);
    if (ascii(head, 0, 4) !== 'BWTB') throw new Error('space.bin: ' + ascii(head, 0, 4));
    var n = u32(head, 20), toc = await pk.read(sb, 24, 24 * n), secs = {}, gobj = null, toRead = [];
    for (i = 0; i < n; i++) {
      var m = ascii(toc, 24 * i, 24 * i + 4), o = u64(toc, 24 * i + 8), l = u64(toc, 24 * i + 16);
      toRead.push(m === 'GOBJ' || SPACE_SECTIONS.indexOf(m) >= 0 ? pk.read(sb, o, l) : null);
    }
    for (i = 0; i < n; i++) {
      var m2 = ascii(toc, 24 * i, 24 * i + 4), v = u32(toc, 24 * i + 4), o2 = u64(toc, 24 * i + 8);
      if (m2 === 'GOBJ') gobj = await toRead[i];
      if (SPACE_SECTIONS.indexOf(m2) >= 0) {
        secs[m2] = (await toRead[i]).slice();
        out('space.bin/' + m2, secs[m2], { path: sb.low, pkg: sb.pkg, crc: sb.crc, section: m2, version: v, offset: o2 });
      }
    }
    tick();
    var b2 = secs.BWT2, q = 4 + 32;
    q += 8 + u32(b2, q) * u32(b2, q + 4);
    q += 8 + u32(b2, q) * u32(b2, q + 4);
    var bb = [0, 1, 2, 3].map(function (k) { return f32(b2, q + 4 + 128 - 16 + 4 * k); });
    var rim = [bb[0] - 60, bb[1] - 60, bb[2] + 60, bb[3] + 60], box = chunkBox(names, sp) || rim;
    var st = spaceStrings(secs.BWST);
    found.far = new Set(); found.objects = spaceObjects(secs.BSMI, secs.BSMO, st, box, rim, found.far); found.names = loneModels(secs.BSMO, st);
    tick();
    var sc = await spaceScenarios(pk, gobj, st), scen = sc[0], extra = await scenarioObjects(pk, scen);
    var have = new Set(found.objects.map(function (x) { return key2(x[0], x[1]); }));
    found.objects = found.objects.concat(extra.filter(function (x) { return !have.has(key2(x[0], x[1])); }));
    var js = asciiJson(pyJson({ format: 1, scenarios: scen.map(function (s) { var c = Object.assign({}, s); delete c.instances; return c; }),
      instances: [].concat.apply([], scen.map(function (s) { return s.instances.map(function (it) { return { part: it.part, state: it.state, name: it.name, prim: it.prim, havok: it.havok, m: it.m, mask: it.mask }; }); })) }));
    var jb = new TextEncoder().encode(js);
    out('scenario.json', jb, { path: 'scenario.json', crc: lib('BullbaReplayFiles', './replay-files.js').crc32(jb), scenarios: scen.length });
    found.scenarios = Object.assign({}, sc[1], { scenarios: scen.length, parts: scen.reduce(function (a, s) { return a + s.parts; }, 0),
      standing: scen.reduce(function (a, s) { return a + s.normal; }, 0), ruin: scen.reduce(function (a, s) { return a + s.ruin; }, 0) });
    tick();
    found.plants = spacePlants(secs.SpTr, st, box);
    var ss = await get(sp + 'space.settings', false);
    if (ss) out('space.settings', await pk.read(ss), { path: ss.low, pkg: ss.pkg, crc: ss.crc });
    var ee = await get(sp + 'environments/environments.xml'), env = (await pk.read(ee)).slice();
    out('environments.xml', env, { path: ee.low, pkg: ee.pkg, crc: ee.crc });
    var envx = xml(env), guid = trim(envx && envx.findtext('activeEnvironment')).replace(/\./g, '-');
    var e1 = await get(sp + 'environments/' + guid + '/environment.xml');
    out('environment.xml', await pk.read(e1), { path: e1.low, pkg: e1.pkg, crc: e1.crc, guid: guid });
    var sky = await get(sp + 'environments/' + guid + '/skyDome/forward/skybox.visual_processed', false), tex = null;
    if (sky) { var vt = visualTextures(await pk.read(sky)); for (var k = 0; k < vt.length; k++) if (vt[k][0] === 'diffuseMap') { tex = vt[k][1]; break; } }
    if (tex) { var se = await get(tex, false); if (se) out('sky.dds', await pk.read(se), { path: se.low, pkg: se.pkg, crc: se.crc }); }
    var ol = outlandCascades(b2, st);
    for (k = 0; k < Math.min(2, ol.length); k++) {
      var c = ol[k];
      if (!c.height) break;
      var he = await get(c.height, false);
      if (!he) break;
      out('outland/height_' + k + '.png', await pk.read(he), { path: he.low, pkg: he.pkg, crc: he.crc, box: c.box, blend: c.blend, cascades: ol.length });
      var te = c.tile ? await get(c.tile, false) : null;
      if (te) out('outland/tile_' + k + '.png', await pk.read(te), { path: te.low, pkg: te.pkg, crc: te.crc, box: c.box });
    }
    var tiles = ol.length ? outlandTiles(b2, st) : [];
    for (k = 0; k < tiles.length; k++) {
      var tt = tiles[k] ? await get(tiles[k], false) : null;
      if (tt) out('outland/tiles/' + k + '.dds', ddsSlice((await pk.read(tt)).slice(), 256), { path: tt.low, pkg: tt.pkg, crc: tt.crc, tile: k });
    }
    // 22.12: what grows on the outland (map_raw.collect, flora_models): flora.xml, its far models and their pictures
    var fe = tiles.length ? await get(sp + 'flora.xml', false) : null, fb = fe ? (await pk.read(fe)).slice() : null, models = fb ? floraModels(fb, tiles) : [], pics = [];
    if (models.length) out('flora.xml', fb, { path: fe.low, pkg: fe.pkg, crc: fe.crc });
    for (k = 0; k < models.length; k++) {
      var me = await get(models[k], false), mb = me ? (await pk.read(me)).slice() : null;
      if (!me) continue;
      out('outland/flora/' + k + '.srt', mb, { path: me.low, pkg: me.pkg, crc: me.crc });
      for (var pn of srtPictures(mb)) {
        var pp = models[k].slice(0, models[k].lastIndexOf('/') + 1) + pn, pe = pics.indexOf(pp) < 0 ? await get(pp, false) : null;
        if (pe) out('outland/flora/t' + pics.length + '.dds', ddsSlice((await pk.read(pe)).slice(), 256), { path: pe.low, pkg: pe.pkg, crc: pe.crc });
        if (pe) pics.push(pp);
      }
    }
    // 22.12: the ground decals' colour textures (map_raw.py collect)
    var dt = decalTextures(secs.WGSD || new Uint8Array(0), st), dread = await Promise.all(dt.map(async function (n) {
      var de = await get(n, false); return de && [de, await readCut(pk, de, DECAL_TEX) || ddsSlice((await pk.read(de)).slice(), DECAL_TEX)];
    }));
    dread.forEach(function (d, i) { if (d) out('decals/' + i + '.dds', d[1], { path: d[0].low, pkg: d[0].pkg, crc: d[0].crc }); });
    var ad = await get('scripts/arena_defs/' + arena + '.xml');
    out('arena_defs.xml', await pk.read(ad), { path: ad.low, pkg: ad.pkg, crc: ad.crc });
    tick();
    var ga = await get(sp + 'global_am.dds'), hdr = (await pk.read(ga, 0, 128)).slice();
    var h = u32(hdr, 12), w = u32(hdr, 16), mips = Math.max(1, u32(hdr, 28)), bs = ascii(hdr, 84, 88) === 'DXT1' ? 8 : 16;
    var p = 128, ww = w, hh = h, first = null, lv = 0, fw = 0, fh = 0, start = 0, end = 0;
    for (var level = 0; level < mips; level++) {
      var nb = Math.max(1, Math.floor((ww + 3) / 4)) * Math.max(1, Math.floor((hh + 3) / 4)) * bs;
      if (first === null && Math.max(ww, hh) <= GLOBAL_TOP) { first = level; fw = ww; fh = hh; start = p; }
      if (first !== null && lv < GLOBAL_LEVELS) { lv++; end = p + nb; }
      p += nb; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1);
    }
    var d = dv(hdr); d.setUint32(12, fh, true); d.setUint32(16, fw, true); d.setUint32(28, lv, true);
    var blocks = await pk.read(ga, start, end - start);
    if (ascii(hdr, 84, 88) === 'DXT5') { hdr.set([0x44, 0x58, 0x54, 0x31], 84); blocks = colourHalf(blocks); }   // its colour alone, as DXT1
    out('global_am.dds', concat([hdr, blocks]), { path: ga.low, pkg: ga.pkg, crc: ga.crc, sourceSize: w, firstLevel: first, levels: lv });
    if (MINIMAP_RENDERED.indexOf(arena) >= 0) {
      var mm = await get(sp + 'mmap.dds');
      out('mmap.dds', await pk.read(mm), { path: mm.low, pkg: mm.pkg, crc: mm.crc });
    }
  }

  /* the objects' and plants' resources (collectResources) -> {R, warmDeps, warmMs}. `warm` (18.12): every object's and
     plant's files asked at once first (the same walk, its products thrown away; pk's Packages keeps what is read meanwhile
     - keep(true) is the caller's), so the reads of one turn come grouped; the walk in its own order then reads them from
     what was kept and takes the references the warm walk found instead of finding them again */
  async function collectObjects(pk, parts, objects, plants, o, warm, tick) {
    var deps = o.deps, warmDeps = {}, warmMs = null;
    if (warm) {
      var t1 = Date.now(), W = new Resources(pk.view ? pk.view() : pk, { put: function () { return 0; } }, o.whole, o.held, o.resv, o.deps, o.far, o.names), skip = function () {};
      await Promise.all(objects.map(function (ob) { return collectResources(W, [ob], [], skip).catch(skip); })
        .concat(plants.map(function (pl) { return collectResources(W, [], [pl], skip).catch(skip); })));
      warmDeps = W.depsNew; deps = Object.assign({}, o.deps, warmDeps); warmMs = Date.now() - t1;
    }
    var R = new Resources(pk, parts, o.whole, o.held, o.resv, deps, o.far, o.names);
    await collectResources(R, objects, plants, tick);
    return { R: R, warmDeps: warmDeps, warmMs: warmMs };
  }

  /* the whole raw set of one arena (map_raw.copy_steps without the writing) */
  async function collectSet(reader, arena, o) {
    o = o || {};
    var t0 = Date.now(), pk = o.packs || new Packs(reader), parts = new Parts(), files = [], found = {}, done = 0;
    var progress = o.progress || function () {}, warm = o.warm !== false && pk.p && typeof pk.p.keep === 'function', stages = {};
    function put(name, b, src) { files.push(Object.assign({ name: name, size: b.length, part: parts.put(name, b) }, src)); }
    progress('terrain', 0, 0);
    if (warm) pk.p.keep(true);
    try {
      await collect(pk, arena, put, found, function () {});
      stages.terrain = Date.now() - t0;
      var total = found.objects.length + found.plants.length;
      progress('objects', 0, total);
      var walked = await collectObjects(pk, parts, found.objects, found.plants, Object.assign({}, o, { far: found.far, names: found.names }), warm, function () { done++; if (done % 50 === 0) progress('objects', done, total); });
      var R = walked.R, warmDeps = walked.warmDeps;
      if (walked.warmMs != null) stages.warm = walked.warmMs;
    } finally { if (warm) pk.p.keep(false); }
    parts.flush();
    var res = Array.from(R.entries.keys()).sort().map(function (k) { return R.entries.get(k); }).filter(Boolean);
    var manifest = { arena: arena, version: MANIFEST_VERSION, files: files, parts: parts.names, res: res, own: R.own, made: new Date().toISOString().slice(0, 19).replace('T', ' ') };
    stages.total = Date.now() - t0;
    return { manifest: manifest, bytes: parts.bytes, recipe: pk.recipe || null, deps: Object.assign({}, warmDeps, R.depsNew), report: { seconds: (Date.now() - t0) / 1000, files: files.length, parts: parts.names.length, written: parts.written,
      resources: Object.assign({}, R.count), rawBytes: files.reduce(function (a, f) { return a + f.size; }, 0), counts: Object.assign({}, pk.count), scenarios: found.scenarios || {},
      io: pk.p && pk.p.io ? Object.assign({}, pk.p.io) : null, stages: stages } };
  }

  /* resources of a set collected here, held back or read in part, read whole after all: `set` (collectSet's) gets their
     bytes and entries in place (map_raw.add_steps; mapbuild.js opts.more) */
  async function collectMore(packs, set, paths) {
    var parts = new Parts(), R = new Resources(packs, parts, true), res = set.manifest.res;
    for (var p of paths) {
      var px = p.indexOf(BACKDROP_OWN) === 0 ? BACKDROP_TEX : VIS_TEX_MAX;
      var i = res.findIndex(function (e) { return e.path === p; }), ent = i < 0 ? null : await R.add(p, /\.dds$/.test(p) ? px : false);
      if (!ent || ent.crc !== res[i].crc) throw new Error('not a resource of the map: ' + p);
      if (res[i].prim) ent.prim = res[i].prim;
      res[i] = ent;
    }
    Object.assign(set.bytes, parts.bytes);
    return set.manifest;
  }

  var api = { collect: collectSet, more: collectMore, Packs: Packs, ddsCut: ddsCut, ddsSlice: ddsSlice, chunkBox: chunkBox, lodDrawn: lodDrawn, eulerMatrix: eulerMatrix,
    pyJson: pyJson, MANIFEST_VERSION: MANIFEST_VERSION, DEPS_VERSION: DEPS_VERSION, fnv: fnv, heldSet: heldSet, floraModels: floraModels,
    Resources: Resources, Parts: Parts, collectResources: collectResources, collectObjects: collectObjects };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaMapRaw = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
