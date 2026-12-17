// Parity of web/battle/records.js (BACKLOG 131, part A, 17.12.2026) with the mod's Python: each battle's .wotreplay decoded
// by web/playback/decoder.js and turned into records by the page's port, against the records and poses the Python stored
// (stores.cjs). Read only. The client-dependent names are not given (replay_records.Names: none known), so the fields they
// fill are counted apart; the gun-mechanics table is checked against telemetry.py.
//   node tests/parity/records.cjs [battles] [--show N]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), child = require('child_process');
const S = require('./stores.cjs');
const D = require('../../web/playback/decoder.js');
const PB = require('../../web/playback/battle.js');
const R = require('../../web/battle/records.js');

const args = process.argv.slice(2);
const limit = +(args.find((a, i) => /^\d+$/.test(a) && args[i - 1] !== '--show') || 0);
const show = args.includes('--show') ? +args[args.indexOf('--show') + 1] : 3;
const withNames = args.includes('--names');
D.setInflate((b) => new Uint8Array(zlib.inflateSync(b)));
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));

// The fields a Names of the running client fills (replay_records.ClientNames); left out by the default one.
const NAME_FIELDS = new Set(['attackReason', 'damageCode', 'extra', 'extraType', 'notification', 'device', 'deviceType',
  'critsDecoded', 'modeName', 'damaged', 'destroyed', 'damagedTypes', 'destroyedTypes', 'added', 'removed', 'addedTypes',
  'flagNames', 'name', 'siegeState', 'gunState']);
function nameField(diff) { return diff.split(':')[0].split('/').some((p) => NAME_FIELDS.has(p)); }

function mechanicTable() {   // telemetry.GUN_MECHANIC_STATE as JSON, from the Python itself
  const code = 'import json,sys; sys.path.insert(0,"mod"); from local_armor_inspector.telemetry import GUN_MECHANIC_STATE as G; ' +
    'print(json.dumps(dict((k,[list(e[:3])+[list(e[3]) if e[3] else None, e[4]] for e in v]) for k,v in G.items()), sort_keys=True))';
  try { return JSON.parse(child.execFileSync('python', ['-c', code], { cwd: path.join(__dirname, '../..'), encoding: 'utf8' })); }
  catch (e) { return null; }
}

function defsFiles() {
  const dir = path.join(S.CFG, 'data/playback');
  // newest first: one client version (the replay header's) had several definitions files as the client's packages changed
  return fs.readdirSync(dir).filter((f) => /^defs-.*\.js$/.test(f)).map((f) => ({ name: f.slice(0, -3), value: S.dataFile(path.join(dir, f)),
    made: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.made - a.made);
}
function undecoded(defs, stream) {   // a wrong client's definitions leave events undecoded
  let n = 0;
  try { new D.Decoder(defs.schemaObject || (defs.schemaObject = new D.Schema(defs.schema)), { skip: new Map(R.LEAN_TYPES), skipProperties: R.LEAN_PROPERTIES })
    .decode(stream, (ev) => { if (ev.ev === 'undecoded' || ev.ev === 'component_undecoded' || (ev.note && /no \.def|beyond/.test(ev.note))) n++; }); }
  catch (e) { return Infinity; }
  return n;
}

// segmentDistance one or two units of the last place apart: the client's Python 2.7 squares with the C library's pow()
// (msvcr), not always the correctly rounded x * x (JS, CPython 3 differs from both)
function ulpOnly(diff) {
  const m = /^\/segmentDistance: ([-\d.e+]+) \| ([-\d.e+]+)$/.exec(diff);
  return !!m && Math.abs(+m[1] - +m[2]) <= 2 * Number.EPSILON * Math.abs(+m[2]);
}
const f32 = (t) => { const u = Buffer.from(t, 'base64'); return Array.from(new Float32Array(u.buffer, u.byteOffset, u.length / 4)); };
// The poses against the store's: equal up to the store's stream end (its copy ended at lastClock; the final file goes on)
function posesDiff(mine, theirs, last) {
  const out = [], END = last - 1e-4;   // the packets of the last clock may be cut in the copy
  ['format', 'playerVehicleId', 'serverTimeAtStart'].forEach((k) => { if (mine[k] !== theirs[k]) out.push(k + ': ' + mine[k] + ' | ' + theirs[k]); });
  function series(name, width, codes) {
    const a = new Map(mine[name].map((r) => [r[0], r])), b = new Map(theirs[name].map((r) => [r[0], r]));
    b.forEach((rb, vid) => {
      const ra = a.get(vid);
      if (!ra) { out.push(name + '/' + vid + ': absent'); return; }
      const ta = f32(ra[1]), tb = f32(rb[1]), va = codes ? ra[2] : f32(ra[2]), vb = codes ? rb[2] : f32(rb[2]);
      for (let i = 0; i < tb.length; i++) if (ta[i] !== tb[i]) { out.push(name + '/' + vid + ' time ' + i + ': ' + ta[i] + ' | ' + tb[i]); return; }
      for (let i = 0; i < vb.length; i++) if (va[i] !== vb[i]) { out.push(name + '/' + vid + ' value ' + i + ': ' + va[i] + ' | ' + vb[i]); return; }
      if (ta.length > tb.length && ta[tb.length] <= END) out.push(name + '/' + vid + ': more samples before the stream end (' + ta[tb.length] + ')');
    });
    a.forEach((ra, vid) => { if (!b.has(vid) && f32(ra[1])[0] <= END) out.push(name + '/' + vid + ': only mine, from ' + f32(ra[1])[0]); });
  }
  series('positions', 6, false); series('guns', 1, true);
  ['ownYaw', 'ownPitch'].forEach((k) => {
    const ta = f32(mine[k][0]), tb = f32(theirs[k][0]), va = f32(mine[k][1]), vb = f32(theirs[k][1]);
    for (let i = 0; i < tb.length; i++) if (ta[i] !== tb[i] || va[i] !== vb[i]) { out.push(k + ' ' + i); break; }
    if (ta.length > tb.length && ta[tb.length] <= END) out.push(k + ': more samples before the stream end');
  });
  const lb = new Map(theirs.lives), la = new Map(mine.lives);
  lb.forEach((lives, vid) => { const l = la.get(vid) || [];
    lives.forEach((x, i) => { if (!l[i] || l[i][0] !== x[0] || (l[i][1] !== x[1] && !(i === lives.length - 1 && l.length > i + 1))) out.push('lives/' + vid + '/' + i + ': ' + JSON.stringify(l[i]) + ' | ' + JSON.stringify(x)); });
    l.slice(lives.length).forEach((x) => { if (x[0] <= END) out.push('lives/' + vid + ': mine more before the end ' + JSON.stringify(x)); }); });
  la.forEach((l, vid) => { if (!lb.has(vid) && l[0][0] <= END) out.push('lives/' + vid + ': only mine ' + JSON.stringify(l[0])); });
  const cb = new Map(theirs.compact), ca = new Map(mine.compact);
  cb.forEach((c, vid) => { if (ca.get(vid) !== c) { const l = la.get(vid) || []; if (!(l.length && l[l.length - 1][1] === ca.get(vid) && l[l.length - 1][0] > END)) out.push('compact/' + vid + ': ' + ca.get(vid) + ' | ' + c); } });
  return out;
}

// A store of a build before 1.51 (13.12.2026, BACKLOG 173) has no replayAim.shotUpdates: made by an older build
function olderBuild(diff, store) {
  return /^\/replayAim\/shotUpdates: .* \| absent$/.test(diff) && +(store.records[0].recorderVersion || 0) < 1.51;
}
// --names: the client-dependent names answered from the stored records themselves (what ClientNames answered then), to
// check that the port asks for them in the same places; the answers a store does not show are unknown (null)
function learnedNames(records) {
  const n = new R.Names(), A = new Map();
  const put = (k, v) => { if (v !== undefined && v !== null && !A.has(k)) A.set(k, v); };
  const extra = (vid, i, name, type) => { const k = 'x' + vid + ',' + i, o = A.get(k) || [null, null];
    if (name !== undefined && name !== null) o[0] = name; if (type !== undefined && type !== null) o[1] = type; A.set(k, o); };
  const siege = new Set(), mech = new Map();
  records.forEach((r) => {
    if (r.attackReason !== undefined) put('cATTACK_REASONS,' + r.attackReasonId, r.attackReason);
    if (r.event === 'damageInfo') { put('cDAMAGE_INFO_CODES,' + r.damageIndex, r.damageCode); extra(r.vehicleId, r.extraIndex, r.extra, r.extraType); }
    if (r.event === 'fireInfo') { put('cFIRE_NOTIFICATION_CODES,' + r.notificationIndex, r.notification); extra(r.vehicleId, r.deviceExtraIndex, r.device, r.deviceType); }
    if (r.event === 'extraHit') extra(r.vehicleId, r.extraIndex, r.extra, r.extraType);
    if (r.event === 'damagedDevices') ['damaged', 'destroyed'].forEach((f) => (r[f + 'Idx'] || []).forEach((i, j) => extra(r.vehicleId, i, (r[f] || [])[j], (r[f + 'Types'] || [])[j])));
    if (r.event === 'publicState') { (r.addedIdx || []).forEach((i, j) => extra(r.vehicleId, i, (r.added || [])[j], (r.addedTypes || [])[j]));
      (r.removedIdx || []).forEach((i, j) => extra(r.vehicleId, i, (r.removed || [])[j], null)); }
    if (r.event === 'hitDirection') put('m' + r.crits, r.critsDecoded);
    if (r.event === 'shotResults') r.results.forEach((x) => put('f' + x.hitFlags, x.flagNames));
    if (r.event === 'ammoBay') put('a' + r.mode, r.modeName);
    if (r.type === 'roster') r.vehicles.forEach((v) => { if (v.type) put('s' + v.type, v.name); });
    if (r.event === 'tracer') { if (r.siegeState !== undefined) siege.add(r.shooterId);
      if (!mech.has(r.shooterId)) mech.set(r.shooterId, new Set()); Object.keys(r.gunState || {}).forEach((k) => mech.get(r.shooterId).add(k)); }
  });
  const ask = (k) => A.has(k) ? A.get(k) : null;
  n.constant = (t, i) => ask('c' + t + ',' + i);
  n.extra = (v, i) => ask('x' + v + ',' + i) || [null, null];
  n.hitFlags = (f) => ask('f' + f);
  n.critMask = (m) => ask('m' + m);
  n.ammoBayMode = (m) => ask('a' + m);
  n.shortName = (t) => ask('s' + t);
  n.siegeMode = (v) => siege.has(v);
  n.mechanics = (v) => mech.get(v) || new Set();
  return n;
}

function keyed(records) {
  const out = new Map(), ord = {};
  records.forEach((r) => {
    let k = r.type + ':' + (r.id !== undefined && r.type !== 'battle' ? r.id : '');
    if (r.type === 'roster' || r.type === 'destruction' || r.type === 'battle') { ord[r.type] = (ord[r.type] || 0) + 1; k = r.type + '#' + ord[r.type]; }
    out.set(k, r);
  });
  return out;
}

(async function main() {
  const table = mechanicTable();
  const mine = JSON.parse(JSON.stringify(R.GUN_MECHANIC_STATE));
  console.log('gun mechanics table:', table === null ? 'python not run' : S.differences(mine, table).length ? 'DIFFERS ' + S.differences(mine, table).join('; ') : 'equal to telemetry.py');
  const all = defsFiles(), byVersion = new Map();
  const total = { battles: 0, failed: 0, records: 0, equal: 0, names: 0, ulp: 0, older: 0, differ: 0, missing: 0, extra: 0, afterEnd: 0, poses: 0, posesEqual: 0, namedEqual: 0, namedNames: 0 };
  const kinds = {}, samples = {}, perBattle = [];
  for (const b of S.battles(limit)) {
    total.battles++;
    let store, res, named = null;
    try {
      store = b.store();
      const bytes = new Uint8Array(fs.readFileSync(b.replay));
      const header = R.replayHeader(bytes);
      const stream = await PB.source('wotreplay', bytes, b.id);
      const pb = path.join(S.CFG, 'data/playback', b.id + '.js');
      const version = (header && header.clientVersionFromXml) || '?';
      // the battle's own definitions when its 3D player file names them, else the newest that decodes it with the fewest
      // undecoded events (the input the page will be given; not part of the port)
      let defs = fs.existsSync(pb) ? all.find((d) => d.name === S.dataFile(pb).defs) : null;
      if (!defs) defs = all.map((d, i) => [undecoded(d.value, stream), i, d]).sort((x, y) => x[0] - y[0] || x[1] - y[1])[0][2];
      byVersion.set(version + ' ' + defs.name, (byVersion.get(version + ' ' + defs.name) || 0) + 1);
      const head = store.records.find((r) => r.type === 'battle') || {};
      const options = { session: b.id.split('-').slice(1).join('-'), header,
        clientVersion: head.clientVersion === undefined ? null : head.clientVersion, recorderVersion: head.recorderVersion === undefined ? null : head.recorderVersion };
      res = R.fromStream(defs.value, stream, options);
      if (withNames) named = R.fromStream(defs.value, stream, Object.assign({ names: learnedNames(store.records), poses: false }, options)).records;
    } catch (e) { total.failed++; console.log(b.id, 'FAILED', e && e.stack || e); continue; }
    const theirs = keyed(store.records.map((r) => { const c = Object.assign({}, r); delete c.replayAimEstimate; return c; }));
    const ours = keyed(JSON.parse(JSON.stringify(res.records)));
    const row = { id: b.id, records: theirs.size, equal: 0, names: 0, ulp: 0, older: 0, differ: 0, missing: 0, extra: 0, afterEnd: 0, lastClock: store.stream.lastClock, fightEnd: store.stream.fightEnd };
    theirs.forEach((t, k) => {
      total.records++;
      const m = ours.get(k);
      if (!m) { row.missing++; total.missing++; (kinds['missing ' + t.type + ':' + (t.event || '')] = (kinds['missing ' + t.type + ':' + (t.event || '')] || 0) + 1); return; }
      const d = S.differences(m, t, { tolerance: 0, limit: 50 });
      if (!d.length) { row.equal++; total.equal++; return; }
      if (d.every(nameField)) { row.names++; total.names++; return; }
      if (d.every((x) => nameField(x) || ulpOnly(x))) { row.ulp++; total.ulp++; return; }
      if (d.every((x) => nameField(x) || ulpOnly(x) || olderBuild(x, store))) { row.older++; total.older++; return; }
      row.differ++; total.differ++;
      const kind = t.type + ':' + (t.event || '') + ' ' + d.filter((x) => !nameField(x)).map((x) => x.split(':')[0].replace(/\/\d+/g, '/#')).slice(0, 3).join(' ');
      kinds[kind] = (kinds[kind] || 0) + 1;
      (samples[kind] = samples[kind] || []).length < show && samples[kind].push(b.id + ' ' + k + ' (t ' + ((t.gameTime || 0) - (store.records[0].replayServerTimeAtStart || 0)).toFixed(2) + ' s): ' + d.filter((x) => !nameField(x)).slice(0, 4).join(' ; '));
    });
    if (named) {   // the same records with the learned names: equal, or differing only in a name field
      const ourNamed = keyed(JSON.parse(JSON.stringify(named)));
      theirs.forEach((t, k) => { const m = ourNamed.get(k); if (!m) return;
        const d = S.differences(m, t, { tolerance: 0, limit: 50 }).filter((x) => !ulpOnly(x) && !olderBuild(x, store));
        if (!d.length) total.namedEqual++; else if (d.every(nameField)) { total.namedNames++;
          const kk = 'with learned names: ' + d.map((x) => x.split(':')[0].replace(/\/\d+/g, '/#')).slice(0, 2).join(' '); kinds[kk] = (kinds[kk] || 0) + 1;
          (samples[kk] = samples[kk] || []).length < show && samples[kk].push(b.id + ' ' + k + ': ' + d.slice(0, 3).join(' ; ')); } });
    }
    const start = res.records[0].replayServerTimeAtStart || 0;
    ours.forEach((m, k) => { if (theirs.has(k)) return;
      // the store was made from the in-battle stream copy (its 'stream' block): what came after its last clock is the final file's
      if (m.gameTime !== undefined && m.gameTime - start >= store.stream.lastClock - 1e-4) { row.afterEnd++; total.afterEnd++; return; }
      { row.extra++; total.extra++; const kk = 'extra ' + m.type + ':' + (m.event || ''); kinds[kk] = (kinds[kk] || 0) + 1;
      (samples[kk] = samples[kk] || []).length < show && samples[kk].push(b.id + ' ' + k + ' t ' + ((m.gameTime || 0) - (res.records[0].replayServerTimeAtStart || 0)).toFixed(2) + ' (store lastClock ' + store.stream.lastClock.toFixed(2) + ')'); } });
    total.poses++;
    const pd = posesDiff(res.poses, store.poses, store.stream.lastClock);
    if (!pd.length) total.posesEqual++; else { const kk = 'poses'; kinds[kk] = (kinds[kk] || 0) + 1; (samples[kk] = samples[kk] || []).length < show && samples[kk].push(b.id + ': ' + pd.slice(0, 4).join(' ; ')); }
    row.poses = pd.length ? 'differ' : 'equal';
    perBattle.push(row);
    if (row.differ || row.missing || row.extra || row.afterEnd || pd.length) console.log(b.id, JSON.stringify(row));
  }
  console.log('\nkinds of difference:'); Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a]).forEach((k) => {
    console.log('  ' + kinds[k] + '  ' + k); (samples[k] || []).forEach((s) => console.log('      ' + s)); });
  console.log('\ndefinitions used:', JSON.stringify(Array.from(byVersion)));
  console.log(JSON.stringify(total));
  console.log('RECORDS EQUAL: ' + total.equal + ' of ' + total.records + ' (+' + total.names + ' equal but for the client-dependent names, +' + total.ulp +
    ' but for a last-place segmentDistance, +' + total.older + ' but for shotUpdates a pre-1.51 store lacks); poses equal up to the stored stream end in ' +
    total.posesEqual + ' of ' + total.poses + ' battles');
  if (withNames) console.log('WITH THE NAMES LEARNED FROM THE STORE: ' + total.namedEqual + ' of ' + total.records + ' records equal (all differences counted but the two above); ' +
    total.namedNames + ' differ in a name field');
})();
