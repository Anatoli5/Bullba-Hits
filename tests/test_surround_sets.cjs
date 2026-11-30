// 30.11 after 1.45 (the user re-clicked Map settings after every toggle of the surroundings switch: with it on he likes
// the map drawn to its terrain's end and the outside as is, with it off the 60 m rim and the outside dimmed). The five
// Map settings (haze, its reach and strength, outside, how far) are kept twice, once for the switch off and once on:
// web/playback/playback.js "surroundSets" (run from its source, from that line to "end surroundSets") with the real
// settings store (web/settings-store.js) over stand-in controls. Checked: his case - off with 60 m / dimmed, switch on ->
// map's end / as is; outside changed to dimmed while on; off and on again -> on keeps dimmed, off keeps its own; a toggle
// opens the map again once at most; the first run after the update - the state the switch is in inherits the stored
// values, the other takes its starting ones; the sets survive a reopen; a stored set that no longer fits is not taken.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const pb = read('web/playback/playback.js'), a = pb.indexOf('  // surroundSets ('), b = pb.indexOf('  // end surroundSets', a);
assert.ok(a > 0 && b > a, 'the surroundSets region found');
const html = read('web/playback.html');
const options = (id) => [...new RegExp('<select id="' + id + '"[^>]*>([\\s\\S]*?)</select>').exec(html)[1].matchAll(/<option value="([^"]*)"( selected)?>/g)].map((m) => ({ value: m[1], selected: !!m[2] }));

function page(stored) {
  const ls = {}; if (stored) ls.k = JSON.stringify(stored);
  const win = { localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } },
    addEventListener() {}, setTimeout: () => 1, clearTimeout() {} };
  const sb = { window: win, document: { addEventListener() {} } };
  vm.runInNewContext(read('web/settings-store.js'), sb);
  const BS = win.BullbaSettings, log = [];
  const box = (id, checked) => ({ id, type: 'checkbox', tagName: 'INPUT', checked, defaultChecked: checked, addEventListener() {}, onchange() { log.push(id + '=' + this.checked); } });
  const select = (id) => {
    const o = options(id), def = (o.find((x) => x.selected) || o[0]).value;
    return { id, tagName: 'SELECT', type: 'select-one', options: o.map((x) => ({ value: x.value })), value: def, addEventListener() {},
      querySelector: (q) => (q === 'option[selected]' ? o.find((x) => x.selected) || null : null), onchange() { log.push(id + '=' + this.value); } };
  };
  const els = { 'sw-surround': box('sw-surround', false), 'sw-haze': box('sw-haze', true), 'sel-haze-reach': select('sel-haze-reach'), 'sel-outside': select('sel-outside'), 'sel-extent': select('sel-extent'),
    'rng-haze-k': { id: 'rng-haze-k', type: 'range', tagName: 'INPUT', min: '0', max: '3', step: '0.2', value: '1', defaultValue: '1', addEventListener() {}, oninput() { log.push('rng-haze-k=' + this.value); } } };
  // the page's extent handler: the map is opened again when the value differs from the one it was opened with
  const opened = { extent: null }, reloads = [];
  let store = null;
  els['sel-extent'].onchange = function () { log.push('sel-extent=' + this.value); if (this.value === opened.extent) return; store.remember(this, this.value); reloads.push(this.value); opened.extent = this.value; };
  const ctx = { $: (id) => els[id], BullbaSettings: BS };
  store = BS.bind({ key: 'k', version: 10, controls: [els['sw-haze'], els['sel-haze-reach'], els['rng-haze-k'], els['sel-outside'], els['sel-extent'], els['sw-surround']],
    extra: () => (ctx.sets() ? { sets: ctx.sets() } : {}) });
  ctx.settingStore = store;
  vm.runInNewContext(pb.slice(a, b) + '\nthis.open = function () { surroundSets = surroundOpen(settingStore); }; this.sets = function () { return surroundSets; };' +
    '\nthis.keep = surroundKeep; this.toggle = surroundToggle; this.start = surroundStart;', ctx);
  opened.extent = store.peek(els['sel-extent']);   // the map asked for with the stored extent (playback.js jsMap)
  ctx.open(); store.restore();
  const p = {
    els, ls, log, reloads, store, ctx,
    // what the player does: a click on the switch (its own handler, then the page's listener), a choice in a Map row
    flip() { const s = els['sw-surround']; s.checked = !s.checked; s.onchange(); ctx.toggle(); },
    choose(id, v) { const e = els[id]; if (e.type === 'checkbox') e.checked = v; else e.value = v; (e.oninput && e.type === 'range' ? e.oninput : e.onchange).call(e); ctx.keep.call(e); },
    look() { return { surround: els['sw-surround'].checked, haze: els['sw-haze'].checked, reach: els['sel-haze-reach'].value, k: els['rng-haze-k'].value, outside: els['sel-outside'].value, extent: els['sel-extent'].value }; },
    box() { return JSON.parse(ls.k); },
  };
  return p;
}
const OFF = { surround: false, haze: true, reach: 'map', k: '1', outside: '1', extent: 'border' };   // 60 m, dimmed, haze on: today's defaults
const ON = { surround: true, haze: true, reach: 'map', k: '1', outside: '0', extent: 'chunks' };    // map's end, as is, haze on
const same = (x, y) => require('util').isDeepStrictEqual(JSON.parse(JSON.stringify(x)), JSON.parse(JSON.stringify(y)));

// ---- his case: the switch off with 60 m / dimmed (stored by 1.45: a box of version 9, no sets)
{
  const p = page({ v: 9, values: { 'sw-surround': false, 'sel-extent': 'border', 'sel-outside': '1', 'sw-haze': true } });
  ok(same(p.look(), OFF), 'opened: off, 60 m, dimmed', p.look());
  ok(p.reloads.length === 0, 'opening reloads nothing');
  p.flip();
  ok(same(p.look(), ON), 'switch on -> the map\'s end, as is', p.look());
  ok(p.reloads.join() === 'chunks', 'the map opened again once for the toggle', p.reloads);
  ok(p.log.includes('sel-outside=0') && p.log.indexOf('sel-outside=0') < p.log.indexOf('sel-extent=chunks'), 'through the controls\' own handlers, the extent last', p.log);
  const saved = p.box();
  ok(saved.values['sw-surround'] === true && saved.values['sel-outside'] === '0' && saved.values['sel-extent'] === 'chunks' && saved.sets && saved.sets.off['sel-outside'] === '1',
    'all written before the map opens again (values and both sets)', saved);
  p.choose('sel-outside', '1');
  ok(p.ctx.sets().on['sel-outside'] === '1' && p.ctx.sets().off['sel-outside'] === '1', 'dimmed while on: into the on set', p.ctx.sets());
  p.choose('sw-haze', false);   // off has haze on, on now has it off: the two told apart
  p.flip();
  ok(same(p.look(), OFF), 'switch off -> off\'s own: 60 m, dimmed, haze on', p.look());
  ok(p.reloads.join() === 'chunks,border', 'once more for this toggle', p.reloads);
  p.flip();
  ok(same(p.look(), Object.assign({}, ON, { outside: '1', haze: false })), 'switch on again -> dimmed is still there for on, its haze off', p.look());
  ok(p.reloads.length === 3, 'one reload a toggle, not one a setting', p.reloads);
  // a toggle where the two sets agree on the extent opens nothing
  p.choose('sel-extent', 'border'); const n = p.reloads.length;
  p.flip(); p.flip();
  ok(p.reloads.length === n, 'the same extent in both: no reload on a toggle', p.reloads);
  // reopened: the sets as stored, the controls the state's own
  p.store.saveNow();
  const q = page(p.box());
  ok(same(q.look(), p.look()) && same(q.ctx.sets(), p.ctx.sets()), 'reopened: the same look and both sets', { look: q.look(), sets: q.ctx.sets() });
}
// ---- the first run after the update with the switch on: its state inherits the stored values, off takes the starting ones
{
  const p = page({ v: 9, values: { 'sw-surround': true, 'sel-extent': 'border', 'sel-outside': '2', 'sw-haze': false } });
  const mine = { surround: true, haze: false, reach: 'map', k: '1', outside: '2', extent: 'border' };
  ok(same(p.look(), mine), 'opened as he left it', p.look());
  ok(same(p.ctx.sets().on, { 'sw-haze': false, 'sel-haze-reach': 'map', 'rng-haze-k': '1', 'sel-outside': '2', 'sel-extent': 'border' }), 'on: his stored values', p.ctx.sets().on);
  ok(same(p.ctx.sets().off, p.ctx.start('off')), 'off: the starting values', p.ctx.sets().off);
  p.flip();
  ok(same(p.look(), OFF), 'switch off -> the starting off set', p.look());
  p.flip();
  ok(same(p.look(), mine), 'switch on -> his own back', p.look());
}
// ---- the starting sets; a stored set value that no longer fits its control is not taken
{
  const p = page(null);
  ok(same(p.look(), OFF) && same(p.ctx.start('on'), { 'sw-haze': true, 'sel-haze-reach': 'map', 'rng-haze-k': '1', 'sel-outside': '0', 'sel-extent': 'chunks' }), 'nothing stored: off now, on to come with the map\'s end and as is', p.ctx.start('on'));
  const q = page({ v: 10, values: { 'sw-surround': false }, sets: { on: { 'sel-outside': 'blue', 'rng-haze-k': '7', 'sel-haze-reach': 'all' } } });
  ok(q.ctx.sets().on['sel-outside'] === '0' && q.ctx.sets().on['rng-haze-k'] === '1' && q.ctx.sets().on['sel-haze-reach'] === 'all', 'an unfit stored value: the starting one; a fit one kept', q.ctx.sets().on);
  ok(/var SURROUND_SET = \['sw-haze', 'sel-haze-reach', 'rng-haze-k', 'sel-outside', 'sel-extent'\];/.test(pb), 'the five, the extent last');
  ok(/surroundSets = surroundOpen\(settingStore\);[^\n]*\n\s*settingStore\.restore\(\);/.test(pb), 'the sets read right before restore');
  ok(/\$\('sw-surround'\)\.addEventListener\('change', surroundToggle\);/.test(pb) && /el\.addEventListener\('change', surroundKeep\)/.test(pb), 'by the player\'s change events only');
  ok(/surroundSets = \{ off: surroundStart\('off'\), on: surroundStart\('on'\) \};/.test(pb), 'Reset to defaults: both sets to their starting values');
  // in Settings: the five rows marked, the switch's tooltip says so
  for (const id of ['sw-haze', 'sel-haze-reach', 'rng-haze-k', 'sel-outside', 'sel-extent']) {
    const at = html.indexOf('id="' + id + '"'), row = html.slice(html.lastIndexOf('<div class="srow', at), html.indexOf('</div>', at));
    ok(/<span class="dim sur-mark">⇄<\/span>$/.test(row) && /• ⇄: kept apart for the surroundings switch off and on/.test(row), id + ': marked, its tooltip says why', row.slice(-80));
  }
  ok((html.match(/class="dim sur-mark"/g) || []).length === 5, 'no other row marked');
  ok(/id="sw-surround"/.test(html) && /<label title="Surroundings \(experimental\)[^"]*the Map settings marked ⇄[^"]*"><input type="checkbox" id="sw-surround">/.test(html), 'one line in the switch\'s tooltip');
}
console.log('test_surround_sets: ' + checks + ' checks passed');
