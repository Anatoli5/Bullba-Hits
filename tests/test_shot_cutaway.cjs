// The shot view's see-through area (28.11 after 1.39, the user: of one fence between the eye and the target some sections
// went see-through and others stayed solid). web/playback/playback.js: the map objects' shaders (withCut, CUT_MAIN) leave a
// share of a pixel out when it lies in the cone from the eye onto the target's sphere and nearer than the target. Checked:
// the numbers fed to the shader (cutCone, cutUpdate), the condition in the shader's text, the amber overlay's cut, and -
// with the shader's own arithmetic written out here in JS - his case: a fence close in front of the tank and a section
// just outside its outline are cut, the tank itself and what stands behind it are not.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const PB = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
let passed = 0;
function ok(cond, what, got) { assert.ok(cond, what + (got !== undefined ? ' (got ' + JSON.stringify(got) + ')' : '')); passed++; }
function cut(from, to) { const a = PB.indexOf(from), b = PB.indexOf(to, a); assert.ok(a > 0 && b > a, from + ' found'); return PB.slice(a, b); }
const box = {};
vm.runInNewContext(cut('  var CUT_GROW', '  // end cutCone') + '\nthis.cutCone = cutCone; this.GROW = CUT_GROW;', box);
ok(box.GROW === 1.25 && box.cutCone(2) === 2.5, 'the cone at the target: the sphere a quarter wider (2 m -> 2.5 m)', box.cutCone(2));
ok(/cutU\.uCutR\.value = cutCone\(cutR\);/.test(PB), 'cutUpdate feeds the grown radius to the shader');
const main = /var CUT_MAIN = ([\s\S]*?);\n/.exec(PB)[1];
ok(/cS > 0\.0 && cS < cTl\)/.test(main) && !/cTl - uCutR/.test(main), 'the depth test: nearer than the target\'s centre (no longer than its sphere\'s front)');
ok(/float cR = uCutR \* cS \/ max\(cTl, 1e-4\)/.test(main), 'the cone: uCutR wide at the target, narrowing to the eye');
const ghost = cut('  function pathGhosts', 'pathMat.customProgramCacheKey');
ok(/withCut\(sh\);/.test(ghost), 'the path objects\' amber overlay takes the same cut (it no longer fills the holes)');
ok((PB.match(/ withCut\(sh\);/g) || []).length === 4, 'withCut on the map objects (modules, atlas, rocks) and the overlay only - no vehicle material');

// the shader's test written out (view space: the eye at 0, the target's centre at T, its sphere radius R)
function dropped(p, T, R) {
  const tl = Math.hypot(T[0], T[1], T[2]), d = T.map((x) => x / tl), s = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
  if (!(s > 0 && s < tl)) return false;
  const q = [p[0] - d[0] * s, p[1] - d[1] * s, p[2] - d[2] * s], r = box.cutCone(R) * s / tl;
  return q[0] * q[0] + q[1] * q[1] + q[2] * q[2] < r * r;
}
const T = [0, 0, -40], R = 3;   // the target 40 m ahead, its sphere 3 m (a tank's box)
ok(dropped([0, 0, -38.5], T, R), 'a fence 1.5 m in front of the tank\'s centre (inside its sphere): see-through (it stayed solid before)');
ok(dropped([3.3, 0, -39], T, R), 'a section just beside the outline (1.1 R off the line): see-through');
ok(!dropped([0, 0, -41], T, R), 'behind the target\'s centre: solid');
ok(!dropped([5, 0, -39], T, R), 'well beside the target (1.7 R): solid');
ok(dropped([0, 0, -20], T, R), 'halfway to the eye on the line: see-through, as before');
console.log('shot cutaway: ' + passed + ' passed');
