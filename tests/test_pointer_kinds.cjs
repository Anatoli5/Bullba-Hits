// Settings "Mouse smoothing" (27.11): the drag's pointer modes of web/frame.js (BullbaFrame.pointer(kind)). The product
// keeps three, Current, Off and 3 (a Track driving the drag straight, as in build 1.36); 1.36's trial modes 32-35 were
// removed after the owner compared them in the game (their code lives on in tests/page/pointer_bench.js). Checked:
// - the factory's kinds, the default, which kinds drive the drag straight (pointerDirect);
// - 3 is a Track driving the drag straight; 32-35 and an unknown kind give Current's object (Track) and are eased like it;
// - Off on a synthetic feed (samples every 16 ms of a steady straight move, frames every 16.667 ms): the newest sample's
//   age as its delay, out.more always false, flush gives the newest sample; its start and add (coalesced samples).
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const box = { performance: { now: () => 0 }, setTimeout };
vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'frame.js'), 'utf8'), box, { filename: 'frame.js' });
const F = box.BullbaFrame;
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const near = (a, b, tol) => Math.abs(a - b) <= tol;

ok(Array.isArray(F.pointerKinds) && F.pointerKinds.join() === 'current,off,3', 'the kinds in the setting\'s order', F.pointerKinds);
ok(F.smoothing === '3', 'the default choice is 3');
ok(F.pointer('current') instanceof F.Track && F.pointer('nonsense') instanceof F.Track, 'current and an unknown kind are Track');
ok(F.pointer('3') instanceof F.Track && F.pointer(3) instanceof F.Track, '3 is a Track');
ok(['32', '33', '34', '35', 32].every((k) => F.pointer(k) instanceof F.Track), 'a trial kind 32-35 of 1.36 gives Current\'s object');
ok(F.pointer('off') instanceof F.Newest && !(F.pointer('off') instanceof F.Track), 'off is the newest sample');
ok(F.pointerDirect('off') && F.pointerDirect('3') && ['current', 'nonsense', '32', '33', '34', '35'].every((k) => !F.pointerDirect(k)), 'off and 3 drive the drag straight, nothing else');
ok(F.Resample === undefined && F.Spread === undefined, 'the trial modes are gone from the product');

const V = 0.8;   // px/ms: 800 px/s to the right
// samples every 16 ms from t = 0 while t < `until` (x = V t); frames every 16.667 ms from 3.1 ms to `end`
function run(kind, until, end) {
  const p = F.pointer(kind), out = { x: 0, y: 0, more: false }, rows = [];
  let next = 16;
  p.start({ timeStamp: 0 }, 0, 0);
  for (let T = 3.1; T <= end; T += 1000 / 60) {
    while (next <= T - 2 && next < until) { p.push(next, Math.round(V * next), 0); next += 16; }
    p.at(T, out);
    rows.push({ T, x: out.x, more: out.more });
  }
  return { p, rows };
}
{
  const { p, rows } = run('off', 1000, 1400);
  // the delay: (hand x - pointer x) / V; the newest sample is 2 to 18 ms old at a frame, plus its whole-pixel rounding
  const d = rows.filter((r) => r.T >= 300 && r.T <= 950).map((r) => (V * r.T - r.x) / V).sort((a, b) => a - b);
  ok(d[0] >= 1.3 && d[d.length - 1] <= 18.7, 'off: the delay of a steady move is the newest sample\'s age', { min: d[0], max: d[d.length - 1] });
  ok(rows.every((r) => !r.more), 'off: out.more is never true');
  const lastX = Math.round(V * 992), last = rows[rows.length - 1];
  ok(near(last.x, lastX, 0.01), 'off: at rest on the newest sample', { x: last.x, lastX });
  const f = p.flush({ x: 0, y: 0, more: true });
  ok(f.x === lastX && f.more === false, 'off: flush gives the newest sample', f);
}
// start and add: an event's coalesced samples are taken one by one, a time never going back
{
  const p = F.pointer('off'), ev = { timeStamp: 40, clientX: 40, clientY: 0, getCoalescedEvents: () => [{ timeStamp: 20, clientX: 20, clientY: 3 }, { timeStamp: 40, clientX: 40, clientY: 5 }] };
  p.start({ timeStamp: 0 }, 0, 0); p.add(ev);
  ok(p.n === 3 && p.lt === 40 && p.lx === 40 && p.ly === 5, 'add takes every coalesced sample', { n: p.n, lt: p.lt });
  p.push(30, 50, 0);
  ok(p.lt === 40 && p.lx === 50, 'a sample stamped earlier keeps the time going forward', { lt: p.lt, lx: p.lx });
  p.start({ timeStamp: 100 }, 5, 5);
  ok(p.n === 1 && p.lx === 5, 'start begins a new gesture', { n: p.n });
}
console.log('test_pointer_kinds: ' + checks + ' checks passed');
