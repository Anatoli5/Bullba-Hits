/* Bullba Replays' cost run (23.12.2026, BACKLOG 244): what each part of the player costs, measured in the game itself -
   Settings > Load > Measure. The same moment of the battle is played once a phase, each time with one part left out, and
   the page's own frames, the graphics card's time and the GAME's frames (counted by the mod: cost_run.py) are compared.
   Here is what needs no page: the phases, the clock that walks through them, the GPU timers, the figures, the table and
   its one sentence; tests/test_cost_run.cjs runs it in node. playback.js hands in the scene (its "cost run" part).
   BullbaCostRun.Run(o) -> a run; o:
     gl, ext    the WebGL2 context and EXT_disjoint_timer_query_webgl2 (null: no GPU times)
     clock()    ms; later(fn, ms)
     apply(p)   the scene set for a phase (null: everything as it was); rewind() the same moment and camera again
     restore()  the player as it stood before the run
     facts()    { w, h, tris, calls, vehicles } of the last drawn frame
     show(i, p) a phase began; send(msg) to the mod; done(rows, why) once: the rows, or null and why it stopped
   run.start(); every page frame run.frame(now, gap) -> what to do with this frame: 'draw' | 'clear' (one plain colour
   over the whole canvas) | 'dot' (a 32 px element changed, no drawing) | 'none' (nothing at all); inside a drawn frame
   run.part('shadows'), run.part('view'), run.part(null) at its end; run.stop(why). */
(function (root) {
  'use strict';
  // hide: the layers left out; scale: of the canvas's sides; way: what the frames do instead of drawing the scene
  var PHASES = [
    { id: 'now', name: 'as set now' },
    { id: 'shadows', name: 'no shadows', shadows: false },
    { id: 'vehicles', name: 'no vehicles', hide: ['vehicles'] },
    { id: 'plants', name: 'no trees, bushes', hide: ['trees', 'bushes'] },
    { id: 'map', name: 'no objects, ground', hide: ['visual', 'objects', 'terrain'] },
    { id: 'half', name: '3D at 50 %', scale: 0.5 },
    { id: 'plain', name: 'plain colour only', way: 'clear' },
    { id: 'dot', name: 'small change only', way: 'dot' },
    { id: 'second', name: '30 pictures/s', way: 'second' },
    { id: 'still', name: 'nothing changes', way: 'none' },
    { id: 'again', name: 'as set now, again' }];
  // ms: a phase's start not counted, its measured time; a page frame of STALL ms and longer while settling (shaders built
  // for the new set of lights) starts the settling again, SETTLE_MAX at most; GPU answers waited for DRAIN at most
  var SETTLE = 700, MEASURE = 2000, STALL = 150, SETTLE_MAX = 4000, DRAIN = 4000, MAX_QUERIES = 240;
  // the battle time one phase plays, with a margin (s)
  var SPAN = (SETTLE + MEASURE) / 1000 + 0.8;
  // a difference of the game's frame time under this share of it is never called one, however alike the two "as now" are
  var NOISE_MIN = 0.03;

  // the page's own quantile (playback.js quant), the mod's too (cost_run.py quant); null of nothing
  function quant(a, q) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function r2(v) { return v == null || !isFinite(v) ? null : Math.round(v * 100) / 100; }

  function Run(o) {
    this.o = o; this.at = -1; this.state = 'idle'; this.rows = []; this.waiting = []; this.queries = []; this.fences = [];
    this.openQuery = null; this.c0 = null; this.polling = false; this.restored = false;
  }
  var P = Run.prototype;
  P.start = function () { this.enter(0); };
  P.enter = function (i) {
    this.at = i; this.phase = PHASES[i]; this.state = 'settle'; this.since = null; this.n = 0; this.rec = null;
    this.o.apply(this.phase); this.o.show(i, this.phase);
  };
  P.frame = function (now, gap) {
    if (this.state === 'over' || this.state === 'idle') return 'draw';
    this.collect(now);
    if (this.state === 'drain') { if (!this.waiting.length) this.finish(this.rows, null); return 'draw'; }
    if (this.state === 'settle') {
      if (this.since === null) { this.since = this.first = now; this.o.rewind(); }
      else if (gap >= STALL && now - this.first < SETTLE_MAX) { this.since = now; this.o.rewind(); }
      else if (now - this.since >= SETTLE) {
        this.state = 'measure';
        this.rec = { phase: this.at, from: now, gaps: [], js: [], step: [], shadows: [], view: [], done: [], drawn: 0, left: 0 };
        this.o.send({ step: 'begin', phase: this.at });
      }
    } else {
      this.rec.gaps.push(gap);
      if (now - this.rec.from >= MEASURE) {
        this.o.send({ step: 'end', phase: this.at });
        this.rec.ended = now; this.rec.facts = this.o.facts(); this.waiting.push(this.rec);
        if (this.at + 1 < PHASES.length) this.enter(this.at + 1);
        else { this.state = 'drain'; this.rec = null; this.back(); return 'draw'; }
      }
    }
    this.n++;
    var way = this.phase.way || 'draw';
    if (way === 'second') return this.n % 2 ? 'draw' : 'none';
    // the scene drawn twice first: the picture that then stands still is the scene, not the phase before
    if (way === 'dot' || way === 'none') return this.n <= 2 ? 'draw' : way;
    return way;
  };
  // the parts of one drawn frame, each in a GPU query of its own (two in a row: queries of this kind cannot nest)
  P.part = function (name) {
    var gl = this.o.gl, ext = this.o.ext, c = this.o.clock(), rec = this.state === 'measure' ? this.rec : null, q;
    if (this.openQuery) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.queries.push(this.openQuery); this.openQuery = null; }
    if (!rec) { this.c0 = null; return; }
    if (this.c0 === null) { this.c0 = c; this.stepMs = 0; }
    if (name === 'view') this.stepMs = c - this.c0;
    if (name) {
      if (ext && this.queries.length < MAX_QUERIES) {
        q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        this.openQuery = { q: q, rec: rec, name: name }; rec.left++;
      }
      return;
    }
    rec.js.push(c - this.c0); rec.step.push(this.stepMs); rec.drawn++; this.c0 = null;
    q = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (q) { this.fences.push({ s: q, rec: rec, at: c }); rec.left++; this.poll(); }
  };
  // the fences looked at every few ms (never waited for), the oldest first: from a frame's submission to its finish
  P.poll = function () {
    var self = this;
    if (this.polling || !this.fences.length) return;
    this.polling = true;
    this.o.later(function () { self.polling = false; self.finished(); self.poll(); }, 2);
  };
  P.finished = function () {
    var gl = this.o.gl;
    while (this.fences.length && gl.getSyncParameter(this.fences[0].s, gl.SYNC_STATUS) === gl.SIGNALED) {
      var f = this.fences.shift(); f.rec.done.push(this.o.clock() - f.at); f.rec.left--; gl.deleteSync(f.s);
    }
  };
  P.collect = function (now) {
    var gl = this.o.gl, ext = this.o.ext, self = this;
    this.finished();
    if (this.queries.length) {
      var broken = gl.getParameter(ext.GPU_DISJOINT_EXT);   // the card's clock jumped: what is out is worth nothing
      this.queries = this.queries.filter(function (x) {
        if (!broken && !gl.getQueryParameter(x.q, gl.QUERY_RESULT_AVAILABLE)) return true;
        if (!broken) x.rec[x.name].push(gl.getQueryParameter(x.q, gl.QUERY_RESULT) / 1e6);
        x.rec.left--; gl.deleteQuery(x.q); return false;
      });
    }
    while (this.waiting.length && (!this.waiting[0].left || now - this.waiting[0].ended >= DRAIN)) {
      var row = figures(this.waiting.shift()); this.rows.push(row);
      self.o.send(Object.assign({ step: 'row', last: row.phase === PHASES.length - 1 }, row));
    }
  };
  P.back = function () { if (!this.restored) { this.restored = true; this.o.restore(); } };
  P.finish = function (rows, why) {
    if (this.state === 'over') return;
    var gl = this.o.gl, ext = this.o.ext;
    this.state = 'over';
    if (this.openQuery) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.queries.push(this.openQuery); this.openQuery = null; }
    this.queries.forEach(function (x) { gl.deleteQuery(x.q); }); this.fences.forEach(function (f) { gl.deleteSync(f.s); });
    this.queries = []; this.fences = [];
    try { this.back(); } finally { this.o.done(rows, why); }
  };
  P.stop = function (why) {
    if (this.state === 'over') return;
    this.o.send({ step: 'stop', why: why });
    this.finish(null, why);
  };

  // one phase's figures, flat (they go to the mod's log line as they are). GPU times are MEANS: a shadow map is redrawn
  // in some frames only, a median would show its cost as none; gpuFrame: per page frame, drawn or not
  function figures(rec) {
    var p = PHASES[rec.phase], f = rec.facts || {}, n = rec.gaps.length, sum = rec.gaps.reduce(function (a, b) { return a + b; }, 0),
      sh = mean(rec.shadows), vi = mean(rec.view), drawn = rec.drawn > 0, share = n ? Math.min(1, rec.drawn / n) : 0;
    return { phase: rec.phase, name: p.name, pageFps: r2(sum ? 1000 * n / sum : null), pageP50: r2(quant(rec.gaps, 0.5)), pageP95: r2(quant(rec.gaps, 0.95)),
      pageMax: r2(quant(rec.gaps, 1)), pics: r2(sum ? 1000 * rec.drawn / sum : null), gpuShadows: r2(sh), gpuView: r2(vi),
      gpuFrame: vi != null ? r2(((sh || 0) + vi) * share) : !drawn ? 0 : null, doneP50: r2(quant(rec.done, 0.5)), doneP95: r2(quant(rec.done, 0.95)),
      jsP50: r2(quant(rec.js, 0.5)), jsP95: r2(quant(rec.js, 0.95)), stepP50: r2(quant(rec.step, 0.5)), stepP95: r2(quant(rec.step, 0.95)),
      w: f.w || 0, h: f.h || 0, tris: drawn && p.way !== 'clear' ? f.tris || 0 : 0, calls: drawn && p.way !== 'clear' ? f.calls || 0 : 0, vehicles: f.vehicles || 0 };
  }

  // the values compared: the game's frame time (its median, ms) where the mod's figures are there, else the GPU's time a
  // page frame. `games`: { phase index: { fps, p50, p95, longest } } or null
  function measured(rows, games) {
    var game = !!(games && games[0] && games[0].p50 > 0);
    return { game: game, of: function (i) {
      if (game) return games[i] && games[i].p50 > 0 ? games[i].p50 : null;
      var r = rows.filter(function (x) { return x.phase === i; })[0]; return r && r.gpuFrame != null ? r.gpuFrame : null;
    } };
  }
  // "as now" is the mean of the first and the last phase; their difference is the noise
  function base(m) {
    var a = m.of(0), b = m.of(PHASES.length - 1);
    if (a == null) return null;
    if (b == null) b = a;
    return { now: (a + b) / 2, noise: Math.abs(a - b) };
  }
  function pct(v) { v = Math.round(v); return (v < 0 ? '−' + -v : v) + ' %'; }
  function index(id) { for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === id) return i; return -1; }
  // what the game's frame time says: nothing changing against now = all the player costs the game; a plain new picture of
  // full size against nothing changing = the hand-over; the rest is the drawing of the scene. '' without the game's figures
  function conclusion(rows, games) {
    var m = measured(rows, games), b = base(m), still = m.of(index('still')), plain = m.of(index('plain'));
    if (!m.game || !b || still == null || plain == null) return '';
    var noise = Math.max(b.noise, NOISE_MIN * b.now), all = b.now - still, hand, k = 100 / b.now;
    if (all <= noise) return 'There is no clear difference: with nothing new to show the game\'s frame time stays the same within the noise (' + pct(noise * k) + ').';
    hand = Math.max(0, Math.min(all, plain - still));
    function part(v) { return v <= noise ? 'less than ' + pct(Math.ceil(noise * k)) : 'about ' + pct(v * k); }
    return 'Handing the picture to the game costs ' + part(hand) + ' of the game\'s frame time; drawing the scene ' + part(all - hand) + '.';
  }
  function n1(v) { return v == null ? '-' : v.toFixed(1); }
  function pair(a, b, d) { return a == null ? '-' : a.toFixed(d) + ' / ' + b.toFixed(d); }
  // the table as words: { head: [[text, tooltip]...], rows: [[cell...]...], note }
  function table(rows, games) {
    var m = measured(rows, games), b = base(m), last = PHASES.length - 1;
    var head = [['measured with', 'Measured with\nWhat was left out while this row was measured, the rest as set now.\n• each row plays the same 2 seconds of the battle\n• 3D at 50 %: half the width and height\n• plain colour only: a new picture of full size with nothing drawn in it\n• small change only: the picture stands, a 32 px square changes\n• nothing changes: the page shows no new picture at all'],
      ['game fps', 'Game fps\nHow many frames a second the game itself drew: what you see.\n• - : not in the game, or the game did not answer'],
      ['page / pictures', 'Page / pictures\nHow many frames a second the page ran, and how many new pictures of the scene it drew in them.'],
      ['GPU ms', 'GPU ms\nThe graphics card\'s time for one picture: shadow maps + the view, on average.\n• taken by the card\'s own clock: when the card is full, the game\'s work in between may be counted in'],
      ['finished after', 'Finished after\nFrom the page handing a picture to the graphics card until the card finished it, median / 95th in ms.\n• much longer than the GPU ms: the card is full and pictures wait\n• read every few ms, so small figures are rough'],
      ['JS ms', 'JS ms\nThe page\'s own time for one picture, median.'],
      m.game ? ['costs, % of game frame time', 'Costs\nHow much shorter the game\'s frame time (its median) got without this part, in percent of the present.\n• the last row: the difference between the two measurements as set now - anything smaller is noise']
        : ['costs, % of GPU time', 'Costs\nHow much less the graphics card worked without this part, in percent of the present.\n• the last row: the difference between the two measurements as set now - anything smaller is noise']];
    return { head: head, note: conclusion(rows, games), rows: rows.map(function (r) {
      var g = games && games[r.phase], v = m.of(r.phase), cost = '-';
      if (b && b.now > 0 && v != null) cost = r.phase === 0 ? '' : r.phase === last ? '± ' + pct(100 * b.noise / b.now) : pct(100 * (b.now - v) / b.now);
      return [r.name, g ? n1(g.fps) : '-', r.pageFps == null ? '-' : Math.round(r.pageFps) + ' / ' + Math.round(r.pics),
        r.gpuView == null ? '-' : n1(r.gpuShadows || 0) + ' + ' + n1(r.gpuView), pair(r.doneP50, r.doneP95, 0), n1(r.jsP50), cost];
    }) };
  }

  var api = { PHASES: PHASES, SETTLE: SETTLE, MEASURE: MEASURE, STALL: STALL, SETTLE_MAX: SETTLE_MAX, DRAIN: DRAIN, SPAN: SPAN, Run: Run, quant: quant, figures: figures, conclusion: conclusion, table: table };
  root.BullbaCostRun = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
