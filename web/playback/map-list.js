/* Bullba Replays' Maps list (21.12.2026, the user: "open a map, not a replay, from the list of maps, in all its
   variations for the modes"): the game's maps from web/playback/arenas.js (tools/build_arena_list.py, the client's arena
   list and definitions) as the battle menu's rows, a map opened with no replay, and its place in the page's address.
   Pure, no DOM: playback.js draws the rows and builds the scene.

   What a variation is (measured on NA 2.4.2.2, tools/build_arena_list.py): each ARENA is one space - a night or event
   copy of a map is another arena, so another row; inside one arena the gameplay types (standard, encounter, assault,
   attack/defense, Onslaught, Topography) share the space and differ by their bases, spawn areas and control point, by
   the objects and plants the space shows in that type (its visibility bit), and for Onslaught on five maps by the play
   area's own box. One row a map, its types as the row's choices.

   BullbaMapList.rows(cat) -> [{name, title, sub, event, season, modes: [{gameplay, name, box}]}], ordinary maps first,
     each group by title; `sub` tells apart two rows of one title in a group (the arena's own name).
   BullbaMapList.variant(cat, arena, gameplay) -> {arena, gameplay, title, modeName, box, arenaBox, event} or null: the
     map to open; an unknown gameplay of a known map -> the map's first type.
   BullbaMapList.parse(params, cat) / address(v): the page's address words 'map=<arena>&mode=<gameplay>' both ways.
   BullbaMapList.battle(v): the stand-in battle the scene is built for - the map's arena and gameplay, no vehicles, no
     shots, no time (the page hides what needs a battle). */
(function (root) {
  'use strict';
  var NAME = /^[0-9a-z_]{1,80}$/, MODE = /^[0-9a-z_]{1,40}$/;
  function list(cat) { return cat && Array.isArray(cat.arenas) ? cat.arenas : []; }
  function title(a) { return a.title || a.name.replace(/^\d+_/, '').replace(/_/g, ' '); }
  function modeName(cat, g) { return (cat && cat.gameplays && cat.gameplays[g]) || g.replace(/_/g, ' '); }
  function modes(cat, a) {
    return (a.modes || []).map(function (m) { return { gameplay: m.gameplay, name: modeName(cat, m.gameplay), box: m.box || null }; });
  }
  function rows(cat) {
    var out = list(cat).filter(function (a) { return a && NAME.test(a.name) && (a.modes || []).length; }).map(function (a) {
      return { name: a.name, title: title(a), sub: '', event: !!a.event, season: a.season || null, modes: modes(cat, a) };
    });
    out.sort(function (x, y) { return (x.event - y.event) || x.title.localeCompare(y.title) || x.name.localeCompare(y.name); });
    var seen = {};
    out.forEach(function (r) { var k = r.event + '|' + r.title; seen[k] = (seen[k] || 0) + 1; });
    out.forEach(function (r) { if (seen[r.event + '|' + r.title] > 1) r.sub = r.name; });
    return out;
  }
  function variant(cat, arena, gameplay) {
    var a = list(cat).filter(function (x) { return x && x.name === arena; })[0];
    if (!a || !NAME.test(a.name) || !(a.modes || []).length) return null;
    var ms = modes(cat, a), m = ms.filter(function (x) { return x.gameplay === gameplay; })[0] || ms[0];
    return { arena: a.name, gameplay: m.gameplay, title: title(a), modeName: m.name, box: m.box, arenaBox: a.box || null, event: !!a.event, modes: ms };
  }
  function parse(params, cat) {
    var a = params && params.map, g = params && params.mode;
    if (!a || !NAME.test(a) || (g && !MODE.test(g))) return null;
    return variant(cat, a, g || null);
  }
  function address(v) { return 'map=' + encodeURIComponent(v.arena) + '&mode=' + encodeURIComponent(v.gameplay); }
  function battle(v) {
    return { meta: { map: v.arena, gameplay: v.gameplay, mapTitle: v.title, end: 0, periods: [], serverStart: 0, mapOnly: true },
      vehicles: [], shots: [], hits: [], hitEvents: [], muzzles: [], marks: [], destroyed: [], scenario: [], points: [], pointUses: [], pointStates: [] };
  }
  var api = { rows: rows, variant: variant, parse: parse, address: address, battle: battle };
  root.BullbaMapList = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
