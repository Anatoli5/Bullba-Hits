// Two wishes of the user on Bullba Replays' scene (21.12.2026), on the REAL code of web/playback/playback.js cut out and run
// over stubs (no browser):
// (1) A CLICK ON THE MAP: a single left click on the ground inside the playable map's bounds turns the camera to that point
//     where it stands (22.12, the user: it must not travel), the point then the orbit's centre, ending a follow; a click on a vehicle still follows the vehicle (its own centre, not the
//     point clicked on its hull); a drag is no click; outside the bounds, on the sky, or with a shot view open nothing
//     happens. Pure: isClick, insideBox, groundAlong.
// (2) THE VEHICLE UNDER THE POINTER outlined: green (the lists' mint) for an ally or his own vehicle, red for an enemy, none
//     for a wreck or a vehicle the eye is inside; gone when the pointer leaves; the pick once a frame at most.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web');
const SRC = fs.readFileSync(path.join(WEB, 'playback', 'playback.js'), 'utf8');
const T = (() => { const sb = { window: {}, self: {} }; sb.globalThis = sb; vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(WEB, 'vendor', 'three.min.js'), 'utf8'), sb); return sb.THREE || sb.window.THREE || sb.self.THREE; })();
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok   ' + what); }
function between(from, to) { const a = SRC.indexOf(from), b = SRC.indexOf(to, a + from.length); assert.ok(a > 0 && b > a, 'playback.js still has: ' + from); return SRC.slice(a, b); }
function cut(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', at);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(at, i + 1);
}
const BLOCK = between('  // A CLICK ON THE MAP', '  // round 5d: one wheel click');
const POINTER = between('  var drag = null;', '  // the drawn vehicle under a screen point');

function page() {
  const listeners = {};
  const camera = new T.PerspectiveCamera(55, 1, 0.25, 4000);
  // the orbit's eye 100 m south of and 50 m over the map's centre, looking at it (the scene's axes: z mirrored)
  camera.position.set(0, 50, 100); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const box = {
    T, Math, Number, Infinity, Map, Float32Array, Int32Array, camera,
    window: { getComputedStyle: () => ({ getPropertyValue: (n) => ({ '--mint': '#68d7be', '--red': '#fb8580' })[n] || '' }) },
    document: { documentElement: {} },
    renderer: { domElement: { addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); }, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 }) },
      getDrawingBufferSize: (v) => v.set(800, 800) },
    performance: { now: () => box.clock }, clock: 1000, listeners,
    heightAt: () => 0, mapData: { arena: [-200, -200, 200, 200] }, shotView: null, FOLLOW_GLIDE: 0.4,
    cam: { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 0.5, dist: 60 }, camGoal: {}, PITCH_MIN: 0.05, PAN: { floor: 12 },
    follow: null, followed: [], under: null, renders: 0,
    setFollow(r) { box.follow = r; }, followFromList(r) { box.followed.push(r); box.follow = r; },
    smoothCam: () => true, requestRender() { box.renders++; }, dragDirect: () => false, move() {}, camSnap() {},
    ratioSet: 1, pickVehicle: (x, y, exact) => (exact ? box.aimed : box.under), aimed: null, tileState: (r) => (r.dead ? 'dead' : 'world'),
    fpEnter() {},
  };
  vm.createContext(box);
  vm.runInContext('var pickRay = null, pickNdc = null, fp = null;\n' + cut('screenRay') + '\n' + cut('turnAt') + '\n' +
    POINTER + '\n' + BLOCK + '\n' +
    'this.api = { isClick: isClick, insideBox: insideBox, groundAlong: groundAlong, focusPoint: focusPoint, focus: function () { return focusGlide; }, turnAt: turnAt, outlineColor: outlineColor, smoothNormals: smoothNormals, outline: outline, hoverWant: hoverWant, hoverStep: hoverStep, hovered: function () { return hovered; }, overTile: function (r) { hoverTile = r; }, sight: function (on, at) { fp = on ? {} : null; fpCentre = at; }, CLICK: CLICK };', box);
  return box;
}
function fire(box, n, e) { (box.listeners[n] || []).forEach((f) => f(e)); }
function press(box, x, y, move, ms) {
  box.clock += 1000; fire(box, 'pointerdown', { button: 0, shiftKey: false, clientX: x, clientY: y, pointerId: 1 });
  if (move) fire(box, 'pointermove', { clientX: x + move, clientY: y });
  box.clock += ms || 80; fire(box, 'pointerup', { button: 0, clientX: x + (move || 0), clientY: y, pointerId: 1 });
}

// ---- (1) the click on the map
ok('a click is the left button pressed and released within 400 ms and 4 px; anything else is a drag or another button', () => {
  const { isClick } = page().api;
  assert.strictEqual(isClick({ b: 0, moved: 0, t0: 0 }, 100), true);
  assert.strictEqual(isClick({ b: 0, moved: 4, t0: 0 }, 400), true, 'the edges are a click');
  assert.strictEqual(isClick({ b: 0, moved: 5, t0: 0 }, 100), false, 'moved past 4 px: a drag');
  assert.strictEqual(isClick({ b: 0, moved: 0, t0: 0 }, 401), false, 'held past 400 ms');
  assert.strictEqual(isClick({ b: 2, moved: 0, t0: 0 }, 100), false, 'the right button / Shift (pan)');
  assert.strictEqual(isClick(null, 100), false);
});
ok('the bounds: a point of the playable box inside, edges included; outside or no box: no', () => {
  const { insideBox } = page().api;
  assert.ok(insideBox([-10, -20, 10, 20], 0, 0) && insideBox([-10, -20, 10, 20], 10, -20));
  assert.ok(!insideBox([-10, -20, 10, 20], 10.01, 0) && !insideBox([-10, -20, 10, 20], 0, 21) && !insideBox(null, 0, 0));
});
ok('the ground along a ray: the first crossing of the drawn ground (a slope and a ridge), none toward the sky or from under it', () => {
  const { groundAlong } = page().api;
  const flat = () => 0, n = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const p = groundAlong([0, 10, 0], n([1, -1, 0]), flat, 4000);
  assert.ok(Math.abs(p[0] - 10) < 1e-6 && Math.abs(p[1]) < 1e-6, JSON.stringify(p));
  const slope = (x) => x * 0.5, q = groundAlong([0, 10, 0], [1, 0, 0], slope, 4000);
  assert.ok(Math.abs(q[0] - 20) < 1e-6, 'a horizontal ray meets the rising ground at 20 m: ' + q[0]);
  const ridge = (x) => (x > 30 && x < 31 ? 20 : 0), r = groundAlong([0, 10, 0], n([1, -0.05, 0]), ridge, 4000);
  assert.ok(Math.abs(r[0] - 30) < 1e-3, 'a ridge 1 m wide in the way is met first (step 0.5 m near the eye): ' + r[0]);
  assert.strictEqual(groundAlong([0, 10, 0], n([1, 1, 0]), flat, 4000), null, 'the sky');
  assert.strictEqual(groundAlong([0, -1, 0], [1, 0, 0], flat, 4000), null, 'from under the ground');
});
ok('a click on the ground: the camera turns to the point where it stands - the eye never moves -, the point then the centre it orbits; the follow ended', () => {
  const box = page(), api = box.api, eye = box.camera.position;
  box.follow = { v: { id: 7 } };
  press(box, 600, 600);   // the screen's lower right: the ground east of the centre and nearer the camera (game z < 0)
  assert.strictEqual(box.follow, null, 'the follow ended');
  const g = api.focus(), c = box.cam, l0 = box.camera.getWorldDirection(new T.Vector3()); assert.ok(g && g.to[0] > 0 && g.to[2] < 0, 'the point under the cursor');
  // placeCamera's orbit: the eye and the look of `cam` (the scene's axes)
  const eyeNow = () => new T.Vector3(c.tx + c.dist * Math.cos(c.pitch) * Math.sin(c.yaw), c.ty + c.dist * Math.sin(c.pitch), -c.tz + c.dist * Math.cos(c.pitch) * Math.cos(c.yaw));
  const look = () => new T.Vector3(c.tx, c.ty, -c.tz).sub(eyeNow()).normalize(), end = new T.Vector3(g.to[0], g.to[1], -g.to[2]).sub(eye).normalize();
  let last = Infinity;
  [0, 100, 200, 300, 400].forEach((ms) => {
    box.clock = g.t0 + ms; assert.strictEqual(api.turnAt(g), ms === 400);
    assert.ok(eyeNow().distanceTo(eye) < 1e-6, 'the eye stays at ' + ms + ' ms: ' + eyeNow().toArray());
    if (ms === 0) assert.ok(look().angleTo(l0) < 1e-6, 'it starts from the look drawn');
    const a = look().angleTo(end); assert.ok(a < last, 'and turns nearer the point'); last = a;
  });
  assert.ok(Math.hypot(c.tx - g.to[0], c.ty - g.to[1], c.tz - g.to[2]) < 1e-6, 'at 0.4 s the point clicked is the centre: ' + [c.tx, c.ty, c.tz]);
});
ok('the turn takes the short way round, and a hand on the camera stops it', () => {
  const box = page(), api = box.api;
  box.camera.position.set(0, 50, 0); box.camera.lookAt(20, 0, 100); box.camera.updateMatrixWorld();   // the look toward game south, its yaw near the half turn
  press(box, 100, 400); const f = api.focus(); assert.ok(f && Math.abs(f.dyaw) < Math.PI / 2, 'dyaw ' + (f && f.dyaw));
  box.clock += 1000; fire(box, 'pointerdown', { button: 0, shiftKey: false, clientX: 0, clientY: 0, pointerId: 1 }); fire(box, 'pointermove', { clientX: 30, clientY: 0 });
  assert.strictEqual(api.focus(), null, 'an orbit drag stops it');
});
ok('a click on a vehicle follows it (its own centre, as before); a drag, the sky, a point outside the map or an open shot view: nothing', () => {
  const box = page(), api = box.api, V = { v: { id: 7 } };
  box.under = V; press(box, 400, 400);
  assert.ok(box.follow === V && box.followed.length === 1 && !api.focus(), 'the vehicle followed, no point taken');
  box.under = null; box.follow = V;
  press(box, 400, 400, 20); assert.ok(box.follow === V && !api.focus(), 'a drag moves no focus');
  press(box, 400, 400, 0, 500); assert.ok(box.follow === V && !api.focus(), 'a long press neither');
  press(box, 400, 5); assert.ok(box.follow === V && !api.focus(), 'the sky (the top of the screen): nothing');
  box.mapData.arena = [50, 50, 60, 60]; press(box, 400, 400); assert.ok(box.follow === V && !api.focus(), 'outside the playable box: nothing');
  box.mapData.arena = [-200, -200, 200, 200];
  box.shotView = { active: () => true, owns: () => false }; press(box, 400, 400); assert.ok(box.follow === V && !api.focus(), 'a shot view open: its camera keeps the centre');
  box.shotView = null; press(box, 400, 400); assert.ok(box.follow === null && api.focus(), 'and once closed it works');
});

// ---- (2) the outline
function vehicleRec(role) {
  const mat = new T.MeshBasicMaterial(), g = new T.Group(), geo = new T.BoxGeometry(2, 1, 4), m = new T.Mesh(geo, mat); g.add(m);
  return { v: { id: role.length }, role, visible: true, group: g, mat, parts: [{ group: g, mat }], body: m };
}
const outlineOf = (r) => r.body.userData.outlineMesh;
ok('the outline\'s colour: the lists\' mint for an ally and his own vehicle, their red for an enemy', () => {
  const { outlineColor } = page().api, css = { mint: '#68d7be', red: '#fb8580' };
  assert.deepStrictEqual(['own', 'ally', 'enemy'].map((r) => outlineColor(r, css)), ['#68d7be', '#68d7be', '#fb8580']);
});
ok('the hull pushed out along normals averaged at each corner (a box\'s split corners made one: the rim stays closed)', () => {
  const { smoothNormals } = page().api, g = new T.BoxGeometry(2, 2, 2), n = smoothNormals(g.getAttribute('position').array, g.getIndex().array);
  const p = g.getAttribute('position').array;
  for (let i = 0; i < p.length / 3; i++) {
    const c = new T.Vector3(p[3 * i], p[3 * i + 1], p[3 * i + 2]).normalize(), v = new T.Vector3(n[3 * i], n[3 * i + 1], n[3 * i + 2]);
    assert.ok(v.angleTo(c) < 1e-6, 'a corner\'s normal points out of the corner: ' + v.toArray());
  }
});
ok('hover: the vehicle under the pointer outlined in its team\'s colour, picked once a frame; another one takes it over; the pointer gone: none', () => {
  const box = page(), api = box.api, E = vehicleRec('enemy'), A = vehicleRec('ally');
  let picks = 0; box.pickVehicle = () => { picks++; return box.under; };
  box.under = E; api.hoverWant(10, 10); api.hoverWant(12, 10);
  api.hoverStep(5000);
  assert.strictEqual(picks, 1, 'two pointer moves, one pick in the frame');
  assert.ok(outlineOf(E) && outlineOf(E).visible, 'outlined');
  assert.strictEqual('#' + outlineOf(E).material.uniforms.uColor.value.getHexString(T.SRGBColorSpace), '#fb8580', 'red');
  assert.strictEqual(outlineOf(E).material.side, T.BackSide);
  api.hoverStep(5010); assert.strictEqual(picks, 1, 'a resting pointer: no pick before HOVER_MS');
  box.under = A; api.hoverWant(300, 10); api.hoverStep(5020);
  assert.ok(!outlineOf(E).visible && outlineOf(A).visible, 'the ally takes it');
  assert.strictEqual('#' + outlineOf(A).material.uniforms.uColor.value.getHexString(T.SRGBColorSpace), '#68d7be', 'green');
  api.hoverWant(null); api.hoverStep(5030);
  assert.ok(!outlineOf(A).visible && api.hovered() === null, 'the pointer left: no outline');
  // the outline is never picked and casts no shadow
  assert.ok(outlineOf(A).castShadow === false && outlineOf(A).raycast() === undefined);
});
ok('22.12: a wreck is outlined too; the vehicle whose team tile is under the pointer is outlined, before the scene\'s own; not drawn: none', () => {
  const box = page(), api = box.api, W = vehicleRec('enemy'), A = vehicleRec('ally');
  W.dead = true; box.under = W; api.hoverWant(1, 1); api.hoverStep(1);
  assert.ok(outlineOf(W).visible, 'a wreck under the pointer');
  api.hoverWant(null); api.hoverStep(2); assert.ok(!outlineOf(W).visible);
  api.overTile(W); api.hoverStep(3); assert.ok(outlineOf(W).visible, 'the wreck\'s tile');
  box.under = W; api.hoverWant(1, 1); api.overTile(A); api.hoverStep(4); assert.ok(outlineOf(A).visible && !outlineOf(W).visible, 'the tile first');
  A.visible = false; api.hoverStep(5); assert.ok(!outlineOf(A).visible && api.hovered() === null, 'not drawn: none');
  api.overTile(null); api.hoverWant(null); api.hoverStep(6); assert.strictEqual(api.hovered(), null, 'the pointer left the lists');
  assert.ok(/box\.addEventListener\('pointerover'[\s\S]{0,160}x\.el\.contains\(e\.target\)[\s\S]{0,60}hoverTile = row \? row\.r : null/.test(SRC) && /box\.addEventListener\('pointerleave', function \(\) \{ hoverTile = null; \}\)/.test(SRC), 'set by the two lists');
});
ok('22.12: first person - the vehicle under the centre mark is outlined, ally or enemy, before the pointer\'s; no wreck; none with no mark or outside the first person', () => {
  const box = page(), api = box.api, E = vehicleRec('enemy'), A = vehicleRec('ally');
  box.aimed = E; api.hoverStep(1); assert.strictEqual(api.hovered(), null, 'not in the first person');
  api.sight(true, null); api.hoverStep(2); assert.strictEqual(api.hovered(), null, 'no centre mark drawn');
  api.sight(true, { x: 0.5, y: 0.5 }); api.hoverStep(3); assert.ok(outlineOf(E).visible, 'an enemy');
  box.under = E; api.hoverWant(1, 1); box.aimed = A; api.hoverStep(4); assert.ok(outlineOf(A).visible && !outlineOf(E).visible, 'an ally, before the pointer\'s');
  api.overTile(E); api.hoverStep(5); assert.strictEqual(api.hovered(), E, 'a team tile goes first'); api.overTile(null); api.hoverWant(null);
  A.dead = true; api.hoverStep(6); assert.strictEqual(api.hovered(), null, 'a wreck: none');
  A.dead = false; api.hoverStep(7); api.sight(false, null); api.hoverStep(8); assert.strictEqual(api.hovered(), null, 'left');
});
ok('22.12: the outer contour alone - the whole vehicle masks the rim (one stencil bit); with a shot view open no mask, the outline stays', () => {
  const box = page(), api = box.api, E = vehicleRec('enemy');
  box.under = E; api.hoverWant(1, 1); api.hoverStep(1);
  const o = outlineOf(E), k = E.body.userData.outlineMaskMesh, a = o.material, b = k.material;
  assert.ok(k.visible && k.renderOrder < o.renderOrder && a.transparent && b.transparent, 'the mask first, in one queue');
  assert.ok(!b.colorWrite && !b.depthWrite && !b.depthTest && b.stencilWrite && b.stencilZPass === T.ReplaceStencilOp && b.stencilWriteMask === b.stencilRef, 'it writes its bit alone');
  assert.ok(a.stencilWrite && a.stencilFunc === T.NotEqualStencilFunc && a.stencilRef === b.stencilRef && a.stencilFuncMask === a.stencilRef && a.stencilWriteMask === 0 && a.depthTest, 'the rim outside it');
  assert.ok((b.stencilRef & 3) === 0, 'not the bits of the plants (2) and the shot view (1)');
  assert.strictEqual(k.raycast(), undefined);
  box.shotView = { active: () => true }; api.hoverStep(2); assert.ok(outlineOf(E).visible && !k.visible, 'a shot view open');
  box.shotView = null; api.hoverStep(3); assert.ok(outlineOf(E).visible && k.visible);
  api.hoverWant(null); api.hoverStep(4); assert.ok(!o.visible && !k.visible);
});
ok('no outline on the vehicle the eye is inside (first person, the shot view\'s shooter), nor while a button is held', () => {
  const box = page(), api = box.api, V = vehicleRec('ally');
  V.veiled = true; box.under = V; api.hoverWant(2, 1); api.hoverStep(2);
  assert.ok(!outlineOf(V), 'veiled: none');
  V.veiled = false; box.clock += 1000; fire(box, 'pointerdown', { button: 0, shiftKey: false, clientX: 1, clientY: 1, pointerId: 1 });
  api.hoverWant(3, 1); api.hoverStep(3); assert.ok(!outlineOf(V), 'a button held: none');
});
console.log('map click and hover: ' + passed + ' passed');
