// The Replays team tiles' marks of a shot (29.11.2026, the user on 1.41), on the REAL code of web/playback/shots-panel.js
// and web/playback/playback.js:
// (2) the shots button's two meanings apart: its FRAME lit = this vehicle's shots panel is open, its INNER ICON lit = this
//     vehicle takes part in the shot of the moment (both vehicles of the open shot);
// (3) during ordinary playback (no shot view open) a vehicle that fires is pointed out for a short time - its shots button's
//     inner icon, the outgoing arrow and the shot's two actions (play it in the shot view; open it in Bullba Hits, only when
//     Hits can show it) on its tile; the incoming arrow on the vehicle it hit - a pure function of the replay's time (the
//     marks stand on pause, come back on a seek), the latest shot of a vehicle wins;
// (4) the icon under the top bar that led to Bullba Hits is gone; the tile's action builds the same link.
// Part 2 (skipped without tests/fixtures-local/follow-wrecks-2026-11-23): on two recorded battles, the most tiles a
// shooter's mark lights at once with the chosen window.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm'), zlib = require('zlib');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const PBSRC = read('playback/playback.js'), SVSRC = read('playback/shot-view.js'), HTML = read('playback.html');
const CSS = read('playback/shots-panel.css'), ROWS_CSS = read('rows.css');
const SP = require(path.join(WEB, 'playback', 'shots-panel.js'));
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

// ---- (2) the shots button ------------------------------------------------------------------------------------------
function button() {
  const cls = new Set(), attr = {};
  return { cls, attr, classList: { toggle(k, on) { if (on) cls.add(k); else cls.delete(k); } }, setAttribute(k, v) { attr[k] = v; } };
}
ok('the shots button: frame = its panel open, inner icon = in the shot of the moment, each on its own', () => {
  assert.strictEqual(typeof SP.light, 'function', 'shots-panel.js light');
  const b = button();
  SP.light(b, true, false); assert.deepStrictEqual([b.cls.has('on'), b.attr['aria-pressed'], b.cls.has('shot')], [true, 'true', false]);
  SP.light(b, false, true); assert.deepStrictEqual([b.cls.has('on'), b.attr['aria-pressed'], b.cls.has('shot')], [false, 'false', true]);
  SP.light(b, true, true); assert.ok(b.cls.has('on') && b.cls.has('shot'));
  SP.light(b, false, false); assert.ok(!b.cls.has('on') && !b.cls.has('shot'));
});
ok('its CSS: the pressed rule lights the frame and fill only, .shot the icon (currentColor of the crosshair mask)', () => {
  const on = rule(CSS, '.sp-btn.on'), shot = rule(CSS, '.sp-btn.shot');
  assert.ok(on['border-color'] === 'var(--gold)' && on.background && !('color' in on), JSON.stringify(on));
  assert.strictEqual(shot.color, 'var(--gold)');
  assert.ok(/background:currentColor/.test(CSS.slice(CSS.indexOf('.sp-btn::before'))), 'the icon is drawn in currentColor');
  assert.ok(/BullbaShotsPanel\.light\(row\.hb, !!panel && panel\.shown\(\) === r\.v\.id, !!\(mm && mm\.lit\)\)/.test(takeFunction(PBSRC, 'renderList')), 'renderList lights both from their owners');
});

// ---- (3) the shots of the moment -----------------------------------------------------------------------------------
// a synthetic battle: vehicle 1 fires at 10 s (flight 0.3 s) and 11 s (0.2 s), no hits; vehicle 2 hits vehicle 3 at 20 s
// with no tracer of his (an outgoing hit row); vehicle 3 fires at 30 s, an artillery shell 4 s in flight
function shot(t, shooter, tEnd) { return [t, shooter, 0, 0, 0, 0, 100, 0, 0, 9.81, tEnd, 30, 0, 0, 0, 105, 'id' + t]; }
function battle() {
  return { shots: [shot(10, 1, 10.3), shot(11, 1, 11.2), shot(30, 3, 34)], hitEvents: [[20, 3, 2, 150, [[4, 100, 0]]]],
    vehicles: [{ id: 1 }, { id: 2 }, { id: 3 }] };
}
const B = battle();
const at = (t) => SP.firing(B, t).map((f) => [f.shooter, f.row.key]).sort();
ok('a shot lights its shooter from its moment for at least ' + SP.LIT_MIN + ' s, not before, not after', () => {
  assert.strictEqual(SP.LIT_MIN, 2);
  assert.deepStrictEqual(at(9.9), []);
  assert.deepStrictEqual(at(10.5), [[1, 's0']]);
  assert.deepStrictEqual(at(13.05), [], 'the later shot\'s window (11 + 2) is over');
});
ok('the latest shot of a vehicle wins inside the window', () => {
  assert.deepStrictEqual(at(11.5), [[1, 's1']]);
});
ok('a shell longer in flight than the minimum keeps its shooter lit until it lands', () => {
  assert.deepStrictEqual(at(33.5), [[3, 's2']]);
  assert.deepStrictEqual(at(34.01), []);
  assert.strictEqual(SP.litUntil(SP.firing(B, 30.5)[0].row), 34);
});
ok('a pure function of the time: the same moment twice (pause) and after a seek back gives the same marks', () => {
  const a = JSON.stringify(SP.marks(null, SP.firing(B, 20.5)));
  SP.firing(B, 33); SP.firing(B, 0);
  assert.strictEqual(JSON.stringify(SP.marks(null, SP.firing(B, 20.5))), a);
});
ok('playback: the shooter lit with the outgoing arrow and the shot\'s actions; the vehicle it hit the incoming arrow only', () => {
  const m = SP.marks(null, SP.firing(B, 20.5));
  assert.deepStrictEqual(Object.keys(m).sort(), ['2', '3']);
  assert.deepStrictEqual([m[2].lit, m[2].arrow, m[2].row && m[2].row.key, m[2].of.key], [true, 'outgoing', 'h0', 'h0']);
  assert.deepStrictEqual([m[3].lit, m[3].arrow, m[3].row, m[3].of.key], [false, 'incoming', null, 'h0']);
  assert.deepStrictEqual(SP.marks(null, SP.firing(B, 25)), {}, 'outside every window: nothing');
  assert.deepStrictEqual(SP.marks(null, null), {});
});
ok('a vehicle that is a shooter itself keeps its own marks when another shot hits it', () => {
  const live = [{ shooter: 1, row: { view: 'outgoing', shooter: 1, target: 2, key: 's5', hits: [{ target: 2, damage: 10, points: [] }] } },
    { shooter: 2, row: { view: 'outgoing', shooter: 2, target: 1, key: 's6', hits: [{ target: 1, damage: 10, points: [] }] } }];
  const m = SP.marks(null, live);
  assert.deepStrictEqual([m[1].arrow, m[1].row.key, m[2].arrow, m[2].row.key], ['outgoing', 's5', 'outgoing', 's6']);
});
ok('a shot view open: its two vehicles lit, the other with the row\'s own arrow (1.41), the shooter\'s tile the actions; nothing else', () => {
  const out = { view: 'outgoing', shooter: 1, target: 2, key: 's7', hits: [{ target: 2, damage: 300, points: [] }] };
  let m = SP.marks(out, [{ shooter: 3, row: { view: 'outgoing', shooter: 3, key: 's9', hits: [] } }]);
  assert.deepStrictEqual(Object.keys(m).sort(), ['1', '2'], 'the shots of the moment are not marked meanwhile');
  assert.deepStrictEqual([m[1].lit, m[1].arrow, m[1].row.key, m[2].lit, m[2].arrow, m[2].row], [true, null, 's7', true, 'outgoing', null]);
  const inc = { view: 'incoming', shooter: 2, target: 1, key: 'h4', hits: [{ target: 1, damage: 0, points: [] }] };
  m = SP.marks(inc, null);
  assert.deepStrictEqual([m[1].lit, m[1].arrow, m[1].row, m[2].lit, m[2].arrow, m[2].row.key], [true, null, null, true, 'incoming', 'h4']);
  const unnamed = { view: 'incoming', shooter: null, target: 1, key: 'h5', hits: [] };
  m = SP.marks(unnamed, null);
  assert.deepStrictEqual(Object.keys(m), ['1'], 'a shooter the replay does not name: the list\'s vehicle alone');
});
// the page's tileMarks over them: only vehicles in the lists, the arrow in the shooter's team colour, the words
function page(o) {
  const fxById = { 1: { role: 'own' }, 2: { role: 'enemy' }, 3: { role: 'enemy' } };
  return new Function('shotView', 'fxById', 'battle', 't', 'BullbaShotsPanel', takeFunction(PBSRC, 'sideOf') + '\n' + takeFunction(PBSRC, 'tileMarks') + '\nreturn tileMarks();')(
    o.shotView || null, o.fx || fxById, o.battle === undefined ? B : o.battle, o.t, SP);
}
ok('tileMarks: the shots of the moment with no view open; the arrow coloured by its shot\'s shooter', () => {
  const m = page({ t: 20.5 });
  assert.strictEqual(m.open, false);
  assert.deepStrictEqual([m.by[2].side, m.by[3].side], ['enemy', 'enemy']);
  assert.ok(/^Fired just now\n/.test(m.by[2].tip) && /^Hit just now\n/.test(m.by[3].tip));
  assert.deepStrictEqual(Object.keys(page({ t: 20.5, fx: { 2: { role: 'enemy' } } }).by), ['2'], 'a vehicle not in the lists: no mark');
  assert.deepStrictEqual(page({ t: 20.5, battle: null }).by, {}, 'no battle: nothing');
});
ok('tileMarks with a shot view open: the open shot only, its other vehicle\'s 1.41 words', () => {
  const row = { view: 'outgoing', shooter: 1, target: 2, key: 's7', hits: [{ target: 2, damage: 300, points: [] }] };
  const m = page({ t: 20.5, shotView: { active: () => true, row: () => row } });
  assert.strictEqual(m.open, true);
  assert.deepStrictEqual(Object.keys(m.by).sort(), ['1', '2']);
  assert.ok(/^Target of the open shot\n/.test(m.by[2].tip) && m.by[2].side === 'ally');
});
ok('renderList: the arrow from the mark, the list scrolled only for the open shot, the actions rebuilt only when the shot changes', () => {
  const rl = takeFunction(PBSRC, 'renderList');
  assert.ok(/var mk = tileMarks\(\);/.test(rl));
  assert.ok(/row\.shot\.textContent = BullbaRows\.dirGlyph\(mm\.arrow\)/.test(rl) && /if \(mk\.open\) showInList\(row\.el\.parentNode, row\.el\)/.test(rl));
  assert.ok(/if \(row\.actKey !== actKey\)/.test(rl) && /shotActions\(mm\.row, mk\.open\)/.test(rl));
  assert.ok(/acts\.className = 'veh-acts'; acts\.hidden = true;/.test(rl));
  assert.ok(!/function shotMark\(/.test(PBSRC), 'the old one-vehicle mark is replaced, not kept beside it');
});
ok('the actions do not move the tile: an absolute overlay at the tile\'s inner edge, the tile its positioned parent', () => {
  const acts = (/\.veh-acts \{([^}]*)\}/.exec(HTML) || [])[1] || '';
  assert.ok(/position:absolute/.test(acts) && /right:16px/.test(acts), acts);
  assert.ok(/\.tlist\.enemy \.veh-acts \{ right:auto; left:16px; \}/.test(HTML), 'the mirrored list: at its inner (left) edge');
  assert.ok(/\.veh-tile \{ position:relative;[^}]*overflow:hidden/.test(HTML));
});

// ---- the two actions: the existing widgets, links and handlers -----------------------------------------------------
function actions(o) {
  const made = [], R = { openLink(name, title, open, tag, icon) { const a = { name, title, open, tag, icon, attr: {}, setAttribute(k, v) { this.attr[k] = v; } }; made.push(a); return a; } };
  const loc = { href: '' }, sent = [];
  const host = { game: !!o.game, canSend: () => !!o.game, send(c, p) { sent.push([c, p]); return Promise.resolve(); } };
  const env = { BullbaRows: R, BullbaShotsPanel: SP, INDEX: o.index, BID: 'b1', battle: { meta: { serverStart: 1000 } }, host, BASE: '../', location: loc,
    panel: o.panel || null, played: [] };
  const names = ['hitsKnown', 'shotParam', 'hitsOpener', 'hitsLink', 'shotActions'];
  const kit = new Function(...Object.keys(env), 'function playRow(row) { played.push(row.key); }\n' + names.map((n) => takeFunction(PBSRC, n)).join('\n') +
    '\nreturn { shotActions: shotActions, hitsOpener: hitsOpener };')(...Object.values(env));
  return { kit, made, loc, sent, played: env.played };
}
const hitRow = { view: 'outgoing', shooter: 5, target: 6, key: 's3', shot: { index: 3, shotId: '77' }, hits: [{ t: 12.5, attacker: 5, target: 6, damage: 200, points: [] }] };
ok('play this shot: the replay player\'s icon, the same action as the shots panel\'s row click (playRow)', () => {
  const k = actions({ index: { battles: [] } });
  const list = k.kit.shotActions(hitRow, false);
  assert.strictEqual(list.length, 1, 'Hits cannot show this battle: no Hits icon');
  assert.deepStrictEqual([list[0].icon, list[0].tag], ['replays-icon.png', 'button']);
  list[0].open(); assert.deepStrictEqual(k.played, ['s3']);
  assert.ok(/pick: function \(row, j\) \{ playRow\(row, j\); \}/.test(PBSRC), 'the panel\'s row click goes through the same playRow');
  assert.ok(/function playRow\(row, j\) \{\s*var sv = shotViewer\(\);\s*if \(sv\) \{ setFollow\(null\); sv\.open\(row\); return; \}/.test(PBSRC));
  assert.ok('data-tip-own' in list[0].attr);
});
ok('open in Bullba Hits: only when Hits can show the shot (its battle in Hits\' index, a hit), the Hits icon', () => {
  const k = actions({ index: { battles: [{ id: 'b1' }] } });
  const list = k.kit.shotActions(hitRow, false);
  assert.deepStrictEqual(list.map((a) => a.icon), ['replays-icon.png', 'menu-icon.png']);
  assert.strictEqual(actions({ index: { battles: [{ id: 'b1' }] } }).kit.shotActions({ view: 'outgoing', shooter: 5, key: 's4', shot: null, hits: [] }, false).length, 1,
    'a shot with no hit: nothing to open in Hits');
});
ok('(4) the tile\'s Hits action builds the link the removed icon built: battle, the hit\'s server time, attacker, target, focus, shot id', () => {
  const k = actions({ index: { battles: [{ id: 'b1' }] } });
  k.kit.shotActions(hitRow, false)[1].open();
  assert.strictEqual(k.loc.href, '../Viewer.html#battle=b1&at=1012.5&attacker=5&target=6&focus=5&shotId=77', 'outside the game: Hits\' page, the shooter in focus');
  const g = actions({ index: { battles: [{ id: 'b1' }] }, game: true, panel: { shown: () => 6 } });
  g.kit.shotActions(hitRow, true)[1].open();
  assert.deepStrictEqual(g.sent[0], ['bullba_hits', { action: 'openHits', battleId: 'b1', at: 1012.5, attacker: 5, target: 6, focus: 6, shotIndex: 3, shotId: '77' }],
    'in the game: the mod\'s openHits; the open shot\'s focus is the shots panel\'s vehicle, as the removed icon had it');
});
ok('(4) the icon under the top bar is gone with all it alone used; the link builder stays', () => {
  assert.ok(!/sv-jump-row/.test(HTML) && !/sv-jump-row/.test(ROWS_CSS), 'no #sv-jump-row markup or style');
  assert.ok(!/function jumpLink|function dropJump|o\.jumpRow|o\.jumpTile|o\.hits\(/.test(SVSRC), 'no jump link code in shot-view.js');
  assert.ok(!/jumpRow:|jumpTile:|hits: function \(row\)/.test(takeFunction(PBSRC, 'shotViewer')), 'shotViewer hands the view no link options');
  assert.ok(/function hitsOpener\(row, id\)/.test(PBSRC) && /#hits-replay-link\.view-jump/.test(ROWS_CSS), 'hitsOpener kept; Hits\' own .view-jump link kept');
});

// ---- part 2: two recorded battles -----------------------------------------------------------------------------------
const FIX = path.join(__dirname, 'fixtures-local', 'follow-wrecks-2026-11-23');
const BATTLES = ['8104287255270072-da8c78fa78ef', '4242119518723363-da8c78fa78ef'];
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
(async () => {
  if (!fs.existsSync(path.join(FIX, BATTLES[0] + '.wotreplay'))) { console.log('team marks: ' + passed + ' passed (recorded battles skipped: no local fixture)'); return; }
  const PB = require(path.join(WEB, 'playback', 'battle.js'));
  PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
  const defs = data(path.join(FIX, 'defs-56b4b1d7.js')), seen = [];
  for (const id of BATTLES) {
    const info = data(path.join(FIX, id + '.js'));
    const stream = await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, id + '.wotreplay'))), info.id);
    const b = PB.build(defs, info, stream).battle;
    let most = 0, sum = 0, n = 0;
    for (let t = 0; t < b.meta.end; t += 0.25) { const k = SP.firing(b, t).length; most = Math.max(most, k); sum += k; n++; }
    seen.push(info.record.mapTitle + ': at most ' + most + ' shooters lit at once, ' + (sum / n).toFixed(2) + ' on average (every 0.25 s)');
    ok('recorded battle ' + info.record.mapTitle + ': marks stay few with the ' + SP.LIT_MIN + ' s window (at most ' + most + ')', () => assert.ok(most > 0 && most < 10));
  }
  console.log('team marks: ' + passed + ' passed (' + seen.join('; ') + ')');
})().catch((e) => { console.error(e); process.exit(1); });
