/* Bullba Replays' fog editor (22.12.2026, the user: the curves of the fog beyond the map edited here, not on the separate
   preview page outputs/preview/fog.html, whose two graphs these are). A strip over the bottom of the scene, opened by the
   curve button beside Settings > Surroundings > fog look; the scene changes at once. All the fog's maths is sky.js's.
   BullbaFogEditor.addPoint / movePoint / removePoint / addLayer / removeLayer -> the edits of a look's F values, in place
   BullbaFogEditor.model(o)  -> what is edited: a slot's own version, or a start (default, custom, game, game + near fog) that becomes a new
                                slot with the first change
   BullbaFogEditor.keeper(o) -> the own looks kept: this browser's copy at once and one file for the game and the program,
                                looks/own.js beside looks/fog.js (that one is the preview page's: never written here)
   BullbaFogEditor.create(o) -> the strip (playback.js "the fog editor") */
(function (root) {
  'use strict';
  var S = root.BullbaSky, D_MAX = 50000;

  // ---- the edits (pure): F a look's F values, li the layer, i the point -------------------------------------------------
  function roundD(d) { return d < 2000 ? Math.round(d) : Math.round(d / 10) * 10; }
  // a layer's line at a distance: [amount, height]
  function lineAt(l, r) { var c = S.fCurve(l, r); return [c.a, c.inv > 0 ? 1 / c.inv : S.H_NONE]; }
  // a new point on the line at distance r, the line's shape kept -> its index; -1: the layer full or no room between its neighbours
  function addPoint(F, li, r) {
    var l = F.layers[li], v = lineAt(l, r), k = 0, pts = l.pts.slice();
    if (pts.length >= S.F_POINTS) return -1;
    while (k < pts.length && pts[k][0] <= r) k++;
    pts.splice(k, 0, [roundD(r), Math.round(v[0] * 1000) / 1000, Math.round(v[1])]);
    var b = S.bounds(pts, k), d = pts[k][0];
    if (k === 0 || d < b[0] || d > b[1] || d > D_MAX) return -1;
    l.pts = pts; return k;
  }
  // to { d, a, h } (any of them): held at the least gap to each neighbour; the first point stays at the border
  function movePoint(F, li, i, to) {
    var pts = F.layers[li].pts, p = pts[i], b;
    if (!p) return;
    if (to.d != null && isFinite(to.d) && i > 0) { b = S.bounds(pts, i); p[0] = Math.max(Math.ceil(b[0]), Math.min(Math.floor(Math.min(b[1], D_MAX)), roundD(to.d))); }
    if (to.a != null && isFinite(to.a)) p[1] = Math.max(0, Math.min(1, +to.a));
    if (to.h != null && isFinite(to.h)) p[2] = Math.max(1, Math.min(S.H_NONE, Math.round(to.h)));
  }
  function removePoint(F, li, i) { var pts = F.layers[li].pts; if (i <= 0 || i >= pts.length) return false; pts.splice(i, 1); return true; }
  function addLayer(F, li) {
    if (F.layers.length >= S.F_LAYERS) return -1;
    F.layers.push({ on: true, b: F.layers[li].b, t: '', k: 0, pts: [[0, 0, 100], [500, 0.5, 100]] });
    return F.layers.length - 1;
  }
  function removeLayer(F, li) { if (F.layers.length <= 1) return false; F.layers.splice(li, 1); return true; }

  // ---- what is edited ---------------------------------------------------------------------------------------------------
  /* o { looks (sky.js looks()), sliders() -> the sliders' look, changed(answer): the page draws and lists, pick(slot),
     touch(slot): an own look changed, on(): the surroundings are drawn, paint(whole): the strip shows the state }.
     The state: open, slot (null: a start not changed yet), work (the look in the file's shape, always with F's values),
     layer, point (-1: none), drag */
  function model(o) {
    var raw = '', busy = false;
    var m = { open: false, slot: null, work: null, layer: 0, point: -1, drag: null };
    function target() { var w = o.looks.wanted(); return typeof w === 'number' && o.looks.entry(w) ? w : null; }
    function load() {
      var n = target(), e = n != null ? o.looks.entry(n) : S.lookFile(o.looks.wanted() === S.GAME ? S.fileLook(S.NEAR_LOOK) : o.looks.drawn() || o.sliders(), 0), t = JSON.stringify(e);
      if (m.work && n === m.slot && t === raw) return;
      if (!m.work || n !== m.slot) { m.layer = 0; m.point = -1; }
      raw = t; m.slot = n; m.work = e;
      if (!e.fog) e.fog = S.fValues({ ceil: 0, band: 0 });   // a look with no fog: the starting layers at a ceiling of 0
      fit();
    }
    function fit() {
      m.layer = Math.max(0, Math.min(m.work.fog.layers.length - 1, m.layer));
      if (m.point >= m.work.fog.layers[m.layer].pts.length) m.point = -1;
    }
    // after a change of m.work: kept as the slot's own version; a start becomes the next free slot
    function commit() {
      var made = m.slot == null;
      busy = true;
      if (made) m.slot = o.looks.free();
      var r = o.looks.putOwn(m.slot, m.work);
      raw = JSON.stringify(o.looks.entry(m.slot));
      o.touch(m.slot); o.changed(r); if (made) o.pick(m.slot);
      busy = false; fit(); o.paint(true);
    }
    // the page drew, listed or chose something: the strip follows
    m.sync = function () {
      if (!m.open || busy) return;
      if (!o.on()) { m.close(); return; }
      if (!m.drag) load();
      o.paint(false);
    };
    m.start = function () { if (m.open || !o.on()) return; m.open = true; m.work = null; load(); o.paint(true); };
    m.close = function () { if (!m.open) return; m.open = false; m.drag = null; m.work = null; o.paint(true); };
    // fn(F, look) changes the look; what it answers false to is no change
    m.change = function (fn) { if (m.work && fn(m.work.fog, m.work) !== false) commit(); };
    // the look as it is into a new slot
    m.copy = function () { if (m.work) { m.slot = null; commit(); } };
    // what the slot's own version can give way to: 'file' (the file's), 'gone', null (not an own look)
    m.dropTo = function () { return m.slot == null || !o.looks.isOwn(m.slot) ? null : o.looks.inFile(m.slot) ? 'file' : 'gone'; };
    m.drop = function () {
      var n = m.slot, to = m.dropTo(); if (!to) return;
      busy = true; var r = o.looks.putOwn(n, null); o.touch(n); o.changed(r); if (to === 'gone') o.pick(''); busy = false;
      m.sync();
    };
    return m;
  }

  // ---- the own looks kept -----------------------------------------------------------------------------------------------
  var KEY = 'bullba-fog-own', VERSION = 1, HEAD = '(window.BullbaFogLooks || { own: function () {} }).own(', TAIL = ');\n';   // page_upload.py checks both
  function fileText(looks, stamp) { return HEAD + JSON.stringify({ version: VERSION, stamp: stamp, looks: looks }) + TAIL; }
  // the file's text back to its data; undefined: not that file
  function fileData(t) { try { return t.indexOf(HEAD) === 0 && t.slice(-TAIL.length) === TAIL ? JSON.parse(t.slice(HEAD.length, -TAIL.length)) : undefined; } catch (e) { return undefined; } }
  /* The game's browser and the program keep storages of their own, so the looks live in one file both read and write;
     this browser's copy holds them until the file has them, and alone where no file can be written. A round: read the
     file, take it, lay over it the slots changed here and not yet seen in it (touched: slot -> the change's number),
     write if there are such; the next round finds them there. So a change made in the other window is not lost.
     o { looks, box { get(), put(value) }, read() -> Promise: the file's data, null: no file, undefined: unreadable (never
     written over), write(text) -> Promise, changed(answer), later(fn, ms) -> id, cancel(id), now() } */
  var QUIET = 400, CHECK = 1500, TRIES = 3;
  function keeper(o) {
    var touched = {}, serial = 0, sent = null, tries = 0, timer = null, busy = false, again = false, last = '';
    var kept = o.box.get();
    if (kept && kept.v === VERSION) {
      Object.keys(kept.touched || {}).forEach(function (n) { touched[n] = ++serial; });
      o.looks.setOwn(kept.looks);
    }
    function dirty() { return Object.keys(touched).length > 0; }
    function put() {
      var v = { v: VERSION, looks: o.looks.own(), touched: touched }, t = JSON.stringify(v);
      if (t !== last) { last = t; o.box.put(v); }
    }
    function take(d) {
      if (d === null) o.looks.own().forEach(function (l) { if (!touched[l.slot]) touched[l.slot] = ++serial; });   // no file: all of them are to be written
      else {
        if (!d || d.version !== VERSION || !Array.isArray(d.looks)) return false;
        if (sent && d.stamp === sent.stamp) Object.keys(touched).forEach(function (n) { if (touched[n] <= sent.serial) delete touched[n]; });
        o.changed(o.looks.setOwn(d.looks.filter(function (l) { return l && !touched[Math.round(+l.slot)]; })
          .concat(o.looks.own().filter(function (l) { return touched[l.slot]; }))));
        put();
      }
      return true;
    }
    function round() {
      if (busy) { again = true; return Promise.resolve(); }
      busy = true;
      return o.read().then(function (d) {
        if (!take(d) || !dirty() || tries >= TRIES) return;
        tries++;
        var s = { stamp: o.now(), serial: serial };
        return o.write(fileText(o.looks.own(), s.stamp)).then(function () { sent = s; o.later(round, CHECK); });
      }).catch(function (e) { if (root.console) console.warn('Bullba Replays: own fog looks not in the file, kept in this browser: ' + (e && e.message || e)); })
        .then(function () { busy = false; if (again) { again = false; return round(); } });
    }
    function flush() { if (timer === null) return; o.cancel(timer); timer = null; put(); }
    return {
      // an own look changed or gone: kept here and in the file once the hand rests
      touch: function (slot) {
        touched[slot] = ++serial; tries = 0;
        if (timer !== null) o.cancel(timer);
        timer = o.later(function () { timer = null; put(); round(); }, QUIET);
      },
      round: round, flush: flush, dirty: dirty
    };
  }

  // ---- the strip --------------------------------------------------------------------------------------------------------
  var COL = ['#7fc8ff', '#ffb86b', '#9be38f', '#e58fd0'];
  function icon(d, more) { return '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.6"/>' + (more || '') + '</svg>'; }
  var ICON = { plus: icon('M8 3v10M3 8h10'), minus: icon('M3 8h10'), close: icon('M4 4l8 8M12 4l-8 8'), copy: icon('M10 5V2H2v8h3M6 6h8v8H6zM10 8v4M8 10h4'),
    gone: icon('M2.500 4h11M6 4V2h4v2M4.500 4l.7 10h5.600l.7-10'), file: icon('M3 2v4.500h4.500M3.400 6.500a5.300 5.300 0 1 1-.4 4'),
    point: icon('M9 11h6', '<circle cx="5" cy="6" r="3" fill="currentColor"/>'), d: icon('M1 8h14M4 5L1 8l3 3M12 5l3 3-3 3'), h: icon('M8 1v14M5 4l3-3 3 3M5 12l3 3 3-3'),
    a: icon('M1 5c2-2 3-2 5 0s3 2 5 0 3-2 4-1M1 10c2-2 3-2 5 0s3 2 5 0 3-2 4-1') };
  var HELP = 'Fog editor\nThe fog beyond the map by curves: over the distance beyond its border, the amount above, the height of the layer below.\n'
    + '\u2022 Click the line: a new point\n\u2022 Drag a point: move it\n\u2022 Double click it, or Delete: remove it\n\u2022 White line: all layers together; dashed grey: the ceiling\n'
    + '\u2022 Dashed red: where the map\'s ground, the near relief and the far relief end\n\u2022 Every change is kept at once, as a slot of the fog look list\n\u2022 Esc: close';
  // the scalars' rows: [group, key, label, step, unit, words]
  var ROWS = [['haze', 'band', 'strength', 0.01, '', 'Haze strength\nHow strong the haze over the sky at the horizon is.'],
    ['haze', 'bandH', 'height', 0.5, '\u00b0', 'Haze height\nThe height above the horizon where the haze has thinned to a third.'],
    ['haze', 'soft', 'softness', 0.01, '', 'Haze softness\nHow gradually the haze ends upward: 0 an edge, 1 a long fade.'],
    ['haze', 'hazeB', 'brightness', 0.01, '', 'Haze brightness\nHow bright the haze is.\n\u2022 Off while its tint is at full strength'],
    ['ground', 'ceil', 'ceiling', 0.01, '', 'Ceiling\nThe most the fog covers, all layers together.\n\u2022 0: no fog'],
    ['ground', 'view', 'view range', 10, ' m', 'View range\nThins the fog where the look passes through little of it.\n\u2022 0: off, the fog depends on the place alone']];
  var SKY = [['bright', 'brightness', 'BRIGHT', 'Sky brightness\nHow bright the sky is.'], ['horizon', 'horizon', 'RAISE', 'Horizon height\nRaises or lowers the game\'s sky picture, in degrees.'],
    ['share', 'picture', 'MIX', 'Picture share\nMixes the game\'s sky picture (1) with the drawn sky (0).']];
  function hsl(h, s, l) { var a = s * Math.min(l, 1 - l); return S.rgbHex([0, 8, 4].map(function (n) { var k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); })); }

  /* o: model's (without paint) and more { marks() -> [[metres beyond the border, word], ...], horizon() -> the look's horizon
     colour [r, g, b], render(): a frame asked for, shown(on), button: the one that opens it } -> { toggle, sync } */
  function create(o) {
    var doc = root.document, geo = null, armed = null, pal = null, m = model(Object.assign({}, o, { paint: paint }));
    function el(tag, cls, title, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (title) e.title = title; if (html) e.innerHTML = html; return e; }
    function button(cls, title, html, act) { var b = el('button', cls, title, html); b.type = 'button'; b.setAttribute('aria-label', title.split('\n')[0]); b.onclick = act; return b; }
    function add(p) { for (var i = 1; i < arguments.length; i++) p.appendChild(arguments[i]); return p; }
    var strip = el('div', 'panel fog-editor'); strip.id = 'fog-editor'; strip.hidden = true;
    strip.setAttribute('role', 'dialog'); strip.setAttribute('aria-label', 'Fog editor');
    var shows = [];   // each control's own refresh: fn(F, look, whole)

    function slider(min, max, step, title, get, set, text) {
      var i = el('input', '', title), v = el('span', 'val dim'); i.type = 'range'; i.min = min; i.max = max; i.step = step;
      i.setAttribute('aria-label', title.split('\n')[0]);
      i.oninput = function () { var x = +i.value; m.change(function (F, L) { set(F, L, x); }); };
      shows.push(function (F, L) { var x = get(F, L); i.value = x; v.textContent = text(x); });
      return [i, v];
    }
    function two(x) { return (+x).toFixed(2); }
    // a tint: its swatch opens the palette, the slider its strength; at full strength the brightness beside it does nothing
    function tint(title, get, set, bright, brightEl) {
      function shown(F) { var t = get(F); return t.t || S.rgbHex(o.horizon(!!m.work.game).map(function (c) { return c * bright(F); })); }
      var sw = button('fe-swatch', title + '\nChooses the colour mixed into the natural one.\n\u2022 The slider beside it: how strongly', '', function () {
        if (pal && pal.of === sw) { palette(null); return; }
        palette(sw, shown(m.work.fog), function (hex) { m.change(function (F) { set(F, hex, get(F).k || 1); }); });
      });
      var s = slider(0, 1, 0.01, title + ' strength\n0: the natural colour; 1: the chosen one alone.', function (F) { return get(F).k; },
        function (F, L, k) { set(F, shown(F), k); }, two);
      shows.push(function (F) { sw.style.background = '#' + shown(F); brightEl.disabled = get(F).k >= 1; });
      return [sw].concat(s);
    }
    // a colour input's own window may not open in the game's browser: a palette of the page's instead
    function palette(sw, now, take) {
      if (pal) { pal.box.remove(); pal = null; }
      if (!sw) return;
      var box = el('div', 'panel fe-palette'), hex = el('input', '', 'Colour\nThe colour as rrggbb.'); hex.type = 'text'; hex.maxLength = 7; hex.value = now;
      [[0.3, 0.8], [0.35, 0.65], [0.45, 0.5], [0.45, 0.33], [0.4, 0.18]].forEach(function (r, j) {
        for (var i = 0; i < 13; i++) (function (c) {
          var b = el('button', 'fe-colour'); b.type = 'button'; b.style.background = '#' + c; b.setAttribute('aria-label', c);
          b.onclick = function () { hex.value = c; take(c); }; box.appendChild(b);
        }(i ? hsl((i - 1) * 30, r[0], r[1]) : hsl(0, 0, 0.95 - j * 0.22)));
      });
      hex.onchange = function () { if (/^#?[0-9a-f]{6}$/i.test(hex.value)) take(S.tintOf(hex.value)); };
      box.appendChild(hex); strip.appendChild(box);
      var a = sw.getBoundingClientRect(), b = strip.getBoundingClientRect();
      box.style.left = Math.max(0, Math.min(b.width - box.offsetWidth - 2, a.left - b.left)) + 'px'; box.style.bottom = (b.bottom - a.top + 4) + 'px';
      pal = { of: sw, box: box };
    }

    // the head: what is edited, the layers, the chosen layer, the chosen point, the look's own buttons
    var name = el('b', 'fe-name'), tabs = el('span', 'fe-tabs');
    var more = button('fe-ico', 'Add a layer\nUp to ' + S.F_LAYERS + '; each layer is a fog of its own, laid over the ones before it.', ICON.plus, function () { m.change(function (F) { var i = addLayer(F, m.layer); if (i < 0) return false; m.layer = i; m.point = -1; }); });
    var less = button('fe-ico', 'Remove this layer\nTakes the chosen layer away; the last one stays.', ICON.minus, function () { m.change(function (F) { if (!removeLayer(F, m.layer)) return false; m.layer = Math.max(0, m.layer - 1); m.point = -1; }); });
    function layer(F) { return F.layers[m.layer]; }
    var on = el('input', '', 'Layer on\nDraws the chosen layer or leaves it out.'); on.type = 'checkbox'; on.setAttribute('aria-label', 'Layer on');
    on.onchange = function () { m.change(function (F) { layer(F).on = on.checked; }); };
    var lb = slider(S.LAYER_B.min, S.LAYER_B.max, 0.01, 'Layer brightness\nHow bright the chosen layer is.\n\u2022 Off while its tint is at full strength', function (F) { return layer(F).b; }, function (F, L, x) { layer(F).b = x; }, two);
    var lt = tint('Layer tint', layer, function (F, t, k) { layer(F).t = t; layer(F).k = k; }, function (F) { return layer(F).b; }, lb[0]);
    function field(k, i, max, step, title) {
      var l = el('label', 'fe-num', title, ICON[k]), f = el('input'); f.type = 'number'; f.min = 0; f.max = max; f.step = step; f.setAttribute('aria-label', title.split('\n')[0]);
      f.onchange = function () { var v = +f.value, to = {}; if (f.value === '' || !isFinite(v) || m.point < 0) return; to[k] = v; m.change(function (F) { movePoint(F, m.layer, m.point, to); }); };
      shows.push(function (F, L, whole) {
        var p = layer(F).pts[m.point]; f.disabled = !p || k === 'd' && m.point === 0;
        if (whole || doc.activeElement !== f) f.value = p ? p[i] : '';
      });
      return add(l, f);
    }
    var fd = field('d', 0, D_MAX, 10, 'Distance\nThe chosen point\'s distance beyond the map\'s border, in metres.\n\u2022 The first point stands on the border');
    var fa = field('a', 1, 1, 0.01, 'Amount\nHow much of what lies there the layer hides, 0 to 1.');
    var fh = field('h', 2, S.H_NONE, 10, 'Height\nThe layer\'s height at the chosen point, in metres.\n\u2022 ' + S.H_NONE + ': no limit');
    var cut = button('fe-ico', 'Remove the point\nTakes the chosen point away; the first one stays.\n\u2022 Delete does the same', ICON.point, dropPoint);
    var copy = button('fe-ico', 'Copy to a new look\nKeeps this look as a new slot and goes on with it.', ICON.copy, function () { m.copy(); });
    var drop = button('fe-ico', 'Remove the look', '', function () {
      if (!armed) { armed = root.setTimeout(disarm, 4000); paint(false); return; }   // the second click does it
      disarm(); m.drop();
    });
    function disarm() { if (!armed) return; root.clearTimeout(armed); armed = null; if (m.open) paint(false); }
    var help = button('help-dot', HELP, '', null); help.textContent = '?'; help.id = 'fe-help'; help.setAttribute('data-help-for', 'fe-help'); help.setAttribute('aria-label', 'Help');
    var x = button('fe-ico', 'Close\nCloses the editor; the look stays as it is.\n\u2022 Esc does the same', ICON.close, function () { m.close(); });
    var head = add(el('div', 'fe-head'), name, tabs, more, less, on);
    lb.concat(lt, [fd, fa, fh, cut, el('span', 'fe-gap'), copy, drop, help, x]).forEach(function (n) { head.appendChild(n); });

    var cv = el('canvas', 'fe-graph', 'Curves\nThe chosen layer\'s line, over the distance beyond the map\'s border: the amount above, the height below.\n\u2022 Click the line: a new point; drag it: move; double click or Delete: remove'); cv.tabIndex = 0;
    var side = el('div', 'fe-side'), box = {};
    [['haze', 'Horizon haze'], ['ground', 'Ground fog'], ['sky', 'Sky']].forEach(function (g) { var s = box[g[0]] = el('div', 'fe-block'); s.appendChild(el('h3', 'set-title')).textContent = g[1]; side.appendChild(s); });
    function row(where, label, title, items) {
      var l = el('div', 'fe-row', title), t = el('span', 'fe-label'); t.textContent = label; l.appendChild(t);
      items.forEach(function (n) { l.appendChild(n); }); box[where].appendChild(l);
    }
    // 24.12: over the look's fog the game's own; the haze on the sky is then the game's, so its block is off
    var game = el('input', '', 'Game\'s fog\nLays the game\'s own fog of this map over this look\'s layers.\n\u2022 The game\'s fog is thin close by and thick far away; the layers fill in where it is thin\n\u2022 The haze on the sky is then the game\'s too: Horizon haze is off');
    game.type = 'checkbox'; game.setAttribute('aria-label', 'Game\'s fog');
    game.onchange = function () { m.change(function (F, L) { if (game.checked) L.game = true; else delete L.game; }); };
    row('ground', 'game\'s fog', game.title, [game]);
    var hazeB = null, hazeSet = [];
    ROWS.forEach(function (r) {
      var s = S.F_SCALARS.filter(function (f) { return f.key === r[1]; })[0];
      var it = slider(s.min, s.max, r[3], r[5], function (F) { return F[r[1]]; }, function (F, L, v) { F[r[1]] = v; }, function (v) { return (+v).toFixed(r[3] >= 1 ? 0 : r[3] >= 0.1 ? 1 : 2) + r[4]; });
      if (r[1] === 'hazeB') hazeB = it[0];
      if (r[0] === 'haze') hazeSet.push(it[0]);
      row(r[0], r[2], r[5], it);
    });
    var hazeTint = tint('Haze tint', function (F) { return { t: F.hazeT, k: F.hazeTk }; }, function (F, t, k) { F.hazeT = t; F.hazeTk = k; }, function (F) { return F.hazeB; }, hazeB);
    row('haze', 'tint', 'Haze tint\nThe haze\'s own colour and how strong it is.', hazeTint);
    hazeSet.push(hazeTint[0], hazeTint[1]);
    shows.push(function (F, L) { game.checked = !!L.game; hazeSet.forEach(function (n) { n.disabled = !!L.game || n === hazeB && F.hazeTk >= 1; }); });
    var sky = el('select', '', 'Sky\nWhat is drawn round the map.\n\u2022 Game: the map\'s own sky picture; a map without one shows the drawn sky'); sky.setAttribute('aria-label', 'Sky');
    S.CHOICES.forEach(function (c) { var q = el('option'); q.value = q.textContent = c; sky.appendChild(q); });
    sky.onchange = function () { m.change(function (F, L) { L.sky.choice = sky.value; }); };
    shows.push(function (F, L) { sky.value = L.sky.choice; });
    if (root.BullbaHost && root.BullbaHost.game) root.BullbaHost.installChoice(sky);
    row('sky', 'sky', 'Sky\nWhat is drawn round the map.', [sky]);
    SKY.forEach(function (r) {
      var R = S[r[2]];
      row('sky', r[1], r[3], slider(R.min, R.max, R.step, r[3], function (F, L) { return L.sky[r[0]]; }, function (F, L, v) { L.sky[r[0]] = v; }, function (v) { return r[2] === 'RAISE' ? (+v).toFixed(1) + '\u00b0' : two(v); }));
    });
    add(strip, head, add(el('div', 'fe-body'), cv, side)); doc.body.appendChild(strip);

    function dropPoint() { m.change(function (F) { if (!removePoint(F, m.layer, m.point)) return false; m.point = -1; }); }
    // words changed only when they differ: the page's tooltips watch every title
    function say(n, words) { if (n.feWords !== words) { n.feWords = words; n.title = words; } }
    var tabsAs = '';
    function paint(whole) {
      var shown = !strip.hidden;
      if (o.button) { o.button.setAttribute('aria-pressed', String(m.open)); o.button.classList.toggle('on', m.open); }
      if (shown !== m.open) {
        strip.hidden = !m.open; doc.documentElement.classList.toggle('fog-edit', m.open);
        if (!m.open) { palette(null); disarm(); }
        measure(); o.shown(m.open);
      }
      if (!m.open) { o.render(); return; }
      var F = m.work.fog, n = m.slot, w = o.looks.wanted(), to = m.dropTo();
      name.textContent = n != null ? 'slot ' + n : (w === S.NEAR ? 'game + near fog' : w === S.GAME || w === S.CUSTOM ? w : 'default') + ' \u2192 slot ' + o.looks.free();
      say(name, n != null ? 'The look edited\nA slot of the fog look list; every change is kept at once.'
        : 'The look edited\nIt is not changed itself: the first change makes a new slot from it.' + (w === S.GAME ? '\n\u2022 The game\'s fog alone has no curves: the new slot starts from game + near fog' : ''));
      var as = m.layer + ':' + F.layers.map(function (l) { return l.on ? 1 : 0; }).join('');
      if (as !== tabsAs) { tabsAs = as; tabs.replaceChildren.apply(tabs, F.layers.map(function (l, i) {
        var b = button('fe-tab' + (l.on ? '' : ' off'), 'Layer ' + 'ABCD'[i] + '\nChooses the layer to edit.', '', function () { m.layer = i; m.point = -1; paint(true); });
        b.textContent = 'ABCD'[i]; b.style.setProperty('--fe-col', COL[i]); b.setAttribute('aria-pressed', String(i === m.layer)); return b;
      })); }
      more.disabled = F.layers.length >= S.F_LAYERS; less.disabled = F.layers.length <= 1; on.checked = layer(F).on; cut.disabled = m.point <= 0;
      drop.hidden = !to; drop.classList.toggle('ask', !!armed);
      var words = to === 'file' ? 'Revert' : 'Remove';
      if (armed) drop.textContent = words + ' ' + n + '?'; else drop.innerHTML = ICON[to || 'gone'];
      say(drop, (to === 'file' ? 'Revert the look\nGoes back to this slot of the looks file; your changes to it are lost.' : 'Remove the look\nTakes this slot away for good.') + '\n\u2022 Asks for a second click');
      shows.forEach(function (f) { f(F, m.work, whole); });
      draw(); o.render();
    }
    // its place over the time bar, and the height the rest of the page gives up for it (--fe-h)
    function measure() {
      var bar = doc.getElementById('bar'), h = bar ? bar.offsetHeight : 0;
      strip.style.bottom = (h ? h + 14 : 8) + 'px';
      doc.documentElement.style.setProperty('--fe-h', (m.open ? strip.offsetHeight + 6 : 0) + 'px');
    }

    // ---- the two graphs on one stretched distance axis: the amount above, the height below (its top line: no limit) ----
    function geometry() {
      var W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(root.devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      var L = 42, R = 10, T1 = 6, H1 = Math.max(40, (H - 44) * 0.58), T2 = T1 + H1 + 22, H2 = Math.max(24, H - T2 - 8), pw = Math.max(1, W - L - R), NONE = S.H_NONE;
      var marks = o.marks(), rmax = marks.reduce(function (a, q) { return Math.max(a, q[0] * 1.05); }, 20000), K = 50, lr = Math.log(1 + rmax / K), lh = Math.log(NONE / 5);
      return { W: W, H: H, dpr: dpr, L: L, right: W - R, T1: T1, B1: T1 + H1, T2: T2, B2: T2 + H2, pw: pw, rmax: rmax, marks: marks,
        X: function (r) { return L + pw * Math.log(1 + Math.max(r, 0) / K) / lr; },
        r: function (x) { return K * (Math.exp(Math.max(0, Math.min(1, (x - L) / pw)) * lr) - 1); },
        A: function (a) { return T1 + H1 * (1 - a); }, a: function (y) { return Math.round(Math.max(0, Math.min(1, 1 - (y - T1) / H1)) * 100) / 100; },
        Y: function (h) { return h >= NONE ? T2 : T2 + H2 * (1 - Math.log(Math.max(h, 5) / 5) / lh); },
        h: function (y) { var t = 1 - (y - T2) / H2; return t >= 0.985 ? NONE : Math.round(5 * Math.exp(Math.max(0, t) * lh)); } };
    }
    function draw() {
      var G = geo = geometry(), g = cv.getContext('2d'), F = m.work.fog, i;
      if (!g || !(G.W > 0)) return;
      g.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); g.clearRect(0, 0, G.W, G.H); g.font = '11px system-ui, Segoe UI, Arial'; g.lineWidth = 1;
      function line(pts, col, w, dash) { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); pts.forEach(function (p, k) { if (k) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); g.setLineDash([]); }
      function across(y, col, dash) { line([[G.L, y], [G.right, y]], col, 1, dash); }
      function down(px, col, dash) { line([[px, G.T1], [px, G.B1]], col, 1, dash); line([[px, G.T2], [px, G.B2]], col, 1, dash); }
      var GRID = 'rgba(157,174,191,.22)', DIM = '#96a9bd';
      g.fillStyle = DIM;
      [0, 0.5, 1].forEach(function (a) { across(G.A(a), GRID); g.fillText(a.toFixed(1), 4, G.A(a) + 4); });
      [10, 100, S.H_NONE].forEach(function (h) { across(G.Y(h), GRID); g.fillText(h >= S.H_NONE ? 'no limit' : h + ' m', 2, G.Y(h) + 4); });
      [10, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach(function (r) { if (r > G.rmax) return; down(G.X(r), GRID); g.fillText(r >= 1000 ? r / 1000 + ' km' : r + ' m', G.X(r) - 12, G.B1 + 14); });
      G.marks.forEach(function (q) { down(G.X(q[0]), '#e06060', [4, 4]); g.fillStyle = '#e06060'; g.fillText(q[1], G.X(q[0]) + 3, G.T1 + 10); });
      across(G.A(F.ceil), '#bbbbbb', [2, 4]);
      var N = Math.max(120, Math.round(G.pw / 2)), rs = [], at = { ar: [0, 0, 0, 0], y0: 0 };
      for (i = 0; i <= N; i++) rs.push(G.r(G.L + G.pw * i / N));
      function both(l, col, w, dash) {
        var v = rs.map(function (r) { return [G.X(r), lineAt(l, r)]; });
        line(v.map(function (q) { return [q[0], G.A(q[1][0])]; }), col, w, dash); line(v.map(function (q) { return [q[0], G.Y(q[1][1])]; }), col, w, dash);
      }
      g.globalAlpha = 0.45; F.layers.forEach(function (l, li) { if (li !== m.layer) both(l, COL[li], 1.5, l.on ? null : [3, 3]); });
      g.globalAlpha = 0.8; line(rs.map(function (r) { return [G.X(r), G.A(S.fogAt(at, [r, 0, 0], F).total)]; }), '#ffffff', 2);
      g.globalAlpha = 1;
      var l = layer(F), c = COL[m.layer]; both(l, c, 2.5, l.on ? null : [5, 4]);
      l.pts.forEach(function (p, k) {
        [G.A(p[1]), G.Y(p[2])].forEach(function (y) { g.beginPath(); g.arc(G.X(p[0]), y, k === m.point ? 6 : 4.5, 0, 2 * Math.PI); g.fillStyle = k === m.point ? '#ffffff' : c; g.fill(); g.lineWidth = 1; g.strokeStyle = '#0d1114'; g.stroke(); });
      });
    }
    // what lies under the pointer: { upper: the amount's graph, point: its index or -1, line: on the chosen layer's line, r }
    function under(e) {
      var rc = cv.getBoundingClientRect(), px = e.clientX - rc.left, py = e.clientY - rc.top, l = layer(m.work.fog), upper = py < geo.T2 - 11, best = -1, bd = 81;
      l.pts.forEach(function (p, k) { var dx = geo.X(p[0]) - px, dy = (upper ? geo.A(p[1]) : geo.Y(p[2])) - py, d = dx * dx + dy * dy; if (d <= bd) { bd = d; best = k; } });
      var r = geo.r(px), v = lineAt(l, r);
      return { upper: upper, point: best, r: r, y: py, line: Math.abs((upper ? geo.A(v[0]) : geo.Y(v[1])) - py) <= 10 };
    }
    cv.addEventListener('pointerdown', function (e) {
      if (!m.work || !geo || e.button !== 0) return;
      var u = under(e); m.point = u.point;
      if (u.point < 0 && u.line) m.change(function (F) { m.point = addPoint(F, m.layer, u.r); return m.point >= 0; });
      m.drag = m.point >= 0 ? { upper: u.upper } : null;
      if (m.drag) try { cv.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is gone already */ }
      paint(true);
    });
    cv.addEventListener('pointermove', function (e) {
      if (!m.work || !geo) return;
      var u = under(e);
      if (!m.drag) { cv.style.cursor = u.point >= 0 ? 'grab' : u.line ? 'copy' : 'default'; return; }
      m.change(function (F) { movePoint(F, m.layer, m.point, m.drag.upper ? { d: u.r, a: geo.a(u.y) } : { h: geo.h(u.y) }); });
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { m.drag = null; }); });
    cv.addEventListener('dblclick', function (e) { if (!m.work || !geo) return; var u = under(e); if (u.point > 0) { m.point = u.point; dropPoint(); } });
    // the keys typed into the strip's own controls are theirs, not the camera's or the player's; Delete takes the point
    strip.addEventListener('keydown', function (e) {
      var t = e.target, tag = t && t.tagName, typed = tag === 'INPUT' && t.type !== 'range' && t.type !== 'checkbox';
      if (!typed && (e.key === 'Delete' || e.key === 'Backspace') && m.point > 0) { dropPoint(); e.preventDefault(); }
      if (e.key !== 'Escape' && (typed || tag === 'SELECT' || e.code === 'Space' && (tag === 'BUTTON' || tag === 'INPUT'))) e.stopPropagation();
    });
    // Esc: first whatever took it before (a help bubble, the folder window: they stop it; an open list: it is gone by the
    // time the key gets here, so it is looked for on the way down), then the palette, then the strip; only then the page's
    var listOpen = false;
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape') listOpen = !!doc.querySelector('.choice-list'); }, true);
    doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !m.open || listOpen || e.defaultPrevented) return;
      if (pal) palette(null); else m.close();
      e.preventDefault(); e.stopPropagation();
    });
    doc.addEventListener('pointerdown', function (e) {
      if (armed && !drop.contains(e.target)) disarm();
      if (pal && !pal.box.contains(e.target) && !pal.of.contains(e.target)) palette(null);
    }, true);
    if (typeof root.ResizeObserver === 'function') { var ro = new root.ResizeObserver(function () { if (m.open) { measure(); draw(); } }); ro.observe(strip); ro.observe(cv); }
    root.addEventListener('resize', function () { if (m.open) { measure(); draw(); } });
    return { toggle: function () { if (m.open) m.close(); else m.start(); }, sync: m.sync };
  }

  root.BullbaFogEditor = { addPoint: addPoint, movePoint: movePoint, removePoint: removePoint, addLayer: addLayer, removeLayer: removeLayer,
    model: model, keeper: keeper, fileText: fileText, fileData: fileData, KEY: KEY, HEAD: HEAD, TAIL: TAIL, create: create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
