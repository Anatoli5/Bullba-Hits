// A destroyed vehicle stays a wreck where it died, and its team tile says destroyed, to the battle's end (29.11.2026, the
// user in the replay viewer on 1.44: "destroyed vehicles at some moment simply vanish; a teammate killed nearby, who had
// not driven anywhere, turned into not spotted - the corpse was stolen"; docs/DEFECTS.md D-134). Checked on four of his
// battles (tests/fixtures-local/wreck-stays-2026-11-29, skipped when absent), each built by web/playback/battle.js from
// its .wotreplay as the page builds it, then played by the page's own functions cut out of web/playback/playback.js by
// name (poseVehicles, showLife, poseInto, rowHp, tileState) over stubbed three.js objects - first forward at 10 frames a
// second, then once more in a scrambled order of moments (seeking back and forth).
//   Safe Haven 23.11 18:02 - ally Bat.-Chatillon 155 58 (537658976): crew knocked out at 753.1 s with 490 HP left, in
//     sight, standing still; its wreck vanished when its entity left (819.3 s) and came back ALIVE at 824.1 s (the
//     wreck's create packet carries health 490).
//   Steppes 25.11 22:55 - ally Leopard 120 Verbessert (539001473): drowned out of sight at 274.5 s with full HP; drawn
//     as a live tank from 325.1 s, its tile 'minimap' after 559.6 s; four more allies killed out of sight whose wrecks
//     came into view later and vanished again.
//   Murovanka 27.11 01:25 - enemy DBV-152 (538201010): killed in sight at the moment its entity was created again
//     (127.325 s), its wreck dropped at 273.7 s (the death's float time against the sight's rounded start).
//   Mannerheim Line 28.11 18:39 (his newest full battle) - four allies killed out of sight, their wrecks seen later and
//     then gone.
// What the replay knows, read apart from the page's path: a death = the first of a health of 0 or less, isCrewActive 0
// and the arena list's isAlive 0; a vehicle's 3D place = its position packets and its create packets' place.
// RED on 1.44; green once the fix lands.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web', 'playback');
const FIX = path.join(__dirname, 'fixtures-local', 'wreck-stays-2026-11-29');
const BATTLES = [
  ['bh_20261123_1802_china-Ch38_WZ113G_FT_127_japort.wotreplay', 'defs-56b4b1d7'],
  ['bh_20261125_2255_usa-A191_Ares_90_C_35_steppes.wotreplay', 'defs-a43ec0dd'],
  ['bh_20261127_0125_germany-G198_Kampfpanzer_67_11_murovanka.wotreplay', 'defs-a43ec0dd'],
  ['bh_20261128_1839_ussr-R90_IS_4M_38_mannerheim_line.wotreplay', 'defs-a43ec0dd']];
// the user's own cases: each must be among the vehicles checked (a death the replay records)
const HIS = { 537658976: 'Safe Haven Bat.-Chatillon', 539001473: 'Steppes Leopard 120', 538201010: 'Murovanka DBV-152' };
const PB = require(path.join(WEB, 'battle.js')), DEC = require(path.join(WEB, 'decoder.js'));
PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
const SRC = fs.readFileSync(path.join(WEB, 'playback.js'), 'utf8');

function data(file) { let out; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ArmorInspectorData: { receive: (kv) => { out = kv[1]; } } }); return out; }
function cut(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', at);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(at, i + 1);
}
// the replay's header: the roster the page's battle file names (playback.py), here read from the file itself
function header(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), len = dv.getUint32(8, true);
  return JSON.parse(Buffer.from(bytes.subarray(12, 12 + len)).toString('utf8'));
}
function V3() { return { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, setFromMatrixPosition() { return this; } }; }
function O3() { return { position: V3(), rotation: { x: 0, y: 0, z: 0, copy(e) { this.x = e.x; this.y = e.y; this.z = e.z; } }, visible: false }; }
const T = { Euler: function (x, y, z) { return { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, setFromRotationMatrix() {} }; },
  Matrix4: function () { return { fromArray() {} }; } };
// the page over one built battle: buildVehicles' records without the drawing (one part per span with its life's track)
function page(battle) {
  const box = { PlaybackBattle: PB, T, battle, vehicles: [], fxById: {}, shotView: null, t: 0, tmpEuler: new T.Euler(0, 0, 0), heldM: new T.Matrix4(),
    aimRaw: false, aimOut: [0, 0, 0, 0, 0], drawMarker() {}, poseHalo() {}, Math, Number, Infinity };
  vm.runInNewContext(['search', 'angLerp', 'delayOf', 'angleLead', 'poseInto', 'poseGiven', 'showLife', 'poseVehicles', 'maxHp', 'rowHp', 'tileState'].map(cut).join('\n'), box);
  battle.vehicles.forEach((v) => {
    const rec = { v, role: v.own ? 'own' : 'other', parts: [], part: null, lastHp: null, visible: false, dead: false };
    rec.whole = { pos: v.pos, np: v.np, gun: v.gun, ng: v.ng, hp: v.hp, nh: v.nh };
    ['group', 'turret', 'gun', 'mat', 'md', 'bar', 'tex', 'life', 'track', 'aim'].forEach((k) => Object.defineProperty(rec, k, { get() { return this.part ? this.part[k] : null; } }));
    PB.lives(v).forEach((life) => rec.parts.push({ life, md: { pitch: [0, 1] }, group: O3(), turret: null, gun: null, mat: { userData: { u: { uDead: { value: 0 } } } },
      bar: { visible: true }, tex: {}, track: PB.trackOf(rec.whole, life), rec, aim: null }));
    rec.part = rec.parts[0] || null; box.vehicles.push(rec); box.fxById[v.id] = rec;
  });
  return box;
}
// what the replay knows, apart from battle.js: each vehicle's death and its 3D places (position packets, create packets)
function knowledge(defs, stream) {
  const schema = new DEC.Schema(defs.schema); DEC.setInflate(() => { throw new Error('no inflate'); });
  const death = new Map(), places = new Map(), vehicle = new Set();
  const died = (id, t) => { if (!death.has(id) || t < death.get(id)) death.set(id, t); };
  const place = (id, t, p) => { if (!places.has(id)) places.set(id, []); places.get(id).push([t, p]); };
  new DEC.Decoder(schema, { skip: new Map([[0x36, 0]]) }).decode(stream, (ev) => {
    if (ev.ev === 'position' && vehicle.has(ev.id) && !ev.vehicleId) place(ev.id, ev.t, ev.pos);
    if (ev.entity !== 'Vehicle') return;
    const p = ev.props || {};
    if (ev.ev === 'entity_create') { vehicle.add(ev.id); place(ev.id, ev.t, [ev.pos[1], ev.pos[2], ev.dir[0]]); if (p.health != null && Number(p.health) <= 0) died(ev.id, ev.t); }
    if (ev.ev === 'property' && ((ev.name === 'health' && ev.value <= 0) || (ev.name === 'isCrewActive' && !ev.value))) died(ev.id, ev.t);
  });
  return { death, places };
}

// the rule on made-up vehicles (no fixture needed): killed out of sight with no place of its wreck - not drawn, its tile
// destroyed; a crew lost (the list's isAlive 0, health kept) and the wreck's entity created again with health 490 - still
// destroyed and drawn at its place; the list's isAlive 1 again (a respawn the entity did not show) - alive again
(function synthetic() {
  const f = (rows) => new Float32Array([].concat(...rows));
  const pos = (from, until, x) => { const r = []; for (let i = 0; from + i * 0.1 < until; i++) r.push([from + i * 0.1, x, 0, 10, 0, 0, 0]); return r; };
  const veh = (id, sight, rows, hp, alive) => ({ id, team: 1, type: 't' + id, maxHealth: 1000, sight, np: rows.length, pos: f(rows), ng: 0, gun: f([]),
    nh: hp.length, hp: f(hp), na: alive.length, alive: f(alive), nm: 0, mini: f([]) });
  const unseen = veh(1, [[0, 50]], pos(0, 50, 5), [[0, 1000]], [[0, 1], [80, 0]]);
  const crew = veh(2, [[0, 70], [90, 120]], pos(0, 70, 7).concat(pos(90, 120, 7)), [[0, 490], [90, 490]], [[0, 1], [60, 0]]);
  const back = veh(3, [[0, 120]], pos(0, 120, 9), [[0, 800], [40, 0], [70.5, 800]], [[0, 1], [40, 0], [70, 1]]);
  assert.strictEqual(PB.deathAt(unseen, 100), 80); assert.strictEqual(PB.wreckFrom(unseen, 80, unseen), null);
  assert.strictEqual(PB.hpAt(crew, 100), 0, 'a crew lost: health 490 after the death does not bring it back');
  assert.strictEqual(PB.deathAt(back, 50), 40); assert.strictEqual(PB.deathAt(back, 75), null, 'isAlive 1 again: alive');
  const box = page({ vehicles: [unseen, crew, back] });
  for (let t = 0; t <= 130; t += 0.5) {
    box.t = t; box.poseVehicles(t);
    const [a, c, r] = box.vehicles;
    if (t >= 81) { assert.ok(!a.visible, 'no place of its wreck: not drawn at ' + t); assert.strictEqual(box.tileState(a), 'dead', 'unseen death: destroyed at ' + t); }
    if (t >= 61) { assert.strictEqual(box.tileState(c), 'dead', 'crew lost: destroyed at ' + t); assert.ok(c.visible && c.dead, 'crew lost: a wreck at ' + t); }
    if (t >= 71) assert.notStrictEqual(box.tileState(r), 'dead', 'back to life at ' + t);
  }
})();
if (!fs.existsSync(path.join(FIX, BATTLES[0][0]))) { process.stdout.write('test_wreck_stays: synthetic ok, battles skipped (no local fixture)\n'); process.exit(0); }

(async () => {
  const fails = [], seen = new Set();
  let checked = 0, withPlace = 0;
  for (const [file, defsName] of BATTLES) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(FIX, file))), h = header(bytes), defs = data(path.join(FIX, defsName + '.js'));
    const roster = Object.keys(h.vehicles || {}).map((k) => { const v = h.vehicles[k]; return { id: +k, team: v.team, type: v.vehicleType, player: v.name, maxHealth: v.maxHealth }; });
    const info = { id: 'f-test', roster, record: { map: h.mapName, mapTitle: h.mapDisplayName, playerVehicleId: null } };
    const stream = await PB.source('wotreplay', bytes, info.id);
    const b = PB.build(defs, info, stream).battle, k = knowledge(defs, stream), box = page(b), end = b.meta.end, name = h.mapDisplayName;
    // the arena list's isAlive is read the page's way (battle data); the first of the three sources is the death
    b.vehicles.forEach((v) => { for (let i = 0; i < v.na; i++) if (!v.alive[i * 2 + 1]) { const d = v.alive[i * 2]; if (!k.death.has(v.id) || d < k.death.get(v.id)) k.death.set(v.id, d); break; } });
    const dead = box.vehicles.filter((r) => !r.v.own && k.death.has(r.v.id));
    dead.forEach((r) => seen.add(r.v.id));
    // the latest place the replay has of the wreck at moment x: a place at or after the death (less a tick), at least a
    // draw delay old; null: its wreck's place is not known (never invented)
    const wreckPlace = (r, x, age) => {
      const d = k.death.get(r.v.id), ps = k.places.get(r.v.id) || [];
      let best = null; for (const q of ps) if (q[0] >= d - 0.3 && q[0] <= x - age) best = q; return best;
    };
    const bad = {};
    function check(t) {
      box.t = t; box.poseVehicles(t);
      dead.forEach((r) => {
        const d = k.death.get(r.v.id); if (t < d + 0.15 || bad[r.v.id]) return;
        const state = box.tileState(r), wp = wreckPlace(r, t, 0.25), who = name + ' ' + r.v.id + ' ' + r.v.type + ' (dead at ' + d.toFixed(2) + ' s)';
        if (state !== 'dead') { bad[r.v.id] = who + ': its tile shows \'' + state + '\' at ' + t.toFixed(1) + ' s'; return; }
        if (wp && t >= wp[0] + 0.5) {
          const g = r.group.position, dist = Math.hypot(g.x - wp[1][0], g.y - wp[1][1], g.z - wp[1][2]);
          if (!r.visible) bad[r.v.id] = who + ': wreck not drawn at ' + t.toFixed(1) + ' s (its place known since ' + wp[0].toFixed(2) + ' s)';
          else if (dist > 3) bad[r.v.id] = who + ': wreck drawn ' + dist.toFixed(1) + ' m from its place at ' + t.toFixed(1) + ' s';
          else if (!r.dead) bad[r.v.id] = who + ': drawn with the live look at ' + t.toFixed(1) + ' s';
        } else if (!wreckPlace(r, t, 0) && t >= d + 1 && r.visible) bad[r.v.id] = who + ': drawn at ' + t.toFixed(1) + ' s with no place of its wreck in the replay';
      });
    }
    const n = Math.floor(end * 10);
    for (let i = 0; i <= n; i++) check(i / 10);            // played forward
    let s = 12345; const order = []; for (let i = 0; i <= n; i += 3) order.push(i);
    for (let i = order.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    order.forEach((i) => check(i / 10));                    // seeking back and forth
    dead.forEach((r) => { checked++; if ((k.places.get(r.v.id) || []).some((q) => q[0] >= k.death.get(r.v.id) - 0.3)) withPlace++; });
    Object.values(bad).forEach((x) => fails.push(x));
  }
  Object.keys(HIS).forEach((id) => assert.ok(seen.has(+id), 'his case ' + HIS[id] + ' (' + id + ') is a recorded death'));
  assert.ok(!fails.length, '\n' + fails.length + ' of ' + checked + ' destroyed vehicles (' + withPlace + ' with a known wreck place):\n  ' + fails.join('\n  '));
  process.stdout.write('test_wreck_stays: ok (' + checked + ' destroyed vehicles, ' + withPlace + ' with a known wreck place)\n');
})().catch((e) => { process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(1); });
