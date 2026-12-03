// BACKLOG 148 (29.11.2026, the user: the replay viewer's map ends 60 m past its border and floats in black; a better
// picture beyond the map for little cost). Checked here:
//  - the sky choice (web/playback/sky.js): off / drawn / game, game falling to drawn without a panorama, the rim fade's
//    range for a built margin, the panorama's mapping (eye level, the dome's u, the rotation);
//  - the page's controls: the top line's sky choice (game by default, no stored sky switch read), the outside extent in
//    Settings (60 m by default), stored / restored / reset by the pages' settings store;
//  - the map builder on Fjords as the mod copies it now (local fixture, tests/far_backdrop_fixture.py; skipped when
//    absent): the extent 'chunks' keeps the objects and trees between 560 and 700 m, the default does not; the two are
//    stored under different keys; the game's sky decodes to 4096x1024; without sky.dds the page draws the drawn sky.
//  - the far relief (29.11, the outland's near cascade, Settings > outside > far relief): the fog float's switch, the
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
// 29.11 after 1.44 (the user: from a camera beyond the border the whole map was in fog, the relief round the camera
// not; a bright far band with the sky dark): the fog by where the point is - its settings carried in three.js's two fog
// floats (sky.js fogNear / fogFar), its amount by the point's place (fogAt), the sky's by the view's elevation (skyFog)
ok('the fog\'s two floats carry every setting exactly: haze, far, density, both brightnesses, share; start, gradient, height, look', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  [false, true].forEach(h => [false, true].forEach(rc => [false, true].forEach(far => [0, 0.37, 1].forEach(d => [0, 0.7, 1.5].forEach(b => [0, 0.35, 1].forEach(mx => {
    const n = S.fogNear({ haze: h, reach: rc, far, dens: d, fogB: b, skyB: 1.5 - b, mix: mx }), u = S.unfogNear(n);
    assert.ok(n <= -1 && Number.isInteger(n) && -n < 16777216, 'an exact integer: ' + n);
    assert.ok(u.haze === h && u.reach === rc && u.far === far && near(u.dens, d) && near(u.fogB, b) && near(u.skyB, 1.5 - b) && near(u.mix, mx), JSON.stringify(u));
  }))))));
  [['off', 0], ['drawn', 1], ['game', 2]].forEach(([m, g]) => [[0, 100, 10, 0], [400, 1500, 150, 1], [4000, 6000, 1000, 3], [0, 100, 210, 1.4]].forEach(([st, gr, h, k]) => {
    const f = S.fogFar({ start: st, grad: gr, height: h, hazeK: k, look: m }), u = S.unfogFar(f);
    assert.ok(f >= 0 && Number.isInteger(f) && f < 16777216 && u.start === st && u.grad === gr && u.height === h && near(u.hazeK, k) && u.look === g, f + ' ' + JSON.stringify(u));
  }));
  // 30.11 after 1.45: the reach and the haze strength added - both floats still exact (below 2^24 = 16 777 216)
  assert.ok(S.ROOM.near === 16306248 && S.ROOM.far === 11808000 && S.ROOM.near < 16777216 && S.ROOM.far < 16777216, JSON.stringify(S.ROOM));
  assert.ok(near(S.unfogFar(S.fogFar({ start: 0, grad: 100, height: 10 })).hazeK, S.HAZE_K.def), 'no strength given: the starting 1');
  const d = S.unfogNear(S.fogNear({ dens: 7, fogB: 'x', skyB: -1 })), e = S.unfogFar(S.fogFar({ start: 9e9, grad: 0, height: 'x' }));
  assert.ok(near(d.dens, 1) && near(d.fogB, S.FOGB.def) && near(d.skyB, 0) && near(d.mix, S.MIX.def) && e.start === 4000 && e.grad === 100 && e.height === S.FOG_HEIGHT.def && d.reach === false, 'out of range clamped, unreadable the default');
  // the shader decodes them the same way (the same digits, the robust floor)
  const g = S.FOG_GLSL({ ar: [-500, -500, 500, 500], y0: 0, E: { D: 0.0004, H: 1, F: 0.004, S: 100, k: 1 } });
  assert.ok(/void surNear\( float x, out float phaze, out float preach, out float pfar, out float pdens, out float pfogB, out float pskyB, out float pmix \)/.test(g) &&
    /void surFar\( float x, out float pstart, out float pgrad, out float pheight, out float phazeK, out float plook \)/.test(g) &&
    / k = floor\( q \/ 101\.0 \); r = q - 101\.0 \* k; if \( r < 0\.0 \) \{ k -= 1\.0; r \+= 101\.0; \} else if \( r >= 101\.0 \) \{ k \+= 1\.0; r -= 101\.0; \}/.test(g) &&
    / k = floor\( q \/ 16\.0 \);/.test(g) && !/q \+ 0\.5/.test(g), g.slice(0, 300));
  assert.ok(/vec3 lookHor\( float g, float mx, float b \)/.test(S.LOOK_GLSL) && /vec3 lookCol\( vec3 d, float g, float mx, float b \)/.test(S.LOOK_GLSL));
});
// 30.11 after 1.46 (found reading the code for the user's "the fog vanished once" on 1.46): 1.46's reach took fogNear
// above 2^23 (picture share >= 0.55), where a float32 no longer holds q + 0.5 - the old digit floor((q + 0.5) / n) read an
// odd q (the haze on) as q + 1: the haze off, the reach inverted. The shader's digits in float32 arithmetic (Math.fround
// after every operation, as the GPU's highp float): the old way wrong on his values, the new one right on them and on
// a sample of the whole range of both floats
ok('the shader\'s digits in float32: exact over the whole range of both floats (the old .5 rounding failed above 2^23)', () => {
  const f = Math.fround;
  const NEAR = [2, 2, 2, 101, 31, 31, 21], FAR = [41, 60, 100, 16, 3];
  const oldWay = (x, ns) => { let q = f(x); return ns.map((n, j) => { if (j === ns.length - 1) return q; const k = Math.floor(f(f(q + 0.5) / n)), d = f(q - f(n * k)); q = k; return d; }); };
  const newWay = (x, ns) => { let q = f(x); return ns.map((n, j) => { if (j === ns.length - 1) return q; let k = Math.floor(f(q / n)), r = f(q - f(n * k)); if (r < 0) { k -= 1; r = f(r + n); } else if (r >= n) { k += 1; r = f(r - n); } q = k; return r; }); };
  const exact = (x, ns) => ns.map((n, j) => { if (j === ns.length - 1) return x; const d = x % n; x = (x - d) / n; return d; });
  // his values on 1.46: haze on, map only, the far relief off, 0.91 / 0.55 / 0.65, picture share 1
  const x = -S.fogNear({ haze: true, reach: false, far: false, dens: 0.91, fogB: 0.55, skyB: 0.65, mix: 1 }) - 1;
  assert.ok(x > 8388608 && x < 16777216, 'above 2^23: ' + x);
  assert.notDeepStrictEqual(oldWay(x, NEAR), exact(x, NEAR), 'the old way reads his haze wrong');
  assert.deepStrictEqual(oldWay(x, NEAR).slice(0, 2), [-1, 1], 'the haze bit -1 (off), the reach 1 (everywhere)');
  assert.deepStrictEqual(newWay(x, NEAR), exact(x, NEAR), 'the new way reads it right');
  [[NEAR, S.ROOM.near], [FAR, S.ROOM.far]].forEach(([ns, room]) => {
    assert.strictEqual(ns.reduce((a, b) => a * b, 1), room, 'the sizes are sky.js\'s');
    let bad = 0;
    for (let i = 0; i < 400000; i++) { const v = i < 2000 ? room - 1 - i : Math.floor(Math.random() * room); if (JSON.stringify(newWay(v, ns)) !== JSON.stringify(exact(v, ns))) bad++; }
    assert.strictEqual(bad, 0, 'no value read wrong of ' + room);
  });
});
ok('the fog by where the point is: nothing inside the box from any camera; from its start to full over the gradient; on the ground; far out a haze', () => {
  const cfg = { ar: [-500, -500, 500, 500], y0: 0 }, F = { dens: 0.9, start: 400, grad: 1500, height: 150, sky: 12 };
  // inside the box (and on the built margin nearer than the start): nothing - the function takes no camera at all
  assert.strictEqual(S.fogAt.length, 3, 'no camera among its inputs');
  [[0, 0, 0], [499, -50, 499], [-500, 300, 0], [860, 0, 0], [900, 0, 900]].forEach(p => assert.deepStrictEqual(S.fogAt(cfg, p, F), [0, 0], String(p)));
  // the user's case: a camera far beyond the border looks at the map - the map's points stay clear; the relief beside the
  // camera is fogged by its own place
  assert.ok(S.fogAt(cfg, [4000, 0, 0], F)[0] > 0.8, 'the relief 3.5 km out: in fog');
  const a = S.fogAt(cfg, [1000, 0, 0], F)[0], b = S.fogAt(cfg, [1650, 0, 0], F)[0], c = S.fogAt(cfg, [2400, 0, 0], F)[0];
  assert.ok(a > 0 && a < b && b < c && Math.abs(c - 0.9) < 1e-9, 'start 400 m, full (the density) at 1900 m beyond: ' + [a, b, c]);
  // lying on the ground: thinner with height above the map's mean ground, full below it
  const lo = S.fogAt(cfg, [2400, -80, 0], F)[0], mid = S.fogAt(cfg, [2400, 150, 0], F)[0], hi = S.fogAt(cfg, [2400, 450, 0], F)[0];
  assert.ok(Math.abs(lo - 0.9) < 1e-9 && Math.abs(mid - 0.9 / Math.E) < 1e-6 && hi < mid, [lo, mid, hi].join(' '));
  // far out (from start + gradient to FAR_K times that) the general haze: height no longer matters, colour the far one
  const w0 = S.fogAt(cfg, [2400, 450, 0], F)[1], far = S.fogAt(cfg, [500 + S.FAR_K * 1900, 900, 0], F);
  assert.ok(w0 === 0 && far[1] === 1 && Math.abs(far[0] - 0.9) < 1e-9, w0 + ' ' + far);
  assert.deepStrictEqual(S.fogAt(cfg, [9000, 0, 0], Object.assign({}, F, { dens: 0 })), [0, 0], 'density 0: no fog');
  // the sky sphere: the density at and under the horizon (where the far fog meets it), dying off above
  assert.ok(S.skyFog(F, -0.3) === 0.9 && S.skyFog(F, 0) === 0.9 && S.skyFog(F, 0.01) < 0.9 && S.skyFog(F, 0.01) > S.skyFog(F, 0.05) && S.skyFog(F, 0.6) < 0.9 / 9, 'by elevation');
  assert.ok(S.skyFog(Object.assign({}, F, { dens: 0 }), -1) === 0);
  // the GLSL holds the same structure with the map's constants; no ray-integrated fog left
  const g = S.FOG_GLSL(Object.assign({ E: { D: 0.0004, H: 1, F: 0.004, S: 100, k: 1 } }, cfg));
  assert.ok(/vec2 fogAt\( vec3 p, float de, float st, float gr, float h \)/.test(g) && /float skyFog\( float e, float de, float k \)/.test(g) && g.indexOf('-500.0') > 0 &&
    g.indexOf(S.FAR_K.toFixed(1) + ' * e') > 0 && !/fogOD|fogSeg/.test(g), g);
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
  const sin = d => Math.sin(d * Math.PI / 180), his = { dens: 0.91, start: 0, grad: 100, height: 210 };
  assert.ok(Math.abs(4 * 100 / 210 - 1.9) < 0.01 && Math.abs(Math.log(3) / Math.tan(30 * Math.PI / 180) - 1.9) < 0.01, 'his case before: a third at about 30 degrees');
  [1, 5, 12, 30, 45].forEach(deg => {
    const F = Object.assign({}, his, { sky: deg });
    assert.ok(Math.abs(S.skyFog(F, sin(deg)) - 0.91 / 3) < 1e-9, deg + ': a third there ' + S.skyFog(F, sin(deg)));
    assert.ok(S.skyFog(F, 0) === 0.91 && S.skyFog(F, -0.2) === 0.91, deg + ': the full density at and under the horizon (the ground fog meets it)');
    // the ground sliders no longer change it
    [{ start: 4000 }, { grad: 6000 }, { height: 10 }, { start: 400, grad: 1500, height: 150 }].forEach(g =>
      assert.strictEqual(S.skyFog(Object.assign({}, F, g), sin(deg / 2)), S.skyFog(F, sin(deg / 2)), deg + ' ' + JSON.stringify(g)));
  });
  const lo = Object.assign({}, his, { sky: 12 }), hi = Object.assign({}, his, { sky: 30 });
  assert.ok(S.skyFog(lo, sin(20)) < S.skyFog(hi, sin(20)) / 2, 'lower: more of the sky clear at 20 degrees');
  assert.deepStrictEqual([S.FOG_SKY.min, S.FOG_SKY.max, S.FOG_SKY.def, S.FOG_SKY.step], [1, 45, 12, 1]);
  assert.ok(S.skyK(99) === S.skyK(45) && S.skyK('x') === S.skyK(12), 'clamped, unreadable the starting 12');
  // the drawn sky's grey band follows the same slider: as before at 12, pressed down / lifted proportionally (by angle),
  // its upper edge capped below the zenith, never a hard line (lower < upper)
  const deg = x => Math.asin(x) * 180 / Math.PI;
  assert.deepStrictEqual(S.bandEdges(12), [0.03, 0.45], 'at the starting 12: the band as before');
  assert.deepStrictEqual(S.bandEdges('x'), [0.03, 0.45]);
  [1, 3, 6, 24].forEach(d => { const b = S.bandEdges(d); assert.ok(Math.abs(deg(b[1]) - deg(0.45) * d / 12) < 1e-9 && Math.abs(deg(b[0]) - deg(0.03) * d / 12) < 1e-9, d + ': ' + b); });
  assert.ok(Math.abs(deg(S.bandEdges(45)[1]) - 80) < 1e-9 && S.bandEdges(99)[1] === S.bandEdges(45)[1], 'capped at 80 degrees');
  for (let d = 1; d <= 45; d++) { const b = S.bandEdges(d); assert.ok(b[0] > 0 && b[1] - b[0] > 0.03, d + ': ' + b); if (d > 1) assert.ok(b[1] >= S.bandEdges(d - 1)[1]); }
  assert.ok(/smoothstep\( uBand\.x, uBand\.y, e \)/.test(js) && /uniform vec2 uBand;/.test(js) && /skyU\.uBand\.value\.fromArray\(BullbaSky\.bandEdges\(F\.sky\)\);/.test(js) &&
    /'const vec2 uBand = vec2\( ' \+ BullbaSky\.bandEdges\(BullbaSky\.FOG_SKY\.def\)/.test(js), 'the sphere by the slider; the fog chunk the starting band');
  assert.ok(/smoothstep\( 0\.03, 0\.45, e \)/.test(js), 'the game colours\' band unchanged (the picture keeps its own haze)');
  // the ground fog by the point's place takes no part of it
  const cfg = { ar: [-500, -500, 500, 500], y0: 0 };
  assert.deepStrictEqual(S.fogAt(cfg, [2400, 100, 0], Object.assign({}, lo)), S.fogAt(cfg, [2400, 100, 0], Object.assign({}, hi)), 'the ground fog the same');
});
ok('the starting values are the user\'s tuned 1.45 fog; the switch, the sky choice and the far relief stay off', () => {
  assert.deepStrictEqual([S.FOG.def, S.FOG_START.def, S.FOG_GRAD.def, S.FOG_HEIGHT.def, S.FOGB.def, S.BRIGHT.def, S.RAISE.def, S.MIX.def], [0.91, 0, 100, 210, 0.55, 0.65, 0, 1]);
  [S.FOG, S.FOG_START, S.FOG_GRAD, S.FOG_HEIGHT, S.FOGB, S.BRIGHT, S.RAISE, S.MIX, S.FOG_SKY, S.HAZE_K].forEach(R => {
    const i = (R.def - R.min) / R.step; assert.ok(Math.abs(i - Math.round(i)) < 1e-9 && R.def >= R.min && R.def <= R.max, JSON.stringify(R));
  });
  assert.ok(/<input type="checkbox" id="sw-surround">/.test(html) && /<input type="checkbox" id="sw-far">/.test(html) && /<option value="off" selected>off<\/option>/.test(html), 'by default only the map');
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
  assert.ok(/var reach = \$\('sel-haze-reach'\)\.value === 'all', hazeK = skySlider\('rng-haze-k', BullbaSky\.HAZE_K\);/.test(js));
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
  // every material: the fog chunk's own mode - the map's haze, the fog by the point's place, the rim fade
  assert.ok(/surApply\( gl_FragColor\.rgb, - fogNear, fogFar \)/.test(js) &&     /surNear\( n - 1\.0, hz, rc, fr, de, fb, sb, mx \); surFar\( f, st, gr, fh, hk, g \);/.test(js), 'the chunk decodes the two floats');
  assert.ok(/vec2 a = fogAt\( p, de, st, gr, fh \); col = mix\( col, mix\( lookHor\( g, mx, fb \), lookHor\( g, mx, sb \), a\.y \), a\.x \);/.test(js),
    'near fog at the fog\'s brightness, far fog at the sky\'s: the sky\'s horizon colour as shown');
  assert.ok(/vec3 behind = lookCol\( normalize\( w \), g, mx, sb \);/.test(js) && /col = mix\( col, behind, 1\.0 - exp\( - hazeOD\( c, w, rc, hk \) \) \)/.test(js), 'the haze into what lies behind at the sky\'s brightness');
  assert.ok(/if \( de > 0\.0 \) \{ vec2 a = fogAt/.test(js), 'no fog work with the density 0 (the switch off)');
  // the sky sphere: the elevation rule into the same far colour
  assert.ok(/sc \*= uSkyB;/.test(js) && /mix\( sc, lookHor\( uSkyGame > 0\.5 \? 2\.0 : 1\.0, uSkyMix, uSkyB \), skyFog\( e, uFogD, uFogK \) \)/.test(js), 'the sphere into the far fog\'s colour by elevation');
  assert.ok(/sc = mix\( skyCol5d\( sd, 1\.0 \), sc, uSkyMix \);/.test(js), 'the picture\'s share against the drawn sky');
  assert.strictEqual((js.match(/BullbaSky\.FOG_GLSL\(FOG_CFG\)/g) || []).length, 2, 'the one fog in both shaders');
  assert.ok(!/fogOD|fogDens\(|skyLook|hazeFactor/.test(js), 'no ray-integrated fog left in the page');
  assert.ok(/scene\.fog\.near = BullbaSky\.fogNear\(\{ haze: hazeOn, reach: reach, far: farOn, dens: dens, fogB: fogB, skyB: bright, mix: mix \}\)/.test(js) &&
    /scene\.fog\.far = BullbaSky\.fogFar\(\{ start: F\.start, grad: F\.grad, height: F\.height, hazeK: hazeK, look: skyMode \}\)/.test(js));
  assert.ok(/skyU\.uFogK\.value = BullbaSky\.skyK\(F\.sky\);/.test(js) && /sky: skySlider\('rng-fog-sky', BullbaSky\.FOG_SKY\)/.test(js), 'the sky\'s haze height by its own slider');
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
  const top = html.indexOf('<div id="topline"'), at = html.indexOf('id="sw-surround"'), set = html.indexOf('<div id="settings"');
  assert.ok(top > 0 && at > top && at < set, 'in the top line');
  const o = options('sel-sky');
  assert.deepStrictEqual(o.map(x => x.value), ['off', 'drawn', 'game']);
  assert.deepStrictEqual(o.filter(x => x.selected).map(x => x.value), ['off']);
  const sur = html.indexOf('id="set-surroundings"'), sky = html.indexOf('id="sel-sky"');
  assert.ok(sky > sur && sky < html.indexOf('id="sw-far"') && sky < html.indexOf('id="rng-fog"'), 'the first row of Surroundings');
  assert.ok(!/id="sw-sky"/.test(html) && !/\$\('sw-sky'\)/.test(js), 'no sky checkbox left');
  assert.ok(/#sw-surround, #rng-foliage/.test(js) && !/#sel-sky, #rng-foliage/.test(js), 'the store keeps the switch (the choice inside #settings)');
  assert.ok(/\$\('sw-surround'\)\.onchange = function \(\) \{ if \(skyMesh\) applySky\(\); \};/.test(js), 'handled');
  // off: no sky, no fog, no far relief - and so no far pass (fitDepth: no sky, no layer on)
  assert.ok(/skyMode = sur \? natural : 'off'; skyOn = skyMode !== 'off';/.test(js) && /farOn = sur && \$\('sw-far'\)\.checked && farLayers\.length > 0;/.test(js) && /var dens = sur \? F\.dens : 0;/.test(js), 'the switch gates all three');
  assert.ok(/sky: !!\(skyMesh && skyOn\)/.test(js) && /on: farOn \}/.test(js), 'the depth split sees only what is shown');
  // 29.11 after 1.44 (the user): the "?" no longer lists the top line's elements - in help mode each explains itself on a click
  assert.ok(/<label title="Surroundings[^"]*"><input type="checkbox" id="sw-surround">/.test(html), 'help mode explains it on a click (its own words)');
  assert.ok(html.indexOf('playback/sky.js') > 0 && html.indexOf('playback/sky.js') < html.indexOf('playback/playback.js'), 'sky.js before playback.js');
});
ok('Settings: the outside extent beside the outside look, 60 m by default', () => {
  const o = options('sel-extent');
  assert.deepStrictEqual(o.map(x => x.value), ['border', 'chunks']);
  assert.deepStrictEqual(o.filter(x => x.selected).map(x => x.value), ['border']);
  // 29.11 after 1.43 (Settings in blocks): its own row "how far" right under the outside look, both in Settings > Map
  const a = html.indexOf('id="sel-outside"'), b = html.indexOf('id="sel-extent"'), map = html.indexOf('id="set-map"'), lab = html.lastIndexOf('<label', b);
  assert.ok(map > 0 && a > map && b > a && html.indexOf('</label>', a) < lab && html.slice(lab, b).indexOf('how far') > 0 && html.indexOf('</section>', map) > b, 'in Map, its own row under the outside look');
  assert.ok(/extent: settingStore\.peek\(\$\('sel-extent'\)\) === 'chunks'/.test(js), 'the map asked for with the stored extent');
});
ok('Settings: the far relief switch in Surroundings under the sky choice, off by default, remembered, its tooltip marked experimental', () => {
  const m = /<label title="([^"]*)"><input type="checkbox" id="sw-far"( checked)?> far relief<\/label>/.exec(html);
  assert.ok(m, 'the switch'); assert.ok(!m[2], 'off by default');
  assert.ok(/^Far relief \(experimental\)&#10;[^&]+\.&#10;• /.test(m[1]), 'title, one sentence, then points: ' + m[1].slice(0, 80));
  // 29.11 after 1.43 (Settings in blocks): at the head of Settings > Surroundings, the block right after Map
  const set = html.indexOf('id="settings"'), out = html.indexOf('id="sel-extent"'), sur = html.indexOf('id="set-surroundings"'), sw = html.indexOf('id="sw-far"');
  // 29.11 after 1.44: under the sky choice, the block's first row
  assert.ok(set > 0 && sur > out && sw > html.indexOf('id="sel-sky"') && sw < html.indexOf('id="rng-fog"') && sw < html.indexOf('</section>', sur), 'in Settings > Surroundings, under the sky choice, before the fog');
  assert.ok(/\$\('sw-far'\)\.onchange = function \(\) \{ setFar\(this\.checked\); \}/.test(js), 'handled');
  assert.ok(html.indexOf('playback/far-relief.js') > 0 && html.indexOf('playback/far-relief.js') < html.indexOf('playback/playback.js'), 'far-relief.js before playback.js');
  assert.ok(/buildTerrain\(mapData\.terrain\); buildFar\(mapData\.far\);/.test(js), 'built after the ground');
  assert.ok(/far: A\.far \|\| null/.test(js), 'the arena record\'s far relief reaches the map data');
  assert.ok(/fr > 0\.5 \? smoothstep\( ' \+ num\(farFade\[0\]\)/.test(js), 'the rim fade takes the relief\'s range while it is shown');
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
  const tex = { w: 2, h: 2, rgb: new Uint8Array(12).fill(100), box: [-2800, -15, -2800, 2800, 400, 2800] };
  assert.ok(FR.texUsable(tex) && !FR.texUsable(null) && !FR.texUsable(Object.assign({}, tex, { rgb: new Uint8Array(3) })));
  assert.deepStrictEqual(FR.texUv(tex, -2800, 2800), [0, 0], 'the north-west corner at the picture\'s first texel');
  assert.deepStrictEqual(FR.texUv(tex, 0, -2800), [0.5, 1]);
  const T2 = Object.assign({}, T, { DataTexture: class { constructor(d, w, h) { this.image = { data: d, width: w, height: h }; } }, RGBAFormat: 1023, SRGBColorSpace: 'srgb', LinearMipmapLinearFilter: 1, LinearFilter: 2 });
  const tm = FR.mesh(T2, Object.assign({}, far, { pos: new Float32Array([-2800, 0, 2800, 2800, 0, 2800, 0, 0, -2800]), tex }), u);
  assert.ok(!tm.material.vertexColors && tm.material.map && tm.material.map.generateMipmaps && tm.material.map.colorSpace === 'srgb');
  assert.ok(tm.geometry.attributes.uv && !tm.geometry.attributes.color && tm.material.map.image.data.length === 16);
  assert.deepStrictEqual(Array.from(tm.geometry.attributes.uv.array), [0, 0, 1, 0, 0.5, 1]);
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
  assert.ok(d.indexOf('renderer.render(farScene, farCam)') > 0 && d.indexOf('renderer.autoClearColor = false') > d.indexOf('renderer.render(farScene, farCam)') &&
    d.indexOf('renderer.render(scene, camera)', d.indexOf('renderer.autoClearColor = false')) > 0, 'far pass, then the map without clearing the colour');
  assert.ok(/fitDepth\(\); if \(shotView\) shotView\.paint\(t, now\); cutUpdate\(\); drawView\(\);/.test(js), 'the frame draws the view');
  assert.strictEqual((js.match(/renderer\.render\(scene, camera\)/g) || []).length, 2, 'only drawView draws the scene by the camera');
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
  ok('the default extent: the box + 60 m and nothing placed between 560 and 700 m', () => {
    assert.deepStrictEqual(def.arena.box, [-560, -560, 560, 560]); assert.strictEqual(def.arena.extent, 'border');
    assert.strictEqual(sd.vis + sd.trees, 0, JSON.stringify(sd));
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
    assert.ok(F.verts > 1000 && F.verts < 4000 && F.tris > 4000 && F.tris < 7000, name + ' ' + F.verts + ' / ' + F.tris);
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
    // 29.11 after 1.43: the game's ground colour of the outland - 512 a side, display bytes in range, not one colour
    const X = F.tex; assert.ok(X && X.w === 512 && X.h === 512 && X.rgb.length === 512 * 512 * 3 && /^the outland's tile maps/.test(F.colour), name + ' ' + F.colour);
    assert.deepStrictEqual(Array.from(X.box), Array.from(F.cascade), name + ': over the cascade\'s box');
    const seen = new Set(); for (let q = 0; q < X.rgb.length; q += 3 * 997) seen.add(X.rgb[q] + ',' + X.rgb[q + 1] + ',' + X.rgb[q + 2]);
    assert.ok(seen.size > 20, name + ': ' + seen.size + ' colours');
    assert.ok(X.palette.length === 8 && X.palette.every(p => p && p.every(v => v >= 0 && v <= 255)), JSON.stringify(X.palette));
    return { verts: F.verts, tris: F.tris, rim: F.rim };
  }
  // the far ring (cascade 1, 29.11): a hole under cascade 0's box, its strip under cascade 0 sunk below cascade 0's mesh,
  // its size, to its own cascade's edge
  function ringChecks(name, A) {
    const F = A.far, R = F.ring, P = R.pos, I = R.idx, c = R.cascade, b = R.box, h = R.hole;
    assert.ok(R && R.verts > 1000 && R.verts < 2000 && R.tris > 2000 && R.tris < 3500, name + ' ring ' + (R && R.verts) + ' / ' + (R && R.tris));
    assert.strictEqual(I.length, R.tris * 3); assert.ok(I instanceof Uint16Array && R.col.length === R.verts * 3);
    assert.ok(R.tex && R.tex.w === 512 && R.tex.rgb.length === 512 * 512 * 3 && Array.from(R.tex.box).join() === c.join(), name + ': the ring\'s own ground colour');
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
  ok('the far relief on Fjords: both extents, a hole under the map\'s ground, the rim below it, ~2 900 vertices', () => {
    const a = farChecks('Fjords 60 m', def.arena), b = farChecks('Fjords map\'s end', wide.arena);
    assert.deepStrictEqual(wide.arena.far.box, [-700, -700, 700, 700]); assert.deepStrictEqual(def.arena.far.box, [-560, -560, 560, 560]);
    console.log('# far relief Fjords: 60 m ' + JSON.stringify(a) + ', map\'s end ' + JSON.stringify(b));
  });
  ok('the far ring on Fjords: round cascade 0, its strip under it, ~1 600 vertices; the same at the map\'s end', () => {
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
  ok('the grid lines: the box\'s edges on lines, about 40 m inside, growing outward to 250 m, ending on the cascade\'s edge', () => {
    [[-560, 560], [-700, 700], [-512.5, 487.5]].forEach(([a0, a1]) => {
      const X = MB.farAxis(a0, a1, -2800, 2800), v = X.v;
      assert.strictEqual(v[0], -2800); assert.strictEqual(v[v.length - 1], 2800);
      assert.strictEqual(v[X.lo], a0); assert.ok(Math.abs(v[X.lo + X.n] - a1) < 1e-9);
      for (let i = 1; i < v.length; i++) assert.ok(v[i] - v[i - 1] > 19 && v[i] - v[i - 1] < 376, a0 + ': ' + v[i - 1] + ' -> ' + v[i]);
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
