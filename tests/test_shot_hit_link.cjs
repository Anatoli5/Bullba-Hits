// A Replays row finds its hit in Bullba Hits' battle (18.12.2026, the user's case: build 1.58 outside the game, the mod
// absent from that battle, so both pages built it from the replay alone). His second shot of K-91 at a Dravec (Himmelsdorf,
// 18.12 19:35) did not penetrate the upper front plate; the Replays shot view showed no heat map on the target and Hits'
// link from the row did not select the hit. Mechanism: local-data.js hitAt (the one matcher of a row to Hits' hit, used by
// the shot view and app.js openShot) checked the row's shot id by ArmorShotContext.resolve on the BARE hit record; a hit
// built from the replay holds its target pose and resolved points only in its rebuilt scene (replayScene), so resolve
// had no contact point, tied no tracer, and every hit was refused (14 of 14 on his replay). The hit is resolved as shown
// (sceneHit), as Hits resolves it.
//  - synthetic (runs everywhere): a replay-made hit with its target only in its scene is found by its shot id; a wrong
//    shot id still finds nothing;
//  - his replay (tests/fixtures-local/dravec-shot-2026-12-18: the .wotreplay and the decoder definitions copied from the
//    game's data/playback; the vehicles from the game folder, read only): both pages' builds as the pages make them, every
//    row of the Replays shots panel matched as the shot view matches it; skipped when the fixture or the game is absent.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm'), zlib = require('zlib');
const WEB = path.join(__dirname, '..', 'web');
const sb = { console };
sb.window = sb; sb.globalThis = sb; sb.self = sb;
vm.createContext(sb);
['ballistics.js', 'shot-context.js', 'shot-shell.js', 'local-data.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), sb, { filename: f }));
const D = sb.ArmorInspectorData;
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ---- synthetic: the target and the point only in the rebuilt scene ----
(function () {
  const scene = { format: 3, target: { type: 'x:T', worldTransform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1], turretYaw: 0, gunPitch: 0,
    parts: [{ id: 1, name: 'hull', transform: I }] }, points: [{ part: 1, effect: 3, status: 'resolved', position: [0, 1, 0] }] };
  const hit = { id: 'r1', source: 'replay', direction: 'outgoing', attackerId: 7, targetId: 8, gameTime: 50, effectsIndex: 33,
    points: [{ part: 1, effect: 3, status: 'replay-raw' }], replayScene: scene };
  const events = [
    { type: 'shot', event: 'tracer', id: 's1', gameTime: 50, shooterId: 7, shotId: '42', isRicochet: false, effectsIndex: 33, gunInstallationIndex: 0, origin: [40, 1, 0], velocity: [760, 0, 0], gravity: 9.8, own: true },
    { type: 'shot', event: 'stop', id: 's2', gameTime: 50, shotId: '42', tracerId: 's1', shooterId: 7, own: true, position: [100.05, 1, 0] }];
  const battle = { source: 'replay', hits: [hit], shotEvents: events, roster: [] };
  assert.strictEqual((D.hitAt(battle, 50, 7, 8, '42') || {}).id, 'r1', 'a replay-made hit is found by its shot id (its point only in its scene)');
  assert.strictEqual(D.hitAt(battle, 50, 7, 8, '43'), null, 'another shot id finds nothing');
  assert.strictEqual((D.hitAt(battle, 50, 7, 8, null) || {}).id, 'r1', 'with no shot id: by the moment alone, as before');
}());

// ---- his replay ----
const FIX = path.join(__dirname, 'fixtures-local', 'dravec-shot-2026-12-18');
const REPLAY = path.join(FIX, 'k91-vs-dravec-himmelsdorf-20261218-1935.wotreplay'), DEFS = path.join(FIX, 'defs-56b4b1d7.js');
const GAME = process.env.BULLBA_GAME || 'C:/Games/World_of_Tanks_NA';
if (!fs.existsSync(REPLAY) || !fs.existsSync(DEFS) || !fs.existsSync(path.join(GAME, 'version.xml'))) {
  process.stdout.write('test_shot_hit_link: synthetic passed; his replay skipped (no local fixture or game folder)\n');
  process.exit(0);
}
global.self = global; global.window = global;
require('../web/hit-rows.js');
const PB = require('../web/playback/battle.js');
const SP = require('../web/playback/shots-panel.js');
const B = require('../web/battle/build.js');
const V = require('../web/battle/vehicles.js');
const NM = require('../web/battle/names.js');
const reader = require('./parity/reader.cjs')(GAME);
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(b)))));
function dataFile(f) { const t = fs.readFileSync(f, 'utf8'); return JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')))[1]; }

(async function () {
  const bytes = new Uint8Array(fs.readFileSync(REPLAY)), defs = [{ name: 'defs-56b4b1d7', value: dataFile(DEFS) }];
  const gv = await reader.text('version.xml');
  // Hits' battle as web/battle/build-page.js builds it outside the game; read as Hits reads it
  const built = (await B.build({ kind: 'wotreplay', bytes }, { id: 'f-dravec', defs, clientVersion: gv, recorderVersion: 'page', names: NM.names(),
    vehicles: (c) => V.load(reader, c, { client: gv, battle: 'f-dravec' }) })).battle;
  reader.close();
  const hits = D.expandBattle(JSON.parse(JSON.stringify(built)));
  // the Replays page's battle and its shots panel rows (the shot view's input)
  const pb = PB.buildFitting(defs, { id: 'f-dravec', record: {}, roster: [] }, await PB.source('wotreplay', bytes, 'f-dravec')).built.battle;
  const start = pb.meta.serverStart, own = pb.meta.own;
  const rows = SP.rows(pb, own).filter((r) => r.view === 'outgoing' && r.shot && r.hits.length);
  let found = 0;
  const missed = [];
  rows.forEach((row) => {
    const h = SP.shownHit(row), hit = D.hitAt(hits, start + h.t, h.attacker, h.target, row.shot.shotId);
    if (hit) found++; else missed.push(row.shot.shotId);
  });
  // his second shot at the Dravec: the hull's upper front plate, not penetrated, no damage
  const second = rows[1], h2 = SP.shownHit(second);
  assert.strictEqual(String(second.shot.shotId), '118405180', 'his second shot');
  const hit2 = D.hitAt(hits, start + h2.t, h2.attacker, h2.target, second.shot.shotId);
  assert.ok(hit2, 'his second shot finds its hit in Hits\' battle (shot view: heat map, Hits\' line; Hits\' link selects it)');
  const shown = D.sceneHit(hit2, 'replay', hits).hit, p = shown.points[0];
  assert.strictEqual(hit2.damage, 0);
  assert.deepStrictEqual([p.part, p.effect, p.status], [1, 3, 'resolved'], 'on the hull, not penetrated, the point placed');
  const ctx = sb.ArmorShotContext.resolve(shown, hits.shotEvents, hits);
  assert.ok(ctx.tracer && String(ctx.tracer.shotId) === '118405180' && ctx.stop, 'its tracer and the server\'s stop');
  assert.strictEqual(found, rows.length, 'every own shot with a hit finds it: missed ' + missed.join(', '));
  process.stdout.write('test_shot_hit_link: passed - his replay: ' + found + ' of ' + rows.length + ' own shots with a hit find it in Hits\' battle\n');
}()).catch((e) => { console.error(e && e.stack || e); process.exit(1); });
