// 18.12.2026 (brief 2026-12-18 section 5; the owner: nothing removed by default - a mode the game update removed is
// offered in Replays' Settings > Replays, its files go to the mod's recycle folder only at the player's word, at any later
// time; kept-forever replays only with their tick; the player's own replays listed, never moved; outside the game shown
// only). web/replay-limit.js review / marked / paintReview on data/replays.js view.review fixtures, as the mod's
// mode_retirement.pending writes them.
'use strict';
const path = require('path'), assert = require('assert');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const RL = require(path.join(__dirname, '..', 'web', 'replay-limit.js'));

const MB = 1e6;
function group(status, extra) {
  return Object.assign({ transition: 'a>b', key: '111', name: 'Fort Rush', status, mark: status !== 'kept' && status !== 'done',
    counts: { replays: 22, battles: 28, maps: 2, starred: 0, own: 0 }, bytes: { replays: 78.3 * MB, battles: 259.7 * MB, maps: 0, starred: 0 },
    own: [], failed: [], moved: null, geometries: ['fort_map'] }, extra || {});
}
const view = (...g) => ({ enabled: true, limit: 100, battles: {}, removed: [], streams: [], review: g });
const one = (g, asked, live) => RL.review(view(g), asked || {}, live !== false)[0];

// nothing offered: no rows, no mark
ok(RL.review(null, {}, true).length === 0 && RL.review({ battles: {} }, {}, true).length === 0, 'no review: no rows');
ok(!RL.marked(null) && !RL.marked(view()), 'no review: no mark');

// new (pending): the question - the measured size, the recycle folder, Move / Keep all; marked
let r = one(group('pending'));
ok(r.state === 'pending' && r.mark, 'pending is marked', r);
ok(r.head === 'Fort Rush: removed by the game update', 'pending head', r.head);
ok(r.size === '22 replays, 28 battles’ data, 2 prepared maps · 338 MB', 'pending size: counts and measured MB', r.size);
ok(/recycle folder; disk space is freed when you empty it/.test(r.note), 'the recycle note before the move', r.note);
ok(r.actions.map((a) => a.answer).join() === 'move,keep' && r.actions.every((a) => !a.off), 'pending: move and keep, live');
ok(r.actions[0].tip[0] === 'Move to recycle' && r.actions[0].tip.length >= 3, 'tooltip: title, sentence, points', r.actions[0].tip);
ok(r.tick === null && r.own === null && r.failed === null, 'no starred, no own, no failed');
ok(RL.marked(view(group('pending'))), 'pending marks the top line');

// later = not answering: a press of nothing leaves it pending and marked; a 'later' press is not a state of its own
r = one(group('pending'), { 'a>b|111': { answer: 'later', at: Date.now() } });
ok(r.state === 'pending' && r.mark, 'later stays pending, marked', r.state);

// kept: no mark, still offered - Move only
r = one(group('kept'));
ok(r.state === 'kept' && !r.mark && r.actions.map((a) => a.answer).join() === 'move', 'kept: unmarked, move still offered', r);
ok(/kept at your word/.test(r.head), 'kept head', r.head);
ok(!RL.marked(view(group('kept'))), 'kept does not mark the top line');

// starred: their own tick with count and size, only while a move can be asked
r = one(group('pending', { counts: { replays: 22, battles: 28, maps: 2, starred: 3, own: 0 }, bytes: { replays: 78.3 * MB, battles: 259.7 * MB, maps: 0, starred: 12.4 * MB } }));
ok(r.tick && r.tick.n === 3 && r.tick.label === 'also 3 replays kept forever (★), 12 MB', 'starred tick', r.tick);
ok(r.size.endsWith('· 338 MB'), 'the starred bytes are not in the size without the tick', r.size);
ok(one(group('moving', { counts: { starred: 3 } })).tick === null, 'no tick while moving');

// own files: listed only (names, at most five), never among the actions
r = one(group('pending', { counts: { replays: 1, battles: 1, maps: 0, starred: 0, own: 7 }, own: ['my_fort.wotreplay', 'sub/x.wotreplay', 'b.wotreplay', 'c.wotreplay', 'd.wotreplay', 'e.wotreplay', 'f.wotreplay'] }));
ok(r.own === 'Your own replays, never moved: my_fort.wotreplay, x.wotreplay, b.wotreplay, c.wotreplay, d.wotreplay and 2 more', 'own listed', r.own);

// moving: no buttons; an answer shows at once until the file agrees
r = one(group('moving'));
ok(r.state === 'moving' && r.actions.length === 0 && r.mark, 'moving: no buttons, marked', r);
r = one(group('pending'), { 'a>b|111': { answer: 'move', at: Date.now() } });
ok(r.state === 'moving' && r.actions.length === 0, 'a move press shows moving at once', r.state);
r = one(group('pending'), { 'a>b|111': { answer: 'keep', at: Date.now() } });
ok(r.state === 'kept' && !r.mark, 'a keep press shows kept at once', r);
r = one(group('pending'), { 'a>b|111': { answer: 'move', at: Date.now() - RL.WAIT - 1 } });
ok(r.state === 'pending', 'an unconfirmed press gives way to the file after WAIT', r.state);

// partial: the files left, by name, and Try again (a move of those alone)
r = one(group('partial', { failed: ['C:/Games/WoT/replays/bh_20241124_1200_tank_fort.wotreplay'], moved: { files: 41, bytes: 330 * MB } }));
ok(r.head === 'Fort Rush: 1 file not moved' && r.size === 'Moved: 41 files, 330 MB', 'partial head and moved', r);
ok(r.failed === 'Still in place (in use, or refused): bh_20241124_1200_tank_fort.wotreplay', 'failed listed by name', r.failed);
ok(r.actions.length === 1 && r.actions[0].answer === 'move' && r.actions[0].label === 'Try again', 'partial: Try again', r.actions);
ok(r.mark, 'partial stays marked');

// moved (done): the last word, no buttons, no mark
r = one(group('done', { moved: { files: 52, bytes: 338.1 * MB } }));
ok(r.state === 'done' && !r.mark && r.actions.length === 0 && r.size === '52 files · 338 MB', 'done: moved, nothing to press', r);
ok(/empty the mod’s recycle folder/.test(r.note), 'done: the disk freed when emptied', r.note);

// outside the game: shown only - every button off, its tooltip and the row say the clean-up is done in the game
r = one(group('pending', { counts: { replays: 22, battles: 28, maps: 2, starred: 1, own: 0 } }), {}, false);
ok(r.actions.length === 2 && r.actions.every((a) => a.off), 'outside the game: buttons off', r.actions);
ok(r.here === 'Here: shown only; the clean-up is done in the game', 'outside the game: the row says so', r.here);
ok(r.actions.every((a) => a.tip[a.tip.length - 1] === r.here), 'outside the game: each tooltip says so');

// sizes: under 1 MB, nothing
ok(RL.mb(0) === '0 MB' && RL.mb(4000) === '< 1 MB' && RL.mb(1.6 * MB) === '2 MB', 'MB words');

// paintReview on a minimal DOM: the rows, the read-only buttons, the answer sent with the tick
function fakeDoc() {
  function E(tag) {
    return { tag, className: '', textContent: '', title: '', hidden: false, disabled: false, checked: false, type: '', children: [], attrs: {},
      appendChild(c) { this.children.push(c); return c; }, replaceChildren() { this.children = []; }, setAttribute(k, v) { this.attrs[k] = v; } };
  }
  const doc = { createElement: E, createTextNode: (t) => ({ tag: '#text', textContent: t, children: [] }) };
  const box = E('div'); box.ownerDocument = doc; return box;
}
function all(n, out) { out = out || []; out.push(n); (n.children || []).forEach((c) => all(c, out)); return out; }
let box = fakeDoc();
RL.paintReview(box, view(), true, '• ', {}, () => {});
ok(box.hidden && box.children.length === 0, 'paint: nothing offered, the block hidden');
const sent = [];
box = fakeDoc();
RL.paintReview(box, view(group('pending', { counts: { replays: 22, battles: 28, maps: 2, starred: 2, own: 0 } })), true, '• ', {}, (a, id) => sent.push([a, id]));
let nodes = all(box), buttons = nodes.filter((n) => n.tag === 'button'), tick = nodes.filter((n) => n.tag === 'input')[0];
ok(!box.hidden && box.children[0].textContent === 'Removed game modes', 'paint: the title row');
ok(buttons.map((b) => b.textContent).join('|') === 'Move to recycle|Keep all' && buttons.every((b) => !b.disabled), 'paint: the buttons, live');
ok(buttons[0].title.split('\n')[2].startsWith('• '), 'paint: the tooltip points take the page mark', buttons[0].title);
tick.checked = true; buttons[0].onclick();
ok(sent.length === 1 && JSON.stringify(sent[0]) === JSON.stringify([{ transition: 'a>b', group: '111', answer: 'move', includeKept: true }, 'a>b|111']), 'paint: the answer with the tick', sent);
box = fakeDoc();
RL.paintReview(box, view(group('pending', { counts: { starred: 1 } })), false, '- ', {}, () => sent.push('no'));
nodes = all(box);
ok(nodes.filter((n) => n.tag === 'button').every((b) => b.disabled) && nodes.filter((n) => n.tag === 'input').every((i) => i.disabled), 'paint: outside the game every control off');

console.log('test_replay_review: ' + checks + ' checks passed');
