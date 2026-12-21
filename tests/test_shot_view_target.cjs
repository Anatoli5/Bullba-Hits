// Three wishes of the owner on build 1.37's replay viewer (28.11), on the REAL code of web/playback/shot-view.js:
// (b) Settings > Shot view target: the shot view's target model takes Replays' own three sliders - the grid lines of the
//     outer layers (viewer.js setOuterOutline: brightness, opacity) and the running gear's fill (setTrackOpacity) - in
//     applyLook, right after Hits' Grid (setOutline); without them (no such option) the lines follow Hits' Grid and the
//     fill Hits' stored Screen opacity, as in 1.37.
// (c) the jump to Bullba Hits: in 1.37 before the shot bar's title, 28.11 in a row under the page's top bar; removed 29.11
//     after 1.41 (the link is on the shooter's team tile).
// (C2) the shots panel's row of a shot that hit nothing says "No hit" (1.37: "No hit in the replay"), the shot view's
//     title "no hit".
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const src = fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8');
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }

// ---- (b) ------------------------------------------------------------------------------------------------------------
const sandbox = {window: {}};
vm.runInNewContext(src, sandbox);
const SV = sandbox.window.BullbaShotView;
function viewer() {
  const calls = [];
  return {calls, v: new Proxy({}, {get: (t, k) => (...a) => { calls.push([k, ...a]); }})};
}
const HITS = {'soft-lighting': true, 'light-strength': '200', 'outline-brightness': '15', 'outline-opacity': '6', wireframe: true, 'track-opacity': '20',
  'impact-opacity': '100', 'impact-color': '#258cff', 'bounce-mode': 'always', 'ricochet-tint-on': true, 'ricochet-tint': '50', 'ricochet-dots-on': true,
  'ricochet-dots': '3', 'part-edges': 'on', 'zone-outline': 'off', 'heatmap-quality': 'auto'};
function applyLook(o) {
  const make = new Function('root', 'o', 'hitsLook', 'num', 'ownLook', takeFunction(src, 'applyLook') + '\nreturn applyLook;');
  return make({}, o, () => Object.assign({}, HITS), (s, d) => { const n = Number(s); return isFinite(n) ? n : d; }, SV.ownLook);
}
const call = (calls, k) => calls.filter((c) => c[0] === k);
ok('the shot view applies the three sliders: setOuterOutline gets the lines\' brightness and opacity, setTrackOpacity the fill', () => {
  const {calls, v} = viewer();
  applyLook({ownLook: () => ({lineBrightness: '62', lineOpacity: '80', trackOpacity: '45'})})(v);
  assert.deepStrictEqual(call(calls, 'setOuterOutline'), [['setOuterOutline', .62, .8]]);
  assert.deepStrictEqual(call(calls, 'setTrackOpacity'), [['setTrackOpacity', .45]], 'once, the slider\'s value, not Hits\' 20');
  assert.deepStrictEqual(call(calls, 'setOutline'), [['setOutline', .15, .06]], 'the armour\'s lines keep Hits\' Grid');
  const at = (k) => calls.findIndex((c) => c[0] === k);
  assert.ok(at('setOutline') < at('setOuterOutline') && at('wireframe') < at('setOuterOutline'), 'after Hits\' Grid');
});
ok('without the sliders the lines follow Hits\' Grid and the fill Hits\' Screen opacity (1.37)', () => {
  const {calls, v} = viewer();
  applyLook({})(v);
  assert.deepStrictEqual(call(calls, 'setOuterOutline'), [['setOuterOutline', null]]);
  assert.deepStrictEqual(call(calls, 'setTrackOpacity'), [['setTrackOpacity', .2]]);
});
ok('a live move reaches the open model through the same ownLook', () => {
  const {calls, v} = viewer();
  SV.ownLook(v, {lineBrightness: '40', lineOpacity: '50', trackOpacity: '20'}, HITS);
  assert.deepStrictEqual(calls, [['setOuterOutline', .4, .5], ['setTrackOpacity', .2]]);
  assert.ok(/relook: function \(\) \{ if \(S\.row && S\.viewer && S\.mode === 'hits'\) ownLook\(S\.viewer, o\.ownLook/.test(src), 'the view\'s relook calls it on the open shot');
});

// ---- (c) ------------------------------------------------------------------------------------------------------------
// 29.11 after 1.41 (the user): the jump to Bullba Hits under the top bar is removed - its backing matched nothing and the
// battle menu drew over it. 29.11 after 1.42 (the user): the open shot's ONE way to Hits is a button in the view's control
// part (shot-view.js hitsSlot, o.hitsLink; tests/test_team_marks.cjs), not the old jump.
ok('the shot view carries no jump under the top bar (jumpLink, dropJump, its options gone); its one Hits button in the control part', () => {
  assert.ok(!/function jumpLink|function dropJump|o\.jumpRow|o\.jumpTile|o\.hits\(/.test(src));
  assert.ok(!/dropJump\(\);/.test(takeFunction(src, 'close')));
  assert.ok(/o\.hitsLink\(row\)/.test(src) && /top\.appendChild\(hitsSlot\)/.test(src));
});

// ---- (C2) -----------------------------------------------------------------------------------------------------------
// 29.11 after 1.42 (the user): the row holds no vehicle tile, so no "No hit" name on it - its figure is the result's "not
// known" glyph (hit-rows.js resultIcon for a shot with no hit), its tooltip says it
ok('a shot with no hit: "Shot: no hit" heading the row\'s tooltip, "no hit" in the shot view\'s title', () => {
  const panel = fs.readFileSync(path.join(WEB, 'playback', 'shots-panel.js'), 'utf8');
  assert.ok(/R\.hitRow\(shown, row\.view, null, \{ tile: false,/.test(takeFunction(panel, 'rowEl')));
  assert.ok(/'Shot: no hit\\n/.test(takeFunction(panel, 'words')));
  // 21.12 (BACKLOG 165): the title is titleText's; a miss shown with the vehicle aimed at still reads "no hit"
  assert.ok(/S\.target == null \|\| S\.aimed != null \? 'no hit' :/.test(takeFunction(src, 'titleText')));
});
process.stdout.write('test_shot_view_target: ' + passed + ' passed\n');
