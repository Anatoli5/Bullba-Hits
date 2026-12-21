// Two wishes of the user on the Replays shot view (29.11), on the REAL code of web/playback/shot-view.js and
// web/playback/playback.js:
// (1) the open shot's OTHER vehicle (the target of an outgoing row, the shooter of an incoming one): shots-panel.js other
//     (its arrow on the team tile, 1.41, removed 29.11 after 1.42 - tests/test_team_marks.cjs);
// (2) WHO DRIVES THE CAMERA: a click on a team tile during a shot view did nothing - the view's first person returned
//     from placeCamera before the follow was looked at. Now a follow the user asks for takes the camera from the view
//     (playback.js setFollow -> shot-view.js followed) and the view stays open; Look back and Replay episode take it back
//     (takeCamera -> o.take); Replay episode into the camera state the follow found.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const SV = read('playback/shot-view.js'), PB = read('playback/playback.js');
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }

// ---- (2) the hand-over ---------------------------------------------------------------------------------------------
// the shot view's camera functions as written, over a stub of its state, its camera and the page's hooks
function V3(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
V3.prototype.clone = function () { return new V3(this.x, this.y, this.z); };
V3.prototype.add = function () { return this; };
V3.prototype.applyQuaternion = function () { return this; };
V3.prototype.copy = function (v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; };
function rig() {
  const page = { follow: null, orbits: 0, takes: 0 };
  const cam = { fov: 30, zoom: 1, position: new V3(1, 2, 3), quaternion: {}, updateProjectionMatrix() {}, updateMatrixWorld() {} };
  const S = { row: { shooter: 1, target: 2, key: 's1' }, target: 2, mode: 'hits', viewer: { holdShot() {} }, haveA: true, alt: null,
    fp: true, lock: true, flip: false, manualLine: false, lookLine: false, line: { t: 10 }, view: { kind: 'camera' },
    saved: { fov: 50, zoom: 1 }, t: 11, u: 0.4 };
  const o = { camera: cam, orbit: null, take: null, seek() {}, speed() {}, play() {}, recorded() { return 40; } };
  const body = ['release', 'panned', 'followed', 'takeCamera', 'owns', 'lookBack', 'episode', 'camera'].map((n) => takeFunction(SV, n)).join('\n');
  const sv = new Function('S', 'o', 'T', 'pose', 'fpPos', 'fpQ', 'fpLook', 'fpFocus', 'G', 'FOCUS_FLOOR', 'SPEED',
    'function syncTop() {} function altStop() {} function lineStart() { return 0; } function grounded(v) { return v; }\n' +
    'function focusScene(v) { return v; } function linePose() { pose.position = "line"; pose.quaternion = {}; return pose; }\n' +
    body + '\nreturn { release: release, panned: panned, followed: followed, takeCamera: takeCamera, owns: owns, lookBack: lookBack, episode: episode, camera: camera, active: function () { return !!S.row; } };')(
    S, o, { Vector3: V3 }, {}, new V3(), {}, new V3(), new V3(), {}, 1, 1);
  // the page's follow: setFollow and followFromList as written, its helpers stubbed
  const pg = new Function('page', 'shotView', 'var fp = null, follow = null, followSmooth, followKey, followGlide, followSrcShown;\n' +
    'function followPoint() { return { x: 0, y: 0, z: 0 }; } function followWarn() {} function renderList() {}\n' +
    takeFunction(PB, 'setFollow') + '\n' + takeFunction(PB, 'followFromList') +
    '\nreturn { setFollow: function (r) { setFollow(r); page.follow = follow; }, fromList: function (r) { followFromList(r); page.follow = follow; }, get: function () { return follow; } };')(page, sv);
  // orbitFrom's first act is setFollow(null) (playback.js); the page's take is setFollow(null) (shotViewer's options)
  o.orbit = function () { page.orbits++; pg.setFollow(null); };
  o.take = function () { page.takes++; pg.setFollow(null); };
  return { S, o, sv, pg, page };
}
const driven = (p) => !!(p && (p.position || p.focus));

ok('the page\'s orbit hand-over and the take hook are the ones the rig uses', () => {
  assert.ok(/function orbitFrom\(eye, at\) \{\s*setFollow\(null\);/.test(PB), 'orbitFrom starts with setFollow(null)');
  assert.ok(/take: function \(\) \{ setFollow\(null\); \}/.test(PB), 'shotViewer gives the view its take hook');
  assert.ok(/if \(shotView\) shotView\.followed\(!!r\);\s*follow = r;/.test(takeFunction(PB, 'setFollow')), 'setFollow asks the view before the follow changes');
  // placeCamera: a pose with a position returns before the follow; with none, the follow drives
  const pc = takeFunction(PB, 'placeCamera');
  assert.ok(pc.indexOf('shotView.camera(t)') > 0 && pc.indexOf('if (sp && sp.position)') < pc.indexOf('var p = follow ? followPoint(follow)'));
});
ok('a shot view in its first person drives the camera (the case the tile was dead in)', () => {
  const { sv } = rig();
  assert.ok(driven(sv.camera(11)), 'the first person pose');
});
ok('a tile click with a shot view open: the camera follows that vehicle, the view stays open and no longer drives', () => {
  const { S, sv, pg, page } = rig(), C = { v: { id: 3 } };
  pg.fromList(C);
  assert.strictEqual(pg.get(), C, 'followed (the orbit hand-over inside did not drop the new follow)');
  assert.ok(sv.active() && S.row, 'the shot view is still open');
  assert.ok(!S.fp && !S.lock, 'its first person and its lock on the target given up');
  assert.ok(!driven(sv.camera(11)), 'placeCamera gets no pose from the view: the follow drives');
  assert.strictEqual(page.orbits, 1, 'the lens and eye handed to the orbit once (release)');
  // another tile: the follow moves on, the view keeps the camera state it had before the first follow
  const D = { v: { id: 4 } }; pg.fromList(D);
  assert.strictEqual(pg.get(), D);
  assert.ok(S.followedFrom && S.followedFrom.fp === true && S.followedFrom.lock === true, 'the state before the follow kept');
});
ok('Replay episode gives the camera back: the follow ends, the view drives again as before the follow', () => {
  const { S, sv, pg, page } = rig();
  pg.fromList({ v: { id: 3 } });
  sv.episode(true);
  assert.strictEqual(pg.get(), null, 'the follow ended (o.take)');
  assert.strictEqual(page.takes, 1);
  assert.ok(S.fp && S.lock && !S.followedFrom, 'its first person back');
  assert.ok(driven(sv.camera(11)), 'the view drives the camera again');
});
ok('Look back gives the camera back too: onto the shot\'s line, looking back', () => {
  const { S, sv, pg } = rig();
  pg.fromList({ v: { id: 3 } });
  sv.lookBack();
  assert.strictEqual(pg.get(), null);
  assert.ok(S.fp && S.flip && S.lookLine);
  assert.ok(driven(sv.camera(11)));
});
ok('a follow ended by the user (a pan, a second click) leaves the camera free: Replay episode then keeps it where he left it', () => {
  const { S, sv, pg, page } = rig(), C = { v: { id: 3 } };
  pg.fromList(C);
  pg.fromList(null);   // the tile's second click (followFromList(null)), or a pan's setFollow(null)
  assert.ok(!S.followedFrom);
  sv.episode(true);
  assert.ok(!S.fp && page.takes === 0, 'the free camera stays (the Replay episode keep rule of 20.11)');
});
ok('a follow asked for while the view was being made survives the opening episode', () => {
  const { S, sv, pg } = rig(), C = { v: { id: 3 } };
  pg.fromList(C);
  sv.episode(false);   // open() -> the scene arrives -> episode()
  assert.strictEqual(pg.get(), C);
  assert.ok(!S.fp && S.followedFrom, 'not reset to the first person');
});
ok('a scene click: the view owns its target only where it can pin; never another vehicle', () => {
  const { S, sv } = rig();
  assert.strictEqual(sv.owns(2), true);
  assert.strictEqual(sv.owns(3), false);
  S.mode = 'replay'; assert.strictEqual(sv.owns(2), false, 'no Hits scene: no pin, the click follows');
  S.mode = 'hits'; S.row = null; assert.strictEqual(sv.owns(2), false, 'no view open');
});
ok('closing the view forgets the follow\'s hand-over; the scene click asks owns', () => {
  assert.ok(/S\.followedFrom = null;\s*S\.mode = null; S\.row = null;/.test(takeFunction(SV, 'close')));
  assert.ok(/shotView\.active\(\) && shotView\.owns\(r\.v\.id\)/.test(PB));
  assert.ok(/followed: followed, owns: owns/.test(SV));
});

// ---- (1) the open shot's other vehicle --------------------------------------------------------------------------------
// 29.11 after 1.42 (the user): the arrow on the other vehicle's tile is gone with all marks on the tiles (the shot chips
// beside them and the hovered row's 'linked' tile instead: tests/test_team_marks.cjs); shots-panel.js other(row) still
// names the row's other vehicle - the one the row's hover lights - as the shot view takes it
const box = { document: { createElement: () => ({ setAttribute() {}, appendChild() {} }) } };
box.window = box;
vm.runInNewContext(read('hit-rows.js'), box);
vm.runInNewContext(read('playback/shots-panel.js'), box);
const P = box.BullbaShotsPanel;
ok('other(row): an outgoing row names the target of the hit the view shows (its damaging one), an incoming one its shooter, none when the replay names none', () => {
  const two = { view: 'outgoing', shooter: 1, target: 2, key: 's8', hits: [{ target: 2, damage: 0, points: [] }, { target: 3, damage: 120, points: [] }] };
  assert.strictEqual(P.other(two).id, 3);
  assert.strictEqual(P.other(two).id, P.shownHit(two).target);
  assert.strictEqual(P.other({ view: 'incoming', shooter: 2, target: 1, key: 'h4', hits: [{ target: 1, damage: 0, points: [] }] }).id, 2);
  assert.strictEqual(P.other({ view: 'incoming', shooter: null, target: 1, key: 'h5', hits: [] }), null);
  assert.strictEqual(P.other({ view: 'outgoing', shooter: 1, target: null, key: 's9', hits: [] }), null);
  assert.ok(!/function (tileMarks|showInList)\(/.test(PB), 'the 1.41 mark and its list scroll are gone');
});
console.log('shot camera hand-over and other-vehicle mark: ' + passed + ' passed');
