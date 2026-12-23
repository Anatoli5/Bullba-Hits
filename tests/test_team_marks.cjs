// The Replays team tiles (29.11.2026 after 1.42, the user rejected 1.42's marks ON the tile), on the REAL code of
// web/playback/shots-panel.js, web/playback/playback.js and web/hit-rows.js:
// (1) off the tile: no in/out arrow, no action icons; the way to Bullba Hits is ONE button in the shot view's control part;
// (2) a state mark on every tile from one owner (playback.js tileState: hpAt / sight / the minimap place) - on the minimap
//     only, not spotted, destroyed; none for a vehicle drawn in the world; the grey look from the same word;
// (3) shot chips beside the tile: at the shooter from the shot's moment, at the vehicle hit from the hit's moment, a shot
//     with no known target at its shooter only (arrow alone until a result is known); fading over FADE s of the REPLAY's
//     clock (pause freezes, a seek back brings it back); at most CHIPS, newest first, the row closing up;
// (4) the shots button glows whole at the vehicle's shot and cools down over FADE; its frame = its list open;
// (5) shots list rows: no tile of the other vehicle (hit-rows.js o.tile false; Hits' rows unchanged), the time m:ss.s,
//     the rows of the chips lit now 'linked';
// (7) 29.11 after 1.44: the shot under the pointer (a list row or a chip) - one owner (playback.js pointShot): both
//     vehicles' tiles linked, the shot's chip beside both in the hover look (added for the hover where it does not stand),
//     the Bullba Hits icon beside it, an element of its own; the user's case "a click on the icon only shows a hint".
// Part 2 (skipped without tests/fixtures-local/follow-wrecks-2026-11-23): on two recorded battles, the most chips at once.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm'), zlib = require('zlib');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const PBSRC = read('playback/playback.js'), SVSRC = read('playback/shot-view.js'), SPSRC = read('playback/shots-panel.js'), HTML = read('playback.html');
const CSS = read('playback/shots-panel.css'), ROWS_CSS = read('rows.css'), SV_CSS = read('playback/shot-view.css');
const TLC = read('topline.css').replace(/\/\*[\s\S]*?\*\//g, '');   // the top line's one style (BACKLOG 171), its comments out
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
  const env = { PlaybackBattle: { lifeAt: () => (o.life === false ? null : {}), sightAt: PB.sightAt, miniAt: PB.miniAt, placeState: PB.placeState }, t, rowHp: () => (o.hp === undefined ? 500 : o.hp), tBattle: 0 };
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
  // 21.12 (BACKLOG 207, the user's pick M2 for the cross): a muted red at a stroke of 1.5, not the glaring red
  assert.ok(rule(HTML, '.veh-state[data-state=dead]').color === '#c0766e', 'destroyed: a muted red cross');
  assert.ok(/dead: '<svg[^']*stroke-width="1\.5"/.test(icons) && !/stroke-width="2\.2"/.test(icons), 'the cross at a stroke of 1.5');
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
  // 29.11 after 1.44 (the user): the same owner for the icon beside the shot under the pointer (not inside the row)
  assert.strictEqual((PBSRC.match(/hitsLink\(/g) || []).length, 3, 'one definition, two users: the shot view and the icon beside the pointed shot');
  assert.ok(/var a = pointed && inShotsList\(pointed\.el\) \? hitsLink\(pointed\.row, pointed\.focus\) : null;/.test(takeFunction(PBSRC, 'fillShotHits')));
  // 29.11 after 1.44 (the user: above a chip the icon covered the chip row of the tile above): only beside a shots list
  // row - run: a row of the list gets the icon, a chip none (its click plays the shot, whose view has the Hits button)
  const box = { hidden: true, kids: [], replaceChildren() { this.kids = []; }, appendChild(c) { this.kids.push(c); } };
  const doc = { createElement: () => box, body: { appendChild() {} } };
  const fill = new Function('document', 'hitsLink', 'state', 'var shotHitsBox = null, pointEnd = 0;\n' + takeFunction(PBSRC, 'inShotsList') + '\n'
    + takeFunction(PBSRC, 'fillShotHits').replace(/\bpointed\b/g, 'state.pointed') + '\nreturn fillShotHits;');
  const st = { pointed: null }, fsh = fill(doc, (row) => ({ link: row }), st);
  st.pointed = { row: 'r1', focus: 1, el: { closest: (s) => (s === '.shots-panel' ? {} : null) } }; fsh();
  assert.ok(!box.hidden && box.kids.length === 1, 'a shots list row: the icon beside it');
  st.pointed = { row: 'r1', focus: 1, el: { closest: () => null } }; fsh();
  assert.ok(box.hidden && !box.kids.length, 'a chip: no icon');
  assert.ok(!/r\.top - h/.test(takeFunction(PBSRC, 'placeShotHits')), 'no place above a chip any more');
  assert.ok(!/hitsLink/.test(takeFunction(PBSRC, 'shotsPanel')) && !/sp-hits|o\.hitsLink/.test(SPSRC), 'no icon inside the list rows any more');
  assert.ok(rule(SV_CSS, '.sv-hits[hidden]').display === 'none');
});
// the link the button builds: the existing widget and handler (hitsKnown, shotParam, hitsOpener)
function links(o) {
  const made = [], R2 = { openLink(name, title, open, tag, icon) { const a = { name, title, open, tag, icon, attr: {}, setAttribute(k, v) { this.attr[k] = v; } }; made.push(a); return a; } };
  const loc = { href: '' }, sent = [];
  const host = { game: !!o.game, canSend: () => !!o.game, send(c, p) { sent.push([c, p]); return Promise.resolve(); } };
  const env = { BullbaRows: R2, INDEX: o.index, BID: 'b1', battle: { meta: { serverStart: 1000 } }, host, BASE: '../', location: loc, outside: () => false, FILES: null };
  const kit = new Function(...Object.keys(env), ['hitsKnown', 'shotParam', 'hitsOpener', 'hitsLink'].map((n) => takeFunction(PBSRC, n)).join('\n') + '\nreturn { hitsLink: hitsLink };')(...Object.values(env));
  return { kit, loc, sent };
}
const hitRow = { view: 'outgoing', shooter: 5, target: 6, key: 's3', shot: { index: 3, shotId: '77' }, hits: [{ t: 12.5, attacker: 5, target: 6, damage: 200, points: [] }] };
ok('(1) the button only when Hits can show the shot (its battle in Hits\' index, a hit); the link it builds', () => {
  assert.strictEqual(links({ index: { battles: [] } }).kit.hitsLink(hitRow, 5), null, 'Hits does not have the battle');
  assert.strictEqual(links({ index: { battles: [{ id: 'b1' }] } }).kit.hitsLink({ view: 'outgoing', shooter: 5, key: 's4', shot: null, hits: [] }, 5), null, 'no hit');
  const k = links({ index: { battles: [{ id: 'b1' }] } }), a = k.kit.hitsLink(hitRow, 5);
  assert.ok(a && a.icon === 'menu-icon.png');
  a.open(); assert.strictEqual(k.loc.href, '../Viewer.html#battle=b1&at=1012.5&attacker=5&target=6&focus=5&shotId=77');
  const g = links({ index: { battles: [{ id: 'b1' }] }, game: true });
  g.kit.hitsLink(hitRow, 6).open();
  assert.deepStrictEqual(g.sent[0], ['bullba_hits', { action: 'openHits', battleId: 'b1', at: 1012.5, attacker: 5, target: 6, focus: 6, shotIndex: 3, shotId: '77' }]);
});

// THE USER'S CASE ON 1.44: "I click and only get a hint" - the Hits icon carried data-tip-own (tooltips.js: a picture with
// words of its own inside a control), so tooltips.js's click listener (document, capture) showed its words and stopped the
// click before the icon's own handler: Hits never opened, from the list row or the shot view's button alike. Here on the
// real tooltips.js rule (interactive) and the real link the page builds.
ok('(1) the user\'s case on 1.44: a click on the Hits icon opens Hits, it is not taken for a picture that shows its words', () => {
  const TIPS = read('tooltips.js');
  assert.ok(/function interactive\(target, holder\) \{\s*if \(holder && holder\.hasAttribute\(OWN\)\) return false;/.test(TIPS), 'tooltips.js: data-tip-own makes a click show the words and nothing else');
  assert.ok(!/data-tip-own/.test(takeFunction(PBSRC, 'hitsLink')), 'the link is not marked data-tip-own');
  const k = links({ index: { battles: [{ id: 'b1' }] } }), a = k.kit.hitsLink(hitRow, 5);
  assert.ok(a && !('data-tip-own' in a.attr) && a.tag === 'button', 'a plain button: tooltips.js leaves its click to it');
});
// ---- (3) the chips on the page ---------------------------------------------------------------------------------------
ok('(3) the chips beside the tile: a strip of its own on the scene\'s side, one slot per row, newest nearest the tile', () => {
  const rl = takeFunction(PBSRC, 'renderList');
  assert.ok(/var ch = battle \? BullbaShotsPanel\.chips\(battle, t, pointed \? pointed\.pair : null\) : \{\}/.test(rl) && /paintChips\(row, ch\[r\.v\.id\] \|\| \[\]\);/.test(rl) && /placeChips\(\);/.test(rl));
  assert.ok(/var chipsOwn = chipBox\('own', boxOwn\), chipsEnemy = chipBox\('enemy', boxEnemy\);/.test(rl));
  assert.ok(rule(HTML, '.tchips')['pointer-events'] === 'none' && rule(HTML, '.veh-chip')['pointer-events'] === 'auto', 'only the chips take the pointer');
  assert.ok(rule(HTML, '.tchips.enemy .chip-row')['flex-direction'] === 'row-reverse', 'the mirrored list: the newest at its right, by the tile');
  const pc = takeFunction(PBSRC, 'placeChips');
  assert.ok(/box\.style\.right = \(pw - left \+ GAP\)/.test(pc) && /box\.style\.left = \(left \+ w \+ GAP\)/.test(pc));
});
ok('(3) a chip: the arrow and the figure in its shot\'s colours, its opacity its fade, its click the shot view (playRow)', () => {
  const ce = takeFunction(PBSRC, 'chipEl'), cf = takeFunction(PBSRC, 'chipFill'), pc = takeFunction(PBSRC, 'paintChips');
  assert.ok(/BullbaRows\.dirGlyph\(c\.view\)/.test(cf) && /BullbaShotsPanel\.chipFigure\(c\)/.test(cf) && /sideOf\(c\.row\.shooter\)/.test(cf));
  assert.ok(/playRow\(b\._chip\.row\)/.test(ce));
  // 29.11 after 1.43 (the user): the fade as --fade, so the hover shows the chip whole and the fade comes back after it
  assert.ok(/list\[i\]\.fade\.toFixed\(2\)/.test(pc) && /setProperty\('--fade', o\)/.test(pc) && !/style\.opacity/.test(pc));
  assert.strictEqual(rule(HTML, '.veh-chip').opacity, 'var(--fade, 1)');
  const hv = rule(HTML, '.veh-chip:hover'), hl = rule(CSS, '.veh-chip:hover');
  assert.ok(hv.opacity === '1' && hl['background-color'] === 'var(--ctl-fill-link)' && hl['border-top-color'] === 'var(--ctl-frame-link)', 'hover: whole, the linked look ' + JSON.stringify([hv, hl]));
  assert.ok(/\.veh-chip\[data-side=enemy\] \.chip-dir/.test(ROWS_CSS), 'the rows\' colour rule');
  assert.ok(/function playRow\(row, j\) \{\s*var sv = shotViewer\(\);\s*if \(sv\) \{ setFollow\(null\); sv\.open\(row\); return; \}/.test(PBSRC));
});

// ---- (5) the shots list ----------------------------------------------------------------------------------------------
// 29.11 after 1.44 (the user, preview variant B): ONE flag per team tile - on the row's .veh-tile (renderList data-nation
// from rowTile), across the tile's inner part behind the state mark, the pictures from rows.css's one table; the compact
// tile has none of its own; its strength and saturation the Settings sliders' variables, 0.5 each by default
ok('(2b) the team tile\'s flag: on the .veh-tile, behind the state mark, from rows.css\'s pictures; none on the compact tile', () => {
  const t = R.vehicleTile({ name: 'T-34', level: 5, 'class': 'mediumTank', nation: 'ussr' }, true, { compact: true, player: 'p' });
  assert.ok(!('data-nation' in t.attr), 'the compact tile carries no flag of its own');
  assert.strictEqual(R.vehicleTile({ name: 'T-34', nation: 'ussr' }, true).attr['data-nation'], 'ussr', 'Hits\' tile keeps its flag');
  const rt = takeFunction(PBSRC, 'rowTile'), rl = takeFunction(PBSRC, 'renderList');
  assert.ok(/nation: BullbaRows\.nationNames\[nation\] \? nation : ''/.test(rt), 'rowTile names the nation');
  assert.ok(/tileNation\(tile, made\.nation\);/.test(rl) && /tileNation\(row\.tile,next\.nation\);/.test(rl), 'renderList puts it on the .veh-tile, built and re-made');
  const fl = rule(CSS, '.tlist .veh-tile::before'), en = rule(CSS, '.tlist.enemy .veh-tile::before');
  // 21.12 (the user): at the OUTER end, starting after the tier and class column (--vt-col), fading toward the inner end
  assert.ok(fl.left === 'calc(4px + var(--vt-col,23px))' && fl.right === 'auto' && fl.width === '52px' && fl.top === '0' && fl.bottom === '0' && fl['z-index'] === '1', 'after the column, 52 px, the tile\'s height ' + JSON.stringify(fl));
  assert.ok(fl.opacity === 'var(--flag-a,.5)' && fl.filter === 'saturate(var(--flag-s,.5))', 'strength and saturation from the sliders, 0.5 by default');
  // 22.12 (the user on 1.69: the flags vanished with the panel opacity): the strength is its own slider's alone
  assert.ok(!fl['box-shadow'] && !/--panel|--tile|--surface/.test(JSON.stringify(fl)), 'no shade over the flag, nothing of the panel opacity in it');
  // the inner side (the default): beside the state mark's room - the tile's padding, the mark's 12 px, 3 px clear -, fading toward the tier
  const inn = rule(CSS, '.flag-in .tlist .veh-tile::before'), ine = rule(CSS, '.flag-in .tlist.enemy .veh-tile::before');
  assert.ok(inn.left === 'auto' && inn.right === 'calc(var(--ctl-pad-r,4px) + 15px)' && /to right/.test(inn['mask-image']) && ine.right === 'auto' && ine.left === '19px' && /to left/.test(ine['mask-image']), 'inner: ' + JSON.stringify([inn, ine]));
  assert.ok(rule(HTML, '.veh-state').width === '12px', 'the mark\'s room');
  assert.ok(/linear-gradient\(to left,transparent,#000 45%\)/.test(fl['mask-image']) && en.left === 'auto' && en.right === 'calc(var(--ctl-pad-r,4px) + var(--vt-col,23px))' && /to right/.test(en['mask-image']), 'fading toward the inner end; mirrored in the enemy list');
  assert.ok(rule(CSS, '.tlist .veh-tile>.nm')['z-index'] === '2' && rule(CSS, '.tlist .veh-tile>.veh-state')['z-index'] === '2' && rule(HTML, '.veh-tile').isolation === 'isolate', 'the name, the player and the mark over it');
  assert.ok(/background-image/.test(JSON.stringify(rule(ROWS_CSS, '.tlist .veh-tile[data-nation=ussr]::before'))) && JSON.stringify(rule(ROWS_CSS, '.tlist .veh-tile[data-nation=ussr]::before')) === JSON.stringify(rule(ROWS_CSS, '.vehicle-tile[data-nation=ussr]::before')), 'the one picture table of rows.css');
  assert.ok(!/\.shots-panel \.vehicle-tile::before|\.tlist \.vehicle-tile::before/.test(CSS), 'no flag rule left for the compact tile or the shot rows');
  // 21.12 (the user): the tier and, under it, the class icon in a column of their own at the outer end (--vt-col, the one
  // owner of the column's width and of where the flag starts); the name and the player beside it; mirrored for the enemy
  const g = rule(HTML, '.tlist .vehicle-tile.compact');
  assert.ok(/\.tlist \{[^}]*--vt-col:23px;/.test(HTML) && g.display === 'grid' && g['grid-template-columns'] === 'var(--vt-col) minmax(0,1fr)' && g['grid-template-rows'] === '16px 16px', 'a grid of the column and the words ' + JSON.stringify(g));
  assert.strictEqual(rule(HTML, '.tlist .vehicle-tile.compact .vt-line').display, 'contents', 'hit-rows.js\'s line dissolved into the grid');
  const at = (s) => { const r = rule(HTML, '.tlist .vehicle-tile.compact ' + s); return [r['grid-column'], r['grid-row']]; };
  assert.deepStrictEqual([at('.vt-tier'), at('.vt-class'), at('.vt-name'), at('.vt-player')], [['1', '1'], ['1', '2'], ['2', '1'], ['2', '2']], 'tier above the class icon; the name above the player');
  assert.ok(rule(HTML, '.tlist .vehicle-tile.compact .vt-tier')['font-size'] === '13px' && rule(HTML, '.tlist .vehicle-tile.compact .vt-class').width === '16px' && rule(HTML, '.tlist .vehicle-tile.compact .vt-class').height === '16px', 'tier 13 px, class icon 16x16');
  assert.ok(rule(HTML, '.tlist.enemy .vehicle-tile.compact')['grid-template-columns'] === 'minmax(0,1fr) var(--vt-col)' && rule(HTML, '.tlist.enemy .vehicle-tile.compact .vt-tier')['grid-column'] === '2' && rule(HTML, '.tlist.enemy .vehicle-tile.compact .vt-name')['grid-column'] === '1', 'mirrored in the enemy list');
  assert.ok(rule(HTML, '.tlist .vehicle-tile.compact .vt-player').padding === '0' && !/39px|45px/.test(HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '')), 'no indent of the player line any more');
});
ok('(5) a row without the other vehicle\'s tile (o.tile false); Hits\' rows keep theirs', () => {
  const without = R.hitRow({ damage: 150, points: [] }, 'outgoing', null, { tile: false, time: '0:12.3' });
  assert.deepStrictEqual(without.children.map((c) => c.className), ['hit-crits', 'hit-outcome']);
  assert.strictEqual(without.attr['data-tile'], 'none');
  const hits = R.hitRow({ damage: 150, points: [] }, 'outgoing', { name: 'T-34' }, { time: '1:02' });
  assert.deepStrictEqual(hits.children.map((c) => c.className), ['vehicle-tile', 'hit-crits', 'hit-outcome'], 'Hits passes no option: its tile stays');
  assert.ok(/R\.hitRow\(shown, row\.view, null, \{ tile: false,/.test(SPSRC));
});
ok('(5) the row\'s hover goes to the one owner of the pointed shot; leaving waits, closing the list lets go at once', () => {
  assert.ok(/b0\.onmouseenter = function \(\) \{ if \(o\.hover\) o\.hover\(row, b0\); \};/.test(SPSRC) && /b0\.onmouseleave = function \(\) \{ if \(o\.hover\) o\.hover\(null\); \};/.test(SPSRC));
  assert.ok(/function hide\(\) \{[^}]*o\.hover\(null, true\)/.test(SPSRC));
  assert.ok(/hover: function \(row, el, now\) \{ if \(row\) pointShot\(row, panel \? panel\.shown\(\) : row\.shooter, el\); else leaveShot\(now\); \}/.test(PBSRC));
  const rows = [{ r: { v: { id: 1 } }, el: { cls: new Set() } }, { r: { v: { id: 2 } }, el: { cls: new Set() } }, { r: { v: { id: 3 } }, el: { cls: new Set() } }];
  rows.forEach((x) => { x.el.classList = { toggle(k, on) { if (on) x.el.cls.add(k); else x.el.cls.delete(k); } }; });
  const lt = new Function('listRows', 'var linkedIds = {};\n' + takeFunction(PBSRC, 'linkTile') + '\nreturn linkTile;')(rows);
  lt([1, 2]); assert.deepStrictEqual(rows.map((x) => x.el.cls.has('linked')), [true, true, false], 'both vehicles of the shot');
  lt([3]); assert.deepStrictEqual(rows.map((x) => x.el.cls.has('linked')), [false, false, true], 'a shot with its shooter alone');
  lt([]); assert.deepStrictEqual(rows.map((x) => x.el.cls.has('linked')), [false, false, false]);
  // the whole tile: its shots button takes the linked fill too (not while its list is open)
  assert.strictEqual(rule(CSS, '.veh.linked .sp-btn:not(.on)')['background-color'], 'var(--ctl-fill-link)');
  // 21.12 (BACKLOG 206): the linked look and the hover from the one rule of shots-panel.css (loaded after playback.html's
  // own style, so it covers the grey looks); playback.html keeps none of its own
  const clean = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.veh\.linked/.test(clean) && !/\.veh:not\(\.follow\) \.veh-tile:hover/.test(clean), 'no linked or hover fill rule left in playback.html');
  assert.strictEqual(rule(CSS, '.veh.linked:not(.follow) .veh-tile')['background-color'], 'var(--ctl-fill-link)');
  assert.strictEqual(rule(CSS, '.veh:not(.follow) .veh-tile:hover')['background-color'], 'var(--ctl-fill-link)', 'hover: the same look');
  assert.ok(HTML.indexOf('<style>') < HTML.indexOf('href="playback/shots-panel.css"') && HTML.indexOf('</style>') < HTML.indexOf('href="playback/shots-panel.css"'), 'shots-panel.css after the page\'s own style');
});
ok('(5) the time to a tenth of a second (m:ss.s), floored as the seconds are', () => {
  const f = new Function(takeFunction(PBSRC, 'fmtTenths') + '\nreturn fmtTenths;')();
  assert.deepStrictEqual([f(12.345), f(59.96), f(60), f(125.3), f(Math.fround(12.3)), f(12.2999999), f(-3.25)], ['0:12.3', '0:59.9', '1:00.0', '2:05.3', '0:12.3', '0:12.3', '-0:03.2']);
  assert.ok(/clock: function \(s\) \{ return fmtTenths\(s - tBattle\); \}/.test(takeFunction(PBSRC, 'shotsPanel')));
});
ok('(5) the open list marks the rows of the chips lit now (its vehicle\'s), every refresh; the chips do not depend on it', () => {
  // 29.11 after 1.44 (the user): each row at its chip's strength (its fade; the shot under the pointer whole), and the
  // replay's moment for the list just opened
  assert.ok(/if \(panel\) panel\.linked\(open != null \? \(ch\[open\] \|\| \[\]\)\.map\(function \(c\) \{ return \{ key: c\.row\.key, s: c\.hot \? 1 : c\.fade, at: c\.at, hover: !!c\.ghost \}; \}\) : \[\], t\);/.test(takeFunction(PBSRC, 'renderList')));
  assert.ok(/linked: linked/.test(SPSRC) && /x\.setAttribute\('data-linked', ''\)/.test(SPSRC));
  // 21.12 (BACKLOG 206, the user's pick H1 + H4's bar): a linked row whole - 1.45's grading by the chip's fade is gone
  assert.ok(!/--link\b/.test(SPSRC) && !/--link\b|--sp-link/.test(CSS.replace(/\/\*[\s\S]*?\*\//g, '')), 'no --link grade left');
  assert.ok(!Object.keys(rule(CSS, '.sp-row .hit[data-linked]')).length, 'no rule of its own for a linked row');
  assert.strictEqual(rule(CSS, '.sp-row .hit[data-linked]:not([aria-pressed=true])')['background-color'], 'var(--ctl-fill-link)');
  assert.strictEqual(rule(CSS, '.sp-row .hit:not([aria-pressed=true]):hover')['background-color'], 'var(--ctl-fill-link)');
});

// ---- (7) the shot under the pointer: ONE event with its two vehicles (29.11 after 1.44, the user) ----------------------
const plain = (x) => JSON.parse(JSON.stringify(x));
const rowOf = (id, key) => SP.rows(B, id).filter((r) => r.key === key)[0];
ok('(7) pair: the same two vehicles and chip keys from either vehicle\'s row of the shot; an unnamed vehicle left out', () => {
  const both = [{ id: 1, key: 'os0' }, { id: 2, key: 'ih0' }];
  assert.deepStrictEqual(plain(SP.pair(rowOf(1, 's0'))), both, 'the shooter\'s row');
  assert.deepStrictEqual(plain(SP.pair(rowOf(2, 'h0'))), both, 'the row of the vehicle hit');
  assert.deepStrictEqual(plain(SP.pair(rowOf(1, 's1'))), [{ id: 1, key: 'os1' }], 'no known vehicle hit: its shooter alone');
  assert.deepStrictEqual(plain(SP.pair(rowOf(2, 'h1'))), [{ id: 2, key: 'oh1' }, { id: 3, key: 'ih1' }], 'a hit with no tracer, from the shooter');
  assert.deepStrictEqual(plain(SP.pair(rowOf(3, 'h1'))), [{ id: 2, key: 'oh1' }, { id: 3, key: 'ih1' }], 'the same, from the vehicle hit');
  assert.deepStrictEqual(plain(SP.pair(rowOf(1, 'h2'))), [{ id: 1, key: 'ih2' }], 'a shooter the replay does not name');
  // every key is a chip the chips model makes beside that vehicle's tile
  [rowOf(1, 's0'), rowOf(2, 'h1'), rowOf(1, 'h2')].forEach((r) => SP.pair(r).forEach((p) => {
    const t = (SP.chips(B, 1e9, [p])[p.id] || [])[0];
    assert.ok(t && t.key === p.key && t.ghost, 'the chip of ' + p.key + ' exists beside ' + p.id);
  }));
});
ok('(7) chips with the pointed shot: standing chips take the hover look; missing ones come for the hover, whole, at the far end', () => {
  const f = SP.pair(rowOf(1, 's0')), keys = (c, id) => Array.from(c[id] || [], (x) => x.key + (x.hot ? '*' : '') + (x.ghost ? 'g' : ''));
  let c = SP.chips(B, 12, f);
  assert.deepStrictEqual([keys(c, 1), keys(c, 2)], [['os2', 'os1', 'os0*'], ['ih0*']], 'both standing: marked, nothing moves');
  c = SP.chips(B, 25, f);
  assert.deepStrictEqual([keys(c, 1), keys(c, 2)], [['os0*g'], ['ih0*g']], 'a list row of another moment: the chip beside both tiles');
  assert.deepStrictEqual([c[1][0].fade, c[1][0].hit.damage, c[2][0].hit.damage], [1, 150, 150], 'whole, with its result');
  c = SP.chips(B, 10.1, f);
  assert.deepStrictEqual([keys(c, 1), keys(c, 2)], [['os0*'], ['ih0*g']], 'before the hit: the pair\'s chip at the vehicle hit for the hover');
  assert.strictEqual(c[1][0].hit, null, 'the standing chip keeps its own state (the hit not yet known)');
  c = SP.chips(B, 13.6, f);
  assert.deepStrictEqual(keys(c, 1), ['os4', 'os3', 'os2', 'os0*g'], 'a full row: the oldest gives its place for the hover, the others stay');
  assert.deepStrictEqual(at(13.6)[1], ['os4', 'os3', 'os2', 'os1'], 'without the hover: as it was');
  c = SP.chips(B, 25, SP.pair(rowOf(1, 's1')));
  assert.deepStrictEqual(Object.keys(c), ['1'], 'no known vehicle hit: only its shooter');
});
ok('(7) one owner: list rows and chips say pointShot / leaveShot; the tiles, the chips, the list and the icon follow from it', () => {
  const ce = takeFunction(PBSRC, 'chipEl'), rl = takeFunction(PBSRC, 'renderList');
  assert.ok(/b\.onmouseenter = function \(\) \{ var x = b\._chip; pointShot\(x\.row, x\.view === 'outgoing' \? x\.row\.shooter : x\.row\.target, b\); \};/.test(ce) && /b\.onmouseleave = function \(\) \{ leaveShot\(\); \};/.test(ce));
  assert.ok(/BullbaShotsPanel\.chips\(battle, t, pointed \? pointed\.pair : null\)/.test(rl) && /\(linkedIds\[r\.v\.id\] \? ' linked' : ''\)/.test(rl) && /placeShotHits\(\);/.test(rl));
  assert.strictEqual((PBSRC.match(/linkTile\(/g) || []).length, 2, 'linkTile: its definition and the one owner\'s call');
  assert.strictEqual((PBSRC.match(/\bpointed = /g) || []).length, 4, 'pointed is written by pointShot and leaveShot only');
  assert.ok(!/linkedId\b/.test(PBSRC), 'no second record of the linked tile');
  // the owner itself, run: enter, leave (grace), the icon keeps it, another shot takes over at once
  const log = [], timers = [];
  const env = { BullbaShotsPanel: SP, listRows: [1], renderList: () => log.push('render'), placeShotHits: () => {}, fillShotHits: () => log.push('icon'),
    linkTile: (ids) => log.push('link ' + ids.join(',')), setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: (k) => { timers[k - 1] = null; } };
  const src = 'var pointed = null, pointEnd = 0, POINT_GRACE = 300;\n' + ['pointShot', 'leaveShot', 'pointedChanged'].map((n) => takeFunction(PBSRC, n)).join('\n') +
    '\nreturn { pointShot: pointShot, leaveShot: leaveShot, get: function () { return pointed; } };';
  const P = new Function(...Object.keys(env), src)(...Object.values(env));
  const r0 = rowOf(1, 's0'), r1 = rowOf(1, 's1'), elA = {}, elB = {};
  P.pointShot(r0, 1, elA); assert.deepStrictEqual(log.splice(0), ['link 1,2', 'icon', 'render']);
  P.pointShot(r0, 1, elA); assert.deepStrictEqual(log.splice(0), [], 'the same shot again: nothing redone');
  P.leaveShot(); assert.ok(P.get() && timers.length === 1, 'leaving waits');
  P.pointShot(r0, 1, elA); assert.ok(timers[0] === null && P.get().row === r0, 'back on it (or on its icon) within the grace: kept');
  P.leaveShot(); timers[1](); assert.strictEqual(P.get(), null); assert.deepStrictEqual(log.splice(0), ['link ', 'icon', 'render'], 'after the grace: let go');
  P.pointShot(r0, 1, elA); P.leaveShot(); P.pointShot(r1, 1, elB); log.splice(0);
  assert.ok(P.get().row === r1 && timers[2] === null, 'another shot: taken at once');
  P.leaveShot(true); assert.strictEqual(P.get(), null, 'the list closing: at once');
});
ok('(7) a chip keeps its element while it stands (its result or the hover changing): the chip under the pointer is never swapped', () => {
  const made = [], slot = { children: [], replaceChildren(...k) { this.children = k; } };
  const env = { chipEl: (c) => { const e = { key: c.key, style: { v: {}, getPropertyValue(k) { return this.v[k]; }, setProperty(k, v) { this.v[k] = v; } } }; made.push(e); return e; }, chipFill: (e, c) => { e.c = c; } };
  const paint = new Function(...Object.keys(env), takeFunction(PBSRC, 'paintChips') + '\nreturn paintChips;')(...Object.values(env));
  const row = { slot };
  paint(row, SP.chips(B, 10)[1]); const first = slot.children[0];
  paint(row, SP.chips(B, 10.3)[1]); assert.ok(slot.children[0] === first && made.length === 1, 'the result came: the same element');
  paint(row, SP.chips(B, 10.3, SP.pair(rowOf(1, 's0')))[1]); assert.ok(slot.children[0] === first && made.length === 1, 'pointed: the same element');
  paint(row, SP.chips(B, 11)[1]); assert.ok(slot.children[1] === first && made.length === 2, 'a newer chip: added beside it, it kept');
});

// ---- (6) one look --------------------------------------------------------------------------------------------------
ok('(6) one set of values in rows.css (both pages load it); Replays\' clickable things use it: one gold fill, one radius', () => {
  const v = rule(ROWS_CSS, ':root');
  assert.deepStrictEqual([v['--ctl-frame'], v['--ctl-frame-hover'], v['--ctl-press'], v['--ctl-radius']], ['#35475a', '#8094a7', '#302d25', '4px']);
  // 29.11 after 1.43 (the user: four defined states in one place): normal / hover / pressed fills and frames
  assert.ok(/^var\(--tile/.test(v['--ctl-fill']) && v['--ctl-fill-hover'] === '#263749' && v['--ctl-frame-press'] === 'var(--gold)', JSON.stringify(v));
  const hovers = [rule(TLC, '.bb-tl .bb-tl-battle.heading-tile:hover'), rule(TLC, '.bb-tl .bb-tl-menu .battle-option:hover'),
    rule(CSS, '.shots-panel .filters button:hover'), rule(CSS, '.sp-btn:hover'), rule(SV_CSS, '.sv-shells .aim-shell:hover')];
  hovers.forEach((p, i) => assert.strictEqual(p.background || p['background-color'], 'var(--ctl-fill-hover)', 'hover fill #' + i));
  // 21.12 (BACKLOG 206): the things that can be linked - team tiles, shot rows, chips - wear the linked look under the
  // pointer too (the user's pick, as on the preview)
  [rule(CSS, '.veh:not(.follow) .veh-tile:hover'), rule(CSS, '.veh-chip:hover'), rule(CSS, '.sp-row .hit:not([aria-pressed=true]):hover')]
    .forEach((p, i) => assert.strictEqual(p['background-color'], 'var(--ctl-fill-link)', 'linked-look hover #' + i));
  const frames = [rule(TLC, '.bb-tl .bb-tl-battle.heading-tile[aria-expanded=true]')['border-color'], rule(HTML, '.veh.follow .veh-tile')['border-top-color'], rule(CSS, '.sp-btn.on')['border-color'],
    rule(CSS, '.sp-row .hit[aria-pressed=true]')['border-color'], rule(CSS, '.shots-panel .filters button[aria-pressed=true]')['border-color'], rule(SV_CSS, '.sv-shells .aim-shell[aria-pressed=true]')['border-color']];
  frames.forEach((f, i) => assert.strictEqual(f, 'var(--ctl-frame-press)', 'pressed frame #' + i));
  const pressed = [rule(TLC, '.bb-tl .bb-tl-battle.heading-tile[aria-expanded=true]'), rule(TLC, '.bb-tl .bb-tl-menu .battle-option[aria-selected=true]'), rule(HTML, '.veh.follow .veh-tile'),
    rule(CSS, '.sp-btn.on'), rule(CSS, '.sp-row .hit[aria-pressed=true]'), rule(CSS, '.shots-panel .filters button[aria-pressed=true]'), rule(SV_CSS, '.sv-shells .aim-shell[aria-pressed=true]')];
  pressed.forEach((p, i) => assert.ok((p.background || p['background-color']) === 'var(--ctl-press)', 'pressed fill #' + i + ' ' + JSON.stringify(p)));
  const radius = [rule(TLC, '.bb-tl .bb-tl-battle.heading-tile'), rule(HTML, '.veh-tile'), rule(HTML, '.veh-chip'), rule(CSS, '.sp-btn'), rule(CSS, '.sp-row .hit'), rule(CSS, '.shots-panel .filters button'), rule(SV_CSS, '.sv-shells .aim-shell')];
  radius.forEach((p, i) => assert.strictEqual(p['border-radius'], 'var(--ctl-radius)', 'radius #' + i));
  assert.ok(rule(HTML, '.veh-tile:hover')['border-top-color'] === 'var(--ctl-frame-hover)', 'team tiles have a hover now');
  assert.ok(!/#354251/.test(CSS.replace(/\/\*[\s\S]*?\*\//g, '')) && !/#4a3e1c|#302b23/.test(SV_CSS.replace(/\/\*[\s\S]*?\*\//g, '')), 'no grey-blue filter, no other pressed colour left');
});

// ---- (8) 21.12 the linked look (BACKLOG 206) and the stripe as the HP gauge (BACKLOG 207) ------------------------------
ok('(8) the linked look from ONE rule: H1\'s fill and frame, an orange bar as thick and long as the stripe opposite it', () => {
  const clean = CSS.replace(/\/\*[\s\S]*?\*\//g, ''), re = /([^{}]+)\{([^}]*)\}/g, want = ['.veh.linked:not(.follow) .veh-tile', '.sp-row .hit[data-linked]:not([aria-pressed=true])', '.veh-chip.hot'];
  let m, blocks = [];
  while ((m = re.exec(clean))) { const sels = m[1].split(',').map((x) => x.trim()); if (want.some((w) => sels.includes(w))) blocks.push({ sels, body: m[2] }); }
  const main = blocks.filter((b) => want.every((w) => b.sels.includes(w)));
  assert.strictEqual(main.length, 1, 'one rule names the linked tile, the linked row and the hot chip');
  const d = rule(CSS, want[0]);
  assert.ok(d['background-color'] === 'var(--ctl-fill-link)' && d['border-top-color'] === 'var(--ctl-frame-link)' && d['border-bottom-color'] === 'var(--ctl-frame-link)', JSON.stringify(d));
  assert.strictEqual(d['border-right'], 'var(--ctl-link-w) solid var(--ctl-link)', 'the bar: a right border');
  assert.strictEqual(d['padding-right'], 'calc(var(--ctl-pad-r) - var(--ctl-link-w) + 1px)', 'its room from the padding: the words do not move');
  const v = rule(ROWS_CSS, ':root');
  assert.deepStrictEqual([v['--ctl-fill-link'], v['--ctl-frame-link']], ['#3b4f64', '#d5dee7'], 'H1\'s fill and frame');
  // as thick as the stripe opposite (a border too, so as long as it: the whole side of the border box)
  const stripeTile = rule(ROWS_CSS, '.tlist .veh-tile[data-side]')['border-left'], stripeRow = /border-left:(\d+px) solid/.exec(/\.hit\{[^}]*\}/.exec(ROWS_CSS)[0])[1];
  assert.ok(/^3px solid/.test(stripeTile) && stripeRow === '3px' && v['--ctl-link-w'] === '3px', 'the bar 3 px, the tile\'s and the row\'s stripes 3 px');
  // each thing's own right padding is the one --ctl-pad-r the bar takes its room from
  assert.ok(/--ctl-pad-r:4px; padding:1px var\(--ctl-pad-r\) 1px 4px;/.test(HTML) && /--ctl-pad-r:4px; padding:0 var\(--ctl-pad-r\) 0 4px;/.test(HTML));
  assert.ok(rule(CSS, '.shots-panel .hit')['padding'] === '1px var(--ctl-pad-r) 1px 4px' && rule(CSS, '.shots-panel .hit')['--ctl-pad-r'] === '5px');
  // orange, clearly apart from the gold of pressed / open / followed (and from the teams' red)
  const hsl = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
    let h = dl === 0 ? 0 : mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; h = (h * 60 + 360) % 360;
    const l = (mx + mn) / 2; return [h, dl === 0 ? 0 : dl / (1 - Math.abs(2 * l - 1))]; };
  const gold = rule(ROWS_CSS, ':root')['--gold'] || /--gold:(#[0-9a-f]{6})/.exec(ROWS_CSS)[1], red = /--red:(#[0-9a-f]{6})/.exec(ROWS_CSS)[1];
  const [ho, so] = hsl(v['--ctl-link']), [hg] = hsl(gold), [hr] = hsl(red);
  assert.ok(ho >= 15 && ho <= 35 && so > 0.9, 'an orange ' + [ho, so]);
  assert.ok(hg - ho >= 12 && ho - hr >= 12, 'apart from the gold (' + hg + ') and the red (' + hr + '): ' + ho);
  // nothing else gives a linked look of its own
  assert.ok(!/\.veh\.linked|\.veh-chip\.hot/.test(HTML.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\.veh-chip:hover, \.veh-chip\.hot \{ opacity:1; \}/, '')), 'playback.html: only the chip\'s opacity');
  assert.ok(!/--ctl-fill-hover/.test(main[0].body));
});
ok('(8) no HP fill behind the tile; the stripe\'s bright part is as long as the share of HP left, the rest muted', () => {
  const rl = takeFunction(PBSRC, 'renderList'), clean = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/className = 'fill'|row\.bar\b|bar: bar/.test(rl) && !/\.fill\s*\{|\.fill\b/.test(clean), 'no fill element, no fill rule');
  const t = rule(ROWS_CSS, '.tlist .veh-tile[data-side]');
  assert.strictEqual(t['background-size'], '3px calc(var(--hp,1)*100%),3px 100%', 'the bright layer as tall as --hp of the stripe');
  assert.ok(/^linear-gradient\(var\(--side-on\),var\(--side-on\)\),linear-gradient\(var\(--side-off\),var\(--side-off\)\)$/.test(t['background-image']) && t['background-origin'] === 'border-box');
  assert.ok(rule(ROWS_CSS, '.tlist .veh-tile[data-side=ally]')['--side-on'] === 'var(--mint)' && rule(ROWS_CSS, '.tlist .veh-tile[data-side=enemy]')['--side-on'] === 'var(--red)');
  assert.ok(rule(ROWS_CSS, '.tlist .veh-tile[data-side=ally]')['--side-off'] === 'rgba(104,215,190,.35)' && rule(ROWS_CSS, '.tlist .veh-tile[data-side=enemy]')['--side-off'] === 'rgba(251,133,128,.35)', 'the muted part: the colour of a dead vehicle\'s stripe');
  assert.strictEqual(rule(ROWS_CSS, '.tlist .veh.dead .veh-tile[data-side]')['--side-on'], 'var(--side-off)', 'destroyed: the whole stripe muted');
  // run renderList's own expression: --hp follows the HP
  const line = /row\.tile\.style\.setProperty\('--hp', ([^;]+)\);/.exec(rl);
  assert.ok(line, 'renderList writes --hp on the tile');
  const hpOf = new Function('hp', 'r', 'maxHp', 'return ' + line[1] + ';');
  const mh = () => 2000;
  assert.deepStrictEqual([hpOf(2000, {}, mh), hpOf(500, {}, mh), hpOf(0, {}, mh), hpOf(-30, {}, mh), hpOf(NaN, {}, mh), hpOf(100, {}, () => 0)], ['1.000', '0.250', '0.000', '0.000', '0.000', '0.000']);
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
