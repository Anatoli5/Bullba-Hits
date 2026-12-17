// Parity of web/battle/assemble.js (BACKLOG 131 part D, 17.12.2026) over the stored battles (stores.cjs).
//   node tests/parity/assemble.cjs [limit] [--python <folder>]
// 1. The port: assemble(store().records) with no live record against the Python's same steps with no live record
//    (replay_battle.build(records, None) + roster.lives + crit_tie.attach_crits + damage_log, written per battle as
//    <id>.json into the folder by work/js-port/D/py_ref.py). The number: battles and hits equal out of how many.
// 2. Against published(): the battle as published was assembled WITH the live record and the client's code. Each field
//    (a hit's key, a shot's key, a battle key) falls in one group: equal; from the live record only; needs the client's
//    code. The ids the live record gave are mapped first (they are the live record's, counted in their group).
'use strict';
const fs = require('fs'), path = require('path');
const S = require('./stores.cjs');
const A = require('../../web/battle/assemble.js');
const args = process.argv.slice(2), limit = Number(args.find((a) => /^\d+$/.test(a))) || 0;
const pyAt = args.indexOf('--python'), PY = pyAt >= 0 ? args[pyAt + 1] : path.join(__dirname, '../../work/js-port/D/py');

// The groups of part 2, by the field's mechanism (exporter.py / replay_battle.py, read 17.12.2026).
const HIT_LIVE = new Set(['id', 'receivedAt', 'warnings', 'replayAbsent', 'source', 'points', 'traceCandidates', 'rangeAtImpact',
  'attackerPositionAtImpact', 'aim', 'target', 'writeFailures', 'droppedRecords', 'liveOnly', 'liveGameTime', 'synthetic']);
const HIT_CLIENT = new Set(['attacker', 'availableShells', 'shellCandidates', 'availableShellsRef', 'shellCandidatesRef', 'shellStatus',
  'shellsFrom', 'shooterFrom', 'shooterWhy']);
// the own shot's snapshot (telemetry.ShotTelemetry.tracer: the command link and its timing) and the shooter's state read in game
const SHOT_LIVE = new Set(['id', 'receivedAt', 'aimAtTracer', 'motion', 'possibleCommandId', 'siegeState', 'gunState', 'tracerId',
  'liveOnly', 'liveGameTime', 'commandId', 'association', 'commandCandidates', 'previousShotGameTime', 'serverVectorAge', 'sinceLastShot']);
const TOP_CLIENT = new Set(['ownBuilds', 'sharedDefinitions', 'sharedDefinitionsFormat', 'staticTableFormat', 'pitchTableFormat', 'armorTableFormat']);
const TOP_SKIP = new Set(['hits', 'shotEvents']);

function shotList(battle) { return (battle.shotEvents || []).filter((s) => ['tracer', 'stop', 'explosion'].includes(s.event) && !s.liveOnly); }
function hitList(battle) { return (battle.hits || []).filter((h) => !h.liveOnly); }
function same(a, b) { return S.differences(a, b, { tolerance: 1e-9, limit: 1 }).length === 0; }
// My ids -> the published ones, by order (both are the replay's records in its order): hits, shots, crit record ids.
function idMap(mine, pub, store) {
  const map = new Map();
  hitList(mine).forEach((h, i) => { const p = hitList(pub)[i]; if (p) map.set(h.id, p.id); });
  shotList(mine).forEach((s, i) => { const p = shotList(pub)[i]; if (p) map.set(s.id, p.id); });
  return map;
}
function remap(value, map) {
  if (typeof value === 'string') {
    if (map.has(value)) return map.get(value);
    const m = /^([a-z]+):(.*)$/.exec(value); if (m && map.has(m[2])) return m[1] + ':' + map.get(m[2]);
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => remap(v, map));
  if (value && typeof value === 'object') { const o = {}; for (const k of Object.keys(value)) o[k] = remap(value[k], map); return o; }
  return value;
}

const port = { battles: 0, equal: 0, hits: 0, hitsEqual: 0, fields: 0, fieldsEqual: 0, samples: [] };
const groups = { equal: 0, live: 0, client: 0, py27order: 0, other: 0 }, byKey = {}, otherSamples = [];
function count(group, key, sample) {
  groups[group]++; byKey[group + ' ' + key] = (byKey[group + ' ' + key] || 0) + 1;
  if (group === 'other' && otherSamples.length < 40) otherSamples.push(sample);
}
const pubHits = { total: 0, equalButLiveAndClient: 0 };
let crashes = 0;

for (const b of S.battles(limit)) {
  let store, mine;
  try {
    store = b.store();
    mine = A.assemble(JSON.parse(JSON.stringify(store.records)), { id: b.id, stream: store.stream }).battle;
  } catch (error) { crashes++; console.log(b.id, 'EXCEPTION', error.stack); continue; }
  // ---- 1. the port against the Python with no live record ----
  const file = path.join(PY, b.id + '.json');
  if (fs.existsSync(file)) {
    const py = JSON.parse(fs.readFileSync(file, 'utf8'));
    port.battles++;
    const d = S.differences(mine, py, { tolerance: 1e-9, limit: 5 });
    if (!d.length) port.equal++; else if (port.samples.length < 20) port.samples.push(b.id + ' ' + d.join(' ; '));
    py.hits.forEach((h, i) => { port.hits++; if (same(mine.hits[i], h)) port.hitsEqual++; });
    new Set(Object.keys(mine).concat(Object.keys(py))).forEach((k) => { port.fields++; if (same(mine[k], py[k])) port.fieldsEqual++; });
  }
  // ---- 2. against the published battle (live record + client code) ----
  const pub = b.published();
  if (!pub) continue;
  // the scenes the first build stored, by the published ids -> mine (part B makes them in the page)
  const scenes = { hits: {}, report: store.scenes && store.scenes.report };
  hitList(pub).forEach((h, i) => { const s = store.scenes && store.scenes.hits[String(h.id)]; const m = hitList(mine)[i]; if (s && m) scenes.hits[m.id] = s; });
  const withScenes = A.assemble(JSON.parse(JSON.stringify(store.records)),
    { id: b.id, stream: store.stream, poses: A.posesFromStore(store.poses), scenes }).battle;
  const map = idMap(withScenes, pub, store);
  // crit record ids: replay 'c<n>' -> mine 'rc<n>'; the published took the live twin's id (its own numbering)
  const mapped = remap(withScenes, map);
  // crit records the replay lacks, published from the live record (replay_battle.build LIVE_ONLY): they move ties and the log
  const liveCrits = Object.keys((pub.replay || {}).livePublished || {}).some((k) => k.startsWith('crit:') || k === 'hit');
  const ph = hitList(pub), mh = hitList(mapped);
  ph.forEach((p, i) => {
    const h = mh[i] || {}; pubHits.total++;
    let onlyLiveClient = true;
    new Set(Object.keys(p).concat(Object.keys(h))).forEach((k) => {
      if (k === 'crits' || k === 'replayScene') {
        // crit item 'event' is the crit record's id: the live record's numbering - compared without it
        const strip = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (kk, vv) => (kk === 'event' && k === 'crits' ? undefined : vv)));
        const sceneIdentity = new Set(['name', 'level', 'class', 'role', 'nation', 'groupTags']);
        if (k === 'replayScene' && p[k] && h[k]) {
          const pt = Object.assign({}, p[k].target), ht = Object.assign({}, h[k].target);
          sceneIdentity.forEach((f) => { delete pt[f]; delete ht[f]; });
          if (same(Object.assign({}, p[k], { target: pt }), Object.assign({}, h[k], { target: ht }))) {
            count('equal', k);
            if (!same(p[k], h[k])) count('client', 'replayScene.target identity');
          } else { onlyLiveClient = false; count('other', k, b.id + ' ' + p.id + ' ' + k + ' ' + S.differences(h[k], p[k], { limit: 3 }).join(' ; ')); }
          return;
        }
        if (same(strip(h[k]), strip(p[k]))) { count('equal', k); if (!same(h[k], p[k])) count('live', 'crits ids'); }
        else if (liveCrits) { onlyLiveClient = false; count('live', 'crits moved by live-only crit records'); }
        else { onlyLiveClient = false; count('other', k, b.id + ' ' + p.id + ' ' + k + ' ' + S.differences(strip(h[k]), strip(p[k]), { limit: 3 }).join(' ; ')); }
        return;
      }
      if (same(h[k], p[k])) { count('equal', k); return; }
      if (HIT_LIVE.has(k)) count('live', k);
      else if (HIT_CLIENT.has(k)) count('client', k);
      else { onlyLiveClient = false; count('other', k, b.id + ' ' + p.id + ' ' + k + ' ' + S.differences(h[k], p[k], { limit: 3 }).join(' ; ')); }
    });
    if (onlyLiveClient) pubHits.equalButLiveAndClient++;
  });
  const ps = shotList(pub), ms = shotList(mapped);
  ps.forEach((p, i) => {
    const s = ms[i] || {};
    new Set(Object.keys(p).concat(Object.keys(s))).forEach((k) => {
      if (k === 'replayAim' && p[k] && s[k]) {   // its receipt times and comparison are the live record's
        const plain = (v) => JSON.parse(JSON.stringify(v, (kk, vv) => (kk === 'receivedAt' || kk === 'comparison' ? undefined : vv)));
        if (same(plain(s[k]), plain(p[k]))) { count('equal', 'shot.' + k); if (!same(s[k], p[k])) count('live', 'shot.replayAim receipt/comparison'); return; }
      }
      if (same(s[k], p[k])) count('equal', 'shot.' + k);
      else if (SHOT_LIVE.has(k)) count('live', 'shot.' + k);
      else count('other', 'shot.' + k, b.id + ' ' + p.id + ' ' + k + ' ' + S.differences(s[k], p[k], { limit: 3 }).join(' ; '));
    });
  });
  const liveShots = (pub.shotEvents || []).length - ps.length;   // command, gunAfterShot, live-only records: whole records
  groups.live += liveShots; byKey['live shot records (command, gunAfterShot, live-only)'] = (byKey['live shot records (command, gunAfterShot, live-only)'] || 0) + liveShots;
  new Set(Object.keys(pub).concat(Object.keys(mapped))).forEach((k) => {
    if (TOP_SKIP.has(k)) return;
    const a = mapped[k], p = pub[k];
    if (same(a, p)) { count('equal', 'battle.' + k); return; }
    if (TOP_CLIENT.has(k)) { count('client', 'battle.' + k); return; }
    if (k === 'replay' || k === 'warnings') { count('live', 'battle.' + k); return; }
    // the damage log's ids are the crit records' (the live twin's numbering) and its receipt times the live record's
    if (k === 'damageEvents' || k === 'damageCheck') {
      const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (kk, vv) => (['id', 'collision', 'receivedAt', 'hitId'].includes(kk) ? undefined : vv)));
      if (same(plain(a), plain(p))) { count('equal', 'battle.' + k); count('live', 'battle.' + k + ' ids/receivedAt'); return; }
      // damageCheck.rows: the first CHECK_ROWS mismatches in the vehicles' dict order - Python 2.7's hash order in game
      if (k === 'damageCheck' && a && p && same(Object.assign({}, a, { rows: 0 }), Object.assign({}, p, { rows: 0 }))) {
        const key = (r) => JSON.stringify([r.vehicleId, r.from, r.to, r.lost, r.logged, r.at]);
        const mine = new Set(a.rows.map(key)), full = a.mismatched <= 60;
        count(full && p.rows.every((r) => mine.has(key(r))) ? 'equal' : 'py27order', 'battle.damageCheck rows in Python 2.7 dict order');
        return;
      }
    }
    if (liveCrits && ['critStats', 'damageEvents', 'damageCheck'].includes(k)) { count('live', 'battle.' + k + ' moved by live-only crit records'); return; }
    // the header: the live one in the published battle (replay_battle.build: base = live if live else header)
    if (!(k in pub) || !(k in mapped) || ['recorderVersion', 'clientVersion', 'motionPeriod', 'startedAt', 'mode', 'map', 'type', 'schema'].includes(k)) { count('live', 'battle.' + k); return; }
    count('other', 'battle.' + k, b.id + ' battle.' + k + ' ' + S.differences(a, p, { limit: 4 }).join(' ; '));
  });
}

console.log('PORT (JS vs Python, no live record): battles equal', port.equal, 'of', port.battles, '| hits equal', port.hitsEqual, 'of', port.hits,
  '| battle fields equal', port.fieldsEqual, 'of', port.fields, '| exceptions', crashes);
port.samples.forEach((s) => console.log('  ', s));
console.log('PUBLISHED: fields equal', groups.equal, '| live record only', groups.live, '| need the client', groups.client, '| damageCheck rows in Py2.7 dict order (counts equal)', groups.py27order, '| other', groups.other,
  '| hits whose every difference is live or client', pubHits.equalButLiveAndClient, 'of', pubHits.total);
Object.keys(byKey).filter((k) => !k.startsWith('equal')).sort().forEach((k) => console.log('  ', k, byKey[k]));
otherSamples.forEach((s) => console.log('  OTHER', s));
