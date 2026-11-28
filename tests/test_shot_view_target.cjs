// Three wishes of the owner on build 1.37's replay viewer (28.11), on the REAL code of web/playback/shot-view.js:
// (b) Settings > Shot view target: the shot view's target model takes Replays' own three sliders - the grid lines of the
//     outer layers (viewer.js setOuterOutline: brightness, opacity) and the running gear's fill (setTrackOpacity) - in
//     applyLook, right after Hits' Grid (setOutline); without them (no such option) the lines follow Hits' Grid and the
//     fill Hits' stored Screen opacity, as in 1.37.
// (c) the jump to Bullba Hits: in 1.37 it stood before the shot bar's title, where it read as the bar's icon; it stands in
//     the row of its own under the page's top bar (option jumpRow), as tall as the bar's battle tile (jumpTile), and the
//     row is hidden when the shot has nothing to open in Hits or the shot view is left (dropJump).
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
function el(name) {
  return {name, children: [], parentNode: null, hidden: false, style: {}, classList: {list: [], add(k) { this.list.push(k); }},
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore(c, ref) { c.parentNode = this; this.children.splice(Math.max(0, this.children.indexOf(ref)), 0, c); return c; },
    remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }};
}
function jumpKit(open) {
  const top = el('sv-top'), title = el('title'); top.appendChild(title);
  const row = el('sv-jump-row'); row.hidden = true;
  const tile = Object.assign(el('replay-pick'), {getBoundingClientRect: () => ({height: 42})});
  const o = {jumpRow: row, jumpTile: tile, hits: () => open};
  const root = {BullbaRows: {openLink: () => el('link')}};
  const make = new Function('root', 'o', 'top', 'title', 'var jump = null;\n' + takeFunction(src, 'dropJump') + '\n' + takeFunction(src, 'jumpLink') +
    '\nreturn {jumpLink: jumpLink, dropJump: dropJump, jump: function () { return jump; }};');
  return Object.assign(make(root, o, top, title), {top, row});
}
ok('the jump link\'s parent is the row under the top bar, not the shot panel; as tall as the battle tile', () => {
  const k = jumpKit(() => {});
  k.jumpLink({}); k.jumpLink({});
  const link = k.jump();
  assert.ok(link && link.parentNode === k.row, 'in the row under the top bar');
  assert.strictEqual(k.row.children.length, 1, 'one link');
  assert.ok(k.top.children.indexOf(link) < 0 && k.top.children.length === 1, 'nothing in the shot bar\'s top line but its title');
  assert.strictEqual(k.row.hidden, false, 'the row shown');
  assert.strictEqual(link.style.height, '42px', 'the battle tile\'s height');
  assert.ok(link.classList.list.indexOf('view-jump') >= 0, 'Hits\' twin button look');
  k.dropJump();
  assert.ok(k.jump() === null && k.row.children.length === 0 && k.row.hidden, 'left: gone, the row hidden');
});
ok('a shot with nothing to open in Hits: no link, the row hidden', () => {
  const k = jumpKit(null);
  k.jumpLink({});
  assert.ok(k.jump() === null && k.row.hidden && k.row.children.length === 0);
});
ok('leaving the shot view drops the link (close calls dropJump)', () => {
  const close = takeFunction(src, 'close');
  assert.ok(/dropJump\(\);/.test(close));
});

// ---- (C2) -----------------------------------------------------------------------------------------------------------
ok('a shot with no hit: "No hit" on the row, "Shot: no hit" heading its tooltip, "no hit" in the shot view\'s title', () => {
  const panel = fs.readFileSync(path.join(WEB, 'playback', 'shots-panel.js'), 'utf8');
  assert.ok(/name: row\.view === 'outgoing' \? 'No hit' :/.test(takeFunction(panel, 'rowEl')));
  assert.ok(/'Shot: no hit\\n/.test(takeFunction(panel, 'words')));
  assert.ok(/S\.target == null \? 'no hit' :/.test(src));
});
process.stdout.write('test_shot_view_target: ' + passed + ' passed\n');
