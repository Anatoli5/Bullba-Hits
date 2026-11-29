// THE SHOOTER ON ITS TRACER (29.11.2026, the user on D-130: a point-blank shell left ~0.4 m beside the barrel; research
// outputs/tracer-gun-agreement-2026-11-29.md, 106 battles, 9 116 shots, 6 599 hits). Three changes, each tested here:
// (1) one pair of draw delays for every vehicle, own included - hull position 0.21 s, turret yaw and gun pitch 0.11 s -
//     read from one owner (battle.js DELAY) by every pose of the page (playback.js delayOf / angleLead in poseInto);
// (2) at a shot the shooter's barrel is turned along the recorded velocity and the vehicle shifted until the firing
//     barrel's start (pivot + shotOffsets[gunIndex]) stands on the recorded start (battle.js aimAt / aimTable / aimBlend,
//     applied in playback.js poseInto), a smooth window round it growing with the move, at any angle; not moved by CAUSE
//     (battle.js aimWhy: the shooter not in sight, or on a held old sample - posSpan now takes the fresh sample of a
//     vehicle just spotted); successive shots blended into each other;
// (3) the gun's pitch range from its ABSOLUTE limits, not the min/max of the per-yaw tables (playback.js gunPitchRange;
//     Ares 90 C, Foch B: up to 1.1 deg off, aim-circles-other-vehicles-2026-11-12.md round 3).
// Part 1 synthetic and the page's wiring (always); part 2 the user's shot at 1:04 (Prokhorovka 28.11 19:53, AMX 50 B ->
// 60TP; tests/fixtures-local/structure-roofs-2026-11-28 with the AMX 50 B's geometry, skipped when absent). RED before.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web', 'playback');
const PB = require(path.join(WEB, 'battle.js'));
const SRC = fs.readFileSync(path.join(WEB, 'playback.js'), 'utf8');
const DEG = 180 / Math.PI;
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }
function cut(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', at);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(at, i + 1);
}
// three.js for the page's own functions (poseInto with real Object3D matrices)
const T = (() => { const sb = { window: {}, self: {} }; sb.globalThis = sb; vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'vendor', 'three.min.js'), 'utf8'), sb); return sb.THREE || sb.window.THREE || sb.self.THREE; })();
function page(delayOn) {
  const box = { PlaybackBattle: PB, T, delayOn, aimRaw: false, aimOut: [0, 0], tmpEuler: new T.Euler(0, 0, 0, 'YXZ'), Math, Number, Infinity, Float64Array };
  vm.runInNewContext(['search', 'angLerp', 'delayOf', 'angleLead', 'poseInto', 'gunPitchRange'].map(cut).join('\n'), box);
  return box;
}
// a posed hierarchy: hull group > turret > gun, as playback.js buildVehicles / computeMuzzles' scratch
function rig(md) { const g = new T.Object3D(), t = new T.Object3D(), k = new T.Object3D(); g.add(t); t.add(k); t.position.fromArray(md.turretAt); k.position.fromArray(md.gunAt); return { g, t, k }; }
function muzzleOf(R, md) { R.g.updateMatrixWorld(true); return { pivot: new T.Vector3().applyMatrix4(R.k.matrixWorld), muzzle: new T.Vector3(0, 0, md.gunLength).applyMatrix4(R.k.matrixWorld) }; }
// the recorded line's sideways distance at the drawn muzzle, and the drawn gun's angle to the recorded velocity
function miss(R, md, x) {
  const m = muzzleOf(R, md), S = new T.Vector3(x[3], x[4], x[5]), u = new T.Vector3(x[6], x[7], x[8]).normalize();
  const w = m.muzzle.clone().sub(S), along = w.dot(u), axis = m.muzzle.clone().sub(m.pivot).normalize();
  return { side: Math.sqrt(Math.max(0, w.lengthSq() - along * along)), angle: Math.acos(Math.max(-1, Math.min(1, axis.dot(u)))) * DEG, pivot: m.pivot.distanceTo(S) };
}
function poseOf(R) { return { p: [R.g.position.x, R.g.position.y, R.g.position.z], hull: [R.g.rotation.x, R.g.rotation.y, R.g.rotation.z], yaw: R.t.rotation.y, pitch: R.k.rotation.x }; }

// ---- part 1
ok('one owner of the draw delays: battle.js DELAY {position 0.21, angles 0.11}; the page reads it, nothing else holds one', () => {
  assert.deepStrictEqual(PB.DELAY, { position: 0.21, angles: 0.11 });
  const box = page(true), boxOff = page(false);
  assert.strictEqual(box.delayOf({ v: { own: true } }), 0.21, 'own');
  assert.strictEqual(box.delayOf({ v: { own: false } }), 0.21, 'others');
  assert.ok(Math.abs(box.angleLead() - 0.10) < 1e-12, 'angles 0.10 s ahead of the position');
  assert.strictEqual(boxOff.delayOf({ v: {} }), 0, 'the switch off: no delay');
  assert.strictEqual(boxOff.angleLead(), 0, 'the switch off: angles with the position');
  const web = ['battle.js', 'playback.js', 'shot-view.js'].map((f) => fs.readFileSync(path.join(WEB, f), 'utf8')).join('\n');
  assert.ok(!/DELAY_OWN|DELAY_OTHER|delayOwn|delayOther/.test(web), 'an old per-side delay is still read somewhere');
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8'), tip = (html.match(/<label title="([^"]*)"><input type="checkbox" id="sw-delay"/) || [])[1] || '';
  assert.ok(/0\.21 s/.test(tip) && /0\.11 s/.test(tip) && !/0\.15 s/.test(tip), 'the switch\'s tooltip gives the new figures: ' + tip);
});
ok('poseInto: the position at t, the turret and gun 0.10 s later on the packets (the server\'s moments)', () => {
  const box = page(true), md = { turretAt: [0, 1, 0], gunAt: [0, 0.5, 1], gunLength: 5, pitch: [-0.2, 0.1] };
  // a vehicle at rest whose turret turns 1 rad/s: yaw(t) = t
  const pos = [], gun = [];
  for (let i = 0; i <= 40; i++) { pos.push(i * 0.1, 0, 0, 0, 0, 0, 0); gun.push(i * 0.1, i * 0.1, 0.5); }
  const r = { v: { own: false }, md, track: { pos: new Float64Array(pos), np: 41, gun: new Float64Array(gun), ng: 41 } }, R = rig(md);
  assert.ok(box.poseInto(r, 2.0 - 0.21, R.g, R.t, R.k));
  assert.ok(Math.abs(R.t.rotation.y - (2.0 - 0.11)) < 1e-9, 'turret yaw at the clock less 0.11 s: ' + R.t.rotation.y);
});

// a synthetic shooter: hull tilted, the gun 1.5 deg off a recorded flight whose line passes 0.12 m beside the pivot
const MD = { turretAt: [0, 1.65, 0.35], gunAt: [0, 0.71, 0.4], gunLength: 7.4, pitch: [-0.21, 0.17] };
function synthetic(offDeg, sideways) {
  const R = rig(MD); R.g.position.set(10, 2, -5); R.g.rotation.set(0.03, 0.4, -0.02, 'YXZ'); R.t.rotation.y = 0.9; R.k.rotation.x = 0.05; R.g.updateMatrixWorld(true);
  const m = muzzleOf(R, MD), axis = m.muzzle.clone().sub(m.pivot).normalize();
  const side = new T.Vector3(0, 1, 0).cross(axis).normalize(), dir = axis.clone().applyAxisAngle(sideways ? new T.Vector3(0, 1, 0) : side, offDeg / DEG);
  const S = m.pivot.clone().add(side.clone().multiplyScalar(0.12)), v = dir.multiplyScalar(950), E = S.clone().add(dir.clone().normalize().multiplyScalar(8.6));
  return { R, x: [5, 1, 0, S.x, S.y, S.z, v.x, v.y, v.z, 9.81, 5.01, E.x, E.y, E.z] };
}
function apply(R, a) { R.t.rotation.y += a.dyaw; R.k.rotation.x += a.dpitch; R.g.position.x += a.shift[0]; R.g.position.y += a.shift[1]; R.g.position.z += a.shift[2]; }
ok('aimAt: the barrel along the recorded velocity, its pivot on the recorded start - the line leaves the bore', () => {
  const { R, x } = synthetic(1.5), before = miss(R, MD, x), a = PB.aimAt(poseOf(R), MD, x);
  assert.ok(a, 'corrected');
  assert.ok(Math.abs(a.angle - before.angle) < 1e-6, 'its angle is the drawn gun\'s to the velocity ' + a.angle + ' / ' + before.angle);
  apply(R, a);
  const after = miss(R, MD, x);
  assert.ok(after.angle < 1e-6 && after.pivot < 1e-6, 'along the velocity ' + after.angle + ' deg, pivot on the start ' + after.pivot);
  assert.ok(before.side > 0.1, 'before: beside ' + before.side);
  assert.ok(after.side < 1e-4, 'after: on the line ' + after.side);
  assert.ok(R.k.rotation.x >= MD.pitch[0] && R.k.rotation.x <= MD.pitch[1], 'pitch within the limits');
  console.log('  synthetic: beside ' + before.side.toFixed(3) + ' -> ' + after.side.toExponential(1) + ' m, gun ' + before.angle.toFixed(2) + ' deg off the velocity');
});
ok('aimAt: the line first - the pitch follows it past the page\'s limits (the drawn hull\'s tilt is the error there)', () => {
  const { R, x } = synthetic(1.5), md = Object.assign({}, MD, { pitch: [-0.21, R.k.rotation.x] }), a = PB.aimAt(poseOf(R), md, x);
  apply(R, a); const m = miss(R, md, x);
  assert.ok(m.angle < 1e-6 && m.side < 1e-6, 'along the line ' + m.angle);
});
ok('aimAt: a twin gun - the shot leaves its own barrel (shotOffsets by the shot\'s gunIndex)', () => {
  const md = Object.assign({}, MD, { shotOffsets: [[-0.2, 0, 0], [0.2, 0, 0]] }), { R, x } = synthetic(1.5);
  const row = x.slice(); while (row.length < 19) row.push(null); row[19] = 1;
  const a = PB.aimAt(poseOf(R), md, row); apply(R, a); R.g.updateMatrixWorld(true);
  const barrel = new T.Vector3(0.2, 0, 0).applyMatrix4(R.k.matrixWorld), S = new T.Vector3(x[3], x[4], x[5]);
  assert.ok(barrel.distanceTo(S) < 1e-6, 'barrel 1 on the recorded start ' + barrel.distanceTo(S));
  const pivot = new T.Vector3().applyMatrix4(R.k.matrixWorld); assert.ok(Math.abs(pivot.distanceTo(S) - 0.2) < 1e-6, 'the pivot 0.2 m off it');
});
ok('aimAt: a gun far off (40 deg, a turret mid-turn) is turned too, over a longer window; no angle cap', () => {
  const { R, x } = synthetic(40, true), a = PB.aimAt(poseOf(R), MD, x);
  assert.ok(a && a.angle > 39, JSON.stringify(a));
  assert.ok(a.half > PB.AIM_HALF[0] && a.half <= PB.AIM_HALF[1], 'half window ' + a.half);
  apply(R, a);
  const m = miss(R, MD, x); assert.ok(m.side < 1e-6 && m.angle < 1e-6, 'on the line, along it ' + m.side + ' ' + m.angle);
  const s = synthetic(1.5), b = PB.aimAt(poseOf(s.R), MD, s.x); assert.strictEqual(b.half, PB.AIM_HALF[0], 'a small angle: the shortest window');
});
ok('aimWhy: by cause - not turned when the shooter is not in sight or stands on a held (old) sample; turned otherwise', () => {
  const pos = [0, 0, 0, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0, 30, 5, 0, 5, 0, 0, 0, 30.1, 5, 0, 5, 0, 0, 0], k = { pos: new Float64Array(pos), np: 4 };
  assert.strictEqual(PB.aimWhy(k, [[0, 100]], 0.25, 0.04), null, 'fresh, in sight');
  assert.ok(/sight/.test(PB.aimWhy(k, [[10, 100]], 5, 4.79)), 'not in sight');
  assert.ok(/held/.test(PB.aimWhy(k, [[0, 100]], 20, 19.79)), 'an old sample held, the next 10 s away');
  assert.strictEqual(PB.aimWhy(k, [[0, 100]], 30.0, 29.79), null, 'spotted: the next sample 0.21 s ahead is used (posSpan), turned');
});
ok('posSpan: a vehicle spotted after a long gap stands on its fresh sample, not 30 s back; gunSpan alike', () => {
  const k = { pos: new Float64Array([0, 0, 0, 0, 0, 0, 0, 30, 5, 0, 5, 0, 0, 0]), np: 2, gun: new Float64Array([0, 0, 0, 30, 1, 0]), ng: 2 };
  assert.deepStrictEqual(PB.posSpan(k, 29.79), { a: 1, b: 1, f: 0, held: false });
  assert.deepStrictEqual(PB.posSpan(k, 20), { a: 0, b: 0, f: 0, held: true });
  assert.strictEqual(PB.posSpan(k, -1), null);
  assert.strictEqual(PB.gunSpan(k, 29.9).a, 1);
  assert.strictEqual(PB.gunSpan(k, -1).a, 0, 'the gun before its first packet: the first');
});
ok('two shells of one gun at one tick (an autocannon on the move): each its own moment, each leaves the barrel', () => {
  // a shooter driving +x at 18 m/s (Fjords 24.11, Tesak, 4:08: 1.8 m apart); its packets every 0.1 s
  const pos = [], gun = [];
  for (let i = 0; i <= 60; i++) { pos.push(i * 0.1, i * 1.8, 0, 0, Math.PI / 2, 0, 0); gun.push(i * 0.1, 0, 0.5); }
  const track = { pos: new Float64Array(pos), np: 61, gun: new Float64Array(gun), ng: 61 }, box = page(true), md = MD, R = rig(md);
  const r = { v: { own: false, sight: [[0, 10]] }, md, track };
  // the recorded starts: the barrel's start at the tick and 0.05 s later, both stamped at 3.0 s; shotIDs in firing order
  function startAt(clock) { box.aimRaw = true; box.poseInto(r, clock - box.delayOf(r), R.g, R.t, R.k); box.aimRaw = false; R.g.updateMatrixWorld(true); return new T.Vector3().applyMatrix4(R.k.matrixWorld); }
  const s0 = startAt(3.0), s1 = startAt(3.05), v = new T.Vector3(950, 0, 0);
  const row = (S, id) => [3.0, 7, 0, S.x, S.y, S.z, v.x, v.y, v.z, 9.81, 3.2, S.x + 190, S.y, S.z, 0, 30, String(id), null, null, 0];
  const shots = PB.spreadTicks([row(s1, 4096), row(s0, 2048)]);
  assert.deepStrictEqual(shots.map((x) => [x[16], x[0], x[20]]), [['2048', 3.0, 3.0], ['4096', 3.05, 3.0]], 'moments t and t + TICK / 2 in shotID order, the stamp kept');
  // computeMuzzles' passes over both
  box.aimRaw = true;
  const rows = shots.map((x) => { box.poseInto(r, x[0] - box.delayOf(r), R.g, R.t, R.k); const a = PB.aimAt(poseOf(R), md, x); return [x[0], a.dyaw, a.dpitch, a.half].concat(a.shift); });
  box.aimRaw = false; r.aim = PB.aimTable(rows);
  const S = [s0, s1];
  shots.forEach((x, i) => { box.poseInto(r, x[0] - box.delayOf(r), R.g, R.t, R.k); R.g.updateMatrixWorld(true); const d = new T.Vector3().applyMatrix4(R.k.matrixWorld).distanceTo(S[i]); assert.ok(d < 1e-6, 'shell ' + i + ' off its barrel ' + d); });
  // as before (one moment for both): the second start stood this far from the barrel
  assert.ok(s0.distanceTo(s1) > 0.8, 'the pair 0.9 m apart ' + s0.distanceTo(s1));
  // a twin gun's two barrels (another gunIndex) keep their tick; a shell already in flight keeps its stamp and is not moved onto
  const tw = PB.spreadTicks([row(s0, 2048), Object.assign(row(s0, 4096), { 19: 1 })]);
  assert.deepStrictEqual(tw.map((x) => x[0]), [3.0, 3.0]);
  const far = row(new T.Vector3(s0.x + 92, s0.y, s0.z), 4096), fl = PB.spreadTicks([row(s0, 2048), far]);
  assert.deepStrictEqual(fl.map((x) => x[0]), [3.0, 3.0], 'in flight: the stamp');
  assert.ok(/in flight/.test(PB.aimWhy(track, r.v.sight, 3.0, 3.0 - 0.21, far)), 'in flight: not moved');
  assert.strictEqual(PB.aimWhy(track, r.v.sight, 3.0, 3.0 - 0.21, row(s0, 2048)), null, 'at the barrel: moved');
});
function series(A, t0, t1, dt) { const out = [], o = [0, 0, 0, 0, 0]; for (let t = t0; t <= t1 + 1e-12; t += dt) { PB.aimBlend(A, t, o); out.push([t, o[0], o[1]]); } return out; }
function maxStep(s) { let m = 0; for (let i = 1; i < s.length; i++) m = Math.max(m, Math.abs(s[i][1] - s[i - 1][1]), Math.abs(s[i][2] - s[i - 1][2])); return m; }
ok('aimBlend: the full offset at the shot, nothing outside the window, continuous and eased (no step)', () => {
  const W = 2 * PB.AIM_HALF[0]; assert.ok(W >= 0.2 && W <= 0.3, 'window ' + W);
  const A = PB.aimTable([[10, 0.02, -0.01, 0, 0.003, 0, 0]]), o = [0, 0, 0, 0, 0];
  PB.aimBlend(A, 10, o); assert.deepStrictEqual(o, [0.02, -0.01, 0.003, 0, 0], 'at the shot (yaw, pitch, the shift)');
  PB.aimBlend(A, 10 - W / 2 - 1e-6, o); assert.deepStrictEqual(o, [0, 0, 0, 0, 0], 'before the window: the packets');
  PB.aimBlend(A, 10 + W / 2 + 1e-6, o); assert.deepStrictEqual(o, [0, 0, 0, 0, 0], 'after it: back on the packets');
  const s = series(A, 9.8, 10.2, 0.0005), step = maxStep(s);
  // eased: the largest change in 0.5 ms is 1.5 x the mean slope (smoothstep's peak), a step would be the whole 0.02
  assert.ok(step < 0.02 * 1.5 * 0.0005 / (W / 2) * 1.01, 'largest change in 0.5 ms ' + step);
  PB.aimBlend(A, 10 - W / 2 + 0.001, o); assert.ok(Math.abs(o[0]) < 1e-5, 'eased in: ' + o[0]);
  PB.aimBlend(null, 10, o); assert.deepStrictEqual(o, [0, 0, 0, 0, 0], 'no table');
});
ok('aimBlend: two shots 0.1 s apart (an autoloader) blend from one recorded direction to the next, no step', () => {
  const A = PB.aimTable([[10, 0.03, 0.01], [10.1, -0.02, 0.0], [12, 0.01, 0.01]]), o = [0, 0, 0, 0, 0];
  PB.aimBlend(A, 10, o); assert.deepStrictEqual(o.slice(0, 2), [0.03, 0.01]);
  PB.aimBlend(A, 10.1, o); assert.deepStrictEqual(o.slice(0, 2), [-0.02, 0.0]);
  PB.aimBlend(A, 10.05, o); assert.ok(Math.abs(o[0] - 0.005) < 1e-12, 'half way ' + o[0]);
  const step = maxStep(series(A, 9.8, 10.4, 0.0005));
  assert.ok(step < 0.05 * 1.5 * 0.0005 / 0.1 * 1.01, 'largest change in 0.5 ms ' + step);
  // the same time twice (two barrels at one tick): one anchor, no division by zero
  const B = PB.aimTable([[10, 0.03, 0.01], [10, 0.01, 0.01]]); PB.aimBlend(B, 10, o); assert.ok(o.every(Number.isFinite));
});
ok('the page poses the shooter with the correction at every clock (pure in time: back and forth the same)', () => {
  const box = page(true), md = MD, R = rig(md);
  const pos = [], gun = [];
  for (let i = 0; i <= 40; i++) { pos.push(i * 0.1, 0, 0, 0, 0, 0, 0); gun.push(i * 0.1, 0.5, 0.5); }
  const r = { v: { own: false }, md, track: { pos: new Float64Array(pos), np: 41, gun: new Float64Array(gun), ng: 41 }, aim: PB.aimTable([[2, 0.04, -0.01, 0, 0.2, 0, 0]]) };
  const at = (t) => { box.poseInto(r, t - box.delayOf(r), R.g, R.t, R.k); return [R.t.rotation.y, R.k.rotation.x, R.g.position.x]; };
  const a = at(2), b = at(3), c = at(2);
  assert.ok(Math.abs(a[0] - (0.5 + 0.04)) < 1e-9 && Math.abs(a[2] - 0.2) < 1e-9, 'yaw and shift at the shot ' + a);
  assert.deepStrictEqual(a, c, 'the same pose for the same clock after a seek');
  assert.ok(Math.abs(b[0] - 0.5) < 1e-9, 'away from the shot: the packets');
  box.aimRaw = true; assert.ok(Math.abs(at(2)[0] - 0.5) < 1e-9, 'aimRaw: the packets only (computeMuzzles\' first pass)');
});
ok('the pitch range is the gun\'s absolute limits (Ares 90 C: table -0.7854, absolute -0.8085 fitted 12.11), the tables only without them', () => {
  const box = page(true);
  // Ares 90 C: the extremes of its per-yaw table (the mod's vehicle file) against the absolute limits the packets are packed over
  const ares = { gunPitchLimits: { samples: [[-3.14, -0.7854, 0.1745], [0, -0.30, 0.10], [3.14, -0.7854, 0.1745]], absolute: [-0.8085, 0.1573] } };
  assert.deepStrictEqual(Array.from(box.gunPitchRange(ares)), [-0.8085, 0.1573]);
  assert.deepStrictEqual(Array.from(box.gunPitchRange({ gunPitchLimits: { samples: ares.gunPitchLimits.samples } })), [-0.7854, 0.1745], 'no absolute: the tables');
  assert.deepStrictEqual(Array.from(box.gunPitchRange({})), [-0.2, 0.1], 'nothing: the old default');
  assert.ok(/pitch:\s*gunPitchRange\(veh\)/.test(SRC), 'modelOf takes it');
});

// ---- part 2: his shot
const FIX = path.join(__dirname, 'fixtures-local', 'structure-roofs-2026-11-28'), BATTLE = '2310514380649494419-2c4fe1828e2b', GEO = path.join(FIX, 'F10_AMX_50B-geometry.json');
if (!fs.existsSync(path.join(FIX, BATTLE + '.wotreplay')) || !fs.existsSync(GEO)) { console.log('SKIP his shot: no local fixture (' + FIX + ')'); console.log(passed + ' passed'); process.exit(0); }
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
(async () => {
  const info = data(path.join(FIX, BATTLE + '.js')), defs = data(path.join(FIX, info.defs + '.js'));
  const stream = await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, BATTLE + '.wotreplay'))), info.id);
  const b = PB.build(defs, info, stream).battle, start = b.meta.periods.find((q) => q[1] === 3)[0];
  const ID = 539166654, v = b.vehicles.find((q) => q.id === ID), md = JSON.parse(fs.readFileSync(GEO, 'utf8'));
  const x = b.shots.find((q) => Math.abs(q[0] - start - 64) < 0.05 && q[1] === ID), life = PB.lifeAt(v, x[0]);
  const r = { v, md, track: PB.trackOf({ pos: v.pos, np: v.np, gun: v.gun, ng: v.ng, hp: v.hp, nh: v.nh }, life) };
  const box = page(true), R = rig(md);
  // computeMuzzles' two passes: the packets' pose at the shot -> the offset of every non-ricochet shot of this vehicle
  box.aimRaw = true;
  const rows = b.shots.filter((q) => q[1] === ID && !q[2] && !PB.aimWhy(r.track, v.sight, q[0], q[0] - box.delayOf(r))).map((q) => { box.poseInto(r, q[0] - box.delayOf(r), R.g, R.t, R.k); const a = PB.aimAt(poseOf(R), md, q); return [q[0], a.dyaw, a.dpitch, a.half].concat(a.shift); });
  box.poseInto(r, x[0] - box.delayOf(r), R.g, R.t, R.k);
  const before = miss(R, md, x);
  box.aimRaw = false; r.aim = PB.aimTable(rows);
  box.poseInto(r, x[0] - box.delayOf(r), R.g, R.t, R.k);
  const after = miss(R, md, x);
  ok('his shot at 1:04: the drawn barrel along the recorded flight, its pivot on the recorded start, at the shot', () => {
    assert.ok(before.side > 0.03, 'before ' + before.side);
    assert.ok(after.side < 0.005 && after.angle < 0.01 && after.pivot < 0.005, 'after ' + JSON.stringify(after));
    console.log('  his shot (delays 0.21 / 0.11): pivot ' + before.pivot.toFixed(3) + ' -> ' + after.pivot.toFixed(4) + ' m, gun ' + before.angle.toFixed(2) + ' -> ' + after.angle.toFixed(3) + ' deg off the velocity, beside at the muzzle ' + before.side.toFixed(3) + ' -> ' + after.side.toFixed(4) + ' m');
  });
  ok('his shooter 0.3 s later: back on the packets', () => {
    box.poseInto(r, x[0] + 0.3 - box.delayOf(r), R.g, R.t, R.k); const y = R.t.rotation.y;
    box.aimRaw = true; box.poseInto(r, x[0] + 0.3 - box.delayOf(r), R.g, R.t, R.k); box.aimRaw = false;
    assert.ok(Math.abs(y - R.t.rotation.y) < 1e-12);
  });
  console.log(passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
