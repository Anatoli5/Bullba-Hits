// 28.11.2026 (the user's screenshot of build 1.37, Redshire, the shot view Ares 90 C -> Vz. 63P at 0:43): along a road
// a row of huge dark-brown fans - big flat polygons spreading up and out from a short stem - where the game has none.
// They are pollard willows (Pollarding_Willow_11m, 156 on Redshire). The willow's crown - its shoots, leaf cards on
// the leaf atlas Pollarding_Willow_AM.dds with its alpha cut-out - was drawn with the BARK texture and no cut-out, and
// its trunk with the leaf atlas: the builder told leaves from bark by a vertex attribute (id 2) that this kind's crown
// lacks and its trunk has. The game draws each draw call with its render state's own diffuse texture; the builder
// reads that now (mapbuild9.js srtTextures), and a call whose render state names no texture (the kind's collision
// meshes, COLLISION / SOLID) is not drawn. Here: the user's two kinds as the mod copied them from his client
// (tests/fixtures-local/plant-textures-2026-11-28, made by `node tests/test_plant_textures.cjs --write` from
// <game>/mods/configs/local.armor_inspector/mapraw/34_redshire). Before the fix: the willow's 750-vertex crown 'bark',
// its trunk 'leaf', a 60-vertex collision trunk drawn; Linden_Town_15m_light's trunk 'leaf'.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), FIX = path.join(ROOT, 'tests', 'fixtures-local', 'plant-textures-2026-11-28');
const KINDS = ['vegetation/broadleaves/pollarding_willow/pollarding_willow_11m.srt', 'vegetation/broadleaves/linden_town/linden_town_15m_light.srt'];
['mapbuild.js', 'mapbuild9.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web', 'playback', f), 'utf8'), { filename: f }));
const MB = globalThis.MapBuild;
const file = p => path.join(FIX, p.split('/').pop());

if (process.argv.includes('--write')) {   // the fixture from the mod's copy of Redshire (read only)
  const RAW = path.join(process.argv[process.argv.indexOf('--write') + 1] || 'C:/Games/World_of_Tanks_NA', 'mods/configs/local.armor_inspector/mapraw/34_redshire');
  const raw = new MB.Raw(), ctx = { MapRaw: { put: (n, s) => raw.put(n, s), manifest: m => { raw.manifest = m; } } }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(RAW, 'manifest.js'), 'utf8'), ctx);
  raw.loadRes = e => vm.runInContext(fs.readFileSync(path.join(RAW, raw.manifest.parts[e.part]), 'utf8'), ctx);
  fs.mkdirSync(FIX, { recursive: true });
  KINDS.forEach(p => { const d = raw.res(p); if (!d) throw new Error('not in the copy: ' + p); fs.writeFileSync(file(p), d); console.log('wrote ' + file(p) + ' ' + d.length + ' B'); });
  process.exit(0);
}
if (!KINDS.every(p => fs.existsSync(file(p)))) { console.log('SKIP the Redshire plant kinds are not on this machine (node tests/test_plant_textures.cjs --write makes them)'); process.exit(0); }

let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }
const kind = p => MB.plantKind(new Uint8Array(fs.readFileSync(file(p))), p);
const top = g => g.pmin[1] + g.prange[1], bottom = g => g.pmin[1];
const show = k => k.geo.map(g => g.part + ' ' + g.n + 'v ' + bottom(g).toFixed(1) + '..' + top(g).toFixed(1) + ' m').join('; ');

const willow = kind(KINDS[0]);
console.log('# ' + willow.name + ': ' + show(willow));
ok('the willow\'s crown (its shoots, 750 vertices from 2.7 to 11.4 m) is drawn with the leaf atlas and its cut-out', () => {
  const crown = willow.geo.filter(g => g.n === 750 && top(g) > 11);
  assert.strictEqual(crown.length, 1, show(willow));
  assert.strictEqual(crown[0].part, 'leaf', 'crown drawn as ' + crown[0].part);
});
ok('the willow\'s trunk (to 4.1 m, the mesh with attribute 2) is drawn with the bark texture', () => {
  const trunk = willow.geo.filter(g => g.n === 1030);
  assert.strictEqual(trunk.length, 1, show(willow));
  assert.strictEqual(trunk[0].part, 'bark', 'trunk drawn as ' + trunk[0].part);
});
ok('no collision mesh of the willow is drawn (its render states name no texture: the 56-vertex crown envelope, the 60-vertex solid trunk)', () => {
  assert.deepStrictEqual(willow.geo.map(g => g.n).sort((a, b) => a - b), [52, 750, 1030], show(willow));
});
const linden = kind(KINDS[1]);
console.log('# ' + linden.name + ': ' + show(linden));
ok('Linden_Town_15m_light\'s trunk (1033 vertices, its render state names the bark) is drawn with the bark texture', () => {
  const trunk = linden.geo.filter(g => g.n === 1033);
  assert.strictEqual(trunk.length, 1, show(linden));
  assert.strictEqual(trunk[0].part, 'bark', 'trunk drawn as ' + trunk[0].part);
});
console.log('# ' + passed + ' passed');
