// Parity of web/battle/aim-other.js with the mod's replay_aim_other.py (BACKLOG 131, part C, 17.12.2026): every other
// vehicle's tracer of the stored records, its 'replayAimEstimate' taken off and estimated again in JavaScript, compared
// with the block the Python stored. The guns come from the files the mod writes (aim-other.js gunInputs): the battle's
// data/playback/aim-<id>.js, else the configuration's vehicle file with its type's ttx file.
//   node tests/parity/aim-other.cjs [battles] [--show N] [--same-client: a vehicle / ttx file only of the battle's client]
'use strict';
const fs = require('fs'), path = require('path');
const S = require('./stores.cjs');
const A = require('../../web/battle/aim-other.js');
const PB = require('../../web/playback/battle.js');
const args = process.argv.slice(2), limit = Number(args.find((a) => /^\d+$/.test(a))) || 0;
const show = args.includes('--show') ? Number(args[args.indexOf('--show') + 1]) || 10 : 0;
const sameClient = args.includes('--same-client');
const DATA = path.join(S.CFG, 'data');
const cache = new Map();
function read(file) {
  if (!cache.has(file)) cache.set(file, fs.existsSync(file) ? S.dataFile(file) : null);
  return cache.get(file);
}
function filesOf(battleId, types, client) {   // compact -> {aims, vehicle, ttx}
  const aimFile = read(path.join(DATA, 'playback', 'aim-' + battleId + '.js'));
  const aims = aimFile && aimFile.format === 1 ? aimFile.inputs : null;
  return function (compact) {
    const type = types.get(compact), out = { aims: aims, client: client };
    if (!type) return out;
    const id = type.replace(':', '-');
    const variant = read(path.join(DATA, 'playback', 'vehicles', PB.variantKey(type, compact) + '.js'));
    const own = read(path.join(DATA, 'vehicles', id + '.js'));
    out.vehicle = variant && variant.compactDescriptor === compact ? variant : own && own.compactDescriptor === compact ? own : null;
    out.ttx = read(path.join(DATA, 'ttx', id + '.js'));
    out.type = type;
    return out;
  };
}

const total = { tracers: 0, equal: 0, exact: 0, theirs: 0, mine: 0, byFrom: {}, unequal: {}, inputs: { aim: 0, built: 0, none: 0 },
  missing: {}, cross: { compared: 0, equal: 0, diffs: [] } };
const shown = [];
const battles = S.battles(limit);
for (const b of battles) {
  const st = b.store(), records = JSON.parse(JSON.stringify(st.records)), expected = new Map();
  records.forEach((r) => { if (r.replayAimEstimate) { expected.set(r, r.replayAimEstimate); delete r.replayAimEstimate; } });
  const types = new Map();
  records.forEach((r) => { if (r.type === 'roster') (r.vehicles || []).forEach((v) => { if (v && v.compactDescriptor && v.type) types.set(v.compactDescriptor, v.type); }); });
  const live = records.find((r) => r.clientVersion) || {};
  const files = filesOf(b.id, types, sameClient ? live.clientVersion : null), from = new Map();
  const inputs = function (compact) {
    const f = files(compact);
    try {
      const g = A.gunInputs(compact, f);
      from.set(compact, g.from); total.inputs[g.from === 'aim' ? 'aim' : 'built'] += 1;
      // the builder against the mod's own dict, where the battle's aim file has it
      if (g.from === 'aim' && f.vehicle && f.ttx) {
        let built = null; try { built = A.gunInputs(compact, { vehicle: f.vehicle, ttx: f.ttx }); } catch (e) { built = { error: e.message }; }
        if (built) { delete built.from; const own = Object.assign({}, g); delete own.from;
          const d = S.differences(built, own, { tolerance: 0 }); total.cross.compared += 1; if (!d.length) total.cross.equal += 1; else total.cross.diffs.push(f.type + ' ' + d.slice(0, 3).join('; ')); }
      }
      delete g.from;
      return g;
    } catch (e) {
      from.set(compact, 'none'); total.inputs.none += 1;
      const why = f.type ? e.message : 'no roster type of this descriptor';
      total.missing[why] = (total.missing[why] || 0) + 1;
      throw e;
    }
  };
  const report = A.attach(records, inputs, st.poses);
  const lives = new Map((st.poses.lives || []).map((e) => [e[0], e[1]]));
  const compactOf = (r) => { const l = lives.get(r.shooterId) || [[0, (st.poses.compact.find((c) => c[0] === r.shooterId) || [])[1]]];
    const t = r.gameTime - st.poses.serverTimeAtStart; let c = l[0][1]; l.forEach((x) => { if (t >= x[0] - 1e-6) c = x[1]; }); return c; };
  records.forEach((r) => {
    const theirs = expected.get(r), mine = r.replayAimEstimate;
    if (!theirs && !mine) return;
    total.tracers += 1; if (theirs) total.theirs += 1; if (mine) total.mine += 1;
    const src = from.get(compactOf(r)) || 'not asked';
    const bucket = total.byFrom[src] || (total.byFrom[src] = { tracers: 0, equal: 0 });
    bucket.tracers += 1;
    const d = S.differences(mine, theirs, { limit: 4 });
    if (!d.length) { total.equal += 1; bucket.equal += 1; if (!S.differences(mine, theirs, { tolerance: 0 }).length) total.exact += 1; return; }
    const kind = (theirs && (theirs.circle ? 'circle' : theirs.reasonKey)) + ' -> ' + (mine && (mine.circle ? 'circle' : mine.reasonKey)) + ' [' + src + ']';
    total.unequal[kind] = (total.unequal[kind] || 0) + 1;
    if (shown.length < show) shown.push(b.id + ' ' + r.id + ' ' + kind + '\n    ' + d.join('\n    '));
  });
  if (show) console.log(b.id, JSON.stringify(report));
}
shown.forEach((s) => console.log(s));
console.log(JSON.stringify(Object.assign({}, total, { cross: { compared: total.cross.compared, equal: total.cross.equal, diffs: total.cross.diffs.slice(0, 5) } }), null, 1));
console.log('battles ' + battles.length + ': ' + total.equal + ' of ' + total.tracers + ' tracer blocks equal to the Python (' + total.exact + ' bit for bit)');
