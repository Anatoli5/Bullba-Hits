// The pointer prediction bench (tests/page/pointer_bench.js, NOTEBOOK S1 26.11): its measuring part on a synthetic hand -
// a straight stroke with an abrupt stop, a circle with an abrupt stop, a smooth start-stop move - sampled every 1 ms in
// whole pixels, frames 16.667 ms apart. Checked: it runs for both feeds and several delays with finite figures; the
// figures mean what they say (the newest position lags by about the feed's age and never passes a resting point; the
// imitation of the game's feed keeps the log's pace); the same trace gives the same result twice.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const box = { performance: { now: () => 0 }, setTimeout };
vm.createContext(box);
['../web/frame.js', 'page/pointer_bench.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), box, { filename: f }));
const B = box.PointerBench;
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }

// the hand: position (px) at time t (ms)
function hand(t) {
  if (t < 300) return [200, 300];
  if (t < 1300) return [200 + 1.2 * (t - 300), 300];                     // 1200 px/s, stops dead at 1300
  if (t < 1800) return [1400, 300];
  if (t < 3800) { const a = 2 * Math.PI * (t - 1800) / 1000; return [1200 + 200 * Math.cos(a), 300 + 200 * Math.sin(a)]; }   // a circle a second
  if (t < 4300) return [1400, 300];
  if (t < 5300) { const u = (t - 4300) / 1000; return [1400 - 900 * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)), 300 + 200 * u]; }   // smooth start and stop
  return [500, 500];
}
const raw = { t: [], x: [], y: [], a: [] }, frames = [];
for (let t = 0, px = NaN, py = NaN; t <= 6000; t++) {
  const [hx, hy] = hand(t), x = Math.round(hx), y = Math.round(hy);
  if (x === px && y === py) continue;                                     // a mouse reports only movement
  px = x; py = y; raw.t.push(t); raw.x.push(x); raw.y.push(y); raw.a.push(Math.ceil((t - 3.1) / (1000 / 60)) * (1000 / 60) + 3.1);
}
for (let T = 3.1; T <= 6000; T += 1000 / 60) frames.push(T);
const trace = { raw, frames, breaks: [], end: 6000 };

const table = [];
['game', 'raw'].forEach((feed) => [0, 17, 33].forEach((delay) => {
  const r = B.evaluate(trace, { feed, delay, seed: 1 });
  ok(r.frames > 150, 'frames evaluated', [feed, delay, r.frames]);
  ok(r.stops >= 2, 'the two abrupt stops found', [feed, delay, r.stops]);
  r.rows.forEach((row) => {
    [row.err[0], row.err[1], row.lag, row.off[0], row.off[1], row.even[0], row.even[1], row.evenPx[0], row.evenPx[1], row.step[0], row.step[1], row.over[0], row.over[1]].forEach((v) => ok(typeof v === 'number' && isFinite(v), 'a finite figure', [feed, delay, row.id, row]));
    table.push([feed, delay, row.id, row.err.join('/'), row.lag, row.even.join('/'), row.step.join('/'), row.over.join('/')].join('\t'));
  });
  const by = {}; r.rows.forEach((row) => { by[row.id] = row; });
  ok(by.newest.over[1] === 0, 'the newest position never passes a resting point', [feed, delay, by.newest.over]);
  ok(by.newest.off[1] <= 1, 'the newest position lies on the hand\'s path however late it is', [feed, delay, by.newest.off, by.newest.err]);
  ok(by.track, 'the Hits viewer\'s own track is among the candidates');
  if (feed === 'game') {
    ok(r.feed.every[0] >= 15 && r.feed.every[0] <= 20 && r.feed.every[1] >= 24 && r.feed.every[1] <= 45, 'the imitated feed keeps the log\'s pace (slow parts skip samples: a longer tail)', r.feed);
    ok(by.newest.lag > delay + 3 && by.newest.lag < delay + 25, 'the newest position lags by the delay plus the feed\'s age', [delay, by.newest.lag, r.feed.age]);
    // `ab` is a rejected mode, run by name: evaluate still runs a candidate opts.only names
    if (delay) { const ab = B.evaluate(trace, { feed, delay, seed: 1, only: 'ab' }).rows[0];
      ok(ab.err[0] < by.newest.err[0], 'carrying the pointer forward lands closer than the newest position', [delay, ab.err, by.newest.err]); }
  }
}));
// the owner's rejected modes (27.11) are skipped by default and still there with opts.all; the numbers stay fixed
{ const all = B.candidates.filter((c) => !c.needs || c.needs()).length, def = B.evaluate(trace, { feed: 'game', delay: 0, seed: 1 }).rows, ev = B.evaluate(trace, { feed: 'game', delay: 0, seed: 1, all: true }).rows;
  const out = new Set(B.candidates.filter((c) => c.out).map((c) => c.id));
  ok(out.size === 21 && def.length === all - 21 && def.every((r) => !out.has(r.id)), 'no rejected mode by default', def.map((r) => r.no));
  ok(ev.length === all && all === 35, 'all 35 with opts.all', [ev.length, all]);
  ok(B.candidates.every((c, i) => c.no === i + 1) && def.every((r) => B.candidates[r.no - 1].id === r.id), 'a row carries its fixed number'); }
const one = JSON.stringify(B.evaluate(trace, { feed: 'game', delay: 17, seed: 1 }).rows);
ok(one === JSON.stringify(B.evaluate(trace, { feed: 'game', delay: 17, seed: 1 }).rows), 'the same trace and seed give the same result');
if (process.argv.includes('--table')) console.log('feed\tdelay\tid\terr p50/p95\tlag\teven p50/p95\tstep p50/p95\tover p50/max\n' + table.join('\n'));
console.log('pointer bench: ' + checks + ' checks passed');
