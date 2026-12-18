// THE MAGAZINE OF THE EMULATED GUN BETWEEN UNHURRIED SHOTS (the user, 03.12, build 1.47, in the game on the AMX 29 Bélier):
// with real reload on, one shell fired and a wait longer than the gap between shots, the page showed the spent shell loaded
// again as soon as the gap was over - the magazine was full again, so unhurried single shots never emptied it and every
// shot was "the first shell"; with the button held the magazine emptied as in the game. In the game the gap only lets the
// gun fire the NEXT shell; the spent one comes back after its own reload.
// Driven on the page's own code: web/app.js magazineSettle + magazineShot (the magazine step of fireShot, called in this
// order) with the autoloader's timers (autoreloadTimes, refillSeconds, refillSettle, refillShot, boostAt), cut out of the
// page as tests/test_hits_outline_jump.cjs does; the reload numbers by web/ballistics.js. A shot here is what fireShot does
// to the magazine; "may fire" is gunBlock's reload rule (real reload: no shot while aimReload runs).
// The guns are the records' own aim blocks, as the mod exports them (copied here so the test runs without the local
// fixtures; where those are on the machine the copy is checked against them):
//   - AMX 29 Bélier, the shooter he picked in Hits (not a tank he owns) - an IMPROVED autoloader: 2 shells, 3 s apart, 15 s a shell, boostFraction 0.25
//     (tests/fixtures-local/models-absent-2026-10-04/data/vehicles/france-F147_AMX29_Belier.js);
//   - Progetto M40 mod. 65 - a plain autoloader: 4 shells, 2.5 s apart, 10/12/14/16 s
//     (tests/fixtures-local/ttx-offline/out/mod/ttx/italy-It08_Progetto_M40_mod_65.js);
//   - Vz. 55 - a plain drum: 2 shells, 2.5 s apart, 25 s for the whole drum (.../ttx/czech-Cz17_Vz_55.js).
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'ballistics.js'), 'utf8'));
const B = globalThis.ArmorBallistics;
const {takeFunction} = require(path.join(ROOT, 'tools', 'verdicts_offline.cjs'));
const app = fs.readFileSync(path.join(ROOT, 'web', 'app.js'), 'utf8');
let passed = 0, failed = 0;
function ok(name, fn) {
  try { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }
  catch (e) { failed++; process.stdout.write('FAIL ' + name + ': ' + (e && e.message || e) + '\n'); }
}

const BELIER = {reloadTime: 15, reloadTimeFactor: 1, clip: [2, 3], gunTags: ['autoreload', 'clip'],
  autoreload: {boostFraction: 0.25, boostStartTime: 0.5, reloadTime: [15, 15], boostResidueTime: 2}};
const PROGETTO = {reloadTime: 15.399999618530273, reloadTimeFactor: 1, clip: [4, 2.5], gunTags: ['autoreload', 'clip'],
  autoreload: {boostFraction: 1, reloadTime: [10, 12, 14, 16], boostStartTime: 0, boostResidueTime: 0}};
const VZ55 = {reloadTime: 25, reloadTimeFactor: 1, clip: [2, 2.5], gunTags: ['clip']};

// The page's magazine, one gun at a time: the module's own state and the functions that own it.
function gun(aim) {
  const make = new Function('ArmorBallistics', 'env', [
    'var aimClip = 0, aimClipSize = 1, aimRefill = null, aimReload = null, aimClipDry = false;',
    'function realReload() { return env.real; }',
    'function panelWake() {}',
    'function aimSoundTell() {}',
    'function aimClipRounds() { return clipRoundsOf(ArmorBallistics.reloadSeconds(env.aim, {})); }',
    takeFunction(app, 'clipRoundsOf'), takeFunction(app, 'aimLoadFull'),
    takeFunction(app, 'autoreloadTimes'), takeFunction(app, 'refillSeconds'), takeFunction(app, 'refillSettle'),
    takeFunction(app, 'refillShot'), takeFunction(app, 'boostAt'),
    takeFunction(app, 'magazineSettle'), takeFunction(app, 'magazineShot'),
    'return {',
    '  load: function () { aimReload = null; aimLoadFull(); },',
    // fireShot's magazine step for a round of no burst: the gap after it is the clip interval.
    '  shot: function (now) {',
    '    var rl = ArmorBallistics.reloadSeconds(env.aim, {}), times = autoreloadTimes(env.aim, rl);',
    '    magazineSettle(times, env.real, now); magazineShot(env.aim, rl, times, rl.interval, env.real, now);',
    '  },',
    // gunBlock under real reload: the gun may fire once the reload or the gap is over.
    '  may: function (now) { return !aimReload || aimReload.until <= now; },',
    // The shells in at `now`, as the magazine on the panel and the sound read them (refillSettle first).
    '  rounds: function (now) { refillSettle(now); return aimClip; },',
    '  size: function () { return aimClipSize; },',
    '  loading: function () { return aimRefill ? {at: aimRefill.at, until: aimRefill.until} : null; }',
    '};'].join('\n'));
  return make(B, {aim: aim, real: true});
}

// The copies are the records' own blocks (where the local fixtures are on this machine).
function recordAim(rel, pick) {
  const file = path.join(ROOT, 'tests', 'fixtures-local', rel);
  if (!fs.existsSync(file)) return null;
  let got = null;
  new Function('ArmorInspectorData', fs.readFileSync(file, 'utf8'))({receive: function (x) { got = x[1]; }});
  return got.aim || got.configs.filter(pick)[0].aim;
}
const pickOf = (keys) => (a) => JSON.parse(JSON.stringify(keys.reduce((o, k) => (o[k] = a[k], o), {})));
[['Bélier', BELIER, 'models-absent-2026-10-04/data/vehicles/france-F147_AMX29_Belier.js', null],
 ['Progetto 65', PROGETTO, 'ttx-offline/out/mod/ttx/italy-It08_Progetto_M40_mod_65.js', (c) => c.top],
 ['Vz. 55', VZ55, 'ttx-offline/out/mod/ttx/czech-Cz17_Vz_55.js', (c) => c.aim.clip[0] === 2]].forEach(function (g) {
  const real = recordAim(g[2], g[3]);
  if (!real) { process.stdout.write('SKIP the ' + g[0] + ' record is not on this machine (tests/fixtures-local/' + g[2] + ')\n'); return; }
  ok('the ' + g[0] + ' block here is the record\'s own', () => assert.deepStrictEqual(pickOf(Object.keys(g[1]))(real), g[1]));
});

// ---- THE USER'S CASE: the Bélier, one shell, then a wait past the gap and well short of the shell's reload ----------------
ok('Bélier: one shell fired from a full magazine and 5 s of waiting (past the 3 s gap, far short of its 15 s reload) - ONE shell in, not two; the next shot is the last shell and empties the magazine; the spent shells come back only with their reloads', () => {
  const g = gun(BELIER);
  g.load();
  assert.strictEqual(g.size(), 2, 'a magazine of two');
  g.shot(100);
  assert.strictEqual(g.may(102.9), false, 'the gap of 3 s holds the next shell');
  assert.strictEqual(g.may(103), true, 'past the gap the next shell may fire');
  assert.strictEqual(g.rounds(105), 1, 'at 105 s the magazine holds 1 shell (the spent one is still loading back)');
  g.shot(105);
  assert.strictEqual(g.rounds(105), 0, 'the second shot was the last shell: the magazine is empty');
  assert.strictEqual(g.may(108.1), false, 'with the magazine empty the next shot waits for a shell to load back, not for the gap');
  assert.strictEqual(g.rounds(200), 2, 'left alone, both shells are back');
});

// ---- the improved autoloader's cut (17.12: Wargaming's 1.11.1 article; boostFraction is the share of the time KEPT - 1 on a plain autoloader - so the Bélier's 0.25 is a 75 % cut) ----
ok('Bélier: no cut from a full magazine (15 s); a shot once the loading round is within 2 s of its end cuts the next load by 75 % (3.75 s); before 3.5 s into the load no cut; halfway between, half of that (the page\'s even growth)', () => {
  let g = gun(BELIER);
  g.load(); g.shot(100);
  assert.deepStrictEqual(g.loading(), {at: 100, until: 115}, 'from a full magazine the spent shell takes its 15 s');
  g.shot(113.5);
  assert.deepStrictEqual(g.loading(), {at: 113.5, until: 117.25}, 'charged: the load takes 15 x 0.25 = 3.75 s');
  g = gun(BELIER); g.load(); g.shot(100); g.shot(103.2);
  assert.deepStrictEqual(g.loading(), {at: 103.2, until: 118.2}, 'before the gap + 0.5 s: no cut');
  g = gun(BELIER); g.load(); g.shot(100); g.shot(108.25);
  assert.deepStrictEqual(g.loading(), {at: 108.25, until: 117.625}, 'halfway from 103.5 to 113 s: 37.5 % off, 9.375 s');
});

// ---- the plain autoloader: the same case ----------------------------------------------------------------------------------
ok('Progetto 65 (plain autoloader): one shell, 5 s of waiting (past the 2.5 s gap, short of the 10 s load) - three in; the next shot fires the next shell and starts the load over (12 s from that shot)', () => {
  const g = gun(PROGETTO);
  g.load();
  g.shot(100);
  assert.strictEqual(g.rounds(105), 3, 'three shells in at 105 s');
  assert.ok(g.may(105), 'the gap is over');
  g.shot(105);
  assert.strictEqual(g.rounds(105), 2, 'two in after the second shot');
  assert.deepStrictEqual(g.loading(), {at: 105, until: 117}, 'the load starts anew from the shot, in 12 s (two in)');
  assert.strictEqual(g.rounds(116.9), 2, 'not back before its 12 s');
  assert.strictEqual(g.rounds(117), 3, 'back at 117 s');
});

// ---- the plain drum: the same case ----------------------------------------------------------------------------------------
ok('Vz. 55 (plain drum): one shell, 5 s of waiting - one shell left; the next shot empties the drum and the whole 25 s reload runs; only then is it full', () => {
  const g = gun(VZ55);
  g.load();
  g.shot(100);
  assert.strictEqual(g.rounds(105), 1, 'one shell left at 105 s - the drum does not refill after the gap');
  assert.ok(g.may(105), 'the gap is over');
  g.shot(105);
  assert.strictEqual(g.rounds(105), 0, 'the drum is empty');
  assert.strictEqual(g.may(129.9), false, 'the whole reload holds the gun');
  assert.ok(g.may(130), 'the reload of 25 s is over at 130 s');
  g.shot(130);
  assert.strictEqual(g.rounds(130), 1, 'the shot at 130 s took a full drum: one left after it');
});

process.stdout.write(passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
