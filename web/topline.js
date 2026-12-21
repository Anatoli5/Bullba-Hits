/* THE TOP LINE (BACKLOG 171, the user 12-13.12.2026: Bullba Hits and Bullba Replays look like ONE product at the top; his
   word of 13.12: ONE reused block in both pages, not two blocks made alike). One module builds the whole line in both
   pages - its markup, its behaviour, the window control and the order in which it gives way; web/topline.css is its one
   block of style (Replays' look). A page passes data and fills only what is its own: the battle menu's rows, the
   quick-settings slot, the Settings content. Agreed on the preview outputs/preview/header.html (rounds 1-5).

   BullbaTopLine.build(o):
     o.page        'hits' | 'replays' - which entry is lit
     o.icons       {hits, replays}: the two entry icons; o.onGo(page): the other entry pressed
     o.clearance   px kept clear on EACH side of the window (page data: Hits' left column, Replays' team lists)
     o.battleTitle the battle tile's words in the help mode
     o.slot        [nodes] - the page's quick settings; empty: no slot and no separator
     o.settings    the page's Settings content (a node): it opens under the line, inside the line's box
     o.settingsTitle, o.helpTitle, o.onSettings(open)
     o.window      {kept: what the full-screen switch keeps ('battle and hit'), onStep(step), onFull(), onClose()}
   It returns {root, row, panel, settingsButton, quick, battle: {pick, button, title, sub, vehicle, menu, open(on)},
   setVersion(text), setWindow({step, full, live}), setMark(where, tip), fit()}.
   fit() gives way in one order, the same in both pages: (1) the map name shortens (CSS: the battle group is the one
   part that shrinks), (2) the slot folds into Settings - its nodes move to the top of the panel under "Quick
   settings", and come back when there is room, (3) the vehicle tile in the battle tile shortens (CSS, as the map name).
   The box is as wide as its content, centred on the window, limited only by the window less the clearances.

   The window's size step (BACKLOG 94) is one value for both pages: kept under its own key, read and written here
   (windowStep / setWindowStep); a page tells the mod ('windowSize'), the mod sizes the open window.
   Uses BullbaRows (web/hit-rows.js): openLink for the entry buttons. */
(function (root) {
  'use strict';
  var TITLES = {hits: 'Bullba Hits', replays: 'Bullba Replays'};   // presentation.py WINDOW_TITLES
  var PAGE_WORDS = {hits: 'The hits of your recorded battles: the armour from the shooter’s point of view.',
    replays: 'Plays a recorded battle in 3D from its replay.'};
  var STEPS = 7, STEP_DEFAULT = 1;
  var STEP_WORDS = ['the whole screen', 'the usual size', 'a one-row vehicle carousel free', 'a two-row vehicle carousel free',
    'smaller', 'smaller still', 'the smallest'];
  var STEP_KEY = 'bullba-window-step';
  var TITLE_MIN = 80;   // px: under it a shortened map name is a stub - the slot folds first

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sep() { var s = el('span', 'bb-tl-sep'); s.setAttribute('aria-hidden', 'true'); return s; }
  function group(cls) { var g = el('span', 'bb-tl-group ' + cls); for (var i = 1; i < arguments.length; i++) if (arguments[i]) g.appendChild(arguments[i]); return g; }
  function btn(cls, text, id) { var b = el('button', cls, text); b.type = 'button'; if (id) b.id = id; return b; }
  function validStep(n) { if (n == null || n === '' || typeof n === 'boolean') return null; n = Math.round(Number(n)); return n >= 0 && n < STEPS ? n : null; }

  // The one stored step of both pages; before it existed Hits kept it in its own Settings (#window-size-value), read once.
  function windowStep() {
    var n = null;
    try { n = validStep(JSON.parse(root.localStorage.getItem(STEP_KEY))); } catch (e) { n = null; }
    if (n != null) return n;
    try { var box = JSON.parse(root.localStorage.getItem('bullba-settings')); n = validStep(box && box.values && box.values['window-size-value']); } catch (e) { n = null; }
    return n != null ? n : STEP_DEFAULT;
  }
  function setWindowStep(n) {
    n = validStep(n); if (n == null) return null;
    try { root.localStorage.setItem(STEP_KEY, JSON.stringify(n)); } catch (e) { /* storage refused: the session's value only */ }
    return n;
  }

  function build(o) {
    var R = root.BullbaRows, page = o.page === 'replays' ? 'replays' : 'hits';
    var box = el('div', 'bb-tl'); box.id = 'bb-tl'; box.setAttribute('data-page', page);
    if (o.clearance != null) box.style.setProperty('--bb-tl-clear', Math.max(0, Math.round(o.clearance)) + 'px');
    var row = el('div', 'bb-tl-row'); box.appendChild(row);

    // ---- the mode switch: two entry buttons (the current one lit) and the plate with the title and the version ----
    var tile = el('span', 'bb-tl-tile'), goButtons = {}; tile.setAttribute('role', 'group'); tile.setAttribute('aria-label', 'Bullba pages');
    ['hits', 'replays'].forEach(function (p) {
      var cur = p === page, name = TITLES[p];
      var b = R.openLink(name, name + '\n' + PAGE_WORDS[p] + (cur ? '\n• Lit: the page you are on' : '\n• Click: opens it; this page closes'),
        function () { if (!cur && o.onGo) o.onGo(p); }, 'button', o.icons[p]);
      b.id = 'bb-go-' + p; b.className = 'bb-tl-go'; b.setAttribute('aria-pressed', String(cur)); goButtons[p] = b;
      tile.appendChild(b);
    });
    var plate = el('span', 'bb-tl-plate'); plate.id = 'bb-tl-plate';
    var plateName = el('b', null, TITLES[page]), plateVer = el('span', 'bb-tl-ver', '');
    plate.appendChild(plateName); plate.appendChild(plateVer);
    tile.appendChild(plate);
    function setVersion(text) {
      text = String(text || '');
      plateVer.textContent = text;
      plate.title = TITLES[page] + (text ? ' ' + text : '') + '\nThe page you are on and the version of the mod.';
      document.title = TITLES[page] + (text ? ' ' + text.split(' ')[0] : '');   // the game window's frame shows it
    }
    setVersion('');

    // ---- the battle chooser: the battle tile (viewer.css .heading-tile) and its list (.battle-list, .battle-option) ----
    var pick = el('div', 'heading-pick bb-tl-pick'); pick.id = 'bb-tl-pick';
    var tbtn = btn('heading-tile bb-tl-battle', null, 'bb-tl-battle');
    tbtn.setAttribute('aria-haspopup', 'listbox'); tbtn.setAttribute('aria-controls', 'bb-tl-menu'); tbtn.setAttribute('aria-expanded', 'false');
    tbtn.title = o.battleTitle || '';
    var head = el('span', 'bb-tl-head'), title = el('span', 'heading-title bb-tl-title', 'Loading…'); title.id = 'bb-tl-title';
    var sub = el('span', 'bb-tl-sub', ''); sub.id = 'bb-tl-sub';
    head.appendChild(title); head.appendChild(sub);
    var veh = el('span', 'heading-vehicle bb-tl-vehicle'); veh.id = 'bb-tl-vehicle';
    var caret = el('span', 'heading-caret', '▾'); caret.setAttribute('aria-hidden', 'true');
    tbtn.appendChild(head); tbtn.appendChild(veh); tbtn.appendChild(caret);
    var menu = el('div', 'battle-list bb-tl-menu'); menu.id = 'bb-tl-menu'; menu.setAttribute('role', 'listbox'); menu.setAttribute('aria-label', 'Battles'); menu.hidden = true;
    pick.appendChild(tbtn); pick.appendChild(menu);
    function rows() { return [].slice.call(menu.querySelectorAll('[role=option]')); }
    function openMenu(on) {
      if (on && tbtn.disabled) on = false;
      menu.hidden = !on; tbtn.setAttribute('aria-expanded', String(!!on));
      if (on) { var r = menu.querySelector('[aria-selected=true]') || rows()[0]; if (r) r.focus(); }
    }
    tbtn.onclick = function () { openMenu(menu.hidden); };
    // Arrows walk the rows, Enter picks (the page's row), Escape and Tab hand the focus back to the tile
    pick.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Esc' || e.key === 'Tab') {
        if (menu.hidden) return;
        openMenu(false); if (e.key !== 'Tab') { tbtn.focus(); e.preventDefault(); }
        return;
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(e.key) < 0) return;
      e.preventDefault(); if (menu.hidden) { openMenu(true); return; }
      var rs = rows(), i = rs.indexOf(document.activeElement);
      var next = e.key === 'Home' ? 0 : e.key === 'End' ? rs.length - 1 : Math.max(0, Math.min(rs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      if (rs[next]) rs[next].focus();
    });
    document.addEventListener('pointerdown', function (e) { if (!menu.hidden && !pick.contains(e.target)) openMenu(false); });
    var gBattle = group('bb-tl-battle-group', pick);
    (o.battleExtra || []).forEach(function (n) { gBattle.appendChild(n); });

    // ---- the quick-settings slot (the only page-specific part); empty: no group, no separator ----
    var slotNodes = (o.slot || []).filter(Boolean), gSlot = slotNodes.length ? group('bb-tl-slot') : null, slotSep = gSlot ? sep() : null;
    slotNodes.forEach(function (n) { gSlot.appendChild(n); });

    // ---- Settings, the window control (size steps, full screen, close in full screen), help ----
    var sBtn = btn('bb-tl-btn bb-tl-settings', 'Settings ▾', 'bb-tl-settings'); sBtn.title = o.settingsTitle || '';
    sBtn.setAttribute('aria-pressed', 'false');
    var panel = el('div', 'bb-tl-panel'); panel.id = 'bb-tl-panel'; panel.hidden = true;
    var quick = el('section', 'set-block bb-tl-quick'); quick.appendChild(el('h3', 'set-title', 'Quick settings')); quick.hidden = true;
    panel.appendChild(quick); if (o.settings) panel.appendChild(o.settings);
    function openSettings(on) {
      panel.hidden = !on; sBtn.setAttribute('aria-pressed', String(!!on)); sBtn.classList.toggle('on', !!on);
      if (o.onSettings) o.onSettings(!!on);
    }
    sBtn.onclick = function () { openSettings(panel.hidden); };

    var W = o.window || {}, win = el('span', 'bb-tl-win'); win.setAttribute('role', 'group'); win.setAttribute('aria-label', 'Window');
    var smaller = btn('bb-tl-btn bb-tl-wbtn', '−', 'bb-tl-smaller'), larger = btn('bb-tl-btn bb-tl-wbtn', '+', 'bb-tl-larger');
    smaller.setAttribute('aria-label', 'Smaller window'); larger.setAttribute('aria-label', 'Larger window');
    var full = btn('bb-tl-btn bb-tl-wbtn', null, 'bb-tl-full'); full.setAttribute('aria-label', 'Full screen');
    full.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    var close = btn('bb-tl-btn bb-tl-wbtn', '✕', 'bb-tl-close'); close.setAttribute('aria-label', 'Close');
    close.title = 'Close\nCloses ' + TITLES[page] + ' (the full-screen view has no window frame and no close button of its own).';
    var state = {step: windowStep(), full: false, live: false};
    // 21.12 (the user on 1.65): which of the window's buttons exist where - THE one place deciding it. In the game (the
    // mod sizes the game's window: data-host=game, web/host.js) the size steps, full screen, and in its full-screen view
    // the close button. Outside the game (Bullba Hits' program, a browser tab) the window's own frame sizes and closes
    // it: full screen alone - the Fullscreen API, which the program follows with its whole window (F11 and Esc there too)
    function inGame() { var d = root.document && root.document.documentElement; return !!d && d.getAttribute('data-host') === 'game'; }
    function setWindow(s) {
      if (s) { if (validStep(s.step) != null) state.step = validStep(s.step); if (s.full != null) state.full = !!s.full; if (s.live != null) state.live = !!s.live; }
      var n = state.step, now = '\n• Now: step ' + (n + 1) + ' of ' + STEPS + ', ' + STEP_WORDS[n], game = inGame();
      var away = state.live ? '' : '\n• Not connected to the game now';
      smaller.disabled = !state.live || n >= STEPS - 1; larger.disabled = !state.live || n <= 0;
      smaller.title = 'Smaller window\nMakes the game’s window one step smaller.' + now
        + '\n• Steps 3 and 4: the hangar’s vehicle carousel stays free below - one row, two rows\n• One step for both pages, kept' + away;
      larger.title = 'Larger window\nMakes the game’s window one step larger.' + now + '\n• Step 1: the whole screen\n• One step for both pages, kept' + away;
      smaller.hidden = larger.hidden = state.full || !game; close.hidden = !state.full || !game;
      full.setAttribute('aria-pressed', String(state.full)); full.classList.toggle('on', state.full);
      full.title = !game ? (state.full ? 'Exit full screen\nBack to the window.\n• Esc or F11 does the same'
          : 'Full screen\nShows ' + TITLES[page] + ' over the whole screen, without the window’s frame.\n• F11 does the same\n• Esc, F11 or this button returns to the window')
        : state.full ? 'Exit full screen\nBack to the window, with the same ' + (W.kept || 'view') + '.\n• Esc does the same'
        : 'Full screen\nShows ' + TITLES[page] + ' over the whole screen, without the window’s frame.\n• the view opens again with the same ' + (W.kept || 'view') + '\n• this button or Esc returns to the window';
    }
    function step(by) {
      var n = Math.max(0, Math.min(STEPS - 1, state.step + by)); if (n === state.step) return;
      state.step = setWindowStep(n); setWindow(); if (W.onStep) W.onStep(n);
    }
    smaller.onclick = function () { step(1); }; larger.onclick = function () { step(-1); };
    full.onclick = function () { if (W.onFull) W.onFull(); }; close.onclick = function () { if (W.onClose) W.onClose(); };
    [smaller, larger, full, close].forEach(function (b) { win.appendChild(b); });
    setWindow();
    var help = btn('help-dot bb-tl-help', '?', 'bb-tl-help'); help.setAttribute('aria-label', 'Help');
    help.setAttribute('data-help-for', 'bb-tl-help'); help.title = o.helpTitle || '';

    [group('bb-tl-pages', tile), sep(), gBattle, sep(), gSlot, slotSep, group('bb-tl-window', sBtn, win), sep(), group('bb-tl-helpg', help)]
      .forEach(function (n) { if (n) row.appendChild(n); });
    box.appendChild(panel);

    // ---- giving way, in the one order ----
    function over() { return Math.max(0, row.scrollWidth - row.clientWidth); }
    function fold(on) {
      if (!gSlot) return;
      if (on === !quick.hidden) return;
      if (on) { slotNodes.forEach(function (n) { var r = el('div', 'srow'); r.appendChild(n); quick.appendChild(r); }); }
      else { [].slice.call(quick.querySelectorAll('.srow')).forEach(function (r) { while (r.firstChild) gSlot.appendChild(r.firstChild); r.parentNode.removeChild(r); }); }
      quick.hidden = !on; gSlot.hidden = slotSep.hidden = on; box.classList.toggle('bb-tl-folded', on);
    }
    function fit() {
      fold(false);
      var did = [], cut = title.scrollWidth > title.clientWidth + 1;
      if (cut || title.clientWidth === 0) did.push(title.clientWidth === 0 ? 'map name gone' : 'map name shortened');
      // the slot folds once the line overflows, or the map name is cut down to a stub (a short name is not a stub)
      if (gSlot && (over() > 0 || (cut && title.clientWidth < TITLE_MIN))) { fold(true); did.push('slot folded into Settings'); }
      var vt = veh.firstElementChild;
      if (vt && vt.scrollWidth > vt.clientWidth + 1) did.push('vehicle tile shortened');
      // the line's bottom edge (without the open panel), for what a page keeps below it (Hits' heading)
      var rb = row.getBoundingClientRect(), bs = root.getComputedStyle ? root.getComputedStyle(box) : null;
      var below = bs ? (parseFloat(bs.paddingBottom) || 0) + (parseFloat(bs.borderBottomWidth) || 0) : 5;
      if (rb.bottom > 0) document.documentElement.style.setProperty('--bb-tl-bottom', Math.round(rb.bottom + below) + 'px');
      return {did: did, over: over()};
    }
    if (typeof root.addEventListener === 'function') root.addEventListener('resize', fit);
    // A mark that asks for the player's answer (the removed game modes, web/replay-limit.js): a dot on the Settings button
    // where the answer is given ('settings'), or on the other page's entry when it is given there ('replays' / 'hits');
    // `tip` (lines) joins the button's own tooltip while the mark stands. setMark(null) takes it away.
    var marks = {settings: sBtn, hits: goButtons.hits, replays: goButtons.replays}, bare = {};
    function setMark(where, tip) {
      Object.keys(marks).forEach(function (k) {
        var b = marks[k]; if (!b) return;
        if (!(k in bare)) bare[k] = b.title;
        var on = k === where;
        b.classList.toggle('bb-tl-marked', on);
        b.title = on && tip ? bare[k] + '\n' + tip : bare[k];
      });
    }
    return {root: box, row: row, panel: panel, settingsButton: sBtn, quick: quick, openSettings: openSettings, setMark: setMark,
      battle: {pick: pick, button: tbtn, title: title, sub: sub, vehicle: veh, menu: menu, open: openMenu},
      setVersion: setVersion, setWindow: setWindow, windowState: function () { return {step: state.step, full: state.full, live: state.live}; }, fit: fit};
  }
  // The version the plate shows, one formula for both pages (18.12.2026, BACKLOG 199): the PAGE's own stamped version
  // (<html data-version>, the build stamps it; 'dev' from the working tree), and the version of the mod that wrote the
  // records only when it differs or the page has none
  function versionText(page, records) {
    page = page && page !== 'dev' ? String(page) : ''; records = records ? String(records) : '';
    return [page || records, page && records && records !== page ? 'records ' + records : ''].filter(Boolean).join(' \u00b7 ');
  }
  // Full screen OUTSIDE the game, one way for both pages (21.12.2026, the user on 1.65: the button did nothing in the
  // program, nor F11). In Bullba Hits' program the window's own full screen (web/game-folder.js toggleFull: the program
  // makes its window cover the monitor; F11 and Esc there too, and it tells the state back - onFull); in a browser tab
  // the Fullscreen API. outsideFull() the state now; toggleOutsideFull() -> Promise; watchOutsideFull(fn) fn on each change.
  function outsideFull() {
    var GF = root.BullbaGameFolder;
    return !!(GF && GF.windowFull && GF.windowFull()) || !!(root.document && root.document.fullscreenElement);
  }
  function toggleOutsideFull() {
    var GF = root.BullbaGameFolder, d = root.document, r = null;
    if (GF && GF.toggleFull && GF.toggleFull()) return Promise.resolve();
    if (!d) return Promise.resolve();
    if (d.fullscreenElement) r = d.exitFullscreen ? d.exitFullscreen() : null;
    else if (d.documentElement.requestFullscreen) r = d.documentElement.requestFullscreen();
    return r && r.then ? r : Promise.resolve();
  }
  function watchOutsideFull(fn) {
    var GF = root.BullbaGameFolder;
    if (GF && GF.onFull) GF.onFull(function () { fn(); });
    if (root.document && root.document.addEventListener) root.document.addEventListener('fullscreenchange', fn);
  }
  var api = {versionText: versionText, build: build, windowStep: windowStep, setWindowStep: setWindowStep, STEPS: STEPS, STEP_WORDS: STEP_WORDS, TITLES: TITLES,
    outsideFull: outsideFull, toggleOutsideFull: toggleOutsideFull, watchOutsideFull: watchOutsideFull};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BullbaTopLine = api;
}(typeof window !== 'undefined' ? window : globalThis));
