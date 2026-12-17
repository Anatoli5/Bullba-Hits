// 17.12: the replay decoder of the page on the case of the user's battle of 16.12.2026 00:50 (the same bytes as
// tests/test_replay_components.py): the own vehicle's component lists its 35 ids in two runs - the type base is still 51.
// And a shell that ends on a ShotsReceiver (a map object with that component) ends its tracer: the record of records.js.
'use strict';
const assert = require('assert');
const D = global.ReplayDecoder = require('../web/playback/decoder.js');
const R = require('../web/battle/records.js');
const PB = require('../web/playback/battle.js');

function stream(hex) {
  const p = Buffer.from(hex.replace(/ /g, ''), 'hex'), h = Buffer.alloc(12);
  h.writeUInt32LE(p.length, 0); h.writeUInt32LE(0x32, 4);
  return new Uint8Array(Buffer.concat([h, p]));
}
const schema = { base: 53, comp: (n) => n === 'OwnVehicle' ? { members: 34 } : null };
for (const hex of ['6200000003700364023300008f059782030084ff07b6010000803f0000803f0101fb6f00000100000000',
  '620000000188018402330000a582030084ff07c0010000803f0000803f0101fb6f00000100000000']) {
  assert.strictEqual(D.calibrateBase(stream(hex), schema), 51);
}

const tracer = { t: 1, ev: 'method', entity: 'Avatar', id: 1, name: 'showTracer', args: { shooterID: 7, shotID: 99n, isRicochet: false,
  effectsIndex: 1, refStartPoint: [0, 0, 0], velocity: [100, 0, 0], gravity: 9.8, maxShotDist: 700, shellTypeIdx: 0, shellCaliber: 20,
  gunIndex: 0, gunInstallationIndex: 0, shellCompDescr: 0 } };
const receive = { t: 1.5, ev: 'component_method', owner: 5, component: 'ShotsReceiver', name: 'receiveShot', args: { hitPoint: [30, 0, 40],
  hitDir: [0.6, 0, 0.8], speed: 224, normal: [0, 1, 0], shotID: 99n, matKind: 117n, damagedDestructibles: [] } };
const seen = [];
const self = { tracers: new Map([['99', { id: 's1', shooterId: 7, own: false, origin: [0, 0, 0] }]]), event: (type, kind, t, v) => seen.push([type, kind, t, v]), count: () => {} };
self.endpoint = R.Converter.prototype.endpoint;
R.Converter.prototype.componentMethod.call(self, receive, 1.5);
assert.deepStrictEqual(seen, [['shot', 'explosion', 1.5, { shotId: '99', tracerId: 's1', shooterId: 7, own: false, position: [30, 0, 40],
  segmentDistance: 50, direction: [0.6, 0, 0.8], speed: 224, matKind: 117, damagedDestructibles: [], receiver: 5 }]]);

const c = new PB.Collector();
c.feed(tracer); c.feed(receive);
assert.deepStrictEqual(Array.from(c.ends.values()), [[1.5, [30, 0, 40], []]]);
console.log('component base and receiver impacts: ok');
