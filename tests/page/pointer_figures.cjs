// Pointer bench (NOTEBOOK S1): a SCRIPTED hand goes round the four figures of the page's BY EYE screen (triangle, square,
// figure-eight, circle) and every candidate is held against it (the user 26.11: leading the cursor by hand along the
// lines is tiring; the corners of the triangle and the square show what a sharp change of path does).
// Two hands (PointerBench.scriptedHand): 'rails' - the outline exactly, one speed, corners turned in no time;
// 'hand' - corners cut, slower where the path bends, a small tremble. The game's feed is imitated as everywhere else.
// Per figure and candidate:
//   off   px  - the furthest the drawn cursor got from the hand's path (at a corner: how far it flew past it)
//   even  %   - jerking of the steps, the worst 5 % of frames (the candidate's own delay taken out)
//   tears     - frames whose step is longer than the hand's step by more than 5 px and by more than half of it: a gap
//               in the trail of dots; per 10 s of motion, and the largest excess in px
//   back      - frames where the cursor went more than 3 px AGAINST the hand's direction; per 10 s
// By hand:  node tests/page/pointer_figures.cjs [speed px/s = 800] [delays = 0,17] [ids, the kept ones by default; named ids may be rejected ones] [why = rs12]
// `why`: for that candidate, what the feed did just before each of its tears.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..', '..');
const box = { performance: { now: () => 0 }, setTimeout }; vm.createContext(box);
['web/frame.js', 'tests/page/pointer_bench.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box, { filename: f }));
const B = box.PointerBench;
const speed = +(process.argv[2] || 800), delays = (process.argv[3] || '0,17').split(',').map(Number);
const ids = process.argv[4] && process.argv[4] !== 'all' ? process.argv[4].split(',') : null, why = process.argv[5] || 'rs12';
const SECONDS = 30, R = 180, figs = B.figures4([[300, 300], [300, 300], [400, 300], [300, 300]], R);
const hyp = Math.hypot, r1 = (v) => Math.round(v * 10) / 10, pad = (s, n) => String(s).padEnd(n), lpad = (s, n) => String(s).padStart(n);

function trace(hand) {
  const raw = {t: [], x: [], y: [], a: []}, frames = [], p = {x: 0, y: 0}, ms = SECONDS * 1000; let px = NaN, py = NaN;
  for (let t = 0; t <= ms; t++) { hand.at(t, p); const x = Math.round(p.x), y = Math.round(p.y); if (x === px && y === py) continue; px = x; py = y; raw.t.push(t); raw.x.push(x); raw.y.push(y); raw.a.push(t); }
  for (let T = 3.1; T <= ms; T += 1000 / 60) frames.push(T);
  return {raw, frames, breaks: [], end: ms};
}
// one figure, one hand, one delay: a row of figures per candidate
function run(fig, style, delay) {
  const tr = trace(B.scriptedHand([fig], {speed, style, laps: 1, rref: R})), res = B.evaluate(tr, {feed: 'game', delay, seed: 1, keep: true, all: !!ids});
  const truth = new B.Truth(tr.raw), ev = res.ev, a = {x: 0, y: 0}, b = {x: 0, y: 0}, secs = ev.seen.length / 60, out = {};
  res.rows.forEach((row, c) => {
    const L = row.lag || 0, tears = []; let back = 0, worst = 0;
    for (let i = 1; i < ev.seen.length; i++) {
      if (ev.off[c][i] > worst) worst = ev.off[c][i];
      if (!ev.link[i]) continue;
      truth.at(ev.seen[i] - L, a); truth.at(ev.seen[i - 1] - L, b);
      const hx = a.x - b.x, hy = a.y - b.y, h = hyp(hx, hy), sx = ev.outs[i][c].x - ev.outs[i - 1][c].x, sy = ev.outs[i][c].y - ev.outs[i - 1][c].y, s = hyp(sx, sy);
      if (s - h > Math.max(5, 0.5 * h)) tears.push({i, more: s - h});
      if (h > 1 && (sx * hx + sy * hy) / h < -3) back++;
    }
    out[row.id] = {lag: row.lag, off: r1(worst), even: row.even[1], tears: r1(tears.length / secs * 10), tearMax: r1(tears.reduce((m, t) => Math.max(m, t.more), 0)), back: r1(back / secs * 10), list: tears};
  });
  return {rows: out, ev, delay, feedNote: res.feed};
}

const order = B.candidates.filter((c) => (ids ? ids.includes(c.id) : !c.out) && (!c.needs || c.needs())).map((c) => c.id);
console.log('Scripted hand, ' + speed + ' px/s, figures of size ' + R + ' px, ' + SECONDS + ' s each, the game feed imitated (seed 1), exact time stamps.');
console.log('Per figure: off = the furthest from the hand\'s path, px | even = jerking, worst 5 % of frames, % | tears per 10 s (largest, px) | back steps per 10 s');
const kept = {};
for (const style of ['rails', 'hand']) for (const delay of delays) {
  const runs = figs.map((f) => run(f, style, delay)); kept[style + delay] = runs;
  console.log('\n== ' + (style === 'rails' ? 'as on rails' : 'hand-like') + ', frame to screen ' + delay + ' ms ==');
  console.log(pad(' #  mode', 14) + lpad('lag', 6) + figs.map((f) => '  | ' + pad(f.id + ': off  even  tears      back', 34)).join(''));
  order.forEach((id) => {
    const no = B.candidates.find((c) => c.id === id).no, lag = runs.map((r) => r.rows[id].lag).sort((x, y) => x - y)[1];
    console.log(pad(lpad(no, 2) + '  ' + id, 14) + lpad(lag, 6) + runs.map((r) => { const v = r.rows[id];
      return '  | ' + lpad(v.off, 9) + lpad(v.even, 6) + lpad(v.tears, 6) + ' ' + pad('(' + v.tearMax + ')', 8) + lpad(v.back, 5) + '    '; }).join(''));
  });
}

// What the feed did just before each tear of one candidate: the interval between the two newest samples the frame had.
if (order.includes(why)) {
  console.log('\n== why `' + why + '` tears: the feed just before each tear (hand-like and rails, delay ' + delays[0] + ') ==');
  for (const style of ['rails', 'hand']) {
    let n = 0, afterGap = 0, gaps = 0, gapsTorn = 0; const ivs = [];
    kept[style + delays[0]].forEach((r) => {
      const f = r.ev.feed, torn = new Set();
      r.rows[why].list.forEach((tear) => {
        const T = r.ev.seen[tear.i] - r.delay; let k = 0; while (k < f.t.length && f.avail[k] <= T) k++;
        const iv = k >= 2 ? f.t[k - 1] - f.t[k - 2] : 0; n++; ivs.push(Math.round(iv)); if (iv >= 25) { afterGap++; torn.add(k - 1); }
      });
      for (let k = 1; k < f.t.length; k++) if (f.t[k] - f.t[k - 1] >= 25 && f.t[k] - f.t[k - 1] < 100) { gaps++; if (torn.has(k)) gapsTorn++; }
    });
    ivs.sort((x, y) => x - y);
    console.log(style + ': tears ' + n + ', of them right after a feed interval of 25 ms or more: ' + afterGap + '; such intervals in the feed: ' + gaps + ', followed by a tear: ' + gapsTorn +
      '; the intervals before the tears, ms: ' + ivs.join(' '));
  }
}
