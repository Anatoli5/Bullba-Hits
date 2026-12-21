// The replays of another folder in the desktop program (21.12.2026, BACKLOG 209): web/game-folder.js withReplays reads
// 'replays/' from the other folder's handle and everything else (the mod's files, definitions) from the game folder;
// web/playback/replay-files.js scan with `aside` lists that folder alone - no mod catalogue, no keep folder, no ties to
// Hits battles, never kept or marked (so the replay limit and the keep star, the mod's in the game, never reach it) -
// into its own store, so a file of the same name in both folders gives two entries that never meet; fileEntry opens a
// dropped file (a damaged one: words for the player); game-folder.js replays / onReplays / dropFile talk to the program
// (shell/BullbaShell.cs) the way the game folder's handle does. Fake directory handles, fake stores, a fake
// chrome.webview.
'use strict';
const assert = require('assert');
const GF = require('../web/game-folder.js');
const RF = require('../web/playback/replay-files.js');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }

// ---- folders of handles ----
const reads = {};
function fakeFile(name, bytes, mtime) {
  const read = async (a, z) => { reads[name] = (reads[name] || 0) + 1; return bytes.slice(a, z).buffer; };
  return { size: bytes.length, lastModified: mtime * 1000, slice: (a, z) => ({ arrayBuffer: () => read(a, z) }), arrayBuffer: () => read(0, bytes.length) };
}
function dirHandle(name, tree) {
  const isFile = (v) => v && v.__file;
  return {
    kind: 'directory', name,
    getDirectoryHandle: async (n) => { const v = tree[n]; if (!v || isFile(v)) throw Object.assign(new Error('nf'), { name: 'NotFoundError' }); return dirHandle(n, v); },
    getFileHandle: async (n) => { const v = tree[n]; if (!isFile(v)) throw Object.assign(new Error('nf'), { name: 'NotFoundError' }); return fileHandle(n, v); },
    values: async function* () { for (const k of Object.keys(tree)) yield isFile(tree[k]) ? fileHandle(k, tree[k]) : dirHandle(k, tree[k]); }
  };
}
function fileHandle(name, v) { return { kind: 'file', name, getFile: async () => fakeFile(name, v.bytes, v.mtime) }; }
const F = (bytes, mtime) => ({ __file: true, bytes: typeof bytes === 'string' ? new Uint8Array(Buffer.from(bytes)) : bytes, mtime: mtime || 1800000000 });
function replay(when, o) {
  o = o || {};
  const block = { dateTime: when, playerName: o.player || 'Player', playerID: 7, mapName: o.map || '05_prohorovka', mapDisplayName: 'Prokhorovka', gameplayID: 'ctf', battleType: 1,
    clientVersionFromXml: o.client || 'World of Tanks v.2.4.2.2 #1020', playerVehicle: 'ussr-R04_T-34', vehicles: { 1: { vehicleType: 'ussr:R04_T-34', team: 1, maxHealth: 900, name: o.player || 'Player' } } };
  const parts = [Buffer.from(JSON.stringify(block)), Buffer.from('[{"arenaUniqueID": ' + (o.arena || '1000') + ', "common": {"winnerTeam": 1}, "personal": {"a": {"team": 1, "damageDealt": ' + (o.damage || 1000) + ', "kills": 2}}}, {}]')];
  const head = Buffer.alloc(8); head.writeUInt32LE(0x11343212, 0); head.writeUInt32LE(parts.length, 4);
  return new Uint8Array(Buffer.concat([head].concat(...parts.map((p) => { const s = Buffer.alloc(4); s.writeUInt32LE(p.length, 0); return [s, p]; }), [Buffer.alloc(16)])));
}
function memStore() {
  const m = new Map();
  return { m, all: async () => Object.fromEntries(m), get: async (k) => m.get(k), put: async (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); }, del: async (k) => { m.delete(k); } };
}

(async function () {
  // the game folder: its replays (one named as the other folder's), the mod's catalogue and the replay limit's manifest
  // naming that name as kept, a Hits battle of its arena, the definitions
  const game = {
    'version.xml': F('<version> v.2.4.2.2 #1020 </version>'),
    replays: { 'same name.wotreplay': F(replay('01.12.2026 20:00:00', { damage: 111, arena: '1000' }), 1800000000), 'bh_20261202_game.wotreplay': F(replay('02.12.2026 20:00:00', { damage: 222, arena: '1001' }), 1800000100),
      bullba_hits: { 'kept in game.wotreplay': F(replay('03.12.2026 20:00:00', { damage: 333, arena: '1002' }), 1800000200) } },
    mods: { configs: { 'local.armor_inspector': {
      replay: { 'library.json': F(JSON.stringify({ battles: { '1000-aaaaaaaaaaaa': { file: 'same name.wotreplay', state: 'kept' }, '1003-bbbbbbbbbbbb': { file: 'bh_20261210_other.wotreplay', state: 'rolling' } } })) },
      battles: { '1000-aaaaaaaaaaaa.jsonl': F('{}\n'), '1003-bbbbbbbbbbbb.jsonl': F('{}\n') },
      data: { playback: { 'defs-5a09df5c.js': F('ArmorInspectorData.receive(["playback-defs:defs-5a09df5c",{"schema":{"client":"v.2.4.2.2 #1020"}}]);') } } } } }
  };
  // the other folder (the player's Downloads): a file of the same name but another battle, one named as the mod names
  // its own (bh_), one of the same arena as a Hits battle, a keep-folder name inside it, a damaged file, not a replay
  const other = {
    'same name.wotreplay': F(replay('10.12.2026 18:00:00', { damage: 999, arena: '5000', player: 'Friend' }), 1800500000),
    'bh_20261210_other.wotreplay': F(replay('11.12.2026 18:00:00', { damage: 888, arena: '1003' }), 1800500100),
    'older client.wotreplay': F(replay('12.12.2026 18:00:00', { damage: 777, arena: '5002', client: 'World of Tanks v.2.3.0.0 #900' }), 1800500200),
    bullba_hits: { 'inside.wotreplay': F(replay('13.12.2026 18:00:00', { arena: '5003' }), 1800500300) },
    'damaged.wotreplay': F('not a replay at all', 1800500400),
    'notes.txt': F('x')
  };
  // the mod's catalogue of the game folder names 'same name.wotreplay' at the other file's size and time: never taken for it
  const otherSame = other['same name.wotreplay'];
  const gameRd = GF.reader(dirHandle('game', game));
  const fake = { 'same name.wotreplay': { size: otherSame.bytes.length, mtime: otherSame.mtime, entry: { id: 'f-fromthemodcatalog', file: 'same name.wotreplay', size: otherSame.bytes.length, mtime: otherSame.mtime, map: 'x' }, roster: [] } };
  game.mods.configs['local.armor_inspector'].replay['files.json'] = F(JSON.stringify({ format: 3, files: fake }));

  // ---- withReplays: replays/ from the other folder, the rest from the game ----
  const otherRd = GF.withReplays(gameRd, dirHandle('Downloads', other));
  ok((await otherRd.text('version.xml')).includes('2.4.2.2'), 'the game\'s own files still read from the game folder');
  ok((await otherRd.list('replays')).includes('older client.wotreplay'), 'replays/ lists the other folder');
  ok(!(await otherRd.list('replays')).includes('bh_20261202_game.wotreplay'), 'the game\'s replays are not in it');
  ok((await otherRd.stat('replays/same name.wotreplay')).size === otherSame.bytes.length, 'a file of replays/ is the other folder\'s');
  ok(typeof otherRd.tagged('x').read === 'function' && otherRd.handle === gameRd.handle, 'tagged readers route the same; handle is the game folder\'s');

  // ---- the list switches between the two folders; their stores never meet ----
  const gameStore = memStore(), asideStore = memStore();
  const g = await RF.scan(gameRd, { store: gameStore, client: 'c' });
  const o = await RF.scan(otherRd, { store: asideStore, client: 'c', aside: true });
  const gNames = g.files.map((f) => f.file).sort(), oNames = o.files.map((f) => f.file).sort();
  ok(gNames.join() === 'bh_20261202_game.wotreplay,bullba_hits/kept in game.wotreplay,same name.wotreplay', 'the game\'s list: its replays and its keep folder', gNames);
  ok(oNames.join() === 'bh_20261210_other.wotreplay,older client.wotreplay,same name.wotreplay', 'the other list: its own replays only (no keep folder, no damaged file)', oNames);
  ok(o.aside === true && !g.aside, 'the other list says so (value.aside)');
  ok(o.broken.join() === 'damaged.wotreplay', 'the damaged file is the other list\'s broken one', o.broken);
  const gSame = g.files.find((f) => f.file === 'same name.wotreplay'), oSame = o.files.find((f) => f.file === 'same name.wotreplay');
  ok(gSame.id !== oSame.id, 'the same file name in both folders: two entries', [gSame.id, oSame.id]);
  ok(oSame.id !== 'f-fromthemodcatalog' && oSame.results.damageDealt === 999, 'the other file read itself, the mod\'s catalogue of the game folder not taken for it', oSame);
  ok(gameStore.m.size > 0 && [...gameStore.m.keys()].every((k) => !asideStore.m.has(k) || JSON.stringify(gameStore.m.get(k)) !== JSON.stringify(asideStore.m.get(k))), 'each folder its own store');
  ok(asideStore.m.get('f:same name.wotreplay').entry.id === oSame.id && gameStore.m.get('f:same name.wotreplay').entry.id === gSame.id, 'one name, two items: each in its folder\'s store', [...gameStore.m.keys()]);

  // ---- never touched by the replay limit or the keep mark ----
  ok(o.files.every((f) => f.aside && !f.kept && !f.mark && !f.battle), 'every other-folder entry: not kept, not marked, tied to no Hits battle', o.files.map((f) => [f.file, f.kept, f.mark, f.battle]));
  ok(gSame.kept && gSame.battle === '1000-aaaaaaaaaaaa', 'the game folder\'s file of that name keeps its keep and tie', gSame);
  ok(g.files.find((f) => f.file === 'bh_20261202_game.wotreplay').mark, 'the game\'s own bh_ file stays marked');

  // ---- the page's catalogues: one per folder; another folder chosen forgets only its own ----
  RF.forget();
  const cg = RF.shared(gameRd, { client: 'c', store: gameStore }), co = RF.shared(otherRd, { client: 'c', aside: true, store: asideStore });
  ok(cg !== co && RF.shared(null) === cg && RF.shared(null, { aside: true }) === co, 'two catalogues, each kept');
  await Promise.all([cg.full, co.full]);
  RF.forget('aside');
  ok(RF.shared(null) === cg && RF.shared(otherRd, { aside: true, store: asideStore }) !== co, 'forget(\'aside\') drops the other folder\'s alone');

  // ---- a dropped file: its id, as the list's; a damaged one in the player's words ----
  const dropped = await RF.fileEntry(otherRd, 'same name.wotreplay');
  ok(dropped.id === oSame.id, 'the dropped file opens under the list\'s id', dropped);
  const bad = await RF.fileEntry(otherRd, 'damaged.wotreplay');
  ok(!bad.id && /cannot be opened: it is not a World of Tanks replay, or the file is damaged/.test(bad.why) && !bad.unreadable, 'a damaged file says so', bad);
  const gone = await RF.fileEntry(otherRd, 'nowhere.wotreplay');
  ok(!gone.id && /no longer there/.test(gone.why), 'a missing file says so', gone);

  // ---- the battle file of an other-folder replay: read from there, its CRC kept in the other store ----
  const info = await RF.battleInfo(otherRd.tagged('file'), oSame.id, o, { client: 'v.2.4.2.2 #1020', store: asideStore });
  ok(!info.error && info.source.path === 'replays/same name.wotreplay', 'the battle file names the replay', info.error || info.source);
  ok(info.store === asideStore && !Object.keys(info).includes('store'), 'the info keeps its store, unseen by a worker\'s copy');
  const bytes = await RF.source(otherRd, info);
  ok(bytes.length === otherSame.bytes.length && info.source.crc === RF.crc32(otherSame.bytes), 'the source is the other folder\'s file');
  ok(asideStore.m.has('crc:replays/same name.wotreplay') && !gameStore.m.has('crc:replays/same name.wotreplay'), 'its CRC kept in the other store alone');
  const older = o.files.find((f) => f.file === 'older client.wotreplay');
  ok(RF.clientVersion(older.client) === '2.3.0.0#900', 'another client\'s replay carries its version (the list marks it as the game folder\'s are)', older.client);

  // ---- the program's side of the page (game-folder.js): a fake chrome.webview ----
  const posted = [], listeners = [], H = dirHandle('Downloads', other);
  globalThis.top = globalThis;
  globalThis.chrome = { webview: {
    postMessage(m) {
      posted.push(m);
      if (m.bullbaShell === 'replays') setTimeout(() => listeners.forEach((f) => f({ data: { bullbaReplays: 1, id: m.id, use: m.do === 'game' ? 'game' : 'other', path: 'C:\\Users\\p\\Downloads', name: 'Downloads', open: m.do === 'state' ? 'same name.wotreplay' : undefined }, additionalObjects: [H] })), 0);
    },
    postMessageWithAdditionalObjects(m, objs) { posted.push({ m, objs }); },
    addEventListener(t, f) { if (t === 'message') listeners.push(f); }
  } };
  const st = await GF.replays('state');
  ok(st && st.use === 'other' && st.handle === H && st.name === 'Downloads' && st.open === 'same name.wotreplay', 'state: the other folder, its handle, the dropped file', st && Object.assign({}, st, { handle: !!st.handle }));
  const sw = await GF.replays('game');
  ok(sw.use === 'game' && posted.some((m) => m.do === 'game'), 'the switch asks the program');
  let told = null; GF.onReplays((s) => { told = s; });
  listeners.forEach((f) => f({ data: { bullbaReplays: 1, id: 0, use: 'other', path: 'D:\\r', name: 'r', open: 'x.wotreplay' }, additionalObjects: [H] }));
  ok(told && told.open === 'x.wotreplay' && told.use === 'other', 'the program\'s own word (a drop on the icon) reaches the page', told && told.open);
  const file = { name: 'x.wotreplay' };
  ok(GF.dropFile(file) && posted.some((p) => p.m && p.m.bullbaShell === 'drop' && p.objs[0] === file), 'a file dropped on the window goes to the program as the browser\'s File');
  // the program's full screen (21.12): the button asks, the program's word is the state
  let fullSeen = null; GF.onFull((f) => { fullSeen = f; });
  ok(GF.toggleFull() && posted.some((m) => m.bullbaShell === 'full' && m.on === true), 'full screen asked of the program (on)');
  listeners.forEach((f) => f({ data: { bullbaWindow: 1, full: true } }));
  ok(GF.windowFull() === true && fullSeen === true, 'the program\'s word: full');
  GF.toggleFull();
  ok(posted.filter((m) => m.bullbaShell === 'full').pop().on === false, 'asked again: off');
  delete globalThis.chrome;
  ok(GF.toggleFull() === false, 'no program: the page uses the Fullscreen API itself');
  ok(await GF.replays('state') === null && GF.dropFile(file) === false, 'without the program: nothing asked');

  console.log('ok - replays of another folder: ' + checks + ' checks');
})().catch((e) => { console.error(e); process.exit(1); });
