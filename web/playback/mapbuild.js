/* Bullba Hits' 3D replay player (BACKLOG 104): the map builder in JS, copied unchanged from the trial
   (work/map-playback/mapbuild.js, rounds 8-9); the raw set now comes from the mod (map_raw.py, under CFG/mapraw/).
   Round 8's description:
   Runs in a classic blob worker of the page (mapbuild-page.js) and in node (round8/compare.cjs). Input: the raw set the
   copy step wrote (rawcopy.py: raw/<arena>/manifest.js + part-NNN.js, each part a list of MapRaw.put(name, base64)).
   Output: the structures playback.js already reads for the default view, typed arrays instead of base64:
     arena record (per arena + input CRCs): terrain (heights on the game's 1.5625 m
       lattice, the cells its holes leave out), glob (the game's own DXT5
       colour blocks of global_am.dds passed through as BC1, 4 levels, no re-encode), water, sun, arena box;
     relief record (per arena): the light map's 3 relief terms already weighted and summed (light5c), kept so that a
       second gameplay of the arena does not redo them;
     map record (per arena + gameplay + inputs + placements): mode objects, light map (8-bit, light / 2), the global
       map's minimap white balance where the map has a rendered minimap (ground5.fit_to_minimap).
   Not ported in this slice (the page keeps the prebuilt data for them): plants, object visual models, collision,
   destruction lookup; the light map's plant / object footprints read their placements from the prebuilt map data.
   Kernels: work/map-playback/cache/port-research2/kernels.js (checked bit-equal there), copied here; the 2 m grid kept
   in float64 as build.py does (the research kernel wrote float32). Every step names the Python step it mirrors. */
(function (G) {
  'use strict';
  var MB = { VERSION: 'r8.1' };
  var f = Math.fround;
  // ---------------------------------------------------------------- counters: nothing is done twice
  var C = MB.counts = { rawDecoded: {}, parsed: {}, stages: {} };
  function once(kind, name) { var m = C.parsed[kind] || (C.parsed[kind] = {}); m[name] = (m[name] || 0) + 1; }
  MB.resetCounts = function () { C.rawDecoded = {}; C.parsed = {}; C.stages = {}; };
  var now = (typeof performance !== 'undefined') ? function () { return performance.now(); } : Date.now;

  // ---------------------------------------------------------------- the raw set (MapRaw.put from the part scripts)
  function Raw() { this.b64 = {}; this.bytes = {}; this.manifest = null; }
  Raw.prototype.put = function (name, s) { this.b64[name] = s; };
  Raw.prototype.has = function (name) { return name in this.b64 || name in this.bytes; };
  Raw.prototype.get = function (name) {
    var b = this.bytes[name];
    if (b) return b;
    var s = this.b64[name]; if (s == null) return null;
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    delete this.b64[name]; this.bytes[name] = u; C.rawDecoded[name] = (C.rawDecoded[name] || 0) + 1;
    return u;
  };
  Raw.prototype.names = function () { return Object.keys(this.b64).concat(Object.keys(this.bytes)); };
  MB.Raw = Raw;

  // keys: the manifest's source zip CRCs (free from the package directory), never the bytes themselves
  function fnv(s, h) { h = h == null ? 0x811c9dc5 : h; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
  MB.fnv = fnv;
  // 21.12 (the user on 1.64, Paris' ground black in the south): global_am's pixel size along z of its own (glob.pz). Only
  // a map whose chunk area is not square was built wrong before (Paris, 10 x 12 chunks; a square one is the same with
  // px = pz), so only its keys change - the products under them are built again, the square maps' stay - instead of
  // raising MB.VERSION, which builds every map again. A stored product made under the old keys (an IndexedDB record or
  // a store entry named by the arena alone) is told apart by MB.arenaStale.
  function globAxes(names) {
    var xs = [], zs = [];
    names.forEach(function (n) { var m = /^chunk\/([0-9a-f]{4})([0-9a-f]{4})\/heights$/.exec(n); if (m) { xs.push(s16(m[1])); zs.push(s16(m[2])); } });
    if (!xs.length) return '';
    return Math.max.apply(null, xs) - Math.min.apply(null, xs) !== Math.max.apply(null, zs) - Math.min.apply(null, zs) ? '|glob-axes' : '';
  }
  // an arena product built before glob.pz on a map whose chunk area is not square: its ground colour is wrong
  MB.arenaStale = function (A) {
    var g = A && A.glob, e = g && g.extent;
    return !!(e && g.pz == null && Math.abs((e[2] - e[0]) - (e[3] - e[1])) > 1e-6);
  };
  MB.inputKey = function (manifest) {
    var parts = manifest.files.map(function (e) { return e.name + ':' + e.path + ':' + e.crc + ':' + (e.memberCrc || '') + ':' + (e.section || '') + ':' + (e.firstLevel || ''); })
      .concat((manifest.res || []).map(function (e) { return 'res:' + e.path + ':' + e.crc; })).sort();
    var h1 = fnv(MB.VERSION + globAxes(manifest.files.map(function (e) { return e.name; })) + '|' + parts.join('|')), h2 = fnv(parts.join('#'), 0x1234567);
    return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
  };
  // 29.11 (BACKLOG 148): `extent` 'chunks' (the map built to the terrain chunks' end) is a map of its own - its keys
  // carry '~chunks'; the default extent (the playable box + MARGIN) keeps the keys it always had
  MB.keys = function (manifest, gameplay, extent) {
    var k = MB.inputKey(manifest) + (extent === 'chunks' ? '~chunks' : ''), a = manifest.arena;
    return { arena: 'arena|' + a + '|' + k, relief: 'relief|' + a + '|' + k, fit: 'fit|' + a + '|' + k, map: 'map|' + a + '|' + gameplay + '|' + k };
  };

  // ---------------------------------------------------------------- packed XML (local_armor_inspector/packed_xml.decode)
  function El(tag) { this.tag = tag; this.text = null; this.kids = []; }
  El.prototype.find = function (path) {
    var parts = path.split('/'), cur = [this];
    for (var i = 0; i < parts.length; i++) {
      var nx = [];
      cur.forEach(function (e) { e.kids.forEach(function (k) { if (k.tag === parts[i]) nx.push(k); }); });
      cur = nx; if (!cur.length) return null;
    }
    return cur[0];
  };
  El.prototype.findall = function (path) {
    var parts = path.split('/'), cur = [this];
    for (var i = 0; i < parts.length; i++) {
      var nx = []; cur.forEach(function (e) { e.kids.forEach(function (k) { if (k.tag === parts[i]) nx.push(k); }); }); cur = nx;
    }
    return cur;
  };
  El.prototype.findtext = function (path) { var e = this.find(path); return e ? (e.text == null ? '' : e.text) : null; };
  var td = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  function utf8(u) { return td.decode(u); }
  MB.packedXml = function (data, name) {
    once('packed xml', name || '?');
    if (!(data[0] === 0x45 && data[1] === 0x4e && data[2] === 0xa1 && data[3] === 0x62 && data[4] === 0)) throw new Error('not a packed XML: ' + name);
    var dv = new DataView(data.buffer, data.byteOffset, data.byteLength), names = [], pos = 5;
    for (;;) { var end = data.indexOf(0, pos); if (end === pos) { pos++; break; } names.push(utf8(data.subarray(pos, end))); pos = end + 1; }
    function value(el, kind, a, b, depth) {
      if (b < a || b > data.length || depth > 100) throw new Error('Invalid packed XML bounds');
      var raw = data.subarray(a, b);
      if (kind === 0) section(el, a, b, depth + 1);
      else if (kind === 1) el.text = utf8(raw);
      else if (kind === 2) { var n = 0; for (var i = raw.length - 1; i >= 0; i--) n = n * 256 + raw[i]; if (raw.length && raw[raw.length - 1] & 128) n -= Math.pow(2, 8 * raw.length); el.text = String(n); }
      else if (kind === 3) { var s = []; for (i = 0; i + 4 <= raw.length; i += 4) s.push(String(dv.getFloat32(a + i, true))); el.text = s.join(' '); }
      else if (kind === 4) el.text = raw.length ? 'true' : 'false';
      else if (kind === 5) { var bin = ''; for (i = 0; i < raw.length; i++) bin += String.fromCharCode(raw[i]); el.text = btoa(bin); }
      else throw new Error('Unknown packed XML value');
    }
    function section(el, a, b, depth) {
      var count = dv.getUint16(a, true), own = dv.getUint32(a + 2, true), header = a + 6 + count * 6;
      if (header > b) throw new Error('Invalid packed XML header');
      var offset = own & 0xfffffff;
      value(el, own >>> 28, header, header + offset, depth);
      for (var i = 0; i < count; i++) {
        var nm = dv.getUint16(a + 6 + i * 6, true), word = dv.getUint32(a + 8 + i * 6, true), e = word & 0xfffffff, child = new El(names[nm]);
        el.kids.push(child); value(child, word >>> 28, header + offset, header + e, depth); offset = e;
      }
    }
    var root = new El('root'); section(root, pos, data.length, 0); return root;
  };
  var floats = function (s) { return String(s).trim().split(/\s+/).filter(Boolean).map(Number); };

  // ---------------------------------------------------------------- zlib (PNG IDAT) through DecompressionStream
  MB.inflate = async function (z) {
    var ds = new DecompressionStream('deflate');
    var w = ds.writable.getWriter(); w.write(z); w.close();
    var r = ds.readable.getReader(), parts = [], n = 0;
    for (;;) { var x = await r.read(); if (x.done) break; parts.push(x.value); n += x.value.length; }
    if (parts.length === 1) return parts[0];
    var out = new Uint8Array(n), p = 0; parts.forEach(function (a) { out.set(a, p); p += a.length; }); return out;
  };

  // ---------------------------------------------------------------- kernels (port-research2/kernels.js)
  function pngIdat(u8, off) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), p = off + 8, parts = [], w = 0, h = 0, tot = 0;
    while (p < u8.length) {
      var ln = dv.getUint32(p), t = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
      if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); }
      else if (t === 'IDAT') { parts.push(u8.subarray(p + 8, p + 8 + ln)); tot += ln; }
      else if (t === 'IEND') break;
      p += 12 + ln;
    }
    var z = parts.length === 1 ? parts[0] : new Uint8Array(tot);
    if (parts.length > 1) { var q = 0; parts.forEach(function (a) { z.set(a, q); q += a.length; }); }
    return { w: w, h: h, z: z };
  }
  MB.pngIdat = pngIdat;
  function unfilter(raw, w, h, bpp, out) {
    var stride = w * bpp, pos = 0, o = 0;
    for (var y = 0; y < h; y++) {
      var ft = raw[pos++], pr = o - stride, i, a, b, c;
      if (ft === 0) { for (i = 0; i < stride; i++) out[o + i] = raw[pos + i]; }
      else if (ft === 1) { for (i = 0; i < bpp; i++) out[o + i] = raw[pos + i]; for (i = bpp; i < stride; i++) out[o + i] = (raw[pos + i] + out[o + i - bpp]) & 255; }
      else if (ft === 2) { for (i = 0; i < stride; i++) out[o + i] = (raw[pos + i] + (y ? out[pr + i] : 0)) & 255; }
      else if (ft === 3) { for (i = 0; i < stride; i++) { a = i >= bpp ? out[o + i - bpp] : 0; b = y ? out[pr + i] : 0; out[o + i] = (raw[pos + i] + ((a + b) >> 1)) & 255; } }
      else if (ft === 4) {
        for (i = 0; i < stride; i++) {
          a = i >= bpp ? out[o + i - bpp] : 0; b = y ? out[pr + i] : 0; c = (y && i >= bpp) ? out[pr + i - bpp] : 0;
          var pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
          out[o + i] = (raw[pos + i] + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c))) & 255;
        }
      }
      pos += stride; o += stride;
    }
    return out;
  }
  MB.unfilter = unfilter;
  // terrain.read_heights: 'hmp\0', w, h, comp, version 4, min, max, pad, 'qpng' + PNG of int32 millimetres
  async function readHeights(blob, name) {
    once('heights', name);
    var dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength), w = dv.getUint32(4, true), h = dv.getUint32(8, true);
    if (blob[0] !== 0x68 || dv.getUint32(16, true) !== 4) throw new Error('heights: bad header ' + name);
    var I = pngIdat(blob, 36), raw = await MB.inflate(I.z);
    var px = unfilter(raw, w, h, 4, new Uint8Array(w * h * 4)), i32 = new Int32Array(px.buffer), a = new Float64Array(w * h);
    for (var i = 0; i < w * h; i++) a[i] = i32[i] * 0.001;
    return { w: w, h: h, a: a };
  }
  // terrain2/holes (22.12): '\0piz', two u32, a zlib stream of 'hol\0', w, h, version 1, then h rows of w bits, row 0 south, the
  // west cell in the lowest bit; w = h = 64 cells a chunk (32 on Ruinberg, 16 on Pilsen). Set = the game draws no ground there
  // (checked: docs/KNOWLEDGE.md «Terrain holes»)
  async function readHoles(blob, name) {
    once('holes', name);
    var d = blob[1] === 0x70 ? await MB.inflate(blob.subarray(12)) : blob, dv = new DataView(d.buffer, d.byteOffset, d.byteLength), w = dv.getUint32(4, true), h = dv.getUint32(8, true);
    if (d[0] !== 0x68 || dv.getUint32(12, true) !== 1 || d.length < 16 + h * ((w + 7) >> 3)) throw new Error('holes: bad header ' + name);
    return { w: w, h: h, row: (w + 7) >> 3, bits: d.subarray(16) };
  }
  MB.readHoles = readHoles;
  function s16(hex) { var v = parseInt(hex, 16); return v >= 0x8000 ? v - 0x10000 : v; }
  // terrain.Terrain.height_at: the client's two triangles per cell (VIS 2, n = 64 cells per 100 m chunk)
  function heightAt(T, x, z) {
    var cx = Math.floor(x / 100), cz = Math.floor(z / 100), c = T.map[cx * 65536 + cz];
    if (!c) return null;
    var a = c.a, N = c.w, M = c.h, sp = 100 / T.n;
    var xs = (x - cx * 100) / sp + 2, zs = (z - cz * 100) / sp + 2, X = Math.trunc(xs), Z = Math.trunc(zs), xf = xs - X, zf = zs - Z;
    var g = function (i, j) { return a[Math.min(j, M - 1) * N + Math.min(i, N - 1)]; };
    if ((X ^ Z) & 1) {
      var h01 = g(X, Z + 1), h10 = g(X + 1, Z);
      if (1 - xf > zf) { var h00 = g(X, Z); return h00 + (h10 - h00) * xf + (h01 - h00) * zf; }
      var h11 = g(X + 1, Z + 1); return h11 + (h01 - h11) * (1 - xf) + (h10 - h11) * (1 - zf);
    }
    var e00 = g(X, Z), e11 = g(X + 1, Z + 1);
    if (xf > zf) { var e10 = g(X + 1, Z); return e10 + (e00 - e10) * (1 - xf) + (e11 - e10) * zf; }
    var e01 = g(X, Z + 1); return e01 + (e11 - e01) * xf + (e00 - e01) * (1 - zf);
  }
  MB.heightAt = heightAt;
  function rhe(x) { var r = Math.round(x); if (Math.abs(x % 1) === 0.5) r = 2 * Math.round(x / 2); return r; }  // numpy round half to even
  // light5c.chunk_mosaic: the res x res heights of every chunk (T.n: 64, on Ensk 32, on D-Day and Westfeld 128; 22.12, before
  // 64 for all: Ensk's light was not a number - a black ground -, D-Day's and Westfeld's that of a quarter of each chunk) on one grid, zeros where no chunk
  function mosaic(T, res) {
    var ks = T.list, cx0 = 1e9, cz0 = 1e9, cx1 = -1e9, cz1 = -1e9;
    ks.forEach(function (c) { cx0 = Math.min(cx0, c.cx); cz0 = Math.min(cz0, c.cz); cx1 = Math.max(cx1, c.cx); cz1 = Math.max(cz1, c.cz); });
    var nx = cx1 - cx0 + 1, nz = cz1 - cz0 + 1, W = nx * res, out = new Float32Array(nz * res * W);
    ks.forEach(function (c) {
      var ox = (c.cx - cx0) * res, oz = (c.cz - cz0) * res;
      for (var r = 0; r < res; r++) for (var q = 0; q < res; q++) out[(oz + r) * W + ox + q] = c.a[(2 + r) * c.w + 2 + q];
    });
    return { a: out, W: W, H: nz * res, x0: cx0 * 100, z0: cz0 * 100, px: 100 / res };
  }
  // light5c.sample: bilinear of a grid at xs, zs (float32 out)
  function sample(g, gx0, gz0, gpx, xs, zs) {
    var W = xs.length, H = zs.length, out = new Float32Array(W * H), GW = g.W, GH = g.H, a = g.a, I0 = new Int32Array(W), U = new Float64Array(W), i;
    for (i = 0; i < W; i++) { var fi = (xs[i] - gx0) / gpx, i0 = Math.min(Math.max(Math.floor(fi), 0), GW - 2); I0[i] = i0; U[i] = Math.min(Math.max(fi - i0, 0), 1); }
    for (var j = 0; j < H; j++) {
      var fj = (zs[j] - gz0) / gpx, j0 = Math.min(Math.max(Math.floor(fj), 0), GH - 2), v = Math.min(Math.max(fj - j0, 0), 1), r0 = j0 * GW, r1 = r0 + GW, o = j * W;
      for (i = 0; i < W; i++) { var x = I0[i], u = U[i]; out[o + i] = a[r0 + x] * (1 - u) * (1 - v) + a[r0 + x + 1] * u * (1 - v) + a[r1 + x] * (1 - u) * v + a[r1 + x + 1] * u * v; }
    }
    return out;
  }
  // blur: three box passes per axis (Kovesi sizes), edges clamped - in place of light5c.gauss (FFT, edge-padded)
  function boxSizes(sigma, n) {
    var wI = Math.sqrt(12 * sigma * sigma / n + 1), wl = Math.floor(wI); if (wl % 2 === 0) wl--;
    var wu = wl + 2, m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4)), s = [];
    for (var i = 0; i < n; i++) s.push(i < m ? wl : wu);
    return s;
  }
  function boxH(src, dst, W, H, r) {
    var inv = 1 / (2 * r + 1);
    for (var y = 0; y < H; y++) {
      var o = y * W, acc = 0, first = src[o], last = src[o + W - 1];
      for (var k = -r; k <= r; k++) acc += src[o + Math.min(Math.max(k, 0), W - 1)];
      for (var x = 0; x < W; x++) { dst[o + x] = acc * inv; var add = x + r + 1, sub = x - r; acc += (add < W ? src[o + add] : last) - (sub > 0 ? src[o + sub] : first); }
    }
  }
  function boxV(src, dst, W, H, r) {
    var inv = 1 / (2 * r + 1), acc = new Float64Array(W), x;
    for (var k = -r; k <= r; k++) { var o = Math.min(Math.max(k, 0), H - 1) * W; for (x = 0; x < W; x++) acc[x] += src[o + x]; }
    for (var y = 0; y < H; y++) {
      var od = y * W, oa = Math.min(y + r + 1, H - 1) * W, os = Math.max(y - r, 0) * W;
      for (x = 0; x < W; x++) { dst[od + x] = acc[x] * inv; acc[x] += src[oa + x] - src[os + x]; }
    }
  }
  function blur(a, W, H, sigma, tmp) {
    C.stages.blurs = (C.stages.blurs || 0) + 1;
    if (sigma <= 0.3) return a.slice();
    var s = boxSizes(sigma, 3), t = tmp || new Float32Array(W * H), b = a.slice();
    for (var i = 0; i < 3; i++) { boxH(b, t, W, H, (s[i] - 1) >> 1); boxV(t, b, W, H, (s[i] - 1) >> 1); }
    return b;
  }
  MB.blur = blur;
  // DDS levels (dds.decode's level walk) and the colour half decode (dds._bc1_colors, RGB truncated as numpy's astype)
  function ddsLevels(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), h = dv.getUint32(12, true), w = dv.getUint32(16, true), mips = Math.max(1, dv.getUint32(28, true));
    var four = String.fromCharCode(u8[84], u8[85], u8[86], u8[87]), bs = four === 'DXT1' ? 8 : 16, p = 128, ww = w, hh = h, out = [];
    for (var l = 0; l < mips; l++) {
      var bw = Math.max(1, (ww + 3) >> 2), bh = Math.max(1, (hh + 3) >> 2);
      out.push({ w: ww, h: hh, bw: bw, bh: bh, bs: bs, off: p, four: four });
      p += bw * bh * bs; ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1);
    }
    return out;
  }
  MB.ddsLevels = ddsLevels;
  function decodeColour(u8, L) {  // -> RGBA Uint8 (alpha 255)
    var W = L.bw * 4, out = new Uint8Array(L.bw * 4 * L.bh * 4 * 4), pal = new Float64Array(12), p = L.off + (L.bs - 8);
    for (var by = 0; by < L.bh; by++) for (var bx = 0; bx < L.bw; bx++, p += L.bs) {
      var c0 = u8[p] | u8[p + 1] << 8, c1 = u8[p + 2] | u8[p + 3] << 8;
      pal[0] = (c0 >> 11 & 31) * 255 / 31; pal[1] = (c0 >> 5 & 63) * 255 / 63; pal[2] = (c0 & 31) * 255 / 31;
      pal[3] = (c1 >> 11 & 31) * 255 / 31; pal[4] = (c1 >> 5 & 63) * 255 / 63; pal[5] = (c1 & 31) * 255 / 31;
      var four = c0 > c1;
      for (var j = 0; j < 3; j++) { pal[6 + j] = four ? (2 * pal[j] + pal[3 + j]) / 3 : (pal[j] + pal[3 + j]) / 2; pal[9 + j] = four ? (pal[j] + 2 * pal[3 + j]) / 3 : 0; }
      var bits = (u8[p + 4] | u8[p + 5] << 8 | u8[p + 6] << 16 | u8[p + 7] << 24) >>> 0;
      for (var t = 0; t < 16; t++) {
        var ci = (bits >>> (2 * t)) & 3, o = ((by * 4 + (t >> 2)) * W + bx * 4 + (t & 3)) * 4;
        out[o] = pal[ci * 3]; out[o + 1] = pal[ci * 3 + 1]; out[o + 2] = pal[ci * 3 + 2]; out[o + 3] = 255;
      }
    }
    return { rgba: out, W: W, H: L.bh * 4 };
  }
  MB.decodeColour = decodeColour;
  // the game's own DXT5 colour blocks as BC1: crop at block boundaries, rows flipped (south first), BC3 colour half ->
  // BC1 4-colour as dds._bc1_from_bc3_colour; a block outside the level stays zero (black, as ground5's zero padding)
  function passThrough(u8, L, bc0, br0, bw, bh) {
    var out = new Uint8Array(bw * bh * 8);
    for (var j = 0; j < bh; j++) {
      var srow = br0 + bh - 1 - j;
      for (var i = 0; i < bw; i++) {
        if (srow < 0 || srow >= L.bh || bc0 + i < 0 || bc0 + i >= L.bw) continue;
        var p = L.off + ((srow * L.bw) + bc0 + i) * L.bs + (L.bs - 8), o = (j * bw + i) * 8;
        var c0 = u8[p] | u8[p + 1] << 8, c1 = u8[p + 2] | u8[p + 3] << 8;
        var bits = (u8[p + 4] | u8[p + 5] << 8 | u8[p + 6] << 16 | u8[p + 7] << 24) >>> 0;
        bits = ((bits >>> 24) | ((bits >>> 16 & 255) << 8) | ((bits >>> 8 & 255) << 16) | ((bits & 255) << 24)) >>> 0;
        if (c0 < c1) { var t = c0; c0 = c1; c1 = t; bits = (bits ^ 0x55555555) >>> 0; } else if (c0 === c1) bits = 0;
        out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
        out[o + 4] = bits & 255; out[o + 5] = bits >>> 8 & 255; out[o + 6] = bits >>> 16 & 255; out[o + 7] = bits >>> 24;
      }
    }
    return out;
  }
  // quickselect (the median of light5c without a full sort)
  function kth(a, k) {
    var lo = 0, hi = a.length - 1;
    while (hi > lo) {
      var piv = a[(lo + hi) >> 1], i = lo, j = hi;
      while (i <= j) { while (a[i] < piv) i++; while (a[j] > piv) j--; if (i <= j) { var t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; } }
      if (k <= j) hi = j; else if (k >= i) lo = i; else return a[k];
    }
    return a[k];
  }
  function median32(a) {  // np.median of a float32 array: mean of the two middle values in float32
    var c = a.slice(), n = c.length, m = n >> 1, hi = kth(c, m);
    if (n & 1) return hi;
    var lo = -Infinity; for (var i = 0; i < m; i++) if (c[i] > lo) lo = c[i];
    return f(f(lo + hi) / 2);
  }
  MB.median32 = median32;
  function b64ToU8(s) { var bin = atob(s), n = bin.length, u = new Uint8Array(n); for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i); return u; }
  function f32of(x) { if (typeof x === 'string') { var u = b64ToU8(x); return new Float32Array(u.buffer); } return x; }

  // ---------------------------------------------------------------- stage 1: terrain (build.build_terrain)
  async function terrainChunks(raw) {
    var t0 = now(), names = raw.names().filter(function (n) { return /^chunk\/[0-9a-f]{8}\/heights$/.test(n); }).sort();
    var list = await Promise.all(names.map(async function (n) {
      var xz = n.slice(6, 14), h = await readHeights(raw.get(n), n), hn = 'chunk/' + xz + '/holes';
      return { cx: s16(xz.slice(0, 4)), cz: s16(xz.slice(4, 8)), a: h.a, w: h.w, h: h.h, holes: raw.has(hn) ? await readHoles(raw.get(hn), hn) : null };
    }));
    var map = {}; list.forEach(function (c) { map[c.cx * 65536 + c.cz] = c; });
    C.stages.chunksDecoded = list.length;
    return { list: list, map: map, n: list[0].h - 5, ms: now() - t0 };
  }
  function bwt2(sec) {  // spacebin.SpaceBin.bwt2: bbox only (and the chunk table's size checks)
    once('space.bin section', 'BWT2');
    var dv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength), p = 0;
    if (dv.getUint32(p, true) !== 32) throw new Error('BWT2 header size'); p += 4 + 32;
    var sz = dv.getUint32(p, true), n = dv.getUint32(p + 4, true); p += 8 + sz * n;
    sz = dv.getUint32(p, true); n = dv.getUint32(p + 4, true); p += 8 + sz * n;
    if (dv.getUint32(p, true) !== 128) throw new Error('BWT2 settings size'); p += 4;
    var q = p + 128 - 16;
    return [dv.getFloat32(q, true), dv.getFloat32(q + 4, true), dv.getFloat32(q + 8, true), dv.getFloat32(q + 12, true)];
  }
  MB.bwt2 = bwt2;
  // 22.12: the ground on the game's own lattice - 64 cells a 100 m chunk, its triangles exactly (before: resampled to 2 m, up to
  // 34 m off on a cliff). Ensk's 32 heights a chunk give the same surface; of D-Day's and Westfeld's 128 every second is taken
  // (the finer ones would double what the whole map draws)
  var CELL = 100 / 64, MARGIN = 60.0;
  MB.MARGIN = MARGIN;
  // 29.11 (BACKLOG 148): the box of the terrain chunks the raw set holds (chunkExtent from the names alone, nothing
  // decoded): the map's extent 'chunks' - its real ground, objects and plants to their end (+-700 m on the usual maps)
  function chunkBox(raw) {
    var xs = [], zs = [];
    raw.names().forEach(function (n) { var m = /^chunk\/([0-9a-f]{4})([0-9a-f]{4})\/heights$/.exec(n); if (m) { xs.push(s16(m[1])); zs.push(s16(m[2])); } });
    if (!xs.length) return null;
    return [Math.min.apply(null, xs) * 100, Math.min.apply(null, zs) * 100, (Math.max.apply(null, xs) + 1) * 100, (Math.max.apply(null, zs) + 1) * 100];
  }
  MB.chunkBox = chunkBox;
  // the box a map of `extent` is built over: 'chunks' the chunks' box (never less than the default), else the playable
  // box + MARGIN
  function extentBox(raw, bb, extent) {
    var b = [bb[0] - MARGIN, bb[1] - MARGIN, bb[2] + MARGIN, bb[3] + MARGIN], c = extent === 'chunks' ? chunkBox(raw) : null;
    return c ? [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])] : b;
  }
  MB.extentBox = extentBox;
  function buildTerrain(T, box) {
    // the box widened to even lines of the lattice (at most 3.1 m), so that a cell's parity - which way its square is split,
    // playback.js buildTerrain - is the game's (heightAt above)
    var even = 2 * CELL, x0 = Math.floor(box[0] / even) * even, z0 = Math.floor(box[1] / even) * even, x1 = Math.ceil(box[2] / even) * even, z1 = Math.ceil(box[3] / even) * even;
    var nx = Math.round((x1 - x0) / CELL) + 1, nz = Math.round((z1 - z0) / CELL) + 1, g = new Float64Array(nx * nz), nan = 0, mn = Infinity, mx = -Infinity;
    for (var j = 0; j < nz; j++) for (var i = 0; i < nx; i++) {
      var h = heightAt(T, x0 + i * CELL, z0 + j * CELL);
      // 29.11 (BACKLOG 148): the last line of a box that ends where the chunks end (the extent 'chunks': +700 m) lies on
      // the next chunk, which is not there - read just inside the last one (before: the map's lowest height, a 2 m
      // wall down at the map's east and north ends)
      if (h == null) h = heightAt(T, x0 + i * CELL - (i === nx - 1 ? 1e-3 : 0), z0 + j * CELL - (j === nz - 1 ? 1e-3 : 0));
      if (h == null) { g[j * nx + i] = NaN; nan++; } else { g[j * nx + i] = h; if (h < mn) mn = h; if (h > mx) mx = h; }
    }
    if (nan) for (var k = 0; k < g.length; k++) if (g[k] !== g[k]) g[k] = mn;
    var q = new Uint16Array(nx * nz);
    for (k = 0; k < g.length; k++) q[k] = rhe((g[k] - mn) * 100) & 0xffff;
    return { x0: x0, z0: z0, cell: CELL, nx: nx, nz: nz, hmin: mn, hmax: mx, heights: q, holes: holesOf(T, x0, z0, nx, nz) };
  }
  MB.buildTerrain = buildTerrain;
  // the cells of the grid the game leaves out, a bit a cell (row after row of nx - 1), or null without any
  function holesOf(T, x0, z0, nx, nz) {
    var out = new Uint8Array(((nx - 1) * (nz - 1) + 7) >> 3), any = false;
    T.list.forEach(function (c) {
      var H = c.holes; if (!H) return;
      var i0 = Math.round((c.cx * 100 - x0) / CELL), j0 = Math.round((c.cz * 100 - z0) / CELL), n = 100 / CELL;
      for (var j = Math.max(0, -j0); j < n && j0 + j < nz - 1; j++) for (var i = Math.max(0, -i0); i < n && i0 + i < nx - 1; i++) {
        var u = Math.floor(i * H.w / n), v = Math.floor(j * H.h / n);
        if (H.bits[v * H.row + (u >> 3)] >> (u & 7) & 1) { var k = (j0 + j) * (nx - 1) + i0 + i; out[k >> 3] |= 1 << (k & 7); any = true; }
      }
    });
    return any ? out : null;
  }
  // 22.12: which of the holes the page leaves out of the ground: those a drawn model that cannot be destroyed fills - its triangles lie
  // over or under every one of HOLE_AT x HOLE_AT points of the cell. The ground stays in the rest (under water, under a house the
  // game itself takes away, where our coarser rock falls short of the cell): there the eye would look into nothing.
  // recs: visual records -> { holes: bits as the terrain's, or null, cells: the game's, open: left out }
  var HOLE_AT = 3;
  MB.openHoles = function (t, recs) {
    var H = t.holes, W = t.nx - 1, D = t.nz - 1, res = { holes: null, cells: 0, open: 0 }; if (!H) return res;
    var IW = W + 1, S = new Int32Array(IW * (D + 1)), i, j, k;   // how many holes lie south-west of a corner
    for (j = 0; j < D; j++) for (i = 0, k = 0; i < W; i++) { var q = j * W + i; k += H[q >> 3] >> (q & 7) & 1; S[(j + 1) * IW + i + 1] = S[j * IW + i + 1] + k; }
    res.cells = S[S.length - 1];
    function near(x0, z0, x1, z1) {   // is there a hole in the box
      var a = Math.max(0, Math.floor((x0 - t.x0) / t.cell)), b = Math.min(W, Math.floor((x1 - t.x0) / t.cell) + 1), c = Math.max(0, Math.floor((z0 - t.z0) / t.cell)), d = Math.min(D, Math.floor((z1 - t.z0) / t.cell) + 1);
      return b > a && d > c && S[d * IW + b] - S[c * IW + b] - S[d * IW + a] + S[c * IW + a] > 0;
    }
    var N = HOLE_AT, g = { x0: t.x0, z0: t.z0, c: t.cell / N, nx: W * N, nz: D * N }, full = new Uint8Array(g.nx * g.nz), fill = function (at) { full[at] = 1; };
    recs.forEach(function (r) {
      if (r.destructible || r.cards != null) return;
      for (var n = 0; n < r.n; n++) {
        var m = r.m.subarray(n * 12, n * 12 + 12), e = [m[9], m[11], m[9], m[11]];
        for (var c = 0; c < 3; c++) for (var s = 0; s < 2; s++) { var u = r.pmin[c] * m[c * 3 + s * 2], v = (r.pmin[c] + r.prange[c]) * m[c * 3 + s * 2]; e[s] += Math.min(u, v); e[2 + s] += Math.max(u, v); }
        if (!near(e[0], e[1], e[2], e[3])) continue;
        var p = placed(r, n), I = r.i;
        for (var f = 0; f < I.length; f += 3) {
          var a = I[f] * 3, b = I[f + 1] * 3, d = I[f + 2] * 3;
          if (near(Math.min(p[a], p[b], p[d]), Math.min(p[a + 2], p[b + 2], p[d + 2]), Math.max(p[a], p[b], p[d]), Math.max(p[a + 2], p[b + 2], p[d + 2]))) overCells(g, p, a, b, d, fill);
        }
      }
    });
    var out = new Uint8Array(H.length);
    for (j = 0; j < D; j++) for (i = 0; i < W; i++) {
      q = j * W + i; if (!(H[q >> 3] >> (q & 7) & 1)) continue;
      for (k = 0; k < N * N && full[(j * N + (k / N | 0)) * g.nx + i * N + k % N]; k++);
      if (k === N * N) { out[q >> 3] |= 1 << (q & 7); res.open++; }
    }
    if (res.open) res.holes = out;
    return res;
  };

  // ---------------------------------------------------------------- stage 3: global colour map (ground5.global_map, pass-through)
  function chunkExtent(T) {
    var xs = T.list.map(function (c) { return c.cx; }), zs = T.list.map(function (c) { return c.cz; });
    return [Math.min.apply(null, xs) * 100, Math.min.apply(null, zs) * 100, (Math.max.apply(null, xs) + 1) * 100, (Math.max.apply(null, zs) + 1) * 100];
  }
  function globalMap(raw, man, ext, box, arena) {
    var data = raw.get('global_am.dds'); once('dds', 'global_am.dds');
    var src = man.files.filter(function (e) { return e.name === 'global_am.dds'; })[0];
    // 21.12 (the user on 1.64, Paris): the picture is stretched over the whole chunk extent on each axis on its own - on
    // Paris (10 x 12 chunks, the one battle map not square) a pixel is 0.244 m along x and 0.293 m along z; one size
    // from the width for both ran the rows past the picture's end (black ground south of z -300). px along x, pz along z
    var L = ddsLevels(data), n = L[0].w, nh = L[0].h, px = (ext[2] - ext[0]) / n, pz = (ext[3] - ext[1]) / nh, ez1 = ext[3], ex0 = ext[0];
    // the Python crop (ground5.global_map), then widened to 32-px boundaries so that 4 levels stay whole blocks
    var c0 = Math.floor((box[0] - ex0) / px), c1 = Math.ceil((box[2] - ex0) / px), r0 = Math.floor((ez1 - box[3]) / pz), r1 = Math.ceil((ez1 - box[1]) / pz);
    var A = 32, ca = Math.floor(c0 / A) * A, ra = Math.floor(r0 / A) * A, W = Math.ceil((c1 - ca) / A) * A, H = Math.ceil((r1 - ra) / A) * A;
    var levels = [];
    for (var l = 0; l < Math.min(4, L.length); l++) {
      var s = 4 << l;
      levels.push({ w: W >> l, h: H >> l, bc1: passThrough(data, L[l], ca / s, ra / s, W / s, H / s) });
    }
    var glob = { x0: ex0 + ca * px, z0: ez1 - (ra + H) * pz, px: px, pz: pz, w: W, h: H, bc1: levels, source: 'spaces/' + arena + '/global_am.dds', sourceSize: src ? src.sourceSize : null,
      level: n, extent: ext.slice(), method: 'pass-through of the DDS colour blocks (no re-encode)', fit: null };
    // the minimap's white balance reads the 2048 level, as it always did (minimapCells: its sums at 4096 would take four times the
    // memory for the same means)
    var ml = 0; while (ml + 1 < L.length && L[ml].w > 2048) ml++;
    if (ml) { n = L[ml].w; nh = L[ml].h; px = (ext[2] - ext[0]) / n; pz = (ext[3] - ext[1]) / nh; c0 = Math.floor((box[0] - ex0) / px); c1 = Math.ceil((box[2] - ex0) / px); r0 = Math.floor((ez1 - box[3]) / pz); r1 = Math.ceil((ez1 - box[1]) / pz); }
    return { glob: glob, py: { c0: c0, c1: c1, r0: r0, r1: r1, n: n, nh: nh, px: px, pz: pz }, L: L.slice(ml), data: data };
  }
  MB.globalMap = globalMap;
  // ground5.fit_to_minimap: per-channel gain that brings the mean colour of the global map to the minimap's
  // round 9: only the blocks of the crop are decoded (round 8 decoded the whole 2048 level for it)
  function decodeRegion(u8, L, bx0, by0, bx1, by1) {
    var bw = L.bw, sub = { bw: bx1 - bx0, bh: by1 - by0, bs: L.bs, off: 0 }, tmp = new Uint8Array(sub.bw * sub.bh * L.bs);
    for (var by = by0; by < by1; by++) tmp.set(u8.subarray(L.off + (by * bw + bx0) * L.bs, L.off + (by * bw + bx1) * L.bs), (by - by0) * sub.bw * L.bs);
    return decodeColour(tmp, sub);
  }
  // the per-cell part of ground5.fit_to_minimap that does not depend on the gameplay: for every minimap pixel inside the
  // rim whose own luminance passes, the mean colour of the global map under it (kept per arena: another gameplay only
  // drops the cells its placements block)
  function minimapCells(raw, G, arena) {
    var mmd = raw.get('mmap.dds'); once('dds', 'mmap.dds');
    var ML = ddsLevels(mmd)[0], mm = decodeColour(mmd, ML), n = ML.h;
    var P = G.py, Wc = Math.floor((P.c1 - P.c0 + 15) / 16) * 16, Hc = Math.floor((P.r1 - P.r0 + 15) / 16) * 16;
    var c1 = Math.min(P.n, P.c0 + Wc), r1 = Math.min(P.nh || P.n, P.r0 + Hc), ch = r1 - P.r0, cw = c1 - P.c0;
    var bx0 = P.c0 >> 2, by0 = P.r0 >> 2, D0 = decodeRegion(G.data, G.L[0], bx0, by0, (c1 + 3) >> 2, (r1 + 3) >> 2), D = { rgba: D0.rgba, W: D0.W };
    var ox = bx0 * 4, oy = by0 * 4;
    var gx0 = G.glob.extent[0] + P.c0 * P.px, gz0 = G.glob.extent[3] - (P.r0 + Hc) * P.pz, gpx = P.px, gpz = P.pz;   // 21.12: z by its own pixel size
    var IW = Wc + 1, I = [new Float64Array((Hc + 1) * IW), new Float64Array((Hc + 1) * IW), new Float64Array((Hc + 1) * IW)];
    for (var c = 0; c < 3; c++) {  // integral image of the padded crop / 255 (float32 values, float64 sums: g.cumsum(0).cumsum(1))
      var Ic = I[c], col = new Float64Array(Wc);
      for (var y = 0; y < Hc; y++) {
        for (var x = 0; x < Wc; x++) {  // cumsum(0) then cumsum(1), both in float32 as numpy does for a float32 array
          var v = 0;
          if (y < ch && x < cw) { var sy = P.r0 + ch - 1 - y; v = f(D.rgba[((sy - oy) * D.W + P.c0 + x - ox) * 4 + c] / 255); }
          col[x] = f(col[x] + v);
        }
        var row = 0;
        for (x = 0; x < Wc; x++) { row = f(row + col[x]); Ic[(y + 1) * IW + x + 1] = row; }
      }
    }
    var ax0 = arena[0], az1 = arena[3], mpx = (arena[2] - arena[0]) / n, rim = Math.trunc(0.05 * n), cells = [], idx = [];
    function sum(Ic, ra, rb, ca, cb) { return Ic[rb * IW + cb] - Ic[ra * IW + cb] - Ic[rb * IW + ca] + Ic[ra * IW + ca]; }
    for (var j = rim; j < n - rim; j++) {
      var zhi = az1 - j * mpx, zlo = zhi - mpx, ra = rhe((zlo - gz0) / gpz), rb = rhe((zhi - gz0) / gpz);
      for (var i = rim; i < n - rim; i++) {
        var ca = rhe((ax0 + i * mpx - gx0) / gpx), cb = rhe((ax0 + (i + 1) * mpx - gx0) / gpx), den = Math.max(1, (rb - ra) * (cb - ca));
        var o = (j * mm.W + i) * 4, Y0 = f(mm.rgba[o] / 255), Y1 = f(mm.rgba[o + 1] / 255), Y2 = f(mm.rgba[o + 2] / 255);
        if (Y0 * 0.299 + Y1 * 0.587 + Y2 * 0.114 <= 0.2) continue;
        idx.push(j * n + i); cells.push(sum(I[0], ra, rb, ca, cb) / den, sum(I[1], ra, rb, ca, cb) / den, sum(I[2], ra, rb, ca, cb) / den, Y0, Y1, Y2);
      }
    }
    return { n: n, idx: Int32Array.from(idx), cells: Float64Array.from(cells) };
  }
  // the gameplay part: cells under objects, plants and water are dropped, then per channel gain = mean minimap / mean map
  function minimapFit(MC, arena, pts, water) {
    var n = MC.n, ax0 = arena[0], az1 = arena[3], mpx = (arena[2] - arena[0]) / n, blocked = new Uint8Array(n * n);
    pts.forEach(function (p) {
      var i = Math.trunc((p[0] - ax0) / mpx), j = Math.trunc((az1 - p[1]) / mpx), k = Math.trunc(p[2] / mpx) + 1;
      for (var jj = Math.max(0, j - k); jj < Math.min(n, Math.max(0, j + k + 1)); jj++) for (var ii = Math.max(0, i - k); ii < Math.min(n, Math.max(0, i + k + 1)); ii++) blocked[jj * n + ii] = 1;
    });
    water.forEach(function (w) {
      var i0 = Math.trunc((w.x0 - ax0) / mpx), i1 = Math.trunc((w.x1 - ax0) / mpx), j0 = Math.trunc((az1 - w.z1) / mpx), j1 = Math.trunc((az1 - w.z0) / mpx);
      for (var jj = Math.max(0, j0); jj < Math.min(n, Math.max(0, j1 + 1)); jj++) for (var ii = Math.max(0, i0); ii < Math.min(n, Math.max(0, i1 + 1)); ii++) blocked[jj * n + ii] = 1;
    });
    var sx = [0, 0, 0], sy2 = [0, 0, 0], cnt = 0, C6 = MC.cells, c;
    for (var q = 0; q < MC.idx.length; q++) {
      if (blocked[MC.idx[q]]) continue;
      for (c = 0; c < 3; c++) { sx[c] += C6[q * 6 + c]; sy2[c] += C6[q * 6 + 3 + c]; }
      cnt++;
    }
    var M = [];
    for (c = 0; c < 12; c++) M.push(0);
    for (c = 0; c < 3; c++) M[c * 3 + c] = Math.round(sy2[c] / cnt / Math.max(1e-6, sx[c] / cnt) * 1e5) / 1e5;
    return { fit: M, pixels: cnt };
  }

  // ---------------------------------------------------------------- stage 4: water, sun, mode (build.build_water, build_sun, build_mode)
  function water(raw, box) {
    return waterPieces(waterBodies(raw).map(function (w) { return { x0: Math.max(w.x0, box[0]), z0: Math.max(w.z0, box[1]), x1: Math.min(w.x1, box[2]), z1: Math.min(w.z1, box[3]), y: w.y }; })
      .filter(function (w) { return w.x1 > w.x0 && w.z1 > w.z0; }));
  }
  function waterBodies(raw) {   // the map's water rectangles whole, beyond the built box too
    var s = raw.get('space.bin/BWWa');
    var dv = new DataView(s.buffer, s.byteOffset, s.byteLength), size = dv.getUint32(0, true), count = dv.getUint32(4, true), out = [];
    for (var i = 0; i < count; i++) {
      var p = 8 + i * size, F = [0, 1, 2, 3, 4, 5].map(function (k) { return dv.getFloat32(p + 4 * k, true); });
      out.push({ x0: F[0], z0: F[2], x1: F[3], z1: F[5], y: F[1] });
    }
    return out;
  }
  MB.waterBodies = waterBodies;
  // 29.11 (BACKLOG 148, the user: the water flickers): rectangles at one level that overlap (Pilsen: 64 m^2 and 19 m^2 where
  // its rivers meet, measured) were two coplanar transparent planes - they fight in depth whatever the depth range, the
  // overlap flickering between one and two layers of water. Each keeps only what no earlier one at its level covers
  // (up to four pieces); rectangles at other levels are left as they are.
  function waterPieces(list) {
    function cut(a, b) {   // a minus b, as rectangles
      if (b.x0 >= a.x1 || b.x1 <= a.x0 || b.z0 >= a.z1 || b.z1 <= a.z0) return [a];
      var out = [], mx0 = Math.max(a.x0, b.x0), mx1 = Math.min(a.x1, b.x1);
      if (a.x0 < b.x0) out.push({ x0: a.x0, z0: a.z0, x1: b.x0, z1: a.z1, y: a.y });
      if (b.x1 < a.x1) out.push({ x0: b.x1, z0: a.z0, x1: a.x1, z1: a.z1, y: a.y });
      if (a.z0 < b.z0) out.push({ x0: mx0, z0: a.z0, x1: mx1, z1: b.z0, y: a.y });
      if (b.z1 < a.z1) out.push({ x0: mx0, z0: b.z1, x1: mx1, z1: a.z1, y: a.y });
      return out;
    }
    var res = [];
    list.forEach(function (w, i) {
      var pieces = [w];
      for (var j = 0; j < i; j++) if (Math.abs(list[j].y - w.y) < 1e-3) pieces = [].concat.apply([], pieces.map(function (p) { return cut(p, list[j]); }));
      res.push.apply(res, pieces);
    });
    return res;
  }
  MB.waterPieces = waterPieces;
  function sun(raw) {
    var env = MB.packedXml(raw.get('environments.xml'), 'environments.xml');
    var guid = env.findtext('activeEnvironment').trim().replace(/\./g, '-');
    var e = MB.packedXml(raw.get('environment.xml'), 'environment.xml'), dn = e.find('day_night_cycle');
    var fl = function (path) { return floats(dn.findtext(path) || '0'); };
    return { source: 'environments/' + guid + '/environment.xml day_night_cycle', angle: fl('deferred/angle')[0], angleZ: fl('deferred/angleZ')[0],
      forwardAngle: fl('forward/angle')[0], forwardAngleZ: fl('forward/angleZ')[0], startTime: fl('starttime')[0], color: fl('sunLightColor'), ambientTint: fl('ambientTint') };
  }
  // 22.12: the game's own fog of the map - its environment.xml Fog values (the deferred renderer's): density D per m at the
  // height H, thinning by F per m of height (powers of 2, sky.js GAME_K), from S m off the camera; the sun's glow in it
  // (its colour, exponent, start); the low sky band (sines of the view's elevation: full at lo, gone at hi) -> null without them
  function fogOf(raw) {
    var e = MB.packedXml(raw.get('environment.xml'), 'environment.xml'), g = e && e.find('Fog');
    var fl = function (p) { var t = g && g.findtext('deferred/' + p), v = t == null ? [] : floats(t); return v.length && v.every(isFinite) ? v : null; }, one = function (p, d) { var v = fl(p); return v ? v[0] : d; };
    if (!(one('density', 0) > 0)) return null;
    return { D: one('density'), H: one('height', 0), F: one('heightFalloff', 0), S: one('startDistance', 0), color: (fl('color') || [1, 1, 1]).slice(0, 3),
      glow: (fl('scatterColor') || [0, 0, 0]).slice(0, 3), glowS: one('scatterStart', 0), glowE: one('scatterExponent', 1), lo: one('skyLow', 0), hi: one('skyHigh', 0) };
  }
  MB.fogOf = fogOf;
  // 29.11 (BACKLOG 148): THE GAME'S SKY - the standard-graphics sky dome's panorama (the mod's sky.dds: 4096x1024 DXT1,
  // the sky and the map's far surroundings, 360 degrees wide) for the page's sky sphere round the camera.
  // The mapping (docs/KNOWLEDGE.md «The game's sky panorama»): the client's dome (skyDome/forward/skybox, a 20 m sphere,
  // the same primitives on every map read) carries u = 0.25 + (atan2(z, x) + pi) / 2pi in its own axes and v linear in
  // elevation, 0.821 of the picture a 90 degrees (measured: its vertices' uv); the dome turned by environment.xml's
  // SkyDome worldMatrixForward (world = x * row0 + z * row2: inferred - on Fjords the painted sun stands 4 degrees and on
  // Pilsen 19 degrees from the sun's azimuth, Prokhorovka's hazy picture does not decide). Its v at eye level 0.757; the
  // pictures' own horizon row is drawn at eye level: sky.js HORIZON_V (0.743, measured on Fjords' picture; the one owner
  // of that number - 29.11, BACKLOG 148: before, SKY_V0 0.72 here, a guess the page had already left). sky.js is loaded
  // before this file (the page, the build worker, the node tests). The dome's y offset is not used (a dome round the
  // camera has no place).
  var SKY_PER90 = 0.821;
  MB.SKY = { per90: SKY_PER90, u0: 0.25 };
  function skyOf(raw) {
    if (!raw.has('sky.dds')) return null;
    if (!G.BullbaSky) throw new Error('mapbuild.js: sky.js is not loaded (BullbaSky.HORIZON_V, the horizon row of the panorama)');
    var SKY_V0 = G.BullbaSky.HORIZON_V;
    var data = raw.get('sky.dds'); once('dds', 'sky.dds');
    var L = ddsLevels(data);
    if (L[0].four !== 'DXT1' || data.length < L[0].off + L[0].bw * L[0].bh * 8) return null;   // the forward panoramas are DXT1
    var l0 = L[0], bc1 = data.slice(l0.off, l0.off + l0.bw * l0.bh * 8);
    // the horizon, sky and ground colours (display values) for the haze and the rim fade: mean colours of the rows of
    // an elevation band, from the smallest level at least 512 px wide (one decode)
    var Ls = L.filter(function (x) { return x.w >= 512; }).pop() || l0, img = decodeColour(data, Ls);
    function band(e0, e1) {
      var s = [0, 0, 0], n = 0;
      for (var y = 0; y < Ls.h; y++) {
        var e = (SKY_V0 - (y + 0.5) / Ls.h) / SKY_PER90 * 90; if (e < e0 || e > e1) continue;
        for (var x = 0; x < Ls.w; x++) { var o = (y * img.W + x) * 4; s[0] += img.rgba[o]; s[1] += img.rgba[o + 1]; s[2] += img.rgba[o + 2]; n++; }
      }
      return n ? s.map(function (c) { return Math.round(c / n / 255 * 1000) / 1000; }) : null;
    }
    var e = MB.packedXml(raw.get('environment.xml'), 'environment.xml'), sd = e && e.find('SkyDome');
    var mt = sd ? floats(sd.findtext('worldMatrixForward') || sd.findtext('worldMatrix') || '') : [];
    if (mt.length < 12) mt = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    var src = (raw.manifest && raw.manifest.files || []).filter(function (x) { return x.name === 'sky.dds'; })[0];
    return { w: l0.w, h: l0.h, bc1: bc1, row0: [mt[0], mt[2]], row2: [mt[6], mt[8]], v0: SKY_V0, per90: SKY_PER90, u0: 0.25,
      zen: band(25, 60), band: band(-1, 2), below: band(-27, -10), source: src ? src.path : 'sky.dds' };
  }
  MB.skyOf = skyOf;
  // 29.11 (BACKLOG 148): THE FAR RELIEF - the game's outland cascades (the mod's outland/height_<n>.png: 16-bit grey
  // height maps over their boxes: cascade 0 +-2.8 km, cascade 1 +-21 km / Pilsen +-16 km; docs/KNOWLEDGE.md «The
  // outland») as coarse meshes round the map, each with a hole where the nearer ground is drawn: cascade 0 round the
  // built box (60 m past the border or the chunks' end), cascade 1 (`far.ring`) round cascade 0's box - for the page's
  // far relief switch (far-relief.js draws them, in the page's far pass).
  // Reading (measured 29.11 against the map's own heights inside +-650 m): column 0 west, ROW 0 NORTH, texel centres from
  // edge to edge of the box, the 16 bits linear over the box's height range (y0..y1) - Prokhorovka rms 1.5 m, Pilsen
  // 0.4 m; Fjords 25 m (its cascade under the map differs from the map; the join below takes it up). Cascade 1 read the
  // same way: docs/KNOWLEDGE.md §20 (its agreement with cascade 0 over cascade 0's box).
  // A ring (ringOf): a tensor grid - over the inner box's range lines of P.step (the box's edges on lines), outside
  // spacings growing by P.grow a line to P.stepMax, to the cascade's edge; a vertex takes the cascade's mean over its own
  // cell. The hole leaves one strip of a line under the inner surface's rim, sunk below it (its lowest height within
  // P.innerR, less P.innerDrop), so no slit opens between the two; the vertices on the inner box's edge take the inner
  // surface's height along the edge within half a step (P.edgeIn inward: the map's lowest there; cascade 0's mean - its
  // lowest over 400 m of hills would dent the seam by tens of metres) less P.edgeDrop; outside, the cascade's height plus
  // the rim's difference (inner minus cascade at the nearest rim point) fading out over P.blend - on cascade 1 this takes
  // up a seam of 75-120 m (cascade 1 read as cascade 0 lies that much lower at cascade 0's edge, measured 29.11: its
  // reading is not confirmed, docs/KNOWLEDGE.md §20).
  // Cascade 0 lies under the map's ground (FAR), cascade 1 under cascade 0 (FAR1). Spacings, depths and widths: GUESSES
  // (reasoned, not looked at). Colour (29.11 after 1.43): the outland's own tile maps where the bundle has them
  // (tileMap, a texture per ring); else, and as each vertex's colour, a plain colour taken from the map's ground near the rim - global_am's 40 m mean at the nearest rim point, blending into the whole
  // rim's mean over 1 200 m (so cascade 1, 2.2 km and more from the map, takes the mean) -, display (sRGB) bytes. A map
  // without the file, a built box not inside the cascade or a PNG not 16-bit grey -> null (nothing drawn); cascade 1
  // only beside a cascade 0 and round it.
  var FAR = { step: 40, grow: 1.08, stepMax: 60, edgeIn: 4, edgeDrop: 0.5, innerR: 60, innerDrop: 3, blend: 600, colourR: 20, colourBlend: 1200 };
  // cascade 1: 200 m lines over cascade 0's box (its outer lines are 60 m), growing 1.1 a line to 500 m; its strip under
  // cascade 0 sunk 20 m below cascade 0's lowest within 400 m; the join fades over 3 km - GUESSES (reasoned: the far
  // pass resolves well under 20 m at 2.8 km whatever its near plane - far-relief.js split -; the rest is ground seen
  // from 2 km and more). 22.12: both grids finer (250 m and 2 km lines before: the hills' shapes were lost between them;
  // outputs/far-relief-look-2026-12-22), 27-57 k triangles in all, under 1 % of any map's
  var FAR1 = { step: 200, grow: 1.1, stepMax: 500, edgeIn: 30, edgeDrop: 2, innerR: 400, innerDrop: 20, blend: 3000 };
  MB.FAR = FAR; MB.FAR1 = FAR1;
  // the grid lines along one axis: the box [a0, a1] in equal steps of about P.step, then outward to [c0, c1]
  function farAxis(a0, a1, c0, c1, P) {
    P = P || FAR;
    var n = Math.max(1, Math.round((a1 - a0) / P.step)), s = (a1 - a0) / n, mid = [], lo = [], hi = [], i, x, st;
    for (i = 0; i <= n; i++) mid.push(a0 + i * s);
    for (x = a0, st = P.step; x > c0; st = Math.min(P.stepMax, st * P.grow)) { x = x - st - c0 < 0.5 * st ? c0 : x - st; lo.push(x); }
    for (x = a1, st = P.step; x < c1; st = Math.min(P.stepMax, st * P.grow)) { x = c1 - (x + st) < 0.5 * st ? c1 : x + st; hi.push(x); }
    return { v: lo.reverse().concat(mid, hi), lo: lo.length, n: n };
  }
  MB.farAxis = farAxis;
  function smooth(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function u16of(x) { if (typeof x === 'string') { var u = b64ToU8(x); return new Uint16Array(u.buffer); } return x; }
  function u8of(x) { return typeof x === 'string' ? b64ToU8(x) : x; }
  // a cascade's height map (the raw file `name`) -> { box, mean(x, z, rx, rz), low(xa, xb, za, zb), path, size } or null
  async function heightField(raw, name) {
    var man = raw.manifest, e = (man && man.files || []).filter(function (x) { return x.name === name; })[0];
    if (!e || !raw.has(e.name) || !e.box || e.box.length !== 6) return null;
    var cb = e.box, cx0 = cb[0], cy0 = cb[1], cz0 = cb[2], cx1 = cb[3], cy1 = cb[4], cz1 = cb[5];
    var png = raw.get(e.name); once('png', e.name);
    if (png[24] !== 16 || png[25] !== 0 || png[28] !== 0) return null;   // 16-bit grey, not interlaced
    var I = pngIdat(png, 0), W = I.w, H = I.h, px = unfilter(await MB.inflate(I.z), W, H, 2, new Uint8Array(W * H * 2));
    // a reduced grid (block means, <= 512 a side) as an integral image of heights in metres, and the block means
    var f = Math.max(1, Math.round(W / 512)), RW = Math.floor(W / f), RH = Math.floor(H / f), IW = RW + 1, S = new Float64Array((RH + 1) * IW), R = new Float32Array(RW * RH);
    var sc = (cy1 - cy0) / 65535 / (f * f), i, j;
    for (j = 0; j < RH; j++) {
      var row = 0;
      for (i = 0; i < RW; i++) {
        var sum = 0;
        for (var bj = 0; bj < f; bj++) for (var bi = 0; bi < f; bi++) { var o = ((j * f + bj) * W + i * f + bi) * 2; sum += px[o] << 8 | px[o + 1]; }
        var hm = cy0 + sum * sc; R[j * RW + i] = hm;
        row += hm; S[(j + 1) * IW + i + 1] = S[j * IW + i + 1] + row;
      }
    }
    // a reduced texel's centre: the mean of its f source texels, whose centres run from the box's west / north edge
    var ux = (cx1 - cx0) / (W - 1) * f, uz = (cz1 - cz0) / (H - 1) * f, sh = (f - 1) / 2 / f;
    function mean(x, z, rx, rz) {   // the cascade's mean height over [x - rx, x + rx] x [z - rz, z + rz], at least a texel
      var fi = (x - cx0) / ux - sh, fj = (cz1 - z) / uz - sh;
      var i0 = Math.max(0, Math.min(RW - 1, Math.round(fi - rx / ux))), i1 = Math.max(i0 + 1, Math.min(RW, Math.round(fi + rx / ux) + 1));
      var j0 = Math.max(0, Math.min(RH - 1, Math.round(fj - rz / uz))), j1 = Math.max(j0 + 1, Math.min(RH, Math.round(fj + rz / uz) + 1));
      return (S[j1 * IW + i1] - S[j0 * IW + i1] - S[j1 * IW + i0] + S[j0 * IW + i0]) / ((i1 - i0) * (j1 - j0));
    }
    function low(xa, xb, za, zb) {   // the lowest block mean whose centre lies in [xa, xb] x [za, zb] (at least the nearest)
      var i0 = Math.max(0, Math.min(RW - 1, Math.ceil((xa - cx0) / ux - sh))), i1 = Math.max(i0, Math.min(RW - 1, Math.floor((xb - cx0) / ux - sh)));
      var j0 = Math.max(0, Math.min(RH - 1, Math.ceil((cz1 - zb) / uz - sh))), j1 = Math.max(j0, Math.min(RH - 1, Math.floor((cz1 - za) / uz - sh))), m = Infinity;
      for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++) { var v = R[jj * RW + ii]; if (v < m) m = v; }
      return m;
    }
    // the slopes for the shading and for what grows there: the cascade's unit normal's x and z as two bytes (128 = 0) a
    // point, from the heights reduced to at most `most` a side -> { w, h, d }
    function normals(most) {
      var g = Math.max(1, Math.ceil(W / most)), w = Math.floor(W / g), h = Math.floor(H / g), B = new Float32Array(w * h), k = (cy1 - cy0) / 65535 / (g * g), d = new Uint8Array(w * h * 2);
      for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
        var s = 0; for (var a = 0; a < g; a++) for (var b = 0; b < g; b++) { var o = ((j * g + a) * W + i * g + b) * 2; s += px[o] << 8 | px[o + 1]; }
        B[j * w + i] = s * k;
      }
      var mx = (cx1 - cx0) / (W - 1) * g, mz = (cz1 - cz0) / (H - 1) * g;
      for (j = 0; j < h; j++) for (i = 0; i < w; i++) {
        var i0 = Math.max(0, i - 1), i1 = Math.min(w - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(h - 1, j + 1);
        var x = (B[j * w + i1] - B[j * w + i0]) / ((i1 - i0) * mx), z = (B[j0 * w + i] - B[j1 * w + i]) / ((j1 - j0) * mz), l = Math.sqrt(x * x + z * z + 1), q = (j * w + i) * 2;
        d[q] = Math.round(128 - x / l * 127); d[q + 1] = Math.round(128 - z / l * 127);
      }
      return { w: w, h: h, d: d };
    }
    return { box: cb.slice(), mean: mean, low: low, normals: normals, path: e.path, size: [W, H], tile: e.blend > 0 ? e.blend : null };
  }
  MB.heightField = heightField;
  // one ring of far relief: the cascade F round the inner surface { box: [x0, z0, x1, z1], low(xa, xb, za, zb), edge (the
  // height its rim vertices start from; low when absent) } with the
  // spacings and depths P -> positions (game axes), triangles, the hole (nothing of the ring inside it), its extent
  // [x0, y0, z0, x1, y1, z1], each vertex's signed distance beyond the inner box, the rim's difference
  function ringOf(F, inner, P) {
    var cb = F.box, ib = inner.box, i, j, k;
    var X = farAxis(ib[0], ib[2], cb[0], cb[3], P), Z = farAxis(ib[1], ib[3], cb[2], cb[5], P), nx = X.v.length, nz = Z.v.length;
    // the hole: the cells inside the inner box shrunk by one line on each side
    function inHole(i, j) { return i >= X.lo + 1 && i < X.lo + X.n - 1 && j >= Z.lo + 1 && j < Z.lo + Z.n - 1; }
    var used = new Int32Array(nx * nz).fill(-1), n = 0, tris = [];
    function use(q) { if (used[q] < 0) used[q] = n++; return used[q]; }
    for (j = 0; j < nz - 1; j++) for (i = 0; i < nx - 1; i++) {
      if (inHole(i, j)) continue;
      var a = use(j * nx + i), b = use(j * nx + i + 1), c = use((j + 1) * nx + i), d4 = use((j + 1) * nx + i + 1);
      // the diagonal alternates with the cell's parity, as the map's own tiles
      if ((i ^ j) & 1) tris.push(a, c, b, b, c, d4); else tris.push(a, c, d4, a, d4, b);
    }
    function rimAt(x, z) {   // a point on the inner box's edge: the inner surface's lowest along the edge within half a step, P.edgeIn inward
      var r = P.step / 2, xa = x - r, xb = x + r, za = z - r, zb = z + r;
      if (x <= ib[0] + 1e-6) xb = ib[0] + P.edgeIn; if (x >= ib[2] - 1e-6) xa = ib[2] - P.edgeIn;
      if (z <= ib[1] + 1e-6) zb = ib[1] + P.edgeIn; if (z >= ib[3] - 1e-6) za = ib[3] - P.edgeIn;
      return (inner.edge || inner.low)(xa, xb, za, zb) - P.edgeDrop;
    }
    var pos = new Float32Array(n * 3), dist = new Float64Array(n), offs = [], ext = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      k = used[j * nx + i]; if (k < 0) continue;
      var x = X.v[i], z = Z.v[j], d = Math.max(ib[0] - x, x - ib[2], ib[1] - z, z - ib[3]), h;
      var rx = (X.v[Math.min(nx - 1, i + 1)] - X.v[Math.max(0, i - 1)]) / 4, rz = (Z.v[Math.min(nz - 1, j + 1)] - Z.v[Math.max(0, j - 1)]) / 4;
      if (d < -1e-6) h = inner.low(x - P.innerR, x + P.innerR, z - P.innerR, z + P.innerR) - P.innerDrop;
      else if (d <= 1e-6) { h = rimAt(x, z); offs.push(h - F.mean(x, z, rx, rz)); }
      else {
        var gx = Math.max(ib[0], Math.min(ib[2], x)), gz = Math.max(ib[1], Math.min(ib[3], z));
        h = F.mean(x, z, rx, rz) + (rimAt(gx, gz) - F.mean(gx, gz, P.step / 2, P.step / 2)) * (1 - smooth(0, P.blend, d));
      }
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z; dist[k] = d;
      ext[0] = Math.min(ext[0], x); ext[1] = Math.min(ext[1], h); ext[2] = Math.min(ext[2], z); ext[3] = Math.max(ext[3], x); ext[4] = Math.max(ext[4], h); ext[5] = Math.max(ext[5], z);
    }
    var abs = offs.map(Math.abs), r1 = function (v) { return Math.round(v * 10) / 10; };
    return { pos: pos, idx: n < 65536 ? Uint16Array.from(tris) : Uint32Array.from(tris), verts: n, tris: tris.length / 3, grid: [nx, nz], dist: dist,
      hole: [X.v[X.lo + 1], Z.v[Z.lo + 1], X.v[X.lo + X.n - 1], Z.v[Z.lo + Z.n - 1]], ext: ext,
      // the inner rim against the cascade under it (the edge vertex's height minus the cascade's), over the edge vertices
      rim: { n: abs.length, meanAbs: abs.length ? r1(abs.reduce(function (s, v) { return s + v; }, 0) / abs.length) : 0, maxAbs: abs.length ? r1(Math.max.apply(null, abs)) : 0 } };
  }
  // The outland's ground (29.11 after 1.43, the user: the relief one smeared colour) - what the game itself colours it
  // from (docs/KNOWLEDGE.md §20): a cascade's tile map outland/tile_<k>.png, 16-bit grey, a texel = tile A in bits 8-11,
  // tile B in bits 12-15 (22.12: 4 bits, not 3 - thirteen maps have 9 to 15 tiles, before drawn with a wrong one), A's
  // weight in bits 0-7 (126..255: A dominant), read as wA = lo / 255 (the scale INFERRED from boundary profiles, not read);
  // the tiles outland/tiles/<i>.dds (space.bin's table, map_raw.outland_tiles). 22.12: the tile map kept as it is (at most
  // FAR_TEX a side, row 0 north, as the height map) with each tile's mean colour (display values over its 64 px level) and
  // the tiles' own patterns; the page blends the pair's means into the ground's picture and lays the pattern over it close by
  // (far-relief.js) -> { w, h, tiles: Uint16Array, box (the cascade's), palette, source, size }, null without the files
  var FAR_TEX = 1024, FAR_TILES = 16;
  MB.FAR_TEX = FAR_TEX;
  // the tiles -> { mean: [display rgb or null] x 16, lin: [linear rgb or null] x 16, levels: [{w, h, dxt5}] a layer a tile
  // (as the rock shader's), size, n }
  function tilePalette(raw) {
    var out = { mean: [], lin: [], levels: [], size: 0, n: 0 }, src = [];
    for (var i = 0; i < FAR_TILES; i++) {
      var n = 'outland/tiles/' + i + '.dds'; out.mean.push(null); out.lin.push(null); src.push(null);
      if (!raw.has(n)) continue;
      var u = u8of(raw.get(n)), Ls = ddsLevels(u), L = Ls.filter(function (l) { return Math.max(l.w, l.h) <= 64; })[0] || Ls[Ls.length - 1], img = decodeColour(u, L), s = [0, 0, 0], t = [0, 0, 0], c = img.rgba.length / 4;
      for (var o = 0; o < c * 4; o++) { if ((o & 3) === 3) continue; s[o & 3] += img.rgba[o]; t[o & 3] += Math.pow(img.rgba[o] / 255, 2.2); }
      out.mean[i] = s.map(function (v) { return v / c; }); out.lin[i] = t.map(function (v) { return Math.round(v / c * 1e4) / 1e4; });
      if (Ls[0].four === 'DXT5' && Ls[0].w === Ls[0].h) { src[i] = { u: u, L: Ls }; out.size = Math.max(out.size, Ls[0].w); out.n = i + 1; }
    }
    // the patterns: only tiles of the one size, down to the smallest level all of them have
    src = src.slice(0, out.n).map(function (x) { return x && x.L[0].w === out.size ? x : null; });
    var deep = Math.min.apply(null, src.filter(Boolean).map(function (x) { return x.L.length; }));
    for (var l = 0; out.n && l < deep; l++) {
      var bytes = 0, w = 0; src.forEach(function (x) { if (x) { bytes = x.L[l].bw * x.L[l].bh * 16; w = x.L[l].w; } });
      var b = new Uint8Array(bytes * out.n);
      src.forEach(function (x, i) { if (x) b.set(x.u.subarray(x.L[l].off, x.L[l].off + bytes), i * bytes); });
      out.levels.push({ w: w, h: w, dxt5: b });
    }
    src.forEach(function (x, i) { if (!x) out.lin[i] = null; });   // no pattern: the plain picture there
    return out;
  }
  MB.tilePalette = tilePalette;
  async function tileMap(raw, k, pal) {
    var man = raw.manifest, e = (man && man.files || []).filter(function (x) { return x.name === 'outland/tile_' + k + '.png'; })[0];
    if (!e || !raw.has(e.name) || !e.box || e.box.length !== 6) return null;
    var have = pal.mean.filter(Boolean); if (!have.length) return null;
    // a tile the bundle lacks takes the others' mean
    var avg = [0, 1, 2].map(function (ch) { return have.reduce(function (a, p) { return a + p[ch]; }, 0) / have.length; });
    var png = u8of(raw.get(e.name)); once('png', e.name);
    if (png[24] !== 16 || png[25] !== 0 || png[28] !== 0) return null;   // 16-bit grey, not interlaced
    var I = pngIdat(png, 0), W = I.w, H = I.h, px = unfilter(await MB.inflate(I.z), W, H, 2, new Uint8Array(W * H * 2));
    var f = Math.max(1, Math.ceil(Math.max(W, H) / FAR_TEX)), RW = Math.floor(W / f), RH = Math.floor(H / f), tiles = new Uint16Array(RW * RH);
    for (var j = 0; j < RH; j++) for (var i = 0; i < RW; i++) { var o = (j * f * W + i * f) * 2; tiles[j * RW + i] = px[o] << 8 | px[o + 1]; }
    return { w: RW, h: RH, tiles: tiles, box: e.box.slice(), palette: pal.mean.map(function (p) { return (p || avg).map(Math.round); }), source: e.path, size: [W, H] };
  }
  MB.tileMap = tileMap;
  async function farOf(raw, box, terrain, glob) {
    var F0 = await heightField(raw, 'outland/height_0.png'); if (!F0) return null;
    var cb = F0.box, k;
    if (!(box[0] > cb[0] && box[1] > cb[2] && box[2] < cb[3] && box[3] < cb[5])) return null;
    var th = u16of(terrain.heights), tnx = terrain.nx, tnz = terrain.nz;
    function mapMinRect(xa, xb, za, zb) {   // the map's lowest height over [xa, xb] x [za, zb] (its grid)
      var i0 = Math.max(0, Math.floor((xa - terrain.x0) / terrain.cell)), i1 = Math.min(tnx - 1, Math.ceil((xb - terrain.x0) / terrain.cell));
      var j0 = Math.max(0, Math.floor((za - terrain.z0) / terrain.cell)), j1 = Math.min(tnz - 1, Math.ceil((zb - terrain.z0) / terrain.cell)), m = 65535;
      for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++) { var v = th[jj * tnx + ii]; if (v < m) m = v; }
      return terrain.hmin + m / 100;
    }
    // the map's ground colour near the rim: the smallest kept level of the global colour map (rows south first), decoded once
    var GL = glob.bc1[glob.bc1.length - 1], gpx = glob.px * glob.w / GL.w, gpz = (glob.pz || glob.px) * glob.h / GL.h, gimg = decodeColour(u8of(GL.bc1), { bw: GL.w >> 2, bh: GL.h >> 2, bs: 8, off: 0 });
    function groundColour(x, z, r) {
      var i0 = Math.max(0, Math.floor((x - r - glob.x0) / gpx)), i1 = Math.min(GL.w - 1, Math.floor((x + r - glob.x0) / gpx));
      var j0 = Math.max(0, Math.floor((z - r - glob.z0) / gpz)), j1 = Math.min(GL.h - 1, Math.floor((z + r - glob.z0) / gpz)), s = [0, 0, 0], n = 0;
      for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++) {
        var o = (jj * gimg.W + ii) * 4, R = gimg.rgba[o], Gc = gimg.rgba[o + 1], B = gimg.rgba[o + 2];
        if (R + Gc + B === 0) continue;   // a block outside the global map (left zero)
        s[0] += R; s[1] += Gc; s[2] += B; n++;
      }
      return n ? [s[0] / n, s[1] / n, s[2] / n] : null;
    }
    var cr = FAR.colourR;
    function rimColour(x, z) {   // global_am's mean round the nearest rim point (colourR inside the box)
      var gx = Math.max(box[0], Math.min(box[2], x)), gz = Math.max(box[1], Math.min(box[3], z));
      return groundColour(Math.max(box[0] + cr, Math.min(box[2] - cr, gx)), Math.max(box[1] + cr, Math.min(box[3] - cr, gz)), cr);
    }
    var r0 = ringOf(F0, { box: box, low: mapMinRect }, FAR), n = r0.verts, P = r0.pos, rimSum = [0, 0, 0], rimN = 0;
    for (k = 0; k < n; k++) if (Math.abs(r0.dist[k]) <= 1e-6) { var rc = rimColour(P[k * 3], P[k * 3 + 2]); if (rc) { rimSum[0] += rc[0]; rimSum[1] += rc[1]; rimSum[2] += rc[2]; rimN++; } }
    var mean = rimN ? rimSum.map(function (v) { return v / rimN; }) : null;
    if (!mean) return null;   // no ground colour on the rim: nothing to colour the relief with
    // a ring's display bytes: the nearest rim point's colour blending into the rim's mean by the distance from the map's box
    function colours(r) {
      var c = new Uint8Array(r.verts * 3), Q = r.pos;
      for (var q = 0; q < r.verts; q++) {
        var x = Q[q * 3], z = Q[q * 3 + 2], d = Math.max(0, box[0] - x, x - box[2], box[1] - z, z - box[3]), w = 1 - smooth(0, FAR.colourBlend, d);
        var c3 = (w > 0 && rimColour(x, z)) || mean;
        for (var ch = 0; ch < 3; ch++) c[q * 3 + ch] = Math.round(mean[ch] + (c3[ch] - mean[ch]) * w);
      }
      return c;
    }
    var far = { nrm: F0.normals(FAR_TEX), tile: F0.tile, pos: P, col: colours(r0), idx: r0.idx, verts: n, tris: r0.tris, grid: r0.grid, hole: r0.hole, ext: r0.ext,
      cascade: cb.slice(), box: box.slice(), source: F0.path, size: F0.size,
      colour: 'plain: the map\'s ground near the rim (global_am), rim mean ' + mean.map(Math.round).join(' '), rim: r0.rim, ring: null, tex: null, tiles: null };
    // 29.11 after 1.43: the game's own ground where the bundle has it (tileMap; the vertex colours stay the fallback a
    // mesh without it draws)
    var pal = tilePalette(raw);
    far.tex = await tileMap(raw, 0, pal);
    if (far.tex) {
      far.colour = 'the outland\'s tile maps (' + far.tex.w + 'x' + far.tex.h + ', tiles ' + pal.mean.filter(Boolean).length + ')';
      if (pal.levels.length) far.tiles = { size: pal.size, n: pal.n, lin: pal.lin, levels: pal.levels };
    }
    // cascade 1 round cascade 0 (its hole under cascade 0's box), when the map has it and it holds cascade 0's box
    var F1 = await heightField(raw, 'outland/height_1.png'), c1 = F1 && F1.box;
    if (F1 && c1[0] < cb[0] && c1[2] < cb[2] && c1[3] > cb[3] && c1[5] > cb[5]) {
      var r1 = ringOf(F1, { box: [cb[0], cb[2], cb[3], cb[5]], low: F0.low,
        edge: function (xa, xb, za, zb) { return F0.mean((xa + xb) / 2, (za + zb) / 2, (xb - xa) / 2, (zb - za) / 2); } }, FAR1);
      far.ring = { pos: r1.pos, col: colours(r1), idx: r1.idx, verts: r1.verts, tris: r1.tris, grid: r1.grid, hole: r1.hole, ext: r1.ext,
        cascade: c1.slice(), box: [cb[0], cb[2], cb[3], cb[5]], source: F1.path, size: F1.size, rim: r1.rim, tex: await tileMap(raw, 1, pal), nrm: F1.normals(FAR_TEX / 2), tile: F1.tile };
    }
    return far;
  }
  MB.farOf = farOf;
  // ---- the relief under a map's own mountains (22.12.2026, mapbuild9.js "the backdrop"). The mountains do not close the
  // ring round the map: valleys and gaps lie between them (on Lakeville 78 % of the +-16 km has the relief alone), and the
  // game sinks their feet below the outland's ground, so the relief stays, whole, as what lies between and buries the feet.
  // Only where the game's own ground (the cascade) lies under a mountain and our coarser triangles come through it are they
  // taken down: each corner under the mountain by what its triangles need to lie UNDER_GAP m below it; a corner in
  // the open, on the map's edge or on a ring's edge stays. -> { far: {pos}, ring: {pos}, cells: [through before, after], tops }
  // tops: the highest point of the mountains and the relief a TOPS_CELL m square, over all of them (far-relief.js clearance)
  var TOPS_CELL = 200;
  function topsOf(worlds) {
    var e = [Infinity, Infinity, -Infinity, -Infinity], C = TOPS_CELL;
    worlds.forEach(function (w) { for (var v = 0; v < w[0].length; v += 3) { var x = w[0][v], z = w[0][v + 2]; if (x < e[0]) e[0] = x; if (z < e[1]) e[1] = z; if (x > e[2]) e[2] = x; if (z > e[3]) e[3] = z; } });
    var g = { x0: e[0], z0: e[1], c: C, nx: Math.floor((e[2] - e[0]) / C) + 1, nz: Math.floor((e[3] - e[1]) / C) + 1 }, top = g.top = new Float32Array(g.nx * g.nz).fill(-Infinity);
    worlds.forEach(function (w) {
      var p = w[0], I = w[1];
      for (var q = 0; q < I.length; q += 3) {
        var a = I[q] * 3, b = I[q + 1] * 3, d = I[q + 2] * 3, y = Math.max(p[a + 1], p[b + 1], p[d + 1]);
        var i1 = Math.floor((Math.max(p[a], p[b], p[d]) - e[0]) / C), j1 = Math.floor((Math.max(p[a + 2], p[b + 2], p[d + 2]) - e[1]) / C);
        for (var j = Math.floor((Math.min(p[a + 2], p[b + 2], p[d + 2]) - e[1]) / C); j <= j1; j++) for (var i = Math.floor((Math.min(p[a], p[b], p[d]) - e[0]) / C); i <= i1; i++) if (y > top[j * g.nx + i]) top[j * g.nx + i] = y;
      }
    });
    return g;
  }
  var UNDER = [{ cell: 10, gap: 2 }, { cell: 80, gap: 10 }];
  // the highest point of triangles over a grid's cell centres: g { x0, z0, c, nx, nz }, each(cell, height, weights)
  function overCells(g, p, a, b, d, each) {
    var ax = p[a], az = p[a + 2], bx = p[b] - ax, bz = p[b + 2] - az, cx = p[d] - ax, cz = p[d + 2] - az, D = bx * cz - cx * bz; if (!D) return;
    var i0 = Math.max(0, Math.ceil((Math.min(ax, p[b], p[d]) - g.x0) / g.c - 0.5)), i1 = Math.min(g.nx - 1, Math.floor((Math.max(ax, p[b], p[d]) - g.x0) / g.c - 0.5));
    var j0 = Math.max(0, Math.ceil((Math.min(az, p[b + 2], p[d + 2]) - g.z0) / g.c - 0.5)), j1 = Math.min(g.nz - 1, Math.floor((Math.max(az, p[b + 2], p[d + 2]) - g.z0) / g.c - 0.5));
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var X = g.x0 + (i + 0.5) * g.c - ax, Z = g.z0 + (j + 0.5) * g.c - az, s = (X * cz - cx * Z) / D, t = (bx * Z - X * bz) / D;
      if (s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6) each(j * g.nx + i, p[a + 1] * (1 - s - t) + p[b + 1] * s + p[d + 1] * t, [1 - s - t, s, t]);
    }
  }
  function placed(rec, k) {   // a visual record's vertices at its placement k (game axes)
    var m = rec.m.subarray(k * 12, k * 12 + 12), out = new Float32Array(rec.nv * 3), n = rec.pmin, r = rec.prange;
    for (var v = 0; v < rec.nv * 3; v += 3) {
      var x = n[0] + rec.p[v] / 65535 * r[0], y = n[1] + rec.p[v + 1] / 65535 * r[1], z = n[2] + rec.p[v + 2] / 65535 * r[2];
      for (var c = 0; c < 3; c++) out[v + c] = x * m[c] + y * m[3 + c] + z * m[6 + c] + m[9 + c];
    }
    return out;
  }
  MB.placedVertices = placed;   // mapbuild9.js cutRec
  async function reliefUnder(raw, far, recs) {
    var out = { cells: [] }, worlds = [], grounds = [];
    recs.forEach(function (rec) { for (var k = 0; k < rec.n; k++) worlds.push([placed(rec, k), rec.i]); });
    for (var c = 0; c < 2; c++) {
      var R = c ? far.ring : far, F = R && await heightField(raw, 'outland/height_' + c + '.png'); if (!F) continue;
      var e = R.ext, g = { x0: e[0], z0: e[2], c: UNDER[c].cell }, gap = UNDER[c].gap;
      g.nx = Math.ceil((e[3] - e[0]) / g.c); g.nz = Math.ceil((e[5] - e[2]) / g.c);
      var top = new Float32Array(g.nx * g.nz).fill(-Infinity), pos = R.pos.slice(), I = R.idx, n = R.verts, b = R.box, v, t;
      worlds.forEach(function (w) { for (var q = 0; q < w[1].length; q += 3) overCells(g, w[0], w[1][q] * 3, w[1][q + 1] * 3, w[1][q + 2] * 3, function (at, y) { if (y > top[at]) top[at] = y; }); });
      var own = new Float32Array(top.length).fill(NaN);   // the cascade's own height, read once a cell
      var ground = function (at) { if (own[at] !== own[at]) own[at] = F.mean(g.x0 + (at % g.nx + 0.5) * g.c, g.z0 + (Math.floor(at / g.nx) + 0.5) * g.c, 0, 0); return own[at]; };
      var under = function (at) { return top[at] > -Infinity && ground(at) < top[at]; };
      var free = new Uint8Array(n), need = new Float32Array(n);
      for (v = 0; v < n; v++) {
        var x = pos[v * 3], z = pos[v * 3 + 2], i = Math.min(g.nx - 1, Math.floor((x - g.x0) / g.c)), j = Math.min(g.nz - 1, Math.floor((z - g.z0) / g.c));
        var inner = x >= b[0] - 1 && x <= b[2] + 1 && z >= b[1] - 1 && z <= b[3] + 1, edge = x < e[0] + 1 || z < e[2] + 1 || x > e[3] - 1 || z > e[5] - 1;
        free[v] = !inner && !edge && under(j * g.nx + i) ? 1 : 0;
      }
      var through = function (each) {   // the cells where the relief comes through a mountain that the cascade lies under
        var k = 0;
        for (t = 0; t < I.length; t += 3) overCells(g, pos, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, function (at, y, w) {
          var over = y - top[at] + (each ? gap : 0); if (over > 0 && under(at)) { k++; if (each) each(t, over, w); }
        });
        return k;
      };
      var before = through();
      through(function (t, over, w) {
        var s = 0; for (var q = 0; q < 3; q++) if (free[I[t + q]]) s += w[q];
        if (s < UNDER_HOLD) return;
        for (q = 0; q < 3; q++) if (free[I[t + q]]) need[I[t + q]] = Math.max(need[I[t + q]], over / s);
      });
      for (v = 0; v < n; v++) pos[v * 3 + 1] -= need[v];
      if (!c) out.over = { g: g, top: top };   // for what grows there (mapbuild9.js farFlora), not stored
      out[c ? 'ring' : 'far'] = { pos: pos }; grounds.push([pos, I]); out.cells.push([before, through()]);
    }
    out.tops = topsOf(worlds.concat(grounds));
    return out;
  }
  var UNDER_HOLD = 0.5;   // a point of a triangle is taken down by corners that hold at least this share of it
  var GAMEPLAY_BIT = { ctf: 0, domination: 1, comp7: 2, assault2: 6, maps_training: 16 };
  function visibilityBit(raw, gameplay) {  // build.visibility_bit
    if (raw.has('space.settings')) {
      var root = MB.packedXml(raw.get('space.settings'), 'space.settings'), ts = root.findall('spaceVisibilityFlags/type');
      for (var i = 0; i < ts.length; i++) if ((ts[i].findtext('tag') || '').trim() === gameplay) return { bit: parseInt(ts[i].findtext('bitIndex'), 10), source: 'space.settings spaceVisibilityFlags' };
    }
    if (gameplay in GAMEPLAY_BIT) return { bit: GAMEPLAY_BIT[gameplay], source: 'default: the Prokhorovka table (this space has no table)' };
    throw new Error('gameplay ' + gameplay + ': no visibility bit known');
  }
  // 19.11: the base / control point circles of the gameplay (build.wtcp_circles): the space's WTCP section, one 124-byte
  // record per point - translation f32 at 48/52/56, radius f32 at 64 (m), team u32 at 68 (0 = a neutral control point),
  // base number u32 at 72, visibility mask u32 at the record's end (bit = gameplay); no section or no record -> []
  function circles(raw, bit) {
    if (!raw.has('space.bin/WTCP')) return [];
    var s = raw.get('space.bin/WTCP'); once('space.bin section', 'WTCP');
    if (s.length < 8) return [];
    var dv = new DataView(s.buffer, s.byteOffset, s.byteLength), size = dv.getUint32(0, true), count = dv.getUint32(4, true), out = [];
    var r3 = function (v) { return Math.round(v * 1000) / 1000; };
    for (var i = 0; i < count; i++) {
      var p = 8 + i * size;
      if (!((dv.getUint32(p + size - 4, true) >>> bit) & 1)) continue;
      out.push({ team: dv.getUint32(p + 68, true), num: dv.getUint32(p + 72, true), x: r3(dv.getFloat32(p + 48, true)),
        y: r3(dv.getFloat32(p + 52, true)), z: r3(dv.getFloat32(p + 56, true)), radius: r3(dv.getFloat32(p + 64, true)) });
    }
    return out;
  }
  // round 9: the heights of every arena_defs point of every gameplay, kept in the arena record, so that another
  // gameplay of the arena needs no terrain chunk (round 8 decoded the 196 chunks again only for these)
  function modeHeights(root, T) {
    var out = {}, gts = root.find('gameplayTypes');
    (gts ? gts.kids : []).forEach(function (gt) {
      gt.kids.forEach(function (sec) {
        var pts = sec.tag === 'controlPoint' ? [sec] : (sec.tag === 'teamBasePositions' || sec.tag === 'teamSpawnPoints') ? [].concat.apply([], sec.kids.map(function (t) { return t.kids; })) : [];
        pts.forEach(function (p) { if (p.text == null) return; var a = floats(p.text), h = heightAt(T, a[0], a[1]); out[a[0] + ',' + a[1]] = h != null ? h : 0.0; });
      });
    });
    return out;
  }
  function mode(raw, heights, gameplay, bit, arena, root) {
    var gt = root.find('gameplayTypes/' + gameplay);
    var out = { gameplay: gameplay, bases: [], spawns: [], controlPoint: null, source: {} };
    var xz = function (t) { var a = floats(t); return [a[0], a[1]]; };
    var y = function (x, z) { var h = heights[x + ',' + z]; if (h === undefined) throw new Error('mode height not kept: ' + x + ',' + z); return h; };
    if (gt) {
      var tb = gt.find('teamBasePositions');
      if (tb) {
        tb.kids.forEach(function (team) { team.kids.forEach(function (p) { var q = xz(p.text); out.bases.push({ team: parseInt(team.tag.replace('team', ''), 10), x: q[0], z: q[1], y: y(q[0], q[1]), name: p.tag }); }); });
        out.source.bases = 'arena_defs teamBasePositions';
      }
      var cp = gt.findtext('controlPoint');
      if (cp) { var q = xz(cp); out.controlPoint = { x: q[0], z: q[1], y: y(q[0], q[1]) }; out.source.controlPoint = 'arena_defs controlPoint'; }
      var ts = gt.find('teamSpawnPoints');
      if (ts) {
        ts.kids.forEach(function (team) { team.kids.forEach(function (p) { var q = xz(p.text); out.spawns.push({ team: parseInt(team.tag.replace('team', ''), 10), x: q[0], z: q[1], y: y(q[0], q[1]), kind: 'arena_defs' }); }); });
        out.source.spawns = 'arena_defs teamSpawnPoints';
      }
    }
    var s = raw.get('space.bin/UDOS'), at = -1;
    for (var i = 0; i + 4 <= s.length; i++) if (s[i] === 0x45 && s[i + 1] === 0x4e && s[i + 2] === 0xa1 && s[i + 3] === 0x62) { at = i; break; }
    once('space.bin section', 'UDOS');
    var udos = MB.packedXml(s.subarray(at), 'space.bin/UDOS'), n = 0;
    udos.kids.forEach(function (u) {
      if (u.findtext('type') !== 'SpawnPoint') return;
      var mask = parseInt(u.findtext('visibilityMask') || 0, 10);
      if (!(Math.floor(mask / Math.pow(2, bit)) & 1)) return;
      var t = floats(u.findtext('transform')), props = u.find('properties');
      var team = props && props.findtext('team') ? parseInt(props.findtext('team'), 10) : 0;
      out.spawns.push({ team: team, x: t[9], z: t[11], y: t[10], kind: 'udo', yaw: Math.atan2(t[6], t[8]) }); n++;
    });
    if (n) out.source.spawnPlaces = 'space.bin UDOS SpawnPoint, visibility bit ' + bit;
    out.circles = circles(raw, bit);
    out.source.circles = out.circles.length ? 'space.bin WTCP, visibility bit ' + bit : 'none: the space has no WTCP record for this gameplay (centre flags only)';
    return out;
  }

  // ---------------------------------------------------------------- stage 2: light map (light5c.features + build5c)
  var PX = 0.5;
  var HAND = { relief3: 0.10, relief10: 0.05, relief30: 0.015, plants1: -0.22, plants4: -0.22, objects1: -0.25, objects4: -0.25 };
  var BAKED = ['relief3', 'relief10', 'relief30', 'plants1', 'plants4', 'objects1', 'objects4'];
  function lightGrid(box) {
    var W = rhe((box[2] - box[0]) / PX), H = rhe((box[3] - box[1]) / PX), xs = new Float64Array(W), zs = new Float64Array(H), i;
    for (i = 0; i < W; i++) xs[i] = box[0] + (i + 0.5) * PX;
    for (i = 0; i < H; i++) zs[i] = box[1] + (i + 0.5) * PX;
    return { W: W, H: H, xs: xs, zs: zs, x0: box[0], z0: box[1] };
  }
  MB.reliefOf = function (T, box) { return relief(T, lightGrid(box), {}); };   // tests/test_ground.cjs
  // the relief part of logL (float32 as numpy sums float32 terms): w3 * r3 + w10 * r10 + w30 * r30, r = h - blur(h)
  function relief(T, LG, times) {
    var t = now(), HT = mosaic(T, T.n), h = sample(HT, HT.x0, HT.z0, HT.px, LG.xs, LG.zs), N = LG.W * LG.H, sum = new Float32Array(N), tmp = new Float32Array(N);
    times.heightSamples = now() - t; t = now();
    [[3, 'relief3'], [10, 'relief10'], [30, 'relief30']].forEach(function (r, ri) {
      var b = blur(h, LG.W, LG.H, r[0] / PX, tmp), w = f(HAND[r[1]]);  // numpy: a Python float times a float32 array is float32
      for (var k = 0; k < N; k++) { var term = f(h[k] - b[k]), wt = f(w * term); sum[k] = ri === 0 ? f(0 + wt) : f(sum[k] + wt); }
    });
    times.reliefBlurs = now() - t;
    return sum;
  }
  var RECT = ['bld', 'fence', 'gaf', 'rw', 'board', 'bench', 'wall', 'shed', 'house', 'barn', 'table', 'toilet', 'truck', 'machine', 'carriage', 'telega'];
  var SKIP = ['dec_', 'railwaysection', 'sleepers', 'passage', 'pole', 'washingline'];
  // light5c.masks: plant crowns as discs, object boxes as rectangles / ellipses, coverage 0..1 on the 0.5 m grid
  function masks(P, LG) {
    var W = LG.W, H = LG.H, x0 = LG.x0, z0 = LG.z0, plants = new Float32Array(W * H), objs = new Float32Array(W * H), used = 0;
    var kinds = P.kinds;
    P.groups.forEach(function (g) {
      var crown = kinds[g.kind], a = f32of(g.m), n = a.length / 12, rk = Math.max(0.4, crown * 0.85);
      for (var q = 0; q < n; q++) {
        var o = q * 12, sc = f(Math.sqrt(f(f(f(a[o] * a[o]) + f(a[o + 1] * a[o + 1])) + f(a[o + 2] * a[o + 2])))), rr = rk * sc, x = a[o + 9], z = a[o + 11];
        var i0 = Math.trunc((x - rr - x0) / PX), i1 = Math.trunc((x + rr - x0) / PX) + 1, j0 = Math.trunc((z - rr - z0) / PX), j1 = Math.trunc((z + rr - z0) / PX) + 1;
        i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(W, i1); j1 = Math.min(H, j1);
        if (i0 >= i1 || j0 >= j1) continue;
        for (var j = j0; j < j1; j++) {
          var Z = z0 + (j + 0.5) * PX, dz = (Z - z) * (Z - z);
          for (var i = i0; i < i1; i++) {
            var X = x0 + (i + 0.5) * PX, d2 = (X - x) * (X - x) + dz, v = Math.min(Math.max((rr - Math.sqrt(d2)) / PX + 0.5, 0), 1), k = j * W + i;
            if (v > plants[k]) plants[k] = v;
          }
        }
      }
    });
    (P.visual || []).forEach(function (rec) {
      var nm = rec.name.toLowerCase();
      if (SKIP.some(function (s) { return nm.indexOf(s) >= 0; }) || rec.prange[1] < 0.6) return;
      var rect = RECT.some(function (s) { return nm.indexOf(s) >= 0; });
      var lo = rec.pmin, hi = [lo[0] + rec.prange[0], lo[1] + rec.prange[1], lo[2] + rec.prange[2]], a = f32of(rec.m), n = a.length / 12;
      var c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], hx = (hi[0] - lo[0]) / 2, hz = (hi[2] - lo[2]) / 2;
      for (var q = 0; q < n; q++) {
        var o = q * 12;
        // ctr = t + c @ R (R rows: the local x, y, z axes in world coordinates)
        var cx = a[o + 9] + (c[0] * a[o] + c[1] * a[o + 3] + c[2] * a[o + 6]), cz = a[o + 11] + (c[0] * a[o + 2] + c[1] * a[o + 5] + c[2] * a[o + 8]);
        var ax0 = a[o], ax1 = a[o + 2], az0 = a[o + 6], az1 = a[o + 8];
        var e0 = Math.abs(ax0) * hx + Math.abs(az0) * hz, e1 = Math.abs(ax1) * hx + Math.abs(az1) * hz;
        var i0 = Math.max(0, Math.trunc((cx - e0 - x0) / PX)), i1 = Math.min(W, Math.trunc((cx + e0 - x0) / PX) + 2);
        var j0 = Math.max(0, Math.trunc((cz - e1 - z0) / PX)), j1 = Math.min(H, Math.trunc((cz + e1 - z0) / PX) + 2);
        if (i0 >= i1 || j0 >= j1) continue;
        var sx = f(Math.sqrt(f(f(ax0 * ax0) + f(ax1 * ax1)))) || 1, sz = f(Math.sqrt(f(f(az0 * az0) + f(az1 * az1)))) || 1, sx2 = f(sx * sx), sz2 = f(sz * sz);
        var mhx = Math.max(hx, 0.05), mhz = Math.max(hz, 0.05), mm = Math.min(hx * sx, hz * sz);
        for (var j = j0; j < j1; j++) {
          var Z = z0 + (j + 0.5) * PX - cz;
          for (var i = i0; i < i1; i++) {
            var X = x0 + (i + 0.5) * PX - cx, u = (X * ax0 + Z * ax1) / sx2, v = (X * az0 + Z * az1) / sz2, cov;
            if (rect) cov = Math.min(Math.max((hx - Math.abs(u)) * sx / PX + 0.5, 0), 1) * Math.min(Math.max((hz - Math.abs(v)) * sz / PX + 0.5, 0), 1);
            else { var qq = Math.sqrt((u / mhx) * (u / mhx) + (v / mhz) * (v / mhz)); cov = Math.min(Math.max((1 - qq) * mm / PX + 0.5, 0), 1); }
            var k = j * W + i; if (cov > objs[k]) objs[k] = cov;
          }
        }
        used++;
      }
    });
    return { plants: plants, objs: objs, used: used };
  }
  MB.masks = masks;
  // light5c.build5c: logL = sum of the weighted terms (float32), minus its median, exp, value = light / 2 in 8 bits
  function combine(reliefSum, M, LG, times, keepLogL) {
    var t = now(), N = LG.W * LG.H, logL = reliefSum.slice(), tmp = new Float32Array(N);
    [['plants', M.plants], ['objects', M.objs]].forEach(function (m) {
      [[1, m[0] + '1'], [4, m[0] + '4']].forEach(function (r) {
        var b = blur(m[1], LG.W, LG.H, r[0] / PX, tmp), w = f(HAND[r[1]]);
        for (var k = 0; k < N; k++) logL[k] = f(logL[k] + f(w * b[k]));
      });
    });
    times.maskBlurs = now() - t; t = now();
    var keep = keepLogL ? logL.slice() : null;
    var qz = quantise(logL);
    times.combine = now() - t;
    return { r8: qz.r8, median: qz.median, logL: keep };
  }
  function quantise(logL) {
    var N = logL.length, med = median32(logL), r8 = new Uint8Array(N);
    for (var k = 0; k < N; k++) { var light = f(Math.exp(f(logL[k] - med))), v = rhe(f(f(light / 2) * 255)); r8[k] = v < 0 ? 0 : v > 255 ? 255 : v; }
    return { r8: r8, median: med };
  }
  MB.quantise = quantise;

  // ---------------------------------------------------------------- the build
  // opts: { gameplay, minimapFit: bool, cache: {get(key), put(key, value)} (per-resource products),
  //         have: {arena: record|null, relief: Float32Array|null, fit: cells|null}, keepLogL,
  //         maxTexture: the renderer's gl MAX_TEXTURE_SIZE (23.11; 4096 when absent) - the objects' atlas fits it,
  //         extent: 'chunks' (29.11, BACKLOG 148: terrain, objects and plants to the chunks' end; keys MB.keys(.., extent)),
  //         more(paths) -> Promise<manifest> (21.12, BACKLOG 225): the resources held back or copied in part that the build
  //         needs after all, whole; the objects are then gone through again over the products made so far }
  // all the triangles a map draws with its surroundings (what grows far out is held to a share of them)
  function trianglesOf(A, M) {
    var sum = function (recs) { return (recs || []).reduce(function (s, r) { return s + r.nt * r.n; }, 0); }, kinds = M.trees.kinds;
    // the ground: about 0.3 of its lattice's 2 triangles a square is drawn (far-relief.js groundIndex merges the flat places)
    return (A.terrain.nx - 1) * (A.terrain.nz - 1) * 0.6 + sum(M.visual) + sum(M.backdrop && M.backdrop.visual) + A.far.tris + (A.far.ring ? A.far.ring.tris : 0) +
      M.trees.groups.reduce(function (s, g) { return s + g.n * kinds[g.kind].tris; }, 0);
  }
  var MORE_MOST = 8;   // times: past them the build fails as without `more` (the page takes the whole set)
  // Round 9: the objects, plants and lookup are built here too (mapbuild9.js); the light map's footprints and the
  // minimap white balance read their placements from them.
  MB.build = async function (raw, opts) {
    var man = raw.manifest, arena = man.arena, times = {}, t0 = now(), t;
    var have = opts.have || {};
    var out = { arena: have.arena || null, relief: null, fit: null, map: null, times: times };
    t = now();
    var sec = raw.get('space.bin/BWT2'), bb = bwt2(sec), box = extentBox(raw, bb, opts.extent);   // 29.11: opts.extent 'chunks' (BACKLOG 148)
    var A = out.arena, G = null, T = null, root = MB.packedXml(raw.get('arena_defs.xml'), 'arena_defs.xml');
    if (!A || !have.relief) { T = await terrainChunks(raw); times.terrainDecode = now() - t; }   // a second gameplay needs no chunk
    if (!A) {
      t = now(); var terrain = buildTerrain(T, box); times.terrainGrid = now() - t;
      t = now(); G = globalMap(raw, man, chunkExtent(T), box, arena); times.globalMap = now() - t;
      t = now();
      A = out.arena = { arena: arena, arenaBox: bb, box: box, terrain: terrain, glob: G.glob, water: water(raw, box), sun: sun(raw), fog: fogOf(raw), modeHeights: modeHeights(root, T), version: MB.VERSION,
        extent: opts.extent === 'chunks' ? 'chunks' : 'border', sky: skyOf(raw) };
      times.waterSun = now() - t;
      t = now(); A.far = await farOf(raw, box, terrain, G.glob); times.far = now() - t;   // 29.11 (BACKLOG 148): the far relief
    }
    var LG = lightGrid(box), reliefSum = have.relief;
    if (!reliefSum) { reliefSum = out.relief = relief(T, LG, times); }
    t = now();
    var vb = visibilityBit(raw, opts.gameplay), md = mode(raw, A.modeHeights, opts.gameplay, vb.bit, arena, root);
    times.mode = now() - t;
    var fc = A.far && (A.far.ring || A.far).cascade, reach = fc ? [fc[0], fc[2], fc[3], fc[5]] : null;   // 22.12: the end of the far relief
    for (var O = null, asked = 0; !O; asked++) {
      try { O = MB.buildObjects(raw, opts, box, bb, vb.bit, times, A.terrain, reach); } catch (e) {
        if (!e.heldMissing || !opts.more || asked >= MORE_MOST) throw e;
        var lack = MB.lacking(raw, opts.cache, e.heldMissing);
        try { raw.extend(await opts.more(lack), lack); } catch (x) { throw e; }
      }
    }
    var PL = O.placements;
    var mapRec = { arena: arena, gameplay: opts.gameplay, visibilityBit: vb.bit, visibilityBitSource: vb.source, mode: md, version: MB.VERSION,
      objects: O.objects, visual: O.visual, atlas: O.atlas, visualStats: O.visualStats, trees: O.trees, lookup: O.lookup };
    var RU = null;
    if (O.backdrop && A.far) {   // 22.12: the map's own mountains and far forest, the relief under them
      t = now(); RU = await reliefUnder(raw, A.far, O.backdrop.visual.filter(function (r) { return r.cards == null; }));
      mapRec.backdrop = Object.assign(O.backdrop, { far: RU.far || null, ring: RU.ring || null, tops: RU.tops });
      mapRec.visualStats['relief cells through the mountains (before, after), per ring'] = RU.cells; times.reliefUnder = now() - t;
    }
    if (A.far) {   // 22.12: the forest and houses the game grows on the relief
      t = now(); mapRec.farFlora = MB.farFlora(raw, A, RU, trianglesOf(A, mapRec)); times.farFlora = now() - t;
    }
    t = now();   // 22.12: with the surroundings on the backdrop stands in for the models `near` (playback.js)
    var back = opts.extent === 'chunks' && mapRec.backdrop, HO = MB.openHoles(A.terrain, back ? mapRec.visual.filter(function (r) { return !r.near; }).concat(back.visual) : mapRec.visual);
    mapRec.holes = HO.holes; mapRec.visualStats['terrain holes (the game\'s, left out)'] = [HO.cells, HO.open]; times.holes = now() - t;
    t = now(); mapRec.decals = MB.groundDecals(raw, A.terrain, vb.bit); times.decals = now() - t;
    t = now(); var M = masks(PL, LG); times.masks = now() - t;
    var cb = combine(reliefSum, M, LG, times, opts.keepLogL);
    mapRec.light = { x0: LG.x0, z0: LG.z0, px: PX, w: LG.W, h: LG.H, r8: cb.r8, encoding: 'value / 255 * 2 = light (1 = flat open ground)', terms: BAKED, weights: HAND,
      median: cb.median, objectsUsed: M.used, source: 'terrain2/heights (1.5625 m), plant and object placements, all built from the raw set', blur: '3 box passes per axis (light5c: FFT Gaussian)' };
    if (opts.keepLogL) out.debug = { logL: cb.logL, plants: M.plants, objs: M.objs };
    if (opts.minimapFit && raw.has('mmap.dds')) {
      t = now();
      var MC = have.fit;
      if (!MC) { if (!G) G = globalMap(raw, man, A.glob.extent, box, arena); MC = out.fit = minimapCells(raw, G, bb); }
      var pts = [];
      PL.visual.forEach(function (rec) { var a = rec.m; for (var q = 0; q < a.length; q += 12) pts.push([a[q + 9], a[q + 11], 8.0]); });
      PL.groups.forEach(function (g) { var a = g.m; for (var q = 0; q < a.length; q += 12) pts.push([a[q + 9], a[q + 11], 4.0]); });
      var fit = minimapFit(MC, bb, pts, A.water);
      mapRec.globFit = fit.fit; mapRec.globFitPixels = fit.pixels; times.minimapFit = now() - t;
    }
    out.map = mapRec; out.kindKeys = O.kindKeys;
    times.total = now() - t0;
    return out;
  };
  G.MapBuild = MB;
})(typeof globalThis !== 'undefined' ? globalThis : this);
