/* The replay player's vehicles from the game's files (17.12.2026, BACKLOG 111 / 131 part J2): outside the game a vehicle the
   mod never prepared (data/playback/vehicles, data/vehicles) is read from the game folder by part E's reader
   (web/battle/vehicles.js BattleVehicles.load) and turned into the two documents the page draws a prepared one from - the
   vehicle file ({name, class, level, role, nation, type, compactDescriptor, gunPitchLimits, parts [{id, name, transform,
   modelKey, resource, armor, clientBox | wheel}]}) and its parts' model files ({key: {groups, ...}}) - so playback.js
   vehicleModel and battle.js effects take it as they take the mod's.
     BullbaPlaybackVehicles.docOf(v, compact)  -> {veh, models}: v = BattleVehicles.load's result; throws what is missing
     BullbaPlaybackVehicles.read(reader, compacts, o) -> Promise<{compact: {veh, models} | {error}}>  (node and the worker)
     BullbaPlaybackVehicles.obtain(reader, wants, o) -> {cached: Promise<{key: doc}>, later(onDoc) -> Promise}   (the page)
       wants [{key, compact}]; o {client (the installed game's version.xml text)}. The documents are kept in IndexedDB
       'bullba-playback-vehicles' under client|compact; those not there are read in a worker (BullbaGameFolder.worker,
       a few at a time) and handed to onDoc(key, doc) as each is read, so the battle is shown before they are all there.
   The parts' places at rest are the client's: hull at hullPosition, turret at hull + turretPosition turned by turretPitch,
   gun at turret + gunPosition (web/battle/scene.js poses at yaw 0, pitch 0); wheels as statics give them. What E cannot
   read from files is left out (armoured prefabs: a vehicle with one gets no prefab part, as statics says). Read only.
   Classic script, no DOM needed for docOf/read: the page, a Web Worker and node. */
(function (root) {
  'use strict';
  var DB = 'bullba-playback-vehicles', STORE = 'v', BATCH = 4, FORMAT = 1;
  function T(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
  function RX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function mm(a, b) {   // column-major 4x4: a * b
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  }
  function lib(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') { var m = require(file); return root[name] || m; }
    throw new Error(name + ' is not loaded');
  }

  function docOf(v, compact) {
    var st = v.statics(compact), id = v.client.identity(compact), type = v.client.typeOf(compact);
    var hp = st.hullPosition, tp = st.turretPosition, gp = st.gunPosition;
    var hull = T(hp[0], hp[1], hp[2]), turret = mm(mm(hull, T(tp[0], tp[1], tp[2])), RX(+st.turretPitch || 0)), gun = mm(turret, T(gp[0], gp[1], gp[2]));
    var poses = [T(0, 0, 0), hull, turret, gun], models = {}, parts = [];
    (st.parts || []).forEach(function (p) {
      var part = { id: p.id, name: p.name, transform: p.id >= 0 && p.id < poses.length ? poses[p.id] : poses[0], resource: p.resource };
      if (p.armor) part.armor = p.armor;
      if (p.bounds) part.clientBox = p.bounds[0].concat(p.bounds[1]);
      try { var m = v.model(p.resource); part.modelKey = m[0]; models[m[0]] = Object.assign({ resource: p.resource }, m[1]); }
      catch (e) { part.modelError = String(e && e.message || e); }
      parts.push(part);
    });
    (st.wheels || []).forEach(function (w) { parts.push({ id: w.id, name: w.name, transform: w.transform, wheel: w.wheel, armor: w.armor, material: w.material }); });
    ['chassis', 'hull', 'turret', 'gun'].forEach(function (n) {
      var p = parts.filter(function (x) { return x.name === n; })[0];
      if (!p || !p.modelKey) throw new Error('the ' + n + '\'s model is not in the game files' + (p && p.modelError ? ': ' + p.modelError : ''));
    });
    var veh = { format: FORMAT, from: 'game files', type: type, name: id.name, level: id.level, 'class': id['class'], role: id.role, nation: id.nation,
      compactDescriptor: compact, gunPitchLimits: { absolute: st.pitchLimits }, parts: parts };
    try { var gi = v.gunInputs(compact); if (gi && Array.isArray(gi.shotOffsets)) veh.aim = { shotOffsets: gi.shotOffsets }; } catch (e) { /* no gun inputs: no offsets */ }
    if (st.extrasError) veh.warnings = [st.extrasError];
    return { veh: veh, models: models };
  }
  async function read(reader, compacts, o) {
    o = o || {};
    var BV = lib('BattleVehicles', '../battle/vehicles.js'), out = {};
    var v = await BV.load(reader, compacts, { client: o.client || undefined, cfg: o.cfg });
    compacts.forEach(function (c) {
      try { out[c] = docOf(v, c); } catch (e) { out[c] = { error: String(e && e.message || e) }; }
    });
    return out;
  }

  // ---- the page: IndexedDB and the worker ------------------------------------------------------------------------------
  function idb() {
    return new Promise(function (ok, fail) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); };
    });
  }
  function keyOf(client, compact) { return FORMAT + '|' + String(client || '') + '|' + compact; }
  function workerMain() {
    self.onmessage = async function (e) {
      var d = e.data;
      try {
        importScripts(d.base + '../game-folder.js', d.base + 'mapbuild.js', d.base + 'mapbuild9.js', d.base + '../battle/vehicles.js', d.base + 'vehicle-files.js');
        var rd = BullbaGameFolder.reader(d.handle);
        for (var i = 0; i < d.compacts.length; i += d.batch) {
          var part = d.compacts.slice(i, i + d.batch), got;
          try { got = await BullbaPlaybackVehicles.read(rd, part, { client: d.client }); }
          catch (err) { got = {}; part.forEach(function (c) { got[c] = { error: String(err && err.message || err) }; }); }
          self.postMessage({ docs: got });
        }
        self.postMessage({ done: true });
      } catch (err) { self.postMessage({ error: String(err && err.message || err) }); }
    };
  }
  var here = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src.replace(/[#?].*$/, '').replace(/[^/]*$/, '') : '';
  function obtain(reader, wants, o) {
    o = o || {};
    var compacts = Array.from(new Set(wants.map(function (w) { return w.compact; }))), db = idb();
    var keysOf = function (c) { return wants.filter(function (w) { return w.compact === c; }).map(function (w) { return w.key; }); };
    var kept = db.then(function (d) {
      return Promise.all(compacts.map(function (c) {
        return new Promise(function (ok) {
          var r = d.transaction(STORE, 'readonly').objectStore(STORE).get(keyOf(o.client, c));
          r.onsuccess = function () { ok(r.result || null); }; r.onerror = function () { ok(null); };
        });
      }));
    }).catch(function () { return compacts.map(function () { return null; }); });
    var cached = kept.then(function (list) {
      var out = {};
      list.forEach(function (doc, i) { if (doc) keysOf(compacts[i]).forEach(function (k) { out[k] = doc; }); });
      return out;
    });
    function later(onDoc) {
      return kept.then(async function (list) {
        // only what the game files gave is kept: a vehicle they could not give is tried again on the next visit
        var left = compacts.filter(function (c, i) { return !list[i]; });
        if (!left.length) return;
        var base = new URL('.', here || location.href).href;
        var files = await BullbaGameFolder.scripts(reader, ['../game-folder.js', 'mapbuild.js', 'mapbuild9.js', '../battle/vehicles.js', 'vehicle-files.js'].map(function (n) { return base + n; }));
        var w = BullbaGameFolder.worker(workerMain, files), d = await db.catch(function () { return null; });
        try {
          await new Promise(function (ok, fail) {
            w.onmessage = function (e) {
              var r = e.data;
              if (r.error) return fail(new Error(r.error));
              if (r.done) return ok();
              Object.keys(r.docs).forEach(function (c) {
                var doc = r.docs[c];
                if (d && !doc.error) try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(doc, keyOf(o.client, c)); } catch (x) { /* kept for this visit only */ }
                keysOf(c).forEach(function (k) { onDoc(k, doc.error ? null : doc, doc.error || null); });
              });
            };
            w.onerror = function (e) { fail(new Error('vehicle reader: ' + (e.message || e))); };
            w.postMessage({ base: base, handle: reader.handle, compacts: left, client: o.client || null, batch: BATCH });
          });
        } finally { w.stop(); }
      });
    }
    return { cached: cached, later: later };
  }

  var api = { docOf: docOf, read: read, obtain: obtain, FORMAT: FORMAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaPlaybackVehicles = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
