/* BACKLOG 178 (the user 13.12): where Bullba Hits opens. The rule is web/shot-route.js opening/waitsIndex; the
   vehicle id rule is app.js typeId itself (read from the page's source, not copied). No browser. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const route = require('../web/shot-route.js');
const app = fs.readFileSync(path.join(root, 'web/app.js'), 'utf8');
const source = app.match(/function typeId\(type\)\{[^\n]*\}/);
assert.ok(source, 'app.js typeId not found');
const typeId = new Function(source[0] + ';return typeId;')();

// The index as the mod writes it: newest first, each row's vehicle the player's (exporter.player_vehicle).
const battle = (id, type, startedAt) => ({id, startedAt, map: 'Malinovka', hits: 12, vehicle: type ? {name: 'X', type} : undefined});
const battles = [battle('b2', 'ussr:R45_IS-7', 200), battle('b1', 'germany:G56_E-100', 100)];
const IS7 = typeId('ussr:R45_IS-7');
assert.equal(IS7, 'ussr-R45_IS-7');
const button = id => ({host: 'game', vehicle: id, hangar: '1'});

let cases = 0;
function is(params, list, want, why) { cases++; assert.equal(route.opening(params, list, typeId), want, why); }

// The mods list button on the hangar's vehicle.
is(button(IS7), battles, 'battles', 'the hangar vehicle played the newest battle: its hits');
is(button(typeId('germany:G56_E-100')), battles, 'vehicle', 'an older battle\'s vehicle in the hangar: the vehicle list');
is(button(typeId('usa:A1_Entry')), battles, 'vehicle', 'another vehicle in the hangar: the vehicle list');
is(button(IS7), [], 'vehicle', 'no battles yet: the vehicle list');
is(button(IS7), null, 'vehicle', 'the index did not read: the vehicle list');
is(button(IS7), [battle('b3', null, 300)].concat(battles), 'vehicle',
  'the newest battle\'s vehicle unknown (a header-only row): the vehicle list, never an older battle');
is(button(IS7), [Object.assign(battle('b2', 'ussr:R45_IS-7', 200), {stale: true})], 'battles',
  'the newest battle still to be prepared (stale) with its last summary: its hits');
is(button(typeId('uk:GB_Odd Name')), [battle('b4', 'uk:GB_Odd Name', 1)], 'battles', 'the id rule of an odd type name');
// Entries that name something stay as they were.
is({host: 'game', battle: 'b1', at: '10', attacker: '1', target: '2', focus: '1'}, battles, 'shot', 'a shot of the replay viewer');
is({host: 'game', battle: 'b1'}, battles, 'shot', 'a battle row (the battle alone)');
is({host: 'game', vehicle: IS7}, battles, 'vehicle', 'a context menu / the comparison / a preview: that vehicle');
is({host: 'game', vehicle: IS7, follow: '3'}, battles, 'vehicle', 'the page follows the hangar while open: as before');
is({host: 'game', vehicle: IS7, hangar: '1', follow: '3'}, battles, 'vehicle', 'a follow word is never the opening rule');
is({host: 'game'}, battles, 'battles', 'no vehicle (none in the hangar, outside the game): the hits as always');
is({}, [], 'battles', 'nothing at all: the hits as always');

// The page waits for the index only for the mods list button's hangar vehicle.
assert.equal(route.waitsIndex(button(IS7)), true);
[{host: 'game', vehicle: IS7}, {host: 'game', vehicle: IS7, hangar: '1', follow: '2'}, {host: 'game', battle: 'b1', vehicle: IS7, hangar: '1'},
  {host: 'game', hangar: '1'}, {}].forEach(p => assert.equal(route.waitsIndex(p), false, JSON.stringify(p)));

// The page's start goes through the rule: openPage at start, the index awaited only when waitsIndex says so.
assert.match(app, /restoreSidebar\(\);\s*openPage\(\);/);
assert.match(app, /if\(!BullbaShotRoute\.waitsIndex\(params\)\)\{refresh\(\);applyFragment\(true\);return;\}/);
assert.match(app, /BullbaShotRoute\.opening\(params,battles,typeId\)==='battles'/);

// 23.12: what the mod asked the page outside the game to show (data/open.js) - fresh, once, only a vehicle or a battle.
const ask = (state, at) => ({at, state});
assert.equal(route.asked(ask('vehicle=' + IS7, 1000), 5000, 0), 'vehicle=' + IS7);
assert.equal(route.asked(ask('vehicle=' + IS7 + '&hangar=1', 1000), 5000, 999), 'vehicle=' + IS7 + '&hangar=1');
assert.equal(route.asked(ask('battle=b1&at=10.5&attacker=1', 1000), 5000, 0), 'battle=b1&at=10.5&attacker=1');
[[ask('vehicle=x', 1000), 5000, 1000], [ask('vehicle=x', 1000), 70000, 0], [ask('host=game', 1000), 5000, 0],
  [ask('vehicle=<b>', 1000), 5000, 0], [ask(null, 1000), 5000, 0], [null, 5000, 0]]
  .forEach(a => assert.equal(route.asked(...a), null, JSON.stringify(a)));
// The page itself: the block of app.js run outside the game, at its start and again while it is open.
(async () => {
  const from = app.indexOf('  var askedTaken=0'), to = app.indexOf('  // One console line per fragment', from);
  assert.ok(from > 0 && to > from);
  const seen = [], file = {}, w = {location: {hash: ''}, addEventListener: (n, f) => { w[n] = f; }, localStorage: {getItem: () => null, setItem() {}},
    history: {replaceState: (a, b, url) => { w.location.hash = url; }}};
  const fragment = () => Object.fromEntries(new URLSearchParams(w.location.hash.slice(1)));
  const D = {asked: () => file.value ? Promise.resolve(file.value) : Promise.reject(new Error('missing')), index: () => Promise.resolve({battles})};
  const page = new Function('window', 'host', 'ArmorInspectorData', 'BullbaShotRoute', 'fragment', 'refresh', 'applyFragment', 'typeId',
    'var lastFragment="old",lastShot="old";' + app.slice(from, to) + ';return {openPage:openPage,sent:function(){return [sentVehicle,lastFragment];}};')(
    w, {game: false}, D, route, fragment, () => {}, initial => seen.push([initial, fragment().vehicle]), typeId);
  const settle = () => new Promise(r => setTimeout(r, 5));
  page.openPage(); await settle();
  file.value = ask('vehicle=' + IS7, Date.now()); w.focus(); await settle(); w.focus(); await settle();
  assert.deepEqual(seen, [[true, undefined], [false, IS7]], 'opened as always, then once on the asked vehicle');
  assert.deepEqual(page.sent(), [IS7, null]);
})().catch(e => { console.error(e); process.exit(1); });

console.log('hits opening: ' + cases + ' opening cases pass');
