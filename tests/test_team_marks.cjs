// The Replays team tiles (29.11.2026 after 1.42, the user rejected 1.42's marks ON the tile), on the REAL code of
// web/playback/shots-panel.js, web/playback/playback.js and web/hit-rows.js:
// (1) off the tile: no in/out arrow, no action icons; the way to Bullba Hits is ONE button in the shot view's control part;
// (2) a state mark on every tile from one owner (playback.js tileState: hpAt / sight / the minimap place) - on the minimap
//     only, not spotted, destroyed; none for a vehicle drawn in the world; the grey look from the same word;
// (3) shot chips beside the tile: at the shooter from the shot's moment, at the vehicle hit from the hit's moment, a shot
//     with no known target at its shooter only (arrow alone until a result is known); fading over FADE s of the REPLAY's
//     clock (pause freezes, a seek back brings it back); at most CHIPS, newest first, the row closing up;
// (4) the shots button glows whole at the vehicle's shot and cools down over FADE; its frame = its list open;
// (5) shots list rows: no tile of the other vehicle (hit-rows.js o.tile false; Hits' rows unchanged), the hover lights the
//     other vehicle's tile, the time m:ss.s, the rows of the chips lit now 'linked'.
// Part 2 (skipped without tests/fixtures-local/follow-wrecks-2026-11-23): on two recorded battles, the most chips at once.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm'), zlib = require('zlib');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const PBSRC = read('playback/playback.js'), SVSRC = read('playback/shot-view.js'), SPSRC = read('playback/shots-panel.js'), HTML = read('playback.html');
const CSS = read('playback/shots-panel.css'), ROWS_CSS = read('rows.css'), SV_CSS = read('playback/shot-view.css');
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }
function rule(css, sel) {
  const re = /([^{}]+)\{([^}]*)\}/g; let m; const out = {};
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  while ((m = re.exec(clean))) {
    if (!m[1].split(',').map((x) => x.trim()).includes(sel)) continue;
    m[2].split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
  }
  return out;
}
// a little DOM for hit-rows.js's builders
function el(tag) {
  const e = { tagName: String(tag).toUpperCase(), children: [], attr: {}, className: '', textContent: '', style: { setProperty(k, v) { this[k] = v; } },
    setAttribute(k, v) { this.attr[k] = String(v); }, getAttribute(k) { return k in this.attr ? this.attr[k] : null; },
    appendChild(c) { this.children.push(c); return c; }, insertBefore(c) { this.children.unshift(c); return c; } };
  e.classList = { add(k) { e.className = (e.className + ' ' + k).trim(); }, toggle() {} };
  return e;
}
const box = { document: { createElement: el } };
box.window = box;
vm.runInNewContext(read('shot-context.js'), box);
vm.runInNewContext(read('hit-rows.js'), box);
vm.runInNewContext(read('playback/shots-panel.js'), box);
const R = box.BullbaRows, SP = box.BullbaShotsPanel;

// ---- a synthetic battle: its table of shots and hits given (linkHits keeps it on the battle) ------------------------------
// vehicle 1 fires at 10 (its hit on 2 at 10.3, 150 HP), 11 (no hit), 12, 13, 13.5; vehicle 2 hits 3 at 20 with no tracer of
// his (no penetration); a vehicle the replay does not name hits 1 at 30 (50 HP)
function shot(t, shooter, tEnd) { return [t, shooter, 0, 0, 0, 0, 100, 0, 0, 9.81, tEnd, 30, 0, 0, 0, 105, 'id' + t]; }
function battle() {
  const b = { shots: [shot(10, 1, 10.3), shot(11, 1, 11.2), shot(12, 1, 12.2), shot(13, 1, 13.2), shot(13.5, 1, 13.7)],
    hitEvents: [[10.3, 2, 1, 150, [[4, 100, 0]]], [20, 3, 2, 0, [[3, 100, 0]]], [30, 1, -1, 50, [[4, 100, 0]]]],
    vehicles: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  Object.defineProperty(b, '_shotLinks', { value: { hitShot: [0, -1, -1], shotHits: { 0: [0] }, hitWhy: [null, 'no tracer', 'no tracer'], shotWhy: [], placeKnown: [], contactAt: null },
    enumerable: false, configurable: true });
  return b;
}
const B = battle();
const at = (t) => { const c = SP.chips(B, t), out = {}; Object.keys(c).forEach((id) => { out[id] = Array.from(c[id], (x) => x.key); }); return out; };

ok('the chips\' two guesses are named constants: FADE ' + SP.FADE + ' s, CHIPS ' + SP.CHIPS, () => {
  assert.strictEqual(SP.FADE, 4); assert.strictEqual(SP.CHIPS, 4);
  assert.ok(/var FADE = 4, CHIPS = 4;/.test(SPSRC));
});
ok('(3) a chip at the shooter from the shot\'s moment, the arrow alone until its hit\'s moment', () => {
  assert.deepStrictEqual(at(9.99), {});
  const c = SP.chips(B, 10)[1];
  assert.deepStrictEqual([c.length, c[0].key, c[0].view, c[0].hit, c[0].fade], [1, 'os0', 'outgoing', null, 1]);
  assert.strictEqual(SP.chipFigure(c[0]), '', 'no result known yet: the arrow alone');
  assert.ok(!SP.chips(B, 10)[2], 'the vehicle hit: nothing before the hit');
});
ok('(3) at the hit\'s moment: the shooter\'s chip shows the damage, the vehicle hit gets its chip', () => {
  const c = SP.chips(B, 10.3);
  assert.strictEqual(SP.chipFigure(c[1][0]), '−150');
  assert.deepStrictEqual([c[2][0].key, c[2][0].view, c[2][0].fade, SP.chipFigure(c[2][0])], ['ih0', 'incoming', 1, '−150']);
});
ok('(3) a shot with no known target: at its shooter only, the arrow alone for good', () => {
  const c = SP.chips(B, 11.5);
  assert.deepStrictEqual(Array.from(c[1], (x) => x.key), ['os1', 'os0']);
  assert.strictEqual(c[1][0].hit, null); assert.strictEqual(SP.chipFigure(c[1][0]), '');
  assert.deepStrictEqual(Object.keys(c).sort(), ['1', '2'], 'nobody else (2 keeps its chip of 10.3)');
});
ok('(3) a hit with no tracer: the outgoing chip at the shooter and the incoming one at the vehicle hit, the result glyph without damage', () => {
  const c = SP.chips(B, 20);
  assert.deepStrictEqual([c[2][0].key, c[3][0].key], ['oh1', 'ih1']);
  assert.strictEqual(SP.chipFigure(c[3][0]), R.resultIcon({ damage: 0, points: [{ effect: 3 }] }).replace(/▰ ?/, ''));
  assert.strictEqual(SP.chipFigure(c[3][0]), '×');
});
ok('(3) a shooter the replay does not name: the chip at the vehicle hit only', () => {
  assert.deepStrictEqual(at(30), { 1: ['ih2'] });
});
ok('(3) the fade: whole at the moment, linear to nothing over FADE s of the replay, gone at FADE', () => {
  const f = (t, id, key) => (SP.chips(B, t)[id] || []).filter((x) => x.key === key).map((x) => x.fade)[0];
  assert.strictEqual(f(10, 1, 'os0'), 1);
  assert.strictEqual(f(12, 1, 'os0'), 0.5);
  assert.ok(Math.abs(f(13.4, 1, 'os0') - 0.15) < 1e-9);
  assert.strictEqual(f(14, 1, 'os0'), undefined, 'at FADE: gone');
});
ok('(3) the replay\'s clock, not the wall\'s: the same moment twice (pause) and after a seek back gives the same chips', () => {
  const a = JSON.stringify(SP.chips(B, 12.25));
  SP.chips(B, 30); SP.chips(B, 0);
  assert.strictEqual(JSON.stringify(SP.chips(B, 12.25)), a);
});
ok('(3) at most CHIPS, newest first; when the oldest is gone the row closes up', () => {
  assert.deepStrictEqual(at(13.6)[1], ['os4', 'os3', 'os2', 'os1'], 'five in their window: the newest four');
  assert.deepStrictEqual(at(15.05)[1], ['os4', 'os3', 'os2'], 'the shot of 11 faded: three, in the same order');
  assert.deepStrictEqual(at(17.6), {});
});
ok('(4) the shots button\'s glow: 1 at the vehicle\'s shot, cooling over FADE, 0 without; its own shots only', () => {
  assert.strictEqual(SP.heat(B, 9.9, 1), 0);
  assert.strictEqual(SP.heat(B, 10, 1), 1);
  assert.strictEqual(SP.heat(B, 11.5, 1), 0.875);
  assert.strictEqual(SP.heat(B, 17.5, 1), 0, 'the last shot (13.5) cooled down');
  assert.strictEqual(SP.heat(B, 30, 1), 0, 'hit, not firing: no glow');
  assert.strictEqual(SP.heat(B, 20, 2), 1, 'a hit with no tracer is its shooter\'s shot too');
  assert.strictEqual(SP.heat(B, 20, 9), 0, 'a vehicle with no rows');
});
ok('(4) light: the frame = its list open, the glow = --heat, each on its own', () => {
  const b = el('button'), cls = new Set();
  b.classList = { toggle(k, on) { if (on) cls.add(k); else cls.delete(k); } };
  SP.light(b, true, 0); assert.deepStrictEqual([cls.has('on'), b.attr['aria-pressed'], b.style['--heat']], [true, 'true', '0']);
  SP.light(b, false, 0.5); assert.deepStrictEqual([cls.has('on'), b.attr['aria-pressed'], b.style['--heat']], [false, 'false', '0.500']);
  SP.light(b, true, 2); assert.strictEqual(b.style['--heat'], '1.000');
  const btn = rule(CSS, '.sp-btn'), on = rule(CSS, '.sp-btn.on');
  assert.ok(/var\(--heat, 0\)/.test(btn['box-shadow']) && /rgba\(234,195,110/.test(btn['box-shadow']), 'the whole button glows by --heat (the gold)');
  assert.ok(on['border-color'] === 'var(--ctl-frame-press)' && on.background === 'var(--ctl-press)', JSON.stringify(on));
  assert.ok(!/\.sp-btn\.shot/.test(CSS), 'the inner icon\'s light of 1.42 is gone');
  assert.ok(/BullbaShotsPanel\.light\(row\.hb, open === r\.v\.id, battle \? BullbaShotsPanel\.heat\(battle, t, r\.v\.id\) : 0\)/.test(takeFunction(PBSRC, 'renderList')));
});

// ---- (2) the state mark ----------------------------------------------------------------------------------------------
const PB = require(path.join(WEB, 'playback', 'battle.js'));
// a vehicle drawn 30-50 s; the arena list's minimap place at 52 (spotted far away), not spotted (-32768: NaN) from 58
const V = { sight: [[30, 50]], mini: [52, 100, 100, 58, NaN, NaN], nm: 2 };
function tile(t, o) {
  o = o || {};
  const env = { PlaybackBattle: { lifeAt: () => (o.life === false ? null : {}), sightAt: PB.sightAt, miniAt: PB.miniAt }, t, rowHp: () => (o.hp === undefined ? 500 : o.hp), tBattle: 0 };
  const fns = ['fmt', 'tileState', 'outWhy'].map((n) => takeFunction(PBSRC, n)).join('\n');
  const r = { v: V, visible: o.visible === undefined ? (t >= 30 && t < 50) : o.visible };
  return new Function('r', ...Object.keys(env), fns + '\nvar s = tileState(r); return { state: s, why: s === "world" ? "" : outWhy(r, s) };')(r, ...Object.values(env));
}
ok('(2) the state from the three sources: drawn - no mark; minimap only; not spotted; destroyed', () => {
  assert.strictEqual(tile(35).state, 'world');
  assert.strictEqual(tile(55).state, 'minimap');
  assert.strictEqual(tile(60).state, 'none', 'the list\'s word "not spotted" after its place');
  assert.strictEqual(tile(20).state, 'none', 'never placed yet');
  assert.strictEqual(tile(35, { hp: 0 }).state, 'dead', 'destroyed wins over drawn');
  assert.strictEqual(tile(60, { hp: 0 }).state, 'dead');
  assert.strictEqual(tile(35, { life: false, visible: false }).state, 'none', 'not in the battle yet: no place');
  assert.strictEqual(tile(40, { visible: false }).state, 'none', 'in sight but not placed: no place');
});
ok('(2) each mark\'s words in the project form (title; one sentence; points)', () => {
  assert.ok(/^On the minimap only\n[^\n]+\.\n• /.test(tile(55).why), tile(55).why);
  assert.ok(/^Not spotted\n[^\n]+\.\n• /.test(tile(60).why), tile(60).why);
  assert.ok(/^Destroyed\n[^\n]+\.\n• /.test(tile(35, { hp: 0 }).why));
  assert.ok(/^Not spotted yet\n/.test(tile(20).why) && /^Not in the battle yet\n/.test(tile(35, { life: false, visible: false }).why) && /^No position\n/.test(tile(40, { visible: false }).why));
});
ok('(2) one owner: renderList takes the grey look, the dead look and the mark from tileState; small drawings, no text', () => {
  const rl = takeFunction(PBSRC, 'renderList');
  assert.ok(/state = tileState\(r\)/.test(rl));
  assert.ok(/\(state === 'minimap' \|\| state === 'none' \? ' out' : ''\) \+ \(state === 'dead' \? ' dead' : ''\)/.test(rl), 'the grey and dead looks from the state');
  assert.ok(/row\.mark\.setAttribute\('data-state', state\); row\.mark\.innerHTML = STATE_ICON\[state\]/.test(rl));
  assert.ok(!/r\.visible \? '' : ' out'/.test(rl), 'no second owner of the grey look');
  const icons = /var STATE_ICON = \{([\s\S]*?)\n  \};/.exec(PBSRC)[1];
  assert.ok(/minimap: '<svg/.test(icons) && /none: '<svg/.test(icons) && /dead: '<svg/.test(icons) && !/world/.test(icons));
  assert.ok(rule(HTML, '.veh-state[data-state=dead]').color === 'var(--red)', 'destroyed: a red cross');
  assert.ok(/flex:0 0 12px/.test(HTML.slice(HTML.indexOf('.veh-state {'))), 'its room kept: nothing in the tile moves');
  assert.ok(!/sixth|onObservedByEnemy/i.test(takeFunction(PBSRC, 'tileState')), 'no sixth-sense state');
});

// ---- (1) off the tile ---------------------------------------------------------------------------------------------------
ok('(1) no arrow and no action icons on the tile; the 1.42 model (firing / marks / tileMarks / shotActions) gone', () => {
  for (const x of ['veh-shot', 'veh-acts', 'veh-out']) assert.ok(!HTML.includes(x) && !PBSRC.includes(x) && !ROWS_CSS.includes(x), x);
  assert.ok(!/function (tileMarks|shotActions|showInList)\(/.test(PBSRC));
  assert.ok(!/function (firing|marks|litUntil)\(|LIT_MIN/.test(SPSRC));
});
ok('(1) the way to Bullba Hits: ONE button in the shot view\'s control part, shown when Hits has the shot', () => {
  assert.ok(/var hitsSlot = node\('span', undefined, 'sv-hits'\); hitsSlot\.hidden = true;/.test(SVSRC));
  assert.ok(/top\.appendChild\(hitsSlot\);/.test(SVSRC) && /S\.row = row; S\.hitT = h \? h\.t : null; fillHits\(row\);/.test(SVSRC));
  assert.ok(/hitsSlot\.hidden = !a;/.test(SVSRC) && /fillHits\(null\)/.test(SVSRC));
  assert.ok(/hitsLink: function \(row\) \{ var id = panel \? panel\.shown\(\) : null; return hitsLink\(row, id != null \? id : row\.shooter\); \}/.test(takeFunction(PBSRC, 'shotViewer')));
  // 29.11 after 1.43: the shots list's rows use the same owner (a 'span' inside the row's button)
  assert.strictEqual((PBSRC.match(/hitsLink\(/g) || []).length, 3, 'one definition, two users: the shot view and the shots list');
  assert.ok(/hitsLink: function \(row, id\) \{ return hitsLink\(row, id, 'span'\); \}/.test(takeFunction(PBSRC, 'shotsPanel')));
  assert.ok(rule(SV_CSS, '.sv-hits[hidden]').display === 'none');
});
// the link the button builds: the existing widget and handler (hitsKnown, shotParam, hitsOpener)
function links(o) {
  const made = [], R2 = { openLink(name, title, open, tag, icon) { const a = { name, title, open, tag, icon, attr: {}, setAttribute(k, v) { this.attr[k] = v; } }; made.push(a); return a; } };
  const loc = { href: '' }, sent = [];
  const host = { game: !!o.game, canSend: () => !!o.game, send(c, p) { sent.push([c, p]); return Promise.resolve(); } };
  const env = { BullbaRows: R2, INDEX: o.index, BID: 'b1', battle: { meta: { serverStart: 1000 } }, host, BASE: '../', location: loc };
  const kit = new Function(...Object.keys(env), ['hitsKnown', 'shotParam', 'hitsOpener', 'hitsLink'].map((n) => takeFunction(PBSRC, n)).join('\n') + '\nreturn { hitsLink: hitsLink };')(...Object.values(env));
  return { kit, loc, sent };
}
const hitRow = { view: 'outgoing', shooter: 5, target: 6, key: 's3', shot: { index: 3, shotId: '77' }, hits: [{ t: 12.5, attacker: 5, target: 6, damage: 200, points: [] }] };
ok('(1) the button only when Hits can show the shot (its battle in Hits\' index, a hit); the link it builds', () => {
  assert.strictEqual(links({ index: { battles: [] } }).kit.hitsLink(hitRow, 5), null, 'Hits does not have the battle');
  assert.strictEqual(links({ index: { battles: [{ id: 'b1' }] } }).kit.hitsLink({ view: 'outgoing', shooter: 5, key: 's4', shot: null, hits: [] }, 5), null, 'no hit');
  const k = links({ index: { battles: [{ id: 'b1' }] } }), a = k.kit.hitsLink(hitRow, 5);
  assert.ok(a && a.icon === 'menu-icon.png' && 'data-tip-own' in a.attr);
  a.open(); assert.strictEqual(k.loc.href, '../Viewer.html#battle=b1&at=1012.5&attacker=5&target=6&focus=5&shotId=77');
  const g = links({ index: { battles: [{ id: 'b1' }] }, game: true });
  g.kit.hitsLink(hitRow, 6).open();
  assert.deepStrictEqual(g.sent[0], ['bullba_hits', { action: 'openHits', battleId: 'b1', at: 1012.5, attacker: 5, target: 6, focus: 6, shotIndex: 3, shotId: '77' }]);
});

// ---- (3) the chips on the page ---------------------------------------------------------------------------------------
ok('(3) the chips beside the tile: a strip of its own on the scene\'s side, one slot per row, newest nearest the tile', () => {
  const rl = takeFunction(PBSRC, 'renderList');
  assert.ok(/var ch = battle \? BullbaShotsPanel\.chips\(battle, t\) : \{\}/.test(rl) && /paintChips\(row, ch\[r\.v\.id\] \|\| \[\]\);/.test(rl) && /placeChips\(\);/.test(rl));
  assert.ok(/var chipsOwn = chipBox\('own', boxOwn\), chipsEnemy = chipBox\('enemy', boxEnemy\);/.test(rl));
  assert.ok(rule(HTML, '.tchips')['pointer-events'] === 'none' && rule(HTML, '.veh-chip')['pointer-events'] === 'auto', 'only the chips take the pointer');
  assert.ok(rule(HTML, '.tchips.enemy .chip-row')['flex-direction'] === 'row-reverse', 'the mirrored list: the newest at its right, by the tile');
  const pc = takeFunction(PBSRC, 'placeChips');
  assert.ok(/box\.style\.right = \(pw - left \+ GAP\)/.test(pc) && /box\.style\.left = \(left \+ w \+ GAP\)/.test(pc));
});
ok('(3) a chip: the arrow and the figure in its shot\'s colours, its opacity its fade, its click the shot view (playRow)', () => {
  const ce = takeFunction(PBSRC, 'chipEl'), pc = takeFunction(PBSRC, 'paintChips');
  assert.ok(/BullbaRows\.dirGlyph\(c\.view\)/.test(ce) && /BullbaShotsPanel\.chipFigure\(c\)/.test(ce) && /sideOf\(c\.row\.shooter\)/.test(ce));
  assert.ok(/playRow\(c\.row\)/.test(ce));
  // 29.11 after 1.43 (the user): the fade as --fade, so the hover shows the chip whole and the fade comes back after it
  assert.ok(/list\[i\]\.fade\.toFixed\(2\)/.test(pc) && /setProperty\('--fade', o\)/.test(pc) && !/style\.opacity/.test(pc));
  assert.strictEqual(rule(HTML, '.veh-chip').opacity, 'var(--fade, 1)');
  const hv = rule(HTML, '.veh-chip:hover');
  assert.ok(hv.opacity === '1' && hv.background === 'var(--ctl-fill-hover)' && hv['border-color'] === 'var(--ctl-frame-hover)', 'hover: whole, the lighter background and frame ' + JSON.stringify(hv));
  assert.ok(/\.veh-chip\[data-side=enemy\] \.chip-dir/.test(ROWS_CSS), 'the rows\' colour rule');
  assert.ok(/function playRow\(row, j\) \{\s*var sv = shotViewer\(\);\s*if \(sv\) \{ setFollow\(null\); sv\.open\(row\); return; \}/.test(PBSRC));
});

// ---- (5) the shots list ----------------------------------------------------------------------------------------------
// 29.11 after 1.43 (the user: tiles elsewhere carry the flag): the team tile (the compact tile) carries its nation's flag,
// the one picture rows.css draws for every tile, dimmed by the one rule that dims the shots list's
ok('(2b) the team tile carries the nation flag, dimmed as the shots list\'s; its lines over it', () => {
  const t = R.vehicleTile({ name: 'T-34', level: 5, 'class': 'mediumTank', nation: 'ussr' }, true, { compact: true, player: 'p' });
  assert.strictEqual(t.attr['data-nation'], 'ussr');
  const dim = rule(CSS, '.tlist .vehicle-tile::before');
  assert.ok(dim.opacity === '.14' && dim.filter === 'saturate(.45)' && JSON.stringify(dim) === JSON.stringify(rule(CSS, '.shots-panel .vehicle-tile::before')), JSON.stringify(dim));
  assert.ok(rule(ROWS_CSS, '.vehicle-tile.compact .vt-line').position === 'relative' && rule(ROWS_CSS, '.vehicle-tile.compact .vt-player').position === 'relative');
});
ok('(5) a row without the other vehicle\'s tile (o.tile false); Hits\' rows keep theirs', () => {
  const without = R.hitRow({ damage: 150, points: [] }, 'outgoing', null, { tile: false, time: '0:12.3' });
  assert.deepStrictEqual(without.children.map((c) => c.className), ['hit-crits', 'hit-outcome']);
  assert.strictEqual(without.attr['data-tile'], 'none');
  const hits = R.hitRow({ damage: 150, points: [] }, 'outgoing', { name: 'T-34' }, { time: '1:02' });
  assert.deepStrictEqual(hits.children.map((c) => c.className), ['vehicle-tile', 'hit-crits', 'hit-outcome'], 'Hits passes no option: its tile stays');
  assert.ok(/R\.hitRow\(shown, row\.view, null, \{ tile: false,/.test(SPSRC));
});
ok('(5) the row\'s hover lights the other vehicle\'s team tile ("linked"); leaving or closing clears it', () => {
  assert.ok(/b0\.onmouseenter = function \(\) \{ if \(o\.hover\) o\.hover\(id2\); \};/.test(SPSRC) && /b0\.onmouseleave = function \(\) \{ if \(o\.hover\) o\.hover\(null\); \};/.test(SPSRC));
  assert.ok(/function hide\(\) \{[^}]*o\.hover\(null\)/.test(SPSRC));
  assert.ok(/hover: function \(id\) \{ linkTile\(id\); \}/.test(PBSRC));
  const rows = [{ r: { v: { id: 1 } }, el: { cls: new Set() } }, { r: { v: { id: 2 } }, el: { cls: new Set() } }];
  rows.forEach((x) => { x.el.classList = { toggle(k, on) { if (on) x.el.cls.add(k); else x.el.cls.delete(k); } }; });
  const lt = new Function('listRows', 'var linkedId = null;\n' + takeFunction(PBSRC, 'linkTile') + '\nreturn linkTile;')(rows);
  lt(2); assert.deepStrictEqual(rows.map((x) => x.el.cls.has('linked')), [false, true]);
  lt(null); assert.deepStrictEqual(rows.map((x) => x.el.cls.has('linked')), [false, false]);
  // 29.11 after 1.43 (the user rejected 1.43's gold frame): linked = the hover's lighter background, the frame as it is
  const clean = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.veh\.linked \.veh-tile\s*\{/.test(clean), 'no frame rule of its own for a linked tile');
  assert.strictEqual(rule(HTML, '.veh.linked:not(.follow) .veh-tile')['background-color'], 'var(--ctl-fill-hover)');
  assert.strictEqual(rule(HTML, '.veh:not(.follow) .veh-tile:hover')['background-color'], 'var(--ctl-fill-hover)', 'hover: the same background');
  assert.ok(clean.indexOf('.veh:not(.follow) .veh-tile:hover') > clean.indexOf('.veh.dead .veh-tile {'), 'the hover background stands after the grey looks (covers them)');
});
ok('(5) the time to a tenth of a second (m:ss.s), floored as the seconds are', () => {
  const f = new Function(takeFunction(PBSRC, 'fmtTenths') + '\nreturn fmtTenths;')();
  assert.deepStrictEqual([f(12.345), f(59.96), f(60), f(125.3), f(Math.fround(12.3)), f(12.2999999), f(-3.25)], ['0:12.3', '0:59.9', '1:00.0', '2:05.3', '0:12.3', '0:12.3', '-0:03.2']);
  assert.ok(/clock: function \(s\) \{ return fmtTenths\(s - tBattle\); \}/.test(takeFunction(PBSRC, 'shotsPanel')));
});
ok('(5) the open list marks the rows of the chips lit now (its vehicle\'s), every refresh; the chips do not depend on it', () => {
  assert.ok(/if \(panel\) panel\.linked\(open != null \? \(ch\[open\] \|\| \[\]\)\.map\(function \(c\) \{ return c\.row\.key; \}\) : \[\]\);/.test(takeFunction(PBSRC, 'renderList')));
  assert.ok(/linked: linked/.test(SPSRC) && /x\.setAttribute\('data-linked', ''\)/.test(SPSRC));
  // 29.11 after 1.43: linked = the hover's lighter background, no gold frame
  assert.ok(!Object.keys(rule(CSS, '.sp-row .hit[data-linked]')).length, 'no frame rule of its own for a linked row');
  assert.strictEqual(rule(CSS, '.sp-row .hit[data-linked]:not([aria-pressed=true])')['background-color'], 'var(--ctl-fill-hover)');
  assert.strictEqual(rule(CSS, '.sp-row .hit:not([aria-pressed=true]):hover')['background-color'], 'var(--ctl-fill-hover)');
});

// ---- (6) one look --------------------------------------------------------------------------------------------------
ok('(6) one set of values in rows.css (both pages load it); Replays\' clickable things use it: one gold fill, one radius', () => {
  const v = rule(ROWS_CSS, ':root');
  assert.deepStrictEqual([v['--ctl-frame'], v['--ctl-frame-hover'], v['--ctl-press'], v['--ctl-radius']], ['#35475a', '#8094a7', '#302d25', '4px']);
  // 29.11 after 1.43 (the user: four defined states in one place): normal / hover / pressed fills and frames
  assert.ok(/^var\(--tile/.test(v['--ctl-fill']) && /^rgba\(38,55,73,/.test(v['--ctl-fill-hover']) && v['--ctl-frame-press'] === 'var(--gold)', JSON.stringify(v));
  const hovers = [rule(HTML, '#replay-pick.heading-tile:hover'), rule(HTML, '#replay-menu .battle-option:hover'), rule(HTML, '.veh:not(.follow) .veh-tile:hover'), rule(HTML, '.veh-chip:hover'),
    rule(CSS, '.sp-row .hit:not([aria-pressed=true]):hover'), rule(CSS, '.shots-panel .filters button:hover'), rule(CSS, '.sp-btn:hover'), rule(SV_CSS, '.sv-shells .aim-shell:hover')];
  hovers.forEach((p, i) => assert.strictEqual(p.background || p['background-color'], 'var(--ctl-fill-hover)', 'hover fill #' + i));
  const frames = [rule(HTML, '#replay-pick.heading-tile[aria-expanded=true]')['border-color'], rule(HTML, '.veh.follow .veh-tile')['border-top-color'], rule(CSS, '.sp-btn.on')['border-color'],
    rule(CSS, '.sp-row .hit[aria-pressed=true]')['border-color'], rule(CSS, '.shots-panel .filters button[aria-pressed=true]')['border-color'], rule(SV_CSS, '.sv-shells .aim-shell[aria-pressed=true]')['border-color']];
  frames.forEach((f, i) => assert.strictEqual(f, 'var(--ctl-frame-press)', 'pressed frame #' + i));
  const pressed = [rule(HTML, '#replay-pick.heading-tile[aria-expanded=true]'), rule(HTML, '#replay-menu .battle-option[aria-selected=true]'), rule(HTML, '.veh.follow .veh-tile'),
    rule(CSS, '.sp-btn.on'), rule(CSS, '.sp-row .hit[aria-pressed=true]'), rule(CSS, '.shots-panel .filters button[aria-pressed=true]'), rule(SV_CSS, '.sv-shells .aim-shell[aria-pressed=true]')];
  pressed.forEach((p, i) => assert.ok((p.background || p['background-color']) === 'var(--ctl-press)', 'pressed fill #' + i + ' ' + JSON.stringify(p)));
  const radius = [rule(HTML, '#replay-pick.heading-tile'), rule(HTML, '.veh-tile'), rule(HTML, '.veh-chip'), rule(CSS, '.sp-btn'), rule(CSS, '.sp-row .hit'), rule(CSS, '.shots-panel .filters button'), rule(SV_CSS, '.sv-shells .aim-shell')];
  radius.forEach((p, i) => assert.strictEqual(p['border-radius'], 'var(--ctl-radius)', 'radius #' + i));
  assert.ok(rule(HTML, '.veh-tile:hover')['border-top-color'] === 'var(--ctl-frame-hover)', 'team tiles have a hover now');
  assert.ok(!/#354251/.test(CSS.replace(/\/\*[\s\S]*?\*\//g, '')) && !/#4a3e1c|#302b23/.test(SV_CSS.replace(/\/\*[\s\S]*?\*\//g, '')), 'no grey-blue filter, no other pressed colour left');
});

// ---- part 2: two recorded battles -----------------------------------------------------------------------------------
const FIX = path.join(__dirname, 'fixtures-local', 'follow-wrecks-2026-11-23');
const BATTLES = ['8104287255270072-da8c78fa78ef', '4242119518723363-da8c78fa78ef'];
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
(async () => {
  if (!fs.existsSync(path.join(FIX, BATTLES[0] + '.wotreplay'))) { console.log('team tiles: ' + passed + ' passed (recorded battles skipped: no local fixture)'); return; }
  PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
  const P2 = require(path.join(WEB, 'playback', 'shots-panel.js'));
  const defs = data(path.join(FIX, 'defs-56b4b1d7.js')), seen = [];
  for (const id of BATTLES) {
    const info = data(path.join(FIX, id + '.js'));
    const stream = await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, id + '.wotreplay'))), info.id);
    const b = PB.build(defs, info, stream).battle;
    let most = 0, tiles = 0, full = 0;
    for (let t = 0; t < b.meta.end; t += 0.25) {
      const c = P2.chips(b, t), ids = Object.keys(c);
      tiles = Math.max(tiles, ids.length);
      ids.forEach((k) => { most = Math.max(most, c[k].length); if (c[k].length === P2.CHIPS) full++; });
    }
    seen.push(info.record.mapTitle + ': at most ' + tiles + ' tiles with chips at once, ' + most + ' chips beside one tile, a full row in ' + full + ' samples (every 0.25 s)');
    ok('recorded battle ' + info.record.mapTitle + ': chips appear and stay within CHIPS', () => assert.ok(tiles > 0 && most <= P2.CHIPS));
  }
  console.log('team tiles: ' + passed + ' passed (' + seen.join('; ') + ')');
})().catch((e) => { console.error(e); process.exit(1); });
