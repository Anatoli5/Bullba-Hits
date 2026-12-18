// The game's packages read by the pages (18.12.2026, the user's case): outside the game, in Microsoft Edge, opening a battle
// on 29_el_hallouf took 46.6 s, 41.4 s of it collecting the map's files from the game's packages (4825 member reads, 60 MB)
// - the browser's price per read, the reads awaited one by one - and every worker (the map, each batch of 4 vehicles,
// Hits' builder) read all 134 packages' directories again. web/battle/vehicles.js Packages is now the one reader:
//  - one index a reader (Packages.of), kept a package a record and taken again while the package's size and time are the
//    same: a second page (a new worker) reads no directory, a changed package alone is read again;
//  - the first package in name order wins, the first entry of a package wins, names case-blind, folders left out;
//  - the reads asked in one turn come grouped (a member's local header rides with its data), keep(true) keeps them, so
//    the second walk over the same members reads nothing;
//  - map-raw.js's warm walk (collectObjects) gives the same resources, the same bytes and the same references as the walk
//    alone, in fewer reader calls.
// Synthetic packages; the real map (calls and bytes before and after, the set's digest) is measured by
// tests/parity/map_read.cjs over the game folder, not here.
'use strict';
const assert = require('assert'), zlib = require('zlib');
const V = require('../web/battle/vehicles.js');
const MR = require('../web/playback/map-raw.js');
require('../web/playback/mapbuild.js'); require('../web/playback/mapbuild9.js');
const MB = globalThis.MapBuild;

function crc32(b) { let c = 0xffffffff; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
/* a zip of {name: bytes} (deflated when name in `deflate`; `extraLocal`: a local header extra longer than the central one) */
function zip(files, o) {
  o = o || {};
  const locals = [], central = [];
  let at = 0;
  for (const name of Object.keys(files)) {
    const data = Buffer.from(files[name]), nb = Buffer.from(name, 'utf8'), def = (o.deflate || []).includes(name);
    const body = def ? zlib.deflateRawSync(data) : data, crc = crc32(data), xl = (o.extraLocal || []).includes(name) ? 12 : 0;
    const lh = Buffer.alloc(30 + nb.length + xl);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(def ? 8 : 0, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(xl, 28); nb.copy(lh, 30);
    const ch = Buffer.alloc(46 + nb.length);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(def ? 8 : 0, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(at, 42); nb.copy(ch, 46);
    locals.push(lh, body); central.push(ch); at += lh.length + body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat(locals.concat([cd, end])));
}
/* a game folder's reader over {package name: zip bytes}, counting its calls (the page's reader shape: list, file, read) */
function folder(pkgs) {
  const C = { read: 0, bytes: 0, file: 0, list: 0 };
  return {
    C,
    list: async () => { C.list++; return Object.keys(pkgs); },
    file: async (p) => { C.file++; const n = p.split('/').pop(); return { size: pkgs[n].length, lastModified: (mtimesOf[n] || 1700000000) * 1000 }; },
    size: async (p) => pkgs[p.split('/').pop()].length,
    read: async (p, off, len) => { C.read++; const b = pkgs[p.split('/').pop()].slice(off, off + len); C.bytes += b.length; return b; }
  };
}
let mtimesOf = {};   // a package's modification time (seconds), 1700000000 when not set
function memoryStore() {
  const recs = new Map();
  return { recs, all: async () => Array.from(recs.values()).map((r) => Object.assign({}, r)), write: async (put, drop) => { put.forEach((r) => recs.set(r.name, r)); drop.forEach((n) => recs.delete(n)); } };
}
const bytes = (n, v) => new Uint8Array(n).map((_, i) => (i * 7 + v) & 255);

(async function () {
  // ---- the index: the first package in name order, case-blind, folders left out, the kept names ----
  const A = { 'Content/A.model': bytes(3000, 1), 'content/shared.dds': bytes(5000, 2), 'dir/': new Uint8Array(0),
    'spaces/29_el_hallouf/0000ffffo.cdata_processed': bytes(100, 3), 'scripts/item_defs/vehicles/germany/list.xml': bytes(50, 4),
    'content/deflated.visual_processed': bytes(20000, 5), 'content/long_header.primitives_processed': bytes(4000, 6), 'content/ünï.dds': bytes(10, 7) };
  const B = { 'content/shared.dds': bytes(5000, 9), 'grinch/scripts/item_defs/vehicles/usa/list.xml': bytes(40, 8), 'content/b.havok': bytes(700, 10) };
  const pkgs = { 'b_second.pkg': zip(B), 'a_first.pkg': zip(A, { deflate: ['content/deflated.visual_processed'], extraLocal: ['content/long_header.primitives_processed'] }) };
  const rd = folder(pkgs), store = memoryStore();
  const pk = new V.Packages(rd, null, { store });
  const e = await pk.find('CONTENT/SHARED.DDS');
  assert.strictEqual(e[0], 'a_first.pkg', 'the first package in name order wins');
  assert.strictEqual(await pk.find('dir/'), null, 'a folder is not a member');
  assert.strictEqual(await pk.find('content/nothing'), null);
  assert(await pk.find('content/ÜNÏ.dds'), 'a non-ASCII name is found case-blind');
  assert.deepStrictEqual(await pk.chunks('29_el_hallouf'), ['spaces/29_el_hallouf/0000ffffo.cdata_processed']);
  assert.deepStrictEqual((await pk.keptNames()).filter((n) => n.endsWith('list.xml')).sort(),
    ['grinch/scripts/item_defs/vehicles/usa/list.xml', 'scripts/item_defs/vehicles/germany/list.xml']);
  assert.strictEqual(pk.io.indexParsed, 2); assert.strictEqual(pk.io.indexStored, 2);
  assert.deepStrictEqual((await new V.Game(rd).roots()), ['', 'grinch/'], 'the vehicles\' roots from the kept names');

  // ---- a member's bytes: whole, a range, deflated, a local header longer than the central one ----
  assert.deepStrictEqual(await pk.read(e), A['content/shared.dds']);
  const big = await pk.find('content/a.model');
  assert.deepStrictEqual(await pk.member(big, 100, 50), A['Content/A.model'].slice(100, 150));
  assert.deepStrictEqual(await pk.read(await pk.find('content/deflated.visual_processed')), A['content/deflated.visual_processed']);
  assert.deepStrictEqual(await pk.member(await pk.find('content/deflated.visual_processed'), 5000, 10), A['content/deflated.visual_processed'].slice(5000, 5010));
  assert.deepStrictEqual(await pk.read(await pk.find('content/long_header.primitives_processed')), A['content/long_header.primitives_processed'], 'the local header\'s own length is taken');

  // ---- the reads of one turn grouped; a fresh member's header in the same read as its data ----
  const rd2 = folder(pkgs), pk2 = new V.Packages(rd2, null, { store: null });
  await pk2.index();
  let c0 = rd2.C.read;
  await pk2.read(await pk2.find('content/b.havok'));
  assert.strictEqual(rd2.C.read - c0, 1, 'one call for the header and the data');
  const names = Object.keys(A).filter((n) => !n.endsWith('/'));
  const entries = await Promise.all(names.map((n) => pk2.find(n)));
  c0 = rd2.C.read;
  const got = await Promise.all(entries.map((x) => pk2.read(x)));
  names.forEach((n, i) => assert.deepStrictEqual(got[i], A[n], n));
  assert(rd2.C.read - c0 < names.length, 'members asked together are read in fewer calls: ' + (rd2.C.read - c0) + ' of ' + names.length);
  // without grouping (gap -1, one lane) every request is a call of its own
  const rd3 = folder(pkgs), pk3 = new V.Packages(rd3, null, { store: null, gap: -1, lanes: 1 });
  await pk3.index(); c0 = rd3.C.read;
  await Promise.all((await Promise.all(names.map((n) => pk3.find(n)))).map((x) => pk3.read(x)));
  assert(rd3.C.read - c0 >= names.length, 'ungrouped: a call a member at least');

  // ---- keep(true): a second pass reads nothing ----
  const rd4 = folder(pkgs), pk4 = new V.Packages(rd4, null, { store: null });
  await pk4.index(); pk4.keep(true);
  const es = await Promise.all(names.map((n) => pk4.find(n)));
  await Promise.all(es.map((x) => pk4.read(x)));
  c0 = rd4.C.read;
  for (const x of es) await pk4.read(x);
  assert.strictEqual(rd4.C.read - c0, 0, 'kept: nothing read again');
  pk4.keep(false);
  assert.strictEqual(pk4.cache, null, 'the kept ranges let go');

  // ---- the index kept between pages: no directory read; a changed package alone read again ----
  const rd5 = folder(pkgs), pk5 = new V.Packages(rd5, null, { store });
  await pk5.index();
  assert.strictEqual(pk5.io.dirCalls, 0, 'a new page reads no directory'); assert.strictEqual(pk5.io.indexKept, 2);
  assert.deepStrictEqual(await pk5.read(await pk5.find('content/shared.dds')), A['content/shared.dds']);
  mtimesOf = { 'b_second.pkg': 1800000000 };   // a client update changed one package
  const pk6 = new V.Packages(folder(pkgs), null, { store });
  await pk6.index();
  assert.strictEqual(pk6.io.indexParsed, 1); assert.strictEqual(pk6.io.indexKept, 1);
  assert.strictEqual(store.recs.get('b_second.pkg').mtime, 1800000000, 'the new record kept');
  mtimesOf = {};
  // one Packages a reader: the vehicles' batches and the map share its index
  const rd7 = folder(pkgs);
  assert.strictEqual(V.Packages.of(rd7), V.Packages.of(rd7));
  assert.strictEqual(new MR.Packs(rd7).p, V.Packages.of(rd7), 'map-raw.js reads through the same Packages');

  // ---- map-raw.js: the warm walk gives the same set in fewer calls ----
  const FILES = {
    'content/o/a.havok': bytes(1000, 1), 'content/o/b.havok': bytes(1200, 2),
    'content/t/tree.srt': new Uint8Array(Buffer.from('head\0leaf_AM.dds\0bark_AM.dds\0billboard_AM.dds\0tail', 'latin1')),
    'content/t/tree2.srt': new Uint8Array(Buffer.from('head\0leaf_AM.dds\0twig_AM.dds\0tail', 'latin1')),
    'content/t/leaf_am.dds': bytes(3000, 3), 'content/t/bark_am.dds': bytes(2000, 4), 'content/t/twig_am.dds': bytes(2500, 5),
    'scripts/destructibles.xml': bytes(500, 6), 'vegetation/bushes.xml': bytes(400, 7)
  };
  const mp = { 'm.pkg': zip(FILES) };
  async function walk(warm, o) {
    const r = folder(mp), packs = new MR.Packs(r);
    packs.p.store = null;
    const parts = new MR.Parts();
    if (warm) packs.p.keep(true);
    const w = await MR.collectObjects(packs, parts, [[null, 'content/o/a.havok'], [null, 'content/o/b.havok']], ['content/t/tree.srt', 'content/t/tree2.srt'], o || {}, warm, () => {});
    if (warm) packs.p.keep(false);
    parts.flush();
    const res = Array.from(w.R.entries.keys()).sort().map((k) => w.R.entries.get(k)).filter(Boolean);
    return { res, bytes: parts.bytes, names: parts.names, deps: Object.assign({}, w.warmDeps, w.R.depsNew), calls: r.C.read };
  }
  const plain = await walk(false), warm = await walk(true);
  assert.deepStrictEqual(warm.res, plain.res, 'the same resources, parts and sizes');
  assert.deepStrictEqual(Object.keys(warm.bytes).sort(), Object.keys(plain.bytes).sort());
  Object.keys(plain.bytes).forEach((k) => assert.deepStrictEqual(warm.bytes[k], plain.bytes[k], k));
  assert.deepStrictEqual(warm.names, plain.names);
  assert.deepStrictEqual(warm.deps, plain.deps, 'the same references found');
  assert(warm.calls < plain.calls, 'fewer reader calls: ' + warm.calls + ' < ' + plain.calls);
  // held products: still listed held, nothing of them read
  const keys = MB.productKeys({ res: plain.res }), held = new Set(keys.map((k) => MB.fnv(k)));
  const h1 = await walk(false, { held, resv: MB.RESV, deps: plain.deps }), h2 = await walk(true, { held, resv: MB.RESV, deps: plain.deps });
  assert.deepStrictEqual(h2.res, h1.res); assert(h2.res.every((x) => x.held));
  console.log('package reader: index, grouped reads, kept ranges, kept index and the warm walk - ok (' + plain.calls + ' -> ' + warm.calls + ' calls)');
}()).catch((e) => { console.error(e); process.exit(1); });
