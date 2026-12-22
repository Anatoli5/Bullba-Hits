// The folder browser of the game's window (21.12.2026, BACKLOG 209; the user on 1.66: "if I now want not Downloads but
// somewhere else - can I not do that at all?"). web/playback/folder-browser.js without a page: what the panel shows for the
// mod's answers, and the walk - the usual places, entering, up, the counts that come after the names, 'Use this folder'.
'use strict';
const fs = require('fs'), path = require('path');
const FB = require('../web/playback/folder-browser.js');
let checks = 0;
function ok(cond, what, detail) { checks++; if (!cond) { console.error('FAIL ' + what + (detail !== undefined ? ' -- ' + JSON.stringify(detail) : '')); process.exit(1); } }

// ---- what the panel shows
let v = FB.view({ folder: null, rows: [{ name: 'Downloads', path: 'C:\\d', replays: 3 }], done: true });
ok(!v.up && !v.canUse && v.rows[0].note === '3 replays', 'the places: no way up, nothing to take yet', v);
v = FB.view({ folder: 'C:\\d', parent: 'C:\\', replays: 1, done: false, rows: [{ name: 'a', path: 'C:\\d\\a', replays: null }, { name: 'b', path: 'C:\\d\\b', replays: 0 }, { name: 'c', path: 'C:\\d\\c', replays: -1 }] });
ok(v.up && v.canUse && v.here === '1 replay in this folder' && v.where === 'C:\\d', 'a folder: where he is, up, its own count, may be taken', v);
ok(v.rows.map((r) => r.note).join('|') === '...||not readable' && v.rows[2].off && !v.rows[1].off, 'rows: not counted yet, none, not readable', v.rows);
v = FB.view({ folder: 'C:\\x', parent: 'C:\\', error: 'no', done: true });
ok(v.up && !v.canUse && v.error === 'no', 'an unreadable folder: said, a way up, not to be taken', v);
ok(/ 7 more/.test(FB.view({ folder: 'C:\\x', rows: [{ name: 'a', path: 'a', replays: 0 }], more: 7, done: true }).note), 'a cut list says so');

// ---- the walk, over a mod that answers a little later
(async () => {
  const D = { '': { rows: ['C:\\', 'C:\\d'] }, 'C:\\': { parent: null, rows: ['C:\\d'] }, 'C:\\d': { parent: 'C:\\', rows: ['C:\\d\\r'], replays: 0 }, 'C:\\d\\r': { parent: 'C:\\d', rows: [], replays: 5 } };
  let file = null, sent = [], seen = [], taken = null, refuse = null, dead = false;
  const answer = (p, done) => { const d = D[p.folder || '']; return { ask: p.ask, folder: p.folder || null, parent: d.parent || null, replays: d.replays || 0, done, rows: d.rows.map((x) => ({ name: x, path: x, replays: done ? (D[x].replays || 0) : null })) }; };
  let queue = [];
  const s = FB.session({
    send: (p) => { sent.push(p); if (dead) return; queue = p.take ? [null, refuse ? { ask: p.ask, done: true, error: refuse, taken: null } : { ask: p.ask, done: true, error: null, taken: { use: 'other', path: p.folder, name: 'r' } }] : [null, answer(p, false), answer(p, true)]; },
    read: async () => { if (queue.length) file = queue.shift() || file; if (!file) throw new Error('no file yet'); return file; },
    wait: () => new Promise((r) => setImmediate(r)), change: (x) => seen.push(x), taken: (x) => { taken = x; }
  });
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
  const last = () => seen[seen.length - 1];
  s.open(null); ok(last().note && last().busy, 'says it is reading'); await settle();
  ok(sent[0].folder === undefined && last().rows.length === 2 && !last().up, 'starts at the usual places', last());
  s.open('C:\\d'); ok(!last().canUse, 'not taken before it is read'); await settle();
  ok(last().where === 'C:\\d' && last().rows[0].note === '5 replays', 'entered; the count of the folder inside', last());
  ok(seen.some((x) => x.where === 'C:\\d' && x.rows.length && x.rows[0].note === '...'), 'the names came before the counts');
  s.open('C:\\d\\r'); await settle(); s.up(); await settle();
  ok(last().where === 'C:\\d', 'up: the parent', last().where);
  s.up(); await settle(); s.up(); await settle();
  ok(!last().up && sent[sent.length - 1].folder === undefined, 'up from a drive: the places');
  s.use(); ok(!sent.some((p) => p.take), 'the places cannot be taken');
  // two quick clicks: only the later folder is shown
  s.open('C:\\'); s.open('C:\\d\\r'); await settle();
  ok(last().where === 'C:\\d\\r' && last().here === '5 replays in this folder', 'the later click wins', last());
  refuse = 'Windows does not let this folder be read.'; s.use(); await settle();
  ok(!taken && last().error === refuse && last().where === 'C:\\d\\r', 'a refusal is said, the folder stays', last());
  refuse = null; s.use(); await settle();
  ok(taken && taken.path === 'C:\\d\\r' && sent[sent.length - 1].take === true, 'Use this folder: taken', taken);
  dead = true; file = null; s.open('C:\\d'); for (let i = 0; i < 80; i++) await settle();
  ok(seen.some((x) => /not read during a battle/.test(x.note)) && /did not answer/.test(last().error) && !last().canUse, 'no answer: said, and it ends', last());

  // ---- wired and shipped
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const html = read('web/playback.html');
  ok(html.indexOf('playback/folder-browser.js') > 0 && html.indexOf('playback/folder-browser.js') < html.indexOf('playback/playback.js'), 'the page loads it before the player');
  ok(read('mod/local_armor_inspector/exporter.py').indexOf("'web/playback/folder-browser.js'") > 0, 'shipped (ASSETS)');
  console.log('ok - the folder browser: ' + checks + ' checks');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
