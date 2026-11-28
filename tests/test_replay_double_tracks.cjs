// The replay viewer's battle scene draws a vehicle's whole collision model (28.11.2026, the user in the game on 1.37:
// Redshire, battle of 28.11 14:10, his Ares 90 C and two more in that battle - the scene's Ares lacked its running gear's
// front and rear, while the shot view of the same battle, drawn by Bullba Hits from the collision model, had it whole).
// Cause: web/playback/playback.js vehicleModel built the hull mesh from the parts named chassis and hull and the wheels
// only; a double-track vehicle's outer track pair is a part of its own (`trackPair1`, collision part 4 =
// descr.chassis.trackPairs[1], BACKLOG 33) and was dropped, and so were the armoured prefabs (the AS-XX 40 t's HP_pod
// on the hull, the CAV mod. 71's crest on the gun). The vehicle file has them (data/vehicles/<type>.js, rest pose).
// The fix: the scene takes WHICH parts and on WHAT body from Hits' own rules (local-data.js partBody: every listed part
// with a place, a wheel's procedural body; viewer.js carrierOf: turret/gun/hull); only its merging into three meshes is
// its own. Checked on vehicleModel cut out of the page's source by name, with those two cut out of their files: an Ares 90 C of the file's shape (its five parts, their
// transforms, each model's bounds as measured on the user's files; the user's own files too when the installed data
// folder is there) - every part's triangles reach the meshes, the hull mesh spans the outer pair's length, each part
// lies in the mesh of its carrier (viewer.js carrierOf; the shot view adds nothing of its own); a prefab on the gun rides the gun's mesh and leaves
// the barrel's length alone. RED on 1.37, green after the fix.
// Optional: BULLBA_PLAYBACK_JS - another copy of playback.js to check; argv[2] - an installed data folder.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web');
const SRC = fs.readFileSync(process.env.BULLBA_PLAYBACK_JS || path.join(WEB, 'playback', 'playback.js'), 'utf8');
const DATA = process.argv[2] || 'C:/Games/World_of_Tanks_NA/mods/configs/local.armor_inspector/data';
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
function cut(src, name, file) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, file + ' has function ' + name);
  let d = 0, i = src.indexOf('{', at);
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
  return src.slice(at, i + 1);
}
// the shared assembly rules from their owners (local-data.js partBody + wheelModel, viewer.js carrierOf), the page's
// vehicleModel from playback.js - as the replay page has them (window.ArmorInspectorData, window.ArmorViewer)
const LD = fs.readFileSync(path.join(WEB, 'local-data.js'), 'utf8'), VW = fs.readFileSync(path.join(WEB, 'viewer.js'), 'utf8');
const box = { atob: (s) => Buffer.from(s, 'base64').toString('binary') };
vm.runInNewContext('var wheels = Object.create(null);\n' + cut(LD, 'wheelModel', 'local-data.js') + '\n' + cut(LD, 'partBody', 'local-data.js') + '\n' +
  cut(LD, 'modelIdentity', 'local-data.js') + '\n' + cut(VW, 'carrierOf', 'viewer.js') +
  '\nthis.window = { ArmorInspectorData: { partBody: partBody, wheelModel: wheelModel, modelIdentity: modelIdentity }, ArmorViewer: { carrierOf: carrierOf } };', box);
vm.runInNewContext(['turretGun', 'vehicleModel'].map((n) => cut(SRC, n, 'playback.js')).join('\n') + '\nthis.vehicleModel = vehicleModel;', box);

// a box model: two groups (outer faces), 8 vertices and 12 triangles each, spanning [lo, hi]
function boxModel(lo, hi) {
  const vs = [];
  for (let k = 0; k < 8; k++) vs.push([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]);
  const ids = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  return { groups: [{ material: 1, vertices: vs, indices: ids }, { material: 2, vertices: vs, indices: ids }] };
}
function T(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
function tris(m) { return m.groups.reduce((a, g) => a + g.indices.length / 3, 0); }
function zSpan(mesh) { let lo = Infinity, hi = -Infinity; for (let q = 2; q < mesh.v.length; q += 3) { lo = Math.min(lo, mesh.v[q]); hi = Math.max(hi, mesh.v[q]); } return [lo, hi]; }

function check(label, veh, docs) {
  const named = {}; veh.parts.forEach((p) => { named[p.name] = p; });
  const md = box.vehicleModel(veh, docs), all = veh.parts;
  // what Hits draws of each part: its model file, a wheel's body from local-data.js wheelModel
  const want = all.reduce((a, p) => a + tris(p.id < 0 ? box.window.ArmorInspectorData.wheelModel(p) : docs[p.modelKey]), 0);
  ok(md.hull.nt + md.turret.nt + md.gun.nt === want, label + ': every collision part\'s triangles are drawn',
    { drawn: md.hull.nt + md.turret.nt + md.gun.nt, parts: want });
  // each part in the mesh of its carrier (viewer.js carrierOf: the body Hits turns it with)
  const meshOf = { 1: md.hull, 2: md.turret, 3: md.gun }, carrierOf = box.window.ArmorViewer.carrierOf;
  all.forEach((p) => ok(meshOf[carrierOf(p)].gt.some((g) => g[0] === (p.id < 0 ? -1 : p.id)), label + ': part ' + p.id + ' (' + p.name + ') in its carrier\'s mesh'));
  const tp = named.trackPair1;
  if (tp) {
    const m = docs[tp.modelKey], zs = m.groups[0].vertices.map((v) => v[2]), span = zSpan(md.hull);
    ok(span[0] <= Math.min.apply(null, zs) + tp.transform[14] + 1e-6 && span[1] >= Math.max.apply(null, zs) + tp.transform[14] - 1e-6,
      label + ': the hull mesh spans the outer track pair front to rear', { hull: span });
    ok(md.hull.gt.filter((g) => g[0] === 4).length === m.groups.length, label + ': the outer pair\'s groups carry part id 4');
  }
  return md;
}

// 1) the Ares 90 C of the user's files: parts, ids, transforms as in data/vehicles/usa-A191_Ares_90_C.js; bounds of
// each model as measured there (x, y, z min/max, metres): chassis z -2.68..0.78 (the inner pair), trackPair1 -3.27..3.46
const ares = {
  name: 'Ares 90 C', parts: [
    { name: 'chassis', id: 0, transform: T(0, 0, 0), modelKey: 'c' },
    { name: 'hull', id: 1, transform: T(0, 0.91, 0), modelKey: 'h' },
    { name: 'turret', id: 2, transform: T(0, 1.39, -0.17), modelKey: 't' },
    { name: 'gun', id: 3, transform: T(-0.265, 1.936, 0.28), modelKey: 'g' },
    { name: 'trackPair1', id: 4, transform: T(0, 0, 0), modelKey: 'p' }],
};
const aresDocs = { c: boxModel([-1.59, 0, -2.68], [1.59, 0.76, 0.78]), h: boxModel([-1, -0.48, -3.37], [1, 0.63, 3.44]),
  t: boxModel([-1, -0.2, -1.2], [1, 0.5, 1.5]), g: boxModel([-0.1, -0.1, -0.5], [0.1, 0.1, 4.6]), p: boxModel([-1.71, 0, -3.27], [1.71, 1.07, 3.46]) };
check('Ares 90 C (shape)', ares, aresDocs);

// 2) prefabs: a hull one (AS-XX 40 t's HP_pod, parentPart 1) and a gun one (CAV mod. 71's crest, parentPart 3)
const cav = { name: 'prefabs', parts: ares.parts.slice(0, 4).concat([{ name: 'crest_module', id: 4, parentPart: 3, transform: T(0, 2.274, -0.585), modelKey: 'k' }]) };
const cavDocs = Object.assign({ k: boxModel([-0.3, 0, -0.2], [0.3, 0.4, 0.2]) }, aresDocs);
const plain = box.vehicleModel({ name: 'plain', parts: ares.parts.slice(0, 4) }, aresDocs);
const mc = check('gun prefab', cav, cavDocs);
ok(mc.gun.nt === plain.gun.nt + tris(cavDocs.k) && mc.hull.nt === plain.hull.nt, 'the gun\'s prefab rides the gun\'s mesh, not the hull\'s');
ok(mc.gunLength === plain.gunLength, 'the barrel\'s length is the gun\'s own', { with: mc.gunLength, without: plain.gunLength });
const hp = { name: 'hull prefab', parts: ares.parts.slice(0, 4).concat([{ name: 'HP_pod', id: 4, parentPart: 1, transform: T(0, 1.754, -3.041), modelKey: 'k' }]) };
const mh = check('hull prefab', hp, cavDocs);
ok(mh.hull.nt === plain.hull.nt + tris(cavDocs.k) && mh.gun.nt === plain.gun.nt, 'the hull\'s prefab rides the hull\'s mesh');

// a wheeled vehicle's wheels (the shape of data/vehicles/france-F100_Panhard_EBR_90.js): Hits' wheel body, on the hull
const ebr = { name: 'wheels', parts: ares.parts.slice(0, 4).concat([-1, -2].map((id) => ({ name: 'WD_' + id, id, material: 'wheel', poseFrom: 'rest',
  wheel: { width: 0.34, radius: 0.617366015911, sides: 16 }, transform: T(id === -1 ? -1.2 : 1.2, 0.6, 1.5) })))};
const me = check('wheels', ebr, aresDocs);
ok(me.wheels === 2 && me.hull.nt === plain.hull.nt + 2 * tris(box.window.ArmorInspectorData.wheelModel(ebr.parts[4])), 'the wheels: Hits\' bodies in the hull\'s mesh');

// 3) the user's own files, when the installed data folder is here: every vehicle with a part beyond chassis/hull/turret/gun
function read(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
let real = 0;
if (fs.existsSync(path.join(DATA, 'vehicles'))) {
  for (const dir of ['vehicles', path.join('playback', 'vehicles')]) {
    const at = path.join(DATA, dir); if (!fs.existsSync(at)) continue;
    for (const f of fs.readdirSync(at)) {
      if (!/\.js$/.test(f)) continue;
      const text = fs.readFileSync(path.join(at, f), 'utf8');
      if (!/"(trackPair1|HP_pod|crest_module)"|"id":-1[,}]/.test(text)) continue;
      const veh = read(path.join(at, f)); if (!veh || !veh.parts) continue;
      const docs = {}; let whole = true;
      veh.parts.forEach((p) => { if (p.wheel) return; const m = path.join(DATA, 'models', p.modelKey + '.js'); if (fs.existsSync(m)) docs[p.modelKey] = read(m); else whole = false; });
      if (!whole) continue;
      check(dir + '/' + f, veh, docs); real++;
    }
  }
}
console.log('test_replay_double_tracks: ' + checks + ' checks passed' + (real ? ' (' + real + ' vehicle files of the data folder)' : ' (no data folder: shapes only)'));
