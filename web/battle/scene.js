/* Bullba Hits: the scene of a hit rebuilt from the replay, made by the page (17.12.2026, BACKLOG 131). The port of the mod's
   replay_scene.py (its Tracks excepted: web/battle/records.js collects the poses) - the same rules, thresholds, field names
   and block shape: the target posed at the SERVER's moments (position 0.2 s, turret and gun 0.1 s before the hit packet),
   every contact decoded on its part's box and collided with that part's model, read again at the server's contact, the
   shot's flight, the vehicle as it was at the hit (its life's descriptor), wheels and armoured prefabs as the statics give
   them, and the comparison with the snapshot where the hit has one. The geometry is web/playback/battle.js's (Model,
   decodeSegment, collideHitPoint, facing). No DOM: runs in the page, in a Web Worker and under node.
   Inputs (what needs the client's own code comes as an argument, in the shape the mod's Python gets it):
     poses   - the battle's 'poses' record: as stored (replay_run.poses_json: positions [[vid, base64 float32 times, base64
               float32 rows of x y z yaw pitch roll]], guns [[vid, base64 float32 times, [codes]]], ownYaw / ownPitch [base64
               times, base64 values], compact [[vid, text]], lives [[vid, [[when, text]]]]) or already in memory (posesOf).
     live    - the live battle ({hits}) or null: only its boxes are read (recoverBoxes); outside the game there is none.
     source  - {statics(compact) -> replay_scene's statics of a compact descriptor (exporter.scene_statics + SceneSource's
               boxes and extras; the store keeps the first build's), model(resource) -> [model file key, model file value]};
               either throws when it cannot give one.
   BattleScene.attach(battle, poses, live, source, key) -> the report; new BattleScene.Scenes(...).scene(hit) -> [block, why]. */
(function () {
  'use strict';
  var PB = typeof PlaybackBattle !== 'undefined' ? PlaybackBattle : (typeof require === 'function' ? require('../playback/battle.js') : null);

  var FORMAT = 3;
  // The pose of a hit: the moments the SERVER collided the shell (replay_scene.py, 20.11, outputs/shot-reconstruction-2026-11-20.md).
  var SERVER_POSE_DELAY = 0.2, SERVER_ANGLES_DELAY = 0.1;
  var CONTACT_PAST = 0.5, CONTACT_TOLERANCE = 0.02, CONTACT_PROBE = 0.03;
  var LINE_BEFORE = 8.0, LINE_AFTER = 3.0, LINE_REACH = 0.15;
  var ANGLE_GAP = 0.5, PACKET_GAP = 0.5, STOP_WINDOW = 0.15, BOX_RESIDUAL = 1e-5;
  var YAW_STEP = 360.0 / 1024.0;
  var LIMIT_HULL = 'hull at rest on the chassis, both at the replay\'s orientation: the game\'s placing on the terrain and the hull\'s sway after shots are not in the replay';
  var LIMIT_PACKED = 'turret yaw and gun pitch from the packed angles (steps of %.2f and %.2f degrees), interpolated to %.2f s before the hit, the server\'s moment';
  var LIMIT_OWN = 'turret yaw and gun pitch from the own vehicle\'s recorded angles (no packed angles), %.2f s before the hit';
  var LIMIT_TRACER = 'contact estimated: the client model has no armour where the server hit; the plate the tracer\'s line meets';
  var LIMIT_BOX = 'part %s: the client box is unknown, the box of the model vertices is taken - its points are approximate';
  var LIMIT_EXTRAS = 'wheels and armoured prefabs left out: the vehicle XML was not read (%s)';
  var LIMIT_PREFAB = 'prefab %s at its default position: the replay has no state of it';
  var INVALID_NETWORK_ID = 0, WHEEL_SIDES = 16;
  var APPROXIMATE_BOXES = ['vertices', 'recovered+vertices'];
  var MOTION_FIELDS = ['gameTime', 'x', 'y', 'z', 'speed', 'hullYawRate', 'hullYaw', 'turretYaw', 'gunPitch'];
  var MOTION_BEFORE = 4.0, MOTION_AFTER = 0.5, MOTION_FROM = 'replay';
  var RAD_TO_DEG = 180.0 / Math.PI;

  // ---- Python 2.7's numbers and texts --------------------------------------------------------------------------------
  function isDict(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function has(o, k) { return isDict(o) && Object.prototype.hasOwnProperty.call(o, k); }
  function get(o, k) { return has(o, k) ? o[k] : undefined; }
  function none(v) { return v === undefined || v === null; }
  function truthy(v) { return !(none(v) || v === false || v === 0 || v === '' || (Array.isArray(v) && !v.length) || (isDict(v) && !Object.keys(v).length) || (v && typeof v.length === 'number' && !v.length)); }
  function degrees(x) { return x * RAD_TO_DEG; }
  // round(x, n): the exact value rounded half away from zero (Python 2.7), as toFixed does on |x|
  function round(x, n) {
    x = +x;
    if (!isFinite(x)) return x;
    var r = +Math.abs(x).toFixed(n || 0);
    return x < 0 ? -r : r;
  }
  // '%.nf': the exact value rounded half to even
  function fixed(x, n) {
    var a = Math.abs(x), up = a.toFixed(n), exact = a.toFixed(Math.min(100, n + 60)), cut = exact.indexOf('.') + 1 + n;
    var rest = exact.slice(n ? cut : cut - 1).replace('.', ''), text = up;
    if (/^50*$/.test(rest)) {
      var down = n ? exact.slice(0, cut) : exact.slice(0, exact.indexOf('.'));
      if ((+down.charAt(down.length - 1)) % 2 === 0) text = down;
    }
    return (x < 0 && +text !== 0 ? '-' : '') + text;
  }
  function format(text, args) {
    var k = 0;
    return text.replace(/%(\.(\d+)f|s)/g, function (m, f, digits) { var v = args[k++]; return f === 's' ? pyText(v) : fixed(+v, +digits); });
  }
  function pyText(v) { return v === null || v === undefined ? 'None' : v === true ? 'True' : v === false ? 'False' : String(v); }
  function errorText(e) { return e && e.message !== undefined ? (e.message || (e.name || 'Error')) : String(e); }
  // int(value) of a JSON field: a number or a decimal text, else null (Python's TypeError / ValueError)
  function bigint(v) {
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number') return isFinite(v) ? BigInt(Math.trunc(v)) : null;
    if (typeof v === 'boolean') return v ? 1n : 0n;
    if (typeof v === 'string' && /^\s*[-+]?\d+\s*$/.test(v)) return BigInt(v.trim());
    return null;
  }
  function float(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string' && v.trim() && isFinite(+v)) return +v;
    throw new TypeError('float() argument: ' + pyText(v));
  }
  // Python's == of JSON values (1 == 1.0, dicts by their items)
  function same(a, b) {
    if (a === b) return true;
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (Array.isArray(a) && Array.isArray(b)) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false; return true; }
    if (isDict(a) && isDict(b)) {
      var ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (var j = 0; j < ka.length; j++) if (!has(b, ka[j]) || !same(a[ka[j]], b[ka[j]])) return false;
      return true;
    }
    return false;
  }
  function bisectRight(a, x, lo, hi) { lo = lo || 0; hi = hi === undefined ? a.length : hi; while (lo < hi) { var m = (lo + hi) >> 1; if (x < a[m]) hi = m; else lo = m + 1; } return lo; }
  function bisectLeft(a, x, lo, hi) { lo = lo || 0; hi = hi === undefined ? a.length : hi; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
  function slice(a, from, to) { return Array.prototype.slice.call(a, from, to); }

  // ---- small linear algebra: column-major 4x4 as the records and three.js --------------------------------------------
  function mm(a, b) {
    var out = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return out;
  }
  function T(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, float(x), float(y), float(z), 1]; }
  function RX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function RY(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
  function RZ(a) { var c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function rigidInverse(m) {
    var o = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], r, c;
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++) o[c * 4 + r] = m[r * 4 + c];
    for (r = 0; r < 3; r++) o[12 + r] = -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]);
    return o;
  }
  function apply(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  }
  function rotationAngle(a, b) {
    var r = mm(rigidInverse(a), b);
    var s = Math.sqrt(Math.pow(r[6] - r[9], 2) + Math.pow(r[8] - r[2], 2) + Math.pow(r[1] - r[4], 2)) / 2.0;
    return degrees(Math.atan2(s, (r[0] + r[5] + r[10] - 1.0) / 2.0));
  }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function length(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var n = length(a); return [a[0] / n, a[1] / n, a[2] / n]; }
  function wrap(a) { while (a > Math.PI) a -= 2.0 * Math.PI; while (a < -Math.PI) a += 2.0 * Math.PI; return a; }
  function rounded(values, digits) { var d = digits === undefined ? 6 : digits; return slice(values).map(function (v) { return round(float(v), d); }); }
  function incidenceOf(direction, normal) { return round(degrees(Math.acos(Math.max(-1.0, Math.min(1.0, -dot(direction, normal))))), 4); }

  // ---- the replay's poses ----------------------------------------------------------------------------------------------
  function f32(text) { var u = PB.unb64(text); return new Float32Array(u.buffer, u.byteOffset, u.length >> 2); }
  function pairs(value, fn) {     // [[vid, ...]] (stored), a Map or an object keyed by vid -> Map of numbers
    var out = new Map();
    if (value instanceof Map) value.forEach(function (v, k) { out.set(Number(k), fn ? fn(v) : v); });
    else if (Array.isArray(value)) value.forEach(function (row) { out.set(Number(row[0]), fn ? fn(row.length > 2 ? row.slice(1) : row[1]) : (row.length > 2 ? row.slice(1) : row[1])); });
    else if (isDict(value)) Object.keys(value).forEach(function (k) { out.set(Number(k), fn ? fn(value[k]) : value[k]); });
    return out;
  }
  function track(v, codes) { return [typeof v[0] === 'string' ? f32(v[0]) : v[0], codes ? v[1] : (typeof v[1] === 'string' ? f32(v[1]) : v[1])]; }
  // The poses record in the form this module reads: Maps by vehicle id, float32 arrays (replay_run.json_poses)
  function posesOf(value) {
    if (!value || value._scenePoses) return value || null;
    var own = function (v) { return v ? track(v) : [new Float32Array(0), new Float32Array(0)]; };
    return { _scenePoses: true, type: 'poses', format: value.format, playerVehicleId: value.playerVehicleId, serverTimeAtStart: value.serverTimeAtStart,
      positions: pairs(value.positions, function (v) { return track(v); }), guns: pairs(value.guns, function (v) { return track(v, true); }),
      ownYaw: own(value.ownYaw), ownPitch: own(value.ownPitch), compact: pairs(value.compact),
      lives: pairs(value.lives || [], function (v) { return v.map(function (l) { return [float(l[0]), l[1]]; }); }) };
  }
  function livesOf(poses, vid) {
    var lives = poses.lives.get(vid);
    if (lives && lives.length) return lives;
    var compact = poses.compact.get(vid);
    return compact ? [[0.0, compact]] : [];
  }
  function compactAt(poses, vid, t) {
    var lives = livesOf(poses, vid);
    if (!lives.length) return null;
    var i = bisectRight(lives.map(function (l) { return float(l[0]); }), float(t) + 1e-6);
    return lives[Math.max(i - 1, 0)][1];
  }
  function compactText(value) {      // a compact descriptor's bytes (Uint8Array or latin-1 text) as base64 text
    var s = '';
    if (typeof value === 'string') s = value;
    else for (var i = 0; i < value.length; i++) s += String.fromCharCode(value[i]);
    return btoa(s);
  }
  function snapshotCompact(hit) {
    var target = hit.target;
    if (!isDict(target)) return null;
    var value = target.compactDescriptor;
    if (!truthy(value)) {
      var ref = target.vehicleRef;
      value = typeof ref === 'string' && ref.indexOf(':') >= 0 ? ref.split(':')[0].split('#')[0] : null;
    }
    return truthy(value) ? String(value) : null;
  }
  function flightTime(origin, velocity, gravity, stop) {
    var vv = dot(velocity, velocity);
    if (!(vv > 1e-9)) return null;
    var t = Math.max(0.0, dot(sub(stop, origin), velocity) / vv);
    for (var k = 0; k < 30; k++) {
      var x = [origin[0] + velocity[0] * t, origin[1] + velocity[1] * t - 0.5 * gravity * t * t, origin[2] + velocity[2] * t];
      var w = [velocity[0], velocity[1] - gravity * t, velocity[2]], r = sub(x, stop), df = dot(w, w) - r[1] * gravity;
      if (!(Math.abs(df) > 1e-12)) break;
      var dt = -dot(r, w) / df;
      t = Math.max(0.0, t + dt);
      if (Math.abs(dt) < 1e-10) break;
    }
    return t;
  }
  function poseAt(tr, t) {
    if (!tr) return [null, null];
    var times = tr[0], values = tr[1], n = times.length;
    if (!n) return [null, null];
    var i = bisectRight(times, t), row = function (k) { return slice(values, k * 6, k * 6 + 6); };
    if (i === 0) return [row(0), times[0] - t];
    if (i === n) return [row(n - 1), t - times[n - 1]];
    var ta = times[i - 1], tb = times[i];
    if (tb - ta > PACKET_GAP) return [row(i - 1), t - ta];
    var f = tb > ta ? (t - ta) / (tb - ta) : 0.0, a = row(i - 1), b = row(i);
    return [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f,
      a[3] + wrap(b[3] - a[3]) * f, a[4] + wrap(b[4] - a[4]) * f, a[5] + wrap(b[5] - a[5]) * f], 0.0];
  }
  function lastAt(tr, t) {
    if (!tr) return null;
    var i = bisectRight(tr[0], t + 1e-6);
    return i ? [tr[0][i - 1], tr[1][i - 1]] : null;
  }
  function sampleAt(times, values, t, angle) {
    var i = bisectRight(times, t + 1e-6);
    if (!i) return null;
    var a = float(values[i - 1]), ta = times[i - 1];
    if (i === times.length) return [a, ta];
    var tb = times[i];
    if (tb - ta > ANGLE_GAP || !(tb > ta)) return [a, ta];
    var d = float(values[i]) - a;
    if (angle) d = wrap(d);
    return [a + d * Math.min(1.0, Math.max(0.0, (t - ta) / (tb - ta))), ta];
  }
  function worldOf(row) { return mm(mm(mm(T(row[0], row[1], row[2]), RY(row[3])), RX(row[4])), RZ(row[5])); }
  function packedAngles(code, limits) {
    return [2.0 * Math.PI * ((code >> 6) & 1023) / 1024.0 - Math.PI, limits[0] + (code & 63) / 63.0 * (limits[1] - limits[0])];
  }
  // the shooter's motion around replay clock t in the recorder's shape (replay_scene.motion_of)
  function motionOf(poses, vid, t, limits) {
    poses = posesOf(poses);
    var start = poses.serverTimeAtStart, tr = poses.positions.get(vid);
    if (none(start) || !tr || !tr[0].length) return null;
    var times = tr[0], values = tr[1], lo = bisectLeft(times, t - MOTION_BEFORE), hi = bisectRight(times, t + MOTION_AFTER);
    if (hi <= lo) return null;
    var guns = poses.guns.get(vid), own = vid === poses.playerVehicleId, samples = [];
    for (var k = Math.max(lo, 1); k < hi; k++) {
      var tk = times[k], row = slice(values, k * 6, k * 6 + 6), angles = null;
      if (guns && guns[0].length && truthy(limits)) {
        var i = bisectRight(guns[0], tk + 1e-6);
        if (i) {
          var near = slice(guns[0], Math.max(0, i - 1), i + 1);
          var decoded = slice(guns[1], Math.max(0, i - 1), i + 1).map(function (c) { return packedAngles(Number(c), limits); });
          var y = sampleAt(near, decoded.map(function (a) { return a[0]; }), tk, true), p = sampleAt(near, decoded.map(function (a) { return a[1]; }), tk);
          if (y !== null && p !== null) angles = [y[0], p[0]];
        }
      }
      if (angles === null && own && poses.ownYaw[0].length && poses.ownPitch[0].length) {
        var oy = sampleAt(poses.ownYaw[0], poses.ownYaw[1], tk, true), op = sampleAt(poses.ownPitch[0], poses.ownPitch[1], tk);
        if (oy !== null && op !== null) angles = [oy[0], op[0]];
      }
      if (angles === null) continue;
      var tp = times[k - 1], before = slice(values, (k - 1) * 6, k * 6), dt = tk - tp;
      if (!(dt > 0)) continue;
      var speed = length(sub(row.slice(0, 3), before.slice(0, 3))) / dt;
      samples.push([round(float(start) + tk, 3), round(row[0], 2), round(row[1], 2), round(row[2], 2), round(speed, 3),
        round(wrap(row[3] - before[3]) / dt, 4), round(wrap(row[3]), 4), round(wrap(angles[0]), 4), round(angles[1], 4)]);
    }
    if (!samples.length) return null;
    return { fields: MOTION_FIELDS.slice(), samples: samples, from: MOTION_FROM };
  }

  // ---- part models -------------------------------------------------------------------------------------------------------
  function model(document, key) {     // battle.js Model with the file's key and resource (replay_scene.Model)
    var m = new PB.Model(document);
    m.key = key === undefined ? null : key;
    m.resource = document.resource === undefined ? null : document.resource;
    return m;
  }
  function material(tri) { return tri[12] === undefined ? null : tri[12]; }
  // the triangle under a point: nearest plane within `gap`, the point's projection inside it (Model.material_at)
  function materialAt(m, p, gap) {
    var found = null;
    gap = gap === undefined ? 0.02 : gap;
    for (var i = 0; i < m.tris.length; i++) {
      var tr = m.tris[i], x = [p[0] - tr[0], p[1] - tr[1], p[2] - tr[2]];
      var off = Math.abs(x[0] * tr[9] + x[1] * tr[10] + x[2] * tr[11]);
      if (!(off < gap)) continue;
      var d11 = tr[3] * tr[3] + tr[4] * tr[4] + tr[5] * tr[5], d12 = tr[3] * tr[6] + tr[4] * tr[7] + tr[5] * tr[8];
      var d22 = tr[6] * tr[6] + tr[7] * tr[7] + tr[8] * tr[8], det = d11 * d22 - d12 * d12;
      if (!det) continue;
      var p1 = x[0] * tr[3] + x[1] * tr[4] + x[2] * tr[5], p2 = x[0] * tr[6] + x[1] * tr[7] + x[2] * tr[8];
      var u = (d22 * p1 - d12 * p2) / det, v = (d11 * p2 - d12 * p1) / det;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
      found = tr; gap = off;
    }
    return found;
  }
  function wheelDocument(wheel, mat) {
    var r = float(wheel.radius), h = float(wheel.width) / 2.0, n = Math.round(float(truthy(wheel.sides) ? wheel.sides : WHEEL_SIDES));
    var vertices = [], indices = [], k;
    [-h, h].forEach(function (side) { for (var j = 0; j < n; j++) { var a = 2.0 * Math.PI * j / n; vertices.push([side, r * Math.cos(a), r * Math.sin(a)]); } });
    for (k = 0; k < n; k++) { var b = (k + 1) % n; indices.push(k, n + b, n + k, k, b, n + b); }
    for (k = 1; k < n - 1; k++) indices.push(n, n + k, n + k + 1, 0, k + 1, k);
    return { groups: [{ material: mat, vertices: vertices, indices: indices }] };
  }
  function wheelModel(spec) {
    var wheel = spec.wheel, mat = spec.material;
    try {
      var r = float(wheel.radius), h = float(wheel.width) / 2.0;
      if (!(r > 0 && h > 0 && truthy(mat))) return [null, null];
      return [model(wheelDocument(wheel, mat), null), [[-h, -r, -r], [h, r, r]]];
    } catch (e) { return [null, null]; }
  }
  function nominal(armor, mat) {
    var entry = !none(mat) && isDict(armor) ? get(armor, mat) : undefined;
    if (none(entry)) return null;
    try { return float(entry.armor); } catch (e) { return null; }
  }

  // ---- the client's part box ---------------------------------------------------------------------------------------------
  function recoverBoxes(liveHits) {
    var observed = new Map(), written = new Map();
    (liveHits || []).forEach(function (hit) {
      var target = isDict(hit) ? hit.target : null;
      if (!isDict(target)) return;
      var resources = new Map();
      (target.parts || []).forEach(function (p) { if (isDict(p)) resources.set(p.id === undefined ? null : p.id, p.resource === undefined ? null : p.resource); });
      var raws = hit.rawHitPoints || [], points = hit.points || [];
      for (var k = 0; k < Math.min(raws.length, points.length); k++) {
        var raw = raws[k], point = points[k];
        if (!isDict(point)) continue;
        var part = point.part, resource = resources.get(part);
        if (!(Number.isInteger(part) && part >= 0 && truthy(resource))) continue;
        var bounds = point.partBounds;
        if (truthy(bounds) && !written.has(resource)) written.set(resource, bounds);
        if (!has(point, 'start') || !has(point, 'end')) continue;
        var seg = isDict(raw) ? bigint(raw.segment) : null;
        if (seg === null) continue;
        if (!observed.has(resource)) observed.set(resource, [[], [], []]);
        var rows = observed.get(resource);
        for (var i = 0; i < 3; i++) {
          var qs = Number((seg >> BigInt(16 + 8 * i)) & 255n), qe = Number((seg >> BigInt(40 + 8 * i)) & 255n);
          rows[i].push([qs - 0.01 * (qe - qs), float(point.start[i])]);
          rows[i].push([qe + 0.01 * (qe - qs), float(point.end[i])]);
        }
      }
    });
    var out = new Map();
    written.forEach(function (bounds, resource) { out.set(resource, [bounds[0].map(float), bounds[1].map(float), 'record', 0.0]); });
    observed.forEach(function (rows, resource) {
      if (out.has(resource)) return;
      var lo = [null, null, null], hi = [null, null, null], worst = 0.0;
      rows.forEach(function (pts, i) {
        var n = pts.length, sx = 0, sy = 0;
        pts.forEach(function (q) { sx += q[0]; sy += q[1]; });
        var mx = sx / n, my = sy / n, sxx = 0, sxy = 0;
        pts.forEach(function (q) { sxx += Math.pow(q[0] - mx, 2); });
        if (sxx < 1e-9) return;
        pts.forEach(function (q) { sxy += (q[0] - mx) * (q[1] - my); });
        var slope = sxy / sxx, base = my - slope * mx, residual = 0;
        pts.forEach(function (q) { residual = Math.max(residual, Math.abs(base + slope * q[0] - q[1])); });
        if (residual > BOX_RESIDUAL) return;
        lo[i] = base; hi[i] = base + 255.0 * slope; worst = Math.max(worst, residual);
      });
      out.set(resource, [lo, hi, 'recovered', worst]);
    });
    return out;
  }
  function partBox(part, m, recovered) {
    var bounds = part.bounds;
    if (truthy(bounds)) return [[bounds[0].map(float), bounds[1].map(float)], 'client'];
    var known = recovered.get(part.resource === undefined ? null : part.resource), vlo = m.vertexBox[0], vhi = m.vertexBox[1];
    if (known !== undefined) {
      var lo = known[0], hi = known[1];
      if (lo.indexOf(null) < 0 && hi.indexOf(null) < 0) return [[lo.slice(), hi.slice()], known[2]];
      if (lo.some(function (x) { return x !== null; }))
        return [[[0, 1, 2].map(function (i) { return lo[i] === null ? vlo[i] : lo[i]; }), [0, 1, 2].map(function (i) { return hi[i] === null ? vhi[i] : hi[i]; })], 'recovered+vertices'];
    }
    return [[vlo.slice(), vhi.slice()], 'vertices'];
  }

  // ---- one battle ----------------------------------------------------------------------------------------------------------
  function Scenes(poses, live, source, shotEvents) {
    this.poses = posesOf(poses); this.source = source;
    this.player = this.poses.playerVehicleId;
    this.start = this.poses.serverTimeAtStart;
    this.recovered = recoverBoxes((live || {}).hits);
    this.statics = new Map(); this.models = new Map();
    this.stops = new Map(); this.tracers = new Map(); this.stopsOf = new Map();
    var self = this;
    (shotEvents || []).forEach(function (s) {
      if (s.event === 'stop' && !none(s.position) && !none(s.gameTime)) {
        var shooter = s.shooterId === undefined ? null : s.shooterId;
        if (!self.stops.has(shooter)) self.stops.set(shooter, []);
        self.stops.get(shooter).push([float(s.gameTime), s.position]);
        if (!none(s.tracerId)) self.stopsOf.set(s.tracerId, s);
      } else if (s.event === 'tracer' && !none(s.id)) self.tracers.set(s.id, s);
    });
  }
  Scenes.prototype.static = function (compact) {
    if (!this.statics.has(compact)) {
      try { this.statics.set(compact, [this.source.statics(compact), null]); }
      catch (e) { this.statics.set(compact, [null, 'vehicle descriptor unavailable: ' + errorText(e)]); }
    }
    return this.statics.get(compact);
  };
  Scenes.prototype.model = function (resource) {
    if (!this.models.has(resource)) {
      try {
        var found = this.source.model(resource);
        this.models.set(resource, [model(found[1], found[0]), null]);
      } catch (e) { this.models.set(resource, [null, 'part model unavailable: ' + errorText(e)]); }
    }
    return this.models.get(resource);
  };
  Scenes.prototype.scene = function (hit) {
    if (none(this.start)) return [null, 'no server time at start in the replay'];
    var when = hit.gameTime;
    if (none(when)) return [null, 'hit without gameTime'];
    var tHit = float(when) - float(this.start), tid = hit.targetId === undefined ? null : hit.targetId, aid = hit.attackerId === undefined ? null : hit.attackerId;
    // the vehicle the target id was AT THE HIT - the snapshot's own when the hit has one: the client's at the hit
    var compact = null, statics = null, error = null, self = this;
    [snapshotCompact(hit), compactAt(this.poses, tid, tHit)].forEach(function (candidate) {
      if (!truthy(candidate) || statics !== null) return;
      compact = candidate;
      var got = self.static(compact); statics = got[0]; error = got[1];
    });
    if (!truthy(compact)) return [null, 'no compact descriptor of the target in the replay'];
    if (none(statics)) return [null, error];
    var tr = this.poses.positions.get(tid);
    var out = { format: FORMAT, source: 'replay', poseDelay: SERVER_POSE_DELAY, anglesDelay: SERVER_ANGLES_DELAY, limits: [LIMIT_HULL], problems: [] };
    var tPose = tHit - SERVER_POSE_DELAY;
    out.poseTime = round(float(this.start) + tPose, 4);
    var pg = poseAt(tr, tPose), row = pg[0], gap = pg[1], world = null;
    if (row === null) out.problems.push('no position of the target in the replay');
    else if (gap > PACKET_GAP) out.problems.push(format('no position of the target within %.1f s of the hit (%.1f s)', [PACKET_GAP, gap]));
    else world = worldOf(row);
    var ang = this.anglesAt(tid, statics, tHit - SERVER_ANGLES_DELAY, out), yaw = ang[0], pitch = ang[1];
    if (yaw === null) {
      out.problems.push('no turret and gun angles of the target in the replay: turret and gun at 0');
      yaw = pitch = 0.0;
    }
    var hp = statics.hullPosition, tp = statics.turretPosition, gp = statics.gunPosition;
    var hull = T(hp[0], hp[1], hp[2]);
    var turret = mm(mm(mm(hull, T(tp[0], tp[1], tp[2])), RX(truthy(statics.turretPitch) ? float(statics.turretPitch) : 0.0)), RY(yaw));
    var gun = mm(mm(turret, T(gp[0], gp[1], gp[2])), RX(pitch));
    var poses = [T(0, 0, 0), hull, turret, gun];
    var target = { type: statics.type === undefined ? null : statics.type, compactDescriptor: compact, turretYaw: round(yaw, 6), gunPitch: round(pitch, 6), parts: [] };
    if (world !== null) target.worldTransform = rounded(world);
    var snapshotParts = new Map();
    ((isDict(hit.target) ? hit.target.parts : null) || []).forEach(function (p) { if (isDict(p)) snapshotParts.set(p.id === undefined ? null : p.id, p); });
    var parts = new Map();
    (statics.parts || []).forEach(function (spec) {
      var pid = spec.id === undefined ? null : spec.id;
      // a static part after the four (the outer track pair) sits in the chassis frame, as the client connects it
      var pose = pid < poses.length ? poses[pid < 0 ? poses.length + pid : pid] : poses[0];
      var part = { id: pid, name: spec.name === undefined ? null : spec.name, transform: rounded(pose) };
      if (truthy(spec.resource)) part.resource = spec.resource;
      var armor = spec.armor === undefined ? null : spec.armor, sameSnap = snapshotParts.get(pid);
      if (armor !== null && sameSnap !== undefined && same(sameSnap.armor === undefined ? null : sameSnap.armor, armor)) part.armorFrom = 'snapshot';
      else if (armor !== null) part.armor = armor;
      var got = truthy(spec.resource) ? self.model(spec.resource) : [null, 'no part model resource'], m = got[0];
      if (m !== null) {
        part.modelKey = m.key;
        var bb = partBox(spec, m, self.recovered), box = bb[0];
        part.bounds = [rounded(box[0], 7), rounded(box[1], 7)]; part.boundsFrom = bb[1];
        if (APPROXIMATE_BOXES.indexOf(bb[1]) >= 0) part.approximate = true;
        parts.set(pid, [part, m, box, armor !== null ? armor : (none(get(sameSnap, 'armor')) ? null : sameSnap.armor)]);
      } else part.modelError = got[1];
      target.parts.push(part);
    });
    this.extraParts(statics, poses, snapshotParts, target, parts, out);
    out.target = target;
    this.partIds = new Set((statics.parts || []).map(function (spec) { return spec.id === undefined ? null : spec.id; }));
    this.maxStatic = this.partIds.size ? Math.max.apply(null, Array.from(this.partIds)) : 3;
    this.prefabIds = target.parts.filter(function (p) { return truthy(p.prefab) && parts.has(p.id); }).map(function (p) { return p.id; });
    out.points = (hit.rawHitPoints || []).map(function (raw) { return self.point(raw, parts); });
    // a part without its client box matters where a point lies on it (its other parts only draw)
    Array.from(new Set(out.points.filter(function (p) { return truthy(p.approximate); }).map(function (p) { return p.part; })))
      .sort(function (a, b) { return a - b; }).forEach(function (pid) { out.limits.push(format(LIMIT_BOX, [parts.get(pid)[0].name])); });
    var flight = this.flightOf(hit, float(when));
    if (flight !== null) out.flight = { tracer: flight[0].id === undefined ? null : flight[0].id, stop: flight[1].id === undefined ? null : flight[1].id };
    this.serverContacts(out, parts, world, flight);
    // range and the shooter's place at the pose time, as live (none when the shooter is not in view)
    var ag = poseAt(this.poses.positions.get(aid), tPose), aRow = ag[0], aGap = ag[1];
    if (world !== null && aRow !== null && aGap <= PACKET_GAP) {
      out.attackerPositionAtImpact = rounded(aRow.slice(0, 3));
      out.rangeAtImpact = round(length(sub(row.slice(0, 3), aRow.slice(0, 3))), 4);
    }
    var stop = this.stopOf(aid, float(when));
    if (stop !== null && world !== null) {
      var gaps = out.points.filter(function (p) { return p.status === 'resolved' && parts.has(p.part); })
        .map(function (p) { return length(sub(apply(mm(world, parts.get(p.part)[0].transform), p.position), stop)); });
      if (gaps.length) out.stopDistance = round(Math.min.apply(null, gaps), 4);
    }
    if (!out.problems.length) delete out.problems;
    return [out, null];
  };
  Scenes.prototype.anglesAt = function (tid, statics, t, out) {
    var limits = statics.pitchLimits, guns = this.poses.guns.get(tid);
    if (guns && guns[0].length && truthy(limits)) {
      // only the two samples around the moment are decoded (a battle has thousands)
      var i = bisectRight(guns[0], t + 1e-6);
      if (i) {
        var lo = Math.max(0, i - 1);
        var decoded = slice(guns[1], lo, i + 1).map(function (c) { return packedAngles(Number(c), limits); }), near = slice(guns[0], lo, i + 1);
        var y = sampleAt(near, decoded.map(function (a) { return a[0]; }), t, true), p = sampleAt(near, decoded.map(function (a) { return a[1]; }), t);
        var pitchStep = degrees(limits[1] - limits[0]) / 63.0;
        out.angles = { from: 'gunAnglesPacked', time: round(float(this.start) + t, 4), interpolated: true, sampleTime: round(float(this.start) + y[1], 4),
          yawStep: round(YAW_STEP, 4), pitchStep: round(pitchStep, 4) };
        out.limits.push(format(LIMIT_PACKED, [YAW_STEP, pitchStep, SERVER_ANGLES_DELAY]));
        return [y[0], p[0]];
      }
    }
    if (tid === this.player && this.poses.ownYaw[0].length && this.poses.ownPitch[0].length) {
      var oy = sampleAt(this.poses.ownYaw[0], this.poses.ownYaw[1], t, true), op = sampleAt(this.poses.ownPitch[0], this.poses.ownPitch[1], t);
      if (oy !== null && op !== null) {
        out.angles = { from: 'own turret_yaw / gun_pitch', time: round(float(this.start) + t, 4), interpolated: true };
        out.limits.push(format(LIMIT_OWN, [SERVER_ANGLES_DELAY]));
        return [oy[0], op[0]];
      }
    }
    return [null, null];
  };
  Scenes.prototype.flightOf = function (hit, when) {
    var found = [], self = this;
    (hit.traceCandidates || []).forEach(function (tid) {
      var tracer = self.tracers.get(tid), stop = self.stopsOf.get(tid);
      if (tracer === undefined || stop === undefined || none(stop.gameTime)) return;
      if (Math.abs(float(stop.gameTime) - when) < STOP_WINDOW) found.push([tracer, stop]);
    });
    return found.length === 1 ? found[0] : null;
  };
  Scenes.prototype.serverContacts = function (out, parts, world, flight) {
    var first = true;
    for (var k = 0; k < out.points.length; k++) {
      var p = out.points[k];
      if (p.status !== 'resolved' || !truthy(p.start) || !parts.has(p.part)) continue;
      var anchor = first; first = false;
      var s = p.start, e = p.end, span = length(sub(e, s));
      if (!(span > 0)) continue;
      var d = unit(sub(e, s)), past = CONTACT_PAST + 0.01 * span / 1.02;
      var c = [0, 1, 2].map(function (i) { return e[i] - d[i] * past; });
      var gap = length(sub(p.position, c));
      p.contactGap = round(gap, 4);
      if (gap <= CONTACT_TOLERANCE) { p.contact = 'segment'; continue; }
      var entry = parts.get(p.part), part = entry[0], m = entry[1], armor = entry[3];
      var found = m.collide([0, 1, 2].map(function (i) { return c[i] - d[i] * CONTACT_PROBE; }), [0, 1, 2].map(function (i) { return c[i] + d[i] * CONTACT_PROBE; }));
      if (found !== null) {
        var position = [0, 1, 2].map(function (i) { return c[i] - d[i] * CONTACT_PROBE + d[i] * found[0]; });
        place(p, position, d, found[1], armor, 'server');
        continue;
      }
      var line = anchor ? tracerLine(parts, world, flight) : null;
      if (line !== null) {
        var server = apply(part.transform, c);
        if (length(sub(apply(parts.get(line[0])[0].transform, line[1]), server)) > LINE_REACH) line = null;
      }
      if (line === null) { p.contact = 'client'; continue; }
      p.segmentPart = p.part;
      p.part = line[0];
      place(p, line[1], line[2], line[3], parts.get(line[0])[3], 'tracer');
      out.limits.push(LIMIT_TRACER);
    }
  };
  function place(p, position, direction, tri, armor, contact) {
    var normal = PB.facing(tri, direction), client = {};
    // the game's own re-collision, kept for the comparison with the snapshot (compare) and for what it was
    ['part', 'position', 'direction', 'normal', 'material', 'incidence', 'nominal'].forEach(function (k) { if (has(p, k)) client[k] = p[k]; });
    p.client = client;
    Object.assign(p, { position: rounded(position), direction: rounded(direction), normal: rounded(normal), material: material(tri),
      incidence: incidenceOf(direction, normal), contact: contact });
    var mmArmor = nominal(armor, material(tri));
    if (mmArmor !== null) p.nominal = mmArmor; else delete p.nominal;
  }
  function tracerLine(parts, world, flight) {
    if (world === null || flight === null) return null;
    var tracer = flight[0], stop = flight[1], o, v, S, g;
    try { o = tracer.origin.map(float); v = tracer.velocity.map(float); S = stop.position.map(float); g = float(truthy(tracer.gravity) ? tracer.gravity : 0.0); }
    catch (e) { return null; }
    var t = flightTime(o, v, g, S);
    if (t === null) return null;
    var u = unit([v[0], v[1] - g * t, v[2]]);
    var a = [0, 1, 2].map(function (i) { return S[i] - u[i] * LINE_BEFORE; }), b = [0, 1, 2].map(function (i) { return S[i] + u[i] * LINE_AFTER; });
    var best = null;
    parts.forEach(function (entry, pid) {
      var inverse = rigidInverse(mm(world, entry[0].transform)), s = apply(inverse, a), e = apply(inverse, b), found = entry[1].collide(s, e);
      if (found !== null && (best === null || found[0] < best[0])) {
        var d = unit(sub(e, s));
        best = [found[0], pid, [0, 1, 2].map(function (i) { return s[i] + d[i] * found[0]; }), d, found[1]];
      }
    });
    return best === null ? null : best.slice(1);
  }
  Scenes.prototype.extraParts = function (statics, poses, snapshotParts, target, parts, out) {
    if (!has(statics, 'wheels') && !has(statics, 'prefabs')) {
      if (truthy(statics.extrasError) || truthy(statics.wheelsExpected))
        out.limits.push(format(LIMIT_EXTRAS, [truthy(statics.extrasError) ? statics.extrasError : 'not read']));
      return;
    }
    var self = this;
    (statics.wheels || []).forEach(function (spec) {
      if (!(Number.isInteger(spec.id) && spec.id < 0 && truthy(spec.wheel) && truthy(spec.transform))) return;
      var part = {};
      ['id', 'name', 'material', 'wheel'].forEach(function (k) { if (has(spec, k)) part[k] = spec[k]; });
      part.transform = rounded(spec.transform);
      part.poseFrom = 'rest';
      var sameSnap = snapshotParts.get(spec.id), armor = spec.armor === undefined ? null : spec.armor;
      if (armor !== null && sameSnap !== undefined && same(sameSnap.armor === undefined ? null : sameSnap.armor, armor)) part.armorFrom = 'snapshot';
      else if (armor !== null) part.armor = armor;
      var wm = wheelModel(spec);
      if (wm[0] !== null) {
        part.bounds = [rounded(wm[1][0], 7), rounded(wm[1][1], 7)]; part.boundsFrom = 'wheel';
        parts.set(spec.id, [part, wm[0], wm[1], armor !== null ? armor : (none(get(sameSnap, 'armor')) ? null : sameSnap.armor)]);
      }
      target.parts.push(part);
    });
    var number = Math.max.apply(null, target.parts.map(function (p) { return p.id; }).concat([3])) + 1;
    (statics.prefabs || []).forEach(function (spec) {
      var parent = spec.parentPart;
      if (!(Number.isInteger(parent) && 0 <= parent && parent < poses.length && truthy(spec.prefabBase))) return;
      var part = { id: number };
      number += 1;
      Object.assign(part, spec);
      part.poseFrom = 'default';
      part.transform = rounded(mm(poses[parent], spec.prefabBase));
      var got = truthy(spec.resource) ? self.model(spec.resource) : [null, 'no part model resource'], m = got[0];
      if (m !== null) {
        part.modelKey = m.key;
        var bb = partBox(spec, m, self.recovered), box = bb[0];
        part.bounds = [rounded(box[0], 7), rounded(box[1], 7)]; part.boundsFrom = bb[1];
        if (APPROXIMATE_BOXES.indexOf(bb[1]) >= 0) part.approximate = true;
        parts.set(part.id, [part, m, box, spec.armor === undefined ? null : spec.armor]);
      } else part.modelError = got[1];
      target.parts.push(part);
      out.limits.push(format(LIMIT_PREFAB, [truthy(spec.name) ? spec.name : 'prefab']));
    });
  };
  Scenes.prototype.point = function (raw, parts) {
    var seg = isDict(raw) ? bigint(raw.segment) : null;
    if (seg === null) return { status: 'unresolved', why: 'no segment' };
    var params = bigint(truthy(raw.params) ? raw.params : 0);
    if (params === null) throw new TypeError('params: ' + pyText(raw.params));
    var pid = Number((seg >> 8n) & 255n), network = bigint(truthy(raw.networkID) ? raw.networkID : 0);
    if (network === null) network = 0n;
    // the client's part index (DamageFromShotDecoder.parseHitPoint): a contact with a network id is on a dynamic collision
    // (an armoured prefab: the vehicle's one, when it has exactly one); an index above the static parts is a wheel
    if (network && network !== BigInt(INVALID_NETWORK_ID)) pid = this.prefabIds.length === 1 ? this.prefabIds[0] : pid;
    else if (pid > this.maxStatic) pid = this.maxStatic - pid;
    var p = { part: pid, effect: Number(seg & 255n), hitType: Number(params & 15n), shellType: Number((params >> 4n) & 15n),
      caliber: Number((params >> 8n) & 0xffffn) * 0.1, status: 'unresolved' };
    if (!parts.has(pid)) {
      // a part the scene does not have (a wheel or a prefab whose vehicle XML was not read): not rebuilt
      var known = this.partIds.has(pid);
      p.status = known ? 'unresolved' : 'unsupported-part';
      p.why = known ? 'no model of this part' : 'a wheel or prefab the scene does not have';
      return p;
    }
    var entry = parts.get(pid), part = entry[0], m = entry[1], box = entry[2], armor = entry[3];
    var se = PB.decodeSegment(seg, box), s = se[0], e = se[1];
    p.start = rounded(s); p.end = rounded(e); p.boxFrom = part.boundsFrom;
    if (s[0] === e[0] && s[1] === e[1] && s[2] === e[2]) { p.why = 'empty segment'; return p; }
    var found = PB.collideHitPoint(m, box, s, e);
    if (found === null) { p.why = 'no collision (the client then takes the nearest point within its fallback distance)'; return p; }
    var normal = PB.facing(found[2], found[1]);
    Object.assign(p, { position: rounded(found[0]), direction: rounded(found[1]), normal: rounded(normal), status: 'resolved', collision: found[3],
      material: material(found[2]), incidence: incidenceOf(found[1], normal) });
    var mmArmor = nominal(armor, material(found[2]));
    if (mmArmor !== null) p.nominal = mmArmor;
    if (truthy(part.approximate)) p.approximate = true;
    return p;
  };
  Scenes.prototype.stopOf = function (shooter, when) {
    var best = null;
    (this.stops.get(shooter === undefined ? null : shooter) || []).forEach(function (s) {
      if (Math.abs(s[0] - when) < STOP_WINDOW && (best === null || Math.abs(s[0] - when) < best[0])) best = [Math.abs(s[0] - when), s[1]];
    });
    return best === null ? null : best[1];
  };
  // ---- the comparison with the snapshot ---------------------------------------------------------------------------
  function need(o, k) { if (!has(o, k) && !(o instanceof Map && o.has(k))) throw new Error('KeyError: ' + k); return o instanceof Map ? o.get(k) : o[k]; }
  Scenes.prototype.compare = function (hit, scene) {
    var target = hit.target;
    if (!isDict(target) || !truthy(target.parts)) return null;
    var snap = new Map();
    target.parts.forEach(function (p) { if (isDict(p)) snap.set(p.id === undefined ? null : p.id, p); });
    var statics = this.static(scene.target.compactDescriptor)[0] || {}, out = {};
    var sceneParts = new Map();
    scene.target.parts.forEach(function (p) { sceneParts.set(p.id, p); });
    try {
      var hull = need(need(snap, 1), 'transform'), turret = need(need(snap, 2), 'transform'), gun = need(need(snap, 3), 'transform');
      var rel = mm(RX(-(truthy(statics.turretPitch) ? float(statics.turretPitch) : 0.0)), mm(rigidInverse(hull), turret));
      var yaw = Math.atan2(rel[8], rel[10]), relg = mm(rigidInverse(turret), gun), pitch = Math.atan2(relg[6], relg[5]);
      out.turretYawDiff = round(degrees(wrap(scene.target.turretYaw - yaw)), 4);
      out.gunPitchDiff = round(degrees(scene.target.gunPitch - pitch), 4);
      var restHull = need(need(sceneParts, 1), 'transform');
      out.hullFromRest = { rotation: round(rotationAngle(restHull, hull), 4), shift: round(length(sub(hull.slice(12, 15), restHull.slice(12, 15))), 4) };
    } catch (e) { /* as the Python: a snapshot without the three parts compares the rest */ }
    var worldS = target.worldTransform, worldR = scene.target.worldTransform;
    if (truthy(worldS) && truthy(worldR)) {
      out.worldShift = round(length(sub(worldS.slice(12, 15), worldR.slice(12, 15))), 4);
      out.worldRotation = round(rotationAngle(worldS, worldR), 4);
      // the hull in the world (12.11): the fair measure of the two scenes' hulls
      try {
        var hs = mm(worldS, need(need(snap, 1), 'transform')), hr = mm(worldR, need(need(sceneParts, 1), 'transform'));
        out.hullWorld = { rotation: round(rotationAngle(hs, hr), 4), shift: round(length(sub(hs.slice(12, 15), hr.slice(12, 15))), 4) };
      } catch (e) { /* as the Python */ }
    }
    if (!none(hit.rangeAtImpact) && !none(scene.rangeAtImpact)) out.rangeDiff = round(scene.rangeAtImpact - float(hit.rangeAtImpact), 4);
    var rows = [], livePoints = hit.points || [], self = this;
    scene.points.forEach(function (rp, k) {
      // the game's re-collision against the snapshot's (the same decode); a point moved to the server's contact keeps it under 'client'
      if (isDict(rp.client)) rp = Object.assign({}, rp, rp.client);
      var lp = k < livePoints.length ? livePoints[k] : null, row = {};
      if (!isDict(lp) || !same(lp.part === undefined ? null : lp.part, rp.part === undefined ? null : rp.part)) { rows.push({ why: 'no snapshot point' }); return; }
      if (none(lp.position) || none(rp.position)) { row.why = 'unresolved in the ' + (none(lp.position) ? 'snapshot' : 'replay scene'); rows.push(row); return; }
      row.distance = round(length(sub(lp.position, rp.position)), 6);
      if (truthy(lp.start) && truthy(rp.start)) row.segmentDistance = round(Math.max(length(sub(lp.start, rp.start)), length(sub(lp.end, rp.end))), 6);
      var sp = sceneParts.get(rp.part), cached = self.models.get(sp && sp.resource !== undefined ? sp.resource : null), m = cached ? cached[0] : null;
      var tri = m !== null ? materialAt(m, lp.position) : null;
      if (tri !== null) {
        var incidence = degrees(Math.acos(Math.max(-1.0, Math.min(1.0, Math.abs(dot(unit(lp.direction), [tri[9], tri[10], tri[11]]))))));
        row.snapshotIncidence = round(incidence, 4);
        row.incidenceDiff = round(rp.incidence - incidence, 4);
        var snapMm = nominal(get(snap.get(rp.part), 'armor'), material(tri));
        if (snapMm !== null) {
          row.snapshotNominal = snapMm;
          if (!none(rp.nominal)) row.nominalDiff = round(rp.nominal - snapMm, 3);
        }
      }
      rows.push(row);
    });
    out.points = rows;
    var stop = this.stopOf(hit.attackerId, float(hit.gameTime));
    if (stop !== null && truthy(worldS)) {
      var gaps = livePoints.filter(function (p) { return isDict(p) && truthy(p.position) && snap.has(p.part) && truthy(snap.get(p.part).transform); })
        .map(function (p) { return length(sub(apply(mm(worldS, snap.get(p.part).transform), p.position), stop)); });
      if (gaps.length) out.stopDistance = { snapshot: round(Math.min.apply(null, gaps), 4), replay: scene.stopDistance === undefined ? null : scene.stopDistance };
    }
    return out;
  };

  // ---- a battle: every hit that can be rebuilt gets its scene ---------------------------------------------------------
  function* attaching(battle, poses, live, source, key, report) {
    key = key || 'replayScene';
    var scenes = new Scenes(poses, live, source, battle.shotEvents || []);
    var made = 0, compared = 0, without = {}, approximate = 0, unresolved = 0, hits = battle.hits || [];
    for (var i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (!isDict(hit)) continue;
      var got;
      try { got = scenes.scene(hit); } catch (e) { got = [null, 'failed: ' + errorText(e)]; }
      var scene = got[0], why = got[1];
      if (scene === null) { without[pyText(why)] = (without[pyText(why)] || 0) + 1; yield; continue; }
      if (isDict(hit.target)) {
        var comparison;
        try { comparison = scenes.compare(hit, scene); } catch (e) { comparison = { why: 'failed: ' + errorText(e) }; }
        if (comparison !== null) { scene.comparison = comparison; compared += 1; }
      }
      hit[key] = scene;
      made += 1;
      approximate += scene.points.filter(function (p) { return truthy(p.approximate); }).length;
      unresolved += scene.points.filter(function (p) { return p.status !== 'resolved'; }).length;
      yield;
    }
    Object.assign(report, { format: FORMAT, made: made, compared: compared, pointsApproximate: approximate, pointsUnresolved: unresolved });
    if (Object.keys(without).length) report.without = without;
    var sources = {};
    hits.forEach(function (hit) {
      var target = isDict(hit) && isDict(hit[key]) ? hit[key].target : null;
      ((isDict(target) && target.parts) || []).forEach(function (part) {
        if (truthy(part.boundsFrom)) sources[part.boundsFrom] = (sources[part.boundsFrom] || 0) + 1;
      });
    });
    if (Object.keys(sources).length) report.partBoxes = sources;
  }
  function attach(battle, poses, live, source, key) {
    var report = {}, steps = attaching(battle, poses, live, source, key || 'replayScene', report);
    while (!steps.next().done) { /* a hit a step */ }
    return report;
  }

  // ---- the vehicles near the own crosshair at a shot (21.12.2026, BACKLOG 165): replay_scene.py aiming, the same rule -------
  // each own main-gun tracer gets, under AIM_KEY, the block of every vehicle whose place at the press is within AIM_NEAR of
  // its cursor point (replayAim.desiredPoint) - a hit's scene with no contact point; never the own vehicle or one this
  // tracer hit (by its candidates, else the player's hits while its shell flew). The page decides whether the point
  // lies ON one (local-data.js aimedOn).
  var AIM_KEY = 'aimedScenes', AIM_ARMOR = 'aimedArmor', AIM_NEAR = 8.0;
  function aimedCandidates(scenes, tracer, hitTargets) {
    var aim = isDict(tracer.replayAim) ? tracer.replayAim : {}, point = aim.desiredPoint, press = isDict(aim.press) ? aim.press.gameTime : null;
    if (none(scenes.start) || none(press) || !Array.isArray(point) || point.length !== 3) return [];
    var tPose = float(press) - float(scenes.start) - SERVER_POSE_DELAY, out = [];
    Array.from(scenes.poses.positions.keys()).sort(function (a, b) { return a - b; }).forEach(function (vid) {
      if (vid === scenes.player || hitTargets.has(vid)) return;
      var pose = poseAt(scenes.poses.positions.get(vid), tPose), row = pose[0];
      if (row === null || pose[1] > PACKET_GAP || length(sub(row.slice(0, 3), point)) > AIM_NEAR) return;
      var got = scenes.scene({ gameTime: press, targetId: vid, attackerId: scenes.player }), scene = got[0];
      if (scene === null) return;
      scene.aimedId = vid;
      scene.aimPoint = rounded(point);
      out.push(scene);
    });
    return out;
  }
  function* aiming(battle, poses, source, report) {
    var scenes = new Scenes(poses, null, source, battle.shotEvents || []), targets = new Map(), ownHits = [], tracers = 0, made = 0;
    (battle.hits || []).forEach(function (hit) {
      if (!isDict(hit)) return;
      (hit.traceCandidates || []).forEach(function (tid) { if (!targets.has(tid)) targets.set(tid, new Set()); targets.get(tid).add(hit.targetId); });
      if (hit.attackerId === scenes.player && !none(hit.gameTime)) ownHits.push([float(hit.gameTime), hit.targetId]);
    });
    var shots = battle.shotEvents || [];
    for (var i = 0; i < shots.length; i++) {
      var s = shots[i];
      if (!(isDict(s) && s.event === 'tracer' && truthy(s.own) && !truthy(s.isRicochet) && !truthy(s.gunInstallationIndex))) continue;
      tracers += 1;
      var hitTargets = new Set(targets.get(s.id) || []), stop = scenes.stopsOf.get(s.id);
      // a replay hit has no tracer candidates: the vehicles the player hit while this shell flew (tracer to its stop)
      if (!none(s.gameTime) && stop) {
        var t0 = float(s.gameTime), t1 = float(stop.gameTime);
        ownHits.forEach(function (h) { if (t0 - STOP_WINDOW <= h[0] && h[0] <= t1 + STOP_WINDOW) hitTargets.add(h[1]); });
      }
      var blocks;
      try { blocks = aimedCandidates(scenes, s, hitTargets); } catch (e) { blocks = []; }
      if (blocks.length) { s[AIM_KEY] = blocks; made += blocks.length; }
      yield;
    }
    // one copy of each armour table of the battle's blocks: battle[AIM_ARMOR], a part's 'armorAt' (replay_scene.py)
    var tables = [], index = new Map();
    shots.forEach(function (s) {
      ((isDict(s) && s[AIM_KEY]) || []).forEach(function (block) {
        block.target.parts.forEach(function (part) {
          if (!has(part, 'armor')) return;
          var key = JSON.stringify(part.armor);
          if (!index.has(key)) { index.set(key, tables.length); tables.push(part.armor); }
          part.armorAt = index.get(key);
          delete part.armor;
        });
      });
    });
    if (tables.length) battle[AIM_ARMOR] = tables; else delete battle[AIM_ARMOR];
    Object.assign(report, { tracers: tracers, blocks: made, armorTables: tables.length });
  }
  function attachAimed(battle, poses, source) {
    var report = {}, steps = aiming(battle, poses, source, report);
    while (!steps.next().done) { /* a tracer a step */ }
    return report;
  }

  var api = { FORMAT: FORMAT, SERVER_POSE_DELAY: SERVER_POSE_DELAY, SERVER_ANGLES_DELAY: SERVER_ANGLES_DELAY, LIMIT_TRACER: LIMIT_TRACER,
    AIM_KEY: AIM_KEY, AIM_ARMOR: AIM_ARMOR, AIM_NEAR: AIM_NEAR, aiming: aiming, attachAimed: attachAimed,
    Scenes: Scenes, attach: attach, attaching: attaching, posesOf: posesOf, livesOf: livesOf, compactAt: compactAt, compactText: compactText,
    snapshotCompact: snapshotCompact, motionOf: motionOf, flightTime: flightTime, poseAt: poseAt, lastAt: lastAt, sampleAt: sampleAt,
    packedAngles: packedAngles, worldOf: worldOf, model: model, materialAt: materialAt, wheelDocument: wheelDocument, wheelModel: wheelModel,
    recoverBoxes: recoverBoxes, partBox: partBox, nominal: nominal, round: round, fixed: fixed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else self.BattleScene = api;
})();
