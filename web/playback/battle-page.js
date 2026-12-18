/* Bullba Hits' 3D replay player (19.11.2026): the page side of the battle builder (battle.js), as mapbuild-page.js is the
   map's. BattlePage.obtain(o) -> Promise<{battle, info, effects}>; o: {info (data/playback/<id>.js, the mod's playback.py),
   dataBase (the URL of data/), builderBase (of web/playback/)}:
     1. IndexedDB 'bullba-playback' has the battle under its id with the same source (size, CRC) and builder format -> it
        is the result, hits included (effects is null): nothing else is read and the mod is asked for nothing;
     2. else a classic blob worker loads decoder.js + battle.js and, with importScripts (file:// works there; fetch / XHR
        are blocked in CEF 109), the client's definitions file and the battle's source file the mod wrote; it decrypts or
        inflates the source, decodes it, builds the battle and posts it; effects(docs) - docs[type] = {veh, models}, the
        page's own vehicle and model files - places the hit points there, keeps the whole battle in IndexedDB and
        resolves with the hits, marks and muzzles (also put on `battle`).
   A source or definitions file that cannot be read rejects with err.missing = true (the mod writes them again).
   17.12.2026 (BACKLOG 111, outside the game): o.reader (web/game-folder.js) and an info made by the page
   (replay-files.js battleInfo: source.path, defsList) - the source is read through the reader (its size and CRC are the
   IndexedDB key as before), the worker's scripts too (BullbaGameFolder.worker: the browser refuses importScripts of
   file://), and the worker takes the definitions file that fits the replay (PlaybackBattle.fittingDefs); its name and
   the count of events it left undecoded come back as result.defs. */
(function () {
  'use strict';
  var DB = 'bullba-playback', STORE = 'battles';
  var base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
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
    var DB = 'bullba-playback', STORE = 'battles', got = {}, state = null;
    self.ArmorInspectorData = { receive: function (pair) { got[pair[0]] = pair[1]; } };
    function idb() { return new Promise(function (ok, fail) { var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore(STORE); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); }; }); }
    function data(url, key) {
      try { importScripts(url); } catch (e) { var err = new Error('cannot read ' + url); err.missing = true; throw err; }
      if (!(key in got)) { var err2 = new Error('not a data file: ' + url); err2.missing = true; throw err2; }
      var v = got[key]; delete got[key]; return v;
    }
    self.onmessage = async function (e) {
      var d = e.data, T = {}, t = performance.now();
      try {
        if (d.cmd === 'build') {
          // shot-context.js first: battle.js decodes an explosion's objects with it (one owner of that decode)
          importScripts(d.base + '../shot-context.js', d.base + 'decoder.js', d.base + 'battle.js');
          var info = d.info, defs = null, fit = null, bytes;
          if (!d.bytes) defs = data(d.dataBase + 'playback/' + info.defs + '.js', 'playback-defs:' + info.defs);
          if (d.bytes) bytes = d.bytes;
          else { var src = data(d.dataBase + 'playback/' + info.source.file, 'playback-source:' + info.id); bytes = PlaybackBattle.unb64(src); src = null; }
          T.load = performance.now() - t; t = performance.now();
          var stream = await PlaybackBattle.source(info.source.kind, bytes, info.id);
          T.source = performance.now() - t; t = performance.now();
          var r;
          if (!defs) {   // 17.12: the definitions that fit this replay (outside the game: every client's the mod left)
            // 18.12: the first candidate built at once, its decode counting what it left (buildFitting: the same choice)
            var made = PlaybackBattle.buildFitting(d.defsList, info, stream);
            if (!made || !made.built) throw new Error('no definitions of the game\'s data fit this replay');
            fit = made.fit; defs = fit.value; info.defs = fit.name; r = made.built;
            T.decodes = made.decodes; T.trials = d.defsList.length;
          } else { r = PlaybackBattle.build(defs, info, stream); T.decodes = 1; T.trials = 0; }
          T.decode = performance.now() - t;
          state = { defs: defs, info: info, built: r, sig: d.sig, times: T };
          self.postMessage({ battle: r.battle, times: T, defs: fit && { name: fit.name, undecoded: fit.undecoded } });
        } else if (d.cmd === 'effects' || d.cmd === 'refresh') {
          // 'refresh' (18.12, BACKLOG 189): a stored battle's hit points placed again from its kept effect inputs, no decode
          if (d.cmd === 'refresh') { importScripts(d.base + '../shot-context.js', d.base + 'decoder.js', d.base + 'battle.js'); state = { info: d.info, sig: d.sig, times: T, inputs: d.inputs, battle: d.battle }; }
          else { state.inputs = PlaybackBattle.effectInputs(state.built.collector, state.defs); state.battle = state.built.battle; }
          var fx = PlaybackBattle.effects(state.inputs, state.battle, { stickers: state.inputs.kinds }, state.info, d.docs);
          state.times.effects = performance.now() - t; t = performance.now();
          var db = await idb();
          // 23.11 (outputs/reopen-audit-2026-11-23.md D5): the configurations whose vehicle file the hit placement lacked are
          // kept with the battle; a later open that has one of them places the hits again (playback.js: refresh)
          await new Promise(function (ok, fail) {
            var tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put({ sig: state.sig, battle: state.battle, lacked: PlaybackBattle.lacked(state.battle, d.docs), inputs: state.inputs }, state.info.id);
            tx.oncomplete = ok; tx.onerror = function () { fail(tx.error); };
          });
          state.times.idbWrite = performance.now() - t;
          self.postMessage({ effects: fx, times: state.times, vehicles: d.cmd === 'refresh' ? state.battle.vehicles.map(function (v) { return v.modulesMatch; }) : null });
        }
      } catch (err) { self.postMessage({ error: String(err && err.message || err), stack: String(err && err.stack || ''), missing: !!(err && err.missing) }); }
    };
  }
  function ask(w, msg, transfer) {
    return new Promise(function (ok, fail) {
      w.onmessage = function (e) {
        var r = e.data;
        if (r.error) { var err = new Error(r.error); err.missing = r.missing; err.workerStack = r.stack; fail(err); } else ok(r);
      };
      w.onerror = function (e) { fail(new Error('battle worker: ' + (e.message || e))); };
      w.postMessage(msg, transfer || []);
    });
  }
  // a stored battle; refresh(docs) (18.12): its hit points placed again with the vehicle files the page has now, in a worker
  // from the effect inputs kept with it (no replay read, no decode) - null for a battle stored before they were kept
  function stored(rec, o, about, rd) {
    var out = { battle: rec.battle, effects: null, lacked: rec.lacked || [], info: about, refresh: null };
    if (!rec.inputs) return out;
    out.refresh = async function (docs) {
      var builder = new URL(o.builderBase, base).href, files = null, t = performance.now();
      if (rd) files = await BullbaGameFolder.scripts(rd, [builder + '../shot-context.js', builder + 'decoder.js', builder + 'battle.js']);
      var w = BullbaGameFolder.worker(workerMain, files);
      try {
        var x = await ask(w, { cmd: 'refresh', base: builder, info: o.info, sig: rec.sig, inputs: rec.inputs, battle: rec.battle, docs: docs });
        Object.assign(out.battle, x.effects);
        // the vehicles' modulesMatch the worker set on its copy
        (x.vehicles || []).forEach(function (m, i) { if (out.battle.vehicles[i]) out.battle.vehicles[i].modulesMatch = m; });
        out.info.refreshMs = +(performance.now() - t).toFixed(0);
        return x.effects;
      } finally { w.stop(); }
    };
    return out;
  }
  window.BattlePage = {
    obtain: async function (o) {
      var info = o.info, t0 = performance.now(), rd = o.reader || null, bytes = null;
      // 18.12 (BACKLOG 189): outside the game a source this browser read before, its size and time unchanged, comes with its
      // size and CRC known (replay-files.js battleInfo: source.known) - the stored battle is asked for first and the replay
      // read only when it is not there
      if (rd && info.source && info.source.known && !o.force) {
        var known = await get(await idb(), info.id);
        if (known && known.sig === [info.source.size, info.source.crc, PlaybackBattle.FORMAT].join(':'))
          return stored(known, o, { source: 'IndexedDB', unread: true, ms: +(performance.now() - t0).toFixed(0) }, rd);
      }
      // outside the game: the source through the game folder's reader (its size and CRC known only once read)
      if (rd) { try { bytes = await BullbaReplayFiles.source(rd, info); } catch (e) { var m = new Error('The replay file could not be read: ' + (e && e.message || e)); throw m; } }
      var sig = [info.source.size, info.source.crc, PlaybackBattle.FORMAT].join(':');
      var db = await idb(), rec = o.force ? null : await get(db, info.id);
      if (rec && rec.sig === sig) return stored(rec, o, { source: 'IndexedDB', ms: +(performance.now() - t0).toFixed(0) }, rd);
      if (o.progress) o.progress('Reading the replay...');   // 23.11 (D1): said only when the replay is really decoded
      var builder = new URL(o.builderBase, base).href, files = null, defsList = null;
      if (rd) {
        files = await BullbaGameFolder.scripts(rd, [builder + '../shot-context.js', builder + 'decoder.js', builder + 'battle.js']);
        defsList = (await BullbaReplayFiles.definitions(rd, info)).map(function (x) { return { name: x.name, value: x.value }; });
      }
      var w = BullbaGameFolder.worker(workerMain, files), done = function () { w.stop(); };
      var r;
      try {
        r = await ask(w, { cmd: 'build', base: builder, dataBase: new URL(o.dataBase, base).href, info: info, sig: sig, bytes: bytes, defsList: defsList }, bytes ? [bytes.buffer] : []);
      } catch (e) { done(); throw e; }
      if (r.defs) { info.defs = r.defs.name; if (rd && !info.defsFitted) BullbaReplayFiles.fitted(info, r.defs.name); }
      if (r.times) r.times.fitKept = !!info.defsFitted;   // also on the effects' times below (they replace these)
      var result = { battle: r.battle, defs: r.defs || null, info: { source: 'built', times: r.times } };
      result.effects = function (docs) {
        return ask(w, { cmd: 'effects', docs: docs }).then(function (x) {
          done(); Object.assign(result.battle, x.effects); result.info.times = Object.assign(x.times, { fitKept: !!info.defsFitted });
          result.info.ms = +(performance.now() - t0).toFixed(0);
          return x.effects;
        }, function (e) { done(); throw e; });
      };
      return result;
    }
  };
})();
