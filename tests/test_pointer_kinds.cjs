// Settings "Mouse smoothing" (27.11): the drag's pointer modes of web/frame.js (BullbaFrame.pointer(kind)) on a synthetic
// feed - samples every 16 ms of a steady straight move, frames every 16.667 ms. Checked per kind:
// - a steady move gives frame steps equal within a small tolerance, and the expected delay (32/33 about 12 ms, 34/35
//   about 5 ms; 3 - Track - its learnt lag; off - the newest sample's age);
// - a 60 ms gap in the feed does not freeze 32-35 (the pointer keeps moving through it), and after 100 ms without a sample
//   they rest on the newest one;
// - out.more goes false once the motion is over; flush gives the newest sample;
// - the factory's kinds, an unknown kind ('current'), and which kinds drive the drag straight (pointerDirect).
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const box = { performance: { now: () => 0 }, setTimeout };
vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'frame.js'), 'utf8'), box, { filename: 'frame.js' });
const F = box.BullbaFrame;
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const near = (a, b, tol) => Math.abs(a - b) <= tol;

ok(Array.isArray(F.pointerKinds) && F.pointerKinds.join() === 'current,off,3,32,33,34,35', 'the kinds in the setting\'s order', F.pointerKinds);
ok(F.smoothing === 'current', 'the default choice is current');
ok(F.pointer('current') instanceof F.Track && F.pointer('3') instanceof F.Track && F.pointer('nonsense') instanceof F.Track, 'current, 3 and an unknown kind are Track');
ok(!F.pointerDirect('current') && !F.pointerDirect('nonsense') && ['off', '3', '32', '33', '34', '35'].every((k) => F.pointerDirect(k)), 'only current eases the drag on top');

const V = 0.8;   // px/ms: 800 px/s to the right
// A run: samples every `every` ms from t = 0 while t < `until` (x = V t), skipping (gapFrom, gapTo); frames every 16.667 ms
// from 3.1 ms to `end`. Each frame: the pointer's x, whether it has more, and the hand's x at that moment.
function run(kind, o) {
  const p = F.pointer(kind), out = { x: 0, y: 0, more: false }, rows = [];
  const every = o.every || 16, until = o.until, end = o.end;
  let next = every;
  p.start({ timeStamp: 0 }, 0, 0);
  for (let T = 3.1; T <= end; T += 1000 / 60) {
    while (next <= T - 2 && next < until) { if (!(o.gapFrom !== undefined && next > o.gapFrom && next < o.gapTo)) p.push(next, Math.round(V * next), 0); next += every; }
    p.at(T, out);
    rows.push({ T, x: out.x, more: out.more });
  }
  return { p, rows };
}
function delayOf(rows, from, to) {   // the median of (hand x - pointer x) / V over frames in [from, to]
  const d = rows.filter((r) => r.T >= from && r.T <= to).map((r) => (V * r.T - r.x) / V).sort((a, b) => a - b);
  return d[d.length >> 1];
}
function stepsOf(rows, from, to) { const s = []; for (let i = 1; i < rows.length; i++) if (rows[i].T >= from && rows[i].T <= to) s.push(rows[i].x - rows[i - 1].x); return s; }

const expect = { off: [0, 20], 3: [10, 35], 32: [12, 12], 33: [12, 12], 34: [5, 5], 35: [5, 5] };
for (const kind of ['off', '3', '32', '33', '34', '35']) {
  // a steady straight move for one second, then the hand stops
  const { p, rows } = run(kind, { until: 1000, end: 1400 });
  const d = delayOf(rows, 300, 950), [lo, hi] = expect[kind];
  ok(d >= lo - 1.5 && d <= hi + 1.5, kind + ': the delay of a steady move', { d, lo, hi });
  if (kind !== 'off') {
    const s = stepsOf(rows, 300, 950), mean = s.reduce((a, b) => a + b, 0) / s.length;
    ok(near(mean, V * 1000 / 60, 0.5) && s.every((v) => near(v, mean, 1.6)), kind + ': steps of a steady move equal', { mean, min: Math.min(...s), max: Math.max(...s) });
  }
  const last = rows[rows.length - 1], lastX = Math.round(V * 992);
  ok(!last.more, kind + ': out.more false once the motion is over', last);
  ok(near(last.x, lastX, 0.01), kind + ': at rest on the newest sample', { x: last.x, lastX });
  const f = p.flush({ x: 0, y: 0, more: true });
  ok(f.x === lastX && f.more === false, kind + ': flush gives the newest sample', f);
}
// a 60 ms gap in the feed (no samples from 500 to 560 ms): 32-35 keep moving through it
for (const kind of ['32', '33', '34', '35']) {
  const { rows } = run(kind, { until: 1000, end: 1400, gapFrom: 500, gapTo: 560 });
  const inGap = rows.filter((r) => r.T > 505 && r.T < 575);
  let frozen = 0; for (let i = 1; i < inGap.length; i++) if (inGap[i].x - inGap[i - 1].x < 1) frozen++;
  ok(inGap.length >= 3 && frozen === 0, kind + ': a 60 ms gap does not freeze the pointer', inGap.map((r) => +r.x.toFixed(1)));
  ok(inGap.every((r) => r.more), kind + ': out.more stays true through the gap');
}
// after 100 ms without a sample: at rest on the newest sample, and no more
for (const kind of ['32', '33', '34', '35']) {
  const { rows } = run(kind, { until: 400, end: 900 });
  // the soft ones (33, 35) spread the return from the carried place over their 40 ms as well: settled a few tau later
  const soft = kind === '33' || kind === '35', lastX = Math.round(V * 384), after = rows.filter((r) => r.T > 384 + 100 + (soft ? 200 : 20));
  ok(after.length > 3 && after.every((r) => near(r.x, lastX, 0.01) && !r.more), kind + ': after 100 ms without samples it rests on the newest', after.slice(0, 3));
  const before = rows.filter((r) => r.T > 384 && r.T < 384 + 95);
  ok(before.every((r) => r.more), kind + ': still moving within the 100 ms', before.map((r) => r.more));
}
// Track.add's path: an event's coalesced samples are taken one by one (the modes share it)
{
  const p = F.pointer('32'), ev = { timeStamp: 40, clientX: 40, clientY: 0, getCoalescedEvents: () => [{ timeStamp: 20, clientX: 20, clientY: 0 }, { timeStamp: 40, clientX: 40, clientY: 0 }] };
  p.start({ timeStamp: 0 }, 0, 0); p.add(ev);
  ok(p.n === 3 && p.bt.join() === '0,20,40', 'add takes every coalesced sample', p.bt);
  const o = p.at(42, {});   // 12 ms before 42: 30 ms, between the samples 20 and 40
  ok(near(o.x, 30, 1e-9) && o.more, 'the position 12 ms before the frame', o);
  p.start({ timeStamp: 100 }, 5, 5);
  ok(p.n === 1 && p.bt.length === 1, 'start begins a new gesture', p.bt);
}
console.log('test_pointer_kinds: ' + checks + ' checks passed');
