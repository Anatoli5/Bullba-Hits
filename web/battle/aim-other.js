/* Another vehicle's aim circle at its shot, estimated from the replay (BACKLOG 82; JavaScript port 17.12.2026, BACKLOG 131).

   A PORT of mod/local_armor_inspector/replay_aim_other.py: the same rules, constants, field names and block shapes; the
   method and its measurement are described there (outputs/aim-circles-other-vehicles-2026-11-12.md 4.5, round 4c). Every
   other vehicle's main-gun tracer gets KEY ('replayAimEstimate'): a circle in the shape of the own shot's replayAim, or a
   block with the reason it has none.

   The dispersion formula is web/ballistics.js's own (aimFactor / aimStep / aimShot: the Python's aim_ideal / aim_step /
   aim_shot are its copy); the base64 floats of the stored poses go through PlaybackBattle.unb64. The size model here is
   the one web/playback/shot-view.js sizeSeries re-derives for the shot view on PlaybackBattle's tracks (a duplicate of
   size_steps there, with t - 0.4 for t - 0.3 - 0.1 and Math.hypot for the sqrt: not bit-equal to this one).

   The gun of a vehicle is an ARGUMENT: inputs(compact descriptor) -> exporter.aim_estimate_inputs' dict (may throw):
     {dispersion, aimingTime, movementFactor, rotationFactor, turretRotationFactor, afterShotFactor (aim_block),
      turretRotationSpeed, gunPitchSpeed (rad/s), gunTags [tag], burst [n, s, sync] (count > 1 only),
      autoShoot {..}, dualAccuracy {..} (only when gunTags names them), pitchLimits [lo, hi] (gun.pitchLimits.absolute),
      hasSiegeMode bool}
   gunInputs() builds it from the files the mod already writes (data/playback/aim-<battle>.js has it as is; a vehicle file
   and the type's ttx file carry the same fields of one configuration).

   Classic script, no DOM: the page, a Web Worker (after ballistics.js and playback/battle.js) and node. */
(function (root) {
  'use strict';
  var KEY = 'replayAimEstimate', FORMAT = 1, SOURCE = 'replay';
  function lib(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') { var m = require(file); return root[name] || m; }
    throw new Error(name + ' is not loaded');
  }
  function B() { return lib('ArmorBallistics', '../ballistics.js'); }
  function PB() { return lib('PlaybackBattle', '../playback/battle.js'); }

  // ---- the dispersion formula: ballistics.js, with another vehicle's typical crew and equipment ----------------------
  var STEP_CLAMP = 0.25;    // ballistics.js aimStep's own clamp (named for the record; it applies there)
  var TYPICAL = { mult: 0.92, aimingTime: 0.92 * 0.95, additive: 0.9, turret: 0.925 };
  function aimIdeal(aim, speed, hull, turret, shot) {   // replay_aim_other.aim_ideal -> [ideal, aimingTime]
    var f = B().aimFactor(aim, { speed: speed, hullTurn: hull, turretTurn: turret, afterShot: !!shot }, TYPICAL);
    return [f.ideal, f.aimingTime];
  }

  // ---- the measured constants (replay_aim_other.py) -------------------------------------------------------------------
  var GRID = 0.1, SIZE_WINDOW = 0.2, SIZE_LAG = 0.3, HOLD_GAP = 0.45, BLOOM_EPS = 1e-4, SETTLE = 6.0, SETTLE_MIN = 5.0;
  var POSE_LAG = 0.1, ANGLE_LAG = 0.1, POSE_AGE = 1.0, RATE_SPAN = 0.5, STILL_GUN = 0.02, STOP_SPEED = 0.3, STOP_PATH = 0.3;
  var STOP_YAW = 0.01, TELEPORT = 30.0, YAW_STEP = 2.0 * Math.PI / 1024.0, STAIR_TICKS = 2, STAIR_RATE = 1.3;
  var STAIR_LINES = 121, STAIR_KINK_RATES = 25, DEFAULT_SPEEDS = [1.0, 0.6], DEVIATION_SD = 0.32675, SIZE_RATIO2 = 1.31815;
  var HORIZONTAL = { still: [0.95543, 0.00211, 0.0087], turning: [0.93443, 0.00228, 0.01309] };
  var VERTICAL_MEAN = -0.00064, VERTICAL_TILT = -0.03011, VEHICLE_SD = 0.00214, STOP_SD = 0.01023, MOVING_SD = 0.01443;
  var CODE_SD = 0.00296, BURST_SLACK = 0.3, SAME_SHOT = 1e-3, INSIDE = 1.0;
  var SIZE_BAND = [0.77, 1.30], CENTRE_ERROR = [0.31, 0.65], INFORMATION = { horizontal: 0.69, vertical: 0.26, verticalStop2: 0.39 };
  var CASES = { still: 'still', steady: 'steady turn', kink: 'start-stop', complex: 'complex', none: 'still' };
  var LIMITS = [
    'an estimate: the replay holds this vehicle\'s track, gun angles and shells, not its aim; centre about a third of the ' +
    'circle off the server\'s axis (median 0.31 R, p90 0.65 R, measured on 201 own shots treated as another vehicle\'s)',
    'size: the client\'s formula on the vehicle\'s track with a typical crew and equipment (crew 120 %, half with a laying ' +
    'drive and a stabiliser, Snap Shot); the true circle was 0.77-1.30 of it (p10-p90)',
    'left / right of the centre is meaningful (correlation 0.69 with the truth); up / down is not (0.26; 0.39 with several ' +
    'shots from one stop): the height of the aim comes from the shells themselves',
    'turret yaw and gun pitch from the packed angles (steps of 0.35 degrees and 1/63 of the pitch range), 0.1 s back'];
  var ABSENT = ['crew', 'equipment', 'consumables', 'field modification (vehPostProgression not decoded)', 'gun damage',
    'the press and the reticles (packets 0x1a / 0x39 are the own vehicle\'s only)', 'the server\'s own axis'];
  var WHY = {
    auto: 'automatic gun: its circle grows with every round of a stream (not modelled)',
    dual: 'dual-accuracy gun: the circle switches between two sizes (not modelled)',
    burst: 'a later round of a burst: the rounds after the first bloom with their own term (not modelled)',
    mode: 'the vehicle was in its second mode: that mode\'s gun is not modelled',
    secondary: 'the secondary gun: not modelled',
    gun: 'the vehicle\'s gun could not be read from the client: %s',
    track: 'the replay holds no track of this vehicle',
    view: 'the shooter was not in view at the shot (its last position over 1 s before it)' };

  // ---- small helpers (Python semantics where they differ from JavaScript's) --------------------------------------------
  function truthy(v) {   // Python's bool(): an empty list or dict is false
    if (!v) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object' && !ArrayBuffer.isView(v)) return Object.keys(v).length > 0;
    return true;
  }
  function round(v, n) { return Number(v.toFixed(n)); }   // Python round(): the exact value rounded (no ties occur)
  function bisectRight(a, x) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >>> 1; if (x < a[m]) hi = m; else lo = m + 1; } return lo; }
  function wrap(a) { return a - 2.0 * Math.PI * Math.floor((a + Math.PI) / (2.0 * Math.PI)); }
  function interp(xs, ys, x) {   // numpy.interp
    var n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    var i = bisectRight(xs, x), x0 = xs[i - 1], x1 = xs[i];
    if (x1 <= x0) return ys[i];
    return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - x0) / (x1 - x0);
  }
  function dedupe(times, rows) {   // samples of one clock (within 1e-6 s) merged: the last kept
    var ot = [], or = [];
    for (var i = 0; i < times.length; i++) {
      if (ot.length && times[i] <= ot[ot.length - 1] + 1e-6) { or[or.length - 1] = rows[i]; continue; }
      ot.push(times[i]); or.push(rows[i]);
    }
    return [ot, or];
  }
  function unwrap(values) {
    var out = [], last = null, shift = 0.0;
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      if (last !== null) {
        var d = v - last;
        if (d > Math.PI) shift -= 2.0 * Math.PI * Math.floor((d + Math.PI) / (2.0 * Math.PI));
        else if (d < -Math.PI) shift += 2.0 * Math.PI * Math.floor((-d + Math.PI) / (2.0 * Math.PI));
      }
      out.push(v + shift); last = v;
    }
    return out;
  }
  function withHolds(times, values) {   // a pair over HOLD_GAP apart holds the earlier value until 0.1 s before the later
    var tt = [], vv = [];
    for (var i = 0; i < times.length; i++) {
      if (i && times[i] - times[i - 1] > HOLD_GAP) { tt.push(times[i] - 0.1); vv.push(values[i - 1]); }
      tt.push(times[i]); vv.push(values[i]);
    }
    return [tt, vv];
  }
  function unit(v) { var n = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return [v[0] / n, v[1] / n, v[2] / n]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function frame(axis) {   // e0 the axis, e1 to the shooter's right (the game's world is left-handed), e2 up
    var e0 = unit(axis), e1 = unit([e0[2], 0.0, -e0[0]]);
    return [e0, e1, cross(e0, e1)];
  }
  function tangent(basis, v) { v = unit(v); var d = dot(v, basis[0]); return [dot(v, basis[1]) / d, dot(v, basis[2]) / d]; }
  function direction(basis, xy) {
    var e0 = basis[0], e1 = basis[1], e2 = basis[2], o = [];
    for (var k = 0; k < 3; k++) o.push(e0[k] + xy[0] * e1[k] + xy[1] * e2[k]);
    return unit(o);
  }
  // replay_scene's column-major matrices (mm, T, RX, RY, RZ, world_of): the same products, the same order
  function mm(a, b) {
    var out = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return out;
  }
  function T(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
  function RX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function RY(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
  function RZ(a) { var c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function worldOf(row) { return mm(mm(mm(T(row[0], row[1], row[2]), RY(row[3])), RX(row[4])), RZ(row[5])); }
  function maxOf(a) { var m = a[0]; for (var i = 1; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }
  function minOf(a) { var m = a[0]; for (var i = 1; i < a.length; i++) if (a[i] < m) m = a[i]; return m; }

  // ---- the staircase of the packed codes (round 4c) -------------------------------------------------------------------
  function stairWindow(ts, vs, tau) {
    var i = bisectRight(ts, tau);
    if (i === 0) return [[], []];
    var ref = ts[i - 1], g0 = ref + Math.floor((tau - ref) / GRID + 1e-6) * GRID, dts = [], codes = [];
    for (var k = -STAIR_TICKS + 1; k < STAIR_TICKS + 1; k++) {
      var g = g0 + k * GRID, j = bisectRight(ts, g + 1e-4);
      if (j === 0 || g > ts[ts.length - 1] + 5.0) continue;
      dts.push(g - tau); codes.push(vs[j - 1]);
    }
    return [dts, codes];
  }
  function linesCentre(dts, vs, h, vmax) {
    var num = 0.0, den = 0.0;
    for (var k = 0; k < STAIR_LINES; k++) {
      var b = -vmax + 2.0 * vmax * k / (STAIR_LINES - 1), r = [];
      for (var i = 0; i < vs.length; i++) r.push(vs[i] - b * dts[i]);
      var lo = maxOf(r) - h, hi = minOf(r) + h;
      if (hi >= lo) { var w = hi - lo + 1e-12; num += w * 0.5 * (lo + hi); den += w; }
    }
    return den > 0 ? num / den : null;
  }
  function kinkCentre(dts, vs, h, vmax) {
    var n = STAIR_KINK_RATES - 1, step = 2.0 * vmax / n, rates = [], i;
    for (i = 0; i < n; i++) rates.push(i * step - vmax);
    rates.push(vmax);
    if (rates.indexOf(0.0) < 0) { rates.push(0.0); rates.sort(function (a, b) { return a - b; }); }
    var kinks = dts.filter(function (d, k) { return dts.indexOf(d) === k; }).sort(function (a, b) { return a - b; });
    for (i = 0; i < dts.length - 1; i++) kinks.push((dts[i] + dts[i + 1]) / 2.0);
    var num = 0.0, den = 0.0, m = dts.length;
    for (var q = 0; q < kinks.length; q++) {
      var ts = kinks[q], a = [], b = [];
      for (i = 0; i < m; i++) { a.push(Math.min(dts[i], ts) - Math.min(0.0, ts)); b.push(Math.max(dts[i], ts) - Math.max(0.0, ts)); }
      for (var p = 0; p < rates.length; p++) {
        var s1 = rates[p], base = [];
        for (i = 0; i < m; i++) base.push(vs[i] - s1 * a[i]);
        for (var u = 0; u < rates.length; u++) {
          var s2 = rates[u], r = [];
          for (i = 0; i < m; i++) r.push(base[i] - s2 * b[i]);
          var lo = maxOf(r) - h, hi = minOf(r) + h;
          if (hi >= lo) { var w = hi - lo + 1e-12; num += w * 0.5 * (lo + hi); den += w; }
        }
      }
    }
    return den > 0 ? num / den : null;
  }
  function stair(ts, vs, tau, step, vmax, plain) {   // [value, case]
    var w = stairWindow(ts, vs, tau), dts = w[0], codes = w[1];
    if (dts.length < 2) return [plain, 'none'];
    var h = step / 2.0;
    if (maxOf(codes) - minOf(codes) < 1e-9) return [plain, 'still'];
    var value = linesCentre(dts, codes, h, vmax);
    if (value !== null) return [value, 'steady'];
    value = kinkCentre(dts, codes, h, vmax);
    if (value !== null) return [value, 'kink'];
    return [plain, 'complex'];
  }

  // ---- one shooter ----------------------------------------------------------------------------------------------------
  // positions [times, values (6 a sample: x y z yaw pitch roll)], guns [times, packed codes]: arrays or typed arrays
  function Shooter(positions, guns, inputs) {
    this.inputs = inputs;
    var times = positions[0], values = positions[1], rows = [], k, j;
    for (k = 0; k < times.length; k++) { var row = []; for (j = 0; j < 6; j++) row.push(+values[k * 6 + j]); rows.push(row); }
    var d = dedupe(Array.prototype.map.call(times, Number), rows);
    this.pt = d[0]; rows = d[1];
    this.px = rows.map(function (r) { return r[0]; }); this.py = rows.map(function (r) { return r[1]; });
    this.pz = rows.map(function (r) { return r[2]; }); this.pyaw = unwrap(rows.map(function (r) { return r[3]; }));
    this.ppitch = rows.map(function (r) { return r[4]; }); this.proll = rows.map(function (r) { return r[5]; });
    var path = [0.0], s = 0.0;
    for (k = 1; k < rows.length; k++) {
      var dx = this.px[k] - this.px[k - 1], dy = this.py[k] - this.py[k - 1], dz = this.pz[k] - this.pz[k - 1];
      var dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
      s += dd <= TELEPORT ? dd : 0.0;
      path.push(s);
    }
    this.ps = path;
    var lo = inputs.pitchLimits[0], hi = inputs.pitchLimits[1];
    var g = dedupe(Array.prototype.map.call(guns[0], Number), Array.prototype.map.call(guns[1], function (c) { return Math.trunc(c); }));
    this.at = g[0];
    this.ayaw = unwrap(g[1].map(function (c) { return 2.0 * Math.PI * ((c >> 6) & 1023) / 1024.0 - Math.PI; }));
    this.apitch = g[1].map(function (c) { return lo + (c & 63) / 63.0 * (hi - lo); });
    this.pitchStep = (hi - lo) / 63.0;
    this.hullHolds = withHolds(this.pt, this.pyaw);
    this.turretHolds = withHolds(this.at, this.ayaw);
    this.vmax = [STAIR_RATE * (inputs.turretRotationSpeed || DEFAULT_SPEEDS[0]), STAIR_RATE * (inputs.gunPitchSpeed || DEFAULT_SPEEDS[1])];
    var aim = {};
    ['dispersion', 'aimingTime', 'movementFactor', 'rotationFactor', 'turretRotationFactor', 'afterShotFactor'].forEach(function (key) {
      aim[key] = inputs[key] == null ? null : inputs[key];
    });
    this.aim = aim;
  }
  Shooter.prototype.ok = function () { return this.pt.length >= 10 && this.at.length >= 2; };
  Shooter.prototype.grid = function () {
    var n = Math.trunc(Math.ceil((this.pt[this.pt.length - 1] - this.pt[0]) / GRID - 1e-9));
    return [this.pt[0], Math.max(n, 1)];
  };
  Shooter.prototype.tickState = function (t) {   // [speed, hull turn, turret turn] of the size model at grid time t
    var a = t - SIZE_LAG - SIZE_WINDOW / 2.0, b = t - SIZE_LAG + SIZE_WINDOW / 2.0, pt = this.pt;
    var d = [this.px, this.py, this.pz].map(function (s) { return interp(pt, s, b) - interp(pt, s, a); });
    var speed = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) / SIZE_WINDOW;
    var ht = this.hullHolds, tt = this.turretHolds;
    var hull = Math.abs(interp(ht[0], ht[1], b) - interp(ht[0], ht[1], a)) / SIZE_WINDOW;
    var turret = Math.abs(interp(tt[0], tt[1], b) - interp(tt[0], tt[1], a)) / SIZE_WINDOW;
    return [speed, hull, turret];
  };
  // R_est (rad) at each clock of `wanted` into out (a Map clock -> R): the factor on the 0.1 s grid from SETTLE aiming
  // times before each, the shots (clocks) blooming the tick at or after their tracer. Yields after each clock.
  Shooter.prototype.sizeSteps = function* (shots, wanted, out) {
    var G = this.grid(), t0 = G[0], n = G[1], self = this, k, i;
    function ticks(q) { return t0 + q * GRID; }
    var bloom = new Set();
    for (i = 0; i < shots.length; i++) {
      var c = shots[i];
      k = Math.trunc(Math.ceil((c - BLOOM_EPS - t0) / GRID - 1e-9));
      k = Math.max(k, 0);
      while (k > 0 && ticks(k - 1) >= c - BLOOM_EPS) k -= 1;
      while (k < n && ticks(k) < c - BLOOM_EPS) k += 1;
      if (k < n) bloom.add(k);
    }
    var aimingTime = aimIdeal(this.aim, 0.0, 0.0, 0.0, false)[1];
    var back = Math.trunc(Math.ceil(Math.max(SETTLE * aimingTime, SETTLE_MIN) / GRID)), need = [];
    for (i = 0; i < wanted.length; i++) {
      var cw = wanted[i];
      // the last tick before the tick the shot blooms (D-119, 13.11): strictly before clock - BLOOM_EPS
      k = Math.trunc(Math.floor((cw - BLOOM_EPS - t0) / GRID));
      while (k + 1 < n && ticks(k + 1) < cw - BLOOM_EPS) k += 1;
      while (k >= 0 && !(ticks(k) < cw - BLOOM_EPS)) k -= 1;
      need.push([Math.max(0, Math.min(k, n - 1)), cw]);
    }
    need.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var state = null, at = -1, base = this.aim.dispersion, Ball = B();
    for (i = 0; i < need.length; i++) {
      k = need[i][0];
      if (state === null || k - back > at) { state = null; at = Math.max(0, k - back) - 1; }
      while (at < k) {
        at += 1;
        var st = self.tickState(ticks(at)), s = { speed: st[0], hullTurn: st[1], turretTurn: st[2] };
        state = Ball.aimStep(state, s, this.aim, TYPICAL, GRID);   // the first tick: the ideal (no start to decay)
        if (bloom.has(at)) state = Ball.aimShot(state, s, this.aim, TYPICAL);
      }
      out.set(need[i][1], base * state.factor);
      yield;
    }
  };
  Shooter.prototype.pose = function (t) {
    var pt = this.pt;
    return [this.px, this.py, this.pz, this.pyaw, this.ppitch, this.proll].map(function (s) { return interp(pt, s, t); });
  };
  Shooter.prototype.angles = function (t) {   // turret yaw, gun pitch; a pair over HOLD_GAP apart holds the earlier
    var i = bisectRight(this.at, t);
    if (i === 0) return [this.ayaw[0], this.apitch[0]];
    if (i === this.at.length || this.at[i] - this.at[i - 1] > HOLD_GAP) return [this.ayaw[i - 1], this.apitch[i - 1]];
    var f = (t - this.at[i - 1]) / (this.at[i] - this.at[i - 1]);
    return [this.ayaw[i - 1] + f * (this.ayaw[i] - this.ayaw[i - 1]), this.apitch[i - 1] + f * (this.apitch[i] - this.apitch[i - 1])];
  };
  Shooter.prototype.age = function (t) { var i = bisectRight(this.pt, t); return i ? t - this.pt[i - 1] : 99.0; };
  Shooter.prototype.shot = function (t) {   // the track axis at a tracer clock and the features of the vehicle
    var row = this.pose(t - POSE_LAG), tau = t - ANGLE_LAG, a0 = this.angles(tau), y0 = a0[0], p0 = a0[1];
    var ys = stair(this.at, this.ayaw, tau, YAW_STEP, this.vmax[0], y0), ps = stair(this.at, this.apitch, tau, this.pitchStep, this.vmax[1], p0);
    var m = mm(mm(worldOf(row), RY(ys[0])), RX(ps[0])), axis = [m[8], m[9], m[10]];
    var back = this.pose(t - POSE_LAG - RATE_SPAN), sum = 0;
    for (var k = 0; k < 3; k++) sum += (row[k] - back[k]) * (row[k] - back[k]);
    var speed = Math.sqrt(sum) / RATE_SPAN;
    var yb = this.angles(tau - RATE_SPAN)[0] + interp(this.pt, this.pyaw, tau - RATE_SPAN - POSE_LAG);
    var gunRate = Math.abs((y0 + row[3]) - yb) / RATE_SPAN, w = worldOf(row), sy = Math.sin(y0), cy = Math.cos(y0);
    var along = [w[0] * sy + w[8] * cy, w[1] * sy + w[9] * cy, w[2] * sy + w[10] * cy];
    var tilt = Math.asin(Math.max(-1.0, Math.min(1.0, along[1])));
    return { t: t, axis: axis, case: ys[1], speed: speed, gunRate: gunRate, path: interp(this.pt, this.ps, t - POSE_LAG),
      hullYaw: row[3], tilt: tilt, turretYaw: y0 };
  };

  function stopKeys(rows) {   // [moving, number] per row (rows sorted by time)
    var keys = [], first = null, n = 0;
    rows.forEach(function (r) {
      if (r.speed >= STOP_SPEED) { n += 1; keys.push([true, n]); first = null; return; }
      if (first === null || Math.abs(r.path - first.path) > STOP_PATH || Math.abs(wrap(r.hullYaw - first.hullYaw)) > STOP_YAW) { n += 1; first = r; }
      keys.push([false, n]);
    });
    return keys;
  }
  function solve(a, rhs) {   // Gauss-Jordan with partial pivots: [x, the inverse's diagonal]
    var n = a.length, m = [], i, c, r;
    for (i = 0; i < n; i++) { var line = a[i].slice(); line.push(rhs[i]); for (var j = 0; j < n; j++) line.push(j === i ? 1.0 : 0.0); m.push(line); }
    for (c = 0; c < n; c++) {
      var p = c;
      for (r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      var tmp = m[c]; m[c] = m[p]; m[p] = tmp;
      var d = m[c][c];
      m[c] = m[c].map(function (x) { return x / d; });
      for (r = 0; r < n; r++) {
        if (r !== c && m[r][c]) {
          var f = m[r][c], rc = m[c];
          m[r] = m[r].map(function (x, q) { return x - f * rc[q]; });
        }
      }
    }
    var x = [], diag = [];
    for (i = 0; i < n; i++) { x.push(m[i][n]); diag.push(m[i][n + 1 + i]); }
    return [x, diag];
  }
  function vertical(rows, keys, dev) {   // the Gaussian process over one vehicle's shots: [posterior mean, variance]
    var n = rows.length, i;
    var mu = rows.map(function (r) { return VERTICAL_MEAN + VERTICAL_TILT * r.tilt; });
    var resid = rows.map(function (r, q) { return r.tracer[1] - mu[q]; });
    var groups = new Map();
    keys.forEach(function (k, q) { var s = k[0] + ':' + k[1]; if (!groups.has(s)) groups.set(s, { moving: k[0], idx: [] }); groups.get(s).idx.push(q); });
    var z = new Array(n).fill(0.0), ones = new Array(n).fill(0.0), diag = new Array(n).fill(0.0);
    groups.forEach(function (g) {
      var sd = g.moving ? MOVING_SD : STOP_SD, s2 = sd * sd, idx = g.idx;
      var block = idx.map(function (a) { return idx.map(function (b) {
        return s2 * Math.cos(rows[a].turretYaw - rows[b].turretYaw) + (a === b ? CODE_SD * CODE_SD + dev[a] : 0.0); }); });
      var X = solve(block, idx.map(function (q) { return resid[q]; })), X1 = solve(block, idx.map(function () { return 1.0; }));
      idx.forEach(function (q, k) { z[q] = X[0][k]; ones[q] = X1[0][k]; diag[q] = X[1][k]; });
    });
    var v2 = VEHICLE_SD * VEHICLE_SD, sumR = 0, sum1 = 0;
    for (i = 0; i < n; i++) sumR += z[i];
    for (i = 0; i < n; i++) sum1 += ones[i];
    var scale = v2 / (1.0 + v2 * sum1), mean = [], vars = [];
    for (i = 0; i < n; i++) {
      var solved = z[i] - ones[i] * scale * sumR, inverse = diag[i] - scale * ones[i] * ones[i];
      mean.push(rows[i].tracer[1] - dev[i] * solved);
      vars.push(Math.max(dev[i] - dev[i] * dev[i] * inverse, 1e-14));
    }
    return [mean, vars];
  }
  function horizontal(x, dev, mixture) {   // posterior mean and variance of the track's horizontal error
    var p = mixture[0], comps = [[p, mixture[1]], [1.0 - p, mixture[2]]].map(function (c) {
      var pk = c[0], sk = c[1], v = sk * sk + dev, g = sk * sk / v;
      return [pk * Math.exp(-x * x / (2.0 * v)) / Math.sqrt(v), g * x, g * dev];
    });
    var total = 0 + comps[0][0] + comps[1][0] + 1e-300;
    var mean = (0 + comps[0][0] * comps[0][1] + comps[1][0] * comps[1][1]) / total;
    var vr = (0 + comps[0][0] * (comps[0][2] + comps[0][1] * comps[0][1]) + comps[1][0] * (comps[1][2] + comps[1][1] * comps[1][1])) / total - mean * mean;
    return [mean, Math.max(vr, 1e-14)];
  }
  function constrain(tracer, mean, vr, radius) {   // the point nearest `mean` in the posterior's metric within radius of the tracer
    if (Math.hypot(mean[0] - tracer[0], mean[1] - tracer[1]) <= radius) return mean;
    var w = [1.0 / vr[0], 1.0 / vr[1]];
    function at(lam) { return [0, 1].map(function (k) { return (w[k] * mean[k] + lam * tracer[k]) / (w[k] + lam); }); }
    function far(lam) { var q = at(lam); return Math.hypot(q[0] - tracer[0], q[1] - tracer[1]) > radius; }
    var lo = 0.0, hi = Math.max(w[0], w[1]);
    while (far(hi)) { lo = hi; hi = hi * 4.0; }
    for (var i = 0; i < 100; i++) { var mid = 0.5 * (lo + hi); if (far(mid)) lo = mid; else hi = mid; }
    return at(hi);
  }
  function estimate(rows) {   // the circles of one vehicle's estimated shots, in place
    rows.sort(function (a, b) { return a.t - b.t; });
    var keys = stopKeys(rows), dev = rows.map(function (r) { var s = DEVIATION_SD * r.R; return s * s * SIZE_RATIO2; });
    var V = vertical(rows, keys, dev), count = new Map();
    keys.forEach(function (k) { var s = k[0] + ':' + k[1]; count.set(s, (count.get(s) || 0) + 1); });
    rows.forEach(function (r, i) {
      var mixture = HORIZONTAL[r.gunRate < STILL_GUN ? 'still' : 'turning'], h = horizontal(r.tracer[0], dev[i], mixture);
      r.centre = constrain(r.tracer, [h[0], V[0][i]], [h[1], V[1][i]], INSIDE * r.R);
      r.vr = [h[1], V[1][i]];
      r.stop = keys[i];
      r.inStop = keys[i][0] ? 0 : count.get(keys[i][0] + ':' + keys[i][1]);
    });
    return rows;
  }
  function blockOf(row) {
    var basis = frame(row.axis), centre = direction(basis, row.centre), R = row.R;
    var shell = [(row.tracer[0] - row.centre[0]) / R, (row.tracer[1] - row.centre[1]) / R];
    function r9(v) { return round(v, 9); }
    return { format: FORMAT, source: SOURCE, estimate: true,
      circle: { origin: row.origin.slice(), vector: centre.map(r9), dispersionAngle: r9(R) },
      track: { vector: unit(row.axis).map(r9) },
      shell: { right: round(shell[0], 4), up: round(shell[1], 4) },
      uncertainty: { centreRight: round(Math.sqrt(row.vr[0]) / R, 3), centreUp: round(Math.sqrt(row.vr[1]) / R, 3),
        sizeBand: SIZE_BAND.slice(), centreMeasured: CENTRE_ERROR.slice(), information: Object.assign({}, INFORMATION) },
      basis: { case: CASES[row.case], gun: row.gunRate < STILL_GUN ? 'still' : 'turning', moving: row.stop[0],
        shotsInStop: row.inStop, shotsOfVehicle: row.shots, crewAndEquipment: 'typical' },
      limits: LIMITS.slice(), absent: ABSENT.slice() };
  }
  function absentBlock(why, detail) {
    var text = WHY[why].indexOf('%s') >= 0 ? WHY[why].replace('%s', String(detail)) : WHY[why];
    return { format: FORMAT, source: SOURCE, estimate: true, reason: text, reasonKey: why, absent: ABSENT.slice() };
  }
  function notModelled(inputs) {
    var tags = (inputs.gunTags || []).map(String);
    if (tags.indexOf('autoShoot') >= 0 || truthy(inputs.autoShoot)) return 'auto';
    if (tags.indexOf('dualAccuracy') >= 0 || truthy(inputs.dualAccuracy)) return 'dual';
    return null;
  }
  function burstRounds(inputs, tracers) {   // the records that are a later round of a burst
    var burst = inputs.burst, out = new Set();
    if (!(Array.isArray(burst) && burst.length > 1 && (burst[0] || 0) > 1)) return out;
    var span = (burst[0] - 1) * Number(burst[1] || 0.0) + BURST_SLACK;
    var clocks = tracers.map(function (x) { return x[0]; }).sort(function (a, b) { return a - b; });
    tracers.forEach(function (x) {
      var i = bisectRight(clocks, x[0] - SAME_SHOT);
      if (i && x[0] - clocks[i - 1] <= span) out.add(x[1]);
    });
    return out;
  }
  function failure(e) { return String(e && e.message || e && e.name || e); }

  // ---- one vehicle's tracers, and a battle ----------------------------------------------------------------------------
  // tracers: [clock, record] pairs (main gun, no ricochet); blocks into out (a Map record -> block). Yields between units.
  function* vehicleSteps(positions, guns, inputs, tracers, out) {
    var why = notModelled(inputs);
    if (why !== null) { tracers.forEach(function (x) { out.set(x[1], absentBlock(why)); }); return; }
    if (!positions || !guns) { tracers.forEach(function (x) { out.set(x[1], absentBlock('track')); }); return; }
    if (!truthy(inputs.pitchLimits) || !((inputs.dispersion || 0) > 0)) {
      tracers.forEach(function (x) { out.set(x[1], absentBlock('gun', 'no dispersion or pitch limits')); }); return;
    }
    var shooter = new Shooter(positions, guns, inputs);
    if (!shooter.ok()) { tracers.forEach(function (x) { out.set(x[1], absentBlock('track')); }); return; }
    yield;
    var wanted = [], rows = [], later = burstRounds(inputs, tracers);
    tracers.forEach(function (x) {
      var clock = x[0], r = x[1];
      if (later.has(r)) out.set(r, absentBlock('burst'));
      else if (truthy(r.siegeState) && truthy(inputs.hasSiegeMode)) out.set(r, absentBlock('mode'));
      else if (shooter.age(clock) > POSE_AGE) out.set(r, absentBlock('view'));
      else wanted.push(x);
    });
    if (!wanted.length) return;
    var sizes = new Map();
    yield* shooter.sizeSteps(tracers.map(function (x) { return x[0]; }), wanted.map(function (x) { return x[0]; }), sizes);
    for (var i = 0; i < wanted.length; i++) {
      var row = shooter.shot(wanted[i][0]), r = wanted[i][1];
      row.R = sizes.get(wanted[i][0]);
      row.tracer = tangent(frame(row.axis), r.velocity);
      row.origin = r.origin;
      row.record = r;
      rows.push(row);
      yield;
    }
    estimate(rows);
    rows.forEach(function (row) { row.shots = rows.length; out.set(row.record, blockOf(row)); });
    yield;
  }

  // The stored poses (replay_run.poses_json: pairs, float32 arrays as base64) or the in-memory record (dicts of arrays).
  function floats(v) { return typeof v === 'string' ? new Float32Array(PB().unb64(v).slice().buffer) : v; }
  function tracks(poses) {
    function table(v, read) {
      var out = new Map();
      if (Array.isArray(v)) v.forEach(function (e) { out.set(e[0], read(e.slice(1))); });
      else if (v) Object.keys(v).forEach(function (k) { out.set(Number(k), read(v[k])); });
      return out;
    }
    return {
      positions: table(poses.positions, function (e) { return [floats(e[0]), floats(e[1])]; }),
      guns: table(poses.guns, function (e) { return [floats(e[0]), e[1]]; }),
      compact: table(poses.compact, function (e) { return Array.isArray(e) ? e[0] : e; }),
      lives: table(poses.lives, function (e) { return Array.isArray(e) && Array.isArray(e[0]) && Array.isArray(e[0][0]) ? e[0] : e; })
    };
  }
  function livesOf(tr, vid) {   // replay_scene.lives_of
    var lives = tr.lives.get(vid);
    if (lives && lives.length) return lives;
    var compact = tr.compact.get(vid);
    return compact ? [[0.0, compact]] : [];
  }
  function lifeTracks(positions, guns, start, end) {   // the samples of one life: start <= time < end (null: open)
    function cut(track, width) {
      if (!track) return track;
      var times = track[0], values = track[1];
      var lo = start === null ? 0 : bisectRight(times, start - 1e-6), hi = end === null ? times.length : bisectRight(times, end - 1e-6);
      return [times.slice(lo, hi), values.slice(lo * width, hi * width)];
    }
    return [cut(positions, 6), cut(guns, 1)];
  }

  // Every other vehicle's tracer of a replay's records gets KEY, in steps. `inputs(compact)`: the vehicle's gun (may
  // throw); `poses`: the poses record when `records` holds none (type 'poses'); `report` gets the counts.
  function* attaching(records, inputs, report, poses) {
    poses = records.filter(function (r) { return r && r.type === 'poses'; })[0] || poses || null;
    report.tracers = 0; report.circles = 0; report.absent = {};
    if (!poses) return;
    var player = poses.playerVehicleId, start = poses.serverTimeAtStart;
    if (start == null) return;
    var tr = tracks(poses), by = new Map();
    records.forEach(function (r) {
      if (!r || r.type !== 'shot' || r.event !== 'tracer' || truthy(r.own) || truthy(r.isRicochet)) return;
      if (r.shooterId === player || typeof r.gameTime !== 'number') return;
      if (!Array.isArray(r.velocity) || !Array.isArray(r.origin)) return;
      var vid = r.shooterId === undefined ? null : r.shooterId;
      if (!by.has(vid)) by.set(vid, []);
      by.get(vid).push(r);
    });
    var known = new Map(), ids = Array.from(by.keys()).sort(function (a, b) { return (a === null) - (b === null) || (a < b ? -1 : a > b ? 1 : 0); });
    for (var q = 0; q < ids.length; q++) {
      var vid = ids[q], tracers = by.get(vid).map(function (r) { return [Number(r.gameTime) - Number(start), r]; });
      report.tracers += tracers.length;
      var out = new Map();
      tracers.forEach(function (x) { if (truthy(x[1].gunInstallationIndex)) out.set(x[1], absentBlock('secondary')); });
      // a respawn mode brings the id back in ANOTHER vehicle (BACKLOG 97): each life is a vehicle of its own
      var lives = livesOf(tr, vid);
      if (!lives.length) lives = [[0.0, null]];
      var whens = lives.map(function (l) { return Number(l[0]); });
      for (var k = 0; k < lives.length; k++) {
        var compact = lives[k][1], end = k + 1 < whens.length ? whens[k + 1] : null;
        var main = tracers.filter(function (x) {
          return !truthy(x[1].gunInstallationIndex) && (k === 0 || x[0] >= whens[k] - 1e-6) && (end === null || x[0] < end - 1e-6);
        });
        if (!main.length) continue;
        var positions = tr.positions.get(vid) || null, guns = tr.guns.get(vid) || null;
        if (lives.length > 1) { var lt = lifeTracks(positions, guns, k ? whens[k] : null, end); positions = lt[0]; guns = lt[1]; }
        var gun = null;
        if (compact != null && positions && guns) {
          if (!known.has(compact)) {
            try { known.set(compact, { value: inputs(compact) }); } catch (e) { known.set(compact, { error: e }); }
          }
          gun = known.get(compact);
        }
        if (!(positions && guns)) main.forEach(function (x) { out.set(x[1], absentBlock('track')); });
        else if (gun === null || gun.error !== undefined || gun.value == null) {
          var detail = gun === null ? 'no compact descriptor' : gun.error !== undefined ? failure(gun.error) : 'no inputs';
          main.forEach(function (x) { out.set(x[1], absentBlock('gun', detail)); });
        } else {
          try {
            yield* vehicleSteps(positions, guns, gun.value, main, out);
          } catch (e) {
            main.forEach(function (x) { out.set(x[1], absentBlock('gun', 'estimate failed: ' + failure(e))); });
          }
        }
      }
      tracers.forEach(function (x) {
        var block = out.get(x[1]);
        if (!block) return;
        x[1][KEY] = block;
        if ('circle' in block) report.circles += 1;
        else report.absent[block.reasonKey] = (report.absent[block.reasonKey] || 0) + 1;
      });
      yield;
    }
  }
  function attach(records, inputs, poses) {   // attaching() at once; returns its report
    var report = {}, it = attaching(records, inputs, report, poses);
    while (!it.next().done) { /* steps */ }
    return report;
  }

  // ---- the gun's inputs from the files the mod writes (no client code) --------------------------------------------------
  var AIM_ESTIMATE_KEYS = ['dispersion', 'aimingTime', 'movementFactor', 'rotationFactor', 'turretRotationFactor', 'afterShotFactor',
    'turretRotationSpeed', 'gunPitchSpeed', 'gunTags', 'burst', 'autoShoot', 'dualAccuracy'];
  // exporter.aim_estimate_inputs of one compact descriptor, from:
  //   files.aims     the 'inputs' of data/playback/aim-<battle>.js (compact -> the very dict, or {reason}): taken as is;
  //   files.vehicle  a vehicle file of THIS compact descriptor (data/playback/vehicles/<type>--<crc>.js, or
  //                  data/vehicles/<type>.js whose compactDescriptor it is): its 'aim' is aim_block of that descriptor;
  //   files.ttx      data/ttx/<type>.js: the absolute pitch limits of the configuration with the vehicle's turret and gun
  //                  (configs[].pitch.absolute) and the second mode (vehicle.modes.siege = descr.hasSiegeMode);
  //   files.client   optional: the client version text the files must have been written by (aims are never gated).
  // Throws, naming what is missing; the result's 'from' says which files gave it (attaching ignores it).
  function clientOf(text) { var m = /v\.([0-9.]+ #\d+)/.exec(String(text || '')); return m ? m[1] : String(text || ''); }
  function gunInputs(compact, files) {
    var f = files || {}, own = f.aims && f.aims[compact];
    if (own) {
      if (own.reason) throw new Error(own.reason);
      return Object.assign({}, own, { from: 'aim' });
    }
    var veh = f.vehicle;
    if (!veh || veh.compactDescriptor !== compact || !veh.aim) throw new Error('no vehicle file of this configuration');
    // files.client (optional): the client the battle's estimate should read; a file another client wrote is not used (a
    // patch changes guns: 2.4.1.1's BZ-79 file has dispersion 0.0041 and turret factor 6.86, 2.4.2.1's descriptor 0.0042, 7.62)
    if (f.client && clientOf(veh.clientVersion) !== clientOf(f.client)) throw new Error('the vehicle file is of client ' + clientOf(veh.clientVersion));
    var out = {}, aim = veh.aim;
    AIM_ESTIMATE_KEYS.forEach(function (key) { if (key in aim) out[key] = aim[key]; });
    var ttx = f.ttx, config = null;
    if (ttx && Array.isArray(ttx.configs)) {
      config = ttx.configs.filter(function (c) {
        var turret = (ttx.turrets || [])[c.turret];
        return c.gun === veh.gunName && turret && turret.name === veh.turretName && c.pitch && c.pitch.absolute;
      })[0] || null;
    }
    if (!config) throw new Error('no ttx configuration of this turret and gun (pitch limits)');
    if (f.client && clientOf(ttx.clientVersion) !== clientOf(f.client)) throw new Error('the ttx file is of client ' + clientOf(ttx.clientVersion));
    out.pitchLimits = [Number(config.pitch.absolute[0]), Number(config.pitch.absolute[1])];
    var modes = ttx.vehicle && ttx.vehicle.modes;
    out.hasSiegeMode = modes && typeof modes.siege === 'boolean' ? modes.siege : !!aim.siegeMode;
    out.from = 'vehicle+ttx';
    return out;
  }

  var api = { KEY: KEY, FORMAT: FORMAT, attaching: attaching, attach: attach, gunInputs: gunInputs, clientOf: clientOf, AIM_ESTIMATE_KEYS: AIM_ESTIMATE_KEYS,
    TYPICAL: TYPICAL, STEP_CLAMP: STEP_CLAMP, WHY: WHY,
    // the parts, for tests
    Shooter: Shooter, stair: stair, vertical: vertical, horizontal: horizontal, constrain: constrain, estimate: estimate,
    blockOf: blockOf, absentBlock: absentBlock, aimIdeal: aimIdeal };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaAimOther = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
