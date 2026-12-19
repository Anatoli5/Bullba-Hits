// The game folder outside the game (17.12.2026, BACKLOG 111 / 131 part F2): Bullba Replays in an ordinary browser reads the
// World of Tanks folder through a directory handle (web/game-folder.js), lists the replays folder (web/playback/
// replay-files.js, the port of replay_files.py), makes a battle's file (playback.py's Job) and reads the map's files from
// the game's packages (web/playback/map-raw.js, the port of map_raw.py). Synthetic, runs everywhere:
//  - the prompt's words: the likely folder from the page's address; a wrong folder refused with what is wrong (a folder
//    inside the game, the folder above it, one with no WorldOfTanks.exe, a game copy without Bullba Hits);
//  - the reader over a handle: case-blind names, ranges, list, stat;
//  - the replays list: the file id as replay_files.py makes it (sha1 of the header's fields), the copy kept over another
//    of the same battle, temp.wotreplay skipped, a broken file named, a file tied to its Hits battle by an arena id past
//    2^53 (three of the user's replays lost their tie to JSON.parse's rounding until 17.12);
//  - a battle's file from a listed replay: map, mode, the running client, the definitions the mod left;
//  - map_raw's pure parts: a DDS cut to a size, the chunks' box, the LODs drawn, json.dumps' spelling.
// The real folder (107 replays, 36 maps) is measured by work/js-port/F2/measure.cjs, not here.
'use strict';
const assert = require('assert'), crypto = require('crypto'), zlib = require('zlib');
const GF = require('../web/game-folder.js');
const RF = require('../web/playback/replay-files.js');
const MR = require('../web/playback/map-raw.js');

// ---- a directory handle over a tree {name: Uint8Array | string | {..}} (the File System Access API's shape) ----
function fileOf(name, v, mtime) {
  const b = typeof v === 'string' ? Buffer.from(v, 'utf8') : v;
  return new File([b], name, { lastModified: (mtime || 1700000000) * 1000 });
}
function dirHandle(name, tree) {
  const kids = () => Object.keys(tree).map((k) => entry(k));
  function entry(k) { const v = tree[k]; return v instanceof Uint8Array || typeof v === 'string' || (v && v.__file) ? fileHandle(k, v) : dirHandle(k, v); }
  return {
    kind: 'directory', name,
    getDirectoryHandle: async (n) => { const v = tree[n]; if (!v || v instanceof Uint8Array || typeof v === 'string' || v.__file) throw Object.assign(new Error('nf'), { name: 'NotFoundError' }); return dirHandle(n, v); },
    getFileHandle: async (n) => { const v = tree[n]; if (v === undefined || !(v instanceof Uint8Array || typeof v === 'string' || v.__file)) throw Object.assign(new Error('nf'), { name: 'NotFoundError' }); return fileHandle(n, v); },
    values: async function* () { for (const e of kids()) yield e; }
  };
}
function fileHandle(name, v) {
  return { kind: 'file', name, getFile: async () => v.__file ? fileOf(name, v.bytes, v.mtime) : fileOf(name, v) };
}

(async function () {
  // ---- the likely folder and the page's own paths ----
  const page = 'file:///C:/Games/World_of_Tanks_NA/mods/configs/local.armor_inspector/web/playback.html#battle=x';
  assert.strictEqual(GF.likelyPath(page), 'C:\\Games\\World_of_Tanks_NA');
  assert.strictEqual(GF.likelyPath('file:///d:/World%20of%20Tanks/mods/configs/local.armor_inspector/Replays.html'), 'D:\\World of Tanks');
  assert.strictEqual(GF.likelyPath('file:///C:/Users/me/Desktop/playback.html'), null, 'a copy outside a game folder names none');
  assert.strictEqual(GF.pathOf('file:///C:/Games/World_of_Tanks_NA/mods/configs/local.armor_inspector/web/playback/../battle/vehicles.js'.replace('playback/../', '')),
    'mods/configs/local.armor_inspector/web/battle/vehicles.js');

  // ---- the game folder and the wrong ones ----
  const mod = { web: { 'playback.html': '<!doctype html>' }, data: {} };
  const game = { 'WorldOfTanks.exe': 'MZ', 'version.xml': '<version.xml>\n\t<version> v.2.4.2.1 #1012 </version>\n</version.xml>',
    res: { packages: {} }, mods: { configs: { 'local.armor_inspector': mod } }, replays: {} };
  const top = dirHandle('World_of_Tanks_NA', game);
  assert.deepStrictEqual(await GF.check(top), { ok: true });
  let c = await GF.check(dirHandle('res', game.res));
  assert(!c.ok && /folder inside the game folder/.test(c.why) && /WorldOfTanks\.exe/.test(c.why), c.why);
  c = await GF.check(dirHandle('Games', { World_of_Tanks_NA: game }));
  assert(!c.ok && /inside "Games": choose "World_of_Tanks_NA"/.test(c.why), c.why);
  c = await GF.check(dirHandle('Downloads', { 'a.txt': 'x' }));
  assert(!c.ok && /holds no WorldOfTanks\.exe/.test(c.why), c.why);
  // a page opened from a game folder needs that folder: a copy of the game without the mod is refused
  global.location = { href: page };
  c = await GF.check(dirHandle('World_of_Tanks_EU', { 'WorldOfTanks.exe': 'MZ', res: { packages: {} } }));
  assert(!c.ok && /has no Bullba Hits/.test(c.why) && c.why.indexOf('C:\\Games\\World_of_Tanks_NA') >= 0, c.why);
  assert.deepStrictEqual(await GF.check(top), { ok: true });
  delete global.location;

  // ---- the page from a web address (18.12.2026, the installable trial at http://127.0.0.1): its own scripts are the
  // server's - a worker imports them natively, nothing of the page is read through the folder; no path can be named ----
  const touched = [];
  const spy = { file: async (p) => { touched.push(p); return new File(['x'], 'x.js'); } };
  const web = 'http://127.0.0.1:8767/web/playback.html#battle=x';
  assert.strictEqual(GF.likelyPath(web), null, 'a web address names no game folder');
  global.location = { href: web };
  const own = await GF.scripts(spy, ['http://127.0.0.1:8767/web/playback/decoder.js', 'http://127.0.0.1:8767/web/battle/vehicles.js']);
  assert.deepStrictEqual(own, {}, 'no Blob for the page\'s own scripts on a web address');
  global.location = { href: 'http://127.0.0.1:8767/Viewer.html' };
  assert.deepStrictEqual(await GF.scripts(spy, ['http://127.0.0.1:8767/web/battle/build.js']), {}, 'Hits at the root: the same');
  assert.deepStrictEqual(touched, [], 'the folder is not read for the page\'s own files');
  // the game folder of another copy is accepted: the page's files do not come from it
  assert.deepStrictEqual(await GF.check(dirHandle('World_of_Tanks_EU', { 'WorldOfTanks.exe': 'MZ', res: { packages: {} } })), { ok: true });
  // from disk the page's own scripts still come through the folder (an ordinary browser refuses importScripts of file://)
  global.location = { href: page };
  const disk = await GF.scripts(spy, ['file:///C:/Games/World_of_Tanks_NA/mods/configs/local.armor_inspector/web/playback/decoder.js']);
  assert.deepStrictEqual(Object.keys(disk), ['file:///C:/Games/World_of_Tanks_NA/mods/configs/local.armor_inspector/web/playback/decoder.js']);
  assert.deepStrictEqual(touched, ['mods/configs/local.armor_inspector/web/playback/decoder.js']);
  delete global.location;

  // ---- the reader: case-blind names, ranges, list, stat ----
  const rd = GF.reader(top);
  assert.strictEqual(await rd.text('VERSION.XML'), game['version.xml']);
  assert.deepStrictEqual(Array.from(await rd.read('worldoftanks.exe', 1, 1)), [0x5a]);
  assert.strictEqual(await rd.size('mods/configs/local.armor_inspector/web/playback.html'), 15);
  assert.deepStrictEqual((await rd.list('mods/configs/local.armor_inspector')).sort(), ['data', 'web']);
  assert.deepStrictEqual(await rd.stat('replays'), { size: 0, mtime: 0, dir: true });
  assert.strictEqual(await rd.stat('replays/none.wotreplay'), null);
  await assert.rejects(rd.read('res/nothing.pkg'), /not in the game folder/);

  // ---- hashes as Python's ----
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
    const b = crypto.randomBytes(n);
    assert.strictEqual(RF.sha1(new Uint8Array(b)), crypto.createHash('sha1').update(b).digest('hex'), 'sha1 of ' + n + ' bytes');
    if (zlib.crc32) assert.strictEqual(RF.crc32(new Uint8Array(b)), zlib.crc32(b), 'crc32 of ' + n + ' bytes');
  }
  assert.strictEqual(RF.crc32(Buffer.from('123456789')), 0xcbf43926);

  // ---- the replays folder: ids, the copy kept, skipped and broken files, the tie by a big arena id ----
  function replay(block, results) {
    const parts = [block, results ? [results, {}] : null].filter(Boolean).map((v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v), 'utf8'));
    const head = Buffer.alloc(8); head.writeUInt32LE(0x11343212, 0); head.writeUInt32LE(parts.length, 4);
    return new Uint8Array(Buffer.concat([head].concat(...parts.map((p) => { const s = Buffer.alloc(4); s.writeUInt32LE(p.length, 0); return [s, p]; }))));
  }
  const block = { dateTime: '16.12.2026 21:46:05', playerName: 'Player', playerID: 1001, mapName: '23_westfeld', mapDisplayName: 'Westfield', gameplayID: 'ctf',
    battleType: 1, clientVersionFromXml: 'World\u00a0of\u00a0Tanks v.2.4.2.1 #1012', playerVehicle: 'japan-J52_STK_2',
    vehicles: { '42': { vehicleType: 'japan:J52_STK_2', team: 1, maxHealth: 1500, name: 'Player' }, '43': { vehicleType: 'usa:A1_T1_Cunningham', team: 2, maxHealth: 200, name: 'Other' } } };
  const big = '2307553748021318575';
  const resultsText = '{"arenaUniqueID": ' + big + ', "common": {"winnerTeam": 1, "guiType": 1}, "personal": {"a": {"team": 1, "damageDealt": 924, "kills": 1}}, "players": {"1": {"team": 1}, "2": {"team": 2}}}';
  const one = replay(block, null);
  const other = Object.assign({}, block, { dateTime: '15.12.2026 10:00:00', mapName: '05_prohorovka', mapDisplayName: 'Prokhorovka' });
  const tied = replay(other, null);
  const tiedText = Buffer.concat([Buffer.from(tied), (() => { const p = Buffer.from("[" + resultsText + ", {}]", "utf8"), s = Buffer.alloc(4); s.writeUInt32LE(p.length, 0); return Buffer.concat([s, p]); })()]);
  tiedText.writeUInt32LE(2, 4);
  game.replays = {
    'a.wotreplay': { __file: true, bytes: one, mtime: 1800000000 },
    'b_copy.wotreplay': { __file: true, bytes: one, mtime: 1800000100 },   // the same battle, written later: listed once, as this
    'temp.wotreplay': one, 'broken.wotreplay': 'not a replay', 'notes.txt': 'x',
    'renamed.wotreplay': new Uint8Array(tiedText)
  };
  mod.battles = { [big + '-77c107646db2.jsonl']: '{}\n' };
  const scan = await RF.scan(GF.reader(top), { client: '<version> v.2.4.2.1 #1012 </version>' });
  const id = 'f-' + crypto.createHash('sha1').update(['16.12.2026 21:46:05', 'Player', '1001', '23_westfeld', 'ctf', String(one.length)].join('|')).digest('hex').slice(0, 16);
  const westfeld = scan.files.filter((f) => f.map === '23_westfeld');
  assert.strictEqual(westfeld.length, 1, 'one entry for two copies of a battle');
  assert.strictEqual(westfeld[0].id, id, 'the id as replay_files.py makes it');
  assert.strictEqual(westfeld[0].file, 'b_copy.wotreplay', 'the copy written later');
  assert.strictEqual(westfeld[0].playerVehicleId, 42);
  assert.deepStrictEqual(scan.broken, ['broken.wotreplay']);
  assert(!scan.files.some((f) => f.file === 'temp.wotreplay'), 'temp.wotreplay is the game\'s own file in writing');
  const renamed = scan.files.filter((f) => f.file === 'renamed.wotreplay')[0];
  assert.strictEqual(renamed.battle, big + '-77c107646db2', 'tied to its Hits battle by every digit of the arena id');
  assert.deepStrictEqual(renamed.results, { winnerTeam: 1, guiType: 1, team: 1, damageDealt: 924, kills: 1, teams: { 1: 1, 2: 1 } });
  assert.strictEqual(scan.files[0].id, id, 'newest first');

  // ---- a battle's file from a listed replay ----
  let info = await RF.battleInfo(GF.reader(top), id, scan, { client: 'v.2.4.2.1 #1012' });
  assert(/No definitions of the game's data/.test(info.error), 'no definitions file yet: said so, ' + JSON.stringify(info));
  mod.data.playback = { 'defs-5a09df5c.js': 'ArmorInspectorData.receive(["playback-defs:defs-5a09df5c",{"schema":{"client":"v.2.4.2.1 #1012"}}]);',
    'defs-56b4b1d7.js': 'ArmorInspectorData.receive(["playback-defs:defs-56b4b1d7",{"schema":{"client":"v.2.4.1.1 #992"}}]);' };
  info = await RF.battleInfo(GF.reader(top), id, scan, { client: 'v.2.4.2.1 #1012' });
  assert(!info.error, info.error);
  assert.strictEqual(info.record.map, '23_westfeld'); assert.strictEqual(info.record.gameplay, 'ctf'); assert.strictEqual(info.record.mapTitle, 'Westfield');
  assert.strictEqual(info.record.client, 'v.2.4.2.1 #1012', 'the running client (the maps are kept under it)');
  assert.strictEqual(info.source.kind, 'wotreplay'); assert.strictEqual(info.source.path, 'replays/b_copy.wotreplay');
  assert.deepStrictEqual(info.roster.map((v) => v.id), [42, 43]);
  const defs = await RF.definitions(GF.reader(top), info);
  assert.deepStrictEqual(defs.map((d) => d.name), ['defs-5a09df5c', 'defs-56b4b1d7'], 'the replay\'s own client first');
  const bytes = await RF.source(GF.reader(top), info);
  assert.strictEqual(info.source.size, one.length); assert.strictEqual(info.source.crc, RF.crc32(bytes));
  assert.strictEqual((await RF.battleInfo(GF.reader(top), 'f-0000000000000000', scan, {})).error,
    'This replay file is no longer in the game\'s replays folder (it was moved, renamed or removed)');

  // ---- map_raw's pure parts ----
  const hdr = Buffer.alloc(128); hdr.write('DDS ', 0); hdr.writeUInt32LE(512, 12); hdr.writeUInt32LE(512, 16); hdr.writeUInt32LE(10, 28);
  hdr.writeUInt32LE(4, 80); hdr.write('DXT1', 84);
  const cut = MR.ddsCut(new Uint8Array(hdr), 128), h2 = Buffer.from(cut[0]);
  assert.deepStrictEqual([h2.readUInt32LE(12), h2.readUInt32LE(16), h2.readUInt32LE(28), cut[1]], [128, 128, 8, 128 + 128 * 128 * 8 + 64 * 64 * 8],
    'cut to 128: two levels skipped (512 and 256, DXT1 8 bytes a 4x4 block)');
  assert.strictEqual(MR.ddsCut(new Uint8Array(16), 128), null);
  assert.deepStrictEqual(MR.chunkBox(['spaces/x/fffeffffo.cdata_processed', 'spaces/x/00010002o.cdata_processed'], 'spaces/x/'), [-200, -100, 200, 300]);
  assert.deepStrictEqual(Array.from(MR.lodDrawn([['a', 5000, null], ['b', 700, null], ['c', 90, null]])).sort(), ['b', 'c'], 'the LODs drawn within the budget');
  assert.strictEqual(MR.pyJson({ b: [1, 'é'], a: null }), '{"a":null,"b":[1,"é"]}');
  // ---- a vehicle read from the game files as the page draws a prepared one (vehicle-files.js docOf, J2) ----
  const PV = require('../web/playback/vehicle-files.js');
  const part = (id, name) => ({ id, name, resource: 'v/' + name + '.model', armor: { a: { armor: 10 } }, bounds: [[-1, 0, -2], [1, 1, 2]] });
  const fake = (missing) => ({
    statics: () => ({ type: 'x:T', hullPosition: [0, 1, 0], turretPosition: [0, 0.5, 0.2], turretPitch: 0.1, gunPosition: [0, 0.2, 1], pitchLimits: [-0.2, 0.3],
      parts: [part(0, 'chassis'), part(1, 'hull'), part(2, 'turret'), part(3, 'gun')],
      wheels: [{ id: -1, name: 'W0', wheel: { radius: 0.4, width: 0.3, sides: 16 }, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0.4, 2, 1] }] }),
    model: (r) => { if (r === missing) throw new Error('Collision model not found in client'); return ['k-' + r, { groups: [{ material: 'a', vertices: [[0, 0, 0]], indices: [0, 0, 0] }] }]; },
    gunInputs: () => ({ shotOffsets: [[0, 0, 0]] }),
    client: { identity: () => ({ name: 'T', level: 5, class: 'mediumTank', role: 'role_MT', nation: 'x' }), typeOf: () => 'x:T' }
  });
  const doc = PV.docOf(fake(null), 'AAA');
  const byName = (n) => doc.veh.parts.filter((p) => p.name === n)[0];
  assert.deepStrictEqual(byName('hull').transform.slice(12, 15), [0, 1, 0]);
  assert.deepStrictEqual(byName('turret').transform.slice(12, 15).map((x) => +x.toFixed(6)), [0, 1.5, 0.2], 'turret at hull + turretPosition');
  const g = byName("gun").transform, co = Math.cos(0.1), sn = Math.sin(0.1);
  assert.deepStrictEqual(g.slice(12, 15).map((x) => +x.toFixed(6)), [0, +(1.5 + 0.2 * co - 1 * sn).toFixed(6), +(0.2 + 0.2 * sn + 1 * co).toFixed(6)], 'gun at the turret pitched by turretPitch');
  assert.strictEqual(byName('gun').modelKey, 'k-v/gun.model'); assert.ok(doc.models['k-v/gun.model'].groups.length);
  assert.deepStrictEqual(byName('chassis').clientBox, [-1, 0, -2, 1, 1, 2]);
  assert.deepStrictEqual(byName('W0').wheel, { radius: 0.4, width: 0.3, sides: 16 });
  assert.deepStrictEqual(doc.veh.gunPitchLimits, { absolute: [-0.2, 0.3] });
  assert.strictEqual(doc.veh.from, 'game files'); assert.strictEqual(doc.veh.compactDescriptor, 'AAA'); assert.strictEqual(doc.veh.level, 5);
  assert.throws(() => PV.docOf(fake('v/turret.model'), 'AAA'), /turret's model is not in the game files/);
  console.log('ok test_game_folder');
})().catch((e) => { console.error(e); process.exit(1); });
