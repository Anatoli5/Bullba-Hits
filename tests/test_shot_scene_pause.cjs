// D-140 (BACKLOG 164; the user in the game on build 1.50, 12.12.2026): in the replay player, while the shot view's scene of a
// shot plays - the camera flying along the shell's line -, Space did nothing and the time bar's wheel step (0.1 s) did not
// step it; worst on a shot that hit no vehicle: the tracer gone at once, the camera playing its flight, the moment never
// caught "neither by pause nor frame by frame".
// His case: his own shot that hit no vehicle - Fisherman's Bay, 84.945 s, 154.6 m into the scenery, the tracer and its end
// in the same server tick (the shot row of tests/fixtures-local/tracer-reach-2026-11-23, battle 2314037323278460031-
// da8c78fa78ef, his vehicle 540483267; the numbers are copied here so the test runs without the local fixture).
// The REAL code: web/playback/playback.js togglePlay and the frame loop's clock line; web/playback/shot-view.js episode,
// clamp, camera/linePose (the eye), flightLine (the dashed line and the shell's dot), heldPose; web/slider-wheel.js stepped
// (the time bar's notch). Played at 60 frames a second with a wall clock of its own.
// Wanted: pause pressed mid-flight stops the scene's time, the camera and the tracer; a notch back and forward moves the
// scene's time by one step and the camera and the tracer follow; at the scene's end it stands still with the line whole,
// and does not leave by itself while paused; played on, it leaves and the user's speed comes back.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), WEB = path.join(ROOT, 'web');
const {takeFunction} = require(path.join(ROOT, 'tools', 'verdicts_offline.cjs'));
const SV_SRC = fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8');
const PB_SRC = fs.readFileSync(path.join(WEB, 'playback', 'playback.js'), 'utf8');

// his shot row (battle.shots: t, shooter, kind, start xyz, velocity xyz, gravity, tracer end t, end xyz, ...)
const SH = [84.945, 540483267, 0, 30.982, 19.656, -30.818, -169.82, 1.798, 821.281, 7.4868, 84.945, -0.317, 19.855, 120.549, 2, 152];
const FIX = path.join(ROOT, 'tests', 'fixtures-local', 'tracer-reach-2026-11-23', 'episodes.json');
if (fs.existsSync(FIX)) {
  const F = JSON.parse(fs.readFileSync(FIX, 'utf8')), b = F.battles['2314037323278460031-da8c78fa78ef'];
  const r = b && b.rows.find((x) => x.t === 84.945 && x.shooter === b.own);
  if (!r || r.hit || JSON.stringify(r.shot) !== JSON.stringify(SH)) throw new Error('his shot row no longer matches the fixture');
}

const sb = {console};
sb.window = sb; sb.self = sb; sb.globalThis = sb;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(WEB, 'vendor', 'three.min.js'), 'utf8'), sb);
if (!sb.THREE) sb.THREE = sb.window.THREE;
vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'battle.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WEB, 'slider-wheel.js'), 'utf8'), sb);
sb.SH = SH;

function num(name) { const m = new RegExp('\\b' + name + ' = ([\\d.]+)').exec(SV_SRC); if (!m) throw new Error('no ' + name); return m[1]; }
function cutMaybe(src, name) { try { return takeFunction(src, name); } catch (e) { return ''; } }
const clockLine = /if \(playing\) \{ var t0 = t; t \+= dt \* speed;[^\n]*\}/.exec(PB_SRC);
if (!clockLine) throw new Error('playback.js frameBody: the clock line is not found');
const playHook = /play: (function \(on\) \{ if \(!!on !== playing\) togglePlay\(\); \})/.exec(PB_SRC);
if (!playHook) throw new Error('playback.js shotViewer: the play hook is not found');

vm.runInContext([
  'var T = THREE, root = window, PB = PlaybackBattle, ARTY = BullbaShotView.arty, shellTau = ARTY.shellTau, episodeEnd = ARTY.episodeEnd;',
  ['LINE_MIN', 'LINE_NEAR', 'STUB', 'STUB_EYE', 'AFTER', 'BEFORE', 'SPEED', 'BACK_FRAME'].map((n) => 'var ' + n + ' = ' + num(n) + ';').join(' '),
  // shot-view.js's closure, the parts the scene's clock runs through (a missing one is the code of before the fix)
  ['shotLine', 'lineLook', 'lineStart', 'prepareLens', 'backReach', 'scenePt', 'linePose', 'camera', 'flightOn', 'drawsShot', 'flightLine',
    'clamp', 'episode', 'takeCamera', 'heldPose', 'sceneEnd', 'lineFlight', 'travelTime'].map((n) => cutMaybe(SV_SRC, n)).join('\n'),
  // playback.js: the play button and the clock
  takeFunction(PB_SRC, 'playLook'), takeFunction(PB_SRC, 'togglePlay'),
  'function frameClock(dt) { ' + clockLine[0] + ' }',
  'var PLAY_ICON = "play", PAUSE_ICON = "pause", playBtn = { setAttribute: function () {} }; function $(id) { return playBtn; }',
  'var wall = 1000; function wallNow() { return wall; }',
  'function shellClock() { return false; } function altStop() {} function syncTop() {} function reconShow() {} function focusScene() { return null; }',
  'var closed = 0, speeds = [];',
  'function close(reopen) { closed++; S.row = null; S.armed = false; if (!reopen) o.speed(null); }',
  'var pose = {}, fpPos = new T.Vector3(), fpQ = new T.Quaternion(), fpLook = new T.Vector3(), fpFocus = new T.Vector3(), G = new T.Matrix4();',
  'var lineEye = new T.Vector3(), lineQ = new T.Quaternion(), lineM = new T.Matrix4(), UP = new T.Vector3(0, 1, 0), lineAt = new T.Vector3(), lineBack = new T.Vector3();',
  'var flightPos = new Float32Array(97 * 3), flightMat = {}, flightScene = {}, lastReach = null;',
  'var flightGeo = { a: { lineDistance: { array: new Float32Array(97) }, position: {} }, getAttribute: function (k) { return this.a[k]; }, setDrawRange: function () {} };',
  'function shellDot(L, gr) { lastReach = gr.reach; }',
  'var t = 0, playing = true, speed = 2, tEnd = 900;',   // the user's replay plays at x2 when he opens the shot
  'var shotView = { clamp: function (a, b) { return clamp(a, b); } };',
  'var o = { battle: { shots: [SH] }, trajectory: function (i) { return PB.trajectory(SH, null, {}); },',
  '  vehicle: function (id) { return { v: { own: true } }; }, delay: function () { return 0; }, targetBounds: null, gunAt: function () { return null; },',
  // his own camera recorded over the episode: 3 m behind and 1.5 m over the muzzle, looking down the shot
  '  recorded: function (id, at, p, q) { p.set(SH[3], SH[4] + 1.5, -SH[5] - 3); q.identity(); return 40; },',
  '  camera: { fov: 60, aspect: 16 / 9, position: new T.Vector3() }, renderer: { autoClear: true, render: function () {} },',
  '  seek: function (x) { t = Math.min(tEnd, Math.max(0, x)); }, play: ' + playHook[1] + ',',
  '  speed: function (v) { speeds.push(v); if (v == null) speed = 2; else speed = v; }, take: function () {} };',
  // the row as the shots panel hands it (no hit), opened as shot-view.js open does, then its episode
  'var row = { t: SH[0], shooter: SH[1], target: null, hits: [], shot: { index: 0, start: [SH[3], SH[4], SH[5]], end: [SH[11], SH[12], SH[13]], tEnd: SH[10] } };',
  'var S = { row: row, hitT: null, stop: row.shot.tEnd, start: Math.max(0, row.t - BEFORE), target: null, mode: "wait", view: { kind: "camera", words: "" },',
  '  fp: true, lock: true, lastPose: null, flip: false, shellPace: null, glide: null, zoomFov: null, endU: null, manualLine: false, travelLast: null, lookLine: false,',
  '  stopAt: null, arrivedAt: null, glided: false, saved: { fov: 60, zoom: 1 } };',
  'S.line = shotLine(row); S.u = lineStart(); S.t = S.start;',
  'o.play(false); o.seek(S.start); episode(false);',
  'var slider = { step: "0.1", min: "0", max: String(tEnd), value: "0" };',
  'function frame() { wall += 1000 / 60; frameClock(1 / 60); lastReach = null; var p = camera(t); flightLine();',
  '  return { t: t, playing: playing, eye: p && p.position ? p.position.toArray() : null, q: p && p.quaternion ? p.quaternion.toArray() : null, reach: lastReach, closed: closed }; }',
  'function look() { var p = camera(t); lastReach = null; flightLine(); return { t: t, playing: playing, eye: p && p.position ? p.position.toArray() : null, q: p && p.quaternion ? p.quaternion.toArray() : null, reach: lastReach, closed: closed }; }',
  'function space() { togglePlay(); }',   // playback.js keydown: Space -> togglePlay()
  // the time bar's notch: slider-wheel.js step with live(el) = t, then #slider.oninput (t = value), and the next frame
  'function notch(dir) { slider.value = String(t); var now = BullbaSliderWheel.stepped(slider, dir); if (now !== null) { slider.value = String(now); t = +slider.value; } return frame(); }',
].join('\n'), sb);

const H = sb;
let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) { pass++; process.stdout.write('ok   ' + name + '\n'); }
  else { fail++; process.stdout.write('FAIL ' + name + (info ? '  [' + info + ']' : '') + '\n'); }
}
const same = (a, b) => a && b && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const END = [SH[11], SH[12], -SH[13]];

check('the episode starts playing at x' + vm.runInContext('SPEED', sb) + ', 2 s before the shot', H.playing === true && Math.abs(H.t - (SH[0] - 2)) < 1e-9 && H.speed === 1);
// play to 6 frames past the shot (0.1 s): the shell is in flight (about 0.18 s for 154.6 m), the eye early in its travel
let f = null;
for (let i = 0; i < 2000 && !(f && f.reach != null); i++) f = H.frame();
const shotFrame = f;
for (let i = 0; i < 6; i++) f = H.frame();
const flying = f;
check('6 frames past the shot the shell is in flight (the line part-grown)', flying.reach > 0 && flying.reach < 1, 'reach ' + flying.reach);
check('the page is playing then (the scene plays on the page clock)', flying.playing === true, 'playing ' + flying.playing + ', t ' + flying.t + ', shot ' + SH[0]);

// Space mid-flight
H.space();
check('Space mid-flight pauses the page clock', H.playing === false, 'playing ' + H.playing);
const held = H.frame();
let still = true, why = '';
for (let i = 0; i < 60; i++) {
  const g = H.frame();
  if (g.t !== held.t) { still = false; why = 't ' + held.t + ' -> ' + g.t; break; }
  if (!same(g.eye, held.eye) || !same(g.q, held.q)) { still = false; why = 'camera moved ' + dist(g.eye, held.eye).toFixed(3) + ' m at frame ' + i; break; }
  if (g.reach !== held.reach) { still = false; why = 'tracer ' + held.reach + ' -> ' + g.reach; break; }
}
check('paused, a second of frames moves neither the scene\'s time, nor the camera, nor the tracer', still, why);
check('paused mid-flight the tracer still stands part-grown', held.reach > 0 && held.reach < 1, 'reach ' + held.reach);

// the wheel: a notch back, a notch forward
const back = H.notch(-1);
check('a notch back moves the scene\'s time back by at most one step (0.1 s)', back.t < held.t && held.t - back.t <= 0.1 + 1e-9, held.t + ' -> ' + back.t);
check('...the tracer follows back (shorter or not yet fired)', back.reach == null || back.reach < held.reach, 'reach ' + held.reach + ' -> ' + back.reach);
const fwd = H.notch(1);
check('a notch forward moves it forward by one step', fwd.t > back.t && fwd.t - back.t <= 0.1 + 1e-9, back.t + ' -> ' + fwd.t);
const fwd2 = H.frame();
for (let i = 0; i < 30; i++) H.frame();
const fwd3 = H.frame();
check('after the step, paused frames keep the camera and the tracer where the step put them', same(fwd2.eye, fwd3.eye) && fwd2.reach === fwd3.reach && same(fwd.eye, fwd2.eye),
  fwd2.eye && fwd3.eye ? 'moved ' + dist(fwd2.eye, fwd3.eye).toFixed(3) + ' m, reach ' + fwd2.reach + ' -> ' + fwd3.reach : 'no pose');
H.notch(-1); const again = H.notch(1);
check('the same moment shows the same camera and tracer whenever it is reached (the scene is a function of the clock)', again.t === fwd.t && same(again.eye, fwd.eye) && again.reach === fwd.reach,
  again.eye && fwd.eye ? 't ' + again.t + '/' + fwd.t + ', ' + dist(again.eye, fwd.eye).toFixed(3) + ' m, reach ' + again.reach + '/' + fwd.reach : 'no pose');
const along = (g) => dist(g.eye, END);
check('the camera follows the steps: farther from the shell\'s end after a step back than after the step forward', along(back) > along(fwd) + 1e-6,
  along(back).toFixed(3) + ' vs ' + along(fwd).toFixed(3));

// play on to the scene's end
H.space();
let g = null, n = 0;
for (; n < 600; n++) { g = H.frame(); if (!g.playing || g.closed) break; }
check('played on, the scene stops by itself (not left)', g && !g.playing && !g.closed, g && ('playing ' + g.playing + ', closed ' + g.closed));
check('at its stop the line is whole', g && g.reach === 1, g && 'reach ' + g.reach);
check('at its stop the eye has ended its travel (it stands still afterwards)', g && (() => { const a = H.frame(); for (let i = 0; i < 60; i++) H.frame(); const b = H.frame(); return same(a.eye, b.eye) && same(a.eye, g.eye); })());
let quiet = true;
for (let i = 0; i < 180; i++) if (H.frame().closed) { quiet = false; break; }
check('paused at the end, three seconds of frames do not leave the scene', quiet);
check('the shooter is held at the shot while the scene stands', H.heldPose(SH[1], H.t) != null, 'held ' + H.heldPose(SH[1], H.t));
H.space();
let left = false;
for (let i = 0; i < 200; i++) if (H.frame().closed) { left = true; break; }
check('played on past the end, it leaves by itself', left);
check('leaving puts the user\'s speed back (x2)', H.speed === 2 && H.speeds[H.speeds.length - 1] === null, 'speed ' + H.speed);
check('leaving keeps the play state the user set (playing)', H.playing === true);

process.stdout.write('test_shot_scene_pause: ' + pass + ' passed, ' + fail + ' failed\n');
if (fail) process.exit(1);
