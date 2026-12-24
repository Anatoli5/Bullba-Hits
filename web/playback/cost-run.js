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
   over the whole canvas) | 'dot', 'half', 'strips' (elements over the standing scene changed, no drawing: areas) | 'none'
   (nothing at all); inside a drawn frame
   run.part('shadows'), run.part('view'), run.part(null) at its end; run.stop(why).
   Two more, for the page in the game (23.12): picks - which page frames draw the scene when fewer pictures a second are
   chosen (Settings > Load), and Live - the running figures of the cost readout, a span every BEAT ms:
   BullbaCostRun.Live(o) -> live; o: id() a new run's word, send(msg) to the mod (its step 'live', cost_run.py), later(fn, ms),
   facts() the view's figures at the span's end, read() -> Promise of the mod's answer { run, n, game }, show(game or null).
   Every page frame live.frame(now, gap, on); live.drew() a picture drawn; live.moved(ms) an interval of the pointer's
   samples in a drag; live.stop(why). */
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
    { id: 'halfplain', name: 'plain colour, half the area', way: 'half' },
    { id: 'strips', name: 'two thin strips', way: 'strips' },
    { id: 'dot', name: 'small change only', way: 'dot' },
    { id: 'second', name: '30 pictures/s', way: 'second' },
    { id: 'still', name: 'nothing changes', way: 'none' },
    { id: 'again', name: 'as set now, again' }];
  // ms: a phase's start not counted, its measured time; a page frame of STALL ms and longer while settling (shaders built
  // for the new set of lights) starts the settling again, SETTLE_MAX at most; GPU answers waited for DRAIN at most
  var SETTLE = 700, MEASURE = 2000, STALL = 150, SETTLE_MAX = 4000, DRAIN = 4000, MAX_QUERIES = 240;
  // the battle time one phase plays, with a margin (s)
  var SPAN = (SETTLE + MEASURE) / 1000 + 0.8;

  // the page's own quantile (playback.js quant), the mod's too (cost_run.py quant); null of nothing
  function quant(a, q) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function r2(v) { return v == null || !isFinite(v) ? null : Math.round(v * 100) / 100; }

  // the parts of a w x h page that change while the scene stands, each [left, top, width, height]: a 32 px square, the lower
  // half, or 8 px along the top edge and 8 px along the bottom one - little changed, but the box round both is the whole page
  var DOT = 32, STRIP = 8;
  function areas(way, w, h) {
    if (way === 'dot') return [[0, 0, DOT, DOT]];
    if (way === 'half') { var top = Math.floor(h / 2); return [[0, top, w, h - top]]; }
    if (way === 'strips') return [[0, 0, w, STRIP], [0, h - STRIP, w, STRIP]];
    return [];
  }
  // which view the figures are of, in cost_run.py's words (view_words)
  function viewWords(full, fresh) { return !full ? 'window' : fresh ? 'full screen new view' : 'full screen'; }

  // whether page frame `n` (counted one by one) draws the scene at `rate` pictures a second of the browser's 60: evenly, 40 =
  // two of three, 30 = every second one. A page frame that itself took as long as a picture may (gap, ms) always does
  function picks(n, rate, gap) {
    return !(rate < 60) || gap >= 1000 / rate - 1 || Math.floor((n + 1) * rate / 60) > Math.floor(n * rate / 60);
  }

  // BEAT: ms a span; READ: the mod's file looked at so long after a span was sent
  var BEAT = 3000, READ = 1000;
  function Live(o) { this.o = o; this.run = null; }
  Live.prototype.frame = function (now, gap, on) {
    if (!on) { this.stop('the readout rests'); return; }
    if (this.run === null) { this.run = this.o.id(); this.n = 0; this.o.send({ step: 'live', run: this.run, n: 0 }); this.open(now); return; }
    this.gaps.push(gap);
    if (now - this.since < BEAT) return;
    var self = this, run = this.run, sum = this.gaps.reduce(function (a, b) { return a + b; }, 0);
    this.n++;
    this.o.send(Object.assign({ step: 'live', run: run, n: this.n, pageFps: r2(1000 * this.gaps.length / sum), pics: r2(1000 * this.drawn / sum),
      moves: this.moves.length, moveP50: r2(quant(this.moves, 0.5)), moveP95: r2(quant(this.moves, 0.95)), moveMax: r2(quant(this.moves, 1)) }, this.o.facts()));
    this.open(now);
    this.o.later(function () {
      if (self.run !== run) return;
      // an answer to one of the last two spans; an older one: the mod is behind or silent
      function told(v) { if (self.run === run) self.o.show(v && v.run === run && self.n - v.n < 2 ? v.game : null); }
      self.o.read().then(told, function () { told(null); });
    }, READ);
  };
  Live.prototype.open = function (now) { this.since = now; this.gaps = []; this.moves = []; this.drawn = 0; };
  Live.prototype.drew = function () { if (this.run !== null) this.drawn++; };
  Live.prototype.moved = function (ms) { if (this.run !== null) this.moves.push(ms); };
  Live.prototype.stop = function (why) {
    if (this.run === null) return;
    this.o.send({ step: 'stop', run: this.run, why: why }); this.run = null; this.o.show(null);
  };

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
    if (way !== 'draw' && way !== 'clear') return this.n <= 2 ? 'draw' : way;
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
  // the sentence under the table: the game's frame times side by side, no word of why. '' without the game's figures
  var TOLD = [['plain', 'with a plain colour alone'], ['halfplain', 'with its lower half changing'], ['strips', 'with two thin strips changing'], ['still', 'with nothing changing']];
  function conclusion(rows, games) {
    var m = measured(rows, games), b = base(m);
    if (!m.game || !b) return '';
    var said = TOLD.map(function (x) { var v = m.of(index(x[0])); return v == null ? '' : ', ' + v.toFixed(1) + ' ms ' + x[1]; }).join('');
    return 'The game\u2019s frame time (median): ' + b.now.toFixed(1) + ' ms as set now' + said + '. The two measurements as set now differ by ' + b.noise.toFixed(1) + ' ms.';
  }
  function n1(v) { return v == null ? '-' : v.toFixed(1); }
  function pair(a, b, d) { return a == null ? '-' : a.toFixed(d) + ' / ' + b.toFixed(d); }
  // the table as words: { head: [[text, tooltip]...], rows: [[cell...]...], note }
  function table(rows, games) {
    var m = measured(rows, games), b = base(m), last = PHASES.length - 1;
    var head = [['measured with', 'Measured with\nWhat was left out while this row was measured, the rest as set now.\n• each row plays the same 2 seconds of the battle\n• 3D at 50 %: half the width and height\n• plain colour only: a new picture of full size with nothing drawn in it\n• plain colour, half the area: the picture stands, its lower half changes colour\n• two thin strips: the picture stands, 8 px along the top edge and 8 px along the bottom edge change\n• small change only: the picture stands, a 32 px square changes\n• nothing changes: the page shows no new picture at all'],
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

  var api = { PHASES: PHASES, SETTLE: SETTLE, MEASURE: MEASURE, STALL: STALL, SETTLE_MAX: SETTLE_MAX, DRAIN: DRAIN, SPAN: SPAN, BEAT: BEAT, READ: READ, picks: picks, areas: areas, viewWords: viewWords, Live: Live, Run: Run, quant: quant, figures: figures, conclusion: conclusion, table: table };
  root.BullbaCostRun = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
