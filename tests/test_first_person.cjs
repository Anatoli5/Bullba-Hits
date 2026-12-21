// FIRST PERSON FROM A VEHICLE in Bullba Replays (21.12.2026, BACKLOG 166; the user 12.12 and 21.12: the battle as a player
// saw it, from any vehicle, switched on by a double click on the vehicle or its team tile). On the REAL code of
// web/playback/playback.js (its block "FIRST PERSON FROM A VEHICLE", the canvas' pointer handlers, setFollow,
// followFromList, zoomBy, the team lists' double click), cut out and run over stubs:
// part 1 (always): the view's words for each case (fpChoice), the eye at the gun's pivot looking along the barrel with a
//   level horizon (fpGunPose), entering by a double click in the scene and on a tile while a single click still only
//   follows, leaving by Esc / Leave / a drag / a pan or another vehicle's click, the wheel's zoom limits, a vehicle out of
//   sight (the last place held) or never seen (the camera left alone);
// part 2 (the user's replays in tests/fixtures-local/follow-wrecks-2026-11-23, skipped when absent): for his own vehicle in
//   the sniper view the replay's own camera (shotRecordedCamera) against the page's rebuilt eye at the gun pivot - the
//   measurement that says the rebuilt eye is the game's sniper eye. Geometry: first-person-geometry.json beside the
//   replays (the client's statics through web/battle/vehicles.js, written 21.12 from the game folder).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web');
const SRC = fs.readFileSync(path.join(WEB, 'playback', 'playback.js'), 'utf8');
const PB = require(path.join(WEB, 'playback', 'battle.js'));
const T = (() => { const sb = { window: {}, self: {} }; sb.globalThis = sb; vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(WEB, 'vendor', 'three.min.js'), 'utf8'), sb); return sb.THREE || sb.window.THREE || sb.self.THREE; })();
let passed = 0;
// an object made in the page's context compared by value (its prototype is that context's)
const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);
function ok(what, fn) { fn(); passed++; console.log('ok   ' + what); }
function between(from, to) { const a = SRC.indexOf(from), b = SRC.indexOf(to, a + from.length); assert.ok(a > 0 && b > a, 'playback.js still has: ' + from); return SRC.slice(a, b); }
function cut(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', at);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(at, i + 1);
}
const FP = between('  // FIRST PERSON FROM A VEHICLE', '  // R7 (20.11');
const POINTER = between('  var drag = null;', '  // the drawn vehicle under a screen point');
const LISTS = between("  ['list-own', 'list-enemy'].forEach", '  var lastList = 0');
const DEG = 180 / Math.PI;

// ---- the page over stubs ----------------------------------------------------------------------------------------------
function page() {
  const listeners = { window: {}, canvas: {}, lists: {} }, els = {};
  function on(where) { return function (n, f) { (listeners[where][n] = listeners[where][n] || []).push(f); }; }
  const camera = new T.PerspectiveCamera(55, 1, 0.25, 4000);
  const box = {
    T, Math, Number, Infinity, camera,
    window: { addEventListener: on('window') },
    renderer: { domElement: { addEventListener: on('canvas'), setPointerCapture() {} } },
    performance: { now: () => box.clock },
    clock: 0, under: null, listRows: [],
    $: function (id) {
      if (id === 'list-own' || id === 'list-enemy') return { addEventListener: on('lists') };
      if (id === 'fp-bar') return els.bar || (els.bar = { hidden: true, querySelector: () => (els.words = els.words || { textContent: '' }) });
      if (id === 'fp-leave') return els.leave || (els.leave = {});
      return null;
    },
    els, listeners,
    battle: null, t: 100, tBattle: 30, fxById: {}, EYE_FLOOR: 0.3, heightAt: null, modePending: null, shotView: null,
    cam: { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 0.5, dist: 60 }, camGoal: { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 0.5, dist: 60 },
    PITCH_MIN: 0.05, PAN: { floor: 12 }, ZOOM: { inFrac: 0.23, outFrac: 0.30, floor: 0.8, min: 1.0, max: 2500 }, WHEEL_FIRST: 0.5,
    veils: [], renders: 0, follows: [],
    // the page's collaborators of the cut code
    dragDirect: () => false, smoothCam: () => false, move() {}, requestRender() { box.renders++; },
    camSnap() { Object.assign(box.camGoal, box.cam); },
    pickVehicle: () => box.under,
    veil(r, on) { r.veiled = !!on; box.veils.push([r.v.id, !!on]); },
    tileState: (r) => (r.deadNow ? 'dead' : r.visible ? 'world' : 'none'),
    tileOf: (r) => ({ name: r.name }), recordAt: (id) => box.fxById[id] || null,
    search: null, delayOf: () => 0.21,
    shotRecordedCamera: (id, t, pos, quat) => { const r = box.fxById[id]; if (!r.rec) return null; pos.copy(r.rec.pos); quat.copy(r.rec.quat); return r.rec.fov; },
    shotGunAt: (id, t, out) => { const r = box.fxById[id]; if (!r.gunM) return null; out.copy(r.gunM); return out; },
    followPoint: () => null, followWarn() {}, renderList() { box.lists++; }, lists: 0,
    document: { createElement: () => { const cls = new Set(), at = {}; return { classList: { contains: (c) => cls.has(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }, setAttribute: (k, v) => { at[k] = v; }, attr: at, set className(v) { v.split(' ').forEach((c) => cls.add(c)); } }; } },
  };
  vm.createContext(box);
  vm.runInContext('var follow = null, followSmooth, followKey, followGlide, followSrcShown;\n' + cut('search') + '\n' +
    cut('setFollow') + '\n' + cut('followFromList') + '\n' + cut('zoomBy') + '\n' + FP + '\n' + POINTER + '\n' + LISTS +
    '\nthis.api = { button: fpButton, light: fpLight, follow: function () { return follow; }, fp: function () { return fp; }, place: fpPlace, choice: fpChoice, gunPose: fpGunPose, recordOk: fpRecordOk, enter: fpEnter, tile: function (r) { followFromList(follow === r ? null : r); }, setFollow: setFollow, zoomBy: zoomBy, FP_FOV: FP_FOV };', box);
  return box;
}
function fire(box, where, n, e) { (box.listeners[where][n] || []).forEach((f) => f(e)); }
function click(box, r) {
  box.under = r; box.clock += 1000;
  fire(box, 'canvas', 'pointerdown', { button: 0, shiftKey: false, clientX: 300, clientY: 300, pointerId: 1 });
  box.clock += 80; fire(box, 'canvas', 'pointerup', { button: 0, clientX: 300, clientY: 300, pointerId: 1 });
}
function dblclick(box, r) { click(box, r); click(box, r); fire(box, 'canvas', 'dblclick', { clientX: 300, clientY: 300 }); }
// a vehicle whose gun stands at `at` (scene) pointing along `dir` (scene)
function vehicle(box, id, o) {
  const at = new T.Vector3().fromArray(o.at || [10, 2, -5]), dir = new T.Vector3().fromArray(o.dir || [0, 0, -1]).normalize();
  const m = new T.Matrix4().lookAt(new T.Vector3(), dir.clone().negate(), new T.Vector3(0, 1, 0));   // +z along dir
  m.setPosition(at);
  const r = { v: { id: id, own: !!o.own, player: o.player || null }, name: o.name || 'Tank ' + id, visible: o.visible !== false, md: { cls: o.cls || 'mediumTank' },
    group: { position: new T.Vector3(at.x, at.y - 2, -at.z) }, parts: [{ mat: { colorWrite: true, depthWrite: true } }], gunM: m, rec: o.rec || null };
  box.fxById[id] = r;
  return r;
}

// ---- part 1 -------------------------------------------------------------------------------------------------------------
ok('the words: another vehicle reads as rebuilt, not what its player saw; own in the sniper view the replay\'s camera; destroyed, out of sight, never seen', () => {
  const c = page().api.choice;
  const n = 'IS-4M (Someone)';
  same(c({ name: n, own: false, drawn: true }), { kind: 'gun', words: n + ': where its gun pointed (rebuilt from the replay, not what the player saw)' });
  same(c({ name: n, own: true, drawn: true, record: true }), { kind: 'record', words: n + ': the replay\u2019s own camera (sniper view)' });
  assert.strictEqual(c({ name: n, own: true, drawn: true, record: false, why: 'arcade' }).words, n + ': where its gun pointed (rebuilt: the player was not in the sniper view now)');
  assert.strictEqual(c({ name: n, own: true, drawn: true, record: false, why: 'spg' }).words, n + ': where its gun pointed (rebuilt: the replay\u2019s artillery camera is not read)');
  assert.strictEqual(c({ name: n, own: true, drawn: true, record: false, why: 'start' }).words, n + ': where its gun pointed (rebuilt: the battle has not started)');
  same(c({ name: n, own: true, drawn: true, dead: true, record: true }), { kind: 'gun', words: n + ': destroyed - the view from its wreck\u2019s gun' });
  same(c({ name: n, drawn: false, had: true }), { kind: 'hold', words: n + ': not in sight now - the view holds its last known place' });
  same(c({ name: n, drawn: false, had: false }), { kind: 'wait', words: n + ': not in sight - the view starts when it is seen' });
});
ok('the rebuilt eye: at the gun\'s pivot, looking along the barrel, the horizon level (a tilted gun too)', () => {
  const api = page().api, pos = new T.Vector3(), q = new T.Quaternion();
  const dir = new T.Vector3(0.3, -0.1, -1).normalize();
  // a gun matrix whose +z is `dir`, rolled (the hull tilted), at (5, 3, -7) - and mirrored as the scene's root is (z -1)
  const m = new T.Matrix4().lookAt(new T.Vector3(), dir.clone().negate(), new T.Vector3(Math.sin(0.2), Math.cos(0.2), 0)); m.setPosition(5, 3, -7);
  assert.ok(api.gunPose(m, pos, q));
  assert.ok(pos.distanceTo(new T.Vector3(5, 3, -7)) < 1e-9, 'eye at the pivot');
  const look = new T.Vector3(0, 0, -1).applyQuaternion(q), right = new T.Vector3(1, 0, 0).applyQuaternion(q);
  assert.ok(look.angleTo(dir) < 1e-9, 'looks along the barrel: ' + look.angleTo(dir));
  assert.ok(Math.abs(right.y) < 1e-9, 'level horizon: ' + right.y);
  const mm = new T.Matrix4().makeScale(1, 1, -1).multiply(m); assert.ok(api.gunPose(mm, pos, q));
  const dm = dir.clone(); dm.z = -dm.z;
  assert.ok(new T.Vector3(0, 0, -1).applyQuaternion(q).angleTo(dm) < 1e-9, 'under the mirrored root too');
  assert.strictEqual(api.gunPose(new T.Matrix4().makeRotationX(-Math.PI / 2), pos, q), false, 'a gun straight up has no level view');
});
ok('a single click follows as before; a double click in the scene enters the first person of that vehicle', () => {
  const box = page(), api = box.api, A = vehicle(box, 1, {}), B = vehicle(box, 2, {});
  click(box, A);
  assert.strictEqual(api.follow(), A); assert.strictEqual(api.fp(), null, 'one click: no first person');
  const renders = box.renders;
  dblclick(box, B);
  assert.strictEqual(api.follow(), B, 'follows it'); assert.ok(api.fp() && api.fp().r === B, 'first person of B');
  assert.ok(box.renders > renders);
  assert.ok(api.place(), 'placed');
  assert.ok(box.camera.position.distanceTo(new T.Vector3(10, 2, -5)) < 1e-9, 'the eye at its gun');
  assert.strictEqual(box.els.bar.hidden, false); assert.strictEqual(box.els.words.textContent, 'Tank 2: where its gun pointed (rebuilt from the replay, not what the player saw)');
  assert.ok(B.veiled, 'its model veiled while the eye is in it');
  // the code: the browser's dblclick, no timer holding the single click
  assert.ok(/addEventListener\('dblclick'/.test(POINTER) && !/setTimeout/.test(POINTER), 'dblclick, no timer in the pointer handlers');
});
ok('a double click on a team tile (two clicks that rebuild the list, then dblclick on the list) enters it; the tile\'s click toggles the follow as before', () => {
  const box = page(), api = box.api, A = vehicle(box, 1, {});
  const tile = { contains: (x) => x === tile }; box.listRows.push({ r: A, tile: tile });
  api.tile(A); assert.strictEqual(api.follow(), A);
  api.tile(A); assert.strictEqual(api.follow(), null, 'a second click stops following');
  fire(box, 'lists', 'dblclick', { target: tile });
  assert.ok(api.fp() && api.fp().r === A && api.follow() === A, 'the double click: first person, following');
  fire(box, 'lists', 'dblclick', { target: {} });
  assert.ok(api.fp().r === A, 'a double click beside a tile does nothing');
});
ok('the button that shows the way in: in the followed row, the same fpEnter as the double click; pressed while on; pressed again it leaves', () => {
  const box = page(), api = box.api, A = vehicle(box, 1, {}), b = api.button(A);
  assert.ok(b.classList.contains('sp-btn') && b.classList.contains('fp-btn') && b.attr['aria-label'] === 'First person');
  assert.ok(/^First person\n/.test(b.title) && /double-click the vehicle or its tile/.test(b.title), 'its tooltip names it and the double click');
  assert.ok(/function fpButton[\s\S]*?fpEnter\(r\)/.test(FP), 'its click calls fpEnter, the double click\'s function');
  const lists = box.lists;
  b.onclick({ stopPropagation() {} });
  assert.ok(api.fp() && api.fp().r === A && api.follow() === A && box.lists > lists, 'on, the rows refreshed at once');
  api.light(b, true); assert.ok(b.classList.contains('on') && b.attr['aria-pressed'] === 'true', 'pressed');
  b.onclick({ stopPropagation() {} });
  assert.ok(api.fp() === null && api.follow() === A, 'pressed again: left, still following');
  api.light(b, false); assert.ok(!b.classList.contains('on') && b.attr['aria-pressed'] === 'false');
  const html = fs.readFileSync(path.join(WEB, 'playback.html'), 'utf8');
  assert.ok(/\.veh:not\(\.follow\) \.fp-btn \{ display:none; \}/.test(html), 'shown only beside the followed tile');
  assert.ok(/var fb = fpButton\(r\); el\.appendChild\(fb\);/.test(SRC) && /if \(row\.fb\) fpLight\(row\.fb, !!fp && fp\.r === r\);/.test(SRC), 'every team row has it, lit from renderList');
});
ok('leaving: Esc, the bar\'s Leave and an orbit drag end only the first person (the follow kept, the lens and the model back); a pan, the tile\'s click or another vehicle end it with the follow', () => {
  const box = page(), api = box.api, A = vehicle(box, 1, {}), B = vehicle(box, 2, {});
  const lens = box.camera.fov;
  function enter() { dblclick(box, A); api.place(); assert.ok(api.fp()); }
  enter(); api.zoomBy(-3); api.place();
  assert.ok(box.camera.fov < lens, 'the wheel zoomed in');
  let stopped = false;
  fire(box, 'window', 'keydown', { key: 'Escape', preventDefault() {}, stopImmediatePropagation() { stopped = true; } });
  assert.strictEqual(api.fp(), null); assert.strictEqual(api.follow(), A, 'Esc: the follow kept'); assert.ok(stopped, 'Esc taken from the shot view behind');
  assert.strictEqual(box.camera.fov, lens, 'the lens back'); assert.strictEqual(A.veiled, false, 'drawn again'); assert.strictEqual(box.els.bar.hidden, true);
  assert.ok(Math.abs(box.cam.yaw - Math.atan2(0, 1)) < 1e-9 && box.cam.dist === 60 && box.cam.tx === A.group.position.x, 'the orbit behind the view, on the vehicle, at its former distance');
  fire(box, 'window', 'keydown', { key: 'Escape', preventDefault() {}, stopImmediatePropagation() { throw new Error('Esc with no first person must pass'); } });
  enter(); box.els.leave.onclick(); assert.ok(api.fp() === null && api.follow() === A, 'Leave');
  enter();
  box.clock += 1000; fire(box, 'canvas', 'pointerdown', { button: 0, shiftKey: false, clientX: 100, clientY: 100, pointerId: 1 });
  fire(box, 'canvas', 'pointermove', { clientX: 130, clientY: 100 }); fire(box, 'canvas', 'pointerup', { button: 0, clientX: 130, clientY: 100 });
  assert.ok(api.fp() === null && api.follow() === A, 'an orbit drag');
  enter(); api.setFollow(null); assert.ok(api.fp() === null && api.follow() === null, 'a pan or a move key (setFollow(null))');
  enter(); api.tile(A); assert.ok(api.fp() === null && api.follow() === null, 'the tile\'s click');
  enter(); click(box, B); assert.ok(api.fp() === null && api.follow() === B, 'a click on another vehicle follows it');
  enter(); fire(box, 'window', 'keydown', { key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  box.modePending = {}; enter(); fire(box, 'window', 'keydown', { key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  assert.ok(api.fp(), 'a dialog open: its Esc, not the view\'s');
});
ok('the wheel: the field of view within the record\'s own limits (2.7 .. 67.5 deg); the user\'s zoom kept over the record\'s', () => {
  const box = page(), api = box.api, q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), 0.3);
  box.battle = { camera: new Float64Array([0, 0, 0, 0, 1, 0, 2.5, 0.5, 0.17]), nc: 1 };
  const A = vehicle(box, 1, { own: true, rec: { pos: new T.Vector3(9, 4, -5), quat: q, fov: 9.7 } });
  api.enter(A); api.place();
  assert.strictEqual(box.camera.fov, 9.7, 'own in the sniper view: the record\'s zoom'); assert.ok(box.camera.position.distanceTo(new T.Vector3(9, 4, -5)) < 1e-9, 'and its eye');
  for (let i = 0; i < 40; i++) api.zoomBy(-3); api.place();
  assert.ok(Math.abs(box.camera.fov - api.FP_FOV.min) < 1e-9, 'in to the narrowest: ' + box.camera.fov);
  for (let i = 0; i < 40; i++) api.zoomBy(3); api.place();
  assert.ok(Math.abs(box.camera.fov - api.FP_FOV.max) < 1e-9, 'out to the widest: ' + box.camera.fov);
  assert.strictEqual(box.camera.position.x, 9, 'the eye still the record\'s');
});
ok('own vehicle: the record only in the sniper view after the start, alive, not an SPG; else the gun rebuilt and said so', () => {
  const box = page(), api = box.api, q = new T.Quaternion();
  box.battle = { camera: new Float64Array([0, 0, 0, 0, 1, 0, 2.5, 0.5, 0.17, 45, 0, 0, 0, 1, 0, 2.5, 0.5, 0.17, 50, 0, 0, 0, 1, 0, 3, -20, 1.178]), nc: 3 };
  const A = vehicle(box, 1, { own: true, rec: { pos: new T.Vector3(9, 4, -5), quat: q, fov: 9.7 } });
  box.t = 40; api.enter(A); api.place();
  assert.strictEqual(box.els.words.textContent, 'Tank 1: the replay\u2019s own camera (sniper view)');
  box.t = 60; api.place();
  assert.ok(/not in the sniper view/.test(box.els.words.textContent) && box.camera.position.x === 10, 'arcade: rebuilt at the gun');
  box.t = 20; api.place(); assert.ok(/battle has not started/.test(box.els.words.textContent), 'before the start');
  box.t = 40; A.md.cls = 'SPG'; api.place(); assert.ok(/artillery camera/.test(box.els.words.textContent), 'an SPG'); A.md.cls = 'heavyTank';
  A.deadNow = true; api.place(); assert.ok(/destroyed/.test(box.els.words.textContent) && box.camera.position.x === 10, 'destroyed: its wreck\'s gun');
});
ok('out of sight: the last place held and said; never seen since the double click: the camera left where it was', () => {
  const box = page(), api = box.api, A = vehicle(box, 1, {});
  api.enter(A); api.place();
  A.visible = false; A.gunM = null; box.camera.position.set(0, 0, 0);
  assert.ok(api.place(), 'held');
  assert.ok(box.camera.position.distanceTo(new T.Vector3(10, 2, -5)) < 1e-9, 'at its last place');
  assert.ok(/not in sight now/.test(box.els.words.textContent));
  const box2 = page(), B = vehicle(box2, 2, { visible: false }); B.gunM = null;
  box2.api.enter(B); box2.camera.position.set(1, 2, 3);
  assert.strictEqual(box2.api.place(), false, 'nothing placed: the follow\'s rule takes over (the camera stays)');
  assert.ok(box2.camera.position.x === 1 && /starts when it is seen/.test(box2.els.words.textContent));
});

// ---- part 2: his replays ---------------------------------------------------------------------------------------------
const FIX = path.join(__dirname, 'fixtures-local', 'follow-wrecks-2026-11-23'), GEO = path.join(FIX, 'first-person-geometry.json');
if (!fs.existsSync(GEO)) { console.log('SKIP his replays: no local fixture (' + GEO + ')'); console.log('first person: ' + passed + ' passed'); process.exit(0); }
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
const geo = JSON.parse(fs.readFileSync(GEO, 'utf8'));
(async () => {
  const lines = [];
  for (const B of Object.keys(geo)) {
    if (!fs.existsSync(path.join(FIX, B + '.wotreplay'))) continue;
    const info = data(path.join(FIX, B + '.js')), defs = data(path.join(FIX, info.defs + '.js'));
    const b = PB.build(defs, info, await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, B + '.wotreplay'))), info.id)).battle;
    const v = b.vehicles.find((q) => q.own), md = geo[B], start = b.meta.periods.find((q) => q[1] === 3)[0];
    // the page's real pose and camera functions; the vehicle drawn under the scene's mirrored root, as buildVehicles does
    const rootM = new T.Object3D(); rootM.scale.set(1, 1, -1);
    const g = new T.Object3D(), tu = new T.Object3D(), k = new T.Object3D(); rootM.add(g); g.add(tu); tu.add(k); tu.position.fromArray(md.turretAt); k.position.fromArray(md.gunAt);
    const rec = { v, md, group: g, turret: tu, gun: k };
    const box = { PlaybackBattle: PB, T, battle: b, aimRaw: true, aimOut: [0, 0], tmpEuler: new T.Euler(0, 0, 0, 'YXZ'), Math, Number, Infinity, Float64Array,
      fxById: { [v.id]: rec }, recordAt: () => rec, tEnd: 1e9, heightAt: null };
    vm.createContext(box);
    vm.runInContext(['search', 'angLerp', 'delayOf', 'angleLead', 'poseInto'].map(cut).join('\n') + '\n' +
      between('  var SHOT_CAM_GAP = 0.3,', '  // the shot view\'s target in this scene') + '\n' +
      'var FP_SNIPER, FP_NEAR, fpG, fpM, fpPos, fpQuat, fpDir, fpO, fpUp;\n' + between('  var FP_SNIPER = 0.9,', '  // what the view is now') + '\n' + cut('fpGunPose') + '\n' + cut('fpRecordOk') +
      '\nthis.api = { rec: shotRecordedCamera, gun: shotGunAt, pose: fpGunPose, ok: fpRecordOk };', box);
    const C = b.camera, d = [], ang = [], arcadeOk = [];
    let sniper = 0;
    const p1 = new T.Vector3(), q1 = new T.Quaternion(), p2 = new T.Vector3(), q2 = new T.Quaternion(), G = new T.Matrix4();
    for (let i = 0; i < b.nc; i++) {
      const t = C[i * 9] + 0.21, life = PB.lifeAt(v, t); if (!life || t < start || PB.deathAt(v, t)) continue;
      rec.track = PB.trackOf({ pos: v.pos, np: v.np, gun: v.gun, ng: v.ng, hp: v.hp, nh: v.nh }, life);
      const okNow = box.api.ok(v.id, t);
      // (a sample at the same moment as its neighbour - a switch within a tick - or out of the clock's order is left out: the
      // search takes another one for that moment; measured: the T110E4's sample of 73.55 s stands before one of 73.45 s)
      const alone = (i === 0 || C[(i - 1) * 9] < C[i * 9]) && (i + 1 >= b.nc || C[(i + 1) * 9] > C[i * 9]);
      if (!(C[i * 9 + 8] < 0.6)) { if (C[i * 9 + 8] > 1 && okNow && alone) arcadeOk.push(t); continue; }
      if (!okNow) continue;
      sniper++;
      if (box.api.rec(v.id, t, p1, q1) == null || !box.api.gun(v.id, t, G) || !box.api.pose(G, p2, q2)) continue;
      d.push(p1.distanceTo(p2));
      ang.push(new T.Vector3(0, 0, -1).applyQuaternion(q1).angleTo(new T.Vector3(0, 0, -1).applyQuaternion(q2)) * 1000);
    }
    const s = (a) => a.slice().sort((x, y) => x - y), med = (a) => s(a)[a.length >> 1], p90 = (a) => s(a)[Math.floor(a.length * 0.9)];
    ok(md.type + ': in the sniper view the rebuilt eye (the gun pivot) stands where the replay\'s own camera is', () => {
      assert.ok(d.length > 100, 'samples ' + d.length);
      assert.strictEqual(arcadeOk.length, 0, 'an arcade sample taken as the sniper view at ' + arcadeOk);
      assert.ok(med(d) < 0.1, 'eye median ' + med(d));
      lines.push(md.type + ': ' + d.length + ' of ' + sniper + ' sniper samples; eye apart median ' + med(d).toFixed(3) + ' m, p90 ' + p90(d).toFixed(3) + '; view apart median ' + med(ang).toFixed(1) + ' mrad, p90 ' + p90(ang).toFixed(1));
    });
  }
  lines.forEach((l) => console.log('  ' + l));
  console.log('first person: ' + passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
