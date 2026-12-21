// The vehicle aimed at by an own shot (21.12.2026, BACKLOG 165; the user: on a miss the vehicle under the crosshair at the
// shot is shown as a hit vehicle is, its armour painted, also behind an obstacle):
//   (1) web/battle/scene.js aiming - the page's port of mod replay_scene.py aiming, on the same case as
//       tests/test_replay_scene.py test_the_vehicles_near_the_own_crosshair_get_their_block: each own main-gun tracer gets
//       the block of every vehicle within AIM_NEAR of its crosshair point, never the own vehicle, a far one or one it hit;
//   (2) web/local-data.js aimedHit / aimedOn - the block read as a hit with no contact point and no damage, and the
//       decision whether the crosshair point lies ON the vehicle's collision model (else none is claimed);
//   (3) web/shot-context.js resolve - the aimed hit names its shot's own tracer (shell, aim circles from it).
//   node tests/test_aimed_target.cjs
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }

global.window = global;
const PB = require(path.join(WEB, 'playback', 'battle.js'));
const S = require(path.join(WEB, 'battle', 'scene.js'));
vm.runInThisContext(fs.readFileSync(path.join(WEB, 'local-data.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(WEB, 'shot-context.js'), 'utf8'));
const D = window.ArmorInspectorData, C = window.ArmorShotContext;
const Model = (PB && PB.Model) || window.PlaybackBattle.Model;

// ---- (1) ---------------------------------------------------------------------------------------------------------------
const times = [], rows = { 1: [], 7: [], 8: [], 9: [] };
for (let k = 0; k < 100; k++) {
  times.push(k * 0.1);
  rows[1].push(0, 0, 0, 0, 0, 0);
  rows[7].push(100 + k * 0.1, 0, 0, 0, 0, 0);   // under the crosshair, 1 m/s along x
  rows[8].push(300, 0, 0, 0, 0, 0);             // far from it
  rows[9].push(101, 0, 3, 0, 0, 0);             // beside 7: the vehicle this tracer hit
}
const poses = { type: 'poses', format: 1, playerVehicleId: 1, serverTimeAtStart: 100.0,
  positions: [1, 7, 8, 9].map((v) => [v, new Float32Array(times), new Float32Array(rows[v])]), guns: [],
  compact: [7, 8, 9].map((v) => [v, 'AQI=']), lives: [] };
const statics = { type: 'x:y', hullPosition: [0, 1, 0], turretPosition: [0, 1, 0], turretPitch: 0.0, gunPosition: [0, 0, 1],
  pitchLimits: [-0.2, 0.1], parts: [] };
const source = { statics: () => JSON.parse(JSON.stringify(statics)), model: (r) => { throw new Error('no model ' + r); } };
const aim = { desiredPoint: [105.0, 1.2, 0.0], press: { gameTime: 105.0 } };
const shots = [{ event: 'tracer', id: 'a', own: true, isRicochet: false, gunInstallationIndex: 0, replayAim: aim },
  { event: 'tracer', id: 'b', own: true, isRicochet: true, replayAim: aim },
  { event: 'tracer', id: 'c', own: false, isRicochet: false, replayAim: aim },
  { event: 'tracer', id: 'd', own: true, isRicochet: false }];
ok('(1) the port gives the block of the vehicle near the crosshair only - not the own, a far one or the one hit', () => {
  const battle = { shotEvents: shots, hits: [{ id: 1, targetId: 9, traceCandidates: ['a'] }] };
  const report = S.attachAimed(battle, poses, source);
  assert.deepStrictEqual(report, { tracers: 2, blocks: 1, armorTables: 0 });
  const blocks = shots[0][S.AIM_KEY];
  assert.deepStrictEqual(blocks.map((b) => b.aimedId), [7]);
  assert.deepStrictEqual(blocks[0].points, []);
  assert.deepStrictEqual(blocks[0].aimPoint, [105, 1.2, 0]);
  assert(Math.abs(blocks[0].target.worldTransform[12] - 104.8) < 1e-4, 'posed at the press - 0.2 s');
  assert(!shots.slice(1).some((s) => S.AIM_KEY in s));
});

// ---- (2) ---------------------------------------------------------------------------------------------------------------
// a 2 x 2 x 4 m box hull (part 1) at the world's (10, 0, 0); the crosshair point on its top face, or 2 m above it
function boxDoc() {
  const v = [[-1, 0, -2], [1, 0, -2], [1, 2, -2], [-1, 2, -2], [-1, 0, 2], [1, 0, 2], [1, 2, 2], [-1, 2, 2]];
  const ix = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  return { kind: 'client-shot-collision', groups: [{ material: 'armor_1', vertices: v, indices: ix }] };
}
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const W = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 10, 0, 0, 1];   // turned 90 degrees about y, at x 10
function block(point) {
  return { format: 3, source: 'replay', aimedId: 7, aimPoint: point, points: [], rangeAtImpact: 50,
    target: { type: 'x:y', compactDescriptor: 'AQI=', turretYaw: 0, gunPitch: 0, worldTransform: W,
      parts: [0, 1, 2, 3].map((id) => ({ id, name: 'p' + id, transform: id === 1 ? I : I, modelKey: 'k' + id, armor: { armor_1: 50 } })) } };
}
const battle = { source: 'replay', playerVehicleId: 1, roster: [{ id: 7, name: 'Aimed Tank', type: 'x:y' }],
  hits: [{ id: 'h1', attackerId: 1, targetId: 8, gameTime: 90, attacker: { name: 'Mine' }, availableShells: [{ kind: 'ARMOR_PIERCING', speed: 1000, caliber: 100, penetration100: 200 }] }],
  shotEvents: [{ event: 'tracer', id: 'a', shotId: '55', own: true, shooterId: 1, gameTime: 105.1, effectsIndex: 3, gunInstallationIndex: 0, isRicochet: false,
    origin: [0, 2, 0], velocity: [1000, 0, 0], gravity: 9.81, replayAim: { clientMarker: { position: [10, 2, 0], direction: [1, 0, 0], diameter: 1 } } }] };
const models = { 1: boxDoc() };
ok('(2) aimedHit: the block read as a hit with its target and the shooter borrowed - no point, no damage, marked aimed', () => {
  const h = D.aimedHit(battle, battle.shotEvents[0], block([10, 2, 0]));
  assert.strictEqual(h.aimed, true);
  assert.strictEqual(h.aimedTracerId, 'a');
  assert.strictEqual(h.targetId, 7);
  assert.deepStrictEqual(h.points, []);
  assert.strictEqual(h.damage, undefined);
  assert.strictEqual(h.target.name, 'Aimed Tank');
  assert.strictEqual(h.attacker.name, 'Mine');
  assert.strictEqual(h.rangeAtImpact, 50);
  assert(!('replayScene' in h));
});
ok('(2) aimedHit: a part\'s armour from the battle\'s one copy (armorAt), a missing copy said so', () => {
  const b = block([10, 2, 0]);
  b.target.parts.forEach((p) => { delete p.armor; p.armorAt = 0; });
  b.target.parts[3].armorAt = 5;
  const h = D.aimedHit(Object.assign({ aimedArmor: [{ armor_1: 80 }] }, battle), battle.shotEvents[0], b);
  assert.deepStrictEqual(h.target.parts[1].armor, { armor_1: 80 });
  assert(!('armorAt' in h.target.parts[1]));
  assert.strictEqual(h.target.parts[3].armorError, 'Recorded armor table unavailable');
  assert.strictEqual(b.target.parts[1].armorAt, 0, 'the block itself untouched');
});
ok('(2) aimedOn: a crosshair point on the model is on it; one 2 m above it, or a block without the point, is not', () => {
  assert.strictEqual(D.aimedOn(D.aimedHit(battle, battle.shotEvents[0], block([10, 2, 0])), models, Model), true);
  assert.strictEqual(D.aimedOn(D.aimedHit(battle, battle.shotEvents[0], block([11.5, 2.2, 0])), models, Model), true, 'within the tolerance');
  assert.strictEqual(D.aimedOn(D.aimedHit(battle, battle.shotEvents[0], block([10, 4, 0])), models, Model), false);
  assert.strictEqual(D.aimedOn(D.aimedHit(battle, battle.shotEvents[0], block(null)), models, Model), false);
  assert.strictEqual(D.aimedOn(D.aimedHit(battle, battle.shotEvents[0], block([10, 2, 0])), {}, Model), false, 'no model: none claimed');
});

// ---- (3) ---------------------------------------------------------------------------------------------------------------
ok('(3) resolve: the aimed hit takes its shot\'s own tracer, the shell by its speed and the aim from the replay', () => {
  const h = D.aimedHit(battle, battle.shotEvents[0], block([10, 2, 0]));
  const ctx = C.resolve(h, battle.shotEvents, battle);
  assert.strictEqual(ctx.tracer, battle.shotEvents[0]);
  assert.strictEqual(ctx.range, 50, 'the block\'s range: no contact point to measure the flight to');
  assert.strictEqual(ctx.choices[ctx.index].kind, 'ARMOR_PIERCING');
});

process.stdout.write(passed + ' passed\n');
