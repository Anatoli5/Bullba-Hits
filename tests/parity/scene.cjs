// Parity of web/battle/scene.js with the mod's replay_scene.py (BACKLOG 131, part B, 17.12.2026): every hit of the stored
// battles rebuilt by the page's port from the stored records, poses, statics and model files, against the scene the mod
// stored (store().scenes). The input is the replay's alone (no live record: outside the game there is none); the fields
// only the live record gives are told apart. Read only.
//   node tests/parity/scene.cjs [battles] [--show N]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const S = require('./stores.cjs');
const B = require('../../web/battle/scene.js');
// the page's reader of a published battle (its shared definitions expanded), for the second run's live fields
global.window = global; require('vm').runInThisContext(fs.readFileSync(path.join(__dirname, '../../web/local-data.js'), 'utf8'));
const D = window.ArmorInspectorData;

const args = process.argv.slice(2), at = args.indexOf('--show');
const show = at >= 0 ? +args[at + 1] : 8, limit = +args.find((a, i) => /^\d+$/.test(a) && i !== at + 1) || 0;
const DATA = path.join(S.CFG, 'data'), MODELS = path.join(DATA, 'models');
// added to the scene's target after the scene by exporter.replay_targets, from the client's names: not this module's
const TARGET_IDENTITY_KEYS = ['name', 'level', 'class', 'role', 'nation', 'groupTags'];

// ---- a part's model file: stores.cjs modelRef / modelDocument (Exporter.model_ref) ------------------------------------
const { modelRef, modelDocument } = S.models();

// ---- the comparison --------------------------------------------------------------------------------------------------
const copy = (v) => JSON.parse(JSON.stringify(v));
// What only the live record gives: the hit's snapshot (its descriptor, armour, the comparison), its tracer candidates (the
// flight and the contact read on the tracer's line) and the boxes recovered from its points. Applied to both sides.
function withoutLive(mine, theirs) {
  const a = copy(mine), b = copy(theirs), kinds = [];
  for (const k of ['comparison', 'flight']) if (k in b) { kinds.push(k); delete b[k]; delete a[k]; }
  const ap = new Map((a.target.parts || []).map((p) => [p.id, p]));
  for (const p of b.target.parts || []) {
    const q = ap.get(p.id);
    if (p.armorFrom === 'snapshot' && q && 'armor' in q) { kinds.push('armorFrom'); delete q.armor; q.armorFrom = 'snapshot'; }
    if (p.boundsFrom === 'record' || p.boundsFrom === 'recovered' || p.boundsFrom === 'recovered+vertices') kinds.push('box ' + p.boundsFrom);
  }
  if ((b.limits || []).indexOf(B.LIMIT_TRACER) >= 0) b.limits = b.limits.filter((l) => l !== B.LIMIT_TRACER);
  (b.points || []).forEach((p, k) => {
    if (p.contact !== 'tracer') return;
    kinds.push('tracer contact');
    const back = Object.assign({}, p, p.client);
    // the Python moves 'part' before it keeps the client's fields: client.part is the tracer's, segmentPart the client's
    back.part = p.segmentPart;
    delete back.client; delete back.segmentPart;
    if (!('nominal' in p.client)) delete back.nominal;
    back.contact = 'client';
    b.points[k] = back;
    // the server stop's distance is measured to the moved point
    if ('stopDistance' in b) { kinds.push('stop distance to a tracer contact'); delete a.stopDistance; delete b.stopDistance; }
  });
  return [a, b, kinds];
}

const totals = { battles: 0, scenes: 0, equal: 0, liveOnly: 0, other: 0, noInput: 0, notMade: 0, storeOther: 0 };
const withLive = { scenes: 0, equal: 0, examples: [], kinds: {} };
const liveKinds = {}, otherKinds = {}, examples = [], notMade = {}, modelMisses = {};
let staticsWithoutExtras = 0;
for (const b of S.battles(limit)) {
  const st = b.store();
  totals.battles++;
  if (!st.poses || !st.scenes || st.scenes.format !== B.FORMAT) { totals.storeOther++; continue; }
  const pub = b.published();
  const header = st.records.find((r) => r.type === 'battle') || {};
  const version = (pub && pub.clientVersion) || header.clientVersion;
  for (const v of Object.values(st.statics)) if (!('wheels' in v) && !('extrasError' in v)) staticsWithoutExtras++;
  const source = {
    statics(compact) { if (!(compact in st.statics)) throw new Error('not in the store'); return copy(st.statics[compact]); },
    model(resource) { const key = modelRef(resource, version); return [key, modelDocument(key)]; },
  };
  const hits = st.records.filter((r) => r.type === 'hit'), shots = st.records.filter((r) => r.type === 'shot');
  // the battle's hit id of a replay hit: the live one of its matched twin (the published hit of the same replay record), else 'r' + its id
  const key = (h) => [h.gameTime, h.targetId, h.attackerId, JSON.stringify(h.rawHitPoints)].join('|');
  const ids = new Map(((pub && pub.hits) || []).filter((h) => h.source !== 'live').map((h) => [key(h), h.id]));
  const scenes = new B.Scenes(st.poses, null, source, shots), byId = new Map();
  for (const h of hits) byId.set(ids.has(key(h)) ? ids.get(key(h)) : 'r' + h.id, h);
  for (const [id, theirs] of Object.entries(st.scenes.hits)) {
    totals.scenes++;
    const hit = byId.get(id);
    if (!hit) { totals.noInput++; continue; }
    let got;
    try { got = scenes.scene(copy(hit)); } catch (e) { got = [null, 'failed: ' + e.message]; }
    if (!got[0]) {
      // the store keeps the statics of the descriptor the scene was built on: the snapshot's, when it is not the replay's
      const why = theirs.target.compactDescriptor !== B.compactAt(scenes.poses, hit.targetId, hit.gameTime - st.poses.serverTimeAtStart) ? 'live' : 'notMade';
      if (why === 'live') { totals.liveOnly++; liveKinds['snapshot descriptor (its statics only stored)'] = (liveKinds['snapshot descriptor (its statics only stored)'] || 0) + 1; }
      else { totals.notMade++; notMade[got[1]] = (notMade[got[1]] || 0) + 1; }
      continue;
    }
    const mine = got[0], expected = copy(theirs);
    for (const k of TARGET_IDENTITY_KEYS) delete expected.target[k];
    if (!S.differences(mine, expected, { limit: 1 }).length) { totals.equal++; continue; }
    if (mine.target.compactDescriptor !== expected.target.compactDescriptor) {
      totals.liveOnly++; liveKinds['snapshot descriptor'] = (liveKinds['snapshot descriptor'] || 0) + 1; continue;
    }
    const [a, e, kinds] = withoutLive(mine, expected), rest = S.differences(a, e, { limit: 6 });
    if (!rest.length) { totals.liveOnly++; for (const k of new Set(kinds)) liveKinds[k] = (liveKinds[k] || 0) + 1; continue; }
    totals.other++;
    const kind = rest[0].replace(/\/\d+/g, '/#').split(':')[0];
    otherKinds[kind] = (otherKinds[kind] || 0) + 1;
    if (examples.length < show) examples.push(b.id + ' hit ' + id + (kinds.length ? ' (live: ' + [...new Set(kinds)].join(', ') + ')' : '') + '\n    ' + rest.join('\n    '));
  }
  // the second run: the same hits with the live record's fields the published battle keeps (the snapshot, its points, the
  // tracer candidates, the range) and its shot events - the paths that need the live record, checked against the Python's
  if (pub) {
    const definition = (kind, name) => { const f = path.join(S.CFG, 'definitions', kind, name + '.js'); return fs.existsSync(f) ? S.dataFile(f) : undefined; };
    const value = D.expandBattle(pub, D.sharedTables(pub, definition)), live = new Map(value.hits.map((h) => [h.id, h]));
    const scenes2 = new B.Scenes(st.poses, null, source, value.shotEvents);
    for (const [id, theirs] of Object.entries(st.scenes.hits)) {
      const p = live.get(id);
      if (!p) continue;
      withLive.scenes++;
      const hit = copy(byId.get(id) || p);
      for (const k of ['target', 'points', 'traceCandidates', 'rangeAtImpact']) if (k in p) hit[k] = copy(p[k]); else delete hit[k];
      let got;
      try { got = scenes2.scene(hit); } catch (e) { got = [null, 'failed: ' + e.message]; }
      const mine = got[0];
      if (mine && hit.target && typeof hit.target === 'object') { try { const c = scenes2.compare(hit, mine); if (c !== null) mine.comparison = c; } catch (e) { mine.comparison = { why: 'failed: ' + e.message }; } }
      const expected = copy(theirs);
      for (const k of TARGET_IDENTITY_KEYS) delete expected.target[k];
      const rest = mine ? S.differences(mine, expected, { limit: 6 }) : ['not made: ' + got[1]];
      if (!rest.length) { withLive.equal++; continue; }
      const kind = rest[0].replace(/\/\d+/g, '/#').split(':')[0];
      withLive.kinds[kind] = (withLive.kinds[kind] || 0) + 1;
      if (withLive.examples.length < show) withLive.examples.push(b.id + ' hit ' + id + '\n    ' + rest.join('\n    '));
    }
  }
  for (const [r, m] of scenes.models) if (m[1]) modelMisses[m[1]] = (modelMisses[m[1]] || 0) + 1;
}
console.log('battles', totals.battles, '(stores without scenes of format ' + B.FORMAT + ':', totals.storeOther + ')');
console.log('scenes equal to the Python\'s:', totals.equal, 'of', totals.scenes);
console.log('  differing only in what the live record gives:', totals.liveOnly, JSON.stringify(liveKinds));
console.log('  hits only in the live record (no replay input):', totals.noInput);
console.log('  not made by the port:', totals.notMade, JSON.stringify(notMade));
console.log('  other differences:', totals.other, JSON.stringify(otherKinds));
if (Object.keys(modelMisses).length) console.log('part models not found:', JSON.stringify(modelMisses));
if (staticsWithoutExtras) console.log('stored statics without wheels/prefabs (the game adds them from the client):', staticsWithoutExtras);
examples.forEach((x) => console.log(x));
console.log('with the live fields of the published battle: equal', withLive.equal, 'of', withLive.scenes, JSON.stringify(withLive.kinds));
withLive.examples.forEach((x) => console.log(x));
