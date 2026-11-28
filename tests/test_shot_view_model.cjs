// The replay viewer's shot view and the target's model (28.11.2026). Over the 40 battles that open in Replays on the
// user's data (counted by tests/fixtures-local/shot-view-model-2026-11-28/count.cjs), 192 hit targets were drawn from a vehicle file of the very
// compact descriptor the hit's record has, holding the same collision models (each part's .havok path and sha256 equal)
// under other file names: the mod names a model file of a battle of another client by that client's version text
// (exporter.py model_key), and by its content for the running client (model_content_key) - one model, several names;
// the mod itself tells them apart by identity only (exporter.py model_identity: .havok, sha256, format). shot-view.js
// sameModel compared the NAMES of the turret's and the gun's models, so it found "another model" on an IS-7, FV4005,
// FV215b (183), UDES 15/16, IS-4M ... whose drawing was the record's: the page's turret and gun were not posed as the
// record's, the bar said "this viewer's model of it differs", and a vehicle of more than one life lost Hits' paint.
// The fix: the one identity of a model file on the page (local-data.js modelIdentity, the mod's model_identity), kept on
// each drawn part's rest (playback.js vehicleModel) and compared with the scene's model files (sameModel).
// Checked on: (1) the user's IS-7 of battle 6304983721058328 (tests/fixtures-local/shot-view-model-2026-11-28, made by its make.cjs
// from data/battles, data/playback/vehicles/ussr-R45_IS-7--2aa78ed6.js and data/models; skipped
// when absent) - RED before the fix; (2) a synthetic pair: one model under two names is the same, another model is not.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const SV = fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8');
const PBJ = fs.readFileSync(path.join(WEB, 'playback', 'playback.js'), 'utf8');
const LD = fs.readFileSync(path.join(WEB, 'local-data.js'), 'utf8'), VW = fs.readFileSync(path.join(WEB, 'viewer.js'), 'utf8');
const FIX = path.join(__dirname, 'fixtures-local', 'shot-view-model-2026-11-28', 'case.json');
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }

// the page's own functions, cut out of their files by name: the data reader's (window.ArmorInspectorData), Hits' viewer's
// carrier rule (window.ArmorViewer), the replay page's vehicleModel, the shot view's sameModel
const box = { atob: (s) => Buffer.from(s, 'base64').toString('binary') };
vm.runInNewContext('var wheels = Object.create(null);\n' + ['wheelModel', 'partBody', 'modelIdentity'].map((n) => takeFunction(LD, n)).join('\n') +
  '\n' + takeFunction(VW, 'carrierOf') +
  '\nthis.window = { ArmorInspectorData: { partBody: partBody, wheelModel: wheelModel, modelIdentity: modelIdentity }, ArmorViewer: { carrierOf: carrierOf } };', box);
vm.runInNewContext(['turretGun', 'vehicleModel'].map((n) => takeFunction(PBJ, n)).join('\n') + '\nthis.vehicleModel = vehicleModel;', box);
vm.runInNewContext('var root = this.window;\n' + ['partOf', 'modelMatch', 'modelNote'].map((n) => takeFunction(SV, n)).join('\n') +
  '\nthis.modelMatch = modelMatch; this.modelNote = modelNote;', box);
// 28.11 (the Vz. 71 Tesak's hull): modelMatch compares all four main parts by one rule; the turret and gun's pose (the
// former sameModel) is its `pose`, the bar's line modelNote(match)
box.sameModel = (r, data) => box.modelMatch(r, data).pose;

// the shot view's view of the target: the replay page's drawn record (its model, a turret and a gun group) and Hits' scene
// of the hit (local-data.js sceneFor: the record's parts and, by part id, the model files they name)
function drawn(veh, docs) { return { md: box.vehicleModel(veh, docs), turret: {}, gun: {} }; }
function scene(parts, docs) {
  const models = {}; parts.forEach((p) => { if (p.modelKey && docs[p.modelKey]) models[String(p.id)] = docs[p.modelKey]; });
  return { hit: { target: { parts } }, models };
}

if (fs.existsSync(FIX)) {
  const c = JSON.parse(fs.readFileSync(FIX, 'utf8')), rec = c.record.parts, file = c.vehicle.parts;
  const key = (ps, id) => (ps.find((p) => p.id === id) || {}).modelKey;
  ok('the case as found: the IS-7\'s record and the Replays vehicle file share the descriptor, the turret\'s file names differ', () => {
    assert.strictEqual(c.vehicle.compactDescriptor, c.record.compactDescriptor);
    assert.notStrictEqual(key(rec, 2), key(file, 2));
    assert.strictEqual(key(rec, 3), key(file, 3));
  });
  ok('...and both names hold one collision model: the same .havok and the same bytes', () => {
    [0, 2].forEach((id) => {
      const a = c.models[key(rec, id)], b = c.models[key(file, id)];
      assert.strictEqual(a.resource, b.resource); assert.strictEqual(a.sha256, b.sha256);
    });
  });
  ok('sameModel: the drawn IS-7 is the record\'s (battle ' + c.battle + ', hit ' + c.hit + ')', () => {
    assert.strictEqual(box.sameModel(drawn(c.vehicle, c.models), scene(rec, c.models)), true);
  });
  ok('...all four of its parts are the record\'s: the bar has no note on the drawn model', () => {
    assert.strictEqual(box.modelNote(box.modelMatch(drawn(c.vehicle, c.models), scene(rec, c.models))), null);
  });
} else process.stdout.write('skip the user\'s IS-7 case (no local fixture)\n');

// synthetic: a box model; the same document under two names, and another one
function boxDoc(resource, sha, size) {
  const vs = []; for (let k = 0; k < 8; k++) vs.push([k & 1 ? size : -size, k & 2 ? size : 0, k & 4 ? size : -size]);
  return { kind: 'client-shot-collision', resource, sha256: sha, groups: [{ material: 'armor_1', vertices: vs, indices: [0, 1, 3, 0, 3, 2] }] };
}
const I = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const turret = boxDoc('vehicles/x/T/collision_client/Turret_01.havok', 'a'.repeat(64), 1),
  gun = boxDoc('vehicles/x/T/collision_client/Gun_01.havok', 'b'.repeat(64), 0.2),
  gun2 = boxDoc('vehicles/x/T/collision_client/Gun_02.havok', 'c'.repeat(64), 0.3),
  hull = boxDoc('vehicles/x/T/collision_client/Hull.havok', 'd'.repeat(64), 2), chassis = boxDoc('vehicles/x/T/collision_client/Chassis.havok', 'e'.repeat(64), 2);
const docs = { c: chassis, h: hull, t1: turret, t2: turret, g1: gun, g2: gun, g3: gun2 };
const veh = (t, g) => ({ name: 'T', compactDescriptor: null, parts: [
  { name: 'chassis', id: 0, transform: I(0, 0, 0), modelKey: 'c' }, { name: 'hull', id: 1, transform: I(0, 1, 0), modelKey: 'h' },
  { name: 'turret', id: 2, transform: I(0, 2, 0), modelKey: t }, { name: 'gun', id: 3, transform: I(0, 2.5, 1), modelKey: g }] });
ok('one model under two names is the same model; the drawn vehicle is posed as the record\'s', () => {
  assert.strictEqual(box.sameModel(drawn(veh('t1', 'g1'), docs), scene(veh('t2', 'g2').parts, docs)), true);
});
ok('another gun (another .havok) is another model, whatever the names', () => {
  assert.strictEqual(box.sameModel(drawn(veh('t1', 'g1'), docs), scene(veh('t1', 'g3').parts, docs)), false);
});
ok('a scene without the gun\'s model file is not taken for the drawn one', () => {
  const s = scene(veh('t1', 'g1').parts, docs); delete s.models['3'];
  assert.strictEqual(box.sameModel(drawn(veh('t1', 'g1'), docs), s), false);
});
// the drawn model of another client version (the Tesak's case: the hull's geometry changed, turret and gun did not)
const hull2 = boxDoc('vehicles/x/T/collision_client/Hull.havok', 'f'.repeat(64), 2.1);
const docs2 = Object.assign({ h2: hull2 }, docs);
const veh2 = (h, t, g) => { const v = veh(t, g); v.parts[1].modelKey = h; return v; };
ok('all four parts the record\'s (one model under other names included): no note', () => {
  const m = box.modelMatch(drawn(veh('t1', 'g1'), docs), scene(veh('t2', 'g2').parts, docs));
  assert.deepStrictEqual([m.pose, m.same], [true, true]);
  assert.strictEqual(box.modelNote(m), null);
});
ok('a hull of another identity: the note, the turret and gun still posed (the heat paint kept)', () => {
  const m = box.modelMatch(drawn(veh2('h', 't1', 'g1'), docs2), scene(veh2('h2', 't1', 'g1').parts, docs2));
  assert.deepStrictEqual([m.pose, m.same, m.box], [true, false, false]);
  assert.match(box.modelNote(m), /another game version.s model - the picture may be inexact/);
});
ok('another gun: the same note, not posed', () => {
  const m = box.modelMatch(drawn(veh('t1', 'g1'), docs), scene(veh('t1', 'g3').parts, docs));
  assert.deepStrictEqual([m.pose, m.same], [false, false]);
  assert.match(box.modelNote(m), /another game version.s model/);
});
ok('a box drawn (no model of the vehicle): says a box stands for it, not another version', () => {
  const m = box.modelMatch({ md: { model: false }, turret: null, gun: null }, scene(veh('t1', 'g1').parts, docs));
  assert.strictEqual(m.box, true);
  assert.match(box.modelNote(m), /a box stands for it/);
});
process.stdout.write('test_shot_view_model: ' + passed + ' passed\n');
