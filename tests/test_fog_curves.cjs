// BACKLOG 157 (03.12.2026, the user: his fog looks from the preview page in the game). The replay player's fog is the
// preview page's variant F "curves" (web/playback/sky.js, ported from outputs/preview/fog/fog-variants.js). Checked here:
//  - the GUARD: the Surroundings sliders at the product's starting values (and a few other settings), drawn as one look
//    of the new formula (sky.js sliderLook -> presetF), against 1.46's formula along the four sides of the playable box
//    out to the far ring's end, at several heights - the amount and the colour's brightness; 1.46's formula lives only
//    here, as the reference. At the corners the new fog is rounded on purpose (the creases of 1.46's square level lines);
//  - a look as the page produces it goes in unchanged and fills the shared uniforms;
//  - where the page's own file is on this machine (outputs/ is local): the port against it - the same layers, the same
//    amount and brightness at random points, the same uniform values as the page's set().
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web/playback/sky.js'), 'utf8'), { filename: 'sky.js' });
const S = globalThis.BullbaSky;

// 1.46's fog (web/playback/sky.js before 03.12): r = the L-infinity distance beyond the border, the ramp from start to
// start + gradient, lying on the ground by the height, far out (to FAR_K x (start + gradient)) a haze ignoring height;
// [amount, the far colour's share]
const FAR_K = 4;
function sstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function fogOut(ar, x, z) { return Math.max(ar[0] - x, x - ar[2], ar[1] - z, z - ar[3]); }
function oldFogAt(cfg, p, F) {
  const r = fogOut(cfg.ar, p[0], p[2]);
  if (!(F.dens > 0) || r <= F.start) return [0, 0];
  const e = F.start + F.grad, a = sstep(F.start, e, r), w = sstep(e, FAR_K * e, r), g = Math.exp(-Math.max(p[1] - cfg.y0, 0) / F.height);
  return [F.dens * a * (g + (1 - g) * w), w];
}
const CFG = { ar: [-412, -380, 455, 470], y0: 37.5 };   // an uneven box, the mean ground not at 0
const DEF = { dens: S.FOG.def, start: S.FOG_START.def, grad: S.FOG_GRAD.def, height: S.FOG_HEIGHT.def, fogSky: S.FOG_SKY.def, fogB: S.FOGB.def, skyB: S.BRIGHT.def };
function sides(F, fn) {
  const ar = CFG.ar;
  for (let side = 0; side < 4; side++) for (let r = 0; r <= 21000; r += r < 600 ? 2.5 : r < 3000 ? 25 : 250) for (let q = 0; q <= 1; q += 0.125) for (const y of [-60, 0, 20, 60, 150, 210, 400, 800, 1500]) {
    const t = ar[1] + (ar[3] - ar[1]) * q, u = ar[0] + (ar[2] - ar[0]) * q, h = CFG.y0 + y;
    fn(side === 0 ? [ar[2] + r, h, t] : side === 1 ? [ar[0] - r, h, t] : side === 2 ? [u, h, ar[3] + r] : [u, h, ar[1] - r]);
  }
}
function guard(o) {
  const F = S.lookFog(S.sliderLook(o)), ref = { dens: o.dens, start: o.start, grad: o.grad, height: o.height };
  let dA = 0, dB = 0, n = 0;
  sides(F, p => {
    const a = oldFogAt(CFG, p, ref), b = S.fogAt(CFG, p, F);
    dA = Math.max(dA, Math.abs(a[0] - b.total));
    if (a[0] > 0) dB = Math.max(dB, Math.abs(o.fogB + (o.skyB - o.fogB) * a[1] - b.b));   // 1.46's colour: mix(fog brightness, sky brightness, far share)
    n++;
  });
  return { amount: dA, brightness: dB, points: n };
}
ok('GUARD: the sliders at their starting values as a look of the curves = 1.46\'s fog along the four sides, out to 21 km, at nine heights', () => {
  const g = guard(DEF);
  console.log('# largest difference along the sides (starting values): amount ' + g.amount.toExponential(2) + ', brightness ' + g.brightness.toExponential(2) + ' over ' + g.points + ' points');
  assert.ok(g.amount < 1e-9 && g.brightness < 1e-9, JSON.stringify(g));
});
ok('GUARD: the same at other slider settings (start, gradient, height, density, brightnesses)', () => {
  let worst = 0;
  [{ dens: 0.5, start: 400, grad: 1500, height: 150, fogSky: 30, fogB: 0.7, skyB: 0.7 }, { dens: 1, start: 4000, grad: 6000, height: 1000, fogSky: 1, fogB: 0, skyB: 1.5 },
    { dens: 0.3, start: 100, grad: 100, height: 10, fogSky: 45, fogB: 1.5, skyB: 0 }].forEach(o => {
    const g = guard(o); worst = Math.max(worst, g.amount, g.brightness);
    assert.ok(g.amount < 1e-9 && g.brightness < 1e-9, JSON.stringify(o) + ' ' + JSON.stringify(g));
  });
  console.log('# largest difference along the sides (other settings): ' + worst.toExponential(2));
});
ok('the corners: rounded level lines (the creases of 1.46\'s square ones gone); inside the border nothing', () => {
  const F = S.lookFog(S.sliderLook(Object.assign({}, DEF, { start: 400, grad: 1500 }))), ar = CFG.ar, y = CFG.y0;
  // on the corner's diagonal at Euclidean distance d: the same as on a side at d (1.46: as on a side at d / sqrt 2)
  [500, 1000, 1800, 3000].forEach(d => {
    const k = d / Math.SQRT2, c = S.fogAt(CFG, [ar[2] + k, y, ar[3] + k], F).total, s = S.fogAt(CFG, [ar[2] + d, y, 0], F).total;
    assert.ok(Math.abs(c - s) < 1e-12, d + ': ' + c + ' / ' + s);
  });
  assert.ok(oldFogAt(CFG, [ar[2] + 700, y, ar[3] + 700], { dens: 0.91, start: 400, grad: 1500, height: 210 })[0] < S.fogAt(CFG, [ar[2] + 700, y, ar[3] + 700], F).total, 'more fog at the corner than 1.46');
  for (let i = 0; i < 2000; i++) {
    const p = [ar[0] + Math.random() * (ar[2] - ar[0]), y - 100 + Math.random() * 2000, ar[1] + Math.random() * (ar[3] - ar[1])];
    assert.strictEqual(S.fogAt(CFG, p, F).total, 0, String(p));
  }
});

// a look as the preview page holds it (page.js lookClean: the mode, the sky group, every mode's values)
const PAGE_LOOK = { fog: 'F', sky: 'game', skyB: 0.6, raise: 3, mix: 0.8, far: true, values: {
  F: { band: 0.85, bandH: 6.5, soft: 0.3, hazeB: 0.6, ceil: 0.88, view: 400, hazeT: 'a0b4c8', hazeTk: 0.4,
    layers: [{ on: true, b: 0.5, t: '', k: 0, pts: [[0, 0, 235], [20, 0.27, 235], [300, 0.5, 600]] }, { on: false, b: 0.9, t: '', k: 0, pts: [[0, 0, 540], [150, 1, 540]] },
      { on: true, b: 0.55, t: '806040', k: 0.25, pts: [[0, 0.1, 3000], [100, 0, 3000], [460, 0.57, 3000], [5000, 0.9, 3000]] }] },
  C: { dens: 0.91, start: 0, grad: 100, height: 120, sky: 12, bright: 0.55 }, E: {}, D: {}, off: {} } };
ok('a look as the page produces it goes in unchanged and fills the shared uniforms', () => {
  const U = S.uniforms(), before = JSON.stringify(PAGE_LOOK);
  const o = S.setLook(U, PAGE_LOOK, { on: true, sky: { bc1: [1], w: 4, h: 4, row0: [1, 0], row2: [0, 1] } });
  assert.strictEqual(JSON.stringify(PAGE_LOOK), before, 'the look not changed');
  assert.ok(o.mode === 'game' && o.skyB === 0.6 && o.raise === 3 && o.mix === 0.8 && o.far === true, JSON.stringify(o));
  assert.strictEqual(U.uSfX.value[2], 3); assert.strictEqual(U.uSfL.value[4 + 1], 0, 'layer 2 off');
  assert.ok(Math.abs(U.uSfP.value[4 * 2 + 2] - 1 / 600) < 1e-9 && U.uSfP.value[4 * (2 * S.F_POINTS + 3)] === 5000 && U.uSfP.value[4 * (2 * S.F_POINTS) + 2] === 0, 'points: distance, amount, 1 / height (0: no limit)');
  assert.ok(Math.abs(U.uSfH.value[3] - 0.4) < 1e-6 && Math.abs(U.uSfH.value[0] - 0xa0 / 255) < 1e-6 && Math.abs(U.uSfL.value[8 + 3] - 0.25) < 1e-6, 'the tints');
  // mode C of the same look: the page's "1.46" conversion; off: no fog
  const c = S.setLook(U, Object.assign({}, PAGE_LOOK, { fog: 'C' }), { on: true });
  assert.ok(c.fog.ceil === 0.91 && c.fog.layers.length === 2 && c.fog.layers[0].pts[1][2] === 120 && c.mode === 'drawn', JSON.stringify(c.fog));
  assert.strictEqual(S.setLook(U, Object.assign({}, PAGE_LOOK, { fog: 'off' }), { on: true }).fog, null);
  assert.strictEqual(U.uSfX.value[0], 0);
});

// the port against the page's own file (local: outputs/ does not go to the public repository)
const FV_FILE = path.join(ROOT, 'outputs/preview/fog/fog-variants.js');
if (!fs.existsSync(FV_FILE)) console.log('SKIP the port against the page: ' + FV_FILE + ' is not on this machine');
else ok('the port: the same layers, amounts, brightnesses and uniform values as the page\'s variant F', () => {
  vm.runInThisContext(fs.readFileSync(FV_FILE, 'utf8'), { filename: 'fog-variants.js' });
  const FV = globalThis.BullbaFogVariants;
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const looks = [PAGE_LOOK.values.F, FV.defaults('F'), FV.presetF({ dens: 0.91, start: 0, grad: 100, height: 210, sky: 12, fogB: 0.55, skyB: 0.65 })];
  for (let i = 0; i < 40; i++) {
    const L = [];
    for (let l = 0, nl = 1 + Math.floor(rnd() * 4); l < nl; l++) {
      const pts = []; for (let p = 0, np = 1 + Math.floor(rnd() * 12); p < np; p++) pts.push([Math.floor(rnd() * 8000), +rnd().toFixed(2), rnd() < 0.3 ? 3000 : 5 + Math.floor(rnd() * 900)]);
      L.push({ on: rnd() > 0.2, b: +(rnd() * 1.5).toFixed(2), t: rnd() < 0.5 ? 'c08040' : '', k: +rnd().toFixed(2), pts });
    }
    looks.push({ layers: L, ceil: +rnd().toFixed(2), view: 0, band: rnd(), bandH: 1 + rnd() * 44, soft: rnd(), hazeB: rnd() * 1.5, hazeT: '', hazeTk: 0 });
  }
  const T = { Vector4: function () { this.v = [0, 0, 0, 0]; this.set = function () { this.v = Array.from(arguments); return this; }; },
    Vector3: function (a, b, c) { this.v = [a || 0, b || 0, c || 0]; this.set = function () { this.v = Array.from(arguments); return this; }; this.fromArray = function (x) { this.v = x.slice(0, 3); return this; }; } };
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), what + ': ' + a + ' / ' + b);   // the uniforms are float32
  looks.forEach((v, n) => {
    const mine = S.fValues(v), page = FV.cleanLayers(v.layers, v.bright, v.hazeB);
    assert.deepStrictEqual(mine.layers, page, 'layers ' + n);
    const o = Object.assign({}, mine);
    for (let i = 0; i < 300; i++) {
      const p = [CFG.ar[0] - 9000 + rnd() * 19000, CFG.y0 - 100 + rnd() * 1600, CFG.ar[1] - 9000 + rnd() * 19000];
      const a = S.fogAt(CFG, p, o), b = FV.fAt(CFG, p, o);
      near(a.total, b.total, 'amount ' + n); near(a.b, b.b, 'brightness ' + n);
    }
    // the uniforms: the page's set() against setLook (mode F, the sky drawn)
    const PU = FV.uniforms(T), MU = S.uniforms();
    FV.set(PU, 'F', v, { g: 1, mix: 0.8, skyB: 0.6 });
    S.setLook(MU, { fog: 'F', sky: 'drawn', skyB: 0.6, mix: 0.8, values: { F: v } }, { on: true });
    PU.uFogF.value.forEach((x, i) => x.v.slice(0, 3).forEach((y, j) => near(MU.uSfP.value[4 * i + j], y, 'uSfP ' + n + ' ' + i)));
    PU.uFogL.value.forEach((x, i) => x.v.forEach((y, j) => near(MU.uSfL.value[4 * i + j], y, 'uSfL ' + n + ' ' + i)));
    PU.uFogT.value.forEach((x, i) => x.v.forEach((y, j) => near(MU.uSfT.value[3 * i + j], y, 'uSfT ' + n)));
    PU.uFogX.value.v.slice(0, 3).forEach((y, j) => near(MU.uSfX.value[j], y, 'uSfX ' + n));
    PU.uFogS.value.v.slice(0, 3).forEach((y, j) => near(MU.uSfS.value[j], y, 'uSfS ' + n));
    PU.uHazeT.value.v.forEach((y, j) => near(MU.uSfH.value[j], y, 'uSfH ' + n));
    [1, 0.8, 0.6, PU.uFogQ.value.v[2]].forEach((y, j) => near(MU.uSfLook.value[j], y, 'uSfLook ' + n));
  });
});
console.log('# ' + passed + ' passed');
