/* Shot links use server gameTime and participants, plus the game's tracer ID
   when present. A nearby shot is never an acceptable ambiguity fallback. */
(function () {
  'use strict';
  function parse(value) {
    var p = String(value || '').split(',');
    if (p.length < 4 || p.slice(0, 4).some(function (x) { return x === '' || !Number.isFinite(Number(x)); })) return null;
    var out = {at:Number(p[0]),attacker:Number(p[1]),target:Number(p[2]),focus:Number(p[3])};
    if (p.length > 6 || p[4] && !/^\d+$/.test(p[4]) || p[5] && !/^\d+$/.test(p[5])) return null;
    if (p[4]) out.shotId = p[4];
    if (p[5]) out.shotIndex = Number(p[5]);
    return out;
  }
  function encode(route) {
    var fields = [route.at, route.attacker, route.target, route.focus];
    if (route.shotId != null || route.shotIndex != null) fields.push(route.shotId == null ? '' : String(route.shotId));
    if (route.shotIndex != null) fields.push(route.shotIndex);
    return fields.join(',');
  }
  function match(rows, route, serverStart) {
    if (!route || !Number.isFinite(serverStart)) return {row:null,reason:'The replay has no usable shot time reference.'};
    var at = route.at - serverStart, groups = {}, exact = {};
    rows.forEach(function (row) {
      var shot = row.shot;
      if (route.shotId != null && (!shot || shot.shotId == null || String(shot.shotId) !== String(route.shotId))) return;
      if (route.shotId == null && route.shotIndex != null && (!shot || shot.index !== route.shotIndex)) return;
      row.hits.forEach(function (hit) {
        var gap = Math.abs(hit.t - at);
        if (hit.attacker !== route.attacker || hit.target !== route.target || gap > .5) return;
        var key = shot ? 's:' + shot.index : 'h:' + hit.index;
        groups[key] = row;
        if (gap <= .002) exact[key] = row;
      });
    });
    var keys = Object.keys(exact), pool = keys.length ? exact : groups;
    keys = Object.keys(pool);
    return keys.length === 1 ? {row:pool[keys[0]],reason:null} : {row:null,reason:keys.length ? 'Several recorded shots match this link; no neighbouring shot was selected.' : 'This recorded shot is not available in the replay; no neighbouring shot was selected.'};
  }
  // WHERE BULLBA HITS OPENS (BACKLOG 178, the user 13.12) - the page's fragment and the battle index's rows (newest first,
  // as the mod writes them and the page's battle list opens them):
  //   'shot'     - the fragment names a battle (a battle row, the replay viewer's shot): openShot, as before;
  //   'battles'  - the Hits list (the newest battle and its first hit): no vehicle named, or the mods list button opened
  //                on the hangar's vehicle ('hangar=1') and that vehicle is the newest battle's own (summary.vehicle.type,
  //                by the exporter's id rule `idOf` = app.js typeId) - right after a battle the player sees its hits;
  //   'vehicle'  - the Vehicles list on the named vehicle: the hangar's vehicle changed since, no battle yet, the newest
  //                battle's vehicle unknown, a vehicle named by a context menu / the comparison / a preview (no
  //                'hangar=1'), or the page following the hangar while open ('follow=<n>', taken as before).
  // The one entry whose place the index decides: the page waits for the index only for it (app.js openPage).
  function waitsIndex(params) {
    params = params || {};
    return !params.battle && !!params.vehicle && !params.follow && params.hangar === '1';
  }
  function opening(params, battles, idOf) {
    params = params || {};
    if (params.battle) return 'shot';
    if (!params.vehicle) return 'battles';
    if (!waitsIndex(params)) return 'vehicle';
    var last = Array.isArray(battles) && battles.length ? battles[0] : null;
    var type = last && last.vehicle && last.vehicle.type;
    return type && idOf(String(type)) === String(params.vehicle) ? 'battles' : 'vehicle';
  }
  // AFTER THE GAME FOLDER IS ALLOWED (18.12, the owner's case: Hits outside the game, his last battle only in a replay):
  // the battles that exist only as replays join the list; the page goes to the newest battle, as at its start (178), only
  // when it had opened on a battle by itself - no battle named by the address (openShot keeps it), the Hits list shown
  // (`s.mode`, app.js sidebarMode), nothing the player chose since the start (`s.picked`: a battle, a hit, a shooter).
  function newestAfterFolder(params, s) {
    params = params || {}; s = s || {};
    return !params.battle && s.mode === 'battles' && !s.picked;
  }
  // WHERE BULLBA HITS OPENS FROM REPLAYS (BACKLOG 171, the user 13.12: the top line's Hits entry): the player's own shot
  // that hit, the last one at or before the moment the replay shows (`now`, the playback clock), else the battle's first;
  // null when he hit nothing (Hits then opens on the battle). `rows`: the shots panel's rows of his vehicle
  // (playback/shots-panel.js rows: view 'outgoing' with its hits, t on the playback clock).
  function ownShot(rows, now) {
    var shots = (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.view === 'outgoing' && r.hits && r.hits.length && Number.isFinite(r.t); });
    if (!shots.length) return null;
    var last = null, first = shots[0];
    shots.forEach(function (r) {
      if (r.t < first.t) first = r;
      if (r.t <= now && (!last || r.t >= last.t)) last = r;
    });
    return last || first;
  }
  // WHAT THE MOD ASKED THE PAGE OUTSIDE THE GAME TO SHOW (23.12.2026: the game's browser does not open the page, the player
  // chose the program; data/open.js, outside.py ask): its address words, or null. Taken once (`taken` - the time of the one
  // taken last) and only within ASKED_FRESH ms of the asking: a page opened later by its shortcut opens as always.
  var ASKED_FRESH = 60000;
  function asked(value, now, taken) {
    var at = value && value.at, state = value && value.state;
    if (!Number.isFinite(at) || at <= taken || Math.abs(now - at) > ASKED_FRESH) return null;
    return typeof state === 'string' && /^(vehicle|battle)=[-\w=&.,:%+]{1,400}$/.test(state) ? state : null;
  }
  var api = {asked:asked,parse:parse,encode:encode,match:match,opening:opening,waitsIndex:waitsIndex,ownShot:ownShot,newestAfterFolder:newestAfterFolder};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BullbaShotRoute = api;
}());
