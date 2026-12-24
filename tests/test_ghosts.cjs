// The ghosts of the replay viewer (22.12.2026, the user: "can we draw the vehicles that are on the minimap only ... muted, as
// the minimap keeps the last place a vehicle was lit at"): a vehicle the game did not draw, at the place the replay knows.
// (1) battle.js ghostAt / placeState on made-up vehicles: on the minimap now, last known from the minimap or from its last
//     drawn moment, destroyed, never placed, a new life, any order of moments the same, the heading's estimate;
// (2) playback.js poseGhosts / followPoint / hoverStep, cut out by name, over real three.js objects: the ghost is an object of
//     its own (the vehicle's visibility untouched), the settings, the look, the marker's words, the camera's place;
// (3) a recorded battle (tests/fixtures-local/wreck-stays-2026-11-29, skipped when absent): at the record's own moments the
//     ghost stands exactly at the record's place; the share of the enemies' time that was empty and shows a ghost now.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web');
const PB = require(path.join(WEB, 'playback', 'battle.js'));
const SRC = fs.readFileSync(path.join(WEB, 'playback', 'playback.js'), 'utf8');
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok   ' + what); }
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6), D = PB.DELAY.position;
const f32 = (rows) => new Float32Array([].concat(...rows)), N = NaN;

// a made-up vehicle: mini [[t, x, z]], sight [[from, until]], pos [[t, x, y, z, yaw, pitch, roll]], alive [[t, 0|1]]
function veh(o) {
  const pos = o.pos || [], mini = o.mini || [], alive = o.alive || [], hp = o.hp || [];
  return { id: o.id || 1, team: 2, type: 'a:b', maxHealth: 1000, player: 'Nick', configs: o.configs, sight: o.sight || [], np: pos.length, pos: f32(pos), ng: 0, gun: f32([]),
    nh: hp.length, hp: f32(hp), na: alive.length, alive: f32(alive), nm: mini.length, mini: f32(mini) };
}
const drive = (from, until, x0, z0, vx, vz, yaw) => { const r = []; for (let i = 0; from + i * 0.1 <= until + 1e-9; i++) r.push([from + i * 0.1, x0 + vx * i * 0.1, 5, z0 + vz * i * 0.1, yaw, 0, 0]); return r; };
const at = (v, t) => { const g = PB.ghostAt(v, t); return g && Object.assign({}, g); };

// ---- (1) the pure part
ok('on the minimap now: at the record\'s places at their moments, evenly between two neighbours, standing through a silence and moving in its last 2 s', () => {
  const v = veh({ mini: [[10, 0, 0], [12, 20, 0], [30, 20, 40], [32, N, N]] });
  assert.strictEqual(PB.placeState(v, 11), 'minimap');
  let g = at(v, 10); assert.ok(g.state === 'minimap' && g.x === 0 && g.z === 0);
  g = at(v, 11); assert.ok(near(g.x, 10) && g.z === 0, 'half way at half time');
  g = at(v, 12); assert.ok(g.x === 20 && g.z === 0);
  g = at(v, 27.9); assert.ok(g.x === 20 && g.z === 0, 'the list says changes only: it stood');
  g = at(v, 29); assert.ok(near(g.z, 20), 'half of the last 2 s');
  g = at(v, 30); assert.ok(g.x === 20 && g.z === 40);
});
ok('the heading: the direction of travel, the first one also before the first travel; a move of 1.5 m or less keeps it; it turns smoothly', () => {
  const v = veh({ mini: [[10, 0, 0], [12, 20, 0], [14, 20, 1], [16, 20, -30], [18, N, N]] });
  assert.ok(near(at(v, 10).yaw, Math.PI / 2), 'east = 90 deg, known ahead');
  assert.ok(near(at(v, 13.9).yaw, Math.PI / 2), '1 m north: not a travel');
  const y = at(v, 14.5).yaw; assert.ok(y > Math.PI / 2 + 0.1 && y < Math.PI - 0.1, 'turning south: ' + y);
  assert.ok(near(Math.abs(at(v, 15.5).yaw), Math.PI), 'south');
  assert.strictEqual(at(veh({ mini: [[10, 3, 4]] }), 20).yaw, 0, 'never moved, never drawn: 0');
});
ok('last known from the minimap: stands at its last place from the list\'s "not spotted" on, also when it is spotted again elsewhere later', () => {
  const v = veh({ mini: [[10, 0, 0], [12, 20, 0], [14, N, N], [60, 500, 500]] });
  assert.strictEqual(PB.placeState(v, 20), 'none');
  for (const t of [14, 20, 59.9]) { const g = at(v, t); assert.ok(g.state === 'last' && !g.drawn && g.x === 20 && g.z === 0 && g.since === 14, JSON.stringify(g)); }
  assert.ok(at(v, 60).x === 500);
});
ok('last known from its last drawn moment: that place and heading, later than an earlier minimap place', () => {
  const v = veh({ mini: [[2, 7, 7], [9.9, N, N]], sight: [[10, 20]], pos: drive(10, 20, 0, 0, 5, 0, 1.2) });
  assert.strictEqual(at(v, 15), null, 'drawn: no ghost');
  const g = at(v, 30); assert.ok(g.state === 'last' && g.drawn && g.since === 20 && near(g.x, 5 * (10 - D), 0.02) && near(g.yaw, 1.2, 1e-5), JSON.stringify(g));
  assert.ok(at(v, 5).state === 'minimap' && near(at(v, 5).yaw, 1.2, 1e-5), 'before: the minimap\'s place, the heading it is then seen with');
});
ok('out of the 3D world but on the minimap: it goes on from its last drawn place and heading; the list\'s blink between the two is no "last seen"', () => {
  const v = veh({ mini: [[9.9, N, N], [20.1, 50, 0], [22.1, 50, 1], [24.1, 50, 30]], sight: [[10, 20]], pos: drive(10, 20, 0, 0, 5, 0, 1.2) });
  const g = at(v, 20.05); assert.ok(g.state === 'minimap' && g.x >= 5 * (10 - D) - 0.02 && g.x <= 50, JSON.stringify(g));
  assert.ok(near(at(v, 20.1).x, 50, 0.01) && PB.placeState(v, 20.05) === 'minimap');
});
ok('destroyed: none; never placed: none; not in the battle yet: none; a new life: nothing of the life before', () => {
  assert.strictEqual(at(veh({ mini: [[10, 1, 1]], alive: [[0, 1], [15, 0]] }), 16), null);
  assert.ok(at(veh({ mini: [[10, 1, 1]], alive: [[0, 1], [15, 0]] }), 14));
  assert.strictEqual(at(veh({}), 16), null); assert.strictEqual(at(veh({ mini: [[10, 1, 1]] }), 9), null);
  const cfg = (t, newLife) => ({ t, type: 'a:b', key: 'k' + t, compDescr: null, maxHealth: 1000, newLife });
  const v = veh({ configs: [cfg(5, false), cfg(50, true)], mini: [[10, 1, 1], [12, N, N], [70, 9, 9]] });
  assert.strictEqual(at(v, 4), null); assert.ok(at(v, 49).x === 1); assert.strictEqual(at(v, 51), null, 'the new life has no place yet'); assert.ok(at(v, 71).x === 9);
});
ok('any order of moments gives the same: forward, then backwards into one reused object', () => {
  const v = () => veh({ mini: [[2, 7, 7], [4, 9, 20], [9.9, N, N], [20.1, 50, 0], [22, 60, 9], [40, 61, 60], [41, N, N]], sight: [[10, 20]], pos: drive(10, 20, 0, 0, 5, 0, 1.2) });
  const a = v(), b = v(), out = {}, fwd = [];
  for (let i = 0; i <= 500; i++) fwd.push(JSON.stringify(PB.ghostAt(a, i / 10, out)));
  for (let i = 500; i >= 0; i--) assert.strictEqual(JSON.stringify(PB.ghostAt(b, i / 10, out)), fwd[i], 'at ' + i / 10);
});

// ---- (2) the page's part
const T = (() => { const sb = { window: {}, self: {} }; sb.globalThis = sb; vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(WEB, 'vendor', 'three.min.js'), 'utf8'), sb); return sb.THREE || sb.window.THREE || sb.self.THREE; })();
function cut(name) {
  const from = SRC.indexOf('function ' + name + '(');
  assert.ok(from >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', from);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(from, i + 1);
}
const GHOSTS = SRC.slice(SRC.indexOf('  var GHOST_LOOK ='), SRC.indexOf('  // round 5d: the halo uniforms from the vehicles'));
function page(vs) {
  const box = { PlaybackBattle: PB, T, t: 0, vehicles: [], fp: null, layers: { vehicles: new T.Group() }, drawn: [], TEAM_COLOR: { own: 0xe0b44a, ally: 0x58b04a, enemy: 0xc8463c },
    heightAt: (x, z) => 0.1 * z, tmpEuler: new T.Euler(0, 0, 0, 'YXZ'), aimRaw: false, aimOut: [0, 0, 0, 0, 0],
    markerSprite: () => ({ canvas: {}, tex: { dispose() {} }, bar: new T.Sprite() }), drawMarker(r, hp, o) { box.drawn.push(o.words); },
    renderer: { getDrawingBufferSize() {} }, outlineView: { value: null }, OUTLINE_PX: 2, outlinePx: {}, ratioSet: 1, HOVER_MS: 200, drag: null, requestRender() {}, pickVehicle: () => null, outlined: [], outline(r, c) { box.outlined.push([r, c]); },
    shotView: null, hoverPlain: false, sightVehicle: () => null, outlineColor: (role) => role, cssColour: () => '', Math, Number, Infinity, NaN };
  vm.createContext(box);
  vm.runInContext('var hoverAt = null, hoverTile = null, hovered = null, hoverSeen = 0, followSrc = null, followAt = null;\n' + GHOSTS + '\n' +
    ['fmt', 'angLerp', 'delayOf', 'angleLead', 'poseInto', 'rowHp', 'tileState', 'followPoint', 'hoverStep'].map(cut).join('\n') +
    '\nthis.api = { pose: function (x) { t = x; poseGhosts(x); }, on: ghostOn, follow: function (r) { var p = followPoint(r); return { p: p, src: followSrc }; }, over: function (r) { hoverTile = r; hoverStep(1); }, LOOK: GHOST_LOOK };', box);
  vs.forEach((v) => {
    const life = PB.lives(v)[0], geo = new T.BoxGeometry(3, 2, 6), turret = new T.Group(), gun = new T.Group(), bar = new T.Sprite();
    const r = { v, role: 'enemy', visible: false, veiled: false, life, md: { pitch: [0, 1] }, foot: { hx: 1.5, hz: 3 }, track: PB.trackOf(v, life), aim: null };
    r.part = { turret, gun, bar, geo: { hull: geo, turret: geo, gun: geo }, ghost: null }; box.vehicles.push(r);
  });
  return box;
}
const V = () => veh({ mini: [[10, 0, 0], [12, 0, 20], [14, 0, 40], [16, N, N]] });
ok('a ghost is an object of its own on the drawn ground, its materials shared; the vehicle\'s own visibility is untouched', () => {
  const box = page([V(), V()]), api = box.api, [r, q] = box.vehicles;
  api.pose(5); assert.ok(!r.ghost && box.layers.vehicles.children.length === 0, 'none needed: none made');
  api.pose(13); const o = r.ghost;
  assert.ok(o && o.group.visible && r.visible === false && box.layers.vehicles.children.length === 2);
  assert.ok(near(o.group.position.z, 30) && near(o.group.position.y, 3), 'at the place, on the slope: ' + o.group.position.toArray());
  o.group.updateMatrixWorld(true); const nose = new T.Vector3(0, 0, 3).applyMatrix4(o.group.matrixWorld);
  assert.ok(near(nose.y, 0.1 * nose.z, 0.01) && nose.z > 32, 'north along the slope, nose up: ' + nose.toArray());
  const mats = new Set(); [o, q.ghost].forEach((g) => g.group.traverse((m) => { if (m.isMesh) { mats.add(m.material); assert.ok(!m.castShadow && !m.receiveShadow); } }));
  assert.strictEqual(mats.size, 2, 'one depth pass and one colour for both');
  const [depth, colour] = [...mats].sort((a, b) => a.colorWrite - b.colorWrite);
  assert.ok(!depth.colorWrite && depth.depthWrite && depth.transparent && colour.transparent && !colour.depthWrite && colour.opacity === api.LOOK.minimap);
  assert.ok(api.LOOK.minimap >= 2 * api.LOOK.last, 'out of range clearly stronger than last seen');
  api.pose(5); assert.ok(!r.ghost && !o.group.visible, 'back before it was placed: gone');
});
ok('last seen: the weaker look and how long ago, the marker redrawn only when its words change', () => {
  const box = page([V()]), api = box.api, r = box.vehicles[0];
  api.pose(13); api.pose(13.5); assert.deepStrictEqual(box.drawn, ['']);
  [51, 51.3, 51.9, 52].forEach(api.pose); assert.deepStrictEqual(box.drawn, ['', '0:35 ago', '0:36 ago']);
  assert.ok(r.ghost.state === 'last' && r.ghost.mat.opacity === api.LOOK.last && near(r.ghost.group.position.z, 40));
});
ok('drawn, destroyed, the first person\'s own vehicle, a veiled one or its setting off: no ghost', () => {
  const box = page([V()]), api = box.api, r = box.vehicles[0], none = (t, why) => { api.pose(t); assert.ok(!r.ghost, why); }, some = (t) => { api.pose(t); assert.ok(r.ghost); };
  r.visible = true; none(13, 'drawn'); r.visible = false; some(13);
  r.veiled = true; none(13, 'veiled'); r.veiled = false; box.fp = { r }; none(13, 'the eye is in it'); box.fp = null;
  api.on.minimap = false; none(13, 'switched off'); some(20); api.on.minimap = true; api.on.last = false; none(20, 'switched off'); some(13);
  const dead = page([veh({ mini: [[10, 0, 0]], alive: [[0, 1], [12, 0]] })]); dead.api.pose(11); assert.ok(dead.vehicles[0].ghost); dead.api.pose(13); assert.ok(!dead.vehicles[0].ghost);
});
ok('last drawn: its recorded pose at the last drawn moment', () => {
  const box = page([veh({ sight: [[10, 20]], pos: drive(10, 20, 0, 0, 5, 0, 1.2).map((p) => { p[5] = 0.3; return p; }) })]), r = box.vehicles[0];
  box.api.pose(40); const g = r.ghost.group;
  assert.ok(near(g.position.y, 5) && near(g.rotation.x, 0.3, 1e-5) && near(g.rotation.y, 1.2, 1e-5) && near(g.position.x, 5 * (10 - D), 0.02), 'height and tilt recorded, not the ground\'s');
});
ok('the camera goes to a shown ghost (minimap / last), stays without one; its team tile under the pointer outlines it', () => {
  const box = page([V()]), api = box.api, r = box.vehicles[0];
  api.pose(13); let f = api.follow(r); assert.ok(f.src === 'minimap' && near(f.p.z, 30));
  api.over(r); assert.ok(box.outlined.length === 1 && box.outlined[0][0] === r.ghost && box.outlined[0][1] === 'enemy');
  api.over(null); assert.ok(box.outlined.length === 2 && box.outlined[1][1] === null);
  api.pose(20); assert.strictEqual(api.follow(r).src, 'last');
  api.on.last = false; api.pose(20); f = api.follow(r); assert.ok(f.p === null && f.src === null);
  api.over(r); assert.strictEqual(box.outlined.length, 2, 'nothing drawn: nothing outlined');
});
ok('the settings: two checkboxes in Vehicles, on by default, handled', () => {
  const html = fs.readFileSync(path.join(WEB, 'playback.html'), 'utf8');
  for (const id of ['sw-mini', 'sw-last']) assert.ok(new RegExp('<input type="checkbox" id="' + id + '" checked>').test(html) && SRC.includes("$('" + id + "').onchange"), id);
});

// ---- (3) a recorded battle
const FIX = path.join(__dirname, 'fixtures-local', 'wreck-stays-2026-11-29'), FILE = path.join(FIX, 'bh_20261128_1839_ussr-R90_IS_4M_38_mannerheim_line.wotreplay');
if (!fs.existsSync(FILE)) { console.log('ghosts: ' + passed + ' passed, the recorded battle skipped (no local fixture)'); process.exit(0); }
(async () => {
  PB.setInflate((b) => Promise.resolve(new Uint8Array(zlib.inflateSync(b))));
  let defs; vm.runInNewContext(fs.readFileSync(path.join(FIX, 'defs-a43ec0dd.js'), 'utf8'), { ArmorInspectorData: { receive: (kv) => { defs = kv[1]; } } });
  const bytes = new Uint8Array(fs.readFileSync(FILE)), dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), h = JSON.parse(Buffer.from(bytes.subarray(12, 12 + dv.getUint32(8, true))).toString('utf8'));
  const info = { id: 'f-test', roster: Object.keys(h.vehicles).map((k) => ({ id: +k, team: h.vehicles[k].team, type: h.vehicles[k].vehicleType, maxHealth: h.vehicles[k].maxHealth })), record: { map: h.mapName, mapTitle: h.mapDisplayName, playerVehicleId: null } };
  const b = PB.build(defs, info, await PB.source('wotreplay', bytes, info.id)).battle, own = b.vehicles.find((v) => v.own), out = {};
  let rows = 0, ends = 0;
  ok('at the record\'s own moments the ghost stands at the record\'s place: every minimap place, every end of a sight', () => {
    b.vehicles.forEach((v) => {
      for (let i = 0; i < v.nm; i++) {
        const t = v.mini[i * 3], x = v.mini[i * 3 + 1], z = v.mini[i * 3 + 2], g = PB.ghostAt(v, t, out);
        if (x !== x || !g || PB.sightAt(v, t).seen || v.mini[i * 3 + 3] === t) continue;   // two rows of one moment: the last is its word
        assert.ok(g.state === 'minimap' && g.x === x && g.z === z, v.id + ' at ' + t + ': ' + JSON.stringify(g) + ' against ' + [x, z]); rows++;
      }
      v.sight.forEach((s) => {
        const g = PB.ghostAt(v, s[1], out); if (!g || PB.sightAt(v, s[1]).seen) return;
        // a minimap row may come at that very moment
        for (let i = 0; i < v.nm; i++) if (v.mini[i * 3] === Math.fround(s[1]) || v.mini[i * 3] === s[1]) return;
        let j = -1; while (j + 1 < v.np && v.pos[(j + 1) * 7] <= s[1] - D) j++;
        if (j < 0) return;
        assert.ok(Math.hypot(g.x - v.pos[j * 7 + 1], g.z - v.pos[j * 7 + 3]) < 3, v.id + ' left sight at ' + s[1]); ends++;
      });
    });
    assert.ok(rows > 500 && ends > 20, rows + ' places, ' + ends + ' ends');
  });
  const start = b.meta.periods.find((p) => p[1] === 3)[0], n = { minimap: 0, last: 0, empty: 0, all: 0 };
  b.vehicles.filter((v) => v.team !== own.team).forEach((v) => {
    for (let t = start; t <= b.meta.end; t += 0.1) {
      n.all++; if (PB.deathAt(v, t) != null || PB.sightAt(v, t).seen) continue;
      const g = PB.ghostAt(v, t, out); n[g ? g.state : 'empty']++;
    }
  });
  const was = n.minimap + n.last + n.empty, p = (x, y) => (100 * x / y).toFixed(0) + ' %';
  console.log('ghosts: ' + passed + ' passed (' + rows + ' minimap places, ' + ends + ' ends of sight; ' + h.mapDisplayName + ', the living enemies not drawn ' + p(was, n.all) + ' of the time: of it now a ghost out of range '
    + p(n.minimap, was) + ', last seen ' + p(n.last, was) + ', still empty ' + p(n.empty, was) + ')');
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
