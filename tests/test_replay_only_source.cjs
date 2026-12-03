// The replay is the one source of a hit's shooter (BACKLOG 138, 03.12.2026; the user 23.11 and 02.12: the in-battle recorder
// is kept only for comparison). The mod gives every hit of a replay-made battle its shooter block, its shells and the
// shooter's motion from the replay (exporter.replay_shooters, 'shooterFrom' 'replay'), and the rebuilt scene's target its
// name, tier and class (exporter.replay_targets). What the page shows of a hit must come from them:
//  - Hits and the Replays shot view: the shown hit's attacker block (the incoming shot's circle - gunDispersion, aim - and
//    the swap), its shell (BullbaShotShell.recorded), the target's identity;
//  - the swapped view (⇅): the shooter's pose from the replay's motion first, the recorder's (own tracer) only when the hit
//    has none from the replay (a battle published before).
//  - synthetic: runs everywhere;
//  - his battle f-25fbaaf384453309 (Westfield, 02.12, no live record): tests/fixtures-local/replay-heatmap-2026-12-02/
//    battle-from-replay.json, made on the offline stand by tests/py27/replay_shooter_compare.py (the client's own
//    descriptors); skipped when absent. Before: 0 of 26 hits with a shooter block.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const sb = {console: console};
sb.window = sb; sb.globalThis = sb;
vm.createContext(sb);
['ballistics.js', 'shot-context.js', 'shot-shell.js', 'local-data.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), sb, {filename: f});
});
const D = sb.ArmorInspectorData, Shell = sb.BullbaShotShell, C = sb.ArmorShotContext;
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const FIELDS = ['gameTime', 'x', 'y', 'z', 'speed', 'hullYawRate', 'hullYaw', 'turretYaw', 'gunPitch'];

// ---- synthetic: the rebuilt scene's target identity, the replay's motion before the own tracer's ----
(function () {
  const scene = {format: 3, target: {type: 'x:T', compactDescriptor: 'AA', name: 'Replay name', level: 9, class: 'heavyTank',
    turretYaw: 0, gunPitch: 0, worldTransform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1],
    parts: [{id: 1, name: 'hull', transform: I}]}, points: [{part: 1, status: 'resolved', position: [0, 1, 0]}]};
  const replayMotion = {fields: FIELDS, from: 'replay', samples: [[99.9, 0, 0, 0, 0, 0, 0, 0.5, 0], [100.1, 0, 0, 0, 0, 0, 0, 0.5, 0]]};
  const liveMotion = {fields: FIELDS, samples: [[99.9, 10, 0, 0, 0, 0, 0, 0.1, 0], [100.1, 10, 0, 0, 0, 0, 0, 0.1, 0]]};
  const hit = {id: '1', source: 'replay', direction: 'outgoing', attackerId: 7, targetId: 8, gameTime: 100,
    target: {name: 'Snapshot name', level: 8, parts: [{id: 1, transform: I}]}, points: [{part: 1, status: 'resolved', position: [0, 1, 0]}],
    attacker: {type: 'y:S', gunDispersion: 0.003, motion: replayMotion}, shooterFrom: 'replay', replayScene: scene};
  const battle = {hits: [hit], shotEvents: [], roster: []};
  const shown = D.sceneHit(hit, 'replay', battle).hit;
  assert.strictEqual(shown.target.name, 'Replay name', 'the target\'s name from the rebuilt scene');
  assert.strictEqual(shown.target.level, 9);
  assert.strictEqual(shown.target['class'], 'heavyTank');
  const tracer = {motion: liveMotion, gameTime: 100};
  let start = C.swapStart(shown, {tracer: tracer});
  assert.ok(start, 'a swapped view');
  assert.strictEqual(start.from, 'shooter motion (replay)');
  assert.strictEqual(start.pose.yaw, 0.5, 'the replay\'s turret yaw, not the recorder\'s');
  // a battle published before: no motion from the replay - the own tracer's still stands
  const old = Object.assign({}, shown, {attacker: {type: 'y:S'}});
  start = C.swapStart(old, {tracer: tracer});
  assert.strictEqual(start.from, 'own tracer');
})();

// ---- his case ----
const FIXTURE = path.join(__dirname, 'fixtures-local', 'replay-heatmap-2026-12-02', 'battle-from-replay.json');
if (fs.existsSync(FIXTURE)) {
  const b = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  const counts = {hits: 0, fromReplay: 0, shell: 0, circle: 0, identity: 0, swap: 0, swapFromReplay: 0, live: 0};
  b.hits.forEach(function (h) {
    const pick = D.sceneHit(h, 'replay', b), shown = pick.hit;
    counts.hits++;
    if (pick.shown === 'replay' && shown.shooterFrom === 'replay' && shown.attacker && shown.attacker.type) counts.fromReplay++;
    if (shown.shooterFrom === 'live') counts.live++;
    const r = Shell.recorded(shown, b);
    if (r.shell) counts.shell++;
    if (shown.attacker && shown.attacker.gunDispersion > 0 && shown.attacker.aim) counts.circle++;
    if (shown.target && shown.target.name && shown.target.level > 0 && shown.target['class']) counts.identity++;
    const start = C.swapStart(shown, r.context);
    if (start) { counts.swap++; if (start.from === 'shooter motion (replay)') counts.swapFromReplay++; }
  });
  assert.strictEqual(counts.hits, 26);
  assert.strictEqual(counts.fromReplay, 26, 'hits whose shown shooter block is the replay\'s');
  assert.strictEqual(counts.live, 0, 'hits whose shown shooter block is the recorder\'s');
  assert.strictEqual(counts.shell, 26, 'hits with a shell');
  assert.strictEqual(counts.circle, 26, 'hits with the shooter\'s gun dispersion and aim block (the incoming circle)');
  assert.strictEqual(counts.identity, 26, 'hits whose target has its name, tier and class from the rebuilt scene');
  assert.strictEqual(counts.swap, counts.swapFromReplay, 'every swapped view from the replay\'s motion');
  console.log('replay only source: his battle ' + JSON.stringify(counts));
} else console.log('SKIP his battle: ' + FIXTURE + ' absent');
console.log('ok test_replay_only_source');
