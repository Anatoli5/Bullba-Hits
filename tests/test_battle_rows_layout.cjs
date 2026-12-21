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
ok(/function goReplays\(\)/.test(APP) && /openPlayback\(current\.id,route\)/.test(APP), 'the open battle still opens in Replays from Hits: the top line\'s Replays entry (the selected hit\'s link, BACKLOG 171)');
ok(!/function battleWhen[\s\S]{0,200}getDate\(\)/.test(APP) && !/function battleWhen[\s\S]{0,200}getDate\(\)/.test(PB), 'neither page keeps its own copy of the day/time format');

// ---- the head tile (BACKLOG 171: the top line's, web/topline.css, the same in both pages): the map title gives way first,
// the vehicle tile last (web/topline.js fit), its flag held inside --------------------------------------------------------
const TL = read('topline.css').replace(/\/\*[\s\S]*?\*\//g, '');   // its rules' own comments out
const slot = rule(TL, '.bb-tl .bb-tl-vehicle.heading-vehicle'), tile = rule(TL, '.bb-tl .bb-tl-vehicle .vehicle-tile');
ok(slot && slot['min-width'] === '0' && /^0 1 /.test(slot.flex || ''), 'the vehicle slot shrinks only after the title (the give-way order\'s last)', slot && slot.flex);
ok(tile && tile['max-width'] === '100%' && tile['min-width'] === '0', 'its tile is held to the slot (a long name ellipsizes inside, the flag stays in)', tile);
const title = rule(TL, '.bb-tl .bb-tl-title.heading-title'), head = rule(TL, '.bb-tl-head');
ok(title && title['min-width'] === '0' && /ellipsis/.test(title['text-overflow']) && title['max-width'] === 'none', 'the map title is what gives way (ellipsis), with no pixel cap of its own');
ok(head && head['min-width'] === '0', 'the title column may shrink', head);
// the 1.39 read-out reserve (.val, 3.5em) is not paid in the top line: the foliage value is always d.dd in tabular figures
const topVal = rule(PLAYBACK, '.bb-tl .val');
ok(topVal && topVal['min-width'] === '0', 'the top line\'s foliage read-out keeps no reserve (its value is always d.dd, tabular)', topVal);
ok(/<span id="foliage-v" class="dim val">/.test(PLAYBACK) && /textContent = v\.toFixed\(2\)/.test(PB), 'the foliage read-out is written as d.dd');
// the line's box: as wide as its content, limited by the window less the page's clearance a side (Replays: the team lists,
// the 460 px its #meter kept clear before; Hits: its left column) - no pixel cap
const tlBox = rule(TL, '.bb-tl');
ok(tlBox && tlBox.width === 'max-content' && /calc\(100vw - 2\*var\(--bb-tl-clear/.test(tlBox['max-width'] || '') && !/min\(\d+px/.test(tlBox['max-width'] || ''), 'the top line grows with a long map name, no pixel cap', tlBox && tlBox['max-width']);
ok(/clearance: 230/.test(PB) && /clearance:308/.test(APP), 'Replays keeps 230 px a side clear (the team lists), Hits 308 (its left column)');

// ---- the list: the map column is the only flexible one, and the cap leaves it room ------------------------------------
const opt = rule(VIEWER, '.battle-option'), five = rule(PLAYBACK, '#bb-tl-menu .battle-option, #replay-home .battle-option');
const cols = (v) => String(v || '').trim().split(/\s+(?![^(]*\))/);
ok(opt && cols(opt['grid-template-columns']).join(' ') === 'minmax(0,1fr) auto auto', 'Hits\' row: map, vehicle, day/time - the map column alone flexible', opt && opt['grid-template-columns']);
ok(five && cols(five['grid-template-columns']).join(' ') === 'minmax(0,1fr) auto auto auto auto', 'Replays\' row: map, format, vehicle, day/time, star', five && five['grid-template-columns']);
const list = rule(VIEWER, '.battle-list'), listCap = /min\((\d+)px,\s*calc\(100vw - 40px\)\)/.exec(list && list['max-width'] || '');
ok(list && list.width === 'max-content' && listCap, 'the list is as wide as its rows, up to a cap within the window', list && list['max-width']);
// ---- 29.11 (the user on 1.40): one style with the other panels; shared columns; the format with the map -------------
// C1: the list's backing is the page's --panel and its rows the page's tile colour, both at the one strength --panel-s
ok(list.background === 'var(--panel)', 'the list\'s backing: the page\'s --panel (follows the panel opacity)', list.background);
ok(opt.background === 'var(--tile)', 'a row: the page\'s --tile', opt.background);
const STYLE = read('style.css');
ok(/--tile:rgba\(23,35,48,var\(--panel-s\)\)/.test(STYLE) && /--panel:rgba\(21,33,46,var\(--panel-s\)\)/.test(STYLE), 'Hits: --tile the rows\' #172330 and --panel the list\'s #15212e, at --panel-s');
// 21.12: Replays' tile layer at its own strength --tile-s (Settings > tile shading; = --panel-s by default)
ok(/--tile:rgba\(23,35,48,var\(--tile-s\)\)/.test(PLAYBACK), 'Replays: its --tile (the team rows\', the shots panel\'s) the same colour, at the tile strength');
const home = rule(PLAYBACK, '#replay-home');
ok(home && home.background === 'var(--panel)', 'Replays\' no-battle tiles: the same backing', home && home.background);
// C2: the in-game browser is Chromium 109 (subgrid came in 117): the columns that must line up across rows take one
// width the list's owner measures once per render - the longest vehicle name and the widest format mark
ok(typeof R.fitColumns === 'function', 'hit-rows.js fitColumns: the one owner of the list\'s shared column widths');
function stubList(names, formats, tags) {
  const props = {};
  const mk = (t) => ({ textContent: t });
  const by = { '.battle-option-vehicle .vt-name': names, '.battle-option-format:not(.tag)': formats, '.battle-option-format.tag': tags || [] };
  return { props, style: { setProperty(k, v) { props[k] = v; }, removeProperty(k) { delete props[k]; } },
    querySelectorAll(sel) { return (by[sel] || []).map(mk); } };
}
const widthOf = (e) => e.textContent.length * 7.3;   // a stub measure: 7.3 px a character
const L = stubList(['T-34', 'Object 268 Version 4', 'IS-7'], ['15x15', '7x7'], ['RB', 'ONT']), got = R.fitColumns(L, widthOf);
ok(L.props['--vt-name'] === Math.ceil(20 * 7.3) + 1 + 'px' && L.props['--fmt-w'] === Math.ceil(5 * 7.3) + 1 + 'px' && L.props['--tag-w'] === Math.ceil(3 * 7.3) + 1 + 'px',
  'the longest name, the widest format and the widest mode tag, rounded up', L.props);
ok(got && got.name === Math.ceil(20 * 7.3) + 1 && got.format === Math.ceil(5 * 7.3) + 1 && got.tag === Math.ceil(3 * 7.3) + 1, 'and returns them', got);
const L0 = stubList(['T-34'], []); L0.props['--fmt-w'] = '9px'; L0.props['--tag-w'] = '9px'; R.fitColumns(L0, () => 0);
ok(!('--vt-name' in L0.props) && !('--fmt-w' in L0.props) && !('--tag-w' in L0.props), 'nothing measured (no canvas): the CSS defaults stand', L0.props);
ok(/Rows\.fitColumns\(list\)/.test(hitsRows), 'Hits\' renderBattleList sets them once per render');
ok(/BullbaRows\.fitColumns\(menu\)/.test(cut(PB, 'renderReplayMenu')) && /BullbaRows\.fitColumns\(home\)/.test(cut(PB, 'noBattle')), 'Replays\' menu and no-battle tiles too');
const vcell = rule(VIEWER, '.battle-option-vehicle'), vtile = rule(VIEWER, '.battle-option-vehicle .vehicle-tile');
ok(vcell && /var\(--vt-name,128px\)/.test(vcell.width) && /\+ 40px\)$/.test(vcell.width), 'the vehicle column: the longest name (floor, cap) plus the flag\'s 40 px - not a fixed width', vcell && vcell.width);
ok(vtile && vtile.width === '100%' && vtile['box-sizing'] === 'border-box' && vtile['padding-right'] === '40px', 'its tile fills the column, the name ends where the flag begins (both pages: box-sizing set here)', vtile);
const fmtRule = rule(VIEWER, '.battle-option-formats');
ok(fmtRule && fmtRule.display === 'grid' && cols(fmtRule['grid-template-columns']).join(' ') === 'var(--tag-w,auto) var(--fmt-w,auto)' && fmtRule['justify-items'] === 'start',
  'the format column right after the map: the mode tag\'s sub-column, then the sizes\', each as wide as the list\'s widest - beside the map, not pressed to the vehicle', fmtRule);
const tagRule = rule(VIEWER, '.battle-option-format.tag'), sizeRule = rule(VIEWER, '.battle-option-format');
ok(tagRule && tagRule['grid-column'] === '1' && sizeRule && sizeRule['grid-column'] === '2', '21.12: the tag in the first sub-column, the sizes in the second - the sizes stay in one line down the list whether a row has a tag or not', [tagRule, sizeRule]);
const marks = cut(PB, 'formatMarks');
ok(marks && marks.indexOf('s.tag') < marks.indexOf('s.format') && !/else|return t;/.test(marks), '21.12: a battle row carries its mode tag and its sizes, both, the tag first');
const rowSrc = cut(PB, 'battleRow');
ok(rowSrc.indexOf("'battle-option-map'") < rowSrc.indexOf("'battle-option-formats'") && rowSrc.indexOf("'battle-option-formats'") < rowSrc.indexOf("'battle-option-vehicle'"), 'Replays\' row: map, format, vehicle');
ok(when['min-width'] === '5ch', 'the day/time column keeps one width with no start time (the flags stay in line)', when['min-width']);
const tileFloor = /max\(var\(--vt-name,128px\),(\d+)px\)/.exec(vcell.width), tileCap = /,(\d+)px\) \+ 40px\)$/.exec(vcell.width);
ok(tileFloor && Number(tileFloor[1]) >= 68 && tileCap, 'the floor holds the tile\'s second line (tier 22 + class 18 + role 14 + two gaps 7 = 68 px); a cap keeps the map readable', vcell.width);

// Replays' five-column row at the cap, by the CSS (text widths at their font size are estimates: ~0.55 em a character)
const gap = px(opt.gap), pad = opt.padding.split(/\s+/).map(px);
const rowPad = 2 * (pad[1] || pad[0]) + 3 + 1;                                     // padding, the 3 px result stripe, the right border
const listPad = 2 * px(list.padding), scrollbar = 17;                              // a classic vertical scrollbar (estimate)
const star = 1.2 * 17, dayTime = 5 * 12 * 0.55, format = 5 * 12 * 0.55 + 5 + 2 * 12 * 0.65;   // the star; "28.11" (5ch); "RB 15x15"
const vtOf = (name) => Math.min(Math.max(name, Number(tileFloor[1])), Number(tileCap[1])) + 40;
const mapAt = (name) => Number(listCap[1]) - (format + vtOf(name) + dayTime + star + 4 * gap + rowPad + listPad + scrollbar);
const mapCol = mapAt(128), mapLong = mapAt(1e9);
const hitsCol = Number(listCap[1]) - (vtOf(128) + dayTime + 2 * gap + 2 * (pad[1] || pad[0]) + 2 + listPad + scrollbar);
ok(mapCol >= 150, 'Replays\' map column at the cap, the longest name 128 px: room for the usual map names (>= 150 px, computed)', Math.round(mapCol));
ok(mapLong >= 120, 'and with the longest name at the cap: still >= 120 px (computed)', Math.round(mapLong));
// the user's case, the same arithmetic over 1.33-1.39's CSS (cap 430 px, the day and time on one line ~70 px, the tile 168 px)
const before = 430 - (3.4 * 15 + 168 + 70 + star + 4 * gap + rowPad + listPad + scrollbar);
ok(before < 20, '(1.33-1.39: the map column got about nothing at the 430 px cap - the first letter, beyond the head tile\'s width)', Math.round(before));
// ---- D-133 (29.11, the user on 1.41: a horizontal scrollbar in the opened list): the rows must really fit the list ------
// Each page's box model as its CSS gives it: Hits' style.css makes every box border-box, playback.html does not (content-box
// unless a rule says otherwise). The list is capped by max-width (applied to its content box when content-box); a row is
// width:100% of what the list's content box leaves beside a classic vertical scrollbar; a content-box row adds its padding
// and border OUTSIDE that 100%. Nothing may stand past the list's content box: the row's border box, and the row's minimum
// (every column but the map at its widest the rules allow, gaps, padding, border) - the map column alone gives way.
const universal = (css) => /(?:^|[}\s])\*\s*\{[^}]*box-sizing:\s*border-box/.test(css);
function boxOf(pageCss, selector) {
  const own = rule(VIEWER, selector) || {};
  return own['box-sizing'] || (universal(pageCss) ? 'border-box' : 'content-box');
}
const rowBorder = 1 + 1, rowStripe = 3 + 1, rowPadX = 2 * (pad[1] || pad[0]);
const NAME_CAP = Number(tileCap[1]) + 40;                                          // the vehicle column at the longest name
const FORMAT_WIDEST = 7 * 12 * 0.6 + 5 + 3 * 12 * 0.7;                             // "100x100" at 12 px (estimate, 0.6 em a character), the gap, a bold 3-letter tag ("ONT", 0.7 em)
const WHEN_MIN = 5 * 12 * 0.6;                                                     // min-width 5ch at 12 px (estimate)
const pages = [
  { name: 'Hits', css: STYLE, fixed: NAME_CAP + WHEN_MIN + 2 * gap, border: rowBorder },
  { name: 'Replays', css: PLAYBACK, fixed: FORMAT_WIDEST + NAME_CAP + WHEN_MIN + star + 4 * gap, border: rowStripe }];
const SCROLLBAR = 17, CAP = Number(listCap[1]);
pages.forEach((p) => {
  const listBox = boxOf(p.css, '.battle-list'), rowBox = boxOf(p.css, '.battle-option');
  const content = listBox === 'border-box' ? CAP - listPad : CAP;                 // the list's content box at the cap
  const avail = content - SCROLLBAR;                                               // beside the vertical scrollbar
  const rowOuter = avail + (rowBox === 'border-box' ? 0 : rowPadX + p.border);     // width:100% plus what content-box adds
  ok(rowOuter <= avail, p.name + ': a row (width 100%) stands inside the list - its padding and border inside the 100% (box ' + rowBox + ')', rowOuter - avail);
  const rowMin = p.fixed + rowPadX + p.border;                                     // the map column at 0
  ok(rowMin <= avail, p.name + ': the row\'s minimum (longest name, widest format, gaps, padding) fits the list at the cap (computed)', Math.round(rowMin) + ' of ' + Math.round(avail));
  p.floor = Math.ceil(rowMin + SCROLLBAR + listPad + 40);                          // the window from which the 100vw - 40px cap still holds it
});
ok(boxOf(STYLE, '.battle-list') === boxOf(PLAYBACK, '.battle-list') && boxOf(STYLE, '.battle-option') === boxOf(PLAYBACK, '.battle-option'),
  'the cap and the rows mean the same box on both pages (one owner: viewer.css)');
console.log('battle rows layout: ' + passed + ' passed (Replays map column at the cap ' + Math.round(mapCol) + ' px with a 128 px longest name, ' + Math.round(mapLong) +
  ' px at the name cap; Hits ' + Math.round(hitsCol) + ' px; 1.33-1.39 ' + Math.round(before) + ' px; rows fit from a window of ' +
  pages.map((p) => p.name + ' ' + p.floor + ' px').join(', ') + '; computed)');
