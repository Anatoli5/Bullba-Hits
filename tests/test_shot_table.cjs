// The battle's TABLE OF SHOTS AND HITS (web/shot-context.js pairShots, used by the replay viewer's shots panel
// web/playback/shots-panel.js linkHits; 27.11.2026, the user's design): every tracer and every hit event paired one to
// one, in sequence per shooter, by facts of the data - the shooter, the shell (effectsIndex), its speed at impact, the
// tracer's end at the hit's contact point (battle.contactAt, installed by playback.js), the hit at or after the stop;
// without a placed contact a measured lag bound; the unpaired with their reason.
// 1. The user's case (in the game on 1.36): Murovanka 27.11 01:25, a DBV-152 (vehicle 538201013) shot a VK 72.01 K
//    (538201026) at battle 1:27 for 789. The tracer of that shell (#67, shotID 29827119) stopped at 119.525 s at the
//    target, its showDamageFromShot came at 119.725 s - two ticks later, past the panel's old 0.15 s window - so the panel
//    showed "No hit in the replay — 1:27" and a separate 789 row with no tracer, whose shot view drew the 100 m stub. The
//    slice below is that battle's data as web/playback/battle.js builds it (shots and hit events of 115-126 s; the
//    target's place samples around the hit, t, x, y, z - the pose fields left 0, unused here); the shell of that pair
//    (effectsIndex 39, the hit's shellVelocity 928.07 m/s) and its contact point (Bullba Hits' hit point, 0.87 m from the
//    tracer's end) are that battle's record's.
// 2-7. Synthetic: a double shot on two targets and a fast gun's two shells on one (each its own hit, not first come
//    first served), a hit with no tracer, a tracer with no hit, a tracer that ended off the contact, another shell of the
//    same shooter, a ricochet's hit, a machine gun at 0.1 s a shell with misses between its hits (paired in sequence).
// 8. Real: a point-blank shell through two parts of an STK 2 - the place measured from the nearest of the hit's points.
'use strict';
const assert = require('assert'), path = require('path');
const SP = require(path.join(__dirname, '..', 'web', 'playback', 'shots-panel.js'));

const SHOOTER = 538201013, TARGET = 538201026, TRACER = 5;   // the tracer's index in the slice below
const SHOTS = [
  [115.425, 538201033, 0, -442.314, 15.635, -54.086, 558.899, -4.564, 753.794, 6.2784, 115.725, -215.876, 13.269, 251.314, 0, 105, '29816879'],
  [115.825, 538201007, 0, -215.715, 12.862, 251.662, -458.684, 6.36, -615.948, 6.2784, 116.125, -443.939, 15.249, -54.811, 2, 152, '29818927'],
  [116.525, 538201014, 0, -399.182, 13.365, -119.856, 205.242, -18.909, 773.008, 6.2784, 116.725, -347.612, 8.408, 74.376, 2, 123, '29820975'],
  [117.525, 538201026, 0, -353.73, 9.151, 1.331, -76.713, -6.027, 534.557, 7.7915, 117.525, -366.421, 8.038, 89.768, 0, 150, '29823023'],
  [117.925, 538201011, 0, -367.878, 9.305, 103.688, 76.626, -8.104, -478.637, 6.2784, 117.925, -352.848, 7.593, 9.803, 0, 150, '29825071'],
  [119.425, 538201013, 0, -461.904, 15.156, 202.193, 484.713, -33.702, -790.634, 6.2784, 119.525, -351.638, 7.32, 22.335, 2, 152, '29827119'],
  [123.325, 538201033, 0, -440.826, 15.722, -52.92, 549.687, -38.311, 759.586, 6.2784, 123.325, -429.424, 14.921, -37.164, 0, 105, '29833263'],
  [124.825, 538201030, 0, -346.359, 8.923, 76.962, -123.745, 12.555, -468.573, 6.2784, 125.225, -418.955, 15.204, -197.931, 0, 150, '29835311'],
  [125.425, 538201014, 0, -399.405, 13.667, -121.017, 205.505, -15.235, 773.016, 6.2784, 125.825, -305.203, 6.021, 233.328, 2, 123, '29837359'],
  [125.625, 538201018, 0, 170.86, 10.229, 33.336, 636.625, -42.41, -701.152, 6.2784, 125.625, 271.995, 3.405, -78.051, 2, 105, '29841455'],
  [125.725, 538201032, 0, 184.126, 8.561, 44.178, 656.038, -38.248, -926.633, 6.2784, 125.725, 271.554, 3.401, -79.311, 4, 110, '29843503'],
];
const HITS = [
  [115.825, 538201007, 538201033, 0, [[3, 105, 0]]],
  [116.825, 538201030, 538201014, 0, [[1, 123, 2], [3, 123, 2]]],
  [118.025, 538201026, 538201011, 833, [[6, 150, 0]]],
  [119.725, 538201026, 538201013, 789, [[6, 152, 2]]],
  [120.125, 538201015, 538201009, 499, [[4, 110, 4]]],
  [125.625, 538201020, 538201018, 303, [[4, 105, 2]]],
  [125.725, 538201020, 538201032, 512, [[4, 110, 4]]],
];
const TARGET_POS = [[119.025, -351.201, 6.328, 17.62], [119.225, -350.711, 6.254, 19.233], [119.425, -350.14, 6.18, 20.815],
  [119.725, -349.1, 6.063, 23.131], [119.925, -348.345, 5.984, 24.631], [120.125, -347.55, 5.922, 26.091]];
function vehicle(id, rows) { return { id, np: rows.length, pos: rows.reduce((a, r) => a.concat(r, [0, 0, 0]), []) }; }
function battle(shots, hits, vehicles) { return { shots: shots.map((s) => s.slice()), hitEvents: hits, vehicles }; }
// the contact points of a battle's hits, as playback.js installs them (hit index -> [x, y, z] game axes)
function contacts(b, pts) { Object.defineProperty(b, 'contactAt', { value: (hi) => pts[hi] || null, configurable: true }); return b; }

// 1. the user's case: one row for the shell, the hit's row carries its tracer - with its contact point and without
{
  const shots = SHOTS.map((s) => s.slice()), hits = HITS.map((h) => h.slice());
  shots[TRACER].push(39); hits[3].push(39, 928.07);
  for (const contact of [true, false]) {
    const b = battle(shots, hits, [vehicle(TARGET, TARGET_POS)]);
    if (contact) contacts(b, { 3: [-351.3, 7.28, 23.13] });
    const rows = SP.rows(b, SHOOTER);
    const at127 = rows.filter((r) => r.t > 119 && r.t < 120);
    assert.strictEqual(at127.length, 1, 'one row for the shell of 1:27, got ' + JSON.stringify(at127.map((r) => r.key)));
    const row = at127[0];
    assert.ok(row.shot && row.shot.index === TRACER && row.shot.shotId === '29827119', 'the row has the shell\'s tracer');
    assert.strictEqual(row.target, TARGET);
    assert.deepStrictEqual(row.hits.map((h) => h.damage), [789]);
    assert.ok(!rows.some((r) => r.view === 'outgoing' && r.target == null && r.t > 119 && r.t < 120), 'no "No hit in the replay" row for it');
    const taken = SP.rows(b, TARGET).filter((r) => r.view === 'incoming' && r.hits[0].damage === 789);
    assert.ok(taken.length === 1 && taken[0].shot && taken[0].shot.index === TRACER, 'the hit taken has its tracer');
    const L = SP.linkHits(b), seen = {};
    assert.strictEqual(L.placeKnown[3], contact, 'the pair rests on the contact point when there is one');
    L.hitShot.forEach((j) => { if (j >= 0) { assert.ok(!seen[j], 'tracer ' + j + ' paired twice'); seen[j] = 1; } });
  }
  // another shell of that gun (another effectsIndex) or another speed: not that hit's tracer
  for (const [shell, speed] of [[40, 928.07], [39, 700]]) {
    const s2 = SHOTS.map((s) => s.slice()), h2 = HITS.map((h) => h.slice());
    s2[TRACER].push(39); h2[3].push(shell, speed);
    const L = SP.linkHits(contacts(battle(s2, h2, [vehicle(TARGET, TARGET_POS)]), { 3: [-351.3, 7.28, 23.13] }));
    assert.deepStrictEqual([L.hitShot[3], L.hitWhy[3]], [-1, 'no tracer of this shooter with its shell']);
  }
}
// synthetic battles: shooter 1, targets 2 and 3 standing still; shells of effectsIndex 7 at 900 m/s, no gravity
const A = 1, T2 = 2, T3 = 3, P2 = [10, 0, 100], P3 = [16, 0, 100];
const still = (id, p) => vehicle(id, [[0, p[0], p[1], p[2]], [20, p[0], p[1], p[2]]]);
const shot = (t, end, at, ric) => [t, A, ric ? 1 : 0, 0, 2, 0, 0, 0, 900, 0, end, at[0], at[1], at[2], 0, 100, String(Math.round(t * 1000)), 7];
const hit = (t, target, dmg, effect) => [t, target, A, dmg, [[effect == null ? 4 : effect, 100, 0]], 7, 900];
// 2. a double shot on two targets 6 m apart, the later hit first in the list: each hit its own shell (a first-come
//    nearest-in-time rule gave both hits to the first shell)
{
  const b = contacts(battle([shot(9.8, 10.0, [10, 1, 100.5]), shot(9.75, 9.95, [16, 1, 100.5])],
    [hit(10.0, T3, 300), hit(10.0, T2, 400)], [still(T2, P2), still(T3, P3)]), { 0: [16, 1, 100.4], 1: [10, 1, 100.4] });
  const L = SP.linkHits(b);
  assert.deepStrictEqual(L.hitShot, [1, 0], 'each target the shell that ended at it: ' + JSON.stringify(L.hitShot));
}
// 3. a fast gun's two shells on one target, the hits a tick late: one shell each, one row each
{
  const b = contacts(battle([shot(9.9, 10.0, [10, 1, 100.5]), shot(10.0, 10.1, [10, 1, 101.5])],
    [hit(10.1, T2, 200), hit(10.2, T2, 210)], [still(T2, P2)]), { 0: [10, 1, 100.6], 1: [10, 1, 101.4] });
  const L = SP.linkHits(b);
  assert.deepStrictEqual(L.hitShot, [0, 1], 'two shells, two hits: ' + JSON.stringify(L.hitShot));
  const rows = SP.rows(b, A);
  assert.ok(rows.length === 2 && rows.every((r) => r.shot && r.hits.length === 1), 'two rows, each its shell and its hit');
}
// 4. a hit with no tracer: its own row, no shot (the shot view's stub), the reason said
{
  const none = SP.linkHits(battle([], [hit(10, T2, 300)], [still(T2, P2)]));
  assert.deepStrictEqual([none.hitShot[0], none.hitWhy[0]], [-1, 'no tracer of this shooter']);
  const later = SP.linkHits(battle([shot(10.5, 10.6, [10, 1, 100.5])], [hit(10, T2, 300)], [still(T2, P2)]));
  assert.deepStrictEqual([later.hitShot[0], later.hitWhy[0], later.shotWhy[0]], [-1, 'no tracer of its shell stopped before it', 'no hit']);
  const old = SP.linkHits(battle([shot(1, 1.1, [10, 1, 100.5])], [hit(10, T2, 300)], [still(T2, P2)]));
  assert.deepStrictEqual([old.hitShot[0], old.hitWhy[0]], [-1, 'no tracer of its shell stopped just before it (its contact not placed)']);
  const rows = SP.rows(battle([], [hit(10, T2, 300)], [still(T2, P2)]), A);
  assert.ok(rows.length === 1 && rows[0].kind === 'hit' && rows[0].shot === null && rows[0].why === 'no tracer of this shooter');
}
// 5. a tracer with no hit (a miss) and a tracer that ended 50 m off the hit's contact: neither takes the hit
{
  const b = contacts(battle([shot(4.9, 5, [10, 1, 300]), shot(9.9, 10, [10, 1, 150])], [hit(10.1, T2, 300)], [still(T2, P2)]), { 0: [10, 1, 100.4] });
  const L = SP.linkHits(b);
  assert.deepStrictEqual([L.hitShot[0], L.hitWhy[0], L.shotWhy[0], L.shotWhy[1]], [-1, 'no tracer of its shell ended at its contact point', 'no hit', 'no hit']);
  const rows = SP.rows(b, A);
  assert.strictEqual(rows.filter((r) => r.kind === 'shot' && r.target == null).length, 2, 'two "No hit in the replay" rows');
}
// 6. a ricochet: the shot's hit at the armour and the ricochet tracer's hit on another vehicle both belong to the shot
{
  const b = contacts(battle([shot(9.9, 10, [10, 1, 100.5]), shot(10.1, 10.3, [16, 1, 100.5], true)],
    [hit(10, T2, 0, 1), hit(10.3, T3, 250)], [still(T2, P2), still(T3, P3)]), { 0: [10, 1, 100.4], 1: [16, 1, 100.4] });
  const rows = SP.rows(b, A);
  assert.ok(rows.length === 1 && rows[0].shot.index === 0 && rows[0].hits.length === 2, 'one row, the shot with both hits: ' + JSON.stringify(rows.map((r) => [r.key, r.hits.length])));
}
// 7. a machine gun at 0.1 s a shell, some shells missing (their tracers end 150 m past the target), every hit a tick
//    after its shell's stop - the next shell's stop at the same instant: each hit keeps its own shell, in sequence
{
  const hitShells = [0, 1, 3, 4, 7, 9], shots = [], hits = [], pts = {};
  for (let k = 0; k < 10; k++) {
    const end = +(10.1 + k / 10).toFixed(3), on = [10, 1, 99 + 0.3 * k], at = hitShells.indexOf(k) >= 0 ? on : [10, 1, 250];
    shots.push(shot(10 + k / 10, end, at));
    if (hitShells.indexOf(k) >= 0) { pts[hits.length] = [10, 1.05, 99 + 0.3 * k]; hits.push(hit(+(end + 0.1).toFixed(3), T2, 20)); }
  }
  const L = SP.linkHits(contacts(battle(shots, hits, [still(T2, P2)]), pts));
  assert.deepStrictEqual(L.hitShot, hitShells, 'each hit its own shell: ' + JSON.stringify(L.hitShot));
  assert.deepStrictEqual(L.shotWhy.map((w, k) => (w ? k : -1)).filter((k) => k >= 0), [2, 5, 6, 8], 'the missed shells have no hit');
}
// 8. the real case of the place check (Westfield 27.11, record 2529595799084388): a Pz.Kpfw. Neu fires 120 mm HEAT
//    (effectsIndex 41, 875.26 m/s) point-blank into an STK 2 twice, 7.9 s apart. Hit 18: one point, the tracer s45's stop
//    0.79 m from it. Hit 20: two points - the target's gun pierced at the shooter's muzzle, then the hull plate, where
//    tracer s51 stopped (0.23 m from the second point, 3.56 m from the first; s45's stop is 2.02 m from the first). The
//    table measures from the NEAREST point: hit 20 keeps s51 even if hit 18 were not in the replay (from the first point
//    alone s45 would fit it better). Game coordinates and the record's times shifted to 100 s.
{
  const NEU = 1981596, STK = 1981598, v = (o, e) => { const d = [e[0] - o[0], e[1] - o[1], e[2] - o[2]], l = Math.hypot(...d); return d.map((x) => x / l * 875.26); };
  const tracer = (t, o, e, id) => [t, NEU, 0].concat(o, v(o, e), [0, t], e, [2, 120, id, 41]);
  const s45 = tracer(100, [-238.86, 80.92, 220.38], [-231.91, 80.01, 215.21], '67487809');
  const s51 = tracer(107.9, [-233.42, 80.67, 215.81], [-230.84, 80.28, 213.95], '67496001');
  const h18 = [100, STK, NEU, 418, [[4, 120, 0]], 41, 875.34], h20 = [107.9, STK, NEU, 0, [[0, 120, 0], [3, 120, 0]], 41, 875.35];
  const P18 = [[-232.64, 80.0, 215.49]], P20 = [[-233.54, 80.58, 216.25], [-230.62, 80.25, 214.0]];
  const both = SP.linkHits(contacts(battle([s45, s51], [h18, h20], [still(STK, [-228, 78.7, 211.8])]), { 0: P18, 1: P20 }));
  assert.deepStrictEqual(both.hitShot, [0, 1], 'hit 18 its shell s45, hit 20 its shell s51: ' + JSON.stringify(both.hitShot));
  const alone = SP.linkHits(contacts(battle([s45, s51], [h20], [still(STK, [-228, 78.7, 211.8])]), { 0: P20 }));
  assert.deepStrictEqual([alone.hitShot[0], alone.shotWhy[0]], [1, 'no hit'], 'from the nearest point hit 20 is s51\'s, not s45\'s');
  const first = SP.linkHits(contacts(battle([s45, s51], [h20], [still(STK, [-228, 78.7, 211.8])]), { 0: [P20[0]] }));
  assert.strictEqual(first.hitShot[0], 0, 'the first point alone would give it s45 - the case the nearest point exists for');
}
process.stdout.write('test_shot_table: ok\n');
