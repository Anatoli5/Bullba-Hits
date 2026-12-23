/* Bullba Replays' far relief (BACKLOG 148, 29.11.2026; EXPERIMENTAL, Settings > Load > far relief, off by default):
   the game's own coarse terrain round the map - the outland's two cascades: the near one to +-2.8 km and the far ring to
   +-16..21 km - drawn as the low meshes the map builder made of them (mapbuild.js farOf -> the arena record's `far` and
   `far.ring`: positions in game axes, display colour bytes, triangles, each with a hole where the nearer ground is
   drawn). Cheap by design: ~4..29 000 + ~5..28 000 triangles (22.12, finer lines: 5 400 + 2 900 before), under 1 % of any
   map's, one draw call each, no shadow. 22.12: lit by the normals of the game's height map itself (`nrm`) and close by
   with the game's own ground patterns over the picture of its colours (`ground`), and what the game grows on it: the far
   forest and houses (flora; mapbuild9.js farFlora), Settings > Load > far forest (thin: its density). They go into the page's one fog (playback.js setupHaze's chunk, sky.js sfAt / fogAt: by where
   each point lies beyond the playable border, the look's curves); while the relief is shown the end of what is built
   lies at this file's `fade` (sky.js setMap carries the switch), so the map's
   ground runs on into the relief and its outer edge never shows; with the sky, the haze and the fog all off, the linear
   fog to black as for everything else. Shown only while the top line's surroundings switch is on (playback.js applySky).
   DEPTH BY DISTANCE (29.11, the user: what lies 21 km away must not share the depth of what lies 3 m away): the page
   draws the far scenery - the sky sphere and the relief - in a pass of its own with its own near / far planes, clears
   the depth, then draws the map with near / far fitted to the map (`split`). A relief mesh goes to the far pass only
   while the camera stands over its hole, where all of it lies behind everything nearer; elsewhere it is drawn with the
   map, in the map's pass.
   BullbaFarRelief.usable(far)              -> a record the page can draw
   BullbaFarRelief.ringUsable(far)          -> it also has the far ring (cascade 1)
   BullbaFarRelief.fade(margin, far, arena) -> [start, end] metres beyond the playable border of the fade while shown
   BullbaFarRelief.colours(col)             -> linear vertex colours (Float32Array) of the display bytes (the fallback)
   BullbaFarRelief.texUsable(tex), texUv(tex, x, z) -> (29.11 after 1.43) the game's ground colour of a ring (its `tex`,
                                               mapbuild.js tileMap) and a point's place in it; mesh() draws it mipmapped
   BullbaFarRelief.baked(tex)               -> its picture: display RGBA bytes, each texel its two tiles' mean colours blended
   BullbaFarRelief.flora(T, rec, outside, picture) -> the far forest's meshes (game axes), a few draw calls for the map
   BullbaFarRelief.mesh(T, rec, outside, name, ground) -> a hidden three.js mesh in game axes of a relief record (`far` or
                                               `far.ring`; `outside`: the ground's uOutside uniform - dimmed beyond the
                                               border as the map's own ground; `ground`: { tex, lin } the tiles' patterns, playback.js rockTexture)
   BullbaFarRelief.split(view, layers)      -> the two passes' depth ranges (below)
   BullbaFarRelief.slices(view, exts, over) -> the passes' depth ranges of a map with mountains of its own (below)
   BullbaFarRelief.depthStep(z, near, far, bits) -> metres between two depth values at view depth z (a standard, not
                                               reversed, perspective depth buffer of `bits` bits; 24 by default) */
(function (G) {
  'use strict';
  function rec(r) { return !!(r && r.pos && r.col && r.idx && r.verts > 0 && r.cascade && r.cascade.length === 6); }
  function usable(far) { return rec(far); }
  function ringUsable(far) { return rec(far) && rec(far.ring); }
  // the end of what is built while the relief is shown: complete at the relief's nearest outer edge (the outermost
  // cascade's box against the playable box: 2 300 m on the maps read with cascade 0 alone, 15 500 - 20 500 m with the
  // ring), begun at FADE_AT of it but never before the map's own built margin. 29.11 after 1.43: it only hides the outer
  // edge - the fog (sky.js fogAt / sfAt, the look drawn) is what the relief goes into; before, this ramp began at a quarter
  // (4-5 km out) and was the relief's only fade. FADE_AT: a GUESS (reasoned: the outer edge must not show)
  var FADE_AT = 0.6;
  function fade(margin, far, ar) {
    var c = ringUsable(far) ? far.ring.cascade : far.cascade, reach = Math.min(c[3] - ar[2], ar[0] - c[0], c[5] - ar[3], ar[1] - c[2]);
    return [Math.max(margin, FADE_AT * reach), reach];
  }
  // display bytes -> linear, as the map's ground takes its colour map (pow 2.2)
  function colours(col) {
    var out = new Float32Array(col.length);
    for (var i = 0; i < col.length; i++) out[i] = Math.pow(col[i] / 255, 2.2);
    return out;
  }
  // 29.11 after 1.43: the ground colour of the game's own tile maps (mapbuild.js tileMap: 16 bits a texel, row 0 north
  // over the cascade's box, the tiles' mean colours) -> a usable record, the texture's coordinates of a vertex (game axes)
  function texUsable(t) { return !!(t && t.tiles && t.palette && t.w > 0 && t.h > 0 && t.tiles.length === t.w * t.h && t.box && t.box.length === 6); }
  function texUv(t, x, z) { var b = t.box; return [(x - b[0]) / (b[3] - b[0]), (b[5] - z) / (b[5] - b[2])]; }
  function baked(t) {
    var P = t.palette, all = new Uint32Array(65536), out = new Uint32Array(t.w * t.h), v, i;   // every texel value's colour once
    for (v = 0; v < 65536; v++) {
      var A = P[v >> 8 & 15], B = P[v >> 12], w = (v & 255) / 255, c = [0, 1, 2].map(function (k) { return Math.round(A[k] * w + B[k] * (1 - w)); });
      all[v] = (c[0] | c[1] << 8 | c[2] << 16 | 255 << 24) >>> 0;
    }
    for (i = 0; i < out.length; i++) out[i] = all[t.tiles[i]];
    return new Uint8Array(out.buffer);
  }
  // mipmapped: the detail falls with distance by itself (5.5 m a texel near, 40 m on the far ring at 1024 a side)
  function texture(T, data, w, h, format) {
    var tex = new T.DataTexture(data, w, h, format);
    tex.flipY = false; tex.generateMipmaps = true; tex.anisotropy = 8;
    tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter; tex.needsUpdate = true;
    return tex;
  }
  // 22.12: the ground's shading and pattern (outputs/far-relief-look-2026-12-22, the cheap way): the normal read from the
  // height map's own slopes; the leading tile's pattern over its own mean, at the tile's size on the ground and at GRAIN.b
  // times it (one size alone shows its grid), laid over the picture of the mean colours at GRAIN.gain. Each size fades out
  // where it repeats too often on the screen: from near to far tile sizes off the camera (looked at in the offline
  // pictures of outputs/far-land-2026-12-22). A tile map's texels are 5.5 m squares: the read is swayed by a wave
  // so no straight edge shows between two patterns. Tile textures are display values (pow 2.2, as the rock shader's)
  var GRAIN = { b: 4.3, gain: 1.3, near: [8, 30], far: [30, 110] };
  var NRM_GLSL = ' vec2 fN = (texture2D(uFarNrm, vMapUv).rg * 255.0 - 128.0) / 127.0;\n normal = normalize((viewMatrix * vec4(fN.x, sqrt(max(0.02, 1.0 - dot(fN, fN))), - fN.y, 0.0)).xyz);';   // the root mirrors z
  function flt(x) { var s = String(x); return /[.e]/.test(s) ? s : s + '.0'; }
  var GRAIN_GLSL = [' {',
    '  vec2 fP = vec2(vFarP.x - uFarAt.x, uFarAt.y - vFarP.z) / uFarAt.z, fX = dFdx(fP), fY = dFdy(fP); float fD = length(vViewPosition) / uFarAt.z;',
    '  float f1 = 1.0 - smoothstep(' + flt(GRAIN.near[0]) + ', ' + flt(GRAIN.near[1]) + ', fD), f2 = 1.0 - smoothstep(' + flt(GRAIN.far[0]) + ', ' + flt(GRAIN.far[1]) + ', fD);',
    '  if (f2 > 0.0) {',
    '   vec2 fS = vec2(sin(vFarP.z * 0.11 + 2.0 * sin(vFarP.x * 0.037)), sin(vFarP.x * 0.13 + 2.0 * sin(vFarP.z * 0.041))) * uFarAt.w;',
    '   vec2 fI = texture2D(uFarIdx, vMapUv + fS).rg; int fT = int(fI.r * 255.0 + 0.5); vec3 fM = uFarLin[fT];',
    '   if (fM.r > 0.0) {',
    '    vec3 fG = f2 * (pow(textureGrad(uFarTile, vec3(fP / ' + flt(GRAIN.b) + ' + vec2(0.37, 0.11), float(fT)), fX / ' + flt(GRAIN.b) + ', fY / ' + flt(GRAIN.b) + ').rgb, vec3(2.2)) / fM - 1.0);',
    '    if (f1 > 0.0) fG += f1 * (pow(textureGrad(uFarTile, vec3(fP, float(fT)), fX, fY).rgb, vec3(2.2)) / fM - 1.0);',
    '    diffuseColor.rgb *= max(vec3(0.0), 1.0 + ' + flt(GRAIN.gain / 2) + ' * fI.g * fG);',
    '   }',
    '  }',
    ' }'].join('\n');
  // the ground beyond the border dimmed as the map's own there (playback.js buildTerrain); the backdrop's too (withBackdrop)
  var OUT_DIM = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.7) * 0.55;';
  function mesh(T, r, outside, name, ground) {
    var g = new T.BufferGeometry(), tx = texUsable(r.tex) ? r.tex : null, nr = tx && r.nrm ? r.nrm : null, own = { uOutside: outside };
    ground = tx && ground && r.tile > 0 ? ground : null;
    g.setAttribute('position', new T.BufferAttribute(r.pos, 3));
    if (tx) {
      var uv = new Float32Array(r.verts * 2);
      for (var i = 0; i < r.verts; i++) { var q = texUv(tx, r.pos[i * 3], r.pos[i * 3 + 2]); uv[i * 2] = q[0]; uv[i * 2 + 1] = q[1]; }
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    } else g.setAttribute('color', new T.BufferAttribute(colours(r.col), 3));
    g.setIndex(new T.BufferAttribute(r.idx, 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    // pushed back in depth: its strip under the nearer ground's rim lies only 0.5-3 m below that ground - this matters
    // when the mesh is drawn in the map's pass (the camera beyond its hole); in the far pass the map is drawn over it
    var mat = new T.MeshLambertMaterial({ vertexColors: !tx, map: tx ? texture(T, baked(tx), tx.w, tx.h, T.RGBAFormat) : null, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
    if (tx) mat.map.colorSpace = T.SRGBColorSpace;
    if (nr) own.uFarNrm = { value: texture(T, nr.d, nr.w, nr.h, T.RGFormat) };
    if (ground) {
      // a texel's leading tile and how much its pattern shows: none where the other tile holds half (the patches' edges), whole
      // from 0.7 of the ground on
      var lead = new Uint8Array(tx.tiles.length * 2), lin = new Float32Array(48), ix;
      for (var k = 0; k < tx.tiles.length; k++) { lead[k * 2] = tx.tiles[k] >> 8 & 15; lead[k * 2 + 1] = Math.max(0, Math.min(255, ((tx.tiles[k] & 255) - 127) * 5)); }
      ground.lin.forEach(function (c, i) { if (c) lin.set(c.map(function (v) { return Math.max(v, 1e-3); }), i * 3); });   // 0: a tile without a pattern
      ix = texture(T, lead, tx.w, tx.h, T.RGFormat); ix.generateMipmaps = false; ix.anisotropy = 1; ix.minFilter = ix.magFilter = T.NearestFilter;
      own.uFarIdx = { value: ix }; own.uFarTile = { value: ground.tex }; own.uFarLin = { value: lin };
      own.uFarAt = { value: new T.Vector4(tx.box[0], tx.box[5], r.tile, 0.9 / tx.w) };
    }
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, own);
      if (ground) sh.vertexShader = 'varying vec3 vFarP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFarP = position;');
      sh.fragmentShader = 'uniform float uOutside;\n' + (nr ? 'uniform sampler2D uFarNrm;\n' : '') +
        (ground ? 'varying vec3 vFarP;\nuniform sampler2D uFarIdx;\nuniform sampler2DArray uFarTile;\nuniform vec3 uFarLin[16];\nuniform vec4 uFarAt;\n' : '') +
        sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + (ground ? GRAIN_GLSL + '\n' : '') +
          ' if (uOutside > 0.5) ' + OUT_DIM);   // all of it lies beyond the border
      if (nr) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NRM_GLSL);
    };
    mat.customProgramCacheKey = function () { return (tx ? 'far148t' : 'far148') + (nr ? 'n' : '') + (ground ? 'g' : ''); };
    var m = new T.Mesh(g, mat);
    m.castShadow = false; m.receiveShadow = false; m.visible = false; m.name = name || 'far relief';
    return m;
  }
  // 22.12: what the game grows on the relief (mapbuild9.js farFlora's record F; `picture`: a texture record -> a three.js
  // texture). A model is one mesh a quarter of the land round the map (only those in view are drawn), its placements in
  // instance attributes, nearest the map first - so for a camera over the map the near trees hide the far ones before
  // they are shaded. A tree's cards turn to the camera round their feet and stand upright, lit from above; cut out by
  // their alpha, no blending; no shadow cast or taken, never picked or shot at. Gone with the hidden outside, dimmed with
  // it. -> the meshes, each with userData.top: its highest point
  function flora(T, F, outside, picture) {
    var out = [], pics = F.textures.map(picture);
    F.models.forEach(function (m) {
      var mat = new T.MeshLambertMaterial({ map: pics[m.tex], alphaTest: 0.4, side: T.DoubleSide }), n = m.pos.length / 3, base = new T.BufferGeometry(), at = 0;
      mat.onBeforeCompile = function (sh) {
        sh.uniforms.uOutside = outside;
        sh.vertexShader = 'attribute vec2 aCorner;\nattribute vec4 iPlace, iTurn;\nuniform float uOutside;\n' + sh.vertexShader
          .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal.xz = vec2(objectNormal.x * iTurn.y + objectNormal.z * iTurn.x, objectNormal.z * iTurn.y - objectNormal.x * iTurn.x);')
          .replace('#include <begin_vertex>', ['vec3 fO = position * iPlace.w; fO.xz = vec2(fO.x * iTurn.y + fO.z * iTurn.x, fO.z * iTurn.y - fO.x * iTurn.x);',
            ' vec3 transformed = iPlace.xyz + fO; transformed.y += dot(iTurn.zw, fO.xz);',
            ' vec2 fC = transformed.xz - vec2(cameraPosition.x, - cameraPosition.z); fC /= max(length(fC), 1e-3);',   // the root mirrors z
            ' transformed += vec3(fC.y * aCorner.x, aCorner.y, - fC.x * aCorner.x) * iPlace.w;'].join('\n'))
          .replace('#include <project_vertex>', '#include <project_vertex>\n if (uOutside > 1.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);');
        sh.fragmentShader = 'uniform float uOutside;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (uOutside > 0.5) ' + OUT_DIM)
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');   // both faces lit alike
      };
      mat.customProgramCacheKey = function () { return 'farflora'; };
      base.setAttribute('position', new T.BufferAttribute(m.pos, 3)); base.setAttribute('uv', new T.BufferAttribute(m.uv, 2));
      base.setAttribute('aCorner', new T.BufferAttribute(m.off || new Float32Array(n * 2), 2)); base.setIndex(new T.BufferAttribute(m.idx, 1));
      if (m.off) { var up = new Float32Array(n * 3); for (var i = 0; i < n; i++) up[i * 3 + 1] = 1; base.setAttribute('normal', new T.BufferAttribute(up, 3)); } else base.computeVertexNormals();
      m.at.n.forEach(function (count) {
        if (!count) return;
        var a = m.at.a.subarray(at * 8, (at + count) * 8), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], size = 0; at += count;
        for (var i = 0; i < a.length; i += 8) { for (var c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], a[i + c]); hi[c] = Math.max(hi[c], a[i + c]); } size = Math.max(size, a[i + 3]); }
        var g = new T.InstancedBufferGeometry(), b = new T.InstancedInterleavedBuffer(a, 8), pad = 2 * m.h * size;
        g.index = base.index; Object.keys(base.attributes).forEach(function (k) { g.setAttribute(k, base.attributes[k]); });
        g.setAttribute('iPlace', new T.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iTurn', new T.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = count;
        g.boundingSphere = new T.Sphere(new T.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + pad);
        var im = new T.Mesh(g, mat); im.castShadow = im.receiveShadow = false; im.name = 'far flora ' + m.name; im.userData.top = hi[1] + pad; im.userData.all = a.slice(); im.renderOrder = -1;
        out.push(im);
      });
    });
    return out;
  }
  // a forest mesh (flora) drawn with `share` (0..1) of its placements: by the golden ratio's sequence over their order (nearest the
  // map first), so any share is spread evenly near and far, a smaller one is part of a larger, and the order stays
  function thin(m, share) {
    var all = m.userData.all, b = m.geometry.attributes.iPlace.data, n = 0;
    for (var i = 0; i < all.length; i += 8) {
      if (share < 1 && (i / 8 + 1) * 0.6180339887498949 % 1 >= share) continue;
      for (var k = 0; k < 8; k++) b.array[n * 8 + k] = all[i + k];
      n++;
    }
    b.needsUpdate = true; m.geometry.instanceCount = n; m.visible = n > 0;
  }
  // ---- the depth split. A 24-bit depth buffer (the in-game browser, Chromium 109 on ANGLE / D3D11, gives D24S8 with a
  // stencil asked for - inferred, not read from the client) holds 2^24 steps; with a standard projection the step at
  // view depth z is z^2 (f - n) / (f n 2^24): set by the near plane n, hardly by the far plane f.
  function depthStep(z, n, f, bits) { return z * z * (f - n) / (f * n * Math.pow(2, bits || 24)); }
  var NEAR = 0.25;      // the map pass's near plane at the ground (round 5d: for the eye at ~1 m)
  // the map pass's near plane rises with the camera's clearance above everything of the map, to NEAR_CAP: a GUESS
  // (reasoned: 10 m gives 2.4 cm at 2 km; a shell's tracer passing within it of a high camera is cut there)
  var NEAR_CAP = 10;
  var PAD = 200;        // metres beyond the map's farthest corner the map pass reaches (tracers leaving the map; a guess)
  // distance from p to a box [x0, y0, z0, x1, y1, z1]
  function boxDist(p, b) {
    var dx = Math.max(b[0] - p[0], 0, p[0] - b[3]), dy = Math.max(b[1] - p[1], 0, p[1] - b[4]), dz = Math.max(b[2] - p[2], 0, p[2] - b[5]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  function cornerFar(p, b) {
    var dx = Math.max(Math.abs(b[0] - p[0]), Math.abs(b[3] - p[0])), dy = Math.max(Math.abs(b[1] - p[1]), Math.abs(b[4] - p[1])), dz = Math.max(Math.abs(b[2] - p[2]), Math.abs(b[5] - p[2]));
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  // the nearest a layer can be while the camera stands over its hole [x0, z0, x1, z1]: all of it lies outside the hole
  function holeDist(p, hole, b) {
    var dh = Math.min(p[0] - hole[0], hole[2] - p[0], p[2] - hole[1], hole[3] - p[2]), dy = Math.max(0, p[1] - b[4], b[1] - p[1]);
    return Math.sqrt(dh * dh + dy * dy);
  }
  function inHole(p, hole) { return !!hole && p[0] > hole[0] && p[0] < hole[2] && p[2] > hole[1] && p[2] < hole[3]; }
  /* split(view, layers):
     view: { p: camera [x, y, z] in game axes, k: sqrt(1 + tan^2(half fov v) + tan^2(half fov h)) - view depth >= distance
             / k for whatever the frustum holds -, map: [x0, y0, z0, x1, y1, z1] the map's content, clear: the camera's
             clearance above everything of the map (metres; 0 when unknown), sky: the sky sphere is drawn, fogEnd: the
             linear fog's end when it blacks everything out beyond it (null otherwise), skyR: the sphere's radius }
     layers: [{ ext: [x0, y0, z0, x1, y1, z1], hole: [x0, z0, x1, z1], on }] - nearest first
     -> { main: [near, far], far: [near, far] or null (no far pass), skyR, shown: [..], inFar: [..] } */
  function split(v, layers) {
    var p = v.p, k = Math.max(1, v.k || 1), shown = [], inFar = [], mainB = [v.map], farD = Infinity, farF = 0, any = false;
    layers.forEach(function (L, i) {
      var d = inHole(p, L.hole) ? holeDist(p, L.hole, L.ext) : boxDist(p, L.ext);
      // under the linear fog to black, a layer wholly beyond its end would draw only black: not drawn
      shown[i] = !!L.on && !(v.fogEnd != null && d > v.fogEnd);
      inFar[i] = shown[i] && inHole(p, L.hole);
      if (inFar[i]) { any = true; farD = Math.min(farD, d); farF = Math.max(farF, cornerFar(p, L.ext)); }
      else if (shown[i]) mainB.push(L.ext);
    });
    var nearD = Infinity, mainF = 0;
    mainB.forEach(function (b, i) { nearD = Math.min(nearD, i ? boxDist(p, b) : Math.max(boxDist(p, b), v.clear || 0)); mainF = Math.max(mainF, cornerFar(p, b)); });
    var mn = Math.max(NEAR, Math.min(NEAR_CAP, nearD / k)), main = [mn, Math.max(mn * 10, mainF + PAD)];
    if (!any && !v.sky) return { main: main, far: null, skyR: v.skyR, shown: shown, inFar: inFar };
    // the far pass: near at the nearest its meshes can be; far at their farthest corner; the sky sphere (drawn without
    // depth test, only kept inside the planes) grown when the near plane would cut it
    var fn = any ? Math.max(NEAR, farD / k) : 1, R = Math.max(v.skyR || 3000, fn * k * 1.1);
    return { main: main, far: [fn, Math.max(farF * 1.01, v.sky ? R * 1.02 : 0, fn * 10)], skyR: R, shown: shown, inFar: inFar };
  }
  /* slices(view, exts, over) (22.12.2026): a map with mountains of its own (mapbuild9.js "the backdrop"). They begin on the map's
     ground, run out to 20 km and stand round the camera in most of its places, so no whole mesh lies behind the map: the far scene
     - the relief, the mountains, their forest - is cut by view depth instead and drawn twice: what lies beyond the map's pass
     (`far`, with the sky), then, the depth cleared, in the map's pass's own range (`main`), into one depth with the map, so that
     each hides the other as they stand. `main` is what the map alone asks for (split without layers) - its depth is as sharp as
     without them -, only its near plane comes down where the camera is close over them: over, its clearance above them
     (`clearance` by the backdrop's `tops`). The ranges overlap by OVERLAP: no seam between them.
     view: as split's; exts: the shown layers' [x0, y0, z0, x1, y1, z1], none: the relief is off -> { main, far or null, skyR } */
  var OVERLAP = 0.02;
  function slices(v, exts, over) {
    var S = split(v, []), k = Math.max(1, v.k || 1), end = 0;
    if (!exts.length) return { main: S.main, far: S.far, skyR: S.skyR };
    exts.forEach(function (b) { end = Math.max(end, cornerFar(v.p, b)); });
    if (v.fogEnd != null) end = Math.min(end, v.fogEnd);
    var fn = S.main[1] * (1 - OVERLAP), R = Math.max(v.skyR || 3000, fn * k * 1.1), beyond = end > S.main[1];
    return { main: [Math.max(NEAR, Math.min(S.main[0], over / k)), S.main[1]], skyR: R,
      far: beyond || v.sky ? [fn, Math.max(beyond ? end * 1.01 : 0, v.sky ? R * 1.02 : 0, fn * 1.1)] : null };
  }
  // the camera's clearance above the map: the map's terrain's highest point per TOP.cell square (once per map), and from a
  // camera the clearance over the squares within TOP.r (+ TOP.over for what leans in from beyond) less TOP.pad for what
  // stands on the ground (houses, trees, vehicles, their markers) - at most TOP.r, since anything farther is that far.
  // Pad and radii: GUESSES (reasoned: no map object read stands 100 m above its ground)
  var TOP = { cell: 50, r: 100, over: 20, pad: 100 };
  function topGrid(t, heights) {
    var c = TOP.cell, s = Math.max(1, Math.round(c / t.cell)), nx = Math.ceil(t.nx / s), nz = Math.ceil(t.nz / s), top = new Float32Array(nx * nz).fill(-Infinity);
    for (var j = 0; j < t.nz; j++) for (var i = 0; i < t.nx; i++) {
      var q = ((j / s) | 0) * nx + ((i / s) | 0), h = t.hmin + heights[j * t.nx + i] / 100;
      if (h > top[q]) top[q] = h;
    }
    return { x0: t.x0, z0: t.z0, c: s * t.cell, nx: nx, nz: nz, top: top };
  }
  function clearance(g, p) {
    var r = TOP.r + TOP.over, i0 = Math.max(0, Math.floor((p[0] - r - g.x0) / g.c)), i1 = Math.min(g.nx - 1, Math.floor((p[0] + r - g.x0) / g.c));
    var j0 = Math.max(0, Math.floor((p[2] - r - g.z0) / g.c)), j1 = Math.min(g.nz - 1, Math.floor((p[2] + r - g.z0) / g.c)), m = -Infinity;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) m = Math.max(m, g.top[j * g.nx + i]);
    return m === -Infinity ? TOP.r : Math.max(0, Math.min(TOP.r, p[1] - m - TOP.pad));
  }
  /* 22.12: THE GROUND'S TRIANGLES. The game's own lattice (mapbuild.js CELL) has 1.6 times the squares of the old 2 m grid, most
     of them on flat ground; there a few large triangles say the same. The lattice is a longest-edge bisection as it stands - its
     squares are split along diagonals that alternate with the cell's parity - so its triangles merge back in pairs: a corner
     stays when leaving it out would move the surface at it by more than FLAT.height m or its shade by FLAT.shade, and a corner
     that stays keeps the two its triangles hang on, over the whole map: no cracks, within or between tiles. The corners of a
     hole's cell all stay (the hole is left out exactly). H: heights, shade: per corner; holes: a bit a cell, or null
     -> tile(ti, tj): the index of the FLAT.tile x FLAT.tile cells from (ti, tj), corners counted row by row within the tile */
  var FLAT = { height: 0.04, shade: 0.02, tile: 128 };
  function groundIndex(nx, nz, H, shade, holes) {
    var B = FLAT.tile, W = nx - 1, D = nz - 1, PW = Math.ceil(W / B) * B + 1, PD = Math.ceil(D / B) * B + 1, keep = new Uint8Array(PW * PD), i, j, s;
    function hole(x, z) { var q = z * W + x; return holes[q >> 3] >> (q & 7) & 1; }
    if (holes) for (j = 0; j < D; j++) for (i = 0; i < W; i++) if (hole(i, j)) { var c = j * PW + i; keep[c] = keep[c + 1] = keep[c + PW] = keep[c + PW + 1] = 1; }
    // an outer edge that does not end with a tile: its corners stay, so that no triangle reaches past it
    if (W % B) for (j = 0; j <= D; j++) keep[j * PW + W] = 1;
    if (D % B) for (i = 0; i <= W; i++) keep[D * PW + i] = 1;
    function mark(x, z) { if (x >= 0 && z >= 0 && x < PW && z < PD) keep[z * PW + x] = 1; }
    function off(x, z, ax, az, bx, bz) {   // is the corner off the middle of the edge it splits
      if (ax < 0 || az < 0 || bx < 0 || bz < 0 || Math.max(ax, bx) > W || Math.max(az, bz) > D) return false;
      var q = z * nx + x, a = az * nx + ax, b = bz * nx + bx;
      return Math.abs(H[q] - (H[a] + H[b]) / 2) > FLAT.height || Math.abs(shade[q] - (shade[a] + shade[b]) / 2) > FLAT.shade;
    }
    for (s = 1; s < B; s *= 2) {
      var S = 2 * s;
      for (j = 0; j < PD; j += s) for (i = j % S ? 0 : s; i < PW; i += S) {   // the middles of the edges of the S squares
        var k = j * PW + i, alongX = i % S !== 0;
        if (!keep[k] && i <= W && j <= D && (alongX ? off(i, j, i - s, j, i + s, j) : off(i, j, i, j - s, i, j + s))) keep[k] = 1;
        if (keep[k]) { if (alongX) { mark(i, j - s); mark(i, j + s); } else { mark(i - s, j); mark(i + s, j); } }
      }
      for (j = s; j < PD; j += S) for (i = s; i < PW; i += S) {   // the middles of the S squares, on their diagonal
        k = j * PW + i; var odd = ((i - s) / S ^ (j - s) / S) & 1;
        if (!keep[k] && i <= W && j <= D && (odd ? off(i, j, i + s, j - s, i - s, j + s) : off(i, j, i - s, j - s, i + s, j + s))) keep[k] = 1;
        if (keep[k] && S < B) { if (odd) { mark(i - s, j - s); mark(i + s, j + s); } else { mark(i + s, j - s); mark(i - s, j + s); } }
      }
    }
    return function (ti, tj) {
      var w = Math.min(B, W - ti) + 1, out = [];
      function tri(ax, az, bx, bz, cx, cz) {   // a-b the long edge, c the right angle
        var mx = (ax + bx) >> 1, mz = (az + bz) >> 1, leaf = Math.abs(ax - bx) + Math.abs(az - bz) === (ax === bx || az === bz ? 0 : 2);
        if (!leaf && keep[(tj + mz) * PW + ti + mx]) { tri(cx, cz, ax, az, mx, mz); tri(bx, bz, cx, cz, mx, mz); return; }
        if (ti + Math.max(ax, bx, cx) > W || tj + Math.max(az, bz, cz) > D) return;
        if (leaf && holes && hole(ti + Math.min(ax, bx), tj + Math.min(az, bz))) return;
        out.push(az * w + ax, bz * w + bx, cz * w + cx);
      }
      if ((ti / B ^ tj / B) & 1) { tri(0, B, B, 0, 0, 0); tri(B, 0, 0, B, B, B); }
      else { tri(0, 0, B, B, B, 0); tri(B, B, 0, 0, 0, B); }
      return new Uint16Array(out);   // at most 129 x 129 corners a tile
    };
  }
  G.BullbaFarRelief = { usable: usable, ringUsable: ringUsable, fade: fade, FADE_AT: FADE_AT, colours: colours, texUsable: texUsable, texUv: texUv, baked: baked, mesh: mesh, flora: flora, thin: thin, GRAIN: GRAIN, OUT_DIM: OUT_DIM, split: split, slices: slices, depthStep: depthStep,
    groundIndex: groundIndex, FLAT: FLAT, topGrid: topGrid, clearance: clearance, NEAR: NEAR, NEAR_CAP: NEAR_CAP, PAD: PAD, TOP: TOP };
})(typeof globalThis !== 'undefined' ? globalThis : this);
