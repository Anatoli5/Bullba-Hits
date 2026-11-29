// D-130 (29.11.2026, the user in the game on 1.40): Replays' shot view "AMX 50 B -> 60TP", Prokhorovka 28.11 19:53, the
// shot at 1:04 at point-blank range: (1) the dashed tracer left the END of the barrel and bent to reach the hit; (2) the
// episode's camera stood at the gun (the aiming view) until the shot, then JUMPED to the barrel's end, a metre from the
// target's hull. Cause, measured on his battle (shot 26 of the fixture: TKingTiger's AMX 50 B at Tiger_SOBR's 60TP, 8.58 m
// from the recorded start to the recorded end): the recorded tracer starts at the shooter's gun PIVOT (0.41 m from the
// drawn pivot with the client delay); the page moved the drawn start onto the drawn muzzle, 7.4 m ahead (the AMX 50 B
// barrel), skipping the flight inside the barrel and fading the muzzle's 0.38 m sideways offset (the drawn gun 2.0 deg
// off the recorded velocity) out over the 1.0 m left - the bend; and the eye's travel began at that muzzle. Now the drawn
// arc is the recorded flight from the pivot (battle.js trajectory(shot, endpoint, why)); the eye leaves from where the
// aiming eye stood (shot-view.js ARTY.glideEye; the gun's view stands at the recorded start, so nothing moves at release).
// Part 1 synthetic + the page's wiring (always); part 2 his shot (tests/fixtures-local/structure-roofs-2026-11-28,
// skipped when absent). RED on 1.40.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web', 'playback');
const PB = require(path.join(WEB, 'battle.js'));
const sb = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(WEB, 'shot-view.js'), 'utf8'), sb);
const A = sb.window.BullbaShotView.arty;
const sub = (a, b) => a.map((x, i) => x - b[i]), len = (a) => Math.hypot(a[0], a[1], a[2]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }

// the recorded flight at time t (start + v t - g t^2 / 2), and the farthest a drawn arc's samples stand from it
function recorded(s, t) { return [s[3] + s[6] * t, s[4] + s[7] * t - 0.5 * s[9] * t * t, s[5] + s[8] * t]; }
function offRecorded(s, p) {
  const h = Math.hypot(s[6], s[8]), T = Math.hypot(s[11] - s[3], s[13] - s[5]) / h;
  let worst = 0;
  p.samples.forEach((q) => { let best = Infinity; for (let i = 0; i <= 4000; i++) best = Math.min(best, len(sub(recorded(s, T * i / 4000), q.p))); worst = Math.max(worst, best); });
  return worst;
}
// the farthest a drawn arc stands from the straight chord start -> end
function offChord(p) {
  const a = p.samples[0].p, c = sub(p.samples[p.samples.length - 1].p, a), cl = len(c);
  return Math.max.apply(null, p.samples.map((q) => { const d = sub(q.p, a), along = dot(d, c) / cl; return Math.sqrt(Math.max(0, dot(d, d) - along * along)); }));
}
function shot(start, velocity, end, gravity) { return [0, 1, 0].concat(start, velocity, [gravity == null ? 9.81 : gravity, 1], end); }

// ---- part 1
ok('the drawn arc takes no muzzle: trajectory(shot, endpoint, why)', () => {
  assert.strictEqual(PB.trajectory.length, 3, 'its parameters');
});
ok('a synthetic 8.6 m shot: the arc starts at the recorded start and lies on the recorded flight', () => {
  const T = 8.6 / 950, s = shot([0, 1, 0], [950, -20, 30], null);
  s.splice(11, 3, ...recorded(s, T));
  const p = PB.trajectory(s, null, {});
  assert.ok(len(sub(p.point(0), [0, 1, 0])) < 1e-9, 'start ' + p.point(0));
  assert.ok(offRecorded(s, p) < 1e-3, 'off the recorded flight ' + offRecorded(s, p));
  assert.ok(Math.abs(p.length - len(sub(s.slice(11, 14), s.slice(3, 6)))) < 1e-3, 'its whole length ' + p.length);
});
ok('the page feeds no drawn muzzle into a tracer (playback.js)', () => {
  const src = fs.readFileSync(path.join(WEB, 'playback.js'), 'utf8');
  assert.ok(!/trajectory\([^)]*muzzleOffsets/.test(src), 'a trajectory call takes muzzleOffsets');
  assert.ok(!/muzzleOffsets\[s\]/.test(src), 'poseTracers starts its straight line at the drawn muzzle');
});
ok('the eye leaves from the aiming eye (ARTY.glideEye) and the episode uses it on the arc', () => {
  assert.strictEqual(typeof A.glideEye, 'function', 'ARTY.glideEye');
  const eye = [5, 1, 0], start = [0, 1, 0], from = [-3, 2.5, 0.4];
  assert.deepStrictEqual(Array.from(A.glideEye(eye, start, from, 0), (x) => +x.toFixed(9)), [2, 2.5, 0.4], 'at release: the aiming eye plus the travel so far');
  assert.deepStrictEqual(Array.from(A.glideEye(eye, start, from, 1)), eye, 'at the end: on the line');
  const src = fs.readFileSync(path.join(WEB, 'shot-view.js'), 'utf8'), body = src.slice(src.indexOf('function linePose('), src.indexOf('function camera(t)'));
  assert.ok(/ARTY\.glideEye\(/.test(body) && !/if \(f < 1 && !L\.path\)/.test(body), 'linePose glides on a recorded arc too');
});
// the episode frame by frame (60 fps, 1.28's eased pace: smoothstep over max(0.6 s, flight)), the eye from `from`
function episode(p, from) {
  const pt = (u) => p.point(u), dur = Math.max(0.6, p.duration), endU = 1 - Math.min(p.length, 6) / p.length, out = [from];
  for (let t = 1 / 60; t <= dur + 1e-9; t += 1 / 60) {
    const f = Math.min(1, t / dur), sm = f * f * (3 - 2 * f), fr = A.easedFrame(p, pt, sm, endU, Math.min(1, t / p.duration));
    out.push(A.glideEye(fr.eye, p.point(0), from, sm));
  }
  return out;
}
function steps(eyes) { const d = []; for (let i = 1; i < eyes.length; i++) d.push(len(sub(eyes[i], eyes[i - 1]))); return d; }
ok('the gun view at a synthetic 300 m shot: no step at release, the eye on the arc as before', () => {
  const s = shot([0, 1, 0], [950, 0, 0], null); s.splice(11, 3, ...recorded(s, 300 / 950));
  const p = PB.trajectory(s, null, {}), d = steps(episode(p, p.point(0)));
  assert.ok(d[0] <= Math.max.apply(null, d.slice(1)) + 1e-9, 'release step ' + d[0]);
});
ok('a recorded camera 6 m behind and 2 m over the start: the eye glides, no step over a frame\'s travel', () => {
  const s = shot([0, 1, 0], [950, 0, 0], null); s.splice(11, 3, ...recorded(s, 40 / 950));
  const p = PB.trajectory(s, null, {}), d = steps(episode(p, [-6, 3, 0]));
  assert.ok(d[0] < 0.5 && d[0] <= Math.max.apply(null, d.slice(1)) + 1e-9, 'release step ' + d[0] + ' vs ' + Math.max.apply(null, d.slice(1)));
});

// ---- part 2: his shot
const FIX = path.join(__dirname, 'fixtures-local', 'structure-roofs-2026-11-28'), BATTLE = '2310514380649494419-2c4fe1828e2b';
if (!fs.existsSync(path.join(FIX, BATTLE + '.wotreplay'))) { console.log('SKIP his shot: no local fixture (' + FIX + ')'); console.log(passed + ' passed'); process.exit(0); }
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
(async () => {
  const info = data(path.join(FIX, BATTLE + '.js')), defs = data(path.join(FIX, info.defs + '.js'));
  const stream = await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, BATTLE + '.wotreplay'))), info.id);
  const b = PB.build(defs, info, stream).battle;
  const start = b.meta.periods.find((q) => q[1] === 3)[0];
  const s = b.shots.find((x) => Math.abs(x[0] - start - 64) < 0.05 && x[1] === 539166654);
  ok('his shot at 1:04: the AMX 50 B at 8.58 m', () => {
    assert.ok(s, 'the shot');
    assert.ok(Math.abs(len(sub(s.slice(11, 14), s.slice(3, 6))) - 8.58) < 0.01);
  });
  ok('his tracer: from the recorded start (the pivot) to the hit, on the recorded flight, straight', () => {
    const why = {}, p = PB.trajectory(s, null, why);
    assert.ok(p, why.text);
    assert.ok(len(sub(p.point(0), s.slice(3, 6))) < 1e-9, 'starts at the recorded start: ' + p.point(0));
    assert.ok(len(sub(p.point(1), s.slice(11, 14))) < 1e-9, 'ends at the recorded end');
    const off = offRecorded(s, p), bend = offChord(p);
    // the recorded end itself lies mm off the recorded parabola (WoT-Base KNOWLEDGE-mechanics: median 6 mm); the arc's
    // end is put on it (delta * u^2), so the whole arc stands within that of the flight
    assert.ok(off < 0.01, 'off the recorded flight ' + off + ' m');
    assert.ok(bend < 0.01, 'off the straight chord ' + bend + ' m');
    assert.ok(p.length > 8.5, 'the eye has its whole 8.6 m to travel (1.40: 1.0 m past the muzzle) ' + p.length);
    console.log('  his shot: off the recorded flight ' + off.toExponential(1) + ' m, off the chord ' + bend.toFixed(4) + ' m, length ' + p.length.toFixed(2) + ' m');
  });
  ok('his episode in the gun view: no step at release', () => {
    const p = PB.trajectory(s, null, {}), d = steps(episode(p, s.slice(3, 6)));
    assert.ok(d[0] <= Math.max.apply(null, d.slice(1)) + 1e-9, 'release step ' + d[0]);
  });
  console.log(passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
