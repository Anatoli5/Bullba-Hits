// BACKLOG 148 (29.11.2026, the user: the replay viewer's map ends 60 m past its border and floats in black; a better
// picture beyond the map for little cost). Checked here:
//  - the sky choice (web/playback/sky.js): off / drawn / game, game falling to drawn without a panorama, the rim fade's
//    range for a built margin, the panorama's mapping (eye level, the dome's u, the rotation);
//  - the page's controls: the top line's sky choice (game by default, no stored sky switch read), the outside extent in
//    Settings (60 m by default), stored / restored / reset by the pages' settings store;
//  - the map builder on Fjords as the mod copies it now (local fixture, tests/far_backdrop_fixture.py; skipped when
//    absent): the extent 'chunks' keeps the objects and trees between 560 and 700 m, the default does not; the two are
//    stored under different keys; the game's sky decodes to 4096x1024; without sky.dds the page draws the drawn sky.
//  - the far relief (29.11, the outland's near cascade, Settings > outside > far relief): the fog's switch, the
//    page's module (web/playback/far-relief.js), the switch in Settings, the builder's mesh on the three maps the mod
//    copies (local fixtures: Fjords, and Prokhorovka / Pilsen when tests/far_backdrop_fixture.py made them) - its hole
//    under the map, its rim below the map's ground, its size; a map without the file has none.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function ok(what, fn) { fn(); passed++; console.log('ok - ' + what); }
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
vm.runInThisContext(read('web/playback/sky.js'), { filename: 'sky.js' });
const S = globalThis.BullbaSky;
const SKY = { bc1: new Uint8Array(8), w: 4, h: 4, row0: [1, 0], row2: [0, 1], v0: 0.72, per90: 0.821, u0: 0.25 };

ok('sky choice: game falls to drawn without a panorama, the others stay', () => {
  assert.strictEqual(S.mode('game', null), 'drawn');
  assert.strictEqual(S.mode('game', { w: 4096 }), 'drawn');   // no blocks: an older map record
  assert.strictEqual(S.mode('game', SKY), 'game');
  assert.strictEqual(S.mode('drawn', SKY), 'drawn');
  assert.strictEqual(S.mode('off', SKY), 'off');
  assert.strictEqual(S.mode('nonsense', SKY), 'off');
  assert.strictEqual(S.DEFAULT, 'off');
});
ok('sky colours: off black, drawn the gradient, game the panorama\'s own (drawn where one is missing)', () => {
  assert.deepStrictEqual(S.colours('off', SKY).band, S.BLACK);
  assert.deepStrictEqual(S.colours('drawn', SKY), S.DRAWN);
  const g = S.colours('game', Object.assign({}, SKY, { band: [0.5, 0.5, 0.6], zen: null }));
  assert.deepStrictEqual(g.band, [0.5, 0.5, 0.6]); assert.deepStrictEqual(g.zen, S.DRAWN.zen);
  assert.deepStrictEqual(S.colours('game', null), S.DRAWN);
});
ok('rim fade: 15..60 m for today\'s 60 m margin, the last 45 m of a 200 m one', () => {
  assert.deepStrictEqual(S.fade(60), [15, 60]);
  assert.deepStrictEqual(S.fade(200), [155, 200]);
});
ok('panorama mapping: eye level at v0, the dome\'s u (0.25 at atan2(z, x) = -180), v by elevation, the rotation', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  let t = S.uv([-1, 0, 0], SKY); assert.ok(near(t[0], 0.25) && near(t[1], 0.72), String(t));
  t = S.uv([0, 0, 1], SKY); assert.ok(near(t[0], 0), String(t));   // atan2 = +90 deg: 0.25 + 270/360, wrapped
  t = S.uv([0, 0, -1], SKY); assert.ok(near(t[0], 0.5), String(t));   // atan2 = -90 deg
  t = S.uv([0, 1, 0], SKY); assert.ok(near(t[1], 0.72 - 0.821), String(t));
  t = S.uv([Math.cos(-Math.PI / 4), Math.sin(-Math.PI / 4), 0], SKY); assert.ok(near(t[1], 0.72 + 0.821 / 2), String(t));
  const R = Object.assign({}, SKY, { row0: [0, 1], row2: [-1, 0] });   // the dome's x axis to the north
  t = S.uv([0, 0, -1], R); assert.ok(near(t[0], 0.25), String(t));   // the dome's -x is world south
});
// 29.11 after 1.42 (the user: the painted mountains under the horizon line, the sky too bright, an empty band between the
// map's edge and the picture): the measured horizon row at eye level, raised by the slider; the look and the brightness
// in the fog's one free float
ok('horizon: the picture\'s measured row (v 0.743) at eye level, the slider raises it in degrees, clamped to +-45', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  assert.strictEqual(S.HORIZON_V, 0.743);
  assert.ok(near(S.eyeV(0, SKY), 0.743) && near(S.eyeV(undefined, SKY), 0.743) && near(S.eyeV('x', null), 0.743));
  assert.ok(near(S.eyeV(9, SKY), 0.743 + 0.0821), 'raised 9 degrees: a row 9 degrees lower in the picture at eye level');
  assert.ok(near(S.eyeV(-30, SKY), 0.743 - 30 / 90 * 0.821), '29.11 after 1.43: -30 within the range');
  assert.ok(near(S.eyeV(-60, SKY), 0.743 - 45 / 90 * 0.821) && near(S.eyeV(99, SKY), 0.743 + 45 / 90 * 0.821), 'clamped');
  assert.deepStrictEqual([S.RAISE.min, S.RAISE.max, S.RAISE.def], [-45, 45, 0]);
  // the raised picture: its horizon row seen 9 degrees up
  const v = S.eyeV(9, SKY), t = S.uv([Math.cos(9 * Math.PI / 180), Math.sin(9 * Math.PI / 180), 0], Object.assign({}, SKY, { v0: v }));
  assert.ok(near(t[1], 0.743), String(t));
});
// 03.12 (BACKLOG 157): the fog's settings reach every material in shared uniform objects (sky.js uniforms / setLook /
// setMap) - before, packed into three.js's two fog floats (full; their exactness tests went with them)
ok('the fog\'s shared uniforms: Float32Arrays a look and the map\'s haze are written into, in place', () => {
  const U = S.uniforms(), keep = {};
  Object.keys(U).forEach(k => { assert.ok(U[k].value instanceof Float32Array, k); keep[k] = U[k].value; });
  assert.strictEqual(U.uSfP.value.length, 4 * S.F_LAYERS * S.F_POINTS);
  const o = S.setLook(U, S.sliderLook({ sky: 'drawn', skyB: 0.65, raise: 0, mix: 1, far: true, dens: 0.91, start: 0, grad: 100, height: 210, fogSky: 12, fogB: 0.55 }), { on: true, sky: null });
  Object.keys(U).forEach(k => assert.strictEqual(U[k].value, keep[k], k + ': the same array (materials hold it by reference)'));
  assert.ok(o.mode === 'drawn' && Array.from(U.uSfLook.value).map(v => +v.toFixed(4)).join() === '1,1,0.65,0.65', Array.from(U.uSfLook.value));
  assert.ok(Math.abs(U.uSfX.value[0] - 0.91) < 1e-6 && U.uSfX.value[2] === 2 && U.uSfL.value[0] === 2 && U.uSfL.value[1] === 1, 'two layers, the ceiling the density');
  S.setLook(U, S.sliderLook({ sky: 'drawn', dens: 0.91, start: 0, grad: 100, height: 210, fogSky: 12, fogB: 0.55 }), { on: false });
  assert.ok(U.uSfX.value[0] === 0 && U.uSfS.value[1] === 0 && U.uSfLook.value[0] === 0, 'the surroundings off: no fog, no haze, no sky');
  S.setMap(U, { haze: true, reach: false, k: 9, far: true });
  assert.deepStrictEqual(Array.from(U.uSfMap.value), [1, 0, 3, 1], 'the map\'s haze, its reach, its strength clamped, the far relief');
  assert.ok(/vec3 lookHor\( float g, float mx, float b \)/.test(S.LOOK_GLSL) && /vec3 lookCol\( vec3 d, float g, float mx, float b \)/.test(S.LOOK_GLSL));
  assert.ok(!('fogNear' in S) && !('fogFar' in S) && !('ROOM' in S) && !('skyFog' in S), 'the packing and 1.46\'s formula gone from sky.js');
});
ok('the fog by where the point is: nothing inside the box from any camera; from its start to full over the gradient; on the ground; far out a haze', () => {
  const cfg = { ar: [-500, -500, 500, 500], y0: 0 }, F = S.lookFog(S.sliderLook({ dens: 0.9, start: 400, grad: 1500, height: 150, fogSky: 12, fogB: 0.55, skyB: 0.65 }));
  const at = p => S.fogAt(cfg, p, F).total;
  // inside the box (and on the built margin nearer than the start): nothing - the function takes no camera at all
  assert.strictEqual(S.fogAt.length, 3, 'no camera among its inputs');
  [[0, 0, 0], [499, -50, 499], [-500, 300, 0], [860, 0, 0], [780, 0, 780]].forEach(p => assert.strictEqual(at(p), 0, String(p)));
  assert.ok(at([4000, 0, 0]) > 0.8, 'the relief 3.5 km out: in fog');
  const a = at([1000, 0, 0]), b = at([1650, 0, 0]), c = at([2400, 0, 0]);
  assert.ok(a > 0 && a < b && b < c && Math.abs(c - 0.9) < 1e-9, 'start 400 m, full (the density) at 1900 m beyond: ' + [a, b, c]);
  const lo = at([2400, -80, 0]), mid = at([2400, 150, 0]), hi = at([2400, 450, 0]);
  assert.ok(Math.abs(lo - 0.9) < 1e-9 && Math.abs(mid - 0.9 / Math.E) < 1e-6 && hi < mid, [lo, mid, hi].join(' '));
  // far out (from start + gradient to FAR_K times that) the general haze: height no longer matters, its colour the sky's
  const far = S.fogAt(cfg, [500 + S.FAR_K * 1900, 900, 0], F);
  assert.ok(Math.abs(far.total - 0.9) < 1e-9 && Math.abs(far.b - 0.65) < 1e-9 && Math.abs(S.fogAt(cfg, [2400, 450, 0], F).b - 0.55) < 1e-9, JSON.stringify(far));
  assert.strictEqual(S.fogAt(cfg, [9000, 0, 0], S.lookFog(S.sliderLook({ dens: 0, start: 0, grad: 100, height: 210 }))).total, 0, 'density 0: no fog');
  // 03.12: the corners rounded - a point on the corner's diagonal is as fogged as one on a side at its Euclidean distance
  const d = 1000 / Math.SQRT2;
  assert.ok(Math.abs(at([500 + d, 0, 500 + d]) - at([1500, 0, 0])) < 1e-12 && at([500 + d, 0, 500 + d]) < at([500 + d, 0, 0]) + 1, 'round level lines');
  // the sky's haze: the density at and under the horizon (where the far fog meets it), dying off above
  assert.ok(S.hazeAt(F, -0.3) === 0.9 && S.hazeAt(F, 0) === 0.9 && S.hazeAt(F, 0.01) < 0.9 && S.hazeAt(F, 0.01) > S.hazeAt(F, 0.05) && S.hazeAt(F, 0.6) < 0.9 / 9, 'by elevation');
  // the GLSL holds the same structure with the map's constants; no ray-integrated fog left
  const g = S.FOG_GLSL(Object.assign({ E: { D: 0.0004, H: 1, F: 0.004, S: 100, k: 1 } }, cfg));
  assert.ok(/vec4 sfAt\( vec3 c, vec3 w \)/.test(g) && /vec3 sfSky\( vec3 sc, vec3 d \)/.test(g) && /vec3 sfBehind\( vec3 d \)/.test(g) && g.indexOf('-500.0') > 0 &&
    /if \( uSfX\.x <= 0\.0 \|\| r <= 0\.0 \) return vec4\( 0\.0 \);/.test(g) && /uniform vec4 uSfP\[ 48 \];/.test(g) && !/fogOD|fogSeg|fogAt\(|skyFog/.test(g), g);
  // the arrays indexed by loop indices only (l, i): no index from a function's argument
  assert.ok((g.match(/uSf[PLT]\[ [^\]]+ \]/g) || []).every(x => /^uSf[PLT]\[ (48|4|l|l \* 12( \+ i( \+ 1)?)?) \]$/.test(x)), (g.match(/uSf[PLT]\[ [^\]]+ \]/g) || []).join(' '));
  assert.ok(!('fogOD' in S) && !('look' in S) && !('HAZE' in S), 'the 1.44 fog and the horizon haze gone from sky.js');
});
ok('the map\'s own haze: along the view ray as round 5d (its strength k), from the start distance on, only inside the playable box\'s column', () => {
  const E = { D: 0.0004, H: 1, F: 0.004, S: 100, k: 1 }, ar = [-500, -500, 500, 500];
  const h1 = S.hazeOD(E, ar, [-400, 2, 0], [300, 0, 0]), h2 = S.hazeOD(E, ar, [-400, 2, 0], [600, 0, 0]);
  assert.ok(h1 > 0 && Math.abs(h2 / h1 - 2.5) < 1e-6 && S.hazeOD(E, ar, [0, 2, 0], [90, 0, 0]) === 0, h1 + ' ' + h2);
  // a ray wholly inside the column: the round 5d integral as it was (start distance, height profile)
  const old = (c, w) => { const L = Math.hypot(...w), fd = E.F * w[1]; return E.k * E.D * Math.exp(Math.min(3, -E.F * (c[1] - E.H))) * (Math.abs(fd) > 1e-3 ? (1 - Math.exp(-fd)) / fd : 1) * Math.max(L - E.S, 0); };
  [[[0, 600, -480], [300, -600, 900]], [[-450, 30, 0], [900, -30, 10]], [[0, 5, 0], [0, 0, 400]]].forEach(([c, w]) =>
    assert.ok(Math.abs(S.hazeOD(E, ar, c, w) - old(c, w)) < 1e-12, 'inside: unchanged ' + c));
  // the user's case: a camera pulled 3 km out past the border, low, looking at the map's centre - only the 500 m inside
  // count (0.20: the 500 m from the border in, the start distance far behind the camera; 1.24 along the whole ray before)
  const out = S.hazeOD(E, ar, [3500, 50, 0], [-3500, -50, 0]), atBorder = S.hazeOD(Object.assign({}, E, { S: 0 }), ar, [500, 50 / 7, 0], [-500, -50 / 7, 0]);
  assert.ok(Math.abs(out - atBorder) < 1e-9 && out < 0.25 && old([3500, 50, 0], [-3500, -50, 0]) > 1.2, out + ' ' + atBorder);
  // a ray that misses the box, or ends before reaching it: nothing; one leaving it: counted to the border only
  assert.strictEqual(S.hazeOD(E, ar, [3500, 50, 0], [0, -50, 3000]), 0);
  assert.strictEqual(S.hazeOD(E, ar, [3500, 50, 0], [-2000, -50, 0]), 0);
  assert.ok(Math.abs(S.hazeOD(E, ar, [0, 30, 0], [2500, -30, 0]) - S.hazeOD(E, ar, [0, 30, 0], [500, -6, 0])) < 1e-9, 'leaving the box: to the border');
  assert.deepStrictEqual(S.hazeSpan(ar, [0, 0, 0], [100, 0, 0]), [0, 1]); assert.deepStrictEqual(S.hazeSpan(ar, [1000, 0, 0], [-1000, 0, 0]), [0.5, 1]);
  const g = S.FOG_GLSL({ ar: ar, y0: 0, E });
  assert.ok(/float hazeOD\( vec3 c, vec3 w, float rch, float m \) \{ vec2 s = rch > 0\.5 \? vec2\( 0\.0, 1\.0 \) : hazeSpan\( c, w \);/.test(g) && /vec2 hazeSpan\( vec3 c, vec3 w \)/.test(g) &&
    g.indexOf('vec2( -500.0, -500.0 ) - c.xz') > 0 && /float base = m \* /.test(g), 'the shader clips the same, or not with "everywhere"; the strength a factor');
});
const html = read('web/playback.html'), js = read('web/playback/playback.js');
// 30.11 after 1.45 (the user: the grey haze on the sky too tall, cannot be set; at his values start 0, gradient 100,
// height 210 the old rule's rate was 4 x 100 / 210 = 1.9, a third only at 30 degrees): the haze's height on the sky is a
// slider of its own, in degrees - the elevation at which the haze has thinned to a third of the density
ok('the sky\'s haze: a third of the density at the slider\'s degrees, whatever the ground sliders; full at the horizon', () => {
  const sin = d => Math.sin(d * Math.PI / 180), his = { dens: 0.91, start: 0, grad: 100, height: 210 }, FF = o => S.lookFog(S.sliderLook(o));
  assert.ok(Math.abs(4 * 100 / 210 - 1.9) < 0.01 && Math.abs(Math.log(3) / Math.tan(30 * Math.PI / 180) - 1.9) < 0.01, 'his case before: a third at about 30 degrees');
  [1, 5, 12, 30, 45].forEach(deg => {
    const F = FF(Object.assign({}, his, { fogSky: deg }));
    assert.ok(Math.abs(S.hazeAt(F, sin(deg)) - 0.91 / 3) < 1e-9, deg + ': a third there ' + S.hazeAt(F, sin(deg)));
    assert.ok(S.hazeAt(F, 0) === 0.91 && S.hazeAt(F, -0.2) === 0.91, deg + ': the full density at and under the horizon (the ground fog meets it)');
    // exactly 1.46's rule dens x exp(-ln 3 tan e / tan(deg)) at the sliders' softness 0.5
    [0.05, 0.2, 0.6].forEach(e => assert.ok(Math.abs(S.hazeAt(F, e) - 0.91 * Math.exp(-Math.log(3) / Math.tan(deg * Math.PI / 180) * e / Math.sqrt(1 - e * e))) < 1e-12, deg + ' ' + e));
    [{ start: 4000 }, { grad: 6000 }, { height: 10 }, { start: 400, grad: 1500, height: 150 }].forEach(g =>
      assert.strictEqual(S.hazeAt(FF(Object.assign({}, his, { fogSky: deg }, g)), sin(deg / 2)), S.hazeAt(F, sin(deg / 2)), deg + ' ' + JSON.stringify(g)));
  });
  assert.ok(S.hazeAt(FF(Object.assign({}, his, { fogSky: 12 })), sin(20)) < S.hazeAt(FF(Object.assign({}, his, { fogSky: 30 })), sin(20)) / 2, 'lower: more of the sky clear at 20 degrees');
  assert.deepStrictEqual([S.FOG_SKY.min, S.FOG_SKY.max, S.FOG_SKY.def, S.FOG_SKY.step], [1, 45, 12, 1]);
  assert.ok(FF(Object.assign({}, his, { fogSky: 99 })).bandH === 45 && FF(Object.assign({}, his, { fogSky: 'x' })).bandH === 12, 'clamped, unreadable the starting 12');
  // 1.46's drawn sky band (bandEdges) is gone: the product's drawn sky is clean under the haze
  assert.ok(!('bandEdges' in S));
  assert.ok(!/uBand/.test(js) && /sc = mix\( sfDrawn\( sd \), sc, uSkyMix \);/.test(js), 'the sphere\'s drawn sky clean (sky.js sfDrawn)');
  assert.ok(/smoothstep\( 0\.03, 0\.45, e \)/.test(js), 'the game colours\' band unchanged (the picture keeps its own haze)');
  const cfg = { ar: [-500, -500, 500, 500], y0: 0 };
  assert.deepStrictEqual(S.fogAt(cfg, [2400, 100, 0], FF(Object.assign({}, his, { fogSky: 12 }))), S.fogAt(cfg, [2400, 100, 0], FF(Object.assign({}, his, { fogSky: 30 }))), 'the ground fog the same');
});
ok('the starting values are the user\'s tuned 1.45 fog; the switch and the sky choice stay off', () => {
  assert.deepStrictEqual([S.FOG.def, S.FOG_START.def, S.FOG_GRAD.def, S.FOG_HEIGHT.def, S.FOGB.def, S.BRIGHT.def, S.RAISE.def, S.MIX.def], [0.91, 0, 100, 210, 0.55, 0.65, 0, 1]);
  [S.FOG, S.FOG_START, S.FOG_GRAD, S.FOG_HEIGHT, S.FOGB, S.BRIGHT, S.RAISE, S.MIX, S.FOG_SKY, S.HAZE_K].forEach(R => {
    const i = (R.def - R.min) / R.step; assert.ok(Math.abs(i - Math.round(i)) < 1e-9 && R.def >= R.min && R.def <= R.max, JSON.stringify(R));
  });
  assert.ok(/<input type="checkbox" id="sw-surround">/.test(html) && /<input type="checkbox" id="sw-far" checked>/.test(html) && /<option value="off" selected>off<\/option>/.test(html), 'by default only the map');
  // every tooltip's "(default)" names sky.js's starting value
  [['rng-fog', S.FOG], ['rng-fog-start', S.FOG_START], ['rng-fog-grad', S.FOG_GRAD], ['rng-fog-height', S.FOG_HEIGHT], ['rng-fog-sky', S.FOG_SKY], ['rng-fog-bright', S.FOGB],
    ['rng-sky-bright', S.BRIGHT], ['rng-sky-hor', S.RAISE], ['rng-sky-mix', S.MIX], ['rng-haze-k', S.HAZE_K]].forEach(([id, R]) => {
    const t = new RegExp('<label title="([^"]*)">[^<]*<input type="range" id="' + id + '"').exec(html)[1], m = /• (?:0: black; )?(-?[\d.]+)(?: m|°)? \(default\)/.exec(t);
    assert.ok(m && +m[1] === R.def, id + ': ' + (m && m[1]) + ' against ' + R.def);
  });
});
ok('the map\'s haze: "everywhere" counts the whole ray as 1.44 did, more than "map only" from outside; the strength scales it', () => {
  const E = { D: 0.0004, H: 1, F: 0.004, S: 100, k: 1 }, ar = [-500, -500, 500, 500];
  // 1.44 (git show 6655eb8:web/playback/sky.js, fogOD's haze term with a finite ray)
  const old = (c, w) => { const L = Math.hypot(...w), fd = E.F * (w[1] / L) * L; return E.k * E.D * Math.exp(Math.min(3, -E.F * (c[1] - E.H))) * (Math.abs(fd) > 1e-3 ? (1 - Math.exp(-fd)) / fd : 1) * Math.max(L - E.S, 0); };
  [[[3500, 50, 0], [-3500, -50, 0]], [[3000, 400, 2000], [-2900, -390, -2100]], [[0, 30, 0], [2500, -30, 0]]].forEach(([c, w]) => {
    const all = S.hazeOD(E, ar, c, w, true), map = S.hazeOD(E, ar, c, w, false);
    assert.ok(Math.abs(all - old(c, w)) < 1e-12 && all > map, c + ': ' + all + ' / ' + map);
  });
  const c = [0, 5, 0], w = [0, 0, 400];
  assert.ok(Math.abs(S.hazeOD(E, ar, c, w, true) - S.hazeOD(E, ar, c, w, false)) < 1e-12, 'a ray wholly over the map: the same either way');
  [0, 0.4, 2, 3].forEach(m => [true, false].forEach(all =>
    assert.ok(Math.abs(S.hazeOD(E, ar, [3500, 50, 0], [-3500, -50, 0], all, m) - m * S.hazeOD(E, ar, [3500, 50, 0], [-3500, -50, 0], all)) < 1e-12, m + ' ' + all)));
  assert.ok(Math.abs(S.hazeOD(E, ar, c, w, false, 9) - 3 * S.hazeOD(E, ar, c, w, false)) < 1e-12, 'clamped to 3');
  assert.deepStrictEqual([S.HAZE_K.min, S.HAZE_K.max, S.HAZE_K.def], [0, 3, 1]);
  // the Map block: reach and strength sub rows right under haze, map only by default, off while the haze is off
  const h = html.indexOf('id="sw-haze"'), r = html.indexOf('id="sel-haze-reach"'), k = html.indexOf('id="rng-haze-k"'), o = html.indexOf('id="sel-outside"');
  assert.ok(h > 0 && h < r && r < k && k < o, 'under haze, before outside');
  assert.ok(/<div class="srow sub"><label title="Haze reach&#10;[^"&]+\.&#10;• [^"]*">reach <select id="sel-haze-reach"><option value="map" selected>map only<\/option><option value="all">everywhere<\/option><\/select>/.test(html), 'reach: map only by default');
  assert.ok(/everywhere: [^"]*a camera far out past the border sees the map through/.test(html), 'its drawback said in a tooltip point');
  assert.ok(/\$\('sel-haze-reach'\)\.disabled = \$\('rng-haze-k'\)\.disabled = !hazeOn;/.test(js), 'disabled while the haze is off');
  assert.ok(/BullbaSky\.setMap\(FOG_U, \{ haze: hazeOn, reach: \$\('sel-haze-reach'\)\.value === 'all', k: skySlider\('rng-haze-k', BullbaSky\.HAZE_K\) \* \(skyOn \|\| !FOG_CFG \? 1 : BullbaSky\.hazeOnBlack\(FOG_CFG\.E, FOG_CFG\.y0\)\), far: farOn \}\);/.test(js));
});

// ---------------------------------------------------------------- the page's controls and the settings store
ok('Settings > Surroundings: the sky\'s and the fog\'s sliders with sky.js\'s ranges and defaults, remembered by the store; one fog for every material and the sky', () => {
  const set = html.indexOf('id="settings"'), sur = html.indexOf('id="set-surroundings"'), end = html.indexOf('</section>', sur);
  // 30.11 after 1.45: the ranges, steps and starting values are sky.js's alone - the HTML carries none; playback.js
  // skySliders writes them into the controls before the store binds (its default and Reset: the defaultValue)
  const sliders = /var SKY_SLIDERS = (\{[^}]*\});/.exec(js); assert.ok(sliders, 'SKY_SLIDERS');
  const SS = Function('return ' + sliders[1])();
  const fn = /  function skySliders\(get\) \{[\s\S]*?\n  \}\n/.exec(js); assert.ok(fn, 'skySliders');
  const els = {}; Function('BullbaSky', 'SKY_SLIDERS', fn[0] + '\nreturn skySliders;')(S, SS)(id => (els[id] = els[id] || { id }));
  assert.ok(js.indexOf('skySliders($);') > 0 && js.indexOf('skySliders($);') < js.indexOf('var settingStore = BullbaSettings.bind'), 'written before the store binds');
  [['rng-sky-hor', S.RAISE, 'sky-hor-v'], ['rng-sky-bright', S.BRIGHT, 'sky-bright-v'], ['rng-sky-mix', S.MIX, 'sky-mix-v'],
    ['rng-fog', S.FOG, 'fog-v'], ['rng-fog-start', S.FOG_START, 'fog-start-v'], ['rng-fog-grad', S.FOG_GRAD, 'fog-grad-v'],
    ['rng-fog-height', S.FOG_HEIGHT, 'fog-height-v'], ['rng-fog-sky', S.FOG_SKY, 'fog-sky-v'], ['rng-fog-bright', S.FOGB, 'fog-bright-v']].forEach(([id, R, v]) => {
    assert.ok(new RegExp('<input type="range" id="' + id + '">').test(html), id + ': no range or value of its own in the HTML');
    assert.ok(S[SS[id]] === R, id + ' takes ' + SS[id]);
    const e = els[id]; assert.deepStrictEqual([+e.min, +e.max, +e.step, +e.defaultValue, +e.value], [R.min, R.max, R.step, R.def, R.def], id);
    const at = html.indexOf('id="' + id + '"');
    assert.ok(at > set && at > sur && at < end && html.indexOf('id="' + v + '"') > 0, id + ' in Settings > Surroundings, its value beside it');
    assert.ok(new RegExp("\\$\\('" + id + "'\\)\\.oninput").test(js), id + ' handled');
    assert.ok(!/data-mod-setting|data-shared-setting/.test(new RegExp('<input type="range" id="' + id + '"[^>]*>').exec(html)[0]), id + ' remembered');
  });
  assert.strictEqual(S.BRIGHT.min, 0, 'the sky\'s brightness down to 0 (the user on 1.44: to match a black fog)');
  assert.ok(!/rng-sky-haze|sky-haze-v/.test(html) && !/\$\('rng-sky-haze'\)|uSkyHz/.test(js), 'the horizon haze slider gone (the fog\'s elevation rule covers it)');
  // every material: the fog chunk's own mode - the map's haze, the fog by the point's place, the rim fade - its settings
  // in the shared uniforms given to every material through three.js's ShaderLib (03.12)
  assert.ok(/surApply\( gl_FragColor\.rgb \)/.test(js) && /var FOG_U = BullbaSky\.uniforms\(\);/.test(js) &&
    /Object\.keys\(T\.ShaderLib\)\.forEach\(function \(k\) \{ Object\.assign\(T\.ShaderLib\[k\]\.uniforms, FOG_U\); \}\);/.test(js), 'the chunk reads the shared uniforms');
  assert.ok(js.indexOf('var FOG_U = BullbaSky.uniforms();') < js.indexOf('function setupHaze()'), 'given before any program is made');
  assert.ok(/vec4 a = sfAt\( c, w \);/.test(js) && /' col = mix\( col, a\.yzw, a\.x \); \}'/.test(js.replace(/ {2}col/g, ' col')), 'the fog in its layers\' colour');
  assert.ok(/vec3 behind = sfBehind\( normalize\( w \) \);/.test(js) && /else \{ if \( uSfMap\.x > 0\.5 \) col = mix\( col, behind, 1\.0 - exp\( - hazeOD\( c, w, uSfMap\.y, uSfMap\.z \) \) \)/.test(js), 'the haze into what lies behind');
  // the sky sphere: the look's haze band
  assert.ok(/sc \*= uSkyB;/.test(js) && /gl_FragColor = vec4\( sfSky\( sc, vec3\( sd\.x, sd\.y, - sd\.z \) \), 1\.0 \);/.test(js), 'the sphere under the haze band');
  assert.strictEqual((js.match(/BullbaSky\.FOG_GLSL\(FOG_CFG\)/g) || []).length, 2, 'the one fog in both shaders');
  assert.ok(!/fogOD|fogDens\(|skyLook|hazeFactor|fogNear\(|fogFar\(|surNear|skyFog/.test(js), 'no packed floats, no 1.46 formula left in the page');
  assert.ok(/var sur = \$\('sw-surround'\)\.checked, o = BullbaSky\.setLook\(FOG_U, look, \{ on: sur, sky: skyTexture \? mapData\.sky : null \}\);/.test(js) &&
    /drawLook\(fogLooks\.drawn\(\) \|\| slidersLook\(\)\);/.test(js) && /return BullbaSky\.sliderLook\(\{ sky: skyChoice,/.test(js) && /fogSky: skySlider\('rng-fog-sky', BullbaSky\.FOG_SKY\)/.test(js), 'the sliders one look, drawn by the one entry');
  ['rng-fog', 'rng-fog-start', 'rng-fog-grad', 'rng-fog-height', 'rng-fog-sky', 'rng-fog-bright', 'rng-sky-mix', 'rng-sky-bright'].forEach(id => {
    const m = new RegExp('<label title="([^"]*)">[^<]*<input type="range" id="' + id + '"').exec(html); assert.ok(m, id);
    assert.ok(/^[^&]+&#10;[^&]+\.&#10;• /.test(m[1]) && /experimental/i.test(m[1]), id + ': title, one sentence, points, experimental');
  });
});
function options(id) {
  const m = new RegExp('<select id="' + id + '"[^>]*>([\\s\\S]*?)</select>').exec(html); assert.ok(m, id);
  return [...m[1].matchAll(/<option value="([^"]*)"( selected)?>/g)].map(x => ({ value: x[1], selected: !!x[2] }));
}
// 29.11 after 1.44 (the user): one quick switch on the top line in the sky choice's place; the choice the first row of
// Settings > Surroundings
ok('top line: the surroundings switch, off by default; the sky choice off / drawn / game at the head of Settings > Surroundings', () => {
  const sw = /<label title="([^"]*)"><input type="checkbox" id="sw-surround"( checked)?> surroundings<\/label>/.exec(html);
  assert.ok(sw && !sw[2], 'the switch, off by default');
  assert.ok(/^Surroundings \(experimental\)&#10;[^&]+\.&#10;• /.test(sw[1]), 'title, one sentence, points: ' + (sw && sw[1].slice(0, 80)));
  // in the top line's quick-settings slot (BACKLOG 171: playback.html #tl-parts, taken in by playback.js buildTopLine)
  const top = html.indexOf('<span class="tl-pair" id="tl-surround">'), at = html.indexOf('id="sw-surround"'), set = html.indexOf('<div id="settings"');
  assert.ok(top > 0 && at > top && at < set && /slot: \['tl-surround', 'tl-foliage', 'tl-tint'\]/.test(js), 'in the top line');
  const o = options('sel-sky');
  assert.deepStrictEqual(o.map(x => x.value), ['off', 'drawn', 'game']);
  assert.deepStrictEqual(o.filter(x => x.selected).map(x => x.value), ['off']);
  const sur = html.indexOf('id="set-surroundings"'), sky = html.indexOf('id="sel-sky"');
  assert.ok(sky > sur && sky < html.indexOf('id="rng-fog"'), 'the first row of Surroundings');
  assert.ok(!/id="sw-sky"/.test(html) && !/\$\('sw-sky'\)/.test(js), 'no sky checkbox left');
  assert.ok(/#sw-surround, #rng-foliage/.test(js) && !/#sel-sky, #rng-foliage/.test(js), 'the store keeps the switch (the choice inside #settings)');
  assert.ok(/\$\('sw-surround'\)\.onchange = function \(\) \{ if \(skyMesh\) applySky\(\); \};/.test(js), 'handled');
  // off: no sky, no fog, no far relief - and so no far pass (fitDepth: no sky, no layer on)
  assert.ok(/skyMode = o\.mode; skyOn = skyMode !== 'off';/.test(js) && /farOn = sur && \$\('sw-far'\)\.checked && farLayers\.length > 0;/.test(js) && /on: sur/.test(js), 'the switch gates all three');
  assert.ok(/sky: !!\(skyMesh && skyOn\)/.test(js) && /on: farOn \}/.test(js), 'the depth split sees only what is shown');
  // 29.11 after 1.44 (the user): the "?" no longer lists the top line's elements - in help mode each explains itself on a click
  assert.ok(/<label title="Surroundings[^"]*"><input type="checkbox" id="sw-surround">/.test(html), 'help mode explains it on a click (its own words)');
  assert.ok(html.indexOf('playback/sky.js') > 0 && html.indexOf('playback/sky.js') < html.indexOf('playback/playback.js'), 'sky.js before playback.js');
});
ok('Settings: the outside extent in the block Load, 60 m by default', () => {
  const o = options('sel-extent');
  assert.deepStrictEqual(o.map(x => x.value), ['border', 'chunks']);
  assert.deepStrictEqual(o.filter(x => x.selected).map(x => x.value), ['border']);
  // 22.12: with every control that has a load of its own, in Settings > Load, named by itself
  const b = html.indexOf('id="sel-extent"'), load = html.indexOf('id="set-load"'), lab = html.lastIndexOf('<label', b);
  assert.ok(load > 0 && b > load && html.slice(lab, b).indexOf('beyond the border') > 0 && html.indexOf('</section>', load) > b, 'in Load, its own row');
  assert.ok(/extent: settingStore\.peek\(\$\('sel-extent'\)\) === 'chunks'/.test(js), 'the map asked for with the stored extent');
});
ok('Settings: the far relief switch in the block Load, on by default (22.12: cheap), remembered, its tooltip marked experimental', () => {
  const m = /<label title="([^"]*)"><input type="checkbox" id="sw-far"( checked)?> far relief<\/label>/.exec(html);
  assert.ok(m, 'the switch'); assert.ok(m[2], 'on by default');
  // the user's Load block showed it unticked and locked while the default fog look drew the relief: the switch alone rules
  assert.ok(/farOn = sur && \$\('sw-far'\)\.checked && farLayers\.length > 0;/.test(js) && !/FOG_LOOK_SET = \[[^\]]*'sw-far'/.test(js), 'the switch rules under every fog look');
  assert.ok(/^Far relief \(experimental\)&#10;[^&]+\.&#10;• /.test(m[1]), 'title, one sentence, then points: ' + m[1].slice(0, 80));
  const load = html.indexOf('id="set-load"'), sw = html.indexOf('id="sw-far"');
  assert.ok(load > 0 && sw > load && sw < html.indexOf('</section>', load), 'in Settings > Load');
  assert.ok(/\$\('sw-far'\)\.onchange = function \(\) \{ setFar\(this\.checked\); \}/.test(js), 'handled');
  assert.ok(html.indexOf('playback/far-relief.js') > 0 && html.indexOf('playback/far-relief.js') < html.indexOf('playback/playback.js'), 'far-relief.js before playback.js');
  assert.ok(/buildTerrain\(mapData\.terrain\); buildFar\(mapData\.far, mapData\.backdrop, mapData\.farFlora\);/.test(js), 'built after the ground');
  // 22.12: the forest and houses on it, its density right under it, the game's own by default
  const f = /<div class="srow sub"><label title="([^"]*)">far forest <input type="range" id="rng-far-flora" min="0" max="100" step="5" value="100"><\/label> <span id="far-flora-v" class="dim val">100 %<\/span><\/div>/.exec(html);
  assert.ok(f && /^Far forest&#10;[^&]+\.&#10;• 100 % \(default\)/.test(f[1]) && html.indexOf('id="rng-far-flora"') > sw && html.indexOf('id="rng-far-flora"') < html.indexOf('id="rng-fog"'), 'far forest under it');
  assert.ok(/\$\('rng-far-flora'\)\.oninput = setFarFlora;/.test(js) && /farFlora: M\.farFlora \|\| null/.test(js));
  assert.ok(/far: A\.far \|\| null/.test(js), 'the arena record\'s far relief reaches the map data');
  assert.ok(/uSfMap\.w > 0\.5 \? smoothstep\( ' \+ num\(farFade\[0\]\)/.test(js), 'the rim fade takes the relief\'s range while it is shown');
});
ok('far-relief.js: usable records, the fade to the cascade\'s nearest edge, linear colours, the mesh hidden and shadowless', () => {
  vm.runInThisContext(read('web/playback/far-relief.js'), { filename: 'far-relief.js' });
  const FR = globalThis.BullbaFarRelief, far = { pos: new Float32Array(9), col: new Uint8Array([255, 0, 128, 0, 0, 0, 0, 0, 0]), idx: new Uint16Array([0, 1, 2]), verts: 3, tris: 1,
    cascade: [-2800, -15, -2800, 2800, 400, 2800] };
  assert.ok(FR.usable(far) && !FR.usable(null) && !FR.usable({ verts: 0 }));
  // 29.11 after 1.43: only the outer edge (the fog does the rest): from 0.6 of the reach
  assert.deepStrictEqual(FR.fade(60, far, [-500, -500, 500, 500]), [1380, 2300]);
  assert.deepStrictEqual(FR.fade(1800, far, [-500, -500, 500, 500]), [1800, 2300], 'never before the built margin');
  assert.deepStrictEqual(FR.fade(60, far, [-500, -500, 300, 500]), [1380, 2300], 'the nearest edge');
  const c = FR.colours(far.col); assert.ok(Math.abs(c[0] - 1) < 1e-6 && c[1] === 0 && Math.abs(c[2] - Math.pow(128 / 255, 2.2)) < 1e-6);
  class Attr { constructor(a, n) { this.array = a; this.itemSize = n; } }
  const T = { BufferAttribute: Attr, BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } setIndex(a) { this.index = a; } computeVertexNormals() { this.normals = true; } computeBoundingSphere() {} },
    MeshLambertMaterial: class { constructor(o) { Object.assign(this, o); } }, Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; } } };
  const u = { value: 1 }, mesh = FR.mesh(T, far, u);
  assert.ok(mesh.visible === false && mesh.castShadow === false && mesh.receiveShadow === false && mesh.geometry.normals);
  assert.ok(mesh.material.vertexColors && mesh.material.polygonOffset);
  const sh = { uniforms: {}, fragmentShader: 'a\n#include <color_fragment>\nb' }; mesh.material.onBeforeCompile(sh);
  assert.strictEqual(sh.uniforms.uOutside, u, 'the ground\'s own outside uniform');
  assert.ok(/uOutside > 0\.5/.test(sh.fragmentShader) && /uniform float uOutside;/.test(sh.fragmentShader));
  // the far ring (cascade 1): the fade then completes at ITS nearest edge
  const ring = Object.assign({}, far, { ring: Object.assign({}, far, { cascade: [-21000, -20, -21000, 21000, 1100, 21000] }) });
  assert.ok(FR.ringUsable(ring) && !FR.ringUsable(far));
  assert.deepStrictEqual(FR.fade(60, ring, [-500, -500, 500, 500]), [12300, 20500]);
  assert.strictEqual(FR.mesh(T, ring.ring, u, 'far ring').name, 'far ring');
  // 29.11 after 1.43: with the game's ground colour (a ring's tex) - a mipmapped picture by the vertex's place in the
  // cascade's box (row 0 north), no vertex colours
  const palette = Array.from({ length: 16 }, (_, i) => [i * 10, 100, 255 - i]);
  const tex = { w: 2, h: 2, tiles: new Uint16Array([255 | 9 << 8 | 2 << 12, 0 | 9 << 8 | 2 << 12, 204 | 1 << 8 | 11 << 12, 128]), palette, box: [-2800, -15, -2800, 2800, 400, 2800] };
  assert.ok(FR.texUsable(tex) && !FR.texUsable(null) && !FR.texUsable(Object.assign({}, tex, { tiles: new Uint16Array(3) })));
  // 22.12: the colour made here, of the two tiles' means by their share
  assert.deepStrictEqual(Array.from(FR.baked(tex)).slice(0, 12), [90, 100, 246, 255, 20, 100, 253, 255, 30, 100, 252, 255], 'tile 9 whole, tile 2 whole, 0.8 of tile 1 and 0.2 of tile 11');
  assert.deepStrictEqual(FR.texUv(tex, -2800, 2800), [0, 0], 'the north-west corner at the picture\'s first texel');
  assert.deepStrictEqual(FR.texUv(tex, 0, -2800), [0.5, 1]);
  const T2 = Object.assign({}, T, { DataTexture: class { constructor(d, w, h) { this.image = { data: d, width: w, height: h }; } }, Vector4: class { constructor(...a) { this.a = a; } }, RGBAFormat: 1023, RGFormat: 1030, NearestFilter: 3, SRGBColorSpace: 'srgb', LinearMipmapLinearFilter: 1, LinearFilter: 2 });
  const tm = FR.mesh(T2, Object.assign({}, far, { pos: new Float32Array([-2800, 0, 2800, 2800, 0, 2800, 0, 0, -2800]), tex }), u);
  assert.ok(!tm.material.vertexColors && tm.material.map && tm.material.map.generateMipmaps && tm.material.map.colorSpace === 'srgb');
  assert.ok(tm.geometry.attributes.uv && !tm.geometry.attributes.color && tm.material.map.image.data.length === 16);
  assert.deepStrictEqual(Array.from(tm.geometry.attributes.uv.array), [0, 0, 1, 0, 0.5, 1]);
  // 22.12: the shading by the height map's normals and the tiles' patterns, in the shader three.js itself gives
  // (assembled, not compiled: no WebGL here); without them the plain picture as before
  globalThis.self = globalThis; const TH = require(path.join(ROOT, 'web/vendor/three.min.js')), prog = m => {
    const s = { uniforms: {}, vertexShader: TH.ShaderLib.lambert.vertexShader, fragmentShader: TH.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(s); return s;
  }, whole = Object.assign({}, far, { pos: new Float32Array(9), tex, tile: 90, nrm: { w: 2, h: 2, d: new Uint8Array(8).fill(128) } });
  const lin = palette.map((p, i) => i === 3 ? null : p.map(v => v / 255)), gm = FR.mesh(TH, whole, u, 'x', { tex: { isTexture: true }, lin }).material, gs = prog(gm);
  assert.deepStrictEqual([mesh.material, tm.material, gm].map(m => m.customProgramCacheKey()), ['far148', 'far148t', 'far148tng'], 'a program each');
  ['uFarNrm', 'uFarIdx', 'uFarTile', 'uFarLin', 'uFarAt', 'uOutside'].forEach(n => {
    assert.ok(gs.uniforms[n] && 'value' in gs.uniforms[n], n + ' given'); assert.strictEqual((gs.fragmentShader.match(new RegExp('uniform \\w+ ' + n + '\\b', 'g')) || []).length, 1, n + ' declared once');
  });
  const at = s => { const i = gs.fragmentShader.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('#include <map_fragment>') < at('uFarIdx, vMapUv') && at('uFarIdx, vMapUv') < at('uOutside > 0.5') && at('#include <normal_fragment_maps>') < at('normal = normalize((viewMatrix') && at('normal = normalize((viewMatrix') < at('#include <lights_lambert_fragment>'), 'picture, pattern, dimming; the normal before the light');
  assert.ok(/varying vec3 vFarP;/.test(gs.vertexShader) && /vFarP = position;/.test(gs.vertexShader));
  assert.ok(!/undefined|NaN|\(\d+,/.test(gs.fragmentShader.replace(/#include[^\n]*/g, '')), 'numbers written as floats');
  assert.deepStrictEqual(Array.from(gs.uniforms.uFarIdx.value.image.data), [9, 255, 9, 0, 1, 255, 0, 5], 'the leading tile, how much its pattern shows');
  assert.strictEqual(gs.uniforms.uFarLin.value[9], 0, 'a tile without a pattern shows none');
  assert.ok(!prog(tm.material).uniforms.uFarNrm);
});
// 29.11 (BACKLOG 148, the user: what lies 21 km away must not share the depth of what lies 3 m away): the far scenery in a
// pass of its own, the map's pass fitted to the map
ok('depth by distance: the step of a 24-bit depth buffer is set by the near plane, hardly by the far one', () => {
  const FR = globalThis.BullbaFarRelief, near = (a, b, e) => Math.abs(a - b) < e;
  assert.ok(near(FR.depthStep(1000, 0.25, 4000), 1e6 / (0.25 * 16777216) * (3999.75 / 4000), 1e-12));
  const a = FR.depthStep(1600, 0.25, 4000), b = FR.depthStep(1600, 0.25, 1800);
  assert.ok(a > 0.6 && a < 0.62 && (a - b) / a < 1e-4, a + ' / ' + b);   // the far plane 4 000 -> 1 800 m: under 0.01 %
  assert.ok(near(FR.depthStep(1600, 10, 1800) * 40, a, 0.01), 'the near plane 0.25 -> 10 m: 40 times finer');
  assert.ok(FR.depthStep(21000, 0.25, 30000) > 100, 'one range for both: a step of over 100 m at 21 km');
});
ok('depth by distance: the passes\' planes from the camera, the map and the far layers', () => {
  const FR = globalThis.BullbaFarRelief, k = Math.sqrt(1 + 0.52 ** 2 + 0.92 ** 2);
  const map = [-560, -11, -560, 560, 154, 560], c0 = { ext: [-2800, -27, -2800, 2800, 206, 2800], hole: [-520, -520, 520, 520], on: true },
    c1 = { ext: [-21000, -35, -21000, 21000, 1100, 21000], hole: [-2400, -2400, 2400, 2400], on: true };
  // a camera low on the map, sky off, relief off: one pass, near at the ground's 0.25 m, far to the map's far corner + 200 m
  let s = FR.split({ p: [0, 5, 0], k, map, clear: 0, sky: false, fogEnd: 2600, skyR: 3000 }, [Object.assign({}, c0, { on: false }), Object.assign({}, c1, { on: false })]);
  assert.strictEqual(s.far, null); assert.strictEqual(s.main[0], 0.25);
  assert.ok(Math.abs(s.main[1] - (Math.hypot(560, 149, 560) + 200)) < 1e-6, String(s.main));
  // the relief on and the sky on, the camera over the map: both layers in the far pass, the map's far plane unchanged
  s = FR.split({ p: [0, 5, 0], k, map, clear: 0, sky: true, fogEnd: null, skyR: 3000 }, [c0, c1]);
  assert.deepStrictEqual(s.inFar, [true, true]); assert.deepStrictEqual(s.shown, [true, true]);
  assert.ok(Math.abs(s.main[1] - (Math.hypot(560, 149, 560) + 200)) < 1e-6);
  assert.ok(Math.abs(s.far[0] - 520 / k) < 1e-6 && s.far[1] > Math.hypot(21000, 1095, 21000), String(s.far));
  assert.ok(FR.depthStep(21000, s.far[0], s.far[1]) < 0.2, 'the far ring resolved to under 20 cm at 21 km');
  assert.ok(s.skyR / k >= s.far[0] && s.skyR <= s.far[1], 'the sky sphere inside the far planes');
  // the camera beyond cascade 0's hole (over the map's rim): cascade 0 drawn in the map's pass, its far plane grown to it
  s = FR.split({ p: [540, 30, 0], k, map, clear: 0, sky: true, fogEnd: null, skyR: 3000 }, [c0, c1]);
  assert.deepStrictEqual(s.inFar, [false, true]); assert.ok(s.main[1] > Math.hypot(3340, 57, 2800), String(s.main));
  // a camera high above the map: the map's near plane rises with its clearance, to 10 m at most
  s = FR.split({ p: [0, 700, 0], k, map, clear: 100, sky: true, fogEnd: null, skyR: 3000 }, [c0, c1]);
  assert.strictEqual(s.main[0], FR.NEAR_CAP);
  s = FR.split({ p: [0, 164, 0], k, map, clear: 6, sky: false, fogEnd: null, skyR: 3000 }, [c0, c1]);
  assert.ok(Math.abs(s.main[0] - 10 / k) < 1e-9, 'the box\'s 10 m beat the 6 m clearance: ' + s.main[0]);
  // the linear fog to black: a layer wholly beyond its end is not drawn (nothing but black to draw)
  s = FR.split({ p: [0, 5, 0], k, map, clear: 0, sky: false, fogEnd: 2000, skyR: 3000 }, [c0, c1]);
  assert.deepStrictEqual(s.shown, [true, false]);
  // the sky alone: a far pass for the sphere only
  s = FR.split({ p: [0, 5, 0], k, map, clear: 0, sky: true, fogEnd: null, skyR: 3000 }, [Object.assign({}, c0, { on: false })]);
  assert.ok(s.far && s.skyR === 3000 && s.far[1] >= 3000);
});
ok('depth by distance, a map with its own mountains: two ranges of the far scene, the map\'s own as sharp as without them', () => {
  const FR = globalThis.BullbaFarRelief, k = 1.45, map = [-600, -11, -600, 600, 154, 600], ext = [[-9880, -200, -4678, -307, 5300, 11978], [-15728, -900, 3839, -1753, 5000, 20015]];
  const v = (p, o) => Object.assign({ p, k, map, clear: 0, sky: true, fogEnd: null, skyR: 3000 }, o), alone = (w) => FR.split(w, []);
  let w = v([0, 5, 0]), s = FR.slices(w, ext, 0);
  assert.deepStrictEqual(s.main, alone(w).main); assert.ok(s.far[0] < s.main[1] && s.far[0] > 0.95 * s.main[1], 'the ranges overlap: ' + s.far + ' / ' + s.main);
  assert.ok(s.far[1] > Math.hypot(15728, 20015) && FR.depthStep(16000, s.far[0], s.far[1]) < 0.1); assert.ok(s.skyR / k >= s.far[0] && s.skyR <= s.far[1]);
  w = v([0, 700, 0], { clear: 100 }); assert.deepStrictEqual(FR.slices(w, ext, 100).main, alone(w).main, 'high above the map');
  // out over the mountains: the map's near plane comes down only as far as they are near
  w = v([-3000, 900, 2000], { clear: 100 }); assert.strictEqual(FR.slices(w, ext, 100).main[0], 10); assert.strictEqual(FR.slices(w, ext, 0).main[0], 0.25); assert.strictEqual(FR.slices(w, ext, 5.8).main[0], 4);
  // the relief off: as a map without mountains
  assert.deepStrictEqual([FR.slices(w, [], 0).main, FR.slices(w, [], 0).far], [alone(w).main, alone(w).far]);
  // the linear fog to black ends the drawing; no sky and nothing beyond the map's range: no far pass
  assert.strictEqual(FR.slices(v([0, 5, 0], { sky: false, fogEnd: 900 }), ext, 0).far, null);
});
ok('depth by distance: the clearance grid takes the highest ground within 120 m less 100 m, at most 100 m', () => {
  const FR = globalThis.BullbaFarRelief, t = { x0: -100, z0: -100, cell: 2, nx: 101, nz: 101, hmin: 0 }, h = new Uint16Array(101 * 101);
  h[50 * 101 + 50] = 5000;   // 50 m at the centre
  const g = FR.topGrid(t, h);
  assert.strictEqual(g.c, 50); assert.strictEqual(Math.max.apply(null, Array.from(g.top)), 50);
  assert.strictEqual(FR.clearance(g, [0, 400, 0]), 100); assert.strictEqual(FR.clearance(g, [0, 180, 0]), 30); assert.strictEqual(FR.clearance(g, [0, 120, 0]), 0);
  assert.strictEqual(FR.clearance(g, [5000, 10, 5000]), 100, 'off the map: nothing of it within reach');
});
ok('the page draws the far pass first, then the map with the depth cleared; the sky in the far pass', () => {
  assert.ok(/farScene\.add\(skyMesh\)/.test(js) && !/\bscene\.add\(skyMesh\)/.test(js), 'the sky sphere in the far scene');
  const d = js.slice(js.indexOf('function drawView()'), js.indexOf('function drawView()') + 2500);
  assert.ok(/function farSlice\(range\) \{[^}]*renderer\.render\(farScene, farCam\); \}/.test(js), 'one range of the far scene');
  const far = d.indexOf('if (S.far) farSlice(S.far)'), keep = d.indexOf('renderer.autoClearColor = !S.far');
  assert.ok(far > 0 && keep > far && d.indexOf('} else renderer.render(scene, camera);', keep) > 0, 'far pass, then the map without clearing the colour');
  // 22.12: with a map's own mountains the far scene again in the map's range, then the map into the same depth
  const own = d.indexOf('farSlice(S.main)'); assert.ok(own > keep && d.indexOf('renderer.autoClearColor = renderer.autoClearDepth = false; renderer.render(scene, camera); renderer.autoClearDepth = true;') > own);
  assert.ok(/fitDepth\(\); if \(shotView\) shotView\.paint\(t, now\); cutUpdate\(\); drawView\(\);/.test(js), 'the frame draws the view');
  assert.strictEqual((js.match(/renderer\.render\(scene, camera\)/g) || []).length, 3, 'only drawView draws the scene by the camera');
});
ok('the settings store keeps, restores and resets both choices; a stored sky switch is not read', () => {
  const ls = {}, win = { localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } },
    addEventListener() {}, setTimeout: () => 1, clearTimeout() {} };
  const ctx = { window: win, document: { addEventListener() {} } }; ctx.window.window = win; vm.createContext(ctx);
  vm.runInContext(read('web/settings-store.js'), ctx);
  const BS = ctx.window.BullbaSettings || ctx.BullbaSettings;
  function select(id) {
    const opts = options(id).map(o => ({ value: o.value, defaultSelected: o.selected }));
    const sel = opts.find(o => o.defaultSelected) || opts[0], ran = [];
    return { id, tagName: 'SELECT', type: 'select-one', options: opts, value: sel.value, ran,
      querySelector: q => (q === 'option[selected]' ? opts.find(o => o.defaultSelected) || null : null),
      addEventListener() {}, onchange() { ran.push(this.value); } };
  }
  const mk = () => { const sky = select('sel-sky'), ext = select('sel-extent'); return { sky, ext, st: BS.bind({ key: 'k', version: 7, controls: [sky, ext] }) }; };
  ls.k = JSON.stringify({ v: 7, values: { 'sw-sky': false, 'sel-extent': 'chunks' } });
  let p = mk();
  assert.strictEqual(p.st.peek(p.ext), 'chunks', 'peek before restore (the map is asked for with it)');
  p.st.restore();
  assert.strictEqual(p.sky.value, 'off', 'a stored sky switch is not read: the new default holds');
  assert.strictEqual(p.ext.value, 'chunks'); assert.deepStrictEqual(p.ext.ran, ['chunks'], 'the handler runs once with it');
  p.sky.value = 'drawn'; p.st.saveNow();
  p = mk(); p.st.restore();
  assert.strictEqual(p.sky.value, 'drawn'); assert.strictEqual(p.ext.value, 'chunks');
  p.st.reset();
  assert.strictEqual(p.sky.value, 'off'); assert.strictEqual(p.ext.value, 'border'); assert.ok(!('k' in ls), 'reset clears the box');
  ls.k = JSON.stringify({ v: 7, values: { 'sel-sky': 'blue', 'sel-extent': 'far' } });
  p = mk(); p.st.restore();
  assert.strictEqual(p.sky.value, 'off'); assert.strictEqual(p.ext.value, 'border');
});

// ---------------------------------------------------------------- the map builder on Fjords
const FIX = path.join(ROOT, 'tests', 'fixtures-local', 'far-backdrop-2026-11-29', '33_fjord');
if (!fs.existsSync(path.join(FIX, 'manifest.js'))) { console.log('SKIP the builder checks: the Fjords copy is not on this machine (tests/far_backdrop_fixture.py makes it)'); console.log('# ' + passed + ' passed'); process.exit(0); }
['mapbuild.js', 'mapbuild9.js'].forEach(f => vm.runInThisContext(read('web/playback/' + f), { filename: f }));
const MB = globalThis.MapBuild;
function loadRaw(dir) {
  const raw = new MB.Raw(), D = dir || FIX;
  const ctx = { MapRaw: { put: (n, s) => raw.put(n, s), manifest: m => { raw.manifest = m; } } }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(D, 'manifest.js'), 'utf8'), ctx);
  raw.manifest.parts.forEach(p => vm.runInContext(fs.readFileSync(path.join(D, p), 'utf8'), ctx));
  raw.loadRes = e => { throw new Error('not in the parts: ' + e.path); };
  return raw;
}
// placed visual instances and plants whose max(|x|, |z|) lies in (lo, hi]
function strip(map, lo, hi) {
  const inS = (x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)); return d > lo && d <= hi; };
  let vis = 0, trees = 0;
  map.visual.forEach(r => { const m = r.m; if (!m) return; for (let q = 0; q < m.length; q += 12) if (inS(m[q + 9], m[q + 11])) vis++; });
  (map.trees.groups || []).forEach(g => { const m = g.m; if (!m) return; for (let q = 0; q < m.length; q += 12) if (inS(m[q + 9], m[q + 11])) trees++; });
  return { vis, trees };
}

(async () => {
  const man = loadRaw().manifest;
  ok('the raw set is the mod\'s new format and lists the sky panorama', () => {
    assert.strictEqual(man.version, 7);
    // 29.11 after 1.43 (format 7): the outland's tile maps and the tiles they index, cut to 64 px
    [0, 1].forEach(k => { const t = man.files.find(x => x.name === 'outland/tile_' + k + '.png'); assert.ok(t && /tile_map_cascade_/.test(t.path) && t.box, 'tile map ' + k); });
    const tl = man.files.filter(x => /^outland\/tiles\/\d\.dds$/.test(x.name));
    assert.strictEqual(tl.length, 8); assert.ok(tl.every(x => x.size < 8000 && /00_all_outland_tiles\//i.test(x.path)), JSON.stringify(tl.map(x => x.size)));
    const o = man.files.find(x => x.name === 'outland/height_0.png'); assert.ok(o, 'the outland\'s near cascade listed');
    assert.deepStrictEqual(Array.from(o.box), [-2800, -215, -2800, 2800, 400, 2800]); assert.ok(/outland\/height_map_cascade_0\.png$/.test(o.path));
    const o1 = man.files.find(x => x.name === 'outland/height_1.png'); assert.ok(o1, 'the outland\'s far cascade listed (29.11, still format 6)');
    assert.deepStrictEqual(Array.from(o1.box), [-21000, -200, -21000, 21000, 1100, 21000]); assert.ok(/outland\/height_map_cascade_1\.png$/.test(o1.path));
    const f = man.files.find(x => x.name === 'sky.dds'); assert.ok(f, 'sky.dds listed');
    assert.ok(/skyboxes\/.*forward\.dds$/i.test(f.path), f.path);
  });
  const t0 = Date.now(), wide = await MB.build(loadRaw(), { gameplay: 'ctf', minimapFit: false, cache: null, extent: 'chunks' }), tw = Date.now() - t0;
  const t1 = Date.now(), def = await MB.build(loadRaw(), { gameplay: 'ctf', minimapFit: false, cache: null }), td = Date.now() - t1;
  const sd = strip(def.map, 560, 700), sw = strip(wide.map, 560, 700);
  console.log('# 560-700 m: default ' + JSON.stringify(sd) + ', map\'s end ' + JSON.stringify(sw) + '; build ' + td + ' / ' + tw + ' ms');
  ok('the default extent: the box + 60 m; no plant between 560 and 700 m, and of the objects standing there only those that reach into the box (22.12), none more than 60 m past it', () => {
    assert.deepStrictEqual(def.arena.box, [-560, -560, 560, 560]); assert.strictEqual(def.arena.extent, 'border');
    assert.strictEqual(sd.trees, 0, JSON.stringify(sd));
    let past = 0; def.map.visual.forEach(r => { for (let k = 0; k < r.n; k++) {
      const m = r.m.subarray(k * 12, k * 12 + 12), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (let c = 0; c < 8; c++) { const p = [0, 1, 2].map(a => r.pmin[a] + (c >> a & 1) * r.prange[a]); [0, 2].forEach((a, i) => { const v = p[0] * m[a] + p[1] * m[3 + a] + p[2] * m[6 + a] + m[9 + a]; lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }); }
      if (Math.max(Math.abs(m[9]), Math.abs(m[11])) > 560) { past++; assert.ok(lo[0] <= 560 && hi[0] >= -560 && lo[1] <= 560 && hi[1] >= -560, r.name + ' lies beyond ' + lo + ' ' + hi); }
      assert.ok(r.destructible || Math.max(-lo[0], -lo[1], hi[0], hi[1]) <= 621, r.name + ' ' + lo + ' ' + hi);
    } }); assert.strictEqual(past, sd.vis);
  });
  ok('the extent "map\'s end": the chunks\' box, objects and trees between 560 and 700 m kept', () => {
    assert.deepStrictEqual(wide.arena.box, [-700, -700, 700, 700]); assert.strictEqual(wide.arena.extent, 'chunks');
    assert.ok(sw.vis > 50 && sw.trees > 100, JSON.stringify(sw));
    assert.ok(wide.arena.terrain.nx > def.arena.terrain.nx);
    // 29.11: its east and north lines (+700 m, on the next chunk, which is not there) read inside the last chunk - not the
    // map's lowest height (a 2 m wall down at those ends before)
    const t = wide.arena.terrain; let low = 0;
    for (let j = 0; j < t.nz; j++) if (t.heights[j * t.nx + t.nx - 1] === 0) low++;
    for (let i = 0; i < t.nx; i++) if (t.heights[(t.nz - 1) * t.nx + i] === 0) low++;
    assert.ok(low < 3, 'samples at the lowest height on the +700 m lines: ' + low);
  });
  ok('the two maps are stored apart: the default keeps its keys, the wide one carries ~chunks', () => {
    const a = MB.keys(man, 'ctf'), b = MB.keys(man, 'ctf', 'chunks');
    assert.ok(a.map !== b.map && a.arena !== b.arena && /~chunks$/.test(b.arena) && !/~/.test(a.arena));
  });
  ok('the game\'s sky: 4096x1024 DXT1 blocks, the rotation of environment.xml, colours in range', () => {
    const s = def.arena.sky; assert.ok(s, 'arena.sky');
    assert.strictEqual(s.w, 4096); assert.strictEqual(s.h, 1024); assert.strictEqual(s.bc1.length, 4096 * 1024 / 2);
    const px = MB.decodeColour(s.bc1, { bw: 1024, bh: 256, bs: 8, off: 0 });
    assert.strictEqual(px.W, 4096); assert.strictEqual(px.H, 1024);
    assert.ok(Math.abs(Math.hypot(s.row0[0], s.row0[1]) - 1) < 1e-3 && Math.abs(s.row0[0] - 0.69) < 0.01, String(s.row0));
    [s.zen, s.band, s.below].forEach(c => assert.ok(c && c.every(v => v >= 0 && v <= 1), String(c)));
    assert.ok(s.zen[2] > s.below[2], 'the sky above brighter than the ground below');
    assert.strictEqual(S.mode('game', s), 'game');
    assert.strictEqual(s.v0, S.HORIZON_V, 'the colour bands sampled at sky.js\'s horizon row (one owner)');
  });
  // the far relief: the hole under the map's own ground, its rim below that ground, its size
  function farChecks(name, A, raw) {
    const F = A.far, b = A.box, P = F.pos, I = F.idx, t = A.terrain;
    assert.ok(F, name + ': arena.far');
    assert.ok(F.verts > 1000 && F.verts < 16000 && F.tris > 4000 && F.tris < 32000, name + ' ' + F.verts + ' / ' + F.tris);
    assert.strictEqual(I.length, F.tris * 3); assert.ok(I instanceof Uint16Array);
    const hMap = (x, z) => { const i = Math.round((x - t.x0) / t.cell), j = Math.round((z - t.z0) / t.cell); return t.hmin + t.heights[Math.min(t.nz - 1, j) * t.nx + Math.min(t.nx - 1, i)] / 100; };
    const s = MB.FAR.step, inner = [b[0] + s * 0.99, b[1] + s * 0.99, b[2] - s * 0.99, b[3] - s * 0.99];
    let edge = 0, strip = 0, lo = Infinity, hi = -Infinity;
    for (let k = 0; k < I.length; k += 3) {
      const cx = (P[3 * I[k]] + P[3 * I[k + 1]] + P[3 * I[k + 2]]) / 3, cz = (P[3 * I[k] + 2] + P[3 * I[k + 1] + 2] + P[3 * I[k + 2] + 2]) / 3;
      assert.ok(!(cx > inner[0] && cx < inner[2] && cz > inner[1] && cz < inner[3]), name + ': a triangle in the hole at ' + cx + ',' + cz);
    }
    for (let k = 0; k < F.verts; k++) {
      const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2], d = Math.max(b[0] - x, x - b[2], b[1] - z, z - b[3]);
      lo = Math.min(lo, x, z); hi = Math.max(hi, x, z);
      if (d > 1e-3) continue;
      assert.ok(y <= hMap(x, z) - 0.49, name + ': rim vertex above the map at ' + x + ',' + z + ': ' + y + ' / ' + hMap(x, z));
      if (d > -1e-3) edge++; else strip++;
    }
    assert.ok(edge > 100 && strip > 80, name + ' edge ' + edge + ' strip ' + strip);
    assert.deepStrictEqual([lo, hi], [F.cascade[0], F.cascade[3]], name + ': to the cascade\'s edge');
    assert.ok(F.col.length === F.verts * 3, 'the vertex colours stay (the fallback)');
    // 29.11 after 1.43: the game's ground colour of the outland - display bytes in range, not one colour; 22.12: 1024 a
    // side, the tiles themselves kept (their pictures, their size on the ground), the normals of the height map
    const X = F.tex, C = globalThis.BullbaFarRelief.baked(X); assert.ok(X && X.w === 1024 && X.h === 1024 && X.tiles.length === 1024 * 1024 && C.length === 4 * 1024 * 1024 && /^the outland's tile maps/.test(F.colour), name + ' ' + F.colour);
    assert.deepStrictEqual(Array.from(X.box), Array.from(F.cascade), name + ': over the cascade\'s box');
    const seen = new Set(); for (let q = 0; q < C.length; q += 4 * 997) seen.add(C[q] + ',' + C[q + 1] + ',' + C[q + 2]);
    assert.ok(seen.size > 20, name + ': ' + seen.size + ' colours');
    assert.ok(X.palette.length === 16 && X.palette.every(p => p && p.every(v => v >= 0 && v <= 255)), JSON.stringify(X.palette));
    assert.ok(F.tile >= 30 && F.tile <= 200 && F.ring.tile >= 700 && F.tiles.n >= 7 && F.tiles.lin.length >= 7 && F.tiles.levels[0].w === F.tiles.size, name + ' tiles of ' + F.tile + ' / ' + F.ring.tile + ' m');
    assert.ok(F.nrm.d.length === F.nrm.w * F.nrm.h * 2 && F.ring.nrm.d.length === F.ring.nrm.w * F.ring.nrm.h * 2);
    return { verts: F.verts, tris: F.tris, rim: F.rim };
  }
  // the far ring (cascade 1, 29.11): a hole under cascade 0's box, its strip under cascade 0 sunk below cascade 0's mesh,
  // its size, to its own cascade's edge
  function ringChecks(name, A) {
    const F = A.far, R = F.ring, P = R.pos, I = R.idx, c = R.cascade, b = R.box, h = R.hole;
    assert.ok(R && R.verts > 1000 && R.verts < 16000 && R.tris > 2000 && R.tris < 32000, name + ' ring ' + (R && R.verts) + ' / ' + (R && R.tris));
    assert.strictEqual(I.length, R.tris * 3); assert.ok(I instanceof Uint16Array && R.col.length === R.verts * 3);
    assert.ok(R.tex && R.tex.w === 1024 && R.tex.tiles.length === 1024 * 1024 && Array.from(R.tex.box).join() === c.join(), name + ': the ring\'s own ground colour');
    assert.deepStrictEqual(b, [F.cascade[0], F.cascade[2], F.cascade[3], F.cascade[5]], name + ': round cascade 0\'s box');
    assert.ok(h[0] > b[0] && h[2] < b[2] && h[1] > b[1] && h[3] < b[3], name + ': its hole inside cascade 0\'s box');
    for (let k = 0; k < I.length; k += 3) {
      const cx = (P[3 * I[k]] + P[3 * I[k + 1]] + P[3 * I[k + 2]]) / 3, cz = (P[3 * I[k] + 2] + P[3 * I[k + 1] + 2] + P[3 * I[k + 2] + 2]) / 3;
      assert.ok(!(cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3]), name + ': a ring triangle in its hole at ' + cx + ',' + cz);
    }
    let lo = Infinity, hi = -Infinity, strip = 0;
    for (let k = 0; k < R.verts; k++) {
      const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2];
      lo = Math.min(lo, x, z); hi = Math.max(hi, x, z);
      if (!(x > b[0] + 1 && x < b[2] - 1 && z > b[1] + 1 && z < b[3] - 1)) continue;
      // under cascade 0: every cascade 0 vertex within 200 m at least 19 m above it
      strip++;
      for (let q = 0; q < F.verts; q++) {
        const dx = F.pos[3 * q] - x, dz = F.pos[3 * q + 2] - z;
        if (dx * dx + dz * dz < 4e4) assert.ok(F.pos[3 * q + 1] >= y + 19, name + ': ring strip vertex not under cascade 0 at ' + x + ',' + z);
      }
    }
    assert.ok(strip >= 40, name + ' strip ' + strip);
    assert.deepStrictEqual([lo, hi], [c[0], c[3]], name + ': to the far cascade\'s edge');
    assert.ok(R.ext[0] === c[0] && R.ext[3] === c[3] && R.ext[4] > R.ext[1], name + ' extent ' + R.ext);
    return { verts: R.verts, tris: R.tris, rim: R.rim };
  }
  ok('the far relief on Fjords: both extents, a hole under the map\'s ground, the rim below it', () => {
    const a = farChecks('Fjords 60 m', def.arena), b = farChecks('Fjords map\'s end', wide.arena);
    assert.deepStrictEqual(wide.arena.far.box, [-700, -700, 700, 700]); assert.deepStrictEqual(def.arena.far.box, [-560, -560, 560, 560]);
    console.log('# far relief Fjords: 60 m ' + JSON.stringify(a) + ', map\'s end ' + JSON.stringify(b));
  });
  ok('the far ring on Fjords: round cascade 0, its strip under it; the same at the map\'s end', () => {
    const a = ringChecks('Fjords 60 m', def.arena), b = ringChecks('Fjords map\'s end', wide.arena);
    assert.deepStrictEqual(a, b, 'the ring does not depend on the map\'s extent');
    console.log('# far ring Fjords: ' + JSON.stringify(a));
  });
  ok('water: rectangles at one level cut apart where they overlap, others kept; Fjords\' two levels untouched', () => {
    const W = MB.waterPieces([{ x0: 0, z0: 0, x1: 10, z1: 10, y: 1 }, { x0: 5, z0: 5, x1: 20, z1: 8, y: 1 }, { x0: 0, z0: 0, x1: 30, z1: 30, y: 2 }]);
    const area = W.filter(w => w.y === 1).reduce((s, w) => s + (w.x1 - w.x0) * (w.z1 - w.z0), 0);
    assert.strictEqual(area, 100 + 15 * 3 - 5 * 3, 'the union of the two');
    for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
      const p = W[i], q = W[j]; if (p.y !== q.y) continue;
      assert.ok(Math.min(p.x1, q.x1) <= Math.max(p.x0, q.x0) || Math.min(p.z1, q.z1) <= Math.max(p.z0, q.z0), 'overlap ' + JSON.stringify([p, q]));
    }
    assert.deepStrictEqual(W[W.length - 1], { x0: 0, z0: 0, x1: 30, z1: 30, y: 2 });
    assert.strictEqual(def.arena.water.length, 2, 'Fjords: the lake over the sea, two levels, both kept');
  });
  {
    const raw2 = loadRaw(); for (let i = 0; i < 8; i++) { delete raw2.b64['outland/tiles/' + i + '.dds']; delete raw2.bytes['outland/tiles/' + i + '.dds']; }
    const bare = await MB.build(raw2, { gameplay: 'ctf', minimapFit: false, cache: null });
    ok('a map without the outland\'s tiles: the relief in the plain rim colour as before (nothing invented)', () => {
      assert.ok(bare.arena.far && bare.arena.far.tex === null && /^plain: the map's ground near the rim/.test(bare.arena.far.colour), bare.arena.far.colour);
    });
  }
  {
    const raw1 = loadRaw(); delete raw1.b64['outland/height_1.png']; delete raw1.bytes['outland/height_1.png'];
    const one = await MB.build(raw1, { gameplay: 'ctf', minimapFit: false, cache: null });
    ok('a map without the far cascade\'s file: the near relief alone, no ring', () => {
      assert.ok(one.arena.far.tex, 'the near one still coloured');
      assert.ok(one.arena.far && one.arena.far.verts === def.arena.far.verts); assert.strictEqual(one.arena.far.ring, null);
    });
  }
  const raw = loadRaw(); delete raw.b64['sky.dds']; delete raw.bytes['sky.dds']; delete raw.b64['outland/height_0.png']; delete raw.bytes['outland/height_0.png'];
  const none = await MB.build(raw, { gameplay: 'ctf', minimapFit: false, cache: null });
  ok('a map without the panorama: no sky in the arena, the game choice draws the drawn sky', () => {
    assert.strictEqual(none.arena.sky, null);
    assert.strictEqual(S.mode('game', none.arena.sky), 'drawn');
  });
  ok('a map without the outland file: no far relief (nothing drawn, nothing invented)', () => {
    assert.strictEqual(none.arena.far, null);
  });
  ok('the grid lines: the box\'s edges on lines, about 40 m inside, growing outward to 60 m (22.12; 250 before), ending on the cascade\'s edge', () => {
    [[-560, 560], [-700, 700], [-512.5, 487.5]].forEach(([a0, a1]) => {
      const X = MB.farAxis(a0, a1, -2800, 2800), v = X.v;
      assert.strictEqual(v[0], -2800); assert.strictEqual(v[v.length - 1], 2800);
      assert.strictEqual(v[X.lo], a0); assert.ok(Math.abs(v[X.lo + X.n] - a1) < 1e-9);
      for (let i = 1; i < v.length; i++) assert.ok(v[i] - v[i - 1] > 19 && v[i] - v[i - 1] < 91, a0 + ': ' + v[i - 1] + ' -> ' + v[i]);
      assert.ok(Math.abs((a1 - a0) / X.n - 40) < 20);
    });
  });
  // the two other maps of the far backdrop's figures, when their copies are here (tests/far_backdrop_fixture.py)
  for (const [arena, title] of [['05_prohorovka', 'Prokhorovka'], ['114_czech', 'Pilsen']]) {
    const dir = path.join(FIX, '..', arena);
    if (!fs.existsSync(path.join(dir, 'manifest.js'))) { console.log('SKIP the far relief on ' + title + ': no copy'); continue; }
    const r = await MB.build(loadRaw(dir), { gameplay: 'ctf', minimapFit: false, cache: null });
    ok('the far relief on ' + title + ': a hole under the map, the rim below its ground, the cascade read as on the map', () => {
      const f = farChecks(title, r.arena);
      // where the cascade under the map matches the map (Prokhorovka 1.5 m, Pilsen 0.4 m rms inside +-650 m, measured),
      // the rim's difference is the 25 m minimum and the 0.5 m drop only
      assert.ok(f.rim.meanAbs < 6, title + ' ' + JSON.stringify(f.rim));
      console.log('# far relief ' + title + ': ' + JSON.stringify(f) + '; build ' + Math.round(r.times.far) + ' ms of ' + Math.round(r.times.total));
    });
    ok('the far ring on ' + title + ': round cascade 0, its strip under it', () => {
      console.log('# far ring ' + title + ': ' + JSON.stringify(ringChecks(title, r.arena)));
    });
    if (arena === '114_czech') ok('water on Pilsen: its rivers\' overlapping rectangles at one level cut apart (6 -> 7 pieces)', () => {
      const W = r.arena.water;
      assert.strictEqual(W.length, 7);
      for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
        const p = W[i], q = W[j]; if (Math.abs(p.y - q.y) >= 1e-3) continue;
        assert.ok(Math.min(p.x1, q.x1) <= Math.max(p.x0, q.x0) || Math.min(p.z1, q.z1) <= Math.max(p.z0, q.z0), 'overlap ' + i + ' ' + j);
      }
    });
  }
  console.log('# ' + passed + ' passed');
})().catch(e => { console.error('not ok - ' + (e && e.stack || e)); process.exit(1); });
