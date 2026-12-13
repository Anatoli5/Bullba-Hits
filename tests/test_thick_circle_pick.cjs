/* BACKLOG 173 (user 13.12.2026): the thick circle is the one true for the shot; where the record cannot tell which server aim
   update the shell left by, no circle. Two real own shots of the user's battles of 12.12 (numbers as recorded):
   - Gift Factory 12.12 21:24:05, Leopard 1 (autocannon event vehicle), tracer s3415, hit 1099: a later round of a burst
     (the round before 0.1 s earlier). The update before the tracer puts the shell 2.83 radii out; the first update after
     it, 0.07 - the later rounds leave by the update after (measured on 37,523 such rounds: 25 outside).
   - Paperspace 12.12 21:11:08, BZ-75, tracer s809, hit 310: a single shot standing still; the gun turned 1.21 radii
     between the update before and the one after, so the record does not tell which one the shell left by: no circle.
   Both through the live record (aimAtTracer.lastServerGunUpdate + gunAfterShot) and through the replay's own pair
   (replayAim.shotUpdates, mod replay_aim.py), which must give the same answer. */
'use strict';
const path = require('node:path'), assert = require('node:assert/strict');
global.window = global; require(path.join(__dirname, '..', 'web', 'shot-context.js'));
const C = window.ArmorShotContext;

const GIFT = {
  tracer: {id: 's3415', gunInstallationIndex: 0, gameTime: 222859.8337934565, origin: [125.01780700683594, 29.50696563720703, 326.0476379394531],
    velocity: [-616.715087890625, -14.596006393432617, -509.36187744140625]},
  before: {origin: [125.03018951416016, 29.5057373046875, 326.038818359375], vector: [-611.276611328125, -14.241814613342285, -515.8857421875],
    dispersionAngle: 0.0037486329674720764, gameTime: 222859.58641976258, receivedAt: 1797128645.62},
  after: {origin: [125.01769256591797, 29.506961822509766, 326.0477600097656], vector: [-616.7991943359375, -14.424711227416992, -509.2647705078125],
    dispersionAngle: 0.003973615821450949, gameTime: 222859.69441976259, receivedAt: 1797128645.732},
  previous: {id: 's3409', gameTime: 222859.73378735298, origin: [125.029296875, 29.505708694458008, 326.03985595703125]},
  end: [-47.57351303100586, 25.29430389404297, 183.49974060058594],
};
const PAPER = {
  tracer: {id: 's809', gunInstallationIndex: 0, gameTime: 222082.09614943535, origin: [-97.7231674194336, 24.372089385986328, -260.75103759765625],
    velocity: [-283.8292541503906, 3.2569572925567627, 387.0792541503906]},
  before: {origin: [-97.71589660644531, 24.37314796447754, -260.7457580566406], vector: [-281.3456726074219, 5.635867595672607, 388.8609924316406],
    dispersionAngle: 0.005955944303423166, gameTime: 222081.8859357744, receivedAt: 1797127867.906},
  after: {origin: [-97.72329711914062, 24.3720703125, -260.75115966796875], vector: [-283.9927978515625, 4.524547576904297, 386.946533203125],
    dispersionAngle: 0.005495792254805565, gameTime: 222082.0119357755, receivedAt: 1797127868.043},
  end: [-116.12214660644531, 24.572847366333008, -235.65896606445312],
};
const own = {event: 'tracer', own: true, isRicochet: false, shooterId: 7};
// the live record: the snapshot's last update at the tracer and the recorder's gunAfterShot
function live(F) {
  const tracer = {...own, ...F.tracer, aimAtTracer: {lastServerGunUpdate: F.before}}, list = [];
  if (F.previous) list.push({...own, gunInstallationIndex: 0, ...F.previous, velocity: F.tracer.velocity, aimAtTracer: {lastServerGunUpdate: F.before}});
  list.push(tracer, {event: 'gunAfterShot', tracerId: F.tracer.id, updates: [F.after]});
  return {tracer, list};
}
// a replay-made battle: the replay's own pair on the tracer (no live record)
function replay(F) {
  const tracer = {...own, ...F.tracer, replayAim: {shotUpdates: {before: F.before, after: F.after}}}, list = [];
  if (F.previous) list.push({...own, gunInstallationIndex: 0, ...F.previous, velocity: F.tracer.velocity});
  list.push(tracer);
  return {tracer, list};
}
let n = 0;
function ok(name, fn) { fn(); n++; console.log('ok - ' + name); }
for (const [how, make] of [['live record', live], ['replay', replay]]) {
  ok(how + ': Gift Factory s3415, a later burst round: the update after the tracer, the shell inside (0.07)', () => {
    const {tracer, list} = make(GIFT), s = C.serverShot(tracer, list);
    assert.ok(s && s.update, 'a circle');
    assert.equal(s.from, 'after');
    assert.equal(s.update.dispersionAngle, GIFT.after.dispersionAngle);
    const g = C.serverDisc(s.update, tracer.origin, tracer.velocity, GIFT.end);
    assert.ok(Math.abs(g.q - 0.067) < 0.01, 'q ' + g.q);
  });
  ok(how + ': Paperspace s809, a single shot whose two updates disagree (1.21 radii): no circle, and why', () => {
    const {tracer, list} = make(PAPER), s = C.serverShot(tracer, list);
    assert.ok(s, 'a verdict');
    assert.equal(s.update, null);
    assert.equal(s.why, 'turned');
    assert.ok(Math.abs(s.turn - 1.21) < 0.01, 'turn ' + s.turn);
    assert.equal(C.serverDisc(s.update, tracer.origin, tracer.velocity, PAPER.end), null);
  });
}
console.log(n + ' passed');
