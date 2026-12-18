// Decodes per opening of a replay (18.12.2026, BACKLOG 189, audit item 4), the owner's real replays, read only:
//   Replays  before: PlaybackBattle.fittingDefs (every candidate decoded) then build; after: buildFitting (the first
//            candidate built at once); with the fit kept (replay-files.js fitted): one candidate, one decode
//   Hits     BattleBuild.pickDefs trials then BattleRecords.fromStream; with the fit kept: one decode
// and the outputs compared (the battle, the chosen definitions, Hits' records) - they must be the same.
//   node tests/parity/decodes.cjs [replays, default 3: the oldest, a middle and the newest of the list]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = require('path').join(__dirname, '../..');
const D = require(ROOT + '/web/playback/decoder.js');
const PB = require(ROOT + '/web/playback/battle.js');
const R = require(ROOT + '/web/battle/records.js');
const B = require(ROOT + '/web/battle/build.js');
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(b)))));
const CFG = require('./stores.cjs').CFG, REPLAYS = path.join(CFG, '../../../replays');
function dataFile(f) { const t = fs.readFileSync(f, 'utf8'); return JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')))[1]; }
const PL = path.join(CFG, 'data/playback');
function cv(s) { const m = /(\d+(?:\.\d+)+)\s*#\s*(\d+)/.exec(String(s || '')); return m ? m[1] + '#' + m[2] : null; }
const defs = fs.readdirSync(PL).filter((f) => /^defs-[0-9a-f]{8}\.js$/.test(f)).map((f) => ({ name: f.slice(0, -3), made: fs.statSync(path.join(PL, f)).mtimeMs, value: dataFile(path.join(PL, f)) }));
defs.forEach((d) => { d.client = cv(d.value.schema.client); });
let n = 0; const orig = D.Decoder.prototype.decode;
D.Decoder.prototype.decode = function () { n++; return orig.apply(this, arguments); };
const files = dataFile(path.join(CFG, 'data/replay-files.js')).files;
const want = +(process.argv[2] || 3);
// pick replays across client versions: the oldest, a middle, the newest
const pick = [files[files.length - 1], files[Math.floor(files.length / 2)], files[0]].slice(0, want);
(async () => {
  for (const f of pick) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(REPLAYS, f.file)));
    const head = R.replayHeader(bytes), client = cv(head && head.clientVersionFromXml);
    const list = defs.slice().sort((a, b) => b.made - a.made || (a.name < b.name ? -1 : 1)).sort((a, b) => (b.client === client) - (a.client === client)).map((d) => ({ name: d.name, value: d.value }));
    const stream = await PB.source('wotreplay', bytes, 'f-x');
    const info = { id: 'f-x', record: {}, roster: [] };
    n = 0; let t = Date.now();
    const fit = PB.fittingDefs(list, stream); const a = PB.build(fit.value, info, stream);
    const before = n, tb = Date.now() - t;
    n = 0; t = Date.now();
    const z = PB.buildFitting(list, info, stream);
    const after = n, ta = Date.now() - t;
    const same = JSON.stringify(a.battle) === JSON.stringify(z.built.battle) && fit.name === z.fit.name && fit.undecoded === z.fit.undecoded;
    // Hits: pickDefs trials + records decode
    n = 0; const p = B.pickDefs(list, stream); R.fromStream(p.value, stream, { header: head, poses: true }); const hits = n;
    const one = list.filter((d) => d.name === z.fit.name);
    n = 0; const z1 = PB.buildFitting(one, info, stream); const kept = n;
    const same1 = JSON.stringify(z1.built.battle) === JSON.stringify(a.battle);
    n = 0; const rA = R.fromStream(B.pickDefs(list, stream).value, stream, { header: head, poses: true }); n = 0;
    const rB = R.fromStream(B.pickDefs(one, stream).value, stream, { header: head, poses: true }); const hitsKept = n;
    const sameH = JSON.stringify(rA.records) === JSON.stringify(rB.records);
    console.log('  fit kept: Replays decodes', kept, 'same', same1, '| Hits decodes', hitsKept, 'records same', sameH);
    console.log(f.file.slice(0, 40), 'client', client, 'defs', list.length, 'fit', fit.name, 'undecoded', fit.undecoded,
      '| Replays decodes before', before, '(' + tb + ' ms) after', after, '(' + ta + ' ms) same', same, '| Hits decodes', hits);
  }
})().catch((e) => { console.error(e); process.exit(1); });
