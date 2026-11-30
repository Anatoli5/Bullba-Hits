// 29.11 after 1.45 (the user: the replay viewer's camera flew off the map and he could not find the way back): the focus
// point stays on the drawn ground - web/playback/playback.js FOCUS_HEIGHT, focusInside, holdFocus and move(), read from the
// page's own source (from "var FOCUS_HEIGHT" to "end move"), with easeCam from its own block. Checked here:
// - a pan in each of the four directions ends at that edge of the built box (mapData.box);
// - a diagonal pan at an edge keeps moving along it (only the outward part taken away);
// - a focus point already outside (a stored view) is brought in by the camera's easing, not with a jump;
// - the focus height over the ground is held in FOCUS_HEIGHT;
// - following a vehicle is left alone.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
function slice(from, to) {
  const a = src.indexOf(from), b = src.indexOf(to);
  assert.ok(a > 0 && b > a, from.trim() + ' .. ' + to.trim() + ' found in playback.js');
  return src.slice(a, b);
}
const code = slice('  var CAM_EASE', '  // end easeCam') + slice('  var FOCUS_HEIGHT', '  // end move');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }

const BOX = [-460, -460, 460, 460];   // a 800 m playable box with the 60 m margin
function page(o) {
  o = o || {};
  const c = {
    Math, follow: o.follow || null, shotView: null, mapData: { arena: [-400, -400, 400, 400], box: BOX },
    heightAt: (x, z) => 10 + 0.01 * x,
    cam: Object.assign({ tx: 0, ty: 11, tz: 0, yaw: 0, pitch: 0.7, dist: 100, tyOff: 1, tyGoal: null }, o.cam || {}),
  };
  c.camGoal = { tx: c.cam.tx, ty: c.cam.ty, tz: c.cam.tz, yaw: c.cam.yaw, pitch: c.cam.pitch, dist: c.cam.dist };
  vm.runInNewContext(code + '\nthis.move = move; this.holdFocus = holdFocus; this.easeCam = easeCam; this.FOCUS_HEIGHT = FOCUS_HEIGHT;', c);
  return c;
}
// the keys' path of one frame: the moves, then holdFocus, then the easing (keyMove)
function frames(c, n, right, fwd) {
  for (let i = 0; i < n; i++) { if (right || fwd) c.move(right, fwd); c.holdFocus(); c.easeCam(c.cam, c.camGoal, 1 / 60, true); }
}
const inside = (c) => c.camGoal.tx >= BOX[0] && c.camGoal.tx <= BOX[2] && c.camGoal.tz >= BOX[1] && c.camGoal.tz <= BOX[3];

// yaw 0: right = +x, forward = +z (move's own frame)
[['east (D)', 5, 0, 'tx', BOX[2]], ['west (A)', -5, 0, 'tx', BOX[0]], ['north (W)', 0, 5, 'tz', BOX[3]], ['south (S)', 0, -5, 'tz', BOX[1]]]
  .forEach(([name, r, f, k, edge]) => {
    const c = page(); frames(c, 400, r, f);   // 2000 m of pan
    ok(c.camGoal[k] === edge, 'a pan ' + name + ' ends at the edge', c.camGoal[k]);
    ok(Math.abs(c.cam[k] - edge) < 1e-6, 'the camera stands there too, never beyond: ' + name, c.cam[k]);
    ok(inside(c), 'the focus inside the box: ' + name, [c.camGoal.tx, c.camGoal.tz]);
  });

// a diagonal pan held against the east edge: the north part goes on at its full rate, the east part taken away
{
  const c = page({ cam: { tx: BOX[2], tz: 0 } });
  const z0 = c.camGoal.tz, sx = 3, sz = 4;
  let maxOut = -Infinity;
  for (let i = 0; i < 50; i++) { c.move(sx, sz); c.holdFocus(); c.easeCam(c.cam, c.camGoal, 1 / 60, true); maxOut = Math.max(maxOut, c.cam.tx); }
  ok(c.camGoal.tx === BOX[2], 'at the east edge the focus stays on it', c.camGoal.tx);
  ok(Math.abs(c.camGoal.tz - (z0 + 50 * sz)) < 1e-9, 'along the edge it keeps moving at the full rate', c.camGoal.tz);
  ok(maxOut <= BOX[2], 'no frame beyond the edge (no bounce)', maxOut);
  // turned 45 degrees: the same in the camera's own directions
  const d = page({ cam: { tx: 0, tz: BOX[3], yaw: Math.PI / 4 } });
  for (let i = 0; i < 20; i++) { d.move(0, 5); d.holdFocus(); }
  ok(d.camGoal.tz === BOX[3] && d.camGoal.tx < -50, 'a turned camera slides along the north edge', [d.camGoal.tx, d.camGoal.tz]);
}

// a focus point outside (a view stored by 1.45, the extent switched back): brought in by the easing, no jump
{
  const c = page({ cam: { tx: 3000, tz: -2000 } });
  const steps = [];
  for (let i = 0; i < 60; i++) { c.holdFocus(); c.easeCam(c.cam, c.camGoal, 1 / 60, true); steps.push(c.cam.tx); }
  ok(c.camGoal.tx === BOX[2] && c.camGoal.tz === BOX[1], 'the goal brought onto the nearest corner', [c.camGoal.tx, c.camGoal.tz]);
  ok(steps[0] > BOX[2] + 100, 'the first frame is not a jump onto the edge', steps[0]);
  ok(Math.abs(c.cam.tx - BOX[2]) < 1e-6 && Math.abs(c.cam.tz - BOX[1]) < 1e-6, 'within a second the camera is there', [c.cam.tx, c.cam.tz]);
  ok(c.cam.tyGoal === c.heightAt(BOX[2], BOX[1]) + c.cam.tyOff, 'the height glides to the ground there', c.cam.tyGoal);
  // inside nothing changes
  const e = page({ cam: { tx: 100, tz: -50, tyOff: 3 } });
  ok(e.holdFocus() === false && e.camGoal.tx === 100 && e.cam.tyGoal === null, 'a focus inside is left alone');
}

// the height over the ground (R/F's tyOff) held in FOCUS_HEIGHT
{
  const c = page({ cam: { tyOff: 5000 } }); c.holdFocus();
  ok(c.cam.tyOff === c.FOCUS_HEIGHT.max, 'a stored height far above comes down to the top of the range', c.cam.tyOff);
  const d = page({ cam: { tyOff: -40 } }); d.holdFocus();
  ok(d.cam.tyOff === d.FOCUS_HEIGHT.min, 'a height under the ground comes up to it', d.cam.tyOff);
}

// following a vehicle: untouched (the follow drives the centre)
{
  const c = page({ follow: { v: { id: 7 } }, cam: { tx: 5000, tz: 5000, tyOff: 9999 } });
  ok(c.holdFocus() === false && c.camGoal.tx === 5000 && c.camGoal.tz === 5000 && c.cam.tyOff === 9999, 'a follow is not held');
}

// no built box (an older stored map): the playable box
{
  const c = page({ cam: { tx: 900 } }); c.mapData = { arena: [-400, -400, 400, 400] }; c.holdFocus();
  ok(c.camGoal.tx === 400, 'without the built box the arena holds it', c.camGoal.tx);
}

console.log('test_camera_focus: ' + checks + ' checks passed');
