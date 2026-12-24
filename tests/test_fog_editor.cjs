// The fog editor (22.12.2026, the user: the curves of the fog beyond the map edited in Replays, not on the preview page).
// The real web/playback/fog-editor.js and sky.js: the edits of the curves, the player's own looks over the file's, a new
// look only with the first change, the looks kept (this browser and the shared file looks/own.js), the strip over a stub
// of the DOM (that it runs; how it looks the user sees).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
let passed = 0;
async function ok(what, fn) { await fn(); passed++; console.log('ok - ' + what); }
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const js = read('web/playback/playback.js'), html = read('web/playback.html');
for (const f of ['sky.js', 'fog-editor.js']) vm.runInThisContext(read('web/playback/' + f), { filename: f });
const S = globalThis.BullbaSky, E = globalThis.BullbaFogEditor, copy = x => JSON.parse(JSON.stringify(x));

const F3 = { ceil: 0.9, view: 0, band: 0.93, bandH: 4.5, soft: 0.28, hazeB: 0.55, hazeT: '', hazeTk: 0,
  layers: [{ on: true, b: 0.55, t: '', k: 0, pts: [[0, 0, 235], [500, 0.27, 235]] }, { on: true, b: 0.55, t: 'a08060', k: 0.3, pts: [[0, 0, 3000], [100, 0, 3000], [460, 0.57, 3000]] }] };
const L3 = { slot: 3, fog: F3, sky: { choice: 'game', bright: 0.6, horizon: 3, share: 0.9 }, far: true };
const L5 = { slot: 5, fog: null, sky: { choice: 'drawn', bright: 0.65, horizon: 0, share: 1 }, far: false };
const file = (stamp, looks) => ({ version: 1, stamp, looks });
const SLIDERS = S.sliderLook({ sky: 'drawn', skyB: 0.7, raise: 0, mix: 1, far: true, dens: 0.8, start: 50, grad: 300, height: 200, fogSky: 12, fogB: 0.5 });
// a model over looks as playback.js wires it
function setup(own) {
  const R = S.looks(), log = { touched: [], picked: [] };
  R.receive(file(1, [L3, L5])); if (own) R.setOwn(own);
  const o = { looks: R, sliders: () => SLIDERS, on: () => log.on !== false, changed() {}, touch: n => log.touched.push(n), pick: n => { log.picked.push(n); R.pick(n); }, paint() {} };
  return { R, log, o, m: E.model(o) };
}
const gapsHeld = pts => pts.every((p, i) => !i || p[0] >= pts[i - 1][0] + S.gap(pts[i - 1][0]) - 1e-9);

(async () => {
await ok('points: added on the line, moved no nearer to a neighbour than the gap, the first at the border', () => {
  const F = copy(F3), at200 = S.fCurve(F.layers[0], 200).a;
  assert.strictEqual(E.addPoint(F, 0, 200), 1); const pts = () => F.layers[0].pts;
  assert.ok(pts().length === 3 && pts()[1][0] === 200 && Math.abs(pts()[1][1] - at200) < 1e-3 && pts()[1][2] === 235, 'the line\'s own values: ' + pts());
  assert.strictEqual(E.addPoint(F, 0, 205), -1, 'no room beside it'); assert.strictEqual(E.addPoint(F, 0, 5), -1, 'nor at the border'); assert.strictEqual(pts().length, 3);
  E.movePoint(F, 0, 1, { d: 100000, a: 3, h: 99999 }); assert.ok(gapsHeld(pts()) && pts()[1][0] > 400 && pts()[1][1] === 1 && pts()[1][2] === S.H_NONE, String(pts()));
  E.movePoint(F, 0, 1, { d: -5, a: -1, h: 0 }); assert.deepStrictEqual(pts()[1], [20, 0, 1]);
  E.movePoint(F, 0, 0, { d: 70, a: 0.2, h: 90 }); assert.deepStrictEqual(pts()[0], [0, 0.2, 90], 'the first point keeps its distance');
  const as = copy(pts()); assert.deepStrictEqual(S.fValues(F).layers[0].pts, as, 'the product\'s clean-up changes nothing');
  assert.strictEqual(E.removePoint(F, 0, 0), false); assert.strictEqual(E.removePoint(F, 0, 1), true); assert.deepStrictEqual(pts().map(p => p[0]), [0, 500]);
  for (let r = 1; r < 60000; r *= 1.05) E.addPoint(F, 0, r);
  assert.ok(pts().length <= S.F_POINTS && pts().length > 8 && gapsHeld(pts()));
});
await ok('layers: up to ' + S.F_LAYERS + ', never none', () => {
  const F = copy(F3); assert.strictEqual(E.addLayer(F, 0), 2); assert.strictEqual(E.addLayer(F, 0), 3); assert.strictEqual(E.addLayer(F, 0), -1); assert.strictEqual(F.layers.length, 4);
  while (E.removeLayer(F, 0)); assert.strictEqual(F.layers.length, 1);
});
await ok('a look: to what drawLook takes and back unchanged', () => {
  [L3, L5, Object.assign({}, L3, { game: true })].forEach(l => assert.deepStrictEqual(S.lookFile(S.fileLook(l), l.slot), l));
});
await ok('open and close: nothing made', () => {
  [null, 'custom', 'game', 'near', 3].forEach(w => {
    const { R, log, m } = setup(); R.pick(w); m.start(); m.sync(); m.close();
    assert.deepStrictEqual([R.own(), R.slots(), log.touched, log.picked, R.wanted()], [[], [3, 5], [], [], w], String(w));
  });
});
await ok('default, custom, game: the first change makes the next free slot from what is drawn', () => {
  [[null, S.fileLook(S.DEFAULT_LOOK)], ['custom', SLIDERS], ['game', S.fileLook(S.NEAR_LOOK)], ['near', S.fileLook(S.NEAR_LOOK)]].forEach(([w, from]) => {
    const { R, log, m } = setup([Object.assign({}, L5, { slot: 7 })]); R.pick(w); m.start();
    m.change(F => { F.ceil = 0.5; });
    assert.deepStrictEqual(log.picked, [8], 'above the file\'s and the own numbers');
    const want = S.lookFile(from, 8); want.fog.ceil = 0.5; assert.deepStrictEqual(R.entry(8), want, String(w));
    m.change(F => { F.ceil = 0.4; }); assert.deepStrictEqual(R.slots(), [3, 5, 7, 8], 'the same one afterwards'); assert.strictEqual(R.drawn().values.F.ceil, 0.4);
  });
});
await ok('a file\'s slot: the own version goes before it, the file\'s changes under it wait, dropped it is the file\'s again', () => {
  const { R, m } = setup(); R.pick(3); m.start(); assert.strictEqual(m.dropTo(), null);
  m.change(F => { E.movePoint(F, 0, 1, { a: 0.9 }); });
  assert.strictEqual(R.drawn().values.F.layers[0].pts[1][1], 0.9); assert.deepStrictEqual(R.slots(), [3, 5]); assert.strictEqual(m.dropTo(), 'file');
  R.receive(file(2, [L3, L5])); assert.strictEqual(R.drawn().values.F.layers[0].pts[1][1], 0.9);
  m.drop(); assert.deepStrictEqual(R.drawn(), S.fileLook(L3)); assert.strictEqual(R.wanted(), 3); assert.deepStrictEqual(m.work.fog, S.fValues(F3), 'the strip shows it');
});
await ok('a copy is a new slot; an own one removed is gone and the default drawn', () => {
  const { R, log, m } = setup(); R.pick(5); m.start(); m.copy();
  assert.deepStrictEqual([R.slots(), log.picked, m.dropTo()], [[3, 5, 6], [6], 'gone']); m.drop();
  assert.deepStrictEqual([R.slots(), R.wanted(), m.slot], [[3, 5], null, null]);
});
await ok('the surroundings off: the strip closes; a change of the drawn look is followed, not during a drag', () => {
  const { R, log, m } = setup(); R.pick(3); m.start(); m.drag = {}; R.pick(5); m.sync(); assert.strictEqual(m.slot, 3); m.drag = null; m.sync(); assert.strictEqual(m.slot, 5);
  log.on = false; m.sync(); assert.strictEqual(m.open, false);
});

// ---- the looks kept: windows with a browser copy each over one file
function win(disk, box) {
  const R = S.looks(), q = []; box = box || { v: null };
  const k = E.keeper({ looks: R, box: { get: () => box.v && copy(box.v), put: v => { box.v = copy(v); } }, read: async () => { if (disk.bad) return undefined; return disk.text == null ? null : E.fileData(disk.text); },
    write: async t => { if (disk.locked) throw new Error('locked'); disk.text = t; disk.writes = (disk.writes || 0) + 1; }, changed() {}, later: fn => { q.push(fn); return q.length - 1; }, cancel: i => { q[i] = null; }, now: () => ++clock });
  const run = async () => { while (q.some(Boolean)) { const l = q.splice(0); for (const f of l) if (f) f(); for (let i = 0; i < 30; i++) await null; } };
  return { R, k, box, run, put: (n, l) => { R.putOwn(n, l); k.touch(n); } };
}
let clock = 100;
const own = n => Object.assign({}, L3, { slot: n });
await ok('kept: one file for the game and the program, neither window\'s change lost', async () => {
  const disk = { text: null }, a = win(disk), b = win(disk);
  await a.k.round(); assert.strictEqual(disk.writes, undefined, 'no own look: no file');
  a.put(6, own(6)); await a.run(); assert.ok(!a.k.dirty() && disk.writes === 1);
  await b.k.round(); assert.deepStrictEqual(b.R.own(), a.R.own());
  a.put(7, own(7)); b.put(8, own(8)); await Promise.all([a.run(), b.run()]); await a.k.round(); await b.k.round(); await a.run(); await b.run(); await a.k.round();
  assert.deepStrictEqual([a, b].map(w => w.R.own().map(l => l.slot)), [[6, 7, 8], [6, 7, 8]]);
  b.put(7, null); await b.run(); await a.k.round(); assert.deepStrictEqual(a.R.own().map(l => l.slot), [6, 8], 'a removed one does not come back');
});
await ok('kept: where no file can be written this browser\'s copy; an unreadable file is never written over', async () => {
  const disk = { text: null, locked: true }, a = win(disk), warn = console.warn; console.warn = () => {};
  a.put(6, own(6)); await a.run(); console.warn = warn; assert.ok(a.k.dirty());
  const again = win(disk, a.box); assert.deepStrictEqual(again.R.own(), a.R.own());
  disk.locked = false; await again.k.round(); await again.run(); assert.deepStrictEqual(E.fileData(disk.text).looks, a.R.own(), 'written once it can be');
  disk.bad = true; const n = disk.writes; again.put(7, own(7)); await again.run(); assert.strictEqual(disk.writes, n);
});
await ok('Reset settings leaves them; the editor\'s controls stay out of the settings store', () => {
  assert.ok(/fogLookPick\(null\); settingStore\.reset\(\);/.test(js));
  const { R } = setup([own(6)]); R.pick(6); R.pick(null); assert.deepStrictEqual(R.own().length, 1);
  assert.notStrictEqual(E.KEY, 'bullba-playback-settings'); assert.ok(js.indexOf("key: 'bullba-playback-settings'") > 0);
  assert.ok(/doc\.body\.appendChild\(strip\)/.test(read('web/playback/fog-editor.js')), 'outside #settings');
  assert.ok(html.indexOf('playback/sky.js"') < html.indexOf('playback/fog-editor.js"') && html.indexOf('playback/fog-editor.js"') < html.indexOf('playback/playback.js"'));
  const py = read('mod/local_armor_inspector/page_upload.py');
  assert.ok(py.indexOf("LOOKS_HEAD = u'" + E.HEAD + "'") > 0 && py.indexOf("LOOKS_TAIL = u'" + JSON.stringify(E.TAIL).slice(1, -1) + "'") > 0, 'the mod checks the same text');
});

// ---- the strip over a stub of the DOM
await ok('the strip: opens, a click on the line adds a point, a drag moves it, Delete removes it, two clicks remove the look, Esc closes', () => {
  const all = [];
  function node(tag) {
    const on = {}, n = { tagName: tag.toUpperCase(), children: [], style: { setProperty() {} }, attrs: {}, clientWidth: 600, clientHeight: 184, offsetHeight: 220, offsetWidth: 300, classes: new Set(), on,
      classList: { toggle: (c, v) => { if (v) n.classes.add(c); else n.classes.delete(c); } }, setAttribute: (k, v) => { n.attrs[k] = v; }, getAttribute: k => n.attrs[k],
      appendChild: c => { n.children.push(c); c.parent = n; return c; }, replaceChildren: (...c) => { n.children = c; }, remove() { const p = n.parent; if (p) p.children = p.children.filter(x => x !== n); },
      contains: x => { for (; x; x = x.parent) if (x === n) return true; return false; }, addEventListener: (k, f) => { (on[k] = on[k] || []).push(f); }, getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 220, width: 600 }),
      getContext: () => new Proxy({}, { get: (t, k) => t[k] || (() => {}), set: (t, k, v) => { t[k] = v; return true; } }), setPointerCapture() {} };
    all.push(n); return n;
  }
  const doc = node('document'), root = node('html'); doc.documentElement = root; doc.body = node('body'); doc.createElement = node; doc.getElementById = () => null; doc.querySelector = () => null;
  const winOn = {}; globalThis.document = doc; globalThis.addEventListener = (k, f) => { (winOn[k] = winOn[k] || []).push(f); };
  const { R, log, o } = setup(), btn = node('button'); let frames = 0; R.pick(3);
  const ed = E.create(Object.assign(o, { marks: () => [[60, 'map'], [3000, 'near']], horizon: () => [0.7, 0.75, 0.8], render: () => { frames++; }, shown() {}, button: btn }));
  const strip = doc.body.children[0], cv = all.filter(n => n.tagName === 'CANVAS')[0], fire = (n, k, e) => (n.on[k] || []).forEach(f => f(e)), named = t => all.filter(n => (n.title || '').indexOf(t) === 0 && n.tagName === 'BUTTON').pop();
  ed.toggle(); assert.ok(!strip.hidden && btn.attrs['aria-pressed'] === 'true' && root.classes.has('fog-edit'));
  // the pixel of a point of the graph, by its own axis (fog-editor.js geometry)
  const X = r => 42 + 548 * Math.log(1 + r / 50) / Math.log(1 + 20000 / 50), Y = a => 6 + (184 - 44) * 0.58 * (1 - a), ev = (x, y) => ({ clientX: x, clientY: y, button: 0, pointerId: 1 });
  const pts = () => R.entry(3).fog.layers[0].pts, r = 150, a = S.fCurve(F3.layers[0], r).a;
  fire(cv, 'pointerdown', ev(X(r), Y(a))); assert.strictEqual(pts().length, 3, 'a point added'); assert.ok(Math.abs(pts()[1][0] - r) <= 1);
  fire(cv, 'pointermove', ev(X(200), Y(0.6))); fire(cv, 'pointerup', {}); assert.ok(Math.abs(pts()[1][0] - 200) <= 1 && Math.abs(pts()[1][1] - 0.6) < 0.011, String(pts()));
  fire(cv, 'pointermove', ev(X(300), Y(0.2))); assert.ok(Math.abs(pts()[1][1] - 0.6) < 0.011, 'let go: not moved');
  let stopped = 0; const key = (t, k, code) => fire(strip, 'keydown', { target: t, key: k, code: code || k, preventDefault() {}, stopPropagation() { stopped++; } });
  const num = all.filter(n => n.tagName === 'INPUT' && n.type === 'number')[0];
  ['Delete', 'Backspace', 'w', ' '].forEach(k => key(num, k)); assert.ok(stopped === 4 && pts().length === 3, 'typed in a field: the field\'s');
  num.value = '250'; num.onchange(); assert.strictEqual(pts()[1][0], 250);
  key(cv, 'Delete'); assert.strictEqual(pts().length, 2); assert.ok(frames > 4);
  fire(cv, 'pointerdown', ev(X(5000), Y(0.95))); fire(cv, 'pointerup', {}); assert.strictEqual(pts().length, 2, 'beside the line: nothing');
  named('Layer tint').onclick(); const pal = strip.children[strip.children.length - 1]; assert.strictEqual(pal.children.length, 66); pal.children[1].onclick(); assert.ok(R.entry(3).fog.layers[0].k === 1);
  const esc = () => { const e = { key: 'Escape', preventDefault() {}, stopPropagation() { e.stopped = true; } }; winOn.keydown.forEach(f => f(e)); fire(doc, 'keydown', e); return !!e.stopped; };
  assert.ok(esc() && !strip.hidden, 'Esc: the palette first');
  // the game's fog over this look: kept in the slot, the haze on the sky the game's meanwhile, and back again unchanged
  const was = copy(R.entry(3)), sw = all.filter(n => n.type === 'checkbox' && n.attrs['aria-label'] === 'Game\'s fog')[0], hs = all.filter(n => /^Haze (strength|height|softness|brightness|tint)/.test(n.title || n.attrs['aria-label'] || '') && (n.tagName === 'INPUT' || n.tagName === 'BUTTON'));
  assert.ok(hs.length === 6 && hs.every(n => !n.disabled) && !sw.checked);
  sw.checked = true; sw.onchange(); assert.ok(R.entry(3).game === true && R.drawn().game === true && hs.every(n => n.disabled));
  sw.checked = false; sw.onchange(); assert.deepStrictEqual(R.entry(3), was); assert.ok(hs.every(n => !n.disabled));
  const drop = named('Revert the look'); drop.onclick(); assert.ok(R.isOwn(3), 'asks'); drop.onclick(); assert.ok(!R.isOwn(3));
  assert.ok(esc() && strip.hidden && !root.classes.has('fog-edit')); assert.ok(!esc(), 'closed: Esc is the page\'s');
  assert.deepStrictEqual(log.picked, []);
});
console.log('# ' + passed + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
