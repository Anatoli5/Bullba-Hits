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
const a = pb.indexOf('  var SETTLE_EVERY'), b0 = pb.indexOf('  function openingLine(', a), b = pb.indexOf('\n  }\n', b0) + 5;
assert.ok(a > 0 && b0 > a && b > b0, 'report and openingLine found');

const timers = [];
function tick() { const t = timers.splice(0); t.forEach((f) => f()); return t.length; }
function page(bridge, opened) {
  const ls = {}, sent = [], said = [], el = { title: '' };
  const sb = { setTimeout: (fn) => { timers.push(fn); }, MAPV: opened || null, BID: opened ? '' : '123-abc', FILE: opened ? null : { record: { map: '05_prohorovka' } }, waited: { mod: 0 }, renderer: { getContext: () => ({}) }, window: {}, isFinite, Date, JSON, Object,
    host: { canSend: () => bridge, send: (ch, m) => { sent.push(m); return Promise.resolve(); } }, console: { info: (t) => said.push(t), warn() {} },
    localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } }, $: () => el };
  vm.runInNewContext(pb.slice(a, b) + '\nthis.report = report; this.flushOpening = flushOpening;', sb);
  return { sb, ls, sent, said, el };
}
// his case: the map read from the game files by the page, the battle decoded from the replay
const ready = { total: 61234, build: 520, impostors: 410, marks: { file: 800, battle: 4100, map: 58000, vehicles: 31000 },
  jsBuild: { source: 'built', from: 'packages', builtAt: 1, times: { worker: 53000 }, worker: { readPackages: 47000, readCalls: 10750, readBytes: 66.5 * 1048576, build: 5200, idbWrite: 900 } },
  battleBuild: { source: 'built', ms: 3300, times: { decodes: 4, trials: 4, decode: 2900 } } };

let p = page(false);
p.sb.report(ready);
ok(p.sent.length === 0, 'outside the game nothing is sent to a mod');
ok(p.sb.window.__report && p.sb.window.__report.total === 61.234, 'the record is made outside the game', p.sb.window.__report);
ok(p.said.length === 1, 'one console line');
const line = p.said[0];
['in 61.2 s', 'battle file found at 0.8 s', 'replay ready at 4.1 s', 'definitions tried among 4, replay decoded 4 times in 2.9 s', 'map from packages', 'game files read 47.0 s in 10750 reads, 67 MB', 'built 5.2 s', 'stored 0.9 s',
  'ready at 58.0 s', 'vehicle models ready at 31.0 s', 'scene built 0.5 s', 'plant pictures 0.4 s', '05_prohorovka', '123-abc'].forEach((w) => ok(line.includes(w), 'the line says "' + w + '"', line));
const kept = JSON.parse(p.ls['bullba-openings']);
ok(kept.length === 1 && kept[0].includes('in 61.2 s') && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d /.test(kept[0]), 'kept with its date', kept);
ok(p.el.title.startsWith('This opening\n') && p.el.title.split('\n').length >= 8, 'the tooltip lists the steps', p.el.title);
for (let i = 0; i < 25; i++) p.sb.report(ready);
ok(JSON.parse(p.ls['bullba-openings']).length === 20, 'twenty openings kept at most');
// a reopen: the stored map and battle
p = page(false);
p.sb.report({ total: 1500, build: 400, impostors: 300, marks: { file: 100, battle: 300, map: 500, vehicles: 600 }, jsBuild: { source: 'IndexedDB', times: { idbRead: 120 } }, battleBuild: { source: 'IndexedDB', ms: 200 } });
ok(p.said[0].includes('map from IndexedDB (read in 0.1 s) ready at 0.5 s') && !p.said[0].includes('game files read'), 'a stored map: no reading named', p.said[0]);
// 18.12 (BACKLOG 189): the list's stages and the game folder's actual reads by purpose, moments told apart from durations
p = page(false);
p.sb.report(Object.assign({}, ready, { marks: Object.assign({ lookup: 450 }, ready.marks),
  stages: { permission: 2300, asked: true, list: { enumerateMs: 40, listed: 108, reused: 103, renamed: 1, fresh: 4, unreadable: 0, tilesKnownMs: 90, freshMs: 210 } },
  reads: { listing: { lists: 1, entries: 109, lookups: 0, metas: 108, reads: 0, bytes: 0 }, header: { lists: 0, entries: 0, lookups: 0, metas: 0, reads: 16, bytes: 262144 },
    playback: { lists: 0, entries: 0, lookups: 0, metas: 1, reads: 1, bytes: 3 * 1048576 } } }));
const l2 = p.said[0];
['folder permission waited 2.3 s (the player was asked)', 'replays folder listed in 0.0 s (108 files)', 'tiles 103 kept + 1 renamed + 4 read fresh took 0.3 s',
  'selected file found at 0.5 s', 'battle file found at 0.8 s', 'game folder reads by purpose: header 16 reads 0.25 MB; listing 1 listings of 109 entries, 108 file metadata; playback 1 file metadata, 1 reads 3.00 MB']
  .forEach((w) => ok(l2.includes(w), 'the line says "' + w + '"', l2));
ok(/'at X s' is a moment/.test(pb) && p.el.title.includes('\n• tiles 103') && p.el.title.includes('\n• game folder reads'), 'the tooltip has the list\'s steps and the reads on their own lines', p.el.title);
// 18.12 (BACKLOG 189, wave 2): the decode with its definitions kept, the hit points placed again, the vehicles stored and
// late, the map worker's package reads as actual calls and bytes (apart from the logical ones), the store's place
p = page(false);
p.sb.report(Object.assign({}, ready, { marks: Object.assign({ refreshed: true }, ready.marks),
  battleBuild: { source: 'IndexedDB', ms: 40, refreshMs: 350, times: { decodes: 1, trials: 1, decode: 700, fitKept: true } },
  stages: { vehicles: { wanted: 12, stored: 9, late: 3, lateMs: 4200, lateAt: 36000 } },
  jsBuild: Object.assign({}, ready.jsBuild, { worker: Object.assign({}, ready.jsBuild.worker, { packageIndex: 1200, pkIndexKept: 120, pkIndexParsed: 3,
    pkStatCalls: 124, pkDirCalls: 3, pkDirBytes: 2 * 1048576, pkMemberCalls: 900, pkMemberBytes: 40 * 1048576, pkRequests: 950, pkCacheHits: 50, readTerrain: 9000, readWarm: 300 }) }) }));
const l3 = p.said[0];
['definitions kept from an earlier opening, replay decoded 1 time in 0.7 s', 'its hit points placed again in 0.3 s', '(9 of 12 from the game files stored, 3 read late in 4.2 s, done at 36.0 s)',
  'game files read 47.0 s in 10750 reads, 67 MB', '; map worker package reads: package index took 1.2 s, index packages kept 120, parsed 3, stat calls 124, directory reads 3, directory bytes 2.00 MB, member reads 900, member bytes 40.00 MB, requests 950, cache hits 50, terrain read took 9.0 s, warm reads took 0.3 s']
  .forEach((w) => ok(l3.includes(w), 'the line says "' + w + '"', l3));
ok(p.el.title.includes('\n• map worker package reads'), 'the package reads on their own tooltip line', p.el.title);
// 18.12 (the shared map store): its part in plain words; a publication that settles after the opening - the record waits
// and is made once (one console line, one kept entry, one report to the mod)
const withStore = (S, extra) => Object.assign({}, ready, { jsBuild: Object.assign({}, ready.jsBuild, { times: Object.assign({ storeLook: 30 }, extra || {}), worker: Object.assign({}, ready.jsBuild.worker, { store: S }) }) });
p = page(false);
p.sb.report(Object.assign(withStore({ hit: true, miss: null, how: 'signature', by: 'browser', products: 7, packs: 2, readMs: 640, publish: 'there' }), { jsBuild: { source: 'store', times: { storeLook: 30, storeRead: 700 }, worker: { store: { hit: true, miss: null, how: 'signature', by: 'browser', products: 7, packs: 2, readMs: 640, publish: 'there', settled: true } } } }));
ok(p.said.length === 1 && p.said[0].includes('map from store') && p.said[0].includes('; map store: map from the store (7 products in 2 packs, read in 0.6 s, fresh by signature, saved by browser), not published: already in the store'), 'a store hit in words', p.said);
const S = { hit: false, miss: 'no variant for this mode', products: 0, packs: 0, publish: 'waiting' };
p = page(false);
p.sb.report(withStore(S));
ok(p.said.length === 0 && !p.ls['bullba-openings'], 'the record waits for the publication', p.said);
tick(); tick();
ok(p.said.length === 0, 'still waiting');
Object.assign(S, { publish: 'done', publishedBy: 'browser', publishFiles: 9, publishedBytes: 31.5 * 1048576, publishSeconds: 4.2, publishLongestMs: 38, publishPacks: 2, publishMade: 900 });
tick(); tick();
// 21.12: written is not over yet - whether this browser gives up its own copy is known once the store is confirmed (S.settled)
ok(p.said.length === 0, 'written, not confirmed yet: still waiting', p.said);
S.settled = true;
tick(); tick();
ok(p.said.length === 1 && JSON.parse(p.ls['bullba-openings']).length === 1, 'one line, one kept entry once it settled', p.said);
ok(p.said[0].includes('; map store: store miss: no variant for this mode (looked in 30 ms), published 9 files, 31.50 MB in 4.2 s, longest slice 38 ms (by this browser)'), 'a published miss in words', p.said[0]);
ok(p.el.title.includes('\n• map store: store miss'), 'the store on its own tooltip line', p.el.title);
[['off', 'not published: publishing from the game is off'], ['read only', 'not published: the game folder may only be read (saving maps not allowed)'], ['failed: disk full', 'publication failed: disk full']].forEach(([pub, words]) => {
  p = page(false);
  p.sb.report(withStore({ hit: false, miss: 'not in the store', publish: pub, settled: true }));
  ok(p.said.length === 1 && p.said[0].includes('store miss: not in the store') && p.said[0].includes(words), 'publish ' + pub + ' in words', p.said);
});
// in the game: the mod gets one report, after the publication settled, with the store's words
const S2 = { hit: false, miss: 'not in the store', publish: 'waiting' };
p = page(true);
p.sb.report(withStore(S2));
ok(p.sent.length === 0, 'in the game the report waits too');
S2.publish = 'off'; S2.settled = true; tick();
ok(p.sent.length === 1 && /store miss: not in the store \(looked in 30 ms\), not published: publishing from the game is off/.test(p.sent[0].report.mapStore), 'the mod gets the settled store part', p.sent);
// a publication that never settles: the record after the limit, saying so
const S3 = { hit: false, miss: 'x', publish: 'waiting' };
p = page(false);
p.sb.report(withStore(S3));
for (let i = 0; i < 130 && p.said.length === 0; i++) tick();
ok(p.said.length === 1 && p.said[0].includes('publication still running when this line was written'), 'past the limit the line is made, saying so', p.said);
// closing the page (or choosing another battle) while waiting: the record made at once, saying so; settling after it
// makes no second line
const S4 = { hit: false, miss: 'x', publish: 'waiting' };
p = page(false);
p.sb.report(withStore(S4));
ok(p.said.length === 0, 'waiting before the close');
p.sb.flushOpening();
ok(p.said.length === 1 && p.said[0].includes('publication still running when this line was written') && JSON.parse(p.ls['bullba-openings']).length === 1, 'closed while waiting: one line at once', p.said);
S4.publish = 'done'; S4.publishFiles = 1; for (let i = 0; i < 5; i++) tick();
p.sb.flushOpening();
ok(p.said.length === 1 && JSON.parse(p.ls['bullba-openings']).length === 1, 'settling after the flush: no second line', p.said);
// the mod gets the page's own line (rep.line = the console's line)
p = page(true);
p.sb.report(ready);
const q = page(false); q.sb.report(ready);
ok(p.sent[0].report.line && 'Bullba Replays: ' + p.sent[0].report.line === q.said[0], 'rep.line is the console line', p.sent[0].report.line);
// in the game: as before
p = page(true);
p.sb.report(ready);
ok(p.sent.length === 1 && p.sent[0].action === 'playbackReport' && p.sent[0].report.total === 61.234, 'in the game the record goes to the mod', p.sent);
ok(p.said.length === 0 && !p.ls['bullba-openings'], 'in the game the page writes no line of its own');
// 21.12 (the user: "let's log how long each stage takes"; his log had no line for a map opened from the Maps list, and
// 'nan s' / '? s' for a stage that did not happen): the list's opening, the store's map, the second asking with its reason
ok(/\n      report\(window\.__ready\);/.test(pb), 'an opening from the list makes its record too');
const stored = { total: 1900, build: 400, impostors: 200, marks: { battle: 3, map: 1200, vehicles: 5 }, battleBuild: undefined,
  jsBuild: { source: 'store', times: { storeLook: 30, storeRead: 700 }, worker: { store: { hit: true, miss: null, how: 'signature', by: 'game', products: 7, packs: 2, readMs: 610, settled: true } } } };
p = page(true, { arena: '14_siegfried_line_nom', gameplay: 'ctf' });
p.sb.report(stored);
const g = p.sent[0].report;
ok(g.mode === 'ctf' && g.map === '14_siegfried_line_nom' && g.battleId === null && g.storeRead === 0.7 && g.total === 1.9, 'the record of a map from the list', g);
ok(['idbRead', 'copy', 'copyAgain', 'loadRaw', 'buildMap', 'keepMap', 'publish', 'waitMod', 'buildBattle'].every((k) => g[k] === null), 'what did not happen is null', g);
ok(g.line === 'Opened the map 14_siegfried_line_nom (ctf) from the list in 1.9 s: map from store ready at 1.2 s, scene built 0.4 s, plant pictures 0.2 s; WebGL created; '
  + 'map store: map from the store (7 products in 2 packs, read in 0.6 s, fresh by signature, saved by game)', 'its line', g.line);
// in the game a map built: the files copied, one more resource asked for, read, built, kept, published
const twice = (times, worker) => Object.assign({}, ready, { jsBuild: { source: 'built', times: Object.assign({ storeLook: 30, copyMs: 2300 }, times), worker: Object.assign({ loadRawScripts: 300, resScriptsLoad: 200, build: 2400, idbWrite: 350,
  store: { hit: false, miss: 'not in the store', publish: 'done', publishSeconds: 1.3, publishFiles: 3, publishedBytes: 1048576, publishedBy: 'game', settled: true } }, worker) } });
p = page(true); p.sb.waited.mod = 2700;
p.sb.report(twice({}, { again: { path: 'content/env213_atlas_am.dds', count: 3, ms: 400 } }));
const m = p.sent[0].report;
ok(m.waitMod === 2.7 && m.copy === 2.3 && m.copyAgain === 0.4 && m.copyAgainFor === 'content/env213_atlas_am.dds and 2 more' && m.loadRaw === 0.5 && m.buildMap === 2.4 && m.keepMap === 0.35 && m.publish === 1.3, 'every stage of a build in the game', m);
ok(m.line.includes('map from built (files copied by the game in 2.3 s, asked again for content/env213_atlas_am.dds and 2 more in 0.4 s, files read 0.5 s, built 2.4 s, stored 0.3 s) ready at 58.0 s')
  || m.line.includes('stored 0.4 s) ready at 58.0 s'), 'the line names both askings', m.line);
p = page(true);
p.sb.report(twice({ rebuiltWhole: 'content/x.dds', wholeMs: 3000 }, {}));
ok(p.sent[0].report.copyAgain === 3 && p.sent[0].report.copyAgainFor === 'content/x.dds (the whole map)', 'the whole map asked for: the resource that was missing', p.sent[0].report);
// no figure of a line is a '?' or a NaN, whatever is absent
[ready, stored, twice({}, {}), { total: 900 }, { jsBuild: { source: 'store', times: {}, worker: { store: { hit: true, publish: 'done', settled: true } } } }].forEach((r) => {
  [page(false), page(false, { arena: 'a', gameplay: 'ctf' })].forEach((x) => { x.sb.report(r); ok(x.said.length === 1 && !/\?|NaN|undefined|null/.test(x.said[0]), 'no gap in the line', x.said); });
});
console.log('test_opening_record: ' + checks + ' passed, 0 failed');
