/* Bullba Hits' battle assembled in the page from the replay's records (17.12.2026, BACKLOG 131 part D): the battle object
   Hits reads, made of the records web/battle/records.js gives (replay_records.Converter's shape). A PORT of the mod's
   replay_battle.build (with no live record: outside the game there is none), roster.lives, crit_tie.attach_crits and
   damage_log.damage_log, plus the steps of exporter.replay_assemble_steps / publish that shape the published battle
   (the rebuilt scenes beside the hits, every hit's shooter from the replay, the roster's earlier lives, the own builds,
   the crit ties, the damage log; critEvents and rosters not published). Same rules, thresholds and field names as the
   Python; nothing here needs the client's code - what does is an argument (options.client, options.motionOf), and a
   battle assembled without it lacks only those fields.
   Not here: exporter.prepare_hit (the vehicle blocks' fill-ins, model keys, armour - the client's code) and the packing
   into shared definitions (records.pack_battle): the battle returned is the expanded one the page works with.
   BattleAssemble.assemble(records, options) -> {battle, report}; options: {id, stream, notes, poses, scenes, client,
   motionOf} (see assemble). Runs in the page, a Web Worker and node: no DOM. */
(function () {
  'use strict';
  // ---- replay_battle.py ----------------------------------------------------------------------------------------------
  var SOURCE = 'replay', FORMAT = 1;
  var BODY = ['hits', 'shotEvents', 'critEvents', 'warnings', 'roster', 'playerTeam', 'rosters', 'destruction'];
  var DESTRUCTION = 'destruction', DESTRUCTION_FIELDS = ['gameTime', 'event', 'areaId', 'area', 'items'];
  var NEW_ID = { hit: 'r', shot: 'rs', crit: 'rc' };
  var SECOND_SCENE = 'replayScene';
  var NO_LIVE_WARNING = 'No live record of this battle: no hit has its scene (part poses, armour, aim)';
  var AIM_KEY = 'replayAim', AIM_PARTS = ['clientMarker', 'serverMarker', 'lastServerGunUpdate', 'shotUpdate', 'press'];
  var ESTIMATE_KEY = 'replayAimEstimate';

  function has(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  function get(o, k) { var v = o == null ? undefined : o[k]; return v === undefined ? null : v; }   // dict.get: None
  function copy(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function num(v) { return typeof v === 'number' ? v : null; }                                     // numbers.Real, not bool
  function int(v) { return typeof v === 'number' && Number.isInteger(v) ? v : null; }              // numbers.Integral
  function round(x, n) { return Number(x.toFixed(n)); }
  function pystr(v) { return v === null || v === undefined ? 'None' : v === true ? 'True' : v === false ? 'False' : String(v); }

  // replay_aim.attach with no live record: the blocks counted, an old comparison dropped; nothing has a receipt time or a
  // snapshot to compare with (the live record's aimAtTracer, command and gunAfterShot records).
  function attachAim(shots) {
    var blocks = 0;
    shots.forEach(function (t) {
      if (t.event !== 'tracer' || !t.own || t.isRicochet) return;
      var block = t[AIM_KEY];
      if (!isObj(block)) return;
      blocks++;
      delete block.comparison;
      var recv = t.receivedAt, when = t.gameTime;
      if (typeof recv === 'number' && typeof when === 'number') AIM_PARTS.forEach(function (part) {
        var value = block[part];
        if (isObj(value) && typeof value.gameTime === 'number') value.receivedAt = recv + (value.gameTime - when);
      });
    });
    return [blocks, 0];
  }

  // replay_aim_other.count
  function countEstimates(shots) {
    var blocks = shots.filter(function (s) { return s.event === 'tracer' && isObj(s[ESTIMATE_KEY]); });
    return [blocks.length, blocks.filter(function (s) { return has(s[ESTIMATE_KEY], 'circle'); }).length];
  }

  /* replay_battle.build(records, None, battleId): [battle, report]. */
  function build(records, battleId) {
    var header = records.find(function (r) { return r.type === 'battle'; });
    if (!header) throw new Error('Replay records without a battle header');
    var of = function (type) { return records.filter(function (r) { return r.type === type; }); };
    var rosters = of('roster'), hits = of('hit'), shots = of('shot'), crits = of('crit');
    var destruction = of(DESTRUCTION).map(function (r) {
      var d = {}; DESTRUCTION_FIELDS.forEach(function (k) { if (has(r, k)) d[k] = copy(r[k]); }); return d;
    });
    // shots: the replay's, new ids
    var outShots = [], ids = new Map();
    shots.forEach(function (r) {
      var s = copy(r);
      s.id = NEW_ID.shot + pystr(r.id == null ? '' : r.id).replace(/^s+/, '');
      ids.set(r.id === undefined ? null : r.id, s.id);
      outShots.push(s);
    });
    outShots.forEach(function (s) {
      if ((s.event === 'stop' || s.event === 'explosion') && ids.has(get(s, 'tracerId'))) s.tracerId = ids.get(get(s, 'tracerId'));
    });
    var publishedShots = outShots.slice();
    var aim = attachAim(publishedShots), est = countEstimates(publishedShots);
    // hits: the replay's, scene-less
    var outHits = hits.map(function (r) { var h = copy(r); h.id = NEW_ID.hit + pystr(r.id == null ? '' : r.id); return h; });
    // crits: the replay's
    var outCrits = crits.map(function (r) { var c = copy(r); c.id = NEW_ID.crit + pystr(r.id == null ? '' : r.id).replace(/^c+/, ''); return c; });
    // the battle
    var battle = {};
    Object.keys(header).forEach(function (k) { if (BODY.indexOf(k) < 0) battle[k] = copy(header[k]); });
    battle.id = battleId || header.id;
    ['arenaId', 'playerVehicleId'].forEach(function (k) { if (!has(battle, k) && has(header, k)) battle[k] = header[k]; });
    battle.source = SOURCE;
    var report = { format: FORMAT, recordsFormat: get(header, 'replayRecordsFormat'), liveRecord: false,
      hits: outHits.length, hitsWithScene: 0, hitsWithoutScene: outHits.length, shots: outShots.length, shotsMatched: 0,
      liveShotRecordsAttached: 0, crits: outCrits.length, critsMatched: 0, liveOnly: {}, livePublished: {}, clockOffset: null,
      aimBlocks: aim[0], aimCompared: aim[1], aimEstimates: est[0], aimEstimateCircles: est[1] };
    if (destruction.length) report.destruction = destruction.length;
    [['replayServerTimeAtStart', 'serverTimeAtStart'], ['replayClientVersion', 'clientVersion']].forEach(function (kv) {
      if (get(header, kv[0]) !== null) report[kv[1]] = header[kv[0]];
    });
    battle.replay = report;
    var roster = rosters.length ? rosters[rosters.length - 1] : null;
    battle.hits = outHits; battle.shotEvents = publishedShots; battle.critEvents = outCrits; battle.warnings = [NO_LIVE_WARNING];
    if (destruction.length) battle[DESTRUCTION] = destruction;
    if (roster !== null) {
      battle.roster = copy(roster.vehicles || []); battle.playerTeam = get(roster, 'playerTeam'); battle.rosters = rosters;
      if (roster.playerVehicleId) battle.playerVehicleId = roster.playerVehicleId;
    }
    return [battle, report];
  }

  // ---- roster.py -----------------------------------------------------------------------------------------------------
  function clockOffset(records) {
    var offsets = (records || []).filter(function (r) { return isObj(r) && num(r.receivedAt) !== null && num(r.gameTime) !== null; })
      .map(function (r) { return r.receivedAt - r.gameTime; }).sort(function (a, b) { return a - b; });
    return offsets.length ? offsets[Math.floor(offsets.length / 2)] : null;
  }
  function recordTime(record, offset) {
    var when = num(record.gameTime);
    if (when !== null) return when;
    var received = num(record.receivedAt);
    return received !== null && offset !== null ? received - offset : null;
  }
  function eventTimes(hits, events) {
    var times = new Map();
    (hits || []).concat((events || []).filter(function (e) { return isObj(e) && e.event === 'health'; })).forEach(function (record) {
      if (!isObj(record)) return;
      var when = num(record.gameTime);
      if (when === null) return;
      ['targetId', 'attackerId', 'vehicleId'].forEach(function (key) {
        var vid = get(record, key);
        if (vid !== null) { if (!times.has(vid)) times.set(vid, []); times.get(vid).push(when); }
      });
    });
    return times;
  }
  /* roster.lives: the last roster's rows, an id that drove another vehicle before with 'earlier'; null when none has. */
  function lives(rosters, hits, events) {
    rosters = (rosters || []).filter(function (r) { return isObj(r) && Array.isArray(r.vehicles); });
    if (!rosters.length) return null;
    var offset = null;
    if (rosters.some(function (r) { return num(r.gameTime) === null; })) offset = clockOffset((hits || []).concat(events || []));
    var seen = new Map();
    rosters.forEach(function (record) {
      var when = recordTime(record, offset);
      record.vehicles.forEach(function (row) {
        if (!isObj(row) || get(row, 'id') === null) return;
        if (!seen.has(row.id)) seen.set(row.id, []);
        var known = seen.get(row.id), kind = row.type || null, last = known[known.length - 1];
        if (!known.length) known.push({ type: kind, row: row, from: null });
        else if (kind && last.type && kind !== last.type) known.push({ type: kind, row: row, from: when, timed: when !== null });
        else { if (kind && !last.type) last.type = kind; last.row = row; }
      });
    });
    var times = eventTimes(hits, events), out = [], changed = false;
    rosters[rosters.length - 1].vehicles.forEach(function (row) {
      var known = isObj(row) ? seen.get(get(row, 'id')) : undefined;
      if (!known || known.length < 2 || !known.slice(1).every(function (l) { return l.timed; })) { out.push(row); return; }
      var at = times.get(row.id) || [], earlier = [];
      known.slice(0, -1).forEach(function (life, index) {
        var start = life.from, until = known[index + 1].from;
        if (!at.some(function (t) { return (start === null || t >= start) && t < until; })) return;
        var entry = {};
        Object.keys(life.row).forEach(function (k) { if (k !== 'id' && k !== 'earlier') entry[k] = copy(life.row[k]); });
        entry.until = round(until, 3);
        earlier.push(entry);
      });
      if (!earlier.length) { out.push(row); return; }
      row = Object.assign({}, row); row.earlier = earlier; out.push(row); changed = true;
    });
    return changed ? out : null;
  }
  /* roster.row_at: the row of the life in force at `when`. */
  function rowAt(row, when) {
    if (!isObj(row)) return row;
    when = num(when);
    if (when !== null) {
      var life = (row.earlier || []).find(function (l) { return isObj(l) && num(l.until) !== null && when < l.until; });
      if (life) { var out = {}; Object.keys(life).forEach(function (k) { if (k !== 'until') out[k] = life[k]; }); out.id = get(row, 'id'); return out; }
    }
    if (!has(row, 'earlier')) return row;
    var plain = {}; Object.keys(row).forEach(function (k) { if (k !== 'earlier') plain[k] = row[k]; }); return plain;
  }

  // ---- crit_tie.py ---------------------------------------------------------------------------------------------------
  var WINDOW_EXACT = 0.35, WINDOW_STATE = 1.0, FIRE_FOLLOW = 3.0;
  var TIES = ['record', 'unique', 'nearest', 'shared', 'time-only'];
  var CREW = ['commander', 'driver', 'radioman', 'gunner', 'loader'];
  var AT_SHOT = { DEVICE_CRITICAL_AT_SHOT: 'critical', DEVICE_DESTROYED_AT_SHOT: 'destroyed', TANKMAN_HIT_AT_SHOT: 'injured',
    DEATH_FROM_DEVICE_EXPLOSION_AT_SHOT: 'detonated' };
  var AT_SHOT_INDEX = { 3: 'DEVICE_CRITICAL_AT_SHOT', 4: 'DEVICE_DESTROYED_AT_SHOT', 7: 'TANKMAN_HIT_AT_SHOT', 8: 'DEATH_FROM_DEVICE_EXPLOSION_AT_SHOT' };
  var DIRECT = ['ATTACK_IS_DIRECT_PROJECTILE', 'ATTACK_IS_RICOCHET_PROJECTILE'];
  var SPLASH_FLAGS = ['DEVICE_DAMAGED_BY_EXPLOSION', 'CHASSIS_DAMAGED_BY_EXPLOSION', 'GUN_DAMAGED_BY_EXPLOSION', 'FIRE_STARTED'];
  var STUN = 256;

  function effects(hit) {
    return (hit.points || []).filter(function (p) { return isObj(p) && int(p.effect) !== null; }).map(function (p) { return p.effect; });
  }
  function lastCode(hit) { var c = effects(hit); return c.length && (c[c.length - 1] === 5 || c[c.length - 1] === 6) ? c[c.length - 1] : null; }
  function lastPart(hit) { var p = (hit.points || []).filter(isObj); return p.length ? get(p[p.length - 1], 'part') : null; }
  function critKind(kind) { return CREW.indexOf(kind) >= 0 ? 'crew' : 'device'; }
  function rank(tie) { var i = TIES.indexOf(tie); return i >= 0 ? i : TIES.length; }
  function atShot(event) { var code = event.damageCode || AT_SHOT_INDEX[event.damageIndex]; return code && has(AT_SHOT, code) ? AT_SHOT[code] : null; }
  function fireAtShot(event) {
    var note = event.notification || (event.notificationIndex === 0 ? 'DEVICE_STARTED_FIRE_AT_SHOT' : null);
    return note === 'DEVICE_STARTED_FIRE_AT_SHOT';
  }
  function shotRow(row) { return row.attackReasonId === 0 || row.attackReasonId == null; }
  function covers(identified, generic) {
    if (get(identified, 'kind') !== get(generic, 'kind')) return false;
    var kind = get(generic, 'type'), t = get(identified, 'type');
    return t === kind || kind === 'chassis' && (t === 'track' || t === 'wheel') || kind === 'device' && get(identified, 'kind') === 'device';
  }
  function confirm(item, other) {
    if (!item.confirmedBy) item.confirmedBy = [];
    var sources = item.confirmedBy;
    [other.from].concat(other.confirmedBy || []).forEach(function (s) { if (s !== item.from && sources.indexOf(s) < 0) sources.push(s); });
    if (!sources.length) delete item.confirmedBy;
  }
  function less(a, b) { return a[0] !== b[0] ? a[0] < b[0] : a[1] < b[1]; }   // (bool, int) tuples
  function mergeItems(items) {
    var kept = [], keys = new Map();
    items.forEach(function (item) {
      var key = item.kind === 'fire' ? JSON.stringify(['fire', item.state]) : JSON.stringify([item.extra || item.type, item.state]);
      var first = keys.get(key);
      if (first === undefined) { keys.set(key, item); kept.push(item); return; }
      var extra = first.extra || item.extra, weaker;
      if (less([!item.extra, rank(item.tie)], [!first.extra, rank(first.tie)])) {
        weaker = Object.assign({}, first);
        Object.keys(first).forEach(function (k) { delete first[k]; });
        Object.assign(first, item);
      } else weaker = item;
      confirm(first, weaker);
      if (extra) first.extra = extra;
    });
    var identified = kept.filter(function (i) { return i.extra && (i.kind === 'device' || i.kind === 'crew'); }), result = [];
    kept.forEach(function (item) {
      if (item.extra || (item.kind !== 'device' && item.kind !== 'crew')) { result.push(item); return; }
      var covering = identified.filter(function (o) { return covers(o, item); });
      covering.forEach(function (o) { confirm(o, item); });
      if (!covering.length) result.push(item);
    });
    return result;
  }
  function zip() {
    var lists = Array.prototype.slice.call(arguments), n = Math.min.apply(null, lists.map(function (l) { return l.length; })), out = [];
    for (var i = 0; i < n; i++) out.push(lists.map(function (l) { return l[i]; }));
    return out;
  }
  function diff(before, after) {
    var oldDamaged = new Set(before.damagedIdx || []), oldDestroyed = new Set(before.destroyedIdx || []), names = new Map();
    zip(after.damagedIdx || [], zip(after.damaged || [], after.damagedTypes || [])).forEach(function (p) { names.set(p[0], p[1]); });
    zip(after.destroyedIdx || [], zip(after.destroyed || [], after.destroyedTypes || [])).forEach(function (p) { names.set(p[0], p[1]); });
    var fresh = (after.destroyedIdx || []).filter(function (i) { return !oldDestroyed.has(i); }).map(function (i) { return [i, 'destroyed']; })
      .concat((after.damagedIdx || []).filter(function (i) { return !oldDamaged.has(i) && !oldDestroyed.has(i); }).map(function (i) { return [i, 'critical']; }));
    return fresh.map(function (p) { var n = names.get(p[0]); return [n === undefined ? [null, null] : n.map(function (v) { return v === undefined ? null : v; }), p[1]]; });
  }

  /* crit_tie.attach_crits: hit.crits on every hit that has anything; returns the battle's critStats. */
  function attachCrits(hits, events, playerVehicleId) {
    var stats = { events: {}, tied: {}, unmatched: {}, splash: 0, publicExtras: {}, windows: { exact: WINDOW_EXACT, state: WINDOW_STATE } };
    var state = hits.map(function (hit) { delete hit.crits; return { items: [], conflicts: [], mask: null, maskTypes: new Set(), flags: 0, count: 0 }; });
    var byTarget = new Map();
    hits.forEach(function (hit, i) {
      var when = num(hit.gameTime), t = get(hit, 'targetId');
      if (when === null) return;
      if (!byTarget.has(t)) byTarget.set(t, []);
      byTarget.get(t).push([when, i]);
    });
    byTarget.forEach(function (rows) { rows.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); });
    var timed = [];
    (events || []).forEach(function (event) {
      if (!isObj(event)) return;
      var name = pystr(get(event, 'event'));
      stats.events[name] = (stats.events[name] || 0) + 1;
      if (num(event.gameTime) !== null) timed.push(event);
    });
    timed.sort(function (a, b) { return a.gameTime - b.gameTime; });
    function of(name) { return timed.filter(function (e) { return e.event === name; }); }
    function near(target, when, low, high, test) {
      return (byTarget.get(target === undefined ? null : target) || []).filter(function (r) {
        return low <= when - r[0] && when - r[0] <= high && (!test || test(hits[r[1]]));
      }).map(function (r) { return [when - r[0], r[1]]; });
    }
    function nearest(c) { return c.reduce(function (best, x) { return Math.abs(x[0]) < Math.abs(best[0]) ? x : best; }); }
    function minPair(c) { return c.reduce(function (best, x) { return x[0] < best[0] || x[0] === best[0] && x[1] < best[1] ? x : best; }); }
    function mark(event, tied) { var f = tied ? 'tied' : 'unmatched'; stats[f][event.event] = (stats[f][event.event] || 0) + 1; }
    function add(i, item, event, dt, tie) { item.tie = tie; item.dt = round(dt, 3); item.event = get(event, 'id'); state[i].items.push(item); }
    function sameAttacker(event) { return function (h) { return get(h, 'attackerId') === get(event, 'attackerId'); }; }

    // Hit indicator: one event per hit, pairs taken greedily by the smallest |dt|, a damage match first.
    var directions = of('hitDirection'), pairs = [], explosions = of('explosion');
    directions.forEach(function (event, n) {
      if (event.attackReasonId !== 0) return;
      var when = event.gameTime, found = near(event.vehicleId, when, -WINDOW_EXACT, WINDOW_EXACT, sameAttacker(event));
      var dealt = event.isBlocked ? 0 : get(event, 'damage');
      var same = found.filter(function (c) { return get(hits[c[1]], 'damage') === dealt; }), use = same.length ? same : found;
      use.forEach(function (c) { pairs.push([!same.length, Math.abs(c[0]), n, c[1], c[0], use.length]); });
      if (!found.length && event.isShellHE && (Math.trunc(event.crits || 0) & ~STUN) && explosions.some(function (e) {
        return get(e, 'attackerId') === get(event, 'attackerId') && get(e, 'vehicleId') === get(event, 'vehicleId') && Math.abs(e.gameTime - when) <= WINDOW_EXACT;
      })) stats.splash++;
    });
    pairs.sort(function (a, b) { return (a[0] - b[0]) || (a[1] - b[1]); });
    var takenEvents = new Set(), takenHits = new Set();
    pairs.forEach(function (p) {
      var n = p[2], i = p[3], dt = p[4];
      if (takenEvents.has(n) || takenHits.has(i)) return;
      takenEvents.add(n); takenHits.add(i);
      var event = directions[n], s = state[i], tie = p[5] === 1 ? 'unique' : 'nearest';
      s.mask = Math.trunc(event.crits || 0);
      if (p[0]) s.conflicts.push('damage-mismatch');
      var decoded = event.critsDecoded || {};
      [['criticalDevices', 'critical'], ['destroyedDevices', 'destroyed'], ['destroyedTankmen', 'injured']].forEach(function (ss) {
        (decoded[ss[0]] || []).forEach(function (kind) {
          s.maskTypes.add(kind);
          add(i, { kind: ss[0] === 'destroyedTankmen' ? 'crew' : 'device', type: kind, state: ss[1], from: 'hitDirection' }, event, dt, tie);
        });
      });
    });
    directions.forEach(function (event, n) { if (event.attackReasonId === 0) mark(event, takenEvents.has(n)); });

    // Damage report of the own (or watched) vehicle.
    of('damageInfo').forEach(function (event) {
      var st = atShot(event);
      if (st === null) return;
      var found = near(event.vehicleId, event.gameTime, -WINDOW_EXACT, WINDOW_EXACT, sameAttacker(event));
      mark(event, found.length > 0);
      if (!found.length) return;
      var kind = event.extraType || 'other';
      var pool = found.filter(function (c) { return state[c[1]].maskTypes.has(kind); });
      if (!pool.length) pool = found;
      var best = nearest(pool);
      add(best[1], { kind: critKind(kind), type: kind, extra: get(event, 'extra'), state: st, from: 'damageInfo' }, event, best[0], pool.length === 1 ? 'unique' : 'nearest');
    });

    // The fire report of the own vehicle.
    of('fireInfo').forEach(function (event) {
      if (!fireAtShot(event)) return;
      var start = num(event.startTime);
      var found = near(event.vehicleId, start === null ? event.gameTime : start, -WINDOW_EXACT, WINDOW_EXACT, sameAttacker(event));
      mark(event, found.length > 0);
      if (!found.length) return;
      var best = nearest(found);
      add(best[1], { kind: 'fire', type: 'fire', state: 'started', extra: get(event, 'device'), from: 'fireInfo' }, event, best[0], found.length === 1 ? 'unique' : 'nearest');
    });

    // The player's shot results, each entry on its own: type-level only.
    of('shotResults').forEach(function (event) {
      var when = event.gameTime, shooter = event.shooterId || (playerVehicleId === undefined ? null : playerVehicleId), tied = false;
      (event.results || []).forEach(function (row) {
        var names = new Set(row.flagNames || []);
        if (!DIRECT.some(function (f) { return names.has(f); })) {
          if (names.has('ATTACK_IS_EXTERNAL_EXPLOSION') && SPLASH_FLAGS.some(function (f) { return names.has(f); })) stats.splash++;
          return;
        }
        var gun = row.gunInstallationIndex || 0;
        var found = near(row.vehicleId, when, -WINDOW_EXACT, WINDOW_EXACT, function (h) { return get(h, 'attackerId') === shooter && (h.gunInstallationIndex || 0) === gun; });
        if (!found.length) return;
        tied = true;
        var best = nearest(found), i = best[1], dt = best[0], tie = found.length === 1 ? 'unique' : 'nearest';
        state[i].flags |= Math.trunc(row.hitFlags || 0);
        var chassis = names.has('CHASSIS_DAMAGED_BY_PROJECTILE'), gunHit = names.has('GUN_DAMAGED_BY_PROJECTILE');
        if (chassis) add(i, { kind: 'device', type: 'chassis', state: 'damaged', from: 'shotFlags' }, event, dt, tie);
        if (gunHit) add(i, { kind: 'device', type: 'gun', state: 'damaged', from: 'shotFlags' }, event, dt, tie);
        if (names.has('DEVICE_DAMAGED_BY_PROJECTILE') && !chassis && !gunHit) add(i, { kind: 'device', type: 'device', state: 'damaged', from: 'shotFlags' }, event, dt, tie);
        if (names.has('FIRE_STARTED')) add(i, { kind: 'fire', type: 'fire', state: 'started', from: 'shotFlags' }, event, dt, tie);
      });
      mark(event, tied);
    });

    // Battle feedback: a count of crits only.
    of('battleEvents').forEach(function (event) {
      var when = event.gameTime, me = event.vehicleId || (playerVehicleId === undefined ? null : playerVehicleId), tied = false;
      (event.events || []).forEach(function (row) {
        var name = row.eventName || { 6: 'CRIT', 9: 'RECEIVED_CRIT' }[row.eventType];
        if (!shotRow(row)) return;
        var other = get(row, 'targetId'), found;
        if (name === 'CRIT') found = near(other, when, -WINDOW_STATE, WINDOW_STATE, function (h) { return get(h, 'attackerId') === me; });
        else if (name === 'RECEIVED_CRIT') found = near(me, when, -WINDOW_STATE, WINDOW_STATE, function (h) { return get(h, 'attackerId') === other; });
        else return;
        if (!found.length) return;
        tied = true;
        state[nearest(found)[1]].count += Math.trunc(row.critsCount || 0);
      });
      mark(event, tied);
    });

    // The target's damaged-modules panel: the difference of two snapshots of one run around the hit.
    var runs = [];
    of('damagedDevices').forEach(function (event) {
      var last = runs[runs.length - 1];
      if (last && get(last[0], 'vehicleId') === get(event, 'vehicleId')) last.push(event); else runs.push([event]);
    });
    runs.forEach(function (run) {
      var times = run.map(function (e) { return e.gameTime; }), used = new Set(), vid = get(run[0], 'vehicleId');
      (byTarget.get(vid) || []).forEach(function (r) {
        var at = r[0], i = r[1], before = null, after = null, k;
        for (k = 0; k < times.length; k++) if (times[k] <= at) before = k;
        if (before === null) return;
        for (k = before + 1; k < run.length; k++) if (0 < times[k] - at && times[k] - at <= WINDOW_STATE) { after = k; break; }
        if (after === null) return;
        var found = diff(run[before], run[after]);
        if (!found.length) return;
        used.add(after);
        var between = byTarget.get(vid).filter(function (x) { return times[before] <= x[0] && x[0] < times[after]; }).map(function (x) { return x[1]; });
        found.forEach(function (f) {
          var extra = f[0][0], kind = f[0][1] || 'other', st = f[1];
          var item = { kind: critKind(kind), type: kind, extra: extra, state: CREW.indexOf(kind) >= 0 ? 'injured' : st, from: 'snapshotDiff' };
          if (between.length > 1) item.sharedWith = between.filter(function (j) { return j !== i; }).map(function (j) { return get(hits[j], 'id'); });
          add(i, item, run[after], times[after] - at, between.length <= 1 ? 'unique' : 'shared');
        });
      });
      for (var k = 1; k < run.length; k++) {
        if (used.has(k)) mark(run[k], true);
        else if (diff(run[k - 1], run[k]).length) mark(run[k], false);
      }
    });

    // Broken tracks and wheels in a vehicle's public state: by vehicle and time only.
    of('publicState').forEach(function (event) {
      var rows = zip(event.addedIdx || [], event.added || [], event.addedTypes || []);
      var chassis = rows.filter(function (r) { return r[2] === 'track' || r[2] === 'wheel'; }).map(function (r) { return [r[1], r[2]]; });
      rows.forEach(function (r) {
        if (r[2] === 'track' || r[2] === 'wheel') return;
        var key = r[1] || pystr(r[0]);
        stats.publicExtras[key] = (stats.publicExtras[key] || 0) + 1;
      });
      if (!chassis.length) return;
      var found = near(event.vehicleId, event.gameTime, -WINDOW_STATE, WINDOW_STATE);
      mark(event, found.length > 0);
      if (!found.length) return;
      var part0 = found.filter(function (c) { return lastPart(hits[c[1]]) === 0; });
      var best = nearest(part0.length ? part0 : found);
      chassis.forEach(function (c) {
        add(best[1], { kind: 'device', type: c[1], extra: c[0] === undefined ? null : c[0], state: 'destroyed', from: 'publicState' }, event, best[0], 'time-only');
      });
    });

    // Flames that appear on a vehicle, and the ammo-rack effect: the last hit on it within the state window.
    var ticks = of('health').filter(function (e) { return e.attackReasonId === 1; });
    of('fire').forEach(function (event) {
      if (event.state !== 'appeared') return;
      var when = event.gameTime, vehicle = get(event, 'vehicleId'), found = near(vehicle, when, 0, WINDOW_STATE);
      mark(event, found.length > 0);
      if (!found.length) return;
      var tick = ticks.find(function (e) { return get(e, 'vehicleId') === vehicle && 0 < e.gameTime - when && e.gameTime - when <= FIRE_FOLLOW; });
      if (tick) {
        var by = found.filter(function (c) { return get(hits[c[1]], 'attackerId') === get(tick, 'attackerId'); });
        if (by.length) found = by;
      }
      var best = minPair(found);
      add(best[1], { kind: 'fire', type: 'fire', state: 'started', from: 'fireComponent' }, event, best[0], 'time-only');
    });
    of('ammoBay').forEach(function (event) {
      var found = near(event.vehicleId, event.gameTime, 0, WINDOW_STATE);
      mark(event, found.length > 0);
      if (!found.length) return;
      var best = minPair(found);
      add(best[1], { kind: 'ammoBay', type: 'ammoBay', state: event.modeName === 'burnOff' ? 'burnOff' : 'detonated', from: 'ammoBayEffect' }, event, best[0], 'time-only');
    });

    hits.forEach(function (hit, i) {
      var s = state[i], code = lastCode(hit), conflicts = s.conflicts;
      if (s.mask !== null) {
        s.items.forEach(function (item) { if (item.from === 'damageInfo' && !s.maskTypes.has(item.type)) conflicts.push('info-not-in-mask:' + pystr(item.type)); });
        var codes = effects(hit);
        if ((s.mask & ~STUN) && codes.length && codes[codes.length - 1] === 4) conflicts.push('code4-with-mask');
      }
      var items = mergeItems(s.items);
      if (code === null && !items.length && s.mask === null && !s.flags && !s.count) return;
      var crits = { schema: 1, code: code, items: items, conflicts: conflicts };
      if (s.mask !== null) { crits.mask = s.mask; crits.maskTied = true; }
      if (s.flags) crits.flags = s.flags;
      if (s.count) crits.count = s.count;
      hit.crits = crits;
    });
    return stats;
  }

  // ---- damage_log.py -------------------------------------------------------------------------------------------------
  var REASON_NAMES = { 1: 'fire', 2: 'ramming', 3: 'world_collision', 13: 'artillery_eq', 16: 'none', 36: 'ultimate', 56: 'circuit_overload' };
  var SHOT = 'shot', FIRE = 'fire', RAM = 'ramming', HEAL = 'none';
  var TICK_GAP = 1.5, RAM_GAP = 1.0, CONTACT_WINDOW = 1.0, FIRE_CAUSE = 3.0, SAME_TICK = 0.05, CHECK_ROWS = 60;
  var REBORN = {};

  function reasonOf(record) {
    if (record.attackReason) return pystr(record.attackReason);
    var index = int(record.attackReasonId);
    if (index === 0) return SHOT;
    return has(REASON_NAMES, index) ? REASON_NAMES[index] : 'reason' + pystr(index);
  }
  function damageKind(reason) { return reason === RAM ? 'ram' : reason === FIRE ? 'fire' : 'other'; }
  // rows: [when, order, event, reason, old, new]
  function healthRows(events) {
    var rows = [];
    (events || []).forEach(function (event, order) {
      if (!isObj(event) || event.event !== 'health') return;
      var when = num(event.gameTime), old = int(event.oldHealth), now = int(event.newHealth);
      if (when === null || old === null || now === null || get(event, 'vehicleId') === null) return;
      rows.push([when, order, event, reasonOf(event), old, now]);
    });
    rows.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    return rows;
  }
  function dealt(old, now) { return Math.max(0, old - Math.max(now, 0)); }
  function idSet(values) { return JSON.stringify(Array.from(new Set(values.map(function (v) { return JSON.stringify(v === undefined ? null : v); }))).sort()); }
  function groupEpisodes(rows) {
    var open = new Map(), done = [];
    rows.forEach(function (row) {
      var when = row[0], event = row[2], reason = row[3];
      if (reason === SHOT || reason === HEAL || dealt(row[4], row[5]) <= 0) return;
      var vehicle = get(event, 'vehicleId'), attacker = get(event, 'attackerId'), key, gap, pair = null;
      if (reason === RAM) { pair = [vehicle, attacker]; key = JSON.stringify([RAM, idSet(pair)]); gap = RAM_GAP; }
      else { key = JSON.stringify([reason, vehicle, attacker]); gap = TICK_GAP; }
      var episode = open.get(key);
      if (episode !== undefined && (when - episode.rows[episode.rows.length - 1][0] > gap || episode.rows.some(function (r) {
        return r[5] <= 0 && get(r[2], 'vehicleId') === vehicle;
      }))) { episode.closed = true; done.push(episode); episode = undefined; }
      if (episode === undefined) open.set(key, { reason: reason, pair: pair, rows: [row], closed: false });
      else episode.rows.push(row);
    });
    open.forEach(function (e) { done.push(e); });
    done.sort(function (a, b) { return a.rows[0][0] - b.rows[0][0] || a.rows[0][1] - b.rows[0][1]; });
    return done;
  }
  function ramContact(pair, start, end, collisions) {
    var best = null, want = idSet(pair);
    collisions.forEach(function (record) {
      var at = num(record.at);
      if (at === null) at = num(record.gameTime);
      var ids = idSet((record.sides || []).filter(isObj).map(function (s) { return get(s, 'vehicleId'); }));
      if (at === null || ids !== want || !(start - CONTACT_WINDOW <= at && at <= end + CONTACT_WINDOW)) return;
      var score = Math.abs(at - start);
      if (best === null || score < best[0]) best = [score, at, record];
    });
    if (best === null) return null;
    var at = best[1], record = best[2];
    var contact = { at: round(at, 3), dt: round(at - start, 3), source: record.source || 'client physics' };
    var speed = num(record.closingSpeed);
    if (speed !== null) contact.closingSpeed = round(speed, 2);
    var sides = {};
    (record.sides || []).forEach(function (side) {
      if (!isObj(side)) return;
      var out = {};
      ['local', 'parts', 'aim', 'approach'].forEach(function (k) { if (get(side, k) !== null) out[k] = side[k]; });
      sides[pystr(get(side, 'vehicleId'))] = out;
    });
    contact.sides = sides;
    return contact;
  }
  function fireCause(hits, vehicle, attacker, start) {
    var marked = null, fallback = null;
    hits.forEach(function (hit) {
      if (get(hit, 'targetId') !== vehicle) return;
      var at = num(hit.gameTime);
      if (at === null || !(start - FIRE_CAUSE <= at && at <= start + SAME_TICK)) return;
      var items = (hit.crits || {}).items || [];
      if (items.some(function (i) { return isObj(i) && i.kind === 'fire'; }) && (marked === null || at > marked[0])) marked = [at, get(hit, 'id')];
      if (get(hit, 'attackerId') === attacker && (fallback === null || at > fallback[0])) fallback = [at, get(hit, 'id')];
    });
    if (marked !== null) return [marked[1], 'crit'];
    if (fallback !== null) return [fallback[1], 'time'];
    return [null, null];
  }
  function fireMarks(events) {
    var marks = new Map();
    (events || []).forEach(function (event) {
      if (!isObj(event) || event.event !== 'fire') return;
      var when = num(event.gameTime);
      if (when === null) return;
      var v = get(event, 'vehicleId');
      if (!marks.has(v)) marks.set(v, []);
      marks.get(v).push([when, get(event, 'state')]);
    });
    marks.forEach(function (rows) { rows.sort(function (a, b) { return a[0] - b[0] || (String(a[1]) < String(b[1]) ? -1 : String(a[1]) > String(b[1]) ? 1 : 0); }); });
    return marks;
  }
  function idText(event, fallback) { var id = get(event, 'id'); return id ? pystr(id) : fallback; }
  /* damage_log.build_events of a finished battle (now None): one event per fire and other episode, one per damaged
     vehicle of a ram, in time order. */
  function buildEvents(hits, events) {
    var rows = healthRows(events);
    if (!rows.length) return [];
    var collisions = (events || []).filter(function (e) { return isObj(e) && e.event === 'collision'; });
    var marks = fireMarks(events), out = [];
    groupEpisodes(rows).forEach(function (episode) {
      var first = episode.rows[0], last = episode.rows[episode.rows.length - 1], start = first[0], end = last[0];
      var reason = episode.reason, kind = damageKind(reason);
      var event = { id: kind + ':' + idText(first[2], start.toFixed(3)), kind: kind, reason: reason, start: round(start, 3), end: round(end, 3), ticks: episode.rows.length };
      var made = [];
      if (kind === 'ram') {
        var sides = new Map();
        episode.rows.forEach(function (row) {
          var vehicle = get(row[2], 'vehicleId');
          if (!sides.has(vehicle)) sides.set(vehicle, { first: row, damage: 0, ticks: 0, killed: false, healthAfter: null, by: get(row[2], 'attackerId') });
          var side = sides.get(vehicle);
          side.damage += dealt(row[4], row[5]); side.ticks += 1; side.killed = side.killed || row[5] <= 0; side.healthAfter = Math.max(row[5], 0);
        });
        var contact = ramContact(episode.pair, start, end, collisions);
        sides.forEach(function (side, vehicle) {
          var returned = 0;
          sides.forEach(function (o, v) { if (v !== vehicle) returned += o.damage; });
          var ev = Object.assign({}, event, { id: 'ram:' + idText(side.first[2], side.first[0].toFixed(3) + ':' + pystr(vehicle)),
            ticks: side.ticks, attackerId: side.by, targetId: vehicle, damage: side.damage, healthAfter: side.healthAfter,
            collision: event.id, returned: returned });
          if (side.killed) ev.killed = true;
          if (contact) ev.contact = contact;
          made.push([ev, side.first]);
        });
      } else {
        var vehicle = get(first[2], 'vehicleId'), attacker = get(first[2], 'attackerId');
        event.attackerId = attacker; event.targetId = vehicle;
        event.damage = episode.rows.reduce(function (s, r) { return s + dealt(r[4], r[5]); }, 0);
        event.healthAfter = Math.max(last[5], 0);
        if (last[5] <= 0) event.killed = true;
        var whenRow = first;
        if (kind === 'fire') {
          var vm = marks.get(vehicle) || [];
          var began = vm.filter(function (m) { return m[1] === 'appeared' && start - FIRE_CAUSE <= m[0] && m[0] <= start; }).map(function (m) { return m[0]; });
          var ended = vm.filter(function (m) { return m[1] === 'removed' && end - SAME_TICK <= m[0] && m[0] <= end + TICK_GAP; }).map(function (m) { return m[0]; });
          if (began.length) event.start = round(began[began.length - 1], 3);
          if (ended.length) event.end = round(ended[0], 3);
          event.out = event.killed ? 'destroyed' : ended.length ? 'extinguished' : 'unknown';
          var cause = fireCause(hits || [], vehicle, attacker, began.length ? event.start : start);
          if (cause[0] !== null) event.cause = { hitId: cause[0], from: cause[1] };
          whenRow = last;
        }
        made.push([event, whenRow]);
      }
      made.forEach(function (m) {
        var ev = m[0], whenRow = m[1];
        ev.gameTime = round(kind === 'fire' ? ev.end : whenRow[0], 3);
        var received = num(whenRow[2].receivedAt);
        if (received !== null) ev.receivedAt = received;
        out.push(ev);
      });
    });
    out.sort(function (a, b) { return a.gameTime - b.gameTime; });
    return out;
  }
  /* damage_log.check: per vehicle, does the logged damage add up to the HP it lost? */
  function check(hits, events, roster) {
    var rows = new Map();
    (roster || []).forEach(function (row) { if (isObj(row) && get(row, 'id') !== null) rows.set(row.id, row); });
    function maximumAt(vehicle, when) {
      var row = rowAt(rows.get(vehicle), when);
      return isObj(row) ? (int(row.maxHealth) || null) : null;
    }
    var timeline = new Map();
    function push(v, item) { if (!timeline.has(v)) timeline.set(v, []); timeline.get(v).push(item); }
    (hits || []).forEach(function (hit) {
      var when = num(hit.gameTime), damage = int(hit.damage);
      if (when === null || !damage || damage <= 0 || get(hit, 'targetId') === null || hit.synthetic) return;
      push(hit.targetId, [when, 0, 'hit', damage]);
    });
    healthRows(events).forEach(function (r) { push(r[2].vehicleId, [r[0], 1, r[3], [r[4], r[5]]]); });
    var result = { schema: 1, vehicles: 0, intervals: 0, matched: 0, mismatched: 0, missing: 0, surplus: 0, respawns: 0, destroyed: 0, rows: [] };
    function compare(vehicle, since, when, lost, logged, at) {
      result.intervals++;
      var gap = lost - logged;
      if (!gap) { result.matched++; return; }
      result.mismatched++;
      result[gap > 0 ? 'missing' : 'surplus'] += Math.abs(gap);
      if (result.rows.length < CHECK_ROWS) result.rows.push({ vehicleId: vehicle, from: since === null ? null : round(since, 3),
        to: when === null ? null : round(when, 3), lost: lost, logged: logged, at: at });
    }
    timeline.forEach(function (items, vehicle) {
      items.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      var hp = REBORN, pending = 0, since = null, counted = false;
      items.forEach(function (item) {
        var when = item[0], reason = item[2], value = item[3];
        if (hp === REBORN) hp = maximumAt(vehicle, when);
        if (reason === 'hit') { pending += value; return; }
        var old = value[0], now = value[1], before = reason === SHOT ? Math.max(now, 0) : old;
        if (hp !== null) {
          if (pending && pending >= hp && hp - before < pending && reason !== SHOT) result.respawns++;
          else {
            compare(vehicle, since, when, hp - before, pending, since === null ? 'start' : reason);
            if (reason === SHOT) result.destroyed++;
          }
          counted = true;
        }
        hp = Math.max(now, 0); pending = 0; since = when;
        if (now <= 0) hp = REBORN;
      });
      if (hp === REBORN) hp = null;
      if (hp !== null && pending && pending >= hp) { compare(vehicle, since, null, hp, pending, 'destroyed'); result.destroyed++; counted = true; }
      if (counted) result.vehicles++;
    });
    return result;
  }
  /* damage_log.damage_log of a finished battle: [damageEvents, damageCheck]; [[], null] with no health records. */
  function damageLog(hits, events, roster) {
    if (!(events || []).some(function (e) { return isObj(e) && e.event === 'health'; })) return [[], null];
    return [buildEvents(hits, events), check(hits, events, roster)];
  }

  // ---- exporter: every hit's shooter from the replay (replay_shooters, replay_targets, own_builds) --------------------
  // The client's code these need is options.client (the next step feeds it from files):
  //   typeOf(compact) -> the vehicle type name ('germany:G04_PzVI_Tiger_I') of a base64 compact descriptor
  //   shooter(compact, ext) -> {block, shells, candidates: function (effectsIndex, gunSlot) -> [shell], pitchLimits: [lo, hi]}
  //     block = exporter.shooter_block(arena_descr(compact, ext), compact), shells = armor.shot_candidates(descr),
  //     candidates = shot_candidates(descr, effectsIndex, slot), pitchLimits = descr.gun.pitchLimits['absolute'] or null
  //   identity(compact) -> {name, level, class, role, nation, groupTags} (vehicle_identity + shortUserString)
  //   devices(compact) -> {type, devices: [three entry names or null]} (descr_devices)
  // and options.motionOf(poses, vid, t, limits) = replay_scene.motion_of (the replay's packets; web/battle/scene.js).
  var SHOOTER_FROM = 'replay', REPLAY_SHELLS_FROM = 'replay';
  var SHOOTER_ABSENT_MODIFIERS = 'battle modifiers (the stored replay records predate them: the descriptor is built without)';
  var SHOOTER_ABSENT_DEVICES = "the own vehicle's equipment (the stored replay records predate the arena list's descriptor: the descriptor is built without it)";
  var TARGET_IDENTITY_KEYS = ['name', 'level', 'class', 'role', 'nation', 'groupTags'];

  function livesOf(poses, vid) {
    var l = (poses.lives || {})[vid];
    if (l && l.length) return l;
    var c = (poses.compact || {})[vid];
    return c ? [[0.0, c]] : [];
  }
  function compactAt(poses, vid, t) {
    var l = livesOf(poses, vid);
    if (!l.length) return null;
    var i = 0;
    while (i < l.length && Number(l[i][0]) <= t + 1e-6) i++;
    return l[Math.max(i - 1, 0)][1];
  }
  function compactType(text) {   // replay_stream.parse_vehicle_compact_descr[:2] of a base64 descriptor
    var s = typeof atob === 'function' ? atob(text) : Buffer.from(text, 'base64').toString('latin1');
    var header = s.charCodeAt(0), tid = s.charCodeAt(1);
    if (header & 2) tid += s.charCodeAt(2) << 8;
    return ((header >> 4) & 15) + ':' + tid;
  }
  function sameType(a, b) { try { return compactType(a) === compactType(b); } catch (e) { return false; } }
  function shooterRow(row, when, typeName) {
    if (!isObj(row)) return null;
    var life = rowAt(row, when);
    if (!typeName || [null, typeName].indexOf(get(life || {}, 'type')) >= 0) return life;
    var all = [row].concat(row.earlier || []);
    for (var i = 0; i < all.length; i++) if (isObj(all[i]) && all[i].type === typeName) return all[i];
    return life;
  }
  function arenaExt(row, modifiers) {
    var ext = {};
    row = isObj(row) ? row : {};
    if (has(row, 'vehPostProgression')) ext.progression = (row.vehPostProgression || []).slice();
    if (int(row.customRoleSlotTypeId) !== null) ext.slot = row.customRoleSlotTypeId;
    if (modifiers && modifiers.length) ext.modifiers = modifiers;
    return ext;
  }
  /* exporter.replay_shooters: every hit's shooter block, shells and motion from the replay. */
  function replayShooters(battle, poses, modifiers, modifiersKnown, client, motionOf) {
    var report = { made: 0, matched: 0, live: {}, without: {} };
    var start = poses ? get(poses, 'serverTimeAtStart') : null;
    var rows = new Map();
    (lives(battle.rosters, battle.hits, battle.critEvents) || battle.roster || []).forEach(function (r) { if (isObj(r)) rows.set(get(r, 'id'), r); });
    var blocks = new Map(), slots = new Map();
    function fail(hit, reason) {
      if (hit.attacker) { hit.shooterFrom = 'live'; hit.shooterWhy = reason; report.live[reason] = (report.live[reason] || 0) + 1; }
      else { hit.shellStatus = reason; report.without[reason] = (report.without[reason] || 0) + 1; }
    }
    (battle.hits || []).forEach(function (hit) {
      if (!isObj(hit)) return;
      if (!poses) { fail(hit, 'shooter descriptor unavailable: the replay records hold no poses'); return; }
      var shooter = get(hit, 'attackerId'), when = get(hit, 'gameTime'), l = livesOf(poses, shooter), compact, row, ext, made;
      if (!l.length) { fail(hit, 'shooter descriptor not in the replay'); return; }
      if (when === null || start === null) {
        if (l.length > 1) { fail(hit, 'shooter descriptor unavailable: no hit time to tell his vehicles apart'); return; }
        compact = l[0][1];
      } else compact = compactAt(poses, shooter, when - start);
      try {
        row = shooterRow(rows.get(shooter), when, client.typeOf(compact));
        var listed = get(row || {}, 'compactDescriptor');
        if (listed && listed !== compact && sameType(listed, compact)) compact = listed;
        ext = arenaExt(row, modifiers);
        var key = compact + '|' + JSON.stringify(ext);
        if (!blocks.has(key)) blocks.set(key, client.shooter(compact, ext));
        made = blocks.get(key);
      } catch (error) { fail(hit, 'shooter descriptor unavailable: ' + (error && error.message || 'Error')); return; }
      var candidates;
      try {
        var slot = compact + '|' + JSON.stringify(ext) + '|' + get(hit, 'effectsIndex') + '|' + (hit.gunInstallationIndex || 0);
        if (!slots.has(slot)) slots.set(slot, made.candidates(get(hit, 'effectsIndex'), hit.gunInstallationIndex || 0));
        candidates = slots.get(slot);
      } catch (error) { fail(hit, 'shell parameter extraction failed: ' + (error && error.message || 'Error')); return; }
      if (!made.shells || !made.shells.length) { fail(hit, 'no shells in the shooter descriptor'); return; }
      var side = copy(made.block), absent = modifiersKnown ? [] : [SHOOTER_ABSENT_MODIFIERS];
      if (shooter === get(poses, 'playerVehicleId') && !get(row || {}, 'compactDescriptor')) absent.push(SHOOTER_ABSENT_DEVICES);
      if (absent.length) side.absent = absent;
      if (when !== null && start !== null && motionOf) {
        try { var motion = motionOf(poses, shooter, when - start, made.pitchLimits || null); if (motion) side.motion = motion; } catch (e) { /* as the Python: none */ }
      }
      hit.attacker = side;
      hit.availableShells = copy(made.shells); hit.shellCandidates = copy(candidates);
      hit.shellStatus = candidates && candidates.length ? 'matched' : 'no matching shell effects';
      hit.shellsFrom = REPLAY_SHELLS_FROM; hit.shooterFrom = SHOOTER_FROM;
      delete hit.shooterWhy;
      report.made++;
      if (candidates && candidates.length) report.matched++;
    });
    return report;
  }
  /* exporter.replay_targets: the target's identity on each rebuilt scene. */
  function replayTargets(hits, client) {
    var made = 0, known = new Map();
    (hits || []).forEach(function (hit) {
      var target = isObj(hit) ? (hit[SECOND_SCENE] || {}).target : null, compact = isObj(target) ? target.compactDescriptor : null;
      if (!compact) return;
      if (!known.has(compact)) { try { known.set(compact, client.identity(compact)); } catch (e) { known.set(compact, null); } }
      var id = known.get(compact);
      if (!id) return;
      TARGET_IDENTITY_KEYS.forEach(function (k) { if (has(id, k)) target[k] = id[k]; });
      made++;
    });
    return made;
  }
  /* exporter.own_builds: {vehicle type: {devices}} of the player's own vehicles. */
  function ownBuilds(hits, rosters, playerId, client) {
    if (playerId == null || !client || !client.devices) return {};
    var found = [];
    (hits || []).forEach(function (hit) {
      var v = isObj(hit) && hit.attackerId === playerId ? hit.attacker : null;
      if (isObj(v) && v.type && v.compactDescriptor) found.push([pystr(v.type), v.compactDescriptor]);
    });
    (rosters || []).forEach(function (record) {
      ((record || {}).vehicles || []).forEach(function (row) {
        // the replay's rows carry 'compactDescriptor' (the Python reads 'compDescr', which they never have: fixed here, 17.12)
        var own = isObj(row) && typeof row.compDescr === 'string' ? row.compDescr : isObj(row) ? row.compactDescriptor : null;
        if (isObj(row) && row.id === playerId && row.type && typeof own === 'string') found.push([pystr(row.type), own]);
      });
    });
    var out = {}, tried = new Set();
    found.forEach(function (f) {
      var key = JSON.stringify(f);
      if (has(out, f[0]) || tried.has(key)) return;
      tried.add(key);
      var d;
      try { d = client.devices(f[1]); if (pystr(d.type) !== f[0]) return; } catch (e) { return; }
      if (d.devices.some(function (x) { return x; })) out[f[0]] = { devices: d.devices };
    });
    return out;
  }

  // ---- the battle as published (replay_assemble_steps + publish) ------------------------------------------------------
  /* The page's poses record from the store's shape (replay_run.json_poses): lives and descriptors by vehicle id. The
     positions and guns stay as they come (options.motionOf reads them). */
  function posesFromStore(value) {
    if (!value) return null;
    var map = function (rows, f) { var o = {}; (rows || []).forEach(function (r) { o[r[0]] = f(r); }); return o; };
    return { type: 'poses', format: value.format, playerVehicleId: value.playerVehicleId, serverTimeAtStart: value.serverTimeAtStart,
      positions: value.positions, guns: value.guns, ownYaw: value.ownYaw, ownPitch: value.ownPitch,
      compact: map(value.compact, function (r) { return r[1]; }),
      lives: map(value.lives, function (r) { return r[1].map(function (l) { return [Number(l[0]), l[1]]; }); }) };
  }

  /* The battle Hits reads, from the replay's records alone. options:
       id        the battle id (else the header's)
       stream    what the records were decoded from (the 'replay' block's 'stream')
       notes     the battle's warnings about its replay (cut short), appended to its warnings
       poses     the poses record (replay_scene.Tracks), when not among the records
       scenes    {hits: {hit id: scene}, report} - the scenes rebuilt from the replay (web/battle/scene.js), by the ids
                 this assembly gives ('r' + the record's id); each goes under the hit's 'replayScene'
       attachScenes  else (battle, poses) -> report: rebuilds the scenes on the battle as built (web/battle/build.js)
       client    the client's code (above); without it no hit has its shooter block, shells or own builds
       motionOf  replay_scene.motion_of
     Returns {battle, report}: the battle without critEvents and rosters, with roster (its earlier lives), ownBuilds,
     critStats, hits[].crits, damageEvents and damageCheck. */
  function assemble(records, options) {
    options = options || {};
    var built = build(records, options.id), battle = built[0], report = built[1];
    if (options.id) battle.id = options.id;
    if (options.stream) report.stream = Object.assign({}, options.stream);
    var poses = options.poses || records.find(function (r) { return r.type === 'poses'; }) || null;
    if (poses && options.scenes) {
      var stored = options.scenes.hits || {};
      battle.hits.forEach(function (hit) { var s = stored[pystr(hit.id)]; if (s !== undefined) hit[SECOND_SCENE] = s; });
      if (options.scenes.report != null) report.scenes = options.scenes.report;
    } else if (poses && options.attachScenes) {
      // the scenes rebuilt here (web/battle/build.js: scene.js attach on this battle); one that fails leaves none
      try { report.scenes = options.attachScenes(battle, poses); }
      catch (error) { battle.hits.forEach(function (hit) { delete hit[SECOND_SCENE]; }); }
    }
    if (options.client) {
      var mode = (records.find(function (r) { return r.type === 'battle'; }) || {}).mode || {};
      var known = has(mode, 'battleModifiersDescr');
      report.shells = replayShooters(battle, poses, known ? mode.battleModifiersDescr || [] : null, known, options.client, options.motionOf);
      report.targetIdentity = replayTargets(battle.hits, options.client);
    }
    // publish: the roster's earlier lives, the own builds, the crit ties, the damage log
    var rosters = battle.rosters, events = battle.critEvents || [];
    delete battle.rosters;
    var lived = lives(rosters, battle.hits, events);
    if (lived !== null) battle.roster = lived;
    var builds = ownBuilds(battle.hits, rosters, battle.playerVehicleId, options.client);
    if (Object.keys(builds).length) battle.ownBuilds = builds;
    battle.critStats = attachCrits(battle.hits, events, battle.playerVehicleId);
    var log = damageLog(battle.hits, events, battle.roster);
    if (log[0].length) battle.damageEvents = log[0];
    if (log[1]) battle.damageCheck = log[1];
    delete battle.critEvents;
    (options.notes || []).forEach(function (note) { if (battle.warnings.indexOf(note) < 0) battle.warnings.push(note); });
    return { battle: battle, report: report };
  }

  var api = { FORMAT: FORMAT, SECOND_SCENE: SECOND_SCENE, NO_LIVE_WARNING: NO_LIVE_WARNING, assemble: assemble, build: build, lives: lives, rowAt: rowAt,
    attachCrits: attachCrits, damageLog: damageLog, buildEvents: buildEvents, check: check, replayShooters: replayShooters,
    replayTargets: replayTargets, ownBuilds: ownBuilds, posesFromStore: posesFromStore, compactAt: compactAt, livesOf: livesOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else self.BattleAssemble = api;
})();
