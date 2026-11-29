/* Bullba Replays' sky (BACKLOG 148, 29.11.2026): the choice on the top line (off / drawn / game), the drawn sky's colours,
   the game's panorama mapping and the rim fade's range - the parts playback.js's sky and haze code take, pure so that
   node tests them (tests/test_far_backdrop.cjs). The panorama itself is the map builder's arena.sky (mapbuild.js skyOf:
   the forward sky dome's 4096x1024 DXT1 picture, its rotation and its mean colours by elevation).
   BullbaSky.mode(choice, sky)  -> the sky drawn: 'off' | 'drawn' | 'game'; 'game' falls to 'drawn' without a panorama
   BullbaSky.colours(mode, sky) -> {zen, band, below} display values the haze and the rim fade go into (black when off)
   BullbaSky.uv(d, sky)         -> [u, v] of a direction d in game axes (x east, y up, z north); the shader's skyUv
   BullbaSky.fade(margin)       -> [start, end] metres beyond the border of the rim fade for a built margin
   BullbaSky.eyeV(raise, sky)   -> the picture's v drawn at eye level: its horizon row raised by `raise` degrees
   BullbaSky.look(mode, fogB, far, mix) -> the fog's free float (three.js fogFar in the page's fog mode): the sky's look,
                                   the FOG's brightness (29.11 after 1.43: its own, no longer the sky's), whether the far
                                   relief is shown (the fog chunk then ends what is built at the relief's edge,
                                   far-relief.js fade) and the game picture's share in the game look's colours;
                                   BullbaSky.unlook(f) -> [look, fogB, far, mix] (GLSL skyLook, lookFar)
   BullbaSky.fogNear(haze, dens) -> three.js fogNear in the page's fog mode (<= -1): the map's own haze switch and the
                                   fog's density slider; BullbaSky.unfogNear(n) -> [haze, dens] (GLSL fogUnpack(-n))
   BullbaSky.fogDensity(dens)   -> the fog's extinction per metre at its reference height beyond the border
   BullbaSky.fogOD(cfg, c, w, inf, de, haze) -> the optical depth of the page's ONE fog along a ray (game axes), the
                                   same as GLSL fogOD (BullbaSky.FOG_GLSL(cfg)): the fog chunk (every material) and the
                                   sky sphere (a ray without end) both take it
   BullbaSky.GLSL               -> skyUv() for the sky sphere's shader (uniforms uSkyR, uSkyV)
   BullbaSky.LOOK_GLSL          -> skyLook(d, f): the fog's colour by direction - skyCol5d of the look (the game look
                                   mixed with the drawn one by the picture's share) times the fog's brightness
   29.11 after 1.42 (the user: the painted mountains lay below the horizon line, the map looked as if on a mountain top;
   the picture too bright; an empty band between the map's edge and the picture) - three Settings sliders, EXPERIMENTAL,
   tuned by eye in the game: the horizon's height (degrees off the measured row), the sky's brightness and the
   horizon haze over the picture (the same colours the rim fade and the haze go into).
   29.11 after 1.43 (the user: +-10 degrees not enough; the haze dense sideways but clear under and near the map, the
   picture's lower part and the hole under it bare, no fog on the far relief; the drawn sky looks better - blend them):
   the horizon slider +-45 degrees; ONE fog (fogOD below) - the map's own light haze plus a fog that begins at the
   playable border and thickens with distance beyond it and downward; Settings > Sky: fog density, fog brightness (to
   black), the picture's share against the drawn sky. All EXPERIMENTAL. */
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
  // the rim fade: over the last 45 m of what was built beyond the border (the map's margin), as round 5d's 15..60 m
  function fade(margin) { return [margin - 0.75 * Math.min(margin, 60), margin]; }
  // The picture's own horizon row (29.11 after 1.42): v 0.743 - MEASURED on Fjords' 4096x1024 level (the map's fixture,
  // mapbuild.js decodeColour): over the open sea (u 0.39-0.44) the sky ends and the flat sea colour begins at row 760 of
  // 1024; Prokhorovka's far plain meets its hazy ridge foot at ~0.745 (2048 level, looked at by rows). The flat ground at
  // infinity vanishes at eye level whatever the camera's height, so this row is drawn at elevation 0 (the map's
  // horizontal plane). Before: v 0.72 (mapbuild.js SKY_V0, a guess) - the picture 2.5 degrees too low, its mountains
  // under the horizon line. The client's dome itself carries v 0.757 at eye level (its vertices, docs/KNOWLEDGE.md 19);
  // what the shader's g_horizon / g_yBias add is unknown - hence the slider (raise, degrees, + lifts the picture).
  // 29.11 after 1.43 (the user: +-10 not enough, do not fear overdoing it): +-45 degrees
  var HORIZON_V = 0.743, RAISE = { min: -45, max: 45, def: 0 };
  function eyeV(raise, sky) {
    var r = isFinite(+raise) ? Math.max(RAISE.min, Math.min(RAISE.max, +raise)) : RAISE.def;
    return HORIZON_V + r / 90 * (sky && sky.per90 > 0 ? sky.per90 : 0.821);
  }
  // Brightness (0.3..1.5; default 0.7 - a GUESS, calmer than the picture as it is, which the user found too bright):
  // the sky sphere's colour (29.11 after 1.43: the fog has its own brightness, FOGB, default the same 0.7, so with both
  // alike the map's edge still fades into exactly what lies behind it). Horizon haze (0..1; default 0.6 - a GUESS): how much the picture near and
  // under the horizon is covered with those colours (sky.GLSL users: the sphere's shader in playback.js).
  var BRIGHT = { min: 0.3, max: 1.5, def: 0.7 }, HAZE = { min: 0, max: 1, def: 0.6 };
  // ---- the fog (29.11 after 1.43). Why the haze before it looked as the user saw it on 1.43 (read in the code):
  //  - the haze was the map's environment fog (0.0004 per m on Prokhorovka) integrated over the view distance with a
  //    factor exp(-0.004 x camera height): it depends on the ray's length and the camera's height only, not on where the
  //    map ends - from a raised camera the short rays down onto and near the map stay clear, the kilometres-long rays
  //    sideways thicken;
  //  - the sky sphere took no fog at all (fog: false); its only cover was the horizon haze, a function of the view's
  //    elevation alone, reaching 2 + 23 x haze degrees under the horizon (16 at 0.6): the picture's lower rows and the
  //    plain colour under its last row (~28 degrees down) stayed bare;
  //  - with the far relief on, the rim fade (a smoothstep of the point's horizontal distance beyond the border) moved to
  //    a quarter of the relief's reach .. its reach - 4-5 km .. 16-20 km out - so the first kilometres of relief had only
  //    the weak distance haze; and with the sky off everything faded into black.
  // Now ONE fog: the map's haze as before plus a fog of density fogDensity(dens) x exp(-(y - y0) / FOG_H) per metre at
  // every point outside the playable box (nothing inside), integrated along the ray in closed form (the box cut by the
  // ray, an exponential in height on each part); a ray without end (the sky sphere) below the horizon meets endless
  // fog: full. The rim fade stays only to hide the end of what is built (the 60 m margin, or the relief's outer edge).
  // FOG_H 150 m and y0 the map's mean ground height: GUESSES (reasoned: valleys beyond the map fill, ridges rise out).
  var FOG = { min: 0, max: 1, def: 0.4 }, FOGB = { min: 0, max: 1.5, def: 0.7 }, MIX = { min: 0, max: 1, def: 1 }, FOG_H = 150;
  function clampR(x, R) { return x !== '' && x !== null && isFinite(+x) ? Math.max(R.min, Math.min(R.max, +x)) : R.def; }
  // 0 at 0; else 1e-4 .. 0.1 per metre, ten times a third of the slider (0.4: 1.6e-3 - 80 % gone in ~1 km at y0)
  function fogDensity(d) { d = clampR(d, FOG); return d > 0 ? 1e-4 * Math.pow(10, 3 * d) : 0; }
  // the look (0 off / black, 1 drawn, 2 game), the fog's brightness, the far relief's switch and the picture's share
  // (twentieths) share three.js's fogFar, free in the page's fog mode (fogNear < 0): f = 32 x mix + 16 x far + 4 x look +
  // fogB, fogB < 4, look < 4
  function look(m, fb, far, mix) {
    return 32 * Math.round(clampR(mix == null ? MIX.def : mix, MIX) * 20) + (far ? 16 : 0) + 4 * (m === 'game' ? 2 : m === 'drawn' ? 1 : 0) + clampR(fb, FOGB);
  }
  function unlook(f) { var x = Math.floor(f / 32), h = f - 32 * x, r = h >= 16 ? 1 : 0; h -= 16 * r; var g = Math.floor(h / 4); return [g, h - 4 * g, r, x / 20]; }
  // fogNear = -(1 + haze + 2 x density in hundredths)
  function fogNear(haze, d) { return -(1 + (haze ? 1 : 0) + 2 * Math.round(clampR(d, FOG) * 100)); }
  function unfogNear(n) { var q = -n - 1, k = Math.floor(q / 2); return [q - 2 * k, k / 100]; }
  var LOOK_GLSL = ['float lookFar( float f ) { return mod( f, 32.0 ) >= 16.0 ? 1.0 : 0.0; }',
    'vec3 lookCol( vec3 d, float g, float mx, float b ) { return ( g > 1.5 ? mix( skyCol5d( d, 1.0 ), skyCol5d( d, 2.0 ), mx ) : skyCol5d( d, g ) ) * b; }',
    'vec3 skyLook( vec3 d, float f ) { float x = floor( f / 32.0 ); float h = f - 32.0 * x; h -= 16.0 * lookFar( f ); float g = floor( h / 4.0 ); return lookCol( d, g, x / 20.0, h - 4.0 * g ); }',
    'vec2 fogUnpack( float n ) { float q = n - 1.0; float k = floor( q / 2.0 ); return vec2( q - 2.0 * k, k / 100.0 ); }',
    // (named apart from three.js's fogDensity uniform of FogExp2)
    'float fogDens( float d ) { return d > 0.0 ? 1e-4 * pow( 10.0, 3.0 * d ) : 0.0; }'].join('\n');
  // the fog's optical depth. cfg: { ar: [x0, z0, x1, z1] the playable box, y0, E: the map's haze { D, H, F, S, k } };
  // c the camera, w the ray to the point (inf 0) or its unit direction (inf 1, no end), game axes; de per metre; haze 0/1
  var BIG = 1e9;
  function seg(cy, dy, y0, a, b) {   // the integral of exp(-(cy + s dy - y0) / FOG_H) ds over [a, b] (b Infinity: no end)
    var e = function (s) { return Math.exp(Math.max(-80, Math.min(40, -(cy + s * dy - y0) / FOG_H))); }, k = dy / FOG_H;
    if (b === Infinity) return dy > 1e-6 ? e(a) / k : BIG;
    if (b <= a) return 0;
    return Math.abs(k * (b - a)) < 1e-3 ? (b - a) * e((a + b) / 2) : (e(a) - e(b)) / k;
  }
  function fogOD(cfg, c, w, inf, de, haze) {
    var L = inf ? 1 : Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) || 1e-6, d = [w[0] / L, w[1] / L, w[2] / L], end = inf ? Infinity : L, od = 0, E = cfg.E;
    if (haze && E) {   // the map's own haze, as round 5d (its strength k); without end: the same height integral to infinity
      var base = E.k * E.D * Math.exp(Math.min(3, -E.F * (c[1] - E.H)));
      if (inf) od += d[1] > 1e-6 ? base / (E.F * d[1]) : BIG;
      else { var fd = E.F * d[1] * L; od += base * (Math.abs(fd) > 1e-3 ? (1 - Math.exp(-fd)) / fd : 1) * Math.max(L - E.S, 0); }
    }
    if (de > 0) {
      var ar = cfg.ar, lo = -Infinity, hi = Infinity;
      [[0, ar[0], ar[2]], [2, ar[1], ar[3]]].forEach(function (A) {
        var p = c[A[0]], v = d[A[0]];
        if (Math.abs(v) < 1e-9) { if (p < A[1] || p > A[2]) { lo = Infinity; hi = -Infinity; } return; }
        var t1 = (A[1] - p) / v, t2 = (A[2] - p) / v; lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      });
      var a = Math.max(lo, 0), b = Math.min(hi, end);
      od += de * (a < b ? seg(c[1], d[1], cfg.y0, 0, a) + seg(c[1], d[1], cfg.y0, b, end) : seg(c[1], d[1], cfg.y0, 0, end));
    }
    return Math.min(od, BIG);
  }
  function num(x) { var t = String(+x); return t.indexOf('.') < 0 && t.indexOf('e') < 0 ? t + '.0' : t; }
  // the same in GLSL with the map's constants baked (playback.js setupHaze: the fog chunk and the sky sphere)
  function FOG_GLSL(cfg) {
    var E = cfg.E, ar = cfg.ar, y0 = num(cfg.y0), H = num(FOG_H);
    return ['float fogE( float cy, float dy, float s ) { return exp( clamp( - ( cy + s * dy - ' + y0 + ' ) / ' + H + ', -80.0, 40.0 ) ); }',
      'float fogSeg( float cy, float dy, float a, float b, float inf ) { float k = dy / ' + H + ';',
      ' if ( inf > 0.5 ) return dy > 1e-6 ? fogE( cy, dy, a ) / k : 1e9;',
      ' if ( b <= a ) return 0.0;',
      ' return abs( k * ( b - a ) ) < 1e-3 ? ( b - a ) * fogE( cy, dy, 0.5 * ( a + b ) ) : ( fogE( cy, dy, a ) - fogE( cy, dy, b ) ) / k; }',
      'float fogOD( vec3 c, vec3 w, float inf, float de, float hz ) {',
      ' float L = inf > 0.5 ? 1.0 : max( length( w ), 1e-6 ); vec3 d = w / L; float od = 0.0;',
      ' if ( hz > 0.5 ) { float base = ' + num(E.k * E.D) + ' * exp( min( 3.0, - ' + num(E.F) + ' * ( c.y - ' + num(E.H) + ' ) ) );',
      '  if ( inf > 0.5 ) od += d.y > 1e-6 ? base / ( ' + num(E.F) + ' * d.y ) : 1e9;',
      '  else { float fd = ' + num(E.F) + ' * d.y * L; od += base * ( abs( fd ) > 1e-3 ? ( 1.0 - exp( - fd ) ) / fd : 1.0 ) * max( L - ' + num(E.S) + ', 0.0 ); } }',
      ' if ( de > 0.0 ) { float lo = -1e30, hi = 1e30;',
      '  if ( abs( d.x ) < 1e-9 ) { if ( c.x < ' + num(ar[0]) + ' || c.x > ' + num(ar[2]) + ' ) { lo = 1e30; hi = -1e30; } }',
      '  else { float t1 = ( ' + num(ar[0]) + ' - c.x ) / d.x, t2 = ( ' + num(ar[2]) + ' - c.x ) / d.x; lo = max( lo, min( t1, t2 ) ); hi = min( hi, max( t1, t2 ) ); }',
      '  if ( abs( d.z ) < 1e-9 ) { if ( c.z < ' + num(ar[1]) + ' || c.z > ' + num(ar[3]) + ' ) { lo = 1e30; hi = -1e30; } }',
      '  else { float t1 = ( ' + num(ar[1]) + ' - c.z ) / d.z, t2 = ( ' + num(ar[3]) + ' - c.z ) / d.z; lo = max( lo, min( t1, t2 ) ); hi = min( hi, max( t1, t2 ) ); }',
      '  float e = inf > 0.5 ? 1e30 : L, a = max( lo, 0.0 ), b = min( hi, e );',
      '  od += de * ( a < b ? fogSeg( c.y, d.y, 0.0, a, 0.0 ) + fogSeg( c.y, d.y, b, e, inf ) : fogSeg( c.y, d.y, 0.0, e, inf ) ); }',
      ' return min( od, 1e9 ); }'].join('\n');
  }
  var GLSL = ['uniform vec4 uSkyR;', 'uniform vec3 uSkyV;',   // row0.xz, row2.xz; v at eye level, v per 90 degrees, u0
    'vec2 skyUv( vec3 g ) { float lx = dot( g.xz, uSkyR.xy ), lz = dot( g.xz, uSkyR.zw );',
    ' float u = fract( uSkyV.z + ( atan( lz, lx ) + 3.14159265 ) / 6.28318531 );',
    ' float el = degrees( asin( clamp( g.y, -1.0, 1.0 ) ) );',
    ' return vec2( u, uSkyV.x - el / 90.0 * uSkyV.y ); }'].join('\n');
  G.BullbaSky = { DRAWN: DRAWN, BLACK: BLACK, CHOICES: CHOICES, DEFAULT: DEFAULT, usable: usable, mode: mode, colours: colours, uv: uv, fade: fade, GLSL: GLSL,
    HORIZON_V: HORIZON_V, RAISE: RAISE, BRIGHT: BRIGHT, HAZE: HAZE, eyeV: eyeV, look: look, unlook: unlook, LOOK_GLSL: LOOK_GLSL,
    FOG: FOG, FOGB: FOGB, MIX: MIX, FOG_H: FOG_H, fogDensity: fogDensity, fogNear: fogNear, unfogNear: unfogNear, fogOD: fogOD, FOG_GLSL: FOG_GLSL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
