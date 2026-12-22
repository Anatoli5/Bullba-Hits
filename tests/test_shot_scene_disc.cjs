// D-141 (BACKLOG 170; the user, 12.12.2026): in the replay player's shot scene the shell's point stood outside the thick
// (server) ring - he suspected shots that went into the ground or an obstacle. Measured on his stored battles
// (outputs/thick-circle-outside-2026-12-12.md §4): the scene drew a SCREEN ring of a fixed angle around the straight server
// axis, so the gravity drop moved the end off it, and as the eye travelled along the shell's arc the end left it: at the
// last frame of a shot that hit nothing 4 977 of 5 426 ends stood outside, median 18 radii.
// His case: Prokhorovka 12.12.2026 20:12 (battle 2327948593503006992-ddb531f808ba), his own shot at 20:15:55 (tracer s82)
// that hit no vehicle and exploded 80 m out (the numbers below; tests/fixtures-local/thick-ring-2026-12-12 when present).
// Wanted: the ring is the circle the shell was placed in, as Bullba Hits draws it - the shell's point q radii from its
// centre, q = the launch velocity against the server update's vector over its dispersion - at release, in flight and at the
// scene's end, from wherever the eye stands.
// The REAL code: web/playback/shot-view.js hud (the HUD frame), aimHud (its drawing), discOf, and the scene's camera
// (camera, linePose, episode); web/shot-context.js. Played at 60 frames a second; the ring is measured as DRAWN, on the
// HUD canvas: the end's screen point against the drawn closed curve.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), WEB = path.join(ROOT, 'web');
const {takeFunction} = require(path.join(ROOT, 'tools', 'verdicts_offline.cjs'));
const SV_SRC = fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8');

// his shot (Bullba Hits' stored tracer s82, its explosion, and the replay's server update the shell left by), the battle
// clock from the replay's start
const START = 218588.55902235478;
const TR = {gameTime: 218769.77401869267, origin: [8.295381546020508, 12.904237747192383, -13.03298568725586],
  velocity: [471.5856018066406, -8.353670120239258, 565.00732421875], gravity: 6.27839994430542};
const UPD = {origin: [8.30128288269043, 12.903787612915039, -13.037943840026855], vector: [474.0856018066406, -15.159196853637695, 562.7691040039062],
  dispersionAngle: 0.01471357885748148, gameTime: 218769.67402784794};
const END = {gameTime: 218769.77401869267, position: [59.38461685180664, 11.960000991821289, 48.177093505859375]};
const FIX = path.join(ROOT, 'tests', 'fixtures-local', 'thick-ring-2026-12-12', 'shot.json');
if (fs.existsSync(FIX)) {
  const F = JSON.parse(fs.readFileSync(FIX, 'utf8'));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(F.tracer.origin, TR.origin) || !same(F.tracer.velocity, TR.velocity) || !same(F.tracer.shotUpdate.vector, UPD.vector) || !same(F.end.position, END.position))
    throw new Error('his shot no longer matches the fixture');
}
const T0 = TR.gameTime - START, TE = END.gameTime - START;
// the shot row as battle.js shotRows makes it (t, shooter, ricochet, start, velocity, gravity, tracer end t, end)
const SH = [T0, 543577958, 0].concat(TR.origin, TR.velocity, [TR.gravity, TE], END.position);
// the oracle: the shell's offset from the server's axis in its radii (tan of the angle over the dispersion angle)
const Q = (() => {
  const n = Math.hypot.apply(null, UPD.vector), v = Math.hypot.apply(null, TR.velocity);
  const c = (UPD.vector[0] * TR.velocity[0] + UPD.vector[1] * TR.velocity[1] + UPD.vector[2] * TR.velocity[2]) / (n * v);
  return Math.tan(Math.acos(Math.min(1, c))) / UPD.dispersionAngle;
})();

const sb = {console};
sb.window = sb; sb.self = sb; sb.globalThis = sb;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(WEB, 'vendor', 'three.min.js'), 'utf8'), sb);
if (!sb.THREE) sb.THREE = sb.window.THREE;
vm.runInContext(fs.readFileSync(path.join(WEB, 'shot-context.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'battle.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8'), sb);
sb.document = { createElement: () => ({ hidden: false, width: 0, height: 0, getContext: () => sb.HUD2D }) };   // the HUD's canvas (aimHud)
sb.SH = SH; sb.SERVER = new Float32Array([UPD.gameTime - START].concat(UPD.origin, UPD.vector, [UPD.dispersionAngle]));

function num(name) { const m = new RegExp('\\b' + name + ' = ([\\d.e-]+)').exec(SV_SRC); if (!m) throw new Error('no ' + name); return m[1]; }
function line(re, what) { const m = re.exec(SV_SRC); if (!m) throw new Error('shot-view.js: no ' + what); return m[0]; }
function cutMaybe(src, name) { try { return takeFunction(src, name); } catch (e) { return ''; } }
// 0x1a samples over the episode (13 fields, battle.js aimFields): the cursor and the server marker at the shell's end, the
// server flag on - only so that hud takes the own branch; their rings are dashed otherwise and not measured
const aim = [];
for (let t = T0 - 2.5; t < TE + 3; t += 0.1) aim.push(t, END.position[0], END.position[1], END.position[2], 0.5, END.position[0], END.position[1], END.position[2], 0, 0, 1, 0.5, 1);
sb.AIM = new Float32Array(aim); sb.NA = aim.length / 13;

vm.runInContext([
  'var T = THREE, root = window, PB = PlaybackBattle, ARTY = BullbaShotView.arty, shellTau = ARTY.shellTau, episodeEnd = ARTY.episodeEnd, serverRing = ARTY.serverRing;',
  ['LINE_MIN', 'LINE_NEAR', 'STUB', 'STUB_EYE', 'AFTER', 'BEFORE', 'SPEED', 'BACK_FRAME'].map((n) => 'var ' + n + ' = ' + num(n) + ';').join(' '),
  line(/var AIM_COLOUR = [^\n]*/, 'AIM_COLOUR'), line(/var DASH_SERVER = [^\n]*/, 'DASH_SERVER'),
  line(/var Q3 = new T\.Vector3\(\), R3 = [^\n]*/, 'Q3'), line(/var discRgb = [^\n]*/, 'discRgb'), line(/var AS = new Float32Array\(13\);/, 'AS'),
  ['shotLine', 'lineLook', 'lineStart', 'lineDepth', 'prepareLens', 'backReach', 'scenePt', 'linePose', 'camera', 'clamp', 'episode', 'takeCamera',
    'heldPose', 'sceneEnd', 'lineFlight', 'travelTime', 'shotClock', 'discOf', 'discColour', 'discRing', 'hud']
    .map((n) => cutMaybe(SV_SRC, n)).join('\n'),
  'var ALT_COLOUR = "#0ff", G = new T.Matrix4(), A = new T.Matrix4();',
  'function shellClock() { return false; } function altStop() {} function syncTop() {} function reconShow() {} function focusScene() { return null; } function flightOn() { return false; }',
  'function close() {} var playing = true, t = 0;',
  'var pose = {}, fpPos = new T.Vector3(), fpQ = new T.Quaternion(), fpLook = new T.Vector3(), fpFocus = new T.Vector3();',
  'var lineEye = new T.Vector3(), lineQ = new T.Quaternion(), lineM = new T.Matrix4(), UP = new T.Vector3(0, 1, 0), lineAt = new T.Vector3(), lineBack = new T.Vector3();',
  // the HUD canvas: every path drawn, with its dash, its arcs and its points
  'var paths = [], cur = null, dash = [];',
  'var hud2d = { setTransform: function () {}, clearRect: function () { paths = []; }, setLineDash: function (d) { dash = d.slice(); },',
  '  beginPath: function () { cur = { dash: dash.slice(), arcs: [], pts: [] }; paths.push(cur); }, arc: function (x, y, r) { cur.arcs.push([x, y, r]); },',
  '  moveTo: function (x, y) { cur.pts.push([x, y]); }, lineTo: function (x, y) { cur.pts.push([x, y]); }, stroke: function () {}, drawImage: function () {}, save: function () {}, restore: function () {} };',
  'window.HUD2D = hud2d;',
  'var cam = new T.PerspectiveCamera(60, 16 / 9, 0.1, 5000);',
  'var o = { battle: { shots: [SH], server: SERVER, ns: 1, aim: AIM, na: NA }, trajectory: function (i) { return PB.trajectory(SH, null, {}); },',
  '  vehicle: function (id) { return { v: { own: true } }; }, delay: function () { return 0; }, targetBounds: null, gunAt: function () { return null; },',
  '  recorded: function (id, at, p, q) { p.set(SH[3], SH[4] + 1.5, -SH[5] - 3); q.identity(); return 40; },',
  '  view: { appendChild: function () {} }, camera: cam, renderer: { domElement: { clientWidth: 1600, clientHeight: 900 } }, seek: function (x) { t = x; }, play: function (on) { playing = !!on; }, speed: function () {}, take: function () {} };',
  // the page's own drawing (aimHud), as create() takes it
  line(/var H = aimHud\(o\)[^\n]*/, 'aimHud').replace('aimHud(o)', 'BullbaShotView.aimHud(o)').replace(' hud2d = H.g,', ''),
  // the row as the shots panel hands it (no hit), opened as shot-view.js open does
  'var row = { t: SH[0], shooter: SH[1], target: null, hits: [], shot: { index: 0, start: [SH[3], SH[4], SH[5]], end: [SH[11], SH[12], SH[13]], tEnd: SH[10] } };',
  'var S = { row: row, hitT: null, stop: row.shot.tEnd, start: Math.max(0, row.t - BEFORE), target: null, mode: "replay", view: { kind: "camera", words: "" },',
  '  fp: true, lock: true, lastPose: null, flip: false, shellPace: null, glide: null, zoomFov: null, endU: null, manualLine: false, travelLast: null, lookLine: false,',
  '  stopAt: null, arrivedAt: null, glided: false, saved: { fov: 60, zoom: 1 }, disc: undefined };',
  'S.line = shotLine(row); S.u = lineStart(); S.t = S.start; t = S.start;',
  // one frame: the clock, the camera's pose, the HUD; the end\'s screen point and the thick ring\'s drawn paths
  'var endScene = new T.Vector3(SH[11], SH[12], -SH[13]);',
  'function frame(at) { t = at; var p = camera(t); if (!p || !p.position) return null; cam.position.copy(p.position);',
  '  if (p.quaternion) cam.quaternion.copy(p.quaternion); else if (p.look) cam.lookAt(p.look); cam.fov = p.fov || 60; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);',
  '  paths = []; hud(); var e = toScreen(endScene) ? [scr.x, scr.y] : null;',
  '  return { t: t, end: e, discs: paths.filter(function (q) { return q.dash.length === 2 && q.dash[0] === 14 && q.dash[1] === 8; }) }; }',
].join('\n'), sb);

// the end's place in the drawn closed curve: its distance from the curve's centre over the curve's reach in that direction
function qOnScreen(f) {
  const d = f.discs[0];
  let pts = d.pts;
  if (d.arcs.length) { const a = d.arcs[0]; pts = []; for (let i = 0; i <= 128; i++) pts.push([a[0] + a[2] * Math.cos(i / 64 * Math.PI), a[1] + a[2] * Math.sin(i / 64 * Math.PI)]); }
  if (pts.length < 8) return null;
  const c = pts.slice(0, -1).reduce((s, p) => [s[0] + p[0] / (pts.length - 1), s[1] + p[1] / (pts.length - 1)], [0, 0]);
  const e = f.end, dx = e[0] - c[0], dy = e[1] - c[1], r = Math.hypot(dx, dy);
  if (r < 1e-9) return 0;
  const ux = dx / r, uy = dy / r;
  let reach = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], sx = b[0] - a[0], sy = b[1] - a[1], den = ux * sy - uy * sx;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((a[0] - c[0]) * sy - (a[1] - c[1]) * sx) / den, w = ((a[0] - c[0]) * uy - (a[1] - c[1]) * ux) / den;
    if (s > 0 && w >= 0 && w <= 1) reach = Math.min(reach, s);
  }
  return reach < Infinity ? r / reach : null;
}

let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) { pass++; process.stdout.write('ok   ' + name + '\n'); }
  else { fail++; process.stdout.write('FAIL ' + name + (info ? '  [' + info + ']' : '') + '\n'); }
}
const H = sb;
vm.runInContext('episode(false);', sb);
const endT = vm.runInContext('sceneEnd()', sb);
check('his shot: the scene ends after the shot (hit nothing: the stop is the explosion)', endT > T0, 'end ' + endT + ', shot ' + T0);
const frames = [];
for (let at = T0; at <= endT + 1 / 60 + 1e-9; at += 1 / 60) {
  const f = H.frame(Math.min(at, endT));
  if (f && f.end && f.discs.length) frames.push({t: f.t, q: qOnScreen(f)});
}
check('the thick ring is drawn from the shot to the scene\'s end (' + frames.length + ' frames)', frames.length >= Math.floor((endT - T0) * 60) - 1, frames.length + ' frames over ' + (endT - T0).toFixed(3) + ' s');
const first = frames[0], last = frames[frames.length - 1], TOL = 0.03;
process.stdout.write('  q of the shell: ' + Q.toFixed(3) + ' radii; drawn at release ' + (first && first.q != null ? first.q.toFixed(3) : '-') + ', at the scene\'s end ' + (last && last.q != null ? last.q.toFixed(3) : '-') + '\n');
check('at release the end stands ' + Q.toFixed(2) + ' radii from the drawn ring\'s centre', first && first.q != null && Math.abs(first.q - Q) <= TOL, first && String(first.q));
check('at the scene\'s end, the eye 3 m from the end, it still stands ' + Q.toFixed(2) + ' radii from it', last && last.q != null && Math.abs(last.q - Q) <= TOL, last && String(last.q));
const worst = frames.reduce((m, f) => (f.q == null || Math.abs(f.q - Q) > Math.abs(m.q - Q) ? f : m), frames[0]);
check('in every frame between, the same (worst ' + (worst && worst.q != null ? worst.q.toFixed(3) : 'none') + ')', worst && worst.q != null && Math.abs(worst.q - Q) <= TOL, worst && ('t ' + worst.t.toFixed(3) + ' q ' + worst.q));
// no server update for the shot: no thick ring
vm.runInContext('o.battle.server = null; o.battle.ns = 0; S.disc = undefined;', sb);
const none = H.frame(endT);
check('without a server update of the shot no thick ring is drawn', none && none.discs.length === 0, none && none.discs.length + ' drawn');
// BACKLOG 173 (13.12): which update is Bullba Hits' pick (ArmorShotContext.pickUpdate) from the replay's update before the
// shot's packet and the first after it - his two real shots of 12.12 (tests/test_thick_circle_pick.cjs has their numbers):
// Paperspace 21:11:08 s809, a single shot whose two updates disagree by 1.21 radii: no thick ring; Gift Factory 21:24:05
// s3415, a later round of a burst (the round before 0.1 s earlier): the update after.
{
  const pk = (name) => { const s = fs.readFileSync(path.join(__dirname, 'test_thick_circle_pick.cjs'), 'utf8'), m = new RegExp('const ' + name + ' = (\\{[\\s\\S]*?\\n\\});').exec(s); return vm.runInNewContext('(' + m[1] + ')'); };
  const sv = (u, t) => [t].concat(u.origin, u.vector, [u.dispersionAngle]);
  const scene = (F, tp, prev) => {
    const sh = [tp, 7, 0].concat(F.tracer.origin, F.tracer.velocity, [6.27, tp + 0.2], F.end, [0, 0, '1', 0, null, 0, tp]);
    const shots = prev ? [[tp - 0.1, 7, 0].concat(prev.origin, F.tracer.velocity, [6.27, tp + 0.1], F.end, [0, 0, '0', 0, null, 0, tp - 0.1]), sh] : [sh];
    H.SERVER2 = new Float32Array(sv(F.before, tp - 0.1).concat(sv(F.after, tp)));
    H.SHOTS2 = shots;
    return vm.runInContext('o.battle.shots = SHOTS2; o.battle.server = SERVER2; o.battle.ns = 2; S.disc = undefined;' +
      'S.row = { t: SHOTS2[SHOTS2.length - 1][0], shooter: 7, target: null, hits: [], shot: { index: SHOTS2.length - 1, start: SHOTS2[SHOTS2.length - 1].slice(3, 6), end: SHOTS2[SHOTS2.length - 1].slice(11, 14), tEnd: SHOTS2[SHOTS2.length - 1][10] } };' +
      'var D = discOf(); ({ update: D && D.update, why: D && D.why, ring: D ? discRing(D) : null });', sb);
  };
  const P = pk('PAPER'), Gf = pk('GIFT');
  let r = scene(P, 100, null);
  check('Paperspace s809 (two updates 1.21 radii apart): no thick ring in the scene, why "turned"', r.update === null && r.ring === null && r.why === 'turned', JSON.stringify(r.why));
  r = scene(Gf, 100, Gf.previous);
  check('Gift Factory s3415 (a later burst round): the update after, the shell 0.07 radii from the centre', r.update && Math.abs(r.update.dispersionAngle - Gf.after.dispersionAngle) < 1e-9 && r.ring && Math.abs(r.ring.q - 0.067) < 0.01,
    r.ring ? 'q ' + r.ring.q : 'no ring');
}

process.stdout.write('test_shot_scene_disc: ' + pass + ' passed, ' + fail + ' failed\n');
if (fail) process.exit(1);
