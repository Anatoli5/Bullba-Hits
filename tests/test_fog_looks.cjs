// BACKLOG 157 stage 2 (03.12.2026, the user: the looks he marks "To game" on the fog preview page appear in the replay
// player by themselves and follow his edits). The preview page rewrites mods/configs/local.armor_inspector/looks/fog.js;
// the player reads it about once a second (playback.js fogLookPoll) and sky.js looks() decides. Checked here: receive ->
// the list; the conversion of a file look into the look drawLook takes; the same stamp -> no redraw; an unknown version
// ignored; the chosen slot gone -> the default; the page's wiring (the tag, its removal, the row, the store).
// 19.12.2026 (the owner: a player who turns Surroundings on must see a good look, not the black sky): nothing chosen
// draws the built-in look (sky.js DEFAULT_LOOK, his slot 9), 'custom' the sliders.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
vm.runInThisContext(read('web/playback/sky.js'), { filename: 'sky.js' });
const S = globalThis.BullbaSky;

// a file as the page's gameText writes it (outputs/preview/fog/page.js gameLook): F's values, or null for no fog
const F3 = { ceil: 0.9, view: 0, band: 0.93, bandH: 4.5, soft: 0.28, hazeB: 0.55, hazeT: '', hazeTk: 0,
  layers: [{ on: true, b: 0.55, t: '', k: 0, pts: [[0, 0, 235], [20, 0.27, 235]] }, { on: true, b: 0.55, t: '', k: 0, pts: [[0, 0, 540], [150, 1, 540]] },
    { on: true, b: 0.55, t: 'a08060', k: 0.3, pts: [[0, 0, 3000], [100, 0, 3000], [460, 0.57, 3000]] }, { on: false, b: 0.8, t: '', k: 0, pts: [[0, 0, 3000], [2000, 0.4, 3000]] }] };
const file = (stamp, looks) => ({ version: 1, stamp, looks });
const L3 = { slot: 3, fog: F3, sky: { choice: 'game', bright: 0.6, horizon: 3, share: 0.9 }, far: true };
const L5 = { slot: 5, fog: null, sky: { choice: 'drawn', bright: 0.65, horizon: 0, share: 1 }, far: false };

ok('a file look -> the look drawLook takes: mode F with its values (null: no fog), the sky group, the far relief', () => {
  const l = S.fileLook(L3);
  assert.deepStrictEqual(l, { fog: 'F', sky: 'game', skyB: 0.6, raise: 3, mix: 0.9, far: true, values: { F: F3 } });
  assert.deepStrictEqual(S.lookFog(l), S.fValues(F3), 'drawn as the F values themselves');
  assert.strictEqual(S.lookFog(S.fileLook(L5)), null);
  const U = S.uniforms(), o = S.setLook(U, l, { on: true, sky: { bc1: [1], w: 4, h: 4, row0: [1, 0], row2: [0, 1] } });
  assert.ok(o.mode === 'game' && o.skyB === 0.6 && o.raise === 3 && o.mix === 0.9 && o.far && U.uSfX.value[2] === 4 && U.uSfL.value[12 + 1] === 0, JSON.stringify(o));
  assert.ok(!('fromE' in S), 'no mode E in the product: the file always carries F');
});
ok('receive -> the list; the same stamp -> nothing; an unknown version or a malformed file ignored', () => {
  const R = S.looks();
  assert.deepStrictEqual(R.receive(file(100, [L3, L5])), { list: true, redraw: false }, 'nothing chosen: the list only');
  assert.deepStrictEqual(R.slots(), [3, 5]); assert.deepStrictEqual(R.drawn(), S.fileLook(S.DEFAULT_LOOK), 'the default');
  assert.deepStrictEqual(R.receive(file(100, [L3])), { list: false, redraw: false }, 'the same stamp: not read again');
  assert.deepStrictEqual(R.receive({ version: 2, stamp: 200, looks: [] }), { list: false, redraw: false }); assert.deepStrictEqual(R.slots(), [3, 5]);
  [null, {}, { version: 1, stamp: 300 }, { version: 1, stamp: 300, looks: 'x' }].forEach(d => assert.deepStrictEqual(R.receive(d), { list: false, redraw: false }, JSON.stringify(d)));
  assert.deepStrictEqual(R.receive(file(400, [L5, { slot: 'x' }, L5, L3])), { list: true, redraw: false }, 'a new order: the list again');
  assert.deepStrictEqual(R.slots(), [5, 3], 'a look without a slot or a repeated slot skipped');
});
ok('a chosen slot: drawn; its edits redraw, others\' do not; gone -> the default, back -> drawn again', () => {
  const R = S.looks();
  assert.deepStrictEqual(R.pick(3), { list: false, redraw: false }, 'chosen before the file arrives: the default still');
  assert.strictEqual(R.wanted(), 3); assert.deepStrictEqual(R.drawn(), S.fileLook(S.DEFAULT_LOOK));
  assert.deepStrictEqual(R.receive(file(1, [L3, L5])), { list: true, redraw: true }, 'the file brings it');
  assert.deepStrictEqual(R.drawn(), S.fileLook(L3));
  const L5b = Object.assign({}, L5, { far: true });
  assert.deepStrictEqual(R.receive(file(2, [L3, L5b])), { list: false, redraw: false }, 'another slot edited: no redraw');
  const L3b = JSON.parse(JSON.stringify(L3)); L3b.fog.layers[0].pts[1][1] = 0.4;
  assert.deepStrictEqual(R.receive(file(3, [L3b, L5b])), { list: false, redraw: true }, 'its own edit: redrawn at once');
  assert.deepStrictEqual(R.receive(file(4, [L3b, L5b])), { list: false, redraw: false }, 'rewritten unchanged (a new stamp): no redraw');
  assert.deepStrictEqual(R.receive(file(5, [L5b])), { list: true, redraw: true }, 'its slot gone: the default');
  assert.deepStrictEqual(R.drawn(), S.fileLook(S.DEFAULT_LOOK)); assert.strictEqual(R.wanted(), 3, 'the choice kept');
  assert.deepStrictEqual(R.receive(file(6, [L3b, L5b])), { list: true, redraw: true }, 'marked again: drawn again');
  assert.deepStrictEqual(R.pick(''), { list: false, redraw: true }, 'the default chosen'); assert.strictEqual(R.wanted(), null);
  assert.deepStrictEqual(R.pick(null), { list: false, redraw: false });
  assert.deepStrictEqual(R.pick('custom'), { list: false, redraw: true }, 'custom: the sliders'); assert.strictEqual(R.drawn(), null); assert.strictEqual(R.wanted(), 'custom');
});
ok('the page: the file loaded by a removed script tag about once a second, the row hidden without looks, the choice kept beside the store', () => {
  const js = read('web/playback/playback.js'), html = read('web/playback.html');
  assert.ok(/window\.BullbaFogLooks = \{ receive: function \(d\) \{ fogLookAnswer\(fogLooks\.receive\(d\)\); \} \};/.test(js), 'the global the file calls');
  assert.ok(/t\.src = '\.\.\/looks\/fog\.js\?t=' \+ Date\.now\(\);/.test(js) && /t\.onload = function \(\) \{ t\.remove\(\); fogLookTag = null; \};/.test(js)
    && /t\.onerror = function \(\) \{ t\.remove\(\); fogLookTag = null; if \(!fogLookDisk\) fogLookGone = true; \};/.test(js), 'a cache-buster; the tag removed after each load, an error silent');
  // 18.12.2026: from a web address a missing file stops the look after its first failure (no 404 each second); from disk as before
  assert.ok(/var fogLookDisk = \/\^file:\/i\.test\(location\.href\), fogLookGone = false;/.test(js), 'from disk told apart by the page\'s address');
  assert.ok(/if \(fogLookGone \|\| fogLookTag \|\| document\.hidden \|\| !skyMesh \|\| !\$\('sw-surround'\)\.checked\) return;/.test(js) && /setInterval\(fogLookPoll, 1000\);/.test(js), 'only while visible, the map up, the surroundings on');
  assert.ok(/drawLook\(fogLooks\.drawn\(\) \|\| slidersLook\(\)\);/.test(js) && /function slidersLook\(\) \{\s*return BullbaSky\.sliderLook\(\{/.test(js), 'one path: the default, a file look or the sliders');
  assert.ok(/<div class="srow" id="row-fog-look"><label title="Fog look \(experimental\)&#10;[^&]+\.&#10;• [^"]*">fog look <select id="sel-fog-look"><option value="" selected>default<\/option><option value="custom">custom<\/option><option value="game">game<\/option><option value="near">game \+ near fog<\/option><\/select><\/label><button id=\"fog-edit\" [^>]*><svg .*?<\/svg><\/button><\/div>/.test(html), 'the row always shown: default (selected), then custom, then game, then game + near fog');
  const sur = html.indexOf('id="set-surroundings"'), row = html.indexOf('id="row-fog-look"');
  assert.ok(row > sur && row < html.indexOf('id="sel-sky"'), 'the first row of Surroundings');
  assert.ok(/:not\(#sel-fog-look\)/.test(js) && /o\.fogLook = fogLooks\.wanted\(\);/.test(js) && /fogLookPick\(settingStore\.field\('fogLook'\)\);/.test(js), 'kept as a field (its options come after restore)');
  assert.ok(/fogLookPick\(null\); settingStore\.reset\(\);/.test(js), 'Reset: the default');
  assert.ok(/while \(el\.options\.length > 4\) el\.remove\(4\);/.test(js) && /el\.value = !on \? BullbaSky\.CUSTOM : w === BullbaSky\.GAME \|\| w === BullbaSky\.NEAR \? w : w != null && ns\.indexOf\(w\) >= 0 \? String\(w\) : '';/.test(js), 'the list: default, custom, game and game + near fog kept, a slot absent shows default');
  assert.ok(!/row-fog-look'\)\.hidden/.test(js), 'the row never hidden');
  const set = /var FOG_LOOK_SET = (\[[^\]]*\]);/.exec(js); assert.ok(set, 'FOG_LOOK_SET');
  JSON.parse(set[1].replace(/'/g, '"')).forEach(id => assert.ok(html.indexOf('id="' + id + '"') > sur, id + ' in Surroundings'));
  assert.ok(/FOG_LOOK_SET\.forEach\(function \(id\) \{ \$\(id\)\.disabled = on; \}\);/.test(js), 'greyed while the default or a file look is drawn');
});
// 19.12.2026: the built-in look and the stored choice (the settings box's field fogLook, read back by pick)
ok('the built-in look: the owner\'s slot 9 in the file\'s shape; nothing chosen -> it; custom -> the sliders; a stored slot -> that slot, absent -> the default', () => {
  const D = S.DEFAULT_LOOK;
  assert.strictEqual(D.slot, 9); assert.deepStrictEqual(D.sky, { choice: 'game', bright: 0.65, horizon: 0, share: 1 }); assert.strictEqual(D.far, true);
  assert.deepStrictEqual(D.fog.layers.map(l => l.pts), [[[0, 0, 5], [20, 0.84, 5]], [[0, 0, 35], [150, 0.79, 35]], [[0, 0, 3000], [100, 0, 3000], [460, 0.66, 3000]]]);
  const d = S.fileLook(D);
  assert.deepStrictEqual(d, { fog: 'F', sky: 'game', skyB: 0.65, raise: 0, mix: 1, far: true, values: { F: D.fog } });
  // a fresh page: nothing stored (field fogLook undefined / null), no looks file (every other player)
  [undefined, null, ''].forEach(v => { const R = S.looks(); R.pick(v); assert.deepStrictEqual(R.drawn(), d, String(v)); assert.strictEqual(R.wanted(), null); });
  const U = S.uniforms(), o = S.setLook(U, d, { on: true, sky: null });
  assert.ok(o.mode === 'drawn' && o.choice === 'game' && o.far && o.fog && U.uSfX.value[2] === 3, 'game falls to drawn without a panorama; the far relief follows the look: ' + JSON.stringify(o));
  assert.strictEqual(S.setLook(S.uniforms(), d, { on: false }).mode, 'off', 'the switch off: nothing');
  // stored 'custom' -> the sliders (drawn() null: playback.js applySky draws sliderLook)
  const C = S.looks(); C.pick('custom'); C.receive(file(1, [L3])); assert.strictEqual(C.drawn(), null); assert.strictEqual(C.wanted(), 'custom');
  // stored slot present in the file -> the FILE's slot (the owner's own retuned slot 9 wins over the built-in copy)
  const L9 = Object.assign({}, D, { sky: Object.assign({}, D.sky, { bright: 0.8 }) });
  const P = S.looks(); P.pick(9); assert.deepStrictEqual(P.drawn(), d, 'before the file: the default');
  assert.deepStrictEqual(P.receive(file(1, [L3, L9])), { list: true, redraw: true }); assert.deepStrictEqual(P.drawn(), S.fileLook(L9));
  // stored slot absent -> the default
  const A = S.looks(); A.pick(7); A.receive(file(1, [L3, L5])); assert.deepStrictEqual(A.drawn(), d); assert.strictEqual(A.wanted(), 7, 'kept for when it comes');
});
// The user's case, 1.48 (09.12): with no looks file at all the row "fog look" stood in Settings with "sliders" alone -
// the row's `hidden` was overridden by the rows' own `display:flex`. A hidden row of Settings must not be displayed.
ok('the page: a hidden Settings row is not displayed (the fog look row without a file)', () => {
  // the Settings rows' rules: the top line's panel (web/topline.css, BACKLOG 171), shared by both pages' Settings
  const css = read('web/topline.css');
  const flex = /\.bb-tl-panel \.srow\{[^}]*display:flex/.test(css), off = /\.bb-tl-panel \.srow\[hidden\]\{display:none\}/.test(css);
  assert.ok(!flex || off, 'the rows are display:flex, so `hidden` needs its own rule: .bb-tl-panel .srow[hidden]{display:none}');
  assert.ok(css.indexOf('.bb-tl-panel .srow[hidden]') > css.indexOf('.bb-tl-panel .srow{'), 'the rule stands after the rows\' own, so it wins');
});
console.log('# ' + passed + ' passed');
