// 17.12.2026 (the user: outside the game his first opening of a battle took about a minute and nothing had recorded
// which step took it - "the logger is there in the game, why not in the web application"). web/playback/playback.js
// `report` made the opening's record only when the mod's bridge was there. Checked on its source, run from
// "function report(r)" to the end of `openingLine`: with no bridge the record is still made and kept (window.__report),
// one line names every step's seconds and the game files' read calls, it goes to the console, to localStorage
// 'bullba-openings' (newest first, 20 at most) and to the map name's tooltip; with the bridge it is sent to the mod as
// before and nothing is written by the page.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const pb = fs.readFileSync(path.join(__dirname, '..', 'web/playback/playback.js'), 'utf8');
const a = pb.indexOf('  function report(r) {'), b0 = pb.indexOf('  function openingLine(', a), b = pb.indexOf('\n  }\n', b0) + 5;
assert.ok(a > 0 && b0 > a && b > b0, 'report and openingLine found');

function page(bridge) {
  const ls = {}, sent = [], said = [], el = { title: '' };
  const sb = { BID: '123-abc', FILE: { record: { map: '05_prohorovka' } }, waited: { mod: 0 }, renderer: { getContext: () => ({}) }, window: {}, isFinite, Date, JSON, Object,
    host: { canSend: () => bridge, send: (ch, m) => { sent.push(m); return Promise.resolve(); } }, console: { info: (t) => said.push(t), warn() {} },
    localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } }, $: () => el };
  vm.runInNewContext(pb.slice(a, b) + '\nthis.report = report;', sb);
  return { sb, ls, sent, said, el };
}
// his case: the map read from the game files by the page, the battle decoded from the replay
const ready = { total: 61234, build: 520, impostors: 410, marks: { file: 800, battle: 4100, map: 58000, vehicles: 31000 },
  jsBuild: { source: 'built', from: 'packages', builtAt: 1, times: { worker: 53000 }, worker: { readPackages: 47000, readCalls: 10750, readBytes: 66.5 * 1048576, build: 5200, idbWrite: 900 } },
  battleBuild: { source: 'built', ms: 3300, times: { defs: 1400, decode: 2900 } } };

let p = page(false);
p.sb.report(ready);
ok(p.sent.length === 0, 'outside the game nothing is sent to a mod');
ok(p.sb.window.__report && p.sb.window.__report.total === 61.234, 'the record is made outside the game', p.sb.window.__report);
ok(p.said.length === 1, 'one console line');
const line = p.said[0];
['in 61.2 s', 'battle file found at 0.8 s', 'replay ready at 4.1 s', 'definitions fitted 1.4 s, decoded 2.9 s', 'map from packages', 'game files read 47.0 s in 10750 reads, 67 MB', 'built 5.2 s', 'stored 0.9 s',
  'ready at 58.0 s', 'vehicle models ready at 31.0 s', 'scene built 0.5 s', 'plant pictures 0.4 s', '05_prohorovka', '123-abc'].forEach((w) => ok(line.includes(w), 'the line says "' + w + '"', line));
const kept = JSON.parse(p.ls['bullba-openings']);
ok(kept.length === 1 && kept[0].includes('in 61.2 s') && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d /.test(kept[0]), 'kept with its date', kept);
ok(p.el.title.startsWith('This opening\n') && p.el.title.split('\n').length >= 8, 'the tooltip lists the steps', p.el.title);
for (let i = 0; i < 25; i++) p.sb.report(ready);
ok(JSON.parse(p.ls['bullba-openings']).length === 20, 'twenty openings kept at most');
// a reopen: the stored map and battle
p = page(false);
p.sb.report({ total: 1500, build: 400, impostors: 300, marks: { file: 100, battle: 300, map: 500, vehicles: 600 }, jsBuild: { source: 'IndexedDB', times: { idbRead: 120 } }, battleBuild: { source: 'IndexedDB', ms: 200 } });
ok(p.said[0].includes('map from IndexedDB ready at 0.5 s') && !p.said[0].includes('game files read'), 'a stored map: no reading named', p.said[0]);
// in the game: as before
p = page(true);
p.sb.report(ready);
ok(p.sent.length === 1 && p.sent[0].action === 'playbackReport' && p.sent[0].report.total === 61.234, 'in the game the record goes to the mod', p.sent);
ok(p.said.length === 0 && !p.ls['bullba-openings'], 'in the game the page writes no line of its own');
console.log('test_opening_record: ' + checks + ' passed, 0 failed');
