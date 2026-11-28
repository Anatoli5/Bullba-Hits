// MAP OBJECTS ON A SHOT'S PATH (BACKLOG 132, 28.11.2026; outputs/shot-objects-2026-11-28.md): the objects a shell broke or
// passed through are tied to its shot, cost its penetration on the shot's line, and break in the replay viewer.
// The events are the real replays' own (tests/golden/shot-objects-events-2026-11-28.json: the page's decoder's events of
// these windows, cut by a scratch script - the AreaDestructibles creates of the chunks named, the tracers, their ends
// and the destruction updates):
// 1. The user's case: Monastery 28.11 00:45 (bh_20261128_0045_usa-A83_T110E4_19_monastery), replay clock 70.715: Ashigaru
//    (105 mm) tracer 33570923 ends at 70.815 on a Vz. 71 Tesak; in that tick two fragiles of chunk 0x7e7f are broken by a
//    shell (tuples [1,82,1], [1,83,1]) and no other shell is in flight over that chunk -> 2 passed objects, -50 mm on the
//    shot's line (25 mm each, the client file's value).
// 2. A burst: Monastery 138.425, a Tesak's autoloader - two shot-flagged fragiles while several of its shells fly over
//    their chunk -> attached to none (ambiguous), nothing guessed.
// 3. The explosion list: Prokhorovka 28.11 00:22 at 14.62, shot 32989208 (150 mm) explodes with damagedDestructibles
//    7b812449 7b812f49 = the fragiles [0,36,1], [0,47,1] of chunk 0x7b81 -> broken at its end, 0 passed.
// 4. Lost Paradise 28.11 00:31 at 337.83: an explosion list of 3 objects of chunk 0x857f with no AreaDestructibles update ->
//    kept as explosion-only entries; the map lookup breaks each whose index the low byte names alone (synthetic lookup).
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'web', 'shot-context.js'));
const PB = require(path.join(ROOT, 'web', 'playback', 'battle.js'));
const SP = require(path.join(ROOT, 'web', 'playback', 'shots-panel.js'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'ballistics.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'shot-shell.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'armor-line.js'), 'utf8'));
['mapbuild.js', 'mapbuild9.js'].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'playback', f), 'utf8'), { filename: f }));
const SC = globalThis.ArmorShotContext, B = globalThis.ArmorBallistics, SS = globalThis.BullbaShotShell, AL = globalThis.BullbaArmorLine, MB = globalThis.MapBuild;
const EVENTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden', 'shot-objects-events-2026-11-28.json'), 'utf8'));
let checks = 0;

// the battle a window's events make, as battle.js builds it (its shots and destruction items)
function battleOf(name) {
  const c = new PB.Collector();
  EVENTS[name].forEach((ev) => c.feed(ev));
  return { shots: PB.shotRows(c), hitEvents: [], vehicles: [], destroyed: c.destroyed };
}
function shotNamed(b, id) { const i = b.shots.findIndex((s) => s[16] === String(id)); assert.ok(i >= 0, 'shot ' + id + ' in the battle'); return i; }
function tuples(b, ks) { return ks.map((k) => b.destroyed[k][4]).sort(); }

assert.strictEqual(PB.FORMAT, 11, 'stored battles rebuild: the shots carry their explosion lists');

// 3 (stage 1): the explosion's list kept with its shot, decoded (chunk, the index's low byte, the material kind)
{
  const b = battleOf('prokhorovka14'), i = shotNamed(b, 32989208);
  assert.deepStrictEqual(b.shots[i][18], [[0x7b81, 36, 73], [0x7b81, 47, 73]]);
  const O = SP.objectsOf(b).byShot[i];
  assert.deepStrictEqual(tuples(b, O.broke), [[0, 36, 1], [0, 47, 1]], 'broken at its end');
  assert.deepStrictEqual(O.passed, [], 'nothing passed');
  // an end with an empty list keeps an empty list; a stopTracer has none
  const j = shotNamed(b, 33021976);
  assert.deepStrictEqual(b.shots[j][18], []);
  checks += 3;
}

// 1: the user's case - 2 passed objects, -50 mm on the shot's line
{
  const b = battleOf('monastery70'), i = shotNamed(b, 33570923);
  assert.strictEqual(b.shots[i][18], null, 'a stopTracer end carries no explosion list');
  const all = SP.objectsOf(b), O = all.byShot[i];
  assert.deepStrictEqual(tuples(b, O.passed), [[1, 82, 1], [1, 83, 1]], 'the two shot-flagged fragiles are this shell\'s');
  assert.deepStrictEqual(O.broke, []);
  assert.deepStrictEqual(O.shared, []);
  // the other shell of that second (33568875, 70.015) gets none; the vehicles' own breaks (shot bit 0) are nobody's
  b.shots.forEach((s, k) => { if (k !== i) assert.deepStrictEqual(all.byShot[k].passed, [], 'shot ' + s[16] + ' passed nothing'); });
  // the loss on the shot's line: a plate the shell pierces for sure turns doubtful behind the two objects
  const ap = B.shell('ARMOR_PIERCING', 175, 105);
  const plate = B.triangle([-5, -5, 0], [5, -5, 0], [0, 5, 0], 1, 'armor_1', { armor: 140, vehicleDamageFactor: 1, useHitAngle: true, mayRicochet: true, checkCaliberForRicochet: true, checkCaliberForHitAngleNorm: true });
  const E = B.fromTriangles([plate]), o = [0, 0, -3], d = [0, 0, 1];
  const plain = E.ray(o, d, ap), shell = SS.onPath(ap, O.passed.map(() => ({ name: 'fragile' })));
  const r = E.ray(o, d, shell);
  assert.strictEqual(shell.penetration, ap.penetration, 'the shell itself keeps its nominal penetration');
  assert.strictEqual(plain.remaining - r.remaining, 50, '-50 mm: ' + plain.remaining + ' -> ' + r.remaining);
  assert.strictEqual(r.outerLoss, 50);
  assert.strictEqual(r.outer.length, 2);
  assert.ok(plain.chance >= 99 && r.chance < 50,'the plate pierced for sure without them, not with them: ' + plain.chance + ' -> ' + r.chance);
  assert.strictEqual(E.lean(o, d, shell).chance, r.chance, 'the lean ray reads the same law');
  // HE: x1 on an object (no x3 screen penalty)
  const he = B.shell('HIGH_EXPLOSIVE', 60, 105), rh = E.ray(o, d, SS.onPath(he, [{ name: 'a' }, { name: 'b' }])), ph = E.ray(o, d, he);
  assert.strictEqual(ph.remaining - rh.remaining, 50, 'HE loses 25 mm an object');
  // the words: their own chip, not the screens' one; the client's listed value, not a measured loss
  const words = AL.line(r, shell.penetration, 100, {});
  const chip = words.groups.find((g) => g.kind === 'objects');
  assert.ok(chip && /2 map objects/.test(chip.text) && /50 mm/.test(chip.text), 'the chip: ' + JSON.stringify(words.groups));
  assert.ok(/client/i.test(chip.title) && /not measured/i.test(chip.title), 'the tooltip says what the value is: ' + chip.title);
  assert.ok(!words.groups.some((g) => g.kind === 'screen'), 'no screen chip for them');
  checks += 10;
}

// 2: a burst - an item several shells in flight could own is attached to none
{
  const b = battleOf('monastery138'), all = SP.objectsOf(b);
  const flagged = b.destroyed.map((d, k) => k).filter((k) => b.destroyed[k][3] === 'destroyedFragiles' && b.destroyed[k][4][2] === 1);
  assert.strictEqual(flagged.length, 2);
  flagged.forEach((k) => {
    assert.strictEqual(all.items[k].state, 'shared', 'item ' + JSON.stringify(b.destroyed[k][4]) + ' is ambiguous');
    assert.ok(all.items[k].shots.length >= 2, 'more than one shell could own it: ' + all.items[k].shots.length);
  });
  all.byShot.forEach((O) => { flagged.forEach((k) => assert.ok(O.passed.indexOf(k) < 0, 'not attached to a shot')); });
  // with the objects' places, a shell whose path passes far from it is no candidate (here: all far -> none)
  const far = SC.shotObjects(SP.objectInputs(b).shots, SP.objectInputs(b).destroyed, { near: () => 50 });
  flagged.forEach((k) => assert.strictEqual(far.items[k].state, 'none'));
  checks += 3;
}

// 4 (stage 3): an explosion list with no AreaDestructibles update - kept, then broken in the viewer through the map lookup
{
  const b = battleOf('lostParadise337'), i = shotNamed(b, 30412945), all = SP.objectsOf(b);
  assert.deepStrictEqual(b.shots[i][18], [[0x857f, 8, 73], [0x857f, 3, 73], [0x857f, 2, 73]]);
  const only = all.explosions.filter((e) => e.item < 0);
  assert.deepStrictEqual(only.map((e) => [e.chunk, e.low, e.kind]), [[0x857f, 8, 73], [0x857f, 3, 73], [0x857f, 2, 73]]);
  // a synthetic lookup of that chunk: 270 indices, index 2 a fragile, 3 a structure (kind 73 = its first module), 8 and
  // 264 both members (the low byte 8 names two: left unbroken), the rest empty
  const n = 270, ranges = new Uint32Array(n * 2).fill(0xffffffff), inst = [];
  function member(j, bsmi) { ranges[j * 2] = inst.length; inst.push(bsmi); ranges[j * 2 + 1] = inst.length - 1; }
  member(2, 102); member(3, 103); member(8, 108); member(264, 364);
  const lookup = { wgde: { chunks: new Int32Array([0x857f, 0, n]), ranges, inst: new Uint32Array(inst) },
    bsmi: new Int32Array([102, 0, 0, 103, 1, 0, 108, 0, 1, 364, 0, 2]), tree: new Int32Array(0), groupCls: [] };
  const kinds = ['fragile', 'structure'];
  const out = MB.destruction([], lookup, [], { explosions: only.map((e) => [e.t, e.chunk, e.low, e.kind]), kindOf: (rec) => kinds[rec] });
  assert.deepStrictEqual(out.events.map((e) => e.slice(2, 6)), [[0, 1, 0, 0], [1, 0, 0, 0]].sort(), 'index 2 a fragile, index 3 module 0: ' + JSON.stringify(out.events));
  assert.strictEqual(out.stats['explosion list: index ambiguous'], 1, JSON.stringify(out.stats));
  checks += 3;
}

process.stdout.write('test_shot_objects: ' + checks + ' checks OK\n');
