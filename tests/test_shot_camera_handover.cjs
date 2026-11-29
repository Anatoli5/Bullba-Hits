// Two wishes of the user on the Replays shot view (29.11), on the REAL code of web/playback/shot-view.js and
// web/playback/playback.js:
// (1) the open shot's OTHER vehicle (the target of an outgoing row, the shooter of an incoming one) is marked in the team
//     lists - the row's own direction arrow on its tile (playback.js tileMarks, shots-panel.js marks/other); none with no shot
//     open or when the replay names no such vehicle; the list scrolls to it only if it scrolls (showInList);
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
  const pg = new Function('page', 'shotView', 'var follow = null, followSmooth, followKey, followGlide, followSrcShown;\n' +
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

// ---- (1) the other vehicle's mark ------------------------------------------------------------------------------------
const box = { document: { createElement: () => ({ setAttribute() {}, appendChild() {} }) } };
box.window = box;
vm.runInNewContext(read('hit-rows.js'), box);
vm.runInNewContext(read('playback/shots-panel.js'), box);
const R = box.BullbaRows, P = box.BullbaShotsPanel;
// 29.11 after 1.41: the mark is one of the team tiles' marks (playback.js tileMarks over shots-panel.js marks; the playback
// marks and the shots button's two meanings: tests/test_team_marks.cjs) - here the open shot's other vehicle, as in 1.41
function marker(row, ids) {
  const fxById = {}; (ids || [1, 2, 3]).forEach((id) => { fxById[id] = { role: id === 1 ? 'own' : id === 2 ? 'enemy' : 'ally' }; });
  const shotView = row === undefined ? null : { active: () => !!row, row: () => row };
  const m = new Function('shotView', 'fxById', 'battle', 't', 'BullbaShotsPanel', takeFunction(PB, 'sideOf') + '\n' + takeFunction(PB, 'tileMarks') + '\nreturn tileMarks();')(shotView, fxById, null, 0, P);
  const id = Object.keys(m.by).filter((k) => m.by[k].arrow)[0];
  return id == null ? null : { id: +id, key: m.by[id].of.key, glyph: R.dirGlyph(m.by[id].arrow), side: m.by[id].side, tip: m.by[id].tip };
}
const out = { view: 'outgoing', shooter: 1, target: 2, key: 's7', hits: [{ target: 2, damage: 300, points: [] }] };
const inc = { view: 'incoming', shooter: 2, target: 1, key: 'h4', hits: [{ target: 1, damage: 0, points: [] }] };
ok('an outgoing shot open: the target tile gets the arrow of the row in its colour (the team of the shooter)', () => {
  const m = marker(out);
  assert.deepStrictEqual([m.id, m.key, m.glyph, m.side], [2, 's7', R.dirGlyph('outgoing'), 'ally']);
  assert.ok(/^Target of the open shot\n/.test(m.tip));
});
ok('an incoming hit open: the shooter tile, the incoming arrow, the enemy colour', () => {
  const m = marker(inc);
  assert.deepStrictEqual([m.id, m.glyph, m.side], [2, R.dirGlyph('incoming'), 'enemy']);
  assert.ok(/^Shooter of the open shot\n/.test(m.tip));
});
ok('an outgoing row names the target of the hit the view shows (its damaging one), as the shot view does', () => {
  const two = { view: 'outgoing', shooter: 1, target: 2, key: 's8', hits: [{ target: 2, damage: 0, points: [] }, { target: 3, damage: 120, points: [] }] };
  assert.strictEqual(marker(two).id, 3);
  assert.strictEqual(P.other(two).id, P.shownHit(two).target);
});
ok('no arrow: no view open (and no battle), the view closed, a shooter the replay does not name, a shot that met nothing, a vehicle not in the lists', () => {
  assert.strictEqual(marker(undefined), null);
  assert.strictEqual(marker(null), null);
  assert.strictEqual(marker({ view: 'incoming', shooter: null, target: 1, key: 'h5', hits: [{ target: 1, damage: 0, points: [] }] }), null);
  assert.strictEqual(marker({ view: 'outgoing', shooter: 1, target: null, key: 's9', hits: [] }), null);
  assert.strictEqual(marker(out, [1, 3]), null);
});
ok('the team list refreshes the mark from tileMarks and scrolls once a new open shot names the tile', () => {
  const rl = takeFunction(PB, 'renderList');
  assert.ok(/var mk = tileMarks\(\);/.test(rl) && /row\.shot\.hidden = mkKey == null;/.test(rl) && /if \(mk\.open\) showInList\(row\.el\.parentNode, row\.el\)/.test(rl));
  assert.ok(/shotMk\.className = 'veh-shot outcome-dir';/.test(rl) && /shotMk\.hidden = true;/.test(rl));
  assert.ok(/dirGlyph\(view\),'outcome-dir'/.test(read('hit-rows.js')), 'the corner arrow of the row and the mark: one glyph owner');
  assert.ok(/\.veh-shot\[data-side=ally\]\{/.test(read('rows.css').replace(/\.hit\[data-side=ally\] \.outcome-dir,\.hit\[data-side=ally\] \.hit-damage,/, '')) &&
    /\.hit\[data-side=enemy\] \.outcome-dir,\.hit\[data-side=enemy\] \.hit-damage,\.veh-shot\[data-side=enemy\]\{color:var\(--red\)\}/.test(read('rows.css')), 'the colours of the row, one rule');
});
ok('showInList: a list that does not scroll is left alone; one that scrolls shows the tile, no more than needed', () => {
  const showInList = new Function(takeFunction(PB, 'showInList') + '\nreturn showInList;')();
  const fixed = { scrollHeight: 200, clientHeight: 200, scrollTop: 0 };
  showInList(fixed, { offsetTop: 180, offsetHeight: 30 }); assert.strictEqual(fixed.scrollTop, 0);
  const list = { scrollHeight: 600, clientHeight: 200, scrollTop: 0 };
  showInList(list, { offsetTop: 300, offsetHeight: 30 }); assert.strictEqual(list.scrollTop, 130, 'below: its bottom at the box\'s bottom');
  showInList(list, { offsetTop: 150, offsetHeight: 30 }); assert.strictEqual(list.scrollTop, 130, 'in view: unmoved');
  showInList(list, { offsetTop: 40, offsetHeight: 30 }); assert.strictEqual(list.scrollTop, 40, 'above: its top at the box\'s top');
});
console.log('shot camera hand-over and other-vehicle mark: ' + passed + ' passed');
