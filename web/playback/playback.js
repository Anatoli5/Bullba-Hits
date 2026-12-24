/* Bullba Hits' 3D replay player (BACKLOG 104; web/playback.html#battle=<id>): a recorded battle played over its map -
   the map's terrain, ground colours, light, objects and plants built in the page from the game's own files, the
   vehicles as their collision models from the product's vehicle files, their tracks, shots, hits and the destruction
   from the battle's replay. Ported from the trial work/map-playback/playback.js (rounds 2-9, the user's look settings
   kept); the trial's comparison modes and benches have no switch here. Inputs: data/playback/<id>.js (the mod's
   playback.py, asked for with the page command 'playback'), mapraw/ (the mod's map_raw.py) -> mapbuild-page.js, and
   data/vehicles, data/models. three.js r160 / WebGL 2 like the product's viewer, an engine of its own (web/viewer.js is
   not used). Coordinates: the game's world (left-handed: x east, y up, z north) inside one root group mirrored in z, as
   web/viewer.js mirrors the vehicle models. */
(function () {
  'use strict';
  var T = window.THREE;
  var store = {};
  window.MapPlayback = { receive: function (key, value) { store[key] = value; } };

  var params = {};
  (location.hash.slice(1) + '&' + location.search.slice(1)).split('&').forEach(function (kv) {
    var p = kv.split('='); if (p[0]) params[p[0]] = decodeURIComponent(p[1] || '');
  });
  // #battle=<id> (the start block below); MAP is the key of this battle's map records in `store`
  var MAP = '', BID = '', BATTLES = [];
  // 21.12 (the Maps list, web/playback/map-list.js): MAPV - the map opened with no replay (#map=<arena>&mode=<gameplay>:
  // its arena, gameplay, names, the mode's own play box), null with a battle or nothing open; MAPS_SHOWN - the battle
  // menu lists the game's maps instead of the replays (its 'Maps' button)
  var MAPV = null, MAPS_SHOWN = false, ARENAS = window.BULLBA_ARENAS || null;
  // The trial's comparison controls (other grounds, sun readings, collision objects, benches, the numbers) are not on
  // this page: what the code still writes into them goes to a detached stand-in, so the shared code paths stay as tested.
  var standIns = {};
  var $ = function (id) { return document.getElementById(id) || standIns[id] || (standIns[id] = document.createElement('input')); };
  // THE TOP LINE (BACKLOG 171, the user 12-13.12: Bullba Hits and Bullba Replays one product at the top): web/topline.js
  // builds it, the same module as in Hits; this page gives its data - the entry icons, its clearance (the team lists, the
  // 460 px the line kept clear before: 230 a side), its quick-settings slot (the surroundings switch, foliage, team tint),
  // the keep-forever star, its Settings content, its help words (playback.html #tl-parts) - and fills the battle tile and
  // its list (replayHeading, renderReplayMenu). The Hits entry opens Hits on the last own shot at or before the moment
  // shown (goHits); the window control steps the window's size and switches full screen (toggleFull).
  var topLine = buildTopLine();
  function buildTopLine() {
    var parts = document.getElementById('tl-parts');
    var t = window.BullbaTopLine.build({ page: 'replays', icons: { hits: 'menu-icon.png', replays: 'replays-icon.png' }, clearance: 230,
      onGo: function (p) { if (p === 'hits') goHits(); },
      battleTitle: parts.getAttribute('data-pick-title'), battleExtra: [document.getElementById('keep-replay')],
      slot: ['tl-surround', 'tl-foliage', 'tl-tint'].map(function (id) { return document.getElementById(id); }),
      settings: document.getElementById('settings'), settingsTitle: parts.getAttribute('data-settings-title'),
      helpTitle: parts.getAttribute('data-help-title'),
      window: { kept: 'battle, time and camera', onStep: function (n) { if (host.canSend()) host.send('bullba_hits', { action: 'windowSize', step: n }).catch(function () {}); },
        onFull: function () { toggleFull(); }, onClose: function () { closeFull(); } } });
    t.battle.pick.appendChild(document.getElementById('sel-battle'));
    document.body.appendChild(t.root);
    return t;
  }

  function load(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = function () { fail(new Error('cannot load ' + src)); }; document.head.appendChild(s);
    });
  }
  function bytes(b64) {
    // round 8: the JS map builder (#build=js) hands typed arrays, not base64
    if (typeof b64 !== 'string') return b64.byteOffset === 0 && b64.byteLength === b64.buffer.byteLength ? b64.buffer : b64.slice().buffer;
    var s = atob(b64), n = s.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }
  var f32 = function (b) { return new Float32Array(bytes(b)); };
  var u16 = function (b) { return new Uint16Array(bytes(b)); };
  var u32 = function (b) { return new Uint32Array(bytes(b)); };
  var u8 = function (b) { return new Uint8Array(bytes(b)); };
  var i8 = function (b) { return new Int8Array(bytes(b)); };
  // u16 quantised over a range (build.py quant16 / objects_visual): -> Float32Array of k components
  function deq(b, min, range) {
    var q = u16(b), k = min.length, out = new Float32Array(q.length);
    for (var i = 0; i < q.length; i++) { var c = i % k; out[i] = min[c] + q[i] / 65535 * range[c]; }
    return out;
  }

  // ------------------------------------------------------------------ renderer, scene, light
  var renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, alpha: false, stencil: true }); }
  catch (e) { if (window.BullbaHost && BullbaHost.no3d) BullbaHost.no3d($('view'), 'replays'); throw e; }   // no 3D: said, nothing else runs
  // the browser's pixels for one of the page's: under 1 in the game with a smaller picture (Settings > Load > picture size)
  function pixelRatio() { return Math.min(window.devicePixelRatio || 1, 2); }
  var ratioSet = pixelRatio();
  renderer.setPixelRatio(ratioSet);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  $('view').appendChild(renderer.domElement);
  var gl = renderer.getContext();
  var scene = new T.Scene();
  var SKY = 0xa9bccb;
  scene.background = new T.Color(SKY);
  scene.fog = new T.Fog(SKY, 700, 2600);
  // round 5d: near 0.25 m (was 0.5) for the eye at ~1 m; 29.11: near and far set every frame (fitDepth)
  var camera = new T.PerspectiveCamera(55, 1, 0.25, 4000);
  var root = new T.Group(); root.scale.set(1, 1, -1); scene.add(root);
  // 29.11 (BACKLOG 148, the user: precision must fit the distance): the far scenery - the sky sphere and the far relief -
  // is a scene of its own, drawn first by farCam (the camera's pose and lens, its own near / far), then the depth is
  // cleared and the map drawn by the camera with near / far fitted to the map (drawView; far-relief.js split). Its
  // fog is the page's one fog object; its two lights copy the page's (drawView) - the page's own stay the one owner.
  var farScene = new T.Scene(), farRoot = new T.Group(), farCam = new T.PerspectiveCamera(55, 1, 1, 30000);
  farRoot.scale.set(1, 1, -1); farScene.add(farRoot); farScene.fog = scene.fog;
  // Sun: the map's environment.xml day_night_cycle angle (elevation) and angleZ, in one of 4 readings of angleZ
  // (the client's convention is not known; the page offers them, see setSun). Brighter than round 2.
  var hemi = new T.HemisphereLight(0xe4ecf4, 0x6a6452, 1.35); scene.add(hemi);
  var sun = new T.DirectionalLight(0xfff4e0, 2.3);
  var farHemi = new T.HemisphereLight(), farSun = new T.DirectionalLight(); farScene.add(farHemi, farSun, farSun.target);
  var SUN_DIR = new T.Vector3(-0.55, 0.62, -0.56).normalize();
  function setSun(mode) {
    var s = mapData.sun || { angle: 45, angleZ: 0 }, e = s.angle * Math.PI / 180, az = 0;
    mode = +mode;
    if (mode === 4) { SUN_DIR.set(0.15, 1, 0.1).normalize(); sun.intensity = 1.1; hemi.intensity = 2.1; }
    else {
      az = [s.angleZ, s.angleZ + 180, 90 - s.angleZ, 270 - s.angleZ][mode] * Math.PI / 180;
      // toward the sun in game axes (x east, z north, azimuth clockwise from north), then the scene's mirrored z
      SUN_DIR.set(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)).normalize();
      sun.intensity = 2.3; hemi.intensity = 1.35;
    }
    reliefU.uSunObj.value.set(SUN_DIR.x, SUN_DIR.y, -SUN_DIR.z);  // the scene mirrors z: back to game axes
    skyU.uSunD.value.copy(SUN_DIR); FOG_U.uSfSun.value.set([SUN_DIR.x, SUN_DIR.y, -SUN_DIR.z]);
    if (s.color) sun.color.setRGB(s.color[0], s.color[1], s.color[2]);
    $('sun-info').textContent = mode === 4 ? '' : 'elev. ' + s.angle.toFixed(1) + ', angleZ ' + s.angleZ.toFixed(1) +
      ' -> sun at azimuth ' + Math.round(((az * 180 / Math.PI) % 360 + 360) % 360);
    shadowHalf = 0;
  }
  // ---- round 5d: sky, and an optional distance haze. Sky (switch «sky», default on): a background by the view
  // direction's height - light sky overhead, darker toward the horizon into a dull grey haze band, below the horizon a
  // darker neutral grey (no sky under the map); colours by eye. The ground outside the playable box fades into the band
  // colour by the terrain's end (the game's own edge fog fades between an inner and an outer box), the playable ground
  // stays clear. Haze (switch «haze», default off, the user's word: the map must stay clear): exponential height fog
  // along the view ray with the map's environment.xml Fog values (deferred path: density per m D, height H,
  // heightFalloff F, startDistance S; 22.12: each map's own - mapbuild.js fogOf, sky.js gameHaze -, before Prokhorovka's
  // on every map but Lakeville). Every material on the page takes
  // part through three.js's own fog chunks (patched before any program compiles). Both off = round 5's linear fog
  // 700-2600 m and the flat sky colour.
  var SKY_FN = '';
  var SKY_COL = { zen: BullbaSky.DRAWN.zen, band: BullbaSky.DRAWN.band, below: BullbaSky.DRAWN.below, black: BullbaSky.BLACK };  // display (sRGB) values
  // round 14 (the user, 19.11): two looks only - sky off: black all round, the map hangs in the dark, and nothing fades
  // toward a sky colour; sky on: the sky above, the grey below the horizon. The in-between (sky over black) and its grey
  // switch are gone.
  // 29.11 (BACKLOG 148, the user: a better picture beyond the map for little cost): the switch is a choice `#sel-sky` -
  // off (default since 1.42's remark) / drawn (the gradient above) / game: the map's own panorama (the arena's sky, mapbuild.js skyOf) on
  // the sphere, the haze and the rim fade going into ITS mean colours by elevation (SKY_GAME); a map without one draws
  // the gradient (BullbaSky.mode). skyMode is the sky drawn, skyChoice the user's choice (kept as it is).
  // 29.11 after 1.44 (the user): the choice moved into Settings > Surroundings; the top line's switch `#sw-surround`
  // (surroundings, off by default) turns the whole block on or off - off: skyMode 'off', no fog, no far relief (applySky)
  var hazeOn = false, skyOn = false, skyMode = 'off', skyChoice = BullbaSky.DEFAULT, skyMesh = null, skyTexture = null, SKY_GAME = null, FOG_CFG = null;
  var skyU = { uHor: { value: new T.Vector3() }, uZen: { value: new T.Vector3() }, uLow: { value: new T.Vector3() }, uSunD: { value: new T.Vector3(0, 1, 0) },
    uSkyTex: { value: null }, uSkyGame: { value: 0 }, uSkyR: { value: new T.Vector4(1, 0, 0, 1) }, uSkyV: { value: new T.Vector3(BullbaSky.HORIZON_V, 0.821, 0.25) },
    uGHor: { value: new T.Vector3() }, uGLow: { value: new T.Vector3() },
    // 29.11 after 1.42 (EXPERIMENTAL, Settings > Surroundings): the sky's brightness (sky.js BRIGHT)
    uSkyB: { value: BullbaSky.BRIGHT.def },
    // 29.11 after 1.43 (EXPERIMENTAL): the game picture's share against the drawn sky
    uSkyMix: { value: BullbaSky.MIX.def } };
  // 03.12 (BACKLOG 157): the fog's settings - the look drawn (sky.js setLook) and the map's haze (setMap) - in shared
  // uniform objects, given to every material through three.js's ShaderLib: a built-in material's uniforms are cloned
  // from its ShaderLib entry when its program is made, and a Float32Array value is passed on by reference, so every
  // material (the ground, the far relief, the objects, trees, water, markers, lines, sprites, the sky sphere) reads the
  // same numbers. Done here, before any program is made. Before: packed into three.js's two fog floats (full)
  var FOG_U = BullbaSky.uniforms();
  Object.keys(T.ShaderLib).forEach(function (k) { Object.assign(T.ShaderLib[k].uniforms, FOG_U); });
  Object.assign(T.UniformsLib.fog, FOG_U);
  // the page needs WebGL 2 (the fog chunk's transpose() since round 5d, the shot view's GLSL 3; measured 03.12 outside the
  // game: under WebGL 1 every fogged program fails on transpose); the game's browser gives WebGL 2 or no WebGL at all
  // (C:/Projects/WoT-Base/KNOWLEDGE-client.md, CEF 109)
  // the sliders of Settings > Surroundings; a value out of range or unreadable reads as the default
  function skySlider(id, R) { var x = +$(id).value; return isFinite(x) ? Math.max(R.min, Math.min(R.max, x)) : R.def; }
  // the panorama as a texture: its DXT1 blocks uploaded as they are where S3TC exists (2 MiB for 4096x1024), else
  // decoded to RGBA (16 MiB); one level - on screen the picture is magnified (11 px a degree against ~20-35 on screen)
  function skyTex(sky) {
    var data = u8(sky.bc1), tex;
    if (s3tc) tex = new T.CompressedTexture([{ data: data, width: sky.w, height: sky.h }], sky.w, sky.h, T.RGB_S3TC_DXT1_Format);
    else tex = new T.DataTexture(bc1Decode(data, sky.w, sky.h), sky.w, sky.h, T.RGBAFormat);
    tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter; tex.generateMipmaps = false;
    tex.wrapS = T.RepeatWrapping; tex.wrapT = T.ClampToEdgeWrapping;
    tex.colorSpace = T.NoColorSpace; tex.flipY = false; tex.needsUpdate = true;
    return tex;
  }
  function setupHaze() {
    var E = BullbaSky.gameHaze(mapData.fog), ar = mapData.arena, bx = mapData.box || ar, margin = Math.max(5, Math.min(bx[2] - ar[2], ar[0] - bx[0], bx[3] - ar[3], ar[1] - bx[1]));
    var fade = BullbaSky.fade(margin);   // 29.11: over the last 45 m of the built margin (60 m: 15..60 as before; the chunks' end 200 m: 155..200)
    // 29.11 (BACKLOG 148): while the far relief is shown (sky.js setMap's far flag) the rim fade takes its range instead - the map's
    // ground runs on into the relief, whose outer edge it hides (far-relief.js fade)
    var farFade = BullbaFarRelief.usable(mapData.far) ? BullbaFarRelief.fade(margin, mapData.far, ar) : fade;
    var game = BullbaSky.usable(mapData.sky) ? mapData.sky : null, GC = BullbaSky.colours('game', game);
    SKY_GAME = game ? GC : null;
    var num = function (x) { var s = String(+x); return s.indexOf('.') < 0 && s.indexOf('e') < 0 ? s + '.0' : s; };
    var C = T.ShaderChunk;
    C.fog_pars_vertex += '\n#ifdef USE_FOG\nvarying vec3 vHazeW;\n#endif\n';
    C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvHazeW = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;');
    var v3 = function (c) { return 'vec3( ' + c.map(num).join(', ') + ' )'; };
    // the background colour by view direction: the haze and the rim fade toward exactly what lies behind them
    // round 14: g = the sky switch (fogFar carries it to the fog chunk). Off: black in every direction - before, the haze
    // and the rim fade took the sky's colours by direction whatever the switch said, so with the sky off whatever stood
    // beyond the border or far up a height still faded toward the pale sky (above) or the horizon grey (along it)
    // 29.11: g 2 = the game's sky - the same shape with the panorama's own colours (baked here: the map is known)
    SKY_FN = ['vec3 skyCol5d( vec3 d, float g ) { float e = d.y;',
      ' if ( g < 0.5 ) return ' + v3(SKY_COL.black) + ';',
      ' if ( g > 1.5 ) return e >= 0.0 ? mix( ' + v3(GC.band) + ', ' + v3(GC.zen) + ', pow( smoothstep( 0.03, 0.45, e ), 0.8 ) ) : mix( ' + v3(GC.band) + ', ' + v3(GC.below) + ', smoothstep( 0.0, 0.10, - e ) );',
      // above: the grey band (to ~2 deg) lightening into the sky by ~27 deg; below: the band darkening into the grey by ~6 deg down.
      // 03.12: the fog takes only its horizon colour (lookHor); the drawn sky itself is sky.js's clean sfDrawn
      ' return e >= 0.0 ? mix( ' + v3(SKY_COL.band) + ', ' + v3(SKY_COL.zen) + ', pow( smoothstep( 0.03, 0.45, e ), 0.8 ) ) : mix( ' + v3(SKY_COL.band) + ', ' + v3(SKY_COL.below) + ', smoothstep( 0.0, 0.10, - e ) ); }'].join('\n');
    // every material's fog chunk, in the page's own mode (fogNear < 0; since 03.12 its settings in the shared uniforms
    // FOG_U, sky.js setLook / setMap), in this order: the map's own haze (the Map switch; along the view ray as round 5d,
    // since 29.11 after 1.44 only its part inside the playable box's column: sky.js hazeOD) into what lies behind (sky.js
    // sfBehind: the look's colour by direction at the sky's brightness under the sky's haze); the fog by where the point
    // is (sky.js sfAt, the preview page's curves: nothing inside the playable border) in its layers' colour; the rim fade
    // - only the end of what is built: the margin's last 45 m, or the far relief's outer edge while it is shown - into
    // what lies behind
    var tg = mapData.terrain, th = tg && tg.heights ? u16(tg.heights) : null, hs = 0;
    if (th) for (var q = 0; q < th.length; q++) hs += th[q];
    FOG_CFG = { ar: ar, y0: th && th.length ? tg.hmin + hs / th.length / 100 : 0, E: E, game: mapData.fog, band: GC.band };   // y0: the map's mean ground height
    C.fog_pars_fragment += ['', '#ifdef USE_FOG', 'varying vec3 vHazeW;', SKY_FN, BullbaSky.LOOK_GLSL, BullbaSky.FOG_GLSL(FOG_CFG),
      'vec3 surApply( vec3 col ) {',   // 22.12: the look "game" (uSfX.w): the game's own fog in place of the haze and the layers
      ' vec3 c = vec3( cameraPosition.x, cameraPosition.y, - cameraPosition.z ), w = vec3( vHazeW.x, vHazeW.y, - vHazeW.z ), p = c + w;',  // game axes (the root mirrors z)
      ' vec3 behind = sfBehind( normalize( w ) );',
      // 24.12: a look's layers lie under the game's fog (it is over the whole way from the camera), else over the map's haze
      ' vec4 a = sfAt( c, w );',
      ' if ( uSfX.w > 0.5 ) col = sfGame( mix( col, a.yzw, a.x ), c, w );',
      ' else { if ( uSfMap.x > 0.5 ) col = mix( col, behind, 1.0 - exp( - hazeOD( c, w, uSfMap.y, uSfMap.z ) ) );',   // 30.11 after 1.45: its reach and strength
      '  col = mix( col, a.yzw, a.x ); }',
      ' float dOut = fogOut( p.xz );',
      ' return mix( col, behind, uSfMap.w > 0.5 ? smoothstep( ' + num(farFade[0]) + ', ' + num(farFade[1]) + ', dOut ) : smoothstep( ' + num(fade[0]) + ', ' + num(fade[1]) + ', dOut ) ); }',
      '#endif', ''].join('\n');
    C.fog_fragment = C.fog_fragment.replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
      'float fogFactor = fogNear >= 0.0 ? smoothstep( fogNear, fogFar, vFogDepth ) : 0.0;');
    C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
      'gl_FragColor.rgb = fogNear >= 0.0 ? mix( gl_FragColor.rgb, fogColor, fogFactor ) : surApply( gl_FragColor.rgb );');
    if (C.fog_fragment.indexOf('surApply') < 0 || C.fog_vertex.indexOf('vHazeW') < 0) console.warn('haze: three.js fog chunks not patched');
    // the sky: a sphere round the camera, drawn first, written in display (sRGB) values like three.js's fog colour, so
    // the band at the horizon is exactly the colour the outer rim fades into
    skyU.uHor.value.fromArray(SKY_COL.band); skyU.uZen.value.fromArray(SKY_COL.zen); skyU.uLow.value.fromArray(SKY_COL.below);
    skyU.uGHor.value.fromArray(GC.band); skyU.uGLow.value.fromArray(GC.below);
    if (game) {
      skyTexture = skyU.uSkyTex.value = skyTex(game);
      // eye level: the picture's measured horizon row (sky.js HORIZON_V) raised by the slider - not the built record's v0
      // (mapbuild.js SKY_V0 0.72, the older guess; it still samples the record's colour bands)
      skyU.uSkyR.value.set(game.row0[0], game.row0[1], game.row2[0], game.row2[1]); skyU.uSkyV.value.set(BullbaSky.eyeV(skySlider('rng-sky-hor', BullbaSky.RAISE), game), game.per90, game.u0);
    }
    var sm = new T.MeshBasicMaterial({ side: T.BackSide, depthTest: false, depthWrite: false, fog: false });
    sm.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, skyU);
      sh.vertexShader = 'varying vec3 vSkyD;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkyD = position;');
      sh.fragmentShader = 'varying vec3 vSkyD;\nuniform vec3 uHor, uZen, uLow, uSunD, uGHor, uGLow;\nuniform sampler2D uSkyTex;\nuniform float uSkyGame, uSkyB, uSkyMix;\n' + SKY_FN + '\n' + BullbaSky.GLSL + '\n' +
        BullbaSky.LOOK_GLSL + '\n' + BullbaSky.FOG_GLSL(FOG_CFG) + '\n' + sh.fragmentShader.replace('#include <colorspace_fragment>', [
        '#include <colorspace_fragment>',
        ' vec3 sd = normalize( vSkyD ); float e = sd.y; vec3 sc;',  // drawn only while the sky is on
        ' if ( uSkyGame > 0.5 ) {',
        // the game's panorama (game axes: the scene mirrors z); past its last row (below ~27 degrees down) into its
        // ground colour
        '  vec2 st = skyUv( vec3( sd.x, sd.y, - sd.z ) );',
        '  sc = texture2D( uSkyTex, vec2( st.x, clamp( st.y, 0.0, 1.0 ) ) ).rgb;',
        '  sc = mix( sc, uGLow, smoothstep( 1.0, 1.08, st.y ) );',
        // (29.11 after 1.44: the horizon haze of 1.42 - a veil over the picture at and under the horizon - is gone: the
        // fog's elevation rule below covers the same, at the fog's density)
        // 29.11 after 1.43 (EXPERIMENTAL, the user: the drawn sky looks better, it works with the fog): the picture's
        // share - 1 the picture alone, 0 the drawn sky alone, between them the picture's mountains and clouds through it
        '  sc = mix( sfDrawn( sd ), sc, uSkyMix );',
        ' } else {',
        '  sc = sfDrawn( sd );',   // 03.12: the drawn sky clean (sky.js sfDrawn), the haze laid over it
        '  sc += vec3( 1.0, 0.95, 0.85 ) * 0.06 * pow( max( dot( sd, uSunD ), 0.0 ), 8.0 ) * step( 0.0, e );',
        ' }',
        // the sky's brightness; then the look's haze band by the view's elevation (sky.js sfSky: its strength at and under
        // the horizon, dying off above it, in the horizon colour at the haze brightness toward its tint)
        ' sc *= uSkyB;',
        ' gl_FragColor = vec4( sfSky( sc, vec3( sd.x, sd.y, - sd.z ) ), 1.0 );'].join('\n'));
    };
    sm.customProgramCacheKey = function () { return 'sky148'; };
    skyMesh = new T.Mesh(new T.SphereGeometry(3000, 32, 16), sm);
    skyMesh.frustumCulled = false; skyMesh.renderOrder = -1000; skyMesh.matrixAutoUpdate = true;
    skyMesh.onBeforeRender = function (r, s, c) { skyMesh.position.copy(c.position); skyMesh.updateMatrixWorld(); };
    farScene.add(skyMesh);   // 29.11: in the far pass (its radius kept inside that pass's planes: drawView)
  }
  // fog uniforms (three.js's own): fogNear < 0 selects the page's own fog chunk (surApply, its settings in FOG_U);
  // fogNear >= 0 = round 5's linear fog to black
  // 29.11 after 1.44: the top line's surroundings switch (#sw-surround) - off: the plain look as before 1.42, whatever
  // Settings > Surroundings holds (no sky, no fog, no far relief; the map's own haze and the rim fade into black, or the
  // linear fog with the haze off; no far pass: fitDepth sees no sky and no far layer); on: the block as set there.
  // 03.12 (BACKLOG 157): the Surroundings sliders are one look (sky.js sliderLook: the preview page's mode C, drawn as its
  // "1.46" button), drawn by drawLook - the one entry for any look of the preview page (stage 2: looks from a file)
  function applySky() {
    skyReadouts();
    drawLook(fogLooks.drawn() || slidersLook());
    fogEditState();
  }
  function slidersLook() {
    return BullbaSky.sliderLook({ sky: skyChoice, skyB: skySlider('rng-sky-bright', BullbaSky.BRIGHT), raise: skySlider('rng-sky-hor', BullbaSky.RAISE),
      mix: skySlider('rng-sky-mix', BullbaSky.MIX), far: $('sw-far').checked, dens: skySlider('rng-fog', BullbaSky.FOG), start: skySlider('rng-fog-start', BullbaSky.FOG_START),
      grad: skySlider('rng-fog-grad', BullbaSky.FOG_GRAD), height: skySlider('rng-fog-height', BullbaSky.FOG_HEIGHT), fogSky: skySlider('rng-fog-sky', BullbaSky.FOG_SKY),
      fogB: skySlider('rng-fog-bright', BullbaSky.FOGB) });
  }
  // 03.12 (BACKLOG 157 stage 2): the looks the user marks "To game" on the fog preview page, which rewrites them into ONE
  // file about 150 ms after a change - mods/configs/local.armor_inspector/looks/fog.js, i.e. ../looks/fog.js from this
  // page (the user makes the folder himself through the page; the product creates nothing). Read by a script tag with a
  // cache-buster about once a second while the page is visible, the map is up and the surroundings switch is on; the
  // tag is removed after each load. No file (every other player): the load fails silently each second (a console
  // line only), the list stays hidden and nothing changes. The logic (a new stamp, the conversion, the slot chosen) is
  // sky.js looks(); the list Settings > Surroundings > fog look (#sel-fog-look, always shown since 19.12): default (the
  // built-in look, sky.js DEFAULT_LOOK - nothing chosen), custom (the sliders), game (22.12: the game's own fog, sky.js GAME_LOOK), near (24.12: game + near fog, NEAR_LOOK), then a slot per look of the file. The
  // choice is kept in the settings box beside the values (field fogLook: null = default, 'custom', 'game', 'near', or a slot number;
  // the list's slot options come only with the file, after restore); while the default or a file look is drawn, the
  // controls it replaces - the fog sliders and the sky group - are greyed out; a slot gone from the file draws the
  // default again (the list shows default), and comes back by itself when the slot is marked again
  var fogLooks = BullbaSky.looks(), fogLookTag = null;
  var FOG_LOOK_SET = ['sel-sky', 'rng-fog', 'rng-fog-start', 'rng-fog-grad', 'rng-fog-height', 'rng-fog-sky', 'rng-fog-bright', 'rng-sky-bright', 'rng-sky-hor', 'rng-sky-mix'];
  window.BullbaFogLooks = { receive: function (d) { fogLookAnswer(fogLooks.receive(d)); } };
  function fogLookAnswer(r) {
    if (r.list || r.redraw) fogLookList();
    if (r.redraw && skyMesh) applySky();
  }
  function fogLookList() {
    var el = $('sel-fog-look'), ns = fogLooks.slots(), w = fogLooks.wanted(), on = !!fogLooks.drawn();
    while (el.options.length > 4) el.remove(4);   // default, custom, game, game + near fog stay
    ns.forEach(function (n) { var o = document.createElement('option'); o.value = String(n); o.textContent = 'slot ' + n; el.appendChild(o); });
    el.value = !on ? BullbaSky.CUSTOM : w === BullbaSky.GAME || w === BullbaSky.NEAR ? w : w != null && ns.indexOf(w) >= 0 ? String(w) : '';
    FOG_LOOK_SET.forEach(function (id) { $(id).disabled = on; });
    fogEditState();
  }
  function fogLookPick(slot) { fogLookAnswer(fogLooks.pick(slot)); fogLookList(); }
  // 18.12.2026 (the page from a web address): there a missing file is a request answered 404 each second - the look
  // stops after the first failure (the file there from the start is still followed); from disk as before
  var fogLookDisk = /^file:/i.test(location.href), fogLookGone = false;
  function fogLookPoll() {
    if (fogLookGone || fogLookTag || document.hidden || !skyMesh || !$('sw-surround').checked) return;
    var t = fogLookTag = document.createElement('script');
    t.src = '../looks/fog.js?t=' + Date.now();
    t.onload = function () { t.remove(); fogLookTag = null; };
    t.onerror = function () { t.remove(); fogLookTag = null; if (!fogLookDisk) fogLookGone = true; };
    document.head.appendChild(t);
  }
  setInterval(fogLookPoll, 1000);
  // THE FOG EDITOR (22.12.2026, fog-editor.js): the strip with the look's curves, opened by #fog-edit beside the list. The
  // looks made in it are the player's own: slots of the list like the file's, one of the same number before the file's
  // (sky.js looks()), kept by its keeper in this browser (a key of its own, so Reset leaves them) and in ONE file for the
  // game and the program, looks/own.js beside looks/fog.js. Written by the mod (page_upload.py 'foglooks') in the game,
  // through the game folder outside it; read like fog.js from disk, through the folder outside
  var OWN_LOOKS = 'mods/configs/local.armor_inspector/looks/own.js', ownLooksIn, fogEdit = null;
  window.BullbaFogLooks.own = function (d) { ownLooksIn = d; };
  function ownLooksTag() {
    return new Promise(function (ok) {
      var t = document.createElement('script'); ownLooksIn = undefined;
      t.src = '../looks/own.js?t=' + Date.now();
      t.onload = function () { t.remove(); ok(ownLooksIn); };
      t.onerror = function () { t.remove(); ok(null); };
      document.head.appendChild(t);
    });
  }
  function ownLooksRead() {   // null: no file; undefined: not to be read, so not to be written over either
    if (!outside()) return ownLooksTag();
    return BullbaGameFolder.stored().then(function (rd) {
      if (!rd) return undefined;
      return rd.read(OWN_LOOKS).then(function (b) { return BullbaFogEditor.fileData(new TextDecoder().decode(b)); }, function (e) { if (e && e.missing) return null; throw e; });
    });
  }
  function ownLooksWrite(text) {
    var b = new TextEncoder().encode(text);
    if (outside()) return BullbaGameFolder.save('looks', 'own.js', b);
    if (!host.canSend()) return Promise.reject(new Error('no way to write from here'));
    return host.upload('foglooks', b).then(function (r) { if (r.state === 'failed') throw new Error(r.error || 'upload failed'); });
  }
  var fogKeeper = BullbaFogEditor.keeper({ looks: fogLooks, read: ownLooksRead, write: ownLooksWrite, changed: fogLookAnswer,
    box: { get: function () { try { return JSON.parse(localStorage.getItem(BullbaFogEditor.KEY)); } catch (e) { return null; } },
      put: function (v) { try { localStorage.setItem(BullbaFogEditor.KEY, JSON.stringify(v)); } catch (e) { /* the file alone */ } } },
    later: function (fn, ms) { return setTimeout(fn, ms); }, cancel: function (id) { clearTimeout(id); }, now: function () { return Date.now(); } });
  function ownLooksPoll() { if (!document.hidden && skyMesh && $('sw-surround').checked) fogKeeper.round(); }
  setInterval(ownLooksPoll, 10000);   // the other window's changes
  window.addEventListener('pagehide', function () { fogKeeper.flush(); });
  // where what is built ends, metres beyond the border at the nearest side: the map's own ground, the near and the far relief
  function fogEditMarks() {
    var ar = mapData && mapData.arena, f = mapData && mapData.far, c = f && f.cascade, r = f && f.ring && f.ring.cascade, out = [];
    function end(b, word) { var d = b ? Math.min(ar[0] - b[0], ar[1] - b[1], b[2] - ar[2], b[3] - ar[3]) : 0; if (d > 0) out.push([d, word]); }
    if (ar) { end(mapData.box, 'map'); end(c && [c[0], c[2], c[3], c[5]], 'near'); end(r && [r[0], r[2], r[3], r[5]], 'far'); }
    return out;
  }
  // the colour a layer without a tint has: the horizon's of the sky drawn (sky.js lookHor), under the game's fog (byGame) that fog's
  function fogEditHorizon(byGame) {
    if (byGame && FOG_CFG && FOG_CFG.game) return BullbaSky.gameColours(FOG_CFG.game, FOG_CFG.band).color;
    if (skyMode === 'off') return BullbaSky.BLACK;
    var d = BullbaSky.DRAWN.band, k = skyU.uSkyMix.value;
    return skyMode === 'game' && SKY_GAME ? d.map(function (v, i) { return v + (SKY_GAME.band[i] - v) * k; }) : d;
  }
  // its button acts while the surroundings are drawn; the strip follows the look drawn and closes with them
  function fogEditState() {
    var b = $('fog-edit'), on = !!skyMesh && $('sw-surround').checked;
    b.setAttribute('aria-disabled', String(!on));
    var words = 'Fog editor\nOpens the curves of this fog look over the bottom of the scene.' + (on ? '\n\u2022 default, custom, game, game + near fog: the first change makes a new slot\n\u2022 game: starts from game + near fog'
      : '\n\u2022 Off now: turn on the surroundings switch in the top line');
    if (b.feWords !== words) { b.feWords = words; b.title = words; }
    if (fogEdit) fogEdit.sync();
  }
  // made with the first opening
  function fogEditOpen() {
    if ($('fog-edit').getAttribute('aria-disabled') === 'true') return;
    if (!fogEdit) fogEdit = BullbaFogEditor.create({ looks: fogLooks, sliders: slidersLook, button: $('fog-edit'),
      on: function () { return !!skyMesh && $('sw-surround').checked; }, changed: fogLookAnswer, touch: fogKeeper.touch,
      pick: function (slot) { fogLookPick(slot); settingStore.save(); }, marks: fogEditMarks, horizon: fogEditHorizon, render: requestRender, shown: placeChips });
    fogEdit.toggle(); ownLooksPoll();
  }
  // a look (the preview page's own object, sky.js "a LOOK") onto the scene: the fog and the sky's haze into the shared
  // uniforms (sky.js setLook), the sky choice, brightness, horizon height and picture share onto the sky sphere, its far
  // relief switch; the map's own haze (Settings > Map) is not part of a look
  function drawLook(look) {
    var sur = $('sw-surround').checked, o = BullbaSky.setLook(FOG_U, look, { on: sur, sky: skyTexture ? mapData.sky : null });
    skyMode = o.mode; skyOn = skyMode !== 'off';
    farOn = sur && $('sw-far').checked && farLayers.length > 0;   // 22.12: the switch alone (Load), under any look: a look's own far is not read
    if (skyMesh) skyMesh.visible = skyOn;
    skyU.uSkyGame.value = skyMode === 'game' ? 1 : 0;
    $('sel-sky').classList.toggle('sky-fallback', o.choice === 'game' && o.natural !== 'game');
    // 30.11 after 1.45: the map's haze reach (map only / everywhere) and strength (Settings > Map, under haze)
    BullbaSky.setMap(FOG_U, { haze: hazeOn, reach: $('sel-haze-reach').value === 'all', k: skySlider('rng-haze-k', BullbaSky.HAZE_K) * (skyOn || !FOG_CFG ? 1 : BullbaSky.hazeOnBlack(FOG_CFG.E, FOG_CFG.y0)), far: farOn });
    skyU.uSkyB.value = o.skyB; skyU.uSkyMix.value = o.mix;
    if (skyTexture) skyU.uSkyV.value.x = BullbaSky.eyeV(o.raise, mapData.sky);
    scene.background = skyOn ? null : new T.Color().setRGB(SKY_COL.black[0], SKY_COL.black[1], SKY_COL.black[2], T.SRGBColorSpace);  // round 12: no sky = black, the pale fill is gone
    scene.fog.color.setRGB(SKY_COL.black[0], SKY_COL.black[1], SKY_COL.black[2], T.SRGBColorSpace);   // the linear fog's; the own mode takes its colours from the look
    if (skyOn || hazeOn || o.game || (o.fog && (o.fog.ceil > 0 || o.fog.band > 0))) { scene.fog.near = -1; scene.fog.far = 1; }
    else { scene.fog.near = 700; scene.fog.far = 2600; }
  }
  // the read-outs beside the sliders of Settings > Surroundings and the haze strength (also before the map is built:
  // the HTML holds no value of theirs, SKY_SLIDERS)
  function skyReadouts() {
    var v = function (id) { return skySlider(id, BullbaSky[SKY_SLIDERS[id]]); }, raise = v('rng-sky-hor');
    $('sky-hor-v').textContent = (raise > 0 ? '+' : '') + raise.toFixed(1) + '°'; $('sky-bright-v').textContent = v('rng-sky-bright').toFixed(2); $('sky-mix-v').textContent = v('rng-sky-mix').toFixed(2);
    $('fog-v').textContent = v('rng-fog').toFixed(2); $('fog-bright-v').textContent = v('rng-fog-bright').toFixed(2);
    $('fog-start-v').textContent = v('rng-fog-start').toFixed(0) + ' m'; $('fog-grad-v').textContent = v('rng-fog-grad').toFixed(0) + ' m'; $('fog-height-v').textContent = v('rng-fog-height').toFixed(0) + ' m';
    $('fog-sky-v').textContent = v('rng-fog-sky').toFixed(0) + '°'; $('haze-k-v').textContent = v('rng-haze-k').toFixed(1);
  }
  // 30.11 after 1.45: the haze's reach and strength follow the haze switch (sub rows, off while it is off)
  function setHaze(on) { hazeOn = !!on; $('sw-haze').checked = hazeOn; $('sel-haze-reach').disabled = $('rng-haze-k').disabled = !hazeOn; applySky(); }
  // 29.11: the choice (off / drawn / game, since 29.11 after 1.44 in Settings > Surroundings); a game choice on a map
  // without a panorama stays the choice and draws the gradient (the select's class sky-fallback, its tooltip says so)
  function setSky(choice) {
    var o = $('sel-sky');
    skyChoice = BullbaSky.CHOICES.indexOf(choice) >= 0 ? choice : BullbaSky.DEFAULT; o.value = skyChoice; applySky();
  }
  // 29.11 (BACKLOG 148, EXPERIMENTAL): the far relief - the game's outland round the map (the arena's `far` and its far
  // ring `far.ring`, mapbuild.js farOf; drawn by far-relief.js), Settings > Load > far relief, off by default; a
  // map without it draws nothing. Each mesh a layer of the depth split (drawView): in the far pass (farRoot) while the
  // camera stands over its hole, else in the map's pass (root). farOn: shown - the switch and the surroundings (applySky)
  // 22.12 (the user's Lakeville): a map with giants round it (its `backdrop`, buildBackdrop): the relief taken down where it came
  // through them, everything of the far scenery always in the far scene, drawn slice by slice (far-relief.js slices)
  // nearMeshes: the parts of those giants over the map's own ground (mapbuild9.js rec.near), the map's objects while the backdrop is not drawn
  // floraMeshes (22.12): the forest and houses the game grows on the near relief (mapData.farFlora), hung on its mesh - drawn in
  // its pass and gone with it; Settings > Load > far forest thins them out (setFarFlora)
  var farOn = false, farLayers = [], backdropMeshes = [], nearMeshes = [], floraMeshes = [];
  function buildFar(far, backdrop, flora) {
    if (!BullbaFarRelief.usable(far) || !groundUniforms) return;
    var ground = far.tiles && s3tc ? { tex: rockTexture(far.tiles), lin: far.tiles.lin } : null;
    [far, BullbaFarRelief.ringUsable(far) ? far.ring : null].forEach(function (r, i) {
      if (!r) return;
      var own = backdrop && backdrop[i ? 'ring' : 'far'];
      if (own) r = Object.assign({}, r, { pos: own.pos });
      var m = BullbaFarRelief.mesh(T, r, groundUniforms.uOutside, i ? 'far ring' : 'far relief', ground), ext = (r.ext || r.cascade).slice();
      if (!i && flora) {
        floraMeshes = BullbaFarRelief.flora(T, flora, groundUniforms.uOutside, function (t) { return plantTexture(t, false); });
        floraMeshes.forEach(function (f) { m.add(f); ext[4] = Math.max(ext[4], f.userData.top); });
      }
      // older records of r9.9 (built before the holes, never shipped): no hole - always in the map's pass
      farLayers.push({ mesh: m, ext: ext, hole: r.hole || null, inFar: null });
      farRoot.add(m);
    });
    info.farTris = far.tris + (BullbaFarRelief.ringUsable(far) ? far.ring.tris : 0) + (flora ? flora.tris : 0);
    setFarFlora();
    setFar($('sw-far').checked);
  }
  // 22.12 (the user: the forest is too dense at times): its density, % of the game's own
  function setFarFlora() {
    var v = +$('rng-far-flora').value || 0; $('far-flora-v').textContent = v ? v + ' %' : 'off';
    floraMeshes.forEach(function (m) { BullbaFarRelief.thin(m, v / 100); });
  }
  function setFar(on) {
    $('sw-far').checked = !!on;
    applySky();   // farOn there; sky.js setMap carries it (the rim fade's range)
  }
  // ---- depth by distance (29.11): each frame the two passes' planes (far-relief.js split) from the camera, the map's
  // content box, the camera's clearance above the map and the far layers; a far layer moves between the passes here
  var mapTop = null, mapContent = null, depthInfo = { main: [0.25, 4000], far: null };
  function fitDepth() {
    if (!mapContent) return null;
    camera.updateMatrixWorld();
    var p = [camera.position.x, camera.position.y, -camera.position.z];   // game axes (the root mirrors z)
    var ty = Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1), tx = ty * camera.aspect;
    var view = { p: p, k: Math.sqrt(1 + tx * tx + ty * ty), map: mapContent, clear: mapTop ? BullbaFarRelief.clearance(mapTop, p) : 0,
      sky: !!(skyMesh && skyOn), fogEnd: scene.fog.near >= 0 ? scene.fog.far : null, skyR: 3000 }, S;
    if (backdropMeshes.length) {   // 22.12: all of it in the far scene, cut by depth
      S = BullbaFarRelief.slices(view, farOn ? farLayers.map(function (L) { return L.ext; }).concat(backdropMeshes.map(function (m) { return m.userData.ext; })) : [], BullbaFarRelief.clearance(mapData.backdrop.tops, p));
      farLayers.forEach(function (L) { L.mesh.visible = farOn; });
      backdropMeshes.forEach(function (m) { m.visible = farOn; });
      if (nearMeshes.length && nearMeshes[0].visible === farOn) { nearMeshes.forEach(function (m) { m.visible = !farOn; }); shadowDirty(); }
      S.sliced = farOn;
    } else {
      S = BullbaFarRelief.split(view, farLayers.map(function (L) { return { ext: L.ext, hole: L.hole, on: farOn }; }));
      farLayers.forEach(function (L, i) {
        L.mesh.visible = S.shown[i];
        if (S.inFar[i] !== L.inFar) { L.inFar = S.inFar[i]; (L.inFar ? farRoot : root).add(L.mesh); }
      });
    }
    if (camera.near !== S.main[0] || camera.far !== S.main[1]) { camera.near = S.main[0]; camera.far = S.main[1]; camera.updateProjectionMatrix(); }
    depthInfo = S;
    return S;
  }
  function farSlice(range) { farCam.near = range[0]; farCam.far = range[1]; farCam.updateProjectionMatrix(); renderer.render(farScene, farCam); }
  // the view: the far pass (when the sky or a far layer is in it), the depth cleared, the map's pass; with a backdrop
  // shown (S.sliced) the far scene also in the map's own range, into one depth with the map
  function drawView() {
    var S = fitDepth();
    if (!S || !S.far && !S.sliced) { renderer.render(scene, camera); return; }
    farCam.position.copy(camera.position); farCam.quaternion.copy(camera.quaternion);
    farCam.fov = camera.fov; farCam.aspect = camera.aspect; farCam.zoom = camera.zoom;
    if (camera.view && camera.view.enabled) farCam.setViewOffset(camera.view.fullWidth, camera.view.fullHeight, camera.view.offsetX, camera.view.offsetY, camera.view.width, camera.view.height); else farCam.clearViewOffset();
    farCam.updateMatrixWorld();
    if (skyMesh) skyMesh.scale.setScalar(S.skyR / 3000);
    farHemi.color.copy(hemi.color); farHemi.groundColor.copy(hemi.groundColor); farHemi.intensity = hemi.intensity;
    farSun.color.copy(sun.color); farSun.intensity = sun.intensity; farSun.position.copy(sun.position); farSun.target.position.copy(sun.target.position);
    farScene.background = scene.background;
    // the cost readouts (renderer.info: calls, triangles) count both passes
    var ar = renderer.info.autoReset; renderer.info.reset(); renderer.info.autoReset = false;
    if (S.far) farSlice(S.far);
    // the map's pass keeps the far pass's colour: depth and stencil cleared only (three.js clears by these flags, also
    // for a colour background)
    var ac = renderer.autoClearColor; renderer.autoClearColor = !S.far;
    if (S.sliced) {
      var sky = skyMesh && skyMesh.visible; if (skyMesh) skyMesh.visible = false;
      farSlice(S.main);
      renderer.autoClearColor = renderer.autoClearDepth = false; renderer.render(scene, camera); renderer.autoClearDepth = true;
      if (skyMesh) skyMesh.visible = sky;
    } else renderer.render(scene, camera);
    renderer.autoClearColor = ac; renderer.info.autoReset = ar;
  }
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 2400;
  scene.add(sun); scene.add(sun.target);
  // round 5b: shadows fade out over the outer 4 % of the shadow box instead of ending at a hard line (three.js's
  // getShadow, patched before any material compiles)
  (function () {
    var c = T.ShaderChunk.shadowmap_pars_fragment, i = c.indexOf('float getShadow( sampler2D'), j = c.indexOf('return shadow;', i);
    if (i >= 0 && j > i) c = c.slice(0, j) +
      'vec2 eK = min(shadowCoord.xy, 1.0 - shadowCoord.xy); return mix(1.0, shadow, smoothstep(0.0, 0.04, min(eK.x, eK.y)));' + c.slice(j + 14);
    // soft (shadow radius > 2.5): 5 depth reads (centre and 4 diagonals) instead of PCF's 17 - the receivers' cost
    var p = c.indexOf('#if defined( SHADOWMAP_TYPE_PCF )', i), q = c.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', p);
    if (i >= 0 && p > i && q > p) c = c.slice(0, p) + '#if defined( SHADOWMAP_TYPE_PCF )\n if ( shadowRadius > 2.5 ) {\n' +
      '  vec2 o5 = 0.5 * shadowRadius / shadowMapSize;\n' +
      '  shadow = ( 2.0 * texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +\n' +
      '   texture2DCompare( shadowMap, shadowCoord.xy + vec2( o5.x, o5.y ), shadowCoord.z ) + texture2DCompare( shadowMap, shadowCoord.xy + vec2( -o5.x, o5.y ), shadowCoord.z ) +\n' +
      '   texture2DCompare( shadowMap, shadowCoord.xy + vec2( o5.x, -o5.y ), shadowCoord.z ) + texture2DCompare( shadowMap, shadowCoord.xy - o5, shadowCoord.z ) ) / 6.0;\n' +
      ' } else {\n' + c.slice(p + '#if defined( SHADOWMAP_TYPE_PCF )'.length, q) + ' }\n' + c.slice(q);
    // round 5c: cascaded soft shadows. With exactly 3 shadow-casting directional lights (the sun and two copies of it
    // at intensity 0, each holding one cascade) the sun's light takes the shadow of the finest cascade whose map
    // covers the point (map-based selection, blended over 5 % of a cascade's edge), each read as a smooth 3-texel box
    // over bilinear compares (16 reads: no texel steps), faded out with view depth between the cascade light 0's and
    // light 1's shadowRadius (used here as the fade start / end in metres; the PCF radius is not used by this path).
    c += ['', '#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3',
      'float csmCmp( sampler2D m, vec2 uv, float z ) { return step( z, unpackRGBAToDepth( textureLod( m, uv, 0.0 ) ) ); }',
      'float csmPcf( sampler2D m, vec2 size, float bias, vec4 c ) {',
      ' vec3 q = c.xyz / c.w; q.z += bias; if ( q.z > 1.0 ) return 1.0;',
      ' vec2 tx = 1.0 / size; vec2 t = q.xy * size - 0.5; vec2 b = floor( t ); vec2 f = t - b; vec2 o = ( b - 0.5 ) * tx; float s = 0.0;',
      ' if ( directionalLightShadows[ 2 ].shadowRadius < 0.5 ) { vec2 o2 = ( b + 0.5 ) * tx;',  // sharp: a one-texel bilinear compare, 4 reads
      '  return mix( mix( csmCmp( m, o2, q.z ), csmCmp( m, o2 + vec2( tx.x, 0.0 ), q.z ), f.x ), mix( csmCmp( m, o2 + vec2( 0.0, tx.y ), q.z ), csmCmp( m, o2 + tx, q.z ), f.x ), f.y ); }',
      ' for ( int j = 0; j < 4; j ++ ) { float wy = j == 0 ? 1.0 - f.y : ( j == 3 ? f.y : 1.0 );',
      '  for ( int i = 0; i < 4; i ++ ) { float wx = i == 0 ? 1.0 - f.x : ( i == 3 ? f.x : 1.0 );',
      '   s += wx * wy * csmCmp( m, o + vec2( float( i ), float( j ) ) * tx, q.z ); } }',
      ' return s / 9.0; }',
      'float csmEdge( vec4 c ) { vec2 q = c.xy / c.w; vec2 e = min( q, 1.0 - q ); return min( e.x, e.y ); }',
      'float csmShadow( float depth ) {',
      ' float fade = 1.0 - smoothstep( directionalLightShadows[ 0 ].shadowRadius, directionalLightShadows[ 1 ].shadowRadius, depth );',
      ' if ( fade <= 0.0 ) return 1.0;',
      ' float w0 = smoothstep( 0.02, 0.07, csmEdge( vDirectionalShadowCoord[ 0 ] ) ), w1 = 0.0, w2 = 0.0, s0 = 1.0, s1 = 1.0, s2 = 1.0;',
      ' if ( w0 > 0.0 ) s0 = csmPcf( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowBias, vDirectionalShadowCoord[ 0 ] );',
      ' if ( w0 < 1.0 ) {',
      '  w1 = smoothstep( 0.02, 0.07, csmEdge( vDirectionalShadowCoord[ 1 ] ) );',
      '  if ( w1 > 0.0 ) s1 = csmPcf( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, vDirectionalShadowCoord[ 1 ] );',
      '  if ( w1 < 1.0 ) { w2 = smoothstep( 0.0, 0.03, csmEdge( vDirectionalShadowCoord[ 2 ] ) );',
      '   if ( w2 > 0.0 ) s2 = csmPcf( directionalShadowMap[ 2 ], directionalLightShadows[ 2 ].shadowMapSize, directionalLightShadows[ 2 ].shadowBias, vDirectionalShadowCoord[ 2 ] ); }',
      ' }',
      ' return mix( 1.0, mix( mix( mix( 1.0, s2, w2 ), s1, w1 ), s0, w0 ), fade ); }',
      '#endif', ''].join('\n');
    T.ShaderChunk.shadowmap_pars_fragment = c;
    var L = T.ShaderChunk.lights_fragment_begin, a0 = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'),
      a1 = L.indexOf('#endif', L.indexOf('#pragma unroll_loop_end', a0)) + 6;
    if (a0 >= 0 && a1 > a0) T.ShaderChunk.lights_fragment_begin = L.slice(0, a0) +
      '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3\n' +
      ' DirectionalLight directionalLight = directionalLights[ 0 ];\n getDirectionalLightInfo( directionalLight, directLight );\n' +
      ' if ( directLight.visible && receiveShadow ) directLight.color *= csmShadow( - geometryPosition.z );\n' +
      ' RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n' +
      '#else\n' + L.slice(a0, a1) + '\n#endif' + L.slice(a1);
    else console.warn('cascaded shadows: three.js light chunk not recognised');
  })();
  // the cascades' lights: copies of the sun at intensity 0 (only their shadow maps are used), same target
  var csmSuns = [sun];
  for (var ci0 = 1; ci0 < 3; ci0++) {
    var sl = new T.DirectionalLight(0xffffff, 0); sl.target = sun.target; sl.castShadow = false;
    sl.shadow.mapSize.set(1024, 1024); scene.add(sl); csmSuns.push(sl);
  }
  // Shadow quality (round 5b). soft: 2048 map, wide PCF, plants cast from a shadow-only copy of their low hull (solid,
  // the plant's rough outline, at any distance); sharp: 4096 map, plants cast from their 3D LOD near and cards far (round 5's look).
  // Both: the box fitted to the ground the camera sees (capped at SHADOW_CAP m), the map re-rendered only when the box,
  // the sun, the battle time or a caster changed. old: round 5 exactly (box on the target, every frame) - bench only.
  // round 5c: soft = 3 cascades (1024 each), soft5b = round 5b's one 2048 map (its box fit kept as it was, for comparison),
  // sharp = one 4096 map fitted like the cascades (round 5b's box fit replaced: it missed ground lower than the camera target)
  var SH_Q = { soft: { size: 1024, radius: 3, proxy: true, csm: true }, soft5b: { size: 2048, radius: 3, proxy: true, r5b: true },
    // round 6: sharp = the same 3 cascades at twice the detail (2048 near and middle, near box from 110 m: about 5 cm a
    // texel close up), plants cast their 3D shape; sharp1 = the one 4096 map over all the ground in view (kept for comparison:
    // its texel grows with the ground in view, so a tilted camera coarsens it and small shadows drop out)
    sharp: { size: 2048, mid: 2048, radius: 1, proxy: false, csm: true, minK: 0.5, crisp: true, detail: true, nearD: 45 },
    sharp1: { size: 4096, radius: 1, proxy: false },
    old: { size: 4096, radius: 1, proxy: false, every: true, oldBox: true } };
  // sharp's near map size, picked on the page (shDetail): 4096 = the old one-map sharp's detail close up. 23.11 (the plan of
  // outputs/stutter-audit-2026-11-23.md, candidate 6): a near map up to 2048 keeps its static copy too (16 MB) and only the
  // vehicles are drawn over it while playing; a 4096 one keeps none (memory): drawn whole when the time moved with a vehicle in the box
  var shDetail = 2048;
  function csmCached(c) { return c < 2 && csmSuns[c].shadow.mapSize.x <= 2048; }
  var SHQ = 'sharp', SHADOW_CAP = 1100, shKey = '', shT = null;
  var shCam = new T.OrthographicCamera(), shO = new T.Vector3(), shC = new T.Vector3(), shD = new T.Vector3(), shP = new T.Vector3(), shPts = [];
  // cascades: view depth reaches CSM.far m beyond the nearest visible ground (faded over its last CSM.fadeK), split
  // between log and uniform by lambda; minimum box sides keep the near blur at about 0.4 m or more
  var CSM = { n: 3, far: 1200, fadeK: 0.18, minSide: [220, 500, 1000], keys: ['', '', ''], dirty: [true, true, true],
    sunKeys: ['', '', ''], hadVeh: [false, false, false], frame: 0, redraws: [0, 0, 0], overlays: [0, 0, 0], info: [], d: [] };
  function shadowDirty() { shKey = ''; CSM.dirty = [true, true, true]; }
  function setShadowQuality(q) {
    SHQ = SH_Q[q] ? q : 'soft'; var o = SH_Q[SHQ];
    csmSuns.forEach(function (l, k) {
      var sz = k === 0 ? (o.detail ? shDetail : o.size) : (k === 2 ? 2048 : (o.detail ? (shDetail >= 4096 ? 2048 : 1024) : (o.mid || 1024)));
      if (l.shadow.mapSize.x !== sz) { l.shadow.mapSize.set(sz, sz); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } }
      l.shadow.autoUpdate = !o.csm; l.shadow.needsUpdate = !o.csm;  // cascades: drawn by placeSunFit, never by three.js's own pass
    });
    for (var cc = 0; cc < csmCache.length; cc++) if (csmCache[cc]) { csmCache[cc].dispose(); csmCache[cc] = null; }
    shadowDirty();
    csmSuns[2].shadow.radius = o.crisp ? 0 : 1;  // read by csmPcf: 0 = the one-texel filter
    sun.shadow.radius = o.radius; renderer.shadowMap.autoUpdate = !!(o.every || o.csm);
    applyShadowLights();
    shadowHalf = 0; applyShadowCasters();
    if ($('sel-shadowq') && SHQ !== 'old') $('sel-shadowq').value = SHQ;
  }
  function applyShadowLights() {
    var o = SH_Q[SHQ];
    csmSuns.forEach(function (l, k) { l.castShadow = shadowsOn && (k === 0 || !!o.csm); });
  }
  // every shadow map redrawn at the next frame (benches; casters changed)
  function shadowsRedrawAll() { renderer.shadowMap.needsUpdate = true; if (!SH_Q[SHQ].csm) csmSuns.forEach(function (l) { l.shadow.needsUpdate = true; }); CSM.dirty = [true, true, true]; }
  var layers = { terrain: new T.Group(), visual: new T.Group(), objects: new T.Group(), helpers: new T.Group(), trees: new T.Group(),
    bushes: new T.Group(), water: new T.Group(), mode: new T.Group(), vehicles: new T.Group(), tracers: new T.Group() };
  Object.keys(layers).forEach(function (k) { root.add(layers[k]); });
  layers.helpers.visible = false;
  layers.objects.visible = false;  // collision: on the 'objects' switch; the game model is drawn by default
  var shadowsOn = true;

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    $('m-size').textContent = w + 'x' + h + ' @' + renderer.getPixelRatio();
  }
  window.addEventListener('resize', resize);
  // the pixel ratio can change with the page open and its size the same (picture size): looked at each frame
  function followRatio() {
    var r = pixelRatio(); if (r === ratioSet) return;
    ratioSet = r; costStop('the picture changed its size');
    renderer.setPixelRatio(r); resize(); requestRender();
  }

  var shadowHalf = 0;
  function placeSun() {
    var o = SH_Q[SHQ];
    if (o.oldBox) return placeSunOld();
    if (o.r5b) return placeSunR5b();
    return placeSunFit(!!o.csm);
  }
  // ---- round 5c box fit. The ground in view = the camera's view slice cut to the band of heights the terrain has
  // under it (50 m tiles: lowest - 2 m .. highest + 35 m, so crowns and roofs receive too): the 12 edges of the slice
  // clipped to that band, their end points bounded in the light's view. No plane at the camera target's height (round
  // 5b's fit): ground lower than the target - an embankment, a slope, a panned camera whose target height stayed - lies
  // farther along the view rays than that plane and fell outside the box.
  var fA = [], fB = [], fP = [], fT1 = new T.Vector3(), fT2 = new T.Vector3();
  for (var fi = 0; fi < 4; fi++) { fA.push(new T.Vector3()); fB.push(new T.Vector3()); }
  var tiles50 = null;  // {x0, z0, n, m, lo[], hi[]} in game coordinates (buildTerrain)
  function slabOf(x0, x1, z0, z1) {  // scene x / scene z ranges -> [lo, hi] or null (no terrain there)
    var T5 = tiles50; if (!T5) return null;
    var gz0 = -z1, gz1 = -z0;  // the scene mirrors z
    var i0 = Math.max(0, Math.floor((x0 - T5.x0) / 50)), i1 = Math.min(T5.n - 1, Math.floor((x1 - T5.x0) / 50));
    var j0 = Math.max(0, Math.floor((gz0 - T5.z0) / 50)), j1 = Math.min(T5.m - 1, Math.floor((gz1 - T5.z0) / 50));
    if (i0 > i1 || j0 > j1) return null;
    var lo = 1e9, hi = -1e9;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) { var k = j * T5.n + i; lo = Math.min(lo, T5.lo[k]); hi = Math.max(hi, T5.hi[k]); }
    return [lo - 2, hi + 35];
  }
  function sliceCorners(d0, d1) {
    var ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect;
    for (var k = 0; k < 4; k++) {
      var sx = k & 1 ? 1 : -1, sy = k & 2 ? 1 : -1;
      fA[k].set(sx * d0 * tx, sy * d0 * ty, -d0).applyMatrix4(camera.matrixWorld);
      fB[k].set(sx * d1 * tx, sy * d1 * ty, -d1).applyMatrix4(camera.matrixWorld);
    }
  }
  // the clipped end points of the slice [d0, d1] (scene coordinates) into fP; returns their count (0: no ground)
  function slicePoints(d0, d1, slab) {
    sliceCorners(d0, d1);
    if (!slab) {
      var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (var k = 0; k < 4; k++) [fA[k], fB[k]].forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });
      slab = slabOf(x0, x1, z0, z1); if (!slab) return 0;
    }
    var n = 0, lo = slab[0], hi = slab[1];
    function clip(p, q) {
      var dy = q.y - p.y, t0 = 0, t1 = 1;
      if (Math.abs(dy) < 1e-9) { if (p.y < lo || p.y > hi) return; }
      else { var a = (lo - p.y) / dy, b = (hi - p.y) / dy; t0 = Math.max(0, Math.min(a, b)); t1 = Math.min(1, Math.max(a, b)); if (t0 > t1) return; }
      (fP[n] || (fP[n] = new T.Vector3())).copy(p).lerp(q, t0); n++;
      (fP[n] || (fP[n] = new T.Vector3())).copy(p).lerp(q, t1); n++;
    }
    var E = [[0, 1], [1, 3], [3, 2], [2, 0]];
    for (var k = 0; k < 4; k++) { clip(fA[k], fB[k]); clip(fA[E[k][0]], fA[E[k][1]]); clip(fB[E[k][0]], fB[E[k][1]]); }
    return n;
  }
  var csmVehPt = new T.Vector3();
  // round 5c: per cascade a cached copy of the static casters' map (colour = packed depth, and its depth buffer);
  // the vehicles are drawn over a copy of it (depth-tested), so playing redraws only the vehicles
  var csmCache = [], csmVehCam = new T.OrthographicCamera(), csmVehMat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.BackSide }), VEH_LAYER = 5;
  // sharp's near cascade drew its vehicles in three.js's own pass (their materials double-sided) before it was cached: its
  // overlay keeps that side, so its look does not change (23.11)
  var csmVehMatD = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
  // a falling plant (23.11): drawn over the cached copies as the vehicles are, by its own depth material (FALL_LAYER)
  var FALL_LAYER = 6, fallDepthD = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }),
    fallDepthB = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.BackSide }), SHADOW_SIDE = {};
  SHADOW_SIDE[T.FrontSide] = T.BackSide; SHADOW_SIDE[T.BackSide] = T.FrontSide; SHADOW_SIDE[T.DoubleSide] = T.DoubleSide;
  function csmBlit(src, dst) {
    var ps = renderer.properties.get(src), pd = renderer.properties.get(dst), w = src.width;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ps.__webglFramebuffer); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pd.__webglFramebuffer);
    gl.blitFramebuffer(0, 0, w, w, 0, 0, w, w, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.resetState();
  }
  var csmPending = null, csmHelper = new T.Scene(), csmDummyRT = new T.WebGLRenderTarget(1, 1);
  (function () {
    var hm = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), new T.MeshBasicMaterial());
    hm.frustumCulled = false;
    hm.onBeforeRender = function () { if (csmPending) { var l = csmPending; csmPending = null; renderer.shadowMap.render(l, scene, camera); } };
    csmHelper.add(hm);
  })();
  function csmStatic(c, whole) {  // whole: the vehicles too, no static copy
    var L = csmSuns[c], vis = layers.vehicles.visible, rt0 = renderer.getRenderTarget();
    scene.updateMatrixWorld();
    if (!whole) layers.vehicles.visible = false; L.shadow.needsUpdate = true;
    // a falling plant is in a map with no overlay (the far one, a whole one) as it stands at the redraw
    var fallIn = whole || !csmCached(c); if (fallIn) fallCast(true);
    // three.js's own shadow pass for this light only (it creates the map). Called from inside a render of a helper
    // scene: the pass needs the renderer's per-render state, which exists only during render()
    csmPending = [L]; renderer.setRenderTarget(csmDummyRT); renderer.render(csmHelper, camera);
    layers.vehicles.visible = vis; if (fallIn) fallCast(false);
    var m = L.shadow.map;
    if (c === 2 || whole) { renderer.setRenderTarget(rt0); return; }
    if (!csmCache[c] || csmCache[c].width !== m.width) {
      if (csmCache[c]) csmCache[c].dispose();
      csmCache[c] = new T.WebGLRenderTarget(m.width, m.height, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
      renderer.setRenderTarget(csmCache[c]); renderer.setRenderTarget(rt0);  // allocates it
    }
    csmBlit(m, csmCache[c]); renderer.setRenderTarget(rt0);
  }
  function csmVehicles(c) {
    var L = csmSuns[c], m = L.shadow.map; if (!m || !csmCache[c]) return;
    csmBlit(csmCache[c], m);
    if (!shadowsOn) return;
    var n = 0, casters = fallShadowMeshes();
    if (layers.vehicles.visible) layers.vehicles.traverse(function (o) { if (o.isMesh && o.castShadow && o.visible) { o.layers.enable(VEH_LAYER); n++; } else o.layers.disable(VEH_LAYER); });
    if (!n && !casters.length) return;
    var rt0 = renderer.getRenderTarget(), ac = renderer.autoClear, bg = scene.background, ov = scene.overrideMaterial, sa = renderer.shadowMap.autoUpdate;
    csmVehCam.copy(L.shadow.camera);
    var sn = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false; scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(m);
    if (n) { csmVehCam.layers.set(VEH_LAYER); scene.overrideMaterial = c === 0 && SH_Q[SHQ].detail ? csmVehMatD : csmVehMat; renderer.render(scene, csmVehCam); }
    if (casters.length) {
      // each falling plant by the depth material three.js's shadow pass would give it (its own, the side mirrored)
      scene.overrideMaterial = null; csmVehCam.layers.set(FALL_LAYER);
      var mats = casters.map(function (o) {
        var was = o.material, d = o.customDepthMaterial || (SHADOW_SIDE[was.side] === T.DoubleSide ? fallDepthD : fallDepthB);
        if (o.customDepthMaterial) d.side = SHADOW_SIDE[was.side];
        o.material = d; return was;
      });
      renderer.render(scene, csmVehCam);
      casters.forEach(function (o, i) { o.material = mats[i]; });
    }
    renderer.autoClear = ac; scene.background = bg; scene.overrideMaterial = ov; renderer.shadowMap.autoUpdate = sa; renderer.shadowMap.needsUpdate = sn; renderer.setRenderTarget(rt0);
  }
  function placeSunFit(csm) {
    var a = mapData.arena;
    shO.set((a[0] + a[2]) / 2, 0, -(a[1] + a[3]) / 2);
    sun.target.position.copy(shO); sun.position.copy(shO).addScaledVector(SUN_DIR, 1500);
    for (var k = 1; k < 3; k++) csmSuns[k].position.copy(sun.position);
    shCam.position.copy(sun.position); shCam.lookAt(shO); shCam.updateMatrixWorld();
    camera.updateMatrixWorld();
    // the view depth that holds ground: [dmin, dmax], shadows to dmin + CSM.far (csm) or SHADOW_CAP along the view
    var n = slicePoints(camera.near, 4000, tiles50 ? [tiles50.gLo - 2, tiles50.gHi + 35] : [-1e4, 1e4]), dmin = 1e9, dmax = 0;
    var fw = fT1.set(0, 0, -1).transformDirection(camera.matrixWorld);
    for (k = 0; k < n; k++) { var dd = fT2.copy(fP[k]).sub(camera.position).dot(fw); dmin = Math.min(dmin, dd); dmax = Math.max(dmax, dd); }
    if (!n) { dmin = camera.near; dmax = 100; }
    dmin = Math.max(camera.near, dmin);
    var reach = csm ? CSM.far : SHADOW_CAP * 1.3, dEnd = Math.min(dmax, dmin + reach), capped = dmax > dEnd + 1;
    var fadeA = capped ? dEnd * (1 - CSM.fadeK) : 1e6, fadeB = capped ? dEnd : 1e6 + 1;
    var nc = csm ? CSM.n : 1, ds = [dmin];
    // splits: the near cascade ends at a depth set by the nearest ground alone (dmin + 90 m, at least 1.6 dmin), so its
    // texel size and blur near the camera do not change when the horizon enters the view; the middle one at 20 % of the rest
    if (nc === 3) { var d1 = Math.min(dEnd, Math.max(dmin * 1.6, dmin + (SH_Q[SHQ].nearD || 90))); ds.push(d1, d1 + (dEnd - d1) * 0.2); }
    ds.push(dEnd); CSM.d = ds;
    var timeMoved = t !== shT; shT = t;
    var all = renderer.shadowMap.needsUpdate; CSM.frame++;
    for (var c = 0; c < nc; c++) {
      var L = csmSuns[c], cam2 = L.shadow.camera, size = L.shadow.mapSize.x;
      var m = slicePoints(ds[c], ds[c + 1] * (c < nc - 1 ? 1.08 : 1), null);
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (k = 0; k < m; k++) { var p = fT2.copy(fP[k]).applyMatrix4(shCam.matrixWorldInverse); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      // round 6, sharp: the boxes are squares around the point the camera turns about, their sides set by the camera's
      // distance to it alone (2, 8, 32 x; the far one at least 2400 m) - a shadow's detail follows the zoom, never the tilt.
      // (A box fitted to a slice of the view grows when the tilt brings more ground into that slice: the same shadow coarsened.)
      var radial = csm && !!SH_Q[SHQ].detail;
      if (!radial && (!m || ds[c + 1] - ds[c] < 0.5)) {
        // no ground in this slice: its box goes far off the map, so no point selects its (stale) map
        if (CSM.keys[c] !== 'empty') { CSM.keys[c] = 'empty'; cam2.left = 1e5; cam2.right = 1e5 + 10; cam2.bottom = 1e5; cam2.top = 1e5 + 10; cam2.updateProjectionMatrix(); if (csm) L.shadow.needsUpdate = true; }
        CSM.info[c] = { d0: +ds[c].toFixed(1), d1: +ds[c + 1].toFixed(1), empty: true }; continue;
      }
      var minS = csm ? CSM.minSide[c] * (SH_Q[SHQ].minK || 1) : 60, need = Math.max((x1 - x0) * 1.2, (y1 - y0) * 1.2), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      if (radial) { var tp = fT2.set(cam.tx, cam.ty, -cam.tz).applyMatrix4(shCam.matrixWorldInverse); mx = tp.x; my = tp.y; need = Math.min([2, 8, 32][c] * cam.dist, 2100); minS = [60, 240, 2400][c];  // no box larger than the map needs
        // 23.11 (outputs/stutter-audit-2026-11-23.md, candidate 3): the middle and far boxes' need in the box side's own 2^(1/4)
        // steps, so a wheel glide does not refit them on every frame of it
        if (c > 0) need = Math.min(2100, 60 * Math.pow(2, Math.ceil(Math.log2(need / 60) * 4) / 4)); }
      // the middle box's slack 30 % (was 15 %: a refit and a full redraw every ~22 m of the orbit centre's travel)
      var slackK = radial && c === 1 ? 1.3 : 1.15;
      var sunKey = SUN_DIR.x + ',' + SUN_DIR.y + ',' + SUN_DIR.z + ',' + size, S = cam2.right - cam2.left, tex = S / size;
      // stable boxes (hysteresis): the box stays while the ground it must cover (+20 %) fits inside it and it is not more
      // than twice too large; a new one has 25 % slack, its side in 2^(1/4) steps, its centre on whole texels
      var fits = CSM.keys[c] && CSM.keys[c] !== 'empty' && CSM.sunKeys[c] === sunKey && mx - need / 2 >= cam2.left && mx + need / 2 <= cam2.right &&
        my - need / 2 >= cam2.bottom && my + need / 2 <= cam2.top && S <= 2.2 * Math.max(minS, need * slackK);
      var redraw = false;
      if (!fits) {
        var ext = Math.max(minS, need * slackK); S = 60 * Math.pow(2, Math.ceil(Math.log2(ext / 60) * 4) / 4); tex = S / size;
        var cx = Math.round(mx / tex) * tex, cy = Math.round(my / tex) * tex;
        CSM.keys[c] = S.toFixed(2) + ',' + cx.toFixed(2) + ',' + cy.toFixed(2); CSM.sunKeys[c] = sunKey; redraw = true;
        cam2.left = cx - S / 2; cam2.right = cx + S / 2; cam2.bottom = cy - S / 2; cam2.top = cy + S / 2; cam2.near = 1; cam2.far = 3000; cam2.updateProjectionMatrix();
        L.shadow.bias = csm ? -0.00006 : -0.0003; L.shadow.normalBias = csm ? Math.max(0.06, 0.45 * tex) : Math.max(0.4, 1.2 * tex);  // soft: ~0.1 m toward the sun (was 0.3 m: a vehicle's shadow began under the hull, a track's width in)
        // round 5e: soft's receiver offsets were 0.0003 depth (0.9 m toward the sun) + 0.4-0.47 m along the normal - more than
        // the gap between the ground and a low caster's far faces as the near cascade sees them (its map holds the vehicles:
        // measured): vehicles, bushes, fences cast nothing near the camera. Offsets 0 brought them back (seen); now 0.3 m + 0.6 texel
      }
      // 23.11: plants whose casters changed (a split, a fall) redraw only the cascades whose own part of the ground holds them
      if (csm && plantRegion && regionIn(plantRegion, cam2, c ? csmSuns[c - 1].shadow.camera : null, c > 0 && CSM.keys[c - 1] !== 'empty')) CSM.dirty[c] = true;
      if (all || CSM.dirty[c]) redraw = true;
      if (!csm) { if (timeMoved || redraw) { renderer.shadowMap.needsUpdate = true; CSM.dirty[c] = false; if (redraw) CSM.redraws[c]++; } }
      else {
        // the static casters are drawn into a cached copy only when the box or a static caster changed; the vehicles
        // are drawn over a copy of it whenever the battle time moved and a vehicle is (or was) in the box
        var veh = false;
        if (timeMoved || redraw) for (var v = 0; v < vehicles.length; v++) {
          var r = vehicles[v]; if (!r.visible || !r.group.visible) continue;
          var q = r.group.getWorldPosition(csmVehPt).applyMatrix4(shCam.matrixWorldInverse);  // world: the root mirrors z (round 5e)
          if (q.x > cam2.left - 12 && q.x < cam2.right + 12 && q.y > cam2.bottom - 12 && q.y < cam2.top + 12) { veh = true; break; }
        }
        if (!veh && (timeMoved || redraw)) for (var fi2 = 0; fi2 < fallCasters.length; fi2++) {
          var fq = fT2.copy(fallCasters[fi2].at).applyMatrix4(shCam.matrixWorldInverse);
          if (fq.x > cam2.left - 40 && fq.x < cam2.right + 40 && fq.y > cam2.bottom - 40 && fq.y < cam2.top + 40) { veh = true; break; }
        }
        var cached = csmCached(c), whole = c < 2 && !cached && (redraw || (timeMoved && (veh || CSM.hadVeh[c])));
        if (whole) { csmStatic(c, true); CSM.dirty[c] = false; CSM.redraws[c]++; }
        else if (redraw) { csmStatic(c); CSM.dirty[c] = false; CSM.redraws[c]++; }
        // the far cascade (selected only beyond the middle one's box) holds the static casters alone: no cache, no vehicles
        if (cached && (redraw || (timeMoved && (veh || CSM.hadVeh[c])))) { csmVehicles(c); CSM.overlays[c]++; }
        if (timeMoved || redraw) CSM.hadVeh[c] = veh;
        L.shadow.needsUpdate = false;
      }
      CSM.info[c] = { d0: +ds[c].toFixed(1), d1: +ds[c + 1].toFixed(1), side: +S.toFixed(1), texel: +tex.toFixed(3) };
    }
    if (csm) { sun.shadow.radius = fadeA; csmSuns[1].shadow.radius = fadeB; renderer.shadowMap.needsUpdate = false; }  // consumed here: three.js's pass draws no cascade
    plantRegion = null;
    CSM.fade = [fadeA, fadeB]; CSM.depth = [dmin, dmax];
  }
  function placeSunR5b() {
    // round 5b exactly: the light looks from a fixed point (the arena centre + 1500 m toward the sun): its view only turns with the sun
    var a = mapData.arena, c = sun.shadow.camera;
    shO.set((a[0] + a[2]) / 2, 0, -(a[1] + a[3]) / 2);
    sun.target.position.copy(shO); sun.position.copy(shO).addScaledVector(SUN_DIR, 1500);
    shCam.position.copy(sun.position); shCam.lookAt(shO); shCam.updateMatrixWorld();
    // the ground the camera sees: the 4 corner rays on the plane at the target's height, each at most SHADOW_CAP m away
    // along the ground (rays above the horizon: SHADOW_CAP along their direction), and the point under the camera
    camera.updateMatrixWorld(); shC.copy(camera.position);
    var yG = cam.ty, n = 0;
    function addPt(x, z) { for (var h = 0; h < 2; h++) { (shPts[n] || (shPts[n] = new T.Vector3())).set(x, yG + (h ? 45 : -30), z).applyMatrix4(shCam.matrixWorldInverse); n++; } }
    addPt(shC.x, shC.z);
    for (var k = 0; k < 4; k++) {
      shD.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, 1).unproject(camera).sub(shC).normalize();
      var hx = shD.x, hz = shD.z, hl = Math.hypot(hx, hz) || 1e-6, s = shD.y < -1e-4 ? (yG - shC.y) / shD.y : Infinity;
      if (s * hl > SHADOW_CAP || s < 0) s = SHADOW_CAP / hl;
      addPt(shC.x + hx * s, shC.z + hz * s);
    }
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (k = 0; k < n; k++) { var p = shPts[k]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    // a square box, its side in steps of 2^(1/4) and its centre on whole texels (no shimmer while the camera moves),
    // 10 % larger than the footprint so the edge fade falls outside the view except at the cap
    var ext = Math.max(60, x1 - x0, y1 - y0) * 1.1, S = 60 * Math.pow(2, Math.ceil(Math.log2(ext / 60) * 4) / 4);
    var tex = S / sun.shadow.mapSize.x, cx = Math.round((x0 + x1) / 2 / tex) * tex, cy = Math.round((y0 + y1) / 2 / tex) * tex;
    var key = S.toFixed(2) + ',' + cx.toFixed(2) + ',' + cy.toFixed(2) + ',' + SUN_DIR.x + ',' + SUN_DIR.y + ',' + SUN_DIR.z + ',' + sun.shadow.mapSize.x;
    if (key !== shKey) {
      shKey = key;
      c.left = cx - S / 2; c.right = cx + S / 2; c.bottom = cy - S / 2; c.top = cy + S / 2; c.near = 1; c.far = 3000; c.updateProjectionMatrix();
      sun.shadow.bias = -0.0003; sun.shadow.normalBias = Math.max(0.4, 1.2 * tex);
      renderer.shadowMap.needsUpdate = true;
    }
    if (t !== shT) { shT = t; renderer.shadowMap.needsUpdate = true; }  // vehicles, tracers, falling trees
  }
  function placeSunOld() {
    // round 5: the shadow box follows the camera target; its size follows the view distance (sharper close up)
    var tx = cam.tx, ty = cam.ty, tz = -cam.tz;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 2400; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
    var half = Math.max(40, Math.min(720, cam.dist * 1.1));
    if (Math.abs(half - shadowHalf) > shadowHalf * 0.05) {
      shadowHalf = half; var c = sun.shadow.camera;
      c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.updateProjectionMatrix();
    }
    // snap the box centre to shadow texels: no shimmer while the camera moves
    var step = 2 * shadowHalf / sun.shadow.mapSize.x;
    tx = Math.round(tx / step) * step; tz = Math.round(tz / step) * step;
    sun.target.position.set(tx, ty, tz);
    sun.position.set(tx + SUN_DIR.x * 1000, ty + SUN_DIR.y * 1000, tz + SUN_DIR.z * 1000);
  }

  // ------------------------------------------------------------------ BC1 (DXT1) textures: the client's own compressed blocks
  // levels [{w, h, bc1 base64}]. Uploaded as they are where WEBGL_compressed_texture_s3tc exists (ANGLE D3D11: the
  // game's CEF and desktop Chrome); otherwise decoded here to RGBA. Stored as sRGB values in a linear texture: the
  // shaders that sample them decode (pow 2.2), see SRGB_DECODE.
  var s3tc = renderer.extensions.has('WEBGL_compressed_texture_s3tc');
  function bc1Decode(src, w, h) {
    var out = new Uint8Array(w * h * 4), bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2), p = 0, pal = new Uint8Array(16);
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++, p += 8) {
      var c0 = src[p] | src[p + 1] << 8, c1 = src[p + 2] | src[p + 3] << 8;
      [c0, c1].forEach(function (c, k) { pal[k * 4] = (c >> 11) * 255 / 31; pal[k * 4 + 1] = (c >> 5 & 63) * 255 / 63; pal[k * 4 + 2] = (c & 31) * 255 / 31; pal[k * 4 + 3] = 255; });
      for (var j = 0; j < 3; j++) {
        pal[8 + j] = c0 > c1 ? (2 * pal[j] + pal[4 + j]) / 3 : (pal[j] + pal[4 + j]) / 2;
        pal[12 + j] = c0 > c1 ? (pal[j] + 2 * pal[4 + j]) / 3 : 0;
      }
      pal[11] = 255; pal[15] = c0 > c1 ? 255 : 0;
      var bits = (src[p + 4] | src[p + 5] << 8 | src[p + 6] << 16 | src[p + 7] << 24) >>> 0;
      for (var t = 0; t < 16; t++) {
        var x = bx * 4 + (t & 3), y = by * 4 + (t >> 2), ix = (bits >>> (2 * t)) & 3;
        if (x >= w || y >= h) continue;
        var o = (y * w + x) * 4; out[o] = pal[ix * 4]; out[o + 1] = pal[ix * 4 + 1]; out[o + 2] = pal[ix * 4 + 2]; out[o + 3] = pal[ix * 4 + 3];
      }
    }
    return out;
  }
  function bc1Texture(levels, repeat, alpha) {   // alpha (22.12): BC1's transparent texels kept (the object atlas' cut-out)
    if (!repeat && levels.__tex) return levels.__tex;  // round 8: the JS path's first ground and its colour map are one texture
    var most = renderer.capabilities.maxTextureSize, whole = levels;   // a card that takes no 4096 px: from the first level it takes (22.12)
    levels = levels.filter(function (l, i) { return i === whole.length - 1 || Math.max(l.w, l.h) <= most; });
    var mips = levels.map(function (l) { return { data: u8(l.bc1), width: l.w, height: l.h }; }), tex;
    if (s3tc) tex = new T.CompressedTexture(mips, levels[0].w, levels[0].h, alpha ? T.RGBA_S3TC_DXT1_Format : T.RGB_S3TC_DXT1_Format);
    else {
      tex = new T.DataTexture(bc1Decode(mips[0].data, mips[0].width, mips[0].height), levels[0].w, levels[0].h, T.RGBAFormat);
      tex.mipmaps = mips.map(function (m) { return { data: bc1Decode(m.data, m.width, m.height), width: m.width, height: m.height }; });
    }
    tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter; tex.generateMipmaps = false;
    tex.colorSpace = T.NoColorSpace; tex.flipY = false;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.needsUpdate = true;
    if (!repeat) Object.defineProperty(whole, '__tex', { value: tex, configurable: true });
    return tex;
  }

  // ------------------------------------------------------------------ helpers
  var info = { terrainTris: 0, objectTris: 0, objectInstances: 0, treeTris: 0, treeInstances: 0 };
  function noiseTexture() {
    // tileable value noise, 3 octaves: the ground's "simple texture" (not the game's)
    var N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    var ctx = c.getContext('2d'), img = ctx.createImageData(N, N), seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    var acc = new Float32Array(N * N);
    [[8, 0.5], [32, 0.3], [128, 0.2]].forEach(function (o) {
      var g = o[0], w = o[1], grid = new Float32Array(g * g);
      for (var i = 0; i < g * g; i++) grid[i] = rnd();
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
        var fx = x / N * g, fy = y / N * g, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
        u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        var a = grid[(y0 % g) * g + x0 % g], b = grid[(y0 % g) * g + (x0 + 1) % g], cc = grid[((y0 + 1) % g) * g + x0 % g], d = grid[((y0 + 1) % g) * g + (x0 + 1) % g];
        acc[y * N + x] += w * ((a * (1 - u) + b * u) * (1 - v) + (cc * (1 - u) + d * u) * v);
      }
    });
    for (var k = 0; k < N * N; k++) { var q = Math.round(acc[k] * 255); img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = q; img.data[k * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.NoColorSpace;
    return t;
  }

  // ------------------------------------------------------------------ relief light (round 5): how strongly the relief
  // shows, shared by every ground mode. uRelief: exponent on the per-vertex hollow/ridge shade (1 = rounds 3-4);
  // uReliefK: exponent on the sun's slope term n.L / n.L of flat ground (0 = only the lighting itself).
  var RELIEF = { off: [0, 0], game: [1, 0], strong: [2.6, 1.6] };
  var reliefU = { uRelief: { value: 1 }, uReliefK: { value: 0 }, uSunObj: { value: new T.Vector3(0, 1, 0) } };
  // round 5c: the baked light map (light5c.py: relief shade at 3 radii from the client's 1.5625 m heights, soft contact
  // shade around plants and objects; texture value = light / 2) times the live sun-facing slope term, both to the power
  // uLightK (the strength slider); uLightK 0 = off. While it is on the relief switch's own terms are off (no double shade).
  var lightU = { uLight: { value: null }, uLightBox: { value: new T.Vector4(0, 0, 1, 1) }, uLightK: { value: 0 }, uLightSlope: { value: 4 } };
  // the slope term: log(n.L / n.L flat) x uLightSlope, compressed to +-0.4 (tanh): gentle slopes of a few degrees show
  // about 4x stronger than the sun alone shows them, steep ones never go darker than x0.67 at strength 1
  // round 5d: the vehicles' halo on the ground. Per vehicle in view (up to HALO_N): uHvP = (x, z, cos yaw, sin yaw) of its
  // hull box centre (game coordinates), uHvS = (half width, half length, alive, cut-off radius^2), uHvC = its drawn colour
  // (linear). The distance to the hull's rounded box (an oval along the hull) gives (a) a soft darkening within ~1.4 m
  // (the sky it hides) and (b) a tint of its colour within ~3.5 m, strong on the side facing the sun, faint on the far
  // side (sunlight bounced off the hull); dead vehicles darken only. uHalo = (count, strength, sun x, sun z).
  var skirtMat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); skirtMat.shadowSide = T.DoubleSide;
  var HALO_N = 32, haloU = { uHalo: { value: new T.Vector4(0, 0, 1, 0) }, uHvP: { value: [] }, uHvS: { value: [] }, uHvC: { value: [] }, uHvK: { value: [] }, uHaloT: { value: new T.Vector3(1, 0, 0.6) } };
  for (var hk = 0; hk < HALO_N; hk++) { haloU.uHvP.value.push(new T.Vector4()); haloU.uHvS.value.push(new T.Vector4()); haloU.uHvC.value.push(new T.Vector3()); haloU.uHvK.value.push(new T.Vector2()); }
  var HALO_FRAG = [
    // sun side: round 5d's bounce exactly (the hull's colour added as light, the user's preferred look);
    // shaded side: a dark tone of the hull's colour - the ground's hue moved toward it at the ground's own brightness
    ' if (uHalo.y > 0.0) { float hOcc = 1.0; vec3 hB = vec3(0.0), hT = vec3(0.0); float hW = 0.0, hL = 0.0; int hN = int(uHalo.x + 0.5);',
    '  for (int i = 0; i < ' + HALO_N + '; i++) { if (i >= hN) break;',
    '   vec4 A = uHvP[i], S = uHvS[i]; vec2 d = vLPos - A.xy; if (dot(d, d) > S.w) continue;',
    '   vec2 q = vec2(d.x * A.z - d.y * A.w, d.x * A.w + d.y * A.z);',
    '   float rr = 0.8 * min(S.x, S.y); vec2 e = abs(q) - (S.xy - rr), eo = max(e, 0.0);',
    '   float sd = length(eo) + min(max(e.x, e.y), 0.0) - rr;',
    '   vec2 nl = length(eo) > 1e-4 ? normalize(sign(q) * eo) : normalize(q + 1e-4);',
    '   vec2 n = vec2(nl.x * A.z + nl.y * A.w, -nl.x * A.w + nl.y * A.z);',
    '   vec2 e2 = abs(q) - (uHvK[i] - 0.12); float sdR = length(max(e2, 0.0)) + min(max(e2.x, e2.y), 0.0) - 0.12; float rch = max(uHaloT.z, 0.05) * mix(0.3, 1.0, smoothstep(0.35, -0.45, dot(n, uHalo.zw))); float a = 1.0 - clamp((sdR + 0.25) / (rch + 0.25), 0.0, 1.0); hOcc *= 1.0 - 0.45 * a * a;',
    '   float sf = dot(n, uHalo.zw); float b = 1.0 - clamp(sd / 3.5, 0.0, 1.0); float bw = b * b * S.z;',
    '   float ob = smoothstep(-0.25, 0.05, sdR); hB += uHvC[i] * (bw * ob * (0.1 + 0.9 * max(sf, 0.0)));',
    '   float ws = bw * 0.5 * smoothstep(0.7, -0.3, sf); hT += uHvC[i] * ws; hW += ws;',
    // brightness gradient across the halo: a little lighter toward the sun, darker on the far side (uHaloT.y)
    '   float gs = clamp(dot(d, uHalo.zw) / (max(S.x, S.y) + 3.5), -1.0, 1.0); hL += bw * 0.2 * gs * (gs > 0.0 ? ob : 1.0);',
    '  }',
    '  vec3 hc = diffuseColor.rgb; const vec3 LW = vec3(0.2126, 0.7152, 0.0722);',
    '  if (hW > 1e-4) { vec3 tn = hT / hW; vec3 tc = min(tn * (dot(hc, LW) / max(dot(tn, LW), 1e-3)), vec3(1.0));',
    '   hc = mix(hc, tc, clamp(0.45 * uHalo.y * min(hW, 1.0), 0.0, 0.8)); }',
    '  hc *= 1.0 + uHaloT.y * clamp(hL, -0.25, 0.22);',
    '  diffuseColor.rgb = hc * pow(hOcc, uHaloT.x) * (1.0 + 1.3 * uHalo.y * hB); }'].join('\n');
  var RELIEF_DECL = 'uniform float uRelief;\nuniform float uReliefK;\nuniform vec3 uSunObj;\nvarying vec3 vONrm;\n' +
    'uniform sampler2D uLight;\nuniform vec4 uLightBox;\nuniform float uLightK;\nuniform float uLightSlope;\nvarying vec2 vLPos;\n' +
    'uniform vec4 uHalo;\nuniform vec3 uHaloT;\nuniform vec4 uHvP[' + HALO_N + '];\nuniform vec4 uHvS[' + HALO_N + '];\nuniform vec3 uHvC[' + HALO_N + '];\nuniform vec2 uHvK[' + HALO_N + '];\n';
  var RELIEF_FRAG = [
    '#if defined( USE_COLOR )',
    ' diffuseColor.rgb *= pow(vColor, vec3(uRelief));',
    '#endif',
    ' { float rr = max(dot(normalize(vONrm), uSunObj), 0.0) / max(uSunObj.y, 0.2);',
    '   diffuseColor.rgb *= pow(clamp(rr, 0.35, 2.0), uReliefK);',
    '   if (uLightK > 0.0) { float lm = texture2D(uLight, (vLPos - uLightBox.xy) / uLightBox.zw).r * 2.0;',
    '     diffuseColor.rgb *= pow(max(lm, 0.05), uLightK) * exp(uLightK * 0.4 * tanh(uLightSlope * log(clamp(rr, 0.35, 2.0)) / 0.4)); } }',
    HALO_FRAG].join('\n');
  var reliefKey = 'game';
  function setRelief(k) {
    reliefKey = RELIEF[k] ? k : 'game';
    var r = lightU.uLightK.value > 0 ? [0, 0] : RELIEF[reliefKey]; reliefU.uRelief.value = r[0]; reliefU.uReliefK.value = r[1];
    $('sel-relief').value = reliefKey; $('sel-relief').disabled = lightU.uLightK.value > 0;
  }
  // the light switch (round 5c): on at strength k (the slider), off = the relief switch as before
  var lightOk = false, lightInfo = null;
  function setLight(on, k) {
    if (k != null) $('rng-light').value = k;
    on = on && lightOk; $('sw-light').checked = on;
    var v = +$('rng-light').value; lightU.uLightK.value = on ? Math.max(1e-3, v) : 0;
    $('light-v').textContent = v.toFixed(2); setRelief(reliefKey);
  }
  function buildLight() {
    var d = store['light5c:' + MAP];
    if (!d) { $('sw-light').disabled = true; $('sw-light').parentNode.title += '\n(not available: data/' + MAP + '.light5c.js missing)'; return; }
    // one channel on the GPU (R8 + mips): the PNG is decoded once into its grey values; light 1 until it has decoded
    var one = new T.DataTexture(new Uint8Array([128]), 1, 1, T.RedFormat, T.UnsignedByteType); one.needsUpdate = true;
    lightU.uLight.value = one; lightU.uLightBox.value.set(d.x0, d.z0, d.w * d.px, d.h * d.px); lightOk = true;
    lightInfo = { w: d.w, h: d.h, px: d.px, dataBytes: d.r8 ? d.r8.length : b64Bytes(d.png), gpuBytes: Math.round(d.w * d.h * 4 / 3) };
    function lightTex(r) {
      var tex = new T.DataTexture(r, d.w, d.h, T.RedFormat, T.UnsignedByteType);
      tex.flipY = false; tex.colorSpace = T.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.unpackAlignment = 1; tex.needsUpdate = true;
      return tex;
    }
    if (d.r8) { lightU.uLight.value = lightTex(d.r8); lightInfo.decodeMs = 0; return; }  // round 8: the JS builder's grey values as they are (no PNG)
    var im = new Image(); im.src = 'data:image/png;base64,' + d.png;
    im.decode().then(function () {
      var cv = document.createElement('canvas'); cv.width = d.w; cv.height = d.h;
      var cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
      var px = cx.getImageData(0, 0, d.w, d.h).data, r = new Uint8Array(d.w * d.h);
      for (var i = 0; i < r.length; i++) r[i] = px[i * 4];
      lightU.uLight.value = lightTex(r); lightInfo.decodeMs = Math.round(performance.now() - t0l);
    });
    var t0l = performance.now();
  }

  // ------------------------------------------------------------------ round-5 ground: the game's own pictures per pixel
  // data/<map>.ground5.js (ground5.py), loaded when one of these modes is first chosen:
  //  g5full   the space's global colour map (global_am.dds; fitted to the minimap where that is a rendered top view)
  //           x the detail of the blended layer textures (<layer>_fwd.dds at their own tiling, height-blended)
  //  g5global the global colour map alone (one texture read)
  //  g5layers the layer textures alone, each tinted to the round-4 layer colour of the map's default
  var G5_MODES = { g5full: { G5_GLOBAL: '', G5_DETAIL: '' }, g5global: { G5_GLOBAL: '' }, g5layers: { G5_DETAIL: '' } };
  var g5 = null, g5State = 'absent', g5Mats = {}, terrainMeshes = [];
  function b64Bytes(s) { return s ? (typeof s === 'string' ? Math.floor(s.length * 3 / 4) : s.byteLength) : 0; }
  async function gunzip(b64) {
    var ds = new DecompressionStream('gzip'), blob = new Blob([new Uint8Array(bytes(b64))]);
    return new Uint8Array(await new Response(blob.stream().pipeThrough(ds)).arrayBuffer());
  }
  // DXT5 -> RGBA (only without the S3TC extension)
  function dxt5Decode(src, w, h) {
    var out = new Uint8Array(w * h * 4), bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2), p = 0, pal = new Float32Array(12), al = new Float32Array(8);
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++, p += 16) {
      var a0 = src[p], a1 = src[p + 1]; al[0] = a0; al[1] = a1;
      for (var i = 1; i < 7; i++) al[1 + i] = a0 > a1 ? ((7 - i) * a0 + i * a1) / 7 : (i < 5 ? ((5 - i) * a0 + i * a1) / 5 : (i === 5 ? 0 : 255));
      var c0 = src[p + 8] | src[p + 9] << 8, c1 = src[p + 10] | src[p + 11] << 8;
      pal[0] = (c0 >> 11) * 255 / 31; pal[1] = (c0 >> 5 & 63) * 255 / 63; pal[2] = (c0 & 31) * 255 / 31;
      pal[3] = (c1 >> 11) * 255 / 31; pal[4] = (c1 >> 5 & 63) * 255 / 63; pal[5] = (c1 & 31) * 255 / 31;
      for (var j = 0; j < 3; j++) { pal[6 + j] = (2 * pal[j] + pal[3 + j]) / 3; pal[9 + j] = (pal[j] + 2 * pal[3 + j]) / 3; }
      var bits = (src[p + 12] | src[p + 13] << 8 | src[p + 14] << 16 | src[p + 15] << 24) >>> 0;
      var abl = src[p + 2] | src[p + 3] << 8 | src[p + 4] << 16, abh = src[p + 5] | src[p + 6] << 8 | src[p + 7] << 16;
      for (var t = 0; t < 16; t++) {
        var x = bx * 4 + (t & 3), y = by * 4 + (t >> 2); if (x >= w || y >= h) continue;
        var ci = (bits >>> (2 * t)) & 3, ai = t < 8 ? (abl >> (3 * t)) & 7 : (abh >> (3 * (t - 8))) & 7, o = (y * w + x) * 4;
        out[o] = pal[ci * 3]; out[o + 1] = pal[ci * 3 + 1]; out[o + 2] = pal[ci * 3 + 2]; out[o + 3] = al[ai];
      }
    }
    return out;
  }
  var g5Info = { bytesLoaded: 0, gpuBytes: 0, loadMs: null };
  function ensureG5(key) {
    var pre = store['ground5:' + MAP], layersNeeded = key !== 'g5global';
    // round 8: the JS map builder's colour map alone serves «game colour map»; a layer mode loads the prebuilt layers then
    if (g5State === 'built' && layersNeeded && g5 && !g5.data.layers) g5State = 'absent';
    if (g5State !== 'absent') return g5State === 'built' ? Promise.resolve() : g5State;
    var t0 = performance.now();
    var src = pre && pre.jsOnly && !layersNeeded ? Promise.resolve() : load('data/' + MAP + '.ground5.js').then(function () {
      if (pre && pre.jsOnly) { var o = store['ground5:' + MAP]; o.glob = pre.glob; o.jsGlob = true; }
    });
    g5State = src.then(async function () {
      var d = store['ground5:' + MAP], L = d.layers, B = d.blend, G = d.glob, gpu = 0, loaded = 0;
      if (!L) {  // round 8: no layer data (the JS path): 1-texel stand-ins, never sampled by «game colour map»
        var z4 = new Uint8Array(4);
        B = { idx: z4, wgt: z4, w: 1, h: 1, x0: 0, z0: 0, px: 1, wmax: 63 };
        L = { levels: [{ dxt5: new Uint8Array(16), w: 4, h: 4 }], size: 4, n: 1, proj: new Float32Array(8), chunks: { ncx: 1, ncz: 1, cx0: 0, cz0: 0 }, mean: [], target: [], blendHeight: 0.3, stub: true };
      }
      var tGlob = bc1Texture(G.bc1);
      G.bc1.forEach(function (l) { var n = b64Bytes(l.bc1); gpu += n; loaded += n; });
      var idx = L.stub ? B.idx : await gunzip(B.idx), wgt = L.stub ? B.wgt : await gunzip(B.wgt);
      loaded += b64Bytes(B.idx) + b64Bytes(B.wgt); gpu += idx.length + wgt.length;
      function dataTex(arr) {
        var t = new T.DataTexture(arr, B.w, B.h, T.RGBAFormat, T.UnsignedByteType);
        t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = T.NoColorSpace; t.needsUpdate = true; return t;
      }
      var tIdx = dataTex(idx), tWgt = dataTex(wgt), tLay;
      var mips = L.levels.map(function (l) { var u = u8(l.dxt5); loaded += u.length; gpu += u.length; return { data: u, width: l.w, height: l.h }; });
      if (s3tc && !L.stub) tLay = new T.CompressedArrayTexture(mips, L.size, L.size, L.n, T.RGBA_S3TC_DXT5_Format);
      else {
        var per = mips[0].data.length / L.n, rgba = new Uint8Array(L.size * L.size * 4 * L.n);
        for (var k = 0; k < L.n; k++) rgba.set(dxt5Decode(mips[0].data.subarray(k * per, (k + 1) * per), L.size, L.size), k * L.size * L.size * 4);
        tLay = new T.DataArrayTexture(rgba, L.size, L.size, L.n); tLay.generateMipmaps = true; gpu += rgba.length / 3;
      }
      tLay.wrapS = tLay.wrapT = T.RepeatWrapping; tLay.minFilter = T.LinearMipmapLinearFilter; tLay.magFilter = T.LinearFilter;
      tLay.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tLay.colorSpace = T.NoColorSpace; tLay.needsUpdate = true;
      var P = f32(L.proj); loaded += P.length * 4; gpu += P.length * 4;
      var tProj = new T.DataTexture(P, L.n * 2, L.chunks.ncx * L.chunks.ncz, T.RGBAFormat, T.FloatType);
      tProj.minFilter = tProj.magFilter = T.NearestFilter; tProj.generateMipmaps = false; tProj.needsUpdate = true;
      var fit = params.gcol === 'raw' ? null : G.fit, F = fit || [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
      var mean = [], tint = [];
      for (k = 0; k < 16; k++) {
        var m = L.mean[k] || [0.5, 0.5, 0.5, 0.5], tg = L.target[k] || m;
        mean.push(new T.Vector4(m[0], m[1], m[2], m[3]));
        tint.push(new T.Vector3(tg[0] / Math.max(1e-3, m[0]), tg[1] / Math.max(1e-3, m[1]), tg[2] / Math.max(1e-3, m[2])));
      }
      var ar = mapData.arena;
      g5 = { data: d, u: {
        uGlob: { value: tGlob }, uGlobBox: { value: new T.Vector4(G.x0, G.z0, G.w * G.px, G.h * (G.pz || G.px)) },
        uFitR: { value: new T.Vector3(F[0], F[1], F[2]) }, uFitG: { value: new T.Vector3(F[3], F[4], F[5]) },
        uFitB: { value: new T.Vector3(F[6], F[7], F[8]) }, uFitC: { value: new T.Vector3(F[9], F[10], F[11]) },
        uIdx: { value: tIdx }, uWgt: { value: tWgt }, uWBox: { value: new T.Vector4(B.x0, B.z0, B.px, 255 / B.wmax) },
        uWSize: { value: new T.Vector2(B.w, B.h) }, uLay: { value: tLay }, uProj: { value: tProj },
        uChunk: { value: new T.Vector4(L.chunks.cx0, L.chunks.cz0, L.chunks.ncx, L.chunks.ncz) },
        uMean: { value: mean }, uTint: { value: tint }, uHB: { value: L.blendHeight }, uFade: { value: new T.Vector4(60, 250, 0.35, 700) },
        uArena: { value: new T.Vector4(ar[0], ar[1], ar[2], ar[3]) }, uOutside: groundUniforms.uOutside } };
      g5Info.bytesLoaded = loaded; g5Info.gpuBytes = gpu; g5Info.loadMs = Math.round(performance.now() - t0);
      g5State = 'built';
    });
    return g5State;
  }
  // 22.12: THE GROUND DECALS (puddles, ruts, paving, leaves; mapbuild9.js groundDecals): laid on the ground in its own shader, by the
  // boxes listed for the DECAL_CELL m cell a point lies in, from the topmost down until nothing shows through. The derivatives are
  // the ground's own, taken before the loop, so the pictures' levels hold across the boxes' edges. A decal whose picture has come down
  // to a few pixels fades (ours: the game's record names no distance)
  var DECAL_DECL = '#ifdef GROUND_DECALS\nprecision highp sampler2DArray;\nuniform highp sampler2D uDecalData;\nuniform sampler2DArray uDecalTex;\nuniform vec4 uDecalBox;\nuniform ivec3 uDecalGrid;\n' +
    'vec4 decalAt(int i) { return texelFetch(uDecalData, ivec2(i % uDecalGrid.z, i / uDecalGrid.z), 0); }\n#endif\n';
  function decalFrag(place) { return [   // place: the point of the ground, game axes
    '#ifdef GROUND_DECALS',
    ' { vec3 dp = ' + place + ', ddx = dFdx(dp), ddy = dFdy(dp);',
    '   ivec2 dc = ivec2(floor((dp.xz - uDecalBox.xy) / uDecalBox.z));',
    '   if (uDecalBox.w > 0.5 && dc.x >= 0 && dc.y >= 0 && dc.x < uDecalGrid.x && dc.y < uDecalGrid.y && max(length(ddx), length(ddy)) < 3.0) {',
    '     vec4 cell = decalAt(dc.y * uDecalGrid.x + dc.x), four = vec4(0.0); vec3 laid = vec3(0.0); float left = 1.0;',
    '     for (int k = 0, n = int(cell.y); k < n && left > 0.02; k++) {',
    '       if ((k & 3) == 0) four = decalAt(int(cell.x) + (k >> 2));',
    '       int at = int(four[k & 3]);',
    '       vec4 r0 = decalAt(at), r1 = decalAt(at + 1), r2 = decalAt(at + 2);',
    '       vec3 q = vec3(dot(r0, vec4(dp, 1.0)), dot(r1, vec4(dp, 1.0)), dot(r2, vec4(dp, 1.0)));',
    '       if (max(max(abs(q.x), abs(q.y)), abs(q.z)) > 0.5) continue;',
    '       vec4 da = decalAt(at + 3), db = decalAt(at + 4);',
    '       vec2 duv = fract(vec2(0.5 + q.x, 0.5 - q.y) * db.xy + db.zw), share = da.yz * db.xy;',
    '       vec2 gx = vec2(dot(r0.xyz, ddx), -dot(r1.xyz, ddx)) * share, gy = vec2(dot(r0.xyz, ddy), -dot(r1.xyz, ddy)) * share;',
    '       vec4 dt = textureGrad(uDecalTex, vec3(duv * da.yz, da.x), gx, gy);',
    '       float cover = (dt.a < da.w ? 0.0 : dt.a) * (1.0 - smoothstep(16.0, 64.0, max(length(gx), length(gy)) * float(textureSize(uDecalTex, 0).x)));',
    '       laid += left * cover * pow(dt.rgb, vec3(2.2)); left *= 1.0 - cover;',
    '     }',
    '     diffuseColor.rgb = diffuseColor.rgb * left + laid;',
    '   } }',
    '#endif'].join('\n'); }
  var decalU = { uDecalData: { value: null }, uDecalTex: { value: null }, uDecalBox: { value: new T.Vector4(0, 0, 1, 0) }, uDecalGrid: { value: new T.Vector3() } }, decalsOk = false;
  function setDecals(on) { $('sw-decals').checked = on; decalU.uDecalBox.value.w = on && decalsOk ? 1 : 0; }
  $('sw-decals').onchange = function () { setDecals(this.checked); };
  function buildDecals(d) {
    decalsOk = !!d && s3tc; info.decals = decalsOk ? d.decals : 0; if (!decalsOk) return;
    var x = new T.DataTexture(f32(d.data), d.w, d.h, T.RGBAFormat, T.FloatType); x.needsUpdate = true;
    decalU.uDecalData.value = x; decalU.uDecalTex.value = rockTexture(d.tex);
    decalU.uDecalBox.value.set(d.x0, d.z0, d.c, 0); decalU.uDecalGrid.value.set(d.nx, d.nz, d.w); setDecals($('sw-decals').checked);
  }
  var G5_FRAG = [
    'vec3 P5 = vWPos; vec2 p5 = P5.xz; vec3 col5 = vec3(0.5); vec3 dX = dFdx(P5), dY = dFdy(P5);  // outside any branch',
    '#ifdef G5_GLOBAL',
    ' vec3 gc = texture2D(uGlob, (p5 - uGlobBox.xy) / uGlobBox.zw).rgb;',
    ' gc = clamp(gc.r * uFitR + gc.g * uFitG + gc.b * uFitB + uFitC, 0.0, 1.0); col5 = gc;',
    '#endif',
    '#ifdef G5_DETAIL',
    ' float dist5 = length(vViewPosition);',
    // with the colour map, detail ends at uFade.w m (ours): far ground is the colour map alone, and costs only its read
    '#ifdef G5_GLOBAL',
    ' if (dist5 < uFade.w)',
    '#endif',
    ' {',
    // the 4 strongest layers of the 4 nearest 2 m texels, bilinear, merged by layer
    '  int ids[8]; float ws[8]; int n = 0;',
    '  for (int q = 0; q < 8; q++) { ids[q] = -1; ws[q] = 0.0; }',
    '  ivec2 sz = ivec2(uWSize); vec2 f = (p5 - uWBox.xy) / uWBox.z - 0.5; vec2 fl = floor(f); vec2 fr = f - fl; ivec2 i0 = ivec2(fl);',
    '  for (int k = 0; k < 4; k++) {',
    '   ivec2 o = ivec2(k & 1, k >> 1); ivec2 c = clamp(i0 + o, ivec2(0), sz - 1);',
    '   float bw = (o.x == 1 ? fr.x : 1.0 - fr.x) * (o.y == 1 ? fr.y : 1.0 - fr.y);',
    '   vec4 id = texelFetch(uIdx, c, 0) * 255.0; vec4 w = texelFetch(uWgt, c, 0) * uWBox.w;',
    '   for (int j = 0; j < 4; j++) {',
    '    float wj = w[j] * bw; if (wj < 1e-4) continue;',
    '    int Lr = int(id[j] + 0.5); int m = 0;',
    '    for (m = 0; m < n; m++) if (ids[m] == Lr) break;',
    '    if (m == n) { if (n == 8) continue; ids[n] = Lr; n++; }',
    '    ws[m] += wj;',
    '   }',
    '  }',
    // each layer at its own projection (terrain2/layers of the fragment's chunk), height blend (terrain2.xml blendHeight)
    '  ivec2 cc = ivec2(floor(p5 / 100.0)) - ivec2(uChunk.xy);',
    '  int ci = clamp(cc.y, 0, int(uChunk.w) - 1) * int(uChunk.z) + clamp(cc.x, 0, int(uChunk.z) - 1);',
    '  vec4 P4 = vec4(P5, 1.0);',
    '  vec4 smp[8]; float hb[8]; float hmax = -10.0;',
    '  for (int m = 0; m < 8; m++) {',
    '   if (m >= n) break;',
    '   vec4 pu = texelFetch(uProj, ivec2(2 * ids[m], ci), 0), pv = texelFetch(uProj, ivec2(2 * ids[m] + 1, ci), 0);',
    '   vec2 uv = vec2(dot(pu, P4), dot(pv, P4));',
    '   smp[m] = textureGrad(uLay, vec3(uv, float(ids[m])), vec2(dot(pu.xyz, dX), dot(pv.xyz, dX)), vec2(dot(pu.xyz, dY), dot(pv.xyz, dY)));',
    '   hb[m] = ws[m] + smp[m].a; hmax = max(hmax, hb[m]);',
    '  }',
    '  vec3 acc = vec3(0.0), accM = vec3(0.0), accT = vec3(0.0), accMT = vec3(0.0); float wsum = 0.0;',
    '  for (int m = 0; m < 8; m++) {',
    '   if (m >= n) break;',
    '   float wh = max(hb[m] - hmax + uHB, 0.0) * step(1e-3, ws[m]);',
    '   acc += wh * smp[m].rgb; accM += wh * uMean[ids[m]].rgb; accT += wh * smp[m].rgb * uTint[ids[m]]; accMT += wh * uMean[ids[m]].rgb * uTint[ids[m]]; wsum += wh;',
    '  }',
    // the detail's contrast fades with distance (ours: the game blends to its macro textures there; their scale is not
    // decoded): full within uFade.x m, uFade.z of it beyond uFade.y m - long rows of a tiled texture read as a grid otherwise
    '  float dk = mix(1.0, uFade.z, smoothstep(uFade.x, uFade.y, dist5));',
    '#ifdef G5_GLOBAL',
    '  dk *= 1.0 - smoothstep(uFade.y, uFade.w, dist5);',
    '#endif',
    '#ifdef G5_GLOBAL',
    '  if (wsum > 1e-4) col5 = gc * mix(vec3(1.0), acc / max(accM, vec3(1e-3)), dk);',
    '#else',
    '  if (wsum > 1e-4) col5 = mix(accMT, accT, dk) / wsum;',
    '#endif',
    ' }',
    '#endif',
    ' diffuseColor.rgb *= pow(clamp(col5, 0.0, 1.0), vec3(2.2));',
    // the grain switch (round 5b): the fine neutral grain of «texture kinds» (its three noise scales) at strength uGrain
    // (0 = off, 0.72 = «texture kinds»), the same in every ground mode
    ' if (uGrain > 0.0) { float dn5 = texture2D(detailMap, p5 / 1.9).r * 0.35 + texture2D(detailMap, p5 / 7.3).r * 0.35 + texture2D(detailMap, p5 / 41.0).r * 0.3;',
    '   diffuseColor.rgb *= max(0.0, 1.0 - 0.5 * uGrain + uGrain * dn5); }',
    decalFrag('P5'),
    ' float dOut = max(max(uArena.x - p5.x, p5.x - uArena.z), max(uArena.y - p5.y, p5.y - uArena.w));',
    ' if (dOut > 0.0 && uOutside > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.7) * 0.55;',
    ' if (abs(dOut) < 0.6) diffuseColor.rgb = vec3(0.85, 0.12, 0.08);'].join('\n');
  var G5_DECL = ['uniform sampler2D uGlob; uniform vec4 uGlobBox; uniform vec3 uFitR, uFitG, uFitB, uFitC;',
    'uniform sampler2D uIdx, uWgt; uniform vec4 uWBox; uniform vec2 uWSize; uniform mediump sampler2DArray uLay; uniform highp sampler2D uProj;',
    'uniform vec4 uChunk; uniform vec4 uMean[16]; uniform vec3 uTint[16]; uniform float uHB; uniform vec4 uFade; uniform vec4 uArena; uniform float uOutside;',
    'uniform sampler2D detailMap; uniform float uGrain;', 'varying vec3 vWPos;', ''].join('\n');
  function g5Material(key) {
    if (g5Mats[key]) return g5Mats[key];
    var mat = new T.MeshLambertMaterial({ vertexColors: true });
    mat.defines = Object.assign(decalsOk ? { GROUND_DECALS: 1 } : {}, G5_MODES[key]);
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, g5.u, reliefU, lightU, haloU, decalU, { detailMap: groundUniforms.detailMap, uGrain: groundUniforms.uGrain });
      sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vONrm;\nvarying vec2 vLPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = position; vONrm = normal; vLPos = position.xz;');
      sh.fragmentShader = DECAL_DECL + G5_DECL + RELIEF_DECL + sh.fragmentShader.replace('#include <color_fragment>', RELIEF_FRAG).replace('#include <map_fragment>', G5_FRAG);
    };
    mat.customProgramCacheKey = function () { return 'ground5-' + key; };
    return (g5Mats[key] = mat);
  }
  function setGround5(key) {
    return ensureG5(key).then(function () {
      if (groundKey !== key) return;  // another mode was chosen meanwhile
      var mat = g5Material(key);
      terrainMeshes.forEach(function (m) { m.material = mat; });
    }).catch(function (e) {
      // without data/<map>.ground5.js (or if it fails) the round-4 default ground stays, and the page says why
      console.warn('round-5 ground not available: ' + (e && e.message)); g5State = 'absent';
      setGround(mapData.terrain.groundDefault || 'groundLayers'); $('sun-info').textContent += '  (round-5 ground: ' + (e && e.message) + ')';
    });
  }

  // ------------------------------------------------------------------ terrain
  var heightAt, groundMat = null, groundUniforms = null, groundTex = {};
  function groundTexture(g) {
    if (g.bc1) return bc1Texture(g.bc1);
    var tex = new T.TextureLoader().load(g.png ? 'data:image/png;base64,' + g.png : 'data:' + g.mime + ';base64,' + g.b64);
    tex.flipY = !!g.flipY; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }
  // the StratSketch picture (data/<map>.ref.js, an outside picture, optional look comparison): draped over the arena
  // box north up (picture row 0 = north)
  function refGround() {
    var r = store['ref:' + MAP]; if (!r) return null;
    return { x0: r.x0, z0: r.z0, W: r.x1 - r.x0, H: r.z1 - r.z0, mime: r.mime, b64: r.b64, flipY: true };
  }
  var groundKey = null;
  function setGround(key) {
    if (G5_MODES[key]) { groundKey = key; $('sel-ground').value = key; return setGround5(key); }
    var g = key === 'stratsketch' ? refGround() : mapData.terrain[key]; if (!g || !groundMat) return;
    groundKey = key;
    terrainMeshes.forEach(function (m) { m.material = groundMat; });
    var tex = groundTex[key] || (groundTex[key] = groundTexture(g));
    groundMat.map = tex; groundMat.needsUpdate = true;
    groundUniforms.uGround.value.set(g.x0, g.z0, g.W || g.w * g.px, g.H || g.h * (g.pz || g.px));
    groundUniforms.uSrgb.value = g.bc1 ? 1 : 0;
    $('sel-ground').value = key;
  }
  // 22.12: the holes are left out of the ground only where the models that fill them are drawn: not with the collision shapes in their
  // place, nor while what stands beyond the border is hidden (some of it reaches over it)
  var groundHoles = null;
  function setGroundHoles() {
    var open = layers.visual.visible && outsideMode !== 2;
    if (groundHoles && groundHoles.open !== open) { groundHoles.open = open; groundHoles.set(open); shadowDirty(); }
  }
  function buildTerrain(t) {
    buildDecals(t.decals);
    var h = u16(t.heights), nx = t.nx, nz = t.nz, TILE = BullbaFarRelief.FLAT.tile;   // 200 m
    var lo = t.hmin;
    var H = new Float32Array(nx * nz), hTop = -Infinity;
    for (var q = 0; q < H.length; q++) { H[q] = lo + h[q] / 100; if (H[q] > hTop) hTop = H[q]; }
    // 29.11 (depth by distance, fitDepth): the map's content box (the built box, its ground's range plus what stands on
    // it: far-relief.js TOP.pad) and the camera's clearance grid
    var cb = mapData.box || mapData.arena;
    mapContent = [cb[0], lo - 1, cb[1], cb[2], hTop + BullbaFarRelief.TOP.pad, cb[3]]; mapTop = BullbaFarRelief.topGrid(t, h);
    // relief shading (the fallback the user named, kept with the light): a hollow darker, a ridge lighter, from the
    // height against its 10 m and 40 m neighbourhood mean (box blur over an integral image)
    function blur(r) {
      var I = new Float64Array((nx + 1) * (nz + 1));
      for (var j = 0; j < nz; j++) { var row = 0; for (var i = 0; i < nx; i++) { row += H[j * nx + i]; I[(j + 1) * (nx + 1) + i + 1] = I[j * (nx + 1) + i + 1] + row; } }
      var out = new Float32Array(nx * nz);
      for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
        var a0 = Math.max(0, i - r), a1 = Math.min(nx, i + r + 1), b0 = Math.max(0, j - r), b1 = Math.min(nz, j + r + 1);
        var s = I[b1 * (nx + 1) + a1] - I[b0 * (nx + 1) + a1] - I[b1 * (nx + 1) + a0] + I[b0 * (nx + 1) + a0];
        out[j * nx + i] = s / ((a1 - a0) * (b1 - b0));
      }
      return out;
    }
    // round 5c: lowest / highest height per 50 m tile (game coordinates), for the shadow boxes' height band
    (function () {
      var n = Math.ceil((nx - 1) * t.cell / 50), m = Math.ceil((nz - 1) * t.cell / 50), lo = new Float32Array(n * m).fill(1e9), hi = new Float32Array(n * m).fill(-1e9), gLo = 1e9, gHi = -1e9;
      for (var j = 0; j < nz; j++) for (var i = 0; i < nx; i++) {
        var h = H[j * nx + i], ti = Math.min(n - 1, Math.floor(i * t.cell / 50)), tj = Math.min(m - 1, Math.floor(j * t.cell / 50)), k = tj * n + ti;
        // a sample on a tile edge belongs to both tiles
        for (var dj = 0; dj < 2; dj++) for (var di = 0; di < 2; di++) {
          var ii = Math.min(n - 1, Math.floor(Math.max(0, i * t.cell - di * 0.01) / 50)), jj = Math.min(m - 1, Math.floor(Math.max(0, j * t.cell - dj * 0.01) / 50)), kk = jj * n + ii;
          if (h < lo[kk]) lo[kk] = h; if (h > hi[kk]) hi[kk] = h;
        }
        if (h < gLo) gLo = h; if (h > gHi) gHi = h;
      }
      tiles50 = { x0: t.x0, z0: t.z0, n: n, m: m, lo: lo, hi: hi, gLo: gLo, gHi: gHi };
    })();
    var B5 = blur(Math.round(10 / t.cell)), B20 = blur(Math.round(40 / t.cell));
    var shade = new Float32Array(nx * nz);
    for (q = 0; q < H.length; q++) shade[q] = Math.max(0.62, Math.min(1.18, 1 + 0.07 * (H[q] - B5[q]) + 0.012 * (H[q] - B20[q])));
    var g0 = t[t.groundDefault] || t.groundLayers || t.ground, tex = groundTexture(g0);
    var detail = noiseTexture();
    var mat = groundMat = new T.MeshLambertMaterial({ vertexColors: true, map: tex });
    if (decalsOk) mat.defines = { GROUND_DECALS: 1 };
    var ar = mapData.arena;
    groundUniforms = { detailMap: { value: detail }, uGround: { value: new T.Vector4(g0.x0, g0.z0, g0.w * g0.px, g0.h * (g0.pz || g0.px)) },
      uArena: { value: new T.Vector4(ar[0], ar[1], ar[2], ar[3]) }, uOutside: { value: 1 }, uGrain: { value: 1.5 }, uSrgb: { value: 0 } };
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, groundUniforms, reliefU, lightU, haloU, decalU);
      sh.vertexShader = 'varying float vGY;\nvarying vec2 vGPos;\nvarying vec3 vONrm;\nvarying vec2 vLPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGPos = position.xz; vONrm = normal; vLPos = position.xz; vGY = position.y;');
      sh.fragmentShader = DECAL_DECL + 'varying float vGY;\nuniform sampler2D detailMap;\nuniform vec4 uGround;\nuniform vec4 uArena;\nuniform float uOutside;\nuniform float uGrain;\nuniform float uSrgb;\nvarying vec2 vGPos;\n' + RELIEF_DECL +
        sh.fragmentShader.replace('#include <color_fragment>', RELIEF_FRAG).replace('#include <map_fragment>', [
          ' vec4 sampledDiffuseColor = texture2D(map, clamp((vGPos - uGround.xy) / uGround.zw, 0.0, 1.0));',
          ' if (uSrgb > 0.5) sampledDiffuseColor.rgb = pow(sampledDiffuseColor.rgb, vec3(2.2));',
          ' diffuseColor *= sampledDiffuseColor;',
          ' float dn = texture2D(detailMap, vGPos / 1.9).r * 0.35 + texture2D(detailMap, vGPos / 7.3).r * 0.35 + texture2D(detailMap, vGPos / 41.0).r * 0.3;',
          ' diffuseColor.rgb *= max(0.0, 1.0 - 0.5 * uGrain + uGrain * dn);',
          decalFrag('vec3(vGPos.x, vGY, vGPos.y)'),
          // outside the playable box: dimmed (or as is); the border itself a red line on the ground, 1.2 m wide
          ' float dOut = max(max(uArena.x - vGPos.x, vGPos.x - uArena.z), max(uArena.y - vGPos.y, vGPos.y - uArena.w));',
          ' if (dOut > 0.0 && uOutside > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.7) * 0.55;',
          ' if (abs(dOut) < 0.6) diffuseColor.rgb = vec3(0.85, 0.12, 0.08);'].join('\n'));
    };
    // t.holes: the cells left out of the ground (mapbuild.js openHoles); flat ground in fewer triangles, the heights stay whole
    var holes = t.holes ? u8(t.holes) : null, groundTiles = [];
    function indexOf(open) { return BullbaFarRelief.groundIndex(nx, nz, H, shade, open ? holes : null); }
    var tileIndex = indexOf(true);
    groundHoles = !holes ? null : { open: true, set: function (open) {
      var of = indexOf(open); info.terrainTris = 0;
      groundTiles.forEach(function (g) { var idx = of(g.ti, g.tj); g.geo.setIndex(new T.BufferAttribute(idx, 1)); info.terrainTris += idx.length / 3; });
    } };
    var GW = g0.w * g0.px, GH = g0.h * (g0.pz || g0.px);   // pz: global_am's z pixel (21.12, Paris)
    for (var tj = 0; tj < nz - 1; tj += TILE) {
      for (var ti = 0; ti < nx - 1; ti += TILE) {
        var w = Math.min(TILE, nx - 1 - ti) + 1, d = Math.min(TILE, nz - 1 - tj) + 1;
        var pos = new Float32Array(w * d * 3), col = new Float32Array(w * d * 3), uv = new Float32Array(w * d * 2), idx = new Uint32Array((w - 1) * (d - 1) * 6);
        var k = 0, ku = 0;
        for (var j = 0; j < d; j++) for (var i = 0; i < w; i++) {
          var gi = (tj + j) * nx + ti + i, x = t.x0 + (ti + i) * t.cell, z = t.z0 + (tj + j) * t.cell;
          pos[k] = x; pos[k + 1] = H[gi]; pos[k + 2] = z;
          col[k] = col[k + 1] = col[k + 2] = shade[gi];
          uv[ku] = (x - g0.x0) / GW; uv[ku + 1] = (z - g0.z0) / GH;
          k += 3; ku += 2;
        }
        k = 0;
        for (j = 0; j < d - 1; j++) for (i = 0; i < w - 1; i++) {
          var a = j * w + i, b = a + 1, c = a + w, e = c + 1;
          if (((ti + i) ^ (tj + j)) & 1) { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = e; }
          else { idx[k++] = a; idx[k++] = c; idx[k++] = e; idx[k++] = a; idx[k++] = e; idx[k++] = b; }
        }
        var g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(pos, 3));
        g.setAttribute('color', new T.BufferAttribute(col, 3));
        g.setAttribute('uv', new T.BufferAttribute(uv, 2));
        g.setIndex(new T.BufferAttribute(idx, 1));
        g.computeVertexNormals(); g.computeBoundingSphere();   // the normals of the whole lattice
        g.setIndex(new T.BufferAttribute(idx = tileIndex(ti, tj), 1));
        var m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true;
        layers.terrain.add(m); terrainMeshes.push(m); groundTiles.push({ ti: ti, tj: tj, geo: g });
        info.terrainTris += idx.length / 3;
      }
    }
    // the ground's height at (x, z) (game axes) ON THE DRAWN MESH (1.20, the user on 1.19): the triangle of the cell as the
    // tiles above split it (the diagonal alternates with the cell's parity), not the bilinear surface, which on a ridge
    // stood off the drawn ground by up to a quarter of the corners' height difference
    heightAt = function (x, z) {
      var fi = (x - t.x0) / t.cell, fj = (z - t.z0) / t.cell, i = Math.max(0, Math.min(nx - 2, Math.floor(fi))), j = Math.max(0, Math.min(nz - 2, Math.floor(fj)));
      var u = Math.min(1, Math.max(0, fi - i)), v = Math.min(1, Math.max(0, fj - j));
      var ha = H[j * nx + i], hb = H[j * nx + i + 1], hc = H[(j + 1) * nx + i], he = H[(j + 1) * nx + i + 1];
      if ((i ^ j) & 1) return u + v <= 1 ? ha + u * (hb - ha) + v * (hc - ha) : he + (1 - u) * (hc - he) + (1 - v) * (hb - he);   // diagonal b-c
      return u >= v ? ha + u * (hb - ha) + v * (he - hb) : ha + v * (hc - ha) + u * (he - hc);   // diagonal a-e
    };
  }

  // ------------------------------------------------------------------ objects with destruction
  function meshGeometry(m) {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(m.vmin ? deq(m.v, m.vmin, m.vrange) : f32(m.v), 3));
    if (m.c) g.setAttribute('color', new T.BufferAttribute(u8(m.c), 3, true));
    g.setIndex(new T.BufferAttribute(m.i32 ? u32(m.i) : u16(m.i), 1));
    g.computeVertexNormals();
    return g;
  }
  function placementMatrix(a, o) {
    return new T.Matrix4().fromArray([a[o], a[o + 1], a[o + 2], 0, a[o + 3], a[o + 4], a[o + 5], 0, a[o + 6], a[o + 7], a[o + 8], 0, a[o + 9], a[o + 10], a[o + 11], 1]);
  }
  // Module code per vertex (build.py module_code): 0 always (gone when the whole object is destroyed), k+1 intact
  // module k, -(k+1) remains of module k, -100 remains of the whole. Per instance a destroyed-mask: bits 0..22
  // modules, bit 23 the whole object. 28.11 after 1.39 (docs/DEFECTS.md D-126): per instance a second mask, iGone,
  // bits 0..22 - a module that fell with the module carrying it (mapbuild9.js destruction, the event's 7th field 1) is
  // drawn neither intact nor as remains (the game: no roof over its broken wall). A second attribute because one float
  // holds integers exactly only up to 2^24 (24 bits are taken).
  var MOD_SHADER = [
    '{ uint dm = uint(iDead + 0.5); uint gm = uint(iGone + 0.5); bool whole = ((dm >> 23u) & 1u) == 1u; bool vis;',
    '  if (aMod > 0.5) { uint mk = uint(aMod - 0.5); vis = !whole && ((dm >> mk) & 1u) == 0u && ((gm >> mk) & 1u) == 0u; }',
    '  else if (aMod < -99.0) vis = whole;',
    '  else if (aMod < -0.5) { uint mk = uint(-aMod - 0.5); vis = (whole || ((dm >> mk) & 1u) == 1u) && ((gm >> mk) & 1u) == 0u; }',
    '  else vis = !whole;',
    '  if (!vis) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }'].join('\n');
  // outside the playable box: uOutside 0 as is, 1 dimmed, 2 hidden (per instance flag iOut)
  var outsideU = { value: 1 };
  // 22.11 (NOTEBOOK Y14): THE SHOT VIEW'S SEE-THROUGH OBJECTS - map objects standing between the eye and the target are
  // drawn see-through while the shot view is open (shotCutaway), the foliage's way: a share of their pixels left out on
  // the fixed 4x4 pattern (no sorting; CUT_SEE = the shot view's foliage strength). Per pixel, in view space: a pixel is
  // left out when it lies inside the cone from the eye onto the target's bounding sphere and nearer than the sphere - so
  // the obstacle and the hit both show, and nothing vanishes. The terrain, other vehicles and the shadow pass are not
  // touched. Off (uCutOn 0): one uniform test a pixel.
  // 28.11 after 1.39 (the user: of one fence some sections went see-through, others stayed solid): the cut reaches up to
  // the target's centre (was: the sphere's front, so anything within a radius in front of the target - a fence hugging the
  // tank - stayed solid); the target itself is never cut (vehicles carry no withCut: only the map's objects - modules,
  // atlas, rocks - and the path objects' amber overlay), what stands behind its centre stays solid. The cone is CUT_GROW
  // times the sphere wide at the target (a choice: a quarter more), so a section at the outline's edge is not left solid.
  var CUT_GROW = 1.25;
  // the cone's radius at the target fed to the shader (uCutR) for a target sphere of `radius`
  function cutCone(radius) { return radius * CUT_GROW; }
  // end cutCone
  var CUT_SEE = 0.5, cutU = { uCutOn: { value: 0 }, uCutT: { value: new T.Vector3() }, uCutR: { value: 0 }, uCutSee: { value: CUT_SEE } };
  var CUT_VERTEX = '\n vCutP = mvPosition.xyz;';
  var CUT_HEAD = 'uniform float uCutOn;\nuniform vec3 uCutT;\nuniform float uCutR;\nuniform float uCutSee;\nvarying vec3 vCutP;\n' +
    'const float CUT_BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);\n';
  var CUT_MAIN = 'void main() {\n if (uCutOn > 0.5) { float cTl = length(uCutT); vec3 cTd = uCutT / max(cTl, 1e-4); float cS = dot(vCutP, cTd);' +
    ' if (cS > 0.0 && cS < cTl) { vec3 cQ = vCutP - cTd * cS; float cR = uCutR * cS / max(cTl, 1e-4);' +
    ' if (dot(cQ, cQ) < cR * cR) { ivec2 cSq = ivec2(mod(floor(gl_FragCoord.xy), 4.0)); if ((CUT_BAYER[cSq.x + cSq.y * 4] + 0.5) / 16.0 < uCutSee) discard; } } }\n';
  function withCut(sh) {
    Object.assign(sh.uniforms, cutU);
    sh.vertexShader = 'varying vec3 vCutP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + CUT_VERTEX);
    sh.fragmentShader = CUT_HEAD + sh.fragmentShader.replace('void main() {', CUT_MAIN);
  }
  function withModules(material, depth) {
    material.onBeforeCompile = function (sh) {
      sh.uniforms.uOutside = outsideU;
      sh.vertexShader = 'attribute float aMod;\nattribute float iDead;\nattribute float iGone;\nattribute float iOut;\nuniform float uOutside;\nvarying float vOutDim;\n' +
        sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + MOD_SHADER +
          '\n vOutDim = (iOut > 0.5 && uOutside > 0.5) ? 0.5 : 1.0;\n if (iOut > 0.5 && uOutside > 1.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);');
      if (!depth) sh.fragmentShader = 'varying float vOutDim;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vOutDim;');
      else sh.fragmentShader = 'varying float vOutDim;\n' + sh.fragmentShader;
      if (!depth) withCut(sh);
    };
    material.customProgramCacheKey = function () { return depth ? 'modules-depth' : 'modules'; };
    return material;
  }
  var objRecs = [];
  // Collision records (what blocks a shot) are in the map file; their meshes in data/<map>.collision.js, loaded the
  // first time the 'objects' switch asks for collision (round 4: not needed to draw the map).
  function buildObjects(objects) {
    objects.forEach(function (rec, ri) {
      var base = [], outFlags = new Float32Array(rec.n), k;
      if (rec.m) {
        var a = f32(rec.m);
        for (k = 0; k < rec.n; k++) base.push(placementMatrix(a, k * 12));
        if (rec.out) outFlags = new Float32Array(u8(rec.out));
      } else {
        // linked to a visual model (build.py): the same physical objects, their transforms held once there
        var vr = visRecs[rec.vis], vk = u16(rec.visK), vo = vr.rec.out ? u8(vr.rec.out) : null;
        for (k = 0; k < rec.n; k++) { base.push(vr.base[vk[k]]); if (vo) outFlags[k] = vo[vk[k]]; }
      }
      objRecs[ri] = { rec: rec, base: base, mesh: null, dead: new Float32Array(rec.n), gone: new Float32Array(rec.n), out: outFlags };
    });
  }
  var collisionState = 'absent';
  function ensureCollision() {
    if (collisionState !== 'absent') return collisionState === 'built' ? Promise.resolve() : collisionState;
    collisionState = load('data/' + MAP + '.collision.js').then(function () {
      var meshes = store['collision:' + MAP] || [];
      var mat = withModules(new T.MeshLambertMaterial({ vertexColors: true }));
      var depth = withModules(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), true);
      var hmat = new T.MeshBasicMaterial({ color: 0xff30ff, wireframe: true });
      objRecs.forEach(function (entry, ri) {
        var rec = entry.rec, cm = meshes[ri] || {}, base = entry.base, k;
        if (cm.mesh) {
          var g = meshGeometry(cm.mesh);
          var mod = cm.mesh.mod ? i8(cm.mesh.mod) : new Int8Array(cm.mesh.nv);
          g.setAttribute('aMod', new T.BufferAttribute(new Float32Array(mod), 1));
          var im = new T.InstancedMesh(g, mat, rec.n);
          im.customDepthMaterial = depth;
          g.setAttribute('iDead', new T.InstancedBufferAttribute(entry.dead, 1));
          g.setAttribute('iGone', new T.InstancedBufferAttribute(entry.gone, 1));
          g.setAttribute('iOut', new T.InstancedBufferAttribute(entry.out, 1));
          for (k = 0; k < rec.n; k++) im.setMatrixAt(k, base[k]);
          im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = rec.name;
          im.castShadow = true; im.receiveShadow = true;
          layers.objects.add(im); entry.mesh = im;
          info.objectTris += cm.mesh.nt * rec.n; info.objectInstances += rec.n;
        }
        if (cm.helper) {
          var hm = new T.InstancedMesh(meshGeometry(cm.helper), hmat, rec.n);
          for (k = 0; k < rec.n; k++) hm.setMatrixAt(k, base[k]);
          hm.instanceMatrix.needsUpdate = true; hm.computeBoundingSphere(); layers.helpers.add(hm);
        }
      });
      collisionState = 'built';
      resetDestruction(); dTime = -1e9;  // replay the destruction so far onto the new meshes
    });
    return collisionState;
  }

  // ------------------------------------------------------------------ objects as the game draws them: the visual model
  // Data (objects_visual.py): visual[] per model: a LOD's positions / texcoords (u16 over ranges), a tile per vertex
  // (rects[] of one BC1 atlas: x, y, w, h in 0..1), module code per vertex (as the collision's), placements. The atlas
  // tile is sampled at fract(uv): the game's textures repeat (walls, planks), the atlas cannot wrap by itself.
  var visRecs = [], visMats = null;
  // 22.12 (the user's Lakeville on 1.68: far trees as opaque boards): the groups whose material the game cuts out draw from
  // tiles with BC1's transparent texels (mapbuild9.js cutLevels; rec.runs' kind 2). `cut`:
  // the material of those groups, tested at 0.5 (a transparent texel is black: the colour is divided by the filtered
  // alpha). `depth`: the shadow of a record that has such groups; a vertex of theirs has its aRect.w negative (buildVisual)
  var ATLAS_AT = [' vec2 tUv = vRect.xy + uTexel + fract(vMapUv) * (tSize - 2.0 * uTexel);',
    ' vec4 tc = textureGrad(map, tUv, dFdx(vMapUv) * tSize, dFdy(vMapUv) * tSize);'].join('\n');
  // `glass` (22.12): no texture, the material's own colour
  // a placement drawn in its finer level (splitFine) is not drawn in the usual one, but still casts its shadow
  var NEAR_GONE = '\n if (iNear > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);';
  function withAtlas(material, depth, cut, glass) {
    material.onBeforeCompile = function (sh) {
      sh.uniforms.uOutside = outsideU; sh.uniforms.uTexel = atlasTexel;
      sh.vertexShader = 'attribute float aMod;\nattribute float iDead;\nattribute float iGone;\nattribute float iOut;\nattribute float iNear;\nattribute vec4 aRect;\nuniform float uOutside;\nvarying float vOutDim;\nvarying vec4 vRect;\n' +
        sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + MOD_SHADER +
          '\n vRect = aRect; vOutDim = (iOut > 0.5 && uOutside > 0.5) ? 0.5 : 1.0;\n if (iOut > 0.5 && uOutside > 1.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);' + (depth ? '' : NEAR_GONE));
      sh.fragmentShader = 'uniform vec2 uTexel;\nvarying float vOutDim;\nvarying vec4 vRect;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', glass ? '' : depth ? ' if (vRect.w < 0.0) { vec2 tSize = vec2(vRect.z, -vRect.w);\n' + ATLAS_AT + '\n if (tc.a < 0.5) discard; }'
          : ' vec2 tSize = vec2(vRect.z, abs(vRect.w));\n' + ATLAS_AT + (cut ? '\n if (tc.a < 0.5) discard;\n tc.rgb /= tc.a;' : '') + '\n diffuseColor.rgb *= pow(tc.rgb, vec3(2.2));');
      if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vOutDim;');
      if (!depth) withCut(sh);
    };
    material.customProgramCacheKey = function () { return depth ? 'atlas-depth' : cut ? 'atlas-cut' : glass ? 'atlas-glass' : 'atlas'; };
    return material;
  }
  // round 11: rocks and cliffs (the game's PBS_tiled_atlas_global, objects_visual.py Rocks): three tiles of the game's
  // albedo-height atlas repeated at the material's tile scale (first texcoord), mixed by the model's blend mask (second
  // texcoord: R, G, 1 - R - G times each tile's height, ^8), dirt by the mask's B, brightness and normal from the
  // global texture, occlusion from the mask's alpha; every texture a layer of a DXT5 array: the tiles and the dirt uRockTex, the masks,
  // global and colour textures uRockBig. 22.12: PBS_tiled(_global) too (walls of tiles): a tint's alpha weighs its tile's height, the
  // colour texture shades and tints the tiles; the 8 vec4s per material (mapbuild9.js rockNumbers) in a texture, a row each -
  // a town has hundreds, more than a shader's uniforms hold.
  function rockUniforms(R) {
    var m = new T.DataTexture(Float32Array.from([].concat.apply([], R.mats)), R.mats[0].length / 4, R.mats.length, T.RGBAFormat, T.FloatType); m.needsUpdate = true;
    return { uRockTex: { value: rockTexture(R) }, uRockBig: { value: R.big ? rockTexture(R.big) : null }, uRockM: { value: m } };
  }
  function withRock(material, u) {
    material.onBeforeCompile = function (sh) {
      sh.uniforms.uOutside = outsideU; Object.assign(sh.uniforms, u);
      sh.vertexShader = 'attribute float aMod;\nattribute float iDead;\nattribute float iGone;\nattribute float iOut;\nattribute float iNear;\nattribute vec2 aUv2;\nattribute float aRockMat;\nuniform float uOutside;\nvarying float vOutDim;\nvarying vec2 vUv2;\nvarying float vRockMat;\n' +
        sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + MOD_SHADER +
          '\n vUv2 = aUv2; vRockMat = aRockMat; vOutDim = (iOut > 0.5 && uOutside > 0.5) ? 0.5 : 1.0;\n if (iOut > 0.5 && uOutside > 1.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);' + NEAR_GONE);
      sh.fragmentShader = 'precision highp sampler2DArray;\nuniform sampler2DArray uRockTex, uRockBig;\nuniform highp sampler2D uRockM;\nvarying float vOutDim;\nvarying vec2 vUv2;\nvarying float vRockMat;\nvec4 rockM(int i) { return texelFetch(uRockM, ivec2(i, int(vRockMat + 0.5)), 0); }\n' + sh.fragmentShader
        .replace('#include <map_fragment>', [
          ' float rAO = 1.0; vec3 rMapN = vec3(0.0, 0.0, 1.0);',
          ' { vec4 rm0 = rockM(0), rm1 = rockM(1), rt0 = rockM(2), rt1 = rockM(3), rt2 = rockM(4), rm5 = rockM(5), rm6 = rockM(6), rm7 = rockM(7);',
          '   vec2 rTu = vMapUv * rm1.zw; float rIn = rt0.w, rK = 1.0 - 2.0 * rIn;',
          '   vec2 rF = rIn + fract(rTu) * rK, rGx = dFdx(rTu) * rK, rGy = dFdy(rTu) * rK;',
          '   vec4 rA0 = textureGrad(uRockTex, vec3(rF, rm0.x), rGx, rGy);',
          '   vec4 rA1 = textureGrad(uRockTex, vec3(rF, rm0.y), rGx, rGy);',
          '   vec4 rA2 = textureGrad(uRockTex, vec3(rF, rm0.z), rGx, rGy);',
          '   vec4 rBl = texture(uRockBig, vec3(vUv2, rm1.x));',
          '   vec4 rG = rm1.y >= 0.0 ? texture(uRockBig, vec3(vUv2, rm1.y)) : vec4(0.5, 0.5, 0.25 + 0.25 * rm7.w, 0.5);',
          '   vec3 rH = vec3(rA0.a, rA1.a, rA2.a) * rm5.xyz, rP = vec3(rm7.w > 0.5 ? 1.0 : 2.2), rDirt = vec3(1.0);',
          '   vec3 rW = clamp(vec3(rBl.r, rBl.g, clamp(1.0 - rBl.r - rBl.g, 0.0, 1.0)) * rH, 0.0, 1.0);',
          '   rW.z += 0.01; rW *= rW; rW *= rW; rW *= rW; rW /= max(1e-6, rW.x + rW.y + rW.z);',
          '   vec3 rAlb = (pow(rA0.rgb, rP) * rt0.rgb * rW.x + pow(rA1.rgb, rP) * rt1.rgb * rW.y + pow(rA2.rgb, rP) * rt2.rgb * rW.z) * (rm7.w > 0.5 ? 2.0 * rG.b : 1.0);',
          '   if (rm5.w >= 0.0) {',
          '     const vec3 rLum = vec3(0.2125, 0.7154, 0.0721);',
          '     vec3 rCo = texture(uRockBig, vec3(vUv2, rm5.w)).rgb; float rSh = dot(rW, rm6.xyz), rCl = dot(rCo, rLum);',
          '     rAlb *= 1.0 + rSh * (2.0 * (rm6.w > 0.5 ? vec3(rCl) : rCo) - 1.0);',
          '     rAlb = clamp(mix(rAlb, rCo - rCl + dot(rAlb, rLum), dot(rW, rm7.xyz)), 0.0, 1.0);',
          '     rDirt += rSh * rt2.w * (2.0 * rCo - 1.0);',
          '   }',
          '   float rHb = dot(rW, rH);',
          '   if (rm0.w >= 0.0) {',
          '     vec4 rD = textureGrad(uRockTex, vec3(fract(rTu), rm0.w), dFdx(rTu), dFdy(rTu));',
          '     float rb = rBl.b * 2.0 - 1.0, rMix = mix(1.0 - rHb, rHb, clamp(rb * 10.0, 0.0, 1.0));',
          '     rAlb = mix(rAlb, pow(rD.rgb, rP) * rDirt, clamp((rb * rb - rMix) * 6.0 * rt1.w + rb * rb, 0.0, 1.0) * rD.a);',
          '   }',
          '   rAlb = rm7.w > 0.5 ? pow(max(rAlb, 0.0), vec3(2.2)) : rAlb * 2.0 * rG.b; rAO = rBl.a;',
          '   rMapN.xy = vec2(rG.a * 2.0 - 1.0, 1.0 - rG.g * 2.0); rMapN.z = sqrt(max(0.0, 1.0 - dot(rMapN.xy, rMapN.xy)));',
          '   diffuseColor.rgb *= rAlb; }'].join('\n'))
        .replace('#include <normal_fragment_maps>', [
          ' { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vUv2), s1 = dFdy(vUv2);',
          '   vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);',
          '   vec3 rT = q1p * s0.x + q0p * s1.x, rB = q1p * s0.y + q0p * s1.y;',
          '   float rDet = max(dot(rT, rT), dot(rB, rB)), rS = rDet == 0.0 ? 0.0 : inversesqrt(rDet);',
          '   normal = normalize(rT * (rS * rMapN.x) + rB * (rS * rMapN.y) + normal * rMapN.z); }'].join('\n'))
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= rAO; reflectedLight.directDiffuse *= 0.5 + 0.5 * rAO;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vOutDim;');
      withCut(sh);
    };
    material.customProgramCacheKey = function () { return 'rock'; };
    return material;
  }
  // 22.12: the materials of a map's backdrop (the giants round it and the far forest on them, buildBackdrop): the objects' own,
  // dimmed beyond the border by the place, as the ground there (a giant reaches into the playable box); `hide`: gone with
  // the hidden outside, as the objects are (the forest; the mountains are ground); `more`: its own uniforms - the atlas' texel
  function withBackdrop(material, hide, more) {
    var compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = function (sh) {
      compile(sh); Object.assign(sh.uniforms, more, { uArena: groundUniforms.uArena });
      sh.vertexShader = 'varying vec2 vOutP;\n' + sh.vertexShader.replace('vOutDim = (iOut > 0.5 && uOutside > 0.5) ? 0.5 : 1.0;', 'vOutDim = uOutside; vOutP = (instanceMatrix * vec4(position, 1.0)).xz;')
        .replace('if (iOut > 0.5 && uOutside > 1.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);', '');
      sh.fragmentShader = 'uniform vec4 uArena;\nvarying vec2 vOutP;\n' + sh.fragmentShader.replace('diffuseColor.rgb *= vOutDim;', 'float dOut = max(max(uArena.x - vOutP.x, vOutP.x - uArena.z), max(uArena.y - vOutP.y, vOutP.y - uArena.w));\n' +
        (hide ? ' if (dOut > 0.0 && vOutDim > 1.5) discard;\n' : '') + ' if (dOut > 0.0 && vOutDim > 0.5) ' + BullbaFarRelief.OUT_DIM);
    };
    material.customProgramCacheKey = function () { return key + (hide ? '-forest' : '-mountains'); };
    return material;
  }
  // the giants round the map and the far forest on them (mapbuild9.js "the edge of the map and the backdrop"), in the far scene: shown with the far relief
  // (fitDepth), no shadow cast or taken, never picked, shot at or destroyed - nothing but the drawing knows them.
  // The mountains are drawn from both sides: their backs are open (the game's camera never sees them, the page's flies there)
  function buildBackdrop(B) {
    if (!B || !farLayers.length) return;
    var A = B.atlas, R = A.rocks, tex = bc1Texture(A.levels, false, true), texel = { uTexel: { value: new T.Vector2(0.5 / A.w, 0.5 / A.h) } };
    var lit = function (side) { return new T.MeshLambertMaterial({ map: tex, side: side }); };
    var plain = withBackdrop(withAtlas(lit(T.DoubleSide)), false, texel), forest = withBackdrop(withAtlas(lit(T.DoubleSide), false, true), true, texel);
    var rock = R && s3tc ? withBackdrop(withRock(lit(T.DoubleSide), rockUniforms(R)), false, {}) : plain;
    B.visual.forEach(function (rec) {
      var im = visualMesh(rec, [plain, plain, forest, rock, rock]).mesh, b = new T.Box3().setFromObject(im);
      im.castShadow = im.receiveShadow = false; im.visible = false;
      im.userData.ext = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];   // game axes: not yet under farRoot
      backdropMeshes.push(im); farRoot.add(im);
      info.farTris += rec.nt * rec.n;
    });
  }
  var rockTex = null;   // 19.11: the rock layers' array texture once made (MapBench.rocks)
  function rockTexture(R) {
    var mips = R.levels.map(function (l) { return { data: u8(l.dxt5), width: l.w, height: l.h }; });
    var t = new T.CompressedArrayTexture(mips, R.size, R.size, R.n, T.RGBA_S3TC_DXT5_Format);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.colorSpace = T.NoColorSpace; t.needsUpdate = true;
    return t;
  }
  var atlasTexel = { value: new T.Vector2(0, 0) };
  // one mesh of an object model's record over its placements (game axes): { mesh, base: the placements' matrices, dead, gone: their
  // instance attributes }; `mats`: the material of each kind of its runs (mapbuild9.js RUN_ORDER: atlas, from both sides, cut out, rock,
  // rock from both sides, glass); near: iNear. `of`: the entry (visRecs) whose finer level `rec` is - its placements, none shown yet
  function visualMesh(rec, mats, of) {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(deq(rec.p, rec.pmin, rec.prange), 3));
    g.setAttribute('uv', new T.BufferAttribute(deq(rec.uv, rec.umin, rec.urange), 2));
    var tile = rec.tile16 ? u16(rec.tile) : u8(rec.tile), rect = new Float32Array(rec.nv * 4);
    for (var v = 0; v < rec.nv; v++) { var r = rec.rects[tile[v]]; rect[v * 4] = r[0]; rect[v * 4 + 1] = r[1]; rect[v * 4 + 2] = r[2]; rect[v * 4 + 3] = r[3]; }
    var idx = rec.i32 ? u32(rec.i) : u16(rec.i), runs = rec.runs;
    runs.forEach(function (run, i) {
      var end = i + 1 < runs.length ? runs[i + 1][1] : idx.length;
      if (run[0] === 2) for (var ci = run[1]; ci < end; ci++) rect[idx[ci] * 4 + 3] = -Math.abs(rect[idx[ci] * 4 + 3]);
      if (runs.length > 1) g.addGroup(run[1], end - run[1], i);
    });
    g.setAttribute('aRect', new T.BufferAttribute(rect, 4));
    g.setAttribute('aMod', new T.BufferAttribute(new Float32Array(rec.mod ? i8(rec.mod) : new Int8Array(rec.nv)), 1));
    g.setIndex(new T.BufferAttribute(idx, 1));
    // 23.11 (D3): the normals the map builder stored (mapbuild9.js r9.5, int16 normalised), not recomputed on every open
    if (rec.nrm) g.setAttribute('normal', new T.BufferAttribute(new Int16Array(bytes(rec.nrm)), 3, true)); else g.computeVertexNormals();
    var base = of ? of.base : [], n = of ? of.rec.n : rec.n, k;
    if (!of) for (var a = f32(rec.m); base.length < n;) base.push(placementMatrix(a, base.length * 12));
    if (rec.rock) {
      g.setAttribute('aUv2', new T.BufferAttribute(deq(rec.rock.uv2, rec.rock.u2min, rec.rock.u2range), 2));
      g.setAttribute('aRockMat', new T.BufferAttribute(new Float32Array(u16(rec.rock.mat)), 1));
    }
    var im = new T.InstancedMesh(g, runs.length > 1 ? runs.map(function (r) { return mats[r[0]]; }) : mats[runs[0][0]], n), dead = new Float32Array(n), gone = new Float32Array(n), near = new Float32Array(n);
    g.setAttribute('iDead', new T.InstancedBufferAttribute(dead, 1));
    g.setAttribute('iGone', new T.InstancedBufferAttribute(gone, 1));
    g.setAttribute('iOut', new T.InstancedBufferAttribute(rec.out ? new Float32Array(u8(rec.out)) : new Float32Array(n), 1));
    g.setAttribute('iNear', new T.InstancedBufferAttribute(near, 1));
    if (of) { im.count = 0; im.visible = false; im.name = of.rec.name + ' near'; }
    else {
      for (k = 0; k < n; k++) im.setMatrixAt(k, base[k]);
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = rec.name;
    }
    return { mesh: im, base: base, dead: dead, gone: gone, near: near };
  }
  function buildVisual(visual, atlas) {
    if (!visual || !atlas) return;
    var tex = bc1Texture(atlas.levels, false, true), lit = function (side) { return new T.MeshLambertMaterial({ map: tex, side: side }); };
    atlasTexel.value.set(0.5 / atlas.w, 0.5 / atlas.h);
    var mats = [withAtlas(lit(T.FrontSide)), withAtlas(lit(T.DoubleSide)), withAtlas(lit(T.DoubleSide), false, true)];
    var R = atlas.rocks, ru = R && s3tc ? rockUniforms(R) : null;
    if (ru) rockTex = ru.uRockTex.value;
    mats.push(ru ? withRock(lit(T.FrontSide), ru) : mats[0], ru ? withRock(lit(T.DoubleSide), ru) : mats[1],
      withAtlas(new T.MeshLambertMaterial({ color: 0x141c22, transparent: true, opacity: 0.6, depthWrite: false, side: T.DoubleSide, forceSinglePass: true }), false, false, true));
    [1, 4, 5].forEach(function (i) { mats[i].shadowSide = T.BackSide; });   // their shadows as before 22.12 (one-sided): both sides would have walls shade themselves
    visMats = mats;
    var cutDepth = withAtlas(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tex }), true);
    var depth = withModules(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), true);
    visual.forEach(function (rec, vi) {
      var cut = rec.runs.some(function (r) { return r[0] === 2; }), vm = visualMesh(rec, mats), im = vm.mesh;
      if (cut) { info.cutModels = (info.cutModels || 0) + 1; info.cutInstances = (info.cutInstances || 0) + rec.n; }
      if (ru && rec.rock) info.rockModels = (info.rockModels || 0) + 1;
      im.customDepthMaterial = cut ? cutDepth : depth;
      im.castShadow = true; im.receiveShadow = true;
      layers.visual.add(im);
      if (rec.near) nearMeshes.push(im);
      visRecs[vi] = { rec: rec, base: vm.base, mesh: im, dead: vm.dead, gone: vm.gone, near: vm.near };
      info.visualTris = (info.visualTris || 0) + rec.nt * rec.n; info.visualInstances = (info.visualInstances || 0) + rec.n;
    });
  }
  // THE FINER LEVEL NEAR THE CAMERA (22.12; mapbuild9.js rec.fine): a model whose nearest part is within Settings > object detail
  // metres is drawn finer, beyond it as before. The usual mesh keeps every placement in its place with its state (destroyed, gone,
  // fallen) and casts all the shadows; it only leaves the near ones out (iNear). The finer mesh, made when first needed, holds copies of the near
  // placements and their states, written again when they change (visTouched) or the camera has moved (splitPlants: 4 m).
  // FINE_BAND: a placement near before stays so that much farther out
  var fineStale = false, FINE_BAND = 6;
  function visTouched(r) { r.stale = fineStale = true; }
  function setDetail() { var v = +$('rng-detail').value || 0; $('detail-v').textContent = v ? v + ' m' : 'off'; fineStale = true; }
  function splitFine() {
    var most = +$('rng-detail').value || 0;
    fineStale = false;
    visRecs.forEach(function (r) {
      if (!r || !r.rec.fine) return;
      if (!r.px) {
        plantFeet(r); r.close = 0; r.reach = 0;   // reach: from the placement's point to the model's farthest corner
        for (var c = 0; c < 3; c++) r.reach += Math.pow(Math.max(Math.abs(r.rec.pmin[c]), Math.abs(r.rec.pmin[c] + r.rec.prange[c])), 2);
        r.reach = Math.sqrt(r.reach) * r.base[0].getMaxScaleOnAxis();
      }
      var D = most + r.reach, out = D + FINE_BAND, far = !most || groupSide(r.bb, camGame, out * out) === 2;
      if (far && !r.close) return;
      var near = r.near, px = r.px, n = near.length, moved = false, count = 0, at = [];
      for (var k = 0; k < n; k++) {
        var x = px[k * 3] - camGame.x, y = px[k * 3 + 1] - camGame.y, z = px[k * 3 + 2] - camGame.z, lim = near[k] ? out : D, v = !far && x * x + y * y + z * z < lim * lim ? 1 : 0;
        if (v !== near[k]) { near[k] = v; moved = true; }
        if (v) at.push(k);
      }
      if (!moved && !r.stale) return;
      r.stale = false; r.close = count = at.length;
      if (moved) r.mesh.geometry.attributes.iNear.needsUpdate = true;
      if (count && !r.fine) { r.fine = visualMesh(r.rec.fine, visMats, r); r.fine.mesh.receiveShadow = true; layers.visual.add(r.fine.mesh); }
      var F = r.fine; if (!F) return;
      var M = r.mesh.instanceMatrix.array, A = F.mesh.geometry.attributes, O = r.mesh.geometry.attributes.iOut.array;
      at.forEach(function (k, i) { F.mesh.instanceMatrix.array.set(M.subarray(k * 16, k * 16 + 16), i * 16); F.dead[i] = r.dead[k]; F.gone[i] = r.gone[k]; A.iOut.array[i] = O[k]; });
      F.mesh.instanceMatrix.needsUpdate = A.iDead.needsUpdate = A.iGone.needsUpdate = A.iOut.needsUpdate = true;
      F.mesh.count = count; F.mesh.visible = count > 0; if (count) F.mesh.computeBoundingSphere();
    });
  }
  // the visual instance of a collision instance (build.py links them by the same physical object), or null
  function visOf(ri, k) {
    var e = objRecs[ri]; if (!e || e.rec.vis == null) return null;
    if (!e.visK) e.visK = u16(e.rec.visK);
    var vr = visRecs[e.rec.vis]; return vr ? { r: vr, k: e.visK[k] } : null;
  }
  function setObjectsMode(m) {
    if (m !== 'visual') ensureCollision();
    layers.visual.visible = m !== 'collision'; layers.objects.visible = m !== 'visual';
    $('sel-objects').value = m;
    setGroundHoles(); shadowDirty();
  }

  // ------------------------------------------------------------------ plants: each kind's lowest 3D LOD from its .srt
  // Data (build.py plant_kind / build_trees): kinds[] with geo parts (leaf / bark, positions, texcoords, indices),
  // their textures (leaf alpha cut-out), a hull for the simple mode; groups[] = (kind, class, outside) placements.
  // Foliage near the camera fades out (dithered between NEAR0 and NEAR1 metres), so a close camera is never inside
  // a plant's leaves.
  var treeRecs = [], NEAR0 = 4.0, NEAR1 = 9.0, plantMats = [], crownMode = 'lod';
  var fadeU = { uNear0: { value: NEAR0 }, uNear1: { value: NEAR1 }, uSee: { value: 0 } };
  function hullGeometry(k) {
    var R = k.ys.length, S = k.r[0].length, pos = [], col = [], idx = [], lf = [];
    var leaf = (k.tex.leaf && k.tex.leaf.avg) || [0.3, 0.38, 0.2], bark = (k.tex.bark && k.tex.bark.avg) || [0.33, 0.28, 0.23];
    var rmax = 0; k.r.forEach(function (row) { row.forEach(function (v) { rmax = Math.max(rmax, v); }); });
    for (var i = 0; i < R; i++) {
      var ringR = k.r[i].reduce(function (a, b) { return a + b; }, 0) / S;
      var c = ringR < 0.22 * rmax && i < R - 1 ? bark : leaf;
      for (var s = 0; s < S; s++) {
        var ang = (s + 0.5) / S * Math.PI * 2, r = Math.max(0.05, k.r[i][s]);
        pos.push(Math.cos(ang) * r, k.ys[i], Math.sin(ang) * r);
        col.push(c[0], c[1], c[2]); lf.push(c === bark ? 0 : 1);
      }
    }
    for (i = 0; i < R - 1; i++) for (s = 0; s < S; s++) {
      var a = i * S + s, b = i * S + (s + 1) % S, cc = a + S, d = b + S;
      idx.push(a, cc, b, b, cc, d);
    }
    var top = pos.length / 3; pos.push(0, k.hi[1], 0); col.push(leaf[0], leaf[1], leaf[2]); lf.push(1);
    for (s = 0; s < S; s++) idx.push((R - 1) * S + s, top, (R - 1) * S + (s + 1) % S);
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setAttribute('aLeaf', new T.Float32BufferAttribute(lf, 1));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // round 13: the foliage slider - uSee 0 solid .. 1 gone: that share of a crown's or bush's pixels is left out on a fixed
  // 4x4 ordered pattern (no sorting, the cost of solid; 0.5 is the former see-through checkbox's look). `see`: 0 never
  // (bark: trunks stay), 1 always (leaves; the far pictures, whose trunk is in the picture), 2 by the vertex's aLeaf (the
  // simple crowns: leaf rings 1, trunk rings 0). The shadow pass is not touched: crowns still cast their shadows.
  // The user's own value (foliageOwn) comes from the slider: its handler (a move, the store's restore and reset) or k.
  // 27.11 (the user on 1.36: after a restart the scene see-through, the slider at 0): the shot view's value in force
  // (showFoliage) is what the slider SHOWS too; the store keeps foliageOwn (settingOwn), never that value - forced into
  // the saved control on 21.11, 0.8 was written as the user's setting and the foliage stayed see-through everywhere.
  // A move while the shot view is open is the user's: the forced value is dropped for the rest of that episode.
  // 28.11 after 1.39 (the user: the scale read backwards): the slider is how much of the foliage is DRAWN - 1 whole (the
  // default), 0 none - and uSee = 1 - that; a value stored by an older build (see-through share) is turned once by
  // settingsRead (version 7). The shot view's forced value is a drawn share too: the scene shows at most that much.
  var foliageOwn = null;
  function setFoliage(k) {
    if (k != null) $('rng-foliage').value = k;
    foliageOwn = +$('rng-foliage').value; foliageForced = null;
    showFoliage();
  }
  function showFoliage() {
    var own = foliageOwn != null ? foliageOwn : 1, v = foliageForced != null ? Math.min(own, foliageForced) : own;
    fadeU.uSee.value = 1 - v; $('rng-foliage').value = v; $('foliage-v').textContent = v.toFixed(2);
  }
  // the settings store's own(el): the value kept for a control that may show a passing one (undefined: its shown value)
  function settingOwn(el) { return el.id === 'rng-foliage' && foliageOwn != null ? String(foliageOwn) : undefined; }
  function withFade(material, depth, see) {
    material.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, fadeU);
      var useAttr = !depth && see === 2, useSee = !depth && (see === 1 || see === 2);
      sh.vertexShader = 'varying float vCamDist;\n' + (useAttr ? 'attribute float aLeaf;\nvarying float vLeaf;\n' : '') +
        sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vCamDist = -mvPosition.z;' + (useAttr ? ' vLeaf = aLeaf;' : ''));
      sh.fragmentShader = 'uniform float uNear0;\nuniform float uNear1;\nuniform float uSee;\nvarying float vCamDist;\n' + (useAttr ? 'varying float vLeaf;\n' : '') +
        (useSee ? 'const float SEE_BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);\n' : '') +
        sh.fragmentShader.replace('void main() {', 'void main() {\n float fadeK = clamp((vCamDist - uNear0) / (uNear1 - uNear0), 0.0, 1.0);\n' +
          ' float dith = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);\n' +
          ' if (fadeK < dith) discard;\n' + (useSee ? ' { ivec2 sq = ivec2(mod(floor(gl_FragCoord.xy), 4.0)); if ((SEE_BAYER[sq.x + sq.y * 4] + 0.5) / 16.0 < uSee' +
          (useAttr ? ' * step(0.5, vLeaf)' : '') + ') discard; }\n' : ''));
    };
    material.customProgramCacheKey = function () { return depth ? 'fade-depth' : 'fade-' + (see | 0); };   // 22.12: one program for all plants of a sort, not one each (Himmelsdorf: 220)
    material.userData.see = depth ? 0 : see | 0;   // the shot view's silhouette (shotPlantStencil): foliage only, never bark
    return material;
  }
  var plantTexLoads = [];  // the impostors are rendered once every plant texture has decoded
  // 22.12: the smaller pictures of a leaf texture. Plainly averaged, the leaves mix with the empty (black) texels round them: from afar a
  // crown lost most of its leaves to the alpha test and the rest went dark. Here a colour is averaged by the opacity, and each
  // level's opacity scaled until as much of it passes the test (LEAF_CUT) as of the full picture. -> three.js mipmaps
  var LEAF_CUT = 0.4;
  function leafMips(rgba, w, h) {
    var out = [{ data: rgba, width: w, height: h }], cut = LEAF_CUT * 255, i, n = 0, a = rgba;
    for (i = 3; i < rgba.length; i += 4) if (rgba[i] > cut) n++;
    var want = n * 4 / rgba.length;
    while (w > 1 || h > 1) {
      var W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), b = new Uint8Array(W * H * 4), hist = new Uint32Array(256);
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
        var r = 0, g = 0, u = 0, o = 0, m = (y * W + x) * 4;
        for (var k = 0; k < 4; k++) {
          var q = (Math.min(h - 1, y * 2 + (k >> 1)) * w + Math.min(w - 1, x * 2 + (k & 1))) * 4, e = a[q + 3] + 0.01;
          r += a[q] * e; g += a[q + 1] * e; u += a[q + 2] * e; o += e;
        }
        b[m] = r / o; b[m + 1] = g / o; b[m + 2] = u / o; b[m + 3] = o / 4; hist[b[m + 3]]++;
      }
      // the next level is averaged from this one as it is; the one shown has its opacity scaled
      var at = 255, sum = 0, all = W * H, shown = b;
      while (at > 1 && sum + hist[at] <= want * all) sum += hist[at--];
      if (at > 1 && sum + hist[at] - want * all < want * all - sum) at--;   // the nearer of the two shares
      if (want > 0 && at < cut) { shown = new Uint8Array(b); for (i = 3; i < b.length; i += 4) shown[i] = Math.min(255, b[i] * cut / at); }
      out.push({ data: shown, width: W, height: H }); a = b; w = W; h = H;
    }
    return out;
  }
  function plantTexture(t, repeat) {
    if (t.rgba) {  // round 9: the JS map builder hands the decoded RGBA of the game's DDS (no PNG round trip)
      var dt = new T.DataTexture(t.rgba, t.w, t.h, T.RGBAFormat); dt.colorSpace = T.SRGBColorSpace; dt.flipY = false;
      dt.magFilter = T.LinearFilter; dt.minFilter = T.LinearMipmapLinearFilter; dt.generateMipmaps = true;
      if (repeat) dt.wrapS = dt.wrapT = T.RepeatWrapping;
      else { dt.mipmaps = leafMips(t.rgba, t.w, t.h); dt.generateMipmaps = false; }
      dt.anisotropy = 4; dt.needsUpdate = true;
      return dt;
    }
    var done, tex = new T.TextureLoader().load('data:image/png;base64,' + t.png, function () { done(); }, undefined, function () { done(); });
    plantTexLoads.push(new Promise(function (r) { done = r; }));
    tex.colorSpace = T.SRGBColorSpace; tex.flipY = false;
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }
  var kindParts = [];
  function kindGeometry(k) {
    // one geometry per texture of the kind (leaf / bark), the .srt's own positions and texcoords
    var byTex = {};
    k.geo.forEach(function (p) {
      var o = byTex[p.tex] || (byTex[p.tex] = { pos: [], uv: [], idx: [], n: 0 });
      var P = deq(p.p, p.pmin, p.prange), U = deq(p.uv, p.uvmin, p.uvrange), I = p.i32 ? u32(p.i) : u16(p.i);
      for (var i = 0; i < P.length; i++) o.pos.push(P[i]);
      for (i = 0; i < U.length; i++) o.uv.push(U[i]);
      for (i = 0; i < I.length; i++) o.idx.push(I[i] + o.n);
      o.n += p.n;
    });
    return Object.keys(byTex).map(function (key) {
      var o = byTex[key], g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(o.pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(o.uv, 2));
      g.setIndex(o.idx); g.computeVertexNormals(); g.computeBoundingSphere();
      var t = k.tex[key] || k.tex.leaf, leaf = key === 'leaf';
      var map = t ? plantTexture(t, !leaf) : null;
      var mat = withFade(new T.MeshLambertMaterial({ map: map, color: map ? 0xffffff : 0x56663a, alphaTest: leaf ? LEAF_CUT : 0,
        side: T.DoubleSide }), false, leaf ? 1 : 0);
      var dm = withFade(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: leaf ? map : null, alphaTest: leaf ? LEAF_CUT : 0 }), true);
      plantMats.push(mat);
      return { geo: g, mat: mat, depth: dm };
    });
  }
  function buildTrees(data) {
    var kinds = data.kinds;
    kinds.forEach(function (k, ki) { kindParts[ki] = { lod: kindGeometry(k), hull: null, k: k }; });
    data.groups.forEach(function (g, gi) {
      var a = f32(g.m), base = [];
      for (var j = 0; j < g.n; j++) base.push(placementMatrix(a, j * 12));
      treeRecs[gi] = { group: g, kind: kinds[g.kind], base: base, cur: base.slice(), meshes: [], ki: g.kind };
      makeGroupMeshes(gi);
      info.treeInstances += g.n;
    });
    applyOutside();
  }
  var hullMat = null;
  // Far plants: beyond FAR metres from the camera a kind is drawn as an impostor - two crossed upright cards and one
  // flat card, textured with pictures of the kind's own 3D LOD rendered here at load (side and top views). The game
  // ships no billboard textures for these kinds (the .srt names *_Billboards_AM.dds; no such file in the packages).
  var impostorRT = null;
  var FAR = 1e6 /* 23.11 the user: game LOD everywhere by default (sel-crowns), flat far on choice */, impostorTex = null, impostorMat = null, impostorDepth = null, IMP_TILE = 128;
  function buildImpostors(kinds) {
    var cols = 8, rows = Math.ceil(kinds.length * 2 / cols), W = cols * IMP_TILE, H = rows * IMP_TILE;
    var rt = new T.WebGLRenderTarget(W, H, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    rt.texture.colorSpace = T.SRGBColorSpace;
    var sc = new T.Scene();
    sc.add(new T.HemisphereLight(0xffffff, 0x9a9488, 2.2));
    var dl = new T.DirectionalLight(0xffffff, 1.3); dl.position.set(0.3, 1, 0.6); sc.add(dl);
    var cam = new T.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
    var oldSee = fadeU.uSee.value, oldN0 = fadeU.uNear0.value, oldN1 = fadeU.uNear1.value, oldClear = renderer.getClearAlpha(), oldColor = renderer.getClearColor(new T.Color());
    fadeU.uNear0.value = -1e6; fadeU.uNear1.value = -1e6 + 1; fadeU.uSee.value = 0;  // the pictures of whole plants
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.setScissorTest(true);
    kinds.forEach(function (k, i) {
      var grp = new T.Group(); kindParts[i].lod.forEach(function (p) { grp.add(new T.Mesh(p.geo, p.mat)); }); sc.add(grp);
      var R = Math.max(0.3, k.crown * 1.05), y0 = Math.min(0, k.lo[1]), y1 = k.hi[1];
      [0, 1].forEach(function (view) {
        var t = i * 2 + view, x = (t % cols) * IMP_TILE, y = Math.floor(t / cols) * IMP_TILE;
        renderer.setViewport(x, y, IMP_TILE, IMP_TILE); renderer.setScissor(x, y, IMP_TILE, IMP_TILE);
        if (view === 0) { cam.left = -R; cam.right = R; cam.top = y1; cam.bottom = y0; cam.position.set(0, 0, 50); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
        else { cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.position.set(0, 100, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); }
        cam.near = -1000; cam.far = 1000; cam.updateProjectionMatrix();
        renderer.render(sc, cam);
      });
      sc.remove(grp);
      kindParts[i].imp = impostorGeometry(k, i, cols, rows, R, y0, y1);
    });
    renderer.setScissorTest(false); renderer.setRenderTarget(null); renderer.setClearColor(oldColor, oldClear);
    renderer.setViewport(0, 0, renderer.domElement.width / renderer.getPixelRatio(), renderer.domElement.height / renderer.getPixelRatio());
    fadeU.uNear0.value = oldN0; fadeU.uNear1.value = oldN1; fadeU.uSee.value = oldSee;
    impostorTex = rt.texture; impostorRT = rt;
    impostorMat = withFade(new T.MeshLambertMaterial({ map: impostorTex, alphaTest: 0.45, side: T.DoubleSide }), false, 1);
    // the cards' normals point up (lit like a crown from above) on both faces: no flip on the back face
    var fadeCompile = impostorMat.onBeforeCompile;
    impostorMat.onBeforeCompile = function (sh) { fadeCompile(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>' + String.fromCharCode(10) + ' normal = normalize(vNormal);'); };
    impostorDepth = withFade(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: impostorTex, alphaTest: 0.45 }), true);
    plantMats.push(impostorMat);
    // the shadow-only copy (soft shadows): each plant's low hull (the 'simple' crowns' geometry, solid, no texture),
    // drawn into the shadow map only - in the view its vertices leave the clip box
    proxyMat = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false, depthWrite: false });
    proxyMat.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n gl_Position = vec4(0.0, 0.0, 2.0, 1.0);'); };
    proxyMat.customProgramCacheKey = function () { return 'shadow-proxy'; };
  }
  var proxyMat = null;
  function applyShadowCasters() {
    var proxy = SH_Q[SHQ].proxy;
    treeRecs.forEach(function (r) {
      if (!r) return; var p = !!(proxy && r.proxy);
      if (p) syncProxy(r);   // 23.11: kept in step only while soft uses it
      r.meshes.forEach(function (m) { m.castShadow = !p; });
      // the copy costs its vertices in the view pass too: present only while it casts
      if (r.proxy) { r.proxy.castShadow = p; r.proxy.visible = p && shadowsOn && !(r.group.outside && outsideMode === 2); }
    });
    if (typeof fallCasters !== 'undefined') fallCast(false);
    // soft: the ground receives but does not cast (627 k triangles of the shadow pass on Prokhorovka; with the sun at
    // 46 deg only slopes steeper than that would shade themselves, and the relief light already darkens them)
    terrainMeshes.forEach(function (m) { m.castShadow = !proxy; });
    shadowDirty();
  }
  // the shadow copy's geometry: the hull profile at 4 heights x 6 directions plus a top point (~42 triangles)
  function lowHull(k) {
    var R = k.ys.length, S = k.r[0].length, rows = [0, Math.round((R - 1) / 3), Math.round(2 * (R - 1) / 3), R - 1], pos = [], idx = [], N = 6;
    rows.forEach(function (i) {
      for (var s = 0; s < N; s++) {
        var si = Math.floor((s + 0.5) / N * S), ang = (si + 0.5) / S * Math.PI * 2, r = Math.max(0.05, k.r[i][si]);
        pos.push(Math.cos(ang) * r, k.ys[i], Math.sin(ang) * r);
      }
    });
    for (var i = 0; i < 3; i++) for (var s = 0; s < N; s++) {
      var a = i * N + s, b = i * N + (s + 1) % N; idx.push(a, a + N, b, b, a + N, b + N);
    }
    var top = pos.length / 3; pos.push(0, k.hi[1], 0);
    for (s = 0; s < N; s++) idx.push(3 * N + s, top, 3 * N + (s + 1) % N);
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    return g;
  }
  function syncProxy(r) {
    if (!r.proxy) return;
    for (var k = 0; k < r.cur.length; k++) r.proxy.setMatrixAt(k, r.cur[k]);
    r.proxy.count = r.cur.length; r.proxy.instanceMatrix.needsUpdate = true;
  }
  function impostorGeometry(k, i, cols, rows, R, y0, y1) {
    // tile rectangles in 0..1 (render target row 0 = bottom: v up)
    function tile(t) { var x = (t % cols) / cols, y = Math.floor(t / cols) / rows; return [x, y, 1 / cols, 1 / rows]; }
    var s = tile(i * 2), tp = tile(i * 2 + 1), pos = [], uv = [], nrm = [], idx = [];
    function quad(a, b, c, d, r, n) { // corners bottom-left, bottom-right, top-right, top-left
      var o = pos.length / 3;
      [a, b, c, d].forEach(function (p) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); });
      uv.push(r[0], r[1], r[0] + r[2], r[1], r[0] + r[2], r[1] + r[3], r[0], r[1] + r[3]);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    var up = [0, 1, 0];
    quad([-R, y0, 0], [R, y0, 0], [R, y1, 0], [-R, y1, 0], s, up);
    quad([0, y0, R], [0, y0, -R], [0, y1, -R], [0, y1, R], s, up);
    var ym = y0 + (y1 - y0) * 0.62;
    quad([-R, ym, R], [R, ym, R], [R, ym, -R], [-R, ym, -R], tp, up);
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }
  function addPlantMesh(r, geo, mat, depth, far) {
    var g = r.group, im = new T.InstancedMesh(geo, mat, g.n);
    if (depth) im.customDepthMaterial = depth;
    im.count = 0; im.frustumCulled = false; im.name = r.kind.name + ' ' + g.cls + (far ? ' far' : '');
    im.castShadow = true; im.receiveShadow = true; im.userData.outside = g.outside; im.userData.far = far;
    (g.cls === 'tree' ? layers.trees : layers.bushes).add(im);
    r.meshes.push(im);
    return im;
  }
  function makeGroupMeshes(gi) {
    var r = treeRecs[gi], kp = kindParts[r.ki], g = r.group;
    r.meshes.forEach(function (m) { m.parent && m.parent.remove(m); });
    r.meshes = [];
    var parts;
    if (crownMode === 'hull') {
      if (!kp.hull) kp.hull = hullGeometry(kp.k);
      hullMat = hullMat || withFade(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), false, 2);
      parts = [{ geo: kp.hull, mat: hullMat, depth: null }];
    } else parts = kp.lod;
    parts.forEach(function (p) { addPlantMesh(r, p.geo, p.mat, p.depth, false); });
    if (crownMode === 'lod' && kp.imp) addPlantMesh(r, kp.imp, impostorMat, impostorDepth, true);
    if (r.proxy && r.proxy.parent) r.proxy.parent.remove(r.proxy);
    r.proxy = null;
    if (proxyMat) {
      if (!kp.low) kp.low = lowHull(kp.k);
      var pm = r.proxy = new T.InstancedMesh(kp.low, proxyMat, g.n);
      pm.frustumCulled = false; pm.name = r.kind.name + ' ' + g.cls + ' shadow';
      (g.cls === 'tree' ? layers.trees : layers.bushes).add(pm);
      syncProxy(r);
    }
    r.dirty = true; r.dirtyAll = true; r.bucket = null; r.side = undefined;
    fallCasters.slice().forEach(function (fc) { if (fc.r === r) fallDrop(fc); });   // its falling plants' copies were of the old meshes
  }
  // near / far split of every group by the distance from the camera (game coordinates), redone when the camera moves
  // more than 4 m or a plant moved (falls, bushes switched off). 23.11 (outputs/stutter-audit-2026-11-23.md, candidate 1:
  // every 4 m all plants re-uploaded and all three cascades redrawn): a plant is near or far by its foot (its placement's
  // place - a fall turns it about its foot); a group wholly on one side of FAR before and now is skipped, a group whose
  // plants all stay on their side is not written again, and only the plants whose caster changed mark the shadow maps
  // (plantRegion: placeSunFit redraws the cascades whose part of the ground holds them; the other modes: all, as before)
  var lastSplit = new T.Vector3(1e9, 0, 0), camGame = new T.Vector3(), tmpV = new T.Vector3(), plantV = new T.Vector3();
  var plantRegion = null, PLANT_PAD = 40;   // light-space [x0, x1, y0, y1] of changed casters, or 'all'; pad: a plant's height and crown
  function plantChanged(x, y, z) {
    if (plantRegion === 'all') return;
    var q = plantV.set(x, y, -z).applyMatrix4(shCam.matrixWorldInverse), R = plantRegion || (plantRegion = [1e9, -1e9, 1e9, -1e9]);
    if (q.x < R[0]) R[0] = q.x; if (q.x > R[1]) R[1] = q.x; if (q.y < R[2]) R[2] = q.y; if (q.y > R[3]) R[3] = q.y;
  }
  // whether a light-space region touches a cascade's box and, for a cascade past the first, lies beyond the inner box's own part
  // (the shader takes the finer map wherever it is more than 7 % of its side from its edge: csmEdge)
  function regionIn(R, box, inner, innerOk) {
    if (R === 'all') return true;
    var P = PLANT_PAD;
    if (R[0] - P > box.right || R[1] + P < box.left || R[2] - P > box.top || R[3] + P < box.bottom) return false;
    if (inner && innerOk) {
      var e = 0.07 * (inner.right - inner.left);
      if (R[0] - P >= inner.left + e && R[1] + P <= inner.right - e && R[2] - P >= inner.bottom + e && R[3] + P <= inner.top - e) return false;
    }
    return true;
  }
  function plantFeet(r) {   // the feet of a group's plants (game coordinates) and their bounds, once
    var n = r.base.length, px = r.px = new Float32Array(n * 3), b = r.bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (var k = 0; k < n; k++) {
      tmpV.setFromMatrixPosition(r.base[k]); px[k * 3] = tmpV.x; px[k * 3 + 1] = tmpV.y; px[k * 3 + 2] = tmpV.z;
      b[0] = Math.min(b[0], tmpV.x); b[1] = Math.min(b[1], tmpV.y); b[2] = Math.min(b[2], tmpV.z); b[3] = Math.max(b[3], tmpV.x); b[4] = Math.max(b[4], tmpV.y); b[5] = Math.max(b[5], tmpV.z);
    }
  }
  // 1: every plant of the group near the camera, 2: every one far, 0: some of each
  function groupSide(b, c, far2) {
    var dx = Math.max(b[0] - c.x, 0, c.x - b[3]), dy = Math.max(b[1] - c.y, 0, c.y - b[4]), dz = Math.max(b[2] - c.z, 0, c.z - b[5]);
    if (dx * dx + dy * dy + dz * dz >= far2) return 2;
    var ex = Math.max(Math.abs(c.x - b[0]), Math.abs(c.x - b[3])), ey = Math.max(Math.abs(c.y - b[1]), Math.abs(c.y - b[4])), ez = Math.max(Math.abs(c.z - b[2]), Math.abs(c.z - b[5]));
    return ex * ex + ey * ey + ez * ez < far2 ? 1 : 0;
  }
  function splitPlants(force) {
    camGame.set(camera.position.x, camera.position.y, -camera.position.z);
    var moved = force || camGame.distanceTo(lastSplit) > 4, o = SH_Q[SHQ], swap = !o.proxy;  // sharp: LOD / card casters swap
    if (moved) lastSplit.copy(camGame);
    var far2 = FAR * FAR, swapped = false;
    treeRecs.forEach(function (r) {
      if (!r || !(moved || r.dirty)) return;
      if (!r.px) plantFeet(r);
      var near = r.meshes.filter(function (m) { return !m.userData.far; }), farM = r.meshes.filter(function (m) { return m.userData.far; })[0];
      var side = farM ? groupSide(r.bb, camGame, far2) : 1;
      if (!r.dirty && side && side === r.side) return;   // wholly near or wholly far, as at its last split
      var px = r.px, n = r.cur.length, b = r.bucket && r.bucket.length === n ? r.bucket : (r.bucket = new Uint8Array(n)), any = r.dirty;
      for (var k = 0; k < n; k++) {
        var x = px[k * 3] - camGame.x, y = px[k * 3 + 1] - camGame.y, z = px[k * 3 + 2] - camGame.z, nb = !farM || x * x + y * y + z * z < far2 ? 1 : 2;
        if (b[k] !== nb) { if (b[k] && swap) { swapped = true; if (o.csm) plantChanged(px[k * 3], px[k * 3 + 1], px[k * 3 + 2]); } b[k] = nb; any = true; }
      }
      if (r.dirty) {   // a plant fell / was hidden: its casters changed
        if (o.proxy) syncProxy(r);
        if (!o.csm) swapped = true;
        else if (r.dirtyAll || !r.dirtyK || r.dirtyK.length > 256) { plantChanged(r.bb[0], r.bb[1], r.bb[2]); plantChanged(r.bb[3], r.bb[4], r.bb[5]); plantChanged(r.bb[0], r.bb[4], r.bb[5]); plantChanged(r.bb[3], r.bb[1], r.bb[2]);
          plantChanged(r.bb[0], r.bb[1], r.bb[5]); plantChanged(r.bb[3], r.bb[4], r.bb[2]); plantChanged(r.bb[0], r.bb[4], r.bb[2]); plantChanged(r.bb[3], r.bb[1], r.bb[5]); }
        else r.dirtyK.forEach(function (j) { plantChanged(px[j * 3], px[j * 3 + 1], px[j * 3 + 2]); });
      }
      r.dirty = false; r.dirtyK = null; r.dirtyAll = false; r.side = side;
      if (!any) return;
      var nn = 0, nf = 0;
      for (k = 0; k < n; k++) {
        var m = r.cur[k];
        if (b[k] === 1) { for (var q = 0; q < near.length; q++) near[q].setMatrixAt(nn, m); nn++; }
        else { farM.setMatrixAt(nf, m); nf++; }
      }
      near.forEach(function (im) { im.count = nn; im.instanceMatrix.needsUpdate = true; });
      if (farM) { farM.count = nf; farM.instanceMatrix.needsUpdate = true; }
    });
    if (swapped && !o.csm) renderer.shadowMap.needsUpdate = true;
    if (moved || fineStale) splitFine();
  }
  function setCrowns(mode) {
    FAR = mode === 'lodall' ? 1e6 : 160;
    crownMode = mode === 'lodall' ? 'lod' : mode; info.treeTris = 0;
    treeRecs.forEach(function (r, gi) { makeGroupMeshes(gi); });
    resetDestruction(); dTime = -1e9; applyOutside(); splitPlants(true);
  }
  var outsideMode = 1;
  function applyOutside() {
    outsideU.value = outsideMode; setGroundHoles();
    if (groundUniforms) groundUniforms.uOutside.value = outsideMode;
    treeRecs.forEach(function (r) {
      r.meshes.forEach(function (m) {
        if (!r.group.outside) return;
        m.visible = outsideMode !== 2;
        if (!m.userData.dimMat) { m.userData.dimMat = m.material.clone(); m.userData.dimMat.color = new T.Color(0x7a7a7a);
          m.userData.dimMat.onBeforeCompile = m.material.onBeforeCompile; m.userData.dimMat.customProgramCacheKey = m.material.customProgramCacheKey;
          m.userData.baseMat = m.material; }
        m.material = outsideMode === 1 ? m.userData.dimMat : m.userData.baseMat;
      });
    });
    applyShadowCasters();
  }
  function setTreeMatrix(r, k, m) {
    r.cur[k] = m === r.base[k] ? m : m.clone(); r.dirty = true;
    if (!r.dirtyAll) { if (!r.dirtyK) r.dirtyK = []; if (r.dirtyK.length <= 256) r.dirtyK.push(k); }
  }
  // A FALLING PLANT (23.11, outputs/stutter-audit-2026-11-23.md, candidate 2: every frame of a 1.6 s fall redrew all three
  // cascades in full): while it falls it is hidden in its group and drawn by copies of the group's meshes (one instance,
  // the same materials), so the static shadow copies are redrawn at its start and at its end only; between them the
  // cascade overlays draw it as they draw the vehicles (csmVehicles, FALL_LAYER), the far map holds it as it stood
  var fallCasters = [];
  function fallCaster(r, k) {
    var fc = { r: r, k: k, near: [], far: null, proxy: null, all: [], at: new T.Vector3() };
    tmpV.setFromMatrixPosition(r.base[k]); fc.at.set(tmpV.x, tmpV.y, -tmpV.z); fc.foot = tmpV.clone();
    function copy(m) {
      var im = new T.InstancedMesh(m.geometry, m.material, 1);
      if (m.customDepthMaterial) im.customDepthMaterial = m.customDepthMaterial;
      im.frustumCulled = false; im.receiveShadow = m.receiveShadow; im.userData.fallOf = m; im.layers.enable(FALL_LAYER); im.name = m.name + ' falling';
      m.parent.add(im); fc.all.push(im); return im;
    }
    r.meshes.forEach(function (m) { var im = copy(m); if (m.userData.far) fc.far = im; else fc.near.push(im); });
    if (r.proxy && r.proxy.parent) fc.proxy = copy(r.proxy);
    fallCasters.push(fc); setTreeMatrix(r, k, HIDDEN); fallCast(false);
    return fc;
  }
  function fallPose(fc, m) {
    var near = !fc.far || fc.foot.distanceToSquared(camGame) < FAR * FAR;
    fc.all.forEach(function (im) { im.setMatrixAt(0, m); im.instanceMatrix.needsUpdate = true; });
    fc.near.forEach(function (im) { im.visible = near && im.userData.fallOf.visible; });
    if (fc.far) fc.far.visible = !near && fc.far.userData.fallOf.visible;
    if (fc.proxy) fc.proxy.visible = fc.proxy.userData.fallOf.visible;
  }
  function fallDrop(fc) {
    fc.all.forEach(function (im) { if (im.parent) im.parent.remove(im); im.dispose(); });
    var i = fallCasters.indexOf(fc); if (i >= 0) fallCasters.splice(i, 1);
    if (fc.ev) fc.ev.fc = null;
  }
  // the copies that cast now: the shadow copy in soft, else the drawn ones
  function fallShadowMeshes() {
    var out = [], proxy = SH_Q[SHQ].proxy;
    fallCasters.forEach(function (fc) {
      if (proxy) { if (fc.proxy && fc.proxy.visible) out.push(fc.proxy); }
      else fc.near.concat(fc.far ? [fc.far] : []).forEach(function (im) { if (im.visible) out.push(im); });
    });
    return out;
  }
  // three.js's own shadow passes see the copies only where no overlay draws them (`on`: a far or whole map's redraw;
  // the modes without cascades: always)
  function fallCast(on) {
    var csm = !!SH_Q[SHQ].csm, cast = fallShadowMeshes();
    fallCasters.forEach(function (fc) { fc.all.forEach(function (im) { im.castShadow = false; }); });
    cast.forEach(function (im) { im.castShadow = on || !csm; });
  }

  // 29.11 (the user: water is a fairly transparent substance, to see how it looks): Settings > water, the surface's opacity
  // (0..1; default 0.50 since the user's word on 1.41, 0.78 before - the look before the setting; no stored value migrated); at 0 the surface is not drawn at all - a plane of opacity 0 would still write depth
  // and hide what is drawn after it (tracers, effects). One material for every water plane of the map (space.bin BWWa:
  // flat rectangles at the water level, mapbuild.js water); under it the map's own terrain.
  var waterMat = null, WATER_A = 0.5;
  function waterAlpha() { var a = +$('rng-water').value; return isFinite(a) ? Math.max(0, Math.min(1, a)) : WATER_A; }
  function setWater() {
    var a = waterAlpha(); $('water-v').textContent = a.toFixed(2);
    if (waterMat) { waterMat.opacity = a; waterMat.visible = a > 0; }
  }
  function buildWater(water) {
    var a = waterAlpha(), mat = waterMat = new T.MeshLambertMaterial({ color: 0x3a6f9a, transparent: true, opacity: a, side: T.DoubleSide });
    mat.visible = a > 0;
    water.forEach(function (w) {
      var g = new T.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0); g.rotateX(-Math.PI / 2);
      var m = new T.Mesh(g, mat); m.position.set((w.x0 + w.x1) / 2, w.y, (w.z0 + w.z1) / 2); m.receiveShadow = true; layers.water.add(m);
    });
  }

  // ------------------------------------------------------------------ destruction over the battle
  var dEvents = [], dApplied = 0, dTime = -1e9, falling = [], FALL = 1.6;
  var destrByItem = [];   // 28.11: each battle destruction item's event (mapbuild9.js destruction byItem), null: not on the map
  var tmpM = new T.Matrix4(), tmpR = new T.Matrix4(), tmpA = new T.Vector3(), tmpP = new T.Vector3();
  function fallMatrix(base, yaw, angle, out) {
    // rotate about the foot (the placement's origin), towards yaw (atan2(x, z) in game coordinates)
    tmpP.setFromMatrixPosition(base);
    tmpA.set(Math.cos(yaw), 0, -Math.sin(yaw)); // up x dir, dir = (sin yaw, 0, cos yaw)
    tmpR.makeRotationAxis(tmpA, angle);
    out.makeTranslation(-tmpP.x, -tmpP.y, -tmpP.z).premultiply(tmpR).premultiply(tmpM.makeTranslation(tmpP.x, tmpP.y, tmpP.z));
    return out.multiply(base);
  }
  function resetDestruction() {
    objRecs.concat(visRecs).forEach(function (e) {
      if (!e) return;
      e.dead.fill(0); if (e.gone) e.gone.fill(0);
      visTouched(e);
      if (!e.mesh) return;
      e.mesh.geometry.attributes.iDead.needsUpdate = true;
      if (e.mesh.geometry.attributes.iGone) e.mesh.geometry.attributes.iGone.needsUpdate = true;
      for (var k = 0; k < e.base.length; k++) e.mesh.setMatrixAt(k, e.base[k]);
      e.mesh.instanceMatrix.needsUpdate = true;
    });
    fallCasters.slice().forEach(fallDrop);
    treeRecs.forEach(function (r) {
      if (!r) return;
      for (var k = 0; k < r.base.length; k++) setTreeMatrix(r, k, r.base[k]);
      r.dirtyAll = true;
    });
    dApplied = 0; falling = [];
  }
  var HIDDEN = new T.Matrix4().makeScale(0, 0, 0);
  function poseFall(ev, t) {
    var f = ev[1] ? 1 : Math.min(1, Math.max(0, (t - ev[0]) / FALL)), ang = Math.PI / 2 * 0.97 * f * f;
    var target = ev[2] === 2 ? objRecs[ev[3]] : treeRecs[ev[3]];
    if (!target) return;
    var fm = fallMatrix(target.base[ev[4]], ev[5], ang, new T.Matrix4());
    if (ev[2] === 2) {
      var vo = visOf(ev[3], ev[4]);
      if (vo) { vo.r.mesh.setMatrixAt(vo.k, fallMatrix(vo.r.base[vo.k], ev[5], ang, new T.Matrix4())); vo.r.mesh.instanceMatrix.needsUpdate = true; visTouched(vo.r); }
      if (!target.mesh) return; target.mesh.setMatrixAt(ev[4], fm); target.mesh.instanceMatrix.needsUpdate = true;
    }
    else if (f >= 1) { if (ev.fc) fallDrop(ev.fc); setTreeMatrix(target, ev[4], fm); }   // at rest: back in its group, fallen
    else { if (!ev.fc) { ev.fc = fallCaster(target, ev[4]); ev.fc.ev = ev; } fallPose(ev.fc, fm); }
    return f >= 1;
  }
  function stepDestruction(t) {
    if (t < dTime) resetDestruction();
    dTime = t;
    while (dApplied < dEvents.length && dEvents[dApplied][0] <= t) {
      var ev = dEvents[dApplied++], type = ev[2];
      if (type === 1 && ev[5] === 2) {   // 21.11: a map scenario's model addressed by its visual record
        var vr = visRecs[ev[3]];
        if (vr) { vr.dead[ev[4]] = (vr.dead[ev[4]] | (1 << 23)) >>> 0; if (vr.mesh) vr.mesh.geometry.attributes.iDead.needsUpdate = true; visTouched(vr); }
      } else if (type === 0 || type === 1) {
        var e = objRecs[ev[3]];
        // 28.11 after 1.39: a module that fell with its carrier (7th field 1) goes into the gone-mask, not the destroyed one
        var bit = type === 1 ? 23 : ev[5], mask = type === 0 && ev[6] === 1 ? 'gone' : 'dead', attr = mask === 'gone' ? 'iGone' : 'iDead';
        if (e) {
          e[mask][ev[4]] = (e[mask][ev[4]] | (1 << bit)) >>> 0;
          if (e.mesh) e.mesh.geometry.attributes[attr].needsUpdate = true;
        }
        var vo = visOf(ev[3], ev[4]);
        if (vo) { vo.r[mask][vo.k] = (vo.r[mask][vo.k] | (1 << bit)) >>> 0; vo.r.mesh.geometry.attributes[attr].needsUpdate = true; visTouched(vo.r); }
      } else if (type === 2 || type === 3) {
        if (!poseFall(ev, t)) falling.push(ev);
      } else if (type === 4) {
        var r = treeRecs[ev[3]];
        if (r) setTreeMatrix(r, ev[4], HIDDEN);
      }
    }
    falling = falling.filter(function (ev) { return !poseFall(ev, t); });
  }

  // ------------------------------------------------------------------ round 5f: the breaking's flash
  // While a change the battle file records is fresh (FLASH_S after its time) a box outline marks its object, drawn over
  // everything, so a change under a vehicle's hull is seen. 29.11 (the user on 1.40: not clear what it is for): the
  // destruction list - Settings > destruction list, its panel, its rows' seek-and-look - is gone; the breaking is drawn as
  // before (MB.destruction's events drive the scene), the flash keeps its one pulse per change (buildDestrPulses).
  var FLASH_S = 1.2, flashOn = true, dRows = [], flashBoxes = [], flashGeo = null, flashMat = null;
  function destrName(ev) {
    if (ev[2] >= 3) { var tr = treeRecs[ev[3]]; return tr ? tr.kind.name : 'plant'; }
    if (ev[2] === 1 && ev[5] === 2) { var vr = visRecs[ev[3]]; return vr ? vr.rec.name.replace(/^hd_/, '') : '?'; }
    var r = mapData.objects[ev[3]]; if (!r) return '?';
    return r.name.replace(/^hd_/, '') + (ev[2] === 0 ? ' (module ' + (ev[5] + 1) + ')' : '');
  }
  // the event's object: placement matrix and its local box (visual model's, else the tree kind's, else 3 m)
  function destrBox(ev) {
    var base, lo, hi;
    if (ev[2] >= 3) {
      var tr = treeRecs[ev[3]]; if (!tr) return null; base = tr.base[ev[4]];
      var k = tr.kind; lo = k.lo || [-1.5, 0, -1.5]; hi = k.hi || [1.5, 6, 1.5];
    } else if (ev[2] === 1 && ev[5] === 2) {
      var vr = visRecs[ev[3]]; if (!vr) return null; base = vr.base[ev[4]]; lo = vr.rec.pmin; hi = vr.rec.pmin.map(function (v, i) { return v + vr.rec.prange[i]; });
    } else {
      var vo = visOf(ev[3], ev[4]), e = objRecs[ev[3]];
      if (vo) { base = vo.r.base[vo.k]; lo = vo.r.rec.pmin; hi = vo.r.rec.pmin.map(function (v, i) { return v + vo.r.rec.prange[i]; }); }
      else if (e) { base = e.base[ev[4]]; lo = [-1.5, 0, -1.5]; hi = [1.5, 3, 1.5]; }
      else return null;
    }
    return { base: base, lo: lo, hi: hi };
  }
  // the breaking's flash pulses: each change the battle file records once (repeats of an already applied item left out)
  function buildDestrPulses() {
    var seen = {}; dRows = [];
    dEvents.forEach(function (ev) {
      var key = ev[2] === 1 && ev[5] >= 1 ? 'scenario:' + ev[0] : ev[2] + ':' + ev[3] + ':' + ev[4] + ':' + (ev[2] === 0 ? ev[5] : '');
      if (seen[key]) return; seen[key] = 1;
      dRows.push({ ev: ev });
    });
  }
  function flashBox(n) {
    if (!flashGeo) {
      flashGeo = new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1));
      flashMat = new T.LineBasicMaterial({ color: 0xffe14a, depthTest: false, transparent: true });
    }
    var L = flashBoxes[n];
    if (!L) { L = new T.LineSegments(flashGeo, flashMat.clone()); L.renderOrder = 999; L.matrixAutoUpdate = false; L.visible = false; root.add(L); flashBoxes[n] = L; }  // root: game coordinates (z mirrored)
    return L;
  }
  // FIRST SIGHT WITHOUT A STALL (23.11, outputs/stutter-audit-2026-11-23.md, candidate 7): three.js compiles a program at an
  // object's first draw - a hit mark, a destruction's flash box, a later configuration's vehicle stalled the frame they first
  // appeared in. Once the scene is built they are made visible for one compile of the scene (compileAsync: the GPU's own
  // parallel compile where it has one) and hidden again at once
  function warmPrograms() {
    var shown = [];
    function show(o) { if (o && !o.visible) { o.visible = true; shown.push(o); } }
    try {
      vehicles.forEach(function (r) { r.parts.forEach(function (p) { show(p.group); }); });
      if (vehicles[0] && vehicles[0].part) { var gh = vehicles[0].part; show((gh.ghost || (gh.ghost = makeGhost(vehicles[0]))).group); }   // the ghosts' one program
      fxMarkMeshes.forEach(show); show(flashBox(0));
      if (renderer.compileAsync) renderer.compileAsync(scene, camera).catch(function () {}); else renderer.compile(scene, camera);
    } catch (e) { console.warn('Bullba Replays: shader warm-up failed: ' + (e && e.message || e)); }
    shown.forEach(function (o) { o.visible = false; });
    requestRender();
  }
  function stepFlash(time) {
    var n = 0;
    if (flashOn) for (var i = 0; i < dRows.length; i++) {
      var ev = dRows[i].ev; if (ev[0] > time || time >= ev[0] + FLASH_S || (ev[1] && ev[0] <= 0.01)) continue;
      var b = dRows[i].box || (dRows[i].box = destrBox(ev) || 0); if (!b) continue;
      var L = flashBox(n);
      var pad = 0.3, s = [b.hi[0] - b.lo[0] + pad, b.hi[1] - b.lo[1] + pad, b.hi[2] - b.lo[2] + pad];
      L.matrix.copy(b.base).multiply(tmpM.makeTranslation((b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2))
        .multiply(tmpR.makeScale(s[0], s[1], s[2]));
      L.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, (time - ev[0]) / FLASH_S)));  // one soft pulse per event
      L.matrixWorldNeedsUpdate = true; L.visible = true; n++;
    }
    for (var j = n; j < flashBoxes.length; j++) flashBoxes[j].visible = false;
  }
  // ------------------------------------------------------------------ mode objects
  var TEAM_COLOR = { own: 0xe0b44a, ally: 0x58b04a, enemy: 0xc8463c, dead: 0x3a3a3a };
  // vehicle marker (round 7; round 10: subdued, the user: the markers outshone the vehicles): MARKER_W x MARKER_H screen px
  // at a 720 px tall view (the size follows the view's height, as before), drawn MARKER_PX times finer; MARKER_K turns px
  // into the sprite's scale for the 55 degree camera. Its bottom edge sits MARKER_GAP m above the model's top and
  // MARKER_LIFT px higher on screen, so a look from above does not lay it over the vehicle either.
  // The layout in those px (27.11, the owner: the HP number the classic way, on the bar): the nickname on top, the vehicle's
  // name alone below it, then the HP bar - thick enough to carry the HP number, which stands on it at the bar's middle; the
  // bar still shortens with the HP. The marker 23 px tall (20 before: the bar grew, the number left the name's line).
  // markerLayout (tests/test_marker_layout.cjs reads it from here to the "end markerLayout" line)
  function markerLayout(W) {
    var bar = { w: 52, h: 7.5, y: 15.5 }; bar.x = (W - bar.w) / 2;
    return { h: Math.ceil(bar.y + bar.h), nick: { y: 4, size: 7 }, name: { y: 11.5, size: 7.5 }, bar: bar, num: { x: W / 2, y: bar.y + bar.h / 2, size: 7 } };
  }
  // end markerLayout
  var MARKER_W = 104, MARKER_H = markerLayout(MARKER_W).h, MARKER_PX = 3, MARKER_K = 2 * Math.tan(55 / 2 * Math.PI / 180) / 720, MARKER_GAP = 2.5, MARKER_LIFT = 8;
  var MARKER_COL = { own: { name: '#d8c78f', bar: 'rgba(200,168,84,.75)' }, ally: { name: '#b2cfa4', bar: 'rgba(104,160,84,.75)' }, enemy: { name: '#e2aa9f', bar: 'rgba(190,92,78,.75)' } };
  // the markers' strength (29.11, the user on 1.40: "even at 100 % it is only just enough"): the sprite is drawn whole - no
  // opacity factor over it (Settings > marker opacity, 1.40's, is gone; a value 1.40 stored is ignored: the settings store
  // restores only the controls the page has) and no fog (a constant-size mark over the scene, not a thing in it: three's
  // default fog on a sprite washed far markers into the sky). What is see-through is the canvas's own design: the outlines
  // (.45), the bar's empty part (.4) and its team fill (.75), the nickname's and the number's light grey (MARKER_NICK, MARKER_NUM)
  var MARKER_NICK = 'rgba(225,228,232,.86)', MARKER_NUM = 'rgba(225,228,232,.72)';
  // `ghost` (22.12, makeGhost): the marker over a ghost, on its own canvas - a wreck's quiet names, and in the bar's place its
  // words (how long ago the vehicle was there)
  function drawMarker(r, hp, ghost) {
    var c = (ghost || r).canvas, ctx = c.getContext('2d'), k = MARKER_PX, W = MARKER_W * k, col = MARKER_COL[r.role] || MARKER_COL.ally, L = markerLayout(MARKER_W);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    function fit(text, width) { while (text.length > 3 && ctx.measureText(text).width > width) text = text.slice(0, -2) + '…'; return text; }
    function line(text, y, color) { ctx.lineWidth = k; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.strokeText(text, W / 2, y); ctx.fillStyle = color; ctx.fillText(text, W / 2, y); }
    // the player's nickname on top (when the battle file names him), small and dim
    // 22.12 (the user: whose wreck it is): over a wreck the names alone, quieter (rows.css --mute), no HP bar
    ctx.globalAlpha = r.dead || ghost ? +cssColour('--mute', '.55') || 0.55 : 1;
    ctx.font = (L.nick.size * k) + 'px system-ui,Segoe UI,Arial,sans-serif';
    if (r.v.player) line(fit(String(r.v.player), W - 4 * k), L.nick.y * k, MARKER_NICK);
    // the vehicle's short name alone, in the team's colour
    ctx.font = '600 ' + (L.name.size * k) + 'px system-ui,Segoe UI,Arial,sans-serif';
    line(fit(tileOf(r).name || '', W - 4 * k), L.name.y * k, col.name);
    if (ghost && ghost.words) { ctx.font = (L.num.size * k) + 'px system-ui,Segoe UI,Arial,sans-serif'; line(ghost.words, L.num.y * k, MARKER_NICK); }
    ctx.globalAlpha = 1;
    if (r.dead || ghost) return;
    // the HP bar under it: the dark empty part, the team's fill as long as the HP is of the vehicle's full HP
    var b = L.bar, bw = b.w * k, bh = b.h * k, bx = b.x * k, by = b.y * k, f = maxHp(r) > 0 && Number.isFinite(hp) ? Math.max(0, Math.min(1, hp / maxHp(r))) : 0;
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = col.bar; ctx.fillRect(bx, by, bw * f, bh);
    // the HP number on the bar, in the nickname's light grey with the marker's dark outline: apart from the fill's team
    // colour, and read over the filled part and the empty part alike ('?': the record does not know the HP)
    ctx.font = '600 ' + (L.num.size * k) + 'px system-ui,Segoe UI,Arial,sans-serif';
    line(Number.isFinite(hp) ? String(Math.max(0, Math.round(hp))) : '?', L.num.y * k, MARKER_NUM);
  }
  function buildMode(mode, ownTeam) {
    function teamColor(team) { return team === ownTeam ? TEAM_COLOR.ally : (team ? TEAM_COLOR.enemy : 0xe8e8e8); }
    function flag(x, y, z, color, label) {
      var g = new T.Group(); g.position.set(x, y, z);
      var pole = new T.Mesh(new T.CylinderGeometry(0.25, 0.25, 16, 8), new T.MeshLambertMaterial({ color: 0xdddddd }));
      pole.position.y = 8; pole.castShadow = true; g.add(pole);
      var fl = new T.Mesh(new T.PlaneGeometry(6, 3.6), new T.MeshLambertMaterial({ color: color, side: T.DoubleSide }));
      fl.position.set(3, 14, 0); fl.castShadow = true; g.add(fl);
      var disc = new T.Mesh(new T.RingGeometry(3.5, 5, 32), new T.MeshBasicMaterial({ color: color, side: T.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2; disc.position.y = 0.4; g.add(disc);
      g.userData.label = label;
      layers.mode.add(g);
    }
    mode.bases.forEach(function (b) { flag(b.x, b.y, b.z, teamColor(b.team), 'base team ' + b.team); });
    if (mode.controlPoint) flag(mode.controlPoint.x, mode.controlPoint.y, mode.controlPoint.z, 0xf2f2f2, 'control point');
    var tri = new T.ConeGeometry(1.6, 0.6, 3); tri.rotateX(Math.PI / 2);
    mode.spawns.forEach(function (s) {
      var big = s.kind === 'arena_defs';
      var m = new T.Mesh(big ? new T.CylinderGeometry(9, 9, 0.4, 24, 1, true) : tri,
        new T.MeshBasicMaterial({ color: teamColor(s.team), transparent: true, opacity: big ? 0.55 : 0.9, side: T.DoubleSide, depthWrite: false }));
      m.position.set(s.x, s.y + 0.5, s.z); if (!big && s.yaw != null) m.rotation.y = s.yaw;
      layers.mode.add(m);
    });
    // 19.11: the base / control point circles of this gameplay from the map's own file (space.bin WTCP: centre, radius,
    // team - build.wtcp_circles, mapbuild circles): a ring of that radius on the ground in the team's colour, neutral
    // for a control point (team 0); a map with no record for its mode keeps the centre flags alone
    var rings = mode.circles || [];
    rings.forEach(function (c) {
      groundRing(c.x, c.z, c.radius - RING_WIDTH, c.radius, teamColor(c.team)).userData = { circle: true, team: c.team, radius: c.radius };
    });
    $('capture-info').textContent = rings.length ? 'capture circle: ' + rings.map(function (c) { return c.radius.toFixed(0); }).join(', ') + ' m (from the map file)' :
      'no capture circle for this map and mode in the game files - centre flag only';
  }
  // 12.12-13.12 (BACKLOG 142, outputs/onslaught-points-2026-12-12.md): Onslaught's points of interest from the replay
  // (battle.js: points, pointStates, pointUses). Each point: a ring of its radius drawn as the base circle is (groundRing),
  // one neutral colour for every kind; the kind told by the game's own marker (web/icons/poi: its disc and the kind's icon,
  // tools/extract_crit_icons.py) standing above the ring's centre at a fixed screen size like the vehicles' markers - a
  // ground picture would be a few pixels from the usual camera height. Over time: while captured, an arc inside the ring
  // and round the marker grows with the capture's progress in the capturer's team colour; recharging, the ring and the
  // marker dim and the marker counts the seconds left. An artillery strike (pointUses with a place): its circle (POI_ACTION
  // radius) in the user's team colour from the launch, filled at the landing (launch + delay), fading over 1 s. A radar
  // used by a named vehicle: the recon marker over that vehicle for the action's duration. The marks are DOM images over
  // the canvas (a file:// image painted into WebGL would taint it), placed after each render (placePointMarks).
  var POI_RING = 0xe8e8e8, POI_MARK_H = 9, POI_MARK_PX = 34, POI_FADE = 1;
  var poiDraw = { list: [], strikes: [], recons: [], states: [], layer: null };
  function poiCss(c) { return '#' + ('00000' + c.toString(16)).slice(-6); }
  function poiTeamColor(id) { var r = fxById[id]; return r ? TEAM_COLOR[r.role] || POI_RING : POI_RING; }
  function poiMark(type) {   // a marker element: the progress disc behind, the game's disc, the kind's icon, the seconds
    var box = document.createElement('div'), s = POI_MARK_PX;
    box.style.cssText = 'position:absolute;left:0;top:0;width:' + s + 'px;height:' + s + 'px;display:none;pointer-events:none';
    var ring = document.createElement('div');
    ring.style.cssText = 'position:absolute;left:-3px;top:-3px;width:' + (s + 6) + 'px;height:' + (s + 6) + 'px;border-radius:50%';
    box.appendChild(ring);
    ['poiMarkerBack', 'poiMarkerIcon_' + type].forEach(function (n) {
      var im = document.createElement('img'); im.src = 'icons/poi/' + n + '.png'; im.alt = '';
      im.style.cssText = 'position:absolute;left:0;top:0;width:' + s + 'px;height:' + s + 'px'; box.appendChild(im);
    });
    var secs = document.createElement('div');
    secs.style.cssText = 'position:absolute;left:-10px;right:-10px;top:' + (s + 1) + 'px;text-align:center;font:600 11px system-ui,Segoe UI,Arial,sans-serif;color:#e8e8e8;text-shadow:0 0 2px #000,0 0 2px #000';
    box.appendChild(secs);
    poiDraw.layer.appendChild(box);
    return { box: box, ring: ring, secs: secs };
  }
  function buildPoints(battle) {
    if (poiDraw.layer) poiDraw.layer.remove();
    poiDraw = { list: [], strikes: [], recons: [], states: battle.pointStates || [], layer: document.createElement('div') };
    // over the canvas only (clipped to it, placePointMarks), next after it so the page's panels stay above the marks
    poiDraw.layer.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
    var cv = renderer.domElement; cv.parentNode.insertBefore(poiDraw.layer, cv.nextSibling);
    var at = fieldsAt(battle.pointFields), au = fieldsAt(battle.pointUseFields);
    (battle.points || []).forEach(function (p) {
      var type = p[at.type], r = p[at.radius], x = p[at.x], z = p[at.z];
      var ring = groundRing(x, z, r - RING_WIDTH, r, POI_RING);
      ring.userData = { point: true, kind: PlaybackBattle.POI_KINDS[type] || 'type ' + type, radius: r };
      var arc = groundRing(x, z, r - 3 * RING_WIDTH, r - RING_WIDTH, POI_RING); arc.visible = false;
      poiDraw.list.push({ id: p[at.id], type: type, ring: ring, arc: arc, arcN: arc.geometry.index.count,
        at: new T.Vector3(x, (heightAt ? heightAt(x, z) : p[at.y]) + POI_MARK_H, z), mark: poiMark(type), state: null });
    });
    (battle.pointUses || []).forEach(function (u) {
      var type = u[au.type], act = PlaybackBattle.POI_ACTION[type] || {};
      if (u[au.x] != null && act.radius) {
        var col = poiTeamColor(u[au.vehicle]), R = act.radius, rim = groundRing(u[au.x], u[au.z], R - 1.5 * RING_WIDTH, R, col), fill = [];
        for (var k = 0; k < 5; k++) fill.push(groundRing(u[au.x], u[au.z], k * R / 5, (k + 1) * R / 5, col));   // follows the ground ring by ring
        rim.visible = false; fill.forEach(function (m) { m.visible = false; });
        poiDraw.strikes.push({ t: u[au.t], land: u[au.t] + (act.delay || 0), rim: rim, fill: fill });
      } else if (u[au.vehicle] > 0 && act.duration) {
        poiDraw.recons.push({ t: u[au.t], end: u[au.t] + act.duration, vehicle: u[au.vehicle], mark: poiMark(type) });
      }
    });
  }
  function fieldsAt(F) { var at = {}; (F || []).forEach(function (f, i) { at[f] = i; }); return at; }
  // the points' state, the strikes and the radar uses at time `time` (called by step)
  function stepPoints(time) {
    var S = poiDraw.states;
    poiDraw.list.forEach(function (p) {
      // capturing with no progress sent (the capturer out of the recorder's view): the whole arc faint - captured, how far
      // not recorded
      var s = PlaybackBattle.poiStateAt(S, p.id, time), status = s ? s[2] : 1, cool = status === 3, capt = status === 2;
      var known = capt && s[3] > 0, col = capt ? poiTeamColor(s[4]) : POI_RING, frac = known ? Math.min(1, s[3] / 100) : 1;
      p.ring.material.opacity = cool ? 0.3 : 0.9;
      p.arc.visible = capt;
      if (capt) { p.arc.material.color.setHex(col); p.arc.material.opacity = known ? 0.9 : 0.35; p.arc.geometry.setDrawRange(0, Math.round(p.arcN * frac / 6) * 6); }
      p.mark.box.style.opacity = cool ? '0.45' : '1';
      p.mark.ring.style.background = !capt ? 'none' : known ? 'conic-gradient(' + poiCss(col) + ' ' + (frac * 360).toFixed(1) + 'deg, rgba(0,0,0,.35) 0)' :
        poiCss(col) + '59';
      var left = cool && s[5] > 0 ? Math.max(0, Math.ceil(s[5] - time)) : null;
      p.mark.secs.textContent = left != null ? left + ' s' : '';
    });
    poiDraw.strikes.forEach(function (k) {
      var aiming = time >= k.t && time < k.land, age = time - k.land, landed = age >= 0 && age < POI_FADE;
      k.rim.visible = aiming || landed; k.rim.material.opacity = aiming ? 0.9 : 0.9 * (1 - age / POI_FADE);
      k.fill.forEach(function (m) { m.visible = landed || aiming; m.material.opacity = landed ? 0.55 * (1 - age / POI_FADE) : 0.12; });
    });
  }
  // the DOM marks onto the screen after a render: each point's marker above its centre, a radar user's marker above his
  // drawn vehicle; none while a shot view is open or the mode layer is off
  var poiV = new T.Vector3();
  function placePointMarks() {
    if (!poiDraw.layer) return;
    var off = !layers.mode.visible || !!(shotView && shotView.active()), rect = renderer.domElement.getBoundingClientRect(), L = poiDraw.layer.style;
    L.left = rect.left + 'px'; L.top = rect.top + 'px'; L.width = rect.width + 'px'; L.height = rect.height + 'px';
    function put(m, p) {
      if (off || !p) { m.box.style.display = 'none'; return; }
      poiV.copy(p).project(camera);
      if (poiV.z > 1 || poiV.z < -1 || Math.abs(poiV.x) > 1.1 || Math.abs(poiV.y) > 1.1) { m.box.style.display = 'none'; return; }
      m.box.style.display = 'block';
      m.box.style.transform = 'translate(' + ((poiV.x + 1) / 2 * rect.width - POI_MARK_PX / 2).toFixed(1) + 'px,' +
        ((1 - poiV.y) / 2 * rect.height - POI_MARK_PX).toFixed(1) + 'px)';
    }
    poiDraw.list.forEach(function (p) { put(p.mark, p.at); });
    poiDraw.recons.forEach(function (u) {
      var r = fxById[u.vehicle], g = r && r.visible && r.part && r.part.group;
      var on = t >= u.t && t < u.end && g;
      if (on) { poiV.copy(g.position); poiV.y += 12; u.mark.ring.style.background = poiCss(poiTeamColor(u.vehicle)); }
      put(u.mark, on ? poiV.clone() : null);
    });
  }
  var RING_WIDTH = 1.0;  // m, inward from the radius (the game's ring is a thin textured annulus; its width on screen not measured)
  function drawnCircles() {  // the rings drawn (for the checks): team and radius of each
    return layers.mode.children.filter(function (m) { return m.userData && m.userData.circle; }).map(function (m) { return { team: m.userData.team, radius: m.userData.radius }; });
  }
  function groundRing(x, z, r0, r1, color) {
    var N = 256, pos = [], idx = [];
    r1 = Math.max(r1, r0 + 0.8);
    for (var i = 0; i <= N; i++) {
      var a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      [r0, r1].forEach(function (r) { var px = x + c * r, pz = z + s * r; pos.push(px, (heightAt ? heightAt(px, pz) : 0) + 0.35, pz); });
      if (i < N) { var k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    var m = new T.Mesh(g, new T.MeshBasicMaterial({ color: color, side: T.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4 }));
    layers.mode.add(m);
    return m;
  }

  // ------------------------------------------------------------------ round 13: vehicles drawn as Bullba Hits draws them
  // What makes Hits' parts view read well (outputs/render-compare-2026-11-19.md §3), without its heat map and without its
  // camera-side light (the user, 19.11: a vehicle sits in the map's light like everything else - the scene's sun, sky
  // and shadows, as before round 13): flat faces with Hits' own visual normals (BullbaScreenArmor.visualNormals:
  // smoothed only inside one group and below 35 degrees, so plates stay plates), one grey-blue tone per part (viewer.js
  // baseColors / partColor: chassis, hull, turret, gun), and Hits' 1 px dark seams (.05,.07,.09 at 60 %) where one
  // collision group meets another or a face has no neighbour - drawn in the same pass from a per-corner edge attribute,
  // no extra draw. Unlike Hits the outer layer (tracks, wheels, spaced screens: viewer.js externalLayer) is opaque, a
  // greyer, darker shade of its part.
  // The team: the markers and the rows tell it, as in the game; the "team tint" slider mixes the model toward its team
  // colour (0 the neutral Hits look, the default; 1 the team colour of before), and the halo takes the model's colour
  // (hitsHaloColor), so it is neutral when the model is. Destroyed: a burnt charcoal (WRECK), the part tones still apart.
  function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  // viewer.js baseColors, the same sRGB figures made linear the same way (viewer.js linear); not exported by viewer.js
  var HITS_PART = [[.38, .46, .54], [.65, .73, .8], [.75, .83, .87], [.55, .65, .72]].map(function (c) { return c.map(srgbToLinear); });
  // round 14 (the user in the game, 19.11: light blue and too bright, unnatural for a tank): Hits' tones are a light
  // grey-blue (sRGB blue 0.15 above red, hull 0.73 bright) made for Hits' dark background and camera-side light; under the
  // map's sun and sky they come out pale blue. Now the model's colour is a chosen base (a preset, sRGB, mid luminance,
  // low saturation) times a brightness; Hits' part tones stay as each part's brightness against the hull's (chassis
  // darker, turret lighter, gun between), the outer layer greyer and darker, the groups a shade apart and the seams.
  // 29.11 (the user): two choices - steel grey or each nation's paint (khaki, dark green, panzer grey gone; a stored one is
  // not an option of the select any more, so the settings store keeps the default, by nation)
  var VEHICLE_COLORS = { steel: [0.45, 0.46, 0.47] };
  // The game's own base paint of each nation (19.11): scripts/item_defs/customization/default.xml, the first colour of
  // the nation's list - what every tech-tree vehicle wears (outputs/nation-paint-colours-2026-11-19.md); sRGB.
  var NATION_COLORS = { ussr: [0.298, 0.298, 0.235], germany: [0.353, 0.353, 0.353], usa: [0.412, 0.384, 0.302],
    china: [0.239, 0.322, 0.247], france: [0.200, 0.286, 0.294], uk: [0.459, 0.439, 0.365], japan: [0.255, 0.302, 0.220],
    czech: [0.318, 0.290, 0.235], sweden: [0.243, 0.267, 0.212], poland: [0.310, 0.286, 0.204], italy: [0.502, 0.443, 0.325] };
  // N7 (19.11, the user in 1.13: a wreck looked painted in Germany's grey - the old dead tone, a neutral linear 0.083, was
  // that paint's family): a destroyed vehicle's hull tone, linear - a burnt charcoal with a rust cast (sRGB about
  // #2d241d), a third of the darkest nation paint's luminance; the part tones still multiply it
  // S1 (19.11, the user in 1.16): a wreck is a corpse - near black and neutral, no brown; sRGB about #1e1e1e, light enough
  // for the lighting and the seams to keep it reading as a model
  var WRECK = [0.013, 0.013, 0.013];
  var LUM = function (c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  var HITS_TONE = HITS_PART.map(function (c) { return LUM(c) / LUM(HITS_PART[1]); });
  var hitsTintU = { value: 0 }, hitsBaseU = { value: new T.Vector3() }, HITS_SEAM = [0.05, 0.07, 0.09, 0.6];
  function setVehicleColor() {
    var sel = $('sel-vcolor').value, key = VEHICLE_COLORS[sel] ? sel : 'steel', c = VEHICLE_COLORS[key], k = +$('rng-vbright').value;
    hitsBaseU.value.set(srgbToLinear(c[0]) * k, srgbToLinear(c[1]) * k, srgbToLinear(c[2]) * k);
    // each vehicle's own base: the preset, or with 'nation' its nation's paint (a nation not in the table: the grey)
    vehicles.forEach(function (rec) { rec.parts.forEach(function(r){
      var n = sel === 'nation' ? NATION_COLORS[String(r.life.type).split(':')[0]] : null, b = r.mat.userData.u.uBase.value;
      if (n) b.set(srgbToLinear(n[0]) * k, srgbToLinear(n[1]) * k, srgbToLinear(n[2]) * k); else b.copy(hitsBaseU.value);
    }); });
    $('vbright-v').textContent = k.toFixed(2);
    if (typeof poseHalo === 'function' && vehicles.length) poseHalo();
  }
  // the halo's colour of a vehicle: its hull tone mixed toward its team colour as the model is
  function hitsHaloColor(r, out) {
    var c = r.mat.userData.u.uTeam.value, h = r.mat.userData.u.uBase.value, k = hitsTintU.value;
    return out.set(h.x + (c.r - h.x) * k, h.y + (c.g - h.y) * k, h.z + (c.b - h.z) * k);
  }
  function setTeamTint(k) {
    if (k != null) $('rng-tint').value = k;
    hitsTintU.value = +$('rng-tint').value; $('tint-v').textContent = hitsTintU.value.toFixed(2);
    if (typeof poseHalo === 'function' && vehicles.length) poseHalo();
  }
  // P positions (xyz per vertex), I indices, G group per vertex and gt [part id, outer] per group (build.py geo), or
  // none (an older file, a box): every face then the part `part`
  function hitsGeometry(P, I, G, gt, part) {
    var nf = I.length / 3, pos = new Float32Array(nf * 9), nor = new Float32Array(nf * 9), ids = new Float32Array(nf * 3);
    var col = new Float32Array(nf * 9), seam = new Float32Array(nf * 9), fg = new Int32Array(nf), f, k, j;
    var ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, l;
    for (f = 0; f < nf; f++) {
      var a = I[f * 3], b = I[f * 3 + 1], c = I[f * 3 + 2], o = f * 9;
      pos[o] = P[a * 3]; pos[o + 1] = P[a * 3 + 1]; pos[o + 2] = P[a * 3 + 2];
      pos[o + 3] = P[b * 3]; pos[o + 4] = P[b * 3 + 1]; pos[o + 5] = P[b * 3 + 2];
      pos[o + 6] = P[c * 3]; pos[o + 7] = P[c * 3 + 1]; pos[o + 8] = P[c * 3 + 2];
      ax = pos[o + 3] - pos[o]; ay = pos[o + 4] - pos[o + 1]; az = pos[o + 5] - pos[o + 2];
      bx = pos[o + 6] - pos[o]; by = pos[o + 7] - pos[o + 1]; bz = pos[o + 8] - pos[o + 2];
      nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx; l = Math.hypot(nx, ny, nz) || 1;
      for (k = 0; k < 3; k++) { nor[o + k * 3] = nx / l; nor[o + k * 3 + 1] = ny / l; nor[o + k * 3 + 2] = nz / l; }
      fg[f] = G ? G[a] : 0; ids[f * 3] = ids[f * 3 + 1] = ids[f * 3 + 2] = fg[f];
    }
    var SA = window.BullbaScreenArmor, vis = SA && SA.visualNormals ? SA.visualNormals(pos, nor, ids) : nor;
    // the seams: corners welded across groups (1 mm); an edge is a seam when its faces are not all of one group, or it
    // has one face only. Per corner a vec3: component k is the corner's barycentric k plus 0 when the edge opposite
    // corner k is a seam, plus 10 when it is not - the fragment's distance to the nearest seam edge in pixels is then
    // min(v / fwidth(v)).
    var weld = new Map(), vid = new Int32Array(nf * 3), nv = 0, edges = new Map();
    for (k = 0; k < nf * 3; k++) {
      var key = Math.round(pos[k * 3] * 1000) + ',' + Math.round(pos[k * 3 + 1] * 1000) + ',' + Math.round(pos[k * 3 + 2] * 1000);
      var w = weld.get(key); if (w === undefined) { w = nv++; weld.set(key, w); } vid[k] = w;
    }
    weld.clear();
    function ekey(p, q) { return p < q ? p * nv + q : q * nv + p; }
    for (f = 0; f < nf; f++) for (k = 0; k < 3; k++) {
      var e = ekey(vid[f * 3 + (k + 1) % 3], vid[f * 3 + (k + 2) % 3]), rec = edges.get(e);
      if (!rec) edges.set(e, { n: 1, g: fg[f], mixed: false }); else { rec.n++; if (rec.g !== fg[f]) rec.mixed = true; }
    }
    for (f = 0; f < nf; f++) {
      var off = [0, 0, 0];
      for (k = 0; k < 3; k++) { var r = edges.get(ekey(vid[f * 3 + (k + 1) % 3], vid[f * 3 + (k + 2) % 3])); off[k] = r.n === 1 || r.mixed ? 0 : 10; }
      // round 14: the colour attribute is (part tone x group shade, outer layer 0/1, 0); the base colour is the shader's
      var info = gt && gt[fg[f]], pid = info ? info[0] : part, outer = info && info[1] ? 1 : 0;
      var h = Math.sin((fg[f] + 1) * 12.9898) * 43758.5453, jit = 1 + 0.035 * (2 * (h - Math.floor(h)) - 1);  // groups a shade apart
      var cc = [HITS_TONE[pid > 0 ? pid % 4 : 0] * jit, outer, (pid > 0 ? pid % 4 : 0) === 0 ? 1 : 0];  // blue = 1: the running gear (chassis, tracks, wheels) - bare metal, not paint  // viewer.js partColor: track pairs (4) and wheels (-1) take the chassis'
      for (k = 0; k < 3; k++) for (j = 0; j < 3; j++) {
        col[f * 9 + k * 3 + j] = cc[j];
        seam[f * 9 + k * 3 + j] = (j === k ? 1 : 0) + off[j];
      }
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(vis, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setAttribute('aSeam', new T.BufferAttribute(seam, 3));
    g.userData.groupTable = !!gt;
    g.computeBoundingSphere();
    return g;
  }
  function vehicleGeometry(m, part) { return hitsGeometry(m.vmin ? deq(m.v, m.vmin, m.vrange) : f32(m.v), m.i32 ? u32(m.i) : u16(m.i), m.gv ? u16(m.gv) : null, m.gt || null, part); }
  // one material per vehicle (its team and its death are its own uniforms), one program for all
  function hitsMaterial(team) {
    var mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    var u = mat.userData.u = { uTeam: { value: new T.Color(team) }, uTint: hitsTintU, uBase: { value: hitsBaseU.value.clone() }, uDead: { value: 0 } };
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'attribute vec3 aSeam;\nvarying vec3 vSeam;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSeam = aSeam;');
      // the colour only (base x part tone, outer layer, tint, death, seams); the scene's lights and shadows then light it as any other object
      sh.fragmentShader = 'uniform vec3 uTeam;\nuniform float uTint;\nuniform vec3 uBase;\nuniform float uDead;\nvarying vec3 vSeam;\n' + sh.fragmentShader.replace(
        '#include <color_fragment>', ['#include <color_fragment>',
          'vec3 hc = uBase * diffuseColor.r;',
          'float hl = dot(hc, vec3(0.2126, 0.7152, 0.0722));',
          'if (diffuseColor.g > 0.5) { hc = mix(hc, vec3(hl), 0.55) * 0.78; hl *= 0.78; }',
          // 19.11 (the user): the running gear and the screens are metal rather than body paint - a grey steel mixed in
          'float hm = max(diffuseColor.b > 0.5 ? 0.6 : 0.0, diffuseColor.g > 0.5 ? 0.4 : 0.0);',
          'hc = mix(hc, vec3(0.080, 0.084, 0.090) * diffuseColor.r, hm);',  // the outer layer: greyer and darker than its part
          'hc = mix(hc, uTeam, uTint);',
          'hc = mix(hc, vec3(' + WRECK.join(', ') + ') * diffuseColor.r * (diffuseColor.g > 0.5 ? 0.78 : 1.0), uDead);',  // destroyed: the wreck's colour (WRECK), whatever the base
          'vec3 hd = vSeam / max(fwidth(vSeam), vec3(1e-6));',
          'float hk = 1.0 - smoothstep(0.35, 1.0, min(min(hd.x, hd.y), hd.z));',
          'diffuseColor.rgb = mix(hc, vec3(' + HITS_SEAM.slice(0, 3).join(', ') + '), ' + HITS_SEAM[3] + ' * hk);'].join('\n ')).replace(
        // A3 (23.11, the user in 1.30 on Fisherman's Bay: every wreck maroon-brown): the map's sun colour (environment.xml
        // sunLightColor, 1 / 0.73 / 0.56 there) tints a near-black albedo brown once lit. A wreck keeps the light's
        // brightness (its shading, shadows, seams) but none of its hue: the lit colour made grey by its luminance
        '#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722))), uDead);');
      if (sh.fragmentShader.indexOf('0.0722))), uDead);') < 0) console.warn('wreck: three.js lambert chunk not patched');
    };
    mat.customProgramCacheKey = function () { return 'hits-vehicle16'; };
    return mat;
  }

  // ------------------------------------------------------------------ battle, vehicles
  var battle, vehicles = [], shots = [], tEnd = 0, tBattle = 0;
  // a vehicle marker's canvas, texture and sprite (drawMarker draws it); the caller puts it over its model
  function markerSprite() {
    var canvas = document.createElement('canvas'); canvas.width = MARKER_W * MARKER_PX; canvas.height = MARKER_H * MARKER_PX;
    var tex = new T.CanvasTexture(canvas); tex.colorSpace = T.SRGBColorSpace;
    var bar = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true, fog: false }));
    bar.scale.set(MARKER_W * MARKER_K, MARKER_H * MARKER_K, 1); bar.center.set(0.5, -MARKER_LIFT / MARKER_H); bar.renderOrder = 10;
    return { canvas: canvas, tex: tex, bar: bar };
  }
  function buildVehicles(b, models) {
    var own = b.vehicles.filter(function (v) { return v.own; })[0];
    var ownTeam = own ? own.team : 1;
    var geos = {};
    var box0 = new T.BoxGeometry(3.4, 2.2, 7); box0.translate(0, 1.1, 0);
    var box = hitsGeometry(box0.attributes.position.array, box0.index.array, null, null, 1);
    // BACKLOG 128 (22.11): one record per vehicle id, its battle object itself as `v` (never a copy); one drawn part per
    // span of its lives (PlaybackBattle.lives: a configuration of a life), shown one at a time by showLife. The part's
    // things (group, turret, gun, mat, md, bar, canvas, tex, foot) are read through the record (partGetters).
    b.vehicles.forEach(function (v) {
      var role = v.own ? 'own' : (v.team === ownTeam ? 'ally' : 'enemy');
      var rec = { v: v, role: role, pos: f32(v.pos), gunT: f32(v.gun), hp: f32(v.hp), parts: [], part: null,
        lastHp: null, visible: false, dead: false };
      rec.whole = { pos: rec.pos, np: v.np, gun: rec.gunT, ng: v.ng, hp: rec.hp, nh: v.nh };
      partGetters(rec);
      PlaybackBattle.lives(v).forEach(function (life) { rec.parts.push(buildPart(rec, life)); });
      rec.part = rec.parts[0] || null;
      vehicles.push(rec);
    });
    // 17.12 (J2): outside the game a vehicle read from the game files after the scene was built replaces its box (or a
    // prepared file of another client) in place - its parts drawn again, the colours, the muzzles and the list redone
    lateVehicles = function (key, md) {
      var changed = false;
      models[key] = md; delete geos[key];
      vehicles.forEach(function (rec) {
        rec.parts.forEach(function (p, i) {
          if ((p.life.key || p.life.type) !== key) return;
          var np = buildPart(rec, p.life);
          np.group.visible = p.group.visible; np.view = p.view;
          if (rec.veiled) { np.mat.colorWrite = false; np.mat.depthWrite = false; }
          if (p.group.parent) p.group.parent.remove(p.group);
          dropGhost(rec, p);   // its ghost, of the old model: made again when next shown
          rec.parts[i] = np; if (rec.part === p) rec.part = np; changed = true;
        });
      });
      if (!changed) return;
      setVehicleColor(); computeMuzzles(); renderList(true); requestRender();
    };
    function buildPart(rec, life) {
      var modelKey = life.key || life.type, md = models[modelKey] || { model: false }, role = rec.role;
      var mat = hitsMaterial(TEAM_COLOR[role]);
      var g = new T.Group(), turret = null, gun = null;
      function add(parent, geo) { var m = new T.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); }
      if (md.model) {
        var gg = geos[modelKey] || (geos[modelKey] = { hull: vehicleGeometry(md.hull, 1), turret: vehicleGeometry(md.turret, 2), gun: vehicleGeometry(md.gun, 3) });
        add(g, gg.hull);
        turret = new T.Group(); turret.position.fromArray(md.turretAt); add(turret, gg.turret); g.add(turret);
        gun = new T.Group(); gun.position.fromArray(md.gunAt); add(gun, gg.gun); turret.add(gun);
      } else {
        add(g, box);
      }
      // round 7: the marker over the vehicle, a constant size on screen (sizeAttenuation off); round 10: the nickname, the
      // vehicle's name, the HP bar with the HP number on it (27.11), half transparent; its bottom edge MARKER_GAP m above the model's top and
      // MARKER_LIFT px higher on screen (the sprite's centre below its own bottom edge)
      var marker = markerSprite(), canvas = marker.canvas, tex = marker.tex, bar = marker.bar; g.add(bar);
      layers.vehicles.add(g);
      // round 5d: the hull's footprint for the halo (its model's bounds in the vehicle's frame: x right, z forward)
      var hg = md.model ? geos[modelKey].hull : box; if (!hg.boundingBox) hg.computeBoundingBox();
      var bb = hg.boundingBox, top = bb.max.y;
      if (md.model) { var tg = geos[modelKey].turret; if (!tg.boundingBox) tg.computeBoundingBox(); top = Math.max(top, md.turretAt[1] + tg.boundingBox.max.y); }
      bar.position.set(0, top + MARKER_GAP, 0);
      var foot ={ cx: (bb.min.x + bb.max.x) / 2, cz: (bb.min.z + bb.max.z) / 2, hx: (bb.max.x - bb.min.x) / 2, hz: (bb.max.z - bb.min.z) / 2 };
      (function () { var P = hg.attributes.position, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, yl = bb.min.y + 0.15;
        for (var q = 0; q < P.count; q++) if (P.getY(q) < yl) { var X = P.getX(q), Z = P.getZ(q); if (X < x0) x0 = X; if (X > x1) x1 = X; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; }
        if (x1 > x0 && z1 > z0) { foot.kx = Math.max(Math.abs(x0 - foot.cx), Math.abs(x1 - foot.cx)); foot.kz = Math.max(Math.abs(z0 - foot.cz), Math.abs(z1 - foot.cz)); } else { foot.kx = foot.hx; foot.kz = foot.hz; } })();
      // a shadow-only block under the hull (not drawn): from 0.3 m below the lowest point of the hull model to 0.7 m above it,
      // over the footprint. The collision model's tracks do not seal the gap to the ground and the shadow offsets let light
      // through at the contact line - the ground under the sun-side track stayed lit and the vehicle seemed to float (the user's case)
      var skirt = new T.Mesh(new T.BoxGeometry(Math.max(0.2, 2 * foot.kx - 0.1), 0.3, Math.max(0.2, 2 * foot.kz - 0.5)), skirtMat);
      skirt.position.set(foot.cx, bb.min.y + 0.3, foot.cz); skirt.castShadow = true; skirt.receiveShadow = false; g.add(skirt);  // 0.15-0.65 m: the shadow pass draws back faces, and a bottom face lying on the ground casts nothing
      g.visible = false;
      var bt = turretGun(life.compDescr);
      return { life: life, md: md, group: g, turret: turret, gun: gun, mat: mat, bar: bar, canvas: canvas, tex: tex, foot: foot,
        geo: md.model ? gg : { hull: box }, ghost: null,   // what its ghost is made of (makeGhost), the ghost once made
        track: PlaybackBattle.trackOf(rec.whole, life),
        // the battle's turret and gun against the drawn model's (the list marks a vehicle drawn with others)
        rec: rec, view: null,
        modulesMatch: md.model && bt && md.turretGun ? bt[0] === md.turretGun[0] && bt[1] === md.turretGun[1] : null };
    }
    return ownTeam;
  }
  // the record's drawn things are its current part's (one owner: the part; nothing copied onto the record)
  var PART_KEYS = ['group', 'turret', 'gun', 'mat', 'md', 'bar', 'canvas', 'tex', 'foot', 'life', 'track', 'aim'];
  function partGetters(rec) {
    PART_KEYS.forEach(function (k) { Object.defineProperty(rec, k, { get: function () { return this.part ? this.part[k] : null; }, enumerable: true }); });
  }
  // the record's part drawn for vehicle id at time t (its span then); null: not known at that time
  function partAt(id, time) {
    var r = fxById[id], life = r && PlaybackBattle.lifeAt(r.v, time);
    return life ? r.parts[life.index] : null;
  }
  // the record as it is at time t: a view of it (its prototype) with that span's part - for what asks about another moment
  // (marks, muzzles, the shot view's poses); visible only while that part is the one shown. One view per part, kept.
  function viewOf(p) {
    return p.view || (p.view = Object.create(p.rec, { part: { value: p },
      visible: { get: function () { return p.rec.part === p && p.rec.visible; } } }));
  }
  function recordAt(id, time) { var p = partAt(id, time); return p ? viewOf(p) : null; }
  // the vehicle's type and full HP in its span shown (the battle object's header values when the span has none)
  function typeOf(r) { return (r.life && r.life.type) || r.v.type || ''; }
  function maxHp(r) { var m = r.life && r.life.maxHealth; return m > 0 ? m : r.v.maxHealth; }
  // THE HP A ROW AND A MARKER SHOW (23.11, outputs/follow-wrecks-2026-11-23.md (e): a dead vehicle's bar filled up again):
  // the record's HP at t (battle.js hpAt - the last health over all lives, 0 once the arena list says dead), never the last
  // drawn frame's and never the full HP by default; null: before its first life or not known (an empty bar)
  function rowHp(r) { return PlaybackBattle.lifeAt(r.v, t) ? PlaybackBattle.hpAt(r.v, t) : null; }
  // the span of vehicle id at time t shown: its part made current (the last one hidden, the runtime state reset)
  function showLife(r, time) {
    var life = PlaybackBattle.lifeAt(r.v, time);
    if (!life) { if (r.part) r.part.group.visible = false; r.visible = false; return false; }
    var next = r.parts[life.index];
    if (r.part !== next || !r.shownOnce) {
      if (r.part && r.part !== next) { r.part.group.visible = false; if (r.veiled) { r.part.mat.colorWrite = true; r.part.mat.depthWrite = true; } }
      r.part = next; r.shownOnce = true;
      r.lastHp = undefined; r.deathT = undefined; r.painted = false; r.veiled = false;
    }
    return true;
  }

  function search(arr, stride, n, t) { // last index with arr[i*stride] <= t, -1 if none
    var lo = 0, hi = n - 1, r = -1;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (arr[mid * stride] <= t) { r = mid; lo = mid + 1; } else hi = mid - 1; }
    return r;
  }
  function angLerp(a, b, f) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * f; }
  // the draw delay of vehicle r's hull (its position track time = the clock less this), and how much later on that track
  // its turret and gun are read: one pair for every vehicle (battle.js DELAY, 29.11); always on (29.11, the user on 1.41: the
  // "client delay" switch was a technical setting, tuned so the picture agrees - removed, a stored value dropped by settingsRead)
  function delayOf(r) { return PlaybackBattle.DELAY.position; }
  function angleLead() { return PlaybackBattle.DELAY.position - PlaybackBattle.DELAY.angles; }
  // the shooter on its tracer (battle.js aimAt / aimBlend): each part's table of shot offsets (computeMuzzles), added to the
  // packets' turret yaw and gun pitch by poseInto; aimRaw: computeMuzzles' first pass, the packets alone
  var aimRaw = false, aimOut = [0, 0, 0, 0, 0];

  var tmpEuler = new T.Euler(0, 0, 0, 'YXZ');
  // pose of one vehicle at track time t into (group, turret, gun) objects; false when it has no sample
  // (the track of the life shown: r.track, PlaybackBattle.trackOf - a sample of another life is never used)
  function poseInto(r, t, group, turret, gun) {
    // which samples (battle.js posSpan / gunSpan: interpolated, held, or the next one when a vehicle is just spotted)
    var k = r.track, sp = PlaybackBattle.posSpan(k, t);
    if (!sp) return false;
    var p = k.pos, a = sp.a * 7, b = sp.b * 7, f = sp.f;
    // at a shot: the barrel along its recorded flight, the gun's pivot on its recorded start (battle.js aimBlend at the
    // replay's clock = t + the hull's delay): turret yaw, gun pitch and a shift of the whole vehicle
    var aim = r.aim && !aimRaw ? PlaybackBattle.aimBlend(r.aim, t + delayOf(r), aimOut) : null;
    group.position.set(p[a + 1] + (p[b + 1] - p[a + 1]) * f, p[a + 2] + (p[b + 2] - p[a + 2]) * f, p[a + 3] + (p[b + 3] - p[a + 3]) * f);
    if (aim) { group.position.x += aim[2]; group.position.y += aim[3]; group.position.z += aim[4]; }
    tmpEuler.set(angLerp(p[a + 5], p[b + 5], f), angLerp(p[a + 4], p[b + 4], f), angLerp(p[a + 6], p[b + 6], f), 'YXZ');
    group.rotation.copy(tmpEuler);
    if (turret && k.ng) {
      // the turret and gun at their own moment: angleLead s later on the track than the hull (battle.js DELAY)
      var gs = PlaybackBattle.gunSpan(k, t + angleLead()), q = k.gun, c = gs.a * 3, d = gs.b * 3, g = gs.f;
      var yaw = angLerp(q[c + 1], q[d + 1], g), pt = q[c + 2] + (q[d + 2] - q[c + 2]) * g, P = r.md.pitch, pitch = P[0] + pt * (P[1] - P[0]);
      if (aim) { yaw += aim[0]; pitch += aim[1]; }
      turret.rotation.y = yaw;
      gun.rotation.x = pitch;
    }
    return true;
  }
  // A vehicle in a pose given whole (the shot view's target at the server's moment, 20.11): the world matrix in game axes
  // (Ry(yaw) Rx(pitch) Rz(roll) as poseInto's Euler 'YXZ'), the turret's yaw and the gun's pitch (client sign, + down).
  var heldM = new T.Matrix4();
  function poseGiven(r, p) {
    heldM.fromArray(p.world);
    r.group.position.setFromMatrixPosition(heldM);
    tmpEuler.setFromRotationMatrix(heldM, 'YXZ'); r.group.rotation.copy(tmpEuler);
    if (r.turret) r.turret.rotation.y = p.yaw;
    if (r.gun) r.gun.rotation.x = p.pitch;
    return true;
  }
  function poseVehicles(t) {
    vehicles.forEach(function (r) {
      var clock=t;if(shotView){var hold=shotView.heldPose(r.v.id,t);if(hold!=null)clock=hold+delayOf(r);}
      var targetHold=shotView&&shotView.targetPose?shotView.targetPose(r.v.id,t):null;
      if(targetHold&&targetHold.at!=null)clock=targetHold.at;
      if(!showLife(r,clock))return;
      var v = r.v, inSight = false, tt = t - delayOf(r);
      // the shot view (1.20): its shooter held in its pose at the shot from the shot until play goes on past the hit;
      // its target (20.11) at the server's moment from the hit on
      var given = shotView && shotView.targetPose ? shotView.targetPose(v.id, t) : null;
      if (shotView) { var held = shotView.heldPose(v.id, t); if (held != null) tt = held; }
      for (var s = 0; s < v.sight.length; s++) if (t >= v.sight[s][0] && t < v.sight[s][1]) { inSight = true; break; }
      // a wreck stays where it was destroyed to the battle's end (29.11, D-134): the recording client drops a wreck's entity
      // when it leaves the area of interest (the replay's entity_leave) and creates it again when it comes back, but the
      // wreck does not move - so from when its place is known (battle.js deathAt, wreckFrom: its death in sight, or its
      // first position after the death) it stays drawn at its last position (poseInto holds the last sample)
      var died = PlaybackBattle.deathAt(v, t);
      if (died !== r.deathT) { r.deathT = died; r.wreckT = PlaybackBattle.wreckFrom(v, died, r.track); }
      if (!inSight && r.wreckT != null && t >= r.wreckT) inSight = true;
      if (!inSight || !(given ? poseGiven(r, given) : poseInto(r, tt, r.group, r.turret, r.gun))) { r.group.visible = false; r.visible = false; return; }
      r.group.visible = true; r.visible = true;
      var hp = rowHp(r);   // 23.11: the record's HP at t over all lives (battle.js hpAt); null: not known ('?')
      if (hp !== r.lastHp) {
        r.lastHp = hp; r.dead = Number.isFinite(hp) && hp <= 0;
        r.mat.userData.u.uDead.value = r.dead ? 1 : 0;
        drawMarker(r, hp);
        r.tex.needsUpdate = true; r.bar.visible = true;   // a wreck's too since 22.12: whose it is (drawMarker)
      }
    });
    poseHalo();
  }
  // THE GHOSTS (22.12, the user: the vehicles out of range and the last seen ones muted, as the game's minimap keeps them): a
  // vehicle the game did not draw, at the place the replay knows - battle.js ghostAt, a function of t alone. An object of its
  // OWN (part.ghost, made when first shown), never the vehicle's group: r.visible and r.group.visible keep meaning "drawn from
  // its recorded packets", so shots, marks, shadows, the halo, the pick and the views from it do not see it. r.ghost: the
  // ghost shown now, or null. Its place is the record's, its height and tilt the drawn ground's, its heading an estimate, its
  // turret straight ahead; a 'last' one from its last drawn moment keeps that whole recorded pose.
  // The look: the part's geometries in one see-through team colour, 'minimap' stronger than 'last' (guesses the user judges),
  // over a pass that writes only its depth, so its inner parts do not show through each other and the scene behind does.
  // Three's own Lambert with the same parameters for both passes: one program for every ghost, equal depths to the bit.
  var GHOST_LOOK = { minimap: 0.55, last: 0.26 }, GHOST_ORDER = 7;   // after the scene's own see-through things, before the markers (10)
  var ghostMats = {}, ghostOn = { minimap: true, last: true }, ghostOut = { state: null, x: 0, z: 0, yaw: 0, since: 0, drawn: false };
  // state null: the depth pass
  function ghostMaterial(role, state) {
    var key = state ? role + ' ' + state : 'depth';
    if (ghostMats[key]) return ghostMats[key];
    var mat = new T.MeshLambertMaterial({ transparent: true, side: T.DoubleSide, forceSinglePass: true, depthWrite: !state, colorWrite: !!state });
    if (state) {
      mat.color.set(TEAM_COLOR[role]).lerp(new T.Color(0x8a8a8a), 0.35);
      mat.emissive.copy(mat.color).multiplyScalar(0.25);   // flatter than a vehicle, and not lost in a shade
      mat.opacity = GHOST_LOOK[state];
    }
    return (ghostMats[key] = mat);
  }
  function makeGhost(r) {
    var p = r.part, g = new T.Group(), bodies = [], turret = null, gun = null;
    function add(parent, geo) {
      [null, 'last'].forEach(function (state, i) {
        var m = new T.Mesh(geo, ghostMaterial(r.role, state)); m.castShadow = m.receiveShadow = false; m.renderOrder = GHOST_ORDER + i;
        parent.add(m); if (state) bodies.push(m);
      });
    }
    add(g, p.geo.hull);
    if (p.turret) {
      turret = new T.Group(); turret.position.copy(p.turret.position); add(turret, p.geo.turret); g.add(turret);
      gun = new T.Group(); gun.position.copy(p.gun.position); add(gun, p.geo.gun); turret.add(gun);
    }
    var marker = markerSprite(); marker.bar.position.copy(p.bar.position); g.add(marker.bar);
    g.visible = false; layers.vehicles.add(g);
    return { isGhost: true, role: r.role, group: g, turret: turret, gun: gun, bodies: bodies, mat: ghostMaterial(r.role, 'last'), canvas: marker.canvas, tex: marker.tex, bar: marker.bar,
      state: null, ago: null, words: '', x: NaN, z: NaN, yaw: NaN, posed: null };
  }
  // the ghost of a part that is replaced (lateVehicles)
  function dropGhost(r, p) {
    var o = p.ghost; if (!o) return;
    if (r.ghost === o) r.ghost = null;
    p.ghost = null; o.group.visible = false; if (o.group.parent) o.group.parent.remove(o.group);
    o.tex.dispose(); o.bar.material.dispose();
  }
  // ghost o on the drawn ground at its place: the height and the tilt from the ground under its four sides (f: the foot's
  // half sizes; x right = (cos, -sin), z forward = (sin, cos) of the heading)
  function standGhost(o, f) {
    var x = o.x, z = o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw), hx = f.hx, hz = f.hz;
    if (!heightAt) { o.group.position.set(x, 0, z); o.group.rotation.set(0, o.yaw, 0, 'YXZ'); return; }
    var fore = heightAt(x + s * hz, z + c * hz), aft = heightAt(x - s * hz, z - c * hz), right = heightAt(x + c * hx, z - s * hx), left = heightAt(x - c * hx, z + s * hx);
    o.group.position.set(x, Math.max(heightAt(x, z), (fore + aft + right + left) / 4), z);
    o.group.rotation.set(-Math.atan2(fore - aft, 2 * hz), o.yaw, Math.atan2(right - left, 2 * hx), 'YXZ');
  }
  // every frame after poseVehicles; nothing is worked out for a ghost that stands as it stood
  function poseGhosts(time) {
    for (var i = 0; i < vehicles.length; i++) {
      var r = vehicles[i], o = null, state = r.visible ? 'world' : tileState(r);
      // none on the vehicle the eye is inside (first person gone out of sight, the shot view's shooter)
      if ((state === 'minimap' || state === 'none') && r.part && !r.veiled && !(fp && fp.r === r)) {
        var at = PlaybackBattle.ghostAt(r.v, time, ghostOut);
        if (at && ghostOn[at.state]) o = r.part.ghost || (r.part.ghost = makeGhost(r));
      }
      if (r.ghost && r.ghost !== o) r.ghost.group.visible = false;
      r.ghost = o;
      if (!o) continue;
      o.group.visible = true;
      var ago = at.state === 'last' ? Math.floor(time - at.since) : -1;   // whole seconds: the marker redrawn once a second
      if (o.state !== at.state) {
        o.state = at.state; o.mat = ghostMaterial(r.role, at.state);
        for (var b = 0; b < o.bodies.length; b++) o.bodies[b].material = o.mat;
      }
      if (o.ago !== ago) { o.ago = ago; o.words = ago < 0 ? '' : fmt(ago) + ' ago'; drawMarker(r, null, o); o.tex.needsUpdate = true; }
      var posed = at.drawn ? at.since : -1;   // the drawn moment whose pose it keeps, -1: a place alone
      if (o.x === at.x && o.z === at.z && o.yaw === at.yaw && o.posed === posed) continue;
      o.x = at.x; o.z = at.z; o.yaw = at.yaw; o.posed = posed;
      // the moment just before the sight ended: the last one drawn
      if (at.drawn && poseInto(r, at.since - 1e-3 - delayOf(r), o.group, o.turret, o.gun)) continue;
      standGhost(o, r.foot);
      if (o.turret) { o.turret.rotation.y = 0; o.gun.rotation.x = 0; }
    }
  }
  // round 5d: the halo uniforms from the vehicles as drawn this frame (visible ones, up to HALO_N)
  function poseHalo() {
    var H = haloU.uHalo.value, n = 0;
    H.z = reliefU.uSunObj.value.x; H.w = reliefU.uSunObj.value.z;
    var sl = Math.hypot(H.z, H.w) || 1; H.z /= sl; H.w /= sl;  // toward the sun, horizontal, game axes
    // only hulls whose halo can be on screen (the camera's last frustum, the halo's radius around the hull)
    camera.updateMatrixWorld(); haloMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); haloFr.setFromProjectionMatrix(haloMat);
    if (H.y > 0 && layers.vehicles.visible) for (var i = 0; i < vehicles.length && n < HALO_N; i++) {
      var r = vehicles[i]; if (!r.visible && !haloBenchAll) continue;  // the bench may count every vehicle (its last pose)
      var p = r.group.position, yw = r.group.rotation.y, c = Math.cos(yw), s = Math.sin(yw), f = r.foot;
      // the footprint's centre: the vehicle's origin plus its hull box offset (x right = (c, -s), z forward = (s, c))
      haloU.uHvP.value[n].set(p.x + f.cx * c + f.cz * s, p.z - f.cx * s + f.cz * c, c, s);
      var R = Math.max(f.hx, f.hz) + 3.6;
      haloSph.center.set(haloU.uHvP.value[n].x, p.y, -haloU.uHvP.value[n].y); haloSph.radius = R + 3;
      if (!haloBenchAll && !haloFr.intersectsSphere(haloSph)) continue;
      haloU.uHvS.value[n].set(f.hx, f.hz, r.dead ? 0 : 1, R * R);
      hitsHaloColor(r, haloCol); haloU.uHvC.value[n].set(haloCol.r, haloCol.g, haloCol.b); haloU.uHvK.value[n].set(f.kx, f.kz);
      n++;
    }
    // bench only: a full battle's 30 hulls - the replay's vehicles plus copies on a 60 x 50 m grid round the arena centre
    for (var q = 0; haloBenchAll && n > 0 && n < 30; q++, n++) {
      haloU.uHvP.value[n].set(-150 + (q % 6) * 60, -100 + Math.floor(q / 6) * 50, 1, 0);
      haloU.uHvS.value[n].copy(haloU.uHvS.value[0]); haloU.uHvC.value[n].copy(haloU.uHvC.value[0]); haloU.uHvK.value[n].copy(haloU.uHvK.value[0]);
    }
    H.x = n;
  }
  var haloCol = new T.Color(), haloOn = true, haloBenchAll = false, haloFr = new T.Frustum(), haloMat = new T.Matrix4(), haloSph = new T.Sphere();
  function setHalo(on, k) {
    if (k != null) $('rng-halo').value = k;
    haloOn = !!on; $('sw-halo').checked = haloOn;
    var v = +$('rng-halo').value, m = +$('rng-halo-all').value; haloU.uHalo.value.y = haloOn ? Math.max(1e-3, v * m) : 0;  // m: overall strength, scales colour, shade and gradient
    $('halo-all-v').textContent = m.toFixed(2);
    $('halo-v').textContent = v.toFixed(2);
    haloU.uHaloT.value.set(m * +$('rng-halo-shade').value, m * +$('rng-halo-grad').value, +$('rng-halo-reach').value); $('halo-reach-v').textContent = (+$('rng-halo-reach').value).toFixed(2);
    $('halo-shade-v').textContent = (+$('rng-halo-shade').value).toFixed(2); $('halo-grad-v').textContent = (+$('rng-halo-grad').value).toFixed(2); poseHalo();
  }

  // muzzle of the drawn model at each shot's time (the same pose the page draws then): a readout only (window.__muzzle:
  // where the recorded start lies from the drawn pivot). 29.11 (D-130): tracers no longer start there - the drawn arc is
  // the recorded flight from the gun's pivot (battle.js trajectory), so it does not change with the delay switch.
  var scratch = { g: new T.Object3D(), t: new T.Object3D(), k: new T.Object3D() };
  scratch.g.add(scratch.t); scratch.t.add(scratch.k);
  var muzzleOffsets = [], shotPaths = [], shotEndless = [];
  // 29.11: also each part's table of shot offsets (battle.js aimAt -> part.aim, read by poseInto): this pass poses the
  // packets alone (aimRaw), so the readout below is the packets' gun; again on the delay switch (the poses move with it)
  function computeMuzzles() {
    var byId = {}; vehicles.forEach(function (r) { byId[r.v.id] = r; r.parts.forEach(function (p) { p.aim = null; }); });
    muzzleOffsets = []; shotPaths = []; shotEndless = [];
    var diag = [], aims = new Map(), aimSkipped = {};
    aimRaw = true;
    try { shots.forEach(function (x, n) {
      var r = recordAt(x[1],x[0]) || byId[x[1]], m = null;
      if (r && r.md.model) {
        scratch.t.position.fromArray(r.md.turretAt); scratch.k.position.fromArray(r.md.gunAt);
        scratch.t.rotation.set(0, 0, 0); scratch.k.rotation.set(0, 0, 0);
        if (poseInto(r, x[0] - delayOf(r), scratch.g, scratch.t, scratch.k)) {
          // a ricochet's tracer starts at the bounce, not the gun (battle.js Collector chains it to its shot); a shooter not
          // drawn where it fired is not turned (battle.js aimWhy) - both counted by cause in window.__muzzle
          var G = scratch.g, why = x[2] ? 'ricochet' : PlaybackBattle.aimWhy(r.track, r.v.sight, x[0], x[0] - delayOf(r), x);
          var a = why ? null : PlaybackBattle.aimAt({ p: [G.position.x, G.position.y, G.position.z], hull: [G.rotation.x, G.rotation.y, G.rotation.z],
            yaw: scratch.t.rotation.y, pitch: scratch.k.rotation.x }, r.md, x);
          if (why) aimSkipped[why] = (aimSkipped[why] || 0) + 1;
          if (a) { if (!aims.has(r.part)) aims.set(r.part, []); aims.get(r.part).push([x[0], a.dyaw, a.dpitch, a.half].concat(a.shift)); }
          scratch.g.updateMatrixWorld(true);
          var p = new T.Vector3(0, 0, r.md.gunLength).applyMatrix4(scratch.k.matrixWorld);
          var pivot = new T.Vector3(0, 0, 0).applyMatrix4(scratch.k.matrixWorld);
          var fwd = p.clone().sub(pivot).normalize(), vel = new T.Vector3(x[6], x[7], x[8]).normalize();
          m = [p.x - x[3], p.y - x[4], p.z - x[5]];
          if (!x[2]) diag.push({ angle: Math.acos(Math.max(-1, Math.min(1, fwd.dot(vel)))) * 180 / Math.PI,
            pivot: Math.hypot(pivot.x - x[3], pivot.y - x[4], pivot.z - x[5]),
            along: (x[3] - pivot.x) * fwd.x + (x[4] - pivot.y) * fwd.y + (x[5] - pivot.z) * fwd.z });
        }
      }
      muzzleOffsets[n] = m;
      var why = {};
      shotPaths[n] = PlaybackBattle.trajectory(x, null, why);
      // 22.11 (NOTEBOOK Y22): a tracer whose recorded end lies off its own flight (the fixture of 18.11: a ricochet's
      // stopTracer in its first tick, 600 m behind its start) is not drawn - a line to that end would run backwards
      shotEndless[n] = !!why.text;
    }); } finally { aimRaw = false; }
    var aimCount = 0;
    aims.forEach(function (rows, part) { part.aim = PlaybackBattle.aimTable(rows); aimCount += rows.length; });
    var d = muzzleOffsets.filter(Boolean).map(function (m) { return Math.hypot(m[0], m[1], m[2]); }).sort(function (a, b) { return a - b; });
    window.__muzzle = { shots: shots.length, withMuzzle: d.length, medianOffset: d.length ? +d[d.length >> 1].toFixed(2) : null,
      p90: d.length ? +d[Math.floor(d.length * 0.9)].toFixed(2) : null,
      // the drawn gun's direction against the shot's velocity, and where the server's start lies from the gun pivot
      gunVsVelocityDeg: med(diag.map(function (q) { return q.angle; })), startFromPivot: med(diag.map(function (q) { return q.pivot; })),
      startAlongGun: med(diag.map(function (q) { return q.along; })),
      // shots whose shooter is turned onto the line at the shot, and those left as drawn (over AIM_MAX degrees off)
      aimed: aimCount, aimSkipped: aimSkipped };
    function med(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? +a[a.length >> 1].toFixed(2) : null; }
  }

  // tracers: one LineSegments, rebuilt for the shots in flight
  var MAXSEG = 2048, SEG = 12, FADE = 1.2;
  var trPos = new Float32Array(MAXSEG * 6), trCol = new Float32Array(MAXSEG * 6);
  var trGeo = new T.BufferGeometry();
  trGeo.setAttribute('position', new T.BufferAttribute(trPos, 3).setUsage(T.DynamicDrawUsage));
  trGeo.setAttribute('color', new T.BufferAttribute(trCol, 3).setUsage(T.DynamicDrawUsage));
  var trLines = new T.LineSegments(trGeo, new T.LineBasicMaterial({ vertexColors: true, depthTest: true }));
  trLines.frustumCulled = false; layers.tracers.add(trLines);
  var shotColors = {}, trPts = new Float32Array((SEG + 1) * 3);
  function poseTracers(t) {
    var n = 0;
    for (var s = 0; s < shots.length; s++) {
      var x = shots[s];
      if (x[0] > t) break;
      if (shotView && shotView.drawsShot(s, t)) continue;   // 1.21: the shot view draws this shot's flight itself (one line)
      if (shotEndless[s]) continue;
      var sx = x[3], sy = x[4], sz = x[5], vx = x[6], vy = x[7], vz = x[8], g = x[9], ex = x[11], ey = x[12], ez = x[13];
      var path=shotPaths[s],flight=path?path.duration:Math.max(.05,x[10]-x[0]);
      var tau = t - x[0];
      if (tau > flight + FADE) continue;
      var fade = tau > flight ? 1 - (tau - flight) / FADE : 1;
      var c = shotColors[x[1]] || [1, 1, 0.6], k = x[2] ? [1, 0.6, 0.2] : c;
      // the server's arc from the gun's pivot (D-130); no arc: the straight line from the server's start to its end -
      // grown to the shell's place now by the shared procedure (battle.js growTracer, Z18)
      var at = path ? path.point : function (f) { return [sx + (ex - sx) * f, sy + (ey - sy) * f, sz + (ez - sz) * f]; };
      var gr = PlaybackBattle.growTracer(at, flight, tau, SEG, trPts);
      for (var i = 1; i < gr.n && n < MAXSEG; i++) {
        var o = n * 6, a = (i - 1) * 3, b = i * 3;
        trPos[o] = trPts[a]; trPos[o + 1] = trPts[a + 1]; trPos[o + 2] = trPts[a + 2];
        trPos[o + 3] = trPts[b]; trPos[o + 4] = trPts[b + 1]; trPos[o + 5] = trPts[b + 2];
        for (var j = 0; j < 2; j++) { trCol[o + j * 3] = k[0] * fade; trCol[o + j * 3 + 1] = k[1] * fade; trCol[o + j * 3 + 2] = k[2] * fade; }
        n++;
      }
    }
    trGeo.setDrawRange(0, n * 2);
    trGeo.attributes.position.needsUpdate = true; trGeo.attributes.color.needsUpdate = true;
  }

  // ------------------------------------------------------------------ round 6: shot and hit effects
  // Every effect is one replay event (build.py build_effects): a muzzle flash = Vehicle.showShooting; a hit flash and its
  // mark = a point of Vehicle.showDamageFromShot, placed on the drawn part (hull / turret / gun) in that part's frame, so
  // it moves with it; a mark without a flash = a Vehicle.damageStickers entry with no hit seen (made out of view, it
  // arrives when the vehicle comes into view). The outcome is the point's effect: 0 pierced without damage, 4 pierced,
  // 5 critical hit, 6 pierced with a device damaged -> penetration; 3 -> not pierced; 1, 2 -> ricochet.
  // Cost: the flashes and sparks are one Points draw (a pool of FX_MAX, rewritten each frame for the effects alive, none
  // when nothing is alive); the marks are one mesh per vehicle part that has any (every mark of the battle in it, the
  // shader shows those born by now); no lights, no shadow casters, no post-processing.
  var FX_PEN = { 0: 1, 4: 1, 5: 1, 6: 1 }, FX_RIC = { 1: 1, 2: 1 };
  function fxClass(eff) { return FX_PEN[eff] ? 0 : (FX_RIC[eff] ? 2 : 1); }  // 0 penetration, 1 not pierced, 2 ricochet
  var hitsOn = true, fxHits = [], fxMuzzles = [], fxById = {}, fxMarkMeshes = [], fxMarkInfo = null;
  var FX_MAX = 512, MUZ_LIFE = 0.14, HIT_LIFE = 0.6;
  // pieces off the hit point (BACKLOG 113, 20.11). The burst every non-penetration and ricochet threw before - SPARKS pieces
  // of SPARK_SIZE m at SPARK_V0..SPARK_V1 m/s (x0.45 for a non-penetration) for HIT_LIFE s - kept as constants, to give it
  // back or to reuse for a ramming effect; now a ricochet throws one piece, a non-penetration two smaller, slower ones
  var SPARKS = 10, SPARK_SIZE = 0.22, SPARK_V0 = 18, SPARK_V1 = 40;
  var RIC_PIECES = 1, RIC_PIECE_SIZE = SPARK_SIZE, RIC_PIECE_V0 = SPARK_V0, RIC_PIECE_V1 = SPARK_V1, RIC_PIECE_LIFE = HIT_LIFE;
  var NP_PIECES = 2, NP_PIECE_SIZE = 0.14, NP_PIECE_V0 = 6, NP_PIECE_V1 = 12, NP_PIECE_LIFE = 0.45;
  var fxPos = new Float32Array(FX_MAX * 3), fxCol = new Float32Array(FX_MAX * 4), fxSz = new Float32Array(FX_MAX);
  var fxGeo = new T.BufferGeometry();
  fxGeo.setAttribute('position', new T.BufferAttribute(fxPos, 3).setUsage(T.DynamicDrawUsage));
  fxGeo.setAttribute('fxc', new T.BufferAttribute(fxCol, 4).setUsage(T.DynamicDrawUsage));
  fxGeo.setAttribute('fxs', new T.BufferAttribute(fxSz, 1).setUsage(T.DynamicDrawUsage));
  fxGeo.setDrawRange(0, 0);
  // the glow of the flashes and sparks: additive round points, a size in metres (attribute fxs) on screen through uScale
  // (px per metre at 1 m), held within uMin..uMax px; also the shot view's glowing shell at its tracer's end (Z18: o.glow)
  function glowMaterial(minPx, maxPx, depthTest) {
    var u = { uScale: { value: 500 }, uMin: { value: minPx }, uMax: { value: maxPx } };
    return new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: depthTest !== false, blending: T.AdditiveBlending,
      vertexShader: 'attribute vec4 fxc; attribute float fxs; uniform float uScale, uMin, uMax; varying vec4 vC;\n' +
        'void main() { vC = fxc; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;\n' +
        ' gl_PointSize = clamp(fxs * uScale / max(0.25, -mv.z), uMin, uMax); }',
      fragmentShader: 'varying vec4 vC;\n' +
        'void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d); if (r > 1.0) discard;\n' +
        ' float a = vC.a * (1.0 - r) * (1.0 - r); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), smoothstep(0.25, 0.0, r) * 0.7), a); }' });
  }
  function glowScale(cam) { return renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)); }
  var FX_MIN = 1.5, fxMat = glowMaterial(FX_MIN, 256), fxU = fxMat.uniforms;   // at least 1.5 px so far sparks still show
  var fxPoints = new T.Points(fxGeo, fxMat);
  fxPoints.frustumCulled = false; fxPoints.renderOrder = 20; scene.add(fxPoints);  // world coordinates (the root's mirror applied here)
  var fxV = new T.Vector3(), fxN = new T.Vector3(), fxF = new T.Vector3(), fxR = new T.Vector3();
  function fxRand(i) { var x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }  // stable per index: a seek repeats it
  function fxPart(r, grp) { return grp === 1 ? r.turret : (grp === 2 ? r.gun : r.group); }
  function fxFirst(arr, t0) { var lo = 0, hi = arr.length; while (lo < hi) { var m = (lo + hi) >> 1; if (arr[m][0] < t0) lo = m + 1; else hi = m; } return lo; }
  function fxPut(n, x, y, z, r, g, b, a, s) {
    if (n >= FX_MAX) return n;
    fxPos[n * 3] = x; fxPos[n * 3 + 1] = y; fxPos[n * 3 + 2] = z;
    fxCol[n * 4] = r; fxCol[n * 4 + 1] = g; fxCol[n * 4 + 2] = b; fxCol[n * 4 + 3] = a; fxSz[n] = s;
    return n + 1;
  }
  // floating damage (BACKLOG 113, 20.11): each drop of a vehicle's recorded health (the replay's Vehicle.health; never a
  // nominal value) flies up from its marker and fades, a constant size on screen as the marker. Its colour is the side of
  // the vehicle that LOST it, from the player whose battle it is (the user on 1.18): an enemy's green, an ally's or the
  // player's own red - in a fight it reads at once who lost it; who dealt it is not shown. A drop whose previous sample is
  // older than the vehicle's current time in sight is not shown (lost out of view: when, unknown).
  // fxDmg rows: [t, vehicle id, loss, colour 0 enemy green 1 ally red, lift step]; a pool of DMG_POOL sprites, a canvas each,
  // redrawn only when a slot takes a new number
  var DMG_LIFE = 1.6, DMG_FADE = 0.6, DMG_RISE = 30, DMG_STEP = 12, DMG_NEAR = 0.3, DMG_POOL = 16, DMG_W = 48, DMG_H = 16;
  var DMG_COL = ['#7ee070', '#ff6a5a'];
  var fxDmg = [], dmgSlots = [], dmgShown = 0, dmgP = new T.Vector3();
  (function () {
    for (var i = 0; i < DMG_POOL; i++) {
      var c = document.createElement('canvas'); c.width = DMG_W * MARKER_PX; c.height = DMG_H * MARKER_PX;
      var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      var sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true }));
      sp.scale.set(DMG_W * MARKER_K, DMG_H * MARKER_K, 1); sp.renderOrder = 11; sp.visible = false; scene.add(sp);
      dmgSlots.push({ sprite: sp, canvas: c, tex: tex, ev: -1, seen: false });
    }
  })();
  function buildDamage() {
    var out = [];
    vehicles.forEach(function (r) {
      var v = r.v, hp = r.hp;
      for (var i = 1; i < v.nh; i++) {
        var t1 = hp[i * 2], loss = hp[(i - 1) * 2 + 1] - Math.max(0, hp[i * 2 + 1]);
        if (!(loss > 0)) continue;
        var t0 = hp[(i - 1) * 2], cont = false;
        for (var s = 0; s < v.sight.length; s++) if (t0 >= v.sight[s][0] && t1 <= v.sight[s][1] && t1 >= v.sight[s][0]) { cont = true; break; }
        if (!cont) continue;
        out.push([t1, v.id, Math.round(loss), r.role === 'enemy' ? 0 : 1, 0]);
      }
    });
    out.sort(function (a, b) { return a[0] - b[0]; });
    for (var j = 0; j < out.length; j++) for (var q = j - 1; q >= 0 && out[j][0] - out[q][0] < DMG_NEAR; q--) if (out[q][1] === out[j][1]) { out[j][4] = out[q][4] + 1; break; }
    fxDmg = out;
    dmgSlots.forEach(function (s) { s.ev = -1; });
  }
  function drawDamage(s, row) {
    var c = s.canvas, ctx = c.getContext('2d'), k = MARKER_PX;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = '700 ' + (11 * k) + 'px system-ui,Segoe UI,Arial,sans-serif';
    var txt = String(row[2]);
    ctx.lineWidth = 2.5 * k; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(txt, c.width / 2, c.height / 2);
    ctx.fillStyle = DMG_COL[row[3]]; ctx.fillText(txt, c.width / 2, c.height / 2);
    s.tex.needsUpdate = true;
  }
  // the numbers alive at time t (inside fxStep: the same switch, speed, pause and rewind)
  function dmgStep(t) {
    var used = 0, i, s, first = fxFirst(fxDmg, t - DMG_LIFE);
    if (hitsOn) for (var j = first; j < fxDmg.length && fxDmg[j][0] <= t; j++) {
      var row = fxDmg[j], r = fxById[row[1]];
      if (!r || !r.visible || r.veiled || r.painted || PlaybackBattle.lifeAt(r.v, row[0]) !== r.life) continue;
      s = null;
      for (i = 0; i < DMG_POOL; i++) if (dmgSlots[i].ev === j) { s = dmgSlots[i]; break; }
      // a free slot: not drawn this frame and its number not alive now (a slot whose number's vehicle is hidden may go)
      if (!s) for (i = 0; i < DMG_POOL; i++) { var e = dmgSlots[i].ev; if (!dmgSlots[i].seen && (e < first || e >= fxDmg.length || fxDmg[e][0] > t || !dmgSlots[i].sprite.visible)) { s = dmgSlots[i]; s.ev = j; drawDamage(s, row); break; } }
      if (!s) continue;  // more numbers alive than the pool: this one not drawn
      s.seen = true; used++;
      var tau = t - row[0], sp = s.sprite;
      r.bar.getWorldPosition(dmgP); sp.position.copy(dmgP);
      sp.center.set(0.5, -(MARKER_LIFT + MARKER_H + row[4] * DMG_STEP + DMG_RISE * tau / DMG_LIFE) / DMG_H);
      sp.material.opacity = tau < DMG_LIFE - DMG_FADE ? 1 : Math.max(0, (DMG_LIFE - tau) / DMG_FADE);
      sp.visible = true;
    }
    if (used || dmgShown) for (i = 0; i < DMG_POOL; i++) { s = dmgSlots[i]; if (!s.seen) s.sprite.visible = false; s.seen = false; }
    dmgShown = used;
  }
  // why an event draws nothing now: null = it draws
  function fxWhyNot(r,at) { return !r ? 'vehicle not in the battle file' : (at!=null&&PlaybackBattle.lifeAt(r.v,at)!==r.life?'another recorded configuration':(!r.md.model ? 'vehicle drawn as a box' : (!r.visible ? 'vehicle not in sight' : null))); }
  // the flashes and sparks alive at time t; `count` (optional) collects which events drew and why the others did not
  // THE FLASHES ON THE WALL CLOCK (21.11, BACKLOG 121: a flash frozen at its brightest on a stop hid the armour): a flash's
  // age is the larger of its age on the battle's clock and the time on the wall since it was first drawn, so on a pause or
  // the shot view's stop at the hit it fades in its own time (the muzzle MUZ_LIFE, the hit flashes 0.3 / 0.18 / 0.12 s) as
  // at x1. The clock going back (a seek, Replay episode) forgets every first sight, so the flash plays again. The pieces
  // stay on the battle's clock. The bench's count pass (fxStep with `count`) keeps the battle's clock alone.
  var fxWall = {}, fxWallT = -Infinity;
  function fxAge(key, t0, t, count) {
    var tau = t - t0;
    if (count) return tau;
    var now = performance.now(), w = fxWall[key];
    if (w === undefined) { fxWall[key] = now; return tau; }
    return Math.max(tau, (now - w) / 1000);
  }
  // the fx rows (placed points) of a hit event by its index (battle.js fx hits' 'hit' field = the hitEvents index)
  var fxHitRows = null, fxHitSrc = null;
  function fxRowsOf(hi) {
    if (fxHitSrc !== fxHits) { fxHitSrc = fxHits; fxHitRows = {}; for (var j = 0; j < fxHits.length; j++) (fxHitRows[fxHits[j][3]] || (fxHitRows[fxHits[j][3]] = [])).push(j); }
    return fxHitRows[hi] || [];
  }
  // THE HIT'S CONTACT for the shot view's stub (21.11, BACKLOG 119): the first placed point of hit event `hi` and the server
  // segment's direction there (battle.js: the point and the segment on the drawn part, in its frame), in scene coordinates,
  // the target posed at the replay's clock t as this page draws it then; null when the point is not placed
  function shotContact(hi, t) {
    var js = fxRowsOf(hi);
    if (!js.length) return null;
    var h = fxHits[js[0]], r = recordAt(h[1],t);
    if (!r || !r.md.model || !poseInto(r, t - delayOf(r), r.group, r.turret, r.gun)) return null;
    var part = fxPart(r, h[7]); part.updateWorldMatrix(true, false);
    var dir = new T.Vector3(h[14], h[15], h[16]).transformDirection(part.matrixWorld);
    if (!(dir.lengthSq() > 1e-12)) return null;
    return { point: new T.Vector3(h[8], h[9], h[10]).applyMatrix4(part.matrixWorld), dir: dir };
  }
  // THE HIT'S CONTACT POINTS for the table of shots and hits (27.11, shot-context.js pairShots via shots-panel.js
  // linkHits): every placed point of hit event `hi` (a shell that passes one part and stops on another has several - the
  // table measures from the nearest) on the target posed at the hit as this page draws it, in the game's axes - posed on
  // computeMuzzles' scratch hierarchy, so nothing drawn moves; null when no point is placed or no model is drawn
  function hitContact(hi) {
    var js = fxRowsOf(hi);
    if (!js.length) return null;
    var h0 = fxHits[js[0]], r = recordAt(h0[1], h0[0]);
    if (!r || !r.md.model) return null;
    scratch.t.position.fromArray(r.md.turretAt); scratch.k.position.fromArray(r.md.gunAt);
    scratch.t.rotation.set(0, 0, 0); scratch.k.rotation.set(0, 0, 0);
    if (!poseInto(r, h0[0] - delayOf(r), scratch.g, scratch.t, scratch.k)) return null;
    scratch.g.updateMatrixWorld(true);
    return js.map(function (j) {
      var h = fxHits[j], part = h[7] === 1 ? scratch.t : (h[7] === 2 ? scratch.k : scratch.g);
      var p = new T.Vector3(h[8], h[9], h[10]).applyMatrix4(part.matrixWorld);
      return [p.x, p.y, p.z];
    });
  }
  // whether the replay has vehicle `id` in sight at its clock t (battle.js sight intervals)
  function shotSeen(id, t) {
    var r = fxById[id], s = r && r.v.sight;
    if (!s) return false;
    for (var i = 0; i < s.length; i++) if (t >= s[i][0] && t < s[i][1]) return true;
    return false;
  }
  function fxStep(t, count) {
    var n = 0, fading = 0;   // fading: the flashes alive on the wall clock; the pieces stand still with the battle's
    fxU.uScale.value = glowScale(camera); fxU.uMin.value = FX_MIN * Math.min(1, ratioSet);   // as small on the screen in a stretched picture
    if (!count) { if (t < fxWallT - 1e-6) fxWall = {}; fxWallT = t; }
    if (hitsOn || count) {
      for (var i = fxFirst(fxMuzzles, t - MUZ_LIFE); i < fxMuzzles.length && fxMuzzles[i][0] <= t; i++) {
        var m = fxMuzzles[i], r = fxById[m[1]], why = fxWhyNot(r,m[0]);
        if (count) { if (why) count.muzzleWhy[i] = count.muzzleWhy[i] || why; else count.muzzle[i] = 1; }
        if (why) continue;
        var ma = fxAge('m' + i, m[0], t, count);
        if (ma > MUZ_LIFE) continue;
        fading++;
        var k = 1 - ma / MUZ_LIFE;
        r.gun.updateWorldMatrix(true, false);
        fxV.set(0, 0, r.md.gunLength).applyMatrix4(r.gun.matrixWorld);
        fxF.set(0, 0, r.md.gunLength + 1).applyMatrix4(r.gun.matrixWorld).sub(fxV);  // 1 m along the drawn gun
        n = fxPut(n, fxV.x, fxV.y, fxV.z, 1, 0.8, 0.45, k, 2.2);
        var u = 1.2 + 4 * ma;
        n = fxPut(n, fxV.x + fxF.x * u, fxV.y + fxF.y * u, fxV.z + fxF.z * u, 1, 0.5, 0.15, 0.8 * k, 1.6);
      }
      for (var j = fxFirst(fxHits, t - HIT_LIFE); j < fxHits.length && fxHits[j][0] <= t; j++) {
        var h = fxHits[j], rv = fxById[h[1]], wn = fxWhyNot(rv,h[0]), tau = t - h[0], c = fxClass(h[6]);
        var life = c === 0 ? 0.3 : HIT_LIFE;
        if (tau > life) continue;
        if (count) { if (wn) count.hitWhy[j] = count.hitWhy[j] || wn; else count.hit[j] = 1; }
        if (wn) continue;
        var part = fxPart(rv, h[7]); part.updateWorldMatrix(true, false);
        fxV.set(h[8], h[9], h[10]).applyMatrix4(part.matrixWorld);
        fxN.set(h[11], h[12], h[13]).transformDirection(part.matrixWorld);
        var s = 0.6 + Math.min(1.5, (h[23] || 100) / 100);  // calibre in mm -> flash size
        var fa = fxAge('h' + j, h[0], t, count);  // the flash's age, the wall clock's too (BACKLOG 121)
        if (fa < (c === 0 ? 0.3 : c === 1 ? 0.18 : 0.12)) fading++;
        if (c === 0) {  // penetration: a hot orange flash, a little off the plate
          if (fa < 0.3) n = fxPut(n, fxV.x + fxN.x * 0.15, fxV.y + fxN.y * 0.15, fxV.z + fxN.z * 0.15, 1, 0.55, 0.15, 1 - fa / 0.3, 2.4 * s);
        } else {  // not pierced: a short white flash and sparks off the plate (local); ricochet: a small flash and sparks
          // along the ricochet's own tracer when the replay has it, else off the plate
          if (c === 1) { if (fa < 0.18) n = fxPut(n, fxV.x + fxN.x * 0.1, fxV.y + fxN.y * 0.1, fxV.z + fxN.z * 0.1, 1, 0.92, 0.75, 1 - fa / 0.18, 1.4 * s); }
          else if (fa < 0.12) n = fxPut(n, fxV.x, fxV.y, fxV.z, 1, 0.9, 0.6, 1 - fa / 0.12, 1.1 * s);
          // the pieces (BACKLOG 113): a ricochet one piece along the ricochet's own tracer when the replay has it, else the
          // shell's direction reflected off the plate (d - 2 (d.n) n); a non-penetration two small ones off the plate
          var ric = c === 2, has = ric && (h[18] || h[19] || h[20]), cone = 0.8;
          if (has) { fxR.set(h[18], h[19], -h[20]); cone = 0; }  // the tracer's velocity is in game axes: z mirrored
          else if (ric) { fxR.set(h[14], h[15], h[16]).transformDirection(part.matrixWorld); fxR.addScaledVector(fxN, -2 * fxR.dot(fxN)).normalize(); cone = 0; }
          else fxR.copy(fxN);
          var pN = ric ? RIC_PIECES : NP_PIECES, pS = ric ? RIC_PIECE_SIZE : NP_PIECE_SIZE, pLife = ric ? RIC_PIECE_LIFE : NP_PIECE_LIFE;
          var pV0 = ric ? RIC_PIECE_V0 : NP_PIECE_V0, pV1 = ric ? RIC_PIECE_V1 : NP_PIECE_V1;
          if (tau < pLife) for (var q = 0; q < pN; q++) {
            var a1 = fxRand(j * 31 + q) * Math.PI * 2, sp = cone * Math.sqrt(fxRand(j * 31 + q + 0.5)), v0 = pV0 + (pV1 - pV0) * fxRand(j * 17 + q);
            // a direction within `sp` radians of fxR
            fxF.set(Math.cos(a1), Math.sin(a1), 0.37).normalize(); fxF.cross(fxR).normalize();
            var dx = fxR.x + fxF.x * Math.tan(sp), dy = fxR.y + fxF.y * Math.tan(sp), dz = fxR.z + fxF.z * Math.tan(sp), dl = Math.hypot(dx, dy, dz) || 1;
            var fade = 1 - tau / pLife;
            n = fxPut(n, fxV.x + dx / dl * v0 * tau, fxV.y + dy / dl * v0 * tau - 4.9 * tau * tau, fxV.z + dz / dl * v0 * tau, 1, 0.75, 0.35, fade, pS);
          }
        }
      }
    }
    dmgStep(t);
    fxGeo.setDrawRange(0, hitsOn ? n : 0);
    if (n) { fxGeo.attributes.position.needsUpdate = true; fxGeo.attributes.fxc.needsUpdate = true; fxGeo.attributes.fxs.needsUpdate = true; }
    markU.uTime.value = t;
    for (var mm = 0; mm < fxMarkMeshes.length; mm++) fxMarkMeshes[mm].visible = hitsOn && t >= fxMarkMeshes[mm].userData.first;
    return fading;
  }

  // lasting marks: decals on the part's own faces, coloured by the outcome in the shader;
  // aI = (birth time, kind, seed, 0): kind 0 penetration, 1 not pierced, 2 ricochet, 3 hole made out of view, 4 resisted made out of view
  // N8 (19.11, the user: sizes differing several times, a flat sticker sticking out past the armour's edge). The size was
  // the game's damage sticker's (damage_stickers.xml modelSizes, by calibre class and pierced or not; build.py
  // calibre_size when the hit had no sticker), stretched by 1 / cos of the impact angle up to 3x, the ricochet's quad 3x
  // the size along the plate - drawn half-extents 0.07..0.63 m in the battle of 14.11. N12 (19.11, the user's correction):
  // the hole is the shell's calibre across (the hit point's calibre, mm), the scorch around a penetration 2.5 calibres,
  // semi-transparent with a soft edge; a non-penetration or a ricochet a scuff of the same scale. The shell's round
  // section is projected onto the faces along the shell's direction, so a sloped plate gets an ellipse of calibre x
  // calibre / cos by construction; the long axis held to MARK_CAP times the short one (a near-grazing hit). The mark is cut
  // out of the part's own triangles (a decal: the faces within its box, facing the shooter, clipped to it), so it lies on
  // the armour and ends where the armour ends; one mesh per part as before, built once. A mark with no calibre (a sticker
  // made out of view; a hit point of calibre 0): the hole its game sticker gave before (0.4 x its modelSizes), along the
  // plate's normal.
  // MARK_HOLE: the shader's hole radius in quad units (the scorch ends at 0.5, the scuff's smear at 0.34)
  var MARK_HOLE = 0.2, MARK_CAP = 10, MARK_CLIP = [0.65, 0.45, 0.45, 0.65, 0.45];
  var markU = { uTime: { value: 0 } };
  var markMat = new T.ShaderMaterial({ uniforms: markU, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: 'attribute vec2 aUv; attribute vec4 aI; uniform float uTime; varying vec2 vUv; varying vec4 vI; varying float vAge;\n' +
      'void main() { vUv = aUv; vI = aI; vAge = uTime - aI.x;\n' +
      ' gl_Position = vAge < 0.0 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',  // not born yet: off screen
    fragmentShader: 'uniform float uTime; varying vec2 vUv; varying vec4 vI; varying float vAge;\n' +
      'void main() { float k = vI.y; float r = length(vUv); float an = atan(vUv.y, vUv.x);\n' +
      ' float rr = r * (1.0 + 0.12 * sin(an * 5.0 + vI.z * 6.3) + 0.06 * sin(an * 11.0 + vI.z * 2.1));\n' +  // a ragged edge, per mark
      ' vec3 col; float a;\n' +
      ' if (k < 0.5 || (k > 2.5 && k < 3.5)) {\n' +  // penetration: a ragged crater with an ember flickering inside it, in a scorch that fades out from the crater's edge; fresh, a wide hot glow
      '  float H = k < 0.5 ? exp(-vAge / 3.0) : 0.0;\n' +
      '  vec3 hot = mix(vec3(0.45, 0.04, 0.0), mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.92, 0.65), clamp(H * 2.0 - 1.0, 0.0, 1.0)), clamp(H * 2.0, 0.0, 1.0));\n' +
      '  float core = 1.0 - smoothstep(0.175, 0.2, rr);\n' +  // the crater: a hard ragged edge
      '  float fl = 0.78 + 0.22 * sin(uTime * 5.0 + vI.z * 40.0) * sin(uTime * 1.7 + vI.z * 9.0);\n' +  // the ember's flicker
      '  vec3 ember = vec3(0.95, 0.25, 0.03) * fl * mix(0.5, 1.2, 1.0 - clamp(rr / 0.2, 0.0, 1.0));\n' +
      '  col = mix(vec3(0.07, 0.055, 0.045), ember, core);\n' +
      '  float glow = H * (1.0 - smoothstep(0.12, 0.5, rr));\n' +  // within the decal's cut (MARK_CLIP)
      '  col = col * (1.0 - glow) + hot * glow * 1.6;\n' +
      '  float sc = 1.0 - clamp((rr - 0.2) / 0.3, 0.0, 1.0);\n' +  // N12: the scorch, semi-transparent with a soft edge, out to 2.5 calibres across (rr 0.5)
      '  a = max(max(core, 0.6 * sc * sc), glow);\n' +
      ' } else {\n' +  // not pierced, and (N12) a ricochet: a ragged gouge of bare metal, light and darker grey streaks from its centre, a grey smear fading out; briefly hot
      '  float F = k < 2.5 ? max(0.0, 1.0 - vAge / 1.2) : 0.0;\n' +
      '  float core = 1.0 - smoothstep(0.17, 0.2, rr);\n' +
      '  float stv = 0.5 + 0.5 * sin(an * 9.0 + vI.z * 11.0) * sin(an * 4.0 + vI.z * 3.0);\n' +
      '  vec3 metal = mix(vec3(0.4, 0.41, 0.43), vec3(0.86, 0.87, 0.89), stv * (1.0 - 0.5 * clamp(rr / 0.2, 0.0, 1.0)) + 0.25);\n' +
      '  metal = mix(metal, vec3(1.0, 0.65, 0.25), F);\n' +
      '  col = mix(vec3(0.3, 0.31, 0.33), metal, core);\n' +
      '  float sc = 1.0 - clamp((rr - 0.2) / 0.14, 0.0, 1.0);\n' +
      '  a = max(core, 0.6 * sc * sqrt(sc));\n' +
      ' }\n' +
      ' if (a < 0.01) discard; gl_FragColor = vec4(col, a); }' });
  // the drawn geometry of a vehicle part (hull 0, turret 1, gun 2): flat triangles in the part's frame, as the marks' points
  function markPartGeo(r, grp) { var g = null; fxPart(r, grp).children.forEach(function (o) { if (!g && o.isMesh && o.material === r.mat) g = o.geometry; }); return g; }
  // one mark cut out of the part's triangles A (non-indexed xyz): in the mark's box (centre c; U, V across the shell's
  // section, N the projection axis toward the shooter; half-sizes hu, hv, hd in metres, `lim` of hu and hv kept) each face
  // turned toward N (or either way, `facing` false) is clipped to the box; its pieces go into L with their (u, v) in the
  // mark's quad units. `shape` (optional) gets the drawn ellipse's half-axes on the face under the mark's centre (the
  // singular values of the map from (u, v) to the face). Returns the pieces made.
  function markDecal(A, c, U, V, N, hu, hv, hd, lim, L, inf, facing, shape) {
    var made = 0, nf = A.length / 9, P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], MARK_DEPTH = hd;
    for (var f = 0; f < nf; f++) {
      var o = f * 9, k, out = 0;
      for (k = 0; k < 3; k++) {
        var dx = A[o + k * 3] - c.x, dy = A[o + k * 3 + 1] - c.y, dz = A[o + k * 3 + 2] - c.z;
        P[k][0] = (dx * U.x + dy * U.y + dz * U.z) / hu; P[k][1] = (dx * V.x + dy * V.y + dz * V.z) / hv; P[k][2] = (dx * N.x + dy * N.y + dz * N.z) / MARK_DEPTH;
      }
      // all three corners beyond one side of the box: nothing of this face in it
      for (k = 0; k < 3 && !out; k++) {
        var lk = k < 2 ? lim : 1;
        if (P[0][k] > lk && P[1][k] > lk && P[2][k] > lk) out = 1; else if (P[0][k] < -lk && P[1][k] < -lk && P[2][k] < -lk) out = 1;
      }
      if (out) continue;
      var ax = A[o + 3] - A[o], ay = A[o + 4] - A[o + 1], az = A[o + 5] - A[o + 2], bx = A[o + 6] - A[o], by = A[o + 7] - A[o + 1], bz = A[o + 8] - A[o + 2];
      var nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-12) continue;
      var dn = (nx * N.x + ny * N.y + nz * N.z) / nl;
      if (facing ? dn < 0.02 : Math.abs(dn) < 0.02) continue;
      if (shape) {  // the face under the centre: (0, 0) inside its (u, v) triangle, the nearest to depth 0
        var e = function (a, b) { return (P[b][0] - P[a][0]) * (0 - P[a][1]) - (P[b][1] - P[a][1]) * (0 - P[a][0]); };
        var s0 = e(0, 1), s1 = e(1, 2), s2 = e(2, 0), ss = s0 + s1 + s2;
        var z0 = Math.abs(ss) > 1e-12 ? Math.abs((s1 * P[0][2] + s2 * P[1][2] + s0 * P[2][2]) / ss) : 1e9;
        if (((s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0)) && !(shape.z <= z0)) {
          shape.z = z0;
          // moving along u or v on the face: the projection axis takes up the plane's slope (n . U / n . N)
          var fu = (nx * U.x + ny * U.y + nz * U.z) / (nx * N.x + ny * N.y + nz * N.z), fv = (nx * V.x + ny * V.y + nz * V.z) / (nx * N.x + ny * N.y + nz * N.z);
          var Ju = U.clone().addScaledVector(N, -fu).multiplyScalar(hu), Jv = V.clone().addScaledVector(N, -fv).multiplyScalar(hv);
          var ga = Ju.dot(Ju), gb = Ju.dot(Jv), gc = Jv.dot(Jv), mid = (ga + gc) / 2, dev = Math.sqrt((ga - gc) * (ga - gc) / 4 + gb * gb);
          shape.long = Math.sqrt(mid + dev); shape.short = Math.sqrt(Math.max(0, mid - dev)); shape.done = true;
        }
      }
      var poly = [P[0].slice(), P[1].slice(), P[2].slice()];
      for (var ax2 = 0; ax2 < 3 && poly.length; ax2++) for (var sg = -1; sg <= 1 && poly.length; sg += 2) {
        var lm = ax2 < 2 ? lim : 1, next = [];  // keep sg * x <= lm
        for (var i = 0; i < poly.length; i++) {
          var p0 = poly[i], p1 = poly[(i + 1) % poly.length], d0 = sg * p0[ax2] - lm, d1 = sg * p1[ax2] - lm;
          if (d0 <= 0) next.push(p0);
          if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) { var s = d0 / (d0 - d1); next.push([p0[0] + (p1[0] - p0[0]) * s, p0[1] + (p1[1] - p0[1]) * s, p0[2] + (p1[2] - p0[2]) * s]); }
        }
        poly = next;
      }
      if (poly.length < 3) continue;
      for (i = 1; i + 1 < poly.length; i++) [poly[0], poly[i], poly[i + 1]].forEach(function (q) {
        L.pos.push(c.x + U.x * q[0] * hu + V.x * q[1] * hv + N.x * q[2] * MARK_DEPTH, c.y + U.y * q[0] * hu + V.y * q[1] * hv + N.y * q[2] * MARK_DEPTH,
          c.z + U.z * q[0] * hu + V.z * q[1] * hv + N.z * q[2] * MARK_DEPTH);
        L.uv.push(q[0], q[1]); L.inf.push(inf[0], inf[1], inf[2], inf[3]);
      });
      made++;
    }
    return made;
  }
  // all marks of one vehicle part in one geometry
  // `probe` (MapBench.markEdge only): build these marks [{r, grp, kind, p, n}] instead of the battle's
  function buildMarks(probe) {
    fxMarkMeshes.forEach(function (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }); fxMarkMeshes = [];
    var per = {}, info = { hitPoints: fxHits.length, marksFromHits: 0, marksFromStickers: 0, notPlaced: {}, meshes: 0, byKind: [0, 0, 0, 0, 0], holes: [], noCalibre: 0 }, began = performance.now();
    function note(why) { info.notPlaced[why] = (info.notPlaced[why] || 0) + 1; return false; }
    // cal: the hit point's calibre in mm (0 or none: no calibre, `size` the game sticker's modelSizes); d: the shell's
    // direction in the part's frame (none: along the plate's normal)
    function add(r, grp, t, kind, p, nrm, d, size, seed, cal) {
      var key = r.v.id + ':' + r.life.index + ':' + grp, L = per[key] || (per[key] = { r: r, grp: grp, pos: [], uv: [], inf: [], first: 1e9, geo: markPartGeo(r, grp) });
      var N = new T.Vector3(nrm[0], nrm[1], nrm[2]).normalize(), W = new T.Vector3(-d[0], -d[1], -d[2]);
      if (W.lengthSq() < 1e-6) W.copy(N); else W.normalize();  // the projection axis: back along the shell, toward the shooter
      var cosI = Math.max(1e-3, Math.abs(N.dot(W))), stretch = 1 / cosI, kept = Math.min(stretch, MARK_CAP);
      var U = N.clone().addScaledVector(W, -N.dot(W));  // across the section, the way the plate slopes away: the ellipse's long axis
      var round = U.lengthSq() < 1e-8 || stretch < 1.02;
      if (U.lengthSq() < 1e-8) U.set(Math.abs(W.y) < 0.9 ? 0 : 1, Math.abs(W.y) < 0.9 ? 1 : 0, 0).cross(W);
      U.normalize();
      if (round) U.applyAxisAngle(W, seed * Math.PI * 2);  // a round mark: any turn (the client's randomYaw)
      var V = new T.Vector3().crossVectors(W, U), hole = cal > 0 ? cal / 1000 : 0.4 * size;
      var hv = hole / (2 * MARK_HOLE), hu = hv * kept / stretch, lim = MARK_CLIP[kind];
      // the box's depth along the projection: the slope over the mark's kept width, plus 5 cm for the surface's curvature
      var hd = lim * hu * Math.sqrt(Math.max(0, 1 - cosI * cosI)) / cosI + 0.05;
      var c = new T.Vector3(p[0], p[1], p[2]), A = L.geo && L.geo.attributes.position.array, inf = [t, kind, seed, 0], shape = {};
      if (!A) return note('part without its model');
      // the faces facing the shooter; none (a model wound the other way): either way
      if (!markDecal(A, c, U, V, W, hu, hv, hd, lim, L, inf, true, shape) && !markDecal(A, c, U, V, W, hu, hv, hd, lim, L, inf, false, shape)) return note('no face under the mark');
      L.first = Math.min(L.first, t); info.byKind[kind]++;
      if (!(cal > 0)) info.noCalibre++;
      // the drawn hole on the face under the centre (diameter = 2 x MARK_HOLE x the ellipse's half-axes), and the ratio
      // its long axis should have: 1 / cos of the impact angle, held to MARK_CAP
      info.holes.push({ cal: cal > 0 ? cal : null, short: shape.short != null ? +(2 * MARK_HOLE * shape.short).toFixed(5) : null,
        long: shape.long != null ? +(2 * MARK_HOLE * shape.long).toFixed(5) : null, want: +kept.toFixed(4), cos: +cosI.toFixed(4) });
    }
    if (probe) probe.forEach(function (m) { add(m.r, m.grp, 0, m.kind, m.p, m.n, [-m.n[0], -m.n[1], -m.n[2]], 0, 0.5, 100); });
    else fxHits.forEach(function (h, i) {
      var r = recordAt(h[1],h[0]);
      if (!r) return note('vehicle not in the battle file'); if (!r.md.model) return note('vehicle drawn as a box');
      add(r, h[7], h[0], fxClass(h[6]), [h[8], h[9], h[10]], [h[11], h[12], h[13]], [h[14], h[15], h[16]], h[17], fxRand(i * 3 + 1), h[23]) !== false && info.marksFromHits++;
    });
    (probe ? [] : battle.marks || []).forEach(function (m, i) {
      var r = recordAt(m[1],m[0]);
      if (!r) return note('vehicle not in the battle file'); if (!r.md.model) return note('vehicle drawn as a box');
      add(r, m[2], m[0], m[3] ? 4 : 3, [m[4], m[5], m[6]], [m[7], m[8], m[9]], [0, 0, 0], m[10], fxRand(i * 3 + 2)) !== false && info.marksFromStickers++;
    });
    Object.keys(per).forEach(function (key) {
      var L = per[key], g = new T.BufferGeometry();
      if (!L.pos.length) return;
      g.setAttribute('position', new T.Float32BufferAttribute(L.pos, 3));
      g.setAttribute('aUv', new T.Float32BufferAttribute(L.uv, 2));
      g.setAttribute('aI', new T.Float32BufferAttribute(L.inf, 4));
      var mesh = new T.Mesh(g, markMat); mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 5;
      mesh.userData.first = L.first; mesh.visible = false;
      fxPart(L.r, L.grp).add(mesh); fxMarkMeshes.push(mesh); info.meshes++;
    });
    info.ms = Math.round(performance.now() - began);
    if (!probe) fxMarkInfo = info;
    return info;
  }
  // the check of N8 (19.11): a mark centred on a hull's outermost vertex (to the right, left, front, back) - its plate facing
  // up - drawn from straight above in a probe scene with the hull alone; pixels of the mark where the hull's own silhouette
  // (the same camera, the hull in white) has none = the mark sticking out past the armour
  function markEdge() {
    var r = vehicles.filter(function (x) { return x.md.model; })[0], hull = null;
    if (!r) return null;
    r.group.children.forEach(function (o) { if (!hull && o.isMesh && o.material === r.mat) hull = o; });
    var P = hull.geometry.attributes.position, nf = P.count / 3, a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3();
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], best = dirs.map(function () { return { s: -1e9, p: null, n: null }; });
    for (var f = 0; f < nf; f++) {
      a.fromBufferAttribute(P, f * 3); b.fromBufferAttribute(P, f * 3 + 1); c.fromBufferAttribute(P, f * 3 + 2);
      n.subVectors(b, a).cross(c.clone().sub(a)); if (n.lengthSq() < 1e-12) continue; n.normalize(); if (n.y < 0) n.negate();
      if (n.y < 0.6) continue;
      [a, b, c].forEach(function (v) { dirs.forEach(function (d, k) { var s = v.x * d[0] + v.z * d[1]; if (s > best[k].s) best[k] = { s: s, p: v.clone(), n: n.clone() }; }); });
    }
    var rt = new T.WebGLRenderTarget(256, 256), px = new Uint8Array(256 * 256 * 4), mask = new Uint8Array(256 * 256 * 4);
    var white = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }), depthOnly = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
    var sc = new T.Scene(), hm = new T.Mesh(hull.geometry, white); sc.add(hm);
    var oc = new T.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.1, 20), cc = new T.Color(), ca = renderer.getClearAlpha(), time = markU.uTime.value;
    renderer.getClearColor(cc); renderer.setClearColor(0x000000, 0); markU.uTime.value = 10;
    var out = { probes: [] };
    best.forEach(function (bp) {
      if (!bp.p) return;
      var info = buildMarks([{ r: r, grp: 0, kind: 1, p: bp.p.toArray(), n: bp.n.toArray() }]), mm = new T.Mesh(fxMarkMeshes[0].geometry, markMat);
      oc.position.set(bp.p.x, bp.p.y + 5, bp.p.z); oc.up.set(0, 0, 1); oc.lookAt(bp.p); oc.updateMatrixWorld();
      renderer.setRenderTarget(rt);
      hm.material = white; renderer.clear(); renderer.render(sc, oc); renderer.readRenderTargetPixels(rt, 0, 0, 256, 256, mask);
      hm.material = depthOnly; sc.add(mm); renderer.clear(); renderer.render(sc, oc); renderer.readRenderTargetPixels(rt, 0, 0, 256, 256, px); sc.remove(mm);
      var inside = 0, outside = 0;
      for (var q = 0; q < 256 * 256; q++) if (px[q * 4] + px[q * 4 + 1] + px[q * 4 + 2] > 6) { if (mask[q * 4] > 128) inside++; else outside++; }
      out.probes.push({ at: bp.p.toArray().map(function (x) { return +x.toFixed(3); }), inside: inside, outside: outside, hole: info.holes[0] });
    });
    renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); markU.uTime.value = time;
    rt.dispose(); white.dispose(); depthOnly.dispose();
    buildMarks(); fxStep(t);
    out.vehicle = typeOf(r); out.outside = out.probes.reduce(function (s, x) { return s + x.outside; }, 0); out.inside = out.probes.reduce(function (s, x) { return s + x.inside; }, 0);
    return out;
  }
  function setHits(on) { hitsOn = !!on; $('sw-hits').checked = hitsOn; fxStep(t); }
  // the counts check: data events against the effects the page draws over the whole battle (a sweep of the battle in
  // steps of dt, default 1/30 s; every flash lives 0.14 s or more), then the time put back
  function hitsSweep(dt) {
    dt = dt || 1 / 30;
    var t0 = t, on = hitsOn, cnt = { muzzle: {}, muzzleWhy: {}, hit: {}, hitWhy: {} };
    for (var x = 0; x <= tEnd + 1; x += dt) { poseVehicles(x); fxStep(x, cnt); }
    hitsOn = on; poseVehicles(t0); fxStep(t0);
    function tally(drawn, why, total) {
      var o = { events: total, drawn: Object.keys(drawn).length, notDrawn: {} };
      Object.keys(why).forEach(function (i) { if (!drawn[i]) o.notDrawn[why[i]] = (o.notDrawn[why[i]] || 0) + 1; });
      o.unaccounted = total - o.drawn - Object.keys(o.notDrawn).reduce(function (a, k) { return a + o.notDrawn[k]; }, 0);
      return o;
    }
    var byClass = [0, 0, 0], drawnByClass = [0, 0, 0];
    fxHits.forEach(function (h, i) { var c = fxClass(h[6]); byClass[c]++; if (cnt.hit[i]) drawnByClass[c]++; });
    return { dt: dt, muzzleFlashes: tally(cnt.muzzle, cnt.muzzleWhy, fxMuzzles.length), hitFlashes: tally(cnt.hit, cnt.hitWhy, fxHits.length),
      hitPointsByClass: { penetration: byClass[0], notPierced: byClass[1], ricochet: byClass[2] },
      hitFlashesDrawnByClass: { penetration: drawnByClass[0], notPierced: drawnByClass[1], ricochet: drawnByClass[2] },
      marks: fxMarkInfo, data: { hitEvents: new Set(fxHits.map(function (h) { return h[3]; })).size, hitPoints: fxHits.length,
        stickerMarks: (battle.marks || []).length, muzzles: fxMuzzles.length, build: battle.effectStats } };
  }

  // ------------------------------------------------------------------ camera
  // round 5d: tyOff = the free camera's target height above the ground (R/F change it); tyGoal = the height the target
  // glides to after a pan (the ground under the new target + tyOff), so orbit and zoom pivot on the ground looked at
  var cam = { tx: 0, ty: 30, tz: 0, yaw: 0.6, pitch: 0.75, dist: 700, tyOff: 1, tyGoal: null }, follow = null, keys = {}, camHeld = false;
  // 1.20 (the user on 1.19): one rule in every mode - the eye never under the ground -, with one small clearance EYE_FLOOR m
  // (the least that keeps the camera's near plane, 0.25 m, out of it; was 0.9 m for the orbit, none in the shot view), so
  // the eye can follow a tracer passing low over a bump; the orbit's lowest pitch (rad, below the centre)
  var EYE_FLOOR = 0.3, PITCH_MIN = -1.2;
  // BACKLOG 133 (23.11, the user: his own camera looked less smooth than the scripted shot camera, its sensitivity fine):
  // `cam` is the camera drawn; the user's input (drag, wheel, WASD, R/F) moves camGoal by exactly the amounts it
  // moved `cam` before, and once a rendered frame `cam` eases toward camGoal (easeCam: k = 1 - exp(-dt / tau), the same
  // path at any frame rate). Every programmatic placement (start view, follow, shot view, a list's jump, the carried
  // state, the bench and test API) sets both at once through camSnap: a jump stays a jump. Settings' "smooth camera"
  // off: k = 1, the camera at the goal every frame as before.
  var camGoal = { tx: cam.tx, ty: cam.ty, tz: cam.tz, yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist };
  // the time constants (s), guesses the user judges: turn and pan 25 ms, the wheel 60 ms (23.11, the plan of
  // outputs/stutter-audit-2026-11-23.md: 40 / 120 ms felt as lag; the wheel also takes WHEEL_FIRST of its step at once, zoomBy)
  var CAM_EASE = { yaw: 0.025, pitch: 0.025, tx: 0.025, ty: 0.025, tz: 0.025, dist: 0.06 };
  function easeCam(cur, goal, dt, smooth) {
    for (var k in CAM_EASE) {
      var f = smooth && dt >= 0 ? 1 - Math.exp(-dt / CAM_EASE[k]) : 1, d = goal[k] - cur[k];
      cur[k] = Math.abs(d * (1 - f)) < 1e-6 ? goal[k] : cur[k] + d * f;  // within a micrometre / microradian: on the goal, exactly
    }
  }
  // end easeCam (tests/test_camera_ease.cjs reads CAM_EASE and easeCam from here up)
  // a programmatic placement: the goal takes `cam`'s values (all six, or the named ones)
  function camSnap(keys) { (keys || ['tx', 'ty', 'tz', 'yaw', 'pitch', 'dist']).forEach(function (k) { camGoal[k] = cam[k]; }); }
  function glideTarget(dt) {
    if (follow || cam.tyGoal == null) return;
    var d = cam.tyGoal - camGoal.ty;
    if (Math.abs(d) < 0.005) { camGoal.ty = cam.tyGoal; cam.tyGoal = null; return; }
    camGoal.ty += d * (1 - Math.exp(-dt / 0.12));  // time constant 0.12 s: no jump over a cliff edge, no lag felt
  }
  // the follow's glide (Z15) as one step: the orbit's centre from g's start {x, y, z,
  // t0} toward (x, y, z) over FOLLOW_GLIDE s, eased in and out; true once there
  function glideAt(g, x, y, z) {
    var u = Math.min(1, (performance.now() - g.t0) / 1000 / FOLLOW_GLIDE), s = u * u * (3 - 2 * u);
    cam.tx = g.x + (x - g.x) * s; cam.ty = g.y + (y - g.y) * s; cam.tz = g.z + (z - g.z) * s;
    return u >= 1;
  }
  // a clicked point's turn (focusPoint) as one step: the eye stays at g.eye (game axes), the look turns from (yaw0, pitch0)
  // by (dyaw, dpitch) over FOLLOW_GLIDE s, eased in and out, the orbit's centre g.dist m ahead of the eye - at the end on
  // the point clicked; true once there
  function turnAt(g) {
    var u = Math.min(1, (performance.now() - g.t0) / 1000 / FOLLOW_GLIDE), s = u * u * (3 - 2 * u), h;
    cam.yaw = g.yaw0 + g.dyaw * s; cam.pitch = g.pitch0 + g.dpitch * s; cam.dist = g.dist; h = g.dist * Math.cos(cam.pitch);
    cam.tx = g.eye[0] - h * Math.sin(cam.yaw); cam.ty = g.eye[1] - g.dist * Math.sin(cam.pitch); cam.tz = g.eye[2] + h * Math.cos(cam.yaw);
    return u >= 1;
  }
  function placeCamera() {
    if (fp) fp.aim = null;   // the first person's sight: fpPlace's word each frame, none while another driver places the camera
    // the shot view (21.11, NOTEBOOK S2): during its episode the camera rides with the shooter (shot-view.js camera(): the
    // eye, its turn and field of view); after it the orbit's centre is on the target (its focus, ridden with it)
    var sp = shotView ? shotView.camera(t) : null;
    camHeld = !!(sp && (sp.position || sp.focus));   // 30.11 after 1.46: the shot view drives the camera - holdCamera leaves it
    if (sp && sp.position) {
      camera.position.copy(sp.position);
      // never under the ground (1.20): a first-person eye (the replay's camera, the gun, the shell's line) kept EYE_FLOOR
      // over it
      var gf = heightAt ? heightAt(camera.position.x, -camera.position.z) + EYE_FLOOR : -Infinity;
      if (camera.position.y < gf) camera.position.y = gf;
      if (sp.quaternion) camera.quaternion.copy(sp.quaternion); else camera.lookAt(sp.look);
      if (camera.fov !== sp.fov) { camera.fov = sp.fov; camera.updateProjectionMatrix(); }
      return;
    }
    // the first person from a vehicle (BACKLOG 166, fpPlace): after the shot view, before the follow it rides on
    if (fp && follow === fp.r && fpPlace()) return;
    if (sp && sp.focus) { cam.tx = sp.focus.x; cam.ty = sp.focus.y; cam.tz = -sp.focus.z; cam.tyGoal = null; camSnap(['tx', 'ty', 'tz']); }
    var p = follow ? followPoint(follow) : null;
    if (follow && !p && followSrcShown !== null) { followSrcShown = null; followWarn(null); }
    if (p) {
      // Z15 (23.11): a new place to follow (the row just clicked, the vehicle lost or back in sight) glides there when the
      // follow came from the team list and "smooth camera" is on; then the camera rides with it exactly
      // 23.11: the follow's zoom waits for a known place (setFollow: no dive at an empty place); a new kind of place (in view,
      // last seen, the minimap's) says so once (followWarn)
      if (followSrc !== followSrcShown) { followSrcShown = followSrc; if (followSrc !== 'seen') followWarn(followSrc); }
      var key = followSrc === 'seen' ? 'seen' : followSrc + ':' + followAt, fgx = p.x, fgy = p.y + 2.5, fgz = p.z;
      if (key !== followKey) { followKey = key; followGlide = followSmooth && smoothCam() ? { x: cam.tx, y: cam.ty, z: cam.tz, t0: performance.now() } : null; }
      if (followGlide) { if (glideAt(followGlide, fgx, fgy, fgz)) followGlide = null; }
      else { cam.tx = fgx; cam.ty = fgy; cam.tz = fgz; }
      camSnap(['tx', 'ty', 'tz']);
    } else if (focusGlide && !follow) {
      // a clicked point of the map (focusPoint): the camera turns to it where it stands
      if (turnAt(focusGlide)) { focusGlide = null; if (heightAt) cam.tyOff = Math.max(0, cam.ty - heightAt(cam.tx, cam.tz)); }
      camSnap();
    }
    var x = cam.tx + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), y = cam.ty + cam.dist * Math.sin(cam.pitch),
      z = -cam.tz + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw);
    // never below the ground, in every mode (1.20, the user on 1.19: the shot view had no floor at all): the orbit's eye at
    // least EYE_FLOOR over the drawn ground under it. The orbit may go below its centre (pitch down to PITCH_MIN): the
    // floor is the limit; held by the floor, the pitch follows the eye, so dragging up again moves it at once
    if (heightAt) {
      var gy = heightAt(x, -z) + EYE_FLOOR;
      // (BACKLOG 133) the goal held there too, unless the user is already turning up from it
      if (y < gy) { y = gy; if (cam.pitch < 0) { cam.pitch = Math.asin(Math.max(-1, Math.min(1, (y - cam.ty) / cam.dist))); camGoal.pitch = Math.max(camGoal.pitch, cam.pitch); } }
    }
    camera.position.set(x, y, z); camera.lookAt(cam.tx, cam.ty, -cam.tz);
  }
  var drag = null;
  // a click, not a drag (23.11's rule, one owner since 21.12): the left button pressed and released within CLICK.ms with
  // at most CLICK.px of movement between (pure)
  var CLICK = { px: 4, ms: 400 };
  function isClick(d, now) { return !!d && d.b === 0 && d.moved <= CLICK.px && now - d.t0 <= CLICK.ms; }
  renderer.domElement.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // round 14: pan by the right button or Shift + left (the game's browser gives the right button and Shift + click only
  // when the mod switches them on); orbit by the left button alone. 20.11 (the user: one function, not several buttons
  // "just in case"): the middle button (let through by the mod in both windows) and any other one do nothing here
  renderer.domElement.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 && e.button !== 2) { if (e.button === 1) e.preventDefault(); return; }  // the middle one: not even the browser's autoscroll
    drag = { x: e.clientX, y: e.clientY, b: e.button === 0 && e.shiftKey ? 2 : e.button, moved: 0, t0: performance.now() }; renderer.domElement.setPointerCapture(e.pointerId);
    // Mouse smoothing '3' (27.11, as in build 1.36): the frame loop's pointer object (web/frame.js); the frame applies it
    if (dragDirect()) { drag.p = BullbaFrame.pointer(smoothKind()); drag.p.start(e, e.clientX, e.clientY); drag.px = e.clientX; drag.py = e.clientY; drag.pos = { x: e.clientX, y: e.clientY, more: false }; }
  });
  // 23.11 (the user): a single short left click (no drag) on a drawn vehicle follows it - the team row's path (followFromList)
  // 29.11 (D-131, the user on 1.40): the shot view module (shotView) is kept for the page's life once created - only an
  // OPEN view (shotView.active()) has a say. 29.11 (the user: an action gets its response): with a view open the click on
  // its target is the view's own (Hits' pin, shotView.owns); on any other vehicle it follows it as outside the view, the
  // view staying open (setFollow: who drives the camera)
  renderer.domElement.addEventListener('pointerup', function (e) {
    if (drag && drag.p) dragFrame(null);  // '3': what its pointer still holds, applied now
    var d = drag; drag = null;
    if (!isClick(d, performance.now())) return;
    var r = pickVehicle(e.clientX, e.clientY);
    // 21.12 (the user): a click on no vehicle - the camera's focus to the point of the map clicked (focusPoint)
    if (!r) { focusPoint(e.clientX, e.clientY); return; }
    if (follow === r || (shotView && shotView.active() && shotView.owns(r.v.id))) return;
    followFromList(r);
  });
  // 21.12 (BACKLOG 166): a double click on a drawn vehicle - its first person (fpEnter); the browser's own dblclick, so the
  // single click above is not held back (its first click has already followed the vehicle). The open shot view's target
  // keeps its clicks (Hits' pin)
  renderer.domElement.addEventListener('dblclick', function (e) {
    var r = pickVehicle(e.clientX, e.clientY);
    if (!r || (shotView && shotView.active() && shotView.owns(r.v.id))) return;
    fpEnter(r);
  });
  renderer.domElement.addEventListener('pointermove', function (e) {
    if (!drag) { hoverWant(e.clientX, e.clientY); return; }   // no button held: the vehicle under the pointer (hoverStep)
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.p) { drag.p.add(e); return; }  // '3': stored here, applied by the frame (dragFrame)
    dragBy(dx, dy, false);
  });
  // A drag's step of (dx, dy) px: the orbit 0.005 rad a pixel, the pan through move(); a move of no pixel (a button pressed
  // mid-drag) makes no step and keeps the follow. `direct` (Mouse smoothing '3'): the camera takes the step together with
  // its goal, so easeCam has nothing left of it; what other input (the wheel, the keys, the ground glide) left to ease stays.
  function dragBy(dx, dy, direct) {
    if (!dx && !dy) return;
    if (fp && drag.b === 0) fpEnd(true);   // an orbit drag takes the camera back from the first person (BACKLOG 166), the follow kept
    if (drag.b === 0) {
      focusGlide = null;   // a hand on the camera stops a turn to a clicked point (turnAt); so do the wheel, R / F and move()
      var p0 = camGoal.pitch; camGoal.yaw -= dx * 0.005; camGoal.pitch = Math.max(PITCH_MIN, Math.min(1.55, p0 + dy * 0.005));
      if (direct) { cam.yaw -= dx * 0.005; cam.pitch += camGoal.pitch - p0; }
    } else {
      setFollow(null); var s = Math.max(camGoal.dist, PAN.floor) * 0.0015, x0 = camGoal.tx, z0 = camGoal.tz;
      move(-dx * s, dy * s);  // round 5e: the ground follows the cursor; below 12 m the 12 m rate
      if (direct) { cam.tx += camGoal.tx - x0; cam.tz += camGoal.tz - z0; }
    }
  }
  // Once a frame before the camera eases (frameBody): the '3' pointer at the frame `now` (null: all it holds, the drag's
  // end) turned into the drag's step.
  function dragFrame(now) {
    if (!drag || !drag.p) return;
    var p = now === null ? drag.p.flush(drag.pos) : drag.p.at(now, drag.pos), dx = p.x - drag.px, dy = p.y - drag.py;
    drag.px = p.x; drag.py = p.y; dragBy(dx, dy, true);
  }
  // the drawn vehicle under a screen point: the nearest one a ray hits (its model or its marker), else the one whose centre or
  // marker lies within PICK_PX px of it; null: none. Only vehicles drawn now.
  var pickRay = null, pickNdc = null, pickV = new T.Vector3(), PICK_PX = 20;
  // the page's one ray through a screen point (the scene's axes; pickRay.ray), shared by the vehicles' pick and the click on the
  // map (focusPoint); null: no canvas size
  function screenRay(cx, cy) {
    var rc = renderer.domElement.getBoundingClientRect(); if (!rc.width || !rc.height) return null;
    pickRay = pickRay || new T.Raycaster(); pickNdc = pickNdc || new T.Vector2();
    pickNdc.set((cx - rc.left) / rc.width * 2 - 1, -(cy - rc.top) / rc.height * 2 + 1);
    camera.updateMatrixWorld(); pickRay.setFromCamera(pickNdc, camera); pickRay.camera = camera;
    return rc;
  }
  // exact: only a vehicle whose model the ray hits - no marker over it, no PICK_PX (the first person's centre mark)
  function pickVehicle(cx, cy, exact) {
    var rc = screenRay(cx, cy); if (!rc) return null;
    var best = null, bd = Infinity;
    vehicles.forEach(function (r) {
      if (!r.visible || !r.group || !r.group.visible || r.veiled) return;   // a veiled one (the eye inside it) is not seen
      var hit = pickRay.intersectObject(r.group, true).filter(function (h) { return !exact || h.object.isMesh; })[0];
      if (hit && hit.distance < bd) { bd = hit.distance; best = r; }
    });
    if (best || exact) return best;
    bd = PICK_PX * PICK_PX;
    vehicles.forEach(function (r) {
      if (!r.visible || !r.group || !r.group.visible || r.veiled) return;
      [r.group, r.bar].forEach(function (o) {
        if (!o) return;
        o.getWorldPosition(pickV).project(camera); if (pickV.z > 1 || pickV.z < -1) return;
        var px = (pickV.x + 1) / 2 * rc.width + rc.left - cx, py = (1 - pickV.y) / 2 * rc.height + rc.top - cy, d2 = px * px + py * py;
        if (d2 < bd) { bd = d2; best = r; }
      });
    });
    return best;
  }
  // A CLICK ON THE MAP (21.12.2026, the user; 22.12, his correction: the camera must not travel): a single left click on the
  // ground inside the playable map's bounds (no vehicle under it: pickVehicle) turns the camera to that point where it
  // stands (turnAt, FOLLOW_GLIDE s): the point comes to the middle of the view and is what the camera orbits round from then
  // on, its distance to the eye the orbit's new distance. It ends a follow (setFollow(null), the pan's path). Outside the
  // bounds, on the sky, or with a shot view open (its camera drives the centre) nothing happens. The point: the page's one
  // ray (screenRay) marched to the DRAWN ground (heightAt, the mesh's own triangles); objects on the ground are not hit -
  // the ground behind them is taken, on the same line of sight. An orbit drag, a pan or the wheel stops the turn.
  // FOCUS_REACH m: how far along the ray the ground is looked for (the camera's far plane); FOCUS_STEP: the march's step,
  // a share of the distance already gone, at least FOCUS_STEP.min m (then 30 halvings).
  var FOCUS_REACH = 4000, FOCUS_STEP = { min: 0.5, share: 0.01 }, focusGlide = null;
  // whether game point (x, z) lies in box b [x0, z0, x1, z1] (pure)
  function insideBox(b, x, z) { return !!b && x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]; }
  // the first ground point along a ray (game axes: o the start, d a unit direction) under `far` m, by the ground's height
  // h(x, z); null: none (the ray stays over the ground, or starts under it). Pure.
  function groundAlong(o, d, h, far) {
    function over(s) { return o[1] + d[1] * s - h(o[0] + d[0] * s, o[2] + d[2] * s); }
    if (!(over(0) > 0)) return null;
    var a = 0, b = -1;
    for (var s = 0; s < far;) {
      var n = Math.min(far, s + Math.max(FOCUS_STEP.min, s * FOCUS_STEP.share));
      if (over(n) <= 0) { a = s; b = n; break; }
      s = n;
    }
    if (b < 0) return null;
    for (var k = 0; k < 30; k++) { var m = (a + b) / 2; if (over(m) > 0) a = m; else b = m; }
    return [o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b];
  }
  function focusPoint(cx, cy) {
    if (!heightAt || !mapData || (shotView && shotView.active())) return false;
    if (!screenRay(cx, cy)) return false;
    var R = pickRay.ray, p = groundAlong([R.origin.x, R.origin.y, -R.origin.z], [R.direction.x, R.direction.y, -R.direction.z], heightAt, FOCUS_REACH);
    if (!p || !insideBox(mapData.arena || mapData.box, p[0], p[2])) return false;
    // the eye and the look as drawn now, before setFollow puts a first person's orbit behind the vehicle
    var e = camera.position, eye = [e.x, e.y, -e.z], l = camera.getWorldDirection(new T.Vector3());
    var bx = eye[0] - p[0], by = eye[1] - p[1], bz = p[2] - eye[2], dist = Math.sqrt(bx * bx + by * by + bz * bz), yaw0 = Math.atan2(-l.x, -l.z), dyaw = Math.atan2(bx, bz) - yaw0;
    var pitch0 = Math.asin(Math.max(-1, Math.min(1, -l.y))), pitch = Math.max(PITCH_MIN, Math.min(1.55, Math.asin(by / dist)));
    setFollow(null);
    // smooth camera off: at once, as a follow (placeCamera)
    focusGlide = { eye: eye, to: p, dist: dist, yaw0: yaw0, dyaw: Math.atan2(Math.sin(dyaw), Math.cos(dyaw)), pitch0: pitch0, dpitch: pitch - pitch0, t0: smoothCam() ? performance.now() : -Infinity };
    cam.tyGoal = null;
    requestRender();
    return true;
  }
  // THE VEHICLE UNDER THE POINTER (21.12.2026, the user: as the game outlines a target): its outline, green for an ally (the
  // player's own included), red for an enemy - the team lists' own colours (rows.css --mint / --red); a vehicle
  // not drawn or one the eye is inside (veiled) is not outlined; a wreck is, since 22.12 (the user), and so is the vehicle
  // whose row of the team lists the pointer is on (hoverTile, set by the lists; one not drawn: its ghost), which goes before the scene's own. The scene's own three.js renderer (Hits' viewer, which the
  // shot view uses, is another renderer and draws its outline in its own pass): the inverted hull - each body mesh drawn once
  // more from its back faces, pushed out along smoothed normals by OUTLINE_PX screen pixels (a guess), so only a rim stands
  // round the silhouette. The pick is pickVehicle's, run at most once a frame (hoverStep, from frameBody) and only after the
  // pointer moved or every HOVER_MS while it rests (vehicles move under it); none while a button is held.
  // 22.12 (the user: as in the game): in the first person the vehicle under the view's centre mark (fpCentre, fpSight) is
  // outlined too, an ally or an enemy, no wreck; it goes before the pointer's. And as in the game the outer contour alone, no
  // lines inside it: a mask of the whole vehicle (OUTLINE_BIT of the stencil, whatever stands before it) is drawn first and
  // the rim only outside it. With a shot view open the mask is left out (its overlay reads the stencil as whole numbers).
  var OUTLINE_BIT = 4, OUTLINE_ORDER = 8, outlineMask = null, hoverPlain = false, fpCentre = null;   // the orders: after the ghosts (7), before the markers (10)
  var OUTLINE_PX = 2, HOVER_MS = 200, hoverAt = null, hoverTile = null, hovered = null, hoverSeen = 0, outlineMats = {}, outlinePx = { value: OUTLINE_PX }, outlineView = { value: new T.Vector2(1, 1) };
  // the outline's colour of a vehicle's role ('own' | 'ally' | 'enemy'), from the lists' colours css {mint, red} (pure)
  function outlineColor(role, css) { return role === 'enemy' ? css.red : css.mint; }
  // the vertex normals averaged over every face that meets at a place (a flat-faced model's split vertices made one), so the
  // pushed-out hull stays closed (pure: pos Float32Array xyz, idx the triangles' indices or null)
  function smoothNormals(pos, idx) {
    var n = pos.length / 3, out = new Float32Array(pos.length), key = new Map(), slot = new Int32Array(n);
    for (var i = 0; i < n; i++) {
      var k = Math.round(pos[3 * i] * 1e4) + ',' + Math.round(pos[3 * i + 1] * 1e4) + ',' + Math.round(pos[3 * i + 2] * 1e4);
      if (!key.has(k)) key.set(k, i); slot[i] = key.get(k);
    }
    var tris = idx ? idx.length / 3 : n / 3;
    for (var f = 0; f < tris; f++) {
      var a = idx ? idx[3 * f] : 3 * f, b = idx ? idx[3 * f + 1] : 3 * f + 1, c = idx ? idx[3 * f + 2] : 3 * f + 2;
      var ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2];
      var vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      if (!(nl > 0)) continue;
      // each corner takes the face's unit normal weighted by the face's angle there: a box's corner points out of the
      // corner however its faces are split into triangles
      [a, b, c].forEach(function (v, q) {
        var p = [a, b, c][(q + 1) % 3], w = [a, b, c][(q + 2) % 3];
        var ax = pos[3 * p] - pos[3 * v], ay = pos[3 * p + 1] - pos[3 * v + 1], az = pos[3 * p + 2] - pos[3 * v + 2];
        var bx = pos[3 * w] - pos[3 * v], by = pos[3 * w + 1] - pos[3 * v + 1], bz = pos[3 * w + 2] - pos[3 * v + 2];
        var cs = (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) || 1), ang = Math.acos(Math.max(-1, Math.min(1, cs))) / nl;
        var s = slot[v]; out[3 * s] += nx * ang; out[3 * s + 1] += ny * ang; out[3 * s + 2] += nz * ang;
      });
    }
    for (var j = 0; j < n; j++) {
      var s0 = slot[j], x = out[3 * s0], y = out[3 * s0 + 1], z = out[3 * s0 + 2], l = Math.hypot(x, y, z) || 1;
      out[3 * j] = x / l; out[3 * j + 1] = y / l; out[3 * j + 2] = z / l;
    }
    return out;
  }
  function cssColour(name, fallback) {
    var v = window.getComputedStyle ? window.getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
    return v || fallback;
  }
  // drawn among the see-through things: after everything solid and a ghost's own depth, and after the mask
  function outlineMaterial(colour) {
    if (outlineMats[colour]) return outlineMats[colour];
    return (outlineMats[colour] = new T.ShaderMaterial({
      uniforms: { uColor: { value: new T.Color(colour) }, uPx: outlinePx, uView: outlineView },
      vertexShader: 'attribute vec3 oNormal; uniform float uPx; uniform vec2 uView;\nvoid main() {\n  vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n' +
        '  vec2 d = (projectionMatrix * vec4(normalize(normalMatrix * oNormal), 0.0)).xy; float l = length(d);\n  if (l > 1e-6) c.xy += d / l * uPx * 2.0 / uView * c.w;\n  gl_Position = c;\n}',
      fragmentShader: 'uniform vec3 uColor;\nvoid main() {\n  gl_FragColor = vec4(uColor, 1.0);\n  #include <colorspace_fragment>\n}',
      side: T.BackSide, fog: false, transparent: true,
      stencilWrite: true, stencilRef: OUTLINE_BIT, stencilFuncMask: OUTLINE_BIT, stencilWriteMask: 0, stencilFunc: T.NotEqualStencilFunc }));
  }
  function maskMaterial() {
    return outlineMask || (outlineMask = new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, forceSinglePass: true, colorWrite: false, depthWrite: false, depthTest: false, fog: false,
      stencilWrite: true, stencilRef: OUTLINE_BIT, stencilWriteMask: OUTLINE_BIT, stencilFunc: T.AlwaysStencilFunc, stencilZPass: T.ReplaceStencilOp }));
  }
  // vehicle (or ghost) r's outline shown (colour) or hidden (null): a child mesh per body mesh of each of its parts, made once
  function outline(r, colour) {
    (r.parts && r.parts.length ? r.parts : [r]).forEach(function (part) {
      var g = part.group; if (!g) return;
      var bodies = [];
      g.traverse(function (m) { if (m.isMesh && !m.userData.outline && m.material === part.mat) bodies.push(m); });
      bodies.forEach(function (m) {
        var o = m.userData.outlineMesh;
        if (!o && colour) {
          var src = m.geometry, geo = src.userData.outlineGeo, ix = src.getIndex();   // one a geometry: vehicles of a type and their ghosts share it
          if (!geo) {
            geo = src.userData.outlineGeo = new T.BufferGeometry();
            geo.setAttribute('position', src.getAttribute('position')); if (ix) geo.setIndex(ix);
            geo.setAttribute('oNormal', new T.BufferAttribute(smoothNormals(src.getAttribute('position').array, ix ? ix.array : null), 3));
          }
          o = m.userData.outlineMesh = new T.Mesh(geo, outlineMaterial(colour)); o.renderOrder = OUTLINE_ORDER + 1;
          var mask = m.userData.outlineMaskMesh = new T.Mesh(src, maskMaterial()); mask.renderOrder = OUTLINE_ORDER;
          [mask, o].forEach(function (x) { x.userData.outline = true; x.castShadow = false; x.receiveShadow = false; x.raycast = function () {}; m.add(x); });   // never picked
        }
        if (!o) return;
        if (colour) o.material = outlineMaterial(colour);
        o.visible = !!colour; m.userData.outlineMaskMesh.visible = !!colour && !hoverPlain;
      });
    });
  }
  // the pointer's place over the canvas (null: gone); the pick waits for the frame (hoverStep)
  function hoverWant(x, y) { hoverAt = x == null ? null : { x: x, y: y, moved: true }; }
  // the vehicle under the first person's centre mark, on the canvas as it was drawn last (every frame: the gun moves); null: none
  function sightVehicle() {
    if (!fp || !fpCentre) return null;
    var rc = renderer.domElement.getBoundingClientRect(), r = pickVehicle(rc.left + fpCentre.x * rc.width, rc.top + fpCentre.y * rc.height, true);
    return r && tileState(r) !== 'dead' ? r : null;
  }
  function hoverStep(now) {
    var r = null, aimed = hoverTile ? null : sightVehicle(), plain = !!(shotView && shotView.active());
    if (aimed) r = aimed;
    else if (hoverTile) r = hoverTile.visible ? hoverTile : hoverTile.ghost || null;   // 22.12: not drawn - its ghost, when it has one
    else if (hoverAt && !drag && (hoverAt.moved || now - hoverSeen > HOVER_MS)) { hoverAt.moved = false; hoverSeen = now; r = pickVehicle(hoverAt.x, hoverAt.y); }
    else if (hoverAt && !drag) r = hovered && !hovered.isGhost ? hovered : null;
    if (r && !r.isGhost && (r.veiled || !r.visible)) r = null;
    if (r) { renderer.getDrawingBufferSize(outlineView.value); outlinePx.value = OUTLINE_PX * Math.min(1, ratioSet); }   // the pixel width follows a resize; a stretched picture's rim is no wider
    if (r === hovered && plain === hoverPlain) return;
    if (hovered) outline(hovered, null);
    hovered = r; hoverPlain = plain;
    if (r) {
      outline(r, outlineColor(r.role, { mint: cssColour('--mint', '#68d7be'), red: cssColour('--red', '#fb8580') }));
    }
    requestRender();
  }
  renderer.domElement.addEventListener('pointerleave', function () { hoverWant(null); });
  // round 5d: one wheel click (deltaY 100) moves 23 % of the distance to the point looked at in, 30 % out (the same
  // ratio back), at least 0.8 m: 300 m -> 2 m in about 19 clicks; down to 1 m from the target (an eye ~1 m over the ground)
  var ZOOM = { inFrac: 0.23, outFrac: 0.30, floor: 0.8, min: 1.0, max: 2500 };
  function zoomBy(clicks) {
    if (fp) { fpWheel(Math.max(-3, Math.min(3, clicks))); return; }   // the first person: its field of view (BACKLOG 166)
    focusGlide = null;
    var n = Math.min(3, Math.abs(clicks)), d = camGoal.dist;
    d = clicks > 0 ? d + Math.max(ZOOM.outFrac * d, ZOOM.floor) * n : d - Math.max(ZOOM.inFrac * d, ZOOM.floor) * n;
    camGoal.dist = Math.max(ZOOM.min, Math.min(ZOOM.max, d));
    if (smoothCam()) cam.dist += (camGoal.dist - cam.dist) * WHEEL_FIRST;  // half the step on this frame, the rest eased
  }
  var WHEEL_FIRST = 0.5;
  renderer.domElement.addEventListener('wheel', function (e) { e.preventDefault(); zoomBy(e.deltaY / (e.deltaMode === 1 ? 3 : 100)); }, { passive: false });
  // round 5e (the user's word): WASD speed grows with the camera distance much less steeply than zoom and never dies
  // near the ground: 150 m/s x (max(dist, 12 m) / 150 m)^0.6 - 150 m/s at 150 m as before, 33 m/s at 12 m and below
  // (was 20), 78 m/s at 50 m (was 50), 810 m/s at 2500 m (was 2500)
  var PAN = { floor: 12, ref: 150, pow: 0.6 };
  function panSpeed(d) { return PAN.ref * Math.pow(Math.max(d, PAN.floor) / PAN.ref, PAN.pow); }
  // 29.11 after 1.45 (the user: the camera flew off the map and he could not find the way back): the camera held to the
  // drawn ground, the built box (mapData.box: the playable box plus mapbuild.js MARGIN, or to the chunks' end with
  // Settings' extent 'chunks'; game x / z, [x0, z0, x1, z1]) - in 1.46 its focus point, since 30.11 after 1.46 its eye
  // (below). Each axis is held on its own, so at an edge only the outward part of a move is taken away and the part
  // along it goes on: no wall, no bounce. The focus height over the ground (tyOff, R/F) is held in FOCUS_HEIGHT m - a
  // guess: 0 = no lower than the ground, 500 m = still looking down on the map from up to 2500 m away. One owner,
  // holdCamera: every pan through move(), and once a frame (keyMove) what came from elsewhere - an orbit drag, the wheel,
  // a carried or stored view, a list's camera, the shot view's hand-over - is brought in by the camera's own easing.
  // 30.11 after 1.46 (the user's case on 1.46: with the wheel rolled out - to 1250 m, to 2500 m - the eye of a 1 km map
  // stood far outside it whatever he did, the focus held on the drawn ground; his word: limit the camera itself, let the
  // focus go free): the EYE's horizontal place (placeCamera's orbit eye, eyeOf) stays inside the built box grown by
  // EYE_MARGIN of its longer side (a GUESS: half - the map still seen from outside its edge; 560 m round a 1 km map). The
  // focus has no horizontal limit of its own. When a pan, the keys, an orbit drag or the wheel would carry the eye out,
  // focus and eye move together by the overshoot, each axis on its own: the camera slides along the limit, never stalls.
  // The focus height limit stays (it does not stand in the way of his case).
  var FOCUS_HEIGHT = { min: 0, max: 500 }, EYE_MARGIN = 0.5;
  function focusInside(b, x, z) { return [Math.max(b[0], Math.min(b[2], x)), Math.max(b[1], Math.min(b[3], z))]; }
  function eyeBox(b) { var m = EYE_MARGIN * Math.max(b[2] - b[0], b[3] - b[1]); return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; }
  function eyeOf(c) { var h = c.dist * Math.cos(c.pitch); return [c.tx + h * Math.sin(c.yaw), c.tz - h * Math.cos(c.yaw)]; }   // game x / z
  // following a vehicle and a shot view holding the camera (camHeld, set by placeCamera) drive the centre themselves: left alone
  function holdCamera() {
    if (follow || camHeld || !mapData) return false;
    var b = mapData.box || mapData.arena; if (!b) return false;
    var e = eyeOf(camGoal), p = focusInside(eyeBox(b), e[0], e[1]), off = Math.max(FOCUS_HEIGHT.min, Math.min(FOCUS_HEIGHT.max, cam.tyOff));
    if (p[0] === e[0] && p[1] === e[1] && off === cam.tyOff) return false;
    camGoal.tx += p[0] - e[0]; camGoal.tz += p[1] - e[1]; cam.tyOff = off;
    if (heightAt) cam.tyGoal = heightAt(camGoal.tx, camGoal.tz) + cam.tyOff;  // the height glides there (glideTarget)
    return true;
  }
  function move(right, fwd) { // in the screen's ground plane, game coordinates (z north = scene -z)
    if (shotView) shotView.panned();  // the shot view: a pan or a move key frees the orbit's centre from the target
    focusGlide = null;   // and stops a turn to a clicked point (focusPoint)
    var sy = Math.sin(camGoal.yaw), cy = Math.cos(camGoal.yaw);
    camGoal.tx += right * cy - fwd * sy; camGoal.tz += right * sy + fwd * cy;
    holdCamera();
    if (heightAt) cam.tyGoal = heightAt(camGoal.tx, camGoal.tz) + cam.tyOff;
  }
  // end move (tests/test_camera_focus.cjs reads from FOCUS_HEIGHT up to here)
  // The camera's keys (28.11, the user: the arrows are the focused control's - a slider steps one step a press, the browser's
  // own behaviour - so they no longer move the camera; round 14's numpad twins of the arrows went with them): W/A/S/D move,
  // R/F up and down, by e.code; Space plays. Nothing here prevents an arrow's default.
  var CAMERA_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, KeyR: 1, KeyF: 1 };
  window.addEventListener('keydown', function (e) { if (CAMERA_KEYS[e.code]) keys[e.code] = true; if (e.code === 'Space') { togglePlay(); e.preventDefault(); } });
  window.addEventListener('keyup', function (e) { if (CAMERA_KEYS[e.code]) keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; });
  // end camera keys
  // The wheel and the arrows over a slider: one step a notch or a press, the handler Bullba Hits has (web/slider-wheel.js).
  // 28.11 after 1.38 (the user, for a fine moment): the time bar too - a notch is its step, 0.1 s of battle time, through its
  // 'input' as a drag; the bar shows the clock t only now and then (the frame loop), so each step starts from t (wheelLive).
  // The speed buttons (data-wheel="choice"): a notch clicks the next faster (wheel up) or slower one.
  function wheelLive(el) { return el && el.id === 'slider' ? t : null; }
  if (window.BullbaSliderWheel) BullbaSliderWheel.install(document, window, { frame: window.BullbaFrame, live: wheelLive });
  function keyMove(dt) {
    var s = panSpeed(camGoal.dist) * dt, any = false;
    if (keys.KeyW) { move(0, s); any = true; } if (keys.KeyS) { move(0, -s); any = true; }
    if (keys.KeyA) { move(-s, 0); any = true; } if (keys.KeyD) { move(s, 0); any = true; }
    if (keys.KeyR || keys.KeyF) {
      focusGlide = null;
      camGoal.ty += (keys.KeyR ? 1 : -1) * s * 0.5; cam.tyGoal = null;
      if (heightAt && !follow) {
        var g0 = heightAt(camGoal.tx, camGoal.tz);
        camGoal.ty = Math.max(g0 + FOCUS_HEIGHT.min, Math.min(g0 + FOCUS_HEIGHT.max, camGoal.ty)); cam.tyOff = camGoal.ty - g0;
      }
    }
    if (any) setFollow(null);
    holdCamera();  // what came from elsewhere (an orbit drag, the wheel, a stored view, a list's camera, a hand-over) brought inside
    glideTarget(dt);
    easeCam(cam, camGoal, dt, smoothCam());
  }
  // Settings' "mouse smoothing" (#mouse-smoothing, 27.11; it replaced the "smooth camera" checkbox, remembered with the other
  // settings): 'current' eases every move of the user's camera as before, 'off' none of them (the unchecked checkbox);
  // '3' (as in build 1.36) drives the drag through the frame loop's pointer object (dragFrame) and eases the rest
  function smoothKind() { var el = $('mouse-smoothing'); return el ? el.value : '3'; }   // '3' the default (27.11)
  function smoothCam() { return smoothKind() !== 'off'; }
  function dragDirect() { var k = smoothKind(); return k !== 'off' && !!(window.BullbaFrame && BullbaFrame.pointerDirect && BullbaFrame.pointerDirect(k)); }
  $('mouse-smoothing').onchange = function () { if (window.BullbaFrame) BullbaFrame.smoothing = this.value; };
  function setFollow(r) {
    if (follow === r) return;
    // the first person from a vehicle rides on its follow (BACKLOG 166): whatever ends or moves the follow ends it, the
    // orbit put behind the view (fpEnd)
    if (fp && r !== fp.r) fpEnd(true);
    // who drives the camera (29.11, the user: a tile clicked during a shot view did nothing - the view's first person
    // returned before the follow was looked at, placeCamera): a follow taken with a shot view open takes the camera from
    // it, the view stays open (shot-view.js followed); asked before `follow` changes, so the view's hand-over to the
    // orbit (orbitFrom -> setFollow(null)) finds nothing to change
    if (shotView) shotView.followed(!!r);
    follow = r;
    followSmooth = false; followKey = undefined; followGlide = null; followSrcShown = undefined;
    // 23.11 (outputs/follow-wrecks-2026-11-23.md (b), the user: a row sent the camera to a place with no vehicle): with no
    // place known at all the camera stays (centre and distance) and a note says so; the follow stays armed and zooms in once
    // a place comes (placeCamera)
    // 23.11 (the user on 1.32): following moves only the centre onto the vehicle; the camera's distance stays as it was
    if (r && !followPoint(r)) { followSrcShown = null; followWarn(null); }
    renderList(true);
  }
  // Z15 (23.11, the user: a greyed row sent the camera "to a place where nobody was", sometimes flying, sometimes not). The
  // cause: setFollow zoomed in at once at the camera's CURRENT centre, and placeCamera moved the centre onto the vehicle only
  // while it had a position - a greyed row (no position now) left the camera zoomed in on an empty place, and it jumped to the
  // vehicle whenever it came into sight. Now: followed and out of sight, the camera holds the place it was LAST SEEN (its
  // pose at the end of its last sight interval; none yet - the camera stays where it is); a follow from the team list glides
  // to each new place (FOLLOW_GLIDE s, eased in and out; FOLLOW_GLIDE is a guess the user judges), at once with
  // Settings' "smooth camera" off. Other callers (links, the bench, the opening view) place the camera at once, as before.
  // 23.11 (outputs/follow-wrecks-2026-11-23.md (b)): out of view the place is the latest of the last drawn one and the arena
  // list's minimap place (battle.js miniAt: game metres, about every 2 s while spotted beyond the draw range; its height the
  // ground's). followSrc says which: 'seen' (drawn now), 'minimap' (the list's current place), 'last' (last seen), null: none
  var FOLLOW_GLIDE = 0.4, followSmooth = false, followKey, followGlide = null;
  var followSrc = null, followAt = null, followSrcShown;
  // 23.11 (the user on the plan): the camera goes only where something is DRAWN - the vehicle, its wreck, since 22.12 its
  // ghost (poseGhosts: its minimap place, 'minimap', or the last known one, 'last'); with none of them the camera stays where
  // it is and the note says so
  function followPoint(r) {
    followSrc = null; followAt = null;
    if (r.visible) { followSrc = 'seen'; return r.group.position; }
    if (r.ghost) { followSrc = r.ghost.state; return r.ghost.group.position; }
    return null;
  }
  // the follow's short note at the top of the view (23.11): nothing drawn, the minimap's place, the last known one (the ghost)
  var FOLLOW_WORDS = { none: 'Out of range - no position of this vehicle now; the camera follows it once it is in view',
    minimap: 'Out of range - the camera follows its place on the minimap', last: 'Not spotted now - this is its last known place' }, followNoteTimer = null;
  function followWarn(src) {
    var el = $('follow-note'); if (!el) return;
    el.textContent = FOLLOW_WORDS[src || 'none']; el.hidden = false;
    clearTimeout(followNoteTimer); followNoteTimer = setTimeout(function () { el.hidden = true; }, 2500);
  }
  function followFromList(r) {
    if (!r || follow === r) { setFollow(r); return; }
    setFollow(r); followSmooth = true;
  }
  // FIRST PERSON FROM A VEHICLE (21.12.2026, BACKLOG 166; the user 12.12 and 21.12: the battle as a player saw it). A double
  // click on a vehicle - its team tile or the vehicle in the scene (the browser's own dblclick: a single click is not
  // delayed, it follows as before) - puts the eye where the game puts its sniper view: the gun's pivot, the gun node of
  // the vehicle's own model (its gunPosition on the turret, the same pose the shot view's gun view takes: shotGunAt),
  // looking along the gun as drawn, the horizon level. MEASURED 21.12 (tests/test_first_person.cjs; the player's own
  // vehicle, the replay's 0x26 samples in the sniper view after the battle's start): the recorded eye stands at that pivot
  // to 0.03 m median (T110E4, 1865 samples) and 0.06 m (STB-2, 692); on the 60TP 0.51 m behind it on the gun's axis (252;
  // the cause not known). The player's own vehicle while the record shows it in the sniper view (fpRecordOk) takes the
  // replay's own camera - eye, turn and zoom (shotRecordedCamera, the shot view's); everything else is rebuilt from where
  // the vehicle's gun pointed, and the bar says so: what another player looked at or how far he zoomed is not recorded.
  // One more driver of placeCamera, after the shot view and before the follow, riding on the follow (fp.r === follow):
  // whatever ends the follow ends it (a pan, a move key, the tile's click, a click on another vehicle); a left drag, Esc
  // and the bar's Leave end only it. Its end puts the orbit behind the view, following the vehicle (fpOrbit).
  // FP_SNIPER rad: under it the recorded field of view is the sniper one (shot-view.js SNIPER; arcade 1.178, sniper
  // 0.589 and less, the pre-battle flyover 0.687 - excluded by the battle's start); FP_NEAR m: a recorded eye farther
  // from the vehicle is no first person (a guess: the gun pivot stands 1.5-3 m from the hull's origin); FP_FOV: the wheel's
  // limits in degrees, the record's own widest (arcade, 67.5) and narrowest (x25, 2.7) - MEASURED 12.12; FP_ZOOM: one
  // notch's factor on the view's tangent (a guess).
  var FP_SNIPER = 0.9, FP_NEAR = 8, FP_FOV = { min: 2.7, max: 67.5 }, FP_ZOOM = 1.25;
  var fp = null, fpG = new T.Matrix4(), fpM = new T.Matrix4(), fpPos = new T.Vector3(), fpQuat = new T.Quaternion(), fpDir = new T.Vector3(), fpO = new T.Vector3(), fpUp = new T.Vector3(0, 1, 0);
  // what the view is now, from the facts (pure: tests/test_first_person.cjs). s: {name, own, drawn, dead, record (the
  // replay's sniper camera usable now), why (own and not record: 'spg' | 'start' | 'arcade'), had (a pose shown before)}.
  // -> {kind: 'record' | 'gun' | 'hold' | 'wait', words}: the replay's camera, the gun rebuilt, the last place held,
  // nothing yet (the camera stays)
  function fpChoice(s) {
    if (!s.drawn) return s.had ? { kind: 'hold', words: s.name + ': not in sight now - the view holds its last known place' }
      : { kind: 'wait', words: s.name + ': not in sight - the view starts when it is seen' };
    if (s.dead) return { kind: 'gun', words: s.name + ': destroyed - the view from its wreck\u2019s gun' };
    if (s.own && s.record) return { kind: 'record', words: s.name + ': the replay\u2019s own camera (sniper view)' };
    var why = !s.own ? 'rebuilt from the replay, not what the player saw' : s.why === 'spg' ? 'rebuilt: the replay\u2019s artillery camera is not read'
      : s.why === 'start' ? 'rebuilt: the battle has not started' : 'rebuilt: the player was not in the sniper view now';
    return { kind: 'gun', words: s.name + ': where its gun pointed (' + why + ')' };
  }
  // the camera at the gun (G: the gun's world matrix, the scene's): the eye at its pivot, looking along its +z (the
  // barrel), the horizon level -> pos, quat (the camera's: its -z the view). false: no direction (straight up or down)
  function fpGunPose(G, pos, quat) {
    pos.setFromMatrixPosition(G);
    fpDir.set(0, 0, 1).transformDirection(G);
    if (!(Math.abs(fpDir.y) < 0.9999)) return false;
    fpO.set(0, 0, 0); fpM.lookAt(fpO, fpDir, fpUp); quat.setFromRotationMatrix(fpM);
    return true;
  }
  // whether the replay's own camera shows vehicle `id` in the sniper view at the clock t: the samples round t (on the
  // clock it is drawn at) both under FP_SNIPER, the eye within FP_NEAR m of the vehicle
  function fpRecordOk(id, t) {
    var r = fxById[id], C = battle && battle.camera, n = (battle && battle.nc) || 0;
    if (!r || !C || n < 1) return false;
    var i = search(C, 9, n, t - delayOf(r));
    if (i < 0) return false;
    for (var k = i; k <= Math.min(i + 1, n - 1); k++) {
      var a = k * 9;
      if (!(C[a + 8] < FP_SNIPER) || Math.hypot(C[a + 5], C[a + 6], C[a + 7]) > FP_NEAR) return false;
    }
    return true;
  }
  // placeCamera's first person: true when it placed (or held) the camera
  function fpPlace() {
    var r = fp.r, at = recordAt(r.v.id, t) || r, md = at.md, own = !!r.v.own, dead = tileState(r) === 'dead';
    var why = !own ? null : md && md.cls === 'SPG' ? 'spg' : t < tBattle ? 'start' : 'arcade';
    var name = tileOf(r).name + (r.v.player ? ' (' + r.v.player + ')' : '');
    var c = fpChoice({ name: name, own: own, drawn: !!r.visible, dead: dead, record: own && !dead && !!r.visible && why === 'arcade' && fpRecordOk(r.v.id, t), why: why, had: fp.had });
    var fov = null, ok = false, gun = false;
    fp.aim = null;
    if (c.kind === 'record') { fov = shotRecordedCamera(r.v.id, t, fpPos, fpQuat); ok = fov != null; }
    if (c.kind === 'gun' || (c.kind === 'record' && !ok)) { ok = !!shotGunAt(r.v.id, t, fpG) && fpGunPose(fpG, fpPos, fpQuat); fov = null; gun = ok; }
    if (ok) fp.had = true;
    else if (!fp.had) { fpBar(c.words); return false; }   // nothing yet: the camera stays where it is
    if (c.kind === 'hold' || !ok) c = fpChoice({ name: name, drawn: false, had: true });
    else if (!dead) fp.aim = fpAimAt(r, own, !!md && md.cls === 'SPG', gun);
    var aimWords = fpAimWords(fp.aim);
    fpBar(c.words + (aimWords ? '; ' + aimWords : ''));
    // the wheel's zoom while turned (fpWheel), else the record's, else the lens the view started with
    var f = fp.fov != null ? fp.fov : fov != null ? fov : fp.saved.fov;
    camera.position.copy(fpPos); camera.quaternion.copy(fpQuat);
    var gf = heightAt ? heightAt(camera.position.x, -camera.position.z) + EYE_FLOOR : -Infinity;
    if (camera.position.y < gf) camera.position.y = gf;
    if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); }
    // the vehicle's own model is not drawn while the eye is in it (the shot view's veil: its shadow kept)
    if (r.visible) veil(r, true);
    return true;
  }
  // THE SIGHT IN THE FIRST PERSON (22.12.2026, the user: no centre mark and no aim circle there though the shot view has
  // them): the shot view's own drawing (shot-view.js aimHud), over the picture after each render (fpSight), from fp.aim -
  // what fpPlace found for this frame; null (out of sight, destroyed, the shot view's camera): nothing drawn.
  // The player's own vehicle: its recorded reticle at the clock it is drawn at (t - its delay, as the shot view takes it):
  // the client circle (solid), the server's (dashed), the centre mark at the cursor point, the gun tag. Another vehicle:
  // the marks on the gun's axis, and the circle ESTIMATED, dashed: the size series of its whole life (shot-view.js
  // sizeTrack: the shot view's model over its track and all its shots), made once a life when first shown (fpSize), from
  // the gun figures asked when the first person is entered (fpAsk, shotAimInputs). An SPG: the marks only.
  // FP_AXIS m: where on the gun's axis they are put (any distance gives the same picture: the eye is on the axis).
  var FP_AXIS = 100, fpHud = null, fpGuns = null, fpSizes = {};
  function fpAsk(r) {
    if (!battle || !window.BullbaShotView || !BullbaShotView.aimHud) return;
    if (!fpHud) {
      fpHud = BullbaShotView.aimHud({ view: $('view'), camera: camera, renderer: renderer, battle: battle });
      shotSight().then(function (v) { fpHud.takeSight(v); requestRender(); });
    }
    if (r.v.own) return;
    // an empty answer (not in the game, no reply in time) is asked again at the next entering
    shotAimInputs().then(function (v) { fpGuns = v || {}; requestRender(); });
  }
  // the size series of vehicle id's life at the clock (battle.js lifeAt), kept; {at, why} as shot-view.js sizeTrack
  function fpSize(id, clock) {
    var life = PlaybackBattle.lifeAt(fxById[id].v, clock), key = id + ':' + (life ? life.index : ''), aim = life && fpGuns ? fpGuns[life.compDescr] : null;
    if (fpSizes[key]) return fpSizes[key];
    var from = BullbaShotView.shooterAt(battle, id, clock);
    if (!from) return null;
    var s = BullbaShotView.sizeTrack(from.track, aim, from.shots);
    if (aim) fpSizes[key] = s;   // with no figures of the gun yet: asked again
    return s;
  }
  // what the sight shows now -> {own, spg, gun (the eye is the rebuilt one: fpG its gun), clock (the record's), sample (own:
  // the record holds a reticle then), angle (another vehicle's circle, rad) | null, why (no circle: a clause) | null}
  var fpSample = new Float32Array(13);
  function fpAimAt(r, own, spg, gun) {
    var a = { own: own, spg: spg, gun: gun, clock: t - delayOf(r), sample: false, angle: null, why: null };
    if (!fpHud) return null;
    if (spg) a.why = 'the artillery sight is another view';
    else if (own) { a.sample = fpHud.sampleAt(a.clock, fpSample); if (!a.sample) a.why = 'the replay holds no reticle at this moment'; }
    else if (!fpGuns) a.why = 'its gun\u2019s data is being read';
    else {
      var s = fpSize(r.v.id, t);
      a.angle = s ? s.at(t) : null;
      if (a.angle == null) a.why = s ? s.why(t) : 'its configuration is not known now';
    }
    return a;
  }
  // the bar's clause about the circle, null: nothing to say (the player's own recorded one; nothing drawn)
  function fpAimWords(a) {
    if (!a) return null;
    return a.why ? 'no aim circle: ' + a.why : a.own ? null : 'the dashed aim circle is an estimate';
  }
  // after this page's render (frameBody)
  function fpSight() {
    var a = fp && fp.aim, H = fpHud;
    fpCentre = null;
    if (!H) return;
    if (!a) { H.hide(); return; }
    H.begin();
    // the centre mark drawn, and its place kept as a share of the canvas (sightVehicle)
    function centre(x, y) { H.mark(x, y, 'centre'); fpCentre = { x: x / H.w, y: y / H.h }; }
    if (a.sample) {
      var m = H.own(a.clock, true, true);
      if (m && m.cursor) centre(m.cursor[0], m.cursor[1]);
      if (m && m.tag) H.mark(m.tag[0], m.tag[1], 'tag');
      return;
    }
    if (!a.gun) { centre(H.w / 2, H.h / 2); return; }   // the replay's camera with no reticle then: its own centre
    fpDir.set(0, 0, 1).transformDirection(fpG); fpO.setFromMatrixPosition(fpG).addScaledVector(fpDir, FP_AXIS);
    if (a.angle > 0) H.estimate(fpO, fpDir, a.angle * FP_AXIS);
    if (!H.toScreen(fpO)) return;
    centre(H.scr.x, H.scr.y); H.mark(H.scr.x, H.scr.y, 'tag');
  }
  // 22.12 (the user: the button showed on wrecks and vehicles out of range, where it only gave an explanation): offered for a
  // vehicle drawn alive now, and while its view is on (to leave it); elsewhere a double click only follows
  function fpOffered(r) { return !!r && ((!!fp && fp.r === r) || tileState(r) === 'world'); }
  function fpEnter(r) {
    if (!r || (fp && fp.r === r)) return;
    if (!fpOffered(r)) { if (follow !== r) setFollow(r); return; }
    if (fp) fpEnd(false);
    var saved = { fov: camera.fov, pitch: camGoal.pitch, dist: camGoal.dist };
    if (follow !== r) setFollow(r);   // the tile lit, a shot view's first person handed over (setFollow)
    fp = { r: r, fov: null, had: false, words: null, saved: saved, aim: null };
    fpAsk(r);
    renderList(false);   // its button pressed now, not at the next refresh
    requestRender();
  }
  // the first person ended: the lens back, the model drawn again, the bar hidden; `orbit`: the orbit camera put behind
  // the view at the distance and pitch it had before, centred on the vehicle (its follow goes on unless ended)
  function fpEnd(orbit) {
    var s = fp; if (!s) return;
    fp = null;
    if (fpHud) fpHud.hide();
    if (orbit && s.had) fpOrbit(s);
    camera.fov = s.saved.fov; camera.updateProjectionMatrix();
    veil(s.r, false);
    (s.r.parts || []).forEach(function (p) { if (p && p.mat) { p.mat.colorWrite = true; p.mat.depthWrite = true; } });   // a life's other part veiled earlier
    fpBar(null);
    renderList(false);
    requestRender();
  }
  function fpOrbit(s) {
    camera.getWorldDirection(fpDir);
    var g = s.r.visible && s.r.group ? s.r.group.position : null;
    if (g) { cam.tx = g.x; cam.ty = g.y + 2.5; cam.tz = g.z; }   // the follow's centre (placeCamera)
    else { cam.tx = camera.position.x + fpDir.x * 20; cam.ty = camera.position.y + fpDir.y * 20; cam.tz = -(camera.position.z + fpDir.z * 20); }
    cam.yaw = Math.atan2(-fpDir.x, -fpDir.z); cam.pitch = s.saved.pitch; cam.dist = s.saved.dist; cam.tyGoal = null;
    camSnap();
    if (heightAt) cam.tyOff = cam.ty - heightAt(cam.tx, cam.tz);
  }
  // the wheel in the first person: the field of view, FP_ZOOM a notch on its tangent, within FP_FOV; from then on the
  // view keeps the user's zoom (the record's own zoom set aside until the view is left)
  function fpWheel(clicks) {
    var f = fp.fov != null ? fp.fov : camera.fov, k = Math.tan(f * Math.PI / 360) * Math.pow(FP_ZOOM, clicks);
    fp.fov = Math.max(FP_FOV.min, Math.min(FP_FOV.max, Math.atan(k) * 360 / Math.PI));
  }
  // the mode's sign (playback.html #fp-bar): its words, Leave; null hides it
  function fpBar(words) {
    var el = $('fp-bar'); if (!el) return;
    if (words == null) { el.hidden = true; return; }
    var w = el.querySelector('.fp-words');
    if (w && w.textContent !== words) w.textContent = words;
    el.hidden = false;
  }
  if ($('fp-leave')) $('fp-leave').onclick = function () { fpEnd(true); };
  // THE WAY IN THAT SHOWS (21.12, the user did not find the double click): a button in the followed vehicle's team row,
  // beside its tile (shown only there: playback.html .veh:not(.follow) .fp-btn), the shots button's look and its four
  // states (rows.css; pressed = its first person on: fpLight). Its click and the double click call the same fpEnter; a
  // pressed button leaves the view as Leave does.
  function fpButton(r) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'sp-btn fp-btn'; b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', 'First person');
    b.title = 'First person\nPuts the camera at this vehicle\u2019s gun, looking where the gun looks, as the battle plays.\n• Also: double-click the vehicle or its tile\n• Gold frame: the view is on; click again, Esc or a drag to leave\n• Wheel: zoom\n• The vehicle under the centre mark is outlined';
    b.onclick = function (e) { e.stopPropagation(); if (fp && fp.r === r) fpEnd(true); else fpEnter(r); };
    return b;
  }
  function fpLight(b, on) {
    if (b.classList.contains('on') === on) return;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  // Esc leaves the first person first (a shot view open behind it stays: its own Esc next); a dialog's Esc comes first
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !fp || modePending) return;
    e.preventDefault(); e.stopImmediatePropagation(); fpEnd(true);
  }, true);
  // R7 (20.11, the user on 1.14: the opening view looked at a point he could not make sense of - the map's centre from 700 m):
  // a battle opens behind the replay's own vehicle at the battle's start, looking along its hull, the camera following it
  // (the game's replay starts on the player); 20 m = the game's own arcade camera start distance (the client's
  // gui/avatar_input_handler.xml arcadeMode/camera optimalStartDist 20, distRange 2-25), 0.35 rad (20 deg) down - a guess, the
  // game's start pitch is not read. No position at the start: the vehicle's first one; no own vehicle or no position at
  // all: the rule before (the arena's centre, 700 m). Returns which: 'own' or 'centre'.
  // 22.11 (the user): a bit farther than the game's 20 m, for a more general view of the map around his vehicle - 60 m and
  // 0.55 rad (31 deg) down, a guess he judges. The rows are copies per configuration (buildVehicles, 1.28), so the own
  // vehicle is found by its id and the configuration standing at the battle's start, not by identity.
  var START_VIEW = { dist: 60, pitch: 0.55 };
  function startView(own) {
    var rec = own ? fxById[own.id] || vehicles.filter(function (x) { return x.v.id === own.id; })[0] : null;
    var first = rec && PlaybackBattle.lives(rec.v)[0];
    var r = rec ? recordAt(rec.v.id, tBattle) || (first ? viewOf(rec.parts[first.index]) : null) : null, o = new T.Object3D(), at = null, h = 0;
    if (r && poseInto(r, tBattle - delayOf(r), o)) { at = o.position; h = o.rotation.y; }
    else if (r && r.track && r.track.np > 0) { at = new T.Vector3(r.track.pos[1], r.track.pos[2], r.track.pos[3]); h = r.track.pos[4]; }
    if (r) r = rec;
    cam.tyGoal = null;
    if (!at) {
      var a = mapData.arena; cam.tx = (a[0] + a[2]) / 2; cam.tz = (a[1] + a[3]) / 2; cam.ty = heightAt(cam.tx, cam.tz) + cam.tyOff;
      cam.yaw = 0.6; cam.pitch = 0.75; cam.dist = 700; setFollow(null); camSnap();
      return 'centre';
    }
    // the hull's forward in game coordinates is (sin h, cos h); placeCamera's eye lies at (sin yaw, -cos yaw) from the target
    // follow first: setFollow caps the distance at 30 m for a list click; the opening view's own distance comes after it
    setFollow(r);
    cam.tx = at.x; cam.ty = at.y + 2.5; cam.tz = at.z; cam.yaw = -h; cam.pitch = START_VIEW.pitch; cam.dist = START_VIEW.dist;
    camSnap();
    return 'own';
  }

  // ------------------------------------------------------------------ playback, meter, switches
  var t = 0, playing = false, speed = 1, lastFrame = 0;
  var intervals = [], cpuTimes = [];
  // 28.11 after 1.39 (the user): the button shows its action as an icon - a triangle to play, two bars to pause
  var PLAY_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 2v12l10-6z" fill="currentColor"/></svg>';
  var PAUSE_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z" fill="currentColor"/></svg>';
  function playLook() {
    var b = $('play'); b.innerHTML = playing ? PAUSE_ICON : PLAY_ICON; b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    b.title = playing ? 'Pause\nStops the replay at this moment.\n• Space does the same' : 'Play\nPlays the replay from the moment shown.\n• Space does the same';
  }
  function togglePlay() { playing = !playing; playLook(); }
  $('play').onclick = togglePlay;
  $('slider').oninput = function () { t = +this.value; };
  // start over: the time bar's own seek to 0 (its handler), so playing or paused stays as it is
  $('restart').onclick = function () { var s = $('slider'); s.value = 0; s.oninput(); };
  // THE COUNTDOWN (28.11 after 1.39, the user): while the replay's time is before the battle's start (tBattle, the start
  // of the battle's period 3 - the one owner of battle time on this page) the seconds left, counting down as the game
  // shows them; null from the start on, or with no start known (tBattle 0)
  function countdownAt(now, start) { return start > 0 && now < start ? Math.ceil(start - now - 1e-6) : null; }
  // end countdownAt
  var countdownShown;
  function showCountdown() {
    var n = battle ? countdownAt(t, tBattle) : null;
    if (n === countdownShown) return;
    countdownShown = n; $('countdown').hidden = n == null; if (n != null) $('countdown-n').textContent = String(n);
  }
  // AUTOSTART (28.11 after 1.39, the user): a battle opened plays by itself. A page that carries a moment keeps it: the
  // full-screen switch's state (at, cam, play: restoreView sets play as it was), a shot link (Hits' link or the carried
  // shot view: the shot view runs its own episode and its play)
  function autoStart(p) { return !!p && p.at == null && p.cam == null && !p.shot; }
  // end autoStart
  // the speed is a setting (remembered with the others): the hidden #speed-value holds it, the 1/8..x8 buttons set it
  // (round 13: 1/2, 1/4, 1/8 - every effect runs on the battle clock t, so it slows with it)
  var SPEEDS = [0.125, 0.25, 0.5, 1, 2, 4, 8];
  $('speed-value').onchange = function () {
    speed = SPEEDS.indexOf(+this.value) >= 0 ? +this.value : 1;
    Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function (x) { x.classList.toggle('on', +x.dataset.speed === speed); });
  };
  Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function (b) {
    b.onclick = function () { var v = $('speed-value'); v.value = b.dataset.speed; v.dispatchEvent(new Event('change')); };
  });
  // 29.11 (the user on 1.40: "nobody will turn a layer off"): no layer switches - terrain, objects, trees, bushes, vehicles,
  // tracers, water and bases/spawns are always drawn; only the code hides a layer for a moment (the bench, the shot view's
  // bare target) and puts it back. A layer's stored "off" of 1.40 and before is dropped by settingsRead.
  function castShadows(on) { shadowsOn = on; applyShadowLights(); applyShadowCasters(); }
  function setShadows(on) { castShadows(on); $('sw-shadows').checked = on; }
  $('sw-shadows').onchange = function () { setShadows(this.checked); };
  $('sw-hits').onchange = function () { setHits(this.checked); };
  $('sel-shadowq').onchange = function () { setShadowQuality(this.value); };
  $('sel-shadowd').onchange = function () { shDetail = +this.value; setShadowQuality(SHQ); };
  // ground grain (round 5b): one strength for every ground mode, 0 when the box is off
  function setGrain(on, k) {
    if (k != null) $('rng-grain').value = k;
    $('sw-grain').checked = on;
    var v = +$('rng-grain').value; groundUniforms.uGrain.value = on ? v : 0;
    $('grain-v').textContent = v.toFixed(2);
  }
  $('sw-grain').onchange = function () { setGrain(this.checked); };
  $('rng-grain').oninput = function () { setGrain($('sw-grain').checked); };
  $('rng-tint').oninput = function () { setTeamTint(); };
  $('sel-vcolor').onchange = function () { setVehicleColor(); };
  $('rng-vbright').oninput = function () { setVehicleColor(); };
  $('rng-foliage').oninput = function () { setFoliage(); };
  // 28.11 (the owner): Settings > Shot view target - the shot view's target model's own look (shot-view.js ownLook), its
  // readout beside each slider; a move reaches the open shot at once (relook)
  var GEAR_LOOK = { 'rng-sv-gear-bright': 'lineBrightness', 'rng-sv-gear-alpha': 'lineOpacity', 'rng-sv-gear-fill': 'trackOpacity' };
  function shotTargetLook() { var out = {}; Object.keys(GEAR_LOOK).forEach(function (id) { out[GEAR_LOOK[id]] = $(id).value; }); return out; }
  Object.keys(GEAR_LOOK).forEach(function (id) {
    $(id).oninput = function () { $(id.slice(4) + '-v').textContent = this.value + ' %'; if (shotView) shotView.relook(); };
  });
  // The running gear opacity's default is the one the shot view drew until 28.11: Bullba Hits' stored Screen opacity where
  // this page can read Hits' store (shot-view.js hitsLook), else the HTML's 20 (Hits' own default). It is written as the
  // control's HTML default before the store binds, so the store's one rule holds: its default and Reset are that value.
  function gearFillDefault(el, look, valid) {
    var v = look ? look['track-opacity'] : null;
    if (v == null || !valid(el, v)) return false;
    el.defaultValue = String(v); el.value = String(v);
    return true;
  }
  try { gearFillDefault($('rng-sv-gear-fill'), window.BullbaShotView && BullbaShotView.hitsLook ? BullbaShotView.hitsLook() : null, BullbaSettings.valid); } catch (e) {}
  $('sel-ground').onchange = function () { setGround(this.value); };
  $('sel-outside').onchange = function () { outsideMode = +this.value; applyOutside(); };  // applyOutside marks the shadows
  $('sel-crowns').onchange = function () { setCrowns(this.value); };
  $('sel-sun').onchange = function () { setSun(this.value); };
  $('sel-relief').onchange = function () { setRelief(this.value); };
  // 22.12: which ghosts are drawn (poseGhosts reads them each frame)
  $('sw-mini').onchange = function () { ghostOn.minimap = this.checked; };
  $('sw-last').onchange = function () { ghostOn.last = this.checked; };
  $('sw-halo').onchange = function () { setHalo(this.checked); };
  $('rng-halo').oninput = $('rng-halo-all').oninput = $('rng-halo-reach').oninput = $('rng-halo-shade').oninput = $('rng-halo-grad').oninput = function () { setHalo($('sw-halo').checked); };
  $('sw-haze').onchange = function () { setHaze(this.checked); };
  $('sel-sky').onchange = function () { setSky(this.value); };
  $('sel-fog-look').onchange = function () { fogLookPick(this.value); settingStore.save(); };   // kept as the box's field fogLook (extra)
  $('fog-edit').onclick = fogEditOpen;
  fogLookList();   // 19.12: the default look's state (the controls it replaces greyed) from the start, before restore
  // 29.11 after 1.44 (EXPERIMENTAL): the top line's surroundings switch; Settings > Surroundings - the sky's horizon
  // height, brightness and picture share, the fog's density, start, gradient, height and brightness (applySky reads them)
  $('sw-surround').onchange = function () { if (skyMesh) applySky(); };
  $('rng-sky-hor').oninput = $('rng-sky-bright').oninput = $('rng-sky-mix').oninput = function () { if (skyMesh) applySky(); else skyReadouts(); };
  $('rng-fog').oninput = $('rng-fog-start').oninput = $('rng-fog-grad').oninput = $('rng-fog-height').oninput = $('rng-fog-bright').oninput = function () { if (skyMesh) applySky(); else skyReadouts(); };
  // 30.11 after 1.45: the fog's haze height on the sky (Surroundings); the map's haze reach and strength (Map, under haze)
  $('rng-fog-sky').oninput = $('rng-haze-k').oninput = function () { if (skyMesh) applySky(); else skyReadouts(); };
  $('sel-haze-reach').onchange = function () { if (skyMesh) applySky(); };
  // 30.11 after 1.45: the sliders' ranges, steps and starting values are sky.js's (one owner), written into the controls
  // here, before the settings store binds - its default and Reset are the control's defaultValue, its check min..max
  var SKY_SLIDERS = { 'rng-sky-hor': 'RAISE', 'rng-sky-bright': 'BRIGHT', 'rng-sky-mix': 'MIX', 'rng-fog': 'FOG', 'rng-fog-start': 'FOG_START',
    'rng-fog-grad': 'FOG_GRAD', 'rng-fog-height': 'FOG_HEIGHT', 'rng-fog-sky': 'FOG_SKY', 'rng-fog-bright': 'FOGB', 'rng-haze-k': 'HAZE_K' };
  function skySliders(get) {
    Object.keys(SKY_SLIDERS).forEach(function (id) {
      var el = get(id), R = BullbaSky[SKY_SLIDERS[id]];
      el.min = String(R.min); el.max = String(R.max); el.step = String(R.step); el.defaultValue = String(R.def); el.value = String(R.def);
    });
  }
  skySliders($); skyReadouts();
  // surroundSets (tests/test_surround_sets.cjs runs it from here to the "end surroundSets" line)
  // 30.11 after 1.45 (the user re-clicked these after every toggle of the surroundings switch: with it on he likes the
  // map to its terrain's end and the outside as is, with it off the 60 m rim and the outside dimmed): five Map settings
  // kept twice, once for the switch off and once on. A change by the player goes into the set of the state the switch is
  // in (surroundKeep: the controls' change events - a restore, a reset or a toggle fires none); a toggle by the player
  // applies the other set through each control's own handler (surroundToggle), the extent last and once - it may open
  // the map again (its handler). The sets are kept in the settings box beside its values (`sets`, settingStore extra).
  // On the first run after the update (no sets stored) the state the switch is in takes the stored values and the other
  // its starting ones (surroundOpen) - no look changes by itself.
  var SURROUND_SET = ['sw-haze', 'sel-haze-reach', 'rng-haze-k', 'sel-outside', 'sel-extent'];   // the order a toggle applies them
  var SURROUND_ON = { 'sel-outside': '0', 'sel-extent': 'chunks' };   // the switch on: as is, the map's end; the rest as off
  var surroundSets = null;
  function surroundState() { return $('sw-surround').checked ? 'on' : 'off'; }
  // the starting set of a state: the HTML's defaults (sky.js's for the slider), the switch on with its own two
  function surroundStart(state) {
    var o = {}; SURROUND_SET.forEach(function (id) { o[id] = state === 'on' && id in SURROUND_ON ? SURROUND_ON[id] : BullbaSettings.byDefault($(id)); });
    return o;
  }
  // at restore: the switch's stored state takes the stored values (the box's controls are always that state's set);
  // the other state its stored set, or its starting values where none is stored or one no longer fits its control
  function surroundOpen(store) {
    var cur = store.peek($('sw-surround')) ? 'on' : 'off', other = cur === 'on' ? 'off' : 'on', kept = store.field('sets'), start = surroundStart(other), sets = {};
    sets[cur] = {}; sets[other] = {};
    SURROUND_SET.forEach(function (id) {
      var v = kept && typeof kept === 'object' && kept[other] ? kept[other][id] : undefined;
      sets[cur][id] = store.peek($(id));
      sets[other][id] = v !== undefined && BullbaSettings.valid($(id), v) ? v : start[id];
    });
    return sets;
  }
  function surroundKeep() { if (surroundSets) surroundSets[surroundState()][this.id] = BullbaSettings.value(this); }
  function surroundSame(el, v) { return el.type === 'range' ? +BullbaSettings.value(el) === +v : BullbaSettings.value(el) === v; }
  function surroundToggle() {
    var set = surroundSets && surroundSets[surroundState()];
    if (!set) return;
    var moved = SURROUND_SET.filter(function (id) { return !surroundSame($(id), set[id]); });
    if (!moved.length) return;
    moved.forEach(function (id) { BullbaSettings.set($(id), set[id]); });
    try { settingStore.saveNow(); } catch (e) {}   // all written before the extent's handler may open the map again
    moved.forEach(function (id) { BullbaSettings.run($(id)); });
  }
  // end surroundSets
  SURROUND_SET.forEach(function (id) { var el = $(id); el.addEventListener('change', surroundKeep); if (el.type === 'range') el.addEventListener('input', surroundKeep); });
  $('sw-surround').addEventListener('change', surroundToggle);
  // 29.11 (BACKLOG 148): how far the map is drawn beyond the border - a map of its own (mapbuild-page.js keeps both),
  // so a change opens the page again where it stands (viewState), building that map once if it is not stored yet;
  // a restore of the value the map was opened with does nothing
  $('sw-far').onchange = function () { setFar(this.checked); };   // 29.11 (BACKLOG 148): Settings > Load > far relief
  $('rng-far-flora').oninput = setFarFlora;   // 22.12: the forest and houses on it
  $('sel-extent').onchange = function () {
    if (!mapData || (this.value === 'chunks' ? 'chunks' : 'border') === (mapData.extent || 'border')) return;
    // the one value written at once (a saveNow inside Reset to defaults would write the controls not reset yet)
    try { settingStore.remember(this, this.value); } catch (e) {}
    location.hash = (host.game ? 'host=game&' : '') + FULL_WORDS + viewState();
    if (typeof flushOpening === 'function') flushOpening(); location.reload();
  };
  $('sw-light').onchange = function () { setLight(this.checked); };
  $('rng-light').oninput = function () { setLight($('sw-light').checked); };
  $('rng-water').oninput = function () { setWater(); };
  $('rng-detail').oninput = setDetail;
  // Z11 (23.11): the cost readout is a panel of the bottom-right column (playback.html #br-stack), shown by its Settings
  // switch; the enemy side gives up the column's height (--br-h, kept by brStack). 29.11: the destruction list is gone
  // 23.12 (BACKLOG 244): in the game every new picture of the page costs the game time by its pixels - fewer pixels (the mod
  // resizes the browser's picture: presentation.fit_pictures; the page sees it as its pixel ratio, followRatio) and fewer
  // pictures (frameBody). Only there: outside the game the rows are not shown and neither does anything
  // 30 is the default (24.12, the user: auto looks torn). 'auto' (23.12): the rate goes by the game's own frames a second (cost-run.js AutoRate), heard
  // over the readout's counter (costLive), which then runs with the readout off too - only while something moves
  var picRate = 60, picFrame = 0, autoRate = null, AUTO_REST = 3000;
  $('sel-picture').onchange = function () {
    if (host.canSend()) host.send('bullba_hits', { action: 'pictureSize', percent: +this.value }).catch(function (e) { console.warn('Bullba Hits pictureSize failed: ' + e.message); });
  };
  // which of the game's two views shows the full screen: taken when it next opens (presentation.enter_fullscreen)
  $('sel-full-by').onchange = function () {
    if (host.canSend()) host.send('bullba_hits', { action: 'fullScreenBy', by: this.value }).catch(function (e) { console.warn('Bullba Hits fullScreenBy failed: ' + e.message); });
  };
  // the same choice for the window (new_window.py), taken when it next opens
  $('sel-window-by').onchange = function () {
    if (host.canSend()) host.send('bullba_hits', { action: 'windowBy', by: this.value }).catch(function (e) { console.warn('Bullba Hits windowBy failed: ' + e.message); });
  };
  // what stands behind the full screen (presentation.py, hangar_draw.py): the game's hangar drawn as always, or not
  $('sel-hangar').onchange = function () {
    if (host.canSend()) host.send('bullba_hits', { action: 'hangarDrawn', on: this.value !== 'off' }).catch(function (e) { console.warn('Bullba Hits hangarDrawn failed: ' + e.message); });
  };
  $('sel-rate').onchange = function () {
    autoRate = host.canSend() && this.value === 'auto' ? new BullbaCostRun.AutoRate() : null;
    picRate = !host.canSend() ? 60 : autoRate ? autoRate.rate : +this.value;
    costLive.cut();
  };
  // the automatic rate judges one view: another picture size or full screen is judged from the start
  function rateView() {
    var c = renderer.domElement;
    if (autoRate.see(c.width + 'x' + c.height + (fullOn() ? ' full' : ''))) { picRate = autoRate.rate; costLive.cut(); }
  }
  // an answer of the mod's counter; a changed rate is one line of game.log
  function rateHear(game, span, front) {
    var move = autoRate && autoRate.hear(performance.now(), game, span, front);
    if (!move) return;
    picRate = move.to; costLive.cut();
    var c = renderer.domElement;
    costSend({ step: 'rate', from: move.from, to: move.to, why: move.why, fps: game ? game.fps : null, w: c.width, h: c.height });
  }
  $('sw-cost').onchange = function () { costOn = this.checked; $('cost').hidden = !costOn; gpuHist.length = costCpu.length = 0; brStack(); };
  function brStack() {
    var h = $('br-stack').offsetHeight;
    document.documentElement.style.setProperty('--br-h', (h ? h + 6 : 0) + 'px');
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(brStack).observe($('br-stack'));
  // Z12 (23.11): one opacity for every panel background (playback.html --panel-a)
  $('rng-panel-a').oninput = function () {
    var a = Math.max(0.2, Math.min(1, +this.value || 1));
    document.documentElement.style.setProperty('--panel-a', String(a));
    $('panel-a-v').textContent = Math.round(a * 100) + ' %';
  };
  // 21.12 (the user on 1.65): the strength of what lies on a panel (rows.css --tile-s, the raised level)
  $('rng-tile-k').oninput = function () {
    var k = Math.max(0, Math.min(2, +this.value));
    if (!isFinite(k)) k = 1;
    document.documentElement.style.setProperty('--tile-k', String(k));
    $('tile-k-v').textContent = Math.round(k * 100) + ' %';
  };
  // 29.11 after 1.44 (the user): the team tiles' flag - its strength and saturation (shots-panel.css --flag-a / --flag-s)
  [['rng-flag-a', '--flag-a', 'flag-a-v'], ['rng-flag-s', '--flag-s', 'flag-s-v']].forEach(function (k) {
    $(k[0]).oninput = function () {
      var a = Math.max(0, Math.min(1, +this.value));
      if (!isFinite(a)) a = 0.5;
      document.documentElement.style.setProperty(k[1], String(a));
      $(k[2]).textContent = Math.round(a * 100) + ' %';
    };
  });
  // 22.12 (the user): which end of the team tile the flag lies at (shots-panel.css .flag-in); inner by default
  $('flag-side').onchange = function () { document.documentElement.classList.toggle('flag-in', this.value !== 'outer'); };
  // 28.11 after 1.38 (the user: the best of the two viewers, a switch where it is taste): Settings > style - Bullba Hits'
  // colours of the controls (the root's class ui-hits, playback.html's rules under it) or this page's own; the hidden
  // #ui-style holds the choice (remembered with the other settings), its two buttons set it
  function uiStyle(root, buttons, v) {
    v = v === 'replays' ? 'replays' : 'hits';
    root.classList.toggle('ui-hits', v === 'hits');
    buttons.forEach(function (b) { var on = b.getAttribute('data-ui-style') === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    return v;
  }
  // end uiStyle
  var styleButtons = [].slice.call(document.querySelectorAll('[data-ui-style]'));
  $('ui-style').onchange = function () { uiStyle(document.documentElement, styleButtons, this.value); };
  styleButtons.forEach(function (b) {
    b.onclick = function () { var v = $('ui-style'); v.value = b.getAttribute('data-ui-style'); v.dispatchEvent(new Event('change')); };
  });
  $('sel-objects').onchange = function () { setObjectsMode(this.value); };
  $('sw-flash').onchange = function () { flashOn = this.checked; };

  function fmt(s) { var neg = s < 0; s = Math.abs(s); var m = Math.floor(s / 60), r = Math.floor(s % 60); return (neg ? '-' : '') + m + ':' + (r < 10 ? '0' : '') + r; }
  // m:ss.s - the shots list's time (29.11 after 1.42, the user): the replay's shots, hits and positions stand on one 0.1 s
  // grid (one server tick; outputs/tile-states-facts-2026-11-29.md 4), so a tenth is real and a finer digit would show only
  // the grid's phase; floored, as fmt floors the second (the 1e-6 keeps a stamp of x.3 that float32 made x.29999 at .3)
  function fmtTenths(s) {
    var neg = s < 0; s = Math.abs(s);
    var d = Math.floor(s * 10 + 1e-6), m = Math.floor(d / 600), r = (d - m * 600) / 10;
    return (neg ? '-' : '') + m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }
  function quant(a, q) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
  function window3s(list, now) { while (list.length && now - list[0][0] > 3000) list.shift(); return list.map(function (x) { return x[1]; }); }

  // ------------------------------------------------------------------ the shots panel (BACKLOG 109, stage 1, 19.11)
  // web/playback/shots-panel.js: a vehicle's shots and the hits it took, as Bullba Hits' rows, beside its team list; a row
  // rewinds the battle to 2 s before the shot, the camera on the shooter and the target, and plays on
  // a vehicle's name, tier, class, role and nation: the client's vehicle list by its type (NAMES, BullbaRows.vehicleNamer) -
  // the same for every configuration of the type; the configuration's model file only for a type the list lacks
  function tileOf(r) { return NAMES(typeOf(r), r.md && r.md.tile); }
  // a vehicle's team as the replay's player sees it: 'ally' | 'enemy', null not known (the shots panel's rows, the team
  // list's mark of the open shot)
  function sideOf(id) { var r = id == null ? null : fxById[id]; return r ? (r.role === 'enemy' ? 'enemy' : 'ally') : null; }
  // a vehicle's name at time `at` (its configuration then: recordAt), for the words of a chip
  function nameAt(id, at) { var r = id == null ? null : recordAt(id, at) || fxById[id]; return r ? tileOf(r).name : 'Unknown vehicle'; }
  // THE WORDS OF A SHOT CHIP (shots-panel.js chips, 29.11 after 1.42): title; one sentence; points
  function chipWords(c) {
    var row = c.row, h = c.hit, out = c.view === 'outgoing';
    var head = out ? (h && h.target != null ? 'Shot at ' + nameAt(h.target, h.t) : row.target != null ? 'Shot at ' + nameAt(row.target, row.t) : 'Shot')
      : 'Hit by ' + (row.shooter == null ? 'a vehicle the replay does not name' : nameAt(row.shooter, row.t));
    var lines = [head, (out ? 'This vehicle fired at ' : 'This vehicle was hit at ') + fmtTenths(c.at - tBattle) + ' of the battle; the chip fades in ' + BullbaShotsPanel.FADE + ' s of the replay.'];
    if (h) lines.push('\u2022 Result: ' + BullbaRows.result(h));
    else if (out) lines.push(row.hits.length ? '\u2022 Result: shown once the shell lands' : '\u2022 The replay names no hit for this shot');
    lines.push('\u2022 Click: the shot view of this shot');
    return lines.join('\n');
  }
  // A SHOT'S ROW PLAYED (the shots panel's row click and a shot chip's click: one action): the shot view of that row,
  // else (no shot view possible) the stage-1 jump - 2 s before the shot, the camera on shooter and target
  function playRow(row, j) {
    var sv = shotViewer();
    if (sv) { setFollow(null); sv.open(row); return; }
    if (!j) { var p = BullbaShotsPanel.places(battle, row); j = { t: Math.max(0, row.t - BullbaShotsPanel.BEFORE), camera: BullbaShotsPanel.frame(p.shooter, p.target) }; }
    jumpTo(j);
  }
  // the link to Bullba Hits for a row (hitsOpener: only for a battle Hits has and a row with a hit), the Hits icon the page
  // uses for it, or null (29.11 after 1.42, the user: the shot's ONE way to Hits, in the shot view's control part -
  // shot-view.js hitsSlot; before it stood on the shooter's team tile, under the top bar, beside the shot rows). 29.11 after
  // 1.44 (the user): also the icon beside the shot under the pointer (pointShot: a list row or a chip), an element of its
  // own, not inside the row (1.44's 'span' in the row is gone). A button that acts on its click: 1.42-1.44 marked it
  // data-tip-own (a picture with words of its own, tooltips.js), so tooltips.js took every click on it to show its words
  // and stopped it - the click never opened Hits (the user on 1.44: "only a hint"); no such mark any more
  function hitsLink(row, focus) {
    var open = hitsOpener(row, focus);
    return open ? BullbaRows.openLink('Bullba Hits', 'Open in Bullba Hits\nOpens this shot in the Bullba Hits window: the target\u2019s armour from the shooter\u2019s point of view.\n' +
      '\u2022 Shown for a shot with a hit whose shooter the replay names, in a battle Bullba Hits recorded\n\u2022 This window closes once Bullba Hits stands', open, 'button', 'menu-icon.png') : null;
  }
  var panel = null;
  function shotsPanel() {
    if (!panel) panel = BullbaShotsPanel.create({ battle: battle,
      info: function (id,at) { var r = at==null?fxById[id]:recordAt(id,at); return r ? tileOf(r) : null; },
      // R3 (20.11): a row's colour is its shooter's team as the replay's player sees it
      side: sideOf,
      clock: function (s) { return fmtTenths(s - tBattle); },   // 29.11 after 1.42: m:ss.s
      // 29.11 after 1.44 (the user): the row under the pointer is the shot under the pointer (pointShot, the one owner);
      // its Bullba Hits icon's focus is the list's vehicle
      hover: function (row, el, now) { if (row) pointShot(row, panel ? panel.shown() : row.shooter, el); else leaveShot(now); },
      // the shot view takes the camera: no vehicle followed (the shots button follows its vehicle), free after Leave
      pick: function (row, j) { playRow(row, j); },
      changed: function () { renderList(false); } });
    return panel;
  }
  // The link to Bullba Hits (on a shots panel row until 27.11, before the shot view's title until 28.11, under the top bar
  // until 29.11, then on the shot's shooter's team tile; 29.11 after 1.42 one button in the shot view's control part:
  // hitsLink): that shot in Bullba Hits' window - only for a battle Hits has (its index, data/index.js) and a row with
  // a hit (Hits lists hits, not shots that met nothing). 'at' is the hit on the server's clock: the replay's server start +
  // the replay's time, the gameTime a Hits battle made from this replay stamps (replay_records.game_time); Hits looks the
  // hit up by attacker, target and that time (web/app.js openShot). In the game the mod opens or tells Hits' window
  // ('openHits'), outside it this window goes to Hits' page.
  function hitsKnown() {
    if (INDEX && Array.isArray(INDEX.battles) && INDEX.battles.some(function (x) { return x && x.id === BID; })) return true;
    // 17.12 (J2): outside the game Hits builds a battle of any replay of the folder itself (web/battle/build-page.js)
    return !!(outside() && window.BullbaBuiltBattle && FILES && (FILES.files || []).some(function (f) { return f && (f.id === BID || f.battle === BID); }));
  }
  // a row's shot in the pages' common words (21.11, BACKLOG 118: also this page's 'shot' fragment value, openShotParam):
  // {at: the hit on the server's clock, attacker, target, focus: the vehicle whose list it is}, or null
  function shotParam(row, id) {
    var h = row && row.hits[0], start = battle && battle.meta && battle.meta.serverStart;
    if (!h || h.attacker == null || h.target == null || !Number.isFinite(start)) return null;
    var route={ at: +(start + h.t).toFixed(3), attacker: h.attacker, target: h.target, focus: id != null ? id : h.target };
    if(row.shot){route.shotIndex=row.shot.index;if(row.shot.shotId!=null)route.shotId=String(row.shot.shotId);}
    return route;
  }
  function hitsOpener(row, id) {
    var p = hitsKnown() ? shotParam(row, id) : null;
    if (!p) return null;
    var shot = Object.assign({ battleId: BID }, p);
    return function () {
      if (host.game && host.canSend()) { host.send('bullba_hits', Object.assign({ action: 'openHits' }, shot)).catch(function (e) { console.warn('Bullba Hits openHits failed: ' + e.message); }); return; }
      if (typeof flushOpening === 'function') flushOpening();   // the waiting opening's record, before the page goes
      location.href = BASE + 'Viewer.html#' + (host.game ? 'host=game&' : '') + 'battle=' + encodeURIComponent(BID) + '&at=' + shot.at + '&attacker=' + shot.attacker + '&target=' + shot.target + '&focus=' + shot.focus + (shot.shotId!=null?'&shotId='+encodeURIComponent(shot.shotId):'');
    };
  }
  // THE TOP LINE'S HITS ENTRY (BACKLOG 171): Hits on the player's own shot that hit - the last one at or before the moment
  // shown, else the battle's first (BullbaShotRoute.ownShot, the opening rule's owner) - through the shots panel's own
  // opener (hitsOpener); a battle Hits has no record of, or no own hit: Hits on that battle, else Hits as it opens
  function goHits() {
    var own = battle && battle.vehicles ? battle.vehicles.filter(function (v) { return v.own; })[0] : null;
    var row = own ? BullbaShotRoute.ownShot(BullbaShotsPanel.rows(battle, own.id), t) : null;
    var open = row ? hitsOpener(row, own.id) : null;
    if (open) { open(); return; }
    var known = BID && hitsKnown();
    if (host.game && host.canSend()) { host.send('bullba_hits', known ? { action: 'openHits', battleId: BID } : { action: 'openHits' }).catch(function (e) { console.warn('Bullba Hits openHits failed: ' + e.message); }); return; }
    if (typeof flushOpening === 'function') flushOpening();   // the waiting opening's record, before the page goes
    location.href = BASE + 'Viewer.html' + (host.game || known ? '#' : '') + (host.game ? 'host=game' : '') + (known ? (host.game ? '&' : '') + 'battle=' + encodeURIComponent(BID) : '');
  }
  function jumpTo(j) {
    t = Math.min(tEnd, Math.max(0, j.t)); $('slider').value = t;
    if (j.camera) {
      setFollow(null); var c = j.camera;
      cam.tx = c.tx; cam.ty = c.ty; cam.tz = c.tz; cam.yaw = c.yaw; cam.pitch = c.pitch; cam.dist = c.dist; cam.tyGoal = null; camSnap();
      if (heightAt) cam.tyOff = cam.ty - heightAt(cam.tx, cam.tz);
    }
    if (!playing) togglePlay();
  }
  // ------------------------------------------------------------------ the shot view (19.11, NOTEBOOK N5, BACKLOG 109; 20.11 R1)
  // web/playback/shot-view.js: a row of the shots panel shown as Bullba Hits shows a shot, in this page's own scene: the
  // target is this page's vehicle painted with Hits' heat map (Hits' mechanics hosted on this renderer and this camera),
  // an episode from 2 s before the shot at x1, stopped at the hit. Its hooks into this page: the clock (seek, play, the
  // episode's speed), this camera (placeCamera asks shot-view.js camera(): the shooter's first person - the replay's own
  // camera, shotRecordedCamera, or the gun's, shotGunAt -, then the orbit round the target; orbitFrom hands the eye
  // over), the target's look (shotLook), the shooter's veil, and two steps of this page's frame: paint (after step,
  // before the render) and overlay (after it: Hits' hit line, circles and pin over the picture).
  var shotView = null, episodeSpeed = null;
  function shotViewer() {
    if (shotView || !window.BullbaShotView || !window.ArmorViewer || !battle) return shotView;
    var known = hitsKnown();
    shotView = BullbaShotView.create({ view: $('view'), camera: camera, renderer: renderer, battle: battle, hitsBattle: known ? BID : null, battleId: BID, dataBase: BASE,
      vehicle: function (id) { return fxById[id] || null; },
      // the vehicle as it is at time `at` (its span's part: model, groups), null when not known then (BACKLOG 128)
      vehicleAt: recordAt,
      aimInputs: shotAimInputs,
      targetBounds: shotTargetBounds,
      trajectory:function(index,endpoint,why){return endpoint?PlaybackBattle.trajectory(battle.shots[index],endpoint,why):shotPaths[index]||null;},
      name: function (id,at) { var r = id == null ? null : at==null?fxById[id]:recordAt(id,at); return r ? tileOf(r).name : 'not known at this time'; },
      clock: function (s) { return fmt(s - tBattle); },
      seek: function (x) { t = Math.min(tEnd, Math.max(0, x)); $('slider').value = t; },
      play: function (on) { if (!!on !== playing) togglePlay(); },
      speed: setEpisodeSpeed, orbit: orbitFrom, veil: veil, look: shotLook,
      redraw: requestRender,   // 23.12: something of the view changed by itself (its scene arrived, Hits' viewer asks for a frame)
      take: function () { setFollow(null); },   // 29.11: the view takes its camera back from a follow (Look back, Replay episode)
      recordedOk: shotRecordedOk, recorded: shotRecordedCamera, gunAt: shotGunAt, aimToggle: $('sv-aim-circle'),
      ground: function (x, z) { return heightAt ? heightAt(x, -z) : null; },   // scene x, z -> the ground's scene y
      delay: function (id) { var r = fxById[id]; return r ? delayOf(r) : 0; },
      glow: glowMaterial, glowScale: glowScale,   // the flashes' glow material for the shell's dot (Z18)
      foliage: shotFoliage, cutaway: shotCutaway, plantStencil: shotPlantStencil, sight: shotSight, contact: shotContact, seen: shotSeen,
      pathObjects: shotPathObjects, pathGhosts: pathGhosts,   // 28.11 (BACKLOG 132): the map objects on the shell's path
      ownLook: shotTargetLook,   // 28.11: Settings > Shot view target
      // 29.11 after 1.42 (the user): the open shot's ONE way to Bullba Hits, a button in the view's control part (shown when
      // Hits has the shot); its focus the shots list's vehicle when one is open (the row came from it), else the shooter
      hitsLink: function (row) { var id = panel ? panel.shown() : null; return hitsLink(row, id != null ? id : row.shooter); }
    });
    return shotView;
  }
  // The battle's cached tracks already contain everything dynamic. Ask only for
  // the mounted descriptor's compact formula inputs; never decode a second replay.
  var shotAimPromise = null;
  function shotAimInputs() {
    if (shotAimPromise) return shotAimPromise;
    var rows=[];battle.vehicles.forEach(function(v){PlaybackBattle.lives(v).forEach(function(c){if(c.compDescr)rows.push(c);});});
    function read() {
      return loadData('data/playback/aim-' + BID + '.js', 'playback-aim:' + BID).then(function (v) {
        if (!v || v.format !== 1 || !v.inputs || rows.some(function (r) { return !(r.compDescr in v.inputs); })) throw new Error('aim inputs not ready');
        return v.inputs;
      });
    }
    shotAimPromise = read().catch(function () {
      if (!host.canSend()) return {};
      var waiting = waitFor(function () { return null; }, read, 15000);
      host.send('bullba_hits', { action: 'playbackVehicles', battleId: BID,
        vehicles: rows.map(function (v) { return { type: v.type, descr: v.compDescr }; }) }).catch(function () {});
      return waiting.catch(function () { shotAimPromise = null; return {}; });
    });
    return shotAimPromise;
  }
  function shotTargetBounds(id, at) {
    var r = recordAt(id,at);
    if (!r || !r.group || !r.turret || !r.gun) return null;
    var g = r.group, p = g.position.clone(), q = g.quaternion.clone(), ty = r.turret.rotation.y, gx = r.gun.rotation.x, points = [];
    if (poseInto(r, at - delayOf(r), g, r.turret, r.gun)) {
      g.updateWorldMatrix(true, true);
      g.traverse(function (m) {
        if (!m.isMesh || !m.geometry || !(m.material === r.mat || (m.material.userData && m.material.userData.shotPaint))) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        var b = m.geometry.boundingBox;
        if (!b || b.isEmpty()) return;
        for (var k = 0; k < 8; k++) points.push(new THREE.Vector3(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld));
      });
    }
    g.position.copy(p); g.quaternion.copy(q); r.turret.rotation.y = ty; r.gun.rotation.x = gx; g.updateWorldMatrix(true, true);
    return points.length ? points : null;
  }
  // THE REPLAY'S OWN CAMERA for the shot view's first person (21.11, NOTEBOOK S2): battle.camera, packet 0x26 a tick
  // (battle.js Collector: t, the quaternion x y z w in the game's axes - its +z the view -, the eye's offset from the
  // followed vehicle in world axes, the fov in radians). Read on the clock the vehicle is drawn at (t - its delay), so
  // the eye stays on the drawn hull. Scene: z mirrored, so the quaternion (-x, -y, z, w) is the three.js camera's own.
  var SHOT_CAM_GAP = 0.3, shotTmp = new T.Object3D(), shotQ0 = new T.Quaternion(), shotQ1 = new T.Quaternion();
  // whether the record covers the shooter's whole episode t0..t1: its own vehicle, no gap over SHOT_CAM_GAP s between
  // samples, the eye never under the ground (else the shot view takes the gun's view for the whole episode)
  function shotRecordedOk(id, t0, t1) {
    var r = fxById[id], C = battle && battle.camera, n = (battle && battle.nc) || 0;
    if (!r || !r.v.own || !C || n < 2) return false;
    var d = delayOf(r), a = t0 - d, b = Math.min(t1, tEnd) - d, i = search(C, 9, n, a);
    if (i < 0) return false;
    for (var k = i; k < n; k++) {
      var tk = C[k * 9];
      if (tk > b) break;
      if (k + 1 >= n || C[(k + 1) * 9] - tk > SHOT_CAM_GAP) return false;
      var at=recordAt(id,tk+d);
      if (!at || !poseInto(at, tk, shotTmp)) return false;
      var p = shotTmp.position;
      if (heightAt && p.y + C[k * 9 + 6] < heightAt(p.x + C[k * 9 + 5], p.z + C[k * 9 + 7])) return false;
    }
    return true;
  }
  // the recorded eye at the clock t: pos (scene), quat (the camera's, scene); returns the fov in degrees, null: no sample
  function shotRecordedCamera(id, t, pos, quat) {
    var r = recordAt(id,t), C = battle && battle.camera, n = (battle && battle.nc) || 0;
    if (!r || !C || n < 1) return null;
    var tt = t - delayOf(r), i = search(C, 9, n, tt);
    if (i < 0 || !poseInto(r, tt, shotTmp)) return null;
    var a = i * 9, b = i + 1 < n ? a + 9 : a, g = C[b] - C[a], f = g > 0 ? Math.max(0, Math.min(1, (tt - C[a]) / g)) : 0;
    shotQ0.set(-C[a + 1], -C[a + 2], C[a + 3], C[a + 4]); shotQ1.set(-C[b + 1], -C[b + 2], C[b + 3], C[b + 4]);
    quat.copy(shotQ0).slerp(shotQ1, f);
    function at(k) { return C[a + k] + (C[b + k] - C[a + k]) * f; }
    var p = shotTmp.position;
    pos.set(p.x + at(5), p.y + at(6), -(p.z + at(7)));
    return at(8) * 180 / Math.PI;
  }
  // the gun's world matrix (its frame -> the scene) of vehicle `id` at the clock t, as this page would draw it then; the
  // vehicle's drawn pose is put back. null: no pose or no gun
  function shotGunAt(id, t, out) {
    var r = recordAt(id,t);
    if (!r || !r.turret || !r.gun) return null;
    var g = r.group, P = g.position.clone(), R = g.rotation.clone(), ty = r.turret.rotation.y, gx = r.gun.rotation.x;
    var ok = poseInto(r, t - delayOf(r), g, r.turret, r.gun);
    if (ok) { r.gun.updateWorldMatrix(true, false); out.copy(r.gun.matrixWorld); }
    g.position.copy(P); g.rotation.copy(R); r.turret.rotation.y = ty; r.gun.rotation.x = gx; r.gun.updateWorldMatrix(true, false);
    return ok ? out : null;
  }
  // the shot view's target in this scene (shot-view.js): its meshes drawn with `mat` (Hits' paint; null: its own material
  // back), its marker and this page's hit marks on it hidden while painted (Hits' crosses and line stand for them). Every
  // frame after fxStep, which shows the marks again.
  function shotLook(r, mat) {
    var own = r.mat;
    r.painted = !!mat;  // its floating damage hidden too (dmgStep)
    r.group.traverse(function (m) { if (m.isMesh && (m.material === own || m.material.userData.shotPaint)) m.material = mat || own; });
    r.bar.visible = !mat && !r.veiled;
    fxMarkMeshes.forEach(function (m) { var p = m.parent; while (p && p !== r.group) p = p.parent; if (p) m.visible = mat ? false : (hitsOn && t >= m.userData.first); });
  }
  // THE EPISODE'S FOLIAGE (20.11, NOTEBOOK T2): the foliage slider (setFoliage) forced to k while the shot view's episode
  // runs (the slider shows it, showFoliage); null puts the user's value back - unless he moved the slider meanwhile (then
  // it is his: setFoliage dropped the forced value)
  var foliageForced = null;
  function shotFoliage(k) { foliageForced = k; showFoliage(); }
  // MAP OBJECTS ON A SHOT'S PATH (28.11, BACKLOG 132; outputs/shot-objects-2026-11-28.md): the objects the row's shell flew
  // through - the battle's destruction items tied to its shots by shot-context.js shotObjects, here with the built map's
  // places: a shell whose path passes farther than OBJ_NEAR m from an object's box is no candidate for it (pathNear). The
  // shot view draws them see-through and tinted on the path (pathGhosts: the object's own visual model, intact, the way
  // Hits shows a spaced screen the shell passes - see-through so the line shows inside), with a dot where the path enters.
  // Their colour and opacity: viewer.js Viewer.PATH_LOOK, the one owner (Hits' signs of such objects have their own look since 28.11).
  var PATH_MARK = 0.12, pathGroup = null, pathMat = null, pathMarkMat = null, pathMarkGeo = null;
  // shot i's flight as points in the map's own axes (the game's, under `root`; `world`: the scene's, z mirrored) - the
  // recorded arc to its end (battle.js trajectory), else its start and end
  function pathPoints(i, world) {
    var s = battle.shots[i]; if (!s) return [];
    var p = PlaybackBattle.trajectory(s, null, {}), pts = p ? p.samples.map(function (q) { return q.p; }) : [s.slice(3, 6), s.slice(11, 14)];
    return pts.map(function (q) { return new T.Vector3(q[0], q[1], world ? -q[2] : q[2]); });
  }
  // an item's object (the map's axes): its placement and local box (destrBox), the visual model's only - a collision record alone has no
  // box of its own (destrBox's 3 m stand-in is not used here)
  function pathBox(k) {
    var ev = destrByItem[k];
    if (!ev || ev[2] !== 1 || ev[5] !== 0) return null;
    var vo = visOf(ev[3], ev[4]);
    if (!vo) return null;
    var b = destrBox(ev), box = new T.Box3();
    for (var c = 0; c < 8; c++) box.expandByPoint(new T.Vector3(c & 1 ? b.hi[0] : b.lo[0], c & 2 ? b.hi[1] : b.lo[1], c & 4 ? b.hi[2] : b.lo[2]).applyMatrix4(b.base));
    return { box: box, vo: vo };
  }
  // the metres from shot i's path to item k's object box (its world box: never more than the true distance), null: unknown
  var pathPts = {};
  function pathNear(k, i) {
    var pb = pathBox(k); if (!pb) return null;
    var pts = pathPts[i] || (pathPts[i] = pathPoints(i)), best = Infinity, reach = ArmorShotContext.OBJ_NEAR + 1;
    var grown = pb.box.clone().expandByScalar(reach), ray = new T.Ray(), hit = new T.Vector3(), q = new T.Vector3();
    for (var j = 1; j < pts.length; j++) {
      var a = pts[j - 1], b = pts[j], len = a.distanceTo(b); if (!(len > 0)) continue;
      // only the piece of the segment inside the grown box is sampled
      ray.origin.copy(a); ray.direction.copy(b).sub(a).divideScalar(len);
      var u0 = grown.containsPoint(a) ? 0 : ray.intersectBox(grown, hit) ? a.distanceTo(hit) : Infinity;
      if (!(u0 <= len)) continue;
      for (var n = 0; n <= 40; n++) { ray.at(u0 + (len - u0) * n / 40, q); best = Math.min(best, pb.box.distanceToPoint(q)); }
    }
    return best;
  }
  function shotPathObjects(row) {
    var i = row && row.shot ? row.shot.index : -1;
    if (!(i >= 0) || !battle.shots[i]) return null;
    var SO = BullbaShotsPanel.objectsOf(battle, destrByItem.length ? pathNear : null), O = SO.byShot[i];
    if (!O) return null;
    return { passed: O.passed.map(function (k) { var ev = destrByItem[k]; return { item: k, name: ev ? destrName(ev) : 'an object not on the built map' }; }),
      shared: O.shared.length, broke: O.broke.length };
  }
  function pathGhosts(row, objs) {
    if (pathGroup) { pathGroup.parent.remove(pathGroup); pathGroup = null; }
    requestRender();
    if (!row || !objs || !objs.passed.length) return;
    if (!pathMat) {
      var look = window.ArmorViewer.PATH_LOOK;
      pathMat = new T.MeshBasicMaterial({ color: look.tint, transparent: true, opacity: look.opacity, depthWrite: false, side: T.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
      // the object as it stood: its remains' vertices (module code < 0, MOD_SHADER) left out
      pathMat.onBeforeCompile = function (sh) {
        // 22.12: a cut-out group (aRect.w negative, withAtlas) tinted only where it is drawn
        sh.uniforms.map = { value: bc1Texture(mapData.atlas.levels) }; sh.uniforms.uTexel = atlasTexel;
        sh.vertexShader = 'attribute float aMod;\nattribute vec4 aRect;\nvarying vec4 vRect;\nvarying vec2 vMapUv;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vRect = aRect; vMapUv = uv;\n if (aMod < -0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);');
        sh.fragmentShader = 'uniform sampler2D map;\nuniform vec2 uTexel;\nvarying vec4 vRect;\nvarying vec2 vMapUv;\n' + sh.fragmentShader.replace('#include <map_fragment>', ' if (vRect.w < 0.0) { vec2 tSize = vec2(vRect.z, -vRect.w);\n' + ATLAS_AT + '\n if (tc.a < 0.5) discard; }');
        withCut(sh);   // 28.11 after 1.39: the same see-through cut as the objects, or the tint fills their holes again
      };
      pathMat.customProgramCacheKey = function () { return 'path-ghost'; };
      pathMarkMat = new T.MeshBasicMaterial({ color: look.tint, depthTest: false, transparent: true });
      pathMarkGeo = new T.SphereGeometry(PATH_MARK, 12, 8);
    }
    pathGroup = new T.Group(); layers.visual.add(pathGroup); pathGroup.updateWorldMatrix(true, false);
    var ghosts = [], undrawn = 0;
    objs.passed.forEach(function (x) {
      var pb = pathBox(x.item); if (!pb) { undrawn++; return; }
      var m = new T.Mesh(pb.vo.r.mesh.geometry, pathMat);
      m.matrixAutoUpdate = false; m.matrix.copy(pb.vo.r.base[pb.vo.k]); m.renderOrder = 5;
      pathGroup.add(m); m.updateWorldMatrix(false, false); ghosts.push(m);
    });
    objs.undrawn = undrawn;
    // where the path enters each: its first crossing of the object's standing faces along the flight (cast in the scene's
    // axes; the dot placed back in the map's)
    var pts = pathPoints(row.shot.index, true), rc = new T.Raycaster(), dir = new T.Vector3();
    ghosts.forEach(function (m) {
      var aMod = m.geometry.getAttribute('aMod');
      for (var j = 1; j < pts.length; j++) {
        var len = pts[j - 1].distanceTo(pts[j]); if (!(len > 0)) continue;
        rc.set(pts[j - 1], dir.copy(pts[j]).sub(pts[j - 1]).divideScalar(len)); rc.far = len;
        var hit = rc.intersectObject(m, false).filter(function (h) { return !aMod || !h.face || aMod.getX(h.face.a) > -0.5; })[0];
        if (hit) { var dot = new T.Mesh(pathMarkGeo, pathMarkMat); dot.position.set(hit.point.x, hit.point.y, -hit.point.z); dot.renderOrder = 6; pathGroup.add(dot); break; }
      }
    });
    pathGroup.updateMatrixWorld(true);
  }
  // Y14 (22.11): the target's bounding sphere (scene coordinates) for the see-through cut-out, or null: off
  var cutWorld = null, cutR = 0;
  function shotCutaway(centre, radius) {
    if (!centre || !(radius > 0)) { cutWorld = null; cutU.uCutOn.value = 0; return; }
    cutWorld = (cutWorld || new T.Vector3()).copy(centre); cutR = radius;
  }
  function cutUpdate() {
    if (!cutWorld) { cutU.uCutOn.value = 0; return; }
    camera.updateMatrixWorld();
    cutU.uCutT.value.copy(cutWorld).applyMatrix4(camera.matrixWorldInverse); cutU.uCutR.value = cutCone(cutR); cutU.uCutOn.value = 1;
  }
  // the shot view's silhouette (T2): while on, the foliage's materials (leaves, far pictures, simple crowns; not bark) write
  // stencil 2 where they are drawn, so the shot view can show the target where a plant is in front of it
  function shotPlantStencil(on) {
    plantMats.forEach(function (m) {
      if (!m || !(m.userData && m.userData.see)) return;
      m.stencilWrite = !!on; m.stencilRef = 2; m.stencilFunc = T.AlwaysStencilFunc;
      m.stencilZPass = on ? T.ReplaceStencilOp : T.KeepStencilOp; m.stencilFail = m.stencilZFail = T.KeepStencilOp;
    });
  }
  // THE GAME'S SIGHT (20.11, T4): data/playback/sight-<crc>.js the mod reads from the client (game_sight.py), named by
  // the battle file; null: none (an older file, or the mod could not read it - its {error})
  var sightRead = null;
  function shotSight() {
    if (!sightRead) sightRead = FILE && FILE.sight ? loadData('data/playback/' + FILE.sight + '.js', 'playback-sight:' + FILE.sight).catch(function () { return null; }) : Promise.resolve(null);
    return sightRead;
  }
  // the episode's speed is not the remembered one (#speed-value): the buttons show it, leaving puts the user's back
  function setEpisodeSpeed(v) {
    episodeSpeed = v;
    if (v == null) { $('speed-value').dispatchEvent(new Event('change')); return; }
    speed = v;
    Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function (x) { x.classList.toggle('on', +x.dataset.speed === v); });
  }
  // this page's orbit camera looking at `at` from `eye` (scene coordinates; placeCamera's eye inverted)
  function orbitFrom(eye, at) {
    setFollow(null);
    var dx = eye.x - at.x, dy = eye.y - at.y, dz = eye.z - at.z, d = Math.max(ZOOM.min, Math.hypot(dx, dy, dz));
    cam.tx = at.x; cam.ty = at.y; cam.tz = -at.z; cam.dist = Math.min(ZOOM.max, d);
    cam.pitch = Math.asin(Math.max(-1, Math.min(1, dy / d))); cam.yaw = Math.atan2(dx, dz); cam.tyGoal = null; camSnap();
    if (heightAt) cam.tyOff = cam.ty - heightAt(cam.tx, cam.tz);
  }
  // this page's drawing of a vehicle veiled (20.11: the shot view's shooter while the eye is inside it, shot-view.js
  // INSIDE): the model not drawn but still casting its shadow
  // (its one material writes no colour and no depth), its marker and its hit marks hidden. Run every frame after fxStep,
  // which shows the marks again.
  function veil(r, on) {
    r.mat.colorWrite = !on; r.mat.depthWrite = !on; r.veiled = !!on;
    r.bar.visible = !on;
    fxMarkMeshes.forEach(function (m) { var p = m.parent; while (p && p !== r.group) p = p.parent; if (p) m.visible = on ? false : (hitsOn && t >= m.userData.first); });
  }

  var listRows = [];
  // Z16 (23.11): a team row's vehicle - Bullba Hits' tile in its compact two-line form (tier, class, vehicle; the player under
  // it) - and its words: the vehicle's whole name, what a click does, the player, tier/nation/class/role, the turret/gun note.
  // `known`: the configuration standing now (null: none - the tile says so). Built again when the configuration changes.
  function rowTile(r, known) {
    var part = known ? r.parts[known.index] : null, view = part ? viewOf(part) : null;
    var info = view ? tileOf(view) : { name: 'Configuration unknown' };
    var nm = BullbaRows.vehicleTile(info, true, { compact: true, player: r.v.player || '' }); nm.classList.add('nm');
    if (part) nm.querySelector('.vt-name').textContent += (view.md.model ? '' : ' [box]') + (part.modulesMatch === false ? ' [other turret/gun]' : '');
    var words = BullbaRows.vehicleWords(info).split('\n');
    var tip = words[0] + '\nClick: the camera follows this vehicle; a second click stops following.\n• Double-click: first person from its gun\n• Player: ' + (r.v.player || 'not named in the replay');
    if (words[1]) tip += '\n• ' + words[1];
    if (part) tip += '\n• ' + (part.modulesMatch == null ? 'Turret/gun of the battle not compared' : (part.modulesMatch ? 'Turret/gun as in the battle' : 'The battle had another turret/gun'))
      + (view.md.model ? '' : '\n• [box]: no model of this vehicle, a box stands for it');
    // the nation whose flag the row's .veh-tile carries (rows.css's flag pictures; '' = none known)
    var nation = BullbaRows.vehicleNation(info);
    return { nm: nm, tip: tip, nation: BullbaRows.nationNames[nation] ? nation : '' };
  }
  // 29.11 after 1.44 (the user, preview variant B): the flag spans the team tile's right part, behind the state mark -
  // on the row's .veh-tile, the compact tile has none of its own
  function tileNation(tile, nation) { if (nation) tile.setAttribute('data-nation', nation); else tile.removeAttribute('data-nation'); }
  // THE STATE OF A TEAM TILE (29.11 after 1.42, the user; Z15 23.11 for the grey): ONE owner for the tile's grey look and
  // its state mark, from the battle's three sources of a place and life (outputs/tile-states-facts-2026-11-29.md 1, 3):
  //   'dead'     hpAt 0 (rowHp: the last health sample, or the arena list's isAlive 0) - the red cross, the dead look;
  //   'world'    drawn in the 3D world now (r.visible: poseInto placed it) - no mark;
  //   'minimap'  not drawn, spotted beyond the draw range: the arena list's minimap place is its place now (placeState) - the
  //              minimap mark, the grey look;
  //   'none'     no place at all - not spotted (or not in the battle yet, or spotted with no position) - the not-spotted
  //              mark, the grey look.
  // No sixth-sense state (the user: it exists for one vehicle only). -> 'dead' | 'world' | 'minimap' | 'none'
  function tileState(r) {
    var hp = rowHp(r);
    if (hp != null && hp <= 0) return 'dead';
    if (r.visible) return 'world';
    if (!PlaybackBattle.lifeAt(r.v, t)) return 'none';
    return PlaybackBattle.placeState(r.v, t);   // 22.12: one rule with the ghost's place (battle.js placesOf)
  }
  // the state mark's drawing (12 px, currentColor: playback.html .veh-state[data-state])
  var STATE_ICON = {
    minimap: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.2" y="1.2" width="9.6" height="9.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="6" cy="6" r="2" fill="currentColor"/></svg>',
    none: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6s1.9-3.4 5-3.4S11 6 11 6 9.1 9.4 6 9.4 1 6 1 6z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M1.8 10.6 10.2 1.4" stroke="currentColor" stroke-width="1.4"/></svg>',
    dead: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
  };
  // the state mark's words (the tooltip markup: title; one sentence; points), for the state tileState gave
  function outWhy(r, state) {
    function when(x) { return fmt(x) + ' (battle ' + fmt(x - tBattle) + ')'; }
    if (state === 'dead') return 'Destroyed\nThe vehicle has no hit points left at this moment of the replay.\n\u2022 From its last recorded health, or the battle\u2019s list that names it destroyed (a death out of sight: up to ~2 s late)';
    if (!PlaybackBattle.lifeAt(r.v, t)) return 'Not in the battle yet\nThe replay has no vehicle of this player at this moment.\n\u2022 Click the row: the camera follows it once it is seen.';
    var s = PlaybackBattle.sightAt(r.v, t), mm = PlaybackBattle.miniAt(r.v, t);
    // 23.11: spotted beyond the draw range - the arena list's minimap place is its place now
    if (state === 'minimap') return 'On the minimap only\nThe vehicle is spotted, but too far away to be in the replay\'s 3D world - its minimap place of ' + when(mm.t) + ' is known.\n'
      + (r.ghost ? '\u2022 Its ghost stands there: the place is the minimap\'s, given about every 2 s; the heading is an estimate from its travel, the turret is not known\n\u2022 Click the row: the camera follows the ghost.'
        : '\u2022 Click the row: the camera stays where it is and follows it once it is in view.');
    if (s.seen) return 'No position\nThe vehicle is spotted, but the replay has no position of it at this moment.\n\u2022 Click the row: the camera follows it once a position comes.';
    var last = mm && (s.last == null || mm.until > s.last) ? mm.until : s.last, onMap = last !== s.last;   // the later of its last drawn moment and its last minimap place
    if (last != null) return 'Not spotted\nThe replay has no place of this vehicle now - last ' + (onMap ? 'on the minimap' : 'seen') + ' at ' + when(last) + '.\n'
      + (s.next != null ? '\u2022 Seen again: at ' + when(s.next) + '\n' : '\u2022 Not seen again in this replay\n')
      + (r.ghost ? '\u2022 Its ghost stands at that place' + (onMap ? '; the heading is an estimate from its travel' : ' as it was last seen') + '; where it is now is not known\n\u2022 Click the row: the camera goes to that place.'
        : '\u2022 Click the row: the camera stays where it is and follows it once it is in view.');
    return 'Not spotted yet\n' + (s.next != null ? 'The replay has no place of this vehicle before ' + when(s.next) + '.' : 'The replay never has a place of this vehicle.')
      + '\n\u2022 Click the row: the camera stays where it is and follows it once it is seen.';
  }
  // THE SHOT CHIPS BESIDE A TILE (29.11 after 1.42, the user; the model: shots-panel.js chips): one slot per team row in a
  // strip beside its list on the scene's side (.tchips: the list scrolls and clips, so the strip is a box of its own over
  // the scene, its slots at their rows' heights - placeChips), the newest chip nearest the tile; its opacity is its fade
  // from the replay's clock. A chip keeps its element while its shot stands in the slot (by its key, 29.11 after 1.44): only
  // its content is redone when its known result changes, and the slot's order only when the set changes - so the chip under
  // the pointer is never swapped for a copy (that would lose its hover and its way to the Bullba Hits icon).
  function chipEl(c) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'veh-chip';
    b.onclick = function (e) { e.stopPropagation(); playRow(b._chip.row); };
    // the shot under the pointer (pointShot, the one owner): the chip's vehicle is the focus of its Bullba Hits icon
    b.onmouseenter = function () { var x = b._chip; pointShot(x.row, x.view === 'outgoing' ? x.row.shooter : x.row.target, b); };
    b.onmouseleave = function () { leaveShot(); };
    chipFill(b, c);
    return b;
  }
  // a chip's content and words from its shot (c): redone only when its known result changes; hot = the hover look of the
  // shot under the pointer (playback.html .veh-chip.hot)
  function chipFill(b, c) {
    b._chip = c;
    var fig = BullbaShotsPanel.chipFigure(c), was = b._fig;
    if (was !== fig || b._view !== c.view) {
      b._fig = fig; b._view = c.view; b.replaceChildren();
      b.setAttribute('data-side', sideOf(c.row.shooter) || 'unknown');
      var dir = document.createElement('span'); dir.className = 'chip-dir'; dir.textContent = BullbaRows.dirGlyph(c.view); b.appendChild(dir);
      if (fig) { var f = document.createElement('span'); f.className = 'chip-fig' + (c.hit && c.hit.damage > 0 ? '' : ' none'); f.textContent = fig; b.appendChild(f); }
      b.title = chipWords(c);
    }
    b.classList.toggle('hot', !!c.hot);
  }
  function paintChips(row, list) {
    var had = row.chipEls || {}, els = {}, want = list.map(function (c) { var e = had[c.key] || chipEl(c); chipFill(e, c); els[c.key] = e; return e; });
    row.chipEls = els;
    var kids = row.slot.children, same = kids.length === want.length;
    for (var k = 0; same && k < want.length; k++) if (kids[k] !== want[k]) same = false;
    if (!same) row.slot.replaceChildren.apply(row.slot, want);
    // the fade as the chip's --fade (playback.html .veh-chip opacity), not its own opacity: under the pointer the chip shows
    // its whole hover look (29.11 after 1.43, the user), and goes back to the fade - still running on the replay's clock -
    // when the pointer leaves
    for (var i = 0; i < list.length; i++) { var o = list[i].fade.toFixed(2), s = row.slot.children[i].style; if (s.getPropertyValue('--fade') !== o) s.setProperty('--fade', o); }
  }
  // the strips beside the two lists, and each slot at its row's height (reads first, then writes)
  var chipBoxes = {};
  function placeChips() {
    ['own', 'enemy'].forEach(function (side) {
      var list = $(side === 'enemy' ? 'list-enemy' : 'list-own'), box = chipBoxes[side];
      if (!list || !box) return;
      var top = list.offsetTop, h = list.clientHeight, left = list.offsetLeft, w = list.offsetWidth, scroll = list.scrollTop;
      var pw = list.offsetParent ? list.offsetParent.clientWidth : window.innerWidth, GAP = 4;
      var at = listRows.filter(function (row) { return row.side === side; }).map(function (row) { return [row, row.el.offsetTop - scroll, row.el.offsetHeight]; });
      box.style.top = top + 'px'; box.style.height = h + 'px';
      if (side === 'enemy') box.style.right = (pw - left + GAP) + 'px'; else box.style.left = (left + w + GAP) + 'px';
      at.forEach(function (x) { x[0].slot.style.top = x[1] + 'px'; x[0].slot.style.height = x[2] + 'px'; });
    });
  }
  function chipBox(side, list) {
    var box = chipBoxes[side];
    if (!box) {
      box = chipBoxes[side] = document.createElement('div'); box.className = 'tchips ' + side;
      list.parentNode.insertBefore(box, list.nextSibling);
      list.addEventListener('scroll', placeChips, { passive: true });
    }
    box.replaceChildren();
    return box;
  }
  // THE SHOT UNDER THE POINTER (29.11 after 1.44, the user: a shot reads at once as ONE event with its two vehicles, from
  // wherever the pointer is on it) - the one owner: a shots list row (shots-panel.js o.hover) and a shot chip (chipEl) say
  // pointShot / leaveShot, nothing else keeps it. `pointed` {row, focus (the vehicle whose list or tile the shot was pointed
  // at: the Bullba Hits icon's focus), el (the row or chip), pair (shots-panel.js pair: the shooter and the vehicle hit)}.
  // What follows from it, all in renderList's refresh: both vehicles' team tiles 'linked' (linkTile), the shot's chip
  // beside both tiles in the hover look (BullbaShotsPanel.chips with the pair: standing - marked; not standing - added for
  // the hover), the open list's rows of those chips 'linked' (panel.linked), and the Bullba Hits icon beside a shots list
  // row (placeShotHits; never beside a chip). Leaving waits POINT_GRACE ms before it lets go, so the pointer can reach the icon; entering the icon
  // keeps it, entering another shot takes that one at once. POINT_GRACE 300 ms: a guess, not measured.
  var pointed = null, pointEnd = 0, POINT_GRACE = 300;
  function pointShot(row, focus, el) {
    if (pointEnd) { clearTimeout(pointEnd); pointEnd = 0; }
    if (pointed && pointed.row === row && pointed.el === el) return;
    pointed = { row: row, focus: focus, el: el, pair: BullbaShotsPanel.pair(row) };
    pointedChanged();
  }
  function leaveShot(now) {
    if (pointEnd) { clearTimeout(pointEnd); pointEnd = 0; }
    if (!pointed) return;
    if (now) { pointed = null; pointedChanged(); return; }
    pointEnd = setTimeout(function () { pointEnd = 0; pointed = null; pointedChanged(); }, POINT_GRACE);
  }
  function pointedChanged() {
    linkTile(pointed ? pointed.pair.map(function (p) { return p.id; }) : []);
    fillShotHits();
    if (listRows.length) renderList(false); else placeShotHits();
  }
  // THE 'LINKED' TILES (29.11 after 1.42, the user; both vehicles of the shot under the pointer since 29.11 after 1.44):
  // the whole tile, its shots button too (playback.html .veh.linked)
  var linkedIds = {};
  function linkTile(ids) {
    linkedIds = {};
    (ids || []).forEach(function (id) { if (id != null) linkedIds[id] = true; });
    listRows.forEach(function (row) { row.el.classList.toggle('linked', !!linkedIds[row.r.v.id]); });
  }
  // THE BULLBA HITS ICON BESIDE THE SHOT UNDER THE POINTER (29.11 after 1.44, the user): one small element of its own
  // (shots-panel.css .shot-hits), holding hitsLink's button - shown only when Bullba Hits has the shot; one click opens it
  // there. Beside a SHOTS LIST ROW only: outside the list, on its outer side (the scene's), at the row's height, touching
  // the row across the list's scrollbar room, over everything else, so the way to it crosses no other shot. Not beside a
  // chip (29.11 after 1.44, the user: above a chip it covered the chip row of the tile above, and the pointer could not
  // reach it cleanly) - a chip's click plays its shot, whose shot view has the Hits button.
  var shotHitsBox = null;
  function inShotsList(el) { return !!(el && el.closest && el.closest('.shots-panel')); }
  function fillShotHits() {
    if (!shotHitsBox) {
      shotHitsBox = document.createElement('div'); shotHitsBox.className = 'shot-hits'; shotHitsBox.hidden = true;
      shotHitsBox.onmouseenter = function () { if (pointEnd) { clearTimeout(pointEnd); pointEnd = 0; } };
      shotHitsBox.onmouseleave = function () { leaveShot(); };
      document.body.appendChild(shotHitsBox);
    }
    var a = pointed && inShotsList(pointed.el) ? hitsLink(pointed.row, pointed.focus) : null;
    shotHitsBox.replaceChildren();
    if (a) shotHitsBox.appendChild(a);
    shotHitsBox.hidden = !a;
  }
  function placeShotHits() {
    var box = shotHitsBox;
    if (!box || box.hidden) return;
    var el = pointed && pointed.el;
    if (!el || !el.isConnected) { leaveShot(true); return; }   // its row went (the list closed or was rebuilt)
    var list = el.closest('.shots-panel'), r = el.getBoundingClientRect(), p = list.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    var x = list.getAttribute('data-side') === 'enemy' ? p.left - w : p.right, y = r.top + (r.height - h) / 2;
    box.style.left = Math.round(Math.max(0, Math.min(window.innerWidth - w, x))) + 'px';
    box.style.top = Math.round(Math.max(0, y)) + 'px';
  }
  // a scroll (the shots list, a team list) moves the row or chip: the icon follows it
  document.addEventListener('scroll', function () { placeShotHits(); }, { capture: true, passive: true });
  function renderList(force) {
    if (!force && listRows.length) {
      var ch = battle ? BullbaShotsPanel.chips(battle, t, pointed ? pointed.pair : null) : {}, open = panel ? panel.shown() : null;
      listRows.forEach(function (row) {
        var r = row.r, hp = rowHp(r), state = tileState(r);
        var known=PlaybackBattle.lifeAt(r.v,t),configKey=known?known.index:'unknown';
        if(row.config!==configKey){
          row.config=configKey;
          var previous=row.el.querySelector('.nm'),next=rowTile(r,known);
          if(previous)previous.replaceWith(next.nm);row.tile.title=next.tip;tileNation(row.tile,next.nation);
        }
        // the tile's state (tileState, one owner): the grey look and the mark from the same word
        row.el.className = row.base + (state === 'minimap' || state === 'none' ? ' out' : '') + (state === 'dead' ? ' dead' : '') + (follow === r ? ' follow' : '')
          + (linkedIds[r.v.id] ? ' linked' : '');
        if (row.state !== state) { row.state = state; row.mark.setAttribute('data-state', state); row.mark.innerHTML = STATE_ICON[state] || ''; }
        var why = state === 'world' ? '' : outWhy(r, state);
        if (row.why !== why) { row.why = why; row.mark.title = why; }
        // 21.12 (BACKLOG 207): the share of HP left drives the tile's team stripe, its HP gauge (rows.css --hp)
        row.tile.style.setProperty('--hp', (maxHp(r)>0&&Number.isFinite(hp)?Math.max(0,Math.min(1,hp/maxHp(r))):0).toFixed(3));
        // the shots button: its frame = its list open, its glow = the vehicle's shot cooling over the chips' fade
        if (row.hb) BullbaShotsPanel.light(row.hb, open === r.v.id, battle ? BullbaShotsPanel.heat(battle, t, r.v.id) : 0);
        if (row.fb) { row.fb.hidden = !fpOffered(r); fpLight(row.fb, !!fp && fp.r === r); }   // the first person's button: pressed while its view is on
        paintChips(row, ch[r.v.id] || []);
      });
      // the open list's rows whose chips stand now, each at its chip's fade, and the shot under the pointer's whole: 'linked'
      // (shots-panel.js linked; t: where a list just opened with no lit row scrolls to)
      if (panel) panel.linked(open != null ? (ch[open] || []).map(function (c) { return { key: c.row.key, s: c.hot ? 1 : c.fade, at: c.at, hover: !!c.ghost }; }) : [], t);
      placeChips();
      placeShotHits();   // the Bullba Hits icon follows its list row (pointShot)
      return;
    }
    var boxOwn = $('list-own'), boxEnemy = $('list-enemy'); boxOwn.innerHTML = ''; boxEnemy.innerHTML = ''; listRows = [];
    var chipsOwn = chipBox('own', boxOwn), chipsEnemy = chipBox('enemy', boxEnemy);
    var sorted = vehicles.slice().sort(function (a, b) { return (a.role === 'enemy') - (b.role === 'enemy') || (b.role === 'own') - (a.role === 'own') || typeOf(a).localeCompare(typeOf(b)); });
    sorted.forEach(function (r) {
      var el = document.createElement('div'), base = 'veh' + (r.role === 'own' ? ' own' : '');
      // 19.11 (BACKLOG 109), 23.11 (Z16): the vehicle and its player as Bullba Hits' tile in two lines (rowTile)
      var known = PlaybackBattle.lifeAt(r.v, t), made = rowTile(r, known);
      var side = r.role === 'enemy' ? 'enemy' : 'own', box = side === 'enemy' ? boxEnemy : boxOwn;
      // N9, N10 (19.11, the user): the row = the vehicle's tile (Hits' pressable tile: framed, the frame gold and filled while
      // the camera follows it - one at a time) and beside it the shots button (Z16: a small crosshair), a control of its own
      // (lit while its panel is open); it also follows the vehicle, a click on the tile only follows (or stops following)
      var tile = document.createElement('div'); tile.className = 'veh-tile'; tile.title = made.tip;
      tile.setAttribute('data-side', side === 'enemy' ? 'enemy' : 'ally');  // R3 (20.11): Hits' team stripe (rows.css)
      tileNation(tile, made.nation);  // its nation flag (rows.css pictures, shots-panel.css its place and strength)
      // the tile's state mark (29.11 after 1.42, the user: in the place the shot arrow had; tileState) - its words say why
      // (outWhy); a click on it shows them, not the row's follow
      var mark = document.createElement('span'); mark.className = 'veh-state'; mark.setAttribute('data-tip-own', '');
      var hb =BullbaShotsPanel.button(function () { shotsPanel().toggle(r.v.id, box, side); followFromList(r); });
      // 29.11 after 1.42 (the user): the shot chips stand beside the row, in its slot of the strip beside the list (paintChips)
      var slot = document.createElement('div'); slot.className = 'chip-row'; (side === 'enemy' ? chipsEnemy : chipsOwn).appendChild(slot);
      tile.appendChild(made.nm); tile.appendChild(mark); el.appendChild(tile);
      // 21.12 (the user did not find the first person): its button, shown beside the followed tile only (playback.html
      // .veh:not(.follow) .fp-btn), pressed while the view is on (fpButton)
      var fb = fpButton(r); el.appendChild(fb); el.appendChild(hb);
      // 29.11: the same with a shot view open - the follow takes the camera from it (setFollow), the view stays
      tile.onclick = function () { followFromList(follow === r ? null : r); };
      box.appendChild(el); listRows.push({ r: r, el: el, tile: tile, mark: mark, base: base, hb: hb, fb: fb, side: side, slot: slot, chipKey: null, state: null, config: known ? known.index : 'unknown' });
    });
    if (listRows.length) renderList(false);  // round 9: a map alone has no vehicles
  }
  // 21.12 (BACKLOG 166): a double click on a team tile - its vehicle's first person (fpEnter). Listened on the lists, which
  // stay: each click of the two rebuilds the rows (setFollow -> renderList(true)), so the second lands on a new tile
  ['list-own', 'list-enemy'].forEach(function (id) {
    var box = $(id); if (!box) return;
    box.addEventListener('dblclick', function (e) {
      var row = listRows.filter(function (x) { return x.tile.contains(e.target); })[0];
      if (row) fpEnter(row.r);
    });
    // 22.12 (the user): the row under the pointer - its vehicle outlined in the scene (hoverStep), a wreck too
    box.addEventListener('pointerover', function (e) {
      var row = listRows.filter(function (x) { return x.el.contains(e.target); })[0];
      hoverTile = row ? row.r : null;
    });
    box.addEventListener('pointerleave', function () { hoverTile = null; });
  });

  var lastList = 0, lastMeter = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    try { frameBody(now); } catch (e) { if (costRun) costRun.stop('error: ' + e.message); throw e; }   // the cost run puts everything back
  }
  // RENDER ON DEMAND (23.11, outputs/stutter-audit-2026-11-23.md, candidate 6: the scene was drawn every frame, paused and
  // still too): the frame loop and its DOM updates run on; the scene is drawn only when something in it changed - the
  // battle's clock, the camera (its drawn matrix, field of view, aspect), a shadow map redrawn, an input or a setting
  // (requestRender: the canvas's pointer and wheel, keys, resize, any control of the page), or while something lives on
  // the wall clock (the shot view's own work, the plant sheet, a flash fading, the cost run). Anything else - a
  // texture or a model arriving - is shown by the redraw at most 1 s after the last one (needsRender).
  // 23.12 (the user: a picture in which nothing moves must not be drawn): three things kept a still scene drawn on every
  // frame of the screen - the cost readout, the shot view (even a closed one: its object lives as long as the page) and a
  // pause amid a falling plant or a ricochet's piece, which stand still with the battle's clock. The readout keeps its last
  // figures now, the shot view says when it has something to finish (working) or to show (redraw), and only what fades on
  // the wall clock counts as alive. Outside the game a page nobody works in (no focus) gives up the once-a-second redraw
  // too, LATE_REDRAW after the last change (time for what still arrives); in the game it stays: whether the game's browser
  // tells focus truly is not known. A battle that plays is drawn in every case.
  var renderAsked = true, lastRenderAt = -Infinity, lastRenderT = NaN, camSeen = new Float64Array(18);
  var lastChangeAt = -Infinity, changedLast = false, fadedLast = 0, LATE_REDRAW = 30000;
  function requestRender() { renderAsked = true; }
  // whether this frame draws the scene (pure: tests/test_render_on_demand.cjs); rest: the redraw of a still scene is left out
  function needsRender(s) {
    return !!(s.asked || s.playing || s.live || s.camMoved || s.timeMoved || s.shadows || (!(s.idleMs < 1000) && !s.rest));
  }
  function restsUnseen(now) { return !host.game && now - lastChangeAt > LATE_REDRAW && !document.hasFocus(); }
  window.addEventListener('focus', requestRender);
  document.addEventListener('visibilitychange', requestRender);
  T.DefaultLoadingManager.onLoad = requestRender;   // three.js: the pictures asked for have come
  function camChanged() {
    camera.updateMatrixWorld();
    var e = camera.matrixWorld.elements, ch = false;
    for (var i = 0; i < 16; i++) if (camSeen[i] !== e[i]) { camSeen[i] = e[i]; ch = true; }
    if (camSeen[16] !== camera.fov || camSeen[17] !== camera.aspect) { camSeen[16] = camera.fov; camSeen[17] = camera.aspect; ch = true; }
    return ch;
  }
  renderer.domElement.addEventListener('pointerdown', requestRender);
  renderer.domElement.addEventListener('pointermove', function (e) { if (e.buttons) requestRender(); });
  renderer.domElement.addEventListener('pointerup', requestRender);
  renderer.domElement.addEventListener('wheel', requestRender, { passive: true });
  ['keydown', 'keyup', 'resize'].forEach(function (n) { window.addEventListener(n, requestRender); });
  ['input', 'change', 'click'].forEach(function (n) { document.addEventListener(n, requestRender, true); });
  // THE MOD TOLD THE VIEWER IS IN USE (23.11, candidate 5): Hits' own 'busy' (app.js sendBusy) - at most once a second while
  // the battle plays or the scene is dragged, zoomed or moved - holds the mod's background jobs back (the page's own
  // jobs still run: they are the page's turn, JOB_PAGE)
  // INPUT DELAY (23.11, BACKLOG B7): an input event's time stamp to the end of the frame that applied it (the page's own share
  // of the lag), the last INPUT_KEEP of them - the cost readout's line and, once a minute with new inputs, a game.log line
  // (the mod's playback_report, kind 'input'), so the page's delay can be told from the game's display delay
  var inputPending = [], inputDelays = [], inputNew = 0, inputToldAt = 0, INPUT_KEEP = 200;
  function noteInput(e) { if (e && isFinite(e.timeStamp) && e.timeStamp > 0 && inputPending.length < 64) inputPending.push(e.timeStamp); }
  ['pointerdown', 'pointermove', 'wheel'].forEach(function (n) { renderer.domElement.addEventListener(n, function (e) { if (n !== 'pointermove' || e.buttons) noteInput(e); }, { passive: true }); });
  window.addEventListener('keydown', noteInput);
  // THE POINTER FEED'S GAPS (27.11, Mouse smoothing): the intervals between the pointer samples of a drag (the coalesced
  // ones, their own time stamps) while it moves - under 100 ms; longer means the hand stood -, how many were 25 ms and
  // longer and 33 ms and longer, and the longest: whether the game drops samples, told with the input line
  var feedGaps = { prev: null, n: 0, over25: 0, over33: 0, longest: 0 };
  function noteFeed(t) {
    var d = feedGaps.prev === null ? -1 : t - feedGaps.prev; feedGaps.prev = t;
    if (!(d > 0 && d < 100)) return;
    feedGaps.n++; if (d >= 25) feedGaps.over25++; if (d >= 33) feedGaps.over33++; if (d > feedGaps.longest) feedGaps.longest = d;
    costLive.moved(d);   // the same intervals for the cost readout's running figures
  }
  renderer.domElement.addEventListener('pointerdown', function () { feedGaps.prev = null; }, { passive: true });
  renderer.domElement.addEventListener('pointermove', function (e) {
    if (!e.buttons) { feedGaps.prev = null; return; }
    var list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    if (list && list.length) for (var i = 0; i < list.length; i++) noteFeed(list[i].timeStamp); else noteFeed(e.timeStamp);
  }, { passive: true });
  function inputApplied(end) {
    inputPending.forEach(function (ts) { var d = end - ts; if (d >= 0 && d < 10000) { inputDelays.push(d); inputNew++; } });
    inputPending.length = 0;
    if (inputDelays.length > INPUT_KEEP) inputDelays.splice(0, inputDelays.length - INPUT_KEEP);
    if (inputNew >= 10 && end - inputToldAt > 60000 && host.canSend()) {
      inputToldAt = end; inputNew = 0;
      var iv = window3s(intervals, end);
      host.send('bullba_hits', { action: 'playbackReport', report: { kind: 'input', battleId: BID, inputP50: +quant(inputDelays, 0.5).toFixed(1),
        inputP95: +quant(inputDelays, 0.95).toFixed(1), inputs: inputDelays.length, frameP50: +quant(iv, 0.5).toFixed(1), frameP95: +quant(iv, 0.95).toFixed(1), full: fullOn(),
        gaps: feedGaps.n, gaps25: feedGaps.over25, gaps33: feedGaps.over33, gapLongest: +feedGaps.longest.toFixed(1), smoothing: smoothKind() } })
        .catch(function () {});
      feedGaps.n = feedGaps.over25 = feedGaps.over33 = feedGaps.longest = 0;
    }
  }
  var busySentAt = 0;
  function sendBusy() {
    if (!host.game || !host.canSend()) return;
    var now = Date.now(); if (now - busySentAt < 1000) return; busySentAt = now;
    host.send('bullba_hits', { action: 'busy' }).catch(function () {});
  }
  renderer.domElement.addEventListener('pointermove', function (e) { if (e.buttons) sendBusy(); });
  renderer.domElement.addEventListener('wheel', sendBusy, { passive: true });
  window.addEventListener('keydown', sendBusy);
  function frameBody(now) {
    var gap = lastFrame ? now - lastFrame : 0, dt = Math.min(0.25, gap / 1000);
    followRatio();
    if (lastFrame) intervals.push([now, gap]);
    lastFrame = now;
    if (playing) { var t0 = t; t += dt * speed; if (shotView) t = shotView.clamp(t0, t); if (t >= tEnd) { t = tEnd; togglePlay(); } }
    dragFrame(now);
    keyMove(dt);
    if (playing) sendBusy();
    if (autoRate) rateView();
    costLive.frame(now, gap, (costOn || !!autoRate && now - lastChangeAt < AUTO_REST) && !costRun && !benchBusy && !!battle && host.canSend(),
      !autoRate ? BullbaCostRun.BEAT : autoRate.trial ? BullbaCostRun.TRIAL_BEAT : BullbaCostRun.AUTO_BEAT, !costOn);
    var way = costRun ? costRun.frame(now, gap) : 'draw';   // the cost run: what this frame does
    if (way !== 'draw') { costStand(way); return; }   // the scene, the clock and the lists all held
    // fewer pictures a second (Settings > Load): the clock, the camera's motion and the input above went on, the picture waits
    // for its frame. The cost run measures with every frame drawn
    if (!costRun && !benchBusy && !BullbaCostRun.picks(picFrame++, picRate, gap)) return;
    var c0 = performance.now(), cq = null;
    // what is alive but for the flashes (step tells those). The readout times only frames that draw a change: known before
    // the shadow maps are drawn in step() but for a motion's first frame, which goes untimed
    var live = !!(sheetOn || costRun || benchBusy || (shotView && shotView.working()));
    var due = changedLast || needsRender({ asked: renderAsked, playing: playing, timeMoved: t !== lastRenderT, live: live, idleMs: 0 });
    if (costOn && timerExt && !benchBusy && !costRun && due && costQ.length < 6) { cq = gl.createQuery(); gl.beginQuery(timerExt.TIME_ELAPSED_EXT, cq); }
    var sh0 = CSM.redraws[0] + CSM.redraws[1] + CSM.redraws[2] + CSM.overlays[0] + CSM.overlays[1] + CSM.overlays[2];
    if (costRun) costRun.part('shadows');
    var fxLive = step(t);  // inside the timers: the cascades' shadow maps are drawn here
    if (costRun) costRun.part('view');
    hoverStep(now);   // the vehicle under the pointer outlined (21.12): the pick at most once a frame
    var sh1 = CSM.redraws[0] + CSM.redraws[1] + CSM.redraws[2] + CSM.overlays[0] + CSM.overlays[1] + CSM.overlays[2];
    // a flash gone out since the last frame is drawn once more, without it
    var scene = { asked: renderAsked, playing: playing, camMoved: camChanged(), timeMoved: t !== lastRenderT, shadows: sh1 !== sh0,
      live: live || !!(fxLive || fadedLast), idleMs: 0 }, changed = needsRender(scene);
    fadedLast = fxLive; changedLast = changed;
    if (changed) lastChangeAt = now;
    scene.idleMs = now - lastRenderAt; scene.rest = restsUnseen(now);
    if (needsRender(scene)) {
      renderAsked = false; lastRenderAt = now; lastRenderT = t; costLive.drew();
      // the shot view (shot-view.js): the target painted with Hits' map for this camera before the render, Hits' marks after it
      if (sheetOn) renderer.render(sheetOn.scene, sheetOn.cam); else { fitDepth(); if (shotView) shotView.paint(t, now); cutUpdate(); drawView(); if (shotView) shotView.overlay(); fpSight(); placePointMarks(); }
    }
    if (costRun) costRun.part(null);
    if (inputPending.length) inputApplied(performance.now());
    if (cq) { gl.endQuery(timerExt.TIME_ELAPSED_EXT); if (changed) costQ.push(cq); else gl.deleteQuery(cq); }
    var cms = performance.now() - c0;
    cpuTimes.push([now, cms]);
    if (costOn && changed) costCpu.push([now, cms]);
    if (costOn && !costRun) costTick(now);
    if (now - lastList > 250) { lastList = now; renderList(false); $('slider').value = t; $('time').textContent = fmt(t); showCountdown(); }   // 28.11 after 1.39 (the user): one clock on the bar, from the replay's start
    if (now - lastMeter > 500) {
      lastMeter = now;
      var iv = window3s(intervals, now), cp = window3s(cpuTimes, now);
      var sum = iv.reduce(function (a, b) { return a + b; }, 0);
      $('m-fps').textContent = sum ? (1000 * iv.length / sum).toFixed(1) : '-';
      $('m-int').textContent = quant(iv, 0.5).toFixed(1) + ' / ' + quant(iv, 0.95).toFixed(1) + ' ms';
      $('m-cpu').textContent = quant(cp, 0.5).toFixed(2) + ' / ' + quant(cp, 0.95).toFixed(2) + ' ms';
      $('m-calls').textContent = renderer.info.render.calls;
      $('m-tris').textContent = renderer.info.render.triangles.toLocaleString('en');
      $('m-destr').textContent = dApplied + ' / ' + dEvents.length;
    }
  }
  function step(time) {
    var d0 = dApplied, rs = dTime > time;
    stepDestruction(time); if (dApplied !== d0 || rs) shadowDirty();  // objects broke / the battle went back: casters changed
    stepFlash(time);
    poseVehicles(time); poseGhosts(time); poseTracers(time); stepPoints(time); var fx = fxStep(time);
    placeCamera();
    splitPlants(false); placeSun();  // placeSun last: it reads the casters' redraw flag
    return fx;   // the flashes alive now (they fade on the wall clock)
  }

  // ------------------------------------------------------------------ bench: synchronised frame cost per layer set
  // Each frame: render, then readPixels of one pixel, which waits for the GPU (gl.finish does not in Chrome: KNOWLEDGE
  // client, steady-60). The time is CPU + GPU of one frame at the current canvas size, independent of vsync. With
  // shadows on a frame is two passes (shadow map + view).
  var px = new Uint8Array(4);
  function syncedFrame() {
    var a = performance.now(); drawView(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a;
  }
  var ALL = { terrain: 1, visual: 1, objects: 0, trees: 1, bushes: 1, vehicles: 1, tracers: 1, water: 1, mode: 1 };
  function cfg(over, shadows) { var o = {}; Object.keys(ALL).forEach(function (k) { o[k] = k in over ? over[k] : ALL[k]; }); return [o, shadows]; }
  var CONFIGS = [
    ['all', cfg({}, true)],
    ['all, no shadows', cfg({}, false)],
    ['no objects', cfg({ visual: 0, objects: 0 }, true)],
    ['collision instead of models', cfg({ visual: 0, objects: 1 }, true)],
    ['no trees/bushes', cfg({ trees: 0, bushes: 0 }, true)],
    ['no terrain', cfg({ terrain: 0 }, true)],
    ['vehicles only', cfg({ terrain: 0, visual: 0, objects: 0, trees: 0, bushes: 0, water: 0, mode: 0 }, true)],
    ['nothing', cfg({ terrain: 0, visual: 0, objects: 0, trees: 0, bushes: 0, vehicles: 0, tracers: 0, water: 0, mode: 0 }, false)]
  ];
  function views() {
    var own = vehicles.filter(function (r) { return r.v.own; })[0] || vehicles[0];
    var a = mapData.arena, cx = (a[0] + a[2]) / 2, cz = (a[1] + a[3]) / 2;
    return [
      ['overview', function () { setFollow(null); cam.tx = cx; cam.tz = cz; cam.ty = 20; cam.yaw = 0.6; cam.pitch = 0.75; cam.dist = 850; camSnap(); }],
      ['ground, behind own', function () { setFollow(own); cam.yaw = 0.3; cam.pitch = 0.18; cam.dist = 22; camSnap(); }]
    ];
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // GPU execution time of one frame (all its passes) by EXT_disjoint_timer_query_webgl2: what this page's own work
  // costs the GPU, apart from the time it waits behind another program on the same GPU (the game, here)
  var timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2'), lastCpu = [];
  async function gpuTimes(n, pre) {
    if (!timerExt) return [];
    var qs = []; lastCpu = [];
    for (var i = 0; i < n; i++) {
      var q = gl.createQuery(); gl.beginQuery(timerExt.TIME_ELAPSED_EXT, q);
      if (pre) pre();  // round 5c: inside the timed span (the cascades draw their maps in step())
      var c0 = performance.now(); drawView(); lastCpu.push(performance.now() - c0);
      gl.endQuery(timerExt.TIME_ELAPSED_EXT); qs.push(q);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    var out = [], tries = 0;
    while (qs.length && tries++ < 200) {
      await sleep(5);
      if (gl.getParameter(timerExt.GPU_DISJOINT_EXT)) { qs.forEach(function (q) { gl.deleteQuery(q); }); return out; }
      qs = qs.filter(function (q) {
        if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
        out.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); return false;
      });
    }
    return out;
  }
  async function runBench(frames) {
    frames = frames || 60;
    await ensureCollision(); benchBusy = true;
    var was = playing; if (playing) togglePlay();
    var saved = {}; Object.keys(layers).forEach(function (k) { saved[k] = layers[k].visible; });
    var savedShadows = shadowsOn;
    var tb = Math.min(tEnd, tBattle + 120);
    t = tb; var out = { map: MAP, time: tb, frames: frames, canvas: renderer.domElement.width + 'x' + renderer.domElement.height,
      gpu: gpuName(), ua: navigator.userAgent, shadowMap: sun.shadow.mapSize.x, rows: [] };
    var vs = views();
    for (var v = 0; v < vs.length; v++) {
      vs[v][1]();
      for (var c = 0; c < CONFIGS.length; c++) {
        var conf = CONFIGS[c][1];
        Object.keys(conf[0]).forEach(function (k) { layers[k].visible = !!conf[0][k]; });
        layers.helpers.visible = false;
        setShadows(conf[1]);
        step(t);
        for (var w = 0; w < 5; w++) syncedFrame();
        var ts = [];
        for (var f = 0; f < frames; f++) ts.push(syncedFrame());
        var gt = await gpuTimes(Math.min(frames, 60));
        out.rows.push({ view: vs[v][0], layers: CONFIGS[c][0], median: +quant(ts, 0.5).toFixed(2), p95: +quant(ts, 0.95).toFixed(2),
          gpuMedian: gt.length ? +quant(gt, 0.5).toFixed(2) : null, gpuP95: gt.length ? +quant(gt, 0.95).toFixed(2) : null,
          cpuMedian: lastCpu.length ? +quant(lastCpu, 0.5).toFixed(2) : null, cpuP95: lastCpu.length ? +quant(lastCpu, 0.95).toFixed(2) : null,
          calls: renderer.info.render.calls, triangles: renderer.info.render.triangles });
        await sleep(0);
      }
    }
    out.vehiclesInSight = vehicles.filter(function (r) { return r.visible; }).length;
    Object.keys(saved).forEach(function (k) { layers[k].visible = saved[k]; });
    setShadows(savedShadows);
    if (was) togglePlay();
    showBench(out); benchBusy = false;
    window.__bench = out;
    return out;
  }
  function showBench(o) {
    var h = '<div><b>Bench</b> ' + o.map + ', t=' + fmt(o.time) + ', ' + o.canvas + ', ' + o.frames + ' synced frames, ' + o.vehiclesInSight + ' vehicles in sight, shadow map ' + o.shadowMap + '</div>' +
      '<table><tr><th>view / layers</th><th>synced median ms</th><th>p95</th><th>GPU median ms</th><th>CPU median ms</th><th>calls</th><th>triangles</th></tr>';
    o.rows.forEach(function (r) { h += '<tr><td>' + r.view + ' / ' + r.layers + '</td><td>' + r.median + '</td><td>' + r.p95 + '</td><td>' + r.gpuMedian + '</td><td>' + r.cpuMedian + '</td><td>' + r.calls + '</td><td>' + r.triangles.toLocaleString('en') + '</td></tr>'; });
    $('bench').innerHTML = h + '</table>'; $('bench').style.display = 'block';
  }
  async function runPlayback(seconds, from) {
    t = from == null ? tBattle + 60 : from; if (!playing) togglePlay();
    intervals.length = 0; cpuTimes.length = 0;
    var start = performance.now();
    await sleep(seconds * 1000);
    var all = intervals.filter(function (x) { return x[0] >= start; }).map(function (x) { return x[1]; });
    var c = cpuTimes.filter(function (x) { return x[0] >= start; }).map(function (x) { return x[1]; });
    if (playing) togglePlay();
    var sum = all.reduce(function (a, b) { return a + b; }, 0);
    return { map: MAP, seconds: seconds, frames: all.length, fps: +(1000 * all.length / sum).toFixed(1), intervalMedian: +quant(all, 0.5).toFixed(2),
      intervalP95: +quant(all, 0.95).toFixed(2), renderCpuMedian: +quant(c, 0.5).toFixed(2), renderCpuP95: +quant(c, 0.95).toFixed(2),
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, canvas: renderer.domElement.width + 'x' + renderer.domElement.height };
  }
  // ------------------------------------------------------------------ cost readout (round 5, off by default): what the
  // current view costs, apart from the frame cap. GPU time by EXT_disjoint_timer_query_webgl2 (queries read back a few
  // frames later; a disjoint event drops them). 23.12: only frames that draw a change are timed, and the last second of
  // them stays shown while the scene is still
  var costOn = false, costQ = [], gpuHist = [], costCpu = [], benchBusy = false, lastCost = 0, shRedrawHist = [];
  function groundCost() {
    // bytes on the GPU of the current ground mode's own textures (estimate: compressed bytes as stored, RGBA x 4/3 with
    // generated mips) and the bytes of its data
    var k = groundKey, g, gpu = 0, data = 0;
    if (G5_MODES[k]) return g5State === 'built' ? { gpu: g5Info.gpuBytes, data: g5Info.bytesLoaded, file: MAP + '.ground5.js', load: g5Info.loadMs } : { gpu: 0, data: 0 };
    g = k === 'stratsketch' ? refGround() : mapData.terrain[k];
    if (!g) return { gpu: 0, data: 0 };
    if (g.bc1) g.bc1.forEach(function (l) { gpu += b64Bytes(l.bc1); data += b64Bytes(l.bc1); });
    else { var tex = groundTex[k], im = tex && tex.image; gpu = im && im.width ? Math.round(im.width * im.height * 4 * 4 / 3) : 0; data = b64Bytes(g.png || g.b64); }
    gpu += Math.round(256 * 256 * 4 * 4 / 3);  // the shared noise detail texture
    return { gpu: gpu, data: data, file: k === 'stratsketch' ? MAP + '.ref.js' : MAP + '.map.js (always loaded)' };
  }
  function costTick(now) {
    costQ = costQ.filter(function (q) {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!gl.getParameter(timerExt.GPU_DISJOINT_EXT)) gpuHist.push([lastChangeAt, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6]);
      gl.deleteQuery(q); return false;
    });
    [gpuHist, costCpu].forEach(function (h) { while (h.length && lastChangeAt - h[0][0] > 1000) h.shift(); });
    if (now - lastCost < 250) return;
    lastCost = now;
    var iv = intervals.filter(function (x) { return now - x[0] <= 1000; }).map(function (x) { return x[1]; });
    var cp = costCpu.map(function (x) { return x[1]; });
    var gp = gpuHist.map(function (x) { return x[1]; }), gc = groundCost(), mb = function (b) { return (b / 1048576).toFixed(2) + ' MB'; };
    $('c-int').textContent = quant(iv, 0.5).toFixed(1) + ' / ' + quant(iv, 0.95).toFixed(1) + ' ms';
    $('c-scene').textContent = now - lastChangeAt > 500 ? 'still, not drawn' : cp.length + ' pictures / s';
    $('c-rate').textContent = picRate + (autoRate ? ' (auto)' : '');
    $('c-cpu').textContent = cp.length ? quant(cp, 0.5).toFixed(2) + ' / ' + quant(cp, 0.95).toFixed(2) + ' ms' : '-';
    $('c-input').textContent = inputDelays.length ? quant(inputDelays, 0.5).toFixed(1) + ' / ' + quant(inputDelays, 0.95).toFixed(1) + ' ms (' + inputDelays.length + ')' : 'no input yet';
    $('c-gpu').textContent = !timerExt ? 'not available here' : (gp.length ? quant(gp, 0.5).toFixed(2) + ' / ' + quant(gp, 0.95).toFixed(2) + ' ms' : 'waiting');
    $('c-tris').textContent = renderer.info.render.triangles.toLocaleString('en') + ' / ' + renderer.info.render.calls;
    $('c-ground').textContent = mb(gc.gpu) + ' on GPU, ' + mb(gc.data) + ' data' + (gc.load != null ? ', load ' + gc.load + ' ms' : '');
    var rdN = CSM.redraws[0] + CSM.redraws[1] + CSM.redraws[2]; shRedrawHist.push([now, rdN]);
    while (shRedrawHist.length > 1 && now - shRedrawHist[0][0] > 1000) shRedrawHist.shift();
    $('c-shadow').textContent = shadowsOn ? mb(shadowBytes()) + ' (on' + (SH_Q[SHQ].csm ? ', 3 maps' : '') + '), ' + (rdN - shRedrawHist[0][1]) + ' full redraws / s' : 'off';
  }

  // THE READOUT'S RUNNING FIGURES (23.12, the user: all the time, not one fixed moment): while it is on in the game, a line of
  // game.log every 3 s (1.5 s with the automatic rate) with the game's own frames and what the view was (cost-run.js Live, the
  // mod's cost_run.py), and the game's frames a second in the readout, read back from the mod's file. The automatic rate
  // hears the same answers, without the lines while the readout is off. Not during the cost run; the mod ends it in a battle
  function vehiclesInSight() { return vehicles.filter(function (v) { return v.visible; }).length; }
  function costSend(msg) {
    if (host.canSend()) host.send('bullba_hits', { action: 'playbackReport', report: Object.assign({ kind: 'cost', map: battle && battle.meta.map, full: fullOn(), by: NEW_VIEW ? 'new' : 'old' }, msg) }).catch(function () {});
  }
  // the view as it is: the picture's pixels and the page's own, what was chosen, the camera in the game's axes (its look in
  // degrees: from north to the east, up), what was drawn. No distance where no orbit holds the camera
  function costView() {
    var c = renderer.domElement, r = renderer.info.render, p = camera.position, d = camera.getWorldDirection(new T.Vector3()), n1 = function (v) { return +v.toFixed(1); };
    return { w: c.width, h: c.height, pageW: window.innerWidth, pageH: window.innerHeight, picture: NEW_VIEW ? 100 : +$('sel-picture').value, rate: picRate, auto: !!autoRate,
      x: n1(p.x), y: n1(p.y), z: n1(-p.z), dist: fp || camHeld ? null : n1(cam.dist), yaw: n1(Math.atan2(d.x, -d.z) * 180 / Math.PI), pitch: n1(Math.asin(Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI),
      tris: r.triangles, calls: r.calls, vehicles: vehiclesInSight() };
  }
  var costLive = new BullbaCostRun.Live({ id: function () { return Date.now().toString(36); }, send: costSend, later: function (fn, ms) { setTimeout(fn, ms); }, facts: costView,
    read: function () {
      return loadData('data/cost-live.js', 'costLive').then(function (v) { [].forEach.call(document.head.querySelectorAll('script[src*="cost-live.js"]'), function (s) { s.remove(); }); return v; });
    },
    show: function (g, span, front) { $('c-game').textContent = g ? g.fps.toFixed(1) : '-'; if (span) rateHear(g, span, front); } });
  window.addEventListener('pagehide', function () { costLive.stop('the page closed'); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) costLive.stop('the page was hidden'); });

  // ------------------------------------------------------------------ the cost run (23.12, BACKLOG 244, the user: what does
  // each part really cost, in the game): Settings > Load > Measure. The phases, timers, figures and table are
  // web/playback/cost-run.js; here the scene is set for a phase and put back. Nothing goes through a control: the store
  // writes every control's value at any change event, so a run's "no shadows" must never stand in the checkbox - and a
  // control the player moves ends the run before its own handler runs
  var costRun = null, costMarks = [], costShade = 0, costInk = new T.Color();
  function costStand(way) {
    if (way === 'none') return;
    costShade = (costShade + 1) % 40;   // one step of a dark grey a frame: a new picture, no flicker
    var g = 40 + costShade;
    if (way !== 'clear') { costMarks.forEach(function (m) { m.style.background = 'rgb(' + g + ',' + g + ',' + g + ')'; }); return; }
    costRun.part('view');
    var a = renderer.getClearAlpha(); renderer.getClearColor(costInk);
    renderer.setRenderTarget(null); renderer.setClearColor(g * 0x10101, 1); renderer.clear(); renderer.setClearColor(costInk, a);
    costRun.part(null);
  }
  function costShow(words, table) {
    var box = $('cost-run'), head = document.createElement('div'), close = document.createElement('button');
    box.textContent = ''; box.hidden = false;
    head.className = 'cr-head'; head.appendChild(document.createTextNode(words));
    close.type = 'button'; close.textContent = '\u00d7'; close.setAttribute('aria-label', 'Close'); close.title = 'Close\nCloses the measurement\u2019s panel; a measurement still running stops.';
    close.onclick = function () { if (costRun) costRun.stop('closed'); box.hidden = true; brStack(); };
    head.appendChild(close); box.appendChild(head);
    if (table) {
      var tb = document.createElement('table'), tr = document.createElement('tr');
      table.head.forEach(function (h) { var th = document.createElement('th'); th.textContent = h[0]; th.title = h[1]; tr.appendChild(th); });
      tb.appendChild(tr);
      table.rows.forEach(function (r) { tr = document.createElement('tr'); r.forEach(function (c) { var td = document.createElement('td'); td.textContent = c; tr.appendChild(td); }); tb.appendChild(tr); });
      box.appendChild(tb);
      if (table.note) { var p = document.createElement('p'); p.textContent = table.note; box.appendChild(p); }
    }
    brStack();
  }
  function costMeasure() {
    if (costRun) { costRun.stop('stopped'); return; }
    if (!battle || benchBusy || sheetOn) return;
    if (shotView && shotView.active()) { costShow('Leave the shot view first, then measure.'); return; }
    var CR = BullbaCostRun, id = Date.now().toString(36), names = CR.PHASES, at = Math.max(0, Math.min(t, tEnd - CR.SPAN));
    var was = { t: t, playing: playing, speed: speed, follow: follow, cam: Object.assign({}, cam), goal: Object.assign({}, camGoal), ratio: renderer.getPixelRatio(), shadows: shadowsOn, layers: {} };
    Object.keys(layers).forEach(function (k) { was.layers[k] = layers[k].visible; });
    function scene(p) {
      p = p || {};
      if (shadowsOn !== (p.shadows !== false && was.shadows)) castShadows(p.shadows !== false && was.shadows);
      Object.keys(was.layers).forEach(function (k) { layers[k].visible = was.layers[k] && !(p.hide && p.hide.indexOf(k) >= 0); });
      var ratio = was.ratio * (p.scale || 1); if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      shadowDirty(); requestRender();
      // what changes while the scene stands: plain elements over the canvas, never a part of the canvas itself - the browser
      // is thought to take any drawing into a canvas as the whole of it changed. The half lies under the panels, as the scene
      costMarks.forEach(function (m) { m.remove(); });
      costMarks = CR.areas(p.way, window.innerWidth, window.innerHeight).map(function (a) {
        var m = document.createElement('div'); m.className = 'cost-mark';
        ['left', 'top', 'width', 'height'].forEach(function (k, i) { m.style[k] = a[i] + 'px'; });
        (p.way === 'half' ? $('view') : document.body).appendChild(m);
        return m;
      });
    }
    function moment(time, rate, play) {
      t = time; speed = rate; if (playing !== play) togglePlay();
      if (follow !== was.follow) setFollow(was.follow);
      Object.assign(cam, was.cam); Object.assign(camGoal, was.goal);
    }
    function send(msg) { costSend(Object.assign({ run: id }, msg)); }
    // the game's own frames: the mod's file of this run (cost_run.py); it cannot call into the page (notify_page)
    function games() {
      if (!host.canSend()) return Promise.resolve(null);
      return waitFor(function () { return null; }, function () {
        return loadData('data/cost-run.js', 'costRun').then(function (v) { if (!v || v.run !== id) throw new Error('not written yet'); return v.games; });
      }, 10000).then(function (list) { var o = {}; list.forEach(function (g) { if (g[1]) o[g[0]] = g[1]; }); return o; }, function () { return null; });
    }
    var size = renderer.domElement.width + 'x' + renderer.domElement.height, run = costRun = new CR.Run({ gl: gl, ext: timerExt, clock: function () { return performance.now(); }, later: function (fn, ms) { setTimeout(fn, ms); },
      apply: scene, rewind: function () { moment(at, 1, tEnd > 0); }, restore: function () { scene(null); moment(was.t, was.speed, was.playing); }, send: send,
      facts: function () { var c = renderer.domElement, r = renderer.info.render; return { w: c.width, h: c.height, tris: r.triangles, calls: r.calls, vehicles: vehiclesInSight() }; },
      show: function (i, p) { costShow('Measuring ' + (i + 1) + ' of ' + names.length + ': ' + p.name); },
      done: function (rows, why) {
        costRun = null; $('cost-measure').textContent = 'Measure';
        if (!rows) { $('cost-run').hidden = true; brStack(); if (/^error/.test(why)) costShow('The measurement stopped: ' + why); return; }
        costShow('Reading the game\u2019s own frames...');
        games().then(function (g) { if (!costRun) costShow('Measured at ' + size + ', ' + CR.viewWords(fullOn(), NEW_VIEW) + (picRate < 60 ? ', every picture drawn (60 a second)' : '') + (host.canSend() && !g ? ' \u00b7 the game\u2019s own frames did not come' : ''), CR.table(rows, g)); });
      } });
    $('cost-measure').textContent = 'Stop';
    try { run.start(); } catch (e) { run.stop('error: ' + e.message); throw e; }
  }
  function costStop(why) { if (costRun) costRun.stop(why); }
  $('cost-measure').onclick = costMeasure;
  ['input', 'change'].forEach(function (n) { document.addEventListener(n, function () { costStop('a control was used'); }, true); });
  window.addEventListener('resize', function () { costStop('the window changed its size'); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) costStop('the page was hidden'); });
  window.addEventListener('pagehide', function () { costStop('the page closed'); });
  window.addEventListener('keydown', function (e) { if (costRun && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); costStop('stopped'); } }, true);

  // ------------------------------------------------------------------ ground bench (round 5): every ground mode x
  // shadows on / off at the close, mid and top views (the views of the round-5 screenshots), synced frames
  var GROUND_KEYS = ['g5full', 'g5global', 'g5layers', 'groundLayers', 'groundLayersRaw', 'ground', 'minimap', 'stratsketch'];
  function views5() {
    var P = MAP === 'prohorovka', at = tBattle + 120;
    return {
      close: function () { t = at; setFollow(vehicles.filter(function (r) { return r.v.own; })[0] || vehicles[0]); cam.yaw = 2.4; cam.pitch = 0.08; cam.dist = 12; camSnap(); },
      mid: function () { t = at; setFollow(null); cam.tx = 0; cam.tz = 0; cam.ty = heightAt(0, 0) + 1; cam.yaw = 0.6; cam.pitch = 0.55; cam.dist = 260; camSnap(); },
      closeTilted: function () { t = at; setFollow(null); var x = P ? 90 : 0, z = P ? -150 : 0; cam.tx = x; cam.tz = z; cam.ty = heightAt(x, z) + 1; cam.yaw = 1.57; cam.pitch = 1.0; cam.dist = 8; camSnap(); },
      top: function () { t = at; setFollow(null); cam.tx = 0; cam.tz = 0; cam.ty = heightAt(0, 0) + 1; cam.yaw = 0; cam.pitch = 1.55; cam.dist = P ? 1250 : 1000; camSnap(); }
    };
  }
  async function runGroundBench(frames, keys, viewNames) {
    frames = frames || 60; benchBusy = true;
    var was = playing; if (playing) togglePlay();
    var savedGround = groundKey, savedShadows = shadowsOn, vs = views5();
    keys = (keys || GROUND_KEYS).filter(function (k) { return k !== 'stratsketch' || store['ref:' + MAP]; });
    var out = { map: MAP, frames: frames, canvas: renderer.domElement.width + 'x' + renderer.domElement.height, gpu: gpuName(), ua: navigator.userAgent,
      timer: !!timerExt, shadowMap: sun.shadow.mapSize.x, relief: $('sel-relief').value, rows: [] };
    for (var vi = 0, vn = viewNames || ['close', 'mid', 'top']; vi < vn.length; vi++) {
      vs[vn[vi]]();
      for (var ki = 0; ki < keys.length; ki++) {
        await setGround(keys[ki]);
        for (var s = 0; s < 2; s++) {
          setShadows(s === 0); step(t); shadowHalf = 0; placeSun();
          for (var w = 0; w < 5; w++) syncedFrame();
          var ts = []; for (var f = 0; f < frames; f++) ts.push(syncedFrame());
          var gt = await gpuTimes(Math.min(frames, 60)), gc = groundCost();
          out.rows.push({ view: vn[vi], ground: keys[ki], shadows: s === 0, median: +quant(ts, 0.5).toFixed(2), p95: +quant(ts, 0.95).toFixed(2),
            gpuMedian: gt.length ? +quant(gt, 0.5).toFixed(3) : null, gpuP95: gt.length ? +quant(gt, 0.95).toFixed(3) : null,
            cpuMedian: lastCpu.length ? +quant(lastCpu, 0.5).toFixed(2) : null, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls,
            groundGpuBytes: gc.gpu, groundDataBytes: gc.data, groundLoadMs: gc.load == null ? null : gc.load });
          await sleep(0);
        }
      }
    }
    await setGround(savedGround); setShadows(savedShadows);
    if (was) togglePlay();
    benchBusy = false;
    var h = '<div><b>Ground bench</b> ' + out.map + ', ' + out.canvas + ', ' + frames + ' synced frames per row, ' + out.gpu + '</div><table><tr><th>view / ground / shadows</th><th>synced median</th><th>p95</th><th>GPU median</th><th>GPU p95</th><th>triangles</th><th>ground GPU MB</th></tr>';
    out.rows.forEach(function (r) { h += '<tr><td>' + r.view + ' / ' + r.ground + ' / ' + (r.shadows ? 'on' : 'off') + '</td><td>' + r.median + '</td><td>' + r.p95 + '</td><td>' + r.gpuMedian + '</td><td>' + r.gpuP95 + '</td><td>' + r.triangles.toLocaleString('en') + '</td><td>' + (r.groundGpuBytes / 1048576).toFixed(2) + '</td></tr>'; });
    $('bench').innerHTML = h + '</table>'; $('bench').style.display = 'block';
    window.__gbench = out;
    return out;
  }
  // shadow bench (round 5b): GPU time per frame at the mid and top views, shadows off / round 5 / soft / sharp, the
  // shadow map re-rendered every frame (as while playing or moving the camera) or not (a still view)
  async function runShadowBench(frames, viewNames) {
    frames = frames || 60; benchBusy = true;
    var was = playing; if (playing) togglePlay();
    var savedQ = SHQ, savedOn = shadowsOn, vs = views5();
    var out = { map: MAP, frames: frames, canvas: renderer.domElement.width + 'x' + renderer.domElement.height, gpu: gpuName(), timer: !!timerExt, ground: groundKey, rows: [] };
    // round 5c: 'playing' = the battle time advances 1/60 s per frame and step() runs (each mode's own redraw policy);
    // 'every frame' = every shadow map redrawn every frame (the camera moving)
    var confs = [['off', 'soft', false, 0], ['soft 5b (one 2048 map), still', 'soft5b', true, 0], ['soft 5b, playing', 'soft5b', true, 2],
      ['soft (3 cascades), still', 'soft', true, 0], ['soft (3 cascades), playing', 'soft', true, 2], ['soft (3 cascades), camera orbiting 0.6 deg/frame', 'soft', true, 3], ['soft (3 cascades), all maps redrawn every frame', 'soft', true, 1],
      ['soft 5b, camera orbiting', 'soft5b', true, 3],
      ['sharp, still', 'sharp', true, 0], ['sharp, playing', 'sharp', true, 2]];
    var vn = viewNames || ['mid', 'top'];
    for (var vi = 0; vi < vn.length; vi++) {
      for (var ci = 0; ci < confs.length; ci++) {
        var cf = confs[ci]; vs[vn[vi]](); setShadowQuality(cf[1]); setShadows(cf[2]);
        step(t); shadowsRedrawAll(); syncedFrame();
        for (var w = 0; w < 5; w++) { step(t); syncedFrame(); }
        var mode = cf[3], t0b = t, y0b = cam.yaw, pre = function () { if (mode === 3) { cam.yaw += 0.01; camSnap(['yaw']); step(t); } else if (mode === 2) { t += 1 / 60; step(t); } else if (mode === 1) { shadowsRedrawAll(); step(t); } else step(t); };
        var r0 = CSM.redraws.slice();
        var gt = await gpuTimes(frames, pre); t = t0b; cam.yaw = y0b; camSnap(['yaw']);
        out.rows.push({ view: vn[vi], shadows: cf[0], gpuMedian: gt.length ? +quant(gt, 0.5).toFixed(3) : null, gpuP95: gt.length ? +quant(gt, 0.95).toFixed(3) : null,
          cpuMedian: lastCpu.length ? +quant(lastCpu, 0.5).toFixed(2) : null, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
          shadowMapMB: cf[2] ? +(shadowBytes() / 1048576).toFixed(1) : 0, boxSide: SH_Q[SHQ].csm ? CSM.info.map(function (c) { return c.side; }).join('/') : +(sun.shadow.camera.right - sun.shadow.camera.left).toFixed(1),
          cascadeRedraws: CSM.redraws.map(function (n, k) { return n - r0[k]; }).join('/') });
        await sleep(0);
      }
    }
    setShadowQuality(savedQ); setShadows(savedOn);
    if (was) togglePlay();
    benchBusy = false;
    var h = '<div><b>Shadow bench</b> ' + out.map + ', ' + out.canvas + ', ' + frames + ' frames per row, ' + out.gpu + '</div><table><tr><th>view / shadows</th><th>GPU median</th><th>GPU p95</th><th>shadow map MB</th><th>box m</th></tr>';
    out.rows.forEach(function (r) { h += '<tr><td>' + r.view + ' / ' + r.shadows + '</td><td>' + r.gpuMedian + '</td><td>' + r.gpuP95 + '</td><td>' + r.shadowMapMB + '</td><td>' + r.boxSide + '</td></tr>'; });
    $('bench').innerHTML = h + '</table>'; $('bench').style.display = 'block';
    return out;
  }
  // colour bytes of the shadow maps in use (each also has a depth buffer of the same size, not counted)
  function shadowBytes() { var o = SH_Q[SHQ], n = 0; csmSuns.forEach(function (l, k) { if (k === 0 || o.csm) n += l.shadow.mapSize.x * l.shadow.mapSize.y * 4; if (o.csm && csmCache[k]) n += csmCache[k].width * csmCache[k].height * 4; }); return n; }  // + the cascades' static copies
  // round 5c: how much of the ground in view the shadow maps cover - a grid of 32 x 18 screen rays marched to the
  // terrain, each hit tested against the boxes (inside by more than 4 % of a box: where the edge fade does not reach)
  function shadowCoverage() {
    camera.updateMatrixWorld(); var hits = 0, inside = 0, dir = new T.Vector3(), p = new T.Vector3(), q = new T.Vector3();
    var o = SH_Q[SHQ], cams = o.csm ? csmSuns.map(function (l) { return l.shadow.camera; }) : [sun.shadow.camera];
    var V = new T.Matrix4().copy(o.r5b || o.oldBox ? sun.shadow.camera.matrixWorldInverse : shCam.matrixWorldInverse);
    if (o.oldBox) { sun.shadow.camera.position.copy(sun.position); sun.shadow.camera.lookAt(sun.target.position); sun.shadow.camera.updateMatrixWorld(); V.copy(sun.shadow.camera.matrixWorldInverse); }
    if (o.r5b) V.copy(shCam.matrixWorldInverse);
    for (var j = 0; j < 18; j++) for (var i = 0; i < 32; i++) {
      dir.set((i + 0.5) / 16 - 1, (j + 0.5) / 9 - 1, 1).unproject(camera).sub(camera.position).normalize();
      var s = 0.5, hit = false;
      while (s < 3000) { p.copy(camera.position).addScaledVector(dir, s); if (p.y < heightAt(p.x, -p.z)) { hit = true; break; } s += 0.25 + s * 0.01; }
      if (!hit) continue;
      var ax = -p.z, bx = mapData.box; if (p.x < bx[0] || p.x > bx[2] || ax < bx[1] || ax > bx[3]) continue;
      if (o.csm && (CSM.fade[0] < 1e5) && fT1.set(0, 0, -1).transformDirection(camera.matrixWorld).dot(q.copy(p).sub(camera.position)) > CSM.fade[0]) continue;
      hits++; q.copy(p).applyMatrix4(V);
      if (cams.some(function (c) { var mx = (c.right - c.left) * 0.04, my = (c.top - c.bottom) * 0.04; return q.x > c.left + mx && q.x < c.right - mx && q.y > c.bottom + my && q.y < c.top - my; })) inside++;
    }
    return { groundRays: hits, covered: hits ? +(inside / hits).toFixed(3) : null };
  }
  function shadowInfo() {
    var o = SH_Q[SHQ];
    return { mode: SHQ, camTargetY: +cam.ty.toFixed(1), groundUnderTarget: +heightAt(cam.tx, cam.tz).toFixed(1), coverage: shadowCoverage(),
      cascades: o.csm ? CSM.info : null, depth: CSM.depth, fade: CSM.fade, box: o.csm ? null : +(sun.shadow.camera.right - sun.shadow.camera.left).toFixed(1), redraws: CSM.redraws.slice() };
  }
  // round 5e: does each cascade's map hold the vehicles? Per visible vehicle and cascade, the packed depth of the map
  // and of the static cache at the texel above the vehicle's centre (1.5 m up): unequal = the vehicle is drawn in
  function vehicleShadowInfo(progs) {
    var o = SH_Q[SHQ], px4 = new Uint8Array(4), out = [];
    if (progs) return renderer.info.programs.map(function (p) {
      var sh = gl.getAttachedShaders(p.program), fs = sh.map(function (s) { return gl.getShaderSource(s); }).join('\n');
      var m = /#define NUM_DIR_LIGHT_SHADOWS (\d+)/.exec(fs);
      return { name: p.name, users: p.usedTimes, dirShadows: m ? +m[1] : null, csm: fs.indexOf('directLight.color *= csmShadow') >= 0, receive: fs.indexOf('USE_SHADOWMAP') >= 0 };
    });
    function depthAt(rt, ix, iy) { renderer.readRenderTargetPixels(rt, ix, iy, 1, 1, px4); return px4[3] / 255 + px4[2] / 65280 + px4[1] / 16711680 + px4[0] / 4278190080; }  // three's RGBA packing: alpha the coarsest
    vehicles.forEach(function (r, i) {
      if (!r.visible || !r.group.visible) return;
      var row = { i: i, role: r.role, cascades: [] };
      for (var c = 0; c < (o.csm ? 3 : 1); c++) {
        var L = csmSuns[c], m = L.shadow.map; if (!m) { row.cascades.push(null); continue; }
        var p = r.group.getWorldPosition(new T.Vector3()); p.y += 1.5; p.project(L.shadow.camera);  // the root mirrors z: world, not group position
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) { row.cascades.push('outside'); continue; }
        var ix = Math.floor((p.x + 1) / 2 * m.width), iy = Math.floor((p.y + 1) / 2 * m.height);
        var dm = depthAt(m, ix, iy), dc = o.csm && csmCache[c] ? depthAt(csmCache[c], ix, iy) : null;
        row.cascades.push({ map: +dm.toFixed(5), cache: dc == null ? null : +dc.toFixed(5), vehicleIn: dc == null ? null : Math.abs(dm - dc) > 1e-4 });
        if (c === 0 && r.role === 'own') {  // ground points along the shadow's direction: map depth vs the receiver's own depth
          row.walk = [];
          var g = r.group.getWorldPosition(new T.Vector3()), dir = SUN_DIR.clone().setY(0).normalize().negate();
          for (var s = 0; s <= 8; s += 1) {
            var w = g.clone().addScaledVector(dir, s); w.y = heightAt(w.x, -w.z) + 0.05;
            var q = w.clone().project(L.shadow.camera), jx = Math.floor((q.x + 1) / 2 * m.width), jy = Math.floor((q.y + 1) / 2 * m.height);
            row.walk.push([s, +((q.z + 1) / 2).toFixed(5), +depthAt(m, jx, jy).toFixed(5)]);
          }
        }
      }
      out.push(row);
    });
    return out;
  }
  function gpuName() {
    var ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }

  // ------------------------------------------------------------------ the map built in the page
  // ../mapraw/<arena>/ + ../mapraw/res/ (the mod's map_raw.py: the game's own files, copied) -> mapbuild.js + mapbuild9.js
  // in a blob worker -> IndexedDB (mapbuild-page.js): terrain, global colour map, light map, water, sun, mode objects,
  // object visual models and atlas, collision records, plants, destruction lookup.
  var jsBuild = null;
  // settled when the opened battle is on screen (just before its record is made): the map store publishes only then
  var battleShown, battleOnScreen = new Promise(function (ok) { battleShown = ok; });
  // where this page's maps come from, for MapBuildPage.obtain and .prepared alike
  function mapSource(client) {
    return { rawRoot: BASE + 'mapraw/', builderBase: PAGE_BASE + 'playback/', client: client || null, ask: host.canSend() ? askMap : null,
      reader: !host.canSend() && GAMEV ? GAMEV.reader : null,   // 17.12: outside the game the map's files through the game folder
      maxTexture: renderer.capabilities.maxTextureSize,   // 23.11: the objects' atlas fits this renderer (mapbuild9.js fitAtlas)
      extent: settingStore.peek($('sel-extent')) === 'chunks' ? 'chunks' : null };   // 29.11 (BACKLOG 148): Settings > outside's extent
  }
  function jsMap(b) {
    var arena = b.meta.map, gameplay = b.meta.gameplay;
    // an opened map's client: the installed one as a battle's record names it (installedClient), so a map built before -
    // by a replay or from the list - opens without asking the mod
    var client = FILE && FILE.record && FILE.record.client || (MAPV && installedClient());
    return MapBuildPage.obtain(Object.assign(mapSource(client), { arena: arena, gameplay: gameplay, minimapFit: !!MapBuild.MINIMAP_RENDERED[arena],
      shown: battleOnScreen,
      progress: function (text) { $('msg').textContent = text; } })).then(function (r) {
      var A = r.arena, M = r.map;
      var t = Object.assign({}, A.terrain, { holes: M.holes || null, decals: M.decals || null, groundGlobal: { x0: A.glob.x0, z0: A.glob.z0, px: A.glob.px, pz: A.glob.pz, w: A.glob.w, h: A.glob.h, bc1: A.glob.bc1 }, groundDefault: 'groundGlobal' });
      store['map:' + MAP] = { key: MAP, title: b.meta.mapTitle || arena.replace(/^\d+_/, '').replace(/_/g, ' '), arena: A.arenaBox, box: A.box, gameplay: gameplay,
        visibilityBit: M.visibilityBit, terrain: t, objects: M.objects, visual: M.visual, atlas: M.atlas, visualStats: M.visualStats, trees: M.trees,
        water: A.water, mode: M.mode, sun: A.sun, lookup: M.lookup, sky: A.sky || null, far: A.far || null, backdrop: M.backdrop || null, farFlora: M.farFlora || null, extent: A.extent || 'border', fog: A.fog || null };
      store['ground5:' + MAP] = { key: MAP, glob: Object.assign({}, A.glob, { fit: M.globFit || null }), jsOnly: true };
      if (M.light) store['light5c:' + MAP] = Object.assign({ key: MAP }, M.light);
      // destruction: the mod keeps it raw (playback.py), the map's lookup resolves it (the trial's build_destruction)
      // 28.11 (BACKLOG 132): and the objects only a shell's explosion list names (no update of theirs reached the recording
      // client) - shot-context.js shotObjects finds them, the map's lookup and each record's destructible kind resolve them
      var SO = BullbaShotsPanel.objectsOf(b), objs = M.objects || [];
      var d = MapBuild.destruction(b.destroyed || [], M.lookup, b.scenario || [], {
        explosions: SO.explosions.filter(function (e) { return e.item < 0; }).map(function (e) { return [e.t, e.chunk, e.low, e.kind]; }),
        kindOf: function (ri) { return objs[ri] ? objs[ri].destructible : null; } });
      b.destruction = d.events; b.destructionStats = d.stats; destrByItem = d.byItem || [];
      jsBuild = r.info;
    });
  }

  // ------------------------------------------------------------------ the battle's vehicles from the product's own files
  // data/vehicles/<type>.js and data/models/<key>.js (the exporter's; contract: docs/contract-vehicles.md): each part's
  // collision model in its rest transform, in three meshes - the hull's (chassis, hull, wheels, an outer track pair, a
  // hull prefab), the turret's and the gun's (each with the prefabs they carry) about their pivots. WHICH parts and on
  // WHAT body are Bullba Hits' own rules (28.11.2026, the Ares 90 C drawn without its outer track pair since 1.11):
  // local-data.js partBody (every listed part with a place; a wheel's procedural body) and viewer.js carrierOf; only the
  // merging into three light meshes is this page's. A vehicle without a file is drawn as a box.
  function turretGun(cd) {
    if (!cd) return null;
    var s = atob(cd), p = (s.charCodeAt(0) & 2 ? 3 : 2) + 8;
    if (s.length < p + 4) return null;
    return [s.charCodeAt(p) | s.charCodeAt(p + 1) << 8, s.charCodeAt(p + 2) | s.charCodeAt(p + 3) << 8];
  }
  function vehicleModel(veh, docs) {
    // THE GUN'S PITCH RANGE the packed pitch is decoded over (29.11, D-132): the gun's ABSOLUTE limits, as the client
    // (Vehicle.set_gunAnglesPacked -> decodeGunAngles(packed, gun.pitchLimits['absolute'])) and replay_scene.py decode it -
    // the vehicle file's gunPitchLimits.absolute (or pitchLimits). Until 1.40 the min / max over the per-yaw tables, which
    // for Ares 90 C and Foch B are not those limits (up to 1.1 deg of drawn gun pitch, aim-circles-other-vehicles-2026-11-12.md
    // round 3); the tables stay the fallback for a file without the limits, -0.2 / 0.1 rad for one without either.
    function gunPitchRange(veh) {
      var L = veh.gunPitchLimits || {}, abs = Array.isArray(L.absolute) ? L.absolute : veh.pitchLimits;
      if (Array.isArray(abs) && abs.length === 2 && abs.every(Number.isFinite) && abs[0] < abs[1]) return [abs[0], abs[1]];
      var samples = L.samples || [];
      if (!samples.length) return [-0.2, 0.1];
      return [Math.min.apply(null, samples.map(function (s) { return s[1]; })), Math.max.apply(null, samples.map(function (s) { return s[2]; }))];
    }
    var parts = {}, wheels = [], carry = { 1: [], 2: [], 3: [] }, body = window.ArmorInspectorData.partBody, carrierOf = window.ArmorViewer.carrierOf;
    veh.parts.forEach(function (p) {
      var b = body(p), m = b && (b.wheel || docs[b.modelKey]); if (!m) return;
      parts[p.name] = [p.transform, m];
      if (p.id < 0) wheels.push(p.name);
      if (p.id !== 2 && p.id !== 3) carry[carrierOf(p)].push(p.name);
    });
    ['chassis', 'hull', 'turret', 'gun'].forEach(function (n) { if (!parts[n]) throw new Error('part ' + n + ' missing'); });
    var tt = parts.turret[0], gt = parts.gun[0];
    // round 13: gv - each vertex's entry in gt; gt - one [part id, outer layer] per collision group; outer as Hits'
    // viewer.externalLayer: the chassis (tracks), wheels, an outer track pair, or armour with vehicleDamageFactor ~0
    // (a spaced screen) - for the Hits look (hitsGeometry)
    var pinfo = {};
    veh.parts.forEach(function (p) { pinfo[p.name] = [p.wheel ? -1 : (p.id == null ? -1 : p.id), p.armor || {}]; });
    function geo(names, off) {
      var vs = [], ids = [], gv = [], gt = [];
      names.forEach(function (n) {
        var tr = parts[n][0], pid = pinfo[n][0], armor = pinfo[n][1];
        parts[n][1].groups.forEach(function (g) {
          var a = armor[g.material] || {}, vdf = a.vehicleDamageFactor;
          gt.push([pid, pid <= 0 || pid >= 4 || (typeof vdf === 'number' && vdf <= 1e-5) ? 1 : 0]);
          for (var q = 0; q < g.vertices.length; q++) gv.push(gt.length - 1);
          var base = vs.length / 3;
          g.vertices.forEach(function (v) {
            vs.push(tr[0] * v[0] + tr[4] * v[1] + tr[8] * v[2] + tr[12] - off[0], tr[1] * v[0] + tr[5] * v[1] + tr[9] * v[2] + tr[13] - off[1],
              tr[2] * v[0] + tr[6] * v[1] + tr[10] * v[2] + tr[14] - off[2]);
          });
          g.indices.forEach(function (i) { ids.push(base + i); });
        });
      });
      var big = vs.length / 3 >= 65536;
      return { v: new Float32Array(vs), i: big ? new Uint32Array(ids) : new Uint16Array(ids), i32: big, nt: ids.length / 3, gv: new Uint16Array(gv), gt: gt };
    }
    var gun = geo(['gun'].concat(carry[3]), gt.slice(12, 15)), barrel = carry[3].length ? geo(['gun'], gt.slice(12, 15)) : gun, gl0 = 0;
    for (var q = 2; q < barrel.v.length; q += 3) if (barrel.v[q] > gl0) gl0 = barrel.v[q];  // the barrel's own length, not a prefab's
    // tile: what Bullba Hits' vehicle tile shows (web/hit-rows.js) - the team lists and the shots panel (BACKLOG 109)
    return { model: true, name: veh.name, cls: veh['class'], tile: { name: veh.name, level: veh.level, 'class': veh['class'], role: veh.role, nation: veh.nation, type: veh.type }, turretAt: tt.slice(12, 15), gunAt: [gt[12] - tt[12], gt[13] - tt[13], gt[14] - tt[14]],
      pitch: gunPitchRange(veh), wheels: wheels.length, gunLength: gl0, shotOffsets: veh.aim && Array.isArray(veh.aim.shotOffsets) ? veh.aim.shotOffsets : null, turretGun: turretGun(veh.compactDescriptor),
      // 20.11 (the shot view, shot-view.js partTransforms): each part's rest transform by its id; 28.11 (shot-view.js
      // modelMatch) the collision model drawn for it by its identity (local-data.js modelIdentity), not its file's name
      rest: veh.parts.reduce(function (o, p) { if (p.id != null && p.transform) o[p.id] = { transform: p.transform, model: window.ArmorInspectorData.modelIdentity(p.modelKey ? docs[p.modelKey] : null) }; return o; }, {}),
      hull: geo(carry[1], [0, 0, 0]), turret: geo(['turret'].concat(carry[2]), tt.slice(12, 15)), gun: gun };
  }
  // files (the battle file's vehicleFiles, 19.11): {hits: [ids of data/vehicles], viewer: [ids of data/playback/vehicles -
  // the mod's vehicles from the client's XML]}; a type in neither is not read (a missing file is a console error) but
  // marked `missing`, for the mod to make (vehiclesFor). Without it (an older battle file) data/vehicles is tried.
  function loadVehicles(b, raw, files) {
    // raw (optional): each type's files as read, {veh, models} - the battle worker places the hit points with them
    var out = {}, types = {}, reads = {};
    function readOnce(src,key) {
      var token=src+'|'+key;
      if(!reads[token])reads[token]=loadData(src,key);
      return reads[token];
    }
    var hits = files && files.hits ? new Set(files.hits) : null, viewer = new Set((files && files.viewer) || []);
    b.vehicles.forEach(function (v) { PlaybackBattle.lives(v).forEach(function(c){types[c.key||c.type]=c;}); });
    return Promise.all(Object.keys(types).map(function (typ) {
      var config=types[typ], id=config.type.replace(':','-'), variant=config.key;
      var src = variant&&viewer.has(variant) ? 'data/playback/vehicles/' : !hits || hits.has(id) ? 'data/vehicles/' : viewer.has(id) ? 'data/playback/vehicles/' : null;
      if(variant&&viewer.has(variant))id=variant;
      if (!src) { out[typ] = { model: false, missing: true, reason: 'no vehicle file' }; return null; }
      return readOnce(src + id + '.js', 'vehicle:' + id).then(function (veh) {
        if(config.compDescr&&veh.compactDescriptor!==config.compDescr){out[typ]={model:false,missing:true,reason:'recorded variant not prepared'};return;}
        var keys = {}; veh.parts.forEach(function (p) { if (p.modelKey) keys[p.modelKey] = true; });
        return Promise.all(Object.keys(keys).map(function (k) { return readOnce('data/models/' + k + '.js', 'model:' + k); })).then(function (docs) {
          var byKey = {}; Object.keys(keys).forEach(function (k, i) { byKey[k] = docs[i]; });
          if (raw) raw[typ] = { veh: veh, models: byKey };
          out[typ] = vehicleModel(veh, byKey);
        });
      }).catch(function (e) { out[typ] = { model: false, reason: String(e && e.message || e) }; });
    })).then(function () { return out; });
  }
  // The battle's vehicles with no file (a replay of another player, 19.11): the mod makes them ('playbackVehicles', with
  // the compact descriptor the battle's stream carries - the exporter's own route, else the client's XML) and says so
  // with the files there now; meanwhile the message line says it. Outside the game, or no word in VEHICLES_MS: boxes.
  // 23.11 (outputs/vehicle-prepare-2026-11-23.md: every full-screen switch asked the mod again for variants it had made): the
  // current listing is the battle's variants file data/playback/variants-<battle>.js (the mod rewrites it after each of its
  // vehicle jobs), joined with the battle file's own listing (made once with the battle file; the only one of an older
  // battle). A variant the mod could not make is listed there with its reason (`failed`): a box at once, not asked again. A
  // configuration with no recorded descriptor is never asked for: the mod cannot make it, so the wait would never end.
  var VEHICLES_MS = 120000;
  function vehiclesFor(b, raw) {
    var base = FILE && FILE.vehicleFiles;
    function join(v) {
      var f = v && v.files; if (!f) return base;
      function both(a, c) { return a || c ? Array.from(new Set((a || []).concat(c || []))) : null; }
      return { hits: base && base.hits || f.hits ? both(base && base.hits, f.hits) : null, viewer: both(base && base.viewer, f.viewer) || [], failed: v.failed || {} };
    }
    return loadData('data/playback/variants-' + BID + '.js', 'playback-variants:' + BID).then(join, function () { return base; }).then(function (files) {
    var failed = (files && files.failed) || {};
    return loadVehicles(b, raw, files).then(function (m) {
      var configOf = {};
      b.vehicles.forEach(function (v) { PlaybackBattle.lives(v).forEach(function (c) { configOf[c.key || c.type] = c; }); });
      var missing = Object.keys(m).filter(function (t) {
        if (!m[t].missing) return false;
        if (failed[t]) { m[t].reason = 'the game could not make it: ' + failed[t]; return false; }
        if (!configOf[t] || !configOf[t].compDescr) { m[t].reason = 'no recorded descriptor'; return false; }
        return true;
      });
      if (!host.canSend()) return outsideVehicles(raw, m, configOf);   // 17.12 (J2): the game files instead of the mod
      if (!missing.length) return m;
      $('msg').textContent = 'Preparing the models of ' + missing.length + ' vehicle' + (missing.length > 1 ? 's' : '') + '...';
      var rows = missing.map(function (t) { return { type: configOf[t].type, descr: configOf[t].compDescr }; });
      // the wait ends when every asked variant is listed as made or as not made (the mod's word, or its variants file)
      function settled(v) { return v && v.files && !missing.some(function (k) { return !(v.files.viewer || []).includes(k) && !(v.failed || {})[k]; }); }
      var w = waitFor(function (n) { return n.kind === 'vehicles' && n.id === BID ? { value: join({ files: n.files || files, failed: n.failed }) } : null; },
        function () { return loadData('data/playback/variants-'+BID+'.js','playback-variants:'+BID).then(function(v){if(!settled(v))throw new Error('waiting for variants');return join(v);}); }, VEHICLES_MS);
      host.send('bullba_hits', { action: 'playbackVehicles', battleId: BID, vehicles: rows }).catch(function (e) { console.warn('Bullba Hits playbackVehicles failed: ' + e.message); });
      return w.then(function (f) { return loadVehicles(b, raw, f).then(function (m2) {
        Object.keys(m2).forEach(function (t) { if (m2[t].missing && (f.failed || {})[t]) m2[t].reason = 'the game could not make it: ' + f.failed[t]; });
        return m2; }); }, function () { return m; });
    });
    });
  }

  // 17.12.2026 (BACKLOG 111 / 131 part J2): outside the game a vehicle the mod never prepared - or prepared under another
  // client than the replay's or the installed one - is read from the game folder (web/playback/vehicle-files.js over
  // part E's BattleVehicles, in a worker, kept in IndexedDB). What IndexedDB holds is drawn at once; the rest is drawn as
  // a box (or from the older prepared file) and replaced in the scene as each is read (lateVehicles), so the battle is
  // shown without waiting for them. A prepared file current for the replay's or the installed client stays first.
  var lateVehicles = null;
  function outsideVehicles(raw, m, configOf) {
    if (!GAMEV || !window.BullbaPlaybackVehicles || !window.BullbaGameFolder) return m;
    raw = raw || {};
    var installed = clientVersion(GAMEV.client), replayClient = FILE && FILE.defsVersion || null, wants = [];
    Object.keys(m).forEach(function (k) {
      var c = configOf[k], veh = raw[k] && raw[k].veh;
      if (!c || !c.compDescr) return;
      if (m[k].model && veh && [installed, replayClient].indexOf(clientVersion(veh.clientVersion)) >= 0) return;
      wants.push({ key: k, compact: c.compDescr });
    });
    if (!wants.length) return m;
    var job = BullbaPlaybackVehicles.obtain(GAMEV.reader.tagged('vehicles'), wants, { client: GAMEV.client });
    function take(k, doc) {
      var md; try { md = vehicleModel(doc.veh, doc.models); } catch (e) { console.warn('Bullba Replays: vehicle ' + k + ' from the game files: ' + e.message); return null; }
      md.from = 'game files';
      raw[k] = { veh: doc.veh, models: doc.models };   // the hits are placed on it too (effects) when it is here in time
      return md;
    }
    return job.cached.then(function (got) {
      Object.keys(got).forEach(function (k) { var md = take(k, got[k]); if (md) m[k] = md; });
      // 18.12 (the opening's record): the vehicles drawn at once from IndexedDB, those read after the opening (late)
      var late = wants.filter(function (w) { return !got[w.key]; }).length;
      openStages.vehicles = { wanted: wants.length, stored: wants.length - late, late: late };
      if (late) {
        var lateStart = performance.now();
        job.later(function (k, doc, err) {
          if (got[k]) return;
          if (!doc) { if (m[k] && !m[k].model) m[k].reason = 'not in the game files: ' + err; return; }
          var md = take(k, doc); if (!md) return;
          m[k] = md;
          if (lateVehicles) lateVehicles(k, md);
        }).then(function () { openStages.vehicles.lateMs = performance.now() - lateStart; openStages.vehicles.lateAt = performance.now() - loadStart; },
          function (e) { console.warn('Bullba Replays: the vehicles could not be read from the game files: ' + (e && e.message || e)); });
      }
      return m;
    }, function () { return m; });
  }

  // ------------------------------------------------------------------ the battle file: data/playback/<id>.js
  // written by the mod the first time a battle is opened here (playback.py: the battle record's parts, the names of its
  // source file and of the client's definitions file): the page reads it; missing, it asks the mod ('playback') and waits
  // for the mod's word that it is made (19.11: window.BullbaPlayback.notify, the mod's presentation.notify_page - no
  // polling of a missing file; a look every FALLBACK_MS only in case the word does not come). Outside the game nobody can
  // make it. The battle itself is built from the source in the page (battle-page.js, battle.js) and kept in IndexedDB.
  var host = window.BullbaHost || { game: false, canSend: function () { return false; } };
  var BASE = '../', PAGE_BASE = '', FORMAT = 3, FALLBACK_MS = 250 /* 19.11: in the game the mod's word never comes (the client has no executeJavascript), the look is how the page learns */, WAIT_MS = 10 * 60 * 1000;
  // 22.12 (the user: he only waits here, nothing may idle): what the mod makes is looked for every LOOK_SOON ms in the first
  // LOOK_SOON_FOR ms of a wait - at FALLBACK_MS each file was noticed up to 0.25 s late -, then every FALLBACK_MS
  var LOOK_SOON = 50, LOOK_SOON_FOR = 30000;
  var received = {}, FILE = null, waited = { mod: 0 };
  // 19.11 (the shot view): Bullba Hits' own reader (web/local-data.js, loaded before this file) reads Hits' battle and its
  // scene; a data file calls ArmorInspectorData.receive, so both readers get it (each keeps only what it asked for)
  var hitsData = window.ArmorInspectorData && window.ArmorInspectorData.battle ? window.ArmorInspectorData : null;
  window.ArmorInspectorData = Object.assign({}, hitsData || {}, { receive: function (pair) { received[pair[0]] = pair[1]; if (hitsData) hitsData.receive(pair); } });
  function loadData(src, key) {
    delete received[key];
    return load(BASE + src + '?read=' + Date.now()).then(function () {
      if (!(key in received)) throw new Error('not a data file: ' + src);
      var v = received[key]; delete received[key]; return v;
    });
  }
  // the mod's words to the page (19.11): {kind: 'playback', id, state} and {kind: 'map', arena, state, stage, done, total,
  // error}; waitFor(test, look) -> Promise: test(note) returns {value} or {error} to end the wait; look() (a Promise) is
  // tried every LOOK_SOON ms meanwhile, every FALLBACK_MS once the wait is long
  var listeners = [];
  window.BullbaPlayback = { notify: function (note) { listeners.slice().forEach(function (f) { try { f(note || {}); } catch (e) { console.warn(e); } }); } };
  function waitFor(test, look, maxMs) {
    var began = performance.now();
    return new Promise(function (ok, fail) {
      var timer = null, done = false;
      function finish(f, v) { if (done) return; done = true; clearTimeout(timer); listeners.splice(listeners.indexOf(listen), 1); waited.mod += performance.now() - began; f(v); }
      function listen(note) { var r = test(note); if (!r) return; if (r.error) finish(fail, new Error(r.error)); else finish(ok, r.value); }
      function again() {
        timer = setTimeout(function () {
          if (done) return;
          if (performance.now() - began > (maxMs || WAIT_MS)) return finish(fail, new Error('The game did not prepare this battle in time.'));
          // 23.11 (the user: his oldest battle hung on "Preparing the replay..."): a look that finds the mod's final word
          // (e.final: its error file) ends the wait with that word instead of looking again for ten minutes
          look().then(function (v) { finish(ok, v); }, function (e) { if (e && e.final) finish(fail, e); else again(); });
        }, performance.now() - began < LOOK_SOON_FOR ? LOOK_SOON : FALLBACK_MS);
      }
      listeners.push(listen); again();
    });
  }
  // 17.12.2026 (BACKLOG 111, part F2): outside the game (an ordinary browser, no mod to ask) the page reads the game's
  // folder itself - given once (web/game-folder.js: the prompt stands where the message line is), then the replays list
  // (replay-files.js scan), each battle's file (battleInfo), its source and definitions (battle-page.js) and the map's
  // files (mapbuild-page.js) come through its reader. In the game none of this runs (host.canSend()).
  var GAME = null, GAMEV = null;
  // 18.12 (BACKLOG 189): the stages of an opening that are durations (openMarks holds the moments): the wait for the
  // folder's permission (and whether the player was asked), the replay list's reconciliation (replay-files.js scan stats)
  var openStages = {};
  function outside() { return !host.canSend() && !!window.BullbaGameFolder && !!window.BullbaReplayFiles; }
  function gameFolder() {
    if (GAME) return GAME;
    var m = $('msg'), was = m.textContent, t0 = performance.now();
    GAME = BullbaGameFolder.stored().then(function (rd) {
      if (rd) return rd;
      m.textContent = ''; openStages.asked = true;
      return BullbaGameFolder.open({ parent: document.body, what: 'Bullba Replays' }).then(function (r) { if (!m.textContent) m.textContent = was; return r; });
    }).then(function (rd) {
      openStages.permission = performance.now() - t0;
      return rd.text('version.xml').catch(function () { return ''; }).then(function (t) {
        // 18.12: the one control that allows saving maps into the game folder (game-folder.js saveControl: hidden once
        // allowed or with no folder stored), beside the map name in the Settings head - this page shows no game folder
        if (BullbaGameFolder.saveControl && $('mapname') && !document.querySelector('.gf-allow-save')) BullbaGameFolder.saveControl($('mapname').parentNode);
        return (GAMEV = { reader: rd, client: clientText(t) });
      });
    });
    return GAME;
  }
  function outsideFile(bid) {
    return gameFolder().then(function (g) {
      $('msg').textContent = 'Reading the replay file...';
      return catalogueFor(bid).then(function (files) {
        openMarks.lookup = performance.now() - loadStart;
        // the open battle's own entry, from its own folder's list: the heading names it whichever folder is listed
        var own = files && files.items && files.items[bid];
        if (own && own.entry) { OPEN_ROW = own.entry; replayHeading(fileRows()); }
        return BullbaReplayFiles.battleInfo(readerFor(FROM).tagged('file'), bid, files, { client: g.client, store: FROM === 'other' ? BullbaReplayFiles.asideStore() : undefined });
      });
    }).then(function (b) { if (b && b.error) { var e = new Error(b.error); e.final = true; throw e; } return b; });
  }
  // 21.12.2026 (BACKLOG 209): in the desktop program the list may show ANOTHER folder's replays (game-folder.js replays:
  // the program keeps which folder is listed and the other folder's path between its starts; the other folder's handle
  // reads only). LIST - the folder the list shows ('game' | 'other'); FROM - the folder the open battle's replay lies in
  // (the address carries from=other, so a reload opens it from there whatever the list shows); SRC - the program's last
  // word ({use, path, name, handle, missing, open}), null outside the program. Another folder's replays are only read:
  // replay-files.js scan with `aside` (no mod catalogue, no keep folder, no ties, its own store); the keep star and the
  // replay limit are the mod's, in the game, on the game's folder alone.
  var SRC = null, SRCP = null, LIST = 'game', FROM = params.from === 'other' ? 'other' : 'game', OTHER_RD = null;
  // the open battle's entry as its own folder's list gave it (replay-files.js openBattle: the heading keeps it when another
  // folder is listed - the user on 1.65: a leftover row with no vehicle, nation or type)
  var OPEN_ROW = null, FROM_SRC = null;   // FROM_SRC: the other folder the open battle came from, as first told
  function openView(files) {
    // another 'other' folder chosen since: the listed folder is not this battle's own
    var moved = FROM === 'other' && LIST === 'other' && FROM_SRC && SRC && SRC.path !== FROM_SRC.path;
    var ob = BullbaReplayFiles.openBattle(BID, FROM, moved ? 'game' : LIST, files, OPEN_ROW);
    if (ob.same && ob.row) OPEN_ROW = ob.row;
    return ob;
  }
  function replaySource() {
    if (SRCP) return SRCP;
    // 21.12 (BACKLOG 209, the user: the same in the game's window): in the game the mod reads the program's choice
    // (mod replay_folders.py: %LOCALAPPDATA%\Bullba Hits\replays-folder.txt) and lists the other folder into
    // data/replay-files-other.js, its `source` the folders' state; the page sends no path, only 'game' / 'other'
    if (inGameList()) {
      SRCP = loadData(OTHER_FILE[0], OTHER_FILE[1]).catch(function () { return null; }).then(function (v) { takeSource(gameSource(v)); ownOther(v); return SRC; });
      return SRCP;
    }
    SRCP = (outside() && BullbaGameFolder.replays ? BullbaGameFolder.replays('state') : Promise.resolve(null))
      .then(function (s) { takeSource(s); return s; }, function () { return null; });
    return SRCP;
  }
  // ---- the other folder in the game (21.12): the mod's list of it and its word on the folders
  var OTHER_FILE = ['data/replay-files-other.js', 'replayFilesOther'];
  function inGameList() { return host.game && !outside(); }
  // the player's own word on this page (the switch, the folder taken in the folder browser) stands over a data file the
  // mod wrote before it: SAID 'game' | 'other', CHOSEN the folder's path
  var SAID = null, CHOSEN = null;
  function otherNow(v) { return v && CHOSEN && (!v.source || v.source.path !== CHOSEN) ? null : v; }
  function gameSource(v) {
    var s = v && v.source || {};
    return { game: true, use: (SAID || s.use) === 'other' ? 'other' : 'game', path: s.path || null, name: s.name || null, missing: !!s.missing };
  }
  // the open battle from the other folder: its entry from that folder's list, for the heading (openBattle)
  function ownOther(v) {
    if (FROM !== 'other' || !BID || !v || !Array.isArray(v.files)) return;
    var own = v.files.filter(function (f) { return f && (f.battle || f.id) === BID; })[0];
    if (own) OPEN_ROW = own;
  }
  // the listed folders' two files in the game: as they are now (`first`), then again once the mod has listed (`full`)
  function gameCatalogue(kind) {
    var read = function () { return (kind === 'other' ? loadData(OTHER_FILE[0], OTHER_FILE[1]).then(otherNow) : loadData('data/replay-files.js', 'replayFiles')).catch(function () { return null; }); };
    var first = read(), chosen = CHOSEN, tries = 0;
    var full = first.then(function () { return new Promise(function (ok) {
      (function again() {
        setTimeout(function () { read().then(function (v) {
          // a folder just taken: its first listing may take longer than one look
          if (!v && kind === 'other' && chosen && chosen === CHOSEN && LIST === 'other' && ++tries < 120) return again();
          if (v && kind === 'other') { takeSource(gameSource(v)); ownOther(v); } ok(v);
        }); }, tries || !chosen ? 2500 : 700);
      }());
    }); });
    return { first: first, full: full };
  }
  function takeSource(s) {
    if (!s) return;
    if (SRC && SRC.path !== s.path) { delete CATS.other; if (!s.game) BullbaReplayFiles.forget('aside'); }   // another folder: read anew
    if (!SRC || SRC.handle !== s.handle) OTHER_RD = null;
    if (FROM === 'other' && !FROM_SRC && s.path) FROM_SRC = { path: s.path, name: s.name };
    // listed: the program's handle; in the game the mod's word that the folder is there
    SRC = s; LIST = s.use === 'other' && (s.handle || (s.game && s.path && !s.missing)) ? 'other' : 'game';
  }
  // the game folder's reader, or for 'other' the same with its replays/ read from the other folder
  function readerFor(kind) {
    if (kind !== 'other') return GAMEV.reader;
    if (!SRC || !SRC.handle) { var e = new Error('The folder of this replay is not available' + (SRC && SRC.path ? ': ' + SRC.path : '') + '. Choose it again in the battle menu (Choose folder...).'); e.final = true; throw e; }
    return OTHER_RD || (OTHER_RD = BullbaGameFolder.withReplays(GAMEV.reader, SRC.handle));
  }
  function kindOf(v) { return v && v.aside ? 'other' : 'game'; }
  // 18.12 (BACKLOG 189): outside the game the replay list is the one catalogue (replay-files.js scan: the mod's saved
  // catalogue and this browser's store against one listing of the folder; only added or changed files read). `first`:
  // the list of the files already known, at once; `full`: with the added and changed ones read. 21.12: one per folder
  var CATS = {};
  function catalogue(kind) {
    kind = kind || LIST;
    if (CATS[kind]) return CATS[kind];
    if (inGameList()) return (CATS[kind] = gameCatalogue(kind));
    var cat = Promise.all([gameFolder(), replaySource()]).then(function (a) {
      var c = BullbaReplayFiles.shared(readerFor(kind), { client: a[0].client, aside: kind === 'other' });
      if (kind === LIST) openStages.list = c.stats;
      return c;
    });
    return (CATS[kind] = { cat: cat, first: cat.then(function (c) { return c.first; }), full: cat.then(function (c) { return c.full; }) });
  }
  // the catalogue that names the chosen battle (replay-files.js naming): a direct link does not wait for the reading of
  // other new files
  function catalogueFor(bid) { return replaySource().then(function () { return catalogue(FROM).cat; }).then(function (c) { return BullbaReplayFiles.naming(c, bid); }); }
  function ask(bid) {
    if (!host.canSend()) return Promise.resolve(false);
    return host.send('bullba_hits', { action: 'playback', battleId: bid }).then(function () { return true; }, function (e) { console.warn('Bullba Hits playback command failed: ' + e.message); return false; });
  }
  function readFile(bid) {
    return loadData('data/playback/' + bid + '.js', 'playback:' + bid).then(function (b) {
      // In the game a file of an earlier build (no client in its record) is asked for again (19.11, westfeld).
      if (b && b.format === FORMAT && (!host.canSend() || (b.record && b.record.client))) return b;
      // the mod's answer that this battle cannot be played (playback.Job.steps writes {format, error, id})
      if (b && b.error) { var e = new Error(b.error); e.final = true; throw e; }
      throw new Error('format');
    });
  }
  function untilMade(bid) {
    $('msg').textContent = 'Preparing the replay of this battle...';
    var w = waitFor(function (n) { return n.kind === 'playback' && n.id === bid ? { value: null } : null; }, function () { return readFile(bid); });
    ask(bid);
    return w.then(function (v) { return v || readFile(bid); });
  }
  function battleFile(bid, token) {
    return (outside() ? outsideFile(bid) : readFile(bid).catch(function () {
      if (!host.canSend()) throw new Error('This battle is not prepared for the 3D replay yet. Open it here from Bullba Hits in the game once.');
      return untilMade(bid);
    })).then(function (b) {
      if (token != null && token !== choiceToken) throw { cancelled: true };
      return confirmMode(bid, BullbaReplayMode.opening(modeFor(bid, b), true)).then(function (ok) {
        if (!ok || (token != null && token !== choiceToken)) throw { cancelled: true };
        FILE = b; return b;
      });
    });
  }
  // the battle from its source (BattlePage.obtain); its source or definitions file gone (removed by hand): the mod writes
  // them again (playback.current checks they are there) and says so
  function battleBuilt(info, force) {
    var o = { info: info, dataBase: BASE + 'data/', builderBase: PAGE_BASE + 'playback/', force: !!force, progress: function (m) { $('msg').textContent = m; } };
    if (GAMEV && outside()) o.reader = readerFor(FROM).tagged('playback');   // 17.12: outside the game the source through the folder's reader (21.12: or the other folder's)
    return BattlePage.obtain(o).catch(function (e) {
      if (!e.missing || o.reader) throw e;
      if (!host.canSend()) throw new Error('The replay files of this battle are missing. Open it here from Bullba Hits in the game once.');
      return untilMade(info.id).then(function () { $('msg').textContent = 'Opening the replay...'; return BattlePage.obtain(o); });
    });
  }
  // the map's raw files (MapBuildPage.obtain's ask): the mod copies them ('mapRaw'), its words are the progress line
  var STAGES = { index: 'reading the game\'s package index', terrain: 'the terrain', objects: 'the objects and plants', writing: 'writing the files' };
  function askMap(params) {
    var arena = params.arena;
    var w = waitFor(function (n) {
      if (n.kind !== 'map' || n.arena !== arena) return null;
      if (n.state === 'ready') return { value: null };
      if (n.state === 'error') return { error: n.error || 'The map files could not be copied from the game.' };
      var st = STAGES[n.stage] || (n.state === 'queued' ? 'waiting for its turn' : 'starting');
      $('msg').textContent = 'Copying the map files from the game: ' + st + (n.stage === 'objects' && n.total ? ' (' + (n.done || 0) + ' / ' + n.total + ')' : '') + '...';
      return null;
    }, function () {
      // 1.33 (the user: "map build: ... held back as built before"): the look used to take the PREVIOUS copy's manifest, still
      // on disk while the mod copies again, so a whole copy asked for after a held-back miss was read as the old one with its
      // held entries and the build failed once more. A whole request takes only a manifest with nothing held back; one for
      // what a build needed (21.12), only a manifest with those copied whole.
      return MapBuildPage.manifest(arena, BASE + 'mapraw/').then(function (m) {
        if ((m.res || []).some(function (e) { return (e.held && params.whole) || ((e.held || e.sparse) && params.need && params.need.indexOf(e.path) >= 0); })) throw new Error('the previous copy');
        return m;
      });
    });
    host.send('bullba_hits', Object.assign({ action: 'mapRaw' }, params)).catch(function (e) { console.warn('Bullba Hits mapRaw command failed: ' + e.message); });
    return w;
  }
  // the page's one report of an opening (19.11): the mod writes it as one line of its log
  // 17.12 (the user: the game's record of an opening's steps must exist outside the game too): the record is made
  // here always; in the game the mod writes it into its log, outside the game the page keeps it itself (openingLine)
  // 18.12 (the shared map store): the store's publication of the opening's map (mapbuild-page.js later/publish) ends 4 s
  // or more after the opening. The record waits for it - checked every SETTLE_EVERY ms, at most SETTLE_MAX ms - and is
  // made ONCE, complete: one line in the console, one entry of 'bullba-openings', one report to the mod. A page closed
  // before then leaves no record of that opening; past SETTLE_MAX the line says the publication was still running.
  var SETTLE_EVERY = 500, SETTLE_MAX = 60000;
  // A record still waiting is made at once when the page goes (pagehide; flushOpening also before this page's own
  // reloads - a battle choice, the map extent), saying the publication was still running: every opening keeps its record.
  var pendingOpening = null;   // {r, done}: the opening whose record waits
  function flushOpening() { var p = pendingOpening; if (p && !p.done) report(p.r, 0, true, p); }
  if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', flushOpening);
  function report(r, waitedMs, now, wait) {
    if (wait && wait.done) return;   // one record an opening: a check after a flush makes none
    var J = r.jsBuild || {}, JT = J.times || {}, W = (J.worker || {}), B = r.battleBuild || {};
    var S = W.store;
    if (!now && S && S.publish && !S.settled && (waitedMs || 0) < SETTLE_MAX) {
      wait = wait || (pendingOpening = { r: r, done: false });
      setTimeout(function () { report(r, (waitedMs || 0) + SETTLE_EVERY, false, wait); }, SETTLE_EVERY); return;
    }
    if (wait) { wait.done = true; if (pendingOpening === wait) pendingOpening = null; }
    var s = function (ms) { return ms == null || !isFinite(ms) ? null : +(ms / 1000).toFixed(3); };
    // 21.12 (the user: log how long each stage takes): a map opened from the Maps list has its record too (`mode`, no
    // battle); a stage that did not happen is null and named by no line
    var built = J.source === 'built', again = askedAgain(JT, W);
    var rep = { battleId: MAPV ? null : BID, map: MAPV ? MAPV.arena : FILE && FILE.record && FILE.record.map, mode: MAPV ? MAPV.gameplay : null, mapFrom: J.source || null, battleFrom: B.source || null,
      waitMod: waited.mod ? s(waited.mod) : null, copy: s(JT.copyMs), copyAgain: again && s(again.ms), copyAgainFor: again && again.what,
      loadRaw: !built ? null : J.from === 'packages' ? s(W.readPackages) : s((W.loadRawScripts || 0) + (W.resScriptsLoad || 0)), buildMap: built ? s(W.build) : null, keepMap: built ? s(W.idbWrite) : null,
      publish: S && S.publish === 'done' && S.publishSeconds != null ? S.publishSeconds : null,
      buildBattle: s(B.ms), total: s(r.total), webgl: !!(renderer && renderer.getContext && renderer.getContext()),
      // 23.11 (outputs/reopen-audit-2026-11-23.md D3): the parts of a reopen's long frame - the stored map's read, the scene's
      // build from it, the plant pictures
      storeRead: S && S.hit ? s(JT.storeRead) : null, idbRead: J.source === 'IndexedDB' ? s(JT.idbRead) : null, sceneBuild: s(r.build), impostors: s(r.impostors) };
    // 21.12: the map is kept in the shared store alone (mapbuild-page.js DROP_OWN_COPY) - the mod gives up its raw set too
    if (S && S.only) rep.mapStored = true;
    // 18.12: the map store's part (mapbuild-page.js info.worker.store, settled): its words, as the line says them
    if (S) rep.mapStore = storeText(S, JT, function (ms) { return (s(ms) || 0).toFixed(1); }).replace(/^, /, '');
    // 18.12: the page's own line (the console's), sent to the mod as rep.line for its log
    var line = rep.line = openingText(r, rep, s);
    window.__report = rep;
    if (host.canSend()) { host.send('bullba_hits', { action: 'playbackReport', report: rep }).catch(function (e) { console.warn('Bullba Hits report failed: ' + e.message); }); return; }
    openingLine(line);
  }
  // 21.12 (backlog 225): the second asking for the map's files, when its build needed what was held back: {ms, what}
  function askedAgain(JT, W) {
    if (JT.rebuiltWhole) return { ms: JT.wholeMs, what: JT.rebuiltWhole + ' (the whole map)' };
    return W.again ? { ms: W.again.ms, what: W.again.path + (W.again.count > 1 ? ' and ' + (W.again.count - 1) + ' more' : '') } : null;
  }
  // the game folder's reader calls by purpose (game-folder.js counts): 'listing' its enumerations, entries and the
  // files' size-and-time calls, 'header' the replays' headers and results, 'catalogue' the mod's list files, 'file'
  // the battle file's inputs, 'playback' the replay's source, 'vehicles'; a purpose with no call is left out
  function readsText(R) {
    if (!R) return '';
    var parts = Object.keys(R).sort().map(function (k) {
      var c = R[k], w = [];
      if (c.lists) w.push(c.lists + ' listings of ' + c.entries + ' entries');
      if (c.metas) w.push(c.metas + ' file metadata');
      if (c.lookups) w.push(c.lookups + ' lookups');
      if (c.reads) w.push(c.reads + ' reads ' + (c.bytes / 1048576).toFixed(2) + ' MB');
      return w.length ? k + ' ' + w.join(', ') : '';
    }).filter(Boolean);
    return parts.length ? '; game folder reads by purpose: ' + parts.join('; ') : '';
  }
  // 18.12: the battle's decode - the definitions tried (trials: the candidates; kept: the choice remembered for this
  // source, replay-files.js fitted), the replay's full decodes and their time (a duration)
  function decodeText(BT, f) {
    if (BT.decodes == null) return BT.decode != null ? ', decoded in ' + f(BT.decode) + ' s' : '';
    return ', definitions ' + (BT.fitKept ? 'kept from an earlier opening' : BT.trials ? 'tried among ' + BT.trials : 'given by the mod')
      + ', replay decoded ' + BT.decodes + ' time' + (BT.decodes === 1 ? '' : 's') + ' in ' + f(BT.decode) + ' s';
  }
  // 18.12: the vehicles read from the game files (outside the game): drawn at once from IndexedDB, the rest read after the
  // opening (late work: its duration and the moment it ended, or still running when the line was written)
  function vehiclesText(V, f) {
    if (!V || !V.wanted) return '';
    return ' (' + V.stored + ' of ' + V.wanted + ' from the game files stored, ' + (V.late ? V.late + ' read late' + (V.lateMs != null ? ' in ' + f(V.lateMs) + ' s, done at ' + f(V.lateAt) + ' s' : ', still reading') : 'none late') + ')';
  }
  // 18.12: the map worker's package reads as actual calls and bytes (vehicles.js Packages counts, mapbuild-page.js J.worker),
  // apart from the logical readCalls / readBytes in the map segment: the package index (its time, packages kept from
  // IndexedDB / parsed), the reader's stat, directory and member calls with their bytes, requests and cache hits, the
  // terrain's and the warm reads' times. store: the map store's hit / miss and published bytes, when the worker names them
  var PK_FIELDS = [['pkIndexKept', 'index packages kept'], ['pkIndexParsed', 'parsed'], ['pkStatCalls', 'stat calls'], ['pkDirCalls', 'directory reads'],
    ['pkDirBytes', 'directory bytes', 1], ['pkMemberCalls', 'member reads'], ['pkMemberBytes', 'member bytes', 1], ['pkRequests', 'requests'], ['pkCacheHits', 'cache hits']];
  function packagesText(W, f) {
    if (!W) return '';
    var w = [];
    if (W.packageIndex != null) w.push('package index took ' + f(W.packageIndex) + ' s');
    PK_FIELDS.forEach(function (x) { var v = W[x[0]]; if (v != null) w.push(x[1] + ' ' + (x[2] ? (v / 1048576).toFixed(2) + ' MB' : v)); });
    if (W.readTerrain != null) w.push('terrain read took ' + f(W.readTerrain) + ' s');
    if (W.readWarm != null) w.push('warm reads took ' + f(W.readWarm) + ' s');
    return w.length ? '; map worker package reads: ' + w.join(', ') : '';
  }
  // 18.12: the shared map store (mapbuild-page.js S = info.worker.store; T storeLook / storeRead): the map read from it, or
  // why not; then its publication of this map - files, megabytes, seconds and the longest slice, or why none
  var PUBLISH_WHY = { off: 'publishing from the game is off', 'read only': 'the game folder may only be read (saving maps not allowed)', there: 'already in the store' };
  function storeText(S, JT, f) {
    if (!S) return '';
    var w = [];
    if (S.hit) w.push('map from the store (' + (S.products || 0) + ' products in ' + (S.packs || 0) + ' packs' + (S.readMs != null ? ', read in ' + f(S.readMs) + ' s' : '')
      + (S.how ? ', fresh by ' + S.how : '') + (S.by ? ', saved by ' + S.by : '') + ')');
    else w.push('store miss' + (S.miss ? ': ' + S.miss : '') + (JT && JT.storeLook != null ? ' (looked in ' + Math.round(JT.storeLook) + ' ms)' : ''));
    var P = S.publish;
    if (P === 'done') w.push('published ' + (S.publishFiles || 0) + ' files, ' + ((S.publishedBytes || 0) / 1048576).toFixed(2) + ' MB' + (S.publishSeconds != null ? ' in ' + S.publishSeconds.toFixed(1) + ' s' : '')
      + (S.publishLongestMs != null ? ', longest slice ' + Math.round(S.publishLongestMs) + ' ms' : '') + (S.publishedBy ? ' (by ' + (S.publishedBy === 'game' ? 'the game' : 'this browser') + ')' : ''));
    else if (P === 'waiting') w.push('publication still running when this line was written');
    else if (P && /^failed/.test(P)) w.push('publication ' + P);
    else if (P) w.push('not published: ' + (PUBLISH_WHY[P] || P));
    return ', ' + w.join(', ');
  }
  // outside the game: the same record as one line - where the map and the battle came from and the seconds of each step,
  // with what only this way of opening has (the game files read by the page: the worker's seconds, its read calls and
  // megabytes; the step ends counted from the page's start). Written to the console, kept in localStorage
  // 'bullba-openings' (the last 20, newest first) and shown as the tooltip of the Settings head's map name.
  function openingText(r, rep, s) {
    var J = r.jsBuild || {}, W = J.worker || {}, K = r.marks || {}, BT = (r.battleBuild || {}).times || {};
    function f(v) { return (s(v) || 0).toFixed(1); }
    // 'words X s' of a stage that happened, else nothing (21.12: no '?' for one that did not)
    function step(words, v, more) { return s(v) == null ? null : words + ' ' + f(v) + ' s' + (more || ''); }
    function join(a) { return a.filter(Boolean).join(', '); }
    var again = askedAgain(J.times || {}, W), of = J.source === 'built' ? join([step('files copied by the game in', (J.times || {}).copyMs),
      again && join(['asked again for ' + again.what + (s(again.ms) == null ? '' : ' in ' + f(again.ms) + ' s')]),
      J.from === 'packages' ? step('game files read', W.readPackages, W.readCalls ? ' in ' + W.readCalls + ' reads, ' + (W.readBytes / 1048576).toFixed(0) + ' MB' : '') : W.loadRawScripts == null ? null : step('files read', W.loadRawScripts + (W.resScriptsLoad || 0)),
      step('built', W.build), step('stored', W.idbWrite)]) : J.source === 'IndexedDB' ? step('read in', (J.times || {}).idbRead) : null;
    var map = 'map from ' + (J.from || J.source || 'nowhere') + (of ? ' (' + of + ')' : '');
    // 18.12 (BACKLOG 189): the list's part - the wait for the folder's permission, the folder's one listing, the tiles
    // (kept from the catalogue, renamed, read fresh), the moment the chosen file was found - and the game folder's
    // actual reader calls by purpose (r.reads, game-folder.js counts: separate from the map worker's logical reads).
    // 'at X s' is a moment counted from the page's start; 'in X s', 'took X s' and 'waited X s' are durations.
    var G = r.stages || {}, L = G.list || {}, head = [];
    if (G.permission != null) head.push('folder permission waited ' + f(G.permission) + ' s' + (G.asked ? ' (the player was asked)' : ''));
    if (L.enumerateMs != null) head.push('replays folder listed in ' + f(L.enumerateMs) + ' s (' + L.listed + ' files' + (L.stale ? ', NOT listed: the last list kept' : '') + ')');
    if (L.reused != null) head.push('tiles ' + L.reused + ' kept + ' + L.renamed + ' renamed + ' + L.fresh + ' read fresh' + (L.unreadable ? ' (' + L.unreadable + ' unreadable now)' : '') + ' took ' + f((L.tilesKnownMs || 0) + (L.freshMs || 0)) + ' s');
    if (K.lookup != null) head.push('selected file found at ' + f(K.lookup) + ' s');
    var how = ((rep.battleFrom ? 'from ' + rep.battleFrom : '') + decodeText(BT, f)
      + (K.refreshed ? ', its hit points placed again' + (r.battleBuild && r.battleBuild.refreshMs != null ? ' in ' + f(r.battleBuild.refreshMs) + ' s' : '') : '')).replace(/^, /, '');
    var battleText = [step('battle file found at', K.file), step('replay ready at', K.battle, how && ' (' + how + ')')];
    var line = 'Opened ' + (rep.mode ? 'the map ' + rep.map + ' (' + rep.mode + ') from the list' : (rep.battleId || 'a battle') + ' on ' + (rep.map || 'an unnamed map')) + ' in ' + f(r.total) + ' s: '
      + join((rep.mode ? [] : head.concat(battleText)).concat([step(map + ' ready at', K.map) || map, rep.mode ? null : step('vehicle models ready at', K.vehicles, vehiclesText(G.vehicles, f)), step('scene built', r.build), step('plant pictures', r.impostors)]))
      + '; WebGL ' + (rep.webgl ? 'created' : 'NOT created') + readsText(r.reads) + packagesText(W, f)
      + (W.store ? '; map store: ' + storeText(W.store, J.times || {}, f).replace(/^, /, '') : '');
    return line;
  }
  function openingLine(line) {
    console.info('Bullba Replays: ' + line);
    window.__openingLine = line;
    try {
      var list = JSON.parse(localStorage.getItem('bullba-openings') || '[]');
      list.unshift(new Date().toISOString().slice(0, 19).replace('T', ' ') + ' ' + line);
      localStorage.setItem('bullba-openings', JSON.stringify(list.slice(0, 20)));
    } catch (e) {}
    $('mapname').title = 'This opening\n' + line.replace(/: /, ':\n• ').replace(/, (?=folder permission|replays folder|tiles |selected file|battle file|replay ready|map from|vehicle models|scene built|plant pictures)/g, '\n• ').replace('; WebGL', '\n• WebGL').replace('; game folder reads', '\n• game folder reads').replace('; map worker package reads', '\n• map worker package reads').replace('; map store: ', '\n• map store: ');
  }

  // ------------------------------------------------------------------ the battle selector (top line)
  // The battles of the hits page (data/index.js, the list app.js shows), newest first; choosing one opens it as the hits
  // page's 3D button does - this page with #battle=<id> (the host kept), the mod preparing it if it is not ready yet.
  // the start day and time: hit-rows.js whenParts, the one format both pages use (a row shows them in two lines, whenCell)
  function battleWhen(seconds) { return BullbaRows.whenText(BullbaRows.whenParts(seconds)); }
  // 19.11: the list is the replay FILES first (data/replay-files.js, the mod's replay_files: the game's replays folder and
  // the replay limit's keep folder, any player's, newest first; a file tied to a Hits battle opens under that battle's id),
  // then the Hits battles that have no file listed. Choosing either opens it the same way.
  var INDEX = null, FILES = null;
  // 23.11: the one namer of vehicle types on this page (BullbaRows.vehicleNamer over the client's vehicle list,
  // data/vehicles.js, read beside the index at the start); until it is read, or when it cannot be, the code names
  var NAMES = BullbaRows.vehicleNamer(null);
  // a replay file's start as its header writes it ('2026-11-28 14:05...') -> [day.month, hours:minutes] or null
  function fileWhenParts(f) {
    var m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(f.when || '');
    return m ? [m[3] + '.' + m[2], m[4] + ':' + m[5]] : null;
  }
  function fileWhen(f) { return BullbaRows.whenText(fileWhenParts(f)); }
  // round 14: a client's version as both spellings carry it - the list's client is the whole text of version.xml in the
  // user's game ('<version> v.2.4.1.1 #992 </version>'), a file's is its header's ('World of Tanks v.2.4.1.1 #992'):
  // compared as text they always differed, and every entry said "older client"
  function clientVersion(s) { var m = /(\d+(?:\.\d+)+)\s*#\s*(\d+)/.exec(String(s || '')); return m ? m[1] + '#' + m[2] : null; }
  // 21.12 (the user on 1.67 in the game: no map marked prepared, backlog 219): the installed client as a battle's record and
  // a built map's record name it ('v.2.4.2.2 #1020') - version.xml's <version>. Outside the game gameFolder reads it; in the
  // game it comes from the replay list, whose client is the whole text of version.xml: given to the map builder as it was,
  // it matched no built map - the mark said 'not prepared', and a map opened from the list first asked the mod for its files
  // (seconds) before the built one was found by its content keys.
  function clientText(s) { var t = String(s || ''), m = /<version>([^<]*)<\/version>/.exec(t); return (m ? m[1] : /</.test(t) ? '' : t).trim() || null; }
  function installedClient() { return GAMEV ? GAMEV.client : clientText(FILES && FILES.client); }
  // a file tied to a Hits battle takes what its own entry lacks (map, vehicle) from that battle's row
  function fileText(f, client) {
    var hb = f.battle && INDEX && Array.isArray(INDEX.battles) ? INDEX.battles.filter(function (b) { return b && b.id === f.battle; })[0] : null;
    var cv = clientVersion(client), fv = clientVersion(f.client);
    return [fileWhen(f), f.mapTitle || (hb && hb.map) || f.map, f.vehicle ? NAMES(f.vehicle).name : hb && hb.vehicle && hb.vehicle.name, f.player].filter(Boolean).join(' · ') +
      (keptForever(f.battle, f.kept) ? ' ★' : '') + (cv && fv && cv !== fv ? ' (older client)' : '');
  }
  // 21.12 (BACKLOG 209): a replay that failed to open, recorded by another client than the installed one, says so first
  function clientNote() {
    var f = BID ? fileRows().filter(function (x) { return (x.battle || x.id) === BID; })[0] : null;
    var cv = clientVersion(GAMEV && GAMEV.client || FILES && FILES.client), fv = (FILE && FILE.defsVersion) || clientVersion(f && f.client);
    return cv && fv && cv !== fv ? 'This replay was recorded with another client version (' + fv.replace('#', ' #') + ') than the installed one (' + cv.replace('#', ' #') + '). ' : '';
  }
  function fileRows() { return FILES && Array.isArray(FILES.files) ? FILES.files.filter(function (f) { return f && f.id; }) : []; }
  // R9 (20.11): the open battle is named once, by this choice (the page's former title before it, map and date again, is
  // gone); a battle no list names gets its date and map here once it is loaded, 'This battle' until then
  var thisBattle = null;
  function battleSelect(index) {
    if (index !== undefined) INDEX = index;
    // 18.12 (BACKLOG 199): the page's own version, as Hits shows it (topline.js versionText) - not the version of the mod
    // that last wrote the records (he saw 1.58 on the installed 1.59: the game had not run since)
    topLine.setVersion(BullbaTopLine.versionText(document.documentElement.getAttribute('data-version'), INDEX && INDEX.version));
    var sel = $('sel-battle'), list = (INDEX && Array.isArray(INDEX.battles) ? INDEX.battles : []).filter(function (b) { return b && b.id; });
    var files = fileRows(), tied = {};
    files.forEach(function (f) { if (f.battle) tied[f.battle] = true; });
    // 23.11 (the user: the list is the game's replays folder - his oldest battle, 13.09, was listed with no replay, and 279
    // old stream copies of the mod beside it, moved to recycle the same day): a Bullba Hits battle with no listed file is
    // shown only while the replay library ties a file of that folder to it (its file not listed yet); until
    // data/replays.js is read the list is the files alone
    var playable = function (b) { if (!replayView) return false; var k = replayKind(b.id); return k === 'kept' || k === 'rolling' || k === 'game'; };
    // 21.12 (BACKLOG 209): another folder's list is its files alone - the Hits battles are the game folder's
    BATTLES = LIST === 'other' ? [] : list.filter(function (b) { return !tied[b.id] && playable(b); }).sort(function (a, b) { return (+b.startedAt || 0) - (+a.startedAt || 0); });
    var known = files.some(function (f) { return (f.battle || f.id) === BID; }) || BATTLES.some(function (b) { return b.id === BID; });
    sel.replaceChildren();
    // R4 (BACKLOG 112, 20.11): a battle of a special mode (the mod's replay_files.special_mode: its 'special' in the
    // file's entry or the Hits battle's row) carries the mode's mark (BullbaRows.modeOption, BACKLOG 129)
    function add(parent, value, text, special) {
      var o = document.createElement('option'); o.value = value; o.selected = value === BID;
      parent.appendChild(BullbaRows.modeOption(o, text, special));
    }
    if (!BID) add(sel, '', 'Choose a replay');
    else if (!known) { add(sel, BID, thisBattle || 'This battle'); sel.lastChild.setAttribute('data-this', ''); }
    if (files.length) {
      var g = document.createElement('optgroup'); g.label = filesLabel();
      files.forEach(function (f) { add(g, f.battle || f.id, fileText(f, FILES.client), specialOf(f.battle || f.id)); });
      sel.appendChild(g);
    }
    var parent = sel;
    if (files.length && BATTLES.length) { parent = document.createElement('optgroup'); parent.label = 'Bullba Hits battles'; sel.appendChild(parent); }
    BATTLES.forEach(function (b) {
      add(parent, b.id, (b.map ? [battleWhen(+b.startedAt), b.map, b.vehicle && b.vehicle.name].filter(Boolean).join(' · ') : 'This battle') + (keptForever(b.id, false) ? ' ★' : ''), specialOf(b.id));
    });
    sel.value = BID;
    renderReplayMenu(files,BATTLES);
    noBattle();
    keepPaint();
  }
  function replayMenu(open){topLine.battle.open(open);}
  // 22.11 (the user after 1.28): a battle as the menu and its heading show it - the map (⚠ for a special mode), the vehicle's
  // tile (a file tied to a Hits battle takes the battle's full tile), the start day and time, the player (any player's replay)
  function battleView(id,record,isFile){
    var hb=isFile&&record.battle&&INDEX&&INDEX.battles&&INDEX.battles.find(function(b){return b.id===record.battle;});
    var tile=hb&&hb.vehicle||(record.vehicle?(typeof record.vehicle==='object'?record.vehicle:NAMES(record.vehicle)):null);
    return {special:specialOf(id),map:record.mapTitle||(hb&&hb.map)||record.map||'Unknown map',vehicle:tile,
      whenParts:isFile?fileWhenParts(record):BullbaRows.whenParts(Number(record.startedAt)),player:record.player||'',
      // 23.11: mode name, players per team or the mode's tag, result (BullbaReplayMode.summary over the entry and the
      // table of the client's battle modes, web/battle-modes.js); a Hits battle's row has no results - its mode name only
      summary:BullbaReplayMode.summary(record)};
  }
  // the mode's tag and the players-per-team figure of a two-team battle, each with its tooltip (title, one sentence);
  // 21.12: both on a two-team battle ('RB 15×15'), each in its own sub-column of .battle-option-formats (viewer.css)
  function formatMarks(s){
    var out=[];
    if(s.tag){var t=BullbaRows.node('span',s.tag,'battle-option-format tag');t.title=s.tagName+'\n'+s.tagWords;out.push(t);}
    if(s.format){var f=BullbaRows.node('span',s.format,'battle-option-format');f.title=s.format+'\nPlayers per team, as the battle\'s results record them.';out.push(f);}
    return out;
  }
  // The row of one battle: the compact menu's (Bullba Hits' battle row: map, vehicle tile, time, the keep star) and, with
  // `rich`, the no-battle screen's tile - a second line of mode, result or place, damage dealt and kills. The stripe on
  // the left is the result (data-result): green victory, red defeat, grey draw, none when unknown.
  function battleRow(id,record,isFile,rich,onChoose){
    var row=BullbaRows.node('div',undefined,'battle-option'+(rich?' rich':''));row.tabIndex=0;row.setAttribute('role','option');row.setAttribute('data-id',id);row.setAttribute('aria-selected',String(id===BID));
    var v=battleView(id,record,isFile),special=v.special,map=v.map,s=v.summary,result=BullbaReplayMode.resultWords(s);
    if(s.result)row.setAttribute('data-result',s.result);
    var label=BullbaRows.node('span',undefined,'battle-option-map');if(special)label.appendChild(BullbaRows.modeMark(special));label.appendChild(document.createTextNode(map));
    if(v.player)label.appendChild(BullbaRows.node('span',v.player,'battle-option-player'));
    if(rich){
      var line=[s.name,s.place?'#'+s.place+(s.places?' / '+s.places:''):result,
        s.damage!=null?'Damage '+s.damage:'',s.kills!=null?'Kills '+s.kills:''].filter(Boolean).join(' · ');
      if(line)label.appendChild(BullbaRows.node('span',line,'battle-option-detail'));
    }
    row.appendChild(label);
    var fmt=BullbaRows.node('span',undefined,'battle-option-formats');formatMarks(s).forEach(function(m){fmt.appendChild(m);});row.appendChild(fmt);
    var vehicle=BullbaRows.node('span',undefined,'battle-option-vehicle');
    if(v.vehicle)vehicle.appendChild(BullbaRows.vehicleTile(v.vehicle,true));
    row.appendChild(vehicle);row.appendChild(BullbaRows.whenCell(v.whenParts));
    var kind=replayKind(id),can=kind==='kept'||kind==='rolling',kept=keptForever(id,record.kept);
    var star=BullbaRows.node('button',kept?'★':'☆','battle-option-keep');star.type='button';star.setAttribute('aria-disabled',String(!can||!host.canSend()));star.setAttribute('aria-pressed',String(kept));
    star.setAttribute('aria-label',kept?'Return replay to replay limit':'Keep replay forever');
    star.title=RL.join(can?RL.keepTip(kind,RL.limit(replayView),host.canSend()):RL.offTip(isFile&&!record.battle?'file':kind||'unknown',RL.limit(replayView),host.canSend()),'• ');
    star.onclick=function(e){e.preventDefault();e.stopPropagation();toggleKeep(id);};
    star.onkeydown=function(e){if(e.key==='Enter'||e.key===' ')e.stopPropagation();};row.appendChild(star);
    var cv=clientVersion(FILES&&FILES.client),fv=clientVersion(record.client);
    row.title=map+(s.name?'\n'+(s.tagName||s.name):special?'\n'+BullbaRows.modeWords(special):'')+(result?'\n'+result:'')+(cv&&fv&&cv!==fv?'\nRecorded with an older client':'');
    function select(){if(onChoose)onChoose();choose(id);}
    row.onclick=select;row.onkeydown=function(e){if(e.target!==row)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};
    return row;
  }
  // The heading tile (Bullba Hits' .heading-tile): the open battle's map, under it its start and player, its vehicle's tile.
  // A battle no list names: its date and map once loaded (thisBattle), 'This battle' until then.
  function replayHeading(files){
    // 21.12 (the Maps list): an opened map - its name, under it the mode it is shown for; no vehicle
    if(MAPV){topLine.battle.title.textContent=MAPV.title;topLine.battle.sub.textContent=MAPV.modeName+' · no replay';topLine.battle.vehicle.replaceChildren();topLine.fit();return;}
    // 21.12 (the user on 1.65): the open battle's own entry also while another folder is listed (openView), and that folder named
    var ob=openView(files),f=ob.row,b=!f&&BID&&INDEX&&Array.isArray(INDEX.battles)?INDEX.battles.filter(function(x){return x&&x.id===BID;})[0]:null;
    var v=f?battleView(BID,f,true):b?battleView(BID,b,false):null,slot=topLine.battle.vehicle;
    var title=topLine.battle.title;title.textContent=v?v.map:BID?thisBattle||'This battle':MAPS_SHOWN?'Choose a map':'Choose a replay';if(v&&v.special)title.insertBefore(BullbaRows.modeMark(v.special),title.firstChild);
    var away=BID&&!ob.same?'from '+(ob.folder==='other'?(FROM_SRC&&FROM_SRC.name||'the other folder'):'Game replays'):'';
    topLine.battle.sub.textContent=[v?BullbaRows.whenText(v.whenParts):'',v&&v.player,away].filter(Boolean).join(' · ');
    slot.replaceChildren();if(v&&v.vehicle)slot.appendChild(BullbaRows.vehicleTile(v.vehicle,true));
    topLine.fit();
  }
  function renderReplayMenu(files,battles){
    var menu=topLine.battle.menu;menu.replaceChildren();
    replayHeading(files);
    // 21.12 (backlog 216): with nothing open the page's screen is the list (noBattle) - the heading drops no second one
    var home=!BID&&!MAPV;topLine.battle.button.disabled=home;if(home){topLine.battle.button.title='';replayMenu(false);return;}
    function group(text){menu.appendChild(BullbaRows.node('div',text,'battle-list-group'));}
    // a row as Bullba Hits' battle row (app.js renderBattleList), battleRow
    function add(id,record,isFile){menu.appendChild(battleRow(id,record,isFile,false,function(){replayMenu(false);}));}
    menu.appendChild(sourceBar());
    // 21.12 (the Maps list): the game's maps instead of the replays
    if(MAPS_SHOWN){mapRows(menu,false,function(){replayMenu(false);});return;}
    if(files.length){group(filesLabel());files.forEach(function(f){add(f.battle||f.id,f,true);});}
    if(battles.length){group('Bullba Hits battles');battles.forEach(function(b){add(b.id,b,false);});}
    // the one row naming the open battle when its own folder's list has none (a Hits battle by its id); in another folder's
    // list it is no row at all (the heading names it; the user on 1.65)
    if(BID&&openView(files).same&&!menu.querySelector('[aria-selected=true]'))add(BID,{map:thisBattle||'This battle'},false);
    // 29.11: the vehicle and format columns as wide as the list's longest name and widest mark (hit-rows.js fitColumns)
    BullbaRows.fitColumns(menu);
  }
  // 21.12 (BACKLOG 209): the list's group name - another folder's names it
  function filesLabel() { return LIST === 'other' && SRC && SRC.name ? 'Replay files in ' + SRC.name : 'Replay files'; }
  // The folder the list shows, in the desktop program only (SRC): the game's replays or ONE other folder, and the system's
  // folder window to choose that one; the program keeps the choice. The menu's first line: two toggles (pressed: listed)
  // and the chooser. Their four states: rows.css --ctl-* (viewer.css .replay-source)
  function sourceBar(){
    var bar=BullbaRows.node('div',undefined,'replay-source');bar.setAttribute('role','group');bar.setAttribute('aria-label','Replay folder');
    function b(text,cls,title,pressed,off,act){
      var x=BullbaRows.node('button',text,cls);x.type='button';x.title=title;
      if(pressed!=null)x.setAttribute('aria-pressed',String(pressed));
      x.setAttribute('aria-disabled',String(!!off));
      x.onclick=function(e){e.stopPropagation();if(!off)act();};
      bar.appendChild(x);return x;
    }
    // the entries and their words: replay-files.js sourceEntries. The folder's chooser: the program - Windows' folder
    // window (pickFolder); the game - the page's own folder browser (browseFolder)
    var game=window.BullbaGameFolder&&BullbaGameFolder.likelyPath?BullbaGameFolder.likelyPath():null;
    var act={game:function(){useList('game');},other:function(){useList('other');},maps:showMaps,choose:function(){if(SRC&&SRC.game)browseFolder();else pickFolder();}};
    BullbaReplayFiles.sourceEntries({src:SRC,list:LIST,maps:MAPS_SHOWN,arenas:!!ARENAS,gamePath:game}).forEach(function(e){
      b(e.text,e.key==='choose'?'rs-choose':'rs-use',e.title,e.pressed,e.off,act[e.key]);
    });
    return bar;
  }
  // the list of `kind` shown (the open battle stays); the program told first, it keeps the choice
  function showList(kind){
    LIST=kind;FILES=null;battleSelect();noBattle();
    var cat=catalogue(kind),mine=function(v){if(v&&LIST===kind&&kindOf(v)===kind){FILES=v;battleSelect();noBattle();}};
    cat.first.then(mine);cat.full.then(mine,function(e){if(LIST===kind)say('The replays of this folder could not be read: '+(e&&e.message||e));});
  }
  function useList(kind){
    var maps=MAPS_SHOWN;MAPS_SHOWN=false;
    if(kind===LIST){if(maps){battleSelect();noBattle();}return;}
    // 21.12: in the game the mod keeps the switch in the program's file (the `use=` line) and lists the folder again
    if(SRC&&SRC.game){
      SAID=kind;
      if(host.canSend())host.send('bullba_hits',{action:'replayFiles',use:kind}).catch(function(e){console.warn('Bullba Hits replayFiles failed: '+e.message);});
      takeSource(Object.assign({},SRC,{use:kind}));delete CATS[LIST];showList(LIST);return;
    }
    BullbaGameFolder.replays(kind).then(function(s){if(!s)return;takeSource(s);showList(LIST);});
  }
  // ---- 21.12 (the user: "open a map, not a replay, from the list of maps, in all its variations for the modes"): the
  // menu's 'Maps' - the game's maps (web/playback/arenas.js, tools/build_arena_list.py; map-list.js rows), a row a map,
  // its modes as the row's choices; a row or a mode opens the map with no replay (#map=<arena>&mode=<gameplay>): the scene
  // the player builds for a battle on it, with no vehicles, time or team lists (body.map-only), the mode's bases and
  // spawn areas, and its own play area where the mode has one. Another mode of the open map: the page again on the same
  // camera (the objects the game shows differ by mode; the map's stored parts are reused, nothing is copied again).
  function showMaps(){if(MAPS_SHOWN)return;MAPS_SHOWN=true;battleSelect();noBattle();}
  // 21.12 (backlog 216, the user on 1.66): the tiles are map-list.js draw - the map's category, whether it is prepared on
  // this computer, its modes as a selector (a tile opens the selected mode, another mode opens at once)
  var MAPS_READY=null,mapsAsked=null,paintMaps=null;
  function mapRows(box,rich,onChoose){
    paintMaps=BullbaMapList.draw(box,{cat:ARENAS,rich:rich,open:MAPV,ready:MAPS_READY,store:localStorage,choose:function(arena,gameplay){if(onChoose)onChoose();chooseMap(arena,gameplay);}});
    mapsPrepared();
  }
  // which maps are prepared: MapBuildPage.prepared, the map builder's own two sources by its own rules; asked once, with a
  // battle or a map opening only after it is on screen - and, while the mod still checks what is stored after a client
  // update (map_raw.check_steps), again every 5 s for up to 5 minutes (the mod cannot call the page in the game)
  var mapsLooks=0;
  function mapsPrepared(){
    if(mapsAsked||!ARENAS)return;
    var more=false;
    mapsAsked=(BID||MAPV?battleOnScreen:Promise.resolve()).then(function(){return outside()?gameFolder():Promise.resolve(entryMetadata).catch(function(){});}).then(function(){
      return MapBuildPage.checking(mapSource(installedClient()));
    }).then(function(c){
      more=c;return MapBuildPage.prepared(Object.assign(mapSource(installedClient()),{arenas:ARENAS.arenas}));
    }).then(function(r){MAPS_READY=r;if(paintMaps)paintMaps(r);if(more&&++mapsLooks<=60)setTimeout(function(){mapsAsked=null;mapsPrepared();},5000);}).catch(function(e){console.warn('Bullba Replays: which maps are prepared could not be read: '+(e&&e.message||e));});
  }
  function chooseMap(arena,gameplay){
    var v=BullbaMapList.variant(ARENAS,arena,gameplay);if(!v)return;
    if(MAPV&&MAPV.arena===v.arena&&MAPV.gameplay===v.gameplay)return;
    ++choiceToken;finishMode(false);
    // the same map in another mode keeps the camera where it is
    var keep=MAPV&&MAPV.arena===v.arena&&battle?'&cam='+camWords():'';
    location.hash=(host.game?'host=game&':'')+FULL_WORDS+BullbaMapList.address(v)+keep;
    if(typeof flushOpening==='function')flushOpening();location.reload();
  }
  function camWords(){var n=function(v,d){return(+v||0).toFixed(d);};return[n(cam.tx,2),n(cam.ty,2),n(cam.tz,2),n(cam.yaw,4),n(cam.pitch,4),n(cam.dist,2)].join(',');}
  // the mode's own play area (Onslaught on five maps, arena_defs <boundingBox> under comp7): a line on the ground
  function buildModeBox(b){
    if(!b||!heightAt)return;
    var pts=[],c=[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]],[b[0],b[1]]];
    for(var i=0;i+1<c.length;i++){
      var dx=c[i+1][0]-c[i][0],dz=c[i+1][1]-c[i][1],n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/5));
      for(var k=0;k<n;k++){var x=c[i][0]+dx*k/n,z=c[i][1]+dz*k/n;pts.push(new T.Vector3(x,(heightAt(x,z)||0)+0.6,z));}
    }
    pts.push(pts[0].clone());
    var line=new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:0xf2c14e}));line.userData={modeBox:b};layers.mode.add(line);
  }
  function pickFolder(){
    MAPS_SHOWN=false;
    BullbaGameFolder.replays('pick').then(function(s){if(!s)return;var was=LIST,path=SRC&&SRC.path;takeSource(s);if(s.cancelled&&LIST===was&&SRC.path===path)return battleSelect();showList(LIST);});
  }
  // 21.12 (the user on 1.66: no way to change the folder): in the game the page's own folder browser (folder-browser.js);
  // the mod answers its looks and writes the choice into the program's file, so the program lists that folder too
  function browseFolder(){
    replayMenu(false);
    BullbaFolderBrowser.show({
      send:function(p){host.send('bullba_hits',Object.assign({action:'replayBrowse'},p)).catch(function(e){console.warn('Bullba Hits replayBrowse failed: '+e.message);});},
      read:function(){return loadData('data/replay-browse.js','replayBrowse');},
      taken:function(source){
        CHOSEN=source.path;SAID='other';MAPS_SHOWN=false;delete CATS.other;takeSource(gameSource({source:source}));showList(LIST);
        if(BID||MAPV)replayMenu(true);
      }
    });
  }
  // a word over the page (a dropped file that cannot be opened); over an open battle it goes after a while
  function say(text){var m=$('msg');m.textContent=text;m.style.display='block';if(battle)setTimeout(function(){if(m.textContent===text)m.style.display='none';},8000);}
  // a replay file dropped on the program's icon or window (its folder is now the other one): opened at once
  function openDropped(name){
    Promise.all([gameFolder(),replaySource()]).then(function(){return BullbaReplayFiles.fileEntry(readerFor('other'),name);}).then(function(r){
      if(!r.id)return say(r.why);
      if(r.id===BID&&FROM==='other')return;
      navigate(r.id,null,'other');
    },function(e){say('The replay file "'+name+'" could not be read: '+(e&&e.message||e));});
  }
  // the page's part of a drop: the file goes to the program, which takes its path from the browser and answers as for
  // the icon (onReplays); listened for only in the program
  function acceptDrops(){
    function files(e){return e.dataTransfer&&[].indexOf.call(e.dataTransfer.types||[],'Files')>=0;}
    window.addEventListener('dragover',function(e){if(!files(e))return;e.preventDefault();e.dataTransfer.dropEffect='copy';});
    window.addEventListener('drop',function(e){
      if(!files(e))return;e.preventDefault();
      var f=e.dataTransfer.files&&e.dataTransfer.files[0];
      if(!f||!/\.wotreplay$/i.test(f.name))return say('Only a World of Tanks replay file (.wotreplay) opens here.');
      if(!BullbaGameFolder.dropFile(f))say('The replay file could not be handed to Bullba Replays.');
    });
    BullbaGameFolder.onReplays(function(s){if(!s)return;var was=LIST,path=SRC&&SRC.path;takeSource(s);if(LIST!==was||SRC.path!==path)showList(LIST);else battleSelect();if(s.open)openDropped(s.open);});
  }
  // the tile's opening, its keys and its closing on a press elsewhere: the top line's own (web/topline.js)
  // A real header classification wins, including ordinary. Old prepared/index
  // labels are interpreted using the current shipped policy, never truthy-only
  // fallthrough. A row without evidence does not override a known lower source.
  function modeFor(id, prepared) {
    return BullbaReplayMode.resolve(id, fileRows(), INDEX && INDEX.battles || [], prepared || FILE);
  }
  function specialOf(id) {
    return id ? modeFor(id).special : null;
  }
  // On opening a battle of a special mode: a warning in the middle of the window, once per opening, with "Don't show
  // again" - remembered as the Settings switch 'warn on special modes' (the page's remembered settings), read before the
  // settings are applied (BullbaSettings peek) since the warning comes while the battle loads
  var modePending = null, modeAccepted = {}, choiceToken = 0, entryMetadata = null;
  function finishMode(ok) {
    var p = modePending;
    if (!p) return;
    modePending = null; $('special-warn').hidden = true;
    if (ok) {
      modeAccepted[p.key] = true;
      if ($('special-again').checked) {
        $('sw-special-warn').checked = false;
        settingStore.remember($('sw-special-warn'), false);
      }
    }
    p.resolve(ok);
  }
  function confirmMode(id, s) {
    var key = id + ':' + (s ? s.name || 'unknown' : 'standard');
    if (!s || modeAccepted[key] || !settingStore.peek($('sw-special-warn'))) return Promise.resolve(true);
    // 23.11 (outputs/reopen-audit-2026-11-23.md D6): the full-screen switch opens a new browser (no sessionStorage): the
    // acceptance comes in the state it carries (viewState 'accepted')
    if (params.accepted && params.accepted === key.replace(/[^-A-Za-z0-9_.,]/g, '_')) { modeAccepted[key] = true; return Promise.resolve(true); }
    try {
      var accepted = JSON.parse(sessionStorage.getItem('bullba-replay-accepted'));
      if (accepted && accepted.key === key) {
        sessionStorage.removeItem('bullba-replay-accepted'); modeAccepted[key] = true;
        return Promise.resolve(true);
      }
    } catch (e) {}
    finishMode(false);
    $('special-mode').textContent = s.name || 'Unidentified mode';
    $('special-again').checked = false; $('special-warn').hidden = false;
    return new Promise(function (resolve) { modePending = { key: key, resolve: resolve }; });
  }
  // before preparing (Y15, 22.11): no evidence yet is no warning yet - battleFile decides from the prepared file
  function candidateMode(id){
    var mode = modeFor(id);
    if (mode.known) return Promise.resolve(mode.special);
    return loadData('data/playback/' + id + '.js', 'playback:' + id).then(function (b) {
      return BullbaReplayMode.opening(modeFor(id, b), !!b);
    }, function () { return null; });
  }
  $('special-ok').onclick=function(){finishMode(true);};
  $('special-cancel').onclick=function(){finishMode(false);};
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&modePending){e.preventDefault();e.stopImmediatePropagation();finishMode(false);}},true);
  document.addEventListener('pointerdown',function(e){if(modePending&&!$('special-warn').contains(e.target))finishMode(false);},true);

  // ------------------------------------------------------------------ the replay limit (BACKLOG 107; 20.11, NOTEBOOK S3)
  // The mod's mode, edited only in Replays' Settings > Replay limit (one owner: the mod's replay_library; the page
  // reads data/replays.js and sends 'replayLimit' / 'replayKeep'; the rules and the words are web/replay-limit.js, shared
  // with Bullba Hits). Settings > Replays: on/off and how many; the star beside the battle choice keeps the open battle's
  // replay forever or puts it back under the limit - only a replay the limit holds under the mod's name, named by its
  // HITS battle id (a replay file's 'f-' id is never the mod's: the star says why and stays disabled). The ★ in the list
  // takes the mod's word for a battle it holds (the replay-files list is read once per opening and goes stale after a
  // press) and the file's folder otherwise. Read every REPLAY_EVERY ms in the game, every FALLBACK_MS while a press waits
  // for the mod's file to agree (BullbaReplayLimit.WAIT); outside the game once.
  var RL = window.BullbaReplayLimit, replayView = null, replayAsked = {}, replayStamp = '', replayTimer = null, REPLAY_EVERY = 2000;
  // the removed game modes' answers shown at once ({group id: {answer, at, from: the group's status then}}), as replayAsked
  var retireAsked = {};
  function replayKind(id, fileOnly) { return RL.kind(replayView, replayAsked, id, fileOnly); }
  // a battle's replay kept forever: the mod's word for an id it knows, else `fallback` (a replay file's folder)
  function keptForever(id, fallback) { var k = id ? replayKind(id) : ''; return k && k !== 'none' ? k === 'kept' : !!fallback; }
  function limitEls() { return { on: $('replay-limit-on'), number: $('replay-limit'), label: $('replay-limit-label') }; }
  // data/replays.js through a script of its own, removed once read (this page reads it for as long as it is open)
  function replaysFile() {
    return new Promise(function (ok, fail) {
      delete received.replays;
      var s = document.createElement('script');
      s.onload = function () { s.remove(); if ('replays' in received) { var v = received.replays; delete received.replays; ok(v); } else fail(new Error('not a data file: data/replays.js')); };
      s.onerror = function () { s.remove(); fail(new Error('cannot load data/replays.js')); };
      s.src = BASE + 'data/replays.js?read=' + Date.now(); document.head.appendChild(s);
    });
  }
  function replaysRead() {
    return replaysFile().then(function (v) {
      if (!v || typeof v !== 'object') return;
      var stamp = JSON.stringify(v); if (stamp === replayStamp) return; replayStamp = stamp; replayView = v;
      Object.keys(replayAsked).forEach(function (id) { if (replayKind(id, true) === (replayAsked[id].keep ? 'kept' : 'rolling')) delete replayAsked[id]; });
      (v.review || []).forEach(function (g) { var id = RL.reviewId(g); if (retireAsked[id] && g.status !== retireAsked[id].from) delete retireAsked[id]; });
      replayPaint(); battleSelect();
    }, function () {});
  }
  function replayPoll() {
    clearTimeout(replayTimer); replayTimer = null;
    replaysRead().then(function () {
      // a press the mod's file never confirmed shows the file's word again after its wait
      var late = Object.keys(replayAsked).filter(function (id) { return Date.now() - replayAsked[id].at >= RL.WAIT; });
      late.forEach(function (id) { delete replayAsked[id]; });
      var lateRetire = Object.keys(retireAsked).filter(function (id) { return Date.now() - retireAsked[id].at >= RL.WAIT; });
      lateRetire.forEach(function (id) { delete retireAsked[id]; });
      if (late.length || lateRetire.length) { replayPaint(); battleSelect(); }
      if (host.canSend()) replayTimer = setTimeout(replayPoll, Object.keys(replayAsked).length + Object.keys(retireAsked).length ? FALLBACK_MS : REPLAY_EVERY);
    });
  }
  function replayPaint() { RL.paint(limitEls(), replayView, host.canSend(), '• '); keepPaint(); reviewPaint(); }
  // Settings > Replays: the removed game modes under the limit, and the top line's mark on Settings while one asks
  function reviewPaint() {
    var box = $('replay-review'); if (!box) return;
    RL.paintReview(box, replayView, host.canSend(), '• ', retireAsked, sendRetire);
    var marked = RL.marked(replayView);
    topLine.setMark(marked ? 'settings' : null, marked ? '• Marked: a game update removed a game mode; its files can go to the recycle folder, below under Replays' : null);
  }
  function sendRetire(answer, id) {
    if (!host.canSend()) return reviewPaint();
    var g = (replayView && replayView.review || []).filter(function (x) { return RL.reviewId(x) === id; })[0];
    retireAsked[id] = { answer: answer.answer, at: Date.now(), from: g ? g.status : '' };
    host.send('bullba_hits', Object.assign({ action: 'replayRetire' }, answer)).catch(function (e) { console.warn('Bullba Hits replayRetire failed: ' + e.message); });
    reviewPaint(); replayPoll();
  }
  // the open battle's star: what it can do, or why it cannot
  function keepPaint() {
    var b = $('keep-replay'), live = host.canSend(), n = RL.limit(replayView), k = BID ? replayKind(BID) : '', tip, kept, active = false;
    if (k === 'kept' || k === 'rolling') { kept = k === 'kept'; active = live; tip = RL.keepTip(k, n, live); }
    else {
      var f = BID ? fileRows().filter(function (x) { return x.id === BID || x.battle === BID; })[0] : null;
      kept = !!(f && f.kept && !f.battle);
      tip = RL.offTip(!BID ? 'noBattle' : !replayView ? 'unknown' : f && !f.battle ? (f.kept ? 'keptFile' : 'file')
        : k === 'removed' ? 'removed' : k === 'stream' ? 'stream' : k === 'game' ? 'game' : 'none', n, live);
    }
    b.textContent = kept ? '★' : '☆';
    b.classList.toggle('on', !!kept); b.setAttribute('aria-pressed', String(!!kept));
    b.setAttribute('aria-disabled', String(!active)); b.title = RL.join(tip, '• ');b.setAttribute('aria-label',kept?'Return replay to replay limit':'Keep replay forever');
  }
  function toggleKeep(id) {
    id=typeof id==='string'?id:BID;
    var k = id ? replayKind(id) : ''; if ((k !== 'kept' && k !== 'rolling') || !host.canSend()) return;
    var keep = k !== 'kept'; replayAsked[id] = { keep: keep, at: Date.now() };
    host.send('bullba_hits', { action: 'replayKeep', battleId: id, keep: keep }).catch(function (e) { console.warn('Bullba Hits replayKeep failed: ' + e.message); });
    battleSelect(); replayPoll();
  }
  function sendLimit() {
    if (!host.canSend()) return replayPaint();
    var want = RL.asked(limitEls(), replayView); if (!want) return replayPaint();
    replayView = RL.assume(replayView, want);   // shown at once; the mod's file says it again
    host.send('bullba_hits', Object.assign({ action: 'replayLimit' }, want)).catch(function (e) { console.warn('Bullba Hits replayLimit failed: ' + e.message); });
    replayPaint(); battleSelect();
  }
  $('keep-replay').onclick = toggleKeep;
  $('replay-limit').onchange = sendLimit;
  $('replay-limit-on').onchange = sendLimit;
  replayPaint(); replayPoll();

  // ------------------------------------------------------------------ full screen (R5, BACKLOG 110, 20.11)
  // The top line's full-screen button. Outside the game: the page's own full screen (the Fullscreen API; Esc or the button
  // leaves it). In the game the window's frame cannot be taken off, so the mod reopens this page in the client's frameless
  // full-screen view (presentation.enter_fullscreen) and back in the window (leave_fullscreen); the page is loaded again
  // there, so what it shows travels in the fragment the mod gives it: battle, time, camera, speed, play/pause, the followed
  // vehicle, the open shots panel (viewState; restoreView applies it once the battle is built). In that view (#view=full)
  // the page has its own close button; Esc leaves the full screen (the page's key, and the view's own Esc in the mod).
  // 23.12 (BACKLOG 244): #by=new - the trial's view of the game, of the full screen (presentation.new_view_opens) or of the
  // window (new_window.py); both words are the mod's and stay in every address the page gives itself
  var FULL_VIEW = params.view === 'full', NEW_VIEW = params.by === 'new', FULL_WORDS = (FULL_VIEW ? 'view=full&' : '') + (NEW_VIEW ? 'by=new&' : '');
  function viewState() {
    // 21.12 (the Maps list): an opened map - its arena and mode, and the camera
    if (MAPV) return BullbaMapList.address(MAPV) + (battle ? '&cam=' + camWords() : '');
    var parts = ['battle=' + encodeURIComponent(BID || '')].concat(FROM === 'other' ? ['from=other'] : []), n = function (v, d) { return (+v || 0).toFixed(d); };
    if (battle) {
      parts.push('at=' + n(t, 2), 'cam=' + [n(cam.tx, 2), n(cam.ty, 2), n(cam.tz, 2), n(cam.yaw, 4), n(cam.pitch, 4), n(cam.dist, 2)].join(','),
        'speed=' + speed, 'play=' + (playing ? 1 : 0));
      if (follow) parts.push('follow=' + follow.v.id);
      Object.keys(modeAccepted).forEach(function (k) { if (k.indexOf(BID + ':') === 0) parts.push('accepted=' + k.replace(/[^-A-Za-z0-9_.,]/g, '_')); });   // in the mod's state words (presentation.VIEW_STATE)
      var open = panel && panel.shown(); if (open != null) parts.push('panel=' + open);
      if (open != null && panel.filter() !== 'all') parts.push('dir=' + panel.filter());   // the panel's filter (U1, 20.11)
      // the shot view's shot (21.11, BACKLOG 118): the view opens on it again (openShotParam)
      var sp = openShot();
      if (sp) parts.push('shot=' + BullbaShotRoute.encode(sp));
    }
    return parts.join('&');
  }
  // the shot view's shot now, in shotParam's words (its focus: the open panel's vehicle), or null
  function openShot() {
    var row = shotView && shotView.active() ? shotView.row() : null, open = panel && panel.shown();
    return row ? shotParam(row, open != null ? open : null) : null;
  }
  // Cross-page shot links and carried full-screen state share one resolver.
  // Recorded tracer ID wins; legacy timing must identify a single shot group.
  // Missing or ambiguous links leave the current view alone and explain why.
  function openShotParam() {
    if(!params.shot)return;
    function unavailable(reason){$('msg').textContent=reason;$('msg').style.display='block';}
    var route=BullbaShotRoute.parse(params.shot);
    if(!route){unavailable('The shot link is invalid; no shot was selected.');return;}
    var focus=fxById[route.focus]?route.focus:fxById[route.target]?route.target:route.attacker;
    var result=BullbaShotRoute.match(BullbaShotsPanel.rows(battle,focus),route,battle.meta&&battle.meta.serverStart);
    if(!result.row||!result.row.shot){unavailable(result.reason||'This hit has no recorded tracer; no shot episode was selected.');return;}
    $('msg').style.display='none';
    var f=fxById[focus];
    if(f){var side=f.role==='enemy'?'enemy':'own';shotsPanel().open(focus,$('list-'+side),side);}
    var sv=shotViewer();
    if(sv){setFollow(null);sv.open(result.row);}
  }
  // the carried state back, once (the battle built and the remembered settings applied)
  function restoreView() {
    if (!battle || (params.at == null && params.cam == null)) return;
    var at = +params.at;
    if (params.at != null && isFinite(at)) { t = Math.min(tEnd, Math.max(0, at)); $('slider').value = t; }
    var c = String(params.cam || '').split(',').map(Number);
    if (c.length === 6 && c.every(isFinite)) {
      setFollow(null);
      cam.tx = c[0]; cam.ty = c[1]; cam.tz = c[2]; cam.yaw = c[3]; cam.pitch = c[4]; cam.dist = c[5]; cam.tyGoal = null; camSnap();
      if (heightAt) cam.tyOff = cam.ty - heightAt(cam.tx, cam.tz);
    }
    if (SPEEDS.indexOf(+params.speed) >= 0 && +params.speed !== speed) { var v = $('speed-value'); v.value = params.speed; v.dispatchEvent(new Event('change')); }
    var f = params.follow != null ? fxById[+params.follow] : null;
    if (f) setFollow(f);
    var p = params.panel != null ? fxById[+params.panel] : null;
    if (p) { var side = p.role === 'enemy' ? 'enemy' : 'own'; if (params.dir) shotsPanel().filter(String(params.dir)); shotsPanel().open(p.v.id, $('list-' + side), side); }
    if ((params.play === '1') !== playing) togglePlay();
  }
  // 21.12: outside the game the top line's one way (topline.js toggleOutsideFull: the program's window, else the browser's)
  function fullOn() { return FULL_VIEW || BullbaTopLine.outsideFull(); }
  function fullLook() { topLine.setWindow({ full: fullOn(), live: host.canSend() }); }
  function toggleFull() {
    if (host.game) {
      if (!host.canSend()) return;
      host.send('bullba_hits', { action: 'fullscreen', page: 'replays', on: !FULL_VIEW, state: viewState() }).catch(function (e) { console.warn('Bullba Hits fullscreen failed: ' + e.message); });
      return;
    }
    BullbaTopLine.toggleOutsideFull().then(fullLook, function (e) { console.warn('Full screen refused: ' + e.message); });
  }
  function closeFull() {
    if (host.game && host.canSend()) host.send('bullba_hits', { action: 'fullscreen', page: 'replays', on: false, close: true }).catch(function (e) { console.warn('Bullba Hits close failed: ' + e.message); });
  }
  BullbaTopLine.watchOutsideFull(fullLook);
  // Esc in the game's full-screen view: back to the window (outside the game the browser's own Esc leaves its full screen)
  window.addEventListener('keydown', function (e) { if (FULL_VIEW && e.key === 'Escape') { e.preventDefault(); toggleFull(); } });
  // the mod's Esc (the view's own key) reopens the window with the last state the page told: told every 2 s when changed
  var toldState = '';
  if (FULL_VIEW) setInterval(function () {
    if (!battle || !host.canSend() || costRun) return;   // the cost run's moments are not the player's
    var s = viewState(); if (s === toldState) return; toldState = s;
    host.send('bullba_hits', { action: 'viewState', page: 'replays', state: s }).catch(function () {});
  }, 2000);
  fullLook();
  // what only the game gives (Settings > Load: picture size, pictures a second; the readout's game fps) shown only there
  [].forEach.call(document.querySelectorAll('[data-in-game]'), function (el) { el.hidden = !host.canSend(); });
  // the trial's window: where in the page a button went down, beside where the game had its mouse (new_window.py say_click)
  if (NEW_VIEW && !FULL_VIEW && host.canSend()) document.addEventListener('pointerdown', function (e) {
    host.send('bullba_hits', { action: 'windowClick', report: { x: Math.round(e.clientX), y: Math.round(e.clientY), w: window.innerWidth, h: window.innerHeight } }).catch(function () {});
  }, true);
  // the stored window step (one for both pages, web/topline.js) told to the mod once at the start, as Hits does
  if (host.canSend()) host.send('bullba_hits', { action: 'windowSize', step: BullbaTopLine.windowStep() }).catch(function () {});
  // Opened with no battle (the viewer's own button): round 14 (the user, 19.11) - one list only, the selector at the top;
  // the separate panel of replays is gone (its rows, buttons with overflow:hidden in a flex column of 1200+ entries,
  // shrank to empty strips). The message in the middle points at the selector.
  function noBattle() {
    // 21.12 (backlog 216): the one list of the screen - the source line (sourceBar) above, the tiles scrolling under it
    var frame = $('replay-home'), home = $('replay-home-list');
    if (BID || MAPV) { frame.hidden = true; return; }
    frame.hidden = false; $('replay-home-source').replaceChildren(sourceBar()); home.replaceChildren();
    if (MAPS_SHOWN) { $('msg').textContent = ''; home.hidden = false; home.setAttribute('aria-label', 'Maps'); mapRows(home, true); return; }
    var files = fileRows(), n = files.length + BATTLES.length;
    $('msg').textContent = n ? '' : (FILES ? (LIST === 'other' && SRC ? 'No replays in "' + (SRC.path || SRC.name) + '".' : 'No replays in the game\'s replays folder yet.') : 'Reading the replays folder...');
    // 23.11: with no battle open, the battles as rich tiles (battleRow), the menu's lists in its order
    home.setAttribute('aria-label', 'Battles'); home.hidden = !n;
    function group(text) { home.appendChild(BullbaRows.node('div', text, 'battle-list-group')); }
    if (files.length) { group(filesLabel()); files.forEach(function (f) { home.appendChild(battleRow(f.battle || f.id, f, true, true)); }); }
    if (BATTLES.length) { group('Bullba Hits battles'); BATTLES.forEach(function (b) { home.appendChild(battleRow(b.id, b, false, true)); }); }
    BullbaRows.fitColumns(home);
  }
  function choose(id, shot) {
    if (!/^[-a-zA-Z0-9_]{1,100}$/.test(id)) return;
    var token = ++choiceToken;
    finishMode(false); $('sel-battle').value = BID;
    if (id === BID) { if(shot){params.shot=shot;openShotParam();} return; }
    Promise.resolve(entryMetadata).then(function () { return candidateMode(id); }).then(function (s) {
      if (token !== choiceToken) return false;
      return confirmMode(id, s).then(function (ok) {
        if (!ok || token !== choiceToken) return;
        try { sessionStorage.setItem('bullba-replay-accepted', JSON.stringify({ key: id + ':' + (s ? s.name || 'unknown' : 'standard') })); } catch (e) {}
        navigate(id, shot);
      });
    });
  }
  function navigate(id, shot, from){
    // 21.12 (BACKLOG 209): a replay of the other folder's list opens from there (from=other)
    if (!from) from = LIST === 'other' && fileRows().some(function (f) { return (f.battle || f.id) === id; }) ? 'other' : 'game';
    // R5: a battle chosen in the game's full-screen view stays in it (the mod's view=full kept)
    location.hash = (host.game ? 'host=game&' : '') + FULL_WORDS + 'battle=' + encodeURIComponent(id) + (from === 'other' ? '&from=other' : '') + (shot?'&shot='+encodeURIComponent(shot):'');
    if (typeof flushOpening === 'function') flushOpening(); location.reload();
  }
  // the replay files: data/replay-files.js as it is now, at once (a missing one is left unread). 23.11
  // (outputs/reopen-audit-2026-11-23.md D2: every open waited for the mod's scan first, and the battle with it): in the game the
  // mod reads their headers again meanwhile ('replayFiles', a cached scan) and the file is read again a little later -
  // `later(files)` gets it when it differs (the selector repainted)
  var FILES_AGAIN = [1500, 5000, 15000];
  function loadFiles(later) {
    // 17.12: outside the game the replays folder itself; 18.12 (BACKLOG 189): the mod's saved list at once (its tiles
    // before the folder is even allowed), then the catalogue reconciled with the folder (catalogue): the known files,
    // then the added and changed ones - `later` gets each
    if (outside()) {
      // 21.12 (BACKLOG 209): the folder the program lists (the game's, or another one: its own list only, no saved one)
      return replaySource().then(function (s) {
        var kind = LIST, cat = catalogue(kind), latest = null;
        var take = function (v) { if (v && v !== latest && LIST === kind) { latest = v; if (later) later(v); } };
        cat.first.then(take);
        cat.full.then(take, function (e) { console.warn('Bullba Replays: the replays folder could not be read: ' + (e && e.message || e)); });
        if (s) acceptDrops();
        if (s && s.open) openDropped(s.open);
        if (kind === 'other') return cat.first;
        // 18.12 (BACKLOG 199): until the folder is allowed the mod's saved list with what this browser's own store learnt
        // of the folder (replay-files.js before) - a battle the mod never saw, already opened here, stays listed
        return loadData('data/replay-files.js', 'replayFiles').catch(function () { return null; }).then(function (saved) {
          if (latest) return latest;
          return BullbaReplayFiles.before(saved).catch(function () { return saved; }).then(function (known) { return latest || known || cat.first; });
        });
      });
    }
    // 21.12 (BACKLOG 209): in the game the folder the program's file names first (replaySource: the mod's list of the
    // other folder), then that folder's list - the mod lists both folders on 'replayFiles'
    return (inGameList() ? replaySource() : Promise.resolve(null)).then(function () {
      var kind = LIST, file = kind === 'other' ? OTHER_FILE : ['data/replay-files.js', 'replayFiles'];
      var now = loadData(file[0], file[1]).catch(function () { return null; });
      if (!host.canSend()) return now;
      host.send('bullba_hits', { action: 'replayFiles' }).catch(function (e) { console.warn('Bullba Hits replayFiles failed: ' + e.message); });
      now.then(function (first) {
        var seen = JSON.stringify(first);
        FILES_AGAIN.forEach(function (ms) {
          setTimeout(function () {
            loadData(file[0], file[1]).then(function (f) {
              if (kind === 'other' && !(f = otherNow(f))) return;
              if (kind === 'other' && f) { takeSource(gameSource(f)); ownOther(f); if (LIST !== kind) return battleSelect(); }
              var j = JSON.stringify(f); if (j !== seen) { seen = j; if (later) later(f); }
            }, function () {});
          }, ms);
        });
      });
      return now;
    });
  }
  $('sel-battle').onchange = function () { choose(this.value); };

  // ------------------------------------------------------------------ remembered settings
  // Every control of the settings panel, the destruction panel's outline switch and the speed: one localStorage object
  // of this page through the pages' one store (web/settings-store.js, as Viewer.html keeps its own); restored once the
  // scene is built (each control's own handler runs), the defaults are this page's HTML.
  // version 2 (round 14): the sky's default turned to off and its switch moved to the top line - a box of version 1 holds
  // the sky as the old default left it (every control is written), so its sky value is dropped and the new default holds
  // version 3 (20.11, the user on 1.14): the sky's default turned to on - the same: a box of an older version holds the sky
  // off as that default wrote it (not told apart from a choice), so it is dropped once and the new default holds
  BullbaSettings.impact.bind($('impact-color'));
  // Before a battle loads the other controls still carry their HTML defaults;
  // the shared preference is already live, including on the replay-list page.
  $('reset-settings').onclick = function () { BullbaSettings.impact.reset(); };
  // version 4 (22.11, the user): the sky's default back to off - a remembered sky is dropped once, as for version 3
  // version 5 (23.11, the user): light 0.29 and panel opacity 0.55 by default - their remembered values dropped once
  // version 6 (27.11, the user): the "smooth camera" checkbox became the "mouse smoothing" select - a remembered unchecked
  // box is its 'off', a checked one 'current'; and the vehicle brightness defaults to 1.5 - the remembered 1 the old
  // default wrote (every save writes every control) is dropped once
  // version 7 (28.11 after 1.39, the user): the foliage slider turned round - it was the see-through share (0 solid), it is the
  // drawn share (1 whole): a remembered value v reads 1 - v, the same picture
  // version 8 (29.11, the user on 1.42): the sky's default back to off - 1.42 wrote every control, so a stored 'game' in a
  // box of version 7 is not told apart from the default it was; it is dropped once and the new default holds. A stored
  // 'drawn' or 'off' was the user's own choice (1.42 defaulted to game, the boxes before it had no sel-sky) and is kept
  // version 9 (29.11 after 1.44, the user): the top line's surroundings switch, off by default - a box of an older version
  // with a sky on (a stored 'drawn' or 'game' that the earlier steps kept) gets the switch on, its sky choice and the
  // rest of the block kept; any other box the default off. The fog's density `rng-fog` changed its meaning (1.44: an
  // extinction per metre on a log scale; now the fog's strength at full) - a stored value is dropped once, the new
  // default holds. The horizon haze slider `rng-sky-haze` is gone (the fog's elevation rule on the sky covers it) - its
  // stored value is dropped at any version, below
  // version 10 (30.11 after 1.45, the user): his tuned fog is the sliders' starting values (sky.js) - a stored value
  // equal to the old starting value (sky.js OLD_DEFAULTS) cannot be told from the default every save wrote: it is dropped
  // once and the new starting value holds; a value the player moved is kept. The Map settings' two sets (surroundSets)
  // live in the box's `sets`, beside its values: a box without them is the first run (surroundOpen)
  // settingsRead (tests/test_playback_settings.cjs reads it from here to the "end settingsRead" line)
  function settingsRead(box) {
    var v = box && box.values && typeof box.values === 'object' ? box.values : null;
    if (v && !(box.v >= 4)) { v = Object.assign({}, v); delete v['sw-sky']; }
    if (v && !(box.v >= 5)) { v = Object.assign({}, v); delete v['rng-light']; delete v['rng-panel-a']; }
    if (v && !(box.v >= 6)) {
      v = Object.assign({}, v);
      if (typeof v['sw-smooth-cam'] === 'boolean' && !Object.prototype.hasOwnProperty.call(v, 'mouse-smoothing')) v['mouse-smoothing'] = v['sw-smooth-cam'] ? 'current' : 'off';
      delete v['sw-smooth-cam']; delete v['rng-vbright'];
    }
    if (v && !(box.v >= 7) && v['rng-foliage'] != null && isFinite(+v['rng-foliage'])) {
      v = Object.assign({}, v); v['rng-foliage'] = String(Number((1 - Math.max(0, Math.min(1, +v['rng-foliage']))).toFixed(2)));
    }
    if (v && !(box.v >= 8) && v['sel-sky'] === 'game') { v = Object.assign({}, v); delete v['sel-sky']; }
    if (v && !(box.v >= 9)) {
      v = Object.assign({}, v); delete v['rng-fog'];
      if (!Object.prototype.hasOwnProperty.call(v, 'sw-surround')) v['sw-surround'] = v['sel-sky'] === 'drawn' || v['sel-sky'] === 'game';
    }
    if (v && !(box.v >= 10)) {
      v = Object.assign({}, v);
      Object.keys(BullbaSky.OLD_DEFAULTS).forEach(function (k) { if (v[k] != null && v[k] !== '' && +v[k] === BullbaSky.OLD_DEFAULTS[k]) delete v[k]; });
    }
    // 22.12, version 11: the far relief switch rules under every look and is on by default; before, it counted only with the
    // custom look, so what is stored beside another look was never his choice
    if (v && !(box.v >= 11) && box.fogLook !== 'custom') { v = Object.assign({}, v); delete v['sw-far']; }
    // 22.12, version 12: object detail off by default (the user), so what 1.70 stored (its default, 100) goes; the far forest is
    // a density now, its old switch turned off = none
    if (v && !(box.v >= 12)) { v = Object.assign({}, v); delete v['rng-detail']; if (v['sw-far-flora'] === false) v['rng-far-flora'] = '0'; delete v['sw-far-flora']; }
    // 29.11 (the user on 1.40), any version: the controls taken off the page - the layer switches (a layer is always drawn),
    // the marker opacity (the markers are drawn whole) and the destruction list's switch - and (29.11, the user on 1.41) the
    // client delay switch (the delay is always on; a stored "off" must not turn it off) are dropped from what was stored, so no stored value of theirs
    // is ever read (the store restores only the page's controls anyway; this makes it hold for any later control too);
    // 29.11 after 1.44 the horizon haze slider too
    // 23.12, version 13: pictures a second goes by itself in the game ("auto"); 1.73 stored its default 60 with every save,
    // which cannot be told from a choice - dropped once; a 40 or 30 was chosen and stays
    if (v && !(box.v >= 13) && v['sel-rate'] === '60') { v = Object.assign({}, v); delete v['sel-rate']; }
    // 24.12, version 14: 30 by default (the user: auto looks torn); 1.74 and 1.75 stored their default 'auto' with every save
    if (v && !(box.v >= 14) && v['sel-rate'] === 'auto') { v = Object.assign({}, v); delete v['sel-rate']; }
    if (v) { v = Object.assign({}, v); Object.keys(v).forEach(function (k) { if (/^ly-/.test(k) || k === 'rng-marker-a' || k === 'sw-destr' || k === 'sw-delay' || k === 'rng-sky-haze') delete v[k]; }); }
    return v;
  }
  // end settingsRead
  var settingStore = BullbaSettings.bind({ key: 'bullba-playback-settings', version: 14,
    read: settingsRead,
    extra: function () { var o = surroundSets ? { sets: surroundSets } : {}; o.fogLook = fogLooks.wanted(); return o; },
    // a control the MOD owns (data-mod-setting: the replay limit) is shown from its file, never remembered or reset here
    // (29.11 after 1.44: the sky choice is inside #settings now; the top line's surroundings switch named instead)
    controls: [].slice.call(document.querySelectorAll('#settings input[id]:not([data-mod-setting]):not([data-shared-setting]), #settings select[id]:not([data-shared-setting]):not(#sel-fog-look), #sw-surround, #rng-foliage, #rng-tint, #sw-flash, #speed-value, #sv-aim-circle')),
    own: settingOwn });
  // Z12: the panel opacity holds from the first paint, the battle list page with no battle too (restore comes after the map)
  (function () { ['rng-panel-a', 'rng-tile-k'].forEach(function (id) { var pa = $(id); pa.value = settingStore.peek(pa); pa.oninput(); }); })();

  // ------------------------------------------------------------------ start
  var mapData, battleInfo = null, openedInfo = null;
  function paintGap() { return new Promise(function (ok) { requestAnimationFrame(function () { setTimeout(ok, 0); }); }); }
  var loadStart = performance.now(), openMarks = {};   // openMarks: ms from loadStart at which each step of an opening ended (report)
  Promise.resolve().then(function () {
    BID = params.battle || '';
    // 21.12 (the Maps list): #map=<arena>&mode=<gameplay> with no battle - that map opened with no replay
    if (!BID && (MAPV = BullbaMapList.parse(params, ARENAS))) { MAPS_SHOWN = true; document.body.classList.add('map-only'); }
    // the selector is filled beside the load, whatever becomes of it: another battle can be chosen from an error too
    battleSelect(null);
    entryMetadata=Promise.all([loadData('data/index.js', 'index').then(battleSelect, function () {}),loadFiles(function (f) { if (kindOf(f) !== LIST) return; FILES = f; battleSelect(); noBattle(); }).then(function (f) { if (f && kindOf(f) !== LIST) return; FILES = f; battleSelect(); }),
      loadData('data/vehicles.js', 'vehicles').then(function (c) { NAMES = BullbaRows.vehicleNamer(c && c.vehicles); battleSelect(); }, function () {})]);
    // an opened map: no battle file and no replay - its map alone (outside the game through the game folder's reader)
    if (MAPV) { MAP = 'map-' + MAPV.arena + '-' + MAPV.gameplay; return (outside() ? gameFolder() : entryMetadata.catch(function () {})).then(function () { return { mapOnly: true }; }); }
    if (!BID) { window.__list = true; noBattle(); return new Promise(function () {}); }
    if (!/^[-a-zA-Z0-9_]{1,100}$/.test(BID)) throw new Error('No battle named.');
    MAP = BID;
    var openingToken = choiceToken;
    return entryMetadata.then(function () {
      if (openingToken !== choiceToken) throw { cancelled: true };
      return candidateMode(BID);
    }).then(function (s) {
      if (openingToken !== choiceToken) throw { cancelled: true };
      return confirmMode(BID, s);
    }).then(function (ok) {
      if (!ok || openingToken !== choiceToken) throw { cancelled: true };
      return battleFile(BID, openingToken);
    });
  }).then(function (info) {
    if (info.mapOnly) return { battle: BullbaMapList.battle(MAPV) };   // 21.12: the stand-in battle of an opened map
    if (info.error) throw new Error(info.error);
    openedInfo = info; openMarks.file = performance.now() - loadStart;
    $('msg').textContent = 'Opening the replay...';   // 23.11 (D1): battle-page.js says "Reading the replay..." only when it decodes it
    return battleBuilt(info);
  }).then(function (r) {
    var b = r.battle;
    battleInfo = r.info; openMarks.battle = performance.now() - loadStart;
    store['battle:' + BID] = b;
    // 23.11 (outputs/reopen-audit-2026-11-23.md D1): every open said "Building the map..." though a reopen only reads the stored
    // map; mapbuild-page.js says "Building the map..." on its build path alone
    $('msg').textContent = 'Loading the map...';
    var raw = {};
    return Promise.all([jsMap(b).then(function (x) { openMarks.map = performance.now() - loadStart; return x; }), (MAPV ? Promise.resolve({}) : vehiclesFor(b, raw)).then(function (m) {
      openMarks.vehicles = performance.now() - loadStart;
      store['vehicles:' + BID] = m;
      if (r.effects) return r.effects(raw);
      // 23.11 (D5): the stored battle's hits were placed without a vehicle file that is there now: the battle is built again
      if (!(r.lacked || []).some(function (k) { return m[k] && m[k].model; })) return;
      // 18.12 (BACKLOG 189): only its hit points placed again, from the inputs kept with it (no decode); a battle stored
      // before they were kept is built again as before
      if (r.refresh) { openMarks.refreshed = true; return r.refresh(raw); }
      return battleBuilt(openedInfo, true).then(function (r2) { store['battle:' + BID] = r2.battle; battleInfo = r2.info; return r2.effects && r2.effects(raw); });
    })]);
  }).then(function () {
    var tLoaded = performance.now();
    mapData = store['map:' + MAP]; battle = store['battle:' + BID];
    var models = store['vehicles:' + BID];
    $('mapname').textContent = mapData.title + ' (' + battle.meta.gameplay + ')' + (battle.meta.dateTime ? ' ' + battle.meta.dateTime : '');
    thisBattle = [battle.meta.dateTime, mapData.title].filter(Boolean).join(' · ');
    var thisOpt = $('sel-battle').querySelector('option[data-this]'); if (thisOpt) thisOpt.textContent = thisBattle; replayHeading(fileRows());
    // 23.11 (outputs/reopen-audit-2026-11-23.md D3: one frame of 1.2-1.8 s on every reopen): the scene's build steps with a
    // painted frame between them (paintGap), so the page shows what it does instead of freezing in one long frame
    $('msg').textContent = 'Building the scene...';
    return paintGap().then(function () {
      setupHaze();  // before any material compiles (it patches three.js's fog chunks)
      buildTerrain(mapData.terrain); buildFar(mapData.far, mapData.backdrop, mapData.farFlora); return paintGap();
    }).then(function () { buildVisual(mapData.visual, mapData.atlas); buildBackdrop(mapData.backdrop); return paintGap();
    }).then(function () {
      buildObjects(mapData.objects);
      setObjectsMode(mapData.visual ? 'visual' : 'collision');
      buildTrees(mapData.trees); return paintGap();
    }).then(function () {
    setGround(mapData.terrain.groundDefault);
    setSun(1);
    setRelief('game');
    buildLight();
    setLight(true, null);
    setGround('g5global');
    setGrain(true, null); setDecals(true);
    setShadowQuality('sharp');
    buildWater(mapData.water);
    var ownTeam = buildVehicles(battle, models);
    buildMode(mapData.mode, ownTeam);
    if (MAPV) buildModeBox(MAPV.box);   // 21.12: an opened map's mode with a play area of its own
    shots = battle.shots;
    dEvents = battle.destruction || [];
    var own = battle.vehicles.filter(function (v) { return v.own; })[0];
    vehicles.forEach(function (r) { shotColors[r.v.id] = r.role === 'enemy' ? [1, 0.45, 0.35] : (r.role === 'own' ? [1, 0.9, 0.4] : [0.7, 1, 0.6]); });
    vehicles.forEach(function (r) { fxById[r.v.id] = r; });
    buildPoints(battle);   // 13.12: after fxById - a capture's and a strike's team colour comes from the vehicle's record
    computeMuzzles();
    fxHits = battle.hits || []; fxMuzzles = battle.muzzles || [];
    // the table of shots and hits takes the hits' contact points from here on (shots-panel.js linkHits builds it again)
    Object.defineProperty(battle, 'contactAt', { value: hitContact, enumerable: false, configurable: true });
    buildDamage(); buildMarks(); hitsOn = true; $('sw-hits').checked = hitsOn;
    tEnd = battle.meta.end;
    var p3 = battle.meta.periods.filter(function (p) { return p[1] === 3; })[0];
    tBattle = p3 ? p3[0] : 0;
    $('slider').max = tEnd; t = tBattle;
    buildDestrPulses();
    setFoliage(null);
    setVehicleColor();  // round 14: before the tint and the halo (the halo takes the model's colour)
    setTeamTint(null);  // round 13: the slider's value (its default or the remembered one)
    setHalo(true, null);
    // 29.11: the HTML's default choice (off, after the user on 1.42); the remembered value comes with restore
    setHaze(true); setSky(([].filter.call($('sel-sky').options, function (o) { return o.defaultSelected; })[0] || {}).value);
    resize(); renderList(true);
    var startKind = startView(own);
    var tBuilt = performance.now();
    $('msg').style.display = 'none';
    requestAnimationFrame(frame);
    return Promise.all(plantTexLoads).then(function () {
      buildImpostors(mapData.trees.kinds);
      surroundSets = surroundOpen(settingStore);  // 30.11 after 1.45: the Map settings' two sets, before restore applies the stored ones
      settingStore.restore();  // runs every control's handler, the crowns' setCrowns among them
      ownLooksPoll();
      fogLookPick(settingStore.field('fogLook'));  // 03.12: the fog look chosen (a slot drawn once the looks file has it; 19.12: nothing stored = default)
      // 21.11, once: a remembered foliage of exactly 0.8 is the shot view's forced value saved by the defect above, not a choice
      // (a drawn share since 28.11 after 1.39: that 0.8 see-through reads 0.2 here, the solid 0 it stood for 1)
      try { if (!localStorage.getItem('bullba-foliage-fix') && Math.abs(+$('rng-foliage').value - 0.2) < 1e-6) { setFoliage(1); settingStore.remember($('rng-foliage'), 1); }
        localStorage.setItem('bullba-foliage-fix', '1'); } catch (e) {}
      $('reset-settings').onclick = function () { fogLookPick(null); settingStore.reset(); BullbaSettings.impact.reset(); surroundSets = { off: surroundStart('off'), on: surroundStart('on') }; };
      restoreView();  // R5: the state the full-screen switch carried (time, camera, speed, play, follow, panel)
      warmPrograms();  // 23.11: the shaders of what appears later compiled now, not at its first sight
      openShotParam();  // 21.11 (BACKLOG 118): a shot carried by Hits' link or by that state
      if (!MAPV && autoStart(params) && !playing) togglePlay();  // 28.11 after 1.39: an opened battle plays by itself (a map alone has no time)
      window.__ready = { jsBuild: jsBuild, battleBuild: battleInfo, marks: openMarks, stages: openStages, reads: GAMEV && GAMEV.reader.counts ? GAMEV.reader.counts() : null, load: +(tLoaded - loadStart).toFixed(0), build: +(tBuilt - tLoaded).toFixed(0), impostors: +(performance.now() - tBuilt).toFixed(0), total: +(performance.now() - loadStart).toFixed(0),
        view: startKind, vehicles: vehicles.length, boxes: vehicles.filter(function (r) { return !r.md.model; }).length, shots: shots.length, own: own && own.type, ownId: own && own.id, owned: battle.vehicles.filter(function (v) { return v.own; }).length,
        destructionEvents: dEvents.length, s3tc: s3tc,
        hits: { points: fxHits.length, muzzles: fxMuzzles.length, stickerMarks: (battle.marks || []).length, marks: fxMarkInfo } };
      battleShown();
      report(window.__ready);
    });
    });
  }).catch(function (e) { if(e.cancelled){delete params.shot;history.replaceState(null,'','#'+(host.game?'host=game&':'')+FULL_WORDS);BID='';FILE=null;window.__list=true;battleSelect();noBattle();return;}$('msg').textContent = clientNote() + e.message; window.__error = String(e && e.stack || e); });

  // a sheet of every plant kind of the map: its LOD geometry and textures from the side, each scaled to its cell,
  // with name, size and how many of each class the map has (for the report's check by eye)
  function plantSheet(cols) {
    cols = cols || 7;
    var kinds = mapData.trees.kinds, n = kinds.length, rows = Math.ceil(n / cols);
    var sc = new T.Scene(); sc.background = new T.Color(0xf2f0ea);
    sc.add(new T.HemisphereLight(0xffffff, 0x888070, 1.6));
    var dl = new T.DirectionalLight(0xffffff, 1.6); dl.position.set(-1, 1.2, 2); sc.add(dl);
    var W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight, cw = W / cols, ch = H / rows;
    var oc = new T.OrthographicCamera(0, W, 0, -H, -1000, 1000);
    var box = document.getElementById('sheet') || document.createElement('div');
    box.id = 'sheet'; box.innerHTML = ''; box.style.cssText = 'position:absolute;inset:0;pointer-events:none;font:11px system-ui;color:#222';
    document.body.appendChild(box);
    kinds.forEach(function (k, i) {
      var c = i % cols, r = Math.floor(i / cols);
      var hgt = k.hi[1] - Math.min(0, k.lo[1]), wid = Math.max(k.hi[0] - k.lo[0], k.hi[2] - k.lo[2]);
      var s = Math.min((ch - 30) / Math.max(0.5, hgt), (cw - 10) / Math.max(0.5, wid));
      var grp = new T.Group();
      kindParts[i].lod.forEach(function (p) { var m = new T.Mesh(p.geo, p.mat); grp.add(m); });
      grp.scale.set(s, s, s); grp.position.set(c * cw + cw / 2, -(r + 1) * ch + 8 - Math.min(0, k.lo[1]) * s, 0);
      sc.add(grp);
      var lab = document.createElement('div');
      lab.style.cssText = 'position:absolute;left:' + (c * cw + 4) + 'px;top:' + (r * ch + 2) + 'px;width:' + (cw - 8) + 'px';
      var cnt = k.count, cls = ['tree', 'bush', 'fixed'].filter(function (x) { return cnt[x]; }).map(function (x) { return x + ' ' + cnt[x]; }).join(', ');
      lab.innerHTML = '<b>' + k.name + '</b><br>' + hgt.toFixed(1) + ' m high, ' + wid.toFixed(1) + ' m wide; ' + cls;
      box.appendChild(lab);
    });
    fadeU.uNear0.value = -1; fadeU.uNear1.value = 0;
    renderer.render(sc, oc);
    sheetOn = { scene: sc, cam: oc };
  }
  var sheetOn = null;

  // where the visual model whose name contains `name` stands (first placement inside the arena), game coordinates
  function whereVisual(name) {
    for (var i = 0; i < visRecs.length; i++) {
      var r = visRecs[i]; if (!r || r.rec.name.toLowerCase().indexOf(name.toLowerCase()) < 0) continue;
      var out = r.rec.out ? u8(r.rec.out) : null;
      for (var k = 0; k < r.base.length; k++) if (!out || !out[k]) { var p = new T.Vector3().setFromMatrixPosition(r.base[k]); return [p.x, p.y, p.z, r.rec.n]; }
    }
    return null;
  }
  // 19.11: the rocks as built (the map's rock materials, layers and rock models) and as drawn (the array texture, the models on the rock material)
  function rockInfo() {
    var R = mapData && mapData.atlas && mapData.atlas.rocks;
    return { materials: R ? R.mats.length : 0, layers: R ? R.n : 0, models: mapData ? mapData.visual.filter(function (r) { return r.rock; }).length : 0,
      texture: !!(rockTex && rockTex.isCompressedArrayTexture), textureLayers: rockTex ? rockTex.image.depth : 0, drawn: info.rockModels || 0, s3tc: s3tc };
  }
  // round 14: what the page's own fog (scene.fog through the patched chunks: the haze, the rim fade beyond the border)
  // makes of a black card beyond the playable border, looked at from inside it above, along and below the horizon -
  // display values 0..1 (fog is mixed after the colour-space step); nothing else drawn
  function fogProbe() {
    var ar = mapData.arena, bx = mapData.box || ar, margin = Math.max(5, Math.min(bx[2] - ar[2], ar[0] - bx[0], bx[3] - ar[3], ar[1] - bx[1]));
    var cx = ar[2] - 30, cz = (ar[1] + ar[3]) / 2, cy = heightAt(cx, cz) + 2;
    var rt = new T.WebGLRenderTarget(4, 4), sc = new T.Scene(), cm = new T.PerspectiveCamera(5, 1, 0.5, 4000);
    sc.fog = scene.fog;
    var card = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshBasicMaterial({ color: 0x000000, side: T.DoubleSide })); sc.add(card);
    var rt0 = renderer.getRenderTarget(), oc = renderer.getClearColor(new T.Color()), oa = renderer.getClearAlpha(), out = {}, px = new Uint8Array(64);
    [['up', 0.4], ['horizon', 0.01], ['below', -0.3]].forEach(function (p) {
      var e = p[1], h = Math.sqrt(1 - e * e), L = (30 + margin + 40) / h, dir = new T.Vector3(h, e, 0);
      cm.position.set(cx, cy, -cz); var at = cm.position.clone().addScaledVector(dir, L);
      card.position.copy(at); card.lookAt(cm.position); cm.lookAt(at); cm.updateMatrixWorld(); card.updateMatrixWorld();
      renderer.setRenderTarget(rt); renderer.setClearColor(0xff00ff, 1); renderer.clear(); renderer.render(sc, cm);
      renderer.readRenderTargetPixels(rt, 0, 0, 4, 4, px);
      out[p[0]] = [px[40] / 255, px[41] / 255, px[42] / 255];
    });
    renderer.setRenderTarget(rt0); renderer.setClearColor(oc, oa); rt.dispose(); card.geometry.dispose(); card.material.dispose();
    return out;
  }
  window.MapBench = { shotsPanel: function () { return shotsPanel(); },
    // the shot view (19.11): its state, the clock, this camera's eye in game coordinates
    shotRows: function (id) { return BullbaShotsPanel.rows(battle, id); }, shotViewer: function () { return shotView ? shotView.viewer() : null; },
    shotView: function () { var s = shotView ? shotView.state() : null; if (s) { s.t = t; s.playing = playing; s.speed = speed; s.eye = [camera.position.x, camera.position.y, -camera.position.z]; } return s; },
    // the shot view's checks (tests/page/shot_view.cjs, 20.11): the objects, and one frame drawn now as frameBody draws it and
    // read back in the same task. o: {paint: false - the target in its own look; mask: a material the target is drawn with
    // instead (no Hits marks); overlay: false - no Hits marks; castShadow: false - the target casts none; add: objects in the
    // scene for this frame}. -> the drawing buffer's RGBA bytes
    shotObjects: function (id) { var r = fxById[id]; return { scene: scene, camera: camera, renderer: renderer, group: r ? r.group : null, visible: !!(r && r.visible), index: r ? vehicles.indexOf(r) : -1, layers: layers }; },
    shotFrame: function (id, o) {
      o = o || {}; var r = fxById[id], meshes = [], kept = [], bare = [];
      (o.add || []).forEach(function (x) { scene.add(x); });
      step(t);
      // o.bare: the target alone on the terrain - the map's objects, its water and the other vehicles not drawn this frame
      if (o.bare) { ['visual', 'objects', 'trees', 'bushes', 'mode', 'water'].forEach(function (k) { bare.push([layers[k], layers[k].visible]); layers[k].visible = false; });
        vehicles.forEach(function (x) { if (x !== r) { bare.push([x.group, x.group.visible]); x.group.visible = false; } }); }
      if (shotView && o.paint !== false) shotView.paint(t, null); else if (r) shotLook(r, null);
      if (r) r.group.traverse(function (m) { if (m.isMesh && m.castShadow) meshes.push(m); });
      meshes.forEach(function (m) { kept.push([m.material, m.castShadow]); if (o.mask) m.material = o.mask; if (o.castShadow === false) m.castShadow = false; });
      if (o.castShadow === false) { step(t); if (shotView && o.paint !== false) shotView.paint(t, null); meshes.forEach(function (m) { if (o.mask) m.material = o.mask; }); }
      drawView();
      if (shotView && o.overlay !== false && !o.mask) shotView.overlay();
      var px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
      meshes.forEach(function (m, i) { m.material = kept[i][0]; m.castShadow = kept[i][1]; });
      bare.forEach(function (x) { x[0].visible = x[1]; });
      (o.add || []).forEach(function (x) { scene.remove(x); });
      return px;
    },
    camera: function () { return { tx: cam.tx, ty: cam.ty, tz: cam.tz, yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }; }, rocks: rockInfo, fogProbe: fogProbe, circles: drawnCircles, mapCircles: function () { return (mapData && mapData.mode && mapData.mode.circles) || []; }, gpu: async function (n, every) { var g = await gpuTimes(n || 40, function () { if (every) shadowsRedrawAll(); step(t); }); return +quant(g, 0.5).toFixed(3); }, shadowInfo: shadowInfo, vehicleShadowInfo: vehicleShadowInfo, render: function () { step(t); drawView(); }, depth: function () { return depthInfo; }, run: runBench, groundBench: runGroundBench, shadowBench: runShadowBench, shadowQuality: setShadowQuality, grain: setGrain, ground: setGround, relief: setRelief, light: setLight, lightInfo: function () { return lightInfo; }, g5Info: function () { return g5Info; },
    view5: function (name) { views5()[name](); }, cost: groundCost, sheet: plantSheet, playback: runPlayback, whereVisual: whereVisual, ensureCollision: ensureCollision,
    split: function () { splitPlants(true); },
    // round 6: the hits switch and the counts check (data events against the effects drawn over the whole battle)
    hits: setHits, hitsSweep: hitsSweep, hitsInfo: function () { return fxMarkInfo; }, markEdge: markEdge,
    // the impostor pictures as a PNG data URL (for the report's check)
    impostorPng: function () {
      var w = impostorRT.width, h = impostorRT.height, px = new Uint8Array(w * h * 4);
      renderer.readRenderTargetPixels(impostorRT, 0, 0, w, h, px);
      var c = document.createElement('canvas'); c.width = w; c.height = h; var ctx = c.getContext('2d'), im = ctx.createImageData(w, h);
      for (var y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      ctx.fillStyle = '#ccc'; ctx.fillRect(0, 0, w, h); var c2 = document.createElement('canvas'); c2.width = w; c2.height = h; c2.getContext('2d').putImageData(im, 0, 0); ctx.drawImage(c2, 0, 0);
      return c.toDataURL('image/png');
    }, state: function () { return { t: t, playing: playing, speed: speed }; },
    // round 13: the vehicles' meshes drawn with the Hits look (flat faces with the seam attribute) and those whose model had a group table
    vehicleLook: function () { var n = 0, flat = 0, grouped = 0; layers.vehicles.traverse(function (o) { if (!o.isMesh || !o.material.userData.u) return; n++; var g = o.geometry; if (g.attributes.aSeam && !g.index) flat++; if (g.userData.groupTable) grouped++; }); return { meshes: n, flat: flat, grouped: grouped, base: hitsBaseU.value.toArray(), wreck: WRECK.slice(),
      nations: Object.keys(NATION_COLORS).map(function (k) { return [k].concat(NATION_COLORS[k].map(srgbToLinear)); }) }; },
    seek: function (x) { t = x; }, follow: function (i) { setFollow(i == null ? null : vehicles[i]); },
    followOwn: function () { setFollow(vehicles.filter(function (r) { return r.v.own; })[0] || vehicles[0]); },
    battleStart: function () { return tBattle; },
    // R7: the opening view again, for the page test - none: as if the battle had no own vehicle
    startView: function (none) { return startView(none ? null : battle.vehicles.filter(function (v) { return v.own; })[0]); },
    teams: function () { return vehicles.map(function (r) { return { id: r.v.id, team: r.v.team, role: r.role }; }); },
    followId: function (id) { setFollow(vehicles.filter(function (r) { return r.v.id === id; })[0] || null); },
    mode: function () { var m = mapData.mode; return m.controlPoint || m.bases[0] || { x: 0, z: 0 }; },
    look: function (x, z, yaw, pitch, dist) { setFollow(null); cam.tx = x; cam.tz = z; cam.ty = heightAt ? heightAt(x, z) + 1 : 0; cam.tyGoal = null; cam.yaw = yaw; cam.pitch = pitch; cam.dist = dist; camSnap(); },
    // round 5d
    halo: setHalo, haloAll: function (on) { haloBenchAll = !!on; poseHalo(); }, haze: setHaze, sky: setSky, zoom: zoomBy, pan: function (right, fwd) { setFollow(null); move(right, fwd); },
    sunGame: function () { var v = reliefU.uSunObj.value; return [v.x, v.y, v.z]; },
    haloInfo: function () { var H = haloU.uHalo.value; return { n: H.x, k: H.y, sun: [H.z, H.w], first: haloU.uHvS.value.slice(0, Math.max(1, H.x)).map(function (s, i) { var p = haloU.uHvP.value[i]; return [+p.x.toFixed(1), +p.y.toFixed(1), +s.x.toFixed(2), +s.y.toFixed(2), s.z]; }) }; },
    vehiclesAt: function () { return vehicles.map(function (r, i) { var p = r.group.position; return { i: i, role: r.role, visible: r.visible, dead: r.dead, x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), yaw: +r.group.rotation.y.toFixed(2), foot: r.foot }; }); },
    camInfo: function () { return { tx: cam.tx, ty: cam.ty, tz: cam.tz, ground: heightAt(cam.tx, cam.tz), tyGoal: cam.tyGoal, dist: cam.dist, camY: camera.position.y }; },
    cam: cam, layers: layers, shadows: setShadows, events: function () { return dEvents; }, objects: function () { return mapData.objects; },
    // where a destruction event's object stands (game coordinates)
    eventAt: function (i) {
      var ev = dEvents[i], tg = (ev[2] === 1 && ev[5] === 2 ? visRecs : ev[2] <= 2 ? objRecs : treeRecs)[ev[3]];
      if (!tg) return null; var p = new T.Vector3().setFromMatrixPosition(tg.base[ev[4]]); return [p.x, p.y, p.z];
    },
    // the 40 m square with the most trees and bushes together (both present): for the foliage close-up
    foliageSpot: function () {
      var cells = {};
      treeRecs.forEach(function (r) {
        if (!r) return;
        r.base.forEach(function (m) {
          var p = new T.Vector3().setFromMatrixPosition(m), key = Math.floor(p.x / 40) + ',' + Math.floor(p.z / 40);
          var c = cells[key] || (cells[key] = { tree: 0, bush: 0, kinds: {}, x: Math.floor(p.x / 40) * 40 + 20, z: Math.floor(p.z / 40) * 40 + 20 });
          c[r.group.cls === 'tree' ? 'tree' : 'bush']++; c.kinds[r.kind.name] = 1;
        });
      });
      var best = null;
      Object.keys(cells).forEach(function (k) { var c = cells[k], s = Math.min(c.tree, c.bush) * Object.keys(c.kinds).length; if (c.tree && c.bush && (!best || s > best.s)) best = { s: s, x: c.x, z: c.z, tree: c.tree, bush: c.bush, kinds: Object.keys(c.kinds) }; });
      return best;
    } };
  // render on demand (23.11): whatever the bench and test API changes is drawn on the next frame
  Object.keys(window.MapBench).forEach(function (k) {
    var f = window.MapBench[k]; if (typeof f !== 'function') return;
    window.MapBench[k] = function () { requestRender(); var out = f.apply(this, arguments); if (out && typeof out.then === 'function') out.then(requestRender, requestRender); return out; };
  });
})();
