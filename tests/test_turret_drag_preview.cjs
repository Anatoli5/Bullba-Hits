// BACKLOG 176 (13.12.2026, the user on build 1.50): dragging the turret with the mouse drew the vehicle with two barrels -
// the old pose stayed on screen next to the new one until the drag settled. A drag step does not rebuild the scene: the
// REAL viewer.js previewPose() re-transforms the drawn geometries capturePose() recorded after the last full rebuild.
// Since 27.11 the Grid lines are split into the main armour's (`outline`) and the outer layers' (`outlineOuter`: running
// gear, screens, the gun's zero-damage parts - the barrel), but capturePose still recorded `outline` with the runs of ALL
// engine triangles and did not record `outlineOuter` at all: the barrel's lines stayed where they were, and the main
// lines' runs were shifted by the outer triangles before them (part of the turret left behind, part of the hull moved).
// This test drives the real rebuild -> capturePose -> previewPose path over the real three.js with a stand-in engine, and
// asserts that every drawn mesh after a drag step equals what the full rebuild at the same pose draws.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const say = console.warn; console.warn = function () {};
const THREE = require(path.join(ROOT, 'web', 'vendor', 'three.min.js'));
console.warn = say;

// The stand-in engine: each part's local triangles put through its transform, z mirrored as ArmorBallistics.build does.
const LOCAL = {
  0: [[[-2, 0, -3], [2, 0, -3], [0, 0, 3]]],                       // chassis: an outer layer (part 0)
  1: [[[-1, .5, -2], [1, .5, -2], [0, .5, 2]], [[-1, 0, -2], [-1, .5, -2], [-1, 0, 2]]],   // hull
  2: [[[-.6, 0, -.6], [.6, 0, -.6], [0, .5, .6]], [[-.5, .4, -.5], [.5, .4, -.5], [0, .4, .5]],
    {zero: true, v: [[.6, 0, 0], [.7, .3, 0], [.6, .3, .2]]}],      // turret, one zero-damage screen among its armour
  3: [[[-.1, 0, 0], [.1, 0, 0], [0, .1, .4]], {zero: true, v: [[-.05, 0, .4], [.05, 0, .4], [0, .05, 3]]}]   // gun: mantlet + barrel (zero damage)
};
const F = new THREE.Matrix4().makeScale(1, 1, -1);
const ENGINE = {build(data) {
  const triangles = [];
  data.hit.target.parts.forEach((p) => {
    const m = F.clone().multiply(new THREE.Matrix4().fromArray(p.transform));
    (LOCAL[p.id] || []).forEach((t) => {
      const zero = !Array.isArray(t), v = zero ? t.v : t, w = v.map((x) => new THREE.Vector3(x[0], x[1], x[2]).applyMatrix4(m).toArray());
      triangles.push({part: p.id, a: w[0], b: w[1], c: w[2], armor: zero ? {armor: 10, vehicleDamageFactor: 0} : {armor: 50, vehicleDamageFactor: 1}});
    });
  });
  return {triangles};
}, release() {}};

const win = {performance: {now: () => 0}, THREE, ArmorBallistics: ENGINE, setTimeout: () => 0, clearTimeout() {}};
win.window = win; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'viewer.js'), 'utf8'), win);
const V = win.ArmorViewer;

const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z).toArray();
function scene() {
  const v = Object.create(V.prototype);
  Object.assign(v, {root: new THREE.Group(), surface: null, surfaceAttempted: false, engineGen: 0, outlineStyle: {brightness: .15, opacity: .06},
    showOutline: true, trackOpacity: .2, look: null, heatmap: false, parentOf: {}, posedData: null, poseBuilt: null, pinned: null,
    turretAngle: 0, gunAngle: 0, turretTimer: null,
    loadedData: {hit: {aim: [0, 0], target: {parts: [{id: 0, transform: at(0, 0, 0)}, {id: 1, transform: at(0, 0, 0)},
      {id: 2, transform: at(0, 1, .3)}, {id: 3, transform: at(0, 1.2, .9)}]}}, models: {}}});
  // what a rebuild does besides the drawn geometry (the frame, the hit marks, the recorded line) is not this test's
  v.render = v.draw = v.syncRecorded = v.poseHitMarks = function () {}; v.markFrames = () => null;
  v.rebuild();
  return v;
}
// Every drawn mesh's vertex positions, by a name.
function drawn(v) {
  const out = {paint: v.paintMesh, track: v.trackMesh, outline: v.outline, outlineOuter: v.outlineOuter, outlineDepth: v.outlineDepth};
  Object.keys(out).forEach((k) => { out[k] = out[k] ? Array.from(out[k].geometry.getAttribute('position').array) : null; });
  return out;
}
// Triangles of a drag step's picture that are not where the full rebuild at the same pose draws them.
function stale(step, full) {
  const by = {};
  Object.keys(full).forEach((k) => {
    const a = step[k], b = full[k];let n = 0;
    if (!a || a.length !== b.length) { by[k] = b.length / 9; return; }
    for (let i = 0; i < b.length; i += 9) { let off = false; for (let j = 0; j < 9; j++) if (Math.abs(a[i + j] - b[i + j]) > 1e-5) off = true; if (off) n++; }
    by[k] = n;
  });
  return by;
}
let passed = 0, failed = 0;
function ok(what, fn) { try { fn(); passed++; console.log('ok - ' + what); } catch (e) { failed++; console.log('FAIL - ' + what + ': ' + e.message); } }

[[40, 0, 'turret drag (left/right)'], [0, 6, 'gun drag (up/down)'], [-75, -4, 'turret and gun together']].forEach(([yaw, pitch, name]) => {
  ok(name + ': after a drag step every drawn mesh stands in the new pose - nothing of the old pose left', () => {
    const v = scene();
    v.turretTo(yaw); v.gunTo(pitch);   // the drag step's own pose calls (dragStep); markPose then asks the frame to preview
    v.turretPending = true; v.dragging = true;
    assert.ok(v.previewPose(), 'the drag step previews (no rebuild)');
    const step = drawn(v);
    v.dragging = false; v.applyTurret();   // the commit at the drag's end: the full rebuild at the same pose
    const full = drawn(v), by = stale(step, full), total = Object.keys(by).reduce((s, k) => s + by[k], 0);
    console.log('    old-pose triangles drawn during the step: ' + total + ' ' + JSON.stringify(by));
    assert.strictEqual(total, 0, 'drawn triangles not following the drag: ' + JSON.stringify(by));
  });
});
ok('a second drag step after the first still matches the full rebuild (no accumulation)', () => {
  const v = scene();
  v.turretTo(20); v.previewPose(); v.turretTo(55); v.gunTo(-3); v.previewPose();
  const step = drawn(v); v.applyTurret();
  const by = stale(step, drawn(v));
  assert.strictEqual(Object.keys(by).reduce((s, k) => s + by[k], 0), 0, JSON.stringify(by));
});
console.log('test_turret_drag_preview: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
