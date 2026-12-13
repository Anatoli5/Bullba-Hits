// 12.12-13.12 (BACKLOG 142, outputs/onslaught-points-2026-12-12.md): Onslaught's points of interest in the replay player.
// The user: "we draw the base, and the rest is not needed? The maps must carry these circles too"; 13.12: the kinds told by
// the game's own icons, not colours; what the record holds of the points over time - a capture (progress, by which team),
// a recharge (dimmed, seconds left) - and who used the action and where it struck, drawn where recorded.
// The data (battle.js): each point an EmptyEntity (place) with a PoiComponent (type, radius, status, progress, invader);
// a vehicle's CaptureControl 'poiCaptureControl<point>'; an artillery strike an ApplicationPoint entity (raw create blob:
// vehicle, equipment, launch); the team's PoiTeamInfoComponent.onPoiEquipmentUsed (TeamInfo method 3, raw).
// (1) synthetic events: points, states, uses, the state at a time; (2) playback.js stepPoints on stand-ins: the arc, the
// dimming, the seconds, the strike's circle; (3) his battles (local fixture): Cliff 10.12 - four points, one capture, one
// strike; Poland 11.12 22:01 - four captures, three strikes and a radar.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web', 'playback');
const PB = require(path.join(WEB, 'battle.js')), DEC = require(path.join(WEB, 'decoder.js'));
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok ' + name + '\n'); }
const hex = (bytes) => Buffer.from(bytes).toString('hex');
function blob(vehicle, equipment, launch) {   // an ApplicationPoint create blob: count, then index + value
  const b = Buffer.alloc(16); b[0] = 3; b[1] = 0; b.writeInt32LE(vehicle, 2); b[6] = 1; b.writeInt32LE(equipment, 7); b[11] = 2; b.writeFloatLE(launch, 12);
  return hex(b);
}

ok('the points join their create place and their component, by kind then id; a point with no place is left out', () => {
  const c = new PB.Collector();
  c.feed({ ev: 'component', t: 0, owner: 7, component: 'PoiComponent', state: { type: 2, radius: 10, progress: 0, invader: 0, status: { statusID: 1 } } });
  c.feed({ ev: 'entity_create', t: 0, entity: 'EmptyEntity', id: 7, pos: [0, 186.0934, 42.6904], dir: [-2.6053, -1.17, 0] });
  c.feed({ ev: 'entity_create', t: 0, entity: 'EmptyEntity', id: 5, pos: [0, 323.251, -1.313], dir: [7.994, -1.17, 0] });
  c.feed({ ev: 'component', t: 0, owner: 5, component: 'PoiComponent', state: { type: 1, radius: 25 } });
  c.feed({ ev: 'component', t: 0, owner: 9, component: 'PoiComponent', state: { type: 1, radius: 20 } });   // no create: no place
  c.feed({ ev: 'entity_create', t: 0, entity: 'EmptyEntity', id: 11, pos: [0, 1, 2], dir: [3, 0, 0] });      // no component: not a point
  assert.deepStrictEqual(PB.poiPoints(c), [[5, 1, 25, 323.251, -1.313, 7.994], [7, 2, 10, 186.093, 42.69, -2.605]]);
  assert.strictEqual(PB.POI_KINDS[1], 'artillery'); assert.strictEqual(PB.POI_KINDS[2], 'recon');
});

ok('states: status, progress and the capturer (invader, else CaptureControl) a row each; ends on the replay clock', () => {
  const c = new PB.Collector();
  c.feed({ ev: 'server_time_at_start', t: 0, serverTime: 1000 });
  c.feed({ ev: 'component', t: 0, owner: 5, component: 'PoiComponent', state: { type: 1, radius: 25, progress: 0, invader: 0, status: { statusID: 1, startTime: -1, endTime: -1 } } });
  c.feed({ ev: 'component_property', t: 90, owner: 5, component: 'PoiComponent', name: 'status', value: { statusID: 2, startTime: 1090, endTime: 1105 } });
  c.feed({ ev: 'component', t: 90, owner: 42, cid: 77, component: 'CaptureControl', label: 'poiCaptureControl5', state: {} });
  c.feed({ ev: 'component_property', t: 91, owner: 5, component: 'PoiComponent', name: 'progress', value: 6.6 });
  c.feed({ ev: 'component_property', t: 92, owner: 5, component: 'PoiComponent', name: 'invader', value: 43 });
  c.feed({ ev: 'component_property', t: 105, owner: 5, component: 'PoiComponent', name: 'status', value: { statusID: 3, startTime: 1105, endTime: 1195 } });
  c.feed({ ev: 'component_removed', t: 105, owner: 42, cid: 77, component: 'CaptureControl' });
  const S = PB.poiStates(c);
  assert.deepStrictEqual(S.map((r) => [r[0], r[2], r[3], r[4], r[5]]),
    [[0, 1, 0, 0, -1], [90, 2, 0, 0, 105], [90, 2, 0, 42, 105], [91, 2, 6.6, 42, 105], [92, 2, 6.6, 43, 105], [105, 3, 6.6, 43, 195], [105, 3, 6.6, 43, 195]]);
  assert.strictEqual(PB.poiStateAt(S, 5, 100)[3], 6.6); assert.strictEqual(PB.poiStateAt(S, 5, 150)[2], 3); assert.strictEqual(PB.poiStateAt(S, 6, 150), null);
});

ok('uses: an ApplicationPoint is a strike with its place and user; a team notice without one is a radar, place unknown', () => {
  const c = new PB.Collector();
  c.feed({ ev: 'entity_create', t: 150, entity: 'entityType48', id: 99, pos: [0, -6.34, 7.72], dir: [-0.82, 0, 0], raw: blob(1941342, 9401, 53250.5) });
  c.feed({ ev: 'entity_create', t: 151, entity: 'entityType48', id: 98, pos: [0, 1, 2], dir: [3, 0, 0], raw: blob(77, 9513, 1) });   // a role skill: not a point's action
  c.feed({ ev: 'method', t: 150.1, entity: 'TeamInfo', id: 3, methodId: 3, raw: 'ffffffff' + 'b924' });   // the same strike's team notice
  c.feed({ ev: 'method', t: 210, entity: 'TeamInfo', id: 3, methodId: 3, raw: hex([0x14, 0x7c, 0x43, 0x20, 0xba, 0x24]) });   // a radar by 541293588
  assert.deepStrictEqual(PB.poiUses(c), [[150, 1, 1941342, -6.34, 7.72, -0.82], [210, 2, 0x20437c14, null, null, null]]);
  assert.deepStrictEqual(PB.poiApplication('0011'), {});
  assert.deepStrictEqual(PB.POI_ACTION[1], { delay: 3, radius: 25 });
});

// playback.js stepPoints on stand-ins of its three.js objects and DOM marks
const SRC = fs.readFileSync(path.join(WEB, 'playback.js'), 'utf8');
function cut(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', at);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(at, i + 1);
}
ok('stepPoints: the arc grows with the progress in the capturer\'s colour, a recharge dims and counts, a strike lands', () => {
  const mesh = () => ({ visible: false, material: { opacity: 0.9, color: { hex: null, setHex(h) { this.hex = h; } } }, geometry: { range: null, setDrawRange(a, b) { this.range = b; } } });
  const mark = () => ({ box: { style: {} }, ring: { style: {} }, secs: { textContent: '' } });
  const p = { id: 5, ring: mesh(), arc: mesh(), arcN: 1536, mark: mark() };
  const k = { t: 150, land: 153, rim: mesh(), fill: [mesh(), mesh()] };
  const box = { PlaybackBattle: PB, TEAM_COLOR: { own: 1, ally: 2, enemy: 3 }, fxById: { 43: { role: 'enemy' } }, POI_RING: 0xe8e8e8, POI_FADE: 1, Math,
    poiDraw: { list: [p], strikes: [k], states: [[0, 5, 1, 0, 0, -1], [90, 5, 2, 0, 0, 105], [92, 5, 2, 50, 43, 105], [105, 5, 3, 100, 43, 195]] } };
  vm.runInNewContext([cut('poiCss'), cut('poiTeamColor'), cut('stepPoints')].join('\n'), box);
  box.stepPoints(91);   // capturing, no progress sent yet: the whole arc faint
  assert.deepStrictEqual([p.arc.visible, p.arc.material.opacity, p.arc.geometry.range], [true, 0.35, 1536]);
  box.stepPoints(93);   // half captured by an enemy vehicle
  assert.deepStrictEqual([p.arc.visible, p.arc.material.color.hex, p.arc.geometry.range, p.arc.material.opacity], [true, 3, 768, 0.9]);
  assert.ok(/conic-gradient\(#000003 180\.0deg/.test(p.mark.ring.style.background), p.mark.ring.style.background);
  box.stepPoints(120);  // recharging: dimmed, 75 s left
  assert.deepStrictEqual([p.arc.visible, p.ring.material.opacity, p.mark.box.style.opacity, p.mark.secs.textContent], [false, 0.3, '0.45', '75 s']);
  box.stepPoints(151);  // the strike aimed: its circle, the fill faint
  assert.deepStrictEqual([k.rim.visible, k.fill[0].visible, k.fill[0].material.opacity], [true, true, 0.12]);
  box.stepPoints(153.5); // landed half a second ago: filled, fading
  assert.ok(k.fill[0].visible && Math.abs(k.fill[0].material.opacity - 0.275) < 1e-9);
  box.stepPoints(155);  // gone
  assert.deepStrictEqual([k.rim.visible, k.fill[0].visible], [false, false]);
});

const FIX = path.join(__dirname, 'fixtures-local', 'onslaught-points-2026-12-12');
const CLIFF = 'bh_20261210_2114_france-F10_AMX_50B_18_cliff.wotreplay', POLAND = 'bh_20261211_2201_ussr-R148_Object_430_U_99_poland.wotreplay';
if (!fs.existsSync(path.join(FIX, CLIFF))) { process.stdout.write('SKIP the user\'s battles: no local fixture\n# ' + passed + ' passed\n'); process.exit(0); }
function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
const defs = data(path.join(FIX, 'defs-5a09df5c.js'));
async function collect(name) {
  const stream = await PB.source('wotreplay', new Uint8Array(fs.readFileSync(path.join(FIX, name))), 'f-' + name);
  const c = new PB.Collector();
  DEC.setInflate((b) => new Uint8Array(zlib.inflateSync(b)));
  new DEC.Decoder(new DEC.Schema(defs.schema), { skip: new Map([[0x36, 0]]) }).decode(stream, (ev) => c.feed(ev));
  return c;
}
function summary(c) {   // captures (capturing -> recharging), recharge lengths, uses [kind, placed]
  const S = PB.poiStates(c), last = {}, caps = [], cools = [];
  S.forEach((r) => { if (r[2] === 3 && last[r[1]] === 2) { caps.push(r[1]); cools.push(Math.round(r[5] - r[0])); } last[r[1]] = r[2]; });
  return { caps: caps.length, cools, uses: PB.poiUses(c).map((u) => [u[1], u[3] != null, u[2] > 0]) };
}

(async () => {
  const cliff = await collect(CLIFF);
  ok('the Cliff battle of 10.12: the four points of the map\'s file, one artillery capture, 90 s recharge, its strike', () => {
    const pts = PB.poiPoints(cliff).map((p) => [p[1], p[2], Math.round(p[3] * 10) / 10, Math.round(p[5] * 10) / 10]);
    // the map's own file, spaces/18_cliff/space.bin UDOS PointOfInterestUDO (type, radius, x, z), client 2.4.2.0
    assert.deepStrictEqual(pts.sort(), [[1, 20, -241.3, -13.7], [1, 25, 323.3, 8], [2, 10, -439.2, -23.4], [2, 10, 186.1, -2.6]]);
    assert.deepStrictEqual(summary(cliff), { caps: 1, cools: [90], uses: [[1, true, true]] });
    const u = PB.poiUses(cliff)[0];
    assert.deepStrictEqual([u[0], u[2], Math.round(u[3]), Math.round(u[5])], [150.825, 1941342, -6, -1]);
  });
  const poland = await collect(POLAND);
  ok('the Poland battle of 11.12 22:01: four captures (recharge 75, 90, 90, 90 s), three strikes with their place, one radar by a named vehicle', () => {
    const s = summary(poland);
    assert.strictEqual(s.caps, 4);
    assert.deepStrictEqual(s.cools.slice().sort(), [75, 90, 90, 90]);
    assert.deepStrictEqual(s.uses, [[1, true, true], [2, false, true], [1, true, true], [1, true, true]]);
  });
  process.stdout.write('# ' + passed + ' passed\n');
})().catch((e) => { process.stdout.write('FAIL ' + (e.stack || e) + '\n'); process.exit(1); });
