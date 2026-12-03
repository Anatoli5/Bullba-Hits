// The replay viewer's camera limit - web/playback/playback.js FOCUS_HEIGHT .. "end move" (EYE_MARGIN, eyeBox, eyeOf,
// holdCamera, move), read from the page's own source, with easeCam from its own block.
// 1.46 held the FOCUS point on the drawn ground; the user's case on 1.46: with the wheel rolled out (to 1250 m, to
// 2500 m) the eye of a 1 km map then always stood far outside it - he could not fly the camera over the map at all. His
// word: limit the camera itself, let the focus go free. Checked here:
// - his case: a 1 km map, the distance 1250 m and 2500 m at an ordinary slanted view - a pan toward the map brings the
//   eye over the map's centre;
// - the eye's horizontal place stays inside the built box grown by EYE_MARGIN of its longer side; at the limit a pan,
//   the keys, an orbit drag or the wheel slide focus and eye together by the overshoot (no stall, no bounce);
// - a view already outside (a stored one) is brought in by the camera's easing, not with a jump;
// - the focus height over the ground is held in FOCUS_HEIGHT;
// - following a vehicle and a shot view holding the focus are left alone.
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

const ARENA = [-500, -500, 500, 500], BOX = [-560, -560, 560, 560];   // his 1 km map with the 60 m margin
function page(o) {
  o = o || {};
  const c = {
    Math, follow: o.follow || null, camHeld: !!o.held, shotView: null, mapData: { arena: ARENA, box: BOX },
    heightAt: (x, z) => 10 + 0.01 * x,
    cam: Object.assign({ tx: 0, ty: 11, tz: 0, yaw: 0, pitch: 0.75, dist: 300, tyOff: 1, tyGoal: null }, o.cam || {}),
  };
  c.camGoal = { tx: c.cam.tx, ty: c.cam.ty, tz: c.cam.tz, yaw: c.cam.yaw, pitch: c.cam.pitch, dist: c.cam.dist };
  vm.runInNewContext(code + '\nthis.move = move; this.easeCam = easeCam; this.FOCUS_HEIGHT = FOCUS_HEIGHT;' +
    '\nthis.hold = typeof holdCamera === "function" ? holdCamera : holdFocus; this.EYE_MARGIN = typeof EYE_MARGIN === "number" ? EYE_MARGIN : null;', c);
  return c;
}
// the eye's horizontal place (game x / z) as placeCamera draws it
const eye = (g) => { const h = g.dist * Math.cos(g.pitch); return [g.tx + h * Math.sin(g.yaw), g.tz - h * Math.cos(g.yaw)]; };
// one frame of the keys' path: the moves, then the hold, then the easing (keyMove)
function frame(c, right, fwd) { if (right || fwd) c.move(right, fwd); c.hold(); c.easeCam(c.cam, c.camGoal, 1 / 60, true); }

// ---- his case: a 1 km map, the wheel rolled out to 1250 m and to 2500 m, an ordinary slanted view (0.75 rad, 43 degrees)
for (const dist of [1250, 2500]) {
  const c = page({ cam: { dist } });
  let best = Infinity;
  for (let i = 0; i < 2000 && eye(c.camGoal)[1] < 0; i++) { frame(c, 0, 5); best = Math.min(best, Math.hypot(...eye(c.cam))); }
  for (let i = 0; i < 60; i++) frame(c, 0, 0);
  const e = eye(c.cam);
  ok(Math.abs(e[0]) < 1e-6 && Math.abs(e[1]) < 6, 'his case at ' + dist + ' m: panning toward the map brings the eye over its centre', e);
}
const M = 0.5 * 1120, EB = [BOX[0] - M, BOX[1] - M, BOX[2] + M, BOX[3] + M];
ok(page().EYE_MARGIN === 0.5, 'the margin: half the box\'s longer side (560 m here)');
const inEye = (g) => { const e = eye(g); return e[0] >= EB[0] - 1e-9 && e[0] <= EB[2] + 1e-9 && e[1] >= EB[1] - 1e-9 && e[1] <= EB[3] + 1e-9; };

// ---- a pan outward in each direction ends with the eye at that edge of the eye's box; the focus has no limit of its own
// yaw 0: right = +x, forward = +z (move's own frame); the eye stands h = dist cos(pitch) south (-z) of the focus
[['east (D)', 5, 0, 0, EB[2]], ['west (A)', -5, 0, 0, EB[0]], ['north (W)', 0, 5, 1, EB[3]], ['south (S)', 0, -5, 1, EB[1]]]
  .forEach(([name, r, f, k, edge]) => {
    const c = page(); for (let i = 0; i < 600; i++) frame(c, r, f);   // 3000 m of pan
    ok(Math.abs(eye(c.camGoal)[k] - edge) < 1e-9, 'a pan ' + name + ' ends with the eye at the edge', eye(c.camGoal));
    ok(Math.abs(eye(c.cam)[k] - edge) < 1e-6, 'the camera stands there too, never beyond: ' + name, eye(c.cam));
  });
{
  const c = page(); for (let i = 0; i < 600; i++) frame(c, 0, 5);
  ok(c.camGoal.tz > BOX[3] + 100, 'the focus itself goes past the drawn ground (the eye holds the limit)', c.camGoal.tz);
}
// a diagonal pan held against the east edge: the north part goes on at its full rate, the east part taken away
{
  const c = page({ cam: { tx: EB[2], tz: 0, yaw: 0 } }); c.hold(); c.easeCam(c.cam, c.camGoal, 1, false);
  const z0 = c.camGoal.tz; let maxOut = -Infinity;
  for (let i = 0; i < 50; i++) { frame(c, 3, 4); maxOut = Math.max(maxOut, eye(c.cam)[0]); }
  ok(Math.abs(eye(c.camGoal)[0] - EB[2]) < 1e-9, 'at the east edge the eye stays on it', eye(c.camGoal));
  ok(Math.abs(c.camGoal.tz - (z0 + 50 * 4)) < 1e-9, 'along the edge it keeps moving at the full rate', c.camGoal.tz);
  ok(maxOut <= EB[2] + 1e-6, 'no frame beyond the edge (no bounce)', maxOut);
}
// an orbit drag that would swing the eye out: focus and eye slide in together by the overshoot
{
  const c = page({ cam: { tx: 0, tz: EB[1] + 200 + 300 * Math.cos(0.75), dist: 300 } });   // the eye 200 m inside the south edge
  ok(inEye(c.camGoal), 'starts inside');
  const f0 = [c.camGoal.tx, c.camGoal.tz];
  c.camGoal.dist = 1500; c.hold();   // the wheel out: the eye would stand 1300 m further south
  ok(inEye(c.camGoal) && Math.abs(eye(c.camGoal)[1] - EB[1]) < 1e-9, 'the wheel rolled out: the eye on the edge, not past it', eye(c.camGoal));
  ok(c.camGoal.tz > f0[1] && c.camGoal.tx === f0[0] && c.camGoal.dist === 1500, 'the focus moved in by the overshoot, the distance kept', [c.camGoal.tx, c.camGoal.tz, c.camGoal.dist]);
  const d = page({ cam: { tx: EB[2] - 100, tz: 0, dist: 400, yaw: 0 } }); d.hold();
  d.camGoal.yaw = Math.PI / 2; d.hold();   // the eye swung to the east of the focus
  ok(inEye(d.camGoal) && Math.abs(eye(d.camGoal)[0] - EB[2]) < 1e-9 && d.camGoal.yaw === Math.PI / 2, 'an orbit drag: the turn taken whole, the focus slid', eye(d.camGoal));
}
// a view already outside (a stored one): brought in by the easing, no jump
{
  const c = page({ cam: { tx: 4000, tz: -3000 } });
  const steps = [];
  for (let i = 0; i < 60; i++) { c.hold(); c.easeCam(c.cam, c.camGoal, 1 / 60, true); steps.push(eye(c.cam)[0]); }
  ok(inEye(c.camGoal), 'the goal brought onto the eye\'s box', eye(c.camGoal));
  ok(steps[0] > EB[2] + 100, 'the first frame is not a jump onto the edge', steps[0]);
  ok(inEye(c.cam), 'within a second the camera is there', eye(c.cam));
  ok(c.cam.tyGoal === c.heightAt(c.camGoal.tx, c.camGoal.tz) + c.cam.tyOff, 'the height glides to the ground under the focus', c.cam.tyGoal);
  const e = page({ cam: { tx: 100, tz: -50, tyOff: 3 } });
  ok(e.hold() === false && e.camGoal.tx === 100 && e.cam.tyGoal === null, 'inside nothing changes');
}
// the height over the ground (R/F's tyOff) held in FOCUS_HEIGHT
{
  const c = page({ cam: { tyOff: 5000 } }); c.hold();
  ok(c.cam.tyOff === c.FOCUS_HEIGHT.max, 'a stored height far above comes down to the top of the range', c.cam.tyOff);
  const d = page({ cam: { tyOff: -40 } }); d.hold();
  ok(d.cam.tyOff === d.FOCUS_HEIGHT.min, 'a height under the ground comes up to it', d.cam.tyOff);
}
// following a vehicle, and a shot view that holds the focus (placeCamera camHeld): untouched - they drive the centre
{
  const c = page({ follow: { v: { id: 7 } }, cam: { tx: 5000, tz: 5000, tyOff: 9999, dist: 2500 } });
  ok(c.hold() === false && c.camGoal.tx === 5000 && c.camGoal.tz === 5000 && c.cam.tyOff === 9999, 'a follow is not held');
  const d = page({ held: true, cam: { tx: 0, tz: 0, dist: 2500, pitch: 0.2 } });
  ok(d.hold() === false && d.camGoal.tz === 0, 'a shot view holding the focus is not held');
  ok(/camHeld = !!\(sp && \(sp\.position \|\| sp\.focus\)\);/.test(src), 'placeCamera says when the shot view holds the camera');
}
// no built box (an older stored map): the playable box
{
  const c = page({ cam: { tx: 3000, dist: 100, pitch: 1.55 } }); c.mapData = { arena: ARENA }; c.hold();
  ok(Math.abs(eye(c.camGoal)[0] - (500 + 0.5 * 1000)) < 1e-9, 'without the built box the arena (and its margin) holds it', eye(c.camGoal));
}
ok(/holdCamera\(\);  \/\/ what came from elsewhere/.test(src) && !/function holdFocus/.test(src), 'one owner: holdCamera, once a frame and in every pan');

console.log('test_camera_focus: ' + checks + ' checks passed');
