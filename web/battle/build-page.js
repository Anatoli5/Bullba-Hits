/* Bullba Hits' battles that the mod has not published, built by the page from their replays (17.12.2026, BACKLOG 131 part
   F1): the page side of web/battle/build.js, as web/playback/battle-page.js is the replay player's. A battle the mod
   published is read from its file as always (local-data.js); this is asked only for one it did not.
     BullbaBuiltBattle.obtain(id, o) -> Promise<battle | null>   o: {progress(text)}
       1. the replay: outside the game the game folder the player gave (web/game-folder.js, the stored handle only - no
          prompt here) and its replay file (web/playback/replay-files.js battleInfo / source: a replay file 'f-...' or a
          Hits battle's own replay); in the game the replay files the mod wrote for Replays (data/playback/<id>.js and its
          source). Neither there: null (the caller says the battle is not found, as before);
       2. IndexedDB 'bullba-hits-built' holds the battle under its id with the same source (size, CRC) and builder format
          (BattleBuild.FORMAT, the names table's client): it is the result, nothing else is read;
       3. else a worker (BullbaGameFolder.worker, the one starter of the pages' workers) builds it - the vehicles' data
          from the game folder (web/battle/vehicles.js) when the folder is there - keeps it in IndexedDB and returns it.
     BullbaBuiltBattle.list(index) -> Promise<[summary]>: outside the game, the game folder's replays the index lacks, as
       battle list rows {id, map, startedAt, vehicle, gameplay, battleType, results, fromReplay: true}; [] without a
       folder. The replay list is the page's one catalogue (replay-files.js shared), shared with Replays.
     BullbaBuiltBattle.ask() -> Promise<bool>: outside the game, the game folder asked for with the one panel (once a
       visit); true when it was allowed through it (app.js askFolder then reads the list again).
   The battle is the expanded one Hits reads (BattleAssemble's shape, 'source' 'replay', 'builtBy' {page, defs}). */
(function () {
  'use strict';
  var DB = 'bullba-hits-built', STORE = 'battles';
  var here = (document.currentScript && document.currentScript.src || location.href).replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  // the worker's scripts, in load order (relative to web/battle/)
  var SCRIPTS = ['../ballistics.js', '../shot-context.js', '../playback/decoder.js', '../playback/battle.js', '../playback/mapbuild.js',
    '../playback/mapbuild9.js', '../game-folder.js', 'records.js', 'aim-other.js', 'scene.js', 'assemble.js', 'names.js', 'vehicles.js', 'build.js'];
  function game() { return !!(window.BullbaHost && window.BullbaHost.game); }
  function idb() {
    return new Promise(function (ok, fail) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); };
    });
  }
  function get(db, key) {
    return new Promise(function (ok, fail) {
      var r = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); };
    });
  }
  function workerMain() {
    var DB = 'bullba-hits-built', STORE = 'battles', got = {};
    self.ArmorInspectorData = { receive: function (pair) { got[pair[0]] = pair[1]; } };
    function data(url, key) {
      try { importScripts(url); } catch (e) { var err = new Error('cannot read ' + url); err.missing = true; throw err; }
      if (!(key in got)) { var err2 = new Error('not a data file: ' + url); err2.missing = true; throw err2; }
      var v = got[key]; delete got[key]; return v;
    }
    self.onmessage = async function (e) {
      var d = e.data;
      try {
        importScripts.apply(null, d.scripts);
        var source, defs;
        if (d.bytes) { source = { kind: d.kind, bytes: new Uint8Array(d.bytes) }; defs = d.defsList; }
        else {   // in the game: the replay files the mod wrote for Replays
          var info = d.info, src = data(d.dataBase + 'playback/' + info.source.file, 'playback-source:' + info.id);
          defs = [{ name: info.defs, value: data(d.dataBase + 'playback/' + info.defs + '.js', 'playback-defs:' + info.defs) }];
          source = { kind: info.source.kind, bytes: PlaybackBattle.unb64(src), header: null };
        }
        var rd = d.handle ? BullbaGameFolder.reader(d.handle) : null;
        var vehicles = rd && self.BattleVehicles && typeof BattleVehicles.load === 'function' ? function (compacts, about) {
          return BattleVehicles.load(rd, compacts, { client: d.clientVersion || about.clientVersion, battle: d.id });
        } : null;
        var r = await BattleBuild.build(source, { id: d.id, defs: defs, clientVersion: d.clientVersion || null, replayClient: d.replayClient || null, recorderVersion: d.recorderVersion || null,
          names: BattleNames.names(), vehicles: vehicles, progress: function (text) { self.postMessage({ progress: text }); } });
        var db = await new Promise(function (ok, fail) { var q = indexedDB.open(DB, 1); q.onupgradeneeded = function () { q.result.createObjectStore(STORE); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { fail(q.error); }; });
        await new Promise(function (ok, fail) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put({ sig: d.sig, battle: r.battle }, d.id);
          tx.oncomplete = ok; tx.onerror = function () { fail(tx.error); };
        });
        self.postMessage({ battle: r.battle });
      } catch (err) { self.postMessage({ error: String(err && err.message || err), stack: String(err && err.stack || ''), missing: !!(err && err.missing) }); }
    };
  }
  // 18.12 (BACKLOG 189): the replay list is the page's one catalogue (replay-files.js shared: the mod's saved catalogue
  // and the browser's store against one listing; Replays on the same page shares it). `id`: the list that names that
  // battle is enough (the known files' list when it does), else the full one
  var client = null;
  function folder(id) {
    if (game() || !window.BullbaGameFolder || !window.BullbaReplayFiles) return Promise.resolve(null);
    return BullbaGameFolder.stored().then(function (rd) {
      if (!rd) return null;
      if (!client) client = rd.text('version.xml').catch(function () { return null; });
      return client.then(function (c) {
        var cat = BullbaReplayFiles.shared(rd, { client: c });
        return (id ? BullbaReplayFiles.naming(cat, id) : cat.full).then(function (value) { return { reader: rd, value: value, client: c }; });
      });
    }, function () { return null; });
  }
  // the replay files the mod wrote for Replays in the game: data/playback/<id>.js (its record and source), or null
  function modInfo(id) {
    return window.ArmorInspectorData.playback(id).then(function (value) { return value && !value.error && value.source ? value : null; },
      function () { return null; });
  }
  function signature(size, crc) {
    // not the installed client: a battle built while its own client was installed stays exact after an update
    return [size, crc, BattleBuild.FORMAT].join(':');
  }
  var running = Object.create(null);
  function obtain(id, o) {
    if (running[id]) return running[id];
    var p = running[id] = build(id, o || {});
    var done = function () { delete running[id]; };
    p.then(done, done);
    return p;
  }
  async function build(id, o) {
    var progress = typeof o.progress === 'function' ? o.progress : function () {};
    var msg = { id: id, scripts: SCRIPTS.map(function (s) { return new URL(s, here).href; }), dataBase: new URL('../../data/', here).href,
      recorderVersion: document.documentElement.getAttribute('data-version') || null }, transfer = [], files = null, sig;
    var place = await folder(id);
    if (place) {
      // the scan object itself (its files and, not enumerable, the rosters by id): battleInfo finds a replay file's
      // entry there (18.12: it was given the files' array, so a replay file with no Hits battle was never found)
      var info = await BullbaReplayFiles.battleInfo(place.reader.tagged('file'), id, place.value, {});
      if (!info || info.error || !info.source) return null;
      // the source's size and CRC known from an earlier reading of the same file (its size and time unchanged): a stored
      // battle needs no reading of the replay
      if (info.source.known) {
        var hit = await get(await idb(), id);
        if (hit && hit.sig === signature(info.source.size, info.source.crc)) return hit.battle;
      }
      var bytes = await BullbaReplayFiles.source(place.reader.tagged('playback'), info);
      sig = signature(info.source.size, info.source.crc);
      var cached = await get(await idb(), id);
      if (cached && cached.sig === sig) return cached.battle;
      progress('Building the battle from its replay...');
      msg.kind = info.source.kind; msg.bytes = bytes.buffer; transfer.push(bytes.buffer);
      msg.defsList = (await BullbaReplayFiles.definitions(place.reader, info)).map(function (x) { return { name: x.name, value: x.value }; });
      msg.handle = place.reader.handle; msg.clientVersion = place.client || null; msg.replayClient = info.defsVersion || null;
      files = await BullbaGameFolder.scripts(place.reader, msg.scripts);
    } else if (game()) {
      var mine = await modInfo(id);
      if (!mine) return null;
      sig = signature(mine.source.size, mine.source.crc);
      var kept = await get(await idb(), id);
      if (kept && kept.sig === sig) return kept.battle;
      progress('Building the battle from its replay...');
      msg.info = mine;
    } else return null;
    msg.sig = sig;
    var w = window.BullbaGameFolder ? BullbaGameFolder.worker(workerMain, files) : null;
    if (!w) return null;
    try {
      return await new Promise(function (ok, fail) {
        w.onmessage = function (e) {
          var r = e.data;
          if (r.progress) { progress(r.progress); return; }
          if (r.error) { var err = new Error(r.error); err.missing = r.missing; err.workerStack = r.stack; fail(err); return; }
          // 18.12: the definitions that fitted, kept for this source (replay-files.js fitted; Replays reads the same)
          if (place && info && !info.defsFitted && r.battle && r.battle.builtBy && r.battle.builtBy.defs) BullbaReplayFiles.fitted(info, r.battle.builtBy.defs);
          ok(r.battle);
        };
        w.onerror = function (e) { fail(new Error('battle builder: ' + (e.message || e))); };
        w.postMessage(msg, transfer);
      });
    } finally { w.stop(); }
  }
  // "16.12.2026 21:46:21" / "2026-12-16 21:46:21" -> epoch seconds of this computer's time zone (records.js startedAt)
  function epoch(text) {
    var m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(String(text || '')), y, mo, d;
    if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else { m = /^(\d{4})-(\d{1,2})-(\d{1,2}) (\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(String(text || '')); if (!m) return null; y = +m[1]; mo = +m[2]; d = +m[3]; }
    return new Date(y, mo - 1, d, +m[4], +m[5], +(m[6] || 0)).getTime() / 1000;
  }
  // 18.12 (the owner's case on 1.60: Hits from its desktop icon, the last battle only in a replay, nothing asked): outside
  // the game Hits asks for the game folder as Replays does - the one panel (game-folder.js open, in Hits' name, with a
  // "Not now") - once a visit, without holding the page (the mod's battles are listed meanwhile). true: allowed now through
  // the panel (the caller reads the list again); false: in the game, no such browser, already allowed (the first list had
  // the replays), dismissed.
  var asked = null;
  function ask() {
    if (asked) return asked;
    if (game() || !window.BullbaGameFolder || !window.BullbaReplayFiles || !BullbaGameFolder.supported || !BullbaGameFolder.supported()) return (asked = Promise.resolve(false));
    return (asked = BullbaGameFolder.stored().then(function (rd) {
      if (rd) return false;
      return BullbaGameFolder.open({ parent: document.body, what: 'Bullba Hits', reads: 'the replays', later: true }).then(function (r) { return !!r; });
    }).catch(function () { return false; }));
  }
  async function list(index) {
    var place = await folder();
    if (!place) return [];
    var have = new Set(((index && index.battles) || []).map(function (b) { return b && b.id; })), out = [];
    (place.value.files || []).forEach(function (f) {
      var id = f.battle || f.id;
      if (!id || have.has(id)) return;
      have.add(id);
      var row = { id: id, map: f.mapTitle || f.map || null, startedAt: epoch(f.dateTime || f.when), gameplay: f.gameplay || null,
        battleType: f.battleType == null ? null : f.battleType, fromReplay: true };
      var v = f.vehicle && window.BattleNames ? BattleNames.identity(f.vehicle) : null;
      if (v) row.vehicle = v;
      if (f.results) row.results = f.results;   // the outcome as the replay's results record it (the tile's details)
      out.push(row);
    });
    return out;
  }
  window.BullbaBuiltBattle = { obtain: obtain, list: list, ask: ask, epoch: epoch };
}());
