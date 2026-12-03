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
   BullbaSky.fogAt(cfg, p, F)   -> [amount, far share] of the fog at a point p (game axes); the same as GLSL fogAt
   BullbaSky.skyFog(F, e)       -> the fog's amount on the sky sphere at the view's elevation sine e (GLSL skyFog);
                                   of F only dens and sky (the haze's height on the sky in degrees, FOG_SKY)
   BullbaSky.skyK(deg)          -> the sky rule's rate for that height (the uniform uFogK)
   BullbaSky.bandEdges(deg)     -> [lower, upper] sines of the drawn sky's grey band for that height (the uniform uBand)
   BullbaSky.fogNear(o) / unfogNear(n), fogFar(o) / unfogFar(f) -> three.js's fogNear / fogFar in the page's own fog
                                   mode (fogNear <= -1), which carry the settings to every material (GLSL surNear / surFar)
   BullbaSky.hazeOD(E, ar, c, w, all, m) -> the map's own haze along the ray from c to c + w, counted only inside the
                                   playable box ar's column (GLSL hazeOD; hazeSpan(ar, c, w) the ray's part inside, GLSL
                                   hazeSpan), or with `all` along the whole ray (the reach "everywhere", as before 1.45);
                                   m the strength slider (HAZE_K: a factor on the map's own k)
   BullbaSky.FOG_GLSL(cfg)      -> those GLSL functions with the map's constants baked (the fog chunk and the sky sphere)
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
  // brightness = the near ground fog's (0..1.5, to black). Steps: the packing below needs them (fogNear / fogFar).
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
  // fog's density (skyK). Before, it came out of the three ground sliders (FAR_K (start + gradient) / height: 1.9 at his
  // values, a third only at 30 degrees). 1..45; 12 a GUESS (he wants less than 30, tunes it in the game). Not packed:
  // only the sky sphere's shader takes it (its uniform uFogK)
  var FOG_SKY = { min: 1, max: 45, def: 12, step: 1 };
  // 30.11 after 1.45 (the user): the map's own haze strength - a factor on the map's k (playback.js HAZE_ENV or the
  // map's own values), 0..3, 1 = the haze as it was; the step 0.2 for the packing's room (fogFar, below)
  var HAZE_K = { min: 0, max: 3, def: 1, step: 0.2 };
  function clampR(x, R) { return x !== '' && x !== null && x !== undefined && isFinite(+x) ? Math.max(R.min, Math.min(R.max, +x)) : R.def; }
  function steps(R) { return Math.round((R.max - R.min) / R.step) + 1; }
  function idx(x, R) { return Math.round((clampR(x, R) - R.min) / R.step); }
  // ---- the fog (29.11 after 1.44). Why 1.44's fog looked as the user saw it (read in the code): its amount was the
  // optical depth integrated ALONG THE VIEW RAY over the part of the ray outside the playable box (1.44 fogOD: the box
  // cut by the ray, both outer parts counted). A camera beyond the border has the whole stretch from itself to the box in
  // that integral, so every ray onto the map - kilometres of fog between - came out fogged, while the relief round the
  // camera, a short ray away, stayed clear. Now the amount at a point comes from WHERE THE POINT IS, never from the
  // camera: r = the point's horizontal distance beyond the playable border (<= 0 inside: nothing, from any camera), the
  // fog rising from 0 at `start` to full at start + gradient, lying on the ground (exp(-(y - y0) / height) above the
  // map's mean ground height y0, full below it), and farther out (from start + gradient to FAR_K times that) passing into
  // a general haze that ignores height and takes the sky's colour at the horizon as shown (its brightness and the
  // game / drawn mix); amount = density x that. The sky sphere (no position) takes a rule by elevation that meets it at the
  // horizon: the density below, above it dying off (to a third at the sky haze slider's height, 30.11 after 1.45;
  // before, as a layer of the fog's height seen at the haze's far distance).
  // FAR_K: a GUESS (reasoned: the general haze complete a few gradients out, inside the far ring's 16-21 km at the defaults)
  var FAR_K = 4;
  function sstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function fogOut(ar, x, z) { return Math.max(ar[0] - x, x - ar[2], ar[1] - z, z - ar[3]); }
  // F: { dens, start, grad, height } (the sliders' values); cfg: { ar: [x0, z0, x1, z1] the playable box, y0 }
  function fogAt(cfg, p, F) {
    var r = fogOut(cfg.ar, p[0], p[2]);
    if (!(F.dens > 0) || r <= F.start) return [0, 0];
    var e = F.start + F.grad, a = sstep(F.start, e, r), w = sstep(e, FAR_K * e, r), g = Math.exp(-Math.max(p[1] - cfg.y0, 0) / F.height);
    return [F.dens * a * (g + (1 - g) * w), w];
  }
  // the sky rule: dens x exp(-K tan(elevation)), K = ln 3 / tan(the slider's degrees): a third of the density at the
  // slider's height, whatever the ground sliders hold; at and under the horizon the density, where the ground fog's far
  // haze meets it (as before)
  function skyK(deg) { return Math.log(3) / Math.tan(clampR(deg, FOG_SKY) * Math.PI / 180); }
  // 30.11 after 1.45 (the user: the grey-to-blue passage he could not set was the DRAWN sky's): the drawn sky's grey band
  // follows the same slider - its edges as sines of elevation, [lower, upper], both angles scaled by the slider against
  // its starting 12 (there: 0.03 and 0.45, the band as before, ~1.7 and ~26.7 degrees), the upper capped at 80 degrees
  // (the zenith stays blue); the horizon colour itself does not change (GLSL skyCol5d's uBand)
  var BAND = [Math.asin(0.03) * 180 / Math.PI, Math.asin(0.45) * 180 / Math.PI], BAND_CAP = 80;
  function bandEdges(deg) {
    var s = clampR(deg, FOG_SKY) / FOG_SKY.def, sin = function (a) { return Math.sin(Math.min(a, BAND_CAP) * Math.PI / 180); };
    return s === 1 ? [0.03, 0.45] : [sin(BAND[0] * s), sin(BAND[1] * s)];
  }
  function skyFog(F, e) {
    if (!(F.dens > 0)) return 0;
    return e <= 0 ? F.dens : F.dens * Math.exp(-skyK(F.sky) * e / Math.max(Math.sqrt(1 - e * e), 1e-3));
  }
  // the map's own haze (round 5d, environment.xml Fog values D, H, F, S and a strength k by eye): an exponential height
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
  // ---- the settings carried to every material in three.js's two fog floats (the page's own mode: fogNear <= -1; the
  // fog chunk is shared, a uniform of our own would need every material's shader): exact integers below 2^24.
  // fogNear = -(1 + haze + 2 (reach + 2 (far + 2 (dens + 101 (fogB + 31 (skyB + 31 mix)))))), each a slider's step
  // index, reach 0 map only / 1 everywhere: at most 16 306 248 states (2 x 2 x 2 x 101 x 31 x 31 x 21) - no more room;
  // fogFar = start + 41 (grad + 60 (height + 100 (hazeK + 16 look))), look 0 off / black, 1 drawn, 2 game: at most
  // 11 808 000 (41 x 60 x 100 x 16 x 3). The sky's haze height (FOG_SKY) goes by the sky sphere's own uniform
  var NEAR = [['haze', null, 2], ['reach', null, 2], ['far', null, 2], ['dens', FOG], ['fogB', FOGB], ['skyB', BRIGHT], ['mix', MIX]];
  var FAR = [['start', FOG_START], ['grad', FOG_GRAD], ['height', FOG_HEIGHT], ['hazeK', HAZE_K], ['look', null, 3]];
  function room(L) { return L.reduce(function (n, f) { return n * (f[1] ? steps(f[1]) : f[2]); }, 1); }
  function pack(L, o) {
    var v = 0, m = 1;
    L.forEach(function (f) { var n = f[1] ? steps(f[1]) : f[2], i = f[1] ? idx(o[f[0]], f[1]) : Math.max(0, Math.min(n - 1, Math.round(+o[f[0]] || 0))); v += i * m; m *= n; });
    return v;
  }
  function unpack(L, v) {
    var o = {};
    L.forEach(function (f, j) {
      var n = f[1] ? steps(f[1]) : f[2], last = j === L.length - 1, k = last ? 0 : Math.floor((v + 0.5) / n), i = last ? v : v - n * k;
      o[f[0]] = f[1] ? f[1].min + i * f[1].step : i; v = k;
    });
    return o;
  }
  function lookOf(m) { return m === 'game' ? 2 : m === 'drawn' ? 1 : 0; }
  function fogNear(o) { return -(1 + pack(NEAR, { haze: o.haze ? 1 : 0, reach: o.reach ? 1 : 0, far: o.far ? 1 : 0, dens: o.dens, fogB: o.fogB, skyB: o.skyB, mix: o.mix == null ? MIX.def : o.mix })); }
  function unfogNear(n) { var o = unpack(NEAR, -n - 1); o.haze = o.haze === 1; o.reach = o.reach === 1; o.far = o.far === 1; return o; }
  function fogFar(o) { return pack(FAR, { start: o.start, grad: o.grad, height: o.height, hazeK: o.hazeK, look: lookOf(o.look) }); }
  function unfogFar(f) { return unpack(FAR, f); }
  function num(x) { var t = String(+x); return t.indexOf('.') < 0 && t.indexOf('e') < 0 ? t + '.0' : t; }
  // GLSL of an unpack; the out names prefixed p (a bare `mix` would hide the built-in). The digit (30.11 after 1.46):
  // k = floor(q / n), corrected by its remainder r = q - n k (exact: integers below 2^24), so a division a GPU rounds
  // either way still gives the right digit. Before: floor((q + 0.5) / n) - exact only below 2^23, where a float32 still
  // holds the .5; 1.46's reach took fogNear above it (picture share >= 0.55), and there q + 0.5 of an odd q rounds up to
  // q + 1: the haze bit read off and the reach inverted (tests/test_far_backdrop.cjs, float32 arithmetic)
  function unpackGLSL(name, L) {
    var args = L.map(function (f) { return 'out float p' + f[0]; }).join(', '), body = [' float q = x, k, r;'];
    L.forEach(function (f, j) {
      var n = f[1] ? steps(f[1]) : f[2], N = num(n), d = j === L.length - 1 ? 'q' : 'r';
      if (j < L.length - 1) body.push(' k = floor( q / ' + N + ' ); r = q - ' + N + ' * k; if ( r < 0.0 ) { k -= 1.0; r += ' + N + '; } else if ( r >= ' + N + ' ) { k += 1.0; r -= ' + N + '; }');
      body.push(' p' + f[0] + ' = ' + (f[1] ? num(f[1].min) + ' + ( ' + d + ' ) * ' + num(f[1].step) : '( ' + d + ' )') + ';' + (j < L.length - 1 ? ' q = k;' : ''));
    });
    return 'void ' + name + '( float x, ' + args + ' ) {\n' + body.join('\n') + ' }';
  }
  var LOOK_GLSL = ['vec3 lookCol( vec3 d, float g, float mx, float b ) { return ( g > 1.5 ? mix( skyCol5d( d, 1.0 ), skyCol5d( d, 2.0 ), mx ) : skyCol5d( d, g ) ) * b; }',
    'vec3 lookHor( float g, float mx, float b ) { return lookCol( vec3( 1.0, 0.0, 0.0 ), g, mx, b ); }'].join('\n');
  // the fog, the sky rule, the haze and the two unpacks with the map's constants (playback.js setupHaze)
  function FOG_GLSL(cfg) {
    var E = cfg.E, ar = cfg.ar, K = num(FAR_K);
    return [unpackGLSL('surNear', NEAR), unpackGLSL('surFar', FAR),
      'float fogOut( vec2 g ) { return max( max( ' + num(ar[0]) + ' - g.x, g.x - ' + num(ar[2]) + ' ), max( ' + num(ar[1]) + ' - g.y, g.y - ' + num(ar[3]) + ' ) ); }',
      'vec2 fogAt( vec3 p, float de, float st, float gr, float h ) {',
      ' float r = fogOut( p.xz ); if ( de <= 0.0 || r <= st ) return vec2( 0.0 );',
      ' float e = st + gr, a = smoothstep( st, e, r ), w = smoothstep( e, ' + K + ' * e, r ), g = exp( - max( p.y - ' + num(cfg.y0) + ', 0.0 ) / h );',
      ' return vec2( de * a * mix( g, 1.0, w ), w ); }',
      'float skyFog( float e, float de, float k ) { return de <= 0.0 ? 0.0 : e <= 0.0 ? de : de * exp( - k * e / max( sqrt( 1.0 - e * e ), 1e-3 ) ); }',
      'vec2 hazeSpan( vec3 c, vec3 w ) { vec2 d = vec2( abs( w.x ) < 1e-6 ? 1e-6 : w.x, abs( w.z ) < 1e-6 ? 1e-6 : w.z );',
      ' vec2 a = ( vec2( ' + num(ar[0]) + ', ' + num(ar[1]) + ' ) - c.xz ) / d, b = ( vec2( ' + num(ar[2]) + ', ' + num(ar[3]) + ' ) - c.xz ) / d, lo = min( a, b ), hi = max( a, b );',
      ' return vec2( max( 0.0, max( lo.x, lo.y ) ), min( 1.0, min( hi.x, hi.y ) ) ); }',
      'float hazeOD( vec3 c, vec3 w, float rch, float m ) { vec2 s = rch > 0.5 ? vec2( 0.0, 1.0 ) : hazeSpan( c, w ); if ( s.y <= s.x ) return 0.0;',
      ' float L = max( length( w ), 1e-6 ), fd = ' + num(E.F) + ' * w.y * ( s.y - s.x );',
      ' float base = m * ' + num(E.k * E.D) + ' * exp( min( 3.0, - ' + num(E.F) + ' * ( c.y + s.x * w.y - ' + num(E.H) + ' ) ) );',
      ' return base * ( abs( fd ) > 1e-3 ? ( 1.0 - exp( - fd ) ) / fd : 1.0 ) * max( s.y * L - max( ' + num(E.S) + ', s.x * L ), 0.0 ); }'].join('\n');
  }
  var GLSL = ['uniform vec4 uSkyR;', 'uniform vec3 uSkyV;',   // row0.xz, row2.xz; v at eye level, v per 90 degrees, u0
    'vec2 skyUv( vec3 g ) { float lx = dot( g.xz, uSkyR.xy ), lz = dot( g.xz, uSkyR.zw );',
    ' float u = fract( uSkyV.z + ( atan( lz, lx ) + 3.14159265 ) / 6.28318531 );',
    ' float el = degrees( asin( clamp( g.y, -1.0, 1.0 ) ) );',
    ' return vec2( u, uSkyV.x - el / 90.0 * uSkyV.y ); }'].join('\n');
  G.BullbaSky = { DRAWN: DRAWN, BLACK: BLACK, CHOICES: CHOICES, DEFAULT: DEFAULT, usable: usable, mode: mode, colours: colours, uv: uv, fade: fade, GLSL: GLSL,
    HORIZON_V: HORIZON_V, RAISE: RAISE, BRIGHT: BRIGHT, MIX: MIX, eyeV: eyeV, LOOK_GLSL: LOOK_GLSL,
    FOG: FOG, FOG_START: FOG_START, FOG_GRAD: FOG_GRAD, FOG_HEIGHT: FOG_HEIGHT, FOGB: FOGB, FOG_SKY: FOG_SKY, HAZE_K: HAZE_K, OLD_DEFAULTS: OLD_DEFAULTS,
    ROOM: { near: room(NEAR), far: room(FAR) }, FAR_K: FAR_K, clamp: clampR,
    fogAt: fogAt, skyFog: skyFog, skyK: skyK, bandEdges: bandEdges, hazeSpan: hazeSpan, hazeOD: hazeOD, fogNear: fogNear, unfogNear: unfogNear, fogFar: fogFar, unfogFar: unfogFar, FOG_GLSL: FOG_GLSL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
