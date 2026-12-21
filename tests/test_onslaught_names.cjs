// Onslaught's enemy cards without nicknames (the user on 1.64, 21.12.2026). In Onslaught (bonus types 43, 47) the arena
// hides the enemy team at the start (fog of war): the replay header and the battle file's FIRST roster list the own team
// alone. An enemy arrives when revealed - a row appended to AvatarVehiclesInfo.vehiclesInfo (a slice update with
// fakeName and name) and its Vehicle entity's publicInfo (name). The replay player's roster (replay-files.js rosterOf /
// head) is that opening one, so web/playback/battle.js named only the own team; its Vehicles now keeps the name the
// stream gives to a vehicle the opening roster did not name (the opening roster's name wins).
// The user's case: tests/fixtures-local/onslaught-names-2026-12-21/vehicles.json (not in git: other players' nicknames;
// skipped when absent) - two of his Onslaught tournament replays, their header and the events Vehicles reads.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const PB = require(path.join(__dirname, '..', 'web', 'playback', 'battle.js'));
const RF = require(path.join(__dirname, '..', 'web', 'playback', 'replay-files.js'));

const NAMES = {'0,5': 'ussr:A', '0,6': 'ussr:B', '0,7': 'ussr:C'};
const cd = (tid) => new Uint8Array([0x01, tid, 0, 0]);

// ---- synthetic, invented names: always runs ----
{
  const vs = new PB.Vehicles([{id: 1, type: 'ussr:A', team: 1, maxHealth: 1000, player: 'Own_Player'},
    {id: 2, type: 'ussr:A', team: 1, maxHealth: 1000, player: 'Ally_Header'}], NAMES);
  const row = (id, tid, team, extra) => Object.assign({vehicleID: id, compDescr: cd(tid), team: team, maxHealth: 900, isAlive: 1}, extra);
  vs.feed({ev: 'component', component: 'AvatarVehiclesInfo', t: 0, state: {vehiclesInfo: [
    row(1, 5, 1, {name: 'Own_Player', fakeName: 'Own_Player'}), row(2, 5, 1, {name: 'Ally_Real', fakeName: 'Ally_Stream'})]}});
  // an enemy revealed at 100 s: a row appended to the arena list (fakeName and name)
  vs.feed({ev: 'component_property', component: 'AvatarVehiclesInfo', name: 'vehiclesInfo', path: ['vehiclesInfo'], slice: [2, 2], t: 100,
    value: [row(3, 6, 2, {name: 'Enemy_Real', fakeName: 'Enemy_Shown'})]});
  // another enemy known only from its entity's publicInfo (name alone)
  vs.feed({ev: 'entity_create', entity: 'Vehicle', id: 4, t: 120, props: {publicInfo: {name: 'Enemy_Entity', compDescr: cd(7), team: 2, maxHealth: 700}}});
  // a third one with no name anywhere: none is invented
  vs.feed({ev: 'entity_create', entity: 'Vehicle', id: 5, t: 130, props: {publicInfo: {compDescr: cd(7), team: 2, maxHealth: 700}}});
  const by = new Map(vs.summary().map((v) => [v.id, v]));
  assert.strictEqual(by.get(1).player, 'Own_Player');
  assert.strictEqual(by.get(2).player, 'Ally_Header', 'the opening roster\'s name wins');
  assert.strictEqual(by.get(3).player, 'Enemy_Shown', 'a revealed enemy is named from the arena list (fakeName first, as the header)');
  assert.strictEqual(by.get(4).player, 'Enemy_Entity', 'a revealed enemy is named from its entity\'s publicInfo');
  assert.strictEqual(by.get(5).player, null, 'no name in the stream: none');
}

// ---- the user's replays (local fixture) ----
const FIXTURE = path.join(__dirname, 'fixtures-local', 'onslaught-names-2026-12-21', 'vehicles.json');
if (!fs.existsSync(FIXTURE)) console.log('onslaught names: the user\'s fixture absent - his case skipped');
else {
  // the decoder's JSON form of bytes ({hex, len}) back to bytes, as battle.js' decoder gives them
  const bytes = (o) => Array.isArray(o) ? o.map(bytes) : o && typeof o === 'object'
    ? (typeof o.hex === 'string' && 'len' in o ? new Uint8Array(Buffer.from(o.hex, 'hex'))
      : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, bytes(v)]))) : o;
  const data = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  for (const b of data.battles) {
    const roster = RF.rosterOf(b.header);
    const vs = new PB.Vehicles(roster, {});
    b.events.forEach((ev) => vs.feed(bytes(ev)));
    const all = vs.summary(), unnamed = all.filter((v) => !v.player);
    assert.ok(roster.length < all.length, b.file + ': the header lists only part of the battle (' + roster.length + ' of ' + all.length + ')');
    assert.deepStrictEqual(unnamed.map((v) => v.id), [], b.file + ': ' + unnamed.length + ' of ' + all.length + ' vehicles without a player');
  }
  console.log('onslaught names: the user\'s ' + data.battles.length + ' battles - every vehicle named');
}
console.log('onslaught names: ok');
