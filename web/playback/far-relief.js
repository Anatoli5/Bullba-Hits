/* Bullba Replays' far relief (BACKLOG 148, 29.11.2026; EXPERIMENTAL, Settings > Surroundings > far relief, off by default):
   the game's own coarse terrain round the map - the outland's two cascades: the near one to +-2.8 km and the far ring to
   +-16..21 km - drawn as the low meshes the map builder made of them (mapbuild.js farOf -> the arena record's `far` and
   `far.ring`: positions in game axes, display colour bytes, triangles, each with a hole where the nearer ground is
   drawn). Cheap by design: ~2 900 + ~1 250..1 550 vertices, ~5 400 + ~2 300..2 900 triangles, one draw call each, no
   shadow, their own normals. They go into the page's one fog (playback.js setupHaze's chunk, sky.js sfAt / fogAt: by where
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
                                               mapbuild.js tileColour) and a point's place in it; mesh() draws it mipmapped
   BullbaFarRelief.mesh(T, rec, outside, name) -> a hidden three.js mesh in game axes of a relief record (`far` or
                                               `far.ring`; `outside`: the ground's uOutside uniform - dimmed beyond the
                                               border as the map's own ground)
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
  // 29.11 after 1.43: the ground colour of the game's own tile maps (mapbuild.js tileColour: display bytes, row 0 north
  // over the cascade's box) -> a usable record, the texture's coordinates of a vertex (game axes)
  function texUsable(t) { return !!(t && t.rgb && t.w > 0 && t.h > 0 && t.rgb.length === t.w * t.h * 3 && t.box && t.box.length === 6); }
  function texUv(t, x, z) { var b = t.box; return [(x - b[0]) / (b[3] - b[0]), (b[5] - z) / (b[5] - b[2])]; }
  function texture(T, t) {
    var n = t.w * t.h, rgba = new Uint8Array(n * 4);
    for (var i = 0; i < n; i++) { rgba[i * 4] = t.rgb[i * 3]; rgba[i * 4 + 1] = t.rgb[i * 3 + 1]; rgba[i * 4 + 2] = t.rgb[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
    var tex = new T.DataTexture(rgba, t.w, t.h, T.RGBAFormat);
    // mipmapped: the detail falls with distance by itself (11 m a texel near, 80 m on the far ring at 512 a side)
    tex.colorSpace = T.SRGBColorSpace; tex.flipY = false; tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter; tex.needsUpdate = true;
    return tex;
  }
  // the ground beyond the border dimmed as the map's own there (playback.js buildTerrain); the backdrop's too (withBackdrop)
  var OUT_DIM = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.7) * 0.55;';
  function mesh(T, r, outside, name) {
    var g = new T.BufferGeometry(), tx = texUsable(r.tex) ? r.tex : null;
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
    var mat = new T.MeshLambertMaterial({ vertexColors: !tx, map: tx ? texture(T, tx) : null, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uOutside = outside;
      sh.fragmentShader = 'uniform float uOutside;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' +
        ' if (uOutside > 0.5) ' + OUT_DIM);   // all of it lies beyond the border
    };
    mat.customProgramCacheKey = function () { return tx ? 'far148t' : 'far148'; };
    var m = new T.Mesh(g, mat);
    m.castShadow = false; m.receiveShadow = false; m.visible = false; m.name = name || 'far relief';
    return m;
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
  G.BullbaFarRelief = { usable: usable, ringUsable: ringUsable, fade: fade, FADE_AT: FADE_AT, colours: colours, texUsable: texUsable, texUv: texUv, mesh: mesh, OUT_DIM: OUT_DIM, split: split, slices: slices, depthStep: depthStep,
    topGrid: topGrid, clearance: clearance, NEAR: NEAR, NEAR_CAP: NEAR_CAP, PAD: PAD, TOP: TOP };
})(typeof globalThis !== 'undefined' ? globalThis : this);
