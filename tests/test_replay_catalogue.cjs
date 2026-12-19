// The replay list outside the game is the one catalogue (18.12.2026, BACKLOG 189, outputs/replays-shared-data-brief-
// 2026-12-18.md section 2): web/playback/replay-files.js scan takes the mod's saved catalogue (CFG/replay/files.json) and
// what this browser learnt beyond it (its store) and compares them with ONE listing of the replays folder through
// web/game-folder.js's reader; only added or changed files are read. Counted at the directory handles themselves
// (enumerations, getFile, bytes of replay contents), separately from the reader's own counts by purpose:
//   unchanged   a valid saved catalogue and an unchanged folder: zero replay content reads, every tile as a fresh scan's
//   reopen      two files the catalogue lacks: read once, kept by the browser; a new page with the same store reads none
//   manual      an addition, a replacement under the same name (size, then time only), a removal: only those read
//   star        a rename (the keep star): its entry carried over, nothing read; a duplicate copy listed once
//   write       a file still being written: its partial verdict replaced once it changed; a file that cannot be read
//               now is kept nowhere and read again next time
//   folder      replays/ that cannot be listed: the last catalogue, not an empty list
//   link        a direct link resolves its file from the known files while a new file is still being read
//   game-folder a known file is opened by its listing's handle: no folder probe, no second listing on a failed lookup
//   standalone  Hits' battle builder (web/battle/build-page.js) finds a replay file with no Hits battle and a Hits battle
//               tied by its arena (it gave battleInfo the files' array: both were "not found" before 18.12)
//   crc         a source read once: the next opening finds the stored battle without reading the replay
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const GF = require('../web/game-folder.js');
const RF = require('../web/playback/replay-files.js');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }

// ---- a folder of handles that counts what is done to it ----
const C = { enum: {}, getFile: 0, replayBytes: 0, replayReads: {}, dirProbes: 0 };
function reset() { C.enum = {}; C.getFile = 0; C.replayBytes = 0; C.replayReads = {}; C.dirProbes = 0; }
function fakeFile(name, bytes, mtime, where, gate) {
  const count = (b) => { if (/\.wotreplay$/i.test(name)) { C.replayBytes += b.length; C.replayReads[name] = (C.replayReads[name] || 0) + 1; } return b; };
  const read = async (a, z) => { if (gate) await gate; if (bytes.fail) throw Object.assign(new Error('in use'), { name: 'NotReadableError' }); return count(bytes.slice(a, z)).buffer; };
  return { size: bytes.length, lastModified: mtime * 1000, slice: (a, z) => ({ arrayBuffer: () => read(a, z) }), arrayBuffer: () => read(0, bytes.length) };
}
function dirHandle(name, tree, where) {
  where = where || name;
  const isFile = (v) => v && v.__file;
  return {
    kind: 'directory', name,
    getDirectoryHandle: async (n) => { if (/\.wotreplay$/i.test(n)) C.dirProbes++; if (tree.__fail) throw new Error('denied'); const v = tree[n]; if (!v || isFile(v)) throw Object.assign(new Error('nf'), { name: isFile(v) ? 'TypeMismatchError' : 'NotFoundError' }); return dirHandle(n, v, where + '/' + n); },
    getFileHandle: async (n) => { const v = tree[n]; if (!isFile(v)) throw Object.assign(new Error('nf'), { name: 'NotFoundError' }); return fileHandle(n, v); },
    values: async function* () {
      C.enum[where] = (C.enum[where] || 0) + 1;
      if (tree.__fail) throw new Error('denied');
      for (const k of Object.keys(tree)) if (k !== '__fail') yield isFile(tree[k]) ? fileHandle(k, tree[k]) : dirHandle(k, tree[k], where + '/' + k);
    }
  };
}
function fileHandle(name, v) { return { kind: 'file', name, getFile: async () => { if (/\.wotreplay$/i.test(name)) C.getFile++; return fakeFile(name, v.bytes, v.mtime, null, v.gate); } }; }
const F = (bytes, mtime, extra) => Object.assign({ __file: true, bytes: typeof bytes === 'string' ? new Uint8Array(Buffer.from(bytes)) : bytes, mtime: mtime || 1800000000 }, extra || {});

// ---- replays as the game writes them ----
function replay(when, o) {
  o = o || {};
  const block = { dateTime: when, playerName: o.player || 'Player', playerID: 7, mapName: o.map || '05_prohorovka', mapDisplayName: 'Prokhorovka', gameplayID: 'ctf', battleType: 1,
    clientVersionFromXml: 'World of Tanks v.2.4.2.2 #1020', playerVehicle: 'ussr-R04_T-34', vehicles: { 1: { vehicleType: 'ussr:R04_T-34', team: 1, maxHealth: 900, name: o.player || 'Player' } } };
  const parts = [Buffer.from(JSON.stringify(block))];
  if (o.results !== false) parts.push(Buffer.from('[{"arenaUniqueID": ' + (o.arena || '2307553748021318575') + ', "common": {"winnerTeam": 1, "guiType": 1}, "personal": {"a": {"team": 1, "damageDealt": ' + (o.damage || 1000) + ', "kills": 2}}, "players": {"1": {"team": 1}, "2": {"team": 2}}}, {}]'));
  const head = Buffer.alloc(8); head.writeUInt32LE(0x11343212, 0); head.writeUInt32LE(parts.length, 4);
  return new Uint8Array(Buffer.concat([head].concat(...parts.map((p) => { const s = Buffer.alloc(4); s.writeUInt32LE(p.length, 0); return [s, p]; }), [Buffer.alloc(16 + (o.pad || 0))])));
}
const MODDIR = 'mods/configs/local.armor_inspector';
function memStore() {
  const m = new Map();
  return { m, all: async () => Object.fromEntries(m), get: async (k) => m.get(k), put: async (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); }, del: async (k) => { m.delete(k); } };
}
// the mod's saved catalogue of the folder as it is now (replay_files.Scan's cache: entry with its arena, roster)
async function modCatalogue(game) {
  const rd = GF.reader(dirHandle('g', game)), files = {};
  for (const name of Object.keys(game.replays)) {
    if (!/\.wotreplay$/.test(name) || name === 'temp.wotreplay') continue;
    const v = game.replays[name], got = await RF.entryOf(rd, 'replays/' + name, name, v.bytes.length, v.mtime);
    files[name] = got[0] ? { size: v.bytes.length, mtime: v.mtime, entry: got[0], roster: got[1] } : { size: v.bytes.length, mtime: v.mtime, broken: got[1] };
  }
  return JSON.stringify({ format: 3, files });
}
function folder(n) {
  const replays = {};
  for (let i = 0; i < n; i++) replays['bh_2026120' + i + '_x.wotreplay'] = F(replay('0' + (i + 1) + '.12.2026 22:00:00', { damage: 100 + i, arena: String(1000 + i) }), 1800000000 + i * 600);
  replays['kept.wotreplay'] = F(replay('10.11.2026 20:00:00', { damage: 3000, arena: '2000' }), 1790000000);
  return { 'version.xml': '<version> v.2.4.2.2 #1020 </version>', replays,
    mods: { configs: { 'local.armor_inspector': { replay: {}, battles: { '1000-aaaaaaaaaaaa.jsonl': F('{}\n') }, data: { playback: {} } } } } };
}
const mod = (g) => g.mods.configs['local.armor_inspector'];
const fresh = async (g) => RF.scan(GF.reader(dirHandle('g', g)), { store: null, client: 'c' });   // no catalogue, no store: every file read
const same = (a, b) => JSON.stringify({ f: a.files, b: a.broken, i: a.items }) === JSON.stringify({ f: b.files, b: b.broken, i: b.items });

(async function () {
  // ---- unchanged: the saved catalogue, the folder as it was ----
  let g = folder(6);
  mod(g).replay['files.json'] = F(await modCatalogue(g));
  const reference = await fresh(Object.assign({}, g, { mods: { configs: { 'local.armor_inspector': Object.assign({}, mod(g), { replay: {} }) } } }));
  reset();
  let rd = GF.reader(dirHandle('g', g)), store = memStore();
  let v = await RF.scan(rd, { store, client: 'c' });
  ok(C.replayBytes === 0, 'unchanged folder: zero replay content reads', C.replayReads);
  ok(C.enum['g/replays'] === 1, 'the replays folder listed once', C.enum);
  ok(C.getFile === 7, 'one size-and-time call a replay', C.getFile);
  ok(C.dirProbes === 0, 'no folder probe for a listed file', C.dirProbes);
  ok(same(v, reference), 'the same list, entries, ids and order as a fresh scan', { v: v.files.map((f) => f.file), r: reference.files.map((f) => f.file) });
  ok(v.files.every((f) => f.results && f.results.damageDealt), 'every tile complete (results, damage)');
  ok(v.files.find((f) => f.file === 'bh_20261200_x.wotreplay').battle === '1000-aaaaaaaaaaaa', 'the tie to its Hits battle by the arena');
  ok(v.stats.reused === 7 && v.stats.fresh === 0, 'stats: all kept', v.stats);
  const counts = rd.counts();
  ok(!counts.header && counts.listing.lists === 1 && counts.listing.metas === 7, 'the reader counts by purpose: no header read, one listing, 7 metadata', counts);
  ok([...store.m.keys()].every((k) => !k.startsWith('f:')), 'no file kept by the browser beyond the mod\'s catalogue', [...store.m.keys()]);

  // ---- reopen: two files the mod's catalogue lacks (added with the game closed) ----
  g.replays['manual_a.wotreplay'] = F(replay('12.12.2026 12:00:00', { damage: 555, player: 'Other' }), 1800500000);
  g.replays['manual_b.wotreplay'] = F(replay('13.12.2026 12:00:00', { damage: 666, player: 'Other' }), 1800600000);
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(Object.keys(C.replayReads).sort().join() === 'manual_a.wotreplay,manual_b.wotreplay', 'only the two new files read', C.replayReads);
  ok(v.files.find((f) => f.file === 'manual_a.wotreplay').results.damageDealt === 555, 'the new file\'s result before any choice');
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });   // a new page, the same browser
  ok(C.replayBytes === 0, 'reopened: zero content reads (the browser kept them)', C.replayReads);
  ok(same(v, await fresh(Object.assign({}, g, { mods: { configs: { 'local.armor_inspector': Object.assign({}, mod(g), { replay: {} }) } } }))), 'still a fresh scan\'s list');

  // ---- manual: replaced (size), replaced (time only), removed ----
  g.replays['bh_20261201_x.wotreplay'] = F(replay('02.12.2026 22:00:00', { damage: 77, arena: '1001', pad: 8 }), 1800000600);
  g.replays['bh_20261202_x.wotreplay'] = F(replay('03.12.2026 22:00:00', { damage: 55, arena: '1002' }), 1800009999);
  delete g.replays['bh_20261203_x.wotreplay'];
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(Object.keys(C.replayReads).sort().join() === 'bh_20261201_x.wotreplay,bh_20261202_x.wotreplay', 'only the replaced files read, none for the removed', C.replayReads);
  ok(!v.files.some((f) => f.file === 'bh_20261203_x.wotreplay'), 'the removed file gone');
  ok(v.files.find((f) => f.file === 'bh_20261201_x.wotreplay').results.damageDealt === 77 && v.files.find((f) => f.file === 'bh_20261202_x.wotreplay').results.damageDealt === 55, 'replaced results shown');

  // ---- star: a rename; a duplicate copy ----
  const before = v.files.find((f) => f.file === 'bh_20261204_x.wotreplay');
  g.replays['20261204_x.wotreplay'] = g.replays['bh_20261204_x.wotreplay']; delete g.replays['bh_20261204_x.wotreplay'];
  mod(g).replay['library.json'] = F(JSON.stringify({ battles: { '1004-cccccccccccc': { file: '20261204_x.wotreplay', state: 'kept' } } }));
  g.replays['copy_of_kept.wotreplay'] = F(g.replays['kept.wotreplay'].bytes, 1801000000);
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(Object.keys(C.replayReads).join() === 'copy_of_kept.wotreplay', 'the renamed file not read (the copy is new: read once)', C.replayReads);
  const after = v.files.filter((f) => f.id === before.id);
  ok(after.length === 1 && after[0].file === '20261204_x.wotreplay' && after[0].kept && !after[0].mark, 'the same tile under its new name, kept', after);
  ok(v.files.filter((f) => f.results && f.results.damageDealt === 3000).length === 1, 'a duplicate copy listed once');
  ok(v.stats.renamed === 1, 'stats: one renamed', v.stats);

  // ---- write: an interrupted write; a file that cannot be read now ----
  const whole = replay('14.12.2026 12:00:00', { damage: 999 });
  g.replays['copying.wotreplay'] = F(whole.slice(0, whole.length - 60), 1801100000);
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(!v.files.find((f) => f.file === 'copying.wotreplay').results, 'a partial file: no result invented');
  g.replays['copying.wotreplay'] = F(whole, 1801100050);
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(Object.keys(C.replayReads).join() === 'copying.wotreplay' && v.files.find((f) => f.file === 'copying.wotreplay').results.damageDealt === 999, 'read again once it changed: whole now', C.replayReads);
  const busy = new Uint8Array(replay('15.12.2026 12:00:00')); busy.fail = true;
  g.replays['busy.wotreplay'] = F(busy, 1801200000);
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(!store.m.has('f:busy.wotreplay') && !v.files.some((f) => f.file === 'busy.wotreplay') && v.stats.unreadable === 1, 'unreadable now: not kept, not listed', v.stats);
  busy.fail = false;
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(Object.keys(C.replayReads).join() === 'busy.wotreplay' && v.files.some((f) => f.file === 'busy.wotreplay'), 'read again next time', C.replayReads);

  // ---- folder: replays/ that cannot be listed ----
  const good = v;
  g.replays.__fail = true;
  reset(); v = await RF.scan(GF.reader(dirHandle('g', g)), { store, client: 'c' });
  ok(v.stale && v.files.length === good.files.length && C.replayBytes === 0, 'not listed: the last catalogue, not an empty list', { n: v.files.length, was: good.files.length });
  ok(store.m.has('f:manual_a.wotreplay'), 'the browser\'s store kept as it was');
  delete g.replays.__fail;

  // ---- link: a direct link does not wait for a new file's reading ----
  let release; const gate = new Promise((r) => { release = r; });
  g.replays['slow.wotreplay'] = F(replay('16.12.2026 12:00:00', { damage: 1 }), 1801300000, { gate });
  RF.useStore(store);
  const cat = RF.shared(GF.reader(dirHandle('g', g)), { client: 'c' });
  const known = good.files.find((f) => f.file === 'manual_b.wotreplay').id;
  const named = await Promise.race([RF.naming(cat, known), new Promise((r) => setTimeout(() => r('waited'), 500))]);
  ok(named !== 'waited' && named.items[known] && !named.files.some((f) => f.file === 'slow.wotreplay'), 'the link\'s file found while the new file is still read');
  release();
  const full = await cat.full;
  ok(full.files.some((f) => f.file === 'slow.wotreplay'), 'the menu filled in once read');
  ok(RF.shared(null) === cat, 'one catalogue a page');

  // ---- game-folder: a known file opened by its handle; a failed lookup lists its folder once ----
  reset();
  rd = GF.reader(dirHandle('g', g));
  await rd.entries('replays');
  const probes = C.dirProbes;
  await rd.stat('replays/manual_b.wotreplay'); await rd.read('replays/manual_b.wotreplay', 0, 12);
  ok(C.dirProbes === probes, 'a listed file: no "is it a folder" probe', C.dirProbes - probes);
  const enums = C.enum['g/replays'];
  ok(await rd.stat('replays/NONE.wotreplay') === null && await rd.stat('replays/none2.wotreplay') === null && C.enum['g/replays'] === enums, 'failed lookups: the folder not listed again', C.enum);
  ok((await rd.stat('replays/KEPT.WOTREPLAY')).size === g.replays['kept.wotreplay'].bytes.length, 'case-blind through the one listing');

  // ---- standalone: Hits' battle builder on a replay file with no Hits battle, and a battle tied by its arena ----
  const src = process.env.BULLBA_BUILD_PAGE || path.join(__dirname, '..', 'web/battle/build-page.js');
  const page = fs.readFileSync(src, 'utf8');
  mod(g).data.playback['defs-5a09df5c.js'] = F('ArmorInspectorData.receive(["playback-defs:defs-5a09df5c",{"schema":{"client":"v.2.4.2.2 #1020"}}]);');
  mod(g).battles['7005-dddddddddddd.jsonl'] = F('{"type":"battle","mode":{},"map":null}\n{"type":"roster","vehicles":[]}\n');
  g.replays['tied_by_arena.wotreplay'] = F(replay('17.12.2026 12:00:00', { arena: '7005' }), 1801400000);
  const top = dirHandle('g', g), idbData = new Map();
  function builder() {
    const idb = { open: () => { const rq = {}; setTimeout(() => { rq.result = { transaction: () => ({ objectStore: () => ({ get: (k) => { const r = {}; setTimeout(() => { r.result = idbData.get(k); r.onsuccess(); }); return r; } }) }) }; rq.onsuccess(); }); return rq; } };
    const sb = { window: {}, document: { documentElement: { getAttribute: () => null }, currentScript: { src: 'file:///C:/G/mods/configs/local.armor_inspector/web/battle/build-page.js' } }, location: { href: '' }, indexedDB: idb, URL, setTimeout, console };
    sb.window.BullbaGameFolder = { stored: async () => GF.reader(top), worker: () => null, scripts: async () => ({}) };
    sb.window.BullbaReplayFiles = RF; sb.window.BattleBuild = { FORMAT: 1 }; sb.window.BattleNames = { identity: (t) => ({ type: t }) };
    sb.BullbaGameFolder = sb.window.BullbaGameFolder; sb.BullbaReplayFiles = RF; sb.BattleBuild = sb.window.BattleBuild; sb.BattleNames = sb.window.BattleNames;
    vm.runInNewContext(page, sb);
    return sb.window.BullbaBuiltBattle;
  }
  // the replays' built battles stored as the page's worker leaves them (so obtain returns them without a worker)
  const standalone = good.files.find((f) => f.file === 'manual_a.wotreplay').id;
  const sig = (bytes) => [bytes.length, RF.crc32(bytes), 1].join(':');
  idbData.set(standalone, { sig: sig(g.replays['manual_a.wotreplay'].bytes), battle: { id: standalone } });
  idbData.set('7005-dddddddddddd', { sig: sig(g.replays['tied_by_arena.wotreplay'].bytes), battle: { id: '7005-dddddddddddd' } });
  const crcStore = RF.useStore(memStore());
  RF.forget();   // a new page
  let B = builder();
  const one = await B.obtain(standalone, {});
  ok(one && one.id === standalone, 'a standalone replay file (no Hits battle) found and its stored battle returned', one);
  const two = await B.obtain('7005-dddddddddddd', {});
  ok(two && two.id === '7005-dddddddddddd', 'a Hits battle with no manifest entry: its file tied by the arena found', two);
  const rows = await B.list({ battles: [] });
  ok(rows.some((r) => r.id === standalone && r.results && r.results.damageDealt === 555), 'Hits\' rows of replay files carry the result', rows.filter((r) => r.id === standalone));

  // ---- crc: the source read once, the next opening finds its stored battle without reading the replay ----
  if (!process.env.BULLBA_BUILD_PAGE) {
    reset();
    RF.forget();
    B = builder();
    await B.obtain(standalone, {});
    ok(C.replayReads['manual_a.wotreplay'] === undefined, 'the second opening read no replay (size and time unchanged, its CRC known)', C.replayReads);
    g.replays['manual_a.wotreplay'] = F(g.replays['manual_a.wotreplay'].bytes, 1800500001);   // touched: the CRC no longer proven
    const info = await RF.battleInfo(GF.reader(top), standalone, await RF.scan(GF.reader(top), { store: null }), {});
    ok(!info.source.known, 'a changed time: the CRC not taken as known', info.source);

    // ---- Replays (battle-page.js): a warm opening of a known source asks IndexedDB before reading the replay ----
    g.replays['manual_a.wotreplay'] = F(g.replays['manual_a.wotreplay'].bytes, 1800500002);
    const playStore = new Map(), bytesA = g.replays['manual_a.wotreplay'].bytes, FORMAT = 14;
    function player() {
      const idb = { open: () => { const rq = {}; setTimeout(() => { rq.result = { transaction: () => ({ objectStore: () => ({ get: (k) => { const r = {}; setTimeout(() => { r.result = playStore.get(k); r.onsuccess(); }); return r; } }) }) }; rq.onsuccess(); }); return rq; } };
      const sb = { window: {}, location: { href: 'file:///C:/G/mods/configs/local.armor_inspector/web/playback/index.html' }, indexedDB: idb, URL, setTimeout, console, performance: { now: () => 0 } };
      sb.window = sb; sb.BullbaReplayFiles = RF; sb.PlaybackBattle = { FORMAT };
      sb.BullbaGameFolder = { worker: () => { throw new Error('no worker expected on a cache hit'); }, scripts: async () => ({}) };
      vm.runInNewContext(fs.readFileSync(process.env.BULLBA_BATTLE_PAGE || path.join(__dirname, '..', 'web/playback/battle-page.js'), 'utf8'), sb);
      return sb.BattlePage;
    }
    playStore.set(standalone, { sig: [bytesA.length, RF.crc32(bytesA), FORMAT].join(':'), battle: { id: standalone }, lacked: [] });
    // first opening after the change: the CRC not known - the replay read once, its CRC kept
    let rdP = GF.reader(top);
    let infoP = await RF.battleInfo(rdP.tagged('file'), standalone, await RF.scan(rdP, { store: null }), {});
    ok(!infoP.source.known, 'Replays: a changed file is read first');
    reset();
    let got = await player().obtain({ info: infoP, reader: rdP.tagged('playback'), dataBase: '../../data/', builderBase: './' });
    ok(got.info.source === 'IndexedDB' && C.replayReads['manual_a.wotreplay'] === 1, 'Replays: read once, then the stored battle', { got: got.info, reads: C.replayReads });
    // warm: a new page, the same file - no playback content read before the stored battle is found
    RF.forget(); rdP = GF.reader(top);
    infoP = await RF.battleInfo(rdP.tagged('file'), standalone, await RF.scan(rdP, { store: null }), {});
    reset();
    got = await player().obtain({ info: infoP, reader: rdP.tagged('playback'), dataBase: '../../data/', builderBase: './' });
    ok(infoP.source.known && got.info.source === 'IndexedDB' && got.info.unread, 'Replays: a warm opening takes the stored battle', got.info);
    ok(C.replayBytes === 0 && rdP.counts().playback === undefined, 'Replays: zero playback-content reads before the cache hit', { bytes: C.replayBytes, counts: rdP.counts() });

    // ---- the definitions that fitted a source, kept: the next build reads and tries that one alone ----
    mod(g).data.playback['defs-11111111.js'] = F('ArmorInspectorData.receive(["playback-defs:defs-11111111",{"schema":{"client":"v.2.4.2.2 #1020"}}]);', 1800000001);
    RF.forget(); rdP = GF.reader(top);
    infoP = await RF.battleInfo(rdP, standalone, await RF.scan(rdP, { store: null }), {});
    ok(infoP.defsList.length === 2, 'two definitions files to choose from', infoP.defsList.map((d) => d.name));
    let defsGot = await RF.definitions(rdP, infoP);
    ok(defsGot.length === 2 && !infoP.defsFitted, 'nothing kept: every candidate', defsGot.map((d) => d.name));
    await RF.fitted(infoP, 'defs-5a09df5c');
    defsGot = await RF.definitions(rdP, infoP);
    ok(defsGot.length === 1 && defsGot[0].name === 'defs-5a09df5c' && infoP.defsFitted, 'the kept choice alone (Replays and Hits share it)', defsGot.map((d) => d.name));
    mod(g).data.playback['defs-22222222.js'] = F('ArmorInspectorData.receive(["playback-defs:defs-22222222",{"schema":{"client":"v.2.4.2.2 #1020"}}]);', 1800000002);
    infoP = await RF.battleInfo(rdP, standalone, await RF.scan(rdP, { store: null }), {});
    defsGot = await RF.definitions(rdP, infoP);
    ok(defsGot.length === 3 && !infoP.defsFitted, 'a definitions file added: every candidate tried again', defsGot.map((d) => d.name));
    delete mod(g).data.playback['defs-22222222.js'];
    infoP = await RF.battleInfo(rdP, standalone, await RF.scan(rdP, { store: null }), {});
    infoP.source.crc = 1;   // another source under the same path
    defsGot = await RF.definitions(rdP, infoP);
    ok(defsGot.length === 2 && !infoP.defsFitted, 'another source: every candidate tried again', defsGot.map((d) => d.name));
    delete mod(g).data.playback['defs-11111111.js'];
  }
  // ---- 18.12.2026 (BACKLOG 199; the user on 1.59: the Himmelsdorf battle of 19:35, played while the mod was not in the
  // game and opened once in Replays, was not in the list on the next opening): until the folder is allowed in this visit
  // the list is the mod's saved one - it cannot hold that battle - PLUS what this browser's own store learnt of the folder
  {
    const g2 = folder(3), store2 = memStore();
    mod(g2).replay['files.json'] = F(await modCatalogue(g2));
    const saved = JSON.parse(JSON.stringify(await RF.scan(GF.reader(dirHandle('g', g2)), { store: null, client: 'c' })));   // data/replay-files.js as the mod left it
    g2.replays['replay_last_battle.wotreplay'] = F(replay('18.12.2026 19:35:00', { damage: 2353, arena: '3000' }), 1797640647);
    const seen = await RF.scan(GF.reader(dirHandle('g', g2)), { store: store2, client: 'c' });   // the first opening, the folder allowed
    ok(seen.files[0].file === 'replay_last_battle.wotreplay' && !saved.files.some((f) => f.file === 'replay_last_battle.wotreplay'), 'his case staged: the battle in the folder, not in the mod\'s saved list');
    reset();
    const before = await RF.before(saved, { store: store2 });   // the next opening, the folder not allowed yet
    ok(C.getFile === 0 && C.replayBytes === 0 && !Object.keys(C.enum).length, 'the list before the folder: nothing of the folder read', C);
    ok(before.files.length === saved.files.length + 1 && before.files[0].file === 'replay_last_battle.wotreplay', 'the battle this browser saw stays listed, newest first', before.files.map((f) => f.file));
    ok(JSON.stringify(before.files.map((f) => f.id)) === JSON.stringify(seen.files.map((f) => f.id)), 'the same battles in the same order as with the folder', before.files.map((f) => f.file));
    ok(before.files[0].results && before.files[0].results.damageDealt === 2353 && before.client === saved.client, 'its tile complete, the list\'s client kept');
    ok(JSON.stringify(before.files.slice(1)) === JSON.stringify(saved.files), 'the mod\'s rows as they were (their ties to Hits battles kept)');
    ok((await RF.before(saved, { store: memStore() })) === saved, 'a browser that learnt nothing: the mod\'s list as it is');
    ok((await RF.before(saved, { store: null })) === saved && (await RF.before(null, { store: memStore() })) === null, 'no store, no saved list: nothing invented');
    const only = await RF.before(null, { store: store2 });
    ok(only && only.files.length === 1 && only.files[0].file === 'replay_last_battle.wotreplay', 'no saved list of the mod: what the browser learnt alone', only && only.files.map((f) => f.file));
  }
  // ---- hits-asks: 18.12.2026, the owner's case on 1.60 - Bullba Hits opened from its desktop icon (Edge, file://), its
  // last battle (19:35, Himmelsdorf) played while the mod was not in the game, so only its replay holds it; the mod's index
  // ends on 16.12; the folder's handle stored but not allowed in this visit (Edge does not keep it). Hits asked nothing and
  // listed nothing new. Now: it asks with the one panel (Bullba Hits' name, a "not now"), once, never in the game; the
  // mod's battles are there before; once allowed the battle is the newest row; where the page opens next is
  // shot-route.js newestAfterFolder (app.js runs it - asserted by its source below, app.js does not run in node).
  {
    const g3 = folder(2);
    g3.replays['replay_last_battle.wotreplay'] = F(replay('18.12.2026 19:35:00', { damage: 2353, arena: '3000' }), 1797640647);
    const top3 = dirHandle('g', g3);
    RF.forget(); RF.useStore(memStore());
    const his = (await RF.scan(GF.reader(top3), { store: null, client: 'c' })).files.find((f) => f.file === 'replay_last_battle.wotreplay');
    const hisId = his.battle || his.id;
    const modIndex = { application: 'local.armor_inspector', battles: [{ id: '1000-aaaaaaaaaaaa', map: 'Prokhorovka', hits: 3, startedAt: new Date(2026, 11, 16, 21, 46).getTime() / 1000 }] };
    function hitsPage(o) {
      let granted = false, grant = null;
      const prompts = [];
      const ctx = { Promise, Date, URL, setTimeout, clearTimeout, console, indexedDB: null, location: { href: '' } };
      ctx.window = ctx;
      ctx.document = { documentElement: { getAttribute: () => null }, body: {},
        currentScript: { src: 'file:///C:/G/mods/configs/local.armor_inspector/web/battle/build-page.js' },
        createElement: () => ({ remove() {} }),
        head: { appendChild(script) {   // local-data.js reads data/index.js by a script tag: the mod's index
          setImmediate(() => { if (/data\/index\.js/.test(script.src)) ctx.ArmorInspectorData.receive(['index', JSON.parse(JSON.stringify(modIndex))]); script.onload(); });
        } } };
      if (o.game) ctx.BullbaHost = { game: true };
      ctx.BullbaGameFolder = { supported: () => true, stored: async () => (granted ? GF.reader(top3) : null),
        open: (opt) => { prompts.push(opt); return new Promise((r) => { grant = (yes) => { granted = !!yes; RF.forget(); r(yes ? GF.reader(top3) : null); }; }); },
        worker: () => null, scripts: async () => ({}) };
      ctx.BullbaReplayFiles = RF; ctx.BattleBuild = { FORMAT: 1 }; ctx.BattleNames = { identity: (t) => ({ type: t }) };
      vm.createContext(ctx);
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web/local-data.js'), 'utf8'), ctx);
      vm.runInContext(page, ctx);
      return { D: ctx.ArmorInspectorData, B: ctx.BullbaBuiltBattle, prompts, grant: (yes) => grant(yes) };
    }
    const tick = () => new Promise((r) => setTimeout(r, 20));
    const P = hitsPage({});
    let idx = await P.D.index();
    ok(idx.battles.length === 1 && idx.battles[0].id === '1000-aaaaaaaaaaaa', 'his case: before the folder the mod\'s battles at once, his battle not invented', idx.battles.map((b) => b.id));
    ok(typeof P.B.ask === 'function', 'Hits has a way to ask for the game folder (BullbaBuiltBattle.ask)');
    const asking = P.B.ask();
    await tick();
    ok(P.prompts.length === 1 && P.prompts[0].what === 'Bullba Hits' && P.prompts[0].later === true, 'the page asks with the one panel, in Hits\' name, dismissable', P.prompts);
    ok(P.B.ask() === asking && P.prompts.length === 1, 'asked once a visit');
    idx = await P.D.index();
    ok(idx.battles.length === 1, 'the panel still open: the list as it was');
    P.grant(true);
    ok((await asking) === true, 'allowed: the page is told');
    idx = await P.D.index();
    ok(idx.battles[0].id === hisId && idx.battles[0].fromReplay && idx.battles[0].map === 'Prokhorovka' && idx.battles.some((b) => b.id === '1000-aaaaaaaaaaaa'),
      'allowed: his battle is the newest row, the mod\'s still listed', idx.battles.map((b) => [b.id, b.startedAt, !!b.fromReplay]));
    const Dm = hitsPage({});
    const dismissed = Dm.B.ask(); await tick(); Dm.grant(false);
    ok((await dismissed) === false && (await Dm.D.index()).battles.length === 1, 'dismissed: nothing else changes');
    const G = hitsPage({ game: true });
    ok((await G.B.ask()) === false && G.prompts.length === 0, 'in the game: no panel');
    // where the page goes once allowed (the pure rule) and app.js running it
    const route = require('../web/shot-route.js');
    ok(typeof route.newestAfterFolder === 'function', 'the rule exists: shot-route.js newestAfterFolder');
    ok(route.newestAfterFolder({}, { mode: 'battles', picked: false }) === true, 'opened on a battle by itself: the newest battle opens');
    ok(route.newestAfterFolder({ battle: '1000-aaaaaaaaaaaa' }, { mode: 'battles', picked: false }) === false, 'a battle named by the address keeps priority');
    ok(route.newestAfterFolder({}, { mode: 'battles', picked: true }) === false, 'a battle or hit the player chose stays');
    ok(route.newestAfterFolder({ vehicle: 'ussr-R04_T-34' }, { mode: 'vehicles', picked: false }) === false, 'the Vehicles list stays');
    const app = fs.readFileSync(path.join(__dirname, '..', 'web/app.js'), 'utf8');
    ok(/BullbaBuiltBattle\.ask\(\)/.test(app) && /if\(host\.game\|\|/.test(app.slice(app.indexOf('function askFolder'), app.indexOf('function askFolder') + 300)), 'app.js asks outside the game only (askFolder)');
    ok(/BullbaShotRoute\.newestAfterFolder\(fragment\(\),\{mode:sidebarMode,picked:userPicks>0\}\)/.test(app), 'app.js refresh runs the rule after the folder is allowed');
    ok(/var id=jump\?battles\[0\]\.id:/.test(app), 'app.js refresh opens the newest row when the rule says so');
    ok(/if\(Date\.now\(\)<until\|\|folderAsking\)setTimeout\(look,250\)/.test(app), 'a battle named by the address waits while the folder is being asked');
    ok(/openPage\(\);\s*askFolder\(\);/.test(app), 'the page asks at start, after its first list');
  }
  console.log('test_replay_catalogue: ' + checks + ' passed, 0 failed');
})().catch((e) => { console.error(e); process.exit(1); });
