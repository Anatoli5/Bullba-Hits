// A click on a vehicle in the Replays scene follows it, as its team-list row does (docs/DEFECTS.md D-131; the user on 1.40:
// after a shot view had been open once, a click on a tank in the scene did nothing for the rest of the session, the
// list's tile still worked). The cause: the scene click's guard asked whether the shot view module EXISTED (shotView,
// created on the first shot view and kept for the page's life by shotViewer), not whether a shot view is OPEN
// (shotView.active(), shot-view.js: a row shown). The code under test - the canvas' pointer handlers - is cut out of
// web/playback/playback.js and run over a stubbed canvas, pick and follow.
// 29.11 (the user: an action he takes gets its response; blocking a deliberate click is worse): with a shot view open the
// click on its target is still the view's own (Hits' pin, shot-view.js owns), but a click on any other vehicle follows it,
// as outside the view - the view staying open (the camera hand-over: tests/test_shot_camera_handover.cjs).
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const PB = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
const SV = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shot-view.js'), 'utf8');
let passed = 0;
function ok(cond, what, got) { assert.ok(cond, what + (got !== undefined ? ' (got ' + JSON.stringify(got) + ')' : '')); passed++; }
function cut(from, to) { const a = PB.indexOf(from), b = PB.indexOf(to, a); assert.ok(a > 0 && b > a, from + ' found'); return PB.slice(a, b); }

const handlers = {}, clock = { now: 0 };
const box = {
  renderer: { domElement: { addEventListener: function (n, f) { (handlers[n] = handlers[n] || []).push(f); }, setPointerCapture: function () {} } },
  performance: { now: function () { return clock.now; } },
  under: null, followed: [],
};
vm.runInNewContext(
  'var fp = null, follow = null, shotView = null, camGoal = { yaw: 0, pitch: 0.5, dist: 50, tx: 0, tz: 0 }, cam = {}, PITCH_MIN = 0.05, PAN = { floor: 12 };\n' +
  'function dragDirect() { return false; } function setFollow(r) { follow = r; } function move() {}\n' +
  'function pickVehicle() { return under; }\n' +
  'function followFromList(r) { followed.push(r); follow = r; }\n' +
  cut('  var drag = null;', '  // the drawn vehicle under a screen point') +
  '\nthis.setShotView = function (s) { shotView = s; }; this.following = function () { return follow; };', box);

function fire(n, e) { (handlers[n] || []).forEach(function (f) { f(e); }); }
// a short left click at (x, y) over vehicle `r`
function click(r, x, y) {
  box.under = r; clock.now += 1000;
  fire('pointerdown', { button: 0, shiftKey: false, clientX: x, clientY: y, pointerId: 1 });
  clock.now += 80;
  fire('pointerup', { button: 0, clientX: x, clientY: y, pointerId: 1 });
}
// the shot view module as shot-view.js returns it: kept for the page's life, open while a row is shown
const S = { row: null, target: 2, pins: true }, view = { active: function () { return !!S.row; }, owns: function (id) { return !!S.row && S.pins && id === S.target; } };
const A = { v: { id: 1 } }, B = { v: { id: 2 } }, C = { v: { id: 3 } };

ok(!!handlers.pointerup && !!handlers.pointerdown, 'the canvas has its pointer handlers');
// 1. a fresh battle: the click follows
click(A, 300, 300);
ok(box.following() === A && box.followed.length === 1, 'a fresh battle: a click on a vehicle follows it through the team row\'s path (followFromList)');
// 2. a shot view opened (its module created, a row shown): the click on its target (B, id 2) is the view's pin - no follow
box.setShotView(view); S.row = { shot: 's1' };
click(B, 320, 300);
ok(box.following() === A && box.followed.length === 1, 'while a shot view is open a click on its target is the view\'s own (the pin), not a follow');
// 2b. 29.11: a click on another vehicle with the view open follows it (the user's principle: the click gets its response)
click(C, 330, 300);
ok(box.following() === C && box.followed.length === 2 && !!S.row, 'with a shot view open a click on another vehicle follows it; the view stays open', box.followed.length);
// 2c. the target where the view cannot pin (no Hits' scene: the replay-only mode) - the click follows it too
S.pins = false; click(B, 335, 300); S.pins = true;
ok(box.following() === B && box.followed.length === 3, 'the target follows when the view has no pin to place', box.followed.length);
// 3. the shot view left (shot-view.js close: S.row = null; the module stays): the click follows again - the user's case
S.row = null;
click(C, 340, 300);
ok(box.following() === C && box.followed.length === 4, 'after the shot view is left the scene click follows again (the user\'s case on 1.40)', box.followed.length);
// a drag is no click
box.under = A; clock.now += 1000;
fire('pointerdown', { button: 0, shiftKey: false, clientX: 100, clientY: 100, pointerId: 1 });
fire('pointermove', { clientX: 140, clientY: 120, buttons: 1, pointerId: 1 });
fire('pointerup', { button: 0, clientX: 140, clientY: 120, pointerId: 1 });
ok(box.following() === C, 'a drag (orbit) over a vehicle does not follow it');

// the facts the guard rests on: the module is never dropped, its open state is shot-view.js's active()
ok(/if \(shotView \|\| !window\.BullbaShotView/.test(PB) && !/\bshotView = null;/.test(PB.slice(PB.indexOf('function shotViewer'))), 'shotViewer keeps one shot view module for the page\'s life');
ok(/active: function \(\) \{ return !!S\.row; \}/.test(SV) && /S\.mode = null; S\.row = null;/.test(SV), 'shot-view.js: open while a row is shown; close clears the row');
console.log('scene click follow: ' + passed + ' passed');
