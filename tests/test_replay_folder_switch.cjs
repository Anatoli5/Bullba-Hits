// The user's case on 1.65 (21.12.2026, BACKLOG 209): a battle of the game's replays folder open, the battle menu switched
// to another folder - the list showed that folder's replays AND the open battle as a leftover row without its vehicle,
// nation or battle type, and the heading tile lost them too. The rule (replay-files.js openBattle, which playback.js's
// menu and heading take): the open battle belongs to the folder it came from - in another folder's list it is no row at
// all; the heading still names it with its whole entry (kept from its own folder's list) and says the folder; back in
// its own folder it is that list's row again. Also: a replay dropped (opened from the other folder, the list that
// folder), and a reload with from=other while the game's folder is listed.
'use strict';
const assert = require('assert');
const RF = require('../web/playback/replay-files.js');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }

const gameFile = { id: 'f-game000000000001', file: 'bh_20261213_2110_germany-G27_VK3001P_34_redshire.wotreplay', map: '34_redshire', mapTitle: 'Redshire', vehicle: 'germany:G27_VK3001P', battleType: 1, gameplay: 'ctf', when: '2026-12-13 21:10:00' };
const gameList = [gameFile, { id: 'f-game000000000002', file: 'other.wotreplay', map: '10_hills' }];
const otherFile = { id: 'f-other00000000001', file: 'downloaded.wotreplay', map: '05_prohorovka', mapTitle: 'Prokhorovka', vehicle: 'ussr:R04_T-34', aside: true };
const otherList = [otherFile, { id: 'f-other00000000002', file: 'more.wotreplay', map: '29_el_hallouf', aside: true }];

// his case: the game's battle open (it was seen in the game's list: its entry kept), the other folder listed
let v = RF.openBattle(gameFile.id, 'game', 'other', otherList, gameFile);
ok(!v.same, 'the listed folder is not the open battle\'s', v);
ok(!v.leftover, 'no leftover row of the open battle in the other folder\'s list', v);
ok(v.row && v.row.vehicle === 'germany:G27_VK3001P' && v.row.mapTitle === 'Redshire' && v.row.battleType === 1, 'the heading keeps the open battle\'s whole entry', v.row);
ok(v.folder === 'game', 'the heading says it is from the game\'s folder', v);

// switching back: it is the game list's row again
v = RF.openBattle(gameFile.id, 'game', 'game', gameList, gameFile);
ok(v.same && !v.leftover && v.row === gameFile, 'back in its own folder: its own row, nothing extra', v);

// a dropped file: opened from the other folder, which is listed
v = RF.openBattle(otherFile.id, 'other', 'other', otherList, otherFile);
ok(v.same && !v.leftover && v.row === otherFile, 'a dropped replay: the other list\'s own row', v);
// ... then the game's folder listed: no row there, the heading names it and its folder
v = RF.openBattle(otherFile.id, 'other', 'game', gameList, otherFile);
ok(!v.same && !v.leftover && v.row === otherFile && v.folder === 'other', 'the other folder\'s battle in the game\'s list: no row, the heading whole', v);

// a reload with from=other while the game's folder is listed: the entry from the other folder's catalogue (outsideFile)
v = RF.openBattle(otherFile.id, 'other', 'game', gameList, null);
ok(!v.leftover && v.row === null && v.folder === 'other', 'not known yet: no row, the heading waits for the entry', v);

// a battle of its own folder that no list names (a Hits battle by its id): the one 'This battle' row stays, as before
v = RF.openBattle('1000-aaaaaaaaaaaa', 'game', 'game', gameList, null);
ok(v.same && v.leftover && v.row === null, 'its own folder\'s list without it: the one row naming it, as before', v);

console.log('ok - folder switch with a battle open: ' + checks + ' checks');
