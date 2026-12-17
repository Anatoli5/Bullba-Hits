// Parity of web/battle/vehicles.js (BACKLOG 131 part E, 17.12.2026) over the stored battles (stores.cjs).
//   node tests/parity/vehicles.cjs [limit] [--game <folder>]
// For each source order - the mod's files alone, the game's files alone, both (mod first) - and each kind, the number equal:
//   statics    v.statics(compact)                 vs store().statics[compact]          (per compact descriptor)
//   gunInputs  v.gunInputs(compact)               vs data/playback/aim-<id>.js inputs  (per compact without a reason)
//   shooter    assemble(records, {client}) hits   vs published() hits whose shooter is the replay's: the attacker block's
//              shooter_block fields, availableShells and shellCandidates                (per hit)
//   models     v.model(resource)                  vs the mod's data/models file (S.models) (per part resource), vertices
//              compared to 1e-6 where the old file predates their rounding
// Differences are counted by field; the first few are printed.
'use strict';
const fs = require('fs'), path = require('path');
const S = require('./stores.cjs');
const A = require('../../web/battle/assemble.js');
const V = require('../../web/battle/vehicles.js');
const args = process.argv.slice(2), limit = Number(args.find((a) => /^\d+$/.test(a))) || 0;
const gameAt = args.indexOf('--game'), GAME = gameAt >= 0 ? args[gameAt + 1] : path.resolve(S.CFG, '../../..');

const reader = {   // the one reader of vehicles.js, on the game folder (read only)
  size: async (p) => { const f = path.join(GAME, p); return fs.existsSync(f) ? fs.statSync(f).size : -1; },
  read: async (p, off, len) => { const fd = fs.openSync(path.join(GAME, p), 'r'); try { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, off); return new Uint8Array(b.buffer, b.byteOffset, len); } finally { fs.closeSync(fd); } },
  list: async (d) => fs.readdirSync(path.join(GAME, d)),
};
const BLOCK = ['name', 'type', 'compactDescriptor', 'level', 'class', 'role', 'nation', 'groupTags', 'gunDispersion', 'gun', 'gunHeight', 'gunHeightFrom',
  'gunName', 'turretName', 'aim', 'parts', 'partsFrom', 'modeShells', 'modeShellsMode', 'modeShellsFrom', 'modeAim', 'modeAimMode'];
const def = (kind, ref) => { const f = path.join(S.CFG, 'definitions', kind, (kind === 'armor' ? ref : String(ref).slice(-32)) + '.js'); return fs.existsSync(f) ? S.dataFile(f) : undefined; };
function blockOf(att) {   // a published attacker block, expanded from the shared definitions (local-data.js expandStatic)
  const b = Object.assign({}, att.vehicleRef ? def('static', att.vehicleRef) : att);
  if (b.partsRef) {
    const rows = def('static', b.partsRef) || [], poses = b.posesRef ? def('static', b.posesRef) : null;
    b.parts = rows.map((r, i) => { const q = Object.assign({}, r); if (poses && poses[i] != null) q.transform = poses[i]; if (q.armorRef) { q.armor = def('armor', q.armorRef); delete q.armorRef; } return q; });
  }
  return pick(b);
}
function pick(b) {
  const out = {}; BLOCK.forEach((k) => { if (b[k] !== undefined) out[k] = JSON.parse(JSON.stringify(b[k])); });
  (out.parts || []).forEach((p) => delete p.modelKey);   // a publish fill-in (prepare_hit)
  ['aim', 'modeAim'].forEach((k) => { if (out[k]) { delete out[k].aimFrom; delete out[k].compactFactors; } });   // stamp_aim_origin
  return out;
}
const pubShells = (h, f) => h[f + 'Ref'] ? def('static', h[f + 'Ref']) : h[f];
function round6(doc) { return JSON.parse(JSON.stringify(doc, (k, v) => k === 'vertices' ? v.map((x) => Math.round(x * 1e6) / 1e6) : v)); }

const ORDERS = { mod: ['mod'], game: ['game'], both: ['mod', 'game'], 'both, ext not applied': ['mod', 'game'] };
// the last order is a diagnostic: every shooter built from his compact descriptor alone, his field modifications and the
// battle's modifiers (which vehicles.js refuses: not read from files) left off - what those modifications cost, per field
const tally = {}, kinds = {}, examples = {};
function count(order, kind, equal, diffs, label) {
  const t = (tally[order] = tally[order] || {}), k = (t[kind] = t[kind] || [0, 0]);
  k[1]++; if (equal) { k[0]++; return; }
  const f = (kinds[order + ' ' + kind] = kinds[order + ' ' + kind] || {});
  const key = (diffs[0] || '').replace(/\/\d+/g, '/#').split(':')[0];
  f[key] = (f[key] || 0) + 1;
  const e = (examples[order + ' ' + kind] = examples[order + ' ' + kind] || []);
  if (e.length < 4) e.push(label + ' ' + diffs.slice(0, 3).join(' ; ').slice(0, 300));
}

(async () => {
  const M = S.models();
  for (const b of S.battles(limit)) {
    const store = b.store(), poses = A.posesFromStore(store.poses), pub = b.published();
    const compacts = new Set(Object.keys(store.statics || {}));
    Object.values((poses && poses.lives) || {}).forEach((l) => l.forEach((x) => compacts.add(x[1])));
    Object.values((poses && poses.compact) || {}).forEach((c) => compacts.add(c));
    // the roster rows' own descriptors (assemble takes a row's of the same type over the pose's)
    JSON.stringify(store.records).replace(/"compactDescriptor":"([A-Za-z0-9+/=]+)"/g, (m, c) => { compacts.add(c); return m; });
    const aimFile = path.join(S.CFG, 'data/playback/aim-' + b.id + '.js'), aims = fs.existsSync(aimFile) ? S.dataFile(aimFile) : null;
    for (const order of Object.keys(ORDERS)) {
      const v = await V.load(reader, Array.from(compacts), { battle: b.id, client: pub && pub.clientVersion, sources: ORDERS[order] });
      for (const [c, ref] of Object.entries(store.statics || {})) {
        if (!ref || ref.error) continue;
        let mine; try { mine = v.statics(c); } catch (e) { mine = { error: e.message }; }
        const d = S.differences(mine, ref, { tolerance: 0, limit: 3 }); count(order, 'statics', !d.length, d, c);
      }
      for (const [c, ref] of Object.entries((aims && aims.inputs) || {})) {
        if (ref.reason) continue;
        let mine; try { mine = v.gunInputs(c); } catch (e) { mine = { error: e.message }; }
        const d = S.differences(mine, ref, { tolerance: 0, limit: 3 }); count(order, 'gunInputs', !d.length, d, c);
      }
      const resources = new Set(); Object.values(store.statics || {}).forEach((s) => ((s && s.parts) || []).forEach((p) => p.resource && resources.add(p.resource)));
      for (const r of resources) {
        let ref; try { ref = M.modelDocument(M.modelRef(r, pub ? pub.clientVersion : '')); } catch (e) { continue; }
        let mine; try { mine = v.model(r)[1]; } catch (e) { mine = { error: e.message }; }
        const d = S.differences(mine.error ? mine : round6(mine), mine.error ? ref : round6(ref), { tolerance: 0, limit: 3 }); count(order, 'models', !d.length, d, r);
      }
      if (!pub) continue;
      const built = A.assemble(JSON.parse(JSON.stringify(store.records)), { id: b.id, stream: store.stream, poses,
        client: order === 'both, ext not applied' ? Object.assign({}, v.client, { shooter: (c) => v.client.shooter(c, {}) }) : v.client }).battle;
      const mineHits = (built.hits || []).filter((h) => !h.liveOnly), pubHits = (pub.hits || []).filter((h) => !h.liveOnly);
      pubHits.forEach((p, i) => {
        if (p.shooterFrom !== 'replay' || !p.attacker) return;
        const h = mineHits[i] || {};
        const mine = { block: h.attacker ? pick(h.attacker) : { why: h.shellStatus || h.shooterWhy }, availableShells: h.availableShells, shellCandidates: h.shellCandidates };
        const ref = { block: blockOf(p.attacker), availableShells: pubShells(p, 'availableShells'), shellCandidates: pubShells(p, 'shellCandidates') };
        const d = S.differences(mine, ref, { tolerance: 0, limit: 3 }); count(order, 'shooter', !d.length, d, (ref.block.type || '?') + ' ' + b.id);
      });
    }
  }
  for (const order of Object.keys(ORDERS)) {
    console.log('source ' + order + ': ' + Object.entries(tally[order] || {}).map(([k, x]) => k + ' ' + x[0] + ' of ' + x[1]).join(', '));
  }
  Object.keys(kinds).forEach((k) => {
    console.log('  ' + k + ' differ by: ' + Object.entries(kinds[k]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0] + ' ' + x[1]).join(', '));
    (examples[k] || []).forEach((e) => console.log('    ' + e));
  });
})().catch((e) => { console.error(e); process.exit(1); });
