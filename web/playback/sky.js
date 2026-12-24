/* Bullba Replays' surroundings (BACKLOG 148, 29.11.2026): the sky choice (off / drawn / game), the drawn sky's colours,
   the game's panorama mapping, the rim fade's range, the map's own haze and the one fog beyond the border - the parts
   playback.js's sky and fog code take, pure so that node tests them (tests/test_far_backdrop.cjs). The panorama itself
   is the map builder's arena.sky (mapbuild.js skyOf: the forward sky dome's 4096x1024 DXT1 picture, its rotation and its
   mean colours by elevation).
   BullbaSky.mode(choice, sky)  -> the sky drawn: 'off' | 'drawn' | 'game'; 'game' falls to 'drawn' without a panorama
   BullbaSky.colours(mode, sky) -> {zen, band, below} display values (black when off)
   BullbaSky.uv(d, sky)         -> [u, v] of a direction d in game axes (x east, y up, z north); the shader's skyUv
   BullbaSky.fade(margin)       -> [start, end] metres beyond the border of the rim fade for a built margin
   BullbaSky.eyeV(raise, sky)   -> the picture's v drawn at eye level: its horizon row raised by `raise` degrees
   The fog beyond the map (03.12, BACKLOG 157: the preview page's variant F "curves", outputs/preview/fog/fog-variants.js,
   is the product's one fog; a LOOK is the page's own object - see "the fog" below):
   BullbaSky.uniforms()         -> the shared uniform objects every fog-using material takes (playback.js puts them into
                                   three.js's ShaderLib: their values are Float32Arrays, shared by reference)
   BullbaSky.setLook(U, look, env) -> writes a look into U; env { on: the surroundings switch, sky: the map's panorama
                                   record or null }; returns what the scene sets outside the uniforms
                                   { choice, natural, mode, skyB, mix, raise, far, fog (the F values drawn, or null) }
   BullbaSky.setMap(U, o)       -> the map's own haze { haze, reach, k } and the far relief shown { far } into U
   BullbaSky.sliderLook(o)      -> the Surroundings sliders as a look (mode C, drawn as the page's "1.46" button: presetF)
   BullbaSky.fileLook(l)        -> one look of the looks file (looks/fog.js) as a look; looks() the file reader's state
                                   and the choice (19.12: nothing chosen = the built-in DEFAULT_LOOK, 'custom' = the sliders);
                                   lookFile(look, slot) the way back, every value made usable (22.12, fog-editor.js)
   BullbaSky.lookFog(look)      -> the F values a look draws (F as it is, C by presetF; off: null)
   BullbaSky.fogAt(cfg, p, F)   -> { total, b, x } of the fog at a point p (game axes) by place (GLSL sfAt, the view
                                   range not applied); hazeAt(F, e) the haze band's amount on the sky at elevation sine e
                                   (GLSL sfSky)
   BullbaSky.hazeOD(E, ar, c, w, all, m) -> the map's own haze along the ray from c to c + w, counted only inside the
                                   playable box ar's column (GLSL hazeOD; hazeSpan(ar, c, w) the ray's part inside, GLSL
                                   hazeSpan), or with `all` along the whole ray (the reach "everywhere", as before 1.45);
                                   m the strength slider (HAZE_K: a factor on the map's own k)
   BullbaSky.FOG_GLSL(cfg)      -> the GLSL (uniforms, fogOut, sfAt, sfDrawn, sfSky, sfBehind, hazeOD) with the map's
                                   constants baked (the fog chunk and the sky sphere); needs skyCol5d and LOOK_GLSL before
   BullbaSky.LOOK_GLSL          -> lookCol(d, g, mx, b): the look's colour by direction at a brightness; lookHor its
                                   horizon colour
   BullbaSky.GLSL               -> skyUv() for the sky sphere's shader (uniforms uSkyR, uSkyV)
   History: 29.11 after 1.42 - horizon height and sky brightness sliders; 29.11 after 1.43 - one fog integrated along the
   view ray outside the playable box; 29.11 after 1.44 - the fog by WHERE THE POINT IS (below). All EXPERIMENTAL, tuned by
   eye in the game. 30.11 after 1.45 (the user): the haze's height on the sky a slider of its own (FOG_SKY); his tuned
   values the sliders' starting values; the map's haze reach and strength (HAZE_K). */
(function (G) {
  'use strict';
  // the drawn sky (round 5d, colours by eye): light overhead, a dull grey band at the horizon, darker grey below
  var DRAWN = { zen: [0.62, 0.75, 0.90], band: [0.56, 0.58, 0.60], below: [0.33, 0.34, 0.35] };
  var BLACK = [0.012, 0.014, 0.016];
  var CHOICES = ['off', 'drawn', 'game'], DEFAULT = 'off';   // 29.11 (the user on 1.42): off again
  function usable(sky) { return !!(sky && sky.bc1 && sky.w > 0 && sky.h > 0 && sky.row0 && sky.row2); }
  function mode(choice, sky) {
    var c = CHOICES.indexOf(choice) >= 0 ? choice : DEFAULT;
    return c === 'game' && !usable(sky) ? 'drawn' : c;
  }
  function colours(m, sky) {
    if (m === 'off') return { zen: BLACK, band: BLACK, below: BLACK };
    if (m !== 'game' || !usable(sky)) return DRAWN;
    return { zen: sky.zen || DRAWN.zen, band: sky.band || DRAWN.band, below: sky.below || DRAWN.below };
  }
  function uv(d, sky) {
    var lx = d[0] * sky.row0[0] + d[2] * sky.row0[1], lz = d[0] * sky.row2[0] + d[2] * sky.row2[1];
    var u = sky.u0 + (Math.atan2(lz, lx) + Math.PI) / (2 * Math.PI); u -= Math.floor(u);
    var n = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1, el = Math.asin(Math.max(-1, Math.min(1, d[1] / n))) * 180 / Math.PI;
    return [u, sky.v0 - el / 90 * sky.per90];
  }
  // the rim fade: over the last 45 m of what was built beyond the border (the map's margin), as round 5d's 15..60 m;
  // it only hides the end of what is built
  function fade(margin) { return [margin - 0.75 * Math.min(margin, 60), margin]; }
  // The picture's own horizon row (29.11 after 1.42): v 0.743 - MEASURED on Fjords' 4096x1024 level (the map's fixture,
  // mapbuild.js decodeColour): over the open sea (u 0.39-0.44) the sky ends and the flat sea colour begins at row 760 of
  // 1024; Prokhorovka's far plain meets its hazy ridge foot at ~0.745 (2048 level, looked at by rows). The flat ground at
  // infinity vanishes at eye level whatever the camera's height, so this row is drawn at elevation 0 (the map's
  // horizontal plane). Before: v 0.72 (mapbuild.js SKY_V0, a guess). The client's dome itself carries v 0.757 at eye
  // level (its vertices, docs/KNOWLEDGE.md 19); what the shader's g_horizon / g_yBias add is unknown - hence the slider
  // (raise, degrees, + lifts the picture), +-45 since 29.11 after 1.43 (the user: do not fear overdoing it)
  var HORIZON_V = 0.743, RAISE = { min: -45, max: 45, def: 0, step: 0.5 };
  function eyeV(raise, sky) {
    var r = isFinite(+raise) ? Math.max(RAISE.min, Math.min(RAISE.max, +raise)) : RAISE.def;
    return HORIZON_V + r / 90 * (sky && sky.per90 > 0 ? sky.per90 : 0.821);
  }
  // ---- the sliders (Settings > Surroundings; every default and range a GUESS, tuned by the user in the game):
  // sky brightness (0..1.5, 0.7: calmer than the picture as it is; 29.11 after 1.44 the user: down to 0, to meet a black
  // fog); the picture's share against the drawn sky (game look); the fog's density = its strength at full (0..1), start
  // = metres beyond the border where it begins (0..4000; 1.44 began at the border, the user: too close), gradient = how
  // wide the clear-to-full transition is (100..6000 m), height = the thickness of the layer on the ground (10..1000 m),
  // brightness = the near ground fog's (0..1.5, to black). Since 03.12 the sliders are one look of the fog (sliderLook).
  // These objects are the ONE owner of the sliders' ranges, steps and starting values: playback.js writes them into the
  // controls before the settings store binds (SKY_SLIDERS); the HTML carries none of them (its tooltips name the
  // starting values, tests/test_far_backdrop.cjs holds them to these).
  // 30.11 after 1.45 (the user tuned 1.45's fog in the game and keeps it): his values are the starting values - density
  // 0.91, start 0, gradient 100, height 210, fog brightness 0.55, sky brightness 0.65 (horizon 0 and share 1 as before)
  var BRIGHT = { min: 0, max: 1.5, def: 0.65, step: 0.05 }, MIX = { min: 0, max: 1, def: 1, step: 0.05 };
  var FOG = { min: 0, max: 1, def: 0.91, step: 0.01 }, FOG_START = { min: 0, max: 4000, def: 0, step: 100 },
    FOG_GRAD = { min: 100, max: 6000, def: 100, step: 100 }, FOG_HEIGHT = { min: 10, max: 1000, def: 210, step: 10 },
    FOGB = { min: 0, max: 1.5, def: 0.55, step: 0.05 };
  // the starting values before 30.11 after 1.45 (playback.js settingsRead, version 10: a stored value equal to one of
  // these cannot be told from the default every save wrote, so it gives way to the new starting value)
  var OLD_DEFAULTS = { 'rng-fog': 0.9, 'rng-fog-start': 400, 'rng-fog-grad': 1500, 'rng-fog-height': 150, 'rng-fog-bright': 0.7, 'rng-sky-bright': 0.7 };
  // 30.11 after 1.45 (the user: the grey haze on the sky too tall, and no way to set it): the haze's height on the sky,
  // a slider of its own, in degrees above the horizon - the elevation at which the haze has thinned to a third of the
  // fog's density (since 03.12 the sky band's height of the sliders' look, presetF). Before, it came out of the three
  // ground sliders (FAR_K (start + gradient) / height: 1.9 at his values, a third only at 30 degrees). 1..45; 12 a GUESS
  // (he wants less than 30, tunes it in the game)
  var FOG_SKY = { min: 1, max: 45, def: 12, step: 1 };
  // 30.11 after 1.45 (the user): the map's own haze strength - a factor on the map's own values (gameHaze), 0..3, 1 = the haze as it was (the step 0.2 once for 1.46's packing in the fog floats)
  var HAZE_K = { min: 0, max: 3, def: 1, step: 0.2 };
  function clampR(x, R) { return x !== '' && x !== null && x !== undefined && isFinite(+x) ? Math.max(R.min, Math.min(R.max, +x)) : R.def; }
  // ---- the fog beyond the map (03.12, BACKLOG 157, the user: his looks from the preview page in the game). ONE formula:
  // the preview page's variant F "curves" (outputs/preview/fog/fog-variants.js, round 12 - ported here; the product loads
  // nothing from outputs/). Before, 1.46's fog (start, gradient, height, a far haze by FAR_K) with the L-infinity
  // distance beyond the border, whose square level lines showed as creases at the corners; its settings packed into
  // three.js's two fog floats, which were full. Now:
  // - r = the ROUNDED distance beyond the playable border (the Euclidean distance to the box: round level lines at the
  //   corners; along a side the same number as before); a ground point inside the border (r <= 0) gets no fog from any
  //   layer, from any camera - the fog never stands between the camera and the map, and the only hard line it can make
  //   is on the border itself (a first point above 0);
  // - up to F_LAYERS layers, each a line of up to F_POINTS points [distance beyond the border, amount 0..1, height
  //   (H_NONE = no limit)], switchable, each with its brightness and a tint; along a layer the amount and the inverse
  //   height pass between neighbouring points by smoothstep (no kink, no line on the ground), before the first point its
  //   values hold, after the last the last's; every layer's first point at the border, each next one at least gap(d)
  //   beyond its neighbour (cleanLayers);
  // - a layer's share x = min(amount / ceiling, 1) x exp(-max(y - y0, 0) / height) above the map's mean ground y0 (x the
  //   view factor when the view range is above 0: the layer's path along the view, D's rule); total = ceiling x
  //   (1 - prod(1 - x)); the colour: the layers laid in order, each over what lies under it by its own share - a layer's
  //   colour mix(horizon colour x its brightness, its tint, tint strength);
  // - the sky: a haze band over whatever the sky shows (strength, height in degrees where it has fallen to a third,
  //   softness), coloured by the look's horizon colour at the haze brightness toward the haze tint; the drawn sky under
  //   it clean (zenith colour above the horizon, into the below colour under it - no grey band of its own).
  // The Surroundings sliders are one look of it (presetF: the page's "1.46" button): along the sides exactly 1.46's fog
  // (tests/test_fog_curves.cjs, the old formula kept there as the reference).
  var F_LAYERS = 4, F_POINTS = 12, H_NONE = 3000;
  var LAYER_B = { min: 0, max: 1.5, def: 0.55 };   // a layer's brightness
  // the scalars of a look's F values (the page's F sliders: ranges and starting values the page's)
  var F_SCALARS = [
    { key: 'band', min: 0, max: 1, def: 0.93 }, { key: 'bandH', min: 1, max: 45, def: 4.5 }, { key: 'soft', min: 0, max: 1, def: 0.28 },
    { key: 'hazeB', min: 0, max: 1.5, def: 0.55 }, { key: 'ceil', min: 0, max: 1, def: 0.9 }, { key: 'view', min: 0, max: 5000, def: 0 }];
  // the page's starting layers (its slot "E 2" turned into layers)
  var F_DEF_LAYERS = [{ on: true, b: 0.55, pts: [[0, 0, 235], [20, 0.27, 235]] }, { on: true, b: 0.55, pts: [[0, 0, 540], [150, 1, 540]] },
    { on: true, b: 0.55, pts: [[0, 0, H_NONE], [100, 0, H_NONE], [460, 0.57, H_NONE]] }];
  // FAR_K: 1.46's far haze reached full at FAR_K x (start + gradient) - kept for presetF (a GUESS of 29.11)
  var FAR_K = 4;
  // the least passage between neighbouring points beyond one at distance d (20 m, or a tenth of the distance)
  var MIN_GAP = 20, GAP_K = 0.1;
  function gap(d) { return Math.max(MIN_GAP, GAP_K * Math.max(d, 0)); }
  // where point i of pts may lie: [lo, hi] (the first point: on the border); hi is the inverse of d + gap(d)
  function bounds(pts, i) {
    if (i <= 0) return [0, 0];
    var lo = pts[i - 1][0] + gap(pts[i - 1][0]), n = pts[i + 1];
    if (!n) return [lo, Infinity];
    return [lo, n[0] - MIN_GAP <= MIN_GAP / GAP_K ? n[0] - MIN_GAP : n[0] / (1 + GAP_K)];
  }
  // the page's clamp (a value that is not a number: the default)
  function clampS(x, s) { x = +x; return x === x && isFinite(x) ? Math.max(s.min, Math.min(s.max, x)) : s.def; }
  // tints: rrggbb display values; a layer's colour = mix(natural, picked, strength)
  var WHITE = 'ffffff';
  function tintOf(t) { t = String(t == null ? '' : t).replace(/^#/, '').toLowerCase(); return /^[0-9a-f]{6}$/.test(t) ? t : WHITE; }
  function tintRgb(t) { t = tintOf(t); return [parseInt(t.slice(0, 2), 16) / 255, parseInt(t.slice(2, 4), 16) / 255, parseInt(t.slice(4, 6), 16) / 255]; }
  function rgbHex(c) { return c.map(function (v) { var n = Math.round(Math.max(0, Math.min(1, v)) * 255); return (n < 16 ? '0' : '') + n.toString(16); }).join(''); }
  function strength(k) { k = +k; return isFinite(k) ? Math.max(0, Math.min(1, k)) : 0; }
  // the page's round 8 multiplied tint t at brightness b -> the colour it produced (with the drawn sky's horizon colour)
  function oldTint(t, b) { var c = tintRgb(t); return rgbHex(DRAWN.band.map(function (h, i) { return h * b * c[i]; })); }
  // a layer's or the band's tint made usable: { t (rrggbb, or '' when unset), k }; k null = round 8 data (t without k)
  function tintFix(t, k, b) {
    var v = /^[0-9a-f]{6}$/.test(String(t || '').replace(/^#/, '').toLowerCase()) ? tintOf(t) : '';
    if (k == null) return v && v !== WHITE ? { t: oldTint(v, b), k: 1 } : { t: '', k: 0 };
    return { t: v, k: strength(k) };
  }
  // a layer's brightness: its own, or (older data) the fog brightness fb for a "fog" layer, the haze brightness hb for a "haze" one
  function layerB(l, fb, hb) {
    var b = +l.b;
    if (!(l.b != null && isFinite(b))) b = l.haze ? +hb : +fb;
    return isFinite(b) ? Math.max(LAYER_B.min, Math.min(LAYER_B.max, b)) : LAYER_B.def;
  }
  // layers made usable: at most F_LAYERS layers of 1..F_POINTS points sorted by distance, values in range, the first
  // point at the border (its amount kept; a line starting beyond it gets one at 0), every next one gap() beyond
  function cleanLayers(L, fb, hb) {
    var out = [];
    (Array.isArray(L) ? L : []).slice(0, F_LAYERS).forEach(function (l) {
      var pts = (l && Array.isArray(l.pts) ? l.pts : []).map(function (p) {
        var d = +p[0], a = +p[1], h = +p[2];
        return [isFinite(d) ? Math.max(0, d) : 0, isFinite(a) ? Math.max(0, Math.min(1, a)) : 0, isFinite(h) ? Math.max(1, Math.min(H_NONE, h)) : H_NONE];
      }).sort(function (p, q) { return p[0] - q[0]; });
      if (!pts.length) return;
      if (pts[0][0] > 0) pts.unshift([0, 0, pts[0][2]]); else pts[0][0] = 0;
      for (var i = 1; i < pts.length; i++) pts[i][0] = Math.max(pts[i][0], pts[i - 1][0] + gap(pts[i - 1][0]));
      var lb = layerB(l, fb, hb), tf = tintFix(l.t, l.t != null && l.k == null && !l._new ? null : l.k == null ? 0 : l.k, lb);
      out.push({ on: l.on !== false, b: lb, t: tf.t, k: tf.k, pts: pts.slice(0, F_POINTS) });
    });
    return out;
  }
  // a look's F values made usable (as the page's set() reads them): the scalars clamped, the layers cleaned (none given:
  // the page's starting layers), the band's tint fixed
  function fValues(v) {
    v = v || {}; var o = {};
    F_SCALARS.forEach(function (s) { o[s.key] = clampS(v[s.key], s); });
    o.layers = cleanLayers(Array.isArray(v.layers) ? v.layers : F_DEF_LAYERS, v.bright, v.hazeB);
    var hf = tintFix(v.hazeT, v.hazeTk == null ? 0 : v.hazeTk, o.hazeB); o.hazeT = hf.t; o.hazeTk = hf.k;
    return o;
  }
  // 1.46's fog as F (the page's presetF): F { dens, start, grad, height, sky, fogB, skyB } -> layer A (start, 0) - (start +
  // gradient, density) at the fog's height and brightness, layer B (start + gradient, 0) - (FAR_K (start + gradient),
  // density) with no height limit at the sky's brightness, ceiling = density, the band = density at the "on the sky"
  // height with softness 0.5 (exactly 1.46's sky rule exp(-ln 3 tan e / tan height)), haze brightness = the sky's.
  // A gradient under the least passage is widened to it (the sliders' least gradient, 100 m, is above it)
  function presetF(F) {
    var e = F.start + F.grad, g = Math.max(F.grad, gap(F.start)), e2 = F.start + g;
    var fb = F.fogB == null ? LAYER_B.def : F.fogB, sb = F.skyB == null ? BRIGHT.def : F.skyB;
    return { layers: cleanLayers([{ on: true, b: fb, pts: [[F.start, 0, F.height], [e2, F.dens, F.height]] }, { on: true, b: sb, pts: [[e2, 0, H_NONE], [FAR_K * e, F.dens, H_NONE]] }]),
      ceil: F.dens, view: 0, band: F.dens, bandH: F.sky, soft: 0.5, hazeB: sb, hazeT: '', hazeTk: 0 };
  }
  function sstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  // the rim fade's distance (the end of what is built: the L-infinity distance beyond the border, as the margins are)
  function fogOut(ar, x, z) { return Math.max(ar[0] - x, x - ar[2], ar[1] - z, z - ar[3]); }
  // the fog's rounded distance beyond the border (<= 0 inside: 0)
  function roundOut(ar, x, z) { var dx = Math.max(ar[0] - x, x - ar[2], 0), dz = Math.max(ar[1] - z, z - ar[3], 0); return Math.sqrt(dx * dx + dz * dz); }
  // a layer's values at r: { a, inv } (inv = 1 / height, 0 = no limit)
  function fCurve(l, r) {
    var P = l.pts, a = P[0][1], inv = P[0][2] < H_NONE ? 1 / P[0][2] : 0;
    for (var i = 0; i < P.length - 1; i++) {
      var p = P[i], q = P[i + 1], qi = q[2] < H_NONE ? 1 / q[2] : 0, pi = p[2] < H_NONE ? 1 / p[2] : 0;
      if (r >= q[0]) { a = q[1]; inv = qi; continue; }
      var t = sstep(p[0], q[0], r); a = p[1] + (q[1] - p[1]) * t; inv = pi + (qi - pi) * t; break;
    }
    return { a: a, inv: inv };
  }
  // F: a look's F values (fValues / lookFog); cfg: { ar: [x0, z0, x1, z1] the playable box, y0 the map's mean ground
  // height } -> { total, b (the fog's brightness there: the layers laid in order), x: [per layer] } at p (game axes)
  function fogAt(cfg, p, F) {
    var r = roundOut(cfg.ar, p[0], p[2]), hh = p[1] - cfg.y0, keep = 1, b = -1, x = [], L = cleanLayers(F.layers, F.bright, F.hazeB);
    L.forEach(function (l) {   // inside the border (r <= 0) no layer gives fog, whatever its first point says
      var c = fCurve(l, r), v = l.on && F.ceil > 0 && r > 0 ? Math.min(c.a / F.ceil, 1) * Math.exp(-Math.max(hh, 0) * c.inv) : 0;
      x.push(v); keep *= 1 - v; if (l.on) b = b < 0 ? l.b : b + (l.b - b) * v;
    });
    return { total: F.ceil > 0 ? F.ceil * (1 - keep) : 0, b: Math.max(b, 0), x: x };
  }
  // the haze band's amount on the sky at the view's elevation sine e: the strength at and under the horizon, above it
  // strength x exp(-ln 3 (tan e / tan height)^p), p = 4^(1 - 2 softness) - a third at the height at any softness
  function hazeAt(F, e) {
    if (e <= 0) return F.band;
    var te = e / Math.max(Math.sqrt(1 - e * e), 1e-3);
    return F.band * Math.exp(-Math.log(3) * Math.pow(te / Math.max(Math.tan(F.bandH * Math.PI / 180), 1e-3), Math.pow(4, 1 - 2 * F.soft)));
  }
  // 22.12: the map's own fog numbers (mapbuild.js fogOf) as hazeOD takes them. The game counts in powers of 2: its fog
  // is 1 - 2^-(q x (distance - S)), q = D 2^(-F (camera y - H)) (1 - 2^-f) / f, f = F x (the point's y - the camera's) - read from
  // its shader (outputs/far-relief-look-2026-12-22); in powers of e that is hazeOD with F x ln 2 and a factor ln 2 squared
  var LN2 = Math.LN2;
  function gameHaze(g) { return g ? { D: g.D, H: g.H, F: g.F * LN2, S: g.S, k: LN2 * LN2 } : { D: 0, H: 0, F: 0, S: 0, k: 0 }; }
  // the game's fog and sky colours of a map as the "game" look draws them (display values): { color: its fog's colour at the
  // sky's brightness 1, glow: the sun's in it }. The game's colours are HDR under a tone curve that is not read, so the
  // brightness is a GUESS: its hue GAME_HUE of the way from our sky's horizon colour `band` at that colour's brightness;
  // the glow's strength GAME_GLOW is a GUESS too
  var GAME_HUE = 0.35, GAME_GLOW = 0.35;
  function gameColours(g, band) {
    var lum = function (c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; }, a = band.map(function (v) { return v * 1.05; }), top = Math.max(g.color[0], g.color[1], g.color[2], 1e-6);
    var h = g.color.map(function (v) { return Math.pow(Math.max(v, 0) / top, 1 / 2.2); }), q = lum(a) / Math.max(lum(h), 1e-6);
    return { color: a.map(function (v, i) { return v + (h[i] * q - v) * GAME_HUE; }), glow: g.glow.map(function (v) { return Math.pow(Math.max(v, 0), 1 / 2.2) * GAME_GLOW; }) };
  }
  // the map's own haze (round 5d, environment.xml Fog values D, H, F, S; since 22.12 every map's own, gameHaze): an exponential height
  // fog along the view ray from the camera - the map's atmosphere, a Map setting of its own, not part of the surroundings.
  // 29.11 after 1.44 (the user: from a camera pulled out past the border the map drowned): counted only over the part of
  // the ray inside the playable box's column (x, z within ar, any height) - hazeSpan, the slab cut of the ray c..c+w as
  // [t0, t1] of its length - and from the start distance S off the camera on, as before. A ray wholly inside (a camera
  // over the map) is counted as it was; the stretch between a camera beyond the border and the map adds nothing (what
  // lies outside the box is the fog's: fogAt). w's tiny components take +1e-6 (the shader's division the same).
  // 30.11 after 1.45 (the user: the clipped haze adds little, the old one may give the depth he is after): the reach a
  // choice - `all` counts the whole ray as before 1.45 (1.44's fogOD haze term: from the start distance off the camera
  // on; a camera far out sees the map through the haze again - accepted, his to judge); m the strength factor on k
  function hazeSpan(ar, c, w) {
    var t0 = 0, t1 = 1;
    [[0, ar[0], ar[2]], [2, ar[1], ar[3]]].forEach(function (q) {
      var d = Math.abs(w[q[0]]) < 1e-6 ? 1e-6 : w[q[0]], a = (q[1] - c[q[0]]) / d, b = (q[2] - c[q[0]]) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    });
    return [t0, t1];
  }
  function hazeOD(E, ar, c, w, all, m) {
    var s = all ? [0, 1] : hazeSpan(ar, c, w), k = m == null ? 1 : clampR(m, HAZE_K);
    if (!(s[1] > s[0])) return 0;
    var L = Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) || 1e-6, base = k * E.k * E.D * Math.exp(Math.min(3, -E.F * (c[1] + s[0] * w[1] - E.H))), fd = E.F * w[1] * (s[1] - s[0]);
    return base * (Math.abs(fd) > 1e-3 ? (1 - Math.exp(-fd)) / fd : 1) * Math.max(s[1] * L - Math.max(E.S, s[0] * L), 0);
  }
  // 22.12: with no sky behind, what the haze hides goes into BLACK: the game's dense hazes (Himmelsdorf, the night maps) would only darken
  // the map. The factor that keeps such a haze at what every map had before the maps' own numbers: 13 % hidden 500 m away from 60 m up
  var HAZE_BLACK = 0.14;
  function hazeOnBlack(E, y0) { var od = E ? hazeOD(E, null, [0, y0 + 60, 0], [500, -60, 0], true) : 0; return od > HAZE_BLACK ? HAZE_BLACK / od : 1; }
  // ---- a LOOK (03.12, BACKLOG 157): the preview page's own object, taken as it is -
  //   { fog: 'F' | 'C' | 'off' (the mode), sky: 'off' | 'drawn' | 'game', skyB, raise, mix (the picture's share),
  //     far (the far relief switch), values: { F: { layers: [{ on, b, t, k, pts: [[d, a, h], ...] }], ceil, view, band,
  //     bandH, soft, hazeB, hazeT, hazeTk }, C: { dens, start, grad, height, sky, bright } } }
  // (the map, its end, Outside and the camera are not part of a look). Mode F draws values.F; C (the Surroundings
  // sliders, sliderLook) by presetF - the page's "1.46" button; any other mode (off) no fog. The looks file (fileLook)
  // always carries F's values (the page converts its other modes itself).
  // The route to the shaders (the two fog floats were full): shared uniform objects - every value a Float32Array, which
  // three.js's uniform cloning passes on by reference, so one write reaches every material. uSfP[F_LAYERS x F_POINTS]
  // the points (distance, amount, 1 / height or 0 = no limit), uSfL[F_LAYERS] per layer (point count, on, brightness,
  // tint strength), uSfT[F_LAYERS] the layers' tints, uSfX (ceiling, view range, layer count, 22.12: 1 = the game's own fog, 24.12: with
  // the layers under it if the look has some), uSfS the sky band (tan of
  // its height, strength, exponent), uSfH the band's tint (rgb, strength), uSfLook (0 off / 1 drawn / 2 game, the
  // picture's share, the sky's brightness, the haze brightness), uSfMap (the map's haze on, its reach everywhere, its
  // strength, the far relief shown), uSfSun the way to the sun (game axes; playback.js setSun)
  function uniforms() {
    var u = function (n) { return { value: new Float32Array(n) }; };
    return { uSfP: u(4 * F_LAYERS * F_POINTS), uSfL: u(4 * F_LAYERS), uSfT: u(3 * F_LAYERS), uSfX: u(4), uSfS: u(4), uSfH: u(4), uSfLook: u(4), uSfMap: u(4), uSfSun: u(3) };
  }
  // 24.12 (the user: the game's fog is right for the distance, close by there is hardly any - his own fog there): is the game's own
  // fog in the look - alone (fog 'game') or over the look's layers (the mark game: true; its haze on the sky is then the game's)
  function ofGame(look) { return !!look && (look.fog === 'game' || look.game === true); }
  // the F values a look draws, or null (no fog)
  function lookFog(look) {
    var v = (look && look.values) || {}, m = look && look.fog;
    if (m === 'F') return fValues(v.F);
    if (m === 'C') {
      var c = v.C || {};
      return fValues(presetF({ dens: clampR(c.dens, FOG), start: clampR(c.start, FOG_START), grad: clampR(c.grad, FOG_GRAD), height: clampR(c.height, FOG_HEIGHT),
        sky: clampR(c.sky, FOG_SKY), fogB: clampR(c.bright, FOGB), skyB: clampR(look.skyB, BRIGHT) }));
    }
    return null;
  }
  function put(a, i, v) { for (var j = 0; j < v.length; j++) a[i + j] = v[j]; }
  // a look into U; env { on: the surroundings switch (off: no sky, no fog), sky: the map's panorama record (null: none) }.
  // The look itself is not changed
  function setLook(U, look, env) {
    look = look || {}; env = env || {};
    var choice = CHOICES.indexOf(look.sky) >= 0 ? look.sky : DEFAULT, natural = mode(choice, env.sky), on = env.on !== false;
    var m = on ? natural : 'off', F = on ? lookFog(look) : null, L = F ? F.layers : [];
    var skyB = clampR(look.skyB, BRIGHT), mix = clampR(look.mix, MIX), raise = clampR(look.raise, RAISE);
    for (var li = 0; li < F_LAYERS; li++) {
      var l = L[li];
      put(U.uSfL.value, 4 * li, [l ? l.pts.length : 0, l && l.on ? 1 : 0, l ? l.b : 0, l && l.t ? l.k : 0]);
      put(U.uSfT.value, 3 * li, tintRgb(l && l.t));
      for (var pi = 0; pi < F_POINTS; pi++) { var p = l && l.pts[pi]; put(U.uSfP.value, 4 * (li * F_POINTS + pi), [p ? p[0] : 0, p ? p[1] : 0, p && p[2] < H_NONE ? 1 / p[2] : 0, 0]); }
    }
    var byGame = on && ofGame(look);
    put(U.uSfX.value, 0, [F ? F.ceil : 0, F ? F.view : 0, L.length, byGame ? 1 : 0]);
    put(U.uSfS.value, 0, F ? [Math.tan(F.bandH * Math.PI / 180), F.band, Math.pow(4, 1 - 2 * F.soft), 0] : [1, 0, 1, 0]);
    var hc = tintRgb(F && F.hazeT); put(U.uSfH.value, 0, [hc[0], hc[1], hc[2], F && F.hazeT ? F.hazeTk : 0]);
    put(U.uSfLook.value, 0, [m === 'game' ? 2 : m === 'drawn' ? 1 : 0, mix, skyB, F ? F.hazeB : 0]);
    return { choice: choice, natural: natural, mode: m, skyB: skyB, mix: mix, raise: raise, far: look.far !== false, fog: F, game: byGame };
  }
  // what is not part of a look: the map's own haze (Settings > Map) and whether the far relief is shown (the rim fade's range)
  function setMap(U, o) { put(U.uSfMap.value, 0, [o.haze ? 1 : 0, o.reach ? 1 : 0, clampR(o.k, HAZE_K), o.far ? 1 : 0]); }
  // the Surroundings sliders as a look: o { sky (the choice), skyB, raise, mix, far, dens, start, grad, height, fogSky, fogB }
  function sliderLook(o) {
    return { fog: 'C', sky: o.sky, skyB: o.skyB, raise: o.raise, mix: o.mix, far: !!o.far,
      values: { C: { dens: o.dens, start: o.start, grad: o.grad, height: o.height, sky: o.fogSky, bright: o.fogB } } };
  }
  // ---- the looks file (03.12, BACKLOG 157 stage 2): the preview page writes the slots the user marks "To game" into
  // mods/configs/local.armor_inspector/looks/fog.js (the page's gameLook, outputs/preview/fog/page.js, owns its shape):
  //   (window.BullbaFogLooks || ...).receive({ version: 1, stamp: <ms>, looks: [{ slot, fog: null | F's values,
  //     sky: { choice, bright, horizon, share }, far }] })
  // playback.js loads it about once a second; this is the logic. LOOKS_VERSION: the one shape this reader knows
  var LOOKS_VERSION = 1;
  // one look of the file -> the look setLook / drawLook take
  function fileLook(l) {
    var s = (l && l.sky) || {}, f = l && l.fog && typeof l.fog === 'object' ? l.fog : null;
    var o = { fog: f ? 'F' : 'off', sky: s.choice, skyB: s.bright, raise: s.horizon, mix: s.share, far: !!(l && l.far), values: f ? { F: f } : {} };
    if (l && l.game === true) o.game = true;   // 24.12: under the game's own fog
    return o;
  }
  // the way back (22.12, the page's own looks: web/playback/fog-editor.js): any look as one of the file's, its fog as F's
  // values made usable (the sliders' by presetF; none, or the game's own fog: null)
  function lookFile(look, slot) {
    var o = { slot: slot, fog: lookFog(look), sky: { choice: CHOICES.indexOf(look.sky) >= 0 ? look.sky : DEFAULT, bright: clampR(look.skyB, BRIGHT),
      horizon: clampR(look.raise, RAISE), share: clampR(look.mix, MIX) }, far: look.far !== false };
    if (ofGame(look)) o.game = true;
    return o;
  }
  // the built-in look (19.12.2026, the owner: a player who turns Surroundings on must see a good look at once, not the
  // black sky of the sliders' starting values): drawn while nothing is chosen in Settings > Surroundings > fog look
  // ("default"). Data in the looks file's own shape, converted by fileLook - replacing it with another of the owner's
  // slots is this one edit. Today his slot 9 as his looks file held it on 11.12 (his choice of 19.12, "for now")
  var DEFAULT_LOOK = { slot: 9, fog: { ceil: 0.9, view: 0, band: 0.93, bandH: 4.5, soft: 0.28, hazeB: 0.6, hazeT: '', hazeTk: 0,
    layers: [{ on: true, b: 0.55, t: '', k: 0, pts: [[0, 0, 5], [20, 0.84, 5]] }, { on: true, b: 0.55, t: '', k: 0, pts: [[0, 0, 35], [150, 0.79, 35]] },
      { on: true, b: 0.6, t: '', k: 0, pts: [[0, 0, 3000], [100, 0, 3000], [460, 0.66, 3000]] }] },
    sky: { choice: 'game', bright: 0.65, horizon: 0, share: 1 }, far: true };
  // the choice "custom": the Surroundings sliders (the look before 19.12's default)
  var CUSTOM = 'custom';
  // 22.12: the choice "game": the game's own fog of the map (its numbers, FOG_GLSL sfGame) under its own sky; sky
  // brightness and the rest as the built-in look's
  var GAME = 'game', GAME_LOOK = { fog: 'game', sky: 'game', skyB: 0.65, raise: 0, mix: 1, far: true, values: {} };
  // 24.12: the choice "game + near fog": the same with fog of ours just beyond the border, in the game's fog's colour, gone where
  // the game's own thickens. The layers are the built-in look's two low ones (the user's), low, so hills rise out of them, and going slowly: gone at 2 km they left a ring of clear ground before the game's
  var NEAR = 'near', NEAR_LOOK = { slot: 0, game: true, fog: { ceil: 0.9, view: 0, band: 0.93, bandH: 4.5, soft: 0.28, hazeB: 0.65, hazeT: '', hazeTk: 0,
    layers: [{ on: true, b: 0.65, t: '', k: 0, pts: [[0, 0, 5], [20, 0.84, 5], [1000, 0.7, 5], [5000, 0, 5]] },
      { on: true, b: 0.65, t: '', k: 0, pts: [[0, 0, 35], [150, 0.79, 35], [1000, 0.55, 35], [5000, 0, 35]] }] },
    sky: { choice: 'game', bright: 0.65, horizon: 0, share: 1 }, far: true };
  // the reader's state: the file's looks by slot and the choice (wanted: null = the built-in look, CUSTOM = the sliders, GAME, NEAR,
  // a slot number - remembered even while the file lacks it).
  //   receive(data) -> { list: the list of slots changed, redraw: the look to draw changed } (an unknown version, a
  //                    stamp already read, a malformed file: nothing changes)
  //   pick(null | '' | 'custom' | 'game' | 'near' | slot) -> the same answer for a choice; slots() -> [slot numbers]; drawn() -> the look
  //                    to draw, or null = the sliders ('custom'); nothing chosen, or a chosen slot not in the file: the
  //                    built-in look (fileLook(DEFAULT_LOOK))
  // 22.12: the player's OWN looks (made in the page's fog editor, kept by fog-editor.js), in the file's shape: one with a
  // slot number of the file goes before the file's, the others stand after them
  //   setOwn([looks]) -> the same answer, all of them; putOwn(slot, look | null: gone) one; own() -> [looks] by number
  //   entry(slot) -> the slot's look in the file's shape, or null; inFile(slot), isOwn(slot); free() -> a new look's number,
  //                    above all there are
  function looks() {
    var byslot = {}, order = [], stamp = null, wanted = null, own = {};
    function look(n) { return own[n] ? fileLook(own[n]) : byslot[n]; }
    function ownSlots() { return Object.keys(own).map(Number).sort(function (a, b) { return a - b; }); }
    function slots() { return order.concat(ownSlots().filter(function (n) { return !byslot[n]; })); }
    function key() { var l = drawn(); return l ? JSON.stringify(l) : ''; }
    function drawn() { return wanted === CUSTOM ? null : wanted === GAME ? GAME_LOOK : wanted === NEAR ? fileLook(NEAR_LOOK) : wanted != null && look(wanted) ? look(wanted) : fileLook(DEFAULT_LOOK); }
    function change(fn) { var k0 = key(), o0 = slots().join(); fn(); return { list: slots().join() !== o0, redraw: key() !== k0 }; }
    return {
      receive: function (d) {
        if (!d || d.version !== LOOKS_VERSION || !Array.isArray(d.looks) || d.stamp === stamp) return { list: false, redraw: false };
        return change(function () {
          stamp = d.stamp; byslot = {}; order = [];
          d.looks.forEach(function (l) { var n = l && Math.round(+l.slot); if (n > 0 && !byslot[n]) { byslot[n] = fileLook(l); order.push(n); } });
        });
      },
      pick: function (slot) {
        return change(function () { wanted = slot === CUSTOM || slot === GAME || slot === NEAR ? slot : slot == null || slot === '' || !(Math.round(+slot) > 0) ? null : Math.round(+slot); });
      },
      setOwn: function (list) {
        return change(function () {
          own = {}; (Array.isArray(list) ? list : []).forEach(function (l) { var n = l && Math.round(+l.slot); if (n > 0 && !own[n]) own[n] = lookFile(fileLook(l), n); });
        });
      },
      putOwn: function (slot, l) { return change(function () { if (l) own[slot] = lookFile(fileLook(l), slot); else delete own[slot]; }); },
      own: function () { return ownSlots().map(function (n) { return own[n]; }); },
      entry: function (n) { var l = look(n); return l ? lookFile(l, n) : null; },
      inFile: function (n) { return !!byslot[n]; },
      isOwn: function (n) { return !!own[n]; },
      free: function () { return Math.max.apply(null, [0].concat(slots())) + 1; },
      slots: slots,
      wanted: function () { return wanted; },
      drawn: drawn };
  }
  function num(x) { var t = String(+x); return t.indexOf('.') < 0 && t.indexOf('e') < 0 ? t + '.0' : t; }
  var LOOK_GLSL = ['vec3 lookCol( vec3 d, float g, float mx, float b ) { return ( g > 1.5 ? mix( skyCol5d( d, 1.0 ), skyCol5d( d, 2.0 ), mx ) : skyCol5d( d, g ) ) * b; }',
    'vec3 lookHor( float g, float mx, float b ) { return lookCol( vec3( 1.0, 0.0, 0.0 ), g, mx, b ); }'].join('\n');
  // the fog (fogAt: sfAt), the sky's haze (hazeAt: sfSky), the drawn sky clean (sfDrawn), what lies behind a point
  // (sfBehind: the look's colour by direction under the haze), the rim fade's distance (fogOut) and the map's haze, with
  // the map's constants (playback.js setupHaze). Arrays indexed by loop indices only
  function FOG_GLSL(cfg) {
    var E = cfg.E || { D: 0, H: 0, F: 0, S: 0, k: 0 }, ar = cfg.ar, y0 = num(cfg.y0), g = cfg.game, GC = g && gameColours(g, cfg.band || DRAWN.band), N = F_LAYERS * F_POINTS, v3 = function (c) { return 'vec3( ' + c.map(num).join(', ') + ' )'; };
    return ['uniform vec4 uSfP[ ' + N + ' ]; uniform vec4 uSfL[ ' + F_LAYERS + ' ]; uniform vec3 uSfT[ ' + F_LAYERS + ' ]; uniform vec4 uSfX, uSfS, uSfH, uSfLook, uSfMap; uniform vec3 uSfSun;',
      'float fogOut( vec2 g ) { return max( max( ' + num(ar[0]) + ' - g.x, g.x - ' + num(ar[2]) + ' ), max( ' + num(ar[1]) + ' - g.y, g.y - ' + num(ar[3]) + ' ) ); }',
      'float sfRoundOut( vec2 g ) { vec2 d = max( vec2( max( ' + num(ar[0]) + ' - g.x, g.x - ' + num(ar[2]) + ' ), max( ' + num(ar[1]) + ' - g.y, g.y - ' + num(ar[3]) + ' ) ), 0.0 ); return length( d ); }',
      // (amount, the layers' colour) at the point c + w (c the camera, game axes)
      'vec4 sfAt( vec3 c, vec3 w ) {',
      ' vec3 p = c + w; float r = sfRoundOut( p.xz );',
      ' if ( uSfX.x <= 0.0 || r <= 0.0 ) return vec4( 0.0 );',   // none inside the border
      ' float hh = p.y - ' + y0 + ', L = length( w ), sy = abs( w.y ), keep = 1.0, first = 1.0; vec3 bb = vec3( 0.0 ), hz = ' + (g ? 'uSfX.w > 0.5 ? ' + v3(GC.color) + ' : ' : '') + 'lookHor( uSfLook.x, uSfLook.y, 1.0 );',   // 24.12: under the game's fog its colour, no seam
      ' for ( int l = 0; l < ' + F_LAYERS + '; l ++ ) {',
      '  if ( float( l ) >= uSfX.z ) break;',
      '  vec4 ly = uSfL[ l ];',
      '  if ( ly.y < 0.5 || ly.x < 0.5 ) continue;',
      '  vec2 cv = uSfP[ l * ' + F_POINTS + ' ].yz;',   // (amount, 1 / height) along the layer's line
      '  for ( int i = 0; i < ' + (F_POINTS - 1) + '; i ++ ) {',
      '   if ( float( i ) + 1.5 > ly.x ) break;',
      '   vec4 a = uSfP[ l * ' + F_POINTS + ' + i ], b = uSfP[ l * ' + F_POINTS + ' + i + 1 ];',
      '   if ( r >= b.x ) { cv = b.yz; continue; }',
      '   cv = mix( a.yz, b.yz, smoothstep( a.x, b.x, r ) ); break;',
      '  }',
      '  float x = min( cv.x / uSfX.x, 1.0 ) * exp( - max( hh, 0.0 ) * cv.y );',
      '  if ( uSfX.y > 0.0 && cv.y > 0.0 ) { float col = exp( - max( hh, 0.0 ) * cv.y ) / cv.y + max( - hh, 0.0 ); x *= 1.0 - exp( - min( col * L / max( sy, 1e-4 * L ), L ) / uSfX.y ); }',
      '  vec3 lc = mix( hz * ly.z, uSfT[ l ], ly.w ); keep *= 1.0 - x; bb = first > 0.5 ? lc : mix( bb, lc, x ); first = 0.0;',
      ' }',
      ' return vec4( uSfX.x * ( 1.0 - keep ), bb ); }',
      // 22.12: the game's fog colour and the sun's glow in it in direction d (gameColours)
      'vec3 sfGameCol() { return ' + (g ? v3(GC.color) : 'vec3( 0.0 )') + ' * uSfLook.z; }',
      'vec3 sfGameGlow( vec3 d ) { return ' + (g ? v3(GC.glow) + ' * pow( max( dot( d, uSfSun ), 1e-4 ), ' + num(Math.max(g.glowE, 1e-3)) + ' )' : 'vec3( 0.0 )') + '; }',
      // the drawn sky clean: the zenith colour above the horizon, into the below colour under it (the haze is laid over it)
      'vec3 sfDrawn( vec3 d ) { return d.y >= 0.0 ? ' + v3(DRAWN.zen) + ' : mix( ' + v3(DRAWN.zen) + ', ' + v3(DRAWN.below) + ', smoothstep( 0.0, 0.10, - d.y ) ); }',
      // the sky's colour sc in direction d (normalised) under the haze band: its natural colour toward the picked one
      'vec3 sfSky( vec3 sc, vec3 d ) {',
      // 22.12: under the game's own fog its low sky band instead: full at and under skyLow, gone at skyHigh, squared
      ' if ( uSfX.w > 0.5 ) { ' + (g ? 'float gb = clamp( ( ' + num(g.hi) + ' - d.y ) / ' + num(Math.max(g.hi - g.lo, 1e-3)) + ', 0.0, 1.0 ); return mix( sc, sfGameCol() + sfGameGlow( d ), gb * gb );' : 'return sc;') + ' }',
      ' float te = d.y / max( sqrt( 1.0 - d.y * d.y ), 1e-3 );',
      ' float sb = d.y <= 0.0 ? uSfS.y : uSfS.y * exp( - 1.0986123 * pow( te / max( uSfS.x, 1e-3 ), uSfS.z ) );',
      ' return mix( sc, mix( lookHor( uSfLook.x, uSfLook.y, uSfLook.w ), uSfH.rgb, uSfH.w ), sb ); }',
      // what lies behind in direction d: the look's colour with the clean drawn sky at the sky's brightness, then the haze
      'vec3 sfBehind( vec3 d ) {',
      ' vec3 lk = uSfLook.x < 0.5 ? skyCol5d( d, 0.0 ) : uSfLook.x > 1.5 ? mix( sfDrawn( d ), skyCol5d( d, 2.0 ), uSfLook.y ) : sfDrawn( d );',
      ' return sfSky( lk * uSfLook.z, d ); }',
      'vec2 hazeSpan( vec3 c, vec3 w ) { vec2 d = vec2( abs( w.x ) < 1e-6 ? 1e-6 : w.x, abs( w.z ) < 1e-6 ? 1e-6 : w.z );',
      ' vec2 a = ( vec2( ' + num(ar[0]) + ', ' + num(ar[1]) + ' ) - c.xz ) / d, b = ( vec2( ' + num(ar[2]) + ', ' + num(ar[3]) + ' ) - c.xz ) / d, lo = min( a, b ), hi = max( a, b );',
      ' return vec2( max( 0.0, max( lo.x, lo.y ) ), min( 1.0, min( hi.x, hi.y ) ) ); }',
      'float hazeOD( vec3 c, vec3 w, float rch, float m ) { vec2 s = rch > 0.5 ? vec2( 0.0, 1.0 ) : hazeSpan( c, w ); if ( s.y <= s.x ) return 0.0;',
      ' float L = max( length( w ), 1e-6 ), fd = ' + num(E.F) + ' * w.y * ( s.y - s.x );',
      ' float base = m * ' + num(E.k * E.D) + ' * exp( min( 3.0, - ' + num(E.F) + ' * ( c.y + s.x * w.y - ' + num(E.H) + ' ) ) );',
      ' return base * ( abs( fd ) > 1e-3 ? ( 1.0 - exp( - fd ) ) / fd : 1.0 ) * max( s.y * L - max( ' + num(E.S) + ', s.x * L ), 0.0 ); }',
      // 22.12: a point's colour col in the game's own fog, w from the camera c: over the whole ray, whatever the map's haze
      // is set to; the glow counts from its own start with the same density
      'vec3 sfGame( vec3 col, vec3 c, vec3 w ) {',
      ' float od = hazeOD( c, w, 1.0, 1.0 ), L = length( w ), gl = 1.0 - exp( - od * max( L - ' + num(g ? g.glowS : 0) + ', 0.0 ) / max( L - ' + num(E.S) + ', 1e-3 ) );',
      ' return mix( col, sfGameCol(), 1.0 - exp( - od ) ) + sfGameGlow( w / max( L, 1e-6 ) ) * gl; }'].join('\n');
  }
  var GLSL = ['uniform vec4 uSkyR;', 'uniform vec3 uSkyV;',   // row0.xz, row2.xz; v at eye level, v per 90 degrees, u0
    'vec2 skyUv( vec3 g ) { float lx = dot( g.xz, uSkyR.xy ), lz = dot( g.xz, uSkyR.zw );',
    ' float u = fract( uSkyV.z + ( atan( lz, lx ) + 3.14159265 ) / 6.28318531 );',
    ' float el = degrees( asin( clamp( g.y, -1.0, 1.0 ) ) );',
    ' return vec2( u, uSkyV.x - el / 90.0 * uSkyV.y ); }'].join('\n');
  G.BullbaSky = { DRAWN: DRAWN, BLACK: BLACK, CHOICES: CHOICES, DEFAULT: DEFAULT, usable: usable, mode: mode, colours: colours, uv: uv, fade: fade, GLSL: GLSL,
    HORIZON_V: HORIZON_V, RAISE: RAISE, BRIGHT: BRIGHT, MIX: MIX, eyeV: eyeV, LOOK_GLSL: LOOK_GLSL,
    FOG: FOG, FOG_START: FOG_START, FOG_GRAD: FOG_GRAD, FOG_HEIGHT: FOG_HEIGHT, FOGB: FOGB, FOG_SKY: FOG_SKY, HAZE_K: HAZE_K, OLD_DEFAULTS: OLD_DEFAULTS,
    FAR_K: FAR_K, clamp: clampR, hazeSpan: hazeSpan, hazeOD: hazeOD, hazeOnBlack: hazeOnBlack, FOG_GLSL: FOG_GLSL,
    F_LAYERS: F_LAYERS, F_POINTS: F_POINTS, H_NONE: H_NONE, LAYER_B: LAYER_B, F_SCALARS: F_SCALARS, MIN_GAP: MIN_GAP, GAP_K: GAP_K, gap: gap, bounds: bounds,
    tintRgb: tintRgb, tintOf: tintOf, rgbHex: rgbHex, tintFix: tintFix, cleanLayers: cleanLayers, fValues: fValues, presetF: presetF, roundOut: roundOut, fogOut: fogOut, fCurve: fCurve,
    fogAt: fogAt, hazeAt: hazeAt, uniforms: uniforms, lookFog: lookFog, setLook: setLook, setMap: setMap, sliderLook: sliderLook,
    LOOKS_VERSION: LOOKS_VERSION, fileLook: fileLook, lookFile: lookFile, looks: looks, GAME: GAME, GAME_LOOK: GAME_LOOK, NEAR: NEAR, NEAR_LOOK: NEAR_LOOK, ofGame: ofGame, gameHaze: gameHaze, gameColours: gameColours, DEFAULT_LOOK: DEFAULT_LOOK, CUSTOM: CUSTOM };
})(typeof globalThis !== 'undefined' ? globalThis : this);
