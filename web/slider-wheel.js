/* THE WHEEL AND THE ARROWS OVER A SLIDER - one handler for both pages (Viewer.html and the 3D replay player,
   web/playback.html; moved out of web/app.js 28.11.2026 when the player got it too). A slider (or a number box) under
   the pointer takes the wheel and the arrows (user, 22.09): no click to focus it first, and the step is the control's
   own, so 1 % stays 1 % whatever the mouse is set to. Capture phase and stopPropagation, or the same wheel would zoom
   the scene or scroll the page and the arrows would reach the page's own keys.
   ONE NOTCH = ONE STEP (user, 24.09; 28.11 for both pages): the coarse move is the drag, the wheel catches the fine
   value. A notch is one wheel event whatever its deltaY: the game's browser forwards the wheel as an integer of its own
   (Scaleform z*20, WoT-Base KNOWLEDGE-client "What input the game's browser forwards"), so the size of a delta says
   nothing reliable; a fast spin is several events, each one step. (Before 28.11 Hits read deltaY: 100 a notch, a big
   delta folded into several steps, small ones added up to 100 first, and the Height slider moved 5 steps a notch.)
   A control the page drives its own way (Hits' camera Distance and Zoom) is handed to `own` and left alone here.
   A control marked data-wheel="off" keeps the page's wheel and the browser's own keys.
   28.11 (the user, for a fine moment of a replay): the replay's time bar takes the wheel too - one notch = one step of
   its own, 0.1 s of battle time, through its 'input' as a drag. Its value is the page's clock, which the page writes
   into the bar only now and then, so the page hands that clock as `live`: each step starts from it, and such a control
   takes its 'input' at once (a deferred one would lose to the clock's next write). And a row of choice buttons (the
   replay's playback speed, 1/8 .. x8), each marked data-wheel="choice": one notch = a click on the next (wheel up, in
   the row's order: faster) or previous button of the row after the pressed one, so the control's own click runs.
   29.11 (the user): a drop-down (<select>) under the pointer - one notch = the next option down the list (wheel down, as a
   native select's own arrow keys go) or the previous one (wheel up); no wrap at the ends, disabled options passed over;
   its 'input' and 'change' fire at once, as a pick by hand. A disabled, hidden, multiple or data-wheel="off" select is
   left alone. */
(function (root) {
  'use strict';
  // The control a target stands in: a range or a number box, live, and not marked off. An empty number box (Hits' Pen.,
  // Cal., α waiting for a manual figure) keeps the page's wheel: a turn over it must not type a figure never asked for.
  function control(target) {
    for (var n = target; n; n = n.parentNode) {
      if (n.type === 'range' || n.type === 'number') {
        if (n.disabled || n.readOnly || (n.type === 'number' && n.value === '')) return null;
        if (n.getAttribute && n.getAttribute('data-wheel') === 'off') return null;
        return n;
      }
      if (isChoice(n)) return n.disabled ? null : n;
      if (n.tagName === 'SELECT') {
        if (n.disabled || n.hidden || n.multiple || (n.getAttribute && n.getAttribute('data-wheel') === 'off')) return null;
        return n;
      }
    }
    return null;
  }
  // The index of the option one step down the list (dir -1, wheel down) or up (dir 1) from the selected one, past disabled
  // ones; null at an end
  function picked(el, dir) {
    var opts = el.options || [], i = el.selectedIndex;
    for (i -= dir; i >= 0 && i < opts.length; i -= dir) if (!opts[i].disabled && !opts[i].hidden) return i;
    return null;
  }
  function isChoice(n) { return !!(n && n.getAttribute && n.getAttribute('data-wheel') === 'choice'); }
  function pressed(b) { return !!(b.classList && b.classList.contains('on')) || (b.getAttribute && b.getAttribute('aria-pressed') === 'true'); }
  // The button of a choice row one step up (dir 1: the next in the row's order) or down (-1) from the pressed one, null
  // at an end, or when none of the row is pressed. The row: the choice buttons among the button's siblings.
  function chosen(el, dir) {
    var row = [].filter.call((el.parentNode && el.parentNode.children) || [el], isChoice), at = -1;
    for (var i = 0; i < row.length; i++) if (pressed(row[i])) { at = i; break; }
    var next = at < 0 ? null : row[at + dir];
    return next && !next.disabled ? next : null;
  }
  // The value one step up (dir 1) or down (-1) from the control's own, on its own grid (Zoom's step is smaller than a
  // whole unit, and adding it up would drift off the grid), held to min..max; null when it does not move.
  function stepped(el, dir) {
    var s = Math.abs(Number(el.step)) || 1, min = el.min === '' ? 0 : Number(el.min), max = el.max === '' ? 100 : Number(el.max);
    var was = Number(el.value), now = was + dir * s;
    now = min + Math.round((Math.min(max, Math.max(min, now)) - min) / s) * s;
    now = Math.min(max, Math.max(min, Number(now.toFixed(6))));   // 7 x 0.1 is 0.7000000000000001 without this
    return isFinite(now) && now !== was ? now : null;
  }
  // doc: the page's document; win: its window (timers, Event); o.frame: BullbaFrame (the wheel's 'input' once a frame);
  // o.own(el, e, dir): true when the page turned this control itself; o.live(el): the page's own value of a control it
  // writes into the element only now and then (the replay's time bar: its clock), else null. Returns {turning()}: true
  // from a wheel turn's first notch until its one 'change' (Hits puts the shell off until then).
  function install(doc, win, o) {
    o = o || {};
    var hovered = null;
    function fire(el, type) { var E = win.Event || Event; el.dispatchEvent(new E(type, { bubbles: true })); }
    // The wheel moves the value at once but lets the control redraw once per frame (its 'input'), and says 'change' once
    // the turn is over: notches that arrive faster than the page draws were each running the control's whole handler
    // (Hits' Distance: the shell pipeline) and queued up - the stall and the slip the user felt (24.09). A key press keeps
    // its immediate pair of events. The control's own handler draws the change; the shared listeners save it.
    var pendEl = null, doneEl = null, doneTimer = null, pendTask = o.frame ? o.frame.task('input', 'flushInput', flushInput) : null;
    function pendInput(el) {
      if (pendEl && pendEl !== el) flushInput();
      pendEl = el; if (pendTask) pendTask.want(); else flushInput();
      if (doneEl && doneEl !== el) flushChange();
      doneEl = el; if (doneTimer !== null) win.clearTimeout(doneTimer); doneTimer = win.setTimeout(flushChange, 250);
    }
    function flushInput() { if (pendTask) pendTask.cancel(); var el = pendEl; pendEl = null; if (el) fire(el, 'input'); }
    function flushChange() {
      if (doneTimer !== null) { win.clearTimeout(doneTimer); doneTimer = null; }
      flushInput(); var el = doneEl; doneEl = null; if (el) fire(el, 'change');
    }
    function step(el, dir, wheel) {
      if (isChoice(el)) { var b = chosen(el, dir); if (b) b.click(); return; }
      if (el.tagName === 'SELECT') { var i = picked(el, dir); if (i !== null) { el.selectedIndex = i; fire(el, 'input'); fire(el, 'change'); } return; }
      var lv = o.live ? o.live(el) : null, live = lv != null && isFinite(lv);
      if (live) el.value = String(lv);
      var now = stepped(el, dir);
      if (now === null) return;
      el.value = String(now);
      if (wheel && !live) pendInput(el); else { fire(el, 'input'); fire(el, 'change'); }
    }
    doc.addEventListener('pointerover', function (e) { hovered = control(e && e.target); }, true);
    doc.addEventListener('pointerout', function (e) { if (hovered && hovered === control(e && e.target)) hovered = null; }, true);
    doc.addEventListener('wheel', function (e) {
      var el = control(e && e.target) || (hovered && hovered.isConnected !== false ? hovered : null);
      if (!el) return;
      var d = e.deltaY || e.deltaX || 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      var dir = d < 0 ? 1 : -1;
      if (o.own && o.own(el, e, dir)) return;
      step(el, dir, true);
    }, { capture: true, passive: false });
    doc.addEventListener('keydown', function (e) {
      var el = hovered;
      if (!el || el.isConnected === false || (doc.activeElement === el && !isChoice(el))) return;   // focused: the browser steps it itself
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      if (t && t !== el && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      var dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === '+' || e.key === '=' ? 1 :
        e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === '-' || e.key === '_' ? -1 : 0;
      if (!dir) return;
      e.preventDefault(); e.stopPropagation();
      step(el, dir, false);
    }, true);
    return { turning: function () { return doneEl !== null; } };
  }
  var api = { control: control, stepped: stepped, chosen: chosen, picked: picked, install: install };
  root.BullbaSliderWheel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof window !== 'undefined' ? window : this));
