/* POINTER PREDICTION BENCH (26.11.2026, NOTEBOOK S1) - the measuring part; the page is pointer_bench.html.
 *
 * What it answers: with the pointer arriving the way the game's browser delivers it (late and at an uneven pace), which
 * way of turning the samples into "where the pointer is when the frame is SEEN" stays closest to the real hand.
 *
 * The trace: every pointer sample this browser gave (coalesced ones, own time stamps) = the TRUTH, a high-rate record of
 * the hand; the page's frame times; breaks (the pointer left the window). `evaluate` replays the trace:
 *   feed 'game' - the candidates get the truth resampled the way the game feeds its browser (game.log 25.11: a sample
 *                 every 15-19 ms median, p95 25-30 ms, lone gaps to 80 ms; only while the cursor moves; whole pixels),
 *                 each sample usable DELIVERY ms after it was taken, and the frames are the game browser's: 60 a second,
 *                 not this monitor's. An imitation: `feed` in the result gives its own cadence and age, to hold against
 *                 the log's figures;
 *   feed 'raw'  - the candidates get the samples as this browser delivered them, frame by frame.
 * At every frame T each candidate says where to draw; the frame is seen at T + delay, so its answer is held against the
 * truth at T + delay. Per candidate:
 *   err   px  distance between its answer and the truth at the moment the frame is seen (median, p95): mostly the
 *             delay turned into pixels (lag x the hand's speed), so it is large for an answer that is exactly on the
 *             hand's path but late - read `lag` and `off` instead when asking WHY
 *   lag   ms  how far behind (+) or ahead (-) of the hand along its motion (median; frames faster than 100 px/s)
 *   off   px  how far the answer lies from the hand's path, whatever the moment (median, p95): 0 for an answer that
 *             only repeats where the hand was; what prediction pays for removing the delay
 *   even  %   jerking: its step from the previous frame against the hand's step over the same frame, the hand read the
 *             candidate's own median lag earlier, so that a steady delay costs nothing here (median, p95); evenPx in px
 *   step  %   the same against the hand at the moment the frame is seen - lag and jerking mixed (kept for reference)
 *   over  px  how far past the resting point it went after an abrupt stop, beyond where the hand itself had been
 *             (median, max, the number of stops)
 * Pure: no DOM, the same trace and options give the same result (the game feed's pace comes from a seeded generator).
 * tests/test_pointer_bench.cjs runs it on a synthetic trace.
 */
(function (root) {
  'use strict';
  var STALE = 40,      // ms without a sample: the hand stands, a predictor answers with the newest position
      SPAN_MAX = 80,   // ms: no predictor carries the pointer further than this past its newest sample
      SEG_MIN = 6,     // ms: a speed is taken over at least this long a step (whole pixels 1 ms apart say nothing)
      V_MIN = 0.05,    // px/ms: below it direction is out of the calculation (the user 26.11)
      HOLD = 40,       // ms between two truth samples: longer means the hand stood between them
      DELIVERY = 3,    // ms from a game sample taken to usable by the page (a guess; see `feed.age` in the result)
      TAU_V = 30, TAU_W = 40, TAU_A = 80,   // ms: smoothing of speed; of turn rate and speed change; of acceleration
      GAME_FRAME = 1000 / 60,   // ms: the game's browser frame (engine_config maxFrameRate 60)
      SPREAD_CUT = 0.5,   // px: a spread miss smaller than this is dropped - half a pixel, the rounding of a position
      STOP_V = 0.2, PLOT = 45;

  function mulberry(seed) {
    var s = seed >>> 0;
    return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function num(a, b) { return a - b; }
  function pct(a, p) { if (!a.length) return null; var s = a.slice().sort(num); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
  function r1(v) { return v === null || !isFinite(v) ? null : Math.round(v * 10) / 10; }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function ease(dt, tau) { return 1 - Math.exp(-dt / tau); }

  // ---- the truth: the hand's position at any moment, from the raw samples ------------------------------------------
  function Truth(raw) {
    this.t = raw.t; this.x = raw.x; this.y = raw.y;
    var d = [];
    for (var i = 1; i < raw.t.length && d.length < 4000; i++) { var g = raw.t[i] - raw.t[i - 1]; if (g > 0 && g < HOLD) d.push(g); }
    this.step = Math.min(20, pct(d, 0.5) || 8);   // the usual interval between samples while the hand moves
  }
  Truth.prototype.at = function (time, out) {
    var t = this.t, lo = 0, hi = t.length - 1;
    if (hi < 0) { out.x = out.y = NaN; return out; }
    if (time <= t[0]) { out.x = this.x[0]; out.y = this.y[0]; return out; }
    if (time >= t[hi]) { out.x = this.x[hi]; out.y = this.y[hi]; return out; }
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (t[m] <= time) lo = m; else hi = m; }
    // a long gap: the hand stood at the earlier place and left it one usual interval before the later sample
    var from = t[hi] - t[lo] > HOLD ? t[hi] - this.step : t[lo], f = time <= from ? 0 : (time - from) / (t[hi] - from);
    out.x = this.x[lo] + (this.x[hi] - this.x[lo]) * f; out.y = this.y[lo] + (this.y[hi] - this.y[lo]) * f;
    return out;
  };

  // ---- the candidates: push(t, x, y) a sample, at(T, target, out) the place to draw at frame T, seen at `target` -----
  function keep(c, t, x, y) { c.n = (c.n || 0) + 1; c.lt = t; c.lx = x; c.ly = y; }
  var asMoving = false;   // set by Spread while it asks where a predictor stood before a new sample: that sample proves the hand had not stopped
  function stale(c, T, out) { if (c.n && (asMoving || T - c.lt <= (c.stale || STALE))) return false; out.x = c.lx; out.y = c.ly; return true; }   // c.stale: a candidate's own limit
  function span(c, target) { return Math.max(0, Math.min(target - c.lt, SPAN_MAX)); }
  // The newest sample kept, and a step closed when it is at least SEG_MIN long: returns its length (c.ux, c.uy its
  // speed, c.mid its middle moment), 0 when no step closed, -1 when the hand had stood before this sample.
  function seg(c, t, x, y) {
    var first = !c.n; keep(c, t, x, y);
    if (first) { c.st = t; c.sx = x; c.sy = y; return -1; }
    var dt = t - c.st;
    if (dt < SEG_MIN) return 0;
    if (dt > STALE) { c.st = t; c.sx = x; c.sy = y; return -1; }
    c.ux = (x - c.sx) / dt; c.uy = (y - c.sy) / dt; c.mid = (c.st + t) / 2; c.st = t; c.sx = x; c.sy = y;
    return dt;
  }

  // as it comes: the newest position
  function Newest() {}
  Newest.prototype.push = function (t, x, y) { keep(this, t, x, y); };
  Newest.prototype.at = function (T, target, out) { out.x = this.lx; out.y = this.ly; return out; };

  // the replay viewer today (playback.js easeCam): the newest position is the goal, each frame closes 1 - exp(-dt / 25 ms)
  function Ease() { this.ft = null; }
  Ease.prototype.push = Newest.prototype.push;
  Ease.prototype.at = function (T, target, out) {
    if (this.ft === null) { this.cx = this.lx; this.cy = this.ly; }
    else { var k = ease(T - this.ft, 25); this.cx += (this.lx - this.cx) * k; this.cy += (this.ly - this.cy) * k; }
    this.ft = T; out.x = this.cx; out.y = this.cy; return out;
  };

  // the Hits viewer today: web/frame.js BullbaFrame.Track (the position `lag` ms ago, between two real samples)
  function Tracked() { this.tr = new root.BullbaFrame.Track(); }
  Tracked.prototype.push = function (t, x, y) { this.tr.push(t, x, y); };
  Tracked.prototype.at = function (T, target, out) { return this.tr.at(T, out); };

  // the Hits viewer's track first (an even, delayed copy of the hand), then carried forward over its own delay and on to
  // the moment the frame is seen, by the speed of that even copy smoothed over TAU_V: smoothing before predicting
  function TrackAhead() { this.tr = new root.BullbaFrame.Track(); this.pt = null; this.vx = this.vy = 0; this.o = {x: 0, y: 0, more: false}; }
  TrackAhead.prototype.push = function (t, x, y) { keep(this, t, x, y); this.tr.push(t, x, y); };
  TrackAhead.prototype.at = function (T, target, out) {
    this.tr.at(T, this.o);
    var x = this.o.x, y = this.o.y, dt = this.pt === null ? 0 : T - this.pt;
    if (dt > 0 && dt < STALE) { var k = ease(dt, TAU_V); this.vx += ((x - this.px) / dt - this.vx) * k; this.vy += ((y - this.py) / dt - this.vy) * k; }
    else if (dt) this.vx = this.vy = 0;
    this.pt = T; this.px = x; this.py = y;
    if (stale(this, T, out)) return out;
    var h = Math.min(this.tr.lag + (target - T), SPAN_MAX);
    out.x = x + this.vx * h; out.y = y + this.vy * h; return out;
  };

  // a straight line through the two newest samples (at least 4 ms apart), carried to the moment the frame is seen
  function Line2() { this.bt = []; this.bx = []; this.by = []; }
  Line2.prototype.push = function (t, x, y) {
    keep(this, t, x, y); this.bt.push(t); this.bx.push(x); this.by.push(y);
    if (this.bt.length > 24) { this.bt.shift(); this.bx.shift(); this.by.shift(); }
  };
  Line2.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var j = this.bt.length - 2;
    while (j >= 0 && this.lt - this.bt[j] < 4) j--;
    out.x = this.lx; out.y = this.ly;
    if (j < 0 || this.lt - this.bt[j] > STALE) return out;
    var dt = this.lt - this.bt[j], h = span(this, target);
    out.x += (this.lx - this.bx[j]) / dt * h; out.y += (this.ly - this.by[j]) / dt * h; return out;
  };

  // The resampling modes (rs5, rs12 and the modes 32-35 the owner compared in the game). From 27.11 to build 1.36 they
  // were the product's own (web/frame.js, the "Mouse smoothing" setting's numbered choices); the owner kept Current and
  // Off only, so the product dropped them and their code lives here again, as it was there - in a closure of its own
  // (its own `asMoving`, `stale`, `keep`), under the product's interface (push, at(T, out) with out.more, flush).
  // Resample(lag, ahead, stale): the position `lag` ms
  // before the frame, between two real samples when the newest one is late enough, else carried past the newest by the
  // line through the two newest, at most `ahead` ms (how Android evens touch input against the display's refresh: 5 ms
  // behind, at most 8 ms ahead); the hand counts as standing after `stale` ms without a sample. No display delay is taken
  // into account. `ahead`, `stale` (the user 26.11: the best mode by eye, `rs12`, now and then tears the trail of dots -
  // measured: the tears follow the feed's long intervals, where the pointer waits at 8 ms past the newest sample and then
  // jumps): carried up to `ahead` ms and standing only after `stale` ms, a late sample finds the pointer about where the
  // hand is. Shared(p): such a pointer object under the bench's interface (at(T, target, out); the target is not used).
  var Kept = (function () {
    var KEEP = 24, RS_AHEAD = 8;
    var asMoving = false;   // set by KSpread while it asks where its inner mode stood before a new sample (that sample proves the hand had not stopped)
    function keep(c, t, x, y) { c.n = (c.n || 0) + 1; c.lt = t; c.lx = x; c.ly = y; }
    function stale(c, T, out) { if (c.n && (asMoving || T - c.lt <= (c.stale || STALE))) return false; out.x = c.lx; out.y = c.ly; return true; }
    function Resample(back, ahead, staleMs) { this.back = back; this.ahead = ahead || RS_AHEAD; this.stale = staleMs || 0; this.reset(); }
    Resample.prototype.reset = function () { this.n = 0; this.bt = []; this.bx = []; this.by = []; };
    Resample.prototype.push = function (t, x, y) {
      if (this.n && t < this.lt) t = this.lt;
      keep(this, t, x, y); this.bt.push(t); this.bx.push(x); this.by.push(y);
      if (this.bt.length > KEEP) { this.bt.shift(); this.bx.shift(); this.by.shift(); }
    };
    Resample.prototype.at = function (T, out) {
      out = out || {x: 0, y: 0, more: false};
      if (!this.n) { out.more = false; return out; }
      out.more = true;
      if (stale(this, T, out)) { out.more = false; return out; }
      var S = T - this.back, n = this.bt.length, j = n - 1, lim = this.stale || STALE;
      out.x = this.lx; out.y = this.ly;
      if (S >= this.lt) {
        j = n - 2; while (j >= 0 && this.lt - this.bt[j] < 4) j--;
        if (j < 0 || this.lt - this.bt[j] > lim) return out;
        var dt = this.lt - this.bt[j], h = Math.min(S - this.lt, this.ahead);
        out.x += (this.lx - this.bx[j]) / dt * h; out.y += (this.ly - this.by[j]) / dt * h; return out;
      }
      while (j > 0 && this.bt[j - 1] > S) j--;
      if (j === 0) { out.x = this.bx[0]; out.y = this.by[0]; return out; }
      var a = j - 1, sp = this.bt[j] - this.bt[a], f = sp > 0 && sp <= lim ? Math.max(0, (S - this.bt[a]) / sp) : 1;
      out.x = this.bx[a] + (this.bx[j] - this.bx[a]) * f; out.y = this.by[a] + (this.by[j] - this.by[a]) * f; return out;
    };
    Resample.prototype.flush = function (out) {
      out = out || {x: 0, y: 0, more: false};
      if (this.n) { out.x = this.lx; out.y = this.ly; this.lt = -Infinity; }
      out.more = false; return out;
    };
    // The bench's Spread (below) without its `vol` variant, under the product's interface, as the game ran it.
    function KSpread(inner, tau) { this.inner = inner; this.tau = tau; this.reset(); }
    KSpread.prototype.reset = function () { this.inner.reset(); this.q = []; this.ex = this.ey = 0; this.ft = null; this.has = false; this.was = false; this.px = this.py = 0; };
    KSpread.prototype.push = function (t, x, y) { this.q.push(t, x, y); };
    KSpread.prototype.at = function (T, out) {
      out = out || {x: 0, y: 0, more: false};
      var q = this.q, fresh = q.length > 0, bx = 0, by = 0, i;
      if (fresh && this.has) { asMoving = true; try { this.inner.at(T, out); } finally { asMoving = false; } bx = out.x; by = out.y; }
      for (i = 0; i < q.length; i += 3) this.inner.push(q[i], q[i + 1], q[i + 2]);
      q.length = 0;
      this.inner.at(T, out);
      if (!this.inner.n) return out;
      var standing = T - this.inner.lt > STALE;
      if (fresh && this.has) { this.ex += bx - out.x; this.ey += by - out.y; }
      else if (standing && !this.was && this.ft !== null) { this.ex += this.px - out.x; this.ey += this.py - out.y; }
      if (this.ft !== null) { var k = Math.exp(-(T - this.ft) / this.tau); this.ex *= k; this.ey *= k; }
      var el = hyp(this.ex, this.ey);
      if (el > 300 || el < SPREAD_CUT) this.ex = this.ey = 0;
      if (fresh) this.has = true;
      this.was = standing; this.px = out.x; this.py = out.y; this.ft = T;
      out.x += this.ex; out.y += this.ey; out.more = out.more || this.ex !== 0 || this.ey !== 0;
      return out;
    };
    KSpread.prototype.flush = function (out) {
      var q = this.q;
      for (var i = 0; i < q.length; i += 3) this.inner.push(q[i], q[i + 1], q[i + 2]);
      q.length = 0; this.ex = this.ey = 0; this.ft = null; this.has = false; this.was = false;
      return this.inner.flush(out);
    };
    // The numbered modes as the owner named them in the game: 32 / 34 resample 12 / 5 ms, 33 / 35 the same spread over 40 ms.
    function mode(no) {
      switch (no) {
        case 32: return new Resample(12, 70, 100);
        case 33: return new KSpread(new Resample(12, 70, 100), 40);
        case 34: return new Resample(5, 70, 100);
        case 35: return new KSpread(new Resample(5, 70, 100), 40);
      }
      throw new Error('no kept mode ' + no);
    }
    return {Resample: Resample, Spread: KSpread, mode: mode};
  }());
  function Shared(p) { this.p = p; }
  Shared.prototype.push = function (t, x, y) { this.p.push(t, x, y); };
  Shared.prototype.at = function (T, target, out) { return this.p.at(T, out); };
  // The user's idea (26.11): many past samples and higher orders of change - speed, its change, the change of that.
  // A curve of degree `order` through the past samples, carried to the moment the frame is seen. `exact`: through the
  // newest order + 1 samples exactly (differences of orders 1..order, each from the fewest samples that give it);
  // otherwise the least-squares curve through every sample of the last `win` ms (the same orders, evened over more
  // samples). Samples closer than SEG_MIN to the one before are skipped; with too few samples the degree drops.
  function Poly(order, win, exact) { this.order = order; this.win = win; this.exact = exact; this.bt = []; this.bx = []; this.by = []; }
  Poly.prototype.push = function (t, x, y) {
    if (this.n && t - this.lt > STALE) this.bt.length = this.bx.length = this.by.length = 0;
    keep(this, t, x, y);
    var n = this.bt.length;
    if (n && t - this.bt[n - 1] < SEG_MIN) return;
    this.bt.push(t); this.bx.push(x); this.by.push(y);
    if (this.exact) { while (this.bt.length > this.order + 1) { this.bt.shift(); this.bx.shift(); this.by.shift(); } }
    else while (this.bt.length > this.order + 2 && t - this.bt[0] > this.win) { this.bt.shift(); this.bx.shift(); this.by.shift(); }
  };
  Poly.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var n = this.bt.length, deg = Math.min(this.order, this.exact ? n - 1 : n - 2), i, j, k, r;
    out.x = this.lx; out.y = this.ly;
    if (deg < 1) return out;
    var t0 = this.bt[n - 1], x0 = this.bx[n - 1], y0 = this.by[n - 1], m = deg + 1, A = [], pw = [];
    for (i = 0; i < m; i++) { A.push([]); for (j = 0; j < m + 2; j++) A[i].push(0); }
    for (k = 0; k < n; k++) {             // the normal equations, time in units of 50 ms from the newest sample
      var u = (this.bt[k] - t0) / 50, dx = this.bx[k] - x0, dy = this.by[k] - y0;
      pw[0] = 1; for (i = 1; i <= 2 * deg; i++) pw[i] = pw[i - 1] * u;
      for (i = 0; i < m; i++) { for (j = 0; j < m; j++) A[i][j] += pw[i + j]; A[i][m] += pw[i] * dx; A[i][m + 1] += pw[i] * dy; }
    }
    for (i = 0; i < m; i++) {             // elimination with a pivot
      var best = i; for (r = i + 1; r < m; r++) if (Math.abs(A[r][i]) > Math.abs(A[best][i])) best = r;
      if (Math.abs(A[best][i]) < 1e-9) return out;
      var row = A[best]; A[best] = A[i]; A[i] = row;
      for (r = 0; r < m; r++) { if (r === i) continue; var f = A[r][i] / A[i][i]; if (f) for (j = i; j < m + 2; j++) A[r][j] -= f * A[i][j]; }
    }
    var h = Math.max(0, Math.min(target - t0, SPAN_MAX)) / 50, px = 0, py = 0, hp = 1;
    for (i = 0; i < m; i++) { px += A[i][m] / A[i][i] * hp; py += A[i][m + 1] / A[i][i] * hp; hp *= h; }
    out.x = x0 + px; out.y = y0 + py; return out;
  };

  // What the user meant by "orders" (26.11, his correction: three steps 10, 6, 10 must give their mean, 8.7, not 22):
  // the step is read over a longer and longer stretch, so that an uneven delivery cancels - the mean step of the last
  // `k` steps carries the newest position. `trend`: also the change between that mean and the mean of the `k` steps
  // before it (a change of speed seen at the same scale, so a long-short-long sequence shows none).
  function MeanStep(k, trend) { this.k = k; this.trend = trend; this.bt = []; this.bx = []; this.by = []; }
  MeanStep.prototype.push = function (t, x, y) {
    if (this.n && t - this.lt > STALE) this.bt.length = this.bx.length = this.by.length = 0;
    keep(this, t, x, y);
    var n = this.bt.length;
    if (n && t - this.bt[n - 1] < SEG_MIN) return;
    this.bt.push(t); this.bx.push(x); this.by.push(y);
    while (this.bt.length > 2 * this.k + 1) { this.bt.shift(); this.bx.shift(); this.by.shift(); }
  };
  MeanStep.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var m = this.bt.length, k = Math.min(this.k, m - 1);
    out.x = this.lx; out.y = this.ly;
    if (k < 1) return out;
    var i0 = m - 1, i1 = i0 - k, dt = this.bt[i0] - this.bt[i1], vx = (this.bx[i0] - this.bx[i1]) / dt, vy = (this.by[i0] - this.by[i1]) / dt, h = span(this, target);
    if (this.trend && i1 - k >= 0) {
      var i2 = i1 - k, d2 = this.bt[i1] - this.bt[i2], mid = (dt + d2) / 2;
      var ax = (vx - (this.bx[i1] - this.bx[i2]) / d2) / mid, ay = (vy - (this.by[i1] - this.by[i2]) / d2) / mid;
      vx += ax * dt / 2; vy += ay * dt / 2;        // the mean speed belongs to the middle of its stretch
      out.x += ax * h * h / 2; out.y += ay * h * h / 2;
    }
    out.x += vx * h; out.y += vy * h; return out;
  };

  // The user's idea in its known form (26.11 night): what follows a given run of steps is LEARNT from the same motion a
  // little earlier - adaptive linear prediction (an autoregression refitted as samples come). The next step's speed is
  // a weighted sum of the last `p` steps' speeds; the weights are the least-squares fit over the last `win` steps of
  // this very hand, pulled gently toward "the same as the last step". After long-short-long sequences the fit weighs
  // the steps like a mean; after steadily growing ones it continues the growth. A wrong guess enters the next fit.
  function Adaptive(p, win) { this.p = p; this.win = win; this.u = []; this.w = null; }
  Adaptive.prototype.push = function (t, x, y) {
    var dt = seg(this, t, x, y), p = this.p, i, j, k, r;
    if (dt < 0) { this.u.length = 0; return; }       // the hand stood: the run of steps starts anew, the weights stay
    if (!dt) return;
    this.u.push([this.ux, this.uy]);
    if (this.u.length > this.win + p) this.u.shift();
    var n = this.u.length;
    if (n < p + 4) return;
    var A = [], tr = 0;
    for (i = 0; i < p; i++) { A.push([]); for (j = 0; j <= p; j++) A[i].push(0); }
    for (k = p; k < n; k++) for (var c = 0; c < 2; c++) {
      for (i = 0; i < p; i++) { var ri = this.u[k - 1 - i][c]; for (j = 0; j < p; j++) A[i][j] += ri * this.u[k - 1 - j][c]; A[i][p] += ri * this.u[k][c]; }
    }
    for (i = 0; i < p; i++) tr += A[i][i];
    var lam = 0.05 * tr / p + 1e-9;
    for (i = 0; i < p; i++) A[i][i] += lam;
    A[0][p] += lam;                                   // the pull toward weights (1, 0, 0, ...)
    for (i = 0; i < p; i++) {
      var best = i; for (r = i + 1; r < p; r++) if (Math.abs(A[r][i]) > Math.abs(A[best][i])) best = r;
      if (Math.abs(A[best][i]) < 1e-12) return;
      var row = A[best]; A[best] = A[i]; A[i] = row;
      for (r = 0; r < p; r++) { if (r === i) continue; var f = A[r][i] / A[i][i]; if (f) for (j = i; j <= p; j++) A[r][j] -= f * A[i][j]; }
    }
    this.w = []; for (i = 0; i < p; i++) this.w.push(A[i][p] / A[i][i]);
  };
  Adaptive.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var n = this.u.length, vx, vy, i;
    out.x = this.lx; out.y = this.ly;
    if (!n) return out;
    vx = this.u[n - 1][0]; vy = this.u[n - 1][1];
    if (this.w && n >= this.p) {
      var px = 0, py = 0;
      for (i = 0; i < this.p; i++) { px += this.w[i] * this.u[n - 1 - i][0]; py += this.w[i] * this.u[n - 1 - i][1]; }
      if (hyp(px, py) <= 3 * hyp(vx, vy) + 0.2) { vx = px; vy = py; }   // a wild answer of a fresh fit is not used
    }
    var h = span(this, target); out.x += vx * h; out.y += vy * h; return out;
  };

  // The user's idea (26.11 night): a prediction that proved wrong is not made up by one doubled step - the miss is
  // SPREAD over the path that follows. Around any predictor whose `at` changes nothing: when new samples move its
  // answer for this frame from where it stood without them, that jump is kept as an offset, so the drawn point does
  // not jump, and the offset fades with the time constant `tau`. The same when the predictor finds the hand standing.
  // `vol` (his "volatility"): the usual size of such jumps against the usual step between frames, both followed over
  // the last frames; a motion that keeps being corrected spreads its corrections longer (up to 2 x tau), a steady
  // one shorter (down to 15 ms), so a single real jump after a steady stretch is taken up quickly.
  function Spread(inner, tau, vol) { this.inner = inner; this.tau = tau; this.vol = vol; this.q = []; this.ex = this.ey = 0; this.ft = null; this.has = false; this.was = false; this.j = 0; this.s = 0; }
  Spread.prototype.push = function (t, x, y) { this.q.push(t, x, y); };
  Spread.prototype.at = function (T, target, out) {
    var q = this.q, fresh = q.length > 0, bx = 0, by = 0, i, jl = -1;
    if (fresh && this.has) { asMoving = true; this.inner.at(T, target, out); asMoving = false; bx = out.x; by = out.y; }
    for (i = 0; i < q.length; i += 3) this.inner.push(q[i], q[i + 1], q[i + 2]);
    q.length = 0;
    this.inner.at(T, target, out);
    var standing = !!this.inner.n && T - this.inner.lt > STALE;
    if (fresh && this.has) { this.ex += bx - out.x; this.ey += by - out.y; jl = hyp(bx - out.x, by - out.y); }
    else if (standing && !this.was && this.ft !== null) { this.ex += this.px - out.x; this.ey += this.py - out.y; }
    // the fading takes its share of the miss in this very frame too (a miss of this frame begins to close at once;
    // with a short `tau` the answer then comes to the bare predictor's - first the fading came before the miss was
    // added, the frame of a miss showed none of the correction, and 20 ms measured worse than 40)
    if (this.ft !== null) {
      var tau = this.vol ? 15 + (2 * this.tau - 15) * Math.min(1, this.j / (this.s + 0.5)) : this.tau, k = Math.exp(-(T - this.ft) / tau);
      this.ex *= k; this.ey *= k;
    }
    var el = hyp(this.ex, this.ey);
    if (el > 300 || el < SPREAD_CUT) this.ex = this.ey = 0;       // a leap is taken at once; what is left below the positions' own rounding is dropped (the user 26.11)
    if (jl >= 0) this.j += (jl - this.j) * 0.2;
    if (this.ft !== null) this.s += (hyp(out.x - this.px, out.y - this.py) - this.s) * 0.2;
    if (fresh) this.has = true;
    this.was = standing; this.px = out.x; this.py = out.y; this.ft = T;
    out.x += this.ex; out.y += this.ey; return out;
  };

  // A predictor that makes up only the sample's age: it aims at the frame's own moment, not at the moment it is seen.
  function AgeOnly(inner) { this.inner = inner; }
  AgeOnly.prototype.push = function (t, x, y) { this.inner.push(t, x, y); };
  AgeOnly.prototype.at = function (T, target, out) { return this.inner.at(T, T, out); };

  // alpha-beta with the position taken as measured: speed smoothed over TAU_V, the newest position carried by it
  function AlphaBeta() { this.vx = 0; this.vy = 0; this.cold = true; }
  AlphaBeta.prototype.push = function (t, x, y) {
    var dt = seg(this, t, x, y);
    if (dt < 0) { this.vx = this.vy = 0; this.cold = true; return; }
    if (!dt) return;
    if (this.cold) { this.vx = this.ux; this.vy = this.uy; this.cold = false; return; }
    var k = ease(dt, TAU_V); this.vx += (this.ux - this.vx) * k; this.vy += (this.uy - this.vy) * k;
  };
  AlphaBeta.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var h = span(this, target); out.x = this.lx + this.vx * h; out.y = this.ly + this.vy * h; return out;
  };

  // a least-squares straight line through the samples of the last 70 ms, carried to the moment the frame is seen
  function LsqLine() { this.bt = []; this.bx = []; this.by = []; }
  LsqLine.prototype.push = function (t, x, y) {
    if (this.n && t - this.lt > STALE) this.bt.length = this.bx.length = this.by.length = 0;
    keep(this, t, x, y); this.bt.push(t); this.bx.push(x); this.by.push(y);
    while (this.bt.length > 2 && t - this.bt[0] > 70) { this.bt.shift(); this.bx.shift(); this.by.shift(); }
  };
  LsqLine.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var n = this.bt.length, i, mt = 0, mx = 0, my = 0, stt = 0, stx = 0, sty = 0;
    out.x = this.lx; out.y = this.ly;
    if (n < 2 || this.lt - this.bt[0] < 4) return out;
    for (i = 0; i < n; i++) { mt += this.bt[i] - this.lt; mx += this.bx[i]; my += this.by[i]; }
    mt /= n; mx /= n; my /= n;
    for (i = 0; i < n; i++) { var d = this.bt[i] - this.lt - mt; stt += d * d; stx += d * (this.bx[i] - mx); sty += d * (this.by[i] - my); }
    if (stt <= 0) return out;
    var h = span(this, target) - mt; out.x = mx + stx / stt * h; out.y = my + sty / stt * h; return out;
  };

  // speed and acceleration per axis (alpha-beta-gamma, the position taken as measured)
  function Accel() { this.vx = this.vy = this.ax = this.ay = 0; this.cold = true; }
  Accel.prototype.push = function (t, x, y) {
    var dt = seg(this, t, x, y);
    if (dt < 0) { this.vx = this.vy = this.ax = this.ay = 0; this.cold = true; return; }
    if (!dt) return;
    if (this.cold) { this.vx = this.ux; this.vy = this.uy; this.ax = this.ay = 0; this.cold = false; return; }
    var kb = ease(dt, TAU_V), kg = ease(dt, TAU_A);
    var rx = (this.ux - this.vx) * dt - this.ax * dt * dt / 2, ry = (this.uy - this.vy) * dt - this.ay * dt * dt / 2;   // the miss of the predicted step
    this.vx += this.ax * dt + kb * rx / dt; this.vy += this.ay * dt + kb * ry / dt;
    this.ax += kg * rx / (dt * dt); this.ay += kg * ry / (dt * dt);
  };
  Accel.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var h = span(this, target); out.x = this.lx + this.vx * h + this.ax * h * h / 2; out.y = this.ly + this.vy * h + this.ay * h * h / 2; return out;
  };

  // speed and direction on the plane (the user's model, 26.11): the speed's size and the heading are followed apart,
  // with the turn rate (and, `change`, the speed's own change); below V_MIN direction is out and the smoothed speed
  // vector carries the pointer. The path to the moment the frame is seen is an arc, walked in 4 steps.
  function Turn(change) { this.change = change; this.vx = this.vy = 0; this.cold = true; this.valid = false; this.w = this.sd = this.s = 0; }
  Turn.prototype.push = function (t, x, y) {
    var dt = seg(this, t, x, y);
    if (dt < 0) { this.vx = this.vy = this.w = this.sd = 0; this.cold = true; this.valid = false; return; }
    if (!dt) return;
    var k = ease(dt, TAU_V), sp = hyp(this.ux, this.uy);
    if (this.cold) { this.vx = this.ux; this.vy = this.uy; this.cold = false; }
    else { this.vx += (this.ux - this.vx) * k; this.vy += (this.uy - this.vy) * k; }
    if (sp < V_MIN) { this.valid = false; this.w = this.sd = 0; return; }
    var th = Math.atan2(this.uy, this.ux);
    if (this.valid) {
      var dm = this.mid - this.mp, kw = ease(dt, TAU_W);
      this.w += (wrap(th - this.th) / dm - this.w) * kw; this.w = Math.max(-0.03, Math.min(0.03, this.w));
      this.sd += ((sp - this.sp) / dm - this.sd) * kw; this.s += (sp - this.s) * k;
    } else { this.w = this.sd = 0; this.s = sp; }
    this.th = th; this.mp = this.mid; this.sp = sp; this.valid = true;
  };
  Turn.prototype.at = function (T, target, out) {
    if (stale(this, T, out)) return out;
    var h = span(this, target), x = this.lx, y = this.ly;
    if (!this.valid) { out.x = x + this.vx * h; out.y = y + this.vy * h; return out; }
    var th0 = this.th + this.w * (this.lt - this.mp), hs = h / 4;
    for (var i = 0; i < 4; i++) {
      var tm = (i + 0.5) * hs, s = this.change ? Math.max(0, this.s + this.sd * tm) : this.s, a = th0 + this.w * tm;
      x += s * Math.cos(a) * hs; y += s * Math.sin(a) * hs;
    }
    out.x = x; out.y = y; return out;
  };

  var CANDS = [
    {id: 'newest', color: '#9aa0a6', name: 'Как пришло: последнее положение', make: function () { return new Newest(); }},
    {id: 'ease', color: '#c58af9', name: 'Проигрыватель реплеев сейчас: догон 25 мс', make: function () { return new Ease(); }},
    {id: 'track', color: '#8ab4f8', name: 'Окно попаданий сейчас: показ с задержкой', make: function () { return new Tracked(); }, needs: function () { return !!(root.BullbaFrame && root.BullbaFrame.Track); }},
    {id: 'trackp', color: '#b39ddb', name: 'Показ с задержкой + перенос вперёд по скорости', make: function () { return new TrackAhead(); }, needs: function () { return !!(root.BullbaFrame && root.BullbaFrame.Track); }},
    {id: 'line2', color: '#f28b82', name: 'Прямая по двум последним положениям', make: function () { return new Line2(); }},
    {id: 'ab', color: '#81c995', name: 'Сглаженная скорость (альфа-бета)', make: function () { return new AlphaBeta(); }},
    {id: 'lsq', color: '#fdd663', name: 'Прямая по положениям за 70 мс', make: function () { return new LsqLine(); }},
    {id: 'accel', color: '#ff8bcb', name: 'Скорость и ускорение по осям', make: function () { return new Accel(); }},
    {id: 'turn', color: '#78d9ec', name: 'Скорость и направление с поворотом', make: function () { return new Turn(false); }},
    {id: 'turn2', color: '#fcad70', name: 'Скорость, направление и их изменение', make: function () { return new Turn(true); }},
    {id: 'line2age', color: '#e57373', name: 'Прямая по двум положениям, только на возраст положения', make: function () { return new AgeOnly(new Line2()); }},
    {id: 'turn2age', color: '#ffb74d', name: 'Скорость, направление и их изменение, только на возраст положения', make: function () { return new AgeOnly(new Turn(true)); }},
    {id: 'taylor2', color: '#ef9a9a', name: 'Скорость и её изменение по трём последним положениям', make: function () { return new Poly(2, 0, true); }},
    {id: 'taylor3', color: '#ce93d8', name: 'Изменения трёх порядков по четырём последним положениям', make: function () { return new Poly(3, 0, true); }},
    {id: 'poly2', color: '#90caf9', name: 'Кривая 2-го порядка по положениям за 100 мс', make: function () { return new Poly(2, 100, false); }},
    {id: 'poly3', color: '#80cbc4', name: 'Кривая 3-го порядка по положениям за 150 мс', make: function () { return new Poly(3, 150, false); }},
    {id: 'mean2', color: '#fff176', name: 'Средний шаг по двум последним шагам', make: function () { return new MeanStep(2, false); }},
    {id: 'mean3', color: '#ffd54f', name: 'Средний шаг по трём последним шагам', make: function () { return new MeanStep(3, false); }},
    {id: 'mean4', color: '#ffca28', name: 'Средний шаг по четырём последним шагам', make: function () { return new MeanStep(4, false); }},
    {id: 'mean2t', color: '#dce775', name: 'Средний шаг по двум шагам и его изменение', make: function () { return new MeanStep(2, true); }},
    {id: 'mean3t', color: '#c0ca33', name: 'Средний шаг по трём шагам и его изменение', make: function () { return new MeanStep(3, true); }},
    {id: 'adapt3', color: '#f48fb1', name: 'Обучаемое: веса трёх последних шагов подбираются по недавнему движению', make: function () { return new Adaptive(3, 40); }},
    {id: 'adapt5', color: '#f06292', name: 'Обучаемое: то же по пяти шагам', make: function () { return new Adaptive(5, 60); }},
    {id: 'line2s', color: '#ffab91', name: 'Прямая по двум положениям, промах раскатывается за 40 мс', make: function () { return new Spread(new Line2(), 40, false); }},
    {id: 'line2s20', color: '#ffccbc', name: 'Прямая по двум положениям, промах раскатывается за 20 мс', make: function () { return new Spread(new Line2(), 20, false); }},
    {id: 'line2s80', color: '#ff8a65', name: 'Прямая по двум положениям, промах раскатывается за 80 мс', make: function () { return new Spread(new Line2(), 80, false); }},
    {id: 'taylor2s', color: '#ef9a9a', name: 'Скорость и её изменение, промах раскатывается за 40 мс', make: function () { return new Spread(new Poly(2, 0, true), 40, false); }},
    {id: 'adapt3s', color: '#f8bbd0', name: 'Обучаемое по трём шагам, промах раскатывается за 40 мс', make: function () { return new Spread(new Adaptive(3, 40), 40, false); }},
    {id: 'adapt3v', color: '#e91e63', name: 'Обучаемое по трём шагам, раскатка по тому, насколько колбасит', make: function () { return new Spread(new Adaptive(3, 40), 40, true); }},
    {id: 'rs5', color: '#aed581', name: 'Пересчёт на кадр минус 5 мс (как у касаний в Android)', make: function () { return new Shared(new Kept.Resample(5)); }},
    {id: 'rs12', color: '#4db6ac', name: 'Пересчёт на кадр минус 12 мс', make: function () { return new Shared(new Kept.Resample(12)); }},
    {id: 'rs12b', color: '#26a69a', name: 'Пересчёт на кадр минус 12 мс, пропуск в подаче достраивается по прямой', make: function () { return new Shared(Kept.mode(32)); }},
    {id: 'rs12bs', color: '#80deea', name: 'То же, и промах после пропуска раскатывается за 40 мс', make: function () { return new Shared(Kept.mode(33)); }},
    {id: 'rs5b', color: '#c5e1a5', name: 'Пересчёт на кадр минус 5 мс, пропуск в подаче достраивается по прямой', make: function () { return new Shared(Kept.mode(34)); }},
    {id: 'rs5bs', color: '#dcedc8', name: 'То же (минус 5 мс), и промах раскатывается за 40 мс', make: function () { return new Shared(Kept.mode(35)); }}
  ];
  // `no`: the mode's number as the owner names it (its 1-based place here), fixed once. `out`: rejected by the owner by
  // eye on 27.11 and kept only so the numbers stay (impressions in outputs/pointer-bench-modes-2026-11-26.md);
  // evaluate skips them unless opts.all or opts.only names one.
  var OUT = {line2: 1, ab: 1, lsq: 1, accel: 1, turn: 1, turn2: 1, taylor2: 1, taylor3: 1, poly2: 1, poly3: 1, mean2: 1, mean3: 1,
    mean4: 1, mean2t: 1, mean3t: 1, adapt3: 1, adapt5: 1, taylor2s: 1, adapt3v: 1,
    line2s: 1, adapt3s: 1};   // the last two: he first said both ways, then "out" (27.11)
  CANDS.forEach(function (c, i) { c.no = i + 1; if (OUT[c.id]) c.out = true; });

  // ---- the feeds ----------------------------------------------------------------------------------------------------
  function lower(t, v) { var lo = 0, hi = t.length; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] < v) lo = m + 1; else hi = m; } return lo; }
  function rawFeed(raw, i0, i1) {
    var f = {t: [], x: [], y: [], avail: []};
    for (var i = i0; i < i1; i++) { f.t.push(raw.t[i]); f.x.push(raw.x[i]); f.y.push(raw.y[i]); f.avail.push(raw.a && raw.a[i] >= 0 ? raw.a[i] : raw.t[i]); }
    return f;
  }
  function gameStep(rand) { var u = rand(), r = rand(); return u < 0.80 ? 16 + 4 * r : u < 0.97 ? 20 + 10 * r : 33 + 47 * r; }
  // `noise` ms: the time stamp a sample carries is off by up to that much either way (the position is the hand's at
  // the true moment) - whether the game's stamps are exact is not known, so both cases can be run.
  function gameFeed(truth, raw, i0, i1, rand, noise) {
    var f = {t: [], x: [], y: [], avail: []}, p = {x: 0, y: 0};
    if (i1 <= i0) return f;
    var s = raw.t[i0] + rand() * 18, stop = raw.t[i1 - 1] + 60, px = NaN, py = NaN, lastT = -Infinity;
    for (; s < stop; s += gameStep(rand)) {
      truth.at(s, p); var x = Math.round(p.x), y = Math.round(p.y);
      if (x === px && y === py) continue;   // a cursor that did not move sends nothing
      var t = noise ? Math.max(lastT + 1, s + (rand() * 2 - 1) * noise) : s;
      px = x; py = y; lastT = t; f.t.push(t); f.x.push(x); f.y.push(y); f.avail.push(Math.max(s, t) + DELIVERY);
    }
    return f;
  }

  // Abrupt stops: the last sample before 150 ms of standing, with the hand faster than STOP_V 40-100 ms before it.
  function findStops(trace, truth, end, breaks) {
    var raw = trace.raw, t = raw.t, out = [], a = {x: 0, y: 0}, b = {x: 0, y: 0}, c = {x: 0, y: 0};
    for (var i = 1; i < t.length; i++) {
      var ts = t[i], next = i + 1 < t.length ? t[i + 1] : end;
      if (next - ts < 150 || ts + 400 > end) continue;
      var near = false; for (var k = 0; k < breaks.length; k++) if (breaks[k] > ts - 200 && breaks[k] < ts + 350) { near = true; break; }
      if (near) continue;
      truth.at(ts - 40, a); truth.at(ts - 100, b);
      if (hyp(a.x - b.x, a.y - b.y) / 60 < STOP_V) continue;
      truth.at(ts - 60, c); var dx = raw.x[i] - c.x, dy = raw.y[i] - c.y, d = hyp(dx, dy);
      if (d < 1) continue;
      // how far past the resting point the HAND itself had been just before (it came back to rest): not an overshoot
      var base = 0;
      for (var j = i - 1; j >= 0 && t[j] >= ts - 250; j--) { var e = ((raw.x[j] - raw.x[i]) * dx + (raw.y[j] - raw.y[i]) * dy) / d; if (e > base) base = e; }
      out.push({t: ts, end: Math.min(ts + 300, next), x: raw.x[i], y: raw.y[i], dx: dx / d, dy: dy / d, base: base, max: []});
    }
    return out;
  }

  // How far the point (x, y) lies from the hand's PATH whatever the moment: the least distance to the raw samples
  // a..b-1 joined by straight pieces, and to the hand's own place `at` (a hand that stands has no samples around).
  function pathDist(raw, a, b, x, y, at) {
    var best = (x - at.x) * (x - at.x) + (y - at.y) * (y - at.y), X = raw.x, Y = raw.y;
    for (var j = a; j < b; j++) {
      var px = X[j], py = Y[j], d = (x - px) * (x - px) + (y - py) * (y - py);
      if (j + 1 < b) {
        var sx = X[j + 1] - px, sy = Y[j + 1] - py, s2 = sx * sx + sy * sy;
        if (s2 > 0) { var f = ((x - px) * sx + (y - py) * sy) / s2; f = f < 0 ? 0 : f > 1 ? 1 : f; var qx = px + sx * f - x, qy = py + sy * f - y; d = qx * qx + qy * qy; }
      }
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  // The candidates' constants, changed for a tuning run: tune({TAU_V: 20, ...}); returns the values in force.
  function tune(o) {
    o = o || {};
    if (o.STALE !== undefined) STALE = o.STALE; if (o.SPAN_MAX !== undefined) SPAN_MAX = o.SPAN_MAX; if (o.SEG_MIN !== undefined) SEG_MIN = o.SEG_MIN;
    if (o.V_MIN !== undefined) V_MIN = o.V_MIN; if (o.DELIVERY !== undefined) DELIVERY = o.DELIVERY;
    if (o.TAU_V !== undefined) TAU_V = o.TAU_V; if (o.TAU_W !== undefined) TAU_W = o.TAU_W; if (o.TAU_A !== undefined) TAU_A = o.TAU_A;
    return {STALE: STALE, SPAN_MAX: SPAN_MAX, SEG_MIN: SEG_MIN, V_MIN: V_MIN, DELIVERY: DELIVERY, TAU_V: TAU_V, TAU_W: TAU_W, TAU_A: TAU_A};
  }

  // ---- the replay of a trace ------------------------------------------------------------------------------------------
  // trace {raw: {t, x, y, a}, frames: [T], breaks: [t], end}; opts {feed: 'game' | 'raw', delay: ms, seed, all, only}
  function evaluate(trace, opts) {
    opts = opts || {};
    var D = opts.delay || 0, mode = opts.feed === 'raw' ? 'raw' : 'game', raw = trace.raw, frames = trace.frames;
    var end = trace.end || (frames.length ? frames[frames.length - 1] : 0), rand = mulberry(opts.seed || 1);
    // opts.given {feed: {t, x, y, avail}}: the samples exactly as a live run fed them, on the trace's own frames - the
    // page's live mode replays its run through here, so a live run is scored by the same code as a recording.
    var given = opts.given || null;
    if (given) mode = 'given';
    if (mode === 'game' && frames.length) {   // the game's browser draws 60 frames a second whatever this monitor does
      var grid = []; for (var gt = frames[0]; gt <= end; gt += GAME_FRAME) grid.push(gt);
      frames = grid;
    }
    var truth = new Truth(raw), nc;
    var list = CANDS.filter(function (c) { return (!c.needs || c.needs()) && (opts.only ? c.id === opts.only : opts.all || !c.out); });
    nc = list.length;
    var acc = list.map(function () { return {err: [], lag: [], step: [], off: []}; }), w0 = 0, w1 = 0;
    var breaks = given ? [] : (trace.breaks || []).slice().sort(num), bounds = [-Infinity].concat(breaks, [Infinity]);
    var stops = findStops(trace, truth, end, breaks), si = 0;
    var gaps = [], ages = [], plot = [], nEval = 0, fed = 0, k = 0, ri = 0, i, c;
    var evSeen = [], evOuts = [], evLink = [];   // every evaluated frame: when it is seen, the answers, whether the frame before it was evaluated too
    var p = {x: 0, y: 0}, q = {x: 0, y: 0}, o = {x: 0, y: 0}, lastFeed = null;
    for (var b = 0; b + 1 < bounds.length; b++) {
      var b0 = bounds[b], bNext = bounds[b + 1], b1 = Math.min(bNext, end);
      var i0 = b0 === -Infinity ? 0 : lower(raw.t, b0), i1 = bNext === Infinity ? raw.t.length : lower(raw.t, bNext);
      var feed = given ? given.feed : mode === 'raw' ? rawFeed(raw, i0, i1) : gameFeed(truth, raw, i0, i1, rand, opts.stampNoise || 0);
      var cs = list.map(function (d) { return d.make(); }), fi = 0, prevT = null, prevTr = null, prevOut = null;
      fed += feed.t.length; lastFeed = feed;
      for (i = 1; i < feed.t.length; i++) if (feed.t[i] - feed.t[i - 1] < 100) gaps.push(feed.t[i] - feed.t[i - 1]);
      for (; k < frames.length && frames[k] < bNext; k++) {
        var T = frames[k], fresh = false;
        if (T <= b0) continue;
        while (fi < feed.t.length && feed.avail[fi] <= T) { for (c = 0; c < nc; c++) cs[c].push(feed.t[fi], feed.x[fi], feed.y[fi]); fi++; fresh = true; }
        if (!fi) continue;
        var outs = [], seen = T + D;
        for (c = 0; c < nc; c++) outs.push(cs[c].at(T, seen, {x: 0, y: 0}));
        while (si < stops.length && stops[si].end < seen) si++;
        for (i = si; i < stops.length && stops[i].t - 60 <= seen; i++) {
          var st = stops[i];
          for (c = 0; c < nc; c++) { var ov = (outs[c].x - st.x) * st.dx + (outs[c].y - st.y) * st.dy; if (!(st.max[c] >= ov)) st.max[c] = ov; }
        }
        while (ri + 1 < raw.t.length && raw.t[ri + 1] <= seen + 20) ri++;
        var live = raw.t.length && raw.t[ri] <= seen + 20 && raw.t[ri] >= T - 250;
        if (!live || T < b0 + 100 || seen > b1 - 100) { prevT = null; continue; }
        if (fresh) ages.push(T - feed.t[fi - 1]);
        truth.at(seen, p); truth.at(seen + 5, q); truth.at(seen - 5, o);
        var vx = (q.x - o.x) / 10, vy = (q.y - o.y) / 10, v2 = vx * vx + vy * vy, sx = 0, sy = 0, sl = 0;
        if (prevT !== null && T - prevT < 40) { sx = p.x - prevTr.x; sy = p.y - prevTr.y; sl = hyp(sx, sy); }
        while (w0 < raw.t.length && raw.t[w0] < seen - 150) w0++;
        while (w1 < raw.t.length && raw.t[w1] <= seen + 80) w1++;
        for (c = 0; c < nc; c++) {
          var ex = outs[c].x - p.x, ey = outs[c].y - p.y;
          acc[c].err.push(hyp(ex, ey));
          acc[c].off.push(pathDist(raw, w0 > 0 ? w0 - 1 : 0, w1, outs[c].x, outs[c].y, p));
          if (v2 > 0.01) acc[c].lag.push(-(ex * vx + ey * vy) / v2);
          if (sl >= 2) acc[c].step.push(hyp(outs[c].x - prevOut[c].x - sx, outs[c].y - prevOut[c].y - sy) / sl * 100);
        }
        evSeen.push(seen); evOuts.push(outs); evLink.push(sl > 0 || (prevT !== null && T - prevT < 40));
        prevT = T; prevTr = {x: p.x, y: p.y}; prevOut = outs; nEval++;
        plot.push({T: T, x: p.x, y: p.y, o: outs}); if (plot.length > PLOT) plot.shift();
      }
    }
    // Evenness with the candidate's own delay taken out: its step from frame to frame against the hand's step over the
    // same frame, the hand read `lag` earlier (the candidate's median lag). A steady delay then costs nothing here, and
    // what is left is the jerking itself. `even` %, of steps of 4 px and more; `evenPx` the same difference in pixels.
    var even = [], evenPx = [];
    for (c = 0; c < nc; c++) {
      var L = pct(acc[c].lag, 0.5) || 0, rel = [], px = [];
      for (i = 1; i < evSeen.length; i++) {
        if (!evLink[i]) continue;
        truth.at(evSeen[i] - L, p); truth.at(evSeen[i - 1] - L, q);
        var hx = p.x - q.x, hy = p.y - q.y, hl = hyp(hx, hy), ax = evOuts[i][c].x - evOuts[i - 1][c].x, ay = evOuts[i][c].y - evOuts[i - 1][c].y;
        if (hl < 1 && hyp(ax, ay) < 1) continue;
        var df = hyp(ax - hx, ay - hy); px.push(df); if (hl >= 4) rel.push(df / hl * 100);
      }
      even.push([r1(pct(rel, 0.5)), r1(pct(rel, 0.95))]); evenPx.push([r1(pct(px, 0.5)), r1(pct(px, 0.95))]);
    }
    var fd = []; for (i = 1; i < frames.length && fd.length < 4000; i++) fd.push(frames[i] - frames[i - 1]);
    var done = stops.filter(function (s) { return s.max.length === nc; });
    return {
      feed: {mode: mode, samples: fed, every: [r1(pct(gaps, 0.5)), r1(pct(gaps, 0.95))], age: [r1(pct(ages, 0.5)), r1(pct(ages, 0.95))]},
      delay: D, frames: nEval, frameMs: r1(pct(fd, 0.5)), rawSamples: raw.t.length, rawStepMs: r1(truth.step), stops: done.length,
      rows: list.map(function (d, c) {
        var a = acc[c], ov = done.map(function (s) { return Math.max(0, s.max[c] - s.base); });
        return {id: d.id, no: d.no, name: d.name, color: d.color, n: a.err.length, err: [r1(pct(a.err, 0.5)), r1(pct(a.err, 0.95))], lag: r1(pct(a.lag, 0.5)),
          off: [r1(pct(a.off, 0.5)), r1(pct(a.off, 0.95))],
          even: even[c], evenPx: evenPx[c], step: [r1(pct(a.step, 0.5)), r1(pct(a.step, 0.95))], over: [r1(pct(ov, 0.5)), r1(ov.length ? Math.max.apply(null, ov) : null)]};
      }),
      plot: plot,
      // opts.keep: every evaluated frame, for a script's own look - when it is seen, each candidate's answer and its
      // distance from the hand's path, whether the frame before was evaluated too; and the samples as fed
      ev: opts.keep ? {seen: evSeen, outs: evOuts, link: evLink, off: acc.map(function (a) { return a.off; }), feed: lastFeed} : undefined
    };
  }

  // ---- a scripted hand (the user 26.11: leading the cursor round the figures by hand is tiring - let a script lead it) --
  // The four figures of the page's BY EYE screen, each a closed outline: c = four centres [x, y], r the size.
  function figures4(c, r) {
    var tri = [], sq = [], inf = [], cir = [], i, u;
    for (i = 0; i < 3; i++) { u = -Math.PI / 2 + i * 2 * Math.PI / 3; tri.push([c[0][0] + r * Math.cos(u), c[0][1] + r * Math.sin(u) + r * 0.2]); }
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { sq.push([c[1][0] + q[0] * r * 0.85, c[1][1] + q[1] * r * 0.85]); });
    for (i = 0; i < 360; i++) {
      u = i / 360 * 2 * Math.PI;
      inf.push([c[2][0] + r * 1.5 * Math.sin(u), c[2][1] + r * 0.75 * Math.sin(2 * u)]); cir.push([c[3][0] + r * Math.cos(u), c[3][1] + r * Math.sin(u)]);
    }
    return [{id: 'tri', name: 'треугольник', pts: tri, sharp: true}, {id: 'sq', name: 'квадрат', pts: sq, sharp: true},
      {id: 'inf', name: 'восьмёрка', pts: inf, sharp: false}, {id: 'cir', name: 'круг', pts: cir, sharp: false}];
  }
  // A hand that goes round the given figures one after another (`laps` rounds of each, a straight crossing to the
  // next) and starts over: {dur ms, at(ms, out) -> the hand's place, a closed route}. o.speed px/s.
  // o.style 'rails': the outline exactly, one speed everywhere, the corners turned in no time (no hand does that - the
  //   hardest case for a predictor). 'hand': the corners cut by a small curve, the speed falls where the path bends
  //   (the two-thirds power law of hand movement: speed ~ radius of the bend ^ 1/3), gathers and drops no faster than
  //   in about 0.12 s, and the hand trembles a pixel or two across its path.
  function scriptedHand(figs, o) {
    o = o || {};
    var v0 = (o.speed || 800) / 1000, hand = o.style === 'hand', laps = o.laps || 2, key = [], i, k;
    figs.forEach(function (f) {
      var pts = f.pts, n = pts.length, loop = [];
      if (f.sharp && hand) {
        for (i = 0; i < n; i++) {          // a corner: a short curve from 7 px before it to 7 px after it
          var a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], la = hyp(b[0] - a[0], b[1] - a[1]), lc = hyp(c[0] - b[0], c[1] - b[1]);
          var p0 = [b[0] + (a[0] - b[0]) * 7 / la, b[1] + (a[1] - b[1]) * 7 / la], p1 = [b[0] + (c[0] - b[0]) * 7 / lc, b[1] + (c[1] - b[1]) * 7 / lc];
          for (k = 0; k <= 8; k++) { var u = k / 8, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u; loop.push([p0[0] * w0 + b[0] * w1 + p1[0] * w2, p0[1] * w0 + b[1] * w1 + p1[1] * w2]); }
        }
      } else loop = pts;
      for (k = 0; k < laps; k++) for (i = 0; i < loop.length; i++) key.push(loop[i]);
      key.push(loop[0]);
    });
    // the route in points 1 px apart (closed: after the last comes the first)
    var X = [], Y = [], m = key.length, left = 0;
    for (i = 0; i < m; i++) {
      var q0 = key[i], q1 = key[(i + 1) % m], d = hyp(q1[0] - q0[0], q1[1] - q0[1]), s = left;
      for (; s < d; s += 1) { X.push(q0[0] + (q1[0] - q0[0]) * s / d); Y.push(q0[1] + (q1[1] - q0[1]) * s / d); }
      left = s - d;
    }
    var N = X.length, v = [], t = [0], W = 6, acc = v0 / 120, at = function (j) { return ((j % N) + N) % N; };
    for (i = 0; i < N; i++) {
      if (!hand) { v.push(v0); continue; }
      var h1 = Math.atan2(Y[i] - Y[at(i - W)], X[i] - X[at(i - W)]), h2 = Math.atan2(Y[at(i + W)] - Y[i], X[at(i + W)] - X[i]);
      var bend = Math.abs(wrap(h2 - h1)) / W, rad = bend > 1e-6 ? 1 / bend : 1e6;
      v.push(v0 * Math.max(0.12, Math.min(1, Math.pow(rad / (o.rref || 150), 1 / 3))));
    }
    if (hand) for (k = 0; k < 2; k++) {       // the speed gathers and drops gradually: forward, then back, twice round
      for (i = 0; i < N; i++) v[i] = Math.min(v[i], Math.sqrt(v[at(i - 1)] * v[at(i - 1)] + 2 * acc));
      for (i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[at(i + 1)] * v[at(i + 1)] + 2 * acc));
    }
    for (i = 0; i < N; i++) t.push(t[i] + 2 * hyp(X[at(i + 1)] - X[i], Y[at(i + 1)] - Y[i]) / (v[i] + v[at(i + 1)]));
    var dur = t[N];
    return {dur: dur, length: N, at: function (ms, out) {
      var u = ((ms % dur) + dur) % dur, lo = 0, hi = N;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (t[mid] <= u) lo = mid; else hi = mid; }
      var j = at(lo + 1), f = (u - t[lo]) / (t[lo + 1] - t[lo] || 1), dx = X[j] - X[lo], dy = Y[j] - Y[lo], dl = hyp(dx, dy) || 1, sh = 0;
      if (hand) sh = 1.2 * Math.sin(0.0521 * ms) + 0.7 * Math.sin(0.0321 * ms + 1.3);
      out.x = X[lo] + dx * f - dy / dl * sh; out.y = Y[lo] + dy * f + dx / dl * sh; return out;
    }};
  }

  // mulberry and gameStep: for the page's live mode, which feeds a candidate the same imitated game delivery in real time
  root.PointerBench = {evaluate: evaluate, candidates: CANDS, Truth: Truth, tune: tune, params: tune(), mulberry: mulberry, gameStep: gameStep,
    figures4: figures4, scriptedHand: scriptedHand};
}(typeof window !== 'undefined' ? window : this));
