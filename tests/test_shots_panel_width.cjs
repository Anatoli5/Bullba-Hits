// The user's case (28.11.2026, the working tree after 1.38): in Bullba Replays' shots panel "the tiles got narrower but
// the panel itself stayed big: the backing of the menu and a shading stick out beyond the tiles and go their own way".
// 1.38 made the box as wide as its content (web/playback/shots-panel.css .shots-panel{width:max-content;max-width:300px},
// shots-panel.js fitWidth), but what is painted was not all as wide as the rows: the box's own frame and shadow
// (.shots-panel border + box-shadow) ran round the whole box - its full team-list height and the list's scrollbar room
// included -, the head and the filter row (.sp-head, .sp-tools, their --panel background) spanned the box's full width,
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
  const box = decls('.shots-panel'), head = decls('.sp-head'), tools = decls('.sp-tools'), list = decls('.sp-list');
  const inner = { left: borderW(box, 'left'), right: W - borderW(box, 'right') };   // the box's content edges
  // the rows: the list's content box, less its kept scrollbar gutter (stable: kept whether it scrolls or not)
  const keeps = /stable/.test(list['scrollbar-gutter'] || '');
  const rows = { left: inner.left + side(list, 'padding', 'left', gutter), right: inner.right - side(list, 'padding', 'right', gutter) - (keeps ? gutter : 0) };
  const edges = (d) => ({ left: inner.left + side(d, 'margin', 'left', gutter), right: inner.right - side(d, 'margin', 'right', gutter) });
  ok(!painted(box), 'gutter ' + gutter + ': the box itself paints nothing (no frame or shadow round the list area, its scrollbar room and its empty height)',
    { border: box.border, shadow: box['box-shadow'], background: box.background });
  for (const [name, d] of [['head', head], ['filter row', tools]]) {
    const e = edges(d);
    ok(e.left === rows.left && e.right === rows.right, 'gutter ' + gutter + ': the ' + name + ' is exactly as wide as the rows', { part: e, rows });
  }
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
// made the panel wider than its rows. The box is max-content: its width is the widest of its rows, its head and its filter
// row; the filter row's max-content now holds only the three buttons. Widths below are arithmetic over the real rules, text
// at ~0.55 em a character (estimates, marked), for a typical vehicle: name "Object 140", a 17 px gutter.
ok(!/sp-count/.test(css) && !/sp-count|count\.textContent/.test(src), 'no count element, rule or text left');
ok(/tools\.appendChild\(group\); box\.appendChild\(tools\);/.test(src), 'the filter row holds the filter group alone');
const EM = 0.55, G = 17;
const tools = decls('.sp-tools'), fb = decls('.shots-panel .filters button'), fl = decls('.shots-panel .filters');
const btn = (chars) => Math.max(parseFloat(fb['min-width']) || 0, side(fb, 'padding', 'left') + side(fb, 'padding', 'right') + 2 + chars * 12 * EM);
const filtersW = btn(3) + btn(1) + btn(1) + 2 * (parseFloat(fl.gap) || 0);
const toolsFrame = side(tools, 'padding', 'left') + side(tools, 'padding', 'right') + 2 + G;   // padding, the 1 px frame each side, the gutter margin
const countW = '11 by it · 1 on it'.length * 11 * EM, toolsGap = parseFloat(tools.gap) || 0;
const toolsBefore = toolsFrame + filtersW + toolsGap + countW, toolsAfter = toolsFrame + filtersW;
const hitR = { pad: 5 + 4, border: 1 + 3 }, rowW = hitR.pad + hitR.border + 'Object 140'.length * 12 * EM + 4 + 34 + 4 + 6 + 46 + G;  // tile, crits column, outcome
const titleAsks = decls('.sp-title').width === '0' ? 0 : 'Object 140 · Nickname_1234'.length * 12 * EM;   // the title's share of the max-content
const headBefore = 6 + 9 + 2 + 'Object 140 · Nickname_1234'.length * 12 * EM + 6 + 24 + G;   // padding, frame, title, gap, close
const headW = 6 + 9 + 2 + titleAsks + 6 + 24 + G;
ok(titleAsks === 0, 'the title of the head asks for no width (ellipsizes at the width of the rows; its tooltip has the words)');
const before = Math.min(300, Math.max(rowW, headBefore, toolsBefore)), after = Math.min(300, Math.max(rowW, headW, toolsAfter));
ok(toolsAfter < rowW, 'the filter row no longer needs more than a typical row (computed)', [Math.round(toolsAfter), Math.round(rowW)]);
ok(after < before, 'the panel narrower than with the count (computed)', [Math.round(before), Math.round(after)]);
console.log('test_shots_panel_width: ' + checks + ' checks passed (typical panel width ' + Math.round(before) + ' px with the count, ' + Math.round(after) +
  ' px without; filter row ' + Math.round(toolsBefore) + ' -> ' + Math.round(toolsAfter) + ' px, row ' + Math.round(rowW) + ', head ' + Math.round(headBefore) + ' -> ' + Math.round(headW) + '; computed)');
