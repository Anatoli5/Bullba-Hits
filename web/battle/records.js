// Bullba Hits (17.12.2026, BACKLOG 131): a battle's raw records made by the page from its .wotreplay - the port of
// mod/local_armor_inspector/replay_records.py (Converter: battle header, roster, hit, shot, crit, destruction), replay_aim.py
// (Track: the player's own aim block on each own tracer) and replay_scene.Tracks (the poses, in replay_run.poses_json's
// shape). The same rules, thresholds, field names and record shapes as the Python; the decode is web/playback/decoder.js.
// What the Python reads from the running client is an argument: `names` (replay_records.Names: none known by default,
// the fields are then left out) and `vehicleNames` (the decoder's definitions file: {'nation,typeId': 'nation:Name'}).
// Classic script, no DOM: the page, a Web Worker and node.
//   BattleRecords.fromStream(defs, stream, options) -> {records, poses, stats}; options as Converter
//   new BattleRecords.Converter({session, header, clientVersion, recorderVersion, names, vehicleNames, poses})
//     .feed(ev) -> [records]; .finish() -> [records]; .poses (after finish, when options.poses)
//   BattleRecords.replayHeader(bytes) -> the .wotreplay's first JSON block or null
//   BattleRecords.Names, BattleRecords.tableNames(table)
(function () {
  'use strict';
  var D = typeof ReplayDecoder !== 'undefined' ? ReplayDecoder : (typeof require === 'function' ? require('../playback/decoder.js') : null);

  var SOURCE = 'replay';
  var FORMAT = 2;                    // replay_records.FORMAT
  var POSES_FORMAT = 3;              // replay_scene.FORMAT
  var DESTRUCTION_KINDS = ['destroyedFragiles', 'destroyedModules', 'fallenTrees', 'fallenColumns'];
  var HIT_ABSENT = ['target', 'attacker', 'aim', 'points.resolved', 'shellCandidates', 'availableShells', 'shellStatus',
    'traceCandidates', 'rangeAtImpact', 'attackerPositionAtImpact'];
  var HIT_WARNING = 'Replay hit: part poses, armour, the resolved point, aim and gun state were not recorded';
  var ROSTER_FIELDS = ['name', 'fakeName', 'team', 'compDescr', 'maxHealth', 'vehPostProgression', 'customRoleSlotTypeId',
    'avatarSessionID'];
  // crit_log.py
  var CRIT_EVENTS = [6, 9], RAM_REASON = 2, CONTACT_PACE = 0.2, CONTACT_WINDOW = 1.0;
  // the run-time decode's skips (replay_run.LEAN_TYPES, LEAN_PROPERTIES)
  var LEAN_TYPES = [[0x26, 1], [0x36, 0]];
  var LEAN_PROPERTIES = ['engineMode', 'isStrafing', 'ownVehicleAuxPhysicsData', 'wheelsScroll'];
  // telemetry.GUN_MECHANIC_STATE: mechanic -> [[component key, property, field written, fields or null, private], ...]
  // (a copy of the Python table: tests/parity/records.cjs checks it against telemetry.py)
  var GUN_MECHANIC_STATE = {
    shellParamsSwitcher: [['shellParamsSwitcherController', 'status', 'status', ['state', 'endTime'], false],
      ['shellParamsSwitcherController', 'publicStatus', 'publicStatus', ['isActive', 'lastActiveShotTimestamp'], false]],
    lowChargeShot: [['lowChargeShotPublicController', 'stateStatus', 'publicState', ['visualState', 'fullShotChangeTime'], false],
      ['lowChargeShotController', 'stateStatus', 'privateState', ['reloadingState', 'baseTime', 'timeLeft', 'endTime', 'lowChargeTime'], true]],
    chargeShot: [['chargeShotComponent', 'publicState', 'publicState', ['flags', 'level'], false],
      ['chargeShotComponent', 'privateState', 'privateState', ['flags', 'level', 'endTime'], true]],
    propellantAfterburnerGun: [['propellantGunController', 'status', 'status', ['state', 'chargeStageID', 'chargeProgress',
      'isOverchargeEnabled', 'isSwitchCooldownActive', 'updateTimestamp', 'isForbiddenShell', 'lastShotTimestamp', 'lastShotCharge'], false]],
    overheatStacks: [['overheatStacksController', 'gainState', 'gainState', null, false],
      ['overheatStacksController', 'curLevel', 'curLevel', null, false],
      ['overheatStacksController', 'delayTimerElapsed', 'delayTimerElapsed', null, true],
      ['overheatStacksController', 'timeElapsed', 'timeElapsed', null, true],
      ['overheatStacksController', 'timeNextGain', 'timeNextGain', null, true]],
    chargeableBurst: [['chargeableBurstComponent', 'charges', 'charges', null, true],
      ['chargeableBurstComponent', 'shots', 'shots', null, true],
      ['chargeableBurstComponent', 'isBurstActive', 'isBurstActive', null, true]],
    bustleFeed: [['bustleFeedController', 'status', 'status', ['state', 'baseTime', 'endTime', 'switchAccessState'], true],
      ['bustleFeedController', 'reloadStatus', 'reloadStatus', ['timeLeft', 'baseTime', 'endTime'], true]],
    shellCalibration: [['shellCalibrationController', 'status', 'status', null, true]],
    secondaryGun: [['secondaryGunComponent', 'gunInstallationIndex', 'gunInstallationIndex', null, false]],
    stanceDance: [['stanceDanceController', 'abilityState', 'abilityState', ['state', 'energyFight', 'energyTurbo'], false]],
    powerMode: [['powerModeController', 'stateStatus', 'stateStatus', ['state', 'powerProgress', 'stateActivationTime', 'directionFactor'], false],
      ['powerModeController', 'timeInfo', 'timeInfo', ['modeThreshold', 'modeDuration'], false]],
    concentrationMode: [['concentrationModeComponent', 'status', 'status', ['state', 'baseTime', 'endTime'], true]],
    pillboxSiegeMode: [['pillboxSiegeComponent', 'publicStatus', 'publicStatus', ['state', 'nextState'], false],
      ['pillboxSiegeComponent', 'status', 'status', ['baseTime', 'endTime'], true]],
    targetDesignator: [['targetDesignatorController', 'abilityState', 'abilityState', ['state', 'startTime', 'endTime'], false]],
    temperatureGun: [['temperatureGunController', 'stateStatus', 'stateStatus', ['state', 'thermalStateID', 'updateTime',
      'directionFactor', 'currentTemperature', 'coolingPerSecFactor'], false]],
    overheatGun: [['overheatGunComponent', 'state', 'state', null, true]],
    accuracyStacks: [['accuracyStacksController', 'abilityState', 'abilityState', ['curLevel', 'maxLevel', 'timeElapsed',
      'gainMaxSpdKmh', 'gainTime', 'aimLevelBonus'], false]],
    autoreloaderSurge: [['autoreloaderSurgeController', 'abilityState', 'abilityState', ['state', 'charges', 'restrictions'], true]],
    crestMoving: [['CrestMovingController', 'state', 'state', null, false]],
    stationaryReload: [['stationaryReloadController', 'status', 'status', ['state', 'baseTime', 'timeLeft', 'gunLockMask', 'sequenceEndTime'], true]],
    extraShotClip: [['extraShotClipComponent', 'reloadState', 'reloadState', null, false]],
    battleFury: [['battleFuryController', 'abilityState', 'abilityState', ['currentLevel', 'maxLevel'], true]],
    auxiliaryRocketLauncher: [['auxiliaryRocketLauncher', 'visualStatus', 'visualStatus', ['isReloaded', 'reloadStartTime'], false],
      ['auxiliaryRocketLauncher', 'status', 'status', ['state', 'baseTime', 'endTime'], true]],
    supportWeapon: [['supportWeaponComponent', 'status', 'status', ['state', 'baseTime', 'endTime', 'gunInstallationIndex'], true]],
    autoShoot: [['autoShootGunController', 'stateStatus', 'stateStatus', ['state', 'rateMultFactor'], false],
      ['autoShootGunController', 'defaultShotRate', 'defaultShotRate', null, false],
      ['autoShootGunController', 'dispersionStatus', 'dispersionStatus', ['dispersionFactor', 'updateTime', 'shotDispersionPerSec', 'maxShotDispersion'], true]],
    dualAccuracy: [['dualAccuracy', 'state', 'state', null, true]],
    rocketAcceleration: [['rocketAccelerationController', 'stateStatus', 'stateStatus', ['status', 'endTime', 'timeLeft', 'reuseCount'], false]]
  };
  // component key, lower case -> [[mechanic, property, field written, fields or null, private], ...]
  var MECHANIC_COMPONENTS = {};
  Object.keys(GUN_MECHANIC_STATE).forEach(function (mechanic) {
    GUN_MECHANIC_STATE[mechanic].forEach(function (e) {
      var k = e[0].toLowerCase();
      (MECHANIC_COMPONENTS[k] = MECHANIC_COMPONENTS[k] || []).push([mechanic, e[1], e[2], e[3], e[4]]);
    });
  });

  // ---- Python's values and rules ------------------------------------------------------------------------------------
  var UTF8 = new TextDecoder('utf-8', { fatal: true });
  function has(o, k) { return o !== null && o !== undefined && Object.prototype.hasOwnProperty.call(o, k); }
  function get(o, k) { var v = o === null || o === undefined ? undefined : o[k]; return v === undefined ? null : v; }
  function isDict(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) && !isPy(v); }
  function isPy(v) { return !!(D && v && (v instanceof D.PyDict || v instanceof D.PySet || v instanceof D.Stub)); }
  function truthy(v) {   // Python's bool()
    if (v === null || v === undefined || v === false || v === 0 || v === '' || v === 0n || Number.isNaN(v)) return false;
    if (Array.isArray(v) || v instanceof Uint8Array) return v.length > 0;
    if (D && (v instanceof D.PyDict || v instanceof D.PySet)) return v.m.size > 0;
    if (isDict(v)) return Object.keys(v).length > 0;
    return true;
  }
  function text(v) {
    if (v instanceof Uint8Array) { try { return UTF8.decode(v); } catch (e) { var s = ''; for (var i = 0; i < v.length; i++) s += String.fromCharCode(v[i]); return s; } }
    return v === undefined ? null : v;
  }
  function pyInt(v) {    // int(): throws where Python raises
    if (typeof v === 'bigint') return v >= -(2n ** 53n) && v < 2n ** 53n ? Number(v) : v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('int of ' + v); return Math.trunc(v) || 0; }
    if (v instanceof Uint8Array) v = text(v);
    if (typeof v === 'string' && /^\s*[+-]?\d+\s*$/.test(v)) { var b = BigInt(v.trim()); return pyInt(b); }
    throw new Error('int of ' + (v === null || v === undefined ? 'None' : typeof v));
  }
  function integer(v) { try { return pyInt(v); } catch (e) { return null; } }
  function num(v) {      // crit_log.num: a finite float or None
    var x;
    if (typeof v === 'number') x = v;
    else if (typeof v === 'bigint') x = Number(v);
    else if (typeof v === 'boolean') x = v ? 1 : 0;
    else if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) x = Number(v);
    else return null;
    return Number.isFinite(x) ? x : null;
  }
  function vec(v) {      // crit_log.vec
    if (v === null || v === undefined || typeof v === 'number' || typeof v === 'boolean') return null;
    if (v.length === undefined || v.length < 3) return null;
    return [num(v[0]), num(v[1]), num(v[2])];
  }
  function float(v) {    // float(): throws where Python raises
    if (typeof v === 'number') return v;
    if (typeof v === 'bigint') return Number(v);
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) return Number(v);
    throw new TypeError('float of ' + v);
  }
  function deepCopy(v) {
    if (Array.isArray(v)) return v.map(deepCopy);
    if (v instanceof Uint8Array) return v.slice();
    if (D && v instanceof D.PyDict) { var d = new D.PyDict(); v.m.forEach(function (kv, ck) { d.m.set(ck, [kv[0], deepCopy(kv[1])]); }); return d; }
    if (isDict(v)) { var o = {}; Object.keys(v).forEach(function (k) { o[k] = deepCopy(v[k]); }); return o; }
    return v;
  }
  function same(a, b) { return canon(a) === canon(b); }   // Python ==, for the roster's rows
  function canon(v) {
    if (v === undefined || v === null) return 'N';
    if (typeof v === 'bigint') return 'n' + v.toString();
    if (typeof v === 'number') return 'n' + String(v);
    if (typeof v === 'boolean') return v ? 'n1' : 'n0';
    if (typeof v === 'string') return 's' + JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v instanceof Uint8Array) return 'b' + Array.prototype.join.call(v, '.');
    return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }
  function sliceAssign(list, a, z, items) {
    var n = list.length, s = Math.min(a, n), e = Math.max(s, Math.min(z, n));
    Array.prototype.splice.apply(list, [s, e - s].concat(items));
  }
  function setItem(holder, k, v) {
    if (Array.isArray(holder) && (typeof k !== 'number' || k >= holder.length || k < -holder.length)) throw new Error('list assignment index out of range');
    holder[Array.isArray(holder) && k < 0 ? holder.length + k : k] = v;
  }
  function getItem(holder, k) {
    if (holder === null || holder === undefined || typeof holder !== 'object') throw new Error('not subscriptable');
    if (Array.isArray(holder)) { if (k >= holder.length || k < -holder.length) throw new Error('list index out of range'); return holder[k < 0 ? holder.length + k : k]; }
    if (!has(holder, k)) throw new Error('KeyError ' + k);
    return holder[k];
  }
  function b64(u) {
    var s = '', k;
    for (k = 0; k < u.length; k += 0x8000) s += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000));
    return btoa(s);
  }
  function f32text(values) { return b64(new Uint8Array(new Float32Array(values).buffer)); }   // replay_run.array_text of array('f')
  function bisectRight(a, x) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (x < a[m]) hi = m; else lo = m + 1; } return lo; }
  function bisectLeft(a, x) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
  function round6(x) { return Number(x.toFixed(6)); }   // Python round(x, 6) (the two differ only on exact binary ties)

  function jsonList(value, depth) {   // replay_records.json_list, under the client's Python 2.7 (a long is None)
    if (depth === undefined) depth = 12;
    if (depth <= 0) return null;
    if (Array.isArray(value)) return value.map(function (v) { return jsonList(v, depth - 1); });
    if (D && value instanceof D.PyDict) { var d = {}; value.m.forEach(function (kv) { d[String(text(kv[0]))] = jsonList(kv[1], depth - 1); }); return d; }
    if (isDict(value)) { var o = {}; Object.keys(value).forEach(function (k) { o[k] = jsonList(value[k], depth - 1); }); return o; }
    if (value instanceof Uint8Array) return text(value);
    if (typeof value === 'boolean' || value === null || value === undefined) return value === undefined ? null : value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') return value;
    return null;
  }

  function parseCompact(cd) {   // replay_stream.parse_vehicle_compact_descr -> [nation, type id]
    var b = typeof cd === 'string' ? Uint8Array.from(cd, function (c) { return c.charCodeAt(0) & 255; }) : cd;
    if (!(b instanceof Uint8Array) || b.length < 2) throw new Error('compact descriptor');
    var header = b[0], tid = b[1];
    if (header & 2) { if (b.length < 3) throw new Error('compact descriptor'); tid += b[2] << 8; }
    return [(header >> 4) & 15, tid];
  }
  function compactText(v) {     // replay_scene.compact_text
    if (v instanceof Uint8Array) return b64(v);
    if (typeof v === 'string') { for (var i = 0; i < v.length; i++) if (v.charCodeAt(i) > 255) return null; return btoa(v); }
    return null;
  }

  function applyUpdate(current, ev) {   // replay_records.apply_update
    var path = ev.path;
    if (!truthy(path)) return deepCopy(get(ev, 'value'));
    var root = current;
    if (root === null || root === undefined) return null;
    var keys = path.slice(1), holder = root, i;
    if (has(ev, 'slice')) {
      for (i = 0; i < keys.length; i++) holder = getItem(holder, keys[i]);
      if (!Array.isArray(holder)) throw new Error('slice of a non-list');
      sliceAssign(holder, ev.slice[0], ev.slice[1], deepCopy(truthy(ev.value) ? ev.value : []));
      return root;
    }
    if (!keys.length) return deepCopy(get(ev, 'value'));
    for (i = 0; i < keys.length - 1; i++) holder = getItem(holder, keys[i]);
    setItem(holder, keys[keys.length - 1], deepCopy(get(ev, 'value')));
    return root;
  }
  function methodArgs(ev) {     // replay_records.method_args
    var args = ev.args || {}, ks = Object.keys(args);
    if (ks.length === 1 && isDict(args[ks[0]])) return args[ks[0]];
    return args;
  }
  function stateValue(v) {      // telemetry.state_value
    if (v === null || v === undefined) return null;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'bigint') return Number(v);
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    return null;
  }

  // ---- names: what the live recorder reads from the running client (replay_records.Names) --------------------------
  // The default knows none: every field it would fill is left out. A run-time one answers from the client's constants
  // and the vehicles' descriptors (ClientNames) - here from a table of its answers (tableNames).
  function Names() { this.critEvents = CRIT_EVENTS; this.ramReason = RAM_REASON; }
  Names.prototype.constant = function (table, index) { return null; };      // constants.<table>[index] as text
  Names.prototype.extra = function (vid, index) { return [null, null]; };    // [extra name without 'Health', device or crew type]
  Names.prototype.hitFlags = function (flags) { return null; };             // the VEHICLE_HIT_FLAGS names set
  Names.prototype.critMask = function (mask) { return null; };              // crit_log.decode_mask
  Names.prototype.ammoBayMode = function (mode) { return null; };           // 'burnOff' | 'explosion'
  Names.prototype.shortName = function (typeName) { return null; };         // the type's shortUserString
  Names.prototype.vehicle = function (vid, compact) {};                     // a roster vehicle's compact descriptor
  Names.prototype.siegeMode = function (vid) { return null; };              // descriptor.hasSiegeMode
  Names.prototype.mechanics = function (vid) { return null; };              // telemetry.mechanic_names(descriptor)
  // ClientNames' answers as tests/test_replay_battle.py TableNames reads them: {answers: {'method|json args': answer},
  // critEvents, ramReason} (tests/fixtures-local/replay-battle-2026-11-11/names.json, one per replay)
  function tableNames(table) {
    var n = new Names(), answers = table.answers || {};
    n.critEvents = table.critEvents || CRIT_EVENTS; n.ramReason = table.ramReason === undefined ? RAM_REASON : table.ramReason;
    n.missed = 0;
    function ask(method, args, none) {
      var key = method + '|' + JSON.stringify(args).replace(/,/g, ', ');
      if (!has(answers, key)) { n.missed++; return none; }
      return answers[key];
    }
    n.constant = function (t, i) { return ask('constant', [t, i], null); };
    n.extra = function (v, i) { return ask('extra', [v, i], [null, null]); };
    n.hitFlags = function (f) { return ask('hit_flags', [f], null); };
    n.critMask = function (m) { return ask('crit_mask', [m], null); };
    n.ammoBayMode = function (m) { return ask('ammo_bay_mode', [m], null); };
    n.shortName = function (t) { return ask('short_name', [t], null); };
    n.siegeMode = function (v) { return ask('siege_mode', [v], null); };
    n.mechanics = function (v) { return ask('mechanics', [v], null); };
    return n;
  }

  // ---- the player's own aim circles at a shot (replay_aim.py) -----------------------------------------------------
  var AIM_KEY = 'replayAim', AIM_FORMAT = 1;
  var PRESS_EXTRA = 0.05, PRESS_NO_PING = 0.10;
  var RULE = 'tracer - (ping + 0.05 s)', RULE_NO_PING = 'tracer - 0.10 s (no ping before the tracer)';
  var EPS = 1e-6, BEFORE = 1e-4, SAME_INSTANT = 1e-3, ORIGIN_GAP = 0.05, DISC_BACK = 3;
  var SHOWN_WINDOW = [0.3, 0.1], SHOWN_SHARE = 0.5, SERVER_SPREAD = [6, 4], SAME_AZIMUTH = 2e-5, NEAR = 1.0;
  var AIM_ABSENT = ['dispersionAngles', 'gunVelocity', 'gunDirection', 'turretYaw', 'gunPitch', 'turretRotationSpeed',
    'vehicleSpeeds', 'targeting', 'selectedShell', 'baseDispersionAngle'];
  var AIM_LIMITS = [
    'press: estimated, the replay has no fire command; one server tick uncertain, 0.2-0.4 s for a gun with a delayed shot',
    'clientMarker: approximate - the point under the cursor and the arcade reticle diameter of the tick before the press; ' +
    'the client gun axis at the press is not recorded: near-exact with the gun still (median 0.04 radius), 1-2 radii off ' +
    'while the gun turns',
    'gunOrigin: the server gun position at the press (0x39), not the client muzzle',
    'not recorded: the client dispersion pair, the shell selected at the press, speeds, turret rotation, targeting factors, ' +
    'the client reticle per frame; turret yaw and gun pitch are in the replay (0x1c/0x1d) but not taken here'];
  var LIMIT_HIDDEN = 'server reticle not given at the press (0x1a fields 3-10 matched no server update): no dashed ring - the ' +
    'game was not updating it (on 11.11 so at 48 of 321 shots, exactly those whose recorded server reticle ' +
    'was 0.15-26 s old) or it is hidden';
  var LIMIT_NO_SERVER = 'no server gun update (0x39) before the press: no dashed ring, no disc, no gun position';
  var PRESS_BASIS = 'measured on 321 own shots of 11.11.2026: the server reticle of the press exact in 58 %, ' +
    'otherwise the neighbouring tick (outputs/aim-circles-from-replay-2026-11-11.md)';

  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function norm3(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function atIndex(times, clock) { return bisectRight(times, clock + EPS) - 1; }
  function f32(x) { return Math.fround(x); }   // array('f') keeps 32-bit floats

  // The three aim series of one battle (0x1a, 0x39, 0x1f), fed in stream order (replay_aim.Track).
  function AimTrack() { this.markerT = []; this.marker = []; this.serverT = []; this.server = []; this.ticks = []; this.netT = []; this.ping = []; }
  AimTrack.KINDS = { client_gun_marker: 1, server_gun_marker: 1, net_stats: 1 };
  AimTrack.prototype.feed = function (ev) {
    var kind = ev.ev, t = float(ev.t || 0.0), values;
    if (kind === 'client_gun_marker') {
      values = [].concat(ev.point, [ev.markerDiameter, ev.dualAccDiameter], ev.markerPosition, ev.markerDirection,
        [ev.arcadeDiameter, ev.dualAccSize], ev.spg);
      if (values.length !== 15) return;
      this.markerT.push(t);
      Array.prototype.push.apply(this.marker, values.map(function (x) { return f32(float(x)); }));
    } else if (kind === 'server_gun_marker') {
      values = [].concat(ev.gunPosition, ev.shotVector, [ev.dispersion]);
      if (values.length !== 7) return;
      this.serverT.push(t);
      Array.prototype.push.apply(this.server, values.map(function (x) { return f32(float(x)); }));
      this.ticks.push(pyInt(ev.tick || 0));
    } else if (kind === 'net_stats') {
      this.netT.push(t);
      this.ping.push(float(ev.ping || 0));
    }
  };
  AimTrack.prototype.sample = function (j) { return this.marker.slice(15 * j, 15 * j + 15); };
  AimTrack.prototype.update = function (k, start) {
    var v = this.server.slice(7 * k, 7 * k + 7);
    var out = { origin: v.slice(0, 3), vector: v.slice(3, 6), dispersionAngle: v[6], tick: this.ticks[k] };
    if (start !== null && start !== undefined) out.gameTime = float(start) + this.serverT[k];
    return out;
  };
  AimTrack.prototype.fromServer = function (j) {
    var m = this.marker.slice(15 * j, 15 * j + 15);
    if (Math.hypot(m[8], m[10]) < 1e-6) return false;
    var azimuth = Math.atan2(m[8], m[10]);
    var k = atIndex(this.serverT, this.markerT[j]);
    for (var kk = Math.max(0, k - SERVER_SPREAD[0]); kk < Math.min(this.serverT.length, k + SERVER_SPREAD[1] + 1); kk++) {
      var v = this.server.slice(7 * kk + 3, 7 * kk + 6);
      if (Math.hypot(v[0], v[2]) < 1e-6) continue;
      var d = Math.atan2(v[0], v[2]) - azimuth;
      if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) <= SAME_AZIMUTH) return true;
    }
    return false;
  };
  AimTrack.prototype.serverShown = function (clock) {
    var lo = bisectLeft(this.markerT, clock - SHOWN_WINDOW[0]), hi = bisectRight(this.markerT, clock + SHOWN_WINDOW[1]), n = 0;
    for (var j = lo; j < hi; j++) if (this.fromServer(j)) n++;
    return [hi - lo, n];
  };
  AimTrack.prototype.disc = function (clock, origin, start) {
    var k0 = atIndex(this.serverT, clock - BEFORE), self = this, k;
    if (!this.serverT.length) return null;
    var pick = null, how = 'origin';
    function gap(k) { return norm3(sub3(self.server.slice(7 * k, 7 * k + 3), origin)); }
    for (k = k0; k > Math.max(-1, k0 - DISC_BACK - 1); k--) if (gap(k) <= ORIGIN_GAP) { pick = k; break; }
    if (pick === null) {
      how = 'nearest';
      var best = null;
      for (k = Math.max(0, k0 - DISC_BACK); k < Math.min(this.serverT.length, k0 + 2); k++) if (best === null || gap(k) < best[1]) best = [k, gap(k)];
      if (best === null) return null;
      pick = best[0];
    }
    var out = this.update(pick, start);
    out.gap = round6(norm3(sub3(out.origin, origin)));
    out.from = how;
    return out;
  };
  AimTrack.prototype.block = function (clock, origin, start, salvo) {
    if (salvo === undefined) salvo = 1;
    function game(c) { return start === null || start === undefined ? null : float(start) + c; }
    var i = atIndex(this.netT, clock);
    var ping = i >= 0 ? this.ping[i] / 1000.0 : null;
    var delta = ping !== null ? ping + PRESS_EXTRA : PRESS_NO_PING;
    var press = clock - delta;
    var block = { format: AIM_FORMAT, source: SOURCE,
      press: { gameTime: game(press), tracerGameTime: game(clock), ping: ping, delta: delta, rule: ping !== null ? RULE : RULE_NO_PING, basis: PRESS_BASIS },
      limits: AIM_LIMITS.slice(), absent: AIM_ABSENT.slice() };
    if (salvo > 1) block.salvo = salvo;
    var k = atIndex(this.serverT, press);
    if (k >= 0) {
      var update = this.update(k, start);
      block.lastServerGunUpdate = update;
      block.gunOrigin = update.origin.slice();
    } else block.limits.push(LIMIT_NO_SERVER);
    var j = atIndex(this.markerT, press);
    if (j >= 0) {
      var m = this.sample(j), when = game(this.markerT[j]);
      var shownCount = this.serverShown(press), samples = shownCount[0], sameN = shownCount[1];
      var shown = k >= 0 && samples > 0 && sameN >= SHOWN_SHARE * samples, client;
      block.markerSource = shown ? 'server reticle' : 'client reticle';
      block.markerCheck = { samples: samples, fromServer: sameN };
      block.desiredPoint = m.slice(0, 3);
      if (shown) {
        block.serverMarker = { position: m.slice(5, 8), direction: m.slice(8, 11), diameter: m[3], dualAccDiameter: m[4], from: '0x1a fields 3-10 at the press' };
        client = { position: m.slice(0, 3), direction: m.slice(8, 11), diameter: m[11], approximate: true,
          from: '0x1a: the point under the cursor (0-2), the arcade reticle diameter (11)' };
      } else {
        block.limits.push(LIMIT_HIDDEN);
        // field 3 is metres at its own point (5-7): the same angle carried to the cursor point's distance
        var diameter = m[3], gun = block.gunOrigin;
        if (gun !== undefined && norm3(sub3(m.slice(5, 8), gun)) > NEAR) diameter = round6(m[3] * norm3(sub3(m.slice(0, 3), gun)) / norm3(sub3(m.slice(5, 8), gun)));
        client = { position: m.slice(0, 3), direction: m.slice(8, 11), diameter: diameter, approximate: true,
          from: '0x1a: the point under the cursor (0-2), the client reticle angle (3 at 5-7: no server one)' };
      }
      if (when !== null) { client.gameTime = when; if (block.serverMarker) block.serverMarker.gameTime = when; }
      block.clientMarker = client;
    }
    var disc = origin !== null && origin !== undefined ? this.disc(clock, origin, start) : null;
    if (disc !== null) block.shotUpdate = disc;
    var around = this.around(clock, start);
    if (Object.keys(around).length) block.shotUpdates = around;
    return block;
  };
  AimTrack.prototype.around = function (clock, start) {
    var k0 = atIndex(this.serverT, clock - BEFORE), out = {};
    if (k0 >= 0) out.before = this.update(k0, start);
    if (k0 + 1 >= 0 && k0 + 1 < this.serverT.length) out.after = this.update(k0 + 1, start);
    return out;
  };

  // ---- the poses (replay_scene.Tracks), kept as the store keeps them (replay_run.poses_json) -------------------------
  function Tracks() { this.times = new Map(); this.values = new Map(); this.gunTimes = new Map(); this.gunCodes = new Map();
    this.own = { yaw: [[], []], pitch: [[], []] }; this.compact = new Map(); this.lives = new Map(); }
  Tracks.prototype.position = function (vid, t, pos, yaw, pitch, roll) {
    if (!this.times.has(vid)) { this.times.set(vid, []); this.values.set(vid, []); }
    var v = [float(pos[0]), float(pos[1]), float(pos[2]), float(yaw), float(pitch), float(roll)];
    this.times.get(vid).push(float(t));
    Array.prototype.push.apply(this.values.get(vid), v);
  };
  Tracks.prototype.gun = function (vid, t, code) {
    if (code === null || code === undefined) return;
    if (!this.gunTimes.has(vid)) { this.gunTimes.set(vid, []); this.gunCodes.set(vid, []); }
    var c = pyInt(code);
    this.gunTimes.get(vid).push(float(t));
    this.gunCodes.get(vid).push(c);
  };
  Tracks.prototype.ownAngle = function (which, t, value) { var tv = this.own[which]; tv[0].push(float(t)); tv[1].push(float(value)); };
  // a vehicle's descriptor at replay clock t: the entity's publicInfo (listed false) or the arena list's row (listed true);
  // each id keeps its lives [t, descriptor, [nation, type id] or null, from the entity]
  Tracks.prototype.public = function (vid, compact, t, vehicle, listed) {
    var txt = truthy(compact) ? compactText(compact) : null;
    if (!txt) return;
    if (!listed) this.compact.set(vid, txt);
    if (!this.lives.has(vid)) this.lives.set(vid, []);
    var lives = this.lives.get(vid), last = lives[lives.length - 1];
    var sameLife = lives.length > 0 && (vehicle !== null && last[2] !== null ? last[2][0] === vehicle[0] && last[2][1] === vehicle[1] : last[1] === txt);
    if (!sameLife) lives.push([float(t || 0.0), txt, vehicle, !listed]);
    else if (!listed) {
      if (last[3] && last[1] !== txt) lives.push([float(t || 0.0), txt, vehicle, true]);
      else { last[1] = txt; last[3] = true; }
    }
  };
  Tracks.prototype.json = function (player, serverStart, info) {
    var compact = new Map(this.compact), self = this;
    (info || []).forEach(function (row) {
      try {
        var vid = pyInt(get(row, 'vehicleID'));
        if (!compact.has(vid) && truthy(get(row, 'compDescr'))) compact.set(vid, compactText(row.compDescr));
      } catch (e) { /* skipped, as the Python */ }
    });
    function sorted(m) { return Array.from(m.keys()).sort(function (a, b) { return a - b; }); }
    return { format: POSES_FORMAT, playerVehicleId: player, serverTimeAtStart: serverStart,
      positions: sorted(this.times).map(function (v) { return [v, f32text(self.times.get(v)), f32text(self.values.get(v))]; }),
      guns: sorted(this.gunTimes).map(function (v) { return [v, f32text(self.gunTimes.get(v)), self.gunCodes.get(v).slice()]; }),
      ownYaw: [f32text(this.own.yaw[0]), f32text(this.own.yaw[1])],
      ownPitch: [f32text(this.own.pitch[0]), f32text(this.own.pitch[1])],
      compact: sorted(compact).map(function (v) { return [v, compact.get(v)]; }),
      lives: sorted(this.lives).map(function (v) { return [v, self.lives.get(v).map(function (l) { return [l[0], l[1]]; })]; }) };
  };

  // ---- the converter (replay_records.Converter) ---------------------------------------------------------------------
  function Converter(o) {
    o = o || {};
    this.session = o.session === undefined ? 'replay' : o.session;
    this.tracks = o.poses ? new Tracks() : null;
    this.poses = null;
    this.header = o.header || {};
    this.clientVersion = o.clientVersion === undefined ? null : o.clientVersion;
    this.recorderVersion = o.recorderVersion === undefined ? null : o.recorderVersion;
    this.names = o.names || new Names();
    this.vehicleNames = o.vehicleNames || {};
    this.arena = null; this.player = null; this.controlling = null; this.ownSeen = false; this.serverStart = null;
    this.base = {}; this.started = false; this.held = []; this.out = [];
    this.seq = { hit: 0, shot: 0, crit: 0 };
    this.stats = { events: 0, records: {}, skipped: {} };
    this.info = null; this.public = new Map(); this.rosterLast = null; this.at = null;
    this.modifiers = new Map(); this.fires = new Map(); this.burning = new Map(); this.damageLists = new Map(); this.seen = new Map();
    this.tracers = new Map();
    this.present = new Set(); this.siege = new Map(); this.sieged = new Set(); this.mechanic = new Map(); this.componentOf = new Map();
    this.contact = null; this.rams = new Map(); this.written = new Map();
    this.aim = new AimTrack(); this.ownShots = [];
    this.areas = new Map();
  }
  var C = Converter.prototype;
  C.count = function (key, field) { var s = this.stats[field || 'records']; s[key] = (s[key] || 0) + 1; };
  C.gameTime = function (t) { return this.serverStart === null || this.serverStart === undefined ? null : float(this.serverStart) + float(t); };
  C.put = function (r) {
    this.out.push(r);
    this.count(r.type === 'battle' || r.type === 'roster' || r.type === 'hit' ? r.type : r.type + ':' + r.event);
  };
  C.event = function (kind, event, t, values) {
    this.seq[kind] += 1;
    var r = { schema: 1, type: kind, event: event, id: (kind === 'crit' ? 'c' : 's') + this.seq[kind] };
    var when = this.gameTime(t);
    if (when !== null) r.gameTime = when;
    if (kind === 'crit' && this.player !== null) r.playerVehicleId = this.player;
    Object.assign(r, values);
    this.put(r);
    return r;
  };

  // header
  C.ready = function () { return this.arena !== null && this.player !== null && this.serverStart !== null && this.serverStart !== undefined; };
  C.writeHeader = function () {
    if (this.arena === null) throw new Error('The replay names no arena (no player_base packet)');
    this.started = true;
    var h = this.header;
    var battle = { schema: 1, type: 'battle', id: String(this.arena) + '-' + String(this.session), source: SOURCE,
      replayRecordsFormat: FORMAT, arenaId: String(this.arena), map: text(get(h, 'mapDisplayName')) || 'Unknown map', mode: this.mode() };
    if (this.player !== null) battle.playerVehicleId = this.player;
    if (this.serverStart !== null && this.serverStart !== undefined) battle.replayServerTimeAtStart = this.serverStart;
    if (this.clientVersion !== null) battle.clientVersion = this.clientVersion;
    if (truthy(get(h, 'clientVersionFromXml'))) battle.replayClientVersion = text(h.clientVersionFromXml);
    if (this.recorderVersion !== null) battle.recorderVersion = this.recorderVersion;
    var started = this.startedAt();
    if (started !== null) battle.startedAt = started;
    this.put(battle);
  };
  // the header's local date and time of the recording start, as the epoch of this computer's time zone (time.mktime)
  C.startedAt = function () {
    var stamp = get(this.header, 'dateTime');
    if (!truthy(stamp)) return null;
    var m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(String(stamp));
    if (!m) return null;
    var d = +m[1], mo = +m[2], y = +m[3], H = +m[4], M = +m[5], S = +m[6];
    if (mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate() || H > 23 || M > 59 || S > 61) return null;
    return new Date(y, mo - 1, d, H, M, S).getTime() / 1000;
  };
  C.mode = function () {
    var mode = { read: true }, missing = ['bonusTypeName', 'guiTypeName', 'guiLabel'], self = this;
    [['bonusType', 'arenaBonusType'], ['guiType', 'arenaGuiType'], ['arenaTypeId', 'arenaTypeID']].forEach(function (p) {
      var v = integer(get(self.base, p[1]));
      if (v !== null) mode[p[0]] = v; else missing.push(p[0]);
    });
    [['gameplayName', 'gameplayID'], ['geometryName', 'mapName']].forEach(function (p) {
      if (truthy(get(self.header, p[1]))) mode[p[0]] = text(self.header[p[1]]); else missing.push(p[0]);
    });
    var raw = get(this.base, 'arenaExtraData');
    var extra = raw instanceof Uint8Array ? D.safeUnpickle(raw) : null;
    if (D && extra instanceof D.PyDict) {
      var e = new Map();
      extra.m.forEach(function (kv) { e.set(text(kv[0]), kv[1]); });
      ['queueType', 'battleLevel'].forEach(function (key) {
        var v = e.get(key);
        if (typeof v === 'number' && Number.isInteger(v)) mode[key] = v;
      });
      // the battle's modifiers as the live battle_mode writes them (BACKLOG 138): a random battle's is None, no modifiers
      var descr = e.has('battleModifiersDescr') ? e.get('battleModifiersDescr') : [];
      if (!truthy(descr)) descr = [];
      if (Array.isArray(descr)) mode.battleModifiersDescr = jsonList(descr); else missing.push('battleModifiersDescr');
    } else missing.push('queueType', 'battleLevel', 'battleModifiersDescr');
    mode.unavailable = missing;
    return mode;
  };

  // roster
  C.typeName = function (descr) {
    if (!truthy(descr)) return null;
    var nt; try { nt = parseCompact(descr); } catch (e) { return null; }
    var name = this.vehicleNames instanceof Map ? this.vehicleNames.get(nt[0] + ',' + nt[1]) : this.vehicleNames[nt[0] + ',' + nt[1]];
    return name === undefined ? null : name;
  };
  C.row = function (vid, info, source) {
    var row = { id: vid, player: text(get(info, 'name')), team: get(info, 'team') };
    this.names.vehicle(vid, get(info, 'compDescr'));
    var typeName = this.typeName(get(info, 'compDescr'));
    if (truthy(typeName)) {
      row.type = typeName;
      var short = this.names.shortName(typeName);
      if (truthy(short)) row.name = short;
    }
    if (truthy(integer(get(info, 'maxHealth')))) { row.maxHealth = pyInt(info.maxHealth); row.maxHealthFrom = source; }
    if (truthy(get(info, 'compDescr'))) { var c = compactText(info.compDescr); if (c) row.compactDescriptor = c; }
    if (has(info, 'vehPostProgression')) row.vehPostProgression = truthy(info.vehPostProgression) ? Array.from(info.vehPostProgression) : [];
    if (integer(get(info, 'customRoleSlotTypeId')) !== null) row.customRoleSlotTypeId = pyInt(info.customRoleSlotTypeId);
    if (has(info, 'avatarSessionID')) row.isBot = !truthy(info.avatarSessionID);
    return row;
  };
  C.roster = function () {
    var rows = [], known = new Set(), self = this;
    (this.info || []).forEach(function (info) {
      if (!isDict(info) || integer(get(info, 'vehicleID')) === null) return;
      var vid = pyInt(info.vehicleID);
      known.add(vid);
      rows.push(self.row(vid, info, 'vehiclesInfo'));
    });
    // replays without the vehicles-info component (older clients): the vehicles' own publicInfo, as far as seen
    Array.from(this.public.keys()).sort(function (a, b) { return a - b; }).forEach(function (vid) {
      if (!known.has(vid)) rows.push(self.row(vid, self.public.get(vid), 'vehicle'));
    });
    if (!rows.length || !this.started) return;
    var mine = rows.filter(function (r) { return r.id == self.player; })[0];
    var team = mine ? get(mine, 'team') : null;
    var key = canon([team, rows]);
    if (key === this.rosterLast) return;
    this.rosterLast = key;
    var r = { schema: 1, type: 'roster', playerVehicleId: this.player, playerTeam: team, vehicles: deepCopy(rows) };
    // when the list changed, on the battle's clock (roster.lives, BACKLOG 99)
    var when = this.at === null ? null : this.gameTime(this.at);
    if (when !== null) r.gameTime = when;
    this.put(r);
  };

  // the events
  C.feed = function (ev) {
    this.stats.events += 1;
    var kind = ev.ev;
    if (kind === 'player_base') {
      var props = ev.props || {};
      this.base = props;
      this.arena = integer(get(props, 'arenaUniqueID'));
      if (this.player === null) this.player = integer(text(get(props, 'sessionID')));
    } else if (kind === 'own_vehicle') {
      // 0x22 names the vehicle the client controls; after the player's death it follows the ally he watches. The
      // player's vehicle is the first one, as live; the current one is kept for hitDirection.
      this.controlling = integer(get(ev, 'vehicleId'));
      if (this.player === null || !this.ownSeen) this.player = this.controlling;
      this.ownSeen = true;
    } else if (kind === 'server_time_at_start') {
      this.serverStart = get(ev, 'serverTime');
    }
    if (!this.started) {
      this.held.push(ev);
      if (this.ready() || (ev.t || 0) > 0) {
        var held = this.held; this.held = [];
        this.writeHeader();
        for (var i = 0; i < held.length; i++) this.handle(held[i]);
      }
      return this.drain();
    }
    this.handle(ev);
    return this.drain();
  };
  C.drain = function () { var out = this.out; this.out = []; return out; };
  C.finish = function () {
    if (!this.started && (this.held.length || this.arena !== null)) {
      var held = this.held; this.held = [];
      this.writeHeader();
      for (var i = 0; i < held.length; i++) this.handle(held[i]);
    }
    this.aimBlocks();
    if (this.tracks !== null) this.poses = this.tracks.json(this.player, this.serverStart, this.info);
    return this.drain();
  };
  // each own tracer (no ricochet, the main gun) gets its aim block once the stream is read, on the record already handed out
  C.aimBlocks = function () {
    var shots = this.ownShots, self = this;
    shots.forEach(function (s) {
      var t = s[0], record = s[1];
      var salvo = shots.filter(function (x) { return Math.abs(x[0] - t) < SAME_INSTANT && Array.isArray(x[1].origin); }).map(function (x) { return x[1]; });
      var origin;
      if (salvo.length) {
        origin = [0, 1, 2].map(function (i) {
          return salvo.reduce(function (sum, r) { if (typeof r.origin[i] !== 'number') throw new TypeError('origin'); return sum + r.origin[i]; }, 0) / salvo.length;
        });
      } else origin = get(record, 'origin');
      try { record[AIM_KEY] = self.aim.block(t, origin, self.serverStart, salvo.length); }
      catch (e) { self.count('aim block', 'skipped'); }
    });
    this.ownShots = [];
  };
  // the pose inputs of replay_scene (poses)
  C.track = function (kind, ev, t) {
    var tracks = this.tracks, props;
    if (kind === 'position') {
      if (!truthy(ev.vehicleId)) tracks.position(ev.id, t, ev.pos, ev.yaw, ev.pitch, ev.roll);
    } else if (kind === 'turret_yaw') tracks.ownAngle('yaw', t, ev.value);
    else if (kind === 'gun_pitch') tracks.ownAngle('pitch', t, ev.value);
    else if (ev.entity === 'Vehicle') {
      if (kind === 'entity_create') {
        props = ev.props || {};
        if (has(props, 'gunAnglesPacked')) tracks.gun(ev.id, t, props.gunAnglesPacked);
        if (isDict(props.publicInfo)) this.trackPublic(ev.id, get(props.publicInfo, 'compDescr'), t);
      } else if (kind === 'property') {
        if (ev.name === 'gunAnglesPacked') tracks.gun(ev.id, t, get(ev, 'value'));
        else if (ev.name === 'publicInfo' && isDict(ev.value)) this.trackPublic(ev.id, get(ev.value, 'compDescr'), t);
      }
    }
  };
  C.trackPublic = function (vid, compact, t, listed) {
    if (this.tracks === null || !truthy(compact)) return;
    var vehicle; try { vehicle = parseCompact(compact); } catch (e) { vehicle = null; }
    this.tracks.public(vid, compact, t, vehicle, !!listed);
  };
  C.trackListed = function (t) {
    if (this.tracks === null) return;
    var self = this;
    (this.info || []).forEach(function (info) {
      if (isDict(info) && integer(get(info, 'vehicleID')) !== null && truthy(get(info, 'compDescr'))) self.trackPublic(pyInt(info.vehicleID), info.compDescr, t, true);
    });
  };
  C.handle = function (ev) {
    var kind = ev.ev, t = ev.t || 0.0, self = this;
    this.at = t;
    if (AimTrack.KINDS[kind]) {
      try { this.aim.feed(ev); } catch (e) { this.count('aim ' + kind, 'skipped'); }
      return;
    }
    var name = get(ev, 'name'), props;
    if (this.tracks !== null && (kind === 'position' || kind === 'turret_yaw' || kind === 'gun_pitch' || kind === 'entity_create' || kind === 'property')) {
      try { this.track(kind, ev, t); } catch (e) { this.count('pose ' + kind, 'skipped'); }
    }
    if (kind === 'method') {
      var entity = ev.entity, args = ev.args || {};
      if (entity === 'Vehicle') this.vehicleMethod(get(ev, 'id'), name, args, t);
      else if (entity === 'Avatar') this.avatarMethod(name, args, t);
    } else if (kind === 'component') this.component(ev, t);
    else if (kind === 'component_property') this.componentProperty(ev, t);
    else if (kind === 'component_method') this.componentMethod(ev, t);
    else if (ev.entity === 'AreaDestructibles' && (kind === 'entity_create' || kind === 'nested_property')) {
      try { this.destruction(kind, ev, t); } catch (e) { this.count('destruction ' + kind, 'skipped'); }
    } else if (kind === 'component_removed') {
      if (ev.component === 'Fire') {
        var owner = this.fires.has(ev.cid) ? this.fires.get(ev.cid) : get(ev, 'owner');
        this.fires.delete(ev.cid);
        this.fire(owner, 'removed', t);
      }
      var known = this.componentOf.get(ev.cid);
      this.componentOf.delete(ev.cid);
      if (known !== undefined && this.mechanic.has(known[0])) delete this.mechanic.get(known[0])[known[1]];
    } else if ((kind === 'entity_create' || kind === 'entity_properties') && ev.entity === 'Vehicle') {
      props = ev.props || {};
      if (kind === 'entity_create') {
        this.present.add(ev.id);
        this.siege.set(ev.id, integer(get(props, 'siegeState')) || 0);
      } else if (has(props, 'siegeState')) this.siege.set(ev.id, integer(props.siegeState) || 0);
      if (has(props, 'siegeState')) this.sieged.add(ev.id);
      if (has(props, 'publicStateModifiers')) this.modifiers.set(ev.id, truthy(props.publicStateModifiers) ? Array.from(props.publicStateModifiers) : []);
      if (isDict(props.publicInfo)) this.publicInfo(ev.id, props.publicInfo);
    } else if ((kind === 'property' || kind === 'nested_property') && ev.entity === 'Vehicle') {
      if (name === 'siegeState' && kind === 'property') { this.siege.set(ev.id, integer(get(ev, 'value')) || 0); this.sieged.add(ev.id); }
      else if (name === 'publicStateModifiers') this.publicState(ev, t);
      else if (name === 'publicInfo' && kind === 'property' && isDict(ev.value)) this.publicInfo(ev.id, ev.value);
    } else if (kind === 'entity_leave') {
      // Fire.onLeaveWorld calls onDestroy: the live recorder logs the fire as removed when its vehicle leaves; out of the
      // area of interest the live tracer reads no state of him
      var vid = get(ev, 'id');
      this.present.delete(vid);
      this.mechanic.delete(vid);
      Array.from(this.componentOf.entries()).forEach(function (e) { if (e[1][0] === vid) self.componentOf.delete(e[0]); });
      Array.from(this.fires.entries()).forEach(function (e) { if (e[1] === vid) { self.fires.delete(e[0]); self.fire(vid, 'removed', t); } });
    }
  };
  // the map objects broken (BACKLOG 132): each update of a chunk's lists of broken objects as it came
  C.destruction = function (kind, ev, t) {
    if (kind === 'entity_create') {
      var pos = ev.pos || [], dir = ev.dir || [];
      this.areas.set(get(ev, 'id'), pos.length > 1 && dir.length > 0 ? [num(pos[1]), num(dir[0])] : null);
      return;
    }
    var name = get(ev, 'name');
    if (DESTRUCTION_KINDS.indexOf(name) < 0) return;
    var value = ev.value, items = [];
    if (Array.isArray(value)) value.forEach(function (tup) { if (Array.isArray(tup)) items.push(tup.map(function (x) { return Number(pyInt(x)); })); });
    else if (value !== null && value !== undefined && typeof value !== 'object') throw new TypeError('not iterable');
    if (!items.length) return;
    var id = get(ev, 'id');
    var r = { schema: 1, type: 'destruction', event: name, areaId: id, area: this.areas.has(id) ? this.areas.get(id) : null, items: items };
    var when = this.gameTime(t);
    if (when !== null) r.gameTime = when;
    this.put(r);
  };
  C.publicInfo = function (vid, info) { this.public.set(vid, deepCopy(info)); this.roster(); };

  // Vehicle methods: hits, health, extras, ammo bay, splash
  C.vehicleMethod = function (vid, name, a, t) {
    var values, n;
    if (name === 'showDamageFromShot') this.hit(vid, a, t);
    else if (name === 'onHealthChanged') this.health(vid, a, t);
    else if (name === 'onExtraHitted') {
      n = this.names.extra(vid, get(a, 'extraIndex'));
      values = { vehicleId: vid, extraIndex: pyInt(a.extraIndex), point: vec(get(a, 'hitPoint')) };
      if (n[0] !== null && n[0] !== undefined) values.extra = n[0];
      if (n[1] !== null && n[1] !== undefined) values.extraType = n[1];
      this.event('crit', 'extraHit', t, values);
    } else if (name === 'showAmmoBayEffect') {
      values = { vehicleId: vid, mode: pyInt(a.mode), fireballVolume: num(get(a, 'fireballVolume')) };
      var mode = this.names.ammoBayMode(a.mode);
      if (mode !== null && mode !== undefined) values.modeName = mode;
      this.event('crit', 'ammoBay', t, values);
    } else if (name === 'showDamageFromExplosion') {
      this.event('crit', 'explosion', t, { vehicleId: vid, attackerId: pyInt(a.attackerID), center: vec(get(a, 'center')),
        effectsIndex: pyInt(a.effectsIndex), damage: pyInt(a.damage), damageFactor: num(get(a, 'damageFactor')),
        gunInstallationIndex: pyInt(a.gunInstallationIndex) });
    }
  };
  C.hit = function (vid, a, t) {
    this.seq.hit += 1;
    var player = this.player, attacker = get(a, 'attackerID');
    var r = { schema: 1, type: 'hit', id: String(this.seq.hit), source: SOURCE,
      direction: attacker == player ? 'outgoing' : vid == player ? 'incoming' : 'other',
      attackerId: attacker, targetId: vid, damage: get(a, 'damage'), damageFactor: get(a, 'damageFactor'),
      effectsIndex: get(a, 'effectsIndex'), prefabEffectsIndex: get(a, 'prefabEffIndex'),
      lastMaterialIsShield: truthy(get(a, 'lastMaterialIsShield')), shellVelocity: float(get(a, 'shellVelocity')),
      gunInstallationIndex: get(a, 'gunInstallationIndex'), rawHitPoints: [], points: [],
      warnings: [HIT_WARNING], replayAbsent: HIT_ABSENT.slice() };
    var when = this.gameTime(t);
    if (when !== null) r.gameTime = when;
    (truthy(a.hitPoints) ? a.hitPoints : []).forEach(function (p) {
      r.rawHitPoints.push({ networkID: String(getItem(p, 'networkID')), segment: String(getItem(p, 'segment')), params: String(getItem(p, 'params')) });
      // only what the encoding itself says; the calibre as the client computes it (tenths of mm times 0.1, not rounded)
      var point = {};
      ['part', 'effect', 'hitType', 'shellType'].forEach(function (k) { if (has(p, k)) point[k] = p[k]; });
      var params = integer(get(p, 'params'));
      if (params !== null) point.caliber = (Math.floor(Number(params) / 256) & 0xffff) * 0.1;
      point.status = 'replay-raw';
      r.points.push(point);
    });
    this.put(r);
  };
  C.health = function (vid, a, t) {
    var reason = pyInt(get(a, 'attackReasonID') || 0);
    var nw = pyInt(a.newHealth), old = pyInt(a.oldHealth), attacker = pyInt(get(a, 'attackerID') || 0);
    // crit_log.health: a shot's damage is on its hit; only the shot that destroys the vehicle is written
    if (!reason && nw > 0) return;
    var values = { vehicleId: vid, newHealth: nw, oldHealth: old, attackerId: attacker, attackReasonId: reason,
      attackReasonExtId: pyInt(get(a, 'attackReasonExtID') || 0) };
    var name = this.names.constant('ATTACK_REASONS', reason);
    if (name !== null && name !== undefined) values.attackReason = name;
    this.event('crit', 'health', t, values);
    if (reason === this.names.ramReason && attacker && attacker != vid && (this.player == vid || this.player == attacker)) {
      var pair = [Math.min(vid, attacker), Math.max(vid, attacker)], key = pair.join(',');
      this.rams.set(key, [pair, t]);
      if (this.contact !== null && 0 <= t - this.contact.at && t - this.contact.at <= CONTACT_WINDOW) this.writeContact(pair, this.contact, t);
    }
  };

  // Avatar methods: shots, shot results, damaged devices, own contacts
  C.avatarMethod = function (name, a, t) {
    var self = this, values, vid;
    if (name === 'showTracer') this.tracer(a, t);
    else if (name === 'stopTracer') this.endpoint(a, t, 'stop');
    else if (name === 'explodeProjectile') {
      // damagedDestructibles (BACKLOG 132): the map objects broken where the shell ended, raw
      this.endpoint(a, t, 'explosion', { direction: vec(get(a, 'velocityDir')), speed: num(get(a, 'speed')),
        material: pyInt(get(a, 'effectMaterialIndex') || 0),
        damagedDestructibles: Array.from(truthy(a.damagedDestructibles) ? a.damagedDestructibles : [], function (v) { return pyInt(v); }) });
    } else if (name === 'showShotResults') {
      var rows = [];
      (truthy(a.results) ? a.results : []).forEach(function (r) {
        var flags = pyInt(r.hitFlags);
        var row = { vehicleId: pyInt(r.vehicleID), hitFlags: flags, gunInstallationIndex: pyInt(r.gunInstallationIndex) };
        var names = self.names.hitFlags(flags);
        if (names !== null && names !== undefined) row.flagNames = names;
        rows.push(row);
      });
      if (rows.length) this.event('crit', 'shotResults', t, { shooterId: this.player, results: rows });
    } else if (name === 'showOtherVehicleDamagedDevices') {
      vid = pyInt(a.vehicleID);
      var damaged = Array.from(truthy(a.damagedExtras) ? a.damagedExtras : [], function (i) { return pyInt(i); });
      var destroyed = Array.from(truthy(a.destroyedExtras) ? a.destroyedExtras : [], function (i) { return pyInt(i); });
      values = { vehicleId: vid, damagedIdx: damaged, destroyedIdx: destroyed };
      [['damaged', damaged], ['destroyed', destroyed]].forEach(function (f) {
        var named = f[1].map(function (i) { return self.names.extra(vid, i); });
        if (named.every(function (n) { return n[0] !== null && n[0] !== undefined; })) values[f[0]] = named.map(function (n) { return n[0]; });
        if (named.every(function (n) { return n[1] !== null && n[1] !== undefined; })) values[f[0] + 'Types'] = named.map(function (n) { return n[1]; });
      });
      this.event('crit', 'damagedDevices', t, values);
    } else if (name === 'onCollisionWithVehicle') this.collided(a, t);
  };
  C.tracer = function (a, t) {
    var shooter = pyInt(a.shooterID);
    var values = { shooterId: shooter, shotId: String(getItem(a, 'shotID')), isRicochet: truthy(get(a, 'isRicochet')),
      effectsIndex: pyInt(a.effectsIndex), shellTypeIdx: pyInt(a.shellTypeIdx), caliber: num(get(a, 'shellCaliber')),
      origin: vec(get(a, 'refStartPoint')), velocity: vec(get(a, 'velocity')), gravity: num(get(a, 'gravity')),
      maxDistance: num(get(a, 'maxShotDist')), gunIndex: pyInt(a.gunIndex),
      gunInstallationIndex: pyInt(a.gunInstallationIndex), source: 'replay Avatar.showTracer',
      own: shooter == this.player };
    this.shooterState(shooter, values);
    var r = this.event('shot', 'tracer', t, values);
    this.tracers.set(String(a.shotID), r);
    if (values.own && !values.isRicochet && values.gunInstallationIndex === 0) this.ownShots.push([float(t), r]);
  };
  // the live tracer's 'siegeState' and 'gunState' of the shooter, from the packets before this tracer
  C.shooterState = function (shooter, values) {
    if (!this.present.has(shooter)) return;
    var siege = this.names.siegeMode(shooter);
    if (truthy(siege) || ((siege === null || siege === undefined) && this.sieged.has(shooter))) values.siegeState = this.siege.has(shooter) ? this.siege.get(shooter) : 0;
    var components = this.mechanic.get(shooter);
    if (!truthy(components)) return;
    var own = shooter == this.player, wanted = this.names.mechanics(shooter), state = {};
    if (wanted !== null && wanted !== undefined && !(wanted instanceof Set)) wanted = new Set(wanted);
    Object.keys(components).forEach(function (key) {
      var props = components[key];
      (MECHANIC_COMPONENTS[key] || []).forEach(function (e) {
        var mechanic = e[0], prop = e[1], out = e[2], fields = e[3], priv = e[4];
        if ((priv && !own) || (wanted !== null && wanted !== undefined && !wanted.has(mechanic))) return;
        var value = get(props, prop);
        if (value === null) return;
        var item;
        if (fields === null) {
          item = stateValue(value);
          if (item !== null) (state[mechanic] = state[mechanic] || {})[out] = item;
          return;
        }
        if (!isDict(value)) return;
        var packed = {}, any = false;
        fields.forEach(function (f) { var x = stateValue(get(value, f)); if (x !== null) { packed[f] = x; any = true; } });
        if (any) (state[mechanic] = state[mechanic] || {})[out] = packed;
      });
    });
    if (Object.keys(state).length) values.gunState = state;
  };
  C.endpoint = function (a, t, event, extra) {
    var tracer = this.tracers.get(String(getItem(a, 'shotID')));
    if (tracer === undefined) {
      // telemetry.endpoint: a shot end without its tracer is not written (the shell left before it was seen)
      this.count(event + ' without its tracer', 'skipped');
      return;
    }
    var values = { shotId: String(a.shotID), tracerId: tracer.id, shooterId: tracer.shooterId, own: tracer.own, position: vec(get(a, 'endPoint')) };
    var p = values.position, o = tracer.origin;
    if (p === null || o === null || p.concat(o).some(function (x) { return x === null; })) throw new TypeError('segment of None');
    var d0 = p[0] - o[0], d1 = p[1] - o[1], d2 = p[2] - o[2];
    values.segmentDistance = Math.sqrt(0 + d0 * d0 + d1 * d1 + d2 * d2);
    if (extra) Object.assign(values, extra);
    this.event('shot', event, t, values);
  };
  // the own vehicle's contact: kept like crit_log.collided and written only next to a ram tick of the own vehicle
  C.collided = function (a, t) {
    if (this.contact !== null && 0 <= t - this.contact.at && t - this.contact.at < CONTACT_PACE) return;
    this.contact = { at: t, point: vec(get(a, 'point')), energy: num(get(a, 'energy')) };
    var self = this;
    this.rams.forEach(function (pr) { if (0 <= t - pr[1] && t - pr[1] <= CONTACT_WINDOW) self.writeContact(pr[0], self.contact, t); });
  };
  C.writeContact = function (pair, contact, t) {
    var key = pair.join(',');
    if (contact.written || t - (this.written.has(key) ? this.written.get(key) : -1e9) <= CONTACT_WINDOW) return;
    contact.written = true;
    this.written.set(key, t);
    var values = { at: this.gameTime(contact.at), point: contact.point, energy: contact.energy,
      source: 'replay Avatar.onCollisionWithVehicle', pair: pair.slice(), pairFrom: 'ram tick',
      sides: pair.map(function (v) { return { vehicleId: v }; }) };
    this.event('crit', 'collision', contact.at, values);
  };

  // components: own vehicle, fire, vehicles info, gun mechanics
  C.component = function (ev, t) {
    var name = get(ev, 'component'), owner = get(ev, 'owner'), state = ev.state || {};
    var key = String(name === null ? 'None' : name).toLowerCase();
    if (has(MECHANIC_COMPONENTS, key)) {
      if (!this.mechanic.has(owner)) this.mechanic.set(owner, {});
      this.mechanic.get(owner)[key] = deepCopy(Object.assign({}, state));
      this.componentOf.set(get(ev, 'cid'), [owner, key]);
    }
    if (name === 'Fire') {
      this.fires.set(get(ev, 'cid'), owner);
      this.fire(owner, 'appeared', t);
      if (truthy(state.fireInfo)) this.fireInfo(owner, state.fireInfo, t);
    } else if (name === 'AvatarVehiclesInfo') {
      this.info = deepCopy(get(state, 'vehiclesInfo'));
      this.trackListed(t);
      this.roster();
    } else if (name === 'OwnVehicle') {
      var full = deepCopy(truthy(state.vehicleDamageInfoList) ? state.vehicleDamageInfoList : []);
      this.damageLists.set(owner, full);
      if (full.length) {
        // crit_log.damage_info: the whole list again on (re)attaching - history without timing, not a hit
        this.seen.set(owner, Math.max(this.seen.has(owner) ? this.seen.get(owner) : 0, full.length));
        this.event('crit', 'damageInfoReplay', t, { vehicleId: owner, count: full.length });
      }
    }
  };
  C.componentProperty = function (ev, t) {
    var name = get(ev, 'name'), owner = get(ev, 'owner'), comp = get(ev, 'component');
    var key = String(comp === null ? 'None' : comp).toLowerCase();
    if (has(MECHANIC_COMPONENTS, key)) {
      if (!this.mechanic.has(owner)) this.mechanic.set(owner, {});
      var all = this.mechanic.get(owner);
      if (!has(all, key)) all[key] = {};
      all[key][name] = applyUpdate(deepCopy(get(all[key], name)), ev);
    }
    if (comp === 'AvatarVehiclesInfo' && name === 'vehiclesInfo') {
      this.info = applyUpdate(this.info, ev);
      var path = ev.path || [];
      if (path.length < 3 || ROSTER_FIELDS.indexOf(path[path.length - 1]) >= 0 || has(ev, 'slice')) { this.trackListed(t); this.roster(); }
    } else if (comp === 'OwnVehicle' && name === 'vehicleDamageInfoList') this.damageInfo(owner, ev, t);
    else if (comp === 'OwnVehicle' && name === 'isOtherVehicleDamagedDevicesVisible') {
      var value = get(ev, 'value'), status = isDict(value) ? get(value, 'status') : value;
      this.event('crit', 'damagedDevicesVisible', t, { vehicleId: owner, status: pyInt(status) });
    } else if (comp === 'Fire' && name === 'fireInfo' && truthy(ev.value)) this.fireInfo(owner, ev.value, t);
  };
  C.componentMethod = function (ev, t) {
    var comp = get(ev, 'component'), name = get(ev, 'name'), owner = get(ev, 'owner'), a, values;
    if (comp === 'ShotsReceiver' && name === 'receiveShot') {
      // a shell that ends on a map object with this component: sent instead of Avatar.explodeProjectile
      a = Object.assign({}, methodArgs(ev)); a.endPoint = a.hitPoint;
      this.endpoint(a, t, 'explosion', { direction: vec(get(a, 'hitDir')), speed: num(get(a, 'speed')), matKind: pyInt(get(a, 'matKind') || 0),
        damagedDestructibles: Array.from(truthy(a.damagedDestructibles) ? a.damagedDestructibles : [], function (v) { return pyInt(v); }),
        receiver: owner });
      return;
    }
    if (comp !== 'OwnVehicle') return;
    if (name === 'showOwnVehicleHitDirection') {
      a = methodArgs(ev);
      var reason = pyInt(getItem(a, 'attackReasonID'));
      values = { route: 'component', vehicleId: pyInt(a.damagedID), attackerId: pyInt(a.attackerID), damage: pyInt(a.damage),
        crits: pyInt(a.crits), isBlocked: truthy(getItem(a, 'isBlocked')), isShellHE: truthy(getItem(a, 'isShellHE')),
        attackReasonId: reason, hitDirYaw: num(get(a, 'hitDirYaw')), componentVehicleId: owner };
      if (this.controlling !== null) values.controllingVehicleId = this.controlling;
      var decoded = this.names.critMask(pyInt(a.crits));
      if (decoded !== null && decoded !== undefined) values.critsDecoded = decoded;
      var rn = this.names.constant('ATTACK_REASONS', reason);
      if (rn !== null && rn !== undefined) values.attackReason = rn;
      this.event('crit', 'hitDirection', t, values);
    } else if (name === 'onBattleEvents') {
      a = truthy(ev.args) ? ev.args : {};
      var ks = Object.keys(a), events = ks.length === 1 ? a[ks[0]] : get(a, 'events');
      var wanted = this.names.critEvents, rows = [];
      (truthy(events) ? events : []).forEach(function (e) {
        var type = get(e, 'eventType');
        if (wanted.indexOf(type) < 0) return;
        var details = BigInt(pyInt(getItem(e, 'details')));
        rows.push({ eventType: pyInt(e.eventType), eventName: type === wanted[0] ? 'CRIT' : 'RECEIVED_CRIT',
          targetId: pyInt(e.targetID), count: pyInt(e.count), details: details.toString(),
          critsCount: Number((details >> 24n) & 0xFFFFn), attackReasonId: Number((details >> 16n) & 255n),
          shellTypeId: Number((details >> 9n) & 127n), shellIsGold: Number((details >> 8n) & 1n) });
      });
      if (rows.length) this.event('crit', 'battleEvents', t, { route: 'component', vehicleId: owner, events: rows });
    }
  };
  // crit_log.damage_info: one record per list position, once
  C.damageInfo = function (owner, ev, t) {
    var before = truthy(this.damageLists.get(owner)) ? this.damageLists.get(owner) : [];
    var full, start, entries;
    if (!has(ev, 'path')) {
      full = deepCopy(truthy(ev.value) ? ev.value : []); start = 0; entries = truthy(ev.value) ? ev.value : [];
    } else {
      full = applyUpdate(deepCopy(before), ev);
      if (has(ev, 'slice')) { start = ev.slice[0]; entries = truthy(ev.value) ? ev.value : []; }
      else {
        // one element or field changed: the entry at that position is written if not yet
        start = ev.path.length > 1 && typeof ev.path[1] === 'number' && Number.isInteger(ev.path[1]) ? ev.path[1] : null;
        entries = start !== null && start < full.length ? [full[start]] : [];
      }
    }
    this.damageLists.set(owner, full);
    if (!truthy(full)) { this.seen.delete(owner); return; }
    var seen = this.seen.has(owner) ? this.seen.get(owner) : 0;
    if (full.length < seen) seen = 0;
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i], position = start + i;
      if (position < seen) continue;
      var n = this.names.extra(owner, get(entry, 'extraIndex'));
      var values = { vehicleId: owner, position: position, attackerId: pyInt(getItem(entry, 'entityID')),
        damageIndex: pyInt(getItem(entry, 'damageIndex')), extraIndex: pyInt(getItem(entry, 'extraIndex')),
        equipmentId: pyInt(get(entry, 'equipmentID') || 0), damageExtIndex: pyInt(get(entry, 'damageExtIndex') || 0) };
      var code = this.names.constant('DAMAGE_INFO_CODES', entry.damageIndex);
      if (code !== null && code !== undefined) values.damageCode = code;
      if (n[0] !== null && n[0] !== undefined) values.extra = n[0];
      if (n[1] !== null && n[1] !== undefined) values.extraType = n[1];
      this.event('crit', 'damageInfo', t, values);
    }
    if (start !== null) this.seen.set(owner, Math.max(seen, start + entries.length));
  };
  C.fire = function (vid, state, t) {
    if (vid === null || vid === undefined || this.burning.get(vid) === state) return;
    this.burning.set(vid, state);
    this.event('crit', 'fire', t, { vehicleId: vid, state: state });
  };
  C.fireInfo = function (vid, info, t) {
    var n = this.names.extra(vid, get(info, 'deviceExtraIndex'));
    var values = { vehicleId: vid, attackerId: pyInt(getItem(info, 'attackerID')), deviceExtraIndex: pyInt(getItem(info, 'deviceExtraIndex')),
      notificationIndex: pyInt(getItem(info, 'notificationIndex')), equipmentId: pyInt(get(info, 'equipmentID') || 0),
      startTime: num(get(info, 'startTime')) };
    var note = this.names.constant('FIRE_NOTIFICATION_CODES', info.notificationIndex);
    if (note !== null && note !== undefined) values.notification = note;
    if (n[0] !== null && n[0] !== undefined) values.device = n[0];
    if (n[1] !== null && n[1] !== undefined) values.deviceType = n[1];
    this.event('crit', 'fireInfo', t, values);
  };
  C.publicState = function (ev, t) {
    var vid = ev.id, self = this;
    var previous = truthy(this.modifiers.get(vid)) ? this.modifiers.get(vid) : [];
    // the list as the server holds it (slices index into it); the record compares the sets, as crit_log does
    var updated = applyUpdate(previous.slice(), ev);
    var current = truthy(updated) ? Array.from(updated) : [];
    this.modifiers.set(vid, current);
    function minus(a, b) { var sb = new Set(b), out = new Set(); a.forEach(function (x) { if (!sb.has(x)) out.add(x); }); return Array.from(out).sort(function (x, y) { return x - y; }); }
    var added = minus(current, previous), removed = minus(previous, current);
    if (!added.length && !removed.length) return;
    var values = { vehicleId: vid, addedIdx: added.map(function (i) { return pyInt(i); }), removedIdx: removed.map(function (i) { return pyInt(i); }) };
    [['added', added], ['removed', removed]].forEach(function (f) {
      var named = f[1].map(function (i) { return self.names.extra(vid, i); });
      if (named.every(function (n) { return n[0] !== null && n[0] !== undefined; })) values[f[0]] = named.map(function (n) { return n[0]; });
      if (f[0] === 'added' && named.every(function (n) { return n[1] !== null && n[1] !== undefined; })) values.addedTypes = named.map(function (n) { return n[1]; });
    });
    this.event('crit', 'publicState', t, values);
  };

  // ---- whole battles ------------------------------------------------------------------------------------------------
  // The .wotreplay's first JSON block (replay_stream.read_replay's blocks[0]): nothing decrypted.
  function replayHeader(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== 0x11343212 || dv.getUint32(4, true) < 1) return null;
    var size = dv.getUint32(8, true);
    if (12 + size > bytes.length) return null;
    try { return JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(12, 12 + size))); } catch (e) { return null; }
  }
  // The records of one decoded stream (replay_run.decode's lean decode fed to a Converter as it yields):
  // {records (header first, as the recorder would have written them), poses (store shape) or null, stats, decoder}.
  // defs: the decoder's definitions (data/playback/defs-<crc>.js: schema, vehicleNames).
  function fromStream(defs, stream, options) {
    var o = Object.assign({ poses: true }, options || {});
    if (!o.vehicleNames) o.vehicleNames = defs.vehicleNames;
    var schema = defs.schemaObject || (defs.schemaObject = new D.Schema(defs.schema));
    var conv = new Converter(o), out = [];
    var decoder = new D.Decoder(schema, { skip: new Map(LEAN_TYPES), skipProperties: LEAN_PROPERTIES });
    decoder.decode(stream, function (ev) { var r = conv.feed(ev); for (var i = 0; i < r.length; i++) out.push(r[i]); });
    var tail = conv.finish();
    for (var i = 0; i < tail.length; i++) out.push(tail[i]);
    return { records: out, poses: conv.poses, stats: conv.stats,
      decoder: { lastClock: decoder.lastClock, partialBytes: decoder.partialBytes, skipped: decoder.skipped } };
  }

  var api = { FORMAT: FORMAT, POSES_FORMAT: POSES_FORMAT, SOURCE: SOURCE, AIM_KEY: AIM_KEY, LEAN_TYPES: LEAN_TYPES,
    LEAN_PROPERTIES: LEAN_PROPERTIES, GUN_MECHANIC_STATE: GUN_MECHANIC_STATE, Converter: Converter, AimTrack: AimTrack,
    Tracks: Tracks, Names: Names, tableNames: tableNames, fromStream: fromStream, replayHeader: replayHeader,
    applyUpdate: applyUpdate, jsonList: jsonList };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else self.BattleRecords = api;
})();
