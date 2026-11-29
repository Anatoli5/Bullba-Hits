/* Bullba Replays' sky (BACKLOG 148, 29.11.2026): the choice on the top line (off / drawn / game), the drawn sky's colours,
   the game's panorama mapping and the rim fade's range - the parts playback.js's sky and haze code take, pure so that
   node tests them (tests/test_far_backdrop.cjs). The panorama itself is the map builder's arena.sky (mapbuild.js skyOf:
   the forward sky dome's 4096x1024 DXT1 picture, its rotation and its mean colours by elevation).
   BullbaSky.mode(choice, sky)  -> the sky drawn: 'off' | 'drawn' | 'game'; 'game' falls to 'drawn' without a panorama
   BullbaSky.colours(mode, sky) -> {zen, band, below} display values the haze and the rim fade go into (black when off)
   BullbaSky.uv(d, sky)         -> [u, v] of a direction d in game axes (x east, y up, z north); the shader's skyUv
   BullbaSky.fade(margin)       -> [start, end] metres beyond the border of the rim fade for a built margin
   BullbaSky.eyeV(raise, sky)   -> the picture's v drawn at eye level: its horizon row raised by `raise` degrees
   BullbaSky.look(mode, bright, far) -> the fog's free float (three.js fogFar in the page's fog mode): the sky's look, its
                                   brightness and (29.11) whether the far relief is shown - the fog chunk then takes the
                                   relief's fade range (far-relief.js fade) for the rim fade; BullbaSky.unlook(f) ->
                                   [look, bright, far] (GLSL skyLook, playback.js hazeFactor)
   BullbaSky.GLSL               -> skyUv() for the sky sphere's shader (uniforms uSkyR, uSkyV)
   BullbaSky.LOOK_GLSL          -> skyLook(d, f): skyCol5d of the look times the brightness (the fog chunk's target)
   29.11 after 1.42 (the user: the painted mountains lay below the horizon line, the map looked as if on a mountain top;
   the picture too bright; an empty band between the map's edge and the picture) - three Settings sliders, EXPERIMENTAL,
   tuned by eye in the game: the horizon's height (degrees off the measured row), the sky's brightness and the
   horizon haze over the picture (the same colours the rim fade and the haze go into). */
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
  var HORIZON_V = 0.743, RAISE = { min: -10, max: 10, def: 0 };
  function eyeV(raise, sky) {
    var r = isFinite(+raise) ? Math.max(RAISE.min, Math.min(RAISE.max, +raise)) : RAISE.def;
    return HORIZON_V + r / 90 * (sky && sky.per90 > 0 ? sky.per90 : 0.821);
  }
  // Brightness (0.3..1.5; default 0.7 - a GUESS, calmer than the picture as it is, which the user found too bright):
  // the sky sphere's colour and the colours the haze and the rim fade go into are scaled alike, so the map's edge still
  // fades into exactly what lies behind it. Horizon haze (0..1; default 0.6 - a GUESS): how much the picture near and
  // under the horizon is covered with those colours (sky.GLSL users: the sphere's shader in playback.js).
  var BRIGHT = { min: 0.3, max: 1.5, def: 0.7 }, HAZE = { min: 0, max: 1, def: 0.6 };
  // the look (0 off / black, 1 drawn, 2 game), the brightness and the far relief's switch share three.js's fogFar, free in
  // the page's fog mode (fogNear < 0): f = 16 * far + 4 * look + bright, bright < 4, look < 4
  function clampB(b) { return isFinite(+b) ? Math.max(BRIGHT.min, Math.min(BRIGHT.max, +b)) : BRIGHT.def; }
  function look(m, bright, far) { return (far ? 16 : 0) + 4 * (m === 'game' ? 2 : m === 'drawn' ? 1 : 0) + clampB(bright); }
  function unlook(f) { var r = f >= 16 ? 1 : 0, h = f - 16 * r, g = Math.floor(h / 4); return [g, h - 4 * g, r]; }
  var LOOK_GLSL = 'vec3 skyLook( vec3 d, float f ) { float h = f >= 16.0 ? f - 16.0 : f; float g = floor( h / 4.0 ); return skyCol5d( d, g ) * ( h - 4.0 * g ); }';
  var GLSL = ['uniform vec4 uSkyR;', 'uniform vec3 uSkyV;',   // row0.xz, row2.xz; v at eye level, v per 90 degrees, u0
    'vec2 skyUv( vec3 g ) { float lx = dot( g.xz, uSkyR.xy ), lz = dot( g.xz, uSkyR.zw );',
    ' float u = fract( uSkyV.z + ( atan( lz, lx ) + 3.14159265 ) / 6.28318531 );',
    ' float el = degrees( asin( clamp( g.y, -1.0, 1.0 ) ) );',
    ' return vec2( u, uSkyV.x - el / 90.0 * uSkyV.y ); }'].join('\n');
  G.BullbaSky = { DRAWN: DRAWN, BLACK: BLACK, CHOICES: CHOICES, DEFAULT: DEFAULT, usable: usable, mode: mode, colours: colours, uv: uv, fade: fade, GLSL: GLSL,
    HORIZON_V: HORIZON_V, RAISE: RAISE, BRIGHT: BRIGHT, HAZE: HAZE, eyeV: eyeV, look: look, unlook: unlook, LOOK_GLSL: LOOK_GLSL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
