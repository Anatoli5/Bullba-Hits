/* The trial window's layout (23.12.2026, BACKLOG 244): a title bar that moves the window, a close button and the picture of the
 * page the game's browser draws. Runs in the game's Gameface engine beside new_window.py, which holds everything that decides.
 *
 * In:  window.model - the client's browser model (id, browserState, pageState, texState) and `setup`: JSON {title, width, height},
 *      the page in screen pixels; told anew when the player chooses another size (the page's size buttons).
 * Out: its commands - onSized({scale, left, top, laid, picture}), onEnter / onLeave (the mouse over the page), onPress({x, y}) (a
 *      button down in the page, its place in it), onMoved, onClose, onSay({text}).
 *
 * As the client's own layouts do it (read in common/Browser/Browser.js and lobby/platoon/MembersWindow.js, 2.4.2.2): the page's
 * picture is the background viewEnv.getWebBrowserTexturePath(id, width, height, scale) of an element whose data-browser-id and
 * data-browser-scroll-speed let the engine hand it the mouse and the wheel; the engine moves the window between two view events of
 * type 16. The mouse over the page is told by mouseover / mouseout: the element has no children, so they are its enter and leave. */
(function (root) {
  'use strict';
  var BAR = 32, MOVE = 16, NONE = -1;       // rem; the event's number; an id not given yet reads 0 or this
  var engine = null, given = '', setup = null, picture = null, path = '', open = false, moving = false, border = 1, laying = 0;
  var $ = function (id) { return document.getElementById(id); };

  function command(name, args) {
    var model = root.model;
    if (!model || typeof model[name] !== 'function') return;
    if (args === undefined) model[name](); else model[name](args);
  }

  function scale() {
    var value = Number(root.viewEnv.getScale());
    return value > 0.1 && value < 16 ? value : 1;
  }

  function place(node, left, top, width, height) {
    var css = node.style;
    css.left = left + 'px'; css.top = top + 'px'; css.width = width + 'px'; css.height = height + 'px';
  }

  function frames(count, then) {
    if (!count) then(); else root.requestAnimationFrame(function () { frames(count - 1, then); });
  }

  /* The document is given the view's size too: a page of Bullba Angles whose html and body were left to themselves was loaded and
   * could not be seen. The engine may take the size a frame or two late, so it is said again. */
  function layout() {
    var k = scale(), bar = Math.round(BAR * k), nodes = [document.documentElement, document.body], again = 3, turn = ++laying;
    border = Math.max(1, Math.round(k));
    var width = setup.width + 2 * border, height = setup.height + bar + 2 * border;
    nodes.forEach(function (node) { node.style.width = width + 'px'; node.style.height = height + 'px'; });
    place($('window'), 0, 0, width, height);
    place($('bar'), border, border, setup.width, bar);
    place($('page'), border, border + bar, setup.width, setup.height);
    if (picture) show();
    (function size() {
      if (turn !== laying) return;            // laid out anew meanwhile
      root.viewEnv.resizeViewPx(width, height);
      if (again--) frames(1, size); else tell();
    }());
  }

  function tell() {
    var box = $('page').getBoundingClientRect(), laid = $('window').getBoundingClientRect();
    command('onSized', {scale: scale(), left: Math.round(box.left), top: Math.round(box.top),
      laid: Math.round(laid.width) + 'x' + Math.round(laid.height), picture: setup.width + 'x' + setup.height + ' at ' + scale()});
  }

  /** The page's picture at the page's size: a new address only when the size or the scale is new, for each makes a new texture. */
  function show() {
    var next = root.viewEnv.getWebBrowserTexturePath(root.model.id, setup.width, setup.height, scale());
    if (next === path) return;
    path = next;
    place(picture, 0, 0, setup.width, setup.height);
    picture.style.backgroundImage = 'url(' + path + ')';
  }

  function press(event) {
    var box = picture.getBoundingClientRect();
    command('onPress', {x: Math.round(event.clientX - box.left), y: Math.round(event.clientY - box.top)});
  }

  function sync() {
    var model = root.model;
    if (!model) return;
    if (model.setup && model.setup !== given) {
      given = model.setup;
      setup = JSON.parse(given);
      $('title').textContent = setup.title;
      layout();
    }
    if (setup && !picture && model.id && model.id !== NONE) {
      picture = document.createElement('div');
      picture.className = 'picture';
      picture.setAttribute('data-browser-id', String(model.id));
      picture.setAttribute('data-browser-scroll-speed', '20');
      show();
      picture.addEventListener('mouseover', function () { command('onEnter'); });
      picture.addEventListener('mouseout', function () { command('onLeave'); });
      picture.addEventListener('mousedown', press);
      $('page').insertBefore(picture, $('cover'));
    }
    if (picture && !open && model.browserState === 'loaded' && model.pageState === 'loaded' && model.texState === 'loaded') {
      open = true;
      $('cover').style.display = 'none';
    }
  }

  function move(on) {
    if (moving === on) return;
    moving = on;
    $('bar').className = on ? 'bar moving' : 'bar';
    root.viewEnv.handleViewEvent({__Type: 'GFViewEventProxy', type: MOVE, isMouseEvent: true, on: on});
    if (!on) command('onMoved');
  }

  function guarded(step) {
    var said = false;
    return function (event) {
      try { step(event); } catch (error) {
        if (!said) { said = true; try { command('onSay', {text: 'script error: ' + error}); } catch (e) { /* no model: the mod gives the window up */ } }
      }
    };
  }

  function start() {
    $('close').addEventListener('mousedown', function (event) { event.stopPropagation(); });
    $('close').addEventListener('click', guarded(function () { command('onClose'); }));
    $('bar').addEventListener('mousedown', guarded(function (event) { if (event.button === 0) move(true); }));
    document.addEventListener('mouseup', guarded(function () { move(false); }));
    var look = guarded(sync), anew = guarded(function () { if (setup) layout(); });
    try { root.viewEnv.addDataChangedCallback('model', 0, true); } catch (error) { /* looked at below */ }
    engine.on('viewEnv.onDataChanged', look);
    engine.on('self.onScaleUpdated', anew);
    engine.on('clientResized', anew);
    root.setInterval(look, 250);            // a missed word is caught up here
    look();
  }

  engine = root.engine;
  var built = root.isDomBuilt ? null : new Promise(function (resolve) { engine.on('self.onDomBuilt', resolve); });
  Promise.all([engine.whenReady, built]).then(function () { frames(2, start); });
}(window));
