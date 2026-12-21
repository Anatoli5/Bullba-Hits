// THE ONE TOP LINE (BACKLOG 171, the user 12-13.12.2026: Bullba Hits and Bullba Replays look like ONE product at the
// top; ONE reused block in both pages, not two made alike). What this test holds, on the real files:
//  (1) both pages build the line through the one shared module (web/topline.js, styled by web/topline.css alone), each
//      exactly once, and neither page keeps its old top (Hits' header strip, Replays' #meter / #topline);
//  (2) built with each page's own data in a stub DOM, the common parts carry the same markup - tags, ids, classes and
//      attributes - in both pages; only the page data differs (which entry is lit, the version, the words);
//  (3) the window's size step is one stored value for both pages (Hits' old Settings value read once);
//  (4) the give-way order: the slot folds into Settings only when the line lacks room or the map name is cut to a stub;
//  (5) Replays -> Hits opens the player's last own shot at or before the moment shown, else the first
//      (web/shot-route.js ownShot, the opening rule's owner).
// No browser: the look is the owner's to judge in the game.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
let passed = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); passed++; }

// ---- (1) one module, used once by each page -----------------------------------------------------------------------
const HITS = read('index.html'), REPLAYS = read('playback.html'), APP = read('app.js'), PB = read('playback/playback.js');
const count = (s, re) => (s.match(re) || []).length;
ok(count(HITS, /<script src="web\/topline\.js"><\/script>/g) === 1 && count(REPLAYS, /<script src="topline\.js"><\/script>/g) === 1, 'both pages load web/topline.js once');
ok(count(HITS, /href="web\/topline\.css"/g) === 1 && count(REPLAYS, /href="topline\.css"/g) === 1, 'both pages load web/topline.css once');
const tag = (html, src) => html.indexOf('<script src="' + src + '"></script>');
ok(tag(HITS, 'web/hit-rows.js') >= 0 && tag(HITS, 'web/hit-rows.js') < tag(HITS, 'web/topline.js') && tag(HITS, 'web/topline.js') < tag(HITS, 'web/app.js'), 'Hits: after hit-rows.js (openLink), before app.js');
ok(tag(REPLAYS, 'hit-rows.js') >= 0 && tag(REPLAYS, 'hit-rows.js') < tag(REPLAYS, 'topline.js') && tag(REPLAYS, 'topline.js') < tag(REPLAYS, 'playback/playback.js'), 'Replays: after hit-rows.js, before playback.js');
ok(count(APP, /BullbaTopLine\.build\(/g) === 1 && count(PB, /BullbaTopLine\.build\(/g) === 1, 'each page builds the line once');
ok(!/<header[\s>]/.test(HITS) && !/Armour from the shooter/.test(HITS) && !/id="app-version"|id="window-size"|id="battle-pick"/.test(HITS), 'Hits: no header strip, no describing line, no own window steps or battle tile');
ok(!/id="meter"|id="topline"|id="replay-pick"|id="fullscreen"|id="settings-btn"|id="help-replays"/.test(REPLAYS), 'Replays: no #meter, #topline or its own buttons');
const pageCss = read('style.css') + REPLAYS;
ok(!/\.bb-tl\{|\.bb-tl-row\{|\.bb-tl-group\{|\.bb-tl \.bb-tl-battle/.test(pageCss.replace(/\/\*[\s\S]*?\*\//g, '')), 'neither page restyles the line\'s common parts (web/topline.css is their one style)');

// ---- a stub DOM, enough for topline.js and hit-rows.js openLink ---------------------------------------------------
function makeDom() {
  const listeners = {};
  class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.parentNode = null; this._text = ''; this._class = '';
      this.style = { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } };
      const self = this;
      this.classList = { add(k) { if (!self.classList.contains(k)) self._class = (self._class + ' ' + k).trim(); },
        remove(k) { self._class = self._class.split(/\s+/).filter((x) => x && x !== k).join(' '); },
        toggle(k, on) { if (on === undefined) on = !self.classList.contains(k); if (on) self.classList.add(k); else self.classList.remove(k); return on; },
        contains(k) { return self._class.split(/\s+/).indexOf(k) >= 0; } };
      this.w = 0; this.sw = 0; }
    get className() { return this._class; } set className(v) { this._class = String(v); }
    get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
    get hidden() { return 'hidden' in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
    get disabled() { return 'disabled' in this.attrs; } set disabled(v) { if (v) this.attrs.disabled = ''; else delete this.attrs.disabled; }
    get title() { return this.attrs.title || ''; } set title(v) { this.attrs.title = String(v); }
    get type() { return this.attrs.type || ''; } set type(v) { this.attrs.type = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); } set textContent(v) { this.children = []; this._text = String(v); }
    set innerHTML(v) { this.children = []; this._html = String(v); } get innerHTML() { return this._html || ''; }
    get firstChild() { return this.children[0] || null; } get firstElementChild() { return this.children[0] || null; }
    get clientWidth() { return this.w; } get scrollWidth() { return Math.max(this.w, this.sw); }
    setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } removeAttribute(k) { delete this.attrs[k]; }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
    addEventListener() {} focus() {}
    getBoundingClientRect() { return { left: 0, top: 8, right: 0, bottom: 44, width: 0, height: 36 }; }
    all() { return this.children.reduce((a, c) => a.concat([c], c.all()), []); }
    querySelectorAll(sel) {
      const m = /^\[([\w-]+)=([\w-]+)\]$/.exec(sel), c = /^\.([\w-]+)$/.exec(sel);
      return this.all().filter((e) => m ? e.getAttribute(m[1]) === m[2] : c ? e.classList.contains(c[1]) : false);
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const document = { title: '', activeElement: null, createElement: (t) => new El(t), addEventListener(k, f) { (listeners[k] = listeners[k] || []).push(f); },
    documentElement: new El('html') };
  const store = {};
  const window = { document, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } };
  window.window = window;
  const ctx = vm.createContext({ window, document, globalThis: undefined });
  ctx.globalThis = ctx;
  vm.runInContext(read('hit-rows.js'), ctx);
  vm.runInContext(read('topline.js'), ctx);
  return { ctx, window, document, store, El };
}

// each page's data as the page passes it (app.js buildTopLine, playback.js buildTopLine): icons, clearance, slot, words
function buildFor(page, dom) {
  const d = dom.document, slot = page === 'hits' ? [d.createElement('label')] : ['tl-surround', 'tl-foliage', 'tl-tint'].map(() => d.createElement('span'));
  const settings = d.createElement('div'), extra = page === 'replays' ? [d.createElement('button')] : [];
  return dom.window.BullbaTopLine.build({ page, icons: page === 'hits' ? { hits: 'web/menu-icon.png', replays: 'web/replays-icon.png' } : { hits: 'menu-icon.png', replays: 'replays-icon.png' },
    clearance: page === 'hits' ? 308 : 230, onGo() {}, battleTitle: page + ' battles', battleExtra: extra, slot, settings,
    settingsTitle: page + ' settings', helpTitle: page + ' help', window: { kept: page === 'hits' ? 'battle and hit' : 'battle, time and camera' } });
}
// the pages' real data: check that what they pass is what is built here
ok(/page:'hits',icons:\{hits:'web\/menu-icon\.png',replays:'web\/replays-icon\.png'\},clearance:308/.test(APP), 'Hits passes its icons and 308 px a side (its left column 300 + 8)');
ok(/page: 'replays', icons: \{ hits: 'menu-icon\.png', replays: 'replays-icon\.png' \}, clearance: 230/.test(PB), 'Replays passes its icons and 230 px a side (the 460 px its #meter kept clear for the team lists)');

// ---- (2) the same markup in both pages -------------------------------------------------------------------------------
// The page's own nodes (the slot's controls, the Settings content, the keep star) and the page data are left out: the
// entry lit (aria-pressed of the two entries), the root's data-page and clearance, the icons' paths, the words (title,
// text). Everything else of every common node is compared: its place, tag, id, classes and attributes.
const PAGE_DATA = new Set(['title', 'aria-pressed', 'data-page', 'src']);
function shape(line) {
  const own = new Set();
  const out = [];
  (function walk(n, at) {
    if (own.has(n)) return;
    const props = { tag: n.tagName, id: n.id, class: n.className };
    Object.keys(n.attrs).sort().forEach((k) => { if (k !== 'id' && !PAGE_DATA.has(k)) props['@' + k] = n.attrs[k]; });
    if (n.innerHTML) props.html = n.innerHTML;
    out.push([at, props]);
    n.children.forEach((c, i) => walk(c, at + '/' + i));
  })(line.root, '');
  return out;
}
const domH = makeDom(), domR = makeDom();
const lineH = buildFor('hits', domH), lineR = buildFor('replays', domR);
// the page's own nodes: cut from the comparison by place (the slot group's children, the panel's content after Quick
// settings, the battle group's extras after the pick)
function common(line) {
  const skip = new Set();
  const slot = line.row.children.filter((g) => g.classList.contains('bb-tl-slot'))[0];
  if (slot) slot.children.forEach((c) => skip.add(c));
  line.panel.children.slice(1).forEach((c) => skip.add(c));
  const battle = line.row.children.filter((g) => g.classList.contains('bb-tl-battle-group'))[0];
  battle.children.slice(1).forEach((c) => skip.add(c));
  const out = [];
  (function walk(n, at) {
    if (skip.has(n)) return;
    const props = { tag: n.tagName, id: n.id, class: n.className };
    Object.keys(n.attrs).sort().forEach((k) => { if (k !== 'id' && !PAGE_DATA.has(k)) props['@' + k] = n.attrs[k]; });
    if (n.innerHTML) props.html = n.innerHTML;
    out.push([at, props]);
    n.children.forEach((c, i) => walk(c, at + '/' + i));
  })(line.root, '');
  return out;
}
const sh = common(lineH), sr = common(lineR);
ok(sh.length === sr.length && sh.length >= 25, 'the same number of common parts in both pages', [sh.length, sr.length]);
let props = 0;
const differ = [];
sh.forEach(([at, p], i) => {
  const q = sr[i] ? sr[i][1] : {};
  if (!sr[i] || sr[i][0] !== at) differ.push(at + ': place');
  Object.keys(Object.assign({}, p, q)).forEach((k) => { props++; if (p[k] !== q[k]) differ.push(at + ' ' + k + ': ' + p[k] + ' | ' + q[k]); });
});
ok(differ.length === 0, 'the common parts carry the same markup in both pages', differ.slice(0, 8));
// the page data differs where it should: the lit entry, the root's page, the clearance
ok(domH.document.title === 'Bullba Hits' && domR.document.title === 'Bullba Replays', 'the frame title names the page before a version is known');
lineH.setVersion('1.51 · records 1.50'); lineR.setVersion('1.51');
ok(domH.document.title === 'Bullba Hits 1.51' && domR.document.title === 'Bullba Replays 1.51', 'and the version once known (the game window\'s frame follows document.title)', [domH.document.title, domR.document.title]);
// 18.12.2026 (BACKLOG 199; the user on the installed 1.59: Replays showed 1.58 - the version of the mod that last wrote
// the records, the game had not run since): both pages show the PAGE's own stamped version through one formula
{
  const VT = domH.window.BullbaTopLine.versionText;
  ok(VT('1.59', '1.58') === '1.59 \u00b7 records 1.58' && VT('1.59', '1.59') === '1.59' && VT('1.59', '') === '1.59' && VT('1.59') === '1.59', 'the page\'s own version first, the records\' only when it differs', [VT('1.59', '1.58'), VT('1.59', '1.59')]);
  ok(VT('dev', '1.58') === '1.58' && VT(null, '1.58') === '1.58' && VT('dev', '') === '' && VT() === '', 'the working tree\'s page has none: the records\' version, or nothing');
  ok(count(APP, /BullbaTopLine\.versionText\(/g) === 1 && count(PB, /BullbaTopLine\.versionText\(document\.documentElement\.getAttribute\('data-version'\)/g) === 1 && !/setVersion\(INDEX\.version\)/.test(PB), 'Hits and Replays both take it from the formula');
  ok(/<html[^>]* data-version="dev"/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8')) && /<html[^>]* data-version="dev"/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8')), 'both pages carry the stamp the build fills');
  ok(/asset\.endswith\('\.html'\)/.test(fs.readFileSync(path.join(__dirname, '..', 'tools', 'build.py'), 'utf8')) && /relative\.endswith\('\.html'\)/.test(fs.readFileSync(path.join(__dirname, '..', 'tools', 'build_installer.py'), 'utf8')), 'the build stamps every page, not Viewer.html alone');
}
const lit = (line) => ['bb-go-hits', 'bb-go-replays'].map((id) => line.root.all().filter((e) => e.id === id)[0].getAttribute('aria-pressed'));
ok(lit(lineH).join() === 'true,false' && lit(lineR).join() === 'false,true', 'the current page\'s entry is lit');
ok(lineH.root.style.props['--bb-tl-clear'] === '308px' && lineR.root.style.props['--bb-tl-clear'] === '230px', 'each page\'s clearance');
// the parts in the agreed order: tile | battle | slot | Settings + window | help
const order = (line) => line.row.children.map((g) => g.className.replace('bb-tl-group ', '')).join(' ');
ok(order(lineH) === 'bb-tl-pages bb-tl-sep bb-tl-battle-group bb-tl-sep bb-tl-slot bb-tl-sep bb-tl-window bb-tl-sep bb-tl-helpg', 'the parts in order', order(lineH));
const winIds = (line) => line.root.all().filter((e) => e.parentNode && e.parentNode.classList.contains('bb-tl-win')).map((e) => e.id).join();
ok(winIds(lineH) === 'bb-tl-smaller,bb-tl-larger,bb-tl-full,bb-tl-close' && winIds(lineR) === winIds(lineH), 'one window control: size steps and full screen, the same in both');
process.stdout.write('equal markup: ' + sh.length + ' common parts, ' + props + ' properties compared, ' + differ.length + ' differing\n');

// ---- (3) one stored window step --------------------------------------------------------------------------------------
{
  const dom = makeDom(), T = dom.window.BullbaTopLine;
  ok(T.windowStep() === 1, 'nothing stored: the usual size (step 2 of 7)');
  dom.store['bullba-settings'] = JSON.stringify({ v: 7, values: { 'window-size-value': '3' } });
  ok(T.windowStep() === 3, 'Hits\' old Settings value is read once it is all there is');
  T.setWindowStep(5);
  ok(T.windowStep() === 5 && dom.store['bullba-window-step'] === '5', 'the one key both pages read');
  ok(T.setWindowStep(9) === null && T.windowStep() === 5, 'a step outside 1..7 is refused');
  const steps = [];
  const line = dom.window.BullbaTopLine.build({ page: 'replays', icons: {}, window: { onStep: (n) => steps.push(n) } });
  dom.document.documentElement.setAttribute('data-host', 'game');   // web/host.js: the page in the game
  line.setWindow({ live: true });
  const btn = (id) => line.root.all().filter((e) => e.id === id)[0];
  btn('bb-tl-larger').onclick(); btn('bb-tl-smaller').onclick(); btn('bb-tl-smaller').onclick();
  ok(steps.join() === '4,5,6' && T.windowStep() === 6, 'the buttons step it, store it and tell the page', steps);
  line.setWindow({ full: true });
  ok(btn('bb-tl-smaller').hidden && btn('bb-tl-larger').hidden && !btn('bb-tl-close').hidden, 'full screen: no size steps, a close button (the view has no frame)');
  line.setWindow({ full: false, live: false });
  ok(!btn('bb-tl-smaller').hidden && btn('bb-tl-smaller').disabled && btn('bb-tl-larger').disabled && /Not connected to the game/.test(btn('bb-tl-larger').title), 'in the game, not connected: the steps stand disabled and say why');
  // 21.12 (the user on 1.65): outside the game (the program, a browser tab) the window's frame sizes and closes it - full screen alone
  dom.document.documentElement.setAttribute('data-host', 'browser');
  line.setWindow({ full: false, live: false });
  ok(btn('bb-tl-smaller').hidden && btn('bb-tl-larger').hidden && btn('bb-tl-close').hidden && !btn('bb-tl-full').hidden, 'outside the game: full screen alone', ['smaller', 'larger', 'close', 'full'].map((k) => btn('bb-tl-' + k).hidden));
  ok(/F11 does the same/.test(btn('bb-tl-full').title) && btn('bb-tl-full').getAttribute('aria-pressed') === 'false', 'its tooltip names F11; not pressed', btn('bb-tl-full').title);
  line.setWindow({ full: true });
  ok(btn('bb-tl-close').hidden && btn('bb-tl-full').getAttribute('aria-pressed') === 'true' && /Esc or F11/.test(btn('bb-tl-full').title), 'outside, full: pressed from the real state, no close button (the program and the browser leave by Esc / F11)');
  const fulls = []; const line2 = T.build({ page: 'hits', icons: {}, window: { onFull: () => fulls.push(1) } });
  line2.root.all().filter((e) => e.id === 'bb-tl-full')[0].onclick();
  ok(fulls.length === 1, 'the button asks the page (which uses the Fullscreen API outside the game)');
  // the page's way outside the game, one for both pages: the program's window when there is one (it tells the state back)
  let asked = 0, fullNow = false, told = null;
  dom.window.BullbaGameFolder = { toggleFull: () => { asked++; return true; }, windowFull: () => fullNow, onFull: (f) => { told = f; } };
  let painted = 0; T.watchOutsideFull(() => painted++);
  T.toggleOutsideFull();
  ok(asked === 1 && !T.outsideFull(), 'in the program: asked of the program, not the Fullscreen API');
  fullNow = true; told(true);
  ok(T.outsideFull() && painted === 1, 'the program\'s word is the state the button shows');
  dom.window.BullbaGameFolder = { toggleFull: () => false };   // no program: a browser tab
  let requested = 0; dom.document.documentElement.requestFullscreen = () => { requested++; return Promise.resolve(); };
  T.toggleOutsideFull();
  ok(requested === 1, 'in a browser tab: the Fullscreen API');
}

// ---- (3b) the mark that asks for an answer (the removed game modes, 18.12): on one button, its tip joined, taken away -----
{
  const dom = makeDom();
  const line = dom.window.BullbaTopLine.build({ page: 'hits', icons: {}, settingsTitle: 'Settings\nOpens.' });
  const btn = (id) => line.root.all().filter((e) => e.id === id)[0];
  const go = btn('bb-go-replays'), plain = go.title;
  line.setMark('replays', '• Marked: answer in Replays');
  ok(go.classList.contains('bb-tl-marked') && go.title === plain + '\n• Marked: answer in Replays', 'the other page\'s entry marked, its tip joined', go.title);
  ok(!line.settingsButton.classList.contains('bb-tl-marked'), 'one place at a time');
  line.setMark('settings', '• Marked');
  ok(line.settingsButton.classList.contains('bb-tl-marked') && !go.classList.contains('bb-tl-marked') && go.title === plain, 'moved to Settings, the entry as it was');
  line.setMark(null);
  ok(!line.settingsButton.classList.contains('bb-tl-marked') && line.settingsButton.title === 'Settings\nOpens.', 'taken away: the titles as built');
}

// ---- (4) the give-way order ------------------------------------------------------------------------------------------
{
  const dom = makeDom();
  const line = buildFor('replays', dom);
  const slot = line.row.children.filter((g) => g.classList.contains('bb-tl-slot'))[0];
  line.battle.title.w = 60; line.battle.title.sw = 60; line.row.w = 900; line.row.sw = 900;
  let r = line.fit();
  ok(!slot.hidden && line.quick.hidden && r.did.length === 0, 'a short map name with room: nothing gives way', r.did);
  line.battle.title.w = 140; line.battle.title.sw = 260;
  r = line.fit();
  ok(!slot.hidden && r.did.join() === 'map name shortened', 'first the map name shortens', r.did);
  line.battle.title.w = 70;
  r = line.fit();
  ok(slot.hidden && !line.quick.hidden && line.quick.querySelectorAll('.srow').length === 3, 'then, the name cut under 80 px, the slot folds under Quick settings', r.did);
  line.battle.title.w = 260;
  r = line.fit();
  ok(!slot.hidden && slot.children.length === 3 && line.quick.hidden, 'with room again the slot comes back', r.did);
  line.row.sw = 950;
  r = line.fit();
  ok(slot.hidden && /slot folded/.test(r.did.join()), 'a line that overflows folds the slot too', r.did);
  ok(/--bb-tl-bottom/.test(Object.keys(dom.document.documentElement.style.props).join()), 'the line says where its bottom is (Hits keeps its heading below it)');
}

// ---- (5) Replays -> Hits: the last own shot at or before now, else the first -------------------------------------------
{
  const route = require(path.join(WEB, 'shot-route.js'));
  const row = (t, view, hits) => ({ t, view, hits: hits === undefined ? [{ t }] : hits });
  const rows = [row(30, 'outgoing'), row(10, 'outgoing'), row(20, 'outgoing', []), row(25, 'incoming'), row(50, 'outgoing')];
  ok(route.ownShot(rows, 40) === rows[0], 'the last own hitting shot at or before the moment shown');
  ok(route.ownShot(rows, 30) === rows[0], 'at the moment itself too');
  ok(route.ownShot(rows, 5) === rows[1], 'before the first: the battle\'s first own shot');
  ok(route.ownShot(rows, 22) === rows[1], 'a shot that hit nothing and an incoming one are not taken');
  ok(route.ownShot([row(5, 'outgoing', [])], 9) === null && route.ownShot(null, 9) === null, 'no own hit: none (Hits opens on the battle)');
  ok(/BullbaShotRoute\.ownShot\(BullbaShotsPanel\.rows\(battle, own\.id\), t\)/.test(PB) && /hitsOpener\(row, own\.id\)/.test(PB), 'Replays\' Hits entry takes it through the shots panel\'s own opener');
}

console.log('test_topline: ' + passed + ' passed');
