// BACKLOG 148 (29.11.2026, the user: the replay viewer's map ends 60 m past its border and floats in black; a better
// picture beyond the map for little cost). Checked here:
//  - the sky choice (web/playback/sky.js): off / drawn / game, game falling to drawn without a panorama, the rim fade's
//    range for a built margin, the panorama's mapping (eye level, the dome's u, the rotation);
//  - the page's controls: the top line's sky choice (game by default, no stored sky switch read), the outside extent in
//    Settings (60 m by default), stored / restored / reset by the pages' settings store;
//  - the map builder on Fjords as the mod copies it now (local fixture, tests/far_backdrop_fixture.py; skipped when
//    absent): the extent 'chunks' keeps the objects and trees between 560 and 700 m, the default does not; the two are
//    stored under different keys; the game's sky decodes to 4096x1024; without sky.dds the page draws the drawn sky.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
vm.runInThisContext(read('web/playback/sky.js'), { filename: 'sky.js' });
const S = globalThis.BullbaSky;
const SKY = { bc1: new Uint8Array(8), w: 4, h: 4, row0: [1, 0], row2: [0, 1], v0: 0.72, per90: 0.821, u0: 0.25 };

ok('sky choice: game falls to drawn without a panorama, the others stay', () => {
  assert.strictEqual(S.mode('game', null), 'drawn');
  assert.strictEqual(S.mode('game', { w: 4096 }), 'drawn');   // no blocks: an older map record
  assert.strictEqual(S.mode('game', SKY), 'game');
  assert.strictEqual(S.mode('drawn', SKY), 'drawn');
  assert.strictEqual(S.mode('off', SKY), 'off');
  assert.strictEqual(S.mode('nonsense', SKY), 'game');
  assert.strictEqual(S.DEFAULT, 'game');
});
ok('sky colours: off black, drawn the gradient, game the panorama\'s own (drawn where one is missing)', () => {
  assert.deepStrictEqual(S.colours('off', SKY).band, S.BLACK);
  assert.deepStrictEqual(S.colours('drawn', SKY), S.DRAWN);
  const g = S.colours('game', Object.assign({}, SKY, { band: [0.5, 0.5, 0.6], zen: null }));
  assert.deepStrictEqual(g.band, [0.5, 0.5, 0.6]); assert.deepStrictEqual(g.zen, S.DRAWN.zen);
  assert.deepStrictEqual(S.colours('game', null), S.DRAWN);
});
ok('rim fade: 15..60 m for today\'s 60 m margin, the last 45 m of a 200 m one', () => {
  assert.deepStrictEqual(S.fade(60), [15, 60]);
  assert.deepStrictEqual(S.fade(200), [155, 200]);
});
ok('panorama mapping: eye level at v0, the dome\'s u (0.25 at atan2(z, x) = -180), v by elevation, the rotation', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  let t = S.uv([-1, 0, 0], SKY); assert.ok(near(t[0], 0.25) && near(t[1], 0.72), String(t));
  t = S.uv([0, 0, 1], SKY); assert.ok(near(t[0], 0), String(t));   // atan2 = +90 deg: 0.25 + 270/360, wrapped
  t = S.uv([0, 0, -1], SKY); assert.ok(near(t[0], 0.5), String(t));   // atan2 = -90 deg
  t = S.uv([0, 1, 0], SKY); assert.ok(near(t[1], 0.72 - 0.821), String(t));
  t = S.uv([Math.cos(-Math.PI / 4), Math.sin(-Math.PI / 4), 0], SKY); assert.ok(near(t[1], 0.72 + 0.821 / 2), String(t));
  const R = Object.assign({}, SKY, { row0: [0, 1], row2: [-1, 0] });   // the dome's x axis to the north
  t = S.uv([0, 0, -1], R); assert.ok(near(t[0], 0.25), String(t));   // the dome's -x is world south
});

// ---------------------------------------------------------------- the page's controls and the settings store
const html = read('web/playback.html'), js = read('web/playback/playback.js');
function options(id) {
  const m = new RegExp('<select id="' + id + '"[^>]*>([\\s\\S]*?)</select>').exec(html); assert.ok(m, id);
  return [...m[1].matchAll(/<option value="([^"]*)"( selected)?>/g)].map(x => ({ value: x[1], selected: !!x[2] }));
}
ok('top line: the sky is a choice off / drawn / game, game by default; the old switch is gone', () => {
  const o = options('sel-sky');
  assert.deepStrictEqual(o.map(x => x.value), ['off', 'drawn', 'game']);
  assert.deepStrictEqual(o.filter(x => x.selected).map(x => x.value), ['game']);
  const top = html.indexOf('<div id="topline"'), sky = html.indexOf('id="sel-sky"'), set = html.indexOf('id="settings"');
  assert.ok(top > 0 && sky > top && (set < 0 || set > sky || set < top), 'in the top line');
  assert.ok(!/id="sw-sky"/.test(html) && !/\$\('sw-sky'\)/.test(js), 'no sky checkbox left');
  assert.ok(/#sel-sky, #rng-foliage/.test(js), 'the store keeps it');
  assert.ok(html.indexOf('playback/sky.js') > 0 && html.indexOf('playback/sky.js') < html.indexOf('playback/playback.js'), 'sky.js before playback.js');
});
ok('Settings: the outside extent beside the outside look, 60 m by default', () => {
  const o = options('sel-extent');
  assert.deepStrictEqual(o.map(x => x.value), ['border', 'chunks']);
  assert.deepStrictEqual(o.filter(x => x.selected).map(x => x.value), ['border']);
  const a = html.indexOf('id="sel-outside"'), b = html.indexOf('id="sel-extent"'), lab = html.lastIndexOf('<label', a);
  assert.ok(b > a && html.indexOf('</label>', lab) > b, 'in the outside label');
  assert.ok(/extent: settingStore\.peek\(\$\('sel-extent'\)\) === 'chunks'/.test(js), 'the map asked for with the stored extent');
});
ok('the settings store keeps, restores and resets both choices; a stored sky switch is not read', () => {
  const ls = {}, win = { localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } },
    addEventListener() {}, setTimeout: () => 1, clearTimeout() {} };
  const ctx = { window: win, document: { addEventListener() {} } }; ctx.window.window = win; vm.createContext(ctx);
  vm.runInContext(read('web/settings-store.js'), ctx);
  const BS = ctx.window.BullbaSettings || ctx.BullbaSettings;
  function select(id) {
    const opts = options(id).map(o => ({ value: o.value, defaultSelected: o.selected }));
    const sel = opts.find(o => o.defaultSelected) || opts[0], ran = [];
    return { id, tagName: 'SELECT', type: 'select-one', options: opts, value: sel.value, ran,
      querySelector: q => (q === 'option[selected]' ? opts.find(o => o.defaultSelected) || null : null),
      addEventListener() {}, onchange() { ran.push(this.value); } };
  }
  const mk = () => { const sky = select('sel-sky'), ext = select('sel-extent'); return { sky, ext, st: BS.bind({ key: 'k', version: 7, controls: [sky, ext] }) }; };
  ls.k = JSON.stringify({ v: 7, values: { 'sw-sky': false, 'sel-extent': 'chunks' } });
  let p = mk();
  assert.strictEqual(p.st.peek(p.ext), 'chunks', 'peek before restore (the map is asked for with it)');
  p.st.restore();
  assert.strictEqual(p.sky.value, 'game', 'a stored sky switch is not read: the new default holds');
  assert.strictEqual(p.ext.value, 'chunks'); assert.deepStrictEqual(p.ext.ran, ['chunks'], 'the handler runs once with it');
  p.sky.value = 'drawn'; p.st.saveNow();
  p = mk(); p.st.restore();
  assert.strictEqual(p.sky.value, 'drawn'); assert.strictEqual(p.ext.value, 'chunks');
  p.st.reset();
  assert.strictEqual(p.sky.value, 'game'); assert.strictEqual(p.ext.value, 'border'); assert.ok(!('k' in ls), 'reset clears the box');
  ls.k = JSON.stringify({ v: 7, values: { 'sel-sky': 'blue', 'sel-extent': 'far' } });
  p = mk(); p.st.restore();
  assert.strictEqual(p.sky.value, 'game'); assert.strictEqual(p.ext.value, 'border');
});

// ---------------------------------------------------------------- the map builder on Fjords
const FIX = path.join(ROOT, 'tests', 'fixtures-local', 'far-backdrop-2026-11-29', '33_fjord');
if (!fs.existsSync(path.join(FIX, 'manifest.js'))) { console.log('SKIP the builder checks: the Fjords copy is not on this machine (tests/far_backdrop_fixture.py makes it)'); console.log('# ' + passed + ' passed'); process.exit(0); }
['mapbuild.js', 'mapbuild9.js'].forEach(f => vm.runInThisContext(read('web/playback/' + f), { filename: f }));
const MB = globalThis.MapBuild;
function loadRaw() {
  const raw = new MB.Raw();
  const ctx = { MapRaw: { put: (n, s) => raw.put(n, s), manifest: m => { raw.manifest = m; } } }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(FIX, 'manifest.js'), 'utf8'), ctx);
  raw.manifest.parts.forEach(p => vm.runInContext(fs.readFileSync(path.join(FIX, p), 'utf8'), ctx));
  raw.loadRes = e => { throw new Error('not in the parts: ' + e.path); };
  return raw;
}
// placed visual instances and plants whose max(|x|, |z|) lies in (lo, hi]
function strip(map, lo, hi) {
  const inS = (x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)); return d > lo && d <= hi; };
  let vis = 0, trees = 0;
  map.visual.forEach(r => { const m = r.m; if (!m) return; for (let q = 0; q < m.length; q += 12) if (inS(m[q + 9], m[q + 11])) vis++; });
  (map.trees.groups || []).forEach(g => { const m = g.m; if (!m) return; for (let q = 0; q < m.length; q += 12) if (inS(m[q + 9], m[q + 11])) trees++; });
  return { vis, trees };
}

(async () => {
  const man = loadRaw().manifest;
  ok('the raw set is the mod\'s new format and lists the sky panorama', () => {
    assert.strictEqual(man.version, 5);
    const f = man.files.find(x => x.name === 'sky.dds'); assert.ok(f, 'sky.dds listed');
    assert.ok(/skyboxes\/.*forward\.dds$/i.test(f.path), f.path);
  });
  const t0 = Date.now(), wide = await MB.build(loadRaw(), { gameplay: 'ctf', minimapFit: false, cache: null, extent: 'chunks' }), tw = Date.now() - t0;
  const t1 = Date.now(), def = await MB.build(loadRaw(), { gameplay: 'ctf', minimapFit: false, cache: null }), td = Date.now() - t1;
  const sd = strip(def.map, 560, 700), sw = strip(wide.map, 560, 700);
  console.log('# 560-700 m: default ' + JSON.stringify(sd) + ', map\'s end ' + JSON.stringify(sw) + '; build ' + td + ' / ' + tw + ' ms');
  ok('the default extent: the box + 60 m and nothing placed between 560 and 700 m', () => {
    assert.deepStrictEqual(def.arena.box, [-560, -560, 560, 560]); assert.strictEqual(def.arena.extent, 'border');
    assert.strictEqual(sd.vis + sd.trees, 0, JSON.stringify(sd));
  });
  ok('the extent "map\'s end": the chunks\' box, objects and trees between 560 and 700 m kept', () => {
    assert.deepStrictEqual(wide.arena.box, [-700, -700, 700, 700]); assert.strictEqual(wide.arena.extent, 'chunks');
    assert.ok(sw.vis > 50 && sw.trees > 100, JSON.stringify(sw));
    assert.ok(wide.arena.terrain.nx > def.arena.terrain.nx);
  });
  ok('the two maps are stored apart: the default keeps its keys, the wide one carries ~chunks', () => {
    const a = MB.keys(man, 'ctf'), b = MB.keys(man, 'ctf', 'chunks');
    assert.ok(a.map !== b.map && a.arena !== b.arena && /~chunks$/.test(b.arena) && !/~/.test(a.arena));
  });
  ok('the game\'s sky: 4096x1024 DXT1 blocks, the rotation of environment.xml, colours in range', () => {
    const s = def.arena.sky; assert.ok(s, 'arena.sky');
    assert.strictEqual(s.w, 4096); assert.strictEqual(s.h, 1024); assert.strictEqual(s.bc1.length, 4096 * 1024 / 2);
    const px = MB.decodeColour(s.bc1, { bw: 1024, bh: 256, bs: 8, off: 0 });
    assert.strictEqual(px.W, 4096); assert.strictEqual(px.H, 1024);
    assert.ok(Math.abs(Math.hypot(s.row0[0], s.row0[1]) - 1) < 1e-3 && Math.abs(s.row0[0] - 0.69) < 0.01, String(s.row0));
    [s.zen, s.band, s.below].forEach(c => assert.ok(c && c.every(v => v >= 0 && v <= 1), String(c)));
    assert.ok(s.zen[2] > s.below[2], 'the sky above brighter than the ground below');
    assert.strictEqual(S.mode('game', s), 'game');
  });
  const raw = loadRaw(); delete raw.b64['sky.dds']; delete raw.bytes['sky.dds'];
  const none = await MB.build(raw, { gameplay: 'ctf', minimapFit: false, cache: null });
  ok('a map without the panorama: no sky in the arena, the game choice draws the drawn sky', () => {
    assert.strictEqual(none.arena.sky, null);
    assert.strictEqual(S.mode('game', none.arena.sky), 'drawn');
  });
  console.log('# ' + passed + ' passed');
})().catch(e => { console.error('not ok - ' + (e && e.stack || e)); process.exit(1); });
