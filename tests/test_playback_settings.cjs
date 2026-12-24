// The replay viewer's remembered settings, version 6 (27.11): web/playback/playback.js settingsRead, read from the page's
// own source (from "function settingsRead" up to the "end settingsRead" line). Checked: a stored unchecked "smooth camera"
// becomes Mouse smoothing 'off', a checked one 'current'; the stored vehicle brightness is dropped once (the new default
// 1.5 holds); a box of version 6 keeps both as stored; the earlier migrations still run. And the host's pointer-feed
// figures (web/host.js feedGaps, read the same way): the intervals of 25 ms and longer, 33 ms and longer, of how many.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
function cut(file, from, to) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a > 0 && b > a, from + ' found in ' + file);
  return src.slice(a, b);
}
const box = {};
// settingsRead takes the old starting values from sky.js (version 10)
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'sky.js'), 'utf8'), box);
vm.runInNewContext(cut('web/playback/playback.js', '  function settingsRead', '  // end settingsRead') + '\nthis.settingsRead = settingsRead;', box);
const read = box.settingsRead;

const v5 = (values) => read({ v: 5, values: Object.assign({ 'sel-relief': 'game', 'rng-vbright': '1' }, values) });
let r = v5({ 'sw-smooth-cam': false });
ok(r['mouse-smoothing'] === 'off' && !('sw-smooth-cam' in r), 'an unchecked smooth camera becomes off', r);
r = v5({ 'sw-smooth-cam': true });
ok(r['mouse-smoothing'] === 'current' && !('sw-smooth-cam' in r), 'a checked smooth camera becomes current', r);
ok(!('rng-vbright' in r) && r['sel-relief'] === 'game', 'the stored brightness dropped once, the rest kept', r);
r = v5({});
ok(!('mouse-smoothing' in r) && !('rng-vbright' in r), 'no smooth camera stored: the select keeps its default', r);
r = read({ v: 6, values: { 'mouse-smoothing': '33', 'rng-vbright': '0.8' } });
ok(r['mouse-smoothing'] === '33' && r['rng-vbright'] === '0.8', 'a box of version 6 keeps both as stored', r);
r = read({ v: 3, values: { 'sw-sky': true, 'rng-light': '0.5', 'rng-panel-a': '1', 'sw-smooth-cam': false } });
ok(!('sw-sky' in r) && !('rng-light' in r) && !('rng-panel-a' in r) && r['mouse-smoothing'] === 'off', 'the earlier migrations still run', r);
// version 8 (29.11, the user on 1.42): a stored sky 'game' of version 7 (1.42's default, written with every control) is
// dropped once - the new default off holds; a stored 'drawn' / 'off' was chosen and stays; a box of version 8 keeps 'game'
r = read({ v: 7, values: { 'sel-sky': 'game', 'sel-extent': 'chunks' } });
ok(!('sel-sky' in r) && r['sel-extent'] === 'chunks', 'version 7: a stored sky game dropped, the rest kept', r);
r = read({ v: 7, values: { 'sel-sky': 'drawn' } });
ok(r['sel-sky'] === 'drawn', 'version 7: a stored sky drawn kept', r);
r = read({ v: 8, values: { 'sel-sky': 'game' } });
ok(r['sel-sky'] === 'game', 'version 8: a stored sky game kept', r);
// version 9 (29.11 after 1.44, the user): the top line's surroundings switch - on for a box whose sky was on (1.44 wrote
// every control, so a box of version 8 holds its sky choice), off otherwise; the choice and the block kept; the fog's
// density changed its meaning - dropped once; the horizon haze slider gone - dropped at any version
r = read({ v: 8, fogLook: 'custom', values: { 'sel-sky': 'game', 'sw-far': true, 'rng-fog': '0.4', 'rng-fog-bright': '0.3', 'rng-sky-haze': '0.6' } });
ok(r['sw-surround'] === true && r['sel-sky'] === 'game' && r['sw-far'] === true && r['rng-fog-bright'] === '0.3' && !('rng-fog' in r) && !('rng-sky-haze' in r), 'version 8, sky game: the switch on, the choices kept, the density dropped', r);
r = read({ v: 8, values: { 'sel-sky': 'drawn' } });
ok(r['sw-surround'] === true && r['sel-sky'] === 'drawn', 'version 8, sky drawn: the switch on', r);
r = read({ v: 8, fogLook: 'custom', values: { 'sel-sky': 'off', 'sw-far': true } });
ok(r['sw-surround'] === false && r['sel-sky'] === 'off' && r['sw-far'] === true, 'version 8, sky off: the switch off, the far relief choice kept for later', r);
r = read({ v: 7, values: { 'sel-sky': 'game' } });
ok(r['sw-surround'] === false && !('sel-sky' in r), 'version 7, sky game (1.42\'s default, dropped by version 8): the switch off', r);
r = read({ v: 9, values: { 'sw-surround': false, 'sel-sky': 'game', 'rng-fog': '0.5', 'rng-sky-haze': '0.6' } });
ok(r['sw-surround'] === false && r['sel-sky'] === 'game' && r['rng-fog'] === '0.5' && !('rng-sky-haze' in r), 'version 9: as stored (the horizon haze still dropped)', r);
// version 10 (30.11 after 1.45, the user): his tuned fog the sliders' starting values - a stored value equal to the old
// starting value (written by every save, not told apart from a choice) gives way; a moved one is kept; version 10 as stored
r = read({ v: 9, values: { 'rng-fog': '0.9', 'rng-fog-start': '400', 'rng-fog-grad': '1500', 'rng-fog-height': '150', 'rng-fog-bright': '0.7', 'rng-sky-bright': '0.70', 'rng-sky-hor': '0', 'sw-surround': true } });
ok(['rng-fog', 'rng-fog-start', 'rng-fog-grad', 'rng-fog-height', 'rng-fog-bright', 'rng-sky-bright'].every((k) => !(k in r)) && r['rng-sky-hor'] === '0' && r['sw-surround'] === true, 'version 9: the old starting values dropped once, the rest kept', r);
r = read({ v: 9, values: { 'rng-fog': '0.91', 'rng-fog-start': '0', 'rng-fog-grad': '100', 'rng-fog-height': '210', 'rng-fog-bright': '0.55', 'rng-sky-bright': '0.65' } });
ok(r['rng-fog'] === '0.91' && r['rng-fog-start'] === '0' && r['rng-fog-grad'] === '100' && r['rng-fog-height'] === '210' && r['rng-fog-bright'] === '0.55' && r['rng-sky-bright'] === '0.65', 'version 9, his own values: all kept', r);
r = read({ v: 10, values: { 'rng-fog': '0.9', 'rng-fog-start': '400' } });
ok(r['rng-fog'] === '0.9' && r['rng-fog-start'] === '400', 'version 10: as stored', r);
// version 11 (22.12): the far relief switch, on by default, rules under every fog look: a stored one stays only beside the custom look
ok(!('sw-far' in read({ v: 10, fogLook: null, values: { 'sw-far': false } })) && read({ v: 10, fogLook: 'custom', values: { 'sw-far': false } })['sw-far'] === false
  && read({ v: 11, fogLook: null, values: { 'sw-far': false } })['sw-far'] === false, 'version 11: the far relief switch');
// version 12 (22.12): object detail off by default - 1.70's stored one goes, a later one stays; the far forest's switch became its density
{ const a = read({ v: 11, fogLook: null, values: { 'rng-detail': '100', 'sw-far-flora': false } }), b = read({ v: 11, fogLook: null, values: { 'sw-far-flora': true } }), c = read({ v: 12, fogLook: null, values: { 'rng-detail': '100', 'rng-far-flora': '40' } });
  ok(!('rng-detail' in a) && a['rng-far-flora'] === '0' && !('sw-far-flora' in a) && !('rng-far-flora' in b) && c['rng-detail'] === '100' && c['rng-far-flora'] === '40', 'version 12: object detail, the far forest'); }
// version 13 (23.12): 1.73 wrote its default 60 pictures a second with every save - not a choice, dropped once; 40 and 30 were chosen
{ const rate = (v, x) => read({ v, fogLook: null, values: { 'sel-rate': x } })['sel-rate'];
  ok(rate(12, '60') === undefined && rate(12, '40') === '40' && rate(12, '30') === '30' && rate(13, '60') === '60', 'version 13: a stored 60 of 1.73 is not a choice');
  // version 14 (24.12): 30 by default; the auto that 1.74 and 1.75 wrote with every save goes once, a chosen rate stays
  ok(rate(13, 'auto') === undefined && rate(13, '40') === '40' && rate(13, '30') === '30' && rate(14, 'auto') === 'auto' && rate(14, '60') === '60', 'version 14: a stored auto of 1.74 is not a choice'); }
ok(read(null) === null && read({ v: 5 }) === null, 'no box, no values');
const stored = { v: 5, values: { 'sw-smooth-cam': false } }; read(stored);
ok(stored.values['sw-smooth-cam'] === false, 'the parsed box itself is not changed');

const hb = {};
vm.runInNewContext('function r1(x){return Math.round(x*10)/10;}\n' + cut('web/host.js', '  function feedGaps', '  host.feedGaps') + '\nthis.feedGaps = feedGaps;', hb);
const g = hb.feedGaps([16, 16.5, 17, 18, 24.9, 25, 30, 33, 61.04]);
ok(g.n === 9 && g.over25 === 4 && g.over33 === 2 && g.longest === 61, 'the feed\'s gaps: 25+ and 33+ of how many, the longest', g);
ok(hb.feedGaps([]) === null, 'no intervals: nothing to say');

// A trial Mouse smoothing choice of build 1.36 ("32" ... "35") stored in either page's settings falls back to the default (3 since 27.11)
// when the page opens: settingsRead keeps it as stored, and the store (web/settings-store.js, `valid` in restore) takes a
// stored value only when it is still one of the select's options - the options read from each page. A stored "3" (back
// as an option, 27.11) and "off" are kept.
function optionsOf(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), m = /<select id="mouse-smoothing"[^>]*>([\s\S]*?)<\/select>/.exec(src);
  assert.ok(m, '#mouse-smoothing found in ' + file);
  return [...m[1].matchAll(/<option value="([^"]*)"( selected)?>/g)].map((o) => ({ value: o[1], selected: !!o[2] }));
}
function storeBox(stored) {
  const ls = { 'k': JSON.stringify(stored) }, win = { localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = v; }, removeItem: (k) => { delete ls[k]; } },
    addEventListener() {}, setTimeout, clearTimeout };
  const sb = { window: win, document: { addEventListener() {} } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'settings-store.js'), 'utf8'), sb);
  win.BullbaSettings._ls = () => ls['k'];   // the stored box as written
  return win.BullbaSettings;
}
function select(opts) {
  const options = opts.map((o) => ({ value: o.value }));
  const def = (opts.find((o) => o.selected) || opts[0]).value;
  return { id: 'mouse-smoothing', tagName: 'SELECT', type: 'select-one', options, value: def, ran: 0,
    querySelector: (q) => (q === 'option[selected]' ? { value: def } : null), addEventListener() {}, onchange() { this.ran++; } };
}
for (const file of ['web/playback.html', 'web/index.html']) {
  const opts = optionsOf(file);
  ok(opts.map((o) => o.value).join() === 'current,off,3' && opts.filter((o) => o.selected).map((o) => o.value).join() === '3', file + ': Current, Off and 3 (default) only', opts);
  for (const old of ['32', '33', '34', '35']) {
    // the page opens with the HTML default in the select; the restore runs its handler once (BullbaFrame.smoothing)
    const S = storeBox({ v: 6, values: { 'mouse-smoothing': old } }), el = select(opts);
    S.bind({ key: 'k', version: 6, read: file === 'web/playback.html' ? read : undefined, controls: [el] }).restore();
    ok(!S.valid(el, old) && el.value === '3' && el.ran === 1, file + ': a stored ' + old + ' opens as the default 3', { value: el.value });
  }
  for (const kept of ['off', '3', 'current']) {
    const S2 = storeBox({ v: 6, values: { 'mouse-smoothing': kept } }), el2 = select(opts);
    S2.bind({ key: 'k', version: 6, read: file === 'web/playback.html' ? read : undefined, controls: [el2] }).restore();
    ok(el2.value === kept, file + ': a stored ' + kept + ' is kept', { value: el2.value });
  }
}

// The user's case (27.11, build 1.36): the replay viewer reopened after a game restart drew the foliage see-through
// (the shot view's 0.5) while the Foliage slider showed 0 - his stored value, which the store had kept (his CEF profile:
// every box of that day holds "rng-foliage":"0"). The page's own foliage code (playback.js, from "function setFoliage"
// to "function withFade" and from "var foliageForced" to the "Y14" comment) runs with the real store as at page open:
// built, restored, the shot view opened on a shot, a save while it is open, the shot view left. At each step the slider
// shows what the shader draws (uSee); the store keeps the user's own value, never the shot view's.
// The slider sits on the top line since 27.11 (outside #settings): the store's controls must still take it.
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  const outside = html.indexOf('id="rng-foliage"') < html.indexOf('<div id="settings"');
  const sel = /var settingStore = BullbaSettings\.bind\([\s\S]*?querySelectorAll\('([^']*)'\)/.exec(pb);
  ok(sel && (!outside || sel[1].split(',').some((s) => s.trim() === '#rng-foliage')), 'the Foliage slider, where it sits, is one of the remembered controls', { outside, sel: sel && sel[1] });
  // 28.11 after 1.39: the slider is the DRAWN share (1 whole); the shader's uSee the see-through share, 1 - it; a box of
  // version 6 holds the old see-through value, turned once by settingsRead
  function page(stored, version) {
    const S = storeBox({ v: version || 6, values: stored });
    const slider = { id: 'rng-foliage', type: 'range', tagName: 'INPUT', min: '0', max: '1', defaultValue: '1', value: '1', addEventListener() {} };
    const label = { textContent: '1.00' }, els = { 'rng-foliage': slider, 'foliage-v': label };
    const sb = { $: (id) => els[id], fadeU: { uSee: { value: 0 } } };
    vm.runInNewContext(cut('web/playback/playback.js', '  function setFoliage', '  function withFade') +
      cut('web/playback/playback.js', '  var foliageForced', '  // Y14') +
      '\nthis.setFoliage = setFoliage; this.shotFoliage = shotFoliage; this.settingOwn = typeof settingOwn === "function" ? settingOwn : undefined;', sb);
    slider.oninput = function () { sb.setFoliage(); };   // playback.js: $('rng-foliage').oninput
    const store = S.bind({ key: 'k', version: 7, read, own: sb.settingOwn, controls: [slider] });
    sb.setFoliage(null); store.restore();   // the scene built, then the remembered settings applied
    const shown = () => ({ slider: +slider.value, label: label.textContent, drawn: sb.fadeU.uSee.value });
    const agree = (what) => { const s = shown(); ok(Math.abs(s.slider - (1 - s.drawn)) < 1e-9 && s.label === s.slider.toFixed(2), what + ': the slider shows what is drawn (1 - uSee)', s); };
    return { S, sb, slider, store, agree, kept: () => JSON.parse(S._ls())['values']['rng-foliage'] };
  }
  // an old box's see-through v draws as before (uSee = v) and shows as 1 - v
  for (const [old, own] of [['0', '1'], ['0.25', '0.75']]) {
    const p = page({ 'rng-foliage': old });
    ok(+p.slider.value === +own && Math.abs(p.sb.fadeU.uSee.value - +old) < 1e-9, 'stored ' + old + ' by an older build: drawn as before, shown as ' + own, { value: p.slider.value, uSee: p.sb.fadeU.uSee.value });
    p.agree('stored ' + old + ', reopened');
    p.sb.shotFoliage(0.5); p.agree('stored ' + old + ', the shot view open');
    ok(Math.abs(p.sb.fadeU.uSee.value - Math.max(+old, 0.5)) < 1e-9, 'stored ' + old + ', the shot view open: at least half see-through, as before', p.sb.fadeU.uSee.value);
    p.store.saveNow(); ok(p.kept() === own, 'stored ' + old + ': a save while the shot view is open keeps the own value, in the new scale', p.kept());
    p.sb.shotFoliage(null); p.agree('stored ' + old + ', the shot view left');
    ok(+p.slider.value === +own, 'stored ' + old + ': the own value back after the shot view', { value: p.slider.value });
    const again = page({ 'rng-foliage': own }, 7);
    ok(+again.slider.value === +own, 'a box of version 7 is not turned again', { value: again.slider.value });
  }
  const m = page({ 'rng-foliage': '1' }, 7);
  m.sb.shotFoliage(0.5); m.slider.value = '0.2'; m.slider.oninput();
  m.agree('moved to 0.2 in the shot view'); m.store.saveNow();
  ok(m.kept() === '0.2', 'a move in the shot view is the user\'s own value', m.kept());
  m.sb.shotFoliage(null); ok(+m.slider.value === 0.2, 'that value stays after the shot view', { value: m.slider.value }); m.agree('after the shot view');
  const fresh = page({}, 7);
  ok(+fresh.slider.value === 1 && fresh.sb.fadeU.uSee.value === 0, 'nothing stored (and Reset): drawn whole, the solid default as before', { value: fresh.slider.value });
  ok(/id="rng-foliage" min="0" max="1" step="0\.05" value="1"/.test(html) && /<span id="foliage-v" class="dim val">1\.00<\/span>/.test(html), 'the HTML default is 1 (whole), its read-out 1.00');
  ok(/var FOLIAGE = 0\.5 /.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shot-view.js'), 'utf8')), 'the shot view forces 0.5 drawn = 0.5 see-through, unchanged');
  const sv = read({ v: 6, values: { 'rng-foliage': '0.8', 'sel-relief': 'game' } });
  ok(sv['rng-foliage'] === '0.2' && sv['sel-relief'] === 'game', 'settingsRead: version 6 foliage v reads 1 - v, the rest kept', sv);
}
// 28.11 after 1.39 (the user): team tint on the top line - the same control, still remembered; the markers' opacity in Settings
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  // on the top line: its quick-settings slot (BACKLOG 171: playback.html #tl-parts, taken in by playback.js buildTopLine)
  const settingsAt = html.indexOf('<div id="settings"'), topAt = html.indexOf('<span class="tl-pair" id="tl-tint">');
  ok((html.match(/id="rng-tint"/g) || []).length === 1 && topAt > 0 && html.indexOf('id="rng-tint"') > topAt && html.indexOf('id="rng-tint"') < settingsAt, 'team tint: one control, on the top line');
  const sel = /var settingStore = BullbaSettings\.bind\([\s\S]*?querySelectorAll\('([^']*)'\)/.exec(pb);
  ok(sel && sel[1].split(',').some((x) => x.trim() === '#rng-tint'), 'team tint is still one of the remembered controls', sel && sel[1]);
  // 29.11 (the user on 1.40: only 100 % made sense): the markers are drawn whole, the setting is gone; a stored value of
  // 1.40 is ignored (the store restores only the controls the page has)
  ok(!/rng-marker-a|marker-a-v/.test(html) && !/\$\('rng-marker-a'\)|markerAlpha|setMarkerAlpha/.test(pb), 'no marker opacity control, handler or factor');
  const spriteMat = /new T\.Sprite\(new T\.SpriteMaterial\(\{ map: tex, ([^}]*)\}\)\)/.exec(pb);
  ok(spriteMat && !/opacity/.test(spriteMat[1]) && /fog: false/.test(spriteMat[1]), 'the marker\'s material: full strength (three\'s default opacity 1), no fog', spriteMat && spriteMat[1]);
  const T = { Sprite: function (m) { this.material = m; }, SpriteMaterial: function (o) { Object.assign(this, { opacity: 1, fog: true }, o); } };
  const made = new T.Sprite(new T.SpriteMaterial(Function('tex', 'return {' + spriteMat[1] + '};')(null)));
  ok(made.material.opacity === 1 && made.material.fog === false, 'built with those options: opacity 1, fog off', made.material);
  const nick = /var MARKER_NICK = 'rgba\(225,228,232,([\d.]+)\)', MARKER_NUM = 'rgba\(225,228,232,([\d.]+)\)';/.exec(pb);
  ok(nick && Number(nick[1]) > Number(nick[2]) && Number(nick[1]) < 1, 'the nickname a little stronger than before (.72), the HP number as it was', nick && nick.slice(1));
  ok(fs.readFileSync(path.join(__dirname, '..', 'web', 'settings-store.js'), 'utf8').indexOf('o.controls.forEach(function(el){') >= 0, 'the store walks the page\'s controls (a stored id with no control is never read)');
}
// 28.11 (the owner, of 1.37): Settings > Shot view target - three sliders of the shot view's target model, remembered with
// the page's settings (inside #settings, so the store's selector takes them), each with its readout: the outer layers'
// grid lines' brightness and opacity 30 % and 30 % (28.11 after 1.38, the user; 40 % and 50 % before - a value he stored
// stays his), the running gear's fill whose default is Bullba Hits' stored Screen opacity
// (playback.js gearFillDefault writes it as the control's HTML default before the store binds), else the HTML's 20.
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const settingsAt = html.indexOf('<div id="settings"'), resetAt = html.indexOf('id="reset-settings"');
  const want = { 'rng-sv-gear-bright': ['0', '100', '30'], 'rng-sv-gear-alpha': ['5', '100', '30'], 'rng-sv-gear-fill': ['5', '85', '20'] };
  for (const id of Object.keys(want)) {
    const m = new RegExp('<input type="range" id="' + id + '" min="([^"]*)" max="([^"]*)" step="1" value="([^"]*)"').exec(html), at = html.indexOf('id="' + id + '"');
    ok(m && m.slice(1).join() === want[id].join(), id + ': min, max and default', m && m.slice(1));
    ok(at > settingsAt && at < resetAt, id + ': inside #settings, one of the remembered controls');
    const out = new RegExp('<span id="' + id.slice(4) + '-v" class="dim val">([^<]*)</span>').exec(html);
    ok(out && out[1] === want[id][2] + ' %', id + ': its readout beside it shows the default', out && out[1]);
  }
  ok(/Shot view target/.test(html.slice(settingsAt, resetAt)), 'the three under the heading Shot view target');
  const gb = {};
  vm.runInNewContext(cut('web/playback/playback.js', '  function gearFillDefault', '  try { gearFillDefault') + '\nthis.gearFillDefault = gearFillDefault;', gb);
  const S = storeBox({ v: 6, values: {} });
  const fill = () => ({ id: 'rng-sv-gear-fill', type: 'range', tagName: 'INPUT', min: '5', max: '85', defaultValue: '20', value: '20' });
  let el = fill();
  ok(gb.gearFillDefault(el, { 'track-opacity': '35' }, S.valid) && el.defaultValue === '35' && el.value === '35', 'Hits\' stored 35: the default is 35', el);
  ok(S.byDefault(el) === '35', 'the store\'s default (and Reset) is that value');
  el = fill(); ok(!gb.gearFillDefault(el, null, S.valid) && el.defaultValue === '20', 'Hits\' store unreadable: the HTML\'s 20');
  el = fill(); ok(!gb.gearFillDefault(el, { 'track-opacity': '95' }, S.valid) && el.defaultValue === '20', 'a value outside the slider: the HTML\'s 20');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  ok(pb.indexOf('try { gearFillDefault') < pb.indexOf('var settingStore = BullbaSettings.bind'), 'the default is written before the store binds');
  // the new defaults only where nothing is stored: a stored 55 / 40 is kept, an absent key opens at 30
  const range = (id, def) => ({ id, type: 'range', tagName: 'INPUT', min: '0', max: '100', defaultValue: def, value: def, ran: 0, addEventListener() {}, oninput() { this.ran++; } });
  const S2 = storeBox({ v: 6, values: { 'rng-sv-gear-bright': '55' } }), br = range('rng-sv-gear-bright', '30'), al = range('rng-sv-gear-alpha', '30');
  S2.bind({ key: 'k', version: 6, read, controls: [br, al] }).restore();
  ok(br.value === '55' && al.value === '30', 'a stored brightness 55 stays his; the opacity with nothing stored opens at the new 30', { br: br.value, al: al.value });
  const S3 = storeBox({ v: 6, values: { 'rng-sv-gear-bright': '40', 'rng-sv-gear-alpha': '50' } }), b3 = range('rng-sv-gear-bright', '30'), a3 = range('rng-sv-gear-alpha', '30');
  S3.bind({ key: 'k', version: 6, read, controls: [b3, a3] }).restore();
  ok(b3.value === '40' && a3.value === '50', 'stored 40 / 50 (the old defaults, saved by 1.38) are kept as stored', { b: b3.value, a: a3.value });
}
// 28.11 after 1.38 (the user: the value beside a slider as in Bullba Hits): every read-out beside a replay slider is one
// class (.val: a fixed width, tabular figures), a percent written with a space; tooltip points start with Hits' bullet
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  const outs = [...html.matchAll(/<span id="([a-z-]+-v)" class="([^"]*)">([^<]*)<\/span>/g)];
  ok(outs.length >= 14 && outs.every((m) => m[2].split(' ').includes('val')), 'every read-out beside a slider takes .val', outs.map((m) => m[1] + ':' + m[2]));
  ok(outs.filter((m) => /%/.test(m[3])).every((m) => / %$/.test(m[3])), 'a percent read-out written "12 %"', outs.map((m) => m[3]));
  ok(/\.val \{[^}]*min-width:3\.5em[^}]*font-variant-numeric:tabular-nums/.test(html), '.val: Hits\' fixed width and tabular figures (style.css .hatch-row output)');
  ok(!/\+ '%'/.test(pb) && /\+ ' %'/.test(pb), 'the handlers write " %"');
  const titles = [...html.matchAll(/title="([^"]*)"/g)].map((m) => m[1]);
  ok(!titles.some((t) => /&#10;- /.test(t)) && titles.some((t) => /&#10;• /.test(t)), 'tooltip points start with "•"', titles.filter((t) => /&#10;- /.test(t)));
  ok(!/\\n- /.test(pb) && !/, '- '\)/.test(pb), 'and the tooltips playback.js writes', (pb.match(/.{30}\\n- .{20}/g) || []));
  // 29.11 (the user on 1.40): no layer switches - every layer always drawn; the hits switch (not a layer) kept
  ok(!/id="ly-|data-layer|id="layers"/.test(html) && !/data-layer/.test(pb), 'the layer switches and their handler are gone');
  ok(/<input type="checkbox" id="sw-hits" checked> hits<\/label>/.test(html) && html.indexOf('id="sw-hits"') < html.indexOf('id="sw-shadows"') && html.indexOf('id="sw-hits"') > html.indexOf('<div id="settings"'), 'hits stays, at the head of Settings > Playback');
}
// 28.11 after 1.38: Settings > style - Bullba Hits' colours of the controls (the root's class ui-hits) or this page's own;
// default Hits, remembered with the other settings, applied at once by its handler (playback.js uiStyle)
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const settingsAt = html.indexOf('<div id="settings"'), resetAt = html.indexOf('id="reset-settings"'), at = html.indexOf('<select id="ui-style"');
  ok(at > settingsAt && at < resetAt, 'the style choice is inside #settings: one of the remembered controls');
  ok(/<html [^>]*class="ui-hits[ "]/.test(html), 'the page opens in the Hits style before the settings are read');
  ok(/<select id="ui-style"[^>]*><option value="hits" selected>Hits<\/option><option value="replays">Replays<\/option><\/select>/.test(html), 'two choices, Hits by default');
  ok(/title="Style&#10;Switches the colours of this viewer's controls between Bullba Hits' and its own\."/.test(html), 'its tooltip: title and one sentence');
  ok(/data-ui-style="hits"/.test(html) && /data-ui-style="replays"/.test(html), 'its two buttons');
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  ok(/html\.ui-hits \{ --accent:var\(--gold\); \}/.test(css), 'Hits style: --accent is Hits\' --gold (no second copy of the hex)');
  ok(/:where\(\.ui-hits\) input\[type=checkbox\] \{ accent-color:var\(--gold\); \}/.test(css), 'Hits style: gold checkboxes');
  ok(/:where\(\.ui-hits\) label \{ color:var\(--muted\); \}/.test(css), 'Hits style: muted labels');
  // 21.12 (the user on 1.65): Hits' button colours are the four states of rows.css (--ctl-fill is the tile layer over the
  // panel); the page's own style keeps its colour at the tile strength; pressed stays solid in both
  ok(/:where\(\.ui-hits\) button \{[^}]*background:var\(--ctl-fill\);[^}]*border-color:var\(--ctl-frame\);[^}]*border-radius:5px/.test(css) && /:where\(\.ui-hits\) button\.on \{ background:var\(--ctl-press\); border-color:var\(--ctl-frame-press\);/.test(css), 'Hits style: the four states\' colours and Hits\' radius');
  ok(!/:where\(\.ui-hits\)[^{]*\{[^}]*(padding|height)/.test(css), 'the Replays height and padding kept in both');
  ok(/button \{ background:rgba\(38,44,51,var\(--tile-s\)\); color:var\(--text\); border:1px solid #3a434c; border-radius:4px;/.test(css) && /button\.on \{ background:#4a3e1c; border-color:var\(--accent\); color:#fff; \}/.test(css) &&
     /--accent:#e0b44a;/.test(css) && !/^\s*input\[type=checkbox\]/m.test(css), 'the Replays style: the rules of today, untouched');
  ok(/input\[type=range\] \{ accent-color:var\(--gold\); \}/.test(css) && !/ui-hits[^{]*range/.test(css), 'the sliders gold in both styles');
  const sb = {};
  vm.runInNewContext(cut('web/playback/playback.js', '  function uiStyle', '  // end uiStyle') + '\nthis.uiStyle = uiStyle;', sb);
  const cls = () => { const set = new Set(['ui-hits']); return { has: (c) => set.has(c), toggle(c, on) { if (on) set.add(c); else set.delete(c); } }; };
  const btn = (v) => { const a = { 'data-ui-style': v }; const c = new Set(); return { getAttribute: (n) => a[n], setAttribute(n, x) { a[n] = x; }, classList: { toggle(n, on) { if (on) c.add(n); else c.delete(n); }, has: (n) => c.has(n) }, a }; };
  const root = { classList: cls() }, bs = [btn('hits'), btn('replays')];
  // the real store restores a stored 'replays' and runs the select's handler (playback.js $('ui-style').onchange)
  const S = storeBox({ v: 6, values: { 'ui-style': 'replays' } });
  const sel = { id: 'ui-style', tagName: 'SELECT', type: 'select-one', options: [{ value: 'hits' }, { value: 'replays' }], value: 'hits', addEventListener() {},
    querySelector: (q) => (q === 'option[selected]' ? { value: 'hits' } : null), onchange() { sb.uiStyle(root, bs, this.value); } };
  S.bind({ key: 'k', version: 6, read, controls: [sel] }).restore();
  ok(sel.value === 'replays' && !root.classList.has('ui-hits') && bs[1].a['aria-pressed'] === 'true' && bs[0].a['aria-pressed'] === 'false', 'a stored Replays: the class off, its button pressed', { v: sel.value });
  sel.value = 'hits'; sel.onchange();
  ok(root.classList.has('ui-hits') && bs[0].classList.has('on') && !bs[1].classList.has('on'), 'Hits: the class on at once, its button pressed');
  const S4 = storeBox({ v: 6, values: {} }), sel4 = Object.assign({}, sel, { value: 'hits' }), root4 = { classList: cls() };
  sel4.onchange = function () { sb.uiStyle(root4, bs, this.value); };
  S4.bind({ key: 'k', version: 6, read, controls: [sel4] }).restore();
  ok(sel4.value === 'hits' && root4.classList.has('ui-hits'), 'nothing stored: Hits');
  ok(sb.uiStyle(root4, bs, 'junk') === 'hits', 'an unknown value reads as Hits');
}
// 28.11 after 1.38: Bullba Hits' Settings > Panel opacity, the replay viewer's twin: the same variable (--panel-a) and one
// derivation for both pages (web/rows.css --panel-s = --panel-k x --panel-a); default 100 % = Hits' solid menu
{
  const index = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  const rows = fs.readFileSync(path.join(__dirname, '..', 'web', 'rows.css'), 'utf8');
  const style = fs.readFileSync(path.join(__dirname, '..', 'web', 'style.css'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const m = /<label title="Panel opacity&#10;[^"]*">Panel opacity<span class="hatch-row"><input type="range" id="panel-opacity" min="20" max="100" step="5" value="100"[^>]*><output id="panel-opacity-value">100 %<\/output><\/span><\/label>/.exec(index);
  ok(m, 'Hits: Panel opacity, Hits\' slider row, default 100 %');
  const box = index.indexOf('id="hits-settings"');   // Hits' Settings box (BACKLOG 171: opened by the top line's Settings)
  ok(index.indexOf('id="panel-opacity"') > box && index.indexOf('id="panel-opacity"') < index.indexOf('id="reset-settings"'), 'inside Hits\' Settings box (remembered with the rest)');
  ok(/:root\{--lay-s:calc\(var\(--panel-k,1\)\*var\(--panel-a,1\)\);--panel-s:calc\(1 - \(1 - var\(--lay-s\)\)\*\(1 - var\(--lay-s\)\)\);--surface:rgba\(22,31,41,var\(--panel-s\)\);/.test(rows), 'rows.css: the one derivation');
  // BACKLOG 171: Hits' Settings stand in the top line's panel - its backing the line's --panel at the page's --panel-s
  const tl = fs.readFileSync(path.join(__dirname, '..', 'web', 'topline.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/--panel:rgba\(21,33,46,var\(--panel-s\)\)/.test(style) && /\.bb-tl\{--bb-tl-s:var\(--panel-s,[.\d]+\);[^}]*--panel:var\(--surface,rgba\(22,31,41,var\(--bb-tl-s\)\)\)[^}]*background:var\(--panel\)/.test(tl)
    && /\.bb-tl-panel>\.settings-content\{[^}]*background:transparent/.test(style) && !/--panel-a:/.test(style), 'Hits: the Settings on the top line\'s panel at --panel-s, no --panel-a of its own (1)');
  ok(/--panel-a:\.55; --panel-k:\.86;/.test(html) && !/--panel-s:/.test(html.slice(html.indexOf('<style>'), html.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\(--panel-s\)/g, '')), 'Replays: .55 x .86 as before, --panel-s not defined twice');
  const hb = {}, props = {}, label = { textContent: '' };
  vm.runInNewContext(cut('web/app.js', '  function panelOpacity', '  // end panelOpacity') + '\nthis.panelOpacity = panelOpacity;',
    Object.assign(hb, { document: { documentElement: { style: { setProperty(k, v) { props[k] = v; } } } }, $: (id) => (id === 'panel-opacity-value' ? label : null) }));
  ok(hb.panelOpacity({ value: '100' }) === 1 && props['--panel-a'] === '1' && label.textContent === '100 %', 'Hits 100 %: --panel-a 1, read-out "100 %"', props);
  ok(hb.panelOpacity({ value: '55' }) === 0.55 && props['--panel-a'] === '0.55' && label.textContent === '55 %', 'Hits 55 %: --panel-a .55', props);
}
// 28.11 (the user moved Settings > panel opacity: the menu, the team tiles and the shots panel read differently dark, the
// shot rows not at all): one strength over the scene. Read from the CSS text: each element's background rule.
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>')) + '\n' + fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shots-panel.css'), 'utf8');
  const rule = (sel) => { const at = css.indexOf(sel + ' {') >= 0 ? css.indexOf(sel + ' {') : css.indexOf(sel + '{'); assert.ok(at >= 0, sel + ' has a rule'); return css.slice(at, css.indexOf('}', at)); };
  const bg = (sel) => (/background(?:-color)?:\s*([^;}]+)/.exec(rule(sel)) || [])[1];
  ok(/--panel-k:\.86;/.test(css) && /--panel:var\(--surface\);/.test(css) && /--tile:rgba\(23,35,48,var\(--tile-s\)\)/.test(css), 'the surface: --panel; the raised layer: --tile');
  for (const sel of ['.panel', '#follow-note', '.sp-tools']) ok(bg(sel) === 'var(--panel)', sel + ': the panels\' background', bg(sel));
  // the top line (BACKLOG 171, web/topline.css): the page's --panel-s through its own --panel
  ok(/\.bb-tl\{--bb-tl-s:var\(--panel-s/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'topline.css'), 'utf8')), '#bb-tl: the panels\' strength');
  // 29.11 after 1.43: through the four states' normal fill (rows.css --ctl-fill = var(--tile))
  // 22.12 (the user: the menu, the tiles and the dead tiles each of a transparency of its own): three levels, rows.css "THE
  // LEVELS OF OPACITY" - what lies over the scene wears --surface, the menus and the team tiles alike
  const rowsCss = fs.readFileSync(path.join(__dirname, '..', 'web', 'rows.css'), 'utf8');
  const bare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ''), web = (p) => fs.readFileSync(path.join(__dirname, '..', 'web', p), 'utf8');
  ok(!/solo/.test(bare(rowsCss) + bare(css)), 'no second strength for what stands alone over the scene');
  for (const sel of ['.tlist .veh-tile', '.shots-panel .hit:not([aria-pressed=true])', '.sp-btn', '.shot-hits', '.veh-chip']) ok(bg(sel) === 'var(--surface)', sel + ': the surface, as a menu', bg(sel));
  ok(!/background(?:-color)?:\s*rgba\(\d+,\d+,\d+,\.\d+\)/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shots-panel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')), 'shots-panel.css: no background with a fixed transparency');
  ok(/--ctl-fill:var\(--tile[,)]/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'rows.css'), 'utf8')), 'rows.css --ctl-fill is the tiles\' --tile');
  ok(bg('.shots-panel') === 'transparent', 'the shots panel box itself: none (its rows are the layer)', bg('.shots-panel'));
  // a vehicle out of sight or destroyed: no backing and no name colour of its own (a tile that lost its backing could not be
  // read); the tier, the class icon and the shots button's sight alone are quieter, at the one --mute
  const muted = /\.veh\.out \.vt-tier, ([^{}]*)\{ opacity:var\(--mute\); \}/.exec(css);
  ok(muted && ['.veh.out .vt-class', '.veh.out .sp-btn::before', '.veh.dead .vt-tier', '.veh.dead .vt-class', '.veh.dead .sp-btn::before'].every((s) => muted[1].includes(s)), 'out, dead: tier, class and sight at --mute', muted);
  ok(!/\.veh(\.follow)?\.(out|dead)[^{},]*(\.veh-tile|\.nm|\.vt-player)[^{}]*\{/.test(bare(css)), 'out, dead: the tile\'s backing and its names as on every tile');
  // no background with a transparency written as a number, on the page and in every style file it loads but Hits' own
  for (const [n, t] of [['playback.html', bare(html.slice(html.indexOf('<style>'), html.indexOf('</style>')))], ['shot-view.css', bare(web('playback/shot-view.css'))], ['topline.css', bare(web('topline.css'))]])
    ok(!/background(?:-color)?:\s*rgba\([\d, ]+,\s*0?\.\d+\)/.test(t), n + ': no background with a transparency of its own', /[^{}]*\{[^}]*background(?:-color)?:\s*rgba\([\d, ]+,\s*0?\.\d+\)/.exec(t));
}
// 29.11: a stored layer "off" (1.40 and before) and the marker opacity are dropped on read, at any version - no layer stays
// hidden with no control to show it; the rest of the box is kept
{
  const r1 = read({ v: 7, values: { 'ly-water': false, 'ly-terrain': false, 'ly-mode': false, 'rng-marker-a': '40', 'sel-relief': 'strong', 'rng-water': '0.3' } });
  ok(!Object.keys(r1).some((k) => /^ly-/.test(k) || k === 'rng-marker-a') && r1['sel-relief'] === 'strong' && r1['rng-water'] === '0.3', 'removed controls dropped, the rest kept', r1);
  const r0 = read({ v: 3, values: { 'ly-objects': false } });
  ok(!('ly-objects' in r0), 'an old box too', r0);
}
// 29.11 (the user: water is fairly transparent - to see it): Settings > water, the surface's opacity; default 0.50 since the
// user's word on 1.41 (0.78 before - the look before the setting); a stored value is not migrated, Reset gives 0.50
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  const m = /<input type="range" id="rng-water" min="([\d.]+)" max="([\d.]+)" step="([\d.]+)" value="([\d.]+)"/.exec(html), at = html.indexOf('id="rng-water"');
  ok(m && m.slice(1).join() === '0,1,0.01,0.50' && at > html.indexOf('<div id="settings"') && at < html.indexOf('id="reset-settings"'), 'water: 0..1, default 0.50, inside #settings (stored, restored, reset)', m && m.slice(1));
  ok(/<span id="water-v" class="dim val">0\.50<\/span>/.test(html) && /• 0\.50 \(default\)/.test(html) && !/0\.78/.test(html.slice(html.indexOf('title="Water'), at)) && /<label title="Water&#10;[^"&]+&#10;• /.test(html), 'its read-out and its tooltip (title, a sentence, points)');
  ok(/\$\('rng-water'\)\.oninput = function \(\) \{ setWater\(\); \};/.test(pb), 'its handler, the one the store runs on restore and reset');
  const els = { 'rng-water': { value: '0.50' }, 'water-v': { textContent: '' } }, made = [];
  const T = { MeshLambertMaterial: function (o) { Object.assign(this, { visible: true }, o); made.push(this); }, PlaneGeometry: function () { this.rotateX = () => {}; },
    Mesh: function (g, mt) { this.material = mt; this.position = { set() {} }; } };
  const wb = { T, $: (id) => els[id], layers: { water: { children: [], add(x) { this.children.push(x); } } }, isFinite, Math };
  vm.runInNewContext(cut('web/playback/playback.js', '  var waterMat = null', '  // ------------------------------------------------------------------ destruction') + '\nthis.setWater = setWater; this.buildWater = buildWater;', wb);
  wb.buildWater([{ x0: 0, x1: 10, z0: 0, z1: 10, y: 1 }]);
  ok(made.length === 1 && made[0].opacity === 0.5 && made[0].transparent && made[0].color === 0x3a6f9a && made[0].visible, 'default: the material 0x3a6f9a at 0.50', made[0]);
  els['rng-water'].value = '0.3'; wb.setWater();
  ok(made[0].opacity === 0.3 && made[0].visible && els['water-v'].textContent === '0.30', 'a stored 0.3 applies to the built water at once', made[0]);
  els['rng-water'].value = '0'; wb.setWater();
  ok(made[0].visible === false, '0: the surface not drawn (no depth written over what comes after it)');
  wb.buildWater([{ x0: 0, x1: 5, z0: 0, z1: 5, y: 0 }]);
  ok(made[1].opacity === 0 && made[1].visible === false, 'a map built after the setting takes it');
}
// 29.11 (the user): vehicle colour - steel grey or by nation (default, as before); light 0.31 by default; no destruction
// list (the flash pulses kept, one per recorded change)
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  ok(/<select id="sel-vcolor"><option value="steel">steel grey<\/option><option value="nation" selected>by nation<\/option><\/select>/.test(html), 'two colour choices, by nation the default');
  ok(!/khaki|dark green|panzer grey/.test(html) && /var VEHICLE_COLORS = \{ steel: \[[^\]]*\] \};/.test(pb), 'the others gone from the page and the code');
  // a stored removed colour: the store takes only a value one of the select's options has (settings-store.js valid)
  const store = fs.readFileSync(path.join(__dirname, '..', 'web', 'settings-store.js'), 'utf8');
  ok(/if\(el\.tagName==='SELECT'\)return \[\]\.some\.call\(el\.options,function\(o\)\{return o\.value===text;\}\);/.test(store), 'a stored "khaki" is no option: the default (by nation) stands');
  ok(/id="rng-light" min="0" max="2" step="0\.01" value="0\.31"/.test(html) && /<span id="light-v" class="dim val">0\.31<\/span>/.test(html), 'light: 0.31 by default (Reset gives the HTML default)');
  ok(!/sw-destr|id="destr"|destr-rows|class="drow|\.drow/.test(html) && !/\$\('sw-destr'\)|\$\('destr'\)|destr-rows|tickDestrList|buildDestrList/.test(pb), 'no destruction list: switch, panel, rows, handlers');
  ok(/function buildDestrPulses\(\)/.test(pb) && /buildDestrPulses\(\);/.test(pb) && /function stepFlash\(time\)/.test(pb), 'the breaking\'s flash keeps its pulses');
  const fb = { dEvents: [[5, 0, 3, 7, 1], [6, 0, 3, 7, 1], [9, 0, 0, 2, 4, 0], [9, 0, 0, 2, 4, 1], [12, 0, 1, 3, 0, 1], [12, 0, 1, 4, 0, 1]] };
  vm.runInNewContext('var dRows = [];' + cut('web/playback/playback.js', '  function buildDestrPulses', '  function flashBox') + '\nthis.run = function () { buildDestrPulses(); return dRows; };', fb);
  ok(fb.run().map((r) => r.ev[0]).join() === '5,9,9,12', 'one pulse per change: a repeat dropped, two house modules two, one map event one', fb.run().map((r) => r.ev));
  ok(/title="Settings&#10;Opens or closes the settings, in blocks: Playback, Camera and shot view, Vehicles, Map, Surroundings, Panels, Replays\."/.test(html), 'the Settings button names the blocks Settings holds (29.11 after 1.43)');
  const r2 = read({ v: 7, values: { 'sw-destr': true, 'sel-vcolor': 'khaki' } });
  ok(!('sw-destr' in r2) && r2['sel-vcolor'] === 'khaki', 'the destruction switch dropped on read; the colour left to the store\'s option check', r2);
  // 29.11 (the user on 1.41): the client delay switch removed - a stored "off" must not turn the delay off: dropped on read
  const r3 = read({ v: 7, values: { 'sw-delay': false, 'sw-shadows': true } });
  ok(!('sw-delay' in r3) && r3['sw-shadows'] === true, 'a stored client delay switch dropped on read, at any version', r3);
  ok(!/id="sw-delay"/.test(html), 'no client delay control on the page');
}
// 29.11 after 1.43 (the user: much empty room, crammed corners, vague categories): Settings in blocks by category, each
// under its heading. Every control the store kept before the regrouping is still on the page, exactly once, where the
// store's selector takes it (inside #settings, or one of the named controls outside it), so a stored value is restored and
// Reset reaches it; the store's version and migrations are untouched (no key renamed). Each control sits in its block.
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const pb = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  // the remembered controls of 1.43 (before the regrouping): inside #settings, then the named ones outside it
  const BEFORE = ['sw-hits', 'sw-shadows', 'sel-shadowq', 'sel-shadowd', 'sw-grain', 'rng-grain', 'sel-relief', 'sw-light', 'rng-light', 'rng-water',
    'sel-vcolor', 'rng-vbright', 'sw-halo', 'rng-halo-all', 'rng-halo', 'rng-halo-shade', 'rng-halo-reach', 'rng-halo-grad', 'sw-haze', 'sel-outside',
    'sel-extent', 'sw-far', 'rng-far-flora', 'sel-crowns', 'rng-sky-hor', 'rng-sky-bright', 'rng-fog', 'rng-fog-bright', 'rng-sky-mix',
    'sw-special-warn', 'sw-cost', 'sw-flash', 'rng-panel-a', 'ui-style', 'mouse-smoothing', 'sv-shell-clock', 'rng-sv-gear-bright',
    'rng-sv-gear-alpha', 'rng-sv-gear-fill'];
  // 29.11 after 1.44: the horizon haze slider removed (dropped on read, above); the sky choice moved into #settings, the
  // surroundings switch named in its place; the fog's start, gradient and height added
  BEFORE.push('sel-sky', 'rng-fog-start', 'rng-fog-grad', 'rng-fog-height');
  const NAMED = ['sw-surround', 'rng-foliage', 'rng-tint', 'sw-flash', 'speed-value', 'sv-aim-circle'];
  const sel = /var settingStore = BullbaSettings\.bind\([\s\S]*?querySelectorAll\('([^']*)'\)/.exec(pb)[1];
  // 03.12 (BACKLOG 157): the fog look list's options come only with the looks file, after restore - its choice is kept
  // in the box's field fogLook instead (playback.js fogLookPick), so the list itself is left out
  ok(sel === '#settings input[id]:not([data-mod-setting]):not([data-shared-setting]), #settings select[id]:not([data-shared-setting]):not(#sel-fog-look), ' + NAMED.map((x) => '#' + x).join(', '),
    'the store\'s selector: every control inside #settings and the named ones, as before', sel);
  // #settings' own markup: from its opening tag to the matching close (div nesting counted)
  const at = html.indexOf('<div id="settings"');
  let depth = 0, end = -1;
  for (const m of html.slice(at).matchAll(/<(\/?)div\b[^>]*>/g)) { depth += m[1] ? -1 : 1; if (depth === 0) { end = at + m.index + m[0].length; break; } }
  ok(at > 0 && end > at, '#settings found, its end too');
  const inside = html.slice(at, end);
  const tagOf = (id) => (new RegExp('<(input|select)\\b[^>]*\\bid="' + id + '"[^>]*>').exec(html) || [])[0];
  for (const id of BEFORE.concat(NAMED.filter((x) => BEFORE.indexOf(x) < 0))) {
    const n = (html.match(new RegExp('\\bid="' + id + '"', 'g')) || []).length, tag = tagOf(id);
    const taken = !!tag && (NAMED.indexOf(id) >= 0 || (inside.indexOf(tag) >= 0 && !/data-mod-setting|data-shared-setting/.test(tag)));
    ok(n === 1 && taken, id + ': on the page once, one of the store\'s controls', { n, tag });
  }
  ok(/version: 14,/.test(pb), 'the store\'s version 14 (24.12: 30 pictures a second by default)');
  ok(html.includes('<select id="sel-rate"><option value="60">60</option><option value="40">40</option><option value="30" selected>30</option><option value="auto">auto</option></select>'), 'pictures a second: 30 by default, 60, 40, auto');
  ok(/data-in-game hidden><label title="Hangar behind full screen&#10;/.test(html) && /<select id="sel-hangar"><option value="on" selected>drawn<\/option><option value="off">not drawn<\/option>/.test(html), 'the hangar behind the full screen: in the game only, drawn by default');
  ok(/data-in-game hidden><label title="Window by \(trial\)&#10;/.test(html) && /<select id="sel-window-by"><option value="old" selected>/.test(html), 'the window by the game\'s old or new view: in the game only, the old by default');
  ok(/data-mod-setting/.test(tagOf('replay-limit-on')) && /data-mod-setting/.test(tagOf('replay-limit')) && /data-shared-setting/.test(tagOf('impact-color')) &&
    inside.indexOf(tagOf('impact-color')) > 0 && inside.indexOf(tagOf('replay-limit')) > 0, 'the mod\'s replay limit and the shared impact colour: still in Settings, still outside the store');
  // the blocks, in this order, each with its heading and its controls
  const BLOCKS = [['set-playback', 'Playback', ['sw-hits', 'sw-flash', 'sw-special-warn']],
    ['set-camera', 'Camera and shot view', ['mouse-smoothing', 'sv-shell-clock', 'impact-color', 'rng-sv-gear-bright', 'rng-sv-gear-alpha', 'rng-sv-gear-fill']],
    ['set-vehicles', 'Vehicles', ['sel-vcolor', 'rng-vbright', 'sw-mini', 'sw-last', 'sw-halo', 'rng-halo-all', 'rng-halo', 'rng-halo-shade', 'rng-halo-reach', 'rng-halo-grad']],
    ['set-map', 'Map', ['sw-light', 'rng-light', 'sel-relief', 'sw-grain', 'rng-grain', 'rng-water', 'sw-haze', 'sel-haze-reach', 'rng-haze-k', 'sel-outside']],
    ['set-load', 'Load', ['sw-cost', 'sel-picture', 'sel-full-by', 'sel-window-by', 'sel-hangar', 'sel-rate', 'sw-shadows', 'sel-shadowq', 'sel-shadowd', 'sel-crowns', 'rng-detail', 'sw-decals', 'sel-extent', 'sw-far', 'rng-far-flora']],
    ['set-surroundings', 'Surroundings', ['sel-fog-look', 'sel-sky', 'rng-fog', 'rng-fog-start', 'rng-fog-grad', 'rng-fog-height', 'rng-fog-sky', 'rng-fog-bright', 'rng-sky-bright', 'rng-sky-hor', 'rng-sky-mix']],
    ['set-panels', 'Panels', ['rng-panel-a', 'rng-tile-k', 'rng-flag-a', 'rng-flag-s', 'flag-side', 'ui-style']],
    ['set-replays', 'Replays', ['replay-limit-on', 'replay-limit']]];
  const blocks = [...inside.matchAll(/<section class="set-block" id="([^"]+)"><h3 class="set-title">([^<]*)[\s\S]*?<\/section>/g)];
  ok(blocks.map((b) => b[1]).join() === BLOCKS.map((b) => b[0]).join(), 'the blocks in order', blocks.map((b) => b[1]));
  const placed = [];
  BLOCKS.forEach(([id, title, ids], i) => {
    const b = blocks[i];
    ok(b && b[2].trim() === title, id + ': its heading ' + title, b && b[2]);
    const got = b ? [...b[0].matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]) : [];
    ok(got.join() === ids.join(), id + ': its controls', got);
    placed.push(...got);
  });
  const all = [...inside.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  ok(all.length === placed.length && all.every((x) => placed.indexOf(x) >= 0), 'no control of Settings outside a block', all.filter((x) => placed.indexOf(x) < 0));
  ok(!/type="range"[^>]*style=/.test(inside), 'no slider width of its own: one rule for the sliders of Settings');
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  // BACKLOG 171: the blocks' rules are the top line's panel's (web/topline.css), the same for Hits' Settings
  const tlc = fs.readFileSync(path.join(__dirname, '..', 'web', 'topline.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/\.bb-tl-panel \.set-cols\{column-width:200px;/.test(tlc) && /\.bb-tl-panel \.set-block\{break-inside:avoid;/.test(tlc), 'columns of 200 px at least, a block never split');
  ok(/\.bb-tl-panel\{[^}]*max-height:calc\(100vh - 110px\);overflow:auto;/.test(tlc) && !/\.set-cols\{[^}]*(max-height|height:)/.test(tlc), 'the height limit on the panel, none on the columns (no sideways overflow)');
  ok(!/subgrid|@container|container-type/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'nothing the game\'s Chromium 109 lacks');
  // the tooltips of this round: the outline's time is the code's FLASH_S, no tooltip names a place that is gone
  const flashS = /var FLASH_S = ([\d.]+),/.exec(pb)[1];
  ok(new RegExp('title="Outline on break&#10;Marks an object with a yellow box for ' + flashS.replace('.', '\\.') + ' s of replay time after it breaks').test(html), 'Outline on break says ' + flashS + ' s, the code\'s FLASH_S', flashS);
  ok(!/2\.5 s/.test(html) && !/Settings, Sky|Settings &gt; Sky|Settings > Sky|sliders to the right/.test(html), 'no tooltip names the old places');
  const crowns = /<label title="(Crowns[^"]*)">crowns/.exec(html);
  ok(crowns && /^Crowns&#10;[^&]+\.&#10;• /.test(crowns[1]), 'crowns: title, one sentence, points', crowns && crowns[1].slice(0, 80));
  // 29.11 after 1.44 (the user): the team tiles' flag - strength and saturation, 0..1 step 0.05, 0.5 each by default; inside
  // #settings, so the store keeps and resets them by id (its default: the HTML value) with no migration; their handlers set
  // the variables shots-panel.css's flag rule reads, at once
  for (const [id, v, title] of [['rng-flag-a', 'flag-a-v', 'Flag opacity'], ['rng-flag-s', 'flag-s-v', 'Flag saturation']]) {
    ok(new RegExp('<input type="range" id="' + id + '" min="0" max="1" step="0.05" value="0.5">').test(inside), id + ': 0..1, step 0.05, default 0.5, in Settings');
    ok(new RegExp('<span id="' + v + '" class="dim val">50 %</span>').test(html), id + ': its read-out 50 %');
    ok(new RegExp('<label title="' + title + '&#10;[^"&]+\\.&#10;• [^"]*50 % \\(default\\)').test(html), id + ': tooltip title, one sentence, points with the default');
  }
  const flagBox = { document: { documentElement: { style: { props: {}, setProperty(k, val) { this.props[k] = val; } } } } };
  const flagEls = { 'rng-flag-a': { value: '0.5' }, 'rng-flag-s': { value: '0.5' }, 'flag-a-v': { textContent: '' }, 'flag-s-v': { textContent: '' } };
  const flagSrc = /\/\/ 29\.11 after 1\.44 \(the user\): the team tiles' flag[^\n]*\n(  \[\['rng-flag-a'[\s\S]*?\n  \}\);)/.exec(pb);
  ok(!!flagSrc, 'the flag sliders\' handlers found');
  new Function('$', 'document', flagSrc[1])((k) => flagEls[k], flagBox.document);
  flagEls['rng-flag-a'].value = '0.3'; flagEls['rng-flag-a'].oninput.call(flagEls['rng-flag-a']);
  flagEls['rng-flag-s'].value = '1'; flagEls['rng-flag-s'].oninput.call(flagEls['rng-flag-s']);
  const fp = flagBox.document.documentElement.style.props;
  ok(fp['--flag-a'] === '0.3' && fp['--flag-s'] === '1' && flagEls['flag-a-v'].textContent === '30 %' && flagEls['flag-s-v'].textContent === '100 %', 'a slider sets its variable and read-out at once', fp);
  const spCss = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shots-panel.css'), 'utf8');
  // 22.12 (the user): the flag's side - inner by default, from the first paint (the root's class in the markup)
  ok(/<html [^>]*class="ui-hits flag-in"/.test(html) && /<select id="flag-side"><option value="inner" selected>inner<\/option><option value="outer">/.test(inside), 'flag side: inner by default');
  const sideSrc = /(  \$\('flag-side'\)\.onchange = [^\n]*)/.exec(pb), sideEl = {}, sides = [];
  new Function('$', 'document', sideSrc[1])(() => sideEl, { documentElement: { classList: { toggle(c, on) { sides.push(c + on); } } } });
  sideEl.onchange.call({ value: 'outer' }); sideEl.onchange.call({ value: 'inner' });
  ok(sides.join() === 'flag-infalse,flag-intrue', 'the switch sets the class', sides);
  ok(/\.tlist \.veh-tile::before\{[^}]*opacity:var\(--flag-a,\.5\);filter:saturate\(var\(--flag-s,\.5\)\)/.test(spCss), 'the flag rule reads them, 0.5 before any setting');
  // 21.12 (the user on 1.65): Settings > control shading - the tile layer's own strength against its panel, 0..2, 1 by default;
  // in #settings (kept and reset by id), set from the first paint with the panel opacity
  ok(/<input type="range" id="rng-tile-k" min="0" max="2" step="0\.05" value="1">/.test(inside) && /<span id="tile-k-v" class="dim val">100 %<\/span>/.test(html), 'control shading: 0..2, default 1, read-out 100 %');
  ok(/<label title="Control shading&#10;[^"&]+\.&#10;• 100 % \(default\)/.test(html), 'control shading: tooltip title, one sentence, the default');
  ok(/\['rng-panel-a', 'rng-tile-k'\]\.forEach\(function \(id\) \{ var pa = \$\(id\); pa\.value = settingStore\.peek\(pa\); pa\.oninput\(\); \}\);/.test(pb), 'both restored before the first paint');
  const tkSrc = /(  \$\('rng-tile-k'\)\.oninput = function \(\) \{[\s\S]*?\n  \};)/.exec(pb);
  ok(!!tkSrc, 'its handler found');
  const tkProps = {}, tkEls = { 'rng-tile-k': { value: '1' }, 'tile-k-v': { textContent: '' } };
  new Function('$', 'document', tkSrc[1])((k) => tkEls[k], { documentElement: { style: { setProperty(k, val) { tkProps[k] = val; } } } });
  const setK = (v) => { tkEls['rng-tile-k'].value = v; tkEls['rng-tile-k'].oninput.call(tkEls['rng-tile-k']); return [tkProps['--tile-k'], tkEls['tile-k-v'].textContent]; };
  ok(JSON.stringify([setK('1'), setK('0.5'), setK('2'), setK('5'), setK('x')]) === JSON.stringify([['1', '100 %'], ['0.5', '50 %'], ['2', '200 %'], ['2', '200 %'], ['1', '100 %']]), 'the slider sets --tile-k and its read-out, held to 0..2');
  // the strengths, computed as the CSS writes them: the default is the look before (tile = panel, alone = s(2-s)); the
  // slider scales the tile layer, at most solid
  const rows = fs.readFileSync(path.join(__dirname, '..', 'web', 'rows.css'), 'utf8');
  ok(/--tile-s:min\(1, calc\(var\(--lay-s\)\*var\(--tile-k,1\)\)\)/.test(rows), 'rows.css --tile-s = min(1, one layer x --tile-k)');
  // computed as the CSS writes it: the surface keeps the density the team tiles had since 21.12 (two layers, s(2-s)), solid
  // at Hits' default; what lies on it is denser still, and only that follows control shading
  const surface = (l) => 1 - (1 - l) * (1 - l), tileS = (l, k) => Math.min(1, l * k);
  ok(Math.abs(surface(0.55 * 0.86) - 0.722) < 0.001 && surface(1) === 1, 'the surface at the defaults: .72 in Replays, solid in Hits');
  for (const l of [0.2 * 0.86, 0.55 * 0.86, 0.86, 1]) ok(tileS(l, 0) === 0 && tileS(l, 2) >= tileS(l, 1) && tileS(l, 2) <= 1 && surface(l) >= l, 'the slider scales the raised layer at ' + l.toFixed(3));
  ok(/--ctl-fill-hover:#263749;/.test(rows), 'the hover fill: solid');
  ok(/--tile:rgba\(23,35,48,var\(--tile-s,var\(--bb-tl-s\)\)\)/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'topline.css'), 'utf8')), 'the top line\'s tiles at the tile strength');
  // no field, button or list of the page's panels with a solid colour of its own (the open native list's options excepted:
  // the browser draws them in a window of their own; a pressed button keeps its solid fill, as every pressed thing does)
  const pageCss = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const solid = [];
  for (const m of pageCss.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const sel = m[1].trim(), bgv = /background(?:-color)?:\s*([^;}]+)/.exec(m[2]);
    if (!bgv || !/^(#|rgb\()/.test(bgv[1].trim())) continue;
    if (/\b(button|select|choice-list|choice-item|input)\b/.test(sel) && !/option|optgroup|\.on\b|\[aria-pressed=true\]/.test(sel)) solid.push(sel + ' ' + bgv[1]);
  }
  ok(!solid.length, 'no solid field or button left', solid);
  ok(/select option, select optgroup \{ color:var\(--text\); background:#172330; \}/.test(pageCss), 'the native list\'s options stay solid');
}
console.log('test_playback_settings: ' + checks + ' checks passed');
