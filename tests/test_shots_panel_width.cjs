// The user's case (28.11.2026, the working tree after 1.38): in Bullba Replays' shots panel "the tiles got narrower but
// the panel itself stayed big: the backing of the menu and a shading stick out beyond the tiles and go their own way".
// 1.38 made the box as wide as its content (web/playback/shots-panel.css .shots-panel{width:max-content;max-width:300px},
// shots-panel.js fitWidth), but what is painted was not all as wide as the rows: the box's own frame and shadow
// (.shots-panel border + box-shadow) ran round the whole box - its full team-list height and the list's scrollbar room
// included -, the head and the filter row (then .sp-head, .sp-tools, their --panel background) spanned the box's full width,
// while the rows stood inside the list's side padding (6 px each side) and its always-kept scrollbar gutter
// (scrollbar-gutter:stable). So the head, the filter row, the frame and the shadow stuck out to the right of the rows by
// 6 px + the gutter, and to the left by 6 px; the frame and shadow also hung below the last row.
// Node has no layout engine: this test reads the real CSS and adds up the horizontal edges of every painted part from its
// rules (partial: a browser's own sizes - the scrollbar's width - come in as the measured gutter, shots-panel.js gutterOf).
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const WEB = path.join(__dirname, '..', 'web');
const css = fs.readFileSync(path.join(WEB, 'playback', 'shots-panel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
// the declarations of a selector's own rule (the exact selector, alone before its brace)
function decls(sel) {
  const out = {};
  const re = /([^{}]+)\{([^}]*)\}/g; let m;
  while ((m = re.exec(css))) {
    if (!m[1].split(',').map((x) => x.trim()).includes(sel)) continue;
    m[2].split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
  }
  return out;
}
// one side's length in px of a shorthand (padding, margin) or its own longhand; var(--sp-gutter) is the measured gutter
function side(d, prop, which, gutter) {
  const order = { top: 0, right: 1, bottom: 2, left: 3 };
  let v = d[prop + '-' + which];
  if (v === undefined && d[prop] !== undefined) {
    const p = d[prop].split(/\s+(?![^(]*\))/);
    const four = p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p.length === 3 ? [p[0], p[1], p[2], p[1]] : p;
    v = four[order[which]];
  }
  if (v === undefined) return 0;
  if (/^var\(--sp-gutter/.test(v)) return gutter;
  const n = parseFloat(v); return isFinite(n) ? n : 0;
}
function borderW(d, which) {
  const one = d['border-' + which] !== undefined ? d['border-' + which] : d.border;
  if (one === undefined || /^(0|none)\b/.test(one)) return 0;
  return parseFloat(one) || 0;
}
const painted = (d) => !!((d.background && d.background !== 'transparent') || (d['background-color'] && d['background-color'] !== 'transparent') ||
  borderW(d, 'left') || borderW(d, 'right') || borderW(d, 'top') || borderW(d, 'bottom') || (d['box-shadow'] && d['box-shadow'] !== 'none'));

for (const gutter of [0, 15, 17]) {          // no scrollbar room (an overlay scrollbar), and the classic widths
  const W = 220;                               // the box's border-box width (fitWidth's figure; any value)
  const box = decls('.shots-panel'), tools = decls('.sp-tools'), list = decls('.sp-list');
  const inner = { left: borderW(box, 'left'), right: W - borderW(box, 'right') };   // the box's content edges
  // the rows: the list's content box, less its kept scrollbar gutter (stable: kept whether it scrolls or not)
  const keeps = /stable/.test(list['scrollbar-gutter'] || '');
  const rows = { left: inner.left + side(list, 'padding', 'left', gutter), right: inner.right - side(list, 'padding', 'right', gutter) - (keeps ? gutter : 0) };
  const edges = (d) => ({ left: inner.left + side(d, 'margin', 'left', gutter), right: inner.right - side(d, 'margin', 'right', gutter) });
  ok(!painted(box), 'gutter ' + gutter + ': the box itself paints nothing (no frame or shadow round the list area, its scrollbar room and its empty height)',
    { border: box.border, shadow: box['box-shadow'], background: box.background });
  const e = edges(tools);
  ok(e.left === rows.left && e.right === rows.right, 'gutter ' + gutter + ': the filter line is exactly as wide as the rows', { part: e, rows });
}
// the gutter the CSS keeps clear is the list's own, measured (offsetWidth - clientWidth: the scrollbar's room, whether it
// scrolls or not), written as --sp-gutter on the box before its width is taken
const SP = require(path.join(WEB, 'playback', 'shots-panel.js'));
ok(typeof SP.gutterOf === 'function', 'shots-panel.js gutterOf');
if (typeof SP.gutterOf === 'function') {
  ok(SP.gutterOf({ offsetWidth: 220, clientWidth: 203 }) === 17, 'a classic scrollbar: 17 px');
  ok(SP.gutterOf({ offsetWidth: 220, clientWidth: 220 }) === 0, 'an overlay scrollbar: none');
  ok(SP.gutterOf({}) === 0, 'not laid out: none');
}
const src = fs.readFileSync(path.join(WEB, 'playback', 'shots-panel.js'), 'utf8');
const fit = src.slice(src.indexOf('function fitWidth'), src.indexOf('function hide'));
ok(/setProperty\('--sp-gutter'/.test(fit) && fit.indexOf("setProperty('--sp-gutter'") < fit.indexOf('getBoundingClientRect'), 'fitWidth writes the gutter before it takes the width', fit);
// ---- 29.11 (the user on 1.41): the rows' count beside the direction filter ("11 by it · 1 on it") removed - no use, and it
// made the panel wider than its rows. The box is max-content: its width is the widest of its rows and its filter
// row (then also its head); the filter row's max-content now holds only the three buttons. Widths below are arithmetic over the real rules, text
// at ~0.55 em a character (estimates, marked), for a typical vehicle: name "Object 140", a 17 px gutter.
ok(!/sp-count/.test(css) && !/sp-count|count\.textContent/.test(src), 'no count element, rule or text left');
// ---- 29.11 (the user on 1.42): the title line (vehicle and player) removed - the team tile the list stands beside says it;
// the close cross ends the filter line. In a shot row the empty crits column (34 px; Replays decodes no crits) takes no
// room. Widths below are arithmetic over the real rules, text at ~0.55 em a character (estimates, marked), for a typical
// vehicle: name "Object 140", a 17 px gutter.
ok(!/sp-head|sp-title/.test(css) && !/sp-head|sp-title|title\.textContent/.test(src), 'no title line: no head or title element, rule or text left');
const crits = decls('.shots-panel .hit-crits[data-n="0"]');
ok(crits.display === 'none', 'an empty crits column takes no room in a shot row', crits);
// ---- 29.11 (the user on 1.43): "since the rows have no second vehicle the list kept its old width - the rows show empty
// room". The cause: the box is max-content, and its widest child was no longer a row but the filter line (three buttons -
// 'All' with its word - and the close cross: ~152 px against a row's ~79 px, computed below). Now: no 'All', no close cross
// (a short click outside closes the list), and the filter line asks for no width of its own (width 0; its min-width, a
// percentage, counts for nothing in the box's max-content) - so the box is as wide as its widest row, and the line is
// stretched to the rows' width. Widths: arithmetic over the real rules, a glyph ~0.6 em (estimates, marked).
ok(!/sp-close/.test(css) && !/sp-close|'✕'/.test(src), 'no close cross: no element, rule or text left');
ok(!/\['all', 'All'/.test(src) && /tools\.appendChild\(group\); box\.appendChild\(tools\);/.test(src), 'the filter line holds the two toggles alone');
const tools = decls('.sp-tools'), fb = decls('.shots-panel .filters button'), fl = decls('.shots-panel .filters');
ok(tools.width === '0' && /^calc\(100% - var\(--sp-gutter/.test(tools['min-width']), 'the filter line asks for no width; stretched to the rows (the box less the gutter)', tools);
ok(fb['min-width'] === '0' && /^1 1 0/.test(fb.flex) && fl['min-width'] === '0', 'the toggles share the line and may shrink', [fb, fl]);
const G = 17, GLYPH = 12 * 0.6;
const hit = decls('.shots-panel .hit'), out = parseFloat(decls('.hit-outcome')['min-width'] || '46') || 46;   // rows.css .hit-outcome
const rowInner = side(hit, 'padding', 'left') + side(hit, 'padding', 'right') + 1 + 3 + out;
// 29.11 after 1.44 (the user: 1.44's icon inside the row was a misunderstanding): the row holds no Bullba Hits room any
// more - the icon is an element of its own beside the shot under the pointer (playback.js pointShot, .shot-hits)
ok(!/sp-hits/.test(css) && !/sp-hits|hitsLink/.test(src), 'no Hits icon room in the row: no .sp-hits rule or element, no hitsLink option');
ok(decls('.shot-hits').position === 'fixed', 'the icon of its own: a fixed element over the page', decls('.shot-hits'));
const lineInner = rowInner - side(tools, 'padding', 'left') - side(tools, 'padding', 'right') - 2;
const toggle = side(fb, 'padding', 'left') + side(fb, 'padding', 'right') + 2 + GLYPH;
ok(2 * toggle + (parseFloat(fl.gap) || 0) <= lineInner, 'the two toggles fit in the narrowest row\'s width (computed)', [Math.round(2 * toggle + 4), Math.round(lineInner)]);
// a short click outside closes the list; a drag (the camera) does not (the scene's own click: 4 px, 400 ms)
ok(typeof SP.closeOutside === 'function', 'shots-panel.js closeOutside');
const P0 = { x: 100, y: 100, far: 0, t0: 1000 };
ok(SP.closeOutside(P0, 102, 101, 1200) === true, 'a short click (3 px, 200 ms): closes');
ok(SP.closeOutside(P0, 140, 100, 1200) === false, 'a drag (40 px): does not');
ok(SP.closeOutside({ x: 100, y: 100, far: 60, t0: 1000 }, 100, 100, 1200) === false, 'a drag that came back to its start: does not');
ok(SP.closeOutside(P0, 100, 100, 1600) === false, 'a long press (600 ms): does not');
ok(/target\.closest\('\.sp-btn, \.shot-hits'\)/.test(src) && /document\.addEventListener\('pointerup'/.test(src), 'a shots button (it toggles its own list) and the Bullba Hits icon beside a row are no outside');
// 29.11 after 1.44 (the user): an opened list scrolls to its moment - the newest lit shot, else the one nearest the replay's
// moment (revealKey); the row in view whole stays put, else it comes to the middle (revealScroll)
const RS = [{ key: 's0', t: 10 }, { key: 'h1', t: 20 }, { key: 's2', t: 30 }, { key: 's3', t: 40 }];
ok(SP.revealKey(RS, [{ key: 's2', at: 30.5 }, { key: 'h1', at: 31 }], 32) === 'h1', 'the newest lit (its chip\'s moment), whatever the order handed');
ok(SP.revealKey(RS, [{ key: 's3', at: 40, hover: true }, { key: 's0', at: 10 }], 12) === 's0', 'an entry there only for the hover does not count');
ok(SP.revealKey(RS, [{ key: 'zz', at: 50 }], 26) === 's2', 'nothing lit among the rows shown: the row nearest the moment');
ok(SP.revealKey(RS, [], 25) === 'h1' && SP.revealKey(RS, [], 1000) === 's3' && SP.revealKey([], [], 5) === null, 'a tie: the earlier; past the end: the last; no rows: none');
ok(SP.revealScroll(100, 300, 150, 30) === 100, 'a row in view whole: the list stays where it is');
ok(SP.revealScroll(100, 300, 600, 30) === 465 && SP.revealScroll(400, 300, 20, 30) === 0, 'a row out of view: to the middle, never above the top');
ok(/state\.reveal = true;\s*\/\/[^\n]*\n\s*if \(o\.changed\) o\.changed\(id\);/.test(src) && /if \(state\.reveal && !box\.hidden\) \{ state\.reveal = false; reveal\(t\); \}/.test(src), 'once per opening, on the page\'s next linked() (its refresh)');
// the arrows' tap (the user 12.12: "I tap incoming - outgoing goes off, incoming stays; I tap again - all are back")
const both = { incoming: true, outgoing: true };
ok(JSON.stringify(SP.dirsAfterTap(both, 'incoming')) === '{"incoming":true,"outgoing":false}', 'all on, incoming tapped: incoming alone');
ok(JSON.stringify(SP.dirsAfterTap(both, 'outgoing')) === '{"incoming":false,"outgoing":true}', 'all on, outgoing tapped: outgoing alone');
ok(JSON.stringify(SP.dirsAfterTap({ incoming: true, outgoing: false }, 'incoming')) === JSON.stringify(both), 'incoming alone, tapped again: all back');
ok(JSON.stringify(SP.dirsAfterTap({ incoming: false, outgoing: true }, 'outgoing')) === JSON.stringify(both), 'outgoing alone, tapped again: all back');
ok(JSON.stringify(SP.dirsAfterTap({ incoming: true, outgoing: false }, 'outgoing')) === '{"incoming":false,"outgoing":true}', 'incoming alone, the other arrow tapped: outgoing alone');
const td = src.slice(src.indexOf('function toggleDir'), src.indexOf('function filterWord'));
ok(/state\.dirs = dirsAfterTap\(state\.dirs, d\);/.test(td) && !/hide\(\)/.test(td), 'the tap handler takes the rule and never closes the list', td);
console.log('test_shots_panel_width: ' + checks + ' checks passed (narrowest row ' + Math.round(rowInner + G) + ' px with the gutter, two toggles ' + Math.round(2 * toggle + 4) + ' px; computed)');
