// The map's files read again for nothing (17.12.2026, the user's case): outside the game he opened a battle in Replays
// (the line "Reading the map from the game files: the objects and plants (N / 190)"), then turned Surroundings on - the
// same line ran again over all 190 and every resource was read from the packages once more, though the builder's
// products of almost all of them were already in this browser's IndexedDB. In the game the mod leaves those out
// (map_raw.Resources: held, covered, References); web/playback/map-raw.js now does the same:
//  - a second collection with the digest of the first build's product keys reads no resource byte and lists them held;
//  - the references found in a resource (a plant's textures) come from the kept deps, not from its bytes;
//  - a use the page does not hold reads the resource after all; `whole` holds nothing back.
// Synthetic packages (a fake of map-raw.js Packs); a real map is measured in node over the game folder, not here.
'use strict';
const assert = require('assert');
const MR = require('../web/playback/map-raw.js');
require('../web/playback/mapbuild.js'); require('../web/playback/mapbuild9.js');
const MB = globalThis.MapBuild;

const FILES = {
  'content/o/a.havok': new Uint8Array(1000).fill(1),
  'content/t/tree.srt': new Uint8Array(Buffer.from('head\0leaf_AM.dds\0bark_AM.dds\0billboard_AM.dds\0tail', 'latin1')),
  'content/t/leaf_am.dds': new Uint8Array(3000).fill(2),
  'content/t/bark_am.dds': new Uint8Array(2000).fill(3),
  'scripts/destructibles.xml': new Uint8Array(500).fill(4),
  'vegetation/bushes.xml': new Uint8Array(400).fill(5)
};
function packs() {
  let crc = 100;
  const crcs = {};
  Object.keys(FILES).forEach((k) => { crcs[k] = crc++; });
  return {
    count: { 'members read': 0, 'bytes read from packages': 0 },
    async find(p) { const low = p.toLowerCase(), b = FILES[low]; return b ? { pkg: 'x.pkg', low, lho: 0, method: 0, csize: b.length, usize: b.length, crc: crcs[low] } : null; },
    async read(e, start, length) {
      start = start || 0;
      const b = FILES[e.low].subarray(start, length == null ? undefined : start + length);
      this.count['members read']++; this.count['bytes read from packages'] += b.length;
      return b;
    }
  };
}
async function collect(o) {
  const pk = packs(), R = new MR.Resources(pk, new MR.Parts(), o.whole, o.held, o.resv, o.deps);
  await MR.collectResources(R, [[null, 'content/o/a.havok']], ['content/t/tree.srt'], () => {});
  return { R, pk, res: Array.from(R.entries.values()).filter(Boolean) };
}

(async function () {
  // the first opening: nothing held, everything read
  const a = await collect({});
  assert.strictEqual(a.res.length, 6, 'havok, plant, its two textures, destructibles, bushes');
  assert(a.pk.count['bytes read from packages'] > 6000, 'the first collection reads the resources');
  assert(Object.keys(a.R.depsNew).length > 0, 'the plant\'s texture names are kept');

  // what the first build stored (the builder's product keys of its manifest) -> the page's digest, base64 as heldDigest sends it
  const keys = MB.productKeys({ res: a.res });
  const held = Buffer.from(new Uint32Array(keys.map((k) => MB.fnv(k))).buffer).toString('base64');
  assert.strictEqual(MR.fnv('kind|x|1|2|p3'), MB.fnv('kind|x|1|2|p3'), 'the same hash as the builder\'s');

  // Surroundings on: the second collection with the digest and the kept references
  const b = await collect({ held, resv: MB.RESV, deps: a.R.depsNew });
  assert.strictEqual(b.pk.count['bytes read from packages'], 0, 'no resource byte read the second time');
  assert.strictEqual(b.res.length, 6);
  assert(b.res.every((e) => e.held && !e.name && e.sourceSize > 0), 'every resource listed held, none copied');
  assert.deepStrictEqual(b.res.map((e) => [e.path, e.crc]), a.res.map((e) => [e.path, e.crc]), 'the same paths and crcs: the builder\'s keys');
  assert.strictEqual(b.R.count.held, 6); assert.strictEqual(b.R.count.resources, 0);
  assert.strictEqual(Object.keys(b.R.depsNew).length, 0, 'nothing found again');

  // without the kept references the plant is read to find its textures, but still listed held
  const c = await collect({ held, resv: MB.RESV });
  assert.strictEqual(c.pk.count['bytes read from packages'], FILES['content/t/tree.srt'].length, 'only the plant read, for its references');
  assert(c.res.every((e) => e.held));

  // a product the page does not hold: that resource read (the leaf texture's products dropped from the digest)
  const part = keys.filter((k) => k.indexOf('content/t/leaf_am.dds') < 0);
  const d = await collect({ held: new Set(part.map((k) => MB.fnv(k))), resv: MB.RESV, deps: a.R.depsNew });
  assert.deepStrictEqual(d.res.filter((e) => !e.held).map((e) => e.path), ['content/t/leaf_am.dds']);

  // a later use the page does not hold reads a held resource after all (map_raw.Resources.add)
  const e1 = await d.R.add('content/o/a.havok', false, ['not held']);
  assert(!e1.held && e1.name === 'res:content/o/a.havok', 'read when a use is not covered');

  // `whole` (the second asking after heldMissing): nothing held back
  const w = await collect({ whole: true, held, resv: MB.RESV, deps: a.R.depsNew });
  assert(w.res.every((e) => !e.held && e.name), 'whole: everything read');
  // 21.12 (BACKLOG 225, Westwall and Murovanka copied twice): a texture read for the rock shader, which reads its bytes,
  // stays read when a model uses it as its colour too, though the page holds that product
  const f = await collect({ held, resv: MB.RESV, deps: a.R.depsNew }), rock = await f.R.add('content/t/bark_am.dds', 256);
  const leaf = keys.filter((k) => /^tex\|content\/t\/bark/.test(k));
  assert.strictEqual(await f.R.add('content/t/bark_am.dds', 512, leaf), rock);
  assert(!rock.held && f.R.entries.get('content/t/bark_am.dds') === rock, 'copied for one use, not held back by the next');

  // what the build needed after all, alone: the entries and bytes put into the set there (map-raw.js more)
  const set = { manifest: { res: b.res.map((e) => Object.assign({}, e)) }, bytes: {} }, pk = packs();
  await MR.more(pk, set, ['content/t/bark_am.dds']);
  assert.strictEqual(pk.count['bytes read from packages'], 2000 + 148, 'one resource read (its header first)');
  const got = set.manifest.res.filter((e) => !e.held);
  assert.deepStrictEqual(got.map((e) => e.path), ['content/t/bark_am.dds']); assert.strictEqual(set.bytes[got[0].name].length, 2000);
  await assert.rejects(MR.more(pk, set, ['content/none.dds']), /not a resource/);
  // the builder's side: every held resource none of whose products is here is named at once; its bytes are then there
  const raw = new MB.Raw(), has = new Map(keys.filter((k) => !/a\.havok|bark_am/.test(k)).map((k) => [k, 1])); raw.manifest = { res: b.res };
  let need = null; try { raw.res('content/t/bark_am.dds'); } catch (x) { need = x.heldMissing; }
  assert.strictEqual(need, 'content/t/bark_am.dds');
  assert.deepStrictEqual(MB.lacking(raw, has, need).sort(), ['content/o/a.havok', 'content/t/bark_am.dds']);
  raw.extend(set.manifest, [need]); Object.assign(raw.bytes, set.bytes);
  assert.strictEqual(raw.res(need).length, 2000);
  console.log('ok test_map_raw_held');
})().catch((e) => { console.error(e); process.exit(1); });
