/* The replays of the game's folder for Bullba Replays outside the game (17.12.2026, BACKLOG 111 / 131 part F2): the port of
   the mod's replay_files.py (the list) and playback.py Job (the battle file of one replay) over the game folder's reader
   (web/game-folder.js; the same reader in node). Nothing is written: the mod's header cache (CFG/replay/files.json) and
   battle files (data/playback/<id>.js) are not made here - the page computes what it needs and keeps the built battle in
   its own IndexedDB (battle-page.js).
     BullbaReplayFiles.scan(reader, o)        -> Promise<value>: replay_files.Scan's published view {format, client, files
                                                 newest first, broken}; o.client (the game's version text). The headers'
                                                 rosters ride on value.items (not enumerable): {id: {file, entry, roster}}
     BullbaReplayFiles.battleInfo(reader, id, files, o) -> Promise<info>: playback.Job's battle file (format 3) for a
                                                 replay file ('f-' id of `files`) or a battle of Bullba Hits (its record
                                                 in CFG/battles, its source as the mod keeps it), with `source.path` (the
                                                 game-folder path) instead of the mod's copy and `defsList` (every
                                                 definitions file of CFG/data/playback, the battle's own first) - the build
                                                 takes the one that leaves the fewest events undecoded
                                                 (PlaybackBattle.fittingDefs); a battle that cannot be played: {error}
     BullbaReplayFiles.source(reader, info)   -> Promise<Uint8Array>: the source's bytes (info.source.size / crc filled)
     BullbaReplayFiles.fileId(block, size), whenOf, rosterOf, ownVehicle, resultsOf, specialMode, sha1, crc32: the pure parts
   Classic script, no DOM: the page and node. */
(function (root) {
  'use strict';
  var MOD = 'mods/configs/local.armor_inspector', REPLAYS = 'replays', KEPT = 'bullba_hits', EXT = '.wotreplay', MARK = 'bh_';
  var REPLAY_MAGIC = 0x11343212, FORMAT = 1, PLAYBACK_FORMAT = 3, PREFIX = 'f-', SKIP = ['temp.wotreplay'];
  var HEAD_LINES = 400, SOURCE_EXT = '.src.js';
  var WHEN = /^(\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?/;
  // playback.py's words for a battle that cannot be played
  var W_NO_RECORD = 'This battle has no record of its own on this computer, so its map is unknown';
  var W_NO_MAP = 'The battle record does not name the map of this battle';
  var W_NO_STREAM = 'No replay file of this battle is in the game\'s replays folder';
  var W_REMOVED = 'The replay of this battle was removed: the replay limit keeps the replays of the last %d battles (Settings, Replay limit), and this battle is older';
  var W_NO_FILE = 'This replay file is no longer in the game\'s replays folder (it was moved, renamed or removed)';
  var W_NO_DEFS = 'No definitions of the game\'s data are in the Bullba Hits folder yet: open one replay in Bullba Replays in the game once';

  // ---- the special battle modes (replay_files.special_mode: the same tables) ------------------------------------------
  var STANDARD_BONUS = { 1: 1, 2: 1, 4: 1, 5: 1, 7: 1, 13: 1, 14: 1, 15: 1, 20: 1, 21: 1, 22: 1, 31: 1, 37: 1, 43: 1, 44: 1, 46: 1, 47: 1, 48: 1, 49: 1 };
  var STANDARD_GAMEPLAY = ['ctf', 'domination', 'assault', 'comp7'];
  var SPECIAL_NAMES = { 24: 'Grand Battle', 25: 'Grand Battle training', 27: 'Frontline', 28: 'Frontline training', 29: 'Steel Hunter', 30: 'Steel Hunter',
    34: 'Steel Hunter tournament', 35: 'Steel Hunter tournament', 100: 'Story mode', 104: 'Story mode' };
  var GAMEPLAY_NAMES = { ctf30x30: 'Grand Battle', domination30x30: 'Grand Battle', epic: 'Frontline', maps_training: 'Maps training', bootcamp: 'Boot camp' };
  function pyInt(v) {   // Python's int() of a JSON value, or null
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return v === true ? 1 : v === false ? 0 : null;
    if (typeof v === 'number') return isFinite(v) ? Math.trunc(v) : null;
    var s = String(v).trim();
    return /^[-+]?\d+$/.test(s) ? parseInt(s, 10) : null;
  }
  function specialMode(bonusType, gameplay) {
    var bonus = pyInt(bonusType);
    gameplay = gameplay ? String(gameplay) : null;
    var oddBonus = bonus !== null && !STANDARD_BONUS[bonus], oddGameplay = gameplay !== null && STANDARD_GAMEPLAY.indexOf(gameplay) < 0;
    if (!oddBonus && !oddGameplay) return null;
    var name = SPECIAL_NAMES[bonus] || GAMEPLAY_NAMES[gameplay] || (oddBonus ? 'battle type ' + bonus : 'gameplay ' + gameplay);
    return { name: name, bonusType: bonus, gameplay: gameplay };
  }

  // ---- hashes ----------------------------------------------------------------------------------------------------------
  function utf8(s) { return new TextEncoder().encode(s); }
  function sha1(bytes) {
    var n = bytes.length, words = ((n + 8 >> 6) + 1) * 16, w = new Int32Array(words), i;
    for (i = 0; i < n; i++) w[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
    w[n >> 2] |= 0x80 << (24 - (n & 3) * 8);
    w[words - 1] = n * 8; w[words - 2] = Math.floor(n / 0x20000000);
    var h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0, x = new Int32Array(80);
    for (var b = 0; b < words; b += 16) {
      for (i = 0; i < 16; i++) x[i] = w[b + i];
      for (i = 16; i < 80; i++) { var t = x[i - 3] ^ x[i - 8] ^ x[i - 14] ^ x[i - 16]; x[i] = t << 1 | t >>> 31; }
      var a = h0, bb = h1, c = h2, d = h3, e = h4;
      for (i = 0; i < 80; i++) {
        var f = i < 20 ? (bb & c | ~bb & d) + 0x5a827999 : i < 40 ? (bb ^ c ^ d) + 0x6ed9eba1 : i < 60 ? (bb & c | bb & d | c & d) - 0x70e44324 : (bb ^ c ^ d) - 0x359d3e2a;
        var tmp = (a << 5 | a >>> 27) + f + e + x[i] | 0;
        e = d; d = c; c = bb << 30 | bb >>> 2; bb = a; a = tmp;
      }
      h0 = h0 + a | 0; h1 = h1 + bb | 0; h2 = h2 + c | 0; h3 = h3 + d | 0; h4 = h4 + e | 0;
    }
    return [h0, h1, h2, h3, h4].map(function (v) { return ('00000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
  }
  var CRC = null;
  function crc32(bytes) {
    if (!CRC) { CRC = new Int32Array(256); for (var k = 0; k < 256; k++) { var c = k; for (var j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; CRC[k] = c; } }
    var r = -1;
    for (var i = 0; i < bytes.length; i++) r = CRC[(r ^ bytes[i]) & 255] ^ r >>> 8;
    return (r ^ -1) >>> 0;
  }

  // ---- one file's header (replay_files: the pure parts) ---------------------------------------------------------------
  function text(v) { return v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v); }
  function fileId(block, size) {
    var key = ['dateTime', 'playerName', 'playerID', 'mapName', 'gameplayID'].map(function (k) { return text(block[k]); }).join('|') + '|' + Math.trunc(size);
    return PREFIX + sha1(utf8(key)).slice(0, 16);
  }
  function two(v) { return ('0' + v).slice(-2); }
  function whenOf(block) {
    var m = WHEN.exec(String(block.dateTime || ''));
    return m ? m[3] + '-' + two(+m[2]) + '-' + two(+m[1]) + ' ' + two(+m[4]) + ':' + m[5] + ':' + two(+(m[6] || 0)) : null;
  }
  function nul(v) { return v === undefined ? null : v; }
  function rosterOf(block) {
    var out = [], vs = block.vehicles && typeof block.vehicles === 'object' && !Array.isArray(block.vehicles) ? block.vehicles : {};
    Object.keys(vs).sort().forEach(function (key) {
      var row = vs[key];
      if (Array.isArray(row)) row = row.length && row[0] && typeof row[0] === 'object' && !Array.isArray(row[0]) ? row[0] : {};
      if (!row || typeof row !== 'object' || Array.isArray(row)) return;
      var vid = pyInt(key);
      if (vid === null) return;
      out.push({ id: vid, type: nul(row.vehicleType), team: nul(row.team), maxHealth: nul(row.maxHealth), player: nul(row.fakeName || row.name || null) });
    });
    return out;
  }
  function ownVehicle(block) {
    var name = block.playerName, rows = rosterOf(block);
    for (var i = 0; i < rows.length; i++) if (name && rows[i].player === name) return [rows[i].id, rows[i].type];
    return [null, null];
  }
  function isInt(v) { return typeof v === 'number' && Math.floor(v) === v; }
  function resultsOf(block) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) return null;
    var common = block.common && typeof block.common === 'object' ? block.common : {}, out = {};
    ['winnerTeam', 'guiType'].forEach(function (k) { if (isInt(common[k])) out[k] = common[k]; });
    var personal = block.personal && typeof block.personal === 'object' ? block.personal : {};
    var rows = Object.keys(personal).map(function (k) { return personal[k]; });
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (row && typeof row === 'object' && 'damageDealt' in row) {
        [['team', 'team'], ['brPosInBattle', 'place'], ['damageDealt', 'damageDealt'], ['kills', 'kills']].forEach(function (p) { if (isInt(row[p[0]])) out[p[1]] = row[p[0]]; });
        break;
      }
    }
    var teams = {}, players = block.players && typeof block.players === 'object' ? block.players : {}, any = false;
    Object.keys(players).forEach(function (k) { var t = players[k] && players[k].team; if (isInt(t)) { teams[String(t)] = (teams[String(t)] || 0) + 1; any = true; } });
    if (any) out.teams = teams;
    return out;
  }
  function marked(file) { var n = String(file || '').split('/').pop().toLowerCase(); return n.indexOf(MARK) === 0 && n.slice(-EXT.length) === EXT; }

  // ---- the file's blocks (replay_library.first_block, replay_files.results_block) -------------------------------------
  function u32(b, at) { return (b[at] | b[at + 1] << 8 | b[at + 2] << 16) + b[at + 3] * 16777216; }
  function json(bytes) { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  async function firstBlock(rd, path) {
    try {
      var h = await rd.read(path, 0, 12);
      if (h.length < 12 || u32(h, 0) !== REPLAY_MAGIC || u32(h, 4) < 1) return {};
      var size = u32(h, 8);
      if (size > (1 << 20)) return {};
      var v = json(await rd.read(path, 12, size));
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (e) { return {}; }
  }
  async function resultsBlock(rd, path) {
    try {
      var h = await rd.read(path, 0, 12);
      if (h.length < 12 || u32(h, 0) !== REPLAY_MAGIC || u32(h, 4) < 2) return null;
      var at = 12 + u32(h, 8), s = await rd.read(path, at, 4), size = u32(s, 0);
      if (s.length < 4 || size > (16 << 20)) return null;
      var raw = await rd.read(path, at + 4, size), v = json(raw);
      if (!(Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object' && !Array.isArray(v[0]))) return null;
      // an arena's id passes 2^53 (2307553748021318575): JSON.parse rounds it, so its digits are taken from the text
      var m = /"arenaUniqueID"\s*:\s*(\d+)\s*[,}]/.exec(latin1(raw));
      if (m && typeof v[0].arenaUniqueID === 'number') v[0].arenaUniqueID = m[1];
      return v[0];
    } catch (e) { return null; }
  }
  function latin1(b) { var s = ''; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; }
  function resultsArena(block) {
    var a = block && typeof block === 'object' ? block.arenaUniqueID : null;
    if (typeof a === 'string' && /^\d+$/.test(a)) return a.replace(/^0+(?=\d)/, '');   // str(int(a)), every digit kept
    var n = pyInt(a);
    return a === null || a === undefined || n === null ? null : String(n);
  }
  /* (entry, roster) or (null, why): replay_files.entry_of */
  async function entryOf(rd, path, rel, size, mtime) {
    var block = await firstBlock(rd, path);
    if (!Object.keys(block).length) return [null, 'no readable first JSON block'];
    if (!block.mapName) return [null, 'the header names no map'];
    var own = ownVehicle(block), results = await resultsBlock(rd, path), roster = rosterOf(block);
    var entry = { id: fileId(block, size), file: rel, kept: rel.split('/')[0] === KEPT, size: size, mtime: mtime,
      arena: results !== null ? resultsArena(results) : null, when: whenOf(block), map: nul(block.mapName), mapTitle: nul(block.mapDisplayName),
      gameplay: nul(block.gameplayID), battleType: nul(block.battleType), player: nul(block.playerName),
      vehicle: own[1] || (String(block.playerVehicle || '').replace('-', ':') || null), playerVehicleId: own[0],
      client: nul(block.clientVersionFromXml || block.clientVersionFromExe || null), vehicles: roster.length, dateTime: nul(block.dateTime) };
    if (results !== null) entry.results = resultsOf(results);
    return [entry, roster];
  }

  // ---- the list (replay_files.Scan) ------------------------------------------------------------------------------------
  async function listing(rd) {
    var out = [];
    for (var sub of ['', KEPT]) {
      var folder = sub ? REPLAYS + '/' + sub : REPLAYS, names;
      try { names = await rd.list(folder); } catch (e) { continue; }
      for (var name of names) {
        if (name.toLowerCase().slice(-EXT.length) !== EXT || (!sub && SKIP.indexOf(name.toLowerCase()) >= 0)) continue;
        var st = await rd.stat(folder + '/' + name).catch(function () { return null; });
        if (!st || st.dir) continue;
        out.push([sub ? sub + '/' + name : name, folder + '/' + name, st.size, st.mtime]);
      }
    }
    return out;
  }
  async function dataJson(rd, path) {   // a JSON file of the mod's folder, or null
    try { return JSON.parse(await rd.text(MOD + '/' + path)); } catch (e) { return null; }
  }
  /* ({basename: Hits battle}, {basename kept}) of the replay limit's manifest (Scan.battles_of) */
  function battlesOf(library, records) {
    var out = {}, kept = {};
    var battles = library && library.battles && typeof library.battles === 'object' ? library.battles : {};
    Object.keys(battles).forEach(function (battle) {
      var item = battles[battle] || {}, name = String(item.file || '').split(/[\\/]/).pop().toLowerCase();
      if (!name) return;
      if (item.state === 'kept') kept[name] = true;
      if (records.has(battle)) out[name] = battle;
    });
    return [out, kept];
  }
  async function recordNames(rd) {   // the battles Bullba Hits has a record of: CFG/battles/<id>.jsonl
    var names = await rd.list(MOD + '/battles').catch(function () { return []; });
    return new Set(names.filter(function (n) { return /\.jsonl$/.test(n); }).map(function (n) { return n.slice(0, -6); }).sort());
  }
  async function scan(rd, o) {
    o = o || {};
    var files = {}, broken = [], list = await listing(rd);
    for (var i = 0; i < list.length; i++) {
      var rel = list[i][0], got = await entryOf(rd, list[i][1], rel, list[i][2], list[i][3]);
      if (got[0] === null) { files[rel] = { size: list[i][2], mtime: list[i][3], broken: got[1] }; broken.push(rel); }
      else files[rel] = { size: list[i][2], mtime: list[i][3], entry: got[0], roster: got[1] };
    }
    var records = await recordNames(rd), tk = battlesOf(await dataJson(rd, 'replay/library.json'), records), tied = tk[0], kept = tk[1];
    var arenas = {};
    Array.from(records).forEach(function (battle) { var a = battle.split('-')[0]; if (/^\d+$/.test(a)) arenas[a] = battle; });
    var chosen = {}, items = {};
    Object.keys(files).forEach(function (rel) {
      var item = files[rel], e0 = item.entry;
      if (!e0) return;
      var base = rel.split('/').pop().toLowerCase();
      var entry = Object.assign({}, e0, { kept: rel.split('/')[0] === KEPT || !!kept[base], file: rel, mark: marked(rel) });
      delete entry.arena;
      if (!(base in tied) && e0.arena in arenas) tied[base] = arenas[e0.arena];
      var special = specialMode(entry.battleType, entry.gameplay);
      if (special) entry.special = special; else delete entry.special;
      if (tied[base]) entry.battle = tied[base]; else delete entry.battle;
      var have = chosen[entry.id];
      if (!have || newer(entry, have, rel)) {
        if (have && have.battle && !entry.battle) entry.battle = have.battle;
        chosen[entry.id] = entry; items[entry.id] = { file: rel, entry: entry, roster: item.roster };
      } else if (entry.battle && !have.battle) have.battle = entry.battle;
    });
    var listed = Object.keys(chosen).map(function (k) { return chosen[k]; }).sort(function (a, b) {
      var ka = a.when || '', kb = b.when || '';
      return ka < kb ? 1 : ka > kb ? -1 : b.mtime - a.mtime;
    });
    var value = { format: FORMAT, client: o.client || null, files: listed, broken: broken.sort() };
    Object.defineProperty(value, 'items', { value: items, enumerable: false });
    return value;
  }
  // Python's tuple order (kept, mtime, rel): False < True, then numbers, then the name
  function newer(e, h, rel) {
    if (e.kept !== h.kept) return e.kept;
    if (e.mtime !== h.mtime) return e.mtime > h.mtime;
    return rel > h.file;
  }

  // ---- one battle's file (playback.Job) --------------------------------------------------------------------------------
  function vehicleId(type) { return String(type).replace(':', '-').replace(/[^-A-Za-z0-9_]/g, '_'); }
  function dataValue(textOf) {   // ArmorInspectorData.receive([key, value]); -> value
    return JSON.parse(textOf.slice(textOf.indexOf('(') + 1, textOf.lastIndexOf(')')))[1];
  }
  async function dataFile(rd, path) { try { return dataValue(await rd.text(MOD + '/' + path)); } catch (e) { return null; } }
  async function vehicleFiles(rd) {
    var out = {};
    for (var p of [['hits', 'data/vehicles'], ['viewer', 'data/playback/vehicles']]) {
      var names = await rd.list(MOD + '/' + p[1]).catch(function () { return []; });
      out[p[0]] = names.filter(function (n) { return /\.js$/.test(n) && n.slice(-SOURCE_EXT.length) !== SOURCE_EXT; }).map(function (n) { return n.slice(0, -3); }).sort();
    }
    return out;
  }
  /* (battle record, first roster record) of CFG/battles/<id>.jsonl (Job.head) */
  async function head(rd, id) {
    var path = MOD + '/battles/' + id + '.jsonl', st = await rd.stat(path);
    if (!st || st.dir) throw unplayable(W_NO_RECORD);
    var battle = null, roster = null, at = 0, rest = '', lines = 0, td = new TextDecoder('utf-8');
    while (at < st.size && lines < HEAD_LINES && !(battle && roster)) {
      var chunk = await rd.read(path, at, Math.min(1 << 20, st.size - at)); at += chunk.length;
      var parts = (rest + td.decode(chunk, { stream: at < st.size })).split('\n');
      rest = at < st.size ? parts.pop() : '';
      for (var i = 0; i < parts.length && lines < HEAD_LINES; i++, lines++) {
        var r; try { r = JSON.parse(parts[i]); } catch (e) { continue; }
        if (r && r.type === 'battle' && !battle) battle = r; else if (r && r.type === 'roster' && !roster) roster = r;
        if (battle && roster) break;
      }
      if (!chunk.length) break;
    }
    if (!battle) throw unplayable(W_NO_RECORD);
    return [battle, roster || {}];
  }
  function unplayable(why) { var e = new Error(why); e.unplayable = true; return e; }
  /* the source of a Bullba Hits battle (Job.source): its kept stream, its raw copy, else its replay file - the limit's
     manifest's (Library.file_of: where its state says), else the list's file tied to it */
  async function sourceOf(rd, id, files) {
    var z = MOD + '/replay/' + id + '.stream.z', raw = MOD + '/battles/' + id + '.wotstream';
    if (await rd.stat(z)) return ['zlib', z];
    if (await rd.stat(raw)) return ['raw', raw];
    var lib = await dataJson(rd, 'replay/library.json') || {}, entry = (lib.battles || {})[id], gone = (lib.removed || {})[id] || {};
    if (entry && entry.file) {
      var p = (entry.folder === KEPT ? REPLAYS + '/' + KEPT + '/' : REPLAYS + '/') + entry.file;
      if (await rd.stat(p) && (entry.state !== 'rolling' || marked(entry.file))) return ['wotreplay', p];
    }
    if (gone.why === 'limit') throw unplayable(W_REMOVED.replace('%d', lib.limit || 100));
    var tied = (files && files.files || []).filter(function (f) { return f.battle === id; })[0];
    if (tied) return ['wotreplay', REPLAYS + '/' + tied.file];
    throw unplayable(W_NO_STREAM);
  }
  /* playback.part_boxes: the client's own part boxes stored with this battle's records (CFG/replay/<id>.records.z) */
  async function partBoxes(rd, id, inflate) {
    var out = {}, path = MOD + '/replay/' + id + '.records.z';
    if (!await rd.stat(path)) return out;
    var statics;
    try { statics = JSON.parse(new TextDecoder().decode(await inflate(await rd.read(path)))).statics; } catch (e) { return out; }
    var stack = [statics];
    while (stack.length) {
      var o = stack.pop();
      if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) stack.push(o[i]); continue; }
      if (!o || typeof o !== 'object') continue;
      if (o.bounds && typeof o.resource === 'string') {
        var b = null;
        try { b = [].concat(Array.from(o.bounds[0]), Array.from(o.bounds[1])).map(function (x) { if (typeof x === 'number') return x; if (typeof x === 'string' && x.trim() && !isNaN(+x)) return +x; throw 0; }); } catch (e) { continue; }
        if (b.length === 6 && [0, 1, 2].every(function (j) { return b[3 + j] - b[j] > 1e-6; }) && !(o.resource in out)) out[o.resource] = b;
        continue;
      }
      Object.keys(o).forEach(function (k) { stack.push(o[k]); });
    }
    return out;
  }
  /* Job.model_boxes_steps without the running client: a static part's clientBox from the roster's vehicle files */
  async function modelBoxes(rd, roster, boxes) {
    var kinds = Array.from(new Set(roster.filter(function (r) { return r && typeof r.type === 'string' && r.type.indexOf(':') >= 0; }).map(function (r) { return r.type; }))).sort();
    for (var kind of kinds) {
      var doc = (await dataFile(rd, 'data/vehicles/' + vehicleId(kind) + '.js')) || (await dataFile(rd, 'data/playback/vehicles/' + vehicleId(kind) + '.js'));
      if (!doc || typeof doc !== 'object') continue;
      (doc.parts || []).forEach(function (part) {
        if (!part || typeof part !== 'object' || !isInt(part.id) || part.id < 0 || part.prefab || !part.resource || part.resource in boxes) return;
        if (part.clientBox) boxes[part.resource] = part.clientBox.map(Number);
      });
    }
  }
  async function defsList(rd, own) {
    var names = await rd.list(MOD + '/data/playback').catch(function () { return []; }), out = [];
    for (var n of names) {
      if (!/^defs-[0-9a-f]{8}\.js$/.test(n)) continue;
      var st = await rd.stat(MOD + '/data/playback/' + n);
      out.push({ name: n.slice(0, -3), path: MOD + '/data/playback/' + n, made: st ? st.mtime : 0 });
    }
    // the battle's own first (the mod made its battle file with it), then the newest
    out.sort(function (a, b) { return (b.name === own) - (a.name === own) || b.made - a.made || (a.name < b.name ? -1 : 1); });
    return out;
  }
  function clientVersion(s) { var m = /(\d+(?:\.\d+)+)\s*#\s*(\d+)/.exec(String(s || '')); return m ? m[1] + '#' + m[2] : null; }
  async function battleInfo(rd, id, files, o) {
    o = o || {};
    var inflate = o.inflate || function (b) { return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(function (a) { return new Uint8Array(a); }); };
    try {
      var record, roster, kind, path, replayClient = null, made = await dataFile(rd, 'data/playback/' + id + '.js');
      if (id.indexOf(PREFIX) === 0) {
        var item = files && files.items && files.items[id];
        if (!item || !await rd.stat(REPLAYS + '/' + item.file)) throw unplayable(W_NO_FILE);
        var e = item.entry;
        record = { mode: { geometryName: e.map, gameplayName: e.gameplay, bonusType: e.battleType }, map: e.mapTitle, startedAt: null, playerVehicleId: e.playerVehicleId };
        roster = { vehicles: item.roster || [] };
        kind = 'wotreplay'; path = REPLAYS + '/' + item.file; replayClient = e.client;
      } else {
        var h = await head(rd, id); record = h[0]; roster = h[1];
        var s = await sourceOf(rd, id, files); kind = s[0]; path = s[1];
        var tiedFile = (files && files.files || []).filter(function (f) { return f.battle === id; })[0];
        replayClient = record.clientVersion || (tiedFile && tiedFile.client) || null;
      }
      var mode = record.mode || {}, arena = mode.geometryName, gameplay = mode.gameplayName;
      // 17.12 (unlike playback.py, which refuses it): a record of an early recorder names no map (0.7.19: its title only);
      // the replay file tied to the battle names it in its header - that file's entry gives the map, mode and title
      var te = !arena || !gameplay ? files && files.items && (files.files || []).filter(function (f) { return f.battle === id; }).map(function (f) { return files.items[f.id]; })[0] : null;
      if (te && te.entry && te.entry.map && te.entry.gameplay) {
        mode = { geometryName: te.entry.map, gameplayName: te.entry.gameplay, bonusType: te.entry.battleType };
        arena = mode.geometryName; gameplay = mode.gameplayName;
        if (!record.map) record.map = te.entry.mapTitle;
        if (record.playerVehicleId == null) record.playerVehicleId = te.entry.playerVehicleId;
        if (!(roster.vehicles || []).length) roster = { vehicles: te.roster || [] };
      }
      if (!arena || !gameplay) throw unplayable(W_NO_MAP);
      // the part boxes: the mod's battle file holds them when it made one (the running client's own boxes for every part),
      // else the battle's stored ones and the vehicle files' clientBox
      var boxes = made && made.boxes && typeof made.boxes === 'object' ? made.boxes : await partBoxes(rd, id, inflate);
      if (!(made && made.boxes)) await modelBoxes(rd, roster.vehicles || [], boxes);
      var defs = await defsList(rd, made && made.defs);
      if (!defs.length) throw unplayable(W_NO_DEFS);
      var meta = { map: arena, gameplay: gameplay, mapTitle: nul(record.map), startedAt: nul(record.startedAt), playerVehicleId: nul(record.playerVehicleId),
        client: o.client || null };
      var special = specialMode(mode.bonusType, gameplay);
      if (special) meta.special = special;
      var vehicles = (roster.vehicles || []).filter(function (r) { return r && r.id !== null && r.id !== undefined; }).map(function (r) {
        return { id: r.id, type: nul(r.type), team: nul(r.team), maxHealth: nul(r.maxHealth), player: nul(r.player) };
      });
      // the definitions: the client's version the replay was written by picks among them first (clientVersion of both)
      var want = clientVersion(replayClient);
      return { format: PLAYBACK_FORMAT, id: id, defs: null, defsList: defs, defsVersion: want, sight: null,
        source: { file: id + SOURCE_EXT, kind: kind, path: path, size: null, crc: null }, record: meta, roster: vehicles, boxes: boxes,
        vehicleFiles: await vehicleFiles(rd), made: { page: true } };
    } catch (err) {
      if (err && err.unplayable) return { format: PLAYBACK_FORMAT, error: err.message, id: id };
      throw err;
    }
  }
  /* the source's bytes; info.source.size / crc (the built battle's IndexedDB key, battle-page.js) filled */
  async function source(rd, info) {
    var b = await rd.read(info.source.path);
    info.source.size = b.length; info.source.crc = crc32(b);
    return b;
  }
  /* the definitions files of info.defsList read (their values), the battle's client's first */
  async function definitions(rd, info) {
    var out = [];
    for (var d of info.defsList || []) {
      var v = await dataFile(rd, d.path.slice(MOD.length + 1));
      if (v && v.schema) out.push({ name: d.name, value: v, client: clientVersion(v.schema.client) });
    }
    var want = info.defsVersion;
    if (want) out.sort(function (a, b) { return (b.client === want) - (a.client === want); });
    return out;
  }

  var api = { scan: scan, battleInfo: battleInfo, source: source, definitions: definitions, fileId: fileId, whenOf: whenOf, rosterOf: rosterOf,
    ownVehicle: ownVehicle, resultsOf: resultsOf, specialMode: specialMode, entryOf: entryOf, firstBlock: firstBlock, resultsBlock: resultsBlock,
    sha1: sha1, crc32: crc32, clientVersion: clientVersion, vehicleId: vehicleId, dataValue: dataValue, MOD: MOD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaReplayFiles = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
