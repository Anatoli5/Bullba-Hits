/* The game's folder for the pages outside the game (17.12.2026, BACKLOG 111 / 131 part F2): in an ordinary Chromium browser
   the page is given the World of Tanks folder ONCE (showDirectoryPicker; the handle kept in IndexedDB 'bullba-game-folder',
   as the fog page keeps its own - outputs/preview/fog/page.js) and reads the game's files through it. 18.12.2026 (the
   owner's word, the shared map store): the same window carries ONE checkbox, ticked by default - also allow saving; then
   the folder is asked for 'readwrite' and the pages write ONLY under mods/configs/local.armor_inspector/mapstore/
   (web/map-store.js publishTo) and, 22.12, the player's own fog looks, looks/own.js (save below); unticked or refused,
   read only and everything works as before. A folder allowed for reading only stays so until the user clicks allowSaving's control (saveControl) - never a prompt of its own.
     BullbaGameFolder.open(o)      -> Promise<reader>: the stored folder when the browser still allows it, else the prompt
                                      (o.parent: where it stands - the place of the page's "cannot read" message; o.what:
                                      the page's own name for the words; o.reads: what it reads, 'the replays and maps' by
                                      default; o.later: a "Not now" that closes it, resolving null) until a right folder
                                      is given
     BullbaGameFolder.stored()     -> Promise<reader | null>: the stored folder only, no prompt (null: not allowed now)
     BullbaGameFolder.reader(h)    -> the reader over a directory handle: {size(path), read(path, offset, length) ->
                                      Promise<Uint8Array>, list(dir) -> names, stat(path) -> {size, mtime, dir} | null,
                                      file(path) -> File, text(path), handle, entries(dir) -> [{name, kind}] (one
                                      enumeration, its handles kept), tagged(purpose) -> the same reader counting its
                                      calls under that purpose, counts() -> {purpose: {lists, entries, lookups, metas,
                                      reads, bytes}}}; paths relative to the game folder,
                                      'res/packages/scripts.pkg' (part E's reader, web/battle/vehicles.js)
     BullbaGameFolder.kv(db, store) -> {get, put, del, all}: a key-value store in IndexedDB (promises)
     BullbaGameFolder.check(h)     -> Promise<{ok, why}>: is it the game's own folder (WorldOfTanks.exe, res/packages)
     BullbaGameFolder.likelyPath(href) the game folder this page lies in ('C:\Games\World_of_Tanks_NA'), or null
     BullbaGameFolder.pathOf(url)  the game-folder path of one of the page's own URLs (its scripts, data/), or null
     BullbaGameFolder.worker(main, files) -> Worker: THE ONE STARTER of the pages' workers (battle-page.js,
                                      mapbuild-page.js, Hits' builder). A blob worker running main(); with `files`
                                      ({absolute URL: Blob}) its importScripts of those URLs reads the Blob instead - an
                                      ordinary browser refuses importScripts of file:// (BACKLOG 111, NOTEBOOK B24), the
                                      game's CEF 109 allows it, so in the game `files` is null and nothing changes.
                                      worker.stop() ends it and frees its URL.
     BullbaGameFolder.scripts(reader, urls) -> Promise<{url: File}>: the files map for worker() of the page's own URLs
                                      (from disk only; from a web address {} - the worker imports them natively)
     BullbaGameFolder.canSave()    -> Promise<bool>: the stored folder is allowed for writing now (no prompt)
     BullbaGameFolder.allowSaving() -> Promise<bool>: the browser asked to allow writing the stored folder (on a click)
     BullbaGameFolder.save(dir, name, bytes) -> Promise: a small file of the mod's folder written whole (no prompt; refused
                                      where writing is not allowed)
     BullbaGameFolder.saveControl(parent) -> the one control that does it (a button; gone when writing is allowed)
     BullbaGameFolder.source()     -> 'shell' | 'browser' | null: where this visit's folder came from
     BullbaGameFolder.replays(what), onReplays(fn), dropFile(file), withReplays(rd, handle): the replays of another folder
                                      in the desktop program (21.12.2026, BACKLOG 209; below, "the replays of another folder")
   19.12.2026 (BACKLOG 194): in Bullba Hits' own program (the desktop shell, shell/BullbaShell.cs: window.chrome.webview)
   stored() and open() take the folder from the shell - already allowed, no panel, no chooser, no browser question; the
   saving choice decides whether the shell's handle allows writing, and allowSaving() asks the shell, not the browser
   (the reader's handle is replaced in place: reader.rehandle). The shell silent for SHELL_WAIT: the browser's way.
   Classic script: the page, a Web Worker (the reader alone, no DOM touched) and node (the pure parts). */
(function (root) {
  'use strict';
  var EXE = 'WorldOfTanks.exe', PACKAGES = 'res/packages', MOD_DIR = 'mods/configs/local.armor_inspector';
  var DB = 'bullba-game-folder', STORE = 'h', KEY = 'game', WRITE = 'write';   // WRITE: the user's choice to allow saving
  // the names of folders that lie inside the game folder: picked by mistake, they get their own words
  var INSIDE = ['res', 'packages', 'mods', 'configs', 'local.armor_inspector', 'web', 'data', 'replays', 'res_mods', 'win64',
    'win32', 'playback', 'mapraw', 'battles', 'replay', 'screenshots', 'updates', 'bullba_hits'];

  // ---- paths -----------------------------------------------------------------------------------------------------------
  function norm(p) { return String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/'); }
  var MOD_RE = /^(file:\/\/\/?(.*?)\/)mods\/configs\/local\.armor_inspector\//i;
  function here() { return typeof location !== 'undefined' ? String(location.href) : ''; }
  /* the folder a file:// page under <game>/mods/configs/local.armor_inspector/ lies in, as Windows writes it */
  function likelyPath(href) {
    var m = MOD_RE.exec(String(href == null ? here() : href));
    if (!m) return null;
    var p; try { p = decodeURIComponent(m[2]); } catch (e) { p = m[2]; }
    return p.replace(/\//g, '\\').replace(/^([a-z]):/, function (s, d) { return d.toUpperCase() + ':'; });
  }
  /* the game-folder path of a URL of the page's own folder (scripts, data files); the page's mod folder is the URL's
     part before mods/configs/local.armor_inspector/, or (a copy of the page outside a game folder) `base` */
  function pathOf(url, base) {
    var u = String(url).replace(/[?#].*$/, ''), m = MOD_RE.exec(u), rest;
    if (m) rest = MOD_DIR + '/' + u.slice(m[0].length);
    else if (base && u.toLowerCase().indexOf(String(base).toLowerCase()) === 0) rest = MOD_DIR + '/' + u.slice(String(base).length);
    else return null;
    try { return decodeURIComponent(rest); } catch (e) { return rest; }
  }

  // ---- the reader over a directory handle ------------------------------------------------------------------------------
  function notFound(path) { var e = new Error('not in the game folder: ' + path); e.name = 'NotFoundError'; e.missing = true; return e; }
  async function child(dir, name, kind) {
    // the exact name first; the folder's own spelling of it next (Windows names are case-blind, the handles are not)
    try { return kind === 'file' ? await dir.getFileHandle(name) : await dir.getDirectoryHandle(name); } catch (e) { /* below */ }
    var low = name.toLowerCase();
    for await (var entry of dir.values()) if (entry.kind === kind && entry.name.toLowerCase() === low) return entry;
    return null;
  }
  /* 18.12.2026 (BACKLOG 189): the reader keeps what it learnt of the folder - a directory's listing (one enumeration,
     its entries' handles kept), a file's handle - so a file known from a listing is opened by its handle with no lookup,
     no "is it a folder" probe, and a failed lookup never lists its folder twice. It counts its actual calls on the
     handles by purpose (tagged(purpose): the same reader, its calls counted under that name; counts()): lists
     (enumerations) and the entries they gave, lookups (getFileHandle / getDirectoryHandle), metas (getFile: a file's
     size and time), reads and their bytes. */
  function reader(top) {
    var dirs = new Map(), files = new Map(), handles = new Map(), listings = new Map(), tally = {};
    function count(p, k, n) {
      var t = tally[p] || (tally[p] = { lists: 0, entries: 0, lookups: 0, metas: 0, reads: 0, bytes: 0 });
      t[k] += n == null ? 1 : n;
    }
    function parent(path) { var i = path.lastIndexOf('/'); return [i < 0 ? '' : path.slice(0, i), path.slice(i + 1)]; }
    // one enumeration of a folder: its entries by their lower-case names, each file's and folder's handle kept
    async function listing(path, d, p) {
      var seen = new Map(), out = [];
      count(p, 'lists');
      for await (var entry of d.values()) {
        out.push(entry); seen.set(entry.name.toLowerCase(), entry);
        var at = path ? path + '/' + entry.name : entry.name;
        if (entry.kind === 'file') handles.set(at, entry);
        else if (!dirs.has(at)) dirs.set(at, Promise.resolve(entry));
      }
      count(p, 'entries', out.length);
      listings.set(path, seen);
      return out;
    }
    // a child by its exact name, else by the folder's own spelling of it (Windows names are case-blind, the handles are
    // not) - from the folder's one listing
    async function find(path, d, name, kind, p) {
      count(p, 'lookups');
      try { return kind === 'file' ? await d.getFileHandle(name) : await d.getDirectoryHandle(name); } catch (e) { /* below */ }
      var seen = listings.get(path);
      if (!seen) { await listing(path, d, p); seen = listings.get(path); }
      var e = seen.get(name.toLowerCase());
      return e && e.kind === kind ? e : null;
    }
    function dir(path, p) {
      path = norm(path);
      if (!path) return Promise.resolve(top);
      if (dirs.has(path)) return dirs.get(path);
      var pn = parent(path), q = dir(pn[0], p).then(function (d) { return d ? find(pn[0], d, pn[1], 'directory', p) : null; });
      dirs.set(path, q);
      // a folder not there is not remembered: the page's first saved map makes it (21.12, backlog 198)
      q.then(function (d) { if (!d && dirs.get(path) === q) dirs.delete(path); }, function () { dirs.delete(path); });
      return q;
    }
    function fileHandle(path, p) {
      path = norm(path);
      if (handles.has(path)) return Promise.resolve(handles.get(path));
      var pn = parent(path);
      return dir(pn[0], p).then(function (d) { return d ? find(pn[0], d, pn[1], 'file', p) : null; }).then(function (h) {
        if (h) handles.set(path, h);
        return h;
      });
    }
    // a File is a snapshot: one changed on disk since (a replay the game finished writing) is taken again
    function file(path, fresh, p) {
      path = norm(path);
      if (!fresh && files.has(path)) return files.get(path);
      var q = fileHandle(path, p).then(function (h) { if (!h) throw notFound(path); count(p, 'metas'); return h.getFile(); });
      files.set(path, q); q.catch(function () { files.delete(path); handles.delete(path); });
      return q;
    }
    async function bytes(path, offset, length, p) {
      for (var attempt = 0; ; attempt++) {
        var f = await file(path, attempt > 0, p);
        try {
          var b = offset == null ? f : f.slice(offset, length == null ? undefined : offset + length);
          count(p, 'reads');
          var out = new Uint8Array(await b.arrayBuffer());
          count(p, 'bytes', out.length);
          return out;
        } catch (e) { if (attempt || e.missing) throw e; }
      }
    }
    // a name that looks like a file (an extension) is looked up as a file first: no folder probe for it
    function fileLike(path) { return /\.[^./]+$/.test(path); }
    // the folder's entries [{name, kind}], listed now (one enumeration; their handles kept for stat and read)
    async function entries(path, p) {
      path = norm(path);
      var d = await dir(path, p);
      if (!d) throw notFound(path);
      return (await listing(path, d, p)).map(function (e) { return { name: e.name, kind: e.kind }; });
    }
    // the shell's handle that allows writing replaces a read-only one (allowSaving): what was learnt through the old one goes
    function rehandle(h) { top = h; dirs.clear(); files.clear(); handles.clear(); listings.clear(); }
    function make(p) {
      return {
        get handle() { return top; },
        rehandle: rehandle,
        file: function (path) { return file(path, false, p); },
        size: function (path) { return file(path, false, p).then(function (f) { return f.size; }); },
        read: function (path, offset, length) { return bytes(path, offset, length, p); },
        text: function (path) { return bytes(path, null, null, p).then(function (b) { return new TextDecoder('utf-8').decode(b); }); },
        list: function (path) { return entries(path, p).then(function (es) { return es.map(function (e) { return e.name; }); }); },
        entries: function (path) { return entries(path, p); },
        // {size, mtime (whole seconds), dir} or null for nothing there
        stat: async function (path) {
          path = norm(path);
          if (!handles.has(path)) {
            var asDir = !fileLike(path) || listings.has(path);
            if (asDir) {
              var d = await dir(path, p).catch(function () { return null; });
              if (d) return { size: 0, mtime: 0, dir: true };
            }
            var h = await fileHandle(path, p).catch(function () { return null; });
            if (!h) {
              if (asDir) return null;
              var d2 = await dir(path, p).catch(function () { return null; });
              return d2 ? { size: 0, mtime: 0, dir: true } : null;
            }
          }
          var f = await file(path, true, p).catch(function () { return null; });
          return f ? { size: f.size, mtime: Math.floor(f.lastModified / 1000), dir: false } : null;
        },
        tagged: function (q) { return make(q); },
        counts: function () { return JSON.parse(JSON.stringify(tally)); }
      };
    }
    return make('other');
  }

  // ---- is it the game's own folder -------------------------------------------------------------------------------------
  async function check(h) {
    var likely = likelyPath(), name = String(h && h.name || '');
    var exe = await child(h, EXE, 'file').catch(function () { return null; });
    var res = await child(h, 'res', 'directory').catch(function () { return null; });
    var pk = res && await child(res, 'packages', 'directory').catch(function () { return null; });
    if (exe && pk) {
      // the page's own files are read from the folder too (its workers' scripts): a page that lies in a game folder needs
      // that folder, not another copy of the game without Bullba Hits
      if (likely) {
        var m = h, parts = MOD_DIR.split('/');
        for (var i = 0; i < parts.length && m; i++) m = await child(m, parts[i], 'directory').catch(function () { return null; });
        if (!m) return { ok: false, why: 'This World of Tanks folder has no Bullba Hits. Choose the one this page was opened from: ' + likely + '.' };
      }
      return { ok: true };
    }
    if (INSIDE.indexOf(name.toLowerCase()) >= 0 || /^bh_|\.wotreplay$/i.test(name))
      return { ok: false, why: '"' + name + '" is a folder inside the game folder. Choose the game folder itself - the one that holds ' + EXE + '.' };
    // the game folder one level down (C:\Games picked instead of C:\Games\World_of_Tanks_NA)
    try {
      for await (var entry of h.values()) {
        if (entry.kind !== 'directory') continue;
        if (await child(entry, EXE, 'file').catch(function () { return null; }))
          return { ok: false, why: 'The game folder is inside "' + name + '": choose "' + entry.name + '" itself.' };
      }
    } catch (e) { /* not listed: the words below */ }
    return { ok: false, why: '"' + name + '" holds no ' + EXE + '. Choose the World of Tanks folder itself' + (likely ? ' (' + likely + ').' : '.') };
  }

  // ---- the handle kept between visits ----------------------------------------------------------------------------------
  /* a small key-value store in the browser's IndexedDB (one database, one store): the folder's handle here, the replay
     catalogue's items (replay-files.js browserStore); every call a promise */
  function kv(name, store) {
    function run(mode, fn) {
      return new Promise(function (ok, no) {
        var rq = indexedDB.open(name, 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore(store); };
        rq.onerror = function () { no(rq.error); };
        rq.onsuccess = function () {
          var d = rq.result, tx = d.transaction(store, mode), r = fn(tx.objectStore(store));
          tx.oncomplete = function () { d.close(); ok(typeof r === 'function' ? r() : r && r.result); };
          tx.onerror = function () { d.close(); no(tx.error); };
        };
      });
    }
    return {
      get: function (k) { return run('readonly', function (s) { return s.get(k); }); },
      put: function (k, v) { return run('readwrite', function (s) { return s.put(v, k); }); },
      del: function (k) { return run('readwrite', function (s) { return s.delete(k); }); },
      all: function () {
        return run('readonly', function (s) {
          var out = {}, c = s.openCursor();
          c.onsuccess = function () { var cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
          return function () { return out; };
        });
      }
    };
  }
  var HANDLES = null;
  function db() { return HANDLES || (HANDLES = kv(DB, STORE)); }
  function supported() { return !!shellView() || (typeof root.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined'); }
  var current = null;   // this visit's reader
  async function kept() { try { return await db().get(KEY); } catch (e) { return null; } }

  // ---- the desktop shell (19.12.2026, BACKLOG 194) ---------------------------------------------------------------------
  /* Outside the game the pages may run in Bullba Hits' own program (shell/BullbaShell.cs, Microsoft Edge WebView2): it
     knows the game folder from where it is installed and gives the page the folder's handle already allowed - no panel,
     no chooser, no browser question. The page asks ({bullbaShell: 'folder', id, write}), the shell answers
     ({bullbaFolder: 1, id, write} with the handle in the message's additionalObjects, or {bullbaFolder: 0, id}). `write`
     is the user's saving choice (WRITE, ticked by default as in the panel): on, the handle allows writing; off, reading
     only, until allowSaving() asks the shell again. No answer within SHELL_WAIT, or a refusal: the page goes its own way
     as in a browser. In the game (CEF) and in a browser there is no chrome.webview and nothing here runs. */
  var SHELL_WAIT = 5000, shellGone = false, shellAsks = 0, shellWaiting = {}, shellListening = false, viaShell = null;
  function shellView() {
    try {
      var w = root.chrome && root.chrome.webview;
      return !shellGone && w && typeof w.postMessage === 'function' && typeof w.addEventListener === 'function' && root.top === root ? w : null;
    } catch (e) { return null; }
  }
  // the one listener of the shell's answers: the folder's ({bullbaFolder}) and the replay folders' ({bullbaReplays}, an
  // answer to replays() or, with no question waiting, the shell's own word: a replay file dropped on the icon or the window)
  function listen(view) {
    if (shellListening) return;
    shellListening = true;
    view.addEventListener('message', function (e) {
      var d = e && e.data;
      if (!d) return;
      var h = e.additionalObjects && e.additionalObjects[0];
      if (d.bullbaWindow != null) {   // the program's window: full screen or not (21.12)
        windowFullNow = !!d.full;
        fullHandlers.forEach(function (f) { try { f(windowFullNow); } catch (x) { /* the page's own */ } });
        return;
      }
      if (d.bullbaReplays != null) {
        var s = replayState(d, h), wait = d.id && replayWaiting[d.id];
        if (wait) { delete replayWaiting[d.id]; wait(s); }
        else replayHandlers.forEach(function (f) { try { f(s); } catch (x) { /* the page's own */ } });
        return;
      }
      if (d.bullbaFolder == null || !shellWaiting[d.id]) return;
      var done = shellWaiting[d.id];
      delete shellWaiting[d.id];
      done(d.bullbaFolder && h && h.kind === 'directory' ? h : null);
    });
  }
  // keep: a failed answer does not end the shell's part (allowSaving's second question)
  function fromShell(write, keep) {
    var view = shellView();
    if (!view) return Promise.resolve(null);
    listen(view);
    var id = ++shellAsks;
    return new Promise(function (ok) {
      var t = setTimeout(function () { if (shellWaiting[id]) { delete shellWaiting[id]; ok(null); } }, SHELL_WAIT);
      shellWaiting[id] = function (h) { clearTimeout(t); ok(h); };
      try { view.postMessage({ bullbaShell: 'folder', id: id, write: !!write }); }
      catch (e) { clearTimeout(t); delete shellWaiting[id]; ok(null); }
    }).then(function (h) { if (!h && !keep) shellGone = true; return h; });
  }
  function fromShellAgain(write) { return fromShell(write, true); }
  // the saving choice: what the user last chose in the panel or by allowSaving; never chosen - on (the panel's default)
  async function wantWrite() { try { var w = await db().get(WRITE); return w === undefined ? true : !!w; } catch (e) { return true; } }
  function shellReader() {
    if (!viaShell) viaShell = wantWrite().then(fromShell).then(function (h) {
      if (!h) return null;
      if (!current) { current = reader(h); current.shell = true; }
      db().put(KEY, h).catch(function () { /* this visit only */ });
      return current;
    });
    return viaShell;
  }
  /* where this visit's folder came from: 'shell', 'browser' (the stored handle or the panel), null (none yet) */
  function source() { return current ? (current.shell ? 'shell' : 'browser') : null; }

  // ---- the replays of another folder (21.12.2026, BACKLOG 209) ---------------------------------------------------------
  /* Bullba Replays lists the game's replays folder; in the desktop program it may list ONE other folder instead (the
     player's Downloads, say). The program owns the choice and keeps it between its starts (shell/BullbaShell.cs, its
     settings file): which folder is listed ('game' | 'other') and the other folder's path. The page asks
     ({bullbaShell: 'replays', id, do}: 'state' - what is chosen; 'game' / 'other' - list that one; 'pick' - the system's
     folder window) and the program answers {bullbaReplays: 1, id, use, path, name, missing, cancelled, open} with the
     other folder's handle - READ ONLY - in the message's additionalObjects. A replay file dropped on the program's icon
     or window makes its folder the other folder and comes as `open` (its name): with the first 'state' answer when the
     page was not there yet, else as the program's own word (id 0, onReplays). Nothing else of the disk is reachable:
     the program takes only a folder picked in its window and a .wotreplay file the system or a drop gave it.
       replays(what)    -> Promise<state | null>: {use, path, name, handle, missing, cancelled, open}; null: no program
       onReplays(fn)    fn(state) on the program's own word (a dropped file)
       dropFile(file)   hands a File dropped on the page to the program (it takes the file's path from the browser,
                        never from the page) -> bool: sent
       withReplays(rd, handle) -> the reader `rd` with its 'replays/' folder read from `handle` instead (the other
                        folder; everything else - the mod's files, the maps, the definitions - still the game's) */
  var replayWaiting = {}, replayHandlers = [], PICK_WAIT = 30 * 60000;
  function replayState(d, h) {
    if (!d || !d.bullbaReplays) return null;
    return { use: d.use === 'other' ? 'other' : 'game', path: d.path || null, name: d.name || null,
      handle: h && h.kind === 'directory' ? h : null, missing: !!d.missing, cancelled: !!d.cancelled, open: d.open || null };
  }
  function replays(what) {
    var view = shellView();
    if (!view) return Promise.resolve(null);
    listen(view);
    var id = ++shellAsks;
    return new Promise(function (ok) {
      var t = setTimeout(function () { if (replayWaiting[id]) { delete replayWaiting[id]; ok(null); } }, what === 'pick' ? PICK_WAIT : SHELL_WAIT);
      replayWaiting[id] = function (s) { clearTimeout(t); ok(s); };
      try { view.postMessage({ bullbaShell: 'replays', id: id, do: what || 'state' }); }
      catch (e) { clearTimeout(t); delete replayWaiting[id]; ok(null); }
    });
  }
  function onReplays(fn) { if (typeof fn === 'function') replayHandlers.push(fn); var view = shellView(); if (view) listen(view); }

  // ---- the program's window in full screen (21.12.2026, the user on 1.65) ------------------------------------------------
  /* In the program the window's full screen is the program's (shell/BullbaShell.cs SetFull: the whole monitor, no frame;
     F11 toggles, Esc leaves): the top line's button asks ({bullbaShell: 'full', on}) and the program tells the state
     ({bullbaWindow: 1, full}) after every change and every page load.
       toggleFull() -> true when asked of the program (false: no program - the page uses the Fullscreen API itself)
       windowFull() -> the program's last word; onFull(fn) fn(full) on each word */
  var windowFullNow = false, fullHandlers = [];
  function toggleFull() {
    var view = shellView();
    if (!view) return false;
    listen(view);
    try { view.postMessage({ bullbaShell: 'full', on: !windowFullNow }); return true; } catch (e) { return false; }
  }
  function windowFull() { return windowFullNow; }
  function onFull(fn) { if (typeof fn === 'function') fullHandlers.push(fn); var view = shellView(); if (view) listen(view); }
  function dropFile(file) {
    var view = shellView();
    if (!view || !file || typeof view.postMessageWithAdditionalObjects !== 'function') return false;
    listen(view);
    try { view.postMessageWithAdditionalObjects({ bullbaShell: 'drop' }, [file]); return true; } catch (e) { return false; }
  }
  function withReplays(game, handle) {
    var aside = reader(handle), DIR = 'replays';
    function make(g, a) {
      function route(path) {
        var p = norm(path), low = p.toLowerCase();
        if (low === DIR) return [a, ''];
        if (low.indexOf(DIR + '/') === 0) return [a, p.slice(DIR.length + 1)];
        return [g, p];
      }
      function call(fn) {
        return function (path) { var r = route(path), args = [].slice.call(arguments); args[0] = r[1]; return r[0][fn].apply(r[0], args); };
      }
      var out = { aside: true, file: call('file'), size: call('size'), read: call('read'), text: call('text'), list: call('list'),
        entries: call('entries'), stat: call('stat'),
        tagged: function (q) { return make(g.tagged ? g.tagged(q) : g, a.tagged(q)); },
        counts: function () { return Object.assign({}, g.counts ? g.counts() : {}, { aside: a.counts() }); } };
      Object.defineProperty(out, 'handle', { get: function () { return g.handle; } });
      return out;
    }
    return make(game, aside);
  }

  async function stored() {
    if (current) return current;
    if (shellView() || viaShell) { var s = await shellReader(); if (s) return s; }
    if (current) return current;
    if (!supported()) return null;
    var h = await kept();
    if (!h || await h.queryPermission({ mode: 'read' }) !== 'granted') return null;
    return (current = reader(h));
  }

  // ---- the prompt ------------------------------------------------------------------------------------------------------
  // It stands where the page says it cannot read; says which folder (the game's root with WorldOfTanks.exe, not one
  // inside it), shows the likely path with a copy button, refuses a wrong folder in words that say what is wrong. Asked
  // once; on a later visit one click (the browser's own re-confirm). Its look: the pages' panels (--panel, --ctl-*, --gold).
  var CSS = '.gf-ask{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);z-index:30;width:440px;max-width:calc(100% - 32px);' +
    'box-sizing:border-box;padding:14px 16px;border:1px solid var(--gold,#eac36e);border-radius:6px;background:rgba(20,24,28,.96);' +
    'font:12px/16px system-ui,Segoe UI,Arial,sans-serif;color:var(--text,#d8dde2);box-shadow:0 4px 18px rgba(0,0,0,.5)}' +
    '.gf-ask h2{margin:0 0 8px;font-size:13px;line-height:16px;font-weight:600;color:var(--gold,#eac36e)}' +
    '.gf-ask p{margin:0 0 8px}.gf-ask .gf-dim{color:var(--muted,#96a9bd)}' +
    '.gf-path{display:flex;gap:6px;align-items:center;margin:0 0 10px;padding:5px 8px;border:1px solid var(--ctl-frame,#35475a);' +
    'border-radius:var(--ctl-radius,4px);background:#152129}.gf-path code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;' +
    'white-space:nowrap;font:12px/16px Consolas,monospace;color:#fff}' +
    '.gf-ask button{font:inherit;color:inherit;background:#152129;border:1px solid var(--ctl-frame,#35475a);border-radius:var(--ctl-radius,4px);' +
    'padding:3px 10px;cursor:pointer}.gf-ask button:hover{border-color:var(--ctl-frame-hover,#8094a7)}' +
    '.gf-ask .gf-go{border-color:var(--gold,#eac36e);color:var(--gold,#eac36e);background:var(--ctl-press,#302d25);padding:4px 14px}' +
    '.gf-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.gf-err{margin:8px 0 0;color:var(--red,#fb8580)}.gf-err:empty{display:none}' +
    '.gf-ask .gf-link{background:none;border:0;padding:0;color:var(--muted,#96a9bd);text-decoration:underline}' +
    '.gf-save{display:flex;gap:6px;align-items:flex-start;margin:0 0 10px;color:var(--muted,#96a9bd);cursor:pointer}.gf-save input{margin:1px 0 0}';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function style() {
    if (document.getElementById('gf-style')) return;
    var s = el('style'); s.id = 'gf-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  /* the one checkbox: also allow saving prepared maps (ticked: the browser is asked for 'readwrite') */
  var SAVE_TEXT = 'Also save prepared maps and your own fog looks in the mod\'s folder, for the game and other browsers.';
  function saveBox(on) {
    var l = el('label', 'gf-save'), c = el('input'); c.type = 'checkbox'; c.checked = !!on;
    l.append(c, el('span', null, SAVE_TEXT)); l.box = c;
    return l;
  }
  function wish(on) { return db().put(WRITE, !!on).catch(function () { /* this visit only */ }); }
  /* the panel; resolves with the reader once a right folder is given (and allowed) */
  function prompt(o) {
    style();
    var likely = likelyPath(), what = o.what || 'Bullba Replays', reads = o.reads || 'the replays and maps';
    var box = el('div', 'gf-ask'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'The game folder');
    (o.parent || document.body).appendChild(box);
    return new Promise(function (resolve) {
      function done(h) { box.remove(); db().put(KEY, h).catch(function () { /* kept for this visit only */ }); resolve(current = reader(h)); }
      // o.later (18.12, Bullba Hits: a page that works without the folder): "Not now" closes the panel, the promise gives null
      function later(row) {
        if (!o.later) return;
        var no = el('button', 'gf-link', 'Not now');
        no.onclick = function () { box.remove(); resolve(null); };
        row.append(no);
      }
      function fill(again) {
        box.replaceChildren();
        var err = el('p', 'gf-err');
        if (!supported()) {
          box.append(el('h2', null, 'This browser cannot read the game folder'),
            el('p', null, 'Outside the game ' + what + ' reads the replays and maps from the World of Tanks folder. This browser does not let a page read a folder: open this page in Chrome or Edge.'));
          return;
        }
        if (again) {
          // a folder allowed for reading only before: the box as the user left it (never ticked for him)
          var sv = saveBox(again.wantWrite);
          box.append(el('h2', null, 'Allow reading the game folder'),
            el('p', null, what + ' reads ' + reads + ' from "' + again.name + '", as last time. Your browser asks once a visit.'), sv);
          var allow = el('button', 'gf-go', 'Allow'), other = el('button', 'gf-link', 'Choose another folder');
          allow.onclick = async function () {
            try {
              var w = sv.box.checked; wish(w);
              if (await again.requestPermission({ mode: w ? 'readwrite' : 'read' }) === 'granted' || (w && await again.requestPermission({ mode: 'read' }) === 'granted')) return done(again);
              err.textContent = 'Not allowed: the browser keeps the folder closed to this page.';
            } catch (e) { err.textContent = 'Not allowed: ' + (e && e.message || e); }
          };
          other.onclick = function () { fill(null); };
          var ar = el('div', 'gf-row'); ar.append(allow, other); later(ar);
          box.append(ar, err);
          return;
        }
        // 18.12 (BACKLOG 187: the window carried far too much text): two lines and the path
        box.append(el('h2', null, 'Choose the World of Tanks folder'),
          el('p', null, 'Outside the game ' + what + ' needs to read the game\'s files. Choose the game\'s main folder - the one with ' + EXE + '.'));
        if (likely) {
          var path = el('div', 'gf-path'), code = el('code', null, likely), copy = el('button', null, 'Copy');
          code.title = likely;
          copy.onclick = function () {
            var t = navigator.clipboard && navigator.clipboard.writeText(likely);
            if (t) t.then(function () { copy.textContent = 'Copied'; }, function () { copy.textContent = 'Copy'; });
          };
          path.append(code, copy);
          box.append(el('p', 'gf-dim', 'Paste this path into the folder window\'s address line:'), path);
        }
        var save = saveBox(true);
        box.append(save);
        var go = el('button', 'gf-go', 'Choose the game folder...');
        go.onclick = async function () {
          err.textContent = '';
          var h, w = save.box.checked;
          wish(w);
          try { h = await root.showDirectoryPicker({ id: 'bullba-game', mode: w ? 'readwrite' : 'read' }); }
          catch (e) { if (!e || e.name !== 'AbortError') err.textContent = 'The folder was not opened: ' + (e && e.message || e); return; }
          var c = await check(h).catch(function (e) { return { ok: false, why: 'The folder could not be read: ' + (e && e.message || e) }; });
          if (!c.ok) { err.textContent = c.why; return; }
          done(h);
        };
        var row = el('div', 'gf-row'); row.append(go); later(row);
        box.append(row, err);
      }
      kept().then(async function (h) {
        if (!h) return fill(null);
        try { h.wantWrite = !!(await db().get(WRITE)); } catch (e) { h.wantWrite = false; }
        h.queryPermission({ mode: 'read' }).then(function (p) { if (p === 'granted') done(h); else fill(h); }, function () { fill(null); });
      });
    });
  }
  async function open(o) {
    o = o || {};
    return (await stored()) || prompt(o);
  }

  // ---- saving prepared maps (18.12.2026: the shared map store) ----------------------------------------------------------
  async function canSave() {
    var h = current ? current.handle : await kept();
    try { return !!h && await h.queryPermission({ mode: 'readwrite' }) === 'granted'; } catch (e) { return false; }
  }
  /* the browser asked to let the stored folder be written (call it from a click: the browser's own prompt) */
  async function allowSaving() {
    if (current && current.shell) {
      // in the shell: the shell gives a handle that allows writing - no browser prompt; the reader takes it in place
      var w = await fromShellAgain(true);
      if (!w) return false;
      current.rehandle(w); wish(true); db().put(KEY, w).catch(function () { /* this visit only */ });
      return true;
    }
    var h = current ? current.handle : await kept();
    if (!h || typeof h.requestPermission !== 'function') return false;
    try { var ok = await h.requestPermission({ mode: 'readwrite' }) === 'granted'; if (ok) wish(true); return ok; } catch (e) { return false; }
  }
  /* a file of a folder directly under the mod's own (made when missing) written whole: the browser swaps it in on close, a
     reader never sees half of it. No prompt: without the right to write it rejects */
  async function save(dir, name, bytes) {
    if (!(await stored()) || !(await canSave())) throw new Error('the game folder is not allowed for writing');
    var d = current.handle, parts = MOD_DIR.split('/');
    for (var i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i]);
    var f = await (await d.getDirectoryHandle(dir, { create: true })).getFileHandle(name, { create: true }), w = await f.createWritable();
    try { await w.write(bytes); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* gone */ } throw e; }
  }
  /* the one control for a folder allowed for reading only: a button that asks the browser; gone once writing is allowed */
  function saveControl(parent) {
    var b = el('button', 'gf-allow-save', 'Allow saving maps');
    b.type = 'button'; b.hidden = true;
    b.title = 'Allow saving maps\nSaves prepared maps in the mod\'s folder, so the game and other browsers do not build them again.\n- The browser asks once; reading works without it.';
    b.onclick = function () { allowSaving().then(function (ok) { b.hidden = ok; }); };
    if (parent) parent.appendChild(b);
    // in the shell: shown while this visit's folder (the shell's) allows reading only
    if (current && current.shell) canSave().then(function (ok) { b.hidden = ok; });
    else if (supported()) canSave().then(function (ok) { return ok ? true : kept().then(function (h) { return !h; }); }).then(function (hide) { b.hidden = hide; });
    return b;
  }

  // ---- the one starter of the pages' workers ---------------------------------------------------------------------------
  // The prelude replaces importScripts: a URL of `files` loads its Blob (a blob: URL of the worker's own; should a browser
  // refuse that too, its text is run in the global scope), any other URL as before. The map comes as the first message.
  function prelude() {
    var native = self.importScripts, files = null;
    self.importScripts = function () {
      for (var i = 0; i < arguments.length; i++) {
        var url = String(arguments[i]), abs = url;
        try { abs = new URL(url).href; } catch (e) { /* not absolute: as written */ }
        var blob = files && files[abs.replace(/[?#].*$/, '')];
        if (!blob) { native.call(self, url); continue; }
        var u = URL.createObjectURL(blob);
        try { native.call(self, u); }
        catch (e) { (0, eval)(new FileReaderSync().readAsText(blob)); }
        finally { URL.revokeObjectURL(u); }
      }
    };
    self.addEventListener('message', function (e) {
      if (e.data && e.data.__bullbaFiles) { files = e.data.__bullbaFiles; e.stopImmediatePropagation(); }
    });
  }
  function worker(main, files) {
    var text = (files ? '(' + prelude.toString() + ')();\n' : '') + '(' + main.toString() + ')();';
    var url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' })), w = new Worker(url);
    if (files) w.postMessage({ __bullbaFiles: files });
    w.stop = function () { w.terminate(); URL.revokeObjectURL(url); };
    return w;
  }
  // the page opened from disk (file://): the only case whose own scripts a worker cannot import itself
  function fromDisk() { return /^file:/i.test(here()); }
  async function scripts(rd, urls) {
    // 18.12.2026 (the installable trial): from a web address (http/https) the page's own scripts are the server's - the
    // worker's importScripts loads them natively, nothing is read through the folder (an empty map: the caller may still
    // add its data Blobs - the map's raw parts, the store's packs)
    if (!fromDisk()) return {};
    var out = {}, base = here().replace(/[#?].*$/, '').replace(/[^/]*$/, '');
    await Promise.all(urls.map(async function (u) {
      var abs = new URL(u, base || undefined).href.replace(/[?#].*$/, ''), p = pathOf(abs, base.replace(/[^/]*\/$/, ''));
      if (!p) throw new Error('not a file of this page: ' + abs);
      out[abs] = await rd.file(p);
    }));
    return out;
  }

  var api = { open: open, stored: stored, reader: reader, kv: kv, check: check, likelyPath: likelyPath, pathOf: pathOf, worker: worker,
    scripts: scripts, save: save, supported: supported, source: source, replays: replays, onReplays: onReplays, dropFile: dropFile, withReplays: withReplays, toggleFull: toggleFull, windowFull: windowFull, onFull: onFull, canSave: canSave, allowSaving: allowSaving, saveControl: saveControl, SAVE_TEXT: SAVE_TEXT,
    EXE: EXE, PACKAGES: PACKAGES, MOD_DIR: MOD_DIR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaGameFolder = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
