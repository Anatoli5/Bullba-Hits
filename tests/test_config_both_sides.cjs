// BACKLOG 162 - Config for BOTH vehicles, as an on/off switch (the user's case, Hits 1.49, 10.12; his words 21.12).
// His case: in the Vehicles panel a vehicle put on Stock showed other numbers after the two vehicles were swapped (⇅).
// Config was the shooter's alone, remembered per vehicle type, and the target's panel was always the stock on the gun its
// record names: after the swap the vehicle never set up (B) came to the shooter's seat in its "Current" build (the common
// rammer, hardening, turbo), and the vehicle on Stock (A) went to the target's seat on another gun than the one picked for
// it. What he asked for: a vehicle keeps its own Config state and figures whichever side it stands on; off = the stock
// loadout, the modules (the picked or top gun and turret) kept, the same rule on both sides; a vehicle never set up opens
// off. Checked here on the page's own code (cut out of web/app.js by name, the characteristics arithmetic web/ttx.js and
// the client's catalogue web/equipment.js), with two vehicles' files built for the case:
// - his case: A on Stock with its other gun picked, B never set up; the figures of each before and after ⇅ are the same;
// - both vehicles have a Config: B switched on with a build shows that build on both sides;
// - off = stock keeps the modules: A's picked gun on both sides, Config on or off;
// - the field modification levels are cumulative, and a stored gap is filled;
// - the camouflage paint switch is not in the consumables row.
// `node tests/test_config_both_sides.cjs [path of an app.js]` - the path lets the same test run on an older page.
'use strict';
const fs = require('fs'), path = require('path');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const WEB = path.join(__dirname, '..', 'web');
const app = fs.readFileSync(process.argv[2] || path.join(WEB, 'app.js'), 'utf8');
global.window = globalThis;
require(path.join(WEB, 'ttx.js'));
require(path.join(WEB, 'equipment.js'));
const TTX = window.BullbaTtx;
let failures = 0, passed = 0;
function ok(name, cond, extra) {
  if (cond) { passed++; console.log('ok   ' + name); } else { failures++; console.log('FAIL ' + name + (extra !== undefined ? ' - ' + extra : '')); }
}
function take(name) { try { return takeFunction(app, name); } catch (e) { return ''; } }
function slice(from, to) { const a = app.indexOf(from), b = app.indexOf(to, a + 1); return a >= 0 && b > a ? app.slice(a, b) : ''; }

// --- Two vehicles' characteristics files (the shape the mod writes, the parts the panel reads) ----------------------
const CREW = [['commander'], ['gunner'], ['driver', 'radioman'], ['loader']];
function aim(reload, disp, aiming) {
  return {aimingTimeFactor: 1, reloadTime: reload, speedBackward: 5.5, aimingTime: aiming, speedForward: 11.1, hullRotationSpeed: 0.6, turretRotationFactor: 0.1,
    dispersion: disp, turretRotationSpeed: 0.5, rotationFactor: 0.15, movementFactor: 0.2, afterShotFactor: 4, multFactor: 1, additiveFactor: 1,
    gunPitchSpeed: 0.4, clip: [1, 0], reloadTimeFactor: 1, crewRoles: CREW};
}
function file(type, guns) {
  const turret = 'T_' + type.split(':')[1];
  return {format: 5, schema: 1, armorSchema: 1, id: type.replace(':', '-'), type: type,
    modules: {engine: {name: 'E', power: 588400, level: 9}, chassis: {name: 'C', level: 9, terrainResistance: [1, 1.1, 2], repairTime: [10], maxSteeringLockAngle: null}},
    vehicle: {hasTurret: true, invisibility: [0.1, 0.05], camouflageBonus: 0.04, modes: {}},
    turrets: [{name: turret, userString: turret, circularVisionRadius: 390, invisibilityFactor: 1, level: 9}],
    shells: {}, configs: guns.map(function (g, i) {
      return {gun: g.gun, gunUserString: g.gun, gunLevel: 9, turret: 0, top: i === 0, weight: 50000, maxHealth: 1800, aim: aim(g.reload, g.disp, g.aiming)};
    })};
}
const A = file('test:A', [{gun: 'gunTop', reload: 10, disp: 0.0035, aiming: 2.3}, {gun: 'gunLow', reload: 7.5, disp: 0.0042, aiming: 1.9}]);
const B = file('test:B', [{gun: 'gunB', reload: 12, disp: 0.0038, aiming: 2.5}]);
const C = file('test:C', [{gun: 'gunC', reload: 11, disp: 0.0036, aiming: 2.2}]);
const FILES = {'test:A': A, 'test:B': B, 'test:C': C};
// The browsed vehicles as their exports name them (Vehicles mode: the export's gun, its aim block, its crew).
function record(t) { const p = t.configs[0]; return {id: t.type.split(':')[1], type: t.type, level: 9, gunName: p.gun, gun: p.gun, turretName: t.turrets[0].name, aim: p.aim}; }
const recA = record(A), recB = record(B);

// --- The page's code ------------------------------------------------------------------------------------------------
const PAGE = ['aimNum', 'tipJoin', 'aimEffValue', 'aimClause', 'aimFits', 'aimResolve', 'aimFitment', 'aimTagList', 'aimFieldOffer', 'aimFieldList',
  'aimFieldFill', 'aimFieldStep', 'aimFieldOn', 'aimFieldEffects', 'aimConsList', 'aimConsClash', 'aimCrewOf', 'aimCrew', 'aimCrewKeys', 'crewFactors',
  'aimCrewFactors', 'aimValues', 'aimBuiltIn', 'aimPreset', 'aimTypicalValues', 'aimBuildValues', 'aimDeviceNames', 'aimCurrentFor', 'aimRule',
  'aimForbidden', 'aimLevelFits', 'aimDeviceTags', 'aimDirectiveLevel', 'aimSkillMult', 'aimBoost', 'aimEffects', 'aimMul', 'aimAdd', 'aimModsOf',
  'shooterEffects', 'syncShooterMods', 'aimSideNew', 'aimSave', 'aimLoad', 'aimWith', 'aimHasRecord', 'aimConfigOn', 'aimOnByRecord', 'aimInForce', 'aimEntryLoad', 'aimTargetSync',
  'aimStored', 'adoptAimStore', 'aimStoredPreset', 'aimName', 'aimReserved', 'aimFreeName',
  'ttxSave', 'ttxLoad', 'ttxWith', 'emuIndexes', 'ttxEmuIndex', 'ttxRecIndex', 'ttxTargetPair', 'ttxTargetPick', 'ttxBuildOn', 'aimEmpty',
  'ttxShellsOf', 'ttxShellOf', 'ttxValues', 'ttxStockFx', 'ttxTargetFx', 'aimConsumableRow'];
const missing = PAGE.filter(function (n) { return !take(n); });
const src = [
  slice('var CATALOGUE = window.AIM_CATALOGUE', '  // Which page input each effect moves'),
  'var KMH_TO_MS = 0.27778, AIM_OPEN_RULE = {state: "allowed", source: ""};',
  'var AIM_OPEN_POLICY = {devices: AIM_OPEN_RULE, consumables: AIM_OPEN_RULE, crew: AIM_OPEN_RULE, vehicle: null, mode: null};',
  'var shooterPolicy = AIM_OPEN_POLICY, shooterFit = null, shooterType = "", aimRev = 0, shooterRev = 0, fxMemo = {build: null, stock: null};',
  'var aimFieldMemo = {fit: undefined, levels: [], mods: {}};',
  slice('var AIM_DEFAULT_CREW = ', '  // A crew list is taken only when'),
  'var AIM_MEMBER_KEY = /^(commander|gunner|driver|radioman|loader)[2-9]?$/;',
  'var aimStore = {presets: {}, chosen: {}, custom: {}, pairs: {}, modes: {}, on: {}}, AIM_CUSTOM = "Custom";',
  'var shooterConfig, shooterPreset = "";',
  slice('var AIM_STOCK = \'Stock\', AIM_CURRENT', '  function aimBuiltIn(name)'),
  'var aimCurrent = {values: null, how: "default", words: []};',
  'var AIM_PRESET_LIMIT = 40, AIM_NAME_LIMIT = 48;',
  PAGE.map(take).join('\n'),
  'shooterConfig = aimValues(null);',
  take('aimSideNew') ? 'var AIM_SHOOTER = aimSideNew(), AIM_TARGET = aimSideNew(), aimSide = AIM_SHOOTER, aimHost = AIM_SHOOTER;' : '',
  // the page around them: the scene is a browsed pair (Vehicles mode), no battle, no mode button, the first shell
  'var TTX_SHOOTER = {suffix: ""}, TTX_TARGET = {suffix: "-target", data: null, type: "", rows: {}, line: null, folded: false, modeOnly: false, memo: {}, memoKey: "", vehicle: null, index: -1, how: ""};',
  'var ttxSide = TTX_SHOOTER, ttxData = null, ttxType = "", ttxRows = {}, ttxLine = null, ttxFolded = false, ttxModeOnly = false, ttxMemo = {}, ttxMemoKey = "", ttxShell = "";',
  'var emuIdx = {t: null, at: null, key: null, rec: -1, i: -1}, activeHit = null, current = null, candidates = [];',
  'function $(id) { return {value: ""}; } function persistSettings() {} function xiNow() { return null; } function aimModeNow() { return 0; }',
  // the emulator's block: the picked pair's where one is picked (the page's emuAttacker lays the file's pair block on the record)
  'function aimBlockData() { if (!activeHit || !activeHit.attacker) return null; var x = ttxData ? emuIndexes() : null;',
  '  return x && x.i >= 0 && x.i !== x.rec ? ttxData.configs[x.i].aim : activeHit.attacker.aim; }',
  'function aimPolicyFor() { return AIM_OPEN_POLICY; } function ttxSync(hit) { ttxType = String(hit.attacker.type); ttxData = FILES[ttxType]; }',
  'function emuSync() {} function paintAimMechanics() {} function paintAimConfig() {} function hitTime() { return 0; } function aimHpDevice() { return null; } function aimDropLayer() {}',
  'function modelOnScreen() { return true; }',
  'var api = {store: aimStore, A: null};',
  // one scene of the pair: the shooter's figures through his door (syncShooterMods), the target's through its own
  'api.scene = function (shooter, target) {',
  '  activeHit = {id: "vehicle:" + target.id + "/" + shooter.id, synthetic: true, vehicle: true, direction: "outgoing", attacker: shooter, target: target};',
  '  ttxSide = TTX_SHOOTER; syncShooterMods(activeHit);',
  '  var s = ttxValues(ttxBuildOn(), ttxEmuIndex(), 0, null), si = ttxEmuIndex(), sb = ttxBuildOn();',
  '  if (typeof aimTargetSync === "function") aimTargetSync(activeHit, target);',
  '  var t = ttxWith(TTX_TARGET, function () { ttxType = String(target.type); ttxData = FILES[ttxType]; TTX_TARGET.vehicle = target; ttxTargetPick();',
  '    return {v: ttxValues(ttxBuildOn(), TTX_TARGET.index, 0, null), i: TTX_TARGET.index, b: ttxBuildOn()}; });',
  '  return {shooter: {v: s, i: si, build: sb}, target: {v: t.v, i: t.i, build: t.b}};',
  '};',
  'api.consRow = typeof aimConsumableRow === "function" ? aimConsumableRow.toString() : "";',
  'api.fieldOffer = function (tree, level) { shooterFit = {tags: null, level: level, tree: tree}; return aimFieldOffer(); };',
  'api.fieldStep = typeof aimFieldStep === "function" ? function (list, id) { return aimFieldStep(list, id, aimFieldOffer().levels); } : null;',
  'api.values = function (base) { return aimValues(base); };',
  'api.preset = function (name) { return aimPreset(name); };',
  // a reload of the page: the store written to the settings and read back (persistSettings / restoreSettings)
  'api.reload = function () { adoptAimStore(JSON.parse(JSON.stringify(aimStored()))); api.store = aimStore; };',
  'return api;'].join('\n');
let page = null;
try { page = new Function('FILES', 'TTX', src)(FILES, TTX); } catch (e) { console.log('the page\'s code did not load: ' + e.stack); }
if (missing.length) console.log('note: web/app.js has no ' + missing.join(', '));
ok('the page\'s Config and panel code loads', !!page);
if (!page) { console.log(passed + ' passed, ' + (failures) + ' failed'); process.exit(1); }

// The figures the user reads in the compact view, and a few of the expanded one.
const ROWS = ['avgDamagePerMinute', 'reloadTimeSecs', 'shotDispersionAngle', 'aimingTime', 'maxHealth', 'speedLimits', 'enginePowerPerTon',
  'turretRotationSpeed', 'chassisRotationSpeed', 'circularVisionRadius', 'invisibilityStillFactor', 'invisibilityMovingFactor'];
function figures(v) { const shown = TTX.display(v), out = {}; ROWS.forEach(function (k) { out[k] = JSON.stringify(shown[k] !== undefined ? shown[k] : v[k]); }); return out; }
function diff(a, b) { return ROWS.filter(function (k) { return a[k] !== b[k]; }).map(function (k) { return k + ' ' + a[k] + ' -> ' + b[k]; }).join('; '); }

// --- His case -------------------------------------------------------------------------------------------------------
// A was put on Stock, after its other gun had been picked in the panel; B was never set up.
page.store.chosen['test:A'] = 'Stock';
page.store.pairs['test:A'] = TTX.pairKey(A, 1);
let one = page.scene(recA, recB);        // A shoots, B is the collision model
let two = page.scene(recB, recA);        // ⇅
let A1 = figures(one.shooter.v), A2 = figures(two.target.v), B1 = figures(one.target.v), B2 = figures(two.shooter.v);
ok('his case: A on Stock shows the same figures before and after the swap', !diff(A1, A2), diff(A1, A2));
ok('his case: B, never set up, shows the same figures before and after the swap', !diff(B1, B2), diff(B1, B2));
ok('his case: A stands on its picked gun on both sides', one.shooter.i === 1 && two.target.i === 1, one.shooter.i + ' / ' + two.target.i);
ok('a vehicle never set up opens on Config off = the stock (B on both sides)', !one.target.build && !two.shooter.build, one.target.build + ' / ' + two.shooter.build);

// --- Both vehicles have a Config ------------------------------------------------------------------------------------
// B switched on with a build (the hardening raises the HP, the rammer shortens the reload): the same on both sides.
page.store.on = page.store.on || {};
page.store.on['test:B'] = 1;
page.store.chosen['test:B'] = 'Rammer, hardening, turbo';
one = page.scene(recA, recB); two = page.scene(recB, recA);
B1 = figures(one.target.v); B2 = figures(two.shooter.v);
ok('both vehicles have a Config: B\'s build counts on the target\'s side', one.target.build && Number(one.target.v.maxHealth) > 1800, one.target.build + ' ' + one.target.v.maxHealth);
ok('both vehicles have a Config: B\'s build is the same on both sides', !diff(B1, B2), diff(B1, B2));
ok('B\'s build does not reach A', !one.shooter.build && !two.target.build);

// --- Off = stock keeps the modules ----------------------------------------------------------------------------------
page.store.on['test:A'] = 1;
page.store.chosen['test:A'] = 'Rammer, hardening, turbo';
one = page.scene(recA, recB); two = page.scene(recB, recA);
ok('Config on: A keeps its picked gun on both sides', one.shooter.i === 1 && two.target.i === 1, one.shooter.i + ' / ' + two.target.i);
ok('Config on: A\'s figures are the build on both sides', one.shooter.build && two.target.build && !diff(figures(one.shooter.v), figures(two.target.v)) || false,
   diff(figures(one.shooter.v), figures(two.target.v)));
delete page.store.on['test:A'];
one = page.scene(recA, recB); two = page.scene(recB, recA);
ok('Config off: A is the stock, on its picked gun, on both sides', !one.shooter.build && !two.target.build && one.shooter.i === 1 && two.target.i === 1);
ok('Config off: the build is remembered (the entry stays)', page.store.chosen['test:A'] === 'Rammer, hardening, turbo');

// --- A vehicle never set up whose real build is recorded (the coordinator's decision 21.12) --------------------------
// C is the player's own vehicle: its export carries the garage's build. Never set up, it opens ON with that build (the
// old Current entry), on both sides; B (no record of a build) stays off as above.
const recC = Object.assign(record(C), {build: {from: 'hangar', devices: page.preset('Rammer, hardening, turbo').slots.slice(), consumables: []}});
delete page.store.on['test:B']; delete page.store.chosen['test:B'];
one = page.scene(recC, recB); two = page.scene(recB, recC);
ok('never set up + a recorded build: Config on with that build, as shooter and as target', one.shooter.build && two.target.build, one.shooter.build + ' / ' + two.target.build);
ok('never set up + a recorded build: the same figures on both sides', !diff(figures(one.shooter.v), figures(two.target.v)), diff(figures(one.shooter.v), figures(two.target.v)));
ok('never set up + a recorded build: the build counts (the hardening\'s HP)', Number(one.shooter.v.maxHealth) > 1800, one.shooter.v.maxHealth);
ok('never set up + no record of a build: Config off on both sides', !one.target.build && !two.shooter.build, one.target.build + ' / ' + two.shooter.build);
// The user switches C off: an explicit off, kept after a reload although the build is recorded.
page.store.on['test:C'] = 0;   // what aimToggleOn writes for "off"
page.reload();
one = page.scene(recC, recB); two = page.scene(recB, recC);
ok('an explicit Off stays Off after a reload, on both sides', page.store.on['test:C'] === 0 && !one.shooter.build && !two.target.build, JSON.stringify(page.store.on) + ' ' + one.shooter.build + ' / ' + two.target.build);
page.store.on['test:C'] = 1; page.reload();
one = page.scene(recC, recB);
ok('an explicit On stays On after a reload', page.store.on['test:C'] === 1 && one.shooter.build);

// --- Cumulative field modification levels ----------------------------------------------------------------------------
const tree = '1106', T = window.AIM_CATALOGUE.field.trees[tree], L = page.fieldOffer(tree, 10).levels;
const base = function (k) { return T.levels[k].base; }, pair = function (k, s) { return T.levels[k].pair[s]; };
ok('the tree of the test offers its five levels at tier X', L.length === 5, L.length);
if (page.fieldStep) {
  let f = page.fieldStep([], base(2));
  ok('level V switched on turns on levels II and IV under it', [0, 1, 2].every(function (k) { return f.indexOf(base(k)) >= 0; }) && f.length === 3, f.join(','));
  f = page.fieldStep(f.concat([pair(1, 0), pair(2, 1)]).sort(), base(1));
  ok('level IV switched off turns off IV, V and their pair sides; II stays', f.length === 1 && f[0] === base(0), f.join(','));
  f = page.fieldStep([], pair(3, 1));
  ok('a pair side of level VII switched on turns on the standard ones of II-VII', [0, 1, 2, 3].every(function (k) { return f.indexOf(base(k)) >= 0; }) && f.indexOf(pair(3, 1)) >= 0, f.join(','));
  f = page.fieldStep(f, pair(3, 1));
  ok('a pair side switched off goes alone', f.indexOf(pair(3, 1)) < 0 && f.indexOf(base(3)) >= 0, f.join(','));
} else ok('the levels switch cumulatively (aimFieldStep)', false, 'web/app.js has no aimFieldStep');
const filled = page.values({field: [base(2)]}).field;
ok('a stored build with level V alone comes back with II and IV filled in', [0, 1, 2].every(function (k) { return filled.indexOf(base(k)) >= 0; }), filled.join(','));

// --- The paint switch is not a fourth box of the consumables ---------------------------------------------------------
ok('the camouflage paint switch is not in the consumables row', !!page.consRow && !/AIM_PAINT|paint/.test(page.consRow));

console.log(passed + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
