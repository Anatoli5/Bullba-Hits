// Pointer bench (NOTEBOOK S1): chosen candidates on simple synthetic motions (straight, circle, swinging speed), with exact
// and inexact time stamps - where a wrapper must change nothing, a fault of its code shows. By hand:
//   node tests/page/pointer_synth.cjs [ids: line2s20,rs12,rs12b,rs12bs; rejected ids may be named too]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..', '..');
const box = { performance: { now: () => 0 }, setTimeout }; vm.createContext(box);
['web/frame.js', 'tests/page/pointer_bench.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box, { filename: f }));
const B = box.PointerBench;
function make(hand, ms) { const raw = {t: [], x: [], y: [], a: []}, frames = []; let px = NaN, py = NaN;
  for (let t = 0; t <= ms; t++) { const [hx, hy] = hand(t), x = Math.round(hx), y = Math.round(hy); if (x === px && y === py) continue; px = x; py = y; raw.t.push(t); raw.x.push(x); raw.y.push(y); raw.a.push(t); }
  for (let T = 3.1; T <= ms; T += 1000 / 60) frames.push(T); return {raw, frames, breaks: [], end: ms}; }
const hands = {
  'straight 1000 px/s': (t) => [100 + t, 300],
  'circle r 300, 1 turn/s': (t) => [800 + 300 * Math.cos(t / 1000 * 6.2832), 500 + 300 * Math.sin(t / 1000 * 6.2832)],
  'speed swinging 400..1600 px/s, 2 Hz': (t) => [100 + t + 95 * Math.sin(t / 500 * 6.2832) * 1, 300],
};
const ids = (process.argv[2] || 'line2s20,rs12,rs12b,rs12bs').split(',');
for (const [name, hand] of Object.entries(hands)) for (const noise of [0, 5]) {
  const r = B.evaluate(make(hand, 6000), {feed: 'game', delay: 0, seed: 1, stampNoise: noise, all: true});
  console.log(name + ', stamps off by ' + noise + ' ms: ' + r.rows.filter((x) => ids.includes(x.id)).map((x) => x.id + ' lag ' + x.lag + ' even ' + x.even[0] + '/' + x.even[1] + ' off ' + x.off[0]).join(' | '));
}
