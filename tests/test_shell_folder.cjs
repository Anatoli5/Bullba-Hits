// The game folder from the desktop shell (19.12.2026, BACKLOG 194): in Bullba Hits' own program (shell/BullbaShell.cs,
// WebView2: window.chrome.webview) web/game-folder.js takes the folder's handle from the shell - no panel, no chooser, no
// browser question; the saving choice decides read-and-write or read only; allowSaving asks the shell, not the browser;
// a silent or refusing shell leaves the page its own way; outside the shell nothing changes. A fake chrome.webview and a
// fake IndexedDB; each case loads the script fresh in its own sandbox.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'web', 'game-folder.js'), 'utf8');
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('ok - ' + name); }

/* IndexedDB as web/game-folder.js kv() uses it: open -> transaction -> objectStore get/put/delete */
function fakeIdb(initial) {
  const data = new Map(Object.entries(initial || {}));
  function req(fn) { const r = {}; r.result = fn(); return r; }
  return {
    data,
    open() {
      const rq = {};
      setTimeout(() => {
        rq.result = {
          close() {},
          transaction() {
            const tx = {};
            tx.objectStore = () => ({ get: (k) => req(() => data.get(k)), put: (v, k) => req(() => { data.set(k, v); }), delete: (k) => req(() => { data.delete(k); }) });
            setTimeout(() => tx.oncomplete && tx.oncomplete(), 0);
            return tx;
          }
        };
        rq.onsuccess();
      }, 0);
      return rq;
    }
  };
}
function handle(name, perm) {
  const h = { kind: 'directory', name, perm, asked: 0,
    queryPermission: async (d) => (d && d.mode === 'readwrite' ? perm.readwrite : perm.read),
    requestPermission: async () => { h.asked++; return 'granted'; },
    getFileHandle: async () => { throw Object.assign(new Error('nf'), { name: 'NotFoundError' }); },
    values: async function* () {} };
  return h;
}
/* the shell: `answer(msg)` -> {ok, handle} | null (silent) */
function fakeShell(answer) {
  const listeners = [], asked = [];
  return {
    asked,
    postMessage(msg) {
      asked.push(msg);
      const a = answer(msg);
      if (!a) return;
      setTimeout(() => listeners.forEach((f) => f({ data: { bullbaFolder: a.ok ? 1 : 0, id: msg.id, write: msg.write }, additionalObjects: a.ok ? [a.handle] : [] })), 0);
    },
    addEventListener(type, f) { if (type === 'message') listeners.push(f); }
  };
}
function load(o) {
  const counts = { picker: 0 };
  const sb = { setTimeout, clearTimeout, console, Promise, Map, Error, JSON, indexedDB: o.idb };
  sb.self = sb; sb.top = sb;
  sb.showDirectoryPicker = async () => { counts.picker++; throw new Error('the picker was called'); };
  if (o.webview) sb.chrome = { webview: o.webview };
  // document: the asking panel needs it - its absence makes any use of it throw
  vm.createContext(sb);
  vm.runInContext(SRC, sb);
  return { GF: sb.BullbaGameFolder, counts, sb };
}

(async function () {
  await test('in the shell, the saving wish never chosen: the folder read and write, nothing asked of the user', async () => {
    const h = handle('World_of_Tanks_NA', { read: 'granted', readwrite: 'granted' }), shell = fakeShell(() => ({ ok: true, handle: h }));
    const idb = fakeIdb(), { GF, counts } = load({ idb, webview: shell });
    assert.strictEqual(GF.supported(), true);
    const [a, b] = await Promise.all([GF.stored(), GF.stored()]);
    assert(a && a === b, 'one reader for the visit');
    assert.strictEqual(a.handle, h);
    assert.strictEqual(GF.source(), 'shell');
    assert.strictEqual(shell.asked.length, 1, 'the shell asked once');
    assert.strictEqual(shell.asked[0].bullbaShell, 'folder');
    assert.strictEqual(shell.asked[0].write, true, 'never chosen: saving on, as the panel\'s default');
    assert.strictEqual(await GF.open({}), a, 'open() gives the same reader with no panel (no document here)');
    assert.strictEqual(await GF.canSave(), true);
    assert.strictEqual(counts.picker, 0); assert.strictEqual(h.asked, 0, 'requestPermission never called');
    await new Promise((ok) => setTimeout(ok, 20));
    assert.strictEqual(idb.data.get('game'), h, 'the handle kept as the browser path keeps it');
  });

  await test('in the shell, saving turned off: read only asked; allowSaving gets a writable handle from the shell, no prompt', async () => {
    const ro = handle('World_of_Tanks_NA', { read: 'granted', readwrite: 'prompt' }), rw = handle('World_of_Tanks_NA', { read: 'granted', readwrite: 'granted' });
    const shell = fakeShell((m) => ({ ok: true, handle: m.write ? rw : ro }));
    const idb = fakeIdb({ write: false }), { GF, counts } = load({ idb, webview: shell });
    const rd = await GF.stored(), tagged = rd.tagged('listing');
    assert.strictEqual(shell.asked[0].write, false);
    assert.strictEqual(rd.handle, ro);
    assert.strictEqual(await GF.canSave(), false);
    assert.strictEqual(await GF.allowSaving(), true);
    assert.strictEqual(shell.asked.length, 2); assert.strictEqual(shell.asked[1].write, true);
    assert.strictEqual(rd.handle, rw, 'the reader holds the writable handle now');
    assert.strictEqual(tagged.handle, rw, 'its tagged readers too');
    assert.strictEqual(await GF.canSave(), true);
    await new Promise((ok) => setTimeout(ok, 20));
    assert.strictEqual(idb.data.get('write'), true, 'the choice remembered for the next start');
    assert.strictEqual(ro.asked + rw.asked, 0); assert.strictEqual(counts.picker, 0);
  });

  await test('the shell silent: after the wait the page goes its own way (the kept handle), the shell not asked again', async () => {
    const kept = handle('World_of_Tanks_NA', { read: 'granted', readwrite: 'granted' }), shell = fakeShell(() => null);
    const { GF } = load({ idb: fakeIdb({ game: kept }), webview: shell });
    const t0 = Date.now(), rd = await GF.stored();
    assert(Date.now() - t0 >= 4900, 'waited for the shell');
    assert.strictEqual(rd.handle, kept);
    assert.strictEqual(GF.source(), 'browser');
    await GF.canSave();
    assert.strictEqual(shell.asked.length, 1);
  });

  await test('the shell refuses (an old runtime): at once the page\'s own way', async () => {
    const kept = handle('World_of_Tanks_NA', { read: 'granted', readwrite: 'granted' }), shell = fakeShell(() => ({ ok: false }));
    const { GF } = load({ idb: fakeIdb({ game: kept }), webview: shell });
    const t0 = Date.now(), rd = await GF.stored();
    assert(Date.now() - t0 < 1000);
    assert.strictEqual(rd.handle, kept); assert.strictEqual(GF.source(), 'browser');
  });

  await test('not in the shell (a browser): unchanged - the kept handle when the browser allows it, else none', async () => {
    const kept = handle('World_of_Tanks_NA', { read: 'granted', readwrite: 'prompt' });
    let { GF, counts } = load({ idb: fakeIdb({ game: kept }) });
    const rd = await GF.stored();
    assert.strictEqual(rd.handle, kept); assert.strictEqual(GF.source(), 'browser'); assert.strictEqual(counts.picker, 0);
    ({ GF } = load({ idb: fakeIdb({ game: handle('x', { read: 'prompt', readwrite: 'prompt' }) }) }));
    assert.strictEqual(await GF.stored(), null);
    assert.strictEqual(GF.source(), null);
  });

  console.log(passed + ' passed');
}()).catch((e) => { console.error('FAIL ' + (e && e.stack || e)); process.exit(1); });
