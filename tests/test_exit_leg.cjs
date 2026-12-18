// The way on past the last screen (BACKLOG 183, the user 17.12.2026: the shell is shown entering the gun and nothing after
// it): Viewer.recordedExit on synthetic triangles. RED before 1.55: the record ended at the gun and nothing was drawn.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), say = console.warn; console.warn = function () {};
const THREE = require(path.join(ROOT, 'web', 'vendor', 'three.min.js')); console.warn = say;
const win = {performance: {now: () => 0}, THREE: THREE}; win.window = win;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'viewer.js'), 'utf8'), win);
const V = win.ArmorViewer, v3 = (x, y, z) => new THREE.Vector3(x, y, z);
// a 2 x 2 m plate square to x at the given x
function plate(x, factor) { return {a: [x, -1, -1], e1: [0, 4, 0], e2: [0, 0, 4], normal: [1, 0, 0], armor: {armor: 50, vehicleDamageFactor: factor}}; }
const gun = plate(3, 0), hull = plate(0, 1), rear = plate(-4, 1);
const run = (flag, o) => V.prototype.recordedExit.call({engine: {triangles: (o && o.list) || [gun, hull, rear]}},
  Object.assign([{pos: v3((o && o.x !== undefined) ? o.x : 3, 0, 0), line: v3(-1, 0, 0), effect: (o && o.effect) || 0, rest: !!(o && o.rest), pi: 0}], {anchor: 0}),
  {lastMaterialIsShield: flag, points: [{shellKind: (o && o.kind) || 'ARMOR_PIERCING'}]});

let e = run(true);
assert.ok(e && e.distance === undefined && Math.abs(e.reach - 8) < 1e-9 && e.out.x === -1, 'it left the vehicle: an arrow to 1 m beyond the far side');
e = run(false);
assert.ok(e && Math.abs(e.distance - 3) < 1e-9, 'a destroyed vehicle: the line goes on to the main armour behind the gun');
assert.strictEqual(run(false, {x: 0}), null, 'the point lies on the main armour itself: nothing to continue');
assert.strictEqual(run(false, {list: [gun]}), null, 'no main armour on the line: nothing drawn');
assert.strictEqual(run(true, {effect: 3}), null, 'the gun stopped the shell');
// his hit, Prokhorovka 15.12.2026 21:52:10 (battle 8450680664751107, hit 40): the gun damaged (effect 6), no HP lost, the
// server's flag true, the hull's 70 mm plate 1.57 m on along the line
e = run(true, {effect: 6, list: [gun, plate(3 - 1.57, 1), rear]});
assert.ok(e && Math.abs(e.distance - 1.57) < 1e-9, 'his hit: the line goes on from the gun to the hull');
e = run(false, {effect: 5}); assert.ok(e && Math.abs(e.distance - 3) < 1e-9, 'a track or a gun damaged and the armour behind met');
e = run(true, {effect: 6, list: [gun]}); assert.ok(e && e.reach > 0, 'the module damaged, nothing behind: it left the vehicle');
assert.strictEqual(run(false, {effect: 4, x: 0}), null, 'the armour itself pierced with damage');
assert.strictEqual(run(true, {kind: 'HIGH_EXPLOSIVE'}), null, 'an HE shell bursts at the screen');
assert.strictEqual(run(true, {rest: true}), null, 'a part not posed at the hit');
assert.strictEqual(run(undefined), null, 'a record without the flag');
console.log('ok test_exit_leg');
