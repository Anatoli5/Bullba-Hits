// The marker over a vehicle in the replay viewer (27.11, the owner: the HP number on the HP bar, the classic way):
// web/playback/playback.js markerLayout, read from the page's own source (from "function markerLayout" up to the
// "end markerLayout" line). In the marker's px at a 720 px tall view. Checked: the number's box (its font's em box, as
// wide as five digits) lies inside the bar's box; the bar is thick enough for the number; the name's line sits above
// the bar and the nickname's above the name's; the marker's whole height grew from 20 by at most 3 px.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
const a = src.indexOf('  function markerLayout'), b = src.indexOf('  // end markerLayout', a);
assert.ok(a > 0 && b > a, 'markerLayout found in playback.js');
const box = {};
vm.runInNewContext(src.slice(a, b) + '\nthis.markerLayout = markerLayout;', box);
const W = 104, L = box.markerLayout(W), bar = L.bar, num = L.num;
const OLD_H = 20, DIGIT = 0.62;   // the marker's height before; a digit's width against the font size (system-ui, about)
ok(/MARKER_W = 104, MARKER_H = markerLayout\(MARKER_W\)\.h/.test(src), 'the marker\'s height is the layout\'s');
ok(L.h >= bar.y + bar.h && L.h - OLD_H <= 3 && L.h > OLD_H, 'the whole height: a few px more than before', { h: L.h, old: OLD_H });
ok(bar.h >= num.size && bar.h <= 2 * num.size, 'the bar is thick enough to carry the number', { bar: bar.h, font: num.size });
ok(Math.abs(bar.x + bar.w / 2 - W / 2) < 1e-9 && Math.abs(num.x - W / 2) < 1e-9, 'bar and number centred');
const nw = 5 * DIGIT * num.size, nb = { x0: num.x - nw / 2, x1: num.x + nw / 2, y0: num.y - num.size / 2, y1: num.y + num.size / 2 };
ok(nb.x0 >= bar.x && nb.x1 <= bar.x + bar.w && nb.y0 >= bar.y && nb.y1 <= bar.y + bar.h, 'the number\'s box lies inside the bar\'s box', { nb, bar });
ok(L.name.y + L.name.size / 2 <= bar.y, 'the name\'s line ends above the bar', { name: L.name, bar });
ok(L.nick.y + L.nick.size / 2 <= L.name.y - L.name.size / 2 + 0.5 && L.nick.y - L.nick.size / 2 >= 0, 'the nickname on top, inside the marker', L.nick);
ok(bar.y + bar.h <= L.h, 'the bar inside the marker');
// the number is drawn on the bar, no more in the name's line
const draw = src.slice(src.indexOf('  function drawMarker'), src.indexOf('  function buildMode'));
ok(/line\(fit\(tileOf\(r\)\.name \|\| '', W - 4 \* k\), L\.name\.y \* k, col\.name\)/.test(draw), 'the name\'s line holds the name alone');
// 29.11 (the user on 1.40): the nickname a little stronger than the number - the same light grey, each its own alpha
const grey = (n) => (new RegExp('(?:var |, )' + n +" = 'rgba\\(225,228,232,([\\d.]+)\\)'").exec(src) || [])[1];
ok(/L\.num\.y \* k, MARKER_NUM\)/.test(draw) && /L\.nick\.y \* k, MARKER_NICK\)/.test(draw) && grey('MARKER_NUM') === '.72' && +grey('MARKER_NICK') > 0.72,
  'the number in the nickname\'s light grey at the bar\'s middle; the nickname a little stronger');
// 22.12 (the user: whose wreck it is): over a wreck the player and the vehicle, quieter, with no HP bar and no number; the
// mark stays on when the vehicle dies
{
  const drawn = (dead) => {
    const calls = [], ctx = { globalAlpha: 1, clearRect() {}, strokeText() {}, measureText: () => ({ width: 1 }), fillText(t) { calls.push([t, ctx.globalAlpha]); }, fillRect() { calls.push(['rect', ctx.globalAlpha]); } };
    const g = { MARKER_W: 104, MARKER_PX: 3, MARKER_COL: { enemy: { name: 'n', bar: 'b' } }, MARKER_NICK: 'k', MARKER_NUM: 'u', markerLayout: box.markerLayout, tileOf: () => ({ name: 'Tank' }), maxHp: () => 100, cssColour: () => '.55' };
    vm.runInNewContext(draw + '\nthis.drawMarker = drawMarker;', g);
    g.drawMarker({ canvas: { width: 1, height: 1, getContext: () => ctx }, role: 'enemy', dead, v: { player: 'Nick' } }, dead ? 0 : 50);
    return calls;
  };
  ok(JSON.stringify(drawn(true)) === JSON.stringify([['Nick', 0.55], ['Tank', 0.55]]), 'a wreck: the two names alone, quieter', drawn(true));
  ok(drawn(false).length === 5 && drawn(false).every((c) => c[1] === 1), 'alive: as before', drawn(false));
  ok(!/bar\.visible = [^;]*r\.dead/.test(src), 'no place hides the mark of a dead vehicle');
}
console.log('test_marker_layout: ' + checks + ' checks passed');
