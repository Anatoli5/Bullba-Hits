// D-137 (09.12.2026, the user on 1.48): one shot drawn as two tracers that do not join. His K-91 at Murovanka, battle of
// 07.12.2026 20:08, hit at 20:10:02 (published file 2307620173988190344-56d7edef2597, hits[7], id 8): an enemy K-91's APCR
// meets the gun (point 0, effect 0) and then the hull (point 1, effect 3); the stretch into point 1 started 0.44 m below
// point 0 (dashed, drawn backwards from point 1 along its own recorded direction). Cause (outputs/hit-second-point-direction-
// 2026-12-07.md): point 1's segment STARTS on its contact and its direction is the leg after a bounce the server did not
// list; the flight runs straight from point 0 to that start. Viewer.chain now draws prev -> segment start -> point.
// Part 1 synthetic (always); part 2 his hit (tests/fixtures-local/chain-bounce-leg-2026-12-07/hit8.json, made by
// `node tests/test_chain_bounce_leg.cjs --write <battle file>`; skipped when absent). RED on 1.48.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), FIX = path.join(__dirname, 'fixtures-local', 'chain-bounce-leg-2026-12-07', 'hit8.json');

if (process.argv[2] === '--write') {
  // the minimum of his hit the page reads for the chain: each scene's part transforms and its points' geometry
  let got = null; global.ArmorInspectorData = {receive: (a) => { got = a; }};
  eval(fs.readFileSync(process.argv[3], 'utf8'));
  const h = got[1].hits[7], keep = ['status', 'part', 'effect', 'hitType', 'position', 'direction', 'start', 'end'];
  const pick = (p) => Object.fromEntries(keep.filter((k) => k in p).map((k) => [k, p[k]]));
  const out = {battle: got[0], hit: h.id,
    replay: {parts: h.replayScene.target.parts.map((p) => ({id: p.id, transform: p.transform})), points: h.replayScene.points.map(pick)},
    snapshot: {parts: h.target.partPoses.map((m, i) => ({id: i, transform: m})), points: h.points.map(pick)}};
  fs.mkdirSync(path.dirname(FIX), {recursive: true}); fs.writeFileSync(FIX, JSON.stringify(out, null, 1));
  console.log('written ' + FIX); process.exit(0);
}

const say = console.warn; console.warn = function () {};
const THREE = require(path.join(ROOT, 'web', 'vendor', 'three.min.js'));
console.warn = say;
const win = {performance: {now: () => 0}, THREE: THREE};
win.window = win; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'viewer.js'), 'utf8'), win);
const V = win.ArmorViewer;
let passed = 0, failed = 0;
function ok(what, fn) { try { fn(); passed++; console.log('ok - ' + what); } catch (e) { failed++; console.log('FAIL - ' + what + ': ' + e.message); } }
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// a recorded point with its server segment: unpushed start S, end E, each pushed 1 % outwards as the record has them
function point(part, effect, pos, dir, S, E) {
  const p = {status: 'resolved', part: part, effect: effect, hitType: 0, position: pos, direction: dir};
  if (S) { const D = E.map((x, k) => x - S[k]); p.start = S.map((x, k) => x - D[k] * .01); p.end = E.map((x, k) => x + D[k] * .01); }
  return p;
}
const hitOf = (points) => ({target: {parts: [{id: 1, transform: I}, {id: 3, transform: I}]}, points: points});
const gap = (a, b) => a.distanceTo(b);

// ---- part 1: synthetic, the viewer's frame is the part's with z mirrored
const a8 = 8 * Math.PI / 180, out = [-Math.cos(a8), Math.sin(a8), 0];   // the leg after the bounce, 8 deg off the flight
ok('a bounce-leg point (segment starts on the contact): one solid stretch from the previous contact', () => {
  const P = V.points(hitOf([point(3, 0, [3, 0, 0], [-1, 0, 0], [3.5, 0, 0], [2.5, 0, 0]),
    point(1, 3, [0, 0, 0], out, [0.001 * Math.cos(a8), -0.001 * Math.sin(a8), 0], out.map((x) => x * .5))]));
  const s = P[1].stretch;
  assert.ok(s && gap(s.from, P[0].pos) < .01 && !s.dashed, JSON.stringify(s));
  assert.ok(gap(s.to, P[1].pos) < 1e-9, 'it ends on the point');
  assert.ok(P[1].line.angleTo(new THREE.Vector3(out[0], out[1], -out[2])) < 1e-6, 'the line judged is the recorded direction');
  assert.strictEqual(P[1].source, 'bounce-leg');
});
ok('a bounce 0.2 m before the contact: flight to the bounce, then the recorded leg', () => {
  const B = [0.2 * Math.cos(a8), -0.2 * Math.sin(a8), 0];
  const P = V.points(hitOf([point(3, 0, [3, 0, -0.02], [-1, 0, 0], [3.5, 0, -0.02], [2.5, 0, -0.02]),
    point(1, 3, [0, 0, 0], out, B, out.map((x) => x * .5))]));
  const s = P[1].stretch;
  assert.ok(s && gap(s.from, P[0].pos) < .01 && !s.dashed && s.via && gap(s.via, new THREE.Vector3(B[0], B[1], -B[2])) < 1e-6, JSON.stringify(s));
});
ok('a full segment start (0.5 m) keeps today\'s detached dashed stretch', () => {
  const P = V.points(hitOf([point(3, 0, [3, 0, 0], [-1, 0, 0], [3.5, 0, 0], [2.5, 0, 0]),
    point(1, 3, [0, 0, 0], out, out.map((x) => -x * .5), out.map((x) => x * .5))]));
  assert.ok(P[1].stretch.dashed && !P[1].stretch.via && P[1].source === 'segment' && gap(P[1].stretch.from, P[0].pos) > .1);
});
ok('no segment in the record keeps today\'s detached dashed stretch', () => {
  const P = V.points(hitOf([point(3, 0, [3, 0, 0], [-1, 0, 0]), point(1, 3, [0, 0, 0], out)]));
  assert.ok(P[1].stretch.dashed && P[1].source === 'segment' && gap(P[1].stretch.from, P[0].pos) > .1);
});
ok('a segment start off the previous point\'s line keeps today\'s detached dashed stretch', () => {
  const P = V.points(hitOf([point(3, 0, [3, 0, 0], [-1, 0, 0], [3.5, 0, 0], [2.5, 0, 0]),
    point(1, 3, [0, 0, 0], out, [0, 0.3, 0], [0, -0.2, 0])]));
  assert.ok(P[1].stretch.dashed && P[1].source === 'segment');
});
ok('a ricochet before the point keeps leaving from the ricochet point', () => {
  const P = V.points(hitOf([point(3, 1, [3, 0, 0], [-1, 0, 0], [3.5, 0, 0], [2.5, 0, 0]),
    point(1, 3, [0, 0, 0], out, [0.001, 0, 0], out.map((x) => x * .5))]));
  assert.ok(P[1].source === 'chord-unchecked' && !P[1].stretch.via);
});

// ---- part 2: his hit
if (!fs.existsSync(FIX)) console.log('skip - his hit: ' + path.relative(ROOT, FIX) + ' absent');
else {
  const F = JSON.parse(fs.readFileSync(FIX, 'utf8'));
  ok('his K-91 hit 8, the replay scene\'s pose: the stretch into the hull point starts on the gun point, solid', () => {
    const P = V.points({target: {parts: F.replay.parts}, points: F.replay.points}), s = P[1].stretch, d = gap(s.from, P[0].pos);
    console.log('  gap between point 0 and the start of the stretch into point 1: ' + d.toFixed(4) + ' m');
    assert.ok(d < .01 && !s.dashed, 'gap ' + d.toFixed(3) + ' m, dashed ' + s.dashed);
    const rec = F.replay.points[1], m = new THREE.Matrix4().fromArray(F.replay.parts.find((p) => p.id === rec.part).transform);
    const want = new THREE.Vector3().fromArray(rec.direction).transformDirection(m).normalize(); want.z *= -1;
    assert.ok(P[1].line.angleTo(want) < 1e-9, 'point 1\'s line is its recorded direction');
  });
  ok('his hit, the recorder\'s snapshot pose: one trajectory too', () => {
    const P = V.points({target: {parts: F.snapshot.parts}, points: F.snapshot.points}), s = P[1].stretch, d = gap(s.from, P[0].pos);
    console.log('  snapshot pose: gap ' + d.toFixed(4) + ' m, dashed ' + s.dashed);
    assert.ok(d < .01 && !s.dashed, 'gap ' + d.toFixed(3) + ' m');
  });
}
console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
