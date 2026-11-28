// HITS' MAP OBJECTS (BACKLOG 132 stage 6, 28.11.2026; outputs/shot-objects-2026-11-28.md E): the battle the mod makes of the
// user's replay window (tests/test_shot_objects_hits.py --write: replay_records.Converter -> replay_battle.build, as JSON,
// run here with the Python on PATH or $PYTHON). The user's case: Monastery 28.11 00:45, Ashigaru's 105 mm shell (tracer 33570923, replay
// clock 70.715) stops at 70.815 on a Vz. 71 Tesak after two fragiles of chunk 0x7e7f were broken by a shell in that tick ->
// the Hits record of that hit carries 2 passed objects and its hit line loses 50 mm, with the "+ 2 map objects 50 mm" chip.
// The same battle without its 'destruction' key (records of format 1) -> no objects, no chip.
// The chip's objects drawn as signs on the incoming hit line (web/viewer.js objectMarks): as many, on the line, outside the
// vehicle, in the order of passage; none for a hit without objects.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'web', 'shot-context.js'));
['ballistics.js', 'shot-shell.js', 'armor-line.js'].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', f), 'utf8'), { filename: f }));
const SC = globalThis.ArmorShotContext, B = globalThis.ArmorBallistics, SS = globalThis.BullbaShotShell, AL = globalThis.BullbaArmorLine;

const os = require('os'), { spawnSync } = require('child_process');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-objects-'));
const made = spawnSync(process.env.PYTHON || 'python', [path.join(__dirname, 'test_shot_objects_hits.py'), '--write', TMP], { encoding: 'utf8' });
assert.strictEqual(made.status, 0, 'the conversion by the mod: ' + (made.error || made.stderr));
const read = (n) => JSON.parse(fs.readFileSync(path.join(TMP, n), 'utf8'));
const battle = read('battle.json'), old = read('old.json');
fs.rmSync(TMP, { recursive: true, force: true });
let checks = 0;
const hit = battle.hits.find((h) => h.attackerId === 538285495 && h.targetId === 538285507 && h.damage === 354);
assert.ok(hit, 'the hit Ashigaru -> Tesak, 354 damage');
// its shell: the shooter's tracer whose stop is the hit's tick (Hits ties it by resolve() on the hit's scene; this battle has
// no scene, the replay's tie is the same tracer: shotId 33570923)
const tracer = battle.shotEvents.find((e) => e.event === 'tracer' && e.shotId === '33570923');
assert.ok(tracer && tracer.shooterId === hit.attackerId, 'tracer 33570923 is the shooter\'s');
const stop = battle.shotEvents.find((e) => e.event === 'stop' && e.tracerId === tracer.id);
assert.ok(stop && Math.abs(stop.gameTime - hit.gameTime) < 1e-6, 'its stop is the hit\'s tick');

const passed = SC.passedObjects(battle, tracer);
assert.strictEqual(passed.length, 2, '2 passed objects: ' + JSON.stringify(SC.recordObjects(battle).value.stats));
const R = SC.recordObjects(battle), O = R.value.byShot[R.byTracer[tracer.id]];
assert.deepStrictEqual(O.broke, []);
assert.deepStrictEqual(O.shared, []);
// the other shell of that second (33568875, 70.015, its hit 389) passed nothing; the vehicles' own breaks are nobody's
battle.shotEvents.filter((e) => e.event === 'tracer' && e !== tracer).forEach((e) => assert.deepStrictEqual(SC.passedObjects(battle, e), [], 'tracer ' + e.shotId));

// the hit line as app.js shotStats builds it: the hit's shell on its path (onPath), cast through a plate it pierces for sure
const ap = B.shell('ARMOR_PIERCING', 175, 105);
const plate = B.triangle([-5, -5, 0], [5, -5, 0], [0, 5, 0], 1, 'armor_1', { armor: 140, vehicleDamageFactor: 1, useHitAngle: true, mayRicochet: true, checkCaliberForRicochet: true, checkCaliberForHitAngleNorm: true });
const E = B.fromTriangles([plate]), o = [0, 0, -3], d = [0, 0, 1];
const plain = E.ray(o, d, ap), r = E.ray(o, d, SS.onPath(ap, passed));
const loss = plain.remaining - r.remaining;
assert.strictEqual(loss, 50, '-50 mm: ' + plain.remaining + ' -> ' + r.remaining);
const chip = AL.line(r, ap.penetration, 100, {}).groups.find((g) => g.kind === 'objects');
assert.ok(chip && chip.text === '+ 2 map objects 50 mm', 'the chip: ' + (chip && chip.text));

checks += 8;
// THE SIGNS ON THE HIT LINE (viewer.js objectMarks, drawn by setPathObjects from the hit line's shell that app.js shotStats
// hands it): one per object of the chip, on the incoming line, outside the vehicle, in the order the shell met them. The
// line: this hit's own tracer arc to its stop (game axes, as the scene's line is the tracer carried onto the hit); the
// vehicle: a stand-in Tesak-sized box the stop lies inside, just behind its face.
const V = (() => { const win = {performance: {now: () => 0}, THREE: {}}; win.window = win; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'viewer.js'), 'utf8'), win); return win.ArmorViewer; })();
const lineShell = SS.onPath(ap, passed);
const arc = (() => {
  const o = tracer.origin, v = tracer.velocity, g = tracer.gravity, sp = Math.hypot(...v), tEnd = Math.hypot(...[0, 1, 2].map((i) => stop.position[i] - o[i])) / sp;
  return Array.from({length: 25}, (_, i) => { const t = tEnd * i / 24; return [o[0] + v[0] * t, o[1] + v[1] * t - .5 * g * t * t, o[2] + v[2] * t]; });
})();
const tip = arc[arc.length - 1], into = [0, 1, 2].map((i) => tip[i] - arc[arc.length - 2][i]), il = Math.hypot(...into), travel = into.map((x) => x / il);
const half = [1.6, 1.2, 3.3], centre = [0, 1, 2].map((i) => tip[i] + travel[i] * 1.0);
const box = {min: centre.map((c, i) => c - half[i]), max: centre.map((c, i) => c + half[i])};
const inBox = (p) => [0, 1, 2].every((i) => p[i] >= box.min[i] - 1e-9 && p[i] <= box.max[i] + 1e-9);
assert.ok(inBox(tip), 'the stand-in vehicle holds the contact');
// the distance from p to the polyline
const offLine = (p, L) => Math.min(...L.slice(1).map((b, k) => { const a = L[k], ab = [0, 1, 2].map((i) => b[i] - a[i]), ap2 = [0, 1, 2].map((i) => p[i] - a[i]),
  u = Math.max(0, Math.min(1, ab.reduce((s, x, i) => s + x * ap2[i], 0) / ab.reduce((s, x) => s + x * x, 0))); return Math.hypot(...[0, 1, 2].map((i) => a[i] + ab[i] * u - p[i])); }));
const marks = V.objectMarks(lineShell.outer, arc, box);
assert.strictEqual(marks.length, r.outer.length, 'as many signs as the chip counts objects (' + chip.text + ')');
assert.strictEqual(marks.length, 2);
marks.forEach((m, k) => {
  assert.ok(offLine(m.pos, arc) < 1e-6, 'sign ' + k + ' stands on the incoming line: ' + offLine(m.pos, arc));
  assert.ok(!inBox(m.pos), 'sign ' + k + ' stands outside the vehicle');
  assert.ok(Math.abs(Math.hypot(...m.dir) - 1) < 1e-9 && m.dir.reduce((s, x, i) => s + x * travel[i], 0) > .999, 'sign ' + k + ' faces along the line');
});
const back = marks.map((m) => Math.hypot(...[0, 1, 2].map((i) => m.pos[i] - tip[i])));
assert.ok(back[0] > back[1], 'the first object passed stands farther out than the last: ' + back.map((x) => x.toFixed(2)).join(' > '));
assert.ok(back[0] < 15, 'near enough the vehicle to be framed with it: ' + back[0].toFixed(2) + ' m');
// a hit whose shell passed nothing: the plain shell, no signs; no line, no signs
assert.strictEqual(V.objectMarks(ap.outer, arc, box).length, 0, 'no objects: no signs');
assert.strictEqual(V.objectMarks(lineShell.outer, [tip], box).length, 0, 'no line: no signs');
checks += 10;
// an older battle (no 'destruction'): as before - no objects, the plain shell, no chip
{
  assert.strictEqual(SC.recordObjects(old), null);
  const t = old.shotEvents.find((e) => e.event === 'tracer' && e.shotId === '33570923');
  assert.deepStrictEqual(SC.passedObjects(old, t), []);
  assert.strictEqual(SS.onPath(ap, SC.passedObjects(old, t)), ap, 'the shell itself');
  assert.ok(!AL.line(E.ray(o, d, ap), ap.penetration, 100, {}).groups.some((g) => g.kind === 'objects'));
  assert.strictEqual(V.objectMarks(SS.onPath(ap, SC.passedObjects(old, t)).outer, arc, box).length, 0, 'no signs');
  checks += 5;
}
process.stdout.write('test_shot_objects_hits: ' + checks + ' checks OK (' + passed.length + ' passed objects, -' + loss + ' mm, "' + chip.text + '", ' + marks.length + ' signs at ' + back.map((x) => x.toFixed(1)).join(', ') + ' m)\n');
