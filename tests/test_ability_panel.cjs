// The characteristics panel follows the ability of the mode button (BACKLOG 163; the user's case 10.12, build 1.49): on the
// DZT-159 he switched the rocket booster on and the panel kept its top speed and engine power as without it. The panel's
// own context (web/app.js ttxContext -> ttxValues -> web/ttx.js values) is cut out of the page and run on the DZT-159's
// characteristics as the mod writes them (the parts the panel reads, the rocketAcceleration block whole), with the booster
// state handed by the page's own spec and factor code (rocketSpecOf, xiFactors, xiApply):
// - booster on: speed forward and back, hull traverse and engine power are the plain figures times the file's factors,
//   the specific power follows, the rows are marked against the plain figures (ctx.first, TTX.compare); the dispersion,
//   for which the booster has no factor, stays;
// - booster off: the plain figures, nothing marked; on again: the booster's figures (the panel's memo keeps both);
// - the collision model's side: no button, nothing changes.
'use strict';
const fs = require('fs'), path = require('path');
const {takeFunction, takeLiteral} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const WEB = path.join(__dirname, '..', 'web');
const app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
global.window = globalThis;
require(path.join(WEB, 'ballistics.js'));
require(path.join(WEB, 'ttx.js'));
const TTX = window.BullbaTtx;
let failures = 0, passed = 0;
function ok(name, cond, extra) {
  if (cond) { passed++; console.log('ok   ' + name); } else { failures++; console.log('FAIL ' + name + (extra !== undefined ? ' - ' + extra : '')); }
}

// The DZT-159 (china:Ch61_DZT_159), from the file the mod wrote in the user's game (format 5): the parts the panel reads.
const DZT = {format: 5, id: 'china-Ch61_DZT_159', type: 'china:Ch61_DZT_159',
  modules: {engine: {name: '_12150L3_II_A', power: 470720, level: 9}, chassis: {name: 'Chassis_Ch61_DZT_159', level: 9,
    terrainResistance: [1.100000023841858, 1.2000000476837158, 2.5], repairTime: [6.857142925262451], maxSteeringLockAngle: null}},
  vehicle: {hasTurret: true, invisibility: [0.1940000057220459, 0.2590000033378601],
    modes: {hydraulicChassis: false, twinGun: false, siege: false, trackWithinTrack: false, turboshaft: false, dualGun: false, wheeled: false, rocketAcceleration: true, onSpotRotation: false},
    rocketAcceleration: {duration: 5.0, modifiers: [{name: 'dynAttrs/engine/power', value: 2.700000047683716, op: 'mul'},
      {name: 'dynAttrs/vehicle/maxSpeed/forward', value: 1.7000000476837158, op: 'mul'}, {name: 'dynAttrs/vehicle/maxSpeed/backward', value: 0.10000000149011612, op: 'mul'},
      {name: 'dynAttrs/vehicle/rotationSpeed', value: 0.15000000596046448, op: 'mul'}], deployTime: 5.0, impulse: {duration: 0.5, magnitude: 50.0}, reloadTime: 4.0, reuseCount: 7}},
  turrets: [{name: 'Turret_1_Ch61_DZT_159', userString: 'DZT-159', circularVisionRadius: 390, invisibilityFactor: 1, level: 9}],
  shells: {_122mm_57I: []},
  configs: [{gun: '_122mm_57I', turret: 0, top: true, weight: 41000, maxHealth: 1600,
    aim: {aimingTimeFactor: 1, reloadTime: 11.699999809265137, speedBackward: 4.1667000000000005, aimingTime: 2.700000047683716, speedForward: 11.1112,
      hullRotationSpeed: 0.6981317007977318, turretRotationFactor: 4.5836622585937485, dispersion: 0.003999978726475156, turretRotationSpeed: 0.4363323129985824,
      rotationFactor: 11.459156073371194, movementFactor: 0.7199942507748298, afterShotFactor: 4, multFactor: 1, additiveFactor: 1, gunPitchSpeed: 0.45814892864851153,
      clip: [1, 0], reloadTimeFactor: 1, crewRoles: [['commander'], ['gunner'], ['driver'], ['loader', 'radioman']]}}]};

// The page's code, cut by name; a function the page does not have (yet) is left out and its caller does without.
function take(name) { try { return takeFunction(app, name); } catch (e) { return ''; } }
const PAGE = ['modName', 'siegeNum', 'rocketSpecOf', 'xiFactors', 'xiApply', 'xiPanelState', 'ttxShellsOf', 'ttxValues', 'ttxContext', 'ttxCap'];
const src = [
  'var KMH_TO_MS = 0.27778, XI_LABEL = ' + takeLiteral(app, /var XI_LABEL = (\{[^}]*\})/, 'XI_LABEL') + ';',
  'var TTX_SHOOTER = {}, TTX_TARGET = {}, ttxSide = TTX_SHOOTER, ttxData = DZT, ttxType = DZT.type, aimRev = 0, shooterRev = 0, ttxShell = "";',
  'var ttxMemo = {}, ttxMemoKey = "", ttxXiSig = "", shooterConfig = {paint: false};',
  'var activeHit = {attacker: {name: "DZT-159", type: DZT.type}}, booster = {on: false}, xiMech = null;',
  // the button's state: the booster's spec from the page's own rocketSpecOf, active or ready (plain view: on or off)
  'function xiNow() { var s = rocketSpecOf(activeHit); xiMech = s ? {spec: s, hit: activeHit, state: booster.on ? "active" : "ready"} : null; return xiMech; }',
  'function aimSeconds() { return 0; } function aimBlockData() { return null; } function ttxEmuIndex() { return 0; } function aimModeNow() { return 0; }',
  'function ttxBuildOn() { return false; } function ttxHasMode() { return false; } function ttxModeOn() { return 0; } function ttxModeWords() { return ["first", "second"]; }',
  'function ttxShellOf(s) { return s[0] || null; } function ttxModeInput() { throw new Error("no second mode here"); }',
  'function shooterEffects() { return {e: undefined, crew: undefined}; } function ttxStockFx() { return {e: undefined, crew: undefined}; } function ttxTargetFx() { return {e: undefined, crew: undefined}; }',
  PAGE.map(take).join('\n'),
  'return {ctx: function () { return ttxContext(0); }, booster: booster, side: function (s) { ttxSide = s === "target" ? TTX_TARGET : TTX_SHOOTER; }};'].join('\n');
const page = new Function('DZT', 'TTX', src)(DZT, TTX);
const missing = PAGE.filter(function (n) { return !take(n); });
if (missing.length) console.log('note: web/app.js has no ' + missing.join(', '));

const pair = DZT.configs[0], plain = TTX.values({ttx: DZT, pair: pair, aim: pair.aim, shells: [], shell: null}), plainShown = TTX.display(plain);
const F = {};
DZT.vehicle.rocketAcceleration.modifiers.forEach(function (m) { F[m.name.split('/').slice(-2).join('/')] = m.value; });
function near(a, b) { return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)); }

// Booster off: the plain figures.
let ctx = page.ctx();
ok('booster off: speed forward and back are the plain ones', near(ctx.cur.speedLimits[0], plain.speedLimits[0]) && near(ctx.cur.speedLimits[1], plain.speedLimits[1]), ctx.cur.speedLimits);
ok('booster off: engine power is the plain one', ctx.cur.enginePower === plain.enginePower, ctx.cur.enginePower);
ok('booster off: nothing marked against a first state', !ctx.state && !ctx.first);

// Booster on (the user's case).
page.booster.on = true;
ctx = page.ctx();
const on = ctx.cur, shown = ctx.shownB;
ok('booster on: speed forward x' + F['maxSpeed/forward'].toFixed(2), near(on.speedLimits[0], plain.speedLimits[0] * F['maxSpeed/forward']), plain.speedLimits[0] + ' -> ' + on.speedLimits[0]);
ok('booster on: speed back x' + F['maxSpeed/backward'].toFixed(2), near(on.speedLimits[1], plain.speedLimits[1] * F['maxSpeed/backward']), plain.speedLimits[1] + ' -> ' + on.speedLimits[1]);
ok('booster on: engine power x' + F['engine/power'].toFixed(2), on.enginePower === Math.round(DZT.modules.engine.power * F['engine/power'] / 735.5) && on.enginePower !== plain.enginePower, plain.enginePower + ' -> ' + on.enginePower);
ok('booster on: hull traverse x' + F['vehicle/rotationSpeed'].toFixed(2), near(on.chassisRotationSpeed, plain.chassisRotationSpeed * F['vehicle/rotationSpeed']), plain.chassisRotationSpeed + ' -> ' + on.chassisRotationSpeed);
ok('booster on: specific power follows the power', on.enginePowerPerTon > plain.enginePowerPerTon, plain.enginePowerPerTon + ' -> ' + on.enginePowerPerTon);
ok('booster on: no dispersion factor in the data - the dispersion stays', on.shotDispersionAngle === plain.shotDispersionAngle && on.aimingTime === plain.aimingTime);
ok('booster on: the panel shows the changed strings', shown && shown.speedLimits !== plainShown.speedLimits && shown.enginePower !== plainShown.enginePower,
  (shown && shown.speedLimits) + ' ' + (shown && shown.enginePower) + ' vs ' + plainShown.speedLimits + ' ' + plainShown.enginePower);
ok('booster on: the changed rows are marked against the plain figures', !!(ctx.state && ctx.first && ctx.shownF)
  && TTX.compare(ctx.first, ctx.cur, 'enginePower', ctx.shownF, ctx.shownB) === 'better'
  && TTX.compare(ctx.first, ctx.cur, 'shotDispersionAngle', ctx.shownF, ctx.shownB) === '');
ok('booster on: the tooltips name the booster\'s two states', /Rocket booster/.test(String(ctx.modeKey)) && /Rocket booster/.test(String(ctx.firstKey)), ctx.modeKey + ' / ' + ctx.firstKey);

// Off again, then on again: the memo hands each state its own figures.
page.booster.on = false;
ctx = page.ctx();
ok('booster off again: plain figures', ctx.cur.enginePower === plain.enginePower && near(ctx.cur.speedLimits[0], plain.speedLimits[0]) && !ctx.state);
page.booster.on = true;
ok('booster on again: the booster\'s figures', page.ctx().cur.enginePower === on.enginePower);

// The collision model's side has no button.
page.side('target');
ctx = page.ctx();
ok('collision model: no button - the plain figures', ctx.cur.enginePower === plain.enginePower && !ctx.state);

console.log(JSON.stringify({passed: passed, failed: failures}));
process.exit(failures ? 1 : 0);
