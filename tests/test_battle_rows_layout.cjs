// The battle tile and the battle list rows of both pages (D-128, 28.11.2026, the user on 1.39): in Replays the head tile's
// flag stood out of its frame and the map name did not fit; in the list of both pages the map name was cut to its first
// letter while the vehicle tile kept its room, the start day and time stood on one line, and Hits' rows carried the
// Replays icon he did not want there. The layout is CSS, so what is tested is the markup the rows are built with and the
// CSS facts the layout rests on; the widths are arithmetic over the CSS (text widths estimated, marked), not a screen.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
let passed = 0;
function ok(cond, what, got) { assert.ok(cond, what + (got !== undefined ? ' (got ' + JSON.stringify(got) + ')' : '')); passed++; }
const VIEWER = read('viewer.css'), PLAYBACK = read('playback.html'), APP = read('app.js'), PB = read('playback/playback.js');
// one CSS rule's declarations by its exact selector: {prop: value}
function rule(css, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(?:^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}').exec(css);
  if (!m) return null;
  const out = {};
  m[1].split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
  return out;
}
const px = (v) => { const m = /(-?[\d.]+)px/.exec(v || ''); return m ? Number(m[1]) : NaN; };
// a top-level function of a page script by its name: from 'function name(' to its closing brace
function cut(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return null;
  let depth = 0, i = src.indexOf('{', at);
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(at, i + 1);
}

// ---- the shared row builder: the start day above the time, in one narrow column -------------------------------------
function el(tag) { return { tagName: tag.toUpperCase(), children: [], className: '', textContent: '', appendChild(c) { this.children.push(c); return c; } }; }
const box = { document: { createElement: el } };
box.window = box;
vm.runInNewContext(read('hit-rows.js'), box);
const R = box.BullbaRows;
ok(typeof R.whenParts === 'function' && typeof R.whenCell === 'function' && typeof R.whenText === 'function', 'hit-rows.js owns the start day and time of a battle (whenParts, whenText, whenCell)');
const t = new Date(2026, 10, 28, 14, 5).getTime() / 1000, parts = R.whenParts(t);
ok(Array.isArray(parts) && parts[0] === '28.11' && parts[1] === '14:05', 'whenParts: [day.month, hours:minutes]', parts);
ok(R.whenText(parts) === '28.11 · 14:05', 'whenText: the one-line form (tooltips, the Replays heading, the native options)', R.whenText(parts));
ok(R.whenParts(NaN) === null && R.whenParts(undefined) === null && R.whenText(null) === '', 'no start time: no parts, no text');
const cell = R.whenCell(parts);
ok(cell.className === 'battle-option-when' && cell.children.length === 2, 'whenCell: the row\'s date column holds two lines', cell.children.length);
ok(cell.children[0].className === 'battle-option-date' && cell.children[0].textContent === '28.11'
  && cell.children[1].className === 'battle-option-time' && cell.children[1].textContent === '14:05', 'the day above, the time below');
ok(R.whenCell(null).children.length === 0, 'no start time: an empty cell (the column keeps its place)');
const when = rule(VIEWER, '.battle-option-when');
ok(when && when.display === 'flex' && when['flex-direction'] === 'column', 'viewer.css .battle-option-when: one column, the day over the time', when);

// ---- both pages build the column with it; Hits' rows carry no Replays link ----------------------------------------------
const hitsRows = cut(APP, 'renderBattleList'), replaysRow = cut(PB, 'battleRow');
ok(hitsRows && /Rows\.whenCell\(/.test(hitsRows) && !/'battle-option-when'/.test(hitsRows), 'Hits\' rows: the date column from Rows.whenCell');
ok(replaysRow && /BullbaRows\.whenCell\(/.test(replaysRow) && !/'battle-option-when'/.test(replaysRow), 'Replays\' rows: the same builder');
ok(!/openLink\(|battle-option-replay|replays-icon/.test(hitsRows), 'Hits\' rows carry no Replays link (the user, 28.11)');
ok(!/function readReplays|function replayKind/.test(APP), 'and Hits no longer reads the replays\' availability that only that link showed');
ok(/function placeReplayLink/.test(APP) && /openPlayback\(id,route\)/.test(APP), 'the open battle still opens in Replays from Hits: the selected hit\'s link');
ok(!/function battleWhen[\s\S]{0,200}getDate\(\)/.test(APP) && !/function battleWhen[\s\S]{0,200}getDate\(\)/.test(PB), 'neither page keeps its own copy of the day/time format');

// ---- the head tile: the vehicle tile (and its flag) never leaves its slot; the map title gives way ----------------------
const slot = rule(VIEWER, '.heading-vehicle'), tile = rule(VIEWER, '.heading-vehicle .vehicle-tile');
ok(slot && (slot.flex === 'none' || /^0 0 /.test(slot.flex || '')), '.heading-vehicle does not shrink below its tile', slot && slot.flex);
ok(tile && tile['max-width'] === '100%' && tile['min-width'] === '0', 'its tile is held to the slot (a long name ellipsizes inside, the flag stays in)', tile);
const title = rule(VIEWER, '.heading-title'), head = rule(PLAYBACK, '.replay-head');
ok(title && title['min-width'] === '0' && /ellipsis/.test(title['text-overflow']), 'the map title is what gives way (ellipsis)');
ok(head && head['min-width'] === '0' && /\b1\b/.test(head.flex), 'Replays: the title column may shrink', head);
// the 1.39 read-out reserve (.val, 3.5em) is not paid in the top line: the foliage value is always d.dd in tabular figures
const topVal = rule(PLAYBACK, '#topline .val');
ok(topVal && topVal['min-width'] === '0', 'the top line\'s foliage read-out keeps no reserve (its value is always d.dd, tabular)', topVal);
ok(/<span id="foliage-v" class="dim val">/.test(PLAYBACK) && /textContent = v\.toFixed\(2\)/.test(PB), 'the foliage read-out is written as d.dd');
const meter = rule(PLAYBACK, '#meter'), cap = /min\((\d+)px,\s*calc\(100% - (\d+)px\)\)/.exec(meter && meter['max-width'] || '');
ok(cap && Number(cap[1]) >= 760 && Number(cap[2]) >= 460, 'the top line may grow with a long map name (cap >= 760 px), still clear of the team lists', meter && meter['max-width']);

// ---- the list: the map column is the only flexible one, and the cap leaves it room ------------------------------------
const opt = rule(VIEWER, '.battle-option'), five = rule(PLAYBACK, '#replay-menu .battle-option, #replay-home .battle-option');
const cols = (v) => String(v || '').trim().split(/\s+(?![^(]*\))/);
ok(opt && cols(opt['grid-template-columns']).join(' ') === 'minmax(0,1fr) auto auto', 'Hits\' row: map, vehicle, day/time - the map column alone flexible', opt && opt['grid-template-columns']);
ok(five && cols(five['grid-template-columns']).join(' ') === 'minmax(0,1fr) auto auto auto auto', 'Replays\' row: map, format, vehicle, day/time, star', five && five['grid-template-columns']);
const list = rule(VIEWER, '.battle-list'), listCap = /min\((\d+)px,\s*calc\(100vw - 40px\)\)/.exec(list && list['max-width'] || '');
ok(list && list.width === 'max-content' && listCap, 'the list is as wide as its rows, up to a cap within the window', list && list['max-width']);
// Replays' five-column row at the cap, by the CSS (text widths at their font size are estimates: ~0.55 em a digit)
const vt = px(rule(VIEWER, '.battle-option-vehicle .vehicle-tile').width), gap = px(opt.gap);
const pad = opt.padding.split(/\s+/).map(px), rowPad = 2 * (pad[1] || pad[0]) + 3 + 1;   // padding, the 3 px result stripe, the right border
const listPad = 2 * px(list.padding), scrollbar = 17;                                     // a classic vertical scrollbar (estimate)
const formats = 3.4 * 15, star = 1.2 * 17, dayTime = 5 * 12 * 0.55;                       // .battle-option-formats min-width; the star; "28.11"
const fixed = formats + vt + dayTime + star + 4 * gap + rowPad + listPad + scrollbar;
const mapCol = Number(listCap[1]) - fixed;
ok(mapCol >= 130, 'Replays\' map column at the cap has room for the usual map names (>= 130 px, computed)', Math.round(mapCol));
// the user's case, the same arithmetic over 1.33-1.39's CSS (cap 430 px, the day and time on one line ~70 px): no room
const before = 430 - (formats + vt + 70 + star + 4 * gap + rowPad + listPad + scrollbar);
ok(before < 20, '(1.33-1.39: the map column got about nothing at the 430 px cap - the first letter, beyond the head tile\'s width)', Math.round(before));
console.log('battle rows layout: ' + passed + ' passed (Replays map column at the cap ' + Math.round(mapCol) + ' px computed; 1.33-1.39 ' + Math.round(before) + ' px)');
