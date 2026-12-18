// The map's files read from the game's packages in node (18.12.2026, the user's case: 29_el_hallouf took 41.4 s in Edge):
// the reader's calls and bytes of one cold collection (nothing held) with the reads grouped and the warm walk (the pages'
// way) against one read a request (no grouping, no warm walk), and the digest of both sets - they must be the same.
// Node gives calls and bytes, not the browser's price of a call.
//   node tests/parity/map_read.cjs [arena = 29_el_hallouf] [--game <folder>]
'use strict';
const crypto = require('crypto'), path = require('path');
const args = process.argv.slice(2), gameAt = args.indexOf('--game');
const arena = args.find((a, i) => !a.startsWith('--') && i !== gameAt + 1) || '29_el_hallouf';
const base = require('./reader.cjs')(gameAt >= 0 ? args[gameAt + 1] : undefined);
const MR = require(path.join(__dirname, '../../web/playback/map-raw.js'));

function digest(set) {
  const h = crypto.createHash('sha256'), m = Object.assign({}, set.manifest);
  delete m.made;
  h.update(JSON.stringify(m));
  Object.keys(set.bytes).sort().forEach((k) => { h.update(k); h.update(set.bytes[k]); });
  h.update(JSON.stringify(Object.keys(set.deps).sort().map((k) => [k, set.deps[k]])));
  return h.digest('hex');
}
async function run(grouped) {
  const C = { calls: 0, bytes: 0 };
  const reader = Object.assign({}, base, { read: async (p, o, l) => { const b = await base.read(p, o, l); C.calls++; C.bytes += b.length; return b; } });
  const packs = new MR.Packs(reader);
  if (!grouped) { packs.p.gap = -1; packs.p.lanes = 1; packs.p.ahead = 0; }
  const t = Date.now();
  await packs.p.index();
  const dir = { calls: C.calls, MB: +(C.bytes / 1e6).toFixed(1) };
  const set = await MR.collect(reader, arena, { packs, warm: grouped });
  const io = set.report.io;
  return { way: grouped ? 'grouped + warm walk' : 'a read a request', ms: Date.now() - t, directories: dir,
    members: { calls: io.memberCalls, MB: +(io.memberBytes / 1e6).toFixed(1), requests: io.requests, keptHits: io.cacheHits },
    logical: set.report.counts, digest: digest(set) };
}
(async () => {
  const a = await run(false), b = await run(true);
  [a, b].forEach((r) => console.log(JSON.stringify(r)));
  console.log(a.digest === b.digest ? 'the same set' : 'DIFFERENT SETS');
  base.close();
  if (a.digest !== b.digest) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
