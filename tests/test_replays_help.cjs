// Bullba Replays' help and hover (29.11.2026 after 1.44, the user), on the real web/playback.html, web/playback/playback.js
// and web/tooltips.js:
// (1) the "?" of the top line (#help-replays) lists itself alone: ONE short key to the help mode, then the scene's
//     controls - each line a control the input code really has; no list of the top line's elements;
// (2) the controls hint that stood under Settings (#help) is gone - its content lives in (1);
// (3) the help's bubble follows the panel opacity (--tip-bg = the page's --tile, which wears --panel-s);
// (4) the delayed hover shows a bubble only over what is not clickable, and a dot that lists itself shows its words
//     whole - the third run of tests/page/tooltips_dom.cjs (a stub DOM, no browser), run from here so the standard
//     check covers it.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), cp = require('child_process');
const WEB = path.join(__dirname, '..', 'web');
const HTML = fs.readFileSync(path.join(WEB, 'playback.html'), 'utf8'), JS = fs.readFileSync(path.join(WEB, 'playback', 'playback.js'), 'utf8');
const SV = fs.readFileSync(path.join(WEB, 'playback', 'shot-view.js'), 'utf8');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const unent = (s) => s.replace(/&#10;/g, '\n').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');

// (1) the help's words
// BACKLOG 171: the dot is the shared top line's (web/topline.js, #bb-tl-help); this page gives its words (#tl-parts
// data-help-title -> buildTopLine helpTitle)
const TLJS = fs.readFileSync(path.join(WEB, 'topline.js'), 'utf8');
const dot = /<div id="tl-parts"[^>]*\sdata-help-title="([^"]*)"/.exec(HTML);
ok(!!dot && /helpTitle: parts\.getAttribute\('data-help-title'\)/.test(JS) && /'bb-tl-help'/.test(TLJS), 'the help dot is on the top line');
ok(/setAttribute\('data-help-for', 'bb-tl-help'\)/.test(TLJS), 'it lists itself alone: no per-element list');
const words = unent(dot[1]), lines = words.split('\n');
ok(lines[0] === 'Help mode' && /^Click an element to get its help\./.test(lines[1]), 'one short key to the help mode', lines.slice(0, 2));
const at = lines.indexOf('Scene controls');
ok(at > 2 && lines[at - 1] === '', 'a field of its own: the scene controls, after a gap', at);
const controls = lines.slice(at + 1);
ok(controls.length >= 8 && controls.every((l) => /^• [^:]+: \S/.test(l)), 'one line per action, the key or gesture first', controls);
ok(!/surroundings|foliage|tint|retention/i.test(words), 'no element of the top line described one by one');
// every line is something the page does (read from its input code)
const has = (re, src) => re.test(src || JS);
const facts = [
  [/^• Click a vehicle: follow it$/, () => has(/var r = pickVehicle\(e\.clientX, e\.clientY\);/) && has(/followFromList\(r\);/)],
  [/^• Click the ground: turn the camera onto that point$/, () => has(/if \(!r\) \{ focusPoint\(e\.clientX, e\.clientY\); return; \}/)],
  [/^• Drag: orbit the camera$/, () => has(/if \(drag\.b === 0\) \{\s*var p0 = camGoal\.pitch; camGoal\.yaw -= dx \* 0\.005;/)],
  [/^• Right drag or Shift \+ drag: pan \(stops following\)$/, () => has(/b: e\.button === 0 && e\.shiftKey \? 2 : e\.button/) && has(/setFollow\(null\); var s = Math\.max\(camGoal\.dist, PAN\.floor\)/)],
  [/^• Wheel: zoom$/, () => has(/addEventListener\('wheel', function \(e\) \{ e\.preventDefault\(\); zoomBy\(/)],
  [/^• W A S D: move the camera$/, () => has(/var CAMERA_KEYS = \{ KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, KeyR: 1, KeyF: 1 \};/)],
  [/^• R \/ F: raise \/ lower the camera$/, () => has(/camGoal\.ty \+= \(keys\.KeyR \? 1 : -1\)/)],
  [/^• Space: play \/ pause$/, () => has(/if \(e\.code === 'Space'\) \{ togglePlay\(\);/)],
  [/^• Click a team tile: follow its vehicle; again: stop$/, () => has(/tile\.onclick = function \(\) \{ followFromList\(follow === r \? null : r\); \};/)],
  [/^• Double-click a vehicle or a team tile: first person from its gun; Esc leaves it$/, () => has(/addEventListener\('dblclick', function \(e\) \{\s*var r = pickVehicle\(e\.clientX, e\.clientY\);/) && has(/if \(row\) fpEnter\(row\.r\);/)
    && has(/if \(e\.key !== 'Escape' \|\| !fp \|\| modePending\) return;/)],
  [/^• Click a tile's crosshair: its shots list, and follow it$/, () => has(/BullbaShotsPanel\.button\(function \(\) \{ shotsPanel\(\)\.toggle\(r\.v\.id, box, side\); followFromList\(r\); \}\)/)],
  [/^• Click a shot chip or a shots list row: its shot view; Esc leaves it$/, () => has(/b\.onclick = function \(e\) \{ e\.stopPropagation\(\); playRow\(b\._chip\.row\); \};/) && has(/pick: function \(row, j\) \{ playRow\(row, j\); \}/)
    && has(/if \(e\.key === 'Escape' && S\.row\) \{ close\(\);/, SV)],
  [/^• Wheel or arrows over a slider: one step$/, () => has(/BullbaSliderWheel\.install\(/)]
];
controls.forEach((l) => {
  const f = facts.filter((x) => x[0].test(l))[0];
  ok(!!f, 'a known control: ' + l);
  ok(f[1](), 'the page does it: ' + l);
});
ok(!/Arrow|arrows: move/i.test(controls.filter((l) => !/slider/.test(l)).join('\n')) && !/ArrowLeft|ArrowUp/.test(/var CAMERA_KEYS[^\n]*/.exec(JS)[0]), 'the arrows are not named as camera keys (they are not)');

// (2) the old hint line is gone
ok(!/<div id="help">/.test(HTML) && !/#help \{/.test(HTML) && !/drag: orbit/.test(HTML), 'the hint line under Settings removed with its style');

// (3) the bubble follows the panel opacity
// 21.12: the tile layer has its own strength (tile shading); the bubble is a panel of its own - the tile colour at the
// panel opacity, written out
ok(/--tile:rgba\(23,35,48,var\(--tile-s\)\); --tip-bg:rgba\(23,35,48,var\(--panel-s\)\);/.test(HTML), 'the help bubble wears the tile colour at the panel opacity');
ok(/background:var\(--tip-bg,#172330\)/.test(fs.readFileSync(path.join(WEB, 'tooltips.js'), 'utf8')), 'tooltips.js takes the page\'s --tip-bg, solid without one (Hits)');

// (4) the hover run of the tooltips' stub DOM test
const run = cp.spawnSync(process.execPath, [path.join(__dirname, 'page', 'tooltips_dom.cjs')], { env: Object.assign({}, process.env, { BULLBA_TIPS_HOVER: '1' }), encoding: 'utf8' });
const out = String(run.stdout || '').split('\n').filter((l) => /^(ok {3}|FAIL )tooltips/.test(l));
ok(run.status === 0 && out.length >= 20 && out.every((l) => /^ok/.test(l)), 'tooltips_dom hover run: green', out.filter((l) => !/^ok/.test(l)).concat([String(run.stderr || '').slice(0, 300)]));
checks += out.length;
console.log('test_replays_help: ' + checks + ' checks passed');
