/* Bullba Replays' sky (BACKLOG 148, 29.11.2026): the choice on the top line (off / drawn / game), the drawn sky's colours,
   the game's panorama mapping and the rim fade's range - the parts playback.js's sky and haze code take, pure so that
   node tests them (tests/test_far_backdrop.cjs). The panorama itself is the map builder's arena.sky (mapbuild.js skyOf:
   the forward sky dome's 4096x1024 DXT1 picture, its rotation and its mean colours by elevation).
   BullbaSky.mode(choice, sky)  -> the sky drawn: 'off' | 'drawn' | 'game'; 'game' falls to 'drawn' without a panorama
   BullbaSky.colours(mode, sky) -> {zen, band, below} display values the haze and the rim fade go into (black when off)
   BullbaSky.uv(d, sky)         -> [u, v] of a direction d in game axes (x east, y up, z north); the shader's skyUv
   BullbaSky.fade(margin)       -> [start, end] metres beyond the border of the rim fade for a built margin
   BullbaSky.GLSL               -> skyUv() for the sky sphere's shader (uniforms uSkyR, uSkyV) */
(function (G) {
  'use strict';
  // the drawn sky (round 5d, colours by eye): light overhead, a dull grey band at the horizon, darker grey below
  var DRAWN = { zen: [0.62, 0.75, 0.90], band: [0.56, 0.58, 0.60], below: [0.33, 0.34, 0.35] };
  var BLACK = [0.012, 0.014, 0.016];
  var CHOICES = ['off', 'drawn', 'game'], DEFAULT = 'game';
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
  var GLSL = ['uniform vec4 uSkyR;', 'uniform vec3 uSkyV;',   // row0.xz, row2.xz; v at eye level, v per 90 degrees, u0
    'vec2 skyUv( vec3 g ) { float lx = dot( g.xz, uSkyR.xy ), lz = dot( g.xz, uSkyR.zw );',
    ' float u = fract( uSkyV.z + ( atan( lz, lx ) + 3.14159265 ) / 6.28318531 );',
    ' float el = degrees( asin( clamp( g.y, -1.0, 1.0 ) ) );',
    ' return vec2( u, uSkyV.x - el / 90.0 * uSkyV.y ); }'].join('\n');
  G.BullbaSky = { DRAWN: DRAWN, BLACK: BLACK, CHOICES: CHOICES, DEFAULT: DEFAULT, usable: usable, mode: mode, colours: colours, uv: uv, fade: fade, GLSL: GLSL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
