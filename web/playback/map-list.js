/* Bullba Replays' Maps list (21.12.2026, the user: "open a map, not a replay, from the list of maps, in all its
   variations for the modes"): the game's maps from web/playback/arenas.js (tools/build_arena_list.py, the client's arena
   list and definitions) as the battle menu's rows, a map opened with no replay, and its place in the page's address.
   Pure but for `draw`, the list's tiles; playback.js opens the map and builds the scene.

   What a variation is (measured on NA 2.4.2.2, tools/build_arena_list.py): each ARENA is one space - a night or event
   copy of a map is another arena, so another row; inside one arena the gameplay types (standard, encounter, assault,
   attack/defense, Onslaught, Topography) share the space and differ by their bases, spawn areas and control point, by
   the objects and plants the space shows in that type (its visibility bit), and for Onslaught on five maps by the play
   area's own box. One row a map, its types as the row's choices.

   BullbaMapList.rows(cat) -> [{name, title, sub, group, kind, special, event, season, modes: [{gameplay, name, box}]}] in
     the order of GROUPS (random battle maps, Onslaught only, special modes), each by title, the special ones by their mode
     first; `kind` - the category's words on the tile; `special` - the mode of a special map; `sub` tells apart two rows of
     one title in a group (the arena's own name).
   selected(row, open, last): the tile's selected mode; readiness(row, gameplay, ready): the 'prepared' mark; tileTitle,
     modeTitle: the tooltips; kept / keep: what the page remembers (localStorage).
   draw(box, o): the tiles into box - the one drawing of the menu, the base screen and the preview page
     (outputs/preview/make_map_list.cjs). o: {cat, rich, open: {arena, gameplay} | null, ready, store, choose(arena,
     gameplay)} -> function (ready): the 'prepared' marks drawn anew when they become known.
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
  /* 21.12 (the user after 1.66: 'Westwall' read as a random-battle map): a special map (arenas.js `event`: the client never
     gives it to the random queues) has only a technical gameplay type (ctf = 'Standard Battle'); it is named by the mode the
     client ties it to (arenas.js `mode`: Stories, Steel Hunter...), or as what is known - a special map. */
  function modes(cat, a) {
    var one = a.event && (a.modes || []).length === 1;
    return (a.modes || []).map(function (m) { return { gameplay: m.gameplay, name: one ? a.mode || 'Special map' : modeName(cat, m.gameplay), box: m.box || null }; });
  }
  // the groups of the list in their order; `kind` - the words under a map's name. comp7 is Onslaught's type alone
  var GROUPS = [{ id: 'random', title: 'Random battle maps' }, { id: 'onslaught', title: 'Onslaught only' }, { id: 'special', title: 'Special modes and events' }];
  function groupOf(a) { return a.event ? 'special' : a.modes.every(function (m) { return m.gameplay === 'comp7'; }) ? 'onslaught' : 'random'; }
  function kindOf(a, group) {
    if (group === 'special') return 'Not a random battle map';
    if (group === 'onslaught') return 'Onslaught only';
    return a.modes.some(function (m) { return m.gameplay === 'comp7'; }) ? 'Random battles and Onslaught' : 'Random battles';
  }
  function rows(cat) {
    var order = {}; GROUPS.forEach(function (g, i) { order[g.id] = i; });
    var out = list(cat).filter(function (a) { return a && NAME.test(a.name) && (a.modes || []).length; }).map(function (a) {
      var g = groupOf(a), ms = modes(cat, a);
      return { name: a.name, title: title(a), sub: '', group: g, kind: kindOf(a, g), special: g === 'special' ? ms[0].name : null, event: !!a.event, season: a.season || null, modes: ms };
    });
    out.sort(function (x, y) { return (order[x.group] - order[y.group]) || (x.special || '').localeCompare(y.special || '') || x.title.localeCompare(y.title) || x.name.localeCompare(y.name); });
    var seen = {}, key = function (r) { return r.group + '|' + (r.special || '') + '|' + r.title; };
    out.forEach(function (r) { seen[key(r)] = (seen[key(r)] || 0) + 1; });
    out.forEach(function (r) { if (seen[key(r)] > 1) r.sub = r.name; });
    return out;
  }
  // the mode selected on a map's tile: the open one, else the one opened last for it, else its first
  function selected(row, open, last) {
    var has = function (g) { return !!g && row.modes.some(function (m) { return m.gameplay === g; }); };
    return has(open) ? open : has(last) ? last : row.modes[0].gameplay;
  }
  /* is the map prepared on this computer for the selected mode. ready: MapBuildPage.prepared's answer ({arena: {gameplay:
     true}}), null - not known yet -> {state: 'ready' | 'part' | 'none' | 'unknown', text (the mark's name), words (the tooltip's
     point)} */
  function readiness(row, gameplay, ready) {
    if (!ready) return { state: 'unknown', text: '', words: '' };
    var mine = ready[row.name] || {}, m = row.modes.filter(function (x) { return x.gameplay === gameplay; })[0] || row.modes[0];
    if (mine[m.gameplay]) return { state: 'ready', text: 'Prepared', words: 'Prepared on this computer: opens at once' };
    var other = row.modes.filter(function (x) { return mine[x.gameplay]; });
    if (other.length) return { state: 'part', text: 'Partly prepared', words: 'Prepared for ' + other.map(function (x) { return x.name; }).join(', ') + '; the objects of ' + m.name + ' are prepared on its first opening' };
    return { state: 'none', text: 'Not prepared', words: 'Not prepared yet: the first opening prepares it from the game\'s files, up to about a minute' };
  }
  // the tile's tooltip and a mode button's: what a click does
  function tileTitle(row, gameplay, ready) {
    var m = row.modes.filter(function (x) { return x.gameplay === gameplay; })[0] || row.modes[0], r = readiness(row, gameplay, ready), more = row.modes.length > 1;
    return row.title + '\nOpens the map with no replay' + (more ? ' in the selected mode, ' + m.name : '') + '.' +
      (more ? '\n\u2022 Another mode on the tile: opens the map in that mode at once and selects it' : '') +
      '\n\u2022 ' + (row.group === 'special' ? (row.special === 'Special map' ? 'A special map, never played in random battles' : 'A map of the ' + row.special + ' mode, never played in random battles') : row.kind) +
      (r.words ? '\n\u2022 ' + r.words : '');
  }
  function modeTitle(row, m, on) {
    return m.name + '\nOpens ' + row.title + ' in this mode: its bases, spawn areas and the objects the game shows in it.' + (on ? '\n\u2022 Selected: a click on the tile opens this mode too' : '') +
      (m.box ? '\n\u2022 Its own play area, smaller than the map\'s: drawn as a line on the ground' : '');
  }
  /* what the page keeps about the list (localStorage): the mode opened last for each map, the special maps hidden */
  var KEEP = 'bullba-map-list';
  function kept(store) { var v = null; try { v = JSON.parse(store.getItem(KEEP) || 'null'); } catch (e) {} return { modes: v && v.modes || {}, hideSpecial: !!(v && v.hideSpecial) }; }
  function keep(store, change) { var v = kept(store); change(v); try { store.setItem(KEEP, JSON.stringify(v)); } catch (e) {} return v; }
  function draw(box, o) {
    var node = root.BullbaRows.node, keptNow = kept(o.store), all = rows(o.cat), paints = [], group = null, hidden = keptNow.hideSpecial, specials = [];
    function heading(g) {
      var h = node('div', undefined, 'battle-list-group map-group'), n = all.filter(function (r) { return r.group === g.id; }).length;
      h.appendChild(node('span', g.title + ' (' + n + ')'));
      if (g.id === 'special') {
        var b = node('button', '', 'map-mode'); b.type = 'button';
        var say = function () {
          b.textContent = hidden ? 'Show' : 'Hide'; b.setAttribute('aria-expanded', String(!hidden));
          b.title = (hidden ? 'Show' : 'Hide') + ' special maps\n' + (hidden ? 'Lists' : 'Takes out of the list') + ' the maps made for special modes and events, never played in random battles.\n\u2022 Remembered';
          specials.forEach(function (x) { x.hidden = hidden; });
        };
        b.onclick = function (e) { e.stopPropagation(); hidden = !hidden; keep(o.store, function (v) { v.hideSpecial = hidden; }); say(); };
        h.appendChild(b); paints.push(say);
      }
      box.appendChild(h);
    }
    all.forEach(function (r) {
      if (group !== r.group) { group = r.group; heading(GROUPS.filter(function (g) { return g.id === r.group; })[0]); }
      var open = !!o.open && o.open.arena === r.name, sel = selected(r, open ? o.open.gameplay : null, keptNow.modes[r.name]);
      var row = node('div', undefined, 'battle-option map-option' + (o.rich ? ' rich' : ''));
      row.tabIndex = 0; row.setAttribute('role', 'option'); row.setAttribute('data-map', r.name); row.setAttribute('data-group', r.group); row.setAttribute('aria-selected', String(open));
      var label = node('span', r.title, 'battle-option-map'); label.appendChild(node('span', r.kind + (r.sub ? ' \u00b7 ' + r.sub : ''), 'battle-option-player')); row.appendChild(label);
      var mark = node('span', '', 'map-ready'); mark.setAttribute('role', 'img'); mark.setAttribute('data-tip-own', ''); row.appendChild(mark);
      var modesBox = node('span', undefined, 'map-option-modes');
      function choose(g) { keep(o.store, function (v) { v.modes[r.name] = g; }); o.choose(r.name, g); }
      if (r.modes.length === 1) modesBox.appendChild(node('span', r.modes[0].name, 'map-mode-one'));
      else {
        modesBox.setAttribute('role', 'group'); modesBox.setAttribute('aria-label', 'Mode');
        r.modes.forEach(function (m) {
          var x = node('button', m.name, 'map-mode'), on = m.gameplay === sel; x.type = 'button'; x.setAttribute('data-mode', m.gameplay); x.setAttribute('aria-pressed', String(on));
          x.title = modeTitle(r, m, on);
          x.onclick = function (e) { e.stopPropagation(); choose(m.gameplay); };
          x.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); };
          modesBox.appendChild(x);
        });
      }
      row.appendChild(modesBox);
      row.onclick = function () { choose(sel); };
      row.onkeydown = function (e) { if (e.target !== row) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(sel); } };
      if (r.group === 'special') specials.push(row);
      // the mark is an icon (the user on 1.67, 21.12: no words on a tile where an icon says it): a circle - full, half, empty -
      // drawn by viewer.css from data-state; its name and one sentence are its own tooltip (data-tip-own: tooltips.js)
      paints.push(function (ready) { var d = readiness(r, sel, ready); mark.setAttribute('data-state', d.state); mark.setAttribute('aria-label', d.text); mark.title = d.text ? d.text + '\n' + d.words + '.' : ''; row.title = tileTitle(r, sel, ready); });
      box.appendChild(row);
    });
    function paint(ready) { paints.forEach(function (f) { f(ready); }); }
    paint(o.ready || null);
    return paint;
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
  var api = { GROUPS: GROUPS, rows: rows, selected: selected, readiness: readiness, tileTitle: tileTitle, modeTitle: modeTitle, kept: kept, keep: keep, draw: draw, variant: variant, parse: parse, address: address, battle: battle };
  root.BullbaMapList = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
