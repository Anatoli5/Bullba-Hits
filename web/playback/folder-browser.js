/* The folder browser of Bullba Replays in the game's window (21.12.2026, BACKLOG 209; the user on 1.66: "if I want another
   folder than Downloads - I don't know how to do that"). The game's browser has no folder window of Windows, so the page
   shows one of its own: the usual places, a click enters a folder, each folder with the number of replay files it holds
   directly, 'Use this folder' takes it. The mod answers (mod replay_folders.browse_steps / choose, action 'replayBrowse')
   into data/replay-browse.js; the program keeps its Windows folder window (game-folder.js replays('pick')).
     view(answer)   what the panel shows for an answer of the mod (pure)
     session(o)     the walk: open(folder | null), up(), use(), close(); o {send(params), read() -> Promise(answer | null),
                    wait(ms) -> Promise, change(view), taken(source)} - no DOM (tests/test_folder_browser.cjs)
     show(o)        the panel over the page, one at a time */
(function (root) {
  'use strict';
  var EVERY = 250, SLOW = 10000, GIVE_UP = 180000;
  var W_WAIT = 'Reading the folder...', W_SLOW = 'Still waiting for the game. Folders are not read during a battle.', W_NONE = 'The game did not answer. Try again.';
  function count(n) { return n === 1 ? '1 replay' : n + ' replays'; }
  /* {where, up (a way up is there), here, canUse, rows [{name, path, note, off}], note, error} */
  function view(a) {
    var folder = a.folder || null, bad = !!a.error;
    var rows = (a.rows || []).map(function (r) {
      return { name: r.name, path: r.path, off: r.replays === -1,
        note: r.replays === -1 ? 'not readable' : r.replays == null ? (a.done ? '' : '...') : r.replays ? count(r.replays) : '' };
    });
    return { where: folder || 'Pick a place to start', up: !!folder, here: !folder || bad ? '' : a.replays ? count(a.replays) + ' in this folder' : 'No replays directly in this folder',
      canUse: !!folder && !bad, rows: rows, error: a.error || '',
      note: a.more ? 'and ' + a.more + ' more folders, not shown' : folder && !bad && !rows.length ? 'No folders inside.' : '' };
  }
  var serial = 0;
  function session(o) {
    var now = { folder: null }, turn = 0;
    function shown(extra) { var v = view(now); for (var k in extra) v[k] = extra[k]; o.change(v); }
    // one question: sent, then the mod's file read until it carries this question's word
    function put(params, got) {
      var mine = ++turn, ask = 'b' + Date.now().toString(36) + '-' + (++serial), spent = 0;
      o.send(Object.assign({ ask: ask }, params));
      (function look() {
        if (mine !== turn) return;
        o.read().then(function (a) { return a && a.ask === ask ? a : null; }, function () { return null; }).then(function (a) {
          if (mine !== turn) return;
          if (a) { spent = 0; got(a); if (a.done) return; }
          else if (spent >= GIVE_UP) return shown({ busy: false, canUse: false, error: W_NONE });
          else if (spent >= SLOW && spent < SLOW + EVERY) shown({ busy: true, canUse: false, here: '', note: W_SLOW });
          o.wait(EVERY).then(function () { spent += EVERY; look(); });
        });
      }());
    }
    function open(folder) {
      // the way up while the answer is awaited: where he came from, else the usual places
      now = { folder: folder || null, parent: folder && now.folder && folder.indexOf(now.folder) === 0 ? now.folder : null, rows: [] };
      shown({ busy: true, canUse: false, here: '', note: W_WAIT });
      put(folder ? { folder: folder } : {}, function (a) { now = a; shown({ busy: false }); });
    }
    return {
      open: open,
      // the parent as the mod named it; a drive's root (or a folder with no answer yet): the usual places
      up: function () { if (now.folder) open(now.parent || null); },
      use: function () {
        var folder = now.folder; if (!folder || now.error) return;
        shown({ busy: true, canUse: false, note: 'Saving the choice...' });
        put({ folder: folder, take: true }, function (a) {
          if (a.error || !a.taken) return shown({ busy: false, error: a.error || W_NONE });
          turn++; o.taken(a.taken);
        });
      },
      close: function () { turn++; }
    };
  }

  var shut = null;
  function show(o) {
    if (shut) shut();
    var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    var button = function (cls, text, title, act) { var b = el('button', cls, text); b.type = 'button'; b.title = title; b.onclick = act; return b; };
    var box = el('div', 'panel folder-browser'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Choose a folder of replays');
    var s = session({ send: o.send, read: o.read, wait: function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }, change: paint, taken: function (source) { close(); o.taken(source); } });
    var up = button('fb-up', '\u2191 Up', 'Up\nGoes to the folder this one lies in.\n\u2022 From a drive: back to the usual places', function () { s.up(); });
    var where = el('span', 'fb-path'), here = el('div', 'fb-here'), list = el('div', 'fb-list'), note = el('div', 'fb-note'), error = el('div', 'fb-error');
    var use = button('fb-use', 'Use this folder', 'Use this folder\nLists the replays of the folder shown above.\n\u2022 It replaces the other folder chosen before\n\u2022 Only read: nothing in it is changed', function () { s.use(); });
    var no = button('fb-cancel', 'Cancel', 'Cancel\nCloses this and keeps the folder as it was.', function () { close(); });
    var line = el('div', 'fb-where'), foot = el('div', 'fb-foot'); line.append(up, where); foot.append(use, no);
    box.append(el('div', 'fb-head', 'Choose a folder of replays'), line, here, list, note, error, foot);
    function paint(v) {
      where.textContent = v.where; up.hidden = !v.up; here.textContent = v.here; note.textContent = v.note; error.textContent = v.error; use.hidden = !v.canUse;
      // the counts arrive after the names: the list keeps its place
      var top = list.scrollTop, focus = list.contains(document.activeElement) ? document.activeElement.getAttribute('data-path') : null;
      list.replaceChildren.apply(list, v.rows.map(function (r) {
        var b = button('fb-row', '', r.name + (r.off ? '\nWindows does not let this folder be read.' : '\nOpens this folder.\n\u2022 ' + r.path), function () { if (!r.off) s.open(r.path); });
        b.setAttribute('data-path', r.path); b.setAttribute('aria-disabled', String(r.off));
        b.append(el('span', 'fb-name', r.name), el('span', 'fb-count', r.note)); return b;
      }));
      list.scrollTop = top;
      if (focus) [].forEach.call(list.children, function (b) { if (b.getAttribute('data-path') === focus) b.focus(); });
    }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } }
    function close() { s.close(); box.remove(); document.removeEventListener('keydown', key, true); if (shut === close) shut = null; }
    shut = close; document.addEventListener('keydown', key, true); document.body.appendChild(box);
    s.open(null); no.focus();
  }
  var api = { view: view, session: session, show: show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaFolderBrowser = api;
}(typeof window !== 'undefined' ? window : globalThis));
