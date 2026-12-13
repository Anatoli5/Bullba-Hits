/* The replay viewer's shots panel (BACKLOG 109, stage 1, 19.11.2026): for any vehicle of either team, the list of its shots
   and the hits it took in this battle, in time order, each row as Bullba Hits draws a hit (web/hit-rows.js: the same tile,
   icon column and outcome, the same styles in web/rows.css); a click on a row rewinds the battle to about 2 s before the
   shot and puts the camera where it shows the shooter and the target; a row of a battle with a Hits record also opens that
   shot in Bullba Hits (its 'Bullba Hits' link). The panel is as tall as a full team list (FULL_TEAM rows), whatever its
   list holds; its type takes the team rows' sizes (shots-panel.css).

   What a row rests on - the battle the page decoded from the replay (web/playback/battle.js), nothing else:
   - a SHOT: a tracer the replay carries (showTracer; 'shots', a ricochet's own tracer not counted as a shot), with the
     hit the battle's TABLE OF SHOTS AND HITS pairs with it (web/shot-context.js pairShots, 27.11: every tracer and every
     hit laid out and paired one to one by the shooter, the shell, its speed at impact, the order and the tracer's end at
     the hit's contact point; a ricochet's own tracer hands its hit to the shot it came from). A tracer with no hit: 'No hit' (28.11; 'No hit in the replay' before) - the replay names no
     vehicle it hit, which is not "missed" (a vehicle the recording client did not see is not in it);
   - a HIT TAKEN: every showDamageFromShot on the vehicle ('hitEvents'), with its shooter's tracer when one is linked;
   - a hit BY the vehicle that no tracer of his is linked to (his tracer was not in the replay): a row of its own.
   What a Hits row has and this one has not: the critical damage (Hits ties crits from the crit records the mod writes; the
   page's decode keeps none - the icon column stays empty), the HE splash hits (showDamageFromExplosion - not decoded here),
   the shell (the replay gives the shell's index in the shooter's gun and its calibre; the calibre is in the row's words).
   Nothing is guessed in their place.

   BullbaShotsPanel {rows(battle, id), linkHits(battle), chips(battle, t), heat(battle, t, id), chipFigure(chip), light(button, open,
   glow) (the shot chips beside the team tiles and the shots button's glow, 29.11 after 1.42), FADE, CHIPS, objectsOf(battle, near) (each shot's map objects, 28.11), positionAt(vehicle, t), frame(a, b), other(row) (the row's other vehicle {id, view} | null, 29.11), pair(row) (the shot's two vehicles with their chips' keys, 29.11 after 1.44), create(options)}; create ->
   {toggle(id, anchor, side), open(id, anchor, side), close(), shown(), filter([f]), count() (the rows the filter shows),
   place(), linked(entries, t) (the rows of the chips lit now, marked 'linked' at their chip's strength; an opened list
   scrolls to its newest lit row, else to the row nearest t - revealKey, revealScroll, 29.11 after 1.44)}. Its top line: the direction filter (20.11 U1; the
   rows' count beside it removed 29.11 - the user on 1.41; 29.11 after 1.43, the user: no 'All', two on/off toggles -
   incoming, outgoing -, both on at first; both off closes the list). No title line (29.11, the user on 1.42: the team tile
   the list stands beside already says it) and no close cross (29.11 after 1.43, the user): a short click anywhere outside
   the list closes it (closeOutside), the shots button still toggles it. The page (playback.js) gives the anchor (its team
   list's box) and the side ('own' left, 'enemy' right), and the actions (pick, hover). A row holds no vehicle tile (29.11
   after 1.42, the user): the team tile beside the list names this vehicle; the hovered row goes to the page's one owner
   of the shot under the pointer (o.hover -> playback.js pointShot: both vehicles' tiles linked, the shot's chip beside
   both, pair(row); the Bullba Hits icon beside the row, an element of its own - 29.11 after 1.44, the user: not inside
   the row as 1.44 had it); the time to a tenth of a second (o.clock, the page's). */
(function (root) {
  'use strict';
  var R = root.BullbaRows;
  // the table's place: the metres from a tracer's end to the NEAREST of the hit's own contact points (a shell that passes
  // one part and stops on another - the real case of tests/test_shot_table.cjs), placed on the target as the page poses
  // it (battle.contactAt(hit index) -> [[x, y, z], ...] game axes, or one [x, y, z]; installed by playback.js once the vehicles and
  // the hit points stand; under node or before that: none). A target out of the replay's sight at the hit (battle.js
  // sight intervals) has no pose of its own then - its contact is not used (pairShots: placeKnown false)
  function seenAt(v, t) {
    if (!v || !v.sight) return !!v;
    for (var i = 0; i < v.sight.length; i++) if (t >= v.sight[i][0] && t < v.sight[i][1]) return true;
    return false;
  }
  var BEFORE = 2;           // s: the battle rewinds this far before the shot (the user's word, 19.11)
  var FULL_TEAM = 15;      // rows: the panel is as tall as a team list of a standard battle (the user's word, 20.11)
  var SHOT = { t: 0, shooter: 1, ricochet: 2, sx: 3, sy: 4, sz: 5, vx: 6, vy: 7, vz: 8, g: 9, tEnd: 10, ex: 11, ey: 12, ez: 13, caliber: 15, effects: 17, objects: 18 };

  // ---- the model: rows from the battle object (pure, also under node) ---------------------------------------------------
  // Each hit event to its shot: [tracer index or -1] by hit event index, from the battle's table of shots and hits
  // (shot-context.js pairShots: one to one, the unpaired with their reason - hitWhy, shotWhy). A ricochet's own tracer
  // hands its hit to the shot it came from (the same shooter's last non-ricochet tracer before it).
  function table() {
    var SC = root.ArmorShotContext || (typeof globalThis !== 'undefined' ? globalThis.ArmorShotContext : null);
    if (!SC && typeof require === 'function') { require('../shot-context.js'); SC = globalThis.ArmorShotContext; }
    return SC.pairShots;
  }
  function linkHits(b) {
    var contactAt = typeof b.contactAt === 'function' ? b.contactAt : null;
    if (b._shotLinks && b._shotLinks.contactAt === contactAt) return b._shotLinks;
    var shots = b.shots || [], hits = b.hitEvents || [], byShooter = {}, parent = [], i;
    for (i = 0; i < shots.length; i++) {
      var s = shots[i], list = byShooter[s[SHOT.shooter]] || (byShooter[s[SHOT.shooter]] = []);
      if (s[SHOT.ricochet]) { var last = -1; for (var k = list.length - 1; k >= 0; k--) if (!shots[list[k]][SHOT.ricochet] && shots[list[k]][SHOT.t] <= s[SHOT.t]) { last = list[k]; break; } parent[i] = last; }
      else parent[i] = i;
      list.push(i);
    }
    var vehicle = {}; (b.vehicles || []).forEach(function (v) { vehicle[v.id] = v; });
    var contact = {};
    var T = table()(shots.map(function (x) {
      // the shell's speed at its stop: the launch velocity on its arc for the flight to the stop (the hit's shellVelocity
      // is the speed at impact)
      var hs = Math.hypot(x[SHOT.vx], x[SHOT.vz]), fl = hs > 1 ? Math.hypot(x[SHOT.ex] - x[SHOT.sx], x[SHOT.ez] - x[SHOT.sz]) / hs : 0;
      return { shooter: x[SHOT.shooter], end: x[SHOT.tEnd], shell: x.length > SHOT.effects ? x[SHOT.effects] : null,
        speed: Math.hypot(x[SHOT.vx], x[SHOT.vy] - x[SHOT.g] * fl, x[SHOT.vz]) };
    }), hits.map(function (h) { return { t: h[0], attacker: h[2] < 0 ? null : h[2], shell: h.length > 5 ? h[5] : null, speed: h.length > 6 ? h[6] : null }; }),
      function (hi, si) {
        if (!(hi in contact)) contact[hi] = contactAt && seenAt(vehicle[hits[hi][1]], hits[hi][0]) ? contactAt(hi) : null;
        var c = contact[hi], x = shots[si];
        if (!c || !c.length) return null;
        if (typeof c[0] === 'number') c = contact[hi] = [c];
        return Math.min.apply(null, c.map(function (q) { return Math.hypot(x[SHOT.ex] - q[0], x[SHOT.ey] - q[1], x[SHOT.ez] - q[2]); }));
      });
    var link = T.hitShot.map(function (j, hi) {
      if (j >= 0 && parent[j] < 0) { T.hitWhy[hi] = 'a ricochet whose shot is not in the replay'; return -1; }
      return j < 0 ? -1 : parent[j];
    });
    var byShot = {};
    link.forEach(function (j, hi) { if (j >= 0) (byShot[j] || (byShot[j] = [])).push(hi); });
    Object.defineProperty(b, '_shotLinks', { value: { hitShot: link, shotHits: byShot, hitWhy: T.hitWhy, shotWhy: T.shotWhy, placeKnown: T.placeKnown, contactAt: contactAt },
      enumerable: false, configurable: true });
    return b._shotLinks;
  }
  // THE MAP OBJECTS OF EACH SHOT (28.11, BACKLOG 132): the battle's shots and destruction items handed to the one function
  // (shot-context.js shotObjects) in its plain shape; `near` (optional, playback.js: from the built map's object places) the
  // metres from shot i's path to item k's object. Kept on the battle per `near`, as the table of shots and hits is.
  function objectInputs(b) {
    var shots = (b.shots || []).map(function (s) {
      return { t: s[SHOT.t], tEnd: s[SHOT.tEnd], start: [s[SHOT.sx], s[SHOT.sy], s[SHOT.sz]], end: [s[SHOT.ex], s[SHOT.ey], s[SHOT.ez]],
        objects: s.length > SHOT.objects ? s[SHOT.objects] : null };
    });
    var destroyed = (b.destroyed || []).map(function (d) { return { t: d[0], initial: d[1], chunk: d[2], kind: d[3], tuple: d[4] }; });
    return { shots: shots, destroyed: destroyed };
  }
  function objectsOf(b, near) {
    near = typeof near === 'function' ? near : null;
    if (b._shotObjects && b._shotObjects.near === near) return b._shotObjects.value;
    var SC = root.ArmorShotContext || (typeof globalThis !== 'undefined' ? globalThis.ArmorShotContext : null);
    if (!SC && typeof require === 'function') { require('../shot-context.js'); SC = globalThis.ArmorShotContext; }
    var I = objectInputs(b), value = SC.shotObjects(I.shots, I.destroyed, near ? { near: near } : null);
    Object.defineProperty(b, '_shotObjects', { value: { near: near, value: value }, enumerable: false, configurable: true });
    return value;
  }
  function hitOf(b, hi) {
    var h = b.hitEvents[hi];
    return { index: hi, t: h[0], target: h[1], attacker: h[2] < 0 ? null : h[2], damage: h[3],
      points: h[4].map(function (p) { return { effect: p[0], caliber: p[1], shellType: p[2] }; }) };
  }
  function shotOf(b, si) {
    var s = b.shots[si];
    return { index: si, t: s[SHOT.t], shooter: s[SHOT.shooter], start: [s[SHOT.sx], s[SHOT.sy], s[SHOT.sz]], tEnd: s[SHOT.tEnd],
      end: [s[SHOT.ex], s[SHOT.ey], s[SHOT.ez]], caliber: s.length > SHOT.caliber ? s[SHOT.caliber] : null, shotId:s.length>16?s[16]:null };
  }
  // The rows of vehicle `id`, in time order: {kind 'shot'|'hit', view 'outgoing'|'incoming', t (the shot's moment: its
  // tracer, else the hit), shooter, target (null: none named), shot (or null), hits [...], key, why (a hit with no tracer: the
  // table's reason)}.
  function rows(b, id) {
    var L = linkHits(b), out = [], shots = b.shots || [], hits = b.hitEvents || [], i;
    for (i = 0; i < shots.length; i++) {
      if (shots[i][SHOT.shooter] !== id || shots[i][SHOT.ricochet]) continue;
      var hs = (L.shotHits[i] || []).map(function (hi) { return hitOf(b, hi); });
      out.push({ kind: 'shot', view: 'outgoing', t: shots[i][SHOT.t], shooter: id, target: hs.length ? hs[0].target : null, shot: shotOf(b, i), hits: hs, key: 's' + i });
    }
    for (i = 0; i < hits.length; i++) {
      var h = hits[i], j = L.hitShot[i];
      if (h[1] === id) out.push({ kind: 'hit', view: 'incoming', t: j >= 0 ? shots[j][SHOT.t] : h[0], shooter: h[2] < 0 ? null : h[2], target: id,
        shot: j >= 0 ? shotOf(b, j) : null, hits: [hitOf(b, i)], key: 'h' + i, why: j >= 0 ? null : L.hitWhy[i] });
      else if (h[2] === id && h[1] !== id && j < 0) out.push({ kind: 'hit', view: 'outgoing', t: h[0], shooter: id, target: h[1], shot: null, hits: [hitOf(b, i)], key: 'h' + i, why: L.hitWhy[i] });
    }
    out.sort(function (a, c) { return a.t - c.t || (a.key < c.key ? -1 : 1); });
    return out;
  }
  // A row as Hits' hit: the damage and the points of the hit it shows - the one with damage, else the last.
  function shownHit(row) {
    if (!row.hits.length) return { damage: 0, points: [] };
    var dealt = row.hits.filter(function (h) { return h.damage > 0; });
    return dealt.length ? dealt[0] : row.hits[row.hits.length - 1];
  }
  // THE OTHER VEHICLE OF A ROW (29.11, the user): the one the row's list does not belong to - an outgoing row's target (the
  // hit the row shows, as the shot view takes it), an incoming row's shooter -, with the row's direction; null when the
  // replay names none (a shot that met nothing, a shooter not named). The row's hover lights its team tile (o.hover).
  function other(row) {
    if (!row) return null;
    var h = row.view === 'outgoing' && row.hits.length ? shownHit(row) : null, id = row.view === 'outgoing' ? (h && h.target != null ? h.target : row.target) : row.shooter;
    return id == null ? null : { id: id, view: row.view };
  }
  // THE TWO PARTICIPANTS OF A SHOT (29.11 after 1.44, the user: a shot reads as ONE event with its two vehicles, from
  // wherever the pointer is on it): [{id, key}] - the shooter first, then the vehicle hit (the hit the row shows), each
  // with the key of the shot's chip beside its tile (chipEvents: 'o' + the shooter's row key, 'i' + the vehicle hit's
  // row key 'h' + the hit's index). The same pair from either vehicle's row of the shot (or its chip); a vehicle the
  // replay does not name is left out (a shot with no known vehicle hit: its shooter alone).
  function pair(row) {
    if (!row) return [];
    var out = [], h, sk;
    if (row.view === 'outgoing') {
      if (row.shooter != null) out.push({ id: row.shooter, key: 'o' + row.key });
      h = row.hits.length ? shownHit(row) : null;
      if (h && h.target != null && h.target !== row.shooter && h.index != null) out.push({ id: h.target, key: 'ih' + h.index });
    } else {
      sk = row.shot ? 's' + row.shot.index : row.key;
      if (row.shooter != null && row.shooter !== row.target) out.push({ id: row.shooter, key: 'o' + sk });
      if (row.target != null) out.push({ id: row.target, key: 'i' + row.key });
    }
    return out;
  }

  // ---- the shots of the moment: chips beside the team tiles (29.11 after 1.42, the user) ---------------------------------
  // Watching a replay he wants to follow, at a glance, who shoots whom. Each shot stands as a CHIP beside its vehicles' team
  // tiles (playback.js paintChips): at the shooter from the shot's moment, at the vehicle hit (the hit the table of shots
  // and hits pairs with it, ~72 % of shots - outputs/tile-states-facts-2026-11-29.md 5) from the hit's moment; a shot that
  // names no vehicle at its shooter only. The chip shows the direction arrow and, once the hit is known (its moment
  // passed), its damage or result; it fades from whole to nothing over FADE s OF THE REPLAY - a pure function of the
  // replay's time t, so a pause freezes it and a seek back brings it back. At most CHIPS per tile, the newest nearest the
  // tile; an older one beyond them, or one faded out, takes no place (the row closes up).
  // FADE 4 s, CHIPS 4: guesses the user will tune (not measured).
  var FADE = 4, CHIPS = 4;
  // every vehicle's rows (the shots panel's own) and the chip events made from them, by vehicle id, kept on the battle with
  // the table of shots and hits they come from: {all: [{key, at, view, row, hit}] by time, shots: [its shots' moments]}
  function chipEvents(b) {
    var L = linkHits(b);
    if (b._chips && b._chips.links === L) return b._chips.by;
    var by = {};
    (b.vehicles || []).forEach(function (v) {
      var all = [], shots = [];
      rows(b, v.id).forEach(function (r) {
        if (r.view === 'outgoing') { all.push({ key: 'o' + r.key, at: r.t, view: 'outgoing', row: r, hit: r.hits.length ? shownHit(r) : null }); shots.push(r.t); }
        else { var h = shownHit(r); all.push({ key: 'i' + r.key, at: h.t, view: 'incoming', row: r, hit: h }); }
      });
      all.sort(function (x, y) { return x.at - y.at || (x.key < y.key ? -1 : 1); });
      if (all.length) by[v.id] = { all: all, shots: shots };
    });
    Object.defineProperty(b, '_chips', { value: { links: L, by: by }, enumerable: false, configurable: true });
    return by;
  }
  // the last index of `list` whose value (key(x)) is <= t, or -1
  function lastAt(list, t, key) {
    var lo = 0, hi = list.length - 1, k = -1;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (key(list[m]) <= t) { k = m; lo = m + 1; } else hi = m - 1; }
    return k;
  }
  // THE CHIPS AT TIME t: {vehicle id: [{key, view, row, at, hit (the shown hit once its moment passed, else null: arrow
  // alone), fade (1 at its moment .. 0 at FADE s after it), hot, ghost}], newest first, at most CHIPS}.
  // `focus` (optional, pair(row) of the shot under the pointer, 29.11 after 1.44): that shot's chip beside each of its
  // vehicles' tiles in the hover look (hot) - a chip standing there is marked; one not standing there now (a list row of
  // another moment, the pair's chip not yet or no longer shown) is added for the hover (ghost: whole, with its result) AT
  // THE FAR END of the row, so the real chips keep their places; a row already holding CHIPS gives the oldest one's place
  // to it while the hover lasts (the strip has room for CHIPS; a guess at the least disturbance, not the user's word)
  function chips(b, t, focus) {
    var by = chipEvents(b), out = {};
    Object.keys(by).forEach(function (id) {
      var all = by[id].all, k = lastAt(all, t, function (e) { return e.at; }), list = [];
      for (; k >= 0 && list.length < CHIPS && t - all[k].at < FADE; k--) {
        var e = all[k];
        list.push({ key: e.key, view: e.view, row: e.row, at: e.at, hit: e.hit && e.hit.t <= t ? e.hit : null, fade: 1 - (t - e.at) / FADE });
      }
      if (list.length) out[id] = list;
    });
    (focus || []).forEach(function (p) {
      var list = out[p.id] || [], i, e = null;
      for (i = 0; i < list.length; i++) if (list[i].key === p.key) { list[i].hot = true; return; }
      var all = by[p.id] ? by[p.id].all : [];
      for (i = 0; i < all.length && !e; i++) if (all[i].key === p.key) e = all[i];
      if (!e) return;
      if (list.length >= CHIPS) list.length = CHIPS - 1;
      list.push({ key: e.key, view: e.view, row: e.row, at: e.at, hit: e.hit, fade: 1, hot: true, ghost: true });
      out[p.id] = list;
    });
    return out;
  }
  // THE SHOTS BUTTON'S GLOW at time t: 1 at the vehicle's shot, cooling to 0 over FADE s of the replay; 0 with none
  function heat(b, t, id) {
    var e = chipEvents(b)[id], k = e ? lastAt(e.shots, t, function (x) { return x; }) : -1;
    return k < 0 ? 0 : Math.max(0, 1 - (t - e.shots[k]) / FADE);
  }
  // a chip's figure: the hit's damage '−N', else its result glyph (BullbaRows.resultIcon, as the row's corner shows it);
  // '' while no hit is known
  function chipFigure(c) {
    var Rw = R || root.BullbaRows;
    return c.hit ? Rw.resultIcon(c.hit).replace(/▰ ?/, '') : '';
  }
  // the shots button's two meanings (29.11 after 1.42, the user): its FRAME pressed (.on, aria-pressed) = this vehicle's
  // panel is open; the WHOLE BUTTON lit (--heat, shots-panel.css: a gold glow over it) at the vehicle's shot, cooling down
  // over FADE (heat above)
  function light(button, open, glow) {
    button.classList.toggle('on', !!open); button.setAttribute('aria-pressed', String(!!open));
    var g = glow > 0 ? Math.min(1, glow) : 0;
    if (button.style && button._heat !== g) { button._heat = g; button.style.setProperty('--heat', g ? g.toFixed(3) : '0'); }
  }

  // ---- where a vehicle stood (battle.js 'pos': t, x, y, z, yaw, pitch, roll per row) -------------------------------------
  // (the track of the vehicle's life at t, battle.js trackOf: another life's samples are not used)
  function positionAt(v, t) {
    var PB = root.PlaybackBattle, life = v && PB && PB.lifeAt ? PB.lifeAt(v, t) : null;
    if (v && life) v = PB.trackOf(v, life);
    var p = v && v.pos, n = v ? v.np : 0;
    if (!p || !n) return null;
    var lo = 0, hi = n - 1;
    if (t <= p[0]) return [p[1], p[2], p[3]];
    if (t >= p[hi * 7]) return [p[hi * 7 + 1], p[hi * 7 + 2], p[hi * 7 + 3]];
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (p[m * 7] <= t) lo = m; else hi = m; }
    var a = lo * 7, c = hi * 7, k = (t - p[a]) / ((p[c] - p[a]) || 1);
    return [p[a + 1] + (p[c + 1] - p[a + 1]) * k, p[a + 2] + (p[c + 2] - p[a + 2]) * k, p[a + 3] + (p[c + 3] - p[a + 3]) * k];
  }
  // The shooter's and the target's places for a row: the tracer's start and end when there is one, else where the two
  // vehicles stood at the hit.
  function places(b, row) {
    var byId = function (id) { return (b.vehicles || []).filter(function (v) { return v.id === id; })[0]; };
    var at = row.hits.length ? row.hits[0].t : row.t;
    var a = row.shot ? row.shot.start : positionAt(byId(row.shooter), row.t);
    var c = row.shot ? row.shot.end : positionAt(byId(row.target), at);
    if (!c && row.target != null) c = positionAt(byId(row.target), at);
    return { shooter: a, target: c };
  }
  // A camera of the viewer (playback.js `cam`: the target point tx, ty, tz in game coordinates, yaw, pitch, distance) that
  // shows both points: aimed at their middle from the side of the line between them, a little behind the shooter, far
  // enough for both. One point alone: a close look at it.
  function frame(a, c) {
    if (!a && !c) return null;
    if (!a || !c) { var q = a || c; return { tx: q[0], ty: q[1] + 1.5, tz: q[2], yaw: 0.6, pitch: 0.5, dist: 35 }; }
    var dx = c[0] - a[0], dz = c[2] - a[2], span = Math.sqrt(dx * dx + dz * dz) || 1, ux = dx / span, uz = dz / span;
    // the side of the line, turned 30 degrees toward behind the shooter (game coordinates: z north)
    var ox = -uz * 0.87 - ux * 0.5, oz = ux * 0.87 - uz * 0.5, n = Math.sqrt(ox * ox + oz * oz) || 1;
    ox /= n; oz /= n;
    // playback.js placeCamera: the eye is at (tx + d cos p sin yaw, ty + d sin p, -tz + d cos p cos yaw) in scene
    // coordinates (scene z = -game z): a horizontal offset (ox, oz) in game coordinates is sin yaw = ox, cos yaw = -oz
    return { tx: (a[0] + c[0]) / 2, ty: (a[1] + c[1]) / 2 + 1.5, tz: (a[2] + c[2]) / 2, yaw: Math.atan2(ox, -oz), pitch: 0.42,
      dist: Math.max(30, Math.min(900, span * 0.95 + 15)) };
  }

  // ---- the panel ------------------------------------------------------------------------------------------------------
  // The outer height of a team list holding FULL_TEAM rows: its first row's height and the margin under it, times FULL_TEAM,
  // plus the list's own padding and border. A list with no row: its box as it is.
  function fullHeight(list, r) {
    var row = list.firstElementChild;
    if (!row) return r.height;
    var cs = getComputedStyle(row), ls = getComputedStyle(list);
    var pitch = row.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
    var frame = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce(function (s, k) { return s + (parseFloat(ls[k]) || 0); }, 0);
    return FULL_TEAM * pitch + frame;
  }
  // The room a list keeps for its scrollbar (shots-panel.css .sp-list scrollbar-gutter:stable: kept whether it scrolls or
  // not), in px: 0 for an overlay scrollbar or a list not laid out (tests/test_shots_panel_width.cjs)
  function gutterOf(list) { var g = (list.offsetWidth || 0) - (list.clientWidth || 0); return g > 0 ? g : 0; }
  // options: {battle, info(id) -> the tile's vehicle {name, level, class, role, nation, type} or null, side(id) -> 'ally' | 'enemy' (the vehicle's team as the replay's player sees it; a row takes its
  // shooter's) or null, clock(t) -> the row's time text, pick(row, jump) - jump: {t, camera} -, hover(row, element |
  // null, now) - the row under the pointer and its element; null when it leaves (now: at once, the list closing) -;
  // parent (document.body)}
  function create(o) {
    var b = o.battle, box = R.node('div', undefined, 'shots-panel'), list = R.node('div', undefined, 'sp-list');
    // U1 (20.11): Bullba Hits' direction filter over its hit list (web/index.html #hit-direction, app.js renderHits) - the
    // same glyphs and meaning: the hits on this vehicle (row.view 'incoming'), its shots and hits ('outgoing'). 29.11 after
    // 1.43 (the user): two toggles of their own, both on at first (= every row; no 'All' button); 12.12 (the user): a tap
    // leaves the tapped direction alone, a second tap on it brings both back. The filter outlives show(): another vehicle's panel keeps it.
    var tools = R.node('div', undefined, 'sp-tools'), group = R.node('div', undefined, 'filters');
    group.setAttribute('role', 'group'); group.setAttribute('aria-label', 'Hit direction');
    [['incoming', '↙', 'Incoming\nLeaves only the hits on this vehicle in the list.\n• Gold: shown\n• Pressed again: both directions back', 'Hits on this vehicle'],
      ['outgoing', '↗', 'Outgoing\nLeaves only this vehicle’s shots and hits in the list.\n• Gold: shown\n• Pressed again: both directions back', 'Hits by this vehicle']].forEach(function (f) {
      var bt = R.node('button', f[1]); bt.type = 'button'; bt.setAttribute('data-filter', f[0]); bt.setAttribute('aria-pressed', 'true');
      bt.title = f[2]; bt.setAttribute('aria-label', f[3]);
      bt.onclick = function () { toggleDir(f[0]); };
      group.appendChild(bt);
    });
    tools.appendChild(group); box.appendChild(tools); box.appendChild(list);
    box.hidden = true; (o.parent || document.body).appendChild(box);
    var state = { id: null, anchor: null, side: null, rows: [], shown: [], dirs: { incoming: true, outgoing: true }, picked: null, linked: {}, lit: [], reveal: false };
    function paintDirs() {
      Array.prototype.forEach.call(group.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', String(!!state.dirs[x.getAttribute('data-filter')])); });
    }
    // an arrow tapped (12.12, the user; before it each arrow switched its own direction on and off): the tapped direction
    // stays alone, the other goes off; the arrow that is alone on, tapped again, brings both back (dirsAfterTap: pure)
    function toggleDir(d) {
      state.dirs = dirsAfterTap(state.dirs, d);
      paintDirs();
      if (!box.hidden) render();
    }
    // the filter in words: 'all' (both on), 'incoming' or 'outgoing' (that one alone) - the page's carried state (viewState)
    function filterWord() { return state.dirs.incoming && state.dirs.outgoing ? 'all' : state.dirs.incoming ? 'incoming' : 'outgoing'; }
    function setFilter(f) {
      if (['all', 'incoming', 'outgoing'].indexOf(f) < 0 || f === filterWord()) return;
      state.dirs = { incoming: f !== 'outgoing', outgoing: f !== 'incoming' };
      paintDirs();
      if (!box.hidden) render();
    }
    // the list as the filter leaves it, the picked row kept pressed
    function render(only) {
      var f = only || filterWord(), shown = state.rows.filter(function (r) { return f === 'all' || r.view === f; });
      state.shown = shown;
      list.replaceChildren();
      if (!shown.length) list.appendChild(R.node('p', state.rows.length ? 'No shots or hits for the chosen filter.' : 'No shots or hits of this vehicle in the replay.', 'sp-empty'));
      shown.forEach(function (r) { list.appendChild(rowEl(r)); });
      if (state.picked) Array.prototype.forEach.call(list.querySelectorAll('.hit'), function (x) { if (x.getAttribute('data-key') === state.picked) x.setAttribute('aria-pressed', 'true'); });
      markLinked();
    }
    // THE ROWS OF THE CHIPS LIT NOW (29.11 after 1.42, the user): while the list is open, the rows whose shot chips stand
    // beside this vehicle's tile now carry the 'linked' look (data-linked; the page hands them, playback.js renderList,
    // every refresh - so on pause too). Closing the list changes nothing in the chips.
    // 29.11 after 1.44 (the user): each such row at ITS chip's strength - the chip's fade, 1 -> 0 - as --link, which
    // shots-panel.css lays as a layer OVER the row's normal look (no color-mix in Chromium 109), so a half-faded row is
    // never dimmer than an idle one: it settles into the normal look. The shot under the pointer: 1 (its chip's hover).
    function markLinked() {
      Array.prototype.forEach.call(list.querySelectorAll('.hit'), function (x) {
        var e = state.linked[x.getAttribute('data-key')], on = !!e;
        if (on !== x.hasAttribute('data-linked')) { if (on) x.setAttribute('data-linked', ''); else x.removeAttribute('data-linked'); }
        var s = on ? e.s.toFixed(2) : '';
        if (x.style.getPropertyValue('--link') !== s) { if (s) x.style.setProperty('--link', s); else x.style.removeProperty('--link'); }
      });
    }
    // entries: [{key, s (strength 0..1, default 1), at (its chip's moment), hover (there for the shot under the pointer
    // only)}] or plain keys; t: the replay's moment (where an opened list with no lit row scrolls to)
    function linked(entries, t) {
      var next = {}, same = true;
      state.lit = (entries || []).map(function (x) { return typeof x === 'string' ? { key: x, s: 1 } : x; });
      state.lit.forEach(function (x) { var s = x.s == null ? 1 : Math.max(0, Math.min(1, x.s)); if (!next[x.key] || next[x.key].s < s) next[x.key] = { s: s }; });
      Object.keys(next).concat(Object.keys(state.linked)).forEach(function (k) {
        var a = next[k], b = state.linked[k];
        if (!a !== !b || (a && a.s.toFixed(2) !== b.s.toFixed(2))) same = false;
      });
      state.linked = next;
      if (!same && !box.hidden) markLinked();
      if (state.reveal && !box.hidden) { state.reveal = false; reveal(t); }
    }
    // AN OPENED LIST SHOWS ITS MOMENT (29.11 after 1.44, the user): scrolled so the newest lit shot is in view; with none
    // lit, the shot nearest the replay's moment (revealKey, revealScroll: pure)
    function reveal(t) {
      var key = revealKey(state.shown, state.lit, t), x = null;
      Array.prototype.forEach.call(list.querySelectorAll('.hit'), function (h) { if (!x && h.getAttribute('data-key') === key) x = h; });
      if (!x) return;
      var lr = list.getBoundingClientRect(), r = (x.parentNode || x).getBoundingClientRect();
      list.scrollTop = revealScroll(list.scrollTop, list.clientHeight, r.top - lr.top - (list.clientTop || 0) + list.scrollTop, r.height);
    }
    function name(id,at) { var v = id == null ? null : o.info(id,at); return (v && v.name) || (id == null ? 'not named' : 'Unknown vehicle'); }
    function words(row, shown) {
      var who = row.view === 'outgoing' ? (row.target == null ? 'Shot: no hit\nThe replay names no hit for this shot.' : 'Shot at ' + name(row.target,row.t)) : 'Hit by ' + (row.shooter == null ? 'a vehicle the replay does not name' : name(row.shooter,row.t));
      var lines = [who];
      if (row.hits.length) lines.push('• Result: ' + R.result(shown).replace(/^Result (\d)/, 'Effect $1').replace(/^Result not/, 'Not'));
      if (row.hits.length > 1) lines.push('• Hits of this shell: ' + row.hits.map(function (h) { return name(h.target,h.t) + ' ' + (h.damage > 0 ? h.damage + ' HP' : (R.effects[(h.points[h.points.length - 1] || {}).effect] || 'no effect')); }).join(', '));
      var cal = row.shot && row.shot.caliber ? row.shot.caliber : (row.hits[0] && row.hits[0].points[0] ? row.hits[0].points[0].caliber : 0);
      if (cal) lines.push('• Calibre: ' + Math.round(cal) + ' mm');
      if (!row.shot) lines.push('• Tracer: none paired' + (row.why ? ' - ' + row.why : ''));
      // 19.11 (the shot view, playback/shot-view.js): the click shows the shot as Bullba Hits does
      lines.push('• Time: ' + o.clock(row.t), '', '• Click: the shot view - from the shooter’s spot, ' + BEFORE + ' s before the shot, slowed, stopped at the hit; the target as Bullba Hits shows it');
      return lines.join('\n');
    }
    function rowEl(row) {
      var shown = shownHit(row);
      // 20.11 (the user on 1.14): the row coloured by its shooter's team (side)
      var shooter = row.view === 'outgoing' ? state.id : row.shooter, side = shooter == null || !o.side ? null : o.side(shooter);
      // 29.11 after 1.42 (the user): no tile of the other vehicle in the row - its words keep its name, the hover lights its
      // team tile
      var b0 = R.hitRow(shown, row.view, null, { tile: false, time: o.clock(row.t), crits: [], side: side || 'unknown' });
      b0.setAttribute('data-key', row.key); b0.setAttribute('data-kind', row.kind); b0.title = words(row, shown);
      b0.onclick = function () { pick(row); };
      // the shot under the pointer (29.11 after 1.44, the user): the page's one owner (playback.js pointShot) lights both
      // vehicles' tiles and chips and puts the Bullba Hits icon beside this row; leaving lets it go after a short grace,
      // so the pointer can reach the icon
      b0.onmouseenter = function () { if (o.hover) o.hover(row, b0); };
      b0.onmouseleave = function () { if (o.hover) o.hover(null); };
      var wrap = R.node('div', undefined, 'sp-row');
      wrap.appendChild(b0);
      return wrap;
    }
    function pick(row) {
      state.picked = row.key;
      Array.prototype.forEach.call(list.querySelectorAll('.hit'), function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-key') === row.key)); });
      var p = places(b, row);
      if (o.pick) o.pick(row, { t: Math.max(0, row.t - BEFORE), camera: frame(p.shooter, p.target) });
    }
    function show(id, anchor, side) {
      if (state.id !== id) state.picked = null;
      state.id = id; state.anchor = anchor; state.side = side;
      state.rows = rows(b, id);
      box.setAttribute('data-side', side === 'enemy' ? 'enemy' : 'own');
      box.hidden = false; fitWidth(); render(); place();
      state.reveal = true;   // the page's next linked() (its refresh, o.changed) scrolls the list to its moment
      if (o.changed) o.changed(id);
    }
    // 28.11 (the user: rows more than half empty at 300 px): the panel as wide as its content needs (shots-panel.css: width
    // max-content up to 300 px) - its widest row or its filter line - taken once per vehicle shown, over ALL its rows and
    // the filter line, then held: a filter press or a hover never changes the width while this list is on screen
    // 28.11 after 1.38: the filter line stands clear of the list's scrollbar room as the rows do (shots-panel.css
    // --sp-gutter), written before the width is taken, so the width includes it once
    function fitWidth() {
      box.style.width = ''; render('all');
      box.style.setProperty('--sp-gutter', gutterOf(list) + 'px');
      var w = box.getBoundingClientRect().width;
      if (w > 0) box.style.width = Math.ceil(w) + 'px';
    }
    function hide() { state.id = null; box.hidden = true; if (o.hover) o.hover(null, true); if (o.changed) o.changed(null); }
    // A SHORT CLICK OUTSIDE CLOSES THE LIST (29.11 after 1.43, the user: no close cross): a press of the main button that
    // starts outside the list and comes up near where it started, soon (closeOutside: the scene's own click figures,
    // playback.js pointerup - 4 px, 400 ms) - a drag that turns the camera is not one. The click keeps its own action, as
    // with the battle list (playback.js closes it on any press outside and lets the press act): a click on the scene still
    // follows the vehicle under it, a click on another team tile follows that one. A shots button is no 'outside': it
    // toggles its own list (the same vehicle's closes it, another's opens that one). Help mode takes the whole press
    // before it reaches here (web/tooltips.js take, on the window in capture).
    var press = null;
    // the Bullba Hits icon beside the row under the pointer (playback.js .shot-hits) is no 'outside' either
    function outside(target) { return !(target && (box.contains(target) || (target.closest && target.closest('.sp-btn, .shot-hits')))); }
    document.addEventListener('pointerdown', function (e) {
      press = !box.hidden && e.button === 0 && outside(e.target) ? { x: e.clientX, y: e.clientY, far: 0, t0: Date.now() } : null;
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (press) press.far = Math.max(press.far, Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y));
    }, true);
    document.addEventListener('pointerup', function (e) {
      var p = press; press = null;
      if (!p || box.hidden || e.button !== 0) return;
      if (closeOutside(p, e.clientX, e.clientY, Date.now())) hide();
    }, true);
    // beside the team list it belongs to, from the list's top: right of the left list, left of the right one. Its height is
    // that of a full team list (20.11: a short tournament team squeezed it to 1.5 rows) - FULL_TEAM rows at the list's own
    // row pitch, so it follows the font; the page's max-height for its side (playback.html, the lists' bottom) limits it
    function place() {
      if (box.hidden || !state.anchor) return;
      var r = state.anchor.getBoundingClientRect(), gap = 6;
      box.style.top = Math.round(r.top) + 'px'; box.style.height = Math.round(fullHeight(state.anchor, r)) + 'px';
      if (state.side === 'enemy') { box.style.left = ''; box.style.right = Math.round(window.innerWidth - r.left + gap) + 'px'; }
      else { box.style.right = ''; box.style.left = Math.round(r.right + gap) + 'px'; }
    }
    window.addEventListener('resize', place);
    return {
      open: show, close: hide, place: place, element: box, linked: linked,
      toggle: function (id, anchor, side) { if (state.id === id && !box.hidden) hide(); else show(id, anchor, side); },
      shown: function () { return box.hidden ? null : state.id; },
      // the direction filter: read, or set ('all' = both on | 'incoming' | 'outgoing'; anything else is left out)
      filter: function (f) { if (f !== undefined) setFilter(f); return filterWord(); },
      count: function () { return box.hidden ? 0 : list.querySelectorAll('.sp-row').length; }
    };
  }
  // whether a press (from pointerdown: x, y, far - the farthest it went from there, px along both axes -, t0 ms) that came
  // up at (x, y) at `now` ms was a short click, not a drag: the scene's own click (playback.js pointerup: moved at most
  // 4 px, within 400 ms). Pure: tests/test_shots_panel_width.cjs
  var CLICK_MOVE = 4, CLICK_MS = 400;
  function closeOutside(p, x, y, now) {
    var far = Math.max(p.far || 0, Math.abs(x - p.x) + Math.abs(y - p.y));
    return far <= CLICK_MOVE && now - p.t0 <= CLICK_MS;
  }
  // The row an opened list scrolls to (29.11 after 1.44, the user): of the rows shown, the newest lit one (its chip's
  // moment `at`, the latest; an entry there only for the shot under the pointer - hover - does not count); with none lit,
  // the row whose moment is nearest t (the earlier of two as near). null: no row. Pure: tests/test_shots_panel_width.cjs
  // the direction arrows after a tap on d ('incoming' / 'outgoing'): d alone; d already alone - both. Never none.
  function dirsAfterTap(dirs, d) {
    var other = d === 'incoming' ? 'outgoing' : 'incoming';
    if (dirs[d] && !dirs[other]) return { incoming: true, outgoing: true };
    return { incoming: d === 'incoming', outgoing: d === 'outgoing' };
  }
  function revealKey(shown, lit, t) {
    var keys = {}, best = null, bestAt = -Infinity, i;
    (shown || []).forEach(function (r) { keys[r.key] = true; });
    for (i = 0; i < (lit || []).length; i++) {
      var x = lit[i], at = x.at == null ? -Infinity : x.at;
      if (x.hover || !keys[x.key]) continue;
      if (best === null || at > bestAt) { best = x.key; bestAt = at; }
    }
    if (best !== null) return best;
    if (!shown || !shown.length) return null;
    if (!Number.isFinite(t)) return shown[shown.length - 1].key;
    var near = null, d = Infinity;
    shown.forEach(function (r) { var e = Math.abs(r.t - t); if (e < d) { d = e; near = r.key; } });
    return near;
  }
  // The list's scrollTop that shows a row (its top and height in the list's content, px) in a view of viewH px at
  // scroll: kept when the row is in view whole, else the row in the middle of the view (never above 0). Pure
  function revealScroll(scroll, viewH, rowTop, rowH) {
    if (rowTop >= scroll && rowTop + rowH <= scroll + viewH) return scroll;
    return Math.max(0, Math.round(rowTop + rowH / 2 - viewH / 2));
  }
  // The small button of a team-list row that opens the panel (its own click: the row's click follows the vehicle).
  // 20.11: 'shots' (it lists shots; 'hits' read as the rows' link to Bullba Hits)
  function button(onclick) {
    var b = R.node('button', 'shots', 'sp-btn'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.title = 'Shots and hits\nOpens this vehicle’s shots and the hits it took, in a list beside this one.\n• A row: the shot view of that shot\n• Gold frame: its list is open\n• Glowing: it fired just now; the glow cools in ' + FADE + ' s of the replay';
    b.onclick = function (e) { e.stopPropagation(); onclick(); };
    return b;
  }

  var api = { dirsAfterTap: dirsAfterTap, pair: pair, chips: chips, heat: heat, chipFigure: chipFigure, light: light, FADE: FADE, CHIPS: CHIPS, rows: rows, linkHits: linkHits, objectsOf: objectsOf, objectInputs: objectInputs, shownHit: shownHit, other: other, gutterOf: gutterOf, closeOutside: closeOutside, revealKey: revealKey, revealScroll: revealScroll, positionAt: positionAt, frame: frame, places: places, create: create, button: button, BEFORE: BEFORE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaShotsPanel = api;
})(typeof window !== 'undefined' ? window : this);
