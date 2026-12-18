// The stored battle's hit points placed again from its kept effect inputs (18.12.2026, BACKLOG 189, audit item 5): the
// owner's real replays, read only. A battle built and placed with half its vehicle files, stored (a structured clone, as
// IndexedDB keeps it), then refreshed with all of them (PlaybackBattle.effects on effectInputs) must equal the battle built
// again and placed with all of them (the earlier way: a whole decode). Prints decodes and the comparison per replay.
//   node tests/parity/refresh.cjs [replays, default 3]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), v8 = require('v8');
const S = require('./stores.cjs');
const D = require('../../web/playback/decoder.js');
const PB = require('../../web/playback/battle.js');
const R = require('../../web/battle/records.js');
const RF = require('../../web/playback/replay-files.js');
const PV = require('../../web/playback/vehicle-files.js');
const reader = require('./reader.cjs')();
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(b)))));
const PL = path.join(S.CFG, 'data/playback'), REPLAYS = path.join(S.CFG, '../../../replays');
const defs = fs.readdirSync(PL).filter((f) => /^defs-[0-9a-f]{8}\.js$/.test(f)).map((f) => ({ name: f.slice(0, -3), value: S.dataFile(path.join(PL, f)) }));
let n = 0; const orig = D.Decoder.prototype.decode;
D.Decoder.prototype.decode = function () { n++; return orig.apply(this, arguments); };
const big = (k, v) => typeof v === 'bigint' ? v.toString() + 'n' : v;
const files = S.dataFile(path.join(S.CFG, 'data/replay-files.js')).files;
const want = +(process.argv[2] || 3);
(async () => {
  const client = await reader.text('version.xml');
  let bad = 0;
  for (const f of [files[0], files[Math.floor(files.length / 2)], files[files.length - 1]].slice(0, want)) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(REPLAYS, f.file)));
    const head = R.replayHeader(bytes), stream = await PB.source('wotreplay', bytes, 'f-x');
    const info = { id: 'f-x', record: {}, roster: RF.rosterOf(head), boxes: {} };
    const made = PB.buildFitting(defs, info, stream), battle = made.built.battle, def = made.fit.value;
    const configs = {};
    battle.vehicles.forEach((v) => PB.lives(v).forEach((c) => { if (c.compDescr) configs[c.key || c.type] = c.compDescr; }));
    const keys = Object.keys(configs), got = await PV.read(reader, keys.map((k) => configs[k]), { client });
    const all = {};
    keys.forEach((k) => { const d = got[configs[k]]; if (d && !d.error) all[k] = d; });
    const half = {}; Object.keys(all).slice(0, Math.floor(Object.keys(all).length / 2)).forEach((k) => { half[k] = all[k]; });
    PB.effects(made.built.collector, battle, def, info, half);
    const kept = v8.deserialize(v8.serialize({ battle, inputs: PB.effectInputs(made.built.collector, def), lacked: PB.lacked(battle, half) }));
    n = 0;
    PB.effects(kept.inputs, kept.battle, { stickers: kept.inputs.kinds }, info, all);
    const refreshDecodes = n;
    n = 0;
    const again = PB.build(def, info, stream); PB.effects(again.collector, again.battle, def, info, all);
    const rebuildDecodes = n;
    const same = JSON.stringify(kept.battle, big) === JSON.stringify(again.battle, big);
    if (!same) bad++;
    console.log(f.file.slice(0, 40), 'vehicle files', Object.keys(all).length + '/' + keys.length, 'lacked after half', kept.lacked.length,
      '| hits placed', again.battle.hits.length, '| refresh decodes', refreshDecodes, 'rebuild decodes', rebuildDecodes, '| same', same);
  }
  reader.close();
  if (bad) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
