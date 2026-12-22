// The other folder of replays in the GAME's window (21.12.2026, BACKLOG 209; the user asked why it works in the program
// and not in the game). The battle menu's first line (web/playback/replay-files.js sourceEntries, the buttons made by
// playback.js sourceBar) and the page's wiring read from its source: the mod's list of the other folder, the switch sent
// as a word, the folder chosen in the page's own folder browser (tests/test_folder_browser.cjs).
'use strict';
const fs = require('fs'), path = require('path');
const RF = require('../web/playback/replay-files.js');
let checks = 0;
function ok(cond, what, detail) { checks++; if (!cond) { console.error('FAIL ' + what + (detail !== undefined ? ' -- ' + JSON.stringify(detail) : '')); process.exit(1); } }
const keys = (e) => e.map((x) => x.key).join(',');
const by = (e, k) => e.filter((x) => x.key === k)[0];

// The user on 1.66: "I don't know how to change the folder" - the chooser stands in the line in the game and in the program,
// beside the folder it changes, and nothing is explained by the tooltip of a greyed entry alone.
let e;
for (const game of [true, false]) {
  const at = game ? 'the game: ' : 'the program: ', had = { game, use: 'other', path: 'C:\\Users\\me\\Downloads', name: 'Downloads', missing: false, handle: game ? undefined : {} };
  e = RF.sourceEntries({ src: { game, use: 'game', path: null, name: null, missing: false }, list: 'game', arenas: true });
  ok(keys(e) === 'game,choose,maps' && by(e, 'choose').text === 'Choose folder...' && !by(e, 'choose').off, at + 'none remembered - Choose folder..., no greyed entry', e.map((x) => x.text));
  e = RF.sourceEntries({ src: had, list: 'other', arenas: true });
  ok(keys(e) === 'game,other,choose,maps' && by(e, 'choose').text === 'Change folder...' && !by(e, 'choose').off, at + 'one remembered - Change folder... right after it', e.map((x) => x.text));
  ok(!by(e, 'other').off && by(e, 'other').text === 'Downloads' && by(e, 'other').pressed === true && /C:\\Users\\me\\Downloads/.test(by(e, 'other').title) && /Only read/.test(by(e, 'other').title), at + 'the folder by its name, listed');
  e = RF.sourceEntries({ src: Object.assign({}, had, { missing: true }), list: 'game', arenas: true });
  ok(by(e, 'other').off && by(e, 'other').text === 'Downloads (not found)' && by(e, 'choose').text === 'Change folder...', at + 'the folder gone - said in the entry itself, the chooser there', e.map((x) => x.text));
  e = RF.sourceEntries({ src: had, list: 'other', maps: true, arenas: true });
  ok(by(e, 'maps').pressed && !by(e, 'other').pressed && !by(e, 'game').pressed, at + 'the maps listed: they alone pressed');
}
e = RF.sourceEntries({ src: null, list: 'game', arenas: true, gamePath: 'C:\\Games\\WoT' });
ok(keys(e) === 'game,maps' && /C:\\Games\\WoT\\replays/.test(by(e, 'game').title), 'no word on the folders: the game\'s list and the maps', keys(e));

// ---- the page's wiring (source)
const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
ok(/var OTHER_FILE = \['data\/replay-files-other\.js', 'replayFilesOther'\]/.test(pb), 'the game: the mod\'s list of the other folder');
ok(/if\(SRC&&SRC\.game\)\{\s*SAID=kind;\s*if\(host\.canSend\(\)\)host\.send\('bullba_hits',\{action:'replayFiles',use:kind\}\)/.test(pb), 'the switch in the game: a word to the mod');
ok(/choose:function\(\)\{if\(SRC&&SRC\.game\)browseFolder\(\);else pickFolder\(\);\}/.test(pb), 'the chooser: the folder browser in the game, Windows\' window in the program');
// a data file the mod wrote before the player's choice does not undo it
const cut = pb.slice(pb.indexOf('  var SAID = null'), pb.indexOf('  // the open battle from the other folder: its entry'));
const W = new Function(cut + '; return { say: function (u, c) { SAID = u; CHOSEN = c; }, now: otherNow, source: gameSource };')();
const old = { source: { use: 'game', path: 'C:\\old', name: 'old' } };
ok(W.now(old) === old && W.source(old).use === 'game', 'nothing said: the file\'s word');
W.say('other', 'C:\\new');
ok(W.now(old) === null && W.source({ source: { use: 'game', path: 'C:\\new' } }).use === 'other', 'after the choice: the old folder\'s file is not taken, the switch stands');
ok(/LIST = s\.use === 'other' && \(s\.handle \|\| \(s\.game && s\.path && !s\.missing\)\)/.test(pb), 'listed in the game only while the mod says the folder is there');
ok(/BullbaReplayFiles\.sourceEntries\(\{src:SRC,list:LIST,maps:MAPS_SHOWN/.test(pb), 'the line made from sourceEntries');
ok(!/bullbaShell|showDirectoryPicker/.test(pb.slice(pb.indexOf('function gameSource'), pb.indexOf('function takeSource'))), 'the game\'s path asks no folder window');

console.log('ok - the other folder in the game: ' + checks + ' checks');
