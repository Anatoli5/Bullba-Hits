/* Bullba Hits' 3D replay player (19.11.2026): the battle the player draws, built in the page from the battle's replay.
   The port of the mod's playback.py of 18.11 (Collector, Job.assemble, Effects; recycle/mod/local_armor_inspector/
   playback.py), translated as directly as possible; the decoder is decoder.js (ReplayDecoder). Runs in the battle worker
   (battle-page.js) and under node (tests). Inputs, all from the mod (playback.py): the battle's source as it is kept
   (a .wotreplay - decrypted here -, the kept stream.z - inflated here -, or the raw copy), the decoder's definitions and
   the client's vehicle names and damage sticker kinds (one file per client), the battle record's map, mode, start, own
   vehicle and roster, the client's part boxes of this battle (its stored records' statics); and the page's own vehicle
   and model files (data/vehicles, data/models) for the hit points.
   PlaybackBattle.source(kind, bytes, name) -> Promise<stream>; build(defs, info, stream) -> {battle, collector};
   effects(collector, battle, defs, info, docs) -> adds hits, marks, muzzles to the battle. */
(function () {
  'use strict';
  var FORMAT = 15;                // 15, 21.12: a vehicle's player named also from the stream (Onslaught's enemies,
                                  // revealed after the start, were left without a nickname)
                                  // 14, 17.12: the component type base read also from a gapped own vehicle (own hit
                                  // directions of 7 of 95 battles), a shell ended by a map object's ShotsReceiver
                                  // 13, 12.12-13.12 (BACKLOG 142, outputs/onslaught-points-2026-12-12.md): Onslaught's points
                                  // of interest - place, kind and radius (battle.points), their state over time
                                  // (pointStates) and the actions used (pointUses)
                                  // 12, 29.11 (outputs/tracer-gun-agreement-2026-11-29.md): each shot's gunIndex (shotFields
                                  // 19) - which barrel of a twin gun fired it (its shotOffsets entry: battle.js aimAt)
                                  // 11, 28.11 (BACKLOG 132, outputs/shot-objects-2026-11-28.md): each shot's explosion list
                                  // (explodeProjectile damagedDestructibles, decoded: shotFields 18 'objects') - the map
                                  // objects a shell broke at its end (shot-context.js shotObjects)
                                  // 10, 27.11: the tracers' effectsIndex (shotFields 17) and the hits' effectsIndex and
                                  // shellVelocity (hitEventFields 5, 6) - the table of shots and hits (shot-context.js pairShots)
                                  // 9, 23.11 (outputs/follow-wrecks-2026-11-23.md): a create packet's place as a position
                                  // sample, a wreck's re-creation no new life, the arena list's minimap places and isAlive
                                  // 8, 22.11 (NOTEBOOK Y19): a ricochet's tracer apart from its shot's (the same shotID)
                                  // 7: stable recorded tracer ID for cross-window shot links
                                  // (2, 19.11: hitEvents and the tracers' shell fields, for the shots panel - BACKLOG 109;
                                  // 3, 21.11: the player's camera (0x26), for the shot view's first person - NOTEBOOK S2;
                                  // 4, 20.11: the player's reticles a tick (0x1a, 0x39), for the shot view's aim circles - T3)
  // THE DRAW DELAYS (29.11, outputs/tracer-gun-agreement-2026-11-29.md, measured on 106 battles): every vehicle, own
  // included, is drawn at the SERVER's moments of its packets - hull position and angles 0.21 s, turret yaw and gun pitch
  // 0.11 s behind the replay's clock. The tracers' starts put the pivot there (best lag 0.21 s, IQR 0.14-0.25, own and others
  // alike, whatever the packet interval or distance), the hits on the drawn hull at 0.22 s, the gun's direction ~0.10 s; a
  // lag per vehicle is the estimator's noise (shooter side against target side r = -0.08). The one owner: playback.js
  // delayOf / angleLead read it for every pose (scene, marks, muzzles, the shot view, the recorded camera).
  var DELAY = { position: 0.21, angles: 0.11 };
  // THE SHOOTER ON ITS TRACER (29.11, same report): at a shot the drawn gun stands ~0.5 deg off the recorded velocity at any
  // lag (p90 2.5-3 deg, mostly vertical), while the recorded velocity is the server's gun axis within the dispersion (0.10
  // deg median on own shots) and the recorded start its gun position (1 mm). So for a window round each shot the turret
  // and gun are turned until the barrel lies along the recorded velocity and the vehicle is shifted until the gun's pivot
  // stands on the recorded start (aimAt), eased in and out (aimBlend): the tracer leaves the bore along the barrel. The
  // line on the barrel comes first, a visible move second (the user, 29.11). Interpolating the gun's WORLD direction
  // between packets instead (the gun stabilised on its aim) was measured and is worse (others 0.51 -> 0.57 deg median),
  // holding a value between packets sent on change changes nothing - poseInto keeps the relative linear rule. The guns more
  // than 5 deg off (535 of 9 142 shots of 113 battles at these delays, measured 29.11) are, by cause: the shooter not in
  // sight at the shot, so not drawn (357; its last known place a median 168 m from the recorded start) - not moved
  // (aimWhy); in sight but on a HELD position sample (82: spotted by that very shot, its last sample 10-300 s old, the next
  // one 0.1 s after the drawn moment) - posSpan now draws the fresh sample, then moved as any other; the rest (111) are
  // that gun's own shots on a fresh pose - an autocannon's burst (56), a turret mid-turn between 0.1 s packets (51 with a
  // step over 3 deg; 59 with a packet within 0.6 s that matches to 2 deg) - moved whatever the angle. Half the window is
  // AIM_HALF[0] s, longer for a larger turn (AIM_TURN deg/s) or shift (AIM_SLIDE m/s), up to AIM_HALF[1] s; the window
  // (0.25 s whole for small moves), the turn rate and the slide speed are GUESSES (the report: 0.2-0.3 s).
  var AIM_HALF = [0.125, 0.5], AIM_TURN = 60, AIM_SLIDE = 2;
  var DESTRUCTION_KINDS = ['destroyedFragiles', 'destroyedModules', 'fallenTrees', 'fallenColumns'];
  var PIERCED_EFFECTS = [0, 4, 5, 6];
  var CAL_CLASS = [[50, 'small'], [75, 'medium'], [108, 'main'], [1e9, 'large']];
  var NUDGES = [[1, -1], [1, 1], [0, -1], [0, 1], [2, -1], [2, 1]];
  var REPLAY_MAGIC = 0x11343212, ARENA_SCAN = 1 << 16;
  // the run-time decode's skips (replay_run.LEAN_TYPES, LEAN_PROPERTIES): what nothing here reads
  // (0x26, the player's camera, is read since 21.11: the shot view's first person)
  var LEAN_TYPES = [[0x36, 0]];
  var LEAN_PROPERTIES = ['engineMode', 'isStrafing', 'ownVehicleAuxPhysicsData', 'wheelsScroll'];
  var W_DECODE = 'The replay of this battle could not be read (%s)';
  // Whether a 0x1a sample's fields 3-10 are the SERVER reticle: the shell's direction there (8-10) has the azimuth of the shot
  // vector of a 0x39 near it to float precision. The rule and its constants are the mod's (replay_aim.py Track.from_server,
  // SERVER_SPREAD, SAME_AZIMUTH; measured 12.11.2026 on 321 own shots), applied here to the page's own decode.
  var SERVER_SPREAD = [6, 4], SAME_AZIMUTH = 2e-5;

  var D = typeof ReplayDecoder !== 'undefined' ? ReplayDecoder : (typeof require === 'function' ? require('./decoder.js') : null);
  // shot-context.js (ArmorShotContext), the one owner of the explosion list's decode (explosionObjects): the battle worker
  // imports it before this file (battle-page.js), the page loads it, node requires it here. Looked up when first used, as
  // the page loads this file before it.
  var SC = null;
  function shotContext() {
    if (!SC) SC = typeof ArmorShotContext !== 'undefined' ? ArmorShotContext : (typeof require === 'function' ? (require('../shot-context.js'), globalThis.ArmorShotContext) : null);
    return SC;
  }

  function words(w, s) { return w.replace('%s', s); }
  function r3n(x) { return Math.round(x * 1000) / 1000; }
  function r3(a) { return a.map(r3n); }
  function num(x) { return typeof x === 'bigint' ? Number(x) : x; }
  function latin(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return s; }
  function isDict(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array); }
  function b64(u) {
    var s = '', k;
    for (k = 0; k < u.length; k += 0x8000) s += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000));
    return btoa(s);
  }
  function unb64(s) {
    var t = atob(s), n = t.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = t.charCodeAt(i);
    return u;
  }
  function floats(rows, width) {
    var out = new Float32Array(rows.length * width);
    for (var i = 0; i < rows.length; i++) for (var j = 0; j < width; j++) out[i * width + j] = rows[i][j];
    return out;
  }
  function cmpArr(a, b) {
    for (var i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return a.length - b.length;
  }
  function chunkId(x, z) { return ((Math.floor(x / 100) + 127) << 8) | (Math.floor(z / 100) + 127); }
  function turretGun(cd) {
    // (turret id, gun id) of a compact descriptor (base64): header, type id, chassis, engine, fuel tank, radio, turret, gun
    if (!cd) return null;
    var s = atob(cd), p = (s.charCodeAt(0) & 2 ? 3 : 2) + 8;
    if (s.length < p + 4) return null;
    return [s.charCodeAt(p) | s.charCodeAt(p + 1) << 8, s.charCodeAt(p + 2) | s.charCodeAt(p + 3) << 8];
  }

  // ---- the source: as the mod hands it over ---------------------------------------------------------------------------
  var inflate = function (bytes) {  // zlib -> bytes (DecompressionStream: CEF 109 has it; node sets its own)
    var s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Response(s).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  };
  var schedule = null;
  function arenaInStream(data, arena) {
    // replay_source.arena_in_stream: the first 0x00 packet carries the arena id as a little-endian u64
    var want = BigInt(arena), pat = new Uint8Array(8), off = 0, n = Math.min(data.length, ARENA_SCAN), i;
    for (i = 0; i < 8; i++) pat[i] = Number((want >> BigInt(8 * i)) & 255n);
    var dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    while (off + 12 <= n) {
      var size = dv.getUint32(off, true), ptype = dv.getUint32(off + 4, true);
      if (off + 12 + size > data.length) return data.length < ARENA_SCAN ? null : false;
      if (ptype === 0) {
        var p = data.subarray(off + 12, off + 12 + size);
        outer: for (var a = 0; a + 8 <= p.length; a++) { for (var b = 0; b < 8; b++) if (p[a + b] !== pat[b]) continue outer; return true; }
        return false;
      }
      off += 12 + size;
    }
    return data.length < ARENA_SCAN ? null : false;
  }
  function source(kind, bytes, name) {
    if (kind === 'raw') return Promise.resolve(bytes);
    if (kind === 'zlib') return inflate(bytes);
    if (kind !== 'wotreplay') return Promise.reject(new Error(words(W_DECODE, 'a source of kind ' + kind)));
    // replay_run.FinalFile: magic, the JSON blocks, the stream's and the packed sizes, Blowfish, zlib
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== REPLAY_MAGIC) return Promise.reject(new Error(words(W_DECODE, 'not a .wotreplay')));
    var count = dv.getUint32(4, true), off = 8;
    for (var i = 0; i < count; i++) off += 4 + dv.getUint32(off, true);
    if (off + 8 > bytes.length) return Promise.reject(new Error(words(W_DECODE, 'no stream in the replay file')));
    var rawSize = dv.getUint32(off, true), packed = dv.getUint32(off + 4, true);
    if (!schedule) schedule = D.blowfishSchedule(D.REPLAY_KEY);
    var plain = D.decryptStream(bytes.subarray(off + 8), schedule);
    return inflate(plain.subarray(0, packed)).then(function (stream) {
      if (stream.length !== rawSize) throw new Error(words(W_DECODE, 'stream size ' + stream.length + ', the header says ' + rawSize));
      // a replay FILE of the viewer's list (id 'f-...', 19.11) is no battle of Bullba Hits: no arena id to hold it to
      if (!/^f-/.test(name) && arenaInStream(stream, name.split('-', 1)[0]) !== true) throw new Error(words(W_DECODE, 'the kept replay file is of another battle'));
      return stream;
    });
  }

  // ---- what the player draws, from the decoder's events (playback.py Collector) ----------------------------------------
  function Collector() {
    this.created = new Set(); this.pos = new Map(); this.gun = new Map(); this.hp = new Map(); this.sight = new Map();
    this.comp = new Map(); this.tracers = new Map(); this.ends = new Map(); this.live = new Map(); this.periods = []; this.own = null; this.tmax = 0; this.serverStart = null;
    this.area = new Map(); this.destroyed = []; this.hits = []; this.shooting = []; this.stickers = []; this.camera = [];
    this.marker = []; this.server = [];
    this.netName = new Map(); this.scenario = [];   // 21.11: the map scenarios' state entities (NetworkEntity) and starts
    this.empty = new Map(); this.poi = new Map();     // 12.12: EmptyEntity create places, PoiComponent states by owner (poiPoints)
    this.poiRows = []; this.poiUses = []; this.poiTeamUses = []; this.poiCc = new Map();   // 13.12: the points' state changes, the actions used, CaptureControl cid -> point
  }
  function list(m, k) { var v = m.get(k); if (!v) m.set(k, v = []); return v; }
  Collector.prototype.feed = function (ev) {
    var k = ev.ev, t = ev.t || 0, ent = ev.entity, p, a, name, self = this;
    if (t > this.tmax) this.tmax = t;
    if (k === 'entity_create' && ent === 'Vehicle') {
      var vid = ev.id; p = ev.props || {};
      this.created.add(vid);
      list(this.sight, vid).push([t, null]);
      if ('health' in p) list(this.hp, vid).push([t, p.health]);
      // 23.11 (outputs/follow-wrecks-2026-11-23.md, cause 2): the create packet's place is a position sample - a vehicle killed
      // out of sight comes back as a wreck entity that never moves (no position packet). Measured: x = pos[1], y = pos[2],
      // z = dir[0], yaw = dir[1], pitch = dir[2] (43 of 43 creates on Highway 21.11 equal the next position sample); roll 0
      if (ev.pos && ev.dir && ev.pos.length > 2 && ev.dir.length > 2 && Number.isFinite(ev.pos[1]) && Number.isFinite(ev.dir[0]))
        list(this.pos, vid).push([t, ev.pos[1], ev.pos[2], ev.dir[0], ev.dir[1], ev.dir[2], 0]);
      var pi = p.publicInfo || {};
      if (pi.compDescr && !this.comp.has(vid)) this.comp.set(vid, pi.compDescr);
      if ('gunAnglesPacked' in p) { var g = D.decodeGunAngles(p.gunAnglesPacked); list(this.gun, vid).push([t, g[0], g[1]]); }
      (p.damageStickers || []).forEach(function (st) { self.stickers.push([t, vid, BigInt(st.segment), 'create']); });
    } else if (k === 'entity_create' && ent === 'AreaDestructibles') {
      // the create packet's position: x in the decoder's pos[1], z in dir[0] for this entity (measured in the trial)
      var cid = chunkId(ev.pos[1], ev.dir[0]);
      this.area.set(ev.id, cid);
      DESTRUCTION_KINDS.forEach(function (n) {
        ((ev.props || {})[n] || []).forEach(function (tup) { self.destroyed.push([r3n(t), 1, cid, n, tup.map(function (x) { return Math.trunc(num(x)); })]); });
      });
    } else if (k === 'nested_property' && ent === 'AreaDestructibles' && DESTRUCTION_KINDS.indexOf(ev.name) >= 0) {
      ev.value.forEach(function (tup) {
        self.destroyed.push([r3n(t), 0, self.area.has(ev.id) ? self.area.get(ev.id) : null, ev.name, tup.map(function (x) { return Math.trunc(num(x)); })]);
      });
    } else if (k === 'entity_create' && ent === 'EmptyEntity') {
      // 12.12 (BACKLOG 142): an Onslaught point of interest is an EmptyEntity carrying a PoiComponent; its place in the create
      // packet as a vehicle's (x pos[1], y pos[2], z dir[0]) - measured: 43 of 43 points of 10 replays equal the map's UDO
      if (ev.pos && ev.dir && ev.pos.length > 2 && ev.dir.length > 0) this.empty.set(ev.id, [ev.pos[1], ev.pos[2], ev.dir[0]]);
    } else if (k === 'component' && ev.component === 'PoiComponent' && ev.state) {
      var ps = ev.state;
      this.poi.set(ev.owner, { type: num(ps.type), radius: num(ps.radius), status: num((ps.status || {}).statusID) || 1,
        end: num((ps.status || {}).endTime), progress: num(ps.progress) || 0, invader: num(ps.invader) || 0 });
      this.poiState(t, ev.owner);
    } else if (k === 'component_property' && ev.component === 'PoiComponent' && this.poi.has(ev.owner)) {
      // 13.12: status {statusID 1 active / 2 capturing / 3 cooldown, startTime, endTime - server time}, progress 0..100,
      // invader (the capturing vehicle, 0 none) - each change one row of the point's whole state (poiStates)
      var pp = this.poi.get(ev.owner), known = true;
      if (ev.name === 'status' && ev.value) { pp.status = num(ev.value.statusID); pp.end = num(ev.value.endTime); }
      else if (ev.name === 'progress') pp.progress = num(ev.value);
      else if (ev.name === 'invader') pp.invader = num(ev.value);
      else known = false;
      if (known) this.poiState(t, ev.owner);
    } else if ((k === 'component' || k === 'component_removed') && ev.component === 'CaptureControl') {
      // 13.12: a vehicle's CaptureControl 'poiCaptureControl<point>' lives while it captures that point - its capturer when
      // the point's invader is not sent (measured: on his Czech battle of 10.12 the enemy's capture has a CaptureControl
      // and no invader); neither when the capturer is out of the recorder's view (Cliff 10.12)
      var cc = k === 'component' ? /^poiCaptureControl(\d+)$/.exec(ev.label || '') : null;
      var cp = cc ? +cc[1] : this.poiCc.get(ev.cid);
      if (cp != null && this.poi.has(cp)) {
        if (cc) this.poiCc.set(ev.cid, cp); else this.poiCc.delete(ev.cid);
        this.poi.get(cp).capturer = cc ? ev.owner : 0;
        this.poiState(t, cp);
      }
    } else if (k === 'entity_create' && !ev.props && typeof ev.raw === 'string' && POI_EQUIPMENT[poiApplication(ev.raw).equipment]) {
      // 13.12: comp7_core's ApplicationPoint (no .def in the client's list, the decoder hands its create blob raw): an
      // action used at a place - vehicleID, equipmentID, launchTime (server), [level]. Measured: 14 of 14 artillery uses of
      // his 10 Onslaught replays have one, damage (attackReasonID 13, artillery_eq) 3.0 s after it = the equipment's delay
      var ap = poiApplication(ev.raw);
      this.poiUses.push([r3n(t), POI_EQUIPMENT[ap.equipment], ap.vehicle, r3n(ev.pos[1]), r3n(ev.pos[2]), r3n(ev.dir[0])]);
    } else if (k === 'method' && ent === 'TeamInfo' && ev.methodId === 3 && typeof ev.raw === 'string' && ev.raw.length === 12) {
      // 13.12: PoiTeamInfoComponent.onPoiEquipmentUsed(INT32 vehicle, UINT16 equipment) - a dynamic component of the
      // recording team's TeamInfo, its method 3 (raw: not mapped by the decoder); vehicle -1 when not named
      var mb = hexBytes(ev.raw), mv = new DataView(mb.buffer), eq = mv.getUint16(4, true);
      if (POI_EQUIPMENT[eq]) this.poiTeamUses.push([r3n(t), POI_EQUIPMENT[eq], mv.getInt32(0, true)]);
    } else if (k === 'entity_create' && ent === 'NetworkEntity') {
      // 21.11: a map scenario's state entity is named by its prefab ('..._normal.prefab', '..._destroyed.prefab'):
      // its leave / appearance switches the part (mapbuild9.js scenarioSwitches)
      name = (ev.props || {}).name; name = (name && typeof name !== 'string' ? latin(name) : String(name || '')).toLowerCase();   // the decoder gives a STRING as its bytes
      if (/_(normal|destroyed)\.prefab$/.test(name)) { this.netName.set(ev.id, name); this.scenario.push([r3n(t), t <= 0 ? 1 : 0, name, 'create']); }
    } else if (k === 'entity_leave' && this.netName.has(ev.id)) {
      this.scenario.push([r3n(t), 0, this.netName.get(ev.id), 'leave']); this.netName.delete(ev.id);
    } else if ((k === 'component_property' && ev.component === 'SequenceNetworkSync' && ev.name === 'state' && num(ev.value) >= 1) ||
               (k === 'component' && ev.component === 'SequenceNetworkSync' && ev.state && num(ev.state.state) >= 1)) {
      this.scenario.push([r3n(t), 0, '', 'start']);
    } else if (k === 'entity_leave' && this.created.has(ev.id)) {
      var s = this.sight.get(ev.id);
      if (s && s.length && s[s.length - 1][1] === null) s[s.length - 1][1] = t;
    } else if (k === 'position' && this.created.has(ev.id) && !ev.vehicleId) {
      list(this.pos, ev.id).push([t, ev.pos[0], ev.pos[1], ev.pos[2], ev.yaw, ev.pitch, ev.roll]);
    } else if (k === 'property' && ent === 'Vehicle') {
      name = ev.name;
      if (name === 'gunAnglesPacked' && 'turretYaw' in ev) list(this.gun, ev.id).push([t, ev.turretYaw, ev.gunPitchT]);
      else if (name === 'health') list(this.hp, ev.id).push([t, ev.value]);
      else if (name === 'publicInfo' && isDict(ev.value) && ev.value.compDescr) { if (!this.comp.has(ev.id)) this.comp.set(ev.id, ev.value.compDescr); }
      else if (name === 'damageStickers') this.stickerValue(t, ev, 'property');
    } else if (k === 'nested_property' && ent === 'Vehicle' && ev.name === 'damageStickers') {
      this.stickerValue(t, ev, 'nested_property');
    } else if (k === 'method' && ev.name === 'showTracer') {
      a = ev.args;
      // 22.11 (NOTEBOOK Y19, measured on the fixture of 18.11: both ricochets): the server's ricochet goes on under its
      // shot's own shotID - the shot's tracer ends at the armour (stopTracer / explodeProjectile at that tick) and the
      // ricochet's tracer starts there 0.1 s later. Kept apart: the ricochet under 'shotID r n', so the shot keeps its
      // flight from the gun to the contact (it used to be overwritten: the shot lost, its hit given to an older shot)
      var key = a.shotID, n = 0;
      if (a.isRicochet && this.tracers.has(key)) { do { key = a.shotID + 'r' + (++n); } while (this.tracers.has(key)); }
      var chain = this.live.get(a.shotID); if (!chain || !a.isRicochet) this.live.set(a.shotID, chain = []); chain.push(key);
      this.tracers.set(key, [t, a.shooterID, a.refStartPoint.slice(), a.velocity.slice(), a.gravity, a.isRicochet || 0,
        a.shellTypeIdx === undefined ? -1 : a.shellTypeIdx, +(a.shellCaliber || 0), a.effectsIndex === undefined ? null : a.effectsIndex,
        Number.isFinite(+a.gunIndex) ? +a.gunIndex : 0]);
    } else if ((k === 'method' && (ev.name === 'explodeProjectile' || ev.name === 'stopTracer')) ||
        (k === 'component_method' && ev.component === 'ShotsReceiver' && ev.name === 'receiveShot')) {
      // receiveShot (17.12): a shell that ends on a map object with that component, sent instead of explodeProjectile
      a = ev.args;
      // the first tracer of this shotID's chain (the shot, then its ricochets) still without an end takes it
      var ends = this.ends, endKey = (this.live.get(a.shotID) || [a.shotID]).filter(function (k) { return !ends.has(k); })[0];
      // 28.11 (BACKLOG 132): an explosion's damagedDestructibles - the map objects broken where the shell ended (impact or
      // HE splash; not the ones it flew through: outputs/shot-objects-2026-11-28.md B). One UINT32 each, layout fitted on 21
      // of 21 entries: bits 31-16 the chunk id (chunkId above), 15-8 the item index's LOW byte, 7-0 the material kind (71 a
      // tree, 73 a fragile or a structure's first module, 75.. further modules). A stopTracer has no list (null). Decoded by
      // shot-context.js explosionObjects, the same function Hits reads its records with
      var dd = ev.name !== 'stopTracer' ? shotContext().explosionObjects(a.damagedDestructibles || []) : null;
      if (endKey !== undefined) ends.set(endKey, [t, (a.endPoint || a.hitPoint).slice(), dd]);
    } else if (k === 'method' && ent === 'Vehicle' && ev.name === 'showDamageFromShot') {
      a = ev.args;
      var points = (a.hitPoints || []).map(function (q) { return [BigInt(q.segment), +(q.caliber || 0), Math.trunc(num(q.networkID || 0)), q.shellType === undefined ? -1 : q.shellType]; });
      this.hits.push([t, ev.id, a.attackerID === undefined ? null : a.attackerID, points, a.damage,
        a.effectsIndex === undefined ? null : a.effectsIndex, Number.isFinite(a.shellVelocity) ? a.shellVelocity : null]);
    } else if (k === 'method' && ent === 'Vehicle' && ev.name === 'showShooting') {
      a = ev.args;
      this.shooting.push([t, ev.id, a.burstCount, a.shellType]);
    } else if (k === 'server_time_at_start') {
      // packet 0x15: the server's clock at the recording start - a Hits battle made from this replay stamps each event
      // gameTime = this + the packet clock (replay_records.game_time): how a row of the shots panel finds its Hits hit
      if (this.serverStart === null) this.serverStart = ev.serverTime;
    } else if (k === 'arena_period') {
      this.periods.push([r3n(t), ev.period]);
    } else if (k === 'camera') {
      // packet 0x26, one a tick: the replay's own camera - rotation (a unit quaternion x, y, z, w, the game's axes; its
      // +z is the view), offset (the eye minus the followed vehicle's position, world axes), fov (radians: 1.178 arcade,
      // 0.295 / 0.147 / 0.074 sniper). MEASURED 21.11 on Karelia 18.11: in sniper mode the view from vehicle + offset
      // points at the 0x1a cursor point to a dot of 1.0000; the fov taken as vertical (BigWorld's projection) - inferred
      this.camera.push([t].concat(ev.rotation, ev.offset, [ev.fov]));
    } else if (k === 'client_gun_marker') {
      // packet 0x1a, one a tick: the replay controller's gun-marker state (replay_aim.py; docs/KNOWLEDGE.md section 18):
      // 0-2 the point under the cursor, 3 the diameter of the reticle last given to the game, 5-7 its place, 8-10 the
      // shell's direction there (the SERVER reticle while it is shown and updated), 11 the arcade (client) reticle's diameter
      this.marker.push([t].concat(ev.point, [ev.markerDiameter], ev.markerPosition, ev.markerDirection, [ev.arcadeDiameter]));
    } else if (k === 'server_gun_marker') {
      // packet 0x39 of the own vehicle, one a server tick: gun position, shot vector, dispersion half-angle (rad)
      this.server.push([t].concat(ev.gunPosition, ev.shotVector, [ev.dispersion]));
    } else if (k === 'own_vehicle') {
      // the first: after his death 0x22 names the ally his camera watches (MEASURED 19.11 on Karelia 18.11:
      // 2996243 at 0 s, dead at 354.85 s, 2996248 at 389.25 s; tests/test_playback_own.py)
      if (this.own === null) this.own = ev.vehicleId;
    }
  };
  Collector.prototype.stickerValue = function (t, ev, how) {
    var v = ev.value || [], self = this;
    (isDict(v) ? [v] : v).forEach(function (st) { self.stickers.push([t, ev.id, BigInt(st.segment), how]); });
  };

  // ---- the battle's vehicles (replay_stream.Battle: the parts of summary() the player reads) ---------------------------
  function Vehicles(roster, names) {
    this.names = names || {}; this.v = new Map(); this.listed = [];
    var self = this;
    roster.forEach(function (row) { if (row.id !== null && row.id !== undefined) self.v.set(+row.id, { type: row.type, team: row.team, maxHealthHeader: row.maxHealth, player: row.player || null }); });
  }
  Vehicles.prototype.veh = function (eid) {
    var v = this.v.get(eid); if (!v) this.v.set(eid, v = { type: null, team: null, maxHealthHeader: null, player: null }); return v;
  };
  function variantKey(type, compact) {
    if (!compact) return type;
    var crc = -1;
    for (var i = 0; i < compact.length; i++) { crc ^= compact.charCodeAt(i); for (var j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
    return type.replace(':', '-') + '--' + ((crc ^ -1) >>> 0).toString(16);
  }
  // A VEHICLE'S LIVES (22.11, BACKLOG 128): the one place that says which vehicle an id was at a moment. A battle vehicle
  // (one per id) keeps the rows its descriptors were recorded in (`configs`: t, type, compDescr, key, maxHealth, newLife);
  // lives(v) reads them once into spans - one per recorded configuration, in time order - each with its own bounds and its
  // life's (a respawn - another type, or a descriptor after death - starts a new life; an upgrade within a life, as Steel
  // Hunter's, is a new span of the same life). The spans are kept per vehicle object, so a caller compares them by identity.
  // A vehicle with no rows (an older battle) is one span over the whole battle. Nothing else derives a vehicle's lives.
  var livesKept = typeof WeakMap === 'function' ? new WeakMap() : null;
  function lives(v) {
    if (!v) return [];
    var kept = livesKept && livesKept.get(v);
    if (kept) return kept;
    var rows = v.configs && v.configs.length ? v.configs : null, out = [];
    if (!rows) out.push({ index: 0, life: 0, from: -Infinity, until: Infinity, lifeFrom: -Infinity, lifeUntil: Infinity,
      type: v.type, key: v.key, compDescr: v.compDescr, maxHealth: v.maxHealth, newLife: false });
    else {
      var life = -1, lifeFrom = 0;
      rows.forEach(function (c, i) {
        if (!i || c.type !== rows[i - 1].type || c.newLife) { life++; lifeFrom = c.t; }
        out.push({ index: i, life: life, from: c.t, until: i + 1 < rows.length ? rows[i + 1].t : Infinity, lifeFrom: lifeFrom,
          lifeUntil: Infinity, type: c.type, key: c.key, compDescr: c.compDescr, maxHealth: c.maxHealth, newLife: !!c.newLife });
      });
      out.forEach(function (s) { for (var j = s.index + 1; j < out.length; j++) if (out[j].life !== s.life) { s.lifeUntil = out[j].lifeFrom; break; } });
    }
    if (livesKept) livesKept.set(v, out);
    return out;
  }
  // the span standing at t (from - 1e-6 <= t < until - 1e-6), null before the first
  function lifeAt(v, t) {
    var all = lives(v), found = null;
    for (var i = 0; i < all.length; i++) if (all[i].from <= t + 1e-6) found = all[i];
    return found;
  }
  // THE SPOTTING OF A VEHICLE AT t (23.11, NOTEBOOK Z15: why a team row is greyed): v.sight is its [from, until) intervals of
  // replay time in which the replay has its position. {seen: t inside one, last: the end of the last interval that ended by t
  // (null: none), next: the start of the first one after t (null: none)}
  function sightAt(v, t) {
    var s = (v && v.sight) || [], out = { seen: false, last: null, next: null };
    for (var i = 0; i < s.length; i++) {
      if (t >= s[i][0] && t < s[i][1]) out.seen = true;
      else if (s[i][1] <= t) { if (out.last == null || s[i][1] > out.last) out.last = s[i][1]; }
      else if (out.next == null || s[i][0] < out.next) out.next = s[i][0];
    }
    return out;
  }
  function lastAt(a, stride, n, t) { var lo = 0, hi = n - 1, r = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (a[m * stride] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
  // THE DEATHS OF A VEHICLE (29.11, D-134: the user on 1.44 - "the corpse was stolen"): its [from, until) spans of being
  // destroyed. A death is the first health of 0 or less or the arena list's isAlive 0 while alive; only coming back to life
  // ends it - the list's isAlive 1 again, or a new life (a respawn: lives) - never a later health: a wreck's entity created
  // again carries the health it had, above 0 when its crew was lost (drowned, crew knocked out - isCrewActive 0, health
  // kept): measured 2 of 1 035 deaths in his 108 replays came back with 490 and 2000 HP. Kept per vehicle object.
  var deathsKept = typeof WeakMap === 'function' ? new WeakMap() : null;
  function deaths(v) {
    var kept = deathsKept && deathsKept.get(v);
    if (kept) return kept;
    var ev = [], out = [], at = null, i;
    lives(v).forEach(function (s, k) { if (k && s.lifeFrom === s.from && s.lifeFrom > -Infinity) ev.push([s.lifeFrom, 0, 1]); });
    for (i = 0; i < (v.na || 0); i++) ev.push([v.alive[i * 2], 1, v.alive[i * 2 + 1] ? 1 : 0]);
    for (i = 0; i < (v.nh || 0); i++) if (v.hp[i * 2 + 1] <= 0) ev.push([v.hp[i * 2], 2, 0]);
    ev.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });   // at one moment: a new life, then the list, then health
    ev.forEach(function (e) {
      if (!e[2] && at == null) at = e[0];
      else if (e[2] && at != null) { out.push([at, e[0]]); at = null; }
    });
    if (at != null) out.push([at, Infinity]);
    if (deathsKept) deathsKept.set(v, out);
    return out;
  }
  // the moment the vehicle died if it is destroyed at t; null: alive at t, or not known
  function deathAt(v, t) {
    if (!v) return null;
    var d = deaths(v);
    for (var i = 0; i < d.length; i++) if (t >= d[i][0] && t < d[i][1]) return d[i][0];
    return null;
  }
  // THE HP OF A VEHICLE AT t (23.11, outputs/follow-wrecks-2026-11-23.md (e)): its last recorded health at or before t over
  // all its lives; 0 (or that health, when it is 0 or less) while it is destroyed (deathAt); null: not known (no sample yet)
  function hpAt(v, t) {
    if (!v) return null;
    var i = v.hp ? lastAt(v.hp, 2, v.nh || 0, t) : -1, hp = i >= 0 ? v.hp[i * 2 + 1] : null;
    if (deathAt(v, t) != null) return hp != null && hp <= 0 ? hp : 0;
    return hp;
  }
  // WHERE A WRECK STANDS (29.11, D-134): from when its place is known - its death itself when it fell inside one of its sight
  // intervals (the entity in the recording client's world: its place there is the wreck's), else the first position of
  // `track` (its life's) at or after the death (the wreck's entity created when it came into view); null: never known, so
  // never drawn (a vehicle killed where the recording player never saw it is not invented). SIGHT_EPS: the sight
  // intervals are kept to the millisecond, the samples' times are float32 (127.325 against 127.32499694 at Murovanka 27.11).
  var SIGHT_EPS = 1e-3;
  function wreckFrom(v, death, track) {
    if (death == null || !v) return null;
    var s = v.sight || [], i;
    for (i = 0; i < s.length; i++) if (death >= s[i][0] - SIGHT_EPS && death < s[i][1] + SIGHT_EPS) return death;
    var k = track || v, n = k.np || 0, j = k.pos ? lastAt(k.pos, 7, n, death - SIGHT_EPS) + 1 : n;
    return j < n ? k.pos[j * 7] : null;
  }
  // THE MINIMAP PLACE OF A VEHICLE AT t: the arena list's last place given by t {t: since when it stood there, until: when
  // it changed (t itself while it is the current one), x, z (game metres), now: it is the list's current word}; null: none
  function miniAt(v, t) {
    var m = v && v.mini, n = (v && v.nm) || 0, i = m ? lastAt(m, 3, n, t) : -1;
    for (var k = i; k >= 0; k--) if (m[k * 3 + 1] === m[k * 3 + 1]) return { t: m[k * 3], until: k === i ? t : m[(k + 1) * 3], x: m[k * 3 + 1], z: m[k * 3 + 2], now: k === i };
    return null;
  }
  // THE KNOWN PLACES OF A VEHICLE NOT DRAWN (22.12, the user: the vehicles out of range and the last seen ones, muted, as the
  // game's minimap keeps their ghosts). placesOf(v): what the replay says of its place, in time order, read once and kept per
  // vehicle object, so that everything below is a function of t alone (a seek back gives the same):
  //   LEAVE  its last drawn place (a sight interval's end), with the hull's heading;   MINI  a minimap place of the arena list;
  //   ENTER  its first drawn place (a sight interval's start);  GONE  the list's word "not spotted";  RESET  a new life.
  // The list's rows inside a sight interval are left out (the vehicle is drawn), and so is a GONE that a place follows within
  // PLACE.blink s: the list tells of a vehicle entering or leaving the 3D world up to ~0.2 s beside the entity itself.
  // Per row also: the latest place's row (`last`, -1: none in this life) and the heading. The list has no heading: it is the
  // direction of travel to that place when that was more than PLACE.moved m, else the heading before it; before any travel
  // the last drawn heading, else the next known one, else 0. PLACE's numbers are guesses but `even` and `lead`: the list
  // speaks every ~2 s, so two places at most `even` s apart are neighbours, and after a longer silence (it keeps changes
  // only: the vehicle stood) the move fell in the last `lead` s.
  var RESET = 0, LEAVE = 1, GONE = 2, MINI = 3, ENTER = 4;   // also their order at one moment
  var PLACE = { even: 3, lead: 2, moved: 1.5, turn: 1, blink: 0.3 };
  var placesKept = typeof WeakMap === 'function' ? new WeakMap() : null;
  function turnTo(a, b, f) { var d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; return a + d * f; }
  // the drawn place at clock x (posSpan of the life standing then, as the page's poseInto): [x, z, yaw]; null: not drawn
  function drawnAt(v, x) {
    var life = lifeAt(v, x), k = life && trackOf(v, life), sp = posSpan(k, x - DELAY.position);
    if (!sp) return null;
    var p = k.pos, a = sp.a * 7, b = sp.b * 7, f = sp.f;
    return [p[a + 1] + (p[b + 1] - p[a + 1]) * f, p[a + 3] + (p[b + 3] - p[a + 3]) * f, turnTo(p[a + 4], p[b + 4], f)];
  }
  function placesOf(v) {
    var kept = placesKept && placesKept.get(v);
    if (kept) return kept;
    var ev = [], inside = [], m = v.mini || [], i;   // ev: [t, kind, x, z, yaw]
    lives(v).forEach(function (s, k) { if (k && s.lifeFrom === s.from) ev.push([s.lifeFrom, RESET]); });
    deaths(v).forEach(function (d) { if (d[1] < Infinity) ev.push([d[1], RESET]); });
    (v.sight || []).forEach(function (s) {
      // the first sight's first samples are DELAY.position s ahead of their drawing: drawn from the first moment that has a place
      var life = lifeAt(v, s[1] - 1e-3), k = life && trackOf(v, life), from = s[0], at = drawnAt(v, from);
      if (!at && k && k.np) { from = Math.max(from, k.pos[0] + DELAY.position + 1e-3); at = from < s[1] ? drawnAt(v, from) : null; }
      if (!at) return;
      var out = drawnAt(v, s[1] - 1e-3) || at, word = lastAt(m, 3, v.nm || 0, s[1]);
      inside.push([from, s[1]]);
      ev.push([from, ENTER, at[0], at[1], at[2]], [s[1], LEAVE, out[0], out[1], out[2]]);
      if (word < 0 || m[word * 3 + 1] !== m[word * 3 + 1]) ev.push([s[1], GONE]);
    });
    for (i = 0; i < (v.nm || 0); i++) {
      var mt = m[i * 3], hid = inside.some(function (s) { return mt > s[0] && mt < s[1]; });
      if (!hid) ev.push(m[i * 3 + 1] === m[i * 3 + 1] ? [mt, MINI, m[i * 3 + 1], m[i * 3 + 2]] : [mt, GONE]);
    }
    ev.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    ev = ev.filter(function (e, k) { var n = ev[k + 1]; return !(e[1] === GONE && n && n[1] >= MINI && n[0] - e[0] <= PLACE.blink); });
    var n = ev.length, out = { n: n, t: new Float64Array(n), kind: new Uint8Array(n), x: new Float64Array(n), z: new Float64Array(n),
      yaw: new Float64Array(n), to: new Float64Array(n), last: new Int32Array(n) };   // to: the heading of the travel that ends here
    var last = -1, yaw = NaN, open = 0;                      // open: the first row still without a heading
    function known(h, upto) { for (; open < upto; open++) if (out.yaw[open] !== out.yaw[open]) out.yaw[open] = out.to[open] = h; }
    for (i = 0; i < n; i++) {
      var e = ev[i], kind = e[1], place = kind !== RESET && kind !== GONE;
      if (kind === RESET) { known(0, i); last = -1; yaw = NaN; }
      if (place) {
        var to = yaw, dx = last >= 0 ? e[2] - out.x[last] : 0, dz = last >= 0 ? e[3] - out.z[last] : 0;
        if (last === i - 1 && last >= 0 && Math.hypot(dx, dz) > PLACE.moved) to = Math.atan2(dx, dz);   // neighbours: a travel the list saw
        if (to === to) known(to, i);
        yaw = kind === MINI ? to : e[4];
        if (yaw === yaw) known(yaw, i);
        last = i; out.x[i] = e[2]; out.z[i] = e[3]; out.to[i] = to === to ? to : yaw;
      } else out.to[i] = yaw;
      out.t[i] = e[0]; out.kind[i] = kind; out.last[i] = last; out.yaw[i] = yaw;
    }
    known(0, n);
    if (placesKept) placesKept.set(v, out);
    return out;
  }
  // which word the replay has of the place of a vehicle not drawn at t: 'minimap' (spotted: the arena list names its place
  // now), else 'none' - the rule of a team tile's state (playback.js tileState) and of its ghost's look
  function placeState(v, t) {
    var p = v ? placesOf(v) : null, i = p ? lastAt(p.t, 1, p.n, t) : -1;
    return i >= 0 && (p.kind[i] === MINI || p.kind[i] === LEAVE) ? 'minimap' : 'none';
  }
  // THE GHOST OF A VEHICLE AT t, into `out` (nothing allocated): state 'minimap' (its place now) or 'last' (its last known
  // one), x, z (game metres), yaw, since (when that place was last true: t for 'minimap'), drawn (the last known place is its
  // last drawn one: its whole recorded pose is that of `since`). null: no ghost - drawn in the 3D world, destroyed, not in the
  // battle, or never placed in this life. Between two neighbouring places it moves (PLACE), turning in PLACE.turn s; the
  // places themselves are the record's.
  function ghostAt(v, t, out) {
    if (!v || !lifeAt(v, t) || deathAt(v, t) != null) return null;
    var p = placesOf(v), i = lastAt(p.t, 1, p.n, t), k = i >= 0 ? p.last[i] : -1;
    if (k < 0 || p.kind[i] === ENTER) return null;
    out = out || {};
    out.x = p.x[k]; out.z = p.z[k]; out.yaw = p.yaw[k];
    if (p.kind[i] === GONE) { out.state = 'last'; out.drawn = p.kind[k] === LEAVE; out.since = out.drawn ? p.t[k] : p.t[k + 1]; return out; }
    out.state = 'minimap'; out.drawn = false; out.since = t;
    var j = i + 1;
    if (j < p.n && p.kind[j] >= MINI) {
      var from = p.t[j] - p.t[i] <= PLACE.even ? p.t[i] : p.t[j] - PLACE.lead, all = p.t[j] - from;
      if (t > from && all > 0) {
        var f = (t - from) / all, g = Math.min(1, (t - from) / Math.min(PLACE.turn, all));
        out.x += (p.x[j] - out.x) * f; out.z += (p.z[j] - out.z) * f;
        out.yaw = turnTo(out.yaw, p.to[j], g * g * (3 - 2 * g));
      }
    }
    return out;
  }
  // the track of a span's life (`own`: of the span alone) as views into the vehicle's own arrays, never copies:
  // {from, until, pos (7 a row), np, gun (3), ng, hp (2), nh}
  function cut(data, stride, n, from, until) {
    if (!data) return { a: data, n: 0 };
    function first(x) { var a = 0, b = n; while (a < b) { var m = (a + b) >> 1; if (data[m * stride] < x) a = m + 1; else b = m; } return a; }
    var lo = from === -Infinity ? 0 : first(from - 1e-6), hi = until === Infinity ? n : Math.max(lo, first(until - 1e-6));
    return { a: data.subarray ? data.subarray(lo * stride, hi * stride) : data.slice(lo * stride, hi * stride), n: hi - lo };
  }
  function trackOf(v, span, own) {
    var from = span ? (own ? span.from : span.lifeFrom) : -Infinity, until = span ? (own ? span.until : span.lifeUntil) : Infinity;
    var p = cut(v.pos, 7, v.np || 0, from, until), g = cut(v.gun, 3, v.ng || 0, from, until), h = cut(v.hp, 2, v.nh || 0, from, until);
    return { from: from, until: until, pos: p.a, np: p.n, gun: g.a, ng: g.n, hp: h.a, nh: h.n };
  }
  // THE DRAWN ARC OF A SHOT (game axes): the recorded launch (refStartPoint = the gun's pivot, velocity, gravity) as the
  // game recorded it, from the pivot, its end put on `endpoint` (the hit point; else the tracer's own end: delta * u^2).
  // 29.11 (D-130, the user's point-blank shot of 28.11 on 1.40): nothing moves its start any more. From 17.11 to 1.40 the
  // start was put on the drawn gun's muzzle (the model posed at the shot less the client delay) and its sideways offset
  // from the recorded flight faded out along the flight: the drawn barrel points 2-5 degrees off the recorded velocity,
  // so the muzzle stood 0.2-0.6 m beside the flight, faded out over the last 1 m of an 8 m shot - the bend he saw.
  // 22.11 (NOTEBOOK Y22): an end correction that would turn the flight by more than TURN_MAX is not drawn: null, and
  // `why.text` says why (a straight line stands for it).
  var TURN_MAX = 45;   // degrees
  function trajectory(shot, endpoint, why) {
    why = why || {};
    if (!shot || !shot.slice(3, 14).every(Number.isFinite)) return null;
    var start = shot.slice(3, 6), end = endpoint || shot.slice(11, 14);
    var velocity = shot.slice(6, 9), gravity = shot[9], horizontalSpeed = Math.hypot(velocity[0], velocity[2]), speed = Math.hypot.apply(Math, velocity);
    var flight = horizontalSpeed > 1 ? Math.hypot(end[0] - start[0], end[2] - start[2]) / horizontalSpeed : Math.max(0, shot[10] - shot[0]);
    if (!(flight > 1e-5) || speed < 1) return null;
    var delta = end.map(function (x, i) {
      return x - start[i] - velocity[i] * flight + (i === 1 ? .5 * gravity * flight * flight : 0);
    });
    // the server's flight with its end put on `end`, w in [0, 1] of its time; its tangent (d/dw) with and without the
    // end's correction
    function flown(w) {
      var t = w * flight;
      return start.map(function (x, i) { return x + velocity[i] * t - (i === 1 ? .5 * gravity * t * t : 0) + delta[i] * w * w; });
    }
    function turn(a, b) {
      var la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2]);
      return la > 0 && lb > 0 ? Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)))) * 180 / Math.PI : 0;
    }
    var bend = 0;
    for (var k = 1; k <= 4; k++) {
      var w = k / 4, plain = velocity.map(function (x, i) { return (x - (i === 1 ? gravity * w * flight : 0)) * flight; });
      bend = Math.max(bend, turn(plain, plain.map(function (x, i) { return x + 2 * delta[i] * w; })));
    }
    if (bend > TURN_MAX) {
      why.text = 'the end point lies ' + Math.hypot(delta[0], delta[1], delta[2]).toFixed(1) + ' m off the recorded flight (it would turn the arc by ' + bend.toFixed(0) + '°)';
      return null;
    }
    var duration = flight;
    function point(u) { return flown(Math.max(0, Math.min(1, u))); }
    var samples = [], length = 0, last = point(0);
    for (var i = 0; i <= 96; i++) {
      var p = point(i / 96);
      if (i) length += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
      samples.push({ u: i / 96, d: length, p: p }); last = p;
    }
    function atDistance(distance) {
      distance = Math.max(0, Math.min(length, distance));
      var i = 1;
      while (i < samples.length - 1 && samples[i].d < distance) i++;
      var a = samples[i - 1], b = samples[i], f = b.d > a.d ? (distance - a.d) / (b.d - a.d) : 0;
      return point(a.u + (b.u - a.u) * f);
    }
    return { duration: duration, length: length, samples: samples, point: point, atDistance: atDistance, serverStart: start, endpoint: end, alignment: delta };
  }
  // THE GROWING TRACER (23.11, NOTEBOOK Z18): the one procedure both the replay's tracers (playback.js poseTracers) and
  // the shot episode's dashed line (shot-view.js flightLine) draw a shot's flight by. The line runs from the muzzle to
  // where the shell is `tau` s after the shot on the shell's own clock: the flight fraction reach = tau / flight (0
  // before the shot, 1 from the arrival on), so it grows with the flight and shrinks back on a rewind. `at(f)` gives the
  // flight's point at fraction f (the caller's axes); `segs` + 1 points are written to `out` (flat x, y, z) from at(0)
  // to at(reach). Returns {n: points written (0 before the shot), reach}.
  // (12.12, D-140: the episode stops at the shot + the flight, whose difference comes back a hair short in floating point -
  // within a microsecond of the flight the shell has arrived)
  function tracerReach(flight, tau) { return !(tau >= 0) ? 0 : flight > 0 ? (tau >= flight - 1e-6 ? 1 : tau / flight) : 1; }
  function growTracer(at, flight, tau, segs, out) {
    var reach = tracerReach(flight, tau);
    if (!(tau >= 0)) return { n: 0, reach: 0 };
    for (var i = 0; i <= segs; i++) { var p = at(reach * i / segs); out[i * 3] = p[0]; out[i * 3 + 1] = p[1]; out[i * 3 + 2] = p[2]; }
    return { n: segs + 1, reach: reach };
  }
  // WHETHER A SHOT'S SHOOTER IS TURNED ONTO ITS LINE (29.11, AIM_HALF above): null - yes; else why not, by cause. The drawn
  // vehicle must be the shooter where it fired: in sight at the shot (`sight`: its [from, until) intervals; out of sight it
  // is not drawn) and on a position it interpolates (playback.js poseInto: a sample at or before the hull's moment `th` and
  // the next within 1 s - else the page holds an old sample, the vehicle spotted by this very shot). A ricochet's tracer is
  // no shot of the gun (it starts at the bounce): the caller leaves it out.
  // 29.11 (second pass, 113 battles): a shell ALREADY IN FLIGHT - 102 in-sight shots start 20-360 m ahead of their
  // shooter's hull exactly on their own flight line (cos 1.0000), 0.2 s of flight median (max 0.5), every one 0.1 s after
  // the shooter came into sight: it fired unseen, the shot revealed it, and the server sent the shell where it then was
  // (also a burst's earlier shells, 92 m apart at one tick). Its start is no barrel: never moved onto (the move would
  // carry the vehicle 100+ m). Recognised from the row and the hull's place: the start more than IN_FLIGHT m from the
  // hull's origin (beyond any vehicle) and on the flight line through it (cos > 0.999).
  var IN_FLIGHT = 10;
  function aimWhy(track, sight, clock, th, x) {
    var s = sight || [], seen = false;
    for (var q = 0; q < s.length; q++) if (clock >= s[q][0] && clock < s[q][1]) { seen = true; break; }
    if (!seen) return 'not in sight at the shot';
    var sp = posSpan(track, th);
    if (!sp || sp.held) return 'position held (no fresh sample at the shot)';
    if (x) {
      var p = track.pos, a = sp.a * 7, d = [x[3] - p[a + 1], x[4] - p[a + 2], x[5] - p[a + 3]], D = Math.hypot(d[0], d[1], d[2]), V = Math.hypot(x[6], x[7], x[8]);
      if (D > IN_FLIGHT && V > 0 && (d[0] * x[6] + d[1] * x[7] + d[2] * x[8]) / (D * V) > 0.999) return 'a shell already in flight (the shot revealed its shooter)';
    }
    return null;
  }
  // SHELLS OF ONE GUN AT ONE TICK (29.11, BACKLOG 147): an autocannon's second shell can come stamped with the same tick as
  // its first (Tesak, Taschenratte: 55 such pairs from one place, 19 a vehicle that moved between them - up to 1.8 m apart
  // at 18 m/s - in 113 battles); one drawn pose cannot meet both starts. Each gets its own moment, spread evenly across the
  // tick in shotID order (the lower id the earlier: 19 of 19 moving pairs): n shells at t, t + TICK / n, ... - the rule the
  // user asked for (29.11), not fitted (on the moving pairs the second shell's start lies ~0.1 s later on the path). A
  // twin gun's two barrels at one tick (another gunIndex) fire together and keep the tick; a shell already in flight
  // (aimWhy) is no barrel's either and keeps it. The row's t becomes that moment (the tracer, the shot view, the move onto
  // the barrel follow it); 'tPacket' (field 20) keeps the replay's stamp.
  var TICK = 0.1;
  function spreadTicks(shots) {
    var groups = new Map();
    shots.forEach(function (x) { x[20] = x[0]; if (x[2]) return; var k = x[1] + ':' + (x[19] || 0) + ':' + Math.round(x[0] * 1000); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); });
    groups.forEach(function (g) {
      if (g.length < 2) return;
      var at = g.filter(function (x) { return !inFlightOf(x, g); });
      at.sort(function (a, b) { return Number(a[16]) - Number(b[16]); });
      at.forEach(function (x, k) { x[0] = r3n(x[20] + k * TICK / at.length); });
    });
    shots.sort(cmpArr);
    return shots;
  }
  // within one tick's group: a start ahead of another member's on that member's flight line by more than IN_FLIGHT m
  function inFlightOf(x, g) {
    return g.some(function (y) {
      if (y === x) return false;
      var d = [x[3] - y[3], x[4] - y[4], x[5] - y[5]], D = Math.hypot(d[0], d[1], d[2]), V = Math.hypot(y[6], y[7], y[8]);
      return D > IN_FLIGHT && V > 0 && (d[0] * y[6] + d[1] * y[7] + d[2] * y[8]) / (D * V) > 0.999;
    });
  }
  // WHICH SAMPLES A POSE IS READ FROM (one owner for playback.js poseInto and aimWhy): the last sample at or before t and
  // the next, interpolated when they are less than `gap` s apart (position 1 s, turret and gun 0.5 s); across a longer gap
  // the last one is held - unless the next comes within SPOT_AHEAD s: then the next one. 29.11 (measured on 113 battles):
  // 82 shots came from a vehicle in sight on a held sample 10-300 s old - spotted by that very shot, its fresh sample 0.1 s
  // after the drawn moment - so for the delay's length it stood at the place it was last seen, the tracer leaving from
  // empty ground 40-600 m away. SPOT_AHEAD (0.25 s, the delay plus a tick) is a GUESS. Returns {a, b, f, held} (sample
  // indices, the fraction from a to b, whether an old sample is held), null before the first sample.
  var SPOT_AHEAD = 0.25;
  function span(arr, stride, n, t, gap, clampFirst) {
    var lo = 0, hi = n - 1, i = -1;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (arr[m * stride] <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    if (i < 0) { if (!clampFirst || n < 1) return null; i = 0; }
    var a = i, b = i, f = 0, held = false;
    if (i + 1 < n) {
      var t0 = arr[i * stride], t1 = arr[(i + 1) * stride];
      if (t1 - t0 < gap) { if (t > t0) { b = i + 1; f = Math.max(0, Math.min(1, (t - t0) / (t1 - t0))); } }
      else if (t1 - t <= SPOT_AHEAD) { a = b = i + 1; }
      else held = true;
    }
    return { a: a, b: b, f: f, held: held };
  }
  function posSpan(k, t) { return k && k.np ? span(k.pos, 7, k.np, t, 1.0, false) : null; }
  function gunSpan(k, t) { return k && k.ng ? span(k.gun, 3, k.ng, t, 0.5, true) : null; }
  // THE OFFSET THAT PUTS A DRAWN GUN ON ITS SHOT'S RECORDED FLIGHT (29.11, DELAY above). `pose`: the shooter as the page
  // draws it at the shot from its packets alone (playback.js poseInto): p (game axes), hull [x, y, z] Euler 'YXZ', turret
  // yaw, gun pitch (client sign, + down); `md`: turretAt, gunAt, gunLength, pitch [min, max] (the gun's limits); `x`: the
  // battle's shot row (start 3-5, velocity 6-8). Returns {dyaw, dpitch, shift, angle, half}: the turret yaw and gun pitch to
  // add so the barrel lies ALONG the recorded velocity, the world shift [x, y, z] that then puts the gun's pivot on the
  // recorded start (the server's gun position) - so the line leaves the bore itself, along the barrel; the drawn gun's
  // angle to the velocity (deg) and the half window of the move (s); null when nothing can be said. Turning the muzzle
  // alone onto the line (the first cut of this, 29.11) crossed the barrel with the line wherever the drawn pivot stood
  // off it (0.06 m median, p90 0.44 m: up to 25 deg on an autocannon) - a tracer leaving the barrel sideways. Any angle:
  // whether to move is aimWhy's (by cause), not a cap. The window grows with the turn (AIM_TURN deg/s) and the shift (AIM_SLIDE m/s).
  function aimAt(pose, md, x) {
    if (!pose || !md || !x || !(md.gunLength > 0) || !md.turretAt || !md.gunAt) return null;
    for (var q = 3; q < 9; q++) if (!Number.isFinite(x[q])) return null;
    var sp = Math.hypot(x[6], x[7], x[8]);
    if (!(sp > 0)) return null;
    var hx = pose.hull[0], hy = pose.hull[1], hz = pose.hull[2], cy = Math.cos(hy), sy = Math.sin(hy), cx = Math.cos(hx), sx = Math.sin(hx), cz = Math.cos(hz), sz = Math.sin(hz);
    function toHull(v) {     // R^T v, R = Ry(hy) Rx(hx) Rz(hz)
      var a = [cy * v[0] - sy * v[2], v[1], sy * v[0] + cy * v[2]];
      a = [a[0], cx * a[1] + sx * a[2], -sx * a[1] + cx * a[2]];
      return [cz * a[0] + sz * a[1], -sz * a[0] + cz * a[1], a[2]];
    }
    function toWorld(v) {    // R v
      var a = [cz * v[0] - sz * v[1], sz * v[0] + cz * v[1], v[2]];
      a = [a[0], cx * a[1] - sx * a[2], sx * a[1] + cx * a[2]];
      return [cy * a[0] + sy * a[2], a[1], -sy * a[0] + cy * a[2]];
    }
    var u = toHull([x[6] / sp, x[7] / sp, x[8] / sp]), y0 = pose.yaw, p0 = pose.pitch, T0 = md.turretAt, G = md.gunAt;
    var d0 = [Math.cos(p0) * Math.sin(y0), -Math.sin(p0), Math.cos(p0) * Math.cos(y0)];
    var angle = Math.acos(Math.max(-1, Math.min(1, d0[0] * u[0] + d0[1] * u[1] + d0[2] * u[2]))) * 180 / Math.PI;
    // not held within the gun's pitch limits: on 259 of 8 702 moved shots (113 battles) the recorded velocity lies past
    // them in the drawn hull's frame (median 0.58 deg; the drawn hull's tilt or the page's limits, not the server's gun) -
    // held, the line left the barrel up to 1.7 m aside; the user puts the line on the barrel first (29.11)
    var y = Math.atan2(u[0], u[2]), p = Math.asin(Math.max(-1, Math.min(1, -u[1])));
    // the shot's start is the gun's pivot plus its barrel's shotOffsets entry in the gun's frame (measured 29.11 on 11
    // vehicles: Ares 90 C x 0.264 against 0.265, Borkenkafer z -0.697 / -0.7005, M48A5 y -0.107 z -0.122 / -0.105 -0.124,
    // the twin guns' two barrels at +-0.2); a twin gun's barrel by the shot's gunIndex (x[19])
    var O = md.shotOffsets, o = O && O.length ? O[Math.min(O.length - 1, Math.max(0, x[19] | 0))] : null;
    if (!o || o.length !== 3 || !o.every(Number.isFinite)) o = [0, 0, 0];
    var cp = Math.cos(p), spp = Math.sin(p), ro = [o[0], cp * o[1] - spp * o[2], spp * o[1] + cp * o[2]];
    var c = Math.cos(y), s = Math.sin(y), Gl = [G[0] + ro[0], G[1] + ro[1], G[2] + ro[2]];
    var C = toWorld([T0[0] + c * Gl[0] + s * Gl[2], T0[1] + Gl[1], T0[2] - s * Gl[0] + c * Gl[2]]);
    var shift = [x[3] - pose.p[0] - C[0], x[4] - pose.p[1] - C[1], x[5] - pose.p[2] - C[2]];
    var dy = y - y0;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    var half = Math.min(AIM_HALF[1], Math.max(AIM_HALF[0], angle / AIM_TURN, Math.hypot(shift[0], shift[1], shift[2]) / AIM_SLIDE));
    return { dyaw: dy, dpitch: p - p0, shift: shift, angle: angle, half: half };
  }
  // one vehicle's shot offsets [[clock, dyaw, dpitch, half, sx, sy, sz], ...] -> the table aimBlend reads (time order; two
  // shots at the same moment - a twin gun's two barrels - are one anchor, their mean: each barrel then stands within half
  // the 1-2.4 cm by which the drawn barrels' spacing misses the recorded starts' (the drawn hull's roll); half AIM_HALF[0]
  // and no shift when not given)
  function aimTable(rows) {
    var r = (rows || []).filter(function (q) { return q && [q[0], q[1], q[2]].every(Number.isFinite); }).sort(function (a, b) { return a[0] - b[0]; });
    var t = [], o = [], h = [];
    var n = [];
    r.forEach(function (q) {
      var row = [q[1], q[2], Number.isFinite(q[4]) ? q[4] : 0, Number.isFinite(q[5]) ? q[5] : 0, Number.isFinite(q[6]) ? q[6] : 0], j = t.length - 1;
      if (j >= 0 && q[0] - t[j] < 1e-6) {
        for (var k = 0; k < 5; k++) o[j][k] = (o[j][k] * n[j] + row[k]) / (n[j] + 1);
        n[j]++; h[j] = Math.max(h[j], q[3] > 0 ? q[3] : AIM_HALF[0]); return;
      }
      t.push(q[0]); h.push(q[3] > 0 ? q[3] : AIM_HALF[0]); o.push(row); n.push(1);
    });
    return { n: t.length, t: t, o: o, half: h };
  }
  // the offset [dyaw, dpitch, sx, sy, sz] into `out` (5 numbers) at the replay's clock t: the shot's whole offset at its
  // moment, eased in over its half window before it and out over it after it (smoothstep: no step, no kink); two shots
  // whose windows meet ease from one shot's offset straight into the next's (an autoloader's or double barrel's shots
  // never pull the gun back to the packets in between). A pure function of t: a seek or a held moment gives the same pose.
  function aimBlend(A, t, out) {
    var k;
    for (k = 0; k < 5; k++) out[k] = 0;
    if (!A || !A.n) return out;
    var T = A.t, H = A.half, O = A.o, lo = 0, hi = A.n - 1, i = -1;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (T[m] <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    var j = i + 1;
    function ease(f) { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); }
    if (i >= 0 && j < A.n && T[j] - T[i] < H[i] + H[j]) {
      var e = ease((t - T[i]) / (T[j] - T[i]));
      for (k = 0; k < 5; k++) out[k] = O[i][k] + (O[j][k] - O[i][k]) * e;
      return out;
    }
    if (i >= 0 && t - T[i] < H[i]) { var a = ease(1 - (t - T[i]) / H[i]); for (k = 0; k < 5; k++) out[k] += O[i][k] * a; }
    if (j < A.n && T[j] - t < H[j]) { var b = ease(1 - (T[j] - t) / H[j]); for (k = 0; k < 5; k++) out[k] += O[j][k] * b; }
    return out;
  }
  Vehicles.prototype.publicInfo = function (eid, info, t, listed, createHealth) {
    if (!isDict(info) || !info.compDescr) return;
    var v = this.veh(eid), cd = info.compDescr, header = cd[0], tid = cd[1];
    if (header & 2) tid += cd[2] << 8;
    var nation = (header >> 4) & 15, tcd = 1 + (nation << 4) + (tid << 8);
    v.typeStream = this.names[nation + ',' + tid] || ('typeCompDescr ' + tcd);
    if(Number.isFinite(info.maxHealth))v.maxHealthStream = info.maxHealth;
    v.team = v.team || info.team;
    // THE PLAYER'S NAME FROM THE STREAM (21.12, the user on 1.64: Onslaught's enemy cards without nicknames): the roster the
    // viewer opens with (the replay header, the battle file's first roster) lists only what the arena sent at the start -
    // in Onslaught (fog of war) the own team alone; an enemy's arena-list row (fakeName, name) and its entity's publicInfo
    // (name) arrive when it is revealed. The opening roster's name wins; this one fills a vehicle it did not name.
    var said = info.fakeName || info.name;
    if (!v.player && typeof said === 'string' && said) v.player = said;
    var text = b64(cd), rows = v.configs || (v.configs = []), last = rows[rows.length - 1];
    var row = {
      t: t || 0, type: v.typeStream, compDescr: text,
      key: variantKey(v.typeStream, text), maxHealth: info.maxHealth, entity: !listed
    };
    if (!Number.isFinite(row.maxHealth)) row.maxHealth = last && last.type === row.type ? last.maxHealth : last ? null : v.maxHealthHeader;
    // 23.11 (cause 1 of outputs/follow-wrecks-2026-11-23.md): the game re-creates a WRECK's entity each time it re-enters the
    // area of interest (and every entity at the battle's end) - that create's descriptor is no new life. A descriptor after
    // death starts one only when the vehicle comes back alive (its create health above 0) or as another type
    var wreck = createHealth != null && num(createHealth) <= 0;
    if (!last || last.type !== row.type || (!listed && v.dead && !wreck)) {
      row.newLife = !!last; rows.push(row); v.dead = wreck;
    } else if (!listed) {
      if (last.entity && last.compDescr !== text) rows.push(row);
      else {
        // First entity descriptor wins over its arena-listed provisional one.
        last.compDescr = text; last.key = row.key; last.entity = true; last.maxHealth = row.maxHealth;
      }
    }
  };
  Vehicles.prototype.feed = function (ev) {
    if (ev.component === 'AvatarVehiclesInfo') {
      function copy(value) {
        if (Array.isArray(value)) return value.map(copy);
        if (value instanceof Uint8Array) return value.slice();
        if (value && typeof value === 'object') {
          var result = {}; Object.keys(value).forEach(function (k) { result[k] = copy(value[k]); }); return result;
        }
        return value;
      }
      if (ev.ev === 'component') this.listed = copy((ev.state || {}).vehiclesInfo || []);
      else if (ev.ev === 'component_property' && ev.name === 'vehiclesInfo') {
        var path = (ev.path || []).slice(1), target = this.listed;
        if (ev.slice) {
          path.forEach(function (key) { if (target != null) target = target[key]; });
          if (Array.isArray(target)) target.splice.apply(target, [ev.slice[0], ev.slice[1] - ev.slice[0]].concat(copy(ev.value || [])));
        } else if (!path.length) this.listed = copy(ev.value || []);
        else {
          for (var i = 0; i < path.length - 1 && target != null; i++) target = target[path[i]];
          if (target != null) target[path[path.length - 1]] = copy(ev.value);
        }
      }
      var self = this;
      (this.listed || []).forEach(function (row) {
        if (row && row.vehicleID != null) { self.publicInfo(row.vehicleID, row, ev.t, true); self.minimap(row, ev.t || 0); }
      });
    }
    if (ev.entity !== 'Vehicle') return;
    if(ev.ev==='property'&&ev.name==='health')this.veh(ev.id).dead=ev.value<=0;
    if (ev.ev === 'entity_create') {
      var ch = (ev.props || {}).health;
      if (ch != null && num(ch) <= 0) this.veh(ev.id).dead = true;   // a wreck's entity: created dead
      this.publicInfo(ev.id, (ev.props || {}).publicInfo, ev.t, false, ch);
    }
    else if (ev.ev === 'property' && ev.name === 'publicInfo') this.publicInfo(ev.id, ev.value, ev.t, false);
  };
  // THE ARENA LIST'S MINIMAP PLACE AND LIFE (23.11, outputs/follow-wrecks-2026-11-23.md (b)): AvatarVehiclesInfo's row of a
  // vehicle carries its 2D place (game metres x, z; -32768 = not spotted) about every 2 s while it is spotted beyond the area
  // of interest, and isAlive. Kept as their changes: mini [t, x, z] (x, z null: no place), alive [t, 1 / 0]
  Vehicles.prototype.minimap = function (row, t) {
    var v = this.veh(row.vehicleID), p = row.position, x = null, z = null;
    if (p && p.length > 1 && Number(p[0]) !== -32768 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))) { x = Number(p[0]); z = Number(p[1]); }
    var m = v.mini || (v.mini = []), lm = m[m.length - 1];
    if (!lm || lm[1] !== x || lm[2] !== z) m.push([t, x, z]);
    if ('isAlive' in row) {
      var al = v.alive || (v.alive = []), la = al[al.length - 1], a = row.isAlive ? 1 : 0;
      if (!la || la[1] !== a) al.push([t, a]);
    }
  };
  Vehicles.prototype.summary = function () {
    var self = this;
    return Array.from(this.v.keys()).sort(function (a, b) { return a - b; }).map(function (eid) {
      var v = self.v.get(eid);
      return { id: eid, type: v.typeStream || v.type, configs:v.configs||[], team: v.team, maxHealth: v.maxHealthHeader, maxHealthStream: v.maxHealthStream, player: v.player || null,
        mini: v.mini || [], alive: v.alive || [] };
    });
  };

  function dateTime(started) {
    if (!started) return '';
    var d = new Date(started * 1000), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // ---- decode + assemble (playback.py Job.make, Job.assemble) -------------------------------------------------------
  // the battle's shots (shotFields below): every tracer with an end, in time order
  function shotRows(c) {
    var shots = [];
    c.tracers.forEach(function (tr, sid) {
      var e = c.ends.get(sid);
      if (e === undefined) return;
      shots.push([r3n(tr[0]), tr[1], tr[5]].concat(r3(tr[2]), r3(tr[3]), [Math.round(tr[4] * 1e4) / 1e4, r3n(e[0])], r3(e[1]), [tr[6], tr[7], String(sid), tr[8], e[2] === undefined ? null : e[2], tr[9] || 0]));
    });
    shots.sort(cmpArr);
    return shots;
  }
  // `tally` (18.12, BACKLOG 189): {undecoded} counted on the same decode as fittingDefs counts it (undecodedEvent)
  function build(defs, info, stream, tally) {
    var schema = defs.schemaObject || (defs.schemaObject = new D.Schema(defs.schema));
    var rec = info.record || {};
    var vehicles = new Vehicles(info.roster || [], defs.vehicleNames);
    var c = new Collector();
    D.setInflate(function () { throw new Error('no synchronous inflate in the page'); });  // battle results, arena updates: not read here
    try {
      if (tally) tally.undecoded = 0;
      new D.Decoder(schema, { skip: new Map(LEAN_TYPES), skipProperties: LEAN_PROPERTIES }).decode(stream, function (ev) { if (tally && undecodedEvent(ev)) tally.undecoded++; vehicles.feed(ev); c.feed(ev); });
    } catch (e) { throw new Error(words(W_DECODE, (e && e.name || 'Error') + ': ' + (e && e.message || e))); }
    var tmax = c.tmax, own = c.own !== null ? c.own : rec.playerVehicleId;
    var vlist = [];
    vehicles.summary().forEach(function (v) {
      var vid = v.id;
      if (!v.type) return;
      var sight = c.sight.get(vid) || [];
      sight.forEach(function (iv) { if (iv[1] === null) iv[1] = tmax; });
      var pos = c.pos.get(vid) || [], gun = c.gun.get(vid) || [], hp = c.hp.get(vid) || [], cd = c.comp.get(vid);
      vlist.push({ id: vid, team: v.team, type: v.type, own: vid === own, player: v.player || undefined,
        maxHealth: v.maxHealth || v.maxHealthStream, compDescr: v.configs.length ? v.configs[0].compDescr : cd ? b64(cd) : null, configs:v.configs,
        sight: sight.map(function (iv) { return [r3n(iv[0]), r3n(iv[1])]; }),
        np: pos.length, pos: floats(pos, 7), ng: gun.length, gun: floats(gun, 3), nh: hp.length, hp: floats(hp, 2),
        nm: v.mini.length, mini: floats(v.mini.map(function (m) { return [m[0], m[1] == null ? NaN : m[1], m[2] == null ? NaN : m[2]]; }), 3),
        na: v.alive.length, alive: floats(v.alive, 2) });
    });
    var shots = spreadTicks(shotRows(c));
    // every showDamageFromShot as the server sent it (19.11, the shots panel): the placed points of 'hits' (effects) leave
    // out a hit whose point the page cannot place; this list keeps each hit - its time, target, attacker (-1: none named),
    // damage and the effect, calibre and shell kind index (shellType of the point's params, -1 unknown) of every point
    var hitEvents = c.hits.slice().sort(function (a, b) { return a[0] - b[0]; }).map(function (h) {
      return [r3n(h[0]), h[1], h[2] === null ? -1 : h[2], Math.trunc(num(h[4] || 0)), h[3].map(function (p) { return [Number(p[0] & 255n), Math.round(p[1] * 10) / 10, p[3]]; }),
        h[5], h[6] === null ? null : Math.round(h[6] * 1000) / 1000];
    });
    var meta = { map: rec.map, gameplay: rec.gameplay, mapTitle: rec.mapTitle, dateTime: dateTime(rec.startedAt),
      periods: c.periods, end: tmax, own: own, serverStart: c.serverStart, id: info.id };
    return { collector: c, battle: { format: FORMAT, id: info.id, meta: meta, vehicles: vlist, shots: shots,
      shotFields: ['t', 'shooter', 'ricochet', 'sx', 'sy', 'sz', 'vx', 'vy', 'vz', 'gravity', 'tEnd', 'ex', 'ey', 'ez', 'shellTypeIdx', 'caliber','shotId', 'effectsIndex', 'objects', 'gunIndex', 'tPacket'],
      hitEvents: hitEvents, hitEventFields: ['t', 'target', 'attacker', 'damage', 'points', 'effectsIndex', 'shellVelocity'], hitPointFields: ['effect', 'caliber', 'shellType'],
      destroyed: c.destroyed, destroyedFields: ['t', 'initial', 'chunk', 'kind', 'tuple'],
      scenario: c.scenario, scenarioFields: ['t', 'initial', 'name', 'what'],
      points: poiPoints(c), pointFields: ['id', 'type', 'radius', 'x', 'y', 'z'],
      pointStates: poiStates(c), pointStateFields: ['t', 'id', 'status', 'progress', 'invader', 'end'],
      pointUses: poiUses(c), pointUseFields: ['t', 'type', 'vehicle', 'x', 'y', 'z'],
      nc: c.camera.length, camera: floats(c.camera, 9), cameraFields: ['t', 'qx', 'qy', 'qz', 'qw', 'ox', 'oy', 'oz', 'fov'],
      na: c.marker.length, aim: floats(markerRows(c), 13), aimFields: ['t', 'cx', 'cy', 'cz', 'diameter', 'mx', 'my', 'mz', 'dx', 'dy', 'dz', 'arcadeDiameter', 'server'],
      ns: c.server.length, server: floats(c.server, 8), serverFields: ['t', 'gx', 'gy', 'gz', 'vx', 'vy', 'vz', 'dispersion'] } };
  }
  // 12.12 (BACKLOG 142, outputs/onslaught-points-2026-12-12.md): Onslaught's points of interest - the places where a team
  // captures a special action. The replay creates each at t 0 as an EmptyEntity with a PoiComponent (type, radius,
  // progress, invader, status); the kinds are the client's PoiType (points_of_interest_shared: 1 ARTILLERY, 2 RECON,
  // 3 ILLUMINATION_FLARE; the map's UDO names 1 poi_artillery_aoe, 2 poi_radar). Rows [id, type, radius, x, y, z] by
  // type then id; a point with no create place is left out (nothing to draw it at). Its state over time is not kept.
  var POI_KINDS = { 1: 'artillery', 2: 'recon', 3: 'illumination flare' };
  function poiPoints(c) {
    var out = [];
    c.poi.forEach(function (p, id) {
      var at = c.empty.get(id);
      if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[2]) || !(p.radius > 0)) return;
      out.push([id, p.type, r3n(p.radius), r3n(at[0]), r3n(at[1]), r3n(at[2])]);
    });
    return out.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
  }
  // 13.12 (BACKLOG 142 round 2, outputs/onslaught-points-2026-12-12.md §5): the points over time and the actions used.
  // The equipment ids of the points' actions (scripts.pkg item_defs/vehicles/common/equipments/poi_equipments.xml:
  // poi_artillery_aoe 9401, poi_radar 9402, poi_illumination_flare 9403) -> the point's kind; and what the same file says
  // of each action: the artillery strike lands `delay` 3 s after its launch over `radius` 25 m (425 damage, 10 s stun), the
  // radar works `duration` 3 s. The replay does not carry these figures.
  var POI_EQUIPMENT = { 9401: 1, 9402: 2, 9403: 3 };
  var POI_ACTION = { 1: { delay: 3, radius: 25 }, 2: { duration: 3 }, 3: { delay: 2, duration: 25 } };
  function hexBytes(h) { var b = new Uint8Array(h.length >> 1); for (var i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; }
  // an ApplicationPoint's create blob: u8 count, then per property u8 index + value (0 vehicleID INT32, 1 equipmentID
  // INT32, 2 launchTime FLOAT32, 3 level INT32 - comp7_core ApplicationPoint.def); measured on 19 of 19 creates. Not that
  // shape -> {} (any other unknown entity)
  function poiApplication(raw) {
    var b = hexBytes(raw), dv = new DataView(b.buffer), n = b[0], p = 1, out = {}, names = ['vehicle', 'equipment', 'launch', 'level'];
    if (!(n >= 3 && n <= 4) || b.length !== 1 + 5 * n) return {};
    for (var i = 0; i < n; i++) { var k = b[p]; if (k !== i) return {}; out[names[k]] = k === 2 ? dv.getFloat32(p + 1, true) : dv.getInt32(p + 1, true); p += 5; }
    return out;
  }
  Collector.prototype.poiState = function (t, id) {
    var p = this.poi.get(id);
    // the invader when sent, else the vehicle whose CaptureControl names the point (0: unknown)
    this.poiRows.push([r3n(t), id, p.status, Math.round(p.progress * 10) / 10, p.invader || p.capturer || 0, p.end]);
  };
  // the state rows [t, id, status, progress, invader, end] - end on the replay's clock (the server's end time less the
  // replay's server start; -1 when the status has none or the start is unknown); one row per change, in time order
  function poiStates(c) {
    var s0 = c.serverStart;
    return c.poiRows.map(function (r) {
      var end = r[5] > 0 && s0 != null ? r3n(r[5] - s0) : -1;
      return [r[0], r[1], r[2], r[3], r[4], end];
    });
  }
  // the actions used [t, type, vehicle, x, y, z]: every ApplicationPoint (an artillery strike: its place and user), then each
  // team notice (onPoiEquipmentUsed) with no ApplicationPoint of its kind within 1 s - a radar: no place (x, y, z null),
  // the vehicle -1 when the notice does not name it. In time order
  function poiUses(c) {
    var out = c.poiUses.map(function (u) { return u.slice(); });
    c.poiTeamUses.forEach(function (u) {
      if (out.some(function (a) { return a[1] === u[1] && Math.abs(a[0] - u[0]) <= 1; })) return;
      out.push([u[0], u[1], u[2], null, null, null]);
    });
    return out.sort(function (a, b) { return a[0] - b[0]; });
  }
  // the state of one point at time t from its rows (sorted by time; the latest at or before t), null before the first
  function poiStateAt(rows, id, t) {
    var best = null;
    for (var i = 0; i < rows.length && rows[i][0] <= t; i++) if (rows[i][1] === id) best = rows[i];
    return best;
  }
  // the 0x1a rows with their last field: 1 when fields 3-10 are the server reticle (SERVER_SPREAD, SAME_AZIMUTH above)
  function markerRows(c) {
    var S = c.server, k = -1;
    return c.marker.map(function (m) {
      while (k + 1 < S.length && S[k + 1][0] <= m[0] + 1e-6) k++;
      var server = 0;
      if (Math.hypot(m[8], m[10]) >= 1e-6) {
        var az = Math.atan2(m[8], m[10]);
        for (var kk = Math.max(0, k - SERVER_SPREAD[0]); kk < Math.min(S.length, k + SERVER_SPREAD[1] + 1); kk++) {
          var v = S[kk]; if (Math.hypot(v[4], v[6]) < 1e-6) continue;
          var d = Math.atan2(v[4], v[6]) - az;
          if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) <= SAME_AZIMUTH) { server = 1; break; }
        }
      }
      return m.concat([server]);
    });
  }

  // ---- the hit points on the drawn part (playback.py Effects; replay_scene Model, decode_segment, collide_hit_point) ---
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function unit(a) { var n = Math.sqrt(dot(a, a)); return [a[0] / n, a[1] / n, a[2] / n]; }
  function Model(doc) {
    var tris = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    (doc.groups || []).forEach(function (g) {
      var vs = g.vertices, ids = g.indices, mat = g.material;
      vs.forEach(function (v) { for (var i = 0; i < 3; i++) { if (v[i] < lo[i]) lo[i] = v[i]; if (v[i] > hi[i]) hi[i] = v[i]; } });
      for (var k = 0; k + 2 < ids.length; k += 3) {
        var a = vs[ids[k]], b = vs[ids[k + 1]], c = vs[ids[k + 2]], e1 = sub(b, a), e2 = sub(c, a);
        var n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], ln = Math.sqrt(dot(n, n));
        if (!(ln > 0)) continue;
        tris.push([a[0], a[1], a[2], e1[0], e1[1], e1[2], e2[0], e2[1], e2[2], n[0] / ln, n[1] / ln, n[2] / ln, mat]);
      }
    });
    this.tris = tris; this.vertexBox = [lo, hi];
  }
  Model.prototype.collide = function (s, e) {
    var dx = e[0] - s[0], dy = e[1] - s[1], dz = e[2] - s[2], span = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(span > 0)) return null;
    var ux = dx / span, uy = dy / span, uz = dz / span, sx = s[0], sy = s[1], sz = s[2], best = span, found = null;
    for (var i = 0; i < this.tris.length; i++) {
      var tr = this.tris[i], ax = tr[0], ay = tr[1], az = tr[2], e1x = tr[3], e1y = tr[4], e1z = tr[5], e2x = tr[6], e2y = tr[7], e2z = tr[8];
      var px = uy * e2z - uz * e2y, py = uz * e2x - ux * e2z, pz = ux * e2y - uy * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-12 && det < 1e-12) continue;
      var inv = 1 / det, tx = sx - ax, ty = sy - ay, tz = sz - az, u = (tx * px + ty * py + tz * pz) * inv;
      if (u < 0 || u > 1) continue;
      var qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (ux * qx + uy * qy + uz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      var d = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (d < 0 || d > best) continue;
      best = d; found = tr;
    }
    return found === null ? null : [best, found];
  };
  function decodeSegment(seg, box) {
    var lo = box[0], hi = box[1], s = [], e = [], i;
    for (i = 0; i < 3; i++) {
      var step = (hi[i] - lo[i]) / 255;
      s.push(lo[i] + step * Number((seg >> BigInt(16 + 8 * i)) & 255n));
      e.push(lo[i] + step * Number((seg >> BigInt(40 + 8 * i)) & 255n));
    }
    var off = [0, 1, 2].map(function (j) { return (e[j] - s[j]) * 0.01; });
    return [[s[0] - off[0], s[1] - off[1], s[2] - off[2]], [e[0] + off[0], e[1] + off[1], e[2] + off[2]]];
  }
  function collideHitPoint(model, box, s, e) {
    var hit = model.collide(s, e), how = 'direct';
    if (hit === null) {
      var size = [0, 1, 2].map(function (i) { return (box[1][i] - box[0][i]) / 256; });
      for (var k = 0; k < NUDGES.length; k++) {
        var shift = [0, 0, 0]; shift[NUDGES[k][0]] = NUDGES[k][1] * size[NUDGES[k][0]];
        var s2 = [s[0] + shift[0], s[1] + shift[1], s[2] + shift[2]], e2 = [e[0] + shift[0], e[1] + shift[1], e[2] + shift[2]];
        hit = model.collide(s2, e2);
        if (hit !== null) { s = s2; e = e2; how = 'nudged'; break; }
      }
    }
    if (hit === null) return null;
    var dir = unit(sub(e, s)), dist = hit[0];
    return [[s[0] + dir[0] * dist, s[1] + dir[1] * dist, s[2] + dir[2] * dist], dir, hit[1], how];
  }
  function facing(tri, d) { var n = [tri[9], tri[10], tri[11]]; return dot(n, d) > 0 ? [-n[0], -n[1], -n[2]] : n; }
  function xf(tr, v, off) {
    var r = [tr[0] * v[0] + tr[4] * v[1] + tr[8] * v[2], tr[1] * v[0] + tr[5] * v[1] + tr[9] * v[2], tr[2] * v[0] + tr[6] * v[1] + tr[10] * v[2]];
    if (!off) { var ln = Math.sqrt(dot(r, r)) || 1; return [r[0] / ln, r[1] / ln, r[2] / ln]; }
    return [r[0] + tr[12] - off[0], r[1] + tr[13] - off[1], r[2] + tr[14] - off[2]];
  }
  function calibreSize(kinds, cal, pierced) {
    var cls = CAL_CLASS.filter(function (c) { return cal < c[0]; })[0][1], name = cls + '_' + (pierced ? 'hole' : 'ricochet');
    var k = kinds.filter(function (x) { return x[0] === name; })[0];
    return k ? k[1] : 0.2;
  }
  // a vehicle type's parts with their collision models (Effects.parts_steps); docs[typ] = {veh, models} (the page's loads)
  function partsOf(doc, boxes) {
    if (!doc || !doc.veh) return null;
    var veh = doc.veh, pl = (veh.parts || []).filter(function (p) { return 'modelKey' in p && 'id' in p; });
    var tt = (pl.filter(function (p) { return p.name === 'turret'; })[0] || {}).transform, gt = (pl.filter(function (p) { return p.name === 'gun'; })[0] || {}).transform;
    if (!tt || !gt) return null;
    var out = { _cd: turretGun(veh.compactDescriptor || ''), parts: {} }, ids = [];
    pl.forEach(function (p) {
      var md = (doc.models || {})[p.modelKey];
      if (!md) return;
      // 17.12 (J2): a part read from the game files outside the game carries its own client box (vehicle-files.js)
      var m = new Model(md), res = p.resource || md.resource, box = boxes[res] || (veh.from === 'game files' && Array.isArray(p.clientBox) && p.clientBox.length === 6 ? [p.clientBox.slice(0, 3), p.clientBox.slice(3, 6)] : null);
      var grp = p.name === 'turret' ? 1 : (p.name === 'gun' ? 2 : 0);
      var off = grp === 1 ? tt.slice(12, 15) : (grp === 2 ? gt.slice(12, 15) : [0, 0, 0]);
      out.parts[p.id] = { model: m, box: box || m.vertexBox, approx: !box, tr: p.transform, off: off, grp: grp };
      ids.push(p.id);
    });
    out._max = ids.length ? Math.max.apply(null, ids) : -1;
    return out;
  }
  function effects(c, battle, defs, info, docs) {
    var stats = {}, count = function (k) { stats[k] = (stats[k] || 0) + 1; };
    var boxes = {}, kinds = defs.stickers || [];
    Object.keys(info.boxes || {}).forEach(function (k) { var b = info.boxes[k]; boxes[k] = [b.slice(0, 3), b.slice(3, 6)]; });
    var types = {}, vtype = new Map();
    battle.vehicles.forEach(function (v) { vtype.set(v.id, v); });
    Object.keys(docs).forEach(function (key) { types[key] = partsOf(docs[key], boxes); });
    // the battle's turret and gun against the exported file's (another one: its points are not placed on them)
    battle.vehicles.forEach(function (v) {
      var P = types[v.type], bt = v.compDescr ? turretGun(v.compDescr) : null;
      v.modulesMatch = !P || bt === null || P._cd === null ? null : bt[0] === P._cd[0] && bt[1] === P._cd[1];
    });
    function resolve(vid, seg, network, time) {
      var v = vtype.get(vid);
      if (v === undefined) return [null, 'target not in the vehicle list'];
      var config=lifeAt(v,time);
      if(!config)return [null,'configuration not known at this time'];
      var P = types[config.key || config.type];
      if (!P) return [null, 'no exported vehicle file'];
      var pid = Number((seg >> 8n) & 255n);
      if (network) return [null, 'armoured prefab (no model on the page)'];
      if (pid > P._max) return [null, 'wheel (no box for it)'];
      var part = P.parts[pid];
      if (!part) return [null, 'part ' + pid + ' not in the vehicle file'];
      if (config.compDescr && P._cd && turretGun(config.compDescr) && turretGun(config.compDescr).join(':')!==P._cd.join(':')) return [null,'recorded modules differ from model'];
      var se = decodeSegment(seg, part.box), s = se[0], e = se[1];
      if (s[0] === e[0] && s[1] === e[1] && s[2] === e[2]) return [null, 'empty segment'];
      var found = collideHitPoint(part.model, part.box, s, e);
      if (found === null) return [null, 'segment meets no triangle'];
      var n = facing(found[2], found[1]);
      return [[part.grp, xf(part.tr, found[0], part.off), xf(part.tr, n), xf(part.tr, found[1]), part.approx], null];
    }
    var key = function (vid, seg, time) {var v=vtype.get(vid),c=v&&lifeAt(v,time);return vid + ':' + (c?c.from:'unknown') + ':' + (seg >> 8n).toString(); };
    var stByKey = new Map();
    c.stickers.forEach(function (s) { var k = key(s[1], s[2],s[0]); if (!stByKey.has(k)) stByKey.set(k, [s[0], Number(s[2] & 255n), s[3]]); });
    var ric = []; c.tracers.forEach(function (tr) { if (tr[5]) ric.push([tr[0], tr[1], tr[3]]); });
    ric.sort(function (a, b) { return a[0] - b[0]; });
    var hits = [], seen = new Map();
    c.hits.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (h, hi) {
      var t = h[0], vid = h[1], att = h[2], pts = h[3], dmg = h[4];
      count('hit events');
      pts.forEach(function (pt, pi) {
        var seg = pt[0], cal = pt[1], network = pt[2];
        count('hit points');
        var eff = Number(seg & 255n), k = key(vid, seg,t);
        if (!seen.has(k)) seen.set(k, t);
        var r = resolve(vid, seg, network, t);
        if (r[0] === null) { count('point not placed: ' + r[1]); return; }
        var grp = r[0][0], pos = r[0][1], n = r[0][2], d = r[0][3], approx = r[0][4];
        var st = stByKey.get(k), size, fromSt;
        if (st !== undefined && st[1] < kinds.length) { size = kinds[st[1]][1]; fromSt = 1; }
        else { size = calibreSize(kinds, cal, PIERCED_EFFECTS.indexOf(eff) >= 0); fromSt = 0; }
        var out = [0, 0, 0];
        if (eff === 1 || eff === 2) {
          // the ricochet's own tracer (isRicochet, same shooter, the next tick: +0.1 s, 3 of 4 in the trial)
          var near = ric.filter(function (x) { return x[1] === att && x[0] - t >= -0.01 && x[0] - t <= 0.15; });
          if (near.length) {
            var best = near.reduce(function (m, x) { return Math.abs(x[0] - t) < Math.abs(m[0] - t) ? x : m; });
            var vel = best[2], ln = Math.sqrt(dot(vel, vel)) || 1;
            out = vel.map(function (x) { return r3n(x / ln); });
          }
        }
        hits.push([r3n(t), vid, att !== null ? att : -1, hi, pi, pts.length, eff, grp].concat(r3(pos), r3(n), r3(d), [r3n(size)], out,
          [(approx ? 1 : 0) | fromSt << 1, Math.trunc(dmg || 0), Math.round(cal * 10) / 10]));
        count('points placed');
      });
    });
    var marks = [], done = new Set();
    c.stickers.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (s) {
      var t = s[0], vid = s[1], seg = s[2], k = key(vid, seg,t);
      if (done.has(k)) return;
      done.add(k);
      if (seen.has(k) && seen.get(k) <= t + 0.01) { count('stickers of a hit seen'); return; }
      var r = resolve(vid, (seg >> 8n) << 8n, 0, t);
      if (r[0] === null) { count('sticker not placed: ' + r[1]); return; }
      var idx = Number(seg & 255n), kind = idx < kinds.length ? kinds[idx] : ['unknown', 0.2];
      marks.push([r3n(t), vid, r[0][0], kind[0].indexOf('hole') >= 0 ? 0 : 1].concat(r3(r[0][1]), r3(r[0][2]), [r3n(kind[1]), r[0][4] ? 1 : 0]));
      count('sticker marks placed');
    });
    var muzzles = c.shooting.slice().sort(function (a, b) { return a[0] - b[0]; }).map(function (m) { return [r3n(m[0]), m[1], Math.trunc(m[2] || 1), Math.trunc(m[3] || 0)]; });
    var fx = { hits: hits, marks: marks, muzzles: muzzles, effectStats: stats,
      hitFields: ['t', 'target', 'attacker', 'hit', 'point', 'points', 'effect', 'grp', 'px', 'py', 'pz', 'nx', 'ny', 'nz', 'dx', 'dy', 'dz', 'size', 'rx', 'ry', 'rz', 'flags', 'damage', 'caliber'],
      markFields: ['t', 'target', 'grp', 'kind', 'px', 'py', 'pz', 'nx', 'ny', 'nz', 'size', 'approx'],
      muzzleFields: ['t', 'shooter', 'burstCount', 'shellType'] };
    Object.assign(battle, fx);
    return fx;
  }

  var api = { FORMAT: FORMAT, source: source, build: build, shotRows: shotRows, chunkId: chunkId, effects: effects, Collector: Collector, unb64: unb64, variantKey:variantKey, lives:lives, lifeAt:lifeAt, sightAt:sightAt, hpAt:hpAt, deathAt:deathAt, wreckFrom:wreckFrom, miniAt:miniAt, placeState:placeState, ghostAt:ghostAt, trackOf:trackOf, Vehicles:Vehicles, trajectory:trajectory, TURN_MAX:TURN_MAX, tracerReach:tracerReach, growTracer:growTracer, poiPoints: poiPoints, POI_KINDS: POI_KINDS, poiStates: poiStates, poiUses: poiUses, poiStateAt: poiStateAt, poiApplication: poiApplication, POI_ACTION: POI_ACTION,
    DELAY: DELAY, AIM_HALF: AIM_HALF, AIM_TURN: AIM_TURN, AIM_SLIDE: AIM_SLIDE, SPOT_AHEAD: SPOT_AHEAD, posSpan: posSpan, gunSpan: gunSpan, aimWhy: aimWhy, spreadTicks: spreadTicks, TICK: TICK, IN_FLIGHT: IN_FLIGHT, aimAt: aimAt, aimTable: aimTable, aimBlend: aimBlend,
    setInflate: function (fn) { inflate = fn; } };
  // the hit point geometry, also the rebuilt hit scene's (web/battle/scene.js)
  Object.assign(api, { Model: Model, decodeSegment: decodeSegment, collideHitPoint: collideHitPoint, facing: facing });
  // 17.12 (BACKLOG 111): which client's definitions fit a replay - the replay header's version does not tell (several
  // definitions files of one version as the client's packages changed): the one leaving the fewest events undecoded.
  // list: [{name, value}] in the order of preference; the first that leaves none is taken at once (one decode)
  // an event the definitions could not decode (the battle results and arena updates stay undecoded with every
  // definitions file: not counted)
  var NO_INFLATE = 'no synchronous inflate in the page';
  function undecodedEvent(ev) {
    if (ev.error && String(ev.error).indexOf(NO_INFLATE) >= 0) return false;
    return ev.ev === 'undecoded' || ev.ev === 'component_undecoded' || !!(ev.note && /no \.def|beyond/.test(ev.note));
  }
  function undecoded(defs, stream) {
    var n = 0;
    D.setInflate(function () { throw new Error(NO_INFLATE); });
    try {
      new D.Decoder(defs.schemaObject || (defs.schemaObject = new D.Schema(defs.schema)), { skip: new Map(LEAN_TYPES), skipProperties: LEAN_PROPERTIES })
        .decode(stream, function (ev) { if (undecodedEvent(ev)) n++; });
    } catch (e) { return Infinity; }
    return n;
  }
  function fittingDefs(list, stream) {
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var n = undecoded(list[i].value, stream);
      if (!best || n < best.undecoded) best = { name: list[i].name, value: list[i].value, undecoded: n };
      if (n === 0) break;
    }
    return best;
  }
  /* 18.12 (BACKLOG 189, audit item 4): fittingDefs and build in one - the first candidate is built at once, its decode
     counting what it left undecoded; none left: that build is the result (one decode where it took two or more). Else
     the others are tried as fittingDefs tries them and the battle built again only when another one fits better. The
     same choice as fittingDefs (same order, same count) and so the same battle. -> {built, fit, decodes} */
  function buildFitting(list, info, stream) {
    var tally = {}, first = null, n0 = Infinity, made = 0;
    if (!list.length) return null;
    try { first = build(list[0].value, info, stream, tally); n0 = tally.undecoded; made++; }
    catch (e) { first = null; made++; n0 = undecoded(list[0].value, stream); made++; }   // as fittingDefs counts it; built again below if it is the one (the same error)
    var best = { name: list[0].name, value: list[0].value, undecoded: n0 };
    for (var i = 1; i < list.length && best.undecoded !== 0; i++) {
      var n = undecoded(list[i].value, stream); made++;
      if (n < best.undecoded) best = { name: list[i].name, value: list[i].value, undecoded: n };
    }
    var built = best.name === list[0].name && first ? first : null;
    if (!built) { built = build(best.value, info, stream); made++; }
    return { built: built, fit: best, decodes: made };
  }
  /* 18.12 (BACKLOG 189, audit item 5): what effects reads of the decode, kept with the stored battle - the hits, stickers,
     ricochet tracers and shots of the collector and the definitions' sticker kinds - so that a vehicle file found later
     places the hit points again (effects(inputs, battle, {stickers: inputs.kinds}, info, docs): the same function on the
     same inputs, the same result) without decoding the replay again. lacked(battle, docs): the configurations whose
     vehicle file the placement lacked (the stored battle's 'lacked'). */
  function effectInputs(c, defs) {
    var ric = [];
    c.tracers.forEach(function (tr) { if (tr[5]) ric.push(tr); });
    return { hits: c.hits, stickers: c.stickers, tracers: ric, shooting: c.shooting, kinds: defs.stickers || [] };
  }
  function lacked(battle, docs) {
    var out = {};
    battle.vehicles.forEach(function (v) { lives(v).forEach(function (c) { var k = c.key || c.type; if (k && !(docs && docs[k])) out[k] = 1; }); });
    return Object.keys(out);
  }
  Object.assign(api, { undecoded: undecoded, fittingDefs: fittingDefs, buildFitting: buildFitting, undecodedEvent: undecodedEvent,
    effectInputs: effectInputs, lacked: lacked });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else self.PlaybackBattle = api;
})();
