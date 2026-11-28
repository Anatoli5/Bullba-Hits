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
  function page(stored) {
    const S = storeBox({ v: 6, values: stored });
    const slider = { id: 'rng-foliage', type: 'range', tagName: 'INPUT', min: '0', max: '1', defaultValue: '0', value: '0', addEventListener() {} };
    const label = { textContent: '0.00' }, els = { 'rng-foliage': slider, 'foliage-v': label };
    const sb = { $: (id) => els[id], fadeU: { uSee: { value: 0 } } };
    vm.runInNewContext(cut('web/playback/playback.js', '  function setFoliage', '  function withFade') +
      cut('web/playback/playback.js', '  var foliageForced', '  // Y14') +
      '\nthis.setFoliage = setFoliage; this.shotFoliage = shotFoliage; this.settingOwn = typeof settingOwn === "function" ? settingOwn : undefined;', sb);
    slider.oninput = function () { sb.setFoliage(); };   // playback.js: $('rng-foliage').oninput
    const store = S.bind({ key: 'k', version: 6, read, own: sb.settingOwn, controls: [slider] });
    sb.setFoliage(null); store.restore();   // the scene built, then the remembered settings applied
    const shown = () => ({ slider: +slider.value, label: label.textContent, drawn: sb.fadeU.uSee.value });
    const agree = (what) => { const s = shown(); ok(Math.abs(s.slider - s.drawn) < 1e-9 && s.label === s.drawn.toFixed(2), what + ': the slider shows what is drawn', s); };
    return { S, sb, slider, store, agree, kept: () => JSON.parse(S._ls())['values']['rng-foliage'] };
  }
  for (const own of ['0', '0.25']) {
    const p = page({ 'rng-foliage': own });
    ok(+p.slider.value === +own, 'stored ' + own + ': the slider restored in its place', { value: p.slider.value });
    p.agree('stored ' + own + ', reopened');
    p.sb.shotFoliage(0.5); p.agree('stored ' + own + ', the shot view open');
    p.store.saveNow(); ok(p.kept() === own, 'stored ' + own + ': a save while the shot view is open keeps the own value', p.kept());
    p.sb.shotFoliage(null); p.agree('stored ' + own + ', the shot view left');
    ok(+p.slider.value === +own, 'stored ' + own + ': the own value back after the shot view', { value: p.slider.value });
  }
  const m = page({ 'rng-foliage': '0' });
  m.sb.shotFoliage(0.5); m.slider.value = '0.2'; m.slider.oninput();
  m.agree('moved to 0.2 in the shot view'); m.store.saveNow();
  ok(m.kept() === '0.2', 'a move in the shot view is the user\'s own value', m.kept());
  m.sb.shotFoliage(null); ok(+m.slider.value === 0.2, 'that value stays after the shot view', { value: m.slider.value }); m.agree('after the shot view');
}
// 28.11 (the owner, of 1.37): Settings > Shot view target - three sliders of the shot view's target model, remembered with
// the page's settings (inside #settings, so the store's selector takes them), each with its readout: the outer layers'
// grid lines' brightness 40 % and opacity 50 %, the running gear's fill whose default is Bullba Hits' stored Screen opacity
// (playback.js gearFillDefault writes it as the control's HTML default before the store binds), else the HTML's 20.
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const settingsAt = html.indexOf('<div id="settings"'), resetAt = html.indexOf('id="reset-settings"');
  const want = { 'rng-sv-gear-bright': ['0', '100', '40'], 'rng-sv-gear-alpha': ['5', '100', '50'], 'rng-sv-gear-fill': ['5', '85', '20'] };
  for (const id of Object.keys(want)) {
    const m = new RegExp('<input type="range" id="' + id + '" min="([^"]*)" max="([^"]*)" step="1" value="([^"]*)"').exec(html), at = html.indexOf('id="' + id + '"');
    ok(m && m.slice(1).join() === want[id].join(), id + ': min, max and default', m && m.slice(1));
    ok(at > settingsAt && at < resetAt, id + ': inside #settings, one of the remembered controls');
    const out = new RegExp('<span id="' + id.slice(4) + '-v" class="dim">([^<]*)</span>').exec(html);
    ok(out && out[1] === want[id][2] + '%', id + ': its readout beside it shows the default', out && out[1]);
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
}
// 28.11 (the user moved Settings > panel opacity: the menu, the team tiles and the shots panel read differently dark, the
// shot rows not at all): one strength over the scene. Read from the CSS text: each element's background rule.
{
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>')) + '\n' + fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shots-panel.css'), 'utf8');
  const rule = (sel) => { const at = css.indexOf(sel + ' {') >= 0 ? css.indexOf(sel + ' {') : css.indexOf(sel + '{'); assert.ok(at >= 0, sel + ' has a rule'); return css.slice(at, css.indexOf('}', at)); };
  const bg = (sel) => (/background(?:-color)?:\s*([^;}]+)/.exec(rule(sel)) || [])[1];
  ok(/--panel-s:calc\(\.86\*var\(--panel-a\)\)/.test(css) && /--panel:rgba\(20,24,28,var\(--panel-s\)\)/.test(css) && /--tile:rgba\(23,35,48,var\(--panel-s\)\)/.test(css), 'one strength: --panel and --tile on --panel-s');
  for (const sel of ['.panel', '#meter', '#follow-note', '.sp-head', '.sp-tools']) ok(bg(sel) === 'var(--panel)', sel + ': the panels\' background', bg(sel));
  for (const sel of ['.tlist .veh-tile', '.shots-panel .hit:not([aria-pressed=true])']) ok(bg(sel) === 'var(--tile)', sel + ': the tiles\' background', bg(sel));
  ok(bg('.shots-panel') === 'transparent', 'the shots panel box itself: none (its rows are the layer)', bg('.shots-panel'));
  ok(/--panel-s/.test(bg('.veh.out .veh-tile')) && /--panel-s/.test(bg('.veh.dead .veh-tile')), 'out of sight and dead tiles relative to the one strength');
}
console.log('test_playback_settings: ' + checks + ' checks passed');
