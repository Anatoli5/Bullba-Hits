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
// THE SIGNS' LOOK (28.11 after 1.38, user: a plain square, "very light", its colour and opacity his to set): grey at 15 % by
// default; each of the five colours is the one its named thing is drawn with, read from that thing's owner; the page's two
// controls carry the same defaults and are kept and read back by the Settings' one store (settings-store.js).
{
  const win = {performance: {now: () => 0}, THREE: {}, ArmorBallistics: B}; win.window = win;
  ['screen-armor.js', 'viewer.js'].forEach((f) => vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', f), 'utf8'), win, { filename: f }));
  const W = win.ArmorViewer, src = fs.readFileSync(path.join(ROOT, 'web', 'viewer.js'), 'utf8');
  const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
  const lit = (re) => { const m = re.exec(src); assert.ok(m, 'viewer.js: ' + re); return m[1]; };
  assert.deepStrictEqual(Array.from(W.PATH_SIGN.colours), ['grey', 'white', 'cyan', 'magenta', 'red']);
  assert.strictEqual(W.PATH_SIGN.colour, 'grey', 'the default colour: the screens\' grey');
  assert.strictEqual(W.PATH_SIGN.opacity, .15, 'the default opacity: 15 %');
  const same = (name, want, what) => assert.deepStrictEqual(Array.from(W.pathSignColour(name)), want, name + ' is ' + what);
  same('grey', Array.from(win.BullbaScreenArmor.SCREEN_GREY), 'the screens\' grey (screen-armor.js SCREEN_GREY)');
  assert.ok(/vec3 tint=vec3\(\$\{SCREEN_TINT\}\)/.test(fs.readFileSync(path.join(ROOT, 'web', 'screen-armor.js'), 'utf8')), 'the composition draws the screens with that grey');
  same('white', JSON.parse(lit(/var SHOT_RING_LOOK=\{color:(\[[^\]]+\])/).replace(/(^|[,[])\./g, '$10.')), 'the Shot ring\'s default colour');
  same('cyan', hex(Number(lit(/var AIM_LIVE=\{color:(0x[0-9a-f]{6})/))), 'the live aiming circle');
  same('magenta', hex(Number(lit(/var AIM_RING=(0x[0-9a-f]{6})/))), 'the recorded aiming circles');
  same('red', B.color({chance: 0}, 'classic', 'chance'), 'armour not penetrated, Red - green palette');
  same('amber', Array.from(win.BullbaScreenArmor.SCREEN_GREY), 'an unknown choice: the default grey');
  assert.deepStrictEqual(Object.assign({}, W.pathSignLook(null)), {colour: 'grey', opacity: .15});
  assert.deepStrictEqual(Object.assign({}, W.pathSignLook({colour: 'red', opacity: 0})), {colour: 'red', opacity: 0}, '0 % is a choice, not "none"');
  assert.deepStrictEqual(Object.assign({}, W.pathSignLook({colour: 'x', opacity: 7})), {colour: 'grey', opacity: 1});
  checks += 14;
  // the page's controls: inside the Settings box (kept by its store), the same choices and defaults
  const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8'), box = html.slice(html.indexOf('class="settings-content"'), html.indexOf('class="settings-actions"'));
  const sel = /<select id="path-sign-colour"[^>]*>(.*?)<\/select>/.exec(box), range = /<input type="range" id="path-sign-opacity" min="(\d+)" max="(\d+)" value="(\d+)"/.exec(box);
  assert.ok(sel && range && !/id="path-sign-colour"[^>]*data-shared-setting/.test(box), 'both controls stand in the Settings box');
  assert.deepStrictEqual([...sel[1].matchAll(/value="(\w+)"/g)].map((m) => m[1]), Array.from(W.PATH_SIGN.colours), 'one option a colour');
  assert.strictEqual(/value="(\w+)" selected/.exec(sel[1])[1], W.PATH_SIGN.colour);
  assert.deepStrictEqual(range.slice(1).map(Number), [0, 100, W.PATH_SIGN.opacity * 100], 'slider 0..100 %, at the default');
  assert.deepStrictEqual([...box.matchAll(/class="sign-swatch" data-colour="(\w+)"/g)].map((m) => m[1]), Array.from(W.PATH_SIGN.colours), 'one swatch a colour');
  checks += 5;
  // the store keeps them and reads them back; a value that no longer fits falls back to the default
  const mem = {}, swin = {localStorage: {getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; }},
    addEventListener() {}, setTimeout: () => 1, clearTimeout() {}}; swin.window = swin; swin.document = {addEventListener() {}, hidden: false};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'settings-store.js'), 'utf8'), swin);
  const control = (id, tag, type, value, options) => ({id, tagName: tag, type, value, defaultValue: value, min: type === 'range' ? '0' : '', max: type === 'range' ? '100' : '',
    options: (options || []).map((v) => ({value: v})), querySelector: () => (options ? {value: value} : null), addEventListener() {}});
  const pair = () => { const c = control('path-sign-colour', 'SELECT', 'select-one', 'grey', Array.from(W.PATH_SIGN.colours)), o = control('path-sign-opacity', 'INPUT', 'range', '15');
    const seen = []; c.onchange = o.oninput = () => seen.push(W.pathSignLook({colour: c.value, opacity: Number(o.value) / 100})); return {c, o, seen}; };
  const a = pair(), sa = swin.BullbaSettings.bind({key: 'k', version: 1, controls: [a.c, a.o]});
  sa.restore();
  assert.deepStrictEqual(Object.assign({}, a.seen[a.seen.length - 1]), {colour: 'grey', opacity: .15}, 'nothing stored: the defaults reach the viewer');
  a.c.value = 'magenta'; a.o.value = '40'; sa.saveNow();
  const b = pair(); swin.BullbaSettings.bind({key: 'k', version: 1, controls: [b.c, b.o]}).restore();
  assert.deepStrictEqual([b.c.value, b.o.value], ['magenta', '40'], 'read back');
  assert.deepStrictEqual(Object.assign({}, b.seen[b.seen.length - 1]), {colour: 'magenta', opacity: .4}, 'and handed on by the controls\' own handlers');
  mem.k = JSON.stringify({v: 1, values: {'path-sign-colour': 'amber', 'path-sign-opacity': 140}});
  const d = pair(); swin.BullbaSettings.bind({key: 'k', version: 1, controls: [d.c, d.o]}).restore();
  assert.deepStrictEqual([d.c.value, d.o.value], ['grey', '15'], 'a stored value that no longer fits: the default');
  checks += 4;
}
process.stdout.write('test_shot_objects_hits: ' + checks + ' checks OK (' + passed.length + ' passed objects, -' + loss + ' mm, "' + chip.text + '", ' + marks.length + ' signs at ' + back.map((x) => x.toFixed(1)).join(', ') + ' m)\n');
