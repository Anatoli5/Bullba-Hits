// A replay-made hit's shell and the tier-XI tree's shell velocity node (R73 follow-up, 02.12.2026): a hit made from the
// replay alone carries no 'attacker' block, only its stock shells (mod exporter.replay_shells, shellsFrom 'stock'). The
// tree check of web/shot-context.js (treeSpeed, B6: a tier-XI tree is taken as fully upgraded) needs the shooter's type;
// it takes it from the battle's roster at the hit's time (ArmorInspectorData.rosterAt, the owner of a vehicle id's type),
// so the shot is named instead of 'assumed'.
//  - synthetic: runs everywhere;
//  - his battle f-25fbaaf384453309 (Westfield, 02.12): tests/fixtures-local/replay-heatmap-2026-12-02/battle-with-shells.json,
//    the installed battle file expanded with its definitions and each hit given the shells the client 2.4.2.1 built from its
//    shooter's descriptor (replay_shells on the offline stand, 02.12); skipped when absent. Before: 18 of 26 assumed.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const sb = {console: console};
sb.window = sb; sb.globalThis = sb;
vm.createContext(sb);
['ballistics.js', 'shot-context.js', 'shot-shell.js', 'local-data.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), sb, {filename: f});
});
const D = sb.ArmorInspectorData, Shell = sb.BullbaShotShell;

// ---- synthetic: an STK-2's APDS (1380 x 0.8 = 1104 m/s) whose tracer flew with the +50 node (1144 m/s) ----
(function () {
  const g = 6.2784, apds = {name: 'APDS', kind: 'ARMOR_PIERCING_CR', caliber: 137.2, penetration100: 325, penetration500: 300,
    speed: 1104, gravity: g, effectsIndex: 42, gunInstallation: 0, alpha: 490};
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const tracer = {schema: 1, type: 'shot', event: 'tracer', id: 's1', shooterId: 7, gameTime: 99.99, origin: [0, 0, 0],
    velocity: [1144, 0, 0], gravity: g, effectsIndex: 42, gunInstallationIndex: 0, isRicochet: false};
  const stop = {schema: 1, type: 'shot', event: 'stop', id: 's2', tracerId: 's1', shooterId: 7, gameTime: 100.0, position: [10, 0, 0]};
  const hit = {id: 'r1', source: 'replay', attackerId: 7, targetId: 8, gameTime: 100.0, effectsIndex: 42, damage: 400,
    availableShells: [apds], shellCandidates: [apds], shellStatus: 'matched', shellsFrom: 'stock',
    target: {worldTransform: I, parts: [{id: 1, transform: I}]}, points: [{part: 1, status: 'resolved', position: [10, 0, 0]}]};
  const battle = {source: 'replay', hits: [hit], shotEvents: [tracer, stop],
    roster: [{id: 7, type: 'japan:J52_STK_2', name: 'a'}, {id: 8, type: 'x:Y', name: 'b'}]};
  const r = Shell.recorded(hit, battle);
  assert.ok(r.shell, 'a shell');
  assert.strictEqual(r.guess, false, 'the stock APDS with the tree node names the shot: ' + r.context.source);
  assert.ok(r.context.tracer, 'the tracer is the hit');
  assert.strictEqual(r.context.treeSpeed, 40);
  // A shooter whose type has no tree: the same flight is not explained, the shell stays assumed.
  battle.roster[0].type = 'japan:J00_None';
  assert.strictEqual(Shell.recorded(hit, battle).guess, true);
})();

// ---- his case ----
const FIXTURE = path.join(__dirname, 'fixtures-local', 'replay-heatmap-2026-12-02', 'battle-with-shells.json');
if (fs.existsSync(FIXTURE)) {
  const b = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  const assumed = [], none = [];
  b.hits.forEach(function (h) {
    const pick = D.sceneHit(h, 'replay', b), r = Shell.recorded(pick.hit, b);
    if (!r.shell) none.push(h.id);
    else if (r.guess) assumed.push(h.id + ' ' + h.attackerId + ': ' + r.context.unresolvedWhy);
  });
  assert.strictEqual(b.hits.length, 26);
  assert.deepStrictEqual(none, [], 'hits without a shell');
  assert.deepStrictEqual(assumed, [], 'hits whose shell stays assumed');
  console.log('replay tree speed: his battle 26 hits, 0 without a shell, 0 assumed');
} else console.log('SKIP his battle: ' + FIXTURE + ' absent');
console.log('ok test_replay_tree_speed');
