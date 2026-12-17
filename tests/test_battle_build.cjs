// Hits builds a battle the mod has not published from its replay (BACKLOG 131 part F1, 17.12.2026). The pure parts, no
// browser:
//  - local-data.js: a battle whose file is not there is asked of the builder (BullbaBuiltBattle.obtain) and read as a
//    published one is; a builder with nothing to build from leaves the read failing as before; a published battle is
//    never built; outside the game the index gains the builder's rows, newest first;
//  - web/battle/names.js: the client's names table answers as replay_records.ClientNames does (constants, hit flags,
//    ammo bay, the crit mask's arithmetic, extras of the common list only, a type's siege mode and its gun's mechanics);
//  - web/battle/assemble.js: the scenes rebuilt on the battle as built (attachScenes), the own build from the replay
//    roster's 'compactDescriptor', the live record's "no scene" word exported for the builder to drop.
// The whole chain over the player's stored battles is tests/parity/build.cjs (local data, minutes).
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');

// ---- local-data.js with a stand-in document: files[path] -> [key, value] or absent ----
function page(files, builder) {
  const sb = { console, setTimeout, clearTimeout, Date, Promise };
  sb.window = sb; sb.globalThis = sb;
  sb.document = {
    head: { appendChild(script) {
      const p = script.src.replace(/\?.*$/, '');
      setTimeout(() => { if (files[p]) { sb.ArmorInspectorData.receive(files[p]); script.onload(); } else script.onerror(); }, 0);
    } },
    createElement() { return { remove() {} }; },
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(WEB, 'local-data.js'), 'utf8'), sb, { filename: 'local-data.js' });
  if (builder) sb.BullbaBuiltBattle = builder;
  return sb.ArmorInspectorData;
}
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

(async function () {
  // a missing battle is built and read as a published one
  const asked = [], words = [];
  const built = { id: 'f-0123456789abcdef', source: 'replay', hits: [{ id: 'r1', target: { parts: [{ id: 0, transform: I }] } }], shotEvents: [] };
  let D = page({}, { obtain(id, o) { asked.push(id); o.progress('Building the battle from its replay...'); return Promise.resolve(JSON.parse(JSON.stringify(built))); } });
  D.buildProgress((text) => words.push(text));
  const b = await D.battle('f-0123456789abcdef');
  assert.deepStrictEqual(asked, ['f-0123456789abcdef'], 'the builder is asked for the missing battle');
  assert.strictEqual(b.hits[0].id, 'r1');
  assert.deepStrictEqual(words, ['Building the battle from its replay...', ''], 'the builder\'s words, then none');

  // nothing to build from: the read fails as before, with the words it had
  D = page({}, { obtain() { return Promise.resolve(null); } });
  await assert.rejects(D.battle('f-0123456789abcdef'), /Not found data\/battles\/f-0123456789abcdef\.js/);
  // no builder loaded (the replay viewer, an older page): the same
  D = page({});
  await assert.rejects(D.battle('x-1'), /Not found/);

  // a published battle is read from its file, never built
  const published = { id: '1-a', hits: [] };
  D = page({ 'data/battles/1-a.js': ['battle:1-a', published] }, { obtain() { throw new Error('built a published battle'); } });
  assert.strictEqual((await D.battle('1-a')).id, '1-a');

  // a file that is there but broken is not replaced by a build
  D = page({ 'data/battles/2-a.js': ['battle:other', {}] }, { obtain() { throw new Error('built a broken file'); } });
  await assert.rejects(D.battle('2-a'), /corrupted/);

  // the index: the builder's rows join the mod's, newest first; a failing list leaves the index as it is
  const index = { application: 'local.armor_inspector', battles: [{ id: '5-a', startedAt: 500 }, { id: '3-a', startedAt: 300 }] };
  D = page({ 'data/index.js': ['index', index] }, { list(ix) { assert.strictEqual(ix.battles.length, 2); return Promise.resolve([{ id: 'f-1', startedAt: 400, fromReplay: true }]); } });
  assert.deepStrictEqual((await D.index()).battles.map((x) => x.id), ['5-a', 'f-1', '3-a']);
  D = page({ 'data/index.js': ['index', index] }, { list() { return Promise.reject(new Error('no folder')); } });
  assert.deepStrictEqual((await D.index()).battles.map((x) => x.id), ['5-a', '3-a']);

  // ---- names.js ----
  global.self = global;
  require('../web/battle/records.js');
  const N = require('../web/battle/names.js');
  const T = {
    tables: { ATTACK_REASONS: ['shot', 'fire', 'ramming'] }, hitFlags: [['VEHICLE_KILLED', 1], ['FIRE_STARTED', 4], ['RICOCHET', 8]],
    ramReason: 2, critEvents: [6, 9], burnOff: 0, deviceTypes: ['engine', 'ammoBay', 'fuelTank'], tankmanTypes: ['commander', 'driver'],
    extras: [[null, null], ['engine', 'engine'], ['ammoBay', 'ammoBay']],
    types: { 'germany:X': { n: 1, t: 2, short: 'Ex', level: 8, 'class': 'heavyTank', siege: true, mech: ['supportWeapon'], gunMech: { 7: ['secondaryGun', 'supportWeapon'] } } },
  };
  // header 0x11 (nation 1, one-byte type id), type 2, chassis/engine/fuel/radio/turret ids, gun id 7
  const compact = String.fromCharCode(0x11, 2, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 7, 0);
  assert.deepStrictEqual(N.parts(compact), [1, 2, 7]);
  const n = N.names(T);
  n.vehicle(10, compact);
  assert.strictEqual(n.constant('ATTACK_REASONS', 1), 'fire');
  assert.strictEqual(n.constant('ATTACK_REASONS', 9), null, 'an index the table lacks: no name');
  assert.strictEqual(n.constant('DAMAGE_INFO_CODES', 0), null);
  assert.deepStrictEqual(n.hitFlags(13), ['VEHICLE_KILLED', 'FIRE_STARTED', 'RICOCHET']);
  assert.strictEqual(n.ammoBayMode(0), 'burnOff');
  assert.strictEqual(n.ammoBayMode(1), 'explosion');
  assert.deepStrictEqual(n.extra(10, 2), ['ammoBay', 'ammoBay']);
  assert.deepStrictEqual(n.extra(10, 0), [null, null], 'index 0: no extra');
  assert.deepStrictEqual(n.extra(10, 5), [null, null], 'past the common list (a chassis\'s own): unnamed, not guessed');
  assert.deepStrictEqual(n.extra(11, 1), [null, null], 'a vehicle never described');
  assert.deepStrictEqual(n.critMask(1 | 2 | 256 | (1 << 12) | (2 << 24)),
    { criticalDevices: ['engine', 'ammoBay'], destroyedDevices: ['engine'], destroyedTankmen: ['driver'] }, 'the stun bit is not a device');
  assert.strictEqual(n.siegeMode(10), true);
  assert.strictEqual(n.siegeMode(11), null);
  assert.deepStrictEqual([...n.mechanics(10)].sort(), ['secondaryGun', 'supportWeapon'], 'the mounted gun\'s mechanics');
  assert.strictEqual(n.mechanics(11), null);
  assert.strictEqual(n.shortName('germany:X'), 'Ex');
  assert.strictEqual(n.shortName('germany:Y'), null);
  assert.deepStrictEqual([n.ramReason, n.critEvents], [2, [6, 9]]);
  if (N.table) {   // the generated table: the client's own words where the stores showed them (17.12: equal on 192 423 of 197 745 records)
    const c = N.names();
    assert.strictEqual(c.constant('ATTACK_REASONS', 2), 'ramming');
    assert.strictEqual(N.identity('germany:G04_PzVI_Tiger_I').name, 'Tiger I');
    assert.strictEqual(N.identity('germany:G04_PzVI_Tiger_I')['class'], 'heavyTank');
  }

  // ---- assemble.js: the scenes on the battle as built; the own build from the replay's roster ----
  const A = require('../web/battle/assemble.js');
  const records = [
    { type: 'battle', id: '7-s', arenaId: '7', playerVehicleId: 1, replayServerTimeAtStart: 100, mode: {} },
    { type: 'roster', playerVehicleId: 1, playerTeam: 1, vehicles: [{ id: 1, team: 1, type: 'germany:X', compactDescriptor: 'AAA' }] },
    { type: 'hit', id: 3, attackerId: 2, targetId: 1, gameTime: 110 },
  ];
  const poses = { type: 'poses', serverTimeAtStart: 100, playerVehicleId: 1, compact: {}, lives: {} };
  let seen = null;
  const out = A.assemble(JSON.parse(JSON.stringify(records)), { id: 'f-1', poses,
    attachScenes(battle) { seen = battle.hits.map((h) => h.id); battle.hits[0].replayScene = { format: 3 }; return { made: 1 }; },
    client: { typeOf() { throw new Error('no'); }, shooter() { throw new Error('no'); }, identity() { return null; },
      devices(c) { return { type: 'germany:X', devices: ['rammer', null, null], from: c }; } } });
  assert.deepStrictEqual(seen, ['r3'], 'the scenes are made on the battle\'s own hits');
  assert.deepStrictEqual(out.battle.hits[0].replayScene, { format: 3 });
  assert.deepStrictEqual(out.report.scenes, { made: 1 });
  assert.deepStrictEqual(out.battle.ownBuilds, { 'germany:X': { devices: ['rammer', null, null] } }, 'the own build from compactDescriptor');
  assert.ok(out.battle.warnings.indexOf(A.NO_LIVE_WARNING) >= 0, 'the assembly keeps the Python\'s word; the builder drops it');
  const failed = A.assemble(JSON.parse(JSON.stringify(records)), { id: 'f-1', poses, attachScenes(battle) { battle.hits[0].replayScene = {}; throw new Error('x'); } });
  assert.ok(!('replayScene' in failed.battle.hits[0]), 'a scene pass that fails leaves no scene');

  // ---- build.js: the descriptors the vehicles are read for ----
  const B = require('../web/battle/build.js');
  assert.deepStrictEqual(B.compactsOf([{ type: 'roster', vehicles: [{ compactDescriptor: 'C' }, { compactDescriptor: 'A' }] }],
    { compact: [[1, 'A'], [2, 'B']], lives: [[2, [[0, 'B'], [50, 'D']]]] }), ['A', 'B', 'D', 'C']);
  // a replay of another client version is marked; the same version or an unknown one is not (17.12)
  const NOW = 'v.2.4.2.1 #1012';
  assert.strictEqual(B.otherClient('World\u00a0of\u00a0Tanks v.2.4.0.1 #950', NOW),
    'Battle of client 2.4.0.1, vehicle data of client 2.4.2.1: armor, gun and shell figures may differ from the battle\'s.');
  assert.ok(/2\.4\.2\.1 #1000, vehicle data of client 2\.4\.2\.1 #1012/.test(B.otherClient('v.2.4.2.1 #1000', NOW)));
  assert.strictEqual(B.otherClient('World of Tanks v.2.4.2.1 #1012', NOW), null);
  assert.strictEqual(B.otherClient(null, NOW), null);
  assert.strictEqual(B.otherClient('v.2.4.0.1 #950', null), null);
  console.log('ok test_battle_build');
}()).catch((e) => { console.error(e); process.exit(1); });
