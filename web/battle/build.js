/* Bullba Hits' battle built by the page from its replay (17.12.2026, BACKLOG 131 part F1): one call, the replay's bytes ->
   the expanded battle Hits reads, as the mod's replay_run.Consumption makes it with no live record:
     records (web/battle/records.js) -> other vehicles' aim circles (aim-other.js) -> the battle assembled
     (assemble.js), each hit's scene rebuilt from the replay on the way (scene.js), as exporter.replay_assemble_steps does.
   What needs the client's own code is an argument:
     names     a BattleRecords.Names (web/battle/names.js BattleNames.names(): the client's tables) - else the name
               fields are left out
     vehicles  web/battle/vehicles.js's object for the battle's descriptors, or a function (compacts, info) -> it (may
               return a Promise): {statics(compact), model(resource), gunInputs(compact), client}; a part missing leaves
               what needs it out (no scene, no estimated circle, no shooter block), never a nominal stand-in
   Nothing about the battle is invented: what the replay does not hold is absent.
     BattleBuild.build(source, inputs) -> Promise<{battle, report}>
       source  {kind: 'wotreplay' (the game's file) | 'zlib' | 'raw' (the mod's playback source), bytes: Uint8Array,
                header (kind other than 'wotreplay': the replay's first JSON block, when known)}
       inputs  {id (the battle id: Hits' '<arena>-<session>' or the replay file's 'f-...'), defs (the decoder's
                definitions, data/playback/defs-<crc>.js's value, or a list [{name, value}] of them: the one leaving
                the fewest events undecoded is taken, PlaybackBattle.fittingDefs), clientVersion (version.xml's text; else the replay's own), recorderVersion,
                names, vehicles, progress(text)}
   BattleBuild.FORMAT changes whenever a battle built before would differ: the page keeps built battles under it.
   Classic script, no DOM: the page, a Web Worker (after shot-context.js, ballistics.js, playback/decoder.js,
   playback/battle.js, battle/records.js, aim-other.js, scene.js, assemble.js) and node. */
(function (root) {
  'use strict';
  function lib(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') { var m = require(file); return root[name] || m; }
    throw new Error(name + ' is not loaded');
  }
  var PB = function () { return lib('PlaybackBattle', '../playback/battle.js'); };
  var R = function () { return lib('BattleRecords', './records.js'); };
  var C = function () { return lib('BullbaAimOther', './aim-other.js'); };
  var S = function () { return lib('BattleScene', './scene.js'); };
  var A = function () { return lib('BattleAssemble', './assemble.js'); };

  // 2 (21.12.2026, BACKLOG 165): own tracers carry the blocks of the vehicles near their crosshair point (scene.js aiming)
  var FORMAT = 2;
  // replay_run's words for a replay it cannot use (W_NO_START, W_UNREADABLE), without the live record's tail
  var W_NO_START = 'Replay not used: its stream does not hold the start of this battle (%s)';
  var W_UNREADABLE = 'Replay not used: its stream could not be read (%s)';
  var W_NO_DEFS = 'Replay not used: no definitions of its client to decode it';
  function words(w, s) { return w.replace('%s', s); }

  // ---- which definitions decode this stream: PlaybackBattle.fittingDefs (part A, 17.12: the header's version does not
  // tell; the fitting one leaves the fewest events undecoded). A single definitions value is taken as it is.
  function pickDefs(defs, stream) {
    if (!defs) return null;
    if (!Array.isArray(defs)) return defs.schema ? { name: defs.name || null, value: defs } : null;
    var list = defs.filter(function (d) { return d && d.value && d.value.schema; });
    if (list.length < 2) return list[0] || null;
    return PB().fittingDefs(list, stream);
  }

  // every compact descriptor of the battle: the poses' (each life's) and the roster's
  function compactsOf(records, poses) {
    var out = [], seen = new Set();
    function add(c) { if (typeof c === 'string' && c && !seen.has(c)) { seen.add(c); out.push(c); } }
    if (poses) {
      (poses.compact || []).forEach(function (r) { add(r[1]); });
      (poses.lives || []).forEach(function (r) { (r[1] || []).forEach(function (l) { add(l[1]); }); });
    }
    records.forEach(function (r) { if (r.type === 'roster') (r.vehicles || []).forEach(function (v) { if (v) add(v.compactDescriptor); }); });
    return out;
  }
  // what a vehicle input cannot give: the same words the Python's source raises
  function absentVehicles(why) {
    var fail = function () { throw new Error(why); };
    return { statics: fail, model: fail, gunInputs: fail, client: null };
  }

  // 17.12 (the user: "only the mark"): a replay of another client version is computed with the installed client's vehicle
  // files - its own are gone with the update. Said on every hit of it; null when the versions agree or one is unknown.
  function otherClient(replayVersion, installed) {
    function of(s) { var m = /(\d+(?:\.\d+)+)(?:\s*#\s*(\d+))?/.exec(String(s || '')); return m ? { v: m[1], full: m[1] + (m[2] ? ' #' + m[2] : '') } : null; }
    var a = of(replayVersion), b = of(installed);
    if (!a || !b || a.full === b.full) return null;
    var same = a.v === b.v;   // one version, two client builds: the builds are named
    return 'Battle of client ' + (same ? a.full : a.v) + ', vehicle data of client ' + (same ? b.full : b.v) + ': armor, gun and shell figures may differ from the battle\'s.';
  }

  async function build(source, inputs) {
    inputs = inputs || {};
    var progress = typeof inputs.progress === 'function' ? inputs.progress : function () {};
    var id = String(inputs.id || '');
    var bytes = source.bytes instanceof Uint8Array ? source.bytes : new Uint8Array(source.bytes);
    var header = source.kind === 'wotreplay' ? R().replayHeader(bytes) : source.header || null;
    progress('Reading the replay...');
    var stream = await PB().source(source.kind, bytes, id);
    var fit = pickDefs(inputs.defs, stream), defs = fit && fit.value;
    if (!defs) throw new Error(W_NO_DEFS);
    progress('Reading the battle\'s records...');
    var made;
    try {
      made = R().fromStream(defs, stream, { session: id.indexOf('-') >= 0 ? id.slice(id.indexOf('-') + 1) : id, header: header,
        clientVersion: inputs.clientVersion || (header && header.clientVersionFromXml) || null,
        recorderVersion: inputs.recorderVersion == null ? null : inputs.recorderVersion, names: inputs.names || null, poses: true });
    } catch (error) {
      if (/arena/.test(String(error && error.message))) throw new Error(words(W_NO_START, 'no arena packet'));
      throw new Error(words(W_UNREADABLE, (error && error.name || 'Error') + ': ' + (error && error.message || error)));
    }
    var records = made.records, poses = made.poses;
    if (!records.length || records[0].type !== 'battle') throw new Error(words(W_NO_START, 'no battle header'));
    if (!records.some(function (r) { return r.type === 'roster'; })) {
      var far = header && otherClient(header.clientVersionFromXml, inputs.clientVersion);
      throw new Error(far ? 'This replay is of client ' + /\d+(?:\.\d+)+/.exec(header.clientVersionFromXml)[0] + ', too old to be read by this version.' : words(W_NO_START, 'no vehicle list'));
    }
    var stats = made.decoder || {};
    var stream_ = { from: source.kind === 'wotreplay' ? 'final replay file' : 'playback source', tail: 'read by the page',
      bytes: stream.length, events: made.stats.events + (stats.skipped || 0), lastClock: stats.lastClock, partialBytes: stats.partialBytes || 0, cut: false };

    // the vehicles' data from files (part E), once the descriptors are known
    progress('Reading the vehicles...');
    var vehicles = inputs.vehicles;
    if (typeof vehicles === 'function') {
      try { vehicles = await vehicles(compactsOf(records, poses), { id: id, clientVersion: records[0].clientVersion || null }); }
      catch (error) { vehicles = absentVehicles('vehicle data unavailable: ' + (error && error.message || error)); }
    }
    if (!vehicles) vehicles = absentVehicles('vehicle data unavailable');

    // other vehicles' aim circles on their tracers (exporter.replay_estimates_steps)
    // a roster row the names table could not name (a vehicle of an event, which the client lists from its extension
    // packages): its short name from the vehicles' data, as ClientNames takes it from the running client's descriptor
    var client = vehicles.client;
    if (client && typeof client.identity === 'function') records.forEach(function (r) {
      if (r.type !== 'roster') return;
      (r.vehicles || []).forEach(function (row) {
        if (!row || row.name || !row.compactDescriptor) return;
        try { var id = client.identity(row.compactDescriptor); if (id && id.name) row.name = id.name; } catch (e) { /* unknown: stays unnamed */ }
      });
    });
    progress('Estimating the aim circles...');
    var aimReport = null;
    if (poses) {
      try { aimReport = C().attach(records, function (compact) { return vehicles.gunInputs(compact); }, poses); }
      catch (error) { aimReport = { error: String(error && error.message || error) }; }
    }

    // the battle, each hit's scene rebuilt on the way (exporter.replay_assemble_steps, publish)
    progress('Rebuilding the hits\' scenes...');
    var scenePoses = poses ? S().posesOf(poses) : null;
    var sceneSource = { statics: function (c) { return vehicles.statics(c); }, model: function (r) { return vehicles.model(r); } };
    var built = A().assemble(records, {
      id: id || null, stream: stream_, poses: poses ? A().posesFromStore(poses) : null,
      attachScenes: scenePoses ? function (battle) { return S().attach(battle, scenePoses, null, sceneSource); } : null,
      client: vehicles.client || null,
      motionOf: scenePoses ? function (p, vid, t, limits) { return S().motionOf(scenePoses, vid, t, limits); } : null });
    var battle = built.battle, report = built.report;
    if (aimReport) report.aimOther = aimReport;
    // the vehicles near the own crosshair at each own shot (21.12, BACKLOG 165: exporter.replay_assemble_steps, aiming)
    if (scenePoses) {
      try { report.aimed = S().attachAimed(battle, scenePoses, sceneSource); }
      catch (error) { delete battle[S().AIM_ARMOR]; (battle.shotEvents || []).forEach(function (s) { if (s) delete s[S().AIM_KEY]; }); report.aimed = { error: String(error && error.message || error) }; }
    }
    // the battle is built here, its scenes with it: the assembly's "no hit has its scene" is the live record's word
    battle.warnings = (battle.warnings || []).filter(function (w) { return w !== A().NO_LIVE_WARNING; });
    // a hit whose shooter the vehicles' data could not give keeps its row and scene; its warnings say why the shooter and
    // the shell are unknown (no nominal stand-in)
    (battle.hits || []).forEach(function (hit) {
      if (hit && !hit.attacker && hit.shellStatus) (hit.warnings || (hit.warnings = [])).push('Shooter and shell unknown: ' + hit.shellStatus);
    });
    var other = otherClient(records[0].replayClientVersion || inputs.replayClient, inputs.clientVersion);
    if (other) battle.warnings.push(other);
    battle.builtBy = { page: FORMAT, defs: fit.name || null };
    return { battle: battle, report: report };
  }

  var api = { FORMAT: FORMAT, build: build, pickDefs: pickDefs, compactsOf: compactsOf, otherClient: otherClient };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BattleBuild = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
