// Pointer bench (NOTEBOOK S1): how the hand comes to rest in a saved trace - the speed in the windows before each rest.
//   node tests/page/pointer_rests.cjs <trace.json>
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..', '..');
const box = { performance: { now: () => 0 }, setTimeout }; vm.createContext(box);
['web/frame.js', 'tests/page/pointer_bench.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box, { filename: f }));
const B = box.PointerBench, tr = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), raw = tr.raw, T = new B.Truth(raw);
const at = (t) => T.at(t, {x: 0, y: 0}), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const speed = (t0, t1) => Math.round(dist(at(t0), at(t1)) / (t1 - t0) * 1000);   // px/s
const wins = [[-150, -100], [-100, -80], [-80, -60], [-60, -40], [-40, -30], [-30, -20], [-20, -10], [-10, 0]];
// every moment the hand came to rest: the last sample before >= 150 ms of standing
const rests = [];
for (let i = 1; i < raw.t.length - 1; i++) if (raw.t[i + 1] - raw.t[i] >= 150) rests.push(raw.t[i]);
console.log('rests (>= 150 ms of standing): ' + rests.length);
console.log('speed px/s in the windows before the rest (ms): ' + wins.map((w) => w.join('..')).join(' | '));
const rows = rests.map((ts) => wins.map((w) => speed(ts + w[0], ts + w[1])));
rows.forEach((r, k) => console.log(String(k + 1).padStart(2) + ': ' + r.map((v) => String(v).padStart(5)).join(' | ')));
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log('median: ' + wins.map((w, j) => String(med(rows.map((r) => r[j]))).padStart(5)).join(' | '));
// how long the braking takes: from the last moment the hand was faster than half its peak of the last 300 ms, to rest
const brake = rests.map((ts) => { let peak = 0; for (let t = ts - 300; t <= ts - 10; t += 5) peak = Math.max(peak, speed(t, t + 10)); let t = ts - 5; while (t > ts - 300 && speed(t - 5, t + 5) < peak / 2) t -= 1; return {peak, ms: Math.round(ts - t)}; });
console.log('peak speed px/s of the last 300 ms and ms from half of it to rest: ' + brake.map((b) => b.peak + '/' + b.ms).join('  '));
console.log('median braking from half the peak to rest: ' + med(brake.map((b) => b.ms)) + ' ms; the game feed gives one sample per ~18.5 ms');
