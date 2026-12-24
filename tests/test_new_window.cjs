/* The trial window's layout (mod/gameface/bullba_hits/BrowserWindow.js; 23.12.2026, BACKLOG 244) on a stand-in of the game's Gameface
 * engine as the client's own layouts use it: whether the game draws it is for the game to tell.
 *   node tests/test_new_window.cjs */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let bad = 0;
const ok = (yes, what, got) => { if (!yes) { bad++; console.log('FAIL ' + what, got === undefined ? '' : JSON.stringify(got)); } };
const file = (name) => fs.readFileSync(path.join(__dirname, '..', 'mod', 'gameface', 'bullba_hits', name), 'utf8');

function stand(scale) {
  const S = { said: [], sizes: [], events: [], asked: [], on: {}, frames: [], looks: [], scale };
  const px = (v) => parseFloat(v) || 0;
  const node = (id) => ({ id, style: {}, attrs: {}, on: {}, children: [], textContent: '', className: '',
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, f) { this.on[k] = f; }, insertBefore(c, before) { c.parent = this; this.children.push(c); S.before = before; },
    getBoundingClientRect() { const up = this.parent ? this.parent.getBoundingClientRect() : { left: 0, top: 0 }; return { left: up.left + px(this.style.left), top: up.top + px(this.style.top), width: px(this.style.width), height: px(this.style.height) }; } });
  const nodes = {}, doc = node('document');
  Object.assign(doc, { getElementById: (id) => nodes[id] || (nodes[id] = node(id)), createElement: node, documentElement: node('html'), body: node('body') });
  const model = { id: 0, setup: '', browserState: 'initialization', pageState: 'initialization', texState: 'initialization' };
  ['onClose', 'onEnter', 'onLeave', 'onSized', 'onPress', 'onMoved', 'onSay'].forEach((n) => { model[n] = (a) => S.said.push([n, a]); });
  const window = { model, isDomBuilt: true, engine: { whenReady: Promise.resolve(), on: (n, f) => { S.on[n] = f; } },
    requestAnimationFrame: (f) => S.frames.push(f), setInterval: (f) => S.looks.push(f),
    viewEnv: { getScale: () => S.scale, resizeViewPx: (w, h) => S.sizes.push(w + 'x' + h), addDataChangedCallback() {}, handleViewEvent: (e) => S.events.push(e),
      getWebBrowserTexturePath: (...a) => { S.asked.push(a.join()); return 'img://' + a.join('_'); } } };
  vm.runInNewContext(file('BrowserWindow.js'), { window, document: doc, Promise, Math, JSON, Number, String });
  S.run = () => { for (let i = 0; i < 20 && S.frames.length; i++) S.frames.splice(0).forEach((f) => f()); };
  S.start = async () => { await new Promise((r) => setTimeout(r, 0)); S.run(); };
  return Object.assign(S, { nodes, model, doc });
}

(async function () {
  const S = stand(1), names = () => S.said.map((s) => s[0]).join();
  await S.start();
  ok(!S.sizes.length && !S.said.length, 'nothing before the mod\'s word');
  S.model.setup = JSON.stringify({ title: 'Bullba Replays 1.75', width: 2355, height: 1267 });
  S.on['viewEnv.onDataChanged'](); S.run();
  ok(S.sizes.length > 1 && S.sizes.every((s) => s === '2357x1301'), 'the view: the page and the frame round it', S.sizes);
  ok(S.doc.body.style.width === '2357px' && S.doc.documentElement.style.height === '1301px', 'the document has a size of its own');
  ok(S.nodes.title.textContent === 'Bullba Replays 1.75', 'the title');
  ok(names() === 'onSized' && S.said[0][1].left === 1 && S.said[0][1].top === 33 && S.said[0][1].laid === '2357x1301', 'the mod hears its place once', S.said);
  ok(!S.nodes.page.children.length, 'no picture before the browser');
  S.model.id = 601; S.looks[0]();
  const picture = S.nodes.page.children[0];
  ok(S.asked.join('|') === '601,2355,1267,1' && picture.style.width === '2355px' && picture.style.height === '1267px', 'the picture at the page\'s own pixels', S.asked);
  ok(picture.attrs['data-browser-id'] === '601' && S.before === S.nodes.cover, 'the engine knows whose mouse it is; the cover over it');
  ok(S.nodes.cover.style.display !== 'none', 'covered while it loads');
  Object.assign(S.model, { browserState: 'loaded', pageState: 'loaded', texState: 'loaded' }); S.looks[0]();
  ok(S.nodes.cover.style.display === 'none', 'shown');
  S.model.browserState = 'loading'; S.looks[0]();
  ok(S.nodes.page.children.length === 1 && S.asked.length === 1 && S.nodes.cover.style.display === 'none', 'one picture, and it stays');

  S.said.length = 0;
  picture.on.mouseover(); picture.on.mousedown({ clientX: 101, clientY: 233 }); picture.on.mouseout();
  ok(names() === 'onEnter,onPress,onLeave' && S.said[1][1].x === 100 && S.said[1][1].y === 200, 'the mouse over the page and a click\'s place in it', S.said);
  S.said.length = 0;
  S.nodes.bar.on.mousedown({ button: 2 }); ok(!S.events.length, 'moved by the left button only');
  S.nodes.bar.on.mousedown({ button: 0 }); S.doc.on.mouseup({}); S.doc.on.mouseup({});
  ok(S.events.map((e) => e.type + ':' + e.on).join() === '16:true,16:false' && names() === 'onMoved', 'the title bar moves it, and lets go once', S.events);
  S.nodes.close.on.click(); ok(names() === 'onMoved,onClose', 'the close button');

  S.scale = 2; S.said.length = 0; S.sizes.length = 0; S.on['self.onScaleUpdated'](); S.run();
  ok(S.sizes[0] === '2359x1335' && S.asked[1] === '601,2355,1267,2' && names() === 'onSized', 'another interface scale: the frame grows, the page keeps its pixels', S.sizes);
  // another size while it is open (the page's size buttons), twice before the first one is laid out
  S.scale = 1; S.said.length = 0; S.sizes.length = 0;
  S.model.setup = JSON.stringify({ title: 'Bullba Replays 1.76', width: 2355, height: 877 }); S.looks[0]();
  S.model.setup = JSON.stringify({ title: 'Bullba Replays 1.76', width: 1740, height: 662 }); S.on['viewEnv.onDataChanged'](); S.run();
  ok(S.sizes[S.sizes.length - 1] === '1742x696' && S.sizes.filter((s) => s === '2357x911').length === 1, 'the last size asked wins, the one before it stops', S.sizes);
  ok(names() === 'onSized' && S.said[0][1].laid === '1742x696', 'told once', S.said);
  ok(picture.style.width === '1740px' && S.asked[S.asked.length - 1] === '601,1740,662,1' && /1740_662/.test(picture.style.backgroundImage), 'the page\'s picture has the new size', S.asked);
  ok(S.nodes.page.children.length === 1 && S.nodes.cover.style.display === 'none', 'the same picture, never covered again');
  const asked = S.asked.length; S.looks[0](); S.run();
  ok(S.asked.length === asked && names() === 'onSized', 'the same word again: nothing');
  S.model.setup = ''; S.model.id = 0; S.looks[0]();
  ok(S.asked.length === asked, 'an emptied model changes nothing');

  const E = stand(1); await E.start();
  E.model.setup = '{'; E.looks[0](); E.looks[0]();
  ok(E.said.length === 1 && E.said[0][0] === 'onSay' && /script error/.test(E.said[0][1].text), 'an error is told once', E.said);

  // what Gameface does not know: grid, gap, calc
  ok(!/display:\s*grid|[\s;]gap:|calc\(/.test(file('BrowserWindow.css').replace(/\/\*[\s\S]*?\*\//g, '')), 'flex and absolute places only');
  ['window', 'bar', 'title', 'close', 'page', 'cover'].forEach((id) => ok(file('BrowserWindow.html').includes('id="' + id + '"'), 'the layout has #' + id));
  console.log(bad ? bad + ' failed' : 'ok');
  process.exit(bad ? 1 : 0);
}());
