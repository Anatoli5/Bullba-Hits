// The other folder of replays in the GAME's window (21.12.2026, BACKLOG 209; the user asked why it works in the program
// and not in the game). The battle menu's first line (web/playback/replay-files.js sourceEntries, the buttons made by
// playback.js sourceBar): in the game the folder the Bullba Hits program remembers is offered and switched to, and the
// line says it is chosen in the program; there is no folder window in the game. The page's wiring read from its source:
// the mod's list of the other folder, the switch sent as a word ('game' | 'other'), never a path.
'use strict';
const fs = require('fs'), path = require('path');
const RF = require('../web/playback/replay-files.js');
let checks = 0;
function ok(cond, what, detail) { checks++; if (!cond) { console.error('FAIL ' + what + (detail !== undefined ? ' -- ' + JSON.stringify(detail) : '')); process.exit(1); } }
const keys = (e) => e.map((x) => x.key).join(',');
const by = (e, k) => e.filter((x) => x.key === k)[0];

// ---- in the game, no folder remembered
let e = RF.sourceEntries({ src: { game: true, use: 'game', path: null, name: null, missing: false }, list: 'game', arenas: true });
ok(keys(e) === 'game,other,maps', 'game, nothing remembered: Game replays, Other folder, Maps - no Choose folder', keys(e));
ok(by(e, 'other').off && by(e, 'other').text === 'Other folder', 'the other entry stands disabled');
ok(/Chosen in the Bullba Hits program outside the game: Choose folder\.\.\. in its battle menu, or a replay file dropped on its icon/.test(by(e, 'other').title), 'its tooltip says where the folder is chosen', by(e, 'other').title);
ok(by(e, 'other').title.split('\n')[0] === 'Other folder', 'tooltip: the name first');
ok(by(e, 'game').pressed === true && by(e, 'other').pressed === false, 'the game\'s list pressed');

// ---- in the game, a folder remembered
const src = { game: true, use: 'other', path: 'C:\\Users\\me\\Downloads', name: 'Downloads', missing: false };
e = RF.sourceEntries({ src, list: 'other', arenas: true });
ok(keys(e) === 'game,other,maps', 'game, remembered: still no Choose folder', keys(e));
ok(!by(e, 'other').off && by(e, 'other').text === 'Downloads' && by(e, 'other').pressed === true, 'the folder by its name, listed, clickable');
ok(/C:\\Users\\me\\Downloads/.test(by(e, 'other').title) && /Only read/.test(by(e, 'other').title) && /Chosen in the Bullba Hits program outside the game/.test(by(e, 'other').title), 'tooltip: its path, only read, chosen in the program', by(e, 'other').title);
e = RF.sourceEntries({ src: Object.assign({}, src, { missing: true, use: 'game' }), list: 'game', arenas: true });
ok(by(e, 'other').off && /Not there any more: choose it again in the Bullba Hits program/.test(by(e, 'other').title), 'a folder that is gone: disabled, says where to choose again', by(e, 'other').title);
e = RF.sourceEntries({ src, list: 'other', maps: true, arenas: true });
ok(by(e, 'maps').pressed && !by(e, 'other').pressed && !by(e, 'game').pressed, 'the maps listed: they alone pressed');

// ---- the program (unchanged) and no word at all
e = RF.sourceEntries({ src: { use: 'game', path: null, handle: null }, list: 'game', arenas: false });
ok(keys(e) === 'game,other,maps,choose' && by(e, 'maps').off && /None chosen yet: Choose folder/.test(by(e, 'other').title), 'the program: its chooser', keys(e));
e = RF.sourceEntries({ src: null, list: 'game', arenas: true, gamePath: 'C:\\Games\\WoT' });
ok(keys(e) === 'game,maps' && /C:\\Games\\WoT\\replays/.test(by(e, 'game').title), 'no word on the folders: the game\'s list and the maps', keys(e));

// ---- the page's wiring (source)
const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
ok(/var OTHER_FILE = \['data\/replay-files-other\.js', 'replayFilesOther'\]/.test(pb), 'the game: the mod\'s list of the other folder');
ok(/if\(SRC&&SRC\.game\)\{\s*if\(host\.canSend\(\)\)host\.send\('bullba_hits',\{action:'replayFiles',use:kind\}\)/.test(pb), 'the switch in the game: a word to the mod, no path');
ok(/LIST = s\.use === 'other' && \(s\.handle \|\| \(s\.game && s\.path && !s\.missing\)\)/.test(pb), 'listed in the game only while the mod says the folder is there');
ok(/BullbaReplayFiles\.sourceEntries\(\{src:SRC,list:LIST,maps:MAPS_SHOWN/.test(pb), 'the line made from sourceEntries');
ok(!/bullbaShell|showDirectoryPicker/.test(pb.slice(pb.indexOf('function gameSource'), pb.indexOf('function takeSource'))), 'the game\'s path asks no folder window');

console.log('ok - the other folder in the game: ' + checks + ' checks');
