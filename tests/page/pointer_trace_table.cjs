// Pointer bench (NOTEBOOK S1): every candidate on a SAVED trace, as a table. By hand:
//   node tests/page/pointer_trace_table.cjs <trace.json> [feeds: game,raw] [delays: 0,17,33] ['{"TAU_V":60}' constants] [stamp noise ms]
// lag ms | off the hand's path px | err px | even % (jerking) | evenPx | over px (at braking); see tests/page/pointer_bench.js.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..', '..');
const box = { performance: { now: () => 0 }, setTimeout }; vm.createContext(box);
['web/frame.js', 'tests/page/pointer_bench.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box, { filename: f }));
const B = box.PointerBench, trace = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const feeds = (process.argv[3] || 'game').split(','), delays = (process.argv[4] || '0,17,33').split(',').map(Number);
if (process.argv[5]) console.log('tuned', JSON.stringify(B.tune(JSON.parse(process.argv[5]))));
feeds.forEach((feed) => delays.forEach((delay) => {
  const t0 = Date.now(), r = B.evaluate(trace, { feed, delay, seed: 1, stampNoise: +(process.argv[6] || 0) });
  console.log(`\n${feed} delay ${delay}: frames ${r.frames}, stops ${r.stops}, feed every ${r.feed.every} age ${r.feed.age}, ${Date.now() - t0} ms`);
  console.log('id\tlag\toff p50/p95\terr p50/p95\teven p50/p95\tevenPx\tover p50/max');
  r.rows.forEach((x) => console.log([x.id, x.lag, x.off.join('/'), x.err.join('/'), x.even.join('/'), x.evenPx.join('/'), x.over.join('/')].join('\t')));
}));
