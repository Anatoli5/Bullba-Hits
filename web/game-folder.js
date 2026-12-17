/* The game's folder for the pages outside the game (17.12.2026, BACKLOG 111 / 131 part F2): in an ordinary Chromium browser
   the page is given the World of Tanks folder ONCE (showDirectoryPicker; the handle kept in IndexedDB 'bullba-game-folder',
   as the fog page keeps its own - outputs/preview/fog/page.js) and reads the game's files through it. Read only: nothing is
   ever written into the game's folder.
     BullbaGameFolder.open(o)      -> Promise<reader>: the stored folder when the browser still allows it, else the prompt
                                      (o.parent: where it stands - the place of the page's "cannot read" message; o.what:
                                      the page's own name for the words) until a right folder is given
     BullbaGameFolder.stored()     -> Promise<reader | null>: the stored folder only, no prompt (null: not allowed now)
     BullbaGameFolder.reader(h)    -> the reader over a directory handle: {size(path), read(path, offset, length) ->
                                      Promise<Uint8Array>, list(dir) -> names, stat(path) -> {size, mtime, dir} | null,
                                      file(path) -> File, text(path), handle}; paths relative to the game folder,
                                      'res/packages/scripts.pkg' (part E's reader, web/battle/vehicles.js)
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
   Classic script: the page, a Web Worker (the reader alone, no DOM touched) and node (the pure parts). */
(function (root) {
  'use strict';
  var EXE = 'WorldOfTanks.exe', PACKAGES = 'res/packages', MOD_DIR = 'mods/configs/local.armor_inspector';
  var DB = 'bullba-game-folder', STORE = 'h', KEY = 'game';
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
  function reader(top) {
    var dirs = new Map(), files = new Map();
    function dir(path) {
      path = norm(path);
      if (!path) return Promise.resolve(top);
      if (dirs.has(path)) return dirs.get(path);
      var i = path.lastIndexOf('/'), p = dir(i < 0 ? '' : path.slice(0, i)).then(function (d) {
        return d ? child(d, path.slice(i + 1), 'directory') : null;
      });
      dirs.set(path, p);
      return p;
    }
    function fileHandle(path) {
      path = norm(path);
      var i = path.lastIndexOf('/');
      return dir(i < 0 ? '' : path.slice(0, i)).then(function (d) { return d ? child(d, path.slice(i + 1), 'file') : null; });
    }
    // a File is a snapshot: one changed on disk since (a replay the game finished writing) is taken again
    function file(path, fresh) {
      path = norm(path);
      if (!fresh && files.has(path)) return files.get(path);
      var p = fileHandle(path).then(function (h) { if (!h) throw notFound(path); return h.getFile(); });
      files.set(path, p); p.catch(function () { files.delete(path); });
      return p;
    }
    async function bytes(path, offset, length) {
      for (var attempt = 0; ; attempt++) {
        var f = await file(path, attempt > 0);
        try {
          var b = offset == null ? f : f.slice(offset, length == null ? undefined : offset + length);
          return new Uint8Array(await b.arrayBuffer());
        } catch (e) { if (attempt || e.missing) throw e; }
      }
    }
    return {
      handle: top,
      file: function (path) { return file(path); },
      size: function (path) { return file(path).then(function (f) { return f.size; }); },
      read: bytes,
      text: function (path) { return bytes(path).then(function (b) { return new TextDecoder('utf-8').decode(b); }); },
      list: async function (path) {
        var d = await dir(path), out = [];
        if (!d) throw notFound(path);
        for await (var entry of d.values()) out.push(entry.name);
        return out;
      },
      // {size, mtime (whole seconds), dir} or null for nothing there
      stat: async function (path) {
        path = norm(path);
        var d = await dir(path).catch(function () { return null; });
        if (d) return { size: 0, mtime: 0, dir: true };
        var h = await fileHandle(path).catch(function () { return null; });
        if (!h) return null;
        var f = await file(path, true);
        return { size: f.size, mtime: Math.floor(f.lastModified / 1000), dir: false };
      }
    };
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
  function db(mode, fn) {
    return new Promise(function (ok, no) {
      var rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE); };
      rq.onerror = function () { no(rq.error); };
      rq.onsuccess = function () {
        var d = rq.result, tx = d.transaction(STORE, mode), r = fn(tx.objectStore(STORE));
        tx.oncomplete = function () { d.close(); ok(r && r.result); }; tx.onerror = function () { d.close(); no(tx.error); };
      };
    });
  }
  function supported() { return typeof root.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined'; }
  var current = null;   // this visit's reader
  async function kept() { try { return await db('readonly', function (s) { return s.get(KEY); }); } catch (e) { return null; } }
  async function stored() {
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
    '.gf-ask .gf-link{background:none;border:0;padding:0;color:var(--muted,#96a9bd);text-decoration:underline}';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function style() {
    if (document.getElementById('gf-style')) return;
    var s = el('style'); s.id = 'gf-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  /* the panel; resolves with the reader once a right folder is given (and allowed) */
  function prompt(o) {
    style();
    var likely = likelyPath(), what = o.what || 'Bullba Replays';
    var box = el('div', 'gf-ask'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'The game folder');
    (o.parent || document.body).appendChild(box);
    return new Promise(function (resolve) {
      function done(h) { box.remove(); try { db('readwrite', function (s) { return s.put(h, KEY); }); } catch (e) { /* kept for this visit only */ } resolve(current = reader(h)); }
      function fill(again) {
        box.replaceChildren();
        var err = el('p', 'gf-err');
        if (!supported()) {
          box.append(el('h2', null, 'This browser cannot read the game folder'),
            el('p', null, 'Outside the game ' + what + ' reads the replays and maps from the World of Tanks folder. This browser does not let a page read a folder: open this page in Chrome or Edge.'));
          return;
        }
        if (again) {
          box.append(el('h2', null, 'Allow reading the game folder'),
            el('p', null, what + ' reads the replays and maps from "' + again.name + '", as last time. Your browser asks once a visit.'));
          var allow = el('button', 'gf-go', 'Allow reading'), other = el('button', 'gf-link', 'Choose another folder');
          allow.onclick = async function () {
            try { if (await again.requestPermission({ mode: 'read' }) === 'granted') return done(again); err.textContent = 'Not allowed: the browser keeps the folder closed to this page.'; }
            catch (e) { err.textContent = 'Not allowed: ' + (e && e.message || e); }
          };
          other.onclick = function () { fill(null); };
          box.append(el('div', 'gf-row'), err); box.children[2].append(allow, other);
          return;
        }
        box.append(el('h2', null, 'Choose the World of Tanks folder'),
          el('p', null, 'Outside the game ' + what + ' reads the replays, maps and vehicles from the game folder itself. Choose the game\'s main folder - the one with ' + EXE + ' in it, not a folder inside it.'));
        if (likely) {
          var path = el('div', 'gf-path'), code = el('code', null, likely), copy = el('button', null, 'Copy');
          code.title = likely;
          copy.onclick = function () {
            var t = navigator.clipboard && navigator.clipboard.writeText(likely);
            if (t) t.then(function () { copy.textContent = 'Copied'; }, function () { copy.textContent = 'Copy'; });
          };
          path.append(code, copy);
          box.append(el('p', 'gf-dim', 'This page lies in:'), path,
            el('p', 'gf-dim', 'In the folder window paste this path into its address line and press Select Folder.'));
        }
        box.append(el('p', 'gf-dim', 'The browser then asks to let this page view the files there: allow it. The page only reads them - nothing is written into the game folder.'));
        var go = el('button', 'gf-go', 'Choose the game folder...');
        go.onclick = async function () {
          err.textContent = '';
          var h;
          try { h = await root.showDirectoryPicker({ id: 'bullba-game', mode: 'read' }); }
          catch (e) { if (!e || e.name !== 'AbortError') err.textContent = 'The folder was not opened: ' + (e && e.message || e); return; }
          var c = await check(h).catch(function (e) { return { ok: false, why: 'The folder could not be read: ' + (e && e.message || e) }; });
          if (!c.ok) { err.textContent = c.why; return; }
          done(h);
        };
        var row = el('div', 'gf-row'); row.append(go);
        box.append(row, err);
      }
      kept().then(function (h) {
        if (!h) return fill(null);
        h.queryPermission({ mode: 'read' }).then(function (p) { if (p === 'granted') done(h); else fill(h); }, function () { fill(null); });
      });
    });
  }
  async function open(o) {
    o = o || {};
    return (await stored()) || prompt(o);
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
  async function scripts(rd, urls) {
    var out = {}, base = here().replace(/[#?].*$/, '').replace(/[^/]*$/, '');
    await Promise.all(urls.map(async function (u) {
      var abs = new URL(u, base || undefined).href.replace(/[?#].*$/, ''), p = pathOf(abs, base.replace(/[^/]*\/$/, ''));
      if (!p) throw new Error('not a file of this page: ' + abs);
      out[abs] = await rd.file(p);
    }));
    return out;
  }

  var api = { open: open, stored: stored, reader: reader, check: check, likelyPath: likelyPath, pathOf: pathOf, worker: worker,
    scripts: scripts, supported: supported, EXE: EXE, PACKAGES: PACKAGES, MOD_DIR: MOD_DIR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BullbaGameFolder = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis));
