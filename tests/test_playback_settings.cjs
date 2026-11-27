// The replay viewer's remembered settings, version 6 (27.11): web/playback/playback.js settingsRead, read from the page's
// own source (from "function settingsRead" up to the "end settingsRead" line). Checked: a stored unchecked "smooth camera"
// becomes Mouse smoothing 'off', a checked one 'current'; the stored vehicle brightness is dropped once (the new default
// 1.5 holds); a box of version 6 keeps both as stored; the earlier migrations still run. And the host's pointer-feed
// figures (web/host.js feedGaps, read the same way): the intervals of 25 ms and longer, 33 ms and longer, of how many.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
function cut(file, from, to) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a > 0 && b > a, from + ' found in ' + file);
  return src.slice(a, b);
}
const box = {};
vm.runInNewContext(cut('web/playback/playback.js', '  function settingsRead', '  // end settingsRead') + '\nthis.settingsRead = settingsRead;', box);
const read = box.settingsRead;

const v5 = (values) => read({ v: 5, values: Object.assign({ 'sel-relief': 'game', 'rng-vbright': '1' }, values) });
let r = v5({ 'sw-smooth-cam': false });
ok(r['mouse-smoothing'] === 'off' && !('sw-smooth-cam' in r), 'an unchecked smooth camera becomes off', r);
r = v5({ 'sw-smooth-cam': true });
ok(r['mouse-smoothing'] === 'current' && !('sw-smooth-cam' in r), 'a checked smooth camera becomes current', r);
ok(!('rng-vbright' in r) && r['sel-relief'] === 'game', 'the stored brightness dropped once, the rest kept', r);
r = v5({});
ok(!('mouse-smoothing' in r) && !('rng-vbright' in r), 'no smooth camera stored: the select keeps its default', r);
r = read({ v: 6, values: { 'mouse-smoothing': '33', 'rng-vbright': '0.8' } });
ok(r['mouse-smoothing'] === '33' && r['rng-vbright'] === '0.8', 'a box of version 6 keeps both as stored', r);
r = read({ v: 3, values: { 'sw-sky': true, 'rng-light': '0.5', 'rng-panel-a': '1', 'sw-smooth-cam': false } });
ok(!('sw-sky' in r) && !('rng-light' in r) && !('rng-panel-a' in r) && r['mouse-smoothing'] === 'off', 'the earlier migrations still run', r);
ok(read(null) === null && read({ v: 5 }) === null, 'no box, no values');
const stored = { v: 5, values: { 'sw-smooth-cam': false } }; read(stored);
ok(stored.values['sw-smooth-cam'] === false, 'the parsed box itself is not changed');

const hb = {};
vm.runInNewContext('function r1(x){return Math.round(x*10)/10;}\n' + cut('web/host.js', '  function feedGaps', '  host.feedGaps') + '\nthis.feedGaps = feedGaps;', hb);
const g = hb.feedGaps([16, 16.5, 17, 18, 24.9, 25, 30, 33, 61.04]);
ok(g.n === 9 && g.over25 === 4 && g.over33 === 2 && g.longest === 61, 'the feed\'s gaps: 25+ and 33+ of how many, the longest', g);
ok(hb.feedGaps([]) === null, 'no intervals: nothing to say');
console.log('test_playback_settings: ' + checks + ' checks passed');
