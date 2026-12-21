// D-139 (the user's case, Hits 1.49, 10.12): with both characteristics panels on screen, the extended view of one of them
// was drawn across the other vehicle's panel - and under it, so it could not be read. The extended view was a popover of
// up to min(70vh, 560 px) laid out as if its panel stood alone. His decision (10.12, again 17.12): no separate extended
// panel - the switch grows the SAME panel in place; two extended panels never cover each other. In the same change
// (backlog 162) the Config control moves onto the panel's first line, after the mode button and before the switch,
// under the panel's one "?".
// Checked here, at the level of the page's other tests (pure code cut out of web/app.js, the markup read as text):
// - ttxShare, the one rule that gives each extended view its height, on his case and on both panels extended: the
//   shooter's panel (top-right) and the target's (bottom-right) keep the gap between them whatever they show;
// - the extended view is part of the panel, not a popover; the switch is a pressed/unpressed button;
// - the first line: mode button, Config, the switch, one "?" naming Config; no "?" of the shooter's row names Config;
// - the layout pass runs the rule; the target's copy of the panel has no Config.
'use strict';
const fs = require('fs'), path = require('path');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const WEB = path.join(__dirname, '..', 'web');
const app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
let failures = 0, passed = 0;
function ok(name, cond, extra) {
  if (cond) { passed++; console.log('ok   ' + name); } else { failures++; console.log('FAIL ' + name + (extra !== undefined ? ' - ' + extra : '')); }
}
function take(name) { try { return takeFunction(app, name); } catch (e) { return ''; } }

const shareSrc = take('ttxShare');
ok('web/app.js has ttxShare, the one rule of the extended views\' heights', !!shareSrc);
const ttxShare = shareSrc ? new Function(shareSrc + '\nreturn ttxShare;')() : function () { return {top: Infinity, bottom: Infinity}; };

// Lays the two panels out as the page does: the shooter's anchored at its top, the target's at its bottom; an extended
// view takes its natural height up to what the rule gives it. Returns the two boxes, top and bottom edges.
const GAP = 10;
function place(top, bottom, room) {
  const lim = ttxShare(room, top, bottom, GAP);
  const h = function (p, l) { return p.fixed + Math.min(p.full || 0, l); };
  const a = {top: 0, bottom: h(top, lim.top)}, b = {bottom: room, top: room - h(bottom, lim.bottom)};
  return {a: a, b: b, lim: lim};
}
// His case, rebuilt (his figures were not recorded): a scene of 640 px between the shooter panel's top and the target
// panel's bottom, both compact panels 118 px high, the shooter's extended view 520 px of rows - it does not fit.
const compact = 118, fullRows = 520, room = 640;
let r = place({fixed: compact, full: fullRows}, {fixed: compact, full: 0}, room);
ok('his case: the shooter\'s extended panel ends above the target\'s panel, with the gap', r.a.bottom + GAP <= r.b.top + 1e-9, JSON.stringify(r));
ok('his case: the extended view takes all the room it has (a scroll for the rest)', Math.abs(r.a.bottom + GAP - r.b.top) < 1.01 && r.lim.top < fullRows, JSON.stringify(r));
ok('his case: the target\'s panel keeps its whole height', r.b.top === room - compact);
// The same with the roles turned: the target's panel extended upward.
r = place({fixed: compact, full: 0}, {fixed: compact, full: fullRows}, room);
ok('the target\'s extended panel ends below the shooter\'s panel, with the gap', r.a.bottom + GAP <= r.b.top + 1e-9, JSON.stringify(r));
// Both extended: the room is shared, neither covers the other; a short view keeps its whole and the other takes the rest.
r = place({fixed: compact, full: fullRows}, {fixed: compact, full: fullRows}, room);
ok('both extended: no overlap', r.a.bottom + GAP <= r.b.top + 1e-9, JSON.stringify(r));
ok('both extended: the room halved between two long views', Math.abs(r.lim.top - r.lim.bottom) <= 1, JSON.stringify(r.lim));
r = place({fixed: compact, full: 90}, {fixed: compact, full: fullRows}, room);
ok('both extended: a short view whole, the long one the rest', r.lim.top >= 90 && r.a.bottom + GAP <= r.b.top + 1e-9 && Math.abs(r.a.bottom + GAP - r.b.top) < 1.01, JSON.stringify(r));
// A tall scene: both whole, no limit.
r = place({fixed: compact, full: fullRows}, {fixed: compact, full: fullRows}, 1400);
ok('a tall scene: both extended views whole', r.lim.top >= fullRows && r.lim.bottom >= fullRows, JSON.stringify(r.lim));
// Too little room: never a negative height.
r = place({fixed: 300, full: fullRows}, {fixed: 300, full: fullRows}, 500);
ok('too little room: no negative height', r.lim.top >= 0 && r.lim.bottom >= 0, JSON.stringify(r.lim));

// THE MARKUP. The shooter's panel as index.html holds it (the target's is its copy).
const at = html.indexOf('id="ttx-panel"'), end = html.indexOf('<div id="ttx-compact"', at);
const panel = at >= 0 ? html.slice(at, html.indexOf('</div></div></div>', end) + 18) : '';
const toolsAt = panel.indexOf('id="ttx-tools"'), tools = panel.slice(toolsAt, panel.indexOf('<div class="ttx-head"', toolsAt));
ok('the extended view is in the panel, not a popover', /<div[^>]*id="ttx-full"/.test(panel) && !/toolbar-popover[^"]*ttx-full|id="ttx-full"[^>]*toolbar-popover/.test(panel)
   && !/<details[^>]*id="ttx-more"/.test(panel) && panel.indexOf('id="ttx-full"') > panel.indexOf('id="ttx-compact"'));
ok('the switch is a button with a pressed state', /<button[^>]*id="ttx-more-button"[^>]*aria-pressed="false"/.test(tools), tools.slice(0, 200));
const pos = ['id="ttx-mode"', 'id="aim-config"', 'id="ttx-more-button"', 'class="help-dot"'].map(function (s) { return tools.indexOf(s); });
ok('the first line: mode button, Config, the switch, "?"', pos.every(function (x, k) { return x >= 0 && (k === 0 || x > pos[k - 1]); }), JSON.stringify(pos));
ok('one "?" on the line, and it names Config', (tools.match(/class="help-dot"/g) || []).length === 1 && /data-help-for="[^"]*\baim-config\b/.test(tools));
const rowDots = (html.match(/<button[^>]*class="help-dot[^"]*"[^>]*data-help-for="[^"]*"/g) || []).filter(function (d) { return /\baim-config\b/.test(d); });
ok('no other "?" of the page names Config', rowDots.length === 1, rowDots.join(' | '));
ok('Config is no longer in the shooter\'s row', html.indexOf('id="aim-config"') > html.indexOf('id="ttx-panel"'));

// THE PAGE'S CODE: the layout pass runs the rule; the target's copy drops Config.
ok('the layout pass runs the rule', /ttxShare\(/.test(take('layoutTtxShare')) && /layoutTtxShare\(\)/.test(take('layoutFrame')));
// Since 21.12 (BACKLOG 162, the user: Config for both vehicles) the target's copy keeps its own Config and On/Off, its
// popover emptied (the one content moves in when it opens - aimHostTo); its "?" names them.
ok('the target\'s panel has its own Config, its popover empty', /aim-config-body-target/.test(take('ttxCloneTarget')) && /replaceChildren\(\)/.test(take('ttxCloneTarget'))
   && !/cfg\.remove\(\)/.test(take('ttxCloneTarget')));
ok('the panel\'s line carries Config\'s On/Off right after Config', tools.indexOf('id="aim-config-on"') > tools.indexOf('id="aim-config"') && tools.indexOf('id="aim-config-on"') < tools.indexOf('id="ttx-more-button"'));

// REMEMBERED BETWEEN SESSIONS (the user 17.12): each panel's short / extended state rides in the page's settings box
// (field `ttx`), is written by the switch's click and put back once at the start - only a stored `true` extends a panel.
const restoreSrc = take('ttxExtendedRestore');
ok('web/app.js has ttxExtendedRestore', !!restoreSrc);
function restored(stored) {
  const SH = {}, TG = {}, set = [];
  let side = null;
  if (!restoreSrc) return null;
  new Function('settingStore', 'ttxWith', 'ttxSetExtended', 'TTX_SHOOTER', 'TTX_TARGET', restoreSrc + '\nttxExtendedRestore();')(
    {field: function (name) { return name === 'ttx' ? stored : undefined; }},
    function (s, fn) { side = s; try { return fn(); } finally { side = null; } },
    function (on) { set.push((side === SH ? 'shooter' : side === TG ? 'target' : '?') + ':' + on); }, SH, TG);
  return set.join(' ');
}
ok('a stored extended shooter panel opens extended, the target stays short', restored({shooter: true, target: false}) === 'shooter:true', restored({shooter: true, target: false}));
ok('both stored extended: both open extended', restored({shooter: true, target: true}) === 'shooter:true target:true');
ok('nothing stored, or not a pair of flags: both short', restored(undefined) === '' && restored('yes') === '' && restored({shooter: 1, target: 'true'}) === '');
ok('the store writes the two states and the click saves', /ttx:ttxExtendedStored\(\)/.test(app) && /ttxSetExtended\(!ttxExtended\(\)\); \}\); persistSettings\(\);/.test(app)
   && /restoreSettings\(\);\s*ttxExtendedRestore\(\);/.test(app));
const css = fs.readFileSync(path.join(WEB, 'style.css'), 'utf8');
ok('the extended panel keeps the panel\'s own background', !/data-extended/.test(css) && !/data-extended/.test(app));

console.log((failures ? 'FAILED ' + failures : 'all') + ' of ' + (passed + failures) + ' checks' + (failures ? '' : ' passed'));
process.exit(failures ? 1 : 0);
